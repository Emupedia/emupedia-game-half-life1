// Fetching the game data: with progress, kept in the browser's cache storage, and used only while its length and its SHA-256 are the ones games.js says.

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
export const within = (promise, ms) => new Promise((resolve, reject) => {
	const timer = setTimeout(() => reject(new Error(`stalled: nothing arrived for ${Math.ceil(ms / 1000)} seconds`)), ms);
	promise.then(resolve, reject).finally(() => clearTimeout(timer));
});

/** The bytes of a response, saying how many have come as they come; given up when nothing arrives for stallMs. */
export async function receive(response, onProgress, stallMs) {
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

// what is wrong with data that should be the file that expected ({ bytes, sha256 }) names: '' when nothing is. Only a page at an address that is not secure has no SubtleCrypto: the length then has to do
async function wrong(data, { bytes, sha256 }, env) {
	if (data.length !== bytes) return `is ${data.length} bytes, expected ${bytes}`;
	const subtle = (env.crypto ?? globalThis.crypto)?.subtle;
	if (!subtle) return '';
	const hash = [...new Uint8Array(await subtle.digest('SHA-256', data))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
	return hash === sha256 ? '' : 'is not the file the page expects (its SHA-256 differs)';
}

/** The bytes of a data file, which must be the file that expected names: { bytes: its length, sha256: its hash in hex }.
 * @throws {Error} "Download failed: <name> …" when it cannot be had whole; nothing is cached then */
export async function loadFile(url, expected, onProgress, env = globalThis) {
	const { bytes, sha256 } = expected;
	const name = url.split('/').pop();
	const cache = await openCache(env);

	try {
		const hit = await cache?.match(url);
		if (hit) {
			const data = new Uint8Array(await hit.arrayBuffer());
			if (!(await wrong(data, expected, env))) {
				onProgress(bytes, { kept: true }); // (not downloaded: the meter must not count it as speed)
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
		const response = await within(env.fetch(`${url}?v=${sha256.slice(0, 12)}`, { signal: request.signal }), stallMs);
		if (!response.ok) throw new Error(`(HTTP ${response.status})`);
		data = await receive(response, onProgress, stallMs);
	} catch (error) {
		request.abort();
		throw new Error(`Download failed: ${name} ${error.message}`);
	}
	const problem = await wrong(data, expected, env);
	if (problem) throw new Error(`Download failed: ${name} ${problem}`);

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
