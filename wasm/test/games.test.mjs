import test from 'node:test';
import assert from 'node:assert/strict';
import { DATA_BASE, GAMES, sizeLabel, totalBytes } from '../web/games.js';

const game = (id) => GAMES.find((g) => g.id === id);

test('the menu has the old five entries with their maps', () => {
	assert.deepEqual(GAMES.map((g) => [g.id, g.map]), [['hc', 't0a0'], ['uplink', 'hldemo1'], ['dayone', 'c0a0'], ['hl1', 'c0a0'], ['hldm', 'crossfire']]);
	assert.equal(game('hc').title, 'Half-Life: Hazard Course (Tutorial)');
	assert.equal(DATA_BASE, '/emupedia-data-halflife1/');
});

test('each file says where it goes', () => {
	assert.deepEqual(game('hc').files.map((f) => [f.url, f.zip, f.into]), [['animated-title.zip', true, ''], ['hc.zip', true, ''], ['hc-gfx.wad', false, 'valve/gfx.wad']]);
	assert.deepEqual(game('hl1').files.map((f) => [f.url, f.zip, f.into]), [['animated-title.zip', true, ''], ['hl1.zip', true, ''], ['hl1maps.zip', true, 'valve/maps/']]);
});

// the pictures of the menu's animated title (valve/resource/logo*.tga, from the Half-Life 25th anniversary update) are in a zip of their own, and every entry has it, first, so
// that a game whose data brings its own pictures replaces them
test('every entry has the animated title\'s zip, and has it first', () => {
	for (const g of GAMES) {
		const [first] = g.files;
		assert.deepEqual([first.url, first.zip, first.into, first.bytes], ['animated-title.zip', true, '', GAMES[0].files[0].bytes], g.id);
	}
	assert.equal(GAMES.filter((g) => g.files.filter((f) => f.url === 'animated-title.zip').length !== 1).length, 0);
});

test('size labels are decimal megabytes', () => {
	assert.equal(sizeLabel(23391374), '23.4 MB');
	assert.equal(sizeLabel(totalBytes(game('hl1'))), '172.2 MB');
});

test('hldm is disabled, the other four are not', () => {
	assert.equal(game('hldm').disabled, 'Multiplayer is coming later');
	assert.deepEqual(GAMES.filter((g) => !g.disabled).map((g) => g.id), ['hc', 'uplink', 'dayone', 'hl1']);
});
