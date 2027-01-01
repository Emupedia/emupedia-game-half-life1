#!/usr/bin/env node
// A ONE-TIME check, not a routine test: how the game's own menu is lettered, on the real engine: the text it writes itself (the default) or the pictures of the game (Retail's data has
// the old pictures of the first Xash3D: gfx/shell/btns_main.bmp for the buttons and gfx/shell/head_*.bmp for the headings), and the Menu style option of the Menu appearance list in the game bar's Game section
// that chooses. It needs the game data (the game data folder, an argument) and a Chrome with a graphics card, so it is not part of `node --test`; run it again when
// wasm/recipe/patches/mainui-button-art.patch or mainui-menu-text.patch, or wasm/web/menu-look.js, change.
//
//   node wasm/menu-check.mjs --data=<the game data folder> [--docs=<folder to serve instead of docs/>] [--entry=hl1] [--keep=<folder for the pictures>]
//
// A Chrome with a window placed off the screen starts the entry (Retail by default, the only one whose data has the old pictures), opens the in-game menu with Escape and looks at it:
//   - the option: the game bar's Game section has Menu appearance, which lists Menu style, it starts at Fonts, and nothing is kept until it is changed;
//   - the pictures are whole at a Scale of 0.5x and 0.33x and back at 1x (the strip of pictures is made again with another zoom: every button was a corner of itself);
//   - it acts at once: Bitmaps, chosen in the game bar, changes what the open menu shows (many pixels of its column of buttons), and Fonts brings the first picture back;
//   - the headings follow: the Configuration screen (opened with a click on its button, as a player does) has another heading with the pictures than with the text;
//   - it is kept: the choice is in the shell's prefs (half-life.menulook);
//   with the text, which is to look like the pictures it replaces (wasm/recipe/patches/mainui-underline-heading.patch, wasm/web/menu-text.js):
//   - words: each button of the main menu is about as wide as its picture (0.7 to 1.35 times), which is how a button that says Options where the picture says Configuration is seen;
//   - underlines: the letter of each button's hotkey is underlined (a run of gold pixels about as wide as a letter, with nothing gold in the two rows above it);
//   - heading: the heading of Configuration is as big as the picture (at least 0.6 times as high, and 6% of the height of the window), as bright (half as many orange pixels), as wide
//     (within 15%), where it starts, as orange (the mean green within 20 levels), and with nothing drawn under it (no thin line of orange between it and the buttons);
//   - hover: a button is lit while the cursor is on it and not after it left, in the text and in the pictures (a text button stayed lit);
//   with the pictures:
//   - no line: the longest run of pure yellow pixels in the column of buttons. The strip's first palette colour is yellow, and the rows the menu cleared with it were drawn as a yellow line
//     the width of the button under every button (264 pixels at the first size); the bar is a run shorter than 100;
//   - drawn: the buttons are there (enough gold pixels in the column of buttons);
//   - Touch and Gamepad: the two buttons of Configuration that have pictures of their own are as wide as they are drawn (at least 60 and 100 pixels at the height of 813, scaled with
//     the height): they were squashed to half when the strip's pictures were zoomed and these were not;
//   - sharp: how sharp the buttons are, the mean step between neighbouring pixels of the gold lettering. It has no bar of its own, as it depends on the art and the window; it is printed
//     to be compared, and the pictures are kept with --keep, to be looked at.
// Exit code 1 on a MISS.

import { testProgress } from './progress.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from './serve.mjs';
import { launchChrome, sleep } from './shell/tools/lib/chrome.mjs';
import { KEEP_ENGINE } from './engine-hook.mjs';

const option = (name, fallback) => process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const data = option('data');
if (!data) {
	console.error('usage: node wasm/menu-check.mjs --data=<the game data folder> [--docs=<folder>] [--entry=hl1] [--keep=<folder>]');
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
	args: ['--disable-extensions', '--disable-component-update', '--disable-background-networking', '--window-position=-32000,0', '--window-size=1280,900', '--force-device-scale-factor=1', '--disable-features=CalculateNativeWinOcclusion', '--ignore-gpu-blocklist'],
});

