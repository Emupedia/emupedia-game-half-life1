// The tour: every map in a fresh start, the same script for each build (a fixed time step, the harness's seeded clock and no sound), and then what is there compared: the saved game's entities field by
// field, the models and textures loaded, pictures to four sides, memory, complaints, and what each build makes of the baseline's saved game of the map. Where something differs, the baseline does it all
// again, and what it does not repeat against itself is set aside as noise. With --per-game, several maps are played in one game (scripts.mjs), and a map where something differs is then looked at in
// games of its own, as without.

import fs from 'node:fs';
import path from 'node:path';
import { newComplaints, pictureVerdict } from './analyze.mjs';
import { confirmed } from './cache.mjs';
import { keepPicture, sleep } from './browser.mjs';
import { compareStates, resourceDiffs, summarise, withoutNoise } from './compare.mjs';
import { modelsIn, texturesIn } from './consolelists.mjs';
import { decodeSave } from './savefile.mjs';
import { ahead, atOnce, attempted, between, browsers, CHANCE, chunksOf, complaint, doubtful, kindsOf, marked, ofTheGame, playedThrough, prove, recorded, reloaded, requireLoad, requireSaves, saveName, serious, sharedGame, stillOpen, stopped, unhurt, unplayed, waits, withShared } from './scripts.mjs';

const SIDES = ['ahead', 'right', 'behind', 'left'];
// from a paused game to a paused game, a quarter turn further (unpausing takes a few frames to reach the game: a turn pressed before is lost)
const TURN = ['pause', ...waits(5), 'cl_yawspeed 1800', '+right', 'wait', '-right', ...waits(5), 'pause', ...waits(5)];

async function savedMap(session, name, map) {
	const save = await session.read(`/rodir/${session.folder}/save/${name}.sav`);
	const entities = save && decodeSave(save).get(map);
	if (!entities) throw new Error(`no saved game of ${map} (${name}.sav)`);
	return { save, entities };
}

async function look(session) {
	const views = [await session.shot()];
	for (let side = 1; side < SIDES.length; side++) {
		await session.script(TURN);
		await sleep(150);
		views.push(await session.shot());
	}
	return views;
}

async function visit(session, game, map, early) {
	const name = saveName('tour');
	await game.play([...unhurt(map, early), `save ${name}`, ...waits(5), ...marked('models', 'modellist'), ...marked('textures', 'texturelist'), 'pause']);
	await sleep(500);
	const lines = await session.news();
	requireSaves(lines);
	const { save, entities } = await savedMap(session, name, map);
	const seen = { save, entities, models: modelsIn(between(lines, 'models')), textures: texturesIn(between(lines, 'textures')), complaints: lines.filter(complaint), memory: await session.memory(), random: await session.ownRandom() };
	seen.views = await look(session);
	seen.still = pictureVerdict(await session.difference(seen.views[0], seen.views[1])) === 'pass';
	return seen;
}

// the state after loading a saved game: the same file and the same steps in each build
async function loaded(session, save, map, early) {
	const given = saveName('cross'), again = saveName('again');
	await session.write(`/rodir/${session.folder}/save/${given}.sav`, save);
	await session.news();
	await session.script(reloaded(given, again, early), { timeout: 90000 });
	await sleep(300);
	const lines = await session.news();
	requireLoad(lines, map);
	requireSaves(lines);
	return (await savedMap(session, again, map)).entities;
}

async function softViews(session, game, map, early) {
	await game.play([...unhurt(map, early), 'pause']);
	await sleep(500);
	if (await session.cvarText('r_refdll_loaded') !== 'soft') throw new Error('the software renderer did not start');
	return look(session);
}

const stateDiffs = (a, b) => [...compareStates(a.entities, b.entities), ...resourceDiffs('model', a.models, b.models), ...resourceDiffs('texture', a.textures, b.textures)];
const loadedDiffs = (a, b) => (a.loaded && b.loaded ? compareStates(a.loaded, b.loaded) : []);
/** Which of `sides` look different in two sets of views. */
async function sidesApart(differ, a, b, sides = SIDES.map((_, i) => i)) {
	const apart = [];
	for (const i of sides) if (pictureVerdict(await differ(a[i], b[i])) === 'fail') apart.push(i);
	return apart;
}

