import test from 'node:test';
import assert from 'node:assert/strict';
import { engineArguments, engineFiles, startEngine } from '../web/engine.js';
import { canUnpack, createLauncher, hasWebGL2, whyNot } from '../web/launcher.js';
import { ENGINE_EXTRAS, GAMES, totalBytes } from '../web/games.js';
import { TITLE_PICTURES } from '../web/animated-title.js';

const game = (id) => GAMES.find((g) => g.id === id);
const ADDED = ['valve/config.cfg', 'valve/resource/gameui_english.txt']; // what the page puts in beside the game data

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
	return { calls, seen, factory, FS };
}

// records what the page would be told
function screen() {
	const log = [];
	return { log, progress: (a, b) => log.push(['progress', a, b]), status: (t) => log.push(['status', t]), error: (t) => log.push(['error', t]), busy: (b) => log.push(['busy', b]), waiting: () => log.push(['waiting']) };
}

// -console lets the engine open its console on the ` key (and puts Console in the game's main menu); it is not developer mode.  sv_cheats is set before the map is loaded, which is when the game takes it
test('the engine starts on the map with its console allowed and cheats on, with no developer mode', () => {
	assert.deepEqual(engineArguments(game('hc')), ['-windowed', '-console', '-ref', 'webgl2', '+sv_cheats', '1', '+map', 't0a0']);
});

test('a mod starts with its folder named and its own two game libraries, and lists the games it has saved in its folder', async () => {
	assert.deepEqual(engineArguments(game('opfor')), ['-windowed', '-console', '-ref', 'webgl2', '-game', 'gearbox', '+sv_cheats', '1', '+map', 'of0a0']);
	const engine = fakeEngine();
	engine.FS.readdir = (dir) => (dir === '/rodir/gearbox/save' ? ['.', '..', 'a.sav'] : []);
	engine.FS.stat = () => ({ size: 5 });
	const running = await startEngine({ game: game('opfor'), files: new Map(), canvas: {}, factory: engine.factory, onStop: () => {}, target: new EventTarget() });
	const { dynamicLibraries, locateFile } = engine.seen.options;
	assert.deepEqual(dynamicLibraries.map(locateFile), [
		'./xash3d/filesystem_stdio.wasm', './xash3d/libref_webgl2.wasm', './xash3d/libref_soft.wasm', './xash3d/libmenu.wasm',
		'./hlsdk/gearbox/dlls/opfor_emscripten_wasm32.wasm', './hlsdk/gearbox/cl_dlls/client_emscripten_wasm32.wasm'
	]);
	assert.deepEqual(running.savedGames(), [{ name: 'a', size: 5 }]);
});

