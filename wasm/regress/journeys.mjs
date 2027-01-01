// What the player does, the same in each build: every level change the maps define, taken with weapons in hand, and moving about and shooting. Positions are compared as the console says them, and states as
// the saved games hold them.

import fs from 'node:fs';
import path from 'node:path';
import { GAMES } from '../web/games.js';
import { readZip } from '../web/zip.js';
import { sleep } from './browser.mjs';
import { entitiesOfBsp, transitionsOf } from './bsp.mjs';
import { compareStates, summarise } from './compare.mjs';
import { decodeSave } from './savefile.mjs';
import { ownArchives } from './suites.mjs';
import { confirmed } from './cache.mjs';
import { ahead, atOnce, attempted, beyondChance, browsers, changed, chunksOf, doubtful, kindsOf, playedThrough, recorded, requireSaves, saveName, settle, stillOpen, stopped, unhurt, waits, withShared } from './scripts.mjs';

/** The entities of the maps that each entry's own archives hold, by entry and map. */
async function entryLevels(data, ids) {
	const levels = {};
	for (const game of GAMES.filter((g) => ids.includes(g.id))) {
		const maps = new Map();
		for (const file of ownArchives(game)) {
			for (const entry of await readZip(new Uint8Array(fs.readFileSync(path.join(data, file.url))))) {
				const map = /(?:^|\/)maps\/([^/]+)\.bsp$/i.exec(file.into + entry.path)?.[1].toLowerCase();
				if (map) maps.set(map, entitiesOfBsp(entry.bytes));
			}
		}
		levels[game.id] = maps;
	}
	return levels;
}

/** Runs a script in a fresh game and answers what it printed and the saved game it made. */
const run = (pool, ctx, build, id, script, prefix, seed = 0) => pool.use(build, async (session) => {
	const name = saveName(prefix);
	await session.start(ctx.url(build), id, { lines: [...script, `save ${name}`, ...waits(5), 'viewpos', 'pause'] });
	await sleep(500);
	const lines = await session.log();
	requireSaves(lines);
	const save = await session.read(`/rodir/${session.folder}/save/${name}.sav`);
	if (!save) throw new Error('no saved game');
	return { lines, maps: decodeSave(save) };
}, { seed });

/** Where the player was each time `viewpos` was asked: {org, view}. It prints a line of the place and a line of the angles. */
export const places = (lines) => lines.flatMap((line, i) => {
	const numbers = (name, text) => new RegExp(`${name} \\(([^)]*)\\)`).exec(text ?? '')?.[1].trim().split(/[\s,]+/).map(Number);
	const org = numbers('org', line), view = numbers('ang', lines[i + 1]);
	return org && view ? [{ org, view }] : [];
});

const state = (diffs, suite, name, build, chance) => ({ suite, name, build: build.name, status: diffs.length ? 'fail' : 'pass', detail: summarise(diffs), diffs, chance });

// the level change itself: the first map come up, weapons in hand, and over to the next
const crossingScript = (ctx, build, id, { from, to, landmark }) => {
	const early = ahead(ctx.lead, build, id);
	return [...unhurt(from, early), 'impulse 101', ...waits(10), ...changed(to, landmark, early)];
};
const arrivedIn = (lines, maps, to) => (lines.some((line) => new RegExp(`Spawn Server: ${to}\\b`, 'i').test(line)) ? maps.get(to) : undefined);

async function crossing(ctx, pool, id, edge, name) {
	const { from, to, landmark } = edge;
	const arrive = (build, seed) => attempted(async () => {
		const made = await run(pool, ctx, build, id, crossingScript(ctx, build, id, edge), 'journey', seed);
		return arrivedIn(made.lines, made.maps, to);
	});
	const result = (build, rest) => ({ suite: 'transitions', name, build: build.name, ...rest });
	// (the baseline's arrivals are kept from run to run)
	const keptArrival = (seed) => ctx.baselineVisit(`transitions ${name} ${seed ?? 'own'}`, () => arrive(ctx.baseline, seed));
	const { value: base, kept } = await keptArrival();
	const results = [];
	for (const build of ctx.candidates) {
		if (base.error) {
			results.push(result(build, stopped(base.error, (await arrive(build)).error)));
			continue;
		}
		if (!base.got) {
			results.push(result(build, { status: 'skip', detail: 'the baseline does not arrive' }));
			continue;
		}
		const own = await arrive(build);
		if (!own.got) {
			results.push(result(build, own.error ? stopped(null, own.error) : { status: 'fail', detail: 'does not arrive' }));
			continue;
		}
		const { changes: diffs, seen } = await beyondChance(ctx, 'transitions', name, compareStates(base.got, own.got), async (seed) => {
			const { value: again } = await keptArrival(seed);
			return again.got ? compareStates(base.got, again.got) : [];
		});
		results.push(state(diffs, 'transitions', name, build, seen));
	}
	// (a difference from what was kept of the baseline, and a few others besides, are believed only if the baseline still answers what was kept)
	if (kept && (ctx.sampled(name) || doubtful(ctx, results))) {
		const differences = async (a, b) => {
			if (a.error !== b.error || !a.got !== !b.got) return [`arrival ${a.error ?? b.error ?? 'at all'}`];
			return a.got ? kindsOf(compareStates(a.got, b.got)) : [];
		};
		if (!await confirmed(base, () => arrive(ctx.baseline), differences)) {
			ctx.forget(`transitions ${name}`);
			return crossing(ctx, pool, id, { from, to, landmark }, name);
		}
	}
	return results;
}

