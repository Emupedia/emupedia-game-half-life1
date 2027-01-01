#!/usr/bin/env node
// A ONE-TIME check, not a routine test: the arrow that the engine's own menu draws while the page holds the mouse (web/menu-cursor.js, recipe/patches/mainui-software-cursor.patch), on the
// real engine. It needs the game data (the game data folder, an argument) and a Chrome with a graphics card, so it is not part of `node --test`; run it again when
// web/menu-cursor.js, the menu library or the shell's capture change.
//
//   node wasm/cursor-check.mjs --data=<the game data folder> [--docs=<folder to serve instead of docs/>] [--entries=hl1] [--keep=<folder for the pictures>]
//
// A Chrome on a desktop of its own never gives a page the pointer (it has no focus to give it to), so the lock is faked, in the two places that a page and the engine look at: document.pointerLockElement
// answers the canvas and a pointerlockchange is sent, and the movement is MouseEvents with movementX and movementY on the canvas, which is what the browser sends under a real lock. The engine's SDL adds
// that movement up as the position of its pointer, as it does under a real lock (the check "the menu follows" says so: the buttons the pointer passes are lit as they are with real movement).
// For each entry, with its in-game menu open (Escape), the mouse at a place with nothing in it:
//   - nothing: no arrow, while the page does not hold the mouse;
//   - held: the page holds the mouse, and an arrow is drawn at the cursor of the menu (a patch of white pixels with black round it, 12 x 18 pixels at 1x);
//   - moved: the arrow moves with the movement that the page gets (200 pixels left and 100 down), and is where the cursor of the menu is: a button of the menu lit under its tip;
//   - let go: the page lets go and the arrow is gone.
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
	console.error('usage: node wasm/cursor-check.mjs --data=<the game data folder> [--docs=<folder>] [--entries=hl1] [--keep=<folder>]');
	process.exit(2);
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const docs = path.resolve(option('docs', path.join(root, 'docs')));
const entries = option('entries', 'hl1').split(',');
const keep = option('keep');

