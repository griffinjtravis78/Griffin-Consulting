// Griffin Consulting Workspace
import { api } from './api.js?v=1';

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
let S = { staff: [], companies: [], contacts: [], links: [], outbox: [], leads: [], mailboxes: [], recent: [] };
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
  return [['home', 'Home', due], ['companies', 'Companies'], ['contacts', 'Contacts'], ['pipeline', 'Pipeline'], ['inbox', 'Leads and outbox', inbox], ['settings', 'Settings']];
};
const go = (h) => { if (location.hash === '#' + h) render(); else location.hash = h; };
const route = () => { const h = location.hash.slice(1) || 'home'; const m = /^(company|contact)-(.+)$/.exec(h); return m ? { page: m[1], id: m[2] } : { page: h }; };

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
      <section class="card stack"><h2>Import and export</h2><p class="mute">Import a CSV file from Excel or Google Sheets. Save a full backup regularly: the free plan does not keep downloadable backups for you.</p>
        <div class="row"><button class="btn" data-import="company">Import companies</button><button class="btn" data-import="contact">Import contacts</button><button class="btn" data-csv="company">Export companies</button><button class="btn" data-csv="contact">Export contacts</button><button class="btn gold" data-backup>Save full backup</button></div></section></div>`;
  },

  company: (id) => recordPage('company', id),
  contact: (id) => recordPage('contact', id),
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
        <div class="row" style="margin-top:12px"><button class="btn sm" data-attach>Attach ${other}</button>${kind === 'company' ? '<button class="btn sm" data-newhere>New contact here</button>' : ''}</div>${past.length ? `<h3 style="margin-top:16px">Past</h3>${past.map(linkRow).join('')}` : ''}</details></div>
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

// ---------------------------------------------------------------- drawing and events
let theme = document.documentElement.dataset.theme;
function setTheme(t) { theme = document.documentElement.dataset.theme = t; try { localStorage.setItem('gc_theme', t); } catch { /* storage blocked */ } render(); }

let lastPage = '';
function render() {
  if (!me) return;
  const { page, id } = route(); const fn = PAGES[page] || PAGES.home; const here = page + (id || '');
  const current = { company: 'companies', contact: 'contacts' }[page] || page;
  const keepOpen = here === lastPage ? $$('[data-act][open]').map((d) => d.dataset.act) : [];
  const closed = $$('[data-keep]:not([open])').map((d) => d.dataset.keep);
  $('#app').innerHTML = `<div class="shell"><aside class="side"><a class="brand" href="#home"><img src="./assets/emblem.jpg" alt=""><div><b>Griffin Consulting</b><span>Workspace</span></div></a>
    <nav aria-label="Workspace">${nav().map(([k, l, n]) => `<a href="#${k}"${k === current ? ' aria-current="page"' : ''}>${l}${n ? `<span class="pill">${n}</span>` : ''}</a>`).join('')}</nav>
    <div class="foot"><a href="../academy/index.html">Griffin Academy</a><a href="../index.html">Company website</a><button class="btn sm" data-theme-btn>${theme === 'dark' ? 'Light theme' : 'Dark theme'}</button><button class="btn sm" data-signout>Sign out</button></div></aside>
    <main class="main" id="main">${api.demo ? '<p class="demo">Demo with made-up records. Try anything; it resets when you reload.</p>' : ''}<div class="bar"><div class="find"><input type="search" id="find" placeholder="Search companies and contacts" aria-label="Search companies and contacts" autocomplete="off"><div class="hits" hidden></div></div></div>${fn(id)}</main></div>`;
  keepOpen.forEach((a) => { const d = $(`[data-act="${CSS.escape(a)}"]`); if (d) d.open = true; });
  if (id && here === lastPage) closed.forEach((k) => { const d = $(`[data-keep="${k}"]`); if (d) d.open = false; });
  if (here !== lastPage) { window.scrollTo(0, 0); lastPage = here; }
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
const busy = () => dialogOpen || $$('[data-compose] input:not([type=file]),[data-compose] textarea,[data-follow] input').some((x) => x.value !== x.defaultValue)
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
  if ('backup' in d) return attempt(async () => { const { staff, companies, contacts, links, outbox, leads } = await api.load(); save(`griffin-crm-backup-${dayKey()}.json`, JSON.stringify({ saved_at: new Date().toISOString(), staff, companies, contacts, links, outbox, leads, activities: await api.allActivities() }, null, 1), 'application/json'); }, b);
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
api.onSignedOut(() => { uid = null; S = { staff: [], companies: [], contacts: [], links: [], outbox: [], leads: [], mailboxes: [], recent: [] }; rec = { id: null, items: [], tab: 'comment', filter: '', limit: 200 }; signInPage(); });
start().catch((e) => signInPage(e.message));
