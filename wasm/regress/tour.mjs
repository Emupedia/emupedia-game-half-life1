// The tour: every map in a fresh start, the same script for each build (a fixed time step, the harness's seeded clock and no sound), and then what is there compared: the saved game's entities field by
// field, the models and textures loaded, pictures to four sides, memory, complaints, and what each build makes of the baseline's saved game of the map. Where something differs, the baseline does it all
// again, and what it does not repeat against itself is set aside as noise.

import fs from 'node:fs';
import path from 'node:path';
import { newComplaints, pictureVerdict } from './analyze.mjs';
import { confirmed } from './cache.mjs';
import { keepPicture, sleep } from './browser.mjs';
import { compareStates, resourceDiffs, summarise, withoutNoise } from './compare.mjs';
import { modelsIn, texturesIn } from './consolelists.mjs';
import { decodeSave } from './savefile.mjs';
import { ahead, atOnce, attempted, between, browsers, CHANCE, complaint, doubtful, kindsOf, marked, ofTheGame, prove, recorded, reloaded, requireLoad, requireSaves, saveName, serious, stillOpen, stopped, unhurt, waits } from './scripts.mjs';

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

async function visit(session, url, id, map, early) {
	const name = saveName('tour');
	await session.start(url, id, { lines: [...unhurt(map, early), `save ${name}`, ...waits(5), ...marked('models', 'modellist'), ...marked('textures', 'texturelist'), 'pause'] });
	await sleep(500);
	const lines = await session.log();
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

async function tourMap(ctx, pool, id, map) {
	const name = `${id}/${map}`;
	// the visit, and then in the same game what it makes of a saved game: the baseline's, the same file and the same steps for each build
	const live = (build, save, seed = 0) => pool.use(build, async (session) => {
		const early = ahead(ctx.lead, build, id);
		const seen = await visit(session, ctx.url(build), id, map, early);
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
	const state = (a, b) => [...compareStates(a.entities, b.entities), ...resourceDiffs('model', a.models, b.models), ...resourceDiffs('texture', a.textures, b.textures)];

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
		let diffs = state(base, own);
		let loadDiffs = base.loaded && own.loaded ? compareStates(base.loaded, own.loaded) : [];
		let sides = [];
		for (let i = 0; i < SIDES.length; i++) if (pictureVerdict(await differ(build, base.views[i], own.views[i])) === 'fail') sides.push(i);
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
			chance = chance.concat(state(base, again));
			if (base.loaded && again.loaded) chanceLoad = chanceLoad.concat(compareStates(base.loaded, again.loaded));
			for (const i of left.sides) if (pictureVerdict(await differ(ctx.baseline, base.views[i], again.views[i])) === 'fail') unsteady.add(i);
			left = { diffs: withoutNoise(diffs, chance).changes, loadDiffs: withoutNoise(loadDiffs, chanceLoad).changes, sides: sides.filter((i) => !unsteady.has(i)) };
		}
		noisy = diffs.length - left.diffs.length + loadDiffs.length - left.loadDiffs.length + sides.length - left.sides.length;
		const seen = kindsOf(chance.concat(chanceLoad));
		({ diffs, loadDiffs, sides } = left);
		if (made === CHANCE.length) prove(ctx, [...diffs, ...loadDiffs]);

		const also = [];
		// (where neither build's view turns, the game holds the player still: a ride, a scene)
		if (base.still !== own.still) also.push(`the view did not turn in ${base.still ? ctx.baseline.name : build.name}, and does in the other`);
		// (the run's own numbers stand in for the engine's in both builds, which would hide a change of the engine's generator: its first numbers are compared as they are)
		if (JSON.stringify(base.random) !== JSON.stringify(own.random)) also.push('the engine\'s own random numbers differ');
		const fresh = newComplaints(base.complaints, own.complaints).filter(serious);
		if (fresh.length) also.push(`new errors: ${fresh.slice(0, 3).join(' | ')}`);
		if (own.memory > base.memory * 1.1) also.push(`memory ${(own.memory / 1048576).toFixed(0)} MB against ${(base.memory / 1048576).toFixed(0)} MB`);
		const pictures = [];
		for (const i of sides) {
			also.push(`the picture ${SIDES[i]} differs`);
			const file = (which) => `pictures/${id}-${map}-${SIDES[i]}-${which}.png`;
			keepPicture(path.join(ctx.out, file(ctx.baseline.name)), base.views[i]);
			keepPicture(path.join(ctx.out, file(build.name)), own.views[i]);
			pictures.push([SIDES[i], file(ctx.baseline.name), file(build.name)]);
		}
		const aside = noisy ? ` (${noisy} set aside as chance: the baseline differs so with another random seed)` : '';
		const bad = diffs.length || also.length;
		results.push({ suite: 'tour', name, build: build.name, status: bad ? 'fail' : 'pass', detail: bad ? [summarise(diffs), ...also].filter(Boolean).join('; ') + aside : aside.trim(), diffs, also, pictures, chance: seen });
		const load = base.loadError || own.loadError ? stopped(base.loadError, own.loadError) : { status: loadDiffs.length ? 'fail' : 'pass', detail: summarise(loadDiffs) };
		results.push({ suite: 'tour', name: `${name}: the baseline's save loaded`, build: build.name, ...load, diffs: loadDiffs });
	}
	// (a difference from what was kept of the baseline, and a few others besides, are believed only if the baseline still answers what was kept)
	if (kept && (ctx.sampled(name) || doubtful(ctx, results))) {
		const differences = async (a, b) => {
			const views = [];
			for (let i = 0; i < SIDES.length; i++) if (pictureVerdict(await differ(ctx.baseline, a.views[i], b.views[i])) === 'fail') views.push(`view ${SIDES[i]}`);
			return [...kindsOf(state(a, b)), ...(a.loaded && b.loaded ? kindsOf(compareStates(a.loaded, b.loaded)) : []), ...views];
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
	const viewsAt = (build, seed = 0) => pool.use(build, async (session) => {
		await session.start(ctx.url(build), id, { lines: [...unhurt(map, ahead(ctx.lead, build, id)), 'pause'] });
		await sleep(500);
		if (await session.cvarText('r_refdll_loaded') !== 'soft') throw new Error('the software renderer did not start');
		return look(session);
	}, { renderer: 'soft', seed });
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
		const pictures = sides.map((i) => {
			const file = (which) => `pictures/${id}-${map}-soft-${SIDES[i]}-${which}.png`;
			keepPicture(path.join(ctx.out, file(ctx.baseline.name)), base[i]);
			keepPicture(path.join(ctx.out, file(build.name)), own[i]);
			return [SIDES[i], file(ctx.baseline.name), file(build.name)];
		});
		results.push({ suite: 'tour', name, build: build.name, status: sides.length ? 'fail' : 'pass', detail: sides.length ? `the picture differs: ${sides.map((i) => SIDES[i]).join(', ')}` : '', pictures });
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
export const tourSteps = (ctx) => visits(ctx).map(([id, map]) => ({ key: visitStep(id, map), visit: `tour ${id}/${map} 0 own` }));

export async function tourSuite(ctx) {
	const software = !ctx.quick && ctx.builds.every((build) => fs.existsSync(path.join(build.site, 'xash3d', 'libref_soft.wasm')));
	const jobs = visits(ctx);
	await atOnce(jobs, ctx.workers, browsers, async ([id, map], pool) => {
		const began = Date.now();
		let reused = await recorded(ctx, 'tour', `${id}/${map}`, () => tourMap(ctx, pool, id, map));
		if (software) reused = await recorded(ctx, 'tour', `${id}/${map} (software renderer)`, () => softMap(ctx, pool, id, map)) && reused;
		ctx.step(visitStep(id, map), { seconds: (Date.now() - began) / 1000, reused });
	});
}
