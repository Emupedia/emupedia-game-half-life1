#!/usr/bin/env node
// Guards against faults that got past the tests and past the comparison of two builds, and were found later. Each is named for what went wrong, and judges one site by itself: a fault that two builds
// share shows in no comparison of them (Quit was broken in both). It needs the game data and a Chrome with a graphics card, so it is not part of `node --test`; the regression harness runs it on every
// build it is given (--suites=guards), and it is run before a publish. A fault found late gets its guard here.
//
//   node wasm/guards-check.mjs --data=<the game data folder> [--docs=<folder to serve instead of docs/>] [--only=<regular expression of guard names>] [--entries=hc,uplink,...] [--maps=all|start] [--pictures=<folder>] [--verbose]
//
// The guards, and what each caught:
//   quit      Quit (the menu's dialog, or typed) left a black page and then an error dialog, in both renderers
//   colour    the software renderer drew the soft glows behind the title as hard yellow and purple rings, and tinted purple all that a dialog darkens
//   defaults  with the software renderer the menu starts with its bitmaps and the older background, with WebGL 2 with its fonts and the HD one
//   files     sounds that games ask for were not in their archives, and later the texture files of models that were added to them: every map of every entry is loaded (--maps=start:
//             only the one it starts on), and no file is missing but those that known-missing.json says its data has not got
//   layout    an entry lay over another; the bar of a download lay over the entries, was off the middle of the page; the entries, and the sizes said beside them, changed after the page was first drawn
//   limit     a frame rate chosen in the game bar was not held to
//   pace      under vsync the engine held the browser's frames to a limit of its own: every other frame skipped on a fast display, and for ever under a clock that stands still
//   reload    the software renderer froze the page when a map that had been shot at was loaded again
//   cast      the software renderer tinted dim places of the world green
//   bots      the bots of Deathmatch, added as the map came up, were refused ("Server use invalid protocol")
//   background the start page lost the HD picture with the software renderer, or with the game's HD backgrounds switched off
//   microphone Deathmatch asked for the microphone as its match started
//   edge      the software renderer stretched sideways what started left of the screen: the glows of the title, the left tiles of the background
//   output    the software renderer draws through WebGL, on the one canvas of both renderers: not sheared at a width that is no multiple of four, and counted by the game bar
//   swap      a change of renderer in a running game: the picture after it is the one that a start in that renderer draws, in every entry; decals, memory, the menu, the console, a map that
//             loads, a saved game, a resize, a hidden page and Quit after it
//   tiles     walls tiled at random were arranged the same way at every start (a fixed number, put in for the change of renderer) where they follow the clock
//   lost      a lost WebGL context left a black screen while the game ran on, with nothing said
//   saved     the page was given what lay in freed memory in place of the path of a file that was written, the save's own among them
//   small     the menu stopped the game in a window of 40 pixels or less in height, or a few in width (remainder by zero)
// Exit code 1 on a MISS.

import { testProgress } from './progress.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GAMES } from './web/games.js';
import { keepPicture, openBrowser, serveSite, sleep } from './regress/browser.mjs';
import { entryMaps } from './regress/suites.mjs';

const option = (name, fallback) => process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const data = option('data', process.env.HL_DATA);
if (!data) {
	console.error('usage: node wasm/guards-check.mjs --data=<the game data folder> [--docs=<folder>] [--only=<regular expression>] [--entries=] [--pictures=<folder>]');
	process.exit(2);
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const docs = path.resolve(option('docs', path.join(root, 'docs')));
const only = option('only') ? new RegExp(option('only')) : null;
const entries = option('entries')?.split(',') ?? GAMES.filter((game) => !game.disabled).map((game) => game.id);
const pictures = option('pictures');
const verbose = process.argv.includes('--verbose'); // (what each guard measured, also where it passes)
const RENDERERS = ['webgl2', 'soft'];
// the files that a map of an entry asks for and the game never shipped (the installed game has none of them: a wrong folder, a name past the last of its numbers), each left as it is, as silent as in
// the original. An entry that is not named there misses nothing
const KNOWN_MISSING = JSON.parse(fs.readFileSync(new URL('./regress/known-missing.json', import.meta.url), 'utf8'));
// (a model whose textures are in a second file says only that it has none: that file's name is the model's with a t)
const textureFileIn = (line) => /Mod_LoadStudioModel: ([\w!./-]+)\.mdl missing textures file/i.exec(line)?.[1].concat('t.mdl');
const missingIn = (lines) => [...new Set(lines.map((line) => (/could ?n.?t load [a-z ]*?([\w!./-]+\.[a-z0-9]{2,4})\b/i.exec(line)?.[1] ?? textureFileIn(line))?.toLowerCase()).filter(Boolean))].sort();

const stamp = () => new Date().toTimeString().slice(0, 8);
let failed = false;
const progress = testProgress('guards');
const check = (name, ok, detail = '') => { progress.step(name); if (!ok) failed = true; console.log(`${stamp()} ${ok ? 'ok   ' : 'MISS '} ${name}  ${ok && !verbose ? '' : detail}`); };

const server = await serveSite(docs, path.resolve(data));
const waits = (n) => Array(n).fill('wait');
const press = async (session, key, code, vk) => { for (const type of ['keyDown', 'keyUp']) await session.chrome.send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: vk, ...(type === 'keyDown' && key.length === 1 ? { text: key } : {}) }); };
const escape = (session) => press(session, 'Escape', 'Escape', 27);
const picture = (name, png) => { if (pictures) keepPicture(path.join(pictures, `${name}.png`), png); };
const passFrames = (session, n) => session.script(waits(n), { timeout: 90000 });
const frames = (session) => session.chrome.evaluate(`parseInt(document.getElementById('fps')?.textContent, 10) || 0`);
/** A browser for one guard, closed after it; a guard that cannot run is a miss under its name. */
async function guard(name, options, run) {
	if (only && !only.test(name.split(':')[0])) return;
	let session;
	try {
		session = await openBrowser(options);
		await run(session);
	} catch (error) {
		check(name, false, error.message.slice(0, 300));
	} finally {
		await session?.close();
	}
}
// what a part of a picture is made of: `spread`, how far apart the means of its red, green and blue are (grey: none); `coloured`, the share of its pixels that are clearly of a colour; `dim`, the
// means of the channels of its dim pixels. The part is given in shares of the picture's width and height
const partOf = (session, png, [x0, y0, x1, y1]) => session.chrome.evaluate(`(async () => {
	const i = new Image(); i.src = 'data:image/png;base64,${png}'; await i.decode();
	const c = new OffscreenCanvas(i.width, i.height), g = c.getContext('2d'); g.drawImage(i, 0, 0);
	const x = Math.round(${x0} * i.width), y = Math.round(${y0} * i.height), d = g.getImageData(x, y, Math.round(${x1} * i.width) - x, Math.round(${y1} * i.height) - y).data;
	const sum = [0, 0, 0], dim = [0, 0, 0]; let coloured = 0, dims = 0;
	for (let k = 0; k < d.length; k += 4) {
		const r = d[k], gr = d[k + 1], b = d[k + 2];
		sum[0] += r; sum[1] += gr; sum[2] += b;
		if (Math.max(r, gr, b) - Math.min(r, gr, b) > 24) coloured++;
		if (r + gr + b < 180) { dim[0] += r; dim[1] += gr; dim[2] += b; dims++; }
	}
	const n = d.length / 4, mean = sum.map((v) => v / n);
	return { spread: Math.max(...mean) - Math.min(...mean), mean: mean.map((v) => +v.toFixed(1)), coloured: coloured / n, dim: dim.map((v) => v / Math.max(1, dims)), dims };
})()`);

