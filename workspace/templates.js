// Templates from the Integrated Training and Change Toolkit, as forms.
// Shared by the Workspace (editing) and the client portal (reading).
//
// A field or column is written 'Label', 'Label|long', 'Label|date', 'Label|num' or 'Label|Option A/Option B'.
// Data is stored as { f: { key: value }, t: { tableKey: [ { colKey: value } ] } }, keys made from the labels.

const YN = 'Yes/No', HML = 'High/Medium/Low', HL = 'High/Low';
const ADKAR = 'Awareness/Desire/Knowledge/Ability/Reinforcement';

export const PHASES = ['Kickoff', 'Analyze', 'Design', 'Develop', 'Implement', 'Evaluate and sustain'];

export const TEMPLATES = {
  // ---------------------------------------------------------------- kickoff
  K1: { title: 'Governance charter', phase: 0, intro: 'Roles, decision rights, RACI, meetings, escalation and change requests. The sponsor signs this at Gate 0.',
    fields: ['Meeting schedule|long', 'Escalation path|long', 'Change request process and approval threshold|long'],
    tables: [
      { title: 'Roles', cols: ['Role|Executive sponsor/Steering committee/Client project lead/Griffin Consulting lead/Change lead/Change champion/SME/Other', 'Name', 'Organization', 'Email', 'Phone', 'Responsibilities|long', 'Time commitment'], rows: 6 },
      { title: 'Decision rights', cols: ['Decision', 'Decides', 'Consulted', 'Time to decide'], rows: 4 },
      { title: 'RACI', cols: ['Deliverable or gate', 'Sponsor|R/A/C/I', 'Steering|R/A/C/I', 'Client lead|R/A/C/I', 'Griffin lead|R/A/C/I', 'Change lead|R/A/C/I', 'Champions|R/A/C/I'], rows: 6,
        seed: ['Gate 0: governance charter', 'Gate 1: analysis report', 'Gate 2: design document', 'Gate 3: final build', 'Gate 4: go-live', 'Gate 5: evaluation report'] },
    ] },
  K2: { title: 'Stakeholder analysis', phase: 0, internal: true, intro: 'Individuals whose support the change depends on. Internal: never shown in the client portal.',
    tables: [{ title: 'Stakeholders', cols: ['Stakeholder', 'Role', 'Email', 'Phone', 'Influence|' + HL, 'Interest|' + HL, 'Current support|Resisting/Neutral/Supportive/Champion', 'Needed support|Resisting/Neutral/Supportive/Champion',
      'What they care about|long', 'Concerns|long', 'Engagement plan|long', 'Owner', 'Next check-in|date'], rows: 4 }],
    calc: (d) => { const r = rows(d, 'Stakeholders'), lvl = ['Resisting', 'Neutral', 'Supportive', 'Champion'];
      const gap = r.filter((x) => lvl.indexOf(x.needed_support) - lvl.indexOf(x.current_support) >= 2 && x.current_support);
      return [['Manage closely (high influence, high interest)', r.filter((x) => x.influence === 'High' && x.interest === 'High').length],
        ['Two or more levels below needed support (add to barrier log)', gap.length]]; } },

  K3: { title: 'Communication standards', phase: 0, intro: 'Agreed at kickoff and signed at Gate 0. Every communication task is checked against these before review.',
    fields: ['Voice and tone', 'Reading level target', 'Approved senders|long', 'Branding requirements|long', 'Required reviews (legal, HR, union)|long', 'Accessibility and translation|long', 'Blackout dates and times not to send|long'],
    tables: [{ title: 'Approval and lead times', cols: ['Communication type|Announcement email/Sponsor message/Manager talking points/FAQ/Town hall or huddle script/Intranet post/Reminder text/Survey invitation/Newsletter item', 'Drafted by', 'Approved by', 'Lead time (business days)|num', 'Usual channel'], rows: 9,
      seed: 'Announcement email/Sponsor message/Manager talking points/FAQ/Town hall or huddle script/Intranet post/Reminder text/Survey invitation/Newsletter item'.split('/') }] },
  K4: { title: 'Training standards', phase: 0, intro: 'Agreed at kickoff and signed at Gate 0. Every training material task is checked against these before review.',
    fields: ['Style guide location', 'Fonts and colors', 'Accessibility standard|WCAG 2.1 AA/WCAG 2.2 AA/Section 508', 'LMS', 'SCORM version|SCORM 1.2/SCORM 2004/xAPI/Not applicable', 'Naming and version rule', 'Media specs (video length, captions, voiceover)|long',
      'Assessment pass mark (%)|num', 'Review rounds included|num', 'Review turnaround (business days)|num'],
    tables: [{ title: 'Standards by material type', cols: ['Material type|eLearning/Video/Job aid/Facilitator guide/Participant guide/Slide deck/Assessment/Quick-reference card/Simulation/Infographic', 'Template or tool', 'Max length', 'Reviewer', 'Notes|long'], rows: 10,
      seed: 'eLearning/Video/Job aid/Facilitator guide/Participant guide/Slide deck/Assessment/Quick-reference card/Simulation/Infographic'.split('/') }] },

  // ---------------------------------------------------------------- engagement management
  M1: { title: 'Project plan and weekly status report', phase: 0, ongoing: true, intro: 'The plan itself lives in the Schedule tab. Use this form for the weekly status sent each Friday.',
    tables: [{ title: 'Weekly status', cols: ['Week ending|date', 'Overall|Green/Amber/Red', 'Scope|Green/Amber/Red', 'Schedule|Green/Amber/Red', 'Budget|Green/Amber/Red', 'Done this week|long', 'Planned next week|long', 'Decisions needed from the client|long'], rows: 1 }] },
  M2: { title: 'RAID log', phase: 0, ongoing: true, intro: 'Risks, assumptions, issues and decisions. Decisions are never deleted.',
    tables: [{ title: 'Log', cols: ['ID', 'Type|Risk/Assumption/Issue/Decision', 'Description|long', 'Impact|' + HML, 'Likelihood|' + HML, 'Owner', 'Response or decision|long', 'Raised|date', 'Due|date', 'Status|Open/Closed'], rows: 3 }],
    calc: (d) => { const r = rows(d, 'Log').filter((x) => x.status !== 'Closed' && x.type);
      return [['Open risks', r.filter((x) => x.type === 'Risk').length], ['Open issues', r.filter((x) => x.type === 'Issue').length], ['Open high-impact items', r.filter((x) => x.impact === 'High').length]]; } },
  M3: { title: 'Change orders', phase: 0, ongoing: true, intro: 'Work on a change starts only after approval. An approved change order revises the proposal and the plan.',
    tables: [{ title: 'Change orders', cols: ['Number', 'Date|date', 'Requested by', 'Description|long', 'Reason|long', 'Scope impact|long', 'Schedule impact (days)|num', 'Cost impact ($)|num', 'Hours impact|num', 'Approver', 'Decision|Pending/Approved/Declined/Deferred', 'Decision date|date'], rows: 1 }],
    calc: (d) => { const r = rows(d, 'Change orders').filter((x) => x.decision === 'Approved');
      return [['Approved change orders', r.length], ['Approved cost impact', '$' + sum(r, 'cost_impact').toLocaleString('en-US')], ['Approved hours', sum(r, 'hours_impact')], ['Approved schedule days', sum(r, 'schedule_impact_days')]]; } },
  M4: { title: 'Meeting notes and decisions', phase: 0, ongoing: true, intro: 'Post within one business day. Copy decisions to the RAID log.',
    tables: [{ title: 'Meetings', cols: ['Date|date', 'Meeting', 'Attendees|long', 'Discussion summary|long', 'Decisions made|long', 'Action items (what, who, due)|long'], rows: 1 }] },
  M5: { title: 'Lessons learned', phase: 5, intro: 'Gathered at Gate 5 and reviewed at the next kickoff.',
    tables: [{ title: 'Lessons', cols: ['Area|Analysis and scoping/Design and development/Change management/Delivery and go-live/Evaluation and results/Client relationship and governance', 'What worked|long', 'What did not|long', 'What we will do next time|long', 'Owner'], rows: 6,
      seed: ['Analysis and scoping', 'Design and development', 'Change management', 'Delivery and go-live', 'Evaluation and results', 'Client relationship and governance'] }] },

  // ---------------------------------------------------------------- analyze
  A0: { title: 'Change impact assessment', phase: 1, intro: 'One row per affected group and impact area. Client managers confirm their rows before Gate 1.',
    tables: [{ title: 'Impacts', cols: ['Stakeholder group', 'Headcount|num', 'Impact area|Process/Systems or tools/Role or job duties/Org structure/Skills/Policy/KPIs/Location or schedule', 'Current state|long', 'Future state|long',
      'Impact level|' + HML, 'Impact type|Training/Communication/Support/Process fix', 'Linked A1 behavior', 'Mitigation, owner, due|long', 'Client confirmed|' + YN], rows: 3 }],
    calc: (d) => { const r = rows(d, 'Impacts').filter((x) => x.stakeholder_group);
      return [['Groups', new Set(r.map((x) => x.stakeholder_group)).size], ['High-impact rows', r.filter((x) => x.impact_level === 'High').length], ['People affected (sum of headcount)', sum(r, 'headcount')], ['Rows confirmed by the client', `${r.filter((x) => x.client_confirmed === 'Yes').length} of ${r.length}`]]; } },
  A1: { title: 'Action map', phase: 1, intro: 'Start with the result, then what people must do. Only behaviors marked Training gap go into the course.',
    fields: ['Business goal', 'Baseline', 'Target', 'Target date|date', 'Measured by (source)'],
    tables: [{ title: 'Behaviors', cols: ['Critical behavior|long', 'Who does it', 'Gap cause|Training gap/Process/Tools/Motivation', 'Practice activity|long', 'Job aid needed|' + YN], rows: 3 }] },
  A2: { title: 'Training needs analysis', phase: 1, fields: ['Systems used', 'LMS available', 'Languages', 'Accessibility needs', 'Shift patterns and release time', 'Policy or union limits|long'],
    tables: [{ title: 'Audiences', cols: ['Audience', 'Headcount|num', 'Current skill (1-5)|num', 'Required skill (1-5)|num', 'Delivery constraints|long', 'Priority|' + HML], rows: 3, from: ['A0', 'impacts', 'stakeholder_group'] }] },
  A3: { title: 'McKinsey 7-S alignment', phase: 1, intro: 'Rate each element per department: 2 aligned, 1 partly aligned, 0 misaligned. Score = total / 14 x 100.',
    tables: [{ title: 'Ratings', cols: ['Department', 'Strategy|0/1/2', 'Structure|0/1/2', 'Systems|0/1/2', 'Shared values|0/1/2', 'Style|0/1/2', 'Staff|0/1/2', 'Skills|0/1/2', 'Evidence|long'], rows: 3 }],
    calc: (d) => rows(d, 'Ratings').filter((x) => x.department).map((x) => [`${x.department} alignment score`, score7s(x)]) },
  A4: { title: 'Kotter sponsorship scorecard', phase: 1, intro: 'Score each step 2 done, 1 partly, 0 not done. Score = total / 16 x 100.',
    tables: [{ title: 'Steps', cols: ['Step', 'Evidence|long', 'Score|0/1/2', 'Owner', 'Due|date'], rows: 8,
      seed: ['1. Create urgency', '2. Build a guiding coalition', '3. Form a vision', '4. Communicate the vision', '5. Remove barriers', '6. Generate quick wins', '7. Sustain acceleration', '8. Anchor in culture'] }],
    calc: (d) => [['Sponsorship score', scoreKotter(d)]] },
  A5: { title: 'ADKAR readiness results', phase: 1, intro: 'Team averages (1 to 5) from the ADKAR survey, at baseline, before launch and at 90 days. The barrier point is the first element at 3.0 or below.',
    tables: [{ title: 'Results', cols: ['Team', 'Survey|Baseline/Before launch/90 days', 'Responses|num', 'Awareness|num', 'Desire|num', 'Knowledge|num', 'Ability|num', 'Reinforcement|num'], rows: 3, from: ['A0', 'impacts', 'stakeholder_group'] }],
    calc: (d) => rows(d, 'Results').filter((x) => x.team).map((x) => [`${x.team} (${x.survey || 'survey'})`, Number(x.responses) < 5 ? 'Fewer than 5 responses: hidden' : `barrier point: ${barrier(x) || 'none'}`]) },
  A6: { title: 'Evaluation plan', phase: 1, intro: 'Complete from the top down. Each level links to the one above it.',
    fields: ['Cost categories tracked for ROI|long'],
    tables: [{ title: 'Levels', cols: ['Level', 'What we measure|long', 'Target', 'Method and source', 'When', 'Owner'], rows: 5,
      seed: ['L5 ROI', 'L4 Results', 'L3 Behavior', 'L2 Learning', 'L1 Reaction'] }] },
  A7: { title: 'Task analysis', phase: 1, intro: 'Break each behavior into the steps a person performs. Hard, rare steps get a job aid.',
    tables: [{ title: 'Steps', cols: ['A1 behavior', 'Step #|num', 'Step|long', 'Decision or condition', 'Common error', 'Tool, screen or equipment', 'Difficulty|' + HML, 'Frequency|Daily/Weekly/Monthly/Rarely', 'Job aid|' + YN], rows: 4 }] },
  A8: { title: 'Change saturation check', phase: 1, intro: 'Every change hitting the same teams in the same period. Three or more high-effort changes in 90 days = overloaded.',
    tables: [{ title: 'Other changes', cols: ['Team', 'Other change or initiative', 'Owner', 'Start|date', 'End|date', 'Effort on staff|' + HML, 'Conflict with this project|long'], rows: 3 }],
    calc: (d) => { const by = {}; rows(d, 'Other changes').filter((x) => x.team && x.effort_on_staff === 'High').forEach((x) => { by[x.team] = (by[x.team] || 0) + 1; });
      return Object.entries(by).map(([t, n]) => [t, `${n} high-effort ${n === 1 ? 'change' : 'changes'}: ${n >= 3 ? 'overloaded' : n === 2 ? 'watch' : 'OK'}`]); } },

  // ---------------------------------------------------------------- design
  D1: { title: 'Learning objectives', phase: 2, intro: 'One objective per A1 behavior, mostly at Apply or higher. Item weights: Remember and Understand 1, Apply and Analyze 2, Evaluate and Create 3.',
    tables: [{ title: 'Objectives', cols: ['Objective (learner will...)|long', 'Bloom level|Remember/Understand/Apply/Analyze/Evaluate/Create', 'Action verb', 'A1 behavior', 'L2 test items', 'Item weight|1/2/3'], rows: 3, from: ['A1', 'behaviors', 'critical_behavior', 'a1_behavior'] }] },
  D2: { title: '70-20-10 learning blend', phase: 2,
    tables: [{ title: 'Blend', cols: ['Part', 'Share', 'Activities|long', 'Owner', 'Frequency', 'How we confirm it happened'], rows: 3, seed: ['10: Formal learning', '20: Social learning', '70: On the job'] }] },
  D3: { title: 'Change and communication plan', phase: 2, intro: 'The sponsor sends the first message. Each communication is also tracked as a task with its draft.',
    tables: [{ title: 'Plan', cols: ['Lewin phase|Unfreeze/Change/Refreeze', 'Kotter steps', 'Message or activity|long', 'Audience', 'Channel', 'Sender', 'Date|date'], rows: 5 }] },
  D4: { title: 'Nudge plan', phase: 2,
    tables: [{ title: 'Nudges', cols: ['Behavior (A1)', 'Nudge type|Default/Prompt or reminder/Checklist/Social proof/Recognition', 'Nudge|long', 'Where it lives', 'Owner', 'Live date|date'], rows: 3, from: ['A1', 'behaviors', 'critical_behavior', 'behavior_a1'] }] },
  D5: { title: 'Measurement instruments (L1 to L3)', phase: 2, intro: 'L1 = (average - 1) / 4 x 100. L2 = (post - pre) / (100 - pre) x 100. L3 lines come from A1.',
    fields: ['L1 survey questions|long', 'L2 test: item bank location and pass mark|long'],
    tables: [{ title: 'L3 checklist', cols: ['Behavior (A1)|long', 'What the manager looks for|long'], rows: 3, from: ['A1', 'behaviors', 'critical_behavior', 'behavior_a1'] }] },
  D6: { title: 'Resistance management plan', phase: 2, internal: true, intro: 'Internal: never shown in the client portal. Tie each source to its ADKAR cause.',
    tables: [{ title: 'Plan', cols: ['Group or person', 'Expected resistance|long', 'Root cause|' + ADKAR, 'Early warning signs|long', 'Response|long', 'Owner'], rows: 3 }] },
  D7: { title: 'Change champion network', phase: 2,
    tables: [{ title: 'Champions', cols: ['Team', 'Champion', 'Manager approval|' + YN, 'Hours per week|num', 'Start|date', 'Training complete|' + YN], rows: 3 }] },
  D8: { title: 'Sponsor roadmap', phase: 2,
    tables: [{ title: 'Actions', cols: ['When', 'Sponsor action|long', 'Audience', 'Message or purpose|long', 'Prepared by', 'Done|' + YN], rows: 5, seed: ['Kickoff', 'Before training', 'Go-live week', '30 days', '90 days'] }] },
  D9: { title: 'Message library and FAQ', phase: 2,
    tables: [
      { title: 'Messages', cols: ['Message ID', 'Audience', 'Key message|long', 'Talking points|long', 'Approved by', 'Date|date', 'Version'], rows: 2 },
      { title: 'FAQ', cols: ['Question|long', 'Answer|long', 'Source or owner', 'Date added|date'], rows: 3, seed: ['Why are we making this change?', 'What changes for me, and when?', 'Where do I get help?'] },
    ] },

  // ---------------------------------------------------------------- develop
  V1: { title: 'SAM iteration log', phase: 3, intro: 'Move to the next round only when L1 is 70 or above and L2 gain is 50 or above.',
    tables: [{ title: 'Rounds', cols: ['Round|Alpha/Beta/Gold', 'Build tested', 'Date|date', 'Learners|num', 'L1 score|num', 'L2 gain|num', 'What did not work|long', 'Change made|long', 'Client approval|' + YN], rows: 3, seed: ['Alpha', 'Beta', 'Gold'] }] },
  V2: { title: 'Bridges transition plan', phase: 3, intro: 'Pulse at launch, 30 and 60 days. 40% or more in Ending after launch = manager listening session.',
    tables: [
      { title: 'Plan', cols: ['Team', 'What they lose or let go of|long', 'What stays the same|long', 'Support in the neutral zone|long', 'New beginning: purpose, picture, plan, part|long'], rows: 3, from: ['A0', 'impacts', 'stakeholder_group'] },
      { title: 'Pulse', cols: ['Team', 'Pulse|Launch/30 days/60 days', 'Responses|num', 'Ending %|num', 'Neutral zone %|num', 'New beginning %|num'], rows: 2 },
    ] },
  V3: { title: 'Storyboard and script', phase: 3, intro: 'Approved by the client and SME before media production starts.',
    fields: ['Course or module', 'Version'],
    tables: [{ title: 'Screens', cols: ['Screen #|num', 'Objective (D1)', 'On-screen text|long', 'Visuals and media|long', 'Narration or script|long', 'Interaction or knowledge check|long', 'Notes for developer|long'], rows: 3 }] },
  V4: { title: 'SME review log', phase: 3, intro: 'Every comment gets a resolution before the next SAM round.',
    tables: [{ title: 'Comments', cols: ['Build and version', 'Screen or page', 'Reviewer', 'Comment|long', 'Type|Accuracy/Wording/Missing content/Cosmetic', 'Resolution|Open/Accepted/Declined with reason', 'Reason or change|long', 'Resolved by', 'Date|date'], rows: 3 }],
    calc: (d) => { const r = rows(d, 'Comments').filter((x) => x.comment); return [['Open comments', r.filter((x) => !x.resolution || x.resolution === 'Open').length], ['Resolved', r.filter((x) => x.resolution && x.resolution !== 'Open').length]]; } },
  V5: { title: 'Quality and accessibility checklist', phase: 3, intro: 'Any failed item blocks Gate 3.', fields: ['Build version', 'Reviewer', 'Review date|date'],
    tables: [{ title: 'Checks', cols: ['Check', 'Result|Pass/Fail/Not applicable', 'Notes|long'], rows: 12, seed: ['Content matches the approved storyboard and SME resolutions', 'Spelling, grammar and terminology', 'Brand: logo, colors, fonts',
      'Alt text on images; decorative images marked', 'Color contrast meets WCAG 2.1 AA (4.5:1)', 'Captions on video; transcripts for audio', 'Keyboard navigation, visible focus, reading order', 'Screen reader test (NVDA or JAWS)',
      'Links and buttons named by purpose', 'SCORM in the client LMS: launch, resume, completion, score', "Client's browsers and devices", 'Knowledge checks and scoring match the answer key'] }],
    calc: (d) => { const r = rows(d, 'Checks'); return [['Failed', r.filter((x) => x.result === 'Fail').length], ['Not yet checked', r.filter((x) => x.check && !x.result).length]]; } },
  V6: { title: 'Facilitator guide and train-the-trainer', phase: 3,
    tables: [
      { title: 'Session plan', cols: ['Time', 'Section', 'Objective (D1)', 'Activity|long', 'Facilitator notes and talking points|long', 'Materials'], rows: 3 },
      { title: 'Trainers', cols: ['Trainer', 'Observed delivery|date', 'Observer', 'Ready to deliver|Yes/Not yet', 'Notes|long'], rows: 2 },
    ] },
  V7: { title: 'Job aid', phase: 3, intro: 'One page, used at the moment of need.',
    fields: ['Title (task name, as a verb)', 'When to use this|long', 'Before you start|long', 'Steps|long', 'If something goes wrong|long', 'Who to contact', 'Version and date'] },

  // ---------------------------------------------------------------- implement
  I1: { title: 'Readiness go or no-go', phase: 4, intro: 'Readiness = 0.30 ADKAR + 0.25 sponsorship + 0.20 alignment + 0.25 learning. 70+ with no barrier = Go; 55 to 69 or a barrier = Go with actions; below 55 = Hold.',
    fields: ['Decision|Go/Go with actions/Hold', 'Decided by', 'Decision date|date', 'Actions agreed|long'],
    tables: [{ title: 'Teams', cols: ['Team', 'ADKAR A, D, K (0-100)|num', 'Sponsorship (0-100)|num', 'Alignment (0-100)|num', 'Learning readiness (0-100)|num', 'Barrier point|None/' + ADKAR], rows: 3, from: ['A0', 'impacts', 'stakeholder_group'] }],
    calc: (d) => rows(d, 'Teams').filter((x) => x.team).map((x) => { const r = readiness(x); return [`${x.team} readiness`, r == null ? 'incomplete' : `${r}: ${r >= 70 && (!x.barrier_point || x.barrier_point === 'None') ? 'Go' : r >= 55 ? 'Go with actions' : 'Hold'}`]; }) },
  I2: { title: 'Barrier and quick-win log', phase: 4,
    tables: [{ title: 'Log', cols: ['Date|date', 'Team', 'Item|long', 'Type|Barrier/Quick win', 'ADKAR element|' + ADKAR, 'Owner', 'Action|long', 'Status|Open/Closed', 'Closed|date'], rows: 3 }] },
  I3: { title: 'Training rollout plan', phase: 4, fields: ['Readiness notes (logins, test data, rooms, enrollment notices, release time, makeups)|long'],
    tables: [{ title: 'Sessions', cols: ['Session', 'Audience', 'Date and time', 'Location or link', 'Trainer', 'Capacity|num', 'Enrolled|num', 'LMS seats provisioned|' + YN, 'Practice environment ready|' + YN], rows: 3 }],
    calc: (d) => { const r = rows(d, 'Sessions').filter((x) => x.session); return [['Sessions', r.length], ['Seats', `${sum(r, 'enrolled')} enrolled of ${sum(r, 'capacity')}`]]; } },
  I4: { title: 'Go-live support plan', phase: 4, fields: ['Exit criteria|long'],
    tables: [
      { title: 'Support', cols: ['Support', 'Who', 'Hours or coverage', 'Start|date', 'End|date'], rows: 4, seed: ['Floor support', 'Help desk or ticket queue', 'Daily check-in', 'Champion huddles'] },
      { title: 'Issues', cols: ['Date|date', 'Team', 'Issue or question|long', 'Category|How-to/System defect/Access/Process', 'Resolution|long', 'Added to FAQ|' + YN], rows: 3 },
    ] },

  // ---------------------------------------------------------------- evaluate and sustain
  E1: { title: 'L3 behavior observations', phase: 5, intro: 'L3 = (Observed + half of Partly) / behaviors x 100. Behaviors come from A1.',
    tables: [{ title: 'Observations', cols: ['Team or learner', 'Behavior (A1)|long', '30 days|Observed/Partly/Not observed', '60 days|Observed/Partly/Not observed', '90 days|Observed/Partly/Not observed', 'Notes or barriers|long'], rows: 3, from: ['A1', 'behaviors', 'critical_behavior', 'behavior_a1'] }],
    calc: (d) => ['30_days', '60_days', '90_days'].map((k) => [`L3 score at ${k.replace('_', ' ')}`, l3(rows(d, 'Observations'), k)]) },
  E2: { title: 'L4 results', phase: 5, intro: 'L4 = (actual - baseline) / (target - baseline) x 100, between 0 and 120.',
    tables: [{ title: 'Measures', cols: ['Measure (A1 goal)', 'Baseline|num', 'Target|num', '90 days|num', '6 months|num', 'Source'], rows: 2 }],
    calc: (d) => rows(d, 'Measures').filter((x) => x.measure_a1_goal).map((x) => [`${x.measure_a1_goal} (L4)`, l4(x)]) },
  E3: { title: 'Phillips ROI worksheet', phase: 5, intro: 'Use conservative numbers. List intangible benefits separately.',
    fields: ['Change in the L4 measure (A)|num', 'Dollar value of one unit (B)|num', 'Share caused by training, % (D)|num', 'Confidence in that estimate, % (E)|num', 'Isolation method|Control group/Trend line/Manager estimate/Participant estimate', 'Fully loaded program cost (G)|num', 'Intangible benefits|long'],
    calc: (d) => roi(d.f || {}) },
  E4: { title: 'Reinforcement check', phase: 5,
    tables: [{ title: 'Checks', cols: ['Item', 'Target', 'Actual', 'Score (0-100)|num'], rows: 4, seed: ['Coaching sessions held (20)', 'Practice logged (70)', 'Nudges live (D4)', 'ADKAR Reinforcement average'] }],
    calc: (d) => { const r = rows(d, 'Checks').filter((x) => x.score_0_100 !== '' && x.score_0_100 != null); return [['Reinforcement score', r.length ? Math.round(sum(r, 'score_0_100') / r.length) : 'incomplete']]; } },
  E5: { title: 'Adoption scorecard', phase: 5, intro: 'Adoption = 0.35 L3 + 0.25 L4 + 0.20 ADKAR A and R + 0.10 L2 + 0.10 reinforcement, then the weakest-link adjustment. A barrier point caps the band at At risk.',
    tables: [{ title: 'Teams', cols: ['Team', 'L1|num', 'L2|num', 'L3|num', 'L4|num', 'ADKAR A and R|num', 'Reinforcement|num', 'Barrier point|None/' + ADKAR, 'Bridges (E/N/B %)', 'Lewin phase|Unfreeze/Change/Refreeze'], rows: 3, from: ['A0', 'impacts', 'stakeholder_group'] }],
    calc: (d) => rows(d, 'Teams').filter((x) => x.team).map((x) => { const a = adoption(x); return [`${x.team} adoption`, a ? `${a.index}: ${a.band}` : 'incomplete']; }) },
  E6: { title: 'Compliance and certification tracker', phase: 5, intro: 'Renewal reminders 60 and 30 days before expiry.',
    tables: [{ title: 'Certifications', cols: ['Learner', 'Team', 'Certification', 'Regulation or requirement', 'Completed|date', 'Score|num', 'Expires|date', 'Evidence|LMS record/Certificate'], rows: 2 }],
    calc: (d) => { const t = new Date().toISOString().slice(0, 10), soon = new Date(Date.now() + 60 * 864e5).toISOString().slice(0, 10), r = rows(d, 'Certifications').filter((x) => x.expires);
      return [['Expired', r.filter((x) => x.expires < t).length], ['Expiring within 60 days', r.filter((x) => x.expires >= t && x.expires <= soon).length]]; } },
  E7: { title: 'Sustainment and handover plan', phase: 5, intro: 'What the client owns after Griffin Consulting steps back. Signed at Gate 5.',
    tables: [{ title: 'Handover', cols: ['Item', 'Client owner', 'Frequency', 'Location of materials', 'Handover date|date', 'Accepted|' + YN], rows: 7,
      seed: ['New-hire onboarding includes the training', 'Refresher training', 'Job aids and FAQ kept current', 'L3 and L4 measures keep being tracked', 'Champion network continues or closes', 'Nudges and reinforcement stay live', 'Course content updates when the process changes'] }] },
};

