// What the harness's suites share: the engine scripts' common lines, the reading of what a script printed, and the running of one visit in a browser that may have to be started again.

import fs from 'node:fs';
import path from 'node:path';
import { openBrowser } from './browser.mjs';
import { kindOf, withoutNoise } from './compare.mjs';
import { applyExpected } from './expected.mjs';
import { NEW_MAP, randomSlots } from './random.mjs';

export const waits = (n) => Array(n).fill('wait');
// a `map` or a `load` typed while a game runs has the console down for the load, and under the harness's held clock its backdrop takes many seconds to slide away
export const CONSOLE_AWAY = 'scr_conspeed 10000000';
export const complaint = (line) => /error|could ?n.t|could not|missing|not found|failed|Host_|warning|Assert/i.test(line);
export const serious = (line) => /Host_Error|Sys_Error|Aborted|out of memory|bad edict|Error:|could not load|failed to load/i.test(line);

// a map, and a saved game, take frames to come up before anything can be done with them
export const COMING = 60;

/** The start of a script that begins a game: the entry's own map is let come up first, and from then every frame is the same length. (`pause` turns the pause on and off: there is no unpause.)
 *  `early`: the frames that this build is ahead of the baseline after `map` (ahead, below). */
export const settle = (map, early = 0) => [...waits(100), 'host_framerate 0.05', 'sv_cheats 1', CONSOLE_AWAY, NEW_MAP, `map ${map}`, ...waits(COMING - early)];

// frames after `map` at which there is a player to give god mode to
const SPAWNED = 15;

/** `settle`, with god mode on as soon as the map's player is there: who is shot while a map comes up is chance, and a dead player cannot be saved. */
export function unhurt(map, early = 0) {
	const lines = settle(map, early);
	lines.splice(lines.length - (COMING - early) + SPAWNED - early, 0, 'god');
	return lines;
}

/** The script that loads a saved game (`given`) and saves what came of it (`again`). A load brings a map up as `map` does: `early` is as for `settle`. */
export const reloaded = (given, again, early = 0) => ['pause', CONSOLE_AWAY, NEW_MAP, `load ${given}`, ...waits(COMING - early), `save ${again}`, ...waits(5), 'pause'];

/** The end of a script that goes over a level change and lets the next map, which comes up as `map`'s does, run a while. */
export const changed = (to, landmark, early = 0) => [NEW_MAP, `changelevel2 ${to} ${landmark}`, ...waits(COMING + 30 - early)];

/** The frames by which a build's maps are ahead of the baseline's (--lead=<build>:<frames>): an engine that has run more game time by the time a map is up stands that much further at every step of a
 *  script, and is made to wait that much less each time one comes up. A deathmatch map is given its time to settle before anyone joins, which is not a matter of frames. */
export const ahead = (lead, build, entry) => (entry === 'hldm' ? 0 : lead?.[build.name] ?? 0);

// A game may be played through several maps, one after another (--per-game): most of a run's time is the start of the game. The first play starts it; each next one goes on in the game that is up, which
// is paused as the last left it. Both builds play the same maps in the same order. A thing that shows so is looked at again in games of its own, as one map a game does.

/** A script that a fresh start runs, as a game that is up runs it: unpaused, and with no wait for the game to come up. */
export const carriedOn = (lines) => ['pause', ...lines.slice(lines.findIndex((line) => line !== 'wait'))];

/** A game in `session` that plays one script after another; what it said since a play began is session.news(). spoil() has the next play start a game again. */
export function sharedGame(session, url, id) {
	let up = false;
	return {
		async play(lines) {
			if (!up) await session.start(url, id, { lines });
			else {
				await session.news();
				await session.script(carriedOn(lines), { timeout: 180000 });
			}
			up = true;
		},
		spoil() { up = false; }
	};
}

