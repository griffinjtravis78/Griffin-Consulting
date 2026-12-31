-- Griffin Consulting Workspace: engagements
-- A signed proposal opens an engagement. The engagement carries the master checklist from the
-- Integrated Training and Change Toolkit as steps (with dates, status, priority, level of effort,
-- hours and predecessors), the template forms (K1 to E7, M1 to M5), and six client-signed gates.
-- Gates are decided by the client in the portal, or recorded by staff with a reason.

-- ---------------------------------------------------------------- lists
create or replace function private.crm_effort_hours(p_effort text) returns numeric
language sql immutable set search_path = '' as $$
  select case p_effort when 'XS' then 1 when 'S' then 5 when 'M' then 16 when 'L' then 32 when 'XL' then 48 else 0 end::numeric
$$;
create or replace function private.crm_today() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'America/Chicago')::date $$;

-- ---------------------------------------------------------------- step catalog (the master checklist)
create table public.crm_step_catalog (
  code text primary key,
  phase smallint not null check (phase between 0 and 5),
  kind text not null default 'step' check (kind in ('step','gate','ongoing')),
  sort int not null,
  title text not null,
  template text,                 -- toolkit template code(s) this step produces, e.g. 'A1' or 'A1,A2'
  frameworks text,
  priority text not null check (priority in ('Critical','High','Medium','Low')),
  effort text not null check (effort in ('XS','S','M','L','XL')),
  start_day int not null default 0,       -- days after the phase starts
  days int not null default 1,            -- planned length in days
  after text[] not null default '{}',     -- extra predecessors by catalog code (the gate before is always one)
  client_visible boolean not null default true,
  active boolean not null default true
);

-- planned phase lengths in days
create table public.crm_phase_catalog (
  phase smallint primary key check (phase between 0 and 5),
  name text not null,
  days int not null check (days > 0)
);
insert into public.crm_phase_catalog values
  (0, 'Kickoff', 14), (1, 'Analyze', 28), (2, 'Design', 21), (3, 'Develop', 35), (4, 'Implement', 28), (5, 'Evaluate and sustain', 100);

