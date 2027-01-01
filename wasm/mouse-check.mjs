#!/usr/bin/env node
// A ONE-TIME check, not a routine test: Mouse controls of the game bar (Controls) on the real engine: each row of the game's own mouse settings (web/mouse-rows.js) against what the engine has, Raw input (the
// shell's setting of how the browser is asked for the lock, and the engine's m_rawinput), and what those settings do to the view. It needs the game data (the game data folder, an argument) and a
// Chrome, so it is not part of `node --test`; run it again when web/mouse-rows.js, web/shell-config.js, the shell (wasm/shell) or the engine or its client change.
//
//   node wasm/mouse-check.mjs --data=<the game data folder> [--docs=<folder to serve instead of docs/>] [--entries=hc] [--keep=<folder for the pictures>]
//
// The panel is used as a player uses it (the gear, Controls, Mouse controls, rows by their labels). Every value that the panel shows after a click is read from the engine when the panel is drawn (the cvar),
// so a row that shows the change is a row whose command reached the engine. For each entry, started with nothing kept:
//   - the list: Mouse sensitivity, Reverse mouse, Mouse filter, Raw input, Capture mouse on click, then (after a separator) Redefine mouse buttons;
//   - the start, as the engine makes it: sensitivity 3, Reverse mouse off, Mouse filter off, Raw input on;
//   - Reverse mouse (m_pitch) and Mouse filter (look_filter) switch on and off;
//   - Mouse sensitivity: the slider sets the cvar (7.5 is shown again when the panel is drawn again) and a double-click goes back to 3;
//   - Raw input: the lock that the Capture mouse button asks for has unadjustedMovement, and has it false when Raw input is off, and the row stays off when the panel is drawn again (the engine's m_rawinput
//     says 0: the page's setting follows the cvar); it is kept as rawinput;
//   - what the settings do to the view, with the lock faked (a Chrome on a desktop of its own is not given the pointer) and the movement the browser sends under a lock (MouseEvents with movementX and movementY),
//     the picture of the game compared before and after: the view turns with the mouse, turns by nothing at a sensitivity of 0 and by more at 3 and 10; Reverse mouse turns the view the other way; and Mouse look
//     (the client's in_mlook button, +mlook and -mlook) and lookstrafe change nothing, which is why the game bar has no Mouse look, Look spring or Look strafe (web/mouse-rows.js: the client has the engine collect
//     the mouse itself, IN_ClientLookEvent).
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
	console.error('usage: node wasm/mouse-check.mjs --data=<the game data folder> [--docs=<folder>] [--entries=hc] [--keep=<folder>]');
	process.exit(2);
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const docs = path.resolve(option('docs', path.join(root, 'docs')));
const entries = option('entries', 'hc').split(',');
const keep = option('keep');

const site = createServer({ docs, data: path.resolve(data) });
await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${site.address().port}/emupedia-game-half-life1/`;
const chrome = await launchChrome({
	port: 9389, headless: false,
	args: ['--disable-extensions', '--disable-component-update', '--disable-background-networking', '--window-position=-32000,0', '--window-size=1280,900', '--force-device-scale-factor=1', '--ignore-gpu-blocklist',
		'--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'],
});

let failed = false;
const progress = testProgress('mouse');
const check = (name, ok, detail) => { progress.step(name); if (!ok) failed = true; console.log(`${ok ? 'ok   ' : 'MISS '} ${name}  ${detail}`); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// the panel as a player uses it. __rows(): each row of the open view as { label, on, disabled, value } (on: a switch that is on; value: what a slider or a list says)
const PANEL = `
	window.__wait = (ms) => new Promise((r) => setTimeout(r, ms));
	window.__rows = () => [...document.querySelectorAll('#bar-panel .prow, #bar-panel .prange')].filter((e) => !e.classList.contains('back')).map((e) => ({
		label: (e.querySelector('.rl') || e).textContent.trim(),
		on: e.getAttribute('aria-checked') === 'true',
		disabled: e.disabled === true || e.getAttribute('aria-disabled') === 'true',
		value: e.querySelector('input[type=range]') ? e.querySelector('input[type=range]').value : (e.querySelector('.rv') ? e.querySelector('.rv').textContent.trim() : '')
	}));
	window.__open = async (label) => { const row = [...document.querySelectorAll('#bar-panel .prow')].find((e) => e.querySelector('.rl')?.textContent.trim() === label); if (!row) throw new Error('no row ' + label); row.click(); await window.__wait(500); };
	window.__click = async (label) => { await window.__open(label); return window.__rows(); };
