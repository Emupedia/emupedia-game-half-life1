#!/usr/bin/env node
// A ONE-TIME check, not a routine test: what a button of the engine's own menu draws while the cursor is on it, on the real engine (recipe/patches/mainui-underline-heading.patch,
// DrawCharacterScaled, which draws the glyphs of the menu's fonts out of the atlas). It needs the game data (the game data folder, an argument) and a Chrome with a graphics card,
// so it is not part of `node --test`; run it again when the menu library or its fonts change.
//
//   node wasm/hover-check.mjs --data=<the game data folder> [--docs=<folder to serve instead of docs/>] [--entries=hl1] [--keep=<folder for the pictures>] [--size=1700,1000]
//
// A faint line was drawn in the gap under a button while the cursor was on it (Load game of Save/load game: a line of one row, about a sixth as bright as the lettering, under its `a`, `d` and `g`,
// 33 pixels under the middle of the lettering at a scale of 1.19): the last row of nine cells of the glyph atlas of the heavily blurred font, which the lit button draws and the others do not,
// is the first row of the line of cells below it. For the main menu (Escape in the game) and Save/load game, and each of their buttons in turn, the picture with the cursor parked where there is
// nothing and the picture with the cursor on the button are compared, row by row, in the column of the buttons. The animated title of the main menu is turned off for it: its glows drift as far
// down as the first button, Console, and differ from one picture to the next, wherever the cursor is. Only the rows under the lettering are looked at:
//   - the gap: the rows from a little under the lettering of the hovered button (where its glow has faded) to the lettering of the next one do not differ (more than a faint amount in the sum of the
//     row): the button lights as one glow, with no line apart from it.
// Exit code 1 on a MISS.

import { testProgress } from './progress.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from './serve.mjs';
import { launchChrome, sleep } from './shell/tools/lib/chrome.mjs';

