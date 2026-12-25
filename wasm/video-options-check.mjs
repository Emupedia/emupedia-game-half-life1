#!/usr/bin/env node
// A ONE-TIME check, not a routine test: the check boxes of the engine's Video options screen on the real engine (recipe/patches/mainui-video-options-webgl.patch, ref-webgl-vbo-overbright.patch). It needs the game data
// (the game data folder, an argument) and a Chrome with a graphics card, so it is not part of `node --test`; run it again when those patches, the menu or the renderer change.
//
//   node wasm/video-options-check.mjs --data=<the game data folder> [--docs=<folder to serve instead of docs/>] [--entry=hc] [--keep=<folder for the pictures>]
//
// The menu draws the boxes greyed, and does not take clicks on them, when it does not count the renderer as GL; so each box is clicked and the setting it stands for (read from the engine) has to change, and change
// back. Then what the boxes switch on has to draw: with VBO on the picture has to be the one without it, with overbrights and without (the VBO path doubles the lightmaps with a texture combiner, which the shader layer
// used to drop: half as bright), and nothing may stop the game, not the lighting mode that only the console can set (gl_vbo_overbrightmode 1) and not a map loaded with VBO already on. Exit code 1 on a MISS.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from './serve.mjs';
import { launchChrome, sleep } from './shell/tools/lib/chrome.mjs';

