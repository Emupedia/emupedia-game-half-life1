#!/usr/bin/env node
// A ONE-TIME check, not a routine test: Controls of the game bar on the real engine: its four lists, Gamepad controls (the settings of the game's own Gamepad screen, web/gamepad-rows.js) against what the engine
// has, and Crosshair and Auto-aim at the top of the Game section (web/game-rows.js). It needs the game data (the game data folder, an argument) and a Chrome, so it is not part of `node --test`;
// run it again when web/gamepad-rows.js, web/game-rows.js, web/shell-config.js, the shell (wasm/shell) or recipe/patches/engine-cvar-export.patch change.
//
//   node wasm/controls-check.mjs --data=<the game data folder> [--docs=<folder to serve instead of docs/>] [--entries=hc] [--keep=<folder for the pictures>]
//
// The panel is used as a player uses it. Every value that the panel shows after a click is read from the engine when the panel is drawn (the cvars, and the text of joy_axis_binding through Wasm_CvarString), so a
// row that shows the change is a row whose command reached the engine. For each entry, started with nothing kept:
//   - Controls lists Mouse controls, Keyboard controls, Touch controls and Gamepad controls, in that order; Keyboard controls has the built-in on-screen keyboard (off at the start, it switches on and off)
//     and, last, Redefine keyboard keys;
//   - Gamepad controls has the rows of the game's screen, and starts as the engine does: the axes bound as sfpyrl (Side, Forward, Yaw, Pitch, Right Trigger, Left Trigger), the sensitivities 1, 1, 100 and
//     100, nothing inverted;
//   - an axis is bound to another movement from its list of choices (the list marks the chosen one, and the row shows it when the panel is drawn again, from the engine's text of joy_axis_binding);
//   - Invert turns the sign of a sensitivity and a slider keeps it;
//   - the Game section starts with Crosshair and Auto-aim, both on, which switch off and on.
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
	console.error('usage: node wasm/controls-check.mjs --data=<the game data folder> [--docs=<folder>] [--entries=hc] [--keep=<folder>]');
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
	port: 9396, headless: false,
	args: ['--disable-extensions', '--disable-component-update', '--disable-background-networking', '--window-position=-32000,0', '--window-size=1280,900', '--force-device-scale-factor=1', '--ignore-gpu-blocklist',
		'--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'],
});

