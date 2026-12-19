// Builds the IHB-100 Word job aids (and the Word sources of the PDF aids).
// Usage: node tools/job_aids/docs.js <out_dir>
// Each aid is plain data: a list of blocks. PDFs are made from these .docx files with
// LibreOffice (tagged PDF) by tools/job_aids/build.sh.
const fs = require("fs");
const path = require("path");
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, ShadingType,
  HeadingLevel, AlignmentType, LevelFormat, Header, Footer, PageNumber, BorderStyle,
} = require("docx");

const OUT = process.argv[2] || "downloads/ihb-100";
const GOLD = "6B5214";      // dark gold: 7.5:1 on white
const FONT = "Arial";
const PAGE_W = 12240, MARGIN = 1080, CONTENT_W = PAGE_W - 2 * MARGIN; // 0.75 in margins

const run = (text, opts = {}) => {
  // **bold** inside strings; "\n" becomes a line break
  const out = [];
  String(text).split("\n").forEach((ln, i) => {
    const parts = ln.split(/(\*\*[^*]+\*\*)/).filter(Boolean);
    parts.forEach((p, j) => {
      const bold = p.startsWith("**");
      out.push(new TextRun({ text: bold ? p.slice(2, -2) : p, bold: bold || opts.bold, font: FONT, break: i > 0 && j === 0 ? 1 : undefined, ...opts }));
    });
    if (!parts.length && i > 0) out.push(new TextRun({ text: "", break: 1, font: FONT }));
  });
  return out;
};
const P = (t, o = {}) => new Paragraph({ children: run(t), spacing: { after: 120 }, ...o });
const H1 = (t) => new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun({ text: t, font: FONT })] });
const H2 = (t) => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun({ text: t, font: FONT })] });
const bullets = (items, ref = "bullets") => items.map((t) => new Paragraph({ numbering: { reference: ref, level: 0 }, children: run(t), spacing: { after: 60 } }));
const steps = (items) => bullets(items, "numbers");
const checks = (items) => items.map((t) => new Paragraph({ children: run("\u2610  " + t), spacing: { after: 80 }, indent: { left: 360, hanging: 360 } }));
const line = (label) => new Paragraph({ children: run(label + "  ______________________________________________"), spacing: { after: 160 } });
const blankLines = (n) => Array.from({ length: n }, () => new Paragraph({ spacing: { before: 120, after: 120 }, children: [new TextRun({ text: "_".repeat(80), font: FONT, color: "777777" })] }));

function table(header, rows, widths) {
  const total = widths.reduce((a, b) => a + b, 0);
  const scale = CONTENT_W / total;
  const w = widths.map((x) => Math.round(x * scale));
  w[w.length - 1] = CONTENT_W - w.slice(0, -1).reduce((a, b) => a + b, 0);
  const border = { style: BorderStyle.SINGLE, size: 4, color: "888888" };
  const borders = { top: border, bottom: border, left: border, right: border };
  const cell = (t, i, head) => new TableCell({
    width: { size: w[i], type: WidthType.DXA }, borders,
    shading: head ? { type: ShadingType.CLEAR, fill: "EFE6CF", color: "auto" } : undefined,
    margins: { top: 60, bottom: 60, left: 100, right: 100 },
    children: String(t).split("\n").map((s) => new Paragraph({ children: run(s, head ? { bold: true } : {}) })),
  });
  return new Table({
    width: { size: CONTENT_W, type: WidthType.DXA }, columnWidths: w,
    rows: [new TableRow({ tableHeader: true, children: header.map((h, i) => cell(h, i, true)) }),
           ...rows.map((r) => new TableRow({ cantSplit: true, children: r.map((c, i) => cell(c, i, false)) }))],
  });
}

const DISCLAIMER = "Educational job aid from Griffin Academy. Not legal, tax or accounting advice. Consult your own attorney and CPA.";

