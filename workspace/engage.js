// Engagements: checklist steps, tasks, template forms, gates, schedule (Gantt) and dashboards.
// workspace.js passes in its helpers and state with initEngage(); everything here reads S through X.S.
import { TEMPLATES, formHtml, readForm, calcHtml, filled, formSheet, keyOf, adoption } from './templates.js?v=3';
import { gantt, ganttKey, hbars, stack, lines, donut, rag, STATUS_COLOR } from './charts.js?v=1';
import { COMM_TYPES, MATERIAL_TYPES, standardsChecks } from './starters.js?v=1';
import { ITEM_KINDS, STEP_STATUSES, PRIORITIES, EFFORTS, PHASE_NAMES, metrics, burnup, stepLate, itemLate, stepEstimate } from './engage-core.js?v=2';

let X;
export function initEngage(ctx) { X = ctx; }
const ui = { tab: {}, filter: { phase: '', status: '', owner: '', priority: '' }, tasks: { kind: '', status: '' }, showTasks: false, dirty: false, editing: null };
export const engageDirty = () => ui.dirty;
const partner = () => X.me()?.role !== 'analyst';
const formLabel = (c) => (TEMPLATES[c] ? `Form ${c}: ${TEMPLATES[c].title}` : c);
const approvalBlock = (v) => `<div class="approval"><b>Approved</b><span>${X.esc(v.approved_by_name || '')}</span><span>${X.esc(v.gate || '')}, version ${v.version}</span><span>${X.esc(X.when(v.approved_at))}</span></div>`;

// ---------------------------------------------------------------- data
const S = () => X.S;
const eng = (id) => S().engagements.find((e) => e.id === id);
const stepsOf = (id) => S().steps.filter((s) => s.engagement_id === id).sort((a, b) => a.phase - b.phase || (a.kind === 'gate') - (b.kind === 'gate') || a.sort - b.sort);
const itemsOf = (id) => S().items.filter((i) => i.engagement_id === id);
const step = (id) => S().steps.find((s) => s.id === id);
const item = (id) => S().items.find((i) => i.id === id);
const timeOf = (id) => { const ids = new Set(stepsOf(id).map((s) => s.id)); return S().time.filter((t) => ids.has(t.step_id)); };
const formsOf = (id) => Object.fromEntries(S().forms.filter((f) => f.engagement_id === id).map((f) => [f.code, f]));
const formData = (id) => Object.fromEntries(Object.entries(formsOf(id)).map(([k, f]) => [k, f.data]));
const today = () => X.dayKey();
const m = (e) => metrics(e, stepsOf(e.id), itemsOf(e.id), today());
const pill = (s, late) => `<span class="pill${late || s === 'Blocked' ? ' bad' : ['Done', 'Sent', 'Published', 'Held', 'Closed', 'Approved'].includes(s) ? ' ok' : s === 'Waiting on client' ? ' wait' : ''}">${X.esc(late ? `${s}, late` : s)}</span>`;
const hrs = (n) => `${Math.round(Number(n || 0) * 10) / 10} h`;
const dd = (s) => (s ? X.day(s) : '–');
const staffOpts = (sel, blank = 'Nobody') => X.options(S().staff.filter((s) => s.active).map((s) => [s.user_id, s.name]), sel, blank);
const parseF = (spec) => { const [label, type = ''] = spec.split('|'); return { key: keyOf(label), label, type: ['long', 'date', 'num'].includes(type) ? type : type ? 'select' : 'text', options: type && !['long', 'date', 'num'].includes(type) ? type.split('/') : null }; };
const fieldInput = (f, v, name = 'd_' + f.key) => f.type === 'long' ? `<textarea name="${name}" rows="3">${X.esc(v)}</textarea>` : f.type === 'select' ? `<select name="${name}">${X.options(f.options, v || '', '')}</select>`
  : `<input name="${name}" type="${f.type === 'date' ? 'date' : f.type === 'num' ? 'number' : 'text'}"${f.type === 'num' ? ' step="any" min="0"' : ''} value="${X.esc(v ?? '')}">`;
const N = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));
const avg = (a) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null);

// who has what left to do: open tasks go to their owner, steps without open tasks go to the step owner
function workload(engs) {
  const load = {};
  const add = (u, h, late) => { const k = u || ''; load[k] = load[k] || { h: 0, n: 0, late: 0 }; load[k].h += h; load[k].n += 1; load[k].late += late ? 1 : 0; };
  engs.forEach((e) => {
    const its = itemsOf(e.id);
    stepsOf(e.id).filter((s) => !['Done', 'Not applicable'].includes(s.status) && s.kind !== 'ongoing').forEach((s) => {
      const open = its.filter((i) => i.step_id === s.id && !i.done);
      if (open.length) open.forEach((i) => add(i.owner || s.owner, Math.max(Number(i.est_hours) - Number(i.actual_hours), 0), itemLate(i, today())));
      else add(s.owner, Math.max(stepEstimate(s, its) - Number(s.actual_hours), 0), stepLate(s, today()));
    });
  });
  return Object.entries(load).map(([u, v]) => ({ label: u ? X.staffName(u) : 'Not assigned', value: v.h, note: `${Math.round(v.h)} h, ${v.n} open${v.late ? `, ${v.late} late` : ''}`, color: u ? 'var(--gold)' : 'var(--mute)' })).sort((a, b) => b.value - a.value);
}

