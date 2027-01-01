#!/usr/bin/env node
// A ONE-TIME check, not a routine test: the buttons of the engine's main menu and of its Configuration screen, on the real engine (recipe/patches/mainui-no-previews.patch, mainui-no-update.patch). It needs the game data (the game data folder,
// an argument) and a Chrome with a graphics card, so it is not part of `node --test`; run it again when the menu library or the layout of its main menu changes.
//
//   node wasm/main-menu-check.mjs --data=<the game data folder> [--docs=<folder to serve instead of docs/>] [--entries=hl1] [--keep=<folder for the pictures>] [--expect=8] [--expect-config=6]
//
// For each entry, with its in-game menu open (Escape), the picture of the screen is read in the column of the buttons (x from 112 to 362 units of the menu's 1024 x 768) for rows of the buttons'
// orange (the pictures' colour of an unlit button), and the rows are written down with the unit they are at. The main menu is laid out from the bottom up: Quit has a row, and the buttons above it are
// each 49 units higher; the row above Quit was Previews', a button that did nothing in this build.
//   - the last row is Quit's, in the row that Previews had (a button's lettering begins 10 units under the top of its row: the row of Previews is at 646 units, its lettering at 656, and Quit's
//     was at 695 and 705; the library without the patch has one button more and the last one's lettering at 705);
//   - nothing is drawn under it, in the column of the buttons, down to the bottom of the screen (where Quit was);
//   - the number of buttons is --expect (the default 8 for Half-Life with a game running: Console (the page allows the console), Resume Game, New Game, Hazard Course, Configuration, Save/Load Game, Multiplayer, Quit; the menu has no Custom Game button where the engine cannot start itself again);
//   - Configuration, opened with a click on its button as a player opens it, has --expect-config buttons (the default 6: Controls, Audio, Video, Touch, Gamepad, Done; it had Update, which asks to check the
//     Internet for updates, between Gamepad and Done).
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
	console.error('usage: node wasm/main-menu-check.mjs --data=<the game data folder> [--docs=<folder>] [--entries=hl1] [--keep=<folder>] [--expect=8] [--expect-config=6]');
	process.exit(2);
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const docs = path.resolve(option('docs', path.join(root, 'docs')));
const entries = option('entries', 'hl1').split(',');
const keep = option('keep');
const expect = Number(option('expect', '8'));
const expectConfig = Number(option('expect-config', '6'));

