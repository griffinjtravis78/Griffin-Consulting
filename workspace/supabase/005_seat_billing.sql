-- Griffin Consulting Workspace: per-seat billing
-- Lines can now be billed per hour (as before), per seat, or per seat per month.
-- Every seat line has a term (seats from one date to another). For monthly seats the months are counted from the term,
-- partial months rounded up, so the dates and the amount always agree.
-- The quantity column is still named "hours"; for seat lines it holds the number of seats.
-- Seat prices come from the pricing guide; outside a seat item's range a written reason is required, as with hourly rates.

alter table public.crm_rate_card add column unit text not null default 'hour' check (unit in ('hour','seat','seat_month'));
insert into public.crm_rate_card (code, service, phase, default_rate, min_rate, max_rate, typical_hours, sort, unit) values
  ('SEAT-ACAD', 'Griffin Academy course seat',                    'Implementation', 9.99, 7.99, 9.99, '10 percent off at 25 seats, 20 percent off at 100', 70, 'seat'),
  ('SEAT-LMS',  'LMS hosting, per active user per month',         'Implementation', 7.00, 4.00, 10.00, '$4 to $10 per active user per month', 71, 'seat_month'),
  ('SEAT-DAP',  'Digital adoption platform, per user per month',  'Implementation', 4.00, 2.00, 6.00, '$2 to $6 per user per month', 72, 'seat_month'),
  ('SEAT-WS',   'Workshop seat (per participant)',                'Implementation', 250.00, 150.00, 450.00, 'per participant, per workshop day', 73, 'seat');

do $$ declare t text; begin
  foreach t in array array['crm_proposal_lines','crm_invoice_lines'] loop
    execute format('alter table public.%I add column unit text not null default %L check (unit in (''hour'',''seat'',''seat_month''))', t, 'hour');
    execute format('alter table public.%I add column months int check (months is null or months between 1 and 60)', t);
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_hours_check');
    execute format('alter table public.%I add constraint %I check (hours > 0 and hours <= 100000)', t, t || '_qty_check');
    execute format('alter table public.%I add column term_start date, add column term_end date', t);
    execute format('alter table public.%I add constraint %I check ((unit = ''seat_month'') = (months is not null))', t, t || '_unit_months');
    execute format('alter table public.%I add constraint %I check (unit = ''hour'' or (term_start is not null and term_end is not null and term_end >= term_start))', t, t || '_seat_term');
    execute format('alter table public.%I drop column amount', t);
    execute format('alter table public.%I add column amount numeric(12,2) generated always as (round(hours * rate * coalesce(months, 1), 2)) stored', t);
  end loop;
end $$;
grant insert (unit, term_start, term_end), update (unit, term_start, term_end) on public.crm_proposal_lines, public.crm_invoice_lines to authenticated;

-- a line's unit always matches its rate card item
create function private.crm_line_unit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare u text;
begin
  select unit into u from public.crm_rate_card where code = new.code;
  if u is not null then new.unit := u; end if;
  if new.unit = 'hour' then new.term_start := null; new.term_end := null;
  elsif new.term_start is null or new.term_end is null then raise exception 'Seats need a term: the first and last day they are active.';
  elsif new.term_end < new.term_start then raise exception 'The seat term ends before it starts.'; end if;
  -- months in the term, partial months rounded up (Jan 1 to Dec 31 is 12)
  new.months := case when new.unit = 'seat_month' then greatest(1,
    (extract(year from age(new.term_end + 1, new.term_start)) * 12 + extract(month from age(new.term_end + 1, new.term_start))
     + case when extract(day from age(new.term_end + 1, new.term_start)) > 0 then 1 else 0 end)::int) end;
  if new.unit <> 'hour' and new.hours <> trunc(new.hours) then raise exception 'Seats must be a whole number.'; end if;
  return new;
end $$;
create trigger crm_proposal_lines_unit before insert or update on public.crm_proposal_lines for each row execute function private.crm_line_unit();
create trigger crm_invoice_lines_unit before insert or update on public.crm_invoice_lines for each row execute function private.crm_line_unit();

