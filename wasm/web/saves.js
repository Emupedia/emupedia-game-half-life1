// Keeps saved games across reloads. The engine writes them to the game folder's save (valve/save, a mod's gearbox/save), so that folder is made to point at one kept in IndexedDB by
// Emscripten's IDBFS, a database per menu entry: entries share a game folder, and one must not list another's saves.
// IDBFS compares and copies the folder as a whole, which matters here: the engine rotates quick saves by renaming and does not report it.

// IDBFS names its database after the mount point, and every page of emupedia.net shares the browser's storage
export const saveStore = (id) => `/emupedia-half-life-saves/${id}`;

// rejects if the promise has not settled in time
const within = (promise, ms) => new Promise((resolve, reject) => {
	const timer = setTimeout(() => reject(new Error('the browser storage did not answer')), ms);
	promise.then(resolve, reject).finally(() => clearTimeout(timer));
});

/** restore(FS) before the engine runs, changed() whenever it writes or deletes a file, flush() before leaving the page.
 * None of the three rejects: a game whose saves cannot be kept still runs. */
export function createSaves(id, { folder: game = 'valve', warn = console.warn, timeoutMs = 5000, later = (task) => setTimeout(task, 0) } = {}) {
	const saveDir = `/rodir/${game}/save`;
	let fs = null, queued = false, storing = null, again = false, halted = false;

	const sync = (from, populate) => new Promise((resolve, reject) => from.syncfs(populate, (error) => error ? reject(error) : resolve()));

	// one pass at a time; a change made during a pass gets one more
	function store() {
		if (storing) {
			again = true;
			return storing;
		}
		storing = (async () => {
			do {
				again = false;
				if (halted) break;
				try {
					await sync(fs, false);
				} catch (error) {
					warn(`Saved games were not stored: ${error.message}`);
				}
			} while (again);
			storing = null;
		})();
		return storing;
	}

	return {
		async restore(FS) {
			try {
				const folder = saveStore(id);
				FS.mkdirTree(folder);
				FS.mount(FS.filesystems.IDBFS, {}, folder);
				FS.mkdirTree(saveDir.slice(0, saveDir.lastIndexOf('/')));
				FS.symlink(folder, saveDir);
				await within(sync(FS, true), timeoutMs);
				// only now: storing makes the database match the folder, so after a failed read it would delete what is stored
				fs = FS;
			} catch (error) {
				warn(`Saved games will not be kept: ${error.message}`);
			}
		},

		changed() {
			if (!fs || queued || halted) return;
			queued = true;
			// after the engine has finished what it is doing: one save writes several files
			later(() => {
				queued = false;
				if (!halted) store();
			});
		},

		/** Nothing is stored from now on. The page does this before an import writes the databases itself: a pass of the running engine would make them match its
		 * memory again, which does not have what was imported, and delete it. Answers when the pass that was running is over (one that had read the databases before the
		 * import would write its older files over the imported ones): at once when there is none, and rejects when the browser's storage does not answer in time (timeoutMs), as
		 * flush() does not wait for ever either. */
		halt() {
			halted = true;
			return storing ? within(storing, timeoutMs) : Promise.resolve();
		},

		/** Stores again: an import that failed leaves the running game to go on keeping its saved games. */
		resume() {
			halted = false;
		},

		async flush() {
			if (!fs || halted) return;
			try {
				await within(store(), timeoutMs);
			} catch (error) {
				warn(`Saved games were not stored: ${error.message}`);
			}
		}
	};
}
