// How the harness compares what two builds did (wasm/regress/compare.mjs): the entities of a map, field by field within tolerances, and lists of names.
//
//   node --test wasm/test/regress-compare.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import { compareSets, compareStates, resourceDiffs, summarise, withoutNoise } from '../regress/compare.mjs';

const entity = (index, classname, fields = {}) => ({ index, classname, player: classname === 'player', fields });
const kinds = (diffs) => diffs.map((d) => `${d.kind} ${d.classname}${d.field ? `.${d.field}` : ''}`);

test('the same entities with small differences of place and health are the same', () => {
	const base = [entity(1, 'player', { origin: [0, 0, 36], health: 100, angles: [0, 359.5, 0] })];
	const own = [entity(1, 'player', { origin: [1.5, 0, 36], health: 99.5, angles: [0, 0.5, 0] })];
	assert.deepEqual(compareStates(base, own), []);
});

test('a real difference of place, health, ammunition or text is named with both values', () => {
	const base = [entity(1, 'player', { origin: [0, 0, 36], health: 100, m_rgAmmo: [0, 50], netname: 'a' })];
	const own = [entity(1, 'player', { origin: [0, 9, 36], health: 80, m_rgAmmo: [0, 49], netname: 'b' })];
	const diffs = compareStates(base, own);
	assert.deepEqual(kinds(diffs), ['field player.origin', 'field player.health', 'field player.m_rgAmmo', 'field player.netname']);
	assert.deepEqual([diffs[1].base, diffs[1].own], [100, 80]);
});

test('a field that is not written is zero or empty; times, animation phase and addresses are not compared', () => {
	const base = [entity(2, 'monster_barney', { nextthink: 1.1, animtime: 4, frame: 12, m_flNextAttack: 3, air_finished: 12, team: 1234, health: 50 })];
	const own = [entity(2, 'monster_barney', { nextthink: 9, animtime: 1, frame: 200, m_flNextAttack: 7, health: 50 })];
	assert.deepEqual(compareStates(base, own), []);
	assert.deepEqual(kinds(compareStates([entity(2, 'monster_barney', {})], [entity(2, 'monster_barney', { deadflag: 2 })])), ['field monster_barney.deadflag']);
});

test('the list a search leaves on the entities it found is not compared: it is walked at once and means nothing afterwards', () => {
	assert.deepEqual(compareStates([entity(4, 'ammo_9mmAR', { chain: 231 })], [entity(4, 'ammo_9mmAR', { chain: 236 })]), []);
});

test("the player's animation speed is not compared, being set only if the idle pose picked at random was another; a monster's is", () => {
	const fields = { framerate: 1, m_flFrameRate: 119.5, m_fSequenceLoops: 1 };
	assert.deepEqual(compareStates([entity(1, 'player', fields)], [entity(1, 'player', {})]), []);
	assert.equal(compareStates([entity(2, 'monster_barney', fields)], [entity(2, 'monster_barney', {})]).length, 3);
});

test('what a thing does next is compared: the name of its think function', () => {
	const diffs = compareStates([entity(3, 'func_door', { m_pfnThink: 'DoorGoUp' })], [entity(3, 'func_door', { m_pfnThink: 'DoorHitTop' })]);
	assert.deepEqual(kinds(diffs), ['field func_door.m_pfnThink']);
});

test('entities are matched by class, by number first and then by where they are; the rest are missing or added', () => {
	const base = [entity(1, 'a', { origin: [0, 0, 0] }), entity(2, 'a', { origin: [100, 0, 0] }), entity(3, 'squidspit')];
	const own = [entity(1, 'a', { origin: [0, 0, 0] }), entity(7, 'a', { origin: [100, 0, 0] }), entity(8, 'gib')];
	assert.deepEqual(kinds(compareStates(base, own)), ['missing squidspit', 'added gib']);
});

test('an empty side is not a match: everything of the other is missing', () => {
	assert.deepEqual(kinds(compareStates([entity(0, 'worldspawn')], [])), ['missing worldspawn']);
});

test('what the baseline does not repeat against itself is noise: set aside and counted', () => {
	const base = [entity(1, 'm', { health: 10, origin: [0, 0, 0] }), entity(2, 'spit')];
	const again = [entity(1, 'm', { health: 10, origin: [40, 0, 0] })];
	const own = [entity(1, 'm', { health: 3, origin: [50, 0, 0] })];
	const { changes, noise } = withoutNoise(compareStates(base, own), compareStates(base, again));
	assert.deepEqual(kinds(changes), ['field m.health']);
	assert.equal(noise, 2);
});

test('a field that chance changes on one of a class is set aside for the class: which of them it strikes is chance too', () => {
	const two = (a, b) => [entity(1, 'm', { sequence: a, health: 50 }), entity(2, 'm', { sequence: b, health: 50 })];
	const chance = compareStates(two(2, 2), two(6, 2));
	const { changes, noise } = withoutNoise(compareStates(two(2, 2), [entity(1, 'm', { sequence: 2, health: 50 }), entity(2, 'm', { sequence: 6, health: 1 })]), chance);
	assert.deepEqual(kinds(changes), ['field m.health']);
	assert.equal(noise, 1);
});

test('the summary counts the differences by class and field', () => {
	const diffs = compareStates([entity(1, 'm', { health: 10 }), entity(2, 'm', { health: 10 }), entity(3, 'spit')], [entity(1, 'm', { health: 1 }), entity(2, 'm', { health: 2 })]);
	assert.equal(summarise(diffs), 'm.health ×2 (10→1), missing spit');
	assert.equal(summarise([]), '');
});

test('what is loaded by one build and not by the other is a difference for each name, summed up by kind', () => {
	const diffs = resourceDiffs('texture', ['#a', '#b', 'c'], ['c', '#atlas']);
	assert.deepEqual(diffs.map((d) => [d.kind, d.classname, d.field]), [['unloaded', 'texture', '#a'], ['unloaded', 'texture', '#b'], ['loaded', 'texture', '#atlas']]);
	assert.equal(summarise(diffs), 'textures no longer loaded ×2 (#a #b), textures newly loaded (#atlas)');
	assert.deepEqual(withoutNoise(diffs, resourceDiffs('texture', ['#a'], [])).changes.map((d) => d.field), ['#b', '#atlas']);
});

test('two lists of names: what one has and the other has not', () => {
	assert.deepEqual(compareSets(['a', 'b', 'b'], ['b', 'c']), { added: ['c'], removed: ['a'] });
});
