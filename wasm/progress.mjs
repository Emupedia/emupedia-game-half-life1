// What a long test says while it runs: how many of its steps are done, how long it has been, and how long is left, going by when each step was done in the run before, at this run's pace. At the end,
// the slowest steps. Said as lines of its own, beside the test's results, which the regression harness reads too (readProgress).
//
//   import { testProgress } from './progress.mjs';
//   const progress = testProgress('main-menu');     then progress.step(name) as each check is said

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TIMES = path.join(root, '..', 'hl1-engine-build', 'regress', 'check-timings.json'); // (beside the regression run's own times, in the engine's work folder)

const read = (file) => {
	try {
		return JSON.parse(fs.readFileSync(file, 'utf8'));
	} catch {
		return {};
	}
};

/** A run of the test `name`: step(label) as each is done, end() at the end. With {keep: false} the times of this run are not kept (it did not finish). */
export function track(name, { file = TIMES, out = console.log, now = Date.now, every = 10 } = {}) {
	const before = read(file)[name], began = now(), marks = [], took = [];
	let said = -Infinity, ended = false;
	const seconds = () => (now() - began) / 1000;
	const left = () => {
		if (!before) return null;
		const at = marks.at(-1) ?? 0, then = marks.length ? before.marks[Math.min(marks.length, before.marks.length) - 1] : 0;
		const pace = then > 0 && at > 0 ? at / then : 1;
		return Math.max(0, Math.round((before.total - then) * pace - (seconds() - at)));
	};
	const say = () => {
		const rest = left();
		said = seconds();
		out(`${new Date().toTimeString().slice(0, 8)} progress ${marks.length}/${before?.marks.length ?? '?'} | ${Math.round(said)} s so far${rest === null ? '' : ` | about ${rest} s left`}`);
	};
	return {
		step(label) {
			const at = seconds();
			took.push({ label, seconds: at - (marks.at(-1) ?? 0) });
			marks.push(at);
			if (at - said >= every) say();
		},
		/** Says where the run is, if nothing has been said for a while: for a step that takes long. */
		beat() {
			if (seconds() - said >= every) say();
		},
		end({ keep = true } = {}) {
			if (ended) return;
			ended = true;
			const slowest = [...took].sort((a, b) => b.seconds - a.seconds).slice(0, 5).map((step) => `${step.label} (${Math.round(step.seconds)} s)`);
			if (slowest.length) out(`done in ${Math.round(seconds())} s, ${marks.length} steps | slowest: ${slowest.join(', ')}`);
			if (!keep || !marks.length) return;
			try {
				fs.mkdirSync(path.dirname(file), { recursive: true });
				fs.writeFileSync(`${file}.part`, JSON.stringify({ ...read(file), [name]: { total: seconds(), marks } }, null, '\t'));
				fs.renameSync(`${file}.part`, file);
			} catch (error) {
				out(`the times could not be kept: ${error.message}`);
			}
		}
	};
}

/** track() for a script that is the test: it says where it is every half a minute at the least, ends with the process, and keeps no times of a run that an error cut short. What was asked of the
 * script beyond the site and the data it works on is part of its name, since it changes what is done. */
export function testProgress(name, args = process.argv.slice(2)) {
	const asked = args.filter((arg) => !/^--(data|docs|out|log|verbose)\b/.test(arg));
	const progress = track([name, ...asked].join(' '), { file: process.env.CHECK_TIMINGS || TIMES });
	const ticker = setInterval(() => progress.beat(), 30000);
	ticker.unref();
	let cut = false;
	process.on('uncaughtExceptionMonitor', () => { cut = true; });
	process.on('exit', () => progress.end({ keep: !cut }));
	return progress;
}

/** What a line of a test's output says of its progress: {done, total, left} (total and left null where not known), or null for any other line. */
export function readProgress(line) {
	const found = /^(?:\d\d:\d\d:\d\d )?progress (\d+)\/(\d+|\?) \| \d+ s so far(?: \| about (\d+) s left)?\s*$/.exec(line);
	return found && { done: Number(found[1]), total: found[2] === '?' ? null : Number(found[2]), left: found[3] === undefined ? null : Number(found[3]) };
}
