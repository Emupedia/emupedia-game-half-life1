// Quick save and quick load are bound at the end of config.cfg, which the engine runs after any other key file. The Hazard Course and
// Uplink data bring a config.cfg that clears every key and leaves both unbound. Day One and Retail bring none; they do have F6 and F7, from
// default.cfg or from the engine, but not in words the menu recognises.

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

	// appended as bytes, so that what was there stays exactly as it was
	const added = new TextEncoder().encode(`\n${lines.join('\n')}\n`);
	const patched = new Uint8Array(config.length + added.length);
	patched.set(config);
	patched.set(added, config.length);
	files.set('valve/config.cfg', patched);
}
