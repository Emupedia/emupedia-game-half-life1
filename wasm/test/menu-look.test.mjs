import test from 'node:test';
import assert from 'node:assert/strict';
import { MENU_LOOK_MODEL, bindMenuLook, lookOf } from '../web/menu-look.js';

// the prefs of the shell, in memory, and a select that can be changed
function make(saved) {
	const stored = new Map(saved === undefined ? [] : [['menulook', saved]]);
	const prefs = { get: (name, dflt) => (stored.has(name) ? stored.get(name) : dflt), set: (name, value) => stored.set(name, value) };
	const select = Object.assign(new EventTarget(), { value: '' });
	const sent = [];
	const look = bindMenuLook({ prefs, select, command: (text) => sent.push(text) });
	const choose = (value) => { select.value = value; select.dispatchEvent(new Event('change')); };
	return { stored, select, sent, look, choose };
}

test('what is kept for Menu style means text, or pictures, and anything else is text', () => {
	assert.equal(lookOf('pictures'), 'pictures');
	for (const other of ['text', '', 'Pictures', 'bogus', null, undefined, 0]) assert.equal(lookOf(other), 'text', String(other));
});

test('with nothing kept the menu writes its own text, and the engine is told so when it is up', () => {
	const { select, sent, look } = make();
	assert.equal(select.value, 'text');
	assert.deepEqual(sent, []);                                                         // (the engine is not up yet: nothing is typed into it)
	look.apply();
	assert.deepEqual(sent, ['ui_render_text 1']);
});

test('the choice of the pictures is what the select shows from the start, and the engine is told when it is up', () => {
	const { select, sent, look } = make('pictures');
	assert.equal(select.value, 'pictures');
	look.apply();
	assert.deepEqual(sent, ['ui_render_text 0']);
});

test('a kept value that is neither is text', () => {
	const { select, sent, look } = make('bogus');
	assert.equal(select.value, 'text');
	look.apply();
	assert.deepEqual(sent, ['ui_render_text 1']);
});

test('a change is kept and told to the engine at once, both ways', () => {
	const { stored, sent, choose } = make();
	choose('pictures');
	assert.equal(stored.get('menulook'), 'pictures');
	choose('text');
	assert.equal(stored.get('menulook'), 'text');
	assert.deepEqual(sent, ['ui_render_text 0', 'ui_render_text 1']);
});

test('a value the select cannot have is kept as text', () => {
	const { stored, sent, choose } = make('pictures');
	choose('nonsense');
	assert.equal(stored.get('menulook'), 'text');
	assert.deepEqual(sent, ['ui_render_text 1']);
});

test('the page without the control (a settings model that has none) has nothing to bind, and apply() still tells the engine what is kept', () => {
	const prefs = { get: (name, dflt) => (name === 'menulook' ? 'pictures' : dflt), set() {} };
	const sent = [];
	const look = bindMenuLook({ prefs, select: null, command: (text) => sent.push(text) });
	look.apply();
	assert.deepEqual(sent, ['ui_render_text 0']);
});

test('the control of the settings model is one select with the two choices, in the order of the list', () => {
	assert.equal(MENU_LOOK_MODEL.split('id="menulook"').length - 1, 1);
	const options = [...MENU_LOOK_MODEL.matchAll(/<option value="([^"]*)"[^>]*>([^<]*)</g)].map((m) => [m[1], m[2]]);
	// the names are Fonts and Bitmaps, the values kept stay text and pictures (what was kept under the old names, Text and Pictures, still means the same)
	assert.deepEqual(options, [['text', 'Fonts'], ['pictures', 'Bitmaps']]);
	// the row is called Menu style, in the Menu appearance list of the Game section (Renderer is Video's own row, which says what draws the game)
	assert.match(MENU_LOOK_MODEL, /<span>Menu style<\/span>/);
	assert.match(MENU_LOOK_MODEL, /aria-label="Menu style"/);
	assert.doesNotMatch(MENU_LOOK_MODEL, /Menu lettering|Renderer/);
	for (const option of MENU_LOOK_MODEL.matchAll(/<option [^>]*data-help="([^"]*)"/g)) assert.ok(option[1].length > 20);
});

test('with the software renderer the menu is drawn with its bitmaps until the player says otherwise', () => {
	const run = (kept) => {
		const select = Object.assign(new EventTarget(), { value: '' }), sent = [];
		bindMenuLook({ prefs: { get: (name, dflt) => kept[name] ?? dflt, set() {} }, select, command: (text) => sent.push(text) }).apply();
		return [select.value, sent];
	};
	assert.deepEqual(run({ renderer: 'soft' }), ['pictures', ['ui_render_text 0']]);
	assert.deepEqual(run({ renderer: 'soft', menulook: 'text' }), ['text', ['ui_render_text 1']]);
	assert.deepEqual(run({ renderer: 'webgl2' }), ['text', ['ui_render_text 1']]);
});

test('where nothing was chosen, another renderer in a running game brings its own style; what was chosen stays', () => {
	for (const [kept, expected] of [[{}, 'pictures'], [{ menulook: 'text' }, 'text']]) {
		const stored = new Map(Object.entries(kept)), select = Object.assign(new EventTarget(), { value: '' }), sent = [], refreshed = [];
		select.addEventListener('refresh', () => refreshed.push(select.value));
		const look = bindMenuLook({ prefs: { get: (n, d) => stored.get(n) ?? d, set: (n, v) => stored.set(n, v) }, select, command: (text) => sent.push(text) });
		stored.set('renderer', 'soft');
		look.refresh();
		look.apply();
		assert.deepEqual([select.value, sent, refreshed], [expected, [`ui_render_text ${expected === 'pictures' ? 0 : 1}`], [expected]]);
	}
});
