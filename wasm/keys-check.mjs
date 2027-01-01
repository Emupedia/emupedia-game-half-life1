#!/usr/bin/env node
// A ONE-TIME check, not a routine test: the keys that a new game starts with, on the real engine. A game that has a kb_def.lst (Retail, Hazard Course, Uplink) is to start with the keys of
// that file and no others, which is what the Use Defaults button of the in-game Controls screen leaves: it unbinds every key and binds those. It started with the engine's own keys instead
// (the keypad's arrows, the gamepad's buttons), without WASD. It needs the game data (the game data folder, an argument) and a Chrome with a graphics card, so it is not
// part of `node --test`; run it again when web/keys.js, the launcher or the games' data change.
//
//   node wasm/keys-check.mjs --data=<the game data folder> [--docs=<folder to serve instead of docs/>] [--entries=hl1,hc,uplink,opfor,bshift] [--profiles=new,played,kept]
//
// Every entry is started with nothing kept (a new browser profile: new) and then with the engine's own keys stored, as a game played before the first game started with its own keys has them
// (played: wasm/test/old-config-fixture.mjs), and with the keys that the page kept before it arranged the movement keys (kept: the arrows turn, the comma and the period step to the sides; the page changes
// those four once, settings.js, VERSION 3), and the engine is asked what each key does (Wasm_KeyBinding, the export that the game bar's key screens use):
//   - the keys of the file: each does what the file says, but for F6 and F7, which are Quick save and Quick load in the words that the menu looks them up by;
//   - the gamepad's buttons: they keep what the engine gives them (Use Defaults would take them, and nothing of the file gives them an action);
//   - no others: every other key of the keyboard and the mouse is unbound (so that the Controls screen is what Use Defaults gives, and a key of the engine's own, such as the keypad's, is
//     not a second key for an action).
// Exit code 1 on a MISS.

import { testProgress } from './progress.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from './serve.mjs';
import { launchChrome, sleep } from './shell/tools/lib/chrome.mjs';
import { ENGINE_KEYS } from './web/key-names.js';
import { GAMEPAD_KEYS, arrangeMovementKeys } from './web/keys.js';
import { parseDefaults } from './web/key-lists.js';
import { readZip } from './web/zip.js';
import { oldConfig } from './test/old-config-fixture.mjs';
import { KEEP_ENGINE } from './engine-hook.mjs';

