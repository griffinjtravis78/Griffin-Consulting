-- Sample engagement: creates Example Co (sample engagement), a test company with every amount at $0, and takes it through
-- proposal, contract e-signature, kickoff, Gate 0, a change order, an invoice, a client review and an access request.
-- Run once after 009. Test companies are left out of financial reports.

do $e2e$
declare tr uuid := 'b0504e1a-e978-40fe-bc5a-f53d6b777533'; cl uuid := 'ff24bf82-8a29-4955-9c4c-ac9a24ae2909'; em text := 'griffinjtravis78+client@gmail.com';
  co uuid; k uuid; p uuid; pn text; ag uuid; co_ag uuid; e uuid; g0 uuid; inv uuid; it uuid; rv uuid; rq jsonb; t1 uuid; t2 uuid; x jsonb; res text;
  terms text := $T$SERVICES AGREEMENT NUMBER
Services agreement: Sample engagement: front desk training and change support

Between Griffin Consulting (604 Nelson Drive, Jefferson City, MO 65101) and Example Co (sample engagement) (100 Main St, Joplin, MO, 64801).

The parties agree as follows.

1. Relationship
Griffin Consulting is an independent contractor. Nothing in this agreement makes either party the employee, partner or agent of the other. Griffin Consulting provides its own equipment and sets its own working hours, consistent with the agreed schedule.

2. Scope and changes
The services, deliverables, schedule and fees are those in the accepted proposal attached as Exhibit A. Work outside that scope, or a change to the schedule or fees, starts only after both parties sign a written change order.

3. Client responsibilities
The client names a sponsor and gate approvers, provides timely access to people, information and systems, and reviews deliverables within the review window in the proposal. Delays in client reviews or access may move the schedule.

4. Reviews and acceptance
Each deliverable is reviewed within the review window in the proposal. A deliverable is accepted when the client approves it, or when the review window passes without a written request for changes. The number of review cycles included is in the proposal.

5. Fees, invoices and payment
The client pays the fees in the proposal according to its payment schedule and payment terms. Reimbursable travel is billed at cost as stated in the proposal. Invoices not paid when due may pause work after written notice.

6. Confidentiality
Each party keeps the other's non-public information confidential, uses it only for this engagement, and returns or destroys it on request at the end of the engagement, except where law requires keeping it. This does not cover information that is public, already known, or independently developed.

7. Records and data
Griffin Consulting never asks for, and the client should not send, government identification numbers, full account numbers or card numbers in project documents. Each party protects personal information it receives with reasonable safeguards and follows the privacy laws that apply to it.

8. Intellectual property
When paid in full, the client owns the final deliverables made specifically for it. Griffin Consulting keeps ownership of its pre-existing methods, templates, tools and know-how, and grants the client a perpetual, non-exclusive license to use them as part of the deliverables for its internal purposes.

9. Accessibility
Training materials are built to the accessibility standard agreed in the training standards (K4), such as WCAG 2.1 AA or Section 508, unless the client approves an exception in writing.

10. Warranties and disclaimer
Griffin Consulting will perform the services in a professional and workmanlike manner. Training and change management influence results but cannot guarantee them; business results depend on many factors outside Griffin Consulting's control. Except as stated here, no other warranties, express or implied, apply.

11. Limitation of liability
Neither party is liable for indirect, incidental, special or consequential damages. Each party's total liability under this agreement is limited to the fees paid or payable under it, except for breach of confidentiality, indemnification, or amounts owed for services.

12. Indemnification
Each party defends and holds the other harmless from third-party claims caused by its own negligence, willful misconduct or breach of this agreement.

13. Insurance
Griffin Consulting carries the insurance the client reasonably requires and provides certificates on request.

14. Term and termination
This agreement runs until the services are complete. Either party may end it with 15 days' written notice. The client pays for services performed and approved expenses incurred through the end date.

