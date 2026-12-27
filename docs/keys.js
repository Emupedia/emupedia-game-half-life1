// Quick save and quick load are bound at the end of config.cfg, which the engine runs after any other key file. The Hazard Course and
// Uplink data bring a config.cfg that clears every key and leaves both unbound. Day One and Retail bring none; they do have F6 and F7, from
// default.cfg or from the engine, but not in words the menu recognises.

import { parseDefaults } from './key-lists.js';

// A mod's data is in a folder of its own over the base game's (games.js, folderOf): the engine reads the mod's file where it has one and writes config.cfg there, so the page does both in the same way
/** The bytes of a game file such as default.cfg: the mod's, or the base game's where it has none; undefined where neither has. */
export const fileOf = (files, folder, path) => files.get(`${folder}/${path}`) ?? files.get(`valve/${path}`);

// worded exactly as the in-game menu looks them up, so that its Save/load screen can name the keys
const KEYS = { F6: 'save quick', F7: 'load quick' };
export const QUICK_KEYS = KEYS;                        // (the game bar's Reset keys binds them too: engine-keys.js)

// the line of a config file that binds a key; a comment does not start with "bind"
const binding = (key) => new RegExp(`^[ \\t]*bind[ \\t]+"?${key}"?[ \\t]`, 'im');

/** files maps path -> bytes and is changed in place. Only keys the data's own config.cfg leaves unbound are added. */
export function addQuickSaveKeys(files, folder = 'valve') {
	const config = files.get(`${folder}/config.cfg`) ?? new Uint8Array(0);
	const current = new TextDecoder().decode(config);
	const lines = Object.entries(KEYS)
		.filter(([key]) => !binding(key).test(current))
		.map(([key, command]) => `bind "${key}" "${command}"`);
	if (!lines.length) return;
	appendToConfig(files, `\n${lines.join('\n')}\n`, folder);
}

// the console's parser reads a backslash in quotes as the start of an escape, so a bind line cannot name that key: the engine takes any key by its hex number too (engine-keys.js)
const consoleName = (key) => (key === '\\' ? '0x5c' : key);

/**
 * files maps path -> bytes and is changed in place. A game that has a kb_def.lst (the list of keys that the Use Defaults of the in-game Controls screen binds) starts with those keys:
 * every key unbound, then the file's bound, as that button does. The engine starts with its own keys (a table: the keypad's arrows, the gamepad's buttons), and the startup file
 * (valve.rc) of Retail, Hazard Course and Uplink never runs their default.cfg, so a new game had no WASD, which Use Defaults then gave. The lines go at the end of config.cfg,
 * which the engine runs last; the player's own keys replace the file when there are some (settings.js). The quick save keys are left to addQuickSaveKeys, which words them as the
 * menu looks them up. Day One has no kb_def.lst: its valve.rc runs its default.cfg.
 */
export function addDefaultKeys(files, folder = 'valve') {
	const list = fileOf(files, folder, DEFAULTS_PATH);
	const quick = Object.keys(KEYS).map((key) => key.toLowerCase());
	const defaults = list ? parseDefaults(new TextDecoder().decode(list)).filter(({ key }) => !quick.includes(key.toLowerCase())) : [];
	if (!defaults.length) return;
	// the gamepad's buttons keep what the engine gives them: unbindall would take them, and nothing of kb_def.lst gives a button of a gamepad an action, so it could not be played with one
	const bound = new Set(defaults.map(({ key }) => key.toLowerCase()));
	const pad = GAMEPAD_KEYS.filter(([key]) => !bound.has(key.toLowerCase()));
	const lines = [...defaults.map(({ key, action }) => [consoleName(key), action]), ...pad].map(([key, action]) => `bind "${key}" "${action}"`);
	appendToConfig(files, `\nunbindall\n${lines.join('\n')}\n`, folder);
}

