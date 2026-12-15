// The real store of the saved games (wasm/web/idb-store.js) in a real browser, with synthetic records: a Chrome of its own (the shell's harness, wasm/shell/tools/lib/chrome.mjs),
// a profile of its own, and no game data. The records have the shape the engine's IDBFS makes (read from a database the real engine wrote: version 21, the object store FILE_DATA
// with no key path and an index on timestamp, a record for each file at its full path with { timestamp: Date, mode: 33206, contents: Uint8Array }).
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const harness = path.resolve(here, '..', 'shell', 'tools', 'lib', 'chrome.mjs');
const chromeExe = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const skip = (!fs.existsSync(harness) && 'wasm/shell is not checked out') || (!fs.existsSync(chromeExe) && 'Chrome is not installed (set CHROME)');

let server = null, chrome = null;
before(async () => {
	if (skip) return;
	const { launchChrome, serveFolder } = await import(`file:///${harness.replace(/\\/g, '/')}`);
	server = await serveFolder(path.resolve(here, '..', 'web'), 0, { '/idb.html': '<!doctype html><meta charset="utf-8"><title>idb</title>' });
	// (no extensions: a Chrome with a new profile installs the ones that are registered for the user, and this one is closed in the middle of it, which leaves 20 to 50 MB in the temp folder;
	// and no update of its components or other network of its own, which leave an empty chrome_chrome_url_fetcher_* folder when the browser is closed a second after it starts)
	chrome = await launchChrome({ port: 9500 + Math.floor(Math.random() * 90), args: ['--disable-extensions', '--disable-component-update', '--disable-background-networking'] });
	await chrome.navigate(`${server.url}idb.html`);
	await chrome.waitFor(`document.readyState === 'complete'`, 10000, 'the page');
});
after(async () => {
	await chrome?.close();
	await server?.close();
});

// the bytes of a file, to compare: a typed array does not come back from the page as one
const BYTES = (text) => `Array.from(new TextEncoder().encode(${JSON.stringify(text)}))`;
const PRELUDE = `
	const { createIdbStore } = await import('/idb-store.js');
	const bytes = (text) => new TextEncoder().encode(text);
	const plain = (u8) => Array.from(u8);
	const open = (name) => new Promise((resolve, reject) => { const r = indexedDB.open(name); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
	const everything = async (name) => {
		const db = await open(name);
		const tx = db.transaction(db.objectStoreNames[0]);
		const store = tx.objectStore(db.objectStoreNames[0]);
		const out = { version: db.version, stores: [...db.objectStoreNames], keyPath: store.keyPath, indexes: [...store.indexNames], records: {} };
		await new Promise((resolve) => { store.openCursor().onsuccess = (e) => { const c = e.target.result; if (!c) return resolve(); out.records[c.key] = { mode: c.value.mode, date: c.value.timestamp instanceof Date, contents: c.value.contents ? plain(c.value.contents) : null }; c.continue(); }; });
		db.close();
		return out;
	};
	const wipe = async () => { for (const d of await indexedDB.databases()) await new Promise((resolve) => { const r = indexedDB.deleteDatabase(d.name); r.onsuccess = r.onerror = r.onblocked = resolve; }); };
`;
const run = (body) => chrome.evaluate(`(async () => { ${PRELUDE} await wipe(); ${body} })()`);

test('reading a browser with no database gives nothing and makes none', { skip }, async () => {
	const got = await run(`
		const store = createIdbStore({});
		return { folder: await store.readFolder('hc'), list: await store.list(), available: store.available(), databases: (await indexedDB.databases()).map((d) => d.name) };
	`);
	assert.deepEqual(got, { folder: [], list: [], available: true, databases: [] });
});

test('the database an entry gets is in IDBFS\'s shape, and what was written is read back', { skip }, async () => {
	const got = await run(`
		const store = createIdbStore({});
		await store.writeFolder('hc', [{ name: 'a.sav', bytes: bytes('JSAV one') }, { name: 'a.bmp', bytes: bytes('BM one') }]);
		const raw = await everything('/emupedia-half-life-saves/hc');
		const back = (await store.readFolder('hc')).map((f) => [f.name, plain(f.bytes)]).sort();
		return { raw, back, list: await store.list() };
	`);
	assert.equal(got.raw.version, 21);
	assert.deepEqual(got.raw.stores, ['FILE_DATA']);
	assert.equal(got.raw.keyPath, null);
	assert.deepEqual(got.raw.indexes, ['timestamp']);
	assert.deepEqual(Object.keys(got.raw.records).sort(), ['/emupedia-half-life-saves/hc/a.bmp', '/emupedia-half-life-saves/hc/a.sav']);
	for (const record of Object.values(got.raw.records)) assert.deepEqual([record.mode, record.date], [33206, true]);
	assert.deepEqual(got.raw.records['/emupedia-half-life-saves/hc/a.sav'].contents, [...new TextEncoder().encode('JSAV one')]);
	assert.deepEqual(got.back, [['a.bmp', [...new TextEncoder().encode('BM one')]], ['a.sav', [...new TextEncoder().encode('JSAV one')]]]);
	assert.deepEqual(got.list, ['hc']);
});

