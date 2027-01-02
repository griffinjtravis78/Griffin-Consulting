// Contracts and change orders: drafting, partner approval (with emergency override), e-signature and the signed record.
// workspace.js passes in its helpers and state with initAgreements().
let X;
export function initAgreements(ctx) { X = ctx; }
const S = () => X.S;
const ag = (id) => (S().agreements || []).find((a) => a.id === id);
const signersOf = (id) => (S().signers || []).filter((s) => s.agreement_id === id).sort((a, b) => a.seq - b.seq || a.name.localeCompare(b.name));
const money = (n) => Number(n || 0).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const pill = (s) => `<span class="pill${['Signed'].includes(s) ? ' ok' : ['Declined', 'Withdrawn'].includes(s) ? ' bad' : s === 'Out for signature' ? ' wait' : ''}">${X.esc(s)}</span>`;
const KIND = { contract: 'Services agreement', change: 'Change order' };
const filter = { kind: '', status: '' };

export const GOVERNING = 'Missouri';
// The standard terms. Plain language, reviewed by the partners' attorney before first use with a client.
export function standardTerms() {
  return [
    ['Relationship', 'Griffin Consulting is an independent contractor. Nothing in this agreement makes either party the employee, partner or agent of the other. Griffin Consulting provides its own equipment and sets its own working hours, consistent with the agreed schedule.'],
    ['Scope and changes', 'The services, deliverables, schedule and fees are those in the accepted proposal attached as Exhibit A. Work outside that scope, or a change to the schedule or fees, starts only after both parties sign a written change order.'],
    ['Client responsibilities', 'The client names a sponsor and gate approvers, provides timely access to people, information and systems, and reviews deliverables within the review window in the proposal. Delays in client reviews or access may move the schedule.'],
    ['Reviews and acceptance', 'Each deliverable is reviewed within the review window in the proposal. A deliverable is accepted when the client approves it, or when the review window passes without a written request for changes. The number of review cycles included is in the proposal.'],
    ['Fees, invoices and payment', 'The client pays the fees in the proposal according to its payment schedule and payment terms. Reimbursable travel is billed at cost as stated in the proposal. Invoices not paid when due may pause work after written notice.'],
    ['Confidentiality', 'Each party keeps the other\'s non-public information confidential, uses it only for this engagement, and returns or destroys it on request at the end of the engagement, except where law requires keeping it. This does not cover information that is public, already known, or independently developed.'],
    ['Records and data', 'Griffin Consulting never asks for, and the client should not send, government identification numbers, full account numbers or card numbers in project documents. Each party protects personal information it receives with reasonable safeguards and follows the privacy laws that apply to it.'],
    ['Intellectual property', 'When paid in full, the client owns the final deliverables made specifically for it. Griffin Consulting keeps ownership of its pre-existing methods, templates, tools and know-how, and grants the client a perpetual, non-exclusive license to use them as part of the deliverables for its internal purposes.'],
    ['Accessibility', 'Training materials are built to the accessibility standard agreed in the training standards (K4), such as WCAG 2.1 AA or Section 508, unless the client approves an exception in writing.'],
    ['Warranties and disclaimer', 'Griffin Consulting will perform the services in a professional and workmanlike manner. Training and change management influence results but cannot guarantee them; business results depend on many factors outside Griffin Consulting\'s control. Except as stated here, no other warranties, express or implied, apply.'],
    ['Limitation of liability', 'Neither party is liable for indirect, incidental, special or consequential damages. Each party\'s total liability under this agreement is limited to the fees paid or payable under it, except for breach of confidentiality, indemnification, or amounts owed for services.'],
    ['Indemnification', 'Each party defends and holds the other harmless from third-party claims caused by its own negligence, willful misconduct or breach of this agreement.'],
    ['Insurance', 'Griffin Consulting carries the insurance the client reasonably requires and provides certificates on request.'],
    ['Term and termination', 'This agreement runs until the services are complete. Either party may end it with 15 days\' written notice. The client pays for services performed and approved expenses incurred through the end date.'],
    ['Disputes and governing law', `The parties first try to resolve any dispute through good-faith discussion between their sponsors. ${GOVERNING} law governs this agreement.`],
    ['Electronic signatures', 'The parties agree to sign this agreement and its change orders electronically. An electronic signature has the same effect as a handwritten one. Each signer\'s name, email, date, time and internet address are recorded.'],
    ['Entire agreement', 'This agreement, the accepted proposal (Exhibit A) and any signed change orders are the whole agreement and replace earlier discussions. If they conflict, a signed change order controls, then this agreement, then the proposal.'],
  ];
}

