// The suites of the regression harness (wasm/regress.mjs). Each takes the run's context and adds results: {suite, name, build, status: 'pass' | 'fail' | 'warn' | 'skip' | 'info', detail}. The first build is the
// baseline; the others are candidates, judged against it.

import { execFile } from 'node:child_process';
import { readProgress } from '../progress.mjs';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { waitQuiet } from '../computer-facts.mjs';
import { folderOf, GAMES } from '../web/games.js';
import { readZip } from '../web/zip.js';
import { comparableSave, guardVerdicts, mapsIn, mapsOfSave, median, missedGuards, newComplaints, pictureVerdict, speedVerdict } from './analyze.mjs';
import { keepPicture, openBrowser, sleep } from './browser.mjs';
import { resourceDiffs, summarise } from './compare.mjs';
import { soundsIn } from './consolelists.mjs';
import { entriesOffered } from './data.mjs';
import { between, CHANCE, marked, saveName, steady, waits as framesOf } from './scripts.mjs';

const wasm = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENTRIES = GAMES.filter((game) => !game.disabled).map((game) => game.id);
const complaint = (line) => /error|could ?n.t|could not|missing|not found|failed|Host_|warning|Assert/i.test(line);
const serious = (line) => /Host_Error|Sys_Error|Aborted|out of memory|bad edict|Error:|could not load|failed to load/i.test(line);
const waits = (n) => Array(n).fill('wait');
// a `map` or a `load` typed while a game runs has the console down for the load, and under the harness's held clock its backdrop (the loading art) takes many seconds to slide away: every scripted
// load is preceded by this, or the pictures and the timed frames would be of the console and not of the game
const CONSOLE_AWAY = 'scr_conspeed 10000000';
const pct = (ratio) => `${ratio >= 1 ? '+' : ''}${((ratio - 1) * 100).toFixed(1)}%`;

/** An entry's own archives: all but the menu's pictures, which every entry has, and, for a mod, the base game's, which it loads too. */
export const ownArchives = (game) => game.files.filter((file) => file.zip && !/animated-title|hd-background/.test(file.url) && (folderOf(game) === 'valve' || !/^hl1(maps)?\.zip$/.test(file.url)));

/** The maps that each entry's own archives hold. */
export async function entryMaps(data) {
	const byEntry = {};
	for (const game of GAMES.filter((g) => !g.disabled)) {
		const names = [];
		for (const file of ownArchives(game)) {
			const entries = await readZip(new Uint8Array(fs.readFileSync(path.join(data, file.url))));
			names.push(...entries.map((entry) => file.into + entry.path));
		}
		byEntry[game.id] = mapsIn(names);
	}
	return byEntry;
}

const wasmFiles = (site) => fs.readdirSync(site, { recursive: true }).map((f) => f.replace(/\\/g, '/')).filter((f) => /^(xash3d|hlsdk)\/.*\.(wasm|js)$/.test(f)).sort();

/** Sizes as downloaded (gzip and brotli), the functions that the page calls, and no names of folders of the computer that built it. */
export async function staticSuite(ctx) {
	const totals = {};
	for (const build of ctx.builds) {
		let raw = 0, gz = 0, br = 0;
		for (const file of wasmFiles(build.site)) {
			const bytes = fs.readFileSync(path.join(build.site, file));
			raw += bytes.length;
			gz += zlib.gzipSync(bytes, { level: 9 }).length;
			br += zlib.brotliCompressSync(bytes, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 } }).length;
			const local = /(Users[/\\]+[A-Za-z]+|AppData|[/\\]Temp[/\\]|emscripten_temp_[A-Za-z0-9]|[A-Z]:[/\\]+emsdk)/i.exec(bytes.toString('latin1'));
			ctx.add({ suite: 'static', name: `${file}: no folder names of a computer`, build: build.name, status: local ? 'fail' : 'pass', detail: local ? local[0] : '' });
		}
		totals[build.name] = { raw, gz, br };
		const engine = fs.readFileSync(path.join(build.site, 'xash3d/raw.js'), 'latin1') + fs.readFileSync(path.join(build.site, 'xash3d/xash.wasm'), 'latin1');
		const missing = ['Wasm_KeyBinding', 'Wasm_CvarValue', 'Wasm_CvarString', 'Wasm_PausePlayingAlone', 'Wasm_ResumePausedByPage'].filter((name) => !engine.includes(name));
		ctx.add({ suite: 'static', name: 'the functions the page calls', build: build.name, status: missing.length ? 'fail' : 'pass', detail: missing.join(', ') });
	}
	const base = totals[ctx.baseline.name];
	for (const build of ctx.candidates) {
		const t = totals[build.name];
		ctx.add({ suite: 'static', name: 'engine and libraries, downloaded', build: build.name, status: t.gz / base.gz > 1.15 ? 'warn' : 'pass', figure: true,
			detail: `${(t.gz / 1e6).toFixed(2)} MB gzipped (${pct(t.gz / base.gz)}), ${(t.br / 1e6).toFixed(2)} MB brotli (${pct(t.br / base.br)}), ${(t.raw / 1e6).toFixed(2)} MB raw (${pct(t.raw / base.raw)})` });
	}
}