const option = (name, fallback) => process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const data = option('data');
if (!data) {
	console.error('usage: node wasm/hover-check.mjs --data=<the game data folder> [--docs=<folder>] [--entries=hl1] [--keep=<folder>] [--size=1700,1000]');
	process.exit(2);
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const docs = path.resolve(option('docs', path.join(root, 'docs')));
const entries = option('entries', 'hl1').split(',');
const keep = option('keep');
const size = option('size', '1700,1000');

const site = createServer({ docs, data: path.resolve(data) });
await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${site.address().port}/emupedia-game-half-life1/`;
const chrome = await launchChrome({
	port: 9388, headless: false,
	args: ['--disable-extensions', '--disable-component-update', '--disable-background-networking', '--window-position=-32000,0', `--window-size=${size}`, '--force-device-scale-factor=1', '--ignore-gpu-blocklist',
		'--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'],
});

let failed = false;
const progress = testProgress('hover');
const check = (name, ok, detail) => { progress.step(name); if (!ok) failed = true; console.log(`${ok ? 'ok   ' : 'MISS '} ${name}  ${detail}`); };
const shot = async (name) => {
	const png = (await chrome.send('Page.captureScreenshot', { format: 'png' })).data;
	if (keep) { fs.mkdirSync(keep, { recursive: true }); fs.writeFileSync(path.join(keep, `${name}.png`), Buffer.from(png, 'base64')); }
	return png;
};
const move = (x, y) => chrome.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
const click = async (x, y) => { await move(x, y); for (const type of ['mousePressed', 'mouseReleased']) await chrome.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); };

// the buttons of a picture: the runs of rows with the orange of unlit lettering in the column of the buttons (x from 112 to 362 units of the menu's 1024 x 768), as { top, bottom } in pixels
const BUTTONS = (png) => `(async () => {
	const image = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = 'data:image/png;base64,${png}'; });
	const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
	const g = canvas.getContext('2d', { willReadFrequently: true }); g.drawImage(image, 0, 0);
	const w = image.width, h = image.height, d = g.getImageData(0, 0, w, h).data;
	const s = Math.min(h / 768, w / 1024), yoff = (h - 768 * s) / 2;
	const x0 = Math.floor(72 * s), x1 = Math.floor(362 * s);
	const counts = [];
	for (let y = 0; y < h; y++) { let n = 0; for (let x = x0; x < x1; x++) { const k = (y * w + x) * 4; if (d[k] >= 150 && d[k + 1] >= 70 && d[k + 1] <= 215 && d[k + 2] <= 90 && d[k] > d[k + 1] + 25) n++; } counts.push(n); }
	const runs = []; let start = -1, last = -1;
	for (let y = Math.floor(yoff + 250 * s); y <= Math.floor(yoff + 740 * s); y++) {
		if (counts[y] >= 4) { if (start < 0) start = y; last = y; }
		else if (start >= 0 && y - last > 6) { runs.push({ top: start, bottom: last }); start = -1; }
	}
	return { size: [w, h], scale: s, yoff, buttons: runs.filter((r) => r.bottom - r.top >= 10 * s) };
})()`;

// the rows from lo to hi where the hovered picture differs from the idle one in the column of the buttons (x from 40 to 400 units): the rows whose sum of the differences is at least a floor, with
// the sum of each (what the lit button draws is a glow of 9 pixels at most round its lettering, scaled, and the line was about 4000 in the sum of a row)
const DIFF = (idle, hover, scale, lo, hi) => `(async () => {
	const load = (b) => new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = 'data:image/png;base64,' + b; });
	const [a, b] = [await load(${JSON.stringify(idle)}), await load(${JSON.stringify(hover)})];
	const px = (img) => { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0); return g.getImageData(0, 0, img.width, img.height).data; };
	const A = px(a), B = px(b), W = a.width, H = a.height;
	const x0 = Math.floor(40 * ${scale}), x1 = Math.floor(400 * ${scale});
	const floor = 600;
	const rows = [];
	for (let y = ${lo}; y <= Math.min(${hi}, H - 1); y++) {
		let sum = 0;
		for (let x = x0; x < x1; x++) { const k = (y * W + x) * 4; sum += Math.abs(A[k] - B[k]) + Math.abs(A[k + 1] - B[k + 1]) + Math.abs(A[k + 2] - B[k + 2]); }
		rows.push([y, sum]);
	}
	return { lit: rows.filter(([, sum]) => sum >= floor), peak: Math.max(0, ...rows.map(([, sum]) => sum)) };
})()`;

// every button of the screen on show, hovered in turn after the cursor was parked where there is nothing
async function hoverAll(screen, entry) {
	const [W, H] = await chrome.evaluate(`[innerWidth, innerHeight]`);
	const park = () => move(W - 60, 70);
	await park();
	await sleep(1200);
	const idle = await shot(`${entry}-${screen}-idle`);
	const found = await chrome.evaluate(BUTTONS(idle));
	console.log(`      ${entry} ${screen}: ${found.buttons.length} buttons, scale ${found.scale.toFixed(3)}`);
	check(`${entry} ${screen}: the buttons are found in the picture`, found.buttons.length >= 3, `(${found.buttons.length})`);
	let n = 0;
	for (const [at, b] of found.buttons.entries()) {
		n++;
		// under the glow (it reaches 9 pixels at most, at this scale, past the lettering) to the lettering of the next button (or as far under as the buttons are apart, for the last one)
		const next = found.buttons[at + 1];
		const lo = b.bottom + Math.ceil(10 * found.scale), hi = next ? next.top - 2 : b.bottom + Math.round(30 * found.scale);
		await park();
		await sleep(900);                                       // (the button the cursor left decays for half a second)
		await move(Math.round(160 * found.scale), Math.round((b.top + b.bottom) / 2));
		await sleep(700);
		const hover = await shot(`${entry}-${screen}-hover-${n}`);
		const diff = await chrome.evaluate(DIFF(idle, hover, found.scale, lo, hi));
		check(`${entry} ${screen}: button ${n} of ${found.buttons.length} lights as one glow, with no line under it`, diff.lit.length === 0, `(rows ${lo}..${hi} under the lettering ${b.top}..${b.bottom}: ${diff.lit.length ? 'differ at ' + JSON.stringify(diff.lit) : 'the same'}, peak ${diff.peak})`);
	}
	await park();
	return found.buttons.length;
}

try {
	for (const entry of entries) {
		await chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('half-life.leave', '0'); localStorage.setItem('hl1-intro-seen', '1'); localStorage.setItem('half-life.animatedtitle', 'off'); } catch {}` });
		await chrome.navigate(url);
		await chrome.waitFor(`document.querySelector('.menu button[data-id="${entry}"]')`, 30000, 'the menu');
		await chrome.evaluate(`document.querySelector('.menu button[data-id="${entry}"]').click()`, { userGesture: true });
		const awake = setInterval(() => chrome.send('Page.bringToFront').catch(() => {}), 3000);
		try {
			await chrome.waitFor(`document.getElementById('canvas') && document.getElementById('canvas').width > 0 && /^[1-9]\\d* fps$/.test(document.getElementById('fps')?.textContent || '')`, 480000, `${entry} running`);
		} finally { clearInterval(awake); }
		await sleep(6000);
		await chrome.evaluate(`document.getElementById('canvas').focus()`);
		for (const type of ['rawKeyDown', 'keyUp']) await chrome.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
		await sleep(3000);
		await hoverAll('main-menu', entry);
		// Save/load game: the third button from the bottom of the in-game menu (its lettering is at 566 units), opened with a click as a player does
		const [W, H] = await chrome.evaluate(`[innerWidth, innerHeight]`);
		const s = Math.min(H / 768, W / 1024), yoff = (H - 768 * s) / 2;
		await click(Math.round(180 * s), Math.round(yoff + 569 * s));
		await sleep(2500);
		const offered = await hoverAll('save-load', entry);
		check(`${entry} save-load: the click opened that screen`, offered === 3, `(${offered} buttons: Load game, Save game, Done)`);
	}
} catch (error) {
	console.error(`check failed: ${error.message}`);
	failed = true;
} finally {
	await chrome.close();
	await new Promise((resolve) => site.close(resolve));
}
console.log(failed ? '\nMISS: see above' : '\na button of the menu lights as one glow: nothing is drawn apart from it');
process.exit(failed ? 1 : 0);
