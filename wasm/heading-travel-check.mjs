#!/usr/bin/env node
// A ONE-TIME check, not a routine test: the heading of a screen of the engine's menu while the button that opened it turns into it (and while it goes back into the button), on the real engine.
// It needs the game data (the game data folder, an argument) and a Chrome with a graphics card, so it is not part of `node --test`; run it again when
// wasm/recipe/patches/mainui-banner-travel.patch, the menu's text or its pictures change.
//
//   node wasm/heading-travel-check.mjs --data=<the game data folder> [--docs=<folder to serve instead of docs/>] [--entry=hl1] [--keep=<folder for the frames>]
//
// The engine moves the name of the button to the place of the heading in 200 ms (CMenuFramework::DrawAnimation: the heading is drawn at a rectangle between the button's and its own) while the
// screen is drawn fading in or out. The screen's own heading is part of it, and was drawn at its place from the first frame: two headings, one that travelled and one that was already there.
// The frames of the page (the screencast of Chrome) are read, the engine's menu open (Escape), the pointer on Configuration, then a click on it and, after the screen is up, Escape:
//   - there is a heading, settled: a picture of the screen taken once it is up;
//   - no frame of the way there or back has more than 1.1 times as much as that (a heading drawn twice, where it is, is 1.2 to 1.7 times, also when it is for one frame only), in the pictures and in the text.
// A frame is placed before or after the Escape by the time it was drawn, not by the time it arrived, which is later on a busy computer.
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
	console.error('usage: node wasm/heading-travel-check.mjs --data=<the game data folder> [--docs=<folder>] [--entry=hl1] [--keep=<folder>]');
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
	port: 9385, headless: false,
	args: ['--disable-extensions', '--disable-component-update', '--disable-background-networking', '--window-position=-32000,0', '--window-size=1280,900', '--force-device-scale-factor=1', '--ignore-gpu-blocklist',
		'--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'],
});

let failed = false;
const progress = testProgress('heading-travel');
const check = (name, ok, detail) => { progress.step(name); if (!ok) failed = true; console.log(`${ok ? 'ok   ' : 'MISS '} ${name}  ${detail}`); };

// the screencast: every frame the page paints, with when it came
const frames = [];
chrome.onEvent((e) => {
	if (e.method !== 'Page.screencastFrame') return;
	frames.push({ at: e.params.metadata.timestamp * 1000, data: e.params.data });
	chrome.send('Page.screencastFrameAck', { sessionId: e.params.sessionId }).catch(() => {});
});

// the orange (the colour of the headings and the buttons) in the box where the heading of a screen is (72, 72, 736 x 128 units of the menu's 1024 x 768), frame by frame
const ANALYSE = (list) => `(async () => {
	const out = [];
	for (const b64 of ${JSON.stringify(list)}) {
		const image = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = 'data:image/jpeg;base64,' + b64; });
		const c = document.createElement('canvas'); c.width = image.width; c.height = image.height;
		const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(image, 0, 0);
		const d = g.getImageData(0, 0, image.width, image.height).data, w = image.width, h = image.height, s = h / 768;
		let n = 0;
		for (let y = Math.floor(76 * s); y < Math.min(h, Math.floor(212 * s)); y++) for (let x = Math.floor(76 * s); x < Math.min(w, Math.floor(860 * s)); x++) {
			const k = (y * w + x) * 4;
			if (d[k] >= 150 && d[k + 1] >= 70 && d[k + 1] <= 215 && d[k + 2] <= 90 && d[k] > d[k + 1] + 25) n++;
		}
		out.push(n);
	}
	return out;
})()`;
const key = async (name, code, vk) => { for (const type of ['rawKeyDown', 'keyUp']) await chrome.send('Input.dispatchKeyEvent', { type, key: name, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }); };
const mouse = (type, x, y, extra = {}) => chrome.send('Input.dispatchMouseEvent', { type, x, y, ...extra });

// one run of a button turning into a heading and back, as a player does it; answers the counts of the frames after the click, and after Escape
async function travel(look) {
	await chrome.evaluate(`(() => { const s = document.getElementById('menulook'); s.value = '${look}'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
	await sleep(1500);
	await mouse('mouseMoved', 200, 549);
	await sleep(700);
	frames.length = 0;
	await chrome.send('Page.startScreencast', { format: 'jpeg', quality: 80, everyNthFrame: 1 });
	await sleep(300);
	const clicked = Date.now();
	await mouse('mousePressed', 200, 549, { button: 'left', buttons: 1, clickCount: 1 });
	await mouse('mouseReleased', 200, 549, { button: 'left', buttons: 0, clickCount: 1 });
	await sleep(1200);
	const still = (await chrome.send('Page.captureScreenshot', { format: 'jpeg', quality: 80 })).data;
	const opened = Date.now();
	await key('Escape', 'Escape', 27);
	await sleep(1200);
	await chrome.send('Page.stopScreencast');
	await mouse('mouseMoved', 900, 120);
	const all = frames.slice();
	if (keep) {
		fs.mkdirSync(keep, { recursive: true });
		all.forEach((f, i) => fs.writeFileSync(path.join(keep, `travel-${look}-${String(i).padStart(3, '0')}.jpg`), Buffer.from(f.data, 'base64')));
	}
	const [settled, ...counts] = await chrome.evaluate(ANALYSE([still, ...all.map((f) => f.data)]));
	const tagged = all.map((f, i) => ({ ms: f.at - clicked, n: counts[i] }));
	return { settled, opening: tagged.filter((f) => f.ms >= 0 && f.ms <= opened - clicked), closing: tagged.filter((f) => f.ms > opened - clicked) };
}

try {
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
	await key('Escape', 'Escape', 27);
	await sleep(3500);

	for (const look of ['text', 'pictures']) {
		const run = await travel(look);
		const label = look === 'text' ? 'text' : 'pictures';
		const settled = run.settled;
		const peak = Math.max(0, ...run.opening.map((f) => f.n));
		check(`${label}: the screen has a heading, settled`, settled > 3000, `(${settled} orange pixels where it is)`);
		check(`${label}, opening: the heading is never more than 1.1 times what it is settled (it is not drawn twice while it travels)`, run.opening.length > 0 && peak <= 1.1 * settled, `(${peak} at most, against ${settled}: ${(peak / settled).toFixed(2)} times)`);
		const closing = run.closing.map((f) => f.n);
		const closingPeak = Math.max(0, ...closing.slice(0, 40));
		check(`${label}, closing: the heading is not drawn twice while it goes back into the button`, closing.length > 0 && closingPeak <= 1.1 * settled, `(${closingPeak} at most, against ${settled}: ${(closingPeak / settled).toFixed(2)} times)`);
	}
} catch (error) {
	console.error(`check failed: ${error.message}`);
	failed = true;
} finally {
	await chrome.close();
	await new Promise((resolve) => site.close(resolve));
}
console.log(failed ? '\nMISSED' : '\nthe heading is drawn once while a button turns into it, and while it turns back');
process.exit(failed ? 1 : 0);
