import test from 'node:test';
import assert from 'node:assert/strict';
import { addQuickSaveKeys } from '../web/keys.js';

const bytes = (text) => new TextEncoder().encode(text);
const text = (data) => new TextDecoder().decode(data);

// the in-game Save/load screen names a key only if its binding reads exactly like this
const F6 = 'bind "F6" "save quick"';
const F7 = 'bind "F7" "load quick"';

const game = (config) => new Map([['valve/config.cfg', bytes(config)]]);

test('a config that clears the quick save keys gets them back, after what was there', () => {
	const config = '// written by the game\r\nunbindall\r\nbind "F5" "snapshot"'; // no newline at the end
	const files = game(config);
	addQuickSaveKeys(files);
	assert.equal(text(files.get('valve/config.cfg')), `${config}\n${F6}\n${F7}\n`);
});

test('a key the config binds itself is left as it is', () => {
	const config = 'unbindall\r\nbind\tf6\t"screenshot"\r\n';
	const files = game(config);
	addQuickSaveKeys(files);
	assert.equal(text(files.get('valve/config.cfg')), `${config}\n${F7}\n`);
});

test('a binding in a comment does not count', () => {
	const files = game('unbindall\r\n// bind F6 "nothing"\r\n// bind F7 "nothing"\r\n');
	addQuickSaveKeys(files);
	assert.ok(text(files.get('valve/config.cfg')).endsWith(`${F6}\n${F7}\n`));
});

test('data without a config.cfg is left alone', () => {
	const files = new Map([['valve/default.cfg', bytes('unbindall\n')]]);
	addQuickSaveKeys(files);
	assert.deepEqual([...files.keys()], ['valve/default.cfg']);
});
