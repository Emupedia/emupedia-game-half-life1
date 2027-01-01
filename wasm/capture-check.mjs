#!/usr/bin/env node
// A ONE-TIME check, not a routine test: the capture of the mouse of the game bar on the real engine, Capture mouse (the button) and Capture mouse on click (Controls, Mouse controls). It needs the game data (the
// game data folder, an argument) and a Chrome, so it is not part of `node --test`; run it again when web/shell-config.js, the shell (wasm/shell) or the engine change.
//
//   node wasm/capture-check.mjs --data=<the game data folder> [--docs=<folder to serve instead of docs/>] [--entries=hl1]
//
// The calls of requestPointerLock are recorded (with the element and the options they had) wherever they come from, and so is the lock the browser gives (document.pointerLockElement).
// For each entry, started with nothing kept, with the engine's menu closed (a click on Resume game):
//   - Mouse controls (in Controls) has Capture mouse on click, switched on, and the bar has the Capture mouse button;
//   - on: a click on the game makes the engine ask for the lock, with raw movement (unadjustedMovement), and the browser gives it (where this Chrome can lock a pointer at all: a Chrome on a desktop of its own, with no one at the mouse, gives no lock even to a plain page, and then only the requests are checked);
//   - off (the row clicked in the settings): a click on the game makes the engine ask and nothing reaches the browser, and no lock is made;
//   - the Capture mouse button locks the pointer with raw movement though the setting is off, and the button shows it (aria-pressed) until the lock is let go.
// Exit code 1 on a MISS.

import { testProgress } from './progress.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from './serve.mjs';
import { launchChrome, sleep } from './shell/tools/lib/chrome.mjs';

