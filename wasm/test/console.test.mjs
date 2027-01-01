import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tempFolder } from './temp-fixture.mjs';

// The page starts the engine with -console (engine.js), so that the ` key opens its console.  The engine then also shows the console's text as the loading screen and prints every new line over
// the game, which it did not before; recipe/patches/engine-console-quiet.patch keeps those two for developer mode.
const wasm = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = path.resolve(wasm, '..');
const patch = path.join(wasm, 'recipe', 'patches', 'engine-console-quiet.patch');

function patchedConsole() {
	const work = tempFolder('hl-console-');
	fs.mkdirSync(path.join(work, 'engine', 'client'), { recursive: true });
	fs.copyFileSync(path.join(root, 'engine', 'client', 'console.c'), path.join(work, 'engine', 'client', 'console.c'));
	execFileSync('git', ['apply', '-p1', patch], { cwd: work });
	return fs.readFileSync(path.join(work, 'engine', 'client', 'console.c'), 'utf8').replace(/\r\n/g, '\n');
}
const body = (source, from) => source.slice(source.indexOf(from), source.indexOf('\n}\n', source.indexOf(from)));

test('the console patch applies to this repository and touches only the console', () => {
	execFileSync('git', ['apply', '--check', '-p1', patch], { cwd: root });
	assert.deepEqual([...fs.readFileSync(patch, 'utf8').matchAll(/^diff --git a\/(\S+)/gm)].map((m) => m[1]), ['engine/client/console.c']);
});

test('recent console lines are printed over the game in developer mode only', () => {
	assert.match(body(patchedConsole(), 'static void Con_DrawNotify( void )\n{'), /if\( host\.allow_console && host_developer\.value && !Con_BackgroundMapActive\( \)\)/);
});

// the loading screen is the console pulled all the way down, which slides away once the map is in: the picture all that time, until the player opens the console
test('while a map loads, and until that screen has slid away, it is the loading picture with no console text, unless in developer mode', () => {
	const source = patchedConsole();
	const draw = body(source, 'void Con_DrawSolidConsole( int lines )\n{');
	assert.match(draw, /if\( cls\.state == ca_connecting \|\| cls\.state == ca_connected \|\| cls\.state == ca_validate \)\n\t\tcon\.load_screen = true;\n\telse if\( cls\.key_dest == key_console \)\n\t\tcon\.load_screen = false;/);
	assert.match(draw, /const qboolean loading = !host_developer\.value && con\.load_screen;/);
	assert.match(draw, /loading && con\.loading \? con\.loading : con\.background \);/);
	assert.match(draw, /if\( !con\.curFont \|\| !con\.curFont->valid \|\| con\.curFont->charHeight <= 0 \|\| !host\.allow_console \|\| loading \)\n\t\treturn;/);
	assert.match(source, /con\.loading = host\.allow_console \? Con_LoadSimpleConback\( "loading", flags \) : 0;/);
});
