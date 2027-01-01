#!/usr/bin/env node
// A ONE-TIME check, not a routine test: the animated title and the HD background of the game's own menu, and the game bar's two options that switch them, on the real engine. Every entry of the
// page gets the pictures of both (animated-title.zip and hd-background.zip of the game data) and the gameinfo keys that turn them on (web/animated-title.js, web/hd-background.js); this
// starts each entry, opens the in-game menu with Escape and looks at it, then changes the options of the game bar's Game section as a player does. It needs the game data (the
// game data folder, an argument) and a Chrome with a graphics card, so it is not part of `node --test`; run it again when those files, the entries in web/games.js, web/menu-art.js
// or the menu library change.
//
// Opposing Force is not one of them: a mod's menu draws the mod's own pictures.
//
//   node wasm/menu-art-check.mjs --data=<the game data folder> [--docs=<folder to serve instead of docs/>] [--entries=hc,uplink,dayone,hl1] [--keep=<folder for the pictures>]
//
// Six pictures of the menu are taken 0.7 seconds apart, and for each entry:
//   - options: the Game section's Menu appearance lists HD backgrounds and Animated game title as switches, both On, with nothing kept until one is changed;
//   - title drawn: the white letters of the title are there (pure white pixels in the part of the screen between 14% and 32% of its height: the menu itself has none, its text is gold and grey);
//   - title alive: the top of the screen (the title's part) changes between the pictures, as its glow drifts and blinks (the pictures differ by more than 16 in at least 2000 pixels, in at
//     least 3 of the 5 comparisons with the first), and the bottom of the screen does not (the buttons stand still: at most 1500 pixels, the frame counter is in there);
//   - title off: with Animated game title Off the letters are gone (fewer than 200 white pixels) and nothing at the top moves (at most 200 pixels change between two pictures); On brings them back;
//   - background: with HD backgrounds Off the background of the bottom of the screen is another picture (at least 20000 pixels differ from the HD one) and On brings the HD one back (at most
//     1500 differ from the first picture);
//   - kept: both choices are in the shell's prefs (half-life.hdbackground, half-life.animatedtitle).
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
	console.error('usage: node wasm/menu-art-check.mjs --data=<the game data folder> [--docs=<folder>] [--entries=hc,uplink,dayone,hl1] [--keep=<folder>]');
	process.exit(2);
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const docs = path.resolve(option('docs', path.join(root, 'docs')));
const entries = option('entries', 'hc,uplink,dayone,hl1').split(',');
const keep = option('keep');