// ---------------------------------------------------------------- field parsing
export const keyOf = (label) => label.split('|')[0].toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
export function parse(spec) {
  const [label, type = ''] = spec.split('|');
  if (['long', 'date', 'num'].includes(type)) return { key: keyOf(label), label, type };
  if (type) return { key: keyOf(label), label, type: 'select', options: type.split('/') };
  return { key: keyOf(label), label, type: 'text' };
}
const rows = (d, title) => (d?.t?.[keyOf(title)] || []);
const num = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));
const sum = (r, k) => r.reduce((a, x) => a + (num(x[k]) || 0), 0);

// ---------------------------------------------------------------- scores
function score7s(x) { const k = ['strategy', 'structure', 'systems', 'shared_values', 'style', 'staff', 'skills']; if (k.some((c) => x[c] === '' || x[c] == null)) return 'incomplete'; return Math.round(k.reduce((a, c) => a + Number(x[c]), 0) / 14 * 100); }
function scoreKotter(d) { const r = rows(d, 'Steps'); if (!r.length || r.some((x) => x.score === '' || x.score == null)) return 'incomplete'; return Math.round(sum(r, 'score') / 16 * 100); }
export function barrier(x) { return ['awareness', 'desire', 'knowledge', 'ability', 'reinforcement'].find((k) => num(x[k]) != null && num(x[k]) <= 3)?.replace(/^./, (c) => c.toUpperCase()) || null; }
function readiness(x) { const v = [x.adkar_a_d_k_0_100, x.sponsorship_0_100, x.alignment_0_100, x.learning_readiness_0_100].map(num); if (v.some((n) => n == null)) return null; return Math.round(0.30 * v[0] + 0.25 * v[1] + 0.20 * v[2] + 0.25 * v[3]); }
function l3(r, k) { const v = r.filter((x) => x[k]); if (!v.length) return 'not yet'; return Math.round(v.reduce((a, x) => a + (x[k] === 'Observed' ? 1 : x[k] === 'Partly' ? 0.5 : 0), 0) / v.length * 100); }
function l4(x) { const b = num(x.baseline), t = num(x.target), a = num(x['6_months']) ?? num(x['90_days']); if (b == null || t == null || a == null || t === b) return 'incomplete'; return Math.max(0, Math.min(120, Math.round((a - b) / (t - b) * 100))); }
export function adoption(x) {
  const v = { l3: num(x.l3), l4: num(x.l4), ar: num(x.adkar_a_and_r), l2: num(x.l2), re: num(x.reinforcement) };
  if (Object.values(v).some((n) => n == null)) return null;
  let i = 0.35 * v.l3 + 0.25 * v.l4 + 0.20 * v.ar + 0.10 * v.l2 + 0.10 * v.re;
  const m = Math.min(...Object.values(v)); if (m < i && i > 0) i *= (Math.max(m, 0) / i) ** 0.3;
  i = Math.round(i);
  let band = i >= 85 ? 'Adopted' : i >= 70 ? 'On track' : i >= 55 ? 'At risk' : 'Intervene';
  if (x.barrier_point && x.barrier_point !== 'None' && ['Adopted', 'On track'].includes(band)) band = 'At risk';
  return { index: i, band };
}
function roi(f) {
  const A = num(f.change_in_the_l4_measure_a), B = num(f.dollar_value_of_one_unit_b), D = num(f.share_caused_by_training_d), E = num(f.confidence_in_that_estimate_e), G = num(f.fully_loaded_program_cost_g);
  if ([A, B, D, E, G].some((n) => n == null) || !G) return [['ROI', 'Fill in A, B, D, E and G']];
  const C = A * B, F = C * D / 100 * E / 100, $ = (n) => '$' + Math.round(n).toLocaleString('en-US');
  return [['Annual monetary benefit (C = A x B)', $(C)], ['Benefit from training (F = C x D x E)', $(F)], ['ROI = (F - G) / G', Math.round((F - G) / G * 100) + '%'],
    ['Benefit-cost ratio', (F / G).toFixed(2) + ' : 1'], ['Payback period', F > 0 ? (G / (F / 12)).toFixed(1) + ' months' : 'none']];
}

