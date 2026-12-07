import test from 'node:test';
import assert from 'node:assert/strict';
import { ENGINE_KEYS, MOUSE_KEYS, codeOf, engineKey, keyLabel, refusal } from '../web/key-names.js';

test('letters and digits are the engine\'s single characters', () => {
	assert.equal(engineKey('KeyW'), 'w');
	assert.equal(engineKey('KeyA'), 'a');
	assert.equal(engineKey('Digit1'), '1');
	assert.equal(engineKey('Digit0'), '0');
});

test('left and right Shift, Ctrl and Alt are one key each', () => {
	assert.equal(engineKey('ShiftLeft'), 'SHIFT');
	assert.equal(engineKey('ShiftRight'), 'SHIFT');
	assert.equal(engineKey('ControlLeft'), 'CTRL');
	assert.equal(engineKey('ControlRight'), 'CTRL');
	assert.equal(engineKey('AltLeft'), 'ALT');
	assert.equal(engineKey('AltRight'), 'ALT');
});

test('the numpad has the engine\'s arrow names', () => {
	assert.equal(engineKey('Numpad8'), 'KP_UPARROW');
	assert.equal(engineKey('Numpad2'), 'KP_DOWNARROW');
	assert.equal(engineKey('Numpad0'), 'KP_INS');
	assert.equal(engineKey('Numpad1'), 'KP_END');
	assert.equal(engineKey('Numpad5'), 'KP_5');
	assert.equal(engineKey('NumpadDecimal'), 'KP_DEL');
	assert.equal(engineKey('NumpadEnter'), 'KP_ENTER');
	assert.equal(engineKey('NumpadAdd'), 'KP_PLUS');
	assert.equal(engineKey('NumpadSubtract'), 'KP_MINUS');
	assert.equal(engineKey('NumpadDivide'), 'KP_SLASH');
});

test('the semicolon is spelled out, because a raw one ends the command', () => {
	assert.equal(engineKey('Semicolon'), 'SEMICOLON');
	assert.equal(engineKey('Comma'), ',');
	assert.equal(engineKey('Slash'), '/');
	assert.equal(engineKey('Backquote'), '`');
});

test('the editing and arrow keys, and the function keys', () => {
	const names = { PageUp: 'PGUP', PageDown: 'PGDN', Insert: 'INS', Delete: 'DEL', Home: 'HOME', End: 'END', Space: 'SPACE', Backspace: 'BACKSPACE', Enter: 'ENTER', Tab: 'TAB',
		ArrowUp: 'UPARROW', ArrowDown: 'DOWNARROW', ArrowLeft: 'LEFTARROW', ArrowRight: 'RIGHTARROW', Pause: 'PAUSE', CapsLock: 'CAPSLOCK', F1: 'F1', F10: 'F10', F12: 'F12' };
	for (const [code, name] of Object.entries(names)) assert.equal(engineKey(code), name, code);
});

test('Escape, F11, the Windows and Command keys and the context menu key are refused with a reason; F1 to F10 and F12 are not', () => {
	for (const code of ['Escape', 'F11', 'MetaLeft', 'MetaRight', 'OSLeft', 'ContextMenu']) assert.match(refusal(code), /\S/, code);
	assert.match(refusal('Escape'), /menu/i);
	assert.match(refusal('F11'), /browser/i);
	for (const code of ['F1', 'F5', 'F10', 'F12', 'KeyW', 'Space', 'ShiftLeft']) assert.equal(refusal(code), null, code);
});

test('a code the engine has no name for is null', () => {
	assert.equal(engineKey('MediaPlayPause'), null);
	assert.equal(engineKey('NumLock'), null);
	assert.equal(engineKey('Escape'), null);
	assert.equal(engineKey(undefined), null);
});

