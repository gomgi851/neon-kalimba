// 앱 파일은 새 것을 먼저 찾고, 인터넷이 없으면 저장해 둔 것을 쓴다. 큰 변환 파일과 글꼴은 저장본을 먼저 쓴다.
const V = 'kalimba-37';
const FILES = ['./', 'index.html', 'app.js', 'songs.js', 'convert.js', 'manifest.json', 'icon-180.png', 'favicon-32.png', 'icon-maskable-512.png', 'sheet.html', 'harmony.js', 'harmony-rules.json', 'vendor/tf.min.js', 'vendor/basic-pitch.json'];
addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => skipWaiting())));
addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('kalimba-') && x !== V).map(x => caches.delete(x)))).then(() => clients.claim())));
async function get(req) {
  const c = await caches.open(V), url = new URL(req.url), fixed = url.pathname.includes('/vendor/') || url.hostname.startsWith('fonts.');
  const hit = await c.match(req, { ignoreSearch: url.origin === location.origin });
  if (fixed && hit) return hit;
  // 앱 파일은 브라우저 캐시를 건너뛰고 서버에 새 판이 있는지 꼭 물어본다 (GitHub 은 10분 동안 옛 파일을 줄 수 있다)
  const fresh = url.origin === location.origin && !fixed ? fetch(url.href, { cache: 'no-cache', credentials: 'same-origin' }) : fetch(req);
  try { const r = await fresh; if (r.ok || r.type === 'opaque') c.put(req, r.clone()); return r; }
  catch (err) { if (hit) return hit; throw err; }
}
addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method === 'GET' && (u.origin === location.origin || u.hostname.startsWith('fonts.'))) e.respondWith(get(e.request));
});
