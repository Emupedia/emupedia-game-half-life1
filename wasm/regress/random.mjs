// The random numbers of a regression run. The engine has one generator for everything, so a build that draws one number more than another (a particle, a sound) gives every creature after it another
// choice, and the two differ by chance alone. The game is handed pointers to the engine's two functions; the run puts its own behind those pointers, in any build as it is, whose numbers depend on the
// seed, on the range asked, and on how often that range has been asked since the map began: not on what else was drawn. The engine's own first numbers are read before, and compared between the builds.
//
// pinnedRandom and installRandom are put into the page as their own text (browser.mjs), so neither uses anything outside itself.

/** The script line by which a map is said to be about to begin: the numbers start over at it, whatever was drawn before. */
export const NEW_MAP = 'echo regress-newmap';

/** {long(low, high), float(low, high), restart()}, as COM_RandomLong and COM_RandomFloat answer: both ends for a whole number, short of the high one for a float. */
export function pinnedRandom(seed) {
	let counts = new Map();
	const next = (range) => {
		const nth = counts.get(range) ?? 0, text = `${seed}|${range}|${nth}`;
		counts.set(range, nth + 1);
		let h = 2166136261;
		for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
		h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
		h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
		return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
	};
	return {
		long: (low, high) => (high < low ? low : low + Math.floor(next(`l${low},${high}`) * (high - low + 1))),
		float: (low, high) => low + next(`f${low},${high}`) * (high - low),
		restart: () => { counts = new Map(); }
	};
}

/** Puts `random` into `table` at `slots` ({long, float}): {own: the engine's first numbers, read before, restart()}. */
export function installRandom(table, slots, random) {
	// a function of the engine's shape that calls one of the page's: a module that does nothing but hand on what it was given
	const handed = (kind, call) => new WebAssembly.Instance(new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 7, 1, 0x60, 2, kind, kind, 1, kind,
		2, 7, 1, 1, 101, 1, 102, 0, 0, 7, 5, 1, 1, 102, 0, 0])), { e: { f: call } }).exports.f;
	const long = table.get(slots.long), float = table.get(slots.float), own = [];
	for (let i = 0; i < 8; i++) own.push(long(0, 0x7ffffffe));
	for (let i = 0; i < 8; i++) own.push(float(-1, 1));
	table.set(slots.long, handed(0x7f, (low, high) => random.long(low, high)));
	table.set(slots.float, handed(0x7d, (low, high) => random.float(low, high)));
	return { own, restart: () => random.restart() };
}

const WHOLE = '127,127>127', PART = '125,125>125'; // (the shapes of the two: two i32 to one, two f32 to one)

/** Where the engine's function table holds its two random number functions, from the bytes of its module: {long, float}. The engine's own tables of functions, which it hands to the game, hold the two
 * side by side: the pair of slots of those shapes that the data holds so most often. */
export function randomSlots(bytes) {
	let at = 8;
	const unsigned = () => {
		let value = 0, shift = 0, byte;
		do { byte = bytes[at++]; value += (byte & 127) * 2 ** shift; shift += 7; } while (byte & 128);
		return value;
	};
	const signed = () => {
		let value = 0, shift = 0, byte;
		do { byte = bytes[at++]; value += (byte & 127) * 2 ** shift; shift += 7; } while (byte & 128);
		return byte & 64 ? value - 2 ** shift : value;
	};
	const sections = new Map();
	while (at < bytes.length) {
		const id = bytes[at++], size = unsigned();
		sections.set(id, at);
		at += size;
	}
	const each = (id, read) => {
		if (!sections.has(id)) return [];
		at = sections.get(id);
		return Array.from({ length: unsigned() }, read);
	};
	const skip = () => { const length = unsigned(); at += length; };
	const limits = () => { const flags = unsigned(); unsigned(); if (flags & 1) unsigned(); };
	const values = () => Array.from({ length: unsigned() }, () => bytes[at++]);
	const offset = () => {
		const code = bytes[at++];
		if (code !== 0x41) throw new Error('the engine\'s module places its functions or data where this cannot read: the random numbers cannot be pinned');
		const value = signed();
		at++; // (end)
		return value;
	};
	const shapes = each(1, () => { at++; const given = values(); return `${given}>${values()}`; });
	const functions = []; // the shape of each function, the imported ones first
	each(2, () => {
		skip();
		skip();
		const kind = bytes[at++];
		if (kind === 0) functions.push(shapes[unsigned()]);
		else if (kind === 1) { at++; limits(); } else if (kind === 2) limits(); else if (kind === 3) at += 2; else { at++; unsigned(); }
	});
	each(3, () => functions.push(shapes[unsigned()]));
	const whole = new Set(), part = new Set();
	each(9, () => {
		const flags = unsigned();
		if (flags !== 0) throw new Error(`the engine's function table has a part of a kind this cannot read (${flags}): the random numbers cannot be pinned`);
		let slot = offset();
		for (let left = unsigned(); left > 0; left--, slot++) {
			const shape = functions[unsigned()];
			if (shape === WHOLE) whole.add(slot);
			else if (shape === PART) part.add(slot);
		}
	});
	const pairs = new Map();
	each(11, () => {
		const flags = unsigned();
		if (flags === 2) unsigned();
		if (flags !== 1) offset();
		const length = unsigned(), end = at + length;
		const word = (i) => (bytes[i] | (bytes[i + 1] << 8) | (bytes[i + 2] << 16) | (bytes[i + 3] << 24)) >>> 0;
		for (let i = at; i + 8 <= end; i++) {
			const first = word(i), second = word(i + 4);
			const pair = whole.has(first) && part.has(second) ? `${first},${second}` : part.has(first) && whole.has(second) ? `${second},${first}` : null;
			if (pair) pairs.set(pair, (pairs.get(pair) ?? 0) + 1);
		}
		at = end;
	});
	const [most, next] = [...pairs].sort((a, b) => b[1] - a[1]);
	if (!most || most[1] < 2 || next?.[1] === most[1]) throw new Error(`the engine's two random number functions were not found in its function table (${[...pairs].slice(0, 4).join(' ; ') || 'no pair of their shapes'})`);
	const [long, float] = most[0].split(',').map(Number);
	return { long, float };
}