const site = createServer({ docs, data: path.resolve(data) });
await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${site.address().port}/emupedia-game-half-life1/`;
const chrome = await launchChrome({
	port: 9387, headless: false,
	args: ['--disable-extensions', '--disable-component-update', '--disable-background-networking', '--window-position=-32000,0', '--window-size=1280,900', '--force-device-scale-factor=1', '--ignore-gpu-blocklist',
		'--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'],
});

let failed = false;
const progress = testProgress('main-menu');
const check = (name, ok, detail) => { progress.step(name); if (!ok) failed = true; console.log(`${ok ? 'ok   ' : 'MISS '} ${name}  ${detail}`); };

// the rows of orange in the column of the buttons: each row of the picture counts its orange pixels, and the runs of rows that have enough of them are the buttons (the unit is of the menu's 768)
const ROWS = (png) => `(async () => {
	const image = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = 'data:image/png;base64,${png}'; });
	const canvas = document.createElement('canvas');
	canvas.width = image.width; canvas.height = image.height;
	const g = canvas.getContext('2d', { willReadFrequently: true });
	g.drawImage(image, 0, 0);
	const w = image.width, h = image.height, d = g.getImageData(0, 0, w, h).data;
	const s = Math.min(h / 768, w / 1024), yoff = (h - 768 * s) / 2;
	const x0 = Math.floor(72 * s), x1 = Math.floor(362 * s);
	const counts = [];
	for (let y = 0; y < h; y++) {
		let n = 0;
		for (let x = x0; x < x1; x++) { const k = (y * w + x) * 4; if (d[k] >= 150 && d[k + 1] >= 70 && d[k + 1] <= 215 && d[k + 2] <= 90 && d[k] > d[k + 1] + 25) n++; }
		counts.push(n);
	}
	const runs = [];
	let start = -1, last = -1;
	for (let y = 0; y <= h; y++) {
		if (y < h && counts[y] >= 4) { if (start < 0) start = y; last = y; }
		else if (start >= 0 && y - last > 6) { runs.push([start, last]); start = -1; }
	}
	// a button's text is about 26 units tall: the runs that are shorter than 10 units are not buttons
	const buttons = runs.filter(([a, b]) => b - a >= 10 * s).map(([a, b]) => ({ top: Math.round((a - yoff) / s), bottom: Math.round((b - yoff) / s) })).filter((b) => b.top >= 225);   // (under the heading of a screen: Configuration has a big one, in orange, over its buttons)
	return { size: [w, h], scale: s, yoff, buttons };
})()`;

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
		// the pointer where no button is, so that none is lit (a lit button is yellow, not orange)
		await chrome.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1200, y: 120 });
		await sleep(1200);
		const png = (await chrome.send('Page.captureScreenshot', { format: 'png' })).data;
		if (keep) { fs.mkdirSync(keep, { recursive: true }); fs.writeFileSync(path.join(keep, `main-menu-${entry}.png`), Buffer.from(png, 'base64')); }
		const found = await chrome.evaluate(ROWS(png));
		const tops = found.buttons.map((b) => b.top);
		console.log(`      ${entry}: buttons at ${JSON.stringify(tops)} units (${found.size.join(' x ')} pixels)`);
		const last = found.buttons[found.buttons.length - 1];
		check(`${entry}: ${expect} buttons`, found.buttons.length === expect, `(${found.buttons.length}: ${JSON.stringify(tops)})`);
		check(`${entry}: the last button, Quit, is in the row that Previews had (its lettering at 656 units; with Previews it was at 705)`, !!last && Math.abs(last.top - 656) <= 8, `(its lettering begins at ${last?.top})`);
		check(`${entry}: nothing under it, where Quit was with Previews above it`, !!last && last.top < 690, `(the last row of orange begins at ${last?.top} units)`);
		// Configuration: the fourth button from the bottom of the in-game menu (under it: Save/Load, Multiplayer, Quit), clicked as a player does
		const configuration = found.buttons[found.buttons.length - 4];
		const x = Math.round(180 * found.scale), y = Math.round(found.yoff + ((configuration.top + configuration.bottom) / 2) * found.scale);
		await chrome.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
		for (const type of ['mousePressed', 'mouseReleased']) await chrome.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 });
		await sleep(2500);
		await chrome.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1200, y: 120 });
		await sleep(1200);
		const configPng = (await chrome.send('Page.captureScreenshot', { format: 'png' })).data;
		if (keep) fs.writeFileSync(path.join(keep, `main-menu-${entry}-configuration.png`), Buffer.from(configPng, 'base64'));
		const config = await chrome.evaluate(ROWS(configPng));
		console.log(`      ${entry} Configuration: buttons at ${JSON.stringify(config.buttons.map((b) => b.top))} units`);
		check(`${entry}: Configuration has ${expectConfig} buttons (Controls, Audio, Video, Touch, Gamepad, Done: no Update)`, config.buttons.length === expectConfig, `(${config.buttons.length}: ${JSON.stringify(config.buttons.map((b) => b.top))})`);
	}
} catch (error) {
	console.error(`check failed: ${error.message}`);
	failed = true;
} finally {
	await chrome.close();
	await new Promise((resolve) => site.close(resolve));
}
console.log(failed ? '\nMISS: see above' : '\nthe main menu has no Previews button: its last button is Quit, in the row Previews had');
process.exit(failed ? 1 : 0);
