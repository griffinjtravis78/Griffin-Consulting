-- Griffin Consulting Workspace: proposals, deliverables, invoices and payments
-- Adds only objects named crm_*. Uses crm_staff / private.is_crm_staff() from 001_crm.sql for access:
-- everyone with Workspace access can use these tools; nobody else can see them.
--
-- Financial controls
--   * Numbers are assigned by the database, never typed: proposals GC-P-YYYY-### when created,
--     invoices GC-I-YYYY-### only when issued (so the invoice sequence has no gaps), deliverables D-## per proposal.
--   * Every line is hours x hourly rate. A rate outside the rate card range ($95 to $150 an hour) needs a written reason.
--   * Status changes go through crm_doc_action() only; the status, number and totals columns cannot be written directly.
--   * A proposal needs approval from a second staff member before it is sent (when more than one person has access),
--     and a discount above 10 percent always needs that approval.
--   * Sent proposals and issued invoices are locked: lines and amounts cannot change. To change a sent proposal,
--     "revise" it, which returns it to draft as the next revision. An issued invoice is voided (with a reason), never deleted.
--   * Payments cannot exceed the balance, are never deleted, and are reversed with a reason. Paid status is computed.
--   * The client's name, address and contact are copied from the CRM at the moment of sending or issuing, so the
--     record keeps what the client actually received even if the CRM changes later.
--   * Every change is written to crm_audit, and sending, issuing, payment and acceptance are posted to the client's timeline.

-- ---------------------------------------------------------------- rate card (from the Griffin Consulting pricing guide)
create table public.crm_rate_card (
  code text primary key,
  service text not null,
  phase text not null check (phase in ('Analysis','Design','Development','Implementation','Evaluation','Support','Expenses')),
  default_rate numeric(10,2) not null check (default_rate > 0),
  min_rate numeric(10,2) not null default 95,
  max_rate numeric(10,2) not null default 150,
  typical_hours text,               -- planning guide shown beside the field
  sort int not null default 0,
  active boolean not null default true
);
insert into public.crm_rate_card (code, service, phase, default_rate, typical_hours, sort) values
  ('TNA-S',  'Training needs analysis, small scope',              'Analysis',       110, '30 to 50 hours', 10),
  ('TNA-M',  'Training needs analysis, mid scope',                'Analysis',       110, '60 to 120 hours', 11),
  ('STK',    'Stakeholder interviews and mapping',                'Analysis',       110, '8 to 24 hours', 12),
  ('BLU',    'Learning blueprint / design document',              'Design',         110, '15 to 30 hours', 20),
  ('ARC',    'Learning architecture and curriculum design',       'Design',         110, '60 to 150 hours', 21),
  ('ILT',    'Instructor-led course development',                 'Development',    110, '43 hours per finished hour', 30),
  ('EL1',    'eLearning, Level 1 (click-through)',                'Development',    110, '79 hours per finished hour', 31),
  ('EL2',    'eLearning, Level 2 (interactive)',                  'Development',    110, '184 hours per finished hour', 32),
  ('EL3',    'eLearning, Level 3 (simulation)',                   'Development',    135, '490 hours per finished hour', 33),
  ('JOB',    'Job aids and quick reference guides',               'Development',    110, '4 to 8 hours each', 34),
  ('DOC',    'Manuals and written materials',                     'Development',    110, '1 to 1.5 hours per page', 35),
  ('REV',    'Additional revision round',                         'Development',    110, 'as needed', 36),
  ('FAC',    'Facilitation, on-site or virtual',                  'Implementation', 110, '8 hours per day, 4 per half-day', 40),
  ('OCM',    'Change management and rollout planning',            'Implementation', 125, '20 to 80 hours', 41),
  ('LMS',    'LMS setup and administration',                      'Implementation', 110, '15 to 45 hours', 42),
  ('CNV',    'Course conversion to SCORM / LMS',                  'Implementation', 110, '3 to 7 hours per course', 43),
  ('DAP',    'Digital adoption platform setup and walkthroughs',  'Implementation', 110, '27 to 90 hours setup', 44),
  ('EV12',   'Evaluation, Kirkpatrick Levels 1 and 2',            'Evaluation',     110, '18 to 36 hours', 50),
  ('EV34',   'Evaluation, Kirkpatrick Levels 3 and 4',            'Evaluation',     125, '45 to 110 hours', 51),
  ('ROI',    'ROI study',                                         'Evaluation',     140, '80 to 180 hours', 52),
  ('DSH',    'Training dashboards and reporting',                 'Evaluation',     110, '23 to 68 hours', 53),
  ('RET',    'Retainer / on-call consulting',                     'Support',        110, '20 or 40 hours a month', 60),
  ('PM',     'Project management',                                'Support',        110, '10 to 15 percent of project hours', 61),
  ('PREM',   'Premium / rush or specialist work',                 'Support',        140, 'as agreed', 62);

-- ---------------------------------------------------------------- numbering
create table public.crm_counters (
  kind text not null, year int not null, last int not null default 0,
  primary key (kind, year)
);
create function private.crm_next(p_kind text) returns text
language plpgsql security definer set search_path = '' as $$
declare y int := extract(year from (now() at time zone 'America/Chicago'))::int; n int;
begin
  insert into public.crm_counters (kind, year, last) values (p_kind, y, 1)
  on conflict (kind, year) do update set last = public.crm_counters.last + 1 returning last into n;
  return 'GC-' || p_kind || '-' || y || '-' || lpad(n::text, 3, '0');
end $$;

