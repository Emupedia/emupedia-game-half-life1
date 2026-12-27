// The five menu entries of the old Emupedia page, and the data files each one needs. name is what the menu says (the game's own menu has short names too), about the few words beside it, series the series that the entry is part of (page-title.js puts it in front of the title that the engine gives the page; a mod that is part of none, Counter-Strike, has none).
// A file's url is its name under DATA_BASE; into is the folder a zip unpacks into, or the path a plain file is written to.

export const DATA_BASE = '/emupedia-data-halflife1/';

// the engine's own fonts and menu pictures, from the engine build: they ship with the page, not with the game data, and every game needs them
export const ENGINE_EXTRAS = { url: './xash3d/valve/extras.pk3', into: 'valve/extras.pk3', bytes: 1488559 };

const zip = (url, bytes, into = '') => ({ url, bytes, into, zip: true });
const plain = (url, bytes, into) => ({ url, bytes, into, zip: false });

// the pictures of the menu's animated title (valve/resource/logo*.tga, 11 files) and of its HD background (valve/resource/HD_BackgroundLayout.txt and 105 tiles under background/), from the
// Half-Life 25th anniversary update: every entry has them, and first, so that a game whose data brings its own replaces them (animated-title.js and hd-background.js turn them on)
const TITLE = zip('animated-title.zip', 246279);
const BACKGROUND = zip('hd-background.zip', 3835465);
// (the page's menu paints it too: backdrop.js)
export const HD_BACKGROUND = BACKGROUND;
// and the title (title-banner.js draws it)
export const ANIMATED_TITLE = TITLE;

export const GAMES = [
	// hc.zip has no gfx.wad, which this engine will not start without: hc-gfx.wad is the one from uplink.zip. It comes before it, so that nothing small is left to fetch after the big one
	// hc-extras.zip is what hc.zip lacks of the tutorial: the miniturrets' sounds, the lines that Barneys and scientists say on their own, the MP5's second grenade sound, one map's smoke, and the models, sounds and HUD pictures of the weapons that only impulse 101 hands out
	{ id: 'hc', title: 'Half-Life: Hazard Course (Tutorial)', name: 'Hazard Course', about: 'The tutorial', series: 'Half-Life', map: 't0a0', files: [TITLE, BACKGROUND, plain('hc-gfx.wad', 86608, 'valve/gfx.wad'), zip('hc-extras.zip', 5943740), zip('hc.zip', 23391374)] },
	{ id: 'uplink', title: 'Half-Life: Uplink (Demo)', name: 'Uplink', about: 'The demo', series: 'Half-Life', map: 'hldemo1', files: [TITLE, BACKGROUND, zip('uplink.zip', 30578171)] },
	{ id: 'dayone', title: 'Half-Life: Day One (Extended Demo)', name: 'Day One', about: 'The extended demo', series: 'Half-Life', map: 'c0a0', files: [TITLE, BACKGROUND, zip('dayone.zip', 78804629)] },
	{ id: 'hl1', title: 'Half-Life: Retail', name: 'Retail', about: 'The full game', series: 'Half-Life', map: 'c0a0', files: [TITLE, BACKGROUND, zip('hl1.zip', 98961457), zip('hl1maps.zip', 72994264, 'valve/maps/')] },
	{ id: 'hldm', title: 'Half-Life: Deathmatch (Multiplayer)', name: 'Deathmatch', about: 'Multiplayer', series: 'Half-Life', map: 'crossfire', files: [TITLE, BACKGROUND, zip('hldm.zip', 64654514)], disabled: 'Multiplayer is coming later' }
];

// the sound that the game's menu makes when a button is pressed (mainui: launch_select2.wav, valve/sound/common of Retail), for the page's menu, which plays it before any game is there (menu-sound.js)
export const MENU_SOUND = { url: `${DATA_BASE}launch_select2.wav`, bytes: 18086 };

export const totalBytes = (game) => game.files.reduce((sum, file) => sum + file.bytes, 0);

export const sizeLabel = (bytes) => `${(bytes / 1e6).toFixed(1)} MB`;
