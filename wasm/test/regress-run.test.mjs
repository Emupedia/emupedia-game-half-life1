// What keeps a long run honest (wasm/regress/scripts.mjs, journeys.mjs): records are reused only for the same builds, a saved game is judged only when it was really written and really loaded, and each step
// of a walk is judged by itself.
//
//   node --test wasm/test/regress-run.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { compareStates, withoutNoise } from '../regress/compare.mjs';
import { steps } from '../regress/journeys.mjs';
import { endOfGame, scriptEnd } from '../regress/browser.mjs';
import { NEW_MAP } from '../regress/random.mjs';
import { ahead, attempted, beyondChance, changed, doubtful, picker, prove, recorded, reloaded, requireLoad, requireSaves, saveName, settle, sharedGame, stillOpen, stopped, unhurt, waits, withShared, chunksOf, playedThrough, unplayed } from '../regress/scripts.mjs';
import { entitiesOf } from '../regress/suites.mjs';
import { tempFolder } from './temp-fixture.mjs';

function run(out, fingerprint) {
	const added = [];
	return { out, fingerprint, resume: true, candidates: [{ name: 'now' }], add: (result) => added.push(result), added };
}
const passed = (detail) => async () => [{ suite: 's', name: 'n', build: 'now', status: 'pass', detail }];

test('a record is used again for the same builds, and not for others', async () => {
	const out = tempFolder('regress-record-');
	await recorded(run(out, 'one'), 's', 'n', passed('first'));
	const again = run(out, 'one');
	await recorded(again, 's', 'n', passed('second'));
	assert.equal(again.added[0].detail, 'first');
	const other = run(out, 'two');
	await recorded(other, 's', 'n', passed('third'));
	assert.equal(other.added[0].detail, 'third');
});

test('a record cut short, and a thing that failed to be done, are done again', async () => {
	const out = tempFolder('regress-record-');
	await recorded(run(out, 'one'), 's', 'n', passed('first'));
	const file = path.join(out, 'records', 's', 'n.json');
	fs.writeFileSync(file, fs.readFileSync(file, 'utf8').slice(0, 20));
	const after = run(out, 'one');
	await recorded(after, 's', 'n', passed('second'));
	assert.equal(after.added[0].detail, 'second');
	const failing = run(out, 'one');
	await recorded(failing, 's', 'm', async () => { throw new Error('the browser went'); });
	assert.equal(failing.added[0].status, 'fail');
	assert.ok(!fs.existsSync(path.join(out, 'records', 's', 'm.json')));
});

test('a saved game that did not load, or was not written, is an error and not the game that was running', () => {
	assert.doesNotThrow(() => requireLoad(['[12:00:00] Loading game from save/cross.sav...', 'Loading game from save/c1a0.HL1...'], 'c1a0'));
	// (the file's name alone says that the engine was asked, not that the map's state was read)
	assert.throws(() => requireLoad(['Loading game from save/cross.sav...', 'Game started'], 'c1a0'), /did not load/);
	assert.doesNotThrow(() => requireSaves(['Saving game to save/a.sav...']));
	assert.throws(() => requireSaves(['Can\'t save if not active.']), /could not save/);
	assert.notEqual(saveName('tour'), saveName('tour'));
});

test('a game that the engine ends is told from its log at once, and from a fault of the browser', async () => {
	assert.equal(endOfGame('Spawn Server: t0a0a\nHost_Error: Level transition ERROR\nServer was killed due to an error\n'), 'the engine ended the game: Host_Error: Level transition ERROR');
	assert.equal(endOfGame('Spawn Server: t0a0a\nError: could not load sound a.wav\n'), null);
	assert.deepEqual(await attempted(async () => 7), { got: 7 });
	assert.deepEqual(await attempted(async () => requireSaves(['Can\'t savegame with a dead player'])), { error: 'the game could not save: Can\'t savegame with a dead player' });
	await assert.rejects(attempted(async () => { throw new Error('no answer: a browser'); }), /no answer/);
});

