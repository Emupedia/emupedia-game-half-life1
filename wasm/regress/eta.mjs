// The regression run's estimate of its own time. How long each step took is kept (timings.json, in the engine's work folder), and a run is planned from the last times of the steps it will do. While it
// runs, what is left goes at the pace of the steps done, which takes a slower computer into account by itself.

/** A step's name without what it found, or how busy the computer was: the same in every run. */
export const stepKey = (text) => text
	.replace(/\s*\(computer \d+% busy\).*$/, '')
	.replace(/: (?:pass|fail|warn|skip|rms [\d.]+|\d+(?: plays)?)$/, '');

// (a step made another way has times of its own, by a mark after its name: ' [kept]' where its visit to the baseline is kept from an earlier run, which takes about half as long, ' [shared]' for a map
// played in a game with others)
const KEPT = ' [kept]';
const suffixOf = (name) => / \[\w+\]$/.exec(name)?.[0] ?? '';
const gameOf = (key) => /^\S+ ([^/\s]+)\//.exec(key)?.[1];

/**
 * A run of `suites` over `entries`, planned from `history` ({steps: {name: {suite, seconds}}, pace: {suite: number}}). Times are milliseconds since the run began, or any one clock's.
 * `planned` ({suite: [step name, or {key, kept}]}) names the steps of the suites that can say beforehand what they will do: those are the run's. One never timed is taken to last as the
 * others of its game and suite do. `parallel` ({suite: n}) says which suites have n steps at work at once.
 */