// the exact text sent for signature; stored on the agreement and never changed after sending
export function agreementText(a) {
  const c = X.company(a.company_id) || {}, p = a.proposal_id && X.proposal(a.proposal_id), e = a.engagement_id && S().engagements.find((x) => x.id === a.engagement_id);
  const head = [`${KIND[a.kind].toUpperCase()} ${a.number}`, a.title, '', `Between Griffin Consulting (604 Nelson Drive, Jefferson City, MO 65101) and ${c.name || 'the client'}${c.city ? ` (${[c.street, c.city, c.state, c.zip].filter(Boolean).join(', ')})` : ''}.`, ''];
  if (a.kind === 'change') {
    return [...head,
      `This change order amends the services agreement${p ? ` and proposal ${p.number}` : ''}${e ? ` for engagement ${e.number}, ${e.title}` : ''}.`, '',
      '1. The change', a.description || '', '',
      '2. Why', a.reason || '', a.requested_by ? `Requested by: ${a.requested_by}` : '', '',
      '3. Effect on scope', a.scope_impact || 'No other change to scope.', '',
      '4. Effect on hours, fees and schedule',
      `Hours: ${Number(a.hours) >= 0 ? '+' : ''}${Number(a.hours)} hours.`, `Fees: ${money(a.amount)}${Number(a.amount) > 0 ? ', invoiced separately when this change order is signed' : ''}.`,
      `Schedule: ${Number(a.schedule_days) ? `${Number(a.schedule_days) > 0 ? 'later' : 'earlier'} by ${Math.abs(a.schedule_days)} days for work not yet finished` : 'no change'}.`, '',
      '5. Everything else', 'All other terms of the services agreement and proposal stay the same. Work on this change starts only after everyone below signs.'].filter((x) => x !== null).join('\n');
  }
  const lines = p ? S().plines.filter((l) => l.proposal_id === p.id) : [];
  const exhibit = p ? ['EXHIBIT A: ACCEPTED PROPOSAL', `${p.number} revision ${p.revision}: ${p.title}${p.signed_name ? `. Accepted by ${p.signed_name}${p.signed_title ? `, ${p.signed_title}` : ''}` : ''}.`,
    `Summary: ${p.summary || ''}`, `Services: ${lines.map((l) => `${l.description} (${l.unit === 'hour' ? `${Number(l.hours)} hours` : `${Number(l.hours)} seats`})`).join('; ')}.`,
    `Total: ${money(p.total)}${Number(p.discount) ? ` after a ${money(p.discount)} discount` : ''}. Payment schedule: ${p.payment_schedule}. Payment terms: ${p.payment_terms}. Travel: ${p.travel}.`,
    `Planned dates: ${p.start_date || 'to be agreed'} to ${p.end_date || 'to be agreed'}. Client review window: ${p.review_days} business days. Review cycles included: ${p.review_cycles}.`,
    p.out_of_scope ? `Out of scope: ${p.out_of_scope}` : '', p.assumptions ? `Assumptions: ${p.assumptions}` : ''].filter(Boolean) : [];
  return [...head, 'The parties agree as follows.', '',
    ...standardTerms().map(([h, t], n) => `${n + 1}. ${h}\n${t}`).flatMap((x) => [x, '']),
    ...(a.special_terms ? [`${standardTerms().length + 1}. Additional terms`, a.special_terms, ''] : []),
    ...exhibit].join('\n');
}

