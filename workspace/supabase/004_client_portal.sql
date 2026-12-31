-- Griffin Consulting client portal (griffinconsult.solutions/portal/)
-- Clients sign in with a Griffin Academy account. Staff grant access per client organization by email in the Workspace.
-- A client never reads a crm_* table directly: every read and action goes through the portal_* functions below, which
-- only return their own organization's sent proposals, submitted deliverables and issued invoices.
-- A shared review history (crm_doc_events) records every step by staff and clients, with versions and comments.

-- ---------------------------------------------------------------- who may use the portal
create table public.crm_portal_access (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.crm_companies (id) on delete cascade,
  contact_id uuid references public.crm_contacts (id) on delete set null,
  email text not null check (email ~ '^[^@\s,<>]+@[^@\s,<>]+\.[^@\s,<>]+$'),
  active boolean not null default true,
  last_seen timestamptz,
  created_at timestamptz not null default now(), created_by uuid,
  removed_at timestamptz, removed_by uuid
);
create unique index crm_portal_access_open on public.crm_portal_access (company_id, lower(email)) where active;
create index crm_portal_access_email on public.crm_portal_access (lower(email)) where active;

-- the organizations the signed-in person may see: their confirmed sign-in email must match an active grant
create function private.portal_companies() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select a.company_id from public.crm_portal_access a
  join auth.users u on u.id = auth.uid() and lower(u.email) = lower(a.email) and u.email_confirmed_at is not null
  join public.crm_companies c on c.id = a.company_id and not c.archived
  where a.active
$$;
create function private.portal_check(p_company uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_company is null or not exists (select 1 from private.portal_companies() x where x = p_company) then
    raise exception 'You do not have access to this organization.';
  end if;
end $$;
create function private.portal_name() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(btrim(concat_ws(' ', p.first_name, p.last_name)), ''), u.email)
  from auth.users u left join public.profiles p on p.id = u.id where u.id = auth.uid()
$$;

-- ---------------------------------------------------------------- shared review history
create table public.crm_doc_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  kind text not null check (kind in ('proposal','deliverable','invoice')),
  doc_id uuid not null,
  company_id uuid not null,
  event text not null,
  version text,
  note text,
  side text not null check (side in ('staff','client')),
  by_user uuid, by_name text
);
create index crm_doc_events_doc on public.crm_doc_events (doc_id, at);
create index crm_doc_events_company on public.crm_doc_events (company_id, at desc);

create function private.crm_doc_event() returns trigger
language plpgsql security definer set search_path = '' as $$
declare side text := case when coalesce(current_setting('crm.side', true), '') = 'client' then 'client' else 'staff' end;
  who text; k text; v text; note text;
begin
  if new.status is not distinct from old.status and not (tg_table_name = 'crm_deliverables' and new.status = 'Submitted'
     and to_jsonb(new) ->> 'version' is distinct from to_jsonb(old) ->> 'version') then return null; end if;
  who := case when side = 'client' then private.portal_name() else (select name from public.crm_staff where user_id = auth.uid()) end;
  if tg_table_name = 'crm_proposals' then k := 'proposal'; v := 'v' || ((to_jsonb(new) ->> 'revision')::int + 1) || '.0'; note := to_jsonb(new) ->> 'decision_note';
  elsif tg_table_name = 'crm_deliverables' then k := 'deliverable'; v := 'v' || (to_jsonb(new) ->> 'version'); note := case when new.status = 'Submitted' then null else to_jsonb(new) ->> 'decision_note' end;
  else k := 'invoice'; v := null; note := to_jsonb(new) ->> 'void_reason'; end if;
  insert into public.crm_doc_events (kind, doc_id, company_id, event, version, note, side, by_user, by_name)
  values (k, new.id, new.company_id, case when tg_table_name = 'crm_proposals' and old.status in ('Sent','Declined','Expired') and new.status = 'Draft' then 'Revising' else new.status end,
    v, note, side, auth.uid(), coalesce(who, 'Griffin Consulting'));
  return null;
