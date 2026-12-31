// What the harness keeps of its visits to the baseline (wasm/regress/cache.mjs), for the next run against the same baseline.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { baselineCache, confirmed } from '../regress/cache.mjs';
import { tempFolder } from './temp-fixture.mjs';

const MADE_OF = { commit: 'abc', data: ['1', '2'], harness: 'h', browser: 'Chrome/1', graphics: 'g' };
// what a visit answers: a saved game's bytes, pictures as long texts, the entities
const visit = () => ({ save: Buffer.from([0, 1, 2, 255]), views: ['iVBOR'.repeat(4000), 'iVBOR'.repeat(4000)], entities: [{ index: 1, classname: 'player', fields: { origin: [1, 2.5, -3] } }], still: false });

test('what was kept comes back as it was, for a later run of the same baseline and harness', () => {
	const root = tempFolder('regress-cache-');
	baselineCache(root, MADE_OF).put('tour hl1/c2a1 0', visit());
	const again = baselineCache(root, { ...MADE_OF }).get('tour hl1/c2a1 0');
	assert.deepEqual(again, visit());
	assert.ok(Buffer.isBuffer(again.save));
	assert.equal(baselineCache(root, MADE_OF).get('tour hl1/c2a1 1'), undefined);
});

test('a number that is not one comes back as it was, not as nothing', () => {
	const cache = baselineCache(tempFolder('regress-cache-'), MADE_OF);
	cache.put('a', { fields: { speed: NaN, far: -Infinity, near: Infinity } });
	assert.deepEqual(cache.get('a'), { fields: { speed: NaN, far: -Infinity, near: Infinity } });
});

test('anything a visit depends on that has changed, and nothing kept is used', () => {
	const root = tempFolder('regress-cache-');
	baselineCache(root, MADE_OF).put('a', visit());
	for (const [name, value] of Object.entries({ commit: 'abd', data: ['1', '3'], harness: 'h2', browser: 'Chrome/2', graphics: 'other' })) {
		assert.equal(baselineCache(root, { ...MADE_OF, [name]: value }, { keep: 10 }).get('a'), undefined, name);
	}
	assert.notEqual(baselineCache(root, MADE_OF, { keep: 10 }).get('a'), undefined);
});

test('a file that is cut short or gone is as if nothing was kept', () => {
	const root = tempFolder('regress-cache-');
	const cache = baselineCache(root, MADE_OF);
	cache.put('a', visit());
	const [folder] = fs.readdirSync(root);
	for (const file of fs.readdirSync(path.join(root, folder)).filter((f) => f.endsWith('.bin'))) fs.rmSync(path.join(root, folder, file));
	assert.equal(cache.get('a'), undefined);
});

test('a wipe forgets everything kept, and only the newest few baselines take disk', () => {
	const root = tempFolder('regress-cache-');
	const first = baselineCache(root, MADE_OF);
	first.put('a', visit());
	first.wipe();
	assert.equal(first.get('a'), undefined);
	first.put('a', visit());
	assert.notEqual(first.get('a'), undefined);
	for (const commit of ['b', 'c', 'd']) baselineCache(root, { ...MADE_OF, commit }).put('a', visit());
	assert.equal(fs.readdirSync(root).length, 2);
});

test('a visit is made once, and after that answered from what was kept', async () => {
	const cache = baselineCache(tempFolder('regress-cache-'), MADE_OF);
	let made = 0;
	const make = async () => { made++; return visit(); };
	assert.deepEqual(await cache.visit('a', make), { value: visit(), kept: false });
	assert.deepEqual(await cache.visit('a', make), { value: visit(), kept: true });
	assert.equal(made, 1);
	await assert.rejects(cache.visit('b', async () => { throw new Error('the browser went'); }), /the browser went/);
	assert.equal(cache.get('b'), undefined);
});

test('what was kept holds when a fresh visit is the same, or differs only in what two fresh visits differ in', async () => {
	const differences = async (a, b) => Object.keys(a).filter((key) => a[key] !== b[key]);
	let visits = 0;
	const fresh = (...answers) => async () => answers[visits++];
	assert.equal(await confirmed({ door: 1, rat: 1 }, fresh({ door: 1, rat: 1 }), differences), true);
	assert.equal(visits, 1); // (the same: one visit is enough)
	visits = 0;
	assert.equal(await confirmed({ door: 1, rat: 1 }, fresh({ door: 1, rat: 2 }, { door: 1, rat: 3 }), differences), true); // (where the rat runs is chance)
	visits = 0;
	assert.equal(await confirmed({ door: 1, rat: 1 }, fresh({ door: 2, rat: 2 }, { door: 2, rat: 3 }), differences), false); // (the door is not)
});

test('the same picture kept twice is one file', () => {
	const root = tempFolder('regress-cache-');
	const cache = baselineCache(root, MADE_OF);
	cache.put('a', visit());
	cache.put('b', visit());
	const [folder] = fs.readdirSync(root);
	assert.equal(fs.readdirSync(path.join(root, folder)).filter((f) => f.endsWith('.bin')).length, 2); // (the save, and the picture that both views are)
});
