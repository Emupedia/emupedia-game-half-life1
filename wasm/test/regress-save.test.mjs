// The harness reads saved games into entities and their fields (wasm/regress/savefile.mjs). The saves here are made in the test, in the layout the engine writes: a JSAV file holding each map's .HL1, which is
// a header, the table of field names, the table of entities (ETABLE) and each entity's blocks of fields.
//
//   node --test wasm/test/regress-save.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeSave } from '../regress/savefile.mjs';

const int = (v) => { const b = Buffer.alloc(4); b.writeInt32LE(v | 0); return b; };
const float = (...v) => { const b = Buffer.alloc(4 * v.length); v.forEach((x, i) => b.writeFloatLE(x, 4 * i)); return b; };
const text = (s) => Buffer.from(`${s}\0`, 'latin1');
const PLAYER = 0x80000000 | 0;

// one map's .HL1: `entities` are {classname, flags, blocks: {ENTVARS: {name: bytes}, ...}} or null for an empty slot
function mapFile(entities) {
	const names = ['', 'ETABLE', 'id', 'location', 'size', 'flags', 'classname'];
	const token = (name) => { let at = names.indexOf(name); if (at < 0) at = names.push(name) - 1; return at; };
	const field = (name, value) => { const head = Buffer.alloc(4); head.writeInt16LE(value.length, 0); head.writeInt16LE(token(name), 2); return Buffer.concat([head, value]); };
	const block = (name, fields) => Buffer.concat([field(name, int(Object.keys(fields).length)), ...Object.entries(fields).map(([n, v]) => field(n, v))]);
	const data = [], table = [];
	let location = 0;
	entities.forEach((entity, id) => {
		const bytes = entity ? Buffer.concat(Object.entries(entity.blocks).map(([name, fields]) => block(name, fields))) : Buffer.alloc(0);
		const row = {};
		if (id) row.id = int(id);
		if (location) row.location = int(location);
		if (entity) Object.assign(row, { size: int(bytes.length), classname: text(entity.classname) });
		if (entity?.flags) row.flags = int(entity.flags);
		table.push(block('ETABLE', row));
		data.push(bytes);
		location += bytes.length;
	});
	const tokens = Buffer.concat(names.map(text)), tableBytes = Buffer.concat(table), dataBytes = Buffer.concat(data);
	return Buffer.concat([Buffer.from('VALV'), int(0x71), int(tableBytes.length + dataBytes.length), int(entities.length), int(names.length), int(tokens.length), tokens, tableBytes, dataBytes]);
}

function savedGame(maps) {
	const files = Object.entries(maps).map(([name, entities]) => {
		const head = Buffer.alloc(260);
		head.write(`${name}.HL1`, 'latin1');
		const bytes = mapFile(entities);
		return Buffer.concat([head, int(bytes.length), bytes]);
	});
	return Buffer.concat([Buffer.from('JSAV'), int(0x71), int(0), int(0), int(0), ...files]);
}

const world = { classname: 'worldspawn', blocks: { ENTVARS: { classname: text('worldspawn') } } };

test('each entity of each map is read with its number, class and fields', () => {
	const save = savedGame({
		c1a0: [world, { classname: 'player', flags: PLAYER, blocks: { ENTVARS: { health: float(100), origin: float(1.5, -2, 36), button: int(5), netname: text('me') }, PLAYER: { m_rgAmmo: Buffer.concat([int(0), int(50), int(8)]) } } }],
		C1A0A: [world]
	});
	const maps = decodeSave(save);
	assert.deepEqual([...maps.keys()], ['c1a0', 'c1a0a']);
	const [first, player] = maps.get('c1a0');
	assert.equal(first.classname, 'worldspawn');
	assert.equal(player.index, 1);
	assert.equal(player.classname, 'player');
	assert.equal(player.player, true);
	assert.equal(player.fields.health, 100);
	assert.deepEqual(player.fields.origin, [1.5, -2, 36]);
	assert.equal(player.fields.button, 5);
	assert.equal(player.fields.netname, 'me');
	assert.deepEqual(player.fields.m_rgAmmo, [0, 50, 8]);
});

test('a large whole number stays whole where its bytes make no sensible float: the weapons owned, the bone controllers', () => {
	const save = savedGame({ a: [{ classname: 'player', flags: PLAYER, blocks: { ENTVARS: { weapons: int(0x80000006), controller: int(0x7f7f7f7f), friction: float(1), health: float(-20000000) } } }] });
	const [player] = decodeSave(save).get('a');
	assert.equal(player.fields.weapons, 0x80000006 | 0);
	assert.equal(player.fields.controller, 0x7f7f7f7f);
	assert.equal(player.fields.friction, 1);
	assert.equal(player.fields.health, -20000000);
	const [turned] = decodeSave(savedGame({ a: [{ classname: 'func_door', blocks: { ENTVARS: { angles: float(-0, 180, 0), weapons: int(0x80000000) } } }] })).get('a');
	assert.deepEqual(turned.fields.angles, [0, 180, 0]);
	assert.equal(turned.fields.weapons, 0x80000000 | 0);
});

test('an empty slot of the entity table is no entity, and the numbers of the others stay', () => {
	const entities = decodeSave(savedGame({ a: [world, null, { classname: 'item_battery', blocks: { ENTVARS: { health: float(1) } } }] })).get('a');
	assert.deepEqual(entities.map((e) => [e.index, e.classname]), [[0, 'worldspawn'], [2, 'item_battery']]);
});

test('a file that is not a saved game, or one cut short, is an error and not an empty result', () => {
	assert.throws(() => decodeSave(Buffer.from('nothing like a save at all')), /not a saved game/);
	const save = savedGame({ a: [world] });
	assert.throws(() => decodeSave(save.subarray(0, save.length - 7)), /cut short/);
});
