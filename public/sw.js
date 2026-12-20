const SHELL_CACHE = 'mangamotion-shell-v35';
const AUDIO_CACHE = 'mangamotion-audio-v1';
const OFFLINE_CACHE = 'mangamotion-offline-v1';

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(SHELL_CACHE).then((c) => c.addAll(['/', '/css/style.css', '/js/app.js', '/icons.svg', '/manifest.webmanifest', '/icon.svg', '/icon-192.png'])).catch(() => {})
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== SHELL_CACHE && k !== AUDIO_CACHE && k !== OFFLINE_CACHE).map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept private auth/user/community/admin routes
  if (
    url.pathname.startsWith('/api/auth/') ||
    url.pathname.startsWith('/api/user/') ||
    url.pathname.startsWith('/api/community/') ||
    url.pathname.startsWith('/api/admin/') ||
    url.pathname === '/admin' ||
    url.pathname === '/admin.html' ||
    url.pathname === '/css/admin.css' ||
    url.pathname === '/js/admin.js' ||
    url.pathname === '/js/admin-theme.js'
  ) return;

  // Offline-saved chapters & proxied page images: check offline cache first for instant zero-network reading!
  if (url.pathname === '/api/extract' || url.pathname === '/api/proxy') {
    event.respondWith(
      caches.open(OFFLINE_CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        return fetch(req);
      })
    );
    return;
  }

  // Cache-first for immutable ear-verified audio clips
  if (url.pathname.startsWith('/api/audio/')) {
    event.respondWith(
      caches.open(AUDIO_CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const fresh = await fetch(req);
        if (fresh.ok) cache.put(req, fresh.clone()).catch(() => {});
        return fresh;
      })
    );
    return;
  }

  // Stale-While-Revalidate for static shell assets (instant <25ms boot + always fresh in background!)
  if (
    url.pathname === '/' ||
    url.pathname.startsWith('/css/') ||
    url.pathname.startsWith('/js/') ||
    url.pathname === '/manifest.webmanifest' ||
    url.pathname === '/icon.svg'
  ) {
    event.respondWith(
      caches.open(SHELL_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        const networkPromise = fetch(req)
          .then((fresh) => {
            if (fresh.ok) cache.put(req, fresh.clone()).catch(() => {});
            return fresh;
          })
          .catch(() => cached);
        return cached || networkPromise;
      })
    );
  }
});
