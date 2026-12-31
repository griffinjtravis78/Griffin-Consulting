// Charts for the Workspace and the client portal, drawn as SVG from live data (no library).
// Colors come from the page's CSS variables, so both themes work.

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const D = (s) => Date.parse(s + 'T00:00:00Z') / 864e5;
const iso = (n) => new Date(n * 864e5).toISOString().slice(0, 10);
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const short = (s) => `${MON[Number(s.slice(5, 7)) - 1]} ${Number(s.slice(8))}`;
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

export const STATUS_COLOR = {
  'Not started': 'var(--mute)', 'In progress': 'var(--gold)', 'Waiting on client': '#5B9BD5', Blocked: 'var(--bad)', Done: 'var(--ok)', 'Not applicable': 'var(--line)', Late: 'var(--bad)',
};
export const RAG_COLOR = { Green: 'var(--ok)', Amber: 'var(--gold)', Red: 'var(--bad)' };

// ---------------------------------------------------------------- Gantt
// rows: { label, sub, start, end, base_end, kind: 'phase'|'step'|'gate'|'item', status, late, href, title }
export function gantt(rows, { today, label = 'Schedule' } = {}) {
  const dated = rows.filter((r) => r.start && r.end);
  if (!dated.length) return '<p class="empty">No dates planned yet.</p>';
  const lo = Math.min(...dated.map((r) => D(r.start)), today ? D(today) : Infinity) - 2;
  const hi = Math.max(...dated.map((r) => D(r.end)), ...dated.filter((r) => r.base_end).map((r) => D(r.base_end)), today ? D(today) : -Infinity) + 3;
  const W = 1100, L = 330, R = 16, RH = 24, top = 34, H = top + rows.length * RH + 10;
  const X = (s) => L + (D(s) - lo) / (hi - lo) * (W - L - R);
  // ticks: weeks for short plans, months for long ones
  const ticks = []; const span = hi - lo;
  for (let d = Math.ceil(lo); d <= hi; d++) { const s = iso(d); if (span <= 70 ? new Date(d * 864e5).getUTCDay() === 1 : s.endsWith('-01')) ticks.push(s); }
  const t = today ? X(today) : null;
  const body = rows.map((r, i) => {
    const y = top + i * RH, mid = y + RH / 2, col = r.late ? STATUS_COLOR.Late : STATUS_COLOR[r.status] || 'var(--gold)';
    const name = `<text x="${r.kind === 'phase' ? 8 : r.kind === 'item' ? 30 : 18}" y="${mid + 4}" font-size="${r.kind === 'phase' ? 13 : 12}" font-weight="${r.kind === 'phase' ? 700 : r.kind === 'gate' ? 600 : 400}" fill="${r.kind === 'item' ? 'var(--mute)' : 'var(--ink)'}">${esc(cut(r.label, r.kind === 'phase' ? 40 : 44))}</text>`;
    let bar = '';
    if (r.start && r.end) {
      const x1 = X(r.start), x2 = X(r.end) + (W - L - R) / (hi - lo);
      if (r.kind === 'phase') bar = `<rect x="${x1}" y="${y + 4}" width="${Math.max(x2 - x1, 2)}" height="${RH - 8}" rx="4" fill="var(--tint)" stroke="var(--gold)" stroke-width="1"/>`;
      else if (r.kind === 'gate') bar = `<path d="M${x1} ${mid - 8}l8 8l-8 8l-8-8z" fill="${r.status === 'Done' ? 'var(--ok)' : r.status === 'Waiting on client' ? '#5B9BD5' : r.late ? 'var(--bad)' : 'var(--gold)'}"/>`;
      else {
        const h = r.kind === 'item' ? 8 : 12;
        bar = (r.base_end && r.base_end !== r.end ? `<rect x="${x1}" y="${mid + h / 2 + 1}" width="${Math.max(X(r.base_end) + (W - L - R) / (hi - lo) - x1, 2)}" height="3" fill="var(--mute)" opacity=".6"><title>Original plan ended ${short(r.base_end)}</title></rect>` : '')
          + `<rect x="${x1}" y="${mid - h / 2}" width="${Math.max(x2 - x1, 3)}" height="${h}" rx="${h / 2}" fill="${col}" opacity="${r.status === 'Not applicable' ? .4 : .9}"/>`;
      }
    }
    const tip = `<title>${esc(r.title || r.label)}${r.start ? `\n${short(r.start)} to ${short(r.end)}` : ''}${r.status ? `\n${r.status}${r.late ? ', late' : ''}` : ''}</title>`;
    const row = `<g>${i % 2 && r.kind !== 'phase' ? `<rect x="0" y="${y}" width="${W}" height="${RH}" fill="var(--tint)" opacity=".25"/>` : ''}${name}${bar}${tip}</g>`;
    return r.href ? `<a href="${esc(r.href)}">${row}</a>` : row;
  }).join('');
  return `<div class="gantt"><svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${esc(label)}" style="min-width:760px;font-family:inherit">
    ${ticks.map((s) => `<line x1="${X(s)}" x2="${X(s)}" y1="${top - 6}" y2="${H}" stroke="var(--line)"/><text x="${X(s) + 3}" y="${top - 12}" font-size="11.5" fill="var(--mute)">${short(s)}</text>`).join('')}
    ${body}
    ${t ? `<line x1="${t}" x2="${t}" y1="${top - 6}" y2="${H}" stroke="var(--bad)" stroke-dasharray="4 4"/><text x="${t + 3}" y="${top - 22}" font-size="11.5" font-weight="700" fill="var(--bad)">Today</text>` : ''}
  </svg></div>`;
}
export const ganttKey = () => `<div class="row small mute" style="gap:14px">${['Not started', 'In progress', 'Waiting on client', 'Blocked', 'Done', 'Late'].map((s) => `<span class="row" style="gap:5px"><span style="width:12px;height:12px;border-radius:6px;background:${STATUS_COLOR[s]}"></span>${s}</span>`).join('')}<span class="row" style="gap:5px"><span style="width:16px;height:3px;background:var(--mute)"></span>Original plan</span><span class="row" style="gap:5px"><span style="width:10px;height:10px;background:var(--gold);transform:rotate(45deg)"></span>Gate</span></div>`;

