// The five menu entries of the old Emupedia page, and the data files each one needs.
// A file's url is its name under DATA_BASE; into is the folder a zip unpacks into, or the path a plain file is written to.

export const DATA_BASE = '/emupedia-data-halflife1/';

// the engine's own fonts and menu pictures, from the engine build: they ship with the page, not with the game data, and every game needs them
export const ENGINE_EXTRAS = { url: './xash3d/valve/extras.pk3', into: 'valve/extras.pk3', bytes: 1488559 };

const zip = (url, bytes, into = '') => ({ url, bytes, into, zip: true });
const plain = (url, bytes, into) => ({ url, bytes, into, zip: false });

export const GAMES = [
	// hc.zip has no gfx.wad, which this engine will not start without: hc-gfx.wad is the one from uplink.zip
	{ id: 'hc', title: 'Half-Life: Hazard Course (Tutorial)', map: 't0a0', files: [zip('hc.zip', 23391374), plain('hc-gfx.wad', 86608, 'valve/gfx.wad')] },
	{ id: 'uplink', title: 'Half-Life: Uplink (Demo)', map: 'hldemo1', files: [zip('uplink.zip', 30578171)] },
	{ id: 'dayone', title: 'Half-Life: Day One (Extended Demo)', map: 'c0a0', files: [zip('dayone.zip', 78804629)] },
	{ id: 'hl1', title: 'Half-Life: Retail', map: 'c0a0', files: [zip('hl1.zip', 98961457), zip('hl1maps.zip', 72994264, 'valve/maps/')] },
	{ id: 'hldm', title: 'Half-Life: Deathmatch (Multiplayer)', map: 'crossfire', files: [zip('hldm.zip', 64654514)], disabled: 'Multiplayer is coming later' }
];

export const totalBytes = (game) => game.files.reduce((sum, file) => sum + file.bytes, 0);

export const sizeLabel = (bytes) => `${(bytes / 1e6).toFixed(1)} MB`;
