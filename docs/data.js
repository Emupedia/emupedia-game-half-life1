// Fetching the game data: with progress, kept in the browser's cache storage, and used again only while its length still matches.

const CACHE = 'hl1-data-v1';
const OLD_CACHE = 'data'; // what the old page's service worker used; other pages on the same site may use the name too
const STALL_MS = 60000; // a download that brings nothing for this long is given up

async function openCache(env) {
	try {
		return env.caches ? await env.caches.open(CACHE) : null;
	} catch {
		return null; // storage is blocked: play without it
	}
}

// the promise, unless nothing comes of it for ms
const within = (promise, ms) => new Promise((resolve, reject) => {
	const timer = setTimeout(() => reject(new Error(`stalled: nothing arrived for ${Math.ceil(ms / 1000)} seconds`)), ms);
	promise.then(resolve, reject).finally(() => clearTimeout(timer));
});

async function receive(response, onProgress, stallMs) {
	if (!response.body) return new Uint8Array(await response.arrayBuffer());

	const reader = response.body.getReader(), chunks = [];
	let loaded = 0;
	for (;;) {
		const { done, value } = await within(reader.read(), stallMs);
		if (done) break;
		chunks.push(value);
		loaded += value.length;
		onProgress(loaded);
	}

	const all = new Uint8Array(loaded);
	let at = 0;
	for (const chunk of chunks) {
		all.set(chunk, at);
		at += chunk.length;
	}
	return all;
}

/** The bytes of a data file, which must be exactly `bytes` long.
 * @throws {Error} "Download failed: <name> …" when it cannot be had whole; nothing is cached then */
export async function loadFile(url, bytes, onProgress, env = globalThis) {
	const name = url.split('/').pop();
	const cache = await openCache(env);

	try {
		const hit = await cache?.match(url);
		if (hit) {
			const data = new Uint8Array(await hit.arrayBuffer());
			if (data.length === bytes) {
				onProgress(bytes);
				return data;
			}
		}
	} catch {
		// an unreadable cache entry is the same as none
	}

	let data;
	const stallMs = env.stallMs ?? STALL_MS, request = new AbortController();
	try {
		// ?v=: the CDN in front of the site keeps a .zip for 10 minutes; asked for by its name, a file that has just changed would come back as the old one. The server ignores it, and the copy is kept under the plain address
		const response = await within(env.fetch(`${url}?v=${bytes}`, { signal: request.signal }), stallMs);
		if (!response.ok) throw new Error(`(HTTP ${response.status})`);
		data = await receive(response, onProgress, stallMs);
	} catch (error) {
		request.abort();
		throw new Error(`Download failed: ${name} ${error.message}`);
	}
	if (data.length !== bytes) throw new Error(`Download failed: ${name} is ${data.length} bytes, expected ${bytes}`);

	try {
		await cache?.put(url, new Response(data));
	} catch {
		// no room to keep it: it will be downloaded again next time
	}
	return data;
}

/** Drops a data file from the cache, so that it is downloaded again. Never throws. */
export async function forgetFile(url, env = globalThis) {
	try {
		await (await openCache(env))?.delete(url);
	} catch {
		// it cannot be removed: the next try finds it again
	}
}

/** Removes what the old page left behind in this folder: its service worker and the files it cached. Never throws. */
export async function forgetOldPage(env = globalThis) {
	try {
		const folder = new URL('./', env.location.href).href;

		try {
			if (await env.caches.has(OLD_CACHE)) {
				const cache = await env.caches.open(OLD_CACHE);
				for (const request of await cache.keys()) {
					if (request.url.startsWith(folder)) await cache.delete(request);
				}
			}
		} catch {
			// no cache storage
		}

		for (const registration of await env.navigator.serviceWorker.getRegistrations()) {
			if (registration.scope === folder) await registration.unregister();
		}
	} catch {
		// nothing to forget, or no way to look
	}
}
