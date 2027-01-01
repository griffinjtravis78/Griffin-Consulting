// Griffin Academy: student portal
import { supabase, checkAuth, signOut, esc, safeUrl, toast, renderLessonBody } from './app.js?v=20261229a';
import { section, tools, wire } from './accordion.js?v=20261231b';
import { openCertificate } from './certificate.js?v=20261229a';
import { isScormRef, ensureScormServer, scormLaunchUrl, installScormApi } from './scorm.js?v=20261229a';
import { celebrate, loadGame, dashboardHtml, leaderboardHtml, quizHtml, mountQuiz, scenarioHtml, mountScenario } from './game.js?v=20261229a';
let stopScorm = null;

let me = null;
let tenants = [];          // organizations this student belongs to
let activeTenant = null;
let courses = [];          // visible courses with lessons
let doneLessons = new Set();
let completions = [];      // student_completions rows
let openCourseId = null;
let unlocked = new Set();   // paid courses unlocked by purchase, code or organization

(async () => {
  me = await checkAuth('student');
  if (!me) return;

  const { data: st } = await supabase.from('student_tenants').select('tenants(*)').eq('user_id', me.id);
  tenants = (st || []).map((r) => r.tenants).filter(Boolean);
  // admins previewing the learner view see the organizations they manage
  if (!tenants.length && (me.role === 'admin' || me.role === 'super_admin')) {
    const { data: managed } = await supabase.from('tenants').select('*').order('name');
    tenants = managed || [];
  }
  if (!tenants.length) {
    document.getElementById('course-library').innerHTML =
      '<div class="ga-card p-6 text-sm">Your account is not assigned to an organization yet. Please contact your training administrator.</div>';
    return;
  }
  const saved = sessionStorage.getItem('ga_active_tenant');
  activeTenant = tenants.find((t) => t.id === saved) || tenants[0];

  const sw = document.getElementById('tenant-switch');
  if (tenants.length > 1) {
    sw.innerHTML = tenants.map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('');
    sw.value = activeTenant.id;
    sw.classList.remove('hidden');
    sw.onchange = () => { sessionStorage.setItem('ga_active_tenant', sw.value); location.reload(); };
  } else {
    document.getElementById('tenant-name').textContent = activeTenant.name;
  }
  const logo = safeUrl(activeTenant.logo_url);
  if (logo) { const img = document.getElementById('tenant-logo'); img.src = logo; img.alt = `${activeTenant.name} logo`; img.classList.remove('hidden'); }
  if (me.first_name) document.getElementById('welcome').textContent = `Welcome back, ${me.first_name}`;

  await loadData();
  renderLibrary();
})();

document.getElementById('signout').onclick = signOut;
document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));

function showTab(name) {
  document.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === name)));
  ['courses', 'transcript', 'profile'].forEach((t) => document.getElementById(`panel-${t}`).classList.toggle('hidden', t !== name));
  if (name === 'transcript') renderTranscript();
  if (name === 'profile') renderProfile();
}

async function loadData() {
  const [{ data: cs, error }, { data: lp }, { data: comp }, { data: enr }, { data: tca }] = await Promise.all([
    supabase.from('courses').select('*, lessons(*)')
      .or(`tenant_id.eq.${activeTenant.id},tenant_id.is.null`).eq('archived', false)
      .order('course_number', { ascending: true }),
    supabase.from('lesson_progress').select('lesson_id').eq('user_id', me.id),
    supabase.from('student_completions').select('*, courses(title, course_number, ceu_credits)').eq('user_id', me.id),
    supabase.from('course_enrollments').select('course_id').eq('user_id', me.id),
    supabase.from('tenant_course_access').select('course_id').eq('tenant_id', activeTenant.id),
  ]);
  unlocked = new Set([...(enr || []), ...(tca || [])].map((r) => r.course_id));
  if (error) { toast('Could not load courses: ' + error.message, 'error'); return; }
  courses = (cs || []).map((c) => ({ ...c, lessons: (c.lessons || []).sort((a, b) => a.lesson_number - b.lesson_number) }));
  doneLessons = new Set((lp || []).map((r) => r.lesson_id));
  completions = comp || [];
}