const esign = (t) => `https://griffinconsult.solutions/portal/sign.html?t=${t}`;

// ---------------------------------------------------------------- list
export function listPage() {
  const all = (S().agreements || []).filter((a) => (!filter.kind || a.kind === filter.kind) && (!filter.status || a.status === filter.status)).sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  const waiting = (S().agreements || []).filter((a) => a.status === 'In review' && (X.partnerCount() < 2 || (a.updated_by || a.created_by) !== X.me().user_id)).length;
  return `<div class="head"><h1>Contracts and change orders</h1></div>
    <div class="stages"><span class="stat"><b>${waiting}</b><span>Waiting for your approval</span></span><span class="stat"><b>${(S().agreements || []).filter((a) => a.status === 'Out for signature').length}</b><span>Out for signature</span></span>
      <span class="stat"><b>${(S().agreements || []).filter((a) => a.status === 'Signed').length}</b><span>Signed</span></span></div>
    <div class="filters" data-agfilter><select name="kind" aria-label="Type">${X.options([['contract', 'Services agreements'], ['change', 'Change orders']], filter.kind, 'Any type')}</select>
      <select name="status" aria-label="Status">${X.options(['Draft', 'In review', 'Approved', 'Out for signature', 'Signed', 'Declined', 'Withdrawn'], filter.status, 'Any status')}</select></div>
    <div class="card table">${all.length ? `<table><thead><tr><th>Number</th><th>Type</th><th>Client</th><th class="hide-s">Title</th><th>Signatures</th><th>Status</th></tr></thead><tbody>${all.map((a) => { const sg = signersOf(a.id);
      return `<tr><td><a href="#agreement-${a.id}"><b>${X.esc(a.number)}</b></a></td><td class="small">${a.source === 'client' ? "Client's contract" : KIND[a.kind]}</td><td>${X.esc(X.coName(a.company_id))}</td><td class="hide-s">${X.esc(a.title)}</td>
        <td class="small">${sg.length ? `${sg.filter((s) => s.status === 'Signed').length} of ${sg.length}` : '–'}</td><td>${pill(a.status)}</td></tr>`; }).join('')}</tbody></table>`
      : '<p class="empty">None yet. A services agreement is drafted when a client accepts a proposal; change orders start from an engagement page.</p>'}</div>`;
}

