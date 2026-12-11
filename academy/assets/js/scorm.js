// Griffin Academy: SCORM 1.2 / 2004 upload (admin) and runtime (learner)
import { supabase } from './app.js?v=20261211a';
import { SUPABASE_URL } from './config.js?v=20261211a';

export const STORAGE_BASE = `${SUPABASE_URL}/storage/v1/object/public/lms-content/`;
export const isScormRef = (u) => typeof u === 'string' && u.startsWith('scorm:');

// ---------------------------------------------------------------- upload
// Unzips a SCORM package in the browser, uploads every file to storage and returns
// "scorm:<storage path of the launch file>" for the lesson's content_url.
export async function uploadScormZip(file, scope, onProgress = () => {}) {
  const { default: JSZip } = await import('../vendor/jszip.js');
  const zip = await JSZip.loadAsync(file);
  const manifestEntry = Object.values(zip.files).find((f) => !f.dir && /(^|\/)imsmanifest\.xml$/i.test(f.name));
  if (!manifestEntry) throw new Error('This .zip has no imsmanifest.xml, so it is not a SCORM package.');
  const root = manifestEntry.name.replace(/imsmanifest\.xml$/i, '');
  const xml = new DOMParser().parseFromString(await manifestEntry.async('string'), 'application/xml');

  // launch file: the resource the first <item> points to, else the first SCO resource with an href
  const resources = [...xml.getElementsByTagNameNS('*', 'resource')];
  const firstItem = xml.getElementsByTagNameNS('*', 'item')[0];
  const ref = firstItem?.getAttribute('identifierref');
  const scoType = (r) => (r.getAttribute('adlcp:scormtype') || r.getAttribute('adlcp:scormType') || r.getAttributeNS('*', 'scormtype') || r.getAttributeNS('*', 'scormType') || '').toLowerCase();
  const launchRes = resources.find((r) => r.getAttribute('identifier') === ref && r.getAttribute('href'))
    || resources.find((r) => scoType(r) === 'sco' && r.getAttribute('href'))
    || resources.find((r) => r.getAttribute('href'));
  if (!launchRes) throw new Error('Could not find the starting page in imsmanifest.xml.');
  const base = launchRes.getAttribute('xml:base') || '';
  const launch = (root + base + launchRes.getAttribute('href')).replace(/^\.\//, '');
  const version = /2004/.test(xml.getElementsByTagNameNS('*', 'schemaversion')[0]?.textContent || '') ? '2004' : '1.2';
  const title = xml.getElementsByTagNameNS('*', 'title')[0]?.textContent?.trim() || file.name.replace(/\.zip$/i, '');

  const folder = `${scope}/scorm/${crypto.randomUUID()}`;
  const files = Object.values(zip.files).filter((f) => !f.dir && !f.name.startsWith('__MACOSX/'));
  let done = 0;
  const queue = [...files];
  const worker = async () => {
    while (queue.length) {
      const f = queue.shift();
      const blob = await f.async('blob');
      const path = `${folder}/${f.name}`;
      // stored as a neutral type; the service worker sets the real Content-Type when serving
      const { error } = await supabase.storage.from('lms-content').upload(path, blob, { upsert: true, contentType: 'application/octet-stream' });
      if (error) throw new Error(`Upload failed for ${f.name}: ${error.message}`);
      onProgress(++done, files.length);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  return { contentUrl: `scorm:${folder}/${launch}`, version, title, fileCount: files.length };
}

// ---------------------------------------------------------------- runtime
let swReady = null;
export function ensureScormServer() {
  if (swReady) return swReady;
  swReady = (async () => {
    if (!('serviceWorker' in navigator)) throw new Error('This browser cannot play SCORM courses. Try Chrome, Edge, Firefox or Safari.');
    const reg = await navigator.serviceWorker.register(`./scorm-sw.js?base=${encodeURIComponent(STORAGE_BASE)}`, { scope: './scorm/' });
    const sw = reg.active || reg.waiting || reg.installing;
    if (sw && sw.state !== 'activated') {
      await new Promise((resolve) => sw.addEventListener('statechange', () => sw.state === 'activated' && resolve()));
    }
    return reg;
  })();
  return swReady;
}
export const scormLaunchUrl = (contentUrl) =>
  './scorm/pkg/' + contentUrl.slice('scorm:'.length).split('/').map(encodeURIComponent).join('/');

// Installs window.API (SCORM 1.2) and window.API_1484_11 (SCORM 2004) for one lesson.
// onComplete fires once when the package reports completed or passed.
export async function installScormApi({ userId, lessonId, onComplete }) {
  const { data: prior } = await supabase.from('scorm_attempts').select('cmi').eq('user_id', userId).eq('lesson_id', lessonId).maybeSingle();
  const cmi = { ...(prior?.cmi || {}) };
  let finished = false, lastError = '0', dirty = false;

  const statusOf = () => {
    const s12 = cmi['cmi.core.lesson_status'];
    const c04 = cmi['cmi.completion_status'], p04 = cmi['cmi.success_status'];
    if (s12 === 'completed' || s12 === 'passed' || c04 === 'completed' || p04 === 'passed') return 'completed';
    if (s12 === 'failed' || p04 === 'failed') return 'failed';
    return s12 || c04 || 'incomplete';
  };
  const scoreOf = () => {
    const v = cmi['cmi.core.score.raw'] ?? cmi['cmi.score.raw'];
    return v === undefined || v === '' ? null : Number(v);
  };
  const save = async () => {
    if (!dirty) return;
    dirty = false;
    await supabase.from('scorm_attempts').upsert({
      user_id: userId, lesson_id: lessonId, cmi, lesson_status: statusOf(), score: scoreOf(), updated_at: new Date().toISOString(),
    });
    if (statusOf() === 'completed' && !finished) { finished = true; onComplete?.(); }
  };

  const initial12 = {
    'cmi.core.student_id': userId, 'cmi.core.student_name': '', 'cmi.core.lesson_mode': 'normal',
    'cmi.core.credit': 'credit', 'cmi.core.entry': prior ? 'resume' : 'ab-initio',
    'cmi.core.lesson_status': cmi['cmi.core.lesson_status'] || 'not attempted', 'cmi.launch_data': '',
    'cmi.student_data.mastery_score': '', 'cmi.core.total_time': cmi['cmi.core.total_time'] || '0000:00:00',
  };
  const initial04 = {
    'cmi.learner_id': userId, 'cmi.learner_name': '', 'cmi.mode': 'normal', 'cmi.credit': 'credit',
    'cmi.entry': prior ? 'resume' : 'ab-initio', 'cmi.completion_status': cmi['cmi.completion_status'] || 'unknown',
    'cmi.success_status': cmi['cmi.success_status'] || 'unknown', 'cmi.launch_data': '',
  };
  const get = (k, defaults) => {
    if (k.endsWith('._count')) {
      const prefix = k.slice(0, -'_count'.length);
      const idx = new Set(Object.keys(cmi).filter((x) => x.startsWith(prefix)).map((x) => x.slice(prefix.length).split('.')[0]));
      return String(idx.size);
    }
    if (k.endsWith('._children')) return '';
    return String(cmi[k] ?? defaults[k] ?? '');
  };
  const set = (k, val) => { cmi[k] = String(val); dirty = true; lastError = '0'; return 'true'; };

  window.API = {
    LMSInitialize: () => 'true',
    LMSFinish: () => { dirty = true; save(); return 'true'; },
    LMSGetValue: (k) => get(k, initial12),
    LMSSetValue: (k, val) => set(k, val),
    LMSCommit: () => { save(); return 'true'; },
    LMSGetLastError: () => lastError,
    LMSGetErrorString: () => '',
    LMSGetDiagnostic: () => '',
  };
  window.API_1484_11 = {
    Initialize: () => 'true',
    Terminate: () => { dirty = true; save(); return 'true'; },
    GetValue: (k) => get(k, initial04),
    SetValue: (k, val) => set(k, val),
    Commit: () => { save(); return 'true'; },
    GetLastError: () => lastError,
    GetErrorString: () => '',
    GetDiagnostic: () => '',
  };
  const timer = setInterval(save, 30000);
  window.addEventListener('pagehide', () => { dirty = true; save(); }, { once: true });
  return () => { clearInterval(timer); dirty = true; save(); };
}
