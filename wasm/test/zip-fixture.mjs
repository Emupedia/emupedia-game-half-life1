// Builds a small ZIP file for the tests: entries are stored or deflated, names are full paths.
import zlib from 'node:zlib';

export function buildZip(entries) {
	const locals = [], central = [];
	let offset = 0;

	for (const { name, text = '', deflate = false } of entries) {
		const nameBytes = Buffer.from(name), raw = Buffer.from(text);
		const data = deflate ? zlib.deflateRawSync(raw) : raw;
		const local = Buffer.alloc(30), entry = Buffer.alloc(46);

		local.writeUInt32LE(0x04034b50, 0);
		local.writeUInt16LE(20, 4);
		local.writeUInt16LE(deflate ? 8 : 0, 8);
		local.writeUInt32LE(zlib.crc32(raw), 14);
		local.writeUInt32LE(data.length, 18);
		local.writeUInt32LE(raw.length, 22);
		local.writeUInt16LE(nameBytes.length, 26);

		entry.writeUInt32LE(0x02014b50, 0);
		entry.writeUInt16LE(20, 6);
		entry.writeUInt16LE(deflate ? 8 : 0, 10);
		entry.writeUInt32LE(zlib.crc32(raw), 16);
		entry.writeUInt32LE(data.length, 20);
		entry.writeUInt32LE(raw.length, 24);
		entry.writeUInt16LE(nameBytes.length, 28);
		entry.writeUInt32LE(offset, 42);

		locals.push(local, nameBytes, data);
		central.push(entry, nameBytes);
		offset += local.length + nameBytes.length + data.length;
	}

	const directory = Buffer.concat(central), end = Buffer.alloc(22);
	end.writeUInt32LE(0x06054b50, 0);
	end.writeUInt16LE(entries.length, 8);
	end.writeUInt16LE(entries.length, 10);
	end.writeUInt32LE(directory.length, 12);
	end.writeUInt32LE(offset, 16);

	return new Uint8Array(Buffer.concat([...locals, directory, end]));
}
