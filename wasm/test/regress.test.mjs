// The parts of the regression harness (wasm/regress/) that can be tried without a browser: how builds are named, how what a build says is compared with what the baseline said, how speed is judged from
// repeated runs, how the pictures and saved games of two builds are judged, and the verdict. The harness itself needs the game data and a graphics card: `node wasm/regress.mjs`.
//
//   node --test wasm/test/regress.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { dataFor } from '../regress/data.mjs';
import { tempFolder } from './temp-fixture.mjs';
import { comparableSave, complaintKey, loudness, mapsIn, mapsOfSave,median, newComplaints, parseBuild, pictureVerdict, pixelDifference, report, resultsOf, speedVerdict, verdict } from '../regress/analyze.mjs';

test('a build is named with where it comes from: a commit\'s docs, a build folder to pack, or a site folder', () => {
	assert.deepEqual(parseBuild('old=rev:b67a830a'), { name: 'old', kind: 'rev', at: 'b67a830a' });
	assert.deepEqual(parseBuild('size=work:../hl1-engine-build/size'), { name: 'size', kind: 'work', at: '../hl1-engine-build/size' });
	assert.deepEqual(parseBuild('now=site:docs'), { name: 'now', kind: 'site', at: 'docs' });
	for (const bad of ['docs', 'x=', 'x=tar:file', '=site:docs', 'a b=site:docs']) assert.throws(() => parseBuild(bad), /name=rev:|name=work:/, bad);
});

test('two complaints are the same when only times, addresses and counts differ', () => {
	assert.equal(complaintKey('[12:00:01] Error: could not load sprite (0x1f3a) after 0.54 seconds'), complaintKey('[13:44:09] Error: could not load sprite (0x88) after 1.2 seconds'));
	assert.notEqual(complaintKey('Error: could not load sound a.wav'), complaintKey('Error: could not load sound b.wav'));
});

test('only the complaints that the baseline does not make are new', () => {
	const base = ['[1] Error: could not load sound x.wav', 'Note: allocated 2000 verts'];
	const found = newComplaints(base, ['[9] Error: could not load sound x.wav', 'Note: allocated 2400 verts', 'Host_Error: bad edict', 'Host_Error: bad edict']);
	assert.deepEqual(found, ['Host_Error: bad edict']);
});

test('the median of an even count is between the two middle values', () => {
	assert.equal(median([3, 1, 2]), 2);
	assert.equal(median([4, 1, 3, 2]), 2.5);
	assert.ok(Number.isNaN(median([])));
});

test('speed is judged by rounds of the two builds taken one after the other: slower only when the whole interval says so', () => {
	// frames a second, a round each; the machine's load moves both of a round together
	const base = [100, 80, 120, 90, 110, 95, 105, 85];
	const same = speedVerdict(base, base.map((fps, i) => fps * (i % 2 ? 1.01 : 0.99)), { tolerance: 0.05 });
	assert.equal(same.status, 'pass');
	assert.ok(Math.abs(same.ratio - 1) < 0.02 && same.low <= same.ratio && same.ratio <= same.high, JSON.stringify(same));
	const slower = speedVerdict(base, base.map((fps) => fps * 0.88), { tolerance: 0.05 });
	assert.equal(slower.status, 'fail');
	assert.ok(Math.abs(slower.ratio - 0.88) < 0.001);
	// noisy rounds around the limit: neither can be said
	const unsure = speedVerdict(base, [112, 66, 118, 80, 118, 80, 112, 74], { tolerance: 0.05 });
	assert.equal(unsure.status, 'warn', JSON.stringify(unsure));
	// a time is better when it is less
	assert.equal(speedVerdict([10, 11, 10, 12], [13, 14.3, 13, 15.6], { tolerance: 0.05, lowerIsBetter: true }).status, 'fail');
	assert.equal(speedVerdict([10], [10], {}).status, 'warn', 'one round decides nothing');
	assert.deepEqual(speedVerdict(base, base, {}), speedVerdict(base, base, {}), 'the same numbers give the same interval');
});

