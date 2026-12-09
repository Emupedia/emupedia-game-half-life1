import test from 'node:test';
import assert from 'node:assert/strict';
import { keyboardRows } from '../web/keyboard-rows.js';

function engine({ cvars = {} } = {}) {
	const typed = [];
	return { typed, cvar: (name) => (name in cvars ? cvars[name] : null), command: (text) => typed.push(text) };
}

test('the row is the built-in on-screen keyboard of the Gamepad screen of the game, which is about the keyboard: osk_enable, off at the start', () => {
	const d = keyboardRows(engine())([], { render() {} });
	assert.deepEqual(d.map((r) => [r.kind, r.label, r.value]), [['toggle', 'Builtin on-screen keyboard', 'Off']]);
	assert.match(d[0].help, /on-screen keyboard/);
	assert.equal(keyboardRows(engine({ cvars: { osk_enable: 1 } }))([], { render() {} })[0].value, 'On');
});

test('a click types osk_enable the other way and draws the panel again', () => {
	let drawn = 0;
	const off = engine();
	keyboardRows(off)([], { render: () => drawn++ })[0].act();
	const on = engine({ cvars: { osk_enable: 1 } });
	keyboardRows(on)([], { render: () => drawn++ })[0].act();
	assert.deepEqual(off.typed, ['osk_enable 1']);
	assert.deepEqual(on.typed, ['osk_enable 0']);
	assert.equal(drawn, 2);
});
