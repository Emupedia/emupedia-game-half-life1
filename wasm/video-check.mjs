#!/usr/bin/env node
// A ONE-TIME check, not a routine test: the game bar's Video, Sound and About sections of Half-Life as they are laid out like Raptor's, on the real engine: the Renderer it shows, the Frame rate it
// gives the engine, the Aspect ratio and Widescreen filler, its own Brightness and Gamma, the Sound rows with their icons, and About with the icon of the game. It needs the game data (the
// game data folder, an argument) and a Chrome with a graphics card, so it is not part of `node --test`; run it again when web/shell-config.js, the shell (wasm/shell) or the engine's
// menu change.
//
//   node wasm/video-check.mjs --data=<the game data folder> [--docs=<folder to serve instead of docs/>] [--entries=hl1] [--keep=<folder for the pictures>]
//
// For each entry, started with nothing kept:
//   - Video lists Renderer (WebGL 2, which cannot be opened), Frame rate (Display rate), Aspect ratio (Stretch to fill), Scale (1x, with the resolution it gives: "1x (1264x625)"), Scaler (Pixelated), Effects, Brightness and
//     Gamma, in that order;
//   - Scale: each label says the resolution it gives, and it is the size of the engine's canvas once the engine has taken that Scale (the page's device pixel ratio is in it: --dpr=1.5 tries another);
//   - Game lists Menu appearance (which opens Menu style, HD backgrounds and Animated game title) and Saved Data;
//   - Sound lists Master, Music, Sound FX and Suit voice, each with its icon; the About list has About Half-Life (the lambda) and About Emupedia, each with an icon, and About Half-Life has the icon of the game
//     loaded, its name and four paragraphs;
//   - Frame rate: at 30 fps the engine draws between 22 and 38 pictures a second (counted by the draw calls of its WebGL context), at the display rate more than 40; both are kept, and the counter
//     of the game bar shows the same (it counts the pictures the game draws, not the ticks of the browser: 144 on a screen of 144 whatever the limit);
//   - Aspect ratio 4:3: the canvas is 4:3 in the middle of the window (its box), and the engine has been told: its own picture is 4:3 as well; Stretch to fill gives the window back;
//   - Widescreen filler: with a shape there is a video of the canvas under it, and the bars are not black (a mean brightness over 6 where the game draws nothing), with Stretch to fill there is none;
//   - Brightness and Gamma: the engine's cvars follow the sliders (the world, with the menu closed and the game paused, gets lighter with Brightness at 100 than at 0, and with Gamma at 100 than at 0: a higher gamma lifts the dark parts);
//   - the same two numbers in the game's own Video options screen (menu_vidoptions), both ways: its sliders follow the game bar's (their orange thumbs are further right at 100 than at 0), and the game's
//     Gamma slider, dragged with the mouse, moves the game bar's slider and the row of its open Video list while the button is still down, and they agree with the engine's cvar (Wasm_CvarValue);
//   - the same for the three volumes, Sound FX, Music and Suit voice, in the game's own Audio screen (menu_audio): its sliders follow the game bar's, and each of its sliders, dragged, moves the
//     game bar's slider (and, for Suit voice, the row of its open Sound list) while the button is still down, and they agree with the engine's cvars (volume, MP3Volume, suitvolume).
// Exit code 1 on a MISS.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from './serve.mjs';
import { launchChrome, sleep } from './shell/tools/lib/chrome.mjs';

const option = (name, fallback) => process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const data = option('data');
if (!data) {
	console.error('usage: node wasm/video-check.mjs --data=<the game data folder> [--docs=<folder>] [--entries=hl1] [--keep=<folder>]');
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
	port: 9368, headless: false,
	args: ['--disable-extensions', '--disable-component-update', '--disable-background-networking', '--window-position=-32000,0', '--window-size=1280,900', `--force-device-scale-factor=${option('dpr', '1')}`, '--ignore-gpu-blocklist',
		'--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'],
});

let failed = false;
const check = (name, ok, detail) => { if (!ok) failed = true; console.log(`${ok ? 'ok   ' : 'MISS '} ${name}  ${detail}`); };
const shot = async () => (await chrome.send('Page.captureScreenshot', { format: 'png' })).data;
const save = (entry, name, png) => { if (keep) { fs.mkdirSync(keep, { recursive: true }); fs.writeFileSync(path.join(keep, `video-${entry}-${name}.png`), Buffer.from(png, 'base64')); } };