insert into public.crm_step_catalog (code, phase, kind, sort, title, template, frameworks, priority, effort, start_day, days, after, client_visible) values
  ('K-01', 0, 'step', 10, 'Signed proposal received; engagement opened in the Workspace', null, null, 'Low', 'XS', 0, 1, '{}', true),
  ('K-02', 0, 'step', 20, 'Kickoff held with the executive sponsor; sponsor named in writing', null, 'Kotter 1-2', 'Critical', 'S', 1, 3, '{}', true),
  ('K-03', 0, 'step', 30, 'Governance charter drafted: roles, decision rights, RACI, meetings, escalation, change requests', 'K1', 'Governance', 'High', 'M', 2, 7, '{K-02}', true),
  ('K-04', 0, 'step', 40, 'Gate approvers named and given client portal access', 'K1', 'Governance', 'High', 'XS', 7, 3, '{K-03}', true),
  ('K-05', 0, 'step', 50, 'Stakeholder analysis complete; each key person has an owner and an engagement plan', 'K2', 'Stakeholder analysis', 'High', 'M', 3, 8, '{K-02}', false),
  ('K-06', 0, 'step', 60, 'Project plan built with phase dates and gates', 'M1', null, 'High', 'S', 2, 5, '{}', true),
  ('K-07', 0, 'step', 70, 'RAID log opened with known risks and assumptions', 'M2', null, 'Medium', 'XS', 2, 3, '{}', true),
  ('K-08', 0, 'step', 80, 'Steering committee and weekly working sessions scheduled', 'K1', null, 'Medium', 'XS', 3, 4, '{}', true),
  ('G-0',  0, 'gate', 999, 'Gate 0: sponsor signs the governance charter', 'K1', null, 'Critical', 'XS', 0, 0, '{}', true),
  ('O-01', 0, 'ongoing', 900, 'Weekly status report sent each Friday', 'M1', null, 'Medium', 'M', 0, 0, '{}', true),
  ('O-02', 0, 'ongoing', 910, 'RAID log reviewed in the weekly working session', 'M2', null, 'Medium', 'S', 0, 0, '{}', true),
  ('O-03', 0, 'ongoing', 920, 'Meeting notes and decisions posted within one business day', 'M4', null, 'Low', 'S', 0, 0, '{}', true),
  ('O-04', 0, 'ongoing', 930, 'Scope, schedule and cost changes handled as change orders before work starts', 'M3', null, 'High', 'XS', 0, 0, '{}', true),

  ('A-01', 1, 'step', 10, 'Change impact assessment complete; managers confirm their rows', 'A0', 'Change impact', 'Critical', 'M', 0, 14, '{}', true),
  ('A-02', 1, 'step', 20, 'Change saturation checked for every affected team', 'A8', 'Change saturation', 'Medium', 'S', 0, 10, '{}', true),
  ('A-03', 1, 'step', 30, 'Business goal, baseline, target and critical behaviors defined', 'A1', 'Action Mapping', 'Critical', 'M', 0, 10, '{}', true),
  ('A-04', 1, 'step', 40, 'Each behavior confirmed as a training gap, not a process or tools gap', 'A1,A2', 'Action Mapping', 'High', 'S', 7, 7, '{A-03}', true),
  ('A-05', 1, 'step', 50, 'Task analysis for system, procedure and safety behaviors', 'A7', null, 'Medium', 'L', 10, 14, '{A-03}', true),
  ('A-06', 1, 'step', 60, 'Training needs analysis: audiences, headcount, current skills, constraints', 'A2', null, 'High', 'M', 5, 14, '{}', true),
  ('A-07', 1, 'step', 70, 'Organizational alignment rated by department', 'A3', 'McKinsey 7-S', 'Medium', 'S', 7, 10, '{}', true),
  ('A-08', 1, 'step', 80, 'Sponsorship scorecard scored with the sponsor', 'A4', 'Kotter', 'High', 'XS', 7, 7, '{}', true),
  ('A-09', 1, 'step', 90, 'ADKAR baseline survey sent; results in hand', 'A5', 'ADKAR', 'High', 'S', 7, 14, '{}', true),
  ('A-10', 1, 'step', 100, 'Evaluation plan signed: L4 target, L3 behaviors, L2 and L1 methods, ROI cost categories', 'A6', 'Kirkpatrick, Phillips', 'Critical', 'M', 18, 8, '{A-03}', true),
  ('A-11', 1, 'step', 110, 'Stakeholder analysis refreshed', 'K2', null, 'Medium', 'XS', 24, 4, '{}', false),
  ('G-1',  1, 'gate', 999, 'Gate 1: client signs the analysis report, impact assessment and evaluation plan', 'A0,A1,A6', null, 'Critical', 'XS', 0, 0, '{}', true),

  ('D-01', 2, 'step', 10, 'Learning objectives written with Bloom levels, each tied to an L3 behavior', 'D1', 'Bloom', 'Critical', 'M', 0, 7, '{}', true),
  ('D-02', 2, 'step', 20, 'Learning blend set: formal, coaching and on-the-job practice', 'D2', '70-20-10', 'High', 'S', 3, 6, '{}', true),
  ('D-03', 2, 'step', 30, 'Change and communication plan built around Unfreeze, Change, Refreeze', 'D3', 'Kotter 3-4, Lewin', 'High', 'M', 3, 10, '{}', true),
  ('D-04', 2, 'step', 40, 'Workflow nudges designed', 'D4', 'Nudge', 'Medium', 'S', 7, 7, '{}', true),
  ('D-05', 2, 'step', 50, 'L1 survey, L2 test and L3 observation checklist drafted', 'D5', 'Kirkpatrick', 'High', 'M', 7, 10, '{D-01}', true),
  ('D-06', 2, 'step', 60, 'Resistance management plan drafted, tied to ADKAR causes', 'D6', 'ADKAR', 'Medium', 'S', 7, 7, '{}', false),
  ('D-07', 2, 'step', 70, 'Change champions named and approved by their managers', 'D7', null, 'Medium', 'S', 7, 10, '{}', true),
  ('D-08', 2, 'step', 80, 'Sponsor roadmap agreed with the sponsor', 'D8', 'Kotter', 'High', 'XS', 10, 5, '{}', true),
  ('D-09', 2, 'step', 90, 'Core messages and first FAQ approved', 'D9', null, 'Medium', 'S', 10, 7, '{D-03}', true),
  ('D-10', 2, 'step', 100, 'Design document complete (Workspace deliverable)', null, null, 'Critical', 'L', 10, 10, '{D-01,D-02}', true),
  ('D-11', 2, 'step', 110, 'Stakeholder analysis refreshed', 'K2', null, 'Medium', 'XS', 17, 4, '{}', false),
  ('G-2',  2, 'gate', 999, 'Gate 2: client approves the design document', null, null, 'Critical', 'XS', 0, 0, '{}', true),

  ('V-01', 3, 'step', 10, 'Storyboard and scripts approved before media work starts', 'V3', null, 'Critical', 'L', 0, 10, '{}', true),
  ('V-02', 3, 'step', 20, 'Alpha build tested with 3-5 pilot learners; L1 and L2 pulse recorded', 'V1', 'SAM', 'High', 'L', 8, 9, '{V-01}', true),
  ('V-03', 3, 'step', 30, 'Every SME comment resolved before the next round', 'V4', null, 'High', 'S', 12, 18, '{V-02}', true),
  ('V-04', 3, 'step', 40, 'Beta build tested; changes logged and closed', 'V1', 'SAM', 'High', 'L', 17, 9, '{V-02}', true),
  ('V-05', 3, 'step', 50, 'Job aids built for high-difficulty, low-frequency steps', 'V7', '70-20-10', 'Medium', 'M', 14, 10, '{}', true),
  ('V-06', 3, 'step', 60, 'Facilitator guide finished; client trainers through train-the-trainer', 'V6', null, 'Medium', 'M', 18, 12, '{}', true),
  ('V-07', 3, 'step', 70, 'Manager and champion toolkits built', 'D7', null, 'Medium', 'S', 20, 8, '{}', true),
  ('V-08', 3, 'step', 80, 'Transition plan drafted: what people lose, what support they get', 'V2', 'Bridges', 'Medium', 'S', 20, 8, '{}', true),
  ('V-09', 3, 'step', 90, 'Final build passes the quality and accessibility checklist, including SCORM testing', 'V5', null, 'Critical', 'M', 27, 6, '{V-04}', true),
  ('V-10', 3, 'step', 100, 'Stakeholder analysis refreshed', 'K2', null, 'Medium', 'XS', 31, 4, '{}', false),
  ('G-3',  3, 'gate', 999, 'Gate 3: client accepts the final build', 'V5', null, 'Critical', 'XS', 0, 0, '{}', true),

  ('I-01', 4, 'step', 10, 'Rollout plan set: sessions, enrollment, practice environment', 'I3', null, 'High', 'S', 0, 5, '{}', true),
  ('I-02', 4, 'step', 20, 'LMS seats provisioned with term dates', 'I3', null, 'High', 'XS', 2, 3, '{I-01}', true),
  ('I-03', 4, 'step', 30, 'ADKAR pulse repeated; barrier points by team reviewed', 'A5', 'ADKAR', 'High', 'S', 0, 7, '{}', true),
  ('I-04', 4, 'step', 40, 'Readiness index calculated; go or no-go decision recorded', 'I1', null, 'Critical', 'S', 6, 2, '{I-03}', true),
  ('I-05', 4, 'step', 50, 'Go-live support staffed: floor support, help desk, daily check-in', 'I4', null, 'High', 'S', 4, 4, '{}', true),
  ('I-06', 4, 'step', 60, 'Sponsor launch message sent', 'D8', 'Kotter', 'High', 'XS', 7, 1, '{I-04}', true),
  ('I-07', 4, 'step', 70, 'Training delivered; L1 survey and L2 test collected', null, 'Kirkpatrick', 'Critical', 'L', 8, 14, '{I-04}', true),
  ('I-08', 4, 'step', 80, 'Barrier log open; quick wins announced within 30 days', 'I2', 'Kotter 5-6', 'High', 'S', 8, 20, '{}', true),
  ('I-09', 4, 'step', 90, 'Resistance responses carried out as signs appear', 'D6', null, 'Medium', 'S', 8, 20, '{}', false),
  ('I-10', 4, 'step', 100, 'Bridges pulse sent; neutral-zone teams get extra support', 'V2', 'Bridges', 'Medium', 'XS', 8, 3, '{}', true),
  ('I-11', 4, 'step', 110, 'FAQ updated weekly from help desk and champion questions', 'D9', null, 'Low', 'XS', 8, 20, '{}', true),
  ('I-12', 4, 'step', 120, 'Go-live support exit criteria met', 'I4', null, 'High', 'XS', 22, 4, '{I-05}', true),
  ('I-13', 4, 'step', 130, 'Stakeholder analysis refreshed', 'K2', null, 'Medium', 'XS', 24, 4, '{}', false),
  ('G-4',  4, 'gate', 999, 'Gate 4: go-live confirmed by the sponsor', null, null, 'Critical', 'XS', 0, 0, '{}', true),

  ('E-01', 5, 'step', 10, 'L3 observations at 30, 60 and 90 days', 'E1', 'Kirkpatrick', 'Critical', 'M', 0, 92, '{}', true),
  ('E-02', 5, 'step', 20, 'L4 results measured against the baseline', 'E2', 'Kirkpatrick', 'Critical', 'S', 85, 10, '{}', true),
  ('E-03', 5, 'step', 30, 'ROI, benefit-cost ratio and payback calculated', 'E3', 'Phillips', 'High', 'M', 90, 7, '{E-02}', true),
  ('E-04', 5, 'step', 40, 'Reinforcement checked: coaching, practice, nudges', 'E4', '70-20-10, Nudge, ADKAR', 'High', 'S', 30, 60, '{}', true),
  ('E-05', 5, 'step', 50, 'Adoption scorecard and heatmap; teams below 70 get an action plan', 'E5', null, 'Critical', 'S', 90, 6, '{E-01}', true),
  ('E-06', 5, 'step', 60, 'Certifications tracked with renewal reminders (regulated training)', 'E6', null, 'Low', 'XS', 0, 90, '{}', true),
  ('E-07', 5, 'step', 70, 'Refreeze confirmed: L3 holds at 90 days, old process retired', null, 'Lewin, Kotter 7-8', 'High', 'XS', 90, 6, '{E-01}', true),
  ('E-08', 5, 'step', 80, 'Sustainment and handover plan accepted by client owners', 'E7', null, 'High', 'M', 88, 10, '{}', true),
  ('E-09', 5, 'step', 90, 'Lessons learned session held and recorded', 'M5', null, 'Medium', 'S', 95, 4, '{}', true),
  ('G-5',  5, 'gate', 999, 'Gate 5: final evaluation report and handover plan signed', 'E5,E7', null, 'Critical', 'XS', 0, 0, '{}', true);

