// Printable Griffin Consulting documents, shared by the Workspace and the client portal.
// Each builder takes plain records and returns the HTML of one letter-size document.
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const money = (n) => Number(n || 0).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
export const day = (s) => { if (!s) return ''; const [y, m, d] = String(s).slice(0, 10).split('-'); return new Date(y, m - 1, d).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }); };
export const when = (t) => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
export const pver = (p) => `${p.number} v${(p.revision || 0) + 1}.0`;
// a line's quantity, rate and seat term, in words
const n2 = (n) => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
export const qtyText = (l) => (l.unit === 'seat' ? `${n2(l.hours)} seats` : l.unit === 'seat_month' ? `${n2(l.hours)} seats x ${l.months || 1} mo` : `${n2(l.hours)} hrs`);
export const rateText = (l) => `${money(l.rate)}${l.unit === 'seat' ? '/seat' : l.unit === 'seat_month' ? '/seat/mo' : '/hr'}`;
export const termText = (l) => (l.unit && l.unit !== 'hour' && l.term_start ? `Seats active ${day(l.term_start)} to ${day(l.term_end)}` : '');
export const PROV_TYPES = ['Seat provisioning (licenses)', 'LMS configuration', 'DAP walkthroughs', 'eLearning module (SCORM)'];
const LOGO = new URL('./assets/emblem.jpg', import.meta.url).href;
export const DESIGN_TYPE = 'Learning blueprint / design document';
export const GC = { name: 'Griffin Consulting', motto: 'Strategy | Performance | People', dba: 'Griffin Consulting is a business of Griffin Property and Holdings LLC', street: '604 Nelson Drive', city: 'Jefferson City, MO 65101', phone: '417-438-4173', web: 'griffinconsult.solutions', ids: 'UEI DCJ4YLLVDPZ4 | CAGE 18L39 | Native American-owned and veteran-owned' };
export const CHECKS = [['proofread', 'Proofread for spelling, grammar and consistency'], ['brand', 'Griffin Consulting and client branding applied'], ['links', 'Links, navigation and references work'],
  ['alt_text', 'Images have alternative text'], ['captions', 'Video and audio have captions or transcripts'], ['contrast', 'Color contrast meets WCAG 2.1 AA'],
  ['headings', 'Headings, lists and tables are properly structured'], ['keyboard', 'Works by keyboard and screen reader (Section 508)'], ['plain_language', 'Plain language at the audience\'s reading level'],
  ['sme_review', 'Subject matter expert review completed'], ['tested', 'Tested where it will be used (LMS, browser or device)']];

function letterhead(kind, number, sub) {
  return `<header class="lh"><div><img src="${LOGO}" alt=""><div><b>${GC.name}</b><span>${GC.motto}</span></div></div><div class="r"><h1>${kind}</h1><p>${esc(number)}</p>${sub || ''}</div></header>
    <p class="from">${GC.street}, ${GC.city} | ${GC.phone} | ${GC.web}<br>${GC.ids}</p>`;
}
const addr = (s) => `<b>${esc(s.company || '')}</b><br>${s.contact ? `Attention: ${esc(s.contact)}${s.title ? `, ${esc(s.title)}` : ''}<br>` : ''}${esc(s.street || '')}<br>${esc([[s.city, s.state].filter(Boolean).join(', '), s.zip].filter(Boolean).join(' '))}${s.contact_email ? `<br>${esc(s.contact_email)}` : ''}`;
const para = (t) => esc(t || '').split(/\n+/).filter(Boolean).map((x) => `<p>${x}</p>`).join('');

