// From a menu click to a running game: fetch the entry's files, unpack them, start the engine. No DOM here.

import { addAnimatedTitle } from './animated-title.js';
import { createMeter, describe } from './download-meter.js';
import { DATA_BASE, ENGINE_EXTRAS, folderOf, totalBytes } from './games.js';
import { addHdBackground } from './hd-background.js';
import { addDefaultKeys, addQuickSaveKeys, arrangeMovementKeys } from './keys.js';
import { addMenuText } from './menu-text.js';
import { RESTART_SAVE } from './renderer.js';
import { dropMissingTraining } from './training.js';

export const hasWebGL2 = (doc) => Boolean(doc.createElement('canvas').getContext('webgl2'));

/** Whether the browser can inflate what is in a ZIP file. */
export function canUnpack(env) {
	try {
		new env.DecompressionStream('deflate-raw');
		return true;
	} catch {
		return false;
	}
}

/** Why the game cannot run here, or null. Asked before anything is downloaded. */
export function whyNot(env) {
	if (!hasWebGL2(env.document)) return 'This browser does not support WebGL2, which the game needs.';
	if (!canUnpack(env)) return 'This browser cannot unpack the game files. A newer version of it is needed.';
	return null;
}

// a zip that takes a while to unpack: the bar sweeps meanwhile. The small ones, of the menu's pictures, are over at once, where it would only flicker
const BIG_ZIP = 10 * 1048576;

// (a launcher that is given no engine counts the data alone)
const NO_ENGINE = async () => ({ bytes: 0, load: async () => undefined });

/** show is how the page is told what happens: progress(loaded, total), waiting() (nothing to count for now), status(text), error(message), busy(boolean). */
export function createLauncher({ games, load, unzip, start, show, forget = async () => {}, engine = NO_ENGINE, now, renew = () => false }) {
	let busy = false;

	return {
		// save: the saved game of a restart (renderer.js), which the game takes up instead of starting on the entry's map
		async start(id, { save } = {}) {
			const game = games.find((g) => g.id === id);
			if (busy || !game || game.disabled) return;
			busy = true;
			show.busy(true);

			try {
				show.status('Downloading…');
				const parts = await engine(game);
				// published since this page was loaded: the page is loaded anew and takes up this entry (app.js), where that can be
				if (parts.newer && renew({ entry: id, save, version: parts.newer })) return;
				const files = new Map(), total = parts.bytes + ENGINE_EXTRAS.bytes + totalBytes(game);
				// what is there of everything that the game needs, on the bar and in words under it
				const meter = createMeter(total, now);
				const have = (bytes, how) => {
					meter.update(bytes, how);
					show.progress(bytes, total);
					show.status(`Downloading… ${describe(meter.read())}`);
				};
				meter.start();
				const runtime = await parts.load((bytes) => have(Math.min(bytes, parts.bytes)));
				let done = parts.bytes;
				// first of the data, so that a game whose data brings its own copy replaces it
				meter.start();
				files.set(ENGINE_EXTRAS.into, await load(ENGINE_EXTRAS.url, ENGINE_EXTRAS, (loaded, how) => have(done + loaded, how)));
				done += ENGINE_EXTRAS.bytes;
				for (const file of game.files) {
					meter.start();
					const data = await load(DATA_BASE + file.url, file, (loaded, how) => have(done + loaded, how));
					done += file.bytes;

					if (file.zip) {
						show.status(`Unpacking… ${describe({ done, total, speed: 0 })}`);
						if (file.bytes > BIG_ZIP) show.waiting(); // it takes a while and has no length to show
						let entries;
						try {
							entries = await unzip(data);
						} catch (error) {
							await forget(DATA_BASE + file.url); // the right length but the wrong bytes: fetch it again next time
							throw new Error(`${file.url}: ${error.message}`);
						}
						for (const entry of entries) files.set(file.into + entry.path, entry.bytes);
					} else {
						files.set(file.into, data);
					}
				}
				const folder = folderOf(game);
				arrangeMovementKeys(files, folder); // the arrows step to the sides and the comma and the period turn, in the list of keys that the next line reads
				addDefaultKeys(files, folder); // then: the quick save keys are worded and added after them
				addQuickSaveKeys(files, folder);
				addMenuText(files, folder);
				addAnimatedTitle(files);
				addHdBackground(files);
				dropMissingTraining(files);
				for (const [path, text] of Object.entries(game.writes ?? {})) files.set(path, new TextEncoder().encode(text)); // the entry's own files (games.js)
				if (save) files.set(`${folder}/save/${RESTART_SAVE}.sav`, save);
				show.status('Starting…');
				show.waiting();
				await start({ game, files, engine: runtime, load: save ? RESTART_SAVE : undefined });
				// the game is running now: stay busy, the page belongs to it
			} catch (error) {
				busy = false;
				show.busy(false);
				show.error(error.message);
			}
		}
	};
}
