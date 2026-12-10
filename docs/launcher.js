// From a menu click to a running game: fetch the entry's files, unpack them, start the engine. No DOM here.

import { addAnimatedTitle } from './animated-title.js';
import { DATA_BASE, ENGINE_EXTRAS, totalBytes } from './games.js';
import { addHdBackground } from './hd-background.js';
import { addDefaultKeys, addQuickSaveKeys, arrangeMovementKeys } from './keys.js';
import { addMenuText } from './menu-text.js';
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
	if (typeof env.Xash3D !== 'function') return 'The game engine did not load. Reload the page to try again.';
	return null;
}

// a zip that takes a while to unpack: the bar sweeps meanwhile. The small ones, of the menu's pictures, are over at once, where it would only flicker
const BIG_ZIP = 10 * 1048576;

/** show is how the page is told what happens: progress(loaded, total), waiting() (nothing to count for now), status(text), error(message), busy(boolean). */
export function createLauncher({ games, load, unzip, start, show, forget = async () => {} }) {
	let busy = false;

	return {
		async start(id) {
			const game = games.find((g) => g.id === id);
			if (busy || !game || game.disabled) return;
			busy = true;
			show.busy(true);

			try {
				const files = new Map(), total = ENGINE_EXTRAS.bytes + totalBytes(game);
				show.status('Downloading…');
				// first, so that a game whose data brings its own copy replaces it
				files.set(ENGINE_EXTRAS.into, await load(ENGINE_EXTRAS.url, ENGINE_EXTRAS.bytes, (loaded) => show.progress(loaded, total)));
				let done = ENGINE_EXTRAS.bytes;
				for (const file of game.files) {
					show.status('Downloading…');
					const data = await load(DATA_BASE + file.url, file.bytes, (loaded) => show.progress(done + loaded, total));
					done += file.bytes;

					if (file.zip) {
						show.status('Unpacking…');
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
				arrangeMovementKeys(files); // the arrows step to the sides and the comma and the period turn, in the list of keys that the next line reads
				addDefaultKeys(files); // then: the quick save keys are worded and added after them
				addQuickSaveKeys(files);
				addMenuText(files);
				addAnimatedTitle(files);
				addHdBackground(files);
				dropMissingTraining(files);
				show.status('Starting…');
				show.waiting();
				await start({ game, files });
				// the game is running now: stay busy, the page belongs to it
			} catch (error) {
				busy = false;
				show.busy(false);
				show.error(error.message);
			}
		}
	};
}