/** The pictures of the sides that differ, kept beside the report: [side, the baseline's file, the build's]. */
const keptSides = (ctx, build, what, base, own, sides) => sides.map((i) => {
	const file = (which) => `pictures/${what}-${SIDES[i]}-${which}.png`;
	keepPicture(path.join(ctx.out, file(ctx.baseline.name)), base[i]);
	keepPicture(path.join(ctx.out, file(build.name)), own[i]);
	return [SIDES[i], file(ctx.baseline.name), file(build.name)];
});

/** The two results of a map for a build, from what was seen of it in both and what differs: the visit, and what the build makes of the baseline's saved game. */
function mapResults(ctx, id, map, build, base, own, { diffs, loadDiffs, sides }, { mark = '', noisy = 0, chance = [] } = {}) {
	const name = `${id}/${map}`, also = [];
	// (where neither build's view turns, the game holds the player still: a ride, a scene)
	if (base.still !== own.still) also.push(`the view did not turn in ${base.still ? ctx.baseline.name : build.name}, and does in the other`);
	// (the run's own numbers stand in for the engine's in both builds, which would hide a change of the engine's generator: its first numbers are compared as they are)
	if (JSON.stringify(base.random) !== JSON.stringify(own.random)) also.push('the engine\'s own random numbers differ');
	const fresh = newComplaints(base.complaints, own.complaints).filter(serious);
	if (fresh.length) also.push(`new errors: ${fresh.slice(0, 3).join(' | ')}`);
	if (own.memory > base.memory * 1.1) also.push(`memory ${(own.memory / 1048576).toFixed(0)} MB against ${(base.memory / 1048576).toFixed(0)} MB`);
	const pictures = keptSides(ctx, build, `${id}-${map}${mark}`, base.views, own.views, sides);
	for (const [side] of pictures) also.push(`the picture ${side} differs`);
	const aside = noisy ? ` (${noisy} set aside as chance: the baseline differs so with another random seed)` : '';
	const bad = diffs.length || also.length;
	const load = base.loadError || own.loadError ? stopped(base.loadError, own.loadError) : { status: loadDiffs.length ? 'fail' : 'pass', detail: summarise(loadDiffs) };
	return [
		{ suite: 'tour', name, build: build.name, status: bad ? 'fail' : 'pass', detail: bad ? [summarise(diffs), ...also].filter(Boolean).join('; ') + aside : aside.trim(), diffs, also, pictures, chance },
		{ suite: 'tour', name: `${name}: the baseline's save loaded`, build: build.name, ...load, diffs: loadDiffs }
	];
}

const softResult = (ctx, id, map, build, base, own, sides, mark = '') => ({
	suite: 'tour', name: `${id}/${map} (software renderer)`, build: build.name, status: sides.length ? 'fail' : 'pass',
	detail: sides.length ? `the picture differs: ${sides.map((i) => SIDES[i]).join(', ')}` : '', pictures: keptSides(ctx, build, `${id}-${map}${mark}-soft`, base, own, sides)
});

