import test from 'node:test';
import assert from 'node:assert/strict';
import { MENU_ART_MODEL, bindMenuArt, onOf } from '../web/menu-art.js';

// a button of the settings model: it has aria-pressed, and a click can be raised on it
function fakeButton() {
	const attributes = new Map();
	return Object.assign(new EventTarget(), {
		setAttribute: (name, value) => attributes.set(name, String(value)),
		getAttribute: (name) => attributes.get(name) ?? null,
		click() { this.dispatchEvent(new Event('click')); }
	});
}

// the prefs of the shell, in memory, and two buttons that can be clicked
function make(saved = {}) {
	const stored = new Map(Object.entries(saved));
	const prefs = { get: (name, dflt) => (stored.has(name) ? stored.get(name) : dflt), set: (name, value) => stored.set(name, value) };
	const background = fakeButton(), title = fakeButton();
	const sent = [];
	const art = bindMenuArt({ prefs, background, title, command: (text) => sent.push(text) });
	const pressed = (button) => button.getAttribute('aria-pressed');
	return { stored, background, title, sent, art, pressed };
}

test('what is kept means off, and anything else is on', () => {
	assert.equal(onOf('off'), 'off');
	for (const other of ['on', '', 'Off', 'OFF', 'bogus', null, undefined, 0]) assert.equal(onOf(other), 'on', String(other));
});

test('with nothing kept both are on, and the engine is told so when it is up (the HD background is the one the game has: the menu is not asked to prefer the old one)', () => {
	const { background, title, sent, art, pressed } = make();
	assert.deepEqual([pressed(background), pressed(title)], ['true', 'true']);
	assert.deepEqual(sent, []);                                                         // (the engine is not up yet: nothing is typed into it)
	art.apply();
	assert.deepEqual(sent, ['ui_prefer_won_background 0', 'ui_animated_title 1']);
});

test('what is kept is what the buttons show from the start, and what the engine is told when it is up', () => {
	const { background, title, sent, art, pressed } = make({ hdbackground: 'off', animatedtitle: 'off' });
	assert.deepEqual([pressed(background), pressed(title)], ['false', 'false']);
	art.apply();
	assert.deepEqual(sent, ['ui_prefer_won_background 1', 'ui_animated_title 0']);
});

test('each of the two is kept apart from the other', () => {
	const one = make({ hdbackground: 'off' });
	assert.deepEqual([one.pressed(one.background), one.pressed(one.title)], ['false', 'true']);
	one.art.apply();
	assert.deepEqual(one.sent, ['ui_prefer_won_background 1', 'ui_animated_title 1']);
	const two = make({ animatedtitle: 'off' });
	assert.deepEqual([two.pressed(two.background), two.pressed(two.title)], ['true', 'false']);
	two.art.apply();
	assert.deepEqual(two.sent, ['ui_prefer_won_background 0', 'ui_animated_title 0']);
});

test('a kept value that is neither is on', () => {
	const { background, title, sent, art, pressed } = make({ hdbackground: 'bogus', animatedtitle: 7 });
	assert.deepEqual([pressed(background), pressed(title)], ['true', 'true']);
	art.apply();
	assert.deepEqual(sent, ['ui_prefer_won_background 0', 'ui_animated_title 1']);
});

test('a click switches the button, is kept under its own name and is told to the engine at once, both ways', () => {
	const { stored, background, title, sent, pressed } = make();
	background.click();
	assert.equal(pressed(background), 'false');
	assert.equal(stored.get('hdbackground'), 'off');
	assert.equal(stored.has('animatedtitle'), false);
	title.click();
	assert.equal(pressed(title), 'false');
	assert.equal(stored.get('animatedtitle'), 'off');
	background.click();
	title.click();
	assert.deepEqual([pressed(background), pressed(title)], ['true', 'true']);
	assert.equal(stored.get('hdbackground'), 'on');
	assert.equal(stored.get('animatedtitle'), 'on');
	assert.deepEqual(sent, ['ui_prefer_won_background 1', 'ui_animated_title 0', 'ui_prefer_won_background 0', 'ui_animated_title 1']);
});

test('the page without the controls has nothing to bind, and apply() still tells the engine what is kept', () => {
	const prefs = { get: (name, dflt) => (name === 'hdbackground' ? 'off' : dflt), set() {} };
	const sent = [];
	bindMenuArt({ prefs, background: null, title: null, command: (text) => sent.push(text) }).apply();
	assert.deepEqual(sent, ['ui_prefer_won_background 1', 'ui_animated_title 1']);
});

test('the controls of the settings model are two switches, on from the start, the HD background first, and each says what it does', () => {
	const buttons = [...MENU_ART_MODEL.matchAll(/<button type="button" id="([a-z]+)" class="btn" aria-pressed="(true|false)" title="([^"]*)">([^<]*)<\/button>/g)].map((m) => ({ id: m[1], pressed: m[2], title: m[3], label: m[4] }));
	assert.deepEqual(buttons.map((b) => [b.id, b.label, b.pressed]), [['hdbackground', 'HD backgrounds', 'true'], ['animatedtitle', 'Animated game title', 'true']]);
	for (const b of buttons) assert.ok(b.title.length > 60, b.id);
	assert.doesNotMatch(MENU_ART_MODEL, /<select/);
});

test('with the software renderer the HD background is off until the player says otherwise, and the animated title stays on', () => {
	const soft = make({ renderer: 'soft' });
	assert.deepEqual([soft.pressed(soft.background), soft.pressed(soft.title)], ['false', 'true']);
	soft.art.apply();
	assert.deepEqual(soft.sent, ['ui_prefer_won_background 1', 'ui_animated_title 1']);
	soft.background.click();
	assert.equal(soft.stored.get('hdbackground'), 'on');
	const said = make({ renderer: 'soft', hdbackground: 'on' });
	assert.equal(said.pressed(said.background), 'true');
});

test('where nothing was chosen, another renderer in a running game brings its own background; a chosen one stays', () => {
	for (const [saved, expected] of [[{}, 'false'], [{ hdbackground: 'on' }, 'true']]) {
		const { stored, background, sent, art, pressed } = make(saved);
		stored.set('renderer', 'soft');
		art.refresh();
		art.apply();
		assert.equal(pressed(background), expected);
		assert.ok(sent.includes(`ui_prefer_won_background ${expected === 'true' ? 0 : 1}`), sent.join());
	}
});
