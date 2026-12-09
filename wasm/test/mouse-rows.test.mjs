import test from 'node:test';
import assert from 'node:assert/strict';
import { mouseRows, SENSITIVITY } from '../web/mouse-rows.js';

// the engine as the rows see it: the cvars it has now (null where it has none or is not up), and what is typed into its console
function engine({ cvars = {} } = {}) {
	const typed = [];
	return { typed, cvar: (name) => (name in cvars ? cvars[name] : null), command: (text) => typed.push(text) };
}
const rowsOf = (e) => mouseRows(e)([], { render: () => {} });
const find = (d, label) => d.find((row) => row.label === label);

test('the rows are the game\'s own mouse settings that change what the mouse does in this build: sensitivity, reverse, filter (Mouse look, Look spring and Look strafe change nothing with this client)', () => {
	assert.deepEqual(rowsOf(engine()).map((r) => [r.kind, r.label]), [['range', 'Mouse sensitivity'], ['toggle', 'Reverse mouse'], ['toggle', 'Mouse filter']]);
});

test('every row says what it does, in the words of the game\'s own screen', () => {
	for (const row of rowsOf(engine())) assert.ok(row.help && row.help.length > 20, row.label);
	assert.match(find(rowsOf(engine()), 'Reverse mouse').help, /Move the mouse back to look up/);
	assert.match(find(rowsOf(engine()), 'Mouse filter').help, /Smooth the mouse movement/);
});

test('Mouse sensitivity is the engine\'s sensitivity, 0 to 20 in steps of a tenth, starting at 3 as the game does, and is set by command with a number that has one decimal at most', () => {
	assert.deepEqual(SENSITIVITY, { min: 0, max: 20, step: 0.1, dflt: 3 });
	const e = engine({ cvars: { sensitivity: 7.5 } });
	const row = find(rowsOf(e), 'Mouse sensitivity');
	assert.equal(row.get(), 7.5);
	assert.deepEqual([row.min, row.max, row.step, row.dflt, row.live], [0, 20, 0.1, 3, true]);
	assert.equal(row.fmt(7.5), '7.5');
	assert.equal(row.fmt(3), '3.0');
	row.set(4.30000000001);
	row.set(12);
	assert.deepEqual(e.typed, ['sensitivity 4.3', 'sensitivity 12']);
	// until the engine has the cvar the slider is at the game's start
	assert.equal(find(rowsOf(engine()), 'Mouse sensitivity').get(), 3);
});

test('Reverse mouse is a negative m_pitch: it shows what the engine has, and a click turns the sign, keeping the size', () => {
	const e = engine({ cvars: { m_pitch: 0.022 } });
	const row = find(rowsOf(e), 'Reverse mouse');
	assert.equal(row.value, 'Off');
	row.act();
	assert.deepEqual(e.typed, ['m_pitch -0.022']);
	const back = engine({ cvars: { m_pitch: -0.022 } });
	const on = find(rowsOf(back), 'Reverse mouse');
	assert.equal(on.value, 'On');
	on.act();
	assert.deepEqual(back.typed, ['m_pitch 0.022']);
	// a float that the engine has not quite as 0.022 does not give a long number
	const odd = engine({ cvars: { m_pitch: 0.0219999999552965 } });
	find(rowsOf(odd), 'Reverse mouse').act();
	assert.deepEqual(odd.typed, ['m_pitch -0.022']);
});

test('Reverse mouse with no m_pitch yet (or a pitch of 0) turns to the game\'s own 0.022', () => {
	const e = engine();
	const row = find(rowsOf(e), 'Reverse mouse');
	assert.equal(row.value, 'Off');
	row.act();
	assert.deepEqual(e.typed, ['m_pitch -0.022']);
});

test('a click on a row redraws the panel, so that it shows what the engine has now', () => {
	const e = engine({ cvars: { m_pitch: 0.022, look_filter: 0 } });
	const rendered = [];
	const d = mouseRows(e)([], { render: () => rendered.push(true) });
	for (const label of ['Reverse mouse', 'Mouse filter']) find(d, label).act();
	assert.equal(rendered.length, 2);
});

test('Mouse filter is the engine\'s look_filter, and the client\'s m_filter with it, as the game\'s own screen sets both', () => {
	const e = engine({ cvars: { look_filter: 0 } });
	const row = find(rowsOf(e), 'Mouse filter');
	assert.equal(row.value, 'Off');
	row.act();
	assert.deepEqual(e.typed, ['look_filter 1', 'm_filter 1']);
	const on = engine({ cvars: { look_filter: 1 } });
	assert.equal(find(rowsOf(on), 'Mouse filter').value, 'On');
	find(rowsOf(on), 'Mouse filter').act();
	assert.deepEqual(on.typed, ['look_filter 0', 'm_filter 0']);
	// the client's own cvar answers when the engine has none
	assert.equal(find(rowsOf(engine({ cvars: { m_filter: 1 } })), 'Mouse filter').value, 'On');
});
