// This page uses no service worker. The old one at this address answered game zips from its cache for ever, so this file replaces it:
// it takes over at once, drops the files the old one cached for this folder, and unregisters itself.

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
	event.waitUntil((async () => {
		try {
			if (await caches.has('data')) {
				const cache = await caches.open('data');
				for (const request of await cache.keys()) {
					// other pages on this site share the cache's name: only this folder's entries are ours
					if (request.url.startsWith(self.registration.scope)) await cache.delete(request);
				}
			}
		} finally {
			await self.registration.unregister();
		}
	})());
});