test('Blue Shift starts with its folder and its own two libraries, the server\'s by the name its liblist.gam gives it for Linux', async () => {
	assert.deepEqual(engineArguments(game('bshift')), ['-windowed', '-console', '-ref', 'webgl2', '-game', 'bshift', '+sv_cheats', '1', '+map', 'ba_tram1']);
	const engine = fakeEngine();
	await startEngine({ game: game('bshift'), files: new Map(), canvas: {}, factory: engine.factory, onStop: () => {}, target: new EventTarget() });
	const { dynamicLibraries, locateFile } = engine.seen.options;
	assert.deepEqual(dynamicLibraries.filter((name) => /dlls\//.test(name) && !/menu/.test(name)), ['dlls/bshift_emscripten_wasm32.wasm', 'cl_dlls/client_emscripten_wasm32.wasm']);
	assert.deepEqual(dynamicLibraries.map(locateFile).filter((url) => url.includes('hlsdk')), ['./hlsdk/bshift/dlls/bshift_emscripten_wasm32.wasm', './hlsdk/bshift/cl_dlls/client_emscripten_wasm32.wasm']);
});

test('Deathmatch starts a server of eight on its map, with the server library that has bots and Half-Life\'s own client', async () => {
	assert.deepEqual(engineArguments(game('hldm')), ['-windowed', '-console', '-ref', 'webgl2', '+sv_cheats', '1', '+maxplayers', '8', '+deathmatch', '1', '+map', 'crossfire']);
	const engine = fakeEngine();
	await startEngine({ game: game('hldm'), files: new Map(), canvas: {}, factory: engine.factory, onStop: () => {}, target: new EventTarget() });
	const { dynamicLibraries, locateFile } = engine.seen.options;
	assert.deepEqual(dynamicLibraries.map(locateFile).filter((url) => url.includes('hlsdk')), ['./hlsdk/bots/dlls/bot_emscripten_wasm32.wasm', './hlsdk/cl_dlls/client_emscripten_wasm32.wasm']);
	assert.ok(engineFiles(game('hldm')).includes('./hlsdk/bots/dlls/bot_emscripten_wasm32.wasm'));
	assert.ok(!engineFiles(game('hl1')).some((url) => url.includes('bots')));
});

test('the files an entry writes are among the game\'s when it starts, after the data\'s', async () => {
	let started;
	await createLauncher({ games: GAMES, load: async () => new Uint8Array(1), unzip: async () => [], start: async (x) => { started = x; }, show: screen() }).start('hldm');
	assert.equal(new TextDecoder().decode(started.files.get('valve/bot.cfg')), 'pause 5\naddbot\naddbot\naddbot\n');
});

test('the player\'s renderer is the one the engine is started with, and both renderers\' libraries are fetched, so that a change in a running game downloads nothing', () => {
	assert.deepEqual(engineArguments(game('hc'), { renderer: 'soft' }), ['-windowed', '-console', '-ref', 'soft', '+sv_cheats', '1', '+map', 't0a0']);
	for (const library of ['./xash3d/libref_webgl2.wasm', './xash3d/libref_soft.wasm']) assert.ok(engineFiles(game('hc')).includes(library), library);
});

test('a game that is taken up again after a restart is loaded from its save instead of starting on the entry\'s map', () => {
	assert.deepEqual(engineArguments(game('opfor'), { renderer: 'soft', load: '_restart' }), ['-windowed', '-console', '-ref', 'soft', '-game', 'gearbox', '+sv_cheats', '1', '+load', '_restart']);
});

test('the engine starts with the chosen renderer, and tells the page when it has changed it in a running game', async () => {
	const engine = fakeEngine(), changed = [];
	await startEngine({ game: game('hc'), files: new Map(), canvas: {}, factory: engine.factory, renderer: 'soft', onRendererChanged: (name, ok) => changed.push([name, ok]), onStop: () => {}, target: new EventTarget() });
	const { dynamicLibraries, locateFile, callbacks, arguments: args } = engine.seen.options;
	assert.deepEqual(dynamicLibraries.map(locateFile).filter((url) => url.includes('libref')), ['./xash3d/libref_webgl2.wasm', './xash3d/libref_soft.wasm']);
	assert.equal(args[args.indexOf('-ref') + 1], 'soft');
	callbacks.rendererChanged('webgl2', true);
	callbacks.rendererChanged('soft', false);
	assert.deepEqual(changed, [['webgl2', true], ['soft', false]]);
	assert.equal(callbacks.rendererChosen, undefined);
});

// a change of renderer makes every texture again from the page's record, which the engine's callbacks feed
test('the engine is given a record of the textures that its renderer makes, and asks it which numbers are kept', async () => {
	const engine = fakeEngine();
	await startEngine({ game: game('hc'), files: new Map(), canvas: {}, factory: engine.factory, onStop: () => {}, target: new EventTarget() });
	const { callbacks } = engine.seen.options;
	callbacks.textureMade({ num: 7, name: 'a', pixels: null, palette: null });
	assert.deepEqual([callbacks.textureReserved(7), callbacks.textureReserved(8), callbacks.textureCount(), callbacks.textureAt(0).name], [true, false, 1, 'a']);
	callbacks.textureFreed(7);
	assert.deepEqual([callbacks.textureReserved(7), callbacks.textureCount()], [false, 0]);
});

test('a restart\'s save is put among the game\'s saves, and the engine is told to load it', async () => {
	let started;
	await createLauncher({ games: GAMES, load: async () => new Uint8Array(1), unzip: async () => [], start: async (x) => { started = x; }, show: screen() }).start('opfor', { save: new Uint8Array([4, 2]) });
	assert.deepEqual([...started.files.get('gearbox/save/_restart.sav')], [4, 2]);
	assert.equal(started.load, '_restart');
	await createLauncher({ games: GAMES, load: async () => new Uint8Array(1), unzip: async () => [], start: async (x) => { started = x; }, show: screen() }).start('hc', { save: null });
	assert.equal(started.load, undefined);
	assert.ok(![...started.files.keys()].some((path) => path.includes('save/')));
});

test('where the page is older than what is published, it is loaded anew before anything is downloaded; where it cannot be, the game starts as it is', async () => {
	const run = async (newer, renews) => {
		const asked = [], loads = [];
		let started;
		const engine = async () => ({ bytes: 1, newer, load: async () => 'the engine' });
		await createLauncher({ games: GAMES, engine, load: async (url) => { loads.push(url); return new Uint8Array(1); }, unzip: async () => [], start: async (x) => { started = x; }, show: screen(), renew: (what) => { asked.push(what); return renews; } }).start('hc', { save: null });
		return { asked, loads, started };
	};
	const renewed = await run('bbb', true);
	assert.deepEqual(renewed.asked, [{ entry: 'hc', save: null, version: 'bbb' }]);
	assert.deepEqual(renewed.loads, []);
	assert.equal(renewed.started, undefined);
	assert.ok((await run('bbb', false)).started);
	const same = await run('', true);
	assert.deepEqual(same.asked, []);
	assert.ok(same.started);
});

test('the engine\'s files of a game are its script, its engine and every library that game asks for', () => {
	assert.deepEqual(engineFiles(game('hc')), ['./xash3d/raw.js', './xash3d/xash.wasm', './xash3d/filesystem_stdio.wasm', './xash3d/libref_webgl2.wasm', './xash3d/libref_soft.wasm', './xash3d/libmenu.wasm',
		'./hlsdk/dlls/hl_emscripten_wasm32.wasm', './hlsdk/cl_dlls/client_emscripten_wasm32.wasm']);
	assert.ok(engineFiles(game('opfor')).includes('./hlsdk/gearbox/dlls/opfor_emscripten_wasm32.wasm'));
});

test('the bar counts everything the game needs, the engine too, and the line under it says how much is there and how fast it comes', async () => {
	let t = 0, started;
	const show = screen();
	const engine = async () => ({ bytes: 6e6, load: async (onProgress) => { t += 1500; onProgress(3e6); t += 1500; onProgress(6e6); return 'the engine'; } });
	const load = async (url, file, onProgress) => { t += 1000; onProgress(file.bytes); return new Uint8Array(1); };
	await createLauncher({ games: GAMES, engine, now: () => t, load, unzip: async () => [], start: async (x) => { started = x; }, show }).start('hc');
	const total = 6e6 + ENGINE_EXTRAS.bytes + totalBytes(game('hc'));
	const bar = show.log.filter(([kind]) => kind === 'progress');
	assert.ok(bar.every(([, , of]) => of === total));
	assert.deepEqual(bar.map(([, had]) => had), bar.map(([, had]) => had).sort((x, y) => x - y));
	assert.equal(bar.at(-1)[1], total);
	const said = show.log.filter(([kind]) => kind === 'status').map(([, text]) => text);
	const whole = `of ${(total / 1e6).toFixed(1)} MB`;
	assert.ok(said.some((text) => text.startsWith(`Downloading… 6.0 ${whole} · 2.0 MB/s · `) && text.endsWith(' s left')), said.join('\n'));
	assert.ok(said.some((text) => text === `Unpacking… ${(total / 1e6).toFixed(1)} ${whole}`), said.join('\n'));
	assert.equal(said.at(-1), 'Starting…');
	assert.equal(started.engine, 'the engine');
});

test('startEngine writes nested paths under /rodir and starts there', async () => {
	const engine = fakeEngine();
	await startEngine({ game: game('hc'), files: new Map([['valve/models/a.mdl', new Uint8Array(1)]]), canvas: {}, factory: engine.factory, onStop: () => {}, target: new EventTarget() });
	assert.deepEqual(engine.calls, [['mkdirTree', '/rodir/valve/models'], ['writeFile', '/rodir/valve/models/a.mdl'], ['chdir', '/rodir'], ['mkdir', '/rwdir']]);
});

test('every library the engine asks for is found in the site', async () => {
	const engine = fakeEngine();
	await startEngine({ game: game('hc'), files: new Map(), canvas: {}, factory: engine.factory, onStop: () => {}, target: new EventTarget() });
	const { dynamicLibraries, locateFile } = engine.seen.options;
	assert.deepEqual([...dynamicLibraries, 'xash.wasm'].map(locateFile), [
		'./xash3d/filesystem_stdio.wasm', './xash3d/libref_webgl2.wasm', './xash3d/libref_soft.wasm', './xash3d/libmenu.wasm',
		'./hlsdk/dlls/hl_emscripten_wasm32.wasm', './hlsdk/cl_dlls/client_emscripten_wasm32.wasm', './xash3d/xash.wasm'
	]);
});

test('every file the engine asks for is asked for at the address the page gives it', async () => {
	const engine = fakeEngine();
	await startEngine({ game: game('hc'), files: new Map(), canvas: {}, factory: engine.factory, address: (url) => `${url}?v=abc`, onStop: () => {}, target: new EventTarget() });
	const { dynamicLibraries, locateFile } = engine.seen.options;
	for (const name of [...dynamicLibraries, 'xash.wasm']) assert.match(locateFile(name), /^\.\/(xash3d|hlsdk)\/.+\.wasm\?v=abc$/, name);
});

test('startEngine fails when the engine cannot be started', async () => {
	await assert.rejects(startEngine({ game: game('hc'), files: new Map(), canvas: {}, factory: () => Promise.reject(new Error('no wasm')), onStop: () => {}, target: new EventTarget() }), /no wasm/);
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
	assert.deepEqual([...started.files.keys()], ['valve/extras.pk3', 'valve/gfx.wad', 'valve/maps/c0a0.bsp', ...ADDED]);
	assert.equal(started.game.id, 'hl1');
});

// Retail's valve.rc never runs its default.cfg, so a new game had the engine's own keys and no WASD; the page gives it those of its kb_def.lst, which the Use Defaults of the Controls screen binds
test('a game that has a kb_def.lst starts with its keys, and the quick save keys in the words of the menu', async () => {
	const list = new TextEncoder().encode('"w"\t"+forward"\r\n"F6"\t"savequick"\r\n');
	const unzip = async (bytes) => (new TextDecoder().decode(bytes).endsWith('hl1.zip') ? [{ path: 'valve/gfx/shell/kb_def.lst', bytes: list }] : []);
	let started;
	await createLauncher({ games: GAMES, load: async (url) => new TextEncoder().encode(url), unzip, start: async (x) => { started = x; }, show: screen() }).start('hl1');
	const config = new TextDecoder().decode(started.files.get('valve/config.cfg'));
	assert.match(config, /\nunbindall\nbind "w" "\+forward"\n/);
	assert.equal(config.split('bind "F6"').length - 1, 1);
	assert.match(config, /bind "F6" "save quick"\nbind "F7" "load quick"\n$/);
});

test('the quick save keys are put back before the game starts', async () => {
	const encode = (text) => new TextEncoder().encode(text);
	let started;
	const launcher = createLauncher({
		games: GAMES,
		load: async () => new Uint8Array(1),
		unzip: async () => [{ path: 'valve/config.cfg', bytes: encode('unbindall\n') }],
		start: async (x) => { started = x; },
		show: screen()
	});
	await launcher.start('uplink');
	assert.equal(new TextDecoder().decode(started.files.get('valve/config.cfg')), 'unbindall\n\nbind "F6" "save quick"\nbind "F7" "load quick"\n');
});

test('a training map the data does not have is dropped before the game starts', async () => {
	let started;
	const unzip = async () => [{ path: 'valve/gameinfo.txt', bytes: new TextEncoder().encode('startmap "c0a0"\ntrainmap "t0a0"\n') }];
	await createLauncher({ games: GAMES, load: async () => new Uint8Array(1), unzip, start: async (x) => { started = x; }, show: screen() }).start('dayone');
	assert.equal(new TextDecoder().decode(started.files.get('valve/gameinfo.txt')), 'startmap "c0a0"\n');
});

// the pictures come in a zip of their own (animated-title.zip) and the gameinfo in the game's: the animated title is turned on when both are there
test('the animated title is turned on once its pictures and the game\'s gameinfo have been unpacked', async () => {
	const pictures = TITLE_PICTURES.map((path) => ({ path, bytes: new Uint8Array(1) }));
	const info = [{ path: 'valve/gameinfo.txt', bytes: new TextEncoder().encode('startmap "c0a0"\r\n') }];
	const unzip = async (bytes) => { const url = new TextDecoder().decode(bytes); return url.endsWith('animated-title.zip') ? pictures : url.endsWith('hd-background.zip') ? [] : info; };
	let started;
	await createLauncher({ games: GAMES, load: async (url) => new TextEncoder().encode(url), unzip, start: async (x) => { started = x; }, show: screen() }).start('dayone');
	assert.equal(new TextDecoder().decode(started.files.get('valve/gameinfo.txt')), 'startmap "c0a0"\r\nanimated_title\t1\r\n');
	assert.ok(TITLE_PICTURES.every((path) => started.files.has(path)));
});

// the layout and its tiles come in hd-background.zip: the HD background is turned on when all of them are there, and the animated title's key is not added without its pictures
test('the HD background is turned on once its layout, its tiles and the game\'s gameinfo have been unpacked', async () => {
	const layout = 'resolution 3840 1600\r\nresource/background/21_9_1_a_loading.tga fit 0 0\r\n';
	const pictures = [{ path: 'valve/resource/HD_BackgroundLayout.txt', bytes: new TextEncoder().encode(layout) }, { path: 'valve/resource/background/21_9_1_a_loading.tga', bytes: new Uint8Array(1) }];
	const info = [{ path: 'valve/gameinfo.txt', bytes: new TextEncoder().encode('startmap "c0a0"\r\n') }];
	const unzip = async (bytes) => { const url = new TextDecoder().decode(bytes); return url.endsWith('hd-background.zip') ? pictures : url.endsWith('animated-title.zip') ? [] : info; };
	let started;
	await createLauncher({ games: GAMES, load: async (url) => new TextEncoder().encode(url), unzip, start: async (x) => { started = x; }, show: screen() }).start('dayone');
	assert.equal(new TextDecoder().decode(started.files.get('valve/gameinfo.txt')), 'startmap "c0a0"\r\nhd_background\t1\r\n');
});

test('data is asked for from the data base, and a plain file keeps its target path', async () => {
	const asked = [];
	let started;
	const launcher = createLauncher({
		games: GAMES,
		load: async (url, file) => { asked.push([url, file.bytes]); return new Uint8Array(1); },
		unzip: async () => [],
		start: async (x) => { started = x; },
		show: screen()
	});
	await launcher.start('hc');
	assert.deepEqual(asked, [['./xash3d/valve/extras.pk3', 1616867], ['/emupedia-data-halflife1/animated-title.zip', 246279], ['/emupedia-data-halflife1/hd-background.zip', 3835465], ['/emupedia-data-halflife1/hc.zip', 29410593]]);
	assert.deepEqual([...started.files.keys()], ['valve/extras.pk3', ...ADDED]);
});

test('a second start while one is loading does nothing', async () => {
	const asked = [];
	let release;
	const held = new Promise((resolve) => { release = resolve; });
	const launcher = createLauncher({ games: GAMES, load: async (url) => { asked.push(url.split('/').pop()); await held; return new Uint8Array(1); }, unzip: async () => [], start: async () => {}, show: screen() });
	const first = launcher.start('uplink');
	await launcher.start('dayone');
	release();
	await first;
	assert.deepEqual(asked, ['extras.pk3', 'animated-title.zip', 'hd-background.zip', 'uplink.zip', 'uplink-extras.zip']);
});

test('a disabled entry cannot be started', async () => {
	let loads = 0;
	const launcher = createLauncher({ games: [{ ...game('hldm'), disabled: 'not yet' }], load: async () => { loads++; return new Uint8Array(1); }, unzip: async () => [], start: async () => {}, show: screen() });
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

// an engine that is up, plus a stand-in window whose events the test raises
async function running() {
	const engine = fakeEngine(), target = new EventTarget();
	let stops = 0;
	await startEngine({ game: game('hc'), files: new Map(), canvas: {}, factory: engine.factory, target, onStop: () => { stops++; } });
	const raise = (type, props) => target.dispatchEvent(Object.assign(new Event(type), props));
	return { engine, raise, stops: () => stops };
}

// Quit and fatal errors end the engine with an exit (recipe/patches/engine-web-exit.patch), which the runtime reports
test('the page is told, once, when the game quits or dies', async () => {
	const run = await running();
	run.engine.seen.options.onExit(0);
	run.engine.seen.options.onExit(1);
	assert.equal(run.stops(), 1);
});

test('other errors do not count as the game stopping', async () => {
	const run = await running();
	run.raise('unhandledrejection', { reason: new Error('WrongDocumentError') });
	run.raise('error', { error: null });
	assert.equal(run.stops(), 0);
});

test('an abort after the game is up also counts', async () => {
	const run = await running();
	run.engine.seen.options.onAbort('out of memory');
	assert.equal(run.stops(), 1);
});

// stands in for the saves: records what the engine side asks of them; the test answers restore and flush
function fakeSaves() {
	const log = [], held = {};
	const wait = (name) => new Promise((resolve) => { held[name] = resolve; });
	return {
		log, held,
		restore: (FS) => { log.push(['restore', FS]); return wait('restore'); },
		changed: () => log.push(['changed']),
		flush: () => { log.push(['flush']); return wait('flush'); }
	};
}
const tick = () => new Promise((resolve) => setImmediate(resolve));

async function runningWith(saves) {
	const engine = fakeEngine(), target = new EventTarget();
	let stops = 0;
	await startEngine({ game: game('hc'), files: new Map(), canvas: {}, factory: engine.factory, target, saves, onStop: () => { stops++; } });
	return { engine, target, stops: () => stops };
}

test('the engine does not start its game until the saves are back', async () => {
	const saves = fakeSaves(), asked = [];
	const { engine } = await runningWith(saves);
	const Module = { FS: 'the engine file system', addRunDependency: (id) => asked.push(['add', id]), removeRunDependency: (id) => asked.push(['remove', id]) };
	engine.seen.options.preRun[0](Module);
	await tick();
	assert.deepEqual(saves.log, [['restore', 'the engine file system']]);
	assert.deepEqual(asked, [['add', 'saves']]);
	saves.held.restore();
	await tick();
	assert.deepEqual(asked, [['add', 'saves'], ['remove', 'saves']]);
});

test('the saves are told when the engine changes a file', async () => {
	const saves = fakeSaves();
	const { engine } = await runningWith(saves);
	engine.seen.options.callbacks.fsSyncRequired({ op: 'write', path: 'valve/save/quick.sav' });
	assert.deepEqual(saves.log, [['changed']]);
});

test('the page is told the game stopped only after the saves are stored', async () => {
	const saves = fakeSaves();
	const { engine, stops } = await runningWith(saves);
	engine.seen.options.onExit(0);
	await tick();
	assert.deepEqual(saves.log, [['flush']]);
	assert.equal(stops(), 0);
	saves.held.flush();
	await tick();
	assert.equal(stops(), 1);
});

// a running game with stand-ins for its settings and for the engine's command function
async function runningWithSettings() {
	const engine = fakeEngine(), target = new EventTarget(), log = engine.calls;
	const module = { FS: null, ccall: (name, type, argTypes, args) => log.push(['ccall', name, ...args]) };
	const factory = (options) => {
		engine.seen.options = options;
		queueMicrotask(() => {
			module.FS = { mkdirTree: () => {}, writeFile: (path) => log.push(['writeFile', path]), chdir: () => {}, mkdir: () => {} };
			options.onRuntimeInitialized.call(module);
		});
		return Promise.resolve();
	};
	const settings = {
		apply: (files) => { log.push(['apply']); files.set('valve/config.cfg', new Uint8Array(1)); },
		keep: (FS) => log.push(['keep', FS === module.FS]),
		changed: (FS) => log.push(['changed', FS === module.FS])
	};
	const running = await startEngine({ game: game('hc'), files: new Map(), canvas: {}, factory, target, settings, onStop: () => log.push(['stopped']) });
	const raise = (type, props) => target.dispatchEvent(Object.assign(new Event(type), props));
	return { engine, log, raise, running };
}
const WRITE = ['ccall', 'Cmd_ExecuteString', 'host_writeconfig'];

test('kept settings go in over the data\'s files before those are written', async () => {
	const { log } = await runningWithSettings();
	assert.deepEqual(log, [['apply'], ['writeFile', '/rodir/valve/config.cfg']]);
});

test('the settings are told when the engine changes a file', async () => {
	const { engine, log } = await runningWithSettings();
	log.length = 0;
	engine.seen.options.callbacks.fsSyncRequired({ op: 'write', path: 'valve/config.cfg.new' });
	assert.deepEqual(log, [['changed', true]]);
});

test('when the page is hidden or left, the engine writes its settings and they are kept', async () => {
	const { log, raise } = await runningWithSettings();
	log.length = 0;
	raise('visibilitychange');
	raise('pagehide');
	assert.deepEqual(log, [WRITE, ['keep', true], WRITE, ['keep', true]]);
});

test('a game that has stopped has its settings kept once, and is not asked again', async () => {
	const { engine, log, raise } = await runningWithSettings();
	log.length = 0;
	engine.seen.options.onExit(0);
	raise('pagehide');
	assert.deepEqual(log, [['keep', true], ['stopped']]);
});

test('a damaged zip is dropped from the cache and named', async () => {
	const forgotten = [], show = screen();
	// (the title's zip comes first and is fine: it is the game's own that is damaged)
	const unzip = async (bytes) => { if (new TextDecoder().decode(bytes).endsWith('uplink.zip')) throw new Error('the ZIP file is damaged'); return []; };
	const launcher = createLauncher({ games: GAMES, load: async (url) => new TextEncoder().encode(url), unzip, start: async () => {}, forget: async (url) => { forgotten.push(url); }, show });
	await launcher.start('uplink');
	assert.deepEqual(forgotten, ['/emupedia-data-halflife1/uplink.zip']);
	assert.deepEqual(show.log.filter(([what]) => what === 'error'), [['error', 'uplink.zip: the ZIP file is damaged']]);
});

test('canUnpack is false without a raw deflate stream', () => {
	assert.equal(canUnpack({}), false);
	assert.equal(canUnpack({ DecompressionStream: class { constructor() { throw new TypeError('unsupported format'); } } }), false);
	assert.equal(canUnpack(globalThis), true);
});

test('the page says why the game cannot run here, before any download', () => {
	const gl = (context) => ({ createElement: () => ({ getContext: () => context }) });
	const fine = { document: gl({}), DecompressionStream: globalThis.DecompressionStream };   // (the engine's script comes later, when a game starts: engine-files.js)
	assert.equal(whyNot(fine), null);
	assert.match(whyNot({ ...fine, document: gl(null) }), /WebGL2/);
	assert.match(whyNot({ ...fine, DecompressionStream: undefined }), /unpack/);
});

// without the engine's own fonts and menu pictures the in-game menu draws nothing
test('every game gets extras.pk3 from the site, counted in the progress', async () => {
	for (const { id } of GAMES.filter((g) => !g.disabled)) {
		let started;
		const show = screen();
		const load = async (url, file, onProgress) => { onProgress(file.bytes); return new TextEncoder().encode(url); };
		await createLauncher({ games: GAMES, load, unzip: async () => [], start: async (x) => { started = x; }, show }).start(id);
		assert.equal(new TextDecoder().decode(started.files.get('valve/extras.pk3')), './xash3d/valve/extras.pk3', id);
		const [, loaded, total] = show.log.filter(([what]) => what === 'progress').at(-1);
		assert.equal(loaded, total, id);
	}
});

// what the page can do to a running engine: type a console command into it
test('startEngine answers with a way to type a command into the engine', async () => {
	const sent = [];
	const factory = (options) => {
		const module = { FS: { mkdirTree() {}, writeFile() {}, chdir() {}, mkdir() {} }, ccall: (...args) => sent.push(args) };
		queueMicrotask(() => options.onRuntimeInitialized.call(module));
		return Promise.resolve();
	};
	const running = await startEngine({ game: game('hc'), files: new Map(), canvas: {}, factory, onStop: () => {}, target: new EventTarget() });
	running.command('volume 0.5');
	running.command('MP3Volume 1');
	assert.deepEqual(sent, [['Cmd_ExecuteString', null, ['string'], ['volume 0.5']], ['Cmd_ExecuteString', null, ['string'], ['MP3Volume 1']]]);
});

test('startEngine answers with the binding of a key, asked by its engine name', async () => {
	const asked = [];
	const factory = (options) => {
		const module = { FS: { mkdirTree() {}, writeFile() {}, chdir() {}, mkdir() {} }, ccall: (...args) => { asked.push(args); return args[3][0] === 'w' ? '+forward' : ''; } };
		queueMicrotask(() => options.onRuntimeInitialized.call(module));
		return Promise.resolve();
	};
	const running = await startEngine({ game: game('hc'), files: new Map(), canvas: {}, factory, onStop: () => {}, target: new EventTarget() });
	assert.equal(running.binding('w'), '+forward');
	assert.equal(running.binding('x'), '');
	assert.deepEqual(asked, [['Wasm_KeyBinding', 'string', ['string'], ['w']], ['Wasm_KeyBinding', 'string', ['string'], ['x']]]);
});

test('startEngine answers with the text of a cvar (the axis binding of the gamepad), and null where the engine has none, answers nothing, or has not the function', async () => {
	const asked = [];
	const texts = { joy_axis_binding: 'sfpyrl', joy_none: '' };
	const factory = (options) => {
		const module = { FS: { mkdirTree() {}, writeFile() {}, chdir() {}, mkdir() {} }, ccall: (...args) => { asked.push(args); if (args[3][0] === 'joy_broken') throw new Error('not a function'); return texts[args[3][0]]; } };
		queueMicrotask(() => options.onRuntimeInitialized.call(module));
		return Promise.resolve();
	};
	const running = await startEngine({ game: game('hc'), files: new Map(), canvas: {}, factory, onStop: () => {}, target: new EventTarget() });
	assert.equal(running.cvarText('joy_axis_binding'), 'sfpyrl');
	assert.equal(running.cvarText('joy_none'), null);
	assert.equal(running.cvarText('joy_missing'), null);
	assert.equal(running.cvarText('joy_broken'), null);
	assert.deepEqual(asked[0], ['Wasm_CvarString', 'string', ['string'], ['joy_axis_binding']]);
});

test('saveSettings has the engine write its config and keeps the copy at once, not only when the page is left', async () => {
	const { log, running } = await runningWithSettings();
	log.length = 0;
	running.saveSettings();
	assert.deepEqual(log, [WRITE, ['keep', true]]);
});

// what the page can read of a running engine: the games it has saved (valve/save/NAME.sav, with NAME.bmp beside each), for the Saved Data of the game bar
test('startEngine answers with the saved games of the engine: the names of the .sav files and their sizes, without the pictures', async () => {
	const files = { 'quick.sav': 1500, 'quick.bmp': 90000, 'autosave.sav': 1200, 'HL1-0001.SAV': 800, 'notes.txt': 4 };
	const factory = (options) => {
		const module = {
			FS: { mkdirTree() {}, writeFile() {}, chdir() {}, mkdir() {}, readdir: (dir) => { assert.equal(dir, '/rodir/valve/save'); return ['.', '..', ...Object.keys(files)]; }, stat: (path) => ({ size: files[path.split('/').pop()] }) },
			ccall() {}
		};
		queueMicrotask(() => options.onRuntimeInitialized.call(module));
		return Promise.resolve();
	};
	const running = await startEngine({ game: game('hc'), files: new Map(), canvas: {}, factory, onStop: () => {}, target: new EventTarget() });
	assert.deepEqual(running.savedGames(), [{ name: 'autosave', size: 1200 }, { name: 'HL1-0001', size: 800 }, { name: 'quick', size: 1500 }]);
});

test('an engine with no folder of saved games yet has none', async () => {
	const factory = (options) => {
		const module = { FS: { mkdirTree() {}, writeFile() {}, chdir() {}, mkdir() {}, readdir() { throw new Error('ENOENT'); } }, ccall() {} };
		queueMicrotask(() => options.onRuntimeInitialized.call(module));
		return Promise.resolve();
	};
	const running = await startEngine({ game: game('hc'), files: new Map(), canvas: {}, factory, onStop: () => {}, target: new EventTarget() });
	assert.deepEqual(running.savedGames(), []);
});

// unpacking a big file, and starting the game, take a while and have no length to show: the bar then sweeps without a value. Not for the small files of the menu's pictures, where it would only flicker
test('the bar sweeps while a big file is unpacked and while the game starts', async () => {
	const said = async (id) => {
		const show = screen();
		const load = async (url) => { show.log.push(['load', url.split('/').pop()]); return new Uint8Array(1); };
		await createLauncher({ games: GAMES, load, unzip: async () => [], start: async () => { show.log.push(['start']); }, show }).start(id);
		return show.log.filter(([what, text]) => ['load', 'status', 'waiting', 'start'].includes(what) && text !== 'Downloading…').map(([what, text]) => text?.replace(/ .*/, '') ?? what); // (without the sizes after it)
	};
	const art = ['extras.pk3', 'animated-title.zip', 'Unpacking…', 'hd-background.zip', 'Unpacking…'];
	assert.deepEqual(await said('hc'), [...art, 'hc.zip', 'Unpacking…', 'waiting', 'Starting…', 'waiting', 'start']);
	assert.deepEqual(await said('hl1'), [...art, 'hl1.zip', 'Unpacking…', 'waiting', 'hl1maps.zip', 'Unpacking…', 'waiting', 'hl1-extras.zip', 'Unpacking…', 'Starting…', 'waiting', 'start']);
	// (their small archives of what they lacked unpack with no wait of their own)
	for (const id of ['uplink', 'dayone']) assert.deepEqual((await said(id)).slice(-7), ['Unpacking…', 'waiting', `${id}-extras.zip`, 'Unpacking…', 'Starting…', 'waiting', 'start'], id);
});
