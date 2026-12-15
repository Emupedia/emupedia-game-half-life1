#!/usr/bin/env node
// A ONE-TIME check, not a routine test: that what Export data makes in one browser Import data puts back in another, on the real engine. It needs the game data (the
// game data folder, an argument: Hazard Course is started from it) and a Chrome, so it is not part of `node --test`; run it again when export, import or the saved
// games' storage change.
//
//   node wasm/roundtrip-check.mjs --data=<the game data folder> [--keep=<a folder to leave the exported ZIP in>]
//
// A Chrome with a profile of its own starts Hazard Course, makes two saved games and a key binding with the engine's console, sets a choice of the game bar (the screen effect),
// binds a second key a moment before the export (which the engine has not written: the export asks it to), and exports through the game bar. A second Chrome, another fresh profile, starts Hazard Course too (so that a game is running: its own writes would undo an import that did not stop
// them) and imports the ZIP through the game bar; the page reloads. What is read back: the saved games in the second browser's IndexedDB, the stored settings with the binding, the
// bar's choice, and, after starting the game again, the key bound in the engine and the saved game file in its file system. A third check imports a ZIP that has nothing usable in
// it: the page says so and changes nothing. With --keep, a picture of the engine's own Load game screen is left beside the ZIP, to be looked at: it should list the two imported
// saved games with their pictures (the engine's console is not forwarded to the page, so that is not checked by the script). Prints ok/FAIL lines; exit code 1 on a failure.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from './serve.mjs';
import { launchChrome, sleep } from './shell/tools/lib/chrome.mjs';

const option = (name, fallback) => process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const data = option('data');
if (!data) {
	console.error('usage: node wasm/roundtrip-check.mjs --data=<the game data folder> [--keep=<folder>]');
	process.exit(2);
}
const keep = option('keep');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'ok   ' : 'FAIL '} ${name}${ok || !detail ? '' : `\n      ${detail}`}`); };

const site = createServer({ docs: path.join(root, 'docs'), data: path.resolve(data) });
await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${site.address().port}/emupedia-game-half-life1/`;

const ROWS = `const wait = (ms) => new Promise((r) => setTimeout(r, ms));
	const open = async (label) => { const row = [...document.querySelectorAll('#bar-panel .prow')].find((e) => e.querySelector('.rl').textContent.trim() === label); if (!row) throw new Error('no row ' + label); row.click(); await wait(400); };`;

