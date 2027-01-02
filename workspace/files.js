// Document files: upload, index (what it is, dates, links), review, and send as secure links.
let X;
export function initFiles(ctx) { X = ctx; }
const S = () => X.S;
const ui = { tab: 'files', q: '', type: '', status: 'open', sel: new Set(), draft: {} };

const KINDS = [['company', 'Company'], ['contact', 'Contact'], ['proposal', 'Proposal'], ['agreement', 'Contract or change order'],
  ['engagement', 'Engagement'], ['invoice', 'Invoice'], ['deliverable', 'Deliverable']];
const ROLES = ['Issued by', 'Submitted to', 'Supporting document', 'Signed copy', 'Source material', 'Reference', 'Required form'];
const STATUS_ORDER = ['Needs indexing', 'In review', 'Active', 'Excluded', 'Superseded', 'Archived'];
const STATUS_LABEL = { 'Needs indexing': 'Needs indexing', 'In review': 'In review', Active: 'Active', Excluded: 'Kept out of workflow', Superseded: 'Replaced by a newer version', Archived: 'Archived' };
const CONF = [['Internal', 'Internal: staff only; can be emailed'], ['Confidential', 'Confidential: emailed only after you confirm the recipient'], ['Restricted', 'Restricted: never emailed as a link (tax IDs, personnel data)']];
const MAX = 25 * 1024 * 1024;
const OK_EXT = /\.(pdf|jpe?g|png|webp|tiff?|heic|docx?|xlsx?|csv|pptx?|txt|rtf|zip|eml)$/i;
const LINK_DAYS = 7;

