import test from 'node:test';
import assert from 'node:assert/strict';
import { groupsOf, hotkeysOf, menuItem, pressedEntry, writeNotes, bindPictures } from '../web/landing-menu.js';

// a document that can make elements and say what it made: { tag, class, attrs, data, text (its own), children }
function fakeDocument() {
	const make = (tag) => {
		const el = {
			tag, className: '', attrs: {}, dataset: {}, children: [], textContent: '', disabled: false, type: '',
			append(...nodes) { this.children.push(...nodes.map((n) => (typeof n === 'string' ? { tag: '#text', textContent: n, children: [] } : n))); },
			setAttribute(name, value) { this.attrs[name] = String(value); },
		};
		return el;
	};
	return { createElement: make };
}
// the text of an element and of what is in it, in order
const textOf = (el) => (el.tag === '#text' ? el.textContent : el.textContent + el.children.map(textOf).join(''));
const find = (el, className) => (el.className.split(' ').includes(className) ? el : el.children.map((c) => find(c, className)).find(Boolean));

test('each name has the first of its letters that no name before it has as its hotkey, as the underlined letter of the game\'s own menu is the first of the name that is the key', () => {
	const keys = hotkeysOf(['Hazard Course', 'Uplink', 'Day One', 'Retail', 'Deathmatch']);
	assert.deepEqual(keys, [{ key: 'h', at: 0 }, { key: 'u', at: 0 }, { key: 'd', at: 0 }, { key: 'r', at: 0 }, { key: 'e', at: 1 }]);
});

test('a letter is looked for in any case, a space or a sign is no hotkey, and the place is where the letter first is in the name', () => {
	assert.deepEqual(hotkeysOf(['Half-Life', '(Hazard) Course']), [{ key: 'h', at: 0 }, { key: 'a', at: 2 }]);
	assert.deepEqual(hotkeysOf(['  Save/load game']), [{ key: 's', at: 2 }]);
});

test('a name whose letters are all taken has no hotkey, and a name with no letter has none', () => {
	assert.deepEqual(hotkeysOf(['Ab', 'Ba', 'AB']), [{ key: 'a', at: 0 }, { key: 'b', at: 0 }, null]);
	assert.deepEqual(hotkeysOf(['42', '']), [null, null]);
	assert.deepEqual(hotkeysOf([]), []);
});

test('an entry is a list item with a button that says its name twice, the soft one that glows and the one that carries the underline of the hotkey, and a note beside it', () => {
	const doc = fakeDocument();
	const li = menuItem(doc, { id: 'hc', name: 'Hazard Course', note: 'Tutorial, 27.6 MB' }, { key: 'h', at: 0 });
	assert.equal(li.tag, 'li');
	const button = li.children[0];
	assert.equal(button.tag, 'button');
	assert.equal(button.type, 'button');
	assert.equal(button.dataset.id, 'hc');
	assert.equal(button.dataset.text, 'Hazard Course');
	assert.equal(button.attrs['aria-keyshortcuts'], 'h');
	const soft = find(button, 'soft');
	assert.equal(soft.attrs['aria-hidden'], 'true');
	assert.equal(textOf(soft), 'Hazard Course');
	const name = find(button, 'name');
	assert.equal(textOf(name), 'Hazard Course');
	assert.equal(find(name, 'hot').textContent, 'H');
	assert.equal(find(li, 'note').textContent, 'Tutorial, 27.6 MB');
});

test('the underlined letter is the one at its place in the name, in the case it has there, with what is before it and after it round it', () => {
	const doc = fakeDocument();
	const li = menuItem(doc, { id: 'x', name: 'Deathmatch' }, { key: 'e', at: 1 });
	const name = find(li, 'name');
	assert.deepEqual(name.children.map((c) => [c.className, c.textContent]), [['', 'D'], ['hot', 'e'], ['', 'athmatch']]);
	assert.equal(textOf(name), 'Deathmatch');
});

test('an entry with no hotkey has no underline and no shortcut, and one that cannot be started is disabled and says why in its note', () => {
	const doc = fakeDocument();
	const li = menuItem(doc, { id: 'dm', name: 'Deathmatch', note: 'Multiplayer is coming later', disabled: 'Multiplayer is coming later' }, null);
	const button = li.children[0];
	assert.equal(button.attrs['aria-keyshortcuts'], undefined);
	assert.equal(find(li, 'hot'), undefined);
	assert.equal(button.disabled, true);
	assert.equal(find(li, 'note').textContent, 'Multiplayer is coming later');
	assert.equal(textOf(find(button, 'name')), 'Deathmatch');
});