// ---------------------------------------------------------------- one agreement
export function agreementPage(id) {
  const a = ag(id); if (!a) return '<p class="empty">That agreement was not found.</p>';
  const edit = ['Draft', 'In review'].includes(a.status), dis = edit ? '' : 'disabled', sg = signersOf(id), p = a.proposal_id && X.proposal(a.proposal_id);
  const e = a.engagement_id && S().engagements.find((x) => x.id === a.engagement_id), mineToApprove = a.status === 'In review';
  const author = (a.updated_by || a.created_by) === X.me().user_id && X.partnerCount() > 1;
  const inv = a.invoice_id && S().invoices.find((i) => i.id === a.invoice_id);
  const f = (n, l, v, type = 'text', extra = '') => `<label>${l}<input name="${n}" type="${type}" value="${X.esc(v ?? '')}" ${dis} ${extra}></label>`;
  const ta = (n, l, v, rows = 3) => `<label class="wide">${l}<textarea name="${n}" rows="${rows}" ${dis}>${X.esc(v || '')}</textarea></label>`;
  const btn = [];
  if (a.status === 'Draft') btn.push(['submit', 'Submit for approval', 'gold']);
  if (mineToApprove && !author) btn.push(['approve', 'Approve', 'gold']);
  if (mineToApprove && author) btn.push(['override', 'Emergency override', 'bad']);
  if (['In review', 'Approved'].includes(a.status)) btn.push(['return', 'Return to draft']);
  if (a.status === 'Approved' && a.source === 'ours') btn.push(['send', 'Send for signature', 'gold']);
  if (a.status === 'Approved' && a.source === 'client') btn.push(['record', 'Record as signed', 'gold']);
  if (a.status === 'Out for signature') btn.push(['remind', 'Send reminders']);
  if (!['Signed', 'Withdrawn'].includes(a.status)) btn.push(['withdraw', 'Withdraw', 'bad']);
  return `<div class="head"><div><p class="small mute"><a href="#agreements">Contracts and change orders</a></p><h1>${X.esc(a.number)}: ${X.esc(a.title)}</h1>
      <p class="mute">${a.source === 'client' ? "The client's own contract" : KIND[a.kind]} for <a href="#company-${a.company_id}">${X.esc(X.coName(a.company_id))}</a>${p ? ` · proposal <a href="#proposal-${p.id}">${X.esc(p.number)}</a>` : ''}${e ? ` · engagement <a href="#engagement-${e.id}">${X.esc(e.number)}</a>` : ''}</p></div>
    ${pill(a.status)}<span class="right row"><button class="btn" data-agprint="${id}">Print or save PDF</button></span></div>
    ${a.status === 'Signed' ? `<p class="demo">Signed by everyone ${X.esc(X.when(a.completed_at))}.${a.kind === 'contract' && e ? ' The engagement is open.' : ''}${a.kind === 'change' ? ` Engagement hours and schedule updated${inv ? `; invoice <a href="#invoice-${inv.id}">${X.esc(inv.number || 'draft')}</a> created for ${money(inv.total)}` : ''}.` : ''}</p>` : ''}
    ${a.status === 'Declined' ? `<p class="err">Declined: ${X.esc(a.decline_note || '')}. Withdraw it and draft a new version, or return it to draft.</p>` : ''}
    <form class="stack" data-agform="${id}" novalidate>
      ${a.kind === 'contract' ? `<section class="card stack"><h2>Contract</h2>
        <div class="choice"><label><input type="radio" name="source" value="ours"${a.source === 'ours' ? ' checked' : ''} ${dis}>Our services agreement, signed electronically here</label>
          <label><input type="radio" name="source" value="client"${a.source === 'client' ? ' checked' : ''} ${dis}>The client's own contract (common for government agencies), with our proposal as an exhibit</label></div>
        <div class="two">${f('title', 'Title', a.title, 'text', 'required maxlength="200"')}</div>
        <div data-src="ours"${a.source === 'ours' ? '' : ' hidden'}>${ta('special_terms', 'Additional terms added to the standard terms (optional)', a.special_terms, 3)}
          <details class="card"><summary>Read the standard terms</summary><ol class="small">${standardTerms().map(([h, t]) => `<li><b>${X.esc(h)}.</b> ${X.esc(t)}</li>`).join('')}</ol><p class="small mute">Have your attorney review these before first use. Governing law: ${GOVERNING}.</p></details></div>
        <div data-src="client"${a.source === 'client' ? '' : ' hidden'}><div class="two">${f('contract_no', "Client's contract number", a.contract_no)}${f('nte', 'Not-to-exceed amount ($)', a.nte, 'number', 'min="0" step="0.01"')}
          ${f('start_date', 'Start date', a.start_date, 'date')}${f('end_date', 'End date', a.end_date, 'date')}${ta('clauses', 'Required clauses, insurance or reporting we must follow', a.clauses)}</div>
          <p class="small">${a.file_path ? `Signed contract on file: <button type="button" class="btn sm" data-agfile="${X.esc(a.file_path)}">${X.esc(a.file_name || 'Open')}</button>` : '<span class="mute">No contract file yet.</span>'}</p>
          ${edit ? '<div class="row"><input type="file" data-agupload accept=".pdf,.doc,.docx" aria-label="Choose the signed contract"><button type="button" class="btn sm" data-agattach>Attach the signed contract</button></div>' : ''}</div></section>`
      : `<section class="card stack"><h2>The change</h2><div class="two">${f('title', 'Title', a.title, 'text', 'required maxlength="200"')}${f('requested_by', 'Requested by', a.requested_by)}
        ${ta('description', 'What changes', a.description)}${ta('reason', 'Why', a.reason)}${ta('scope_impact', 'Effect on scope and risk', a.scope_impact)}
        ${f('hours', 'Hours added (use a minus for fewer)', a.hours, 'number', 'step="0.25"')}${f('amount', 'Fee ($), invoiced on its own when signed', a.amount, 'number', 'min="0" step="0.01"')}
        ${f('schedule_days', 'Schedule change (days; later work moves)', a.schedule_days, 'number', 'step="1"')}</div></section>`}
      <section class="card stack" data-signers${a.source === 'client' ? ' hidden' : ''}><h2>Signers</h2>
        <div class="two"><label>Order<select name="sign_order" ${dis}>${X.options([['sequence', 'One after another, in the order below'], ['parallel', 'All at once']], a.sign_order)}</select></label></div>
        <div class="lines"><table><thead><tr><th>Order</th><th>Side</th><th>Name</th><th>Title</th><th>Email</th><th>Status</th><th></th></tr></thead><tbody>${sg.map((s) => `<tr><td>${s.seq}</td><td class="small">${s.side === 'client' ? 'Client' : 'Griffin'}</td><td>${X.esc(s.name)}</td><td class="small">${X.esc(s.title || '')}</td><td class="small">${X.esc(s.email)}</td>
          <td class="small">${pill(s.status === 'Ready' ? 'Waiting for them' : s.status)}${s.signed_at ? `<br>${X.esc(X.when(s.signed_at))}` : ''}${s.status === 'Ready' && !s.notified_at ? '<br><span class="mute">email waiting to send</span>' : ''}${s.decline_reason ? `<br><span class="late">${X.esc(s.decline_reason)}</span>` : ''}</td>
          <td>${edit ? `<button type="button" class="btn sm" data-sgdel="${s.id}">Remove</button>` : ['Ready', 'Signed'].includes(s.status) ? `<button type="button" class="btn sm" data-sglink="${s.token}">Copy link</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="7" class="mute">No signers yet.</td></tr>'}</tbody></table></div>
        ${edit ? '<button type="button" class="btn sm" data-sgadd>Add a signer</button>' : ''}</section>
      ${edit ? '<div class="row"><button class="btn gold">Save</button><span class="small mute">Any change after submitting sends it back for approval.</span></div>' : ''}</form>
    ${btn.length ? `<section class="card stack"><h2>Next step</h2><div class="row">${btn.map(([k, l, c]) => `<button class="btn ${c || ''}" data-agact="${k}">${l}</button>`).join('')}</div>
      ${author && mineToApprove ? '<p class="small mute">The other partner approves this. If they are unavailable, use Emergency override: give the reason, and it is logged for them to review.</p>' : ''}</section>` : ''}
    ${a.terms ? `<details class="card"><summary>The text as sent for signature</summary><div style="white-space:pre-wrap" class="small">${X.esc(a.terms)}</div></details>` : ''}
    ${X.filesCard('agreement', id)}${X.historyCard(id)}`;
}

// ---------------------------------------------------------------- printing
export function printAgreement(id) {
  const a = ag(id), sg = signersOf(id), text = a.terms || agreementText(a);
  const paras = text.split('\n').map((l) => /^(\d+\. |EXHIBIT|SERVICES AGREEMENT|CHANGE ORDER)/.test(l) ? `<h3>${X.esc(l)}</h3>` : l ? `<p>${X.esc(l)}</p>` : '').join('');
  const blocks = sg.map((s) => `<div class="sig"><span class="line">${s.signed_name ? `<i>${X.esc(s.signed_name)}</i>` : ''}</span><b>${X.esc(s.name)}</b><span>${X.esc(s.title || '')}${s.side === 'client' ? `, ${X.esc(X.coName(a.company_id))}` : ', Griffin Consulting'}</span><span>${s.signed_at ? `Signed electronically ${X.esc(X.when(s.signed_at))}` : 'Not yet signed'}</span></div>`).join('');
  const cert = a.status === 'Signed' ? `<div class="pb"></div><h2>Signature certificate</h2><p class="small">${X.esc(a.number)}, ${X.esc(a.title)}. Sent ${X.esc(X.when(a.sent_at))}. Completed ${X.esc(X.when(a.completed_at))}.</p>
    <table><thead><tr><th>Signer</th><th>Email</th><th>Signed</th><th>Internet address</th></tr></thead><tbody>${sg.map((s) => `<tr><td>${X.esc(s.signed_name || s.name)}${s.signed_title ? `, ${X.esc(s.signed_title)}` : ''}</td><td>${X.esc(s.email)}</td><td>${X.esc(X.when(s.signed_at))}</td><td>${X.esc(s.signed_ip || 'not recorded')}</td></tr>`).join('')}</tbody></table>
    <p class="small mute">Each signer opened a private link sent to the email above, agreed to sign electronically, and typed their name.</p>` : '';
  X.printSheet(`<div class="sheet"><div class="lh"><div><b>Griffin Consulting</b><span>604 Nelson Drive, Jefferson City, MO 65101 · 417-438-4173</span></div><div class="r"><span>${X.esc(a.number)}</span><span>${X.esc(a.status)}</span></div></div>
    ${a.source === 'client' ? `<h2>${X.esc(a.title)}</h2><p>The client's contract ${X.esc(a.contract_no || '')} is on file${a.nte ? `, not to exceed ${money(a.nte)}` : ''}${a.start_date ? `, ${X.esc(a.start_date)} to ${X.esc(a.end_date || '')}` : ''}.</p>${a.clauses ? `<h3>Required clauses</h3><p style="white-space:pre-wrap">${X.esc(a.clauses)}</p>` : ''}` : paras}
    ${a.source === 'client' ? '' : `<h3>Signatures</h3><div class="sigs">${blocks}</div>`}${cert}</div>`);
}

// ---------------------------------------------------------------- new change order (from an engagement)
export function newChange(engId) {
  const e = S().engagements.find((x) => x.id === engId);
  X.dialog({ title: 'New change order', action: 'Create draft', body: `<p class="small mute">${X.esc(e.number)}, ${X.esc(e.title)}. Work on a change starts only after everyone signs it. Signed changes add their hours to the engagement, move later work by the schedule change, and get their own invoice.</p>
    <label>Title<input name="title" required maxlength="200" placeholder="Add a Neosho class"></label>
    <label>What changes<textarea name="description" rows="3" required></textarea></label><label>Why<textarea name="reason" rows="2" required></textarea></label>
    <div class="two"><label>Requested by<input name="requested_by"></label><label>Hours added<input name="hours" type="number" step="0.25" value="0"></label><label>Fee ($)<input name="amount" type="number" min="0" step="0.01" value="0"></label><label>Schedule change (days)<input name="days" type="number" step="1" value="0"></label></div>`,
  async onSave(f) {
    const v = (n) => X.tidy(f.elements[n].value);
    const r = await X.api.insert('crm_agreements', { kind: 'change', engagement_id: e.id, company_id: e.company_id, contact_id: e.contact_id, proposal_id: e.proposal_id, title: v('title'), description: v('description'), reason: v('reason'),
      requested_by: v('requested_by'), hours: Number(f.elements.hours.value || 0), amount: Number(f.elements.amount.value || 0), schedule_days: Number(f.elements.days.value || 0) });
    // the same signers as the services agreement, when there is one
    const k = (S().agreements || []).find((x) => x.kind === 'contract' && x.proposal_id === e.proposal_id && x.status === 'Signed');
    const rows = k ? signersOf(k.id).map((s) => ({ agreement_id: r.id, seq: s.seq, side: s.side, name: s.name, email: s.email, title: s.title })) : [];
    if (rows.length) await X.api.insertMany('crm_agreement_signers', rows);
    await X.reload(); X.go(`agreement-${r.id}`);
  } });
}

// ---------------------------------------------------------------- events
export function onClick(b, d, page, id) {
  if (d.agprint) { printAgreement(d.agprint); return true; }
  if (d.agfile) { X.attempt(async () => window.open(await X.api.fileUrl(d.agfile), '_blank', 'noopener'), b); return true; }
  if (d.sglink) { navigator.clipboard?.writeText(esign(d.sglink)).then(() => X.toast('Signing link copied. Send it only to that signer.'), () => X.toast(esign(d.sglink))); return true; }
  if (page !== 'agreement') return false;
  const a = ag(id);
  if ('sgadd' in d) {
    const cs = X.contactsAt(a.company_id).map((x) => x.c).filter((c) => c.company_email || c.personal_email), staff = S().staff.filter((s) => s.active && s.role !== 'analyst');
    X.dialog({ title: 'Add a signer', action: 'Add', body: `<div class="two"><label>Side<select name="side">${X.options([['client', 'Client'], ['griffin', 'Griffin Consulting']], 'client')}</select></label><label>Order<input name="seq" type="number" min="1" value="${signersOf(id).length + 1}" required></label></div>
      <label>Pick a person (optional)<select name="pick">${X.options([...cs.map((c) => [`c:${c.id}`, `${[c.first_name, c.last_name].filter(Boolean).join(' ')} (${c.company_email || c.personal_email})`]), ...staff.map((s) => [`s:${s.user_id}`, `${s.name}, Griffin (${s.email})`])], '', 'Type it in')}</select></label>
      <div class="two"><label>Name<input name="name" required></label><label>Title<input name="title"></label><label class="wide">Email<input name="email" type="email" required></label></div>`,
    after(f) { f.elements.pick.addEventListener('change', () => { const [k, v] = f.elements.pick.value.split(':'); if (k === 'c') { const c = X.contact(v); f.elements.name.value = [c.first_name, c.last_name].filter(Boolean).join(' '); f.elements.email.value = c.company_email || c.personal_email; f.elements.title.value = c.position || ''; f.elements.side.value = 'client'; }
      if (k === 's') { const s = staff.find((x) => x.user_id === v); f.elements.name.value = s.name; f.elements.email.value = s.email; f.elements.title.value = 'Founding Principal'; f.elements.side.value = 'griffin'; } }); },
    async onSave(f) { await X.api.insert('crm_agreement_signers', { agreement_id: id, seq: Number(f.elements.seq.value), side: f.elements.side.value, name: f.elements.name.value.trim(), email: f.elements.email.value.trim().toLowerCase(), title: X.tidy(f.elements.title.value) }); await X.reload(); } });
    return true;
  }
  if (d.sgdel) { X.attempt(async () => { await X.api.remove('crm_agreement_signers', 'id', d.sgdel); await X.reload(); }, b); return true; }
  if ('agattach' in d) {
    const file = document.querySelector('[data-agupload]')?.files[0]; if (!file) { X.toast('Choose the file first.', true); return true; }
    X.attempt(async () => { const path = await X.api.upload(file); await X.api.update('crm_agreements', id, { file_path: path, file_name: file.name }); await X.reload(); X.toast('Contract attached.'); }, b); return true;
  }
  if (d.agact) {
    const run = (action, note = null, extra = {}) => X.attempt(async () => { await X.api.rpc('crm_agreement_action', { p_id: id, p_action: action, p_note: note, p_extra: extra }); await X.reload(); await X.notifyNow(); }, b);
    if (d.agact === 'send') {
      X.confirmBox('Send for signature', `This locks ${a.number} and saves its text exactly as it will be signed. Each signer gets a private link by email${a.sign_order === 'sequence' ? ', one after another' : ''}. Emails go out from your Gmail.`, 'Send', async () => {
        await X.api.rpc('crm_agreement_action', { p_id: id, p_action: 'send', p_note: null, p_extra: { terms: agreementText(a) } }); await X.reload(); const n = await X.notifyNow(); X.toast(n ? `Sent. ${n} email(s) queued.` : 'Sent. Connect your Gmail in Settings to email the signers, or copy their links.'); });
      return true;
    }
    if (d.agact === 'override') {
      X.dialog({ title: 'Emergency override', danger: true, action: 'Approve with override', body: '<p>You are approving your own work without the other partner. This is logged, shown in the history, and the other partner reviews it when they are back.</p><label>Reason<textarea name="why" rows="3" required placeholder="Jesse is traveling without service until Monday; the client needs this signed Friday."></textarea></label>',
        async onSave(f) { await X.api.rpc('crm_agreement_action', { p_id: id, p_action: 'approve', p_note: f.elements.why.value.trim(), p_extra: { override: true } }); await X.reload(); X.toast('Approved with emergency override.'); } });
      return true;
    }
    if (['return', 'withdraw'].includes(d.agact)) {
      X.dialog({ title: d.agact === 'return' ? 'Return to draft' : 'Withdraw', action: d.agact === 'return' ? 'Return' : 'Withdraw', danger: d.agact === 'withdraw', body: '<label>Note<textarea name="note" rows="3" required></textarea></label>',
        async onSave(f) { await X.api.rpc('crm_agreement_action', { p_id: id, p_action: d.agact, p_note: f.elements.note.value.trim(), p_extra: {} }); await X.reload(); } });
      return true;
    }
    if (d.agact === 'record') { X.confirmBox('Record as signed', `Record the client's contract ${a.contract_no || ''} as signed? ${a.kind === 'contract' ? 'The engagement opens.' : ''}`, 'Record', () => run('record')); return true; }
    run(d.agact); return true;
  }
  return false;
}
export async function onSubmit(form) {
  const id = form.dataset.agform, a = ag(id), v = (n) => X.tidy(form.elements[n]?.value), n = (k) => (form.elements[k] ? Number(form.elements[k].value || 0) : undefined);
  const row = { title: v('title'), sign_order: v('sign_order') };
  if (a.kind === 'change') Object.assign(row, { description: v('description'), reason: v('reason'), scope_impact: v('scope_impact'), requested_by: v('requested_by'), hours: n('hours'), amount: n('amount'), schedule_days: n('schedule_days') });
  else Object.assign(row, { source: form.querySelector('[name=source]:checked')?.value || a.source, special_terms: v('special_terms'), contract_no: v('contract_no'), nte: v('nte') ? Number(v('nte')) : null, start_date: v('start_date'), end_date: v('end_date'), clauses: v('clauses') });
  if (/\d{9,}/.test(JSON.stringify(row))) throw new Error('Leave account and ID numbers out (9 or more digits in a row).');
  await X.api.update('crm_agreements', id, row); await X.reload(); X.toast('Saved.');
}
export function onChange(t) {
  const af = t.closest('[data-agfilter]'); if (af) { filter[t.name] = t.value; X.render(); return true; }
  if (t.name === 'source' && t.closest('[data-agform]')) { const fm = t.closest('form'); fm.querySelectorAll('[data-src]').forEach((x) => { x.hidden = x.dataset.src !== t.value; }); fm.querySelector('[data-signers]').hidden = t.value === 'client'; return true; }
  return false;
}