// ---- Quit, from the menu's dialog and typed, in both renderers
for (const renderer of RENDERERS) {
	await guard(`quit: ${renderer}`, { renderer, freeze: false }, async (session) => {
		const ways = {
			'from the menu': async () => { await escape(session); await sleep(2000); await press(session, 'q', 'KeyQ', 81); await sleep(1500); await press(session, 'o', 'KeyO', 79); },
			'typed in the console': () => session.command('quit').catch(() => {})
		};
		for (const [way, quit] of Object.entries(ways)) {
			const mark = session.chrome.logs.length, dialogs = session.dialogs.length;
			await session.start(server.url, 'hc');
			await sleep(2000);
			await session.chrome.evaluate('window.__before = 1');
			await quit();
			await sleep(6000);
			const at = await session.chrome.evaluate(`({ loadedAnew: window.__before === undefined, startPage: !document.querySelector('.container')?.hidden })`);
			check(`quit: ${way} goes back to the start page (${renderer})`, at.loadedAnew && at.startPage, JSON.stringify(at));
			check(`quit: ${way} shows no error and throws nothing (${renderer})`, session.dialogs.length === dialogs && !session.thrown(mark).length, [...session.dialogs.slice(dialogs), ...session.thrown(mark)].join(' | ').slice(0, 300));
		}
	});
}

// ---- the start page's picture is the HD one, whatever the game is set to
for (const [what, renderer, storage] of [['WebGL 2', 'webgl2', {}], ['the software renderer', 'soft', {}], ['HD backgrounds off', 'webgl2', { 'half-life.hdbackground': 'off' }]]) {
	await guard(`background: ${what}`, { renderer, storage, freeze: false }, async (session) => {
		await session.chrome.navigate(server.url);
		await session.chrome.waitFor(`document.querySelector('.container .backdrop').classList.contains('ready')`, 30000, 'the HD picture').catch(() => {});
		const at = await session.chrome.evaluate(`({ hd: document.querySelector('.container .backdrop').classList.contains('ready'), old: document.documentElement.classList.contains('old-picture') })`);
		check(`background: the start page has the HD picture (${what})`, at.hd && !at.old, JSON.stringify(at));
	});
}

