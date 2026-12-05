import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA_BASE, GAMES, sizeLabel, totalBytes } from '../web/games.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const dataRepo = process.env.HL_DATA || path.resolve(here, '../../../emupedia-data-halflife1.git');
const game = (id) => GAMES.find((g) => g.id === id);

test('the menu has the old five entries with their maps', () => {
	assert.deepEqual(GAMES.map((g) => [g.id, g.map]), [['hc', 't0a0'], ['uplink', 'hldemo1'], ['dayone', 'c0a0'], ['hl1', 'c0a0'], ['hldm', 'crossfire']]);
	assert.equal(game('hc').title, 'Half-Life: Hazard Course (Tutorial)');
	assert.equal(DATA_BASE, '/emupedia-data-halflife1/');
});

test("every data file's bytes equal the file in the data repository", () => {
	for (const g of GAMES) {
		for (const file of g.files) {
			assert.equal(fs.statSync(path.join(dataRepo, file.url)).size, file.bytes, `${g.id}: ${file.url}`);
		}
	}
});

test('each file says where it goes', () => {
	assert.deepEqual(game('hc').files.map((f) => [f.url, f.zip, f.into]), [['hc.zip', true, ''], ['hc-gfx.wad', false, 'valve/gfx.wad']]);
	assert.deepEqual(game('hl1').files.map((f) => [f.url, f.zip, f.into]), [['hl1.zip', true, ''], ['hl1maps.zip', true, 'valve/maps/']]);
});

test('size labels are decimal megabytes', () => {
	assert.equal(sizeLabel(23391374), '23.4 MB');
	assert.equal(sizeLabel(totalBytes(game('hl1'))), '172.0 MB');
});

test('hldm is disabled, the other four are not', () => {
	assert.equal(game('hldm').disabled, 'Multiplayer is coming later');
	assert.deepEqual(GAMES.filter((g) => !g.disabled).map((g) => g.id), ['hc', 'uplink', 'dayone', 'hl1']);
});