/** Every entry starts, says nothing that the baseline does not, and throws nothing. */
export async function bootSuite(ctx) {
	const said = {}, times = {};
	// (a game that the baseline's page does not have is not waited for: its button would be waited for twice, a minute each)
	const offered = await entriesOffered(ctx.baseline.site, ctx.out);
	for (const build of ctx.builds) {
		let session;
		try {
			session = await openBrowser();
			for (const id of ENTRIES) {
				if (build === ctx.baseline && !offered.has(id)) {
					ctx.add({ suite: 'boot', name: id, build: build.name, status: 'skip', detail: 'the baseline does not offer it' });
					continue;
				}
				const mark = session.chrome.logs.length;
				try {
					// (once more when it does not start: a first start downloads the data, and a busy computer can make that long)
					const took = await session.start(ctx.url(build), id).catch(() => session.start(ctx.url(build), id));
					await sleep(4000);
					const lines = (await session.log()).filter(complaint);
					const thrown = session.thrown(mark);
					times[`${build.name} ${id}`] = took;
					if (build === ctx.baseline) {
						said[id] = lines;
						ctx.add({ suite: 'boot', name: id, build: build.name, status: thrown.length ? 'warn' : 'pass', detail: thrown[0] ?? `${took.toFixed(1)} s, ${lines.length} complaints` });
					} else if (!said[id]) {
						ctx.add({ suite: 'boot', name: id, build: build.name, status: thrown.length ? 'fail' : 'skip', detail: thrown[0] ?? 'the baseline did not start it, so there is nothing to compare with' });
					} else {
						const fresh = newComplaints(said[id], lines), bad = fresh.filter(serious);
						ctx.add({ suite: 'boot', name: id, build: build.name, status: thrown.length || bad.length ? 'fail' : fresh.length ? 'warn' : 'pass',
							detail: thrown[0] ?? (fresh.length ? `new: ${fresh.slice(0, 4).join(' | ')}` : `${took.toFixed(1)} s`) });
					}
				} catch (error) {
					ctx.add({ suite: 'boot', name: id, build: build.name, status: 'fail', detail: error.message });
				}
				ctx.step(`boot ${build.name} ${id}`);
			}
		} catch (error) { // (no browser for this build: the other builds are still started)
			ctx.add({ suite: 'boot', name: 'a browser', build: build.name, status: build === ctx.baseline ? 'warn' : 'fail', detail: error.message });
		} finally {
			await session?.close();
		}
		await stillDraws(ctx, build);
	}
	for (const build of ctx.candidates) {
		const ids = ENTRIES.filter((id) => times[`${build.name} ${id}`] && times[`${ctx.baseline.name} ${id}`]);
		const speed = speedVerdict(ids.map((id) => times[`${ctx.baseline.name} ${id}`]), ids.map((id) => times[`${build.name} ${id}`]), { tolerance: 0.2, lowerIsBetter: true });
		ctx.add({ suite: 'boot', name: 'time to the first picture', build: build.name, status: speed.status === 'fail' ? 'warn' : 'pass', figure: true, detail: `${pct(speed.ratio)} as fast (${pct(speed.low)} to ${pct(speed.high)}), one start an entry` });
	}
}

