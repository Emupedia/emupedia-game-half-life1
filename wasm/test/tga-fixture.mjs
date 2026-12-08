// an uncompressed true-colour TGA (type 2): `pixels` are [r, g, b, a?] in the order they are meant to be seen, rows from the top; the file stores them as it says
export function buildTga({ width, height, bpp = 24, topFirst = false, pixels, idLength = 0, type = 2 }) {
	const header = new Uint8Array(18 + idLength);
	header[0] = idLength;
	header[2] = type;
	header[12] = width & 255; header[13] = width >> 8;
	header[14] = height & 255; header[15] = height >> 8;
	header[16] = bpp;
	header[17] = (topFirst ? 0x20 : 0) | (bpp === 32 ? 8 : 0);
	const bytesPer = bpp / 8, body = new Uint8Array(width * height * bytesPer);
	for (let row = 0; row < height; row++) {
		const stored = topFirst ? row : height - 1 - row;   // the row of the file that the seen row `row` is in
		for (let x = 0; x < width; x++) {
			const [r, g, b, a = 255] = pixels[row * width + x], at = (stored * width + x) * bytesPer;
			body[at] = b; body[at + 1] = g; body[at + 2] = r;
			if (bpp === 32) body[at + 3] = a;
		}
	}
	return Uint8Array.from([...header, ...body]);
}
