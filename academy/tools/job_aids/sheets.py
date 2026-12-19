#!/usr/bin/env python3
"""Build the IHB-100 Excel job aids. Usage: python3 tools/job_aids/sheets.py <out_dir>

Conventions in every workbook: yellow cells are inputs, everything else is a formula or label.
Each workbook opens on a "Start here" note naming the cells to fill in, with one example row.
"""
import sys
from pathlib import Path
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.comments import Comment

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "downloads/ihb-100")
OUT.mkdir(parents=True, exist_ok=True)

F = "Arial"
BODY = Font(name=F, size=11)
BOLD = Font(name=F, size=11, bold=True)
HEAD = Font(name=F, size=11, bold=True, color="FFFFFF")
TITLE = Font(name=F, size=16, bold=True, color="6B5214")
NOTE = Font(name=F, size=10, italic=True, color="444444")
INPUT = PatternFill("solid", fgColor="FFF2A8")
HEADFILL = PatternFill("solid", fgColor="4A3B12")
OUTFILL = PatternFill("solid", fgColor="EFE6CF")
THIN = Side(style="thin", color="999999")
BOX = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
WRAP = Alignment(wrap_text=True, vertical="top")
FOOT = "Educational job aid from Griffin Academy (IHB-100). Not legal, tax or accounting advice. Consult your own attorney and CPA."


def new(title, intro):
    wb = Workbook()
    ws = wb.active
    ws.title = "Start here"
    ws["A1"] = title
    ws["A1"].font = TITLE
    row = 3
    for line in intro:
        ws.cell(row=row, column=1, value=line).font = BODY
        ws.cell(row=row, column=1).alignment = WRAP
        row += 1
    ws.cell(row=row + 1, column=1, value="Yellow cells are for you to fill in. Other cells calculate automatically.").font = BOLD
    ws.cell(row=row + 1, column=1).fill = INPUT
    ws.cell(row=row + 3, column=1, value=FOOT).font = NOTE
    ws.column_dimensions["A"].width = 110
    return wb


def header(ws, row, labels, widths=None):
    for i, lab in enumerate(labels, 1):
        c = ws.cell(row=row, column=i, value=lab)
        c.font, c.fill, c.alignment, c.border = HEAD, HEADFILL, Alignment(wrap_text=True, vertical="center"), BOX
    if widths:
        for i, w in enumerate(widths, 1):
            ws.column_dimensions[c.column_letter if False else ws.cell(row=row, column=i).column_letter].width = w
    ws.freeze_panes = ws.cell(row=row + 1, column=1)


def cell(ws, ref, value=None, fmt=None, inp=False, bold=False, out=False):
    c = ws[ref]
    if value is not None:
        c.value = value
    c.font = BOLD if bold else BODY
    c.border = BOX
    c.alignment = WRAP
    if inp:
        c.fill = INPUT
    if out:
        c.fill = OUTFILL
    if fmt:
        c.number_format = fmt
    return c


def dv_list(ws, options, rng):
    dv = DataValidation(type="list", formula1='"' + ",".join(options) + '"', allow_blank=True)
    ws.add_data_validation(dv)
    dv.add(rng)


MONEY = '$#,##0.00;($#,##0.00);"-"'
MONEY0 = '$#,##0;($#,##0);"-"'
PCT = '0.0%;(0.0%);"-"'