-- ---------------------------------------------------------------- engagements
create table public.crm_engagements (
  id uuid primary key default gen_random_uuid(),
  number text unique,
  proposal_id uuid unique references public.crm_proposals (id),
  company_id uuid not null references public.crm_companies (id),
  contact_id uuid references public.crm_contacts (id),
  title text not null check (btrim(title) <> ''),
  status text not null default 'Active' check (status in ('Active','On hold','Closed')),
  phase smallint not null default 0 check (phase between 0 and 5),
  lead uuid,
  start_date date not null,
  budget_hours numeric(10,2) not null default 0,
  baseline_at timestamptz,
  notes text,
  created_at timestamptz not null default now(), created_by uuid,
  updated_at timestamptz not null default now(), updated_by uuid
);
create index crm_engagements_company on public.crm_engagements (company_id);

create table public.crm_eng_steps (
  id uuid primary key default gen_random_uuid(),
  engagement_id uuid not null references public.crm_engagements (id) on delete cascade,
  code text not null,
  phase smallint not null check (phase between 0 and 5),
  kind text not null default 'step' check (kind in ('step','gate','ongoing')),
  sort int not null default 500,
  title text not null check (btrim(title) <> ''),
  template text, frameworks text,
  status text not null default 'Not started' check (status in ('Not started','In progress','Waiting on client','Blocked','Done','Not applicable')),
  status_note text,
  owner uuid,
  client_owner text,
  priority text not null check (priority in ('Critical','High','Medium','Low')),
  priority_default text not null,
  effort text not null check (effort in ('XS','S','M','L','XL')),
  effort_default text not null,
  est_hours numeric(8,2) not null default 0 check (est_hours >= 0),
  actual_hours numeric(8,2) not null default 0,
  plan_start date, plan_end date,
  base_start date, base_end date,
  slips int not null default 0,
  started_on date, ended_on date,
  waiting_since date,
  predecessors uuid[] not null default '{}',
  client_visible boolean not null default true,
  gate_state text check (gate_state in ('Submitted','Changes requested','Approved')),
  gate_submitted_at timestamptz,
  gate_by_name text, gate_at timestamptz, gate_note text, gate_side text check (gate_side in ('client','staff')),
  created_at timestamptz not null default now(), created_by uuid,
  updated_at timestamptz not null default now(), updated_by uuid,
  unique (engagement_id, code),
  check (plan_end is null or plan_start is null or plan_end >= plan_start),
  check (ended_on is null or started_on is null or ended_on >= started_on),
  check (status <> 'Not applicable' or nullif(btrim(status_note), '') is not null),
  check (status_note is null or status_note !~ '\d{9,}'),
  check (kind = 'gate' or gate_state is null)
);
create index crm_eng_steps_engagement on public.crm_eng_steps (engagement_id, phase, sort);
create index crm_eng_steps_owner on public.crm_eng_steps (owner) where status not in ('Done','Not applicable');

create table public.crm_eng_forms (
  id uuid primary key default gen_random_uuid(),
  engagement_id uuid not null references public.crm_engagements (id) on delete cascade,
  code text not null check (code ~ '^[KMADVIE][0-9]$'),
  phase smallint not null check (phase between 0 and 5),
  data jsonb not null default '{}'::jsonb check (pg_column_size(data) < 400000),
  version int not null default 1,
  locked boolean not null default false,
  locked_at timestamptz,
  client_visible boolean not null default true,
  created_at timestamptz not null default now(), created_by uuid,
  updated_at timestamptz not null default now(), updated_by uuid,
  unique (engagement_id, code),
  check (data::text !~ '\d{9,}')
);

create table public.crm_eng_form_versions (
  id bigint generated always as identity primary key,
  form_id uuid not null references public.crm_eng_forms (id) on delete cascade,
  version int not null,
  data jsonb not null,
  approved_at timestamptz not null default now(),
  approved_by_name text,
  gate text,
  unique (form_id, version)
);

