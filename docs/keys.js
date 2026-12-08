// Quick save and quick load are bound at the end of config.cfg, which the engine runs after any other key file. The Hazard Course and
// Uplink data bring a config.cfg that clears every key and leaves both unbound. Day One and Retail bring none; they do have F6 and F7, from
// default.cfg or from the engine, but not in words the menu recognises.

import { parseDefaults } from './key-lists.js';

// worded exactly as the in-game menu looks them up, so that its Save/load screen can name the keys
const KEYS = { F6: 'save quick', F7: 'load quick' };
export const QUICK_KEYS = KEYS;                        // (the game bar's Reset keys binds them too: engine-keys.js)

// the line of a config file that binds a key; a comment does not start with "bind"
const binding = (key) => new RegExp(`^[ \\t]*bind[ \\t]+"?${key}"?[ \\t]`, 'im');

/** files maps path -> bytes and is changed in place. Only keys the data's own config.cfg leaves unbound are added. */
export function addQuickSaveKeys(files) {
	const config = files.get('valve/config.cfg') ?? new Uint8Array(0);
	const current = new TextDecoder().decode(config);
	const lines = Object.entries(KEYS)
		.filter(([key]) => !binding(key).test(current))
		.map(([key, command]) => `bind "${key}" "${command}"`);
	if (!lines.length) return;
	appendToConfig(files, `\n${lines.join('\n')}\n`);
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
export function addDefaultKeys(files) {
	const list = files.get(DEFAULTS_PATH);
	const quick = Object.keys(KEYS).map((key) => key.toLowerCase());
	const defaults = list ? parseDefaults(new TextDecoder().decode(list)).filter(({ key }) => !quick.includes(key.toLowerCase())) : [];
	if (!defaults.length) return;
	// the gamepad's buttons keep what the engine gives them: unbindall would take them, and nothing of kb_def.lst gives a button of a gamepad an action, so it could not be played with one
	const bound = new Set(defaults.map(({ key }) => key.toLowerCase()));
	const pad = GAMEPAD_KEYS.filter(([key]) => !bound.has(key.toLowerCase()));
	const lines = [...defaults.map(({ key, action }) => [consoleName(key), action]), ...pad].map(([key, action]) => `bind "${key}" "${action}"`);
	appendToConfig(files, `\nunbindall\n${lines.join('\n')}\n`);
}

/** What the engine gives the buttons of a gamepad (the table of keys in engine/client/keys.c: A, B, X and Y as on an Xbox controller, the sticks and shoulders, the triggers). */
export const GAMEPAD_KEYS = [
	['A_BUTTON', '+jump'], ['B_BUTTON', '+use'], ['X_BUTTON', '+reload'], ['Y_BUTTON', 'impulse 100'], ['BACK', 'pause'], ['START', 'cancelselect'],
	['STICK1', '+speed'], ['STICK2', '+duck'], ['L1_BUTTON', '+duck'], ['R1_BUTTON', '+attack'],
	['DPAD_UP', 'impulse 201'], ['DPAD_DOWN', 'lastinv'], ['DPAD_LEFT', 'invprev'], ['DPAD_RIGHT', 'invnext'],
	['L2_BUTTON', '+speed'], ['R2_BUTTON', '+attack2'], ['LTRIGGER', '+speed'], ['RTRIGGER', '+attack2']
];

const DEFAULTS_PATH = 'valve/gfx/shell/kb_def.lst';

// appended as bytes, so that what was there stays exactly as it was
function appendToConfig(files, text) {
	const config = files.get('valve/config.cfg') ?? new Uint8Array(0);
	const added = new TextEncoder().encode(text);
	const patched = new Uint8Array(config.length + added.length);
	patched.set(config);
	patched.set(added, config.length);
	files.set('valve/config.cfg', patched);
}
