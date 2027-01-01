// What a long test says while it runs (wasm/progress.mjs): how far it is and how long is left, from the run before.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { readProgress, track } from '../progress.mjs';
import report from './progress-reporter.mjs';
import { tempFolder } from './temp-fixture.mjs';

// a run of `at` seconds for each step, by a clock of its own
const run = (file, times, { abort = false } = {}) => {
	const lines = [];
	let ms = 0;
	const progress = track('a check', { file, out: (line) => lines.push(line.replace(/^\d\d:\d\d:\d\d /, '')), now: () => ms, every: 0 });
	times.forEach((seconds, i) => {
		ms += seconds * 1000;
		progress.step(`step ${i + 1}`);
	});
	progress.end({ keep: !abort });
	return lines;
};

test('the first run counts what it has done and says there is nothing to go by; the next one says how many there are and how long is left', () => {
	const file = path.join(tempFolder('progress-'), 'times.json');
	assert.deepEqual(run(file, [10, 20, 30]).slice(0, 2), ['progress 1/? | 10 s so far', 'progress 2/? | 30 s so far']);
	assert.deepEqual(run(file, [10, 20, 30]).slice(0, 3), ['progress 1/3 | 10 s so far | about 50 s left', 'progress 2/3 | 30 s so far | about 30 s left', 'progress 3/3 | 60 s so far | about 0 s left']);
});

test('a run that goes twice as slow says twice the time is left', () => {
	const file = path.join(tempFolder('progress-'), 'times.json');
	run(file, [10, 20, 30]);
	assert.equal(run(file, [20, 40, 60])[0], 'progress 1/3 | 20 s so far | about 100 s left');
});

test('at the end the slowest steps are named, and a run that did not finish leaves the times of the last one that did', () => {
	const file = path.join(tempFolder('progress-'), 'times.json');
	const lines = run(file, [10, 20, 30]);
	assert.ok(lines.includes('done in 60 s, 3 steps | slowest: step 3 (30 s), step 2 (20 s), step 1 (10 s)'));
	run(file, [1], { abort: true });
	assert.equal(run(file, [10, 20, 30])[0], 'progress 1/3 | 10 s so far | about 50 s left');
	assert.ok(fs.existsSync(file));
});

test('what a check says of itself is read back', () => {
	assert.deepEqual(readProgress('12:00:00 progress 2/5 | 40 s so far | about 60 s left'), { done: 2, total: 5, left: 60 });
	assert.deepEqual(readProgress('progress 2/? | 40 s so far'), { done: 2, total: null, left: null });
	assert.equal(readProgress('ok   the menu  (progress 1/2)'), null);
});

test('node --test says through its reporter how many tests are done', async () => {
	const kept = process.env.CHECK_TIMINGS;
	process.env.CHECK_TIMINGS = path.join(tempFolder('progress-'), 'times.json');
	try {
		const passed = (name, type) => ({ type: 'test:pass', data: { name, file: 'a.test.mjs', details: { type } } });
		const out = async (events) => { let said = ''; for await (const line of report(events)) said += line; return said; };
		const first = await out([passed('one'), { type: 'test:diagnostic', data: {} }, passed('two'), passed('a group', 'suite')]);
		assert.match(first, /done in \d+ s, 2 steps/);
		assert.match(await out([passed('one'), passed('two')]), /progress 1\/2 \|/);
	} finally {
		if (kept === undefined) delete process.env.CHECK_TIMINGS;
		else process.env.CHECK_TIMINGS = kept;
	}
});
