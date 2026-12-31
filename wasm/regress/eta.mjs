// The regression run's estimate of its own time. How long each step took is kept (timings.json, in the engine's work folder), and a run is planned from the last times of the steps it will do. While it
// runs, what is left goes at the pace of the steps done: the run's seconds for each second that those steps took before, which takes a slower computer, and steps done at once, into account by itself.

/** A step's name without what it found, or how busy the computer was: the same in every run. */
export const stepKey = (text) => text
	.replace(/\s*\(computer \d+% busy\).*$/, '')
	.replace(/: (?:pass|fail|warn|skip|rms [\d.]+|\d+(?: plays)?)$/, '');

/** A run of `suites` over `entries`, planned from `history` ({steps: {name: {suite, seconds}}, pace: {suite: number}}). Times are milliseconds since the run began, or any one clock's. */
export function forecast({ history, suites, entries, allEntries, include = () => true }) {
	const steps = { ...history.steps };
	// (a step that names a game which was not chosen is not part of this run)
	const chosen = (key) => {
		const named = allEntries.filter((id) => new RegExp(`(^|[\\s/])${id}($|[\\s/:])`).test(key));
		return !named.length || named.some((id) => entries.includes(id));
	};
	const left = new Map(Object.entries(steps).filter(([key, step]) => suites.includes(step.suite) && (step.suite === 'boot' || chosen(key)) && include(key)));
	const untimed = suites.filter((suite) => ![...left.values()].some((step) => step.suite === suite));
	const stats = {};
	let current = null, mark = 0, waited = 0, waiting = null, since = 0, done = 0;
	const pace = (suite) => (stats[suite]?.expected ? stats[suite].wall / stats[suite].expected : history.pace[suite] ?? 1);
	const inStep = (now) => Math.max(0, now - mark - waited - (waiting ? now - since : 0)) / 1000;
	return {
		enter(suite, now) {
			current = suite;
			mark = now;
			waited = 0;
		},
		/** A step is done, which took `seconds` of its own (its waiting left out); null for one taken from an earlier record, which says nothing of how long it takes. */
		done(text, seconds, now) {
			const key = stepKey(text), suite = current ?? 'setup';
			const expected = left.get(key)?.seconds ?? seconds ?? 0;
			if (seconds !== null) {
				const s = (stats[suite] ??= { wall: 0, expected: 0, actual: 0 });
				s.wall += inStep(now);
				s.expected += expected;
				s.actual += seconds;
				steps[key] = { suite, seconds };
			}
			done += expected;
			left.delete(key);
			mark = now;
			waited = 0;
		},
		/** A suite has ended: what was planned for it and did not happen is not left to do. */
		leave(suite, now) {
			for (const [key, step] of left) if (step.suite === suite) left.delete(key);
			current = null;
			mark = now;
			waited = 0;
		},
		/** The run waits (`what` for), or with null it goes on. */
		waiting(what, now) {
			if (what) since = now;
			else if (waiting) waited += now - since;
			waiting = what;
		},
		estimate(now) {
			let seconds = 0, expected = 0, own = 0;
			for (const step of left.values()) {
				seconds += step.seconds * pace(step.suite);
				expected += step.seconds;
				if (step.suite === current) own += step.seconds * pace(step.suite);
			}
			// (the step that runs now is partly done: that much comes off its suite's part)
			seconds -= Math.min(own, inStep(now));
			const rounded = Math.round(seconds);
			return { percent: Math.round((100 * done) / (done + expected || 1)), left: rounded, eta: now + rounded * 1000, untimed, waiting };
		},
		/** What to keep for the next run: every step's latest time, and each suite's pace against those. */
		history: () => ({
			steps,
			pace: { ...history.pace, ...Object.fromEntries(Object.entries(stats).filter(([, s]) => s.actual).map(([suite, s]) => [suite, +(s.wall / s.actual).toFixed(3)])) }
		})
	};
}

const span = (seconds) => {
	const minutes = Math.max(1, Math.round(seconds / 60));
	return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
};

/** One line of the run's progress, from an estimate. */
export function progressLine({ percent, left, eta, untimed, waiting }, suite) {
	const at = new Date(eta).toTimeString().slice(0, 5);
	const without = untimed.length ? ` (not counting ${untimed.join(', ')}, never timed)` : '';
	return [`progress ${percent}% | about ${span(left)} left, done about ${at}${without}`, suite && `in ${suite}`, waiting && `waiting ${waiting}`].filter(Boolean).join(' | ');
}
