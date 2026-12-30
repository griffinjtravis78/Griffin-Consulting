// Griffin Consulting Workspace
import { api } from './api.js?v=2';

// ---------------------------------------------------------------- lists used across the app
const STATUSES = ['New', 'Attempted', 'Contacted', 'Qualified', 'Proposal Sent', 'Negotiating', 'Customer', 'Nurture', 'Lost', 'Past Customer'];
const SOURCES = ['Website', 'Referral', 'Networking', 'LinkedIn', 'Cold outreach', 'Government bid', 'Event', 'Past client', 'Other'];
const TYPES = { comment: 'Comment', call: 'Call', email: 'Email', text: 'Text', fax: 'Fax', meeting: 'Meeting', status: 'Status', link: 'Link' };
const COMPANY_FIELDS = [['name', 'Company name', 'required'], ['street', 'Street address'], ['city', 'City'], ['state', 'State'], ['zip', 'Zip'],
  ['phone', 'Company phone', 'tel'], ['fax', 'Fax', 'tel'], ['website', 'Website'], ['email', 'Email', 'email']];
const CONTACT_FIELDS = [['first_name', 'First name', 'required'], ['last_name', 'Last name'], ['position', 'Position'], ['office_phone', 'Office number', 'tel'],
  ['company_mobile', 'Company mobile', 'tel'], ['personal_mobile', 'Personal mobile', 'tel'], ['company_fax', 'Company fax', 'tel'],
  ['company_email', 'Company email', 'email'], ['personal_email', 'Personal email', 'email']];
const PHONES = ['phone', 'fax', 'office_phone', 'company_mobile', 'personal_mobile', 'company_fax'];
const EMAILS = ['email', 'company_email', 'personal_email'];

// ---------------------------------------------------------------- small helpers
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const webUrl = (u) => { try { const x = new URL(/^https?:\/\//i.test(u) ? u : 'https://' + u); return x.href; } catch { return ''; } };
const digits = (v) => String(v ?? '').replace(/\D/g, '').slice(-10);
const tidy = (v) => (String(v ?? '').trim() || null);
const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localInput = (d = new Date()) => `${dayKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const when = (t) => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const day = (s) => { const [y, m, d] = s.split('-'); return new Date(y, m - 1, d).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }); };
const options = (list, sel, blank) => (blank !== undefined ? `<option value="">${esc(blank)}</option>` : '') +
  list.map((o) => { const [v, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}"${v === (sel ?? '') ? ' selected' : ''}>${esc(l)}</option>`; }).join('');
const prettyPhone = (v) => { const d = String(v ?? '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, ''); return d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` : v; };

function toast(msg, bad) {
  const d = document.createElement('div'); d.textContent = msg; if (bad) d.className = 'bad';
  const box = $('#toasts'); while (box.children.length > 2) box.firstChild.remove();
  box.append(d);
  setTimeout(() => d.remove(), bad ? 8000 : 3500);
}
const attempt = async (fn, btn) => {
  if (btn) btn.disabled = true;
  try { return (await fn()) ?? true; } catch (e) { toast(e.message || 'Something went wrong.', true); return false; } finally { if (btn) btn.disabled = false; }
};

// ---------------------------------------------------------------- state
const EMPTY = () => ({ staff: [], companies: [], contacts: [], links: [], outbox: [], leads: [], mailboxes: [], recent: [], rates: [], proposals: [], plines: [], deliverables: [], invoices: [], ilines: [], payments: [] });
let S = EMPTY();
let me = null;                 // my crm_staff row
const filt = { company: {}, contact: {}, pipe: 'company' };

const company = (id) => S.companies.find((c) => c.id === id);
const contact = (id) => S.contacts.find((c) => c.id === id);
const fullName = (c) => [c.first_name, c.last_name].filter(Boolean).join(' ');
const label = (kind, r) => (kind === 'company' ? r.name : fullName(r));
const staffName = (id) => S.staff.find((s) => s.user_id === id)?.name || (id ? 'Former staff' : 'System');
const openLinks = (key, id) => S.links.filter((l) => l[key] === id && !l.ended_on);
const companiesOf = (contactId) => openLinks('contact_id', contactId).map((l) => company(l.company_id)).filter(Boolean);
const table = (kind) => (kind === 'company' ? 'crm_companies' : 'crm_contacts');
const listOf = (kind) => (kind === 'company' ? S.companies : S.contacts);
// text to search in: every field, plus the full name as people type it
const hay = (kind, r) => (label(kind, r) + ' ' + Object.entries(r).filter(([k, v]) => v && !['image', 'id', 'owner'].includes(k) && !/_(at|by)$/.test(k)).map(([, v]) => v).join(' ')).toLowerCase();
const allRecords = () => [...S.companies.map((r) => ({ kind: 'company', r })), ...S.contacts.map((r) => ({ kind: 'contact', r }))].filter((x) => !x.r.archived);

function avatar(kind, r, big) {
  const cls = `ava${kind === 'contact' ? ' round' : ''}${big ? ' big' : ''}`;
  if (r.image) return `<img class="${cls}" src="${esc(r.image)}" alt="">`;
  const words = label(kind, r).split(/\s+/);
  return `<span class="${cls}" aria-hidden="true">${esc((words[0]?.[0] || '') + (words[1]?.[0] || '')).toUpperCase()}</span>`;
}
const statusPill = (s) => `<span class="pill${s === 'Lost' ? ' bad' : ''}">${esc(s)}</span>`;
const lastContact = (r) => (r.last_contact_at ? `${esc(TYPES[r.last_contact_type])} ${r.last_contact_dir === 'in' ? 'received' : ''} ${esc(when(r.last_contact_at))}, ${esc(staffName(r.last_contact_by))}` : 'Never contacted');
const followUp = (r) => (r.follow_up ? `<span class="${r.follow_up < dayKey() ? 'late' : ''}">${esc(day(r.follow_up))}</span>` : '<span class="mute">None</span>');

// ---------------------------------------------------------------- dialogs
let dialogOpen = false;
function dialog({ title, body, action = 'Save', danger, wide, onSave, after }) {
  const back = document.activeElement;
  const root = $('#dialog-root');
  root.innerHTML = `<div class="veil"><form class="dlg" role="dialog" aria-modal="true" aria-label="${esc(title)}" novalidate${wide ? '' : ' style="width:min(560px,100%)"'}>
    <header><h2>${esc(title)}</h2><button type="button" class="btn sm" data-x>Close</button></header><div class="in stack">${body}</div>
    <footer><button type="button" class="btn" data-x>${onSave ? 'Cancel' : 'Done'}</button>${onSave ? `<button class="btn ${danger ? 'bad' : 'gold'}">${esc(action)}</button>` : ''}</footer></form></div>`;
  dialogOpen = true;
  const form = $('form', root);
  const close = () => { root.innerHTML = ''; dialogOpen = false; back?.focus?.(); };
  $$('[data-x]', form).forEach((b) => { b.onclick = close; });
  form.onkeydown = (e) => {
    if (e.key === 'Escape') close();
    if (e.key !== 'Tab') return;
    const f = $$('a[href],button,input,select,textarea', form).filter((x) => !x.disabled && x.offsetParent);
    if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f.at(-1).focus(); }
    else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus(); }
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (!onSave) return close();
    const bad = $$('input,select,textarea', form).find((x) => !x.checkValidity());
    if (bad) { bad.focus(); return toast(`${bad.closest('label')?.firstChild.textContent.trim() || 'This field'}: ${bad.validationMessage}`, true); }
    const btn = e.submitter || $('footer .btn:last-child', form);
    const done = await attempt(() => onSave(form), btn);
    if (done && done !== 'stay') close();
  };
  after?.(form, close);
  ($('[autofocus]', form) || $('.in input,.in select,.in textarea', form) || $('footer .btn', form)).focus();
  return close;
}
const confirmBox = (title, text, action, fn) => dialog({ title, body: `<p>${esc(text)}</p>`, action, onSave: fn });

// ---------------------------------------------------------------- images: shrunk in the browser to a small square
async function shrink(file, kind) {
  if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) throw new Error('Use a JPG, PNG or WebP image.');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('That image could not be read.')); i.src = url; });
    const cv = document.createElement('canvas'); cv.width = cv.height = 256;
    const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 256);
    // logos fit inside the square; photos fill it
    const k = Math[kind === 'company' ? 'min' : 'max'](256 / img.width, 256 / img.height);
    g.drawImage(img, (256 - img.width * k) / 2, (256 - img.height * k) / 2, img.width * k, img.height * k);
    return cv.toDataURL('image/jpeg', 0.85);
  } finally { URL.revokeObjectURL(url); }
}

// ---------------------------------------------------------------- add / edit a company or contact
function duplicates(kind, row, id) {
  const mails = EMAILS.map((k) => row[k]?.toLowerCase()).filter(Boolean);
  const phones = (kind === 'company' ? ['phone'] : ['company_mobile', 'personal_mobile']).map((k) => digits(row[k])).filter((d) => d.length === 10);
  const name = label(kind, row).toLowerCase();
  return listOf(kind).filter((r) => r.id !== id && ((label(kind, r).toLowerCase() === name)
    || EMAILS.some((k) => r[k] && mails.includes(r[k].toLowerCase()))
    || (kind === 'company' ? ['phone'] : ['company_mobile', 'personal_mobile']).some((k) => phones.includes(digits(r[k])))));
}

function editRecord(kind, r = {}, then) {
  const isNew = !r.id;
  let image = r.image || null, warned = false;
  const fields = (kind === 'company' ? COMPANY_FIELDS : CONTACT_FIELDS).map(([k, l, t]) =>
    `<label${k === 'name' || k === 'street' ? ' class="wide"' : ''}>${l}<input name="${k}" value="${esc(r[k])}" ${t === 'required' ? 'required' : t ? `type="${t}"` : ''}></label>`).join('');
  dialog({
    title: isNew ? `New ${kind}` : `Edit ${label(kind, r)}`, wide: true,
    body: `<div class="row"><span data-pic>${avatar(kind, { ...r, name: r.name || '?', first_name: r.first_name || '?' }, true)}</span>
        <label>${kind === 'company' ? 'Logo' : 'Photo'} (one image)<input type="file" name="pic" accept="image/jpeg,image/png,image/webp,image/gif"></label>
        <button type="button" class="link" data-nopic>Remove image</button></div>
      <div class="two">${fields}
      ${kind === 'contact' && isNew ? `<label class="wide">Attach to company<select name="_company">${options(S.companies.filter((c) => !c.archived).map((c) => [c.id, c.name]), r._company, 'Not attached')}</select></label>` : ''}
      <label>Status<select name="status">${options(STATUSES, r.status || 'New')}</select></label>
      <label>Owner<select name="owner">${options(S.staff.filter((s) => s.active).map((s) => [s.user_id, s.name]), r.owner ?? (isNew ? me.user_id : ''), 'Unassigned')}</select></label>
      <label data-lost class="wide">Reason lost<input name="lost_reason" value="${esc(r.lost_reason)}"></label>
      <label>Lead source<select name="source">${options([...new Set([...SOURCES, r.source].filter(Boolean))], r.source, 'Not set')}</select></label>
      <label>Tags, separated by commas<input name="tags" value="${esc((r.tags || []).join(', '))}"></label>
      <label>Next follow-up<input type="date" name="follow_up" value="${esc(r.follow_up)}"></label>
      <label>Follow-up note<input name="follow_up_note" value="${esc(r.follow_up_note)}"></label>
      ${kind === 'contact' ? `<label>Preferred contact method<select name="preferred_method">${options(['Call', 'Email', 'Text', 'Fax'], r.preferred_method, 'No preference')}</select></label>
      <label>How and when they agreed to texts<input name="text_consent_note" value="${esc(r.text_consent_note)}" placeholder="Verbally, on our Jan 5 call"></label>
      <label class="check"><input type="checkbox" name="text_consent"${r.text_consent ? ' checked' : ''}>Agreed to receive texts</label>` : ''}
      <label class="check"><input type="checkbox" name="do_not_contact"${r.do_not_contact ? ' checked' : ''}>Do not contact</label></div>
      <p class="err" data-dup hidden></p>`,
    after(form) {
      const lost = () => { $('[data-lost]', form).hidden = form.status.value !== 'Lost'; }; lost(); form.status.onchange = lost;
      const show = () => { $('[data-pic]', form).innerHTML = avatar(kind, { name: form.name?.value || '?', first_name: form.elements.first_name?.value || '?', image }, true); };
      form.pic.onchange = () => form.pic.files[0] && attempt(async () => { image = await shrink(form.pic.files[0], kind); show(); });
      $('[data-nopic]', form).onclick = () => { image = null; form.pic.value = ''; show(); };
    },
    async onSave(form) {
      const f = Object.fromEntries(new FormData(form)); const row = { image };
      (kind === 'company' ? COMPANY_FIELDS : CONTACT_FIELDS).forEach(([k]) => { row[k] = PHONES.includes(k) ? tidy(prettyPhone(tidy(f[k]))) : tidy(f[k]); });
      ['source', 'follow_up', 'follow_up_note', 'owner', 'lost_reason', ...(kind === 'contact' ? ['preferred_method', 'text_consent_note'] : [])].forEach((k) => { row[k] = tidy(f[k]); });
      if (f.status !== 'Lost') row.lost_reason = null;
      row.status = f.status; row.tags = [...new Set(f.tags.split(',').map((t) => t.trim()).filter(Boolean))];
      row.do_not_contact = form.do_not_contact.checked; if (kind === 'contact') row.text_consent = form.text_consent.checked;
      const dup = duplicates(kind, row, r.id);
      if (dup.length && !warned) {
        warned = true; const p = $('[data-dup]', form); p.hidden = false;
        p.textContent = `Possible duplicate of ${dup.slice(0, 3).map((d) => label(kind, d)).join(', ')}. Save again to keep it anyway.`;
        p.scrollIntoView({ block: 'nearest' }); return 'stay';
      }
      const saved = isNew ? await api.insert(table(kind), row) : await api.update(table(kind), r.id, row);
      if (isNew && f._company) await api.insert('crm_affiliations', { contact_id: saved.id, company_id: f._company, title: row.position });
      await then?.(saved);
      await reload(); toast(isNew ? `${label(kind, saved)} added.` : 'Changes saved.');
      if (isNew) go(`${kind}-${saved.id}`);
    },
  });
}

// ---------------------------------------------------------------- attach / detach
function attach(kind, id) {
  const other = kind === 'company' ? 'contact' : 'company';
  const taken = new Set(openLinks(`${kind}_id`, id).map((l) => l[`${other}_id`]));
  const list = listOf(other).filter((r) => !r.archived && !taken.has(r.id));
  if (!list.length) return toast(`There is no other ${other} to attach yet.`);
  dialog({
    title: `Attach a ${other}`, action: 'Attach',
    body: `<label>${other === 'company' ? 'Company' : 'Contact'}<select name="other" required>${options(list.map((r) => [r.id, label(other, r)]), '', 'Choose…')}</select></label>
      <label>Title at this company<input name="title"></label><label>Start date<input type="date" name="start" value="${dayKey()}" required></label>`,
    async onSave(f) {
      await api.insert('crm_affiliations', { [`${kind}_id`]: id, [`${other}_id`]: f.other.value, title: tidy(f.elements.title.value), started_on: f.start.value });
      await reload(); toast('Attached.');
    },
  });
}
const detach = (l) => confirmBox('Detach', `Detach ${fullName(contact(l.contact_id))} from ${company(l.company_id).name}? Both records and their history are kept.`, 'Detach', async () => {
  await api.update('crm_affiliations', l.id, { ended_on: dayKey() }); await reload(); toast('Detached.');
});

// ---------------------------------------------------------------- pages
const nav = () => {
  const due = allRecords().filter((x) => x.r.follow_up && x.r.follow_up <= dayKey()).length;
  const inbox = S.leads.length + S.outbox.length;
  const review = S.proposals.filter((p) => p.status === 'In review').length, late = S.invoices.filter(overdue).length;
  const waiting = S.deliverables.filter((d) => d.status === 'Submitted' && d.review_due < dayKey()).length;
  return [['home', 'Home', due], ['companies', 'Companies'], ['contacts', 'Contacts'], ['pipeline', 'Pipeline'], ['proposals', 'Proposals', review], ['deliverables', 'Deliverables', waiting],
    ['invoices', 'Invoices', late], ['inbox', 'Leads and outbox', inbox], ['settings', 'Settings']];
};
const go = (h) => { if (location.hash === '#' + h) render(); else location.hash = h; };
const route = () => { const h = location.hash.slice(1) || 'home'; const m = /^(company|contact|proposal|invoice|deliverable)-(.+)$/.exec(h); return m ? { page: m[1], id: m[2] } : { page: h }; };