-- business days after a date (Mon-Fri), used for review windows
create function private.crm_add_business_days(d date, n int) returns date
language plpgsql immutable set search_path = '' as $$
declare r date := d; k int := 0;
begin
  while k < n loop r := r + 1; if extract(isodow from r) < 6 then k := k + 1; end if; end loop;
  return r;
end $$;

-- ---------------------------------------------------------------- proposals
create table public.crm_proposals (
  id uuid primary key default gen_random_uuid(),
  number text unique,
  revision int not null default 0,
  status text not null default 'Draft' check (status in ('Draft','In review','Approved','Sent','Accepted','Declined','Expired','Withdrawn')),
  company_id uuid not null references public.crm_companies (id),
  contact_id uuid references public.crm_contacts (id),
  title text not null check (btrim(title) <> ''),
  engagement_type text,
  delivery_mode text,
  audience text,
  learners int check (learners is null or learners >= 0),
  start_date date, end_date date,
  valid_days int not null default 30 check (valid_days between 7 and 120),
  phases text[] not null default '{}',
  summary text, needs text, out_of_scope text, assumptions text,
  payment_schedule text not null default '30 / 40 / 30',
  payment_terms text not null default 'Net 30',
  travel text not null default 'Billed at cost, GSA per diem',
  review_days int not null default 5,
  review_cycles int not null default 3,
  discount_pct numeric(5,2) not null default 0 check (discount_pct between 0 and 50),
  discount_reason text,
  subtotal numeric(12,2) not null default 0,
  discount numeric(12,2) not null default 0,
  total numeric(12,2) not null default 0,
  hours numeric(10,2) not null default 0,
  client jsonb,                      -- the client details as sent
  approved_by uuid, approved_at timestamptz,
  sent_at timestamptz, sent_by uuid, valid_until date,
  decided_at timestamptz, decision_note text,
  created_at timestamptz not null default now(), created_by uuid,
  updated_at timestamptz not null default now(), updated_by uuid,
  check (end_date is null or start_date is null or end_date >= start_date),
  check (discount_pct = 0 or nullif(btrim(discount_reason), '') is not null)
);
create index crm_proposals_company on public.crm_proposals (company_id);

create table public.crm_proposal_lines (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null references public.crm_proposals (id) on delete cascade,
  sort int not null default 0,
  code text references public.crm_rate_card (code),
  description text not null check (btrim(description) <> ''),
  phase text,
  milestone text,
  hours numeric(10,2) not null check (hours > 0 and hours <= 5000),
  rate numeric(10,2) not null check (rate > 0 and rate <= 1000),
  rate_note text,
  amount numeric(12,2) generated always as (round(hours * rate, 2)) stored
);
create index crm_proposal_lines_p on public.crm_proposal_lines (proposal_id, sort);

-- ---------------------------------------------------------------- deliverables
create table public.crm_deliverables (
  id uuid primary key default gen_random_uuid(),
  number text,
  proposal_id uuid references public.crm_proposals (id),
  company_id uuid not null references public.crm_companies (id),
  contact_id uuid references public.crm_contacts (id),
  title text not null check (btrim(title) <> ''),
  type text not null,
  phase text,
  version text not null default '1.0',
  status text not null default 'Draft' check (status in ('Draft','Submitted','Accepted','Accepted with minor changes','Revise and resubmit')),
  due_date date,
  purpose text, summary text, contents text, acceptance_criteria text, notes text,
  format text, location text,
  checklist jsonb not null default '{}'::jsonb,   -- quality and accessibility checks, key -> true
  submitted_at timestamptz, submitted_by uuid, review_due date, deemed_accepted_on date,
  decision_by text, decision_title text, decision_date date, decision_note text,
  revisions int not null default 0,
  created_at timestamptz not null default now(), created_by uuid,
  updated_at timestamptz not null default now(), updated_by uuid
);
create unique index crm_deliverables_number on public.crm_deliverables (coalesce(proposal_id::text, company_id::text), number);
create index crm_deliverables_company on public.crm_deliverables (company_id);

-- ---------------------------------------------------------------- invoices and payments
create table public.crm_invoices (
  id uuid primary key default gen_random_uuid(),
  number text unique,                -- set when issued
  status text not null default 'Draft' check (status in ('Draft','Issued','Partially paid','Paid','Void')),
  company_id uuid not null references public.crm_companies (id),
  contact_id uuid references public.crm_contacts (id),
  proposal_id uuid references public.crm_proposals (id),
  project text,
  po_number text,
  invoice_date date not null default (now() at time zone 'America/Chicago')::date,
  terms text not null default 'Net 30' check (terms in ('Due on receipt','Net 15','Net 30','Net 45','Net 60')),
  due_date date,
  period_start date, period_end date,
  notes text,
  discount numeric(12,2) not null default 0 check (discount >= 0),
  discount_reason text,
  reimbursables numeric(12,2) not null default 0 check (reimbursables >= 0),
  tax numeric(12,2) not null default 0 check (tax >= 0),
  subtotal numeric(12,2) not null default 0,
  total numeric(12,2) not null default 0,
  paid numeric(12,2) not null default 0,
  balance numeric(12,2) not null default 0,
  hours numeric(10,2) not null default 0,
  client jsonb,
  issued_at timestamptz, issued_by uuid,
  voided_at timestamptz, voided_by uuid, void_reason text,
  created_at timestamptz not null default now(), created_by uuid,
  updated_at timestamptz not null default now(), updated_by uuid,
  check (discount = 0 or nullif(btrim(discount_reason), '') is not null),
  check (period_end is null or period_start is null or period_end >= period_start)
);
create index crm_invoices_company on public.crm_invoices (company_id);
create index crm_invoices_proposal on public.crm_invoices (proposal_id);

