// Export data and Import data of the game bar (the shell's bar.data, see wasm/shell/web/bar.js): the saved games and the stored settings of every menu entry, in one ZIP.
// The folders in it are named as the game's own (<entry>/valve/save/NAME.sav and .bmp, <entry>/valve/config.cfg, opengl.cfg and touch.cfg; a mod's in its folder, opfor/gearbox/...), so that one can be unpacked into a native
// Half-Life folder. The page's own choices (the shell's) are added to the file by the shell.
//
// The saved games and the stored settings are read and written through two small objects, so that this file is plain logic (idb-store.js is the real store of the saved
// games, settings.js has the real stored settings):
//   store     { available(), list(): ids of the entries that have saved games, readFolder(id): [{ name, bytes }], names(id): the names in the entry's folder,
//             writeFolder(id, files, remove): all or nothing, and the names in `remove` are deleted with it }
//   settings  { read(id): { 'valve/config.cfg': text, ... }, write(id, texts) }, with the paths of the entry's game folder
// halt() stops what the running game would write by itself (settings.halt(), saves.halt()) and answers when what was being written is over (or rejects when it does not end): it comes before anything is written;
// resume() lets it write again when an import failed; prepare() makes the running game's latest settings the stored ones: an export asks for it first.

import { folderOf, GAMES } from './games.js';
import { ENGINE_WROTE } from './settings.js';

const IDS = GAMES.map((game) => game.id);
const FOLDERS = new Map(GAMES.map((game) => [game.id, folderOf(game)]));
const CONFIGS = ['config.cfg', 'opengl.cfg', 'touch.cfg'];

// <entry>/<its game folder>/save/<name>.sav|.bmp, <entry>/<folder>/config.cfg, opengl.cfg and touch.cfg: nothing else, nothing deeper, no dots but the extension's
const PATH = new RegExp(`^(${IDS.join('|')})/(${[...new Set(FOLDERS.values())].join('|')})/(?:save/([A-Za-z0-9_-]{1,60})\\.(sav|bmp)|(config|opengl|touch)\\.cfg)$`, 'i');
// the parts of a path of an export, or null: the folder has to be the entry's own
const partsOf = (name) => {
	const match = PATH.exec(name);
	if (!match) return null;
	const [, entry, folder, base, kind, config] = match, id = entry.toLowerCase();
	return folder.toLowerCase() === FOLDERS.get(id) ? { id, base: base?.toLowerCase(), kind: kind?.toLowerCase(), config: config?.toLowerCase() } : null;
};
const SAVE_FILE = /^[A-Za-z0-9_-]{1,60}\.(?:sav|bmp)$/;

const MAX_SAV = 8 * 1048576, MAX_BMP = 4 * 1048576, MAX_CONFIG = 65536;

const startsWith = (bytes, text) => text.split('').every((c, i) => bytes[i] === c.charCodeAt(0));
const encode = (text) => new TextEncoder().encode(text);
function textOf(bytes) {
	try {
		const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
		return text.includes('\u0000') ? null : text;
	} catch {
		return null;
	}
}
const titleOf = (id) => GAMES.find((game) => game.id === id).title;
// what the question says when the saved games that are here could not be listed
const UNLISTED = ' (the saved games that are here could not be looked at: those of the same name are replaced all the same)';

const STEM = /^(.+)\.(sav|bmp)$/i;
// "a", "a and b", "a, b and c"; more than eight: "a, b, c, d, e, f, g, h and 4 more"
function nameList(names) {
	const shown = names.slice(0, 8);
	if (names.length > shown.length) return `${shown.join(', ')} and ${names.length - shown.length} more`;
	return shown.length > 1 ? `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}` : shown[0];
}
// what the question says of the saved games that are replaced: " (replacing the one named a that is here now)", or nothing
const replacing = (replaced) => (replaced.length
	? ` (replacing the ${replaced.length === 1 ? 'one' : 'ones'} named ${nameList(replaced)} that ${replaced.length === 1 ? 'is' : 'are'} here now)` : '');
// a rejection is not always an Error (an IndexedDB request can give null)
const why = (error) => (error && error.message) || (error ? String(error) : 'no reason was given');