async function tourMap(ctx, pool, id, map) {
	const name = `${id}/${map}`;
	// the visit, and then in the same game what it makes of a saved game: the baseline's, the same file and the same steps for each build
	const live = (build, save, seed = 0) => pool.use(build, async (session) => {
		const early = ahead(ctx.lead, build, id);
		const seen = await visit(session, sharedGame(session, ctx.url(build), id), map, early);
		// (a saved game that the game itself cannot go on with is said for the load alone: what was seen of the map still stands)
		try {
			seen.loaded = await loaded(session, save ?? seen.save, map, early);
		} catch (error) {
			if (build === ctx.baseline && !ofTheGame(error)) throw error;
			seen.loadError = error.message;
		}
		return seen;
	}, { seed });
	// (the baseline's visits are kept from run to run: the first with its own saved game, the replays with that one's)
	let kept = false;
	const see = async (build, save, seed = 0) => {
		if (build !== ctx.baseline) return live(build, save, seed);
		const made = await ctx.baselineVisit(`tour ${name} ${seed}${save ? '' : ' own'}`, () => live(build, save, seed));
		if (!save) kept = made.kept;
		return made.value;
	};
	const differ = (build, a, b) => pool.use(build, (session) => session.difference(a, b));

	const first = await attempted(() => see(ctx.baseline));
	const base = first.got;
	const results = [];
	for (const build of ctx.candidates) {
		const second = await attempted(() => see(build, base?.save));
		if (first.error || second.error) { // (no saved game to compare: what is said is whether the builds are stopped alike)
			results.push({ suite: 'tour', name, build: build.name, ...stopped(first.error, second.error) });
			continue;
		}
		const own = second.got;
		let diffs = stateDiffs(base, own);
		let loadDiffs = loadedDiffs(base, own);
		let sides = await sidesApart((a, b) => differ(build, a, b), base.views, own.views);
		let noisy = 0;

		// the baseline again, with one seed after another, as long as something of the map is left unexplained
		let left = { diffs, loadDiffs, sides }, chance = [], chanceLoad = [];
		const unsteady = new Set();
		let made = 0;
		for (const [replays, seed] of CHANCE.entries()) {
			// (a picture is tried twice: what is left of it after that is kept to be looked at)
			if (!stillOpen(ctx, 'tour', name, left.diffs, replays) && !stillOpen(ctx, 'tour', `${name}: the baseline's save loaded`, left.loadDiffs, replays) && !(left.sides.length && replays < 2)) break;
			const again = (await attempted(() => see(ctx.baseline, base.save, seed))).got;
			if (!again) continue;
			made++;
			chance = chance.concat(stateDiffs(base, again));
			chanceLoad = chanceLoad.concat(loadedDiffs(base, again));
			for (const i of await sidesApart((a, b) => differ(ctx.baseline, a, b), base.views, again.views, left.sides)) unsteady.add(i);
			left = { diffs: withoutNoise(diffs, chance).changes, loadDiffs: withoutNoise(loadDiffs, chanceLoad).changes, sides: sides.filter((i) => !unsteady.has(i)) };
		}
		noisy = diffs.length - left.diffs.length + loadDiffs.length - left.loadDiffs.length + sides.length - left.sides.length;
		const seen = [...kindsOf(chance.concat(chanceLoad)), ...[...unsteady].map((i) => `the picture ${SIDES[i]} differs`)];
		({ diffs, loadDiffs, sides } = left);
		if (made === CHANCE.length) prove(ctx, [...diffs, ...loadDiffs]);

		results.push(...mapResults(ctx, id, map, build, base, own, { diffs, loadDiffs, sides }, { noisy, chance: seen }));
	}
	// (a difference from what was kept of the baseline, and a few others besides, are believed only if the baseline still answers what was kept)
	if (kept && (ctx.sampled(name) || doubtful(ctx, results))) {
		const differences = async (a, b) => {
			const views = [];
			for (let i = 0; i < SIDES.length; i++) if (pictureVerdict(await differ(ctx.baseline, a.views[i], b.views[i])) === 'fail') views.push(`view ${SIDES[i]}`);
			return [...kindsOf(stateDiffs(a, b)), ...kindsOf(loadedDiffs(a, b)), ...views];
		};
		if (!await confirmed(base, () => live(ctx.baseline), differences)) {
			ctx.forget(`tour ${name}`);
			return tourMap(ctx, pool, id, map);
		}
	}
	return results;
}