const PAGES = {
  home() {
    const recs = allRecords(), today = dayKey();
    const due = recs.filter((x) => x.r.follow_up && x.r.follow_up <= today).sort((a, b) => (a.r.follow_up < b.r.follow_up ? -1 : 1));
    const soon = recs.filter((x) => x.r.follow_up > today).sort((a, b) => (a.r.follow_up < b.r.follow_up ? -1 : 1)).slice(0, 6);
    const quiet = recs.filter((x) => ['New', 'Attempted', 'Contacted', 'Qualified', 'Proposal Sent', 'Negotiating'].includes(x.r.status) && !x.r.follow_up && !x.r.do_not_contact
      && (!x.r.last_contact_at || Date.now() - new Date(x.r.last_contact_at) > 14 * 864e5)).slice(0, 6);
    const line = (x, extra) => `<div class="item">${avatar(x.kind, x.r)}<div><a class="who" href="#${x.kind}-${x.r.id}">${esc(label(x.kind, x.r))}</a><span class="small mute">${extra}</span></div>${statusPill(x.r.status)}</div>`;
    const count = (s) => recs.filter((x) => x.r.status === s).length;
    return `<div class="head"><h1>Welcome, ${esc(me.name.split(' ')[0])}</h1><span class="right row"><button class="btn gold" data-new="company">New company</button><button class="btn" data-new="contact">New contact</button></span></div>
    <div class="stages">${STATUSES.slice(0, 7).map((s) => `<a href="#pipeline"><b>${count(s)}</b><span>${s}</span></a>`).join('')}</div>
    ${(() => { const rv = S.proposals.filter((p) => p.status === 'In review' && (staffCount() < 2 || (p.updated_by || p.created_by) !== me.user_id)), od = S.invoices.filter(overdue), out = S.invoices.filter((i) => ['Issued', 'Partially paid'].includes(i.status)).reduce((a, i) => a + Number(i.balance), 0);
      return rv.length || od.length || out ? `<p class="demo">${rv.length ? `${rv.length} ${rv.length === 1 ? 'proposal needs' : 'proposals need'} your approval. <a href="#proposals">Review</a>. ` : ''}${out ? `Outstanding invoices: ${money(out)}${od.length ? `, ${od.length} overdue` : ''}. <a href="#invoices">Invoices</a>` : ''}</p>` : ''; })()}
    ${S.leads.length ? `<p class="demo">${S.leads.length} new website ${S.leads.length === 1 ? 'lead' : 'leads'} waiting. <a href="#inbox">Review</a></p>` : ''}
    <div class="home"><div class="stack"><section class="card"><h2>Follow-ups due</h2>${due.map((x) => line(x, `<span class="${x.r.follow_up < today ? 'late' : ''}">${day(x.r.follow_up)}</span> ${esc(x.r.follow_up_note)}`)).join('') || '<p class="empty">Nothing due today.</p>'}</section>
      ${soon.length ? `<section class="card"><h2>Coming up</h2>${soon.map((x) => line(x, `${day(x.r.follow_up)} ${esc(x.r.follow_up_note)}`)).join('')}</section>` : ''}
      ${quiet.length ? `<section class="card"><h2>No contact in 14 days, no follow-up set</h2>${quiet.map((x) => line(x, lastContact(x.r))).join('')}</section>` : ''}</div>
      <section><h2 style="margin-bottom:10px">Recent activity</h2>${timelineHtml(S.recent, true)}</section></div>`;
  },

  companies: () => listPage('company'),
  contacts: () => listPage('contact'),

  pipeline() {
    const recs = listOf(filt.pipe).filter((r) => !r.archived);
    return `<div class="head"><h1>Pipeline</h1><div class="tabs right" style="margin:0">${[['company', 'Companies'], ['contact', 'Contacts']].map(([k, l]) => `<button data-pipe="${k}" aria-pressed="${filt.pipe === k}">${l}</button>`).join('')}</div></div>
      <div class="board" tabindex="0" aria-label="Pipeline columns">${STATUSES.map((s) => { const col = recs.filter((r) => r.status === s); return `<section class="col"><h2>${s}<span class="mute">${col.length}</span></h2>${col.map((r) => `<div class="tile">
        <a class="who" href="#${filt.pipe}-${r.id}">${avatar(filt.pipe, r)}<span>${esc(label(filt.pipe, r))}</span></a><span class="small mute">Follow-up: ${followUp(r)}</span>
        <select data-status="${filt.pipe}:${r.id}" aria-label="Status of ${esc(label(filt.pipe, r))}">${options(STATUSES, r.status)}</select></div>`).join('')}</section>`; }).join('')}</div>`;
  },

  inbox() {
    const LOST = { queued: 'Waiting to send', sending: 'Sending', error: 'Not sent' };
    return `<div class="head"><h1>Leads and outbox</h1></div><div class="stack">
      <section class="card"><h2>Website leads</h2>${S.leads.map((l) => { const f = l.fields || {}; return `<div class="item" style="align-items:flex-start"><div><b>${esc([f.first_name, f.last_name].filter(Boolean).join(' ') || l.subject)}</b> <span class="mute small">${when(l.received_at)}</span>
        <p class="small">${esc([f.organization, f.email].filter(Boolean).join(', '))}</p>${f.services ? `<p class="small mute">${esc(f.services)}</p>` : ''}<p style="white-space:pre-wrap">${esc(f.message || (f.email ? '' : l.raw))}</p></div>
        <span class="row"><button class="btn gold sm" data-convert="${l.id}">Add to CRM</button><button class="btn sm" data-dismiss="${l.id}">Dismiss</button></span></div>`; }).join('') || '<p class="empty">No new leads. Contact form submissions from griffinconsult.solutions appear here once Gmail is connected.</p>'}</section>
      <section class="card"><h2>Outbox</h2>${S.outbox.map((o) => `<div class="item"><div><b>${esc(o.subject)}</b><p class="small mute">To ${esc(o.to_email)}, from ${esc(staffName(o.sender))}, ${when(o.created_at)}</p>${o.error ? `<p class="small late">${esc(o.error)}</p>` : ''}
        ${o.status === 'sending' && Date.now() - new Date(o.created_at) > 36e5 ? '<p class="small late">Check your Gmail Sent folder before writing this one again.</p>' : ''}</div>
        <span class="pill${o.status === 'error' ? ' bad' : ''}">${LOST[o.status]}</span>${o.sender === me.user_id && (o.status !== 'sending' || Date.now() - new Date(o.created_at) > 36e5) ? `<button class="btn sm" data-cancel="${o.id}">Remove</button>` : ''}</div>`).join('') || '<p class="empty">Nothing waiting to send.</p>'}</section></div>`;
  },

  settings() {
    const box = S.mailboxes.find((m) => m.user_id === me.user_id);
    return `<div class="head"><h1>Settings</h1></div><div class="stack">
      <section class="card stack"><h2>Your Gmail</h2><p>${box ? (box.last_sync ? `Connected. Last checked ${when(box.last_sync)}.` : 'Key created. Waiting for the first check from your Gmail.') : 'Not connected.'}</p>
        <p class="mute">Once connected, emails to and from anyone in the CRM appear on their timeline for all staff. Everything else in your mailbox is ignored.</p>
        <div class="row"><button class="btn gold" data-connect>${box ? 'Reconnect' : 'Connect my Gmail'}</button>${box ? '<button class="btn bad" data-disconnect>Disconnect</button>' : ''}</div></section>
      <section class="card stack"><h2>Staff</h2><div>${S.staff.filter((s) => s.active).map((s) => { const m = S.mailboxes.find((x) => x.user_id === s.user_id); return `<div class="item"><div><b>${esc(s.name)}</b><p class="small mute">${esc(s.email)}</p></div><span class="pill">${m?.last_sync ? 'Gmail connected' : 'Gmail not connected'}</span></div>`; }).join('')}</div>
        <p class="mute">A super admin manages access in the <a href="../academy/console.html">Griffin Academy Console</a>, under Workspace access.</p></section>
      <section class="card stack"><h2>Rate card</h2><p class="mute">From the Griffin Consulting pricing guide. Every proposal and invoice line is hours times an hourly rate; a rate outside the range needs a written reason.</p>
        <div class="table" style="border:1px solid var(--line);border-radius:8px"><table><thead><tr><th>Service</th><th>Phase</th><th class="num">Standard rate</th><th class="hide-s">Range</th><th class="hide-s">Typical hours</th></tr></thead><tbody>${S.rates.map((r) => `<tr><td>${esc(r.service)}</td><td>${esc(r.phase)}</td><td class="num">${money(r.default_rate)}/hr</td><td class="hide-s">${money(r.min_rate)} to ${money(r.max_rate)}</td><td class="hide-s small">${esc(r.typical_hours)}</td></tr>`).join('')}</tbody></table></div></section>
      <section class="card stack"><h2>Import and export</h2><p class="mute">Import a CSV file from Excel or Google Sheets. Save a full backup regularly: the free plan does not keep downloadable backups for you.</p>
        <div class="row"><button class="btn" data-import="company">Import companies</button><button class="btn" data-import="contact">Import contacts</button><button class="btn" data-csv="company">Export companies</button><button class="btn" data-csv="contact">Export contacts</button><button class="btn gold" data-backup>Save full backup</button></div></section></div>`;
  },

  company: (id) => recordPage('company', id),
  contact: (id) => recordPage('contact', id),
  proposals: () => docList('proposals'),
  invoices: () => docList('invoices'),
  deliverables: () => docList('deliverables'),
  proposal: (id) => proposalPage(id),
  invoice: (id) => invoicePage(id),
  deliverable: (id) => deliverablePage(id),
};

function filtered(kind) {
  const f = filt[kind], q = (f.q || '').toLowerCase();
  return listOf(kind).filter((r) => !!r.archived === !!f.archived && (!f.status || r.status === f.status) && (!f.owner || r.owner === f.owner) && (!f.tag || r.tags.includes(f.tag))
    && (!q || hay(kind, r).includes(q) || (kind === 'contact' && companiesOf(r.id).some((c) => c.name.toLowerCase().includes(q)))));
}
function listPage(kind) {
  const f = filt[kind], tags = [...new Set(listOf(kind).flatMap((r) => r.tags))].sort();
  return `<div class="head"><h1>${kind === 'company' ? 'Companies' : 'Contacts'}</h1><button class="btn gold right" data-new="${kind}">New ${kind}</button></div>
    <div class="filters" data-filters="${kind}"><input name="q" value="${esc(f.q)}" placeholder="Filter this list" aria-label="Filter this list">
      <select name="status" aria-label="Status">${options(STATUSES, f.status, 'Any status')}</select><select name="owner" aria-label="Owner">${options(S.staff.filter((s) => s.active).map((s) => [s.user_id, s.name]), f.owner, 'Any owner')}</select>
      <select name="tag" aria-label="Tag">${options(tags, f.tag, 'Any tag')}</select><label class="check"><input type="checkbox" name="archived"${f.archived ? ' checked' : ''}>Archived</label></div>
    <div class="card table" data-rows>${rows(kind)}</div>`;
}
function rows(kind) {
  const list = filtered(kind);
  if (!list.length) return `<p class="empty">${listOf(kind).length ? 'Nothing matches these filters.' : `No ${kind === 'company' ? 'companies' : 'contacts'} yet. Add one, or import a list from Settings.`}</p>`;
  return `<table><thead><tr><th>Name</th><th class="hide-s">${kind === 'company' ? 'Location' : 'Company'}</th><th>Status</th><th class="hide-s">Last contact</th><th>Follow-up</th></tr></thead><tbody>${list.slice(0, 300).map((r) => `<tr>
    <td><a class="who" href="#${kind}-${r.id}">${avatar(kind, r)}<span>${esc(label(kind, r))}${r.position ? `<br><span class="small mute">${esc(r.position)}</span>` : ''}</span></a></td>
    <td class="hide-s">${kind === 'company' ? esc([r.city, r.state].filter(Boolean).join(', ')) : companiesOf(r.id).map((c) => `<a href="#company-${c.id}">${esc(c.name)}</a>`).join(', ')}</td>
    <td>${statusPill(r.status)}${r.do_not_contact ? ' <span class="pill bad">Do not contact</span>' : ''}</td><td class="hide-s small mute">${lastContact(r)}</td><td class="small">${followUp(r)}</td></tr>`).join('')}</tbody></table>${list.length > 300 ? '<p class="empty">Showing the first 300. Use the filters to narrow the list.</p>' : ''}`;
}

// ---------------------------------------------------------------- one record
let rec = { id: null, items: [], tab: 'comment', filter: '', limit: 200 };
function recordPage(kind, id) {
  const r = listOf(kind).find((x) => x.id === id);
  if (!r) return '<p class="empty">That record was not found.</p>';
  const other = kind === 'company' ? 'contact' : 'company';
  const links = openLinks(`${kind}_id`, id), past = S.links.filter((l) => l[`${kind}_id`] === id && l.ended_on);
  const show = (k, v) => (PHONES.includes(k) ? (/fax/.test(k) ? esc(v) : `<a href="tel:${esc(digits(v))}">${esc(v)}</a>`) : EMAILS.includes(k) ? esc(v) : k === 'website' && webUrl(v) ? `<a href="${esc(webUrl(v))}" target="_blank" rel="noopener">${esc(v)}</a>` : esc(v));
  const fields = (kind === 'company' ? COMPANY_FIELDS.slice(1) : CONTACT_FIELDS.slice(2)).map(([k, l]) => `<dt>${l}</dt><dd>${r[k] ? show(k, r[k]) : '<span class="mute">–</span>'}</dd>`).join('');
  const linkRow = (l) => { const o = listOf(other).find((x) => x.id === l[`${other}_id`]); return o ? `<div class="item">${avatar(other, o)}<div><a class="who" href="#${other}-${o.id}">${esc(label(other, o))}</a><span class="small mute">${esc(l.title || (other === 'contact' ? o.position : ''))} ${l.ended_on ? `${day(l.started_on)} to ${day(l.ended_on)}` : `since ${day(l.started_on)}`}</span></div>${l.ended_on ? '' : `<button class="btn sm" data-detach="${l.id}">Detach</button>`}</div>` : ''; };
  return `<div class="top">${avatar(kind, r, true)}<div class="info"><h1>${esc(label(kind, r))}</h1><p class="mute">${kind === 'contact' ? esc(r.position || '') : esc([r.city, r.state].filter(Boolean).join(', '))}</p>
      <div class="row">${r.do_not_contact ? '<span class="pill bad">Do not contact</span>' : ''}${r.archived ? '<span class="pill bad">Archived</span>' : ''}${r.tags.map((t) => `<span class="pill">${esc(t)}</span>`).join('')}</div>
      <p class="small"><b>Last contact:</b> ${lastContact(r)}</p></div>
      <div class="row"><label>Status<select data-status="${kind}:${id}">${options(STATUSES, r.status)}</select></label><button class="btn gold" data-edit>Edit</button><button class="btn" data-archive>${r.archived ? 'Restore' : 'Archive'}</button></div></div>
    <div class="rec"><div class="stack">
      <details class="card" open data-keep="info"><summary>Details</summary><dl>${fields}<dt>Owner</dt><dd>${esc(r.owner ? staffName(r.owner) : 'Unassigned')}</dd><dt>Lead source</dt><dd>${esc(r.source || '–')}</dd>${r.lost_reason ? `<dt>Reason lost</dt><dd>${esc(r.lost_reason)}</dd>` : ''}
        ${kind === 'contact' ? `<dt>Prefers</dt><dd>${esc(r.preferred_method || 'No preference')}</dd><dt>Texts allowed</dt><dd>${r.text_consent ? 'Yes' : 'No'} ${esc(r.text_consent_note)}</dd>` : ''}
        <dt>Added</dt><dd>${when(r.created_at)}, ${esc(staffName(r.created_by))}</dd></dl><button class="link" data-audit style="margin-top:12px">Change history</button></details>
      <section class="card"><h2>Follow-up</h2><form class="stack" data-follow style="margin-top:10px"><div class="two"><label>Date<input type="date" name="d" value="${esc(r.follow_up)}"></label><label>Note<input name="n" value="${esc(r.follow_up_note)}"></label></div><div class="row"><button class="btn sm">Save follow-up</button>${r.follow_up ? '<button type="button" class="btn sm" data-fdone>Mark done</button>' : ''}</div></form></section>
      <details class="card" open data-keep="links"><summary>${kind === 'company' ? 'Contacts' : 'Companies'} (${links.length})</summary>${links.map(linkRow).join('') || '<p class="mute">None attached.</p>'}
        <div class="row" style="margin-top:12px"><button class="btn sm" data-attach>Attach ${other}</button>${kind === 'company' ? '<button class="btn sm" data-newhere>New contact here</button>' : ''}</div>${past.length ? `<h3 style="margin-top:16px">Past</h3>${past.map(linkRow).join('')}` : ''}</details>${docsCard(kind, id)}</div>
      <div class="stack"><section class="card"><div class="tabs">${['comment', 'call', 'email', 'text', 'fax', 'meeting'].map((t) => `<button data-tab="${t}" aria-pressed="${rec.tab === t}">${TYPES[t]}</button>`).join('')}</div><form data-compose class="stack">${composer(kind, r)}</form></section>
        <div class="row"><h2>History</h2><select data-hfilter aria-label="Show" style="width:auto;min-height:34px;padding:4px 8px">${options(Object.entries(TYPES).map(([k, v]) => [k, v + 's'].map((x) => x.replace('Statuss', 'Status changes').replace('Faxs', 'Faxes').replace('Links', 'Attach and detach'))), rec.filter, 'Everything')}</select><span class="right row"><button class="btn sm" data-all="1">Expand all</button><button class="btn sm" data-all="">Collapse all</button></span></div>
        <div data-timeline>${rec.id === id ? timelineHtml(rec.items.filter((a) => !rec.filter || a.type === rec.filter), false, id) : '<p class="loading">Loading…</p>'}</div></div></div>`;
}

function timelineHtml(items, names, id) {
  if (!items.length) return '<div class="card log"><p class="empty">No history yet.</p></div>';
  return `<div class="card log">${items.map((a) => {
    const about = [names || a.contact_id !== id ? contact(a.contact_id) && `<a href="#contact-${a.contact_id}">${esc(fullName(contact(a.contact_id)))}</a>` : '', names || a.company_id !== id ? company(a.company_id) && `<a href="#company-${a.company_id}">${esc(company(a.company_id).name)}</a>` : ''].filter(Boolean).join(', ');
    const dir = a.direction === 'in' ? 'Received' : a.direction === 'out' ? 'Sent' : '';
    const head = a.subject || dir || '';
    const mine = a.created_by === me.user_id && !a.message_id && !['status', 'link'].includes(a.type);
    return `<details data-act="${a.id}"><summary><span class="pill">${TYPES[a.type]}</span><span class="line"><b>${esc(head)}</b> <span class="pv">${esc((a.body || '').slice(0, 140))}</span></span><time class="small mute">${when(a.occurred_at)}</time></summary>
      <div class="body">${esc(a.body)}<p class="meta">${a.type === 'call' || a.type === 'meeting' ? '' : dir} ${a.counterpart ? (a.direction === 'in' ? 'from ' : 'to ') + esc(a.counterpart) + '. ' : ''}${a.message_id && a.direction === 'in' ? 'Mailbox of' : 'By'} ${esc(staffName(a.created_by))}${about ? `. About ${about}` : ''}${a.edited_at ? `. Edited ${when(a.edited_at)}` : ''}</p>
      <span class="row">${a.file_path ? `<button class="link" data-file="${esc(a.file_path)}">Open ${esc(a.file_name || 'file')}</button>` : ''}${mine && !names ? `<button class="link" data-fix="${a.id}">Edit wording</button>` : ''}</span></div></details>`;
  }).join('')}</div>${!names && rec.items.length >= rec.limit ? '<button class="btn" data-more>Load older history</button>' : ''}`;
}

