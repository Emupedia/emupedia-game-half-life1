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
import { complaintKey, mapsIn, median, newComplaints, parseBuild, pictureVerdict, report, speedVerdict, verdict } from '../regress/analyze.mjs';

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

test('a file that the history never had is an error that names it', async () => {
	const { data, site, same } = fixture();
	await assert.rejects(dataFor(site([{ url: 'hc.zip', bytes: 3, sha256: 'x'.repeat(64) }, same]), data, path.join(tempFolder('regress-out-'), 'data')), /hc\.zip/);
});