/** [entry, map] pairs (or [entry, thing]), in the order given, as chunks of one game each: {id, maps}, `size` of them at the most and of one entry. */
export function chunksOf(jobs, size) {
	const chunks = [];
	for (const [id, map] of jobs) {
		const last = chunks.at(-1);
		if (last?.id === id && last.maps.length < size) last.maps.push(map);
		else chunks.push({ id, maps: [map] });
	}
	return chunks;
}

// what a result says differs, each thing once (a figure, such as the memory, need not be the same twice to be the same thing)
const saidBy = (result) => {
	const said = [...kindsOf(result.diffs ?? []), ...(result.also ?? []), ...(result.pictures ?? []).map(([side]) => `the picture ${side} differs`)];
	return said.length || result.status === 'pass' ? said : ['it stopped'];
};

/** What a shared game has to say of a thing it has nothing to compare for, from the baseline's (`base`) and the build's (`own`) turn at it: what stopped it, or that neither came so far. */
export function unplayed(base, own) {
	const real = [base, own].find((each) => each.error && !each.missed), missed = !real && Boolean(base.missed || own.missed);
	return { status: 'fail', detail: real?.error ?? (missed ? 'the shared game did not come to it' : 'does not arrive'), missed };
}

/** The results of games of their own (`fresh`), each with what showed only in a game that had played other maps (`shared`): a thing that did is said, and the result is not let pass. */
export const withShared = (fresh, shared) => fresh.map((result) => {
	const other = shared.find((each) => each.name === result.name && each.build === result.build);
	if (!other || other.missed) return result;
	const alike = (what) => what.replace(/\d+/g, '#'), here = new Set([...saidBy(result), ...(result.chance ?? [])].map(alike)); // (chance: what the fresh game set aside differs by the seed in any game)
	const only = [...new Map(saidBy(other).map((what) => [alike(what), what])).values()].filter((what) => !here.has(alike(what)));
	if (!only.length) return result;
	const note = `only in a game that had played other maps: ${only.join(', ')}`;
	return { ...result, status: result.status === 'pass' ? 'warn' : result.status, detail: [result.detail, note].filter(Boolean).join('; ') };
});

/** Whether a thing is one of those asked for: all of them without `only`, a regular expression. */
export function picker(only) {
	const wanted = only && new RegExp(only);
	return (name) => !wanted || wanted.test(name);
}

/** Lines that print `command`'s output between two marks. */
export const marked = (name, command) => [`echo regress-${name}`, command, `echo regress-${name}-end`];
export function between(lines, name) {
	const from = lines.findIndex((line) => line.trim().endsWith(`regress-${name}`)), to = lines.findIndex((line) => line.trim().endsWith(`regress-${name}-end`));
	return from < 0 || to < 0 ? [] : lines.slice(from + 1, to);
}

/** Whether the expected differences do not explain all of these: only then is it worth the time to see whether the baseline repeats them. */
export const unexplained = (ctx, suite, name, diffs) => diffs.length > 0 && applyExpected([{ suite, name, build: '', status: 'fail', diffs }], ctx.expected ?? [])[0].status !== 'expected';

// the engine seeds its random numbers from the clock, which the harness holds: the baseline again with other seeds (and at last with the same one, for what is not the same twice at all) shows what
// comes out differently by chance alone (a monster's choice of idle animation, where a cockroach runs), and that is set aside. A build that draws one random number more than another differs in just these
export const CHANCE = [1, 2, 3, 4, 0];

// A difference that every seed of the baseline failed to explain is the builds', not chance: met again to the letter (an intended change shows on every map), it needs no more replays. It stays a
// difference. A creature's is not taken so, since what a creature does is what chance decides most.
const likeness = (diff) => JSON.stringify([diff.kind, diff.classname, diff.field, diff.base, diff.own]);
const proven = (ctx, diff) => Boolean(ctx.proven?.has(likeness(diff)));
export function prove(ctx, diffs) {
	ctx.proven ??= new Set();
	for (const diff of diffs) if (!/^monster_/.test(diff.classname)) ctx.proven.add(likeness(diff));
}

