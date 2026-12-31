// Starter templates for each communication and training material type, and the standards checks
// a draft is held to before review. Client-specific rules come from K3 (communication) and K4 (training).

export const COMM_TYPES = {
  'Announcement email': { draft: `Subject: [What is changing] starts [date]

Hello [team],

What is changing: [one sentence].
Why: [the business reason, in one or two sentences].
What it means for you: [what each person will do differently].
When: [date and any milestones].
How we will help: [training dates, job aids, where to get help].

Questions? [contact or FAQ link]

[Sender name, title]`, checks: ['Subject line says what and when', 'Answers what, why, what it means for me, when, and where to get help'] },
  'Sponsor message': { draft: `Subject: Why we are [making this change]

[Team],

I want to tell you directly why we are [the change], and why now.
[The business reason, with one number if you have it.]
[What will stay the same, so people know what is not at risk.]
[What I am asking of you, and what support you will have.]
I am committed to this, and I will be checking in with you along the way.

[Sponsor name, title]`, checks: ['Sent by the sponsor in their own voice', 'States why now, with a number if possible', 'Says what stays the same'] },
  'Manager talking points': { draft: `Purpose: help managers explain [the change] to their teams in their own words.

Key message (one sentence): [ ]

Talking points
1. What is changing and when: [ ]
2. Why it matters for our team: [ ]
3. What it means for you: [ ]
4. Support available: [ ]

Likely questions and answers
Q: [ ]   A: [ ]
Q: [ ]   A: [ ]

What to listen for and report to the change lead: [concerns, confusion, resistance]`, checks: ['Includes likely questions with answers', 'Tells managers what to report back'] },
  FAQ: { draft: `Frequently asked questions: [change]
Last updated: [date]

Why are we making this change?
[ ]

What changes for me, and when?
[ ]

Will I get training?
[ ]

Where do I get help?
[ ]

[Add questions from the help desk and champions each week.]`, checks: ['Dated "last updated"', 'Answers come from the approved message library (D9)'] },
  'Town hall or huddle script': { draft: `Meeting: [town hall / team huddle], [date], [length]
Presenter: [ ]

1. Opening (2 min): why we are here.
2. The change (5 min): what, why, when.
3. What it means for you (5 min): [ ]
4. Support and training (3 min): [ ]
5. Questions (10 min).
6. Close: next steps and where to get help.

Questions to capture for the FAQ: [ ]`, checks: ['Leaves time for questions', 'Questions captured for the FAQ'] },
  'Intranet post': { draft: `Headline: [ ]

Summary (two sentences): [ ]

Details: [what, why, when, what it means]

Get help: [links to training, job aids, FAQ]`, checks: ['Headline under 12 words', 'Links to training, job aids and FAQ tested'] },
  'Reminder text': { draft: `Reminder: [what] [when]. [Action needed, if any]. Questions: [contact].`, checks: ['Under 160 characters', 'Includes the action and the date'] },
  'Survey invitation': { draft: `Subject: [Survey name]: [X] minutes, closes [date]

We want to hear from you about [topic]. Your answers are [anonymous / confidential] and results are only shared for groups of 5 or more.

[Survey link]

Thank you,
[Sender]`, checks: ['States time to complete and closing date', 'States anonymity and the 5-response rule'] },
  'Newsletter item': { draft: `Headline: [ ]

[Two or three short paragraphs: the update, a quick win or story, what is next.]

Learn more: [link]`, checks: ['Includes a quick win, story or number'] },
};