// ---------------------------------------------------------------- nav and home
export function navCount() {
  return S().engagements.filter((e) => e.status === 'Active').reduce((a, e) => a + stepsOf(e.id).filter((s) => stepLate(s, today())).length, 0);
}
export function homeCard() {
  const act = S().engagements.filter((e) => e.status === 'Active');
  if (!act.length) return '';
  const mine = S().steps.filter((s) => s.owner === X.me().user_id && !['Done', 'Not applicable'].includes(s.status) && s.kind !== 'ongoing' && s.plan_end && s.plan_end <= addDays(today(), 7))
    .concat(S().items.filter((i) => i.owner === X.me().user_id && !i.done && i.plan_end && i.plan_end <= addDays(today(), 7))).sort((a, b) => (a.plan_end < b.plan_end ? -1 : 1)).slice(0, 8);
  return `<section class="card" style="margin-bottom:16px"><div class="row"><h2>Engagements</h2><a class="right small" href="#engagements">Portfolio dashboard</a></div>
    ${act.map((e) => { const x = m(e); return `<div class="item"><div><a href="#engagement-${e.id}"><b>${X.esc(e.number)}</b></a> <span class="small mute">${X.esc(X.coName(e.company_id))}, ${X.esc(e.title)}</span>
      <p class="small mute">${PHASE_NAMES[e.phase]} · ${x.pct}% complete · forecast ${dd(x.forecast)}${x.nextGate ? ` · next: ${X.esc(x.nextGate.title.split(':')[0])} ${dd(x.nextGate.plan_end)}` : ''}</p></div>${rag(x.health.overall)}</div>`; }).join('')}
    ${mine.length ? `<h3 style="margin-top:12px">Yours, due in the next 7 days</h3>${mine.map((r) => `<div class="item"><div><a href="${r.step_id ? `#item-${r.id}` : `#engagement-${r.engagement_id}`}">${X.esc(r.title)}</a> <span class="small mute">${X.esc(eng(r.engagement_id)?.number || '')}</span></div><span class="small${r.plan_end < today() ? ' late' : ''}">${dd(r.plan_end)}</span></div>`).join('')}` : ''}</section>`;
}
const addDays = (s, n) => new Date(Date.parse(s + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

// ---------------------------------------------------------------- portfolio dashboard
export function engagementsPage() {
  const all = S().engagements.slice().sort((a, b) => (a.created_at < b.created_at ? 1 : -1)), act = all.filter((e) => e.status === 'Active');
  const ms = Object.fromEntries(all.map((e) => [e.id, m(e)]));
  const waitingGates = S().steps.filter((s) => s.kind === 'gate' && s.gate_state === 'Submitted' && act.some((e) => e.id === s.engagement_id));
  const accepted = S().proposals.filter((p) => p.status === 'Accepted' && !all.some((e) => e.proposal_id === p.id));
  const soon = act.flatMap((e) => stepsOf(e.id).filter((s) => s.kind !== 'ongoing' && !['Done', 'Not applicable'].includes(s.status) && s.plan_end && s.plan_end <= addDays(today(), 14)).map((s) => ({ ...s, e })))
    .concat(act.flatMap((e) => itemsOf(e.id).filter((i) => !i.done && i.plan_end && i.plan_end <= addDays(today(), 14)).map((i) => ({ ...i, e, isItem: true })))).sort((a, b) => (a.plan_end < b.plan_end ? -1 : 1));
  const tile = (v, l, bad) => `<span class="stat"><b${bad ? ' class="late"' : ''}>${v}</b><span>${l}</span></span>`;
  return `<div class="head"><h1>Engagements</h1></div>
    ${accepted.length ? `<p class="demo">${accepted.length} accepted ${accepted.length === 1 ? 'proposal has' : 'proposals have'} no engagement yet: ${accepted.map((p) => `<button class="btn sm" data-eopen="${p.id}">Open ${X.esc(p.number)}</button>`).join(' ')}</p>` : ''}
    <div class="stages">${tile(act.length, 'Active engagements')}${tile(act.filter((e) => ms[e.id].health.overall !== 'Green').length, 'Need attention', act.some((e) => ms[e.id].health.overall === 'Red'))}
      ${tile(waitingGates.length, 'Gates waiting on clients')}${tile(act.reduce((a, e) => a + ms[e.id].late.length, 0), 'Late steps', act.some((e) => ms[e.id].late.length))}
      ${tile(Math.round(act.reduce((a, e) => a + ms[e.id].remaining, 0)), 'Hours of work left')}</div>
    <section class="card table" style="margin-bottom:16px"><div class="lines"><table style="min-width:980px"><thead><tr><th>Engagement</th><th>Client</th><th>Phase</th><th class="num">Complete</th><th>Forecast finish</th><th>Schedule</th><th>Budget</th><th>Client turnaround</th><th>Overall</th><th>Next gate</th></tr></thead>
      <tbody>${all.map((e) => { const x = ms[e.id]; return `<tr><td><a href="#engagement-${e.id}"><b>${X.esc(e.number)}</b></a><br><span class="small mute">${X.esc(e.title)}</span></td><td>${X.esc(X.coName(e.company_id))}</td>
        <td>${e.status === 'Active' ? PHASE_NAMES[e.phase] : pill(e.status)}</td><td class="num">${x.pct}%</td><td>${dd(x.forecast)}${x.behind > 0 ? `<br><span class="small late">${x.behind} days behind plan</span>` : ''}</td>
        <td>${rag(x.health.schedule)}</td><td>${rag(x.health.budget, x.budget ? `${Math.round(x.projected)} of ${Math.round(x.budget)} h` : 'No budget')}</td><td>${rag(x.health.client, x.waiting.length ? `${x.waitDays} days` : 'Nothing waiting')}</td><td>${rag(x.health.overall)}</td>
        <td class="small">${x.nextGate ? `${X.esc(x.nextGate.title.split(':')[0])}, ${dd(x.nextGate.plan_end)}${x.nextGate.gate_state ? `<br>${pill(x.nextGate.gate_state)}` : ''}` : 'All gates approved'}</td></tr>`; }).join('') || '<tr><td colspan="10" class="empty">No engagements yet. A proposal the client accepts opens one automatically.</td></tr>'}</tbody></table></div></section>
    <div class="home"><section class="card"><h2>Hours: used, projected and approved</h2><p class="small mute">Bar = hours used plus hours still estimated. Black line = hours approved in the proposal.</p>
        ${hbars(act.map((e) => ({ label: e.number, value: ms[e.id].projected, target: ms[e.id].budget || null, color: ms[e.id].health.budget === 'Red' ? 'var(--bad)' : 'var(--gold)', note: `${Math.round(ms[e.id].actual)} used, ${Math.round(ms[e.id].projected)} projected` })), { unit: ' h', label: 'Hours by engagement' })}</section>
      <section class="card"><h2>Workload: hours of open work by person</h2>${hbars(workload(act), { unit: ' h', label: 'Workload by person' })}</section>
      <section class="card"><h2>Progress by engagement</h2>${hbars(act.map((e) => ({ label: e.number, value: ms[e.id].pct, note: `${ms[e.id].pct}%`, color: 'var(--ok)' })), { max: 100, label: 'Percent complete' })}</section>
      <section class="card"><h2>Due in the next 14 days</h2>${soon.slice(0, 14).map((r) => `<div class="item"><div><a href="${r.isItem ? `#item-${r.id}` : `#engagement-${r.e.id}`}">${X.esc(r.title)}</a> <span class="small mute">${X.esc(r.e.number)}${r.isItem ? `, ${ITEM_KINDS[r.kind].label.toLowerCase()}` : ''}</span></div><span class="small${r.plan_end < today() ? ' late' : ''}">${dd(r.plan_end)}</span></div>`).join('') || '<p class="empty">Nothing due.</p>'}</section></div>`;
}

// ---------------------------------------------------------------- engagement page
const ANALYST_TABS = ['dash', 'check', 'tasks', 'forms'];
const TABS = [['dash', 'Dashboard'], ['impl', 'Implementation'], ['eval', 'Evaluation'], ['check', 'Checklist'], ['gantt', 'Schedule'], ['tasks', 'Tasks'], ['forms', 'Forms'], ['files', 'Files'], ['hist', 'History']];
export function engagementPage(id) {
  const e = eng(id); if (!e) return '<p class="empty">That engagement was not found.</p>';
  if (ui.editing !== id) { ui.editing = id; ui.dirty = false; }
  const tab = partner() || ANALYST_TABS.includes(ui.tab[id]) ? ui.tab[id] || 'dash' : 'dash', p = S().proposals.find((x) => x.id === e.proposal_id);
  const cos = (S().agreements || []).filter((a) => a.engagement_id === id);
  return `<div class="head"><div><p class="small mute"><a href="#engagements">Engagements</a></p><h1>${X.esc(e.number)}: ${X.esc(e.title)}</h1>
      <p class="mute"><a href="#company-${e.company_id}">${X.esc(X.coName(e.company_id))}</a>${p ? ` · proposal <a href="#proposal-${p.id}">${X.esc(p.number)}</a>` : ''} · started ${dd(e.start_date)}${e.baseline_at ? ` · plan baselined ${X.esc(X.when(e.baseline_at))}` : ' · plan not baselined yet (set at Gate 0)'}</p></div>
    ${partner() ? `<span class="right row"><label>Status<select data-estatus="${id}">${X.options(['Active', 'On hold', 'Closed'], e.status)}</select></label><label>Lead<select data-elead="${id}">${staffOpts(e.lead)}</select></label>
      <label>Hours approved<input type="number" min="0" step="0.5" data-ebudget="${id}" value="${e.budget_hours}" style="width:110px"></label></span>` : `<span class="right small mute">${X.esc(e.status)} · lead ${X.esc(X.staffName(e.lead))}</span>`}</div>
    ${partner() ? `<p class="small row" style="gap:8px;margin:-4px 0 10px">Contract and change orders: ${cos.map((a) => `<a href="#agreement-${a.id}">${X.esc(a.number)}</a> <span class="pill${a.status === 'Signed' ? ' ok' : a.status === 'Declined' ? ' bad' : ''}">${X.esc(a.status)}</span>`).join(' ') || '<span class="mute">none yet</span>'} <button class="btn sm" data-conew="${id}">New change order</button></p>` : ''}
    <div class="steps">${PHASE_NAMES.map((n, i) => `<span class="${i < e.phase || e.status === 'Closed' ? 'done' : i === e.phase ? 'now' : ''}">${i}. ${n}</span>`).join('')}</div>
    <div class="tabs" role="tablist">${TABS.filter(([k]) => partner() || ANALYST_TABS.includes(k)).map(([k, l]) => `<button data-etab="${k}" aria-pressed="${tab === k}">${l}</button>`).join('')}</div>
    ${{ dash: dashTab, impl: implTab, eval: evalTab, check: checkTab, gantt: ganttTab, tasks: tasksTab, forms: formsTab, files: (x) => X.filesCard('engagement', x.id), hist: histTab }[tab](e)}`;
}

function tiles(e, x) {
  const t = (v, l, bad, sub) => `<span class="stat"><b${bad ? ' class="late"' : ''}>${v}</b><span>${l}</span>${sub ? `<span class="small mute" style="display:block">${sub}</span>` : ''}</span>`;
  return `<div class="stages">${t(rag(x.health.overall), 'Overall health')}${t(x.pct + '%', 'Complete', false, 'by estimated hours')}
    ${t(dd(x.forecast), 'Forecast finish', x.behind > 0, x.behind != null ? (x.behind > 0 ? `${x.behind} days behind plan` : 'on the original plan') : 'no baseline yet')}
    ${t(Math.round(x.remaining) + ' h', 'Expected time to complete')}${t(`${Math.round(x.actual)} / ${Math.round(x.budget) || '–'} h`, 'Hours used of approved', x.health.budget === 'Red', `projected ${Math.round(x.projected)} h`)}
    ${t(x.late.length + x.lateItems.length, 'Late steps and tasks', x.late.length + x.lateItems.length > 0, `${x.late.length} steps, ${x.lateItems.length} tasks`)}
    ${t(x.waiting.length, 'Waiting on the client', x.health.client !== 'Green', x.waiting.length ? `longest ${x.waitDays} days` : '')}</div>`;
}

function dashTab(e) {
  const x = m(e), st = stepsOf(e.id), its = itemsOf(e.id), b = burnup(st, its, timeOf(e.id), today()), risk = TEMPLATES.M2.calc(formData(e.id).M2 || {});
  const comms = its.filter((i) => i.kind === 'communication' && i.status !== 'Cancelled').sort((a, b2) => ((a.plan_end || '9') < (b2.plan_end || '9') ? -1 : 1));
  const mats = its.filter((i) => i.kind === 'material');
  const next = st.filter((s) => s.kind !== 'ongoing' && !['Done', 'Not applicable'].includes(s.status) && s.plan_end && s.plan_end <= addDays(today(), 14)).map((s) => ({ ...s, t: 'Step' }))
    .concat(its.filter((i) => !i.done && i.plan_end && i.plan_end <= addDays(today(), 14)).map((i) => ({ ...i, t: ITEM_KINDS[i.kind].label }))).sort((a, b2) => (a.plan_end < b2.plan_end ? -1 : 1));
  const proj = b.actual.length ? [[b.actual.at(-1)[0], b.actual.at(-1)[1]], [x.forecast, x.projected]] : [];
  const over = partner() && x.budget > 0 && x.projected > x.budget * 1.05;
  return `${over ? `<p class="demo">The plan's estimates add up to ${Math.round(x.projected)} h, more than the ${Math.round(x.budget)} h approved. <button class="btn sm gold" data-esize="${e.id}">Size the plan to the approved hours</button></p>` : ''}${tiles(e, x)}
    <div class="row small" style="margin:-6px 0 14px;gap:16px"><span>Schedule ${rag(x.health.schedule)}</span><span>Budget ${rag(x.health.budget)}</span><span>Client turnaround ${rag(x.health.client)}</span>
      ${x.nextGate ? `<span>Next gate: <b>${X.esc(x.nextGate.title.split(':')[0])}</b> planned ${dd(x.nextGate.plan_end)}${x.nextGate.gate_state ? ` ${pill(x.nextGate.gate_state)}` : ''}</span>` : ''}</div>
    <div class="home">
      <section class="card"><h2>Progress by phase</h2>${hbars(x.byPhase.map((p) => ({ label: `${p.phase}. ${p.name}`, value: p.pct, note: `${p.pct}% · ${p.done}/${p.total}${p.late ? ` · ${p.late} late` : ''}`, color: p.late ? 'var(--bad)' : p.pct === 100 ? 'var(--ok)' : 'var(--gold)' })), { max: 100, label: 'Progress by phase' })}</section>
      <section class="card"><h2>Hours: planned, used and projected</h2>${lines([{ label: 'Planned (estimated hours due by date)', color: 'var(--mute)', points: b.plan }, { label: 'Used (logged)', color: 'var(--gold)', points: b.actual }, { label: 'Projected to finish', color: 'var(--bad)', dash: true, points: proj }], { today: today(), unit: ' h', target: x.budget || null, label: 'Hours burn-up' })}</section>
      <section class="card"><h2>Steps by status</h2>${donut(Object.entries(x.statusCounts).filter(([k]) => !['Not applicable', 'Late'].includes(k)).map(([k, v]) => ({ label: k, value: v, color: STATUS_COLOR[k] })), { center: x.pct + '%', sub: 'complete', label: 'Steps by status' })}${x.late.length ? `<p class="small late" style="margin-top:8px">${x.late.length} of these ${x.late.length === 1 ? 'is' : 'are'} late</p>` : ''}</section>
      <section class="card"><h2>Next 14 days</h2>${next.slice(0, 12).map((r) => `<div class="item"><div>${r.t === 'Step' ? `<button class="link" data-sedit="${r.id}">${X.esc(r.title)}</button>` : `<a href="#item-${r.id}">${X.esc(r.title)}</a>`} <span class="small mute">${X.esc(r.t)}${r.owner ? `, ${X.esc(X.staffName(r.owner))}` : ''}</span></div><span class="small${r.plan_end < today() ? ' late' : ''}">${dd(r.plan_end)}</span></div>`).join('') || '<p class="empty">Nothing due.</p>'}</section>
      <section class="card"><h2>Communications calendar</h2>${comms.slice(0, 10).map((i) => `<div class="item"><div><a href="#item-${i.id}">${X.esc(i.title)}</a> <span class="small mute">${X.esc([i.details?.audience, i.details?.channel].filter(Boolean).join(', '))}</span></div>${pill(i.status, itemLate(i, today()))}<span class="small">${dd(i.plan_end)}</span></div>`).join('') || '<p class="empty">No communications yet. Add them under Tasks.</p>'}</section>
      <section class="card"><h2>Training materials pipeline</h2>${stack(ITEM_KINDS.material.statuses.filter((s) => s !== 'Not applicable').map((s, i) => ({ label: s, value: mats.filter((x2) => x2.status === s).length, color: ['var(--mute)', '#C9A86A', '#5B9BD5', '#8E7CC3', 'var(--bad)', 'var(--gold)', 'var(--ok)'][i] })), { label: 'Training materials by status' })}
        ${mats.filter((i) => itemLate(i, today())).map((i) => `<p class="small late">Late: <a href="#item-${i.id}">${X.esc(i.title)}</a>, due ${dd(i.plan_end)}</p>`).join('')}</section>
      <section class="card"><h2>Workload on this engagement</h2>${hbars(workload([e]), { unit: ' h', label: 'Workload by person' })}</section>
      <section class="card"><h2>Risks and blockers</h2>${risk.map(([k, v]) => `<div class="row"><span class="mute">${X.esc(k)}</span><b class="right">${v}</b></div>`).join('')}
        ${st.filter((s) => s.status === 'Blocked').map((s) => `<p class="small"><span class="pill bad">Blocked</span> <button class="link" data-sedit="${s.id}">${X.esc(s.title)}</button>${s.status_note ? ` <span class="mute">${X.esc(s.status_note)}</span>` : ''}</p>`).join('')}
        <p class="small" style="margin-top:8px"><a href="#eform-${e.id}.M2">Open the RAID log</a></p></section>
    </div>`;
}

// ---------------------------------------------------------------- implementation and evaluation dashboards
const heat = (v, lo, hi) => { if (v == null) return 'background:transparent'; const t = Math.max(0, Math.min(1, (v - lo) / (hi - lo))); return `background:${t >= .75 ? 'rgba(80,170,110,.45)' : t >= .5 ? 'rgba(197,160,89,.40)' : t >= .3 ? 'rgba(220,150,60,.45)' : 'rgba(200,80,80,.45)'}`; };
const rowsOf = (d, t) => d?.t?.[keyOf(t)] || [];

function implTab(e) {
  const fd = formData(e.id), its = itemsOf(e.id);
  const teams = rowsOf(fd.I1, 'Teams').filter((r) => r.team);
  const ready = teams.map((r) => { const v = [r.adkar_a_d_k_0_100, r.sponsorship_0_100, r.alignment_0_100, r.learning_readiness_0_100].map(N); const i = v.some((n) => n == null) ? null : Math.round(0.3 * v[0] + 0.25 * v[1] + 0.2 * v[2] + 0.25 * v[3]); return { ...r, idx: i }; });
  const adk = rowsOf(fd.A5, 'Results').filter((r) => r.team), latest = {}; adk.forEach((r) => { if (!latest[r.team] || r.survey === 'Before launch') latest[r.team] = r; });
  const sessions = its.filter((i) => i.kind === 'session' && (i.details?.session_type || 'Training class') === 'Training class' && i.status !== 'Cancelled');
  const held = sessions.filter((i) => i.status === 'Held'), reg = held.reduce((a, i) => a + (N(i.details?.registered) || 0), 0), att = held.reduce((a, i) => a + (N(i.details?.attended) || 0), 0);
  const comms = its.filter((i) => i.kind === 'communication' && i.status !== 'Cancelled'), sent = comms.filter((i) => i.status === 'Sent'), onTime = sent.filter((i) => !i.plan_end || (i.ended_on && i.ended_on <= i.plan_end));
  const issues = rowsOf(fd.I4, 'Issues').filter((r) => r.issue_or_question), barriers = rowsOf(fd.I2, 'Log').filter((r) => r.item);
  const pulse = rowsOf(fd.V2, 'Pulse').filter((r) => r.team), lastPulse = {}; pulse.forEach((r) => { lastPulse[r.team] = r; });
  const enr = rowsOf(fd.I3, 'Sessions').filter((r) => r.session);
  const t = (v, l, sub) => `<span class="stat"><b>${v}</b><span>${l}</span>${sub ? `<span class="small mute" style="display:block">${sub}</span>` : ''}</span>`;
  const go = fd.I1?.f?.decision;
  return `<p class="mute" style="margin-bottom:12px">Live data from the implementation forms (I1 to I4, A5, V2) and the session and communication tasks. When Gate 4 is approved, this picture is saved as the implementation record for the evaluation.</p>
    <div class="stages">${t(go ? rag(go === 'Go' ? 'Green' : go === 'Hold' ? 'Red' : 'Amber', go) : '–', 'Go or no-go', fd.I1?.f?.decision_date ? dd(fd.I1.f.decision_date) : 'not decided')}
      ${t(`${held.length} / ${sessions.length}`, 'Training sessions held')}${t(reg ? Math.round(att / reg * 100) + '%' : '–', 'Attendance', `${att} of ${reg} registered`)}
      ${t(avg(held.map((i) => N(i.details?.average_l1_score_0_100)).filter((v) => v != null)) ?? '–', 'Average L1 score')}${t(avg(held.map((i) => N(i.details?.average_l2_gain_0_100)).filter((v) => v != null)) ?? '–', 'Average L2 gain')}
      ${t(`${sent.length} / ${comms.length}`, 'Communications sent', `${onTime.length} on time`)}${t(enr.length ? `${enr.reduce((a, r) => a + (N(r.enrolled) || 0), 0)} / ${enr.reduce((a, r) => a + (N(r.capacity) || 0), 0)}` : '–', 'Enrolled of capacity (I3)')}</div>
    <div class="home">
      <section class="card"><h2>Readiness by team (I1)</h2>${ready.length ? hbars(ready.map((r) => ({ label: r.team, value: r.idx ?? 0, note: r.idx == null ? 'incomplete' : `${r.idx}${r.barrier_point && r.barrier_point !== 'None' ? ` · barrier: ${r.barrier_point}` : ''}`, color: r.idx == null ? 'var(--mute)' : r.idx >= 70 && (!r.barrier_point || r.barrier_point === 'None') ? 'var(--ok)' : r.idx >= 55 ? 'var(--gold)' : 'var(--bad)' })), { max: 100, label: 'Readiness index by team' }) : '<p class="empty">Fill in I1 to see readiness.</p>'}</section>
      <section class="card"><h2>ADKAR by team (A5, latest before launch)</h2>${Object.keys(latest).length ? `<div class="lines"><table class="heat"><thead><tr><th>Team</th>${['A', 'D', 'K', 'A', 'R'].map((l) => `<th class="num">${l}</th>`).join('')}<th>Barrier</th></tr></thead><tbody>
        ${Object.values(latest).map((r) => { const hide = N(r.responses) != null && N(r.responses) < 5; return `<tr><td>${X.esc(r.team)}<br><span class="small mute">${X.esc(r.survey || '')}${hide ? ', fewer than 5 responses' : ''}</span></td>${['awareness', 'desire', 'knowledge', 'ability', 'reinforcement'].map((k) => `<td class="num" style="${hide ? '' : heat(N(r[k]), 1, 5)}">${hide ? '·' : X.esc(r[k] ?? '')}</td>`).join('')}<td>${hide ? '' : X.esc(['awareness', 'desire', 'knowledge', 'ability', 'reinforcement'].find((k) => N(r[k]) != null && N(r[k]) <= 3)?.replace(/^./, (c) => c.toUpperCase()) || 'None')}</td></tr>`; }).join('')}</tbody></table></div>` : '<p class="empty">Fill in A5 to see ADKAR results.</p>'}</section>
      <section class="card"><h2>Go-live support issues (I4)</h2>${stack(['How-to', 'System defect', 'Access', 'Process'].map((c, i) => ({ label: c, value: issues.filter((r) => r.category === c).length, color: ['var(--gold)', 'var(--bad)', '#5B9BD5', '#8E7CC3'][i] })), { label: 'Issues by category' })}
        <p class="small" style="margin-top:8px">${issues.filter((r) => r.resolution).length} resolved, ${issues.filter((r) => !r.resolution).length} open, ${issues.filter((r) => r.added_to_faq === 'Yes').length} added to the FAQ.${fd.I4?.f?.exit_criteria ? ` Exit criteria: ${X.esc(fd.I4.f.exit_criteria)}` : ''}</p></section>
      <section class="card"><h2>Barriers and quick wins (I2)</h2>${hbars(['Awareness', 'Desire', 'Knowledge', 'Ability', 'Reinforcement'].map((k) => ({ label: k, value: barriers.filter((r) => r.type === 'Barrier' && r.adkar_element === k && r.status !== 'Closed').length, color: 'var(--bad)' })), { label: 'Open barriers by ADKAR element' })}
        <p class="small">${barriers.filter((r) => r.type === 'Quick win').length} quick wins logged; ${barriers.filter((r) => r.type === 'Barrier' && r.status === 'Closed').length} barriers closed.</p></section>
      <section class="card"><h2>Bridges transition by team (V2, latest pulse)</h2>${Object.values(lastPulse).length ? Object.values(lastPulse).map((r) => `<p class="small"><b>${X.esc(r.team)}</b> <span class="mute">${X.esc(r.pulse || '')}${N(r.ending) >= 40 ? ' · listening session needed' : ''}</span></p>${stack([{ label: 'Ending', value: N(r.ending) || 0, color: 'var(--bad)' }, { label: 'Neutral zone', value: N(r.neutral_zone) || 0, color: 'var(--gold)' }, { label: 'New beginning', value: N(r.new_beginning) || 0, color: 'var(--ok)' }], { label: 'Bridges stages' })}`).join('') : '<p class="empty">Record a Bridges pulse in V2.</p>'}</section>
      <section class="card"><h2>Communications: planned and sent</h2>${hbars([['Planned', comms.length, 'var(--mute)'], ['Sent', sent.length, 'var(--gold)'], ['Sent on time', onTime.length, 'var(--ok)'], ['Late', comms.filter((i) => itemLate(i, today())).length, 'var(--bad)']].map(([l, v, c]) => ({ label: l, value: v, color: c })), { label: 'Communications' })}</section>
    </div>`;
}

function evalTab(e) {
  const fd = formData(e.id), snaps = S().snapshots.filter((s) => s.engagement_id === e.id).sort((a, b) => (a.taken_at < b.taken_at ? -1 : 1));
  const rec = snaps.filter((s) => /Gate 4/.test(s.label)).at(-1) || null;
  const obs = rowsOf(fd.E1, 'Observations').filter((r) => r.team_or_learner || r.behavior_a1);
  const l3by = {}; obs.forEach((r) => { const k = r.team_or_learner || 'All'; l3by[k] = l3by[k] || { '30_days': [], '60_days': [], '90_days': [] }; ['30_days', '60_days', '90_days'].forEach((c) => { if (r[c]) l3by[k][c].push(r[c] === 'Observed' ? 100 : r[c] === 'Partly' ? 50 : 0); }); });
  const meas = rowsOf(fd.E2, 'Measures').filter((r) => r.measure_a1_goal);
  const roi = TEMPLATES.E3.calc(fd.E3 || {}), reinf = TEMPLATES.E4.calc(fd.E4 || {});
  const teams = rowsOf(fd.E5, 'Teams').filter((r) => r.team);
  const before = Object.fromEntries((rec ? rowsOf(rec.data.forms?.I1, 'Teams') : []).filter((r) => r.team).map((r) => { const v = [r.adkar_a_d_k_0_100, r.sponsorship_0_100, r.alignment_0_100, r.learning_readiness_0_100].map(N); return [r.team, v.some((n) => n == null) ? null : Math.round(0.3 * v[0] + 0.25 * v[1] + 0.2 * v[2] + 0.25 * v[3])]; }));
  const certs = TEMPLATES.E6.calc(fd.E6 || {}), hand = rowsOf(fd.E7, 'Handover').filter((r) => r.item);
  const cell = (v) => `<td class="num" style="${heat(N(v), 0, 100)}">${X.esc(v ?? '')}</td>`;
  return `<p class="mute" style="margin-bottom:12px">Live data from the evaluation forms (E1 to E7). ${rec ? `Compared with the implementation record saved ${X.esc(X.when(rec.taken_at))}.` : 'The implementation record is saved when Gate 4 is approved; until then the comparison column stays empty.'}</p>
    <div class="stages">${roi.map(([k, v]) => `<span class="stat"><b>${X.esc(v)}</b><span>${X.esc(k)}</span></span>`).slice(2).join('')}${reinf.map(([k, v]) => `<span class="stat"><b>${X.esc(v)}</b><span>${X.esc(k)}</span></span>`).join('')}
      ${certs.map(([k, v]) => `<span class="stat"><b${v ? ' class="late"' : ''}>${v}</b><span>Certifications ${X.esc(k.toLowerCase())}</span></span>`).join('')}<span class="stat"><b>${hand.filter((r) => r.accepted === 'Yes').length} / ${hand.length}</b><span>Handover items accepted</span></span></div>
    <section class="card" style="margin-bottom:16px"><h2>Adoption heatmap (E5)</h2><p class="small mute">Each cell 0 to 100. Green 75+, gold 50 to 74, orange 30 to 49, red below 30. The index uses the weakest-link adjustment; a barrier point caps the band at At risk.</p>
      ${teams.length ? `<div class="lines"><table class="heat" style="min-width:900px"><thead><tr><th>Team</th><th class="num">L1</th><th class="num">L2</th><th class="num">L3</th><th class="num">L4</th><th class="num">ADKAR A, R</th><th class="num">Reinforcement</th><th class="num">Adoption index</th><th>Band</th><th class="num">Readiness at go-live</th><th>Lewin</th><th>Bridges</th></tr></thead><tbody>
        ${teams.map((r) => { const a = adoption(r); return `<tr><td>${X.esc(r.team)}</td>${['l1', 'l2', 'l3', 'l4', 'adkar_a_and_r', 'reinforcement'].map((k) => cell(r[k])).join('')}${cell(a?.index)}<td>${a ? rag(a.band === 'Adopted' || a.band === 'On track' ? 'Green' : a.band === 'At risk' ? 'Amber' : 'Red', a.band) : '–'}</td>${cell(before[r.team])}<td>${X.esc(r.lewin_phase || '')}</td><td class="small">${X.esc(r.bridges_e_n_b || '')}</td></tr>`; }).join('')}</tbody></table></div>` : '<p class="empty">Fill in E5 to see the adoption heatmap.</p>'}</section>
    <div class="home">
      <section class="card"><h2>L3 behavior by team (E1)</h2>${Object.keys(l3by).length ? `<div class="lines"><table class="heat"><thead><tr><th>Team or learner</th><th class="num">30 days</th><th class="num">60 days</th><th class="num">90 days</th><th>Refreeze</th></tr></thead><tbody>${Object.entries(l3by).map(([k, v]) => { const s = ['30_days', '60_days', '90_days'].map((c) => avg(v[c])); return `<tr><td>${X.esc(k)}</td>${s.map((n) => cell(n)).join('')}<td>${s[2] == null ? '–' : s[2] >= 70 ? rag('Green', 'Holding') : rag('Red', 'Not yet')}</td></tr>`; }).join('')}</tbody></table></div>` : '<p class="empty">Record observations in E1.</p>'}</section>
      <section class="card"><h2>L4 results against target (E2)</h2>${meas.length ? hbars(meas.map((r) => { const v = TEMPLATES.E2.calc({ t: { measures: [r] } })[0][1]; return { label: r.measure_a1_goal, value: typeof v === 'number' ? v : 0, note: typeof v === 'number' ? `${v}% of target gain` : v, color: typeof v === 'number' && v >= 100 ? 'var(--ok)' : 'var(--gold)' }; }), { max: 120, label: 'L4 progress to target' }) : '<p class="empty">Record measures in E2.</p>'}</section>
      <section class="card"><h2>Return on investment (E3)</h2>${roi.map(([k, v]) => `<div class="row"><span class="mute">${X.esc(k)}</span><b class="right">${X.esc(v)}</b></div>`).join('')}<p class="small" style="margin-top:8px"><a href="#eform-${e.id}.E3">Open the ROI worksheet</a></p></section>
      <section class="card"><h2>Saved snapshots</h2>${snaps.map((s) => `<div class="item"><div><b>${X.esc(s.label)}</b> <span class="small mute">${X.esc(X.when(s.taken_at))}</span></div></div>`).join('') || '<p class="mute">None yet. One is saved at every gate approval.</p>'}<button class="btn sm" data-esnap="${e.id}" style="margin-top:10px">Save a snapshot now</button></section>
    </div>`;
}

// ---------------------------------------------------------------- checklist
function checkTab(e) {
  const f = ui.filter, x = m(e), all = stepsOf(e.id), its = itemsOf(e.id);
  const show = all.filter((s) => (f.phase === '' || String(s.phase) === f.phase || (s.kind === 'ongoing' && f.phase === 'o')) && (!f.status || (f.status === 'Late' ? stepLate(s, today()) : s.status === f.status))
    && (!f.owner || s.owner === f.owner) && (!f.priority || s.priority === f.priority));
  const row = (s) => {
    const late = stepLate(s, today()), mine = its.filter((i) => i.step_id === s.id), est = stepEstimate(s, its);
    const appr = s.kind === 'gate' && s.client_visible ? `<p class="small" style="margin-top:4px">${s.approver_email ? `Client approver: ${X.esc(s.approver_email)}${s.backup_email ? `, backup ${X.esc(s.backup_email)}` : ''}` : '<span class="late">No client approver named yet</span>'}${partner() && s.gate_state !== 'Approved' ? ` <button class="btn sm" data-gappr="${s.id}">Gate approvers</button>` : ''}</p>` : '';
    const gate = s.kind !== 'gate' ? '' : !partner() ? `<div class="row" style="gap:6px;margin-top:4px">${s.gate_state ? pill(s.gate_state) : ''}</div>` : `<div class="row" style="gap:6px;margin-top:4px">${s.gate_state ? pill(s.gate_state) : ''}${s.gate_state === 'Approved' ? `<span class="small mute">by ${X.esc(s.gate_by_name)}, ${X.esc(X.when(s.gate_at))}</span>`
      : `${s.gate_state === 'Submitted' ? '' : `<button class="btn sm gold" data-gsubmit="${s.id}"${s.phase > e.phase ? ' disabled title="Finish the earlier gate first"' : ''}>Send for approval</button>`}${s.gate_state === 'Submitted' ? `<button class="btn sm" data-grecord="${s.id}">Record client decision</button><span class="small mute">sent ${X.esc(X.when(s.gate_submitted_at))}</span>` : ''}`}</div>${s.gate_note && s.gate_state === 'Changes requested' ? `<p class="small late">${X.esc(s.gate_note)}</p>` : ''}`;
    return `<tr class="${s.kind === 'gate' ? 'gate' : ''}"><td class="small mute">${X.esc(s.code)}</td>
      <td>${partner() ? `<button class="link" data-sedit="${s.id}" style="text-align:left">${X.esc(s.title)}</button>` : `<b>${X.esc(s.title)}</b>`}${s.template ? `<br><span class="small">${s.template.split(',').map((c) => TEMPLATES[c] ? `<a href="#eform-${e.id}.${c}">${X.esc(formLabel(c))}</a>` : c).join('; ')}</span>` : ''}${s.frameworks ? ` <span class="small mute">${X.esc(s.frameworks)}</span>` : ''}${s.client_visible ? '' : ' <span class="pill">Internal</span>'}${gate}${appr}</td>
      <td>${s.kind === 'gate' || !partner() ? pill(s.status, late) : `<select data-sstat="${s.id}" aria-label="Status">${X.options(STEP_STATUSES, s.status)}</select>${late ? '<span class="small late">Late</span>' : ''}`}${s.status_note && s.kind !== 'gate' ? `<br><span class="small mute">${X.esc(s.status_note)}</span>` : ''}</td>
      <td class="small">${s.owner ? X.esc(X.staffName(s.owner)) : '<span class="mute">Nobody</span>'}${s.client_owner ? `<br><span class="mute">Client: ${X.esc(s.client_owner)}</span>` : ''}</td>
      <td><span class="pill${s.priority === 'Critical' ? ' bad' : ''}">${X.esc(s.priority)}</span>${s.priority !== s.priority_default ? '<br><span class="small mute">changed</span>' : ''}</td><td class="small">${X.esc(s.effort)}</td>
      <td class="small${late ? ' late' : ''}">${dd(s.plan_start)} to ${dd(s.plan_end)}${s.base_end && s.base_end !== s.plan_end ? `<br><span class="mute">was ${dd(s.base_end)}${s.slips ? `, moved ${s.slips}x` : ''}</span>` : ''}</td>
      <td class="small">${s.started_on ? dd(s.started_on) : '–'}<br>${s.ended_on ? dd(s.ended_on) : ''}</td>
      <td class="num small">${hrs(s.actual_hours)} / ${hrs(est)}</td><td class="small">${mine.length ? `${mine.filter((i) => i.done).length}/${mine.length}` : ''}${partner() ? `<button class="btn sm" data-inew="${s.id}" aria-label="Add a task to ${X.esc(s.title)}">+ Task</button>` : ''}</td></tr>`;
  };
  const groups = [...PHASE_NAMES.map((n, i) => [String(i), `${i}. ${n}`, show.filter((s) => s.phase === i && s.kind !== 'ongoing')]), ['o', 'Every phase (weekly controls)', show.filter((s) => s.kind === 'ongoing')]].filter((g) => g[2].length);
  return `<div class="filters" data-cfilter><select name="phase" aria-label="Phase">${X.options([...PHASE_NAMES.map((n, i) => [String(i), `${i}. ${n}`]), ['o', 'Every phase']], f.phase, 'All phases')}</select>
      <select name="status" aria-label="Status">${X.options([...STEP_STATUSES, 'Late'], f.status, 'Any status')}</select><select name="owner" aria-label="Owner">${staffOpts(f.owner, 'Anyone')}</select>
      <select name="priority" aria-label="Priority">${X.options(PRIORITIES, f.priority, 'Any priority')}</select>${partner() ? `<button class="btn sm" data-snew="${e.id}">Add a step</button><button class="btn sm" data-tlog="${e.id}">Log time</button>` : ''}</div>
    ${groups.map(([k, label, list]) => { const p = x.byPhase[Number(k)]; return `<section class="card table" style="margin-bottom:14px"><div class="row" style="padding:12px 14px"><h2>${X.esc(label)}</h2>${p ? `<span class="small mute">${dd(p.start)} to ${dd(p.end)} · ${p.pct}% complete${p.late ? ` · <span class="late">${p.late} late</span>` : ''}</span>` : ''}</div>
      <div class="lines"><table style="min-width:1180px"><thead><tr><th>Code</th><th>Step</th><th>Status</th><th>Owner</th><th>Priority</th><th>Effort</th><th>Planned</th><th>Started / ended</th><th class="num">Hours used / est.</th><th>Tasks</th></tr></thead><tbody>${list.map(row).join('')}</tbody></table></div></section>`; }).join('') || '<p class="empty">Nothing matches.</p>'}`;
}

// ---------------------------------------------------------------- schedule (Gantt)
function ganttTab(e) {
  const x = m(e), st = stepsOf(e.id).filter((s) => s.kind !== 'ongoing'), its = itemsOf(e.id), rows = [];
  x.byPhase.forEach((p) => {
    rows.push({ label: `${p.phase}. ${p.name}`, kind: 'phase', start: p.start, end: p.end, title: `${p.name}: ${p.pct}% complete` });
    st.filter((s) => s.phase === p.phase).forEach((s) => {
      rows.push({ label: `${s.code} ${s.title}`, kind: s.kind, start: s.kind === 'gate' ? s.plan_end : s.plan_start, end: s.plan_end, base_end: s.base_end, status: s.status, late: stepLate(s, today()), title: s.title, href: '' });
      if (ui.showTasks) its.filter((i) => i.step_id === s.id && i.plan_end).forEach((i) => rows.push({ label: `${ITEM_KINDS[i.kind].label}: ${i.title}`, kind: 'item', start: i.plan_start || i.plan_end, end: i.plan_end, status: i.done ? 'Done' : 'In progress', late: itemLate(i, today()), href: `#item-${i.id}`, title: i.title }));
    });
  });
  return `<div class="row" style="margin-bottom:10px"><button class="btn sm" data-gtasks aria-pressed="${ui.showTasks}">${ui.showTasks ? 'Hide tasks' : 'Show tasks'}</button><button class="btn sm" data-resched="${e.id}">Move later steps to follow their predecessors</button>
      <span class="small mute right">Forecast finish ${dd(x.forecast)}${x.behind != null ? ` · ${x.behind > 0 ? `${x.behind} days behind the original plan` : 'on the original plan'}` : ''}</span></div>
    <section class="card">${ganttKey()}${gantt(rows, { today: today(), label: `${e.number} schedule` })}</section>
    <p class="small mute" style="margin-top:8px">Bars come from each step's planned dates. Change dates in the step itself (Checklist tab); later steps can then be moved to follow their predecessors.</p>`;
}

