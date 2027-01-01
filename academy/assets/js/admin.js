// Griffin Academy: administration (tenant admins and the super admin)
import { supabase, checkAuth, signOut, esc, safeUrl, toast, accessToken } from './app.js?v=20261229a';
import { section, tools, wire } from './accordion.js?v=20261231b';
import { SUPABASE_URL } from './config.js?v=20261229a';
import { uploadScormZip } from './scorm.js?v=20261229a';
import { renderFinancials } from './financials.js?v=20261229a';
import { renderWorkspace } from './workspace-access.js?v=20261229a';
import { parseQuiz, parseScenario } from './game.js?v=20261229a';

let me = null;
let isSuper = false;
let tenants = [];
let courses = [];
let completions = [];
let editingCourseId = null;

const $ = (id) => document.getElementById(id);
const v = (id) => ($(id)?.value ?? '').trim();
const money = (c) => (Number(c) > 0 ? `$${(c / 100).toFixed(2)}` : 'Free');
const inputCls = 'ga-input';

(async () => {
  me = await checkAuth('admin');
  if (!me) return;
  isSuper = me.role === 'super_admin';
  const onConsole = location.pathname.endsWith('console.html');
  if (isSuper && !onConsole) { location.replace('./console.html'); return; }
  if (!isSuper && onConsole) { location.replace('./admin.html'); return; }
  if (isSuper) document.title = 'Company Console · Griffin Academy';
  $('page-title').textContent = isSuper ? 'Company Console' : `${me.tenants?.name || 'Organization'} administration`;
  $('admin-scope').textContent = isSuper ? 'Company Console · all organizations' : `${me.tenants?.name || 'Organization'} admin`;
  if (isSuper) $('tab-financials').textContent = 'Financials';
  if (isSuper) document.querySelectorAll('[data-super]').forEach((b) => b.classList.remove('hidden'));
  await loadTenants();
  await refreshAll();
})();

$('signout').onclick = signOut;
document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));

function showTab(name) {
  document.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === name)));
  ['courses', 'learners', 'admins', 'reports', 'codes', 'tenants', 'workspace', 'financials'].forEach((t) => $(`panel-${t}`).classList.toggle('hidden', t !== name));
  ({ courses: renderCourses, learners: renderLearners, admins: renderAdmins, reports: renderReports, codes: renderCodes, tenants: renderTenants, workspace: () => renderWorkspace($('panel-workspace')), financials: () => renderFinancials($('panel-financials'), { tenants, courses, isSuper }) })[name]?.();
}

async function loadTenants() {
  const { data } = await supabase.from('tenants').select('*').order('name');
  tenants = data || [];
}
const tenantOptions = (sel, includeGlobal = false) =>
  (includeGlobal ? `<option value="">Global catalog (all organizations)</option>` : '') +
  tenants.map((t) => `<option value="${esc(t.id)}" ${t.id === sel ? 'selected' : ''}>${esc(t.name)}</option>`).join('');

async function refreshAll() {
  let cq = supabase.from('courses').select('*, tenants!courses_tenant_id_fkey(name), lessons(*)').order('course_number');
  if (!isSuper) cq = cq.eq('tenant_id', me.tenant_id);
  const [{ data: cs }, { data: comp }, { count: learners }] = await Promise.all([
    cq,
    supabase.from('student_completions').select('*, courses(title, course_number, ceu_credits), profiles(first_name, last_name, email, unique_identifier), tenants(name)').order('completed_at', { ascending: false }),
    supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'student'),
  ]);
  courses = (cs || []).map((c) => ({ ...c, lessons: (c.lessons || []).sort((a, b) => a.lesson_number - b.lesson_number) }));
  completions = comp || [];
  $('stat-courses').textContent = courses.filter((c) => !c.archived).length;
  $('stat-lessons').textContent = courses.reduce((n, c) => n + c.lessons.length, 0);
  $('stat-learners').textContent = learners ?? 0;
  $('stat-completions').textContent = completions.length;
  const open = document.querySelector('[data-tab][aria-pressed="true"]')?.dataset.tab || 'courses';
  showTab(open);
}

// ------------------------------------------------------------ uploads
async function upload(file, folder) {
  const scope = isSuper ? 'global' : me.tenant_id;
  const safe = file.name.replace(/[^A-Za-z0-9._-]/g, '_');
  const path = `${scope}/${folder}/${Date.now()}_${safe}`;
  const { error } = await supabase.storage.from('lms-content').upload(path, file);
  if (error) { toast('Upload failed: ' + error.message, 'error'); return null; }
  return supabase.storage.from('lms-content').getPublicUrl(path).data.publicUrl;
}

