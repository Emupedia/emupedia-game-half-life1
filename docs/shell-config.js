// What the Half-Life page tells the Emupedia shell (wasm/shell, see createCanvasShell in its web/canvas-shell.js) about the game: the sound effects and music
// sliders of the settings panel, the About text, what Forget data deletes, the keys to ask the browser for in fullscreen, the key bindings, and how to ask the engine
// for a smaller picture (Picture size).

import { GAMES } from './games.js';
import { saveStore } from './saves.js';
import { settingsKey } from './settings.js';
import { MENU_ART_MODEL } from './menu-art.js';
import { MENU_LOOK_MODEL } from './menu-look.js';

const SHELL_ID = 'half-life';

/** The number a config the engine wrote (valve/config.cfg: one `name "value"` line for each setting) has for a setting, or null when it has none or not a number.
 * The engine does not tell cases apart in a name; where a setting is written twice, the last line counts. */
export function readCvar(text, name) {
	if (typeof text !== 'string') return null;
	const wanted = name.toLowerCase();
	let value = null;
	for (const line of text.split(/\r?\n/)) {
		const match = /^\s*(\S+)\s+"?([^"]*)"?\s*$/.exec(line);
		if (match && match[1].toLowerCase() === wanted) value = match[2].trim();
	}
	if (value === null || value === '') return null;
	const number = Number(value);
	return Number.isFinite(number) ? number : null;
}

// a database is gone when the browser says so, and so is one the running game still has open: that one goes as soon as the page does
const deleteDatabase = (indexedDB, name) => new Promise((resolve) => {
	try {
		const request = indexedDB.deleteDatabase(name);
		request.onsuccess = request.onerror = request.onblocked = () => resolve();
	} catch {
		resolve();
	}
});

/** Deletes what the browser keeps for the game: the saved games and the key bindings and settings of every menu entry, and what the shell remembers (its volume,
 * its choices). The downloaded game files stay, and so does the intro's "seen": forgetting is not about them. None of it throws. */
export async function forgetEverything({ storage = undefined, indexedDB = globalThis.indexedDB } = {}) {
	try {
		const store = storage === undefined ? globalThis.localStorage : storage;
		const ours = [];
		for (let i = 0; store && i < store.length; i++) {
			const key = store.key(i);
			if (key?.startsWith(`${SHELL_ID}.`) || GAMES.some((game) => key === settingsKey(game.id))) ours.push(key);
		}
		for (const key of ours) store.removeItem(key);
	} catch {
		// storage the browser blocks has nothing to forget
	}
	if (indexedDB) await Promise.all(GAMES.map((game) => deleteDatabase(indexedDB, saveStore(game.id))));
}

const ABOUT = `<section class="about-block" data-about="game">
  <h3>Half-Life</h3>
  <p>Half-Life, Valve's 1998 game, runs in this page on Xash3D FWGS, a free engine for it, built for the browser. Its game files are downloaded once and kept by the browser.</p>
</section>`;

const SOUND_HELP = 'The game\'s own volume for sound effects and voices. The volume of the bar is the loudness of the whole page; this is the balance inside the game.';
const MUSIC_HELP = 'The game\'s own volume for its music (the CD tracks).';

const FORGET = 'Forget all data? This deletes the saved games, the key bindings and the settings of every Half-Life entry kept in this browser, and the choices of this bar. The game files you downloaded stay.';

// the help of Ask before closing the page: the shell's has the mission of Raptor in it
const ASK_LEAVE = 'On (the default): while the game runs, closing or reloading the page (Ctrl+W, F5, the cross of the tab) makes the browser ask first, so one wrong key does not lose the game you are in; and where the browser lets a page stop it (in fullscreen, in Chrome and Edge) Ctrl+W does not close the page at all. Off: no question, and Ctrl+W closes the page at once. Kept in this browser, and in Export data.';

const GAME_HELP = "How the game's menu looks (its lettering, background and title), and the saved games and settings: export them to a ZIP file, bring them back in another browser, or forget them.";
const MENU_LOOK_HELP = "How the game's menu looks: its lettering, background and title.";