test('labels are readable', () => {
	assert.equal(keyLabel('UPARROW'), 'Up arrow');
	assert.equal(keyLabel('MOUSE1'), 'Left mouse button');
	assert.equal(keyLabel('MOUSE2'), 'Right mouse button');
	assert.equal(keyLabel('MWHEELUP'), 'Mouse wheel up');
	assert.equal(keyLabel('w'), 'W');
	assert.equal(keyLabel('1'), '1');
	assert.equal(keyLabel(','), ',');
	assert.equal(keyLabel('KP_END'), 'Num 1');
	assert.equal(keyLabel('KP_UPARROW'), 'Num 8');
	assert.equal(keyLabel('SEMICOLON'), ';');
	assert.equal(keyLabel('PGDN'), 'Page Down');
	assert.equal(keyLabel('SHIFT'), 'Shift');
	assert.equal(keyLabel('F6'), 'F6');
	assert.equal(keyLabel('SOMETHING'), 'SOMETHING');            // a name the page does not know is shown as it is
});

test('every name engineKey can give, and every mouse key, is one the page reads the bindings of', () => {
	const codes = ['Minus', 'Equal', 'BracketLeft', 'BracketRight', 'Semicolon', 'Quote', 'Backquote', 'Backslash', 'Comma', 'Period', 'Slash', 'Space', 'Enter', 'Tab', 'Backspace',
		'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ControlRight', 'AltLeft', 'CapsLock', 'ScrollLock', 'Insert', 'Delete', 'Home', 'End', 'PageUp', 'PageDown', 'Pause',
		'Numpad0', 'Numpad1', 'Numpad2', 'Numpad3', 'Numpad4', 'Numpad5', 'Numpad6', 'Numpad7', 'Numpad8', 'Numpad9', 'NumpadDecimal', 'NumpadEnter', 'NumpadAdd', 'NumpadSubtract', 'NumpadDivide',
		...Array.from({ length: 26 }, (_, i) => `Key${String.fromCharCode(65 + i)}`), ...Array.from({ length: 10 }, (_, i) => `Digit${i}`), ...Array.from({ length: 12 }, (_, i) => `F${i + 1}`)];
	for (const code of codes) {
		const name = engineKey(code);
		if (refusal(code) === null) assert.ok(ENGINE_KEYS.includes(name), `${code} -> ${name}`);
	}
	assert.deepEqual(MOUSE_KEYS.map((m) => m.key), ['MOUSE1', 'MOUSE2', 'MOUSE3', 'MOUSE4', 'MOUSE5', 'MWHEELUP', 'MWHEELDOWN']);
	for (const { key, label } of MOUSE_KEYS) { assert.ok(ENGINE_KEYS.includes(key)); assert.equal(label, keyLabel(key)); }
	assert.equal(new Set(ENGINE_KEYS).size, ENGINE_KEYS.length);
});

test('the key the engine keeps for its console is refused, because a binding on it never runs', () => {
	assert.match(refusal('Backquote'), /console/);
});

test('codeOf gives the KeyboardEvent.code that names the picture of an engine key, and nothing for the mouse or an unknown name', () => {
	const want = { w: 'KeyW', '5': 'Digit5', F3: 'F3', UPARROW: 'ArrowUp', DOWNARROW: 'ArrowDown', SHIFT: 'ShiftLeft', CTRL: 'ControlLeft', ALT: 'AltLeft', KP_5: 'Numpad5', KP_PLUS: 'NumpadAdd',
		SEMICOLON: 'Semicolon', '\\': 'Backslash', SPACE: 'Space', ENTER: 'Enter', INS: 'Insert', PGUP: 'PageUp', KP_ENTER: 'NumpadEnter' };
	for (const [name, code] of Object.entries(want)) assert.equal(codeOf(name), code, name);
	for (const name of ['MOUSE1', 'MWHEELUP', 'nonsense', '', undefined, null]) assert.equal(codeOf(name), '', String(name));
});

test('the code of every keyboard key the page knows is a code that gives that key back', () => {
	const mouse = new Set(MOUSE_KEYS.map((m) => m.key));
	for (const name of ENGINE_KEYS.filter((k) => !mouse.has(k))) {
		const code = codeOf(name);
		assert.notEqual(code, '', name);
		assert.equal(engineKey(code), name, `${name} -> ${code}`);
	}
});