// the panel, as a player uses it: rows by their labels
const PANEL = `
	const wait = (ms) => new Promise((r) => setTimeout(r, ms));
	const rowsOf = () => [...document.querySelectorAll('#bar-panel .prow, #bar-panel .prange')].filter((e) => !e.classList.contains('back')).map((e) => ({ label: (e.querySelector('.rl') || e).textContent.trim(), value: e.querySelector('.rv')?.textContent.trim() ?? '', disabled: e.getAttribute('aria-disabled') === 'true', icon: !!e.querySelector('.ico svg') }));
	const open = async (label) => { const row = [...document.querySelectorAll('#bar-panel .prow')].find((e) => e.querySelector('.rl')?.textContent.trim() === label); if (!row) throw new Error('no row ' + label); row.click(); await wait(500); };
	const back = async () => { document.querySelector('#bar-panel .prow.back').click(); await wait(500); };
	const panel = async () => { if (!document.querySelector('#bar-panel .prow')) { document.querySelector('#b-settings').click(); await wait(600); } };
`;
// the mean brightness of a part of a picture of the screen, by fractions of its width and height
const MEAN = (png, x0, y0, x1, y1) => chrome.evaluate(`(async () => {
	const image = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = 'data:image/png;base64,${png}'; });
	const c = document.createElement('canvas'); c.width = image.width; c.height = image.height;
	const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(image, 0, 0);
	const [a, b, w, h] = [Math.floor(image.width * ${x0}), Math.floor(image.height * ${y0}), Math.floor(image.width * (${x1} - ${x0})), Math.floor(image.height * (${y1} - ${y0}))];
	const d = g.getImageData(a, b, w, h).data;
	let sum = 0; for (let k = 0; k < d.length; k += 4) sum += (d[k] + d[k + 1] + d[k + 2]) / 3;
	return sum / (d.length / 4);
})()`);
// the orange thumbs of the sliders of a screen of the game in a picture of the screen, in the part of it that area has, [left, top, right, bottom] as fractions of its width and height (the
// Video options have theirs in the left third, between a quarter and a half of the height, the Gamma slider above the Brightness one: the default; the Audio screen has three one under the
// other, in its middle and lower part, the Sound effects slider on top): [{ x, y, height, n }], x and y as fractions of the picture's width and height, y the top row of the thumb, from the top down
const THUMBS = (png, area = [0, 0.25, 0.3, 0.5]) => chrome.evaluate(`(async () => {
	const image = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = 'data:image/png;base64,${png}'; });
	const c = document.createElement('canvas'); c.width = image.width; c.height = image.height;
	const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(image, 0, 0);
	const [a0, b0, a1, b1] = ${JSON.stringify(area)};
	const W = image.width, H = image.height, x0 = Math.floor(W * a0), w = Math.floor(W * (a1 - a0)), y0 = Math.floor(H * b0), h = Math.floor(H * (b1 - b0));
	const d = g.getImageData(x0, y0, w, h).data;
	const rows = new Map();
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
		const k = (y * w + x) * 4;
		if (d[k] > 190 && d[k + 1] > 90 && d[k + 1] < 215 && d[k + 2] < 80) { const r = rows.get(y) || { n: 0, sx: 0 }; r.n++; r.sx += x; rows.set(y, r); }
	}
	const groups = [];
	for (const y of [...rows.keys()].sort((a, b) => a - b)) { const last = groups.at(-1); if (last && y - last.at(-1) <= 3) last.push(y); else groups.push([y]); }
	return groups.map((ys) => { let n = 0, sx = 0; for (const y of ys) { n += rows.get(y).n; sx += rows.get(y).sx; } return { x: (x0 + sx / n) / W, y: (y0 + ys[0]) / H, height: ys.length, n }; }).filter((t) => t.n > 30);
})()`);
// how many pictures the engine draws a second: the ticks of the page in which its WebGL context was drawn on
const DRAWN = async (seconds = 3) => {
	const a = await chrome.evaluate('window.__drawTicks');
	await sleep(seconds * 1000);
	return ((await chrome.evaluate('window.__drawTicks')) - a) / seconds;
};
const command = (text) => chrome.evaluate(`__mod.ccall('Cmd_ExecuteString', null, ['string'], [${JSON.stringify(text)}])`);
const CHOOSE = (id, value) => chrome.evaluate(`(async () => { const s = document.getElementById(${JSON.stringify(id)}); s.value = ${JSON.stringify(value)}; s.dispatchEvent(new Event('change', { bubbles: true })); await new Promise((r) => setTimeout(r, 1500)); })()`);
const SLIDE = (id, value) => chrome.evaluate(`(async () => { const s = document.getElementById(${JSON.stringify(id)}); s.value = ${JSON.stringify(String(value))}; s.dispatchEvent(new Event('input', { bubbles: true })); await new Promise((r) => setTimeout(r, 1500)); })()`);

