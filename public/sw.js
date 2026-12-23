const CACHE = 'vietstream-shell-v18';
const SHELL = ['/app', '/mobile-app.css', '/mobile-app.js', '/pwa/install.js', '/favicon.svg'];

async function validShell(path, response) {
  if (!response?.ok) return false;
  const type = response.headers.get('content-type') || '';
  if (path === '/app') return type.includes('text/html') && (await response.clone().text()).includes('id="cpmv-shell"');
  if (path.endsWith('.js')) return /javascript|ecmascript/i.test(type);
  if (path.endsWith('.css')) return type.includes('text/css');
  return type.includes('image/svg+xml');
}

async function network(request, timeoutMs = 2500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try { return await fetch(request, { cache:'no-cache', signal:controller.signal }); }
  finally { clearTimeout(timer); }
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const entries = await Promise.all(SHELL.map(async path => {
      const response = await network(path, 15000);
      if (!await validShell(path, response)) throw new Error('Invalid shell: ' + path);
      return [path, response];
    }));
    const cache = await caches.open(CACHE);
    await Promise.all(entries.map(([path, response]) => cache.put(path,response)));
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
  if (!SHELL.includes(path)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    let response;
    try {
      response = await network(event.request);
      if (await validShell(path,response)) {
        await cache.put(path,response.clone()).catch(() => {});
        return response;
      }
    } catch { /* Use last valid cached shell, never the Render interstitial. */ }
    const cached = await cache.match(path);
    return (await validShell(path,cached)) ? cached : response || Response.error();
  })());
});