// ---------------------------------------------------------------- horizontal bars: [{ label, value, max?, color?, note?, target? }]
export function hbars(list, { unit = '', max, label = 'Chart' } = {}) {
  if (!list.length) return '<p class="empty">Nothing to show yet.</p>';
  const W = 640, L = 170, R = 150, RH = 30, H = list.length * RH + 6, top = Math.max(max ?? 0, ...list.map((x) => Math.max(x.value || 0, x.target || 0)), 1);
  const X = (v) => L + (v / top) * (W - L - R);
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${esc(label)}">${list.map((x, i) => {
    const y = i * RH + 4;
    return `<g><title>${esc(x.label)}: ${esc(x.note || x.value + unit)}</title><text x="${L - 8}" y="${y + 17}" text-anchor="end" font-size="12.5" fill="var(--ink)">${esc(cut(x.label, 26))}</text>
      <rect x="${L}" y="${y + 6}" width="${W - L - R}" height="14" rx="7" fill="var(--tint)"/>
      <rect x="${L}" y="${y + 6}" width="${Math.max(X(x.value || 0) - L, x.value ? 3 : 0)}" height="14" rx="7" fill="${x.color || 'var(--gold)'}"/>
      ${x.target ? `<line x1="${X(x.target)}" x2="${X(x.target)}" y1="${y + 2}" y2="${y + 24}" stroke="var(--ink)" stroke-width="2"><title>Budget ${x.target}${unit}</title></line>` : ''}
      <text x="${W - R + 8}" y="${y + 17}" font-size="12.5" font-weight="600" fill="var(--ink)">${esc(cut(String(x.note ?? Math.round(x.value) + unit), 24))}</text></g>`;
  }).join('')}</svg>`;
}

// ---------------------------------------------------------------- stacked bar of parts: [{ label, value, color }]
export function stack(parts, { label = 'Breakdown' } = {}) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  if (!total) return '<p class="empty">Nothing to show yet.</p>';
  let x = 0;
  return `<svg viewBox="0 0 640 34" width="100%" role="img" aria-label="${esc(label)}">${parts.filter((p) => p.value).map((p) => { const w = p.value / total * 640, s = `<rect x="${x}" y="4" width="${w}" height="26" fill="${p.color}"><title>${esc(p.label)}: ${p.value}</title></rect>`; x += w; return s; }).join('')}</svg>
    <div class="row small" style="gap:14px;margin-top:6px">${parts.filter((p) => p.value).map((p) => `<span class="row" style="gap:5px"><span style="width:12px;height:12px;border-radius:3px;background:${p.color}"></span>${esc(p.label)} <b>${p.value}</b></span>`).join('')}</div>`;
}

// ---------------------------------------------------------------- line chart over dates: series [{ label, color, dash, points: [[date, value]] }]
export function lines(series, { today, unit = '', label = 'Trend', target } = {}) {
  const pts = series.flatMap((s) => s.points);
  if (pts.length < 2) return '<p class="empty">Not enough data yet.</p>';
  const W = 640, H = 230, L = 46, B = 26, T = 12, R = 12;
  const lo = Math.min(...pts.map((p) => D(p[0]))), hi = Math.max(...pts.map((p) => D(p[0])), lo + 1);
  const top = Math.max(...pts.map((p) => p[1]), target || 0, 1) * 1.08;
  const X = (s) => L + (D(s) - lo) / (hi - lo) * (W - L - R), Y = (v) => T + (1 - v / top) * (H - T - B);
  const steps = 4, gy = Array.from({ length: steps + 1 }, (_, i) => top / steps * i);
  const months = []; for (let d = Math.ceil(lo); d <= hi; d++) { const s = iso(d); if (s.endsWith('-01') || (hi - lo < 45 && new Date(d * 864e5).getUTCDay() === 1)) months.push(s); }
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${esc(label)}">
    ${gy.map((v) => `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end" font-size="11" fill="var(--mute)">${Math.round(v)}</text>`).join('')}
    ${months.map((s) => `<text x="${X(s)}" y="${H - 8}" text-anchor="middle" font-size="11" fill="var(--mute)">${short(s)}</text>`).join('')}
    ${target ? `<line x1="${L}" x2="${W - R}" y1="${Y(target)}" y2="${Y(target)}" stroke="var(--ink)" stroke-dasharray="2 3"/><text x="${W - R}" y="${Y(target) - 4}" text-anchor="end" font-size="11" fill="var(--ink)">Budget ${Math.round(target)}${unit}</text>` : ''}
    ${today && D(today) >= lo && D(today) <= hi ? `<line x1="${X(today)}" x2="${X(today)}" y1="${T}" y2="${H - B}" stroke="var(--bad)" stroke-dasharray="4 4"/>` : ''}
    ${series.map((s) => s.points.length ? `<polyline fill="none" stroke="${s.color}" stroke-width="2.5" ${s.dash ? 'stroke-dasharray="6 5"' : ''} points="${s.points.map((p) => `${X(p[0])},${Y(p[1])}`).join(' ')}"><title>${esc(s.label)}</title></polyline>` : '').join('')}
  </svg><div class="row small" style="gap:14px">${series.map((s) => `<span class="row" style="gap:5px"><span style="width:18px;height:3px;background:${s.color}"></span>${esc(s.label)}</span>`).join('')}</div>`;
}

// ---------------------------------------------------------------- donut: [{ label, value, color }]
export function donut(parts, { center = '', sub = '', label = 'Breakdown' } = {}) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  const r = 52, C = 2 * Math.PI * r; let off = 0;
  return `<div class="row" style="gap:18px;align-items:center"><svg viewBox="0 0 140 140" width="140" height="140" role="img" aria-label="${esc(label)}">
    <circle cx="70" cy="70" r="${r}" fill="none" stroke="var(--tint)" stroke-width="18"/>
    ${total ? parts.filter((p) => p.value).map((p) => { const len = p.value / total * C, s = `<circle cx="70" cy="70" r="${r}" fill="none" stroke="${p.color}" stroke-width="18" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}" transform="rotate(-90 70 70)"><title>${esc(p.label)}: ${p.value}</title></circle>`; off += len; return s; }).join('') : ''}
    <text x="70" y="70" text-anchor="middle" font-size="24" font-weight="700" fill="var(--ink)">${esc(center)}</text><text x="70" y="90" text-anchor="middle" font-size="11.5" fill="var(--mute)">${esc(sub)}</text></svg>
    <div class="stack small" style="gap:4px">${parts.map((p) => `<span class="row" style="gap:6px"><span style="width:12px;height:12px;border-radius:3px;background:${p.color}"></span>${esc(p.label)} <b>${p.value}</b></span>`).join('')}</div></div>`;
}

// ---------------------------------------------------------------- red/amber/green chip
export const rag = (v, text) => `<span class="rag" style="--c:${RAG_COLOR[v] || 'var(--mute)'}">${esc(text || v)}</span>`;