function composer(kind, r) {
  const t = rec.tab, cos = kind === 'contact' ? companiesOf(r.id) : [];
  const co = cos.length > 1 ? `<label>For company<select name="company">${options(cos.map((c) => [c.id, c.name]), cos[0].id)}</select></label>` : '';
  const at = `<label>Date and time<input type="datetime-local" name="at" value="${localInput()}" max="${localInput(new Date(Date.now() + 6e4))}" required></label>`;
  const nums = (keys) => keys.map((k) => r[k] && [r[k], `${r[k]} (${(COMPANY_FIELDS.concat(CONTACT_FIELDS).find((f) => f[0] === k) || [])[1]})`]).filter(Boolean);
  if (r.do_not_contact && !['comment'].includes(t)) return '<p class="err">Marked Do not contact. Edit the record to change that.</p>';
  if (t === 'comment') return `<label>Comment<textarea name="body" required></textarea></label>${co}<div class="row"><button class="btn gold">Add comment</button></div>`;
  if (t === 'email') {
    const list = nums(kind === 'company' ? ['email'] : ['company_email', 'personal_email']);
    if (!list.length) return '<p class="mute">Add an email address to this record first.</p>';
    const on = S.mailboxes.some((m) => m.user_id === me.user_id);
    return `<div class="two"><label>To<select name="to">${options(list, list[0][0])}</select></label>${co}</div><label>Subject<input name="subject" required></label><label>Message<textarea name="body" rows="7" required>\n\n${esc(me.name)}\nGriffin Consulting\nStrategy | Performance | People\n417-438-4173 | griffinconsult.solutions</textarea></label>
      <div class="row">${on ? '<button class="btn gold">Send</button><span class="small mute">Goes out from your Gmail within about 10 minutes.</span>' : '<button type="button" class="btn gold" data-gmail>Open in Gmail and log it</button><span class="small mute">Connect your Gmail in <a href="#settings">Settings</a> to send from here and see replies.</span>'}</div>`;
  }
  if (t === 'text') {
    const list = nums(kind === 'company' ? ['phone'] : ['company_mobile', 'personal_mobile']);
    if (!list.length) return '<p class="mute">Add a mobile number to this record first.</p>';
    return `${kind === 'contact' && !r.text_consent ? '<p class="err">No text consent on file. Record how they agreed before texting them.</p>' : ''}<div class="two"><label>Number<select name="to">${options(list, list[0][0])}</select></label><label>Direction<select name="dir"><option value="out">Sent</option><option value="in">Received</option></select></label>${at}${co}</div><label>Message<textarea name="body" required></textarea></label>
      <div class="row"><button type="button" class="btn gold" data-sms>Open in my phone and log it</button><button class="btn">Log only</button></div>`;
  }
  const who = nums(t === 'fax' ? ['fax', 'company_fax'] : t === 'call' ? ['phone', 'office_phone', 'company_mobile', 'personal_mobile'] : []);
  return `<div class="two">${who.length ? `<label>Number<select name="to">${options(who, who[0][0])}</select></label>` : ''}${t === 'meeting' ? '' : `<label>Direction<select name="dir"><option value="out">${t === 'call' ? 'I called them' : 'Sent'}</option><option value="in">${t === 'call' ? 'They called' : 'Received'}</option></select></label>`}
    ${t === 'call' ? `<label>Result<select name="subject">${options(['Spoke', 'Left voicemail', 'No answer', 'Wrong number'], 'Spoke')}</select></label>` : ''}${at}${co}</div><label>Notes<textarea name="body"${t === 'fax' ? '' : ' required'}></textarea></label>
    ${t === 'call' ? '' : `<label>${t === 'fax' ? 'Fax document' : 'Attachment'} (PDF or image, up to 10 MB)<input type="file" name="file" accept="application/pdf,image/jpeg,image/png,image/webp,image/tiff"></label>`}<div class="row"><button class="btn gold">Log ${t}</button></div>`;
}

async function submitActivity(kind, r, form) {
  const f = form.elements, t = rec.tab;
  if (!form.reportValidity()) return false;
  const base = { contact_id: kind === 'contact' ? r.id : null, company_id: kind === 'company' ? r.id : f.company?.value || companiesOf(r.id)[0]?.id || null };
  if (t === 'email' && S.mailboxes.some((m) => m.user_id === me.user_id)) {
    await api.insert('crm_outbox', { ...base, to_email: f.to.value, subject: f.subject.value.trim(), body: f.body.value.trim() });
    toast('Queued. It goes out from your Gmail within about 10 minutes.');
  } else {
    const file = f.file?.files[0]; let path = null;
    if (file) { if (file.size > 10485760) throw new Error('That file is larger than 10 MB.'); path = await api.upload(file); }
    await api.insert('crm_activities', { ...base, type: t, direction: t === 'email' ? 'out' : f.dir?.value || null, subject: tidy(f.subject?.value), body: tidy(f.body.value), counterpart: f.to?.value || null,
      file_path: path, file_name: file?.name || null, ...(f.at && f.at.value !== f.at.defaultValue ? { occurred_at: new Date(f.at.value).toISOString() } : {}) });
    toast(t === 'comment' ? 'Comment added.' : `${TYPES[t]} logged.`);
  }
  form.reset(); await loadTimeline(kind, r.id); await reload();
  return true;
}

async function loadTimeline(kind, id) {
  if (rec.id !== id) rec = { ...rec, items: [], limit: 200, filter: '' };
  const items = await api.timeline(kind, id, rec.limit);
  if (route().id === id) { rec.id = id; rec.items = items; }
}

// ---------------------------------------------------------------- CSV
function parseCsv(text) {
  const out = [[]]; let cell = '', q = false; text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { out.at(-1).push(cell); cell = ''; }
    else if (c === '\n') { out.at(-1).push(cell.replace(/\r$/, '')); cell = ''; out.push([]); }
    else cell += c;
  }
  out.at(-1).push(cell.replace(/\r$/, ''));
  return out.filter((r) => r.some((x) => x.trim()));
}
// a leading = + - @ would run as a formula when the file is opened in Excel
const csvCell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
function save(name, text, type) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function exportCsv(kind) {
  const f = (kind === 'company' ? COMPANY_FIELDS : CONTACT_FIELDS), extra = ['status', 'source', 'tags', 'follow_up', 'follow_up_note', 'last_contact_at'];
  const head = [...f.map((x) => x[1]), ...(kind === 'contact' ? ['Company'] : []), 'Status', 'Lead source', 'Tags', 'Follow-up', 'Follow-up note', 'Last contact'];
  const lines = listOf(kind).filter((r) => !r.archived).map((r) => [...f.map((x) => r[x[0]]), ...(kind === 'contact' ? [companiesOf(r.id).map((c) => c.name).join('; ')] : []), ...extra.map((k) => (k === 'tags' ? r.tags.join(', ') : r[k]))]);
  save(`griffin-${kind === 'company' ? 'companies' : 'contacts'}-${dayKey()}.csv`, '\uFEFF' + [head, ...lines].map((l) => l.map(csvCell).join(',')).join('\r\n'), 'text/csv');
}
const ALIASES = { name: ['company', 'organization', 'business name'], street: ['address', 'street'], state: ['st'], zip: ['zip code', 'postal code'], phone: ['phone number', 'telephone', 'main phone'], email: ['company email', 'email address', 'e-mail'], website: ['web', 'url', 'site'],
  first_name: ['first', 'given name'], last_name: ['last', 'surname', 'family name'], position: ['title', 'job title', 'role'], office_phone: ['phone', 'office', 'office phone', 'work phone'], company_mobile: ['work mobile', 'mobile', 'cell', 'cell phone'], personal_mobile: ['personal cell', 'home phone'], company_fax: ['fax'], company_email: ['email', 'work email', 'email address'], personal_email: ['home email'] };
function importCsv(kind) {
  const f = [...(kind === 'company' ? COMPANY_FIELDS : CONTACT_FIELDS), ...(kind === 'contact' ? [['_company', 'Company']] : []), ['status', 'Status'], ['source', 'Lead source'], ['tags', 'Tags']];
  let data = null;
  dialog({
    title: `Import ${kind === 'company' ? 'companies' : 'contacts'}`, wide: true, action: 'Import',
    body: `<label>CSV file<input type="file" name="csv" accept=".csv,text/csv" required></label><div data-map class="two"></div><p class="small mute">The first row must hold column names. Likely duplicates are skipped.${kind === 'contact' ? ' Contacts are attached to a company with the same name; companies that do not exist yet are created.' : ''}</p>`,
    after(form) {
      form.csv.onchange = async () => {
        data = parseCsv(await form.csv.files[0].text());
        const heads = data[0].map((h) => h.trim()), norm = heads.map((h) => h.toLowerCase().replace(/[_-]/g, ' '));
        $('[data-map]', form).innerHTML = f.map(([k, l]) => { const names = [l.toLowerCase(), k.replace(/_/g, ' ').trim(), ...(ALIASES[k] || [])]; const i = names.map((n) => norm.indexOf(n)).find((x) => x >= 0);
          return `<label>${l}<select name="m_${k}">${options(heads.map((h, n) => [String(n), h]), i === undefined ? '' : String(i), 'Skip')}</select></label>`; }).join('');
      };
    },
    async onSave(form) {
      if (!data || data.length < 2) throw new Error('That file has no rows to import.');
      const need = kind === 'company' ? 'name' : 'first_name';
      if (!form[`m_${need}`].value) throw new Error(`Choose the column that holds the ${need === 'name' ? 'company name' : 'first name'}.`);
      const add = []; let skipped = 0;
      for (const line of data.slice(1)) {
        const row = {}; f.forEach(([k]) => { const i = form[`m_${k}`].value; row[k] = i === '' ? null : tidy(line[+i]); });
        if (!row[need]) { skipped++; continue; }
        PHONES.forEach((k) => { if (row[k]) row[k] = prettyPhone(row[k]); });
        row.status = STATUSES.find((s) => s.toLowerCase() === (row.status || '').toLowerCase()) || 'New';
        row.tags = (row.tags || '').split(/[,;]/).map((t) => t.trim()).filter(Boolean); row.owner = me.user_id;
        const same = (a) => label(kind, a).toLowerCase() === label(kind, row).toLowerCase() && (kind === 'company' || (a.company_email || '').toLowerCase() === (row.company_email || '').toLowerCase());
        if (duplicates(kind, row).length || add.some(same)) { skipped++; continue; }
        add.push(row);
      }
      const wanted = add.map((r) => { const c = r._company; delete r._company; return c; });
      const byName = new Map(S.companies.map((c) => [c.name.toLowerCase(), c.id]));
      const missing = [...new Map(wanted.filter((n) => n && !byName.has(n.toLowerCase())).map((n) => [n.toLowerCase(), n])).values()];
      if (missing.length) (await api.insertMany('crm_companies', missing.map((name) => ({ name, owner: me.user_id })))).forEach((c) => byName.set(c.name.toLowerCase(), c.id));
      const links = []; add.forEach((r, i) => { r.id = crypto.randomUUID(); if (wanted[i]) links.push({ contact_id: r.id, company_id: byName.get(wanted[i].toLowerCase()), title: r.position }); });
      for (let i = 0; i < add.length; i += 200) await api.insertMany(table(kind), add.slice(i, i + 200));
      for (let i = 0; i < links.length; i += 200) await api.insertMany('crm_affiliations', links.slice(i, i + 200));
      await reload(); toast(`${add.length} imported${skipped ? `, ${skipped} skipped as duplicates or blank` : ''}.`);
    },
  });
}

// ---------------------------------------------------------------- Gmail connection
async function connectGmail() {
  const key = await api.mailboxKey();
  const line = api.gmailSettings(key);
  await reload();
  dialog({
    title: 'Connect your Gmail', wide: true,
    body: `<ol><li>Signed in to the Gmail you want to use, open <a href="https://script.google.com/create" target="_blank" rel="noopener">script.google.com/create</a>.</li>
      <li>Delete what is there, then paste the script. <button type="button" class="btn sm" data-copy="code">Copy script</button></li>
      <li>Your settings line is already filled in. It holds a private key, shown only now, so do not share it.</li>
      <li>Press Save, choose <b>setup</b> in the menu beside Debug, and press <b>Run</b>.</li>
      <li>Google asks for permission. Because this is your own private script it says "Google hasn't verified this app": choose <b>Advanced</b>, then <b>Go to</b> the project.</li></ol>
      <p class="small mute">To stop at any time, choose Disconnect in Settings, or run <b>disconnect</b> in the script.</p>`,
    after(form) {
      $('[data-copy]', form).onclick = () => attempt(async () => {
        const code = await (await fetch('./gmail/Code.gs', { cache: 'no-store' })).text();
        await navigator.clipboard.writeText(code.replace(/^const SETTINGS = .*$/m, () => line)); toast('Script copied, with your settings filled in.');
      });
    },
  });
}

// ---------------------------------------------------------------- proposals, deliverables and invoices
// Numbers, statuses, totals and approvals are set by the database (supabase/002_documents.sql); these pages only fill in fields.
const money = (n) => Number(n || 0).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const hrs = (n) => `${Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })} hrs`;
const PHASES = ['Analysis', 'Design', 'Development', 'Implementation', 'Evaluation'];
const ENGAGEMENTS = ['Training needs analysis', 'Learning architecture and curriculum design', 'Custom course and training material development', 'eLearning development',
  'Facilitation and delivery', 'Training rollout and change management', 'LMS implementation', 'Digital adoption platform', 'Evaluation and ROI analytics', 'Retainer / on-call support', 'Multiple services'];
const MODES = ['In person', 'Virtual, live', 'Hybrid', 'Self-paced eLearning', 'Blended'];
const AUDIENCES = ['Frontline staff', 'Supervisors and managers', 'Executives', 'New hires', 'Public sector employees', 'Customers or members', 'Mixed audience'];
const SCHEDULES = ['30 / 40 / 30', '50 / 50', '25 / 50 / 25', '100 percent on completion', 'Monthly, in arrears'];
const TERMS = ['Due on receipt', 'Net 15', 'Net 30', 'Net 45', 'Net 60'];
const TRAVEL = ['Billed at cost, GSA per diem', 'Included in the hourly rate', 'Not applicable (virtual)'];
const MILESTONES = ['Kickoff / deposit', 'Milestone 2', 'Milestone 3', 'Final delivery', 'Monthly'];
const DTYPES = ['Training needs analysis report', 'Performance baseline report', 'Stakeholder map and personas', 'Learning blueprint / design document', 'Storyboard', 'Facilitator guide',
  'Participant guide', 'eLearning module (SCORM)', 'Job aid / quick reference', 'Assessment', 'Change management plan', 'LMS configuration', 'DAP walkthroughs', 'Evaluation report', 'ROI study', 'Dashboard', 'Other'];
const DFORMATS = ['PDF', 'Word document', 'PowerPoint', 'SCORM 1.2 package', 'SCORM 2004 package', 'Video', 'Web link', 'Other'];
const CHECKS = [['proofread', 'Proofread for spelling, grammar and consistency'], ['brand', 'Griffin Consulting and client branding applied'], ['links', 'Links, navigation and references work'],
  ['alt_text', 'Images have alternative text'], ['captions', 'Video and audio have captions or transcripts'], ['contrast', 'Color contrast meets WCAG 2.1 AA'],
  ['headings', 'Headings, lists and tables are properly structured'], ['keyboard', 'Works by keyboard and screen reader (Section 508)'], ['plain_language', 'Plain language at the audience\'s reading level'],
  ['sme_review', 'Subject matter expert review completed'], ['tested', 'Tested where it will be used (LMS, browser or device)']];
const STD = {
  out_of_scope: 'Work not listed under Scope of work and Investment, including: translation; professional voice-over and video production; LMS licensing fees; travel beyond what is listed; more review cycles than stated below; and changes to approved content after sign-off. Any of these can be added by a written change order.',
  assumptions: 'The client names one point of contact with authority to approve deliverables.\nThe client provides subject matter experts, source documents and system access within 5 business days of a request.\nThe client returns consolidated feedback within the review window; deliverables not reviewed within 10 business days are deemed accepted.\nAll course materials meet WCAG 2.1 AA and Section 508.\nGriffin Consulting keeps ownership of its pre-existing tools and templates; the client owns the final deliverables once paid in full.\nEither party may cancel with 14 days\' written notice; work completed to that date is billed.\nThis proposal is governed by the laws of the State of Missouri.',
  acceptance: 'Matches the approved scope and the design document.\nContent is accurate, as confirmed by the client\'s subject matter expert.\nMeets WCAG 2.1 AA and Section 508.\nWorks in the client\'s environment (LMS, browsers and devices named in the proposal).',
};
const GC = { name: 'Griffin Consulting', motto: 'Strategy | Performance | People', dba: 'Griffin Consulting is a business of Griffin Property and Holdings LLC', street: '604 Nelson Drive', city: 'Jefferson City, MO 65101', phone: '417-438-4173', web: 'griffinconsult.solutions', ids: 'UEI DCJ4YLLVDPZ4 | CAGE 18L39 | Native American-owned and veteran-owned' };