-- tasks under a step: communications, training materials and general tasks
create table public.crm_eng_items (
  id uuid primary key default gen_random_uuid(),
  engagement_id uuid not null references public.crm_engagements (id) on delete cascade,
  step_id uuid not null references public.crm_eng_steps (id) on delete cascade,
  kind text not null default 'task' check (kind in ('task','communication','material','session','survey')),
  title text not null check (btrim(title) <> '' and length(title) <= 300),
  status text not null default 'Not started' check (length(status) <= 40),
  done boolean not null default false,          -- set from the status: Done, Sent, Published, Held, Closed, Not applicable, Cancelled
  owner uuid,
  priority text not null default 'Medium' check (priority in ('Critical','High','Medium','Low')),
  effort text not null default 'S' check (effort in ('XS','S','M','L','XL')),
  est_hours numeric(8,2) not null default 0 check (est_hours >= 0),
  actual_hours numeric(8,2) not null default 0,
  plan_start date, plan_end date,              -- for a communication, plan_end is the send date
  started_on date, ended_on date,
  details jsonb not null default '{}'::jsonb check (pg_column_size(details) < 400000),   -- kind-specific fields, the draft, the review log
  files jsonb not null default '[]'::jsonb,     -- [{path, name, at, by}], newest last; older drafts stay
  client_visible boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now(), created_by uuid,
  updated_at timestamptz not null default now(), updated_by uuid,
  check (plan_end is null or plan_start is null or plan_end >= plan_start),
  check (details::text !~ '\d{9,}')
);
create index crm_eng_items_step on public.crm_eng_items (step_id, sort);
create index crm_eng_items_engagement on public.crm_eng_items (engagement_id);

create table public.crm_eng_time (
  id uuid primary key default gen_random_uuid(),
  step_id uuid not null references public.crm_eng_steps (id) on delete cascade,
  item_id uuid references public.crm_eng_items (id) on delete set null,
  user_id uuid not null default auth.uid(),
  worked_on date not null default private.crm_today(),
  hours numeric(6,2) not null check (hours > 0 and hours <= 24),
  note text check (note is null or note !~ '\d{9,}'),
  created_at timestamptz not null default now()
);
create index crm_eng_time_step on public.crm_eng_time (step_id);

-- dated snapshots of everything in an engagement: taken at every gate approval and by hand.
-- The Gate 4 snapshot is the implementation record the evaluation dashboard compares against.
create table public.crm_eng_snapshots (
  id uuid primary key default gen_random_uuid(),
  engagement_id uuid not null references public.crm_engagements (id) on delete cascade,
  label text not null check (btrim(label) <> '' and length(label) <= 120),
  taken_at timestamptz not null default now(),
  taken_by uuid default auth.uid(),
  data jsonb not null
);
create index crm_eng_snapshots_engagement on public.crm_eng_snapshots (engagement_id, taken_at);

create or replace function private.crm_snapshot(p_engagement uuid, p_label text) returns uuid
language sql security definer set search_path = '' as $$
  insert into public.crm_eng_snapshots (engagement_id, label, data)
  select p_engagement, p_label, jsonb_build_object(
    'forms', (select coalesce(jsonb_object_agg(f.code, f.data), '{}') from public.crm_eng_forms f where f.engagement_id = p_engagement),
    'steps', (select coalesce(jsonb_agg(jsonb_build_object('code', s.code, 'phase', s.phase, 'kind', s.kind, 'status', s.status, 'plan_end', s.plan_end, 'base_end', s.base_end,
               'ended_on', s.ended_on, 'est_hours', s.est_hours, 'actual_hours', s.actual_hours, 'slips', s.slips)), '[]') from public.crm_eng_steps s where s.engagement_id = p_engagement),
    'items', (select coalesce(jsonb_agg(jsonb_build_object('kind', i.kind, 'status', i.status, 'done', i.done, 'plan_end', i.plan_end, 'ended_on', i.ended_on,
               'est_hours', i.est_hours, 'actual_hours', i.actual_hours, 'details', i.details - array['reviews','draft','notes'])), '[]') from public.crm_eng_items i where i.engagement_id = p_engagement))
  returning id
$$;

create or replace function public.crm_snapshot_take(p_engagement uuid, p_label text) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_crm_staff() then raise exception 'Only Griffin Consulting staff can do this.'; end if;
  return private.crm_snapshot(p_engagement, coalesce(nullif(btrim(p_label), ''), 'Snapshot'));
end $$;

-- engagement history goes in the shared review history
alter table public.crm_doc_events drop constraint crm_doc_events_kind_check;
alter table public.crm_doc_events add constraint crm_doc_events_kind_check check (kind in ('proposal','deliverable','invoice','engagement'));

