import test from 'node:test';
import assert from 'node:assert/strict';
import { gameRows } from '../web/game-rows.js';

function engine({ cvars = {} } = {}) {
	const typed = [];
	return { typed, cvar: (name) => (name in cvars ? cvars[name] : null), command: (text) => typed.push(text) };
}
const rowsOf = (e, ui = { render() {} }) => gameRows(e)([], ui);

test('the rows are the two settings of the game\'s Advanced controls screen that are not about the mouse: Crosshair and Auto-aim', () => {
	assert.deepEqual(rowsOf(engine()).map((r) => [r.kind, r.label]), [['toggle', 'Crosshair'], ['toggle', 'Auto-aim']]);
	for (const row of rowsOf(engine())) assert.ok(row.help.length > 20, row.label);
});

test('Crosshair is the engine\'s crosshair cvar and starts on, as the engine does', () => {
	assert.equal(rowsOf(engine())[0].value, 'On');
	const e = engine({ cvars: { crosshair: 0 } });
	const row = rowsOf(e)[0];
	assert.equal(row.value, 'Off');
	row.act();
	assert.deepEqual(e.typed, ['crosshair 1']);
	const on = engine({ cvars: { crosshair: 1 } });
	rowsOf(on)[0].act();
	assert.deepEqual(on.typed, ['crosshair 0']);
});

test('Auto-aim is the cvar sv_aim of the game, on at the start, and is the same as the game\'s own screen sets', () => {
	assert.equal(rowsOf(engine())[1].value, 'On');
	const e = engine({ cvars: { sv_aim: 1 } });
	assert.equal(rowsOf(e)[1].value, 'On');
	rowsOf(e)[1].act();
	assert.deepEqual(e.typed, ['sv_aim 0']);
	const off = engine({ cvars: { sv_aim: 0 } });
	assert.equal(rowsOf(off)[1].value, 'Off');
	rowsOf(off)[1].act();
	assert.deepEqual(off.typed, ['sv_aim 1']);
});

test('a click draws the panel again, so that it shows what the engine has now', () => {
	let drawn = 0;
	const d = gameRows(engine())([], { render: () => drawn++ });
	d[0].act();
	d[1].act();
	assert.equal(drawn, 2);
});