const proposal = (id) => S.proposals.find((p) => p.id === id);
const invoice = (id) => S.invoices.find((p) => p.id === id);
const deliverable = (id) => S.deliverables.find((p) => p.id === id);
const pver = (p) => `${p.number} v${(p.revision || 0) + 1}.0`;
const overdue = (i) => ['Issued', 'Partially paid'].includes(i.status) && i.due_date && i.due_date < dayKey() && i.balance > 0;
const invStatus = (i) => (overdue(i) ? 'Overdue' : i.status);
const docPill = (s) => `<span class="pill${['Declined', 'Void', 'Overdue', 'Revise and resubmit', 'Expired', 'Withdrawn'].includes(s) ? ' bad' : ['Accepted', 'Paid', 'Accepted with minor changes'].includes(s) ? ' ok' : ''}">${esc(s)}</span>`;
const coName = (id) => company(id)?.name || 'Unknown company';
const rate = (code) => S.rates.find((r) => r.code === code);
let docDirty = false;
let docFilter = { proposals: '', invoices: '', deliverables: '' };

// ---- client details, pulled live from the CRM (or as sent, once a document has gone out)
function contactsAt(companyId) {
  return S.links.filter((l) => l.company_id === companyId && !l.ended_on).map((l) => ({ c: contact(l.contact_id), title: l.title })).filter((x) => x.c && !x.c.archived);
}
function clientCard(companyId, contactId, snap, when) {
  if (snap) {
    return `<div class="client"><p class="small mute">As sent ${when ? esc(day(when.slice(0, 10))) : ''}</p><b>${esc(snap.company)}</b>
      <p>${esc([snap.street, [snap.city, snap.state].filter(Boolean).join(', '), snap.zip].filter(Boolean).join(' '))}</p>
      <p class="small">${esc([snap.phone, snap.email].filter(Boolean).join(' | '))}</p>${snap.contact ? `<p class="small">Attention: ${esc(snap.contact)}${snap.title ? `, ${esc(snap.title)}` : ''} ${esc(snap.contact_email || '')}</p>` : ''}</div>`;
  }
  const c = company(companyId);
  if (!c) return '<p class="mute small">Choose a client organization. Its address, phone and contacts come from the CRM.</p>';
  const k = contact(contactId), t = contactsAt(companyId).find((x) => x.c.id === contactId)?.title || k?.position;
  const missing = ['street', 'city', 'state', 'zip'].filter((f) => !c[f]);
  return `<div class="client"><div class="row"><b><a href="#company-${c.id}">${esc(c.name)}</a></b> ${statusPill(c.status)}</div>
    <p>${esc([c.street, [c.city, c.state].filter(Boolean).join(', '), c.zip].filter(Boolean).join(' ')) || '<span class="mute">No address in the CRM</span>'}</p>
    <p class="small">${esc([c.phone, c.email, c.website].filter(Boolean).join(' | '))}</p>
    ${k ? `<p class="small">Attention: <a href="#contact-${k.id}">${esc(fullName(k))}</a>${t ? `, ${esc(t)}` : ''} ${esc(k.company_email || k.personal_email || '')} ${esc(k.office_phone || k.company_mobile || '')}</p>` : ''}
    ${missing.length ? `<p class="small late">The CRM record is missing: ${missing.join(', ')}. <a href="#company-${c.id}">Complete it</a> before sending.</p>` : ''}</div>`;
}
function clientFields(r, locked) {
  const cos = S.companies.filter((c) => !c.archived || c.id === r.company_id).map((c) => [c.id, c.name]);
  const ppl = r.company_id ? contactsAt(r.company_id).map((x) => [x.c.id, `${fullName(x.c)}${x.title || x.c.position ? `, ${x.title || x.c.position}` : ''}`]) : [];
  return `<div class="two"><label>Client organization (from the CRM)<select name="company_id" required ${locked ? 'disabled' : ''}>${options(cos, r.company_id, 'Choose…')}</select></label>
    <label>Attention (contacts at this organization)<select name="contact_id" ${locked ? 'disabled' : ''}>${options(ppl, r.contact_id, ppl.length ? 'No contact' : 'No contacts attached in the CRM')}</select></label></div>
    <div data-client>${clientCard(r.company_id, r.contact_id, r.client, r.sent_at || r.issued_at)}</div>`;
}
function wireClient(form) {
  const co = form.elements.company_id, ct = form.elements.contact_id, box = $('[data-client]', form);
  if (!co || co.disabled) return;
  co.addEventListener('change', () => {
    const ppl = contactsAt(co.value).map((x) => [x.c.id, `${fullName(x.c)}${x.title || x.c.position ? `, ${x.title || x.c.position}` : ''}`]);
    ct.innerHTML = options(ppl, ppl[0]?.[0] || '', ppl.length ? 'No contact' : 'No contacts attached in the CRM');
    box.innerHTML = clientCard(co.value, ct.value);
  });
  ct.addEventListener('change', () => { box.innerHTML = clientCard(co.value, ct.value); });
}

// ---- lines: hours x hourly rate, service from the rate card
function rateOptions(sel) {
  return PHASES.concat(['Support']).map((ph) => `<optgroup label="${ph}">${S.rates.filter((r) => r.phase === ph).map((r) => `<option value="${esc(r.code)}"${r.code === sel ? ' selected' : ''}>${esc(r.service)}</option>`).join('')}</optgroup>`).join('');
}
function lineRow(kind, l, locked) {
  const r = rate(l.code), out = r && l.rate && (l.rate < r.min_rate || l.rate > r.max_rate);
  return `<tr data-line="${esc(l.id || '')}">
    ${kind === 'invoice' ? `<td><input type="date" name="work_date" value="${esc(l.work_date || '')}" aria-label="Date" ${locked ? 'disabled' : ''}></td>` : ''}
    <td><select name="code" aria-label="Service" required ${locked ? 'disabled' : ''}><option value="">Choose a service…</option>${rateOptions(l.code)}</select>
      <span class="small mute" data-hint>${r ? `${esc(r.phase)}. Typical: ${esc(r.typical_hours)}` : ''}</span></td>
    <td><input name="description" value="${esc(l.description || '')}" aria-label="Description" required ${locked ? 'disabled' : ''}></td>
    ${kind === 'proposal' ? `<td><select name="milestone" aria-label="Billed at" ${locked ? 'disabled' : ''}>${options(MILESTONES, l.milestone, '–')}</select></td>` : ''}
    <td><input type="number" name="hours" value="${esc(l.hours ?? '')}" min="0.25" max="5000" step="0.25" aria-label="Hours" required ${locked ? 'disabled' : ''}></td>
    <td><input type="number" name="rate" value="${esc(l.rate ?? '')}" min="1" max="1000" step="1" aria-label="Rate per hour" required ${locked ? 'disabled' : ''}>
      <input name="rate_note" value="${esc(l.rate_note || '')}" placeholder="Reason for this rate" aria-label="Reason for this rate" ${out ? 'required' : 'hidden'} ${locked ? 'disabled' : ''}></td>
    <td class="num" data-amt>${l.hours && l.rate ? money(l.hours * l.rate) : '–'}</td>
    <td>${locked ? '' : '<button type="button" class="btn sm" data-rmline aria-label="Remove line">Remove</button>'}</td></tr>`;
}
function linesTable(kind, lines, locked) {
  return `<div class="lines"><table><thead><tr>${kind === 'invoice' ? '<th>Date</th>' : ''}<th>Service (rate card)</th><th>Description</th>${kind === 'proposal' ? '<th>Billed at</th>' : ''}<th>Qty (hours)</th><th>Rate (per hour)</th><th class="num">Amount</th><th></th></tr></thead>
    <tbody data-lines="${kind}">${lines.map((l) => lineRow(kind, l, locked)).join('')}</tbody></table></div>
    ${locked ? '' : `<button type="button" class="btn sm" data-addline="${kind}" style="margin-top:10px">Add line</button>`}<p class="small mute" style="margin-top:6px">Rate card range is $95 to $150 an hour; outside it, give a reason. Standard planning rate $110.</p>`;
}
function readLines(form) {
  return $$('[data-line]', form).map((tr, i) => {
    const g = (n) => $(`[name="${n}"]`, tr)?.value ?? '';
    return { id: tr.dataset.line || null, sort: i, code: g('code') || null, description: g('description').trim(), milestone: tidy(g('milestone')), work_date: tidy(g('work_date')),
      hours: g('hours') === '' ? null : Number(g('hours')), rate: g('rate') === '' ? null : Number(g('rate')), rate_note: tidy(g('rate_note')), phase: rate(g('code'))?.phase || null };
  });
}
function wireLines(form, kind, after) {
  const body = $(`[data-lines="${kind}"]`, form); if (!body) return;
  const recalc = () => {
    let sum = 0, h = 0;
    $$('[data-line]', body).forEach((tr) => {
      const hours = Number($('[name=hours]', tr).value || 0), r = Number($('[name=rate]', tr).value || 0), card = rate($('[name=code]', tr).value);
      $('[data-amt]', tr).textContent = hours && r ? money(hours * r) : '–'; sum += hours * r; h += hours;
      const note = $('[name=rate_note]', tr), out = card && r && (r < card.min_rate || r > card.max_rate);
      note.hidden = !out && !note.value; note.required = !!out;
    });
    after?.(sum, h);
  };
  body.addEventListener('change', (e) => {
    if (e.target.name !== 'code') return;
    const tr = e.target.closest('tr'), r = rate(e.target.value); if (!r) return;
    const d = $('[name=description]', tr); if (!d.value) d.value = r.service;
    $('[name=rate]', tr).value = r.default_rate; $('[data-hint]', tr).textContent = `${r.phase}. Typical: ${r.typical_hours}`;
    recalc();
  });
  body.addEventListener('input', recalc);
  body.addEventListener('click', (e) => { if (e.target.closest('[data-rmline]')) { e.target.closest('tr').remove(); docDirty = true; recalc(); } });
  $(`[data-addline="${kind}"]`, form)?.addEventListener('click', () => {
    body.insertAdjacentHTML('beforeend', lineRow(kind, { work_date: kind === 'invoice' ? dayKey() : '' }, false));
    $('[data-line]:last-child [name=code]', body).focus(); docDirty = true;
  });
  recalc();
}
async function saveLines(table, key, parentId, lines, old) {
  for (const l of lines) {
    if (!l.code || !l.description || !(l.hours > 0) || !(l.rate > 0)) throw new Error(`Line ${l.sort + 1}: choose a service and enter a description, hours and rate.`);
  }
  const keep = new Set(lines.map((l) => l.id).filter(Boolean));
  for (const o of old) if (!keep.has(o.id)) await api.remove(table, 'id', o.id);
  for (const l of lines) {
    const row = { sort: l.sort, code: l.code, description: l.description, phase: l.phase, hours: l.hours, rate: l.rate, rate_note: l.rate_note };
    if (table === 'crm_proposal_lines') row.milestone = l.milestone; else row.work_date = l.work_date;
    if (l.id) await api.update(table, l.id, row); else await api.insert(table, { ...row, [key]: parentId });
  }
}

// ---- workflow
async function act(kind, id, action, note = null, extra = {}) {
  await api.rpc('crm_doc_action', { p_kind: kind, p_id: id, p_action: action, p_note: note, p_extra: extra });
  docDirty = false; await reload();
}
const staffCount = () => S.staff.filter((s) => s.active).length;

// ---- list pages
function docList(kind) {
  const f = docFilter[kind];
  const cfg = {
    proposals: { title: 'Proposals', list: S.proposals, statuses: ['Draft', 'In review', 'Approved', 'Sent', 'Accepted', 'Declined', 'Expired', 'Withdrawn'], newLabel: 'New proposal', status: (p) => p.status,
      head: '<th>Number</th><th>Client</th><th class="hide-s">Title</th><th class="num">Total</th><th>Status</th><th class="hide-s">Updated</th>',
      row: (p) => `<td><a href="#proposal-${p.id}"><b>${esc(pver(p))}</b></a></td><td>${esc(coName(p.company_id))}</td><td class="hide-s">${esc(p.title)}</td><td class="num">${money(p.total)}</td><td>${docPill(p.status)}</td><td class="hide-s small mute">${when(p.updated_at)}</td>` },
    invoices: { title: 'Invoices', list: S.invoices, statuses: ['Draft', 'Issued', 'Overdue', 'Partially paid', 'Paid', 'Void'], newLabel: 'New invoice', status: invStatus,
      head: '<th>Number</th><th>Client</th><th class="hide-s">Project</th><th class="hide-s">Due</th><th class="num">Total</th><th class="num">Balance</th><th>Status</th>',
      row: (i) => `<td><a href="#invoice-${i.id}"><b>${esc(i.number || 'Draft')}</b></a></td><td>${esc(coName(i.company_id))}</td><td class="hide-s">${esc(i.project || '')}</td><td class="hide-s small">${i.due_date ? esc(day(i.due_date)) : '–'}</td><td class="num">${money(i.total)}</td><td class="num">${money(i.balance)}</td><td>${docPill(invStatus(i))}</td>` },
    deliverables: { title: 'Deliverables', list: S.deliverables, statuses: ['Draft', 'Submitted', 'Accepted', 'Accepted with minor changes', 'Revise and resubmit'], newLabel: 'New deliverable', status: (d) => d.status,
      head: '<th>Number</th><th>Client</th><th>Title</th><th class="hide-s">Proposal</th><th class="hide-s">Due</th><th>Status</th>',
      row: (d) => `<td><a href="#deliverable-${d.id}"><b>${esc(d.number)} v${esc(d.version)}</b></a></td><td>${esc(coName(d.company_id))}</td><td>${esc(d.title)}</td><td class="hide-s small">${d.proposal_id && proposal(d.proposal_id) ? esc(proposal(d.proposal_id).number) : '–'}</td><td class="hide-s small">${d.status === 'Submitted' ? `Review by ${esc(day(d.review_due))}` : d.due_date ? esc(day(d.due_date)) : '–'}</td><td>${docPill(d.status)}</td>` },
  }[kind];
  const list = cfg.list.filter((r) => !f || cfg.status(r) === f).sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  let extra = '';
  if (kind === 'invoices') {
    const open = S.invoices.filter((i) => ['Issued', 'Partially paid'].includes(i.status));
    extra = `<div class="stages"><span class="stat"><b>${money(open.reduce((a, i) => a + Number(i.balance), 0))}</b><span>Outstanding</span></span><span class="stat"><b>${money(open.filter(overdue).reduce((a, i) => a + Number(i.balance), 0))}</b><span>Overdue</span></span>
      <span class="stat"><b>${money(S.payments.filter((p) => !p.reversed_at && p.received_on >= `${new Date().getFullYear()}-01-01`).reduce((a, p) => a + Number(p.amount), 0))}</b><span>Collected this year</span></span></div>`;
  }
  if (kind === 'proposals') {
    const open = S.proposals.filter((p) => p.status === 'Sent');
    extra = `<div class="stages"><span class="stat"><b>${S.proposals.filter((p) => p.status === 'In review').length}</b><span>Waiting for approval</span></span><span class="stat"><b>${money(open.reduce((a, p) => a + Number(p.total), 0))}</b><span>Out with clients</span></span>
      <span class="stat"><b>${money(S.proposals.filter((p) => p.status === 'Accepted').reduce((a, p) => a + Number(p.total), 0))}</b><span>Accepted</span></span></div>`;
  }
  return `<div class="head"><h1>${cfg.title}</h1><button class="btn gold right" data-newdoc="${kind}">${cfg.newLabel}</button></div>${extra}
    <div class="filters"><select data-dfilter="${kind}" aria-label="Status">${options(cfg.statuses, f, 'Any status')}</select></div>
    <div class="card table">${list.length ? `<table><thead><tr>${cfg.head}</tr></thead><tbody>${list.map((r) => `<tr>${cfg.row(r)}</tr>`).join('')}</tbody></table>` : `<p class="empty">${cfg.list.length ? 'Nothing matches.' : `No ${cfg.title.toLowerCase()} yet.`}</p>`}</div>`;
}

