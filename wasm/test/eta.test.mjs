// The regression run's estimate of its own time (wasm/regress/eta.mjs): from how long each step took before, corrected by the pace of the steps done.

import test from 'node:test';
import assert from 'node:assert/strict';
import { forecast, progressLine, stepKey } from '../regress/eta.mjs';
import { tourSteps } from '../regress/tour.mjs';

const ENTRIES = ['hc', 'hl1', 'op4'];
// a run before: two maps of the playthrough, one of another game, a speed round; serial, so a second of a step was a second of the run
const before = () => ({
	steps: {
		'tour hc/t0a0': { suite: 'tour', seconds: 100 },
		'tour hl1/c1a0': { suite: 'tour', seconds: 200 },
		'tour hl1/c2a1': { suite: 'tour', seconds: 300 },
		'tour op4/of1a1': { suite: 'tour', seconds: 1000 },
		'speed round 1/7 now': { suite: 'speed', seconds: 60 }
	},
	pace: {}
});
const planned = (history, more = {}) => forecast({ history, suites: ['tour', 'speed'], entries: ['hc', 'hl1'], allEntries: ENTRIES, ...more });

test('a step is known by its name without what it found', () => {
	assert.equal(stepKey('speed round 1/7 before (computer 12% busy): 181 181 205 fps'), 'speed round 1/7 before');
	assert.equal(stepKey('speed round 2/7 now, software renderer (computer 5% busy): 123 ? fps'), 'speed round 2/7 now, software renderer');
	assert.equal(stepKey('check video-options on now: pass'), 'check video-options on now');
	assert.equal(stepKey('sound before: rms 0.1926'), 'sound before');
	assert.equal(stepKey('maps before hl1: 111'), 'maps before hl1');
	assert.equal(stepKey('determinism hl1: 4 plays'), 'determinism hl1');
	// (what names the step stays)
	assert.equal(stepKey('moves: moving about'), 'moves: moving about');
	assert.equal(stepKey('boot now: recording and frame limit'), 'boot now: recording and frame limit');
});

test('the progress line says the share done, the time left and when it ends', () => {
	const at = { percent: 41, left: 6600, eta: new Date(2026, 11, 30, 16, 20).getTime(), untimed: [], waiting: null };
	assert.equal(progressLine(at, 'tour'), 'progress 41% | about 1 h 50 min left, done about 16:20 | in tour');
	assert.equal(progressLine({ ...at, left: 90, untimed: ['guards'], waiting: 'for a quiet computer' }, 'speed'),
		'progress 41% | about 2 min left, done about 16:20 (not counting guards, never timed) | in speed | waiting for a quiet computer');
});

test('before anything is done, the estimate is the steps chosen as they took before', () => {
	const run = planned(before());
	const at = run.estimate(0);
	assert.equal(at.left, 100 + 200 + 300 + 60); // (op4 was not chosen)
	assert.equal(at.percent, 0);
	assert.deepEqual(at.untimed, []);
});

test('what is left goes at the pace of the steps done: twice as fast leaves half as long', () => {
	const run = planned(before());
	run.enter('tour', 0);
	run.done('tour hc/t0a0', 50, 50_000);
	const at = run.estimate(50_000);
	// 500 s of steps left in the playthrough at half the time, and the speed round as before (its own suite, no pace of its own yet, is not sped up by another's)
	assert.equal(at.left, 250 + 60);
	assert.equal(at.percent, Math.round(100 * 100 / 660));
	assert.equal(at.eta, 50_000 + 310_000);
});

test('the time spent inside the step that runs now comes off what is left', () => {
	const run = planned(before());
	run.enter('tour', 0);
	run.done('tour hc/t0a0', 100, 100_000);
	assert.equal(run.estimate(130_000).left, 500 + 60 - 30);
});

test('a suite that ends leaves nothing of what was planned for it', () => {
	const run = planned(before());
	run.enter('tour', 0);
	run.done('tour hc/t0a0', 100, 100_000);
	run.leave('tour', 100_000);
	assert.equal(run.estimate(100_000).left, 60);
});

test('the start-up suite starts every game, whichever were chosen', () => {
	const run = forecast({ history: { steps: { 'boot now op4': { suite: 'boot', seconds: 20 }, 'boot now hc': { suite: 'boot', seconds: 10 } }, pace: {} }, suites: ['boot'], entries: ['hc'], allEntries: ENTRIES });
	assert.equal(run.estimate(0).left, 30);
});

test('a suite that was never timed is named, not guessed', () => {
	const run = forecast({ history: before(), suites: ['tour', 'guards'], entries: ['hc'], allEntries: ENTRIES });
	const at = run.estimate(0);
	assert.equal(at.left, 100);
	assert.deepEqual(at.untimed, ['guards']);
});

