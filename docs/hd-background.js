// The background of the game's menu. With `hd_background 1` in the game's gameinfo the menu library (3rdparty/mainui at 0659b939, CMenuBackgroundBitmap::LoadSteamBackground) reads
// resource/HD_BackgroundLayout.txt, the wide picture of the Half-Life 25th anniversary update cut in tiles, and draws it instead of the older picture of the game (gfx/shell/splash.bmp).
// The layout and its tiles are Valve's own (hd-background.zip of the game data, from the anniversary update's valve/resource); the key is the page's to add, as no game's gameinfo has it.
// The game bar can go back to the older picture while the menu is open: the menu's cvar ui_prefer_won_background (menu-art.js).

import { addGameInfoKey } from './gameinfo-key.js';

export const HD_LAYOUT = 'valve/resource/HD_BackgroundLayout.txt';

// the words of a file as the engine's COM_ParseFile gives them: separated by spaces, quoted when they have some, a // starts a comment to the end of the line
function words(text) {
	const out = [];
	let i = 0;
	while (i < text.length) {
		const c = text[i];
		if (c <= ' ') i++;
		else if (c === '/' && text[i + 1] === '/') while (i < text.length && text[i] !== '\n') i++;
		else if (c === '"') {
			const end = text.indexOf('"', i + 1), stop = end < 0 ? text.length : end;
			out.push(text.slice(i + 1, stop));
			i = stop + 1;
		} else {
			let j = i;
			while (j < text.length && text[j] > ' ') j++;
			out.push(text.slice(i, j));
			i = j;
		}
	}
	return out;
}

/**
 * The files (paths under the game folder, `valve/...`) that a layout names, in its order, or null when the menu would not take the layout: it reads `resolution <width> <height>`, then
 * for each tile its file, an attribute and the two numbers of its place (a tile cut short fails the whole layout, and a layout without tiles draws nothing).
 */
export function layoutTiles(bytes) {
	return parseLayout(bytes)?.tiles.map((tile) => tile.path) ?? null;
}

// the menu reads its numbers with atoi: a number stops at the first character that is not part of it, and a word that is not a number is 0
const atoi = (word) => parseInt(word, 10) || 0;

/**
 * A layout as the menu reads it: { width, height, tiles: [{ path, x, y }] }, with each tile's file under the game folder (`valve/...`) and the place its top left corner goes to in a
 * picture of the resolution's size; or null when the menu would not take it (see layoutTiles).
 */
export function parseLayout(bytes) {
	const list = words(new TextDecoder('latin1').decode(bytes));
	if (list[0] !== 'resolution' || list.length < 3 + 4 || (list.length - 3) % 4 !== 0) return null;
	const tiles = [];
	for (let i = 3; i < list.length; i += 4) tiles.push({ path: `valve/${list[i]}`, x: atoi(list[i + 2]), y: atoi(list[i + 3]) });
	return { width: atoi(list[1]), height: atoi(list[2]), tiles };
}

/** files maps path -> bytes and is changed in place. A game that has the layout and every tile it names, and a gameinfo without the key, gets the key; one that says it itself keeps its word. */
export function addHdBackground(files) {
	const layout = files.get(HD_LAYOUT);
	const tiles = layout && layoutTiles(layout);
	// a tile that is missing would leave the menu with part of a picture
	if (tiles && tiles.every((path) => files.has(path))) addGameInfoKey(files, 'hd_background');
}