test('a script in a game that is up ends with its last line, with the game, or with its time', async () => {
	const says = (text) => async () => ({ text });
	await scriptEnd(says('Spawn Server: a\nregress-mark-1-end\n'), [], 'regress-mark-1-end', { timeout: 60000, pause: 1 });
	// (the engine ends the game and the script with it: said at once, not when the script's time has passed)
	await assert.rejects(scriptEnd(says('Host_Error: Level transition ERROR\nServer was killed due to an error\n'), [], 'regress-mark-1-end', { timeout: 60000, pause: 1 }), /^Error: the engine ended the game: Host_Error: Level transition ERROR$/);
	await assert.rejects(scriptEnd(says(''), ['exception: RuntimeError: unreachable'], 'regress-mark-1-end', { timeout: 60000, pause: 1 }), /^Error: the engine stopped$/);
	await assert.rejects(scriptEnd(says(''), [], 'regress-mark-1-end', { timeout: 0, pause: 1 }), /^Error: the script did not end \(regress-mark-1-end\)$/);
});

test('what a shared game never came to is not said to have stopped in it', async () => {
	const pool = { use: async (build, work) => work({}) };
	const all = await playedThrough(pool, {}, 'u', 'hl1', ['a', 'b', 'c'], async (session, game, item) => {
		if (item === 'b') throw new Error('the script did not end (regress-mark-2-end)');
		return item;
	});
	assert.deepEqual(all, [{ got: 'a' }, { error: 'the script did not end (regress-mark-2-end)' }, { error: 'the shared game did not come to it', missed: true }]);
	const entry = (base, own) => ({ suite: 'transitions', name: 'hl1/a to b (x)', build: 'new', ...unplayed(base, own) });
	const fine = [{ suite: 'transitions', name: 'hl1/a to b (x)', build: 'new', status: 'pass', detail: '', diffs: [] }];
	assert.deepEqual(withShared(fine, [entry(all[2], all[2])]), fine);
	assert.equal(withShared(fine, [entry(all[0], all[1])])[0].detail, 'only in a game that had played other maps: it stopped');
	// (one that stopped here is said, also where the other game never came so far)
	assert.equal(withShared(fine, [entry(all[2], all[1])])[0].status, 'warn');
});

test('what stops both builds the same way is no change between them, and what stops one of them is', () => {
	assert.deepEqual(stopped('x', 'x'), { status: 'skip', detail: 'in both builds x' });
	assert.deepEqual(stopped(null, 'x'), { status: 'fail', detail: 'x' });
	assert.deepEqual(stopped('x', null), { status: 'warn', detail: 'only in the baseline: x' });
	assert.deepEqual(stopped('x', 'y'), { status: 'fail', detail: 'y (the baseline: x)' });
});

test('a map comes up with god mode on as soon as its player is there, and takes as many frames as without', () => {
	const lines = unhurt('c1a0'), plain = settle('c1a0');
	assert.equal(lines.indexOf('god') - lines.indexOf('map c1a0'), 16);
	assert.deepEqual(lines.filter((line) => line !== 'god'), plain);
});

// an engine that starts its maps with more game time gone than the baseline's is that many frames ahead of it at every step that follows
test('a build that is a frame ahead after `map` waits a frame less there, so that both stand at the same game time', () => {
	const after = (lines) => lines.length - 1 - lines.indexOf('map c1a0'), god = (lines) => lines.indexOf('god') - lines.indexOf('map c1a0');
	assert.equal(after(settle('c1a0', 1)), after(settle('c1a0')) - 1);
	assert.equal(after(unhurt('c1a0', 1)), after(unhurt('c1a0')) - 1);
	assert.equal(god(unhurt('c1a0', 1)), god(unhurt('c1a0')) - 1);
	assert.equal(ahead({ new: 1 }, { name: 'new' }, 'hl1'), 1);
	assert.equal(ahead({ new: 1 }, { name: 'live' }, 'hl1'), 0);
	assert.equal(ahead({ new: 1 }, { name: 'new' }, 'hldm'), 0); // (a deathmatch map is given its time to settle before anyone joins: a frame there is nothing to make up)
});