// ---- proposal page
function proposalPage(id) {
  const isNew = id === 'new', p = isNew ? { company_id: newDocFor.company, contact_id: newDocFor.contact, status: 'Draft', phases: [], valid_days: 30, payment_schedule: '30 / 40 / 30', payment_terms: 'Net 30', travel: TRAVEL[0], review_days: 5, review_cycles: 3, discount_pct: 0, out_of_scope: STD.out_of_scope, assumptions: STD.assumptions } : proposal(id);
  if (!p) return '<p class="empty">That proposal was not found.</p>';
  const locked = !['Draft', 'In review'].includes(p.status), lines = isNew ? [{}] : S.plines.filter((l) => l.proposal_id === id);
  const dis = locked ? 'disabled' : '';
  const ta = (n, l, ph, rows = 4) => `<label class="wide">${l}<textarea name="${n}" rows="${rows}" placeholder="${esc(ph)}" ${dis}>${esc(p[n] || '')}</textarea></label>`;
  const buttons = [];
  if (!isNew) {
    const two = staffCount() > 1, mine = (p.updated_by || p.created_by) === me.user_id;
    if (p.status === 'Draft') buttons.push(two ? ['submit', 'Submit for approval', 'gold'] : ['send', 'Mark as sent to client', 'gold']);
    if (p.status === 'In review') { if (!two || !mine) buttons.push(['approve', 'Approve', 'gold']); buttons.push(['return', 'Return to draft']); }
    if (p.status === 'Approved') buttons.push(['send', 'Mark as sent to client', 'gold'], ['return', 'Return to draft']);
    if (p.status === 'Sent') buttons.push(['accept', 'Client accepted', 'gold'], ['decline', 'Client declined'], ['expire', 'Expired'], ['revise', 'Revise']);
    if (['Declined', 'Expired'].includes(p.status)) buttons.push(['revise', 'Revise']);
    if (['Draft', 'In review', 'Approved'].includes(p.status)) buttons.push(['withdraw', 'Withdraw']);
  }
  const invs = isNew ? [] : S.invoices.filter((i) => i.proposal_id === id), dels = isNew ? [] : S.deliverables.filter((d) => d.proposal_id === id);
  return `<div class="head"><div><p class="small mute"><a href="#proposals">Proposals</a></p><h1>${isNew ? 'New proposal' : esc(pver(p))}</h1></div>${isNew ? '' : docPill(p.status)}
    <span class="right row">${isNew ? '' : `<button class="btn" data-print="proposal">Print or save PDF</button><button class="btn" data-audit>Change history</button>`}</span></div>
    ${!isNew && p.status === 'In review' && staffCount() > 1 && (p.updated_by || p.created_by) === me.user_id ? '<p class="demo">Waiting for a second staff member to approve.</p>' : ''}
    ${locked ? `<p class="demo">This proposal is ${esc(p.status.toLowerCase())} and locked${p.status === 'Sent' ? `. Valid until ${esc(day(p.valid_until))}` : ''}. ${['Sent', 'Declined', 'Expired'].includes(p.status) ? 'Choose Revise to make changes as the next version.' : ''}</p>` : ''}
    ${p.decision_note ? `<p class="small mute">Note: ${esc(p.decision_note)}</p>` : ''}
    <form class="stack" data-docform="proposal" data-id="${esc(isNew ? '' : id)}" novalidate>
    <section class="card stack"><h2>1. Client</h2>${clientFields(p, locked)}</section>
    <section class="card stack"><h2>2. Engagement</h2><div class="two">
      <label class="wide">Proposal title<input name="title" value="${esc(p.title || '')}" required placeholder="Supervisor leadership training program" ${dis}></label>
      <label>Engagement type<select name="engagement_type" ${dis}>${options(ENGAGEMENTS, p.engagement_type, 'Choose…')}</select></label>
      <label>Delivery mode<select name="delivery_mode" ${dis}>${options(MODES, p.delivery_mode, 'Choose…')}</select></label>
      <label>Audience<select name="audience" ${dis}>${options(AUDIENCES, p.audience, 'Choose…')}</select></label>
      <label>Number of learners<input type="number" name="learners" min="0" value="${esc(p.learners ?? '')}" ${dis}></label>
      <label>Planned start<input type="date" name="start_date" value="${esc(p.start_date || '')}" ${dis}></label>
      <label>Planned finish<input type="date" name="end_date" value="${esc(p.end_date || '')}" ${dis}></label>
      <label>Proposal valid for<select name="valid_days" ${dis}>${options([['15', '15 days'], ['30', '30 days'], ['45', '45 days'], ['60', '60 days'], ['90', '90 days']], String(p.valid_days))}</select></label></div>
      <fieldset class="phases" ${dis}><legend>Phases in scope (ADDIE)</legend>${PHASES.map((ph) => `<label class="check"><input type="checkbox" name="phases" value="${ph}"${(p.phases || []).includes(ph) ? ' checked' : ''}>${ph}</label>`).join('')}</fieldset></section>
    <section class="card stack"><h2>3. Summary and needs</h2><div class="two">
      ${ta('summary', 'Executive summary', 'In two or three sentences: what the client gets and the result it leads to.')}
      ${ta('needs', 'Understanding of the client\'s needs', 'The problem, who it affects, what has been tried, and how success will be measured.')}
      ${ta('out_of_scope', 'Out of scope', '', 4)}${ta('assumptions', 'Assumptions and terms', '', 7)}</div></section>
    <section class="card stack"><h2>4. Investment (hours x hourly rate)</h2>${linesTable('proposal', lines, locked)}
      <div class="totals" data-totals><span>Hours <b data-t="h">${hrs(p.hours)}</b></span><span>Subtotal <b data-t="s">${money(p.subtotal)}</b></span><span>Discount <b data-t="d">${money(p.discount)}</b></span><span>Total <b data-t="t">${money(p.total)}</b></span></div></section>
    <section class="card stack"><h2>5. Payment and review terms</h2><div class="two">
      <label>Payment schedule<select name="payment_schedule" ${dis}>${options(SCHEDULES, p.payment_schedule)}</select></label>
      <label>Payment terms<select name="payment_terms" ${dis}>${options(TERMS, p.payment_terms)}</select></label>
      <label>Travel<select name="travel" ${dis}>${options(TRAVEL, p.travel)}</select></label>
      <label>Client review window<select name="review_days" ${dis}>${options([['5', '5 business days'], ['10', '10 business days']], String(p.review_days))}</select></label>
      <label>Course review cycles included<select name="review_cycles" ${dis}>${options([['2', '2 cycles'], ['3', '3 cycles']], String(p.review_cycles))}</select></label>
      <label>Discount<select name="discount_pct" ${dis}>${options([['0', 'None'], ['5', '5 percent'], ['10', '10 percent'], ['15', '15 percent (needs approval)'], ['20', '20 percent (needs approval)']], String(Number(p.discount_pct)))}</select></label>
      <label class="wide" data-why ${Number(p.discount_pct) ? '' : 'hidden'}>Reason for the discount<input name="discount_reason" value="${esc(p.discount_reason || '')}" placeholder="Nonprofit rate, multi-course commitment…" ${dis}></label></div></section>
    ${locked ? '' : `<div class="row"><button class="btn gold">${isNew ? 'Create proposal' : 'Save changes'}</button><span class="small mute">Saved drafts get the next number automatically.</span></div>`}</form>
    ${buttons.length ? `<section class="card stack"><h2>Next step</h2><div class="row">${buttons.map(([a, l, c]) => `<button class="btn ${c || ''}" data-pact="${a}">${l}</button>`).join('')}</div></section>` : ''}
    ${p.status === 'Accepted' ? `<section class="card stack"><h2>Billing and delivery</h2><div class="row"><button class="btn gold" data-invfrom="${p.id}">Create invoice from this proposal</button><button class="btn" data-newdoc="deliverables" data-from="${p.id}">Add a deliverable</button></div>
      ${invs.length ? `<p class="small">Invoiced so far: ${money(invs.filter((i) => !['Draft', 'Void'].includes(i.status)).reduce((a, i) => a + Number(i.total), 0))} of ${money(p.total)}</p>` : ''}</section>` : ''}
    ${invs.length || dels.length ? `<section class="card"><h2>Linked records</h2>${invs.map((i) => `<div class="item"><div><a href="#invoice-${i.id}"><b>${esc(i.number || 'Draft invoice')}</b></a> <span class="small mute">${esc(i.project || '')}</span></div>${money(i.total)} ${docPill(invStatus(i))}</div>`).join('')}
      ${dels.map((d) => `<div class="item"><div><a href="#deliverable-${d.id}"><b>${esc(d.number)} v${esc(d.version)}</b></a> ${esc(d.title)}</div>${docPill(d.status)}</div>`).join('')}</section>` : ''}`;
}

// ---- invoice page
function invoicePage(id) {
  const isNew = id === 'new', i = isNew ? { company_id: newDocFor.company, contact_id: newDocFor.contact, status: 'Draft', terms: 'Net 30', invoice_date: dayKey(), discount: 0, reimbursables: 0, tax: 0 } : invoice(id);
  if (!i) return '<p class="empty">That invoice was not found.</p>';
  const locked = i.status !== 'Draft', dis = locked ? 'disabled' : '', lines = isNew ? [{ work_date: dayKey() }] : S.ilines.filter((l) => l.invoice_id === id);
  const pays = isNew ? [] : S.payments.filter((x) => x.invoice_id === id);
  const props = S.proposals.filter((p) => p.status === 'Accepted' && (!i.company_id || p.company_id === i.company_id)).map((p) => [p.id, `${pver(p)}: ${p.title}`]);
  const money0 = (n, l, v) => `<label>${l}<input type="number" name="${n}" min="0" step="0.01" value="${esc(v)}" ${dis}></label>`;
  return `<div class="head"><div><p class="small mute"><a href="#invoices">Invoices</a></p><h1>${isNew ? 'New invoice' : esc(i.number || 'Draft invoice')}</h1></div>${isNew ? '' : docPill(invStatus(i))}
    <span class="right row">${isNew ? '' : `<button class="btn" data-print="invoice">Print or save PDF</button><button class="btn" data-audit>Change history</button>`}</span></div>
    ${i.status === 'Void' ? `<p class="err">Void: ${esc(i.void_reason)}</p>` : locked ? `<p class="demo">Issued ${esc(day(i.invoice_date))}, due ${esc(day(i.due_date))}. Issued invoices are locked; void and reissue to correct one.</p>` : '<p class="small mute">The invoice number is assigned when it is issued, so numbers never skip.</p>'}
    <form class="stack" data-docform="invoice" data-id="${esc(isNew ? '' : id)}" novalidate>
    <section class="card stack"><h2>Bill to</h2>${clientFields(i, locked)}
      <div class="two"><label>From accepted proposal<select name="proposal_id" ${dis}>${options(props.concat(i.proposal_id && !props.some((x) => x[0] === i.proposal_id) && proposal(i.proposal_id) ? [[i.proposal_id, pver(proposal(i.proposal_id))]] : []), i.proposal_id, 'None (time and materials)')}</select></label>
      <label>Project<input name="project" value="${esc(i.project || '')}" ${dis}></label>
      <label>Client PO number<input name="po_number" value="${esc(i.po_number || '')}" ${dis}></label>
      <label>Payment terms<select name="terms" ${dis}>${options(TERMS, i.terms)}</select></label>
      <label>Invoice date<input type="date" name="invoice_date" value="${esc(i.invoice_date)}" ${dis}></label>
      <label>Service period<span class="row" style="flex-wrap:nowrap"><input type="date" name="period_start" value="${esc(i.period_start || '')}" aria-label="Period start" ${dis}><input type="date" name="period_end" value="${esc(i.period_end || '')}" aria-label="Period end" ${dis}></span></label></div></section>
    <section class="card stack"><h2>Time billed (hours x hourly rate)</h2>${linesTable('invoice', lines, locked)}</section>
    <section class="card stack"><h2>Totals</h2><div class="two">${money0('discount', 'Discount ($)', i.discount)}<label data-why ${Number(i.discount) ? '' : 'hidden'}>Reason for the discount<input name="discount_reason" value="${esc(i.discount_reason || '')}" ${dis}></label>
      ${money0('reimbursables', 'Reimbursable expenses, at cost ($)', i.reimbursables)}${money0('tax', 'Sales tax, if any ($)', i.tax)}
      <label class="wide">Notes on the invoice<textarea name="notes" rows="2" ${dis}>${esc(i.notes || '')}</textarea></label></div>
      <div class="totals"><span>Hours <b data-t="h">${hrs(i.hours)}</b></span><span>Subtotal <b data-t="s">${money(i.subtotal)}</b></span><span>Total <b data-t="t">${money(i.total)}</b></span><span>Paid <b>${money(i.paid)}</b></span><span>Balance due <b>${money(i.balance)}</b></span></div></section>
    ${locked ? '' : `<div class="row"><button class="btn gold">${isNew ? 'Create draft' : 'Save draft'}</button>${isNew ? '' : '<button type="button" class="btn gold" data-iact="issue">Issue invoice</button><button type="button" class="btn bad" data-iact="void">Delete draft</button>'}</div>`}</form>
    ${!isNew && locked ? `<section class="card stack"><h2>Payments</h2>${pays.map((x) => `<div class="item"><div><b>${money(x.amount)}</b> ${esc(x.method)} ${esc(x.reference || '')} <span class="small mute">${esc(day(x.received_on))}, recorded by ${esc(staffName(x.created_by))}</span>
        ${x.reversed_at ? `<p class="small late">Reversed: ${esc(x.reverse_reason)}</p>` : ''}</div>${x.reversed_at ? '' : `<button class="btn sm" data-reverse="${x.id}">Reverse</button>`}</div>`).join('') || '<p class="mute">No payments yet.</p>'}
      <div class="row">${['Issued', 'Partially paid'].includes(i.status) ? '<button class="btn gold" data-iact="pay">Record a payment</button>' : ''}${i.status !== 'Void' ? '<button class="btn bad" data-iact="void">Void invoice</button>' : ''}</div></section>` : ''}`;
}

// ---- deliverable page
function deliverablePage(id) {
  const isNew = id === 'new', fromP = isNew && newDocFor.proposal ? proposal(newDocFor.proposal) : null;
  const d = isNew ? { company_id: fromP?.company_id || newDocFor.company, contact_id: fromP?.contact_id || newDocFor.contact, proposal_id: fromP?.id || null, status: 'Draft', version: '1.0', checklist: {}, acceptance_criteria: STD.acceptance } : deliverable(id);
  if (!d) return '<p class="empty">That deliverable was not found.</p>';
  const locked = !['Draft', 'Revise and resubmit'].includes(d.status), dis = locked ? 'disabled' : '';
  const props = S.proposals.filter((p) => ['Accepted', 'Sent', 'Approved'].includes(p.status) || p.id === d.proposal_id).map((p) => [p.id, `${pver(p)}: ${coName(p.company_id)}, ${p.title}`]);
  const [maj, min] = String(d.version).split('.').map(Number);
  const versions = [...new Set([d.version, `${maj}.${(min || 0) + 1}`, `${maj + 1}.0`])];
  const ta = (n, l, ph, rows = 3) => `<label class="wide">${l}<textarea name="${n}" rows="${rows}" placeholder="${esc(ph)}" ${dis}>${esc(d[n] || '')}</textarea></label>`;
  return `<div class="head"><div><p class="small mute"><a href="#deliverables">Deliverables</a></p><h1>${isNew ? 'New deliverable' : `${esc(d.number)} v${esc(d.version)}: ${esc(d.title)}`}</h1></div>${isNew ? '' : docPill(d.status)}
    <span class="right row">${isNew ? '' : `<button class="btn" data-print="deliverable">Print or save PDF</button><button class="btn" data-audit>Change history</button>`}</span></div>
    ${d.status === 'Submitted' ? `<p class="demo">Submitted ${esc(when(d.submitted_at))}. Client review due ${esc(day(d.review_due))}; deemed accepted after ${esc(day(d.deemed_accepted_on))} if there is no response.</p>` : ''}
    ${d.decision_by ? `<p class="small"><b>Client decision:</b> ${esc(d.status)} by ${esc(d.decision_by)}${d.decision_title ? `, ${esc(d.decision_title)}` : ''} on ${esc(day(d.decision_date))}. ${esc(d.decision_note || '')}</p>` : ''}
    <form class="stack" data-docform="deliverable" data-id="${esc(isNew ? '' : id)}" novalidate>
    <section class="card stack"><h2>Client and project</h2><div class="two"><label class="wide">Proposal<select name="proposal_id" ${isNew ? '' : 'disabled'}>${options(props, d.proposal_id, 'Not tied to a proposal')}</select></label></div>${clientFields(d, locked || !!d.proposal_id || !isNew)}</section>
    <section class="card stack"><h2>Document control</h2><div class="two">
      <label class="wide">Deliverable title<input name="title" value="${esc(d.title || '')}" required ${dis}></label>
      <label>Type<select name="type" required ${dis}>${options(DTYPES, d.type, 'Choose…')}</select></label>
      <label>ADDIE phase<select name="phase" ${dis}>${options(PHASES, d.phase, 'Choose…')}</select></label>
      <label>Version<select name="version" ${dis}>${options(versions, d.version)}</select></label>
      <label>Due date<input type="date" name="due_date" value="${esc(d.due_date || '')}" ${dis}></label>
      <label>Format<select name="format" ${dis}>${options(DFORMATS, d.format, 'Choose…')}</select></label>
      <label>Where the file is (link)<input name="location" value="${esc(d.location || '')}" placeholder="Google Drive or LMS link" ${dis}></label></div>
      <p class="small mute">Versioning: minor (1.1) for corrections, major (2.0) for a new edition after a client decision. The number is set by the Workspace.</p></section>
    <section class="card stack"><h2>Content</h2><div class="two">${ta('purpose', 'Purpose', 'Why this deliverable exists and who uses it.')}${ta('summary', 'Summary', 'What is in it and the key findings or design decisions.')}
      ${ta('contents', 'Contents', 'One item per line: sections, modules, files.', 4)}${ta('acceptance_criteria', 'Acceptance criteria', '', 4)}${ta('notes', 'Notes for the reviewer', 'Open questions, known limits.', 2)}</div></section>
    ${designSection(d, dis)}
    <section class="card stack"><h2>Quality and accessibility checklist</h2><p class="small mute">Every item must be done or not applicable before it can be submitted.</p>
      <div class="checks">${CHECKS.map(([k, l]) => `<label>${l}<select name="chk_${k}" ${dis}>${options([['', 'Not done'], ['true', 'Done'], ['na', 'Not applicable']], d.checklist?.[k] === true ? 'true' : d.checklist?.[k] || '')}</select></label>`).join('')}</div></section>
    ${locked ? '' : `<div class="row"><button class="btn gold">${isNew ? 'Create deliverable' : 'Save changes'}</button>${isNew ? '' : '<button type="button" class="btn gold" data-dact="submit">Submit for client review</button>'}</div>`}</form>
    ${d.status === 'Submitted' ? `<section class="card stack"><h2>Client decision</h2><div class="row"><button class="btn gold" data-dact="decide">Record the client's decision</button>${d.deemed_accepted_on <= dayKey() ? '<button class="btn" data-dact="deemed">Mark deemed accepted</button>' : ''}</div></section>` : ''}`;
}