const files = () => S().files || [];
const fileLinks = () => S().flinks || [];
const types = () => S().doctypes || [];
const fileById = (id) => files().find((f) => f.id === id);
const typeOf = (code) => types().find((t) => t.code === code);
const linksOf = (id) => fileLinks().filter((l) => l.file_id === id);
const kindOf = (l) => KINDS.map(([k]) => k).find((k) => l[`${k}_id`]);
const today = () => X.dayKey();
const inDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return X.dayKey(d); };
const size = (n) => (n == null ? '' : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
const expired = (f) => f.status === 'Active' && f.expires_on && f.expires_on < today();
const expiring = (f) => f.status === 'Active' && f.expires_on && f.expires_on >= today() && f.expires_on <= inDays(30);
const approvalsOf = (id) => (S().fapprovals || []).filter((a) => a.file_id === id);
const roundOf = (id) => { const list = approvalsOf(id); const r = Math.max(0, ...list.map((a) => a.round)); return list.filter((a) => a.round === r); };
const myPending = (f) => f.status === 'In review' && approvalsOf(f.id).some((a) => a.status === 'Pending' && a.approver === X.me()?.user_id);
const canDecide = myPending;
const isPartner = () => X.me()?.role !== 'analyst';
const staffList = () => S().staff.filter((s) => s.active);
const APPR = { Pending: '', Approved: ' ok', Returned: ' bad', Cancelled: '' };
const pill = (f) => {
  if (expired(f)) return '<span class="pill bad">Expired</span>';
  const s = f.status, cls = s === 'Active' ? ' ok' : s === 'In review' ? ' wait' : s === 'Needs indexing' ? ' bad' : '';
  return `<span class="pill${cls}">${X.esc(STATUS_LABEL[s] || s)}</span>`;
};

// ---- the records a file can belong to
function records(kind) {
  const s = S();
  switch (kind) {
    case 'company': return s.companies.filter((r) => !r.archived).map((r) => [r.id, r.name]);
    case 'contact': return s.contacts.filter((r) => !r.archived).map((r) => [r.id, X.fullName(r) + (r.position ? `, ${r.position}` : '')]);
    case 'proposal': return s.proposals.map((p) => [p.id, `${X.pver(p)} ${p.title || ''} (${X.coName(p.company_id)})`]);
    case 'agreement': return s.agreements.map((a) => [a.id, `${a.number} ${a.title || ''} (${X.coName(a.company_id)})`]);
    case 'engagement': return s.engagements.map((e) => [e.id, `${e.number}: ${e.title}`]);
    case 'invoice': return s.invoices.map((i) => [i.id, `${i.number || 'Draft invoice'} (${X.coName(i.company_id)})`]);
    case 'deliverable': return s.deliverables.map((d) => [d.id, `${d.number} v${d.version} ${d.title || ''} (${X.coName(d.company_id)})`]);
    default: return [];
  }
}
const recordName = (kind, id) => records(kind).find(([v]) => v === id)?.[1] || 'Removed record';
const recordHref = (kind, id) => `#${kind}-${id}`;
const linkText = (l) => { const k = kindOf(l); return `<a href="${recordHref(k, l[`${k}_id`])}">${X.esc(recordName(k, l[`${k}_id`]))}</a>`; };

// the current values of a file, in the shape crm_file_index takes
const fileData = (f) => ({ title: f.title, doc_type: f.doc_type, description: f.description, direction: f.direction, source: f.source, counterparty: f.counterparty,
  reference_no: f.reference_no, document_date: f.document_date, received_on: f.received_on, effective_on: f.effective_on, expires_on: f.expires_on,
  retain_until: f.retain_until, confidentiality: f.confidentiality, tags: f.tags || [], owner: f.owner, supersedes: f.supersedes, excluded_reason: f.excluded_reason });
const linkData = (id) => linksOf(id).map((l) => { const k = kindOf(l); return { kind: k, id: l[`${k}_id`], role: l.role }; });

// ---------------------------------------------------------------- counts for the menu and Home
export function navCount() {
  return files().filter((f) => f.status === 'Needs indexing' || canDecide(f)).length;
}
export function homeCard() {
  const need = isPartner() ? files().filter((f) => f.status === 'Needs indexing') : [], rev = files().filter(canDecide), soon = isPartner() ? files().filter((f) => expired(f) || expiring(f)) : [];
  if (!need.length && !rev.length && !soon.length) return '';
  return `<section class="card" style="margin-bottom:16px"><h2>Documents</h2>
    ${need.length ? `<div class="item"><div><button class="link" data-fgo="Needs indexing"><b>${need.length} ${need.length === 1 ? 'file needs' : 'files need'} indexing</b></button><span class="small mute"> Uploaded but not yet identified, so not in the workflow.</span></div></div>` : ''}
    ${rev.map((f) => { const a = approvalsOf(f.id).find((x) => x.status === 'Pending' && x.approver === X.me().user_id); return `<div class="item"><div><a href="#file-${f.id}"><b>Approve: ${X.esc(f.title)}</b></a> <span class="small ${a.due_on && a.due_on < today() ? 'late' : 'mute'}">asked by ${X.esc(X.staffName(a.requested_by))}${a.due_on ? `, due ${X.esc(X.day(a.due_on))}` : ''}</span></div><span class="pill wait">Your approval</span></div>`; }).join('')}
    ${soon.sort((a, b) => (a.expires_on < b.expires_on ? -1 : 1)).slice(0, 6).map((f) => `<div class="item"><div><a href="#file-${f.id}"><b>${X.esc(f.title)}</b></a> <span class="small ${expired(f) ? 'late' : 'mute'}">${expired(f) ? 'Expired' : 'Expires'} ${X.esc(X.day(f.expires_on))}</span></div>${pill(f)}</div>`).join('')}</section>`;
}

// ---------------------------------------------------------------- Documents page: Files and Generated documents
export function documentsPage(generated) {
  const tabs = `<div class="tabs" style="margin:0">${[['files', 'Files'], ['generated', 'Proposals, invoices and contracts']].map(([k, l]) => `<button data-ftab="${k}" aria-pressed="${ui.tab === k}">${l}</button>`).join('')}</div>`;
  if (ui.tab === 'generated') return `<div class="head"><h1>Documents</h1><span class="right">${tabs}</span></div>${generated()}`;
  const all = files(), q = ui.q.toLowerCase();
  const count = (fn) => all.filter(fn).length;
  const chips = [['open', 'Open work', (f) => ['Needs indexing', 'In review'].includes(f.status) || expired(f) || expiring(f)], ['Needs indexing', 'Needs indexing', (f) => f.status === 'Needs indexing'],
    ['mine', 'Waiting for my approval', canDecide], ['In review', 'In review', (f) => f.status === 'In review'], ['Active', 'Active', (f) => f.status === 'Active'], ['expiring', 'Expired or expiring in 30 days', (f) => expired(f) || expiring(f)],
    ['Excluded', 'Kept out of workflow', (f) => f.status === 'Excluded'], ['old', 'Archived and replaced', (f) => ['Archived', 'Superseded'].includes(f.status)], ['all', 'All', () => true]];
  const test = chips.find(([k]) => k === ui.status)?.[2] || (() => true);
  const hay = (f) => [f.number, f.title, f.file_name, f.reference_no, f.counterparty, f.description, ...(f.tags || []), typeOf(f.doc_type)?.name, ...linksOf(f.id).map((l) => { const k = kindOf(l); return recordName(k, l[`${k}_id`]); })].join(' ').toLowerCase();
  const list = all.filter((f) => test(f) && (!ui.type || f.doc_type === ui.type) && (!q || hay(f).includes(q)))
    .sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) || (a.updated_at < b.updated_at ? 1 : -1));
  const sel = [...ui.sel].filter((id) => all.some((f) => f.id === id));
  return `<div class="head"><h1>Documents</h1><span class="right row">${tabs}<button class="btn gold" data-fupload>Upload files</button></span></div>
    <div class="drop" data-fdrop tabindex="0" role="button" aria-label="Drop files here to upload, or press Enter to choose files"><b>Drop files here to upload</b><span class="small mute">PDF, Word, Excel, PowerPoint, images, text, email or zip, up to 25 MB each. Every upload waits in Needs indexing until someone says what it is.</span></div>
    <div class="stages fchips">${chips.map(([k, l, fn]) => `<button data-fstatus="${k}" aria-pressed="${ui.status === k}"><b>${count(fn)}</b><span>${l}</span></button>`).join('')}</div>
    <div class="filters" data-ffilter><input type="search" name="q" value="${X.esc(ui.q)}" placeholder="Search title, number, reference, company or tag" aria-label="Search files">
      <select name="type" aria-label="Document type">${typeOptions(ui.type, 'All types')}</select>
      ${sel.length ? `<button class="btn sm gold" data-fsend="${sel.join(',')}">Email ${sel.length} selected</button><button class="btn sm" data-fclear>Clear selection</button>` : ''}</div>
    <div class="card table">${list.length ? `<table><thead><tr><th><span class="sr">Select</span></th><th>File</th><th class="hide-s">Type</th><th class="hide-s">Linked to</th><th>Status</th><th class="hide-s">Expires</th><th class="hide-s">Updated</th></tr></thead><tbody>${list.slice(0, 500).map((f) => {
      const ls = linksOf(f.id);
      return `<tr><td><input type="checkbox" data-fsel="${f.id}" aria-label="Select ${X.esc(f.title || f.file_name)}"${ui.sel.has(f.id) ? ' checked' : ''}${f.status === 'Active' && f.confidentiality !== 'Restricted' ? '' : ' disabled'}></td>
        <td><a href="#file-${f.id}"><b>${X.esc(f.title || f.file_name)}</b></a><br><span class="small mute">${X.esc(f.number)}${f.title ? ` · ${X.esc(f.file_name)}` : ''}${f.version > 1 ? ` · version ${f.version}` : ''}</span></td>
        <td class="hide-s small">${X.esc(typeOf(f.doc_type)?.name || '–')}</td>
        <td class="hide-s small">${ls.slice(0, 2).map(linkText).join('<br>')}${ls.length > 2 ? `<br><span class="mute">and ${ls.length - 2} more</span>` : ''}${ls.length ? '' : '<span class="mute">–</span>'}</td>
        <td>${pill(f)}</td><td class="hide-s small ${expired(f) ? 'late' : ''}">${f.expires_on ? X.esc(X.day(f.expires_on)) : ''}</td><td class="hide-s small mute">${X.esc(X.when(f.updated_at))}</td></tr>`; }).join('')}</tbody></table>`
      : `<p class="empty">${all.length ? 'Nothing matches.' : 'No files yet. Upload an RFP, a certificate of insurance, a signed contract or any other document.'}</p>`}</div>`;
}
const typeOptions = (sel, blank) => {
  const cats = [...new Set(types().filter((t) => t.active || t.code === sel).map((t) => t.category))];
  return `<option value="">${X.esc(blank)}</option>` + cats.map((c) => `<optgroup label="${X.esc(c)}">${types().filter((t) => t.category === c && (t.active || t.code === sel)).sort((a, b) => a.sort - b.sort)
    .map((t) => `<option value="${X.esc(t.code)}"${t.code === sel ? ' selected' : ''}>${X.esc(t.name)}</option>`).join('')}</optgroup>`).join('');
};