// ---- a game that starts asks for no microphone (the page's requests for one are counted). Voice chat is announced in a match, which Deathmatch is: a game played alone never opened one
await guard('microphone: a match starts', { freeze: false }, async (session) => {
	await session.chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__asked = 0; const devices = navigator.mediaDevices; if (devices) { const ask = devices.getUserMedia.bind(devices); devices.getUserMedia = (what) => { window.__asked++; return ask(what); }; }` });
	await session.start(server.url, 'hldm', { timeout: 420000 });
	await sleep(5000);
	const asked = await session.chrome.evaluate('window.__asked');
	check('microphone: a match that starts does not ask for the microphone', asked === 0, `asked ${asked} time(s)`);
});

// ---- the software renderer: the menu's defaults, no colour where the art is grey
await guard('defaults: webgl2', { freeze: false }, async (session) => {
	await session.start(server.url, 'hc');
	const got = [Number(await session.cvarText('ui_render_text')), Number(await session.cvarText('ui_prefer_won_background'))];
	check('defaults: WebGL 2 starts with the menu\'s fonts and the HD background', got[0] === 1 && got[1] === 0, `ui_render_text ${got[0]}, ui_prefer_won_background ${got[1]}`);
});
await guard('defaults: software', { renderer: 'soft', freeze: false }, async (session) => {
	await session.start(server.url, 'hc');
	const got = [Number(await session.cvarText('ui_render_text')), Number(await session.cvarText('ui_prefer_won_background'))];
	check('defaults: the software renderer starts with the menu\'s bitmaps and the older background', got[0] === 0 && got[1] === 1, `ui_render_text ${got[0]}, ui_prefer_won_background ${got[1]}`);
});
await guard('colour: software', { renderer: 'soft', width: 1421, height: 978, freeze: false, storage: { 'half-life.hdbackground': 'off', 'half-life.menulook': 'pictures' } }, async (session) => {
	await session.start(server.url, 'hc');
	await sleep(1000);
	await escape(session);
	await sleep(2500);
	let coloured = 0, shot;
	for (let look = 0; look < 3; look++) { // (the glows drift: three looks)
		shot = await session.shot();
		coloured = Math.max(coloured, (await partOf(session, shot, [0, 0.05, 0.9, 0.34])).coloured);
		await sleep(700);
	}
	picture('colour-title', shot);
	check('colour: the title of the software renderer\'s menu and its glows are grey and white', coloured < 0.002, `${(coloured * 100).toFixed(2)}% of the pixels are of a colour`);
	await press(session, 'q', 'KeyQ', 81);
	await sleep(1500);
	const dialog = await session.shot();
	picture('colour-dialog', dialog);
	for (const [what, part] of [['behind a dialog', [0.82, 0.36, 0.96, 0.74]], ['in a dialog', [0.23, 0.45, 0.34, 0.58]]]) {
		const got = await partOf(session, dialog, part);
		check(`colour: what is drawn ${what} is an even grey`, got.spread < 0.5, // (right: 0 to 0.2 levels, as with WebGL 2; with the fault 0.6 and more)
			 `mean colour ${got.mean.join('/')}`);
	}
});

// ---- the software renderer's picture goes to the canvas through WebGL: whole and straight at a width that is no multiple of four, and its frames counted by the game bar
await guard('output: software', { renderer: 'soft', width: 1423, height: 978, freeze: false, storage: { 'half-life.hdbackground': 'on', 'half-life.animatedtitle': 'off', 'half-life.menulook': 'text' } }, async (session) => {
	const menu = async (s) => {
		await s.start(server.url, 'hc');
		await sleep(2000);
		await escape(s);
		await sleep(3000);
		return s.shot();
	};
	const own = await menu(session);
	const counted = await frames(session);
	check('output: the game bar counts the software renderer\'s frames', counted > 10, `${counted} pictures a second`);
	const webgl = await openBrowser({ width: 1423, height: 978, freeze: false, storage: { 'half-life.hdbackground': 'on', 'half-life.animatedtitle': 'off', 'half-life.menulook': 'text' } });
	try {
		const reference = await menu(webgl);
		picture('output-soft', own);
		const apart = await session.chrome.evaluate(`(async () => {
			const read = async (png) => { const i = new Image(); i.src = 'data:image/png;base64,' + png; await i.decode(); const c = new OffscreenCanvas(i.width, i.height), g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height); };
			const a = await read('${reference}'), b = await read('${own}');
			let sum = 0, n = 0;
			for (let y = 10; y < 200; y++) for (let x = 0; x < a.width; x++) { const k = (y * a.width + x) * 4; sum += Math.abs(a.data[k] + a.data[k + 1] + a.data[k + 2] - b.data[k] - b.data[k + 1] - b.data[k + 2]) / 3; n++; }
			return sum / n;
		})()`);
		check('output: the software renderer\'s picture is whole and straight at a width of 1423', apart < 8, `differs from WebGL 2 by ${apart.toFixed(1)} levels`);
	} finally {
		await webgl.close();
	}
});

// ---- what starts left of the screen is cut off, not stretched: the menu's background, whose left tiles do, the same in both renderers where the title is off (it moves)
await guard('edge: software', { renderer: 'soft', width: 900, height: 900, freeze: false, storage: { 'half-life.hdbackground': 'on', 'half-life.animatedtitle': 'off', 'half-life.menulook': 'text' } }, async (session) => {
	const menu = async (s) => {
		await s.start(server.url, 'hc');
		await sleep(2000);
		await escape(s);
		await sleep(3000);
		return s.shot();
	};
	const own = await menu(session);
	const webgl = await openBrowser({ width: 900, height: 900, freeze: false, storage: { 'half-life.hdbackground': 'on', 'half-life.animatedtitle': 'off', 'half-life.menulook': 'text' } });
	try {
		const reference = await menu(webgl);
		picture('edge-soft', own);
		picture('edge-webgl2', reference);
		// how far apart the two pictures' brightness is, in the band over the menu: at the left edge, and in the middle, where the two renderers' colours alone tell them apart
		const [left, middle] = await session.chrome.evaluate(`(async () => {
			const read = async (png) => { const i = new Image(); i.src = 'data:image/png;base64,' + png; await i.decode(); const c = new OffscreenCanvas(i.width, i.height), g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height); };
			const a = await read('${reference}'), b = await read('${own}');
			const apart = (x0, x1) => { let sum = 0, n = 0; for (let y = 10; y < 200; y++) for (let x = x0; x < x1; x++) { const k = (y * a.width + x) * 4; sum += Math.abs(a.data[k] + a.data[k + 1] + a.data[k + 2] - b.data[k] - b.data[k + 1] - b.data[k + 2]) / 3; n++; } return sum / n; };
			return [apart(0, 80), apart(400, 600)];
		})()`);
		check('edge: the software renderer cuts off what starts left of the screen, as WebGL 2 does, and does not stretch it', left < middle + 2.5, `the left edge differs from WebGL 2 by ${left.toFixed(1)} levels, the middle by ${middle.toFixed(1)}`);
	} finally {
		await webgl.close();
	}
});

// ---- every entry, on each of its maps, says of no file that it could not load it: a monster or a weapon asks for its files only on a map that has it
if (!only || only.test('files')) {
	const maps = option('maps', 'all') === 'start' ? {} : await entryMaps(path.resolve(data));
	for (const id of entries) {
		const list = [...new Set([GAMES.find((game) => game.id === id).map, ...(maps[id] ?? [])])];
		const missing = new Set(), broken = [], refused = [], stuck = [];
		let session, seenLogs = 0;
		const note = async () => {
			const lines = await session.news();
			missingIn(lines).forEach((file) => missing.add(file));
			broken.push(...lines.filter((line) => /Host_Error|Sys_Error|Aborted\(/i.test(line)));
			refused.push(...session.chrome.logs.slice(seenLogs).filter((line) => /Failed to load resource|\b404\b|net::ERR|^exception/i.test(line)));
			seenLogs = session.chrome.logs.length;
		};
		const open = async () => {
			session = await openBrowser({ virtual: true });
			seenLogs = 0;
			await session.start(server.url, id, { timeout: 420000 });
			await sleep(2000);
			await note();
		};
		try {
			await open();
			for (const map of list) {
				try {
					await session.script(['unpause', 'scr_conspeed 10000000', `map ${map}`, ...waits(3)], { timeout: 90000 });
					await note();
				} catch (error) { // (a map that does not come up: what it said is kept, and the entry is started anew for the next one)
					stuck.push(`${map} (${error.message.slice(0, 80)})`);
					await note().catch(() => {});
					await session.close();
					await open();
				}
			}
		} catch (error) {
			check(`files: ${id} starts`, false, error.message.slice(0, 300));
			continue;
		} finally {
			await session?.close();
		}
		if (missing.size) console.log(`${stamp()}      missing in ${id}: ${[...missing].sort().join(' ')}`);
		const fresh = [...missing].filter((file) => !(KNOWN_MISSING[id] ?? []).includes(file)).sort();
		check(`files: ${id} misses no file on its ${list.length} maps that it did not miss before`, !fresh.length && !broken.length && !refused.length && !stuck.length,
			[fresh.join(' '), ...new Set(broken), ...refused, stuck.length ? `did not come up: ${stuck.join(', ')}` : ''].filter(Boolean).join(' | ').slice(0, 6000));
	}
}

// ---- the start page at several window sizes, and from its first picture
for (const [width, height] of [[1421, 978], [1280, 720], [1024, 768], [800, 900]]) {
	await guard(`layout: ${width}x${height}`, { width, height, freeze: false }, async (session) => {
		// the first place of the first entry, and every text that the notes beside the entries are ever given (a size once said and then another was the fault)
		await session.chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__said = []; new MutationObserver(() => { document.querySelectorAll('.menu .note').forEach((note, i) => { const text = note.textContent; if (text) (window.__said[i] ??= new Set()).add(text); }); if (window.__first === undefined && document.querySelector('.menu button')) { window.__first = null; requestAnimationFrame(() => { const r = document.querySelector('.menu button').getBoundingClientRect(); window.__first = [r.left, r.top, r.width, r.height]; }); } }).observe(document, { childList: true, subtree: true, characterData: true });` });
		await session.chrome.navigate(server.url);
		await sleep(3000);
		const at = await session.chrome.evaluate(`(() => {
			const one = (s) => document.querySelector(s), box = (e) => e.getBoundingClientRect();
			const bar = one('.container progress'), line = one('.container .status'), shown = one('.container .picture');
			bar.hidden = false; bar.max = 1; bar.value = 0.6; line.textContent = 'Downloading... 3.4 of 77.5 MB'; shown?.classList.add('shown');
			const words = Math.max(...[...document.querySelectorAll('.container .menu .note')].map((n) => { const r = document.createRange(); r.selectNodeContents(n); return r.getBoundingClientRect().right; }));
			const entriesEnd = Math.max(...[...document.querySelectorAll('.container .menu button')].map((b) => box(b).bottom));
			const b = box(bar), p = shown ? box(shown) : { right: b.right, left: innerWidth, width: 0, bottom: 0 }, l = box(line), first = box(one('.menu button')); // (a page with no picture of an entry is measured without one)
			return { entriesEnd, barTop: b.top, barBottom: b.bottom, left: b.left, right: innerWidth - b.right, lineTop: l.top, lineBottom: l.bottom, pictureRight: innerWidth - p.right, pictureLeft: p.left, pictureWidth: p.width, pictureBottom: p.bottom, words, height: innerHeight, first: window.__first, settled: [first.left, first.top, first.width, first.height], said: window.__said.map((texts) => [...texts]), entries: [...document.querySelectorAll('.container .menu button')].map((b) => { const r = box(b); return [r.top, r.height]; }) };
		})()`);
		const size = `${width}x${height}`;
		check(`layout: the bar is under the entries and the picture, and on the page (${size})`, at.barTop >= at.entriesEnd && at.barTop >= at.pictureBottom && at.lineTop >= at.barBottom && at.lineBottom <= at.height, JSON.stringify(at));
		check(`layout: the bar is in the middle, and the picture ends with it (${size})`, Math.abs(at.left - at.right) <= 1.5 && Math.abs(at.pictureRight - at.right) <= 1.5, `margins ${at.left.toFixed(0)} and ${at.right.toFixed(0)}, the picture's ${at.pictureRight.toFixed(0)}`);
		check(`layout: the picture is beside the words, not over them (${size})`, !at.pictureWidth || at.pictureLeft >= at.words, `the words end at ${at.words.toFixed(0)}, the picture starts at ${at.pictureLeft.toFixed(0)}`);
		check(`layout: the entries are as big at the first picture as after (${size})`, Boolean(at.first) && at.first.every((v, i) => Math.abs(v - at.settled[i]) <= 1), `${JSON.stringify(at.first)} and then ${JSON.stringify(at.settled)}`);
		// (the buttons of the game's menu overlap a little: a twentieth of their height, never half of it)
		const over = at.entries.filter(([top], i) => i && top < at.entries[i - 1][0] + at.entries[i - 1][1] * 0.85);
		check(`layout: no entry lies over another (${size})`, at.entries.length > 1 && !over.length, `entries start at ${at.entries.map(([top]) => Math.round(top)).join(', ')}`);
		const changed = at.said.filter((texts) => texts.length > 1);
		check(`layout: what is said beside an entry is said once, and not changed (${size})`, at.said.length > 0 && !changed.length, changed.slice(0, 2).map((texts) => texts.join(' then ')).join(' | ') || 'nothing was said');
	});
}