create table public.crm_invoice_lines (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.crm_invoices (id) on delete cascade,
  sort int not null default 0,
  work_date date,
  code text references public.crm_rate_card (code),
  description text not null check (btrim(description) <> ''),
  phase text,
  hours numeric(10,2) not null check (hours > 0 and hours <= 5000),
  rate numeric(10,2) not null check (rate > 0 and rate <= 1000),
  rate_note text,
  amount numeric(12,2) generated always as (round(hours * rate, 2)) stored
);
create index crm_invoice_lines_i on public.crm_invoice_lines (invoice_id, sort);

create table public.crm_payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.crm_invoices (id),
  received_on date not null,
  amount numeric(12,2) not null check (amount > 0),
  method text not null check (method in ('Check','ACH','Card','Wire','Other')),
  reference text,                    -- check number or last 4 only; never a full account number
  note text,
  reversed_at timestamptz, reversed_by uuid, reverse_reason text,
  created_at timestamptz not null default now(), created_by uuid
);
create index crm_payments_invoice on public.crm_payments (invoice_id);

-- ---------------------------------------------------------------- helpers
create function private.crm_client(p_company uuid, p_contact uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'company', c.name, 'street', c.street, 'city', c.city, 'state', c.state, 'zip', c.zip,
    'phone', c.phone, 'email', c.email, 'website', c.website,
    'contact', nullif(btrim(concat_ws(' ', k.first_name, k.last_name)), ''), 'title', coalesce(a.title, k.position),
    'contact_email', coalesce(k.company_email, k.personal_email), 'contact_phone', coalesce(k.office_phone, k.company_mobile))
  from public.crm_companies c
  left join public.crm_contacts k on k.id = p_contact
  left join public.crm_affiliations a on a.contact_id = k.id and a.company_id = c.id and a.ended_on is null
  where c.id = p_company
$$;

create function private.crm_staff_count() returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.crm_staff s join public.profiles p on p.id = s.user_id where s.active and p.status = 'active'
$$;

