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
	assert.deepEqual(tourSteps({ entries: ['hc', 'op4'], maps, picks: (name) => name !== 'hc/t0a0a' }), ['tour hc/t0a0', 'tour op4/of1a1']);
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
