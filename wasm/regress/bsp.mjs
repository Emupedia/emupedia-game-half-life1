// The level changes that maps define. A map file (version 30) begins with its version and where each of its fifteen parts lies; the first part is the text of its entities.

/** A map's entities as objects of their keys. */
export function entitiesOfBsp(bytes) {
	const file = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	if (file.length < 124 || file.readInt32LE(0) !== 30) throw new Error('this is not a map file');
	const at = file.readInt32LE(4), length = file.readInt32LE(8);
	const text = file.toString('latin1', at, at + length);
	const entities = [];
	for (const [, body] of text.matchAll(/\{((?:\s*"[^"]*"\s*"[^"]*")*)\s*\}/g)) {
		entities.push(Object.fromEntries([...body.matchAll(/"([^"]*)"\s*"([^"]*)"/g)].map(([, key, value]) => [key, value])));
	}
	return entities;
}

/** The level changes of `maps` (name -> entities), each once: {from, to, landmark}, with `absent` where the map it leads to is not among them. */
export function transitionsOf(maps) {
	const found = new Map();
	for (const [from, entities] of maps) {
		for (const entity of entities) {
			if (entity.classname !== 'trigger_changelevel' || !entity.map) continue;
			const to = entity.map.toLowerCase(), landmark = entity.landmark ?? '';
			const edge = { from, to, landmark, ...(maps.has(to) ? {} : { absent: true }) };
			found.set(`${from} ${to} ${landmark}`, edge);
		}
	}
	return [...found.values()];
}