// ---------------------------------------------------------------- the indexing screen
export function filePage(id) {
  const f = fileById(id);
  if (!f) return '<p class="empty">That file was not found. It may have been deleted.</p>';
  const d = ui.draft[id] || { links: linkData(id) }; ui.draft[id] = d;
  const t = typeOf(d.doc_type ?? f.doc_type), v = (k) => (d[k] !== undefined ? d[k] : f[k]);
  const locked = ['Superseded', 'Archived'].includes(f.status) || !isPartner();
  if (!locked && !d.links.length) d.links.push({ kind: 'company', id: '', role: '' });   // start with one row to fill in
  const dis = locked ? ' disabled' : '';
  const dup = f.sha256 && files().filter((x) => x.id !== f.id && x.sha256 === f.sha256);
  const older = files().filter((x) => x.id !== f.id && ['Active', 'In review', 'Excluded'].includes(x.status) && (!v('doc_type') || x.doc_type === v('doc_type')));
  const newer = files().filter((x) => x.supersedes === f.id);
  const sends = (S().fsends || []).filter((s) => s.file_ids.includes(f.id));
  const decision = d.decision || (f.status === 'Excluded' ? 'exclude' : 'workflow');
  const kindSel = (l, n) => `<select data-flkind="${n}" aria-label="Link ${n + 1}: kind of record"${dis}>${X.options(KINDS, l.kind)}</select>`;
  const recSel = (l, n) => `<select data-flrec="${n}" aria-label="Link ${n + 1}: record" required${dis}>${X.options(records(l.kind), l.id, 'Choose…')}</select>`;
  const round = roundOf(f.id), earlier = approvalsOf(f.id).filter((a) => !round.includes(a));
  const mine = round.find((a) => a.status === 'Pending' && a.approver === X.me()?.user_id);
  const apRow = (a) => `<div class="item"><div><b>${X.esc(X.staffName(a.approver))}</b> <span class="small mute">${a.due_on ? `due ${X.esc(X.day(a.due_on))}` : 'no due date'}${a.decided_at ? `, ${X.esc(X.when(a.decided_at))}` : ''}</span>${a.comment ? `<p class="small">${X.esc(a.comment)}</p>` : ''}</div><span class="pill${APPR[a.status]}${a.status === 'Pending' && a.due_on && a.due_on < today() ? ' bad' : ''}">${a.status === 'Pending' && a.due_on && a.due_on < today() ? 'Overdue' : X.esc(a.status)}</span></div>`;
  const banner = (round.length || (isPartner() && f.status === 'Active')) ? `<section class="card stack" style="margin-bottom:16px${mine ? ';border-color:var(--gold)' : ''}"><h2>Approval</h2>
      ${round.length ? `<p class="small mute">Requested by ${X.esc(X.staffName(round[0].requested_by))}, ${X.esc(X.when(round[0].requested_at))}. Internal only: every approver below must approve.${round[0].note ? '' : ''}</p>${round[0].note ? `<p><b>Instructions:</b> ${X.esc(round[0].note)}</p>` : ''}${round.map(apRow).join('')}` : '<p class="mute">No approval requested. Ask one or more staff members to approve this file.</p>'}
      ${mine ? '<div class="row"><button class="btn gold" data-fdecide="approve">Approve</button><button class="btn" data-fdecide="return">Return with a comment</button></div>' : ''}
      ${isPartner() ? `<div class="row">${f.status === 'Active' ? '<button class="btn sm" data-fappr>Request approval</button>' : ''}${f.status === 'In review' ? '<button class="btn sm" data-fappr>Change approvers</button><button class="btn sm" data-fapprx>Withdraw the request</button>' : ''}</div>` : ''}
      ${earlier.length ? `<details><summary class="small">Earlier requests (${earlier.length})</summary>${earlier.map(apRow).join('')}</details>` : ''}</section>` : '';
  return `<div class="head"><div><p class="small mute">${isPartner() ? '<a href="#documents">Documents</a>' : '<a href="#home">My work</a>'}</p><h1>${X.esc(f.title || f.file_name)}</h1><p class="small mute">${X.esc(f.number)} · version ${f.version}</p></div><span class="right row">${pill(f)}</span></div>
    ${f.review_note && f.status === 'Needs indexing' ? `<p class="demo">Returned by ${X.esc(X.staffName(f.reviewed_by))}: ${X.esc(f.review_note)}</p>` : ''}
    ${f.status === 'Excluded' ? `<p class="demo">Kept out of the workflow: ${X.esc(f.excluded_reason)}</p>` : ''}
    ${newer.length ? `<p class="demo">Replaced by ${newer.map((n) => `<a href="#file-${n.id}">${X.esc(n.number)} (version ${n.version})</a>`).join(', ')}.</p>` : ''}
    ${dup?.length ? `<p class="demo">The same file was uploaded before: ${dup.map((x) => `<a href="#file-${x.id}">${X.esc(x.number)} ${X.esc(x.title || x.file_name)}</a>`).join(', ')}. If this is a duplicate, delete it or keep it out of the workflow.</p>` : ''}
    ${banner}
    <div class="fgrid"><div class="stack">
      <section class="card stack"><h2>File</h2><div class="fprev" data-fprev="${f.id}"><p class="loading">Loading preview…</p></div>
        <dl><dt>File name</dt><dd>${X.esc(f.file_name)}</dd><dt>Size</dt><dd>${size(f.size_bytes)}</dd><dt>Uploaded</dt><dd>${X.esc(X.when(f.created_at))}, ${X.esc(X.staffName(f.created_by))}</dd>
          ${f.indexed_at ? `<dt>Indexed</dt><dd>${X.esc(X.when(f.indexed_at))}, ${X.esc(X.staffName(f.indexed_by))}</dd>` : ''}${f.reviewed_at ? `<dt>Reviewed</dt><dd>${X.esc(X.when(f.reviewed_at))}, ${X.esc(X.staffName(f.reviewed_by))}</dd>` : ''}</dl>
        <div class="row"><button class="btn sm" data-fopen="${f.id}">Open or download</button>${isPartner() && f.status === 'Active' && f.confidentiality !== 'Restricted' ? `<button class="btn sm" data-fsend="${f.id}">Email as a secure link</button>` : ''}
          ${isPartner() && ['Active', 'In review'].includes(f.status) ? `<button class="btn sm" data-docversion="${f.id}">Upload a new version</button>` : ''}</div>
        ${isPartner() ? '' : '<!--'}<div class="row">${['Active', 'Excluded', 'Superseded'].includes(f.status) ? '<button class="btn sm" data-fstat="archive">Archive</button>' : ''}${f.status === 'Archived' ? '<button class="btn sm" data-fstat="restore">Restore</button>' : ''}
          ${['Active', 'Excluded'].includes(f.status) ? '<button class="btn sm" data-fstat="reopen">Reopen indexing</button>' : ''}${['Needs indexing', 'Excluded'].includes(f.status) && !sends.length ? '<button class="btn sm bad" data-fdelete>Delete file</button>' : ''}
          <button class="link" data-audit>Change history</button></div>${isPartner() ? '' : '-->'}</section>
      ${sends.length ? `<section class="card"><h2>Sent</h2>${sends.map((s) => `<div class="item"><div><b>${X.esc(s.to_email)}</b><p class="small mute">${X.esc(X.when(s.created_at))}, ${X.esc(X.staffName(s.sent_by))}. Link worked until ${X.esc(X.when(s.links_expire_at))}.</p></div></div>`).join('')}</section>` : ''}
    </div>
    <form class="card stack" data-fileform="${f.id}" novalidate>
      <h2>${isPartner() ? 'Index this file' : 'About this file'}</h2>${isPartner() ? '<p class="small mute">Say what the file is and what it belongs to. Fields marked with * are needed to file it into the workflow.</p>' : ''}
      <label>Document type *<select name="doc_type" data-ftype${dis}>${typeOptions(v('doc_type'), 'Choose what this is…')}</select></label>
      ${t ? `<p class="small mute">${t.needs_review ? 'Binding document: after indexing, another partner reviews it before it is Active. ' : ''}${t.tracks_expiry ? 'An expiration date is required; Home warns 30 days before. ' : ''}${X.esc(t.hint || '')}</p>` : ''}
      <label>Title *<input name="title" value="${X.esc(v('title') ?? '')}" maxlength="200" placeholder="City of Joplin RFP 2027-RFP-06, Supervisory Training"${dis}></label>
      <label>Description<textarea name="description" rows="2" maxlength="4000"${dis}>${X.esc(v('description') ?? '')}</textarea></label>
      <div class="two"><label>Direction *<select name="direction"${dis}>${X.options([['Received', 'Received from someone'], ['Sent', 'Sent by us'], ['Internal', 'Internal']], v('direction'), 'Choose…')}</select></label>
        <label>How it arrived<select name="source"${dis}>${X.options(['Upload', 'Email', 'Client portal', 'Scan', 'Generated'], v('source'))}</select></label>
        <label>From or issued by<input name="counterparty" value="${X.esc(v('counterparty') ?? '')}" placeholder="City of Joplin Human Resources"${dis}></label>
        <label>Reference number<input name="reference_no" value="${X.esc(v('reference_no') ?? '')}" placeholder="2027-RFP-06, PO or policy number"${dis}></label></div>
      <fieldset class="fset"><legend>Dates</legend><div class="two">
        <label>Document date<input type="date" name="document_date" value="${X.esc(v('document_date') ?? '')}"${dis}></label><label>Received on<input type="date" name="received_on" value="${X.esc(v('received_on') ?? '')}"${dis}></label>
        <label>Effective on<input type="date" name="effective_on" value="${X.esc(v('effective_on') ?? '')}"${dis}></label><label>Expires on${t?.tracks_expiry ? ' *' : ''}<input type="date" name="expires_on" value="${X.esc(v('expires_on') ?? '')}"${dis}></label>
        <label>Keep until<input type="date" name="retain_until" value="${X.esc(v('retain_until') ?? '')}"${dis}></label></div></fieldset>
      <fieldset class="fset"><legend>Handling</legend>
        <label>Confidentiality<select name="confidentiality"${dis}>${X.options(CONF, v('confidentiality'))}</select></label>
        <div class="two"><label>Owner<select name="owner"${dis}>${X.options(S().staff.filter((s) => s.active && s.role !== 'analyst').map((s) => [s.user_id, s.name]), v('owner'))}</select></label>
          <label>Tags<input name="tags" value="${X.esc((v('tags') || []).join(', '))}" placeholder="Joplin, bid 2027"${dis}></label></div>
        <label>Replaces an earlier version<select name="supersedes"${dis}>${X.options(older.map((x) => [x.id, `${x.number} ${x.title || x.file_name} (version ${x.version})`]), v('supersedes') ?? '', 'No, this is not a new version')}</select></label></fieldset>
      <fieldset class="fset"><legend>Linked to *</legend><p class="small mute">Choose the kind of record, then the record. The file shows on each record's page, and on the company and contact timelines.</p>
        <div class="stack" data-flinks>${d.links.map((l, n) => `<div class="flink">${kindSel(l, n)}${recSel(l, n)}<input list="froles" data-flrole="${n}" value="${X.esc(l.role || '')}" placeholder="Role" aria-label="Link ${n + 1}: role"${dis}>${locked ? '' : `<button type="button" class="btn sm" data-flrm="${n}" aria-label="Remove link ${n + 1}">Remove</button>`}</div>`).join('') || '<p class="mute small">No links yet.</p>'}</div>
        ${locked ? '' : '<div class="row"><button type="button" class="btn sm" data-fladd="company">Add a company</button><button type="button" class="btn sm" data-fladd="contact">Add a contact</button><button type="button" class="btn sm" data-fladd="proposal">Add another record</button></div>'}<datalist id="froles">${ROLES.map((r) => `<option value="${X.esc(r)}">`).join('')}</datalist></fieldset>
      ${locked ? (isPartner() ? '<p class="mute">Restore the file to change it.</p>' : '') : `<fieldset class="fset"><legend>Workflow</legend>
        <label class="check"><input type="radio" name="decision" value="workflow"${decision === 'workflow' ? ' checked' : ''}>File it into the workflow${t?.needs_review ? ' (goes to another partner for review)' : ''}</label>
        <label class="check"><input type="radio" name="decision" value="exclude"${decision === 'exclude' ? ' checked' : ''}>Keep it out of the workflow, for reference only</label>
        <label${decision === 'exclude' ? '' : ' hidden'} data-fwhy>Reason it stays out<input name="excluded_reason" value="${X.esc(v('excluded_reason') ?? '')}" placeholder="Duplicate, personal, not related to our work…"></label></fieldset>
      ${decision === 'workflow' && f.status !== 'In review' ? approverFields(d, t, f) : ''}
      <div class="row"><button class="btn gold" data-docsave="finish">${f.status === 'Active' ? 'Save changes' : 'Finish indexing'}</button><button class="btn" data-docsave="save">Save draft</button></div>`}
    </form></div>`;
}

