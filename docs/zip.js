// A minimal ZIP reader: stored or deflated entries (the browser's own DecompressionStream inflates them), no encryption, no ZIP64.
//
// From Emupedia's Raptor port, emupedia-game-raptor, wasm/web/zip.js at commit 1916937. Changed here: only the reader and crc32 are kept,
// every file is returned with its full path inside the archive (the game data is a tree of folders), and the filter argument is gone.

const CRC_TABLE = (() => {
	const t = new Uint32Array(256);
	for (let n = 0; n < 256; n++) {
		let c = n;
		for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
		t[n] = c >>> 0;
	}
	return t;
})();

/** The CRC-32 of the bytes, as ZIP has it. */
export function crc32(bytes) {
	let c = 0xffffffff;
	for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
	return (c ^ 0xffffffff) >>> 0;
}

const inflateRaw = async (data) => {
	const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
	return new Uint8Array(await new Response(stream).arrayBuffer());
};

/** The files of a ZIP file, as {path, bytes}; folder entries are skipped.
 * @param {Uint8Array} bytes the ZIP file
 * @param {number} maxSize the largest unpacked size taken, as a guard against a file that inflates to something enormous
 * @throws {Error} when it is not a ZIP file, or is encrypted, ZIP64, damaged, or has a file larger than maxSize */
export async function readZip(bytes, maxSize = 512 * 1048576) {
	const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	let end = -1; // the end of central directory record: the last one, up to 64 KB from the end
	for (let i = bytes.length - 22; i >= 0 && i >= bytes.length - 22 - 65535; i--) {
		if (dv.getUint32(i, true) === 0x06054b50) { end = i; break; }
	}
	if (end < 0) throw new Error('this is not a ZIP file');

	const count = dv.getUint16(end + 10, true);
	let at = dv.getUint32(end + 16, true);
	if (count === 0xffff || at === 0xffffffff) throw new Error('ZIP64 files are not supported');

	const decoder = new TextDecoder(), out = [];
	for (let n = 0; n < count; n++) {
		if (at + 46 > bytes.length || dv.getUint32(at, true) !== 0x02014b50) throw new Error('the ZIP file is damaged');
		const flags = dv.getUint16(at + 8, true), method = dv.getUint16(at + 10, true), crc = dv.getUint32(at + 16, true);
		const packed = dv.getUint32(at + 20, true), size = dv.getUint32(at + 24, true);
		const nameLen = dv.getUint16(at + 28, true), extraLen = dv.getUint16(at + 30, true), commentLen = dv.getUint16(at + 32, true), local = dv.getUint32(at + 42, true);
		const path = decoder.decode(bytes.subarray(at + 46, at + 46 + nameLen)).replace(/\\/g, '/');
		at += 46 + nameLen + extraLen + commentLen;

		if (!path || path.endsWith('/')) continue;
		if (flags & 1) throw new Error(`${path} is encrypted`);
		if (size > maxSize) throw new Error(`${path} is too large (${Math.round(size / 1048576)} MB)`);
		if (local + 30 > bytes.length || dv.getUint32(local, true) !== 0x04034b50) throw new Error('the ZIP file is damaged');
		const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
		if (start + packed > bytes.length) throw new Error('the ZIP file is damaged');

		const data = bytes.subarray(start, start + packed);
		let file;
		if (method === 0) file = data.slice();
		else if (method === 8) file = await inflateRaw(data);
		else throw new Error(`${path} is packed in a way this page cannot unpack (method ${method})`);
		if (file.length !== size || crc32(file) !== crc) throw new Error(`${path} is damaged`);
		out.push({ path, bytes: file });
	}
	return out;
}
