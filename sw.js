/* 타임라인 메모 — 앱 셸 캐시 (버전 이름을 올리면 이전 캐시는 자동 삭제됨) */
const CACHE_NAME = 'memo-cache-v2';
const APP_SHELL = ['./', './index.html', './icon-v3.png'];

function abs(path) {
  try { return new URL(path, self.location.href).href; } catch (e) { return path; }
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    let cache = null;
    try { cache = await caches.open(CACHE_NAME); } catch (e) {}
    if (cache) {
      await Promise.all(APP_SHELL.map(async (path) => {
        try {
          const res = await fetch(new Request(abs(path), { cache: 'no-cache' }));
          if (res && res.ok) await cache.put(abs(path), res);
        } catch (e) {}
      }));
    }
    try { await self.skipWaiting(); } catch (e) {}
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)));
    } catch (e) {}
    try { await self.clients.claim(); } catch (e) {}
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (!req || req.method !== 'GET') return;

  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;

  const cachePromise = caches.open(CACHE_NAME);

  // 화면을 그린 뒤 백그라운드에서 서버 응답으로 캐시를 갱신하기 위한 요청 (HTTP 캐시를 거치지 않음)
  let networkPromise;
  try {
    networkPromise = fetch(new Request(req, { cache: 'no-cache' }));
  } catch (e) {
    networkPromise = fetch(req);
  }
  networkPromise = networkPromise.then(async (res) => {
    if (res && res.ok && (res.type === 'basic' || res.type === 'default')) {
      try {
        const cache = await cachePromise;
        await cache.put(req, res.clone());
      } catch (e) {}
    }
    return res;
  });

  try { event.waitUntil(networkPromise.then(() => {}).catch(() => {})); } catch (e) {}

  event.respondWith((async () => {
    let cache = null;
    try { cache = await cachePromise; } catch (e) {}

    let cached = null;
    if (cache) {
      try { cached = await cache.match(req, { ignoreSearch: true }); } catch (e) {}
      if (!cached && req.mode === 'navigate') {
        try { cached = await cache.match(abs('./index.html')); } catch (e) {}
      }
    }

    // 캐시에 있으면 네트워크를 기다리지 않고 바로 응답 (오프라인에서도 즉시 열림)
    if (cached) return cached;

    try {
      return await networkPromise;
    } catch (err) {
      let fallback = null;
      if (cache) {
        try { fallback = await cache.match(abs('./index.html')); } catch (e) {}
      }
      if (fallback) return fallback;
      throw err;
    }
  })());
});