// the software renderer draws the same scene its own way: its pictures are compared among themselves
async function softMap(ctx, pool, id, map) {
	const name = `${id}/${map} (software renderer)`;
	const viewsAt = (build, seed = 0) => pool.use(build, (session) => softViews(session, sharedGame(session, ctx.url(build), id), map, ahead(ctx.lead, build, id)), { renderer: 'soft', seed });
	const differ = (build, a, b) => pool.use(build, (session) => session.difference(a, b), { renderer: 'soft' });
	const keptViews = (seed) => ctx.baselineVisit(`soft ${name} ${seed}`, () => viewsAt(ctx.baseline, seed));
	const { value: base, kept } = await keptViews(0);
	const results = [];
	for (const build of ctx.candidates) {
		const own = await viewsAt(build);
		let sides = [];
		for (let i = 0; i < SIDES.length; i++) if (pictureVerdict(await differ(build, base[i], own[i])) === 'fail') sides.push(i);
		for (const seed of CHANCE.slice(0, 2)) {
			if (!sides.length) break;
			const { value: again } = await keptViews(seed), steady = [];
			for (const i of sides) if (pictureVerdict(await differ(ctx.baseline, base[i], again[i])) !== 'fail') steady.push(i);
			sides = steady;
		}
		results.push(softResult(ctx, id, map, build, base, own, sides));
	}
	if (kept && (ctx.sampled(name) || doubtful(ctx, results))) {
		const differences = async (a, b) => {
			const views = [];
			for (let i = 0; i < SIDES.length; i++) if (pictureVerdict(await differ(ctx.baseline, a[i], b[i])) === 'fail') views.push(`view ${SIDES[i]}`);
			return views;
		};
		if (!await confirmed(base, () => viewsAt(ctx.baseline), differences)) {
			ctx.forget(`soft ${name}`);
			return softMap(ctx, pool, id, map);
		}
	}
	return results;
}

/** The maps the playthrough visits, and for each the step it will report and the visit to the baseline that it makes first: what the estimate of the run's time is made from. */
const visits = (ctx) => ctx.entries.flatMap((id) => ctx.maps[id].filter((map) => !ctx.picks || ctx.picks(`${id}/${map}`)).map((map) => [id, map]));
const visitStep = (id, map) => `tour ${id}/${map}`;
export const tourSteps = (ctx) => visits(ctx).map(([id, map]) => ({ key: visitStep(id, map), ...(ctx.perGame > 1 ? { variant: 'shared' } : { visit: `tour ${id}/${map} 0 own` }) }));

/** A look at a thing in games of its own: where that fails, it is the result, as elsewhere. */
const inOwnGames = async (ctx, name, look) => {
	try {
		return await look();
	} catch (error) {
		return ctx.candidates.map((build) => ({ suite: 'tour', name, build: build.name, status: 'fail', detail: error.message.slice(0, 300) }));
	}
};

