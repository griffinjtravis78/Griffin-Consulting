-- Fix: signing the last signature on a contract opens the engagement and then records it on the contract.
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
