import test from 'node:test';
import assert from 'node:assert/strict';
import { TOUCH_MODEL, bindTouch, modeOf, touchEnableFor } from '../web/touch.js';

// the prefs of the shell, in memory, a select that can be changed, and the answer of the page's own question: is the main pointer a finger?
function make({ saved, coarse = false } = {}) {
	const stored = new Map(saved === undefined ? [] : [['touch', saved]]);
	const prefs = { get: (name, dflt) => (stored.has(name) ? stored.get(name) : dflt), set: (name, value) => stored.set(name, value) };
	const select = Object.assign(new EventTarget(), { value: '' });
	const sent = [];
	const state = { coarse };
	const touch = bindTouch({ prefs, select, command: (text) => sent.push(text), coarse: () => state.coarse });
	const choose = (value) => { select.value = value; select.dispatchEvent(new Event('change')); };
	return { stored, select, sent, touch, choose, state };
}

test('what is kept for the touch controls means automatic, on or off, and anything else is automatic', () => {
	for (const mode of ['auto', 'on', 'off']) assert.equal(modeOf(mode), mode);
	for (const other of ['', 'Off', 'ON', 'bogus', null, undefined, 1, true]) assert.equal(modeOf(other), 'auto', String(other));
});

// the engine's touch_enable says whether its touch layer is used (the buttons over the picture, a finger on the picture as the look and the move)
test('the touch layer of the engine is used with a finger as the main pointer when the choice is automatic, always when it is on, never when it is off', () => {
	assert.equal(touchEnableFor('auto', true), 1);
	assert.equal(touchEnableFor('auto', false), 0);
	assert.equal(touchEnableFor('on', false), 1);
	assert.equal(touchEnableFor('on', true), 1);
	assert.equal(touchEnableFor('off', true), 0);
	assert.equal(touchEnableFor('off', false), 0);
});

test('with nothing kept the choice is automatic, and the engine is told what that is for this device when it is up', () => {
	const phone = make({ coarse: true });
	assert.equal(phone.select.value, 'auto');
	assert.deepEqual(phone.sent, []);                                                   // (the engine is not up yet: nothing is typed into it)
	phone.touch.apply();
	assert.deepEqual(phone.sent, ['touch_enable 1']);
	const desktop = make({ coarse: false });
	desktop.touch.apply();
	assert.deepEqual(desktop.sent, ['touch_enable 0']);
});

test('a kept choice is what the select shows from the start, and what the engine is told', () => {
	const on = make({ saved: 'on', coarse: false });
	assert.equal(on.select.value, 'on');
	on.touch.apply();
	assert.deepEqual(on.sent, ['touch_enable 1']);
	const off = make({ saved: 'off', coarse: true });
	assert.equal(off.select.value, 'off');
	off.touch.apply();
	assert.deepEqual(off.sent, ['touch_enable 0']);
});

test('a kept value that is none of the three is automatic', () => {
	const { select, sent, touch } = make({ saved: 'bogus', coarse: true });
	assert.equal(select.value, 'auto');
	touch.apply();
	assert.deepEqual(sent, ['touch_enable 1']);
});

test('a change is kept and told to the engine at once, in every direction', () => {
	const { stored, sent, choose } = make({ coarse: false });
	choose('on');
	choose('off');
	choose('auto');
	assert.equal(stored.get('touch'), 'auto');
	assert.deepEqual(sent, ['touch_enable 1', 'touch_enable 0', 'touch_enable 0']);
});

test('a value the select cannot have is kept as automatic', () => {
	const { stored, sent, choose } = make({ saved: 'on', coarse: true });
	choose('nonsense');
	assert.equal(stored.get('touch'), 'auto');
	assert.deepEqual(sent, ['touch_enable 1']);
});

test('automatic asks the device again each time it is told, so that a tablet that changes its main pointer is followed', () => {
	const { sent, touch, state } = make({ coarse: false });
	touch.apply();
	state.coarse = true;
	touch.apply();
	assert.deepEqual(sent, ['touch_enable 0', 'touch_enable 1']);
});

test('a page without the control has nothing to bind, and apply() still tells the engine what is kept', () => {
	const prefs = { get: (name, dflt) => (name === 'touch' ? 'on' : dflt), set() {} };
	const sent = [];
	bindTouch({ prefs, select: null, command: (text) => sent.push(text), coarse: () => false }).apply();
	assert.deepEqual(sent, ['touch_enable 1']);
});

test('the control of the settings model is a select named for the bar: Show controls, with automatic, on and off, each with its help', () => {
	assert.match(TOUCH_MODEL, /<select id="touchmode" aria-label="Show controls">/);
	const options = [...TOUCH_MODEL.matchAll(/<option value="(\w+)" data-help="([^"]+)">([^<]+)<\/option>/g)].map(([, value, help, label]) => [value, label, help.length > 20]);
	assert.deepEqual(options, [['auto', 'Automatic', true], ['on', 'On', true], ['off', 'Off', true]]);
	assert.match(TOUCH_MODEL, /<span>Show controls<\/span>/);
});