// the engine's two own limits of pictures a second: a demo's while one is recorded, and the game bar's Frame rate. Both count time, so the page's clock is left to run here: with it held, neither
// ever lets the next picture through, and the game would seem to stop
async function stillDraws(ctx, build) {
	const checks = [
		['the game goes on while a demo is recorded', ['record regress_rec'], ['stop']],
		['the game goes on with a frame rate limit', ['gl_vsync 0', 'fps_max 60'], ['gl_vsync 1']],
	];
	let session;
	try {
		session = await openBrowser({ freeze: false });
		await session.start(ctx.url(build), ctx.entries[0]);
		for (const [name, on, off] of checks) {
			for (const command of on) await session.command(command);
			await sleep(5000);
			const fps = parseInt(await session.chrome.evaluate(`document.getElementById('fps')?.textContent`), 10) || 0;
			for (const command of off) await session.command(command);
			await sleep(2000);
			ctx.add({ suite: 'boot', name, build: build.name, status: fps > 10 ? 'pass' : build === ctx.baseline ? 'warn' : 'fail', detail: fps > 10 ? '' : `${fps} pictures a second` });
		}
	} catch (error) {
		ctx.add({ suite: 'boot', name: 'the frame limits', build: build.name, status: build === ctx.baseline ? 'warn' : 'fail', detail: error.message });
	} finally {
		await session?.close();
	}
	ctx.step(`boot ${build.name}: recording and frame limit`);
}

// load a map and let it run 40 fixed steps, then freeze it and name its entities (the first, the world, names the map)
const mapScript = (map) => ['unpause', 'host_framerate 0.05', 'sv_cheats 1', CONSOLE_AWAY, `map ${map}`, ...waits(40), 'pause', 'entity_info'];
const worldOf = (lines) => /class: worldspawn, model: maps\/([^\s,]+)\.bsp/i.exec(lines.join('\n'))?.[1].toLowerCase();
// (what is in flight at the frame of the freeze is there or not by one frame's chance)
const IN_FLIGHT = /class: (squidspit|bmortar|grenade|crossbow_bolt|rpg_rocket|hornet)\b/;
export const entitiesOf = (lines) => lines.filter((line) => /^\s*(\[[^\]]*\])?\s*\d+ origin: /.test(line) && !IN_FLIGHT.test(line)).length;

// one map in a running session: the lines it said, how long it took and its frozen picture
async function visit(session, map) {
	await session.news();
	const mark = session.chrome.logs.length, began = Date.now();
	await session.script(mapScript(map), { timeout: 90000 });
	const ms = Date.now() - began;
	await sleep(400);
	const picture = await session.shot();
	const lines = await session.news();
	const spawned = worldOf(lines) === map;
	return { map, ms, picture, entities: entitiesOf(lines), lines: lines.filter(complaint), spawned, thrown: session.thrown(mark) };
}

/** Every map of every entry loads and runs, with the same picture as the baseline's and nothing new said. */
export async function mapsSuite(ctx) {
	const sessions = new Map(), seen = new Map(), loads = {};
	const session = async (build, id) => {
		let s = sessions.get(build.name);
		if (!s) sessions.set(build.name, (s = await openBrowser({ virtual: true })));
		if (s.entry !== id) await s.start(ctx.url(build), id);
		return s;
	};
	const restart = async (build) => {
		const s = sessions.get(build.name);
		sessions.delete(build.name);
		await s?.close();
	};
	const attempt = async (build, id, map) => {
		let failed;
		for (let go = 0; go < 2; go++) { // (once more in a new browser before it counts)
			try {
				return await visit(await session(build, id), map);
			} catch (error) {
				failed = error;
				await restart(build);
			}
		}
		return { map, error: failed.message, lines: [], thrown: [], spawned: false };
	};
	try {
		for (const id of ctx.entries) {
			const list = ctx.maps[id];
			for (const build of ctx.builds) {
				for (const [nth, map] of list.entries()) {
					ctx.part(mapsStep(build, id, list), nth / list.length);
					const got = await attempt(build, id, map);
					const key = `${id}/${map}`;
					if (build === ctx.baseline) {
						seen.set(key, got);
						if (got.error || !got.spawned || got.thrown.length) ctx.add({ suite: 'maps', name: key, build: build.name, status: 'warn', detail: got.error ?? got.thrown[0] ?? 'the map did not start' });
					} else {
						const base = seen.get(key);
						if (base.error || !base.spawned) {
							ctx.add({ suite: 'maps', name: key, build: build.name, status: 'skip', detail: 'the baseline does not start it' });
						} else if (got.error || !got.spawned || got.thrown.length) {
							ctx.add({ suite: 'maps', name: key, build: build.name, status: 'fail', detail: got.error ?? got.thrown[0] ?? 'the map did not start' });
						} else {
							loads[`${build.name} ${key}`] = [base.ms, got.ms];
							const fresh = newComplaints(base.lines, got.lines).filter(serious);
							const d = await (await session(build, id)).difference(base.picture, got.picture);
							let status = pictureVerdict(d), detail = `the picture differs: mean ${d.mean.toFixed(2)}, ${(d.changed * 100).toFixed(1)}% of pixels`;
							if (status === 'fail') {
								// is it the build, or does the baseline not show this map the same way twice?
								await restart(build);
								const again = await attempt(ctx.baseline, id, map);
								if (again.picture && pictureVerdict(await (await session(ctx.baseline, id)).difference(base.picture, again.picture)) === 'fail') { status = 'warn'; detail += ' (the baseline differs from itself here too)'; }
								await restart(ctx.baseline);
								keepPicture(path.join(ctx.out, 'pictures', `${id}-${map}-${ctx.baseline.name}.png`), base.picture);
								keepPicture(path.join(ctx.out, 'pictures', `${id}-${map}-${build.name}.png`), got.picture);
							}
							if (fresh.length) { status = 'fail'; detail = `new errors: ${fresh.slice(0, 3).join(' | ')}`; }
							if (got.entities !== base.entities) { status = 'fail'; detail = `${got.entities} entities, the baseline has ${base.entities}`; }
							ctx.add({ suite: 'maps', name: key, build: build.name, status, detail: status === 'pass' ? '' : detail });
						}
					}
				}
				ctx.step(mapsStep(build, id, list));
				await restart(build);
			}
		}
	} finally {
		for (const s of sessions.values()) await s.close();
	}
	for (const build of ctx.candidates) {
		const pairs = Object.entries(loads).filter(([key]) => key.startsWith(`${build.name} `)).map(([, v]) => v);
		const speed = speedVerdict(pairs.map((p) => p[0]), pairs.map((p) => p[1]), { tolerance: 0.1, lowerIsBetter: true });
		ctx.add({ suite: 'maps', name: 'time to load a map', build: build.name, status: speed.status === 'fail' ? 'warn' : 'pass', figure: true, detail: `${pct(speed.ratio)} as fast over ${speed.rounds} maps (${pct(speed.low)} to ${pct(speed.high)})` });
	}
}

