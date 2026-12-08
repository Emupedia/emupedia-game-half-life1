import test from 'node:test';
import assert from 'node:assert/strict';
import { createBanner, loadTitleImages, startTitle, menuScale } from '../web/title-banner.js';

// The title of the game's menu as the engine draws it (3rdparty/mainui/controls/AnimatedBanner.cpp, CMenuAnimatedBanner): the logo drifts between two places, blinks, and a row of four
// large blurred pictures goes with it. These tests say what its Draw and Think do, with the numbers of a 1024 x 768 screen, where the scale is 1.
const SIZES = { logo: { w: 640, h: 128 }, blur: [{ w: 300, h: 200 }, { w: 300, h: 200 }, { w: 300, h: 200 }, { w: 300, h: 200 }] };

// a random source that gives the numbers in turn (the engine's rand() / RAND_MAX); `always` gives one number
const sequence = (...values) => { let i = 0; return () => values[i++ % values.length]; };
const always = (value) => () => value;
const banner = (random = always(0), overrides = {}) => createBanner({ width: 1024, height: 768, sizes: SIZES, time: 0, random, ...overrides });
const names = (rects) => rects.map((r) => r.image);

// with the random number 0 everywhere the first goal time is 0.4, the first speed 13 a second and the first blip at 0.5; with 1 they are 1.95, 65 and 1.4
test('the menu is scaled by the height of the window, and by its width when the window is narrower than 4:3', () => {
	assert.equal(menuScale(1024, 768), 1);
	assert.equal(menuScale(1280, 800), 800 / 768);
	assert.equal(menuScale(2560, 1080), 1080 / 768);
	assert.equal(menuScale(600, 800), 600 / 1024);
});

test('at the start the logo is half way between its two places, and the blurred pictures are in a row from the left, drawn after it', () => {
	const rects = banner().draw();
	// the logo's places: from 88 left of the middle to 32 right of it (in units of the screen's width over 1024; the logo is 640 wide), 112 down
	assert.deepEqual(rects[0], { image: 'logo', x: 164, y: 112, w: 640, h: 128 });
	assert.deepEqual(names(rects), ['logo', 'blur0', 'blur1', 'blur2', 'blur3']);
	// the row starts at the place that goes with the logo's, 54 above it, and each picture comes after the one before
	assert.deepEqual(rects.slice(1).map((r) => [r.x, r.y, r.w, r.h]), [[-320, 58, 300, 200], [-20, 58, 300, 200], [280, 58, 300, 200], [580, 58, 300, 200]]);
});

test('everything is scaled with the width of the screen, and the height of the logo from the top with the scale of the menu', () => {
	// 2048 x 1536: twice 1024 x 768
	const rects = banner(always(0), { width: 2048, height: 1536 }).draw();
	assert.deepEqual(rects[0], { image: 'logo', x: 328, y: 224, w: 1280, h: 256 });
	assert.deepEqual(rects[1], { image: 'blur0', x: -640, y: 116, w: 600, h: 400 });
	// 1280 x 800: the logo by the width (1.25), its place from the top by the menu's scale (800 / 768)
	const wide = banner(always(0), { width: 1280, height: 800 }).draw();
	assert.equal(wide[0].w, 800);
	assert.equal(wide[0].y, Math.trunc(112 * (800 / 768)));
});

test('the logo drifts toward its right place at the speed that was chosen, and the row of pictures goes 3.7 times as far', () => {
	const b = banner();
	b.think(0.1);                                                                       // 13 a second for 0.1 seconds
	const rects = b.draw();
	assert.equal(rects[0].x, 165);                                                      // (164 + 1.3, as a pixel)
	assert.equal(rects[1].x, Math.trunc(-542 + 444 * ((164 + 1.3 - 104) / 120)));
});

test('a long pause counts as 0.3 seconds, and a very short one as a ten thousandth', () => {
	const slow = banner();
	slow.think(100);                                                                    // (the window was hidden)
	assert.equal(slow.draw()[0].x, 167);                                                // 164 + 0.3 * 13 = 167.9
	const fast = banner();
	fast.think(0.0000001);
	assert.equal(fast.draw()[0].x, 164);
});

test('when the time for the goal is up the logo turns back toward the other place, with a new speed', () => {
	// 0, 0, 0 at the start; then the new time for the goal (0.5) and the new speed (1: 65 a second) when the goal time (0.4) is up
	const b = banner(sequence(0, 0, 0, 0.5, 1));
	b.think(0.1);
	b.think(0.45);                                                                      // 165.3 + 3.9 (the pause is bound to 0.3) = 169.2; the goal is now the left place
	assert.equal(b.draw()[0].x, 169);
	b.think(0.6);                                                                       // to the left at 65 a second for 0.15 seconds
	assert.equal(b.draw()[0].x, Math.trunc(169.2 - 0.15 * 65));
});