# ------------------------------------------------------------------ Coverage Checker
def coverage():
    wb = new("Coverage Checker", [
        "Module 1. Select your state and enter how many people you employ (full- and part-time).",
        "The result shows which disability-discrimination laws likely apply. Thresholds have details on who counts and when, so confirm with your attorney.",
    ])
    ws = wb.create_sheet("Checker")
    ws["A1"] = "Coverage Checker"; ws["A1"].font = TITLE
    cell(ws, "A3", "Your state", bold=True); cell(ws, "B3", "MO", inp=True)
    dv_list(ws, ["AR", "KS", "MO", "OK"], "B3")
    cell(ws, "A4", "Number of employees", bold=True); cell(ws, "B4", 8, "0", inp=True)
    header(ws, 6, ["Law", "Applies in", "Covers employers with at least", "Likely applies to you?"])
    laws = [("Federal ADA, Title I", "ALL", 15), ("Arkansas Civil Rights Act of 1993", "AR", 9),
            ("Kansas Act Against Discrimination", "KS", 4), ("Missouri Human Rights Act", "MO", 6),
            ("Oklahoma Anti-Discrimination Act", "OK", 1)]
    for i, (law, st, n) in enumerate(laws, 7):
        cell(ws, f"A{i}", law); cell(ws, f"B{i}", "All states" if st == "ALL" else st); cell(ws, f"C{i}", n, "0")
        st_test = "TRUE" if st == "ALL" else f'$B$3="{st}"'
        cell(ws, f"D{i}", f'=IF({st_test},IF($B$4>=C{i},"Likely yes","Below threshold"),"Not your state")', out=True)
    cell(ws, "A13", "Thresholds as of December 2026. Oklahoma's threshold is on the attorney review list. Sources: RSMo 213.010; K.S.A. 44-1002; Ark. Code 16-123-102; 25 O.S. 1101-1706; ADA Title I (42 U.S.C. 12111).").font = NOTE
    ws.column_dimensions["A"].width = 40; ws.column_dimensions["B"].width = 14; ws.column_dimensions["C"].width = 22; ws.column_dimensions["D"].width = 22
    wb.save(OUT / "coverage-checker.xlsx")


# ------------------------------------------------------------------ Baseline Worksheet
def baseline():
    wb = new("Baseline Worksheet", [
        "Module 1. Record three numbers for the area you chose (one department, one role, or the whole business).",
        "Keep this file. In Module 6 you compare your 90-day results against it.",
        "The example values are a 12-person cafe's morning shift. Replace them with yours.",
    ])
    ws = wb.create_sheet("Baseline")
    ws["A1"] = "Baseline Worksheet"; ws["A1"].font = TITLE
    rows = [
        ("Area measured", "Morning shift", None, True),
        ("Date recorded", "2026-12-19", None, True),
        ("People normally employed in this area", 6, "0", True),
        ("People who left in the last 12 months", 5, "0", True),
        ("Average hourly wage ($)", 15.5, MONEY, True),
        ("Average days an opening stayed unfilled", 21, "0", True),
        ("Hours per day the open shift needs covering", 6, "0.0", True),
        ("Recruiting cost per hire ($)", 1300, MONEY0, True),
    ]
    for i, (lab, val, fmt, inp) in enumerate(rows, 3):
        cell(ws, f"A{i}", lab, bold=True); cell(ws, f"B{i}", val, fmt, inp=inp)
    ws["B10"].comment = Comment("Default: SHRM 2026 median nonexecutive cost per hire ($1,300). Use your own figure if you know it.", "Griffin Academy")
    cell(ws, "A12", "Results", bold=True)
    outs = [
        ("Annual turnover rate", "=IFERROR(B6/B5,0)", PCT),
        ("Recruiting cost for a year of turnover ($)", "=B6*B10", MONEY0),
        ("Open-shift hours covered by others in a year", "=B6*B8*B9", "#,##0"),
        ("Overtime premium if those hours are paid at time-and-a-half ($)", "=B6*B8*B9*B7*0.5", MONEY0),
        ("Estimated yearly cost of turnover in this area ($)", "=B14+B16", MONEY0),
    ]
    for i, (lab, f, fmt) in enumerate(outs, 13):
        cell(ws, f"A{i}", lab); cell(ws, f"B{i}", f, fmt, out=True)
    cell(ws, "A19", "This is a conservative estimate: it leaves out lost sales, training time and the owner's own hours. Assumption: covered hours cost an extra half of the hourly wage (overtime at 1.5x).").font = NOTE
    ws.column_dimensions["A"].width = 62; ws.column_dimensions["B"].width = 18
    wb.save(OUT / "baseline-worksheet.xlsx")


