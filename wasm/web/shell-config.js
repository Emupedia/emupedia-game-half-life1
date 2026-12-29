// What the Half-Life page tells the Emupedia shell (wasm/shell, see createCanvasShell in its web/canvas-shell.js) about the game: the music, sound effects and suit voice
// sliders of the settings panel, the About text, what Forget data deletes, the keys to ask the browser for in fullscreen, the key bindings, and how to ask the engine
// for a smaller picture (Scale).

import { RENDERERS } from './renderer.js';
import { GAMES } from './games.js';
import { saveStore } from './saves.js';
import { settingsKey } from './settings.js';
import { MENU_ART_MODEL } from './menu-art.js';
import { MENU_LOOK_MODEL } from './menu-look.js';
import { gamepadRows } from './gamepad-rows.js';
import { gameRows } from './game-rows.js';
import { keyboardRows } from './keyboard-rows.js';
import { mouseRows } from './mouse-rows.js';
import { TOUCH_MODEL } from './touch.js';
import { touchRows } from './touch-rows.js';

const SHELL_ID = 'half-life';

/** The text a config the engine wrote (valve/config.cfg: one `name "value"` line for each setting) has for a setting, or null when it has none or an empty one (the axis binding of the gamepad is text).
 * The engine does not tell cases apart in a name; where a setting is written twice, the last line counts. */
export function readCvarText(text, name) {
	if (typeof text !== 'string') return null;
	const wanted = name.toLowerCase();
	let value = null;
	for (const line of text.split(/\r?\n/)) {
		const match = /^\s*(\S+)\s+"?([^"]*)"?\s*$/.exec(line);
		if (match && match[1].toLowerCase() === wanted) value = match[2].trim();
	}
	return value === null || value === '' ? null : value;
}

