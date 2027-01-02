-- 012: document files. Any file (an RFP, a signed contract, a certificate of insurance, client source material)
-- is uploaded to Documents, indexed (what it is, dates, who it came from, confidentiality), and linked to one or
-- more companies, contacts, proposals, contracts, engagements, invoices or deliverables. Indexing either puts the
-- file into the workflow (straight to Active, or to a second partner's review for binding types) or keeps it out
-- as reference only, with a reason. Partners only: analysts never see these files.

-- ---------------------------------------------------------------- document types (the dropdown on the indexing screen)
create table public.crm_doc_types (
  code text primary key check (code ~ '^[a-z0-9_]{2,40}$'),
  name text not null check (btrim(name) <> ''),
  category text not null,
  needs_review boolean not null default false,   -- a second partner approves before the file is Active
  tracks_expiry boolean not null default false,  -- an expiration date is required, and Home warns 30 days before
  default_confidentiality text not null default 'Internal' check (default_confidentiality in ('Internal','Confidential','Restricted')),
  hint text,
  active boolean not null default true,
  sort int not null default 0
);
insert into public.crm_doc_types (code, name, category, needs_review, tracks_expiry, default_confidentiality, hint, sort) values
 ('rfp',              'RFP, RFQ or solicitation',                         'Procurement and bids', false, false, 'Internal', 'Link it to the issuing company. Reference number: the solicitation number.', 10),
 ('addendum',         'Solicitation addendum',                            'Procurement and bids', false, false, 'Internal', 'Reference number: the solicitation number and addendum number.', 20),
 ('bid_qa',           'Bid questions and answers',                        'Procurement and bids', false, false, 'Internal', null, 30),
 ('bid_submission',   'Our bid or proposal submission',                   'Procurement and bids', true,  false, 'Confidential', 'The final package as submitted. A second partner confirms it is the submitted version.', 40),
 ('bid_form',         'Bid form, affidavit or required form',             'Procurement and bids', true,  false, 'Confidential', 'Signed forms that go with a bid.', 50),
 ('award',            'Award or notice of intent',                        'Procurement and bids', false, false, 'Internal', null, 60),
 ('bid_result',       'Bid tabulation or regret letter',                  'Procurement and bids', false, false, 'Internal', null, 70),
 ('contract',         'Signed contract or agreement',                     'Contracts and agreements', true, true, 'Confidential', 'Expiration date: the contract end date.', 110),
 ('contract_draft',   'Contract draft or redline',                        'Contracts and agreements', false, false, 'Confidential', null, 120),
 ('amendment',        'Amendment or change order',                        'Contracts and agreements', true, false, 'Confidential', null, 130),
 ('nda',              'Nondisclosure agreement',                          'Contracts and agreements', true, true, 'Confidential', null, 140),
 ('msa',              'Master services agreement or standard terms',      'Contracts and agreements', true, true, 'Confidential', null, 150),
 ('sow',              'Statement of work',                                'Contracts and agreements', false, false, 'Confidential', null, 160),
 ('po',               'Purchase order',                                   'Contracts and agreements', false, false, 'Internal', 'Reference number: the PO number.', 170),
 ('coi',              'Certificate of insurance',                         'Compliance and vendor records', true, true, 'Internal', 'Expiration date: the earliest policy end date on the certificate.', 210),
 ('w9',               'W-9',                                              'Compliance and vendor records', false, false, 'Restricted', 'Contains a tax ID: Restricted, so it is never emailed as a link.', 220),
 ('license',          'Business license or registration',                 'Compliance and vendor records', false, true, 'Internal', null, 230),
 ('certification',    'Certification (SDVOSB, VOSB, SAM.gov, MBE and others)', 'Compliance and vendor records', false, true, 'Internal', null, 240),
 ('vendor_reg',       'Vendor registration or supplier form',             'Compliance and vendor records', false, false, 'Confidential', null, 250),
 ('tax_exempt',       'Tax exemption certificate',                        'Compliance and vendor records', false, true, 'Internal', null, 260),
 ('policy_ack',       'Signed policy or compliance acknowledgment',       'Compliance and vendor records', false, false, 'Internal', null, 270),
 ('vendor_bill',      'Bill from a vendor or subcontractor',              'Finance', false, false, 'Confidential', 'Reference number: their invoice number.', 310),
 ('receipt',          'Receipt',                                          'Finance', false, false, 'Confidential', null, 320),
 ('remittance',       'Payment or remittance record',                     'Finance', false, false, 'Confidential', null, 330),
 ('source_material',  'Client source material (policies, manuals, guides)', 'Client and project', false, false, 'Confidential', null, 410),
 ('client_data',      'Client data or survey results',                    'Client and project', false, false, 'Restricted', 'Personnel or survey data: Restricted, so it is never emailed as a link.', 420),
 ('meeting_notes',    'Meeting notes or minutes',                         'Client and project', false, false, 'Internal', null, 430),
 ('correspondence',   'Letter or correspondence',                         'Client and project', false, false, 'Internal', null, 440),
 ('deliverable_file', 'Deliverable file or draft',                        'Client and project', false, false, 'Confidential', null, 450),
 ('signed_approval',  'Signed approval or sign-off',                      'Client and project', true, false, 'Confidential', null, 460),
 ('capability',       'Capability statement',                             'Business and marketing', false, false, 'Internal', null, 510),
 ('resume',           'Resume or bio',                                    'Business and marketing', false, false, 'Internal', null, 520),
 ('reference_letter', 'Reference or recommendation letter',               'Business and marketing', false, false, 'Internal', null, 530),
 ('work_sample',      'Work sample',                                      'Business and marketing', false, false, 'Internal', null, 540),
 ('template',         'Template or boilerplate',                          'Business and marketing', false, false, 'Internal', null, 550),
 ('other',            'Other',                                            'Other', false, false, 'Internal', 'Say what it is in the description.', 900);

-- ---------------------------------------------------------------- files
create table public.crm_files (
  id uuid primary key default gen_random_uuid(),
  number text unique,
  title text check (title is null or btrim(title) <> ''),
  doc_type text references public.crm_doc_types (code),
  description text check (length(description) <= 4000),
  file_path text not null unique check (file_path like 'docs/%'),
  file_name text not null,
  mime_type text, size_bytes bigint check (size_bytes >= 0), sha256 text check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$'),
  status text not null default 'Needs indexing' check (status in ('Needs indexing','In review','Active','Excluded','Superseded','Archived')),
  direction text check (direction in ('Received','Sent','Internal')),
  source text not null default 'Upload' check (source in ('Upload','Email','Client portal','Scan','Generated')),
  counterparty text,            -- who it came from or who issued it
  reference_no text,            -- solicitation, PO, policy, license or invoice number
  document_date date, received_on date, effective_on date, expires_on date,
  confidentiality text not null default 'Internal' check (confidentiality in ('Internal','Confidential','Restricted')),
  tags text[] not null default '{}',
  owner uuid references public.crm_staff (user_id) on delete set null,
  version int not null default 1 check (version >= 1),
  supersedes uuid references public.crm_files (id) on delete set null,
  retain_until date,
  excluded_reason text, review_note text,
  indexed_at timestamptz, indexed_by uuid, reviewed_at timestamptz, reviewed_by uuid,
  created_at timestamptz not null default now(), created_by uuid,
  updated_at timestamptz not null default now(), updated_by uuid,
  check (expires_on is null or effective_on is null or expires_on >= effective_on)
);
create index crm_files_status on public.crm_files (status);
create index crm_files_expiry on public.crm_files (expires_on) where status = 'Active';
create index crm_files_sha on public.crm_files (sha256);

-- one row per record a file belongs to; exactly one target per row
create table public.crm_file_links (
  id uuid primary key default gen_random_uuid(),
  file_id uuid not null references public.crm_files (id) on delete cascade,
  company_id uuid references public.crm_companies (id) on delete cascade,
  contact_id uuid references public.crm_contacts (id) on delete cascade,
  proposal_id uuid references public.crm_proposals (id) on delete cascade,
  agreement_id uuid references public.crm_agreements (id) on delete cascade,
  engagement_id uuid references public.crm_engagements (id) on delete cascade,
  invoice_id uuid references public.crm_invoices (id) on delete cascade,
  deliverable_id uuid references public.crm_deliverables (id) on delete cascade,
  role text check (length(role) <= 80),
  created_at timestamptz not null default now(), created_by uuid default auth.uid(),
  check (num_nonnulls(company_id, contact_id, proposal_id, agreement_id, engagement_id, invoice_id, deliverable_id) = 1)
);
create unique index crm_file_links_once on public.crm_file_links
  (file_id, coalesce(company_id, contact_id, proposal_id, agreement_id, engagement_id, invoice_id, deliverable_id));
create index crm_file_links_company on public.crm_file_links (company_id) where company_id is not null;
create index crm_file_links_contact on public.crm_file_links (contact_id) where contact_id is not null;
create index crm_file_links_proposal on public.crm_file_links (proposal_id) where proposal_id is not null;
create index crm_file_links_agreement on public.crm_file_links (agreement_id) where agreement_id is not null;
create index crm_file_links_engagement on public.crm_file_links (engagement_id) where engagement_id is not null;
create index crm_file_links_invoice on public.crm_file_links (invoice_id) where invoice_id is not null;
create index crm_file_links_deliverable on public.crm_file_links (deliverable_id) where deliverable_id is not null;

-- every time files are emailed as secure links
create table public.crm_file_sends (
  id uuid primary key default gen_random_uuid(),
  file_ids uuid[] not null check (cardinality(file_ids) between 1 and 20),
  outbox_id uuid references public.crm_outbox (id) on delete set null,
  to_email text not null,
  company_id uuid references public.crm_companies (id) on delete set null,
  contact_id uuid references public.crm_contacts (id) on delete set null,
  links_expire_at timestamptz not null,
  sent_by uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- stamps and guards
create or replace function private.crm_file_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
declare act boolean := coalesce(current_setting('crm.action', true), '') = 'on';
begin
  if tg_op = 'INSERT' then
    new.number := private.crm_next('F'); new.created_at := now(); new.created_by := auth.uid(); new.updated_at := now(); new.updated_by := auth.uid();
    if not act then
      new.status := 'Needs indexing'; new.indexed_at := null; new.indexed_by := null; new.reviewed_at := null; new.reviewed_by := null;
    end if;
    new.owner := coalesce(new.owner, auth.uid());
    return new;
  end if;
  new.id := old.id; new.number := old.number; new.file_path := old.file_path; new.file_name := old.file_name; new.mime_type := old.mime_type;
  new.size_bytes := old.size_bytes; new.sha256 := old.sha256; new.created_at := old.created_at; new.created_by := old.created_by;
  if not act then   -- workflow fields change only through the functions below
    new.status := old.status; new.indexed_at := old.indexed_at; new.indexed_by := old.indexed_by; new.reviewed_at := old.reviewed_at;
    new.reviewed_by := old.reviewed_by; new.excluded_reason := old.excluded_reason; new.review_note := old.review_note;
    new.version := old.version; new.supersedes := old.supersedes;
  end if;
  new.updated_at := now(); new.updated_by := auth.uid();
  perform private.crm_audit_diff(to_jsonb(old), to_jsonb(new), tg_table_name, new.id, array['updated_at','updated_by']);
  return new;
end $$;
create trigger crm_files_stamp before insert or update on public.crm_files for each row execute function private.crm_file_stamp();

-- the company and contact a linked record belongs to, so the timeline shows the file
create or replace function private.crm_file_link_owner(l public.crm_file_links, out co uuid, out ct uuid)
language plpgsql stable security definer set search_path = '' as $$
begin
  co := l.company_id; ct := l.contact_id;
  if l.proposal_id is not null then select company_id, contact_id into co, ct from public.crm_proposals where id = l.proposal_id;
  elsif l.agreement_id is not null then select company_id, contact_id into co, ct from public.crm_agreements where id = l.agreement_id;
  elsif l.engagement_id is not null then select company_id, contact_id into co, ct from public.crm_engagements where id = l.engagement_id;
  elsif l.invoice_id is not null then select company_id, contact_id into co, ct from public.crm_invoices where id = l.invoice_id;
  elsif l.deliverable_id is not null then select company_id, contact_id into co, ct from public.crm_deliverables where id = l.deliverable_id;
  end if;
end $$;

create or replace function private.crm_file_log(p_file uuid, p_only uuid[] default null)
returns void language plpgsql security definer set search_path = '' as $$
declare f public.crm_files; l public.crm_file_links; o record; tname text; done uuid[] := '{}';
begin
  select * into f from public.crm_files where id = p_file;
  select name into tname from public.crm_doc_types where code = f.doc_type;
  for l in select * from public.crm_file_links where file_id = p_file and (p_only is null or id = any(p_only)) loop
    select * into o from private.crm_file_link_owner(l);
    if (o.co is null and o.ct is null) or coalesce(o.co, o.ct) = any(done) then continue; end if;
    done := done || coalesce(o.co, o.ct);
    insert into public.crm_activities (type, company_id, contact_id, subject, body, file_path, file_name, created_by)
    values ('link', o.co, o.ct, 'Document filed: ' || coalesce(f.title, f.file_name),
            concat_ws(' · ', f.number, tname, nullif(f.reference_no, ''), case when f.status = 'In review' then 'waiting for review' end),
            f.file_path, f.file_name, auth.uid());
  end loop;
end $$;

-- approve a file: older versions it replaces are marked Superseded
create or replace function private.crm_file_activate(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s uuid;
begin
  update public.crm_files set status = 'Active' where id = p_id returning supersedes into s;
  if s is not null then update public.crm_files set status = 'Superseded' where id = s and status in ('Active','In review','Excluded'); end if;
end $$;

-- ---------------------------------------------------------------- indexing
-- p_decision: 'save' keeps the current state (a draft), 'workflow' files it (Active, or In review for binding types),
-- 'exclude' keeps it out of the workflow as reference only.
create or replace function public.crm_file_index(p_id uuid, p_data jsonb, p_links jsonb, p_decision text)
returns text language plpgsql security definer set search_path = '' as $$
declare f public.crm_files; t public.crm_doc_types; was text; old_type text; nextst text; n int; old_links uuid[]; new_ids uuid[]; x jsonb; k text; tgt uuid; lid uuid;
  cols constant text[] := array['company','contact','proposal','agreement','engagement','invoice','deliverable'];
begin
  if not private.is_crm_staff() then raise exception 'Partners only.'; end if;
  if p_decision not in ('save','workflow','exclude') then raise exception 'Unknown decision.'; end if;
  select * into f from public.crm_files where id = p_id for update;
  if f.id is null then raise exception 'That file was not found.'; end if;
  if f.status in ('Superseded','Archived') then raise exception 'Restore the file before indexing it again.'; end if;
  if jsonb_typeof(coalesce(p_links, '[]')) <> 'array' or jsonb_array_length(coalesce(p_links, '[]')) > 40 then raise exception 'Too many links.'; end if;
  was := f.status; old_type := f.doc_type;
  perform set_config('crm.action', 'on', true);

  update public.crm_files set
    title = nullif(btrim(p_data ->> 'title'), ''),
    doc_type = nullif(p_data ->> 'doc_type', ''),
    description = nullif(btrim(p_data ->> 'description'), ''),
    direction = nullif(p_data ->> 'direction', ''),
    source = coalesce(nullif(p_data ->> 'source', ''), source),
    counterparty = nullif(btrim(p_data ->> 'counterparty'), ''),
    reference_no = nullif(btrim(p_data ->> 'reference_no'), ''),
    document_date = nullif(p_data ->> 'document_date', '')::date,
    received_on = nullif(p_data ->> 'received_on', '')::date,
    effective_on = nullif(p_data ->> 'effective_on', '')::date,
    expires_on = nullif(p_data ->> 'expires_on', '')::date,
    retain_until = nullif(p_data ->> 'retain_until', '')::date,
    confidentiality = coalesce(nullif(p_data ->> 'confidentiality', ''), confidentiality),
    tags = coalesce((select array_agg(distinct btrim(v)) from jsonb_array_elements_text(coalesce(p_data -> 'tags', '[]')) v where btrim(v) <> ''), '{}'),
    owner = coalesce(nullif(p_data ->> 'owner', '')::uuid, owner),
    supersedes = case when p_data ? 'supersedes' then nullif(p_data ->> 'supersedes', '')::uuid else supersedes end
  where id = p_id returning * into f;
  if f.supersedes = f.id then raise exception 'A file cannot replace itself.'; end if;
  if f.supersedes is not null then
    update public.crm_files set version = coalesce((select version from public.crm_files where id = f.supersedes), 0) + 1 where id = p_id;
  else update public.crm_files set version = 1 where id = p_id;
  end if;

  -- links: keep the ones still wanted, add the new ones
  select coalesce(array_agg(id), '{}') into old_links from public.crm_file_links where file_id = p_id;
  new_ids := '{}';
  for x in select * from jsonb_array_elements(coalesce(p_links, '[]')) loop
    k := x ->> 'kind'; tgt := nullif(x ->> 'id', '')::uuid;
    if not (k = any(cols)) or tgt is null then raise exception 'Each link needs a record.'; end if;
    execute format('select id from public.crm_file_links where file_id = $1 and %I = $2', k || '_id') into lid using p_id, tgt;
    if lid is null then
      execute format('insert into public.crm_file_links (file_id, %I, role) values ($1, $2, $3) returning id', k || '_id') into lid
        using p_id, tgt, nullif(btrim(x ->> 'role'), '');
    else update public.crm_file_links set role = nullif(btrim(x ->> 'role'), '') where id = lid;
    end if;
    new_ids := new_ids || lid;
  end loop;
  delete from public.crm_file_links where file_id = p_id and not (id = any(new_ids));

  if p_decision = 'exclude' then
    if nullif(btrim(p_data ->> 'excluded_reason'), '') is null then raise exception 'Say why this file stays out of the workflow.'; end if;
    update public.crm_files set status = 'Excluded', excluded_reason = btrim(p_data ->> 'excluded_reason'), indexed_at = now(), indexed_by = auth.uid()
      where id = p_id;
    return 'Excluded';
  end if;
  if p_decision = 'save' then return was; end if;

  -- into the workflow: the file must be fully described
  select * into t from public.crm_doc_types where code = f.doc_type;
  if t.code is null then raise exception 'Choose what kind of document this is.'; end if;
  if f.title is null then raise exception 'Give the file a title.'; end if;
  if f.direction is null then raise exception 'Say whether the file was received, sent or is internal.'; end if;
  if cardinality(new_ids) = 0 then raise exception 'Link the file to at least one company, contact, proposal, contract, engagement, invoice or deliverable.'; end if;
  if t.tracks_expiry and f.expires_on is null then raise exception '%: an expiration date is required.', t.name; end if;
  if f.supersedes is not null and not exists (select 1 from public.crm_files where id = f.supersedes and status in ('Active','In review','Excluded')) then
    raise exception 'The file this replaces is not current.'; end if;

  -- an Active file stays Active unless it changed to a type that needs review
  if was = 'Active' and (old_type is not distinct from f.doc_type or not t.needs_review) then nextst := 'Active';
  elsif t.needs_review then nextst := 'In review';
  else nextst := 'Active';
  end if;

  update public.crm_files set excluded_reason = null, review_note = case when nextst = 'In review' then null else review_note end,
    indexed_at = now(), indexed_by = auth.uid(), reviewed_at = case when nextst = 'In review' then null else reviewed_at end,
    reviewed_by = case when nextst = 'In review' then null else reviewed_by end, status = case when nextst = 'Active' then status else nextst end
    where id = p_id;
  if nextst = 'Active' and was <> 'Active' then perform private.crm_file_activate(p_id); end if;

  -- the timeline: every linked record when the file first enters the workflow, new links afterwards
  if was in ('Active','In review') then
    perform private.crm_file_log(p_id, (select coalesce(array_agg(i), '{}') from unnest(new_ids) i where not (i = any(old_links))));
  else perform private.crm_file_log(p_id);
  end if;
  return nextst;
end $$;

-- a second partner approves a binding file, or returns it to indexing with a note
create or replace function public.crm_file_decide(p_id uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare f public.crm_files; partners int;
begin
  if not private.is_crm_staff() then raise exception 'Partners only.'; end if;
  select * into f from public.crm_files where id = p_id for update;
  if f.status is distinct from 'In review' then raise exception 'That file is not waiting for review.'; end if;
  select count(*) into partners from public.crm_staff where active and role = 'partner';
  if partners > 1 and f.indexed_by = auth.uid() then raise exception 'Another partner reviews the files you index.'; end if;
  if not p_approve and nullif(btrim(p_note), '') is null then raise exception 'Say what needs to change.'; end if;
  perform set_config('crm.action', 'on', true);
  update public.crm_files set reviewed_at = now(), reviewed_by = auth.uid(), review_note = nullif(btrim(p_note), ''),
    status = case when p_approve then status else 'Needs indexing' end where id = p_id;
  if p_approve then perform private.crm_file_activate(p_id); end if;
end $$;

-- archive, restore, or reopen an excluded file for indexing
create or replace function public.crm_file_status(p_id uuid, p_action text)
returns text language plpgsql security definer set search_path = '' as $$
declare f public.crm_files; s text;
begin
  if not private.is_crm_staff() then raise exception 'Partners only.'; end if;
  select * into f from public.crm_files where id = p_id for update;
  if f.id is null then raise exception 'That file was not found.'; end if;
  s := case
    when p_action = 'archive' and f.status in ('Active','Excluded','Superseded') then 'Archived'
    when p_action = 'restore' and f.status = 'Archived' then case when f.indexed_at is null then 'Needs indexing' when f.excluded_reason is not null then 'Excluded' else 'Active' end
    when p_action = 'reopen' and f.status in ('Excluded','Active') then 'Needs indexing'
  end;
  if s is null then raise exception 'That change is not allowed for a file that is %.', lower(f.status); end if;
  perform set_config('crm.action', 'on', true);
  update public.crm_files set status = s where id = p_id;
  return s;
end $$;

-- delete a file that never entered the workflow; the caller then removes the stored object
create or replace function public.crm_file_delete(p_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare f public.crm_files;
begin
  if not private.is_crm_staff() then raise exception 'Partners only.'; end if;
  select * into f from public.crm_files where id = p_id for update;
  if f.id is null then raise exception 'That file was not found.'; end if;
  if f.status not in ('Needs indexing','Excluded') then raise exception 'Only files that are not indexed or were kept out of the workflow can be deleted. Archive it instead.'; end if;
  if exists (select 1 from public.crm_file_sends where p_id = any(file_ids)) then raise exception 'This file was emailed to someone. Archive it instead, to keep the record.'; end if;
  delete from public.crm_files where id = p_id;
  insert into public.crm_audit (by_user, table_name, record_id, changes)
    values (auth.uid(), 'crm_files', p_id, jsonb_build_object('deleted', jsonb_build_array(f.number || ' ' || f.file_name, null)));
  return f.file_path;
end $$;

-- ---------------------------------------------------------------- access: partners only
alter table public.crm_doc_types enable row level security;
alter table public.crm_files enable row level security;
alter table public.crm_file_links enable row level security;
alter table public.crm_file_sends enable row level security;
create policy crm_doc_types_read on public.crm_doc_types for select to authenticated using ((select private.is_crm_staff()));
create policy crm_doc_types_edit on public.crm_doc_types for all to authenticated using ((select private.is_crm_staff())) with check ((select private.is_crm_staff()));
create policy crm_files_all on public.crm_files for all to authenticated using ((select private.is_crm_staff())) with check ((select private.is_crm_staff()));
create policy crm_file_links_read on public.crm_file_links for select to authenticated using ((select private.is_crm_staff()));
create policy crm_file_sends_read on public.crm_file_sends for select to authenticated using ((select private.is_crm_staff()));
create policy crm_file_sends_add on public.crm_file_sends for insert to authenticated with check ((select private.is_crm_staff()) and sent_by = (select auth.uid()));
revoke all on public.crm_doc_types, public.crm_files, public.crm_file_links, public.crm_file_sends from anon;
grant select, insert, update, delete on public.crm_doc_types to authenticated;
grant select, insert, update on public.crm_files to authenticated;
grant select on public.crm_file_links to authenticated;
grant select, insert on public.crm_file_sends to authenticated;

revoke execute on function public.crm_file_index(uuid, jsonb, jsonb, text), public.crm_file_decide(uuid, boolean, text),
  public.crm_file_status(uuid, text), public.crm_file_delete(uuid) from public, anon;
grant execute on function public.crm_file_index(uuid, jsonb, jsonb, text), public.crm_file_decide(uuid, boolean, text),
  public.crm_file_status(uuid, text), public.crm_file_delete(uuid) to authenticated;
revoke execute on function private.crm_file_log(uuid, uuid[]), private.crm_file_activate(uuid), private.crm_file_link_owner(public.crm_file_links) from public, anon, authenticated;

-- ---------------------------------------------------------------- storage: bigger files, more formats, partners can delete un-indexed uploads
update storage.buckets set file_size_limit = 26214400, allowed_mime_types = array['application/pdf','image/jpeg','image/png','image/webp','image/tiff','image/heic',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/msword',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-excel','text/csv',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation','application/vnd.ms-powerpoint',
  'text/plain','application/rtf','application/zip','application/x-zip-compressed','message/rfc822']
where id = 'crm-files';
create policy crm_files_docs_delete on storage.objects for delete to authenticated
  using (bucket_id = 'crm-files' and (storage.foldername(name))[1] = 'docs' and (select private.is_crm_staff())
         and not exists (select 1 from public.crm_files f where f.file_path = name));