function approverFields(d, t, f) {
  const me = X.me().user_id, solo = X.partnerCount() < 2, chosen = new Set(d.approvers || []);
  const people = staffList().filter((s) => solo || s.user_id !== me);
  return `<fieldset class="fset"><legend>Approval (internal only)</legend>
    <p class="small mute">${t?.needs_review ? `${X.esc(t.name)} always needs approval. If you name no one, the other partners approve.` : 'Optional. Name anyone on staff who must approve it before it is Active.'} Every person you name must approve; one return sends it back with their comment.</p>
    <div class="two">${people.map((s) => `<label class="check"><input type="checkbox" name="approvers" value="${s.user_id}"${chosen.has(s.user_id) ? ' checked' : ''}>${X.esc(s.name)}${s.role === 'analyst' ? ' (analyst)' : ''}</label>`).join('')}</div>
    <div class="two"><label>Approve by<input type="date" name="approval_due" min="${today()}" value="${X.esc(d.approval_due || '')}"></label>
      <label class="check" style="align-self:end"><input type="checkbox" name="approval_email"${d.approval_email === false ? '' : ' checked'}>Email the approvers from my Gmail</label></div>
    <label>Instructions for the approvers<textarea name="approval_note" rows="2" maxlength="2000" placeholder="Check the dates and limits against the RFP">${X.esc(d.approval_note || '')}</textarea></label></fieldset>`;
}
async function notifyApprovers(f, ids, due, note) {
  const to = staffList().filter((s) => ids.includes(s.user_id) && s.user_id !== X.me().user_id);
  if (!to.length) return 0;
  const link = `${location.origin}${location.pathname}#file-${f.id}`;
  try {
    for (const s of to) await X.api.insert('crm_outbox', { to_email: s.email, subject: `Approval requested: ${f.title || f.file_name}`,
      body: `${X.me().name} asked you to approve ${f.title || f.file_name} (${f.number}) in the Griffin Consulting Workspace.${due ? `\n\nPlease decide by ${X.day(due)}.` : ''}${note ? `\n\nInstructions: ${note}` : ''}\n\nOpen it here: ${link}` });
    return to.length;
  } catch (e) { X.toast(`Approvers were assigned but not emailed: ${e.message} They will see it on their Home page.`, true); return 0; }
}
const roundIds = (id) => roundOf(id).filter((a) => a.status === 'Pending').map((a) => a.approver);
function requestDialog(f) {
  const me = X.me().user_id, solo = X.partnerCount() < 2, cur = new Set(f.status === 'In review' ? roundIds(f.id) : []);
  const people = staffList().filter((s) => solo || s.user_id !== me);
  X.dialog({ title: f.status === 'In review' ? 'Change approvers' : 'Request approval', action: f.status === 'In review' ? 'Save approvers' : 'Send for approval',
    body: `<p class="small mute">Internal only. ${X.esc(f.title)} goes to In review until every person you name approves. ${f.status === 'In review' ? 'Changing approvers starts a new request; approvals already given are kept in the history.' : ''}</p>
      <fieldset class="fset"><legend>Approvers</legend><div class="two">${people.map((s) => `<label class="check"><input type="checkbox" name="approvers" value="${s.user_id}"${cur.has(s.user_id) ? ' checked' : ''}>${X.esc(s.name)}${s.role === 'analyst' ? ' (analyst)' : ''}</label>`).join('')}</div></fieldset>
      <label>Approve by<input type="date" name="due" min="${today()}"></label><label>Instructions<textarea name="note" rows="3" maxlength="2000"></textarea></label>
      <label class="check"><input type="checkbox" name="email" checked>Email the approvers from my Gmail</label>`,
    async onSave(form) {
      const ids = [...form.querySelectorAll('[name=approvers]:checked')].map((x) => x.value);
      if (!ids.length) throw new Error('Choose at least one approver.');
      const due = form.elements.due.value || null, note = X.tidy(form.elements.note.value);
      await X.api.rpc('crm_file_request_approval', { p_id: f.id, p_approvers: ids, p_due: due, p_note: note });
      const n = form.elements.email.checked ? await notifyApprovers(f, ids, due, note) : 0;
      await X.reload(); X.toast(`Sent for approval${n ? `; ${n} ${n === 1 ? 'email' : 'emails'} queued` : ''}.`);
    } });
}