function doc(title, subtitle, blocks) {
  const children = [
    new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun({ text: title, font: FONT })] }),
    ...(subtitle ? [P(subtitle, { spacing: { after: 240 } })] : []),
    ...blocks.flat(),
  ];
  return new Document({
    creator: "Griffin Consulting", title, description: `${title}. IHB-100 Inclusive Hiring for Small Businesses job aid.`,
    styles: {
      default: { document: { run: { font: FONT, size: 22 } } },
      paragraphStyles: [
        { id: "Title", name: "Title", basedOn: "Normal", run: { font: FONT, size: 36, bold: true, color: GOLD }, paragraph: { spacing: { before: 0, after: 120 }, keepNext: true } },
        { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: FONT, size: 28, bold: true, color: GOLD }, paragraph: { spacing: { before: 280, after: 120 }, keepNext: true, outlineLevel: 0 } },
        { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: FONT, size: 24, bold: true, color: "222222" }, paragraph: { spacing: { before: 200, after: 80 }, keepNext: true, outlineLevel: 1 } },
      ],
    },
    numbering: { config: [
      { reference: "bullets", levels: [{ level: 0, format: LevelFormat.BULLET, text: "\u2022", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 270 } } } }] },
      { reference: "numbers", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 360 } } } }] },
    ] },
    sections: [{
      properties: { page: { size: { width: PAGE_W, height: 15840 }, margin: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN } } },
      headers: { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: "Griffin Academy \u00b7 IHB-100 Inclusive Hiring for Small Businesses", font: FONT, size: 16, color: "555555" })] })] }) },
      footers: { default: new Footer({ children: [new Paragraph({ children: [new TextRun({ text: DISCLAIMER + "  Page ", font: FONT, size: 16, color: "555555" }), new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 16, color: "555555" })] })] }) },
      children,
    }],
  });
}

// ---------------------------------------------------------------- the aids
const AIDS = {};

AIDS["accessible-hiring-audit"] = doc("20-Point Accessible Hiring Audit", "Module 2. Walk your workplace and hiring process as an applicant would. Mark each point Yes, No or Not sure, then sort every No into a bucket: Fix now (no cost), Fix soon (low cost) or Plan and budget.", [
  table(["#", "Check", "Yes / No / Not sure", "Bucket and notes"], [
    ["1", "A step-free route from parking or the sidewalk to the entrance", "", ""],
    ["2", "Doors open with little force or have an automatic opener", "", ""],
    ["3", "Clear paths at least 36 inches wide through work areas", "", ""],
    ["4", "A restroom that a person using a wheelchair can use", "", ""],
    ["5", "Workstations that can be raised, lowered or rearranged", "", ""],
    ["6", "Signs and labels in large, high-contrast print", "", ""],
    ["7", "A quiet space for interviews or breaks", "", ""],
    ["8", "Careers page or job posting works with a keyboard alone", "", ""],
    ["9", "Application form has labelled fields and works with a screen reader", "", ""],
    ["10", "Applicants can apply another way, such as email or phone", "", ""],
    ["11", "Scheduling, timekeeping and payroll apps work with screen readers and zoom", "", ""],
    ["12", "Point-of-sale system usable with limited reach or vision, or has an alternative", "", ""],
    ["13", "Automated screening tools checked for accessibility and for screening out qualified people", "", ""],
    ["14", "Every job posting says how to request an accommodation", "", ""],
    ["15", "One named person handles accommodation requests during hiring", "", ""],
    ["16", "Interview questions can be shared in advance on request", "", ""],
    ["17", "Interviews can be held in person, by phone or by video", "", ""],
    ["18", "You know what your lease allows before changing the building", "", ""],
    ["19", "Emergency plan covers people with mobility, hearing or vision disabilities", "", ""],
    ["20", "You know whether barrier-removal spending may qualify for IRC \u00a744 or \u00a7190 (ask your CPA)", "", ""],
  ], [5, 55, 15, 25]),
  H1("Quick tests you can run today"),
  bullets([
    "Apply to your own job using only the Tab and Enter keys.",
    "Turn on your phone's screen reader (VoiceOver or TalkBack) and try your application.",
    "Walk from the parking lot to your interview space with a rolling cart. Note every step, heavy door or narrow spot.",
    "If you rent, read the alterations section of your lease before any permanent change, and get approval in writing.",
  ]),
]);

