#!/usr/bin/env node
// A ONE-TIME check, not a routine test: a game that is being played alone is paused when the page is hidden, on the real engine (web/auto-pause.js, recipe/patches/engine-pause-export.patch). It needs the game data
// (the game data folder, an argument) and a Chrome with a graphics card, so it is not part of `node --test`; run it again when the engine patch, the page's handling of a hidden page or the engine changes.
//
//   node wasm/pause-check.mjs --data=<the game data folder> [--docs=<folder to serve instead of docs/>] [--entry=hl1]
//
// The window of the page is minimised over the DevTools protocol, which hides the page for real (the frames stop), and brought back. Whether the game is paused is seen on the picture: the game starts in the
// tram of its first level, whose scenery goes by, so two pictures of its middle a moment apart differ while the game runs and are the same while it is paused. The pause command (the player's pause key, which
// toggles) is typed to pause and to unpause as a player would:
//   - a level that is being played: hidden, it is paused by the page; shown again it is still paused, and a click on the game (a press and a release, as one that takes the mouse again) takes it up;
//   - a game that the player paused: hiding the page leaves it paused (the page did not turn the pause off, as the toggling command would), and a click does not take it up;
//   - a pause of the page that the player ended and made again: it is the player's, and a click does not take it up;
//   - the in-game menu open (togglemenu, as Escape does; it stops the game while it is open): hiding the page does not pause the game for after the menu (the engine has nothing to pause, and closing the menu goes on with the game).
// Exit code 1 on a MISS.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from './serve.mjs';
import { launchChrome, sleep } from './shell/tools/lib/chrome.mjs';