-- ---------------------------------------------------------------- stamps and guards
create or replace function private.crm_audit_diff(p_old jsonb, p_new jsonb, p_table text, p_id uuid, p_quiet text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare d jsonb;
begin
  select jsonb_object_agg(e.key, jsonb_build_array(p_old -> e.key, e.value)) into d
    from jsonb_each(p_new - p_quiet) e where e.value is distinct from p_old -> e.key;
  if d is not null then insert into public.crm_audit (by_user, table_name, record_id, changes) values (auth.uid(), p_table, p_id, d); end if;
end $$;

create or replace function private.crm_engagement_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.number := private.crm_next('E'); new.created_at := now(); new.created_by := auth.uid(); new.updated_at := now(); new.updated_by := auth.uid();
    if coalesce(current_setting('crm.action', true), '') <> 'on' then new.phase := 0; new.baseline_at := null; end if;
    return new;
  end if;
  new.id := old.id; new.number := old.number; new.created_at := old.created_at; new.created_by := old.created_by; new.proposal_id := old.proposal_id;
  if coalesce(current_setting('crm.action', true), '') <> 'on' then new.phase := old.phase; new.baseline_at := old.baseline_at; new.company_id := old.company_id; end if;
  new.updated_at := now(); new.updated_by := auth.uid();
  perform private.crm_audit_diff(to_jsonb(old), to_jsonb(new), tg_table_name, new.id, array['updated_at','updated_by']);
  return new;
end $$;
create trigger crm_engagements_stamp before insert or update on public.crm_engagements for each row execute function private.crm_engagement_stamp();

create or replace function private.crm_step_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
declare today date := private.crm_today(); act boolean := coalesce(current_setting('crm.action', true), '') = 'on';
begin
  if tg_op = 'INSERT' then
    new.created_at := now(); new.created_by := auth.uid(); new.updated_at := now(); new.updated_by := auth.uid();
    new.priority_default := coalesce(new.priority_default, new.priority); new.effort_default := coalesce(new.effort_default, new.effort);
    if new.est_hours = 0 then new.est_hours := private.crm_effort_hours(new.effort); end if;
    if not act then new.actual_hours := 0; new.gate_state := null; new.base_start := null; new.base_end := null; new.slips := 0;
      if new.kind = 'gate' and new.status = 'Done' then raise exception 'A gate is closed by the client''s approval, not by a status change.'; end if;
    end if;
    return new;
  end if;
  new.id := old.id; new.engagement_id := old.engagement_id; new.code := old.code; new.kind := old.kind;
  new.created_at := old.created_at; new.created_by := old.created_by;
  new.priority_default := old.priority_default; new.effort_default := old.effort_default;
  if not act then
    new.actual_hours := old.actual_hours; new.base_start := old.base_start; new.base_end := old.base_end; new.slips := old.slips;
    new.gate_state := old.gate_state; new.gate_submitted_at := old.gate_submitted_at; new.gate_by_name := old.gate_by_name;
    new.gate_at := old.gate_at; new.gate_note := old.gate_note; new.gate_side := old.gate_side;
    if new.kind = 'gate' and new.status is distinct from old.status and (new.status in ('Done','Waiting on client') or old.status in ('Done','Waiting on client')) then
      raise exception 'Gates are sent for approval and closed by the client''s decision. Use Send for approval.';
    end if;
  end if;
  -- an effort change moves the estimate, unless someone typed their own estimate
  if new.effort is distinct from old.effort and new.est_hours is not distinct from old.est_hours then new.est_hours := private.crm_effort_hours(new.effort); end if;
  -- dates people do not have to type
  if new.status is distinct from old.status then
    if new.status in ('In progress','Waiting on client','Blocked','Done') and new.started_on is null then new.started_on := today; end if;
    if new.status = 'Done' and new.ended_on is null then new.ended_on := greatest(today, coalesce(new.started_on, today)); end if;
    if old.status = 'Done' and new.status <> 'Done' and new.ended_on is not distinct from old.ended_on then new.ended_on := null; end if;
    if new.status = 'Waiting on client' then new.waiting_since := today; end if;
  end if;
  if new.status <> 'Waiting on client' then new.waiting_since := null; end if;
  -- slips count once the plan has a baseline
  if old.base_end is not null and new.plan_end > old.plan_end then new.slips := new.slips + 1; end if;
  if (to_jsonb(old) - array['updated_at','updated_by']) = (to_jsonb(new) - array['updated_at','updated_by']) then return new; end if;
  new.updated_at := now(); new.updated_by := auth.uid();
  perform private.crm_audit_diff(to_jsonb(old), to_jsonb(new), tg_table_name, new.id, array['updated_at','updated_by','actual_hours']);
  return new;
end $$;
create trigger crm_eng_steps_stamp before insert or update on public.crm_eng_steps for each row execute function private.crm_step_stamp();

create or replace function private.crm_form_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now(); new.created_by := auth.uid(); new.updated_at := now(); new.updated_by := auth.uid();
    new.version := 1; new.locked := false; new.locked_at := null; return new;
  end if;
  new.id := old.id; new.engagement_id := old.engagement_id; new.code := old.code; new.created_at := old.created_at; new.created_by := old.created_by;
  if coalesce(current_setting('crm.action', true), '') <> 'on' then
    if old.locked then raise exception 'This form was approved at a gate and is locked. Open a new version to change it.'; end if;
    new.version := old.version; new.locked := old.locked; new.locked_at := old.locked_at; new.phase := old.phase;
  end if;
  new.updated_at := now(); new.updated_by := auth.uid();
  return new;
end $$;
create trigger crm_eng_forms_stamp before insert or update on public.crm_eng_forms for each row execute function private.crm_form_stamp();

create or replace function private.crm_form_guard_delete() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.locked or old.version > 1 then raise exception 'Approved forms are kept. They cannot be deleted.'; end if;
  return old;
end $$;
create trigger crm_eng_forms_delete before delete on public.crm_eng_forms for each row execute function private.crm_form_guard_delete();

create or replace function private.crm_step_guard_delete() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('crm.action', true), '') <> 'on' and (old.kind <> 'step' or old.code !~ '^X-' or old.actual_hours > 0) then
    raise exception 'Checklist steps are kept for the record. Mark the step Not applicable instead.';
  end if;
  return old;
end $$;
create trigger crm_eng_steps_delete before delete on public.crm_eng_steps for each row execute function private.crm_step_guard_delete();

create or replace function private.crm_item_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
declare today date := private.crm_today(); act boolean := coalesce(current_setting('crm.action', true), '') = 'on';
begin
  new.engagement_id := (select engagement_id from public.crm_eng_steps where id = new.step_id);
  if new.engagement_id is null then raise exception 'Step not found.'; end if;
  new.done := new.status in ('Done','Sent','Published','Held','Closed','Not applicable','Cancelled');
  if tg_op = 'INSERT' then
    new.created_at := now(); new.created_by := auth.uid(); new.updated_at := now(); new.updated_by := auth.uid();
    if not act then new.actual_hours := 0; end if;
    if new.est_hours = 0 then new.est_hours := private.crm_effort_hours(new.effort); end if;
    if new.status <> 'Not started' and new.started_on is null then new.started_on := today; end if;
    if new.done and new.ended_on is null then new.ended_on := today; end if;
    return new;
  end if;
  new.id := old.id; new.created_at := old.created_at; new.created_by := old.created_by;
  if not act then new.actual_hours := old.actual_hours; end if;
  if old.engagement_id <> new.engagement_id then raise exception 'A task stays in its engagement.'; end if;
  if new.effort is distinct from old.effort and new.est_hours is not distinct from old.est_hours then new.est_hours := private.crm_effort_hours(new.effort); end if;
  if new.status is distinct from old.status then
    if new.status <> 'Not started' and new.started_on is null then new.started_on := today; end if;
    if new.done and not old.done and new.ended_on is null then new.ended_on := greatest(today, coalesce(new.started_on, today)); end if;
    if old.done and not new.done and new.ended_on is not distinct from old.ended_on then new.ended_on := null; end if;
  end if;
  if (to_jsonb(old) - array['updated_at','updated_by']) = (to_jsonb(new) - array['updated_at','updated_by']) then return new; end if;
  new.updated_at := now(); new.updated_by := auth.uid();
  perform private.crm_audit_diff(to_jsonb(old), to_jsonb(new), tg_table_name, new.id, array['updated_at','updated_by','actual_hours','files']);
  return new;
end $$;
create trigger crm_eng_items_stamp before insert or update on public.crm_eng_items for each row execute function private.crm_item_stamp();