15. Disputes and governing law
The parties first try to resolve any dispute through good-faith discussion between their sponsors. Missouri law governs this agreement.

16. Electronic signatures
The parties agree to sign this agreement and its change orders electronically. An electronic signature has the same effect as a handwritten one. Each signer's name, email, date, time and internet address are recorded.

17. Entire agreement
This agreement, the accepted proposal (Exhibit A) and any signed change orders are the whole agreement and replace earlier discussions. If they conflict, a signed change order controls, then this agreement, then the proposal.

EXHIBIT A: ACCEPTED PROPOSAL
GC-P-2026-XXX revision 0: Sample engagement: front desk training and change support. Accepted by Sample Sponsor, Executive Sponsor.
Summary: Train 20 front desk staff on the new check-in process and support the change so the new steps stick.
Services: Training needs analysis (sample, no charge) (10 hours); Change management (sample, no charge) (8 hours); Instructor-led course development (sample, no charge) (12 hours).
Total: $0.00. Payment schedule: 30 / 40 / 30. Payment terms: Net 30. Travel: Not applicable (virtual).
Planned dates: 2027-01-11 to 2027-06-30. Client review window: 5 business days. Review cycles included: 2.
Out of scope: LMS administration and eLearning development.
Assumptions: This is a sample engagement used for training. All fees are $0.$T$;
  procedure_as text;