`;
const rows = () => chrome.evaluate('window.__rows()');
const click = (label) => chrome.evaluate(`window.__click(${JSON.stringify(label)})`);
const row = (list, label) => list.find((r) => r.label === label);
const shot = async (name) => {
	if (!keep) return;
	const png = (await chrome.send('Page.captureScreenshot', { format: 'png' })).data;
	fs.mkdirSync(keep, { recursive: true });
	fs.writeFileSync(path.join(keep, `${name}.png`), Buffer.from(png, 'base64'));
};
const run = (command) => chrome.evaluate(`window.__M.ccall('Cmd_ExecuteString', null, ['string'], [${JSON.stringify(command)}])`);

try {
	for (const entry of entries) {
		await chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
			window.__locks = [];
			const request = Element.prototype.requestPointerLock;
			Element.prototype.requestPointerLock = function (options) { window.__locks.push(JSON.stringify(options ?? null)); const result = request.apply(this, arguments); if (typeof result?.catch === 'function') result.catch(() => {}); return result; };
			// the engine's module, to type console commands that the game bar does not (the check's own: +mlook, -mlook, lookstrafe)
			let real;
			Object.defineProperty(window, 'Xash3D', { configurable: true, get() { return real && ((o) => real({ ...o, onRuntimeInitialized() { window.__M = this; return o.onRuntimeInitialized.call(this); } })); }, set(v) { real = v; } });
			try { localStorage.setItem('half-life.leave', '0'); localStorage.setItem('hl1-intro-seen', '1'); } catch {}
		})();` });
		await chrome.navigate(url);
		await chrome.waitFor(`document.querySelector('.menu button[data-id="${entry}"]')`, 30000, 'the menu');
		await chrome.evaluate(`['rawinput', 'autocapture'].forEach((key) => localStorage.removeItem('half-life.' + key))`);
		await chrome.evaluate(`document.querySelector('.menu button[data-id="${entry}"]').click()`, { userGesture: true });
		const awake = setInterval(() => chrome.send('Page.bringToFront').catch(() => {}), 3000);
		try {
			await chrome.waitFor(`document.getElementById('canvas') && document.getElementById('canvas').width > 0 && /^[1-9]\\d* fps$/.test(document.getElementById('fps')?.textContent || '')`, 480000, `${entry} running`);
		} finally { clearInterval(awake); }
		await sleep(6000);

		await chrome.evaluate(PANEL);
		await chrome.evaluate(`(async () => { document.querySelector('#b-settings').click(); await window.__wait(600); await window.__open('Controls'); })()`);
		const inControls = (await rows()).map((r) => r.label);
		await chrome.evaluate(`window.__open('Mouse controls')`);
		let list = await rows();
		await shot(`mouse-${entry}-1-start`);
		check(`${entry}: Controls has Mouse controls`, inControls.includes('Mouse controls') && !inControls.includes('Redefine mouse buttons') && !inControls.includes('Capture mouse on click'), JSON.stringify(inControls));
		check(`${entry}: Mouse controls lists the game's mouse settings, Raw input, Capture mouse on click and, last, Redefine mouse buttons`,
			same(list.map((r) => r.label), ['Mouse sensitivity', 'Reverse mouse', 'Mouse filter', 'Raw input', 'Capture mouse on click', 'Redefine mouse buttons']), JSON.stringify(list.map((r) => r.label)));
		check(`${entry}: it starts as the engine does: sensitivity 3, Reverse mouse off, Mouse filter off, Raw input on`,
			row(list, 'Mouse sensitivity').value === '3' && !row(list, 'Reverse mouse').on && !row(list, 'Mouse filter').on && row(list, 'Raw input').on && row(list, 'Capture mouse on click').on, JSON.stringify(list));

		// ---- Reverse mouse and Mouse filter
		list = await click('Reverse mouse');
		const reversed = row(list, 'Reverse mouse').on;
		list = await click('Reverse mouse');
		check(`${entry}: Reverse mouse switches the engine's m_pitch, on and off`, reversed && !row(list, 'Reverse mouse').on, JSON.stringify({ reversed, back: row(list, 'Reverse mouse').on }));
		list = await click('Mouse filter');
		const filtered = row(list, 'Mouse filter').on;
		list = await click('Mouse filter');
		check(`${entry}: Mouse filter switches look_filter, on and off`, filtered && !row(list, 'Mouse filter').on, JSON.stringify({ filtered, back: row(list, 'Mouse filter').on }));

		// ---- Mouse sensitivity
		await chrome.evaluate(`(async () => { const input = document.querySelector('#bar-panel .prange input[type=range]'); input.value = '7.5'; input.dispatchEvent(new Event('input', { bubbles: true })); await window.__wait(300); })()`);
		list = await click('Reverse mouse');                                          // (a click on another row draws the panel again, from what the engine has)
		list = await click('Reverse mouse');
		const sensitive = row(list, 'Mouse sensitivity').value;
		await chrome.evaluate(`(async () => { const input = document.querySelector('#bar-panel .prange input[type=range]'); input.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); await window.__wait(300); })()`);
		list = await click('Reverse mouse');
		list = await click('Reverse mouse');
		check(`${entry}: Mouse sensitivity sets the engine's sensitivity (7.5 is shown when the panel is drawn again) and a double-click goes back to 3`, sensitive === '7.5' && row(list, 'Mouse sensitivity').value === '3', JSON.stringify({ sensitive, afterDoubleClick: row(list, 'Mouse sensitivity').value }));

		// ---- Raw input
		await chrome.evaluate(`document.getElementById('b-capture').click()`);
		await sleep(400);
		const onLock = await chrome.evaluate(`window.__locks.splice(0)`);
		list = await click('Raw input');
		const rawOff = row(list, 'Raw input').on;
		await chrome.evaluate(`document.getElementById('b-capture').click()`);
		await sleep(400);
		const offLock = await chrome.evaluate(`window.__locks.splice(0)`);
		list = await click('Reverse mouse');                                          // (drawn again: Raw input is read from the engine's m_rawinput, and stays off only if the cvar is 0)
		list = await click('Reverse mouse');
		const stays = !row(list, 'Raw input').on;
		const kept = await chrome.evaluate(`localStorage.getItem('half-life.rawinput')`);
		await shot(`mouse-${entry}-2-raw-off`);
		check(`${entry}: Raw input on: the lock of the Capture mouse button asks for unadjustedMovement`, onLock.length >= 1 && onLock.every((o) => o === '{"unadjustedMovement":true}'), JSON.stringify(onLock));
		check(`${entry}: Raw input off: the lock asks for it false, the row stays off when it is drawn again (m_rawinput is 0 in the engine) and it is kept`,
			!rawOff && offLock.length >= 1 && offLock.every((o) => o === '{"unadjustedMovement":false}') && stays && kept === '0', JSON.stringify({ rawOff, offLock, stays, kept }));
		list = await click('Raw input');
		await chrome.evaluate(`document.getElementById('b-capture').click()`);
		await sleep(400);
		const againLock = await chrome.evaluate(`window.__locks.splice(0)`);
		check(`${entry}: Raw input on again: the lock is raw again`, row(list, 'Raw input').on && againLock.length >= 1 && againLock.every((o) => o === '{"unadjustedMovement":true}'), JSON.stringify({ on: row(list, 'Raw input').on, againLock }));
		await chrome.evaluate(`document.querySelector('#b-settings').click()`);        // (the panel is closed)
		await sleep(600);

		// ---- what the settings do to the view: the lock is faked, and the movement is what the browser sends under a lock
		await chrome.evaluate(`document.getElementById('canvas').focus()`);
		await chrome.evaluate(`(() => { const c = document.getElementById('canvas'); Object.defineProperty(document, 'pointerLockElement', { get: () => c, configurable: true }); document.dispatchEvent(new Event('pointerlockchange')); })()`);
		await sleep(1000);
		const size = await chrome.evaluate('({ width: innerWidth, height: innerHeight })');
		const snap = async () => (await chrome.send('Page.captureScreenshot', { format: 'jpeg', quality: 60, clip: { x: 0, y: 0, width: size.width, height: Math.round(size.height * 0.8), scale: 0.5 } })).data;
		// how much two pictures differ: the mean difference of the colour channels of a pixel
		const diff = (a, b) => chrome.evaluate(`(async () => {
			const load = (s) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = 'data:image/jpeg;base64,' + s; });
			const [A, B] = [await load(${JSON.stringify(a)}), await load(${JSON.stringify(b)})];
			const px = (img) => { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0); return g.getImageData(0, 0, img.width, img.height).data; };
			const x = px(A), y = px(B); let s = 0; for (let i = 0; i < x.length; i += 4) s += Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]);
			return Math.round(s / (x.length / 4));
		})()`);
		const move = async (dx, dy) => {
			for (let i = 0; i < 10; i++) { await chrome.evaluate(`document.getElementById('canvas').dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 640, clientY: 400, movementX: ${dx / 10}, movementY: ${dy / 10} }))`); await sleep(80); }
			await sleep(500);
		};
		// how far the view turns for a movement of the mouse across (yaw) and down (pitch), from a picture before it, and back
		const turn = async (dx, dy) => {
			const before = await snap();
			await move(dx, dy);
			const turned = await diff(before, await snap());
			await move(-dx, -dy);
			return turned;
		};
		const still = await diff(await snap(), await snap());
		check(`${entry}: the picture of the game is still when the mouse does not move`, still <= 2, `(${still})`);
		const yaw = {};
		for (const sensitivity of [0, 1, 3, 10]) {
			await run(`sensitivity ${sensitivity}`);
			await sleep(200);
			yaw[sensitivity] = await turn(200, 0);
		}
		await run('sensitivity 3');
		check(`${entry}: the view turns with the mouse by nothing at a sensitivity of 0, and by more at 1, 3 and 10`, yaw[0] <= 15 && yaw[1] >= 40 && yaw[3] >= 40 && yaw[10] >= yaw[3], JSON.stringify(yaw));
		// Reverse mouse: the same movement down ends in pictures that differ (the view looks down in one and up in the other)
		await run('m_pitch 0.022');
		await sleep(200);
		await move(0, 300);
		const down = await snap();
		await move(0, -300);
		await run('m_pitch -0.022');
		await sleep(200);
		await move(0, 300);
		const up = await snap();
		await move(0, -300);
		await run('m_pitch 0.022');
		const mirrored = await diff(down, up);
		check(`${entry}: Reverse mouse turns the view the other way (the pictures after the same movement differ)`, mirrored >= 30, `(${mirrored})`);
		// Mouse look, the client's in_mlook button, and lookstrafe change nothing: the picture after the same movement is the same
		const base = { yaw: await turn(200, 0), pitch: await turn(0, 200) };
		const seen = {};
		for (const [name, commands] of [['-mlook', ['-mlook']], ['+mlook', ['+mlook']], ['lookstrafe 1', ['-mlook', 'lookstrafe 1']]]) {
			for (const command of commands) await run(command);
			await sleep(300);
			seen[name] = { yaw: await turn(200, 0), pitch: await turn(0, 200) };
		}
		await run('+mlook');
		await run('lookstrafe 0');
		const ok = Object.values(seen).every((s) => Math.abs(s.yaw - base.yaw) <= 4 && Math.abs(s.pitch - base.pitch) <= 4) && base.yaw >= 40 && base.pitch >= 40;
		check(`${entry}: Mouse look (in_mlook up and down) and lookstrafe change nothing about how the view turns, which is why the game bar has no rows for them`, ok, JSON.stringify({ base, seen }));
	}
} catch (error) {
	console.error(`check failed: ${error.message}`);
	failed = true;
} finally {
	await chrome.close();
	await new Promise((resolve) => site.close(resolve));
}
console.log(failed ? '\nMISS: see above' : '\nMouse controls shows and sets what the engine has, and the settings do what they say');
process.exit(failed ? 1 : 0);
