/* VitaPulse Service Worker: offline app shell, API read cache, Web Push. */
const VERSION = 'v1';
const SHELL_CACHE = `vp-shell-${VERSION}`;
const ASSET_CACHE = `vp-assets-${VERSION}`;
const API_CACHE = `vp-api-${VERSION}`;
const PDF_CACHE = `vp-pdfs-${VERSION}`;
const ACTIVE_CACHES = [SHELL_CACHE, ASSET_CACHE, API_CACHE, PDF_CACHE];
// User-specific caches: never shared between accounts, cleared on login/logout/401.
const PRIVATE_CACHE_PREFIXES = ['vp-api-', 'vp-pdfs-'];

// The worker lives at <base>/sw.js: BASE_URL is '/' for root deployments and
// '/<repo>/' for GitHub Pages project sites. All shell paths are scope-relative.
const BASE_URL = new URL('./', self.location.href).href;
const SHELL_INDEX = new URL('index.html', BASE_URL).href;

async function clearPrivateCaches() {
  const keys = await caches.keys();
  await Promise.all(
    keys
      .filter((key) => PRIVATE_CACHE_PREFIXES.some((prefix) => key.startsWith(prefix)))
      .map((key) => caches.delete(key)),
  );
}

const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './favicon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/badge-72.png',
].map((path) => new URL(path, BASE_URL).href);

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      await Promise.allSettled(PRECACHE_URLS.map((url) => cache.add(new Request(url, { cache: 'reload' }))));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((key) => !ACTIVE_CACHES.includes(key)).map((key) => caches.delete(key)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
  if (event.data && event.data.type === 'CLEAR_PRIVATE_CACHES') {
    const reply = (event.ports && event.ports[0]) || null;
    clearPrivateCaches()
      .then(() => reply && reply.postMessage({ ok: true }))
      .catch(() => reply && reply.postMessage({ ok: false }));
  }
});

function isCacheableApi(url) {
  if (url.pathname.startsWith('/api/push/')) return false;
  if (url.pathname.startsWith('/api/health')) return false;
  if (url.pathname.startsWith('/api/auth/') && url.pathname !== '/api/auth/me') return false;
  if (url.pathname.startsWith('/api/admin')) return false;
  const allowed = [
    '/api/auth/me',
    '/api/day',
    '/api/intakes',
    '/api/notes',
    '/api/survey',
    '/api/analyses',
    '/api/profile',
    '/api/settings',
    '/api/catalog',
    '/api/notifications',
  ];
  return allowed.some((prefix) => url.pathname === prefix || url.pathname.startsWith(`${prefix}/`));
}

async function handleNavigation(request) {
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      const cache = await caches.open(SHELL_CACHE);
      cache.put(SHELL_INDEX, response.clone()).catch(() => {});
    }
    return response;
  } catch (err) {
    const cache = await caches.open(SHELL_CACHE);
    const cached = (await cache.match(SHELL_INDEX)) || (await cache.match(BASE_URL));
    if (cached) return cached;
    return new Response(
      '<!doctype html><html lang="ru"><meta charset="utf-8"><title>VitaPulse</title><body style="font-family:system-ui;padding:32px;background:#F6F9F8;color:#14201C"><h1 style="color:#1F6F5C">Нет подключения</h1><p>Откройте VitaPulse один раз онлайн, чтобы приложение сохранилось для просмотра офлайн.</p></body></html>',
      { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
    );
  }
}

async function handlePdf(request) {
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      const cache = await caches.open(PDF_CACHE);
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch (err) {
    const cache = await caches.open(PDF_CACHE);
    const cached = await cache.match(request);
    if (cached) return cached;
    return new Response(JSON.stringify({ error: 'PDF недоступен офлайн: откройте его один раз с подключением.' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }
}

async function handleApi(request) {
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      const cache = await caches.open(API_CACHE);
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch (err) {
    const cache = await caches.open(API_CACHE);
    const cached = await cache.match(request);
    if (cached) {
      const headers = new Headers(cached.headers);
      headers.set('X-VP-Offline', '1');
      return new Response(await cached.blob(), { status: cached.status, statusText: cached.statusText, headers });
    }
    return new Response(
      JSON.stringify({ error: 'Нет подключения. Эти данные ещё не сохранены для офлайн-просмотра.' }),
      { status: 503, headers: { 'Content-Type': 'application/json; charset=utf-8' } },
    );
  }
}

async function handleAsset(request) {
  const cache = await caches.open(ASSET_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response && response.ok) cache.put(request, response.clone()).catch(() => {});
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const isApi = url.pathname.startsWith('/api/');

  // The API may live on another origin (GitHub Pages frontend + Railway backend):
  // keep the same read cache/offline fallback for it, but never touch other hosts.
  if (url.origin !== self.location.origin) {
    if (!isApi) return;
    if (/^\/api\/analyses\/\d+\/file$/.test(url.pathname)) {
      event.respondWith(handlePdf(request));
      return;
    }
    if (isCacheableApi(url)) event.respondWith(handleApi(request));
    return;
  }

  // Never intercept Vite dev-server modules/HMR - only production assets and API are cached.
  if (
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/@') ||
    url.pathname.startsWith('/node_modules/') ||
    url.searchParams.has('t') ||
    url.searchParams.has('import')
  ) {
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(request));
    return;
  }

  if (isApi) {
    if (/^\/api\/analyses\/\d+\/file$/.test(url.pathname)) {
      event.respondWith(handlePdf(request));
      return;
    }
    if (isCacheableApi(url)) {
      event.respondWith(handleApi(request));
    }
    return;
  }

  event.respondWith(handleAsset(request));
});

/* ------------------------------- Web Push ------------------------------- */

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (err) {
    data = { title: 'VitaPulse', body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'VitaPulse';
  const options = {
    body: data.body || 'Откройте VitaPulse, чтобы посмотреть подробности.',
    icon: data.icon || new URL('icons/icon-192.png', BASE_URL).href,
    badge: data.badge || new URL('icons/badge-72.png', BASE_URL).href,
    tag: data.tag || `vitapulse-${Date.now()}`,
    renotify: true,
    vibrate: [120, 60, 120],
    data: { url: data.url || data.data?.url || './' },
    actions: [{ action: 'open', title: 'Открыть VitaPulse' }],
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  // Notification links are app-relative ('/settings'): resolve them inside the
  // deploy base so they work both at '/' and at '/<repo>/'.
  const raw = event.notification.data?.url || './';
  const targetUrl = /^https?:\/\//i.test(raw)
    ? raw
    : new URL(raw.replace(/^\/+/, ''), BASE_URL).href;
  event.waitUntil(
    (async () => {
      const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of clientList) {
        if ('focus' in client) {
          try {
            await client.focus();
            if ('navigate' in client) {
              await client.navigate(targetUrl).catch(() => {});
            }
            return;
          } catch (err) {
            /* try the next client */
          }
        }
      }
      if (self.clients.openWindow) await self.clients.openWindow(targetUrl);
    })(),
  );
});
