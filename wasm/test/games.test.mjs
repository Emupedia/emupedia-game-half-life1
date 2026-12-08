import test from 'node:test';
import assert from 'node:assert/strict';
import { DATA_BASE, GAMES, HD_BACKGROUND, sizeLabel, totalBytes } from '../web/games.js';

const game = (id) => GAMES.find((g) => g.id === id);

test('the menu has the old five entries with their maps', () => {
	assert.deepEqual(GAMES.map((g) => [g.id, g.map]), [['hc', 't0a0'], ['uplink', 'hldemo1'], ['dayone', 'c0a0'], ['hl1', 'c0a0'], ['hldm', 'crossfire']]);
	assert.equal(game('hc').title, 'Half-Life: Hazard Course (Tutorial)');
	assert.equal(DATA_BASE, '/emupedia-data-halflife1/');
});

test('each file says where it goes', () => {
	assert.deepEqual(game('hc').files.map((f) => [f.url, f.zip, f.into]), [['animated-title.zip', true, ''], ['hd-background.zip', true, ''], ['hc.zip', true, ''], ['hc-gfx.wad', false, 'valve/gfx.wad']]);
	assert.deepEqual(game('hl1').files.map((f) => [f.url, f.zip, f.into]), [['animated-title.zip', true, ''], ['hd-background.zip', true, ''], ['hl1.zip', true, ''], ['hl1maps.zip', true, 'valve/maps/']]);
});

// the pictures of the menu's animated title (valve/resource/logo*.tga) and of its HD background (valve/resource/HD_BackgroundLayout.txt and background/21_9_*.tga), from the Half-Life
// 25th anniversary update, are in a zip each, and every entry has both, first, so that a game whose data brings its own pictures replaces them
test('every entry has the zips of the menu\'s title and HD background, and has them first', () => {
	for (const g of GAMES) {
		assert.deepEqual(g.files.slice(0, 2).map((f) => [f.url, f.zip, f.into]), [['animated-title.zip', true, ''], ['hd-background.zip', true, '']], g.id);
		assert.deepEqual(g.files.slice(0, 2).map((f) => f.bytes), [246279, 3835465], g.id);
		assert.equal(g.files.filter((f) => f.url === 'animated-title.zip' || f.url === 'hd-background.zip').length, 2, g.id);
	}
});

// the page's menu paints the same HD background from the same zip (backdrop.js), so that the browser has it for the game
test('the HD background of the page\'s menu is the zip that every entry lists', () => {
	for (const g of GAMES) assert.equal(g.files[1], HD_BACKGROUND, g.id);
	assert.deepEqual([HD_BACKGROUND.url, HD_BACKGROUND.bytes], ['hd-background.zip', 3835465]);
});

test('size labels are decimal megabytes', () => {
	assert.equal(sizeLabel(23391374), '23.4 MB');
	assert.equal(sizeLabel(totalBytes(game('hl1'))), '176.0 MB');
});

test('hldm is disabled, the other four are not', () => {
	assert.equal(game('hldm').disabled, 'Multiplayer is coming later');
	assert.deepEqual(GAMES.filter((g) => !g.disabled).map((g) => g.id), ['hc', 'uplink', 'dayone', 'hl1']);
});