AIDS["partner-directory"] = doc("Four-State Partner Directory", "Module 3. Public partners that refer candidates, support new hires and process training contracts, usually at no cost to employers. Contact details verified December 2026; agencies change numbers, so check the website if a number fails.", [
  H1("Vocational Rehabilitation (VR) business services"),
  table(["State", "Agency", "Contact"], [
    ["Arkansas", "Arkansas Rehabilitation Services, Business Services (Division of Workforce Services)", "501-296-1665\ndws.arkansas.gov/ar-rehabilitation-services/business-services"],
    ["Kansas", "Kansas Rehabilitation Services (Department for Children and Families)", "dcf.ks.gov/services/RS/Pages/RSEmployers.aspx"],
    ["Missouri", "Missouri Vocational Rehabilitation (DESE)", "573-751-3251 or 877-222-8963\ninfo@vr.dese.mo.gov\ndese.mo.gov/adult-learning-rehabilitation-services/vocational-rehabilitation"],
    ["Missouri (Joplin district: Barry, Barton, Jasper, Lawrence, McDonald, Newton)", "Missouri Vocational Rehabilitation, Joplin office", "417-629-3067 or 877-222-8964"],
    ["Missouri", "Rehabilitation Services for the Blind (Department of Social Services)", "dss.mo.gov/fsd/rsb"],
    ["Oklahoma", "Oklahoma Department of Rehabilitation Services, Business Services Program", "800-845-8476\noklahoma.gov/okdrs/employers/bsp.html"],
  ], [18, 42, 40]),
  H1("Workforce centers and On-the-Job Training"),
  P("Your local workforce board runs On-the-Job Training contracts through its job centers. Find the board for your county at the website below."),
  table(["State", "Workforce system"], [
    ["Arkansas", "Arkansas Workforce Centers: dws.arkansas.gov/employers"],
    ["Kansas", "KANSASWORKS: kansasworks.com"],
    ["Missouri", "Missouri Job Centers: jobs.mo.gov"],
    ["Oklahoma", "Oklahoma Works: oklahomaworks.gov"],
    ["Any state", "American Job Center finder: careeronestop.org"],
  ], [20, 80]),
  H1("Backup referral partners"),
  bullets([
    "**Centers for Independent Living:** find yours at ilru.org (directory of CILs).",
    "**The Arc and Goodwill:** local chapters often run employment programs.",
    "**Community college disability services offices.**",
  ]),
  H1("Free help for employers"),
  bullets([
    "**Job Accommodation Network (JAN):** free, confidential accommodation ideas. askjan.org",
    "**ADA National Network:** questions about ADA requirements. adata.org",
    "**IRS Form 8826 (Disabled Access Credit):** irs.gov/pub/irs-pdf/f8826.pdf",
  ]),
  H1("For candidates (share, never require)"),
  bullets([
    "**Ticket to Work and WIPA benefits counseling:** free advice on how earnings affect disability benefits. choosework.ssa.gov",
  ]),
  H1("My local contacts"),
  table(["Partner", "Name", "Phone / email", "Date contacted"], [["VR business services", "", "", ""], ["Workforce board / job center", "", "", ""], ["Backup partner", "", "", ""], ["Backup partner", "", "", ""]], [30, 25, 30, 15]),
]);

AIDS["partner-outreach-email-template"] = doc("Partner Outreach Email Template", "Module 3. Copy the email, replace the bracketed text and send it to your VR business services team and at least one backup partner. Attach your job description.", [
  H1("Email to Vocational Rehabilitation business services"),
  P("**Subject:** Hiring: [job title], [hours] hours/week, [city]"),
  P("Hello [name or Business Services team],"),
  P("I own [business name], a [type of business] with [number] employees in [city, state]. We are hiring a [job title] for [hours] hours a week at $[pay] per hour, starting [date]."),
  P("The main duties are:"),
  bullets(["[Essential function 1]", "[Essential function 2]", "[Essential function 3]"]),
  P("The job description is attached. We welcome applicants referred by your office, and we are open to discussing job coaching and on-the-job training support."),
  P("Could we set up a short call this week or next? I am available [days and times]. You can reach me at [phone] or reply to this email."),
  P("Thank you,"),
  P("[Your name]\n[Title], [business name]\n[Phone] \u00b7 [Email]"),
  H1("Email to a workforce board about On-the-Job Training"),
  P("**Subject:** On-the-Job Training contract question: [job title]"),
  P("Hello [name],"),
  P("[Business name] is hiring a [job title] at $[pay] per hour. I would like to learn whether this role could be supported by an On-the-Job Training contract. Could you tell me:"),
  bullets(["Whether a candidate I am considering may qualify", "The reimbursement percentage and the number of training hours you cover", "The records you need from me and how often", "When and how reimbursement is paid"]),
  P("Thank you,\n[Your name] \u00b7 [Phone] \u00b7 [Email]"),
  H1("Before you send"),
  checks(["The email describes the work, not the kind of person you want", "Pay and hours are included", "The role is also posted on your usual job channels"]),
]);

