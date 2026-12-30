import test from 'node:test';
import assert from 'node:assert/strict';
import { createTextureRecord } from '../web/texture-record.js';

const entry = (num, extra = {}) => ({ num, name: `t${num}`, flags: 0, width: 2, height: 1, type: 1, picFlags: 0, pixels: Uint8Array.of(1, 2), palette: null, ...extra });

test('what was made and then freed is not kept', () => {
	const record = createTextureRecord();
	record.made(entry(3));
	record.freed(3);
	record.freed(4); // (one that was never told of)
	assert.deepEqual([record.count(), record.has(3)], [0, false]);
});

test('a number made again holds the new texture, and the list is in the numbers\' order', () => {
	const record = createTextureRecord();
	record.made(entry(9));
	record.made(entry(2));
	record.made(entry(9, { name: 'again' }));
	assert.deepEqual([record.count(), record.at(0).num, record.at(1).name, record.has(9)], [2, 2, 'again', true]);
	assert.equal(record.at(2), undefined);
});

test('the pixels and the palette are copies: the engine\'s memory changes under them', () => {
	const record = createTextureRecord(), pixels = Uint8Array.of(1, 2), palette = Uint8Array.of(3);
	record.made(entry(1, { pixels, palette }));
	record.made(entry(5, { pixels: null }));
	pixels[0] = 9;
	palette[0] = 9;
	assert.deepEqual([[...record.at(0).pixels], [...record.at(0).palette], record.at(1).pixels, record.at(1).palette], [[1, 2], [3], null, null]);
});