end $$;
create trigger crm_proposals_event after update on public.crm_proposals for each row execute function private.crm_doc_event();
create trigger crm_deliverables_event after update on public.crm_deliverables for each row execute function private.crm_doc_event();
create trigger crm_invoices_event after update on public.crm_invoices for each row execute function private.crm_doc_event();

-- ---------------------------------------------------------------- signature and purchase order on proposals
alter table public.crm_proposals
  add column client_po text check (client_po is null or length(client_po) <= 60),
  add column signed_name text, add column signed_title text, add column signed_at timestamptz, add column signed_ip text, add column signed_user uuid;

create or replace function public.crm_invoice_from_proposal(p_proposal uuid, p_share numeric default 100, p_label text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare pr public.crm_proposals; inv uuid; ln record;
begin
  if not private.is_crm_staff() then raise exception 'Workspace staff only.'; end if;
  select * into pr from public.crm_proposals where id = p_proposal;
  if pr.status <> 'Accepted' then raise exception 'Only an accepted proposal can be invoiced.'; end if;
  if p_share <= 0 or p_share > 100 then raise exception 'The share must be between 1 and 100 percent.'; end if;
  insert into public.crm_invoices (company_id, contact_id, proposal_id, project, po_number, terms, discount, discount_reason)
  values (pr.company_id, pr.contact_id, pr.id, pr.title || coalesce(' (' || p_label || ')', ''), pr.client_po, pr.payment_terms,
    round(pr.discount * p_share / 100, 2), case when pr.discount > 0 then 'Proposal discount, ' || pr.discount_pct || ' percent' end)
  returning id into inv;
  for ln in select * from public.crm_proposal_lines where proposal_id = p_proposal order by sort loop
    insert into public.crm_invoice_lines (invoice_id, sort, code, description, phase, hours, rate, rate_note)
    values (inv, ln.sort, ln.code, ln.description || case when p_share < 100 then ' (' || p_share::text || ' percent' || coalesce(', ' || p_label, '') || ')' else '' end,
      ln.phase, round(ln.hours * p_share / 100, 2), ln.rate, ln.rate_note);
  end loop;
  return inv;
end $$;

-- ---------------------------------------------------------------- what the portal shows
create function public.portal_load(p_company uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cos jsonb; co uuid; c public.crm_companies; today date := (now() at time zone 'America/Chicago')::date;
begin
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name) order by x.name), '[]') into cos
    from public.crm_companies x where x.id in (select private.portal_companies());
  if jsonb_array_length(cos) = 0 then return jsonb_build_object('companies', cos, 'name', private.portal_name()); end if;
  co := coalesce(p_company, (cos -> 0 ->> 'id')::uuid);
  perform private.portal_check(co);
  update public.crm_portal_access a set last_seen = now() from auth.users u
    where u.id = auth.uid() and lower(u.email) = lower(a.email) and a.company_id = co and a.active;
  select * into c from public.crm_companies where id = co;
  return jsonb_build_object(
    'name', private.portal_name(), 'today', today, 'companies', cos,
    'company', jsonb_build_object('id', c.id, 'name', c.name, 'street', c.street, 'city', c.city, 'state', c.state, 'zip', c.zip, 'phone', c.phone, 'email', c.email),
    'proposals', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', p.id, 'number', p.number, 'revision', p.revision, 'status', p.status, 'title', p.title, 'engagement_type', p.engagement_type, 'delivery_mode', p.delivery_mode,
        'audience', p.audience, 'learners', p.learners, 'start_date', p.start_date, 'end_date', p.end_date, 'phases', p.phases, 'summary', p.summary, 'needs', p.needs,
        'out_of_scope', p.out_of_scope, 'assumptions', p.assumptions, 'payment_schedule', p.payment_schedule, 'payment_terms', p.payment_terms, 'travel', p.travel,
        'review_days', p.review_days, 'review_cycles', p.review_cycles, 'discount_pct', p.discount_pct, 'discount_reason', p.discount_reason, 'subtotal', p.subtotal,
        'discount', p.discount, 'total', p.total, 'hours', p.hours, 'client', p.client, 'sent_at', p.sent_at, 'valid_days', p.valid_days, 'valid_until', p.valid_until,
        'decided_at', p.decided_at, 'decision_note', p.decision_note, 'client_po', p.client_po, 'signed_name', p.signed_name, 'signed_title', p.signed_title, 'signed_at', p.signed_at,
        'lines', (select coalesce(jsonb_agg(to_jsonb(l) - 'id' - 'proposal_id' - 'rate_note' order by l.sort), '[]')
                  from public.crm_proposal_lines l where l.proposal_id = p.id)) order by p.sent_at desc), '[]')
      from public.crm_proposals p where p.company_id = co and p.status in ('Sent','Accepted','Declined','Expired')),
    'deliverables', (select coalesce(jsonb_agg(to_jsonb(d) - 'created_by' - 'updated_by' - 'submitted_by' - 'contact_id' - 'company_id' order by d.number), '[]')
      from public.crm_deliverables d where d.company_id = co and (d.status <> 'Draft' or d.submitted_at is not null)),
    'invoices', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', i.id, 'number', i.number, 'status', i.status, 'proposal_id', i.proposal_id, 'project', i.project, 'po_number', i.po_number, 'invoice_date', i.invoice_date,
        'terms', i.terms, 'due_date', i.due_date, 'period_start', i.period_start, 'period_end', i.period_end, 'notes', i.notes, 'discount', i.discount,
        'discount_reason', i.discount_reason, 'reimbursables', i.reimbursables, 'tax', i.tax, 'subtotal', i.subtotal, 'total', i.total, 'paid', i.paid,
        'balance', i.balance, 'hours', i.hours, 'client', i.client, 'void_reason', i.void_reason,
        'lines', (select coalesce(jsonb_agg(to_jsonb(l) - 'id' - 'invoice_id' - 'rate_note' order by l.sort), '[]')
                  from public.crm_invoice_lines l where l.invoice_id = i.id),
        'payments', (select coalesce(jsonb_agg(jsonb_build_object('received_on', y.received_on, 'amount', y.amount, 'method', y.method) order by y.received_on), '[]')
                  from public.crm_payments y where y.invoice_id = i.id and y.reversed_at is null)) order by i.invoice_date desc), '[]')
      from public.crm_invoices i where i.company_id = co and i.status <> 'Draft'),
    'events', (select coalesce(jsonb_agg(jsonb_build_object('at', e.at, 'kind', e.kind, 'doc_id', e.doc_id, 'event', e.event, 'version', e.version, 'note', e.note,
        'side', e.side, 'by_name', case when e.side = 'staff' then coalesce(e.by_name, 'Griffin Consulting') else e.by_name end) order by e.at), '[]')
      from public.crm_doc_events e where e.company_id = co),
    'files', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'at', a.occurred_at, 'subject', a.subject, 'body', a.body, 'file_path', a.file_path, 'file_name', a.file_name) order by a.occurred_at desc), '[]')
      from public.crm_activities a where a.company_id = co and a.file_path like 'portal/' || co::text || '/%'));
