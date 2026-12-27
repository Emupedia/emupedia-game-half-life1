// The engine's files are asked for under the version of the build, so that a deploy cannot pair an old script with a new engine. The site's CDN keeps a .js file for 10 minutes and a .wasm file not at all:
// asked for by their names, after a deploy a visitor could get the script of the build before with the engine of the new one. web/engine-files.js reads version.json, which the CDN does not keep, when a
// game starts, and every file of the engine is asked for under that version. engine-hook.mjs, for the checks that run the real engine, is tried here too.
//
//   node --test wasm/test/engine-files.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { loadEngine } from '../web/engine-files.js';
import { KEEP_ENGINE } from '../engine-hook.mjs';

// a page that answers for version.json with `answer` and whose engine script, once added, defines the factory
function fakePage(answer, factory = () => {}) {
	const page = { asked: [], scripts: [], scope: {} };
	page.fetchFile = async (url, how) => { page.asked.push([url, how]); return answer(); };
	page.addScript = async (src) => { page.scripts.push(src); page.scope.Xash3D = factory; };
	return page;
}
const version = (engine) => () => ({ ok: true, json: async () => ({ engine }) });

test('the version is asked for past every cache, the engine script is loaded under it, and so is every file the engine asks for', async () => {
	const factory = () => {};
	const page = fakePage(version('a1b2c3'), factory);
	const engine = await loadEngine(page);
	assert.deepEqual(page.asked, [['./version.json', { cache: 'no-store' }]]);
	assert.deepEqual(page.scripts, ['./xash3d/raw.js?v=a1b2c3']);
	assert.equal(engine.factory, factory);
	assert.equal(engine.address('./xash3d/xash.wasm'), './xash3d/xash.wasm?v=a1b2c3');
	assert.equal(engine.address('./hlsdk/dlls/hl_emscripten_wasm32.wasm'), './hlsdk/dlls/hl_emscripten_wasm32.wasm?v=a1b2c3');
});

test('where no version can be read, the files are asked for by their names and the game still starts', async () => {
	for (const answer of [() => ({ ok: false, json: async () => ({}) }), () => { throw new Error('offline'); }, () => ({ ok: true, json: async () => { throw new SyntaxError('not JSON'); } }), version(undefined)]) {
		const page = fakePage(answer);
		const engine = await loadEngine(page);
		assert.deepEqual(page.scripts, ['./xash3d/raw.js']);
		assert.equal(engine.address('./xash3d/xash.wasm'), './xash3d/xash.wasm');
	}
});

test('a script that does not load, or that defines no engine, is an error in words the player can act on', async () => {
	const words = /The game engine did not load\. Reload the page to try again\./;
	await assert.rejects(loadEngine({ fetchFile: async () => ({ ok: false }), addScript: async () => { throw new Error('refused'); }, scope: {} }), words);
	await assert.rejects(loadEngine({ fetchFile: async () => ({ ok: false }), addScript: async () => {}, scope: {} }), words);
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