begin
  -- ---- Griffin side: the client, contact and portal access
  perform set_config('request.jwt.claims', json_build_object('sub', tr, 'role', 'authenticated')::text, true);
  insert into public.crm_companies (name, street, city, state, zip, phone, status, source, is_test, owner)
  values ('Example Co (sample engagement)', '100 Main St', 'Joplin', 'MO', '64801', '417-555-0199', 'Qualified', 'Referral', true, tr) returning id into co;
  insert into public.crm_contacts (first_name, last_name, position, company_email, office_phone, teams, status, source, owner)
  values ('Sample', 'Sponsor', 'Executive Sponsor', em, '417-555-0198', em, 'Qualified', 'Referral', tr) returning id into k;
  insert into public.crm_affiliations (company_id, contact_id, title) values (co, k, 'Executive Sponsor');
  perform public.crm_portal_grant(co, em, k);
  -- ---- proposal at $0, approved with an emergency override (sample only), sent, signed by the client in the portal
  insert into public.crm_proposals (company_id, contact_id, title, engagement_type, delivery_mode, audience, learners, start_date, end_date, summary, needs, out_of_scope, assumptions,
    payment_schedule, payment_terms, travel, review_days, review_cycles, phases)
  values (co, k, 'Sample engagement: front desk training and change support', 'Training rollout and change management', 'Virtual, live', 'Frontline staff', 20, '2027-01-11', '2027-06-30',
    'Train 20 front desk staff on the new check-in process and support the change so the new steps stick.', 'A sample engagement that shows every step of the Griffin Consulting process. All fees are $0.',
    'LMS administration and eLearning development.', 'This is a sample engagement used for training. All fees are $0.', '30 / 40 / 30', 'Net 30', 'Not applicable (virtual)', 5, 2, '{Analysis,Design,Development,Implementation,Evaluation}')
  returning id, number into p, pn;
  insert into public.crm_proposal_lines (proposal_id, sort, code, description, hours, rate, rate_note) values
    (p, 1, 'TNA-S', 'Training needs analysis (sample, no charge)', 10, 0, 'Sample engagement, no charge'),
    (p, 2, 'OCM', 'Change management (sample, no charge)', 8, 0, 'Sample engagement, no charge'),
    (p, 3, 'ILT', 'Instructor-led course development (sample, no charge)', 12, 0, 'Sample engagement, no charge');
  perform public.crm_doc_action('proposal', p, 'submit');
  perform public.crm_doc_action('proposal', p, 'approve', 'Sample engagement for training; shows the emergency override. No second partner needed.', '{"override":true}');
  perform public.crm_doc_action('proposal', p, 'send');
  perform set_config('request.jwt.claims', json_build_object('sub', cl, 'role', 'authenticated')::text, true);
  perform public.portal_sign_proposal(p, 'Sample Sponsor', 'Executive Sponsor', true, 'PO-SAMPLE-001');
  if exists (select 1 from public.crm_engagements where proposal_id = p) then raise exception 'engagement opened before the contract was signed'; end if;
  -- ---- services agreement drafted on acceptance: approve (override), send, both signers sign by link
  select id into ag from public.crm_agreements where proposal_id = p and kind = 'contract';
  if ag is null then raise exception 'no contract drafted'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', tr, 'role', 'authenticated')::text, true);
  perform public.crm_agreement_action(ag, 'submit');
  perform public.crm_agreement_action(ag, 'approve', 'Sample engagement for training; shows the emergency override.', '{"override":true}');
  perform public.crm_agreement_action(ag, 'send', null, jsonb_build_object('terms', replace(replace(terms, 'NUMBER', (select number from public.crm_agreements where id = ag)), 'GC-P-2026-XXX', pn)));
  perform set_config('crm.action', 'on', true);
  update public.crm_agreement_signers set notified_at = now() where agreement_id = ag;   -- sample: no emails
  perform set_config('crm.action', '', true);
  perform set_config('request.jwt.claims', '', true);
  for t1 in select token from public.crm_agreement_signers where agreement_id = ag order by seq loop
    perform public.esign_sign(t1, (select name from public.crm_agreement_signers where token = t1), (select title from public.crm_agreement_signers where token = t1), true);
  end loop;
  select id into e from public.crm_engagements where proposal_id = p;
  if e is null then raise exception 'engagement did not open after signing'; end if;
  -- ---- kickoff: size the plan, fill the forms, log time, finish the steps, name the approver, send Gate 0
  perform set_config('request.jwt.claims', json_build_object('sub', tr, 'role', 'authenticated')::text, true);
  perform public.crm_eng_size_plan(e, (select array_agg(id) from public.crm_eng_steps where engagement_id = e and kind = 'step' and title ~* '(eLearning|SCORM|LMS)'), 'Not in the sample proposal''s scope', true);
  insert into public.crm_eng_forms (engagement_id, code, phase, data, client_visible) values
   (e, 'K1', 0, jsonb_build_object('f', jsonb_build_object('meeting_schedule', 'Steering committee monthly; working session every Tuesday at 10', 'escalation_path', 'Working session, then client project lead, then executive sponsor',
      'change_request_process_and_approval_threshold', 'Any change to scope, hours, fees or schedule goes through a signed change order'),
      't', jsonb_build_object('roles', jsonb_build_array(
        jsonb_build_object('role', 'Executive sponsor', 'name', 'Sample Sponsor', 'organization', 'Example Co', 'email', em, 'phone', '417-555-0198', 'responsibilities', 'Approves gates; removes barriers', 'time_commitment', '1 hour a week'),
        jsonb_build_object('role', 'Griffin Consulting lead', 'name', 'Travis J Griffin', 'organization', 'Griffin Consulting', 'email', 'griffinjtravis78@gmail.com', 'phone', '417-438-4173', 'responsibilities', 'Leads delivery', 'time_commitment', 'As planned')),
        'raci', jsonb_build_array(jsonb_build_object('deliverable_or_gate', 'Gate 0: governance charter', 'sponsor', 'A', 'griffin_lead', 'R')))), true),
   (e, 'K3', 0, jsonb_build_object('f', jsonb_build_object('voice_and_tone', 'Warm, plain and direct', 'reading_level_target', 'Grade 8', 'approved_senders', 'Executive sponsor; front desk managers'),
      't', jsonb_build_object('approval_and_lead_times', jsonb_build_array(jsonb_build_object('communication_type', 'Announcement email', 'drafted_by', 'Griffin Consulting', 'approved_by', 'Sample Sponsor', 'lead_time_business_days', '3')))), true),
   (e, 'K4', 0, jsonb_build_object('f', jsonb_build_object('style_guide_location', 'Example Co brand guide', 'accessibility_standard', 'WCAG 2.1 AA', 'lms', 'Griffin Academy', 'assessment_pass_mark', '80', 'review_rounds_included', '2')), true);
  insert into public.crm_eng_time (step_id, worked_on, hours, note)
  select id, private.crm_today(), h, 'Sample time entry' from (values ('K-02', 2.0), ('K-03', 3.0)) v(c, h) join public.crm_eng_steps s on s.engagement_id = e and s.code = v.c;
  update public.crm_eng_steps set status = 'Done' where engagement_id = e and phase = 0 and kind = 'step' and status not in ('Done','Not applicable');
  select id into g0 from public.crm_eng_steps where engagement_id = e and code = 'G-0';
  perform public.crm_gate_approvers(g0, em, null);
  perform public.crm_gate_submit(g0, 'The governance charter and the communication and training standards are ready for your approval.');
  perform set_config('request.jwt.claims', json_build_object('sub', cl, 'role', 'authenticated')::text, true);
  perform public.portal_gate_decide(g0, 'approve', 'Sample Sponsor', 'Approved for the sample engagement.');
  -- ---- a change order at $0: 4 more hours, a week later
  perform set_config('request.jwt.claims', json_build_object('sub', tr, 'role', 'authenticated')::text, true);
  insert into public.crm_agreements (kind, engagement_id, company_id, contact_id, proposal_id, title, description, reason, requested_by, scope_impact, hours, amount, schedule_days)
  values ('change', e, co, k, p, 'Add a refresher session (sample)', 'One 2-hour virtual refresher session for staff who missed training, plus preparation.', 'The sponsor asked for it after the readiness check.',
    'Sample Sponsor', 'Adds one session; no other change to scope.', 4, 0, 7) returning id into co_ag;
  insert into public.crm_agreement_signers (agreement_id, seq, side, name, email, title) values (co_ag, 1, 'client', 'Sample Sponsor', em, 'Executive Sponsor'), (co_ag, 2, 'griffin', 'Travis J Griffin', 'griffinjtravis78@gmail.com', 'Founding Principal');
  perform public.crm_agreement_action(co_ag, 'submit');
  perform public.crm_agreement_action(co_ag, 'approve', 'Sample engagement for training; shows the emergency override.', '{"override":true}');
  perform public.crm_agreement_action(co_ag, 'send', null, jsonb_build_object('terms',
    'CHANGE ORDER ' || (select number from public.crm_agreements where id = co_ag) || E'\nAdd a refresher session (sample)\n\nBetween Griffin Consulting (604 Nelson Drive, Jefferson City, MO 65101) and Example Co (sample engagement) (100 Main St, Joplin, MO, 64801).\n\nThis change order amends the services agreement and proposal ' || pn || ' for engagement ' || (select number from public.crm_engagements where id = e) || E', Sample engagement: front desk training and change support.\n\n1. The change\nOne 2-hour virtual refresher session for staff who missed training, plus preparation.\n\n2. Why\nThe sponsor asked for it after the readiness check.\nRequested by: Sample Sponsor\n\n3. Effect on scope\nAdds one session; no other change to scope.\n\n4. Effect on hours, fees and schedule\nHours: +4 hours.\nFees: $0.00.\nSchedule: later by 7 days for work not yet finished.\n\n5. Everything else\nAll other terms of the services agreement and proposal stay the same. Work on this change starts only after everyone below signs.'));
  perform set_config('crm.action', 'on', true);
  update public.crm_agreement_signers set notified_at = now() where agreement_id = co_ag;
  perform set_config('crm.action', '', true);
  perform set_config('request.jwt.claims', '', true);
  for t2 in select token from public.crm_agreement_signers where agreement_id = co_ag order by seq loop
    perform public.esign_sign(t2, (select name from public.crm_agreement_signers where token = t2), (select title from public.crm_agreement_signers where token = t2), true);
  end loop;
  -- ---- first invoice (30 percent of $0), issued: a $0 invoice is paid as soon as it is issued
  perform set_config('request.jwt.claims', json_build_object('sub', tr, 'role', 'authenticated')::text, true);
  inv := public.crm_invoice_from_proposal(p, 30, 'Kickoff / deposit', true);
  perform public.crm_doc_action('invoice', inv, 'issue');
  perform public.crm_invoice_mark(inv, 'sent');
  -- ---- a training material reviewed by the client
  insert into public.crm_eng_items (step_id, engagement_id, kind, title, status, client_visible, details)
  select id, e, 'material', 'Job aid: new check-in steps (sample)', 'Drafting', true, '{"material_type":"Job aid","format_or_tool":"Word","draft":"1. Greet the member. 2. Scan the card. 3. Offer the upgrade."}'
    from public.crm_eng_steps where engagement_id = e and code = 'A-06' returning id into it;
  perform public.crm_item_send_review(it, em, 'Please check that the steps match what your front desk does today.');
  update public.crm_item_reviews set notified_at = now() where item_id = it;
  perform set_config('request.jwt.claims', json_build_object('sub', cl, 'role', 'authenticated')::text, true);
  select (r ->> 'id')::uuid into rv from jsonb_array_elements(public.portal_reviews(co)) r where r -> 'item' ->> 'id' = it::text;
  perform public.portal_review_decide(rv, 'approve', 'Matches our process. Approved.', null, 'Sample Sponsor');
  -- ---- an access request from the client, approved with one click
  rq := public.portal_request_access(co, 'lms_add', '{"first_name":"Lee","last_name":"Learner","email":"lee.learner@example.com","title":"Front desk associate","phone":"417-555-0197","access_until":"2027-12-31"}', null, 'Sample learner for the refresher course');
  perform set_config('request.jwt.claims', json_build_object('sub', tr, 'role', 'authenticated')::text, true);
  perform public.crm_access_request_decide((rq ->> 'id')::uuid, true, 'Sample request: approved to show the process.');
  delete from public.crm_outbox where company_id = co and status = 'queued';   -- sample: nothing is emailed
  -- ---- checks
  select concat_ws(' | ',
    'contract ' || (select status from public.crm_agreements where id = ag),
    'engagement phase ' || (select phase from public.crm_engagements where id = e),
    'gate0 ' || (select gate_state from public.crm_eng_steps where id = g0),
    'budget ' || (select budget_hours from public.crm_engagements where id = e),
    'CO ' || (select status from public.crm_agreements where id = co_ag),
    'invoice ' || (select status || ' ' || total from public.crm_invoices where id = inv),
    'material ' || (select status from public.crm_eng_items where id = it),
    'access ' || (select status from public.crm_access_requests where id = (rq ->> 'id')::uuid)) into res;
  if res not like 'contract Signed | engagement phase 1 | gate0 Approved | budget 34.00 | CO Signed | invoice Paid 0.00 | material Approved | access Approved%' then raise exception 'E2E check failed: %', res; end if;
  raise notice 'E2E OK: %', res;
end $e2e$;
select c.name, (select number from public.crm_proposals where company_id = c.id) proposal, (select string_agg(number || ' ' || status, ', ') from public.crm_agreements where company_id = c.id) agreements,
  (select number || ' phase ' || phase || ' budget ' || budget_hours from public.crm_engagements where company_id = c.id) engagement,
  (select string_agg(coalesce(number,'draft') || ' ' || status || ' $' || total, ', ') from public.crm_invoices where company_id = c.id) invoices,
  (select count(*) from public.crm_overrides where company_id = c.id) overrides
from public.crm_companies c where c.name = 'Example Co (sample engagement)';
