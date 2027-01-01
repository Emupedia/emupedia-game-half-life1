#!/usr/bin/env node
// The regression harness: plays several builds of the page side by side and judges each against the first, the baseline. Before an engine built another way (another compiler, other options) goes to
// players. It needs the game data, a graphics card and a computer doing little else, and takes hours; it is not part of `node --test`.
//
//   node wasm/regress.mjs --data=<the game data folder> --build=<name>=<source> --build=<name>=<source> ... [--out=<folder>] [--suites=static,boot,maps,determinism,saves,speed,sound,checks,guards]
//                         [--entries=hc,uplink,dayone,hl1,opfor] [--lead=<build>:<frames>] [--maps=<n>] [--only=<regular expression>] [--rounds=7] [--quiet=30] [--quick] [--resume] [--expected=<rules.json>]
//                         [--timings=<file>] [--workers=2] [--per-game=1] [--cache=<folder>] [--no-cache] [--verify=0.1]
//
// What the baseline did on each map of the playthrough and each level change is kept (--cache, by default regress/baseline in the engine's work folder, about 2 GB) and used again by a run against the
// same baseline, data, harness, browser and graphics. Where the result is a failure, and for a share of the others (--verify), the baseline is played again: if it no longer does what was kept, all
// that was kept is forgotten and the run says so. --no-cache keeps and uses nothing.
//
// The playthrough and the level changes are worked on by --workers browsers at once (more than two was no faster on the computer it was measured on). Speed is measured alone.
//
// The run says before it starts how long it is likely to take, and every minute how far it is and when it will end: from how long each step took in the runs before (--timings, by default
// regress/timings.json in the engine's work folder), at the pace of the steps done. The same is in <out>/status.json.
//
// --quick takes two maps of each entry and leaves out the slow suites. --resume goes on with a stopped run in the same --out folder. --expected names the differences that are meant, each with its reason.
// --only holds the tour and the transitions to the maps and level changes whose names match (`hl1/c2a2d`, `hl1/c2a2d to c2a2e (c2a2dc2a2e)`), to look at what a run found once more.
// --per-game plays that many maps, or level changes, in one game a build, one after another, rather than starting one for each: several times faster. Both builds play them in the same order, and where
// anything differs the map is looked at again in games of its own, as without; what showed only after other maps is said too.
// --lead says by how many frames a build's maps are ahead of the baseline's after `map` (new:1): the playthrough and the level changes make that build wait that much less there.
//
// A source is rev:<commit> (the docs/ of that commit), work:<folder> (a folder that build.mjs wrote into with --work, packed; what it did not build is taken from ../hl1-engine-build) or site:<folder> (a site as
// it is, such as docs). The first build is the baseline. --maps takes only the first n maps of each entry (for a quick look). The report is <out>/report.md, with results.json, the pictures that differ and
// the logs of the checks beside it. regress/analyze.mjs holds the judgements, regress/suites.mjs the suites.

import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pack } from './pack-web.mjs';
import { changesPage, likelyChance, parseBuild, report, resultsOf, verdict } from './regress/analyze.mjs';
import { dataFor } from './regress/data.mjs';
import { openBrowser, serveSite } from './regress/browser.mjs';
import { baselineCache } from './regress/cache.mjs';
import { forecast, progressLine } from './regress/eta.mjs';
import { applyExpected } from './regress/expected.mjs';
import { picker } from './regress/scripts.mjs';
import { entryMaps, SUITES, suiteSteps } from './regress/suites.mjs';
import { tourSteps, tourSuite } from './regress/tour.mjs';
import { crossingSteps, movesSuite, transitionsSuite } from './regress/journeys.mjs';
import { carryoverSuite, consoleSuite, menusSuite } from './regress/screens.mjs';

// the suites in the order they run; `quick` leaves out those that take long and what --suites does not name
const ALL = ['static', 'boot', 'console', 'maps', 'tour', 'transitions', 'moves', 'menus', 'determinism', 'saves', 'speed', 'sound', 'carryover', 'checks', 'guards'];
const QUICK = ['static', 'boot', 'console', 'tour', 'transitions', 'moves', 'menus', 'saves', 'sound', 'carryover', 'guards'];
const RUN = { ...SUITES, console: consoleSuite, tour: tourSuite, transitions: transitionsSuite, moves: movesSuite, menus: menusSuite, carryover: carryoverSuite };

const wasm = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(wasm, '..');
const engineWork = path.join(root, '..', 'hl1-engine-build');