// the same scripted play: walking, turning, firing three weapons, then the world saved
const playScript = (map, name) => ['unpause', 'host_framerate 0.02', 'sv_cheats 1', CONSOLE_AWAY, `map ${map}`, ...waits(30), 'god', 'impulse 101', ...waits(20), '+forward', ...waits(60), '-forward', '+left', ...waits(20), '-left',
	'+attack', ...waits(40), '-attack', 'weapon_shotgun', ...waits(30), '+attack', ...waits(30), '-attack', '+back', ...waits(30), '-back', 'weapon_handgrenade', ...waits(20), '+attack', ...waits(20), '-attack', ...waits(150), `save ${name}`, ...waits(5), 'viewpos', 'pause'];
const PLAYS = { hc: ['t0a0', 't0a0b'], uplink: ['hldemo1'], dayone: ['c1a0', 'c1a2'], hl1: ['c1a0', 'c2a2', 'c2a5', 'c3a1a'], opfor: ['of1a1', 'of1a2'] };

// where the player stands, as viewpos says it
const positionIn = (lines) => /org \(([^)]*)\)/.exec(lines.filter((line) => line.includes('org (')).pop() ?? '')?.[1].trim() ?? '';

async function play(session, map, name) {
	await session.news();
	await session.script(playScript(map, name), { timeout: 120000 });
	await sleep(400);
	const lines = await session.news();
	const save = await session.read(`/rodir/${session.folder}/save/${name}.sav`);
	return { save, position: positionIn(lines) };
}