/** The level changes a run takes, by entry, each with the name it is reported by. */
async function crossings(ctx) {
	const levels = await entryLevels(ctx.data, ctx.entries);
	return ctx.entries.map((id) => {
		const edges = transitionsOf(levels[id]).filter((edge) => !edge.absent && ctx.maps[id].length);
		const chosen = ctx.quick ? edges.slice(0, 3) : edges;
		const named = chosen.map((edge) => [edge, `${id}/${edge.from} to ${edge.to} (${edge.landmark})`]).filter(([, name]) => !ctx.picks || ctx.picks(name));
		return { id, named };
	});
}
const crossingStep = (name) => `transitions ${name}`;
/** For each level change the step it will report and the visit to the baseline that it makes first: what the estimate of the run's time is made from. */
export const crossingSteps = async (ctx) => (await crossings(ctx)).flatMap(({ named }) => named.map(([, name]) => ({ key: crossingStep(name), ...(ctx.perGame > 1 ? { variant: 'shared' } : { visit: `transitions ${name} own` }) })));

// several level changes in one game a build (--per-game): the baseline takes them all, then each candidate, and where anything differs the change is looked at again in games of its own
async function crossingChunk(ctx, pool, id, named) {
	const passes = ctx.builds.length + 1, done = named.map(() => 0);
	const passed = (i) => ctx.part(crossingStep(named[i][1]), ++done[i] / passes);
	const taken = (build) => playedThrough(pool, build, ctx.url(build), id, named, async (session, game, [edge], i) => {
		const save = saveName('journey');
		await game.play([...crossingScript(ctx, build, id, edge), `save ${save}`, ...waits(5), 'viewpos', 'pause']);
		await sleep(500);
		const lines = await session.news();
		requireSaves(lines);
		const bytes = await session.read(`/rodir/${session.folder}/save/${save}.sav`);
		if (!bytes) throw new Error('no saved game');
		passed(i);
		return arrivedIn(lines, decodeSave(bytes), edge.to) ?? null;
	});
	const base = await taken(ctx.baseline), owns = [];
	for (const build of ctx.candidates) owns.push(await taken(build));

	const results = [], again = named.map(() => 0);
	for (const [i, [edge, name]] of named.entries()) {
		const shared = [];
		let open = false;
		for (const [c, build] of ctx.candidates.entries()) {
			const a = base[i], b = owns[c][i];
			if (!a.got || !b.got) { // (stopped, or not arrived: a game of its own says which)
				open = true;
				shared.push({ suite: 'transitions', name, build: build.name, status: 'fail', detail: a.error ?? b.error ?? 'does not arrive' });
				continue;
			}
			const diffs = compareStates(a.got, b.got);
			open ||= stillOpen(ctx, 'transitions', name, diffs, 0);
			shared.push(state(diffs, 'transitions', name, build, []));
		}
		const began = Date.now();
		if (open) {
			let fresh;
			try {
				fresh = await crossing(ctx, pool, id, edge, name);
			} catch (error) {
				fresh = ctx.candidates.map((build) => ({ suite: 'transitions', name, build: build.name, status: 'fail', detail: error.message.slice(0, 300) }));
			}
			// (where a game of its own has the change stopped in both, or not taken by the baseline, that the shared game stopped too says nothing more)
			results.push(...withShared(fresh, shared.filter((each) => fresh.some((own) => own.build === each.build && own.status !== 'skip'))));
		} else results.push(...shared);
		again[i] = (Date.now() - began) / 1000;
		passed(i);
	}
	return { results, again };
}