# ------------------------------------------------------------------ Accessible Hiring Audit
AUDIT = [
    ("Physical", "A step-free route from parking or the sidewalk to the entrance"),
    ("Physical", "Doors open with little force or have an automatic opener"),
    ("Physical", "Clear paths at least 36 inches wide through work areas"),
    ("Physical", "A restroom that a person using a wheelchair can use"),
    ("Physical", "Workstations that can be raised, lowered or rearranged"),
    ("Physical", "Signs and labels in large, high-contrast print"),
    ("Physical", "A quiet space for interviews or breaks"),
    ("Digital", "Careers page or job posting works with a keyboard alone"),
    ("Digital", "Application form has labelled fields and works with a screen reader"),
    ("Digital", "Applicants can apply another way, such as email or phone"),
    ("Digital", "Scheduling, timekeeping and payroll apps work with screen readers and zoom"),
    ("Digital", "Point-of-sale system usable with limited reach or vision, or has an alternative"),
    ("Digital", "Automated screening tools checked for accessibility and screening out qualified people"),
    ("Hiring process", "Every job posting says how to request an accommodation"),
    ("Hiring process", "One named person handles accommodation requests during hiring"),
    ("Hiring process", "Interview questions can be shared in advance on request"),
    ("Hiring process", "Interviews can be held in person, by phone or by video"),
    ("Lease and safety", "You know what your lease allows before changing the building"),
    ("Lease and safety", "Emergency plan covers people with mobility, hearing or vision disabilities"),
    ("Lease and safety", "You know whether barrier-removal spending may qualify for IRC 44 or 190 (ask your CPA)"),
]


def audit():
    wb = new("20-Point Accessible Hiring Audit", [
        "Module 2. For each point choose Yes, No or Not sure. For every No, choose a bucket and estimate the cost.",
        "Row 1 shows an example answer. The Summary sheet counts your results.",
    ])
    ws = wb.create_sheet("Audit")
    header(ws, 1, ["#", "Area", "Check", "Answer", "Bucket", "Estimated cost ($)", "Notes"], [5, 16, 60, 12, 18, 16, 36])
    for i, (area, chk) in enumerate(AUDIT, 2):
        cell(ws, f"A{i}", i - 1, "0"); cell(ws, f"B{i}", area); cell(ws, f"C{i}", chk)
        for col in "DEFG":
            cell(ws, f"{col}{i}", None, MONEY0 if col == "F" else None, inp=True)
    ws["D2"], ws["E2"], ws["F2"], ws["G2"] = "No", "Fix soon", 0, "Example: move display rack to widen aisle; free"
    dv_list(ws, ["Yes", "No", "Not sure"], "D2:D21")
    dv_list(ws, ["Fix now", "Fix soon", "Plan and budget"], "E2:E21")
    s = wb.create_sheet("Summary")
    header(s, 1, ["Result", "Count"], [30, 12])
    for i, (lab, f) in enumerate([
        ("Yes", '=COUNTIF(Audit!D2:D21,"Yes")'), ("No", '=COUNTIF(Audit!D2:D21,"No")'), ("Not sure", '=COUNTIF(Audit!D2:D21,"Not sure")'),
        ("Not answered", '=20-SUM(B2:B4)'), ("Fix now", '=COUNTIF(Audit!E2:E21,"Fix now")'), ("Fix soon", '=COUNTIF(Audit!E2:E21,"Fix soon")'),
        ("Plan and budget", '=COUNTIF(Audit!E2:E21,"Plan and budget")'), ("Estimated cost of all fixes ($)", "=SUM(Audit!F2:F21)")], 2):
        cell(s, f"A{i}", lab); cell(s, f"B{i}", f, MONEY0 if "$" in lab else "0", out=True)
    wb.save(OUT / "accessible-hiring-audit.xlsx")


