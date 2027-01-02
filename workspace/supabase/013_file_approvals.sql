-- 013: internal approvals on document files. Whoever indexes a file, or any partner later, can name the staff
-- members who must approve it, with a due date and instructions. Every named approver must approve; one return
-- sends the file back to indexing with the comment. Binding types with no one named go to the other partners.
-- Approvers are staff only (partners or analysts); an analyst sees only the files assigned to them.

create table public.crm_file_approvals (
  id uuid primary key default gen_random_uuid(),
  file_id uuid not null references public.crm_files (id) on delete cascade,
  round int not null default 1,
  approver uuid not null references public.crm_staff (user_id) on delete cascade,
  status text not null default 'Pending' check (status in ('Pending','Approved','Returned','Cancelled')),
  due_on date, note text check (length(note) <= 2000),
  comment text check (length(comment) <= 2000),
  requested_by uuid not null, requested_at timestamptz not null default now(),
  decided_at timestamptz,
  unique (file_id, round, approver)
);
create index crm_file_approvals_mine on public.crm_file_approvals (approver) where status = 'Pending';

-- files an analyst has been asked to approve (security definer, so the policies below do not loop)
create or replace function private.crm_file_assigned() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select distinct file_id from public.crm_file_approvals where approver = auth.uid()
$$;

create or replace function private.crm_file_open_round(p_id uuid, p_approvers uuid[], p_due date, p_note text)
returns int language plpgsql security definer set search_path = '' as $$
declare ap uuid[] := coalesce(p_approvers, '{}'); partners int; r int; bad uuid;
begin
  select count(*) into partners from public.crm_staff where active and role = 'partner';
  if cardinality(ap) = 0 then
    select coalesce(array_agg(user_id), '{}') into ap from public.crm_staff where active and role = 'partner' and user_id <> auth.uid();
    if cardinality(ap) = 0 then ap := array[auth.uid()]; end if;
  end if;
  select a into bad from unnest(ap) a where not exists (select 1 from public.crm_staff s where s.user_id = a and s.active) limit 1;
  if bad is not null then raise exception 'Approvers must be active Griffin Consulting staff.'; end if;
  if auth.uid() = any(ap) and partners > 1 then raise exception 'Choose someone other than yourself to approve it.'; end if;
  if p_due is not null and p_due < (now() at time zone 'America/Chicago')::date then raise exception 'The due date is in the past.'; end if;
  update public.crm_file_approvals set status = 'Cancelled', decided_at = now() where file_id = p_id and status = 'Pending';
  select coalesce(max(round), 0) + 1 into r from public.crm_file_approvals where file_id = p_id;
  insert into public.crm_file_approvals (file_id, round, approver, due_on, note, requested_by)
    select p_id, r, a, p_due, p_note, auth.uid() from unnest(ap) a;
  perform set_config('crm.action', 'on', true);
  update public.crm_files set status = 'In review', review_note = null where id = p_id;
  return r;
end $$;

-- indexing: approvers can be named when the file is filed into the workflow
create or replace function public.crm_file_index(p_id uuid, p_data jsonb, p_links jsonb, p_decision text)
returns text language plpgsql security definer set search_path = '' as $$
declare f public.crm_files; t public.crm_doc_types; was text; old_type text; nextst text; ap uuid[]; n int; old_links uuid[]; new_ids uuid[]; x jsonb; k text; tgt uuid; lid uuid;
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

  -- approvers named on the indexing screen; binding types always need approval
  ap := coalesce((select array_agg(distinct v::uuid) from jsonb_array_elements_text(coalesce(p_data -> 'approvers', '[]')) v), '{}');
  if was = 'Active' and cardinality(ap) = 0 and (old_type is not distinct from f.doc_type or not t.needs_review) then nextst := 'Active';
  elsif cardinality(ap) > 0 or t.needs_review then nextst := 'In review';
  else nextst := 'Active';
  end if;

  update public.crm_files set excluded_reason = null, indexed_at = now(), indexed_by = auth.uid() where id = p_id;
  if nextst = 'In review' then
    -- a new round when approvers were named or the file was not already waiting; otherwise the current approvers stay
    if cardinality(ap) > 0 or was <> 'In review' or not exists (select 1 from public.crm_file_approvals where file_id = p_id and status = 'Pending') then
      perform private.crm_file_open_round(p_id, ap, nullif(p_data ->> 'approval_due', '')::date, nullif(btrim(p_data ->> 'approval_note'), ''));
    end if;
  else
    update public.crm_file_approvals set status = 'Cancelled', decided_at = now() where file_id = p_id and status = 'Pending';
    if was <> 'Active' then perform private.crm_file_activate(p_id); end if;
  end if;

  -- the timeline: every linked record when the file first enters the workflow, new links afterwards
  if was in ('Active','In review') then
    perform private.crm_file_log(p_id, (select coalesce(array_agg(i), '{}') from unnest(new_ids) i where not (i = any(old_links))));
  else perform private.crm_file_log(p_id);
  end if;
  return nextst;
end $$;

