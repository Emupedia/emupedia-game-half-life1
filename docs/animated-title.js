// The title of the game's menu. With `animated_title 1` in the game's gameinfo the menu library (3rdparty/mainui at 0659b939, CMenuAnimatedBanner) draws the title as a few pictures that
// blink and drift, as the Half-Life 25th anniversary update does; without it, it plays media/logo.avi, which the engine of this page has no decoder for, and draws nothing.
// The pictures are Valve's own (animated-title.zip of the game data, from the anniversary update's valve/resource); the key is the page's to add, as no game's gameinfo has it.

// every picture the menu loads for it (AnimatedBanner.cpp): it draws nothing at all when one is missing
export const TITLE_PICTURES = [
	'logo', 'logo_blip', 'logo_blip2',
	...[0, 1, 2, 3].flatMap((i) => [`logo_big_blurred_${i}`, `logo_big_blurred_blip_${i}`])
].map((name) => `valve/resource/${name}.tga`);

const GAMEINFO = 'valve/gameinfo.txt';
// the key as a line of its own, as the engine reads it (case does not matter; a comment or a longer word is not it)
const KEY_LINE = /^[ \t]*animated_title(?![A-Za-z0-9_])/im;

/** files maps path -> bytes and is changed in place. A game that has all the pictures and a gameinfo without the key gets the key; one that says it itself keeps its word. */
export function addAnimatedTitle(files) {
	const info = files.get(GAMEINFO);
	if (!info || !TITLE_PICTURES.every((path) => files.has(path))) return;
	// read as Latin-1 only to look for the key: the bytes themselves are kept as they are
	const text = new TextDecoder('latin1').decode(info);
	if (KEY_LINE.test(text)) return;

	const eol = text.includes('\r\n') ? '\r\n' : '\n';
	const line = new TextEncoder().encode(`${text === '' || text.endsWith('\n') ? '' : eol}animated_title\t1${eol}`);
	const joined = new Uint8Array(info.length + line.length);
	joined.set(info);
	joined.set(line, info.length);
	files.set(GAMEINFO, joined);
}
