import test from 'node:test';
import assert from 'node:assert/strict';
import { engineKeys } from '../web/engine-keys.js';
import { checkKeysProvider } from '../shell/web/gamekeys.js';

// an engine that keeps bindings the way the real one does: bind, unbind, unbindall and resetkeys are console lines, a key does one command
function fakeEngine({ refuse = [], bound = {} } = {}) {
	const map = new Map(Object.entries(bound)), log = [];
	return {
		log,
		command(text) {
			log.push(text);
			const name = (key) => (key === '0x5c' ? '\\' : key);
			const bind = /^bind "([^"]*)" "([^"]*)"$/.exec(text);
			if (bind) { if (!refuse.includes(name(bind[1]))) map.set(name(bind[1]), bind[2]); return; }
			const unbind = /^unbind "([^"]*)"$/.exec(text);
			if (unbind) { map.delete(name(unbind[1])); return; }
			if (text === 'unbindall') map.clear();
			if (text === 'resetkeys') { map.clear(); map.set('SPACE', '+jump'); map.set('F6', 'savequick'); }
		},
		binding: (name) => map.get(name) ?? '',
		saveSettings() { log.push('save'); }
	};
}
const ACTIONS = [{ id: '+forward', label: 'Move forward', group: 'Movement' }, { id: '+use', label: 'Use', group: 'Actions' }];
const QUICK = { F6: 'save quick', F7: 'load quick' };
const started = (engine, defaults = [{ key: 'w', action: '+forward' }, { key: 'e', action: '+use' }]) => {
	const keys = engineKeys({ engine, quickKeys: QUICK });
	keys.start({ actions: ACTIONS, defaults });
	return keys;
};

test('the provider is not available until an entry has started it, and starting fills the same list in', () => {
	const keys = engineKeys({ engine: fakeEngine(), quickKeys: QUICK });
	const list = keys.actions;
	assert.equal(keys.available(), false);
	keys.start({ actions: ACTIONS, defaults: [] });
	assert.equal(keys.available(), true);
	assert.equal(keys.actions, list);
	assert.deepEqual(keys.actions.map((a) => a.id), ['+forward', '+use']);
});

test('read gives the bindings the engine has for the keys the page knows, and none of the others', () => {
	const keys = started(fakeEngine({ bound: { w: '+forward', UPARROW: '+forward', MOUSE1: '+attack', '~': 'toggleconsole', F6: 'save quick' } }));
	assert.deepEqual(keys.read(), { w: '+forward', UPARROW: '+forward', MOUSE1: '+attack', F6: 'save quick' });
});

test('bind sends the engine\'s command and saves the settings, and unbind does the same for no action', () => {
	const engine = fakeEngine();
	const keys = started(engine);
	keys.bind('f', '+use');
	assert.deepEqual(engine.log, ['bind "f" "+use"', 'save']);
	assert.equal(keys.read().f, '+use');
	engine.log.length = 0;
	keys.bind('f', null);
	assert.deepEqual(engine.log, ['unbind "f"', 'save']);
	assert.equal(keys.read().f, undefined);
});

test('a bind that does not read back throws, and the settings are left alone', () => {
	const engine = fakeEngine({ refuse: ['\\'] });
	const keys = started(engine);
	assert.throws(() => keys.bind('\\', '+use'), /cannot be used/);
	assert.deepEqual(engine.log, ['bind "0x5c" "+use"']);
});

test('reset starts from unbindall, applies the entry\'s defaults and the quick save keys they lack, and saves once', () => {
	const engine = fakeEngine({ bound: { x: '+use' } });
	const keys = started(engine);
	keys.reset();
	assert.deepEqual(engine.log, ['unbindall', 'bind "w" "+forward"', 'bind "e" "+use"', 'bind "F6" "save quick"', 'bind "F7" "load quick"', 'save']);
	assert.deepEqual(keys.read(), { w: '+forward', e: '+use', F6: 'save quick', F7: 'load quick' });
});

test('a quick save key that the defaults already have is not bound twice', () => {
	const engine = fakeEngine();
	const keys = started(engine, [{ key: 'F6', action: 'save quick' }, { key: 'w', action: '+forward' }]);
	keys.reset();
	assert.deepEqual(engine.log, ['unbindall', 'bind "F6" "save quick"', 'bind "w" "+forward"', 'bind "F7" "load quick"', 'save']);
});

test('reset of an entry without defaults has the engine reset its keys, then words the quick save keys as the menu looks them up', () => {
	const engine = fakeEngine();
	const keys = started(engine, []);
	keys.reset();
	assert.deepEqual(engine.log, ['unbindall', 'resetkeys', 'bind "F6" "save quick"', 'bind "F7" "load quick"', 'save']);
	assert.equal(keys.read().F6, 'save quick');
});

