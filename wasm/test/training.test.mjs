import test from 'node:test';
import assert from 'node:assert/strict';
import { dropMissingTraining } from '../web/training.js';

const PATH = 'valve/gameinfo.txt';
// as the games' gameinfo.txt writes it: tabs between the parts, CRLF at the end
const INFO = 'title\t\t"Half-Life: Day One"\r\nstartmap\t\t"c0a0"\r\ntrainmap\t\t"t0a0"\r\nversion\t\t1.6\r\n';

const data = (info, ...others) => new Map([[PATH, new TextEncoder().encode(info)], ...others.map((path) => [path, new Uint8Array(1)])]);
const info = (files) => new TextDecoder().decode(files.get(PATH));

// the in-game menu offers "Hazard course" whenever a training map is named; without the map, choosing it ends the game and loads nothing
test('a game without its training map no longer names one', () => {
	const files = data(INFO, 'valve/maps/c0a0.bsp');
	dropMissingTraining(files);
	assert.equal(info(files), 'title\t\t"Half-Life: Day One"\r\nstartmap\t\t"c0a0"\r\nversion\t\t1.6\r\n');
});

test('a game that has the map keeps it, whatever the case of the file name', () => {
	for (const path of ['valve/maps/t0a0.bsp', 'valve/maps/T0A0.BSP']) {
		const files = data(INFO, path), before = files.get(PATH);
		dropMissingTraining(files);
		assert.equal(files.get(PATH), before, path);
	}
});

test('nothing changes without a gameinfo.txt or a training map in it', () => {
	const none = new Map();
	dropMissingTraining(none);
	assert.equal(none.size, 0);

	const files = data('startmap "hldemo1"\r\n'), before = files.get(PATH);
	dropMissingTraining(files);
	assert.equal(files.get(PATH), before);
});
