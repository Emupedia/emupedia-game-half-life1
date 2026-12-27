import test from 'node:test';
import assert from 'node:assert/strict';
import { forgetFile, forgetOldPage, loadFile } from '../web/data.js';
import { fakeCaches } from './cache-fixture.mjs';

const URL_ = '/emupedia-data-halflife1/hc.zip';
const bytes = (n) => new Uint8Array(n).fill(7);

// answers every request with n bytes, and counts the requests
function server(n, status = 200) {
	const calls = [];
	return { calls, fetch: async (url) => { calls.push(url); return new Response(bytes(n), { status }); } };
}

test('loadFile downloads, reports progress and caches', async () => {
	const web = server(10), caches = fakeCaches(), seen = [];
	const data = await loadFile(URL_, 10, (n) => seen.push(n), { fetch: web.fetch, caches });
	assert.equal(data.length, 10);
	assert.equal(seen.at(-1), 10);
	assert.equal(caches.stores.get('hl1-data-v1').size, 1);
});

test('loadFile uses the cache when the length matches', async () => {
	const web = server(10), caches = fakeCaches();
	await loadFile(URL_, 10, () => {}, { fetch: web.fetch, caches });
	await loadFile(URL_, 10, () => {}, { fetch: web.fetch, caches });
	assert.equal(web.calls.length, 1);
});

test('loadFile downloads again when the cached length differs', async () => {
	const caches = fakeCaches();
	await loadFile(URL_, 10, () => {}, { fetch: server(10).fetch, caches });
	const web = server(12);
	assert.equal((await loadFile(URL_, 12, () => {}, { fetch: web.fetch, caches })).length, 12);
	assert.equal(web.calls.length, 1);
});

// the site's CDN keeps a .zip for 10 minutes: asked for by its name, a file that has just changed would come back as the old one, which the page rejects
test('loadFile asks the server by an address that changes with the size of the file, and keeps the copy under the plain one', async () => {
	const web = server(10), caches = fakeCaches();
	await loadFile(URL_, 10, () => {}, { fetch: web.fetch, caches });
	assert.deepEqual(web.calls, [`${URL_}?v=10`]);
	assert.deepEqual([...caches.stores.get('hl1-data-v1').keys()], [new URL(URL_, 'https://emupedia.net/').href]);   // (the cache keys by the full address)
});

test('loadFile rejects a short download and caches nothing', async () => {
	const caches = fakeCaches();
	await assert.rejects(loadFile(URL_, 10, () => {}, { fetch: server(4).fetch, caches }), /Download failed: hc\.zip/);
	assert.equal(caches.stores.get('hl1-data-v1')?.size ?? 0, 0);
});

test('loadFile rejects a 404', async () => {
	await assert.rejects(loadFile(URL_, 10, () => {}, { fetch: server(10, 404).fetch, caches: fakeCaches() }), /Download failed: hc\.zip \(HTTP 404\)/);
});

test('loadFile works when there is no cache storage', async () => {
	assert.equal((await loadFile(URL_, 10, () => {}, { fetch: server(10).fetch })).length, 10);
});

test('loadFile works when the cache is full', async () => {
	const caches = fakeCaches();
	const open = caches.open;
	caches.open = async (name) => ({ ...(await open(name)), put: async () => { throw new Error('QuotaExceededError'); } });
	assert.equal((await loadFile(URL_, 10, () => {}, { fetch: server(10).fetch, caches })).length, 10);
});

test("forgetOldPage removes only this folder's cached files and service worker", async () => {
	const mine = 'https://emupedia.net/emupedia-game-half-life1/hc.zip', other = 'https://emupedia.net/emupedia-game-quake1/pak0.zip';
	const caches = fakeCaches({ data: [mine, other] }), gone = [];
	const reg = (scope) => ({ scope, unregister: async () => { gone.push(scope); } });
	await forgetOldPage({
		caches,
		location: { href: 'https://emupedia.net/emupedia-game-half-life1/index.html' },
		navigator: { serviceWorker: { getRegistrations: async () => [reg('https://emupedia.net/emupedia-game-half-life1/'), reg('https://emupedia.net/emupedia-game-quake1/'), reg('https://emupedia.net/')] } }
	});
	assert.deepEqual([...caches.stores.get('data').keys()], [other]);
	assert.deepEqual(gone, ['https://emupedia.net/emupedia-game-half-life1/']);
});

test('forgetOldPage never throws', async () => {
	await forgetOldPage({});
	await forgetOldPage({ caches: { has: async () => { throw new Error('SecurityError'); } }, location: { href: 'https://a/b/' }, navigator: {} });
});

test('a download that stops sending is given up', async () => {
	const stalled = async () => new Response(new ReadableStream({ start(c) { c.enqueue(bytes(4)); } }));
	await assert.rejects(loadFile(URL_, 10, () => {}, { fetch: stalled, stallMs: 40 }), /Download failed: hc\.zip stalled/);
});

test('a server that never answers is given up', async () => {
	await assert.rejects(loadFile(URL_, 10, () => {}, { fetch: () => new Promise(() => {}), stallMs: 40 }), /Download failed: hc\.zip stalled/);
});

test('forgetFile drops one file from the cache', async () => {
	const caches = fakeCaches();
	await loadFile(URL_, 10, () => {}, { fetch: server(10).fetch, caches });
	await forgetFile(URL_, { caches });
	assert.equal(caches.stores.get('hl1-data-v1').size, 0);
});
