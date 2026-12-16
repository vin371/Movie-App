const CACHE = 'vietstream-shell-v12';
const SHELL = ['/app', '/mobile-app.css', '/mobile-app.js', '/pwa/install.js', '/favicon.svg'];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(SHELL.map(path => new Request(path, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('vietstream-shell-') && key !== CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  const path = ['/app/1', '/web'].includes(url.pathname) ? '/app' : url.pathname;
  // Keep API responses and streams outside the offline cache.
  if (!SHELL.includes(path)) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    let response;
    try {
      response = await fetch(event.request, { cache: 'no-cache' });
      if (response.ok) {
        await cache.put(path, response.clone()).catch(() => {});
        return response;
      }
      if (response.status < 500) return response;
    } catch { /* Fall back to the last available shell when offline. */ }
    return (await cache.match(path)) || response || Response.error();
  })());
});