// the folder of a build's site, made where it has to be
function siteOf(build, out) {
	if (build.kind === 'site') return path.resolve(build.at);
	const folder = path.join(out, 'sites', build.name);
	fs.rmSync(folder, { recursive: true, force: true });
	fs.mkdirSync(folder, { recursive: true });
	if (build.kind === 'rev') {
		execFileSync('git', ['-C', root, 'archive', '-o', path.join(folder, 'docs.tar'), build.at, 'docs']);
		execFileSync('tar', ['-xf', 'docs.tar'], { cwd: folder }); // (a relative name: a tar may read "C:" as another computer)
		fs.rmSync(path.join(folder, 'docs.tar'));
	} else {
		const own = path.resolve(build.at), from = (name) => (fs.existsSync(path.join(own, name, 'dist')) ? path.join(own, name, 'dist') : path.join(engineWork, name, 'dist'));
		pack({ rebuilt: from('patched'), hlsdk: from('hlsdk'), opfor: from('opfor'), shell: path.join(wasm, 'shell', 'web'), out: path.join(folder, 'docs'), report: path.join(folder, 'published-files.md') });
	}
	return path.join(folder, 'docs');
}

// what the records of a run were made from: every file of every build's site, the data folder's name and the harness itself. A record of anything else is not this run's
function fingerprint(builds, data) {
	const hash = crypto.createHash('sha256').update(data);
	const add = (folder) => {
		for (const file of fs.readdirSync(folder, { recursive: true }).map(String).sort()) {
			const at = path.join(folder, file);
			if (fs.statSync(at).isFile()) hash.update(file.replace(/\\/g, '/')).update(fs.readFileSync(at));
		}
	};
	for (const build of builds) { hash.update(build.name); add(build.site); }
	add(path.join(wasm, 'regress'));
	return hash.digest('hex');
}

// which browser this is, and on what graphics: a picture that was drawn by another is not this one's
async function identity() {
	const session = await openBrowser();
	try {
		const { product } = await session.chrome.send('Browser.getVersion');
		const graphics = await session.chrome.evaluate(`(() => { const g = document.createElement('canvas').getContext('webgl2'), d = g.getExtension('WEBGL_debug_renderer_info'); return String(g.getParameter(d ? d.UNMASKED_RENDERER_WEBGL : g.RENDERER)); })()`);
		return { product, graphics };
	} finally {
		await session.close();
	}
}

const flag = (name) => process.argv.includes(`--${name}`);
const option = (name, fallback) => process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;