// ---------------------------------------------------------------- tasks
function tasksTab(e) {
  const f = ui.tasks, its = itemsOf(e.id).filter((i) => (!f.kind || i.kind === f.kind) && (!f.status || (f.status === 'Open' ? !i.done : f.status === 'Late' ? itemLate(i, today()) : i.done)))
    .sort((a, b) => ((a.plan_end || '9') < (b.plan_end || '9') ? -1 : 1));
  const counts = Object.keys(ITEM_KINDS).map((k) => [k, itemsOf(e.id).filter((i) => i.kind === k)]);
  return `<div class="stages">${counts.map(([k, l]) => `<button class="stat" data-tkind="${k}" style="text-align:left;cursor:pointer;font:inherit;color:inherit"><b>${l.filter((i) => i.done).length} / ${l.length}</b><span>${ITEM_KINDS[k].plural} finished</span></button>`).join('')}</div>
    <div class="filters" data-tfilter><select name="kind" aria-label="Kind">${X.options(Object.entries(ITEM_KINDS).map(([k, v]) => [k, v.plural]), f.kind, 'All kinds')}</select><select name="status" aria-label="Status">${X.options(['Open', 'Late', 'Finished'], f.status, 'Any status')}</select>
      <button class="btn sm gold" data-inew="${e.id}:eng">New task</button></div>
    ${f.kind === 'material' ? `<section class="card" style="margin-bottom:12px"><h2>Pipeline</h2>${stack(ITEM_KINDS.material.statuses.map((s, i) => ({ label: s, value: itemsOf(e.id).filter((x) => x.kind === 'material' && x.status === s).length, color: ['var(--mute)', '#C9A86A', '#5B9BD5', '#8E7CC3', 'var(--bad)', 'var(--gold)', 'var(--ok)', 'var(--line)'][i] })))}</section>` : ''}
    <section class="card table"><div class="lines"><table style="min-width:980px"><thead><tr><th>Task</th><th>Kind</th><th>Step</th><th>Status</th><th>Owner</th><th>Due or send date</th><th class="num">Hours used / est.</th><th>Files</th></tr></thead>
      <tbody>${its.map((i) => { const s = step(i.step_id); return `<tr><td><a href="#item-${i.id}"><b>${X.esc(i.title)}</b></a>${i.kind === 'communication' && i.details?.audience ? `<br><span class="small mute">To ${X.esc(i.details.audience)}${i.details.channel ? `, ${X.esc(i.details.channel)}` : ''}</span>` : ''}${i.kind === 'material' && i.details?.material_type ? `<br><span class="small mute">${X.esc(i.details.material_type)}</span>` : ''}</td>
        <td class="small">${ITEM_KINDS[i.kind].label}</td><td class="small">${s ? X.esc(s.code) : ''}</td><td>${pill(i.status, itemLate(i, today()))}</td><td class="small">${i.owner ? X.esc(X.staffName(i.owner)) : '–'}</td>
        <td class="small${itemLate(i, today()) ? ' late' : ''}">${dd(i.plan_end)}</td><td class="num small">${hrs(i.actual_hours)} / ${hrs(i.est_hours)}</td><td class="small">${(i.files || []).length || ''}</td></tr>`; }).join('') || '<tr><td colspan="8" class="empty">No tasks yet. Add communications, training materials, sessions, surveys or general tasks.</td></tr>'}</tbody></table></div></section>`;
}

