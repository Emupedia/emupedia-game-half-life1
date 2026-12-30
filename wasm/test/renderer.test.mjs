// Which renderer draws the game, what the page does when the engine changes it in a running game, and how the page is loaded anew after a publish.
//
//   node --test wasm/test/renderer.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import { removeRestartSave, rendererDone, rendererOf, RENDERERS, RESTART_SAVE, restartForUpdate, takeRestart } from '../web/renderer.js';

const store = () => {
	const kept = new Map();
	return { kept, getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value), removeItem: (key) => kept.delete(key) };
};

// a file system of its own, as the engine's
function fakeEngine({ files = {} } = {}) {
	const fs = new Map(Object.entries(files));
	return {
		fs,
		FS: { unlink: (path) => { if (!fs.delete(path)) throw new Error('ENOENT'); } }
	};
}

test('there are two renderers, WebGL 2 unless the player chose the other', () => {
	assert.deepEqual(RENDERERS.choices.map((c) => [c.value, c.label]), [['webgl2', 'WebGL 2'], ['soft', 'Software']]);
	assert.equal(RENDERERS.dflt, 'webgl2');
	assert.equal(rendererOf('soft'), 'soft');
	for (const other of ['webgl2', 'webgl', 'gl', '', null, undefined]) assert.equal(rendererOf(other), 'webgl2', String(other));
});

test('a renderer that took over is kept, and the menu is told its defaults', () => {
	const kept = new Map(), calls = [];
	const menu = { refresh: () => calls.push('refresh'), apply: () => calls.push('apply') };
	rendererDone('soft', true, { prefs: { set: (k, v) => kept.set(k, v) }, running: 'webgl2', menus: [menu], toast: () => calls.push('toast') });
	assert.deepEqual([kept.get('renderer'), calls], ['soft', ['refresh', 'apply']]);
});

test('one that did not take over is put back, and the player is told', () => {
	const kept = new Map(), said = [];
	rendererDone('soft', false, { prefs: { set: (k, v) => kept.set(k, v) }, running: 'webgl2', menus: [{ refresh: () => said.push('refresh'), apply: () => said.push('apply') }], toast: (text) => said.push(text) });
	assert.deepEqual([kept.get('renderer'), said], ['webgl2', ['The renderer could not be changed.']]);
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
	assert.deepEqual(takeRestart(kept), { entry: 'hc', save: new Uint8Array([1, 2, 250]) }, 'a saved game goes over the reload too');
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