AIDS["cpa-handoff-sheet"] = doc("CPA Handoff Sheet", "Module 3. Give this sheet to your CPA or bookkeeper with your receipts. Your CPA decides whether and how any tax provision applies.", [
  H1("Business information"),
  line("Business name"), line("Tax year"), line("Prior-year gross receipts ($)"), line("Prior-year full-time employees"),
  H1("Accessibility spending this year"),
  table(["Date", "Item or service", "Barrier removed / who it helps", "Amount ($)", "Receipt attached"], [["", "", "", "", "\u2610"], ["", "", "", "", "\u2610"], ["", "", "", "", "\u2610"], ["", "", "", "", "\u2610"], ["", "", "", "", "\u2610"]], [12, 28, 32, 14, 14]),
  H1("Provisions to review with your CPA"),
  bullets([
    "**IRC \u00a744 Disabled Access Credit (Form 8826):** for eligible small businesses; 50% of eligible access spending between $250 and $10,250, up to $5,000 a year.",
    "**IRC \u00a7190 barrier-removal deduction:** up to $15,000 a year for removing architectural and transportation barriers.",
    "The same dollars cannot be counted for both. Your CPA decides how to split them.",
  ]),
  H1("On-the-Job Training reimbursements received"),
  table(["Workforce board", "Employee role", "Period", "Amount received ($)"], [["", "", "", ""], ["", "", "", ""]], [30, 30, 20, 20]),
  P("Rules as of December 2026. Tax law changes; your CPA confirms current rules."),
]);

const STARTERS = {
  "Retail and caf\u00e9": ["Open and close the register", "Take orders at the counter", "Prepare drinks or food at peak", "Restock shelves or displays", "Receive and check deliveries", "Count inventory", "Price and label items", "Clean the dining or sales floor", "Wash dishes or equipment", "Answer phone orders", "Process online orders", "Post on social media", "Enter invoices", "Build the weekly schedule", "Train new staff"],
  "Warehouse and fulfillment": ["Receive inbound shipments", "Check items against packing lists", "Put away stock", "Pick orders", "Pack orders", "Label and stage shipments", "Count cycle inventory", "Scan and log shipments", "Prepare packing materials", "Operate a forklift or pallet jack", "Clean and organize aisles", "Process returns", "Update the inventory system", "Load trucks", "Inspect for damage"],
  "Office and administration": ["Greet visitors", "Answer phones", "Schedule appointments", "Enter data", "File and scan documents", "Process mail", "Prepare invoices", "Reconcile accounts", "Order supplies", "Update the website", "Prepare reports", "Run payroll inputs", "Manage email inboxes", "Digitize old records", "Coordinate meetings"],
  "Light manufacturing": ["Set up machines", "Run production equipment", "Assemble parts", "Inspect quality", "Package finished goods", "Label products", "Record production counts", "Clean work cells", "Stock line-side materials", "Maintain tools", "Prepare kits of parts", "Log scrap and rework", "Move materials between stations", "Update work orders", "Complete safety checks"],
  "Hospitality": ["Check guests in and out", "Answer reservations calls", "Clean guest rooms", "Launder linens", "Stock housekeeping carts", "Set up meeting rooms", "Prepare breakfast service", "Wash dishes", "Maintain grounds", "Respond to guest requests", "Inventory amenities", "Process payments", "Update online listings", "Deep clean common areas", "Fold and sort laundry"],
};
AIDS["task-card-set"] = doc("Task Card Set", "Module 4. Start from your industry list, cross off what you don't do, and add what's missing. Then copy each task onto a card (last page) or into the Restructuring Planner workbook. Each list is a sample of common tasks; most businesses end up with 40 to 60.", [
  ...Object.entries(STARTERS).map(([ind, list]) => [H1(ind), ...bullets(list)]),
  H1("Unmet needs: work falling through the cracks"),
  ...blankLines(6),
  H1("Task card (copy one per task)"),
  table(["Field", "Answer"], [
    ["Task", ""], ["Current role and pay", ""], ["Essential or marginal for that role?", ""], ["Hours per week", ""], ["Fixed time or anytime?", ""], ["Demands: physical, sensory, or thinking and organizing", ""], ["Unmet need? (yes / no)", ""],
  ], [40, 60]),
  P("Describe the work itself, never the kind of person who does it."),
]);