// ---------------------------------------------------------------- forms list and history
function formsTab(e) {
  const forms = formsOf(e.id);
  return PHASE_NAMES.map((n, i) => { const list = Object.entries(TEMPLATES).filter(([, t]) => t.phase === i); return `<section class="card table" style="margin-bottom:12px"><div style="padding:12px 14px"><h2>${i}. ${n}</h2></div><table><tbody>
    ${list.map(([c, t]) => { const f = forms[c], fill = filled(c, f?.data); return `<tr><td style="width:60px"><b>${c}</b></td><td><a href="#eform-${e.id}.${c}">${X.esc(t.title)}</a>${t.internal ? ' <span class="pill">Internal</span>' : ''}${t.ongoing ? ' <span class="small mute">all phases</span>' : ''}</td>
      <td style="width:220px">${f ? `<div class="meter"><span style="width:${fill}%"></span></div><span class="small mute">${fill}% filled in</span>` : '<span class="small mute">Not started</span>'}</td>
      <td class="small" style="width:220px">${f ? `v${f.version}${f.locked ? ' · approved and locked' : ''} · ${X.esc(X.when(f.updated_at))}` : ''}</td></tr>`; }).join('')}</tbody></table></section>`; }).join('');
}
function histTab(e) {
  const ev = S().events.filter((x) => x.kind === 'engagement' && x.doc_id === e.id);
  return `<section class="card"><h2>Gate and approval history</h2><p class="small mute">The client sees this same history in the portal.</p><div class="hist">${ev.map((x) => `<div class="ev by-${x.side}"><div><span class="evside">${x.side === 'client' ? 'Client' : 'Griffin Consulting'}</span><br><span class="small mute">${X.esc(X.when(x.at))}</span></div>
    <div><b>${X.esc(x.event)}</b> <span class="small mute">by ${X.esc(x.by_name || '')}</span>${x.note ? `<p style="white-space:pre-wrap">${X.esc(x.note)}</p>` : ''}</div></div>`).join('') || '<p class="mute">Nothing yet.</p>'}</div></section>
    <p style="margin-top:12px"><button class="btn sm" data-audit>Change history for this engagement</button></p>`;
}

