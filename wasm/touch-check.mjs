#!/usr/bin/env node
// A ONE-TIME check, not a routine test: Touch controls of the game bar on the real engine (web/touch-rows.js): the settings of the game's own Touch options screen, which the engine keeps in its touch file
// (touch.cfg), written when the bar asks and loaded again when the game starts. It needs the game data (the game data folder, an argument) and a Chrome with a graphics card, so it is not part of
// `node --test`; run it again when web/touch-rows.js, web/settings.js, web/app.js or the engine build change.
//
//   node wasm/touch-check.mjs --data=<the game data folder> [--docs=<folder to serve instead of docs/>] [--entry=hc] [--keep=<folder for the pictures>]
//
// On a desktop with the touch controls off (the start), where the engine never loads its touch settings by itself:
//   - Touch controls has Show controls and the settings, at the engine's starts;
//   - a change reaches the engine, and the touch file is written with it and with the buttons, and kept by the page;
//   - after the page is loaded again the engine has the values before the bar is opened, so the game's own screen shows them (a picture of it with --keep, to compare);
//   - Reset sensitivity asks for a second click and puts the starts back;
//   - with Show controls on, the buttons of the kept file are drawn (a picture with --keep).
// Exit code 1 on a MISS.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from './serve.mjs';
import { launchChrome, sleep } from './shell/tools/lib/chrome.mjs';

const option = (name, fallback) => process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const data = option('data');
if (!data) {
	console.error('usage: node wasm/touch-check.mjs --data=<the game data folder> [--docs=<folder>] [--entry=hc] [--keep=<folder>]');
	process.exit(2);
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const docs = path.resolve(option('docs', path.join(root, 'docs')));
const entry = option('entry', 'hc');
const keep = option('keep');

const site = createServer({ docs, data: path.resolve(data) });
await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${site.address().port}/emupedia-game-half-life1/`;
const chrome = await launchChrome({
	port: 9398, headless: false,
	args: ['--disable-extensions', '--disable-component-update', '--disable-background-networking', '--window-position=-32000,0', '--window-size=1280,900', '--force-device-scale-factor=1', '--ignore-gpu-blocklist',
		'--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'],
});

let failed = false;
const check = (name, ok, detail) => { if (!ok) failed = true; console.log(`${ok ? 'ok   ' : 'MISS '} ${name}  ${detail}`); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const PANEL = `
	window.__wait = (ms) => new Promise((r) => setTimeout(r, ms));
	window.__rows = () => [...document.querySelectorAll('#bar-panel .prow, #bar-panel .prange')].filter((e) => !e.classList.contains('back')).map((e) => ({
		label: (e.querySelector('.rl') || e).textContent.trim(),
		on: e.getAttribute('aria-checked') === 'true',
		value: e.querySelector('input[type=range]') ? e.querySelector('input[type=range]').value : (e.querySelector('.rv') ? e.querySelector('.rv').textContent.trim() : '')
	}));
	window.__open = async (label) => { const row = [...document.querySelectorAll('#bar-panel .prow')].find((e) => e.querySelector('.rl')?.textContent.trim() === label); if (!row) throw new Error('no row ' + label); row.click(); await window.__wait(500); };
	window.__back = async () => { document.querySelector('#bar-panel .prow.back').click(); await window.__wait(500); };
	window.__slide = async (label, value) => { const row = [...document.querySelectorAll('#bar-panel .prange')].find((e) => e.querySelector('.rl').textContent.trim() === label); if (!row) throw new Error('no slider ' + label); const input = row.querySelector('input[type=range]'); input.value = String(value); input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); await window.__wait(300); };
