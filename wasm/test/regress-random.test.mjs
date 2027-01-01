// The regression run's own random numbers (wasm/regress/random.mjs): what the game is given in place of the engine's, so that two builds draw the same.

import test from 'node:test';
import assert from 'node:assert/strict';
import { installRandom, pinnedRandom, randomSlots } from '../regress/random.mjs';

const draws = (random, n = 5) => Array.from({ length: n }, () => random.long(0, 1000));

test('the same seed gives the same numbers, another seed others', () => {
	assert.deepEqual(draws(pinnedRandom(0)), draws(pinnedRandom(0)));
	assert.notDeepEqual(draws(pinnedRandom(1)), draws(pinnedRandom(0)));
});

test('what else is drawn in between does not change the numbers of a range', () => {
	const alone = pinnedRandom(0), among = pinnedRandom(0);
	const wanted = draws(alone);
	const got = Array.from({ length: 5 }, () => {
		among.long(0, 3);
		among.float(0, 1000);
		return among.long(0, 1000);
	});
	assert.deepEqual(got, wanted);
});

test('a number keeps to its range, whole or not, and a range that holds none gives its low end', () => {
	const random = pinnedRandom(7), seen = new Set();
	for (let i = 0; i < 400; i++) {
		const whole = random.long(3, 5), part = random.float(-2, 2);
		assert.ok(Number.isInteger(whole) && whole >= 3 && whole <= 5, String(whole));
		assert.ok(part >= -2 && part < 2, String(part));
		seen.add(whole);
	}
	assert.equal(seen.size, 3);
	assert.equal(random.long(9, 2), 9);
});

test('a map that begins counts from the start again', () => {
	const random = pinnedRandom(0), first = draws(random);
	random.restart();
	assert.deepEqual(draws(random), first);
});

// an engine module in small: two functions of the random ones' shapes in its table, one more of the same shape beside them, and their two slots written in its data as a function table of the engine holds them
const section = (id, bytes) => [id, bytes.length, ...bytes];
const words = (...values) => values.flatMap((v) => [v & 255, (v >> 8) & 255, 0, 0]);
const engine = (data) => new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0,
	...section(1, [2, 0x60, 2, 0x7f, 0x7f, 1, 0x7f, 0x60, 2, 0x7d, 0x7d, 1, 0x7d]),
	...section(3, [3, 0, 1, 0]),
	...section(4, [1, 0x70, 0, 4]),
	...section(5, [1, 0, 1]),
	...section(7, [1, 5, ...Buffer.from('table'), 1, 0]),
	...section(9, [1, 0, 0x41, 1, 0x0b, 3, 2, 0, 1]),
	...section(10, [3, 4, 0, 0x20, 0, 0x0b, 4, 0, 0x20, 0, 0x0b, 4, 0, 0x20, 0, 0x0b]),
	...section(11, [1, 0, 0x41, 0, 0x0b, data.length, ...data])]);

test('the slots of the two functions are found where the engine\'s data holds them side by side, in either order', () => {
	// slot 1 has the third function (the shape of the whole-number one, and not it), slot 2 the whole-number one, slot 3 the other
	const bytes = engine(words(2, 3, 0, 3, 2, 1, 7));
	assert.ok(WebAssembly.validate(bytes));
	assert.deepEqual(randomSlots(bytes), { long: 2, float: 3 });
});

test('an engine whose data does not hold them so is said, and nothing guessed', () => {
	assert.throws(() => randomSlots(engine(words(2, 0, 3))), /random/);
});

test('put into the table, the run\'s numbers answer in place of the engine\'s, whose own first numbers are kept to be compared', () => {
	const made = new WebAssembly.Instance(new WebAssembly.Module(engine(words(2, 3, 3, 2))));
	const table = made.exports.table;
	const installed = installRandom(table, { long: 2, float: 3 }, pinnedRandom(0));
	// (the small module's functions give back their first argument: that is what "the engine's own" were)
	assert.deepEqual(installed.own, [0, 0, 0, 0, 0, 0, 0, 0, -1, -1, -1, -1, -1, -1, -1, -1]);
	const expected = pinnedRandom(0);
	assert.equal(table.get(2)(0, 1000), expected.long(0, 1000));
	assert.equal(table.get(3)(0, 8), Math.fround(expected.float(0, 8)));
	installed.restart();
	assert.equal(table.get(2)(0, 1000), pinnedRandom(0).long(0, 1000));
});