// the form's values into the draft, so re-rendering (adding a link, changing type) keeps what was typed
function readForm(form) {
  const id = form.dataset.fileform, d = ui.draft[id] || (ui.draft[id] = { links: [] }), el = form.elements;
  ['doc_type', 'title', 'description', 'direction', 'source', 'counterparty', 'reference_no', 'document_date', 'received_on', 'effective_on', 'expires_on', 'retain_until', 'confidentiality', 'owner', 'supersedes', 'excluded_reason']
    .forEach((k) => { if (el[k]) d[k] = el[k].value; });
  if (el.tags) d.tags = el.tags.value.split(',').map((x) => x.trim()).filter(Boolean);
  if (el.decision) d.decision = [...form.querySelectorAll('[name=decision]')].find((r) => r.checked)?.value;
  if (form.querySelector('[name=approvers]')) d.approvers = [...form.querySelectorAll('[name=approvers]:checked')].map((x) => x.value);
  if (el.approval_due) d.approval_due = el.approval_due.value; if (el.approval_note) d.approval_note = el.approval_note.value;
  if (el.approval_email) d.approval_email = el.approval_email.checked;
  d.links = d.links.map((l, n) => ({ kind: form.querySelector(`[data-flkind="${n}"]`)?.value || l.kind, id: form.querySelector(`[data-flrec="${n}"]`)?.value || '', role: form.querySelector(`[data-flrole="${n}"]`)?.value || '' }));
  return d;
}

async function saveIndex(form, mode) {
  const id = form.dataset.fileform, f = fileById(id), d = readForm(form);
  const decision = mode === 'save' ? 'save' : d.decision || 'workflow';
  const links = d.links.filter((l) => l.kind && l.id);
  const data = { ...fileData(f), ...d };
  const ask = decision === 'workflow' ? (d.approvers || []) : [], email = d.approval_email !== false;
  data.approvers = ask; data.approval_due = d.approval_due || null; data.approval_note = X.tidy(d.approval_note);
  ['links', 'decision', 'approval_email'].forEach((k) => delete data[k]);
  if (data.doc_type === '') data.doc_type = null;
  if (decision === 'workflow' && !data.doc_type) throw new Error('Choose what kind of document this is.');
  delete data._confTouched;
  const status = await X.api.rpc('crm_file_index', { p_id: id, p_data: data, p_links: links, p_decision: decision });
  delete ui.draft[id]; await X.reload();
  if (status === 'In review' && email) await notifyApprovers(fileById(id) || f, ask.length ? ask : roundIds(id), data.approval_due, data.approval_note);
  X.toast(decision === 'save' ? 'Draft saved. The file stays in Needs indexing until you finish.' : decision === 'exclude' ? 'Kept out of the workflow, for reference.' : status === 'In review' ? 'Indexed and sent for approval.' : 'Indexed and Active.');
}

// ---------------------------------------------------------------- upload
const sha256 = async (file) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))].map((b) => b.toString(16).padStart(2, '0')).join('');
const baseName = (n) => n.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();