// ------------------------------------------------------------ courses
function renderCourses() {
  const c = courses.find((x) => x.id === editingCourseId) || {};
  $('panel-courses').innerHTML = `
  <div class="grid grid-cols-1 lg:grid-cols-[380px_minmax(0,1fr)] gap-6">
    <form id="course-form" class="ga-card p-6 space-y-4 h-fit">
      <div class="flex justify-between items-center"><h2 class="text-lg font-bold text-[#F3E5AB]">${editingCourseId ? 'Edit course' : 'New course'}</h2>
        ${editingCourseId ? '<button type="button" id="course-cancel" class="ga-btn ga-btn-ghost">Cancel</button>' : ''}</div>
      <div class="grid grid-cols-2 gap-3">
        <div><label class="ga-label" for="c-num">Course number</label><input id="c-num" class="${inputCls} font-mono" value="${esc(c.course_number)}" placeholder="NSB-101"></div>
        <div><label class="ga-label" for="c-ceu">CEU credits</label><input id="c-ceu" type="number" min="0" step="0.1" class="${inputCls}" value="${esc(c.ceu_credits ?? 0)}"></div>
      </div>
      <div><label class="ga-label" for="c-title">Title</label><input id="c-title" required class="${inputCls}" value="${esc(c.title)}"></div>
      <div><label class="ga-label" for="c-cat">Category</label><input id="c-cat" class="${inputCls}" value="${esc(c.category)}" placeholder="New Supervisor" list="cat-list">
        <datalist id="cat-list">${[...new Set(courses.map((x) => x.category).filter(Boolean))].map((x) => `<option value="${esc(x)}">`).join('')}</datalist></div>
      <div><label class="ga-label" for="c-aud">Audience (who this course is for)</label><input id="c-aud" class="${inputCls}" value="${esc(c.audience)}" placeholder="New supervisors and team leads"></div>
      <div><label class="ga-label" for="c-desc">Description</label><textarea id="c-desc" rows="3" class="${inputCls}">${esc(c.description)}</textarea></div>
      <div class="grid grid-cols-2 gap-3 items-end">
        <div><label class="ga-label" for="c-price">Price (USD, 0 = free)</label><input id="c-price" type="number" min="0" step="0.01" class="${inputCls}" value="${esc(((c.price_cents ?? 0) / 100).toFixed(2))}"></div>
        <label class="flex items-center gap-2 text-xs text-[#CFC4A6] pb-2 ${isSuper ? '' : 'hidden'}"><input id="c-catalog" type="checkbox" ${c.catalog_visible ? 'checked' : ''} class="w-4 h-4 accent-[#D4AF37]"> Show in public catalog</label>
      </div>
      ${isSuper ? `<div><label class="ga-label" for="c-tenant">Organization</label><select id="c-tenant" class="${inputCls}">${tenantOptions(c.tenant_id, true)}</select></div>` : ''}
      <div><label class="ga-label" for="c-thumb">Cover image</label><input id="c-thumb" type="file" accept="image/*" class="text-xs text-[#CFC4A6]"></div>
      <button type="submit" class="ga-btn ga-btn-gold w-full">${editingCourseId ? 'Save course' : 'Create course'}</button>
    </form>
    <div class="space-y-4" id="course-list">
      ${courses.length ? courseGroups() : '<div class="ga-card p-6 text-sm">No courses yet.</div>'}
    </div>
  </div>`;
  $('course-form').addEventListener('submit', saveCourse);
  $('course-cancel')?.addEventListener('click', () => { editingCourseId = null; renderCourses(); });
  const editCat = courses.find((x) => x.id === editingCourseId)?.category || null;
  wire($('course-list'), 'ga-acc-admin', (cat) => cat === (editCat || '') || false);
  if (editCat) $('course-list').querySelector(`details[data-acc="${CSS.escape(editCat)}"]`)?.setAttribute('open', '');
  $('course-list').addEventListener('click', courseListClick);
  $('course-list').addEventListener('submit', addLesson);
}

function courseGroups() {
  const groups = {};
  courses.forEach((c) => (groups[c.category || 'No category'] ||= []).push(c));
  return (Object.keys(groups).length > 1 ? tools() : '') + Object.entries(groups).map(([cat, list]) => {
    const archived = list.filter((c) => c.archived).length;
    const meta = `${list.length} course${list.length === 1 ? '' : 's'}${archived ? ` · ${archived} archived` : ''}`;
    return section(cat, cat, meta, `<div class="space-y-4 pt-2">${list.map(courseCard).join('')}</div>`);
  }).join('');
}

function courseCard(c) {
  return `<article class="ga-card p-5 space-y-3 ${c.archived ? 'opacity-60' : ''}">
    <div class="flex flex-wrap justify-between gap-3">
      <div class="min-w-0">
        <div class="flex flex-wrap gap-2 items-center">
          ${c.course_number ? `<span class="ga-pill ga-pill-gold font-mono">${esc(c.course_number)}</span>` : ''}
          <span class="ga-pill ${c.price_cents > 0 ? 'ga-pill-amber' : 'ga-pill-green'}">${money(c.price_cents)}</span>
          ${c.catalog_visible ? '<span class="ga-pill ga-pill-gold">In catalog</span>' : ''}
          ${c.archived ? '<span class="ga-pill ga-pill-red">Archived</span>' : ''}
        </div>
        <h3 class="mt-2 font-bold text-[#F3E5AB]">${esc(c.title)}</h3>
        <p class="text-xs text-[#B9AE90]">${esc(c.category || 'No category')} · ${esc(c.tenants?.name || 'Global catalog')} · ${c.lessons.length} lessons · ${esc(c.ceu_credits)} CEUs</p>
      </div>
      <div class="flex flex-wrap gap-2 items-start">
        <button type="button" class="ga-btn ga-btn-ghost" data-act="edit" data-id="${c.id}">Edit</button>
        <button type="button" class="ga-btn ga-btn-ghost" data-act="toggle-lessons" data-id="${c.id}" aria-expanded="false" aria-controls="lessons-${c.id}">Lessons</button>
        <button type="button" class="ga-btn ${c.archived ? 'ga-btn-ghost' : 'ga-btn-danger'}" data-act="archive" data-id="${c.id}" data-val="${!c.archived}">${c.archived ? 'Restore' : 'Archive'}</button>
      </div>
    </div>
    <div id="lessons-${c.id}" class="hidden border-t border-[#2E2A22] pt-4 space-y-3">
      <ol class="space-y-2">${c.lessons.map((l) => `<li class="flex flex-wrap justify-between gap-2 bg-[#0E0E0E] border border-[#2E2A22] rounded-lg p-3 text-sm">
        <span>${esc(l.lesson_number)}. ${esc(l.title)} <span class="ga-pill ga-pill-gold ml-1">${({ text: 'reading', quiz: 'knowledge check', scenario: 'scenario' })[l.lesson_type] || esc(l.lesson_type)}</span></span>
        <span class="flex gap-2"><button type="button" class="ga-btn ga-btn-ghost" data-act="edit-lesson" data-id="${l.id}" data-course="${c.id}">Edit</button>
        <button type="button" class="ga-btn ga-btn-danger" data-act="delete-lesson" data-id="${l.id}">Delete</button></span></li>`).join('') || '<li class="text-xs text-[#B9AE90]">No lessons yet.</li>'}</ol>
      <form class="lesson-form grid gap-3 bg-[#121212] border border-[#2E2A22] rounded-lg p-4" data-course="${c.id}">
        <input type="hidden" name="lesson_id">
        <p class="text-xs font-bold text-[#C5A059] uppercase tracking-widest">Add or edit a lesson</p>
        <div class="grid grid-cols-[90px_minmax(0,1fr)_140px] gap-2">
          <label class="ga-label">No.<input name="lesson_number" type="number" min="1" class="${inputCls} mt-1" value="${c.lessons.length + 1}"></label>
          <label class="ga-label">Title<input name="title" required class="${inputCls} mt-1"></label>
          <label class="ga-label">Type<select name="lesson_type" class="${inputCls} mt-1">
            <option value="text">Reading</option><option value="video">Video</option><option value="pdf">PDF</option><option value="scorm">SCORM / HTML5</option><option value="html">Web page</option><option value="quiz">Knowledge check (graded)</option><option value="scenario">Branching scenario (game)</option></select></label>
        </div>
        <details class="text-xs text-[#CFC4A6]"><summary class="cursor-pointer text-[#E6C97A]">How to write knowledge checks and scenarios</summary>
          <div class="mt-2 grid sm:grid-cols-2 gap-3"><pre class="bg-[#0E0E0E] p-3 rounded whitespace-pre-wrap">pass: 80
Q: Your question?
- Wrong option
* Correct option
- Wrong option
? Why the answer is right</pre><pre class="bg-[#0E0E0E] p-3 rounded whitespace-pre-wrap">@start
Narration text.
Maria: "Dialogue line."
+ Choice text -> good | 10 | Feedback shown
+ Other choice -> poor | 0 | Feedback shown
@good
Ending text (no choices = ending).
@poor
Another ending.</pre></div><p class="mt-2">Answers are stored privately and graded on the server. Learners never see the answer key.</p></details>
          <label class="ga-label">Lesson text (Reading lessons, video transcripts, or knowledge-check / scenario script). Use ## for headings, - for bullets, &gt; for quotes, **bold**.<textarea name="body" rows="6" class="${inputCls} font-mono text-xs mt-1"></textarea></label>
        <div class="grid sm:grid-cols-3 gap-2">
          <label class="ga-label">Content URL<input name="content_url" class="${inputCls} mt-1" placeholder="https://…"></label>
          <label class="ga-label">…or upload a file (SCORM 1.2/2004 .zip from Articulate, eXeLearning, etc.)<input name="file" type="file" class="block mt-1 text-xs text-[#CFC4A6]"></label>
          <label class="ga-label">Video captions (.vtt, required for video)<input name="captions" type="file" accept=".vtt,text/vtt" class="block mt-1 text-xs text-[#CFC4A6]"></label>
        </div>
        <label class="flex gap-2 items-center text-xs text-[#CFC4A6]"><input name="ai_generated" type="checkbox" class="w-4 h-4 accent-[#D4AF37]"> Uses AI-generated voice, avatar or media (shows an AI disclosure to learners)</label>
        <div class="flex gap-2"><button type="submit" class="ga-btn ga-btn-gold">Save lesson</button><button type="reset" class="ga-btn ga-btn-ghost">Clear</button></div>
      </form>
    </div>
  </article>`;
}

