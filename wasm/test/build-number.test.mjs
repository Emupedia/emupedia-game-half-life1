import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The engine counts its build number as the days from 1 April 2015 to the date of its source's commit, and shows it in the console and under the menu.  The recipe builds from a tree with no .git, so it
// had no date and the number was -1: the build gives it the date (recipe/versions.env, build.mjs).
const wasm = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (...parts) => fs.readFileSync(path.join(wasm, ...parts), 'utf8').replace(/\r\n/g, '\n');
const date = /^ENGINE_COMMIT_DATE=(\d{4}-\d{2}-\d{2})$/m.exec(read('recipe', 'versions.env'))?.[1];

test('the recipe names the date of the commit that the engine source is', () => {
	assert.equal(date, '2026-01-19');
	assert.match(read('recipe', 'README.md'), /`f85aa0c8` \(tree `fb1bdcc2`\)[^\n]*\(2026-01-19\)/);
});

test('the published engine holds that date (without it the build number is -1)', () => {
	const engine = fs.readFileSync(path.join(wasm, '..', 'docs', 'xash3d', 'xash.wasm'));
	assert.ok(engine.includes(`${date}\0`), 'the date is in the engine');
});

test('the build gives the date of the engine\'s commit to the engine, and not to the game libraries', () => {
	assert.match(read('build.mjs'), /dateHeader\(epoch, unpatched \? undefined : versions\.ENGINE_COMMIT_DATE\)/); // (unpatched it is the published build, with none)
	assert.equal(read('build.mjs').split('ENGINE_COMMIT_DATE').length, 2);
});
