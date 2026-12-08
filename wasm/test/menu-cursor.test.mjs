import test from 'node:test';
import assert from 'node:assert/strict';
import { bindMenuCursor } from '../web/menu-cursor.js';

// a document that can hold the pointer: pointerLockElement, and the pointerlockchange event
function fakeDocument() {
	const doc = new EventTarget();
	doc.pointerLockElement = null;
	doc.lock = (element) => { doc.pointerLockElement = element; doc.dispatchEvent(new Event('pointerlockchange')); };
	return doc;
}

test('the menu is told to draw its cursor when the page holds the pointer, and to stop when the page lets go of it', () => {
	const doc = fakeDocument(), sent = [];
	bindMenuCursor({ document: doc, command: (text) => sent.push(text) });
	assert.deepEqual(sent, []);                               // (nothing is said until something changes, or the engine is up)
	doc.lock({ id: 'canvas' });
	doc.lock(null);
	doc.lock({ id: 'canvas' });
	assert.deepEqual(sent, ['ui_draw_cursor 1', 'ui_draw_cursor 0', 'ui_draw_cursor 1']);
});

test('apply() says how the pointer is now, for an engine that has just come up (a lock held before it did)', () => {
	const doc = fakeDocument(), sent = [];
	const cursor = bindMenuCursor({ document: doc, command: (text) => sent.push(text) });
	cursor.apply();
	doc.pointerLockElement = {};
	cursor.apply();
	assert.deepEqual(sent, ['ui_draw_cursor 0', 'ui_draw_cursor 1']);
});

test('once stopped it says nothing more, and a page with no document has nothing to follow', () => {
	const doc = fakeDocument(), sent = [];
	const cursor = bindMenuCursor({ document: doc, command: (text) => sent.push(text) });
	cursor.stop();
	doc.lock({});
	assert.deepEqual(sent, []);
	assert.doesNotThrow(() => bindMenuCursor({ document: null, command: () => {} }).apply());
});