// ---------------------------------------------------------------- template form page: id = engagementId.code
export function formPage(id) {
  const [eid, code] = id.split('.'), e = eng(eid), T = TEMPLATES[code];
  if (!e || !T) return '<p class="empty">That form was not found.</p>';
  if (ui.editing !== id) { ui.editing = id; ui.dirty = false; }
  const f = formsOf(eid)[code], locked = !!f?.locked || !partner();
  const steps = stepsOf(eid).filter((s) => (s.template || '').split(',').includes(code));
  return `<div class="head"><div><p class="small mute"><a href="#engagement-${eid}">${X.esc(e.number)}</a> · ${PHASE_NAMES[T.phase]}</p><h1>${X.esc(formLabel(code))}</h1>
      <p class="mute">${f ? `Version ${f.version}${locked ? ', approved at a gate and locked' : ''}. Last saved ${X.esc(X.when(f.updated_at))} by ${X.esc(X.staffName(f.updated_by))}.` : 'Not started.'}${T.internal ? ' Internal: not shown in the client portal.' : ' Shown to the client in the portal.'}</p>
      ${steps.length ? `<p class="small">Checklist: ${steps.map((s) => `${X.esc(s.code)} ${pill(s.status, stepLate(s, today()))}`).join(' ')}</p>` : ''}</div>
    <span class="right row">${!partner() ? '<span class="pill">Read only</span>' : locked ? `<button class="btn" data-fversion="${f.id}">Open a new version</button>` : '<button class="btn gold" data-fsave>Save</button>'}<button class="btn" data-fprint>Print</button>${f ? `<button class="btn" data-fhist="${f.id}">Approved versions</button>` : ''}</span></div>
    <form class="card stack" data-eform="${id}" novalidate>${formHtml(code, f?.data, { locked, forms: formData(eid) })}</form>`;
}

// ---------------------------------------------------------------- task workspace page
export function itemPage(id) {
  const i = item(id); if (!i) return '<p class="empty">That task was not found.</p>';
  if (ui.editing !== id) { ui.editing = id; ui.dirty = false; }
  const K = ITEM_KINDS[i.kind], e = eng(i.engagement_id), s = step(i.step_id), d = i.details || {}, fields = K.fields.map(parseF);
  const entries = S().time.filter((t) => t.item_id === id), mine = partner() || i.owner === X.me().user_id;
  const revs = (S().reviews || []).filter((r) => r.item_id === id).sort((a, b) => a.seq - b.seq), canReview = mine && ['material', 'communication'].includes(i.kind);
  const rate = i.kind === 'survey' && N(d.invited) ? `${Math.round((N(d.responses) || 0) / N(d.invited) * 100)}% response rate` : i.kind === 'session' && N(d.registered) ? `${Math.round((N(d.attended) || 0) / N(d.registered) * 100)}% attendance` : '';
  return `<div class="head"><div><p class="small mute"><a href="#engagement-${e.id}">${X.esc(e.number)}</a> · ${s ? `${X.esc(s.code)} ${X.esc(s.title)}` : ''}</p><h1>${X.esc(i.title)}</h1>
      <p class="mute">${K.label} ${pill(i.status, itemLate(i, today()))}${rate ? ` · ${rate}` : ''}${i.done && i.ended_on ? ` · ${K.ended.toLowerCase()} ${dd(i.ended_on)}` : ''}</p></div>
    <span class="right row">${mine ? `<button class="btn gold" data-isave>Save</button><button class="btn" data-tlog="${e.id}" data-item="${id}">Log time</button>${canReview ? '<button class="btn" data-isend>Send for client review</button>' : ''}` : '<span class="pill">Read only: assigned to ' + X.esc(X.staffName(i.owner)) + '</span>'}${partner() ? `<button class="btn" data-audit>Change history</button>${i.actual_hours > 0 ? '' : '<button class="btn bad" data-idel>Delete</button>'}` : ''}</span></div>
    <form class="rec" data-eitem="${id}" novalidate>
      <div class="stack">
        <section class="card stack"><h2>Tracking</h2>
          <label>Title<input name="title" required maxlength="300" value="${X.esc(i.title)}"></label>
          <div class="two"><label>Status<select name="status">${X.options(K.statuses, i.status)}</select></label><label>Owner<select name="owner">${staffOpts(i.owner)}</select></label>
            <label>Priority<select name="priority">${X.options(PRIORITIES, i.priority)}</select></label><label>Level of effort<select name="effort">${X.options(EFFORTS, i.effort)}</select></label>
            <label>Estimated hours<input name="est_hours" type="number" min="0" step="0.25" value="${i.est_hours}"></label><label>Hours logged<input value="${i.actual_hours}" disabled></label>
            <label>Expected start<input name="plan_start" type="date" value="${i.plan_start || ''}"></label><label>${K.when}<input name="plan_end" type="date" value="${i.plan_end || ''}"></label>
            <label>Started<input name="started_on" type="date" value="${i.started_on || ''}"></label><label>${K.ended}<input name="ended_on" type="date" value="${i.ended_on || ''}"></label></div>
          <label>Checklist step<select name="step_id">${X.options(stepsOf(e.id).filter((x) => x.kind !== 'gate').map((x) => [x.id, `${x.code} ${x.title}`]), i.step_id)}</select></label>
          <label class="check"><input type="checkbox" name="client_visible"${i.client_visible ? ' checked' : ''}>Show in the client portal (title, status, date and key details; never drafts or the review log)</label></section>
        ${fields.length ? `<section class="card stack"><h2>${K.label} details</h2><div class="two">${fields.map((f) => `<label${f.type === 'long' ? ' class="wide"' : ''}>${X.esc(f.label)}${fieldInput(f, d[f.key])}</label>`).join('')}</div></section>` : ''}
        ${revs.length ? `<section class="card stack"><h2>Client review</h2>${revs.map((r) => `<div class="item" style="align-items:flex-start"><div><b>${X.esc(r.name || r.email)}</b> <span class="pill${r.status === 'Approved' ? ' ok' : r.status === 'Changes requested' ? ' bad' : ''}">${X.esc(r.status === 'Ready' ? 'Waiting for them' : r.status)}</span>
          <p class="small mute">Sent ${X.esc(X.when(r.created_at))}${r.decided_at ? `, decided ${X.esc(X.when(r.decided_at))}` : ''}${r.notified_at ? '' : r.status === 'Ready' ? ', email waiting to send' : ''}</p>${r.sent_note ? `<p class="small">${X.esc(r.sent_note)}</p>` : ''}${r.note ? `<p style="white-space:pre-wrap">${X.esc(r.note)}</p>` : ''}</div></div>`).join('')}</section>` : ''}
        <section class="card stack"><h2>Time logged</h2>${entries.map((t) => `<div class="item"><div><b>${hrs(t.hours)}</b> <span class="small mute">${dd(t.worked_on)}, ${X.esc(X.staffName(t.user_id))}</span>${t.note ? `<p class="small">${X.esc(t.note)}</p>` : ''}</div>${t.user_id === X.me().user_id ? `<button type="button" class="btn sm" data-tdel="${t.id}">Remove</button>` : ''}</div>`).join('') || '<p class="mute">None yet.</p>'}</section>
      </div>
      <div class="stack">
        ${(() => { const type = d.communication_type || d.material_type, lib = i.kind === 'communication' ? COMM_TYPES : i.kind === 'material' ? MATERIAL_TYPES : null; if (!lib) return '';
          const checks = standardsChecks(i.kind, type, formData(e.id)), done = d.checks || [];
          return `<section class="card stack"><div class="row"><h2>Standards check</h2><span class="small mute right">${checks.filter((c) => done.includes(c)).length} of ${checks.length} met</span></div>
            <p class="small mute">From the client's ${i.kind === 'communication' ? '<a href="#eform-' + e.id + '.K3">communication standards (K3)</a>' : '<a href="#eform-' + e.id + '.K4">training standards (K4)</a>'}${type ? ` and the ${X.esc(type)} template` : ''}. Tick each one before sending it for review.</p>
            <div class="stack" style="gap:6px">${checks.map((c) => `<label class="check"><input type="checkbox" name="chk" value="${X.esc(c)}"${done.includes(c) ? ' checked' : ''}>${X.esc(c)}</label>`).join('')}</div>
            ${type && lib[type] && !(d.draft || '').trim() ? `<button type="button" class="btn sm" data-istarter>Start the draft from the ${X.esc(type)} template</button>` : ''}</section>`; })()}
        <section class="card stack"><h2>${X.esc(K.draft)}</h2><textarea name="draft" rows="16" placeholder="Work on it here. Attach files below; every version is kept.">${X.esc(d.draft || '')}</textarea>
          ${i.kind === 'material' ? `<label>Design notes: audience needs, constraints, interactions<textarea name="notes" rows="5">${X.esc(d.notes || '')}</textarea></label>` : `<label>Internal notes<textarea name="notes" rows="4">${X.esc(d.notes || '')}</textarea></label>`}</section>
        <section class="card stack"><h2>Drafts and files</h2>${(i.files || []).slice().reverse().map((f, n) => `<div class="item"><div><b>${X.esc(f.name)}</b>${n === 0 ? ' <span class="pill">Latest</span>' : ''}<p class="small mute">${X.esc(X.when(f.at))}, ${X.esc(X.staffName(f.by))}</p></div><button type="button" class="btn sm" data-file="${X.esc(f.path)}">Open</button></div>`).join('') || '<p class="mute">No files yet.</p>'}
          <div class="row"><input type="file" data-ifile aria-label="Choose a file to attach"><button type="button" class="btn sm" data-iupload>Attach file</button></div></section>
        <section class="card stack"><h2>Review log</h2>${(d.reviews || []).map((r) => `<div class="item" style="align-items:flex-start"><div><b>${X.esc(r.reviewer)}</b> <span class="small mute">${dd(r.date)}${r.version ? `, ${X.esc(r.version)}` : ''}</span><p style="white-space:pre-wrap">${X.esc(r.comment)}</p>
            <p class="small">${r.resolution ? `<span class="pill${r.resolution === 'Open' ? ' bad' : ' ok'}">${X.esc(r.resolution)}</span>` : ''} ${X.esc(r.response || '')}</p></div></div>`).join('') || '<p class="mute">No review comments yet.</p>'}
          <button type="button" class="btn sm" data-ireview>Add a review comment</button></section>
      </div></form>`;
}

