#!/usr/bin/env node
// A ONE-TIME check, not a routine test: the animated title of the game's own menu, on the real engine. Every entry of the page gets the pictures of the title (animated-title.zip of the game
// data) and the gameinfo key that turns it on (web/animated-title.js); this starts each entry, opens the in-game menu with Escape and looks at the top of it. It needs the game data
// (the emupedia-data-halflife1 folder, an argument) and a Chrome with a graphics card, so it is not part of `node --test`; run it again when web/animated-title.js, the entries in web/games.js
// or the menu library change.
//
//   node wasm/title-check.mjs --data=<the emupedia-data-halflife1 folder> [--docs=<folder to serve instead of docs/>] [--entries=hc,uplink,dayone,hl1] [--keep=<folder for the pictures>]
//
// Six pictures of the menu are taken 0.7 seconds apart, and for each entry:
//   - drawn: the white letters of the title are there (pure white pixels in the part of the screen between 14% and 32% of its height: the menu itself has none, its text is gold and grey);
//   - alive: the top of the screen (the title's part) changes between the pictures, as its glow drifts and blinks (the pictures differ by more than 16 in at least 2000 pixels, in at least
//     3 of the 5 comparisons with the first), and the bottom of the screen does not (the buttons stand still: at most 1500 pixels, the frame counter is in there).
// Exit code 1 on a MISS.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from './serve.mjs';
import { launchChrome, sleep } from './shell/tools/lib/chrome.mjs';

const option = (name, fallback) => process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const data = option('data');
if (!data) {
	console.error('usage: node wasm/title-check.mjs --data=<the emupedia-data-halflife1 folder> [--docs=<folder>] [--entries=hc,uplink,dayone,hl1] [--keep=<folder>]');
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
	args: ['--window-position=-32000,0', '--window-size=1280,900', '--force-device-scale-factor=1', '--disable-features=CalculateNativeWinOcclusion', '--ignore-gpu-blocklist'],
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
const check = (name, ok, detail) => { if (!ok) failed = true; console.log(`${ok ? 'ok   ' : 'MISS '} ${name}  ${detail}`); };
const shot = async () => (await chrome.send('Page.captureScreenshot', { format: 'png' })).data;
const save = (entry, name, png) => { if (keep) { fs.mkdirSync(keep, { recursive: true }); fs.writeFileSync(path.join(keep, `title-${entry}-${name}.png`), Buffer.from(png, 'base64')); } };
const escape = async () => { for (const type of ['rawKeyDown', 'keyUp']) await chrome.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 }); };

try {
	for (const entry of entries) {
		await chrome.navigate(url);
		await chrome.waitFor(`document.querySelector('.menu button[data-id="${entry}"]')`, 30000, 'the menu');
		await chrome.evaluate(`document.querySelector('.menu button[data-id="${entry}"]').click()`, { userGesture: true });
		await chrome.waitFor(`document.getElementById('canvas') && document.getElementById('canvas').width > 0 && /^[1-9]\\d* fps$/.test(document.getElementById('fps')?.textContent || '')`, 480000, `${entry} running`);
		await sleep(6000);
		await escape();
		await sleep(1500);

		const frames = [];
		for (let i = 0; i < 6; i++) { frames.push(await shot()); save(entry, `menu-${i}`, frames[i]); await sleep(700); }
		const white = await chrome.evaluate(LOOK(frames[0], WHITE(0.14, 0.32)));
		check(`${entry}: the letters of the title are drawn`, white >= 1500, `${white} white pixels`);

		const top = [], bottom = [];
		for (let i = 1; i < frames.length; i++) {
			top.push(await chrome.evaluate(LOOK(frames[0], DIFFER(frames[i], 0, 0.45))));
			bottom.push(await chrome.evaluate(LOOK(frames[0], DIFFER(frames[i], 0.55, 1))));
		}
		check(`${entry}: the title moves`, top.filter((n) => n >= 2000).length >= 3, `top of the screen, pixels changed against the first picture: ${top.join(' ')}`);
		check(`${entry}: the buttons stand still`, Math.max(...bottom) <= 1500, `bottom of the screen: ${bottom.join(' ')}`);
	}
} finally {
	await chrome.close();
	site.close();
}
console.log(failed ? '\nMISS: see above' : '\nevery entry draws the animated title');
process.exit(failed ? 1 : 0);
