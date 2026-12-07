// Export data and Import data of the game bar (the shell's bar.data, see wasm/shell/web/bar.js): the saved games and the stored settings of every menu entry, in one ZIP.
// The folders in it are named as the game's own (<entry>/valve/save/NAME.sav and .bmp, <entry>/valve/config.cfg and opengl.cfg), so that one can be unpacked into a native
// Half-Life folder. The page's own choices (the shell's) are added to the file by the shell.
//
// The saved games and the stored settings are read and written through two small objects, so that this file is plain logic (idb-store.js is the real store of the saved
// games, settings.js has the real stored settings):
//   store     { available(), list(): ids of the entries that have saved games, readFolder(id): [{ name, bytes }], writeFolder(id, files): all or nothing }
//   settings  { read(id): { 'valve/config.cfg': text, ... }, write(id, texts) }
// halt() stops what the running game would write by itself (settings.halt(), saves.halt()): it comes before anything is written; resume() lets it write again when an import failed.

import { GAMES } from './games.js';

const IDS = GAMES.map((game) => game.id);
const CONFIGS = ['valve/config.cfg', 'valve/opengl.cfg'];

// <entry>/valve/save/<name>.sav|.bmp, <entry>/valve/config.cfg, <entry>/valve/opengl.cfg: nothing else, nothing deeper, no dots but the extension's
const PATH = new RegExp(`^(${IDS.join('|')})/valve/(?:save/([A-Za-z0-9_-]{1,60})\\.(sav|bmp)|(config|opengl)\\.cfg)$`, 'i');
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
// a rejection is not always an Error (an IndexedDB request can give null)
const why = (error) => (error && error.message) || (error ? String(error) : 'no reason was given');

/** The object the shell's bar takes as `data`. */
export function createDataFiles({ store, settings, halt = () => {}, resume = () => {} }) {
	return {
		accept: '.zip,.sav,.bmp,.cfg,.json',
		edition: () => '',
		available: () => store.available(),

		/** The files of every entry, and, as `notes` on the array, a sentence for what could not be read (the export is a backup: one entry's trouble does not stop the others). */
		async files() {
			const out = [], notes = [];
			let have = [];
			try {
				have = await store.list();
			} catch (error) {
				notes.push(`The browser would not say which saved games it keeps (${why(error)}), so none are in this file.`);
			}
			for (const id of IDS) {
				if (have.includes(id)) {
					try {
						for (const { name, bytes } of await store.readFolder(id)) if (SAVE_FILE.test(name)) out.push({ name: `${id}/valve/save/${name}`, bytes });
					} catch (error) {
						notes.push(`${titleOf(id)}: its saved games could not be read (${why(error)}), so they are not in this file.`);
					}
				}
				const texts = settings.read(id);
				for (const path of CONFIGS) if (typeof texts[path] === 'string') out.push({ name: `${id}/${path}`, bytes: encode(texts[path]) });
			}
			out.notes = notes;
			return out;
		},

		// (the shell asks with the name, the last part of the path in the ZIP file, and the path: the folders say which entry a file is of)
		importable: (name, path = name) => PATH.test(path),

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
				const match = PATH.exec(name);
				if (!match) { bad.push([position, name]); continue; }
				const id = match[1].toLowerCase();
				if (match[4]) {                                                     // a config
					const path = `valve/${match[4].toLowerCase()}.cfg`, text = bytes.length <= MAX_CONFIG ? textOf(bytes) : null;
					if (text === null || !text.trim() || path in entry(id).configs) bad.push([position, name]); else entry(id).configs[path] = text;
				} else if (match[3].toLowerCase() === 'sav') {
					const base = match[2].toLowerCase();
					if (bytes.length > MAX_SAV || !startsWith(bytes, 'JSAV') || entry(id).sav.has(base)) bad.push([position, name]); else entry(id).sav.set(base, { name: `${base}.sav`, bytes });
				} else {
					bmps.push({ id, base: match[2].toLowerCase(), name, position, bytes });   // (after the saved games: a picture is used with its own)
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
				const said = [];
				if (saved) said.push(`${saved} saved ${saved === 1 ? 'game' : 'games'} (a saved game of the same name is replaced)`);
				if (configs) said.push('its keys and settings');
				lines.push(`• ${titleOf(id)}: ${said.join(' and ')}`);
				parts.push({ id, files, configs: own.configs });
			}
			return { lines, later: [], unusable: bad.sort((a, b) => a[0] - b[0]).map(([, name]) => name), parts: { entries: parts } };
		},

		/** Writes what read() sorted out. The running game is stopped from writing first; an entry's saved games are one all-or-nothing write, and its settings follow only
		 * when they were written. The first failure ends it: the game may write again (nothing it would overwrite was imported after that), and the Error that goes to the shell
		 * says why and which entries' saved games had been imported by then. */
		async apply(parts) {
			halt();
			const imported = [];
			try {
				for (const { id, files, configs } of parts.entries) {
					if (files.length) {
						await store.writeFolder(id, files);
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