// The movement keys of the page: WASD and the arrows walk and step to the sides (the arrows turned, and the comma and the period stepped, in the data of the game), and the comma and the period
// turn, below the arrows. [the key, what the data binds it to, what the page binds it to]
const ARRANGED = [['LEFTARROW', '+left', '+moveleft'], ['RIGHTARROW', '+right', '+moveright'], [',', '+moveleft', '+left'], ['.', '+moveright', '+right']];
const regex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * files maps path -> bytes and is changed in place. The keys that the data of the game starts with, in valve/gfx/shell/kb_def.lst (what the Use Defaults of the in-game Controls screen binds, and
 * what a new game starts with: addDefaultKeys) and, for a game that has none (Day One), in valve/default.cfg, are changed so that the arrows step to the sides, as WASD do, and the comma and the
 * period turn. Only a line that binds one of those four keys to what the data has it bound to is changed (the rest of the file, the spaces and the line ends stay as they were), so a file that
 * binds them to something else is left alone, and so is the config.cfg of the data or the player. The page runs this first, before addDefaultKeys reads the list, and every list that is read
 * after it (the game bar's Reset the keys, How to play) is the changed one.
 */
export function arrangeMovementKeys(files, folder = 'valve') {
	for (const path of [...new Set(['valve', folder])].flatMap((game) => [`${game}/${DEFAULTS_PATH}`, `${game}/default.cfg`])) {
		const data = files.get(path);
		if (!data) continue;
		const before = new TextDecoder().decode(data);
		let after = before;
		for (const [key, from, to] of ARRANGED) {
			const list = new RegExp(`^(\\s*"${regex(key)}"\\s+"?)${regex(from)}("?\\s*)$`, 'gmi');
			const bind = new RegExp(`^(\\s*bind\\s+"?${regex(key)}"?\\s+"?)${regex(from)}("?(?:\\s*\\/\\/.*)?\\s*)$`, 'gmi');
			after = after.replace(list, `$1${to}$2`).replace(bind, `$1${to}$2`);
		}
		if (after !== before) files.set(path, new TextEncoder().encode(after));
	}
}

/**
 * The text of a config.cfg that the engine wrote and a browser kept, with the page's movement keys in place of the data's, when the player has the data's: the arrows turn and the comma and the
 * period step to the sides, all four, as bound by the data (ARRANGED). They are changed so that the arrows step and the comma and the period turn, as a new game starts with them (arrangeMovementKeys). A
 * config that has any of the four otherwise (the player's own key), that has the page's already or that has none of them is returned as it is, and so is a line's spacing, case of the key and end. The page
 * does it once, to a copy kept before it arranged the keys (settings.js, VERSION 3).
 */
export function arrangeStoredMovementKeys(text) {
	if (typeof text !== 'string') return text;
	const line = (key, command) => new RegExp(`^([ \\t]*bind[ \\t]+"?${regex(key)}"?[ \\t]+"?)${regex(command)}("?(?:\\s*\\/\\/.*)?\\s*)$`, 'gmi');
	if (!ARRANGED.every(([key, from]) => line(key, from).test(text))) return text;
	return ARRANGED.reduce((out, [key, from, to]) => out.replace(line(key, from), (match, before, after) => `${before}${to}${after}`), text);
}

/** What the engine gives the buttons of a gamepad (the table of keys in engine/client/keys.c: A, B, X and Y as on an Xbox controller, the sticks and shoulders, the triggers). */
export const GAMEPAD_KEYS = [
	['A_BUTTON', '+jump'], ['B_BUTTON', '+use'], ['X_BUTTON', '+reload'], ['Y_BUTTON', 'impulse 100'], ['BACK', 'pause'], ['START', 'cancelselect'],
	['STICK1', '+speed'], ['STICK2', '+duck'], ['L1_BUTTON', '+duck'], ['R1_BUTTON', '+attack'],
	['DPAD_UP', 'impulse 201'], ['DPAD_DOWN', 'lastinv'], ['DPAD_LEFT', 'invprev'], ['DPAD_RIGHT', 'invnext'],
	['L2_BUTTON', '+speed'], ['R2_BUTTON', '+attack2'], ['LTRIGGER', '+speed'], ['RTRIGGER', '+attack2']
];

const DEFAULTS_PATH = 'gfx/shell/kb_def.lst';

// appended as bytes, so that what was there stays exactly as it was
function appendToConfig(files, text, folder) {
	const config = files.get(`${folder}/config.cfg`) ?? new Uint8Array(0);
	const added = new TextEncoder().encode(text);
	const patched = new Uint8Array(config.length + added.length);
	patched.set(config);
	patched.set(added, config.length);
	files.set(`${folder}/config.cfg`, patched);
}

// ---- a stored config that is the engine's own
// A game played before the first game started with its own keys has the engine's table of keys in the config.cfg that the page kept (nothing of the player's: a new game started with the
// table, and the engine writes whatever it has), and that stored copy goes over the data's own config, so the player kept the engine's keys, with no WASD, for ever, while the Use Defaults of the
// Controls screen gave the keys of the data. A stored config whose keys are those of the engine's table, and no others, is the engine's and not the player's.

// the keys of the engine that do something (engine/client/keys.c, keynames[]: the others are unbound), and the two that the page binds itself (QUICK_KEYS)
const ENGINE_KEYS = new Map([
	['ESCAPE', 'cancelselect'], ['SPACE', '+jump'], ['UPARROW', '+forward'], ['DOWNARROW', '+back'], ['LEFTARROW', '+left'], ['RIGHTARROW', '+right'], ['ALT', '+strafe'], ['CTRL', '+attack'],
	['SHIFT', '+speed'], ['F1', 'cmd help'], ['F2', 'menu_savegame'], ['F3', 'menu_loadgame'], ['F4', 'menu_controls'], ['F5', 'menu_creategame'], ['F6', 'savequick'], ['F7', 'loadquick'],
	['F8', 'stop'], ['F10', 'menu_main'], ['F12', 'snapshot'], ['DEL', '+lookdown'], ['PGDN', '+lookup'], ['END', 'centerview'], ['MOUSE1', '+attack'], ['MOUSE2', '+attack2'],
	['KP_UPARROW', '+forward'], ['KP_LEFTARROW', '+left'], ['KP_RIGHTARROW', '+right'], ['KP_END', 'centerview'], ['KP_DOWNARROW', '+back'], ['KP_PGDN', '+lookup'], ['KP_DEL', '+lookdown'],
	['PAUSE', 'pause'], ['A_BUTTON', '+jump'], ['B_BUTTON', '+use'], ['X_BUTTON', '+reload'], ['Y_BUTTON', 'impulse 100'], ['BACK', 'pause'], ['START', 'cancelselect'], ['STICK1', '+speed'],
	['STICK2', '+duck'], ['L1_BUTTON', '+duck'], ['R1_BUTTON', '+attack'], ['DPAD_UP', 'impulse 201'], ['DPAD_DOWN', 'lastinv'], ['DPAD_LEFT', 'invprev'], ['DPAD_RIGHT', 'invnext'],
	['L2_BUTTON', '+speed'], ['R2_BUTTON', '+attack2'], ['LTRIGGER', '+speed'], ['RTRIGGER', '+attack2']
]);
const PAGE_KEYS = new Map(Object.entries(KEYS).map(([key, action]) => [key.toUpperCase(), action.toLowerCase()]));

// a line of a config that binds a key: the key and the action, each with or without quotes ("bind ESCAPE "cancelselect"" as the engine writes it, "bind "w" "+forward"" as the page does)
const BIND = /^[ \t]*bind[ \t]+(?:"([^"]*)"|(\S+))[ \t]+(?:"([^"]*)"|(\S+))[ \t]*(?:\/\/.*)?$/i;
const lines = (text) => text.split(/\r?\n/);

/** Whether the keys of a stored config.cfg are the engine's own: every key it binds is one of the engine's table with the action that the table gives it (or one that the page binds itself,
 * Quick save and Quick load), and none is unbound. A config with no keys has none of the player's either. */
export function engineKeysOnly(config) {
	for (const line of lines(config)) {
		if (/^[ \t]*unbind[ \t]/i.test(line)) return false;
		const match = BIND.exec(line);
		if (!match) continue;
		const key = (match[1] ?? match[2]).toUpperCase(), action = (match[3] ?? match[4]).toLowerCase();
		if (ENGINE_KEYS.get(key)?.toLowerCase() !== action && PAGE_KEYS.get(key) !== action) return false;
	}
	return true;
}

const withoutKeys = (config) => lines(config).filter((line) => !/^[ \t]*(bind|unbind|unbindall)\b/i.test(line)).join('\n');

/**
 * The config.cfg that a game with the data's config (dataConfig, as text, with the keys of its kb_def.lst that addDefaultKeys appended) starts with when its stored config (stored, text) is
 * the engine's own (engineKeysOnly): the data's, then what else the player set (the keys of the stored one left out). null when there is nothing to do: the stored config has keys of the
 * player's, or the data has no keys of its own to bring (no kb_def.lst: Day One has its keys in its default.cfg, which the stored copy has already, as the engine wrote them).
 */
export function keysFromData(dataConfig, stored) {
	if (typeof dataConfig !== 'string' || typeof stored !== 'string') return null;
	if (!/^[ \t]*unbindall[ \t]*$/im.test(dataConfig) || !engineKeysOnly(stored)) return null;
	return `${dataConfig.replace(/\s*$/, '')}\n${withoutKeys(stored)}`;
}
