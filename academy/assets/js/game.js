// Griffin Academy: knowledge checks, branching scenarios, XP, levels, badges and leaderboards
import { supabase, esc, toast } from './app.js?v=20261211a';

export const LEVELS = [
  { name: 'Recruit', xp: 0 }, { name: 'Fledgling', xp: 100 }, { name: 'Talon', xp: 250 }, { name: 'Wingbearer', xp: 500 },
  { name: 'Sentinel', xp: 900 }, { name: 'Vanguard', xp: 1400 }, { name: 'Griffin', xp: 2000 },
];
export function levelFor(xp) {
  let i = 0;
  while (i + 1 < LEVELS.length && xp >= LEVELS[i + 1].xp) i++;
  const next = LEVELS[i + 1];
  return { index: i + 1, name: LEVELS[i].name, xp, floor: LEVELS[i].xp, next: next ? next.xp : null, nextName: next ? next.name : null };
}

const BADGE_GLYPH = { first_flight: 'wing', sharp_eyes: 'eye', wise_choice: 'heart', course_finisher: 'check', bundle_master: 'crown', streak_3: 'flame', streak_7: 'flame2' };
function glyph(kind) {
  const p = {
    wing: 'M6 18c4-1 7-4 9-9 1 4 0 8-3 11M8 16c2-2 4-4 5-7',
    eye: 'M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6zm9 3a3 3 0 100-6 3 3 0 000 6z',
    heart: 'M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z',
    check: 'M5 12.5l4.5 4.5L19 7',
    crown: 'M4 17h16M5 17l-1-9 5 4 3-6 3 6 5-4-1 9',
    flame: 'M12 21c3.5 0 6-2.5 6-6 0-4-3-6-4-9-1 3-3 4-4 6-1-1-1.5-2-1.5-3C7 11 6 13 6 15c0 3.5 2.5 6 6 6z',
    flame2: 'M12 21c3.5 0 6-2.5 6-6 0-4-3-6-4-9-1 3-3 4-4 6-1-1-1.5-2-1.5-3C7 11 6 13 6 15c0 3.5 2.5 6 6 6zM12 18a2 2 0 01-2-2c0-1.5 2-3 2-3s2 1.5 2 3a2 2 0 01-2 2z',
  }[kind] || 'M12 4l2.5 5 5.5.8-4 3.9.9 5.5L12 16.6 7.1 19.2l.9-5.5-4-3.9L9.5 9z';
  return `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${p}"/></svg>`;
}

