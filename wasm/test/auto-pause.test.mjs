// A game that is being played alone is paused when the page is hidden, and a click on the game takes it up again if the page paused it (web/auto-pause.js, wired in web/engine.js, and the engine's Wasm_PausePlayingAlone and
// Wasm_ResumePausedByPage of recipe/patches/engine-pause-export.patch). The page's part is run here with stand-ins for the window, the canvas and the engine; the engine's is read as text, and the patch is checked
// to apply to the engine of this repository. That a hidden page really pauses a game, that a click takes it up, and that neither touches a pause that is the player's, is looked at on the real engine by
// wasm/pause-check.mjs.
//
//   node --test wasm/test/

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { pauseWhenHidden, resumeOnClick } from '../web/auto-pause.js';
import { startEngine } from '../web/engine.js';
import { GAMES } from '../web/games.js';

const wasm = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const patchFile = path.join(wasm, 'recipe', 'patches', 'engine-pause-export.patch');

test('hiding the page asks the engine to pause, showing it does not', () => {
	const target = new EventTarget();
	let hidden = false, asked = 0;
	const stop = pauseWhenHidden({ target, hidden: () => hidden, pause: () => { asked++; } });
	target.dispatchEvent(new Event('visibilitychange'));
	assert.equal(asked, 0, 'shown: nothing');
	hidden = true;
	target.dispatchEvent(new Event('visibilitychange'));
	assert.equal(asked, 1, 'hidden: asked once');
	hidden = false;
	target.dispatchEvent(new Event('visibilitychange'));
	assert.equal(asked, 1, 'shown again: the game is left as it is, for the player');
	stop();
	hidden = true;
	target.dispatchEvent(new Event('visibilitychange'));
	assert.equal(asked, 1, 'stopped');
});

// the engine's factory, with the one function the page calls
const run = async ({ ccall, hidden, onStop = () => {} }) => {
	const target = new EventTarget(), FS = { mkdirTree() {}, writeFile() {}, chdir() {}, mkdir() {} };
	const factory = (options) => { queueMicrotask(() => options.onRuntimeInitialized.call({ FS, ccall })); return Promise.resolve(); };
	const engine = await startEngine({ game: GAMES.find((g) => g.id === 'hc'), files: new Map(), canvas: {}, factory, onStop, target, hidden });
	return { engine, target };
};

test('startEngine pauses through Wasm_PausePlayingAlone when the page is hidden, and says whether it did', async () => {
	const calls = [];
	let hidden = false, answer = 1;
	const { engine, target } = await run({ ccall: (name, type, types, args) => { calls.push([name, type, types, args]); return answer; }, hidden: () => hidden });
	target.dispatchEvent(new Event('visibilitychange'));
	assert.deepEqual(calls, [], 'shown: the engine is not asked');
	hidden = true;
	target.dispatchEvent(new Event('visibilitychange'));
	assert.deepEqual(calls, [['Wasm_PausePlayingAlone', 'number', [], []]]);
	assert.equal(engine.pausePlayingAlone(), true, 'the engine paused a game');
	answer = 0;
	assert.equal(engine.pausePlayingAlone(), false, 'and there was no game to pause');
});

test('an engine without the function is not an error: nothing is paused', async () => {
	const { engine, target } = await run({ ccall: () => { throw new Error('function is not exported'); }, hidden: () => true });
	assert.doesNotThrow(() => target.dispatchEvent(new Event('visibilitychange')));
	assert.equal(engine.pausePlayingAlone(), false);
});

test('a page that is hidden after the game has stopped asks nothing', async () => {
	const calls = [];
	let stoppedTimes = 0;
	const target = new EventTarget(), FS = { mkdirTree() {}, writeFile() {}, chdir() {}, mkdir() {} };
	let options;
	const factory = (o) => { options = o; queueMicrotask(() => o.onRuntimeInitialized.call({ FS, ccall: (name) => { calls.push(name); return 1; } })); return Promise.resolve(); };
	await startEngine({ game: GAMES.find((g) => g.id === 'hc'), files: new Map(), canvas: {}, factory, onStop: () => { stoppedTimes++; }, target, hidden: () => true });
	options.onExit();
	assert.equal(stoppedTimes, 1);
	target.dispatchEvent(new Event('visibilitychange'));
	assert.deepEqual(calls, [], 'the engine that has quit is not called');
});