// ---- design document (a deliverable of type "Learning blueprint / design document")
const DESIGN_TYPE = 'Learning blueprint / design document';
const BLOOM = ['Remember: identify, list, recall', 'Understand: explain, describe, summarize', 'Apply: demonstrate, use, complete', 'Analyze: compare, troubleshoot, distinguish', 'Evaluate: assess, decide, justify', 'Create: design, plan, produce'];
const ACTIVITIES = ['Presentation / demonstration', 'Guided practice', 'Branching scenario', 'Software simulation', 'Case study', 'Role play', 'Group discussion', 'Knowledge check', 'Job aid walkthrough', 'Video'];
const DCHOICES = {
  modality: ['Instructor-led, in person', 'Instructor-led, virtual', 'Self-paced eLearning', 'Blended', 'Microlearning series', 'On-the-job / job aids'],
  tool: ['Articulate Storyline', 'Articulate Rise', 'Adobe Captivate', 'iSpring', 'Microsoft PowerPoint', 'Griffin Academy (built-in)', 'Custom HTML', 'Not applicable'],
  standard: ['SCORM 1.2', 'SCORM 2004 4th edition', 'xAPI', 'cmi5', 'Not applicable (no LMS)'],
  lms: ['Griffin Academy', 'Client LMS', 'Canvas', 'Moodle', 'Oracle Learning', 'Cornerstone', 'Workday Learning', 'Other', 'None'],
  reading: ['Grade 6 to 8', 'Grade 9 to 10', 'Grade 11 to 12', 'College / professional'],
  tone: ['Conversational', 'Professional', 'Formal / regulatory'],
  narration: ['None', 'Text-to-speech', 'Professional voice-over', 'Facilitator-delivered'],
  passing: ['70 percent', '80 percent', '90 percent', '100 percent (compliance)', 'Completion only'],
  attempts: ['1', '2', '3', 'Unlimited'],
  devices: ['Desktop only', 'Desktop and tablet', 'Desktop, tablet and phone (responsive)'],
};
const KIRK = ['Level 1: Reaction', 'Level 2: Learning', 'Level 3: Behavior', 'Level 4: Results', 'ROI'];
const dsel = (n, v, dis, blank = 'Choose…') => `<select name="dz_${n}" ${dis}>${options(DCHOICES[n], v, blank)}</select>`;
function objRow(o = {}, dis = '') {
  return `<tr data-obj><td><select name="verb" aria-label="Bloom level" ${dis}>${options(BLOOM, o.verb, 'Level…')}</select></td><td><input name="text" value="${esc(o.text || '')}" placeholder="Learners will be able to…" aria-label="Objective" ${dis}></td>
    <td><input name="measure" value="${esc(o.measure || '')}" placeholder="How it is measured" aria-label="Measured by" ${dis}></td><td>${dis ? '' : '<button type="button" class="btn sm" data-rmrow>Remove</button>'}</td></tr>`;
}
function modRow(m = {}, dis = '') {
  return `<tr data-mod><td><input name="mod_title" value="${esc(m.title || '')}" placeholder="Module title" aria-label="Module title" ${dis}></td><td><input name="objs" value="${esc(m.objs || '')}" placeholder="1, 2" aria-label="Objectives covered" ${dis} style="max-width:90px"></td>
    <td><select name="activity" aria-label="Main activity" ${dis}>${options(ACTIVITIES, m.activity, 'Activity…')}</select></td><td><input type="number" name="minutes" value="${esc(m.minutes ?? '')}" min="1" max="600" aria-label="Minutes" ${dis} style="max-width:90px"></td>
    <td><input name="assess" value="${esc(m.assess || '')}" placeholder="Knowledge check, scenario…" aria-label="Assessment" ${dis}></td><td>${dis ? '' : '<button type="button" class="btn sm" data-rmrow>Remove</button>'}</td></tr>`;
}
function designSection(d, dis) {
  const z = d.design || {};
  const t = (n, l, ph, rows = 3) => `<label class="wide">${l}<textarea name="dz_${n}" rows="${rows}" placeholder="${esc(ph)}" ${dis}>${esc(z[n] || '')}</textarea></label>`;
  const i = (n, l, ph = '', type = 'text') => `<label>${l}<input type="${type}" name="dz_${n}" value="${esc(z[n] ?? '')}" placeholder="${esc(ph)}" ${dis}></label>`;
  return `<section class="card stack" data-design ${d.type === DESIGN_TYPE ? '' : 'hidden'}><h2>Design document</h2>
    <h3>1. Business need and goals</h3><div class="two">${i('course', 'Course or program title')}${i('code', 'Course code', 'HSP-120')}
      ${t('goal', 'Business goal', 'The organizational result this training supports (for example, cut onboarding time from 8 weeks to 5).')}
      ${t('gap', 'Performance gap', 'What people do now versus what they need to do, from the needs analysis.')}
      ${t('metrics', 'Success measures', 'The numbers that will show it worked, with the baseline.', 2)}</div>
    <h3>2. Audience</h3><div class="two">${i('audience', 'Primary audience', 'Frontline supervisors, 40 learners')}${i('prereq', 'Prerequisites', 'None, or the course required first')}
      <label>Reading level${dsel('reading', z.reading, dis)}</label><label>Tone${dsel('tone', z.tone, dis)}</label>
      ${t('learner_notes', 'What we know about the learners', 'Experience, motivation, constraints, technology access, accommodations.', 2)}</div>
    <h3>3. Learning objectives</h3><p class="small mute">One measurable objective per row. Pick the Bloom level that matches the verb.</p>
      <div class="lines"><table><thead><tr><th>Level</th><th>Objective</th><th>Measured by</th><th></th></tr></thead><tbody data-objs>${(z.objectives?.length ? z.objectives : [{}]).map((o) => objRow(o, dis)).join('')}</tbody></table></div>
      ${dis ? '' : '<button type="button" class="btn sm" data-addrow="obj">Add objective</button>'}
    <h3>4. Delivery</h3><div class="two"><label>Modality${dsel('modality', z.modality, dis)}</label>${i('seat_time', 'Total seat time (minutes)', '', 'number')}
      <label>Authoring tool${dsel('tool', z.tool, dis)}</label><label>Tracking standard${dsel('standard', z.standard, dis)}</label>
      <label>Hosted in${dsel('lms', z.lms, dis)}</label><label>Devices${dsel('devices', z.devices, dis)}</label><label>Narration${dsel('narration', z.narration, dis)}</label>${i('languages', 'Languages', 'English')}</div>
    <h3>5. Course outline</h3><div class="lines"><table><thead><tr><th>Module</th><th>Objectives</th><th>Main activity</th><th>Minutes</th><th>Assessment</th><th></th></tr></thead>
      <tbody data-mods>${(z.modules?.length ? z.modules : [{}]).map((m) => modRow(m, dis)).join('')}</tbody></table></div>${dis ? '' : '<button type="button" class="btn sm" data-addrow="mod">Add module</button>'}
    <h3>6. Instructional and assessment strategy</h3><div class="two">${t('strategy', 'Instructional strategy', 'How the course teaches: for example, scenario-based practice built on real situations from the needs analysis, with feedback after each choice.')}
      <label>Passing score${dsel('passing', z.passing, dis)}</label><label>Attempts allowed${dsel('attempts', z.attempts, dis)}</label>
      ${t('assessment', 'Assessment approach', 'Final quiz, scenario, observed skills check, manager sign-off.', 2)}</div>
    <h3>7. Evaluation plan</h3><fieldset class="phases" ${dis}><legend>Kirkpatrick levels measured</legend>${KIRK.map((k) => `<label class="check"><input type="checkbox" name="dz_kirk" value="${k}"${(z.kirk || []).includes(k) ? ' checked' : ''}>${k}</label>`).join('')}</fieldset>
      <div class="two">${t('evaluation', 'How and when each level is measured', 'Level 1 survey at completion; Level 2 pre and post test; Level 3 manager checklist at 60 days…', 2)}</div>
    <h3>8. Accessibility, review and risks</h3><div class="two"><label>Accessibility standard<select name="dz_access" ${dis}>${options(['WCAG 2.1 AA and Section 508', 'WCAG 2.2 AA and Section 508'], z.access || 'WCAG 2.1 AA and Section 508')}</select></label>
      ${i('sme', 'Subject matter experts', 'Names and roles')}${i('approver', 'Client approver', 'Name and title')}
      ${t('review_plan', 'Review and build schedule', 'Design document, storyboard (alpha), beta and final, with dates. Includes the review cycles in the proposal.', 2)}
      ${t('risks', 'Risks, dependencies and assumptions', 'SME availability, system access, policy changes pending…', 2)}</div></section>`;
}
function readDesign(form) {
  const z = {}; $$('[name^="dz_"]', form).forEach((x) => { if (x.name !== 'dz_kirk') z[x.name.slice(3)] = x.type === 'number' ? (x.value === '' ? null : Number(x.value)) : x.value.trim(); });
  z.kirk = $$('[name=dz_kirk]:checked', form).map((x) => x.value);
  const rows = (sel, keys) => $$(sel, form).map((tr) => Object.fromEntries(keys.map((k) => { const x = $(`[name=${k}]`, tr); return [k, x.type === 'number' ? (x.value === '' ? null : Number(x.value)) : x.value.trim()]; }))).filter((r) => Object.values(r).some((v) => v !== '' && v !== null));
  z.objectives = rows('[data-obj]', ['verb', 'text', 'measure']); z.modules = rows('[data-mod]', ['mod_title', 'objs', 'activity', 'minutes', 'assess']).map(({ mod_title: title, ...m }) => ({ title, ...m }));
  return z;
}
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

// ---- documents on a company or contact page
function docsCard(kind, id) {
  const key = kind === 'company' ? 'company_id' : 'contact_id';
  const ps = S.proposals.filter((p) => p[key] === id), is = S.invoices.filter((i) => i[key] === id), ds = S.deliverables.filter((d) => d[key] === id);
  const open = is.filter((i) => ['Issued', 'Partially paid'].includes(i.status)).reduce((a, i) => a + Number(i.balance), 0);
  return `<details class="card" open data-keep="docs"><summary>Proposals and billing</summary>
    ${open ? `<p class="small">Balance due: <b>${money(open)}</b></p>` : ''}
    ${ps.map((p) => `<div class="item"><div><a href="#proposal-${p.id}"><b>${esc(pver(p))}</b></a> <span class="small mute">${esc(p.title)}</span></div>${docPill(p.status)}</div>`).join('')}
    ${is.map((i) => `<div class="item"><div><a href="#invoice-${i.id}"><b>${esc(i.number || 'Draft invoice')}</b></a> <span class="small mute">${money(i.total)}</span></div>${docPill(invStatus(i))}</div>`).join('')}
    ${ds.map((d) => `<div class="item"><div><a href="#deliverable-${d.id}"><b>${esc(d.number)} v${esc(d.version)}</b></a> <span class="small mute">${esc(d.title)}</span></div>${docPill(d.status)}</div>`).join('')}
    ${ps.length + is.length + ds.length ? '' : '<p class="mute">None yet.</p>'}
    <div class="row" style="margin-top:12px"><button class="btn sm" data-newdoc="proposals" data-for="${kind}:${id}">New proposal</button><button class="btn sm" data-newdoc="invoices" data-for="${kind}:${id}">New invoice</button></div></details>`;
}

// ---- saving
const fval = (form, n) => tidy(form.elements[n]?.value);
async function saveDoc(form) {
  const kind = form.dataset.docform, id = form.dataset.id || null;
  const bad = $$('input,select,textarea', form).find((x) => !x.disabled && !x.hidden && !x.checkValidity());
  if (bad) { bad.focus(); throw new Error(`${bad.closest('label')?.firstChild.textContent.trim() || bad.getAttribute('aria-label') || 'A field'}: ${bad.validationMessage}`); }
  const company_id = fval(form, 'company_id'), contact_id = fval(form, 'contact_id');
  if (kind === 'proposal') {
    const row = { company_id, contact_id, title: fval(form, 'title'), engagement_type: fval(form, 'engagement_type'), delivery_mode: fval(form, 'delivery_mode'), audience: fval(form, 'audience'),
      learners: fval(form, 'learners') ? Number(fval(form, 'learners')) : null, start_date: fval(form, 'start_date'), end_date: fval(form, 'end_date'), valid_days: Number(fval(form, 'valid_days')),
      phases: $$('[name=phases]:checked', form).map((x) => x.value), summary: fval(form, 'summary'), needs: fval(form, 'needs'), out_of_scope: fval(form, 'out_of_scope'), assumptions: fval(form, 'assumptions'),
      payment_schedule: fval(form, 'payment_schedule'), payment_terms: fval(form, 'payment_terms'), travel: fval(form, 'travel'), review_days: Number(fval(form, 'review_days')),
      review_cycles: Number(fval(form, 'review_cycles')), discount_pct: Number(fval(form, 'discount_pct')), discount_reason: fval(form, 'discount_reason') };
    if (!row.company_id) throw new Error('Choose the client organization.');
    if (row.discount_pct && !row.discount_reason) throw new Error('Give a reason for the discount.');
    if (!row.discount_pct) row.discount_reason = null;
    const lines = readLines(form);
    if (!lines.length) throw new Error('Add at least one line.');
    lines.forEach((l) => { if (!l.code || !l.description || !(l.hours > 0) || !(l.rate > 0)) throw new Error(`Line ${l.sort + 1}: choose a service and enter a description, hours and rate.`); });
    const saved = id ? await api.update('crm_proposals', id, row) : await api.insert('crm_proposals', row);
    await saveLines('crm_proposal_lines', 'proposal_id', saved.id, lines, S.plines.filter((l) => l.proposal_id === id));
    docDirty = false; await reload(); toast(id ? 'Proposal saved.' : `Proposal ${saved.number} created.`);
    if (!id) go(`proposal-${saved.id}`);
  } else if (kind === 'invoice') {
    const num = (n) => Number(fval(form, n) || 0);
    const row = { company_id, contact_id, proposal_id: fval(form, 'proposal_id'), project: fval(form, 'project'), po_number: fval(form, 'po_number'), terms: fval(form, 'terms'),
      invoice_date: fval(form, 'invoice_date') || dayKey(), period_start: fval(form, 'period_start'), period_end: fval(form, 'period_end'), notes: fval(form, 'notes'),
      discount: num('discount'), discount_reason: fval(form, 'discount_reason'), reimbursables: num('reimbursables'), tax: num('tax') };
    if (!row.company_id && !row.proposal_id) throw new Error('Choose the client organization.');
    if (row.discount && !row.discount_reason) throw new Error('Give a reason for the discount.');
    if (!row.discount) row.discount_reason = null;
    const lines = readLines(form);
    if (!lines.length) throw new Error('Add at least one line.');
    lines.forEach((l) => { if (!l.code || !l.description || !(l.hours > 0) || !(l.rate > 0)) throw new Error(`Line ${l.sort + 1}: choose a service and enter a description, hours and rate.`); });
    const saved = id ? await api.update('crm_invoices', id, row) : await api.insert('crm_invoices', row);
    await saveLines('crm_invoice_lines', 'invoice_id', saved.id, lines, S.ilines.filter((l) => l.invoice_id === id));
    docDirty = false; await reload(); toast(id ? 'Draft saved.' : 'Draft invoice created.');
    if (!id) go(`invoice-${saved.id}`);
  } else {
    const checklist = Object.fromEntries(CHECKS.map(([k]) => [k, form.elements[`chk_${k}`].value]).filter(([, v]) => v).map(([k, v]) => [k, v === 'true' ? true : v]));
    const row = { contact_id, title: fval(form, 'title'), type: fval(form, 'type'), phase: fval(form, 'phase'), version: fval(form, 'version') || '1.0', due_date: fval(form, 'due_date'),
      format: fval(form, 'format'), location: fval(form, 'location'), purpose: fval(form, 'purpose'), summary: fval(form, 'summary'), contents: fval(form, 'contents'),
      acceptance_criteria: fval(form, 'acceptance_criteria'), notes: fval(form, 'notes'), checklist };
    if (row.type === DESIGN_TYPE) row.design = readDesign(form);
    if (!id) { row.proposal_id = fval(form, 'proposal_id'); row.company_id = company_id || (row.proposal_id && proposal(row.proposal_id)?.company_id); }
    if (!id && !row.company_id) throw new Error('Choose a proposal or the client organization.');
    if (!row.title || !row.type) throw new Error('Enter the title and type.');
    const saved = id ? await api.update('crm_deliverables', id, row) : await api.insert('crm_deliverables', row);
    docDirty = false; await reload(); toast(id ? 'Deliverable saved.' : `Deliverable ${saved.number} created.`);
    if (!id) go(`deliverable-${saved.id}`);
  }
}

// ---- printing: a clean, letter-size page the browser can save as PDF
function letterhead(kind, number, sub) {
  return `<header class="lh"><div><img src="./assets/emblem.jpg" alt=""><div><b>${GC.name}</b><span>${GC.motto}</span></div></div><div class="r"><h1>${kind}</h1><p>${esc(number)}</p>${sub || ''}</div></header>
    <p class="from">${GC.street}, ${GC.city} | ${GC.phone} | ${GC.web}<br>${GC.ids}</p>`;
}
const snapOrLive = (r) => r.client || JSON.parse(JSON.stringify((() => { const c = company(r.company_id) || {}, k = contact(r.contact_id);
  return { company: c.name, street: c.street, city: c.city, state: c.state, zip: c.zip, phone: c.phone, email: c.email, contact: k && fullName(k), title: k && (contactsAt(r.company_id).find((x) => x.c.id === k.id)?.title || k.position), contact_email: k && (k.company_email || k.personal_email) }; })()));