async function courseListClick(e) {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const id = Number(b.dataset.id);
  if (b.dataset.act === 'edit') { editingCourseId = id; renderCourses(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  if (b.dataset.act === 'toggle-lessons') {
    const box = $(`lessons-${id}`); box.classList.toggle('hidden'); b.setAttribute('aria-expanded', String(!box.classList.contains('hidden')));
  }
  if (b.dataset.act === 'archive') {
    const { error } = await supabase.from('courses').update({ archived: b.dataset.val === 'true' }).eq('id', id);
    if (error) return toast(error.message, 'error');
    refreshAll();
  }
  if (b.dataset.act === 'delete-lesson') {
    if (!confirm('Delete this lesson? Learner progress on it is removed too.')) return;
    const { error } = await supabase.from('lessons').delete().eq('id', id);
    if (error) return toast(error.message, 'error');
    refreshAll();
  }
  if (b.dataset.act === 'edit-lesson') {
    const c = courses.find((x) => x.id === Number(b.dataset.course));
    const l = c?.lessons.find((x) => x.id === id);
    const f = b.closest('article').querySelector('.lesson-form');
    if (!l || !f) return;
    f.lesson_id.value = l.id; f.lesson_number.value = l.lesson_number; f.title.value = l.title;
    f.lesson_type.value = l.lesson_type; f.body.value = l.body || ''; f.content_url.value = l.content_url || ''; f.ai_generated.checked = !!l.ai_generated;
    if (l.lesson_type === 'quiz' || l.lesson_type === 'scenario') {
      const { data: k } = await supabase.from('lesson_answer_keys').select('source').eq('lesson_id', l.id).maybeSingle();
      f.body.value = k?.source || '';
    }
    f.title.focus();
  }
}

async function saveCourse(e) {
  e.preventDefault();
  const payload = {
    course_number: v('c-num') || null, title: v('c-title'), description: v('c-desc') || null,
    category: v('c-cat') || null, audience: v('c-aud') || null, ceu_credits: Number(v('c-ceu')) || 0,
    price_cents: Math.round((Number(v('c-price')) || 0) * 100),
  };
  if (!payload.title) return toast('A title is required.', 'error');
  if (isSuper) { payload.tenant_id = v('c-tenant') || null; payload.catalog_visible = $('c-catalog').checked; }
  else payload.tenant_id = me.tenant_id;
  const file = $('c-thumb').files[0];
  if (file) { const url = await upload(file, 'thumbnails'); if (url) payload.thumbnail_url = url; }
  const res = editingCourseId
    ? await supabase.from('courses').update(payload).eq('id', editingCourseId)
    : await supabase.from('courses').insert(payload);
  if (res.error) return toast(res.error.message, 'error');
  toast(editingCourseId ? 'Course saved.' : 'Course created.', 'success');
  editingCourseId = null;
  refreshAll();
}

async function addLesson(e) {
  if (!e.target.classList.contains('lesson-form')) return;
  e.preventDefault();
  const f = e.target;
  const payload = {
    course_id: Number(f.dataset.course), lesson_number: Number(f.lesson_number.value) || 1,
    title: f.title.value.trim(), lesson_type: f.lesson_type.value,
    body: f.body.value.trim() || null, content_url: f.content_url.value.trim() || null,
    ai_generated: f.ai_generated.checked,
  };
  if (!payload.title) return toast('A lesson title is required.', 'error');
  const file = f.file.files[0];
  if (file && payload.lesson_type === 'scorm' && /\.zip$/i.test(file.name)) {
    const btn = f.querySelector('button[type="submit"]'); btn.disabled = true;
    try {
      const out = await uploadScormZip(file, isSuper ? 'global' : me.tenant_id, (n, total) => { btn.textContent = `Uploading ${n}/${total}…`; });
      payload.content_url = out.contentUrl;
      toast(`SCORM ${out.version} package uploaded (${out.fileCount} files).`, 'success');
    } catch (err) { toast(err.message, 'error'); return; }
    finally { btn.disabled = false; btn.textContent = 'Save lesson'; }
  } else if (file) { const url = await upload(file, 'lessons'); if (!url) return; payload.content_url = url; }
  const capFile = f.captions.files[0];
  if (capFile) { const url = await upload(capFile, 'captions'); if (!url) return; payload.captions_url = url; }
  if (payload.lesson_type === 'video' && !payload.captions_url && !f.lesson_id.value) return toast('Video lessons need a captions (.vtt) file for Section 508. Add one before saving.', 'error');
  if (payload.lesson_type === 'video' && !payload.body) toast('Tip: paste the script into Lesson text so learners get a transcript.', 'info');
  let answerKey = null;
  if (payload.lesson_type === 'quiz' || payload.lesson_type === 'scenario') {
    try {
      if (payload.lesson_type === 'quiz') {
        const q = parseQuiz(payload.body || ''); payload.interactive = q.interactive; payload.pass_score = q.pass; answerKey = { answer_key: q.key, source: payload.body };
      } else {
        const sc = parseScenario(payload.body || ''); payload.interactive = sc.interactive; answerKey = { answer_key: [], source: payload.body };
      }
    } catch (err) { return toast(err.message, 'error'); }
    payload.body = null; payload.content_url = null;   // the script (and any answers) stay private
  } else if (payload.lesson_type === 'text' && !payload.body) return toast('Reading lessons need lesson text.', 'error');
  else if (payload.lesson_type !== 'text' && !payload.content_url) return toast('Add a URL or upload a file for this lesson.', 'error');
  if (payload.content_url && !payload.content_url.startsWith('scorm:') && !safeUrl(payload.content_url)) return toast('Content URL must start with https://', 'error');
  const id = f.lesson_id.value;
  const res = id ? await supabase.from('lessons').update(payload).eq('id', id).select('id').single()
    : await supabase.from('lessons').insert(payload).select('id').single();
  if (res.error) return toast(res.error.message, 'error');
  if (answerKey) {
    const { error: kErr } = await supabase.from('lesson_answer_keys').upsert({ lesson_id: res.data.id, ...answerKey });
    if (kErr) return toast('Lesson saved, but the answer key was not: ' + kErr.message, 'error');
  }
  toast('Lesson saved.', 'success');
  await refreshAll();
  $(`lessons-${payload.course_id}`)?.classList.remove('hidden');
}

// ------------------------------------------------------------ provisioning (Edge Function)
async function provision(body) {
  const token = await accessToken();
  const res = await fetch(`${SUPABASE_URL}/functions/v1/provision-user`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || `Request failed (${res.status})`);
  return out;
}

// ------------------------------------------------------------ learners
async function renderLearners() {
  const panel = $('panel-learners');
  panel.innerHTML = `<div class="grid grid-cols-1 lg:grid-cols-[380px_minmax(0,1fr)] gap-6">
    <form id="learner-form" class="ga-card p-6 space-y-3 h-fit">
      <h2 class="text-lg font-bold text-[#F3E5AB]">Add a learner</h2>
      <p class="text-xs text-[#B9AE90]">If the email already has an account, they're added to the organization instead.</p>
      <div class="grid grid-cols-2 gap-2">
        <div><label class="ga-label" for="l-first">First name</label><input id="l-first" required class="${inputCls}"></div>
        <div><label class="ga-label" for="l-last">Last name</label><input id="l-last" required class="${inputCls}"></div>
      </div>
      <div><label class="ga-label" for="l-email">Email</label><input id="l-email" type="email" required class="${inputCls}"></div>
      <div><label class="ga-label" for="l-uid">Employee / student ID</label><input id="l-uid" class="${inputCls}"></div>
      <div><label class="ga-label" for="l-pass">Temporary password (10+ characters)</label><input id="l-pass" type="text" class="${inputCls} font-mono" autocomplete="off"></div>
      ${isSuper ? `<fieldset><legend class="ga-label">Organizations</legend><div class="space-y-1 max-h-40 overflow-y-auto">${tenants.map((t) => `<label class="flex gap-2 items-center text-xs text-[#CFC4A6]"><input type="checkbox" name="l-tenant" value="${esc(t.id)}" class="accent-[#D4AF37]"> ${esc(t.name)}</label>`).join('')}</div></fieldset>` : ''}
      <button type="submit" class="ga-btn ga-btn-gold w-full">Add learner</button>
    </form>
    <div class="ga-card p-6 space-y-3 min-w-0">
      <div class="flex flex-wrap justify-between items-center gap-2"><h2 class="text-lg font-bold text-[#F3E5AB]">Learner directory</h2>
        <label class="sr-only" for="l-search">Search learners</label><input id="l-search" class="${inputCls} !w-64" placeholder="Search name, email or ID"></div>
      <div class="overflow-x-auto"><table class="ga-table"><thead><tr><th scope="col">Name</th><th scope="col">ID</th><th scope="col">Organizations</th><th scope="col">Status</th><th scope="col"><span class="sr-only">Actions</span></th></tr></thead>
      <tbody id="learner-rows"><tr><td colspan="5">Loading…</td></tr></tbody></table></div>
    </div></div>`;

  $('learner-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const tenant_ids = isSuper ? [...document.querySelectorAll('input[name="l-tenant"]:checked')].map((x) => x.value) : [me.tenant_id];
    try {
      const out = await provision({ role: 'student', email: v('l-email'), password: v('l-pass'), first_name: v('l-first'), last_name: v('l-last'), unique_identifier: v('l-uid'), tenant_ids });
      toast(out.created ? 'Learner added. Share the temporary password with them privately.' : 'Existing learner added to the organization.', 'success');
      e.target.reset(); loadLearnerRows(); refreshAll();
    } catch (err) { toast(err.message, 'error'); }
  });
  $('l-search').addEventListener('input', () => loadLearnerRows($('l-search').value));
  $('learner-rows').addEventListener('click', async (e) => {
    const o = e.target.closest('[data-orgs]');
    if (o) return editOrgs(o);
    const sv = e.target.closest('[data-save-orgs]');
    if (sv) {
      const uid = sv.dataset.saveOrgs;
      const want = [...document.querySelectorAll(`input[data-org-of="${uid}"]:checked`)].map((x) => x.value);
      const { data: cur } = await supabase.from('student_tenants').select('tenant_id').eq('user_id', uid);
      const have = (cur || []).map((r) => r.tenant_id);
      const add = want.filter((t) => !have.includes(t)).map((tenant_id) => ({ user_id: uid, tenant_id }));
      const del = have.filter((t) => !want.includes(t));
      if (add.length) { const { error } = await supabase.from('student_tenants').insert(add); if (error) return toast(error.message, 'error'); }
      if (del.length) { const { error } = await supabase.from('student_tenants').delete().eq('user_id', uid).in('tenant_id', del); if (error) return toast(error.message, 'error'); }
      toast('Organizations updated.', 'success'); return loadLearnerRows($('l-search').value);
    }
    const b = e.target.closest('[data-status]');
    if (!b) return;
    const { error } = await supabase.from('profiles').update({ status: b.dataset.status }).eq('id', b.dataset.id);
    if (error) return toast(error.message, 'error');
    toast('Status updated.', 'success'); loadLearnerRows($('l-search').value);
  });
  loadLearnerRows();
}

function editOrgs(btn) {
  const uid = btn.dataset.orgs;
  const tr = btn.closest('tr');
  if (tr.nextElementSibling?.dataset.editor === uid) { tr.nextElementSibling.remove(); return; }
  const current = new Set(learnerCache.find((p) => p.id === uid)?.student_tenants?.map((s) => s.tenant_id) || []);
  const row = document.createElement('tr');
  row.dataset.editor = uid;
  row.innerHTML = `<td colspan="5" class="bg-[#121212]"><fieldset><legend class="ga-label">Organizations for this person</legend>
    <div class="grid sm:grid-cols-3 gap-1 my-2">${tenants.map((t) => `<label class="flex gap-2 items-center text-xs text-[#CFC4A6]"><input type="checkbox" class="accent-[#D4AF37]" data-org-of="${esc(uid)}" value="${esc(t.id)}" ${current.has(t.id) ? 'checked' : ''}> ${esc(t.name)}</label>`).join('')}</div>
    <button type="button" class="ga-btn ga-btn-gold" data-save-orgs="${esc(uid)}">Save organizations</button></fieldset></td>`;
  tr.after(row);
}
let learnerCache = [];

async function loadLearnerRows(q = '') {
  const { data: people } = await supabase.from('profiles').select('*, student_tenants(tenant_id, tenants(name))').eq('role', 'student').order('last_name');
  let rows = people || [];
  learnerCache = rows;
  if (!isSuper) rows = rows.filter((p) => (p.student_tenants || []).some((s) => s.tenant_id === me.tenant_id));
  const needle = q.toLowerCase();
  if (needle) rows = rows.filter((p) => `${p.first_name} ${p.last_name} ${p.email} ${p.unique_identifier}`.toLowerCase().includes(needle));
  const pill = (s) => s === 'active' ? 'ga-pill-green' : s === 'suspended' ? 'ga-pill-amber' : 'ga-pill-red';
  $('learner-rows').innerHTML = rows.length ? rows.map((p) => `<tr>
    <td><p class="font-semibold text-[#F3E5AB]">${esc(p.first_name)} ${esc(p.last_name)}</p><p class="text-xs text-[#B9AE90]">${esc(p.email)}</p></td>
    <td class="font-mono text-xs">${esc(p.unique_identifier)}</td>
    <td class="text-xs">${(p.student_tenants || []).map((s) => esc(s.tenants?.name)).join(', ')}</td>
    <td><span class="ga-pill ${pill(p.status)}">${esc(p.status)}</span></td>
    <td class="text-right whitespace-nowrap">${isSuper ? `<button type="button" class="ga-btn ga-btn-ghost" data-orgs="${esc(p.id)}">Organizations</button> ` : ''}${p.status === 'active'
      ? `<button type="button" class="ga-btn ga-btn-ghost" data-status="suspended" data-id="${esc(p.id)}">Suspend</button>`
      : `<button type="button" class="ga-btn ga-btn-ghost" data-status="active" data-id="${esc(p.id)}">Reactivate</button>`}</td></tr>`).join('')
    : '<tr><td colspan="5" class="text-[#B9AE90]">No learners found.</td></tr>';
}

// ------------------------------------------------------------ admins
async function renderAdmins() {
  let q = supabase.from('profiles').select('*, tenants!profiles_tenant_id_fkey(name)').in('role', ['admin', 'super_admin']).order('email');
  if (!isSuper) q = q.eq('tenant_id', me.tenant_id);
  const { data: admins } = await q;
  $('panel-admins').innerHTML = `<div class="grid grid-cols-1 lg:grid-cols-[380px_minmax(0,1fr)] gap-6">
    ${isSuper ? `<form id="admin-form" class="ga-card p-6 space-y-3 h-fit">
      <h2 class="text-lg font-bold text-[#F3E5AB]">Add an organization admin</h2>
      <div><label class="ga-label" for="a-tenant">Organization</label><select id="a-tenant" required class="${inputCls}">${tenantOptions()}</select></div>
      <div class="grid grid-cols-2 gap-2"><div><label class="ga-label" for="a-first">First name</label><input id="a-first" class="${inputCls}"></div>
        <div><label class="ga-label" for="a-last">Last name</label><input id="a-last" class="${inputCls}"></div></div>
      <div><label class="ga-label" for="a-email">Email</label><input id="a-email" type="email" required class="${inputCls}"></div>
      <div><label class="ga-label" for="a-pass">Temporary password (10+ characters)</label><input id="a-pass" class="${inputCls} font-mono" autocomplete="off"></div>
      <button type="submit" class="ga-btn ga-btn-gold w-full">Add admin</button></form>` : '<div class="ga-card p-6 text-sm h-fit">Only Griffin Consulting can add administrators. Contact us to add one.</div>'}
    <div class="ga-card p-6 min-w-0"><h2 class="text-lg font-bold text-[#F3E5AB] mb-3">Administrators</h2>
      <div class="overflow-x-auto"><table class="ga-table"><thead><tr><th scope="col">Name</th><th scope="col">Organization</th><th scope="col">Role</th><th scope="col">Status</th></tr></thead><tbody>
      ${(admins || []).map((a) => `<tr><td><p class="font-semibold text-[#F3E5AB]">${esc(a.first_name)} ${esc(a.last_name)}</p><p class="text-xs text-[#B9AE90]">${esc(a.email)}</p></td>
        <td>${esc(a.tenants?.name || 'All organizations')}</td><td>${a.role === 'super_admin' ? 'Super admin' : 'Admin'}</td><td>${esc(a.status)}</td></tr>`).join('')}
      </tbody></table></div></div></div>`;
  $('admin-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await provision({ role: 'admin', email: v('a-email'), password: v('a-pass'), first_name: v('a-first'), last_name: v('a-last'), tenant_ids: [v('a-tenant')] });
      toast('Admin added.', 'success'); renderAdmins();
    } catch (err) { toast(err.message, 'error'); }
  });
}