const option = (name, fallback) => process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const data = option('data');
if (!data) {
	console.error('usage: node wasm/video-options-check.mjs --data=<the game data folder> [--docs=<folder>] [--entry=hc] [--keep=<folder>]');
	process.exit(2);
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const docs = path.resolve(option('docs', path.join(root, 'docs')));
const entry = option('entry', 'hc'), keep = option('keep');
const WIDTH = 1920, HEIGHT = 1080;

// the boxes, where the screen lays them out at 1920x1080, and the setting each one stands for
const BOXES = [
	{ name: 'Detail textures', cvar: 'r_detailtextures', y: 668 },
	{ name: 'Use VBO', cvar: 'gl_vbo', y: 738 },
	{ name: 'Water ripples', cvar: 'r_ripple', y: 808 },
	{ name: 'Overbrights', cvar: 'gl_overbright', y: 878 },
	{ name: 'Texture filtering', cvar: 'gl_texture_nearest', y: 948 },
];
const OK = { x: 130, y: 590 }, RESUME = { x: 270, y: 523 };

const site = createServer({ docs, data: path.resolve(data) });
await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${site.address().port}/emupedia-game-half-life1/`;
const chrome = await launchChrome({
	port: 9500 + Math.floor(Math.random() * 90), headless: false,
	args: ['--disable-extensions', '--disable-component-update', '--disable-background-networking', '--window-position=-32000,0', `--window-size=${WIDTH},${HEIGHT + 120}`, '--force-device-scale-factor=1',
		'--disable-features=CalculateNativeWinOcclusion', '--ignore-gpu-blocklist', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'],
});

let failed = false;
const check = (name, ok, detail = '') => { if (!ok) failed = true; console.log(`${ok ? 'ok   ' : 'MISS '} ${name}${detail ? `  (${detail})` : ''}`); };
const command = async (text, wait = 400) => { await chrome.evaluate(`__mod.ccall('Cmd_ExecuteString', null, ['string'], [${JSON.stringify(text)}])`); await sleep(wait); };
const cvar = (name) => chrome.evaluate(`__mod.ccall('Wasm_CvarValue', 'number', ['string'], [${JSON.stringify(name)}])`);
const last = new Map();
const shot = async (name) => {
	const png = (await chrome.send('Page.captureScreenshot', { format: 'png' })).data;
	last.set(name, png);
	if (keep) { fs.mkdirSync(keep, { recursive: true }); fs.writeFileSync(path.join(keep, `${name}.png`), Buffer.from(png, 'base64')); }
	return png;
};
/** The mean brightness of the picture above the game bar. */
const brightness = async (name) => mean(await shot(name));
const brightnessOf = async (name) => mean(last.get(name));
const mean = async (png) => chrome.evaluate(`(async () => {
	const i = new Image(); i.src = 'data:image/png;base64,${png}'; await i.decode();
	const c = new OffscreenCanvas(i.width, i.height), g = c.getContext('2d'); g.drawImage(i, 0, 0);
	const d = g.getImageData(0, 0, i.width, i.height - 120).data;
	let sum = 0; for (let p = 0; p < d.length; p += 16) sum += 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2];
	return sum / (d.length / 16);
})()`);
/** How two pictures differ above the game bar: the mean difference of their pixels' brightness, from 0 to 255. */
const difference = async (a, b) => chrome.evaluate(`(async () => {
	const read = async (png) => { const i = new Image(); i.src = 'data:image/png;base64,' + png; await i.decode(); const c = new OffscreenCanvas(i.width, i.height), g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height - 120).data; };
	const x = await read('${a}'), y = await read('${b}');
	let sum = 0; for (let p = 0; p < x.length; p += 4) sum += Math.abs(0.299 * (x[p] - y[p]) + 0.587 * (x[p + 1] - y[p + 1]) + 0.114 * (x[p + 2] - y[p + 2]));
	return sum / (x.length / 4);
})()`);
/** The picture as it is, with its brightness. */
const look = async (name) => ({ png: await shot(name), light: await brightnessOf(name) });
const same = (name, got, want) => difference(got.png, want.png).then((d) => check(name, d < 1.5 && Math.abs(got.light - want.light) < want.light * 0.02, `brightness ${got.light.toFixed(1)} against ${want.light.toFixed(1)}, pixels differ by ${d.toFixed(2)}`));
const errors = () => chrome.logs.filter((l) => /^exception/.test(l));
const stillDrawing = async () => (await chrome.evaluate(`document.getElementById('fps')?.textContent || ''`)).match(/^[1-9]\d* fps$/) !== null;
const click = async (x, y) => {
	await chrome.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
	await sleep(300);
	for (const type of ['mousePressed', 'mouseReleased']) await chrome.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 });
	await sleep(1200);
};

try {
	await chrome.send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });
	await chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('half-life.leave', '0'); localStorage.setItem('hl1-intro-seen', '1'); } catch {}` });
	await chrome.navigate(url);
	await chrome.waitFor(`document.querySelector('.menu button[data-id="${entry}"]')`, 30000, 'the menu');
	await chrome.evaluate(`(() => { const orig = globalThis.Xash3D; globalThis.Xash3D = (o) => { const f = o.onRuntimeInitialized; o.onRuntimeInitialized = function () { window.__mod = this; return f.call(this); }; return orig(o); }; })()`);
	await chrome.evaluate(`document.querySelector('.menu button[data-id="${entry}"]').click()`, { userGesture: true });
	const awake = setInterval(() => chrome.send('Page.bringToFront').catch(() => {}), 3000);
	try {
		await chrome.waitFor(`window.__mod && /^[1-9]\\d* fps$/.test(document.getElementById('fps')?.textContent || '')`, 480000, `${entry} running`);
		await sleep(6000);

		// what the view looks like without VBO, with overbrights (as the game starts) and without: what VBO has to draw too
		await command('gl_vbo 0'); await command('gl_overbright 1', 3000);
		const bright = await look('view-overbright');
		await command('gl_vbo 1', 4000);
		await same('with VBO on the picture is the one without it, overbrights on', await look('view-overbright-vbo'), bright);
		await command('gl_vbo 0'); await command('gl_overbright 0', 3000);
		const flat = await look('view-flat');
		await command('gl_vbo 1', 4000);
		await same('and with overbrights off', await look('view-flat-vbo'), flat);
		check('overbrights light the view (so the two above are two different pictures)', bright.light > flat.light * 1.03, `${bright.light.toFixed(1)} against ${flat.light.toFixed(1)}`);
		await command('gl_vbo 0'); await command('gl_overbright 1', 2000);
		const plain = flat.light;

		// the screen: every box takes a click, both ways.  The screen writes its settings when Ok is pressed, so each click is followed by Ok, and the screen is opened again for the next
		const tick = async (y) => { await command('menu_vidoptions', 2500); await click(123, y); await click(OK.x, OK.y); };
		for (const box of BOXES) {
			const before = await cvar(box.cvar);
			await tick(box.y);
			const after = await cvar(box.cvar);
			await tick(box.y);
			const back = await cvar(box.cvar);
			check(`${box.name}: a click and Ok change ${box.cvar}, and again change it back`, after !== before && back === before, `${before} -> ${after} -> ${back}`);
		}
		await command('menu_vidoptions', 2500);
		for (const box of BOXES) if (box.cvar !== 'gl_texture_nearest') await click(123, box.y);
		await shot('video-options');
		await click(OK.x, OK.y);
		await click(RESUME.x, RESUME.y);                                              // (Ok goes back to the game's menu, which is left by its first button)
		await sleep(2000);
		// (detail textures now off, VBO and water ripples on, overbrights off: the view is the plain one, where the menu would be far darker)
		const switched = await brightness('view-all-switched');
		check('the game goes on with every box switched over', await stillDrawing() && !errors().length && switched > plain * 0.92, errors()[0]?.slice(0, 80) || `${switched.toFixed(1)} against ${plain.toFixed(1)}`);

		// a map loaded with everything on
		await command('gl_overbright 1'); await command('r_detailtextures 1'); await command('r_ripple 1'); await command('gl_vbo 1', 2000);
		await command('map t0a0', 12000);
		check('a map loaded with VBO on draws', await stillDrawing() && !errors().length, errors()[0]?.slice(0, 80) || '');
		const loaded = await brightness('view-map-loaded-vbo');
		check('and is as bright as without VBO', Math.abs(loaded - bright.light) < bright.light * 0.02, `${loaded.toFixed(1)} against ${bright.light.toFixed(1)}`);

		// the lighting mode that only the console sets, last: it used to stop the game
		await command('gl_vbo_overbrightmode 1', 4000);
		const mode1 = await brightness('view-mode-1');
		check('gl_vbo_overbrightmode 1 does not stop the game, and lights the view the same', await stillDrawing() && !errors().length && Math.abs(mode1 - bright.light) < bright.light * 0.02, errors()[0]?.slice(0, 80) || `${mode1.toFixed(1)} against ${bright.light.toFixed(1)}`);

		// a ticked box is kept: tick Use VBO on the screen (it is off again after this, so set it off first), then load the page again and start the game
		await command('gl_vbo_overbrightmode 0'); await command('gl_vbo 0', 2000);
		await tick(BOXES.find((b) => b.cvar === 'gl_vbo').y);
		await sleep(8000);                                                            // (the page keeps the engine's files a little after they are written)
		await chrome.navigate(url);
		await chrome.waitFor(`document.querySelector('.menu button[data-id="${entry}"]')`, 30000, 'the menu');
		await chrome.evaluate(`(() => { window.__mod = null; const orig = globalThis.Xash3D; globalThis.Xash3D = (o) => { const f = o.onRuntimeInitialized; o.onRuntimeInitialized = function () { window.__mod = this; return f.call(this); }; return orig(o); }; })()`);
		await chrome.evaluate(`document.querySelector('.menu button[data-id="${entry}"]').click()`, { userGesture: true });
		await chrome.waitFor(`window.__mod && /^[1-9]\\d* fps$/.test(document.getElementById('fps')?.textContent || '')`, 480000, `${entry} running again`);
		await sleep(6000);
		check('Use VBO is still ticked after the page is loaded again', await cvar('gl_vbo') === 1 && !errors().length, `gl_vbo ${await cvar('gl_vbo')}`);
	} finally { clearInterval(awake); }
} finally { await chrome.close(); site.close(); }
process.exit(failed ? 1 : 0);