function printDesign(d) {
  const z = d.design || {}, v = (x) => esc(x || '–');
  const mins = (z.modules || []).reduce((a, m) => a + (m.minutes || 0), 0);
  return `<h2>Design document${z.course ? `: ${esc(z.course)}` : ''}${z.code ? ` (${esc(z.code)})` : ''}</h2>
    <h3>1. Business need and goals</h3><table class="kv"><tr><th>Business goal</th><td>${v(z.goal)}</td></tr><tr><th>Performance gap</th><td>${v(z.gap)}</td></tr><tr><th>Success measures</th><td>${v(z.metrics)}</td></tr></table>
    <h3>2. Audience</h3><table class="kv"><tr><th>Primary audience</th><td>${v(z.audience)}</td><th>Prerequisites</th><td>${v(z.prereq)}</td></tr><tr><th>Reading level</th><td>${v(z.reading)}</td><th>Tone</th><td>${v(z.tone)}</td></tr><tr><th>Learner notes</th><td colspan="3">${v(z.learner_notes)}</td></tr></table>
    <h3>3. Learning objectives</h3><table class="lines"><thead><tr><th>#</th><th>Objective</th><th>Level</th><th>Measured by</th></tr></thead><tbody>${(z.objectives || []).map((o, n) => `<tr><td>${n + 1}</td><td>${v(o.text)}</td><td>${v((o.verb || '').split(':')[0])}</td><td>${v(o.measure)}</td></tr>`).join('')}</tbody></table>
    <h3>4. Delivery</h3><table class="kv"><tr><th>Modality</th><td>${v(z.modality)}</td><th>Seat time</th><td>${z.seat_time ? `${z.seat_time} minutes` : '–'}</td></tr><tr><th>Authoring tool</th><td>${v(z.tool)}</td><th>Tracking</th><td>${v(z.standard)}</td></tr>
      <tr><th>Hosted in</th><td>${v(z.lms)}</td><th>Devices</th><td>${v(z.devices)}</td></tr><tr><th>Narration</th><td>${v(z.narration)}</td><th>Languages</th><td>${v(z.languages)}</td></tr></table>
    <h3>5. Course outline</h3><table class="lines"><thead><tr><th>#</th><th>Module</th><th>Objectives</th><th>Main activity</th><th class="num">Minutes</th><th>Assessment</th></tr></thead><tbody>${(z.modules || []).map((m, n) => `<tr><td>${n + 1}</td><td>${v(m.title)}</td><td>${v(m.objs)}</td><td>${v(m.activity)}</td><td class="num">${m.minutes ?? ''}</td><td>${v(m.assess)}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td colspan="4">Total</td><td class="num">${mins}</td><td></td></tr></tfoot></table>
    <h3>6. Instructional and assessment strategy</h3>${para(z.strategy)}<table class="kv"><tr><th>Passing score</th><td>${v(z.passing)}</td><th>Attempts</th><td>${v(z.attempts)}</td></tr><tr><th>Assessment</th><td colspan="3">${v(z.assessment)}</td></tr></table>
    <h3>7. Evaluation plan</h3><p>Levels measured: ${esc((z.kirk || []).join(', ') || '–')}</p>${para(z.evaluation)}
    <h3>8. Accessibility, review and risks</h3><table class="kv"><tr><th>Accessibility</th><td>${v(z.access)}</td></tr><tr><th>Subject matter experts</th><td>${v(z.sme)}</td></tr><tr><th>Client approver</th><td>${v(z.approver)}</td></tr><tr><th>Review schedule</th><td>${v(z.review_plan)}</td></tr><tr><th>Risks</th><td>${v(z.risks)}</td></tr></table>`;
}

function provisioningHtml(v) {
  const x = (k) => esc(v[k] || '–');
  return `<h3>Seats provisioned</h3><table class="kv"><tr><th>Platform</th><td>${x('platform')}</td><th>Course or product</th><td>${x('product')}</td></tr>
    <tr><th>Seats</th><td>${v.seats ? esc(String(v.seats)) : '–'} (${x('basis')})</td><th>Term</th><td>${v.term_start ? `${esc(day(v.term_start))} to ${esc(day(v.term_end))}` : '–'}</td></tr>
    <tr><th>Enrollment</th><td>${x('enrollment')}</td><th>Client administrator</th><td>${x('admin')}</td></tr>${v.notes ? `<tr><th>Notes</th><td colspan="3">${x('notes')}</td></tr>` : ''}</table>`;
}

export function proposalHtml(p, lines, s) {
  let html = '';
    const draft = !['Sent', 'Accepted', 'Declined', 'Expired'].includes(p.status);
    html = `${draft ? '<p class="wm">DRAFT, NOT YET SENT</p>' : ''}${letterhead('Proposal', pver(p), `<p>${esc(day((p.sent_at || p.updated_at).slice(0, 10)))}</p>${p.valid_until ? `<p>Valid until ${esc(day(p.valid_until))}</p>` : `<p>Valid ${p.valid_days} days</p>`}`)}
      <section class="to">${addr(s)}</section><h2>${esc(p.title)}</h2>
      <table class="kv"><tr><th>Engagement</th><td>${esc(p.engagement_type || '–')}</td><th>Delivery</th><td>${esc(p.delivery_mode || '–')}</td></tr><tr><th>Audience</th><td>${esc(p.audience || '–')}${p.learners ? `, about ${p.learners} learners` : ''}</td><th>Timeline</th><td>${p.start_date ? esc(day(p.start_date)) : 'TBD'} to ${p.end_date ? esc(day(p.end_date)) : 'TBD'}</td></tr><tr><th>Phases</th><td colspan="3">${esc((p.phases || []).join(', ') || '–')}</td></tr></table>
      <h3>Executive summary</h3>${para(p.summary)}<h3>Understanding of your needs</h3>${para(p.needs)}
      <h3>Investment</h3><table class="lines"><thead><tr><th>Service</th><th>Billed at</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Amount</th></tr></thead><tbody>
      ${lines.map((l) => `<tr><td>${esc(l.description)}<br><span class="mute">${esc([l.phase, termText(l)].filter(Boolean).join('. '))}</span></td><td>${esc(l.milestone || '')}</td><td class="num">${qtyText(l)}</td><td class="num">${rateText(l)}</td><td class="num">${money(l.amount)}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td colspan="2">Total hours</td><td class="num">${Number(p.hours).toLocaleString()}</td><td>Subtotal</td><td class="num">${money(p.subtotal)}</td></tr>${Number(p.discount) ? `<tr><td colspan="4">Discount (${Number(p.discount_pct)} percent): ${esc(p.discount_reason)}</td><td class="num">-${money(p.discount)}</td></tr>` : ''}<tr class="grand"><td colspan="4">Total investment</td><td class="num">${money(p.total)}</td></tr></tfoot></table>
      <h3>Payment and review terms</h3><p>Payment schedule ${esc(p.payment_schedule)}, invoiced at each milestone, ${esc(p.payment_terms)}. Travel: ${esc(p.travel)}. Clients review each deliverable within ${p.review_days} business days; courses include ${p.review_cycles} review cycles and other deliverables one revision round. Changes in scope are handled by a written change order.</p>
      ${p.out_of_scope ? `<h3>Out of scope</h3>${para(p.out_of_scope)}` : ''}${p.assumptions ? `<h3>Assumptions and terms</h3>${para(p.assumptions)}` : ''}
      <h3>Acceptance</h3>${p.signed_name ? `<p class="signed">Accepted electronically in the Griffin Consulting client portal by <b>${esc(p.signed_name)}</b>, ${esc(p.signed_title || '')}, on ${esc(when(p.signed_at))}.${p.client_po ? ` Purchase order ${esc(p.client_po)}.` : ''}</p>` : ''}<table class="sign"><tr><td>For ${esc(s.company || 'the client')}<br><br>Signature ______________________<br>Name and title ___________________<br>Date ___________</td><td>For Griffin Consulting<br><br>Signature ______________________<br>Name and title ___________________<br>Date ___________</td></tr></table>`;
  return html;
}

export function invoiceHtml(i, lines, s, proposalLabel) {
  let html = '';
    html = `${i.status === 'Draft' ? '<p class="wm">DRAFT, NOT YET ISSUED</p>' : i.status === 'Void' ? '<p class="wm">VOID</p>' : ''}${letterhead('Invoice', i.number || 'Draft', `<p>Date ${esc(day(i.invoice_date))}</p><p>Terms ${esc(i.terms)}</p>${i.due_date ? `<p><b>Due ${esc(day(i.due_date))}</b></p>` : ''}`)}
      <section class="to">${addr(s)}</section>
      <table class="kv"><tr><th>Project</th><td>${esc(i.project || '–')}</td><th>Proposal</th><td>${esc(proposalLabel || '–')}</td></tr><tr><th>PO number</th><td>${esc(i.po_number || '–')}</td><th>Service period</th><td>${i.period_start ? `${esc(day(i.period_start))} to ${esc(day(i.period_end || i.period_start))}` : '–'}</td></tr></table>
      <table class="lines"><thead><tr><th>Date</th><th>Description</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Amount</th></tr></thead><tbody>
      ${lines.map((l) => `<tr><td>${l.work_date ? esc(day(l.work_date)) : ''}</td><td>${esc(l.description)}${termText(l) ? `<br><span class="mute">${esc(termText(l))}</span>` : ''}</td><td class="num">${qtyText(l)}</td><td class="num">${rateText(l)}</td><td class="num">${money(l.amount)}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td colspan="2">Total hours</td><td class="num">${Number(i.hours).toLocaleString()}</td><td>Subtotal</td><td class="num">${money(i.subtotal)}</td></tr>
      ${Number(i.discount) ? `<tr><td colspan="4">Discount: ${esc(i.discount_reason)}</td><td class="num">-${money(i.discount)}</td></tr>` : ''}${Number(i.reimbursables) ? `<tr><td colspan="4">Reimbursable expenses, at cost</td><td class="num">${money(i.reimbursables)}</td></tr>` : ''}${Number(i.tax) ? `<tr><td colspan="4">Sales tax</td><td class="num">${money(i.tax)}</td></tr>` : ''}
      <tr><td colspan="4">Total</td><td class="num">${money(i.total)}</td></tr>${Number(i.paid) ? `<tr><td colspan="4">Payments received</td><td class="num">-${money(i.paid)}</td></tr>` : ''}<tr class="grand"><td colspan="4">Balance due</td><td class="num">${money(i.balance)}</td></tr></tfoot></table>
      ${i.notes ? `<h3>Notes</h3>${para(i.notes)}` : ''}
      <h3>How to pay</h3><p>Checks payable to Griffin Property and Holdings LLC, mailed to ${GC.street}, ${GC.city}. For ACH or card payment, contact us at ${GC.phone} and we will send secure instructions. Please include the invoice number with your payment. Late balances may be charged as stated in the agreement.</p><p class="thanks">Thank you for your business.</p>`;
  return html;
}

export function deliverableHtml(d, s, proposalLabel) {
  let html = '';
    html = `${letterhead('Deliverable', `${d.number} v${d.version}`, `<p>${esc(d.status)}</p>`)}<section class="to">${addr(s)}</section><h2>${esc(d.title)}</h2>
      <table class="kv"><tr><th>Type</th><td>${esc(d.type)}</td><th>Phase</th><td>${esc(d.phase || '–')}</td></tr><tr><th>Proposal</th><td>${esc(proposalLabel || '–')}</td><th>Format</th><td>${esc(d.format || '–')}</td></tr>
      <tr><th>Submitted</th><td>${d.submitted_at ? esc(when(d.submitted_at)) : 'Not yet'}</td><th>Review due</th><td>${d.review_due ? esc(day(d.review_due)) : '–'}</td></tr>${d.location ? `<tr><th>File</th><td colspan="3">${esc(d.location)}</td></tr>` : ''}</table>
      ${d.purpose ? `<h3>Purpose</h3>${para(d.purpose)}` : ''}${d.summary ? `<h3>Summary</h3>${para(d.summary)}` : ''}${d.contents ? `<h3>Contents</h3><ul>${esc(d.contents).split('\n').filter(Boolean).map((x) => `<li>${x}</li>`).join('')}</ul>` : ''}
      ${d.type === DESIGN_TYPE ? printDesign(d) : ''}
      ${PROV_TYPES.includes(d.type) && d.provisioning && Object.keys(d.provisioning).length ? provisioningHtml(d.provisioning) : ''}
      <h3>Acceptance criteria</h3><ul>${esc(d.acceptance_criteria || '').split('\n').filter(Boolean).map((x) => `<li>${x}</li>`).join('')}</ul>
      <h3>Quality and accessibility checks</h3><ul class="cl">${CHECKS.map(([k, l]) => `<li>${d.checklist?.[k] === true ? '&#9745;' : d.checklist?.[k] === 'na' ? 'N/A' : '&#9744;'} ${l}</li>`).join('')}</ul>
      <h3>Review</h3><p>Please review within 5 business days and return consolidated feedback. A deliverable not reviewed within 10 business days of submission is deemed accepted.</p>
      <h3>Client decision</h3><p>${['Accepted', 'Accepted with minor changes', 'Revise and resubmit'].map((x) => `${d.status === x ? '&#9745;' : '&#9744;'} ${x}`).join(' &nbsp; ')}</p>
      <table class="sign"><tr><td>Name and title: ${d.decision_by ? esc(`${d.decision_by}${d.decision_title ? `, ${d.decision_title}` : ''}`) : '______________________'}<br><br>Signature ______________________</td><td>Date: ${d.decision_date ? esc(day(d.decision_date)) : '___________'}<br><br>Comments: ${esc(d.decision_note || '')}</td></tr></table>`;
  return html;
}

export function printSheet(html) {
  let root = document.getElementById('print-root');
  if (!root) { root = document.createElement('div'); root.id = 'print-root'; document.body.append(root); }
  root.innerHTML = `<article class="sheet">${html}<footer>${GC.dba}. Page generated ${esc(when(new Date()))}.</footer></article>`;
  setTimeout(() => window.print(), 50);
}