test('a click on the game asks the engine to take it up a moment later, not at once, and it can be stopped', () => {
	const element = new EventTarget(), later = [];
	let resumed = 0;
	const stop = resumeOnClick({ element, resume: () => { resumed++; }, schedule: (fn, ms) => later.push([fn, ms]) });
	element.dispatchEvent(new Event('click'));
	assert.equal(resumed, 0, 'not in the click itself: the engine has not yet read the press and the release, which would fire a shot if the game went on as they came');
	assert.equal(later.length, 1);
	assert.ok(later[0][1] >= 30 && later[0][1] <= 200, `after a few frames of the engine, not a noticeable wait (${later[0][1]} ms)`);
	later[0][0]();
	assert.equal(resumed, 1);
	stop();
	element.dispatchEvent(new Event('click'));
	assert.equal(later.length, 1, 'stopped');
});

test('startEngine takes a game up through Wasm_ResumePausedByPage after a click on the canvas, and says whether it did', async () => {
	const calls = [];
	let answer = 1;
	const canvas = new EventTarget();
	const target = new EventTarget(), FS = { mkdirTree() {}, writeFile() {}, chdir() {}, mkdir() {} };
	const factory = (options) => { queueMicrotask(() => options.onRuntimeInitialized.call({ FS, ccall: (name) => { calls.push(name); return answer; } })); return Promise.resolve(); };
	const engine = await startEngine({ game: GAMES.find((g) => g.id === 'hc'), files: new Map(), canvas, factory, onStop: () => {}, target, hidden: () => false });
	canvas.dispatchEvent(new Event('click'));
	assert.deepEqual(calls, [], 'a moment later, not in the click');
	await new Promise((resolve) => setTimeout(resolve, 150));
	assert.deepEqual(calls, ['Wasm_ResumePausedByPage']);
	assert.equal(engine.resumePausedByPage(), true);
	answer = 0;
	assert.equal(engine.resumePausedByPage(), false, 'and there was no pause of the page to take up');
});

test('a click after the game has stopped asks nothing, and an engine without the function is not an error', async () => {
	const calls = [];
	const canvas = new EventTarget(), target = new EventTarget(), FS = { mkdirTree() {}, writeFile() {}, chdir() {}, mkdir() {} };
	let options, throwing = false;
	const factory = (o) => { options = o; queueMicrotask(() => o.onRuntimeInitialized.call({ FS, ccall: (name) => { calls.push(name); if (throwing) throw new Error('function is not exported'); return 1; } })); return Promise.resolve(); };
	const engine = await startEngine({ game: GAMES.find((g) => g.id === 'hc'), files: new Map(), canvas, factory, onStop: () => {}, target, hidden: () => false });
	throwing = true;
	assert.equal(engine.resumePausedByPage(), false, 'an engine that has not got the function: nothing is taken up');
	throwing = false;
	options.onExit();
	canvas.dispatchEvent(new Event('click'));
	await new Promise((resolve) => setTimeout(resolve, 150));
	assert.deepEqual(calls, ['Wasm_ResumePausedByPage'], 'only the direct call above: the engine that has quit is not called');
});