// ------------------------------------------------------------ reports
let quizBest = new Map();   // "userId:courseId" -> best knowledge-check score
async function loadQuizScores() {
  const { data } = await supabase.from('quiz_attempts').select('user_id, score, lessons(course_id)');
  quizBest = new Map();
  (data || []).forEach((a) => {
    const k = `${a.user_id}:${a.lessons?.course_id}`;
    quizBest.set(k, Math.max(quizBest.get(k) ?? 0, a.score));
  });
}
const quizScore = (c) => { const v = quizBest.get(`${c.user_id}:${c.course_id}`); return v === undefined ? '' : `${v}%`; };

async function renderReports() {
  await loadQuizScores();
  const filterSel = isSuper ? `<label class="sr-only" for="r-tenant">Organization</label><select id="r-tenant" class="${inputCls} !w-64"><option value="">All organizations</option>${tenantOptions()}</select>` : '';
  $('panel-reports').innerHTML = `<div class="ga-card p-6 space-y-4">
    <div class="flex flex-wrap justify-between items-center gap-3"><h2 class="text-lg font-bold text-[#F3E5AB]">Compliance ledger</h2>
      <div class="flex gap-2">${filterSel}<button type="button" id="csv-btn" class="ga-btn ga-btn-gold">Export CSV</button></div></div>
    <div class="overflow-x-auto"><table class="ga-table"><thead><tr><th scope="col">Learner</th><th scope="col">ID</th><th scope="col">Organization</th><th scope="col">Course</th><th scope="col">Knowledge check</th><th scope="col">CEUs</th><th scope="col">Completed</th></tr></thead>
    <tbody id="report-rows"></tbody></table></div></div>`;
  const draw = () => {
    const t = $('r-tenant')?.value;
    const rows = completions.filter((c) => !t || c.tenant_id === t);
    $('report-rows').innerHTML = rows.length ? rows.map((c) => `<tr><td>${esc(c.profiles?.first_name)} ${esc(c.profiles?.last_name)}</td><td class="font-mono text-xs">${esc(c.profiles?.unique_identifier)}</td>
      <td>${esc(c.tenants?.name)}</td><td>${esc(c.courses?.course_number)} ${esc(c.courses?.title)}</td><td>${esc(quizScore(c))}</td><td>${esc(c.courses?.ceu_credits)}</td><td>${esc(new Date(c.completed_at).toLocaleDateString())}</td></tr>`).join('')
      : '<tr><td colspan="7" class="text-[#B9AE90]">No completions recorded.</td></tr>';
    return rows;
  };
  draw();
  $('r-tenant')?.addEventListener('change', draw);
  $('csv-btn').onclick = () => {
    const rows = draw();
    const cell = (x) => `"${String(x ?? '').replace(/"/g, '""').replace(/^([=+\-@])/, "'$1")}"`;
    const lines = [['First name', 'Last name', 'Email', 'Learner ID', 'Organization', 'Course number', 'Course', 'Knowledge check best score', 'CEUs', 'Completed', 'Certificate ID']]
      .concat(rows.map((c) => [c.profiles?.first_name, c.profiles?.last_name, c.profiles?.email, c.profiles?.unique_identifier, c.tenants?.name,
        c.courses?.course_number, c.courses?.title, quizScore(c), c.courses?.ceu_credits, c.completed_at, `GA-${c.id}`]));
    const blob = new Blob([lines.map((r) => r.map(cell).join(',')).join('\n')], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `Griffin_Academy_Compliance_${new Date().toISOString().slice(0, 10)}.csv`; a.click();
  };
}

// ------------------------------------------------------------ access codes (super admin)
async function renderCodes() {
  const { data: codes } = await supabase.from('access_codes').select('*, courses(title)').order('created_at', { ascending: false });
  const paid = courses.filter((c) => c.price_cents > 0);
  const cats = [...new Set(courses.map((c) => c.category).filter(Boolean))];
  $('panel-codes').innerHTML = `<div class="grid grid-cols-1 lg:grid-cols-[380px_minmax(0,1fr)] gap-6">
    <form id="code-form" class="ga-card p-6 space-y-3 h-fit">
      <h2 class="text-lg font-bold text-[#F3E5AB]">New override code</h2>
      <p class="text-xs text-[#B9AE90]">A code gives free access to paid courses, skipping payment.</p>
      <div class="flex gap-2 items-end"><div class="flex-grow"><label class="ga-label" for="k-code">Code</label><input id="k-code" required class="${inputCls} font-mono uppercase" placeholder="MODOT-SUPV-2027"></div>
        <button type="button" id="k-gen" class="ga-btn ga-btn-ghost">Generate</button></div>
      <div><label class="ga-label" for="k-desc">Note (who it's for)</label><input id="k-desc" class="${inputCls}"></div>
      <div><label class="ga-label" for="k-scope">Unlocks</label><select id="k-scope" class="${inputCls}">
        <option value="all">Every paid course</option>
        ${cats.map((c) => `<option value="cat:${esc(c)}">Category: ${esc(c)}</option>`).join('')}
        ${paid.map((c) => `<option value="course:${c.id}">Course: ${esc(c.course_number || '')} ${esc(c.title)}</option>`).join('')}</select></div>
      <div class="grid grid-cols-2 gap-2"><div><label class="ga-label" for="k-max">Max uses (blank = unlimited)</label><input id="k-max" type="number" min="1" class="${inputCls}"></div>
        <div><label class="ga-label" for="k-exp">Expires</label><input id="k-exp" type="date" class="${inputCls}"></div></div>
      <button type="submit" class="ga-btn ga-btn-gold w-full">Create code</button>
    </form>
    <div class="ga-card p-6 min-w-0"><h2 class="text-lg font-bold text-[#F3E5AB] mb-3">Codes</h2>
      <div class="overflow-x-auto"><table class="ga-table"><thead><tr><th scope="col">Code</th><th scope="col">Unlocks</th><th scope="col">Used</th><th scope="col">Expires</th><th scope="col">Status</th><th scope="col"><span class="sr-only">Actions</span></th></tr></thead>
      <tbody id="code-rows">${(codes || []).map((k) => `<tr><td><p class="font-mono text-[#F3E5AB]">${esc(k.code)}</p><p class="text-xs text-[#B9AE90]">${esc(k.description)}</p></td>
        <td class="text-xs">${k.course_id ? esc(k.courses?.title) : k.category ? `Category: ${esc(k.category)}` : 'Every paid course'}</td>
        <td>${k.uses}${k.max_uses ? ` / ${k.max_uses}` : ''}</td><td class="text-xs">${k.expires_at ? esc(new Date(k.expires_at).toLocaleDateString()) : 'Never'}</td>
        <td><span class="ga-pill ${k.active ? 'ga-pill-green' : 'ga-pill-red'}">${k.active ? 'Active' : 'Off'}</span></td>
        <td class="text-right"><button type="button" class="ga-btn ga-btn-ghost" data-code="${k.id}" data-active="${!k.active}">${k.active ? 'Turn off' : 'Turn on'}</button></td></tr>`).join('') || '<tr><td colspan="6" class="text-[#B9AE90]">No codes yet.</td></tr>'}</tbody></table></div></div></div>`;
  $('k-gen').onclick = () => {
    const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', r = crypto.getRandomValues(new Uint8Array(8));
    $('k-code').value = 'GA-' + [...r].map((x) => a[x % a.length]).join('').replace(/(.{4})/, '$1-');
  };
  $('code-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const scope = v('k-scope');
    const payload = {
      code: v('k-code').toUpperCase(), description: v('k-desc') || null,
      course_id: scope.startsWith('course:') ? Number(scope.slice(7)) : null,
      category: scope.startsWith('cat:') ? scope.slice(4) : null,
      max_uses: v('k-max') ? Number(v('k-max')) : null,
      expires_at: v('k-exp') ? new Date(v('k-exp') + 'T23:59:59').toISOString() : null,
    };
    if (!/^[A-Z0-9-]{4,40}$/.test(payload.code)) return toast('Codes use letters, numbers and dashes (4–40 characters).', 'error');
    const { error } = await supabase.from('access_codes').insert(payload);
    if (error) return toast(error.message.includes('duplicate') ? 'That code already exists.' : error.message, 'error');
    toast('Code created.', 'success'); renderCodes();
  });
  $('code-rows').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-code]');
    if (!b) return;
    const { error } = await supabase.from('access_codes').update({ active: b.dataset.active === 'true' }).eq('id', b.dataset.code);
    if (error) return toast(error.message, 'error');
    renderCodes();
  });
}