// ---------------------------------------------------------------- after render: wire forms
export function afterRender() {
  const ef = document.querySelector('[data-eform]');
  if (ef) {
    const code = ef.dataset.eform.split('.')[1];
    ef.addEventListener('input', () => { ui.dirty = true; const c = ef.querySelector('[data-calc]'); if (c) c.innerHTML = calcHtml(code, readForm(code, ef)); });
    ef.addEventListener('click', (ev) => {
      const add = ev.target.closest('[data-addrow]'), rm = ev.target.closest('[data-rmrow]');
      if (add) { const tpl = ef.querySelector(`template[data-blank="${add.dataset.addrow}"]`); ef.querySelector(`[data-table="${add.dataset.addrow}"] tbody`).append(tpl.content.cloneNode(true)); ui.dirty = true; }
      if (rm) { rm.closest('tr').remove(); ui.dirty = true; const c = ef.querySelector('[data-calc]'); if (c) c.innerHTML = calcHtml(code, readForm(code, ef)); }
    });
    ef.addEventListener('change', (ev) => {   // a name that matches one of the client's contacts fills in their email and phone
      const t = ev.target; if (!['name', 'stakeholder'].includes(t.name)) return;
      const tr = t.closest('tr'), e = eng(ef.dataset.eform.split('.')[0]), who = t.value.trim().toLowerCase(); if (!tr || !e || !who) return;
      const ids = new Set(S().links.filter((l) => l.company_id === e.company_id && !l.ended_on).map((l) => l.contact_id));
      const c = S().contacts.find((k) => ids.has(k.id) && [k.first_name, k.last_name].filter(Boolean).join(' ').toLowerCase() === who); if (!c) return;
      const em = tr.querySelector('[name=email]'), ph = tr.querySelector('[name=phone]');
      if (em && !em.value) em.value = c.company_email || c.email || c.personal_email || '';
      if (ph && !ph.value) ph.value = c.office_phone || c.company_mobile || c.personal_mobile || '';
    });
  }
  const it = document.querySelector('[data-eitem]');
  if (it) it.addEventListener('input', () => { ui.dirty = true; });
}

// ---------------------------------------------------------------- dialogs
function stepDialog(s) {
  const e = eng(s.engagement_id), others = stepsOf(e.id).filter((x) => x.id !== s.id && x.kind !== 'ongoing');
  const entries = S().time.filter((t) => t.step_id === s.id);
  X.dialog({ title: `${s.code} ${s.kind === 'gate' ? 'gate' : 'step'}`, wide: true, body: `
    <label>Step<input name="title" required value="${X.esc(s.title)}"${s.kind === 'gate' ? ' readonly' : ''}></label>
    <div class="two">${s.kind === 'gate' ? `<label>Status<input value="${X.esc(s.status)}" disabled></label>` : `<label>Status<select name="status">${X.options(STEP_STATUSES, s.status)}</select></label>`}
      <label>Status note (required for Not applicable)<input name="status_note" value="${X.esc(s.status_note || '')}"></label>
      <label>Owner<select name="owner">${staffOpts(s.owner)}</select></label><label>Client owner<input name="client_owner" value="${X.esc(s.client_owner || '')}"></label>
      <label>Priority (set to ${X.esc(s.priority_default)})<select name="priority">${X.options(PRIORITIES, s.priority)}</select></label><label>Level of effort (set to ${X.esc(s.effort_default)})<select name="effort">${X.options(EFFORTS, s.effort)}</select></label>
      <label>Estimated hours<input name="est_hours" type="number" min="0" step="0.25" value="${s.est_hours}"></label><label>Hours logged<input value="${s.actual_hours}" disabled></label>
      <label>Expected start<input name="plan_start" type="date" value="${s.plan_start || ''}"${s.kind === 'gate' ? ' disabled' : ''}></label><label>Expected end<input name="plan_end" type="date" value="${s.plan_end || ''}"></label>
      <label>Date started<input name="started_on" type="date" value="${s.started_on || ''}"></label><label>Date ended<input name="ended_on" type="date" value="${s.ended_on || ''}"></label></div>
    ${s.base_end ? `<p class="small mute">Original plan: ${dd(s.base_start)} to ${dd(s.base_end)}${s.slips ? `. End date moved ${s.slips} times.` : '.'}</p>` : ''}
    <fieldset class="phases"><legend>Must finish first (predecessors)</legend><div class="checks" style="max-height:180px;overflow:auto;width:100%">${others.map((o) => `<label class="check"><input type="checkbox" name="pred" value="${o.id}"${s.predecessors.includes(o.id) ? ' checked' : ''}>${X.esc(o.code)} ${X.esc(o.title.slice(0, 60))}</label>`).join('')}</div></fieldset>
    <label class="check"><input type="checkbox" name="client_visible"${s.client_visible ? ' checked' : ''}>Show in the client portal</label>
    <label class="check"><input type="checkbox" name="cascade" checked>If dates move, move later steps to follow their predecessors</label>
    <div class="row"><button type="button" class="btn sm" data-steplog>Log time on this step</button><span class="small mute">Hours logged adds up the time entries; it can't be typed over.</span></div>
    ${entries.length ? `<h3>Time logged</h3>${entries.map((t) => `<p class="small">${hrs(t.hours)}, ${dd(t.worked_on)}, ${X.esc(X.staffName(t.user_id))}${t.note ? `: ${X.esc(t.note)}` : ''}</p>`).join('')}` : ''}`,
  after(f, close) { f.querySelector('[data-steplog]').onclick = () => { close(); timeDialog(e, null, s.id); }; },
  async onSave(f) {
    const v = (n) => X.tidy(f.elements[n]?.value);
    const row = { title: v('title'), status_note: v('status_note'), owner: v('owner'), client_owner: v('client_owner'), priority: v('priority'), effort: v('effort'), est_hours: Number(f.elements.est_hours.value || 0),
      plan_end: v('plan_end'), started_on: v('started_on'), ended_on: v('ended_on'), client_visible: f.elements.client_visible.checked, predecessors: [...f.querySelectorAll('[name=pred]:checked')].map((x) => x.value) };
    if (s.kind !== 'gate') { row.status = v('status'); row.plan_start = v('plan_start'); } else row.plan_start = row.plan_end;
    if (row.effort !== s.effort && row.est_hours === Number(s.est_hours)) delete row.est_hours;   // the database moves the estimate with the effort
    await X.api.update('crm_eng_steps', s.id, row);
    if (f.elements.cascade.checked && (row.plan_end !== s.plan_end || row.plan_start !== s.plan_start)) { const n = await X.api.rpc('crm_eng_reschedule', { p_engagement: e.id }); if (n) X.toast(`${n} later ${n === 1 ? 'step' : 'steps'} moved to follow.`); }
    await X.reload();
  } });
}