test('the steps a run will do are planned, those never timed as the others of their suite took', () => {
	const history = { steps: { 'tour hc/t0a0': { suite: 'tour', seconds: 100 }, 'tour hl1/c1a0': { suite: 'tour', seconds: 300 }, 'tour done': { suite: 'tour', seconds: 1 } }, pace: {} };
	const maps = ['of1a1', 'of1a2', 'of1a3', 'of1a4'].map((map) => `tour op4/${map}`);
	const run = forecast({ history, suites: ['tour'], entries: ['op4'], allEntries: ENTRIES, planned: { tour: maps } });
	assert.equal(run.estimate(0).left, 4 * 200 + 1);
	assert.equal(run.estimate(0).percent, 0);
	run.enter('tour', 0);
	// (they turn out to take twice as long: the pace says so for the ones left)
	run.done(maps[0], 400, 400_000);
	assert.equal(run.estimate(400_000).left, 2 * (3 * 200 + 1));
	assert.equal(run.estimate(400_000).percent, 25);
});

test('a planned suite none of whose steps was ever timed is named until the first is done, and then goes by that', () => {
	const changes = ['a to b (x)', 'b to c (y)', 'c to d (z)'].map((name) => `transitions op4/${name}`);
	const run = forecast({ history: before(), suites: ['transitions'], entries: ['op4'], allEntries: ENTRIES, planned: { transitions: changes } });
	assert.deepEqual(run.estimate(0).untimed, ['transitions']);
	assert.equal(run.estimate(0).left, 0);
	run.enter('transitions', 0);
	run.done(changes[0], 60, 60_000);
	assert.deepEqual(run.estimate(60_000).untimed, []);
	assert.equal(run.estimate(60_000).left, 120);
});

test('a planned run leaves out what was timed before and will not be done', () => {
	const run = forecast({ history: before(), suites: ['tour'], entries: ['hc', 'hl1'], allEntries: ENTRIES, planned: { tour: ['tour hl1/c1a0'] } });
	assert.equal(run.estimate(0).left, 200);
});

test('the playthrough plans a step for each map chosen, by the name it reports', () => {
	const maps = { hc: ['t0a0', 't0a0a'], hl1: ['c1a0'], op4: ['of1a1'] };
	assert.deepEqual(tourSteps({ entries: ['hc', 'op4'], maps, picks: (name) => name !== 'hc/t0a0a' }), [{ key: 'tour hc/t0a0', visit: 'tour hc/t0a0 0 own' }, { key: 'tour op4/of1a1', visit: 'tour op4/of1a1 0 own' }]);
});

test('time spent waiting is not the step\'s own, and does not slow the pace', () => {
	const run = planned(before());
	run.enter('speed', 0);
	run.waiting('for a quiet computer', 0);
	assert.equal(run.estimate(600_000).waiting, 'for a quiet computer');
	run.waiting(null, 600_000);
	run.done('speed round 1/7 now', 60, 660_000);
	assert.equal(run.history().steps['speed round 1/7 now'].seconds, 60);
	assert.equal(run.history().pace.speed, 1);
});

test('a step taken from an earlier record counts as done, and changes neither its time nor the pace', () => {
	const run = planned(before());
	run.enter('tour', 0);
	run.done('tour hc/t0a0', null, 10);
	const at = run.estimate(10);
	assert.equal(at.left, 500 + 60);
	assert.equal(at.percent, Math.round(100 * 100 / 660));
	assert.equal(run.history().steps['tour hc/t0a0'].seconds, 100);
	assert.equal(run.history().pace.tour, undefined);
});

test('the next run is planned from what this one measured, its pace included', () => {
	const run = planned(before());
	run.enter('tour', 0);
	// (two at once: each takes its own 100 and 200 seconds, and the run is over in 200)
	run.done('tour hc/t0a0', 100, 100_000);
	run.done('tour hl1/c1a0', 200, 200_000);
	run.done('tour hl1/c2a1', 300, 300_000);
	run.leave('tour', 300_000);
	const kept = run.history();
	assert.equal(kept.pace.tour, 0.5);
	assert.equal(kept.steps['tour op4/of1a1'].seconds, 1000); // (what this run did not do is kept)
	assert.equal(planned(kept).estimate(0).left, 300 + 60);
});

// four maps of 100 s each, none of anything else
const four = () => ({ steps: Object.fromEntries(['a', 'b', 'c', 'd'].map((map) => [`tour hc/${map}`, { suite: 'tour', seconds: 100 }])), pace: {} });

test('steps done two at once take half as long together, from the first that ends, and the last one alone takes its own', () => {
	const run = forecast({ history: four(), suites: ['tour'], entries: ['hc'], allEntries: ENTRIES, parallel: { tour: 2 } });
	assert.equal(run.estimate(0).left, 200);
	run.enter('tour', 0);
	run.done('tour hc/a', 150, 150_000); // (half as long again as before)
	assert.equal(run.estimate(150_000).left, 225);
	run.done('tour hc/b', 150, 150_000);
	run.done('tour hc/c', 150, 300_000);
	assert.equal(run.estimate(300_000).left, 150);
});

test('a map never timed is taken to last as the maps of its own game do', () => {
	const history = { steps: { 'tour op4/x': { suite: 'tour', seconds: 300 }, 'tour hc/y': { suite: 'tour', seconds: 100 } }, pace: {} };
	const run = forecast({ history, suites: ['tour'], entries: ['op4'], allEntries: ENTRIES, planned: { tour: ['tour op4/new', 'tour op4/other'] } });
	assert.equal(run.estimate(0).left, 600);
});

