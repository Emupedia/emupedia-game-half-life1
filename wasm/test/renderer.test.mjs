// Which renderer draws the game, and how a running game is started again with another one without losing the place in it.
//
//   node --test wasm/test/renderer.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import { removeRestartSave, rendererOf, RENDERERS, RESTART_SAVE, restartForUpdate, restartGame, takeRestart } from '../web/renderer.js';

const store = () => {
	const kept = new Map();
	return { kept, getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value), removeItem: (key) => kept.delete(key) };
};

// an engine with a file system of its own: `state` is its host_serverstate (2: a game is being played), and `save` writes a saved game unless the game cannot be saved
function fakeEngine({ state = 2, saves = true, files = {} } = {}) {
	const log = [], fs = new Map(Object.entries(files));
	return {
		log, fs,
		cvar: (name) => (name === 'host_serverstate' ? state : NaN),
		command: (text) => {
			log.push(text);
			if (text === `save ${RESTART_SAVE}` && saves) fs.set(`/rodir/valve/save/${RESTART_SAVE}.sav`, new Uint8Array([1, 2, 250]));
		},
		FS: {
			readFile: (path) => { if (!fs.has(path)) throw new Error('ENOENT'); return fs.get(path); },
			unlink: (path) => { if (!fs.delete(path)) throw new Error('ENOENT'); }
		}
	};
}

const restart = async (engine, kept = store()) => {
	const log = [];
	const done = await restartGame({ entry: 'hc', folder: 'valve', engine, store: kept, flush: async () => { log.push('flush'); }, reload: () => log.push('reload') });
	return { done, log, kept };
};

test('there are two renderers, WebGL 2 unless the player chose the other', () => {
	assert.deepEqual(RENDERERS.choices.map((c) => [c.value, c.label]), [['webgl2', 'WebGL 2'], ['soft', 'Software']]);
	assert.equal(RENDERERS.dflt, 'webgl2');
	assert.equal(rendererOf('soft'), 'soft');
	for (const other of ['webgl2', 'webgl', 'gl', '', null, undefined]) assert.equal(rendererOf(other), 'webgl2', String(other));
});

test('a game that is being played is saved, the page is loaded anew, and the save is what is taken up', async () => {
	const engine = fakeEngine();
	const { done, log, kept } = await restart(engine);
	assert.equal(done, true);
	assert.deepEqual(engine.log, [`save ${RESTART_SAVE}`]);
	assert.deepEqual(log, ['flush', 'reload']);
	assert.equal(engine.fs.size, 0, 'the save of the restart is not left among the player\'s');
	assert.deepEqual(takeRestart(kept), { entry: 'hc', save: new Uint8Array([1, 2, 250]) });
	assert.equal(takeRestart(kept), null, 'once');
});

test('a game that cannot be saved now is left running, and nothing is taken up later', async () => {
	// (with an older save of a restart still there: it is not this game's place)
	const engine = fakeEngine({ saves: false, files: { [`/rodir/valve/save/${RESTART_SAVE}.sav`]: new Uint8Array([9]) } });
	const { done, log, kept } = await restart(engine);
	assert.equal(done, false);
	assert.deepEqual(log, []);
	assert.equal(takeRestart(kept), null);
});

test('with no game being played there is nothing to save, and the entry just starts again', async () => {
	const engine = fakeEngine({ state: 0 });
	const { done, log, kept } = await restart(engine);
	assert.equal(done, true);
	assert.deepEqual(engine.log, []);
	assert.deepEqual(log, ['flush', 'reload']);
	assert.deepEqual(takeRestart(kept), { entry: 'hc', save: null });
});

test('what cannot be read as a restart is none, and a store that refuses does not stop the page', () => {
	const kept = store();
	kept.setItem('half-life.restart', 'not json');
	assert.equal(takeRestart(kept), null);
	assert.equal(kept.kept.size, 0);
	assert.equal(takeRestart({ getItem: () => { throw new Error('blocked'); }, removeItem() {} }), null);
});

test('the save of a restart is removed with its picture, whether or not they are there', () => {
	const engine = fakeEngine({ files: { [`/rodir/gearbox/save/${RESTART_SAVE}.sav`]: 1, [`/rodir/gearbox/save/${RESTART_SAVE}.bmp`]: 1, '/rodir/gearbox/save/quick.sav': 1 } });
	removeRestartSave(engine.FS, 'gearbox');
	removeRestartSave(engine.FS, 'gearbox');
	assert.deepEqual([...engine.fs.keys()], ['/rodir/gearbox/save/quick.sav']);
});

test('after a publish the page is loaded anew and takes up the same entry, once for each published version', () => {
	const kept = store(), log = [];
	const update = (version, save) => restartForUpdate({ entry: 'hc', save, version, store: kept, reload: () => log.push('reload') });
	assert.equal(update('bbb'), true);
	assert.deepEqual(takeRestart(kept), { entry: 'hc', save: null });
	assert.equal(update('bbb'), false, 'still the old page after the reload: it starts as it is, it does not go round');
	assert.equal(takeRestart(kept), null);
	assert.equal(update('ccc', new Uint8Array([1, 2, 250])), true);
	assert.deepEqual(takeRestart(kept), { entry: 'hc', save: new Uint8Array([1, 2, 250]) }, 'the save of a change of renderer goes over the reload too');
	assert.deepEqual(log, ['reload', 'reload']);
});

test('where the browser keeps nothing the page is not loaded anew: it could not tell afterwards that it had been', () => {
	const refuses = { getItem: () => null, setItem: () => { throw new Error('blocked'); }, removeItem() {} };
	assert.equal(restartForUpdate({ entry: 'hc', version: 'bbb', store: refuses, reload: () => assert.fail('reloaded') }), false);
});

test('the game\'s menu starts as the renderer wants it where the player has not said: the software renderer with the bitmap buttons and the older background', async () => {
	const { menuDefaults } = await import('../web/renderer.js');
	const kept = (renderer) => ({ get: (name, dflt) => (name === 'renderer' && renderer !== undefined ? renderer : dflt) });
	for (const renderer of [undefined, 'webgl2', 'bogus']) assert.deepEqual(menuDefaults(kept(renderer)), { menulook: 'text', hdbackground: 'on' }, String(renderer));
	assert.deepEqual(menuDefaults(kept('soft')), { menulook: 'pictures', hdbackground: 'off' });
});