const option = (name, fallback) => process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const data = option('data');
if (!data) {
	console.error('usage: node wasm/capture-check.mjs --data=<the game data folder> [--docs=<folder>] [--entries=hl1]');
	process.exit(2);
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const docs = path.resolve(option('docs', path.join(root, 'docs')));
const entries = option('entries', 'hl1').split(',');

const site = createServer({ docs, data: path.resolve(data) });
await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${site.address().port}/emupedia-game-half-life1/`;
const chrome = await launchChrome({
	port: 9369, headless: false,
	args: ['--disable-extensions', '--disable-component-update', '--disable-background-networking', '--window-position=-32000,0', '--window-size=1280,900', '--force-device-scale-factor=1', '--ignore-gpu-blocklist',
		'--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'],
});

let failed = false;
const progress = testProgress('capture');
const check = (name, ok, detail) => { progress.step(name); if (!ok) failed = true; console.log(`${ok ? 'ok   ' : 'MISS '} ${name}  ${detail}`); };

// the panel, as a player uses it: rows by their labels
const PANEL = `
	const wait = (ms) => new Promise((r) => setTimeout(r, ms));
	const rowsOf = () => [...document.querySelectorAll('#bar-panel .prow, #bar-panel .prange')].filter((e) => !e.classList.contains('back')).map((e) => ({ label: (e.querySelector('.rl') || e).textContent.trim(), on: e.getAttribute('aria-checked') === 'true' }));
	const open = async (label) => { const row = [...document.querySelectorAll('#bar-panel .prow')].find((e) => e.querySelector('.rl')?.textContent.trim() === label); if (!row) throw new Error('no row ' + label); row.click(); await wait(500); };
	const back = async () => { document.querySelector('#bar-panel .prow.back').click(); await wait(500); };
`;
const clickAt = async (x, y) => {
	await chrome.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
	for (const type of ['mousePressed', 'mouseReleased']) await chrome.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 });
};
const centre = (selector) => chrome.evaluate(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
const state = () => chrome.evaluate(`({ locks: window.__locks.splice(0), errors: window.__errors.splice(0), changes: window.__changes.splice(0), focused: document.hasFocus(), locked: document.pointerLockElement ? document.pointerLockElement.id : null, pressed: document.getElementById('b-capture')?.getAttribute('aria-pressed') ?? null })`);
const letGo = async () => { await chrome.evaluate(`document.exitPointerLock()`); await sleep(600); await state(); };
const RAW = '{"unadjustedMovement":true}';

try {
	for (const entry of entries) {
		await chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
			window.__locks = [];
			const request = Element.prototype.requestPointerLock;
			window.__errors = [];
			document.addEventListener('pointerlockerror', () => window.__errors.push('pointerlockerror'));
			window.__changes = [];
			document.addEventListener('pointerlockchange', () => window.__changes.push(document.pointerLockElement ? 'locked ' + document.pointerLockElement.id : 'unlocked'));
			const exit = Document.prototype.exitPointerLock;
			Document.prototype.exitPointerLock = function () { window.__changes.push('exitPointerLock called'); return exit.apply(this, arguments); };
			Element.prototype.requestPointerLock = function (options) {
				window.__locks.push([this.id, JSON.stringify(options ?? null)]);
				const result = request.apply(this, arguments);
				if (typeof result?.catch === 'function') result.catch((e) => window.__errors.push((e?.name) + ': ' + (e?.message)));
				return result;
			};
			try { localStorage.setItem('half-life.leave', '0'); localStorage.setItem('hl1-intro-seen', '1'); } catch {}
		})();` });
		await chrome.navigate(url);
		await chrome.waitFor(`document.querySelector('.menu button[data-id="${entry}"]')`, 30000, 'the menu');
		await chrome.evaluate(`['autocapture'].forEach((key) => localStorage.removeItem('half-life.' + key))`);
		await chrome.evaluate(`document.querySelector('.menu button[data-id="${entry}"]').click()`, { userGesture: true });
		const awake = setInterval(() => chrome.send('Page.bringToFront').catch(() => {}), 3000);
		try {
			await chrome.waitFor(`document.getElementById('canvas') && document.getElementById('canvas').width > 0 && /^[1-9]\\d* fps$/.test(document.getElementById('fps')?.textContent || '')`, 480000, `${entry} running`);
		} finally {
			clearInterval(awake);
		}
		await sleep(6000);
		// the engine's own menu is open (Escape); a click on its Resume game closes it, and the game runs with the mouse for looking around
		await chrome.evaluate(`document.getElementById('canvas').focus()`);
		for (const type of ['rawKeyDown', 'keyUp']) await chrome.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
		await sleep(3000);
		const size = await chrome.evaluate('({ width: window.innerWidth, height: window.innerHeight })');
		await clickAt(Math.round(0.16 * size.width), Math.round(0.483 * size.height));
		await sleep(2500);
		await letGo();                                                                                 // (the click that resumed the game may have been the one that locked the pointer)

		// ---- Controls has the row, and the bar the button
		const controls = await chrome.evaluate(`(async () => { ${PANEL} document.querySelector('#b-settings').click(); await wait(600); await open('Controls'); await open('Mouse controls'); const rows = rowsOf(); return { rows, button: !!document.getElementById('b-capture'), pressed: document.getElementById('b-capture')?.getAttribute('aria-pressed') }; })()`);
		const row = controls.rows.find((r) => r.label === 'Capture mouse on click');
		check(`${entry}: Mouse controls has Capture mouse on click, switched on, and the bar has the Capture mouse button`, !!row && row.on && controls.button && controls.pressed === 'false', JSON.stringify({ row, button: controls.button, pressed: controls.pressed }));
		await chrome.evaluate(`document.querySelector('#b-settings').click()`);                         // (the panel is closed)
		await sleep(600);

		// ---- can this Chrome lock the pointer at all? A Chrome on a desktop of its own with no one at the mouse may not (no lock, and no error): then the requests are checked, and the lock is not
		await chrome.evaluate(`document.addEventListener('pointerdown', function once() { document.removeEventListener('pointerdown', once, true); document.documentElement.requestPointerLock(); }, true)`);
		await clickAt(10, 10);
		await sleep(1000);
		const canLock = await chrome.evaluate('!!document.pointerLockElement');
		if (canLock) await letGo();
		await state();
		console.log(`note  ${entry}: this Chrome ${canLock ? 'locks the pointer for a page, so the lock is checked' : 'gives no lock to a plain page either, so only the requests are checked, not the lock'}`);
		const lockOk = (r, element) => !canLock || (r.locked === element && r.pressed === 'true');

		// ---- on: a click on the game, and the engine asks for the lock
		await state();
		const game = { x: Math.round(0.5 * size.width), y: Math.round(0.5 * size.height) };
		await clickAt(game.x, game.y);
		await sleep(2000);
		const on = await state();
		check(`${entry}: with Capture mouse on click on, a click on the game makes the engine ask for the pointer lock, with raw movement (and the browser gives it, where this Chrome can lock a pointer at all)`,
			on.locks.some(([id, options]) => id === 'canvas' && options === RAW) && lockOk(on, 'canvas'), JSON.stringify(on));
		await letGo();

		// ---- off, from the row in the settings
		await chrome.evaluate(`(async () => { ${PANEL} document.querySelector('#b-settings').click(); await wait(600); await open('Controls'); await open('Mouse controls'); [...document.querySelectorAll('#bar-panel .prow')].find((e) => e.querySelector('.rl')?.textContent.trim() === 'Capture mouse on click').click(); await wait(300); document.querySelector('#b-settings').click(); await wait(500); })()`);
		const kept = await chrome.evaluate(`localStorage.getItem('half-life.autocapture')`);
		await state();
		await clickAt(game.x, game.y);
		await sleep(2000);
		const off = await state();
		check(`${entry}: with it off a click on the game locks nothing, and no request of the engine reaches the browser`, kept === '0' && off.locks.length === 0 && off.locked === null && off.pressed === 'false', JSON.stringify({ kept, off }));

		// ---- the button, with the setting off
		const button = await centre('#b-capture');
		await clickAt(button.x, button.y);
		await sleep(1500);
		const pressed = await state();
		check(`${entry}: the Capture mouse button locks the pointer with raw movement though the setting is off, and shows it`,
			pressed.locks.some(([id, options]) => id === 'canvas' && options === RAW) && lockOk(pressed, 'canvas'), JSON.stringify(pressed));
		await letGo();
		const released = await state();
		check(`${entry}: the button is not pressed any more when the lock is let go`, released.locked === null && released.pressed === 'false', JSON.stringify(released));
		await chrome.evaluate(`(async () => { ${PANEL} document.querySelector('#b-settings').click(); await wait(600); await open('Controls'); await open('Mouse controls'); [...document.querySelectorAll('#bar-panel .prow')].find((e) => e.querySelector('.rl')?.textContent.trim() === 'Capture mouse on click').click(); await wait(300); localStorage.removeItem('half-life.autocapture'); })()`);
	}
} catch (error) {
	console.error(`check failed: ${error.stack || error.message}`);
	console.error(chrome.logs.slice(-8));
	failed = true;
} finally {
	await chrome.close();
	await new Promise((resolve) => site.close(resolve));
}
console.log(failed ? '\nMISSED' : '\nthe mouse capture is as it should be');
process.exit(failed ? 1 : 0);