AIDS["job-description-template"] = doc("ADA-Informed Job Description Template", "Module 4. Essential functions first, written as outcomes. Date the description and save a copy before you post the job. This template is educational and is not a legal guarantee.", [
  line("Job title"), line("Department"), line("Reports to"), line("Hours per week and schedule"), line("Pay range"), line("Date written"),
  H1("Purpose of the role"),
  P("[One or two sentences: why this job exists and what it delivers.]"),
  H1("Essential functions"),
  P("List the core duties the job exists to do. Write each as an outcome (\"move stock from the delivery area to shelves\"), not a method, unless the method truly is the job. Include the approximate share of time."),
  table(["Essential function (outcome)", "Approx. % of time", "Why it is essential"], [["", "", ""], ["", "", ""], ["", "", ""], ["", "", ""]], [55, 15, 30]),
  H1("Marginal functions"),
  P("Occasional tasks that others could do. These can be reassigned or swapped."),
  ...blankLines(3),
  H1("Job features"),
  table(["Feature", "Description"], [["Schedule", ""], ["Setting (noise, indoor or outdoor, seated or standing)", ""], ["Pace and routine", ""], ["Tools and technology", ""], ["Physical demands tied to essential functions only", ""]], [40, 60]),
  H1("Qualifications"),
  P("Only skills, experience or licenses needed for the essential functions."),
  ...blankLines(3),
  H1("Accommodation statement"),
  P("Example: \"We provide reasonable accommodations to applicants and employees. To request one, contact [name] at [phone or email].\""),
  H1("Growth path"),
  P("What would a raise or promotion require? [Skills, cross-training, timeline]"),
  H1("Before posting"),
  checks(["Essential functions come first and are written as outcomes", "No requirement describes a type of person", "Dated copy saved"]),
]);

AIDS["job-ad-checklist"] = doc("Job Ad Checklist", "Module 5. Run every job ad through this list before you post it.", [
  H1("Content"),
  checks([
    "The ad leads with what the person will do",
    "Every requirement is tied to an essential function",
    "No driver's license requirement unless the job involves driving",
    "No lifting requirement unless lifting is an essential function, with the real weight",
    "Job features listed: hours, schedule, setting, pace",
    "Pay range included",
    "Accommodation statement with a named contact",
    "Plain words: no jargon, no \"rock star,\" \"ninja\" or \"high-energy\"",
  ]),
  H1("The three-question review"),
  steps(["Is every requirement an essential function?", "Is the role posted on mainstream channels?", "Does anything describe a type of person rather than the work?"]),
  H1("Where to post"),
  checks(["Your website or storefront", "At least one mainstream job board", "VR business services", "Your American Job Center or workforce center", "At least one backup partner"]),
  H1("Accessible format"),
  checks(["Text, not an image of text", "Works with a screen reader and a keyboard", "Applicants can also apply by email or phone"]),
]);

