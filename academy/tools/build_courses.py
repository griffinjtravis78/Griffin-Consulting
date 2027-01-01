#!/usr/bin/env python3
"""Build Griffin Academy courses from Markdown.

For each content/<bundle>/*.md file this writes:
  - a SCORM 1.2 package (dist/scorm/<course_number>.zip) that runs in any SCORM LMS
  - seed SQL (supabase/seed/<bundle>.sql) that loads the course as reading lessons

Markdown format: front matter (course_number, title, category, audience, description,
price_cents), then one "# Lesson: <title>" heading per lesson. Inside a lesson:
"## " subheadings, "- " bullets, "> " quotes and **bold**.
Usage: python3 tools/build_courses.py
"""
import html, json, re, shutil, sys, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EMBLEM = ROOT / "assets/img/emblem.jpg"


def parse(md_path):
    text = md_path.read_text(encoding="utf-8")
    m = re.match(r"^---\n(.*?)\n---\n(.*)$", text, re.S)
    meta = dict(line.split(": ", 1) for line in m.group(1).splitlines() if ": " in line)
    lessons = []
    for chunk in re.split(r"^# (?=Lesson: |Quiz: |Scenario: )", m.group(2), flags=re.M)[1:]:
        head, _, body = chunk.partition("\n")
        kind, _, title = head.partition(": ")
        lessons.append({"kind": kind.lower(), "title": title.strip(), "body": body.strip()})
    return meta, lessons


def reading(lessons):
    """Reading lessons, each tagged with its position in the full course ("n"), so
    knowledge checks can sit between lessons without two lessons sharing a number."""
    return [dict(l, n=i) for i, l in enumerate(lessons, 1) if l["kind"] == "lesson"]


def parse_quiz(src):
    """Q:/-/*/? markup -> (public questions, private answer key, pass score)."""
    questions, key, pass_score = [], [], 80
    for line in src.splitlines():
        line = line.strip()
        if line.startswith("pass:"):
            pass_score = int(line[5:].strip())
        elif line.startswith("Q:"):
            questions.append({"q": line[2:].strip(), "options": []})
            key.append({"correct": None, "explain": ""})
        elif line.startswith(("- ", "* ")) and questions:
            if line.startswith("* "):
                key[-1]["correct"] = len(questions[-1]["options"])
            questions[-1]["options"].append(line[2:].strip())
        elif line.startswith("?") and key:
            key[-1]["explain"] = line[1:].strip()
    for i, k in enumerate(key):
        if k["correct"] is None:
            raise ValueError(f"Question {i + 1} has no correct answer (*)")
    return {"questions": questions}, key, pass_score


def parse_scenario(src):
    """@node / Speaker: text / + choice -> next | points | feedback  ->  scenario graph."""
    nodes, order, cur = {}, [], None
    for raw in src.splitlines():
        line = raw.strip()
        if not line:
            continue
        if line.startswith("@"):
            cur = line[1:].strip()
            nodes[cur] = {"lines": [], "choices": []}
            order.append(cur)
        elif line.startswith("+ ") and cur:
            text, _, rest = line[2:].partition("->")
            parts = [p.strip() for p in rest.split("|")]
            nodes[cur]["choices"].append({"text": text.strip(), "next": parts[0],
                                          "points": int(parts[1]) if len(parts) > 1 and parts[1] else 0,
                                          "feedback": parts[2] if len(parts) > 2 else ""})
        elif cur:
            sp = re.match(r"^([A-Z][A-Za-z .'-]{0,30}):\s+(.*)$", line)
            nodes[cur]["lines"].append({"speaker": sp.group(1), "text": sp.group(2)} if sp else {"speaker": None, "text": line})
    for n, node in nodes.items():
        for c in node["choices"]:
            if c["next"] not in nodes:
                raise ValueError(f"Scenario choice in @{n} points to missing @{c['next']}")

    def best(n, seen=()):
        if n in seen or not nodes[n]["choices"]:
            return 0
        return max(c["points"] + best(c["next"], seen + (n,)) for c in nodes[n]["choices"])
    return {"start": order[0], "max_points": best(order[0]), "nodes": nodes}


def inline(t):
    """**bold** and [label](https://...) links; only http(s) links are kept."""
    out = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", html.escape(t))
    def link(m):
        url = html.unescape(m.group(2))
        if not re.match(r"^https?://", url):
            return m.group(1)
        return f'<a href="{html.escape(url)}" target="_blank" rel="noopener">{m.group(1)}</a>'
    return re.sub(r"\[([^\]]+)\]\(([^)\s]+)\)", link, out)