-- logged time adds up on the step
create or replace function private.crm_time_total() returns trigger
language plpgsql security definer set search_path = '' as $$
declare s uuid := coalesce(new.step_id, old.step_id);
begin
  if tg_op <> 'DELETE' and new.item_id is not null and not exists (select 1 from public.crm_eng_items where id = new.item_id and step_id = new.step_id) then
    raise exception 'That task belongs to another step.';
  end if;
  if tg_op = 'UPDATE' and new.user_id is distinct from old.user_id then raise exception 'Time entries keep their author.'; end if;
  -- direct edits only; a cascade from a removed task (item_id set to null) is allowed
  if tg_op in ('UPDATE','DELETE') and old.user_id is distinct from auth.uid()
     and not (tg_op = 'UPDATE' and new.item_id is null and (to_jsonb(new) - 'item_id') = (to_jsonb(old) - 'item_id')) then
    raise exception 'Only the person who logged time can change it.';
  end if;
  perform set_config('crm.action', 'on', true);
  update public.crm_eng_steps set actual_hours = (select coalesce(sum(hours), 0) from public.crm_eng_time where step_id = s) where id = s;
  update public.crm_eng_items i set actual_hours = (select coalesce(sum(hours), 0) from public.crm_eng_time t where t.item_id = i.id)
    where i.id in (new.item_id, old.item_id);
  perform set_config('crm.action', '', true);
  return null;
end $$;
create trigger crm_eng_time_total after insert or update or delete on public.crm_eng_time for each row execute function private.crm_time_total();

create or replace function private.crm_time_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
begin new.user_id := auth.uid(); new.created_at := now(); return new; end $$;
create trigger crm_eng_time_stamp before insert on public.crm_eng_time for each row execute function private.crm_time_stamp();