`;
const rows = () => chrome.evaluate('window.__rows()');
const open = (label) => chrome.evaluate(`window.__open(${JSON.stringify(label)})`);
const back = () => chrome.evaluate('window.__back()');
const slide = (label, value) => chrome.evaluate(`window.__slide(${JSON.stringify(label)}, ${value})`);
const row = (list, label) => list.find((r) => r.label === label);
const cvar = (name) => chrome.evaluate(`__mod.ccall('Wasm_CvarValue', 'number', ['string'], [${JSON.stringify(name)}])`).then((v) => Math.round(v * 1000) / 1000);
const cvars = async (names) => Object.fromEntries(await Promise.all(names.map(async (name) => [name, await cvar(name)])));
const run = (text) => chrome.evaluate(`__mod.ccall('Cmd_ExecuteString', null, ['string'], [${JSON.stringify(text)}])`);
const touchFile = () => chrome.evaluate(`__mod.FS.analyzePath('/rodir/valve/touch.cfg').exists ? __mod.FS.readFile('/rodir/valve/touch.cfg', { encoding: 'utf8' }) : ''`);
const keptTouch = () => chrome.evaluate(`(JSON.parse(localStorage.getItem('emupedia-half-life-settings/${entry}') || '{}')['valve/touch.cfg']) || ''`);
const lineOf = (text, name) => text.match(new RegExp(`^${name} "([^"]*)"`, 'm'))?.[1];
const buttons = (text) => text.split('\n').filter((line) => line.startsWith('touch_addbutton')).length;
const shot = async (name) => {
	if (!keep) return;
	const png = (await chrome.send('Page.captureScreenshot', { format: 'png' })).data;
	fs.mkdirSync(keep, { recursive: true });
	fs.writeFileSync(path.join(keep, `${name}.png`), Buffer.from(png, 'base64'));
};

async function start(fresh) {
	await chrome.navigate(url);
	await chrome.waitFor(`document.querySelector('.menu button[data-id="${entry}"]')`, 30000, 'the menu');
	if (fresh) await chrome.evaluate(`localStorage.removeItem('emupedia-half-life-settings/${entry}'); localStorage.removeItem('half-life.touch')`);
	await chrome.evaluate(`(() => { const orig = globalThis.Xash3D; globalThis.Xash3D = (o) => { const f = o.onRuntimeInitialized; o.onRuntimeInitialized = function () { window.__mod = this; return f.call(this); }; return orig(o); }; })()`);
	await chrome.evaluate(`document.querySelector('.menu button[data-id="${entry}"]').click()`, { userGesture: true });
	const awake = setInterval(() => chrome.send('Page.bringToFront').catch(() => {}), 3000);
	try {
		await chrome.waitFor(`window.__mod && /^[1-9]\\d* fps$/.test(document.getElementById('fps')?.textContent || '')`, 480000, `${entry} running`);
	} finally {
		clearInterval(awake);
	}
	await sleep(6000);
	await chrome.evaluate(PANEL);
}
const openTouch = async () => {
	await chrome.evaluate(`(async () => { document.querySelector('#b-settings').click(); await window.__wait(600); })()`);
	await open('Controls');
	await open('Touch controls');
};
const closePanel = () => chrome.evaluate(`(async () => { document.querySelector('#b-settings').click(); await window.__wait(400); })()`);
const gameScreen = async (name) => {
	await run('menu_touchoptions');
	await sleep(2500);
	await shot(name);
	await run('menu_main');
	await sleep(500);
};

const STARTS = { touch_yaw: 120, touch_pitch: 90, touch_sidezone: 0.06, touch_forwardzone: 0.06, touch_nonlinear_look: 0, touch_pow_factor: 1.3, touch_pow_mult: 400, touch_exp_mult: 0, touch_grid_enable: 1, touch_grid_count: 50, m_ignore: 0 };
const CHANGED = { touch_yaw: 250, touch_sidezone: 0.12, touch_nonlinear_look: 1, touch_pow_mult: 600, touch_grid_count: 75 };