const site = createServer({ docs, data: path.resolve(data) });
await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${site.address().port}/emupedia-game-half-life1/`;
const chrome = await launchChrome({
	port: 9352, headless: false,
	// (a window that is off the screen can be taken for hidden: the page then draws nothing, and the engine never starts; the flags and bringToFront, below, keep it awake)
	args: ['--disable-extensions', '--disable-component-update', '--disable-background-networking', '--window-position=-32000,0', '--window-size=1280,900', '--force-device-scale-factor=1', '--disable-features=CalculateNativeWinOcclusion', '--ignore-gpu-blocklist',
		'--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'],
});

// pictures of the screen are read in the page: `body` is a function of (image, pixels) -> result
const LOOK = (png, body) => `(async () => {
	const image = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = 'data:image/png;base64,${png}'; });
	const canvas = document.createElement('canvas');
	canvas.width = image.width; canvas.height = image.height;
	const g = canvas.getContext('2d', { willReadFrequently: true });
	g.drawImage(image, 0, 0);
	const pixels = g.getImageData(0, 0, image.width, image.height).data;
	return (${body})(image, pixels);
})()`;

// pure white pixels between two fractions of the height
const WHITE = (from, to) => `(image, data) => {
	let white = 0;
	for (let y = Math.floor(image.height * ${from}); y < Math.floor(image.height * ${to}); y++) for (let x = 0; x < image.width; x++) {
		const k = (y * image.width + x) * 4;
		if (Math.min(data[k], data[k + 1], data[k + 2]) >= 225) white++;
	}
	return white;
}`;

// how many pixels between two fractions of the height differ by more than 16 from those of another picture
const DIFFER = (other, from, to) => `(image, data) => new Promise((resolve, reject) => {
	const second = new Image();
	second.onload = () => {
		const canvas = document.createElement('canvas');
		canvas.width = second.width; canvas.height = second.height;
		const g = canvas.getContext('2d', { willReadFrequently: true });
		g.drawImage(second, 0, 0);
		const b = g.getImageData(0, 0, second.width, second.height).data;
		if (second.width !== image.width || second.height !== image.height) return resolve(-1);
		let differ = 0;
		for (let y = Math.floor(image.height * ${from}); y < Math.floor(image.height * ${to}); y++) for (let x = 0; x < image.width; x++) {
			const k = (y * image.width + x) * 4;
			if (Math.max(Math.abs(data[k] - b[k]), Math.abs(data[k + 1] - b[k + 1]), Math.abs(data[k + 2] - b[k + 2])) > 16) differ++;
		}
		resolve(differ);
	};
	second.onerror = reject;
	second.src = 'data:image/png;base64,${other}';
})`;

let failed = false;
const progress = testProgress('menu-art');
const check = (name, ok, detail) => { progress.step(name); if (!ok) failed = true; console.log(`${ok ? 'ok   ' : 'MISS '} ${name}  ${detail}`); };
const shot = async () => (await chrome.send('Page.captureScreenshot', { format: 'png' })).data;
const save = (entry, name, png) => { if (keep) { fs.mkdirSync(keep, { recursive: true }); fs.writeFileSync(path.join(keep, `art-${entry}-${name}.png`), Buffer.from(png, 'base64')); } };
const escape = async () => { for (const type of ['rawKeyDown', 'keyUp']) await chrome.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 }); };
// an option of the game bar's Game section, as the settings panel acts on its select
// (the two options are switches, buttons of the settings model that the game bar clicks: one is clicked when it is not in the state asked for; a page without it does nothing, and what the check then sees is a MISS)
const choose = (id, value) => chrome.evaluate(`(() => { const b = document.getElementById(${JSON.stringify(id)}); if (b && (b.getAttribute('aria-pressed') === 'true') !== (${JSON.stringify(value)} === 'on')) b.click(); })()`);
const look = async (png, body) => chrome.evaluate(LOOK(png, body));
// two pictures 0.7 seconds apart: how many pixels of the top of the screen changed between them
const movement = async () => { const a = await shot(); await sleep(700); const b = await shot(); return { a, b, moved: await look(a, DIFFER(b, 0, 0.45)) }; };

try {
	for (const entry of entries) {
		// Ask before closing the page is turned off before every load: with it on, a reload while the game runs waits for a question that nobody answers
		await chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: "try { localStorage.setItem('half-life.leave', '0'); } catch { /* storage blocked */ }" });
		await chrome.navigate(url);
		await chrome.waitFor(`document.querySelector('.menu button[data-id="${entry}"]')`, 30000, 'the menu');
		// nothing kept: the choices of the entry before are forgotten (the page has read them already, and starts at On, as with nothing kept)
		await chrome.evaluate(`['half-life.hdbackground', 'half-life.animatedtitle'].forEach((key) => localStorage.removeItem(key))`);
		await chrome.evaluate(`document.querySelector('.menu button[data-id="${entry}"]').click()`, { userGesture: true });
		const awake = setInterval(() => chrome.send('Page.bringToFront').catch(() => {}), 3000);
		try {
			await chrome.waitFor(`document.getElementById('canvas') && document.getElementById('canvas').width > 0 && /^[1-9]\\d* fps$/.test(document.getElementById('fps')?.textContent || '')`, 480000, `${entry} running`);
		} finally {
			clearInterval(awake);
		}
		await sleep(6000);

		// ---- the options, in the game bar's Game section
		const listed = await chrome.evaluate(`(async () => {
			const wait = (ms) => new Promise((r) => setTimeout(r, ms));
			const rows = () => [...document.querySelectorAll('#bar-panel .prow')].map((e) => [e.querySelector('.rl')?.textContent.trim(), e.getAttribute('role') === 'menuitemcheckbox' ? (e.getAttribute('aria-checked') === 'true' ? 'On' : 'Off') : e.querySelector('.rv')?.textContent.trim(), e.getAttribute('role')]);
			document.querySelector('#b-settings').click();
			await wait(600);
			[...document.querySelectorAll('#bar-panel .prow')].find((e) => e.querySelector('.rl').textContent.trim() === 'Game').click();
			await wait(500);
			[...document.querySelectorAll('#bar-panel .prow')].find((e) => e.querySelector('.rl').textContent.trim() === 'Menu appearance').click();
			await wait(500);
			const found = rows().filter(([label]) => label === 'HD backgrounds' || label === 'Animated game title');
			document.querySelector('#b-settings').click();
			await wait(300);
			return { found, kept: [localStorage.getItem('half-life.hdbackground'), localStorage.getItem('half-life.animatedtitle')] };
		})()`);
		check(`${entry}: the Menu appearance of the Game section lists HD backgrounds and Animated game title as switches, both On, with nothing kept`, JSON.stringify(listed.found) === JSON.stringify([['HD backgrounds', 'On', 'menuitemcheckbox'], ['Animated game title', 'On', 'menuitemcheckbox']]) && listed.kept.every((v) => v === null), JSON.stringify(listed));

		await escape();
		await sleep(1500);

		// ---- the title
		const frames = [];
		for (let i = 0; i < 6; i++) { frames.push(await shot()); save(entry, `menu-${i}`, frames[i]); await sleep(700); }
		const white = await look(frames[0], WHITE(0.14, 0.32));
		check(`${entry}: the letters of the title are drawn`, white >= 1500, `${white} white pixels`);

		const top = [], bottom = [];
		for (let i = 1; i < frames.length; i++) {
			top.push(await look(frames[0], DIFFER(frames[i], 0, 0.45)));
			bottom.push(await look(frames[0], DIFFER(frames[i], 0.55, 1)));
		}
		check(`${entry}: the title moves`, top.filter((n) => n >= 2000).length >= 3, `top of the screen, pixels changed against the first picture: ${top.join(' ')}`);
		check(`${entry}: the buttons stand still`, Math.max(...bottom) <= 1500, `bottom of the screen: ${bottom.join(' ')}`);

		// ---- Animated title Off, then On
		await choose('animatedtitle', 'off');
		await sleep(1500);
		const off = await movement();
		save(entry, 'title-off', off.a);
		const whiteOff = await look(off.a, WHITE(0.14, 0.32));
		check(`${entry}: with Animated game title Off the letters are gone and nothing at the top moves`, whiteOff < 200 && off.moved <= 200, `${whiteOff} white pixels, ${off.moved} pixels changed`);
		await choose('animatedtitle', 'on');
		await sleep(1500);
		const on = await shot();
		save(entry, 'title-on-again', on);
		const whiteOn = await look(on, WHITE(0.14, 0.32));
		check(`${entry}: with Animated game title On again the letters are back`, whiteOn >= 1500, `${whiteOn} white pixels`);

		// ---- HD background Off, then On
		await choose('hdbackground', 'off');
		await sleep(1500);
		const won = await shot();
		save(entry, 'background-off', won);
		const differs = await look(frames[0], DIFFER(won, 0.55, 1));
		check(`${entry}: with HD backgrounds Off the background is another picture`, differs >= 20000, `${differs} pixels of the bottom of the screen differ from the HD one`);
		await choose('hdbackground', 'on');
		await sleep(1500);
		const hd = await shot();
		save(entry, 'background-on-again', hd);
		const same = await look(frames[0], DIFFER(hd, 0.55, 1));
		check(`${entry}: with HD backgrounds On again the HD picture is back`, same <= 1500, `${same} pixels of the bottom of the screen differ from the first picture`);

		// ---- kept
		const kept = await chrome.evaluate(`[localStorage.getItem('half-life.hdbackground'), localStorage.getItem('half-life.animatedtitle')]`);
		check(`${entry}: both choices are kept in the shell's prefs`, kept[0] === 'on' && kept[1] === 'on', JSON.stringify(kept));
	}
} finally {
	await chrome.close();
	site.close();
}
console.log(failed ? '\nMISS: see above' : '\nevery entry draws the HD background and the animated title, and the options switch them');
process.exit(failed ? 1 : 0);
