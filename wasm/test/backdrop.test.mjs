import test from 'node:test';
import assert from 'node:assert/strict';
import { paintBackground, releaseBackdrop, showBackdrop } from '../web/backdrop.js';
import { buildTga } from './tga-fixture.mjs';

const enc = (text) => new TextEncoder().encode(text);
const LAYOUT = 'resolution 4 2\r\nresource/background/a.tga fit 0 0\r\nresource/background/b.tga fit 2 0\r\n';
const tile = () => buildTga({ width: 2, height: 2, pixels: [[1, 2, 3], [4, 5, 6], [7, 8, 9], [10, 11, 12]] });
// what an unzip of hd-background.zip gives, with what the test takes out or puts in
const entries = ({ layout = LAYOUT, tiles = ['a', 'b'], bad = [] } = {}) => [
	...(layout === null ? [] : [{ path: 'valve/resource/HD_BackgroundLayout.txt', bytes: enc(layout) }]),
	...tiles.map((name) => ({ path: `valve/resource/background/${name}.tga`, bytes: bad.includes(name) ? Uint8Array.of(1, 2, 3) : tile() }))
];

class FakeImageData {
	constructor(data, width, height) { this.data = data; this.width = width; this.height = height; }
}
// a canvas that records what is painted on it and which classes it has
function fakeCanvas() {
	const painted = [], classes = new Set();
	return {
		width: 5, height: 5, painted, classes,
		classList: { add: (name) => classes.add(name), remove: (name) => classes.delete(name) },
		getContext: (kind) => (kind === '2d' ? { putImageData: (image, x, y) => painted.push([image.width, image.height, x, y, image.data.length]) } : null)
	};
}
const prefs = (value) => ({ get: (name, fallback) => (name === 'hdbackground' && value !== undefined ? value : fallback) });
function run({ pref, zip = entries(), load } = {}) {
	const canvas = fakeCanvas(), calls = { load: 0, unzip: 0 };
	const result = showBackdrop({
		canvas, prefs: prefs(pref), ImageDataCtor: FakeImageData,
		load: load ?? (async () => { calls.load++; return Uint8Array.of(9); }),
		unzip: async () => { calls.unzip++; return zip; }
	});
	return { canvas, calls, result };
}

test('with HD background On (the default) every tile is painted at its place on a canvas the size of the layout, and the canvas is shown', async () => {
	const { canvas, calls, result } = run();
	assert.equal(await result, true);
	assert.deepEqual([canvas.width, canvas.height], [4, 2]);
	assert.deepEqual(canvas.painted, [[2, 2, 0, 0, 16], [2, 2, 2, 0, 16]]);
	assert.ok(canvas.classes.has('ready'));
	assert.equal(calls.load, 1);
});

test('what the player kept that is not off is on', async () => {
	for (const pref of ['on', 'bogus', '']) {
		const { canvas, result } = run({ pref });
		assert.equal(await result, true, pref);
		assert.ok(canvas.classes.has('ready'), pref);
	}
});

test('with HD background Off nothing is downloaded and nothing is painted', async () => {
	const { canvas, calls, result } = run({ pref: 'off' });
	assert.equal(await result, false);
	assert.deepEqual([calls.load, calls.unzip, canvas.painted.length, canvas.classes.size, canvas.width], [0, 0, 0, 0, 5]);
});

test('without the layout, or without a tile it names, or with a layout the menu would not take, nothing is shown (a part of a picture is worse than the old one)', async () => {
	for (const zip of [entries({ layout: null }), entries({ tiles: ['a'] }), entries({ layout: 'resolution 4 2\r\nresource/background/a.tga fit 0' })]) {
		const { canvas, result } = run({ zip });
		assert.equal(await result, false);
		assert.deepEqual([canvas.classes.size, canvas.painted.length], [0, 0]);
	}
});

test('a tile that cannot be read is an error, and the canvas is not shown', async () => {
	const { canvas, result } = run({ zip: entries({ bad: ['b'] }) });
	await assert.rejects(result, /cut short/);
	assert.equal(canvas.classes.size, 0);
});

test('a download that fails is an error, and nothing is touched', async () => {
	const { canvas, result } = run({ load: async () => { throw new Error('Download failed: hd-background.zip'); } });
	await assert.rejects(result, /Download failed/);
	assert.deepEqual([canvas.width, canvas.height, canvas.painted.length], [5, 5, 0]);
});

test('releasing the canvas gives its memory back and hides it', async () => {
	const { canvas, result } = run();
	await result;
	releaseBackdrop(canvas);
	assert.deepEqual([canvas.width, canvas.height], [0, 0]);
	assert.equal(canvas.classes.has('ready'), false);
	releaseBackdrop(null);                                                              // (a page without one has nothing to give back)
});

test('the older picture is put behind the menu only where the HD background is not to be: Off, not whole, or not to be had', async () => {
	const paint = async ({ pref, zip = entries(), load = async () => Uint8Array.of(9) } = {}) => {
		const classes = new Set();
		const shown = await paintBackground({ classList: { add: (name) => classes.add(name) } }, { canvas: fakeCanvas(), prefs: prefs(pref), ImageDataCtor: FakeImageData, load, unzip: async () => zip });
		return [shown, classes.has('old-picture')];
	};
	assert.deepEqual(await paint(), [true, false]);
	assert.deepEqual(await paint({ pref: 'off' }), [false, true]);
	assert.deepEqual(await paint({ zip: entries({ tiles: ['a'] }) }), [false, true]);
	assert.deepEqual(await paint({ load: async () => { throw new Error('Download failed'); } }), [false, true]);
});

test('with the software renderer the older picture is behind the menu until the player turns HD backgrounds on', async () => {
	const paint = async (kept) => {
		const classes = new Set();
		const shown = await paintBackground({ classList: { add: (name) => classes.add(name) } }, { canvas: fakeCanvas(), prefs: { get: (name, dflt) => kept[name] ?? dflt }, ImageDataCtor: FakeImageData, load: async () => Uint8Array.of(9), unzip: async () => entries() });
		return [shown, classes.has('old-picture')];
	};
	assert.deepEqual(await paint({ renderer: 'soft' }), [false, true]);
	assert.deepEqual(await paint({ renderer: 'soft', hdbackground: 'on' }), [true, false]);
});