/** The same scripted play, at a fixed step and with the random numbers seeded alike, ends in the same saved world, byte for byte (but for comparableSave's one address). */
export async function determinismSuite(ctx) {
	for (const id of ctx.entries) {
		const maps = (PLAYS[id] ?? []).filter((map) => ctx.maps[id].includes(map)); // (an entry with no scripted play of its own is left to the other suites)
		// the engine runs each play itself as it starts, so it begins on the same frame on every run (a command typed from outside comes whenever it happens to, and each frame before it draws random
		// numbers), and with no sound: a sound ends when the audio device says so, not after a number of frames, and its end draws random numbers that the game's own logic then does not get
		let played = 0;
		const plays = async (build) => {
			const session = await openBrowser({ virtual: true, args: ['-nosound'] });
			try {
				const results = new Map();
				for (const map of maps) {
					ctx.part(`determinism ${id}`, played++ / (maps.length * (2 + ctx.candidates.length)));
					// (the engine runs the script before the entry's own map is up, where a `map` is lost: the play's own map is asked for once a game is there)
					await session.start(ctx.url(build), id, { lines: [...waits(100), ...playScript(map, 'det')] });
					await sleep(400);
					const save = await session.read(`/rodir/${session.folder}/save/det.sav`);
					results.set(map, { save, reached: Boolean(save) && mapsOfSave(save).includes(map), position: positionIn(await session.log()) });
				}
				return results;
			} finally {
				await session.close();
			}
		};
		try {
			const results = await plays(ctx.baseline);
			// the baseline against itself first: where it does not repeat, a difference says nothing
			const again = await plays(ctx.baseline);
			const same = (a, b) => comparableSave(a).equals(comparableSave(b));
			const stable = new Set(maps.filter((map) => again.get(map).save && results.get(map).save && same(results.get(map).save, again.get(map).save)));
			for (const map of maps.filter((map) => !stable.has(map))) ctx.add({ suite: 'determinism', name: `${id}/${map}: the baseline repeats itself`, build: ctx.baseline.name, status: 'warn', detail: 'two runs of the baseline save different games' });
			for (const build of ctx.candidates) {
				const own = await plays(build);
				for (const map of maps) {
					const got = own.get(map), want = results.get(map);
					const name = `${id}/${map}`;
					if (!want.save) ctx.add({ suite: 'determinism', name, build: build.name, status: 'skip', detail: 'the baseline saved nothing' });
					else if (!got.save) ctx.add({ suite: 'determinism', name, build: build.name, status: 'fail', detail: 'no saved game' });
					else if (!want.reached || !got.reached) ctx.add({ suite: 'determinism', name, build: build.name, status: 'fail', detail: `the play did not reach the map: the saves hold ${mapsOfSave(want.save).join(' ')} and ${mapsOfSave(got.save).join(' ')}` });
					else if (same(got.save, want.save)) ctx.add({ suite: 'determinism', name, build: build.name, status: 'pass' });
					else ctx.add({ suite: 'determinism', name, build: build.name, status: stable.has(map) ? 'fail' : 'warn',
						detail: `the saved game differs (${want.save.length} and ${got.save.length} bytes; position ${want.position} and ${got.position})${stable.has(map) ? '' : ', and the baseline does not repeat here either'}` });
				}
			}
		} catch (error) {
			ctx.add({ suite: 'determinism', name: id, build: ctx.candidates.map((b) => b.name).join(','), status: 'fail', detail: error.message });
		}
		ctx.step(`determinism ${id}: ${maps.length} plays`);
	}
}

/** Saved games made by one build load in the other, where the player stood: a player's saves outlive an update, and a roll back. */
export async function savesSuite(ctx) {
	const loaded = (session, name) => [CONSOLE_AWAY, `load ${name}`, ...waits(60), 'viewpos', 'pause'];
	for (const id of ctx.entries) {
		const map = PLAYS[id]?.find((m) => ctx.allMaps[id].includes(m)); // (also where --maps takes only the first few maps)
		if (!map) continue;
		const sessions = new Map();
		let loads = 0;
		const of = async (build) => { if (!sessions.has(build.name)) { const s = await openBrowser({ virtual: true }); sessions.set(build.name, s); await s.start(ctx.url(build), id); } return sessions.get(build.name); };
		try {
			for (const build of ctx.candidates) {
				for (const [from, to] of [[ctx.baseline, build], [build, ctx.baseline]]) {
					const name = `${id}: saved by ${from.name}, loaded by ${to.name}`;
					ctx.part(`saves ${id}`, loads++ / (ctx.candidates.length * 2));
					const file = saveName('cross');
					const made = await play(await of(from), map, file);
					if (!made.save) { ctx.add({ suite: 'saves', name, build: build.name, status: 'fail', detail: 'no saved game' }); continue; }
					const session = await of(to);
					await session.write(`/rodir/${session.folder}/save/${file}.sav`, made.save);
					await session.news();
					const mark = session.chrome.logs.length;
					await session.script(loaded(session, file), { timeout: 90000 });
					await sleep(400);
					const lines = await session.news();
					const position = positionIn(lines);
					const spawned = lines.some((line) => new RegExp(`Loading game from save/${map}\\.HL1`, 'i').test(line)), thrown = session.thrown(mark);
					ctx.add({ suite: 'saves', name, build: build.name, status: thrown.length || !spawned || position !== made.position ? 'fail' : 'pass',
						detail: thrown[0] ?? (!spawned ? 'the game did not load' : position !== made.position ? `loaded at ${position}, saved at ${made.position}` : '') });
				}
			}
		} catch (error) {
			ctx.add({ suite: 'saves', name: id, build: ctx.candidates.map((b) => b.name).join(','), status: 'fail', detail: error.message });
		} finally {
			for (const s of sessions.values()) await s.close();
		}
		ctx.step(`saves ${id}`);
	}
}

