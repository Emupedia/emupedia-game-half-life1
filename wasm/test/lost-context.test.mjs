// A lost WebGL context (wasm/web/lost-context.js): what was drawn with it is gone, so the game is saved and the page loaded anew, which takes it up from that save.

import test from 'node:test';
import assert from 'node:assert/strict';
import { watchContext } from '../web/lost-context.js';
import { RESTART_SAVE, takeRestart } from '../web/renderer.js';

const SAVE = `/rodir/valve/save/${RESTART_SAVE}.sav`;

// a page with a game that plays: the canvas, the engine as the page asks it, the tab's storage, clocks that the test moves, and what the page did
function page({ playing = true, players = 1, running = true, store = new Map() } = {}) {
	const did = [], timers = [], files = {};
	const engine = {
		command: (text) => {
			did.push(text);
			if (text === `save ${RESTART_SAVE}`) files[SAVE] = new Uint8Array([7, 8, 9]);
		},
		cvar: (name) => ({ host_serverstate: playing ? 2 : 0, maxplayers: players })[name],
		pausePlayingAlone: () => did.push('pause'),
		saveSettings: () => did.push('settings kept'),
		FS: {
			readFile: (path) => { if (!files[path]) throw new Error('no such file'); return files[path]; },
			unlink: (path) => { delete files[path]; }
		}
	};
	const tab = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value), removeItem: (key) => store.delete(key) };
	const canvas = new EventTarget();
	let time = 1_000_000;
	watchContext({
		canvas, store: tab, now: () => time,
		game: () => (running ? { entry: 'hc', folder: 'valve', engine, saves: { changed: () => did.push('saves changed') } } : null),
		reload: () => did.push('reload'),
		ended: (title) => did.push(`ended: ${title}`),
		toast: () => did.push('toast'),
		timers: { setTimeout: (run, ms) => timers.push({ run, at: time + ms }), clearTimeout: (id) => { delete timers[id - 1]; } }
	});
	const pass = (ms) => {
		time += ms;
		timers.forEach((timer, i) => { if (timer && timer.at <= time) { delete timers[i]; timer.run(); } });
	};
	const lose = () => {
		const event = new Event('webglcontextlost', { cancelable: true });
		canvas.dispatchEvent(event);
		return event;
	};
	return { did, files, store, tab, pass, lose, restore: () => canvas.dispatchEvent(new Event('webglcontextrestored')) };
}

test('a game that loses its context is paused and saved, and once the context is back the page comes up with that save', () => {
	const at = page();
	assert.ok(at.lose().defaultPrevented); // (or the browser never restores it)
	assert.deepEqual(at.did, ['pause', `save ${RESTART_SAVE}`, 'toast']);
	at.restore();
	at.pass(1000);
	assert.deepEqual(at.did.slice(3), ['settings kept', 'saves changed', 'reload']);
	assert.equal(at.files[SAVE], undefined); // (not left among the player's saves)
	assert.deepEqual(takeRestart(at.tab), { entry: 'hc', save: new Uint8Array([7, 8, 9]) });
});

test('a context that does not come back: the player is told, and Restart takes the game up', () => {
	const at = page();
	at.lose();
	at.pass(11000);
	assert.ok(at.did.includes('ended: The graphics were reset'));
	assert.ok(!at.did.includes('reload'));
	assert.deepEqual(takeRestart(at.tab), { entry: 'hc', save: new Uint8Array([7, 8, 9]) });
});

test('a game that cannot be saved (no map up, or a match) comes up anew without a save', () => {
	for (const how of [{ playing: false }, { players: 8 }]) {
		const at = page(how);
		at.lose();
		at.restore();
		at.pass(1000);
		assert.ok(!at.did.some((what) => what.startsWith('save ')), JSON.stringify(how));
		assert.ok(at.did.includes('reload'));
		assert.deepEqual(takeRestart(at.tab), { entry: 'hc', save: null });
	}
});

test('a context lost again soon after a restart does not reload the page for ever', () => {
	const store = new Map();
	const first = page({ store });
	first.lose();
	first.restore();
	first.pass(1000);
	takeRestart(first.tab); // (the page that came up took it)
	const second = page({ store });
	second.lose();
	second.restore();
	second.pass(1000);
	assert.ok(!second.did.includes('reload'));
	assert.ok(second.did.includes('ended: The graphics were reset again'));
});

test('with no game up, nothing is saved or loaded anew', () => {
	const at = page({ running: false });
	at.lose();
	at.restore();
	at.pass(20000);
	assert.deepEqual(at.did, []);
});

test('a second report of the same loss changes nothing', () => {
	const at = page();
	at.lose();
	at.lose();
	assert.deepEqual(at.did, ['pause', `save ${RESTART_SAVE}`, 'toast']);
});
