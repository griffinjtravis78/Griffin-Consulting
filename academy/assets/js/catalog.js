import { supabase, esc, safeUrl, toast, TERMS_VERSION } from './app.js?v=20261229a';
import { section, tools, wire } from './accordion.js?v=20261231b';

const price = (c) => (c.price_cents > 0 ? `$${(c.price_cents / 100).toFixed(2)}` : 'Free');

(async () => {
  const { data, error } = await supabase.from('courses')
    .select('id, course_number, title, description, category, audience, ceu_credits, thumbnail_url, price_cents')
    .eq('catalog_visible', true).eq('archived', false).is('tenant_id', null).order('course_number');
  const el = document.getElementById('catalog');
  if (error || !data?.length) { el.innerHTML = '<p class="text-sm text-[#B9AE90] text-center">New courses are on the way. Check back soon.</p>'; return; }
  const groups = {};
  data.forEach((c) => (groups[c.category || 'Courses'] ||= []).push(c));
  const cats = Object.keys(groups);
  el.innerHTML = (cats.length > 1 ? tools() : '') + Object.entries(groups).map(([cat, list]) => section(cat, cat, `${list.length} course${list.length === 1 ? '' : 's'}`, `
    <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 pt-2">${list.map((c) => `<article class="ga-card overflow-hidden flex flex-col">
      ${safeUrl(c.thumbnail_url) ? `<img src="${esc(safeUrl(c.thumbnail_url))}" alt="" class="w-full h-36 object-cover">` : '<div class="h-2 ga-rule"></div>'}
      <div class="p-5 flex flex-col gap-3 flex-grow">
        ${c.course_number ? `<span class="ga-pill ga-pill-gold font-mono w-fit">${esc(c.course_number)}</span>` : ''}
        <h4 class="font-bold text-[#F3E5AB]">${esc(c.title)}</h4>
        ${c.audience ? `<p class="text-xs text-[#E6DCC0]"><span class="font-semibold text-[#C5A059]">Audience:</span> ${esc(c.audience)}</p>` : ''}
        <p class="text-xs text-[#CFC4A6] leading-relaxed flex-grow">${esc(c.description || '')}</p>
        <p class="text-xl font-bold ga-gold-text">${price(c)}</p>
      </div></article>`).join('')}</div>`, 3)).join('');
  wire(el, 'ga-acc-catalog', (cat) => cat === cats[0] || cats.length === 1);
})();

document.getElementById('signup-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const v = (id) => document.getElementById(id).value.trim();
  if (!document.getElementById('s-terms').checked) return toast('Please accept the Terms of Service to create an account.', 'error');
  if (v('s-pass').length < 10) return toast('Use at least 10 characters for your password.', 'error');
  const { error } = await supabase.auth.signUp({
    email: v('s-email'), password: document.getElementById('s-pass').value,
    options: {
      data: { self_signup: 'true', first_name: v('s-first'), last_name: v('s-last'), terms_version: TERMS_VERSION },
      emailRedirectTo: new URL('./index.html', location.href).href,
    },
  });
  if (error) return toast(error.message, 'error');
  e.target.reset();
  toast('Check your email to confirm your account, then sign in.', 'success');
});
