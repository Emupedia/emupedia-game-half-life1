#!/usr/bin/env node
// A ONE-TIME check, not a routine test: How to play and the touch controls of the game bar, in the real page with the real engine (the keys that How to play shows are the engine's own
// bindings, which only it can say). It needs the game data (the game data folder, an argument) and a Chrome with a graphics card, so it is not part of `node --test`; run
// it again when web/shell-config.js, web/touch.js, the shell (wasm/shell) or the games' key lists change.
//
//   node wasm/howto-touch-check.mjs --data=<the game data folder> [--docs=<folder to serve instead of docs/>] [--entries=hl1,hc,uplink,dayone] [--keep=<folder for the pictures>]
//
// For each entry, started with nothing kept:
//   - Controls lists Touch controls (Automatic: a desktop's main pointer is not a finger), and its list has Show controls with Automatic, On and Off;
//   - How to play, as Raptor's page has it: a Mouse section with a picture of the mouse and a list of the buttons that do something, each with its coloured dot, and a note; a Keyboard
//     section with two clusters of keys (WASD, and the arrows, which both walk and strafe), each with its four places, and below them the two keys that turn (the comma and the period); below them the keys that no cluster drew (Jump, Duck ...); every key picture loads (none is broken);
//   - the Touch screen section is there while the touch controls are not Off, and gone when they are;
//   - the choice is kept in the shell's prefs (half-life.touch).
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
	console.error('usage: node wasm/howto-touch-check.mjs --data=<the game data folder> [--docs=<folder>] [--entries=hl1,hc,uplink,dayone] [--keep=<folder>]');
	process.exit(2);
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const docs = path.resolve(option('docs', path.join(root, 'docs')));
const entries = option('entries', 'hl1,hc,uplink,dayone').split(',');
const keep = option('keep');

const site = createServer({ docs, data: path.resolve(data) });
await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${site.address().port}/emupedia-game-half-life1/`;
const chrome = await launchChrome({
	port: 9367, headless: false,
	args: ['--disable-extensions', '--disable-component-update', '--disable-background-networking', '--window-position=-32000,0', '--window-size=1280,900', '--force-device-scale-factor=1', '--ignore-gpu-blocklist',
		'--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'],
});

let failed = false;
const progress = testProgress('howto-touch');
const check = (name, ok, detail) => { progress.step(name); if (!ok) failed = true; console.log(`${ok ? 'ok   ' : 'MISS '} ${name}  ${detail}`); };
const shot = async () => (await chrome.send('Page.captureScreenshot', { format: 'png' })).data;
const save = (entry, name, png) => { if (keep) { fs.mkdirSync(keep, { recursive: true }); fs.writeFileSync(path.join(keep, `howto-${entry}-${name}.png`), Buffer.from(png, 'base64')); } };

// the panel, as a player uses it: rows by their labels
const PANEL = `
	const wait = (ms) => new Promise((r) => setTimeout(r, ms));
	const rows = () => [...document.querySelectorAll('#bar-panel .prow, #bar-panel .prange')].filter((e) => !e.classList.contains('back')).map((e) => ({ label: (e.querySelector('.rl') || e).textContent.trim(), value: e.querySelector('.rv')?.textContent.trim() ?? '' }));
	const open = async (label) => { const row = [...document.querySelectorAll('#bar-panel .prow')].find((e) => e.querySelector('.rl')?.textContent.trim() === label); if (!row) throw new Error('no row ' + label); row.click(); await wait(500); };
	const back = async () => { document.querySelector('#bar-panel .prow.back').click(); await wait(500); };
