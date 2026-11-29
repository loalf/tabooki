// The old web app (frontend/, replaced by this one on 2026-11-29) installed a service worker at
// /sw.js that kept serving its own cached copy. Browsers look here for updates to it: this one
// deletes those caches, unregisters itself and reloads open tabs, so they get the current app.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) await caches.delete(key);
      await self.registration.unregister();
      for (const client of await self.clients.matchAll({ type: 'window' })) client.navigate(client.url);
    })(),
  );
});