# ------------------------------------------------------------------ ROI Workbook
def roi():
    wb = new("ROI Workbook", [
        "Module 3. Enter your costs, then only the benefits you can document: an OJT reimbursement your workforce board confirmed,",
        "tax amounts your CPA confirmed, and turnover savings measured against your baseline.",
        "The example values are the course's conservative Missouri example. Replace them with yours.",
    ])
    ws = wb.create_sheet("ROI")
    ws["A1"] = "First-year return on investment"; ws["A1"].font = TITLE
    cell(ws, "A3", "Costs", bold=True)
    costs = [("Course fee ($)", 49.99, MONEY), ("Accommodation spending ($)", 300, MONEY),
             ("Hours you and supervisors spend on training and planning", 6, "0.0"), ("Average hourly pay of those people ($)", 32, MONEY)]
    for i, (lab, v, fmt) in enumerate(costs, 4):
        cell(ws, f"A{i}", lab); cell(ws, f"B{i}", v, fmt, inp=True)
    cell(ws, "A8", "Staff time cost ($)"); cell(ws, "B8", "=B6*B7", MONEY, out=True)
    cell(ws, "A9", "Total costs ($)", bold=True); cell(ws, "B9", "=B4+B5+B8", MONEY, out=True)
    cell(ws, "A11", "Benefits (documented only)", bold=True)
    cell(ws, "A12", "New hire's hourly wage under an OJT contract ($)"); cell(ws, "B12", 18, MONEY, inp=True)
    cell(ws, "A13", "Training hours your board will reimburse"); cell(ws, "B13", 500, "0", inp=True)
    cell(ws, "A14", "Reimbursement rate your board confirmed"); cell(ws, "B14", 0.5, PCT, inp=True)
    cell(ws, "A15", "OJT reimbursement ($)"); cell(ws, "B15", "=B12*B13*B14", MONEY, out=True)
    cell(ws, "A16", "IRC 44 credit your CPA confirmed ($)"); cell(ws, "B16", 0, MONEY, inp=True)
    cell(ws, "A17", "Tax value of IRC 190 deduction your CPA confirmed ($)"); cell(ws, "B17", 0, MONEY, inp=True)
    cell(ws, "A18", "Turnover savings measured against your baseline ($)"); cell(ws, "B18", 0, MONEY, inp=True)
    cell(ws, "A19", "Total benefits ($)", bold=True); cell(ws, "B19", "=B15+B16+B17+B18", MONEY, out=True)
    cell(ws, "A21", "Net benefit ($)", bold=True); cell(ws, "B21", "=B19-B9", MONEY, out=True)
    cell(ws, "A22", "First-year ROI", bold=True); cell(ws, "B22", '=IFERROR((B19-B9)/B9,0)', '0%', out=True)
    ws["B14"].comment = Comment("Local workforce boards set their own rates. Enter only a rate your board confirmed in writing.", "Griffin Academy")
    cell(ws, "A24", "Estimates only, not a guarantee. Leave a benefit at 0 until it is confirmed. Hand the CPA Handoff Sheet to your CPA for tax items.").font = NOTE
    ws.column_dimensions["A"].width = 58; ws.column_dimensions["B"].width = 18

    lm = wb.create_sheet("Labor savings")
    lm["A1"] = "Labor-mix savings (Module 4)"; lm["A1"].font = TITLE
    for i, (lab, v, fmt) in enumerate([("Current hourly pay of the person doing the routine work ($)", 32, MONEY),
                                       ("Hourly pay of the role taking it over ($)", 16, MONEY),
                                       ("Hours per week moved", 10, "0.0"), ("Weeks per year", 52, "0")], 3):
        cell(lm, f"A{i}", lab); cell(lm, f"B{i}", v, fmt, inp=True)
    cell(lm, "A8", "Annual wage difference ($)", bold=True); cell(lm, "B8", "=(B3-B4)*B5*B6", MONEY0, out=True)
    cell(lm, "A9", "Where will the freed hours go?"); cell(lm, "B9", "Ordering and supervision", inp=True)
    cell(lm, "A11", "This saving is real only if the freed hours go to work you would otherwise pay for.").font = NOTE
    lm.column_dimensions["A"].width = 58; lm.column_dimensions["B"].width = 28
    wb.save(OUT / "roi-workbook.xlsx")


# ------------------------------------------------------------------ Restructuring Planner
CAFE = [  # task, current role, wage, E/M, hours, timing, demands, unmet, new role, method
    ("Prepare espresso drinks at peak", "Barista", 15, "Essential", 20, "Fixed time", "Physical", "No", "", ""),
    ("Run the register", "Cashier", 14, "Essential", 30, "Fixed time", "Sensory", "No", "", ""),
    ("Restock the supply closet", "Bookkeeper", 22, "Marginal", 1, "Anytime", "Physical", "No", "Floor lead", "Swap"),
    ("Log incoming shipments", "Floor lead", 18, "Marginal", 2, "Anytime", "Thinking and organizing", "No", "Bookkeeper", "Swap"),
    ("Weekly invoice entry", "Manager", 32, "Marginal", 4, "Anytime", "Thinking and organizing", "No", "Operations Support Associate", "Carve"),
    ("Filing and scanning receipts", "Manager", 32, "Marginal", 6, "Anytime", "Thinking and organizing", "No", "Operations Support Associate", "Carve"),
    ("Count inventory", "Floor lead", 18, "Marginal", 8, "Anytime", "Thinking and organizing", "No", "Operations Support Associate", "Carve"),
    ("Prepare pastry boxes and packing", "Barista", 15, "Marginal", 6, "Anytime", "Physical", "No", "Operations Support Associate", "Carve"),
    ("Digitize old invoices", "", 0, "Marginal", 2, "Anytime", "Thinking and organizing", "Yes", "Operations Support Associate", "Carve"),
    ("Build the weekly schedule", "Manager", 32, "Essential", 3, "Anytime", "Thinking and organizing", "No", "", ""),
    ("Opening register count", "Cashier", 14, "Essential", 2, "Fixed time", "Thinking and organizing", "No", "", "Modify"),
]
ROLES = [("Barista", 15), ("Cashier", 14), ("Bookkeeper", 22), ("Floor lead", 18), ("Manager", 32), ("Operations Support Associate", 16)]
COLS = ["ID", "Task", "Current role", "Current pay ($/hr)", "Essential or marginal", "Hours per week", "Timing", "Main demand",
        "Unmet need?", "New role", "Method", "New role pay ($/hr)", "Annual wage difference ($)"]