// ---- a chosen frame rate is held to (the game bar's Frame rate types these two)
await guard('limit: frame rate', { freeze: false }, async (session) => {
	await session.start(server.url, 'hc');
	await session.command('gl_vsync 0');
	await session.command('fps_max 30');
	await sleep(5000);
	const got = await frames(session);
	check('limit: with 30 pictures a second chosen, no more are drawn', got > 10 && got <= 33, `${got} pictures a second`);
});

// ---- under vsync the browser's pace is the only limit: the engine draws in every frame that the browser calls it for. Deathmatch, whose limit under vsync was 200 a second, on a browser that calls
// faster than that (its own limit and the display's are switched off). Each wait of the console passes one drawn frame
await guard('pace: under vsync', { uncapped: true, freeze: false }, async (session) => {
	await session.chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__passes = 0; window.__marks = {};
		const call = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (callback) => call((t) => { if (callback.name === 'MainLoop_runner') window.__passes++; callback(t); });
		const say = console.log.bind(console); console.log = (...words) => { const mark = /pace-(from|to)/.exec(words.join(' '))?.[1]; if (mark) window.__marks[mark] = [window.__passes, performance.now()]; say(...words); };` });
	await session.start(server.url, 'hldm', { timeout: 420000 });
	await sleep(3000);
	await session.script(['echo pace-from', ...waits(600), 'echo pace-to'], { timeout: 90000 });
	const { from, to } = await session.chrome.evaluate('window.__marks');
	const passes = to[0] - from[0], rate = passes * 1000 / (to[1] - from[1]);
	check('pace: under vsync the engine draws in every frame that the browser calls it for', passes > 0 && passes < 600 * 1.1, `${passes} calls for 600 frames drawn, at ${rate.toFixed(0)} calls a second`);
	if (verbose || rate < 220) console.log(`${stamp()}      (the browser called ${rate.toFixed(0)} times a second: a limit of 200 shows only above that)`);
});

// ---- the software renderer, a map shot at and loaded again, twice
await guard('reload: software', { renderer: 'soft', virtual: true }, async (session) => {
	await session.start(server.url, 'hc');
	const shoot = ['map t0a0', ...waits(40), 'sv_cheats 1', 'god', 'impulse 101', ...waits(10), 'weapon_9mmAR', ...waits(20), '+attack', ...waits(30), '-attack', ...waits(5)];
	let problem = '';
	try {
		await session.script(['unpause', 'host_framerate 0.05', 'scr_conspeed 10000000', ...shoot, ...shoot, ...shoot], { timeout: 90000 });
		await sleep(1500);
		if (!await frames(session)) problem = 'no more pictures are drawn';
	} catch (error) {
		problem = error.message;
	}
	check('reload: a map that was shot at loads again, and again, and the software renderer goes on', !problem && !session.thrown().length, problem || session.thrown()[0]);
});

// ---- the page is told which files the engine wrote (and keeps them). The engine held a pointer to a name that was gone by the time the file was closed: the page got what lay in that memory instead,
// and the engine decided from its first byte whether to say anything at all
await guard('saved: the paths', { virtual: true }, async (session) => {
	await session.start(server.url, 'hl1');
	await session.chrome.evaluate(`(() => { const given = window.__mod.callbacks.fsSyncRequired; window.__written = []; window.__mod.callbacks.fsSyncRequired = (about) => { if (about?.op === 'write') window.__written.push(String(about.path)); given(about); }; })()`);
	await session.script(['unpause', 'host_framerate 0.05', 'scr_conspeed 10000000', 'map c1a0', ...waits(60), 'save guard', ...waits(20), 'host_writeconfig', ...waits(20)], { timeout: 90000 });
	await sleep(1000);
	const written = await session.chrome.evaluate('window.__written');
	const missing = ['valve/save/guard.sav', 'valve/save/guard.bmp', 'valve/config.cfg.new'].filter((path) => !written.includes(path));
	const wrong = written.filter((path) => !/^valve\/[\w./-]+\.\w+$/.test(path));
	check('saved: the page is told the path of each file that was written', !missing.length && !wrong.length, `not told of ${missing.join(' ') || 'none'}; told of ${wrong.map((p) => JSON.stringify(p.slice(0, 60))).join(' ') || 'nothing that is no path'}`);
});

// ---- a window of a few pixels (a frame squeezed flat) with the menu open, and then a list: the menu's text came out 0 high, and the game stopped at a remainder by zero
await guard('small: window', { virtual: true }, async (session) => {
	await session.start(server.url, 'hc');
	const resize = (width, height) => session.chrome.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
	let problem = '';
	for (const [width, height] of [[320, 40], [320, 8], [8, 320], [1, 1]]) {
		const mark = session.chrome.logs.length;
		await resize(width, height);
		await sleep(1500);
		await escape(session);
		await sleep(1000);
		await session.command('menu_loadgame').catch(() => {});
		await sleep(1000);
		if (session.thrown(mark).length) { problem = `${width}x${height}: ${session.thrown(mark)[0].replace(/\s+/g, ' ').slice(0, 120)}`; break; }
		await escape(session);
		await escape(session);
		await resize(1280, 720);
		await sleep(800);
	}
	check('small: the menu and a list are drawn in a window of a few pixels, and the game goes on', !problem && await frames(session) > 0, problem || 'no more pictures are drawn');
});

// ---- dim places of the world: the software renderer's red, green and blue beside WebGL 2's
await guard('cast: software', { virtual: true }, async (session) => {
	const look = async (s) => {
		await s.start(server.url, 'hc');
		await s.script(['unpause', 'host_framerate 0.05', 'scr_conspeed 10000000', 'map t0a0', ...waits(60), 'pause'], { timeout: 90000 });
		await sleep(600);
		const shot = await s.shot();
		picture(`cast-${await s.cvarText('r_refdll_loaded')}`, shot);
		return partOf(s, shot, [0.05, 0.05, 0.8, 0.75]);
	};
	const webgl = await look(session);
	const soft = await openBrowser({ virtual: true, renderer: 'soft' });
	try {
		const own = await look(soft);
		const green = ([r, g, b]) => g - (r + b) / 2;
		check('cast: the software renderer\'s dim places are no greener than WebGL 2\'s', own.dims > 1000 && green(own.dim) - green(webgl.dim) < 0.8, // (right: about 0; with the fault 1.5)
			
			`dim places ${own.dim.map((v) => v.toFixed(1)).join('/')} against ${webgl.dim.map((v) => v.toFixed(1)).join('/')}`);
	} finally {
		await soft.close();
	}
});

// ---- Deathmatch: the bots are in the game
await guard('bots: deathmatch', { freeze: false }, async (session) => {
	await session.start(server.url, 'hldm', { timeout: 420000 });
	await sleep(14000);
	await session.news();
	await session.script(['entity_info', ...waits(3)], { timeout: 60000 });
	const players = (await session.news()).filter((line) => /class: player\b/i.test(line)).length;
	const refused = (await session.log()).filter((line) => /invalid protocol/i.test(line));
	check('bots: three bots are in the game with the player, and none was refused', players >= 4 && !refused.length, `${players} players${refused.length ? `; ${refused[0]}` : ''}`);
});

// ---- a change of renderer in a running game: the engine keeps the window, the models and the server, and the picture after it is the one that a start in that renderer draws
const STEADY = 3; // the mean difference, in levels of a channel, that two pictures of the same view in the same renderer may have
const still = ['unpause', 'host_framerate 0.05', 'scr_conspeed 10000000'];
const drawn = (s) => s.cvarText('r_refdll_loaded');
const changes = async (s) => (await s.log()).filter((line) => /Changing renderer/.test(line)).length;
// (page_renderer takes effect at the start of the next frame: a few frames are passed in the engine after it, in a script of their own, since the renderer's settings file runs the pending lines)
const change = async (s, to) => { await s.command(`page_renderer ${to}`); await s.script(waits(10), { timeout: 90000 }); await sleep(400); };
const place = async (s, id, map, url = server.url) => {
	await s.start(url, id, { timeout: 420000 });
	await s.script([...still, `map ${map}`, ...waits(60), 'pause'], { timeout: 240000 });
	await sleep(600);
};
for (const id of entries) {
	const game = GAMES.find((g) => g.id === id);
	await guard(`swap: ${id}`, { virtual: true }, async (session) => {
		await place(session, id, game.map);
		const first = await session.shot();
		await change(session, 'soft');
		const changed = await session.shot(), soft = await drawn(session);
		await change(session, 'webgl2');
		const back = await session.shot(), webgl = await drawn(session);
		const fresh = await openBrowser({ virtual: true, renderer: 'soft' });
		try {
			await place(fresh, id, game.map);
			const reference = await fresh.shot();
			picture(`swap-${id}-fresh`, reference);
			picture(`swap-${id}-changed`, changed);
			picture(`swap-${id}-back`, back);
			const a = await session.difference(reference, changed), b = await session.difference(first, back);
			check(`swap: ${id}: after a change the picture is the one that a start in the software renderer draws`, soft === 'soft' && a.mean < STEADY, `renderer ${soft}, differs by ${a.mean.toFixed(1)}`);
			check(`swap: ${id}: changed back, it is the first one`, webgl === 'webgl2' && b.mean < STEADY, `renderer ${webgl}, differs by ${b.mean.toFixed(1)}`);
		} finally {
			await fresh.close();
		}
		check(`swap: ${id}: nothing is thrown`, !session.thrown().length, session.thrown()[0]);
	});
}

// (the highest byte of the engine's memory that was ever written, and what the page's record holds: a change that left something behind would raise them)
const held = (s) => s.chrome.evaluate(`(() => {
	const memory = window.__memories.reduce((most, m) => (m.buffer.byteLength > (most?.buffer.byteLength ?? 0) ? m : most), null);
	const words = new Uint32Array(memory.buffer); let at = words.length - 1; while (at > 0 && !words[at]) at--;
	const record = window.__mod.callbacks; let bytes = 0;
	for (let i = 0; i < record.textureCount(); i++) { const e = record.textureAt(i); bytes += (e.pixels?.length ?? 0) + (e.palette?.length ?? 0); }
	return { top: at * 4, textures: record.textureCount(), bytes };
})()`);
const fine = { 'half-life.animatedtitle': 'off' };

// ---- a lost WebGL context (the browser's graphics restarting): the game is back by itself where it was, and nothing of the player's is changed
// (the harness's hold on the engine, for the page that comes up in place of the one that lost its context)
const HOLD = `(() => { let real; window.__mod = null; const kept = (o) => { const ready = o.onRuntimeInitialized; o.onRuntimeInitialized = function () { window.__mod = this; return ready.call(this); }; return real(o); }; Object.defineProperty(window, 'Xash3D', { configurable: true, get: () => real && kept, set: (v) => { real = v; } }); })()`;
for (const renderer of RENDERERS) {
	await guard(`lost: ${renderer}`, { renderer, freeze: false }, async (session) => {
		await session.start(server.url, 'hc');
		await session.script(['unpause', 'scr_conspeed 10000000', 'map t0a0', ...waits(90), 'pause'], { timeout: 120000 });
		await sleep(800);
		const before = await session.shot();
		const kept = await session.chrome.evaluate(`localStorage.getItem('half-life.renderer')`);
		await session.chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: HOLD });
		await session.chrome.evaluate(`(() => { window.__before = 1; const lose = document.getElementById('canvas').getContext('webgl2').getExtension('WEBGL_lose_context'); lose.loseContext(); setTimeout(() => lose.restoreContext(), 1000); })()`);
		const up = await session.chrome.waitFor(`window.__before === undefined && window.__mod && /^[1-9]\\d* fps$/.test(document.getElementById('fps')?.textContent || '')`, 90000, 'the game again').then(() => true, () => false);
		check(`lost: ${renderer}: the game comes back by itself`, up);
		if (!up) return;
		await sleep(4000);
		const at = await session.chrome.evaluate(`({ renderer: window.__mod.ccall('Wasm_CvarString', 'string', ['string'], ['r_refdll_loaded']), playing: window.__mod.ccall('Wasm_CvarValue', 'number', ['string'], ['host_serverstate']),
			left: window.__mod.FS.readdir('/rodir/valve/save').filter((n) => n.startsWith('_restart')), kept: localStorage.getItem('half-life.renderer') })`);
		check(`lost: ${renderer}: in the map again, with the same renderer, the choice kept as it was and no save left behind`, at.renderer === renderer && at.playing === 2 && !at.left.length && at.kept === kept, JSON.stringify(at));
		const after = await session.shot();
		picture(`lost-${renderer}-before`, before);
		picture(`lost-${renderer}-after`, after);
		const d = await session.difference(before, after);
		check(`lost: ${renderer}: where it was`, d.mean < 12, `differs by ${d.mean.toFixed(1)}`);
	});
}

// ---- walls that are tiled at random (the desert's rock): arranged by the clock, as in the original game, and left as they are by a change of renderer
if (entries.includes('hl1')) {
	await guard('tiles: walls', { virtual: true, storage: fine }, async (session) => {
		await place(session, 'hl1', 'c2a5w');
		const first = await session.shot();
		await change(session, 'soft');
		const changed = await session.shot();
		await change(session, 'webgl2');
		const kept = await session.difference(first, await session.shot());
		check('tiles: a change of renderer and back leaves the walls as they were', kept.mean < STEADY, `differs by ${kept.mean.toFixed(1)}`);
		const soft = await openBrowser({ virtual: true, renderer: 'soft', storage: fine });
		try {
			await place(soft, 'hl1', 'c2a5w');
			const taken = await session.difference(await soft.shot(), changed);
			check('tiles: the software renderer takes over the walls as a start in it arranges them', taken.mean < STEADY, `differs by ${taken.mean.toFixed(1)}`);
		} finally {
			await soft.close();
		}
		const later = await openBrowser({ virtual: true, storage: fine, seed: 1 });
		try {
			await place(later, 'hl1', 'c2a5w');
			const other = await session.difference(first, await later.shot());
			check('tiles: a start at another time arranges the walls another way', other.changed > 0.05, `${(other.changed * 100).toFixed(1)}% of the picture differs`);
		} finally {
			await later.close();
		}
	});
}

await guard('swap: twenty changes', { virtual: true, storage: fine }, async (session) => {
	await place(session, 'hc', 't0a0');
	// the engine's own video settings are there after changes as they were before them
	const video = async () => (await Promise.all(['width', 'height', 'vid_scale', 'fullscreen', 'gl_msaa_samples', 'r_refdll'].map((name) => session.cvarText(name)))).join(' ');
	const settings = await video();
	let second, last;
	for (let i = 1; i <= 20; i++) {
		await change(session, i % 2 ? 'soft' : 'webgl2');
		if (i === 2) second = await held(session);
	}
	last = await held(session);
	const mb = (n) => (n / 1048576).toFixed(1);
	check('swap: twenty changes leave no more memory taken than two', last.top <= second.top * 1.05 && last.textures <= second.textures + 5 && last.bytes <= second.bytes * 1.05,
		`engine ${mb(second.top)} -> ${mb(last.top)} MB, record ${second.textures} -> ${last.textures} textures, ${mb(second.bytes)} -> ${mb(last.bytes)} MB`);
	const kept = await video();
	check('swap: the engine\'s own video settings are as before', /^\d+ \d+ /.test(settings) && kept.split(' ').slice(0, 5).join(' ') === settings.split(' ').slice(0, 5).join(' ') && kept.split(' ')[5] === 'webgl2', `${settings} -> ${kept}`);
	check('swap: and after twenty the game is drawn and nothing was thrown', await drawn(session) === 'webgl2' && !session.thrown().length, session.thrown()[0]);
});

await guard('swap: menu, console, a map that loads, a saved game', { virtual: true, storage: fine }, async (session) => {
	await place(session, 'hc', 't0a0');
	await escape(session);
	await passFrames(session, 40);
	const menu = await session.shot();
	await change(session, 'soft');
	const soft = await drawn(session);
	await change(session, 'webgl2');
	const after = await session.difference(menu, await session.shot());
	check('swap: a change with the menu open draws the menu again', soft === 'soft' && after.mean < STEADY, `renderer ${soft}, differs by ${after.mean.toFixed(1)}`);
	await escape(session);
	await passFrames(session, 20);
	await session.command('toggleconsole');
	await change(session, 'soft');
	check('swap: a change with the console open goes through', await drawn(session) === 'soft' && !session.thrown().length, session.thrown()[0] ?? await drawn(session));
	await session.command('toggleconsole');

	// asked while a map loads: once, after the map is up
	await change(session, 'webgl2');
	await session.news();
	const before = await changes(session);
	await session.chrome.evaluate(`(() => { const run = (t) => window.__mod.ccall('Cmd_ExecuteString', null, ['string'], [t]); run('unpause'); run('map t0a0a'); run('page_renderer soft'); })()`);
	await session.script(waits(120), { timeout: 240000 });
	await sleep(600);
	const lines = await session.news();
	const at = lines.findIndex((line) => /Changing renderer/.test(line)), up = lines.findIndex((line) => /Setting up renderer/.test(line));
	check('swap: asked while a map loads, it changes once, after the map is up', await changes(session) === before + 1 && up >= 0 && at > up && await drawn(session) === 'soft', `${await changes(session) - before} change(s), ${await drawn(session)}, map up at line ${up}, change at ${at}`);

	// two choices before a frame: the last one counts, and the running one means no change
	const both = async (a, b) => session.chrome.evaluate(`(() => { const run = (t) => window.__mod.ccall('Cmd_ExecuteString', null, ['string'], [t]); run('page_renderer ${a}'); run('page_renderer ${b}'); })()`);
	const counted = await changes(session);
	await both('webgl2', 'soft');
	await passFrames(session, 10);
	check('swap: a choice taken back before a frame changes nothing', await changes(session) === counted && await drawn(session) === 'soft', `${await changes(session) - counted} change(s), ${await drawn(session)}`);
	await both('soft', 'webgl2');
	await passFrames(session, 10);
	check('swap: of two choices the last is taken, once', await changes(session) === counted + 1 && await drawn(session) === 'webgl2', `${await changes(session) - counted} change(s), ${await drawn(session)}`);

	// after a saved game is loaded
	await session.script(['unpause', 'save swapguard', ...waits(10), 'load swapguard', ...waits(90), 'pause'], { timeout: 240000 });
	await sleep(600);
	const loaded = await session.shot();
	await change(session, 'soft');
	await change(session, 'webgl2');
	const again = await session.difference(loaded, await session.shot());
	check('swap: after a saved game is loaded, a change and back draws the same', again.mean < STEADY && !session.thrown().length, `differs by ${again.mean.toFixed(1)} ${session.thrown()[0] ?? ''}`);

	// and Quit goes back to the start page
	await session.chrome.evaluate('window.__before = 1');
	await session.command('quit').catch(() => {});
	await sleep(6000);
	const end = await session.chrome.evaluate(`({ loadedAnew: window.__before === undefined, startPage: !document.querySelector('.container')?.hidden })`);
	check('swap: Quit after changes goes back to the start page', end.loadedAnew && end.startPage, JSON.stringify(end));
});

await guard('swap: bullet holes, a resize, the game bar and a hidden page', { virtual: true, storage: fine }, async (session) => {
	await session.start(server.url, 'hc');
	await session.script([...still, 'map t0a0', ...waits(60), 'impulse 101', ...waits(10), 'weapon_9mmhandgun', ...waits(40), 'r_drawviewmodel 0', 'crosshair 0', 'hud_draw 0', ...waits(40), 'pause'], { timeout: 240000 });
	await sleep(600);
	const earlier = await session.shot();
	await session.script(['unpause', ...waits(20), 'pause'], { timeout: 90000 });
	const clean = await session.shot();
	const shoot = ['+attack', ...waits(2), '-attack', ...waits(20)];
	// (one shot: holes that lie on one another are merged by the engine's list of decals, as in a saved game, and the pile comes back lighter)
	await session.script(['unpause', ...shoot, ...waits(120), 'pause'], { timeout: 90000 });
	await sleep(600);
	const holed = await session.shot();
	await change(session, 'soft');
	await change(session, 'webgl2');
	const after = await session.shot();
	picture('swap-holes-before', holed);
	picture('swap-holes-after', after);
	// the holes: where the shots changed the picture and nothing else moves (the two pictures before them agree)
	const got = await session.chrome.evaluate(`(async () => {
		const read = async (png) => { const i = new Image(); i.src = 'data:image/png;base64,' + png; await i.decode(); const c = new OffscreenCanvas(i.width, i.height), g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height - 120).data; };
		const e = await read('${earlier}'), a = await read('${clean}'), b = await read('${holed}'), c = await read('${after}');
		const apart = (x, y, k) => Math.max(Math.abs(x[k] - y[k]), Math.abs(x[k + 1] - y[k + 1]), Math.abs(x[k + 2] - y[k + 2]));
		let holes = 0, kept = 0;
		for (let k = 0; k < a.length; k += 4) if (apart(e, a, k) < 8 && apart(a, b, k) > 24) { holes++; if (apart(b, c, k) < 16) kept++; }
		return { holes, kept };
	})()`);
	check('swap: the bullet holes are there after a change', got.holes > 30 && got.kept > got.holes * 0.8, `${got.kept} of ${got.holes} pixels of the holes`);

	// a window of another size, then a change
	const width = 1001, height = 700;
	await session.chrome.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
	await session.script(['unpause', ...waits(30), 'pause'], { timeout: 90000 });
	await sleep(1500);
	const small = await session.shot();
	await change(session, 'soft');
	const soft = await session.shot();
	await change(session, 'webgl2');
	const smallAgain = await session.difference(small, await session.shot());
	await change(session, 'soft');
	const softAgain = await session.difference(soft, await session.shot());
	picture('swap-resized-soft', soft);
	const sheared = await session.difference(small, soft);
	check('swap: at another size of the window the picture is whole in both', smallAgain.mean < STEADY && softAgain.mean < STEADY && sheared.mean < 20, `webgl2 ${smallAgain.mean.toFixed(1)}, software ${softAgain.mean.toFixed(1)}, between them ${sheared.mean.toFixed(1)}`);
	await session.chrome.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
	await sleep(1500);

	// the game bar's Renderer: the engine changes, and what the player did not choose follows the renderer
	const bar = async (value) => {
		await session.chrome.evaluate(`(() => { const s = document.getElementById('renderer'); s.value = '${value}'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
		await passFrames(session, 20);
		await sleep(600);
		return session.chrome.evaluate(`({ kept: localStorage.getItem('half-life.renderer'), look: document.getElementById('menulook').value, shown: document.getElementById('renderer').value })`);
	};
	for (const [value, look] of [['webgl2', 'text'], ['soft', 'pictures'], ['webgl2', 'text']]) {
		const got2 = await bar(value);
		const lettering = Number(await session.cvarText('ui_render_text'));
		check(`swap: the game bar's ${value} is taken up, with that renderer's menu`, await drawn(session) === value && got2.kept === value && got2.look === look && got2.shown === value && lettering === (look === 'text' ? 1 : 0),
			`engine ${await drawn(session)}, kept ${got2.kept}, menu style ${got2.look} (ui_render_text ${lettering}), list ${got2.shown}`);
	}

	// asked while the page is hidden: done once it is shown again, with the picture there
	const { windowId } = await session.chrome.send('Browser.getWindowForTarget');
	await session.chrome.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'minimized' } });
	await sleep(1000);
	await session.command('page_renderer soft');
	await session.chrome.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } });
	await sleep(2000);
	await passFrames(session, 20);
	const shot = await session.shot();
	picture('swap-hidden', shot);
	const lit = (await partOf(session, shot, [0.05, 0.05, 0.95, 0.75])).mean.reduce((a, b) => a + b, 0) / 3;
	check('swap: asked while the page was hidden, it changes and draws once shown', await drawn(session) === 'soft' && lit > 10 && !session.thrown().length, `renderer ${await drawn(session)}, mean ${lit.toFixed(0)} ${session.thrown()[0] ?? ''}`);
});

