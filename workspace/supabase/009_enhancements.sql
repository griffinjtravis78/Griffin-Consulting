-- Griffin Consulting Workspace: enhancements from the first end-to-end test (Dec 31, 2026)
--  1. Emergency override for two-person approvals, logged and reviewed by the other partner
--  2. Gate checks: every form the gate names must be filled in; Gate 3 refuses failed V5 items
--  3. Analyst role: developers and communication staff see and work only their assigned tasks
--  4. Change orders and contracts as agreements with partner approval and multi-signer e-signature
--  5. Named gate approvers: only they (or a backup) can decide a gate in the portal
--  6. Clients see forms only once the gate is sent (approved versions stay visible)
--  7. Size the plan to the approved hours
-- Safe to run once after 008. Nothing here deletes data.

-- ================================================================ 3. roles
alter table public.crm_staff add column if not exists role text not null default 'partner' check (role in ('partner','analyst'));

-- partners keep every existing right: is_crm_staff() now means "partner"
create or replace function private.is_crm_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.crm_staff s join public.profiles p on p.id = s.user_id
                 where s.user_id = (select auth.uid()) and s.active and p.status = 'active' and s.role = 'partner')
$$;
create or replace function private.is_crm_analyst() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.crm_staff s join public.profiles p on p.id = s.user_id
                 where s.user_id = (select auth.uid()) and s.active and p.status = 'active' and s.role = 'analyst')
$$;
create or replace function private.is_crm_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_crm_staff() or private.is_crm_analyst()
$$;
-- two-person approval counts partners only
create or replace function private.crm_staff_count() returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.crm_staff s join public.profiles p on p.id = s.user_id where s.active and p.status = 'active' and s.role = 'partner'
$$;
-- the engagements an analyst works on: any with a task or step assigned to them
create or replace function private.crm_analyst_engagements() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select engagement_id from public.crm_eng_items where owner = (select auth.uid()) and private.is_crm_analyst()
  union
  select engagement_id from public.crm_eng_steps where owner = (select auth.uid()) and private.is_crm_analyst()
$$;

create policy crm_staff_read_member on public.crm_staff for select to authenticated using ((select private.is_crm_analyst()));
create policy crm_engagements_analyst on public.crm_engagements for select to authenticated using (id in (select private.crm_analyst_engagements()));
create policy crm_eng_steps_analyst on public.crm_eng_steps for select to authenticated using (engagement_id in (select private.crm_analyst_engagements()));
create policy crm_eng_forms_analyst on public.crm_eng_forms for select to authenticated using (engagement_id in (select private.crm_analyst_engagements()));
create policy crm_eng_form_versions_analyst on public.crm_eng_form_versions for select to authenticated
  using (form_id in (select f.id from public.crm_eng_forms f where f.engagement_id in (select private.crm_analyst_engagements())));
create policy crm_eng_items_analyst_read on public.crm_eng_items for select to authenticated using (engagement_id in (select private.crm_analyst_engagements()));
create policy crm_eng_items_analyst_edit on public.crm_eng_items for update to authenticated
  using ((select private.is_crm_analyst()) and owner = (select auth.uid())) with check ((select private.is_crm_analyst()) and owner = (select auth.uid()));
create policy crm_eng_time_analyst_read on public.crm_eng_time for select to authenticated
  using (step_id in (select s.id from public.crm_eng_steps s where s.engagement_id in (select private.crm_analyst_engagements())));
create policy crm_eng_time_analyst_add on public.crm_eng_time for insert to authenticated
  with check ((select private.is_crm_analyst()) and item_id in (select i.id from public.crm_eng_items i where i.owner = (select auth.uid())));
create policy crm_eng_time_analyst_remove on public.crm_eng_time for delete to authenticated
  using ((select private.is_crm_analyst()) and user_id = (select auth.uid()));
create policy crm_companies_analyst on public.crm_companies for select to authenticated
  using (id in (select e.company_id from public.crm_engagements e where e.id in (select private.crm_analyst_engagements())));
create policy crm_files_analyst_add on storage.objects for insert to authenticated
  with check (bucket_id = 'crm-files' and (select private.is_crm_analyst()) and (storage.foldername(name))[1] <> 'portal');
create policy crm_files_analyst_read on storage.objects for select to authenticated
  using (bucket_id = 'crm-files' and (select private.is_crm_analyst()) and exists (
    select 1 from public.crm_eng_items i, jsonb_array_elements(i.files) x
    where i.engagement_id in (select private.crm_analyst_engagements()) and x ->> 'path' = name));
grant update on public.crm_eng_items to authenticated;

-- an analyst works the task; who owns it, where it sits and what the client sees stay with the partners
create or replace function private.crm_item_analyst_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.is_crm_staff() or coalesce(current_setting('crm.action', true), '') = 'on' then return new; end if;
  new.owner := old.owner; new.step_id := old.step_id; new.client_visible := old.client_visible; new.kind := old.kind;
  new.priority := old.priority; new.effort := old.effort; new.est_hours := old.est_hours; new.sort := old.sort;
  return new;
end $$;
create trigger crm_eng_items_analyst before update on public.crm_eng_items for each row execute function private.crm_item_analyst_guard();

