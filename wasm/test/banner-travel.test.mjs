// wasm/recipe/patches/mainui-banner-travel.patch: one heading while the name of a button turns into the heading of the screen it opens. The check on the real engine is wasm/heading-travel-check.mjs.
//
//   node --test wasm/test/banner-travel.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const wasm = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const patch = fs.readFileSync(path.join(wasm, 'recipe', 'patches', 'mainui-banner-travel.patch'), 'utf8').replace(/\r\n/g, '\n');

test('the screen does not draw a heading of its own while the other one travels', () => {
	assert.match(patch, /^\+\tconst bool bannerTravels = bannerAnimDirection != ANIM_NO && eTransitionType != ANIM_NO;$/m);
});

// in the frame where the transition is over, the menu draws the window as usual right after DrawAnimation, with its heading at its place
test('the heading that travels is not drawn in the frame where the transition ends: it would be a second one over the screen\'s own', () => {
	assert.match(patch, /^-\tif\( bannerAnimDirection != ANIM_NO \)$/m);
	assert.match(patch, /^\+\tif\( bannerAnimDirection != ANIM_NO && !b \)$/m);
});