// a Chrome of its own, with the dialogs the page raises (confirm, alert, the leave guard) recorded and accepted
async function browser(port) {
	const chrome = await launchChrome({ port, headless: 'new', args: ['--disable-extensions', '--disable-component-update', '--disable-background-networking', '--window-size=1280,900', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
	chrome.dialogs = [];
	chrome.onEvent((event) => {
		if (event.method !== 'Page.javascriptDialogOpening') return;
		chrome.dialogs.push({ type: event.params.type, message: event.params.message });
		chrome.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
	});
	return chrome;
}
// loads the page, starts Hazard Course and waits for it to run; window.__mod is the engine's module, to type console commands into
async function startGame(chrome) {
	// Ask before closing the page is turned off before every load: with it on, a reload while the game runs waits for a question that nobody answers
	await chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: "try { localStorage.setItem('half-life.leave', '0'); } catch { /* storage blocked */ }" });
	await chrome.navigate(url);
	await chrome.waitFor(`document.querySelector('.menu button[data-id]')`, 30000, 'the menu');
	await chrome.evaluate(`(() => { const orig = globalThis.Xash3D; globalThis.Xash3D = (o) => { const f = o.onRuntimeInitialized; o.onRuntimeInitialized = function () { window.__mod = this; return f.call(this); }; return orig(o); }; })()`);
	await chrome.evaluate(`document.querySelector('.menu button[data-id]').click()`, { userGesture: true });
	await chrome.waitFor(`window.__mod && document.getElementById('canvas').width > 0 && /^[1-9]\\d* fps$/.test(document.getElementById('fps')?.textContent || '')`, 240000, 'Hazard Course running');
	await sleep(4000);
}
const command = (chrome, text) => chrome.evaluate(`__mod.ccall('Cmd_ExecuteString', null, ['string'], [${JSON.stringify(text)}])`);
// the records of an entry's save database, and the stored settings of the entry, as the page left them
const stored = (chrome) => chrome.evaluate(`(async () => {
	const names = (await indexedDB.databases()).map((d) => d.name);
	const out = { names, files: {}, config: (() => { try { return JSON.parse(localStorage.getItem('emupedia-half-life-settings/hc'))['valve/config.cfg'] ?? null; } catch { return null; } })(), effect: localStorage.getItem('half-life.effect') };
	if (names.includes('/emupedia-half-life-saves/hc')) {
		const db = await new Promise((resolve, reject) => { const r = indexedDB.open('/emupedia-half-life-saves/hc'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
		const store = db.transaction('FILE_DATA').objectStore('FILE_DATA');
		await new Promise((resolve) => { store.openCursor().onsuccess = (e) => { const c = e.target.result; if (!c) return resolve(); if (c.value.contents) out.files[c.key.split('/').pop()] = c.value.contents.length; c.continue(); }; });
		db.close();
	}
	return out;
})()`);

let first = null, second = null, zip = null;
try {
	// ---- the first browser: play a little, export
	first = await browser(9371);
	await startGame(first);
	await command(first, 'save rt1'); await sleep(1500);
	await command(first, 'save rt2'); await sleep(1500);
	await command(first, 'bind "j" "+jump"');
	await command(first, 'host_writeconfig');
	await first.evaluate(`(() => { const s = document.getElementById('effect'); s.value = 'grayscale'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
	await sleep(5000);
	const before = await stored(first);
	check('the first browser has two saved games and the binding', ['rt1.bmp', 'rt1.sav', 'rt2.bmp', 'rt2.sav'].every((name) => name in before.files) && /bind\s+"?j"?\s+"\+jump"/.test(before.config || ''), JSON.stringify(before).slice(0, 300));
	await command(first, 'bind "k" "+use"');                                    // (made now, and the engine has not written it: the export has to ask it to)

	const exported = await first.evaluate(`(async () => {
		${ROWS}
		const caught = [];
		const click = HTMLAnchorElement.prototype.click;
		HTMLAnchorElement.prototype.click = function () { if (this.download) caught.push(this.href); else click.call(this); };
		document.querySelector('#b-settings').click();
		await wait(600);
		await open('Game');
		await open('Export data');
		await wait(2000);
		if (!caught.length) return null;
		const bytes = new Uint8Array(await (await fetch(caught[0])).arrayBuffer());
		let text = '';
		for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
		return btoa(text);
	})()`);
	check('Export data downloads a ZIP', typeof exported === 'string' && exported.length > 1000);
	zip = Buffer.from(exported, 'base64');
	if (keep) { fs.mkdirSync(keep, { recursive: true }); fs.writeFileSync(path.join(keep, 'half-life-roundtrip.zip'), zip); }
	const { readZip } = await import(pathToFileUrl(path.join(root, 'wasm', 'shell', 'web', 'zip.js')));
	const unpacked = await readZip(new Uint8Array(zip));
	const entries = unpacked.map((e) => e.path).sort();
	check('the ZIP has the saved games and the config in the game\'s own folders, and the page\'s settings',
		entries.join() === 'half-life-web-settings.json,hc/valve/config.cfg,hc/valve/save/rt1.bmp,hc/valve/save/rt1.sav,hc/valve/save/rt2.bmp,hc/valve/save/rt2.sav', entries.join());
	const exportedConfig = new TextDecoder().decode(unpacked.find((e) => e.path === 'hc/valve/config.cfg')?.bytes ?? new Uint8Array());
	check('the export has the key that was bound a moment before it, which the engine had not written yet, and the one it had',
		/bind\s+"?k"?\s+"\+use"/.test(exportedConfig) && /bind\s+"?j"?\s+"\+jump"/.test(exportedConfig), exportedConfig.slice(0, 300));
	await first.close(); first = null;

	// ---- the second browser: a game is running, then the import
	second = await browser(9372);
	await startGame(second);
	const empty = await stored(second);
	check('the second browser starts with none of it', !Object.keys(empty.files).some((f) => f.startsWith('rt')) && empty.effect !== 'grayscale');
	const imported = await second.evaluate(`(async () => {
		${ROWS}
		window.__stillHere = true;
		const bytes = Uint8Array.from(atob(${JSON.stringify(exported)}), (c) => c.charCodeAt(0));
		const input = document.getElementById('pick-import');
		const transfer = new DataTransfer();
		transfer.items.add(new File([bytes], 'half-life-save-data.zip'));
		input.files = transfer.files;
		input.dispatchEvent(new Event('change'));
		return true;
	})()`);
	await sleep(7000);                                                          // (the question, the writes, the reload)
	const asked = second.dialogs.find((d) => d.type === 'confirm');
	check('the page asks what it will import, naming Hazard Course and the saved games', Boolean(imported) && /Hazard Course/.test(asked?.message || '') && /2 saved games/.test(asked?.message || ''), asked?.message || 'no question');
	await second.waitFor(`document.querySelector('.menu button[data-id]')`, 60000, 'the page after the import');
	const reloaded = await second.evaluate(`window.__stillHere === undefined && performance.getEntriesByType('navigation')[0].type === 'reload'`);
	check('the page reloaded itself after the import', reloaded);
	const after = await stored(second);
	check('the saved games of the first browser are in the second\'s IndexedDB, not undone by the game that was running',
		['rt1.bmp', 'rt1.sav', 'rt2.bmp', 'rt2.sav'].every((name) => after.files[name] === before.files[name]), JSON.stringify(after.files));
	check('its stored settings have the binding, and the choice of the game bar came with them', /bind\s+"?j"?\s+"\+jump"/.test(after.config || '') && after.effect === 'grayscale', `effect ${after.effect}; ${(after.config || '').slice(0, 120)}`);

	// ---- the game starts again with it
	await startGame(second);
	const engine = await second.evaluate(`({ key: __mod.ccall('Wasm_KeyBinding', 'string', ['string'], ['j']), save: __mod.FS.analyzePath('/rodir/valve/save/rt1.sav').exists, other: __mod.FS.analyzePath('/rodir/valve/save/rt2.sav').exists })`);
	check('in the engine the key is bound and the saved games are in its folder', engine.key === '+jump' && engine.save && engine.other, JSON.stringify(engine));

	// ---- the engine lists the imported saved games: its own Load game screen reads their headers and pictures. The engine's console is not forwarded to the page, so this is
	// a picture for a person to look at (it needs --keep), not a check
	await command(second, 'menu_loadgame');
	await sleep(3500);
	if (keep) {
		const { data: png } = await second.send('Page.captureScreenshot', { format: 'png' });
		fs.mkdirSync(keep, { recursive: true });
		fs.writeFileSync(path.join(keep, 'half-life-roundtrip-load-game.png'), Buffer.from(png, 'base64'));
		console.log(`      (the engine's Load game screen is in ${path.join(keep, 'half-life-roundtrip-load-game.png')}: it should list the two saved games with their pictures)`);
	} else {
		console.log('      (pass --keep=<folder> to get a picture of the engine\'s Load game screen, which should list the two saved games)');
	}
	await command(second, 'escape');

	// ---- a file with nothing usable changes nothing and says so
	const dialogs = second.dialogs.length, files = JSON.stringify((await stored(second)).files);
	await second.evaluate(`(async () => {
		const { makeZip } = await import('./shell/zip.js');
		const zip = makeZip([{ name: 'hc/valve/save/junk.sav', bytes: new TextEncoder().encode('this is not a saved game at all') }, { name: 'notes.txt', bytes: new TextEncoder().encode('hello') }]);
		const input = document.getElementById('pick-import');
		const transfer = new DataTransfer();
		transfer.items.add(new File([zip], 'junk.zip'));
		input.files = transfer.files;
		input.dispatchEvent(new Event('change'));
	})()`);
	await sleep(2500);
	const said = second.dialogs.slice(dialogs).find((d) => d.type === 'alert');
	check('a ZIP with nothing usable in it is said to have nothing, and nothing changes', /nothing in the chosen file/i.test(said?.message || '') && JSON.stringify((await stored(second)).files) === files, said?.message || 'no message');
} catch (error) {
	check('the round trip ran to its end', false, error.stack || error.message);
} finally {
	await first?.close();
	await second?.close();
	await new Promise((resolve) => site.close(resolve));
}
const failed = results.filter((ok) => !ok).length;
console.log(failed ? `${failed} failed` : `${results.length} passed`);
process.exit(failed ? 1 : 0);

function pathToFileUrl(file) {
	return `file:///${path.resolve(file).replace(/\\/g, '/')}`;
}
