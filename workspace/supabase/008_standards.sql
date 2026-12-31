-- Kickoff now agrees the client's communication standards (K3) and training standards (K4).
-- Both are signed with the governance charter at Gate 0, which locks them as version 1.
insert into public.crm_step_catalog (code, phase, kind, sort, title, template, frameworks, priority, effort, start_day, days, after, client_visible)
values ('K-09', 0, 'step', 85, 'Communication and training standards agreed: voice, approvals, lead times, style guide, accessibility, LMS', 'K3,K4', null, 'High', 'S', 3, 8, '{K-02}', true)
on conflict (code) do nothing;
update public.crm_step_catalog set title = 'Gate 0: sponsor signs the governance charter and the communication and training standards', template = 'K1,K3,K4' where code = 'G-0';

-- engagements still in Kickoff get the new step, before their Gate 0
do $$ declare e record; g public.crm_eng_steps; nid uuid;
begin
  perform set_config('crm.action', 'on', true);
  for e in select * from public.crm_engagements where phase = 0 and status = 'Active'
           and not exists (select 1 from public.crm_eng_steps s where s.engagement_id = public.crm_engagements.id and s.code = 'K-09') loop
    select * into g from public.crm_eng_steps where engagement_id = e.id and code = 'G-0';
    insert into public.crm_eng_steps (engagement_id, code, phase, kind, sort, title, template, priority, effort, plan_start, plan_end, client_visible, predecessors)
    values (e.id, 'K-09', 0, 'step', 85, 'Communication and training standards agreed: voice, approvals, lead times, style guide, accessibility, LMS', 'K3,K4', 'High', 'S',
            least(e.start_date + 3, g.plan_end), least(e.start_date + 10, g.plan_end), true,
            coalesce((select array[id] from public.crm_eng_steps where engagement_id = e.id and code = 'K-02'), '{}'))
    returning crm_eng_steps.id into nid;
    update public.crm_eng_steps set predecessors = array_append(predecessors, nid),
      title = 'Gate 0: sponsor signs the governance charter and the communication and training standards', template = 'K1,K3,K4'
      where engagement_id = e.id and code = 'G-0' and gate_state is distinct from 'Approved';
  end loop;
  perform set_config('crm.action', '', true);
end $$;
