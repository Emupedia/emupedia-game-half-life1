// How often the baseline is played again to see what chance does (wasm/regress/scripts.mjs): once at least, and then only while something that is not a creature's is left unexplained.
//
//   node --test wasm/test/regress-chance.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import { beyondChance, steady } from '../regress/scripts.mjs';
import { resourceDiffs } from '../regress/compare.mjs';

test('a sound counts as lost or gained only if the replays of both builds say so too', () => {
	const diffs = resourceDiffs('sound', ['mumble', 'explode3', 'hum'], ['explode5', 'hello', 'hum']);
	// (another seed: the build loads the other explosion, the baseline greets as the build did, and nobody mumbles in the build)
	const left = steady(diffs, ['mumble', 'explode4', 'hello', 'hum'], ['explode3', 'hello', 'hum']);
	assert.deepEqual(left.map((d) => d.field), ['mumble']);
	assert.deepEqual(steady(diffs, ['explode3', 'hum'], ['explode5', 'hello', 'hum']).map((d) => d.field), ['explode3', 'explode5', 'hello']);
});

const diff = (classname, field) => ({ kind: 'field', key: `${classname}#1.${field}`, classname, field, base: 1, own: 2 });
const asked = [];
const replays = (answers) => { asked.length = 0; return async (seed) => { asked.push(seed); return answers[asked.length - 1] ?? []; }; };

test('nothing to explain: the baseline is not played again', async () => {
	assert.deepEqual((await beyondChance({}, 'tour', 'a', [], replays([]))).changes, []);
	assert.deepEqual(asked, []);
});

test('one replay when only creatures are left: the whole run judges those', async () => {
	const { changes, seen } = await beyondChance({}, 'tour', 'a', [diff('monster_barney', 'sequence')], replays([[diff('monster_scientist', 'sequence')]]));
	assert.deepEqual(changes.map((d) => d.classname), ['monster_barney']);
	assert.deepEqual(seen, ['monster_scientist.sequence']);
	assert.equal(asked.length, 1);
});

test('more replays while the player or a door is left, until chance shows it or the seeds run out', async () => {
	const found = await beyondChance({}, 'tour', 'a', [diff('player', 'health')], replays([[], [diff('player', 'health')]]));
	assert.deepEqual([found.changes, found.noise, asked.length], [[], 1, 2]);
	const stays = await beyondChance({}, 'tour', 'a', [diff('func_door', 'origin')], replays([]));
	assert.equal(stays.changes.length, 1);
	assert.equal(asked.length, 5);
});