test('fromEvent gives the key, or why it was refused', () => {
	const keys = started(fakeEngine());
	assert.deepEqual(keys.fromEvent({ code: 'KeyW', key: 'w' }), { key: 'w' });
	assert.deepEqual(keys.fromEvent({ code: 'ShiftRight', key: 'Shift' }), { key: 'SHIFT' });
	assert.match(keys.fromEvent({ code: 'Escape', key: 'Escape' }).refused, /menu/);
	assert.match(keys.fromEvent({ code: 'F11', key: 'F11' }).refused, /browser/);
	assert.match(keys.fromEvent({ code: 'MediaPlayPause', key: 'MediaPlayPause' }).refused, /cannot be used for the game/);
});

test('the provider has the shape the shell checks, before and after it is started, with the mouse keys', () => {
	const keys = engineKeys({ engine: fakeEngine(), quickKeys: QUICK });
	checkKeysProvider(keys);
	keys.start({ actions: ACTIONS, defaults: [] });
	checkKeysProvider(keys);
	assert.equal(keys.slots, 2);
	assert.equal(keys.live, true);
	assert.deepEqual(keys.mouse.buttons.map((b) => b.key), ['MOUSE1', 'MOUSE2', 'MOUSE3', 'MOUSE4', 'MOUSE5', 'MWHEELUP', 'MWHEELDOWN']);
	assert.equal(keys.label('UPARROW'), 'Up arrow');
});

test("reset words a quick save key as the entry's own action does: Day One's is a compound command", () => {
	const engine = fakeEngine();
	const keys = engineKeys({ engine, quickKeys: QUICK });
	keys.start({
		actions: [...ACTIONS, { id: 'echo Quicksaving...; wait; save quick', label: 'Quick save', group: 'Other' }, { id: 'load quick', label: 'Quick load', group: 'Other' }],
		defaults: [{ key: 'w', action: '+forward' }]
	});
	keys.reset();
	assert.deepEqual(engine.log, ['unbindall', 'bind "w" "+forward"', 'bind "F6" "echo Quicksaving...; wait; save quick"', 'bind "F7" "load quick"', 'save']);
	assert.equal(keys.read().F6, 'echo Quicksaving...; wait; save quick');
});

test('a backslash goes to the console by its hex name, which the parser can take, and is read back by its own', () => {
	const engine = fakeEngine();
	const keys = started(engine);
	keys.bind('\\', '+use');
	assert.deepEqual(engine.log, ['bind "0x5c" "+use"', 'save']);
	assert.equal(keys.read()['\\'], '+use');
	engine.log.length = 0;
	keys.bind('\\', null);
	assert.deepEqual(engine.log, ['unbind "0x5c"', 'save']);
	assert.equal(keys.read()['\\'], undefined);
});

test('a key the engine does not take is named in the error', () => {
	const keys = started(fakeEngine({ refuse: ['x'] }));
	assert.throws(() => keys.bind('x', '+use'), /^Error: X cannot be used for the game\.$/);
});

test('reset words the defaults as the entry\'s own list does, whatever their case, and uses the hex name for a backslash', () => {
	const engine = fakeEngine();
	const keys = engineKeys({ engine, quickKeys: {} });
	keys.start({ actions: [{ id: '+attack', label: 'Primary attack', group: 'Actions' }, { id: '+attack2', label: 'Secondary attack', group: 'Actions' }], defaults: [{ key: 'ENTER', action: '+ATTACK' }, { key: '\\', action: '+attack2' }] });
	keys.reset();
	assert.deepEqual(engine.log, ['unbindall', 'bind "ENTER" "+attack"', 'bind "0x5c" "+attack2"', 'save']);
	assert.deepEqual(keys.read(), { ENTER: '+attack', '\\': '+attack2' });
});

test('reset reads each key back, saves what was set, and says which keys the engine would not take', () => {
	const engine = fakeEngine({ refuse: ['e', 'w'] });
	const keys = started(engine);
	assert.throws(() => keys.reset(), /^Error: W, E could not be set\.$/);
	assert.equal(engine.log.at(-1), 'save');
	assert.equal(engine.log.filter((l) => l === 'save').length, 1);
});

test('the provider gives the code that names the picture of a key', () => {
	const keys = started(fakeEngine());
	assert.equal(keys.code('w'), 'KeyW');
	assert.equal(keys.code('UPARROW'), 'ArrowUp');
	assert.equal(keys.code('MOUSE1'), '');
	checkKeysProvider(keys);                       // (the shell takes it)
});

test('each mouse button has an icon for the game bar', () => {
	const keys = engineKeys({ engine: fakeEngine(), quickKeys: QUICK });
	assert.deepEqual(keys.mouse.buttons.map((b) => b.icon), ['mouseL', 'mouseR', 'mouseM', 'mouse', 'mouse', 'up', 'down']);
});