export function forecast({ history, suites, entries, allEntries, include = () => true, planned = {}, parallel = {} }) {
	const steps = { ...history.steps };
	// (a step that names a game which was not chosen is not part of this run)
	const chosen = (key) => {
		const named = allEntries.filter((id) => new RegExp(`(^|[\\s/])${id}($|[\\s/:])`).test(key));
		return !named.length || named.some((id) => entries.includes(id));
	};
	const left = new Map(Object.entries(steps).filter(([key, step]) => !suffixOf(key) && suites.includes(step.suite) && (step.suite === 'boot' || chosen(key)) && include(key)
		&& (!planned[step.suite] || key === `${step.suite} done`)).map(([key, step]) => [key, { suite: step.suite, seconds: step.seconds, name: key }]));
	for (const [suite, listed] of Object.entries(planned)) {
		if (!suites.includes(suite)) continue;
		for (const step of listed) {
			const { key, kept, variant } = typeof step === 'string' ? { key: step } : step;
			const name = `${key}${variant ? ` [${variant}]` : kept ? KEPT : ''}`;
			left.set(key, { suite, seconds: history.steps[name]?.seconds ?? null, name });
		}
	}
	const never = suites.filter((suite) => ![...left.values()].some((step) => step.suite === suite));
	// how long a step takes where its own time is not known: as the others of its suite took in the runs before (those of its game where there are any, and visited as it will be), and with none
	// of those, as those done in this run
	const mean = (list) => (list.length ? list.reduce((sum, [, step]) => sum + step.seconds, 0) / list.length : null);
	const guess = ({ suite, name }) => {
		for (const from of [history.steps, steps]) {
			const timed = Object.entries(from).filter(([key, step]) => step.suite === suite && key !== `${suite} done`);
			const alike = timed.filter(([key]) => suffixOf(key) === suffixOf(name));
			const taken = mean(alike.filter(([key]) => gameOf(key) === gameOf(name))) ?? mean(alike) ?? mean(timed);
			if (taken !== null) return taken;
		}
		return null;
	};
	const stats = {}, together = { expected: 0, actual: 0 }, partly = new Map();
	let current = null, mark = 0, waited = 0, waiting = null, since = 0, done = 0;
	// (seconds of the run for each second of a step as it was timed. For steps one at a time it is the run's own time. For steps at once it is each one's own, shared among those at work: as the steps of
	// its game and suite have gone once a few are done, as its suite has before that, and for a suite not begun, as all that is done at once has)
	const pace = (suite, remaining, game) => {
		const at = parallel[suite] ?? 1;
		if (at > 1) {
			const own = stats[`${suite}/${game}`]?.steps >= 3 ? stats[`${suite}/${game}`] : stats[suite] ?? together;
			return (own?.expected ? own.actual / own.expected : 1) / Math.max(1, Math.min(at, remaining));
		}
		return stats[suite]?.expected ? stats[suite].wall / stats[suite].expected : history.pace[suite] ?? 1;
	};
	const inStep = (now) => Math.max(0, now - mark - waited - (waiting ? now - since : 0)) / 1000;
	return {
		enter(suite, now) {
			current = suite;
			mark = now;
			waited = 0;
		},
		/** A step that is at work says how far it is (`fraction`, 0 to 1), and where it knows that too, how many seconds it has left. */
		part(text, fraction, now, seconds) {
			partly.set(stepKey(text), { fraction, seconds, at: now });
		},
		/** A step is done, which took `seconds` of its own (its waiting left out); null for one taken from an earlier record, which says nothing of how long it takes. */
		done(text, seconds, now) {
			const key = stepKey(text), suite = current ?? 'setup', step = left.get(key);
			const expected = step?.seconds ?? (step ? guess(step) : null) ?? seconds ?? 0;
			if (seconds !== null) {
				const game = gameOf(key);
				for (const name of game ? [suite, `${suite}/${game}`] : [suite]) {
					const s = (stats[name] ??= { wall: 0, expected: 0, actual: 0, steps: 0 });
					s.wall += name === suite ? inStep(now) : 0;
					s.expected += expected;
					s.actual += seconds;
					s.steps++;
				}
				if (parallel[suite] > 1) {
					together.expected += expected;
					together.actual += seconds;
				}
				steps[step?.name ?? key] = { suite, seconds };
			}
			done += expected;
			left.delete(key);
			partly.delete(key);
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
			// (`gone` is what is done of the steps still at work, and counts with the steps done; `atWork` is what the current suite has left to do, as timed before)
			let seconds = 0, expected = 0, own = 0, said = 0, gone = 0, atWork = 0;
			const untimed = new Set(never), remaining = {};
			for (const step of left.values()) remaining[step.suite] = (remaining[step.suite] ?? 0) + 1;
			for (const [key, step] of left) {
				const part = partly.get(key), taken = step.seconds ?? guess(step), fraction = part?.fraction ?? 0;
				if (part?.seconds !== undefined) { // (the step itself knows best, and its time has gone on since it said)
					const rest = Math.max(0, part.seconds - (now - part.at) / 1000);
					seconds += rest;
					gone += (taken ?? 0) * fraction;
					expected += taken === null ? rest : taken * (1 - fraction);
					said++;
					continue;
				}
				if (taken === null) {
					untimed.add(step.suite);
					continue;
				}
				const takes = taken * pace(step.suite, remaining[step.suite], gameOf(step.name)) * (1 - fraction);
				seconds += takes;
				gone += taken * fraction;
				expected += taken * (1 - fraction);
				if (part) said++;
				else if (step.suite === current) {
					own += takes;
					atWork += taken;
				}
			}
			// (the step that runs now is partly done: that much comes off its suite's part, where it has not said itself how far it is)
			if (!said && own) {
				const spent = Math.min(own, inStep(now));
				seconds -= spent;
				gone += atWork * (spent / own);
				expected -= atWork * (spent / own);
			}
			const rounded = Math.round(seconds);
			return { percent: Math.round((100 * (done + gone)) / (done + gone + expected || 1)), left: rounded, eta: now + rounded * 1000, untimed: [...untimed], waiting };
		},
		/** What to keep for the next run: every step's latest time, and each suite's pace against those. */
		history: () => ({
			steps,
			pace: { ...history.pace, ...Object.fromEntries(Object.entries(stats).filter(([name, s]) => s.actual && !name.includes('/')).map(([suite, s]) => [suite, +(s.wall / s.actual).toFixed(3)])) }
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
