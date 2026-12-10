// 電波のない現場でも開けるように、アプリのファイルを端末に保存しておく。
// ファイルを直したら VERSION を上げる（上げないと古いまま表示される）。
const VERSION = 'v0.5.1';
const FILES = [
  './', 'index.html', 'style.css', 'manifest.webmanifest',
  'js/templates.js', 'js/db.js', 'js/excel.js', 'js/pdf.js', 'js/app.js',
  'vendor/exceljs.min.js', 'icon-180.png', 'icon-192.png', 'icon-512.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// 電波があれば新しいものを取りに行き、だめなら保存しておいたものを使う
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request)
      .then(res => {
        const copy = res.clone();
        caches.open(VERSION).then(c => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
