// Griffin Academy: financials (super admin) and invoice viewing (organization admins)
import { supabase, esc, toast } from './app.js?v=20261211a';

const usd = (c) => (Number(c || 0) / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const localDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => localDate(new Date());
const plusDays = (n) => localDate(new Date(Date.now() + n * 864e5));
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

export async function renderFinancials(panel, { tenants, courses, isSuper = true }) {
  const [{ data: invoices }, { data: sales }, { data: grants }] = await Promise.all([
    supabase.from('invoices').select('*').order('created_at', { ascending: false }),
    isSuper ? supabase.from('course_enrollments').select('amount_paid_cents, source, created_at, course_id').eq('source', 'purchase') : { data: [] },
    isSuper ? supabase.from('tenant_course_access').select('tenant_id, course_id, invoice_id') : { data: [] },
  ]);
  const inv = invoices || [];
  const tName = (id) => tenants.find((t) => t.id === id)?.name || '';
  const live = inv.filter((i) => i.status !== 'void' && i.status !== 'draft');
  const overdue = live.filter((i) => i.status === 'sent' && i.due_on && i.due_on < today());
  const kpi = [
    ['Card sales (Stripe)', usd((sales || []).reduce((n, s) => n + s.amount_paid_cents, 0)), plural((sales || []).length, 'purchase')],
    ['Invoiced', usd(live.reduce((n, i) => n + i.amount_cents, 0)), plural(live.length, 'invoice')],
    ['Collected', usd(live.filter((i) => i.status === 'paid').reduce((n, i) => n + i.amount_cents, 0)), 'paid invoices'],
    ['Outstanding', usd(live.filter((i) => i.status === 'sent').reduce((n, i) => n + i.amount_cents, 0)), `${overdue.length} overdue (${usd(overdue.reduce((n, i) => n + i.amount_cents, 0))})`],
  ];
  const noCost = isSuper ? (grants || []).filter((g) => !g.invoice_id).length : 0;

  panel.innerHTML = `
  ${isSuper ? `<div class="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">${kpi.map(([l, v, sub]) => `<div class="ga-card p-5"><p class="text-[11px] font-semibold uppercase tracking-widest text-[#B9AE90]">${l}</p>
    <p class="text-2xl font-bold text-[#F3E5AB] mt-1">${v}</p><p class="text-xs text-[#B9AE90] mt-1">${sub}</p></div>`).join('')}</div>
    <p class="text-xs text-[#B9AE90] mb-6">${noCost} organization course unlock${noCost === 1 ? '' : 's'} have no invoice linked (prepaid, bundled or complimentary).</p>` : ''}
  <div class="grid grid-cols-1 ${isSuper ? 'lg:grid-cols-[420px_minmax(0,1fr)]' : ''} gap-6">
    ${isSuper ? `<form id="inv-form" class="ga-card p-6 space-y-3 h-fit">
      <h2 class="text-lg font-bold text-[#F3E5AB]">New invoice</h2>
      <div><label class="ga-label" for="i-tenant">Bill to</label><select id="i-tenant" class="ga-input">${tenants.filter((t) => t.slug !== 'individual-learners').map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('')}</select></div>
      <div><label class="ga-label" for="i-desc">Description</label><input id="i-desc" class="ga-input" placeholder="New Supervisor training, spring cohort"></div>
      <fieldset><legend class="ga-label">Line items</legend><div id="i-lines" class="space-y-2"></div>
        <button type="button" id="i-add" class="ga-btn ga-btn-ghost mt-2">Add line</button>
        <datalist id="i-courses">${courses.map((c) => `<option value="${esc(`${c.course_number ? c.course_number + ' ' : ''}${c.title}`)}">`).join('')}</datalist></fieldset>
      <p class="text-sm text-[#F3E5AB]">Total: <strong id="i-total">$0.00</strong></p>
      <div class="grid grid-cols-2 gap-2"><div><label class="ga-label" for="i-issued">Issued</label><input id="i-issued" type="date" class="ga-input" value="${today()}"></div>
        <div><label class="ga-label" for="i-due">Due</label><input id="i-due" type="date" class="ga-input" value="${plusDays(30)}"></div></div>
      <div><label class="ga-label" for="i-notes">Notes (shown on the invoice)</label><textarea id="i-notes" rows="2" class="ga-input">Thank you for your business. Make checks payable to Griffin Consulting.</textarea></div>
      <div class="flex gap-2"><button type="submit" name="status" value="draft" class="ga-btn ga-btn-ghost flex-1">Save draft</button>
        <button type="submit" name="status" value="sent" class="ga-btn ga-btn-gold flex-1">Save as sent</button></div>
    </form>` : ''}
    <div class="ga-card p-6 min-w-0">
      <h2 class="text-lg font-bold text-[#F3E5AB] mb-3">Invoices</h2>
      <div class="overflow-x-auto"><table class="ga-table"><thead><tr><th scope="col">Invoice</th>${isSuper ? '<th scope="col">Organization</th>' : ''}<th scope="col">Amount</th><th scope="col">Due</th><th scope="col">Status</th><th scope="col"><span class="sr-only">Actions</span></th></tr></thead>
      <tbody id="inv-rows">${inv.length ? inv.map((i) => {
        const late = i.status === 'sent' && i.due_on && i.due_on < today();
        const pill = i.status === 'paid' ? 'ga-pill-green' : i.status === 'void' ? 'ga-pill-red' : late ? 'ga-pill-red' : i.status === 'sent' ? 'ga-pill-amber' : 'ga-pill-gold';
        return `<tr><td><p class="font-mono text-[#F3E5AB]">${esc(i.invoice_number)}</p><p class="text-xs text-[#B9AE90]">${esc(i.description)}</p></td>
          ${isSuper ? `<td>${esc(tName(i.tenant_id))}</td>` : ''}<td>${usd(i.amount_cents)}</td><td class="text-xs">${esc(i.due_on || '')}</td>
          <td><span class="ga-pill ${pill}">${late ? 'overdue' : esc(i.status)}</span>${i.paid_on ? `<p class="text-[11px] text-[#B9AE90] mt-1">paid ${esc(i.paid_on)}${i.payment_method ? ` · ${esc(i.payment_method)}` : ''}</p>` : ''}</td>
          <td class="text-right whitespace-nowrap"><button type="button" class="ga-btn ga-btn-ghost" data-print="${i.id}">View / print</button>
          ${isSuper && i.status === 'draft' ? `<button type="button" class="ga-btn ga-btn-ghost" data-set="${i.id}" data-to="sent">Mark sent</button>` : ''}
          ${isSuper && i.status === 'sent' ? `<button type="button" class="ga-btn ga-btn-gold" data-set="${i.id}" data-to="paid">Mark paid</button>` : ''}
          ${isSuper && i.status !== 'void' && i.status !== 'paid' ? `<button type="button" class="ga-btn ga-btn-danger" data-set="${i.id}" data-to="void">Void</button>` : ''}</td></tr>`;
      }).join('') : `<tr><td colspan="6" class="text-[#B9AE90]">No invoices yet.</td></tr>`}</tbody></table></div>
      ${isSuper ? `<div class="mt-4"><button type="button" id="fin-csv" class="ga-btn ga-btn-ghost">Export invoices CSV</button></div>` : ''}
    </div>
  </div>`;

  panel.querySelector('#inv-rows').addEventListener('click', async (e) => {
    const pr = e.target.closest('[data-print]');
    if (pr) return printInvoice(inv.find((i) => i.id === Number(pr.dataset.print)), tenants);
    const st = e.target.closest('[data-set]');
    if (!st) return;
    const patch = { status: st.dataset.to };
    if (st.dataset.to === 'paid') {
      const method = prompt('How was it paid? (check, ACH, card, other)', 'check');
      if (method === null) return;
      patch.paid_on = today(); patch.payment_method = method;
    }
    if (st.dataset.to === 'void' && !confirm('Void this invoice?')) return;
    const { error } = await supabase.from('invoices').update(patch).eq('id', st.dataset.set);
    if (error) return toast(error.message, 'error');
    renderFinancials(panel, { tenants, courses, isSuper });
  });

  if (!isSuper) return;
  const lines = panel.querySelector('#i-lines');
  const addLine = (d = '', q = 1, u = '') => {
    const row = document.createElement('div');
    row.className = 'grid grid-cols-[minmax(0,1fr)_60px_100px_32px] gap-2';
    row.innerHTML = `<input class="ga-input" aria-label="Item" list="i-courses" value="${esc(d)}" placeholder="Item">
      <input class="ga-input" aria-label="Quantity" type="number" min="1" value="${q}">
      <input class="ga-input" aria-label="Unit price (USD)" type="number" min="0" step="0.01" value="${u}" placeholder="0.00">
      <button type="button" class="ga-btn ga-btn-danger !px-2" aria-label="Remove line">&times;</button>`;
    row.querySelector('button').onclick = () => { row.remove(); total(); };
    row.querySelectorAll('input').forEach((i) => i.addEventListener('input', total));
    lines.appendChild(row);
  };
  const read = () => [...lines.children].map((r) => {
    const [d, q, u] = r.querySelectorAll('input');
    return { description: d.value.trim(), quantity: Number(q.value) || 0, unit_cents: Math.round((Number(u.value) || 0) * 100) };
  }).filter((l) => l.description);
  const total = () => { panel.querySelector('#i-total').textContent = usd(read().reduce((n, l) => n + l.quantity * l.unit_cents, 0)); };
  panel.querySelector('#i-add').onclick = () => addLine();
  addLine();
  panel.querySelector('#inv-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const items = read();
    if (!items.length) return toast('Add at least one line item.', 'error');
    const { data: number, error: nErr } = await supabase.rpc('next_invoice_number');
    if (nErr) return toast(nErr.message, 'error');
    const { error } = await supabase.from('invoices').insert({
      invoice_number: number, tenant_id: panel.querySelector('#i-tenant').value, description: panel.querySelector('#i-desc').value.trim() || null,
      line_items: items, amount_cents: items.reduce((n, l) => n + l.quantity * l.unit_cents, 0),
      status: e.submitter?.value === 'sent' ? 'sent' : 'draft',
      issued_on: panel.querySelector('#i-issued').value || null, due_on: panel.querySelector('#i-due').value || null,
      notes: panel.querySelector('#i-notes').value.trim() || null,
    });
    if (error) return toast(error.message, 'error');
    toast(`Invoice ${number} saved.`, 'success');
    renderFinancials(panel, { tenants, courses, isSuper });
  });
  panel.querySelector('#fin-csv').onclick = () => {
    const cell = (x) => `"${String(x ?? '').replace(/"/g, '""').replace(/^([=+\-@])/, "'$1")}"`;
    const rows = [['Invoice', 'Organization', 'Description', 'Amount', 'Status', 'Issued', 'Due', 'Paid', 'Method']]
      .concat(inv.map((i) => [i.invoice_number, tName(i.tenant_id), i.description, (i.amount_cents / 100).toFixed(2), i.status, i.issued_on, i.due_on, i.paid_on, i.payment_method]));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([rows.map((r) => r.map(cell).join(',')).join('\n')], { type: 'text/csv' }));
    a.download = `Griffin_Academy_Invoices_${today()}.csv`; a.click();
  };
}

