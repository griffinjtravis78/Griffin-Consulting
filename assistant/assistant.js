// Griffin Consulting help assistant: answers questions from the guides by matching them to help topics.
// No AI service and no cost. Add it to a page with <script type="module" src="../assistant/assistant.js?a=staff"></script> (a = staff, client or learner).
const AUDIENCE = new URL(import.meta.url).searchParams.get('a') || 'client';
const BASE = new URL('..', import.meta.url).href;   // site root
const L = (p) => BASE + p;

// [audience(s), question, keywords, answer (HTML), link]
const KB = [
  // ---- client portal
  ['client', 'How do I sign in to the portal?', 'sign in login log password account first time create', 'Use the email Griffin Consulting gave access to. First time? Create your account with that email, confirm it from your inbox, then sign in at the portal.', 'portal/index.html'],
  ['client', 'I forgot my password', 'forgot reset password', 'On the portal sign-in page choose <b>Forgot your password?</b> and follow the emailed link.', 'portal/index.html'],
  ['client', 'How do I sign a proposal?', 'sign accept proposal approve quote', 'Open <b>Proposals</b>, choose the proposal, then <b>Accept and sign</b>. Type your name and title and tick the box. You can add a purchase order number now or later.', 'portal/guide.html'],
  ['client', 'How do I sign the contract or a change order?', 'contract agreement change order sign esign electronic signature', 'Each signer gets a private signing link by email. You can also open <b>Contracts</b> in the portal and choose <b>Review and sign</b>. Read it, type your name, tick the box and choose <b>Sign</b>. If signers go in order, the next person is emailed when you finish.', 'portal/guide.html'],
  ['client', 'What is a gate and how do I approve it?', 'gate approve phase approval next phase sign off', 'Each project phase ends with a gate. When Griffin Consulting sends one, open <b>Projects</b>, review the listed documents (Open or Print), then choose <b>Approve</b> or <b>Request changes</b>. Only the named approver for that gate can decide it.', 'portal/guide.html'],
  ['client', 'Where are the documents I approve?', 'documents forms charter find where pdf print', 'Open <b>Projects</b>, choose the project, then the <b>Documents</b> tab. Documents appear when a phase is sent to you for approval. Each has <b>Print or save PDF</b>.', 'portal/guide.html'],
  ['client', 'How do I review a training material?', 'review material communication job aid sme reviewer feedback changes forward', 'Open <b>Reviews</b>. Open the latest file, then choose <b>Approve</b>, <b>Request changes</b> (with comments), or <b>Send to the next reviewer</b> (enter their email; they need portal access).', 'portal/guide.html'],
  ['client', 'How do I review a deliverable?', 'deliverable review accept revise resubmit', 'Open <b>Deliverables</b>. Accept it, accept with minor changes, or ask for a revision, with comments. Please respond within the review window shown; with no response it is accepted after 10 business days.', 'portal/guide.html'],
  ['client', 'How do I request access for someone?', 'access request add person user sme reviewer learner lms academy portal remove', 'Open <b>Access requests</b>. Choose Griffin Academy or portal access (or removal), enter their name, email, title and phone, and an end date if access is temporary. Griffin Consulting approves it and emails them.', 'portal/guide.html'],
  ['client', 'How do I pay an invoice?', 'invoice pay payment check ach balance due', 'Open <b>Invoices</b>. Checks are payable to Griffin Property and Holdings LLC, 604 Nelson Drive, Jefferson City, MO 65101. For ACH call 417-438-4173. Then choose <b>I have sent a payment</b> so we know it is coming. Never send account or card numbers.', 'portal/guide.html'],
  ['client', 'How do I upload a file or purchase order?', 'upload file purchase order po w-9 send', 'Open <b>Files</b>, choose what it is, pick the file (up to 10 MB) and <b>Upload</b>. Do not upload bank account or card numbers.', 'portal/guide.html'],
  ['client learner', 'How do I get to Griffin Academy?', 'academy lms training courses learn', 'If you have Academy access, the <b>Griffin Academy</b> link is at the bottom of the portal menu. You can also go straight to the Academy.', 'academy/index.html'],
  ['client', 'Who do I contact?', 'contact help phone call email question', 'Call 417-438-4173 or reply to your Griffin Consulting contact.', 'contact.html'],
  // ---- learners
  ['learner', 'How do I start a course?', 'start course open begin learn lesson', 'Sign in, open <b>My learning</b> and choose the course. Your progress saves as you go.', 'academy/index.html'],
  ['learner', 'How do I use an access code?', 'access code redeem enroll', 'Sign in, choose <b>Redeem a code</b>, enter the code and your courses appear.', 'academy/index.html'],
  ['learner', 'Where is my certificate?', 'certificate complete completion badge', 'Finish every lesson and pass the quiz. Your certificate is on the course page and in your profile.', 'academy/student.html'],
  ['learner client staff', 'I did not get the confirmation email', 'confirm email verification not received spam', 'Check your spam folder. The email comes from Griffin Academy. You need to confirm your email before you can sign in.', 'academy/index.html'],
  // ---- staff
  ['staff', 'How does an engagement run?', 'engagement phases gates process addie workflow sop', 'Six phases (Kickoff, Analyze, Design, Develop, Implement, Evaluate and sustain). Finish a phase\'s checklist steps, fill in its forms, then send its gate. The named client approver approves in the portal; that locks the forms and opens the next phase.', 'workspace/index.html#engagements'],
  ['staff', 'Why can\'t I send a gate?', 'gate send submit blocked error forms approver v5', 'A gate needs: every step Done or Not applicable, every form it names filled in and saved, a named client approver (Gate approvers), and for Gate 3, no failed V5 items or failed material accessibility checks.', 'workspace/index.html#engagements'],
  ['staff', 'How do I log time?', 'log time hours timesheet', 'Open the step and choose <b>Log time on this step</b>, or use <b>Log time</b> on a task page or at the top of the Checklist. Hours logged is the total of time entries; it cannot be typed over.', 'workspace/index.html#engagements'],
  ['staff', 'How do I approve a proposal when my partner is away?', 'emergency override approve alone partner unavailable second approval two person', 'Open it and choose <b>Emergency override</b>. Give the reason. It is logged and the other partner reviews it from their Home page when they are back.', 'workspace/index.html#proposals'],
  ['staff', 'How do contracts work?', 'contract agreement services agreement esign signers', 'Accepting a proposal drafts the services agreement with signers. Submit it, have the other partner approve it, then <b>Send for signature</b>. Signers get private links; when everyone signs, the engagement opens. For a client\'s own contract choose that option, attach it and <b>Record as signed</b>.', 'workspace/index.html#agreements'],
  ['staff', 'How do I make a change order?', 'change order scope hours fee schedule amendment', 'On the engagement page choose <b>New change order</b>. Describe the change, hours, fee and schedule days. After approval and signatures, hours are added, later work moves, and its own invoice is drafted.', 'workspace/index.html#agreements'],
  ['staff', 'The plan hours are more than approved', 'plan size budget hours estimate red approved projected', 'On the engagement dashboard choose <b>Size the plan to the approved hours</b>. Mark steps the client did not buy Not applicable and scale the rest to fit.', 'workspace/index.html#engagements'],
  ['staff', 'How do I send a material for client review?', 'client review send material reviewer sme', 'Open the task and choose <b>Send for client review</b>. Pick a reviewer with portal access. When they approve it comes back to you to finalize.', 'workspace/index.html#engagements'],
  ['staff', 'How do I approve an access request?', 'access request approve lms academy portal', 'Requests show on your Home page and on the company page. <b>Approve</b> adds or removes the access, records the person in Contacts and emails them and the requester.', 'workspace/index.html#home'],
  ['staff', 'How do I add an analyst?', 'analyst add developer staff role access', 'Settings, Analysts, <b>Add an analyst</b>. They need a Griffin Academy account first. Then assign them tasks; they see only those engagements.', 'workspace/index.html#settings'],
  ['staff', 'How do I mark an invoice paid or written off?', 'invoice paid write off dispute hold sent viewed', 'Open the invoice: <b>Mark paid in full</b>, <b>Record a payment</b>, <b>Mark disputed / on hold</b>, <b>Write off</b> or <b>Mark sent</b>. The client opening it in the portal marks it viewed.', 'workspace/index.html#invoices'],
  ['staff', 'Where are the financial reports?', 'report financial revenue aging payments csv pdf export', 'Open <b>Reports</b>. Pick the period and report, then Download CSV, Print or save PDF, or Email it. Test companies are left out.', 'workspace/index.html#reports'],
  ['staff', 'How do I get a PDF of any document?', 'pdf print document library download', 'Open <b>Documents</b>: every proposal, invoice, deliverable, contract, change order and form, in any state, with Print or save PDF.', 'workspace/index.html#documents'],
  ['staff', 'What does each role see?', 'role roles permission partner analyst approver reviewer', 'Partner: everything. Analyst: only assigned tasks and their engagements. Portal Approver: everything in the portal. Portal Reviewer: only items sent to them. See the SOP for the full table.', 'workspace/index.html#settings'],
];

