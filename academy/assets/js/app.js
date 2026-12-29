// Griffin Academy: shared client, auth guard and UI helpers
import { createClient } from '../vendor/supabase.js';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './config.js?v=20261229a';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

// If the session ends while a page is open (signed out in another tab, or the session
// could not be refreshed), go back to sign-in instead of failing on the next request.
supabase.auth.onAuthStateChange((event, session) => {
  if (event === 'SIGNED_OUT' && !/\/(index|reset|catalog|legal)\.html$|\/academy\/?$/.test(window.location.pathname)) {
    window.location.href = './index.html?e=expired';
  }
});

// A current access token for calls outside the database client; refreshes once if needed.
export async function accessToken() {
  let { data: { session } } = await supabase.auth.getSession();
  if (!session) ({ data: { session } } = await supabase.auth.refreshSession());
  if (!session) {
    window.location.href = './index.html?e=expired';
    throw new Error('Your session has ended. Please sign in again.');
  }
  return session.access_token;
}
export const TERMS_VERSION = '2026-12-10';
export const configured = !SUPABASE_URL.includes('YOUR-PROJECT-REF');

// Escape anything that came from the database before it goes into HTML.
export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
// Only allow http(s) and same-site links into src/href attributes.
export function safeUrl(u) {
  const s = String(u ?? '').trim();
  if (!s) return '';
  try {
    const url = new URL(s, window.location.href);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
  } catch { return ''; }
}

export function toast(message, kind = 'info') {
  let box = document.getElementById('ga-toast');
  if (!box) {
    box = document.createElement('div');
    box.id = 'ga-toast'; box.className = 'ga-toast'; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite');
    document.body.appendChild(box);
  }
  const color = kind === 'error' ? 'border-red-800 text-red-200' : kind === 'success' ? 'border-emerald-800 text-emerald-200' : 'border-[#4A4130] text-[#F3E5AB]';
  const el = document.createElement('div');
  el.className = `ga-card ${color} px-4 py-3 text-sm mt-2 shadow-2xl`;
  el.textContent = message;
  box.appendChild(el);
  setTimeout(() => el.remove(), kind === 'error' ? 7000 : 4000);
}

export async function signOut() {
  await supabase.auth.signOut();
  sessionStorage.removeItem('ga_active_tenant');
  window.location.href = './index.html';
}

// Returns the signed-in user's profile, or sends them to sign in.
export async function checkAuth(requiredRole = 'student') {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) { window.location.href = './index.html'; return null; }

  const { data: profile, error } = await supabase
    .from('profiles').select('*, tenants!profiles_tenant_id_fkey(*)').eq('id', session.user.id).single();

  if (error || !profile) {
    await supabase.auth.signOut();
    window.location.href = './index.html?e=noprofile';
    return null;
  }
  if (profile.status !== 'active') {
    await supabase.auth.signOut();
    window.location.href = './index.html?e=inactive';
    return null;
  }
  const isAdmin = profile.role === 'admin' || profile.role === 'super_admin';
  if (requiredRole === 'admin' && !isAdmin) { window.location.href = './student.html'; return null; }
  if (profile.terms_version !== TERMS_VERSION) await requireTerms(profile);
  showWorkspaceLink(profile.id);
  return profile;
}

// Griffin Consulting employees get a link to the Workspace (CRM) beside Sign out. For everyone else the
// database returns nothing here, and it refuses them in the Workspace itself.
async function showWorkspaceLink(userId) {
  const { data } = await supabase.from('crm_staff').select('user_id').eq('user_id', userId).eq('active', true);
  const out = document.getElementById('signout');
  if (!data?.length || !out || document.getElementById('workspace-link')) return;
  const a = document.createElement('a');
  a.id = 'workspace-link'; a.href = '../workspace/'; a.className = 'ga-btn ga-btn-gold'; a.textContent = 'Workspace';
  out.before(a);
}

