import test from 'node:test';
import assert from 'node:assert/strict';
import { engineArguments, startEngine } from '../web/engine.js';
import { createLauncher, hasWebGL2 } from '../web/launcher.js';
import { GAMES } from '../web/games.js';

const game = (id) => GAMES.find((g) => g.id === id);

// stands in for the engine's factory: keeps what it was given and records what is done to its file system
function fakeEngine() {
	const calls = [], seen = {};
	const FS = {
		mkdirTree: (dir) => calls.push(['mkdirTree', dir]),
		writeFile: (path) => calls.push(['writeFile', path]),
		chdir: (dir) => calls.push(['chdir', dir]),
		mkdir: (dir) => calls.push(['mkdir', dir])
	};
	const factory = (options) => {
		seen.options = options;
		queueMicrotask(() => options.onRuntimeInitialized.call({ FS }));
		return Promise.resolve();
	};
	return { calls, seen, factory };
}

// records what the page would be told
function screen() {
	const log = [];
	return { log, progress: (a, b) => log.push(['progress', a, b]), status: (t) => log.push(['status', t]), error: (t) => log.push(['error', t]), busy: (b) => log.push(['busy', b]) };
}

test('the engine starts on the map, with no cheats or developer mode', () => {
	assert.deepEqual(engineArguments(game('hc')), ['-windowed', '-ref', 'webgl2', '+map', 't0a0']);
});

test('startEngine writes nested paths under /rodir and starts there', async () => {
	const engine = fakeEngine();
	await startEngine({ game: game('hc'), files: new Map([['valve/models/a.mdl', new Uint8Array(1)]]), canvas: {}, factory: engine.factory, onExit: () => {} });
	assert.deepEqual(engine.calls, [['mkdirTree', '/rodir/valve/models'], ['writeFile', '/rodir/valve/models/a.mdl'], ['chdir', '/rodir'], ['mkdir', '/rwdir']]);
});

test('every library the engine asks for is found in the site', async () => {
	const engine = fakeEngine();
	await startEngine({ game: game('hc'), files: new Map(), canvas: {}, factory: engine.factory, onExit: () => {} });
	const { dynamicLibraries, locateFile } = engine.seen.options;
	assert.deepEqual([...dynamicLibraries, 'xash.wasm'].map(locateFile), [
		'./xash3d/filesystem_stdio.wasm', './xash3d/libref_webgl2.wasm', './xash3d/libmenu.wasm',
		'./hlsdk/dlls/hl_emscripten_wasm32.wasm', './hlsdk/cl_dlls/client_emscripten_wasm32.wasm', './xash3d/xash.wasm'
	]);
});

test('startEngine fails when the engine cannot be started', async () => {
	await assert.rejects(startEngine({ game: game('hc'), files: new Map(), canvas: {}, factory: () => Promise.reject(new Error('no wasm')), onExit: () => {} }), /no wasm/);
});

test('zip contents and plain files land where the game expects them', async () => {
	let started;
	const launcher = createLauncher({
		games: GAMES,
		load: async (url) => new TextEncoder().encode(url),
		unzip: async (bytes) => [{ path: new TextDecoder().decode(bytes).endsWith('hl1maps.zip') ? 'c0a0.bsp' : 'valve/gfx.wad', bytes }],
		start: async (x) => { started = x; },
		show: screen()
	});
	await launcher.start('hl1');
	assert.deepEqual([...started.files.keys()], ['valve/gfx.wad', 'valve/maps/c0a0.bsp']);
	assert.equal(started.game.id, 'hl1');
});

test('data is asked for from the data base, and a plain file keeps its target path', async () => {
	const asked = [];
	let started;
	const launcher = createLauncher({
		games: GAMES,
		load: async (url, bytes) => { asked.push([url, bytes]); return new Uint8Array(1); },
		unzip: async () => [],
		start: async (x) => { started = x; },
		show: screen()
	});
	await launcher.start('hc');
	assert.deepEqual(asked, [['/emupedia-data-halflife1/hc.zip', 23391374], ['/emupedia-data-halflife1/hc-gfx.wad', 86608]]);
	assert.deepEqual([...started.files.keys()], ['valve/gfx.wad']);
});

test('a second start while one is loading does nothing', async () => {
	let loads = 0, release;
	const held = new Promise((resolve) => { release = resolve; });
	const launcher = createLauncher({ games: GAMES, load: async () => { loads++; await held; return new Uint8Array(1); }, unzip: async () => [], start: async () => {}, show: screen() });
	const first = launcher.start('uplink');
	await launcher.start('dayone');
	release();
	await first;
	assert.equal(loads, 1);
});

test('a disabled entry cannot be started', async () => {
	let loads = 0;
	const launcher = createLauncher({ games: GAMES, load: async () => { loads++; return new Uint8Array(1); }, unzip: async () => [], start: async () => {}, show: screen() });
	await launcher.start('hldm');
	assert.equal(loads, 0);
});

test('a failed load shows the message and can be tried again', async () => {
	let attempt = 0, started = 0;
	const show = screen();
	const launcher = createLauncher({
		games: GAMES,
		load: async () => { if (++attempt === 1) throw new Error('Download failed: uplink.zip (HTTP 404)'); return new Uint8Array(1); },
		unzip: async () => [],
		start: async () => { started++; },
		show
	});
	await launcher.start('uplink');
	assert.deepEqual(show.log.filter(([what]) => what === 'error'), [['error', 'Download failed: uplink.zip (HTTP 404)']]);
	assert.deepEqual(show.log.filter(([what]) => what === 'busy').at(-1), ['busy', false]);
	await launcher.start('uplink');
	assert.equal(started, 1);
});

test('hasWebGL2 is false when no context is given', () => {
	assert.equal(hasWebGL2({ createElement: () => ({ getContext: () => null }) }), false);
	assert.equal(hasWebGL2({ createElement: () => ({ getContext: () => ({}) }) }), true);
});
