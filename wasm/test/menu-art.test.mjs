import test from 'node:test';
import assert from 'node:assert/strict';
import { MENU_ART_MODEL, bindMenuArt, onOf } from '../web/menu-art.js';

// the prefs of the shell, in memory, and two selects that can be changed
function make(saved = {}) {
	const stored = new Map(Object.entries(saved));
	const prefs = { get: (name, dflt) => (stored.has(name) ? stored.get(name) : dflt), set: (name, value) => stored.set(name, value) };
	const background = Object.assign(new EventTarget(), { value: '' }), title = Object.assign(new EventTarget(), { value: '' });
	const sent = [];
	const art = bindMenuArt({ prefs, background, title, command: (text) => sent.push(text) });
	const choose = (select, value) => { select.value = value; select.dispatchEvent(new Event('change')); };
	return { stored, background, title, sent, art, choose };
}

test('what is kept means off, and anything else is on', () => {
	assert.equal(onOf('off'), 'off');
	for (const other of ['on', '', 'Off', 'OFF', 'bogus', null, undefined, 0]) assert.equal(onOf(other), 'on', String(other));
});

test('with nothing kept both are on, and the engine is told so when it is up (the HD background is the one the game has: the menu is not asked to prefer the old one)', () => {
	const { background, title, sent, art } = make();
	assert.deepEqual([background.value, title.value], ['on', 'on']);
	assert.deepEqual(sent, []);                                                         // (the engine is not up yet: nothing is typed into it)
	art.apply();
	assert.deepEqual(sent, ['ui_prefer_won_background 0', 'ui_animated_title 1']);
});

test('what is kept is what the selects show from the start, and what the engine is told when it is up', () => {
	const { background, title, sent, art } = make({ hdbackground: 'off', animatedtitle: 'off' });
	assert.deepEqual([background.value, title.value], ['off', 'off']);
	art.apply();
	assert.deepEqual(sent, ['ui_prefer_won_background 1', 'ui_animated_title 0']);
});

test('each of the two is kept apart from the other', () => {
	const one = make({ hdbackground: 'off' });
	assert.deepEqual([one.background.value, one.title.value], ['off', 'on']);
	one.art.apply();
	assert.deepEqual(one.sent, ['ui_prefer_won_background 1', 'ui_animated_title 1']);
	const two = make({ animatedtitle: 'off' });
	assert.deepEqual([two.background.value, two.title.value], ['on', 'off']);
	two.art.apply();
	assert.deepEqual(two.sent, ['ui_prefer_won_background 0', 'ui_animated_title 0']);
});

test('a kept value that is neither is on', () => {
	const { background, title, sent, art } = make({ hdbackground: 'bogus', animatedtitle: 7 });
	assert.deepEqual([background.value, title.value], ['on', 'on']);
	art.apply();
	assert.deepEqual(sent, ['ui_prefer_won_background 0', 'ui_animated_title 1']);
});

test('a change is kept under its own name and told to the engine at once, both ways', () => {
	const { stored, background, title, sent, choose } = make();
	choose(background, 'off');
	assert.equal(stored.get('hdbackground'), 'off');
	assert.equal(stored.has('animatedtitle'), false);
	choose(title, 'off');
	assert.equal(stored.get('animatedtitle'), 'off');
	choose(background, 'on');
	choose(title, 'on');
	assert.equal(stored.get('hdbackground'), 'on');
	assert.equal(stored.get('animatedtitle'), 'on');
	assert.deepEqual(sent, ['ui_prefer_won_background 1', 'ui_animated_title 0', 'ui_prefer_won_background 0', 'ui_animated_title 1']);
});

test('a value a select cannot have is kept as on', () => {
	const { stored, background, sent, choose } = make({ hdbackground: 'off' });
	choose(background, 'nonsense');
	assert.equal(stored.get('hdbackground'), 'on');
	assert.deepEqual(sent, ['ui_prefer_won_background 0']);
});

test('the page without the controls has nothing to bind, and apply() still tells the engine what is kept', () => {
	const prefs = { get: (name, dflt) => (name === 'hdbackground' ? 'off' : dflt), set() {} };
	const sent = [];
	bindMenuArt({ prefs, background: null, title: null, command: (text) => sent.push(text) }).apply();
	assert.deepEqual(sent, ['ui_prefer_won_background 1', 'ui_animated_title 1']);
});

test('the controls of the settings model are two selects, On and Off, the HD background first', () => {
	for (const id of ['hdbackground', 'animatedtitle']) assert.equal(MENU_ART_MODEL.split(`id="${id}"`).length - 1, 1, id);
	assert.ok(MENU_ART_MODEL.indexOf('id="hdbackground"') < MENU_ART_MODEL.indexOf('id="animatedtitle"'));
	assert.deepEqual([...MENU_ART_MODEL.matchAll(/<span>([^<]*)<\/span>/g)].map((m) => m[1]), ['HD background', 'Animated title']);
	const options = [...MENU_ART_MODEL.matchAll(/<option value="([^"]*)"[^>]*>([^<]*)</g)].map((m) => [m[1], m[2]]);
	assert.deepEqual(options, [['on', 'On'], ['off', 'Off'], ['on', 'On'], ['off', 'Off']]);
	for (const option of MENU_ART_MODEL.matchAll(/<option [^>]*data-help="([^"]*)"/g)) assert.ok(option[1].length > 20);
});
