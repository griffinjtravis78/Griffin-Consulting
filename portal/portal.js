// Griffin Consulting client portal
// Clients see only their own organization's records; the database functions portal_* decide what they can see and do.
import { createClient } from '../academy/assets/vendor/supabase.js';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from '../academy/assets/js/config.js';
import { esc, money, day, when, pver, qtyText, termText, proposalHtml, invoiceHtml, deliverableHtml, printSheet, GC } from '../workspace/print.js?v=4';
import { TEMPLATES, formSheet } from '../workspace/templates.js?v=2';
import { gantt, ganttKey, hbars } from '../workspace/charts.js?v=1';
import { ITEM_KINDS, PHASE_NAMES, stepLate, itemLate } from '../workspace/engage-core.js?v=2';

const db = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
const rpc = async (fn, args) => ok(await db.rpc(fn, args));

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const tidy = (v) => (String(v ?? '').trim() || null);
const options = (list, sel, blank) => (blank !== undefined ? `<option value="">${esc(blank)}</option>` : '') +
  list.map((o) => { const [v, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}"${v === (sel ?? '') ? ' selected' : ''}>${esc(l)}</option>`; }).join('');

let D = null;           // what portal_load returned
let company = null;     // chosen organization id
let theme = document.documentElement.dataset.theme;

function toast(msg, bad) {
  const d = document.createElement('div'); d.textContent = msg; if (bad) d.className = 'bad';
  const box = $('#toasts'); while (box.children.length > 2) box.firstChild.remove(); box.append(d);
  setTimeout(() => d.remove(), bad ? 8000 : 4000);
}
const attempt = async (fn, btn) => {
  if (btn) btn.disabled = true;
  try { return (await fn()) ?? true; } catch (e) { toast(e.message || 'Something went wrong.', true); return false; } finally { if (btn) btn.disabled = false; }
};
function dialog({ title, body, action = 'Save', danger, onSave }) {
  const back = document.activeElement, root = $('#dialog-root');
  root.innerHTML = `<div class="veil"><form class="dlg" role="dialog" aria-modal="true" aria-label="${esc(title)}" novalidate style="width:min(600px,100%)">
    <header><h2>${esc(title)}</h2><button type="button" class="btn sm" data-x>Close</button></header><div class="in stack">${body}</div>
    <footer><button type="button" class="btn" data-x>Cancel</button><button class="btn ${danger ? 'bad' : 'gold'}">${esc(action)}</button></footer></form></div>`;
  const form = $('form', root), close = () => { root.innerHTML = ''; back?.focus?.(); };
  $$('[data-x]', form).forEach((b) => { b.onclick = close; });
  form.onkeydown = (e) => {
    if (e.key === 'Escape') close();
    if (e.key !== 'Tab') return;
    const f = $$('a[href],button,input,select,textarea', form).filter((x) => !x.disabled && x.offsetParent);
    if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f.at(-1).focus(); } else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus(); }
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const bad = $$('input,select,textarea', form).find((x) => !x.checkValidity());
    if (bad) { bad.focus(); return toast(`${bad.closest('label')?.firstChild.textContent.trim() || 'This field'}: ${bad.validationMessage}`, true); }
    if (await attempt(() => onSave(form), e.submitter)) close();
  };
  ($('.in input,.in select,.in textarea', form) || $('footer .btn', form)).focus();
}

// ---------------------------------------------------------------- data helpers
const today = () => D?.today || new Date().toISOString().slice(0, 10);
const prop = (id) => D.proposals.find((p) => p.id === id);
const events = (id) => D.events.filter((e) => e.doc_id === id);
const overdue = (i) => ['Issued', 'Partially paid'].includes(i.status) && i.due_date < today() && i.balance > 0;
const pill = (s) => `<span class="pill${['Declined', 'Void', 'Overdue', 'Revise and resubmit', 'Expired'].includes(s) ? ' bad' : ['Accepted', 'Paid', 'Accepted with minor changes'].includes(s) ? ' ok' : ''}">${esc(s)}</span>`;
const clientOf = (r) => r.client || { company: D.company.name, street: D.company.street, city: D.company.city, state: D.company.state, zip: D.company.zip };
const label = { proposal: 'Proposal', deliverable: 'Deliverable', invoice: 'Invoice' };
const docTitle = (kind, id) => { const r = D[`${kind}s`].find((x) => x.id === id); return !r ? '' : kind === 'proposal' ? pver(r) : kind === 'deliverable' ? `${r.number} v${r.version}` : r.number; };
function history(id) {
  const ev = events(id); if (!ev.length) return '';
  return `<section class="card"><h2>Review history</h2><div class="hist">${ev.map((e) => `<div class="ev by-${e.side}"><div><span class="evside">${e.side === 'client' ? 'Your organization' : 'Griffin Consulting'}</span><br><span class="small mute">${esc(when(e.at))}</span></div>
    <div><b>${esc(e.event)}</b>${e.version ? ` <span class="pill">${esc(e.version)}</span>` : ''} <span class="small mute">by ${esc(e.by_name || '')}</span>${e.note ? `<p style="white-space:pre-wrap">${esc(e.note)}</p>` : ''}</div></div>`).join('')}</div></section>`;
}