// ---- what a review of the change found: a tall window, a choice made while the game loads, a renderer that does not start
// (in the largest window the software renderer draws, the menu's letters are pictures that it resamples, in memory that a change frees; and the start is in software, so ref/gl starts in a running game)
await guard('swap-large: 1920 by 1200, started in software', { virtual: true, renderer: 'soft', width: 1920, height: 1200, storage: fine }, async (session) => {
	await place(session, 'hc', 't0a0');
	const resampled = await session.chrome.evaluate(`(() => { const c = window.__mod.callbacks; let n = 0; for (let i = 0; i < c.textureCount(); i++) { const e = c.textureAt(i); if (e.width > 1024 || e.height > 1024) n++; } return n; })()`);
	const first = await session.shot();
	for (const to of ['webgl2', 'soft', 'webgl2', 'soft']) await change(session, to);
	const again = await session.difference(first, await session.shot());
	const { top } = await held(session);
	check('swap-large: four changes at 1920 by 1200 and the picture is the first one', await drawn(session) === 'soft' && again.mean < STEADY && !session.thrown().length, `renderer ${await drawn(session)}, differs by ${again.mean.toFixed(1)} ${session.thrown()[0] ?? ''}`);
	check('swap-large: a picture that has to be resampled is among them', resampled > 0, `${resampled} larger than 1024`);
	check('swap-large: the engine\'s memory is not full', top < 240 * 1048576, `${(top / 1048576).toFixed(0)} of 256 MB used at most`);
});

