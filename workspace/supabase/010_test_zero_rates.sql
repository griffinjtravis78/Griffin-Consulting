-- Test companies may use a $0 rate, so sample engagements never touch the financial reports. Real clients still need a rate above $0.
alter table public.crm_proposal_lines drop constraint crm_proposal_lines_rate_check;
alter table public.crm_proposal_lines add constraint crm_proposal_lines_rate_check check (rate >= 0 and rate <= 1000);
alter table public.crm_invoice_lines drop constraint crm_invoice_lines_rate_check;
alter table public.crm_invoice_lines add constraint crm_invoice_lines_rate_check check (rate >= 0 and rate <= 1000);
do $$
declare def text; was text := 'if tg_op = ''DELETE'' then return old; end if;';
begin
  def := pg_get_functiondef('private.crm_line_guard()'::regprocedure);
  if position(was in def) = 0 then raise exception 'crm_line_guard has changed; update 010 before running it.'; end if;
  def := replace(def, was, was || '
  if new.rate = 0 and not coalesce((select c.is_test from public.crm_companies c where c.id = case when tg_table_name = ''crm_proposal_lines''
      then (select company_id from public.crm_proposals where id = parent) else (select company_id from public.crm_invoices where id = parent) end), false) then
    raise exception ''A $0 rate is only allowed for a test company.'';
  end if;');
  execute def;
end $$;