// ------------------------------------------------------------ organizations (super admin)
let editingTenantId = null;
async function renderTenants() {
  await loadTenants();
  const t = tenants.find((x) => x.id === editingTenantId) || {};
  const [{ data: grants }, { data: invoices }] = await Promise.all([
    supabase.from('tenant_course_access').select('*, courses(title, course_number)'),
    supabase.from('invoices').select('id, invoice_number, tenant_id').neq('status', 'void').order('created_at', { ascending: false }),
  ]);
  const f = (id, label, val, extra = '') => `<div><label class="ga-label" for="${id}">${label}</label><input id="${id}" class="${inputCls}" value="${esc(val)}" ${extra}></div>`;
  $('panel-tenants').innerHTML = `<div class="grid grid-cols-1 lg:grid-cols-[400px_minmax(0,1fr)] gap-6">
    <div class="space-y-6">
    <form id="tenant-form" class="ga-card p-6 space-y-3">
      <div class="flex justify-between items-center"><h2 class="text-lg font-bold text-[#F3E5AB]">${editingTenantId ? 'Edit organization' : 'New organization'}</h2>
        ${editingTenantId ? '<button type="button" id="tenant-cancel" class="ga-btn ga-btn-ghost">Cancel</button>' : ''}</div>
      ${f('t-name', 'Organization name', t.name, 'required')}
      ${f('t-slug', 'Short name (letters, numbers, dashes)', t.slug, 'required pattern="[a-z0-9][a-z0-9-]{1,62}"')}
      <div class="grid grid-cols-2 gap-2">${f('t-street', 'Street', t.street_address)}${f('t-street2', 'Suite', t.street_address_2)}</div>
      <div class="grid grid-cols-3 gap-2">${f('t-city', 'City', t.city)}${f('t-state', 'State', t.state)}${f('t-zip', 'ZIP', t.zip)}</div>
      <div class="grid grid-cols-2 gap-2">${f('t-phone', 'Phone', t.phone)}${f('t-web', 'Website', t.website)}</div>
      <fieldset class="border-t border-[#2E2A22] pt-3"><legend class="ga-label">Training contact</legend>
        <div class="grid grid-cols-2 gap-2">${f('t-tf', 'First', t.training_contact_first_name)}${f('t-tl', 'Last', t.training_contact_last_name)}${f('t-te', 'Email', t.training_contact_email)}${f('t-tp', 'Phone', t.training_contact_phone)}</div></fieldset>
      <fieldset class="border-t border-[#2E2A22] pt-3"><legend class="ga-label">Technical contact</legend>
        <div class="grid grid-cols-2 gap-2">${f('t-xf', 'First', t.technical_contact_first_name)}${f('t-xl', 'Last', t.technical_contact_last_name)}${f('t-xe', 'Email', t.technical_contact_email)}${f('t-xp', 'Phone', t.technical_contact_phone)}</div></fieldset>
      ${f('t-issue', 'Support link', t.issue_link)}
      <fieldset class="border-t border-[#2E2A22] pt-3 space-y-2"><legend class="ga-label">Billing</legend>
        <label class="ga-label" for="t-billing">How this organization pays for training</label>
        <select id="t-billing" class="${inputCls}">${[['invoice', 'Invoice (billed by Griffin Consulting)'], ['prepaid', 'Prepaid / included with other services'], ['complimentary', 'Complimentary'], ['stripe', 'Card payment (Stripe)']].map(([k, l]) => `<option value="${k}" ${(t.billing_method || 'invoice') === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <label class="flex gap-2 items-center text-xs text-[#CFC4A6] py-1"><input id="t-leader" type="checkbox" class="w-4 h-4 accent-[#D4AF37]" ${t.leaderboard_enabled ? 'checked' : ''}> Show a leaderboard to this organization's learners (first name and last initial only)</label>
        <label class="ga-label" for="t-bnotes">Billing notes (contract, PO, terms)</label><textarea id="t-bnotes" rows="2" class="${inputCls}">${esc(t.billing_notes)}</textarea></fieldset>
      <div><label class="ga-label" for="t-logo">Logo</label><input id="t-logo" type="file" accept="image/*" class="text-xs text-[#CFC4A6]"></div>
      <button type="submit" class="ga-btn ga-btn-gold w-full">Save organization</button>
    </form>
    <form id="grant-form" class="ga-card p-6 space-y-3">
      <h2 class="text-lg font-bold text-[#F3E5AB]">Organization purchase</h2>
      <p class="text-xs text-[#B9AE90]">Turn a course on for everyone in an organization, with no card payment. Use it for clients who paid through a contract, prepaid services or an invoice.</p>
      <div><label class="ga-label" for="g-tenant">Organization</label><select id="g-tenant" class="${inputCls}">${tenantOptions()}</select></div>
      <div><label class="ga-label" for="g-course">Course</label><select id="g-course" class="${inputCls}">${courses.filter((c) => !c.tenant_id).map((c) => `<option value="${c.id}">${esc(c.course_number || '')} ${esc(c.title)}</option>`).join('')}</select></div>
      <div><label class="ga-label" for="g-note">Note (contract, PO, what it was bundled with)</label><input id="g-note" class="${inputCls}"></div>
      <div><label class="ga-label" for="g-invoice">Link to invoice (optional)</label><select id="g-invoice" class="${inputCls}"><option value="">No invoice</option>${(invoices || []).map((i) => `<option value="${i.id}">${esc(i.invoice_number)} · ${esc(tenants.find((t) => t.id === i.tenant_id)?.name || '')}</option>`).join('')}</select></div>
      <button type="submit" class="ga-btn ga-btn-gold w-full">Unlock for organization</button>
    </form></div>
    <div class="ga-card p-6 min-w-0 space-y-4"><h2 class="text-lg font-bold text-[#F3E5AB]">Organizations</h2>
      <div class="overflow-x-auto"><table class="ga-table"><thead><tr><th scope="col">Organization</th><th scope="col">Billing</th><th scope="col">Unlocked courses</th><th scope="col">Status</th><th scope="col"><span class="sr-only">Actions</span></th></tr></thead><tbody id="tenant-rows">
      ${tenants.map((x) => `<tr><td><p class="font-semibold text-[#F3E5AB]">${esc(x.name)}</p><p class="text-xs font-mono text-[#B9AE90]">${esc(x.slug)}</p></td>
        <td class="text-xs">${esc(x.billing_method)}</td>
        <td class="text-xs">${(grants || []).filter((g) => g.tenant_id === x.id).map((g) => esc(g.courses?.course_number || g.courses?.title)).join(', ') || '–'}</td>
        <td><span class="ga-pill ${x.service_status === 'active' ? 'ga-pill-green' : x.service_status === 'paused' ? 'ga-pill-amber' : 'ga-pill-red'}">${esc(x.service_status)}</span></td>
        <td class="text-right whitespace-nowrap"><button type="button" class="ga-btn ga-btn-ghost" data-tedit="${esc(x.id)}">Edit</button>
          <button type="button" class="ga-btn ga-btn-ghost" data-tstatus="${x.service_status === 'active' ? 'paused' : 'active'}" data-id="${esc(x.id)}">${x.service_status === 'active' ? 'Pause' : 'Activate'}</button></td></tr>`).join('')}
      </tbody></table></div></div></div>`;

  $('tenant-cancel')?.addEventListener('click', () => { editingTenantId = null; renderTenants(); });
  $('tenant-rows').addEventListener('click', async (e) => {
    const ed = e.target.closest('[data-tedit]');
    if (ed) { editingTenantId = ed.dataset.tedit; renderTenants(); return; }
    const st = e.target.closest('[data-tstatus]');
    if (!st) return;
    const { error } = await supabase.from('tenants').update({ service_status: st.dataset.tstatus }).eq('id', st.dataset.id);
    if (error) return toast(error.message, 'error');
    toast(st.dataset.tstatus === 'paused' ? 'Organization paused: its learners can no longer open courses.' : 'Organization active.', 'success');
    renderTenants();
  });
  $('tenant-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      name: v('t-name'), slug: v('t-slug').toLowerCase(), street_address: v('t-street'), street_address_2: v('t-street2'),
      city: v('t-city'), state: v('t-state'), zip: v('t-zip'), phone: v('t-phone'), website: v('t-web'),
      training_contact_first_name: v('t-tf'), training_contact_last_name: v('t-tl'), training_contact_email: v('t-te'), training_contact_phone: v('t-tp'),
      technical_contact_first_name: v('t-xf'), technical_contact_last_name: v('t-xl'), technical_contact_email: v('t-xe'), technical_contact_phone: v('t-xp'),
      issue_link: v('t-issue'), billing_method: v('t-billing'), billing_notes: v('t-bnotes') || null,
      leaderboard_enabled: $('t-leader').checked,
    };
    const logo = $('t-logo').files[0];
    if (logo) { const url = await upload(logo, 'logos'); if (url) payload.logo_url = url; }
    const res = editingTenantId ? await supabase.from('tenants').update(payload).eq('id', editingTenantId) : await supabase.from('tenants').insert(payload);
    if (res.error) return toast(res.error.message, 'error');
    toast('Organization saved.', 'success'); editingTenantId = null; renderTenants();
  });
  $('grant-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const { error } = await supabase.from('tenant_course_access').upsert({ tenant_id: v('g-tenant'), course_id: Number(v('g-course')), note: v('g-note') || null, invoice_id: v('g-invoice') ? Number(v('g-invoice')) : null });
    if (error) return toast(error.message, 'error');
    toast('Course unlocked for the organization.', 'success'); renderTenants();
  });
}