// a load and a level change bring a map up just as `map` does, and leave the same build ahead
test('after a saved game is loaded, and after a level change, a build that is ahead waits that much less too', () => {
	const frames = (lines) => lines.filter((line) => line === 'wait').length;
	assert.equal(frames(reloaded('cross', 'again', 1)), frames(reloaded('cross', 'again')) - 1);
	assert.equal(frames(changed('c1a1', 'lm', 1)), frames(changed('c1a1', 'lm')) - 1);
});

test('what is in flight as a map is frozen is not counted among its entities: it is there or not by a frame', () => {
	const line = (n, name) => `   ${n} origin: 1 2 3 health: 0 class: ${name}, model: a.mdl`;
	assert.equal(entitiesOf([line(1, 'monster_bullchicken'), line(2, 'squidspit'), line(3, 'grenade'), line(4, 'weapon_handgrenade'), 'class: info_node']), 2);
});

test('a run can be held to the maps and level changes whose names are asked for', () => {
	assert.ok(picker()('hl1/c1a0'));
	const some = picker('c2a2[cf]$|^hl1/c4a2b to ');
	assert.deepEqual(['hl1/c2a2c', 'hl1/c2a2d', 'hl1/c4a2b to c4a1a (c4a1a)'].map((name) => some(name)), [true, false, true]);
});

test('each step of a walk is judged by itself: chance at one step does not hide a change at another', () => {
	const walk = (...xs) => steps(xs.map((x) => ({ org: [x, 0, 0], view: [0, 0, 0] })));
	const chance = compareStates(walk(0, 10, 20), walk(0, 13, 20));
	const { changes } = withoutNoise(compareStates(walk(0, 10, 20), walk(400, 10, 720)), chance);
	assert.deepEqual(changes.map((d) => `${d.classname} ${d.field}`), ['player at step 0 origin', 'player at step 2 origin']);
});

const banner = { kind: 'unloaded', classname: 'texture', field: 'gfx/shell/head_load' };
const flags = { kind: 'field', classname: 'player', field: 'flags', base: 4680, own: 4168 };

test('a difference that every seed of the baseline has failed to explain is not replayed for again, and any other still is', async () => {
	const ctx = {};
	let replays = 0;
	const never = async () => { replays++; return []; };
	await beyondChance(ctx, 'transitions', 'a', [banner, flags], never);
	assert.equal(replays, 5);
	// (the same two on another map: proven, so nothing to learn from more replays)
	replays = 0;
	const again = await beyondChance(ctx, 'transitions', 'b', [banner, flags], never);
	assert.equal(replays, 0);
	assert.deepEqual(again.changes, [banner, flags]); // (they stay differences)
	// (another value of the same field is another difference)
	assert.equal(stillOpen(ctx, 'transitions', 'c', [{ ...flags, own: 4170 }], 0), true);
	assert.equal(stillOpen(ctx, 'transitions', 'c', [banner, { ...banner, field: 'gfx/shell/head_save' }], 0), true);
});

test('only what stayed through every replay is proven: not what chance explained, and not a creature\'s', async () => {
	const ctx = {};
	const monster = { kind: 'field', classname: 'monster_gman', field: 'sequence', base: 0, own: 5 };
	await beyondChance(ctx, 'transitions', 'a', [monster, banner], async () => []);
	assert.equal(stillOpen(ctx, 'transitions', 'b', [monster], 0), true);
	const cut = {};
	await beyondChance(cut, 'transitions', 'a', [flags], async () => [flags]); // (the baseline differs so itself: explained, nothing proven)
	assert.equal(stillOpen(cut, 'transitions', 'b', [flags], 0), true);
});

