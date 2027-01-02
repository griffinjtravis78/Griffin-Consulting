// Financial reports and the documents library. Every report downloads as CSV, prints or saves as PDF, and can be emailed.
let X;
export function initReports(ctx) { X = ctx; }
const S = () => X.S;
const money = (n) => Number(n || 0).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const pad = (n) => String(n).padStart(2, '0');
const ym = (d) => d.slice(0, 7);
const monthName = (k) => { const [y, m] = k.split('-'); return new Date(y, m - 1, 1).toLocaleDateString([], { month: 'short', year: 'numeric' }); };
const state = { range: 'ytd', from: '', to: '', report: 'summary', dkind: '', dstatus: '', dq: '' };

function period() {
  const t = new Date(), y = t.getFullYear(), m = t.getMonth(), k = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const q0 = Math.floor(m / 3) * 3;
  return { month: [k(new Date(y, m, 1)), k(t)], last: [k(new Date(y, m - 1, 1)), k(new Date(y, m, 0))], quarter: [k(new Date(y, q0, 1)), k(t)],
    ytd: [`${y}-01-01`, k(t)], lastyear: [`${y - 1}-01-01`, `${y - 1}-12-31`], all: ['2000-01-01', k(t)], custom: [state.from || `${y}-01-01`, state.to || k(t)] }[state.range];
}
const inP = (d, [a, b]) => d && d >= a && d <= b;
const real = (co) => !X.company(co)?.is_test;   // test companies stay as examples but never count in the numbers
const issued = () => S().invoices.filter((i) => !['Draft', 'Void'].includes(i.status) && real(i.company_id));
const payInv = (x) => S().invoices.find((v) => v.id === x.invoice_id) || {};
const ageDays = (d) => Math.floor((Date.now() - new Date(d + 'T12:00')) / 864e5);