-- partners add and remove analysts (partners themselves are managed in the Academy console)
create or replace function public.crm_analyst_add(p_email text, p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid; r text;
begin
  if not private.is_crm_staff() then raise exception 'Only a partner can add an analyst.'; end if;
  select id into u from auth.users where lower(email) = lower(btrim(p_email));
  if u is null or not exists (select 1 from public.profiles where id = u) then
    raise exception 'No Griffin Academy account uses that email. Ask them to create one first (Academy, Create your account).';
  end if;
  select role into r from public.crm_staff where user_id = u;
  if r = 'partner' then raise exception 'That person is already a partner.'; end if;
  insert into public.crm_staff (user_id, email, name, active, role) values (u, lower(btrim(p_email)), coalesce(nullif(btrim(p_name), ''), p_email), true, 'analyst')
  on conflict (user_id) do update set active = true, name = coalesce(nullif(btrim(p_name), ''), public.crm_staff.name), role = 'analyst';
  return u;
end $$;
create or replace function public.crm_analyst_remove(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_crm_staff() then raise exception 'Only a partner can remove an analyst.'; end if;
  update public.crm_staff set active = false where user_id = p_user and role = 'analyst';
  if not found then raise exception 'That person is not an analyst.'; end if;
end $$;

-- ================================================================ 1. emergency override
create table public.crm_overrides (
  id uuid primary key default gen_random_uuid(),
  kind text not null, doc_id uuid not null, company_id uuid,
  what text not null, reason text not null check (btrim(reason) <> '' and reason !~ '\d{9,}'),
  by_user uuid not null default auth.uid(), by_name text,
  at timestamptz not null default now(),
  reviewed_by uuid, reviewed_at timestamptz, review_note text
);
alter table public.crm_overrides enable row level security;
create policy crm_overrides_read on public.crm_overrides for select to authenticated using ((select private.is_crm_staff()));
grant select on public.crm_overrides to authenticated;

create or replace function private.crm_override(p_kind text, p_doc uuid, p_company uuid, p_what text, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare nm text := coalesce((select name from public.crm_staff where user_id = auth.uid()), 'A partner');
begin
  if nullif(btrim(p_reason), '') is null then raise exception 'Give the reason for the emergency override.'; end if;
  insert into public.crm_overrides (kind, doc_id, company_id, what, reason, by_name) values (p_kind, p_doc, p_company, p_what, btrim(p_reason), nm);
  insert into public.crm_doc_events (kind, doc_id, company_id, event, note, side, by_user, by_name)
  values (case when p_kind in ('proposal','deliverable','invoice','engagement') then p_kind else 'agreement' end, p_doc, p_company,
          'Emergency override: ' || p_what, btrim(p_reason), 'staff', auth.uid(), nm);
  perform private.crm_post(p_company, null, 'Emergency override: ' || p_what, nm || ' approved without a second partner. Reason: ' || btrim(p_reason) || '. The other partner reviews it in the Workspace.');
end $$;

create or replace function public.crm_override_review(p_id uuid, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.crm_overrides;
begin
  if not private.is_crm_staff() then raise exception 'Partners only.'; end if;
  select * into o from public.crm_overrides where id = p_id for update;
  if o.id is null then raise exception 'Not found.'; end if;
  if o.reviewed_at is not null then raise exception 'Already reviewed.'; end if;
  if o.by_user = auth.uid() and private.crm_staff_count() > 1 then raise exception 'The other partner reviews your override.'; end if;
  update public.crm_overrides set reviewed_by = auth.uid(), reviewed_at = now(), review_note = nullif(btrim(p_note), '') where id = p_id;
end $$;

-- proposals: the author may approve their own proposal in an emergency, with a reason
do $$
declare def text; was text := 'if others > 1 and me = coalesce(pr.updated_by, pr.created_by) then raise exception ''A second staff member must approve this proposal.''; end if;';
begin
  def := pg_get_functiondef('public.crm_doc_action(text,uuid,text,text,jsonb)'::regprocedure);
  if position(was in def) = 0 then raise exception 'crm_doc_action has changed; update 009 before running it.'; end if;
  def := replace(def, was,
    'if others > 1 and me = coalesce(pr.updated_by, pr.created_by) then
        if coalesce((p_extra ->> ''override'')::boolean, false) then
          perform private.crm_override(''proposal'', p_id, pr.company_id, ''Proposal '' || pr.number || '' approved by its author'', p_note);
        else raise exception ''A second partner must approve this proposal. If they are unavailable, use Emergency override and give the reason.''; end if;
      end if;');
  execute def;
end $$;

-- the events log takes agreements too
alter table public.crm_doc_events drop constraint crm_doc_events_kind_check;
alter table public.crm_doc_events add constraint crm_doc_events_kind_check check (kind in ('proposal','deliverable','invoice','engagement','agreement'));

-- ================================================================ 2 and 5. gates
alter table public.crm_eng_steps add column if not exists approver_email text check (approver_email is null or approver_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$');
alter table public.crm_eng_steps add column if not exists backup_email text check (backup_email is null or backup_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$');

-- a form counts as filled in when someone typed into it, not just when its seeded rows exist
create or replace function private.crm_form_filled(d jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce((select count(*) > 0 from jsonb_object_keys(coalesce(d -> 'f', '{}'::jsonb))), false)
      or coalesce((select bool_or((select count(*) from jsonb_object_keys(r)) >= 2)
                   from jsonb_each(coalesce(d -> 't', '{}'::jsonb)) t, jsonb_array_elements(case jsonb_typeof(t.value) when 'array' then t.value else '[]'::jsonb end) r), false)
$$;

create or replace function public.crm_gate_approvers(p_step uuid, p_email text, p_backup text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare g public.crm_eng_steps; co uuid; em text := lower(nullif(btrim(p_email), '')); bk text := lower(nullif(btrim(p_backup), ''));
begin
  if not private.is_crm_staff() then raise exception 'Only a partner can name gate approvers.'; end if;
  select * into g from public.crm_eng_steps where id = p_step;
  if g.kind is distinct from 'gate' then raise exception 'That is not a gate.'; end if;
  if g.gate_state = 'Approved' then raise exception 'This gate is already approved.'; end if;
  select company_id into co from public.crm_engagements where id = g.engagement_id;
  if em is null then raise exception 'Enter the approver''s email.'; end if;
  if not exists (select 1 from public.crm_portal_access where company_id = co and active and lower(email) = em) then
    raise exception 'Give % client portal access first (company page, Client portal).', em;
  end if;
  if bk is not null and not exists (select 1 from public.crm_portal_access where company_id = co and active and lower(email) = bk) then
    raise exception 'Give the backup, %, client portal access first.', bk;
  end if;
  perform set_config('crm.action', 'on', true);
  update public.crm_eng_steps set approver_email = em, backup_email = bk where id = p_step;
  perform set_config('crm.action', '', true);
end $$;

create or replace function public.crm_gate_submit(p_step uuid, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare g public.crm_eng_steps; e public.crm_engagements; open_n int; missing text; fails int; code text;
begin
  if not private.is_crm_staff() then raise exception 'Only a partner can send a gate for approval.'; end if;
  select * into g from public.crm_eng_steps where id = p_step for update;
  select * into e from public.crm_engagements where id = g.engagement_id;
  if g.kind <> 'gate' then raise exception 'That is not a gate.'; end if;
  if g.gate_state in ('Submitted','Approved') then raise exception 'This gate is already %.', lower(g.gate_state); end if;
  if g.phase > e.phase then raise exception 'Finish the earlier gate first.'; end if;
  select count(*) into open_n from public.crm_eng_steps where engagement_id = g.engagement_id and phase = g.phase and kind = 'step' and status not in ('Done','Not applicable');
  if open_n > 0 then raise exception '% step(s) in this phase are not Done or Not applicable yet.', open_n; end if;
  -- every form the gate names is filled in and saved
  select string_agg(c, ', ') into missing from unnest(string_to_array(replace(coalesce(g.template, ''), ' ', ''), ',')) c
   where c <> '' and not exists (select 1 from public.crm_eng_forms f where f.engagement_id = e.id and f.code = c and private.crm_form_filled(f.data));
  if missing is not null then raise exception 'Fill in and save these forms before sending the gate: %.', missing; end if;
  -- Gate 3: nothing fails the quality and accessibility checklist
  if g.phase = 3 then
    select count(*) into fails from public.crm_eng_forms f, jsonb_array_elements(coalesce(f.data -> 't' -> 'checks', '[]'::jsonb)) r
     where f.engagement_id = e.id and f.code = 'V5' and r ->> 'result' = 'Fail';
    if fails > 0 then raise exception '% item(s) on the V5 quality and accessibility checklist are marked Fail. Fix them and mark them Pass first.', fails; end if;
    select count(*) into fails from public.crm_eng_items where engagement_id = e.id and kind = 'material' and status <> 'Not applicable' and details ->> 'accessibility_check_v5' = 'Failed';
    if fails > 0 then raise exception '% training material(s) failed their accessibility check. Fix them first.', fails; end if;
  end if;
  if g.client_visible and g.approver_email is null then raise exception 'Name the client approver for this gate first (Gate approvers).'; end if;
  if coalesce(p_note, '') ~ '\d{9,}' then raise exception 'Leave account and ID numbers out of notes.'; end if;
  perform set_config('crm.action', 'on', true);
  update public.crm_eng_steps set status = 'Waiting on client', gate_state = 'Submitted', gate_submitted_at = now(), gate_note = nullif(btrim(p_note), ''),
    gate_by_name = null, gate_at = null, gate_side = null where id = g.id;
  perform set_config('crm.action', '', true);
  insert into public.crm_doc_events (kind, doc_id, company_id, event, note, side, by_user, by_name)
  values ('engagement', e.id, e.company_id, split_part(g.title, ':', 1) || ' sent for approval', nullif(btrim(p_note), ''), 'staff', auth.uid(),
          coalesce((select name from public.crm_staff where user_id = auth.uid()), 'Griffin Consulting'));
end $$;

create or replace function private.portal_email() returns text
language sql stable security definer set search_path = '' as $$ select lower(email) from auth.users where id = auth.uid() $$;

create or replace function public.portal_gate_decide(p_step uuid, p_decision text, p_name text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare co uuid; g public.crm_eng_steps;
begin
  select * into g from public.crm_eng_steps where id = p_step and client_visible;
  select e.company_id into co from public.crm_engagements e where e.id = g.engagement_id;
  perform private.portal_check(co);
  if g.approver_email is not null and private.portal_email() not in (g.approver_email, coalesce(g.backup_email, '')) then
    raise exception 'Only the named approver for this gate can decide it.';
  end if;
  perform set_config('crm.side', 'client', true);
  perform private.crm_gate_close(p_step, p_decision, coalesce(nullif(btrim(p_name), ''), private.portal_name()), p_note, 'client');
end $$;

-- ================================================================ 6. portal: forms appear once the gate is sent
create or replace function public.portal_engagements(p_company uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me text := private.portal_email();
begin
  perform private.portal_check(p_company);
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', e.id, 'number', e.number, 'title', e.title, 'status', e.status, 'phase', e.phase, 'start_date', e.start_date, 'baseline_at', e.baseline_at,
      'steps', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'code', s.code, 'phase', s.phase, 'kind', s.kind, 'sort', s.sort, 'title', s.title,
                 'template', s.template, 'status', s.status, 'client_owner', s.client_owner, 'priority', s.priority, 'plan_start', s.plan_start, 'plan_end', s.plan_end,
                 'base_end', s.base_end, 'started_on', s.started_on, 'ended_on', s.ended_on, 'waiting_since', s.waiting_since, 'predecessors', s.predecessors,
                 'gate_state', s.gate_state, 'gate_by_name', s.gate_by_name, 'gate_at', s.gate_at, 'gate_note', s.gate_note, 'gate_submitted_at', s.gate_submitted_at,
                 'approver_email', s.approver_email,
                 'can_decide', s.kind = 'gate' and (s.approver_email is null or me in (s.approver_email, coalesce(s.backup_email, ''))))
                 order by s.phase, s.sort), '[]') from public.crm_eng_steps s where s.engagement_id = e.id and s.client_visible),
      'forms', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'code', f.code, 'phase', f.phase, 'version', f.version, 'locked', f.locked,
                 'updated_at', f.updated_at, 'sent', x.sent,
                 'data', case when f.locked or x.sent then f.data else v.data end,
                 'approved', case when v.version is null then null else jsonb_build_object('version', v.version, 'data', v.data, 'at', v.approved_at, 'by', v.approved_by_name, 'gate', v.gate) end)
                 order by f.code), '[]')
                 from public.crm_eng_forms f
                 cross join lateral (select exists (select 1 from public.crm_eng_steps gs where gs.engagement_id = e.id and gs.kind = 'gate' and gs.phase = f.phase and gs.gate_state = 'Submitted') as sent) x
                 left join lateral (select * from public.crm_eng_form_versions vv where vv.form_id = f.id order by vv.version desc limit 1) v on true
                 where f.engagement_id = e.id and f.client_visible and (x.sent or f.locked or v.version is not null)),
      'items', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'step_id', i.step_id, 'kind', i.kind, 'title', i.title, 'status', i.status, 'done', i.done,
                 'plan_start', i.plan_start, 'plan_end', i.plan_end, 'ended_on', i.ended_on, 'details', i.details - array['reviews','notes','draft'],
                 'files', (select coalesce(jsonb_agg(jsonb_build_object('name', x ->> 'name', 'at', x ->> 'at')), '[]') from jsonb_array_elements(i.files) x))
                 order by i.plan_end nulls last, i.sort), '[]')
                 from public.crm_eng_items i join public.crm_eng_steps st on st.id = i.step_id where i.engagement_id = e.id and i.client_visible and st.client_visible),
      'events', (select coalesce(jsonb_agg(jsonb_build_object('at', d.at, 'event', d.event, 'note', d.note, 'side', d.side, 'by_name', d.by_name) order by d.at), '[]')
                 from public.crm_doc_events d where d.kind = 'engagement' and d.doc_id = e.id)
    ) order by e.created_at desc) from public.crm_engagements e where e.company_id = p_company), '[]'::jsonb);
end $$;

