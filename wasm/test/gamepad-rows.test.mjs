import test from 'node:test';
import assert from 'node:assert/strict';
import { AXES, DEFAULT_BINDING, gamepadRows } from '../web/gamepad-rows.js';

// the engine as the rows see it: the cvars it has now, their text, and what is typed into its console; ui as the shell gives it (choiceRow answers the row it is given, with its kind)
function engine({ cvars = {}, texts = {} } = {}) {
	const typed = [];
	return { typed, cvar: (name) => (name in cvars ? cvars[name] : null), text: (name) => (name in texts ? texts[name] : null), command: (text) => typed.push(text) };
}
const ui = () => ({ rendered: 0, render() { this.rendered++; }, choiceRow: (spec) => ({ kind: 'go', ...spec }) });
const make = (e, u = ui()) => ({ d: gamepadRows(e)([], u), ui: u });
const find = (d, label) => d.find((row) => row.label === label);

test('the rows are the ones of the game\'s own Gamepad screen: the axis binding map (six axes), the built-in on-screen keyboard, and the four sensitivities each with its Invert', () => {
	const { d } = make(engine());
	assert.deepEqual(d.map((r) => [r.kind, r.label]), [
		['grp', 'Axis binding map'],
		['go', 'Axis 1'], ['go', 'Axis 2'], ['go', 'Axis 3'], ['go', 'Axis 4'], ['go', 'Axis 5'], ['go', 'Axis 6'],
		['toggle', 'Builtin on-screen keyboard'],
		['range', 'Side'], ['toggle', 'Invert side'], ['range', 'Forward'], ['toggle', 'Invert forward'], ['range', 'Look X'], ['toggle', 'Invert Look X'], ['range', 'Look Y'], ['toggle', 'Invert Look Y']
	]);
});

test('the choices of an axis are the game\'s: Side, Forward, Yaw, Pitch, Right Trigger, Left Trigger and Not bound, in the letters of joy_axis_binding that its screen writes (its Yaw is p and its Pitch y)', () => {
	assert.deepEqual(AXES, [['s', 'Side'], ['f', 'Forward'], ['p', 'Yaw'], ['y', 'Pitch'], ['r', 'Right Trigger'], ['l', 'Left Trigger'], ['0', 'Not bound']]);
	assert.equal(DEFAULT_BINDING, 'sfpyrl');
});

test('an axis shows what joy_axis_binding says of it, and the engine\'s own start (sfpyrl) until it can say', () => {
	const start = make(engine()).d;
	assert.deepEqual(['Axis 1', 'Axis 2', 'Axis 3', 'Axis 4', 'Axis 5', 'Axis 6'].map((l) => find(start, l).value), ['Side', 'Forward', 'Yaw', 'Pitch', 'Right Trigger', 'Left Trigger']);
	const set = make(engine({ texts: { joy_axis_binding: 's0yp0l' } })).d;
	assert.deepEqual(['Axis 1', 'Axis 2', 'Axis 3', 'Axis 4', 'Axis 5', 'Axis 6'].map((l) => find(set, l).value), ['Side', 'Not bound', 'Pitch', 'Yaw', 'Not bound', 'Left Trigger']);
	// a binding that is short, or has a letter that means nothing, is read as the game's screen reads it: the rest is not bound
	const odd = make(engine({ texts: { joy_axis_binding: 'sx' } })).d;
	assert.deepEqual(['Axis 1', 'Axis 2', 'Axis 3'].map((l) => find(odd, l).value), ['Side', 'Not bound', 'Not bound']);
});

test('the list of an axis has the seven choices, marks the chosen one, and a choice types the whole binding with that letter in the place of the axis', () => {
	const e = engine({ texts: { joy_axis_binding: 'sfpyrl' } });
	const { d } = make(e);
	const choices = find(d, 'Axis 3').choices();
	assert.deepEqual(choices.map((c) => [c.label, c.checked]), [['Side', false], ['Forward', false], ['Yaw', true], ['Pitch', false], ['Right Trigger', false], ['Left Trigger', false], ['Not bound', false]]);
	for (const c of choices) assert.ok(c.help && c.help.length > 5, c.label);
	choices.find((c) => c.label === 'Not bound').set();
	choices.find((c) => c.label === 'Pitch').set();
	assert.deepEqual(e.typed, ['joy_axis_binding sf0yrl', 'joy_axis_binding sfyyrl']);
	// the first and the last place
	find(d, 'Axis 1').choices().find((c) => c.label === 'Left Trigger').set();
	find(d, 'Axis 6').choices().find((c) => c.label === 'Side').set();
	assert.deepEqual(e.typed.slice(2), ['joy_axis_binding lfpyrl', 'joy_axis_binding sfpyrs']);
});