// each report: title, columns, rows (arrays), optional totals row
function build(name) {
  const p = period(), inv = issued().filter((i) => inP(i.invoice_date, p)), pays = S().payments.filter((x) => !x.reversed_at && inP(x.received_on, p) && real(payInv(x).company_id));
  if (name === 'summary') {
    const open = issued().filter((i) => ['Issued', 'Partially paid'].includes(i.status));
    const props = S().proposals.filter((x) => real(x.company_id) && inP((x.sent_at || '').slice(0, 10), p)), won = props.filter((x) => x.status === 'Accepted');
    const cos = (S().agreements || []).filter((a) => a.kind === 'change' && a.status === 'Signed' && real(a.company_id) && inP((a.completed_at || '').slice(0, 10), p));
    return { title: 'Financial summary', cols: ['Measure', 'Value'], rows: [
      ['Invoiced (issued in period)', money(inv.reduce((a, i) => a + Number(i.total), 0))], ['Payments received', money(pays.reduce((a, x) => a + Number(x.amount), 0))],
      ['Outstanding now', money(open.reduce((a, i) => a + Number(i.balance), 0))], ['Overdue now', money(open.filter(X.overdue).reduce((a, i) => a + Number(i.balance), 0))],
      ['Disputed now', `${open.filter((i) => i.disputed).length} invoice(s), ${money(open.filter((i) => i.disputed).reduce((a, i) => a + Number(i.balance), 0))}`],
      ['Written off in period', money(S().invoices.filter((i) => i.status === 'Written off' && real(i.company_id) && inP((i.written_off_at || '').slice(0, 10), p)).reduce((a, i) => a + Number(i.written_off), 0))],
      ['Proposals sent', `${props.length}, ${money(props.reduce((a, x) => a + Number(x.total), 0))}`], ['Proposals accepted', `${won.length}, ${money(won.reduce((a, x) => a + Number(x.total), 0))}${props.length ? ` (${Math.round(won.length / props.length * 100)}% win rate)` : ''}`],
      ['Change orders signed', `${cos.length}, ${money(cos.reduce((a, c) => a + Number(c.amount), 0))}, ${cos.reduce((a, c) => a + Number(c.hours), 0)} hours`]] };
  }
  if (name === 'revenue') {
    const by = {}; inv.forEach((i) => { const k = ym(i.invoice_date); by[k] = by[k] || [0, 0, 0]; by[k][0] += Number(i.total); by[k][1] += Number(i.hours); by[k][2] += 1; });
    const paid = {}; pays.forEach((x) => { const k = ym(x.received_on); paid[k] = (paid[k] || 0) + Number(x.amount); });
    const keys = [...new Set([...Object.keys(by), ...Object.keys(paid)])].sort();
    const rows = keys.map((k) => [monthName(k), (by[k] || [0, 0, 0])[2], money((by[k] || [0])[0]), Math.round((by[k] || [0, 0])[1] * 10) / 10, money(paid[k] || 0)]);
    return { title: 'Invoiced and collected by month', cols: ['Month', 'Invoices', 'Invoiced', 'Hours billed', 'Collected'], rows,
      total: ['Total', inv.length, money(inv.reduce((a, i) => a + Number(i.total), 0)), Math.round(inv.reduce((a, i) => a + Number(i.hours), 0) * 10) / 10, money(pays.reduce((a, x) => a + Number(x.amount), 0))] };
  }
  if (name === 'clients') {
    const by = {}; inv.forEach((i) => { const k = i.company_id; by[k] = by[k] || { n: 0, t: 0, p: 0, b: 0 }; by[k].n++; by[k].t += Number(i.total); by[k].p += Number(i.paid); by[k].b += Number(i.balance); });
    const rows = Object.entries(by).sort((a, b) => b[1].t - a[1].t).map(([k, v]) => [X.coName(k), v.n, money(v.t), money(v.p), money(v.b)]);
    return { title: 'Invoiced by client', cols: ['Client', 'Invoices', 'Invoiced', 'Paid', 'Balance'], rows };
  }
  if (name === 'payments') {
    const rows = pays.sort((a, b) => (a.received_on < b.received_on ? -1 : 1)).map((x) => { const i = S().invoices.find((v) => v.id === x.invoice_id) || {}; return [x.received_on, X.coName(i.company_id), i.number || '', x.method, x.reference || '', money(x.amount)]; });
    return { title: 'Payments received', cols: ['Date', 'Client', 'Invoice', 'Method', 'Check or last 4', 'Amount'], rows, total: ['Total', '', '', '', '', money(pays.reduce((a, x) => a + Number(x.amount), 0))] };
  }
  if (name === 'aging') {
    const open = issued().filter((i) => ['Issued', 'Partially paid'].includes(i.status) && Number(i.balance) > 0), by = {};
    open.forEach((i) => { const late = i.due_date ? ageDays(i.due_date) : 0, b = late <= 0 ? 0 : late <= 30 ? 1 : late <= 60 ? 2 : late <= 90 ? 3 : 4; by[i.company_id] = by[i.company_id] || [0, 0, 0, 0, 0]; by[i.company_id][b] += Number(i.balance); });
    const rows = Object.entries(by).map(([k, v]) => [X.coName(k), ...v.map(money), money(v.reduce((a, x) => a + x, 0))]);
    const col = (n) => Object.values(by).reduce((a, v) => a + v[n], 0);
    return { title: 'Accounts receivable aging (as of today)', cols: ['Client', 'Not yet due', '1 to 30 days late', '31 to 60', '61 to 90', 'Over 90', 'Total'], rows, total: ['Total', ...[0, 1, 2, 3, 4].map((n) => money(col(n))), money([0, 1, 2, 3, 4].reduce((a, n) => a + col(n), 0))], asOf: true };
  }
  if (name === 'invoices') {
    const rows = S().invoices.filter((i) => real(i.company_id)).filter((i) => i.status === 'Draft' ? inP((i.created_at || '').slice(0, 10), p) : inP(i.invoice_date, p)).sort((a, b) => ((a.invoice_date || '') < (b.invoice_date || '') ? -1 : 1))
      .map((i) => [i.number || 'Draft', X.coName(i.company_id), i.invoice_date || '', i.due_date || '', X.invStatus(i) + (i.disputed ? ', disputed' : ''), i.sent_at ? 'Yes' : '', i.viewed_at ? 'Yes' : '', money(i.total), money(i.paid), money(i.balance)]);
    return { title: 'Invoice register', cols: ['Number', 'Client', 'Date', 'Due', 'Status', 'Sent', 'Viewed by client', 'Total', 'Paid', 'Balance'], rows };
  }
  if (name === 'hours') {
    const rows = S().engagements.filter((e) => real(e.company_id)).map((e) => { const st = S().steps.filter((s) => s.engagement_id === e.id); const used = st.reduce((a, s) => a + Number(s.actual_hours), 0);
      const rem = st.filter((s) => !['Done', 'Not applicable'].includes(s.status) && s.kind !== 'ongoing').reduce((a, s) => a + Math.max(Number(s.est_hours) - Number(s.actual_hours), 0), 0);
      return [e.number, X.coName(e.company_id), e.status, Number(e.budget_hours), Math.round(used * 10) / 10, Math.round((used + rem) * 10) / 10, e.budget_hours > 0 ? `${Math.round(used / e.budget_hours * 100)}%` : '–']; });
    return { title: 'Engagement hours against approved hours', cols: ['Engagement', 'Client', 'Status', 'Approved hours', 'Used', 'Projected', 'Used share'], rows, asOf: true };
  }
  return { title: '', cols: [], rows: [] };
}
const REPORTS = [['summary', 'Summary'], ['revenue', 'By month'], ['clients', 'By client'], ['payments', 'Payments'], ['aging', 'Aging'], ['invoices', 'Invoice register'], ['hours', 'Hours vs approved']];

