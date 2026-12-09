import test from 'node:test';
import assert from 'node:assert/strict';
import { bindPageTitle, pageTitle } from '../web/page-title.js';
import { GAMES } from '../web/games.js';

test('a mod that is part of Half-Life has its name behind Half-Life: in the title of the page, as the retail game and the demos have it', () => {
	assert.equal(pageTitle('Hazard Course', 'Half-Life'), 'Half-Life: Hazard Course');
	assert.equal(pageTitle('Day One', 'Half-Life'), 'Half-Life: Day One');
});

test('a title that has the name already is left as it is, in any case, when the name ends a word', () => {
	assert.equal(pageTitle('Half-Life', 'Half-Life'), 'Half-Life');
	assert.equal(pageTitle('Half-Life: Uplink', 'Half-Life'), 'Half-Life: Uplink');
	assert.equal(pageTitle('half-life: day one', 'Half-Life'), 'half-life: day one');
	assert.equal(pageTitle('Half-Life Deathmatch', 'Half-Life'), 'Half-Life Deathmatch');
	assert.equal(pageTitle('Half-Lifeline', 'Half-Life'), 'Half-Life: Half-Lifeline');
	assert.equal(pageTitle('  Hazard Course  ', 'Half-Life'), 'Half-Life: Hazard Course');
});

test('a mod that is not part of a series keeps the title it gives (Counter-Strike), and no title is no title', () => {
	assert.equal(pageTitle('Counter-Strike', undefined), 'Counter-Strike');
	assert.equal(pageTitle('Counter-Strike', ''), 'Counter-Strike');
	assert.equal(pageTitle('', 'Half-Life'), '');
	assert.equal(pageTitle(undefined, 'Half-Life'), '');
	assert.equal(pageTitle(null, undefined), '');
});

// a page whose title the engine can set, and an observer that says when
function fake(title) {
	const doc = { sets: [], _title: title, get title() { return this._title; }, set title(value) { this.sets.push(value); this._title = value; }, querySelector: (selector) => (selector === 'title' ? { node: 'title' } : null) };
	const watchers = [];
	class Observer { constructor(callback) { this.callback = callback; this.stopped = false; watchers.push(this); } observe(target, options) { this.target = target; this.options = options; } disconnect() { this.stopped = true; } }
	return { doc, Observer, watchers };
}

test('the title is put right when the page starts watching and whenever the engine sets another, and it is not set again once it is right', () => {
	const { doc, Observer, watchers } = fake('Half-Life');
	bindPageTitle(doc, 'Half-Life', Observer);
	assert.deepEqual(doc.sets, []);                                                       // (the page's own title is right)
	assert.equal(watchers.length, 1);
	assert.deepEqual(watchers[0].target, { node: 'title' });
	assert.equal(watchers[0].options.childList && watchers[0].options.characterData, true);
	doc._title = 'Hazard Course';                                                          // the engine says its window's title
	watchers[0].callback();
	assert.deepEqual(doc.sets, ['Half-Life: Hazard Course']);
	watchers[0].callback();                                                                // (the change it made is seen too: right already)
	assert.deepEqual(doc.sets, ['Half-Life: Hazard Course']);
});

test('a page that is not part of a series is not touched, and stop() lets go of the observer', () => {
	const { doc, Observer, watchers } = fake('Counter-Strike');
	const watch = bindPageTitle(doc, undefined, Observer);
	watchers[0].callback();
	assert.deepEqual(doc.sets, []);
	watch.stop();
	assert.equal(watchers[0].stopped, true);
	assert.doesNotThrow(() => bindPageTitle({ title: 'x', querySelector: () => null }, 'Half-Life', undefined).stop());
});

test('every entry of the page is part of Half-Life, and says so', () => {
	for (const game of GAMES) assert.equal(game.series, 'Half-Life', game.id);
});
