// The game bar's Redefine keys on the engine's own bindings: the provider that the shell's createCanvasShell takes as `keys` (wasm/shell/web/gamekeys.js says what a provider is).
// The engine keeps a key's binding itself, so it is read from there (Wasm_KeyBinding, an engine export, see recipe/patches/engine-key-binding-export.patch) and written with the console
// commands bind and unbind; every write is followed by the engine writing its config and the page keeping a copy (settings.js), so that it is there after a reload.

import { ENGINE_KEYS, MOUSE_KEYS, codeOf, engineKey, keyLabel, refusal } from './key-names.js';

// the console's parser reads a backslash in quotes as the start of an escape, so bind and unbind cannot take that key by its name: the engine takes any key by its hex number too
const consoleName = (key) => (key === '\\' ? '0x5c' : key);

/** engine: { command(text), binding(name), saveSettings() } (what startEngine answers with); quickKeys: { key: command }, the keys the page binds for Quick save and Quick load (keys.js),
 * worded as the in-game menu looks them up. start({ actions, defaults }) is called when a menu entry starts, with its own lists (key-lists.js). */
export function engineKeys({ engine, quickKeys = {} }) {
	const actions = [];
	let defaults = [];
	let started = false;
	const bindLine = (key, action) => engine.command(`bind "${consoleName(key)}" "${action}"`);
	// the menu names a key by the exact words of its own action: Day One's quick save is "echo Quicksaving...; wait; save quick", where the other entries have "save quick"; and a default
	// may be written in other case ("+ATTACK"), which is the same command to the engine and another action to the screen
	const asTheEntryWords = (command) => actions.find((a) => a.id.toLowerCase() === command.toLowerCase() || a.id.split(';').some((part) => part.trim().toLowerCase() === command.toLowerCase()))?.id ?? command;

	return {
		actions,
		slots: 2,
		live: true,
		mouse: { buttons: MOUSE_KEYS },
		available: () => started,

		start(entry) {
			actions.splice(0, actions.length, ...entry.actions);
			defaults = entry.defaults;
			started = actions.length > 0;
		},

		fromEvent(event) {
			const why = refusal(event.code);
			if (why) return { refused: why };
			const key = engineKey(event.code);
			if (key) return { key };
			return { refused: `${event.key?.length === 1 ? event.key.toUpperCase() : event.code} cannot be used for the game.` };
		},

		label: keyLabel,

		// the picture of a key in How to play
		code: codeOf,

		read() {
			const bindings = {};
			for (const name of ENGINE_KEYS) {
				const command = engine.binding(name);
				if (command) bindings[name] = command;
			}
			return bindings;
		},

		bind(key, action) {
			if (action === null) engine.command(`unbind "${consoleName(key)}"`);
			else bindLine(key, action);
			// the engine may not take a key (the console parser, a name it does not know): then nothing is kept
			if (engine.binding(key) !== (action ?? '')) throw new Error(`${keyLabel(key)} cannot be used for the game.`);
			engine.saveSettings();
		},

		reset() {
			engine.command('unbindall');
			const wanted = [];
			if (defaults.length) for (const { key, action } of defaults) wanted.push([key, asTheEntryWords(action)]);
			else engine.command('resetkeys');
			for (const [key, action] of Object.entries(quickKeys)) {
				if (!defaults.some((d) => d.key.toLowerCase() === key.toLowerCase())) wanted.push([key, asTheEntryWords(action)]);
			}
			for (const [key, action] of wanted) bindLine(key, action);
			engine.saveSettings();
			// what the engine would not take is said, once everything else is in place
			const failed = wanted.filter(([key, action]) => engine.binding(key) !== action).map(([key]) => keyLabel(key));
			if (failed.length) throw new Error(`${[...new Set(failed)].join(', ')} could not be set.`);
		}
	};
}