test('a step whose visit to the baseline is kept has times of its own', () => {
	const history = { steps: { 'tour hc/a': { suite: 'tour', seconds: 100 }, 'tour hc/a [kept]': { suite: 'tour', seconds: 40 }, 'tour hc/b': { suite: 'tour', seconds: 200 } }, pace: {} };
	const run = forecast({ history, suites: ['tour'], entries: ['hc'], allEntries: ENTRIES, planned: { tour: [{ key: 'tour hc/a', kept: true }, { key: 'tour hc/b', kept: true }] } });
	assert.equal(run.estimate(0).left, 80); // (b was never visited so: as the kept one of its game)
	run.enter('tour', 0);
	run.done('tour hc/a', 50, 50_000);
	assert.equal(run.history().steps['tour hc/a [kept]'].seconds, 50);
	assert.equal(run.history().steps['tour hc/a'].seconds, 100);
});

test('a long step that says how far it is leaves only the rest of itself, and one that says how long is left is believed', () => {
	const history = { steps: { 'maps now hl1': { suite: 'maps', seconds: 600 }, 'maps now hc': { suite: 'maps', seconds: 100 } }, pace: {} };
	const run = forecast({ history, suites: ['maps'], entries: ['hc', 'hl1'], allEntries: ENTRIES });
	run.enter('maps', 0);
	run.part('maps now hl1: 111', 0.5, 250_000);
	assert.equal(run.estimate(250_000).left, 300 + 100);
	run.part('maps now hl1: 111', 0.75, 250_000, 90);
	assert.equal(run.estimate(250_000).left, 90 + 100);
	assert.equal(run.estimate(280_000).left, 60 + 100);
	run.done('maps now hl1: 111', 320, 320_000);
	assert.equal(run.estimate(320_000).left, Math.round(100 * (320 / 600)));
});

test('the share done counts what is done of the step at work', () => {
	const history = { steps: { 'maps now hl1': { suite: 'maps', seconds: 600 }, 'maps now hc': { suite: 'maps', seconds: 100 } }, pace: {} };
	const run = forecast({ history, suites: ['maps'], entries: ['hc', 'hl1'], allEntries: ENTRIES });
	run.enter('maps', 0);
	run.part('maps now hl1: 111', 0.5, 250_000);
	assert.equal(run.estimate(250_000).percent, Math.round(100 * 300 / 700));
	run.part('maps now hl1: 111', 0.75, 250_000, 90);
	assert.equal(run.estimate(250_000).percent, Math.round(100 * 450 / 700));
	// (a step that does not say how far it is: the time gone inside it)
	const other = planned(before());
	other.enter('tour', 0);
	other.done('tour hc/t0a0', 100, 100_000);
	assert.equal(other.estimate(130_000).percent, Math.round(100 * 130 / 660));
	assert.equal(other.estimate(10_000_000).percent, Math.round(100 * 600 / 660)); // (never more than the suite at work holds)
});

test('at once, each game goes at its own pace once a few of its steps are done, and a suite not begun at the pace the others at work have shown', () => {
	const steps = { 'transitions hc/a to b (x)': { suite: 'transitions', seconds: 100 } };
	for (const map of ['a', 'b', 'c', 'd']) for (const game of ['hc', 'op4']) steps[`tour ${game}/${map}`] = { suite: 'tour', seconds: 100 };
	const run = forecast({ history: { steps, pace: {} }, suites: ['tour', 'transitions'], entries: ['hc', 'op4'], allEntries: ENTRIES, parallel: { tour: 2, transitions: 2 } });
	run.enter('tour', 0);
	for (const map of ['a', 'b', 'c']) run.done(`tour op4/${map}`, 50, 100_000);
	// (one map of op4 and four of hc left, two at once, at half the time; and the level change, one alone, at half the time too)
	assert.equal(run.estimate(100_000).left, 125 + 50);
	for (const map of ['a', 'b', 'c']) run.done(`tour hc/${map}`, 100, 100_000);
	// (hc keeps to its old times and op4 to its half; the level changes go by both)
	assert.equal(run.estimate(100_000).left, 75 + 75);
	assert.deepEqual(Object.keys(run.history().pace), ['tour']);
});

test('a map played in a game with others has a time of its own, apart from a map played alone', () => {
	const history = { steps: { 'tour hc/a': { suite: 'tour', seconds: 100 }, 'tour hc/a [shared]': { suite: 'tour', seconds: 10 } }, pace: {} };
	const run = forecast({ history, suites: ['tour'], entries: ['hc'], allEntries: ENTRIES, planned: { tour: [{ key: 'tour hc/a', variant: 'shared' }, { key: 'tour hc/b', variant: 'shared' }] } });
	assert.equal(run.estimate(0).left, 20);
	run.enter('tour', 0);
	run.done('tour hc/b', 12, 12_000);
	assert.equal(run.history().steps['tour hc/b [shared]'].seconds, 12);
});