def task_sheet(wb, name, rows, roles_sheet, example_only):
    ws = wb.create_sheet(name)
    header(ws, 1, COLS, [6, 36, 22, 12, 14, 10, 12, 22, 10, 28, 10, 12, 16])
    n = 60
    for r in range(2, n + 2):
        data = rows[r - 2] if r - 2 < len(rows) else None
        cell(ws, f"A{r}", r - 1, "0")
        for j, col in enumerate("BCDEFGHIJK"):
            val = data[j] if data else None
            cell(ws, f"{col}{r}", val, MONEY if col == "D" else ("0.0" if col == "F" else None), inp=True)
        cell(ws, f"L{r}", f"=IF(J{r}=\"\",\"\",IFERROR(INDEX('{roles_sheet}'!$B$2:$B$21,MATCH(J{r},'{roles_sheet}'!$A$2:$A$21,0)),\"\"))", MONEY, out=True)
        cell(ws, f"M{r}", f"=IF(OR(L{r}=\"\",D{r}=\"\",D{r}=0),\"\",(D{r}-L{r})*F{r}*52)", MONEY0, out=True)
    dv_list(ws, ["Essential", "Marginal"], f"E2:E{n+1}")
    dv_list(ws, ["Fixed time", "Anytime"], f"G2:G{n+1}")
    dv_list(ws, ["Physical", "Sensory", "Thinking and organizing"], f"H2:H{n+1}")
    dv_list(ws, ["Yes", "No"], f"I2:I{n+1}")
    dv_list(ws, ["Swap", "Carve", "Share", "Modify"], f"K2:K{n+1}")
    ws.auto_filter.ref = f"A1:M{n+1}"
    return ws


def roles_sheet(wb, name, tasks_sheet, roles):
    rs = wb.create_sheet(name)
    header(rs, 1, ["Role", "Pay ($/hr)", "Hours now", "Hours after restructuring", "Change", "Check"], [30, 12, 12, 16, 10, 40])
    for r in range(2, 22):
        role = roles[r - 2] if r - 2 < len(roles) else (None, None)
        cell(rs, f"A{r}", role[0], inp=True); cell(rs, f"B{r}", role[1], MONEY, inp=True)
        t = f"'{tasks_sheet}'"
        cell(rs, f"C{r}", f'=IF(A{r}="","",SUMIFS({t}!$F:$F,{t}!$C:$C,A{r}))', "0.0", out=True)
        cell(rs, f"D{r}", f'=IF(A{r}="","",SUMIFS({t}!$F:$F,{t}!$C:$C,A{r},{t}!$J:$J,"")+SUMIFS({t}!$F:$F,{t}!$J:$J,A{r}))', "0.0", out=True)
        cell(rs, f"E{r}", f'=IF(A{r}="","",D{r}-C{r})', '+0.0;-0.0;0', out=True)
        cell(rs, f"F{r}", f'=IF(A{r}="","",IF(E{r}>0,IF(C{r}=0,"New role","Workload went up: rebalance or plan for it"),"OK"))', out=True)
    cell(rs, "A23", "Total annual wage difference ($)", bold=True)
    cell(rs, "B23", f"=SUM('{tasks_sheet}'!M:M)", MONEY0, out=True)
    cell(rs, "A24", "Hours after restructuring count each task once: in its new role if it has one, otherwise in its current role.").font = NOTE
    return rs