-- ---------------------------------------------------------------- open an engagement from a proposal
create or replace function private.crm_engagement_open(p_proposal uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare p public.crm_proposals; e uuid; start date; ph record; cg record; gate uuid; prev_gate uuid; ids jsonb := '{}'::jsonb;
  ph_start date; ph_end date; total int;
begin
  select * into p from public.crm_proposals where id = p_proposal;
  if p.id is null then raise exception 'Proposal not found.'; end if;
  select id into e from public.crm_engagements where proposal_id = p.id;
  if e is not null then return e; end if;
  start := greatest(coalesce(p.start_date, private.crm_today()), private.crm_today());
  perform set_config('crm.action', 'on', true);
  insert into public.crm_engagements (proposal_id, company_id, contact_id, title, start_date, budget_hours, lead)
  values (p.id, p.company_id, p.contact_id, p.title, start,
          (select coalesce(sum(hours), 0) from public.crm_proposal_lines where proposal_id = p.id and unit = 'hour'), coalesce(p.sent_by, p.created_by))
  returning id into e;
  ph_start := start;
  for ph in select * from public.crm_phase_catalog order by phase loop
    ph_end := ph_start + ph.days - 1;
    for cg in select * from public.crm_step_catalog where active and phase = ph.phase order by case kind when 'gate' then 2 else 0 end, sort loop
      if cg.kind = 'ongoing' then continue; end if;
      insert into public.crm_eng_steps (engagement_id, code, phase, kind, sort, title, template, frameworks, priority, effort, plan_start, plan_end, client_visible,
        predecessors, status, started_on, ended_on)
      values (e, cg.code, cg.phase, cg.kind, cg.sort, cg.title, cg.template, cg.frameworks, cg.priority, cg.effort,
        case when cg.kind = 'gate' then ph_end else least(ph_start + cg.start_day, ph_end) end,
        case when cg.kind = 'gate' then ph_end else least(ph_start + cg.start_day + greatest(cg.days, 1) - 1, ph_end) end,
        cg.client_visible,
        case when cg.kind = 'gate' then (select coalesce(array_agg((ids ->> k)::uuid), '{}') from jsonb_object_keys(ids) k
                                          where k in (select code from public.crm_step_catalog where phase = ph.phase and kind = 'step' and active))
             else array_remove(array[prev_gate] || (select coalesce(array_agg((ids ->> a)::uuid), '{}') from unnest(cg.after) a where ids ? a), null) end,
        case when cg.code = 'K-01' then 'Done' else 'Not started' end,
        case when cg.code = 'K-01' then private.crm_today() end, case when cg.code = 'K-01' then private.crm_today() end)
      returning id into gate;
      ids := ids || jsonb_build_object(cg.code, gate);
      if cg.kind = 'gate' then prev_gate := gate; end if;
    end loop;
    ph_start := ph_end + 1;
  end loop;
  -- the weekly controls run for the whole engagement
  insert into public.crm_eng_steps (engagement_id, code, phase, kind, sort, title, template, priority, effort, plan_start, plan_end, client_visible, status, started_on)
  select e, k2.code, 0, 'ongoing', k2.sort, k2.title, k2.template, k2.priority, k2.effort, start, ph_start - 1, k2.client_visible, 'In progress', start
    from public.crm_step_catalog k2 where k2.active and k2.kind = 'ongoing';
  perform set_config('crm.action', '', true);
  insert into public.crm_doc_events (kind, doc_id, company_id, event, side, by_user, by_name)
  values ('engagement', e, p.company_id, 'Engagement opened', 'staff', auth.uid(), 'Griffin Consulting');
  perform private.crm_post(p.company_id, p.contact_id, 'Engagement opened',
    'Engagement ' || (select number from public.crm_engagements where id = e) || ' opened from proposal ' || p.number || '. Kickoff starts ' || to_char(start, 'Mon DD, YYYY') || '.');
  return e;
end $$;

create or replace function private.crm_proposal_accepted() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'Accepted' and old.status is distinct from 'Accepted' then perform private.crm_engagement_open(new.id); end if;
  return null;
end $$;
create trigger crm_proposals_engagement after update on public.crm_proposals for each row execute function private.crm_proposal_accepted();

create or replace function public.crm_engagement_from_proposal(p_proposal uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_crm_staff() then raise exception 'Only Griffin Consulting staff can do this.'; end if;
  if (select status from public.crm_proposals where id = p_proposal) is distinct from 'Accepted' then raise exception 'Only an accepted proposal opens an engagement.'; end if;
  return private.crm_engagement_open(p_proposal);
end $$;

-- ---------------------------------------------------------------- schedule: push later steps when an earlier one slips
create or replace function public.crm_eng_reschedule(p_engagement uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare s record; need date; moved int := 0; len int;
begin
  if not private.is_crm_staff() then raise exception 'Only Griffin Consulting staff can do this.'; end if;
  for s in select * from public.crm_eng_steps where engagement_id = p_engagement and kind <> 'ongoing' and cardinality(predecessors) > 0
           order by phase, case kind when 'gate' then 2 else 0 end, sort loop
    if s.status in ('Done','Not applicable') or s.plan_start is null then continue; end if;
    select max(plan_end) + case when s.kind = 'gate' then 0 else 1 end into need
      from public.crm_eng_steps where id = any(s.predecessors) and status <> 'Not applicable';
    if need is not null and need > s.plan_start then
      len := coalesce(s.plan_end - s.plan_start, 0);
      update public.crm_eng_steps set plan_start = need, plan_end = need + len where id = s.id;
      moved := moved + 1;
    end if;
  end loop;
  return moved;
end $$;

-- ---------------------------------------------------------------- gates
create or replace function private.crm_gate_close(p_step uuid, p_decision text, p_name text, p_note text, p_side text) returns void
language plpgsql security definer set search_path = '' as $$
declare g public.crm_eng_steps; e public.crm_engagements; f record; today date := private.crm_today(); label text;
begin
  select * into g from public.crm_eng_steps where id = p_step for update;
  select * into e from public.crm_engagements where id = g.engagement_id for update;
  if g.kind <> 'gate' then raise exception 'That is not a gate.'; end if;
  if g.gate_state is distinct from 'Submitted' then raise exception 'This gate is not waiting for a decision.'; end if;
  if p_decision not in ('approve','changes') then raise exception 'Choose approve or request changes.'; end if;
  if p_decision = 'changes' and nullif(btrim(p_note), '') is null then raise exception 'Say what needs to change.'; end if;
  if nullif(btrim(p_name), '') is null then raise exception 'A name is required.'; end if;
  if coalesce(p_note, '') ~ '\d{9,}' then raise exception 'Leave account and ID numbers out of notes.'; end if;
  label := split_part(g.title, ':', 1);
  perform set_config('crm.action', 'on', true);
  if p_decision = 'approve' then
    update public.crm_eng_steps set status = 'Done', gate_state = 'Approved', gate_by_name = btrim(p_name), gate_at = now(), gate_note = nullif(btrim(p_note), ''),
      gate_side = p_side, ended_on = today, started_on = coalesce(started_on, today) where id = g.id;
    -- the phase's forms are approved as they stand: keep a copy and lock them
    for f in select * from public.crm_eng_forms where engagement_id = e.id and phase = g.phase and not locked and code !~ '^M' loop
      insert into public.crm_eng_form_versions (form_id, version, data, approved_by_name, gate) values (f.id, f.version, f.data, btrim(p_name), label)
        on conflict (form_id, version) do update set data = excluded.data, approved_at = now(), approved_by_name = excluded.approved_by_name, gate = excluded.gate;
      update public.crm_eng_forms set locked = true, locked_at = now() where id = f.id;
    end loop;
    if g.phase = 0 and e.baseline_at is null then
      update public.crm_eng_steps set base_start = plan_start, base_end = plan_end where engagement_id = e.id;
      update public.crm_engagements set baseline_at = now() where id = e.id;
    end if;
    update public.crm_engagements set phase = least(g.phase + 1, 5), status = case when g.phase = 5 then 'Closed' else status end where id = e.id;
    perform private.crm_snapshot(e.id, label || ' approved' || case when g.phase = 4 then ': implementation record' else '' end);
  else
    update public.crm_eng_steps set status = 'In progress', gate_state = 'Changes requested', gate_by_name = btrim(p_name), gate_at = now(),
      gate_note = btrim(p_note), gate_side = p_side where id = g.id;
  end if;
  perform set_config('crm.action', '', true);
  insert into public.crm_doc_events (kind, doc_id, company_id, event, version, note, side, by_user, by_name)
  values ('engagement', e.id, e.company_id, label || case when p_decision = 'approve' then ' approved' else ': changes requested' end,
          null, nullif(btrim(p_note), ''), p_side, auth.uid(), btrim(p_name));
  perform private.crm_post(e.company_id, e.contact_id, e.number || ': ' || label || case when p_decision = 'approve' then ' approved' else ' returned with changes' end,
    concat_ws(E'\n', 'Decision by ' || btrim(p_name) || case when p_side = 'staff' then ', recorded by Griffin Consulting' else ', in the client portal' end || '.', nullif(btrim(p_note), '')));
end $$;

create or replace function public.crm_gate_submit(p_step uuid, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare g public.crm_eng_steps; e public.crm_engagements; open_n int;
begin
  if not private.is_crm_staff() then raise exception 'Only Griffin Consulting staff can do this.'; end if;
  select * into g from public.crm_eng_steps where id = p_step for update;
  select * into e from public.crm_engagements where id = g.engagement_id;
  if g.kind <> 'gate' then raise exception 'That is not a gate.'; end if;
  if g.gate_state in ('Submitted','Approved') then raise exception 'This gate is already %.', lower(g.gate_state); end if;
  if g.phase > e.phase then raise exception 'Finish the earlier gate first.'; end if;
  select count(*) into open_n from public.crm_eng_steps where engagement_id = g.engagement_id and phase = g.phase and kind = 'step' and status not in ('Done','Not applicable');
  if open_n > 0 then raise exception '% step(s) in this phase are not Done or Not applicable yet.', open_n; end if;
  if coalesce(p_note, '') ~ '\d{9,}' then raise exception 'Leave account and ID numbers out of notes.'; end if;
  perform set_config('crm.action', 'on', true);
  update public.crm_eng_steps set status = 'Waiting on client', gate_state = 'Submitted', gate_submitted_at = now(), gate_note = nullif(btrim(p_note), ''),
    gate_by_name = null, gate_at = null, gate_side = null where id = g.id;
  perform set_config('crm.action', '', true);
  insert into public.crm_doc_events (kind, doc_id, company_id, event, note, side, by_user, by_name)
  values ('engagement', e.id, e.company_id, split_part(g.title, ':', 1) || ' sent for approval', nullif(btrim(p_note), ''), 'staff', auth.uid(),
          coalesce((select name from public.crm_staff where user_id = auth.uid()), 'Griffin Consulting'));
end $$;

-- staff record a decision the client gave outside the portal (signed PDF, email)
create or replace function public.crm_gate_record(p_step uuid, p_decision text, p_name text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_crm_staff() then raise exception 'Only Griffin Consulting staff can do this.'; end if;
  if nullif(btrim(p_note), '') is null then raise exception 'Say how the client gave this decision (for example, signed PDF by email on a date).'; end if;
  perform private.crm_gate_close(p_step, p_decision, p_name, p_note, 'staff');
end $$;

-- a locked form gets a new version to edit; the approved copy stays
create or replace function public.crm_form_new_version(p_form uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not private.is_crm_staff() then raise exception 'Only Griffin Consulting staff can do this.'; end if;
  perform set_config('crm.action', 'on', true);
  update public.crm_eng_forms set version = version + 1, locked = false, locked_at = null where id = p_form and locked;
  get diagnostics n = row_count;
  perform set_config('crm.action', '', true);
  if n = 0 then raise exception 'That form is not locked.'; end if;
end $$;

-- ---------------------------------------------------------------- client portal
create or replace function public.portal_engagements(p_company uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.portal_check(p_company);
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', e.id, 'number', e.number, 'title', e.title, 'status', e.status, 'phase', e.phase, 'start_date', e.start_date, 'baseline_at', e.baseline_at,
      'steps', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'code', s.code, 'phase', s.phase, 'kind', s.kind, 'sort', s.sort, 'title', s.title,
                 'template', s.template, 'status', s.status, 'client_owner', s.client_owner, 'priority', s.priority, 'plan_start', s.plan_start, 'plan_end', s.plan_end,
                 'base_end', s.base_end, 'started_on', s.started_on, 'ended_on', s.ended_on, 'waiting_since', s.waiting_since, 'predecessors', s.predecessors,
                 'gate_state', s.gate_state, 'gate_by_name', s.gate_by_name, 'gate_at', s.gate_at, 'gate_note', s.gate_note, 'gate_submitted_at', s.gate_submitted_at)
                 order by s.phase, s.sort), '[]') from public.crm_eng_steps s where s.engagement_id = e.id and s.client_visible),
      'forms', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'code', f.code, 'phase', f.phase, 'version', f.version, 'locked', f.locked,
                 'updated_at', f.updated_at, 'data', f.data,
                 'approved', (select jsonb_build_object('version', v.version, 'data', v.data, 'at', v.approved_at, 'by', v.approved_by_name, 'gate', v.gate)
                              from public.crm_eng_form_versions v where v.form_id = f.id order by v.version desc limit 1))
                 order by f.code), '[]') from public.crm_eng_forms f where f.engagement_id = e.id and f.client_visible),
      'items', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'step_id', i.step_id, 'kind', i.kind, 'title', i.title, 'status', i.status, 'done', i.done,
                 'plan_start', i.plan_start, 'plan_end', i.plan_end, 'ended_on', i.ended_on, 'details', i.details - array['reviews','notes','draft'],
                 'files', (select coalesce(jsonb_agg(jsonb_build_object('name', x ->> 'name', 'at', x ->> 'at')), '[]') from jsonb_array_elements(i.files) x))
                 order by i.plan_end nulls last, i.sort), '[]')
                 from public.crm_eng_items i join public.crm_eng_steps st on st.id = i.step_id where i.engagement_id = e.id and i.client_visible and st.client_visible),
      'events', (select coalesce(jsonb_agg(jsonb_build_object('at', d.at, 'event', d.event, 'note', d.note, 'side', d.side, 'by_name', d.by_name) order by d.at), '[]')
                 from public.crm_doc_events d where d.kind = 'engagement' and d.doc_id = e.id)
    ) order by e.created_at desc) from public.crm_engagements e where e.company_id = p_company), '[]'::jsonb);
