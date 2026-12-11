import { supabase, toast } from './app.js?v=20261211a';
document.getElementById('reset-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const a = document.getElementById('new-pass').value, b = document.getElementById('new-pass2').value;
  if (a.length < 10) return toast('Use at least 10 characters.', 'error');
  if (a !== b) return toast('The passwords do not match.', 'error');
  const { error } = await supabase.auth.updateUser({ password: a });
  if (error) return toast(error.message, 'error');
  toast('Password saved. Signing you in…', 'success');
  setTimeout(() => (location.href = './index.html'), 1200);
});
