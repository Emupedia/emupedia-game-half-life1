import test from 'node:test';
import assert from 'node:assert/strict';
import { touchRows, TOUCH_FILE } from '../web/touch-rows.js';

// the engine as the rows see it: the cvars it has now (null where it has none or is not up), and what is typed into its console
function engine({ cvars = {}, up = true } = {}) {
	const typed = [];
	const state = { up };
	return {
		typed, state,
		cvar: (name) => (name in cvars ? cvars[name] : null),
		live: (name) => (state.up ? (name in cvars ? cvars[name] : 0) : null),
		command: (text) => typed.push(text)
	};
}
function ui() {
	let armed = '';
	return { render() {}, arm: (key) => { armed = key; }, armed: () => armed, disarm: () => { armed = ''; } };
}
const rowsOf = (e, shell = ui()) => touchRows(e)([], shell);
const find = (d, label) => d.find((row) => row.label === label);
// how a change is kept: the engine's own screen does not write the file, so the bar asks for it
const SAVE = ['touch_config_file "touch.cfg"', 'touch_exportconfig "touch.cfg"'];
const changes = (e) => e.typed.filter((line) => line !== 'touch_list');

test("the rows are the settings of the game's Touch options screen, but for the switch of the controls (Show controls) and its profiles", () => {
	assert.deepEqual(rowsOf(engine()).map((r) => (r.kind === 'sep' ? '-' : `${r.kind} ${r.label}`)), [
		'range Look X', 'range Look Y', 'range Side', 'range Forward', '-',
		'toggle Ignore mouse', 'toggle Enable acceleration', 'range Power factor', 'range Power multiplier', 'range Exponent', '-',
		'toggle Grid', 'range Grid size', '-',
		'action Reset sensitivity'
	]);
});

test('every row says what it does', () => {
	for (const row of rowsOf(engine())) if (row.kind !== 'sep') assert.ok(row.help && row.help.length > 20, row.label);
});

test("each slider has the range of the game's screen and the engine's own start", () => {
	const d = rowsOf(engine());
	const shape = (label) => { const r = find(d, label); return [r.min, r.max, r.step, r.dflt, r.live]; };
	assert.deepEqual(shape('Look X'), [50, 500, 5, 120, true]);
	assert.deepEqual(shape('Look Y'), [50, 500, 5, 90, true]);
	assert.deepEqual(shape('Side'), [0.02, 1, 0.01, 0.06, true]);
	assert.deepEqual(shape('Forward'), [0.02, 1, 0.01, 0.06, true]);
	assert.deepEqual(shape('Power factor'), [1, 1.7, 0.05, 1.3, true]);
	assert.deepEqual(shape('Power multiplier'), [100, 1000, 1, 400, true]);
	assert.deepEqual(shape('Exponent'), [0, 100, 1, 0, true]);
	assert.deepEqual(shape('Grid size'), [25, 100, 5, 50, true]);
});

test('a slider shows what the engine has, or its start where it has none', () => {
	const d = rowsOf(engine({ cvars: { touch_yaw: 205, touch_sidezone: 0.119999997 } }));
	assert.equal(find(d, 'Look X').get(), 205);
	assert.equal(find(d, 'Side').fmt(find(d, 'Side').get()), '0.12');
	assert.equal(find(d, 'Look Y').get(), 90);
	assert.equal(find(d, 'Power factor').fmt(1.3), '1.30');
	assert.equal(find(d, 'Look X').fmt(205), '205');
});

test('a slider types its cvar, with no long number, and then has the engine write the touch file', () => {
	const cases = [
		['Look X', 205.0000001, 'touch_yaw 205'], ['Look Y', 95, 'touch_pitch 95'],
		['Side', 0.12000000000000001, 'touch_sidezone 0.12'], ['Forward', 0.3, 'touch_forwardzone 0.3'],
		['Power factor', 1.3500000000000003, 'touch_pow_factor 1.35'], ['Power multiplier', 512, 'touch_pow_mult 512'],
		['Exponent', 20, 'touch_exp_mult 20'], ['Grid size', 75, 'touch_grid_count 75']
	];
	for (const [label, value, line] of cases) {
		const e = engine();
		find(rowsOf(e), label).set(value);
		assert.deepEqual(changes(e), [line, ...SAVE], label);
	}
	assert.equal(TOUCH_FILE, 'touch.cfg');
});

test('Enable acceleration and Grid are written with the touch file; Ignore mouse is kept with the other settings, so it is only typed', () => {
	const off = engine({ cvars: { touch_nonlinear_look: 0, touch_grid_enable: 1, m_ignore: 0 } });
	const d = rowsOf(off);
	assert.deepEqual(['Enable acceleration', 'Grid', 'Ignore mouse'].map((label) => find(d, label).value), ['Off', 'On', 'Off']);
	find(d, 'Enable acceleration').act();
	assert.deepEqual(changes(off), ['touch_nonlinear_look 1', ...SAVE]);
	off.typed.length = 0;
	find(d, 'Grid').act();
	assert.deepEqual(changes(off), ['touch_grid_enable 0', ...SAVE]);
	off.typed.length = 0;
	find(d, 'Ignore mouse').act();
	assert.deepEqual(changes(off), ['m_ignore 1']);
	// until the engine has them they are at the engine's own start
	const bare = rowsOf(engine());
	assert.deepEqual(['Enable acceleration', 'Grid', 'Ignore mouse'].map((label) => find(bare, label).value), ['Off', 'On', 'Off']);
});

test('Reset sensitivity asks for a second click, then types what the Reset of the game\'s screen does (with the grid\'s real cvar) and writes the file', () => {
	const e = engine({ cvars: { touch_yaw: 300 } });
	const shell = ui();
	const first = find(rowsOf(e, shell), 'Reset sensitivity');
	assert.equal(first.danger, false);
	first.act();
	assert.deepEqual(changes(e), []);
	const second = rowsOf(e, shell).find((row) => row.kind === 'action');
	assert.equal(second.label, 'Click again to reset');
	assert.equal(second.danger, true);
	second.act();
	assert.deepEqual(changes(e), [
		'touch_pitch 90', 'touch_yaw 120', 'touch_forwardzone 0.06', 'touch_sidezone 0.06', 'touch_grid_enable 1',
		'touch_grid_count 50', 'touch_nonlinear_look 0', 'touch_pow_factor 1.3', 'touch_pow_mult 400', 'touch_exp_mult 0', ...SAVE
	]);
	assert.equal(shell.armed(), '');
});

test('the engine is asked to load its touch settings before they are read or changed, once, and only when it is up (it loads them by itself only when it draws the touch controls)', () => {
	const e = engine({ up: false });
	const rows = touchRows(e);
	rows([], ui());
	assert.deepEqual(e.typed, []);
	e.state.up = true;
	const d = rows([], ui());
	assert.deepEqual(e.typed, ['touch_list']);
	rows([], ui());
	find(d, 'Look X').set(100);
	assert.deepEqual(e.typed, ['touch_list', 'touch_yaw 100', ...SAVE]);
});