export const MATERIAL_TYPES = {
  eLearning: { draft: `Course: [title]   Version: [ ]   Length: [minutes]
Audience: [ ]
Objectives (from D1):
1. [ ]
2. [ ]

Outline
Module 1: [ ] (screens [ ])
Module 2: [ ]
Knowledge checks: [where, how many]
Final assessment: [items, pass mark per K4]

Scenario or practice activities: [ ]
Media needed: [images, video, narration]
Storyboard: build screen by screen in V3.`, checks: ['Every objective has practice and a knowledge check', 'SCORM package tested in the client LMS'] },
  Video: { draft: `Video: [title]   Target length: [minutes, per K4]
Purpose and objective (D1): [ ]

Scene | Visual | Narration or dialogue | On-screen text
1 | [ ] | [ ] | [ ]
2 | [ ] | [ ] | [ ]

Call to action at the end: [ ]
Captions: required. Transcript: required.`, checks: ['Captions and transcript', 'Within the length limit in K4'] },
  'Job aid': { draft: `Title: [Task name, as a verb]
Use this when: [the moment of need]
Before you start: [access, tools, information]

Steps
1. [One action per step]
2. [ ]
3. [ ]

If something goes wrong: [ ]
Help: [contact]
Version [ ], [date]`, checks: ['Fits on one page', 'One action per step'] },
  'Facilitator guide': { draft: `Session: [title]   Length: [ ]   Group size: [ ]
Objectives (D1): [ ]
Materials and room setup: [ ]

Time | Section | Activity | Facilitator notes and talking points | Materials
0:00 | Welcome and purpose | [ ] | [ ] | [ ]
0:15 | [ ] | [ ] | [ ] | [ ]

Debrief questions: [ ]
L1 survey and L2 check at the end: [ ]`, checks: ['Timed agenda adds up to the session length', 'L1 survey and L2 check built in'] },
  'Participant guide': { draft: `[Course title]: participant guide

What you will be able to do: [objectives in plain language]

Section 1: [ ]
Practice: [ ]
Notes: ________

Section 2: [ ]

Quick reference: [key steps]
Where to get help: [ ]`, checks: ['Matches the facilitator guide sections'] },
  'Slide deck': { draft: `Deck: [title]   Slides: [count]
Slide 1: Title and purpose
Slide 2: What is changing and why
Slide 3: What it means for you
Slides 4 to [n]: [content, one idea per slide]
Last slide: Questions and where to get help

Speaker notes on every slide.`, checks: ['One idea per slide; speaker notes on every slide', 'Uses the client template and brand'] },
  Assessment: { draft: `Assessment: [title]   Pass mark: [per K4]
Items tied to objectives (D1) and Bloom level:

# | Objective | Bloom level | Question | Correct answer | Distractors | Feedback
1 | [ ] | Apply | [ ] | [ ] | [ ] | [ ]
2 | [ ] | [ ] | [ ] | [ ] | [ ] | [ ]

Pre-test and post-test use the same items (for L2 gain).`, checks: ['Every item maps to an objective and Bloom level', 'Answer key checked by the SME'] },
  'Quick-reference card': { draft: `[Topic] at a glance

Do: [ ]
Don't: [ ]
Key steps: 1. [ ]  2. [ ]  3. [ ]
Remember: [ ]
Help: [contact]`, checks: ['Readable at arm\'s length (large type)'] },
  Simulation: { draft: `Simulation: [system or scenario]
Objective (D1): [ ]
Modes: watch, try, test

Step | What the learner sees | What they must do | Feedback if wrong
1 | [ ] | [ ] | [ ]

Practice data needed: [ ]`, checks: ['Uses practice data, never real client data'] },
  Infographic: { draft: `Title: [ ]
Main message (one sentence): [ ]
Sections: [3 to 5 short points with an icon or number each]
Source for any numbers: [ ]`, checks: ['Every number has a source', 'Text alternative provided'] },
};

// checks every draft of a kind meets, plus the client's own rules from K3 or K4
export function standardsChecks(kind, type, forms) {
  const k3 = forms?.K3?.f || {}, k4 = forms?.K4?.f || {}, out = [];
  if (kind === 'communication') {
    out.push(`Plain language${k3.reading_level_target ? `, reading level ${k3.reading_level_target}` : ''}`, `Voice and tone${k3.voice_and_tone ? `: ${k3.voice_and_tone}` : ' match K3'}`, 'Sender is an approved sender (K3)', 'Branding per K3', 'Accessible: headings, link text, alt text, no meaning by color alone');
    const row = (forms?.K3?.t?.approval_and_lead_times || []).find((r) => r.communication_type === type);
    if (row?.approved_by) out.push(`Approved by ${row.approved_by}`);
    if (row?.lead_time_business_days) out.push(`Ready ${row.lead_time_business_days} business days before sending`);
    if (k3.required_reviews_legal_hr_union) out.push(`Required reviews done: ${k3.required_reviews_legal_hr_union}`);
    out.push(...(COMM_TYPES[type]?.checks || []));
  }
  if (kind === 'material') {
    out.push(`Accessible to ${k4.accessibility_standard || 'WCAG 2.1 AA'}`, `Client style guide and template${k4.fonts_and_colors ? ` (${k4.fonts_and_colors})` : ''}`, `Named and versioned${k4.naming_and_version_rule ? `: ${k4.naming_and_version_rule}` : ' per K4'}`, 'Objectives from D1 covered', 'SME review comments resolved (V4)');
    const row = (forms?.K4?.t?.standards_by_material_type || []).find((r) => r.material_type === type);
    if (row?.max_length) out.push(`Within ${row.max_length}`);
    if (row?.reviewer) out.push(`Reviewed by ${row.reviewer}`);
    if (k4.scorm_version && ['eLearning', 'Simulation', 'Assessment'].includes(type)) out.push(`Published as ${k4.scorm_version}`);
    out.push(...(MATERIAL_TYPES[type]?.checks || []));
  }
  return out;
}
