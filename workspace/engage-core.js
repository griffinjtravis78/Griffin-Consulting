// Engagement logic shared by the Workspace and the client portal: task kinds, progress, forecast and health.

export const STEP_STATUSES = ['Not started', 'In progress', 'Waiting on client', 'Blocked', 'Done', 'Not applicable'];
export const PRIORITIES = ['Critical', 'High', 'Medium', 'Low'];
export const EFFORTS = [['XS', 'XS (under 2 hours)'], ['S', 'S (2 to 8 hours)'], ['M', 'M (8 to 24 hours)'], ['L', 'L (24 to 40 hours)'], ['XL', 'XL (over 40 hours)']];
export const EFFORT_HOURS = { XS: 1, S: 5, M: 16, L: 32, XL: 48 };
export const PHASE_NAMES = ['Kickoff', 'Analyze', 'Design', 'Develop', 'Implement', 'Evaluate and sustain'];

// task kinds: their own statuses, fields and drafting area. Statuses in `done` count as finished.
export const ITEM_KINDS = {
  communication: { label: 'Communication', plural: 'Communications', when: 'Expected send date', ended: 'Sent on',
    statuses: ['Drafting', 'In review', 'Approved', 'Scheduled', 'Sent', 'Cancelled'], draft: 'Message: subject and body',
    fields: ['Communication type|Announcement email/Sponsor message/Manager talking points/FAQ/Town hall or huddle script/Intranet post/Reminder text/Survey invitation/Newsletter item', 'Audience', 'To (recipients or list)', 'Channel|Email/Intranet/Town hall/Team huddle/Text message/Video/Newsletter/Letter/Other', 'Sender', 'Approver',
      'Purpose|long', 'Lewin phase|Unfreeze/Change/Refreeze', 'Kotter step|1. Urgency/2. Coalition/3. Vision/4. Communicate/5. Remove barriers/6. Quick wins/7. Sustain/8. Anchor'] },
  material: { label: 'Training material', plural: 'Training materials', when: 'Due date', ended: 'Finished on',
    statuses: ['Not started', 'Drafting', 'SME review', 'Client review', 'Revising', 'Approved', 'Published', 'Not applicable'], draft: 'Design brief, outline and script notes',
    fields: ['Material type|eLearning/Video/Job aid/Facilitator guide/Participant guide/Slide deck/Assessment/Quick-reference card/Simulation/Infographic/Other', 'Format or tool|Articulate Storyline/Articulate Rise/Video/PDF/Word/PowerPoint/Canva/Other',
      'Audience', 'Objectives served (D1)|long', 'Duration in minutes|num', 'Version', 'SME', 'LMS location or course code', 'SCORM version|SCORM 1.2/SCORM 2004/xAPI/Not applicable', 'Accessibility check (V5)|Not started/Passed/Failed'] },
  session: { label: 'Session', plural: 'Sessions', when: 'Session date', ended: 'Held on',
    statuses: ['Planned', 'Scheduled', 'Held', 'Cancelled'], draft: 'Agenda and notes',
    fields: ['Session type|Training class/Workshop/Kickoff/Steering committee/Working session/Train-the-trainer/Listening session/Other', 'Time', 'Location or link', 'Facilitator', 'Audience',
      'Capacity|num', 'Registered|num', 'Attended|num', 'Average L1 score (0-100)|num', 'Average L2 gain (0-100)|num', 'Materials used'] },
  survey: { label: 'Survey', plural: 'Surveys', when: 'Send date', ended: 'Closed on',
    statuses: ['Drafting', 'Open', 'Closed', 'Cancelled'], draft: 'Questions and results summary',
    fields: ['Survey type|ADKAR/L1 reaction/L2 test/Bridges pulse/Stakeholder pulse/Other', 'Audience', 'Invited|num', 'Responses|num', 'Closes on|date', 'Link'] },
  task: { label: 'Task', plural: 'Tasks', when: 'Due date', ended: 'Finished on',
    statuses: ['Not started', 'In progress', 'Waiting on client', 'Blocked', 'Done', 'Not applicable'], draft: 'Notes', fields: [] },
};
export const DONE = ['Done', 'Sent', 'Published', 'Held', 'Closed', 'Not applicable', 'Cancelled'];

const D = (s) => Date.parse(s + 'T00:00:00Z') / 864e5;
const iso = (n) => new Date(Math.round(n) * 864e5).toISOString().slice(0, 10);
const closed = (s) => ['Done', 'Not applicable'].includes(s.status);

export const stepLate = (s, today) => !closed(s) && s.kind !== 'ongoing' && s.plan_end && s.plan_end < today;
export const itemLate = (i, today) => !i.done && i.plan_end && i.plan_end < today;

// a step's estimate is its own, or its tasks' when they add up to more
export function stepEstimate(s, items) {
  const mine = items.filter((i) => i.step_id === s.id && i.status !== 'Not applicable' && i.status !== 'Cancelled');
  return Math.max(Number(s.est_hours) || 0, mine.reduce((a, i) => a + Number(i.est_hours || 0), 0));
}

