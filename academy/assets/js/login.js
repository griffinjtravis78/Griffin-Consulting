import { supabase, configured, toast } from './app.js?v=20261219a';

const err = document.getElementById('login-error');
const showErr = (m) => { err.textContent = m; err.classList.remove('hidden'); };
if (!configured) document.getElementById('config-warning').classList.remove('hidden');

const reason = new URLSearchParams(location.search).get('e');
if (reason === 'inactive') showErr('Your account is not active. Please contact your training administrator.');
if (reason === 'noprofile') showErr('Your account is not set up yet. Please contact your training administrator.');
if (reason === 'expired') showErr('Your session ended (you may have signed out in another tab). Please sign in again.');

async function routeSignedIn(userId) {
  const { data: p } = await supabase.from('profiles').select('role').eq('id', userId).maybeSingle();
  location.href = !p ? './student.html' : p.role === 'super_admin' ? './console.html' : p.role === 'admin' ? './admin.html' : './student.html';
}

supabase.auth.getSession().then(({ data }) => { if (data.session) routeSignedIn(data.session.user.id); });

document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  err.classList.add('hidden');
  const email = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;
  if (!email || !password) return showErr('Enter your email and password.');
  const btn = e.submitter; btn.disabled = true;
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  btn.disabled = false;
  if (error) return showErr('Sign-in failed: ' + error.message);
  routeSignedIn(data.user.id);
});

const loginForm = document.getElementById('login-form');
const forgotForm = document.getElementById('forgot-form');
document.getElementById('forgot-btn').onclick = () => { loginForm.classList.add('hidden'); forgotForm.classList.remove('hidden'); document.getElementById('forgot-email').focus(); };
document.getElementById('back-btn').onclick = () => { forgotForm.classList.add('hidden'); loginForm.classList.remove('hidden'); };
forgotForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = document.getElementById('forgot-email').value.trim();
  const redirectTo = new URL('./reset.html', location.href).href;
  await supabase.auth.resetPasswordForEmail(email, { redirectTo });
  toast('If that email has an account, a reset link is on its way.', 'success');
  forgotForm.classList.add('hidden'); loginForm.classList.remove('hidden');
});
