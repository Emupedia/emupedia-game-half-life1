import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tempFolder } from './temp-fixture.mjs';

const wasm = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = path.resolve(wasm, '..');
const patchFile = (name) => path.join(wasm, 'recipe', 'patches', name);
const rendererPatch = patchFile('ref-webgl-vbo-overbright.patch');
const menuPatch = patchFile('mainui-video-options-webgl.patch');
const configPatch = patchFile('engine-glconfig-write.patch');

// the renderer's source as the build sees it, with the patch applied
function patchedSurfaces() {
	const work = tempFolder('hl-video-options-');
	fs.mkdirSync(path.join(work, 'ref', 'gl'), { recursive: true });
	fs.copyFileSync(path.join(root, 'ref', 'gl', 'gl_rsurf.c'), path.join(work, 'ref', 'gl', 'gl_rsurf.c'));
	execFileSync('git', ['apply', '-p1', rendererPatch], { cwd: work });
	return fs.readFileSync(path.join(work, 'ref', 'gl', 'gl_rsurf.c'), 'utf8').replace(/\r\n/g, '\n');
}

test('the renderer patch applies to this repository and touches only the drawing of surfaces', () => {
	execFileSync('git', ['apply', '--check', '-p1', rendererPatch], { cwd: root });
	const touched = [...fs.readFileSync(rendererPatch, 'utf8').matchAll(/^diff --git a\/(\S+)/gm)].map((m) => m[1]);
	assert.deepEqual(touched, ['ref/gl/gl_rsurf.c']);
});

test('in WebGL overbrights are off while VBO draws the world, and every place that draws them asks the same function', () => {
	const source = patchedSurfaces();
	assert.match(source, /static qboolean R_Overbright\( void \)\n\{\n#if XASH_WEBGL\n\tif\( R_HasEnabledVBO\( \)\)\n\t\treturn false;\n#endif\n\treturn gl_overbright\.value != 0\.0f;\n\}/);
	// only the function itself reads the cvar: a surface lit one way and blended the other would be wrong
	assert.equal([...source.matchAll(/gl_overbright\.value/g)].length, 1);
	assert.equal([...source.matchAll(/R_Overbright\(\)/g)].length, 4);
});

test('the menu\'s Video options count a webgl renderer as GL, so its boxes can be used', () => {
	const patch = fs.readFileSync(menuPatch, 'utf8');
	assert.match(patch, /^diff --git a\/3rdparty\/mainui\/menus\/VideoOptions\.cpp /m);
	assert.match(patch, /^\+\tbool gl_active = !strnicmp\( renderer, "gl", 2 \) \|\| !strnicmp\( renderer, "webgl", 5 \);/m);
});

// a browser tab is closed with no shutdown of the engine, and the graphics settings (opengl.cfg: the boxes of Video options) are otherwise written only when a game is left
test('when the page asks the engine for its settings, the graphics settings are written too', () => {
	execFileSync('git', ['apply', '--check', '-p1', configPatch], { cwd: root });
	const work = tempFolder('hl-video-options-');
	fs.mkdirSync(path.join(work, 'engine', 'common'), { recursive: true });
	fs.copyFileSync(path.join(root, 'engine', 'common', 'con_utils.c'), path.join(work, 'engine', 'common', 'con_utils.c'));
	execFileSync('git', ['apply', '-p1', configPatch], { cwd: work });
	const source = fs.readFileSync(path.join(work, 'engine', 'common', 'con_utils.c'), 'utf8').replace(/\r\n/g, '\n');
	const writer = source.slice(source.indexOf('void Host_WriteConfig( void )'), source.indexOf('Host_WriteServerConfig'));
	assert.match(writer, /#if XASH_EMSCRIPTEN\n(\t\/\/[^\n]*\n)*\tHost_WriteOpenGLConfig\(\);\n#endif/);
});
