-- A seat is always one provisioned seat in an LMS (Griffin Academy or an LMS we host or administer for the client).
-- Digital adoption platform users and workshop participants are not seats, so they leave the seat list.
update public.crm_rate_card set active = false where code in ('SEAT-DAP', 'SEAT-WS');
update public.crm_rate_card set service = 'Griffin Academy LMS seat (one course)',
  typical_hours = 'Provisioned in Griffin Academy. 10 percent off at 25 seats, 20 percent off at 100' where code = 'SEAT-ACAD';
update public.crm_rate_card set service = 'LMS seat, per month (client LMS we host or administer)',
  typical_hours = '$4 to $10 per provisioned seat per month' where code = 'SEAT-LMS';