// Clickwrap: everyone accepts the current Terms before using the platform.
function requireTerms(profile) {
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4';
    wrap.innerHTML = `<div class="ga-card max-w-lg w-full p-6 space-y-4" role="dialog" aria-modal="true" aria-labelledby="terms-h">
      <h2 id="terms-h" class="text-xl font-bold ga-gold-text">Before you continue</h2>
      <p class="text-sm text-[#E8E1CB] leading-relaxed">Please review and accept Griffin Academy's policies${profile.terms_version ? ', which have been updated' : ''}.</p>
      <ul class="text-sm list-disc pl-5 space-y-1 text-[#E6C97A]">
        <li><a class="underline" href="./legal.html#terms" target="_blank" rel="noopener">Terms of Service</a></li>
        <li><a class="underline" href="./legal.html#privacy" target="_blank" rel="noopener">Privacy Policy</a> and <a class="underline" href="./legal.html#cookies" target="_blank" rel="noopener">Cookie Notice</a></li>
        <li><a class="underline" href="./legal.html#disclaimers" target="_blank" rel="noopener">Disclaimers</a>, <a class="underline" href="./legal.html#copyright" target="_blank" rel="noopener">Copyright Notice</a> and <a class="underline" href="./legal.html#ai" target="_blank" rel="noopener">AI Content Disclosure</a></li>
      </ul>
      <label class="flex gap-3 items-start text-sm text-[#E8E1CB]"><input id="terms-ok" type="checkbox" class="mt-1 w-4 h-4 accent-[#D4AF37]">
        <span>I am at least 18 years old and I agree to the Terms of Service and acknowledge the policies above.</span></label>
      <div class="flex gap-2 justify-end"><button type="button" id="terms-no" class="ga-btn ga-btn-ghost">Sign out</button>
        <button type="button" id="terms-yes" class="ga-btn ga-btn-gold" disabled>I agree</button></div></div>`;
    document.body.appendChild(wrap);
    const ok = wrap.querySelector('#terms-ok'), yes = wrap.querySelector('#terms-yes');
    ok.focus();
    ok.addEventListener('change', () => { yes.disabled = !ok.checked; });
    wrap.querySelector('#terms-no').onclick = signOut;
    yes.onclick = async () => {
      const payload = { terms_version: TERMS_VERSION, terms_accepted_at: new Date().toISOString() };
      const { error } = await supabase.from('profiles').update(payload).eq('id', profile.id);
      if (error) return toast('Could not save your acceptance: ' + error.message, 'error');
      Object.assign(profile, payload);
      wrap.remove();
      resolve();
    };
  });
}

// Small markup language for text lessons: blank-line paragraphs, "## " headings,
// "- " bullets, "> " quotes and **bold**. Everything is escaped first.
export function renderLessonBody(src) {
  const blocks = String(src ?? '').replace(/\r/g, '').split(/\n{2,}/);
  const inline = (t) => esc(t)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, label, href) => {
      const url = safeUrl(href.replace(/&amp;/g, '&'));
      return url ? `<a class="underline" href="${esc(url)}" target="_blank" rel="noopener">${label}</a>` : label;
    });
  return blocks.map((b) => {
    const lines = b.split('\n').filter((l) => l.trim() !== '');
    if (!lines.length) return '';
    if (lines[0].startsWith('## ')) {
      const rest = lines.slice(1).join('\n');
      return `<h3>${inline(lines[0].slice(3))}</h3>` + (rest ? renderLessonBody(rest) : '');
    }
    if (lines.every((l) => l.startsWith('- '))) return `<ul>${lines.map((l) => `<li>${inline(l.slice(2))}</li>`).join('')}</ul>`;
    if (lines.every((l) => l.startsWith('> '))) return `<blockquote>${lines.map((l) => inline(l.slice(2))).join('<br>')}</blockquote>`;
    return `<p>${lines.map(inline).join('<br>')}</p>`;
  }).join('');
}

