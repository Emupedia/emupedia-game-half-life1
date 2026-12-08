// A key of the game's gameinfo that the page turns on for the menu library (animated_title, hd_background: wasm/web/animated-title.js and hd-background.js). The engine reads the
// gameinfo once, when it starts, so the key is written into the file that the page puts in the engine's file system, before the engine does.

export const GAMEINFO = 'valve/gameinfo.txt';

/**
 * files maps path -> bytes and is changed in place: the gameinfo gets a line `<key><tab>1`, its own line, at the end. A game that says the key itself, with either value, keeps its
 * word (a comment, or a longer word that starts with the key, is not the key); a missing gameinfo is not made. The bytes of the file stay as they are: it is only read, as
 * Latin-1, to look for the key.
 */
export function addGameInfoKey(files, key) {
	const info = files.get(GAMEINFO);
	if (!info) return;
	const text = new TextDecoder('latin1').decode(info);
	if (new RegExp(`^[ \\t]*${key}(?![A-Za-z0-9_])`, 'im').test(text)) return;

	const eol = text.includes('\r\n') ? '\r\n' : '\n';
	const line = new TextEncoder().encode(`${text === '' || text.endsWith('\n') ? '' : eol}${key}\t1${eol}`);
	const joined = new Uint8Array(info.length + line.length);
	joined.set(info);
	joined.set(line, info.length);
	files.set(GAMEINFO, joined);
}