export function metrics(e, steps, items, today) {
  const work = steps.filter((s) => s.kind !== 'ongoing' && s.status !== 'Not applicable');
  const est = (s) => stepEstimate(s, items);
  const totalEst = steps.filter((s) => s.status !== 'Not applicable').reduce((a, s) => a + est(s), 0);
  const actual = steps.reduce((a, s) => a + Number(s.actual_hours || 0), 0);
  const remaining = steps.filter((s) => !closed(s)).reduce((a, s) => a + Math.max(est(s) - Number(s.actual_hours || 0), 0), 0);
  const doneEst = work.filter((s) => s.status === 'Done').reduce((a, s) => a + est(s), 0), workEst = work.reduce((a, s) => a + est(s), 0);
  const pct = workEst ? Math.round(doneEst / workEst * 100) : 0;
  const open = work.filter((s) => !closed(s));
  const late = open.filter((s) => stepLate(s, today));
  const lateItems = items.filter((i) => itemLate(i, today));
  const overdue = late.length ? Math.max(...late.map((s) => D(today) - D(s.plan_end))) : 0;
  const lastEnd = open.length ? Math.max(...open.map((s) => D(s.plan_end || today))) : D(today);
  const forecast = iso(Math.max(lastEnd + overdue, D(today)));
  const baseEnd = steps.filter((s) => s.base_end).length ? Math.max(...steps.filter((s) => s.base_end && s.kind !== 'ongoing').map((s) => D(s.base_end))) : null;
  const behind = baseEnd != null ? Math.round(D(forecast) - baseEnd) : null;
  const waiting = steps.filter((s) => s.status === 'Waiting on client' && s.waiting_since);
  const waitDays = waiting.length ? Math.max(...waiting.map((s) => D(today) - D(s.waiting_since))) : 0;
  const budget = Number(e.budget_hours || 0), projected = actual + remaining;
  const gates = steps.filter((s) => s.kind === 'gate');
  const nextGate = gates.find((g) => g.gate_state !== 'Approved');
  const gateLate = gates.some((g) => g.gate_state !== 'Approved' && g.plan_end < today);
  const byPhase = PHASE_NAMES.map((name, p) => {
    const ps = work.filter((s) => s.phase === p), pe = ps.reduce((a, s) => a + est(s), 0), pd = ps.filter((s) => s.status === 'Done').reduce((a, s) => a + est(s), 0);
    const dates = ps.filter((s) => s.plan_start && s.plan_end);
    return { phase: p, name, pct: pe ? Math.round(pd / pe * 100) : 0, done: ps.filter((s) => closed(s)).length, total: ps.length, late: ps.filter((s) => stepLate(s, today)).length,
      start: dates.length ? iso(Math.min(...dates.map((s) => D(s.plan_start)))) : null, end: dates.length ? iso(Math.max(...dates.map((s) => D(s.plan_end)))) : null };
  });
  const statusCounts = Object.fromEntries(STEP_STATUSES.map((st) => [st, work.filter((s) => s.status === st).length]));
  statusCounts.Late = late.length;
  // health: red, amber or green for schedule, budget and client turnaround
  const schedule = gateLate || (behind ?? 0) > 10 || overdue > 10 ? 'Red' : late.length || (behind ?? 0) > 0 ? 'Amber' : 'Green';
  const budgetRag = !budget ? 'Green' : projected > budget * 1.1 ? 'Red' : projected > budget ? 'Amber' : 'Green';
  const client = waitDays > 10 ? 'Red' : waitDays > 5 ? 'Amber' : 'Green';
  const order = ['Green', 'Amber', 'Red'];
  const overall = order[Math.max(order.indexOf(schedule), order.indexOf(budgetRag), order.indexOf(client))];
  return { totalEst, actual, remaining, pct, late, lateItems, overdue, forecast, behind, waiting, waitDays, budget, projected, nextGate, byPhase, statusCounts,
    health: { schedule, budget: budgetRag, client, overall } };
}

// planned hours finishing by date (cumulative) and actual hours logged by date (cumulative), for the burn-up chart
export function burnup(steps, items, time, today) {
  const plan = {}, act = {};
  steps.filter((s) => s.status !== 'Not applicable' && s.plan_end).forEach((s) => { plan[s.plan_end] = (plan[s.plan_end] || 0) + stepEstimate(s, items); });
  time.forEach((t) => { act[t.worked_on] = (act[t.worked_on] || 0) + Number(t.hours); });
  const run = (o) => { let c = 0; return Object.keys(o).sort().map((d) => [d, (c += o[d])]); };
  const p = run(plan), a = run(act);
  const start = steps.map((s) => s.plan_start).filter(Boolean).sort()[0];
  if (start) { p.unshift([start, 0]); a.unshift([start, 0]); }
  if (a.length && a.at(-1)[0] < today) a.push([today, a.at(-1)[1]]);
  return { plan: p, actual: a.filter((x) => x[0] <= today) };
}