/** The number such a config has for a setting, or null when it has none or not a number. */
export function readCvar(text, name) {
	const value = readCvarText(text, name);
	if (value === null) return null;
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
  <img class="about-logo" src="images/half-life-icon.png" width="88" height="88" alt="Half-Life">
  <h3>Half-Life</h3>
  <p>A first-person shooter made by Valve and published by Sierra in 1998. You play Gordon Freeman, a scientist at the Black Mesa Research Facility, where an experiment goes wrong and something comes through.</p>
  <p>This page runs Xash3D FWGS, a free engine for it, compiled to WebAssembly: Half-Life, Blue Shift, the Hazard Course tutorial, Deathmatch against bots, and the demos of Uplink, Day One and Opposing Force. Its game files are downloaded once, and they and your settings stay in this browser.</p>
  <p>The HD backgrounds and the animated game title of the game's menu are from the Half-Life 25th anniversary update. The Menu appearance list of the Game section of these settings switches them off, and chooses how the menu draws its buttons and headings: with fonts or with bitmaps.</p>
  <p>The engine is free software; Half-Life, its name and its files are Valve's.</p>
</section>`;

// the Frame rate of the Video section: the engine draws a picture each time the browser asks for one (gl_vsync 1: the display rate), or at most so many a second (fps_max, with gl_vsync 0)
// (the slowest first and the display rate last, as in Raptor's list; the shell says the rate of the screen in the name of the display rate: display)
const FRAME_RATES = [
	...[30, 45, 60, 90, 120].map((fps) => ({ value: String(fps), label: `${fps} fps`, help: `The game draws at most ${fps} pictures a second: easier on the processor and the graphics card than the display rate, and less smooth.` })),
	{ value: '0', label: 'Display rate', display: true, help: 'The game draws a picture each time your screen shows one: as many a second as your screen can show, which is the smoothest. The default.' }
];

// the ranges of the in-game Video options: brightness 0 to 3 and gamma 1.8 to 3 are the 0 to 100 of its two sliders (menus/VideoOptions.cpp), and so of the game bar's
const GAMMA_FROM = 1.8, GAMMA_TO = 3, BRIGHTNESS_TO = 3;
const percentOf = (value, from, to) => Math.round(Math.min(100, Math.max(0, ((value - from) / (to - from)) * 100)));
const cvarOf = (percent, from, to) => String(Math.round((from + (percent / 100) * (to - from)) * 100) / 100);
const BRIGHTNESS_START = 0, GAMMA_START = percentOf(2.5, GAMMA_FROM, GAMMA_TO);      // (the engine starts with a brightness of 0 and a gamma of 2.5)

// the number in the game bar: the shell counts the pictures that the game draws (the ticks of the browser in which its WebGL context was drawn on)
const STATS_TITLE = 'How many pictures the game draws each second: as many as your screen shows at most, fewer when the Frame rate setting (Video) limits it or the game cannot keep up.';

const SOUND_HELP = 'The game\'s own volume for sound effects and voices. The volume of the bar is the loudness of the whole page; this is the balance inside the game.';
const MUSIC_HELP = 'The game\'s own volume for its music (the CD tracks).';
const SUIT_HELP = 'The game\'s own volume for the voice of the HEV suit: its warnings, and the reports of your health and ammunition.';

const FORGET = 'Forget all data? This deletes the saved games, the key bindings and the settings of every Half-Life entry kept in this browser, and the choices of this bar. The game files you downloaded stay.';

// the help of Ask before closing the page: the shell's has the mission of Raptor in it
const ASK_LEAVE = 'On (the default): while the game runs, closing or reloading the page (Ctrl+W, F5, the cross of the tab) makes the browser ask first, so one wrong key does not lose the game you are in; and where the browser lets a page stop it (in fullscreen, in Chrome and Edge) Ctrl+W does not close the page at all. Off: no question, and Ctrl+W closes the page at once. Kept in this browser, and in Export data.';

const SAVED_HELP = 'The games saved in this browser, exporting and importing them together with all your settings, and deleting everything the browser keeps: the saved games, the key bindings and the settings. The game files you downloaded stay.';
const GAME_HELP ="How the game's menu looks (its style, its HD backgrounds and its animated game title), and the saved games and settings: export them to a ZIP file, bring them back in another browser, or forget them.";
const INGAME_IDS = ['menulook', 'hdbackground', 'animatedtitle'];     // (the controls of the Menu appearance list: menu-look.js and menu-art.js)
const GAMEPAD_HELP = 'How a gamepad steers the game, as the game\'s own Gamepad screen has it: which movement each axis makes, the keyboard on the screen, and how sensitive each movement is and whether it is inverted.';
const TOUCH_HELP = 'The touch controls for phones and tablets: when they show, how sensitive they are, whether a fast swipe turns further, and the grid of the button editor.';
const MENU_LOOK_HELP ="How the game's menu looks: its buttons and headings (fonts or bitmaps), its HD backgrounds and its animated game title.";

// what Import data says when the chosen file has nothing in it for the game: a saved game or a settings file on its own cannot be imported (the folders of the ZIP file say which entry it is of)
const NOTHING_TO_IMPORT = 'There is nothing in the chosen file that this game can use.\n\nChoose a ZIP file made by Export data. A saved game or a config file on its own cannot be imported: in the ZIP file the saved games are in folders named after the entry (hc/valve/save/NAME.sav, with NAME.bmp beside it) and the settings are the file valve/config.cfg of that folder.';

// What How to play says about the game besides its key bindings (the shell lists those by group, and draws what is below on top of them, as Raptor's page does for its ship)

// the arrow keys of a keyboard
const isArrow = (key) => /^(UP|DOWN|LEFT|RIGHT)ARROW$/.test(key);

/**
 * The movement as the clusters of a keyboard, from the keys that are bound now (kit: the shell's, see howToGameKeysHtml in shell/web/bar.js). WASD: the first key of each of Move forward,
 * Move back, Step left and Step right that is not an arrow; the arrows: those of the same four, which is how the game starts (the arrows walk and step to the sides, as WASD does), or, for a game
 * whose arrows turn and do not step (bound as the game once had them), those of Move forward, Move back, Turn left and Turn right. A place with no such key is blank, and a cluster with none
 * at all has no row. Below them the keys that turn, side by side (the comma and the period, which the game starts with), when they are not arrows. The keys that are not drawn stay in the
 * lists of the shell, below.
 */
export function howToKeyboard(kit) {
	const pick = (action, arrows) => {
		const key = kit.keysOf(action).find((k) => isArrow(k) === arrows);
		return key ? [action, key] : null;
	};
	const places = (arrows, left, right) => ({ up: pick('+forward', arrows), down: pick('+back', arrows), left: pick(left, arrows), right: pick(right, arrows) });
	const row = (arrows) => {
		let at = places(arrows, '+moveleft', '+moveright'), turns = false;
		if (arrows && !at.left && !at.right) {
			const turning = places(true, '+left', '+right');
			if (turning.left || turning.right) { at = turning; turns = true; }
		}
		if (!Object.values(at).some(Boolean)) return '';
		return kit.row(kit.cluster(at), turns ? 'Walk forward and back, and turn' : at.left || at.right ? 'Walk forward and back, and strafe left and right' : 'Walk forward and back');
	};
	const turn = [pick('+left', false), pick('+right', false)];
	return row(false) + row(true) + (turn.some(Boolean) ? kit.row(kit.caps(turn), 'Turn left and right') : '');
}

// under the picture of the mouse
const MOUSE_NOTE = 'Move the mouse to look around. A click on the game captures the mouse, and Esc lets go of it.';

// where the engine's touch controls are (its default layout: touch_default in the engine, drawn over the picture while Show controls, in Controls, lets it)
const TOUCH = '<section class="how-sec"><h3>Touch screen</h3><p class="how-note">Drag a finger on the left half of the screen to move and on the right half to look around. The buttons are at the edges: fire, the second fire, jump, duck and use at the right; the previous and the next weapon, and reload, at the left; the game\'s menu at the bottom left. Show controls, in Controls, says when they are used.</p></section>';

// Esc is the engine's, not an action of its list; and the touch screen, unless the touch controls are never used
const howToMore = (kit) => `<section class="how-sec"><h3>The game</h3><ul class="how-keys">${kit.row(kit.capCode('Escape', 'Esc'), "The game's menu: its options, saved games and quitting")}</ul></section>${kit.touchOff ? '' : TOUCH}`;

/** The options createCanvasShell takes for the Half-Life page.
 * engine: { command(text), cvar(name)? } types a console command into the running engine (a stand-in until the engine is up: a slider moved before then reaches nothing), and answers the value
 * of a cvar there now (NaN before it is up: Brightness and Gamma then show what the entry's config.cfg has);
 * settingsText(): the config of the entry that starts, as the page kept it, or null; halt(): called before Forget deletes anything, so that the running game
 * cannot write its settings back as the page closes; keys: the key provider of the game bar (engine-keys.js); data: Export data and Import data (data-files.js; without it the
 * game bar has no Game section). storage and indexedDB are the browser's, replaceable for tests. */
export function halfLifeShell({ canvas, engine, settingsText, halt, storage, indexedDB, keys, data, onRenderer }) {
	// the games the running engine has saved ({ name, size } each): none while the page's engine object has no engine up (or no such function)
	const savedGames = () => engine.savedGames?.() ?? [];
	// (Crosshair and Auto-aim, at the top of the Game section: the cvar as the engine has it now, or as the saved config.cfg has it until it is up)
	const gameplay = gameRows({ cvar: (name) => liveCvar(name) ?? readCvar(settingsText?.() ?? null, name), command: (text) => engine.command(text) });
	// what a cvar has in the running engine now: null when it is not up (the page's engine object answers NaN), has not the function or has not made the cvar yet
	const liveCvar = (name) => {
		const value = engine.cvar?.(name);
		return typeof value === 'number' && Number.isFinite(value) ? value : null;
	};
	// the text of a cvar in the running engine now (the axis binding of the gamepad): null when it is not up, has not the function or has not made the cvar yet
	const liveText = (name) => {
		const value = engine.cvarText?.(name);
		return typeof value === 'string' && value !== '' ? value : null;
	};
	// a volume (0 to 1 in the engine) as the game bar shows it, 0 to 100: what the running engine has (its own Audio screen moves them too), or what the entry's saved config.cfg has until then
	const cvar = (name) => {
		const value = liveCvar(name) ?? readCvar(settingsText?.() ?? null, name);
		return value === null ? null : Math.min(100, Math.max(0, Math.round(value * 100)));
	};
	// the engine takes the volume as a fraction, with the point of the number as a point
	const fraction = (percent) => String(Math.round(percent) / 100);
	return {
		id: SHELL_ID,
		canvas,
		stage: { label: 'Half-Life', about: ABOUT, model: MENU_LOOK_MODEL + MENU_ART_MODEL + TOUCH_MODEL, texts: { stats: { title: STATS_TITLE } } },
		bar: {
			about: { label: 'About Half-Life', help: 'The game: what it is, who made it, and what this page runs.' },
			texts: { askLeave: ASK_LEAVE, nothingToImport: NOTHING_TO_IMPORT },
			menu: {
				// the icons of rows that the shell does not know by name: the two sound sliders, as Raptor's Sound section has them, and the About
				icons: { Music: 'note', 'Sound FX': 'sparkles', 'Suit voice': 'voice', 'About Half-Life': 'lambda', 'Menu appearance': 'list', 'Menu style': 'brush', 'HD backgrounds': 'image', 'Animated game title': 'type', 'Mouse sensitivity': 'gauge', 'Reverse mouse': 'vmove', 'Mouse filter': 'effects', 'Ignore mouse': 'mouse', 'Enable acceleration': 'ffwd', 'Power factor': 'bolt', 'Power multiplier': 'bolt', Exponent: 'bolt', Grid: 'grid', 'Grid size': 'grid', Crosshair: 'target', 'Auto-aim': 'steer', 'Builtin on-screen keyboard': 'keyboard', ...Object.fromEntries(['Axis 1', 'Axis 2', 'Axis 3', 'Axis 4', 'Axis 5', 'Axis 6'].map((label) => [label, 'joystick'])), Side: 'gauge', Forward: 'gauge', 'Look X': 'gauge', 'Look Y': 'gauge', ...Object.fromEntries(['Invert side', 'Invert forward', 'Invert Look X', 'Invert Look Y'].map((label) => [label, 'vmove'])) },
				howTo: { keyboard: howToKeyboard, mouseNote: MOUSE_NOTE, more: howToMore },
				// Mouse controls (in Controls) ends with the game's own mouse settings, those of its Advanced controls screen that change what the mouse does here (mouse-rows.js): the cvars as the engine
				// has them now, or as the saved config.cfg has them until it is up
				mouse: { rows: mouseRows({ cvar: (name) => liveCvar(name) ?? readCvar(settingsText?.() ?? null, name), command: (text) => engine.command(text) }) },
				// Keyboard controls (in Controls) start with the game's built-in on-screen keyboard, the one setting of its Gamepad screen that is about the keyboard (keyboard-rows.js); Redefine keyboard keys follows, after a separator
				keyboard: { rows: keyboardRows({ cvar: (name) => liveCvar(name) ?? readCvar(settingsText?.() ?? null, name), command: (text) => engine.command(text) }) },
				// Touch controls (in Controls) have, after Show controls, the settings of the game's own Touch options screen (touch-rows.js): the cvars as the engine has them now
				touch: { help: TOUCH_HELP, rows: touchRows({ cvar: (name) => liveCvar(name) ?? readCvar(settingsText?.() ?? null, name), live: (name) => liveCvar(name), command: (text) => engine.command(text) }) },
				// Gamepad controls (in Controls) are the settings of the game's own Gamepad screen (gamepad-rows.js): the cvars, and the text of the axis binding, as the engine has them now or as the saved config.cfg has them
				gamepad: { help: GAMEPAD_HELP, rows: gamepadRows({ cvar: (name) => liveCvar(name) ?? readCvar(settingsText?.() ?? null, name), text: (name) => liveText(name) ?? readCvarText(settingsText?.() ?? null, name), command: (text) => engine.command(text) }) },
				// the Game section: Crosshair and Auto-aim (game-rows.js), then Menu appearance (a list of the menu's Menu style, menu-look.js, and the switches of its HD backgrounds and its animated game title, menu-art.js), then, with data, Saved Data (Export data, Import data and Forget)
				game: {
					value: () => '',
					help: data ? GAME_HELP : MENU_LOOK_HELP,
					rows: (d, ui) => {
						// the game's own settings that are not about the mouse come first, those of its Advanced controls screen that are left (game-rows.js): Crosshair and Auto-aim
						gameplay(d, ui);
						const menuRow = INGAME_IDS.some((id) => ui.sel(id));
						if (menuRow || data) d.push({ kind: 'sep' });
						// Menu appearance opens the three options of the game's own menu: its Menu style (fonts or bitmaps), its HD backgrounds and its animated game title
						if (menuRow) d.push(ui.goRow('Menu appearance', 'ingame', '', MENU_LOOK_HELP));
						if (!data) return d;
						// Saved Data, as Raptor's Game section has it: a row that says how many games the engine has saved, and opens them with Export data, Import data and Forget data
						const saved = savedGames().length;
						if (menuRow) d.push({ kind: 'sep' });
						d.push(ui.goRow('Saved Data', 'saved', saved ? `${saved} saved ${saved === 1 ? 'game' : 'games'}` : 'no saved games', SAVED_HELP));
						return d;
					}
				},
				views: {
					// the view of Menu appearance: Menu style (menu-look.js: Fonts or Bitmaps), then the switches of the HD backgrounds and the animated game title (menu-art.js)
					ingame: (d, ui) => {
						const look = ui.sel('menulook');
						if (look) d.push(ui.selectRow(look));
						for (const id of ['hdbackground', 'animatedtitle']) {
							const button = ui.sel(id);
							if (button) d.push(ui.toggleRow(button));
						}
						return d;
					},
					// the view of Saved Data: the games the engine has saved, each with the size of its file, then the buttons that export, import and forget the data
					saved: (d, ui) => {
						d.push({ kind: 'grp', label: 'Game saves' });
						const games = savedGames();
						if (!games.length) d.push({ kind: 'note', info: true, label: 'No saved games yet: Quick save and the game\'s own Save game screen make them.' });
						for (const game of games) d.push({ kind: 'info', label: game.name, value: `${Math.max(1, Math.round(game.size / 1024))} KB`, help: `${game.name}.sav, ${game.size} bytes: a game the engine saved.` });
						return ui.dataRows(d);
					}
				}
			},
			...(data ? { data } : {})
		},
		volumes: [
			{ id: 'music', label: 'Music', help: MUSIC_HELP, dflt: 100, get: () => cvar('MP3Volume'), set: (percent) => engine.command(`MP3Volume ${fraction(percent)}`) },
			{ id: 'sfx', label: 'Sound FX', help: SOUND_HELP, dflt: 70, get: () => cvar('volume'), set: (percent) => engine.command(`volume ${fraction(percent)}`) },
			{ id: 'suit', label: 'Suit voice', help: SUIT_HELP, dflt: 25, get: () => cvar('suitvolume'), set: (percent) => engine.command(`suitvolume ${fraction(percent)}`) }
		],
		// the game's own Audio screen has sliders for the same three cvars and writes them as they are dragged, and takes them from the game bar's console commands (mainui-audio-live.patch):
		// the game bar's sliders look again every this many ms, while the game runs
		volumesWatch: 120,
		// the size the player chose for the picture (Scale of the game bar): the engine's own `width` and `height`, which are the size of its window in CSS pixels (its canvas is
		// that times the device pixel ratio, so the shell's sizes, the box over the divisor in CSS pixels, need nothing more). The engine takes a new size at once while it runs, and the
		// whole window again when the window changes, so the shell says it again after every change of the window (the engine does not keep it in config.cfg: the shell does)
		// the Aspect ratio of the game bar (the shell's aspect.js): the picture at a shape in the middle of the window, which the game is asked to draw at with the size below
		aspect: true,
		// the engine locks the pointer itself (SDL does, when the game wants the mouse for looking): the shell keeps the Capture mouse button of the game bar and, in Controls, Mouse controls with Capture mouse
		// on click and Raw input, as it does for Raptor, and asks for every lock with raw movement unless Raw input is off (capture.js). Raw input is the engine's own m_rawinput too (on Windows it chooses
		// the engine's raw mouse code, and the game's Advanced controls screen has it as a checkbox): the game bar says it with the cvar once the engine is up, and the page's own setting counts before
		capture: {
			raw: {
				get: () => { const value = liveCvar('m_rawinput'); return value === null ? null : value !== 0; },
				set: (on) => engine.command(`m_rawinput ${on ? 1 : 0}`)
			}
		},
		picture: {
			// the engine draws at device resolution: its canvas is the size it is asked for times the device pixel ratio, which is what the Scale labels say, "0.5x (960x540)"
			density: () => globalThis.devicePixelRatio || 1,
			// the engine cannot draw below 320x200 (VID_MIN_WIDTH and VID_MIN_HEIGHT of its vid_common.h): asked for less (0.25x of a window that is under 800 pixels high), it draws at a size of its own that
			// is not the window's. The shell asks for the smallest size of the window's shape instead, and the Scale label says it
			min: { width: 320, height: 200 },
			size: (width, height) => {
				engine.command(`width ${width}`);
				engine.command(`height ${height}`);
			},
			// what draws the picture: the engine takes its renderer as it starts, so the page starts the game again with the one picked here (renderer.js)
			renderer: { ...RENDERERS, set: (value) => onRenderer?.(value) },
			// the engine waits for the screen (gl_vsync 1), or draws at most so many pictures a second (fps_max, with gl_vsync off)
			frameRate: {
				choices: FRAME_RATES, dflt: '0',
				set: (value) => {
					if (value === '0') { engine.command('gl_vsync 1'); return; }
					engine.command('gl_vsync 0');
					engine.command(`fps_max ${value}`);
				}
			},
			// the game's own Brightness and Gamma, which the game bar shows from 0 to 100 as the in-game Video options do (the cvars brightness and gamma, which the engine keeps in config.cfg)
			// both ways: what the game's own Video options screen sets (it writes the cvars as its sliders are dragged) is read from the running engine, and the game bar's sliders look again every
			// `watch` ms, while the game runs; its screen follows the cvars that the game bar's sliders set (mainui-video-options-live.patch). Until the engine is up what is shown is what the
			// entry's saved config.cfg has
			light: {
				watch: 120,
				brightness: {
					dflt: BRIGHTNESS_START,
					get: () => { const value = liveCvar('brightness') ?? readCvar(settingsText?.() ?? null, 'brightness'); return value === null ? null : percentOf(value, 0, BRIGHTNESS_TO); },
					set: (percent) => engine.command(`brightness ${cvarOf(percent, 0, BRIGHTNESS_TO)}`)
				},
				gamma: {
					dflt: GAMMA_START,
					get: () => { const value = liveCvar('gamma') ?? readCvar(settingsText?.() ?? null, 'gamma'); return value === null ? null : percentOf(value, GAMMA_FROM, GAMMA_TO); },
					set: (percent) => engine.command(`gamma ${cvarOf(percent, GAMMA_FROM, GAMMA_TO)}`)
				}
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
