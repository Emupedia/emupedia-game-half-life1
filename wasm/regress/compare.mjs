// What two builds did, compared: the entities of a map (from savefile.mjs) field by field within tolerances, and lists of names.

// fields that move with the order in which things think, with the phase of an animation, or with where a build keeps its memory, and `chain`, the list a search leaves on what it found (walked at once)
const IGNORED = /time|^nextthink$|^ltime$|finished|^frame$|^controller$|^blending$|^team$|^chain$|EventCheck|flNext|flLast|flWait|flStart|flDie|flStop|SuitUpdate/i;

const TOLERANCES = [
	[/origin|absmin|absmax|view_ofs|vecFinalDest|vecPosition|HackedGunPos/i, 2],
	[/^health$|max_health|armorvalue/i, 1],
	[/angle|yaw|pitch/i, 2, 360],
	[/velocity/i, 8]
];

// the player's idle pose is picked at random as it spawns (CBasePlayer::Spawn, LookupActivity), and its animation is restarted, which sets these, only if the pick was not the standing pose already
const PLAYER_ANIMATION = /^(framerate|m_flFrameRate|m_fSequenceLoops)$/;

function same(name, a, b) {
	if (typeof a === 'number' && typeof b === 'number') {
		const [, allowed, turn] = TOLERANCES.find(([pattern]) => pattern.test(name)) ?? [null, Math.max(0.01, 0.001 * Math.max(Math.abs(a), Math.abs(b)))];
		let apart = Math.abs(a - b);
		if (turn) apart = Math.min(apart % turn, turn - (apart % turn));
		return apart <= allowed;
	}
	if (Array.isArray(a) || Array.isArray(b)) {
		const x = [a ?? []].flat(), y = [b ?? []].flat();
		return Array.from({ length: Math.max(x.length, y.length) }).every((_, i) => same(name, x[i] ?? 0, y[i] ?? 0));
	}
	return a === b;
}

// a field that is not written is all zeros
const absentLike = (other) => (typeof other === 'string' ? '' : Array.isArray(other) ? other.map(() => 0) : 0);

function fieldDiffs(base, own) {
	const names = new Set([...Object.keys(base.fields), ...Object.keys(own.fields)]);
	const diffs = [];
	for (const field of names) {
		if (IGNORED.test(field) || (base.classname === 'player' && PLAYER_ANIMATION.test(field))) continue;
		const a = base.fields[field] ?? absentLike(own.fields[field]), b = own.fields[field] ?? absentLike(base.fields[field]);
		if (!same(field, a, b)) diffs.push({ kind: 'field', key: `${base.classname}#${base.index}.${field}`, classname: base.classname, field, base: a, own: b });
	}
	return diffs;
}

const distance = (a, b) => Math.hypot(...[0, 1, 2].map((i) => (a.fields.origin?.[i] ?? 0) - (b.fields.origin?.[i] ?? 0)));

/** The differences between two lists of entities: {kind: 'missing' | 'added' | 'field', key, classname, field, base, own}. Entities of a class are paired by their number, and the rest by where they are. */
export function compareStates(base, own) {
	const left = new Set(own), pairs = new Map();
	for (const entity of base) {
		const match = own.find((other) => left.has(other) && other.index === entity.index && other.classname === entity.classname);
		if (match) { pairs.set(entity, match); left.delete(match); }
	}
	for (const entity of base.filter((e) => !pairs.has(e))) {
		const near = [...left].filter((other) => other.classname === entity.classname).sort((a, b) => distance(entity, a) - distance(entity, b))[0];
		if (near) { pairs.set(entity, near); left.delete(near); }
	}
	const lone = (kind) => (entity) => ({ kind, key: `${entity.classname}#${entity.index}`, classname: entity.classname });
	return [
		...base.flatMap((entity) => (pairs.has(entity) ? fieldDiffs(entity, pairs.get(entity)) : [])),
		...base.filter((e) => !pairs.has(e)).map(lone('missing')),
		...[...left].map(lone('added'))
	];
}

// (by class and not by entity: which monster chance strikes differs from run to run, and a thing that comes and goes has a new number each time)
const noiseKey = (diff) => `${diff.kind} ${diff.classname} ${diff.field ?? ''}`;

/** Differences without those that the baseline also has against itself (`noise`), and how many were set aside. */
export function withoutNoise(diffs, noise) {
	const known = new Set(noise.map(noiseKey));
	const changes = diffs.filter((diff) => !known.has(noiseKey(diff)));
	return { changes, noise: diffs.length - changes.length };
}

const short = (value) => (typeof value === 'number' && !Number.isInteger(value) ? value.toFixed(1) : Array.isArray(value) ? `[${value.slice(0, 8).map(short).join(' ')}]` : String(value));

const LOADS = { unloaded: 'no longer loaded', loaded: 'newly loaded', gone: 'removed', new: 'added' };

/** What a difference is about, without which entity or name: `monster_barney.sequence`, `textures no longer loaded`, `missing squidspit`. */
export const kindOf = (diff) => (diff.kind === 'field' ? `${diff.classname}.${diff.field}` : LOADS[diff.kind] ? `${diff.classname}s ${LOADS[diff.kind]}` : `${diff.kind} ${diff.classname}`);

/** What one build has and the other does not, a difference for each name: {kind, classname: what it is, field: its name}. `kinds` names what is gone and what is new. */
export function resourceDiffs(what, base, own, [lost, gained] = ['unloaded', 'loaded']) {
	const { added, removed } = compareSets(base, own);
	const diff = (kind) => (name) => ({ kind, key: `${what} ${name}`, classname: what, field: name });
	return [...removed.map(diff(lost)), ...added.map(diff(gained))];
}

/** The differences in one line: each class and field once, how often, and one example. */
export function summarise(diffs, most = 8) {
	const groups = new Map();
	for (const diff of diffs) {
		const name = kindOf(diff);
		if (!groups.has(name)) groups.set(name, []);
		groups.get(name).push(diff);
	}
	const example = (list) => {
		if (list[0].kind === 'field') return ` (${short(list[0].base)}→${short(list[0].own)})`;
		if (!LOADS[list[0].kind]) return '';
		return ` (${list.slice(0, 4).map((diff) => diff.field).join(' ')}${list.length > 4 ? ' …' : ''})`;
	};
	const parts = [...groups].map(([name, list]) => `${name}${list.length > 1 ? ` ×${list.length}` : ''}${example(list)}`);
	return parts.slice(0, most).join(', ') + (parts.length > most ? `, and ${parts.length - most} more` : '');
}

/** What the second list of names has that the first has not, and the other way round. */
export function compareSets(base, own) {
	const a = new Set(base), b = new Set(own);
	return { added: [...b].filter((x) => !a.has(x)).sort(), removed: [...a].filter((x) => !b.has(x)).sort() };
}