// ---------------------------------------------------------------- pages
const route = () => { const h = location.hash.slice(1) || 'home'; const m = /^(proposal|deliverable|invoice|project)-(.+)$/.exec(h); return m ? { page: m[1], id: m[2] } : { page: h }; };
const PAGES = {
  home() {
    const sign = D.proposals.filter((p) => p.status === 'Sent');
    const review = D.deliverables.filter((d) => d.status === 'Submitted');
    const due = D.invoices.filter((i) => ['Issued', 'Partially paid'].includes(i.status));
    const needs = [
      ...sign.map((p) => `<div class="item"><div><a href="#proposal-${p.id}"><b>Review and sign ${esc(pver(p))}</b></a><p class="small mute">${esc(p.title)}, ${money(p.total)}. ${p.valid_until < today() ? '<span class="late">Expired</span>' : `Valid until ${esc(day(p.valid_until))}`}</p></div>${pill('Waiting for you')}</div>`),
      ...review.map((d) => `<div class="item"><div><a href="#deliverable-${d.id}"><b>Review ${esc(d.number)} v${esc(d.version)}: ${esc(d.title)}</b></a><p class="small mute">Please respond by ${esc(day(d.review_due))}. With no response it is accepted on ${esc(day(d.deemed_accepted_on))}.</p></div>${pill('Waiting for you')}</div>`),
      ...(D.engagements || []).flatMap((e) => e.steps.filter((s) => s.kind === 'gate' && s.gate_state === 'Submitted').map((g) => `<div class="item"><div><a href="#project-${e.id}"><b>Approve ${esc(g.title.split(':')[0])} for ${esc(e.title)}</b></a><p class="small mute">${esc(cap(g.title.split(':').slice(1).join(':').trim()))}. Sent ${esc(when(g.gate_submitted_at))}.</p></div>${pill('Waiting for you')}</div>`)),
      ...due.map((i) => `<div class="item"><div><a href="#invoice-${i.id}"><b>Invoice ${esc(i.number)}</b></a><p class="small mute">${money(i.balance)} due ${esc(day(i.due_date))}</p></div>${pill(overdue(i) ? 'Overdue' : 'Due')}</div>`),
    ];
    const tracks = D.proposals.filter((p) => ['Sent', 'Accepted'].includes(p.status)).map((p) => {
      const dels = D.deliverables.filter((d) => d.proposal_id === p.id), done = dels.filter((d) => d.status.startsWith('Accepted')).length;
      const invs = D.invoices.filter((i) => i.proposal_id === p.id && i.status !== 'Void'), billed = invs.reduce((a, i) => a + Number(i.total), 0), paid = invs.reduce((a, i) => a + Number(i.paid), 0);
      const steps = [['Proposal received', true], ['Signed', p.status === 'Accepted'], ['Purchase order', !!p.client_po], [`Deliverables ${done} of ${dels.length}`, dels.length > 0 && done === dels.length],
        [`Invoiced ${money(billed)}`, billed > 0 && billed >= Number(p.total)], [`Paid ${money(paid)}`, paid > 0 && paid >= Number(p.total)]];
      const now = steps.findIndex(([, d]) => !d);
      return `<div class="card stack"><div class="row"><a href="#proposal-${p.id}"><b>${esc(p.title)}</b></a><span class="small mute">${esc(pver(p))}, ${money(p.total)}</span></div>
        <div class="steps" role="list">${steps.map(([l, d], n) => `<span role="listitem" class="${d ? 'done' : n === now ? 'now' : ''}">${d ? '&#10003; ' : ''}${esc(l)}</span>`).join('')}</div></div>`;
    });
    return `<div class="head"><h1>Welcome, ${esc(D.name.split(' ')[0])}</h1></div>
      <section class="card"><h2>Needs your attention</h2>${needs.join('') || '<p class="empty">Nothing is waiting for you right now.</p>'}</section>
      ${(D.engagements || []).length ? `<h2 style="margin:22px 0 10px">Projects in progress</h2><div class="stack">${D.engagements.map(projCard).join('')}</div>` : ''}
      <h2 style="margin:22px 0 10px">Your engagements</h2><div class="stack">${tracks.join('') || '<p class="mute">No engagements yet.</p>'}</div>`;
  },
  projects: () => `<div class="head"><h1>Projects</h1></div><div class="stack">${(D.engagements || []).map(projCard).join('') || '<p class="empty">No projects yet. A project starts when you sign a proposal.</p>'}</div>`,
  project(id) {
    const e = (D.engagements || []).find((x) => x.id === id); if (!e) return missing();
    const tab = ptab[id] || 'sched', gate = e.steps.find((s) => s.kind === 'gate' && s.gate_state === 'Submitted');
    return `${back('projects', 'Projects')}<div class="head"><h1>${esc(e.title)}</h1><span class="pill">${esc(e.number)}</span>${pill(e.status)}</div>${projCard(e, true)}
      ${gate ? `<section class="card stack" style="border-color:var(--gold)"><h2>Your approval: ${esc(gate.title.split(':')[0])}</h2><p>${esc(cap(gate.title.split(':').slice(1).join(':').trim()))}.</p>${gate.gate_note ? `<p class="mute">Note from Griffin Consulting: ${esc(gate.gate_note)}</p>` : ''}
        <p class="small mute">Review the documents for this phase under Documents. Approving locks them as the agreed version and opens the next phase.</p>
        <form class="stack" data-gate="${gate.id}"><fieldset class="choice" style="border:0;padding:0;margin:0"><legend class="small mute">Decision</legend>
          <label><input type="radio" name="dec" value="approve" required> <span><b>Approve</b><br><span class="small mute">The phase is complete and the next phase can start.</span></span></label>
          <label><input type="radio" name="dec" value="changes"> <span><b>Request changes</b><br><span class="small mute">Griffin Consulting makes the changes and sends it again.</span></span></label></fieldset>
          <label>Comments<textarea name="note" rows="4" placeholder="Required when you request changes."></textarea></label>
          <div class="row"><button class="btn gold">Submit my decision</button><span class="small mute">Recorded as ${esc(D.name)}, ${esc(day(today()))}.</span></div></form></section>` : ''}
      <div class="tabs">${[['sched', 'Schedule'], ['check', 'Checklist'], ['docs', 'Documents'], ['work', 'Communications and materials'], ['hist', 'History']].map(([k, l]) => `<button data-ptab="${k}" aria-pressed="${tab === k}">${l}</button>`).join('')}</div>
      ${{ sched: projSched, check: projCheck, docs: projDocs, work: projWork, hist: projHist }[tab](e)}`;
  },
  proposals: () => list('Proposals', D.proposals, ['Number', 'Title', 'Total', 'Status'], (p) => [`<a href="#proposal-${p.id}"><b>${esc(pver(p))}</b></a>`, `<a href="#proposal-${p.id}">${esc(p.title)}</a>`, money(p.total), pill(p.status === 'Sent' ? 'Waiting for you' : p.status)]),
  deliverables: () => list('Deliverables', D.deliverables, ['Number', 'Title', 'Review', 'Status'], (d) => [`<a href="#deliverable-${d.id}"><b>${esc(d.number)} v${esc(d.version)}</b></a>`, `<a href="#deliverable-${d.id}">${esc(d.title)}</a>`,
    d.status === 'Submitted' ? `Respond by ${esc(day(d.review_due))}` : d.decision_date ? esc(day(d.decision_date)) : '–', pill(d.status === 'Submitted' ? 'Waiting for you' : d.status)]),
  invoices: () => list('Invoices', D.invoices, ['Number', 'Project', 'Due', 'Balance', 'Status'], (i) => [`<a href="#invoice-${i.id}"><b>${esc(i.number)}</b></a>`, esc(i.project || ''), esc(day(i.due_date)), money(i.balance), pill(overdue(i) ? 'Overdue' : i.status)]),
  files() {
    const docs = [...D.proposals.map((p) => [`proposal:${p.id}`, `Proposal ${pver(p)}`]), ...D.deliverables.map((d) => [`deliverable:${d.id}`, `Deliverable ${d.number} v${d.version}`]), ...D.invoices.map((i) => [`invoice:${i.id}`, `Invoice ${i.number}`])];
    return `<div class="head"><h1>Files</h1></div><section class="card stack"><h2>Send a file to Griffin Consulting</h2>
      <form class="stack" data-upload><div class="two"><label>What it is<select name="label" required>${options(['Purchase order', 'Signed contract', 'Source material', 'Feedback', 'Remittance advice', 'W-9 or vendor form', 'Other'], '', 'Choose…')}</select></label>
        <label>About (optional)<select name="doc">${options(docs, '', 'Nothing specific')}</select></label>
        <label class="wide">File (PDF, Word, Excel, PowerPoint, CSV or image, up to 10 MB)<input type="file" name="file" required accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.pptx,image/jpeg,image/png,image/webp,image/tiff"></label></div>
        <p class="small mute">Please do not upload bank account or card numbers.</p><div class="row"><button class="btn gold">Upload</button></div></form></section>
      <section class="card"><h2>Files you have sent</h2>${D.files.map((f) => `<div class="item"><div><b>${esc(f.file_name)}</b><p class="small mute">${esc(f.subject.replace('Client portal upload: ', ''))}, ${esc(when(f.at))}</p></div><button class="btn sm" data-get="${esc(f.file_path)}">Open</button></div>`).join('') || '<p class="empty">None yet.</p>'}</section>`;
  },
  help: () => `<div class="head"><h1>Help</h1><a class="btn gold right" href="guide.html">Open the user guide</a></div><section class="card stack"><h2>How this portal works</h2><p>The <a href="guide.html">user guide</a> walks through every page step by step, and you can print it or save it as a PDF.</p>
    <ol><li><b>Proposals.</b> Review a proposal, then sign it here or tell us why it does not fit. You can add your purchase order number when you sign or later.</li>
      <li><b>Deliverables.</b> When we submit a deliverable you have ${'5'} business days to review it. Accept it, accept it with minor changes, or ask us to revise and resubmit, with your comments. If we do not hear back within 10 business days it counts as accepted. Every version and decision is kept in its review history.</li>
      <li><b>Invoices.</b> See what is due, print a copy, and tell us when you have sent a payment. Your balance updates once we receive it.</li>
      <li><b>Projects.</b> Follow each project's progress, schedule and approved documents. Each phase ends with a gate: when we send one, review the phase's documents and approve it or request changes. Approval locks those documents as the agreed version and opens the next phase.</li>
      <li><b>Files.</b> Send purchase orders, signed contracts, source material and vendor forms securely.</li></ol>
    <p>Questions? Call ${GC.phone} or reply to your Griffin Consulting contact. ${GC.street}, ${GC.city}.</p></section>`,
  proposal(id) {
    const p = prop(id); if (!p) return missing();
    const open = p.status === 'Sent' && p.valid_until >= today();
    return `${back('proposals', 'Proposals')}<div class="head"><h1>${esc(pver(p))}: ${esc(p.title)}</h1>${pill(p.status === 'Sent' ? 'Waiting for you' : p.status)}<span class="right"><button class="btn" data-print="proposal">Print or save PDF</button></span></div>
      ${open ? `<section class="card stack"><h2>Your decision</h2><p>Total ${money(p.total)}. This proposal is valid until ${esc(day(p.valid_until))}.</p><div class="row"><button class="btn gold" data-sign>Accept and sign</button><button class="btn" data-decline>Decline</button></div></section>` : ''}
      ${p.status === 'Sent' && !open ? `<p class="err">This proposal expired on ${esc(day(p.valid_until))}. Contact Griffin Consulting for an updated version.</p>` : ''}
      ${p.status === 'Accepted' ? `<section class="card stack"><h2>Accepted</h2><p>Signed by ${esc(p.signed_name || 'your organization')}${p.signed_title ? `, ${esc(p.signed_title)}` : ''}${p.signed_at ? `, ${esc(when(p.signed_at))}` : ''}.</p>
        <p>Purchase order: ${p.client_po ? `<b>${esc(p.client_po)}</b>` : 'not added yet'} <button class="btn sm" data-po>${p.client_po ? 'Change' : 'Add purchase order'}</button></p></section>` : ''}
      <div class="paper"><article class="sheet">${proposalHtml(p, p.lines, clientOf(p))}</article></div>${history(id)}`;
  },
  deliverable(id) {
    const d = D.deliverables.find((x) => x.id === id); if (!d) return missing();
    const p = d.proposal_id && prop(d.proposal_id);
    return `${back('deliverables', 'Deliverables')}<div class="head"><h1>${esc(d.number)} v${esc(d.version)}: ${esc(d.title)}</h1>${pill(d.status === 'Submitted' ? 'Waiting for you' : d.status)}<span class="right"><button class="btn" data-print="deliverable">Print or save PDF</button></span></div>
      ${d.location ? `<p><a class="btn" href="${esc(/^https?:\/\//.test(d.location) ? d.location : '#')}" target="_blank" rel="noopener">Open the deliverable</a></p>` : ''}
      ${d.status === 'Submitted' ? `<section class="card stack"><h2>Your review</h2><p>Please respond by <b>${esc(day(d.review_due))}</b>. If we do not hear from you, it is accepted on ${esc(day(d.deemed_accepted_on))}.</p>
        <form class="stack" data-decide><fieldset class="choice" style="border:0;padding:0;margin:0"><legend class="small mute">Decision</legend>
          <label><input type="radio" name="dec" value="accept" required> <span><b>Accept</b><br><span class="small mute">It meets the acceptance criteria.</span></span></label>
          <label><input type="radio" name="dec" value="accept_minor"> <span><b>Accept with minor changes</b><br><span class="small mute">Approved once the small changes below are made; no new review needed.</span></span></label>
          <label><input type="radio" name="dec" value="revise"> <span><b>Revise and resubmit</b><br><span class="small mute">Griffin Consulting sends a new version for review.</span></span></label></fieldset>
          <label>Comments and requested changes<textarea name="note" rows="5" placeholder="Be specific: page, section or screen, and what should change."></textarea></label>
          <label>Your title<input name="title" placeholder="HR Director"></label>
          <div class="row"><button class="btn gold">Submit my decision</button><span class="small mute">Recorded as ${esc(D.name)}, ${esc(day(today()))}.</span></div></form></section>` : ''}
      <div class="paper"><article class="sheet">${deliverableHtml(d, clientOf(d), p ? pver(p) : '')}</article></div>${history(id)}`;
  },
  invoice(id) {
    const i = D.invoices.find((x) => x.id === id); if (!i) return missing();
    const p = i.proposal_id && prop(i.proposal_id);
    return `${back('invoices', 'Invoices')}<div class="head"><h1>Invoice ${esc(i.number)}</h1>${pill(overdue(i) ? 'Overdue' : i.status)}<span class="right"><button class="btn" data-print="invoice">Print or save PDF</button></span></div>
      ${['Issued', 'Partially paid'].includes(i.status) ? `<section class="card stack"><h2>Balance due ${money(i.balance)}</h2><p>Due ${esc(day(i.due_date))}. Checks payable to Griffin Property and Holdings LLC, ${GC.street}, ${GC.city}. For ACH, call ${GC.phone} for secure instructions.</p>
        <div class="row"><button class="btn gold" data-paid>I have sent a payment</button></div></section>` : ''}
      ${i.payments.length ? `<section class="card"><h2>Payments received</h2>${i.payments.map((x) => `<div class="item"><div><b>${money(x.amount)}</b> ${esc(x.method)} <span class="small mute">${esc(day(x.received_on))}</span></div></div>`).join('')}</section>` : ''}
      <div class="paper"><article class="sheet">${invoiceHtml(i, i.lines, clientOf(i), p ? pver(p) : '')}</article></div>${history(id)}`;
  },
};
// ---------------------------------------------------------------- projects (engagements)
const ptab = {};
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
function progress(e) {
  const work = e.steps.filter((s) => s.kind !== 'ongoing' && s.status !== 'Not applicable'), done = work.filter((s) => s.status === 'Done').length;
  const late = work.filter((s) => stepLate(s, today())), next = e.steps.find((s) => s.kind === 'gate' && s.gate_state !== 'Approved');
  const end = work.map((s) => s.plan_end).filter(Boolean).sort().at(-1);
  return { pct: work.length ? Math.round(done / work.length * 100) : 0, done, total: work.length, late, next, end };
}
function projCard(e, full) {
  const x = progress(e);
  return `<div class="card stack">${full ? '' : `<div class="row"><a href="#project-${e.id}"><b>${esc(e.title)}</b></a><span class="small mute">${esc(e.number)}</span></div>`}
    <div class="steps" role="list">${PHASE_NAMES.map((n, i) => `<span role="listitem" class="${i < e.phase || e.status === 'Closed' ? 'done' : i === e.phase ? 'now' : ''}">${i < e.phase || e.status === 'Closed' ? '&#10003; ' : ''}${esc(n)}</span>`).join('')}</div>
    <div class="stages" style="margin:0"><span class="stat"><b>${x.pct}%</b><span>Complete (${x.done} of ${x.total} steps)</span></span><span class="stat"><b>${x.end ? esc(day(x.end)) : '–'}</b><span>Planned finish</span></span>
      <span class="stat"><b>${x.next ? esc(x.next.title.split(':')[0]) : 'All approved'}</b><span>${x.next ? `Next gate, planned ${esc(day(x.next.plan_end))}` : 'Gates'}</span></span><span class="stat"><b${x.late.length ? ' class="late"' : ''}>${x.late.length}</b><span>Steps past their planned date</span></span></div></div>`;
}
const stPill = (s, late) => `<span class="pill${late || s === 'Blocked' ? ' bad' : ['Done', 'Sent', 'Published', 'Held', 'Closed', 'Approved'].includes(s) ? ' ok' : ''}">${esc(late ? `${s}, late` : s)}</span>`;
function projSched(e) {
  const rows = [];
  PHASE_NAMES.forEach((n, p) => {
    const ps = e.steps.filter((s) => s.phase === p && s.kind !== 'ongoing'), d = ps.filter((s) => s.plan_start && s.plan_end);
    if (!ps.length) return;
    rows.push({ label: `${p}. ${n}`, kind: 'phase', start: d.map((s) => s.plan_start).sort()[0], end: d.map((s) => s.plan_end).sort().at(-1) });
    ps.forEach((s) => rows.push({ label: s.title, kind: s.kind, start: s.kind === 'gate' ? s.plan_end : s.plan_start, end: s.plan_end, base_end: s.base_end, status: s.status, late: stepLate(s, today()) }));
  });
  return `<section class="card">${ganttKey()}${gantt(rows, { today: today(), label: 'Project schedule' })}</section>`;
}
function projCheck(e) {
  return PHASE_NAMES.map((n, p) => { const ps = e.steps.filter((s) => s.phase === p && s.kind !== 'ongoing'); return ps.length ? `<section class="card table" style="margin-bottom:12px"><div style="padding:12px 14px"><h2>${p}. ${esc(n)}</h2></div><table><thead><tr><th>Step</th><th>Planned</th><th>Status</th><th>Your contact</th></tr></thead><tbody>
    ${ps.map((s) => `<tr><td>${s.kind === 'gate' ? '<b>' : ''}${esc(s.title)}${s.kind === 'gate' ? '</b>' : ''}${s.gate_state === 'Approved' ? `<br><span class="small mute">Approved by ${esc(s.gate_by_name)}, ${esc(when(s.gate_at))}</span>` : ''}</td><td class="small">${s.plan_start && s.kind !== 'gate' ? `${esc(day(s.plan_start))} to ` : ''}${s.plan_end ? esc(day(s.plan_end)) : ''}</td><td>${stPill(s.kind === 'gate' && s.gate_state ? s.gate_state : s.status, stepLate(s, today()))}</td><td class="small">${esc(s.client_owner || '')}</td></tr>`).join('')}</tbody></table></section>` : ''; }).join('');
}
function projDocs(e) {
  const forms = e.forms.filter((f) => TEMPLATES[f.code]);
  return forms.length ? forms.map((f) => `<details class="card" style="margin-bottom:10px"><summary>${esc(f.code)}. ${esc(TEMPLATES[f.code].title)} <span class="small mute">${f.approved ? `approved version ${f.approved.version}, ${esc(f.approved.gate || '')}, ${esc(when(f.approved.at))} by ${esc(f.approved.by || '')}` : 'draft, not yet approved'}</span></summary>
    <div class="paper"><div class="sheet">${formSheet(f.code, f.approved && f.locked ? f.approved.data : f.data)}</div></div>${f.approved && !f.locked ? '<p class="small mute" style="margin-top:8px">A new version is being prepared and will come to you at the next gate.</p>' : ''}</details>`).join('') : '<p class="empty">No documents shared yet.</p>';
}
function projWork(e) {
  const by = (k) => e.items.filter((i) => i.kind === k);
  const row = (i) => `<tr><td><b>${esc(i.title)}</b>${i.details?.communication_type || i.details?.audience ? `<br><span class="small mute">${esc([i.details.communication_type, i.details.audience, i.details.channel].filter(Boolean).join(', '))}</span>` : ''}${i.details?.material_type ? `<br><span class="small mute">${esc(i.details.material_type)}</span>` : ''}</td><td class="small">${i.plan_end ? esc(day(i.plan_end)) : '–'}</td><td>${stPill(i.status, itemLate(i, today()))}</td></tr>`;
  return ['communication', 'material', 'session', 'survey'].map((k) => by(k).length ? `<section class="card table" style="margin-bottom:12px"><div style="padding:12px 14px"><h2>${ITEM_KINDS[k].plural}</h2></div><table><thead><tr><th>Title</th><th>${esc(ITEM_KINDS[k].when)}</th><th>Status</th></tr></thead><tbody>${by(k).map(row).join('')}</tbody></table></section>` : '').join('') || '<p class="empty">Nothing shared yet.</p>';
}
function projHist(e) {
  return `<section class="card"><h2>Approval history</h2><div class="hist">${e.events.map((x) => `<div class="ev by-${x.side}"><div><span class="evside">${x.side === 'client' ? 'Your organization' : 'Griffin Consulting'}</span><br><span class="small mute">${esc(when(x.at))}</span></div><div><b>${esc(x.event)}</b> <span class="small mute">by ${esc(x.by_name || '')}</span>${x.note ? `<p style="white-space:pre-wrap">${esc(x.note)}</p>` : ''}</div></div>`).join('') || '<p class="mute">Nothing yet.</p>'}</div></section>`;
}
const back = (h, l) => `<p class="small mute" style="margin-bottom:4px"><a href="#${h}">${l}</a></p>`;
const missing = () => '<p class="empty">That record is not available. It may have been withdrawn or revised.</p>';
function list(title, rows, heads, cells) {
  return `<div class="head"><h1>${title}</h1></div><div class="card table">${rows.length ? `<table><thead><tr>${heads.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${cells(r).map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>` : `<p class="empty">No ${title.toLowerCase()} yet.</p>`}</div>`;
}

// ---------------------------------------------------------------- drawing
function render() {
  const { page, id } = route(), fn = PAGES[page] || PAGES.home, cur = { proposal: 'proposals', deliverable: 'deliverables', invoice: 'invoices', project: 'projects' }[page] || page;
  const gates = (D.engagements || []).reduce((a, e) => a + e.steps.filter((s) => s.kind === 'gate' && s.gate_state === 'Submitted').length, 0);
  const waiting = D.proposals.filter((p) => p.status === 'Sent').length + D.deliverables.filter((d) => d.status === 'Submitted').length + gates;
  const nav = [['home', 'Home', waiting], ['projects', 'Projects', gates], ['proposals', 'Proposals'], ['deliverables', 'Deliverables'], ['invoices', 'Invoices'], ['files', 'Files'], ['help', 'Help']];
  $('#app').innerHTML = `<div class="shell"><aside class="side"><a class="brand" href="#home"><img src="../workspace/assets/emblem.jpg" alt=""><div><b>Griffin Consulting</b><span>Client portal</span></div></a>
    ${D.companies.length > 1 ? `<label class="small" style="padding:0 6px 10px">Organization<select data-company>${options(D.companies.map((c) => [c.id, c.name]), company)}</select></label>` : `<p class="small mute" style="padding:0 8px 10px">${esc(D.company.name)}</p>`}
    <nav aria-label="Portal">${nav.map(([k, l, n]) => `<a href="#${k}"${k === cur ? ' aria-current="page"' : ''}>${l}${n ? `<span class="pill">${n}</span>` : ''}</a>`).join('')}</nav>
    <div class="foot"><a href="guide.html">User guide</a><a href="../index.html">griffinconsult.solutions</a><button class="btn sm" data-theme-btn>${theme === 'dark' ? 'Light theme' : 'Dark theme'}</button><button class="btn sm" data-signout>Sign out</button></div></aside>
    <main class="main" id="main">${fn(id)}</main></div>`;
  window.scrollTo(0, 0);
}
async function reload() { D = await rpc('portal_load', { p_company: company }); company = D.company?.id || null; if (!D.companies.length) return noAccess(); D.engagements = await rpc('portal_engagements', { p_company: company }).catch(() => []); render(); }

// ---------------------------------------------------------------- actions
document.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b || !D || b.closest('#dialog-root')) return;
  const d = b.dataset, { id } = route();
  if ('themeBtn' in d) { theme = document.documentElement.dataset.theme = theme === 'dark' ? 'light' : 'dark'; try { localStorage.setItem('gc_portal_theme', theme); } catch { /* blocked */ } return render(); }
  if ('signout' in d) return db.auth.signOut().then(() => signIn());
  if (d.ptab) { ptab[id] = d.ptab; return render(); }
  if (d.print) {
    const r = D[`${d.print}s`].find((x) => x.id === id), p = r.proposal_id && prop(r.proposal_id);
    return printSheet(d.print === 'proposal' ? proposalHtml(r, r.lines, clientOf(r)) : d.print === 'invoice' ? invoiceHtml(r, r.lines, clientOf(r), p ? pver(p) : '') : deliverableHtml(r, clientOf(r), p ? pver(p) : ''));
  }
  if ('sign' in d) {
    const p = prop(id);
    return dialog({ title: `Accept ${pver(p)}`, action: 'Accept and sign', body: `<p>You are accepting <b>${esc(p.title)}</b> for <b>${money(p.total)}</b>, on the terms in the proposal.</p>
      <div class="two"><label>Your full name (your typed signature)<input name="name" value="${esc(D.name)}" required autocomplete="name"></label><label>Your title<input name="title" required autocomplete="organization-title"></label>
      <label class="wide">Purchase order number (optional, can be added later)<input name="po" maxlength="60"></label></div>
      <label class="check"><input type="checkbox" name="agree" required>I am authorized to accept this proposal for ${esc(D.company.name)}, and I agree to its scope, investment and terms. I understand my typed name is my electronic signature.</label>`,
      async onSave(f) { await rpc('portal_sign_proposal', { p_id: id, p_name: f.elements.name.value, p_title: f.elements.title.value, p_agree: f.agree.checked, p_po: tidy(f.po.value) }); await reload(); toast('Thank you. The proposal is accepted and Griffin Consulting has been notified.'); } });
  }
  if ('decline' in d) return dialog({ title: 'Decline proposal', action: 'Decline', danger: true, body: '<label>What would need to change? This helps us send a better proposal.<textarea name="why" rows="4" required></textarea></label>',
    async onSave(f) { await rpc('portal_decline_proposal', { p_id: id, p_reason: f.why.value }); await reload(); toast('Thank you. Griffin Consulting has been notified.'); } });
  if ('po' in d) return dialog({ title: 'Purchase order', action: 'Save', body: `<label>Purchase order number<input name="po" maxlength="60" value="${esc(prop(id).client_po || '')}" required></label><p class="small mute">It appears on your invoices for this work. You can also upload the purchase order under Files.</p>`,
    async onSave(f) { await rpc('portal_set_po', { p_id: id, p_po: f.po.value }); await reload(); toast('Purchase order saved.'); } });
  if ('paid' in d) {
    const i = D.invoices.find((x) => x.id === id);
    return dialog({ title: `Payment sent for ${i.number}`, action: 'Let Griffin Consulting know', body: `<div class="two"><label>Amount<input type="number" name="amt" min="0.01" max="${i.balance}" step="0.01" value="${i.balance}" required></label>
      <label>Sent on<input type="date" name="on" value="${today()}" max="${today()}" required></label><label>How<select name="how">${options(['Check', 'ACH', 'Wire', 'Other'], 'Check')}</select></label><label>Check or reference number<input name="note" maxlength="40"></label></div>
      <p class="small mute">This tells us a payment is on its way; your balance changes once it arrives. Never enter bank account or card numbers.</p>`,
      async onSave(f) { await rpc('portal_payment_notice', { p_invoice: id, p_amount: Number(f.amt.value), p_method: f.how.value, p_on: f.on.value, p_note: tidy(f.elements.note.value) }); await reload(); toast('Thank you. Griffin Consulting has been notified.'); } });
  }
  if (d.get) { const w = window.open('', '_blank'); return attempt(async () => { const u = ok(await db.storage.from('crm-files').createSignedUrl(d.get, 300)).signedUrl; if (w) w.location = u; }, b).then((k) => { if (!k) w?.close(); }); }
});
document.addEventListener('submit', (e) => {
  const f = e.target; if (!D || f.closest('#dialog-root') || f.dataset.login !== undefined) return;
  e.preventDefault();
  if ('decide' in f.dataset) {
    const dec = f.dec.value, note = f.note.value.trim();
    if (!dec) return toast('Choose a decision.', true);
    if (dec !== 'accept' && !note) { f.note.focus(); return toast('Describe the changes you need.', true); }
    return attempt(async () => { await rpc('portal_decide_deliverable', { p_id: route().id, p_decision: dec, p_note: note || null, p_title: tidy(f.elements.title.value) }); await reload(); toast('Thank you. Your decision is recorded and Griffin Consulting has been notified.'); }, e.submitter);
  }
  if (f.dataset.gate) {
    const dec = f.dec.value, note = f.note.value.trim();
    if (!dec) return toast('Choose a decision.', true);
    if (dec === 'changes' && !note) { f.note.focus(); return toast('Describe the changes you need.', true); }
    return attempt(async () => { await rpc('portal_gate_decide', { p_step: f.dataset.gate, p_decision: dec, p_name: D.name, p_note: note || null }); await reload(); toast(dec === 'approve' ? 'Thank you. The gate is approved and the next phase is open.' : 'Thank you. Griffin Consulting has your requested changes.'); }, e.submitter);
  }
  if ('upload' in f.dataset) {
    return attempt(async () => {
      const file = f.file.files[0]; if (!file) throw new Error('Choose a file.');
      if (file.size > 10485760) throw new Error('That file is larger than 10 MB.');
      if (!f.label.value) throw new Error('Choose what the file is.');
      const path = `portal/${company}/${crypto.randomUUID()}/${file.name.replace(/[^A-Za-z0-9._-]/g, '_')}`;
      ok(await db.storage.from('crm-files').upload(path, file, { contentType: file.type || 'application/octet-stream' }));
      const [kind, doc] = (f.doc.value || ':').split(':');
      await rpc('portal_record_upload', { p_company: company, p_path: path, p_name: file.name, p_label: f.label.value, p_kind: kind || null, p_doc: doc || null });
      await reload(); toast('Uploaded. Griffin Consulting has been notified.');
    }, e.submitter);
  }
});
document.addEventListener('change', (e) => { if (e.target.dataset?.company !== undefined) { company = e.target.value; attempt(reload); } });
window.addEventListener('hashchange', () => { if (D?.companies.length) render(); });

