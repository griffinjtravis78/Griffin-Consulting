// Griffin Academy: SCORM package server.
// Supabase Storage serves .html as text/plain, so SCORM packages can't run straight from it.
// This service worker answers requests for ./scorm/pkg/<storage path> by fetching the file
// from the public storage bucket and returning it with the right Content-Type, from this
// site's own origin. That also lets the package find the SCORM API on the parent page.
const params = new URL(self.location.href).searchParams;
const STORAGE_BASE = params.get('base'); // https://<ref>.supabase.co/storage/v1/object/public/lms-content/

const TYPES = {
  html: 'text/html; charset=utf-8', htm: 'text/html; charset=utf-8', xhtml: 'application/xhtml+xml',
  js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8',
  json: 'application/json', xml: 'application/xml', xsd: 'application/xml', txt: 'text/plain; charset=utf-8',
  svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', ico: 'image/x-icon',
  mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', vtt: 'text/vtt',
  woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', eot: 'application/vnd.ms-fontobject',
  pdf: 'application/pdf', swf: 'application/x-shockwave-flash',
};

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  const marker = '/scorm/pkg/';
  const i = url.pathname.indexOf(marker);
  if (url.origin !== self.location.origin || i === -1 || !STORAGE_BASE) return;
  const path = url.pathname.slice(i + marker.length);
  if (path.split('/').some((seg) => seg === '..')) return event.respondWith(new Response('Bad path', { status: 400 }));
  event.respondWith((async () => {
    const res = await fetch(STORAGE_BASE + path, { headers: event.request.headers.get('range') ? { range: event.request.headers.get('range') } : {} });
    if (!res.ok && res.status !== 206) return new Response('Not found', { status: 404 });
    const ext = decodeURIComponent(path).split('.').pop().toLowerCase();
    const headers = new Headers(res.headers);
    headers.set('Content-Type', TYPES[ext] || 'application/octet-stream');
    headers.delete('content-disposition');
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  })());
});