// the step a new task most likely belongs to, by kind; otherwise the first open step in the current phase
function defaultStep(e, kind) {
  const st = stepsOf(e.id), by = (c) => st.find((x) => x.code === c)?.id;
  const pick = { communication: e.phase >= 4 ? 'I-06' : 'D-03', material: e.phase <= 3 ? 'V-01' : 'V-05', session: e.phase >= 4 ? 'I-07' : 'V-02', survey: e.phase >= 4 ? 'I-03' : 'A-09' }[kind];
  return (pick && by(pick)) || st.find((x) => x.phase === e.phase && x.kind === 'step' && !['Done', 'Not applicable'].includes(x.status))?.id || '';
}
function newItemDialog(e, stepId) {
  const st = stepsOf(e.id).filter((x) => x.kind !== 'gate');
  X.dialog({ title: 'New task', action: 'Create and open', body: `<label>Kind<select name="kind">${X.options(Object.entries(ITEM_KINDS).map(([k, v]) => [k, v.label]), stepId && /^(D-03|D-09|I-06)$/.test(step(stepId)?.code) ? 'communication' : stepId && /^V-0[1-7]$/.test(step(stepId)?.code) ? 'material' : 'task')}</select></label>
    <label data-typewrap>Type (starts the draft from its template)<select name="type"></select></label>
    <label>Title<input name="title" required maxlength="300" placeholder="Sponsor launch email, Front desk eLearning module, ADKAR baseline survey…"></label>
    <label>Checklist step<select name="step_id">${X.options(st.map((x) => [x.id, `${x.code} ${x.title}`]), stepId || defaultStep(e, 'task'))}</select></label>
    <div class="two"><label>Due or send date<input name="plan_end" type="date"></label><label>Owner<select name="owner">${staffOpts(X.me().user_id)}</select></label></div>`,
  after(f) {
    const set = () => { const k = f.elements.kind.value, list = k === 'communication' ? Object.keys(COMM_TYPES) : k === 'material' ? Object.keys(MATERIAL_TYPES) : [];
      f.querySelector('[data-typewrap]').hidden = !list.length; f.elements.type.innerHTML = X.options(list, list[0] || ''); };
    f.elements.kind.addEventListener('change', () => { set(); if (!stepId) f.elements.step_id.value = defaultStep(e, f.elements.kind.value); }); set();
  },
  async onSave(f) {
    const k = f.elements.kind.value, type = f.elements.type.value, lib = k === 'communication' ? COMM_TYPES : k === 'material' ? MATERIAL_TYPES : {};
    const details = lib[type] ? { [k === 'communication' ? 'communication_type' : 'material_type']: type, draft: lib[type].draft } : {};
    const r = await X.api.insert('crm_eng_items', { step_id: f.elements.step_id.value, kind: k, title: f.elements.title.value.trim(), status: ITEM_KINDS[k].statuses[0], plan_end: X.tidy(f.elements.plan_end.value), owner: X.tidy(f.elements.owner.value), engagement_id: e.id, details });
    await X.reload(); X.go(`item-${r.id}`);
  } });
}

function timeDialog(e, itemId, stepId) {
  const st = stepsOf(e.id).filter((x) => x.kind !== 'gate'), i = itemId && item(itemId);
  X.dialog({ title: 'Log time', action: 'Log time', body: `<label>Checklist step<select name="step_id"${i ? ' disabled' : ''}>${X.options(st.map((x) => [x.id, `${x.code} ${x.title}`]), i?.step_id || stepId || st.find((x) => x.status === 'In progress')?.id || '')}</select></label>
    ${i ? `<p class="small mute">For the task: ${X.esc(i.title)}</p>` : ''}<div class="two"><label>Date<input name="worked_on" type="date" required value="${today()}" max="${today()}"></label><label>Hours<input name="hours" type="number" min="0.25" max="24" step="0.25" required></label></div>
    <label>Note<input name="note" maxlength="300"></label>`,
  async onSave(f) { await X.api.insert('crm_eng_time', { step_id: i ? i.step_id : f.elements.step_id.value, item_id: i ? i.id : null, worked_on: f.elements.worked_on.value, hours: Number(f.elements.hours.value), note: X.tidy(f.elements.note.value) }); await X.reload(); X.toast('Time logged.'); } });
}

function printForm(eid, code, data, v) {
  X.printSheet(`<div class="sheet"><div class="lh"><div><b>Griffin Consulting</b><span>${X.esc(formLabel(code))}</span></div><div class="r"><span>${X.esc(eng(eid).number)}, ${X.esc(X.coName(eng(eid).company_id))}</span><span>${v ? `Approved version ${v.version}` : 'Working copy, not approved'}</span></div></div>${formSheet(code, data)}${v ? approvalBlock(v) : ''}</div>`);
}

function sizeDialog(e) {
  const x = m(e), open = stepsOf(e.id).filter((s) => s.kind === 'step' && !['Done', 'Not applicable'].includes(s.status));
  const lines = S().plines.filter((l) => l.proposal_id === e.proposal_id).map((l) => l.code || '');
  const has = (re) => lines.some((c) => re.test(c));
  const suggest = (s) => (!has(/^EL/) && /eLearning|SCORM/i.test(s.title)) || (!has(/^OCM|^STK/) && /ADKAR|change impact|saturation|resistance|sponsor coach/i.test(s.title)) || (!has(/^LMS|^CNV/) && /LMS/i.test(s.title)) || (!has(/^ILT|^FAC/) && /facilitator|train-the-trainer|classroom/i.test(s.title));
  X.dialog({ title: 'Size the plan to the approved hours', wide: true, action: 'Apply', body: `<p>Approved: <b>${Math.round(x.budget)} h</b>. The plan now projects <b>${Math.round(x.projected)} h</b>, using full-size estimates.</p>
    <p class="small mute">1. Tick the steps this client did not buy; they are marked Not applicable with your reason. Ticked ahead of time: steps that look outside the services on the proposal (${X.esc(lines.filter(Boolean).join(', ') || 'no lines')}). 2. The remaining estimates are scaled so the plan adds up to the approved hours. Finished steps count the hours actually logged. You can still change any estimate afterward.</p>
    <fieldset class="phases"><legend>Steps that do not apply</legend><div class="checks" style="max-height:260px;overflow:auto;width:100%">${open.map((s) => `<label class="check"><input type="checkbox" name="na" value="${s.id}"${suggest(s) ? ' checked' : ''}>${X.esc(s.code)} ${X.esc(s.title.slice(0, 80))} <span class="small mute">${hrs(s.est_hours)}</span></label>`).join('')}</div></fieldset>
    <label>Why they do not apply<input name="why" value="Not in the signed proposal's scope"></label>
    <label class="check"><input type="checkbox" name="scale" checked>Scale the remaining estimates to fit ${Math.round(x.budget)} h</label>`,
  async onSave(f) { const na = [...f.querySelectorAll('[name=na]:checked')].map((c) => c.value);
    const r = await X.api.rpc('crm_eng_size_plan', { p_engagement: e.id, p_na: na, p_reason: X.tidy(f.elements.why.value), p_scale: f.elements.scale.checked });
    await X.reload(); X.toast(`${r.not_applicable} step(s) marked Not applicable${f.elements.scale.checked ? `; estimates scaled by ${r.factor}` : ''}.`); } });
}
function approverDialog(s) {
  const e = eng(s.engagement_id), people = S().access.filter((a) => a.company_id === e.company_id && a.active && a.role !== 'reviewer');
  const k1 = (formsOf(e.id).K1?.data?.t?.roles || []).filter((r) => r.email).map((r) => `${r.name || ''} (${r.role || 'role'}): ${r.email}`);
  X.dialog({ title: `Gate approvers: ${s.title.split(':')[0]}`, action: 'Save', body: `<p class="small mute">Only the approver, or the backup, can approve or return this gate in the portal. Both need Approver-level portal access. ${k1.length ? 'From the governance charter (K1): ' + X.esc(k1.join('; ')) : 'Tip: list approvers and their emails in the K1 Roles table.'}</p>
    <label>Approver<select name="email" required>${X.options(people.map((a) => a.email), s.approver_email || '', 'Choose…')}</select></label>
    <label>Backup (optional)<select name="backup">${X.options(people.map((a) => a.email), s.backup_email || '', 'None')}</select></label>
    ${people.length ? '' : '<p class="late small">Give the client\'s approver portal access first (company page, Client portal).</p>'}`,
  async onSave(f) { await X.api.rpc('crm_gate_approvers', { p_step: s.id, p_email: f.elements.email.value, p_backup: X.tidy(f.elements.backup.value) }); await X.reload(); X.toast('Gate approvers saved.'); } });
}

// the analyst's home: their open work across engagements
export function analystHome() {
  const me = X.me().user_id, its = S().items.filter((i) => i.owner === me && !i.done).sort((a, b) => ((a.plan_end || '9') < (b.plan_end || '9') ? -1 : 1));
  const sts = S().steps.filter((s) => s.owner === me && !['Done', 'Not applicable'].includes(s.status) && s.kind !== 'ongoing');
  const waiting = (S().reviews || []).filter((r) => r.status === 'Ready' && its.some((i) => i.id === r.item_id));
  return `<div class="head"><h1>Welcome, ${X.esc(X.me().name.split(' ')[0])}</h1></div>
    <p class="mute" style="margin-bottom:14px">You see the tasks assigned to you and the engagements they belong to. Open a task to work on it, attach files, log your time, and send it for client review.</p>
    <div class="home"><div class="stack"><section class="card"><h2>My tasks</h2>${its.map((i) => `<div class="item"><div><a href="#item-${i.id}"><b>${X.esc(i.title)}</b></a> <span class="small mute">${X.esc(eng(i.engagement_id)?.number || '')}, ${ITEM_KINDS[i.kind].label.toLowerCase()}</span></div>${pill(i.status, itemLate(i, today()))}<span class="small${i.plan_end && i.plan_end < today() ? ' late' : ''}">${dd(i.plan_end)}</span></div>`).join('') || '<p class="empty">Nothing assigned to you right now.</p>'}</section>
      ${sts.length ? `<section class="card"><h2>Steps I own</h2>${sts.map((s) => `<div class="item"><div><a href="#engagement-${s.engagement_id}">${X.esc(s.code)} ${X.esc(s.title)}</a></div>${pill(s.status, stepLate(s, today()))}</div>`).join('')}</section>` : ''}</div>
      <section class="card"><h2>With client reviewers</h2>${waiting.map((r) => `<div class="item"><div><a href="#item-${r.item_id}">${X.esc(item(r.item_id)?.title || '')}</a> <span class="small mute">${X.esc(r.name || r.email)}</span></div></div>`).join('') || '<p class="empty">Nothing out for review.</p>'}</section></div>`;
}

export const formTitle = (c) => TEMPLATES[c]?.title || c;
export function printFormById(id) { const [eid, code] = id.split('.'); const f = formsOf(eid)[code]; printForm(eid, code, f?.data || {}); }

// ---------------------------------------------------------------- saving
async function saveForm() {
  const ef = document.querySelector('[data-eform]'); const [eid, code] = ef.dataset.eform.split('.'), data = readForm(code, ef), f = formsOf(eid)[code];
  if (/\d{9,}/.test(JSON.stringify(data))) throw new Error('Leave account and ID numbers out of forms (9 or more digits in a row).');
  if (f) await X.api.update('crm_eng_forms', f.id, { data });
  else await X.api.insert('crm_eng_forms', { engagement_id: eid, code, phase: TEMPLATES[code].phase, data, client_visible: !TEMPLATES[code].internal });
  ui.dirty = false; await X.reload(); X.toast('Saved.');
}
async function saveItem() {
  const fm = document.querySelector('[data-eitem]'), i = item(fm.dataset.eitem), el = fm.elements, v = (n) => X.tidy(el[n]?.value);
  if (!fm.reportValidity()) return;
  const details = { ...(i.details || {}) };
  ITEM_KINDS[i.kind].fields.map(parseF).forEach((f) => { const x = X.tidy(el['d_' + f.key]?.value); if (x == null) delete details[f.key]; else details[f.key] = x; });
  details.draft = el.draft.value; details.notes = el.notes.value; details.checks = [...fm.querySelectorAll('[name=chk]:checked')].map((x) => x.value);
  if (/\d{9,}/.test(JSON.stringify(details))) throw new Error('Leave account and ID numbers out of tasks (9 or more digits in a row).');
  const row = { title: v('title'), status: v('status'), owner: v('owner'), priority: v('priority'), effort: v('effort'), est_hours: Number(el.est_hours.value || 0), plan_start: v('plan_start'), plan_end: v('plan_end'),
    started_on: v('started_on'), ended_on: v('ended_on'), step_id: v('step_id'), client_visible: el.client_visible.checked, details };
  if (row.effort !== i.effort && row.est_hours === Number(i.est_hours)) delete row.est_hours;
  await X.api.update('crm_eng_items', i.id, row); ui.dirty = false; await X.reload(); X.toast('Saved.');
}