const table = (r) => `<table><thead><tr>${r.cols.map((c, n) => `<th${n ? ' class="num"' : ''}>${X.esc(c)}</th>`).join('')}</tr></thead><tbody>${r.rows.map((row) => `<tr>${row.map((v, n) => `<td${n ? ' class="num"' : ''}>${X.esc(v)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${r.cols.length}" class="mute">Nothing in this period.</td></tr>`}
  ${r.total ? `<tr class="tot">${r.total.map((v, n) => `<td${n ? ' class="num"' : ''}><b>${X.esc(v)}</b></td>`).join('')}</tr>` : ''}</tbody></table>`;
const periodLabel = () => { const [a, b] = period(); return state.range === 'all' ? 'All time' : `${X.day(a)} to ${X.day(b)}`; };

export function reportsPage() {
  const r = build(state.report);
  return `<div class="head"><h1>Financial reports</h1><span class="right row"><button class="btn" data-rcsv>Download CSV</button><button class="btn" data-rprint>Print or save PDF</button><button class="btn" data-rshare>Email it</button></span></div>
    <div class="filters" data-rfilter><select name="range" aria-label="Period">${X.options([['month', 'This month'], ['last', 'Last month'], ['quarter', 'This quarter'], ['ytd', 'This year'], ['lastyear', 'Last year'], ['all', 'All time'], ['custom', 'Custom dates']], state.range)}</select>
      ${state.range === 'custom' ? `<input type="date" name="from" value="${state.from}" aria-label="From"><input type="date" name="to" value="${state.to}" aria-label="To">` : ''}</div>
    <div class="tabs">${REPORTS.map(([k, l]) => `<button data-rtab="${k}" aria-pressed="${state.report === k}">${l}</button>`).join('')}</div>
    <section class="card table"><div class="row" style="padding:12px 14px"><h2>${X.esc(r.title)}</h2><span class="small mute">${r.asOf ? `As of ${X.day(X.dayKey())}` : periodLabel()}</span></div><div class="lines">${table(r)}</div></section>
    <p class="small mute" style="margin-top:10px">Companies marked as test companies are left out. Figures come from issued invoices and recorded payments in the Workspace. Drafts and void invoices are left out except in the invoice register. Share reports only with people who should see client billing.</p>`;
}
const csvCell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
function toCsv(r) { return [r.cols, ...r.rows, ...(r.total ? [r.total] : [])].map((row) => row.map(csvCell).join(',')).join('\n'); }
function toText(r) { return [`${r.title} (${r.asOf ? `as of ${X.day(X.dayKey())}` : periodLabel()})`, '', ...[r.cols, ...r.rows, ...(r.total ? [r.total] : [])].map((row) => row.join('  |  '))].join('\n'); }

// ---------------------------------------------------------------- documents library
const DKINDS = [['proposal', 'Proposals'], ['invoice', 'Invoices'], ['deliverable', 'Deliverables'], ['agreement', 'Contracts and change orders'], ['form', 'Engagement forms']];
function docs() {
  const out = [];
  S().proposals.forEach((p) => out.push({ kind: 'proposal', id: p.id, number: `${p.number}${p.revision ? ` v${p.revision + 1}` : ''}`, co: p.company_id, title: p.title, status: p.status, at: p.updated_at, href: `#proposal-${p.id}` }));
  S().invoices.forEach((i) => out.push({ kind: 'invoice', id: i.id, number: i.number || 'Draft invoice', co: i.company_id, title: i.project || '', status: X.invStatus(i), at: i.updated_at || i.created_at, href: `#invoice-${i.id}` }));
  S().deliverables.forEach((d) => out.push({ kind: 'deliverable', id: d.id, number: `${d.number} v${d.version}`, co: d.company_id, title: d.title, status: d.status, at: d.updated_at, href: `#deliverable-${d.id}` }));
  (S().agreements || []).forEach((a) => out.push({ kind: 'agreement', id: a.id, number: a.number, co: a.company_id, title: a.title, status: a.status, at: a.updated_at, href: `#agreement-${a.id}` }));
  S().forms.forEach((f) => { const e = S().engagements.find((x) => x.id === f.engagement_id); if (!e) return;
    out.push({ kind: 'form', id: `${e.id}.${f.code}`, number: `${e.number} ${f.code}`, co: e.company_id, title: X.formTitle(f.code), status: f.locked ? `Approved v${f.version}` : `Draft v${f.version}`, at: f.updated_at, href: `#eform-${e.id}.${f.code}` }); });
  return out.sort((a, b) => ((a.at || '') < (b.at || '') ? 1 : -1));
}
export function documentsPage(embedded) {
  const all = docs(), q = state.dq.toLowerCase();
  const list = all.filter((d) => (!state.dkind || d.kind === state.dkind) && (!state.dstatus || d.status.startsWith(state.dstatus)) && (!q || `${d.number} ${d.title} ${X.coName(d.co)}`.toLowerCase().includes(q)));
  const statuses = [...new Set(all.filter((d) => !state.dkind || d.kind === state.dkind).map((d) => d.status.replace(/ v\d+$/, '')))].sort();
  return `${embedded ? '' : '<div class="head"><h1>Documents</h1></div>'}<p class="mute" style="margin-bottom:12px">Every proposal, invoice, deliverable, contract, change order and engagement form, in any state: draft, sent, signed or approved. Open one, or print it or save it as a PDF.</p>
    <div class="filters" data-dfilter2><input type="search" name="dq" value="${X.esc(state.dq)}" placeholder="Search number, title or client" aria-label="Search documents">
      <select name="dkind" aria-label="Type">${X.options(DKINDS, state.dkind, 'All types')}</select><select name="dstatus" aria-label="Status">${X.options(statuses, state.dstatus, 'Any status')}</select></div>
    <div class="card table">${list.length ? `<table><thead><tr><th>Type</th><th>Number</th><th>Client</th><th class="hide-s">Title</th><th>Status</th><th class="hide-s">Updated</th><th></th></tr></thead><tbody>${list.slice(0, 500).map((d) => `<tr><td class="small">${X.esc(DKINDS.find((k) => k[0] === d.kind)[1].replace(/s$| and change orders$/, ''))}</td>
      <td><a href="${d.href}"><b>${X.esc(d.number)}</b></a></td><td>${X.esc(X.coName(d.co))}</td><td class="hide-s">${X.esc(d.title)}</td><td class="small">${X.esc(d.status)}</td><td class="hide-s small mute">${d.at ? X.esc(X.when(d.at)) : ''}</td>
      <td><button class="btn sm" data-docpdf="${d.kind}:${d.id}">Print or save PDF</button></td></tr>`).join('')}</tbody></table>` : '<p class="empty">Nothing matches.</p>'}</div>`;
}