def planner():
    wb = new("Restructuring Planner", [
        "Module 4. Use 'Sample cafe' for the lab, then build your own on 'My tasks' and 'My roles'.",
        "1. Determine: list every task on 'My tasks' (start from 'Starter lists'). Leave Current role blank for unmet needs.",
        "2. Arrange: fill Essential or marginal, Hours per week, Timing and Main demand. Describe the work, never the kind of person.",
        "3. Organize: use the filter arrows to sort by Current role, Main demand or Unmet need.",
        "4. Restructure: type the New role and Method (Swap, Carve, Share, Modify). 'My roles' shows hours before and after and flags any workload increase.",
        "Applicant sources: track where applicants came from on 'Applicants' (Module 5).",
    ])
    task_sheet(wb, "Sample cafe", CAFE, "Sample cafe roles", False)
    roles_sheet(wb, "Sample cafe roles", "Sample cafe", ROLES)
    task_sheet(wb, "My tasks", [("Example: Weekly invoice entry", "Manager", 32, "Marginal", 4, "Anytime", "Thinking and organizing", "No", "Operations Support Associate", "Carve")], "My roles", True)
    roles_sheet(wb, "My roles", "My tasks", [("Manager", 32), ("Operations Support Associate", 16)])
    st = wb.create_sheet("Starter lists")
    from itertools import zip_longest
    lists = {
        "Retail and cafe": ["Open and close the register", "Take orders at the counter", "Prepare drinks or food at peak", "Restock shelves or displays", "Receive and check deliveries", "Count inventory", "Price and label items", "Clean the dining or sales floor", "Wash dishes or equipment", "Answer phone orders", "Process online orders", "Post on social media", "Enter invoices", "Build the weekly schedule", "Train new staff"],
        "Warehouse and fulfillment": ["Receive inbound shipments", "Check items against packing lists", "Put away stock", "Pick orders", "Pack orders", "Label and stage shipments", "Count cycle inventory", "Scan and log shipments", "Prepare packing materials", "Operate a forklift or pallet jack", "Clean and organize aisles", "Process returns", "Update the inventory system", "Load trucks", "Inspect for damage"],
        "Office and administration": ["Greet visitors", "Answer phones", "Schedule appointments", "Enter data", "File and scan documents", "Process mail", "Prepare invoices", "Reconcile accounts", "Order supplies", "Update the website", "Prepare reports", "Run payroll inputs", "Manage email inboxes", "Digitize old records", "Coordinate meetings"],
        "Light manufacturing": ["Set up machines", "Run production equipment", "Assemble parts", "Inspect quality", "Package finished goods", "Label products", "Record production counts", "Clean work cells", "Stock line-side materials", "Maintain tools", "Prepare kits of parts", "Log scrap and rework", "Move materials between stations", "Update work orders", "Complete safety checks"],
        "Hospitality": ["Check guests in and out", "Answer reservations calls", "Clean guest rooms", "Launder linens", "Stock housekeeping carts", "Set up meeting rooms", "Prepare breakfast service", "Wash dishes", "Maintain grounds", "Respond to guest requests", "Inventory amenities", "Process payments", "Update online listings", "Deep clean common areas", "Fold and sort laundry"],
    }
    header(st, 1, list(lists), [30] * 5)
    for r, items in enumerate(zip_longest(*lists.values()), 2):
        for c, v in enumerate(items, 1):
            if v:
                st.cell(row=r, column=c, value=v).font = BODY
    ap = wb.create_sheet("Applicants")
    header(ap, 1, ["Applicant ID", "Role", "Source", "Date applied", "Interview score (out of 30)", "Status"], [14, 30, 26, 14, 16, 16])
    for r in range(2, 52):
        for col in "ABCDEF":
            cell(ap, f"{col}{r}", None, "yyyy-mm-dd" if col == "D" else ("0" if col == "E" else None), inp=True)
    ap["A2"], ap["B2"], ap["C2"], ap["E2"], ap["F2"] = "A-001", "Operations Support Associate", "VR business services", 24, "Interviewed"
    dv_list(ap, ["Job board", "Website", "Walk-in", "Referral", "VR business services", "Job center", "Center for Independent Living", "Other partner"], "C2:C51")
    dv_list(ap, ["Applied", "Interviewed", "Offered", "Hired", "Not selected"], "F2:F51")
    cell(ap, "H1", "Applicants by source", bold=True)
    for i, src in enumerate(["Job board", "Website", "Walk-in", "Referral", "VR business services", "Job center", "Center for Independent Living", "Other partner"], 2):
        cell(ap, f"H{i}", src); cell(ap, f"I{i}", f'=COUNTIF($C$2:$C$51,H{i})', "0", out=True)
    ap.column_dimensions["H"].width = 30
    wb.save(OUT / "restructuring-planner.xlsx")


