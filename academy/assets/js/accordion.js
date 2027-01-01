// Collapsible sections (native <details>) with remembered open/closed state.
import { esc } from './app.js?v=20261229a';

const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } };

/** One collapsible section. `id` must be stable (e.g. the category name). */
export function section(id, title, meta, inner, level = 2) {
  return `<details class="ga-acc" data-acc="${esc(id)}">
    <summary><span class="ga-acc-chev" aria-hidden="true"></span><h${level} class="ga-acc-title">${esc(title)}</h${level}>
      <span class="ga-acc-meta">${esc(meta)}</span></summary>
    <div class="ga-acc-body">${inner}</div></details>`;
}

/** "Expand all / Collapse all" buttons. */
export const tools = () => `<div class="ga-acc-tools"><button type="button" data-acc-all="open">Expand all</button><button type="button" data-acc-all="close">Collapse all</button></div>`;

/**
 * Restore each section's state from storage (or `defaultOpen(id)` the first time),
 * remember changes, and wire the Expand/Collapse all buttons inside `root`.
 */
export function wire(root, storeKey, defaultOpen = () => false) {
  const saved = read(storeKey) || {};
  const all = [...root.querySelectorAll('details.ga-acc')];
  all.forEach((d) => {
    const id = d.dataset.acc;
    d.open = id in saved ? !!saved[id] : !!defaultOpen(id);
    d.addEventListener('toggle', () => { const s = read(storeKey) || {}; s[id] = d.open; write(storeKey, s); });
  });
  root.querySelectorAll('[data-acc-all]').forEach((b) => b.addEventListener('click', () => {
    const open = b.dataset.accAll === 'open';
    all.forEach((d) => { d.open = open; });
  }));
}