-- rate messages name the unit
create or replace function private.crm_line_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record; st text; parent uuid;
begin
  if tg_table_name = 'crm_proposal_lines' then
    parent := coalesce(new.proposal_id, old.proposal_id);
    select status into st from public.crm_proposals where id = parent;
    if st not in ('Draft','In review') then raise exception 'This proposal is %. Revise it to change its lines.', st; end if;
    if tg_op <> 'DELETE' and new.proposal_id <> coalesce(old.proposal_id, new.proposal_id) then raise exception 'Lines cannot move between proposals.'; end if;
  else
    parent := coalesce(new.invoice_id, old.invoice_id);
    select status into st from public.crm_invoices where id = parent;
    if st <> 'Draft' then raise exception 'This invoice is %. Its lines cannot change.', st; end if;
    if tg_op <> 'DELETE' and new.invoice_id <> coalesce(old.invoice_id, new.invoice_id) then raise exception 'Lines cannot move between invoices.'; end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  select * into r from public.crm_rate_card where code = new.code;
  if (new.rate < coalesce(r.min_rate, 95) or new.rate > coalesce(r.max_rate, 150)) and nullif(btrim(new.rate_note), '') is null then
    raise exception 'The rate % % is outside the rate card range of % to %. Give a reason for it.',
      private.crm_money(new.rate), case coalesce(r.unit, 'hour') when 'hour' then 'an hour' when 'seat' then 'a seat' else 'a seat per month' end, private.crm_money(coalesce(r.min_rate, 95)), private.crm_money(coalesce(r.max_rate, 150));
  end if;
  return new;
end $$;

-- the "hours" total counts hourly lines only
create or replace function private.crm_proposal_totals(p uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s numeric; h numeric; was text := coalesce(current_setting('crm.action', true), '');
begin
  select coalesce(sum(amount), 0), coalesce(sum(hours) filter (where unit = 'hour'), 0) into s, h from public.crm_proposal_lines where proposal_id = p;
  perform set_config('crm.action', 'on', true);
  update public.crm_proposals set subtotal = s, hours = h, discount = round(s * discount_pct / 100, 2),
    total = s - round(s * discount_pct / 100, 2) where id = p;
  perform set_config('crm.action', was, true);
end $$;
create or replace function private.crm_invoice_totals(p uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s numeric; h numeric; pd numeric; was text := coalesce(current_setting('crm.action', true), '');
begin
  select coalesce(sum(amount), 0), coalesce(sum(hours) filter (where unit = 'hour'), 0) into s, h from public.crm_invoice_lines where invoice_id = p;
  select coalesce(sum(amount), 0) into pd from public.crm_payments where invoice_id = p and reversed_at is null;
  perform set_config('crm.action', 'on', true);
  update public.crm_invoices i set subtotal = s, hours = h, paid = pd,
    total = s - i.discount + i.reimbursables + i.tax,
    balance = case when i.status = 'Void' then 0 else s - i.discount + i.reimbursables + i.tax - pd end,
    status = case when i.status in ('Draft','Void') then i.status
                  when pd <= 0 then 'Issued'
                  when pd >= s - i.discount + i.reimbursables + i.tax then 'Paid'
                  else 'Partially paid' end
  where id = p;
  perform set_config('crm.action', was, true);
end $$;

-- invoicing a share of a proposal: hourly lines are scaled to the share; seat lines are billed in full, or left off
drop function public.crm_invoice_from_proposal(uuid, numeric, text);
create function public.crm_invoice_from_proposal(p_proposal uuid, p_share numeric default 100, p_label text default null, p_seats boolean default true) returns uuid
language plpgsql security definer set search_path = '' as $$
declare pr public.crm_proposals; inv uuid; ln record; n int := 0;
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
    continue when ln.unit <> 'hour' and not p_seats;
    insert into public.crm_invoice_lines (invoice_id, sort, code, description, phase, hours, rate, rate_note, unit, term_start, term_end)
    values (inv, ln.sort, ln.code, ln.description || case when p_share < 100 and ln.unit = 'hour' then ' (' || p_share::text || ' percent' || coalesce(', ' || p_label, '') || ')' else '' end,
      ln.phase, case when ln.unit = 'hour' then round(ln.hours * p_share / 100, 2) else ln.hours end, ln.rate, ln.rate_note, ln.unit, ln.term_start, ln.term_end);
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'There are no lines to invoice with those choices.'; end if;
  return inv;
end $$;
revoke execute on function public.crm_invoice_from_proposal(uuid, numeric, text, boolean) from public, anon;
grant execute on function public.crm_invoice_from_proposal(uuid, numeric, text, boolean) to authenticated;

-- deliverables can record the seats they provision
alter table public.crm_deliverables add column provisioning jsonb not null default '{}'::jsonb
  check (jsonb_typeof(provisioning) = 'object' and length(provisioning::text) < 20000);
grant insert (provisioning), update (provisioning) on public.crm_deliverables to authenticated;