AIDS["interview-guide"] = doc("Interview Guide", "Module 5. A 20-minute skills-based interview. Use the same core questions and work sample for every candidate, score right after, and offer the questions in advance to anyone who asks.", [
  line("Role"), line("Candidate"), line("Interviewer"), line("Date"),
  H1("Opening (2 minutes)"),
  P("Thank the candidate, describe the job in two sentences, and explain the plan: three questions, a short work sample, then their questions."),
  H1("Core questions (8 minutes)"),
  table(["Question", "What a strong answer shows", "Score 1\u20135"], [
    ["This job includes [essential function]. Can you do that, with or without an accommodation?", "Clear understanding of the task", ""],
    ["Tell me about a time you [did a task like this one]. What did you do, step by step?", "Specific, relevant experience", ""],
    ["What would you do if [realistic situation in this job]?", "Sound judgment for this setting", ""],
  ], [50, 35, 15]),
  H1("Work sample (7 minutes)"),
  P("Describe a short, real task every candidate does, such as sorting ten invoices, setting up a display or taking a phone order."),
  ...blankLines(2),
  table(["Sample criterion", "Score 1\u20135"], [["Accuracy", ""], ["Follows the steps", ""], ["Quality of result", ""]], [80, 20]),
  H1("Candidate questions (3 minutes)"),
  ...blankLines(2),
  H1("Rules for every interview"),
  bullets([
    "Ask only about the job's essential functions. Never ask about disability, health, medications, workers' compensation or government benefits.",
    "If a candidate mentions a health condition, return to the job: describe the essential functions and ask whether they can do them, with or without an accommodation.",
    "Say yes to simple interview accommodations: a quiet room, extra time, questions in writing.",
    "Write scores within 15 minutes of the interview.",
  ]),
  H1("Total score"),
  line("Questions (out of 15)"), line("Work sample (out of 15)"), line("Total (out of 30)"),
]);

AIDS["pre-offer-questions-card"] = doc("Pre-Offer Questions Card", "Module 5. Keep this card with you during interviews.", [
  table(["You may", "You may not ask"], [
    ["Ask whether the candidate can perform the essential functions, with or without an accommodation", "Whether the candidate has a disability"],
    ["Ask everyone in the same job to describe or show how they would do a task", "About medical history, conditions or medications"],
    ["Describe the schedule, setting and physical demands of the job", "Whether they have filed for workers' compensation"],
    ["Offer simple accommodations for the interview itself", "Whether they receive government benefits (SSI, SSDI, Medicaid)"],
  ], [50, 50]),
  H1("If a candidate mentions a health condition"),
  steps(["Thank them.", "Return to the job: describe the essential functions.", "Ask whether they can do them, with or without an accommodation.", "Do not ask about the condition."]),
  H1("After an offer"),
  P("You may require a medical exam only if you require it of everyone entering the same job. Results stay confidential, in a separate medical file."),
]);

AIDS["interactive-process-checklist"] = doc("Interactive Process Checklist", "Module 6. Use when an applicant or employee asks for a change at work for a medical reason. No special words are needed for a request to count. Keep this form in the separate, restricted medical file, not the personnel file.", [
  line("Employee or applicant"), line("Role"), line("Date request received"), line("Handled by"),
  table(["Step", "What to do", "Date done", "Notes"], [
    ["1. Acknowledge", "Thank the person and confirm you heard the request", "", ""],
    ["2. Discuss", "Talk about which part of the job is hard and why", "", ""],
    ["3. Document if needed", "If the need is not obvious, ask for reasonable documentation of the limitation, not a full medical history", "", ""],
    ["4. Explore", "Look at options together; check askjan.org for ideas", "", ""],
    ["5. Choose", "Pick an effective option; consider the employee's preference", "", ""],
    ["6. Implement and follow up", "Put it in place; check in after two weeks", "", ""],
  ], [18, 44, 13, 25]),
  H1("Options considered"),
  table(["Option", "Cost ($)", "Effective?", "Chosen?"], [["", "", "", "\u2610"], ["", "", "", "\u2610"], ["", "", "", "\u2610"]], [55, 15, 15, 15]),
  H1("Confidentiality"),
  bullets(["Share only what a supervisor needs to make the change work (for example, the new schedule, not the reason).", "If coworkers ask: \"We set up each job so people can do their best work. If you need something, let me know.\""]),
]);

AIDS["procedure-template"] = doc("Plain-Language Procedure Template", "Module 6. One action per step, in the words your team actually uses. Post it where the work happens, then test it with someone new.", [
  line("Task"), line("Role"), line("When it happens"), line("Tools needed"), line("Written by and date"),
  H1("Steps"),
  table(["#", "Action (one per step)", "Photo or note"], Array.from({ length: 10 }, (_, i) => [String(i + 1), "", ""]), [6, 64, 30]),
  H1("Done right looks like"),
  ...blankLines(2),
  H1("If something goes wrong"),
  P("Who to ask: ______________________"),
  H1("Example: opening the register"),
  steps(["Unlock the drawer with the key in the office.", "Count the starting cash: $150.", "Write the count on the open sheet.", "Turn on the card reader.", "Run a $0 test sale.", "Tell the shift lead the register is open."]),
]);

