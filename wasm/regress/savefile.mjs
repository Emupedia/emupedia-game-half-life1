// A saved game read into its entities and their fields, by name. The .sav is a JSAV file holding a .HL1 for each map visited: a header, the table of field names, the table of the entities (ETABLE) and
// then each entity's data, as blocks of fields that the game's own code writes. A field is its size, the number of its name and its bytes; a field that is all zeros is not written.

const PLAYER = 0x80000000; // (FENTTABLE_PLAYER, engine/eiface.h)

// the file does not say what type a field is, so it is told from its bytes: text ends in its only zero; a small number read as an integer is one; a large one is a float where that reading is a sensible
// number, and otherwise a whole number after all (a set of bits, such as the weapons owned)
function value(bytes, name) {
	const length = bytes.length;
	if (length >= 2 && bytes[length - 1] === 0 && bytes.subarray(0, length - 1).every((c) => c >= 0x20 && c < 0x7f)) return bytes.toString('latin1', 0, length - 1);
	if (length && length % 4 === 0 && length <= 256) {
		const number = (at) => {
			const whole = bytes.readInt32LE(at), real = bytes.readFloatLE(at);
			if (whole === -(2 ** 31) && name !== 'weapons') return 0; // (the float -0, which two builds may or may not arrive at; as the weapons it is the suit and nothing else)
			return Math.abs(whole) <= 1 << 24 || !(Math.abs(real) > 1e-20 && Math.abs(real) < 1e30) ? whole : real;
		};
		return length === 4 ? number(0) : Array.from({ length: length / 4 }, (_, i) => number(4 * i));
	}
	return bytes.toString('hex');
}

function decodeMap(file) {
	if (file.length < 24 || file.toString('latin1', 0, 4) !== 'VALV') throw new Error('this is not a saved game: a map in it has no header');
	const size = file.readInt32LE(8), count = file.readInt32LE(12), tokenCount = file.readInt32LE(16), tokenSize = file.readInt32LE(20);
	if (24 + tokenSize + size > file.length) throw new Error('the saved game is cut short');
	const names = file.toString('latin1', 24, 24 + tokenSize).split('\0').slice(0, tokenCount);
	const end = 24 + tokenSize + size;

	// the field at `at`: its name, its bytes and where the next begins
	const field = (at) => {
		if (at + 4 > end) throw new Error('the saved game is cut short');
		const length = file.readUInt16LE(at), name = names[file.readUInt16LE(at + 2)];
		if (name === undefined || at + 4 + length > end) throw new Error('the saved game is cut short');
		return { name, bytes: file.subarray(at + 4, at + 4 + length), next: at + 4 + length };
	};
	// a block: its name and the number of its fields, then the fields
	const block = (at) => {
		const head = field(at), fields = [];
		let next = head.next;
		for (let i = head.bytes.readInt32LE(0); i > 0; i--) {
			const one = field(next);
			fields.push(one);
			next = one.next;
		}
		return { name: head.name, fields, next };
	};

	let at = 24 + tokenSize;
	const rows = [];
	for (let i = 0; i < count; i++) {
		const row = block(at);
		rows.push(Object.fromEntries(row.fields.map((f) => [f.name, f.name === 'classname' ? value(f.bytes, f.name) : f.bytes.readInt32LE(0)])));
		at = row.next;
	}

	const data = at;
	return rows.flatMap((row, index) => {
		if (!row.size) return [];
		const fields = {};
		for (let next = data + (row.location ?? 0), stop = next + row.size; next < stop;) {
			const part = block(next);
			for (const f of part.fields) fields[f.name in fields ? `${part.name}.${f.name}` : f.name] = value(f.bytes, f.name);
			next = part.next;
		}
		return [{ index, classname: row.classname ?? fields.classname ?? '', player: ((row.flags ?? 0) & PLAYER) !== 0, fields }];
	});
}

/** The entities of each map that a saved game holds, by the map's name: {index, classname, player, fields}. */
export function decodeSave(save) {
	if (save.length < 20 || save.toString('latin1', 0, 4) !== 'JSAV') throw new Error('this is not a saved game');
	const maps = new Map();
	for (let at = 20 + save.readInt32LE(16) + save.readInt32LE(8); at + 264 <= save.length;) {
		const name = save.toString('latin1', at, save.indexOf(0, at)), start = at + 264, end = start + save.readInt32LE(at + 260);
		if (end > save.length) throw new Error('the saved game is cut short');
		if (/\.HL1$/i.test(name)) maps.set(name.slice(0, -4).toLowerCase(), decodeMap(save.subarray(start, end)));
		at = end;
	}
	return maps;
}