test('a database the engine made, with a folder record in it and a neighbour\'s files, is read without them', { skip }, async () => {
	const got = await run(`
		// as IDBFS makes it
		await new Promise((resolve, reject) => {
			const r = indexedDB.open('/emupedia-half-life-saves/uplink', 21);
			r.onupgradeneeded = () => { const s = r.result.createObjectStore('FILE_DATA'); s.createIndex('timestamp', 'timestamp', { unique: false }); };
			r.onsuccess = () => {
				const db = r.result;
				const tx = db.transaction('FILE_DATA', 'readwrite'), s = tx.objectStore('FILE_DATA');
				s.put({ timestamp: new Date(), mode: 16877 }, '/emupedia-half-life-saves/uplink/sub');
				s.put({ timestamp: new Date(), mode: 33206, contents: bytes('JSAV engine') }, '/emupedia-half-life-saves/uplink/quick.sav');
				s.put({ timestamp: new Date(), mode: 33206, contents: bytes('JSAV other') }, '/emupedia-half-life-saves/uplink2/quick.sav');
				tx.oncomplete = () => { db.close(); resolve(); };
				tx.onerror = () => reject(tx.error);
			};
		});
		const store = createIdbStore({});
		return (await store.readFolder('uplink')).map((f) => [f.name, plain(f.bytes)]);
	`);
	assert.deepEqual(got, [['quick.sav', [...new TextEncoder().encode('JSAV engine')]]]);
});

test('a saved game of the same name is replaced, the others stay', { skip }, async () => {
	const got = await run(`
		const store = createIdbStore({});
		await store.writeFolder('hl1', [{ name: 'a.sav', bytes: bytes('JSAV old') }, { name: 'c.sav', bytes: bytes('JSAV keep') }]);
		await store.writeFolder('hl1', [{ name: 'a.sav', bytes: bytes('JSAV new') }, { name: 'b.sav', bytes: bytes('JSAV b') }]);
		return (await store.readFolder('hl1')).map((f) => [f.name, new TextDecoder().decode(f.bytes)]).sort();
	`);
	assert.deepEqual(got, [['a.sav', 'JSAV new'], ['b.sav', 'JSAV b'], ['c.sav', 'JSAV keep']]);
});

test('the entries that have a database are listed also without indexedDB.databases, and none is made by looking', { skip }, async () => {
	const got = await run(`
		const store = createIdbStore({});
		await store.writeFolder('hc', [{ name: 'a.sav', bytes: bytes('JSAV') }]);
		await store.writeFolder('dayone', [{ name: 'b.sav', bytes: bytes('JSAV') }]);
		const original = IDBFactory.prototype.databases;
		IDBFactory.prototype.databases = undefined;
		let list;
		try { list = await createIdbStore({ indexedDB }).list(); } finally { IDBFactory.prototype.databases = original; }
		return { list, databases: (await indexedDB.databases()).map((d) => d.name).sort() };
	`);
	assert.deepEqual(got.list, ['hc', 'dayone']);
	assert.deepEqual(got.databases, ['/emupedia-half-life-saves/dayone', '/emupedia-half-life-saves/hc']);
});

test('a write that fails part of the way changes nothing', { skip }, async () => {
	const got = await run(`
		const store = createIdbStore({});
		await store.writeFolder('hc', [{ name: 'a.sav', bytes: bytes('JSAV old') }]);
		let error = '';
		try { await store.writeFolder('hc', [{ name: 'b.sav', bytes: bytes('JSAV fine') }, { name: 'bad.sav', bytes: () => {} }]); } catch (e) { error = e.name; }
		return { error, files: (await store.readFolder('hc')).map((f) => [f.name, new TextDecoder().decode(f.bytes)]) };
	`);
	assert.equal(got.error, 'DataCloneError');
	assert.deepEqual(got.files, [['a.sav', 'JSAV old']]);
});