// ---------------------------------------------------------------- progress dashboard
export async function loadGame(userId) {
  const [{ data: xp }, { data: mine }, { data: all }] = await Promise.all([
    supabase.from('xp_events').select('points, created_at').eq('user_id', userId),
    supabase.from('user_badges').select('badge_code, detail, earned_at').eq('user_id', userId),
    supabase.from('badges').select('*').order('sort'),
  ]);
  const total = (xp || []).reduce((n, e) => n + e.points, 0);
  const days = [...new Set((xp || []).map((e) => new Date(e.created_at).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' })))].sort();
  // current streak: consecutive days ending today or yesterday
  let streak = 0;
  const day = (d) => new Date(d + 'T12:00:00');
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
  if (days.length && (today === days[days.length - 1] || (day(today) - day(days[days.length - 1])) / 864e5 === 1)) {
    streak = 1;
    for (let i = days.length - 1; i > 0 && (day(days[i]) - day(days[i - 1])) / 864e5 === 1; i--) streak++;
  }
  return { total, streak, level: levelFor(total), earned: mine || [], badges: all || [] };
}

export function dashboardHtml(g, leaderboardHtml = '') {
  const lv = g.level;
  const pct = lv.next ? Math.round(((lv.xp - lv.floor) / (lv.next - lv.floor)) * 100) : 100;
  const earned = new Map(g.earned.map((b) => [b.badge_code, b]));
  return `<section aria-labelledby="progress-h" class="ga-card p-5 md:p-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
    <div class="space-y-3">
      <h2 id="progress-h" class="text-sm font-bold tracking-[.2em] uppercase text-[#C5A059]">Your progress</h2>
      <div class="flex items-end gap-4 flex-wrap">
        <p class="text-4xl font-extrabold ga-gold-text leading-none">${lv.xp.toLocaleString()} <span class="text-base font-bold text-[#E6C97A]">XP</span></p>
        <p class="text-sm text-[#F3E5AB] font-semibold">Level ${lv.index} · ${esc(lv.name)}</p>
        <p class="text-sm text-[#CFC4A6]">${g.streak > 0 ? `${g.streak}-day streak` : 'Start a streak today'}</p>
      </div>
      <div class="h-2.5 rounded bg-[#2A2419]" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"
        aria-label="${lv.next ? `Progress to level ${lv.index + 1}, ${esc(lv.nextName)}` : 'Top level reached'}">
        <div class="h-2.5 rounded" style="width:${pct}%;background:linear-gradient(90deg,#9A732C,#D4AF37)"></div></div>
      <p class="text-xs text-[#B9AE90]">${lv.next ? `${(lv.next - lv.xp).toLocaleString()} XP to ${esc(lv.nextName)}.` : 'You reached the top level: Griffin.'}
        Earn XP by finishing lessons (10), scenarios (up to 40), knowledge checks (20, plus 10 for a perfect score) and courses (50).</p>
    </div>
    <div>
      <h2 class="text-sm font-bold tracking-[.2em] uppercase text-[#C5A059] mb-3">Badges</h2>
      <ul class="grid grid-cols-4 sm:grid-cols-7 gap-2">${g.badges.map((b) => {
        const e = earned.get(b.code);
        return `<li class="flex flex-col items-center text-center gap-1" title="${esc(b.description)}">
          <span class="w-11 h-11 rounded-full flex items-center justify-center border ${e ? 'border-[#D4AF37] text-[#F3E5AB] bg-[#2A2419]' : 'border-[#3A3426] text-[#6E6450]'}">${glyph(BADGE_GLYPH[b.code])}</span>
          <span class="text-[10px] leading-tight ${e ? 'text-[#F3E5AB]' : 'text-[#9C927A]'}">${esc(b.name)}<span class="sr-only">: ${esc(b.description)}. ${e ? 'Earned' : 'Not earned yet'}.</span></span></li>`;
      }).join('')}</ul>
    </div>
    ${leaderboardHtml}
  </section>`;
}

export async function leaderboardHtml(tenant) {
  if (!tenant?.leaderboard_enabled) return '';
  const { data } = await supabase.rpc('leaderboard', { p_tenant: tenant.id });
  if (!data?.length) return '';
  return `<div class="lg:col-span-2"><h2 class="text-sm font-bold tracking-[.2em] uppercase text-[#C5A059] mb-2">${esc(tenant.name)} leaderboard</h2>
    <ol class="grid sm:grid-cols-2 lg:grid-cols-5 gap-2">${data.map((r) => `<li class="rounded-lg px-3 py-2 text-sm ${r.is_me ? 'bg-[#2A2419] border border-[#C5A059]' : 'bg-[#121212] border border-[#2E2A22]'}">
      <span class="font-bold text-[#E6C97A]">#${r.rank}</span> <span class="text-[#F3E5AB]">${esc(r.name)}${r.is_me ? ' (you)' : ''}</span>
      <span class="block text-xs text-[#CFC4A6]">${r.xp.toLocaleString()} XP</span></li>`).join('')}</ol></div>`;
}

// XP celebration
export function celebrate(points, label) {
  if (!points) return;
  const el = document.createElement('div');
  el.className = 'ga-xp-pop';
  el.setAttribute('role', 'status');
  el.innerHTML = `<span class="ga-xp-num">+${points} XP</span><span class="ga-xp-label">${esc(label)}</span>`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

// ---------------------------------------------------------------- knowledge check
export function quizHtml(l) {
  const qs = l.interactive?.questions || [];
  return `<form id="quiz-form" class="space-y-6" novalidate>
    <p class="text-sm text-[#CFC4A6]">${qs.length} questions · passing score ${l.pass_score}% · you can retake it</p>
    ${qs.map((q, i) => `<fieldset class="ga-card p-5" id="q-${i}">
      <legend class="px-1 font-semibold text-[#F3E5AB]">${i + 1}. ${esc(q.q)}</legend>
      <div class="mt-3 space-y-2">${q.options.map((o, j) => `<label class="ga-option"><input type="radio" name="q${i}" value="${j}" class="accent-[#D4AF37] w-4 h-4"> <span>${esc(o)}</span></label>`).join('')}</div>
      <div class="ga-feedback mt-3 text-sm hidden" id="fb-${i}" aria-live="polite"></div>
    </fieldset>`).join('')}
    <div class="flex flex-wrap items-center gap-3"><button type="submit" class="ga-btn ga-btn-gold">Check my answers</button>
      <p id="quiz-result" class="text-sm font-semibold" role="status" aria-live="polite"></p></div>
  </form>`;
}

export function mountQuiz(l, onPassed) {
  const form = document.getElementById('quiz-form');
  if (!form) return;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const n = l.interactive.questions.length;
    const answers = Array.from({ length: n }, (_, i) => {
      const v = form.querySelector(`input[name="q${i}"]:checked`);
      return v ? Number(v.value) : null;
    });
    const missing = answers.findIndex((a) => a === null);
    if (missing >= 0) {
      document.getElementById('quiz-result').textContent = `Please answer question ${missing + 1}.`;
      form.querySelector(`input[name="q${missing}"]`).focus();
      return;
    }
    const btn = e.submitter; btn.disabled = true;
    const { data, error } = await supabase.rpc('grade_quiz', { p_lesson: l.id, p_answers: answers });
    btn.disabled = false;
    if (error) return toast(error.message, 'error');
    data.results.forEach((r, i) => {
      const fb = document.getElementById(`fb-${i}`);
      fb.classList.remove('hidden');
      fb.className = `ga-feedback mt-3 text-sm ${r.correct ? 'ga-fb-good' : 'ga-fb-bad'}`;
      fb.innerHTML = `<strong>${r.correct ? 'Correct.' : `Not quite. The answer is: ${esc(l.interactive.questions[i].options[r.answer])}.`}</strong> ${esc(r.explain || '')}`;
    });
    const res = document.getElementById('quiz-result');
    res.innerHTML = data.passed
      ? `<span class="text-emerald-300">You scored ${data.score}%. Passed!</span>`
      : `<span class="text-amber-200">You scored ${data.score}%. You need ${data.pass_score}% to pass. Review the explanations and try again.</span>`;
    res.focus?.();
    if (data.passed) {
      celebrate(20 + (data.score === 100 ? 10 : 0), data.score === 100 ? 'Perfect score!' : 'Knowledge check passed');
      onPassed?.(data);
    }
  });
}

// ---------------------------------------------------------------- branching scenario
export function scenarioHtml() {
  return `<div id="scenario" class="space-y-5">
    <div class="flex items-center justify-between flex-wrap gap-2 text-xs text-[#CFC4A6]">
      <span>Choose what you would do. Each choice changes the story.</span>
      <span>Points: <strong id="scn-points" class="text-[#F3E5AB]">0</strong></span></div>
    <div id="scn-stage" aria-live="polite"></div>
  </div>`;
}

export function mountScenario(l, onDone) {
  const g = l.interactive;
  if (!g?.nodes) return;
  const stage = document.getElementById('scn-stage');
  const path = [];
  let points = 0;
  const lineHtml = (ln) => ln.speaker
    ? `<div class="ga-bubble"><span class="ga-speaker">${esc(ln.speaker)}</span><p>${esc(ln.text)}</p></div>`
    : `<p class="text-[#E8E1CB] leading-relaxed">${esc(ln.text)}</p>`;

  function show(id, feedback) {
    const node = g.nodes[id];
    const end = !node.choices?.length;
    const best = end && g.max_points > 0 && points >= g.max_points;
    stage.innerHTML = `
      ${feedback ? `<div class="ga-feedback ${feedback.points > 0 ? 'ga-fb-good' : 'ga-fb-bad'} text-sm mb-4"><strong>${feedback.points > 0 ? `+${feedback.points} points.` : 'No points.'}</strong> ${esc(feedback.text)}</div>` : ''}
      <div class="ga-scene space-y-3">${node.lines.map(lineHtml).join('')}</div>
      ${end ? `<div class="ga-card p-5 mt-4 space-y-3">
          <p class="font-bold text-[#F3E5AB]">${best ? 'Best outcome! You found the strongest path.' : 'Scenario complete.'} You earned ${points} of ${g.max_points} possible points.</p>
          <div class="flex flex-wrap gap-2"><button type="button" id="scn-retry" class="ga-btn ga-btn-ghost">Try a different path</button></div></div>`
        : `<div class="mt-4 grid gap-2" role="group" aria-label="Your choices">${node.choices.map((c, i) => `<button type="button" class="ga-choice" data-choice="${i}">${esc(c.text)}</button>`).join('')}</div>`}`;
    stage.querySelector('h3, .ga-scene')?.setAttribute('tabindex', '-1');
    if (feedback) stage.querySelector('.ga-scene').focus();
    document.getElementById('scn-points').textContent = points;
    stage.querySelectorAll('[data-choice]').forEach((b) => b.addEventListener('click', () => {
      const c = node.choices[Number(b.dataset.choice)];
      path.push(Number(b.dataset.choice));
      points += c.points || 0;
      show(c.next, { points: c.points || 0, text: c.feedback });
    }));
    if (end) {
      document.getElementById('scn-retry').onclick = () => { path.length = 0; points = 0; show(g.start); };
      supabase.rpc('complete_scenario', { p_lesson: l.id, p_path: path }).then(({ data, error }) => {
        if (error) return toast(error.message, 'error');
        celebrate(data.points, data.points >= data.max_points ? 'Best path found!' : 'Scenario complete');
        onDone?.(data);
      });
    }
  }
  show(g.start);
}

// ---------------------------------------------------------------- authoring (admin): markup -> data
export function parseQuiz(src) {
  const questions = [], key = [];
  let pass = 80;
  for (const raw of src.split('\n')) {
    const line = raw.trim();
    if (line.startsWith('pass:')) pass = Number(line.slice(5)) || 80;
    else if (line.startsWith('Q:')) { questions.push({ q: line.slice(2).trim(), options: [] }); key.push({ correct: null, explain: '' }); }
    else if ((line.startsWith('- ') || line.startsWith('* ')) && questions.length) {
      if (line.startsWith('* ')) key[key.length - 1].correct = questions[questions.length - 1].options.length;
      questions[questions.length - 1].options.push(line.slice(2).trim());
    } else if (line.startsWith('?') && key.length) key[key.length - 1].explain = line.slice(1).trim();
  }
  if (!questions.length) throw new Error('Add at least one question starting with "Q:".');
  key.forEach((k, i) => {
    if (k.correct === null) throw new Error(`Question ${i + 1} needs a correct answer marked with "* ".`);
    if (questions[i].options.length < 2) throw new Error(`Question ${i + 1} needs at least two options.`);
  });
  return { interactive: { questions }, key, pass };
}

export function parseScenario(src) {
  const nodes = {}, order = [];
  let cur = null;
  for (const raw of src.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('@')) { cur = line.slice(1).trim(); nodes[cur] = { lines: [], choices: [] }; order.push(cur); }
    else if (line.startsWith('+ ') && cur) {
      const [text, rest = ''] = line.slice(2).split('->');
      const [next = '', pts = '', ...fb] = rest.split('|').map((x) => x.trim());
      nodes[cur].choices.push({ text: text.trim(), next, points: Number(pts) || 0, feedback: fb.join('|').trim() });
    } else if (cur) {
      const m = line.match(/^([A-Z][A-Za-z .'-]{0,30}):\s+(.*)$/);
      nodes[cur].lines.push(m ? { speaker: m[1], text: m[2] } : { speaker: null, text: line });
    }
  }
  if (!order.length) throw new Error('Start the scenario with a node name, like "@start".');
  for (const [n, node] of Object.entries(nodes)) {
    for (const c of node.choices) if (!nodes[c.next]) throw new Error(`A choice in @${n} goes to @${c.next}, which doesn't exist.`);
  }
  const best = (n, seen = []) => (seen.includes(n) || !nodes[n].choices.length ? 0
    : Math.max(...nodes[n].choices.map((c) => c.points + best(c.next, [...seen, n]))));
  return { interactive: { start: order[0], max_points: best(order[0]), nodes } };
}
