#!/usr/bin/env node
// A ONE-TIME measurement, not a routine test: what resizing the window costs the page on the real engine. It needs the game data (the game data folder, an
// argument: Hazard Course is started from it) and a Chrome with a graphics card, so it is not part of `node --test`; run it again when the engine's menu (wasm/recipe/patches/
// mainui-font-blur.patch) or wasm/web/resize-guard.js change.
//
//   node wasm/resize-check.mjs --data=<the game data folder> [--docs=<folder to serve instead of docs/>] [--out=<json file>]
//
// Why it matters: the engine's menu builds all its fonts again, in the game too, whenever the screen's height has moved by more than a tenth of 768 pixels since the last time, and
// that blocked the page's main thread for 0.3 to 2 s at each new size, so that dragging the edge of the window froze the game every few steps.
//
// A Chrome with a visible window placed off the screen starts Hazard Course. It is resized to five sizes the engine has not had, one after the other, and for each one it prints how
// long it took until the canvas matched the frame and the long tasks (50 ms or more) of the page's main thread. Then the edge of the window is dragged, 25 steps 40 ms apart: it
// prints how many times the engine's canvas changed size (the page holds the resizes back until the window is quiet, see resize-guard.js) and the sum of the long tasks.
// Last, the window is made fullscreen (F11) for a moment, on the screen: the canvas has to be the whole frame and the frame the whole window, before the engine has taken the new size
// (its old picture is stretched) and after.
// The bar: no single resize blocks the page for more than 500 ms, a drag changes the canvas at most twice, and the fullscreen picture fills the screen. Exit code 1 on a MISS.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from './serve.mjs';
import { launchChrome, sleep } from './shell/tools/lib/chrome.mjs';

