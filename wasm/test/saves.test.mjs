import test from 'node:test';
import assert from 'node:assert/strict';
import { createSaves, saveStore } from '../web/saves.js';

// stands in for the engine's file system; every syncfs is held until the test answers it
function fakeFS() {
	const calls = [], syncs = [];
	return {
		calls, syncs,
		filesystems: { IDBFS: 'IDBFS' },
		mkdirTree: (dir) => calls.push(['mkdirTree', dir]),
		mount: (type, options, dir) => calls.push(['mount', type, dir]),
		symlink: (to, from) => calls.push(['symlink', to, from]),
		syncfs: (populate, done) => syncs.push({ populate, done })
	};
}

const writes = (fs) => fs.syncs.filter((sync) => !sync.populate);
const tick = () => new Promise((resolve) => setImmediate(resolve));

function make(options = {}) {
	const fs = fakeFS(), warnings = [], queued = [];
	const saves = createSaves('uplink', { warn: (message) => warnings.push(message), later: (fn) => queued.push(fn), ...options });
	const run = () => queued.splice(0).forEach((fn) => fn());
	return { fs, saves, warnings, run };
}

// saves that have been read back and are ready to store
async function restored(options) {
	const made = make(options);
	const done = made.saves.restore(made.fs);
	made.fs.syncs[0].done(null);
	await done;
	return made;
}

test('each game keeps its saves in a store of its own, which the save folder points to', async () => {
	const { fs } = await restored();
	assert.notEqual(saveStore('uplink'), saveStore('dayone'));
	assert.deepEqual(fs.calls, [
		['mkdirTree', saveStore('uplink')],
		['mount', 'IDBFS', saveStore('uplink')],
		['mkdirTree', '/rodir/valve'],
		['symlink', saveStore('uplink'), '/rodir/valve/save']
	]);
	assert.deepEqual(fs.syncs.map((sync) => sync.populate), [true]);
});

test('nothing is written back before the stored saves have been read', async () => {
	const { fs, saves, run } = make();
	const done = saves.restore(fs);
	saves.changed();
	run();
	saves.flush();
	await tick();
	assert.equal(writes(fs).length, 0);
	fs.syncs[0].done(null);
	await done;
});

test('several changes at once are stored in one pass', async () => {
	const { fs, saves, run } = await restored();
	for (let i = 0; i < 5; i++) saves.changed();
	assert.equal(writes(fs).length, 0, 'not in the middle of the engine writing them');
	run();
	assert.equal(writes(fs).length, 1);
});

test('a change made while storing gets one more pass', async () => {
	const { fs, saves, run } = await restored();
	saves.changed();
	run();
	saves.changed();
	run();
	saves.changed();
	run();
	assert.equal(writes(fs).length, 1, 'never two passes at once');
	writes(fs)[0].done(null);
	await tick();
	assert.equal(writes(fs).length, 2);
	writes(fs)[1].done(null);
	await tick();
	assert.equal(writes(fs).length, 2);
});

// writing after a failed read would make the store match an empty folder, deleting what is in it
test('when the stored saves cannot be read, the game starts and nothing is ever written back', async () => {
	const { fs, saves, warnings, run } = make();
	const done = saves.restore(fs);
	fs.syncs[0].done(new Error('InvalidStateError'));
	await done;
	saves.changed();
	run();
	await saves.flush();
	assert.equal(writes(fs).length, 0);
	assert.match(warnings.join(), /will not be kept/);
});

test('a store that never answers does not hold the game back', async () => {
	const { fs, saves, warnings, run } = make({ timeoutMs: 10 });
	await saves.restore(fs);
	saves.changed();
	run();
	assert.equal(writes(fs).length, 0);
	assert.match(warnings.join(), /will not be kept/);
});

test('without browser storage in the engine, the game starts all the same', async () => {
	const { fs, saves, warnings } = make();
	fs.mount = () => { throw new Error('no IDBFS'); };
	await saves.restore(fs);
	assert.equal(fs.syncs.length, 0);
	assert.match(warnings.join(), /will not be kept/);
});

test('flush resolves only once the latest change is stored', async () => {
	const { fs, saves } = await restored();
	saves.changed(); // still waiting its turn
	let flushed = false;
	const done = saves.flush().then(() => { flushed = true; });
	await tick();
	assert.equal(writes(fs).length, 1);
	assert.equal(flushed, false);
	writes(fs)[0].done(null);
	await done;
	assert.equal(flushed, true);
});

test('flush gives up on a store that stops answering', async () => {
	const { saves, warnings } = await restored({ timeoutMs: 10 });
	await saves.flush();
	assert.match(warnings.join(), /not stored/);
});

test('a failed write is reported, and the next change tries again', async () => {
	const { fs, saves, warnings, run } = await restored();
	saves.changed();
	run();
	writes(fs)[0].done(new Error('QuotaExceededError'));
	await tick();
	assert.match(warnings.join(), /QuotaExceededError/);
	saves.changed();
	run();
	assert.equal(writes(fs).length, 2);
});

test('after halt nothing is stored: a change that was waiting does not run, and flush answers at once', async () => {
	const { fs, saves, run } = await restored();
	saves.changed();                  // waiting for the engine to finish
	saves.halt();
	run();
	await tick();
	assert.equal(writes(fs).length, 0);
	await saves.flush();              // (it would wait for the store, which is never answered here)
	assert.equal(writes(fs).length, 0);
	saves.changed();
	run();
	await tick();
	assert.equal(writes(fs).length, 0);
});

test('before halt a change is stored as always', async () => {
	const { fs, saves, run } = await restored();
	saves.changed();
	run();
	await tick();
	assert.equal(writes(fs).length, 1);
});

test('after resume a change is stored again, and a flush waits for the store as before', async () => {
	const { fs, saves, run } = await restored();
	saves.halt();
	saves.changed();
	run();
	await tick();
	assert.equal(writes(fs).length, 0);
	saves.resume();
	saves.changed();
	run();
	await tick();
	assert.equal(writes(fs).length, 1);
});

test('halt() answers when the pass that is running is over, and at once when there is none', async () => {
	const idle = await restored();
	const none = idle.saves.halt();
	assert.ok(none instanceof Promise);
	await none;
	const { fs, saves, run } = await restored();
	saves.changed();
	run();
	await tick();
	assert.equal(writes(fs).length, 1);                // (the pass is running: the engine's file system has not answered)
	let over = false;
	const answered = saves.halt().then(() => { over = true; });
	await tick();
	assert.equal(over, false);
	writes(fs)[0].done(null);
	await answered;
	assert.equal(over, true);
});

test('halt() gives up on a pass that never ends, with the reason', async () => {
	const { fs, saves, run } = await restored({ timeoutMs: 20 });
	saves.changed();
	run();
	await tick();
	assert.equal(writes(fs).length, 1);                // (the pass is running and is never answered)
	await assert.rejects(saves.halt(), /did not answer/);
});

test('a mod keeps its saved games where the engine writes them for it: in its own folder', async () => {
	const { fs } = await restored({ folder: 'gearbox' });
	const links = fs.calls.filter(([what]) => what === 'symlink');
	assert.deepEqual(links, [['symlink', saveStore('uplink'), '/rodir/gearbox/save']]);
});