-- ================================================================ 7. size the plan to the approved hours
create or replace function public.crm_eng_size_plan(p_engagement uuid, p_na uuid[], p_reason text, p_scale boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare e public.crm_engagements; n_na int := 0; target numeric; remaining numeric; factor numeric := 1;
begin
  if not private.is_crm_staff() then raise exception 'Only a partner can size the plan.'; end if;
  select * into e from public.crm_engagements where id = p_engagement for update;
  if e.id is null then raise exception 'Engagement not found.'; end if;
  if cardinality(coalesce(p_na, '{}')) > 0 then
    if nullif(btrim(p_reason), '') is null then raise exception 'Say why these steps do not apply.'; end if;
    update public.crm_eng_steps set status = 'Not applicable', status_note = btrim(p_reason)
     where engagement_id = e.id and id = any(p_na) and kind = 'step' and status not in ('Done','Not applicable');
    get diagnostics n_na = row_count;
  end if;
  if p_scale then
    if e.budget_hours <= 0 then raise exception 'This engagement has no approved hours to size to.'; end if;
    target := e.budget_hours - (select coalesce(sum(actual_hours), 0) from public.crm_eng_steps where engagement_id = e.id);
    select coalesce(sum(greatest(est_hours - actual_hours, 0)), 0) into remaining from public.crm_eng_steps
     where engagement_id = e.id and kind = 'step' and status not in ('Done','Not applicable');
    if target <= 0 then raise exception 'The approved hours are already used. Raise a change order for more hours.'; end if;
    -- finished steps count what they actually took, so the plan adds up to the approved hours
    update public.crm_eng_steps set est_hours = actual_hours where engagement_id = e.id and kind = 'step' and status = 'Done';
    if remaining > 0 then
      factor := target / remaining;
      update public.crm_eng_steps set est_hours = greatest(round((actual_hours + greatest(est_hours - actual_hours, 0) * factor) * 4) / 4, 0.25)
       where engagement_id = e.id and kind = 'step' and status not in ('Done','Not applicable');
    end if;
  end if;
  insert into public.crm_doc_events (kind, doc_id, company_id, event, note, side, by_user, by_name)
  values ('engagement', e.id, e.company_id, 'Plan sized to the approved hours',
          concat_ws('; ', case when n_na > 0 then n_na || ' step(s) marked Not applicable: ' || btrim(p_reason) end,
                          case when p_scale then 'remaining estimates scaled by ' || round(factor, 2) end), 'staff', auth.uid(),
          coalesce((select name from public.crm_staff where user_id = auth.uid()), 'Griffin Consulting'));
  return jsonb_build_object('not_applicable', n_na, 'factor', round(factor, 3));
end $$;

-- ================================================================ 4. agreements: contracts and change orders, with e-signature
create table public.crm_agreements (
  id uuid primary key default gen_random_uuid(),
  number text unique,
  kind text not null check (kind in ('contract','change')),
  source text not null default 'ours' check (source in ('ours','client')),     -- client = the client's own contract, signed outside and recorded here
  proposal_id uuid references public.crm_proposals (id),
  engagement_id uuid references public.crm_engagements (id),
  company_id uuid not null references public.crm_companies (id),
  contact_id uuid references public.crm_contacts (id),
  title text not null check (btrim(title) <> '' and length(title) <= 200),
  status text not null default 'Draft' check (status in ('Draft','In review','Approved','Out for signature','Signed','Declined','Withdrawn')),
  sign_order text not null default 'sequence' check (sign_order in ('sequence','parallel')),
  -- change order
  description text, reason text, requested_by text, scope_impact text,
  schedule_days int not null default 0, hours numeric(10,2) not null default 0, amount numeric(12,2) not null default 0,
  -- our contract: governing law and notes added to the standard terms
  special_terms text,
  -- the client's own contract
  contract_no text, start_date date, end_date date, nte numeric(12,2), clauses text, file_path text, file_name text,
  terms text,                 -- the exact text sent for signature; kept unchanged once sent
  client jsonb,
  approved_by uuid, approved_at timestamptz,
  sent_at timestamptz, sent_by uuid, completed_at timestamptz,
  invoice_id uuid references public.crm_invoices (id), applied_at timestamptz,
  decline_note text,
  created_at timestamptz not null default now(), created_by uuid,
  updated_at timestamptz not null default now(), updated_by uuid,
  check (coalesce(description, '') || coalesce(reason, '') || coalesce(scope_impact, '') || coalesce(clauses, '') || coalesce(special_terms, '') !~ '\d{9,}')
);
create index crm_agreements_company on public.crm_agreements (company_id);
create index crm_agreements_engagement on public.crm_agreements (engagement_id);

create table public.crm_agreement_signers (
  id uuid primary key default gen_random_uuid(),
  agreement_id uuid not null references public.crm_agreements (id) on delete cascade,
  seq int not null default 1,
  side text not null default 'client' check (side in ('client','griffin')),
  name text not null check (btrim(name) <> ''),
  email text not null check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  title text,
  token uuid not null default gen_random_uuid() unique,
  status text not null default 'Waiting' check (status in ('Waiting','Ready','Signed','Declined')),
  signed_name text, signed_title text, signed_at timestamptz, signed_ip text, consent_at timestamptz,
  decline_reason text,
  notified_at timestamptz, reminded_at timestamptz
);
create index crm_agreement_signers_agreement on public.crm_agreement_signers (agreement_id, seq);

create or replace function private.crm_agreement_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.number := private.crm_next(case new.kind when 'contract' then 'K' else 'C' end);
    new.status := 'Draft'; new.approved_by := null; new.approved_at := null; new.sent_at := null; new.sent_by := null; new.completed_at := null;
    new.terms := null; new.client := null; new.invoice_id := null; new.applied_at := null;
    new.created_at := now(); new.created_by := auth.uid(); new.updated_at := now(); new.updated_by := auth.uid();
    if new.engagement_id is not null then
      select company_id, coalesce(new.proposal_id, proposal_id) into new.company_id, new.proposal_id from public.crm_engagements where id = new.engagement_id;
    end if;
    return new;
  end if;
  if coalesce(current_setting('crm.action', true), '') <> 'on' then
    if old.status not in ('Draft','In review') then raise exception '% is %. It cannot be edited.', old.number, lower(old.status); end if;
    new.status := case when old.status = 'In review' then 'Draft' else old.status end;   -- any edit sends it back for approval
    new.number := old.number; new.kind := old.kind; new.approved_by := old.approved_by; new.approved_at := old.approved_at; new.sent_at := old.sent_at;
    new.sent_by := old.sent_by; new.completed_at := old.completed_at; new.terms := old.terms; new.client := old.client;
    new.invoice_id := old.invoice_id; new.applied_at := old.applied_at; new.company_id := old.company_id;
  end if;
  new.id := old.id; new.created_at := old.created_at; new.created_by := old.created_by;
  new.updated_at := now(); new.updated_by := auth.uid();
  return new;
end $$;
create trigger crm_agreements_stamp before insert or update on public.crm_agreements for each row execute function private.crm_agreement_stamp();

create or replace function private.crm_signer_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare st text;
begin
  if coalesce(current_setting('crm.action', true), '') = 'on' then return coalesce(new, old); end if;
  select status into st from public.crm_agreements where id = coalesce(new.agreement_id, old.agreement_id);
  if st not in ('Draft','In review') then raise exception 'Signers are set before the agreement is sent.'; end if;
  if tg_op = 'DELETE' then return old; end if;
  new.status := 'Waiting'; new.signed_name := null; new.signed_title := null; new.signed_at := null; new.signed_ip := null; new.consent_at := null;
  new.decline_reason := null; new.notified_at := null; new.reminded_at := null;
  if tg_op = 'UPDATE' then new.token := old.token; new.agreement_id := old.agreement_id; end if;
  return new;
end $$;
create trigger crm_agreement_signers_guard before insert or update or delete on public.crm_agreement_signers for each row execute function private.crm_signer_guard();

-- when an engagement's contract is still needed, accepting a proposal drafts it
create or replace function private.crm_contract_draft(p_proposal uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare p public.crm_proposals; a uuid; k public.crm_contacts; s public.crm_staff;
begin
  select * into p from public.crm_proposals where id = p_proposal;
  select id into a from public.crm_agreements where proposal_id = p.id and kind = 'contract' and status not in ('Withdrawn','Declined');
  if a is not null then return a; end if;
  insert into public.crm_agreements (kind, proposal_id, company_id, contact_id, title)
  values ('contract', p.id, p.company_id, p.contact_id, 'Services agreement: ' || p.title) returning id into a;
  select * into k from public.crm_contacts where id = p.contact_id;
  perform set_config('crm.action', 'on', true);
  if coalesce(p.signed_name, '') <> '' and coalesce(k.company_email, k.personal_email) is not null then
    insert into public.crm_agreement_signers (agreement_id, seq, side, name, email, title)
    values (a, 1, 'client', p.signed_name, coalesce(k.company_email, k.personal_email), p.signed_title);
  elsif k.id is not null and coalesce(k.company_email, k.personal_email) is not null then
    insert into public.crm_agreement_signers (agreement_id, seq, side, name, email, title)
    values (a, 1, 'client', concat_ws(' ', k.first_name, k.last_name), coalesce(k.company_email, k.personal_email), k.position);
  end if;
  select * into s from public.crm_staff where user_id = coalesce(p.sent_by, p.created_by) and role = 'partner';
  if s.user_id is not null then
    insert into public.crm_agreement_signers (agreement_id, seq, side, name, email, title) values (a, 2, 'griffin', s.name, s.email, 'Founding Principal');
  end if;
  perform set_config('crm.action', '', true);
  return a;
end $$;

-- accepted proposal: draft the contract; the engagement opens once the contract is signed
create or replace function private.crm_proposal_accepted() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'Accepted' and old.status is distinct from 'Accepted' then
    if not exists (select 1 from public.crm_engagements where proposal_id = new.id) then perform private.crm_contract_draft(new.id); end if;
  end if;
  return null;
end $$;

create or replace function private.crm_sign_url(p_token uuid) returns text
language sql immutable set search_path = '' as $$ select 'https://griffinconsult.solutions/portal/sign.html?t=' || p_token::text $$;

-- who to ask next, and the emails a partner's Gmail sends next time the Workspace is open
create or replace function private.crm_agreement_advance(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.crm_agreements; nxt int;
begin
  select * into a from public.crm_agreements where id = p_id;
  if a.sign_order = 'parallel' then
    update public.crm_agreement_signers set status = 'Ready' where agreement_id = p_id and status = 'Waiting';
  else
    select min(seq) into nxt from public.crm_agreement_signers where agreement_id = p_id and status in ('Waiting','Ready');
    update public.crm_agreement_signers set status = 'Ready' where agreement_id = p_id and status = 'Waiting' and seq = nxt;
  end if;
end $$;

create or replace function private.crm_agreement_complete(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.crm_agreements; e public.crm_engagements; inv uuid; today date := private.crm_today();
begin
  select * into a from public.crm_agreements where id = p_id for update;
  perform set_config('crm.action', 'on', true);
  update public.crm_agreements set status = 'Signed', completed_at = now() where id = p_id;
  if a.kind = 'contract' then
    if a.proposal_id is not null and exists (select 1 from public.crm_proposals where id = a.proposal_id and status = 'Accepted') then
      perform private.crm_engagement_open(a.proposal_id);
      perform set_config('crm.action', 'on', true);   -- opening the engagement clears the flag
      update public.crm_agreements set engagement_id = (select id from public.crm_engagements where proposal_id = a.proposal_id), applied_at = now() where id = p_id;
    end if;
  else
    select * into e from public.crm_engagements where id = a.engagement_id for update;
    if e.id is not null then
      update public.crm_engagements set budget_hours = budget_hours + a.hours where id = e.id;
      if a.schedule_days <> 0 then
        update public.crm_eng_steps set plan_start = plan_start + a.schedule_days, plan_end = plan_end + a.schedule_days
         where engagement_id = e.id and kind <> 'ongoing' and status not in ('Done','Not applicable') and plan_start is not null;
      end if;
    end if;
    if a.amount > 0 then
      insert into public.crm_invoices (company_id, contact_id, project, notes, terms)
      values (a.company_id, a.contact_id, coalesce(e.title, a.title), 'Change order ' || a.number || ': ' || a.title,
              coalesce((select payment_terms from public.crm_proposals where id = a.proposal_id), 'Net 30'))
      returning id into inv;
      insert into public.crm_invoice_lines (invoice_id, sort, code, description, hours, rate, rate_note, unit)
      values (inv, 1, null, 'Change order ' || a.number || ': ' || a.title, case when a.hours > 0 then a.hours else 1 end,
              round(a.amount / case when a.hours > 0 then a.hours else 1 end, 2), 'Approved change order ' || a.number, 'hour');
      perform set_config('crm.action', 'on', true);
      update public.crm_agreements set invoice_id = inv where id = p_id;
    end if;
    perform set_config('crm.action', 'on', true);
    update public.crm_agreements set applied_at = now() where id = p_id;
  end if;
  perform set_config('crm.action', '', true);
  insert into public.crm_doc_events (kind, doc_id, company_id, event, side, by_name)
  values ('agreement', p_id, a.company_id, a.number || ' signed by everyone', 'client', 'All signers');
  perform private.crm_post(a.company_id, a.contact_id, a.number || ' fully signed',
    a.title || case when a.kind = 'contract' then '. The engagement is open.' else '. Hours, schedule and billing updated.' end);
end $$;

create or replace function public.crm_agreement_action(p_id uuid, p_action text, p_note text default null, p_extra jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.crm_agreements; me uuid := auth.uid(); n int; today date := private.crm_today();
begin
  if not private.is_crm_staff() then raise exception 'Partners only.'; end if;
  select * into a from public.crm_agreements where id = p_id for update;
  if a.id is null then raise exception 'Agreement not found.'; end if;
  perform set_config('crm.action', 'on', true);
  if p_action = 'submit' then
    if a.status <> 'Draft' then raise exception 'Only a draft can be submitted for approval.'; end if;
    if a.kind = 'change' and (nullif(btrim(a.description), '') is null or nullif(btrim(a.reason), '') is null) then raise exception 'Describe the change and the reason first.'; end if;
    if a.kind = 'change' and a.engagement_id is null then raise exception 'A change order belongs to an engagement.'; end if;
    if a.source = 'client' and (a.file_path is null or nullif(btrim(a.contract_no), '') is null) then raise exception 'Upload the client''s contract and enter its number first.'; end if;
    if a.source = 'ours' and not exists (select 1 from public.crm_agreement_signers where agreement_id = p_id and side = 'client') then raise exception 'Add at least one client signer.'; end if;
    update public.crm_agreements set status = 'In review' where id = p_id;
  elsif p_action = 'approve' then
    if a.status <> 'In review' then raise exception 'Only an agreement in review can be approved.'; end if;
    if private.crm_staff_count() > 1 and me = coalesce(a.updated_by, a.created_by) then
      if coalesce((p_extra ->> 'override')::boolean, false) then
        perform private.crm_override('agreement', p_id, a.company_id, a.number || ' approved by its author', p_note);
      else raise exception 'A second partner must approve this. If they are unavailable, use Emergency override and give the reason.'; end if;
    end if;
    update public.crm_agreements set status = 'Approved', approved_by = me, approved_at = now() where id = p_id;
  elsif p_action = 'return' then
    if a.status not in ('In review','Approved') then raise exception 'Nothing to return.'; end if;
    update public.crm_agreements set status = 'Draft', approved_by = null, approved_at = null, decline_note = p_note where id = p_id;
  elsif p_action = 'send' then
    if a.status <> 'Approved' then raise exception 'Approve it before sending it for signature.'; end if;
    if a.source = 'client' then raise exception 'The client''s own contract is recorded, not sent. Use Record as signed.'; end if;
    if nullif(btrim(p_extra ->> 'terms'), '') is null then raise exception 'The agreement text is missing.'; end if;
    update public.crm_agreements set status = 'Out for signature', sent_at = now(), sent_by = me, terms = p_extra ->> 'terms',
      client = private.crm_client(a.company_id, a.contact_id) where id = p_id;
    perform private.crm_agreement_advance(p_id);
    insert into public.crm_doc_events (kind, doc_id, company_id, event, side, by_user, by_name)
    values ('agreement', p_id, a.company_id, a.number || ' sent for signature', 'staff', me, coalesce((select name from public.crm_staff where user_id = me), 'Griffin Consulting'));
  elsif p_action = 'record' then
    if a.source <> 'client' or a.status <> 'Approved' then raise exception 'Only an approved client contract can be recorded as signed.'; end if;
    perform private.crm_agreement_complete(p_id);
  elsif p_action = 'remind' then
    if a.status <> 'Out for signature' then raise exception 'It is not out for signature.'; end if;
    update public.crm_agreement_signers set notified_at = null, reminded_at = now() where agreement_id = p_id and status = 'Ready';
  elsif p_action = 'withdraw' then
    if a.status in ('Signed','Withdrawn') then raise exception 'It is already %.', lower(a.status); end if;
    update public.crm_agreements set status = 'Withdrawn', decline_note = p_note where id = p_id;
  else raise exception 'Unknown action.'; end if;
  perform set_config('crm.action', '', true);
  return jsonb_build_object('ok', true);
end $$;

-- emails for signers who are ready and not yet told, sent from the calling partner's Gmail
create or replace function public.crm_agreement_notify() returns int
language plpgsql security definer set search_path = '' as $$
declare r record; n int := 0;
begin
  if not private.is_crm_staff() then return 0; end if;
  if not exists (select 1 from public.crm_mailboxes where user_id = auth.uid()) then return 0; end if;
  for r in select s.*, a.number, a.title, a.kind, a.company_id, c.name co from public.crm_agreement_signers s join public.crm_agreements a on a.id = s.agreement_id
           join public.crm_companies c on c.id = a.company_id
           where s.status = 'Ready' and s.notified_at is null and a.status = 'Out for signature' and not c.do_not_contact for update of s loop
    insert into public.crm_outbox (company_id, to_email, subject, body)
    values (r.company_id, r.email, case when r.reminded_at is not null then 'Reminder: ' else '' end || 'Please sign: ' || r.title || ' (' || r.number || ')',
      'Hello ' || r.name || E',\n\nGriffin Consulting has sent ' || case r.kind when 'contract' then 'the services agreement' else 'a change order' end || ' for ' || r.co || E' for your signature.\n\n'
      || r.title || ' (' || r.number || E')\n\nReview and sign here:\n' || private.crm_sign_url(r.token)
      || E'\n\nThe link is for you alone. You do not need a portal account to sign. If you have questions, reply to this email.\n\nGriffin Consulting\n417-438-4173');
    perform set_config('crm.action', 'on', true);
    update public.crm_agreement_signers set notified_at = now() where id = r.id;
    perform set_config('crm.action', '', true);
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------------------------------------------------------------- signing, for anyone holding a signer's link
create or replace function public.esign_load(p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.crm_agreement_signers; a public.crm_agreements;
begin
  select * into s from public.crm_agreement_signers where token = p_token;
  if s.id is null then raise exception 'This signing link is not valid.'; end if;
  select * into a from public.crm_agreements where id = s.agreement_id;
  if a.status not in ('Out for signature','Signed','Declined') then raise exception 'This agreement is not open for signature.'; end if;
  return jsonb_build_object(
    'me', jsonb_build_object('name', s.name, 'title', s.title, 'email', s.email, 'status', s.status, 'signed_at', s.signed_at, 'side', s.side),
    'agreement', jsonb_build_object('number', a.number, 'kind', a.kind, 'title', a.title, 'status', a.status, 'terms', a.terms, 'sent_at', a.sent_at,
      'completed_at', a.completed_at, 'client', a.client, 'company', (select name from public.crm_companies where id = a.company_id)),
    'signers', (select coalesce(jsonb_agg(jsonb_build_object('seq', x.seq, 'side', x.side, 'name', x.name, 'title', x.title, 'status', x.status,
                'signed_name', x.signed_name, 'signed_title', x.signed_title, 'signed_at', x.signed_at,
                'email', case when a.status = 'Signed' then x.email end, 'ip', case when a.status = 'Signed' then x.signed_ip end) order by x.seq, x.name), '[]')
                from public.crm_agreement_signers x where x.agreement_id = a.id));
end $$;

create or replace function public.esign_sign(p_token uuid, p_name text, p_title text, p_consent boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.crm_agreement_signers; a public.crm_agreements;
begin
  select * into s from public.crm_agreement_signers where token = p_token for update;
  if s.id is null then raise exception 'This signing link is not valid.'; end if;
  select * into a from public.crm_agreements where id = s.agreement_id for update;
  if a.status <> 'Out for signature' then raise exception 'This agreement is %.', lower(a.status); end if;
  if s.status = 'Signed' then raise exception 'You have already signed.'; end if;
  if s.status <> 'Ready' then raise exception 'Someone before you still needs to sign. You will get an email when it is your turn.'; end if;
  if not coalesce(p_consent, false) then raise exception 'Check the box to agree to sign electronically.'; end if;
  if nullif(btrim(p_name), '') is null then raise exception 'Type your full name to sign.'; end if;
  perform set_config('crm.action', 'on', true);
  update public.crm_agreement_signers set status = 'Signed', signed_name = left(btrim(p_name), 120), signed_title = left(nullif(btrim(p_title), ''), 120),
    signed_at = now(), signed_ip = private.portal_ip(), consent_at = now() where id = s.id;
  insert into public.crm_doc_events (kind, doc_id, company_id, event, side, by_name)
  values ('agreement', a.id, a.company_id, a.number || ' signed', case s.side when 'griffin' then 'staff' else 'client' end, left(btrim(p_name), 120));
  if not exists (select 1 from public.crm_agreement_signers where agreement_id = a.id and status <> 'Signed') then
    perform private.crm_agreement_complete(a.id);
  else
    perform private.crm_agreement_advance(a.id);
  end if;
  perform set_config('crm.action', '', true);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.esign_decline(p_token uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.crm_agreement_signers; a public.crm_agreements;
begin
  select * into s from public.crm_agreement_signers where token = p_token for update;
  if s.id is null then raise exception 'This signing link is not valid.'; end if;
  select * into a from public.crm_agreements where id = s.agreement_id for update;
  if a.status <> 'Out for signature' or s.status <> 'Ready' then raise exception 'This agreement cannot be declined now.'; end if;
  if nullif(btrim(p_reason), '') is null then raise exception 'Say why, so Griffin Consulting can fix it.'; end if;
  perform set_config('crm.action', 'on', true);
  update public.crm_agreement_signers set status = 'Declined', decline_reason = left(btrim(p_reason), 2000) where id = s.id;
  update public.crm_agreements set status = 'Declined', decline_note = s.name || ': ' || left(btrim(p_reason), 2000) where id = a.id;
  perform set_config('crm.action', '', true);
  insert into public.crm_doc_events (kind, doc_id, company_id, event, note, side, by_name)
  values ('agreement', a.id, a.company_id, a.number || ' declined', left(btrim(p_reason), 2000), 'client', s.name);
  perform private.crm_post(a.company_id, a.contact_id, a.number || ' declined by ' || s.name, btrim(p_reason));
  return jsonb_build_object('ok', true);
end $$;

-- portal: the company's agreements; a signer's own link is shown only to them
create or replace function public.portal_agreements(p_company uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me text := private.portal_email();
begin
  perform private.portal_check(p_company);
  return (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'number', a.number, 'kind', a.kind, 'source', a.source, 'title', a.title, 'status', a.status,
      'sent_at', a.sent_at, 'completed_at', a.completed_at, 'description', a.description, 'hours', a.hours, 'amount', a.amount, 'schedule_days', a.schedule_days,
      'signers', (select coalesce(jsonb_agg(jsonb_build_object('name', s.name, 'title', s.title, 'status', s.status, 'signed_at', s.signed_at, 'side', s.side,
                   'link', case when lower(s.email) = me and s.status in ('Ready','Signed') then private.crm_sign_url(s.token) end) order by s.seq), '[]')
                  from public.crm_agreement_signers s where s.agreement_id = a.id),
      'view', (select private.crm_sign_url(s.token) from public.crm_agreement_signers s where s.agreement_id = a.id and a.status = 'Signed' order by s.seq limit 1))
    order by a.created_at desc), '[]') from public.crm_agreements a
    where a.company_id = p_company and a.status in ('Out for signature','Signed','Declined'));
end $$;

alter table public.crm_agreements enable row level security;
alter table public.crm_agreement_signers enable row level security;
create policy crm_agreements_all on public.crm_agreements for all to authenticated using ((select private.is_crm_staff())) with check ((select private.is_crm_staff()));
create policy crm_agreement_signers_all on public.crm_agreement_signers for all to authenticated using ((select private.is_crm_staff())) with check ((select private.is_crm_staff()));
grant select, insert, update, delete on public.crm_agreements, public.crm_agreement_signers to authenticated;


-- ================================================================ 8. invoice statuses: written off, disputed, sent and viewed
alter table public.crm_invoices drop constraint crm_invoices_status_check;
alter table public.crm_invoices add constraint crm_invoices_status_check check (status in ('Draft','Issued','Partially paid','Paid','Written off','Void'));
alter table public.crm_invoices add column if not exists written_off numeric(12,2) not null default 0;
alter table public.crm_invoices add column if not exists written_off_at timestamptz;
alter table public.crm_invoices add column if not exists written_off_reason text check (written_off_reason is null or written_off_reason !~ '\d{9,}');
alter table public.crm_invoices add column if not exists disputed boolean not null default false;
alter table public.crm_invoices add column if not exists dispute_note text check (dispute_note is null or dispute_note !~ '\d{9,}');
alter table public.crm_invoices add column if not exists sent_at timestamptz;
alter table public.crm_invoices add column if not exists viewed_at timestamptz;

create or replace function private.crm_invoice_totals(p uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s numeric; h numeric; pd numeric; was text := coalesce(current_setting('crm.action', true), '');
begin
  select coalesce(sum(amount), 0), coalesce(sum(hours) filter (where unit = 'hour'), 0) into s, h from public.crm_invoice_lines where invoice_id = p;
  select coalesce(sum(amount), 0) into pd from public.crm_payments where invoice_id = p and reversed_at is null;
  perform set_config('crm.action', 'on', true);
  update public.crm_invoices i set subtotal = s, hours = h, paid = pd,
    total = s - i.discount + i.reimbursables + i.tax,
    balance = case when i.status = 'Void' then 0 else greatest(s - i.discount + i.reimbursables + i.tax - pd - i.written_off, 0) end,
    status = case when i.status in ('Draft','Void','Written off') then i.status
                  when pd <= 0 then 'Issued'
                  when pd >= s - i.discount + i.reimbursables + i.tax then 'Paid'
                  else 'Partially paid' end
  where id = p;
  perform set_config('crm.action', was, true);
end $$;

create or replace function public.crm_invoice_mark(p_id uuid, p_action text, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare i public.crm_invoices;
begin
  if not private.is_crm_staff() then raise exception 'Partners only.'; end if;
  select * into i from public.crm_invoices where id = p_id for update;
  if i.id is null then raise exception 'Invoice not found.'; end if;
  if coalesce(p_note, '') ~ '\d{9,}' then raise exception 'Leave account and ID numbers out of notes.'; end if;
  perform set_config('crm.action', 'on', true);
  if p_action = 'write_off' then
    if i.status not in ('Issued','Partially paid') or i.balance <= 0 then raise exception 'Only an issued invoice with a balance can be written off.'; end if;
    if nullif(btrim(p_note), '') is null then raise exception 'Give the reason for writing it off.'; end if;
    update public.crm_invoices set status = 'Written off', written_off = i.balance, balance = 0, written_off_at = now(), written_off_reason = btrim(p_note), disputed = false where id = p_id;
    perform private.crm_post(i.company_id, i.contact_id, 'Invoice ' || i.number || ' written off', private.crm_money(i.balance) || ' written off. ' || btrim(p_note));
  elsif p_action = 'reinstate' then
    if i.status <> 'Written off' then raise exception 'Only a written-off invoice can be reinstated.'; end if;
    update public.crm_invoices set status = 'Issued', written_off = 0, written_off_at = null, written_off_reason = null where id = p_id;
    perform private.crm_invoice_totals(p_id);
  elsif p_action = 'dispute' then
    if i.status not in ('Issued','Partially paid') then raise exception 'Only an open invoice can be marked disputed.'; end if;
    if nullif(btrim(p_note), '') is null then raise exception 'Note what the client is questioning.'; end if;
    update public.crm_invoices set disputed = true, dispute_note = btrim(p_note) where id = p_id;
    perform private.crm_post(i.company_id, i.contact_id, 'Invoice ' || i.number || ' on hold: disputed', btrim(p_note));
  elsif p_action = 'resolve' then
    update public.crm_invoices set disputed = false, dispute_note = coalesce(i.dispute_note, '') || coalesce(E'\nResolved: ' || nullif(btrim(p_note), ''), E'\nResolved') where id = p_id;
  elsif p_action = 'sent' then
    if i.status = 'Draft' then raise exception 'Issue the invoice first.'; end if;
    update public.crm_invoices set sent_at = coalesce(i.sent_at, now()) where id = p_id;
  else raise exception 'Unknown action.'; end if;
  perform set_config('crm.action', '', true);
  insert into public.crm_doc_events (kind, doc_id, company_id, event, note, side, by_user, by_name)
  values ('invoice', p_id, i.company_id, case p_action when 'write_off' then 'Written off' when 'reinstate' then 'Reinstated' when 'dispute' then 'Marked disputed'
          when 'resolve' then 'Dispute resolved' else 'Marked sent' end, nullif(btrim(p_note), ''), 'staff', auth.uid(),
          coalesce((select name from public.crm_staff where user_id = auth.uid()), 'Griffin Consulting'));
  return jsonb_build_object('ok', true);
end $$;

-- the client opened the invoice in the portal
create or replace function public.portal_invoice_viewed(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare co uuid;
begin
  select company_id into co from public.crm_invoices where id = p_id and status <> 'Draft';
  perform private.portal_check(co);
  perform set_config('crm.action', 'on', true);
  update public.crm_invoices set viewed_at = now() where id = p_id and viewed_at is null;
  perform set_config('crm.action', '', true);
end $$;
revoke execute on function public.crm_invoice_mark(uuid, text, text), public.portal_invoice_viewed(uuid) from public, anon;
grant execute on function public.crm_invoice_mark(uuid, text, text), public.portal_invoice_viewed(uuid) to authenticated;

-- ================================================================ 9. client portal roles: approvers and reviewers
-- Approver (full): everything in the portal. Reviewer (leads and SMEs): only the materials and communications sent to them for review.
alter table public.crm_portal_access add column if not exists role text not null default 'full' check (role in ('full','reviewer'));

create or replace function private.portal_is_full(p_company uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.crm_portal_access a join auth.users u on u.id = auth.uid() and lower(u.email) = lower(a.email) and u.email_confirmed_at is not null
                 where a.company_id = p_company and a.active and a.role = 'full')
$$;
-- every existing portal function that calls portal_check now needs the full role
create or replace function private.portal_check(p_company uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_company is null or not exists (select 1 from private.portal_companies() x where x = p_company) then
    raise exception 'You do not have access to this organization.';
  end if;
  if not private.portal_is_full(p_company) then raise exception 'Your portal access is for reviewing training materials only.'; end if;
end $$;
create or replace function private.portal_check_any(p_company uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_company is null or not exists (select 1 from private.portal_companies() x where x = p_company) then
    raise exception 'You do not have access to this organization.';
  end if;
end $$;

create or replace function public.crm_portal_set_role(p_id uuid, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_crm_staff() then raise exception 'Partners only.'; end if;
  if p_role not in ('full','reviewer') then raise exception 'Choose Approver or Reviewer.'; end if;
  update public.crm_portal_access set role = p_role where id = p_id;
  if not found then raise exception 'Portal access not found.'; end if;
end $$;

create table public.crm_item_reviews (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.crm_eng_items (id) on delete cascade,
  engagement_id uuid not null references public.crm_engagements (id) on delete cascade,
  company_id uuid not null references public.crm_companies (id),
  seq int not null default 1,
  email text not null, name text,
  status text not null default 'Ready' check (status in ('Ready','Approved','Changes requested','Forwarded','Cancelled')),
  note text check (note is null or note !~ '\d{9,}'),
  decided_at timestamptz, decided_name text,
  sent_note text,
  notified_at timestamptz,
  created_at timestamptz not null default now(), created_by uuid default auth.uid()
);
create index crm_item_reviews_item on public.crm_item_reviews (item_id, seq);
create index crm_item_reviews_email on public.crm_item_reviews (lower(email)) where status = 'Ready';
alter table public.crm_item_reviews enable row level security;
create policy crm_item_reviews_read on public.crm_item_reviews for select to authenticated
  using ((select private.is_crm_staff()) or engagement_id in (select private.crm_analyst_engagements()));
grant select on public.crm_item_reviews to authenticated;

create or replace function private.crm_review_status(p_kind text, p_outcome text) returns text
language sql immutable set search_path = '' as $$
  select case p_kind when 'communication' then case p_outcome when 'sent' then 'In review' when 'approve' then 'Approved' else 'Drafting' end
                     else case p_outcome when 'sent' then 'Client review' when 'approve' then 'Approved' else 'Revising' end end
$$;

-- staff send a material or communication to a client reviewer
create or replace function public.crm_item_send_review(p_item uuid, p_email text, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare i public.crm_eng_items; co uuid; em text := lower(nullif(btrim(p_email), '')); nm text;
begin
  if not private.is_crm_member() then raise exception 'Workspace staff only.'; end if;
  select * into i from public.crm_eng_items where id = p_item for update;
  if i.id is null then raise exception 'Task not found.'; end if;
  if not private.is_crm_staff() and i.owner is distinct from auth.uid() then raise exception 'Only the task owner or a partner can send it for review.'; end if;
  if i.kind not in ('material','communication') then raise exception 'Only training materials and communications go to client reviewers.'; end if;
  if not i.client_visible then raise exception 'Tick Show in the client portal on this task first.'; end if;
  select company_id into co from public.crm_engagements where id = i.engagement_id;
  select coalesce(nullif(btrim(concat_ws(' ', k.first_name, k.last_name)), ''), a.email) into nm from public.crm_portal_access a
    left join public.crm_contacts k on k.id = a.contact_id where a.company_id = co and a.active and lower(a.email) = em;
  if nm is null then raise exception 'Give % client portal access first (company page, Client portal).', coalesce(em, 'the reviewer'); end if;
  if coalesce(p_note, '') ~ '\d{9,}' then raise exception 'Leave account and ID numbers out of notes.'; end if;
  update public.crm_item_reviews set status = 'Cancelled' where item_id = p_item and status = 'Ready';
  insert into public.crm_item_reviews (item_id, engagement_id, company_id, seq, email, name, sent_note)
  values (p_item, i.engagement_id, co, coalesce((select max(seq) from public.crm_item_reviews where item_id = p_item), 0) + 1, em, nm, nullif(btrim(p_note), ''));
  perform set_config('crm.action', 'on', true);
  update public.crm_eng_items set status = private.crm_review_status(i.kind, 'sent') where id = p_item;
  perform set_config('crm.action', '', true);
  insert into public.crm_doc_events (kind, doc_id, company_id, event, note, side, by_user, by_name)
  values ('engagement', i.engagement_id, co, i.title || ' sent to ' || nm || ' for review', nullif(btrim(p_note), ''), 'staff', auth.uid(),
          coalesce((select name from public.crm_staff where user_id = auth.uid()), 'Griffin Consulting'));
end $$;

-- the reviewer's list: what is waiting for them and what they already decided
create or replace function public.portal_reviews(p_company uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me text := private.portal_email();
begin
  perform private.portal_check_any(p_company);
  return (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'status', r.status, 'seq', r.seq, 'sent_note', r.sent_note, 'created_at', r.created_at,
      'decided_at', r.decided_at, 'note', r.note,
      'item', jsonb_build_object('id', i.id, 'kind', i.kind, 'title', i.title, 'status', i.status, 'plan_end', i.plan_end,
               'details', i.details - array['reviews','notes','draft','checks'],
               'files', case when r.status = 'Ready' then (select coalesce(jsonb_agg(jsonb_build_object('name', x ->> 'name', 'path', x ->> 'path', 'at', x ->> 'at')), '[]') from jsonb_array_elements(i.files) x) else '[]'::jsonb end),
      'engagement', (select jsonb_build_object('number', e.number, 'title', e.title) from public.crm_engagements e where e.id = r.engagement_id),
      'history', (select coalesce(jsonb_agg(jsonb_build_object('seq', h.seq, 'name', h.name, 'status', h.status, 'note', h.note, 'decided_at', h.decided_at) order by h.seq), '[]')
                  from public.crm_item_reviews h where h.item_id = r.item_id and h.status <> 'Cancelled'))
      order by (r.status = 'Ready') desc, r.created_at desc), '[]')
    from public.crm_item_reviews r join public.crm_eng_items i on i.id = r.item_id
    where r.company_id = p_company and lower(r.email) = me and r.status <> 'Cancelled');
end $$;

create or replace function public.portal_review_decide(p_review uuid, p_decision text, p_note text, p_next text default null, p_name text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.crm_item_reviews; i public.crm_eng_items; nx text := lower(nullif(btrim(p_next), '')); nm text; who text;
begin
  select * into r from public.crm_item_reviews where id = p_review for update;
  if r.id is null then raise exception 'Review not found.'; end if;
  perform private.portal_check_any(r.company_id);
  if lower(r.email) <> private.portal_email() then raise exception 'This review was sent to someone else.'; end if;
  if r.status <> 'Ready' then raise exception 'You already decided this one.'; end if;
  if p_decision not in ('approve','changes','forward') then raise exception 'Choose approve, request changes or send to the next reviewer.'; end if;
  if p_decision = 'changes' and nullif(btrim(p_note), '') is null then raise exception 'Say what needs to change.'; end if;
  if coalesce(p_note, '') ~ '\d{9,}' then raise exception 'Leave account and ID numbers out of notes.'; end if;
  who := coalesce(nullif(btrim(p_name), ''), r.name, private.portal_name());
  select * into i from public.crm_eng_items where id = r.item_id for update;
  if p_decision = 'forward' then
    if nx is null then raise exception 'Choose who reviews it next.'; end if;
    if nx = lower(r.email) then raise exception 'Choose someone else.'; end if;
    select coalesce(nullif(btrim(concat_ws(' ', k.first_name, k.last_name)), ''), a.email) into nm from public.crm_portal_access a
      left join public.crm_contacts k on k.id = a.contact_id where a.company_id = r.company_id and a.active and lower(a.email) = nx;
    if nm is null then raise exception 'That person does not have portal access. Ask Griffin Consulting to add them.'; end if;
    update public.crm_item_reviews set status = 'Forwarded', note = nullif(btrim(p_note), ''), decided_at = now(), decided_name = who where id = r.id;
    insert into public.crm_item_reviews (item_id, engagement_id, company_id, seq, email, name, sent_note, created_by)
    values (r.item_id, r.engagement_id, r.company_id, r.seq + 1, nx, nm, 'From ' || who || coalesce(': ' || nullif(btrim(p_note), ''), ''), null);
  else
    update public.crm_item_reviews set status = case p_decision when 'approve' then 'Approved' else 'Changes requested' end, note = nullif(btrim(p_note), ''),
      decided_at = now(), decided_name = who where id = r.id;
    perform set_config('crm.action', 'on', true);
    update public.crm_eng_items set status = private.crm_review_status(i.kind, p_decision) where id = i.id;
    perform set_config('crm.action', '', true);
  end if;
  insert into public.crm_doc_events (kind, doc_id, company_id, event, note, side, by_name)
  values ('engagement', r.engagement_id, r.company_id, i.title || ': ' || case p_decision when 'approve' then 'approved by the client' when 'changes' then 'changes requested' else 'sent to ' || nm || ' for review' end,
          nullif(btrim(p_note), ''), 'client', who);
  perform private.crm_post(r.company_id, null, i.title || ': ' || case p_decision when 'approve' then 'client approved; ready for Griffin Consulting to finalize' when 'changes' then 'changes requested' else 'forwarded to ' || nm end,
    concat_ws(E'\n', 'By ' || who || ' in the client portal.', nullif(btrim(p_note), '')));
  return jsonb_build_object('ok', true);
end $$;

-- reviewers can open the files of what is waiting for them
create policy crm_files_portal_review_read on storage.objects for select to authenticated
  using (bucket_id = 'crm-files' and exists (
    select 1 from public.crm_item_reviews r join public.crm_eng_items i on i.id = r.item_id, jsonb_array_elements(i.files) x
    where r.status = 'Ready' and lower(r.email) = (select private.portal_email()) and r.company_id in (select private.portal_companies()) and x ->> 'path' = name));

-- a reviewer signing in sees only their reviews
do $$
declare def text; was text := 'perform private.portal_check(co);';
begin
  def := pg_get_functiondef('public.portal_load(uuid)'::regprocedure);
  if position(was in def) = 0 then raise exception 'portal_load has changed; update 009 before running it.'; end if;
  def := replace(def, was, 'if not private.portal_is_full(co) then
    return jsonb_build_object(''name'', private.portal_name(), ''today'', today, ''companies'', cos, ''role'', ''reviewer'',
      ''company'', (select jsonb_build_object(''id'', x.id, ''name'', x.name) from public.crm_companies x where x.id = co), ''reviews'', public.portal_reviews(co));
  end if;
  perform private.portal_check(co);');
  def := replace(def, '''name'', private.portal_name(), ''today'', today, ''companies'', cos,' || E'\n' || '    ''company''',
                      '''name'', private.portal_name(), ''today'', today, ''companies'', cos, ''role'', ''full'', ''reviews'', public.portal_reviews(co),' || E'\n' || '    ''company''');
  execute def;
end $$;

-- review emails join the signing emails
create or replace function public.crm_review_notify() returns int
language plpgsql security definer set search_path = '' as $$
declare r record; n int := 0;
begin
  if not private.is_crm_staff() or not exists (select 1 from public.crm_mailboxes where user_id = auth.uid()) then return 0; end if;
  for r in select v.*, i.title, c.name co from public.crm_item_reviews v join public.crm_eng_items i on i.id = v.item_id join public.crm_companies c on c.id = v.company_id
           where v.status = 'Ready' and v.notified_at is null and not c.do_not_contact for update of v loop
    insert into public.crm_outbox (company_id, to_email, subject, body)
    values (r.company_id, r.email, 'Please review: ' || r.title,
      'Hello ' || coalesce(r.name, '') || E',\n\n' || r.title || E' is ready for your review.\n' || coalesce(E'\n' || r.sent_note || E'\n', '')
      || E'\nSign in to the client portal to open it, then approve it, request changes, or send it to the next reviewer:\nhttps://griffinconsult.solutions/portal/#reviews\n\nGriffin Consulting\n417-438-4173');
    update public.crm_item_reviews set notified_at = now() where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.crm_portal_set_role(uuid, text), public.crm_item_send_review(uuid, text, text), public.portal_reviews(uuid),
  public.portal_review_decide(uuid, text, text, text, text), public.crm_review_notify() from public, anon;
grant execute on function public.crm_portal_set_role(uuid, text), public.crm_item_send_review(uuid, text, text), public.portal_reviews(uuid),
  public.portal_review_decide(uuid, text, text, text, text), public.crm_review_notify() to authenticated;

-- ================================================================ 10. access requests from the portal: LMS seats and portal access, added or removed
-- Any portal user (approver or reviewer) asks; a partner approves with one button; the Workspace does the rest and emails the person.
alter table public.crm_companies add column if not exists tenant_id uuid references public.tenants (id);   -- the client's organization in Griffin Academy

create table public.crm_access_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.crm_companies (id),
  kind text not null check (kind in ('lms_add','lms_remove','portal_add','portal_remove')),
  person_first text not null check (btrim(person_first) <> '' and length(person_first) <= 60),
  person_last text not null check (btrim(person_last) <> '' and length(person_last) <= 60),
  person_name text generated always as (person_first || ' ' || person_last) stored,
  title text check (title is null or length(title) <= 120), phone text check (phone is null or length(phone) <= 30),
  teams text check (teams is null or length(teams) <= 200), webex text check (webex is null or length(webex) <= 200), zoom text check (zoom is null or length(zoom) <= 200),
  contact_id uuid references public.crm_contacts (id) on delete set null,
  access_from date, access_until date check (access_until is null or access_from is null or access_until >= access_from),
  person_email text not null check (person_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role text check (role is null or role in ('full','reviewer')),
  note text check (note is null or (length(note) <= 2000 and note !~ '\d{9,}')),
  requested_by uuid default auth.uid(), requested_name text, requested_email text,
  status text not null default 'Pending' check (status in ('Pending','Approved','Declined')),
  decided_by uuid, decided_at timestamptz, decision_note text check (decision_note is null or decision_note !~ '\d{9,}'), result text,
  created_at timestamptz not null default now()
);
create index crm_access_requests_open on public.crm_access_requests (company_id) where status = 'Pending';
alter table public.crm_access_requests enable row level security;
create policy crm_access_requests_read on public.crm_access_requests for select to authenticated using ((select private.is_crm_staff()));
grant select on public.crm_access_requests to authenticated;

-- people approved for the Academy before they have an account join the client's organization when they sign up
create table public.crm_lms_invites (
  email text not null, tenant_id uuid not null references public.tenants (id) on delete cascade, company_id uuid, request_id uuid,
  created_at timestamptz not null default now(), used_at timestamptz,
  primary key (email, tenant_id)
);
alter table public.crm_lms_invites enable row level security;
create policy crm_lms_invites_read on public.crm_lms_invites for select to authenticated using ((select private.is_crm_staff()));
grant select on public.crm_lms_invites to authenticated;

create or replace function private.crm_lms_join() returns trigger
language plpgsql security definer set search_path = '' as $$
declare em text; inv record;
begin
  select lower(email) into em from auth.users where id = new.id;
  for inv in select * from public.crm_lms_invites where email = em and used_at is null loop
    insert into public.student_tenants (user_id, tenant_id) values (new.id, inv.tenant_id) on conflict do nothing;
    update public.crm_lms_invites set used_at = now() where email = inv.email and tenant_id = inv.tenant_id;
  end loop;
  return null;
exception when others then return null;   -- never block an Academy sign-up
end $$;
create trigger crm_lms_join after insert on public.profiles for each row execute function private.crm_lms_join();

alter table public.crm_portal_access add column if not exists role_note text;
alter table public.crm_portal_access add column if not exists access_until date;
-- access with an end date stops on its own
create or replace function private.portal_companies() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select a.company_id from public.crm_portal_access a
  join auth.users u on u.id = auth.uid() and lower(u.email) = lower(a.email) and u.email_confirmed_at is not null
  join public.crm_companies c on c.id = a.company_id and not c.archived
  where a.active and (a.access_until is null or a.access_until >= private.crm_today())
$$;
alter table public.crm_lms_invites add column if not exists access_until date;
create table public.crm_lms_members (
  company_id uuid not null references public.crm_companies (id) on delete cascade, email text not null, tenant_id uuid not null references public.tenants (id) on delete cascade,
  access_until date, removed_at timestamptz, primary key (company_id, email)
);
alter table public.crm_lms_members enable row level security;
create policy crm_lms_members_read on public.crm_lms_members for select to authenticated using ((select private.is_crm_staff()));
grant select on public.crm_lms_members to authenticated;

-- a partner opening the Workspace ends access whose period is over
create or replace function public.crm_access_expire() returns int
language plpgsql security definer set search_path = '' as $$
declare n int := 0; k int; r record;
begin
  if not private.is_crm_staff() then return 0; end if;
  update public.crm_portal_access set active = false, removed_at = now(), removed_by = auth.uid() where active and access_until < private.crm_today();
  get diagnostics k = row_count; n := n + k;
  for r in select m.*, u.id uid from public.crm_lms_members m left join auth.users u on lower(u.email) = m.email where m.removed_at is null and m.access_until < private.crm_today() loop
    delete from public.student_tenants where tenant_id = r.tenant_id and user_id = r.uid;
    update public.crm_lms_members set removed_at = now() where company_id = r.company_id and email = r.email;
    perform private.crm_post(r.company_id, null, 'Griffin Academy access ended: ' || r.email, 'The access period ended ' || to_char(r.access_until, 'Mon DD, YYYY') || '.');
    n := n + 1;
  end loop;
  delete from public.crm_lms_invites where access_until < private.crm_today() and used_at is null;
  return n;
end $$;

-- meeting handles on contacts, so the CRM holds how to reach each person
alter table public.crm_contacts add column if not exists teams text check (teams is null or length(teams) <= 200);
alter table public.crm_contacts add column if not exists webex text check (webex is null or length(webex) <= 200);
alter table public.crm_contacts add column if not exists zoom text check (zoom is null or length(zoom) <= 200);

-- every access request lands in the CRM: find the person by email, fill in what is missing, link them to the company
create or replace function private.crm_contact_upsert(p_company uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare k uuid; em text := lower(btrim(p ->> 'email'));
begin
  select id into k from public.crm_contacts where lower(coalesce(company_email, '')) = em or lower(coalesce(personal_email, '')) = em order by archived, created_at limit 1;
  if k is null then
    insert into public.crm_contacts (first_name, last_name, position, office_phone, company_email, teams, webex, zoom, source, status)
    values (btrim(p ->> 'first_name'), nullif(btrim(p ->> 'last_name'), ''), nullif(btrim(p ->> 'title'), ''), nullif(btrim(p ->> 'phone'), ''), em,
            nullif(btrim(p ->> 'teams'), ''), nullif(btrim(p ->> 'webex'), ''), nullif(btrim(p ->> 'zoom'), ''), 'Past client', 'Customer')
    returning id into k;
  else
    update public.crm_contacts set position = coalesce(position, nullif(btrim(p ->> 'title'), '')), office_phone = coalesce(office_phone, nullif(btrim(p ->> 'phone'), '')),
      teams = coalesce(nullif(btrim(p ->> 'teams'), ''), teams), webex = coalesce(nullif(btrim(p ->> 'webex'), ''), webex), zoom = coalesce(nullif(btrim(p ->> 'zoom'), ''), zoom)
     where id = k;
  end if;
  insert into public.crm_affiliations (company_id, contact_id) select p_company, k
   where not exists (select 1 from public.crm_affiliations where company_id = p_company and contact_id = k and ended_on is null);
  return k;
end $$;

create or replace function public.portal_request_access(p_company uuid, p_kind text, p_person jsonb, p_role text default null, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare id uuid; fn text := btrim(p_person ->> 'first_name'); ln text := btrim(p_person ->> 'last_name'); p_email text := lower(btrim(p_person ->> 'email'));
  p_name text := btrim(p_person ->> 'first_name') || ' ' || btrim(p_person ->> 'last_name');
  af date := nullif(p_person ->> 'access_from', '')::date; au date := nullif(p_person ->> 'access_until', '')::date;
begin
  perform private.portal_check_any(p_company);
  if p_kind not in ('lms_add','lms_remove','portal_add','portal_remove') then raise exception 'Choose what you are asking for.'; end if;
  if nullif(fn, '') is null or nullif(ln, '') is null or nullif(p_email, '') is null then raise exception 'Enter the person''s first name, last name and email.'; end if;
  if au is not null and au < private.crm_today() then raise exception 'The end of the access period is in the past.'; end if;
  if coalesce(p_person::text, '') ~ '\d{9,}' and regexp_replace(coalesce(p_person ->> 'phone', ''), '\D', '', 'g') !~ '^1?\d{10}$' then raise exception 'Leave account and ID numbers out of the request.'; end if;
  if p_kind = 'portal_add' and coalesce(p_role, '') not in ('full','reviewer') then raise exception 'Choose Reviewer or Approver.'; end if;
  -- reviewers can ask for reviewers and learners, not approvers
  if p_kind = 'portal_add' and p_role = 'full' and not private.portal_is_full(p_company) then raise exception 'Only an approver can ask for another approver.'; end if;
  if coalesce(p_note, '') ~ '\d{9,}' then raise exception 'Leave account and ID numbers out of the note.'; end if;
  if exists (select 1 from public.crm_access_requests where company_id = p_company and kind = p_kind and lower(person_email) = lower(btrim(p_email)) and status = 'Pending') then
    raise exception 'That request is already waiting for Griffin Consulting.';
  end if;
  insert into public.crm_access_requests (company_id, kind, person_first, person_last, person_email, title, phone, teams, webex, zoom, contact_id, access_from, access_until, role, note, requested_name, requested_email)
  values (p_company, p_kind, fn, ln, p_email, left(nullif(btrim(p_person ->> 'title'), ''), 120), left(nullif(btrim(p_person ->> 'phone'), ''), 30),
          left(nullif(btrim(p_person ->> 'teams'), ''), 200), left(nullif(btrim(p_person ->> 'webex'), ''), 200), left(nullif(btrim(p_person ->> 'zoom'), ''), 200),
          private.crm_contact_upsert(p_company, p_person), af, au,
          case when p_kind = 'portal_add' then p_role end, nullif(btrim(p_note), ''), private.portal_name(), private.portal_email())
  returning crm_access_requests.id into id;
  perform private.crm_post(p_company, null, 'Access request: ' || case p_kind when 'lms_add' then 'Griffin Academy access for ' when 'lms_remove' then 'remove Griffin Academy access for '
    when 'portal_add' then case p_role when 'full' then 'portal approver access for ' else 'portal reviewer access for ' end else 'remove portal access for ' end || btrim(p_name),
    'Asked by ' || private.portal_name() || ' in the client portal. ' || btrim(p_email) || coalesce('. ' || nullif(btrim(p_note), ''), ''));
  return jsonb_build_object('ok', true, 'id', id);
end $$;

create or replace function public.portal_access_requests(p_company uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.portal_check_any(p_company);
  return (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'person_name', r.person_name, 'person_email', r.person_email, 'role', r.role, 'note', r.note,
      'first_name', r.person_first, 'last_name', r.person_last, 'title', r.title, 'phone', r.phone, 'access_from', r.access_from, 'access_until', r.access_until,
      'status', r.status, 'decision_note', r.decision_note, 'created_at', r.created_at, 'decided_at', r.decided_at, 'requested_name', r.requested_name) order by r.created_at desc), '[]')
    from public.crm_access_requests r where r.company_id = p_company and (private.portal_is_full(p_company) or lower(r.requested_email) = private.portal_email()));
end $$;

-- send an email from the approving partner's Gmail when it is connected; never fail the approval over it
create or replace function private.crm_try_email(p_company uuid, p_to text, p_subject text, p_body text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.crm_mailboxes where user_id = auth.uid()) then return false; end if;
  insert into public.crm_outbox (company_id, to_email, subject, body) values (p_company, p_to, p_subject, p_body);
  return true;
exception when others then return false;
end $$;

create or replace function public.crm_access_request_decide(p_id uuid, p_approve boolean, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.crm_access_requests; c public.crm_companies; u uuid; t uuid; res text; sent boolean := false; slug text; k_id uuid;
begin
  if not private.is_crm_staff() then raise exception 'Partners only.'; end if;
  select * into r from public.crm_access_requests where id = p_id for update;
  if r.id is null then raise exception 'Request not found.'; end if;
  if r.status <> 'Pending' then raise exception 'Already %.', lower(r.status); end if;
  if not p_approve and nullif(btrim(p_note), '') is null then raise exception 'Say why, so the client knows.'; end if;
  select * into c from public.crm_companies where id = r.company_id for update;
  select id into u from auth.users where lower(email) = lower(r.person_email);
  if p_approve and r.kind in ('portal_add','lms_add') then
    -- keep the person in the CRM so every email reaches their timeline
    k_id := coalesce(r.contact_id, private.crm_contact_upsert(c.id, jsonb_build_object('first_name', r.person_first, 'last_name', r.person_last, 'email', r.person_email,
              'title', r.title, 'phone', r.phone)));
  end if;
  if p_approve then
    if r.kind = 'portal_add' then
      insert into public.crm_portal_access (company_id, contact_id, email, role, active, access_until) values (c.id, k_id, lower(r.person_email), r.role, true, r.access_until)
      on conflict do nothing;
      update public.crm_portal_access set role = r.role, access_until = r.access_until, contact_id = coalesce(contact_id, k_id)
       where company_id = c.id and lower(email) = lower(r.person_email) and active;
      res := 'Portal access added as ' || case r.role when 'full' then 'an approver' else 'a reviewer' end || '.';
      sent := private.crm_try_email(c.id, r.person_email, 'Your Griffin Consulting client portal access',
        'Hello ' || r.person_name || E',\n\nYou now have ' || case r.role when 'full' then 'approver' else 'reviewer' end || ' access to the Griffin Consulting client portal for ' || c.name || E'.\n\n'
        || case when u is null then E'First create your account with this email address (Create your account), confirm your email, then sign in:\n' else E'Sign in here:\n' end
        || E'https://griffinconsult.solutions/portal/\n\nThe portal user guide is under Help.\n\nGriffin Consulting\n417-438-4173');
    elsif r.kind = 'portal_remove' then
      update public.crm_portal_access set active = false where company_id = c.id and lower(email) = lower(r.person_email);
      res := 'Portal access removed.';
    elsif r.kind = 'lms_add' then
      t := c.tenant_id;
      if t is null then
        slug := left(regexp_replace(lower(c.name), '[^a-z0-9]+', '-', 'g'), 40) || '-' || substr(md5(c.id::text), 1, 5);
        insert into public.tenants (name, slug) values (c.name, trim(both '-' from slug)) returning id into t;
        update public.crm_companies set tenant_id = t where id = c.id;
      end if;
      if u is not null then
        insert into public.student_tenants (user_id, tenant_id) values (u, t) on conflict do nothing;
        insert into public.crm_lms_members (company_id, email, tenant_id, access_until) values (c.id, lower(r.person_email), t, r.access_until)
        on conflict (company_id, email) do update set access_until = excluded.access_until, removed_at = null;
        res := 'Added to ' || c.name || ' in Griffin Academy.';
      else
        insert into public.crm_lms_invites (email, tenant_id, company_id, request_id, access_until) values (lower(r.person_email), t, c.id, r.id, r.access_until)
        on conflict (email, tenant_id) do update set used_at = null, request_id = excluded.request_id, access_until = excluded.access_until;
        insert into public.crm_lms_members (company_id, email, tenant_id, access_until) values (c.id, lower(r.person_email), t, r.access_until)
        on conflict (company_id, email) do update set access_until = excluded.access_until, removed_at = null;
        res := 'Approved. They join ' || c.name || ' in Griffin Academy as soon as they create their account.';
      end if;
      sent := private.crm_try_email(c.id, r.person_email, 'Your Griffin Academy access',
        'Hello ' || r.person_name || E',\n\nYou have been given access to ' || c.name || E'''s training in Griffin Academy.\n\n'
        || case when u is null then E'Create your account with this email address, confirm your email, and your courses will be waiting:\n' else E'Sign in to see your courses:\n' end
        || E'https://griffinconsult.solutions/academy/\n\nGriffin Consulting\n417-438-4173');
    else -- lms_remove
      if c.tenant_id is not null then
        delete from public.student_tenants where tenant_id = c.tenant_id and user_id = u;
        delete from public.crm_lms_invites where tenant_id = c.tenant_id and email = lower(r.person_email);
        update public.crm_lms_members set removed_at = now() where company_id = c.id and email = lower(r.person_email);
      end if;
      res := 'Removed from ' || c.name || ' in Griffin Academy.';
    end if;
  end if;
  update public.crm_access_requests set status = case when p_approve then 'Approved' else 'Declined' end, decided_by = auth.uid(), decided_at = now(),
    decision_note = nullif(btrim(p_note), ''), result = res where id = p_id;
  if r.requested_email is not null then
    perform private.crm_try_email(c.id, r.requested_email, 'Your access request for ' || r.person_name || ': ' || case when p_approve then 'approved' else 'declined' end,
      'Hello ' || coalesce(r.requested_name, '') || E',\n\nYour request for ' || r.person_name || ' (' || r.person_email || ') was '
      || case when p_approve then 'approved. ' || coalesce(res, '') else 'declined.' end || coalesce(E'\n\n' || nullif(btrim(p_note), ''), '') || E'\n\nGriffin Consulting');
  end if;
  perform private.crm_post(c.id, null, 'Access request ' || case when p_approve then 'approved' else 'declined' end || ': ' || r.person_name, coalesce(res, '') || coalesce(' ' || nullif(btrim(p_note), ''), ''));
  return jsonb_build_object('ok', true, 'result', res, 'emailed', sent);
end $$;
revoke execute on function public.portal_request_access(uuid, text, jsonb, text, text), public.portal_access_requests(uuid), public.crm_access_request_decide(uuid, boolean, text), public.crm_access_expire() from public, anon;
grant execute on function public.portal_request_access(uuid, text, jsonb, text, text), public.portal_access_requests(uuid), public.crm_access_request_decide(uuid, boolean, text), public.crm_access_expire() to authenticated;
revoke execute on function private.crm_try_email(uuid, text, text, text), private.crm_lms_join() from authenticated, public, anon;

-- ================================================================ 11. test companies and the portal's Academy link
-- A test company's records stay in the system as examples but are left out of every financial report; only it may issue a $0 invoice.
alter table public.crm_companies add column if not exists is_test boolean not null default false;
do $$
declare def text; was text := 'if iv.total <= 0 then raise exception ''The total must be more than zero.''; end if;';
begin
  def := pg_get_functiondef('public.crm_doc_action(text,uuid,text,text,jsonb)'::regprocedure);
  if position(was in def) = 0 then raise exception 'crm_doc_action has changed; update 009 before running it.'; end if;
  def := replace(def, was, 'if iv.total < 0 or (iv.total = 0 and not coalesce((select is_test from public.crm_companies where id = iv.company_id), false)) then raise exception ''The total must be more than zero.''; end if;');
  execute def;
end $$;
-- a $0 invoice is settled as soon as it is issued
create or replace function private.crm_invoice_totals(p uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s numeric; h numeric; pd numeric; was text := coalesce(current_setting('crm.action', true), '');
begin
  select coalesce(sum(amount), 0), coalesce(sum(hours) filter (where unit = 'hour'), 0) into s, h from public.crm_invoice_lines where invoice_id = p;
  select coalesce(sum(amount), 0) into pd from public.crm_payments where invoice_id = p and reversed_at is null;
  perform set_config('crm.action', 'on', true);
  update public.crm_invoices i set subtotal = s, hours = h, paid = pd,
    total = s - i.discount + i.reimbursables + i.tax,
    balance = case when i.status = 'Void' then 0 else greatest(s - i.discount + i.reimbursables + i.tax - pd - i.written_off, 0) end,
    status = case when i.status in ('Draft','Void','Written off') then i.status
                  when s - i.discount + i.reimbursables + i.tax <= 0 then 'Paid'
                  when pd <= 0 then 'Issued'
                  when pd >= s - i.discount + i.reimbursables + i.tax then 'Paid'
                  else 'Partially paid' end
  where id = p;
  perform set_config('crm.action', was, true);
end $$;
-- the portal shows a Griffin Academy link to people who have Academy access
do $$
declare def text;
begin
  def := pg_get_functiondef('public.portal_load(uuid)'::regprocedure);
  def := replace(def, '''role'', ''reviewer'',', '''role'', ''reviewer'', ''lms'', exists (select 1 from public.student_tenants where user_id = auth.uid()) or exists (select 1 from public.course_enrollments where user_id = auth.uid()),');
  def := replace(def, '''role'', ''full'',', '''role'', ''full'', ''lms'', exists (select 1 from public.student_tenants where user_id = auth.uid()) or exists (select 1 from public.course_enrollments where user_id = auth.uid()),');
  execute def;
end $$;

-- ================================================================ function access
grant execute on all functions in schema private to authenticated;
revoke execute on function private.crm_override(text, uuid, uuid, text, text), private.crm_contract_draft(uuid), private.crm_agreement_advance(uuid),
  private.crm_agreement_complete(uuid) from authenticated, public, anon;
revoke execute on function public.crm_analyst_add(text, text), public.crm_analyst_remove(uuid), public.crm_override_review(uuid, text),
  public.crm_gate_approvers(uuid, text, text), public.crm_eng_size_plan(uuid, uuid[], text, boolean), public.crm_agreement_action(uuid, text, text, jsonb),
  public.crm_agreement_notify(), public.portal_agreements(uuid) from public, anon;
grant execute on function public.crm_analyst_add(text, text), public.crm_analyst_remove(uuid), public.crm_override_review(uuid, text),
  public.crm_gate_approvers(uuid, text, text), public.crm_eng_size_plan(uuid, uuid[], text, boolean), public.crm_agreement_action(uuid, text, text, jsonb),
  public.crm_agreement_notify(), public.portal_agreements(uuid) to authenticated;
-- signing links work without an account
revoke execute on function public.esign_load(uuid), public.esign_sign(uuid, text, text, boolean), public.esign_decline(uuid, text) from public;
grant execute on function public.esign_load(uuid), public.esign_sign(uuid, text, text, boolean), public.esign_decline(uuid, text) to anon, authenticated;

revoke execute on function private.crm_try_email(uuid, text, text, text), private.crm_lms_join() from authenticated, public, anon;
revoke execute on function private.crm_contact_upsert(uuid, jsonb) from authenticated, public, anon;
