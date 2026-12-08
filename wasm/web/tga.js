// A reader for the TGA pictures of the game data that the page draws itself (the tiles of the HD background, backdrop.js): uncompressed true colour, 24 or 32 bits to a pixel, which is what
// Valve's files are. Anything else is refused with a reason, as the page would rather keep the old picture than draw a wrong one.

/**
 * @param {Uint8Array} bytes a TGA file
 * @returns {{ width: number, height: number, rgba: Uint8ClampedArray }} the picture as ImageData has it: rows from the top, a pixel is red, green, blue, alpha (255 for 24 bits)
 * @throws {Error} when the file is of another kind or is cut short
 */
export function decodeTga(bytes) {
	if (bytes.length < 18) throw new Error('the TGA file is cut short');
	const idLength = bytes[0], type = bytes[2], bits = bytes[16], topFirst = (bytes[17] & 0x20) !== 0;
	const width = bytes[12] | (bytes[13] << 8), height = bytes[14] | (bytes[15] << 8);
	if (type !== 2) throw new Error(`the TGA file is of type ${type}: only uncompressed true colour (type 2) is read`);
	if (bits !== 24 && bits !== 32) throw new Error(`the TGA file has ${bits} bits to a pixel: only 24 and 32 are read`);

	const per = bits / 8, start = 18 + idLength;
	if (bytes.length < start + width * height * per) throw new Error('the TGA file is cut short');

	const rgba = new Uint8ClampedArray(width * height * 4);
	for (let row = 0; row < height; row++) {
		// a file that does not say that it starts at the top starts at the bottom
		let from = start + (topFirst ? row : height - 1 - row) * width * per, to = row * width * 4;
		for (let x = 0; x < width; x++, from += per, to += 4) {
			rgba[to] = bytes[from + 2];
			rgba[to + 1] = bytes[from + 1];
			rgba[to + 2] = bytes[from];
			rgba[to + 3] = per === 4 ? bytes[from + 3] : 255;
		}
	}
	return { width, height, rgba };
}
