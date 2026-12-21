const SHELL_CACHE = 'mangamotion-shell-v38';
const AUDIO_CACHE = 'mangamotion-audio-v1';
const OFFLINE_CACHE = 'mangamotion-offline-v1';
const SHELL_PRECACHE = ['/', '/css/style.css', '/js/app.js', '/icons.svg', '/manifest.webmanifest', '/icon.svg', '/icon-192.png'];

const absUrl = (path) => new URL(path, self.location.origin).href;

async function precacheShell() {
  const cache = await caches.open(SHELL_CACHE);
  await Promise.all(
    SHELL_PRECACHE.map(async (path) => {
      try {
        // no-cache: always validate with the server so a fresh deploy is picked up
        const res = await fetch(new Request(absUrl(path), { cache: 'no-cache' }));
        if (res && res.ok) await cache.put(absUrl(path), res);
      } catch {}
    })
  );
}

self.addEventListener('install', (event) => {
  // Activate the new version immediately — never sit in "waiting" state.
  self.skipWaiting();
  event.waitUntil(precacheShell().catch(() => {}));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const keys = await caches.keys();
        await Promise.all(
          keys
            .filter((k) => k.startsWith('mangamotion-') && k !== SHELL_CACHE && k !== AUDIO_CACHE && k !== OFFLINE_CACHE)
            .map((k) => caches.delete(k))
        );
      } catch {}
      try {
        await self.clients.claim();
      } catch {}
      try {
        const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        for (const client of wins) {
          try {
            client.postMessage({ type: 'MM_SW_ACTIVATED', cache: SHELL_CACHE });
          } catch {}
        }
      } catch {}
    })()
  );
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }
  if (data.type === 'REFRESH_SHELL') {
    event.waitUntil(
      (async () => {
        try {
          await caches.delete(SHELL_CACHE);
        } catch {}
        await precacheShell().catch(() => {});
        try {
          event.source?.postMessage({ type: 'MM_SHELL_REFRESHED', cache: SHELL_CACHE });
        } catch {}
      })()
    );
  }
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

  // App shell (HTML, JS, CSS, manifest, icons): NETWORK-FIRST so every open/reload
  // always gets the latest deployment; cached shell is only an offline/slow fallback.
  const isHtml = req.mode === 'navigate' || url.pathname === '/' || url.pathname === '/index.html';
  const isShellAsset =
    isHtml ||
    url.pathname.startsWith('/css/') ||
    url.pathname.startsWith('/js/') ||
    url.pathname === '/manifest.webmanifest' ||
    url.pathname === '/icon.svg' ||
    url.pathname === '/icons.svg';

  if (isShellAsset) {
    event.respondWith(handleShellRequest(req, isHtml));
  }
});

async function handleShellRequest(req, isHtml) {
  const cache = await caches.open(SHELL_CACHE);
  // Navigations carry query strings (?chapter=..., ?view=library); cache HTML under '/'.
  const cacheKey = isHtml ? absUrl('/') : req;
  const cached = await cache.match(cacheKey, { ignoreSearch: true });

  const network = (async () => {
    let fresh;
    if (isHtml) {
      fresh = await fetch(new Request(req.url, { cache: 'no-cache', credentials: 'same-origin' }));
    } else {
      try {
        fresh = await fetch(req, { cache: 'no-cache' });
      } catch {
        fresh = await fetch(req);
      }
    }
    if (fresh && fresh.ok) {
      cache.put(cacheKey, fresh.clone()).catch(() => {});
    }
    return fresh;
  })();

  if (!cached) {
    try {
      return await network;
    } catch {
      return Response.error();
    }
  }

  // Network normally wins in <200ms; if the connection stalls, use cached shell after 3s.
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve(cached), 3000);
  });
  try {
    const res = await Promise.race([network, timeout]);
    return res || cached;
  } catch {
    return cached;
  } finally {
    clearTimeout(timer);
  }
}