/** Whether another replay is worth its time: something left that is not proven already, with nothing shown yet or some of it not a creature's (the whole run judges those, analyze.mjs likelyChance). */
export function stillOpen(ctx, suite, name, left, replays) {
	const open = left.filter((diff) => !proven(ctx, diff));
	return unexplained(ctx, suite, name, open) && (!replays || open.some((diff) => !/^monster_/.test(diff.classname)));
}

/** Whether these results hold a failure that a kept visit of the baseline should be checked for: any that is not expected and not made of proven differences alone. */
export const doubtful = (ctx, results) => applyExpected(results, ctx.expected ?? []).some((result) => result.status === 'fail' && (!result.diffs?.length || Boolean(result.also?.length) || result.diffs.some((diff) => !proven(ctx, diff))));

/** Each kind of difference once. */
export const kindsOf = (diffs) => [...new Set(diffs.map(kindOf))];

/** The differences that chance does not explain: `again(seed)` answers the baseline's own differences with that seed, asked for only as long as something is left to explain. */
export async function beyondChance(ctx, suite, name, diffs, again) {
	let left = diffs, chance = [], made = 0;
	for (const [replays, seed] of CHANCE.entries()) {
		if (!stillOpen(ctx, suite, name, left, replays)) break;
		chance = chance.concat(await again(seed));
		left = withoutNoise(diffs, chance).changes;
		made++;
	}
	if (made === CHANCE.length) prove(ctx, left);
	return { changes: left, noise: diffs.length - left.length, seen: kindsOf(chance) };
}

/** The differences of names loaded (kinds 'unloaded' and 'loaded') that another replay of both builds shows again: what one seed alone decides (which variant of a sound, who speaks up) drops out. */
export function steady(diffs, base, own) {
	const a = new Set(base), b = new Set(own);
	return diffs.filter(({ kind, field }) => (kind === 'unloaded' ? a.has(field) && !b.has(field) : b.has(field) && !a.has(field)));
}

let saves = 0;
/** A name for a saved game that no other has had: a browser keeps what was saved before, and a save that was refused would leave the old file to be read as the new one. */
export const saveName = (prefix) => `${prefix}${++saves}`;

