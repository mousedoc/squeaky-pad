const cacheName = 'squeaky-pad-v8';
const assets = [
  './', './index.html', './style.css', './app.js', './manifest.webmanifest',
  './icon-192.png', './icon-512.png', './apple-touch-icon.png',
  ...[1, 2, 3, 4].flatMap((number) => [
    `./audio/squeeze-${number}.wav`, `./audio/release-${number}.wav`
  ])
];
const scope = new URL(self.registration.scope);

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(assets.map((asset) => new Request(asset, { cache: "reload" })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys
    .filter((key) => key.startsWith('squeaky-pad-') && key !== cacheName)
    .map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== scope.origin
      || !url.pathname.startsWith(scope.pathname)) return;
  event.respondWith(fetch(event.request).catch(async () => {
    const cache = await caches.open(cacheName);
    return await cache.match(event.request, { ignoreSearch: true })
      || (event.request.mode === 'navigate' ? await cache.match('./') : Response.error());
  }));
});
