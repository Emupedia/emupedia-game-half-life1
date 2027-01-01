// The regression run's estimate of its own time. How long each step took is kept (timings.json, in the engine's work folder), and a run is planned from the last times of the steps it will do. While it
// runs, what is left goes at the pace of the steps done: the run's seconds for each second that those steps took before, which takes a slower computer, and steps done at once, into account by itself.

/** A step's name without what it found, or how busy the computer was: the same in every run. */
export const stepKey = (text) => text
	.replace(/\s*\(computer \d+% busy\).*$/, '')
	.replace(/: (?:pass|fail|warn|skip|rms [\d.]+|\d+(?: plays)?)$/, '');

/**
 * A run of `suites` over `entries`, planned from `history` ({steps: {name: {suite, seconds}}, pace: {suite: number}}). `planned` ({suite: [step names]}) names the steps of the suites that can say
 * beforehand what they will do: those are the run's, and one never timed is taken to last as the others of its suite do. Times are milliseconds since the run began, or any one clock's.
 */
export function forecast({ history, suites, entries, allEntries, include = () => true, planned = {} }) {
	const steps = { ...history.steps };
	// (a step that names a game which was not chosen is not part of this run)
	const chosen = (key) => {
		const named = allEntries.filter((id) => new RegExp(`(^|[\\s/])${id}($|[\\s/:])`).test(key));
		return !named.length || named.some((id) => entries.includes(id));
	};
	const left = new Map(Object.entries(steps).filter(([key, step]) => suites.includes(step.suite) && (step.suite === 'boot' || chosen(key)) && include(key)
		&& (!planned[step.suite] || key === `${step.suite} done`)));
	for (const [suite, names] of Object.entries(planned)) {
		if (suites.includes(suite)) for (const key of names) left.set(key, { suite, seconds: history.steps[key]?.seconds ?? null });
	}
	const never = suites.filter((suite) => ![...left.values()].some((step) => step.suite === suite));
	// (how long a step of a suite takes where its own time is not known: as its others took in the runs before, and with none of those, as those done in this one)
	const mean = (from, suite) => {
		const taken = Object.entries(from).filter(([key, step]) => step.suite === suite && key !== `${suite} done`).map(([, step]) => step.seconds);
		return taken.length ? taken.reduce((sum, seconds) => sum + seconds, 0) / taken.length : null;
	};
	const guess = (suite) => mean(history.steps, suite) ?? mean(steps, suite);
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
			const expected = left.get(key)?.seconds ?? (left.has(key) ? guess(suite) : null) ?? seconds ?? 0;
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
			const untimed = new Set(never), guessed = new Map();
			for (const step of left.values()) {
				if (step.seconds === null && !guessed.has(step.suite)) guessed.set(step.suite, guess(step.suite));
				const taken = step.seconds ?? guessed.get(step.suite);
				if (taken === null) {
					untimed.add(step.suite);
					continue;
				}
				seconds += taken * pace(step.suite);
				expected += taken;
				if (step.suite === current) own += taken * pace(step.suite);
			}
			// (the step that runs now is partly done: that much comes off its suite's part)
			seconds -= Math.min(own, inStep(now));
			const rounded = Math.round(seconds);
			return { percent: Math.round((100 * done) / (done + expected || 1)), left: rounded, eta: now + rounded * 1000, untimed: [...untimed], waiting };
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