test('at the end of the drift the logo turns at once, and goes back', () => {
	const b = banner(always(1));                                                        // goal time 1.95, speed 65, next blip at 1.4
	const xs = [];
	for (let i = 1; i <= 11; i++) { b.think(i / 10); xs.push(b.draw()[0].x); }
	assert.deepEqual(xs.slice(7, 11), [216, 222, 229, 222]);                            // 6.5 a step: 164 + 8 * 6.5 = 216, 222.5, 229 (past the right place, 224: the goal is now the left one), then back
});

test('a blip: just before its time the logo blinks, with the blurred row blinking with it', () => {
	const b = banner();                                                                 // the first blip is at 0.5, of the kind both (the kind is 0 before one is chosen)
	b.think(0.45);                                                                      // 0.06 before it
	assert.deepEqual(names(b.draw()), ['logo', 'blip0', 'blurBlip0', 'blurBlip1', 'blurBlip2', 'blurBlip3']);
	const early = banner();
	early.think(0.3);
	assert.deepEqual(names(early.draw()), ['logo', 'blur0', 'blur1', 'blur2', 'blur3']);
});

test('past the time of a blip nothing blinks that frame, and the next time and kind are chosen', () => {
	const b = banner(sequence(1, 0, 0, 0, 0.7));                                        // the goal time is far; the blip is at 0.5; the next: 0.55 + 0.5 + 0 = 1.05, of the kind 0.7 (both)
	b.think(0.55);
	assert.deepEqual(names(b.draw()), ['logo', 'blur0', 'blur1', 'blur2', 'blur3']);
	b.think(1.0);                                                                       // 0.06 before 1.05
	assert.deepEqual(names(b.draw()), ['logo', 'blip0', 'blurBlip0', 'blurBlip1', 'blurBlip2', 'blurBlip3']);
	b.think(1.06);                                                                      // past 1.05: the time and kind are chosen again, nothing blinks
	assert.deepEqual(names(b.draw()), ['logo', 'blur0', 'blur1', 'blur2', 'blur3']);
});

test('the five kinds of blip, by the number that picks them: both, the logo only, the row only, the second blip as well, and one after the other', () => {
	const kind = (pick, time = 1.0) => {
		const b = banner(sequence(1, 0, 0, 0, pick));                                   // (see above: the next blip is at 1.05)
		b.think(0.55);
		b.think(time);
		return names(b.draw());
	};
	const row = ['blurBlip0', 'blurBlip1', 'blurBlip2', 'blurBlip3'];
	assert.deepEqual(kind(0.7), ['logo', 'blip0', ...row]);                              // 0.6 and over: both
	assert.deepEqual(kind(0.3), ['logo', 'blip0', 'blur0', 'blur1', 'blur2', 'blur3']);  // 0.25 up to 0.4: just the logo
	assert.deepEqual(kind(0.05), ['logo', ...row]);                                      // 0.1 and under: just the row
	// over 0.1 and under 0.25: both, and the second blip of the logo too (its lead is 0.07, 1.0 + 0.07 > 1.05)
	assert.deepEqual(kind(0.2), ['logo', 'blip0', 'blip1', ...row]);
	// the edges of the ranges, at a time when the kinds differ (1.02: the stagger has put the logo out, 0.07 before 1.05 the second blip is on)
	assert.deepEqual(kind(0.6, 1.02), ['logo', 'blip0', ...row]);                       // 0.6 is both
	assert.deepEqual(kind(0.5999, 1.02), ['logo', ...row]);                              // just under it is the stagger
	assert.deepEqual(kind(0.4, 1.02), ['logo', 'blip0', 'blur0', 'blur1', 'blur2', 'blur3']);   // 0.4 and under: not the stagger (0.25 and over: the logo)
	assert.deepEqual(kind(0.1, 1.0), ['logo', ...row]);                                  // 0.1 is the row alone
});

test('the stagger blip (over 0.4, under 0.6) has the row lit for 0.09 seconds before its time, and the logo lit in the first half of them only', () => {
	const stagger = (time) => {
		const b = banner(sequence(1, 0, 0, 0, 0.5));                                    // the blip is at 1.05
		b.think(0.55);
		b.think(time);
		return names(b.draw());
	};
	assert.deepEqual(stagger(0.97), ['logo', 'blip0', 'blurBlip0', 'blurBlip1', 'blurBlip2', 'blurBlip3']);   // 0.97 + 0.045 <= 1.05
	assert.deepEqual(stagger(1.02), ['logo', 'blurBlip0', 'blurBlip1', 'blurBlip2', 'blurBlip3']);              // 1.02 + 0.045 > 1.05
	assert.deepEqual(stagger(0.9), ['logo', 'blur0', 'blur1', 'blur2', 'blur3']);                                // 0.9 + 0.09 < 1.05: not yet
});

// ---- the painter: the pictures on a canvas, drawn as the engine does, each frame