`;
const ensurePanel = `if (!document.querySelector('#bar-panel .prow')) { document.querySelector('#b-settings').click(); await wait(600); }`;

// what the open How to play shows
const HOW = `(async () => {
	${PANEL}
	const how = document.querySelector('#bar-panel .how');
	const caps = [...how.querySelectorAll('img.cap')];
	await Promise.all(caps.map((i) => i.decode().catch(() => {})));
	const rowsOf = (section) => [...section.querySelectorAll('li')].map((li) => ({ caps: [...li.querySelectorAll('.caps > *, .caps > img')].length, arrows: !!li.querySelector('.caps.arrows'), bold: li.querySelector('b')?.textContent.trim() ?? '', what: li.querySelector('.what')?.textContent.trim() ?? '' }));
	return {
		titles: [...how.querySelectorAll('.how-sec h3')].map((h) => h.textContent.trim()),
		mouse: how.querySelector('svg.mouse') ? { buttons: [...how.querySelectorAll('svg.mouse .mbtn')].map((e) => e.getAttribute('class')), dots: how.querySelectorAll('.how-list .dot').length } : null,
		sections: Object.fromEntries([...how.querySelectorAll('.how-sec')].map((s) => [s.querySelector('h3').textContent.trim(), { rows: rowsOf(s), notes: [...s.querySelectorAll('.how-note')].map((n) => n.textContent.trim()) }])),
		pictures: caps.length,
		broken: caps.filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.getAttribute('src')),
	};
})()`;

try {
	for (const entry of entries) {
		await chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: "try { localStorage.setItem('half-life.leave', '0'); localStorage.setItem('hl1-intro-seen', '1'); } catch { /* storage blocked */ }" });
		await chrome.navigate(url);
		await chrome.waitFor(`document.querySelector('.menu button[data-id="${entry}"]')`, 30000, 'the menu');
		await chrome.evaluate(`['half-life.touch'].forEach((key) => localStorage.removeItem(key))`);
		await chrome.evaluate(`document.querySelector('.menu button[data-id="${entry}"]').click()`, { userGesture: true });
		const awake = setInterval(() => chrome.send('Page.bringToFront').catch(() => {}), 3000);
		try {
			await chrome.waitFor(`document.getElementById('canvas') && document.getElementById('canvas').width > 0 && /^[1-9]\\d* fps$/.test(document.getElementById('fps')?.textContent || '')`, 480000, `${entry} running`);
		} finally {
			clearInterval(awake);
		}
		await sleep(6000);

		// ---- Controls, Touch controls
		const controls = await chrome.evaluate(`(async () => { ${PANEL} ${ensurePanel} await open('Controls'); const list = rows(); await open('Touch controls'); const touch = rows(); await open('Show controls'); const choices = rows(); return { list, touch, choices }; })()`);
		const touchRow = controls.list.find((r) => r.label === 'Touch controls');
		check(`${entry}: Controls lists Touch controls, Automatic`, touchRow?.value === 'Automatic', JSON.stringify(touchRow));
		check(`${entry}: Touch controls has Show controls, with Automatic, On and Off`, controls.touch.some((r) => r.label === 'Show controls')
			&& JSON.stringify(controls.choices.map((r) => r.label)) === JSON.stringify(['Automatic', 'On', 'Off']), JSON.stringify([controls.touch, controls.choices]));
		await chrome.evaluate(`(async () => { ${PANEL} await open('On'); })()`);
		const kept = await chrome.evaluate(`localStorage.getItem('half-life.touch')`);
		check(`${entry}: On is kept`, kept === 'on', `half-life.touch = ${kept}`);

		// ---- How to play
		await chrome.evaluate(`(async () => { ${PANEL} await back(); await back(); await back(); await open('How to play'); })()`);
		await sleep(500);
		const how = await chrome.evaluate(HOW);
		save(entry, 'how-to-play', await shot());
		// (and the part below it: the clusters of the keyboard)
		await chrome.evaluate(`[...document.querySelectorAll('#bar-panel .how-sec h3')].find((h) => h.textContent.trim() === 'Keyboard').scrollIntoView({ block: 'start' })`);
		await sleep(400);
		save(entry, 'keyboard', await shot());
		const keyboard = how.sections.Keyboard;
		check(`${entry}: the Mouse section has the picture of the mouse, three buttons, and a coloured dot for each button of the list`, !!how.mouse && how.mouse.buttons.length === 3 && how.mouse.dots >= 2 && how.mouse.dots === how.sections.Mouse.rows.length,
			JSON.stringify([how.mouse, how.sections.Mouse]));
		check(`${entry}: the note under the mouse is the game's`, /look around/.test(how.sections.Mouse?.notes.join(' ') ?? ''), JSON.stringify(how.sections.Mouse?.notes));
		check(`${entry}: the Keyboard section has two clusters with six places each (WASD, arrows), which walk and strafe, and the two keys that turn below them`, keyboard?.rows.length === 3 && keyboard.rows.slice(0, 2).every((r) => r.arrows && r.caps === 6 && /strafe left and right/.test(r.what)) && !keyboard.rows[2].arrows && keyboard.rows[2].caps === 2 && /Turn left and right/.test(keyboard.rows[2].what),
			JSON.stringify(keyboard?.rows));
		check(`${entry}: the keys that no cluster drew are listed below (Jump, Duck)`, how.titles.indexOf('Keyboard') < how.titles.indexOf('Movement') && /Jump/.test(JSON.stringify(how.sections.Movement)) && /Duck/.test(JSON.stringify(how.sections.Movement)), how.titles.join(', '));
		check(`${entry}: every key picture loads (${how.pictures})`, how.pictures >= 12 && how.broken.length === 0, `broken: ${how.broken.join(', ') || 'none'}`);
		check(`${entry}: the Touch screen section is there with the touch controls On`, how.titles.includes('Touch screen'), how.titles.join(', '));

		// ---- Off takes the section away
		await chrome.evaluate(`(async () => { ${PANEL} await back(); await open('Controls'); await open('Touch controls'); await open('Show controls'); await open('Off'); await back(); await back(); await back(); await open('How to play'); })()`);
		await sleep(500);
		const off = await chrome.evaluate(HOW);
		const keptOff = await chrome.evaluate(`localStorage.getItem('half-life.touch')`);
		check(`${entry}: with the touch controls Off there is no Touch screen section, and Off is kept`, !off.titles.includes('Touch screen') && keptOff === 'off', `${off.titles.join(', ')}; half-life.touch = ${keptOff}`);
		// back to the default for the next entry
		await chrome.evaluate(`localStorage.removeItem('half-life.touch')`);
	}
} catch (error) {
	console.error(`check failed: ${error.stack || error.message}`);
	console.error(chrome.logs.slice(-8));
	failed = true;
} finally {
	await chrome.close();
	await new Promise((resolve) => site.close(resolve));
}
console.log(failed ? '\nMISSED' : '\nHow to play and the touch controls are as they should be in every entry');
process.exit(failed ? 1 : 0);