try {
	await chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: "try { localStorage.setItem('half-life.leave', '0'); localStorage.setItem('hl1-intro-seen', '1'); } catch { /* storage blocked */ }" });
	await start(true);
	check('the touch controls are off at the start on a desktop', await cvar('touch_enable') === 0, `(touch_enable ${await cvar('touch_enable')})`);
	await openTouch();
	let list = await rows();
	const labels = list.map((r) => r.label);
	check('Touch controls lists Show controls, then the settings', same(labels, ['Show controls', 'Look X', 'Look Y', 'Side', 'Forward', 'Ignore mouse', 'Enable acceleration', 'Power factor', 'Power multiplier', 'Exponent', 'Grid', 'Grid size', 'Reset sensitivity']), `(${labels.join(', ')})`);
	const shown = (r) => Object.fromEntries(['Look X', 'Look Y', 'Side', 'Forward', 'Power factor', 'Power multiplier', 'Exponent', 'Grid size'].map((l) => [l, row(r, l)?.value]));
	check('the sliders start as the engine does', same(shown(list), { 'Look X': '120', 'Look Y': '90', Side: '0.06', Forward: '0.06', 'Power factor': '1.3', 'Power multiplier': '400', Exponent: '0', 'Grid size': '50' }), `(${JSON.stringify(shown(list))})`);
	check('the engine has its starts', same(await cvars(Object.keys(STARTS)), STARTS), `(${JSON.stringify(await cvars(Object.keys(STARTS)))})`);
	await shot('bar-start');

	await slide('Look X', 250);
	await slide('Side', 0.12);
	await slide('Power multiplier', 600);
	await slide('Grid size', 75);
	await open('Enable acceleration');
	let got = await cvars(Object.keys(CHANGED));
	check('the changes reach the engine', same(got, CHANGED), `(${JSON.stringify(got)})`);
	const file = await touchFile();
	check('the touch file is written with them and with the buttons', lineOf(file, 'touch_yaw') === '250' && lineOf(file, 'touch_sidezone') === '0.12' && lineOf(file, 'touch_grid_count') === '75' && lineOf(file, 'touch_nonlinear_look') === '1' && buttons(file) > 5, `(${buttons(file)} buttons, touch_yaw ${lineOf(file, 'touch_yaw')})`);
	await sleep(500);
	const kept = await keptTouch();
	check('the page keeps the touch file', lineOf(kept, 'touch_yaw') === '250' && buttons(kept) === buttons(file), `(touch_yaw ${lineOf(kept, 'touch_yaw')}, ${buttons(kept)} buttons)`);
	await open('Ignore mouse');
	const ignored = await cvar('m_ignore');
	await open('Ignore mouse');
	check('Ignore mouse switches m_ignore on and off', ignored === 1 && await cvar('m_ignore') === 0, `(${ignored}, then ${await cvar('m_ignore')})`);
	await shot('bar-changed');
	await closePanel();
	await gameScreen('game-screen-changed');

	// the page loaded again: the engine has the values before the bar is opened
	await start(false);
	got = await cvars(Object.keys(CHANGED));
	check('after a reload the engine has the changes before the bar is opened', same(got, CHANGED), `(${JSON.stringify(got)})`);
	await gameScreen('game-screen-reloaded');
	await openTouch();
	list = await rows();
	check('and the bar shows them', row(list, 'Look X').value === '250' && row(list, 'Side').value === '0.12' && row(list, 'Grid size').value === '75' && row(list, 'Enable acceleration').on, `(${JSON.stringify(shown(list))}, acceleration ${row(list, 'Enable acceleration').on})`);

	await open('Reset sensitivity');
	const asking = (await rows()).map((r) => r.label).includes('Click again to reset');
	const before = await cvar('touch_yaw');
	await open('Click again to reset');
	got = await cvars(Object.keys(STARTS));
	check('Reset sensitivity asks first, then puts the starts back', asking && before === 250 && same(got, STARTS), `(asked ${asking}, ${JSON.stringify(got)})`);
	await sleep(500);
	const reset = await keptTouch();
	check('and the kept file has them', lineOf(reset, 'touch_yaw') === '120' && lineOf(reset, 'touch_nonlinear_look') === '0', `(touch_yaw ${lineOf(reset, 'touch_yaw')})`);

	// with the controls shown, the buttons of the kept file are drawn: the page is loaded again, into the game
	await open('Show controls');
	await open('On');
	await start(false);
	await shot('game-buttons');
	check('Show controls on turns the engine\'s touch controls on, with the buttons of the kept file', await cvar('touch_enable') === 1 && buttons(await touchFile()) === buttons(file), `(touch_enable ${await cvar('touch_enable')}, ${buttons(await touchFile())} buttons)`);
} catch (error) {
	console.error(`check failed: ${error.message}`);
	failed = true;
} finally {
	await chrome.close();
	await new Promise((resolve) => site.close(resolve));
}
console.log(failed ? '\nMISSED' : '\nTouch controls of the game bar and the game\'s own screen agree, and the settings are kept');
process.exit(failed ? 1 : 0);