test('two pictures are the same when their pixels are about the same, and a few moved edges do not count', () => {
	assert.equal(pictureVerdict({ mean: 0.2, changed: 0.001 }), 'pass');
	assert.equal(pictureVerdict({ mean: 4, changed: 0.001 }), 'fail');
	assert.equal(pictureVerdict({ mean: 0.9, changed: 0.03 }), 'fail');
});

test('a change of colour that keeps the brightness is a difference between two pictures', () => {
	const rgba = (...pixels) => Uint8ClampedArray.from(pixels.flatMap((p) => [...p, 255]));
	const grey = rgba([100, 100, 100], [100, 100, 100]);
	assert.deepEqual(pixelDifference(grey, grey), { mean: 0, changed: 0, touched: 0 });
	// the same sum of the three, and half the pixels greener
	assert.deepEqual(pixelDifference(grey, rgba([100, 100, 100], [70, 160, 70])), { mean: 30, changed: 0.5, touched: 0.5 });
	// a pixel that is off by little counts as touched and not as changed
	assert.deepEqual(pixelDifference(grey, rgba([100, 101, 100], [100, 100, 100])), { mean: 0.5, changed: 0, touched: 0.5 });
});

test('the maps of an archive are its maps/*.bsp, wherever the archive puts them', () => {
	const names = ['valve/maps/c0a0.bsp', 'valve/maps/C1A0.BSP', 'valve/maps/c0a0.txt', 'valve/sound/x.wav', 'gearbox/maps/of1a1.bsp', 'maps/t0a0.bsp'];
	assert.deepEqual(mapsIn(names), ['c0a0', 'c1a0', 'of1a1', 't0a0']);
	assert.deepEqual(mapsIn(['c0a0.bsp', 'readme.txt'], 'valve/maps/'), ['c0a0']);
});

test('one failure makes the build not ready, a warning is said, and what was skipped is not a pass', () => {
	const results = [{ suite: 'boot', name: 'hc', build: 'b', status: 'pass' }, { suite: 'perf', name: 'corridor', build: 'b', status: 'warn', detail: 'unsure' }];
	assert.equal(verdict(results).word, 'ready, with warnings');
	assert.equal(verdict([...results, { suite: 'maps', name: 'c0a0', build: 'b', status: 'fail', detail: 'crashed' }]).word, 'not ready');
	assert.equal(verdict([{ suite: 'boot', name: 'hc', build: 'b', status: 'pass' }]).word, 'ready');
	assert.equal(verdict([]).word, 'not measured');
	assert.equal(verdict([{ suite: 'audio', name: 'x', build: 'b', status: 'skip' }]).word, 'not measured');
});

test('the report says the verdict of each build, its failures and warnings, and how long it took', () => {
	const text = report({ baseline: 'old', builds: ['old', 'speed'], results: [{ suite: 'maps', name: 'c0a0', build: 'speed', status: 'fail', detail: 'Host_Error' }, { suite: 'boot', name: 'hc', build: 'speed', status: 'pass' }], seconds: 90 });
	assert.match(text, /speed.*not ready/);
	assert.match(text, /maps.*c0a0.*Host_Error/);
	assert.match(text, /1 min 30 s/);
});

