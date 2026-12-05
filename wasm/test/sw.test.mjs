import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { fakeCaches } from './cache-fixture.mjs';

const source = () => fs.readFileSync(new URL('../web/sw.js', import.meta.url), 'utf8');
const scope = 'https://emupedia.net/emupedia-game-half-life1/';

// runs sw.js as a service worker would, and hands back its listeners
function load(caches) {
	const listeners = {}, done = [];
	const self = {
		addEventListener: (type, fn) => { listeners[type] = fn; },
		skipWaiting: () => { done.push('skipWaiting'); },
		registration: { scope, unregister: async () => { done.push('unregister'); } }
	};
	vm.runInNewContext(source(), { self, caches });
	return { listeners, done };
}

test('install takes over at once', () => {
	const { listeners, done } = load(fakeCaches());
	listeners.install({});
	assert.deepEqual(done, ['skipWaiting']);
});

test("activate removes this folder's cached files and unregisters", async () => {
	const caches = fakeCaches({ data: [scope + 'hl.zip', 'https://emupedia.net/emupedia-game-quake1/pak0.zip'] });
	const { listeners, done } = load(caches);
	let waited;
	listeners.activate({ waitUntil: (p) => { waited = p; } });
	await waited;
	assert.deepEqual([...caches.stores.get('data').keys()], ['https://emupedia.net/emupedia-game-quake1/pak0.zip']);
	assert.deepEqual(done, ['unregister']);
});

test('it does not intercept any request', () => {
	assert.equal(load(fakeCaches()).listeners.fetch, undefined);
});
