/* Makes the app open without a connection. Records live in IndexedDB, never here. */
/* The build replaces the next line with the list of files and a version, so every release is noticed. */
const BUILD = { version: 'dev', files: [] };
const CACHE = 'op-' + BUILD.version;

self.addEventListener('install', (e) => {
  // Not activated until the user agrees, so files never change under an open page
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', ...BUILD.files.map((f) => './' + f)])));
});
self.addEventListener('message', (e) => {
  if (e.data === 'update-now') self.skipWaiting();
});
self.addEventListener('activate', (e) => {
  // Other apps on the same github.io address have caches too: only tidy our own
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('op-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return;
  e.respondWith(
    caches.open(CACHE).then(async (c) => {
      const hit = await c.match(e.request, { ignoreVary: true, ignoreSearch: true });
      if (hit) return hit;
      if (e.request.mode === 'navigate') return (await c.match('./')) || fetch(e.request);
      return fetch(e.request);
    }),
  );
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((cs) => (cs[0] ? cs[0].focus() : self.clients.openWindow(e.notification.tag && e.notification.tag.startsWith('todo') ? './#todo' : './'))));
});