test('a failure of a suite that was trying several builds at once counts against each of them', () => {
	const results = [{ suite: 'boot', name: 'hc', build: 'speed', status: 'pass' }, { suite: 'boot', name: 'hc', build: 'size', status: 'pass' }, { suite: 'boot', name: 'the suite itself', build: 'speed,size', status: 'fail', detail: 'Chrome did not start' }];
	const text = report({ baseline: 'old', builds: ['old', 'speed', 'size'], results, seconds: 90 });
	assert.match(text, /## speed: not ready[\s\S]*boot the suite itself: Chrome did not start[\s\S]*## size: not ready[\s\S]*boot the suite itself: Chrome did not start/);
	assert.equal(verdict(resultsOf(results, 'size')).word, 'not ready');
	assert.equal(resultsOf(results, 'siz').length, 0); // (a name that another name begins with is another build)
});

// a saved game as the engine lays it out: each map's file under its name, with a table of the names of its fields, and each field as its size, the number of its name and its value
function savedGame(maps) {
	const int = (value) => { const b = Buffer.alloc(4); b.writeInt32LE(value); return b; };
	const files = maps.flatMap(({ map, fields }) => {
		const names = ['', ...Object.keys(fields)], tokens = Buffer.from(names.map((name) => `${name}\0`).join(''), 'latin1');
		const values = Object.values(fields).map((value, i) => { const b = Buffer.alloc(8); b.writeInt16LE(4, 0); b.writeInt16LE(i + 1, 2); b.writeInt32LE(value, 4); return b; });
		const body = Buffer.concat([Buffer.from('VALV'), int(113), int(0), int(1), int(names.length), int(tokens.length), tokens, ...values]);
		const file = (ending, bytes) => {
			const name = Buffer.alloc(260);
			name.write(`${map}.${ending}`);
			return Buffer.concat([name, int(bytes.length), bytes]);
		};
		return [file('HL1', body), file('HL2', Buffer.from('the client\'s part'))]; // (the engine keeps others beside it)
	});
	const names = Buffer.from('mapName\0'), data = Buffer.from('the header of the save, ending in a name'); // (with no byte between it and what follows that could end a name)
	return Buffer.concat([Buffer.from('JSAV'), int(113), int(data.length), int(1), int(names.length), names, data, ...files]);
}

test('a saved game says which maps it holds', () => {
	assert.deepEqual(mapsOfSave(savedGame([{ map: 'c1a0', fields: { health: 1 } }, { map: 'C2A5', fields: {} }])), ['c1a0', 'c2a5']);
});

test('two saved games are compared without the map\'s team, which is an address that the game saves as a number; everything else counts', () => {
	const save = (team, health) => savedGame([{ map: 'of0a0', fields: { team, health } }]);
	assert.ok(!save(100, 50).equals(save(200, 50)));
	assert.ok(comparableSave(save(100, 50)).equals(comparableSave(save(200, 50))));
	assert.ok(!comparableSave(save(100, 50)).equals(comparableSave(save(100, 51))));
	// (the number of a name is each file's own)
	const two = (team) => savedGame([{ map: 'a', fields: { health: 7 } }, { map: 'b', fields: { health: 7, team } }]);
	assert.ok(comparableSave(two(1)).equals(comparableSave(two(2))));
	const original = save(100, 50), copy = Buffer.from(original);
	comparableSave(original);
	assert.ok(original.equals(copy), 'the save itself is not touched');
});

// a data folder with a history, and a site whose games.js names the files of one moment of it
function fixture() {
	const data = tempFolder('regress-data-'), git = (...args) => execFileSync('git', ['-C', data, '-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args]);
	const put = (name, text) => { fs.writeFileSync(path.join(data, name), text); return { url: name, bytes: Buffer.byteLength(text), sha256: crypto.createHash('sha256').update(text).digest('hex') }; };
	git('init', '-q');
	const older = put('hc.zip', 'the first archive'), same = put('other.zip', 'never changed');
	git('add', '.'); git('commit', '-q', '-m', 'first');
	const newer = put('hc.zip', 'the archive with more in it');
	git('add', '.'); git('commit', '-q', '-m', 'second');
	fs.mkdirSync(path.join(data, 'media'));
	fs.writeFileSync(path.join(data, 'media', 'a.mp4'), 'a film');
	const site = (files) => {
		const folder = tempFolder('regress-site-');
		fs.writeFileSync(path.join(folder, 'games.js'), `export const GAMES = [{ id: 'hc', files: ${JSON.stringify(files)} }];\n`);
		return folder;
	};
	return { data, site, older, newer, same };
}

test('a build gets the data folder itself when every file it names is there as it names it', async () => {
	const { data, site, newer, same } = fixture();
	assert.equal(await dataFor(site([newer, same]), data, path.join(tempFolder('regress-out-'), 'data')), data);
});

test('a build that was published with an older file gets a folder of its own, with that file from the data folder\'s history and the rest as they are', async () => {
	const { data, site, older, same } = fixture();
	const own = await dataFor(site([older, same]), data, path.join(tempFolder('regress-out-'), 'data'));
	assert.notEqual(own, data);
	assert.equal(fs.readFileSync(path.join(own, 'hc.zip'), 'utf8'), 'the first archive');
	assert.equal(fs.readFileSync(path.join(own, 'other.zip'), 'utf8'), 'never changed');
	assert.equal(fs.readFileSync(path.join(own, 'media', 'a.mp4'), 'utf8'), 'a film');
	assert.equal(fs.readFileSync(path.join(data, 'hc.zip'), 'utf8'), 'the archive with more in it'); // (the data folder is not touched)
});

test('a folder of its own also has what the page takes without games.js naming it, and nothing of the data folder is written to', async () => {
	const { data, site, older, same } = fixture();
	fs.writeFileSync(path.join(data, 'click.wav'), 'a click'); // (the menu's sound is such a file)
	const out = tempFolder('regress-out-');
	const own = await dataFor(site([older, same]), data, path.join(out, 'data'));
	assert.equal(fs.readFileSync(path.join(own, 'click.wav'), 'utf8'), 'a click');
	assert.equal(await dataFor(site([older, same]), data, path.join(out, 'data')), own); // (made again over itself)
	assert.equal(fs.readFileSync(path.join(own, 'hc.zip'), 'utf8'), 'the first archive');
	assert.equal(fs.readFileSync(path.join(data, 'hc.zip'), 'utf8'), 'the archive with more in it');
});

test('how loud it is does not fall when another audio context that says nothing reaches the speakers too', () => {
	const engine = { squares: 40, samples: 1000, peak: 0.9 }, silent = { squares: 0, samples: 1000, peak: 0 };
	assert.deepEqual(loudness([engine]), { rms: 0.2, peak: 0.9 });
	assert.deepEqual(loudness([silent, engine]), { rms: 0.2, peak: 0.9 });
	assert.deepEqual(loudness([engine, { squares: 40, samples: 1000, peak: 0.5 }]), { rms: Math.sqrt(0.08), peak: 0.9 }); // (two that sound are louder than one)
	assert.deepEqual(loudness([]), { rms: 0, peak: 0 });
	assert.deepEqual(loudness([{ squares: 0, samples: 0, peak: 0 }]), { rms: 0, peak: 0 });
});

test('a file that the history never had is an error that names it', async () => {
	const { data, site, same } = fixture();
	await assert.rejects(dataFor(site([{ url: 'hc.zip', bytes: 3, sha256: 'x'.repeat(64) }, same]), data, path.join(tempFolder('regress-out-'), 'data')), /hc\.zip/);
});

test('each line of the guards is a result of its own: a miss fails a candidate and is a known fault of the baseline, and guards that did not run fail', async () => {
	const { guardVerdicts } = await import('../regress/analyze.mjs');
	const log = 'noise of the browser\n19:58:03 ok    quit: from the menu goes back to the start page (webgl2)  \n19:59:00 MISS  colour: what is drawn behind a dialog is an even grey  mean colour 8/6/8\n';
	assert.deepEqual(guardVerdicts(log, { baseline: false }), [
		{ name: 'quit: from the menu goes back to the start page (webgl2)', status: 'pass', detail: '' },
		{ name: 'colour: what is drawn behind a dialog is an even grey', status: 'fail', detail: 'mean colour 8/6/8' }
	]);
	assert.deepEqual(guardVerdicts(log, { baseline: true }).map((result) => result.status), ['pass', 'warn']);
	assert.deepEqual(guardVerdicts('Error: no browser\n', { baseline: true }), [{ name: 'the guards', status: 'fail', detail: 'they did not run' }]);
});

test('the baseline\'s guards are asked for only what a build missed, and for nothing when it missed nothing or its guards did not run', async () => {
	const { missedGuards } = await import('../regress/analyze.mjs');
	const miss = (name) => ({ name, status: 'fail' });
	assert.equal(missedGuards([miss('files: hc misses no file'), { name: 'quit: goes back', status: 'pass' }, miss('swap-huge: 2560 by 1440'), miss('files: hl1 misses no file')]), '^(files|swap-huge)$');
	assert.equal(missedGuards([{ name: 'quit: goes back', status: 'pass' }]), null);
	assert.equal(missedGuards([miss('the guards')]), null);
});

test('the entries that a build\'s page offers are read from its games.js, without those it has switched off', async () => {
	const { entriesOffered } = await import('../regress/data.mjs');
	const site = tempFolder('regress-site-');
	fs.writeFileSync(path.join(site, 'games.js'), 'export const GAMES = [{ id: \'hc\', files: [] }, { id: \'opfor\', disabled: true, files: [] }, { id: \'hl1\', files: [] }];\n');
	assert.deepEqual([...await entriesOffered(site, tempFolder('regress-out-'))], ['hc', 'hl1']);
});

test('items are worked on a few at once, each worker with what was made for it, which is closed when all is done', async () => {
	const { atOnce } = await import('../regress/scripts.mjs');
	const seen = [], closed = [];
	let running = 0, most = 0, made = 0, release;
	const others = new Promise((resolve) => { release = resolve; }); // (the first item is done only when the other four are: the slow one)
	await atOnce([1, 2, 3, 4, 5], 2, () => { const id = ++made; return { id, close: async () => closed.push(id) }; }, async (item, own) => {
		most = Math.max(most, ++running);
		await (item === 1 ? others : new Promise((resolve) => setImmediate(resolve)));
		seen.push([item, own.id]);
		if (seen.length === 4) release();
		running--;
	});
	assert.equal(most, 2);
	assert.deepEqual(seen.map(([item]) => item).sort(), [1, 2, 3, 4, 5]);
	assert.deepEqual(seen.filter(([, id]) => id === seen.find(([item]) => item === 1)[1]).map(([item]) => item), [1]); // (the slow one kept its worker to itself, and the other did the rest)
	assert.deepEqual(closed.sort(), [1, 2]);
});

test('an item that throws stops neither the others nor the closing, and is thrown when they are done', async () => {
	const { atOnce } = await import('../regress/scripts.mjs');
	const seen = [];
	let closed = 0;
	await assert.rejects(atOnce([1, 2, 3], 2, () => ({ close: async () => { closed++; } }), async (item) => {
		if (item === 1) throw new Error('the browser went');
		seen.push(item);
	}), /the browser went/);
	assert.deepEqual(seen, [2, 3]);
	assert.equal(closed, 2);
});

// a mod's maps are in its own archives, every one of them after the base game's: the last one alone was read, and an archive added after the maps hid them from the check of every map
test('the maps of an entry are looked for in all of its own archives, a mod\'s without the base game\'s', async () => {
	const { ownArchives } = await import('../regress/suites.mjs');
	const { GAMES } = await import('../web/games.js');
	const own = (id) => ownArchives(GAMES.find((game) => game.id === id)).map((file) => file.url);
	assert.deepEqual(own('opfor'), ['opfor.zip', 'opfor-extras.zip']);
	assert.deepEqual(own('op4'), ['op4.zip', 'op4maps.zip']);
	assert.deepEqual(own('bshift'), ['bshift.zip']);
	assert.deepEqual(own('hl1'), ['hl1.zip', 'hl1maps.zip', 'hl1-extras.zip']);
});