function fakeWorld() {
	const drawn = [];
	const frames = [];
	const context = { clearRect: (...a) => drawn.push(['clear', ...a]), drawImage: (image, x, y, w, h) => drawn.push([image.name, x, y, w, h]) };
	const canvas = { width: 0, height: 0, getContext: () => context, style: {} };
	const images = new Map();
	for (const name of ['logo', 'blip0', 'blip1', 'blur0', 'blur1', 'blur2', 'blur3', 'blurBlip0', 'blurBlip1', 'blurBlip2', 'blurBlip3']) {
		images.set(name, { name, width: name.startsWith('blur') ? 300 : 640, height: name.startsWith('blur') ? 200 : 128 });
	}
	const raf = (callback) => { frames.push(callback); return frames.length; };
	return { drawn, frames, canvas, images, raf, cancelled: [], cancel(id) { this.cancelled.push(id); } };
}
const start = (w, extra = {}) => startTitle({ canvas: w.canvas, images: w.images, size: () => ({ width: 1024, height: 768 }), random: always(0), raf: w.raf, cancel: (id) => w.cancel(id), now: () => 0, ...extra });

test('the painter sizes the canvas to the window in device pixels, and draws the logo and the row each frame, clearing the one before', () => {
	const w = fakeWorld();
	const title = start(w);
	assert.equal(w.canvas.width, 1024);
	assert.equal(w.canvas.height, 768);
	w.frames.shift()(100);                                                              // a frame at 100 milliseconds
	assert.deepEqual(w.drawn[0], ['clear', 0, 0, 1024, 768]);
	assert.deepEqual(w.drawn.slice(1).map((d) => d[0]), ['logo', 'blur0', 'blur1', 'blur2', 'blur3']);
	assert.deepEqual(w.drawn[1], ['logo', 165, 112, 640, 128]);                          // (the logo has moved for 0.1 seconds)
	assert.equal(w.frames.length, 1);                                                   // the next frame is asked for
	title.stop();
	assert.equal(w.cancelled.length, 1);                                                // (the frame that was asked for is cancelled)
	assert.equal(w.canvas.width, 0);                                                    // (the memory of the canvas is given back)
});

test('when the window changes its size the canvas follows it and the title is laid out again', () => {
	const w = fakeWorld();
	let size = { width: 1024, height: 768 };
	const title = start(w, { size: () => size });
	w.frames.shift()(0);
	size = { width: 2048, height: 1536 };
	title.resize();
	assert.equal(w.canvas.width, 2048);
	assert.equal(w.canvas.height, 1536);
	w.drawn.length = 0;
	w.frames.shift()(16);
	assert.equal(w.drawn[1][3], 1280);                                                  // the logo is twice as wide
});

test('a stopped title draws no more, and stop can be called again', () => {
	const w = fakeWorld();
	const title = start(w);
	title.stop();
	w.drawn.length = 0;
	w.frames.shift()(50);                                                               // (a frame that was already asked for)
	assert.deepEqual(w.drawn, []);
	title.stop();
});

test('a missing picture is a title that cannot be drawn: startTitle says which and starts nothing', () => {
	const w = fakeWorld();
	w.images.delete('blur2');
	assert.throws(() => start(w), /blur2/);
	assert.equal(w.frames.length, 0);
});

// ---- the pictures: the eleven files of animated-title.zip, under the names that the banner draws them by

test('the eleven pictures are read from the files of the zip and named as the banner draws them: the logo, its two blips, four blurred pictures and their four blips', async () => {
	const files = new Map();
	const paths = ['logo', 'logo_blip', 'logo_blip2', ...[0, 1, 2, 3].flatMap((i) => [`logo_big_blurred_${i}`, `logo_big_blurred_blip_${i}`])].map((name) => `valve/resource/${name}.tga`);
	for (const path of paths) files.set(path, new TextEncoder().encode(path));
	const images = await loadTitleImages(files, { decode: (bytes) => ({ path: new TextDecoder().decode(bytes), width: 1, height: 1, rgba: new Uint8ClampedArray(4) }), bitmap: async (picture) => ({ from: picture.path }) });
	assert.deepEqual([...images.keys()].sort(), ['blip0', 'blip1', 'blur0', 'blur1', 'blur2', 'blur3', 'blurBlip0', 'blurBlip1', 'blurBlip2', 'blurBlip3', 'logo']);
	assert.equal(images.get('logo').from, 'valve/resource/logo.tga');
	assert.equal(images.get('blip0').from, 'valve/resource/logo_blip.tga');
	assert.equal(images.get('blip1').from, 'valve/resource/logo_blip2.tga');
	assert.equal(images.get('blur3').from, 'valve/resource/logo_big_blurred_3.tga');
	assert.equal(images.get('blurBlip2').from, 'valve/resource/logo_big_blurred_blip_2.tga');
});

test('a zip without all the pictures is refused, saying which, as the engine draws no title when one is missing', async () => {
	const files = new Map([['valve/resource/logo.tga', new Uint8Array(1)]]);
	await assert.rejects(loadTitleImages(files, { decode: () => ({ width: 1, height: 1, rgba: new Uint8ClampedArray(4) }), bitmap: async () => ({}) }), /logo_blip\.tga/);
});