// ---------------------------------------------------------------- sign in
function signIn(msg = '') {
  D = null;
  $('#app').innerHTML = `<main class="login" id="main"><div style="width:min(440px,100%)"><img class="logo" src="../workspace/assets/logo.jpg" alt="Griffin Consulting: Strategy, Performance, People"><form class="card" data-login>
    <h1>Client portal</h1><p class="mute">Proposals, deliverables, invoices and files for Griffin Consulting clients.</p><p class="err" role="alert"${msg ? '' : ' hidden'}>${esc(msg)}</p>
    <label>Email<input type="email" name="email" autocomplete="username" required></label><label>Password<input type="password" name="password" autocomplete="current-password" required></label>
    <button class="btn gold">Sign in</button><button type="button" class="link" data-forgot>Forgot your password?</button><a class="small" href="guide.html">Read the portal user guide</a>
    <p class="small mute">First time? <a href="../academy/catalog.html#join">Create your account</a> with the email Griffin Consulting invited, confirm it from your inbox, then sign in here.</p></form>
    <p class="small" style="margin-top:14px;text-align:center"><a href="../index.html">Back to griffinconsult.solutions</a></p></div></main>`;
  const form = $('[data-login]'), err = $('.err', form), say = (m) => { err.textContent = m; err.hidden = false; };
  form.onsubmit = async (e) => { e.preventDefault(); const b = $('.gold', form); b.disabled = true; try { ok(await db.auth.signInWithPassword({ email: form.email.value.trim(), password: form.password.value })); await start(); } catch (x) { say(x.message); } finally { b.disabled = false; } };
  $('[data-forgot]').onclick = async () => { if (!form.email.reportValidity()) return; try { ok(await db.auth.resetPasswordForEmail(form.email.value.trim(), { redirectTo: new URL('../academy/reset.html', location.href).href })); toast('If that email has an account, a reset link is on its way.'); } catch (x) { say(x.message); } };
}
function noAccess() {
  $('#app').innerHTML = `<main class="login" id="main"><div class="card stack" style="width:min(460px,100%)"><h1>No organization yet</h1>
    <p>Your account (${esc(D?.name || '')}) is not connected to a client organization. Ask your Griffin Consulting contact to give portal access to the email you signed in with, and make sure you confirmed that email from your inbox.</p>
    <div class="row"><a class="btn" href="../index.html">griffinconsult.solutions</a><button class="btn" id="out">Sign out</button></div></div></main>`;
  $('#out').onclick = () => db.auth.signOut().then(() => signIn());
}
async function start() {
  const s = (await db.auth.getSession()).data.session; if (!s) return signIn();
  await reload();
}
start().catch((e) => signIn(e.message));