// ---------------------------------------------------------------- rendering
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function input(f, name, value, dis) {
  if (f.type === 'long') return `<textarea name="${name}" rows="2" ${dis}>${esc(value)}</textarea>`;
  if (f.type === 'select') return `<select name="${name}" ${dis}><option value=""></option>${f.options.map((o) => `<option${o === value ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
  return `<input name="${name}" type="${f.type === 'date' ? 'date' : f.type === 'num' ? 'number' : 'text'}"${f.type === 'num' ? ' step="any"' : ''} value="${esc(value)}" ${dis}>`;
}

// starter rows: seeded first column, or the source table's values from an earlier form
export function startRows(code, tbl, forms) {
  if (tbl.seed) return tbl.seed.map((s) => ({ [parse(tbl.cols[0]).key]: s }));
  if (tbl.from) {
    const [src, tkey, col, into] = tbl.from, vals = [...new Set((forms?.[src]?.t?.[tkey] || []).map((r) => r[col]).filter(Boolean))];
    if (vals.length) return vals.map((v) => ({ [into || parse(tbl.cols[0]).key]: v }));
  }
  return Array.from({ length: tbl.rows || 2 }, () => ({}));
}

// the editable (or read-only) form. `forms` = other forms' data in this engagement, by code, for prefilled rows
export function formHtml(code, data, { locked = false, forms = {} } = {}) {
  const T = TEMPLATES[code], d = data || {}, dis = locked ? 'disabled' : '';
  const fields = (T.fields || []).map(parse);
  const tables = (T.tables || []).map((t) => {
    const cols = t.cols.map(parse), tk = keyOf(t.title), list = d.t?.[tk]?.length ? d.t[tk] : startRows(code, t, forms);
    return `<section class="ftable" data-table="${tk}"><h3>${esc(t.title)}</h3><div class="lines"><table style="min-width:${Math.max(640, cols.length * 150)}px"><thead><tr>${cols.map((c) => `<th>${esc(c.label)}</th>`).join('')}${locked ? '' : '<th></th>'}</tr></thead>
      <tbody>${list.map((r) => `<tr>${cols.map((c) => `<td>${input(c, c.key, r[c.key] ?? '', dis)}</td>`).join('')}${locked ? '' : '<td><button type="button" class="btn sm" data-rmrow aria-label="Remove row">Remove</button></td>'}</tr>`).join('')}</tbody></table></div>
      ${locked ? '' : `<button type="button" class="btn sm" data-addrow="${tk}">Add row</button>`}<template data-blank="${tk}"><tr>${cols.map((c) => `<td>${input(c, c.key, '', '')}</td>`).join('')}<td><button type="button" class="btn sm" data-rmrow aria-label="Remove row">Remove</button></td></tr></template></section>`;
  }).join('');
  return `${T.intro ? `<p class="mute small">${esc(T.intro)}</p>` : ''}${fields.length ? `<div class="two">${fields.map((f) => `<label${f.type === 'long' ? ' class="wide"' : ''}>${esc(f.label)}${input(f, 'f_' + f.key, d.f?.[f.key] ?? '', dis)}</label>`).join('')}</div>` : ''}${tables}
    ${T.calc ? `<div data-calc>${calcHtml(code, d)}</div>` : ''}`;
}
export function calcHtml(code, d) {
  const out = TEMPLATES[code].calc?.(d || {}) || [];
  return out.length ? `<section class="client"><b>Calculated</b>${out.map(([k, v]) => `<div class="row"><span class="mute">${esc(k)}</span><b class="right">${esc(v)}</b></div>`).join('')}</section>` : '';
}
// read the form back into data
export function readForm(code, root) {
  const T = TEMPLATES[code], f = {}, t = {};
  (T.fields || []).map(parse).forEach((x) => { const el = root.querySelector(`[name="f_${x.key}"]`); if (el && el.value.trim() !== '') f[x.key] = el.value.trim(); });
  (T.tables || []).forEach((tb) => {
    const tk = keyOf(tb.title), cols = tb.cols.map(parse);
    t[tk] = [...root.querySelectorAll(`[data-table="${tk}"] tbody tr`)].map((tr) => { const r = {}; cols.forEach((c) => { const v = tr.querySelector(`[name="${c.key}"]`)?.value.trim(); if (v) r[c.key] = v; }); return r; })
      .filter((r) => Object.keys(r).length);
  });
  return { f, t };
}
// a filled-in share of the template, for progress
export function filled(code, d) {
  const T = TEMPLATES[code]; if (!d) return 0;
  const parts = [...(T.fields || []).map((x) => !!d.f?.[parse(x).key]), ...(T.tables || []).map((tb) => (d.t?.[keyOf(tb.title)] || []).length > 0)];
  return parts.length ? Math.round(parts.filter(Boolean).length / parts.length * 100) : 0;
}
// a read-only printable sheet
export function formSheet(code, d) {
  const T = TEMPLATES[code], fields = (T.fields || []).map(parse);
  return `<h3>${esc(code)}. ${esc(T.title)}</h3>${fields.filter((x) => d?.f?.[x.key]).map((x) => `<p><b>${esc(x.label)}:</b> ${esc(d.f[x.key])}</p>`).join('')}
    ${(T.tables || []).map((tb) => { const cols = tb.cols.map(parse), list = d?.t?.[keyOf(tb.title)] || []; return list.length ? `<p><b>${esc(tb.title)}</b></p><table><thead><tr>${cols.map((c) => `<th>${esc(c.label)}</th>`).join('')}</tr></thead><tbody>${list.map((r) => `<tr>${cols.map((c) => `<td>${esc(r[c.key] || '')}</td>`).join('')}</tr>`).join('')}</tbody></table>` : ''; }).join('')}
    ${(T.calc?.(d || {}) || []).map(([k, v]) => `<p><b>${esc(k)}:</b> ${esc(v)}</p>`).join('')}`;
}
