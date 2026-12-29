// Company Console: who can open the Griffin Consulting employee Workspace (CRM)
import { supabase, esc, toast } from './app.js?v=20261229a';

export async function renderWorkspace(panel) {
  const [{ data: staff, error }, { data: me }] = await Promise.all([
    supabase.from('crm_staff').select('user_id, name, email, active, created_at').order('name'),
    supabase.auth.getUser(),
  ]);
  if (error) { panel.innerHTML = `<div class="ga-card p-6 text-sm">Could not load Workspace access: ${esc(error.message)}</div>`; return; }
  const on = staff.filter((s) => s.active), off = staff.filter((s) => !s.active);
  const row = (s) => `<tr><td><strong>${esc(s.name)}</strong><br><span class="text-[#B9AE90]">${esc(s.email)}</span></td>
    <td><span class="ga-pill ${s.active ? 'ga-pill-green' : 'ga-pill-amber'}">${s.active ? 'Has access' : 'Removed'}</span></td>
    <td>${s.user_id === me.user?.id ? '<span class="text-xs text-[#B9AE90]">You</span>'
      : s.active ? `<button type="button" class="ga-btn ga-btn-danger" data-remove="${esc(s.user_id)}" aria-label="Remove access for ${esc(s.name)}">Remove access</button>`
        : `<button type="button" class="ga-btn ga-btn-ghost" data-restore="${esc(s.email)}" aria-label="Restore access for ${esc(s.name)}">Restore access</button>`}</td></tr>`;
  panel.innerHTML = `<div class="grid grid-cols-1 lg:grid-cols-[380px_minmax(0,1fr)] gap-6">
    <form id="ws-form" class="ga-card p-6 space-y-4 h-fit">
      <h2 class="text-lg font-bold text-[#F3E5AB]">Give Workspace access</h2>
      <div><label class="ga-label" for="ws-email">Email of their Academy account</label><input id="ws-email" type="email" class="ga-input" required></div>
      <p class="text-xs text-[#B9AE90]">For Griffin Consulting employees only: they can see every lead, customer and message in the CRM. New employees need an Academy account first (Learners tab). They sign in to the Workspace with that email and password.</p>
      <button class="ga-btn ga-btn-gold">Give access</button>
    </form>
    <div class="ga-card p-6 space-y-4 overflow-x-auto"><div class="flex justify-between items-center gap-3"><h2 class="text-lg font-bold text-[#F3E5AB]">Employees</h2><a class="ga-btn ga-btn-ghost" href="../workspace/">Open Workspace</a></div>
      <table class="ga-table"><thead><tr><th scope="col">Employee</th><th scope="col">Access</th><th scope="col"><span class="sr-only">Action</span></th></tr></thead><tbody>${[...on, ...off].map(row).join('')}</tbody></table></div></div>`;

  const change = async (btn, fn, args, message) => {
    btn.disabled = true;
    const { error: failed } = await supabase.rpc(fn, args);
    btn.disabled = false;
    if (failed) return toast(failed.message, 'error');
    toast(message, 'success');
    renderWorkspace(panel);
  };
  panel.querySelector('#ws-form').addEventListener('submit', (e) => {
    e.preventDefault();
    change(e.submitter, 'crm_add_staff', { p_email: panel.querySelector('#ws-email').value.trim() }, 'Workspace access given.');
  });
  panel.querySelectorAll('[data-restore]').forEach((b) => { b.onclick = () => change(b, 'crm_add_staff', { p_email: b.dataset.restore }, 'Workspace access restored.'); });
  panel.querySelectorAll('[data-remove]').forEach((b) => {
    b.onclick = () => {
      if (b.dataset.sure) return change(b, 'crm_remove_staff', { p_user: b.dataset.remove }, 'Workspace access removed.');
      b.dataset.sure = '1'; b.textContent = 'Click again to remove';
    };
  });
}