-- an approver decides; the last approval makes the file Active, one return sends it back to indexing
drop function if exists public.crm_file_decide(uuid, boolean, text);
create or replace function public.crm_file_decide(p_id uuid, p_approve boolean, p_note text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare f public.crm_files; a public.crm_file_approvals;
begin
  if not private.is_crm_member() then raise exception 'Staff only.'; end if;
  select * into f from public.crm_files where id = p_id for update;
  if f.status is distinct from 'In review' then raise exception 'That file is not waiting for approval.'; end if;
  select * into a from public.crm_file_approvals where file_id = p_id and approver = auth.uid() and status = 'Pending' for update;
  if a.id is null then raise exception 'This file is not assigned to you for approval.'; end if;
  if not p_approve and nullif(btrim(p_note), '') is null then raise exception 'Say what needs to change.'; end if;
  update public.crm_file_approvals set status = case when p_approve then 'Approved' else 'Returned' end, comment = nullif(btrim(p_note), ''), decided_at = now()
    where id = a.id;
  perform set_config('crm.action', 'on', true);
  if not p_approve then
    update public.crm_file_approvals set status = 'Cancelled', decided_at = now() where file_id = p_id and status = 'Pending';
    update public.crm_files set status = 'Needs indexing', review_note = btrim(p_note), reviewed_at = now(), reviewed_by = auth.uid() where id = p_id;
    return 'Returned';
  end if;
  if exists (select 1 from public.crm_file_approvals where file_id = p_id and status = 'Pending') then return 'Waiting'; end if;
  update public.crm_files set reviewed_at = now(), reviewed_by = auth.uid() where id = p_id;
  perform private.crm_file_activate(p_id);
  return 'Active';
end $$;

-- a partner asks for approval of a filed document, or changes who approves one that is waiting
create or replace function public.crm_file_request_approval(p_id uuid, p_approvers uuid[], p_due date, p_note text)
returns int language plpgsql security definer set search_path = '' as $$
declare f public.crm_files;
begin
  if not private.is_crm_staff() then raise exception 'Partners only.'; end if;
  select * into f from public.crm_files where id = p_id for update;
  if f.status not in ('Active','In review') then raise exception 'Index the file before asking for approval.'; end if;
  if cardinality(coalesce(p_approvers, '{}')) = 0 then raise exception 'Choose at least one approver.'; end if;
  return private.crm_file_open_round(p_id, p_approvers, p_due, nullif(btrim(p_note), ''));
end $$;

-- withdraw a request: the file goes back to Active if it was approved before or does not need approval
create or replace function public.crm_file_cancel_approval(p_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare f public.crm_files; t public.crm_doc_types; s text;
begin
  if not private.is_crm_staff() then raise exception 'Partners only.'; end if;
  select * into f from public.crm_files where id = p_id for update;
  if f.status is distinct from 'In review' then raise exception 'That file is not waiting for approval.'; end if;
  select * into t from public.crm_doc_types where code = f.doc_type;
  update public.crm_file_approvals set status = 'Cancelled', decided_at = now() where file_id = p_id and status = 'Pending';
  perform set_config('crm.action', 'on', true);
  if coalesce(t.needs_review, false) and f.reviewed_at is null then
    update public.crm_files set status = 'Needs indexing', review_note = 'Approval request withdrawn.' where id = p_id; s := 'Needs indexing';
  else perform private.crm_file_activate(p_id); s := 'Active';
  end if;
  return s;
end $$;

-- files already waiting from migration 012 get their approvers: the other partners
do $$ declare r record; begin
  for r in select id, indexed_by from public.crm_files where status = 'In review'
    and not exists (select 1 from public.crm_file_approvals a where a.file_id = crm_files.id) loop
    insert into public.crm_file_approvals (file_id, approver, requested_by)
      select r.id, s.user_id, coalesce(r.indexed_by, s.user_id) from public.crm_staff s
      where s.active and s.role = 'partner' and s.user_id is distinct from r.indexed_by;
  end loop;
end $$;

-- ---------------------------------------------------------------- access
alter table public.crm_file_approvals enable row level security;
create policy crm_file_approvals_read on public.crm_file_approvals for select to authenticated
  using ((select private.is_crm_staff()) or approver = (select auth.uid()));
create policy crm_files_analyst_read on public.crm_files for select to authenticated
  using ((select private.is_crm_analyst()) and id in (select private.crm_file_assigned()));
create policy crm_doc_types_member_read on public.crm_doc_types for select to authenticated using ((select private.is_crm_member()));
create policy crm_files_docs_approver_read on storage.objects for select to authenticated
  using (bucket_id = 'crm-files' and (storage.foldername(name))[1] = 'docs' and (select private.is_crm_analyst())
         and exists (select 1 from public.crm_files f where f.file_path = name and f.id in (select private.crm_file_assigned())));
revoke all on public.crm_file_approvals from anon;
grant select on public.crm_file_approvals to authenticated;

revoke execute on function public.crm_file_decide(uuid, boolean, text), public.crm_file_request_approval(uuid, uuid[], date, text),
  public.crm_file_cancel_approval(uuid) from public, anon;
grant execute on function public.crm_file_decide(uuid, boolean, text), public.crm_file_request_approval(uuid, uuid[], date, text),
  public.crm_file_cancel_approval(uuid) to authenticated;
revoke execute on function private.crm_file_open_round(uuid, uuid[], date, text), private.crm_file_assigned() from public, anon;
grant execute on function private.crm_file_assigned() to authenticated;