// ---------------------------------------------------------------- events (return true when handled)
export function onClick(b, d, page, id) {
  if (d.etab) { ui.tab[id] = d.etab; X.render(); return true; }
  if (d.eopen) { X.attempt(async () => { const e = await X.api.rpc('crm_engagement_from_proposal', { p_proposal: d.eopen }); await X.reload(); X.go(`engagement-${e}`); }, b); return true; }
  if (d.sedit) { stepDialog(step(d.sedit)); return true; }
  if (d.inew) { const [x, t] = d.inew.split(':'); const e = t === 'eng' ? eng(x) : eng(step(x).engagement_id); newItemDialog(e, t === 'eng' ? null : x); return true; }
  if (d.tlog) { timeDialog(eng(d.tlog), d.item); return true; }
  if (d.tdel) { X.confirmBox('Remove time', 'Remove this time entry?', 'Remove', async () => { await X.api.remove('crm_eng_time', 'id', d.tdel); await X.reload(); }); return true; }
  if ('gtasks' in d) { ui.showTasks = !ui.showTasks; X.render(); return true; }
  if (d.tkind) { ui.tasks.kind = d.tkind; X.render(); return true; }
  if (d.resched) { X.attempt(async () => { const n = await X.api.rpc('crm_eng_reschedule', { p_engagement: d.resched }); await X.reload(); X.toast(n ? `${n} ${n === 1 ? 'step' : 'steps'} moved.` : 'Nothing needed moving.'); }, b); return true; }
  if (d.esnap) { X.dialog({ title: 'Save a snapshot', action: 'Save snapshot', body: '<label>Label<input name="label" required maxlength="120" placeholder="Week 2 after go-live"></label><p class="small mute">Saves every form, step and task as they are now, for comparison later.</p>', async onSave(f) { await X.api.rpc('crm_snapshot_take', { p_engagement: d.esnap, p_label: f.elements.label.value }); await X.reload(); X.toast('Snapshot saved.'); } }); return true; }
  if (d.snew) {
    const e = eng(d.snew); X.dialog({ title: 'Add a step', action: 'Add step', body: `<label>Step<input name="title" required></label><div class="two"><label>Phase<select name="phase">${X.options(PHASE_NAMES.map((n, i) => [String(i), `${i}. ${n}`]), String(e.phase))}</select></label>
      <label>Priority<select name="priority">${X.options(PRIORITIES, 'Medium')}</select></label><label>Level of effort<select name="effort">${X.options(EFFORTS, 'S')}</select></label><label>Owner<select name="owner">${staffOpts(X.me().user_id)}</select></label>
      <label>Expected start<input type="date" name="plan_start"></label><label>Expected end<input type="date" name="plan_end"></label></div>`,
    async onSave(f) { const n = S().steps.filter((s) => s.engagement_id === e.id && /^X-/.test(s.code)).length + 1, ph = Number(f.elements.phase.value), gate = stepsOf(e.id).find((s) => s.kind === 'gate' && s.phase === ph - 1);
      await X.api.insert('crm_eng_steps', { engagement_id: e.id, code: `X-${String(n).padStart(2, '0')}`, phase: ph, kind: 'step', sort: 800 + n, title: f.elements.title.value.trim(), priority: f.elements.priority.value, effort: f.elements.effort.value,
        owner: X.tidy(f.elements.owner.value), plan_start: X.tidy(f.elements.plan_start.value), plan_end: X.tidy(f.elements.plan_end.value), predecessors: gate ? [gate.id] : [] });
      await X.reload(); } });
    return true;
  }
  if (d.gsubmit) {
    const s = step(d.gsubmit); X.dialog({ title: `Send ${s.title.split(':')[0]} for approval`, action: 'Send for approval', body: `<p>${X.esc(s.title)}</p><p class="small mute">The client's approvers see it in the portal and approve or request changes. The phase's forms are locked when it is approved.</p><label>Note to the client (optional)<textarea name="note" rows="3"></textarea></label>`,
      async onSave(f) { await X.api.rpc('crm_gate_submit', { p_step: s.id, p_note: X.tidy(f.elements.note.value) }); await X.reload(); X.toast('Sent for approval.'); } });
    return true;
  }
  if (d.grecord) {
    const s = step(d.grecord); X.dialog({ title: 'Record the client\'s decision', action: 'Record decision', body: `<p>Use this only when the client decided outside the portal, for example a signed PDF by email.</p>
      <div class="choice"><label><input type="radio" name="decision" value="approve" required checked>Approved</label><label><input type="radio" name="decision" value="changes">Changes requested</label></div>
      <div class="two"><label>Client's name<input name="name" required></label></div><label>How and when the client decided, and any changes asked for<textarea name="note" rows="3" required></textarea></label>`,
      async onSave(f) { await X.api.rpc('crm_gate_record', { p_step: s.id, p_decision: f.elements.decision.value, p_name: f.elements.name.value, p_note: f.elements.note.value }); await X.reload(); X.toast('Decision recorded.'); } });
    return true;
  }
  if (d.esize) { sizeDialog(eng(d.esize)); return true; }
  if (d.gappr) { approverDialog(step(d.gappr)); return true; }
  if (d.conew) { X.newChange(d.conew); return true; }
  if ('isend' in d) {
    if (ui.dirty) { X.toast('Save your changes first.', true); return true; }
    const i = item(id), e = eng(i.engagement_id), people = S().access.filter((a) => a.company_id === e.company_id && a.active);
    X.dialog({ title: 'Send for client review', action: 'Send', body: `<p class="small mute">The reviewer sees this ${i.kind === 'material' ? 'training material' : 'communication'} and its latest file in the client portal. They can approve it, ask for changes, or send it to the next reviewer. When they approve, it comes back to you to finalize.</p>
      <label>Reviewer<select name="email" required>${X.options(people.map((a) => [a.email, `${a.email}${a.role === 'reviewer' ? ' (reviewer)' : ' (approver)'}`]), '', 'Choose…')}</select></label>
      ${people.length ? '' : '<p class="late small">Nobody at this client has portal access yet. Add them on the company page first.</p>'}<label>Note to the reviewer (optional)<textarea name="note" rows="3"></textarea></label>`,
    async onSave(f) { await X.api.rpc('crm_item_send_review', { p_item: i.id, p_email: f.elements.email.value, p_note: X.tidy(f.elements.note.value) }); await X.reload(); X.toast('Sent for review. The email goes out from a partner\'s Gmail.'); } });
    return true;
  }
  if ('fsave' in d) { X.attempt(saveForm, b); return true; }
  if (d.fversion) { X.confirmBox('Open a new version', 'The approved version stays on record. Edits go into a new version, which is approved at the next gate review.', 'Open new version', async () => { await X.api.rpc('crm_form_new_version', { p_form: d.fversion }); await X.reload(); }); return true; }
  if (d.fhist) { X.attempt(async () => { const list = await X.api.formVersions(d.fhist); const [, code] = id.split('.'); const [eid2] = id.split('.'); X.dialog({ title: 'Approved versions', wide: true, body: list.map((v) => `<details class="card"><summary>Version ${v.version}, ${X.esc(v.gate || '')}, approved ${X.esc(X.when(v.approved_at))} by ${X.esc(v.approved_by_name || '')}</summary><p style="margin:8px 0"><button type="button" class="btn sm" data-vprint="${v.version}">Print or save PDF</button></p><div class="paper"><div class="sheet">${formSheet(code, v.data)}</div></div></details>`).join('') || '<p class="mute">No approved versions yet. A version is kept each time the form\'s gate is approved.</p>',
      after(f) { f.querySelectorAll('[data-vprint]').forEach((x) => { x.onclick = () => { const v = list.find((y) => String(y.version) === x.dataset.vprint); printForm(eid2, code, v.data, v); }; }); } }); }, b); return true; }
  if ('fprint' in d) { const [eid, code] = id.split('.'), ef = document.querySelector('[data-eform]'), data = ef ? readForm(code, ef) : formsOf(eid)[code]?.data; printForm(eid, code, data || {}); return true; }
  if ('isave' in d) { X.attempt(saveItem, b); return true; }
  if ('istarter' in d) { const i = item(id), dd2 = i.details || {}, type = dd2.communication_type || dd2.material_type, lib = i.kind === 'communication' ? COMM_TYPES : MATERIAL_TYPES; const ta = document.querySelector('[data-eitem] [name=draft]'); if (ta && lib[type]) { ta.value = lib[type].draft; ui.dirty = true; b.remove(); X.toast('Template added. Save to keep it.'); } return true; }
  if ('idel' in d) { X.confirmBox('Delete task', 'Delete this task and its files list? Tasks with logged time are kept.', 'Delete', async () => { const e = item(id).engagement_id; await X.api.remove('crm_eng_items', 'id', id); ui.dirty = false; await X.reload(); X.go(`engagement-${e}`); }); return true; }
  if ('iupload' in d) {
    const inp = document.querySelector('[data-ifile]'), file = inp?.files[0]; if (!file) { X.toast('Choose a file first.', true); return true; }
    if (file.size > 25 * 1024 * 1024) { X.toast('Files up to 25 MB.', true); return true; }
    if (ui.dirty) { X.toast('Save your changes first.', true); return true; }
    X.attempt(async () => { const path = await X.api.upload(file), i = item(id); await X.api.update('crm_eng_items', id, { files: [...(i.files || []), { path, name: file.name, at: new Date().toISOString(), by: X.me().user_id }] }); await X.reload(); X.toast('File attached.'); }, b);
    return true;
  }
  if ('ireview' in d) {
    if (ui.dirty) { X.toast('Save your changes first.', true); return true; }
    const i = item(id); X.dialog({ title: 'Add a review comment', action: 'Add', body: `<div class="two"><label>Reviewer<input name="reviewer" required></label><label>Date<input name="date" type="date" required value="${today()}"></label>
      <label>Version or file reviewed<input name="version" value="${X.esc((i.files || []).at(-1)?.name || '')}"></label><label>Resolution<select name="resolution">${X.options(['Open', 'Accepted', 'Declined with reason', 'Done'], 'Open')}</select></label></div>
      <label>Comment<textarea name="comment" rows="4" required></textarea></label><label>Response or change made<textarea name="response" rows="2"></textarea></label>`,
    async onSave(f) { const r = Object.fromEntries(['reviewer', 'date', 'version', 'resolution', 'comment', 'response'].map((k) => [k, f.elements[k].value.trim()]));
      if (/\d{9,}/.test(JSON.stringify(r))) throw new Error('Leave account and ID numbers out of comments.');
      await X.api.update('crm_eng_items', id, { details: { ...(i.details || {}), reviews: [...(i.details?.reviews || []), r] } }); await X.reload(); } });
    return true;
  }
  return false;
}
export function onChange(t) {
  if (t.dataset.sstat) { const s = step(t.dataset.sstat);
    if (t.value === 'Not applicable') { X.dialog({ title: 'Not applicable', action: 'Save', body: '<label>Why this step does not apply<input name="why" required></label>', async onSave(f) { await X.api.update('crm_eng_steps', s.id, { status: 'Not applicable', status_note: f.elements.why.value.trim() }); await X.reload(); } }); X.render(); return true; }
    X.attempt(async () => { await X.api.update('crm_eng_steps', s.id, { status: t.value }); await X.reload(); X.toast(`${s.code} set to ${t.value}.`); }); return true; }
  if (t.dataset.estatus) { X.attempt(async () => { await X.api.update('crm_engagements', t.dataset.estatus, { status: t.value }); await X.reload(); }); return true; }
  if (t.dataset.elead !== undefined) { X.attempt(async () => { await X.api.update('crm_engagements', t.dataset.elead, { lead: X.tidy(t.value) }); await X.reload(); }); return true; }
  if (t.dataset.ebudget) { X.attempt(async () => { await X.api.update('crm_engagements', t.dataset.ebudget, { budget_hours: Number(t.value || 0) }); await X.reload(); }); return true; }
  const cf = t.closest('[data-cfilter]'); if (cf) { ui.filter[t.name] = t.value; X.render(); return true; }
  const tf = t.closest('[data-tfilter]'); if (tf) { ui.tasks[t.name] = t.value; X.render(); return true; }
  return false;
}