def to_html(body):
    out = []
    for block in re.split(r"\n{2,}", body.strip()):
        lines = [l for l in block.splitlines() if l.strip()]
        if not lines:
            continue
        if lines[0].startswith("## "):
            out.append(f"<h3>{inline(lines[0][3:])}</h3>")
            lines = lines[1:]
            if not lines:
                continue
        if all(l.startswith("- ") for l in lines):
            out.append("<ul>" + "".join(f"<li>{inline(l[2:])}</li>" for l in lines) + "</ul>")
        elif all(l.startswith("> ") for l in lines):
            out.append("<blockquote><p>" + "<br>".join(inline(l[2:]) for l in lines) + "</p></blockquote>")
        else:
            out.append("<p>" + "<br>".join(inline(l) for l in lines) + "</p>")
    return "\n".join(out)


MANIFEST = """<?xml version="1.0" encoding="UTF-8"?>
<manifest identifier="{ident}" version="1.0"
  xmlns="http://www.imsproject.org/xsd/imscp_rootv1p1p2"
  xmlns:adlcp="http://www.adlnet.org/xsd/adlcp_rootv1p2"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xsi:schemaLocation="http://www.imsproject.org/xsd/imscp_rootv1p1p2 imscp_rootv1p1p2.xsd http://www.imsglobal.org/xsd/imsmd_rootv1p2p1 imsmd_rootv1p2p1.xsd http://www.adlnet.org/xsd/adlcp_rootv1p2 adlcp_rootv1p2.xsd">
  <metadata><schema>ADL SCORM</schema><schemaversion>1.2</schemaversion></metadata>
  <organizations default="ORG-1">
    <organization identifier="ORG-1">
      <title>{title}</title>
      <item identifier="ITEM-1" identifierref="RES-1" isvisible="true"><title>{title}</title></item>
    </organization>
  </organizations>
  <resources>
    <resource identifier="RES-1" type="webcontent" adlcp:scormtype="sco" href="index.html">
{files}
    </resource>
  </resources>
</manifest>
"""

PAGE = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title} · Griffin Academy</title>
<link rel="stylesheet" href="course.css">
</head>
<body>
<a class="skip" href="#content">Skip to lesson content</a>
<header class="top">
  <img src="emblem.jpg" alt="" width="44" height="49">
  <div><p class="brand">GRIFFIN ACADEMY</p><h1 class="course">{number} · {title}</h1></div>
</header>
<nav aria-label="Lessons" class="toc"><ol>{toc}</ol></nav>
<main id="content" tabindex="-1">
{sections}
</main>
<footer class="pager">
  <button type="button" id="prev">Previous lesson</button>
  <p id="progress" role="status" aria-live="polite"></p>
  <button type="button" id="next">Next lesson</button>
