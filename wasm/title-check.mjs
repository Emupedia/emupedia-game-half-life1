#!/usr/bin/env node
// A ONE-TIME check, not a routine test: the title of the page while each entry runs, on the real engine. The engine gives its window the title of the game's own files (for Hazard Course "Hazard Course"),
// and the browser shows it as the title of the page; a mod that is part of Half-Life is to say so, "Half-Life: Hazard Course" (web/page-title.js, `series` of web/games.js). It needs the game data (the
// game data folder, an argument) and a Chrome, so it is not part of `node --test`; run it again when web/page-title.js or an entry of web/games.js changes.
//
//   node wasm/title-check.mjs --data=<the game data folder> [--docs=<folder to serve instead of docs/>] [--entries=hc,uplink,dayone,hl1]
//
// For each entry the titles that the engine sets (every call of document.title = ..., which is recorded) and the title that stays are written, and:
//   - the title that stays begins with "Half-Life" (the page was started from the menu of Half-Life: every entry is part of it);
//   - Hazard Course, which the engine calls "Hazard Course", stays "Half-Life: Hazard Course";
//   - a title that the engine gives with "Half-Life" in front of it is left as the engine gave it (the same text, not "Half-Life: Half-Life: ...").
// Exit code 1 on a MISS.

import { testProgress } from './progress.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from './serve.mjs';
import { launchChrome, sleep } from './shell/tools/lib/chrome.mjs';

const option = (name, fallback) => process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const data = option('data');
if (!data) {
	console.error('usage: node wasm/title-check.mjs --data=<the game data folder> [--docs=<folder>] [--entries=hc,uplink,dayone,hl1]');
	process.exit(2);
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const docs = path.resolve(option('docs', path.join(root, 'docs')));
const entries = option('entries', 'hc,uplink,dayone,hl1').split(',');

const site = createServer({ docs, data: path.resolve(data) });
await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${site.address().port}/emupedia-game-half-life1/`;
const chrome = await launchChrome({
	port: 9386, headless: false,
	args: ['--disable-extensions', '--disable-component-update', '--disable-background-networking', '--window-position=-32000,0', '--window-size=1280,900', '--force-device-scale-factor=1', '--ignore-gpu-blocklist',
		'--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'],
});

let failed = false;
const progress = testProgress('title');
const check = (name, ok, detail) => { progress.step(name); if (!ok) failed = true; console.log(`${ok ? 'ok   ' : 'MISS '} ${name}  ${detail}`); };

// every title that is set, in order (the setter of the page's title is wrapped before anything runs)
const RECORD = `(() => {
	const d = Object.getOwnPropertyDescriptor(Document.prototype, 'title');
	window.__titles = [];
	Object.defineProperty(Document.prototype, 'title', { configurable: true, get() { return d.get.call(this); }, set(value) { window.__titles.push(String(value)); d.set.call(this, value); } });
	try { localStorage.setItem('half-life.leave', '0'); localStorage.setItem('hl1-intro-seen', '1'); } catch { /* storage blocked */ }
})()`;

try {
	for (const entry of entries) {
		await chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: RECORD });
		await chrome.navigate(url);
		await chrome.waitFor(`document.querySelector('.menu button[data-id="${entry}"]')`, 30000, 'the menu');
		await chrome.evaluate(`document.querySelector('.menu button[data-id="${entry}"]').click()`, { userGesture: true });
		const awake = setInterval(() => chrome.send('Page.bringToFront').catch(() => {}), 3000);
		try {
			await chrome.waitFor(`document.getElementById('canvas') && document.getElementById('canvas').width > 0 && /^[1-9]\\d* fps$/.test(document.getElementById('fps')?.textContent || '')`, 480000, `${entry} running`);
		} finally { clearInterval(awake); }
		await sleep(3000);
		const seen = await chrome.evaluate(`({ sets: window.__titles.slice(), now: document.title })`);
		const raw = seen.sets.find((t) => t !== 'Half-Life') ?? seen.sets[0] ?? '(none set)';
		console.log(`      ${entry}: set ${JSON.stringify(seen.sets)}, stays ${JSON.stringify(seen.now)}`);
		check(`${entry}: the title of the page is Half-Life's, "${seen.now}"`, /^Half-Life/i.test(seen.now), '');
		if (entry === 'hc') check('hc: the engine calls it by its own name and the page puts Half-Life: in front of it', seen.now === 'Half-Life: Hazard Course', `(stays "${seen.now}")`);
		if (/^half-life/i.test(raw)) check(`${entry}: a title that has Half-Life already is as the engine gave it`, seen.now === raw && !/half-life: half-life/i.test(seen.now), `(the engine gave "${raw}", stays "${seen.now}")`);
	}
} catch (error) {
	console.error(`check failed: ${error.message}`);
	failed = true;
} finally {
	await chrome.close();
	await new Promise((resolve) => site.close(resolve));
}
console.log(failed ? '\nMISSED' : '\nevery entry has Half-Life in the title of the page, once');
process.exit(failed ? 1 : 0);
