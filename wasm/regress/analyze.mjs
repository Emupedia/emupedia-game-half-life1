// The regression harness's judgements, with nothing that needs a browser (wasm/regress.mjs runs the builds; wasm/test/regress.test.mjs tries these).

/** name=rev:<commit> (its docs/), name=work:<folder> (a build.mjs work folder, packed) or name=site:<folder> (a site as it is). */
export function parseBuild(spec) {
	const match = /^([\w.-]+)=(rev|work|site):(.+)$/.exec(spec);
	if (!match) throw new Error(`a build is name=rev:<commit>, name=work:<folder> or name=site:<folder>, not "${spec}"`);
	const [, name, kind, at] = match;
	return { name, kind, at };
}

const untimed = (line) => line.replace(/^\s*\[[^\]]*\]\s*/, '').trim();

/** A line of the engine's or the browser's log without what differs from run to run: the time, addresses and counts (a number inside a name, as in gr_pain1.wav, stays). */
export const complaintKey = (line) => untimed(line).replace(/0x[0-9a-f]+/gi, '0x#').replace(/(?<![\w./])\d+(\.\d+)?(?![\w])/g, '#');

/** The lines of `candidate` that `baseline` has no like of, each once. */
export function newComplaints(baseline, candidate) {
	const known = new Set(baseline.map(complaintKey)), found = new Map();
	for (const line of candidate) {
		const key = complaintKey(line);
		if (!known.has(key) && !found.has(key)) found.set(key, untimed(line));
	}
	return [...found.values()];
}

export function median(values) {
	const sorted = [...values].sort((a, b) => a - b), half = sorted.length >> 1;
	if (!sorted.length) return NaN;
	return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
}