const addr = (s) => `<b>${esc(s.company || '')}</b><br>${s.contact ? `Attention: ${esc(s.contact)}${s.title ? `, ${esc(s.title)}` : ''}<br>` : ''}${esc(s.street || '')}<br>${esc([[s.city, s.state].filter(Boolean).join(', '), s.zip].filter(Boolean).join(' '))}${s.contact_email ? `<br>${esc(s.contact_email)}` : ''}`;
const para = (t) => esc(t || '').split(/\n+/).filter(Boolean).map((x) => `<p>${x}</p>`).join('');
function printDoc(kind, id) {
  let html = '';
  if (kind === 'proposal') {
    const p = proposal(id), s = snapOrLive(p), lines = S.plines.filter((l) => l.proposal_id === id);
    const draft = !['Sent', 'Accepted', 'Declined', 'Expired'].includes(p.status);
    html = `${draft ? '<p class="wm">DRAFT, NOT YET SENT</p>' : ''}${letterhead('Proposal', pver(p), `<p>${esc(day((p.sent_at || p.updated_at).slice(0, 10)))}</p>${p.valid_until ? `<p>Valid until ${esc(day(p.valid_until))}</p>` : `<p>Valid ${p.valid_days} days</p>`}`)}
      <section class="to">${addr(s)}</section><h2>${esc(p.title)}</h2>
      <table class="kv"><tr><th>Engagement</th><td>${esc(p.engagement_type || '–')}</td><th>Delivery</th><td>${esc(p.delivery_mode || '–')}</td></tr><tr><th>Audience</th><td>${esc(p.audience || '–')}${p.learners ? `, about ${p.learners} learners` : ''}</td><th>Timeline</th><td>${p.start_date ? esc(day(p.start_date)) : 'TBD'} to ${p.end_date ? esc(day(p.end_date)) : 'TBD'}</td></tr><tr><th>Phases</th><td colspan="3">${esc((p.phases || []).join(', ') || '–')}</td></tr></table>
      <h3>Executive summary</h3>${para(p.summary)}<h3>Understanding of your needs</h3>${para(p.needs)}
      <h3>Investment</h3><table class="lines"><thead><tr><th>Service</th><th>Billed at</th><th class="num">Hours</th><th class="num">Rate per hour</th><th class="num">Amount</th></tr></thead><tbody>
      ${lines.map((l) => `<tr><td>${esc(l.description)}<br><span class="mute">${esc(l.phase || '')}</span></td><td>${esc(l.milestone || '')}</td><td class="num">${Number(l.hours).toLocaleString()}</td><td class="num">${money(l.rate)}</td><td class="num">${money(l.amount)}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td colspan="2">Total hours</td><td class="num">${Number(p.hours).toLocaleString()}</td><td>Subtotal</td><td class="num">${money(p.subtotal)}</td></tr>${Number(p.discount) ? `<tr><td colspan="4">Discount (${Number(p.discount_pct)} percent): ${esc(p.discount_reason)}</td><td class="num">-${money(p.discount)}</td></tr>` : ''}<tr class="grand"><td colspan="4">Total investment</td><td class="num">${money(p.total)}</td></tr></tfoot></table>
      <h3>Payment and review terms</h3><p>Payment schedule ${esc(p.payment_schedule)}, invoiced at each milestone, ${esc(p.payment_terms)}. Travel: ${esc(p.travel)}. Clients review each deliverable within ${p.review_days} business days; courses include ${p.review_cycles} review cycles and other deliverables one revision round. Changes in scope are handled by a written change order.</p>
      <h3>Out of scope</h3>${para(p.out_of_scope)}<h3>Assumptions and terms</h3>${para(p.assumptions)}
      <h3>Acceptance</h3><table class="sign"><tr><td>For ${esc(s.company || 'the client')}<br><br>Signature ______________________<br>Name and title ___________________<br>Date ___________</td><td>For Griffin Consulting<br><br>Signature ______________________<br>Name and title ___________________<br>Date ___________</td></tr></table>`;
  } else if (kind === 'invoice') {
    const i = invoice(id), s = snapOrLive(i), lines = S.ilines.filter((l) => l.invoice_id === id), p = i.proposal_id && proposal(i.proposal_id);
    html = `${i.status === 'Draft' ? '<p class="wm">DRAFT, NOT YET ISSUED</p>' : i.status === 'Void' ? '<p class="wm">VOID</p>' : ''}${letterhead('Invoice', i.number || 'Draft', `<p>Date ${esc(day(i.invoice_date))}</p><p>Terms ${esc(i.terms)}</p>${i.due_date ? `<p><b>Due ${esc(day(i.due_date))}</b></p>` : ''}`)}
      <section class="to">${addr(s)}</section>
      <table class="kv"><tr><th>Project</th><td>${esc(i.project || '–')}</td><th>Proposal</th><td>${p ? esc(pver(p)) : '–'}</td></tr><tr><th>PO number</th><td>${esc(i.po_number || '–')}</td><th>Service period</th><td>${i.period_start ? `${esc(day(i.period_start))} to ${esc(day(i.period_end || i.period_start))}` : '–'}</td></tr></table>
      <table class="lines"><thead><tr><th>Date</th><th>Description</th><th class="num">Qty (hours)</th><th class="num">Rate (per hour)</th><th class="num">Amount</th></tr></thead><tbody>
      ${lines.map((l) => `<tr><td>${l.work_date ? esc(day(l.work_date)) : ''}</td><td>${esc(l.description)}</td><td class="num">${Number(l.hours).toLocaleString()}</td><td class="num">${money(l.rate)}</td><td class="num">${money(l.amount)}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td colspan="2">Total hours</td><td class="num">${Number(i.hours).toLocaleString()}</td><td>Subtotal</td><td class="num">${money(i.subtotal)}</td></tr>
      ${Number(i.discount) ? `<tr><td colspan="4">Discount: ${esc(i.discount_reason)}</td><td class="num">-${money(i.discount)}</td></tr>` : ''}${Number(i.reimbursables) ? `<tr><td colspan="4">Reimbursable expenses, at cost</td><td class="num">${money(i.reimbursables)}</td></tr>` : ''}${Number(i.tax) ? `<tr><td colspan="4">Sales tax</td><td class="num">${money(i.tax)}</td></tr>` : ''}
      <tr><td colspan="4">Total</td><td class="num">${money(i.total)}</td></tr>${Number(i.paid) ? `<tr><td colspan="4">Payments received</td><td class="num">-${money(i.paid)}</td></tr>` : ''}<tr class="grand"><td colspan="4">Balance due</td><td class="num">${money(i.balance)}</td></tr></tfoot></table>
      ${i.notes ? `<h3>Notes</h3>${para(i.notes)}` : ''}
      <h3>How to pay</h3><p>Checks payable to Griffin Property and Holdings LLC, mailed to ${GC.street}, ${GC.city}. For ACH or card payment, contact us at ${GC.phone} and we will send secure instructions. Please include the invoice number with your payment. Late balances may be charged as stated in the agreement.</p><p class="thanks">Thank you for your business.</p>`;
  } else {
    const d = deliverable(id), s = snapOrLive(d), p = d.proposal_id && proposal(d.proposal_id);
    html = `${letterhead('Deliverable', `${d.number} v${d.version}`, `<p>${esc(d.status)}</p>`)}<section class="to">${addr(s)}</section><h2>${esc(d.title)}</h2>
      <table class="kv"><tr><th>Type</th><td>${esc(d.type)}</td><th>Phase</th><td>${esc(d.phase || '–')}</td></tr><tr><th>Proposal</th><td>${p ? esc(pver(p)) : '–'}</td><th>Format</th><td>${esc(d.format || '–')}</td></tr>
      <tr><th>Submitted</th><td>${d.submitted_at ? esc(when(d.submitted_at)) : 'Not yet'}</td><th>Review due</th><td>${d.review_due ? esc(day(d.review_due)) : '–'}</td></tr>${d.location ? `<tr><th>File</th><td colspan="3">${esc(d.location)}</td></tr>` : ''}</table>
      <h3>Purpose</h3>${para(d.purpose)}<h3>Summary</h3>${para(d.summary)}<h3>Contents</h3><ul>${esc(d.contents || '').split('\n').filter(Boolean).map((x) => `<li>${x}</li>`).join('')}</ul>
      ${d.type === DESIGN_TYPE ? printDesign(d) : ''}
      <h3>Acceptance criteria</h3><ul>${esc(d.acceptance_criteria || '').split('\n').filter(Boolean).map((x) => `<li>${x}</li>`).join('')}</ul>
      <h3>Quality and accessibility checks</h3><ul class="cl">${CHECKS.map(([k, l]) => `<li>${d.checklist?.[k] === true ? '&#9745;' : d.checklist?.[k] === 'na' ? 'N/A' : '&#9744;'} ${l}</li>`).join('')}</ul>
      <h3>Review</h3><p>Please review within 5 business days and return consolidated feedback. A deliverable not reviewed within 10 business days of submission is deemed accepted.</p>
      <h3>Client decision</h3><p>${['Accepted', 'Accepted with minor changes', 'Revise and resubmit'].map((x) => `${d.status === x ? '&#9745;' : '&#9744;'} ${x}`).join(' &nbsp; ')}</p>
      <table class="sign"><tr><td>Name and title: ${d.decision_by ? esc(`${d.decision_by}${d.decision_title ? `, ${d.decision_title}` : ''}`) : '______________________'}<br><br>Signature ______________________</td><td>Date: ${d.decision_date ? esc(day(d.decision_date)) : '___________'}<br><br>Comments: ${esc(d.decision_note || '')}</td></tr></table>`;
  }
  let root = $('#print-root'); if (!root) { root = document.createElement('div'); root.id = 'print-root'; document.body.append(root); }
  root.innerHTML = `<article class="sheet">${html}<footer>${GC.dba}. Page generated ${esc(when(new Date()))}.</footer></article>`;
  setTimeout(() => window.print(), 50);
}

// ---- events for these pages
let newDocFor = {};
document.addEventListener('click', (e) => {
  if (!me) return;
  const b = e.target.closest('button'); if (!b || b.closest('#dialog-root')) return;
  const d = b.dataset, { page, id } = route();
  if (d.newdoc) {
    const [k, rid] = (d.for || ':').split(':'); newDocFor = { company: k === 'company' ? rid : k === 'contact' ? companiesOf(rid)[0]?.id : null, contact: k === 'contact' ? rid : null, proposal: d.from || null };
    docDirty = false; return go(`${{ proposals: 'proposal', invoices: 'invoice', deliverables: 'deliverable' }[d.newdoc]}-new`);
  }
  if (d.print) return printDoc(d.print, id);
  if (d.pact) {
    if (docDirty) return toast('Save your changes first.', true);
    const p = proposal(id), labels = { accept: 'Client accepted', decline: 'Client declined', expire: 'Mark expired', revise: 'Revise', withdraw: 'Withdraw', return: 'Return to draft' };
    if (d.pact === 'send') {
      const c = company(p.company_id), miss = ['street', 'city', 'state', 'zip'].filter((f) => !c?.[f]);
      return confirmBox('Mark as sent', `${miss.length ? `The CRM record has no ${miss.join(', ')}. ` : ''}This locks ${p.number}, saves the client's details as they are now, starts the ${p.valid_days}-day validity period and posts it to ${c?.name}'s timeline. Print or save the PDF and send it from your email.`, 'Mark as sent', () => act('proposal', id, 'send'));
    }
    if (['submit', 'approve'].includes(d.pact)) return attempt(async () => { await act('proposal', id, d.pact); toast(d.pact === 'submit' ? 'Sent for approval.' : 'Approved.'); }, b);
    const needNote = ['decline', 'revise', 'return', 'withdraw'].includes(d.pact) || (d.pact === 'accept' && p.valid_until < dayKey());
    return dialog({ title: labels[d.pact], action: labels[d.pact], body: `<label>Note${needNote ? '' : ' (optional)'}<textarea name="note" rows="3" ${needNote ? 'required' : ''} placeholder="${d.pact === 'decline' ? 'Why they declined' : d.pact === 'revise' ? 'What is changing in this version' : ''}"></textarea></label>${d.pact === 'revise' ? `<p class="small mute">The proposal returns to draft as v${p.revision + 2}.0. The version that was sent stays in the change history.</p>` : ''}`,
      async onSave(f) { await act('proposal', id, d.pact, tidy(f.elements.note.value)); toast('Done.'); } });
  }
  if (d.invfrom) {
    const p = proposal(d.invfrom), shares = p.payment_schedule.match(/\d+/g)?.map(Number).filter((n) => n < 100) || [];
    return dialog({ title: 'Create invoice from proposal', action: 'Create draft', body: `<p>${esc(pver(p))}, ${money(p.total)}. Payment schedule ${esc(p.payment_schedule)}.</p>
      <div class="two"><label>Bill<select name="share">${options([['100', 'All of it (100 percent)'], ...shares.map((n) => [String(n), `${n} percent`])], String(shares[0] || 100))}</select></label>
      <label>Label<select name="label">${options(MILESTONES, MILESTONES[0])}</select></label></div><p class="small mute">The hours on each line are scaled to the share. You can adjust the draft before issuing it.</p>`,
      async onSave(f) { const inv = await api.rpc('crm_invoice_from_proposal', { p_proposal: p.id, p_share: Number(f.share.value), p_label: f.label.value }); await reload(); go(`invoice-${inv}`); } });
  }
  if (d.iact) {
    const i = invoice(id);
    if (d.iact !== 'void' && docDirty) return toast('Save the draft first.', true);
    if (d.iact === 'issue') {
      const p = i.proposal_id && proposal(i.proposal_id), billed = p ? S.invoices.filter((x) => x.proposal_id === p.id && !['Draft', 'Void'].includes(x.status)).reduce((a, x) => a + Number(x.total), 0) : 0;
      const over = p && billed + Number(i.total) > Number(p.total);
      return dialog({ title: 'Issue invoice', action: 'Issue', body: `<p>Issue this invoice for <b>${money(i.total)}</b> to ${esc(coName(i.company_id))}? It gets the next invoice number, is locked, and is due ${esc(i.terms.toLowerCase())}.</p>
        ${over ? `<p class="err">This would bill ${money(billed + Number(i.total))} against an accepted proposal of ${money(p.total)}.</p><label>Reason (for example, an approved change order)<input name="note" required></label>` : '<input type="hidden" name="note">'}`,
        async onSave(f) { await act('invoice', id, 'issue', tidy(f.elements.note.value)); toast('Invoice issued.'); } });
    }
    if (d.iact === 'void') {
      return dialog({ title: i.status === 'Draft' ? 'Delete draft' : 'Void invoice', danger: true, action: i.status === 'Draft' ? 'Delete' : 'Void', body: `<label>Reason<input name="note" required></label><p class="small mute">${i.status === 'Draft' ? 'Drafts have no number yet, so nothing is skipped.' : 'A voided invoice keeps its number and stays on record.'}</p>`,
        async onSave(f) { const r = await api.rpc('crm_doc_action', { p_kind: 'invoice', p_id: id, p_action: 'void', p_note: f.elements.note.value.trim(), p_extra: {} }); docDirty = false; await reload(); if (r?.deleted) go('invoices'); } });
    }
    if (d.iact === 'pay') {
      return dialog({ title: 'Record a payment', action: 'Record payment', body: `<p>Balance due ${money(i.balance)}.</p><div class="two"><label>Amount<input type="number" name="amount" min="0.01" max="${i.balance}" step="0.01" value="${i.balance}" required></label>
        <label>Date received<input type="date" name="on" value="${dayKey()}" max="${dayKey()}" required></label><label>Method<select name="method">${options(['Check', 'ACH', 'Card', 'Wire', 'Other'], 'Check')}</select></label>
        <label>Check number or last 4 digits<input name="ref" maxlength="20"></label><label class="wide">Note<input name="note"></label></div><p class="small mute">Never enter a full account or card number.</p>`,
        async onSave(f) { await api.insert('crm_payments', { invoice_id: id, amount: Number(f.amount.value), received_on: f.on.value, method: f.method.value, reference: tidy(f.ref.value), note: tidy(f.elements.note.value) }); await reload(); toast('Payment recorded.'); } });
    }
  }
  if (d.reverse) {
    return dialog({ title: 'Reverse payment', danger: true, action: 'Reverse', body: '<label>Reason<input name="why" required placeholder="Check returned, entered twice…"></label><p class="small mute">The payment stays on record, marked reversed.</p>',
      async onSave(f) { await api.update('crm_payments', d.reverse, { reversed_at: new Date().toISOString(), reverse_reason: f.why.value.trim() }); await reload(); toast('Payment reversed.'); } });
  }
  if (d.dact) {
    const dv = deliverable(id);
    if (d.dact === 'submit') {
      if (docDirty) return toast('Save your changes first.', true);
      return confirmBox('Submit for client review', `Submit ${dv.number} v${dv.version} to ${coName(dv.company_id)}? It is locked while the client reviews it (5 business days), and is deemed accepted after 10 business days without a response.`, 'Submit', () => act('deliverable', id, 'submit'));
    }
    if (d.dact === 'deemed') return confirmBox('Deemed accepted', 'Record that the client did not respond within 10 business days, so the deliverable is accepted?', 'Record', () => act('deliverable', id, 'deemed'));
    const k = contact(dv.contact_id);
    return dialog({ title: 'Client decision', action: 'Record decision', body: `<div class="two"><label class="wide">Decision<select name="dec">${options([['accept', 'Accepted'], ['accept_minor', 'Accepted with minor changes'], ['revise', 'Revise and resubmit']], 'accept')}</select></label>
      <label>Decided by (client)<input name="by" value="${esc(k ? fullName(k) : '')}" required></label><label>Their title<input name="title" value="${esc(k?.position || '')}"></label>
      <label>Date of decision<input type="date" name="on" value="${dayKey()}" max="${dayKey()}" required></label><label class="wide">Comments<textarea name="note" rows="3" placeholder="Required for revise and resubmit"></textarea></label></div>`,
      async onSave(f) { await act('deliverable', id, f.dec.value, tidy(f.elements.note.value), { by: f.by.value, title: f.elements.title.value, date: f.on.value }); toast('Decision recorded.'); } });
  }
});
document.addEventListener('submit', (e) => {
  const f = e.target; if (!me || !f.dataset?.docform) return;
  e.preventDefault(); attempt(() => saveDoc(f), e.submitter);
});
document.addEventListener('input', (e) => { if (e.target.closest('[data-docform]')) docDirty = true; });
document.addEventListener('change', (e) => {
  if (e.target.closest('[data-docform]')) {
    docDirty = true;
    const f = e.target.form;
    if (e.target.name === 'discount_pct' || e.target.name === 'discount') { const w = $('[data-why]', f); w.hidden = !Number(e.target.value); $('input', w).required = !w.hidden; }
    if (e.target.name === 'proposal_id' && f.dataset.docform !== 'proposal') {
      const p = proposal(e.target.value);
      if (p && f.elements.company_id && !f.elements.company_id.disabled) { f.elements.company_id.value = p.company_id; f.elements.company_id.dispatchEvent(new Event('change')); if (p.contact_id) { f.elements.contact_id.value = p.contact_id; f.elements.contact_id.dispatchEvent(new Event('change')); } }
      if (p && f.elements.project && !f.elements.project.value) f.elements.project.value = p.title;
      if (p && f.elements.terms) f.elements.terms.value = p.payment_terms;
    }
  }
  if (e.target.dataset?.dfilter) { docFilter[e.target.dataset.dfilter] = e.target.value; render(); }
});
function afterDocRender() {
  const form = $('[data-docform]'); if (!form) return;
  wireClient(form);
  const kind = form.dataset.docform;
  if (kind === 'deliverable') {
    const sec = $('[data-design]', form);
    form.elements.type?.addEventListener('change', () => { sec.hidden = form.elements.type.value !== DESIGN_TYPE; if (!sec.hidden && !form.elements.phase.value) form.elements.phase.value = 'Design'; });
    sec.addEventListener('click', (e) => {
      const add = e.target.closest('[data-addrow]'), rm = e.target.closest('[data-rmrow]');
      if (add) { $(add.dataset.addrow === 'obj' ? '[data-objs]' : '[data-mods]', sec).insertAdjacentHTML('beforeend', add.dataset.addrow === 'obj' ? objRow() : modRow()); docDirty = true; }
      if (rm) { rm.closest('tr').remove(); docDirty = true; }
    });
  }
  if (kind === 'proposal') {
    wireLines(form, 'proposal', (s, h) => {
      const pct = Number(form.elements.discount_pct.value || 0), dsc = Math.round(s * pct) / 100;
      $('[data-t=h]', form).textContent = hrs(h); $('[data-t=s]', form).textContent = money(s); $('[data-t=d]', form).textContent = money(dsc); $('[data-t=t]', form).textContent = money(s - dsc);
    });
    form.elements.discount_pct.addEventListener('change', () => $('[data-lines]', form).dispatchEvent(new Event('input')));
  }
  if (kind === 'invoice') {
    const tot = () => { const s = readLines(form).reduce((a, l) => a + (l.hours || 0) * (l.rate || 0), 0), h = readLines(form).reduce((a, l) => a + (l.hours || 0), 0), n = (k) => Number(form.elements[k].value || 0);
      $('[data-t=h]', form).textContent = hrs(h); $('[data-t=s]', form).textContent = money(s); $('[data-t=t]', form).textContent = money(s - n('discount') + n('reimbursables') + n('tax')); };
    wireLines(form, 'invoice', tot);
    ['discount', 'reimbursables', 'tax'].forEach((k) => form.elements[k].addEventListener('input', tot));
  }
}

// ---------------------------------------------------------------- drawing and events
let theme = document.documentElement.dataset.theme;
function setTheme(t) { theme = document.documentElement.dataset.theme = t; try { localStorage.setItem('gc_theme', t); } catch { /* storage blocked */ } render(); }

let lastPage = '';
function render() {
  if (!me) return;
  const { page, id } = route(); const fn = PAGES[page] || PAGES.home; const here = page + (id || '');
  const current = { company: 'companies', contact: 'contacts', proposal: 'proposals', invoice: 'invoices', deliverable: 'deliverables' }[page] || page;
  const keepOpen = here === lastPage ? $$('[data-act][open]').map((d) => d.dataset.act) : [];
  const closed = $$('[data-keep]:not([open])').map((d) => d.dataset.keep);
  $('#app').innerHTML = `<div class="shell"><aside class="side"><a class="brand" href="#home"><img src="./assets/emblem.jpg" alt=""><div><b>Griffin Consulting</b><span>Workspace</span></div></a>
    <nav aria-label="Workspace">${nav().map(([k, l, n]) => `<a href="#${k}"${k === current ? ' aria-current="page"' : ''}>${l}${n ? `<span class="pill">${n}</span>` : ''}</a>`).join('')}</nav>
    <div class="foot"><a href="../academy/index.html">Griffin Academy</a><a href="../index.html">Company website</a><button class="btn sm" data-theme-btn>${theme === 'dark' ? 'Light theme' : 'Dark theme'}</button><button class="btn sm" data-signout>Sign out</button></div></aside>
    <main class="main" id="main">${api.demo ? '<p class="demo">Demo with made-up records. Try anything; it resets when you reload.</p>' : ''}<div class="bar"><div class="find"><input type="search" id="find" placeholder="Search companies and contacts" aria-label="Search companies and contacts" autocomplete="off"><div class="hits" hidden></div></div></div>${fn(id)}</main></div>`;
  keepOpen.forEach((a) => { const d = $(`[data-act="${CSS.escape(a)}"]`); if (d) d.open = true; });
  if (id && here === lastPage) closed.forEach((k) => { const d = $(`[data-keep="${k}"]`); if (d) d.open = false; });
  if (here !== lastPage) { window.scrollTo(0, 0); lastPage = here; docDirty = false; }
  afterDocRender();
}
async function open() {
  render(); const { page, id } = route();
  if (id && listOf(page).some((r) => r.id === id)) await attempt(async () => { await loadTimeline(page, id); if (route().id === id) render(); });
}
async function reload() {
  const d = await api.load(); S = { ...S, ...d }; me = S.staff.find((s) => s.user_id === uid && s.active) || null;
  if (!me) return noAccess();
  const { page, id } = route(); if (id && rec.id === id) await loadTimeline(page, id);
  render();
}
// pick up the other person's changes, but never while someone is typing
const busy = () => dialogOpen || docDirty || $$('[data-compose] input:not([type=file]),[data-compose] textarea,[data-follow] input').some((x) => x.value !== x.defaultValue)
  || $$('input[type=file]').some((x) => x.files.length) || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName);
const refresh = () => { if (me && !document.hidden && !busy()) reload().catch(() => {}); };

async function changeStatus(kind, id, status) {
  if (status === 'Lost') {
    return dialog({ title: 'Mark as lost', body: '<label>Reason lost<input name="why" required placeholder="Budget, timing, chose someone else…"></label>', async onSave(f) { await api.update(table(kind), id, { status, lost_reason: f.why.value.trim() }); await reload(); } });
  }
  if (await attempt(() => api.update(table(kind), id, { status, lost_reason: null }))) { toast(`Status set to ${status}.`); }
  await reload();
}

document.addEventListener('click', (e) => {
  if (!me) return;
  const b = e.target.closest('button'); if (!e.target.closest('.find')) { const h = $('.hits'); if (h) h.hidden = true; }
  if (!b || b.closest('#dialog-root')) return;
  const d = b.dataset, { page, id } = route(), r = id && listOf(page).find((x) => x.id === id);
  if ('themeBtn' in d) return setTheme(theme === 'dark' ? 'light' : 'dark');
  if ('signout' in d) return api.signOut();
  if (d.new) return editRecord(d.new);
  if (d.pipe) { filt.pipe = d.pipe; return render(); }
  if ('edit' in d) return editRecord(page, r);
  if ('newhere' in d) return editRecord('contact', { _company: id });
  if ('attach' in d) return attach(page, id);
  if (d.detach) return detach(S.links.find((l) => l.id === d.detach));
  if ('archive' in d) return confirmBox(r.archived ? 'Restore' : 'Archive', r.archived ? `Return ${label(page, r)} to the active list?` : `Archive ${label(page, r)}? It leaves the active lists, and you can restore it at any time.`, r.archived ? 'Restore' : 'Archive', async () => { await api.update(table(page), id, { archived: !r.archived }); await reload(); });
  if ('fdone' in d) return attempt(async () => { await api.update(table(page), id, { follow_up: null, follow_up_note: null }); await reload(); toast('Follow-up cleared.'); }, b);
  if (d.tab) { rec.tab = d.tab; return render(); }
  if ('all' in d) return $$('[data-timeline] details').forEach((x) => { x.open = !!d.all; });
  if ('more' in d) { rec.limit += 400; return attempt(async () => { await loadTimeline(page, id); render(); }, b); }
  if (d.file) { const w = api.demo ? null : window.open('', '_blank'); return attempt(async () => { const u = await api.fileUrl(d.file); if (w) w.location = u; else toast('Files open here once the Workspace is live.'); }, b).then((k) => { if (!k) w?.close(); }); }
  if (d.fix) { const a = rec.items.find((x) => x.id === d.fix); return dialog({ title: 'Edit wording', body: `<label>Text<textarea name="body" rows="8">${esc(a.body)}</textarea></label><p class="small mute">The entry will be marked as edited.</p>`, async onSave(f) { await api.update('crm_activities', a.id, { body: tidy(f.elements.body.value) }); await reload(); } }); }
  if ('audit' in d) return attempt(async () => { const list = await api.audit(id); const show = (k, x) => (x === null || x === '' ? 'blank' : k === 'owner' ? staffName(x) : Array.isArray(x) ? x.join(', ') || 'blank' : String(x));
    dialog({ title: 'Change history', wide: true, body: list.map((a) => `<div class="item"><div>${Object.entries(a.changes).map(([k, [o, n]]) => `<p><b>${esc(k.replace(/_/g, ' '))}</b>: ${esc(show(k, o))} → ${esc(show(k, n))}</p>`).join('')}<p class="small mute">${esc(staffName(a.by_user))}, ${when(a.at)}</p></div></div>`).join('') || '<p class="mute">No changes since it was added.</p>' }); }, b);
  if ('gmail' in d || 'sms' in d) {
    const form = b.closest('form'), f = form.elements; if (!form.reportValidity()) return;
    const href = 'gmail' in d ? `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(f.to.value)}&su=${encodeURIComponent(f.subject.value)}&body=${encodeURIComponent(f.body.value)}` : `sms:+1${digits(f.to.value)}?&body=${encodeURIComponent(f.body.value)}`;
    if ('gmail' in d) window.open(href, '_blank', 'noopener'); else { f.dir.value = 'out'; location.href = href; }
    return attempt(() => submitActivity(page, r, form), b);
  }
  if (d.convert) {
    const l = S.leads.find((x) => x.id === d.convert), f = l.fields || {}, org = tidy(f.organization);
    const same = org && S.companies.find((c) => c.name.toLowerCase() === org.toLowerCase());
    return editRecord('contact', { first_name: f.first_name, last_name: f.last_name, company_email: f.email, source: 'Website', _company: same?.id }, async (saved) => {
      let co = same;
      if (org && !same) { co = await api.insert('crm_companies', { name: org, source: 'Website', owner: me.user_id }); if (!S.links.some((x) => x.contact_id === saved.id)) await api.insert('crm_affiliations', { contact_id: saved.id, company_id: co.id }); }
      await api.insert('crm_activities', { type: 'comment', contact_id: saved.id, company_id: co?.id || null, subject: 'Website contact form', body: [f.services && `Services: ${f.services}`, f.message || l.raw].filter(Boolean).join('\n\n'), occurred_at: l.received_at });
      await api.update('crm_web_leads', l.id, { status: 'converted' });
    });
  }
  if (d.dismiss) return confirmBox('Dismiss lead', 'Remove this submission from the list? The original email stays in Gmail.', 'Dismiss', async () => { await api.update('crm_web_leads', d.dismiss, { status: 'dismissed' }); await reload(); });
  if (d.cancel) return attempt(async () => { await api.remove('crm_outbox', 'id', d.cancel); await reload(); }, b);
  if ('connect' in d) return S.mailboxes.some((m) => m.user_id === me.user_id) ? confirmBox('Reconnect Gmail', 'This makes a new key and stops the old script from working. Continue?', 'Continue', () => { setTimeout(() => attempt(connectGmail), 0); }) : attempt(connectGmail, b);
  if ('disconnect' in d) return confirmBox('Disconnect Gmail', 'Stop copying your emails with CRM contacts? Emails already on timelines stay.', 'Disconnect', async () => { await api.remove('crm_mailboxes', 'user_id', me.user_id); await reload(); });
  if (d.import) return importCsv(d.import);
  if (d.csv) return exportCsv(d.csv);
  if ('backup' in d) return attempt(async () => { const { staff, companies, contacts, links, outbox, leads } = await api.load(); const x = await api.load(); save(`griffin-crm-backup-${dayKey()}.json`, JSON.stringify({ saved_at: new Date().toISOString(), staff, companies, contacts, links, outbox, leads, activities: await api.allActivities(), proposals: x.proposals, proposal_lines: x.plines, deliverables: x.deliverables, invoices: x.invoices, invoice_lines: x.ilines, payments: x.payments }, null, 1), 'application/json'); }, b);
});
document.addEventListener('submit', (e) => {
  if (!me || e.target.closest('#dialog-root')) return;
  e.preventDefault(); const { page, id } = route(), r = listOf(page).find((x) => x.id === id), f = e.target;
  if ('compose' in f.dataset) attempt(() => submitActivity(page, r, f), e.submitter);
  if ('follow' in f.dataset) attempt(async () => { await api.update(table(page), id, { follow_up: tidy(f.d.value), follow_up_note: tidy(f.n.value) }); await reload(); toast('Follow-up saved.'); }, e.submitter);
});
document.addEventListener('change', (e) => {
  if (!me || e.target.closest('#dialog-root')) return;
  if (e.target.dataset.status) { const [k, id] = e.target.dataset.status.split(':'); return changeStatus(k, id, e.target.value).then(() => dialogOpen && render()); }
  if ('hfilter' in e.target.dataset) { rec.filter = e.target.value; return render(); }
  filterEvent(e);
});
const filterEvent = (e) => { const box = e.target.closest('[data-filters]'); if (!box) return; const k = box.dataset.filters; filt[k][e.target.name] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; $('[data-rows]').innerHTML = rows(k); };
document.addEventListener('input', (e) => {
  if (e.target.id !== 'find') return filterEvent(e);
  const q = e.target.value.trim().toLowerCase(), hits = $('.hits');
  const found = q.length < 2 ? [] : allRecords().filter((x) => hay(x.kind, x.r).includes(q) || (digits(q).length > 3 && PHONES.some((p) => digits(x.r[p]).includes(digits(q))))).slice(0, 8);
  hits.hidden = q.length < 2;
  hits.innerHTML = found.map((x) => `<a href="#${x.kind}-${x.r.id}">${avatar(x.kind, x.r)}<span><b>${esc(label(x.kind, x.r))}</b><br><span class="small mute">${x.kind === 'company' ? 'Company' : 'Contact'}, ${esc(x.r.status)}</span></span></a>`).join('') || '<p class="empty">No matches.</p>';
});
window.addEventListener('hashchange', () => { if (me) open(); });
document.addEventListener('visibilitychange', refresh);
setInterval(refresh, 60000);

// ---------------------------------------------------------------- sign in
let uid = null;
function signInPage(msg = '') {
  me = null;
  $('#app').innerHTML = `<main class="login" id="main"><div style="width:min(420px,100%)"><img class="logo" src="./assets/logo.jpg" alt="Griffin Consulting: Strategy, Performance, People"><form class="card" data-login>
    <h1>Workspace</h1><p class="mute">For Griffin Consulting staff. Use your Griffin Academy email and password.</p><p class="err" role="alert"${msg ? '' : ' hidden'}>${esc(msg)}</p>
    <label>Email<input type="email" name="email" autocomplete="username" required></label><label>Password<input type="password" name="password" autocomplete="current-password" required></label>
    <button class="btn gold">Sign in</button><button type="button" class="link" data-forgot>Forgot your password?</button></form><p class="small" style="margin-top:14px;text-align:center"><a href="../index.html">Back to griffinconsult.solutions</a></p></div></main>`;
  const form = $('[data-login]'), err = $('.err', form), say = (m) => { err.textContent = m; err.hidden = false; };
  form.onsubmit = async (e) => { e.preventDefault(); const b = $('.gold', form); b.disabled = true; try { await api.signIn(form.email.value.trim(), form.password.value); await start(); } catch (x) { say(x.message); } finally { b.disabled = false; } };
  $('[data-forgot]').onclick = async () => { if (!form.email.reportValidity()) return; try { await api.forgot(form.email.value.trim()); toast('If that email has an account, a reset link is on its way.'); } catch (x) { say(x.message); } };
}
function noAccess() {
  me = null;
  $('#app').innerHTML = '<main class="login" id="main"><div class="card stack" style="width:min(420px,100%)"><h1>No Workspace access</h1><p>Your account works for Griffin Academy, but it is not on the Griffin Consulting staff list.</p><div class="row"><a class="btn" href="../academy/index.html">Go to Griffin Academy</a><button class="btn" id="out">Sign out</button></div></div></main>';
  $('#out').onclick = () => api.signOut();
}
async function start() {
  const user = await api.user(); if (!user) return signInPage();
  uid = user.id; S = { ...S, ...await api.load() }; me = S.staff.find((s) => s.user_id === uid && s.active) || null;
  if (!me) return noAccess();
  await open();
}
api.onSignedOut(() => { uid = null; S = EMPTY(); rec = { id: null, items: [], tab: 'comment', filter: '', limit: 200 }; signInPage(); });
start().catch((e) => signInPage(e.message));