// (a window larger than the software renderer draws: it draws half of it each way, or a third, and that is stretched over the window)
const fits = async (s) => `${await s.cvarText('vid_width')}x${await s.cvarText('vid_height')}`;
// (how bright the far quarter of the window is, down and across: a picture that was not stretched over the window would leave it black)
const corner = async (s, png) => (await partOf(s, png, [0.6, 0.55, 0.95, 0.8])).mean.reduce((a, b) => a + b, 0) / 3;
for (const [width, height, drawnAt] of [[2560, 1440, '1280x720'], [3840, 2160, '1920x1080']]) {
	await guard(`swap-huge: ${width} by ${height}`, { virtual: true, width, height, storage: fine }, async (session) => {
		await place(session, 'hc', 't0a0');
		const first = await session.shot();
		await change(session, 'soft');
		const changed = await session.shot(), at = await fits(session), soft = await drawn(session);
		picture(`swap-huge-${width}`, changed);
		// the mouse lands where the picture says: a click on the menu's Resume game, at its place in a window of this size (twice the drawn one), closes the menu
		if (width === 2560) {
			await escape(session);
			await passFrames(session, 30);
			const menu = await session.shot();
			const point = { x: 376, y: 786 };
			await session.chrome.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
			await passFrames(session, 10);
			for (const type of ['mousePressed', 'mouseReleased']) await session.chrome.send('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 });
			await passFrames(session, 30);
			await sleep(600);
			const after = await session.shot();
			const opened = await session.difference(changed, menu), closed = await session.difference(changed, after);
			check('swap-huge: a click on the menu lands where the pointer is, in a window that is drawn half', opened.mean > 10 && closed.mean < STEADY, `the menu differs from the game by ${opened.mean.toFixed(1)}, after the click by ${closed.mean.toFixed(1)}`);
		}
		await change(session, 'webgl2');
		const back = await session.difference(first, await session.shot()), atBack = await fits(session);
		check(`swap-huge: a change to software at ${width} by ${height} draws at ${drawnAt}, over the whole window`, soft === 'soft' && at === drawnAt && await corner(session, changed) > 8 && !session.thrown().length,
			`renderer ${soft}, drawn at ${at}, the far corner at ${(await corner(session, changed)).toFixed(0)} ${session.thrown()[0] ?? ''}`);
		check(`swap-huge: and back, WebGL 2 draws the whole ${width} by ${height} again`, back.mean < STEADY && atBack === `${width}x${height}`, `differs by ${back.mean.toFixed(1)}, drawn at ${atBack}`);
		const fresh = await openBrowser({ virtual: true, renderer: 'soft', width, height, storage: fine });
		try {
			await place(fresh, 'hc', 't0a0');
			const reference = await fresh.shot();
			const apart = await session.difference(reference, changed);
			check(`swap-huge: a game that starts in software at ${width} by ${height} runs, and draws what the change drew`, await fits(fresh) === drawnAt && apart.mean < STEADY && !fresh.thrown().length, `drawn at ${await fits(fresh)}, differs by ${apart.mean.toFixed(1)} ${fresh.thrown()[0] ?? ''}`);
		} finally {
			await fresh.close();
		}
	});
}

// (going fullscreen on a large screen while software draws: the window grows past what it draws, and shrinks again)
await guard('swap-huge: a window that grows while software draws', { virtual: true, renderer: 'soft', storage: fine }, async (session) => {
	await place(session, 'hc', 't0a0');
	const resize = async (width, height) => {
		await session.chrome.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
		await passFrames(session, 30);
		await sleep(1500);
		return { at: await fits(session), shot: await session.shot() };
	};
	const small = await fits(session);
	const large = await resize(2560, 1440), again = await resize(1280, 720), odd = await resize(2561, 1441);
	const lit = await corner(session, large.shot);
	check('swap-huge: going past 1920 by 1200 in software draws half, over the whole window, and coming back draws it all', small === '1280x720' && large.at === '1280x720' && again.at === '1280x720' && odd.at === '1280x720' && lit > 8 && !session.thrown().length,
		`drawn at ${small}, then ${large.at}, ${again.at}, ${odd.at}, the far corner at ${lit.toFixed(0)} ${session.thrown()[0] ?? ''}`);
});

await guard('swap-loading: a choice made while the game loads', { freeze: false }, async (session) => {
	// (chosen in the game bar right after the entry's button, before the engine is up)
	await session.chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: `document.addEventListener('click', (event) => { if (!event.target.closest?.('.menu button[data-id]')) return; setTimeout(() => { const s = document.getElementById('renderer'); window.__chose = !!s; if (!s) return; s.value = 'soft'; s.dispatchEvent(new Event('change', { bubbles: true })); }, 0); }, true);` });
	await session.start(server.url, 'hc', { timeout: 420000 });
	await sleep(4000);
	const chose = await session.chrome.evaluate('window.__chose'), got = await drawn(session);
	check('swap-loading: a renderer chosen while the game loads is the one that draws once it is up', chose === true && got === 'soft' && !session.thrown().length, `chosen ${chose}, renderer ${got} ${session.thrown()[0] ?? ''}`);
});