const option = (name, fallback) => process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const data = option('data');
if (!data) {
	console.error('usage: node wasm/keys-check.mjs --data=<the game data folder> [--docs=<folder>] [--entries=hl1,hc,uplink,opfor,bshift] [--profiles=new,played,kept]');
	process.exit(2);
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const docs = path.resolve(option('docs', path.join(root, 'docs')));
const entries = option('entries', 'hl1,hc,uplink,opfor,bshift').split(',');
// a new profile, and one that has the engine's own keys stored (a game played before the first game started with its own keys)
const profiles = option('profiles', 'new,played,kept').split(',');
const ZIPS = { hl1: 'hl1.zip', hc: 'hc.zip', uplink: 'uplink.zip', opfor: 'opfor.zip', bshift: 'bshift.zip', hldm: 'hldm.zip' };
const FOLDERS = { opfor: 'gearbox', op4: 'gearbox', bshift: 'bshift' }; // a mod's list is in its own folder
const QUICK = { f6: 'save quick', f7: 'load quick' };

const site = createServer({ docs, data: path.resolve(data) });
await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${site.address().port}/emupedia-game-half-life1/`;
const chrome = await launchChrome({
	port: 9365, headless: false,
	args: ['--disable-extensions', '--disable-component-update', '--disable-background-networking', '--window-position=-32000,0', '--window-size=1280,900', '--force-device-scale-factor=1', '--ignore-gpu-blocklist',
		'--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'],
});

let failed = false;
const progress = testProgress('keys');
const check = (name, ok, detail) => { progress.step(name); if (!ok) failed = true; console.log(`${ok ? 'ok   ' : 'MISS '} ${name}  ${detail}`); };
const binding = (name) => chrome.evaluate(`__mod.ccall('Wasm_KeyBinding', 'string', ['string'], [${JSON.stringify(name)}])`);

try {
	for (const profile of profiles) for (const entry of entries) {
		const label = profile === 'new' ? entry : profile === 'played' ? `${entry} (played before)` : `${entry} (kept before the movement keys were arranged)`;
		// the keys the file says: the data's kb_def.lst, as the game's own list reads it
		const files = await readZip(new Uint8Array(fs.readFileSync(path.join(path.resolve(data), ZIPS[entry]))));
		const list = files.find((f) => f.path === `${FOLDERS[entry] ?? 'valve'}/gfx/shell/kb_def.lst`);
		// (the page changes four lines of it before the game starts: the arrows step to the sides and the comma and the period turn, arrangeMovementKeys)
		const arranged = new Map([['valve/gfx/shell/kb_def.lst', list.bytes]]);
		arrangeMovementKeys(arranged);
		const defaults = parseDefaults(new TextDecoder().decode(arranged.get('valve/gfx/shell/kb_def.lst')));
		const said = (key) => defaults.find((d) => d.key === key)?.action;
		if (said('LEFTARROW') !== '+moveleft' || said('RIGHTARROW') !== '+moveright' || said(',') !== '+left' || said('.') !== '+right' || said('a') !== '+moveleft' || said('d') !== '+moveright') throw new Error(`${entry}: the keys of the list are not arranged: ${['LEFTARROW', 'RIGHTARROW', ',', '.', 'a', 'd'].map((k) => `${k} ${said(k)}`).join(', ')}`);
		const wanted = new Map(defaults.map(({ key, action }) => [key.toLowerCase(), QUICK[key.toLowerCase()] ?? action]));
		for (const [key, action] of Object.entries(QUICK)) wanted.set(key, action);
		// (the buttons of a gamepad keep what the engine gives them: web/keys.js)
		for (const [key, action] of GAMEPAD_KEYS) if (!wanted.has(key.toLowerCase())) wanted.set(key.toLowerCase(), action);
		// the one key that the engine names twice: a raw ";" ends a command, so the page says SEMICOLON for it (key-names.js), and the file's ";" is that key
		if (wanted.has(';')) wanted.set('semicolon', wanted.get(';'));

		// the copy that the page kept for the entry before it arranged the movement keys: the engine's config with the keys of the list as the data has them (the arrows turn, the comma and the period step), the quick save
		// keys and the gamepad's buttons, as the page started the game with them then
		const oldDefaults = parseDefaults(new TextDecoder().decode(list.bytes));
		const keptLines = ['unbindall', ...oldDefaults.map(({ key, action }) => `bind "${key === '\\' ? '0x5c' : key}" "${QUICK[key.toLowerCase()] ?? action}"`), ...GAMEPAD_KEYS.map(([key, action]) => `bind "${key}" "${action}"`)];
		const kept = ['//=====', '//\tGenerated by Xash3D FWGS (-1)', '//=====', ...keptLines, 'sensitivity "3"', ''].join('\r\n');
		// a new profile: nothing kept; or one with the engine's own keys stored, as the page before kept them (the page's own pref for Ask before closing the page is turned off, which has nothing to do with the keys)
		await chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: "try { localStorage.setItem('half-life.leave', '0'); localStorage.setItem('hl1-intro-seen', '1'); } catch { /* storage blocked */ }" });
		await chrome.navigate(url);
		await chrome.waitFor(`document.querySelector('.menu button[data-id="${entry}"]')`, 30000, 'the menu');
		await chrome.evaluate(profile === 'new' ? `localStorage.removeItem('emupedia-half-life-settings/${entry}')` : `localStorage.setItem('emupedia-half-life-settings/${entry}', ${JSON.stringify(JSON.stringify({ 'valve/config.cfg': profile === 'kept' ? kept : oldConfig(), version: 2 }))})`);
		await chrome.evaluate(KEEP_ENGINE);
		await chrome.evaluate(`document.querySelector('.menu button[data-id="${entry}"]').click()`, { userGesture: true });
		const awake = setInterval(() => chrome.send('Page.bringToFront').catch(() => {}), 3000);
		try {
			await chrome.waitFor(`window.__mod && /^[1-9]\\d* fps$/.test(document.getElementById('fps')?.textContent || '')`, 480000, `${entry} running`);
		} finally {
			clearInterval(awake);
		}
		await sleep(4000);

		const wrong = [], extra = [];
		for (const [key, action] of wanted) {
			const has = await binding(key);
			if (has !== action) wrong.push(`${key} is "${has}", not "${action}"`);
		}
		for (const name of ENGINE_KEYS) {
			if (wanted.has(name.toLowerCase())) continue;
			const has = await binding(name);
			if (has) extra.push(`${name} "${has}"`);
		}
		check(`${label}: the keys of its kb_def.lst do what the file says`, wrong.length === 0, `(${wanted.size} keys; ${wrong.slice(0, 6).join('; ') || 'all as they should be'})`);
		check(`${label}: no other key is bound (no keypad arrows, no gamepad buttons of the engine's own)`, extra.length === 0, `(${extra.slice(0, 8).join('; ') || 'none'}${extra.length > 8 ? `, and ${extra.length - 8} more` : ''})`);
	}
} catch (error) {
	console.error(`check failed: ${error.message}`);
	failed = true;
} finally {
	await chrome.close();
	await new Promise((resolve) => site.close(resolve));
}
console.log(failed ? '\nMISSED' : '\nevery entry starts with the keys of its kb_def.lst and no others');
process.exit(failed ? 1 : 0);