AIDS["job-coach-agreement"] = doc("Job Coach Agreement", "Module 6. Sign at the start of job coaching. The supervisor directs the work; the job coach supports learning and steps back over time.", [
  line("Employee"), line("Role"), line("Supervisor"), line("Job coach and agency"), line("Start date"),
  H1("Roles"),
  table(["The supervisor", "The job coach"], [
    ["Assigns and directs daily work", "Helps the employee learn the tasks and routines"],
    ["Sets expectations and gives feedback, as with any employee", "Suggests tools, prompts or methods that help"],
    ["Handles performance and scheduling", "Shares progress with the supervisor and employee"],
    ["Keeps medical information confidential", "Reduces time on site as the employee gains confidence"],
  ], [50, 50]),
  H1("Fading plan"),
  table(["Phase", "Coach time on site", "Target dates"], [["Weeks 1\u20132", "", ""], ["Weeks 3\u20134", "", ""], ["Weeks 5\u20138", "", ""], ["After week 8", "Check-ins only", ""]], [30, 35, 35]),
  H1("Check-ins"),
  P("The supervisor, coach and employee meet every ______ weeks for 15 minutes."),
  H1("Signatures"),
  line("Supervisor"), line("Job coach"), line("Employee"), line("Date"),
]);

AIDS["check-in-forms"] = doc("30- and 90-Day Check-In Forms", "Module 6. Use the 30-day form with the new hire, their supervisor and one coworker. Use the 90-day form to compare results with your Module 1 baseline. Talk about tasks and schedules, never about anyone's disability.", [
  H1("30-day check-in"),
  line("New hire"), line("Role"), line("Date"),
  table(["Question", "New hire", "Supervisor", "Coworker"], [
    ["What is working well?", "", "", ""],
    ["What is getting in the way?", "", "", ""],
    ["Is the workload balanced? (yes / no)", "", "", ""],
    ["One change to make this month", "", "", ""],
  ], [34, 22, 22, 22]),
  P("Workload problems found: fix within 5 business days. Owner initials: ____"),
  H1("90-day check-in"),
  table(["Measure", "Baseline (Module 1)", "Now", "Change"], [["Separations in the area (annualized)", "", "", ""], ["Average days to fill an opening", "", "", ""], ["New hire still employed? (yes / no)", "", "", ""], ["Team pulse: share who agree the change is working", "", "", ""]], [40, 20, 20, 20]),
  H1("6- and 12-month growth review"),
  bullets(["What has the person mastered?", "What could they learn next (cross-training)?", "What would a raise or promotion require, and by when?"]),
  ...blankLines(4),
]);

AIDS["supervisor-pocket-guide"] = doc("Supervisor Pocket Guide", "Module 6. The essentials for shift leads and supervisors. Print double-sided and keep it handy.", [
  H1("Hiring"),
  bullets(["Ask about the job's essential functions only.", "Never ask about disability, health, medications, workers' comp or benefits.", "Use the same questions and work sample for everyone."]),
  H1("Accommodation requests"),
  bullets(["No special words needed: \"I'm struggling with X because of a medical issue\" counts.", "Thank the person and tell the owner or change lead the same day.", "Never promise or refuse on the spot; follow the Interactive Process Checklist."]),
  H1("Confidentiality"),
  bullets(["Medical information stays in the restricted medical file.", "You may know what changed (schedule, tools), not why.", "If coworkers ask: \"We set up each job so people can do their best work. If you need something, let me know.\""]),
  H1("Job coaches"),
  bullets(["You direct the work. The coach supports learning and steps back over time."]),
  H1("Leading the change"),
  bullets(["Talk about tasks and schedules, never anyone's disability.", "Report workload concerns weekly; fixes happen within 5 business days.", "Recognize the team when the new setup works."]),
  H1("Safety"),
  bullets(["Know the emergency plan, including evacuation buddies and visual alarms.", "Safety concerns must rest on facts about the job, not assumptions about a person."]),
]);

fs.mkdirSync(OUT, { recursive: true });
(async () => {
  for (const [name, d] of Object.entries(AIDS)) {
    fs.writeFileSync(path.join(OUT, `${name}.docx`), await Packer.toBuffer(d));
    console.log("docx", name);
  }
})();