// A picture of the screen, read in the page: `body` is a function of (image, pixels) -> result; the column of buttons is the left third from a third of the height down
const LOOK = (png, body) => `(async () => {
	const image = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = 'data:image/png;base64,${png}'; });
	const canvas = document.createElement('canvas');
	canvas.width = image.width; canvas.height = image.height;
	const g = canvas.getContext('2d', { willReadFrequently: true });
	g.drawImage(image, 0, 0);
	const pixels = g.getImageData(0, 0, image.width, image.height).data;
	return (${body})(image, pixels);
})()`;

// the column of buttons: the longest run of pure yellow, the gold pixels, and the mean step between neighbouring gold pixels
const COLUMN = `(image, data) => {
	const x1 = Math.floor(image.width * 0.34), y0 = Math.floor(image.height * 0.36), y1 = Math.floor(image.height * 0.97);
	const at = (x, y) => { const k = (y * image.width + x) * 4; return [data[k], data[k + 1], data[k + 2]]; };
	const isYellow = ([r, gr, b]) => r >= 240 && gr >= 235 && b <= 40;
	const isGold = ([r, gr, b]) => r >= 170 && gr >= 100 && gr <= 225 && b <= 70;
	let longest = 0, gold = 0, steps = 0, stepped = 0;
	for (let y = y0; y < y1; y++) {
		let run = 0;
		for (let x = 0; x < x1; x++) {
			const p = at(x, y);
			if (isYellow(p)) { run++; if (run > longest) longest = run; } else run = 0;
			if (isGold(p)) {
				gold++;
				if (x + 1 < x1) { const q = at(x + 1, y); steps += Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]); stepped++; }
			}
		}
	}
	return { size: [image.width, image.height], longestYellowRun: longest, goldPixels: gold, meanStep: stepped ? steps / stepped : 0 };
}`;

// the rows of gold text in the column of buttons: { top, bottom, left, right } of each
const BANDS = `(image, data) => {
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
}`;

// how many pixels of a region (fractions of the width and height) differ by more than 16 between two pictures of the screen
const DIFFER = (other, region) => `(image, data) => new Promise((resolve, reject) => {
	const second = new Image();
	second.onload = () => {
		const canvas = document.createElement('canvas');
		canvas.width = second.width; canvas.height = second.height;
		const g = canvas.getContext('2d', { willReadFrequently: true });
		g.drawImage(second, 0, 0);
		const b = g.getImageData(0, 0, second.width, second.height).data;
		if (second.width !== image.width || second.height !== image.height) return resolve({ sizes: [[image.width, image.height], [second.width, second.height]], differ: -1 });
		const [x0, y0, x1, y1] = ${JSON.stringify(region)}.map((f, i) => Math.floor(f * (i % 2 ? image.height : image.width)));
		let differ = 0;
		for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
			const k = (y * image.width + x) * 4;
			if (Math.max(Math.abs(data[k] - b[k]), Math.abs(data[k + 1] - b[k + 1]), Math.abs(data[k + 2] - b[k + 2])) > 16) differ++;
		}
		resolve({ differ });
	};
	second.onerror = reject;
	second.src = 'data:image/png;base64,${other}';
})`;

// for each band ({ top, bottom, left, right }) of gold text: whether there is a line under a letter of it, a run of gold pixels `min` wide in one row with nothing gold in the two rows above it
// (the underline of the hotkey is the only thing the text has that is flat, wide and set off from the letters by a gap)
const UNDERLINES = (bands, min) => `(image, data) => {
	const isGold = (x, y) => { const k = (y * image.width + x) * 4, r = data[k], g = data[k + 1], b = data[k + 2]; return r >= 170 && g >= 100 && g <= 235 && b <= 90; };
	return ${JSON.stringify(bands)}.map((band) => {
		for (let y = band.top + 2; y <= Math.min(band.bottom, image.height - 1); y++) {
			let run = 0;
			for (let x = band.left; x <= band.right + 1; x++) {
				if (x <= band.right && isGold(x, y) && !isGold(x, y - 1) && !isGold(x, y - 2)) run++;
				else { if (run >= ${min}) return { y: y - band.top, x: x - run - band.left, width: run }; run = 0; }
			}
		}
		return null;
	});
}`;