export function onClick(b, d) {
  if (d.rtab) { state.report = d.rtab; X.render(); return true; }
  if ('rcsv' in d) { const r = build(state.report); X.save(`${r.title.replace(/[^A-Za-z0-9 ]/g, '').replace(/ +/g, '-').toLowerCase()}-${X.dayKey()}.csv`, toCsv(r), 'text/csv'); return true; }
  if ('rprint' in d) { const r = build(state.report); X.printSheet(`<div class="sheet"><div class="lh"><div><b>Griffin Consulting</b><span>Financial report</span></div><div class="r"><span>${X.esc(r.asOf ? `As of ${X.day(X.dayKey())}` : periodLabel())}</span><span>Printed ${X.esc(X.when(new Date()))}</span></div></div><h2>${X.esc(r.title)}</h2>${table(r)}</div>`); return true; }
  if ('rshare' in d) {
    const r = build(state.report);
    X.dialog({ title: 'Email this report', action: 'Queue email', body: `<p class="small mute">Sends the ${X.esc(r.title.toLowerCase())} as plain text from your Gmail. For a PDF, choose Print or save PDF and attach the file to your own email instead.</p>
      <label>To<input name="to" type="email" required placeholder="bookkeeper@example.com"></label><label>Note<textarea name="note" rows="2"></textarea></label>`,
    async onSave(f) { await X.api.insert('crm_outbox', { to_email: f.elements.to.value.trim(), subject: `Griffin Consulting: ${r.title}`, body: `${X.tidy(f.elements.note.value) ? f.elements.note.value.trim() + '\n\n' : ''}${toText(r)}\n\nGriffin Consulting` }); await X.reload(); X.toast('Queued in the outbox.'); } });
    return true;
  }
  if (d.docpdf) { const [k, ...rest] = d.docpdf.split(':'); X.printAny(k, rest.join(':')); return true; }
  return false;
}
export function onChange(t) {
  const f = t.closest('[data-rfilter]'); if (f) { state[t.name] = t.value; X.render(); return true; }
  const g = t.closest('[data-dfilter2]'); if (g) { state[t.name] = t.value; X.render(); return true; }
  return false;
}
export function onInput(t) { if (t.closest('[data-dfilter2]') && t.name === 'dq') { state.dq = t.value; const pos = t.selectionStart; X.render(); const n = document.querySelector('[data-dfilter2] [name=dq]'); n?.focus(); n?.setSelectionRange(pos, pos); return true; } return false; }
