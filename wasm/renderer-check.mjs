// A ONE-TIME check, not a routine test: the two renderers on the real engine, switched as a player switches them: from the game bar's Video, and from Apply of the game's own Video modes
// screen. The game must come back where it was, with the other renderer; with the software one, loading the map that is running again must not freeze the page (ref-soft-decal-loop.patch).
// Run it when web/renderer.js, the shell's Renderer row, the renderer patches or the engine change.
//
//   node wasm/renderer-check.mjs --data=<the game data folder> [--docs=<folder to serve instead of docs/>] [--entries=hc,hl1] [--keep=<folder for the pictures>]
//
// Exit code 1 on a MISS.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from './serve.mjs';
import { launchChrome, sleep } from './shell/tools/lib/chrome.mjs';

const option = (name, fallback) => process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const data = option('data');
if (!data) {
	console.error('usage: node wasm/renderer-check.mjs --data=<the game data folder> [--docs=<folder>] [--entries=hc,hl1] [--keep=<folder>]');
	process.exit(2);
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const docs = path.resolve(option('docs', path.join(root, 'docs')));
const entries = option('entries', 'hc,hl1').split(',');
const keep = option('keep');

const site = createServer({ docs, data: path.resolve(data) });
await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${site.address().port}/emupedia-game-half-life1/`;
const chrome = await launchChrome({
	port: 9371, headless: false,
	args: ['--disable-extensions', '--disable-component-update', '--disable-background-networking', '--window-position=-32000,0', '--window-size=1280,840', '--force-device-scale-factor=1', '--ignore-gpu-blocklist',
		'--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'],
});

let failed = false;
const step = (text) => console.log(`${new Date().toTimeString().slice(0, 8)}      ${text}`);
const check = (name, ok, detail = '') => { if (!ok) failed = true; console.log(`${ok ? 'ok   ' : 'MISS '} ${name}  ${detail}`); };
const picture = async (name) => { if (keep) { fs.mkdirSync(keep, { recursive: true }); fs.writeFileSync(path.join(keep, `renderer-${name}.png`), Buffer.from((await chrome.send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); } };
const answer = (expression, ms = 20000) => Promise.race([chrome.evaluate(expression, { userGesture: true }), sleep(ms).then(() => { throw new Error(`the page did not answer: ${expression.slice(0, 60)}`); })]);
const command = (text) => answer(`window.__mod.ccall('Cmd_ExecuteString', null, ['string'], [${JSON.stringify(text)}])`);
const cvar = (name) => answer(`window.__mod.ccall('Wasm_CvarString', 'string', ['string'], [${JSON.stringify(name)}])`);
// where the player stands, from the engine's log
const position = async () => {
	await command('viewpos');
	const text = await answer(`new TextDecoder().decode(window.__mod.FS.readFile('/rodir/engine.log'))`);
	return /org \(([^)]*)\)(?![\s\S]*org \()/.exec(text)?.[1].trim().split(/\s+/).map(Number) ?? [];
};
const near = (a, b) => a.length === 3 && b.length === 3 && a.every((v, i) => Math.abs(v - b[i]) < 16);
// the game is up and drawing, on a map, with this renderer
const playing = async (renderer, limit = 180) => {
	for (let i = 0; i < limit * 2; i++) {
		await sleep(500);
		try {
			if (await answer(`!!window.__mod && /^[1-9]\\d* fps$/.test(document.getElementById('fps')?.textContent || '')`) && Number(await cvar('host_serverstate')) === 2 && await cvar('r_refdll_loaded') === renderer) { await sleep(2500); return true; }
		} catch { /* between two pages */ }
	}
	return false;
};
const fetched = () => answer(`performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /libref_/.test(n)).map((n) => /libref_\\w+/.exec(n)[0])`);
// the panel, as a player uses it: rows by their labels
const PICK = (choice) => `(async () => {
	const wait = (ms) => new Promise((r) => setTimeout(r, ms));
	const row = (label) => [...document.querySelectorAll('#bar-panel .prow')].find((e) => e.querySelector('.rl')?.textContent.trim() === label);
	if (!document.querySelector('#bar-panel .prow')) { document.querySelector('#b-settings').click(); await wait(600); }
	while (document.querySelector('#bar-panel .prow.back')) { document.querySelector('#bar-panel .prow.back').click(); await wait(300); }
	row('Video').click(); await wait(500);
	const shown = row('Renderer').querySelector('.rv').textContent.trim();
	row('Renderer').click(); await wait(500);
	const choices = [...document.querySelectorAll('#bar-panel .prow:not(.back)')];
	const labels = choices.map((e) => e.textContent.trim());
	setTimeout(() => choices.find((e) => e.textContent.trim().startsWith(${JSON.stringify(choice)})).click(), 100);
	return { shown, labels };
})()`;
const click = async (x, y) => {
	await chrome.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
	await sleep(300);
	for (const type of ['mousePressed', 'mouseReleased']) await chrome.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
	await sleep(700);
};

try {
	await chrome.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
	await chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
		try { localStorage.setItem('half-life.leave', '0'); localStorage.setItem('hl1-intro-seen', '1'); } catch {}
		let real; window.__mod = null;
		const kept = (o) => { o.arguments = ['-log', ...o.arguments]; const ready = o.onRuntimeInitialized; o.onRuntimeInitialized = function () { window.__mod = this; return ready.call(this); }; return real(o); };
		Object.defineProperty(window, 'Xash3D', { configurable: true, get: () => real && kept, set: (v) => { real = v; } });
	})()` });

	for (const entry of entries) {
		step(`${entry}: start`);
		await chrome.navigate('about:blank');
		await sleep(500);
		await chrome.navigate(url);
		await chrome.waitFor(`document.querySelector('.menu button[data-id="${entry}"]')`, 60000, 'the menu');
		await answer(`localStorage.removeItem('half-life.renderer'); sessionStorage.clear()`);
		await answer(`document.querySelector('.menu button[data-id="${entry}"]').click()`);
		check(`${entry}: the game starts with WebGL 2`, await playing('webgl2'));
		check(`${entry}: only the WebGL renderer was fetched`, JSON.stringify(await fetched()) === '["libref_webgl2"]', JSON.stringify(await fetched()));
		// a map on which one stands still: the full game's own first is a ride on a tram, which moves whatever the renderer
		const map = { hc: 't0a0', hl1: 'c1a0' }[entry];
		await command('sv_cheats 1'); await command('scr_conspeed 100000'); await command('god');
		if (entry === 'hl1') { await command(`map ${map}`); await sleep(5000); }
		await command('+forward'); await sleep(1200); await command('-forward'); await sleep(1500);
		const stood = await position();
		await picture(`${entry}-1-webgl`);

		step(`${entry}: pick Software in the game bar`);
		const bar = await answer(PICK('Software'));
		check(`${entry}: the bar's Renderer says WebGL 2 and offers both`, bar.shown === 'WebGL 2' && JSON.stringify(bar.labels) === '["✓WebGL 2","Software"]', JSON.stringify(bar));
		await sleep(1500);
		check(`${entry}: the game comes back with the software renderer`, await playing('soft'));
		const soft = await position();
		check(`${entry}: where it was`, near(stood, soft), `${stood} -> ${soft}`);
		check(`${entry}: only the software renderer was fetched`, JSON.stringify(await fetched()) === '["libref_soft"]', JSON.stringify(await fetched()));
		check(`${entry}: the restart's save is not left among the player's`, await answer(`!window.__mod.FS.readdir('/rodir/valve/save').some((n) => n.startsWith('_restart'))`));
		await picture(`${entry}-2-software`);

		step(`${entry}: the same map again, a restart and a quick load, with the software renderer`);
		for (const text of [`map ${map}`, `map ${map}`, 'restart', 'save quick', 'load quick']) {
			await command(text);
			await sleep(4000);
		}
		check(`${entry}: loading the running map again does not freeze the page`, await playing('soft', 30));

		step(`${entry}: pick WebGL in the game's own Video modes`);
		await command('menu_vidmodes');
		await sleep(2500);
		await picture(`${entry}-3-video-modes`);
		// the Renderer box of the screen (its left arrow), then Apply: the menu is drawn on a 768-high grid scaled to the window
		const scale = 720 / 768;
		await click(Math.round(96 * scale), Math.round(496 * scale));
		await picture(`${entry}-4-video-modes-picked`);
		await click(Math.round(105 * scale), Math.round(254 * scale));
		check(`${entry}: Apply starts the game again with WebGL 2`, await playing('webgl2', 90), `${await cvar('r_refdll_loaded').catch(() => '?')}`);
		check(`${entry}: the choice is kept`, await answer(`localStorage.getItem('half-life.renderer')`) === 'webgl2');
		await picture(`${entry}-5-webgl-again`);
	}
} catch (error) {
	check('the check ran to its end', false, error.message);
	await picture('failed').catch(() => {});
} finally {
	await answer(`localStorage.removeItem('half-life.renderer')`, 5000).catch(() => {});
	await chrome.close();
	site.close();
}
console.log(failed ? 'MISSED' : 'all ok');
process.exit(failed ? 1 : 0);