// the box of the orange and yellow of a heading, in the top of the screen (its minimize and close buttons are in the right corner, left out), and the mean green of those pixels: the
// heading of the pictures is orange, the yellow of the buttons is more green
const HEADING = `(image, data) => {
	let top = Infinity, bottom = -1, left = Infinity, right = -1, pixels = 0, green = 0;
	const y1 = Math.floor(image.height * 0.32), x1 = Math.floor(image.width * 0.85);
	for (let y = 0; y < y1; y++) for (let x = 0; x < x1; x++) {
		const k = (y * image.width + x) * 4;
		if (data[k] >= 150 && data[k + 1] >= 80 && data[k + 2] <= 110) { pixels++; green += data[k + 1]; if (y < top) top = y; if (y > bottom) bottom = y; if (x < left) left = x; if (x > right) right = x; }
	}
	return { height: bottom - top + 1, width: right - left + 1, left, pixels, green: pixels ? green / pixels : 0, size: [image.width, image.height] };
}`;

// the band between the heading and the first button, where nothing is drawn: the orange pixels in it (a thin line under some of the heading's letters was the filter at the edge of a magnified
// glyph blending in the next cell of the atlas)
const STRAY = `(image, data) => {
	let pixels = 0;
	const y0 = Math.floor(image.height * 0.275), y1 = Math.floor(image.height * 0.31), x0 = Math.floor(image.width * 0.1), x1 = Math.floor(image.width * 0.8);
	for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
		const k = (y * image.width + x) * 4;
		if (data[k] >= 45 && data[k] - data[k + 2] >= 28) pixels++;
	}
	return pixels;
}`;