/** The object the shell's bar takes as `data`. */
export function createDataFiles({ store, settings, halt = () => {}, resume = () => {}, prepare = () => {} }) {
	// What an entry has now that saved games of these names (bases, lower case) make stale: the names they replace and the files to delete with the write, which are those of
	// one of the names in any other case, and the picture of a saved game that comes without one. An entry whose folder cannot be listed is written without it.
	async function staleOf(id, bases, files) {
		let here = [], listed = true;
		try {
			here = await store.names(id);
		} catch {
			listed = false;                                                           // (the saved games are written all the same, and the question says so)
		}
		const stems = new Set(bases), written = new Set(files.map((file) => file.name));
		const taken = here.filter((name) => STEM.test(name) && stems.has(name.replace(STEM, '$1').toLowerCase()));
		const replaced = [...stems].filter((stem) => taken.some((name) => name.toLowerCase() === `${stem}.sav`));
		return { replaced, remove: taken.filter((name) => !written.has(name)), listed };
	}

	return {
		limits: { maxSize: MAX_SAV, maxTotal: 256 * 1048576 },                      // (for the ZIP reader: no file of an export is larger than a saved game may be, and a name over it is refused by name)
		accept: '.zip,.json',                                       // (a saved game or a settings file on its own cannot be imported: the folders of the ZIP file say which entry it is of)
		edition: () => '',
		available: () => store.available(),

		/** The files of every entry, and, as `notes` on the array, a sentence for what could not be read (the export is a backup: one entry's trouble does not stop the others). */
		async files() {
			const out = [], notes = [];
			try {
				await prepare();                                                    // (the stored settings of the running game are what it has written until now)
			} catch (error) {
				notes.push(`The game could not be asked for its latest settings (${why(error)}), so a key changed a moment ago may not be in this file.`);
			}
			let have = [];
			try {
				have = await store.list();
			} catch (error) {
				notes.push(`The browser would not say which saved games it keeps (${why(error)}), so none are in this file.`);
			}
			for (const id of IDS) {
				if (have.includes(id)) {
					try {
						for (const { name, bytes } of await store.readFolder(id)) if (SAVE_FILE.test(name)) out.push({ name: `${id}/${FOLDERS.get(id)}/save/${name}`, bytes });
					} catch (error) {
						notes.push(`${titleOf(id)}: its saved games could not be read (${why(error)}), so they are not in this file.`);
					}
				}
				const texts = settings.read(id);
				for (const path of CONFIGS.map((name) => `${FOLDERS.get(id)}/${name}`)) if (typeof texts[path] === 'string') out.push({ name: `${id}/${path}`, bytes: encode(texts[path]) });
			}
			out.notes = notes;
			return out;
		},

		// (the shell asks with the name, the last part of the path in the ZIP file, and the path: the folders say which entry a file is of. A file that is too big is not turned down here, where
		// nothing would tell the player: the ZIP reader refuses it by name, with the limits above, and read() lists what is over the limit of its kind as not used)
		importable: (name, path = name) => partsOf(path) !== null,

		/** Sorts the files into what this page can use (parts, and a line for each entry for the shell's question) and what it cannot (unusable, by the paths as given, in the
		 * order they came). Each file is { path (or name), bytes }. */
		async read(entries) {
			const bad = [];                                                         // [position, path]
			const by = new Map();                                                   // id -> { sav: Map(base -> file), bmp: Map(base -> file), configs: {} }
			const entry = (id) => {
				if (!by.has(id)) by.set(id, { sav: new Map(), bmp: new Map(), configs: {} });
				return by.get(id);
			};
			const bmps = [];
			for (const [position, entryFile] of entries.entries()) {
				const { bytes } = entryFile, name = entryFile.path ?? entryFile.name;
				const parts = partsOf(name);
				if (!parts) { bad.push([position, name]); continue; }
				const { id, base } = parts;
				if (parts.config) {                                                 // a config
					const path = `${FOLDERS.get(id)}/${parts.config}.cfg`, text = bytes.length <= MAX_CONFIG ? textOf(bytes) : null;
					if (text === null || !text.trim() || !text.includes(ENGINE_WROTE) || path in entry(id).configs) bad.push([position, name]); else entry(id).configs[path] = text;
				} else if (parts.kind === 'sav') {
					if (bytes.length > MAX_SAV || !startsWith(bytes, 'JSAV') || entry(id).sav.has(base)) bad.push([position, name]); else entry(id).sav.set(base, { name: `${base}.sav`, bytes });
				} else {
					bmps.push({ id, base, name, position, bytes });   // (after the saved games: a picture is used with its own)
				}
			}
			for (const { id, base, name, position, bytes } of bmps) {
				const own = entry(id);
				if (bytes.length > MAX_BMP || !startsWith(bytes, 'BM') || !own.sav.has(base) || own.bmp.has(base)) bad.push([position, name]); else own.bmp.set(base, { name: `${base}.bmp`, bytes });
			}
			const lines = [], parts = [];
			for (const id of IDS) {
				const own = by.get(id);
				if (!own) continue;
				const files = [];
				for (const [base, sav] of own.sav) files.push(sav, ...(own.bmp.has(base) ? [own.bmp.get(base)] : []));
				const saved = own.sav.size, configs = Object.keys(own.configs).length > 0;
				if (!saved && !configs) continue;
				const { replaced, remove, listed } = saved ? await staleOf(id, own.sav.keys(), files) : { replaced: [], remove: [], listed: true };
				const said = [];
				if (saved) said.push(`${saved} saved ${saved === 1 ? 'game' : 'games'}${listed ? replacing(replaced) : UNLISTED}`);
				if (configs) said.push('its keys and settings');
				lines.push(`• ${titleOf(id)}: ${said.join(' and ')}`);
				parts.push({ id, files, configs: own.configs, remove });
			}
			return { lines, later: [], unusable: bad.sort((a, b) => a[0] - b[0]).map(([, name]) => name), parts: { entries: parts } };
		},

		/** Writes what read() sorted out. The running game is stopped from writing first (and what it was writing is waited for); an entry's saved games are one all-or-nothing write, with
		 * the files that are stale removed in it, and its settings follow only
		 * when they were written. The first failure ends it: the game may write again (nothing it would overwrite was imported after that), and the Error that goes to the shell
		 * says why and which entries' saved games had been imported by then. */
		async apply(parts) {
			try {
				await halt();
			} catch (error) {
				resume();                                                                // (what the game was writing did not come to an end: nothing is written, and it may write as before)
				throw new Error(`the game that runs could not be stopped from saving first (${why(error)})`);
			}
			const imported = [];
			try {
				for (const { id, files, configs, remove = [] } of parts.entries) {
					if (files.length) {
						await store.writeFolder(id, files, remove);
						imported.push(titleOf(id));
					}
					if (Object.keys(configs).length) settings.write(id, { ...settings.read(id), ...configs });
				}
			} catch (error) {
				resume();
				throw new Error(imported.length ? `${why(error)} (saved games already imported: ${imported.join(', ')})` : why(error));
			}
		},
	};
}