test('the engine export pauses only a level of a single player game that is being played and not paused, and is exported to the page', () => {
	const patch = fs.readFileSync(patchFile, 'utf8');
	assert.match(patch, /\+EMSCRIPTEN_KEEPALIVE int Wasm_PausePlayingAlone\( void \)/);
	assert.match(patch, /#if XASH_EMSCRIPTEN/);
	for (const condition of ['!SV_Active()', 'sv.background', 'sv.paused', '!Host_IsSinglePlayerGame()', '!CL_Active()', '!CL_IsInGame()', '!sv_pausable.value', 'CL_IsPlaybackDemo()', 'UI_CreditsActive()']) {
		assert.ok(patch.includes(condition), `${condition}: a case where the page does not pause`);
	}
	assert.ok(patch.indexOf('SV_TogglePause( "Paused: the page is hidden.') > patch.indexOf('UI_CreditsActive()'), 'and pauses after all of them');
	assert.match(patch, /return 1;/);
	assert.match(patch, /return 0;/);
});

test('the engine takes up only a pause that the page made and no toggle has changed since, and waits while the menu or the console is open', () => {
	const patch = fs.readFileSync(patchFile, 'utf8');
	assert.match(patch, /\+EMSCRIPTEN_KEEPALIVE int Wasm_ResumePausedByPage\( void \)/);
	const resume = patch.slice(patch.indexOf('+EMSCRIPTEN_KEEPALIVE int Wasm_ResumePausedByPage'));
	assert.ok(resume.indexOf('!wasm_paused_by_page') < resume.indexOf('SV_TogglePause( NULL )'), 'nothing that the page did not pause');
	for (const condition of ['!SV_Active()', 'sv.background', '!sv.paused', '!Host_IsSinglePlayerGame()', '!CL_Active()', '!CL_IsInGame()']) assert.ok(resume.includes(condition), condition);
	assert.ok(resume.indexOf('wasm_paused_by_page = false') < resume.indexOf('!CL_IsInGame()') && resume.indexOf('!CL_IsInGame()') < resume.indexOf('SV_TogglePause( NULL )'), 'a pause that is gone is forgotten; the menu or the console that is open is waited for; then the game goes on');
	// every toggle of the pause clears the mark: it is done in SV_TogglePause itself, and the page's pause sets it after its own toggle
	assert.match(patch, /\+static qboolean wasm_paused_by_page;/);
	assert.match(patch, /sv\.paused \^= 1;\n\+#if XASH_EMSCRIPTEN\n\+\twasm_paused_by_page = false;\n\+#endif/);
	assert.ok(patch.indexOf('wasm_paused_by_page = true;') > patch.indexOf('SV_TogglePause( "Paused: the page is hidden.'), 'the page\'s own toggle is marked after it');
});

test('the patched C has the message in one line, with an escape for the end of it (a literal line break inside a string does not compile)', () => {
	const root = path.resolve(wasm, '..');
	const work = fs.mkdtempSync(path.join(os.tmpdir(), 'pause-patch-'));
	try {
		fs.mkdirSync(path.join(work, 'engine', 'server'), { recursive: true });
		fs.copyFileSync(path.join(root, 'engine', 'server', 'sv_client.c'), path.join(work, 'engine', 'server', 'sv_client.c'));
		execFileSync('git', ['apply', '-p1', patchFile], { cwd: work });
		const lines = fs.readFileSync(path.join(work, 'engine', 'server', 'sv_client.c'), 'utf8').split('\n');
		const call = lines.findIndex((line) => line.includes('SV_TogglePause( "Paused: the page is hidden.'));
		assert.ok(call > 0, 'the call is in the file');
		assert.equal(lines[call], '\tSV_TogglePause( "Paused: the page is hidden.\\n" );');
		// every string literal of the added function closes on the line it opens on
		const added = lines.slice(lines.findIndex((line) => line.startsWith('EMSCRIPTEN_KEEPALIVE int Wasm_PausePlayingAlone')), call + 3);
		for (const line of added) assert.equal((line.replace(/\\"/g, '').match(/"/g) ?? []).length % 2, 0, `a string that is closed: ${line}`);
	} finally {
		fs.rmSync(work, { recursive: true, force: true });
	}
});

test('the patch applies to the engine of this repository, which is what build.mjs builds (and to no other patch\'s file)', () => {
	const root = path.resolve(wasm, '..');
	execFileSync('git', ['apply', '--check', '-p1', patchFile], { cwd: root });
	const touched = [...fs.readFileSync(patchFile, 'utf8').matchAll(/^diff --git a\/(\S+)/gm)].map((m) => m[1]);
	assert.deepEqual(touched, ['engine/server/sv_client.c']);
	for (const other of fs.readdirSync(path.join(wasm, 'recipe', 'patches')).filter((n) => n.endsWith('.patch') && n !== 'engine-pause-export.patch')) {
		assert.ok(!fs.readFileSync(path.join(wasm, 'recipe', 'patches', other), 'utf8').includes('a/engine/server/sv_client.c'), `${other} does not touch the same file`);
	}
});