-- totals are always worked out by the database
create function private.crm_proposal_totals(p uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s numeric; h numeric;
begin
  select coalesce(sum(amount), 0), coalesce(sum(hours), 0) into s, h from public.crm_proposal_lines where proposal_id = p;
  update public.crm_proposals set subtotal = s, hours = h, discount = round(s * discount_pct / 100, 2),
    total = s - round(s * discount_pct / 100, 2) where id = p;
end $$;

create function private.crm_invoice_totals(p uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s numeric; h numeric; pd numeric;
begin
  select coalesce(sum(amount), 0), coalesce(sum(hours), 0) into s, h from public.crm_invoice_lines where invoice_id = p;
  select coalesce(sum(amount), 0) into pd from public.crm_payments where invoice_id = p and reversed_at is null;
  update public.crm_invoices i set subtotal = s, hours = h, paid = pd,
    total = s - i.discount + i.reimbursables + i.tax,
    balance = case when i.status = 'Void' then 0 else s - i.discount + i.reimbursables + i.tax - pd end,
    status = case when i.status in ('Draft','Void') then i.status
                  when pd <= 0 then 'Issued'
                  when pd >= s - i.discount + i.reimbursables + i.tax then 'Paid'
                  else 'Partially paid' end
  where id = p;
end $$;

create function private.crm_post(p_company uuid, p_contact uuid, p_subject text, p_body text) returns void
language sql security definer set search_path = '' as $$
  insert into public.crm_activities (type, contact_id, company_id, subject, body, created_by)
  values ('comment', p_contact, p_company, p_subject, p_body, auth.uid())
$$;

create function private.crm_money(n numeric) returns text
language sql immutable set search_path = '' as $$ select '$' || to_char(n, 'FM999,999,990.00') $$;

-- ---------------------------------------------------------------- triggers: stamps, locks, totals, audit
create function private.crm_doc_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
declare o jsonb; n jsonb; d jsonb;
  quiet text[] := array['updated_at','updated_by','subtotal','discount','total','hours','paid','balance'];
begin
  if tg_op = 'INSERT' then
    new.created_at := now(); new.created_by := auth.uid(); new.updated_at := now(); new.updated_by := auth.uid();
    return new;
  end if;
  new.created_at := old.created_at; new.created_by := old.created_by;
  o := to_jsonb(old) - quiet; n := to_jsonb(new) - quiet;
  if o = n then return new; end if;
  new.updated_at := now(); new.updated_by := auth.uid();
  select jsonb_object_agg(e.key, jsonb_build_array(o -> e.key, e.value)) into d
    from jsonb_each(n) e where e.value is distinct from o -> e.key;
  insert into public.crm_audit (by_user, table_name, record_id, changes) values (auth.uid(), tg_table_name, new.id, d);
  return new;
end $$;
create trigger crm_proposals_stamp before insert or update on public.crm_proposals for each row execute function private.crm_doc_stamp();
create trigger crm_deliverables_stamp before insert or update on public.crm_deliverables for each row execute function private.crm_doc_stamp();
create trigger crm_invoices_stamp before insert or update on public.crm_invoices for each row execute function private.crm_doc_stamp();

-- direct edits: only drafts, and the workflow columns are never set by hand (crm_doc_action sets a flag)
create function private.crm_proposal_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.number := private.crm_next('P'); new.status := 'Draft'; new.revision := 0;
    new.approved_by := null; new.approved_at := null; new.sent_at := null; new.sent_by := null; new.client := null;
    new.decided_at := null; new.valid_until := null;
    return new;
  end if;
  if coalesce(current_setting('crm.action', true), '') <> 'on' then
    if old.status not in ('Draft','In review') then raise exception 'Proposal % is %. Revise it to make changes.', old.number, old.status; end if;
    new.status := old.status; new.number := old.number; new.revision := old.revision;
    new.approved_by := old.approved_by; new.approved_at := old.approved_at; new.sent_at := old.sent_at; new.sent_by := old.sent_by;
    new.client := old.client; new.valid_until := old.valid_until; new.decided_at := old.decided_at; new.decision_note := old.decision_note;
    if old.status = 'In review' then new.status := 'Draft'; end if;   -- any edit sends it back for approval
  end if;
  return new;
end $$;
create trigger crm_proposals_guard before insert or update on public.crm_proposals for each row execute function private.crm_proposal_guard();

create function private.crm_invoice_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.number := null; new.status := 'Draft'; new.issued_at := null; new.issued_by := null; new.client := null;
    new.voided_at := null; new.voided_by := null; new.void_reason := null;
    if new.proposal_id is not null then select company_id into new.company_id from public.crm_proposals where id = new.proposal_id; end if;
    return new;
  end if;
  if new.proposal_id is not null then
    select company_id into new.company_id from public.crm_proposals where id = new.proposal_id;
  end if;
  if coalesce(current_setting('crm.action', true), '') <> 'on' then
    if old.status <> 'Draft' then raise exception 'Invoice % is %. Issued invoices cannot be changed; void it and issue a new one.', old.number, old.status; end if;
    new.status := old.status; new.number := old.number; new.issued_at := old.issued_at; new.issued_by := old.issued_by; new.client := old.client;
    new.voided_at := old.voided_at; new.voided_by := old.voided_by; new.void_reason := old.void_reason;
  end if;
  return new;
end $$;
create trigger crm_invoices_guard before insert or update on public.crm_invoices for each row execute function private.crm_invoice_guard();

create function private.crm_deliverable_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if tg_op = 'INSERT' then
    select count(*) + 1 into n from public.crm_deliverables where coalesce(proposal_id::text, company_id::text) = coalesce(new.proposal_id::text, new.company_id::text);
    new.number := 'D-' || lpad(n::text, 2, '0'); new.status := 'Draft'; new.submitted_at := null; new.submitted_by := null;
    new.review_due := null; new.deemed_accepted_on := null; new.decision_by := null; new.decision_date := null; new.revisions := 0;
    if new.proposal_id is not null then select company_id into new.company_id from public.crm_proposals where id = new.proposal_id; end if;
    return new;
  end if;
  if coalesce(current_setting('crm.action', true), '') <> 'on' then
    if old.status not in ('Draft','Revise and resubmit') then raise exception 'Deliverable % is %. It cannot be changed now.', old.number, old.status; end if;
    new.status := old.status; new.number := old.number; new.submitted_at := old.submitted_at; new.submitted_by := old.submitted_by;
    new.review_due := old.review_due; new.deemed_accepted_on := old.deemed_accepted_on; new.decision_by := old.decision_by;
    new.decision_title := old.decision_title; new.decision_date := old.decision_date; new.decision_note := old.decision_note; new.revisions := old.revisions;
    new.proposal_id := old.proposal_id; new.company_id := old.company_id;
  end if;
  return new;
end $$;
create trigger crm_deliverables_guard before insert or update on public.crm_deliverables for each row execute function private.crm_deliverable_guard();

-- lines: only while the parent is a draft; a rate outside the card range needs a reason; totals follow
create function private.crm_line_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record; st text; parent uuid;
begin
  if tg_table_name = 'crm_proposal_lines' then
    parent := coalesce(new.proposal_id, old.proposal_id);
    select status into st from public.crm_proposals where id = parent;
    if st not in ('Draft','In review') then raise exception 'This proposal is %. Revise it to change its lines.', st; end if;
    if tg_op <> 'DELETE' and new.proposal_id <> coalesce(old.proposal_id, new.proposal_id) then raise exception 'Lines cannot move between proposals.'; end if;
  else
    parent := coalesce(new.invoice_id, old.invoice_id);
    select status into st from public.crm_invoices where id = parent;
    if st <> 'Draft' then raise exception 'This invoice is %. Its lines cannot change.', st; end if;
    if tg_op <> 'DELETE' and new.invoice_id <> coalesce(old.invoice_id, new.invoice_id) then raise exception 'Lines cannot move between invoices.'; end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  select * into r from public.crm_rate_card where code = new.code;
  if (new.rate < coalesce(r.min_rate, 95) or new.rate > coalesce(r.max_rate, 150)) and nullif(btrim(new.rate_note), '') is null then
    raise exception 'The rate % an hour is outside the rate card range of % to %. Give a reason for it.',
      private.crm_money(new.rate), private.crm_money(coalesce(r.min_rate, 95)), private.crm_money(coalesce(r.max_rate, 150));
  end if;
  return new;
end $$;
create trigger crm_proposal_lines_guard before insert or update or delete on public.crm_proposal_lines for each row execute function private.crm_line_guard();
create trigger crm_invoice_lines_guard before insert or update or delete on public.crm_invoice_lines for each row execute function private.crm_line_guard();

create function private.crm_line_totals() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'crm_proposal_lines' then
    perform set_config('crm.action', 'on', true);
    update public.crm_proposals set status = 'Draft' where id = coalesce(new.proposal_id, old.proposal_id) and status = 'In review';
    perform set_config('crm.action', '', true);
    perform private.crm_proposal_totals(coalesce(new.proposal_id, old.proposal_id));
  else perform private.crm_invoice_totals(coalesce(new.invoice_id, old.invoice_id)); end if;
  return null;
end $$;
create trigger crm_proposal_lines_totals after insert or update or delete on public.crm_proposal_lines for each row execute function private.crm_line_totals();
create trigger crm_invoice_lines_totals after insert or update or delete on public.crm_invoice_lines for each row execute function private.crm_line_totals();

create function private.crm_header_totals() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if pg_trigger_depth() > 1 then return null; end if;
  if tg_table_name = 'crm_proposals' then perform private.crm_proposal_totals(new.id); else perform private.crm_invoice_totals(new.id); end if;
  return null;
end $$;
create trigger crm_proposals_totals after insert or update of discount_pct on public.crm_proposals for each row execute function private.crm_header_totals();
create trigger crm_invoices_totals after insert or update of discount, reimbursables, tax on public.crm_invoices for each row execute function private.crm_header_totals();

-- payments: never more than the balance, only on issued invoices, posted to the timeline
create function private.crm_payment_check() returns trigger
language plpgsql security definer set search_path = '' as $$
declare i public.crm_invoices; why text := btrim(new.reverse_reason);
begin
  select * into i from public.crm_invoices where id = new.invoice_id for update;
  if tg_op = 'INSERT' then
    new.created_at := now(); new.created_by := auth.uid(); new.reversed_at := null; new.reversed_by := null; new.reverse_reason := null;
    if i.status not in ('Issued','Partially paid') then raise exception 'Payments can only be recorded on an issued invoice with a balance.'; end if;
    if new.amount > i.balance then raise exception 'That payment (%) is more than the balance due (%).', private.crm_money(new.amount), private.crm_money(i.balance); end if;
    if new.received_on > (now() at time zone 'America/Chicago')::date then raise exception 'The date received cannot be in the future.'; end if;
    if new.reference ~ '\d{9,}' then raise exception 'Record only a check number or the last 4 digits, never a full account or card number.'; end if;
  else
    if old.reversed_at is not null then raise exception 'This payment was already reversed.'; end if;
    if nullif(why, '') is null then raise exception 'Payments are not edited. Reverse it with a reason and record it again.'; end if;
    new := old; new.reversed_at := now(); new.reversed_by := auth.uid(); new.reverse_reason := why;
  end if;
  return new;
end $$;
create trigger crm_payments_check before insert or update on public.crm_payments for each row execute function private.crm_payment_check();

create function private.crm_payment_after() returns trigger
language plpgsql security definer set search_path = '' as $$
declare i public.crm_invoices;
begin
  perform set_config('crm.action', 'on', true);
  perform private.crm_invoice_totals(new.invoice_id);
  perform set_config('crm.action', '', true);
  select * into i from public.crm_invoices where id = new.invoice_id;
  insert into public.crm_audit (by_user, table_name, record_id, changes)
  values (auth.uid(), 'crm_payments', new.invoice_id, jsonb_build_object(case when tg_op = 'INSERT' then 'payment' else 'payment reversed' end,
    jsonb_build_array(null, private.crm_money(new.amount) || ' ' || new.method || coalesce(' ' || new.reference, '') || coalesce(', ' || new.reverse_reason, ''))));
  perform private.crm_post(i.company_id, i.contact_id,
    case when tg_op = 'INSERT' then 'Payment received on ' || i.number else 'Payment reversed on ' || i.number end,
    private.crm_money(new.amount) || ' by ' || new.method || '. Balance due ' || private.crm_money(i.balance) || '.' || coalesce(' ' || new.reverse_reason, ''));
  return null;
end $$;
create trigger crm_payments_after after insert or update on public.crm_payments for each row execute function private.crm_payment_after();

-- the totals updates run inside the invoice guard, so let them through
create or replace function private.crm_invoice_totals(p uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s numeric; h numeric; pd numeric; was text := coalesce(current_setting('crm.action', true), '');
begin
  select coalesce(sum(amount), 0), coalesce(sum(hours), 0) into s, h from public.crm_invoice_lines where invoice_id = p;
  select coalesce(sum(amount), 0) into pd from public.crm_payments where invoice_id = p and reversed_at is null;
  perform set_config('crm.action', 'on', true);
  update public.crm_invoices i set subtotal = s, hours = h, paid = pd,
    total = s - i.discount + i.reimbursables + i.tax,
    balance = case when i.status = 'Void' then 0 else s - i.discount + i.reimbursables + i.tax - pd end,
    status = case when i.status in ('Draft','Void') then i.status
                  when pd <= 0 then 'Issued'
                  when pd >= s - i.discount + i.reimbursables + i.tax then 'Paid'
                  else 'Partially paid' end
  where id = p;
  perform set_config('crm.action', was, true);
end $$;
create or replace function private.crm_proposal_totals(p uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s numeric; h numeric; was text := coalesce(current_setting('crm.action', true), '');
begin
  select coalesce(sum(amount), 0), coalesce(sum(hours), 0) into s, h from public.crm_proposal_lines where proposal_id = p;
  perform set_config('crm.action', 'on', true);
  update public.crm_proposals set subtotal = s, hours = h, discount = round(s * discount_pct / 100, 2),
    total = s - round(s * discount_pct / 100, 2) where id = p;
  perform set_config('crm.action', was, true);
end $$;

-- ---------------------------------------------------------------- workflow: the only way to change a status
create function public.crm_doc_action(p_kind text, p_id uuid, p_action text, p_note text default null, p_extra jsonb default '{}'::jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare pr public.crm_proposals; iv public.crm_invoices; dv public.crm_deliverables; me uuid := auth.uid();
  others int; today date := (now() at time zone 'America/Chicago')::date; d int; new_id uuid; ln record; n int;
begin
  if not private.is_crm_staff() then raise exception 'Workspace staff only.'; end if;
  perform set_config('crm.action', 'on', true);

  if p_kind = 'proposal' then
    select * into pr from public.crm_proposals where id = p_id for update;
    if pr.id is null then raise exception 'Proposal not found.'; end if;
    others := private.crm_staff_count();
    if p_action = 'submit' then
      if pr.status <> 'Draft' then raise exception 'Only a draft can be submitted for approval.'; end if;
      if not exists (select 1 from public.crm_proposal_lines where proposal_id = p_id) then raise exception 'Add at least one line before submitting.'; end if;
      if pr.summary is null or pr.needs is null then raise exception 'Fill in the executive summary and the client''s needs first.'; end if;
      update public.crm_proposals set status = 'In review' where id = p_id;
    elsif p_action = 'approve' then
      if pr.status <> 'In review' then raise exception 'Only a proposal in review can be approved.'; end if;
      if others > 1 and me = coalesce(pr.updated_by, pr.created_by) then raise exception 'A second staff member must approve this proposal.'; end if;
      update public.crm_proposals set status = 'Approved', approved_by = me, approved_at = now() where id = p_id;
    elsif p_action = 'return' then
      if pr.status not in ('In review','Approved') then raise exception 'Nothing to return.'; end if;
      update public.crm_proposals set status = 'Draft', approved_by = null, approved_at = null, decision_note = p_note where id = p_id;
    elsif p_action = 'send' then
      if pr.status in ('Draft','In review') and others <= 1 and pr.discount_pct <= 10 then
        if not exists (select 1 from public.crm_proposal_lines where proposal_id = p_id) then raise exception 'Add at least one line first.'; end if;
        -- one-person office: no second approver exists
      elsif pr.status <> 'Approved' then raise exception 'The proposal must be approved before it is sent.'; end if;
      if pr.discount_pct > 10 and pr.approved_by is null then raise exception 'A discount above 10 percent needs approval.'; end if;
      update public.crm_proposals set status = 'Sent', sent_at = now(), sent_by = me, valid_until = today + pr.valid_days,
        client = private.crm_client(pr.company_id, pr.contact_id) where id = p_id;
      perform private.crm_post(pr.company_id, pr.contact_id, 'Proposal ' || pr.number || ' sent', pr.title || ', ' || private.crm_money(pr.total) || '. Valid until ' || to_char(today + pr.valid_days, 'Mon DD, YYYY') || '.');
      update public.crm_companies set status = 'Proposal Sent' where id = pr.company_id and status in ('New','Attempted','Contacted','Qualified','Nurture');
    elsif p_action in ('accept','decline','expire','withdraw') then
      if pr.status <> 'Sent' and not (p_action = 'withdraw' and pr.status in ('Draft','In review','Approved')) then raise exception 'Only a sent proposal can be marked that way.'; end if;
      if p_action = 'accept' and pr.valid_until < today and nullif(btrim(p_note), '') is null then raise exception 'This proposal expired on %. Note why it is still being accepted.', pr.valid_until; end if;
      update public.crm_proposals set status = case p_action when 'accept' then 'Accepted' when 'decline' then 'Declined' when 'expire' then 'Expired' else 'Withdrawn' end,
        decided_at = now(), decision_note = p_note where id = p_id;
      perform private.crm_post(pr.company_id, pr.contact_id, 'Proposal ' || pr.number || ' ' || case p_action when 'accept' then 'accepted' when 'decline' then 'declined' when 'expire' then 'expired' else 'withdrawn' end, coalesce(p_note, pr.title));
      if p_action = 'accept' then update public.crm_companies set status = 'Customer' where id = pr.company_id and status <> 'Customer'; end if;
      if p_action = 'decline' then update public.crm_companies set status = 'Negotiating' where id = pr.company_id and status = 'Proposal Sent'; end if;
    elsif p_action = 'revise' then
      if pr.status not in ('Sent','Declined','Expired') then raise exception 'Only a sent, declined or expired proposal can be revised.'; end if;
      update public.crm_proposals set status = 'Draft', revision = pr.revision + 1, approved_by = null, approved_at = null,
        sent_at = null, sent_by = null, valid_until = null, decided_at = null, decision_note = p_note where id = p_id;
    else raise exception 'Unknown action.'; end if;

  elsif p_kind = 'invoice' then
    select * into iv from public.crm_invoices where id = p_id for update;
    if iv.id is null then raise exception 'Invoice not found.'; end if;
    if p_action = 'issue' then
      if iv.status <> 'Draft' then raise exception 'Only a draft can be issued.'; end if;
      if not exists (select 1 from public.crm_invoice_lines where invoice_id = p_id) then raise exception 'Add at least one line first.'; end if;
      if iv.total <= 0 then raise exception 'The total must be more than zero.'; end if;
      if iv.proposal_id is not null then
        if not exists (select 1 from public.crm_proposals where id = iv.proposal_id and status = 'Accepted') then raise exception 'The linked proposal has not been accepted.'; end if;
        if (select coalesce(sum(total), 0) from public.crm_invoices where proposal_id = iv.proposal_id and status not in ('Draft','Void')) + iv.total
           > (select total from public.crm_proposals where id = iv.proposal_id) and nullif(btrim(p_note), '') is null then
          raise exception 'This invoice would bill more than the accepted proposal. Give a reason (for example, an approved change order).';
        end if;
      end if;
      d := coalesce(nullif(regexp_replace(iv.terms, '\D', '', 'g'), '')::int, 0);
      update public.crm_invoices set status = 'Issued', number = private.crm_next('I'), issued_at = now(), issued_by = me,
        invoice_date = greatest(iv.invoice_date, today), due_date = greatest(iv.invoice_date, today) + d,
        client = private.crm_client(iv.company_id, iv.contact_id), notes = coalesce(iv.notes, '') || case when nullif(btrim(p_note), '') is null then '' else E'\n' || p_note end
        where id = p_id returning * into iv;
      perform private.crm_invoice_totals(p_id);
      select * into iv from public.crm_invoices where id = p_id;
      perform private.crm_post(iv.company_id, iv.contact_id, 'Invoice ' || iv.number || ' issued', private.crm_money(iv.total) || ', due ' || to_char(iv.due_date, 'Mon DD, YYYY') || '.');
    elsif p_action = 'void' then
      if iv.status = 'Void' then raise exception 'Already void.'; end if;
      if nullif(btrim(p_note), '') is null then raise exception 'Give a reason for voiding.'; end if;
      if exists (select 1 from public.crm_payments where invoice_id = p_id and reversed_at is null) then raise exception 'Reverse the payments on this invoice first.'; end if;
      if iv.status = 'Draft' then delete from public.crm_invoices where id = p_id; return jsonb_build_object('deleted', true); end if;
      update public.crm_invoices set status = 'Void', voided_at = now(), voided_by = me, void_reason = btrim(p_note), balance = 0 where id = p_id;
      perform private.crm_post(iv.company_id, iv.contact_id, 'Invoice ' || iv.number || ' voided', btrim(p_note));
    else raise exception 'Unknown action.'; end if;

  elsif p_kind = 'deliverable' then
    select * into dv from public.crm_deliverables where id = p_id for update;
    if dv.id is null then raise exception 'Deliverable not found.'; end if;
    if p_action = 'submit' then
      if dv.status not in ('Draft','Revise and resubmit') then raise exception 'Only a draft can be submitted.'; end if;
      if exists (select 1 from unnest(array['proofread','brand','links','alt_text','captions','contrast','headings','keyboard','plain_language','sme_review','tested'])
                 k where coalesce(dv.checklist ->> k, '') not in ('true','na')) then
        raise exception 'Complete the quality and accessibility checklist before submitting.';
      end if;
      if nullif(btrim(dv.acceptance_criteria), '') is null then raise exception 'Fill in the acceptance criteria first.'; end if;
      update public.crm_deliverables set status = 'Submitted', submitted_at = now(), submitted_by = me,
        review_due = private.crm_add_business_days(today, 5), deemed_accepted_on = private.crm_add_business_days(today, 10),
        revisions = case when dv.status = 'Revise and resubmit' then dv.revisions + 1 else dv.revisions end where id = p_id;
      perform private.crm_post(dv.company_id, dv.contact_id, 'Deliverable ' || dv.number || ' submitted for review', dv.title || ' (version ' || dv.version || '). Review due ' || to_char(private.crm_add_business_days(today, 5), 'Mon DD, YYYY') || '.');
    elsif p_action in ('accept','accept_minor','revise') then
      if dv.status <> 'Submitted' then raise exception 'Only a submitted deliverable can be decided.'; end if;
      if nullif(btrim(p_extra ->> 'by'), '') is null or nullif(p_extra ->> 'date', '') is null then raise exception 'Enter who decided for the client and the date.'; end if;
      if p_action = 'revise' and nullif(btrim(p_note), '') is null then raise exception 'Note what the client asked to change.'; end if;
      update public.crm_deliverables set status = case p_action when 'accept' then 'Accepted' when 'accept_minor' then 'Accepted with minor changes' else 'Revise and resubmit' end,
        decision_by = btrim(p_extra ->> 'by'), decision_title = nullif(btrim(p_extra ->> 'title'), ''), decision_date = (p_extra ->> 'date')::date, decision_note = p_note where id = p_id;
      perform private.crm_post(dv.company_id, dv.contact_id, 'Deliverable ' || dv.number || ': ' || case p_action when 'accept' then 'accepted' when 'accept_minor' then 'accepted with minor changes' else 'revise and resubmit' end,
        dv.title || '. ' || btrim(p_extra ->> 'by') || coalesce(', ' || p_note, ''));
    elsif p_action = 'deemed' then
      if dv.status <> 'Submitted' or dv.deemed_accepted_on > today then raise exception 'The review window has not passed yet.'; end if;
      update public.crm_deliverables set status = 'Accepted', decision_by = 'Deemed accepted (no response in 10 business days)', decision_date = today where id = p_id;
      perform private.crm_post(dv.company_id, dv.contact_id, 'Deliverable ' || dv.number || ' deemed accepted', dv.title || '. No response within 10 business days.');
    else raise exception 'Unknown action.'; end if;

  else raise exception 'Unknown record type.'; end if;

  perform set_config('crm.action', '', true);
  return jsonb_build_object('ok', true);
end $$;

-- start an invoice from an accepted proposal: all lines, or one milestone's share
create function public.crm_invoice_from_proposal(p_proposal uuid, p_share numeric default 100, p_label text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare pr public.crm_proposals; inv uuid; ln record;
begin
  if not private.is_crm_staff() then raise exception 'Workspace staff only.'; end if;
  select * into pr from public.crm_proposals where id = p_proposal;
  if pr.status <> 'Accepted' then raise exception 'Only an accepted proposal can be invoiced.'; end if;
  if p_share <= 0 or p_share > 100 then raise exception 'The share must be between 1 and 100 percent.'; end if;
  insert into public.crm_invoices (company_id, contact_id, proposal_id, project, terms, discount, discount_reason)
  values (pr.company_id, pr.contact_id, pr.id, pr.title || coalesce(' (' || p_label || ')', ''), pr.payment_terms,
    round(pr.discount * p_share / 100, 2), case when pr.discount > 0 then 'Proposal discount, ' || pr.discount_pct || ' percent' end)
  returning id into inv;
  for ln in select * from public.crm_proposal_lines where proposal_id = p_proposal order by sort loop
    insert into public.crm_invoice_lines (invoice_id, sort, code, description, phase, hours, rate, rate_note)
    values (inv, ln.sort, ln.code, ln.description || case when p_share < 100 then ' (' || p_share::text || ' percent' || coalesce(', ' || p_label, '') || ')' else '' end,
      ln.phase, round(ln.hours * p_share / 100, 2), ln.rate, ln.rate_note);
  end loop;
  return inv;
end $$;

-- ---------------------------------------------------------------- access
alter table public.crm_rate_card enable row level security;
alter table public.crm_counters enable row level security;
alter table public.crm_proposals enable row level security;
alter table public.crm_proposal_lines enable row level security;
alter table public.crm_deliverables enable row level security;
alter table public.crm_invoices enable row level security;
alter table public.crm_invoice_lines enable row level security;
alter table public.crm_payments enable row level security;

do $$ declare t text; begin
  foreach t in array array['crm_rate_card','crm_proposals','crm_proposal_lines','crm_deliverables','crm_invoices','crm_invoice_lines','crm_payments'] loop
    execute format('create policy %I on public.%I for select to authenticated using ((select private.is_crm_staff()))', t || '_read', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

-- only the fields people fill in; numbers, statuses, totals, approvals and snapshots are set by the database
grant insert (company_id, contact_id, title, engagement_type, delivery_mode, audience, learners, start_date, end_date, valid_days, phases,
  summary, needs, out_of_scope, assumptions, payment_schedule, payment_terms, travel, review_days, review_cycles, discount_pct, discount_reason)
  on public.crm_proposals to authenticated;
grant update (company_id, contact_id, title, engagement_type, delivery_mode, audience, learners, start_date, end_date, valid_days, phases,
  summary, needs, out_of_scope, assumptions, payment_schedule, payment_terms, travel, review_days, review_cycles, discount_pct, discount_reason)
  on public.crm_proposals to authenticated;
create policy crm_proposals_add on public.crm_proposals for insert to authenticated with check ((select private.is_crm_staff()));
create policy crm_proposals_edit on public.crm_proposals for update to authenticated using ((select private.is_crm_staff())) with check ((select private.is_crm_staff()));

grant insert (proposal_id, sort, code, description, phase, milestone, hours, rate, rate_note), update (sort, code, description, phase, milestone, hours, rate, rate_note), delete
  on public.crm_proposal_lines to authenticated;
create policy crm_proposal_lines_add on public.crm_proposal_lines for insert to authenticated with check ((select private.is_crm_staff()));
create policy crm_proposal_lines_edit on public.crm_proposal_lines for update to authenticated using ((select private.is_crm_staff())) with check ((select private.is_crm_staff()));
create policy crm_proposal_lines_remove on public.crm_proposal_lines for delete to authenticated using ((select private.is_crm_staff()));

grant insert (proposal_id, company_id, contact_id, title, type, phase, version, due_date, purpose, summary, contents, acceptance_criteria, notes, format, location, checklist),
  update (contact_id, title, type, phase, version, due_date, purpose, summary, contents, acceptance_criteria, notes, format, location, checklist)
  on public.crm_deliverables to authenticated;
create policy crm_deliverables_add on public.crm_deliverables for insert to authenticated with check ((select private.is_crm_staff()));
create policy crm_deliverables_edit on public.crm_deliverables for update to authenticated using ((select private.is_crm_staff())) with check ((select private.is_crm_staff()));

grant insert (company_id, contact_id, proposal_id, project, po_number, invoice_date, terms, period_start, period_end, notes, discount, discount_reason, reimbursables, tax),
  update (company_id, contact_id, proposal_id, project, po_number, invoice_date, terms, period_start, period_end, notes, discount, discount_reason, reimbursables, tax)
  on public.crm_invoices to authenticated;
create policy crm_invoices_add on public.crm_invoices for insert to authenticated with check ((select private.is_crm_staff()));
create policy crm_invoices_edit on public.crm_invoices for update to authenticated using ((select private.is_crm_staff())) with check ((select private.is_crm_staff()));

grant insert (invoice_id, sort, work_date, code, description, phase, hours, rate, rate_note), update (sort, work_date, code, description, phase, hours, rate, rate_note), delete
  on public.crm_invoice_lines to authenticated;
create policy crm_invoice_lines_add on public.crm_invoice_lines for insert to authenticated with check ((select private.is_crm_staff()));
create policy crm_invoice_lines_edit on public.crm_invoice_lines for update to authenticated using ((select private.is_crm_staff())) with check ((select private.is_crm_staff()));
create policy crm_invoice_lines_remove on public.crm_invoice_lines for delete to authenticated using ((select private.is_crm_staff()));

grant insert (invoice_id, received_on, amount, method, reference, note), update (reversed_at, reverse_reason) on public.crm_payments to authenticated;
create policy crm_payments_add on public.crm_payments for insert to authenticated with check ((select private.is_crm_staff()));
create policy crm_payments_reverse on public.crm_payments for update to authenticated using ((select private.is_crm_staff())) with check ((select private.is_crm_staff()));

grant execute on all functions in schema private to authenticated;
revoke execute on function public.crm_doc_action(text, uuid, text, text, jsonb), public.crm_invoice_from_proposal(uuid, numeric, text) from public, anon;
grant execute on function public.crm_doc_action(text, uuid, text, text, jsonb), public.crm_invoice_from_proposal(uuid, numeric, text) to authenticated;
