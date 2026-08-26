// 记账本 Service Worker —— 离线缓存，数据仍存本机，无网络请求外发
const CACHE_NAME = 'jizhang-v18';
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css',
  './js/app.js',
  './js/db.js',
  './js/store.js',
  './js/defaults.js',
  './js/util.js',
  './js/charts.js',
  './js/settings.js',
  './js/mimo.js',
  './js/importer.js',
  './js/views/home.js',
  './js/views/list.js',
  './js/views/stats.js',
  './js/views/more.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // 放行小米 MiMo 识别接口（仅用于票据识别，不缓存）
  if (url.hostname === 'api.xiaomimimo.com') {
    event.respondWith(fetch(req).catch(() => new Response('', { status: 502 })));
    return;
  }
  // 绝不请求其他外部网络（本应用无其他外部依赖）
  if (url.origin !== self.location.origin) {
    // 不转发，也不缓存外部请求
    event.respondWith(new Response('', { status: 404 }));
    return;
  }
  // 网络优先：确保每次拿到最新版本，避免旧缓存混搭；离线时回退缓存
  event.respondWith(
    fetch(req).then((res) => {
      const clone = res.clone();
      caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
      return res;
    }).catch(() =>
      caches.match(req).then((cached) => cached || caches.match('./index.html'))
    )
  );
});