// frames of the same scripted play on maps of different weight: at a fixed step and with the random numbers seeded alike, every build simulates and draws the same scene, so only the time differs
const SCENES = [['hl1', 'c1a0'], ['hl1', 'c2a5'], ['hl1', 'c4a1'], ['hc', 't0a0'], ['opfor', 'of1a1']];
const FRAMES = 1100;
// (no fps_max or gl_vsync: the browser is told not to wait for the screen, and changing either stops the game in this port)
const sceneScript = (map) => ['unpause', 'host_framerate 0.02', 'sv_cheats 1', CONSOLE_AWAY, `map ${map}`, ...waits(60), 'god', 'impulse 101', ...waits(30), 'echo regress-frames-begin',
	'+forward', ...waits(120), '-forward', '+left', ...waits(90), '-left', 'weapon_shotgun', ...waits(40), '+attack', ...waits(150), '-attack', '+forward', '+right', ...waits(120), '-right', '-forward', 'weapon_9mmAR', ...waits(40), '+attack', ...waits(150), '-attack', ...waits(390), 'echo regress-frames-end', 'pause'];

const present = (ctx, list) => list.filter(([id, map]) => ctx.entries.includes(id) && ctx.maps[id].includes(map));
const scenesOf = (ctx) => present(ctx, SCENES);

// the software renderer draws on the processor, where the options of a build tell the most. Only a build that offers it takes part, the first of those as the one to compare with
const SOFT_SCENES = [['hl1', 'c1a0'], ['hl1', 'c2a5']];
const passesOf = (ctx) => [
	{ label: '', renderer: 'webgl2', scenes: scenesOf(ctx), builds: ctx.builds },
	{ label: ', software renderer', renderer: 'soft', scenes: present(ctx, SOFT_SCENES), builds: ctx.builds.filter((build) => fs.existsSync(path.join(build.site, 'xash3d', 'libref_soft.wasm'))) }
].filter((pass) => pass.scenes.length && pass.builds.length > 1);

async function timed(session, map) {
	await session.news();
	// (the frames not done in four minutes, under five a second: the page is stuck)
	const ms = await session.timed(sceneScript(map), 'regress-frames-begin', 'regress-frames-end', { timeout: 240000 });
	await sleep(300);
	// (a trap in the engine's frames need not stop the log at once: an error makes the figure worthless)
	const thrown = session.thrown();
	if (thrown.length) throw new Error(thrown[0]);
	return FRAMES / (ms / 1000);
}