test('a choice reads the binding when it is made, not when the list was drawn: two choices in a row give both', () => {
	let binding = 'sfpyrl';
	const typed = [];
	const e = { cvar: () => null, text: (name) => (name === 'joy_axis_binding' ? binding : null), command: (text) => { typed.push(text); binding = text.split(' ')[1]; } };
	const { d } = make(e);
	find(d, 'Axis 1').choices().find((c) => c.label === 'Forward').set();
	find(d, 'Axis 2').choices().find((c) => c.label === 'Side').set();
	assert.deepEqual(typed, ['joy_axis_binding ffpyrl', 'joy_axis_binding fspyrl']);
});

test('the built-in on-screen keyboard is the engine\'s osk_enable, off at the start', () => {
	const e = engine({ cvars: { osk_enable: 1 } });
	const row = find(make(e).d, 'Builtin on-screen keyboard');
	assert.equal(row.value, 'On');
	assert.match(row.help, /on-screen keyboard/);
	row.act();
	assert.deepEqual(e.typed, ['osk_enable 0']);
	const off = engine();
	assert.equal(find(make(off).d, 'Builtin on-screen keyboard').value, 'Off');
	find(make(off).d, 'Builtin on-screen keyboard').act();
	assert.deepEqual(off.typed, ['osk_enable 1']);
});

test('Side and Forward are joy_side and joy_forward from 0 to 1, Look X and Look Y joy_pitch and joy_yaw from 0 to 200, in steps of a tenth, starting at 1, 1, 100 and 100 as the engine does', () => {
	const { d } = make(engine());
	const sliders = ['Side', 'Forward', 'Look X', 'Look Y'].map((l) => find(d, l));
	assert.deepEqual(sliders.map((r) => [r.min, r.max, r.step, r.dflt, r.live, r.get()]), [[0, 1, 0.1, 1, true, 1], [0, 1, 0.1, 1, true, 1], [0, 200, 0.1, 100, true, 100], [0, 200, 0.1, 100, true, 100]]);
	assert.deepEqual(sliders.map((r) => r.fmt(0.5)), ['0.5', '0.5', '0.5', '0.5']);
	for (const r of sliders) assert.ok(r.help.length > 10, r.label);
});

test('a slider sets the cvar with a number of one decimal, and keeps its sign: an inverted axis stays inverted', () => {
	const e = engine({ cvars: { joy_side: 1, joy_forward: -0.5, joy_pitch: 100, joy_yaw: -80 } });
	const { d } = make(e);
	find(d, 'Side').set(0.30000000001);
	find(d, 'Forward').set(0.7);
	find(d, 'Look X').set(150.04);
	find(d, 'Look Y').set(20);
	assert.deepEqual(e.typed, ['joy_side 0.3', 'joy_forward -0.7', 'joy_pitch 150', 'joy_yaw -20']);
	// the slider shows the size, whatever the sign
	assert.deepEqual(['Forward', 'Look Y'].map((l) => find(d, l).get()), [0.5, 80]);
});

test('Invert is a negative sensitivity: it shows the sign the engine has, and a click turns it', () => {
	const e = engine({ cvars: { joy_side: 1, joy_forward: -0.5, joy_pitch: 100, joy_yaw: -80 } });
	const { d } = make(e);
	assert.deepEqual(['Invert side', 'Invert forward', 'Invert Look X', 'Invert Look Y'].map((l) => find(d, l).value), ['Off', 'On', 'Off', 'On']);
	for (const l of ['Invert side', 'Invert forward', 'Invert Look X', 'Invert Look Y']) find(d, l).act();
	assert.deepEqual(e.typed, ['joy_side -1', 'joy_forward 0.5', 'joy_pitch -100', 'joy_yaw 80']);
});

test('a click on a switch draws the panel again, so that it shows what the engine has now', () => {
	const e = engine();
	const { d, ui: u } = make(e);
	find(d, 'Builtin on-screen keyboard').act();
	find(d, 'Invert side').act();
	assert.equal(u.rendered, 2);
});