const results = [];
let failed = false;
const progress = testProgress('menu');
const check = (name, ok, detail) => { progress.step(name); results.push(ok); if (!ok) failed = true; console.log(`${ok ? 'ok   ' : 'MISS '} ${name}  ${detail}`); };
const shot = async () => (await chrome.send('Page.captureScreenshot', { format: 'png' })).data;
const save = (name, png) => { if (keep) { fs.mkdirSync(keep, { recursive: true }); fs.writeFileSync(path.join(keep, `menu-${entry}-${name}.png`), Buffer.from(png, 'base64')); } };
// the Menu style select of the Menu appearance list of the game bar (Fonts: text, Bitmaps: pictures), as the settings panel acts on it
const lettering = (value) => chrome.evaluate(`(() => { const s = document.getElementById('menulook'); s.value = ${JSON.stringify(value)}; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
const command = (text) => chrome.evaluate(`__mod.ccall('Cmd_ExecuteString', null, ['string'], [${JSON.stringify(text)}])`);
const click = async (x, y) => {
	await chrome.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
	for (const type of ['mousePressed', 'mouseReleased']) await chrome.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
};
const escape = async () => { for (const type of ['rawKeyDown', 'keyUp']) await chrome.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 }); };

try {
	// Ask before closing the page is turned off before every load: with it on, a reload while the game runs waits for a question that nobody answers
	await chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: "try { localStorage.setItem('half-life.leave', '0'); } catch { /* storage blocked */ }" });
	await chrome.navigate(url);
	await chrome.waitFor(`document.querySelector('.menu button[data-id="${entry}"]')`, 30000, 'the menu');
	// (the engine's module, to type commands into)
	await chrome.evaluate(KEEP_ENGINE);
	await chrome.evaluate(`document.querySelector('.menu button[data-id="${entry}"]').click()`, { userGesture: true });
	await chrome.waitFor(`window.__mod && document.getElementById('canvas').width > 0 && /^[1-9]\\d* fps$/.test(document.getElementById('fps')?.textContent || '')`, 480000, `${entry} running`);
	await sleep(6000);

	// ---- the option, in the game bar's Game section
	const listed = await chrome.evaluate(`(async () => {
		const wait = (ms) => new Promise((r) => setTimeout(r, ms));
		const rows = () => [...document.querySelectorAll('#bar-panel .prow')].map((e) => [e.querySelector('.rl')?.textContent.trim(), e.querySelector('.rv')?.textContent.trim()]);
		document.querySelector('#b-settings').click();
		await wait(600);
		[...document.querySelectorAll('#bar-panel .prow')].find((e) => e.querySelector('.rl').textContent.trim() === 'Game').click();
		await wait(500);
		[...document.querySelectorAll('#bar-panel .prow')].find((e) => e.querySelector('.rl').textContent.trim() === 'Menu appearance').click();
		await wait(500);
		const found = rows().find(([label]) => label === 'Menu style') || null;
		document.querySelector('#b-settings').click();
		await wait(300);
		return { found, kept: localStorage.getItem('half-life.menulook') };
	})()`);
	check("the Game section's Menu appearance lists Menu style, and it starts at Fonts with nothing kept", listed.found?.[1] === 'Fonts' && listed.kept === null, JSON.stringify(listed));

	await chrome.evaluate(`document.getElementById('canvas').focus()`);
	await escape();
	await sleep(3000);

	// ---- it acts at once
	const asText = await shot();
	save('text', asText);
	await lettering('pictures');
	await sleep(1500);
	const asPictures = await shot();
	save('pictures', asPictures);
	const changed = await chrome.evaluate(LOOK(asText, DIFFER(asPictures, [0, 0.5, 0.34, 0.97])));
	check('Pictures changes what the open menu shows at once', changed.differ > 3000, `(${changed.differ} pixels of the column of buttons differ)`);
	await lettering('text');
	await sleep(1500);
	const textAgain = await shot();
	const back = await chrome.evaluate(LOOK(asText, DIFFER(textAgain, [0, 0.5, 0.34, 0.97])));
	check('Text brings the first picture of the menu back', back.differ < 200, `(${back.differ} pixels of the column of buttons differ)`);
	await lettering('pictures');
	await sleep(1000);
	check('the choice is kept in the prefs of the shell', await chrome.evaluate(`localStorage.getItem('half-life.menulook') === 'pictures'`), '');

	// ---- text is like the pictures: its words are as wide, and the letter of each hotkey is underlined
	const textBands = (await chrome.evaluate(LOOK(asText, BANDS))).bands, pictureBands = (await chrome.evaluate(LOOK(asPictures, BANDS))).bands;
	const widthOf = (band) => band.right - band.left + 1;
	const ratios = textBands.map((band, i) => (pictureBands[i] ? widthOf(band) / widthOf(pictureBands[i]) : 0));
	check("the text menu has as many buttons as the pictures", textBands.length === pictureBands.length && textBands.length >= 8, `(${textBands.length} against ${pictureBands.length})`);
	check("every button says what its picture says: its line is as wide (0.7 to 1.35 times)", ratios.every((ratio) => ratio >= 0.7 && ratio <= 1.35), `(${ratios.map((ratio) => ratio.toFixed(2)).join(" ")})`);
	const { height: screenHeight } = await chrome.evaluate(LOOK(asText, "(image) => ({ height: image.height })"));
	const minUnderline = Math.round(0.45 * 26 * screenHeight / 768);
	const underlined = await chrome.evaluate(LOOK(asText, UNDERLINES(textBands, minUnderline)));
	const without = underlined.map((line, i) => (line ? null : i)).filter((i) => i !== null);
	check("the letter of the hotkey of each button is underlined in the text menu", without.length === 0, `(no line under button ${without.join(", ") || "none"}; a line is ${minUnderline} pixels or wider; widths found ${underlined.map((line) => line?.width ?? 0).join(" ")})`);

	// ---- the glow of a button comes with the cursor and goes when it leaves, in the text as in the pictures (the text kept a button lit for as long as it was the last one the cursor had been on)
	const { size: screen, bands: mainBands } = await chrome.evaluate(LOOK(asText, BANDS));
	const parked = [Math.round(0.75 * screen[0]), Math.round(0.3 * screen[1])];
	const target = mainBands[1];
	const move = (x, y) => chrome.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
	const region = [(target.left - 30) / screen[0], (target.top - 20) / screen[1], (target.right + 30) / screen[0], (target.bottom + 20) / screen[1]];
	for (const look of ["text", "pictures"]) {
		await lettering(look);
		await move(...parked);
		await sleep(1500);
		const before = await shot();
		await move(Math.round((target.left + target.right) / 2), Math.round((target.top + target.bottom) / 2));
		await sleep(700);
		const over = await shot();
		save(`hover-${look}-over`, over);
		await move(...parked);
		await sleep(1500);
		const after = await shot();
		save(`hover-${look}-left`, after);
		const lit = (await chrome.evaluate(LOOK(before, DIFFER(over, region)))).differ;
		const stuck = (await chrome.evaluate(LOOK(before, DIFFER(after, region)))).differ;
		check(`${look}: a button is lit while the cursor is on it and not after it left`, lit > 150 && stuck < 0.25 * lit, `(${lit} pixels around the button differ while the cursor is on it, ${stuck} after it left)`);
	}
	await lettering("pictures");
	await sleep(1000);

	// ---- the pictures: the line, the buttons, the sharpness, at three sizes
	const { windowId } = await chrome.send('Browser.getWindowForTarget');
	for (const size of [null, [1000, 700], [1500, 1000]]) {
		if (size) {
			await chrome.send('Browser.setWindowBounds', { windowId, bounds: { width: size[0], height: size[1], windowState: 'normal' } });
			await sleep(4000);
		}
		const png = await shot();
		const seen = await chrome.evaluate(LOOK(png, COLUMN));
		const label = `${seen.size.join('x')}`;
		save(`pictures-${label}`, png);
		check(`no line under the buttons at ${label}`, seen.longestYellowRun < 100, `(the longest run of yellow is ${seen.longestYellowRun} pixels)`);
		check(`the buttons are drawn at ${label}`, seen.goldPixels > 1500, `(${seen.goldPixels} gold pixels in the column of buttons)`);
		console.log(`      sharp: the mean step between neighbouring gold pixels is ${seen.meanStep.toFixed(1)}`);
	}

	// ---- the pictures stay whole when the game is told to draw smaller, and when it is told to draw the whole window again (the Scale of the game bar: the engine takes another size, the menu
	// makes the strip of its pictures again with another zoom, and a button that kept the old picture drew a corner of it: the top left quarter of every button)
	const scaleTo = (value) => chrome.evaluate(`(() => { const s = document.getElementById('picturesize'); s.value = '${value}'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
	const shape = async (name) => {
		const png = await shot();
		save(`scale-${name}`, png);
		const seen = await chrome.evaluate(LOOK(png, BANDS));
		const first = seen.bands.slice(0, 3), mean = (of) => first.reduce((n, b) => n + of(b), 0) / Math.max(1, first.length);
		return { size: seen.size, bands: seen.bands.length, height: mean((b) => b.bottom - b.top + 1) / seen.size[1], width: mean((b) => b.right - b.left + 1) / seen.size[0] };
	};
	const whole = await shape('1x');
	for (const [value, name] of [['2', '0.5x'], ['3', '0.33x'], ['1', '1x again']]) {
		await scaleTo(value);
		await sleep(3000);
		const now = await shape(name.replace(' ', '-'));
		check(`the pictures of the buttons are whole at ${name}: as tall and as wide, for the size of the screen, as at 1x (within 30%)`,
			now.bands >= 6 && Math.abs(now.height / whole.height - 1) <= 0.3 && Math.abs(now.width / whole.width - 1) <= 0.3, `(${now.size.join('x')}: ${(now.height * 100).toFixed(1)}% tall and ${(now.width * 100).toFixed(1)}% wide of the screen against ${(whole.height * 100).toFixed(1)}% and ${(whole.width * 100).toFixed(1)}% at 1x; ${now.bands} bands)`);
	}

	// Configuration, opened as a player opens it: a click on its button in the main menu (the heading is then the name of that button, which the menu keeps). It is the fourth from the bottom
	// (under it: Save/load game, Multiplayer, Quit): counted from the top it moved when Console was put above Resume game, and the click opened Hazard course
	const main = await chrome.evaluate(LOOK(await shot(), BANDS));
	const configuration = main.bands.at(-4);
	await click(Math.round((configuration.left + configuration.right) / 2), Math.round((configuration.top + configuration.bottom) / 2));
	await sleep(3000);
	const optionsWithPictures = await shot();
	save('configuration-pictures', optionsWithPictures);
	// (what follows passed on the wrong screen, or compared nothing with nothing, when the click had not opened this one)
	const bigPicture = await chrome.evaluate(LOOK(optionsWithPictures, HEADING));
	check('the click opens Configuration: the picture of a heading is at the top', bigPicture.pixels > 500, `(${bigPicture.pixels} orange pixels there)`);
	const rows = await chrome.evaluate(LOOK(optionsWithPictures, BANDS));
	const scale = rows.size[1] / 813;
	const width = (band) => (band ? band.right - band.left + 1 : 0);
	// (Controls, Audio, Video, Touch, Gamepad, Update, Done: Controls is above the part that is looked at)
	const [touch, gamepad] = [rows.bands[2], rows.bands[3]];
	check('Touch is as wide as it is drawn', width(touch) >= 60 * scale, `(${width(touch)} pixels wide; at least ${Math.round(60 * scale)})`);
	check('Gamepad is as wide as it is drawn', width(gamepad) >= 100 * scale, `(${width(gamepad)} pixels wide; at least ${Math.round(100 * scale)})`);

	// ---- the headings follow
	await lettering('text');
	await sleep(1500);
	const optionsWithText = await shot();
	save('configuration-text', optionsWithText);
	const heading = await chrome.evaluate(LOOK(optionsWithPictures, DIFFER(optionsWithText, [0, 0.05, 0.75, 0.3])));
	check('the heading of Configuration is written as text, not the old picture', heading.differ > 2000, `(${heading.differ} pixels of the heading differ)`);
	const bigText = await chrome.evaluate(LOOK(optionsWithText, HEADING));
	check("the heading written as text is as big as the picture", bigText.height >= 0.6 * bigPicture.height && bigText.height >= 0.06 * bigText.size[1], `(${bigText.height} pixels high against ${bigPicture.height} of the picture)`);
	check("and as bright and blurred: as much orange as the picture", bigText.pixels >= 0.5 * bigPicture.pixels, `(${bigText.pixels} pixels against ${bigPicture.pixels})`);
	check("the heading is as wide as the picture (within 15%)", Math.abs(bigText.width / bigPicture.width - 1) <= 0.15, `(${bigText.width} pixels wide against ${bigPicture.width})`);
	check("and starts where the picture starts (within 3% of the width of the window)", Math.abs(bigText.left - bigPicture.left) <= 0.03 * bigText.size[0], `(from ${bigText.left} against ${bigPicture.left}, of ${bigText.size[0]})`);
	const strayText = await chrome.evaluate(LOOK(optionsWithText, STRAY));
	check('and nothing is drawn under it: no thin line of orange between the heading and the buttons', strayText < 20, `(${strayText} orange pixels in that band)`);
	check("and is as orange (the mean green of its pixels within 20 levels)", Math.abs(bigText.green - bigPicture.green) <= 20, `(${bigText.green.toFixed(0)} against ${bigPicture.green.toFixed(0)})`);

	console.log(failed ? '\nMISSED' : `\n${results.length} checks passed${keep ? `; the pictures are in ${keep}` : ''}`);
	await command('echo done');
} catch (error) {
	console.error(`check failed: ${error.message}`);
	failed = true;
} finally {
	await chrome.close();
	await new Promise((resolve) => site.close(resolve));
}
process.exit(failed ? 1 : 0);