// what Import data says when the chosen file has nothing in it for the game: a saved game or a settings file on its own cannot be imported (the folders of the ZIP file say which entry it is of)
const NOTHING_TO_IMPORT = 'There is nothing in the chosen file that this game can use.\n\nChoose a ZIP file made by Export data. A saved game or a config file on its own cannot be imported: in the ZIP file the saved games are in folders named after the entry (hc/valve/save/NAME.sav, with NAME.bmp beside it) and the settings are the file valve/config.cfg of that folder.';

// what How to play says about the game that its key bindings do not: Esc is the engine's, not an action of its list
const howToMore = (kit) => `<section class="how-sec"><h3>The game</h3><ul class="how-keys">${kit.row(kit.capCode('Escape', 'Esc'), "The game's menu: its options, saved games and quitting")}</ul></section>`;

/** The options createCanvasShell takes for the Half-Life page.
 * engine: { command(text) } types a console command into the running engine (a stand-in until the engine is up: a slider moved before then reaches nothing);
 * settingsText(): the config of the entry that starts, as the page kept it, or null; halt(): called before Forget deletes anything, so that the running game
 * cannot write its settings back as the page closes; keys: the key provider of the game bar (engine-keys.js); data: Export data and Import data (data-files.js; without it the
 * game bar has no Game section). storage and indexedDB are the browser's, replaceable for tests. */
export function halfLifeShell({ canvas, engine, settingsText, halt, storage, indexedDB, keys, data }) {
	const cvar = (name) => {
		const value = readCvar(settingsText?.() ?? null, name);
		return value === null ? null : Math.round(value * 100);
	};
	// the engine takes the volume as a fraction, with the point of the number as a point
	const fraction = (percent) => String(Math.round(percent) / 100);
	return {
		id: SHELL_ID,
		canvas,
		stage: { label: 'Half-Life', about: ABOUT, model: MENU_LOOK_MODEL + MENU_ART_MODEL },
		bar: {
			about: { label: 'Half-Life', help: 'About Half-Life and the engine it runs on, and about Emupedia, the nonprofit project this page is part of.' },
			texts: { askLeave: ASK_LEAVE, nothingToImport: NOTHING_TO_IMPORT },
			menu: {
				howTo: { more: howToMore },
				// the Game section: how the menu of the game is lettered (menu-look.js), its background and its title (menu-art.js), then, with data, Export data, Import data and Forget
				game: {
					value: () => '',
					help: data ? GAME_HELP : MENU_LOOK_HELP,
					rows: (d, ui) => {
						for (const id of ['menulook', 'hdbackground', 'animatedtitle']) {
							const select = ui.sel(id);
							if (select) d.push(ui.selectRow(select));
						}
						return data ? ui.dataRows(d) : d;
					}
				}
			},
			...(data ? { data } : {})
		},
		volumes: [
			{ id: 'sfx', label: 'Sound effects', help: SOUND_HELP, dflt: 70, get: () => cvar('volume'), set: (percent) => engine.command(`volume ${fraction(percent)}`) },
			{ id: 'music', label: 'Music', help: MUSIC_HELP, dflt: 100, get: () => cvar('MP3Volume'), set: (percent) => engine.command(`MP3Volume ${fraction(percent)}`) }
		],
		// the size the player chose for the picture (Picture size of the game bar): the engine's own `width` and `height`, which are the size of its window in CSS pixels (its canvas is
		// that times the device pixel ratio, so the shell's sizes, the box over the divisor in CSS pixels, need nothing more). The engine takes a new size at once while it runs, and the
		// whole window again when the window changes, so the shell says it again after every change of the window (the engine does not keep it in config.cfg: the shell does)
		picture: {
			size: (width, height) => {
				engine.command(`width ${width}`);
				engine.command(`height ${height}`);
			}
		},
		forget: {
			confirm: FORGET,
			clear: async () => {
				halt?.();
				await forgetEverything({ storage, indexedDB });
			}
		},
		// Escape reaches the game's menu, and Ctrl with W, T and N (duck, forward and the browser's own close tab, new tab, new window) the game
		fullscreenKeys: ['Escape', 'KeyW', 'KeyT', 'KeyN'],
		sdl: true,
		// the game bar's Redefine keys, on the engine's own bindings (engine-keys.js)
		...(keys ? { keys } : {})
	};
}