end $$;

-- ---------------------------------------------------------------- what a client can do
create function private.portal_ip() returns text
language sql stable set search_path = '' as $$
  select left(split_part(coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-forwarded-for', ''), ',', 1), 60)
$$;

create function public.portal_sign_proposal(p_id uuid, p_name text, p_title text, p_agree boolean, p_po text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare pr public.crm_proposals; today date := (now() at time zone 'America/Chicago')::date;
begin
  select * into pr from public.crm_proposals where id = p_id for update;
  perform private.portal_check(pr.company_id);
  if pr.status <> 'Sent' then raise exception 'This proposal is % and cannot be accepted.', lower(pr.status); end if;
  if pr.valid_until < today then raise exception 'This proposal expired on %. Ask Griffin Consulting for an updated version.', to_char(pr.valid_until, 'Mon DD, YYYY'); end if;
  if not coalesce(p_agree, false) then raise exception 'Check the box to agree to the proposal''s terms.'; end if;
  if nullif(btrim(p_name), '') is null or nullif(btrim(p_title), '') is null then raise exception 'Type your full name and title to sign.'; end if;
  perform set_config('crm.action', 'on', true); perform set_config('crm.side', 'client', true);
  update public.crm_proposals set status = 'Accepted', decided_at = now(), signed_name = left(btrim(p_name), 120), signed_title = left(btrim(p_title), 120),
    signed_at = now(), signed_ip = private.portal_ip(), signed_user = auth.uid(), client_po = coalesce(nullif(left(btrim(p_po), 60), ''), pr.client_po),
    decision_note = 'Signed in the client portal by ' || btrim(p_name) || ', ' || btrim(p_title) where id = p_id;
  perform private.crm_post(pr.company_id, pr.contact_id, 'Proposal ' || pr.number || ' accepted in the client portal',
    btrim(p_name) || ', ' || btrim(p_title) || ' signed for ' || private.crm_money(pr.total) || coalesce('. PO ' || nullif(btrim(p_po), ''), '') || '.');
  update public.crm_companies set status = 'Customer' where id = pr.company_id and status <> 'Customer';
  perform set_config('crm.action', '', true); perform set_config('crm.side', '', true);
  return jsonb_build_object('ok', true);
end $$;

create function public.portal_decline_proposal(p_id uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare pr public.crm_proposals;
begin
  select * into pr from public.crm_proposals where id = p_id for update;
  perform private.portal_check(pr.company_id);
  if pr.status <> 'Sent' then raise exception 'This proposal is % and cannot be declined.', lower(pr.status); end if;
  if nullif(btrim(p_reason), '') is null then raise exception 'Tell us why, so we can improve the proposal.'; end if;
  perform set_config('crm.action', 'on', true); perform set_config('crm.side', 'client', true);
  update public.crm_proposals set status = 'Declined', decided_at = now(), decision_note = left(btrim(p_reason), 2000) || ' (' || private.portal_name() || ')' where id = p_id;
  perform private.crm_post(pr.company_id, pr.contact_id, 'Proposal ' || pr.number || ' declined in the client portal', private.portal_name() || ': ' || btrim(p_reason));
  update public.crm_companies set status = 'Negotiating' where id = pr.company_id and status = 'Proposal Sent';
  perform set_config('crm.action', '', true); perform set_config('crm.side', '', true);
  return jsonb_build_object('ok', true);
end $$;

create function public.portal_set_po(p_id uuid, p_po text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare pr public.crm_proposals;
begin
  select * into pr from public.crm_proposals where id = p_id for update;
  perform private.portal_check(pr.company_id);
  if pr.status <> 'Accepted' then raise exception 'A purchase order can be added once the proposal is accepted.'; end if;
  if nullif(btrim(p_po), '') is null then raise exception 'Enter the purchase order number.'; end if;
  perform set_config('crm.action', 'on', true);
  update public.crm_proposals set client_po = left(btrim(p_po), 60) where id = p_id;
  update public.crm_invoices set po_number = left(btrim(p_po), 60) where proposal_id = p_id and status = 'Draft';
  perform set_config('crm.action', '', true);
  insert into public.crm_doc_events (kind, doc_id, company_id, event, version, note, side, by_user, by_name)
  values ('proposal', p_id, pr.company_id, 'Purchase order added', 'v' || (pr.revision + 1) || '.0', 'PO ' || btrim(p_po), 'client', auth.uid(), private.portal_name());
  perform private.crm_post(pr.company_id, pr.contact_id, 'Purchase order for ' || pr.number, 'PO ' || btrim(p_po) || ', added in the client portal by ' || private.portal_name() || '.');
  return jsonb_build_object('ok', true);
end $$;

create function public.portal_decide_deliverable(p_id uuid, p_decision text, p_note text, p_title text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare dv public.crm_deliverables; today date := (now() at time zone 'America/Chicago')::date; st text;
begin
  select * into dv from public.crm_deliverables where id = p_id for update;
  perform private.portal_check(dv.company_id);
  if dv.status <> 'Submitted' then raise exception 'This deliverable is not waiting for your review.'; end if;
  st := case p_decision when 'accept' then 'Accepted' when 'accept_minor' then 'Accepted with minor changes' when 'revise' then 'Revise and resubmit' end;
  if st is null then raise exception 'Choose a decision.'; end if;
  if p_decision <> 'accept' and nullif(btrim(p_note), '') is null then raise exception 'Describe the changes you need.'; end if;
  perform set_config('crm.action', 'on', true); perform set_config('crm.side', 'client', true);
  update public.crm_deliverables set status = st, decision_by = private.portal_name(), decision_title = nullif(left(btrim(p_title), 120), ''),
    decision_date = today, decision_note = nullif(left(btrim(p_note), 4000), '') where id = p_id;
  perform private.crm_post(dv.company_id, dv.contact_id, 'Deliverable ' || dv.number || ' v' || dv.version || ': ' || lower(st) || ' in the client portal',
    dv.title || '. ' || private.portal_name() || coalesce(': ' || nullif(btrim(p_note), ''), '.'));
  perform set_config('crm.action', '', true); perform set_config('crm.side', '', true);
  return jsonb_build_object('ok', true);
end $$;

create function public.portal_payment_notice(p_invoice uuid, p_amount numeric, p_method text, p_on date, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare iv public.crm_invoices;
begin
  select * into iv from public.crm_invoices where id = p_invoice;
  perform private.portal_check(iv.company_id);
  if iv.status not in ('Issued','Partially paid') then raise exception 'This invoice has no balance due.'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > iv.balance then raise exception 'Enter an amount up to the balance due of %.', private.crm_money(iv.balance); end if;
  if p_method not in ('Check','ACH','Wire','Other') then raise exception 'Choose how it was sent.'; end if;
  if coalesce(p_note, '') ~ '\d{9,}' then raise exception 'Please do not enter account or card numbers.'; end if;
  insert into public.crm_doc_events (kind, doc_id, company_id, event, note, side, by_user, by_name)
  values ('invoice', p_invoice, iv.company_id, 'Client reports payment sent', private.crm_money(p_amount) || ' by ' || p_method || ' on ' || to_char(p_on, 'Mon DD, YYYY') || coalesce('. ' || nullif(btrim(p_note), ''), ''),
    'client', auth.uid(), private.portal_name());
  perform private.crm_post(iv.company_id, iv.contact_id, 'Client reports payment sent on ' || iv.number,
    private.portal_name() || ': ' || private.crm_money(p_amount) || ' by ' || p_method || ' on ' || to_char(p_on, 'Mon DD, YYYY') || '. Record it once received.');
  return jsonb_build_object('ok', true);
end $$;

-- a file the client uploaded to portal/<company>/...; it appears on the company's timeline for staff
create function public.portal_record_upload(p_company uuid, p_path text, p_name text, p_label text, p_kind text default null, p_doc uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare doc_company uuid;
begin
  perform private.portal_check(p_company);
  if p_path not like 'portal/' || p_company::text || '/%' or not exists (select 1 from storage.objects where bucket_id = 'crm-files' and name = p_path) then
    raise exception 'That upload was not found.';
  end if;
  if p_label not in ('Purchase order','Signed contract','Source material','Feedback','Remittance advice','W-9 or vendor form','Other') then raise exception 'Choose what the file is.'; end if;
  if p_doc is not null then
    select company_id into doc_company from (select company_id from public.crm_proposals where id = p_doc union all select company_id from public.crm_deliverables where id = p_doc
      union all select company_id from public.crm_invoices where id = p_doc) x limit 1;
    if doc_company is distinct from p_company then raise exception 'That record is not yours.'; end if;
    insert into public.crm_doc_events (kind, doc_id, company_id, event, note, side, by_user, by_name)
    values (p_kind, p_doc, p_company, 'File uploaded', p_label || ': ' || left(p_name, 200), 'client', auth.uid(), private.portal_name());
  end if;
  insert into public.crm_activities (type, company_id, subject, body, file_path, file_name, created_by)
  values ('comment', p_company, 'Client portal upload: ' || p_label, 'Uploaded by ' || private.portal_name() || '.', p_path, left(p_name, 200), auth.uid());
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- staff: grant and remove access
create function public.crm_portal_grant(p_company uuid, p_email text, p_contact uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare r uuid;
begin
  if not private.is_crm_staff() then raise exception 'Workspace staff only.'; end if;
  if exists (select 1 from public.crm_staff where lower(email) = lower(btrim(p_email))) then raise exception 'That is a staff email. Staff use the Workspace.'; end if;
  insert into public.crm_portal_access (company_id, contact_id, email, created_by) values (p_company, p_contact, lower(btrim(p_email)), auth.uid()) returning id into r;
  perform private.crm_post(p_company, p_contact, 'Client portal access granted', lower(btrim(p_email)));
  return r;
end $$;
create function public.crm_portal_revoke(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.crm_portal_access;
begin
  if not private.is_crm_staff() then raise exception 'Workspace staff only.'; end if;
  update public.crm_portal_access set active = false, removed_at = now(), removed_by = auth.uid() where id = p_id and active returning * into a;
  if a.id is not null then perform private.crm_post(a.company_id, a.contact_id, 'Client portal access removed', a.email); end if;
end $$;

-- ---------------------------------------------------------------- access
alter table public.crm_portal_access enable row level security;
alter table public.crm_doc_events enable row level security;
create policy crm_portal_access_read on public.crm_portal_access for select to authenticated using ((select private.is_crm_staff()));
create policy crm_doc_events_read on public.crm_doc_events for select to authenticated using ((select private.is_crm_staff()));
grant select on public.crm_portal_access, public.crm_doc_events to authenticated;

-- clients upload to, and read back from, their own organization's folder only
create policy crm_files_portal_add on storage.objects for insert to authenticated
  with check (bucket_id = 'crm-files' and (storage.foldername(name))[1] = 'portal'
              and (storage.foldername(name))[2] in (select x::text from private.portal_companies() x));
create policy crm_files_portal_read on storage.objects for select to authenticated
  using (bucket_id = 'crm-files' and (storage.foldername(name))[1] = 'portal'
         and (storage.foldername(name))[2] in (select x::text from private.portal_companies() x));

grant execute on all functions in schema private to authenticated;
revoke execute on function public.portal_load(uuid), public.portal_sign_proposal(uuid, text, text, boolean, text), public.portal_decline_proposal(uuid, text),
  public.portal_set_po(uuid, text), public.portal_decide_deliverable(uuid, text, text, text), public.portal_payment_notice(uuid, numeric, text, date, text),
  public.portal_record_upload(uuid, text, text, text, text, uuid), public.crm_portal_grant(uuid, text, uuid), public.crm_portal_revoke(uuid) from public, anon;
grant execute on function public.portal_load(uuid), public.portal_sign_proposal(uuid, text, text, boolean, text), public.portal_decline_proposal(uuid, text),
  public.portal_set_po(uuid, text), public.portal_decide_deliverable(uuid, text, text, text), public.portal_payment_notice(uuid, numeric, text, date, text),
  public.portal_record_upload(uuid, text, text, text, text, uuid), public.crm_portal_grant(uuid, text, uuid), public.crm_portal_revoke(uuid) to authenticated;

-- clients send purchase orders, contracts and source material, often as Word or Excel files
update storage.buckets set allowed_mime_types = array['application/pdf','image/jpeg','image/png','image/webp','image/tiff',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/msword',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-excel','text/csv',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation']
where id = 'crm-files';
