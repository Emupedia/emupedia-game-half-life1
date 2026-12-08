#!/usr/bin/env node
// A ONE-TIME check, not a routine test: how the game's own menu draws the old button pictures of Retail's data (gfx/shell/btns_main.bmp), on the real engine. It needs the game data (the
// emupedia-data-halflife1 folder, an argument) and a Chrome with a graphics card, so it is not part of `node --test`; run it again when wasm/recipe/patches/mainui-button-art.patch changes.
//
//   node wasm/menu-check.mjs --data=<the emupedia-data-halflife1 folder> [--docs=<folder to serve instead of docs/>] [--entry=hl1] [--keep=<folder for the pictures>]
//
// A Chrome with a window placed off the screen starts the entry (Retail by default, the only one whose data has the pictures), opens the in-game menu with Escape and looks at the screen:
//   - no line: the longest run of pure yellow pixels in a row of the column of buttons. The strip's first palette colour is yellow, and the rows the menu cleared with it were drawn as a
//     yellow line the width of the button under every button (264 pixels at this size); the bar is a run shorter than 100;
//   - drawn: the buttons are still there (enough gold pixels in the column of buttons);
//   - Touch and Gamepad: the two buttons of Configuration that have pictures of their own are as wide as they are drawn (at least 60 and 100 pixels at the height of 813, scaled
//     with the height): they were squashed to half when the strip's pictures were zoomed and these were not;
//   - sharp: how sharp the buttons are, the mean step between neighbouring pixels of the gold text. It has no bar of its own, as it depends on the art and the window; it is printed to be
//     compared, and the pictures are kept with --keep, to be looked at.
// Exit code 1 on a MISS.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from './serve.mjs';
import { launchChrome, sleep } from './shell/tools/lib/chrome.mjs';

