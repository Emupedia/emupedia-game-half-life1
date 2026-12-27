// The engine's files are asked for under the version of the build, so that a deploy cannot pair an old script with a new engine. The site's CDN keeps a .js file for 10 minutes and a .wasm file not at all:
// asked for by their names, after a deploy a visitor could get the script of the build before with the engine of the new one. web/engine-files.js reads version.json, which the CDN does not keep, when a
// game starts, and every file of the engine is asked for under that version. engine-hook.mjs, for the checks that run the real engine, is tried here too.
//
//   node --test wasm/test/engine-files.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { engineSizes, planEngine } from '../web/engine-files.js';
import { KEEP_ENGINE } from '../engine-hook.mjs';

// a page that answers for version.json with `answer` and for the engine's files with as many bytes as `sizes` says, and whose engine script, once added, defines the factory
function fakePage(answer, factory = () => {}, sizes = {}) {
	const page = { asked: [], scripts: [], made: [], scope: {} };
	page.fetchFile = async (url, how) => {
		page.asked.push([url, how]);
		if (url === './version.json') return answer();
		const name = url.replace(/^\.\//, '').split('?')[0];
		return new Response(new Uint8Array(sizes[name] ?? 3));
	};
	page.addScript = async (src) => { page.scripts.push(src); page.scope.Xash3D = factory; };
	page.objectURL = (blob) => { page.made.push([blob.type, blob.size]); return `blob:${page.made.length}`; };
	return page;
}
const version = (engine, files) => () => ({ ok: true, json: async () => ({ engine, files }) });
const FILES = ['./xash3d/raw.js', './xash3d/xash.wasm'];

test('the engine\'s files are counted before any is fetched, then each is fetched once under the version and the engine is given what was fetched', async () => {
	const factory = () => {}, sizes = { 'xash3d/raw.js': 5, 'xash3d/xash.wasm': 7 };
	const page = fakePage(version('a1b2c3', sizes), factory, sizes);
	const plan = await planEngine(FILES, page);
	assert.equal(plan.bytes, 12);
	assert.deepEqual(page.asked, [['./version.json', { cache: 'no-store' }]]);

	const had = [];
	const engine = await plan.load((bytes) => had.push(bytes));
	assert.deepEqual(page.asked.slice(1).map(([url]) => url), ['./xash3d/raw.js?v=a1b2c3', './xash3d/xash.wasm?v=a1b2c3']);
	assert.equal(had.at(-1), 12);
	assert.deepEqual([...had].sort((x, y) => x - y), had);
	assert.deepEqual(page.made, [['text/javascript', 5], ['application/wasm', 7]]); // (a .wasm of another type would not be compiled as it streams)
	assert.deepEqual(page.scripts, ['blob:1']);
	assert.equal(engine.factory, factory);
	assert.equal(engine.address('./xash3d/xash.wasm'), 'blob:2');
	assert.equal(engine.address('./hlsdk/dlls/hl_emscripten_wasm32.wasm'), './hlsdk/dlls/hl_emscripten_wasm32.wasm?v=a1b2c3'); // one that was not fetched
});

test('how much of the engine each game needs is read once for all of them, and is nothing where it cannot be', async () => {
	const page = fakePage(version('v', { 'xash3d/raw.js': 5, 'xash3d/xash.wasm': 7 }));
	assert.deepEqual(await engineSizes([FILES, ['./xash3d/xash.wasm']], page), [12, 7]);
	assert.equal(page.asked.length, 1);
	assert.deepEqual(await engineSizes([FILES], fakePage(() => { throw new Error('offline'); })), [0]);
});

test('where no version can be read, the files are asked for by their names, are not counted, and the game still starts', async () => {
	for (const answer of [() => ({ ok: false, json: async () => ({}) }), () => { throw new Error('offline'); }, () => ({ ok: true, json: async () => { throw new SyntaxError('not JSON'); } }), version(undefined)]) {
		const page = fakePage(answer);
		const plan = await planEngine(FILES, page);
		assert.equal(plan.bytes, 0);
		const engine = await plan.load(() => {});
		assert.deepEqual(page.asked.slice(1).map(([url]) => url), ['./xash3d/raw.js', './xash3d/xash.wasm']);
		assert.equal(engine.address('./xash3d/valve/x.wasm'), './xash3d/valve/x.wasm');
	}
});

test('a file that cannot be fetched, a script that does not load or that defines no engine is an error in words the player can act on', async () => {
	const words = /The game engine did not load\. Reload the page to try again\./;
	const start = async (changes) => (await planEngine(FILES, { ...fakePage(version('v', {})), ...changes })).load(() => {});
	await assert.rejects(start({ fetchFile: async (url) => (url === './version.json' ? { ok: false } : new Response('no', { status: 404 })) }), words);
	await assert.rejects(start({ addScript: async () => { throw new Error('refused'); } }), words);
	await assert.rejects(start({ addScript: async () => {} }), words);
});

test('the checks\' hook keeps the module of a game whose engine script is loaded after it, as the page loads it', async () => {
	const window = vm.createContext({});
	vm.runInContext('globalThis.window = globalThis', window);
	vm.runInContext(KEEP_ENGINE, window);
	assert.equal(vm.runInContext('typeof Xash3D', window), 'undefined');
	// raw.js begins "var Xash3D=": the script's own declaration must go through the hook, not around it
	vm.runInContext('var Xash3D = async (options) => { options.onRuntimeInitialized.call({ name: "module" }); };', window);
	vm.runInContext('globalThis.called = []; Xash3D({ onRuntimeInitialized() { called.push(this.name); } })', window);
	assert.deepEqual([...vm.runInContext('called', window)], ['module']);
	assert.equal(vm.runInContext('window.__mod.name', window), 'module');
});

// a page left open across a publish has the scripts of the build before, which would start the engine of the new one
const publishedPage = (page) => fakePage(() => ({ ok: true, json: async () => ({ engine: 'e1', page, files: {} }) }));

test('a publish since the page was loaded is said, by the version of the page now published; not where the two agree or either is not known', async () => {
	const newer = async (page, own) => (await planEngine(FILES, { ...publishedPage(page), own })).newer;
	assert.equal(await newer('bbb', 'aaa'), 'bbb');
	assert.equal(await newer('aaa', 'aaa'), '');
	assert.equal(await newer(undefined, 'aaa'), ''); // a version.json of before this
	assert.equal(await newer('bbb', ''), '');        // a page served as it is written, whose scripts have no version
	assert.equal((await planEngine(FILES, { ...fakePage(() => { throw new Error('offline'); }), own: 'aaa' })).newer, '');
});

test('the version of the page is the one its own script was asked for under, as the import map of the published page asks for it', async () => {
	const { planEngine: asPublished } = await import('../web/engine-files.js?v=aaa');
	assert.equal((await asPublished(FILES, publishedPage('aaa'))).newer, '');
	assert.equal((await asPublished(FILES, publishedPage('bbb'))).newer, 'bbb');
});
