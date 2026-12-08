// The title of the game's menu. With `animated_title 1` in the game's gameinfo the menu library (3rdparty/mainui at 0659b939, CMenuAnimatedBanner) draws the title as a few pictures that
// blink and drift, as the Half-Life 25th anniversary update does; without it, it plays media/logo.avi, which the engine of this page has no decoder for, and draws nothing.
// The pictures are Valve's own (animated-title.zip of the game data, from the anniversary update's valve/resource); the key is the page's to add, as no game's gameinfo has it.
// The game bar can switch the title off while the menu is open (menu-art.js, recipe/patches/mainui-title-switch.patch).

import { addGameInfoKey } from './gameinfo-key.js';

// every picture the menu loads for it (AnimatedBanner.cpp): it draws nothing at all when one is missing
export const TITLE_PICTURES = [
	'logo', 'logo_blip', 'logo_blip2',
	...[0, 1, 2, 3].flatMap((i) => [`logo_big_blurred_${i}`, `logo_big_blurred_blip_${i}`])
].map((name) => `valve/resource/${name}.tga`);

/** files maps path -> bytes and is changed in place. A game that has all the pictures and a gameinfo without the key gets the key; one that says it itself keeps its word. */
export function addAnimatedTitle(files) {
	if (TITLE_PICTURES.every((path) => files.has(path))) addGameInfoKey(files, 'animated_title');
}
