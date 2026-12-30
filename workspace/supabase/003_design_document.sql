-- Griffin Consulting Workspace: design document template
-- A deliverable of type "Learning blueprint / design document" carries its structured design here.
-- It follows the deliverable's workflow: editable while a draft, locked while the client reviews it.
alter table public.crm_deliverables add column design jsonb not null default '{}'::jsonb
  check (jsonb_typeof(design) = 'object' and length(design::text) < 200000);
grant insert (design), update (design) on public.crm_deliverables to authenticated;
