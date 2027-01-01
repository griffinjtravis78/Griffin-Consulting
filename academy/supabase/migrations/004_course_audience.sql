-- Who each course is for, shown on course cards.
alter table public.courses add column if not exists audience text;

update public.courses c set audience = v.a
from (values
  ('NSB-101', 'New and aspiring supervisors, team leads'),
  ('NSB-102', 'New and aspiring supervisors, team leads'),
  ('NSB-103', 'New and aspiring supervisors, team leads'),
  ('NSB-104', 'New supervisors and managers leading a change'),
  ('IDD-210', 'Trainers, instructional designers, HR and L&D staff'),
  ('ROI-202', 'Managers, project leads, training and finance staff'),
  ('PSR-201', 'Supervisors, team leads, process and quality staff'),
  ('BVB-203', 'Managers, IT and project leads, decision makers'),
  ('OCM-100', 'OCM Workflow users: change managers, trainers, project teams'),
  ('IHB-100', 'Owners and managers of businesses with 1 to 50 employees (AR, KS, MO, OK)'),
  ('DJ-140', 'DJs, karaoke hosts and emcees who play bars'),
  ('HSP-120', 'Bartenders, servers, barbacks and shift leads in Missouri'),
  ('SOC-150', 'Bartenders, servers or managers who run a bar''s social media'),
  ('SOC-160', 'Clerks, managers or sales associates who run a spa''s social media'),
  ('SPA-130', 'Front desk clerks, sales associates and shift leads at a spa'),
  ('GCP-100', 'Client sponsors, approvers, leads and subject matter experts')
) as v(n, a)
where c.course_number = v.n and c.tenant_id is null and c.audience is null;