export async function transitionsSuite(ctx) {
	for (const { id, named } of await crossings(ctx)) {
		const from = ctx.results.length;
		if (ctx.perGame > 1) {
			const chunks = chunksOf(named.map((each) => [id, each]), ctx.perGame).map((chunk) => chunk.maps);
			await atOnce(chunks, ctx.workers, browsers, async (chunk, pool) => {
				const began = Date.now();
				let again = chunk.map(() => 0);
				const reused = await recorded(ctx, 'transitions', `${chunk[0][1]} and ${chunk.length - 1} after it, in one game`, async () => {
					const made = await crossingChunk(ctx, pool, id, chunk);
					again = made.again;
					return made.results;
				});
				const shared = (Date.now() - began) / 1000 - again.reduce((sum, seconds) => sum + seconds, 0);
				for (const [i, [, name]] of chunk.entries()) ctx.step(crossingStep(name), { seconds: shared / chunk.length + again[i], reused });
			});
		} else await atOnce(named, ctx.workers, browsers, async ([edge, name], pool) => {
			const began = Date.now();
			const reused = await recorded(ctx, 'transitions', name, () => crossing(ctx, pool, id, edge, name));
			ctx.step(crossingStep(name), { seconds: (Date.now() - began) / 1000, reused });
		});
		// (one level change the baseline cannot take is its own affair; none at all taken is a fault of the run)
		const got = ctx.results.slice(from);
		if (!ctx.partial && got.length && got.every((result) => result.status === 'skip')) {
			for (const build of ctx.candidates) ctx.add({ suite: 'transitions', name: `${id}: any level change`, build: build.name, status: 'fail', detail: 'the baseline arrived by none of them' });
		}
	}
}

/** Where the player was at each step, as things to compare: each step by itself, so that chance at one says nothing of another. */
export const steps = (places) => places.map((place, i) => ({ index: i, classname: `player at step ${i}`, fields: { origin: place.org, angles: place.view } }));

const step = (key, frames = 20) => [`+${key}`, ...waits(frames), `-${key}`, ...waits(10), 'viewpos'];
const MOVES = [...waits(20), 'viewpos', ...step('forward'), ...step('back'), ...step('moveleft'), ...step('moveright'), '+speed', ...step('forward'), '-speed', 'cl_yawspeed 210', ...step('left', 15), ...step('forward', 40),
	'+jump', ...waits(4), 'viewpos', '-jump', ...waits(30), 'viewpos', '+duck', ...waits(15), 'viewpos', ...step('forward'), '-duck', ...waits(15), 'viewpos'];

const WEAPONS = ['weapon_crowbar', 'weapon_9mmhandgun', 'weapon_357', 'weapon_9mmAR', 'weapon_shotgun', 'weapon_crossbow', 'weapon_rpg', 'weapon_gauss', 'weapon_egon', 'weapon_hornetgun', 'weapon_handgrenade', 'weapon_satchel', 'weapon_tripmine', 'weapon_snark'];
const fire = (weapon) => [weapon, ...waits(30), '+attack', ...waits(10), '-attack', ...waits(30), '+attack2', ...waits(5), '-attack2', ...waits(30)];
const DOWN = ['cl_pitchspeed 1800', '+lookdown', 'wait', '-lookdown', 'wait'];

// what the plays are and which of the saved entities say what came of them
const PLAYS = [
	{ name: 'moving about', id: 'hc', map: 't0a0', script: MOVES, keep: () => false },
	{ name: 'every weapon fired', id: 'hl1', map: 'c2a5', script: ['god', 'impulse 101', ...waits(20), ...WEAPONS.flatMap(fire)], keep: (e) => e.player || e.classname.startsWith('weapon_') },
	{ name: 'a grenade at the feet', id: 'hl1', map: 'c2a5', script: ['impulse 101', ...waits(20), 'weapon_handgrenade', ...waits(30), ...DOWN, '+attack', ...waits(5), '-attack', ...waits(100)], keep: (e) => e.player }
];

async function playing(ctx, pool, play) {
	const make = (build, seed) => run(pool, ctx, build, play.id, [...settle(play.map), ...play.script], 'moves', seed);
	const seen = (made) => ({ places: places(made.lines), entities: (made.maps.get(play.map) ?? []).filter(play.keep) });
	const compare = (a, b) => {
		if (!a.places.length) throw new Error('the baseline said no position');
		return [...compareStates(steps(a.places), steps(b.places)), ...compareStates(a.entities, b.entities)];
	};
	const base = seen(await make(ctx.baseline));
	const results = [];
	for (const build of ctx.candidates) {
		const { changes: diffs, noise, seen: chance } = await beyondChance(ctx, 'moves', play.name, compare(base, seen(await make(build))), async (seed) => compare(base, seen(await make(ctx.baseline, seed))));
		const made = state(diffs, 'moves', play.name, build, chance);
		results.push(noise ? { ...made, detail: [made.detail, `(${noise} set aside as chance)`].filter(Boolean).join(' ') } : made);
	}
	return results;
}

export async function movesSuite(ctx) {
	const pool = browsers();
	try {
		for (const play of PLAYS.filter((p) => ctx.entries.includes(p.id))) {
			await recorded(ctx, 'moves', play.name, () => playing(ctx, pool, play));
			ctx.step(`moves: ${play.name}`);
		}
	} finally {
		await pool.close();
	}
}