const words = (t) => t.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !['the', 'how', 'and', 'can', 'what', 'where', 'does', 'for', 'you', 'this', 'that', 'with', 'are', 'our'].includes(w));
const mine = KB.filter((k) => k[0].split(' ').includes(AUDIENCE));
function search(q) {
  const qw = words(q); if (!qw.length) return [];
  return mine.map((k) => { const hay = words(`${k[1]} ${k[2]}`); const score = qw.reduce((a, w) => a + (hay.includes(w) ? 3 : hay.some((h) => h.startsWith(w.slice(0, 4))) ? 1 : 0), 0); return { k, score }; })
    .filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 3).map((x) => x.k);
}
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CSS = `.assist-btn{position:fixed;right:18px;bottom:18px;z-index:60;border-radius:999px;padding:10px 18px;border:0;background:#C5A059;color:#111;font:600 15px system-ui,sans-serif;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.25)}
.assist{position:fixed;right:18px;bottom:70px;z-index:61;width:min(380px,calc(100vw - 36px));max-height:min(560px,calc(100vh - 100px));display:flex;flex-direction:column;background:#fff;color:#111;border:1px solid #ddd;border-radius:12px;box-shadow:0 10px 30px rgba(0,0,0,.3);font:15px/1.45 system-ui,sans-serif}
.assist[hidden]{display:none}.assist header{display:flex;justify-content:space-between;align-items:center;padding:10px 14px;border-bottom:1px solid #ddd}.assist .log{overflow:auto;padding:12px 14px;display:flex;flex-direction:column;gap:10px;flex:1}
.assist .me{align-self:flex-end;background:#C5A059;color:#111;border-radius:10px;padding:6px 10px;max-width:85%}.assist .bot{background:#f1efe9;border-radius:10px;padding:8px 10px;max-width:95%}.assist a{color:#7A5717}
.assist form{display:flex;gap:6px;padding:10px;border-top:1px solid #ddd}.assist input{flex:1;padding:8px;border:1px solid #bbb;border-radius:8px;font:inherit}.assist .sugg{display:flex;flex-wrap:wrap;gap:6px}
.assist button{font:inherit;cursor:pointer;border:1px solid #bbb;background:#fff;color:#111;border-radius:8px;padding:4px 10px}.assist form button{background:#C5A059;border-color:#C5A059}
.assist button:focus-visible,.assist-btn:focus-visible,.assist input:focus-visible{outline:3px solid #1f5fbf;outline-offset:2px}@media print{.assist,.assist-btn{display:none!important}}`;
function mount() {
  const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
  const btn = document.createElement('button');
  btn.className = 'btn gold assist-btn'; btn.type = 'button'; btn.textContent = 'Help'; btn.setAttribute('aria-expanded', 'false'); btn.setAttribute('aria-controls', 'gc-assist');
  const panel = document.createElement('section');
  panel.className = 'assist'; panel.id = 'gc-assist'; panel.hidden = true; panel.setAttribute('aria-label', 'Help assistant');
  panel.innerHTML = `<header><b>How can we help?</b><button type="button" class="btn sm" data-close>Close</button></header>
    <div class="log" aria-live="polite"><div class="bot">Ask a question in your own words, or pick one below.<div class="sugg" style="margin-top:8px">${mine.slice(0, 4).map((k) => `<button type="button" class="btn sm" data-q="${esc(k[1])}">${esc(k[1])}</button>`).join('')}</div></div></div>
    <form><input name="q" placeholder="Type your question" aria-label="Your question" autocomplete="off" maxlength="200"><button class="btn gold sm">Ask</button></form>`;
  document.body.append(btn, panel);
  const log = panel.querySelector('.log'), input = panel.querySelector('input');
  const say = (html, cls) => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; log.append(d); log.scrollTop = log.scrollHeight; };
  const ask = (q) => {
    say(esc(q), 'me');
    const hits = search(q);
    if (!hits.length) return say(`I could not find that in the guides. ${AUDIENCE === 'staff' ? 'Check the SOP, or ask your partner.' : 'Call 417-438-4173 or reply to your Griffin Consulting contact.'}`, 'bot');
    const [top, ...rest] = hits;
    say(`<b>${esc(top[1])}</b><p style="margin:4px 0">${top[3]}</p><a href="${esc(L(top[4]))}">Open the related page</a>${rest.length ? `<div class="sugg" style="margin-top:8px"><span class="small mute">Related:</span>${rest.map((k) => `<button type="button" class="btn sm" data-q="${esc(k[1])}">${esc(k[1])}</button>`).join('')}</div>` : ''}`, 'bot');
  };
  const toggle = (open) => { panel.hidden = !open; btn.setAttribute('aria-expanded', String(open)); if (open) input.focus(); else btn.focus(); };
  btn.onclick = () => toggle(panel.hidden);
  panel.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if ('close' in b.dataset) toggle(false); if (b.dataset.q) ask(b.dataset.q); });
  panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') toggle(false); });
  panel.querySelector('form').onsubmit = (e) => { e.preventDefault(); const q = input.value.trim(); if (!q) return; input.value = ''; ask(q); };
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