let failed = false;
const progress = testProgress('controls');
const check = (name, ok, detail) => { progress.step(name); if (!ok) failed = true; console.log(`${ok ? 'ok   ' : 'MISS '} ${name}  ${detail}`); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// the panel as a player uses it. __rows(): each row of the open view as { label, on, value } (on: a switch that is on, or a choice that is chosen; value: what a slider or a list says)
const PANEL = `
	window.__wait = (ms) => new Promise((r) => setTimeout(r, ms));
	window.__rows = () => [...document.querySelectorAll('#bar-panel .prow, #bar-panel .prange')].filter((e) => !e.classList.contains('back')).map((e) => ({
		label: (e.querySelector('.rl') || e).textContent.trim(),
		on: e.getAttribute('aria-checked') === 'true',
		value: e.querySelector('input[type=range]') ? e.querySelector('input[type=range]').value : (e.querySelector('.rv') ? e.querySelector('.rv').textContent.trim() : '')
	}));
	window.__open = async (label) => { const row = [...document.querySelectorAll('#bar-panel .prow')].find((e) => e.querySelector('.rl')?.textContent.trim() === label); if (!row) throw new Error('no row ' + label); row.click(); await window.__wait(500); };
	window.__click = async (label) => { await window.__open(label); return window.__rows(); };
	window.__back = async () => { document.querySelector('#bar-panel .prow.back').click(); await window.__wait(500); };
	window.__slide = async (label, value) => { const row = [...document.querySelectorAll('#bar-panel .prange')].find((e) => e.querySelector('.rl').textContent.trim() === label); const input = row.querySelector('input[type=range]'); input.value = String(value); input.dispatchEvent(new Event('input', { bubbles: true })); await window.__wait(300); };
`;
const rows = () => chrome.evaluate('window.__rows()');
const click = (label) => chrome.evaluate(`window.__click(${JSON.stringify(label)})`);
const open = (label) => chrome.evaluate(`window.__open(${JSON.stringify(label)})`);
const back = () => chrome.evaluate('window.__back()');
const row = (list, label) => list.find((r) => r.label === label);
const shot = async (name) => {
	if (!keep) return;
	const png = (await chrome.send('Page.captureScreenshot', { format: 'png' })).data;
	fs.mkdirSync(keep, { recursive: true });
	fs.writeFileSync(path.join(keep, `${name}.png`), Buffer.from(png, 'base64'));
};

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

		await chrome.evaluate(PANEL);
		await chrome.evaluate(`(async () => { document.querySelector('#b-settings').click(); await window.__wait(600); await window.__open('Controls'); })()`);
		const inControls = (await rows()).map((r) => r.label);
		check(`${entry}: Controls is Mouse controls, Keyboard controls, Touch controls and Gamepad controls, in that order`, same(inControls, ['Mouse controls', 'Keyboard controls', 'Touch controls', 'Gamepad controls']), JSON.stringify(inControls));
		await open('Keyboard controls');
		let keyboardList = await rows();
		const keyboard = keyboardList.map((r) => r.label);
		const oskOff = !row(keyboardList, 'Builtin on-screen keyboard').on;
		keyboardList = await click('Builtin on-screen keyboard');
		const oskOn = row(keyboardList, 'Builtin on-screen keyboard').on;
		keyboardList = await click('Builtin on-screen keyboard');
		await shot(`controls-${entry}-1-keyboard`);
		check(`${entry}: Keyboard controls has the built-in on-screen keyboard (off at the start: it switches osk_enable on and off) and, last, Redefine keyboard keys`,
			same(keyboard, ['Builtin on-screen keyboard', 'Redefine keyboard keys']) && oskOff && oskOn && !row(keyboardList, 'Builtin on-screen keyboard').on, JSON.stringify({ keyboard, oskOff, oskOn }));
		await back();

		// ---- Gamepad controls
		await open('Gamepad controls');
		let list = await rows();
		await shot(`controls-${entry}-1-gamepad`);
		const AXES = ['Axis 1', 'Axis 2', 'Axis 3', 'Axis 4', 'Axis 5', 'Axis 6'];
		check(`${entry}: Gamepad controls has the rows of the game's own screen: six axes and the four sensitivities with their Invert`,
			same(list.map((r) => r.label), [...AXES, 'Side', 'Invert side', 'Forward', 'Invert forward', 'Look X', 'Invert Look X', 'Look Y', 'Invert Look Y']), JSON.stringify(list.map((r) => r.label)));
		check(`${entry}: it starts as the engine does: the axes sfpyrl, the sensitivities 1, 1, 100 and 100, nothing inverted`,
			same(AXES.map((l) => row(list, l).value), ['Side', 'Forward', 'Yaw', 'Pitch', 'Right Trigger', 'Left Trigger'])
				&& same(['Side', 'Forward', 'Look X', 'Look Y'].map((l) => Number(row(list, l).value)), [1, 1, 100, 100])
				&& ['Invert side', 'Invert forward', 'Invert Look X', 'Invert Look Y'].every((l) => !row(list, l).on), JSON.stringify(list));

		// an axis: its list of choices, the choice, and the row that shows it when the panel is drawn again
		await open('Axis 2');
		const choices = await rows();
		await open('Not bound');
		const after = await rows();
		await back();
		list = await rows();
		check(`${entry}: an axis has its list of seven choices, marks the chosen one, and the row says what the engine has (joy_axis_binding is read as text)`,
			same(choices.map((r) => r.label), ['Side', 'Forward', 'Yaw', 'Pitch', 'Right Trigger', 'Left Trigger', 'Not bound']) && row(choices, 'Forward').on && row(after, 'Not bound').on && !row(after, 'Forward').on && row(list, 'Axis 2').value === 'Not bound' && row(list, 'Axis 1').value === 'Side',
			JSON.stringify({ chosenBefore: choices.filter((r) => r.on).map((r) => r.label), chosenAfter: after.filter((r) => r.on).map((r) => r.label), axis2: row(list, 'Axis 2').value, axis1: row(list, 'Axis 1').value }));
		await open('Axis 1');
		await open('Left Trigger');
		await back();
		list = await rows();
		check(`${entry}: another axis keeps what the first choice made (the whole binding is typed with the letter changed)`, row(list, 'Axis 1').value === 'Left Trigger' && row(list, 'Axis 2').value === 'Not bound' && row(list, 'Axis 3').value === 'Yaw', JSON.stringify(AXES.map((l) => row(list, l).value)));

		// Invert, and the sliders that keep the sign
		list = await click('Invert side');
		const inverted = row(list, 'Invert side').on;
		await chrome.evaluate(`window.__slide('Side', 0.5)`);
		list = await click('Invert forward');
		list = await click('Invert forward');
		check(`${entry}: Invert turns the sign of the sensitivity, a slider keeps it (0.5, still inverted)`,
			inverted && row(list, 'Invert side').on && Number(row(list, 'Side').value) === 0.5 && !row(list, 'Invert forward').on, JSON.stringify({ inverted, side: row(list, 'Side').value, invertNow: row(list, 'Invert side').on }));
		list = await click('Invert side');
		await chrome.evaluate(`window.__slide('Look X', 150)`);
		list = await click('Invert Look Y');
		list = await click('Invert Look Y');
		check(`${entry}: Invert switches off again, and the other sliders set their cvars (Look X 150)`, !row(list, 'Invert side').on && Number(row(list, 'Look X').value) === 150 && !row(list, 'Invert Look Y').on, JSON.stringify({ invertSide: row(list, 'Invert side').on, lookX: row(list, 'Look X').value }));
		await chrome.evaluate(`document.querySelector('#b-settings').click()`);
		await sleep(500);

		// ---- the Game section
		await chrome.evaluate(`(async () => { document.querySelector('#b-settings').click(); await window.__wait(600); await window.__open('Game'); })()`);
		list = await rows();
		await shot(`controls-${entry}-2-game`);
		check(`${entry}: the Game section starts with Crosshair and Auto-aim (both on), then Menu appearance and Saved Data`,
			same(list.map((r) => r.label), ['Crosshair', 'Auto-aim', 'Menu appearance', 'Saved Data']) && row(list, 'Crosshair').on && row(list, 'Auto-aim').on, JSON.stringify(list));
		list = await click('Crosshair');
		const crosshairOff = !row(list, 'Crosshair').on;
		list = await click('Auto-aim');
		const aimOff = !row(list, 'Auto-aim').on;
		list = await click('Crosshair');
		list = await click('Auto-aim');
		check(`${entry}: Crosshair and Auto-aim switch the engine's crosshair and the game's sv_aim, off and on`, crosshairOff && aimOff && row(list, 'Crosshair').on && row(list, 'Auto-aim').on, JSON.stringify({ crosshairOff, aimOff, now: [row(list, 'Crosshair').on, row(list, 'Auto-aim').on] }));
	}
} catch (error) {
	console.error(`check failed: ${error.message}`);
	failed = true;
} finally {
	await chrome.close();
	await new Promise((resolve) => site.close(resolve));
}
console.log(failed ? '\nMISS: see above' : '\nControls has its four lists, and Gamepad controls and the Game section show and set what the engine has');
process.exit(failed ? 1 : 0);
