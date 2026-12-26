const CACHE = 'krikbuzz-shell-v1';
const SHELL = ['/', '/theme.js', '/favicon.svg', '/manifest.webmanifest', '/icon-192.png'];

async function cacheShell() {
  const cache = await caches.open(CACHE);
  await cache.addAll(SHELL);
  const page = await (await cache.match('/')).text();
  const assets = page.match(/\/assets\/[^"']+/g) ?? [];
  await cache.addAll(assets);
}

async function removeOldCaches() {
  const names = await caches.keys();
  await Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name)));
}

async function loadPage(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) await cache.put('/', response.clone());
    return response;
  } catch {
    return (await cache.match('/')) ?? Response.error();
  }
}

async function loadAsset(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(CACHE);
    await cache.put(request, response.clone());
  }
  return response;
}

self.addEventListener('install', (event) => {
  event.waitUntil(cacheShell().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(removeOldCaches().then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  const isOwnFile = request.method === 'GET' && url.origin === self.location.origin;
  if (!isOwnFile || url.pathname.startsWith('/api') || url.pathname === '/ws') return;
  event.respondWith(request.mode === 'navigate' ? loadPage(request) : loadAsset(request));
});

self.addEventListener('message', (event) => {
  if (event.data?.type !== 'cache-assets') return;
  const urls = event.data.urls.filter((url) => url.startsWith(`${self.location.origin}/assets/`));
  event.waitUntil(Promise.all(urls.map((url) => loadAsset(new Request(url)).catch(() => {}))));
});

self.addEventListener('push', (event) => {
  const message = event.data?.json();
  if (!message) return;
  event.waitUntil(
    self.registration.showNotification(message.title, {
      body: message.body,
      tag: message.tag,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      data: { url: message.url },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window' }).then((windows) => {
      const open = windows.find((client) => 'focus' in client);
      return open ? open.focus() : self.clients.openWindow(event.notification.data.url);
    }),
  );
});