const site = createServer({ docs, data: path.resolve(data) });
await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${site.address().port}/emupedia-game-half-life1/`;
const chrome = await launchChrome({
	port: 9375, headless: false,
	args: ['--disable-extensions', '--disable-component-update', '--disable-background-networking', '--window-position=-32000,0', '--window-size=1280,900', '--force-device-scale-factor=1', '--ignore-gpu-blocklist',
		'--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'],
});

let failed = false;
const progress = testProgress('cursor');
const check = (name, ok, detail) => { progress.step(name); if (!ok) failed = true; console.log(`${ok ? 'ok   ' : 'MISS '} ${name}  ${detail}`); };
const shot = async () => (await chrome.send('Page.captureScreenshot', { format: 'png' })).data;

// the arrow in a picture of the screen: the white pixels (pure white, which nothing of the menu is) and the box round them, and the yellow ones (a button lit) in the column of buttons
const LOOK = (png, win) => `(async () => {
	const image = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = 'data:image/png;base64,${png}'; });
	const canvas = document.createElement('canvas');
	canvas.width = image.width; canvas.height = image.height;
	const g = canvas.getContext('2d', { willReadFrequently: true });
	g.drawImage(image, 0, 0);
	const data = g.getImageData(0, 0, image.width, image.height).data;
	let white = 0, left = Infinity, top = Infinity, right = -1, bottom = -1, yellow = 0;
	const x1 = Math.floor(image.width * 0.4), y0 = Math.floor(image.height * 0.34), y1 = Math.floor(image.height * 0.97);
	const win = ${JSON.stringify(win)};
	for (let y = 0; y < image.height; y++) {
		for (let x = 0; x < image.width; x++) {
			if (x >= win[0] && x < win[0] + win[2] && y >= win[1] && y < win[1] + win[3]) {
				const k = (y * image.width + x) * 4;
				if (data[k] >= 253 && data[k + 1] >= 253 && data[k + 2] >= 253) { white++; if (x < left) left = x; if (x > right) right = x; if (y < top) top = y; if (y > bottom) bottom = y; }
			}
			const k = (y * image.width + x) * 4;
			if (x < x1 && y >= y0 && y < y1 && data[k] >= 240 && data[k + 1] >= 235 && data[k + 2] <= 40) yellow++;
		}
	}
	for (let y = 0; false; y++) {
		for (let x = 0; false; x++) {
			const k = (y * image.width + x) * 4;
			if (data[k] >= 253 && data[k + 1] >= 253 && data[k + 2] >= 253) { white++; if (x < left) left = x; if (x > right) right = x; if (y < top) top = y; if (y > bottom) bottom = y; }
			else if (x < x1 && y >= y0 && y < y1 && data[k] >= 240 && data[k + 1] >= 235 && data[k + 2] <= 40) yellow++;
		}
	}
	return { size: [image.width, image.height], white, box: white ? [left, top, right, bottom] : null, yellow };
})()`;
const look = async (name, win) => {
	const png = await shot();
	if (keep) { fs.mkdirSync(keep, { recursive: true }); fs.writeFileSync(path.join(keep, `cursor-${name}.png`), Buffer.from(png, 'base64')); }
	return chrome.evaluate(LOOK(png, win));
};
const FAKE_LOCK = `(() => { const c = document.getElementById('canvas'); Object.defineProperty(document, 'pointerLockElement', { get: () => c, configurable: true }); document.dispatchEvent(new Event('pointerlockchange')); })()`;
const FAKE_LET_GO = `(() => { delete document.pointerLockElement; document.dispatchEvent(new Event('pointerlockchange')); })()`;
const MOVE = (x, y, dx, dy) => `document.getElementById('canvas').dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: ${x}, clientY: ${y}, movementX: ${dx}, movementY: ${dy} }))`;

try {
	for (const entry of entries) {
		await chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('half-life.leave', '0'); localStorage.setItem('hl1-intro-seen', '1'); } catch {}` });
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
		const [W, H] = await chrome.evaluate(`[innerWidth, innerHeight]`);
		// a place with nothing in it: right of the descriptions of the buttons and under the title; the real pointer is put there, which is where SDL starts adding up the movement
		const X0 = Math.round(W * 0.8), Y0 = Math.round(H * 0.33);
		const around = (x, y) => [x - 4, y - 4, 40, 50];                 // (a window of the picture where the arrow should be, its tip at x and y)
		await chrome.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: X0, y: Y0 });
		await sleep(800);

		const none = await look('1-nothing', around(X0, Y0));
		check(`${entry}: no arrow while the page does not hold the mouse`, none.white < 40, JSON.stringify({ white: none.white }));

		await chrome.evaluate(FAKE_LOCK);
		await sleep(900);
		const held = await look('2-held', around(X0, Y0));
		const wh = held.box ? [held.box[2] - held.box[0] + 1, held.box[3] - held.box[1] + 1] : null;
		check(`${entry}: the page holds the mouse and the menu draws an arrow at its cursor`,
			held.white >= 60 && held.white <= 140 && wh && wh[0] >= 6 && wh[0] <= 14 && wh[1] >= 12 && wh[1] <= 20 && Math.abs(held.box[0] - X0) <= 4 && Math.abs(held.box[1] - Y0) <= 6,
			JSON.stringify({ white: held.white, box: held.box, at: [X0, Y0] }));

		// 200 right and 100 down, in steps, as the mouse gives it
		for (let i = 0; i < 10; i++) { await chrome.evaluate(MOVE(X0, Y0, -20, 10)); await sleep(120); }
		await sleep(600);
		const moved = await look('3-moved', around(X0 - 200, Y0 + 100));
		const dx = moved.box ? moved.box[0] - held.box[0] : null, dy = moved.box ? moved.box[1] - held.box[1] : null;
		check(`${entry}: the arrow moves with the movement the page gets (200 left and 100 down)`, moved.box && Math.abs(dx + 200) <= 4 && Math.abs(dy - 100) <= 4, JSON.stringify({ dx, dy, box: moved.box }));

		// the same place, from where the arrow stands, in the column of buttons: the menu lights the button under it (the arrow is where its cursor is)
		const columnX = Math.round(W * 0.2);
		const buttonY = Math.round(H * 0.5);
		await chrome.evaluate(MOVE(X0, Y0, columnX - (X0 - 200), buttonY - (Y0 + 100)));
		await sleep(900);
		const onButton = await look('4-on-a-button', around(columnX, buttonY));
		check(`${entry}: the button under the arrow is lit, which is how the menu shows where its cursor is`, onButton.yellow > 100 && none.yellow < 40, JSON.stringify({ yellowOnButton: onButton.yellow, yellowBefore: none.yellow, arrowBox: onButton.box }));

		await chrome.evaluate(FAKE_LET_GO);
		await sleep(900);
		const gone = await look('5-let-go', around(columnX, buttonY));
		check(`${entry}: the arrow is gone when the page lets go of the mouse`, gone.white < 40, JSON.stringify({ white: gone.white }));
	}
} finally {
	await chrome.close();
	await new Promise((resolve) => site.close(resolve));
}
console.log(failed ? '\nMISS: see above' : '\nthe menu draws an arrow of its own where its cursor is, while the page holds the mouse');
process.exit(failed ? 1 : 0);