// (a renderer that does not start: the software renderer's library swapped for one without its entry point, in a copy of the site)
await guard('swap-fallback: a renderer that does not start', { virtual: true, storage: fine }, async (session) => {
	const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'hl-no-renderer-'));
	let bad;
	try {
		fs.cpSync(docs, copy, { recursive: true });
		fs.copyFileSync(path.join(copy, 'xash3d/filesystem_stdio.wasm'), path.join(copy, 'xash3d/libref_soft.wasm'));
		bad = await serveSite(copy, path.resolve(data));
		await place(session, 'hc', 't0a0', bad.url);
		const first = await session.shot();
		await session.command('page_renderer soft');
		await session.script(waits(10), { timeout: 90000 });
		await sleep(600);
		const told = await session.chrome.evaluate(`({ toast: document.getElementById('toast')?.textContent ?? '', kept: localStorage.getItem('half-life.renderer'), shown: document.getElementById('renderer').value })`);
		await sleep(8000); // (the toast goes, and the picture is the game's again)
		const again = await session.difference(first, await session.shot());
		check('swap-fallback: the renderer that ran takes over again, with its picture', await drawn(session) === 'webgl2' && again.mean < STEADY && !session.thrown().length, `renderer ${await drawn(session)}, differs by ${again.mean.toFixed(1)} ${session.thrown()[0] ?? ''}`);
		check('swap-fallback: the player is told, and the choice is put back', /could not be changed/.test(told.toast) && told.kept === 'webgl2' && told.shown === 'webgl2', JSON.stringify(told));
	} finally {
		await bad?.close();
		fs.rmSync(copy, { recursive: true, force: true });
	}
});

await server.close();
process.exit(failed ? 1 : 0);
