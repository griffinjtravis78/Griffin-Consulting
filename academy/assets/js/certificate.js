// Griffin Academy: printable certificate of completion
import { esc } from './app.js?v=20261211a';

function fontFaces() {
  const u = (f) => new URL(`./assets/fonts/${f}.woff2`, window.location.href).href;
  return [[`Montserrat`, 'normal', 500, 'montserrat-latin-500-normal'], ['Montserrat', 'normal', 600, 'montserrat-latin-600-normal'],
    ['Montserrat', 'normal', 700, 'montserrat-latin-700-normal'], ['Montserrat', 'normal', 800, 'montserrat-latin-800-normal'],
    ['Great Vibes', 'normal', 400, 'great-vibes-latin-400-normal'], ['Cormorant Garamond', 'normal', 500, 'cormorant-garamond-latin-500-normal'],
    ['Cormorant Garamond', 'normal', 700, 'cormorant-garamond-latin-700-normal'], ['Cormorant Garamond', 'italic', 500, 'cormorant-garamond-latin-500-italic']]
    .map(([fam, st, w, f]) => `@font-face{font-family:'${fam}';font-style:${st};font-weight:${w};src:url(${u(f)}) format('woff2')}`).join('\n');
}

export function openCertificate({ name, course, courseNumber, ceus, organization, date, certId }) {
  const emblem = new URL('./assets/img/emblem.jpg', window.location.href).href;
  const when = new Date(date || Date.now()).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  const verify = certId ? `Certificate ID ${esc(certId)}` : '';
  const w = window.open('', '_blank');
  if (!w) { alert('Allow pop-ups for this site to open your certificate.'); return; }
  w.document.write(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<title>Certificate · ${esc(name)} · ${esc(course)}</title>
<style>
${fontFaces()}
  @page { size: 11in 8.5in; margin: 0; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #2a2a2a; font-family: 'Cormorant Garamond', Georgia, serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .bar { text-align: center; padding: 14px; font-family: Montserrat, sans-serif; }
  .bar button { font: 700 14px Montserrat, sans-serif; padding: 10px 22px; border: 0; border-radius: 8px; background: #D4AF37; color: #0E0E0E; cursor: pointer; }
  .page { width: 11in; height: 8.5in; margin: 0 auto 24px; background: #FBF7EA; position: relative; padding: .45in; }
  .frame { position: absolute; inset: .35in; border: 3px solid #9A732C; }
  .frame::after { content: ''; position: absolute; inset: 8px; border: 1px solid #C5A059; }
  .inner { position: relative; height: 100%; display: flex; flex-direction: column; align-items: center; text-align: center; padding: .35in .6in .2in; }
  .seal { width: 1.15in; height: 1.28in; object-fit: contain; background: #0E0E0E; border-radius: 50%; padding: 4px; }
  .brand { font: 800 15px Montserrat, sans-serif; letter-spacing: 6px; color: #9A732C; margin-top: 10px; }
  .by { font: 600 9px Montserrat, sans-serif; letter-spacing: 4px; color: #1B1B1B; margin-top: 3px; }
  .motto { font: 600 8.5px Montserrat, sans-serif; letter-spacing: 3px; color: #6E5120; margin-top: 3px; }
  h1 { font: 700 40px 'Cormorant Garamond', serif; letter-spacing: 6px; text-transform: uppercase; color: #1B1B1B; margin: 12px 0 4px; }
  .rule { width: 3.6in; height: 2px; background: linear-gradient(90deg, transparent, #C5A059, transparent); margin: 6px auto 12px; }
  .lead { font-style: italic; font-size: 19px; color: #4A4130; margin: 0; }
  .name { font: 500 54px 'Great Vibes', cursive; color: #6E5120; margin: 2px 0 0; line-height: 1.15; }
  .org { font: 600 11px Montserrat, sans-serif; letter-spacing: 3px; color: #4A4130; text-transform: uppercase; margin: 2px 0 10px; }
  .course { font: 700 26px 'Cormorant Garamond', serif; color: #1B1B1B; margin: 4px 0 2px; }
  .meta { font: 600 11px Montserrat, sans-serif; letter-spacing: 1.5px; color: #4A4130; margin-top: 6px; }
  .foot { margin-top: auto; width: 100%; display: flex; justify-content: space-between; align-items: flex-end; }
  .sig { text-align: center; width: 3.1in; }
  .sig .script { font: 400 40px 'Great Vibes', cursive; color: #1B1B1B; line-height: 1; word-spacing: 10px; }
  .sig .line { border-top: 1px solid #4A4130; margin-top: 4px; padding-top: 5px; font: 700 11px Montserrat, sans-serif; letter-spacing: 1px; color: #1B1B1B; }
  .sig .title { font: 500 10px Montserrat, sans-serif; color: #4A4130; margin-top: 2px; }
  .date { text-align: center; width: 2.4in; }
  .date .val { font: 600 16px 'Cormorant Garamond', serif; color: #1B1B1B; }
  .id { font: 500 8.5px Montserrat, sans-serif; color: #6E6450; letter-spacing: 1px; margin-top: 10px; }
  @media print { body { background: none; } .bar { display: none; } .page { margin: 0; } }
</style></head><body>
<div class="bar"><button onclick="window.print()">Print or save as PDF</button></div>
<div class="page"><div class="frame"></div><div class="inner">
  <img class="seal" src="${emblem}" alt="Griffin Academy seal">
  <div class="brand">GRIFFIN ACADEMY</div>
  <div class="by">BY GRIFFIN CONSULTING</div>
  <div class="motto">EAGLE VISION. LION RESOLVE.</div>
  <h1>Certificate of Completion</h1>
  <div class="rule"></div>
  <p class="lead">This certifies that</p>
  <p class="name">${esc(name)}</p>
  ${organization && organization !== 'Individual Learners' ? `<p class="org">${esc(organization)}</p>` : '<p class="org">&nbsp;</p>'}
  <p class="lead">has successfully completed</p>
  <p class="course">${courseNumber ? `${esc(courseNumber)} · ` : ''}${esc(course)}</p>
  ${Number(ceus) > 0 ? `<p class="meta">${esc(ceus)} CONTINUING EDUCATION UNITS</p>` : ''}
  <div class="foot">
    <div class="date"><div class="val">${esc(when)}</div><div class="sig"><div class="line" style="width:2.4in">Date of completion</div></div></div>
    <div class="sig">
      <div class="script">Travis J Griffin</div>
      <div class="line">TRAVIS J GRIFFIN</div>
      <div class="title">Principal Owner, Griffin Consulting</div>
    </div>
  </div>
  <div class="id">${verify} · griffinconsult.solutions</div>
</div></div>
</body></html>`);
  w.document.close();
}
