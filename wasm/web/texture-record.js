// What the running renderer has made for the engine, its libraries and the models, so that another renderer can make each texture again at the same number when the player changes renderer (the
// engine patch of the textures tells the page of each). Kept here, in the browser's memory: the engine's own is fixed and has run out before.

/**
 * An entry: { num, name, flags, width, height, type, picFlags, pixels, palette } — pixels and palette are bytes, or null (made from the file of its name where width is 0; null pixels beside a width: an empty one of that size); what else the picture has (depth, mips, encode, fog) is kept with it.
 * made(entry) keeps copies (the engine's memory moves on under them), and replaces what had the number; freed(num) forgets it; at(index) answers the entries in the numbers' order.
 */
export function createTextureRecord() {
	const kept = new Map();
	let order = null; // the numbers, rising: made anew after a change, not at every look
	const copy = (bytes) => (bytes ? new Uint8Array(bytes) : null);
	return {
		made(entry) {
			kept.set(entry.num, { ...entry, pixels: copy(entry.pixels), palette: copy(entry.palette) });
			order = null;
		},
		freed(num) {
			if (kept.delete(num)) order = null;
		},
		has: (num) => kept.has(num),
		count: () => kept.size,
		at(index) {
			order ??= [...kept.keys()].sort((a, b) => a - b);
			return kept.get(order[index]);
		}
	};
}