# ------------------------------------------------------------------ Change Plan
def change_plan():
    wb = new("Change Plan", [
        "Module 6. You sponsor the change. Fill in who is affected, when you will communicate, and when you will check in.",
        "Rule for every message: talk about tasks and schedules, never about anyone's disability.",
    ])
    sh = wb.create_sheet("Stakeholders")
    header(sh, 1, ["Group or person", "How their work changes", "Likely concern", "Our response", "Who talks with them"], [24, 34, 30, 34, 18])
    for r in range(2, 14):
        for col in "ABCDE":
            cell(sh, f"{col}{r}", None, inp=True)
    for col, v in zip("ABCDE", ["Example: Floor lead", "Gives up inventory counting; gains shipment logging", "Is my job shrinking?", "Show the before-and-after task list; pay and hours stay the same", "Owner"]):
        sh[f"{col}2"] = v
    cm = wb.create_sheet("Communications")
    header(cm, 1, ["Message", "Audience", "Sender", "Channel", "Planned date", "Done?"], [36, 18, 14, 22, 14, 10])
    plan = [("Why we are making this change", "All staff", "Owner", "Team meeting"), ("How your tasks change", "Affected staff", "Supervisor", "One-on-one"),
            ("Proposed roles; your input", "Affected staff", "Change lead", "Meeting and written summary"), ("The new role is posted", "All staff", "Owner", "Team meeting or message"),
            ("Welcome the new team member", "All staff", "Supervisor", "Team huddle"), ("What's working, what to fix (30 days)", "All staff", "Owner", "Pulse survey and huddle"),
            ("What's working, what to fix (90 days)", "All staff", "Owner", "Pulse survey and huddle")]
    for r, row in enumerate(plan, 2):
        for col, v in zip("ABCD", row):
            cell(cm, f"{col}{r}", v, inp=True)
        cell(cm, f"E{r}", None, "yyyy-mm-dd", inp=True); cell(cm, f"F{r}", None, inp=True)
    dv_list(cm, ["Yes", "No"], "F2:F20")
    cl = wb.create_sheet("Concerns log")
    header(cl, 1, ["Date raised", "Concern (tasks and workload only)", "Fix", "Date resolved", "Business days to resolve", "Within 5 days?"], [14, 40, 36, 14, 14, 14])
    for r in range(2, 32):
        cell(cl, f"A{r}", None, "yyyy-mm-dd", inp=True); cell(cl, f"B{r}", None, inp=True); cell(cl, f"C{r}", None, inp=True); cell(cl, f"D{r}", None, "yyyy-mm-dd", inp=True)
        cell(cl, f"E{r}", f'=IF(OR(A{r}="",D{r}=""),"",NETWORKDAYS(A{r},D{r})-1)', "0", out=True)
        cell(cl, f"F{r}", f'=IF(E{r}="","",IF(E{r}<=5,"Yes","No"))', out=True)
    rf = wb.create_sheet("Reinforcement")
    header(rf, 1, ["Checkpoint", "Date", "Done?", "Notes"], [34, 14, 10, 50])
    for r, v in enumerate(["30-day check-in", "90-day check-in (compare to baseline)", "6-month growth review", "12-month growth review", "Recognize the team publicly"], 2):
        cell(rf, f"A{r}", v); cell(rf, f"B{r}", None, "yyyy-mm-dd", inp=True); cell(rf, f"C{r}", None, inp=True); cell(rf, f"D{r}", None, inp=True)
    dv_list(rf, ["Yes", "No"], "C2:C6")
    wb.save(OUT / "change-plan.xlsx")


for build in (coverage, baseline, audit, roi, planner, change_plan):
    build()
    print("xlsx", build.__name__)