const option = (name, fallback) => process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const data = option('data');
if (!data) {
	console.error('usage: node wasm/menu-check.mjs --data=<the emupedia-data-halflife1 folder> [--docs=<folder>] [--entry=hl1] [--keep=<folder>]');
	process.exit(2);
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const docs = path.resolve(option('docs', path.join(root, 'docs')));
const entry = option('entry', 'hl1');
const keep = option('keep');

const site = createServer({ docs, data: path.resolve(data) });
await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${site.address().port}/emupedia-game-half-life1/`;
const chrome = await launchChrome({
	port: 9348, headless: false,
	args: ['--window-position=-32000,0', '--window-size=1280,900', '--force-device-scale-factor=1', '--disable-features=CalculateNativeWinOcclusion', '--ignore-gpu-blocklist'],
});

// what the screen shows in the column of the buttons (the left third, from a third of the height down)
const ANALYSE = (png) => `(async () => {
	const image = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = 'data:image/png;base64,${png}'; });
	const canvas = document.createElement('canvas');
	canvas.width = image.width; canvas.height = image.height;
	const g = canvas.getContext('2d', { willReadFrequently: true });
	g.drawImage(image, 0, 0);
	const x0 = 0, x1 = Math.floor(image.width * 0.34), y0 = Math.floor(image.height * 0.36), y1 = Math.floor(image.height * 0.97);
	const { data } = g.getImageData(0, 0, image.width, image.height);
	const at = (x, y) => { const k = (y * image.width + x) * 4; return [data[k], data[k + 1], data[k + 2]]; };
	const isYellow = ([r, gr, b]) => r >= 240 && gr >= 235 && b <= 40;
	const isGold = ([r, gr, b]) => r >= 170 && gr >= 100 && gr <= 225 && b <= 70;
	let longest = 0, gold = 0, steps = 0, stepped = 0;
	for (let y = y0; y < y1; y++) {
		let run = 0;
		for (let x = x0; x < x1; x++) {
			const p = at(x, y);
			if (isYellow(p)) { run++; if (run > longest) longest = run; } else run = 0;
			if (isGold(p)) {
				gold++;
				if (x + 1 < x1) { const q = at(x + 1, y); steps += Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]); stepped++; }
			}
		}
	}
	return { size: [image.width, image.height], longestYellowRun: longest, goldPixels: gold, meanStep: stepped ? steps / stepped : 0 };
})()`;

// the rows of gold text in the column of buttons, under the heading of Configuration: { top, bottom, left, right } of each
const BANDS = (png) => `(async () => {
	const image = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = 'data:image/png;base64,${png}'; });
	const canvas = document.createElement('canvas');
	canvas.width = image.width; canvas.height = image.height;
	const g = canvas.getContext('2d', { willReadFrequently: true });
	g.drawImage(image, 0, 0);
	const { data } = g.getImageData(0, 0, image.width, image.height);
	const x1 = Math.floor(image.width * 0.3), y0 = Math.floor(image.height * 0.36), y1 = Math.floor(image.height * 0.9);
	const bands = [];
	let band = null, gap = 0;
	for (let y = y0; y < y1; y++) {
		let left = Infinity, right = -1;
		for (let x = 0; x < x1; x++) {
			const k = (y * image.width + x) * 4, r = data[k], gr = data[k + 1], b = data[k + 2];
			if (r >= 170 && gr >= 100 && gr <= 235 && b <= 90) { if (x < left) left = x; if (x > right) right = x; }
		}
		if (right >= 0) {
			if (!band) { band = { top: y, bottom: y, left, right }; bands.push(band); }
			band.bottom = y; band.left = Math.min(band.left, left); band.right = Math.max(band.right, right); gap = 0;
		} else if (band && ++gap > 4) band = null;
	}
	return { size: [image.width, image.height], bands };
})()`;

const results = [];
let failed = false;
const check = (name, ok, detail) => { results.push(ok); if (!ok) failed = true; console.log(`${ok ? 'ok   ' : 'MISS '} ${name}  ${detail}`); };
try {
	await chrome.navigate(url);
	await chrome.waitFor(`document.querySelector('.menu button[data-id="${entry}"]')`, 30000, 'the menu');
	// (the engine's module, to type commands into)
	await chrome.evaluate(`(() => { const orig = globalThis.Xash3D; globalThis.Xash3D = (o) => { const f = o.onRuntimeInitialized; o.onRuntimeInitialized = function () { window.__mod = this; return f.call(this); }; return orig(o); }; })()`);
	await chrome.evaluate(`document.querySelector('.menu button[data-id="${entry}"]').click()`, { userGesture: true });
	await chrome.waitFor(`window.__mod && document.getElementById('canvas').width > 0 && /^[1-9]\\d* fps$/.test(document.getElementById('fps')?.textContent || '')`, 480000, `${entry} running`);
	await sleep(6000);
	await chrome.evaluate(`document.getElementById('canvas').focus()`);
	for (const type of ['rawKeyDown', 'keyUp']) await chrome.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
	await sleep(3000);
	const { windowId } = await chrome.send('Browser.getWindowForTarget');
	for (const size of [null, [1000, 700], [1500, 1000]]) {
		if (size) {
			await chrome.send('Browser.setWindowBounds', { windowId, bounds: { width: size[0], height: size[1], windowState: 'normal' } });
			await sleep(4000);
		}
		const { data: png } = await chrome.send('Page.captureScreenshot', { format: 'png' });
		const seen = await chrome.evaluate(ANALYSE(png));
		const label = `${seen.size.join('x')}`;
		if (keep) { fs.mkdirSync(keep, { recursive: true }); fs.writeFileSync(path.join(keep, `menu-${entry}-${label}.png`), Buffer.from(png, 'base64')); }
		check(`no line under the buttons at ${label}`, seen.longestYellowRun < 100, `(the longest run of yellow is ${seen.longestYellowRun} pixels)`);
		check(`the buttons are drawn at ${label}`, seen.goldPixels > 1500, `(${seen.goldPixels} gold pixels in the column of buttons)`);
		console.log(`      sharp: the mean step between neighbouring gold pixels is ${seen.meanStep.toFixed(1)}`);
	}
	// Configuration: Controls, Audio, Video, Touch, Gamepad, Update, Done (Controls is above the part that is looked at)
	await chrome.evaluate(`__mod.ccall('Cmd_ExecuteString', null, ['string'], ['menu_options'])`);
	await sleep(2500);
	const { data: options } = await chrome.send('Page.captureScreenshot', { format: 'png' });
	const rows = await chrome.evaluate(BANDS(options));
	if (keep) fs.writeFileSync(path.join(keep, `menu-${entry}-options.png`), Buffer.from(options, 'base64'));
	const scale = rows.size[1] / 813;
	const width = (band) => (band ? band.right - band.left + 1 : 0);
	const [touch, gamepad] = [rows.bands[2], rows.bands[3]];
	check('Touch is as wide as it is drawn', width(touch) >= 60 * scale, `(${width(touch)} pixels wide; at least ${Math.round(60 * scale)})`);
	check('Gamepad is as wide as it is drawn', width(gamepad) >= 100 * scale, `(${width(gamepad)} pixels wide; at least ${Math.round(100 * scale)})`);
	console.log(failed ? '\nMISSED' : `\n${results.length} checks passed${keep ? `; the pictures are in ${keep}` : ''}`);
} catch (error) {
	console.error(`check failed: ${error.message}`);
	failed = true;
} finally {
	await chrome.close();
	await new Promise((resolve) => site.close(resolve));
}
process.exit(failed ? 1 : 0);