export function uploadDialog(ctx = {}) {
  const here = ctx.kind ? `<p class="small">The files will be linked to <b>${X.esc(recordName(ctx.kind, ctx.id))}</b>. You index them next.</p>` : '';
  X.dialog({ title: ctx.supersedes ? 'Upload a new version' : 'Upload files', action: 'Upload',
    body: `${here}<label>Files<input type="file" name="files"${ctx.supersedes ? '' : ' multiple'} required></label>
      <p class="small mute">Up to 25 MB each: PDF, Word, Excel, PowerPoint, images, text, email (.eml) or zip. Each file waits in Needs indexing until someone says what it is.</p>`,
    async onSave(form) { const list = [...form.elements.files.files]; if (!list.length) throw new Error('Choose at least one file.'); await upload(list, ctx); } });
}
export async function upload(list, ctx = {}) {
  const bad = list.find((f) => f.size > MAX || !OK_EXT.test(f.name));
  if (bad) throw new Error(bad.size > MAX ? `${bad.name} is larger than 25 MB.` : `${bad.name}: this kind of file cannot be uploaded. Use PDF, Word, Excel, PowerPoint, an image, text, email or zip.`);
  const made = [], seen = new Set(files().map((f) => f.sha256)); let dups = 0;
  for (const file of list) {
    const hash = await sha256(file);
    if (seen.has(hash)) dups += 1; seen.add(hash);
    const path = await X.api.upload(file, 'docs');
    let row;
    try { row = await X.api.insert('crm_files', { file_path: path, file_name: file.name, mime_type: file.type || null, size_bytes: file.size, sha256: hash, source: 'Upload' }); }
    catch (e) { await X.api.removeFile(path).catch(() => {}); throw e; }
    const base = ctx.supersedes ? fileById(ctx.supersedes) : null;
    const data = base ? { ...fileData(base), supersedes: base.id, title: base.title, excluded_reason: null } : { title: baseName(file.name) };
    const links = base ? linkData(base.id) : ctx.kind ? [{ kind: ctx.kind, id: ctx.id, role: null }] : [];
    if (base || links.length) await X.api.rpc('crm_file_index', { p_id: row.id, p_data: data, p_links: links, p_decision: 'save' });
    made.push(row);
  }
  await X.reload();
  X.toast(`${made.length} ${made.length === 1 ? 'file' : 'files'} uploaded.${dups ? ` ${dups} ${dups === 1 ? 'is a copy' : 'are copies'} of a file already uploaded.` : ''}`);
  if (made.length === 1) X.go(`file-${made[0].id}`); else { ui.status = 'Needs indexing'; ui.tab = 'files'; X.go('documents'); }
}

// ---------------------------------------------------------------- files on a record page
export function filesCard(kind, id) {
  if (X.me()?.role === 'analyst') return '';
  const mine = fileLinks().filter((l) => l[`${kind}_id`] === id).map((l) => ({ l, f: fileById(l.file_id) })).filter((x) => x.f && !['Archived', 'Superseded'].includes(x.f.status));
  const sendable = mine.filter((x) => x.f.status === 'Active' && x.f.confidentiality !== 'Restricted').map((x) => x.f.id);
  return `<details class="card" open data-keep="files"><summary>Files (${mine.length})</summary>
    ${mine.map(({ l, f }) => `<div class="item"><div><a href="#file-${f.id}"><b>${X.esc(f.title || f.file_name)}</b></a> <span class="small mute">${X.esc(typeOf(f.doc_type)?.name || 'Not indexed')}${l.role ? `, ${X.esc(l.role)}` : ''}${f.expires_on ? `, expires ${X.esc(X.day(f.expires_on))}` : ''}</span></div>${pill(f)}</div>`).join('') || '<p class="mute">No files yet.</p>'}
    <div class="row" style="margin-top:12px"><button class="btn sm" data-fupload="${kind}:${id}">Upload a file</button><button class="btn sm" data-flink="${kind}:${id}">Link an existing file</button>${sendable.length ? `<button class="btn sm" data-fsend="${sendable.join(',')}" data-fctx="${kind}:${id}">Email files</button>` : ''}</div></details>`;
}

function linkExisting(kind, id) {
  const taken = new Set(fileLinks().filter((l) => l[`${kind}_id`] === id).map((l) => l.file_id));
  const list = files().filter((f) => !taken.has(f.id) && !['Archived', 'Superseded'].includes(f.status));
  if (!list.length) return X.toast('There are no other files to link. Upload one instead.');
  X.dialog({ title: `Link a file to ${recordName(kind, id)}`, action: 'Link',
    body: `<label>File<select name="file" required>${X.options(list.map((f) => [f.id, `${f.number} ${f.title || f.file_name} (${STATUS_LABEL[f.status]})`]), '', 'Choose…')}</select></label><label>Role<input name="role" list="froles2" placeholder="Supporting document"></label><datalist id="froles2">${ROLES.map((r) => `<option value="${X.esc(r)}">`).join('')}</datalist>`,
    async onSave(form) {
      const f = fileById(form.elements.file.value);
      await X.api.rpc('crm_file_index', { p_id: f.id, p_data: fileData(f), p_links: [...linkData(f.id), { kind, id, role: X.tidy(form.elements.role.value) }], p_decision: 'save' });
      await X.reload(); X.toast('Linked.');
    } });
}

