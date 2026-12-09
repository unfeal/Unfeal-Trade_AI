const cacheName = 'unfeal-trading-ai-v19';
const assets = ['./index.html','./manifest.webmanifest','./icon-192.png','./icon-512.png','./unfeal-theme.css','./live-trading.css','./unfeal-motion.mjs'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(assets)));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key !== cacheName && /^(memecoin-desk-|unfeal-trading-ai-)/.test(key))
    .map(key => caches.delete(key)))));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || !assets.some(path => new URL(path,self.registration.scope).href === request.url) && request.mode !== 'navigate') return;
  if (new URL(request.url).pathname.match(/\/(live|agent-lab|spot)\.html$/)) return;
  event.respondWith(fetch(request).catch(async () => {
    const cache = await caches.open(cacheName);
    return await cache.match(request) || (request.mode === 'navigate' ? await cache.match('./index.html') : Response.error());
  }));
});
