// The menu's entries, the full games first and then the demos (demo: true), and the data files each one needs. name is what the menu says (the game's own menu has short names too), about the few words beside it, series the series that the entry is part of (page-title.js puts it in front of the title that the engine gives the page; a mod that is part of none, Counter-Strike, has none).
// A file's url is its name under DATA_BASE; into is the folder a zip unpacks into, or the path a plain file is written to.

export const DATA_BASE = '/emupedia-data-halflife1/';

// the engine's own fonts and menu pictures, from the engine build: they ship with the page, not with the game data, and every game needs them
export const ENGINE_EXTRAS = { url: './xash3d/valve/extras.pk3', into: 'valve/extras.pk3', bytes: 1616867, sha256: 'f39a250b222bc9c7e6292320f7f82ff1fac848c8d5365f09a0c9121143200a60' };

// bytes and sha256 are the file's: the loader takes no other (data.js), and check-data.mjs compares them with the data
const zip = (url, bytes, sha256, into = '') => ({ url, bytes, sha256, into, zip: true });

// the pictures of the menu's animated title (valve/resource/logo*.tga, 11 files) and of its HD background (valve/resource/HD_BackgroundLayout.txt and 105 tiles under background/), from the
// Half-Life 25th anniversary update: every entry has them, and first, so that a game whose data brings its own replaces them (animated-title.js and hd-background.js turn them on)
const TITLE = zip('animated-title.zip', 246279, 'bab21b9a5560c403350cbf332c532dbaac7e84c8dcc0ea4fea4c8279bb4a1926');
const BACKGROUND = zip('hd-background.zip', 3835465, '1be49b986b4c4ee143b862859271962d71e11014b090abed958bb5ef1562f49c');
// (the page's menu paints it too: backdrop.js)
export const HD_BACKGROUND = BACKGROUND;
// and the title (title-banner.js draws it)
export const ANIMATED_TITLE = TITLE;

