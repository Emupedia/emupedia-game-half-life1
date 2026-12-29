// The background of the page's menu: the HD background of the game's own menu (hd-background.js), the wide picture of the Half-Life 25th anniversary update, painted tile by tile onto a canvas
// that the style sheet shows behind the menu. It is the same hd-background.zip that a game starts with, so the browser keeps it from here for the game. Until it is there the older picture
// (images/bg.png), which is the middle of this one, is behind the menu just where this one will have it; where this one is not to be, the older one covers the window (paintBackground).

import { HD_LAYOUT, parseLayout } from './hd-background.js';
import { menuDefaults } from './renderer.js';
import { decodeTga } from './tga.js';

/**
 * prefs: the shell's { get(name, fallback) }; load(): the bytes of hd-background.zip; unzip(bytes): its files as [{ path, bytes }]; canvas: the element to paint on.
 * Answers true when the canvas is painted and shown (it gets the class `ready`), false when it is not (HD background is Off, or the zip has no whole layout), and throws when the
 * zip cannot be had or a tile cannot be read: the older picture stays then.
 */
export async function showBackdrop({ canvas, prefs, load, unzip, ImageDataCtor = globalThis.ImageData }) {
	if (prefs.get('hdbackground', menuDefaults(prefs).hdbackground) === 'off') return false;

	const files = new Map((await unzip(await load())).map(({ path, bytes }) => [path, bytes]));
	const layout = files.has(HD_LAYOUT) ? parseLayout(files.get(HD_LAYOUT)) : null;
	// the menu of the game draws what it has loaded before a tile that is missing, which is part of a picture: here it is all of it or nothing
	if (!layout || !layout.tiles.every((tile) => files.has(tile.path))) return false;

	canvas.width = layout.width;
	canvas.height = layout.height;
	const context = canvas.getContext('2d');
	for (const tile of layout.tiles) {
		const picture = decodeTga(files.get(tile.path));
		context.putImageData(new ImageDataCtor(picture.rgba, picture.width, picture.height), tile.x, tile.y);
	}
	canvas.classList.add('ready');
	return true;
}

/** showBackdrop, and where it does not paint (Off, not whole, not to be had) root gets the class `old-picture`, with which the older picture covers the window. Answers whether it painted. */
export async function paintBackground(root, options) {
	const shown = await showBackdrop(options).catch(() => false);
	if (!shown) root.classList.add('old-picture');
	return shown;
}

/** Hides the canvas and gives its memory back (a picture of 3840 x 1600 is 24 MB): the game has the screen now. */
export function releaseBackdrop(canvas) {
	if (!canvas) return;
	canvas.classList.remove('ready');
	canvas.width = 0;
	canvas.height = 0;
}
