// A small stand-in for the browser's CacheStorage: named maps of url -> bytes. Keys are full urls, as in the browser.
export function fakeCaches(initial = {}, base = 'https://emupedia.net/emupedia-game-half-life1/') {
	const stores = new Map(Object.entries(initial).map(([name, urls]) => [name, new Map(urls.map((u) => [u, new Uint8Array(1)]))]));
	const full = (key) => new URL(typeof key === 'string' ? key : key.url, base).href;

	return {
		stores,
		has: async (name) => stores.has(name),
		delete: async (name) => stores.delete(name),
		open: async (name) => {
			if (!stores.has(name)) stores.set(name, new Map());
			const store = stores.get(name);

			return {
				match: async (key) => store.has(full(key)) ? new Response(store.get(full(key))) : undefined,
				put: async (key, response) => { store.set(full(key), new Uint8Array(await response.arrayBuffer())); },
				keys: async () => [...store.keys()].map((url) => ({ url })),
				delete: async (key) => store.delete(full(key))
			};
		}
	};
}