// (a small seeded generator, so that the same runs give the same interval)
function random(seed) {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/**
 * The speed of a candidate against a baseline, from rounds that ran the two one after the other (round i of each). The ratio is candidate to baseline (of times, when lower is better, baseline to candidate, so that
 * more than 1 is always faster), its median over the rounds, with a 95% bootstrap interval. It fails when the whole interval is slower than the tolerance allows, passes when the whole interval is within it, and is
 * only a warning when the rounds do not say (or there are fewer than three).
 */
export function speedVerdict(baseline, candidate, { tolerance = 0.05, lowerIsBetter = false, samples = 4000, seed = 1 } = {}) {
	const rounds = Math.min(baseline.length, candidate.length);
	const ratios = Array.from({ length: rounds }, (_, i) => (lowerIsBetter ? baseline[i] / candidate[i] : candidate[i] / baseline[i])).filter(Number.isFinite);
	if (!ratios.length) return { status: 'skip', ratio: NaN, low: NaN, high: NaN, rounds: 0 };
	const next = random(seed), medians = [];
	for (let s = 0; s < samples; s++) medians.push(median(ratios.map(() => ratios[Math.floor(next() * ratios.length)])));
	medians.sort((a, b) => a - b);
	const ratio = median(ratios), low = medians[Math.floor(samples * 0.025)], high = medians[Math.floor(samples * 0.975)];
	const limit = 1 - tolerance;
	const status = ratios.length < 3 ? 'warn' : high < limit ? 'fail' : low >= limit ? 'pass' : 'warn';
	return { status, ratio, low, high, rounds: ratios.length };
}

/** Two pictures of the same view: mean is the mean difference of their brightness (0 to 255), changed the share of pixels that differ clearly. */
export const pictureVerdict = ({ mean, changed }) => (mean < 1.5 && changed < 0.01 ? 'pass' : 'fail');

/** The maps among an archive's file names (with `prefix`, the folder it unpacks into), by name. */
export function mapsIn(names, prefix = '') {
	const maps = names.map((name) => /(^|\/)maps\/([^/]+)\.bsp$/i.exec(prefix + name)?.[2].toLowerCase()).filter(Boolean);
	return [...new Set(maps)].sort();
}

// The files of the maps inside a saved game. The save is "JSAV", a version, the size of its own data, a count of names and the size of their table, then that table and that data, and then each file as
// its name (260 bytes), its length and its bytes. A map's .HL1 is its own header of six numbers, a table of the names of the fields and the fields.
function filesOfSave(save) {
	const files = [];
	for (let at = 20 + save.readInt32LE(16) + save.readInt32LE(8); at + 264 <= save.length;) {
		const name = save.toString('latin1', at, save.indexOf(0, at)), start = at + 264, end = start + save.readInt32LE(at + 260);
		if (/\.HL1$/i.test(name)) files.push({ map: name.slice(0, -4).toLowerCase(), start, end });
		at = end;
	}
	return files;
}

/** The maps whose state a saved game holds. */
export const mapsOfSave = (save) => filesOfSave(save).map((file) => file.map);

/**
 * A saved game to compare with another build's: without the map's `team`, which the game's own code sets to the address of a string (the map's "mapteams") and saves as a number, so that it differs
 * wherever the memory of two builds is laid out differently. A field is its size, the number of its name in the file's own table, and its value.
 */
export function comparableSave(save) {
	const out = Buffer.from(save);
	for (const { start, end } of filesOfSave(save)) {
		const tokens = start + 24, size = save.readInt32LE(start + 20);
		const team = save.subarray(tokens, tokens + size).toString('latin1').split('\0').indexOf('team');
		if (team < 0) continue;
		const field = Buffer.from([4, 0, team & 255, team >> 8]);
		for (let at = out.indexOf(field, tokens + size); at >= 0 && at + 8 <= end; at = out.indexOf(field, at + 8)) out.fill(0, at + 4, at + 8);
	}
	return out;
}

/** How loud what reaches the speakers is, from what was summed in each audio context by itself: their powers are added, so that a silent one takes nothing from the others. */
export function loudness(contexts) {
	const heard = contexts.filter((context) => context.samples);
	return { rms: Math.sqrt(heard.reduce((sum, context) => sum + context.squares / context.samples, 0)), peak: Math.max(0, ...heard.map((context) => context.peak)) };
}

/** What the results of one candidate come to. */
export function verdict(results) {
	const fails = results.filter((r) => r.status === 'fail'), warns = results.filter((r) => r.status === 'warn');
	const passed = results.filter((r) => r.status === 'pass').length;
	const word = fails.length ? 'not ready' : !passed && !warns.length ? 'not measured' : warns.length ? 'ready, with warnings' : 'ready';
	return { word, fails, warns, passed };
}

/** A candidate's results: its own, and those of a suite that was trying several builds at once (whose `build` names them all, with commas). */
export const resultsOf = (results, name) => results.filter((r) => r.build.split(',').includes(name));

const lasted = (seconds) => `${Math.floor(seconds / 60)} min ${Math.round(seconds % 60)} s`;

/** The report, as Markdown: the verdict of each candidate, its failures and warnings, and the other figures. */
export function report({ baseline, builds, results, seconds, notes = [] }) {
	const lines = ['# Regression report', '', `Baseline: \`${baseline}\`. Took ${lasted(seconds)}.`, ''];
	for (const build of builds.filter((name) => name !== baseline)) {
		const own = resultsOf(results, build), v = verdict(own);
		lines.push(`## ${build}: ${v.word}`, '', `${v.passed} passed, ${v.fails.length} failed, ${v.warns.length} warnings, ${own.filter((r) => r.status === 'skip').length} skipped.`, '');
		for (const r of [...v.fails, ...v.warns]) lines.push(`- ${r.status === 'fail' ? '**FAIL**' : 'warn'} ${r.suite} ${r.name}: ${r.detail ?? ''}`);
		const figures = own.filter((r) => r.status === 'info' || (r.figure && r.status === 'pass'));
		if (figures.length) lines.push('', ...figures.map((r) => `- ${r.suite} ${r.name}: ${r.detail ?? ''}`));
		lines.push('');
	}
	if (notes.length) lines.push('## Notes', '', ...notes.map((note) => `- ${note}`), '');
	return lines.join('\n');
}