async function main() {
	const builds = process.argv.slice(2).filter((a) => a.startsWith('--build=')).map((a) => parseBuild(a.slice('--build='.length)));
	const data = option('data');
	if (!data || builds.length < 2) throw new Error('usage: node wasm/regress.mjs --data=<the game data folder> --build=<name>=rev:<commit>|work:<folder>|site:<folder> (two or more; the first is the baseline) [--out=] [--suites=] [--entries=] [--maps=] [--rounds=] [--quiet=]');
	const out = path.resolve(option('out', path.join(engineWork, 'regress', new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-'))));
	const quick = flag('quick'), resume = flag('resume'), only = option('only');
	const names = option('suites', (quick ? QUICK : ALL).filter((name) => RUN[name]).join(',')).split(',');
	const unknown = names.find((name) => !RUN[name]);
	if (unknown) throw new Error(`there is no suite ${unknown}: ${Object.keys(RUN).join(', ')}`);
	const expectedFile = option('expected'), expected = expectedFile ? JSON.parse(fs.readFileSync(path.resolve(expectedFile), 'utf8')) : [];
	applyExpected([], expected); // (a rule that is wrong stops the run before it starts, not after hours)
	fs.mkdirSync(out, { recursive: true });

	const began = Date.now(), results = [], took = [];
	let last = began, waitedSince = 0, waited = 0;
	// how long the steps took before, to plan this run by. A run of a few maps (--quick, --maps) takes other times for the same steps: it is planned, and keeps nothing
	const timingsFile = path.resolve(option('timings', path.join(engineWork, 'regress', 'timings.json')));
	const keeps = !quick && !option('maps');
	let estimate = null, suite = null;
	const stamp = () => new Date().toTimeString().slice(0, 8);
	const progress = () => {
		const at = estimate.estimate(Date.now());
		console.log(`[${stamp()}] ${progressLine(at, suite)}`);
		try {
			fs.writeFileSync(path.join(out, 'status.json'), JSON.stringify({ at: new Date().toISOString(), suite, ...at, eta: new Date(at.eta).toISOString() }, null, '\t'));
		} catch (error) {
			console.log(`[${stamp()}] the status could not be written: ${error.message}`);
		}
	};
	const judge = (all) => likelyChance(applyExpected(all, expected));
	const ctx = {
		data: path.resolve(data), out, results, quick, resume, expected, picks: picker(only), partial: Boolean(only),
		rounds: Number(option('rounds', 7)), quiet: Number(option('quiet', 30)),
		perGame: Number(option('per-game', 1)), // (maps, or level changes, played in one game: 1 is a fresh start for each)
		lead: Object.fromEntries((option('lead') ?? '').split(',').filter(Boolean).map((one) => [one.split(':')[0], Number(one.split(':')[1])])), // (ahead, regress/scripts.mjs)
		workers: Number(option('workers', 2)), // (browsers at work at once in the playthrough and the level changes; speed is always measured alone)
		builds: builds.map((build) => ({ ...build, site: null })),
		add(result) {
			results.push(result);
			if (result.status === 'fail' || result.status === 'warn') console.log(`[${stamp()}]   ${result.status === 'fail' ? 'FAIL' : 'warn'} ${result.build} ${result.suite} ${result.name}: ${result.detail ?? ''}`.slice(0, 400));
		},
		/** The run waits, for `what`; with null it goes on. The time is not the step's. */
		waiting(what) {
			const now = Date.now();
			if (what) waitedSince = now;
			else if (waitedSince) waited += now - waitedSince;
			if (!what) waitedSince = 0;
			estimate?.waiting(what, now);
		},
		/** A step that is at work says how far it is (0 to 1), and where it knows that too, how many seconds it has left. */
		part(text, fraction, left) {
			estimate?.part(text, fraction, Date.now(), left ?? undefined);
		},
		/** A step is done. `seconds`: how long it took, where other steps ran beside it; `reused`: it came from an earlier record. */
		step(text, { seconds, reused } = {}) {
			const now = Date.now(), own = seconds ?? (now - last) / 1000;
			console.log(`[${stamp()}] ${text} (${Math.round(own)} s)`);
			took.push({ text, seconds: own });
			if (estimate) {
				estimate.done(text, reused ? null : seconds ?? (now - last - waited) / 1000, now);
				if (keeps) {
					try {
						fs.mkdirSync(path.dirname(timingsFile), { recursive: true });
						fs.writeFileSync(`${timingsFile}.part`, JSON.stringify(estimate.history(), null, '\t'));
						fs.renameSync(`${timingsFile}.part`, timingsFile);
					} catch (error) {
						console.log(`[${stamp()}] the timings could not be written: ${error.message}`);
					}
				}
			}
			waited = 0;
			last = now;
			try {
				write();
			} catch (error) { // (a report that is open elsewhere for a moment does not end the run: the next step writes it again)
				console.log(`[${stamp()}] the report could not be written: ${error.message}`);
			}
		}
	};
	const write = () => { // (at every step: a run that is stopped leaves what it found)
		const judged = judge(results);
		fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ builds, results: judged }, null, '\t'));
		fs.writeFileSync(path.join(out, 'changes.html'), changesPage(judged));
		const facts = `Computer: ${os.cpus()[0].model.trim()}, ${os.cpus().length} threads.`;
		const maps = ctx.entries ? [`Maps an entry: ${ctx.entries.map((id) => `${id} ${ctx.maps[id].length}`).join(', ')}. Suites: ${names.join(', ')}.`] : [];
		fs.writeFileSync(path.join(out, 'report.md'), report({ baseline: builds[0].name, builds: builds.map((b) => b.name), results: judged, seconds: (Date.now() - began) / 1000, notes: [facts, ...maps] }));
	};
	ctx.baseline = ctx.builds[0];
	ctx.candidates = ctx.builds.slice(1);
	for (const build of ctx.builds) build.site = siteOf(build, out);
	ctx.fingerprint = fingerprint(ctx.builds, ctx.data);
	if (!resume) fs.rmSync(path.join(out, 'records'), { recursive: true, force: true });
	ctx.step('the sites are ready');

	const servers = new Map();
	for (const build of ctx.builds) {
		build.data = await dataFor(build.site, ctx.data, path.join(out, 'data', build.name)); // (a build that was published with older data takes that)
		servers.set(build.name, await serveSite(build.site, build.data));
	}
	ctx.url = (build) => servers.get(build.name).url;
	const maps = await entryMaps(ctx.data), limit = Number(option('maps', quick ? 2 : 0));
	// (a few maps are taken from the story, not from the maps for playing over a network that sort before them)
	const story = (map) => (/^(c\d|t0|of\d|of[1-6]a|hldemo)/.test(map) ? 0 : 1);
	if (limit) for (const list of Object.values(maps)) list.sort((a, b) => story(a) - story(b) || a.localeCompare(b));
	ctx.entries = option('entries', Object.keys(maps).join(',')).split(',');
	ctx.allMaps = maps;
	ctx.maps = Object.fromEntries(Object.entries(maps).map(([id, list]) => [id, limit ? list.slice(0, limit) : list]));
	ctx.step(`maps: ${ctx.entries.map((id) => `${id} ${ctx.maps[id].length}`).join(', ')}`);

	let history = { steps: {}, pace: {} };
	try {
		history = JSON.parse(fs.readFileSync(timingsFile, 'utf8'));
	} catch {
		console.log(`[${stamp()}] no timings of an earlier run: this one has no estimate, and takes them for the next`);
	}
	// the baseline's visits of the playthrough and the level changes, kept from run to run while its page, its data, this harness, the browser and the graphics are the same
	let cache = null;
	if (!flag('no-cache') && names.some((name) => name === 'tour' || name === 'transitions')) {
		const folder = path.resolve(option('cache', path.join(engineWork, 'regress', 'baseline')));
		cache = baselineCache(folder, { run: fingerprint([ctx.baseline], ctx.data), ...(await identity()) });
		console.log(`[${stamp()}] the visits to the baseline are kept in ${folder}`);
	}
	const share = Number(option('verify', 0.1));
	ctx.baselineVisit = async (name, make) => (cache ? cache.visit(name, make) : { value: await make(), kept: false });
	// (a share of the kept visits is made again, difference or none: the same ones in every run, so that a run takes the time the one before it did)
	ctx.sampled = (name) => Number.parseInt(crypto.createHash('sha256').update(name).digest('hex').slice(0, 8), 16) / 2 ** 32 < share;
	ctx.forget = (name) => {
		cache.wipe();
		ctx.add({ suite: 'cache', name: 'the kept visits to the baseline', build: ctx.candidates.map((b) => b.name).join(','), status: 'fail',
			detail: `the baseline no longer does what was kept of it (found at ${name}): they are forgotten, and what was judged against them before this needs another run` });
	};

	// (with --only, the playthrough and the level changes that it leaves out are not planned)
	const include = (key) => !only || !/^(tour|transitions) /.test(key) || ctx.picks(key.replace(/^\S+ /, ''));
	// (the playthrough and the level changes can say beforehand what they will do: their steps are planned, timed before or not)
	const planned = {}, toKept = ({ key, visit, variant }) => ({ key, variant, kept: Boolean(visit && cache?.has(visit)) });
	for (const [name, steps] of Object.entries(suiteSteps)) if (names.includes(name)) planned[name] = steps(ctx);
	if (names.includes('tour')) planned.tour = tourSteps(ctx).map(toKept);
	if (names.includes('transitions')) {
		try {
			planned.transitions = (await crossingSteps(ctx)).map(toKept);
		} catch (error) { // (the suite itself says what is wrong when its turn comes)
			console.log(`[${stamp()}] the level changes could not be listed, so the estimate does not plan them: ${error.message}`);
		}
	}
	estimate = forecast({ history, suites: names, entries: ctx.entries, allEntries: Object.keys(maps), include, planned, parallel: { tour: ctx.workers, transitions: ctx.workers } });
	const timed = Object.keys(history.steps).length > 0;
	if (timed) progress();
	const ticker = timed && setInterval(progress, 60000);

	try {
		for (const name of names) {
			console.log(`[${stamp()}] ---- ${name}`);
			suite = name;
			last = Date.now();
			estimate.enter(name, last);
			try {
				await RUN[name](ctx);
			} catch (error) {
				ctx.add({ suite: name, name: 'the suite itself', build: ctx.candidates.map((b) => b.name).join(','), status: 'fail', detail: error.stack?.split('\n').slice(0, 3).join(' ') ?? error.message });
			}
			ctx.step(`${name} done`);
			estimate.leave(name, Date.now());
		}
	} finally {
		clearInterval(ticker);
		for (const server of servers.values()) server.close();
		write();
	}
	console.log('\nslowest steps:');
	for (const step of [...took].sort((a, b) => b.seconds - a.seconds).slice(0, 8)) console.log(`  ${Math.round(step.seconds)} s  ${step.text}`);
	for (const build of ctx.candidates) console.log(`${build.name}: ${verdict(resultsOf(judge(results), build.name)).word}`);
	console.log(`report: ${path.join(out, 'report.md')}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	main().catch((error) => {
		console.error(error.message);
		process.exit(1);
	});
}