test('a kept visit is checked against the baseline again only for a failure that is not proven already', () => {
	const ctx = { expected: [] };
	const failed = (more) => [{ suite: 'tour', name: 'a', build: 'now', status: 'fail', diffs: [banner], also: [], ...more }];
	assert.equal(doubtful(ctx, failed()), true);
	prove(ctx, [banner]);
	assert.equal(doubtful(ctx, failed()), false);
	assert.equal(doubtful(ctx, failed({ diffs: [banner, flags] })), true);
	assert.equal(doubtful(ctx, failed({ also: ['the picture ahead differs'] })), true);
	assert.equal(doubtful(ctx, failed({ diffs: undefined, detail: 'does not arrive' })), true);
	assert.equal(doubtful(ctx, [{ suite: 'tour', name: 'a', build: 'now', status: 'pass', diffs: [] }]), false);
});

test('a script says so right before it begins a map, which is when the run\'s random numbers start over', () => {
	for (const [lines, begins] of [[settle('c1a0'), 'map c1a0'], [unhurt('c1a0', 1), 'map c1a0'], [reloaded('a', 'b'), 'load a'], [changed('c1a1', 'lm'), 'changelevel2 c1a1 lm']]) {
		assert.equal(lines[lines.indexOf(begins) - 1], NEW_MAP, begins);
	}
});

test('maps are taken some to a game, in their order, and never across two games', () => {
	assert.deepEqual(chunksOf([['hc', 'a'], ['hc', 'b'], ['hc', 'c'], ['op4', 'd']], 2), [{ id: 'hc', maps: ['a', 'b'] }, { id: 'hc', maps: ['c'] }, { id: 'op4', maps: ['d'] }]);
});

test('the first play of a shared game starts it, the next go on in it without the wait for the game to come up, and one spoiled starts it again', async () => {
	const done = [];
	const session = { start: async (url, id, { lines }) => done.push(['start', lines]), script: async (lines) => done.push(['script', lines]), news: async () => { done.push(['news']); return []; } };
	const game = sharedGame(session, 'u', 'hc'), lines = [...waits(3), 'host_framerate 0.05', 'map a'];
	await game.play(lines);
	await game.play(lines);
	game.spoil();
	await game.play(lines);
	assert.deepEqual(done, [['start', lines], ['news'], ['script', ['pause', 'host_framerate 0.05', 'map a']], ['start', lines]]);
});

test('what showed only in a game that had played other maps is said beside what a fresh one shows, and is not let pass', () => {
	const result = (status, more) => ({ suite: 'tour', name: 'op4/a', build: 'new', status, detail: '', diffs: [], also: [], ...more });
	const shared = result('fail', { diffs: [banner], also: ['memory 300 MB against 200 MB'] });
	const [passed] = withShared([result('pass')], [shared]);
	assert.equal(passed.status, 'warn');
	assert.equal(passed.detail, 'only in a game that had played other maps: textures no longer loaded, memory 300 MB against 200 MB');
	// (what both show is said once, as the fresh game says it: figures such as the memory need not be the same)
	const both = [result('fail', { detail: 'x', diffs: [banner], also: ['memory 295 MB against 198 MB'] })];
	assert.deepEqual(withShared(both, [shared]), both);
	// (a stop that a fresh game has too is said by the fresh one; one it does not have is said)
	const stop = { suite: 'transitions', name: 'op4/a to b (x)', build: 'new', status: 'fail', detail: 'does not arrive' };
	assert.deepEqual(withShared([stop], [stop]), [stop]);
	assert.equal(withShared([{ ...stop, status: 'pass', detail: '', diffs: [] }], [stop])[0].detail, 'only in a game that had played other maps: it stopped');
	assert.deepEqual(withShared([result('pass')], [result('pass')]), [result('pass')]);
	// (what the fresh game set aside as chance is no news from the shared one)
	const barney = { kind: 'field', classname: 'monster_barney', key: 'monster_barney#1', field: 'sequence' };
	const aside = result('pass', { chance: ['monster_barney.sequence', 'the picture right differs'] });
	assert.deepEqual(withShared([aside], [result('fail', { diffs: [barney], pictures: [['right', 'a.png', 'b.png']] })]), [aside]);
	assert.match(withShared([aside], [result('fail', { pictures: [['left', 'a.png', 'b.png']] })])[0].detail, /the picture left differs$/);
});
