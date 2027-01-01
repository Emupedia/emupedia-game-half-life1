// What the harness reads besides saved games: the level changes a map defines (wasm/regress/bsp.mjs) and the engine's printed lists (wasm/regress/consolelists.mjs).
//
//   node --test wasm/test/regress-read.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import { entitiesOfBsp, transitionsOf } from '../regress/bsp.mjs';
import { commandsIn, cvarsIn, modelsIn, soundsIn, texturesIn } from '../regress/consolelists.mjs';
import { places } from '../regress/journeys.mjs';

// a map file as far as its entities go: the version, fifteen lumps of offset and length, and the entities' text
function bsp(text) {
	const head = Buffer.alloc(4 + 15 * 8), body = Buffer.from(`${text}\0`, 'latin1');
	head.writeInt32LE(30, 0);
	head.writeInt32LE(head.length, 4);
	head.writeInt32LE(body.length, 8);
	return Buffer.concat([head, body]);
}

const change = (map, landmark) => `{\n"classname" "trigger_changelevel"\n"map" "${map}"\n"landmark" "${landmark}"\n}\n`;

test('a map\'s entities are read from its file', () => {
	const entities = entitiesOfBsp(bsp(`{\n"classname" "worldspawn"\n"message" "a { b }"\n}\n${change('C1A0B', 'mark')}`));
	assert.deepEqual(entities.map((e) => e.classname), ['worldspawn', 'trigger_changelevel']);
	assert.equal(entities[1].landmark, 'mark');
	assert.equal(entities[0].message, 'a { b }');
	assert.throws(() => entitiesOfBsp(Buffer.from('not a map at all, much too short')), /not a map/);
});

// Blue Shift's map files have their first two parts the other way round: the planes are where the entities' text is in the others
test('the entities of a map file whose first two parts are the other way round are read', () => {
	const head = Buffer.alloc(4 + 15 * 8), planes = Buffer.alloc(40, 1), body = Buffer.from(`${change('b', 'm')}\0`, 'latin1');
	head.writeInt32LE(30, 0);
	head.writeInt32LE(head.length, 4);
	head.writeInt32LE(planes.length, 8);
	head.writeInt32LE(head.length + planes.length, 12);
	head.writeInt32LE(body.length, 16);
	assert.deepEqual(entitiesOfBsp(Buffer.concat([head, planes, body])).map((e) => e.classname), ['trigger_changelevel']);
});

test('the level changes of a set of maps, each once, in the small letters of the maps, with those that lead nowhere told apart', () => {
	const maps = new Map([
		['a', entitiesOfBsp(bsp(change('B', 'm1') + change('b', 'm1') + change('nowhere', 'x')))],
		['b', entitiesOfBsp(bsp(change('a', 'm1')))]
	]);
	assert.deepEqual(transitionsOf(maps), [{ from: 'a', to: 'b', landmark: 'm1' }, { from: 'a', to: 'nowhere', landmark: 'x', absent: true }, { from: 'b', to: 'a', landmark: 'm1' }]);
});

test('the console variables with their values, and the commands', () => {
	const cvars = cvarsIn([' MP3Volume                        "1.0" background music volume', ' _sv_override_scientist_mdl       "" override the model', '[12:00:00] sv_cheats "0"', '', '831 cvars', 'regress-mark-2-end']);
	assert.deepEqual([...cvars], [['MP3Volume', '1.0'], ['_sv_override_scientist_mdl', ''], ['sv_cheats', '0']]);
	assert.deepEqual(commandsIn([' +attack                          client command', ' writeip                          write listip.cfg', '326 commands', 'execing regress.cfg']), ['+attack', 'writeip']);
});

test('the models, textures and sounds that are loaded', () => {
	assert.deepEqual(modelsIn(['-----------------------------------', '  0:\tmaps/c1a0.bsp', '  1:\t*1', '  2:\tmodels/scientist.mdl', '168 total models, 169 total allocated slots']), ['maps/c1a0.bsp', 'models/scientist.mdl']);
	// (an engine of before June 2026 gives the models no numbers)
	assert.deepEqual(modelsIn(['', '-----------------------------------', 'maps/t0a0.bsp', '*1', 'models/a.mdl', 'sprites/b.spr', '-----------------------------------', '247 total models']), ['maps/t0a0.bsp', 'models/a.mdl', 'sprites/b.spr']);
	assert.deepEqual(texturesIn(['   0:   16   16  1,023 bytes RGB    2D   diffuse default   repeat    1    *default', ' -id-   -w-  -h-     -size- -fmt- -type- -data-  -encode- -wrap- -depth- -name--------', '40.20 Mb total memory used']), ['*default']);
	assert.deepEqual(soundsIn([' (16b) 12.30 Kb : sound/weapons/a.wav', 'L ( 8b) 1.02 Mb : sound/ambience/b.wav', '2 total sounds', '1.1 Mb total memory']), ['sound/ambience/b.wav', 'sound/weapons/a.wav']);
});

test('where the player was, each time it was asked', () => {
	assert.deepEqual(places(['org ( 1 2.5 -3 )', 'ang ( 0 90 0 )', 'wait', '[12:00:00] org ( 4 5 6 )', '[12:00:00] ang ( 1 2 3 )']), [{ org: [1, 2.5, -3], view: [0, 90, 0] }, { org: [4, 5, 6], view: [1, 2, 3] }]);
	assert.deepEqual(places(['org of something else']), []);
});

test('a list that did not come is an error, not an empty list that matches another empty one', () => {
	for (const read of [cvarsIn, commandsIn, modelsIn, texturesIn, soundsIn]) assert.throws(() => read(['Unknown command: soundlist', 'regress-mark-6-end']), /the list did not come/);
});