// ---------------------------------------------------------------- email as secure links
function sendDialog(ids, ctx) {
  const list = ids.map(fileById).filter((f) => f && f.status === 'Active' && f.confidentiality !== 'Restricted');
  if (!list.length) return X.toast('Only Active files that are not Restricted can be emailed.');
  const s = S();
  // people the files are linked to, and everyone at the linked companies
  const cos = new Set(), people = new Map();
  const addContact = (c) => { if (!c || c.do_not_contact) return; [c.company_email, c.personal_email].filter(Boolean).forEach((e) => people.set(e.toLowerCase(), [e, `${X.fullName(c)} <${e}>`, c.id])); };
  const scan = (kind, rid) => {
    if (kind === 'company') cos.add(rid); else if (kind === 'contact') addContact(X.contact(rid));
    else { const r = { proposal: s.proposals, agreement: s.agreements, engagement: s.engagements, invoice: s.invoices, deliverable: s.deliverables }[kind]?.find((x) => x.id === rid); if (r?.company_id) cos.add(r.company_id); if (r?.contact_id) addContact(X.contact(r.contact_id)); }
  };
  if (ctx) { const [k, i] = ctx.split(':'); scan(k, i); }
  list.forEach((f) => linksOf(f.id).forEach((l) => { const k = kindOf(l); scan(k, l[`${k}_id`]); }));
  cos.forEach((co) => s.links.filter((l) => l.company_id === co && !l.ended_on).forEach((l) => addContact(X.contact(l.contact_id))));
  const conf = list.filter((f) => f.confidentiality === 'Confidential');
  X.dialog({ title: `Email ${list.length === 1 ? 'a file' : `${list.length} files`}`, action: 'Queue email', wide: true,
    body: `<p class="small mute">Each file goes as a secure download link that stops working after ${LINK_DAYS} days. The email is sent from your Gmail and is logged on the recipient's timeline.</p>
      <ul>${list.map((f) => `<li>${X.esc(f.title)} <span class="small mute">(${X.esc(f.file_name)}, ${size(f.size_bytes)}${f.confidentiality === 'Confidential' ? ', Confidential' : ''})</span></li>`).join('')}</ul>
      <label>To<input name="to" type="email" list="fpeople" required autocomplete="off" value="${X.esc(people.size === 1 ? [...people.values()][0][0] : '')}"></label><datalist id="fpeople">${[...people.values()].map(([e, l]) => `<option value="${X.esc(e)}">${X.esc(l)}</option>`).join('')}</datalist>
      <label>Subject<input name="subject" required value="${X.esc(list.length === 1 ? list[0].title : 'Documents from Griffin Consulting')}"></label>
      <label>Message<textarea name="note" rows="4">Attached below are the documents you requested.</textarea></label>
      ${conf.length ? `<label class="check"><input type="checkbox" name="ok" required>I confirm this recipient may receive the confidential ${conf.length === 1 ? 'file' : 'files'}: ${X.esc(conf.map((f) => f.title).join(', '))}</label>` : ''}`,
    async onSave(form) {
      const el = form.elements, to = el.to.value.trim(), who = people.get(to.toLowerCase());
      const until = new Date(Date.now() + LINK_DAYS * 864e5);
      const urls = [];
      for (const f of list) urls.push(`${f.title} (${f.file_name})\n${await X.api.fileUrl(f.file_path, LINK_DAYS * 86400, f.file_name)}`);
      const coId = who ? (s.links.find((l) => l.contact_id === who[2] && !l.ended_on)?.company_id || null) : ([...cos][0] || null);
      const body = `${X.tidy(el.note.value) ? el.note.value.trim() + '\n\n' : ''}${urls.join('\n\n')}\n\nThese links work until ${until.toLocaleDateString([], { month: 'long', day: 'numeric', year: 'numeric' })}. Reply to this email if you need them sent again.\n\nGriffin Consulting`;
      const ob = await X.api.insert('crm_outbox', { to_email: to, subject: el.subject.value.trim(), body, contact_id: who?.[2] || null, company_id: coId });
      await X.api.insert('crm_file_sends', { file_ids: list.map((f) => f.id), outbox_id: ob.id, to_email: to, contact_id: who?.[2] || null, company_id: coId, links_expire_at: until.toISOString() });
      ui.sel.clear(); await X.reload(); X.toast('Queued in the outbox. It sends from your Gmail within a few minutes.');
    } });
}

// ---------------------------------------------------------------- Settings: document types
export function typesCard() {
  return `<section class="card stack"><h2>Document types</h2><p class="mute">The list on the indexing screen. A type that needs review goes to another partner before it is Active. A type that tracks expiry needs an expiration date, and Home warns 30 days before.</p>
    <div class="table" style="border:1px solid var(--line);border-radius:8px"><table><thead><tr><th>Type</th><th class="hide-s">Group</th><th>Review</th><th>Expiry</th><th class="hide-s">Default</th><th>In use</th><th></th></tr></thead><tbody>
    ${types().slice().sort((a, b) => a.sort - b.sort).map((t) => `<tr${t.active ? '' : ' class="mute"'}><td>${X.esc(t.name)}</td><td class="hide-s small">${X.esc(t.category)}</td><td>${t.needs_review ? 'Yes' : 'No'}</td><td>${t.tracks_expiry ? 'Yes' : 'No'}</td><td class="hide-s small">${X.esc(t.default_confidentiality)}</td><td>${t.active ? 'Yes' : 'No'}</td><td><button class="btn sm" data-dtedit="${X.esc(t.code)}">Edit</button></td></tr>`).join('')}</tbody></table></div>
    <div class="row"><button class="btn sm" data-dtedit="">Add a document type</button></div></section>`;
}
function typeDialog(code) {
  const t = code ? typeOf(code) : { name: '', category: '', needs_review: false, tracks_expiry: false, default_confidentiality: 'Internal', hint: '', active: true };
  const cats = [...new Set(types().map((x) => x.category))];
  X.dialog({ title: code ? 'Edit document type' : 'Add a document type',
    body: `<label>Name<input name="name" required maxlength="80" value="${X.esc(t.name)}"></label><label>Group<input name="category" list="dtcats" required value="${X.esc(t.category)}"></label><datalist id="dtcats">${cats.map((c) => `<option value="${X.esc(c)}">`).join('')}</datalist>
      <label class="check"><input type="checkbox" name="needs_review"${t.needs_review ? ' checked' : ''}>Another partner reviews it before it is Active</label>
      <label class="check"><input type="checkbox" name="tracks_expiry"${t.tracks_expiry ? ' checked' : ''}>Needs an expiration date, with a warning 30 days before</label>
      <label>Default confidentiality<select name="conf">${X.options(CONF, t.default_confidentiality)}</select></label>
      <label>Hint for the person indexing<input name="hint" value="${X.esc(t.hint || '')}" maxlength="200"></label>
      ${code ? `<label class="check"><input type="checkbox" name="active"${t.active ? ' checked' : ''}>In use (turn off to hide it from the list; files already indexed keep it)</label>` : ''}`,
    async onSave(form) {
      const el = form.elements, row = { name: el.name.value.trim(), category: el.category.value.trim(), needs_review: el.needs_review.checked, tracks_expiry: el.tracks_expiry.checked, default_confidentiality: el.conf.value, hint: X.tidy(el.hint.value) };
      if (code) await X.api.updateWhere('crm_doc_types', 'code', code, { ...row, active: el.active.checked });
      else {
        const slug = row.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30) || 'type';
        let c = slug, n = 2; while (typeOf(c)) c = `${slug}_${n++}`;
        await X.api.insert('crm_doc_types', { code: c, ...row, sort: 800 + types().length });
      }
      await X.reload(); X.toast('Document types saved.');
    } });
}

