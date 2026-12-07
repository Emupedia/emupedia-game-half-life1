// The saved games of every menu entry, read and written straight in IndexedDB, in the format the engine's IDBFS keeps them in (data-files.js uses it for Export data and Import data).
// The engine mounts a folder of its file system on a database for each menu entry (saves.js): the database /emupedia-half-life-saves/<entry>, its object store FILE_DATA, which has
// no key path and an index on timestamp, and for each file a record whose key is the file's full path and whose value is { timestamp: Date, mode, contents: Uint8Array }. Only the
// running entry's folder is in the engine's memory, so the others can only be reached here.

import { GAMES } from './games.js';
import { saveStore } from './saves.js';

const STORE = 'FILE_DATA', VERSION = 21, FILE_MODE = 33206;                // (IDBFS's own: DB_STORE_NAME, DB_VERSION; a file is 0100666)
const IDS = GAMES.map((game) => game.id);

const request = (req) => new Promise((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
// (a request error reaches tx.onerror before the abort, with its reason in the event: tx.error is still null then, and a rejection with null says nothing to anyone)
const completed = (tx) => new Promise((resolve, reject) => {
	tx.oncomplete = () => resolve();
	tx.onabort = () => reject(tx.error ?? new Error('the browser stopped keeping the data'));
	tx.onerror = (event) => reject(tx.error ?? event?.target?.error ?? new Error('the browser would not keep the data'));
});

/** Opens a database that is there, and does not make one that is not (null then): looking at an entry must not leave a database behind. */
function openExisting(indexedDB, name) {
	return new Promise((resolve, reject) => {
		const req = indexedDB.open(name);
		let absent = false;
		req.onupgradeneeded = () => { absent = true; req.transaction.abort(); };       // it is new: do not make it
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => (absent ? resolve(null) : reject(req.error));
	});
}

/** The store of data-files.js over IndexedDB. indexedDB: the browser's (null: there is none); now(): the time stamped on a file. */
export function createIdbStore({ indexedDB = globalThis.indexedDB, now = () => new Date() } = {}) {
	return {
		available: () => Boolean(indexedDB),

		/** The ids of the entries that have a database. */
		async list() {
			if (!indexedDB) return [];
			if (typeof indexedDB.databases === 'function') {
				const names = (await indexedDB.databases()).map((db) => db.name);
				return IDS.filter((id) => names.includes(saveStore(id)));
			}
			const have = [];
			for (const id of IDS) {
				const db = await openExisting(indexedDB, saveStore(id));
				if (db) { db.close(); have.push(id); }
			}
			return have;
		},

		/** The files of an entry's save folder as { name, bytes }; nothing for an entry with no database. A folder's own record is not a file. */
		async readFolder(id) {
			if (!indexedDB) return [];
			const db = await openExisting(indexedDB, saveStore(id));
			if (!db) return [];
			try {
				if (!db.objectStoreNames.contains(STORE)) return [];
				const store = db.transaction(STORE, 'readonly').objectStore(STORE);
				const prefix = `${saveStore(id)}/`, range = IDBKeyRange.bound(prefix, `${prefix}￿`);
				const [keys, values] = await Promise.all([request(store.getAllKeys(range)), request(store.getAll(range))]);
				const files = [];
				keys.forEach((key, i) => { if (values[i]?.contents) files.push({ name: key.slice(prefix.length), bytes: new Uint8Array(values[i].contents) }); });
				return files;
			} finally {
				db.close();
			}
		},

		/** The names of the records in an entry's save folder (a folder's own record too, which is no file), without their contents; nothing for an entry with no database. */
		async names(id) {
			if (!indexedDB) return [];
			const db = await openExisting(indexedDB, saveStore(id));
			if (!db) return [];
			try {
				if (!db.objectStoreNames.contains(STORE)) return [];
				const prefix = `${saveStore(id)}/`;
				const keys = await request(db.transaction(STORE, 'readonly').objectStore(STORE).getAllKeys(IDBKeyRange.bound(prefix, `${prefix}￿`)));
				return keys.map((key) => key.slice(prefix.length));
			} finally {
				db.close();
			}
		},

		/** Puts the files in an entry's save folder, all or nothing: a file of the same name is replaced, the others stay, and the names in `remove` (files of the folder that are
		 * not wanted any more) are deleted in the same write. Makes the entry's database as IDBFS does when it has none. */
		async writeFolder(id, files, remove = []) {
			if (!indexedDB) throw new Error('This browser has no IndexedDB, so it cannot keep saved games.');
			const name = saveStore(id);
			let db = await openExisting(indexedDB, name);
			if (!db) {
				db = await new Promise((resolve, reject) => {
					const req = indexedDB.open(name, VERSION);
					req.onupgradeneeded = () => req.result.createObjectStore(STORE).createIndex('timestamp', 'timestamp', { unique: false });
					req.onsuccess = () => resolve(req.result);
					req.onerror = () => reject(req.error);
				});
			}
			try {
				if (!db.objectStoreNames.contains(STORE)) throw new Error('the saved games of this entry are kept in a way this page does not know');
				const tx = db.transaction(STORE, 'readwrite'), done = completed(tx);
				try {
					const store = tx.objectStore(STORE), prefix = `${name}/`, timestamp = now();
					for (const gone of remove) store.delete(`${prefix}${gone}`);
					for (const file of files) store.put({ timestamp, mode: FILE_MODE, contents: file.bytes }, `${prefix}${file.name}`);
				} catch (error) {
					try { tx.abort(); } catch { /* it is over already */ }
					await done.catch(() => {});
					throw error;
				}
				await done;
			} finally {
				db.close();
			}
		}
	};
}