const isAdminView = () => me.role === 'admin' || me.role === 'super_admin';
const isLocked = (c) => c.price_cents > 0 && !c.tenant_id && !unlocked.has(c.id) && !isAdminView();
const price = (c) => `$${(c.price_cents / 100).toFixed(2)}`;
const isComplete = (cid) => completions.some((c) => c.course_id === cid && c.tenant_id === activeTenant.id);
const progressOf = (c) => {
  if (!c.lessons.length) return 0;
  return Math.round((c.lessons.filter((l) => doneLessons.has(l.id)).length / c.lessons.length) * 100);
};

function groupMeta(list) {
  const done = list.filter((c) => isComplete(c.id)).length;
  const going = list.filter((c) => !isComplete(c.id) && progressOf(c) > 0).length;
  return [`${list.length} course${list.length === 1 ? '' : 's'}`, going ? `${going} in progress` : '', done ? `${done} completed` : ''].filter(Boolean).join(' · ');
}

function renderLibrary() {
  const lib = document.getElementById('course-library');
  if (!courses.length) { lib.innerHTML = '<div class="ga-card p-6 text-sm">No courses are assigned to your organization yet.</div>'; return; }
  const groups = {};
  courses.forEach((c) => { (groups[c.category || 'Courses'] ||= []).push(c); });
  lib.innerHTML = `<div id="game-dash"></div><form id="redeem-form" class="ga-card p-4 flex flex-wrap items-end gap-3">
      <div class="flex-grow min-w-[220px]"><label class="ga-label" for="redeem-code">Have an access code?</label>
        <input id="redeem-code" class="ga-input font-mono uppercase" placeholder="ENTER-CODE" autocomplete="off"></div>
      <button type="submit" class="ga-btn ga-btn-gold">Unlock</button></form>
      <div id="course-groups">${Object.keys(groups).length > 1 ? tools() : ''}` + Object.entries(groups).map(([cat, list]) => section(cat, cat, groupMeta(list), `
      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 pt-2">
        ${list.map((c) => {
          const pct = progressOf(c), done = isComplete(c.id), thumb = safeUrl(c.thumbnail_url);
          return `<button type="button" data-open="${c.id}" class="ga-card ga-card-hover text-left overflow-hidden flex flex-col">
            ${thumb ? `<img src="${esc(thumb)}" alt="" class="w-full h-36 object-cover">` : `<div class="h-2 ga-rule"></div>`}
            <div class="p-5 flex flex-col gap-3 flex-grow">
              <div class="flex items-center gap-2 flex-wrap">
                ${c.course_number ? `<span class="ga-pill ga-pill-gold font-mono">${esc(c.course_number)}</span>` : ''}
                ${isLocked(c) ? `<span class="ga-pill ga-pill-amber">&#128274; ${price(c)}</span>` : done ? '<span class="ga-pill ga-pill-green">Completed</span>' : pct > 0 ? '<span class="ga-pill ga-pill-amber">In progress</span>' : ''}
              </div>
              <h3 class="font-bold text-[#F3E5AB]">${esc(c.title)}</h3>
              ${c.audience ? `<p class="text-xs text-[#E6DCC0]"><span class="font-semibold text-[#C5A059]">Audience:</span> ${esc(c.audience)}</p>` : ''}
              <p class="text-xs text-[#CFC4A6] leading-relaxed flex-grow">${esc(c.description || '')}</p>
              <div>
                <div class="flex justify-between text-[11px] text-[#B9AE90] mb-1"><span>${isLocked(c) ? 'Locked' : `${c.lessons.length} lessons`}</span><span>${pct}%</span></div>
                <div class="h-1.5 rounded bg-[#2A2419]" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Progress">
                  <div class="h-1.5 rounded bg-[#D4AF37]" style="width:${pct}%"></div></div>
              </div>
            </div>
          </button>`;
        }).join('')}
      </div>`)).join('') + '</div>';
  const cats = Object.keys(groups);
  const active = new Set(courses.filter((c) => !isComplete(c.id) && progressOf(c) > 0).map((c) => c.category || 'Courses'));
  // First visit: open categories with courses in progress, or the first category if none are.
  wire(document.getElementById('course-groups'), `ga-acc-lib-${me.id}`, (cat) => (active.size ? active.has(cat) : cat === cats[0]) || cats.length === 1);
  lib.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => openCourse(Number(b.dataset.open))));
  refreshDashboard();
  document.getElementById('redeem-form').addEventListener('submit', (e) => { e.preventDefault(); redeem(document.getElementById('redeem-code').value); });
}

