// 電波がなくても開けるようにする。画面はまずネットから取り、だめなら前回のものを出す
const CACHE = 'redline-1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin || u.pathname.startsWith('/__/')) return;
  const keep = (key) => (res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(key, copy)); } return res; };
  if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).then(keep('/')).catch(() => caches.match('/')));
  else if (u.pathname.startsWith('/static/')) e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then(keep(e.request))));
  else e.respondWith(fetch(e.request).then(keep(e.request)).catch(() => caches.match(e.request)));
});
