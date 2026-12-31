// The game's WebGL context can be lost: the browser's graphics process or the driver restarting, the computer waking, too many contexts in the browser. Everything drawn with it is gone, and the engine
// cannot make it again in place (a change of renderer back to the one that ran reuses drawing programs that went with the context), so the game is saved and the page loaded anew, which takes it up from
// that save (renderer.js). Saving needs no picture.

import { keepRestart, removeRestartSave, RESTART_SAVE } from './renderer.js';

const TOLD = 'The graphics were reset';
const HOW = 'Press Restart to take the game up from where it was.';
const AGAIN = 'half-life.graphics'; // when this tab last loaded itself anew for a lost context (sessionStorage)

/**
 * Watches the game's canvas. game(): the game that is up, { entry, folder, engine, saves }, or null. store: the tab's storage. reload() loads the page anew; ended(title, text) shows the shell's end
 * screen, whose Restart does that; toast(text) tells the player. A context that the browser does not give back within `wait`, or one lost again within a minute of such a load, ends the game there.
 */
export function watchContext({ canvas, game, store, reload, ended, toast, timers = globalThis, now = Date.now, wait = 10000, settle = 500 }) {
	let lost = null, fallback = null;
	// for the page that comes up: the game as it was saved as the context went, and the settings as they are
	const keep = () => {
		const { entry, folder, engine, saves } = lost;
		engine.saveSettings();
		let save = null;
		try {
			save = engine.FS.readFile(`/rodir/${folder}/save/${RESTART_SAVE}.sav`);
		} catch { /* no map was up, or a match: nothing was saved */ }
		removeRestartSave(engine.FS, folder);
		saves?.changed();
		try {
			keepRestart(store, entry, save);
		} catch { /* the browser keeps nothing: the page comes up at its menu */ }
	};
	canvas.addEventListener('webglcontextlost', (event) => {
		const up = lost ?? game();
		if (!up) return;
		event.preventDefault(); // (or the browser never gives it back)
		if (lost) return;
		lost = up;
		up.engine.pausePlayingAlone();
		if (up.engine.cvar('host_serverstate') === 2 && !(up.engine.cvar('maxplayers') > 1)) up.engine.command(`save ${RESTART_SAVE}`);
		toast(`${TOLD}. Restoring the game…`);
		fallback = timers.setTimeout(() => {
			fallback = null;
			keep();
			ended(TOLD, HOW);
		}, wait);
	});
	canvas.addEventListener('webglcontextrestored', () => {
		if (fallback === null) return;
		timers.clearTimeout(fallback);
		fallback = null;
		// (a moment for the engine to have written the saved game: it does so in a frame of its own)
		timers.setTimeout(() => {
			keep();
			if (now() - Number(store.getItem(AGAIN) ?? -Infinity) < 60000) return ended(`${TOLD} again`, HOW);
			store.setItem(AGAIN, String(now()));
			reload();
		}, settle);
	});
}