async function refreshDashboard() {
  const box = document.getElementById('game-dash');
  if (!box) return;
  const [g, lb] = await Promise.all([loadGame(me.id), leaderboardHtml(activeTenant)]);
  box.innerHTML = dashboardHtml(g, lb);
}

async function redeem(code) {
  code = String(code || '').trim();
  if (!code) return toast('Enter your access code.', 'error');
  const { data, error } = await supabase.rpc('redeem_access_code', { p_code: code });
  if (error) return toast(error.message, 'error');
  toast(data.granted ? `Code accepted: ${data.granted} course${data.granted === 1 ? '' : 's'} unlocked.` : 'Code accepted. You already had access to these courses.', 'success');
  await loadData();
  if (openCourseId && !document.getElementById('course-view').classList.contains('hidden')) openCourse(openCourseId); else renderLibrary();
}

function lockedView(c) {
  return `<button type="button" id="back-lib" class="ga-btn ga-btn-ghost mb-5">&larr; All courses</button>
    <div class="ga-card p-8 max-w-2xl space-y-5">
      ${c.course_number ? `<span class="ga-pill ga-pill-gold font-mono">${esc(c.course_number)}</span>` : ''}
      <h2 class="text-2xl font-bold text-[#F3E5AB]">${esc(c.title)}</h2>
      ${c.audience ? `<p class="text-sm text-[#E6DCC0]"><span class="font-semibold text-[#C5A059]">Audience:</span> ${esc(c.audience)}</p>` : ''}
      <p class="text-sm text-[#CFC4A6] leading-relaxed">${esc(c.description || '')}</p>
      <p class="text-3xl font-bold ga-gold-text">${price(c)}</p>
      <div class="flex flex-wrap gap-3">
        <button type="button" class="ga-btn ga-btn-gold" disabled title="Card payments are coming soon">Buy with card (coming soon)</button>
      </div>
      <form id="unlock-form" class="border-t border-[#2E2A22] pt-5 flex flex-wrap items-end gap-3">
        <div class="flex-grow min-w-[220px]"><label class="ga-label" for="unlock-code">Your organization gave you a code? Enter it here.</label>
          <input id="unlock-code" class="ga-input font-mono uppercase" autocomplete="off"></div>
        <button type="submit" class="ga-btn ga-btn-ghost">Unlock with code</button></form>
    </div>`;
}