end $$;

create or replace function public.portal_gate_decide(p_step uuid, p_decision text, p_name text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare co uuid;
begin
  select e.company_id into co from public.crm_eng_steps s join public.crm_engagements e on e.id = s.engagement_id where s.id = p_step and s.client_visible;
  perform private.portal_check(co);
  perform set_config('crm.side', 'client', true);
  perform private.crm_gate_close(p_step, p_decision, coalesce(nullif(btrim(p_name), ''), private.portal_name()), p_note, 'client');
end $$;

-- ---------------------------------------------------------------- access
alter table public.crm_step_catalog enable row level security;
alter table public.crm_phase_catalog enable row level security;
alter table public.crm_engagements enable row level security;
alter table public.crm_eng_steps enable row level security;
alter table public.crm_eng_forms enable row level security;
alter table public.crm_eng_form_versions enable row level security;
alter table public.crm_eng_time enable row level security;
alter table public.crm_eng_items enable row level security;
alter table public.crm_eng_snapshots enable row level security;

create policy crm_step_catalog_read on public.crm_step_catalog for select to authenticated using ((select private.is_crm_staff()));
create policy crm_phase_catalog_read on public.crm_phase_catalog for select to authenticated using ((select private.is_crm_staff()));
create policy crm_engagements_all on public.crm_engagements for all to authenticated using ((select private.is_crm_staff())) with check ((select private.is_crm_staff()));
create policy crm_eng_steps_all on public.crm_eng_steps for all to authenticated using ((select private.is_crm_staff())) with check ((select private.is_crm_staff()));
create policy crm_eng_forms_all on public.crm_eng_forms for all to authenticated using ((select private.is_crm_staff())) with check ((select private.is_crm_staff()));
create policy crm_eng_form_versions_read on public.crm_eng_form_versions for select to authenticated using ((select private.is_crm_staff()));
create policy crm_eng_items_all on public.crm_eng_items for all to authenticated using ((select private.is_crm_staff())) with check ((select private.is_crm_staff()));
create policy crm_eng_snapshots_read on public.crm_eng_snapshots for select to authenticated using ((select private.is_crm_staff()));
create policy crm_eng_time_all on public.crm_eng_time for all to authenticated using ((select private.is_crm_staff())) with check ((select private.is_crm_staff()));

grant select on public.crm_step_catalog, public.crm_phase_catalog, public.crm_eng_form_versions, public.crm_eng_snapshots to authenticated;
grant select, update on public.crm_engagements to authenticated;
grant select, insert, update, delete on public.crm_eng_steps, public.crm_eng_forms, public.crm_eng_time, public.crm_eng_items to authenticated;

grant execute on all functions in schema private to authenticated;
revoke execute on function private.crm_engagement_open(uuid), private.crm_gate_close(uuid, text, text, text, text), private.crm_snapshot(uuid, text) from authenticated, public, anon;
revoke execute on function public.crm_engagement_from_proposal(uuid), public.crm_eng_reschedule(uuid), public.crm_gate_submit(uuid, text),
  public.crm_gate_record(uuid, text, text, text), public.crm_form_new_version(uuid), public.portal_engagements(uuid),
  public.portal_gate_decide(uuid, text, text, text), public.crm_snapshot_take(uuid, text) from public, anon;
grant execute on function public.crm_engagement_from_proposal(uuid), public.crm_eng_reschedule(uuid), public.crm_gate_submit(uuid, text),
  public.crm_gate_record(uuid, text, text, text), public.crm_form_new_version(uuid), public.portal_engagements(uuid),
  public.portal_gate_decide(uuid, text, text, text), public.crm_snapshot_take(uuid, text) to authenticated;
