import test from 'node:test';
import assert from 'node:assert/strict';
import { DATA_BASE, ENGINE_EXTRAS, folderOf, GAMES, HD_BACKGROUND, MENU_SOUND, sizeLabel, totalBytes } from '../web/games.js';

const game = (id) => GAMES.find((g) => g.id === id);

test('the menu has the old five entries with their maps, and Opposing Force and Blue Shift after Retail', () => {
	assert.deepEqual(GAMES.map((g) => [g.id, g.map]), [['hc', 't0a0'], ['uplink', 'hldemo1'], ['dayone', 'c0a0'], ['hl1', 'c0a0'], ['opfor', 'of0a0'], ['bshift', 'ba_tram1'], ['hldm', 'crossfire']]);
	assert.equal(game('hc').title, 'Half-Life: Hazard Course (Tutorial)');
	assert.equal(DATA_BASE, '/emupedia-data-halflife1/');
});

test('each file says where it goes', () => {
	assert.deepEqual(game('hc').files.map((f) => [f.url, f.zip, f.into]), [['animated-title.zip', true, ''], ['hd-background.zip', true, ''], ['hc.zip', true, '']]);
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

test('every archive the page loads says its length and its SHA-256, which the loader checks', () => {
	const files = [ENGINE_EXTRAS, ...GAMES.flatMap((g) => g.files)];
	for (const f of files) {
		assert.ok(f.bytes > 0, f.url);
		assert.match(f.sha256 ?? '', /^[0-9a-f]{64}$/, f.url);
	}
	// one file, one hash: an archive that two entries share is said the same way in both
	for (const f of files) assert.equal(f.sha256, files.find((other) => other.url === f.url).sha256, f.url);
});

test('size labels are decimal megabytes', () => {
	assert.equal(sizeLabel(23391374), '23.4 MB');
	assert.equal(sizeLabel(totalBytes(game('hl1'))), '176.0 MB');
});

test('hldm is disabled, the other six are not', () => {
	assert.equal(game('hldm').disabled, 'Multiplayer is coming later');
	assert.deepEqual(GAMES.filter((g) => !g.disabled).map((g) => g.id), ['hc', 'uplink', 'dayone', 'hl1', 'opfor', 'bshift']);
});

// the page's menu is made as the game's own: a short name, the first letter of which that no name before it has is its hotkey, and a few words beside it (landing-menu.js)
test('every entry has the short name that the menu shows and a few words about it, and the title says both', () => {
	assert.deepEqual(GAMES.map((g) => [g.id, g.name, g.about]), [
		['hc', 'Hazard Course', 'The tutorial'], ['uplink', 'Uplink', 'The demo'], ['dayone', 'Day One', 'The extended demo'], ['hl1', 'Retail', 'The full game'], ['opfor', 'Opposing Force', 'The demo'], ['bshift', 'Blue Shift', 'The full game'], ['hldm', 'Deathmatch', 'Multiplayer']
	]);
	for (const g of GAMES) assert.ok(g.title.startsWith('Half-Life: ') && g.title.includes(g.name), g.id);
});

// the sound of a button of the game's menu, valve/sound/common/launch_select2.wav of Retail, is a loose file of the data's folder, named by what it is
test('the sound that the menu makes when a button is pressed is a file of the data\'s folder', () => {
	assert.equal(MENU_SOUND.url, '/emupedia-data-halflife1/launch_select2.wav');
	assert.ok(MENU_SOUND.url.startsWith(DATA_BASE));
	assert.equal(MENU_SOUND.bytes, 18086);
});

test('Opposing Force is a mod: a game folder of its own over the base game, whose data it loads too', () => {
	assert.equal(folderOf(game('opfor')), 'gearbox');
	for (const id of ['hc', 'uplink', 'dayone', 'hl1']) assert.equal(folderOf(game(id)), 'valve', id);
	assert.deepEqual(game('opfor').files.map((f) => [f.url, f.zip, f.into]), [['animated-title.zip', true, ''], ['hd-background.zip', true, ''], ['hl1.zip', true, ''], ['opfor.zip', true, '']]);
	assert.equal(game('opfor').files[2].sha256, game('hl1').files[2].sha256);
});

test('Blue Shift is a mod too: its own folder over the base game, whose data it loads first, and then its own', () => {
	assert.equal(folderOf(game('bshift')), 'bshift');
	assert.equal(game('bshift').title, 'Half-Life: Blue Shift');
	assert.deepEqual(game('bshift').files.slice(0, 3).map((f) => [f.url, f.zip, f.into]), [['animated-title.zip', true, ''], ['hd-background.zip', true, ''], ['hl1.zip', true, '']]);
	// its own archives after the base game's: the game's data, and its maps in an archive of their own where one would be over GitHub's limit for a file
	assert.deepEqual(game('bshift').files.slice(3).map((f) => f.url).filter((url) => !/^bshift(maps)?\.zip$/.test(url)), []);
	assert.ok(game('bshift').files.some((f) => f.url === 'bshift.zip'));
	for (const f of game('bshift').files) assert.ok(f.bytes < 100 * 1024 * 1024, `${f.url} is over GitHub's limit`);
});
