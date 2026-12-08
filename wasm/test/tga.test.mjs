import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeTga } from '../web/tga.js';
import { buildTga as tga } from './tga-fixture.mjs';

const RED = [255, 0, 0], GREEN = [0, 255, 0], BLUE = [0, 0, 255], WHITE = [255, 255, 255];
const rgba = (decoded) => [...decoded.rgba];

test('a 24-bit picture stored from the bottom up (what Valve\'s tiles are) is read right way up, with full alpha', () => {
	const decoded = decodeTga(tga({ width: 2, height: 2, pixels: [RED, GREEN, BLUE, WHITE] }));
	assert.deepEqual([decoded.width, decoded.height], [2, 2]);
	assert.deepEqual(rgba(decoded), [255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255]);
});

test('a picture stored from the top down is left as it is', () => {
	const decoded = decodeTga(tga({ width: 2, height: 2, topFirst: true, pixels: [RED, GREEN, BLUE, WHITE] }));
	assert.deepEqual(rgba(decoded).slice(0, 8), [255, 0, 0, 255, 0, 255, 0, 255]);
	assert.deepEqual(rgba(decoded).slice(8), [0, 0, 255, 255, 255, 255, 255, 255]);
});

test('a 32-bit picture keeps its alpha', () => {
	const decoded = decodeTga(tga({ width: 2, height: 1, bpp: 32, pixels: [[10, 20, 30, 40], [50, 60, 70, 80]] }));
	assert.deepEqual(rgba(decoded), [10, 20, 30, 40, 50, 60, 70, 80]);
});

test('the id field after the header is skipped', () => {
	const decoded = decodeTga(tga({ width: 1, height: 1, idLength: 5, pixels: [[1, 2, 3]] }));
	assert.deepEqual(rgba(decoded), [1, 2, 3, 255]);
});

test('a picture of another kind, or a file that is cut short, is refused with a reason', () => {
	assert.throws(() => decodeTga(tga({ width: 1, height: 1, pixels: [RED], type: 10 })), /type 10/);
	assert.throws(() => decodeTga(tga({ width: 1, height: 1, bpp: 16, pixels: [RED] })), /16 bits/);
	const whole = tga({ width: 2, height: 2, pixels: [RED, GREEN, BLUE, WHITE] });
	assert.throws(() => decodeTga(whole.slice(0, whole.length - 1)), /cut short/);
	assert.throws(() => decodeTga(whole.slice(0, 10)), /cut short/);
});