test('a browser with no IndexedDB says so, reads nothing, and refuses to write', { skip }, async () => {
	const got = await run(`
		const store = createIdbStore({ indexedDB: null });
		let error = '';
		try { await store.writeFolder('hc', [{ name: 'a.sav', bytes: bytes('JSAV') }]); } catch (e) { error = e.message; }
		return { available: store.available(), list: await store.list(), folder: await store.readFolder('hc'), error };
	`);
	assert.equal(got.available, false);
	assert.deepEqual([got.list, got.folder], [[], []]);
	assert.match(got.error, /no IndexedDB/);
});

test('a file that is only a name has no records, and an empty write makes the database and nothing in it', { skip }, async () => {
	const got = await run(`
		const store = createIdbStore({});
		await store.writeFolder('hldm', []);
		return { files: await store.readFolder('hldm'), list: await store.list() };
	`);
	assert.deepEqual(got, { files: [], list: ['hldm'] });
});

test('a request error of a write rejects with a reason, never null, and changes nothing', { skip }, async () => {
	const got = await run(`
		// a database whose timestamp index is unique: the second file of one write has the same time stamp, and its put fails as a request (not as a thrown error)
		await new Promise((resolve, reject) => {
			const r = indexedDB.open('/emupedia-half-life-saves/hc', 21);
			r.onupgradeneeded = () => { r.result.createObjectStore('FILE_DATA').createIndex('timestamp', 'timestamp', { unique: true }); };
			r.onsuccess = () => { r.result.close(); resolve(); };
			r.onerror = () => reject(r.error);
		});
		const when = new Date(0);
		const store = createIdbStore({ now: () => when });
		let reason = 'it did not reject';
		try { await store.writeFolder('hc', [{ name: 'a.sav', bytes: bytes('JSAV a') }, { name: 'b.sav', bytes: bytes('JSAV b') }]); } catch (e) { reason = e === null ? 'null' : typeof e?.message === 'string' && e.message ? 'an error with a message' : 'no message'; }
		return { reason, files: await store.readFolder('hc') };
	`);
	assert.deepEqual(got, { reason: 'an error with a message', files: [] });
});

test('names lists the records of an entry and makes no database; writeFolder removes what it is told to in the same write', { skip }, async () => {
	const got = await run(`
		const store = createIdbStore({});
		const none = await store.names('hc');
		const before = (await indexedDB.databases()).length;
		await store.writeFolder('hc', [{ name: 'A.sav', bytes: bytes('JSAV A') }, { name: 'A.bmp', bytes: bytes('BM A') }, { name: 'keep.sav', bytes: bytes('JSAV keep') }]);
		await store.writeFolder('uplink', [{ name: 'other.sav', bytes: bytes('JSAV other') }]);
		const names = (await store.names('hc')).sort();
		await store.writeFolder('hc', [{ name: 'a.sav', bytes: bytes('JSAV new') }], ['A.sav', 'A.bmp', 'not-there.sav']);
		return { none, before, names, after: (await store.readFolder('hc')).map((f) => [f.name, new TextDecoder().decode(f.bytes)]).sort(), others: await store.names('uplink') };
	`);
	assert.deepEqual(got, { none: [], before: 0, names: ['A.bmp', 'A.sav', 'keep.sav'], after: [['a.sav', 'JSAV new'], ['keep.sav', 'JSAV keep']], others: ['other.sav'] });
});

test('a write that has names to remove and fails part of the way removes nothing', { skip }, async () => {
	const got = await run(`
		const store = createIdbStore({});
		await store.writeFolder('hc', [{ name: 'old.sav', bytes: bytes('JSAV old') }]);
		let error = '';
		try { await store.writeFolder('hc', [{ name: 'b.sav', bytes: () => {} }], ['old.sav']); } catch (e) { error = e.name; }
		return { error, files: (await store.readFolder('hc')).map((f) => [f.name, new TextDecoder().decode(f.bytes)]) };
	`);
	assert.equal(got.error, 'DataCloneError');
	assert.deepEqual(got.files, [['old.sav', 'JSAV old']]);
});

test('names of a browser with no IndexedDB is nothing', { skip }, async () => {
	assert.deepEqual(await run(`return await createIdbStore({ indexedDB: null }).names('hc');`), []);
});
