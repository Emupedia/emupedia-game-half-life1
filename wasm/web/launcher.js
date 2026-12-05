// From a menu click to a running game: fetch the entry's files, unpack them, start the engine. No DOM here.

import { DATA_BASE, totalBytes } from './games.js';

export const hasWebGL2 = (doc) => Boolean(doc.createElement('canvas').getContext('webgl2'));

/** show is how the page is told what happens: progress(loaded, total), status(text), error(message), busy(boolean). */
export function createLauncher({ games, load, unzip, start, show }) {
	let busy = false;

	return {
		async start(id) {
			const game = games.find((g) => g.id === id);
			if (busy || !game || game.disabled) return;
			busy = true;
			show.busy(true);

			try {
				const files = new Map(), total = totalBytes(game);
				let done = 0;
				for (const file of game.files) {
					show.status('Downloading…');
					const data = await load(DATA_BASE + file.url, file.bytes, (loaded) => show.progress(done + loaded, total));
					done += file.bytes;

					if (file.zip) {
						show.status('Unpacking…');
						for (const entry of await unzip(data)) files.set(file.into + entry.path, entry.bytes);
					} else {
						files.set(file.into, data);
					}
				}
				show.status('Starting…');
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