// ---------------------------------------------------------------- events
export function onClick(b, d, page, id) {
  if (d.ftab) { ui.tab = d.ftab; X.render(); return true; }
  if (d.fgo) { focusStatus(d.fgo); X.go('documents'); return true; }
  if (d.fstatus) { ui.status = d.fstatus; X.render(); return true; }
  if ('fupload' in d) { const [k, i] = (d.fupload || '').split(':'); uploadDialog(k ? { kind: k, id: i } : {}); return true; }
  if (d.docversion) { uploadDialog({ supersedes: d.docversion }); return true; }
  if (d.flink) { const [k, i] = d.flink.split(':'); linkExisting(k, i); return true; }
  if (d.fsend) { sendDialog(d.fsend.split(','), d.fctx); return true; }
  if ('fclear' in d) { ui.sel.clear(); X.render(); return true; }
  if (d.fopen) { const f = fileById(d.fopen), w = window.open('', '_blank'); X.attempt(async () => { const u = await X.api.fileUrl(f.file_path, 300, f.file_name); if (w) w.location = u; }, b).then((k) => { if (!k) w?.close(); }); return true; }
  if (page !== 'file') return false;
  const form = document.querySelector('[data-fileform]');
  if ('fladd' in d) { const dr = readForm(form); const blank = dr.links.findIndex((l) => !l.id); if (blank >= 0) dr.links[blank].kind = d.fladd || 'company'; else dr.links.push({ kind: d.fladd || 'company', id: '', role: '' }); X.render(); document.querySelector(`[data-flrec="${blank >= 0 ? blank : dr.links.length - 1}"]`)?.focus(); return true; }
  if (d.flrm) { const dr = readForm(form); dr.links.splice(Number(d.flrm), 1); X.render(); return true; }
  if (d.docsave) { X.attempt(() => saveIndex(form, d.docsave), b); return true; }
  if (d.fdecide) {
    const f = fileById(id);
    if (d.fdecide === 'approve') X.attempt(async () => { const r = await X.api.rpc('crm_file_decide', { p_id: id, p_approve: true, p_note: null }); await X.reload(); X.toast(r === 'Active' ? 'Approved. Everyone has approved, so the file is Active.' : 'Approved. Waiting for the other approvers.'); }, b);
    else X.dialog({ title: 'Return with a comment', action: 'Return', body: `<label>What needs to change<textarea name="note" rows="3" required></textarea></label><p class="small mute">${X.esc(f.title)} goes back to Needs indexing with your comment, and any other approvals still waiting are cancelled.</p>`,
      async onSave(fm) { await X.api.rpc('crm_file_decide', { p_id: id, p_approve: false, p_note: fm.elements.note.value.trim() }); await X.reload(); X.toast('Returned to indexing.'); } });
    return true;
  }
  if ('fappr' in d) { requestDialog(fileById(id)); return true; }
  if ('fapprx' in d) { X.confirmBox('Withdraw the request', 'Cancel the approvals still waiting? The file goes back to Active if it was approved before or does not need approval; otherwise back to Needs indexing.', 'Withdraw', async () => { const s2 = await X.api.rpc('crm_file_cancel_approval', { p_id: id }); await X.reload(); X.toast(`Request withdrawn. The file is ${s2 === 'Active' ? 'Active' : 'back in Needs indexing'}.`); }); return true; }
  if (d.fstat) { X.attempt(async () => { const s = await X.api.rpc('crm_file_status', { p_id: id, p_action: d.fstat }); delete ui.draft[id]; await X.reload(); X.toast(`The file is now ${(STATUS_LABEL[s] || s).toLowerCase()}.`); }, b); return true; }
  if ('fdelete' in d) {
    const f = fileById(id);
    X.confirmBox('Delete file', `Delete ${f.file_name}? The file and its index are removed for good.`, 'Delete', async () => {
      const path = await X.api.rpc('crm_file_delete', { p_id: id }); await X.api.removeFile(path).catch(() => {});
      delete ui.draft[id]; await X.reload(); X.go('documents'); X.toast('File deleted.');
    });
    return true;
  }
  return false;
}
export function onSettingsClick(b, d) { if ('dtedit' in d) { typeDialog(d.dtedit); return true; } return false; }
export function onChange(t) {
  if (t.closest('[data-ffilter]') && t.name === 'type') { ui.type = t.value; X.render(); return true; }
  if (t.dataset.fsel) { if (t.checked) ui.sel.add(t.dataset.fsel); else ui.sel.delete(t.dataset.fsel); X.render(); return true; }
  const form = t.closest('[data-fileform]'); if (!form) return false;
  if (t.name === 'confidentiality') ui.draft[form.dataset.fileform]._confTouched = true;
  if ('ftype' in t.dataset || t.dataset.flkind !== undefined || t.name === 'decision' || t.name === 'supersedes') {
    const d = readForm(form);
    if (t.dataset.flkind !== undefined) d.links[Number(t.dataset.flkind)].id = '';
    if ('ftype' in t.dataset) { const ty = typeOf(t.value); if (ty && !d._confTouched) d.confidentiality = ty.default_confidentiality; }
    X.render(); return true;
  }
  readForm(form); return true;
}
export function onInput(t) {
  if (t.closest('[data-ffilter]') && t.name === 'q') { ui.q = t.value; const pos = t.selectionStart; X.render(); const n = document.querySelector('[data-ffilter] [name=q]'); n?.focus(); n?.setSelectionRange(pos, pos); return true; }
  const form = t.closest('[data-fileform]'); if (form) { readForm(form); return false; }
  return false;
}
export const dirty = () => !!document.querySelector('[data-fileform]') && Object.keys(ui.draft).length > 0;
export function focusStatus(s) { ui.tab = 'files'; ui.status = s; }

// after each render: load the preview and wire the drop zone
export async function afterRender() {
  const box = document.querySelector('[data-fprev]');
  if (box) {
    const f = fileById(box.dataset.fprev);
    try {
      if (/^image\//.test(f.mime_type || '') && !/tiff|heic/.test(f.mime_type)) { const u = await X.api.fileUrl(f.file_path, 600); if (box.isConnected) box.innerHTML = `<img src="${X.esc(u)}" alt="Preview of ${X.esc(f.file_name)}">`; }
      else if (f.mime_type === 'application/pdf') { const u = await X.api.fileUrl(f.file_path, 600); if (box.isConnected) box.innerHTML = `<iframe src="${X.esc(u)}" title="Preview of ${X.esc(f.file_name)}"></iframe>`; }
      else box.innerHTML = '<p class="mute small">No preview for this kind of file. Use Open or download.</p>';
    } catch { box.innerHTML = '<p class="mute small">The preview could not load. Use Open or download.</p>'; }
  }
  const drop = document.querySelector('[data-fdrop]');
  if (drop && !drop.dataset.wired) {
    drop.dataset.wired = '1';
    const pick = () => uploadDialog();
    drop.onclick = pick; drop.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } };
    drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); const list = [...e.dataTransfer.files]; if (list.length) X.attempt(() => upload(list)); };
  }
}