/** How fast each build simulates and draws the same frames, the builds taken in turn and in a changing order, when the computer is quiet. */
export async function perfSuite(ctx) {
	const passes = passesOf(ctx);
	const fps = new Map(); // build, scene -> a figure a round
	const note = [];
	const faults = new Map(); // build and renderer -> how often the page did not play: after two it is not waited for again
	const keyOf = (build, map, pass) => `${build.name} ${map}${pass.label}`;
	for (let round = 0; round < ctx.rounds; round++) {
		for (const pass of passes) {
			const order = [...pass.builds];
			if (round % 2) order.reverse();
			for (const build of order) {
				if (faults.get(`${build.name}${pass.label}`) >= 2) continue;
				ctx.waiting?.('for a quiet computer');
				const busy = await waitQuiet(ctx.quiet, 600);
				ctx.waiting?.(null);
				const session = await openBrowser({ uncapped: true, width: 1280, height: 720, renderer: pass.renderer });
				try {
					for (const [id, map] of pass.scenes) {
						if (session.entry !== id) await session.start(ctx.url(build), id);
						// (a figure of the other renderer would pass for this one's)
						if (pass.renderer === 'soft' && await session.cvarText('r_refdll_loaded') !== 'soft') throw new Error('the software renderer did not start');
						await timed(session, map); // (a first pass: the browser compiles what the scene needs)
						const value = await timed(session, map);
						const key = keyOf(build, map, pass);
						if (!fps.has(key)) fps.set(key, []);
						fps.get(key)[round] = value;
						note.push({ round, build: build.name, renderer: pass.renderer, map, fps: value, busy: Math.round(busy) });
					}
				} catch (error) {
					// (a page that stops or throws is a fault of the build, not a rough measurement)
					faults.set(`${build.name}${pass.label}`, (faults.get(`${build.name}${pass.label}`) ?? 0) + 1);
					ctx.add({ suite: 'speed', name: `round ${round + 1}${pass.label}`, build: build.name, status: 'fail', detail: session.thrown()[0] ?? error.message });
				} finally {
					await session.close();
				}
				ctx.step(`speed round ${round + 1}/${ctx.rounds} ${build.name}${pass.label} (computer ${busy.toFixed(0)}% busy): ${pass.scenes.map(([, map]) => fps.get(keyOf(build, map, pass))?.[round]?.toFixed(0)).join(' ')} fps`);
				fs.writeFileSync(path.join(ctx.out, 'speed-rounds.json'), JSON.stringify(note, null, '\t'));
			}
		}
	}
	for (const pass of passes) {
		const [baseline, ...candidates] = pass.builds;
		for (const build of candidates) {
			const overall = [];
			for (const [id, map] of pass.scenes) {
				const base = fps.get(keyOf(baseline, map, pass)) ?? [], own = fps.get(keyOf(build, map, pass)) ?? [];
				const speed = speedVerdict(base, own, { tolerance: 0.05 });
				base.forEach((value, round) => { (overall[round] ??= []).push(own[round] / value); });
				ctx.add({ suite: 'speed', name: `${id} ${map}${pass.label}`, build: build.name, status: speed.status, figure: true,
					detail: `${pct(speed.ratio)} (${pct(speed.low)} to ${pct(speed.high)}), median ${median(own.filter(Number.isFinite)).toFixed(0)} against ${median(base.filter(Number.isFinite)).toFixed(0)} fps${baseline === ctx.baseline ? '' : ` of ${baseline.name}`}` });
			}
			const geometric = overall.map((ratios) => Math.exp(ratios.reduce((sum, r) => sum + Math.log(r), 0) / ratios.length)).filter(Number.isFinite);
			const all = speedVerdict(geometric.map(() => 1), geometric, { tolerance: 0.05 });
			ctx.add({ suite: 'speed', name: `all scenes${pass.label}`, build: build.name, status: all.status, figure: true, detail: `${pct(all.ratio)} (${pct(all.low)} to ${pct(all.high)}) over ${all.rounds} rounds${baseline === ctx.baseline ? '' : `, against ${baseline.name}`}` });
		}
	}
}

/** The sound of a scene played: about as loud as the baseline's, and not silent. */
export async function soundSuite(ctx) {
	const [scene] = scenesOf(ctx);
	if (!scene) return;
	const [id, map] = scene, heard = {};
	const play = async (build, seed = 0) => {
		const session = await openBrowser({ virtual: true, seed });
		try {
			await session.start(ctx.url(build), id);
			await session.soundReset();
			await session.script(playScript(map, 'sound'), { timeout: 180000 });
			await sleep(2000);
			const sound = await session.sound();
			await session.news();
			await session.script([...marked('sounds', 'soundlist'), ...framesOf(2)]);
			await sleep(400);
			sound.loaded = soundsIn(between(await session.news(), 'sounds'));
			return sound;
		} finally {
			await session.close();
		}
	};
	const played = (build, seed) => play(build, seed).catch(() => play(build, seed)); // (once more in a new browser before it counts)
	for (const build of ctx.builds) {
		heard[build.name] = await played(build);
		ctx.step(`sound ${build.name}: rms ${heard[build.name].rms.toFixed(4)}`);
	}
	const base = heard[ctx.baseline.name];
	for (const build of ctx.candidates) {
		const own = heard[build.name], ratio = own.rms / base.rms;
		ctx.add({ suite: 'sound', name: `${id} ${map}`, build: build.name, status: !base.rms ? 'skip' : ratio > 0.8 && ratio < 1.25 ? 'pass' : 'fail', figure: true,
			detail: `loudness ${own.rms.toFixed(4)} against ${base.rms.toFixed(4)} (${pct(ratio)}), peak ${own.peak.toFixed(2)} against ${base.peak.toFixed(2)}` });
	}
	// (which of a sound's variants plays, and who speaks up, is chance: where the loaded sounds differ, both builds again with other seeds, and only what they all show counts)
	for (const build of ctx.candidates) {
		let diffs = resourceDiffs('sound', base.loaded, heard[build.name].loaded);
		for (const seed of CHANCE) {
			if (!diffs.length) break;
			diffs = steady(diffs, (await played(ctx.baseline, seed)).loaded, (await played(build, seed)).loaded);
		}
		ctx.add({ suite: 'sound', name: `${id} ${map}: sounds loaded`, build: build.name, status: diffs.length ? 'fail' : 'pass', detail: summarise(diffs), diffs });
	}
}