// several maps in one game a build: the baseline plays them all, then each candidate, with the baseline's saved games; then they are compared, map by map. Answers the results, and for each map the
// seconds spent on looking at it again
async function tourChunk(ctx, pool, id, maps, software) {
	const passes = ctx.builds.length * (software ? 2 : 1) + 1, done = maps.map(() => 0);
	const passed = (i) => ctx.part(visitStep(id, maps[i]), ++done[i] / passes);
	const early = (build) => ahead(ctx.lead, build, id);
	const seeing = (build, saves) => async (session, game, map, i) => {
		const seen = await visit(session, game, map, early(build));
		try {
			seen.loaded = await loaded(session, saves?.[i] ?? seen.save, map, early(build));
		} catch (error) {
			if (build === ctx.baseline && !ofTheGame(error)) throw error;
			seen.loadError = error.message;
			game.spoil();
		}
		passed(i);
		return seen;
	};
	const drawing = (build) => async (session, game, map, i) => {
		const views = await softViews(session, game, map, early(build));
		passed(i);
		return views;
	};
	const through = (build, play, extra) => playedThrough(pool, build, ctx.url(build), id, maps, play, extra);
	const base = await through(ctx.baseline, seeing(ctx.baseline));
	const saves = base.map((each) => each.got?.save);
	const owns = [], softs = [];
	for (const build of ctx.candidates) owns.push(await through(build, seeing(build, saves)));
	const softBase = software ? await through(ctx.baseline, drawing(ctx.baseline), { renderer: 'soft' }) : null;
	if (software) for (const build of ctx.candidates) softs.push(await through(build, drawing(build), { renderer: 'soft' }));

	const differ = (a, b) => pool.use(ctx.baseline, (session) => session.difference(a, b));
	const results = [], again = maps.map(() => 0);
	for (const [i, map] of maps.entries()) {
		const name = `${id}/${map}`, shared = [], soft = [];
		let open = false, softOpen = false;
		for (const [c, build] of ctx.candidates.entries()) {
			const a = base[i].got, b = owns[c][i].got;
			if (!a || !b) {
				open = true;
				shared.push({ suite: 'tour', name, build: build.name, ...unplayed(base[i], owns[c][i]) });
				continue;
			}
			const apart = { diffs: stateDiffs(a, b), loadDiffs: loadedDiffs(a, b), sides: await sidesApart(differ, a.views, b.views) };
			const [visited, load] = mapResults(ctx, id, map, build, a, b, apart, { mark: '-shared' });
			shared.push(visited, load);
			open ||= visited.also.length > 0 || Boolean(a.loadError || b.loadError) || stillOpen(ctx, 'tour', name, apart.diffs, 0) || stillOpen(ctx, 'tour', load.name, apart.loadDiffs, 0);
		}
		if (software) for (const [c, build] of ctx.candidates.entries()) {
			const a = softBase[i].got, b = softs[c][i].got;
			if (!a || !b) {
				softOpen = true;
				soft.push({ suite: 'tour', name: `${name} (software renderer)`, build: build.name, ...unplayed(softBase[i], softs[c][i]) });
				continue;
			}
			const sides = await sidesApart(differ, a, b);
			soft.push(softResult(ctx, id, map, build, a, b, sides, '-shared'));
			softOpen ||= sides.length > 0;
		}
		const began = Date.now();
		results.push(...(open ? withShared(await inOwnGames(ctx, name, () => tourMap(ctx, pool, id, map)), shared) : shared));
		if (software) results.push(...(softOpen ? withShared(await inOwnGames(ctx, `${name} (software renderer)`, () => softMap(ctx, pool, id, map)), soft) : soft));
		again[i] = (Date.now() - began) / 1000;
		passed(i);
	}
	return { results, again };
}

export async function tourSuite(ctx) {
	const software = !ctx.quick && ctx.builds.every((build) => fs.existsSync(path.join(build.site, 'xash3d', 'libref_soft.wasm')));
	const jobs = visits(ctx);
	if (ctx.perGame > 1) {
		await atOnce(chunksOf(jobs, ctx.perGame), ctx.workers, browsers, async ({ id, maps }, pool) => {
			const began = Date.now();
			let again = maps.map(() => 0);
			const reused = await recorded(ctx, 'tour', `${id}/${maps[0]} and ${maps.length - 1} after it, in one game`, async () => {
				const made = await tourChunk(ctx, pool, id, maps, software);
				again = made.again;
				return made.results;
			});
			const shared = (Date.now() - began) / 1000 - again.reduce((sum, seconds) => sum + seconds, 0);
			for (const [i, map] of maps.entries()) ctx.step(visitStep(id, map), { seconds: shared / maps.length + again[i], reused });
		});
		return;
	}
	await atOnce(jobs, ctx.workers, browsers, async ([id, map], pool) => {
		const began = Date.now();
		let reused = await recorded(ctx, 'tour', `${id}/${map}`, () => tourMap(ctx, pool, id, map));
		if (software) reused = await recorded(ctx, 'tour', `${id}/${map} (software renderer)`, () => softMap(ctx, pool, id, map)) && reused;
		ctx.step(visitStep(id, map), { seconds: (Date.now() - began) / 1000, reused });
	});
}