function openCourse(id, lessonId) {
  const c = courses.find((x) => x.id === id);
  if (!c) return;
  openCourseId = id;
  document.getElementById('course-library').classList.add('hidden');
  const view = document.getElementById('course-view');
  view.classList.remove('hidden');
  if (isLocked(c)) {
    view.innerHTML = lockedView(c);
    document.getElementById('back-lib').onclick = () => { view.classList.add('hidden'); document.getElementById('course-library').classList.remove('hidden'); renderLibrary(); };
    document.getElementById('unlock-form').addEventListener('submit', (e) => { e.preventDefault(); redeem(document.getElementById('unlock-code').value); });
    return;
  }
  const current = c.lessons.find((l) => l.id === lessonId) || c.lessons.find((l) => !doneLessons.has(l.id)) || c.lessons[0];
  const pct = progressOf(c), done = isComplete(c.id);
  const allDone = c.lessons.length > 0 && c.lessons.every((l) => doneLessons.has(l.id));

  view.innerHTML = `
    <button type="button" id="back-lib" class="ga-btn ga-btn-ghost mb-5">&larr; All courses</button>
    <div class="grid grid-cols-1 lg:grid-cols-[300px_minmax(0,1fr)] gap-6">
      <nav aria-label="Lessons in this course" class="ga-card p-5 space-y-4 h-fit">
        <div>
          ${c.course_number ? `<span class="ga-pill ga-pill-gold font-mono">${esc(c.course_number)}</span>` : ''}
          <h2 class="mt-2 text-lg font-bold text-[#F3E5AB]">${esc(c.title)}</h2>
          ${c.audience ? `<p class="text-xs text-[#E6DCC0] mt-1"><span class="font-semibold text-[#C5A059]">Audience:</span> ${esc(c.audience)}</p>` : ''}
          <p class="text-xs text-[#B9AE90] mt-1">${pct}% complete${Number(c.ceu_credits) > 0 ? ` · ${esc(c.ceu_credits)} CEUs` : ''}</p>
        </div>
        <ol class="space-y-1">
          ${c.lessons.map((l) => `<li><button type="button" data-lesson="${l.id}" class="w-full text-left px-3 py-2 rounded-lg text-sm flex gap-2 items-start ${current && l.id === current.id ? 'bg-[#2A2419] text-[#F3E5AB]' : 'text-[#CFC4A6] hover:bg-[#1E1B15]'}">
            <span aria-hidden="true" class="mt-0.5 ${doneLessons.has(l.id) ? 'text-emerald-400' : 'text-[#6E6450]'}">${doneLessons.has(l.id) ? '&#10003;' : '&#9675;'}</span>
            <span>${esc(l.lesson_number)}. ${esc(l.title)}<span class="sr-only">${doneLessons.has(l.id) ? ' (done)' : ''}</span></span></button></li>`).join('')}
        </ol>
        <div class="border-t border-[#2E2A22] pt-4 space-y-2">
          ${done
            ? `<p class="text-xs text-emerald-300">Course completed.</p><button type="button" id="cert-btn" class="ga-btn ga-btn-gold w-full">View certificate</button>`
            : `<button type="button" id="complete-btn" class="ga-btn ga-btn-gold w-full" ${allDone ? '' : 'disabled'}>Complete course</button>
               <p class="text-[11px] text-[#B9AE90]">${allDone ? 'All lessons done. Complete the course to earn your certificate.' : 'Finish every lesson to unlock completion.'}</p>`}
        </div>
      </nav>
      <article id="lesson-pane" class="ga-card p-6 md:p-8 min-w-0">${current ? lessonHtml(current) : '<p class="text-sm">This course has no lessons yet.</p>'}</article>
    </div>`;

  document.getElementById('back-lib').onclick = () => { if (stopScorm) { stopScorm(); stopScorm = null; } view.classList.add('hidden'); document.getElementById('course-library').classList.remove('hidden'); renderLibrary(); };
  view.querySelectorAll('[data-lesson]').forEach((b) => b.addEventListener('click', () => openCourse(id, Number(b.dataset.lesson))));
  document.getElementById('cert-btn')?.addEventListener('click', () => certificateFor(c));
  document.getElementById('complete-btn')?.addEventListener('click', () => completeCourse(c));
  document.getElementById('lesson-done')?.addEventListener('click', () => markLesson(c, current));
  if (stopScorm) { stopScorm(); stopScorm = null; }
  if (current && isScormRef(current.content_url)) startScorm(c, current);
  const finishInteractive = () => {
    doneLessons.add(current.id);
    const next = c.lessons.find((x) => !doneLessons.has(x.id));
    const pane = document.getElementById('lesson-pane');
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'ga-btn ga-btn-gold mt-6';
    btn.textContent = next ? 'Continue to next lesson' : 'Back to course overview';
    btn.onclick = () => openCourse(c.id, next ? next.id : current.id);
    pane.appendChild(btn);
  };
  if (current?.lesson_type === 'quiz') mountQuiz(current, finishInteractive);
  if (current?.lesson_type === 'scenario') mountScenario(current, finishInteractive);
  view.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function lessonHtml(l) {
  const url = safeUrl(l.content_url);
  let media = '';
  if (l.lesson_type === 'quiz') media = quizHtml(l);
  else if (l.lesson_type === 'scenario') media = scenarioHtml();
  else if (l.lesson_type === 'text') media = `<div class="ga-prose">${renderLessonBody(l.body)}</div>`;
  else if (isScormRef(l.content_url)) media = `<div id="scorm-status" class="text-xs text-[#B9AE90] mb-2" role="status">Loading course player…</div>
      <iframe id="scorm-frame" title="${esc(l.title)}" class="w-full h-[640px] rounded-lg bg-white border-0" allow="fullscreen; autoplay"></iframe>`;
  else if (l.lesson_type === 'video' && url) {
    const cap = safeUrl(l.captions_url);
    media = `<video controls preload="metadata" class="w-full rounded-lg border border-[#2E2A22]" src="${esc(url)}" ${cap ? 'crossorigin="anonymous"' : ''}>
        ${cap ? `<track kind="captions" srclang="en" label="English" src="${esc(cap)}" default>` : ''}
        Your browser can't play this video. <a href="${esc(url)}">Download it</a>.</video>
      ${l.body ? `<details class="mt-5" open><summary class="cursor-pointer text-sm font-semibold text-[#E6C97A]">Transcript</summary><div class="ga-prose mt-3">${renderLessonBody(l.body)}</div></details>` : ''}`;
  }
  else if (url) media = `<div class="flex justify-end mb-2"><a class="text-xs text-[#E6C97A] underline" href="${esc(url)}" target="_blank" rel="noopener">Open in a new window &#8599;</a></div>
      <iframe title="${esc(l.title)}" src="${esc(url)}" class="w-full h-[560px] rounded-lg bg-white border-0"></iframe>${l.body ? `<div class="ga-prose mt-5">${renderLessonBody(l.body)}</div>` : ''}`;
  else media = '<p class="text-sm text-[#B9AE90]">This lesson has no content yet.</p>';
  const done = doneLessons.has(l.id);
  return `<p class="text-xs font-semibold tracking-[.2em] uppercase text-[#C5A059]">Lesson ${esc(l.lesson_number)}</p>
    <h2 class="text-2xl font-bold text-[#F3E5AB] mt-1 mb-4">${esc(l.title)}</h2>
    <p class="ga-notice mb-6">General education only: not legal, HR or other professional advice. Follow your organization's policies. <a href="./legal.html#disclaimers" target="_blank" rel="noopener">Disclaimers</a>${l.ai_generated ? ` · <strong class="text-[#F3E5AB]">AI disclosure:</strong> this lesson's narration voice is computer-generated. <a href="./legal.html#ai" target="_blank" rel="noopener">Learn more</a>` : ''}</p>
    ${media}
    <div class="border-t border-[#2E2A22] mt-8 pt-5 flex justify-end">
      ${done ? '<span class="ga-pill ga-pill-green">Lesson done</span>'
        : isScormRef(l.content_url) ? '<span class="text-xs text-[#B9AE90]">This lesson completes itself when you finish the module.</span>'
        : l.lesson_type === 'quiz' ? '<span class="text-xs text-[#B9AE90]">Pass the knowledge check to complete this lesson.</span>'
        : l.lesson_type === 'scenario' ? '<span class="text-xs text-[#B9AE90]">Reach any ending to complete this lesson. Find the best path for bonus XP.</span>'
        : '<button type="button" id="lesson-done" class="ga-btn ga-btn-gold">Mark lesson done &amp; continue</button>'}
    </div>`;
}

async function startScorm(c, l) {
  const status = document.getElementById('scorm-status');
  try {
    await ensureScormServer();
    stopScorm = await installScormApi({
      userId: me.id, lessonId: l.id,
      onComplete: async () => {
        if (doneLessons.has(l.id)) return;
        await supabase.from('lesson_progress').upsert({ user_id: me.id, lesson_id: l.id }, { ignoreDuplicates: true });
        doneLessons.add(l.id);
        toast('Module complete. Nice work.', 'success');
        if (status) status.textContent = 'Module complete. Choose the next lesson when you are ready.';
      },
    });
    document.getElementById('scorm-frame').src = scormLaunchUrl(l.content_url);
    if (status) status.textContent = 'Your progress saves automatically.';
  } catch (e) {
    if (status) status.textContent = e.message;
  }
}

async function markLesson(c, l) {
  const { error } = await supabase.from('lesson_progress').upsert({ user_id: me.id, lesson_id: l.id }, { ignoreDuplicates: true });
  if (error) return toast('Could not save progress: ' + error.message, 'error');
  doneLessons.add(l.id);
  celebrate(10, 'Lesson complete');
  const next = c.lessons.find((x) => !doneLessons.has(x.id));
  openCourse(c.id, next ? next.id : l.id);
}

async function completeCourse(c) {
  const { error } = await supabase.from('student_completions').insert({ user_id: me.id, course_id: c.id, tenant_id: activeTenant.id });
  if (error) return toast('Could not record completion: ' + error.message, 'error');
  await loadData();
  celebrate(50, 'Course complete! Certificate unlocked');
  openCourse(c.id);
}

function certificateFor(c) {
  const comp = completions.find((x) => x.course_id === c.id && x.tenant_id === activeTenant.id);
  openCertificate({
    name: `${me.first_name || ''} ${me.last_name || ''}`.trim() || me.email,
    course: c.title, courseNumber: c.course_number, ceus: c.ceu_credits,
    organization: activeTenant.name, date: comp?.completed_at, certId: comp ? `GA-${comp.id}` : '',
  });
}

function renderTranscript() {
  const el = document.getElementById('panel-transcript');
  const rows = completions.filter((c) => c.tenant_id === activeTenant.id);
  el.innerHTML = `<div class="ga-card p-6 space-y-4">
    <h1 class="text-xl font-bold text-[#F3E5AB]">Training transcript</h1>
    <p class="text-xs text-[#B9AE90]">${esc(activeTenant.name)}</p>
    ${rows.length ? `<div class="overflow-x-auto"><table class="ga-table"><thead><tr><th scope="col">Course</th><th scope="col">Completed</th><th scope="col">CEUs</th><th scope="col"><span class="sr-only">Certificate</span></th></tr></thead><tbody>
      ${rows.map((r) => `<tr><td>${esc(r.courses?.course_number || '')} ${esc(r.courses?.title || '')}</td><td>${esc(new Date(r.completed_at).toLocaleDateString())}</td><td>${esc(r.courses?.ceu_credits || 0)}</td>
        <td class="text-right"><button type="button" class="ga-btn ga-btn-ghost" data-cert="${r.course_id}">Certificate</button></td></tr>`).join('')}
    </tbody></table></div>` : '<p class="text-sm text-[#CFC4A6]">No completed courses yet.</p>'}
  </div>`;
  el.querySelectorAll('[data-cert]').forEach((b) => b.addEventListener('click', () => {
    const c = courses.find((x) => x.id === Number(b.dataset.cert));
    if (c) certificateFor(c);
  }));
}

function renderProfile() {
  const el = document.getElementById('panel-profile');
  const locked = (label, v) => `<label class="ga-label">${label} <span class="text-[#B9AE90] font-normal">(set by your administrator)</span><input class="ga-input mt-1" disabled value="${esc(v)}"></label>`;
  el.innerHTML = `<form id="profile-form" class="ga-card p-6 space-y-4 max-w-2xl">
    <h1 class="text-xl font-bold text-[#F3E5AB]">My profile</h1>
    <div class="grid sm:grid-cols-2 gap-4">${locked('First name', me.first_name)}${locked('Last name', me.last_name)}${locked('Email', me.email)}${locked('Employee / student ID', me.unique_identifier)}</div>
    <div class="grid sm:grid-cols-2 gap-4">
      <div><label class="ga-label" for="p-dept">Department</label><input id="p-dept" class="ga-input" value="${esc(me.department)}"></div>
      <div><label class="ga-label" for="p-div">Division</label><input id="p-div" class="ga-input" value="${esc(me.division)}"></div>
      <div><label class="ga-label" for="p-phone">Phone</label><input id="p-phone" class="ga-input" type="tel" value="${esc(me.phone)}"></div>
    </div>
    <button type="submit" class="ga-btn ga-btn-gold">Save changes</button>
  </form>`;
  document.getElementById('profile-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = { department: val('p-dept'), division: val('p-div'), phone: val('p-phone') };
    const { error } = await supabase.from('profiles').update(payload).eq('id', me.id);
    if (error) return toast(error.message, 'error');
    Object.assign(me, payload);
    toast('Profile saved.', 'success');
  });
}
const val = (id) => document.getElementById(id).value.trim();