try {
	for (const entry of entries) {
		await chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { window.__drawTicks = 0; let flag = false; for (const P of [WebGL2RenderingContext.prototype, WebGLRenderingContext.prototype]) for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements']) { const f = P[name]; if (f) P[name] = function () { flag = true; return f.apply(this, arguments); }; } const tick = () => { if (flag) { window.__drawTicks++; flag = false; } requestAnimationFrame(tick); }; requestAnimationFrame(tick); try { localStorage.setItem('half-life.leave', '0'); localStorage.setItem('hl1-intro-seen', '1'); } catch {} })();` });
		await chrome.navigate(url);
		await chrome.waitFor(`document.querySelector('.menu button[data-id="${entry}"]')`, 30000, 'the menu');
		await chrome.evaluate(`(() => { const orig = globalThis.Xash3D; globalThis.Xash3D = (o) => { const f = o.onRuntimeInitialized; o.onRuntimeInitialized = function () { window.__mod = this; return f.call(this); }; return orig(o); }; })()`);
		await chrome.evaluate(`['aspect', 'wide', 'framerate', 'picturesize'].forEach((key) => localStorage.removeItem('half-life.' + key))`);
		await chrome.evaluate(`document.querySelector('.menu button[data-id="${entry}"]').click()`, { userGesture: true });
		const awake = setInterval(() => chrome.send('Page.bringToFront').catch(() => {}), 3000);
		try {
			await chrome.waitFor(`window.__mod && document.getElementById('canvas') && document.getElementById('canvas').width > 0 && /^[1-9]\\d* fps$/.test(document.getElementById('fps')?.textContent || '')`, 480000, `${entry} running`);
		} finally {
			clearInterval(awake);
		}
		await sleep(6000);
		// the engine's own menu is open (Escape), and a short while later it is drawing it
		await chrome.evaluate(`document.getElementById('canvas').focus()`);
		for (const type of ['rawKeyDown', 'keyUp']) await chrome.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
		await sleep(3000);

		// ---- the lists
		const video = await chrome.evaluate(`(async () => { ${PANEL} await panel(); await open('Video'); const rows = rowsOf(); await back(); return rows; })()`);
		const labels = video.map((r) => r.label);
		const byLabel = (label) => video.find((r) => r.label === label);
		check(`${entry}: Video lists Renderer, Frame rate, Aspect ratio, Scale, Scaler, Effects, Brightness, Gamma and Performance mode, in Raptor's order`,
			JSON.stringify(labels) === JSON.stringify(['Renderer', 'Frame rate', 'Aspect ratio', 'Scale', 'Scaler', 'Effects', 'Brightness', 'Gamma', 'Performance mode']), JSON.stringify(labels));
		// (the display rate says the rate of the screen in its name once the game has run for a second or two: Display rate (144 fps), as Raptor's list says it)
		check(`${entry}: the Renderer says WebGL 2 and cannot be opened; the rest start where the engine does, and the Frame rate is the display rate, with the rate of the screen`,
			byLabel('Renderer')?.value === 'WebGL 2' && byLabel('Renderer').disabled && /^Display rate \(\d+ fps\)$/.test(byLabel('Frame rate')?.value) && byLabel('Aspect ratio')?.value === 'Stretch to fill' && /^1x \(\d+×\d+\)$/.test(byLabel('Scale')?.value)
			&& byLabel('Brightness')?.value === '0%' && byLabel('Gamma')?.value === '58%', JSON.stringify(video.map((r) => [r.label, r.value, r.disabled])));
		// the choices of the lists that Raptor's has too, in its order: the slowest frame rate first and the display rate last, Stretch to fill last, Scale from 1x down
		const choices = await chrome.evaluate(`(async () => { ${PANEL}
			const out = {};
			await open('Video');
			for (const label of ['Frame rate', 'Aspect ratio', 'Scale']) { await open(label); out[label] = [...document.querySelectorAll('#bar-panel .prow.opt')].map((e) => e.querySelector('.rl').textContent.trim()); await back(); }
			await back();
			return out;
		})()`);
		check(`${entry}: the Frame rate list goes from 30 fps to the display rate, Aspect ratio ends with Stretch to fill, and Scale is 1x, 0.5x, 0.33x, 0.25x`,
			/^30 fps,45 fps,60 fps,90 fps,120 fps,Display rate \(\d+ fps\)$/.test(choices['Frame rate'].join(','))
			&& JSON.stringify(choices['Aspect ratio']) === JSON.stringify(['4:3 (original)', '16:10', '16:9', '21:9', 'Stretch to fill']) && JSON.stringify(choices.Scale.map((label) => label.replace(/ \(\d+×\d+\)$/, ''))) === JSON.stringify(['1x', '0.5x', '0.33x', '0.25x']) && choices.Scale.every((label) => /\(\d+×\d+\)$/.test(label)), JSON.stringify(choices));
		// each Scale label says the resolution it gives, and that is the size of the engine's own canvas once the engine has taken the Scale
		const sizes = await chrome.evaluate(`(async () => {
			const wait = (ms) => new Promise((r) => setTimeout(r, ms));
			const select = document.getElementById('picturesize'), canvas = document.getElementById('canvas'), out = [];
			const pick = async (value) => { select.value = value; select.dispatchEvent(new Event('change', { bubbles: true })); await wait(1500); };
			for (const value of ['1', '2', '3', '4', '1']) {
				await pick(value);
				const label = [...select.options].find((o) => o.value === value).textContent, m = /\\((\\d+)\\u00d7(\\d+)\\)$/.exec(label);
				out.push({ value, label, said: m ? [Number(m[1]), Number(m[2])] : null, canvas: [canvas.width, canvas.height], dpr: window.devicePixelRatio });
			}
			return out;
		})()`);
		check(`${entry}: each Scale label says the resolution of the engine's canvas at that Scale (1x, 0.5x, 0.33x, 0.25x and back to 1x)`,
			sizes.length === 5 && sizes.every((r, i) => r.said && Math.abs(r.said[0] - r.canvas[0]) <= (i === 0 ? 1 : 0) && Math.abs(r.said[1] - r.canvas[1]) <= (i === 0 ? 1 : 0)), JSON.stringify(sizes));   // (the first 1x is the engine's own size, as nothing has been asked of it: with a fractional window it can be a pixel more than what is asked)
		// the Game section has Menu appearance, which opens Menu style (Fonts, the start) and the switches of the HD backgrounds and the animated game title, both On
		const ingame = await chrome.evaluate(`(async () => { ${PANEL} await open('Game'); const rows = rowsOf(); await open('Menu appearance'); const inside = rowsOf(); await back(); await back(); return { rows, inside }; })()`);
		check(`${entry}: Game has Menu appearance, which lists Menu style (Fonts), HD backgrounds and Animated game title`,
			ingame.rows.some((r) => r.label === 'Menu appearance') && !ingame.rows.some((r) => ['Menu style', 'HD backgrounds', 'Animated game title'].includes(r.label))
			&& JSON.stringify(ingame.inside.map((r) => r.label)) === JSON.stringify(['Menu style', 'HD backgrounds', 'Animated game title']) && ingame.inside[0].value === 'Fonts', JSON.stringify(ingame));   // (the two switches say On or Off by their state, which menu-art-check.mjs looks at)
		// the Game section has Saved Data as Raptor's has, which opens the saved games and Export data, Import data and Forget data
		const game = await chrome.evaluate(`(async () => { ${PANEL} await open('Game'); const rows = rowsOf(); await open('Saved Data'); const saved = rowsOf(); await back(); await back(); return { rows, saved }; })()`);
		check(`${entry}: Game has Saved Data, which opens Export data, Import data and Forget data after the saved games`,
			game.rows.some((r) => r.label === 'Saved Data' && /^(no saved games|\d+ saved games?)$/.test(r.value) && r.icon) && ['Export data', 'Import data…', 'Forget data'].every((label) => game.saved.some((r) => r.label === label)) && !game.rows.some((r) => r.label === 'Export data'),
			JSON.stringify(game));
		const sound = await chrome.evaluate(`(async () => { ${PANEL} await open('Sound'); const rows = rowsOf(); await back(); return rows; })()`);
		check(`${entry}: Sound lists Master, Music and Sound FX, as Raptor's does, and the Suit voice of the game's own Audio screen, each with its icon`,
			JSON.stringify(sound.map((r) => r.label)) === JSON.stringify(['Master', 'Music', 'Sound FX', 'Suit voice']) && sound.every((r) => r.icon), JSON.stringify(sound.map((r) => [r.label, r.value, r.icon])));
		// the rows that have a button in the game bar have its drawing: Aspect ratio (Video) and Master (Sound; the speaker without the waves crossing it out)
		const drawings = await chrome.evaluate(`(async () => { ${PANEL}
			const drawn = (svg) => svg.innerHTML.replace(/<g class="ic-off">.*?<\\/g>/, '').replace(/<\\/?g[^>]*>/g, '');
			const row = (label) => [...document.querySelectorAll('#bar-panel .prow, #bar-panel .prange')].find((e) => e.querySelector('.rl')?.textContent.trim() === label);
			const out = [['Aspect ratio', 'b-aspect', 'Video'], ['Master', 'b-sound', 'Sound']];
			const same = [];
			for (const [label, id, section] of out) { await open(section); same.push([label, drawn(row(label).querySelector('.ico svg')) === drawn(document.querySelector('#' + id + ' svg'))]); await back(); }
			return same;
		})()`);
		check(`${entry}: the Aspect ratio and Master rows have the drawing of their buttons in the game bar`, drawings.every(([, same]) => same), JSON.stringify(drawings));
		const aboutList = await chrome.evaluate(`(async () => { ${PANEL} await open('About'); return rowsOf(); })()`);
		save(entry, 'about-list', await shot());
		await chrome.evaluate(`(async () => { ${PANEL} await open('About Half-Life'); })()`);
		check(`${entry}: the About list has About Half-Life and About Emupedia, each with an icon`, JSON.stringify(aboutList.map((r) => r.label)) === JSON.stringify(['About Half-Life', 'About Emupedia']) && aboutList.every((r) => r.icon), JSON.stringify(aboutList.map((r) => [r.label, r.icon])));
		await sleep(500);
		const about = await chrome.evaluate(`(async () => {
			const block = document.querySelector('#bar-panel .about-block');
			const logo = block?.querySelector('img.about-logo');
			if (logo) await logo.decode().catch(() => {});
			return { name: block?.querySelector('h3')?.textContent, paragraphs: block ? block.querySelectorAll('p').length : 0, logo: !!logo && logo.naturalWidth > 0, header: document.querySelector('#bar-panel .prow.back .rl')?.textContent.trim() };
		})()`);
		save(entry, 'about', await shot());
		check(`${entry}: About Half-Life has the icon of the game, its name and four paragraphs`, about.name === 'Half-Life' && about.logo && about.paragraphs === 4 && about.header === 'About Half-Life', JSON.stringify(about));
		await chrome.evaluate(`(async () => { ${PANEL} await back(); await back(); await open('Video'); })()`);

		// ---- the Frame rate
		const counter = async () => parseInt(await chrome.evaluate(`document.getElementById('fps').textContent`), 10);
		const display = await DRAWN();
		const counterDisplay = await counter();
		await CHOOSE('smooth', '30');
		const thirty = await DRAWN();
		await sleep(1200);
		const counterThirty = await counter();
		const kept30 = await chrome.evaluate(`localStorage.getItem('half-life.framerate')`);
		await CHOOSE('smooth', '0');
		const again = await DRAWN();
		check(`${entry}: at 30 fps the engine draws about 30 pictures a second, at the display rate more, and the choice is kept`, thirty >= 22 && thirty <= 38 && display > 40 && again > 40 && kept30 === '30',
			`(display rate ${display.toFixed(1)}, 30 fps ${thirty.toFixed(1)}, display rate again ${again.toFixed(1)}; kept ${kept30})`);
		check(`${entry}: the counter of the game bar shows the pictures the game draws: about 30 at 30 fps, and more at the display rate`, counterThirty >= 22 && counterThirty <= 38 && counterDisplay > 40, `(counter ${counterDisplay} at the display rate, ${counterThirty} at 30 fps)`);

		// ---- the Aspect ratio and the filler
		const state = () => chrome.evaluate(`(() => { const c = document.getElementById('canvas'), r = c.getBoundingClientRect(), f = document.getElementById('frame'); return { box: [Math.round(r.width), Math.round(r.height)], backing: [c.width, c.height], frame: [f.clientWidth, f.clientHeight], filler: !!f.querySelector('video.filler'), fillerWidth: f.querySelector('video.filler')?.videoWidth ?? 0 }; })()`);
		await CHOOSE('shape', '4:3');
		await sleep(2500);
		const shaped = await state();
		save(entry, 'aspect-4-3', await shot());
		const near = (a, b, tolerance) => Math.abs(a - b) <= tolerance;
		check(`${entry}: Aspect ratio 4:3 puts the canvas at 4:3 in the middle of the window, and the engine draws at that shape`,
			near(shaped.box[0] / shaped.box[1], 4 / 3, 0.01) && near(shaped.backing[0] / shaped.backing[1], 4 / 3, 0.03) && shaped.box[0] < shaped.frame[0], JSON.stringify(shaped));
		await chrome.evaluate(`document.getElementById('b-wide').click()`);
		await sleep(2500);
		const filled = await state();
		const withFiller = await shot();
		save(entry, 'filler-on', withFiller);
		const bars = await MEAN(withFiller, 0, 0.1, 0.06, 0.6);                       // (the left bar, where the game draws nothing)
		check(`${entry}: Widescreen filler puts a video of the game under the canvas, and the bars are not black`, filled.filler && filled.fillerWidth > 0 && bars > 6, `(a video ${filled.fillerWidth} wide, the bar's mean brightness ${bars.toFixed(1)})`);
		await chrome.evaluate(`document.getElementById('b-wide').click()`);
		await CHOOSE('shape', 'fill');
		await sleep(2500);
		const whole = await state();
		check(`${entry}: Stretch to fill gives the window back, and takes the filler away`, near(whole.box[0], whole.frame[0], 1) && near(whole.box[1], whole.frame[1], 1) && !whole.filler && near(whole.backing[0] / whole.backing[1], whole.frame[0] / whole.frame[1], 0.03),
			JSON.stringify(whole));

		// ---- Brightness and Gamma: they light the world, not the pictures of the menu, so the menu is closed (a click on its Resume game) and the game paused, which keeps the lighting the same in every picture
		await chrome.evaluate(`document.querySelector('#b-settings').click()`);
		const at = await chrome.evaluate('({ width: window.innerWidth, height: window.innerHeight })');
		const [x, y] = [Math.round(0.16 * at.width), Math.round(0.42 * at.height)];                  // (Resume game, the first button of the menu)
		await chrome.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
		for (const type of ['mousePressed', 'mouseReleased']) await chrome.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
		await sleep(2500);
		await command('pause');
		await sleep(1500);
		save(entry, 'world', await shot());
		await SLIDE('brightness', 0);
		await SLIDE('gamma', 58);
		const base = await MEAN(await shot(), 0, 0.55, 0.45, 0.95);
		await SLIDE('brightness', 100);
		const bright = await MEAN(await shot(), 0, 0.55, 0.45, 0.95);
		save(entry, 'brightness-100', await shot());
		await SLIDE('brightness', 0);
		await SLIDE('gamma', 0);
		const lowGamma = await MEAN(await shot(), 0, 0.55, 0.45, 0.95);
		await SLIDE('gamma', 100);
		const highGamma = await MEAN(await shot(), 0, 0.55, 0.45, 0.95);
		await SLIDE('gamma', 58);
		check(`${entry}: Brightness and Gamma are the engine's own: the world is lighter at Brightness 100 than at 0, and at Gamma 100 than at Gamma 0`, bright > base * 1.2 && highGamma > lowGamma * 1.2,
			`(brightness 0: ${base.toFixed(1)}, 100: ${bright.toFixed(1)}; gamma 0: ${lowGamma.toFixed(1)}, 100: ${highGamma.toFixed(1)})`);

		// ---- the same two numbers in the game's own Video options screen (menu_vidoptions), both ways: its sliders have an orange thumb on a grey bar, up in its left third
		await command('pause');                                                                      // (the game runs again)
		await chrome.evaluate(`document.getElementById('canvas').focus()`);
		for (const type of ['rawKeyDown', 'keyUp']) await chrome.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
		await sleep(1500);
		await command('menu_vidoptions');
		await sleep(2500);
		await SLIDE('gamma', 0);
		await SLIDE('brightness', 0);
		const low = await THUMBS(await shot());
		await SLIDE('gamma', 100);
		await SLIDE('brightness', 100);
		const high = await THUMBS(await shot());
		save(entry, 'vidoptions-100', await shot());
		check(`${entry}: the sliders of the game's Video options follow the game bar's: Gamma and Brightness at 100 have their thumbs to the right of where they are at 0`,
			low.length === 2 && high.length === 2 && high[0].x - low[0].x > 0.08 && high[1].x - low[1].x > 0.08, JSON.stringify({ low, high }));
		// the other way: a thumb of the game's screen is dragged with the mouse, and the game bar's slider moves while it is held, and so does the row of its open Video list
		await SLIDE('gamma', 20);
		await SLIDE('brightness', 20);
		await chrome.evaluate(`(async () => { ${PANEL} await panel(); await open('Video'); })()`);
		const [grab] = await THUMBS(await shot());                                                    // (the thumb of Gamma, the upper one)
		const size = await chrome.evaluate('({ width: window.innerWidth, height: window.innerHeight })');
		const [gx, gy] = [Math.round(grab.x * size.width), Math.round((grab.y * size.height) + grab.height / 2)];
		const gammaOf = () => chrome.evaluate(`({ model: Number(document.getElementById('gamma').value), row: Number([...document.querySelectorAll('#bar-panel .prange')].find((r) => r.querySelector('.rl').textContent.trim() === 'Gamma').querySelector('input').value) })`);
		const before = await gammaOf();
		await chrome.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: gx, y: gy });
		await chrome.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: gx, y: gy, button: 'left', buttons: 1, clickCount: 1 });
		for (let step = 1; step <= 6; step++) {
			await chrome.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: gx + Math.round(step * 0.012 * size.width), y: gy, button: 'left', buttons: 1 });
			await sleep(150);
		}
		await sleep(300);
		const held = await gammaOf();                                                                  // (the button is still down)
		save(entry, 'vidoptions-drag', await shot());
		await chrome.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: gx + Math.round(0.072 * size.width), y: gy, button: 'left', buttons: 0, clickCount: 1 });
		await sleep(400);
		const after = await gammaOf();
		const cvar = await chrome.evaluate(`__mod.ccall('Wasm_CvarValue', 'number', ['string'], ['gamma'])`);
		check(`${entry}: the game bar's Gamma slider, and its row in the open Video list, move while the game's own slider is dragged, and agree with the engine`,
			held.model > before.model + 15 && held.row > before.row + 15 && Math.abs(held.row - held.model) <= 1 && Math.abs(after.model - Math.round(((cvar - 1.8) / 1.2) * 100)) <= 1,
			`(before ${JSON.stringify(before)}, held ${JSON.stringify(held)}, let go ${JSON.stringify(after)}, the engine's gamma ${cvar.toFixed(3)})`);
		await chrome.evaluate(`(async () => { ${PANEL} const bar = document.querySelector('#bar-panel'); if (!bar.getBoundingClientRect().width) { document.querySelector('#b-settings').click(); await wait(600); } await open('Video'); })()`);
		await sleep(400);
		save(entry, 'video-list', await shot());                                                       // (the Brightness and Gamma sliders, one under the other)
		await chrome.evaluate(`(async () => { ${PANEL} await back(); })()`);
		await SLIDE('gamma', 58);
		await SLIDE('brightness', 0);

		// ---- the three volumes in the game's own Audio screen (menu_audio), both ways, as the two above are in its Video options: its sliders have an orange thumb on a grey bar, the Sound effects
		// one on top, then Music, then Suit voice (the game bar's Sound FX, Music and Suit voice), in the middle of the screen. The settings panel is closed for the pictures: it covers the right of
		// the screen, and its highlighted row is as orange as a thumb is
		const AUDIO = [0.2, 0.3, 1, 0.58];
		const VOLUMES = [['sfx', 'volume', 'Sound FX', 70], ['music', 'MP3Volume', 'Music', 100], ['suit', 'suitvolume', 'Suit voice', 25]];
		if (await chrome.evaluate(`document.querySelector('#bar-panel').getBoundingClientRect().width > 0`)) await chrome.evaluate(`document.querySelector('#b-settings').click()`);
		await command('menu_audio');
		await sleep(2500);
		for (const [id] of VOLUMES) await SLIDE(`vol-${id}`, 0);
		const quiet = await THUMBS(await shot(), AUDIO);
		for (const [id] of VOLUMES) await SLIDE(`vol-${id}`, 100);
		const loud = await THUMBS(await shot(), AUDIO);
		save(entry, 'audio-100', await shot());
		check(`${entry}: the sliders of the game's Audio screen follow the game bar's: Sound FX, Music and Suit voice at 100 have their thumbs to the right of where they are at 0`,
			quiet.length === 3 && loud.length === 3 && [0, 1, 2].every((i) => loud[i].x - quiet[i].x > 0.08), JSON.stringify({ quiet, loud }));
		// the other way, for each of them: its thumb is dragged with the mouse, and the game bar's slider moves while it is held (and the engine agrees)
		for (const [id] of VOLUMES) await SLIDE(`vol-${id}`, 20);
		const grabs = (await THUMBS(await shot(), AUDIO)).slice(0, 3);
		const room = await chrome.evaluate('({ width: window.innerWidth, height: window.innerHeight })');
		const dragThumb = async (grabbed, read, picture) => {
			const [vx, vy] = [Math.round(grabbed.x * room.width), Math.round((grabbed.y * room.height) + grabbed.height / 2)];
			const start = await read();
			await chrome.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: vx, y: vy });
			await chrome.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: vx, y: vy, button: 'left', buttons: 1, clickCount: 1 });
			for (let step = 1; step <= 6; step++) {
				await chrome.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: vx + Math.round(step * 0.012 * room.width), y: vy, button: 'left', buttons: 1 });
				await sleep(150);
			}
			await sleep(300);
			const holding = await read();                                                                  // (the button is still down)
			if (picture) save(entry, picture, await shot());
			await chrome.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: vx + Math.round(0.072 * room.width), y: vy, button: 'left', buttons: 0, clickCount: 1 });
			await sleep(400);
			return { start, holding, released: await read() };
		};
		const volumeOf = (id, label) => () => chrome.evaluate(`({ model: Number(document.getElementById('vol-${id}').value), row: Number([...document.querySelectorAll('#bar-panel .prange')].find((r) => r.querySelector('.rl').textContent.trim() === ${JSON.stringify(label)})?.querySelector('input').value ?? NaN) })`);
		const engineValue = (name) => chrome.evaluate(`__mod.ccall('Wasm_CvarValue', 'number', ['string'], [${JSON.stringify(name)}])`);
		for (const [index, [id, name, label]] of VOLUMES.entries()) {
			const { start, holding, released } = await dragThumb(grabs[index], volumeOf(id, label), index === 1 ? 'audio-drag' : '');
			const cvarNow = await engineValue(name);
			check(`${entry}: the game bar's ${label} slider moves while the game's own slider is dragged, and agrees with the engine`,
				grabs.length === 3 && holding.model > start.model + 15 && Math.abs(released.model - Math.round(cvarNow * 100)) <= 1,
				`(before ${start.model}, held ${holding.model}, let go ${released.model}, the engine's ${name} ${cvarNow.toFixed(3)})`);
		}
		// and its row in the Sound list, which is open now (the Suit voice slider is under the list's bubble and the list: its thumb at the left end is clear of both)
		await SLIDE('vol-suit', 20);
		await chrome.evaluate(`(async () => { ${PANEL} const bar = document.querySelector('#bar-panel'); if (!bar.getBoundingClientRect().width) { document.querySelector('#b-settings').click(); await wait(600); } })()`);
		save(entry, 'settings-list', await shot());                                                       // (the sections, each with its icon: Game has a die)
		await chrome.evaluate(`(async () => { ${PANEL} await open('Sound'); })()`);
		save(entry, 'sound-list', await shot());                                                          // (the volumes, one under the other, each with its icon)
		const { start: suitStart, holding: suitHolding } = await dragThumb(grabs[2], volumeOf('suit', 'Suit voice'), '');
		check(`${entry}: the Suit voice row of the open Sound list moves with the game's own slider while it is dragged`, suitHolding.row > suitStart.row + 15 && Math.abs(suitHolding.row - suitHolding.model) <= 1, `(before ${JSON.stringify(suitStart)}, held ${JSON.stringify(suitHolding)})`);
		await chrome.evaluate(`(async () => { ${PANEL} await back(); })()`);
		for (const [id, name, label, start] of VOLUMES) await SLIDE(`vol-${id}`, start);
		await chrome.evaluate(`['aspect', 'wide', 'framerate'].forEach((key) => localStorage.removeItem('half-life.' + key))`);
	}
} catch (error) {
	console.error(`check failed: ${error.stack || error.message}`);
	console.error(chrome.logs.slice(-8));
	failed = true;
} finally {
	await chrome.close();
	await new Promise((resolve) => site.close(resolve));
}
console.log(failed ? '\nMISSED' : '\nthe Video, Sound and About sections are as they should be');
process.exit(failed ? 1 : 0);