const option = (name, fallback) => process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const data = option('data');
if (!data) {
	console.error('usage: node wasm/resize-check.mjs --data=<the game data folder> [--docs=<folder>] [--out=<json>]');
	process.exit(2);
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const docs = path.resolve(option('docs', path.join(root, 'docs')));
const out = option('out');

const BAR = { single: 500, dragChanges: 2 };
const SIZES = [[1920, 1080], [1000, 700], [1600, 900], [1100, 640], [1500, 1000]];

const site = createServer({ docs, data: path.resolve(data) });
await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${site.address().port}/emupedia-game-half-life1/`;
const chrome = await launchChrome({
	port: 9347, headless: false,
	args: ['--disable-extensions', '--disable-component-update', '--disable-background-networking', '--window-position=-32000,0', '--window-size=1280,900', '--force-device-scale-factor=1', '--disable-features=CalculateNativeWinOcclusion', '--ignore-gpu-blocklist'],
});

// true when the engine's canvas is the size of the frame it is in
const MATCHED = `(() => { const f = document.getElementById('frame'), c = document.getElementById('canvas'); return Math.abs(c.width - f.clientWidth * devicePixelRatio) <= 1 && Math.abs(c.height - f.clientHeight * devicePixelRatio) <= 1; })()`;

const rows = [];
let failed = false;
try {
	// Ask before closing the page is turned off before every load: with it on, a reload while the game runs waits for a question that nobody answers
	await chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: "try { localStorage.setItem('half-life.leave', '0'); } catch { /* storage blocked */ }" });
	await chrome.navigate(url);
	await chrome.waitFor(`document.querySelector('.menu button[data-id]')`, 30000, 'the menu');
	await chrome.evaluate(`document.querySelector('.menu button[data-id]').click()`, { userGesture: true });
	await chrome.waitFor(`document.getElementById('canvas').width > 0 && /^[1-9]\\d* fps$/.test(document.getElementById('fps')?.textContent || '')`, 240000, 'Hazard Course running');
	await sleep(5000);
	const gpu = await chrome.evaluate(`(() => { const gl = document.createElement('canvas').getContext('webgl2'); const e = gl && gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unknown'; })()`);
	console.log(`graphics: ${gpu}\ngame running; resizing\n`);

	await chrome.evaluate(`(() => {
		const canvas = document.getElementById('canvas');
		window.__longs = [];
		window.__changes = 0;
		let last = [canvas.width, canvas.height];
		const watch = () => { if (canvas.width !== last[0] || canvas.height !== last[1]) { last = [canvas.width, canvas.height]; window.__changes++; } requestAnimationFrame(watch); };
		requestAnimationFrame(watch);
		new PerformanceObserver((list) => { for (const e of list.getEntries()) window.__longs.push(Math.round(e.duration)); }).observe({ entryTypes: ['longtask'] });
	})()`);
	const { windowId } = await chrome.send('Browser.getWindowForTarget');
	const bounds = (width, height) => chrome.send('Browser.setWindowBounds', { windowId, bounds: { width, height, windowState: 'normal' } });
	const settle = async () => {
		for (let i = 0; i < 400; i++) {
			await sleep(50);
			if (await chrome.evaluate(MATCHED)) return;
		}
	};

	console.log('size        settled after   long tasks (ms)');
	for (const [width, height] of SIZES) {
		await chrome.evaluate('window.__longs.length = 0');
		const started = Date.now();
		await bounds(width, height);
		await settle();
		const settled = Date.now() - started;
		await sleep(1000);
		const longs = await chrome.evaluate('window.__longs.slice()');
		const longest = Math.max(0, ...longs);
		const verdict = longest <= BAR.single ? 'PASS' : 'MISS';
		if (verdict === 'MISS') failed = true;
		rows.push({ kind: 'size', size: `${width}x${height}`, settled, longs, longest, verdict });
		console.log(`${`${width}x${height}`.padEnd(12)}${`${settled} ms`.padEnd(16)}${(longs.join(' ') || '-').padEnd(18)}${verdict}`);
	}

	// a drag of the edge of the window: 25 steps 40 ms apart
	await bounds(1280, 900);
	await settle();
	await sleep(1500);
	await chrome.evaluate('window.__longs.length = 0; window.__changes = 0');
	const started = Date.now();
	for (let i = 1; i <= 25; i++) {
		await bounds(Math.round(1280 + (1900 - 1280) * i / 25), Math.round(900 + (1000 - 900) * i / 25));
		await sleep(40);
	}
	await settle();
	const settled = Date.now() - started;
	await sleep(1500);
	const changes = await chrome.evaluate('window.__changes'), longs = await chrome.evaluate('window.__longs.slice()');
	const verdict = changes <= BAR.dragChanges ? 'PASS' : 'MISS';
	if (verdict === 'MISS') failed = true;
	rows.push({ kind: 'drag', settled, changes, longs, sum: longs.reduce((a, b) => a + b, 0), verdict });
	console.log(`\na drag of 25 steps: settled after ${settled} ms, the canvas changed size ${changes} times, long tasks ${longs.join(' ') || '-'} (${longs.reduce((a, b) => a + b, 0)} ms)  ${verdict}`);

	// the window itself fullscreen (F11): brought onto the screen for a moment, as a window that is off it has no screen to fill. The game's canvas has to be the frame and the frame the
	// whole window, at once (the engine has not taken the size yet, and its old picture is stretched) and when the engine has it.
	await chrome.send('Browser.setWindowBounds', { windowId, bounds: { left: 0, top: 0, width: 1280, height: 900, windowState: 'normal' } });
	await settle();
	await sleep(1500);
	const LAYOUT = `(() => { const r = (e) => { const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; };
		const f = document.getElementById('frame'), c = document.getElementById('canvas'); return { window: [innerWidth, innerHeight], frame: r(f), canvas: r(c), buffer: [c.width, c.height] }; })()`;
	await chrome.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'fullscreen' } });
	await sleep(150);
	const early = await chrome.evaluate(LAYOUT);
	await sleep(1800);
	const late = await chrome.evaluate(LAYOUT);
	await chrome.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } });
	await sleep(500);
	await chrome.send('Browser.setWindowBounds', { windowId, bounds: { left: -32000, top: 0, width: 1280, height: 900, windowState: 'normal' } });
	const fills = (l) => JSON.stringify(l.canvas) === JSON.stringify(l.frame) && l.frame[2] === l.window[0] && l.frame[3] === l.window[1];
	const fullVerdict = fills(early) && fills(late) && late.buffer[0] === late.window[0] && late.buffer[1] === late.window[1] ? 'PASS' : 'MISS';
	if (fullVerdict === 'MISS') failed = true;
	rows.push({ kind: 'fullscreen', early, late, verdict: fullVerdict });
	console.log(`fullscreen: the canvas is the frame, ${early.window.join('x')}, at once (${early.canvas.join(',')}) and with the engine's size (${late.canvas.join(',')}, buffer ${late.buffer.join('x')})  ${fullVerdict}`);
	console.log(failed ? '\nMISSED the bar' : '\nevery resize is under the bar');
	if (out) fs.writeFileSync(out, `${JSON.stringify({ gpu, bar: BAR, rows }, null, 2)}\n`);
} catch (error) {
	console.error(`measurement failed: ${error.message}`);
	failed = true;
} finally {
	await chrome.close();
	await new Promise((resolve) => site.close(resolve));
}
process.exit(failed ? 1 : 0);
