import test from 'node:test';
import assert from 'node:assert/strict';
import { addHdBackground, HD_LAYOUT, layoutTiles, parseLayout } from '../web/hd-background.js';

const INFO = 'valve/gameinfo.txt';
const enc = (text) => new TextEncoder().encode(text);
const dec = (bytes) => new TextDecoder('latin1').decode(bytes);

// a layout as the menu library reads it (CMenuBackgroundBitmap::LoadSteamBackground, 3rdparty/mainui at 0659b939, controls/BackgroundBitmap.cpp): "resolution <w> <h>", then for each
// tile of the picture its file, an attribute (it ignores it) and the place it is drawn at
const LAYOUT = ['resolution\t3840\t1600', '', 'resource/background/21_9_1_a_loading.tga\tfit\t0\t0', 'resource/background/21_9_1_b_loading.tga\tfit\t256\t0',
	'resource/background/21_9_2_a_loading.tga\tfit\t0\t256', ''].join('\r\n');
const TILES = ['valve/resource/background/21_9_1_a_loading.tga', 'valve/resource/background/21_9_1_b_loading.tga', 'valve/resource/background/21_9_2_a_loading.tga'];

// the files of an entry that has the layout and the tiles it names (or the ones given)
function withLayout(info, { layout = LAYOUT, tiles = TILES } = {}) {
	const files = new Map(tiles.map((name) => [name, new Uint8Array([1])]));
	if (layout !== null) files.set(HD_LAYOUT, typeof layout === 'string' ? enc(layout) : layout);
	if (info !== undefined) files.set(INFO, typeof info === 'string' ? enc(info) : info);
	return files;
}

test('the layout is the file the menu library reads for the HD background', () => {
	assert.equal(HD_LAYOUT, 'valve/resource/HD_BackgroundLayout.txt');
});

test('the tiles of a layout are the files it names, in its order, under the game folder', () => {
	assert.deepEqual(layoutTiles(enc(LAYOUT)), TILES);
});

test('the layout is read as the menu reads it: quoted names, comments and any space between the words', () => {
	const text = ['// the HD background', 'resolution 3840 1600', '"resource/background/a.tga" fit 0 0 // the first', 'resource/background/b.tga  fit\t256   0'].join('\n');
	assert.deepEqual(layoutTiles(enc(text)), ['valve/resource/background/a.tga', 'valve/resource/background/b.tga']);
});

test('a layout the menu would not take has no tiles: it does not start with its resolution, or a tile is cut short', () => {
	for (const bad of ['', 'resource/background/a.tga fit 0 0', 'resolution 3840', 'resolution 3840 1600\nresource/background/a.tga fit 0', 'resolution 3840 1600',
		// the second tile is cut short, and the first word is not the resolution (the menu compares it with strcmp: the case counts)
		'resolution 3840 1600\na.tga fit 0 0\nb.tga fit 0', 'size 3840 1600\na.tga fit 0 0', 'RESOLUTION 3840 1600\na.tga fit 0 0']) {
		assert.equal(layoutTiles(enc(bad)), null, JSON.stringify(bad));
	}
});

test('with the layout and all its tiles present, the gameinfo of the game gets the key that turns the HD background on', () => {
	const files = withLayout('title "Half-Life"\r\n');
	addHdBackground(files);
	assert.equal(dec(files.get(INFO)), 'title "Half-Life"\r\nhd_background\t1\r\n');
});

test('without the layout, or without one of its tiles, the gameinfo is left alone (the menu would draw part of the background, or fall back to the old one)', () => {
	const none = withLayout('title "x"\n', { layout: null });
	const before = none.get(INFO);
	addHdBackground(none);
	assert.equal(none.get(INFO), before);
	for (const missing of TILES) {
		const files = withLayout('title "x"\n', { tiles: TILES.filter((name) => name !== missing) });
		const kept = files.get(INFO);
		addHdBackground(files);
		assert.equal(files.get(INFO), kept, missing);
	}
});

test('a layout the menu would not take leaves the gameinfo alone', () => {
	const files = withLayout('title "x"\n', { layout: 'resolution 3840 1600\nresource/background/21_9_1_a_loading.tga fit' });
	const before = files.get(INFO);
	addHdBackground(files);
	assert.equal(files.get(INFO), before);
});

test('without a gameinfo no file is made', () => {
	const files = withLayout(undefined);
	addHdBackground(files);
	assert.equal(files.has(INFO), false);
});

test('a game that says it itself, with either value, keeps what it says, and the animated title\'s key is another word', () => {
	for (const line of ['hd_background\t0', 'hd_background "1"', 'animated_title 1\r\nHD_BACKGROUND 0']) {
		const own = enc(`title "x"\r\n${line}\r\n`);
		const files = withLayout(own);
		addHdBackground(files);
		assert.equal(files.get(INFO), own, line);
	}
	const files = withLayout('animated_title 1\n');
	addHdBackground(files);
	assert.equal(dec(files.get(INFO)), 'animated_title 1\nhd_background\t1\n');
});

test('the bytes of the gameinfo that are not ASCII stay as they were', () => {
	const own = Uint8Array.from([...enc('title "Caf'), 0xe9, ...enc('"\r\n')]);
	const files = withLayout(own);
	addHdBackground(files);
	assert.deepEqual([...files.get(INFO).slice(0, own.length)], [...own]);
});

test('a layout gives its resolution and the place of every tile', () => {
	assert.deepEqual(parseLayout(enc(LAYOUT)), {
		width: 3840, height: 1600,
		tiles: [{ path: TILES[0], x: 0, y: 0 }, { path: TILES[1], x: 256, y: 0 }, { path: TILES[2], x: 0, y: 256 }]
	});
});

test('the numbers of a layout are read as the menu reads them (atoi: what is not a number is 0, and a number stops at the first other character)', () => {
	const layout = parseLayout(enc('resolution 3840x 1600\na.tga fit 12px -4'));
	assert.deepEqual([layout.width, layout.height], [3840, 1600]);
	assert.deepEqual(layout.tiles, [{ path: 'valve/a.tga', x: 12, y: -4 }]);
	assert.deepEqual(parseLayout(enc('resolution wide tall\na.tga fit left top')).tiles, [{ path: 'valve/a.tga', x: 0, y: 0 }]);
});

test('a layout the menu would not take is not a layout', () => {
	for (const bad of ['', 'resolution 3840', 'resolution 3840 1600', 'a.tga fit 0 0', 'size 3840 1600\na.tga fit 0 0', 'resolution 3840 1600\na.tga fit 0']) {
		assert.equal(parseLayout(enc(bad)), null, JSON.stringify(bad));
	}
});