function printInvoice(i, tenants) {
  if (!i) return;
  const t = tenants.find((x) => x.id === i.tenant_id) || {};
  const emblem = new URL('./assets/img/emblem.jpg', window.location.href).href;
  const items = Array.isArray(i.line_items) ? i.line_items : [];
  const w = window.open('', '_blank');
  if (!w) return alert('Allow pop-ups for this site to open the invoice.');
  w.document.write(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Invoice ${esc(i.invoice_number)}</title>
<style>
 @font-face{font-family:Montserrat;font-weight:400;src:url(${new URL('./assets/fonts/montserrat-latin-400-normal.woff2', location.href).href}) format('woff2')}
 @font-face{font-family:Montserrat;font-weight:700;src:url(${new URL('./assets/fonts/montserrat-latin-700-normal.woff2', location.href).href}) format('woff2')}
 @font-face{font-family:Montserrat;font-weight:800;src:url(${new URL('./assets/fonts/montserrat-latin-800-normal.woff2', location.href).href}) format('woff2')}
 @page { size: letter; margin: .6in; } body { font-family: Montserrat, sans-serif; color: #1B1B1B; margin: 0; padding: 24px; font-size: 12px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
 .head { display: flex; justify-content: space-between; align-items: center; background: #0E0E0E; color: #F3E5AB; padding: 18px 22px; border-radius: 8px; }
 .brand { display: flex; gap: 12px; align-items: center; } .brand img { width: 54px; height: 60px; object-fit: contain; }
 .brand b { display: block; font-size: 17px; letter-spacing: 3px; color: #D4AF37; } .brand span { font-size: 9px; letter-spacing: 2.5px; }
 h1 { margin: 0; font-size: 26px; letter-spacing: 4px; color: #D4AF37; } .muted { color: #5a5245; }
 .grid { display: flex; justify-content: space-between; margin: 22px 0; gap: 20px; } table { width: 100%; border-collapse: collapse; }
 th { text-align: left; font-size: 10px; letter-spacing: 1.5px; text-transform: uppercase; border-bottom: 2px solid #C5A059; padding: 8px 6px; }
 td { padding: 9px 6px; border-bottom: 1px solid #e6dfcc; } .r { text-align: right; } .total td { font-weight: 800; font-size: 14px; border: 0; }
 .status { display: inline-block; padding: 3px 10px; border-radius: 99px; font-weight: 700; font-size: 10px; letter-spacing: 1px; text-transform: uppercase; background: ${i.status === 'paid' ? '#d9f0e1' : '#f5ead0'}; }
 .foot { margin-top: 30px; font-size: 10px; color: #5a5245; border-top: 1px solid #e6dfcc; padding-top: 10px; }
 .bar { text-align: center; margin-bottom: 14px; } .bar button { font: 700 13px Montserrat; padding: 9px 20px; border: 0; border-radius: 8px; background: #D4AF37; cursor: pointer; }
 @media print { .bar { display: none; } body { padding: 0; } }
</style></head><body>
<div class="bar"><button onclick="window.print()">Print or save as PDF</button></div>
<div class="head"><div class="brand"><img src="${emblem}" alt=""><div><b>GRIFFIN CONSULTING</b><span>STRATEGY | PERFORMANCE | PEOPLE</span></div></div>
  <div style="text-align:right"><h1>INVOICE</h1><div>${esc(i.invoice_number)}</div></div></div>
<div class="grid">
  <div><div class="muted" style="font-weight:700;letter-spacing:1px">FROM</div><b>Griffin Consulting</b><br>604 Nelson Drive<br>Jefferson City, MO 65101<br>417-438-4173<br>griffinconsult.solutions<br><span class="muted">Native American–owned · Veteran-owned</span></div>
  <div><div class="muted" style="font-weight:700;letter-spacing:1px">BILL TO</div><b>${esc(t.name)}</b><br>${esc(t.street_address || '')}${t.street_address_2 ? ', ' + esc(t.street_address_2) : ''}<br>${esc([t.city, t.state].filter(Boolean).join(', '))} ${esc(t.zip || '')}
    ${t.training_contact_first_name ? `<br>Attn: ${esc(t.training_contact_first_name)} ${esc(t.training_contact_last_name || '')}` : ''}${t.training_contact_email ? `<br>${esc(t.training_contact_email)}` : ''}</div>
  <div style="text-align:right"><div><span class="muted">Issued</span> ${esc(i.issued_on || '')}</div><div><span class="muted">Due</span> ${esc(i.due_on || '')}</div><div style="margin-top:6px"><span class="status">${esc(i.status)}</span></div></div>
</div>
${i.description ? `<p><b>${esc(i.description)}</b></p>` : ''}
<table><thead><tr><th>Description</th><th class="r">Qty</th><th class="r">Unit price</th><th class="r">Amount</th></tr></thead><tbody>
${items.map((l) => `<tr><td>${esc(l.description)}</td><td class="r">${esc(l.quantity)}</td><td class="r">${usd(l.unit_cents)}</td><td class="r">${usd(l.quantity * l.unit_cents)}</td></tr>`).join('')}
<tr class="total"><td colspan="3" class="r">Total due</td><td class="r">${usd(i.amount_cents)}</td></tr></tbody></table>
${i.paid_on ? `<p><b>Paid ${esc(i.paid_on)}${i.payment_method ? ' by ' + esc(i.payment_method) : ''}. Thank you.</b></p>` : ''}
${i.notes ? `<p class="muted">${esc(i.notes)}</p>` : ''}
<div class="foot">Questions about this invoice: 417-438-4173 · griffinconsult.solutions</div>
</body></html>`);
  w.document.close();
}