// the checks of the repository that look at the patched parts of the engine, run on each candidate's site
const CHECKS = [['video-options'], ['main-menu'], ['pause'], ['keys', '--profiles=new'], ['controls'], ['cursor'], ['heading-travel'], ['mouse'], ['touch'], ['menu-art'], ['hover'], ['howto-touch'], ['capture'], ['title'], ['video'], ['menu'], ['renderer']];

// what the run reports for each of these, and so what its estimate is made from: the steps known before they start
const mapsStep = (build, id, list) => `maps ${build.name} ${id}: ${list.length}`;
const checkStep = (name, build) => `check ${name} on ${build.name}`;
const guardsStep = (build) => `guards ${build.name}`;
export const suiteSteps = {
	maps: (ctx) => ctx.entries.flatMap((id) => ctx.builds.map((build) => mapsStep(build, id, ctx.maps[id]))),
	determinism: (ctx) => ctx.entries.map((id) => `determinism ${id}`),
	checks: (ctx) => ctx.candidates.flatMap((build) => CHECKS.map(([name]) => checkStep(name, build))),
	guards: (ctx) => ctx.candidates.map(guardsStep)
};

// (`step`: the step of the run that this program is, whose estimate takes what the program says of itself)
function runCheck(ctx, build, [name, ...args], step) {
	return new Promise((resolve) => {
		const child = execFile(process.execPath, [path.join(wasm, `${name}-check.mjs`), `--data=${build.data}`, `--docs=${build.site}`, ...args], { timeout: 45 * 60000, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
			const log = `${stdout}${stderr}`;
			fs.mkdirSync(path.join(ctx.out, 'checks'), { recursive: true });
			fs.writeFileSync(path.join(ctx.out, 'checks', `${name}-${build.name}.log`), log);
			const misses = log.split('\n').filter((line) => /^(MISS|FAIL|not ok)|Error:/.test(line));
			resolve({ ok: !error, detail: error ? misses.slice(0, 2).join(' | ') || error.message.slice(0, 200) : '', log });
		});
		let rest = '';
		if (step) child.stdout.on('data', (text) => {
			const said = `${rest}${text}`.split('\n');
			rest = said.pop();
			const last = said.map((line) => readProgress(line.trim())).filter(Boolean).at(-1);
			if (last?.total) ctx.part(step, last.done / last.total, last.left);
		});
	});
}

export async function checksSuite(ctx) {
	const onBaseline = new Map();
	for (const build of ctx.candidates) {
		for (const check of CHECKS) {
			const result = await runCheck(ctx, build, check, checkStep(check[0], build));
			let status = result.ok ? 'pass' : 'fail', detail = result.detail;
			if (!result.ok) {
				if (!onBaseline.has(check[0])) onBaseline.set(check[0], await runCheck(ctx, ctx.baseline, check));
				if (!onBaseline.get(check[0]).ok) { status = 'warn'; detail = `fails on the baseline too: ${detail}`; }
			}
			ctx.add({ suite: 'checks', name: check[0], build: build.name, status, detail });
			ctx.step(`${checkStep(check[0], build)}: ${status}`);
		}
	}
}

/** Faults that were found late, each with its guard (wasm/guards-check.mjs): judged on a build by itself, since a fault that both builds share shows in no comparison of them. The baseline is asked only
 * about what a build missed, for whether it missed that too. */
export async function guardsSuite(ctx) {
	const entries = `--entries=${ctx.entries.join(',')}`, judged = [];
	const run = async (build, ...more) => {
		const { log } = await runCheck(ctx, build, ['guards', entries, ...more], guardsStep(build));
		const found = guardVerdicts(log, { baseline: build === ctx.baseline });
		for (const result of found) ctx.add({ suite: 'guards', build: build.name, ...result });
		ctx.step(guardsStep(build));
		return found;
	};
	for (const build of ctx.candidates) judged.push(...await run(build));
	const missed = missedGuards(judged);
	if (missed) await run(ctx.baseline, `--only=${missed}`);
}

export const SUITES = { static: staticSuite, boot: bootSuite, maps: mapsSuite, determinism: determinismSuite, saves: savesSuite, speed: perfSuite, sound: soundSuite, checks: checksSuite, guards: guardsSuite };
