import test from 'node:test';
import assert from 'node:assert/strict';
import { createLeaveGuard, lockKeysInFullscreen } from '../web/keyboard.js';

// What the browser has: a document that says which element is fullscreen and fires fullscreenchange, and navigator.keyboard.
function fakeDocument(fullscreenElement = null) {
	return Object.assign(new EventTarget(), { fullscreenElement });
}

function fakeKeyboard({ lock = () => Promise.resolve() } = {}) {
	const calls = [];
	return { calls, lock: (keys) => { calls.push(['lock', keys]); return lock(keys); }, unlock: () => { calls.push(['unlock']); } };
}

const enter = (document) => { document.fullscreenElement = {}; document.dispatchEvent(new Event('fullscreenchange')); };
const leave = (document) => { document.fullscreenElement = null; document.dispatchEvent(new Event('fullscreenchange')); };

test('entering fullscreen locks W, T and N, the keys that Ctrl turns into closing or opening a tab or window', () => {
	const document = fakeDocument(), keyboard = fakeKeyboard();
	lockKeysInFullscreen({ document, keyboard });
	assert.deepEqual(keyboard.calls, []);
	enter(document);
	assert.deepEqual(keyboard.calls, [['lock', ['KeyW', 'KeyT', 'KeyN']]]);
});

test('leaving fullscreen gives the keys back', () => {
	const document = fakeDocument(), keyboard = fakeKeyboard();
	lockKeysInFullscreen({ document, keyboard });
	enter(document);
	leave(document);
	assert.deepEqual(keyboard.calls.map((call) => call[0]), ['lock', 'unlock']);
});

test('a page that is already fullscreen locks at once', () => {
	const keyboard = fakeKeyboard();
	lockKeysInFullscreen({ document: fakeDocument({}), keyboard });
	assert.deepEqual(keyboard.calls, [['lock', ['KeyW', 'KeyT', 'KeyN']]]);
});

test('other keys can be asked for', () => {
	const document = fakeDocument(), keyboard = fakeKeyboard();
	lockKeysInFullscreen({ document, keyboard, keys: ['KeyQ'] });
	enter(document);
	assert.deepEqual(keyboard.calls, [['lock', ['KeyQ']]]);
});

test('a refused lock is a warning, not an error, and the game goes on', async () => {
	const document = fakeDocument(), warnings = [];
	const keyboard = fakeKeyboard({ lock: () => Promise.reject(Object.assign(new Error('not allowed'), { name: 'NotAllowedError' })) });
	lockKeysInFullscreen({ document, keyboard, warn: (message) => warnings.push(message) });
	enter(document);
	await new Promise((resolve) => setTimeout(resolve, 0));
	assert.equal(warnings.length, 1);
	assert.match(warnings[0], /not allowed/);
});

test('a browser without the keyboard API is no reason to fail', () => {
	const document = fakeDocument();
	assert.doesNotThrow(() => lockKeysInFullscreen({ document, keyboard: undefined }));
	assert.doesNotThrow(() => enter(document));
});

test('a leave guard makes the browser ask before the page is closed, and not once it is off', () => {
	const target = new EventTarget(), guard = createLeaveGuard(target);
	const closing = () => new Event('beforeunload', { cancelable: true });

	assert.equal(target.dispatchEvent(closing()), true); // not guarding yet
	guard.on();
	const asked = closing();
	assert.equal(target.dispatchEvent(asked), false);
	assert.equal(asked.defaultPrevented, true);
	guard.off();
	assert.equal(target.dispatchEvent(closing()), true);
});

test('turning the guard on twice does not need turning it off twice', () => {
	const target = new EventTarget(), guard = createLeaveGuard(target);
	guard.on();
	guard.on();
	guard.off();
	assert.equal(target.dispatchEvent(new Event('beforeunload', { cancelable: true })), true);
});
