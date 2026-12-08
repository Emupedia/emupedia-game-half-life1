import test from 'node:test';
import assert from 'node:assert/strict';
import { dropOldMenuArt } from '../web/menu-art.js';
import { createLauncher } from '../web/launcher.js';

const bytes = new Uint8Array(4);
const filesOf = (...paths) => new Map(paths.map((path) => [path, bytes]));

// what Retail's data has under gfx/shell: the old art, and files the menu still uses
const OLD_ART = ['valve/gfx/shell/btns_main.bmp', 'valve/gfx/shell/head_newgame.bmp', 'valve/gfx/shell/head_config.bmp', 'valve/gfx/shell/head_saveload.bmp'];
const KEPT = ['valve/gfx/shell/splash.bmp', 'valve/gfx/shell/gamma.bmp', 'valve/gfx/shell/divider.bmp', 'valve/gfx/shell/kb_keys.lst', 'valve/gfx/shell/scrn.bmp', 'valve/gfx/shell/won_logo.bmp'];

test('the strip of old buttons and the old pictures of the headings are dropped, whatever the case of their names', () => {
	const files = filesOf(...OLD_ART, 'valve/gfx/shell/HEAD_Gore.BMP', 'valve/gfx/shell/BTNS_MAIN.BMP', ...KEPT);
	dropOldMenuArt(files);
	assert.deepEqual([...files.keys()], KEPT);
});

test('only those pictures of the menu go: the background, the gamma picture, the key lists and every other file stay', () => {
	const others = ['valve/gfx/conback.lmp', 'valve/gfx/env/2desertbk.bmp', 'valve/maps/c0a0.bsp', 'valve/resource/gameui_english.txt', 'valve/gfx/shell/heading.bmp', 'valve/gfx/shell/btns_main2.bmp', 'valve/gfx/shell/headx_a.bmp'];
	const files = filesOf(...KEPT, ...others);
	dropOldMenuArt(files);
	assert.deepEqual([...files.keys()], [...KEPT, ...others]);
});

test('files of the same names anywhere else are not touched', () => {
	const files = filesOf('valve/gfx/shell/nested/head_x.bmp', 'cstrike/gfx/shell/btns_main.bmp', 'valve/gfx/head_x.bmp', 'btns_main.bmp');
	dropOldMenuArt(files);
	assert.equal(files.size, 4);
});

test('an entry without that art has nothing dropped, and nothing happens to an empty set of files', () => {
	const files = filesOf(...KEPT);
	dropOldMenuArt(files);
	assert.equal(files.size, KEPT.length);
	dropOldMenuArt(new Map());
});

// the launcher gives the engine the files without the old art
test('the launcher starts the engine without the old menu art', async () => {
	let started = null;
	const errors = [];
	const launcher = createLauncher({
		games: [{ id: 'hl1', title: 'Retail', map: 'c0a0', files: [{ url: 'hl1.zip', bytes: 1, zip: true, into: '' }] }],
		load: async () => bytes,
		unzip: async () => [...OLD_ART, ...KEPT, 'valve/gameinfo.txt'].map((path) => ({ path, bytes })),
		start: async ({ files }) => { started = [...files.keys()]; },
		show: { progress() {}, status() {}, busy() {}, error: (message) => errors.push(message) },
	});
	await launcher.start('hl1');
	assert.deepEqual(errors, []);
	assert.ok(started, 'the engine was started');
	for (const path of OLD_ART) assert.equal(started.includes(path), false, path);
	for (const path of KEPT) assert.equal(started.includes(path), true, path);
});