test('a key that is a hotkey with nothing held down chooses its entry, and no other key, no modifier, no typing in a field and a game under way choose any', () => {
	const entries = [{ id: 'hc', key: 'h' }, { id: 'uplink', key: 'u' }, { id: 'none', key: null }];
	const press = (over = {}) => pressedEntry(entries, { key: 'u', ctrlKey: false, altKey: false, metaKey: false, target: { tagName: 'BODY' }, ...over });
	assert.equal(press(), 'uplink');
	assert.equal(press({ key: 'U' }), 'uplink');
	assert.equal(press({ key: 'x' }), null);
	assert.equal(press({ key: 'Enter' }), null);
	for (const held of ['ctrlKey', 'altKey', 'metaKey']) assert.equal(press({ [held]: true }), null, held);
	assert.equal(press({ target: { tagName: 'INPUT' } }), null);
	assert.equal(press({ target: { tagName: 'TEXTAREA' } }), null);
	assert.equal(press({ target: { tagName: 'BODY', isContentEditable: true } }), null);
	assert.equal(press({ repeat: true }), null);
});

const places = (doc) => ['a', 'b'].map((id) => find(menuItem(doc, { id, name: id, note: '' }, null), 'note'));
const say = (index, engine) => `entry ${index}, ${10 + engine} MB`;

test('the words beside the entries are written once, when the sizes in them are known, so that no size is said and then another', async () => {
	const notes = places(fakeDocument());
	let known;
	const written = writeNotes(notes, new Promise((resolve) => { known = resolve; }), say);
	assert.deepEqual(notes.map((note) => note.textContent), ['', '']);
	known([5, 7]);
	await written;
	assert.deepEqual(notes.map((note) => note.textContent), ['entry 0, 15 MB', 'entry 1, 17 MB']);
});

test('where the engine\'s sizes cannot be had, each entry is written without them', async () => {
	const notes = places(fakeDocument());
	await writeNotes(notes, Promise.reject(new Error('no version.json')), say);
	assert.deepEqual(notes.map((note) => note.textContent), ['entry 0, 10 MB', 'entry 1, 10 MB']);
});

// a stand-in for an element that listens: what is heard is called by name
function listener() {
	const heard = {}, attributes = {}, classes = new Set();
	return {
		attributes, classes, say: (name) => heard[name]?.(),
		addEventListener: (name, f) => { heard[name] = f; },
		setAttribute: (name, value) => { attributes[name] = value; }, getAttribute: (name) => attributes[name] ?? null,
		classList: { add: (name) => classes.add(name), remove: (name) => classes.delete(name) }
	};
}

test('the picture beside the menu is that of the entry under the cursor, or with the keyboard\'s focus, and none when there is no such entry', () => {
	const items = [listener(), listener()], picture = listener();
	bindPictures(items, picture, (index) => `images/entries/${index}.jpg`);
	const shows = () => (picture.classes.has('shown') ? picture.attributes.src : null);
	assert.equal(shows(), null);
	items[1].say('pointerenter');
	assert.equal(shows(), 'images/entries/1.jpg');
	items[1].say('pointerleave');
	assert.equal(shows(), null);
	items[0].say('focusin');
	assert.equal(shows(), 'images/entries/0.jpg');
	// the cursor goes to another entry while this one has the focus: the other's picture, and leaving the first does not take it away
	items[1].say('pointerenter');
	items[0].say('focusout');
	assert.equal(shows(), 'images/entries/1.jpg');
});

test('the entries are listed under a heading for each kind, full games and demos, and the first of a kind carries its words', () => {
	assert.deepEqual(groupsOf([{}, {}, { demo: true }, { demo: true }]), ['Full games', null, 'Demos', null]);
	assert.equal(menuItem(fakeDocument(), { id: 'hl1', name: 'Half-Life', group: 'Full games' }, null).dataset.group, 'Full games');
	assert.equal(menuItem(fakeDocument(), { id: 'hl1', name: 'Half-Life' }, null).dataset.group, undefined);
});