// An entry's `-extras.zip` is what its own data lacks of what its maps, weapons and monsters ask for (from the installed game): a demo does not hold the weapons that it never hands out, but
// impulse 101 does, and the game code asks for them all
export const GAMES = [
	{ id: 'hl1', title: 'Half-Life', name: 'Half-Life', about: 'The full game', series: 'Half-Life', map: 'c0a0', files: [TITLE, BACKGROUND, zip('hl1.zip', 98961457, 'cb2b97985f602609c66d504207f87d59545c7d2a849efb8a459be6af0190c19b'), zip('hl1maps.zip', 72994264, '1271685be49a5a13f9089704dce6617942e8a40827f5192c82a3e020ba57b450', 'valve/maps/'), zip('hl1-extras.zip', 25671, 'e41fc037f13ecaa1a24c7e1f3f6d418d3a07b89e1ce8c82478daa92f75ecbc80')] },
	// Opposing Force is a mod of Half-Life: a game folder of its own (gearbox, with its own libraries, saved games and settings) over the base game, whose data it needs. op4.zip and op4maps.zip are its folder
	// without its libraries, saved games, personal settings, driver files, music and CTF manual, and without what is the same as in the Half-Life archives (the maps apart, as Half-Life's are)
	{ id: 'op4', title: 'Half-Life: Opposing Force', name: 'Opposing Force', about: 'The full game', series: 'Half-Life', map: 'of0a0', folder: 'gearbox', files: [TITLE, BACKGROUND, zip('hl1.zip', 98961457, 'cb2b97985f602609c66d504207f87d59545c7d2a849efb8a459be6af0190c19b'), zip('op4.zip', 51966481, 'c81a14d714fb57fe5f7565b33141adcba79276f52e4b0824d68ac648e3bead46'), zip('op4maps.zip', 50924124, '79b1061da7a0239d1c8764f4a19a77d65f4ac2558a22a7b6b613c96afa4305be', 'gearbox/maps/')] },
	// Blue Shift is a mod of the same kind (bshift), and the full game. bshift.zip is its folder without its libraries, saved games, personal settings, driver files and music, and without what is the same as in the Half-Life archives
	{ id: 'bshift', title: 'Half-Life: Blue Shift', name: 'Blue Shift', about: 'The full game', series: 'Half-Life', map: 'ba_tram1', folder: 'bshift', files: [TITLE, BACKGROUND, zip('hl1.zip', 98961457, 'cb2b97985f602609c66d504207f87d59545c7d2a849efb8a459be6af0190c19b'), zip('bshift.zip', 47940718, '515bc9f239a1078d9d9cd61bb5de8e8893f08c803a83a392aa4b275f004015d4')] },
	// Deathmatch is played alone, against bots: Half-Life's data and client with a server library that has bots in it (libraries), a server of eight places (args), and the bot.cfg that the library
	// reads when the match starts (writes), which adds three of them: after a pause, as a bot added before the player has joined breaks the player's connection. hldm-bots.zip is the sounds that the bots ask for and hldm.zip lacks (hldm.zip is the old page's too and stays as it is)
	{ id: 'hldm', title: 'Half-Life: Deathmatch (Bots)', name: 'Deathmatch', about: 'Against bots', series: 'Half-Life', map: 'crossfire', libraries: 'bots', args: ['+maxplayers', '8', '+deathmatch', '1'], writes: { 'valve/bot.cfg': 'pause 5\naddbot\naddbot\naddbot\n' }, files: [TITLE, BACKGROUND, zip('hldm.zip', 64654514, '21d425d81aeedef6e0689a78d6abea481142a1325359d559331cf293e719dda2'), zip('hldm-bots.zip', 434302, 'e759a5b17742d52baf5885c9b89a78455f5b85f9c990d01b96385043108c2c17')] },
	// hc.zip is the tutorial's own data with what it lacks added: gfx.wad (the one of uplink.zip), which the engine will not start without, and the sounds, models and pictures that the tutorial and impulse 101 ask for
	{ id: 'hc', title: 'Half-Life: Hazard Course (Tutorial)', name: 'Hazard Course', about: 'The tutorial', series: 'Half-Life', demo: true, map: 't0a0', files: [TITLE, BACKGROUND, zip('hc.zip', 29410593, '2bd7136c69f8c5e5ef4f5801d07b8fbc0f095ae27003f0996d5b929325cede0d')] },
	{ id: 'uplink', title: 'Half-Life: Uplink (Demo)', name: 'Uplink', about: 'The demo', series: 'Half-Life', demo: true, map: 'hldemo1', files: [TITLE, BACKGROUND, zip('uplink.zip', 30578171, '3ac735117a99b9a17d3d3a133b86a9f7b48b5ca82ff96ad6f7f764fa327d1088'), zip('uplink-extras.zip', 1134188, 'a2bc0f3443e07aaf82326ef2f4f3ed36db7a0dc473b4edaa73f19f94b3fa6d51')] },
	{ id: 'dayone', title: 'Half-Life: Day One (Extended Demo)', name: 'Day One', about: 'The extended demo', series: 'Half-Life', demo: true, map: 'c0a0', files: [TITLE, BACKGROUND, zip('dayone.zip', 78804629, '777f69160dc1de413e5c95f6dfe25b49592062fdb55fbad7e6c2c07bc047d67d'), zip('dayone-extras.zip', 1586871, 'e504848b7d0bac51464c9e0f01efe882a07dcf52e85dfed8ed9fe46c949b9eb4')] },
	// and its demo, the mod's files of the demo over the same base game: its kb_def.lst, a leftover of Team Fortress that took the night vision off F, replaced by the base game's with keys 6 and 7, and
	// those of its pak0.pak unpacked among them, so that the page can read its key lists and arrange them as the others
	{ id: 'opfor', title: 'Half-Life: Opposing Force (Demo)', name: 'Opposing Force', about: 'The demo', series: 'Half-Life', demo: true, map: 'of0a0', folder: 'gearbox', files: [TITLE, BACKGROUND, zip('hl1.zip', 98961457, 'cb2b97985f602609c66d504207f87d59545c7d2a849efb8a459be6af0190c19b'), zip('opfor.zip', 27612708, '6dca093081d6ce1581efa7be73969b2d402b9c638b76e70cdab5ef6ce1137cbc'), zip('opfor-extras.zip', 1120376, '0ebfc76b911858042f78317cc41fed978aa39c0ccc99fa38c0bd2c50bdd0244d')] }
];

// the sound that the game's menu makes when a button is pressed (mainui: launch_select2.wav, valve/sound/common of Retail), for the page's menu, which plays it before any game is there (menu-sound.js)
export const MENU_SOUND = { url: `${DATA_BASE}launch_select2.wav`, bytes: 18086 };

/** The folder that a game's own files, saved games and settings are in: valve, or the mod's. */
export const folderOf = (game) => game.folder ?? 'valve';

export const totalBytes = (game) => game.files.reduce((sum, file) => sum + file.bytes, 0);

export const sizeLabel = (bytes) => `${(bytes / 1e6).toFixed(1)} MB`;