/** The engine refuses to save a dead player, or a game that is not up: said, and nothing written. */
export function requireSaves(lines) {
	const refused = lines.find((line) => /Can't save/i.test(line));
	if (refused) throw new Error(`the game could not save: ${refused.trim()}`);
}

// what the game itself did to stop a visit (a level change it cannot make, a player who died on arriving), which is not a fault of the browser or the harness and will come out the same again
export const ofTheGame = (error) => /^(the engine ended the game|the game could not save)/.test(error.message);

/** `work`'s answer as {got}, or {error} where the game itself stopped it. */
export async function attempted(work) {
	try {
		return { got: await work() };
	} catch (error) {
		if (!ofTheGame(error)) throw error;
		return { error: error.message };
	}
}

/** What to say of a thing that stopped the baseline (`base`), the build (`own`) or both: the same end in both is the game data's or the script's, and no change. */
export function stopped(base, own) {
	if (base && own) return base === own ? { status: 'skip', detail: `in both builds ${own}` } : { status: 'fail', detail: `${own} (the baseline: ${base})` };
	return own ? { status: 'fail', detail: own } : { status: 'warn', detail: `only in the baseline: ${base}` };
}

/** A saved game that does not load leaves the running game as it was, which must not be taken for the loaded one. */
export function requireLoad(lines, map) {
	if (!lines.some((line) => new RegExp(`Loading game from save/${map}\\.HL1`, 'i').test(line))) throw new Error(`the saved game of ${map} did not load`);
}

/** One browser a build (and renderer and seed), made when first needed, started again after a failure, and all closed together. */
export function browsers(options = {}) {
	const open = new Map();
	const drop = async (key) => { const session = open.get(key); open.delete(key); await session?.close(); };
	return {
		/** Runs `work` with the build's browser; once more in a new browser before a failure counts. */
		async use(build, work, extra = {}) {
			const key = `${build.name} ${extra.renderer ?? ''} ${extra.seed ?? 0}`;
			for (let go = 0; ; go++) {
				try {
					// (the run's own random numbers, random.mjs)
					build.slots ??= randomSlots(fs.readFileSync(path.join(build.site, 'xash3d', 'xash.wasm')));
					if (!open.has(key)) open.set(key, await openBrowser({ virtual: true, args: ['-nosound'], slots: build.slots, ...options, ...extra }));
					const session = open.get(key);
					const result = await work(session);
					// (a game left running takes the processor from the next one; a browser made for one replay holds a copy of the game data, so it goes)
					if (extra.seed) await drop(key);
					else await session.idle();
					return result;
				} catch (error) {
					await drop(key);
					if (go || ofTheGame(error)) throw error;
				}
			}
		},
		async close() { for (const key of [...open.keys()]) await drop(key); }
	};
}

// a record that is cut short (a run stopped while writing it) or made for other builds is no record
function record(file, fingerprint) {
	try {
		const kept = JSON.parse(fs.readFileSync(file, 'utf8'));
		return kept.fingerprint === fingerprint ? kept.results : null;
	} catch {
		return null;
	}
}

/** `work(item, mine)` for every item, `workers` at once, each worker with what `own()` made for it (its browsers), which is closed when the worker has no more. An item that throws stops no other:
 * the first error is thrown once all are done. */
export async function atOnce(items, workers, own, work) {
	const queue = items.map((item) => [item]); // (each in a list of its own: an item may be anything, undefined too)
	let failed;
	await Promise.all(Array.from({ length: Math.min(workers, queue.length) }, async () => {
		const mine = own();
		try {
			for (let next; (next = queue.shift());) {
				try {
					await work(next[0], mine);
				} catch (error) {
					failed ??= error;
				}
			}
		} finally {
			await mine.close();
		}
	}));
	if (failed) throw failed;
}

/** The results of one thing, from its record when the run goes on where it stopped, and otherwise made and recorded. One that could not be done is not recorded: a run that goes on tries it again.
 * Answers whether they came from the record. */
export async function recorded(ctx, suite, name, make) {
	const file = path.join(ctx.out, 'records', suite, `${name.replace(/[^\w.-]+/g, '_')}.json`);
	let results = ctx.resume ? record(file, ctx.fingerprint) : null;
	const reused = Boolean(results);
	if (!results) {
		try {
			results = await make();
			fs.mkdirSync(path.dirname(file), { recursive: true });
			fs.writeFileSync(`${file}.part`, JSON.stringify({ fingerprint: ctx.fingerprint, results }));
			fs.renameSync(`${file}.part`, file);
		} catch (error) { // (a thing that cannot be done is a result, and the run goes on)
			results = ctx.candidates.map((build) => ({ suite, name, build: build.name, status: 'fail', detail: error.message.slice(0, 300) }));
		}
	}
	results.forEach((result) => ctx.add(result));
	return reused;
}

/** What `play(session, game, item, i)` made of each item, all in one game of the build's (sharedGame): {got}, or {error} where something stopped it. A fault that is not the game's ends the game's turn:
 * the items left are looked at in games of their own. */
export function playedThrough(pool, build, url, id, items, play, extra = {}) {
	return pool.use(build, async (session) => {
		const game = sharedGame(session, url, id), all = [];
		for (const [i, item] of items.entries()) {
			try {
				all.push({ got: await play(session, game, item, i) });
			} catch (error) {
				game.spoil();
				all.push({ error: error.message });
				if (!ofTheGame(error)) break;
			}
		}
		while (all.length < items.length) all.push({ error: 'the shared game did not come to it', missed: true });
		return all;
	}, extra);
}