</footer>
<script>window.COURSE_LESSONS = {count};</script>
<script src="scorm.js"></script>
</body>
</html>
"""

CSS = """*{box-sizing:border-box}body{margin:0;font-family:Montserrat,"Segoe UI",Arial,sans-serif;background:#0E0E0E;color:#EDE6CF;line-height:1.7}
.skip{position:absolute;left:-999px;top:0;background:#D4AF37;color:#0E0E0E;padding:8px 12px;font-weight:700;z-index:5}.skip:focus{left:8px;top:8px}
.top{display:flex;gap:12px;align-items:center;padding:14px 24px;border-bottom:1px solid #2E2A22;background:#141414}
.brand{margin:0;font-weight:800;letter-spacing:3px;color:#D4AF37;font-size:14px}.course{margin:0;font-size:13px;font-weight:600;color:#F3E5AB}
.toc{padding:10px 24px;border-bottom:1px solid #2E2A22}.toc ol{display:flex;flex-wrap:wrap;gap:6px;margin:0;padding:0;list-style:none}
.toc button{font:inherit;font-size:13px;background:transparent;color:#CFC4A6;border:1px solid #4A4130;border-radius:6px;padding:6px 10px;min-height:40px;cursor:pointer}
.toc button[aria-current="step"]{background:#2A2419;color:#F3E5AB;border-color:#C5A059}.toc .done::after{content:" \\2713";color:#8FD3A8}
main{max-width:760px;margin:0 auto;padding:28px 24px 40px;outline:none}
section[hidden]{display:none}h2{color:#F3E5AB;font-size:26px;margin:0 0 14px;line-height:1.25}h3{color:#E6C97A;font-size:18px;margin:26px 0 8px}
.eyebrow{margin:0;color:#C5A059;font-size:12px;font-weight:700;letter-spacing:2px;text-transform:uppercase}
ul{padding-left:22px}li{margin:4px 0}strong{color:#F3E5AB}
blockquote{margin:16px 0;padding:6px 0 6px 16px;border-left:3px solid #C5A059;font-style:italic;color:#D9CFAF}
.pager{display:flex;justify-content:space-between;align-items:center;gap:12px;max-width:760px;margin:0 auto;padding:16px 24px 32px}
.pager button{font:inherit;font-weight:700;font-size:14px;min-height:44px;padding:10px 18px;border-radius:8px;border:0;background:#D4AF37;color:#0E0E0E;cursor:pointer}
.pager button:disabled{opacity:.45;cursor:not-allowed}#progress{margin:0;font-size:13px;color:#CFC4A6;text-align:center}
button:focus-visible,a:focus-visible{outline:3px solid #F3E5AB;outline-offset:2px}
@media (prefers-reduced-motion:no-preference){html{scroll-behavior:smooth}}
"""

JS = r"""(function(){
  // SCORM 1.2 runtime: find the LMS API, resume where the learner left off,
  // and report "completed" when the last lesson has been reached.
  function findAPI(w){var n=0;while(w&&!w.API&&w.parent&&w.parent!==w&&n<10){w=w.parent;n++;}return w&&w.API?w.API:null;}
  var api=findAPI(window)||(window.opener&&findAPI(window.opener));
  var total=window.COURSE_LESSONS, sections=[].slice.call(document.querySelectorAll('main section'));
  var toc=[].slice.call(document.querySelectorAll('.toc button')), seen={}, current=0;
  function get(k){try{return api?api.LMSGetValue(k):'';}catch(e){return '';}}
  function set(k,v){try{if(api){api.LMSSetValue(k,String(v));}}catch(e){}}
  function commit(){try{if(api)api.LMSCommit('');}catch(e){}}
  if(api){try{api.LMSInitialize('');}catch(e){}}
  try{seen=JSON.parse(get('cmi.suspend_data')||'{}')||{};}catch(e){seen={};}
  var start=parseInt(get('cmi.core.lesson_location'),10); if(isNaN(start)||start<0||start>=total)start=0;
  if(get('cmi.core.lesson_status')==='not attempted'||get('cmi.core.lesson_status')===''){set('cmi.core.lesson_status','incomplete');}
  function show(i,focus){
    current=i; seen[i]=1;
    sections.forEach(function(s,j){s.hidden=j!==i;});
    toc.forEach(function(b,j){if(j===i)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current');b.classList.toggle('done',!!seen[j]);});
    document.getElementById('prev').disabled=i===0;
    var next=document.getElementById('next'); next.textContent=i===total-1?'Finish course':'Next lesson';
    var count=Object.keys(seen).length;
    document.getElementById('progress').textContent='Lesson '+(i+1)+' of '+total+(count===total?' · all lessons viewed':'');
    set('cmi.core.lesson_location',i); set('cmi.suspend_data',JSON.stringify(seen));
    if(count===total){set('cmi.core.lesson_status','completed');}
    commit();
    if(focus){var h=sections[i].querySelector('h2');h.setAttribute('tabindex','-1');h.focus();}
  }
  document.getElementById('prev').addEventListener('click',function(){if(current>0)show(current-1,true);});
  document.getElementById('next').addEventListener('click',function(){
    if(current<total-1){show(current+1,true);}
    else{seen[current]=1;set('cmi.core.lesson_status','completed');commit();document.getElementById('progress').textContent='Course complete. You can close this window or return to your course list.';}
  });
  toc.forEach(function(b,j){b.addEventListener('click',function(){show(j,true);});});
  window.addEventListener('pagehide',function(){commit();try{if(api)api.LMSFinish('');}catch(e){}});
  show(start,false);
})();
"""


def build_scorm(meta, lessons, out_dir):
    lessons = reading(lessons)
    number, title = meta["course_number"], meta["title"]
    work = out_dir / number
    shutil.rmtree(work, ignore_errors=True)
    work.mkdir(parents=True)
    toc = "".join(f'<li><button type="button">{i + 1}. {html.escape(l["title"])}</button></li>' for i, l in enumerate(lessons))
    sections = "\n".join(
        f'<section aria-labelledby="l{i}" {"hidden" if i else ""}><p class="eyebrow">Lesson {i + 1} of {len(lessons)}</p>'
        f'<h2 id="l{i}">{html.escape(l["title"])}</h2>\n{to_html(l["body"])}</section>'
        for i, l in enumerate(lessons))
    (work / "index.html").write_text(PAGE.format(title=html.escape(title), number=html.escape(number), toc=toc,
                                                 sections=sections, count=len(lessons)), encoding="utf-8")
    (work / "course.css").write_text(CSS, encoding="utf-8")
    (work / "scorm.js").write_text(JS, encoding="utf-8")
    shutil.copy(EMBLEM, work / "emblem.jpg")
    files = ["index.html", "course.css", "scorm.js", "emblem.jpg"]
    (work / "imsmanifest.xml").write_text(MANIFEST.format(
        ident=f"GRIFFIN-ACADEMY-{number}", title=html.escape(title),
        files="\n".join(f'      <file href="{f}"/>' for f in files)), encoding="utf-8")
    zpath = out_dir / f"{number}.zip"
    with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED) as z:
        for f in ["imsmanifest.xml"] + files:
            z.write(work / f, f)
    shutil.rmtree(work)
    return zpath


def sql_str(s):
    return "null" if s is None else "'" + str(s).replace("'", "''") + "'"


def build_interactive_sql(courses):
    out = ["-- Generated by tools/build_courses.py: knowledge checks and scenarios. Safe to re-run.", "begin;"]
    for meta, lessons in courses:
        for n, l in enumerate(lessons, 1):
            if l["kind"] == "quiz":
                public, key, pass_score = parse_quiz(l["body"])
            elif l["kind"] == "scenario":
                public, key, pass_score = parse_scenario(l["body"]), [], 0
            else:
                continue
            num = sql_str(meta["course_number"])
            out.append(f"""
with c as (select id from public.courses where course_number = {num} and tenant_id is null),
ins as (
  insert into public.lessons (course_id, lesson_number, title, lesson_type, interactive, pass_score)
  select c.id, {n}, {sql_str(l['title'])}, {sql_str(l['kind'])}, {sql_str(json.dumps(public))}::jsonb, {pass_score} from c
  where not exists (select 1 from public.lessons x where x.course_id = c.id and x.title = {sql_str(l['title'])})
  returning id
)
insert into public.lesson_answer_keys (lesson_id, answer_key, source)
select ins.id, {sql_str(json.dumps(key))}::jsonb, {sql_str(l['body'])} from ins;""")
    out.append("commit;")
    return "\n".join(out) + "\n"


def build_sql(courses):
    out = ["-- Generated by tools/build_courses.py. Safe to re-run: existing courses with the same number are skipped.", "begin;"]
    for meta, lessons in courses:
        lessons = reading(lessons)
        out.append(f"""
with c as (
  insert into public.courses (course_number, title, description, category, audience, price_cents, catalog_visible, ceu_credits)
  select {sql_str(meta['course_number'])}, {sql_str(meta['title'])}, {sql_str(meta['description'])}, {sql_str(meta['category'])}, {sql_str(meta.get('audience')) if meta.get('audience') else 'null'},
         {int(meta.get('price_cents', 0))}, {str(meta.get('catalog_visible', 'false')).lower()}, 0
  where not exists (select 1 from public.courses where course_number = {sql_str(meta['course_number'])} and tenant_id is null)
  returning id
)
insert into public.lessons (course_id, lesson_number, title, lesson_type, body)
select c.id, v.n, v.t, 'text', v.b from c, (values
""" + ",\n".join(f"  ({l['n']}, {sql_str(l['title'])}, {sql_str(l['body'])})" for l in lessons) + "\n) as v(n, t, b);")
    out.append("commit;")
    return "\n".join(out) + "\n"


def main():
    content = ROOT / "content"
    for bundle in sorted(p for p in content.iterdir() if p.is_dir()):
        courses = [parse(p) for p in sorted(bundle.glob("*.md"))]
        scorm_dir = ROOT / "dist/scorm"
        scorm_dir.mkdir(parents=True, exist_ok=True)
        for meta, lessons in courses:
            z = build_scorm(meta, lessons, scorm_dir)
            print(f"SCORM 1.2  {z.relative_to(ROOT)}  ({len(lessons)} lessons)")
        seed = ROOT / "supabase/seed" / f"{bundle.name}.sql"
        seed.parent.mkdir(parents=True, exist_ok=True)
        seed.write_text(build_sql(courses), encoding="utf-8")
        print(f"Seed SQL   {seed.relative_to(ROOT)}")
        inter = ROOT / "supabase/seed" / f"{bundle.name}-interactive.sql"
        inter.write_text(build_interactive_sql(courses), encoding="utf-8")
        print(f"Seed SQL   {inter.relative_to(ROOT)}")


if __name__ == "__main__":
    sys.exit(main())