const option = (name, fallback) => process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const data = option('data');
if (!data) {
	console.error('usage: node wasm/pause-check.mjs --data=<the game data folder> [--docs=<folder>] [--entry=hl1]');
	process.exit(2);
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const docs = path.resolve(option('docs', path.join(root, 'docs')));
const entry = option('entry', 'hl1');

const site = createServer({ docs, data: path.resolve(data) });
await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${site.address().port}/emupedia-game-half-life1/`;
const chrome = await launchChrome({
	port: 9388, headless: false,
	args: ['--disable-extensions', '--disable-component-update', '--disable-background-networking', '--window-position=-32000,0', '--window-size=1280,900', '--force-device-scale-factor=1', '--ignore-gpu-blocklist',
		'--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'],
});

let failed = false;
const check = (name, ok, detail = '') => { if (!ok) failed = true; console.log(`${ok ? 'ok   ' : 'MISS '} ${name}  ${detail}`); };
const stamp = () => new Date().toTimeString().slice(0, 8);
const say = (text) => console.log(`${stamp()}      ${text}`);

const command = (text) => chrome.evaluate(`__mod.ccall('Cmd_ExecuteString', null, ['string'], [${JSON.stringify(text)}])`);
const key = async (name, code, vk) => { for (const type of ['rawKeyDown', 'keyUp']) await chrome.send('Input.dispatchKeyEvent', { type, key: name, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }); };

// the right of the middle of the picture, as it is now (the in-game menu's own lettering and cursor move at the left)
const middle = async () => (await chrome.send('Page.captureScreenshot', { format: 'png', clip: { x: 820, y: 250, width: 400, height: 300, scale: 1 } })).data;
/** the share of the pixels in the right of the middle of the picture that changed between two looks a moment apart: more than a five hundredth while the game runs (the tram's scenery is dark and slow in places), none while it is paused */
const moved = async () => {
	const first = await middle();
	await sleep(700);
	const second = await middle();
	return chrome.evaluate(`(async () => {
		const read = async (png) => { const i = new Image(); i.src = 'data:image/png;base64,' + png; await i.decode(); const c = new OffscreenCanvas(i.width, i.height), g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; };
		const a = await read(${JSON.stringify(first)}), b = await read(${JSON.stringify(second)});
		let changed = 0;
		for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 12) changed++;
		return changed / (a.length / 4);
	})()`);
};
const runs = async () => (await moved()) > 0.002;

let windowId;
const waitForPage = async (expression, limit = 6000) => {
	for (const end = Date.now() + limit; Date.now() < end;) {
		if (await chrome.evaluate(expression)) return true;
		await sleep(100);
	}
	return false;
};
const hideAndShow = async () => {
	await chrome.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'minimized' } });
	const hidden = await waitForPage("document.visibilityState === 'hidden'");
	await sleep(500);
	await chrome.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } });
	const shown = await waitForPage("document.visibilityState === 'visible'");
	await sleep(1500);                                                          // (the frames come back)
	return hidden && shown;
};

try {
	await chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('half-life.leave', '0'); localStorage.setItem('hl1-intro-seen', '1'); } catch {}` });
	await chrome.navigate(url);
	await chrome.waitFor(`document.querySelector('.menu button[data-id="${entry}"]')`, 30000, 'the menu');
	// the engine's module, for the commands
	await chrome.evaluate(`(() => { const orig = globalThis.Xash3D; globalThis.Xash3D = (o) => { const f = o.onRuntimeInitialized; o.onRuntimeInitialized = function () { window.__mod = this; return f.call(this); }; return orig(o); }; })()`);
	await chrome.evaluate(`document.querySelector('.menu button[data-id="${entry}"]').click()`, { userGesture: true });
	const awake = setInterval(() => chrome.send('Page.bringToFront').catch(() => {}), 3000);
	try {
		await chrome.waitFor(`window.__mod && /^[1-9]\\d* fps$/.test(document.getElementById('fps')?.textContent || '')`, 480000, `${entry} running`);
	} finally { clearInterval(awake); }
	await sleep(6000);
	await chrome.evaluate(`document.getElementById('canvas').focus()`);
	({ windowId } = await chrome.send('Browser.getWindowForTarget'));

	check(`${entry}: the game runs, and the check can see it (the picture changes)`, await runs());

	// a click on the game, as the one that takes the mouse again (a press and a release in the middle of the canvas)
	const clickGame = async () => {
		const [x, y] = await chrome.evaluate("(() => { const r = document.getElementById('canvas').getBoundingClientRect(); return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)]; })()");
		await chrome.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
		for (const type of ['mousePressed', 'mouseReleased']) await chrome.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 });
		await sleep(900);                                                          // (the page asks the engine a moment after the click, and the picture then moves)
	};
	const playerPause = async () => { await command('pause'); await sleep(800); };

	// 1. a level that is being played
	say('a level that is being played: hide the page');
	check(`${entry}: the page can be hidden for real`, await hideAndShow());
	check(`${entry}: hiding the page pauses a game that is being played (the picture stands still when the page is shown)`, !(await runs()));
	await clickGame();
	check(`${entry}: a click on the game takes up a game that the page paused`, await runs());

	// 2. a game that the player paused
	say('a game that the player paused: hide the page, click');
	await playerPause();
	check(`${entry}: the player's pause stops the game`, !(await runs()));
	await clickGame();
	check(`${entry}: a click does not end a pause that the player made`, !(await runs()));
	await hideAndShow();
	check(`${entry}: hiding the page leaves it paused (the page did not turn the pause off)`, !(await runs()));
	await clickGame();
	check(`${entry}: and a click still does not take it up (the pause is the player's own)`, !(await runs()));
	await playerPause();
	check(`${entry}: the pause command goes on with the game`, await runs());

	// a pause of the page that the player has ended and made again is the player's: a click does not take it up
	say('a pause of the page that the player ended and made again: click');
	await hideAndShow();
	check(`${entry}: the page pauses the game again`, !(await runs()));
	await playerPause();
	check(`${entry}: the player ends it with the pause command`, await runs());
	await playerPause();
	await clickGame();
	check(`${entry}: a pause that the player made after the one of the page was ended is not taken up by a click`, !(await runs()));
	await playerPause();
	check(`${entry}: and the pause command goes on with the game`, await runs());

	// 3. the in-game menu open (togglemenu, the console command that Escape runs)
	say('the in-game menu open: hide the page');
	await command('togglemenu');
	await sleep(2000);
	await hideAndShow();
	// (the menu draws its own picture all over the screen, so the game behind it cannot be seen: the engine is asked, which pauses a game that is being played, and answers 0 and does nothing when it has nothing to pause)
	const answer = await chrome.evaluate(`__mod.ccall('Wasm_PausePlayingAlone', 'number', [], [])`);
	check(`${entry}: with the menu open there is nothing for the page to pause (the engine answers 0)`, answer === 0, `(it answered ${answer})`);
	await command('togglemenu');
	await sleep(2500);
	check(`${entry}: and the game goes on when the menu is closed (hiding the page did not pause it)`, await runs());
} catch (error) {
	console.error(`check failed: ${error.message}`);
	failed = true;
} finally {
	await chrome.close();
	site.close();
}
console.log(failed ? 'MISS: see above' : 'all ok');
process.exit(failed ? 1 : 0);
