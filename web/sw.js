const cacheName = 'zukibox-shell-v21';
const shell = ['./', 'index.html', 'style.css', 'catalog.js', 'vidsrc.js', 'embed-sources.js', 'gogoanime.js', 'addons.js', 'playback.js', 'tv.js', 'regions.json', 'sources.js',
  'official-feeds.json', 'official-cache.json', 'player-controls.js', 'live-tracks.js', 'subtitles.js', 'app.js', 'manifest.webmanifest',
  'assets/zuki-logo.png', 'assets/icon.png', 'assets/icon-512.png', 'assets/scene.webp'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(shell)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.indexOf('zukibox-shell-') === 0 && key !== cacheName).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(fetch(request).catch(() => caches.match(request).then(result => result || (request.mode === 'navigate' ? caches.match('./') : Response.error()))));
});
