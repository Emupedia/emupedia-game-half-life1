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

const RENDERER_FILES = ['ref/gl/gl2_shim/fragment.glsl.inc', 'ref/gl/gl2_shim/gl2_shim.c', 'ref/gl/gl_rsurf.c'];

// the renderer's sources as the build sees them, with the patch applied
function patchedRenderer() {
	const work = tempFolder('hl-video-options-');
	for (const file of RENDERER_FILES) {
		fs.mkdirSync(path.dirname(path.join(work, file)), { recursive: true });
		fs.copyFileSync(path.join(root, file), path.join(work, file));
	}
	execFileSync('git', ['apply', '-p1', rendererPatch], { cwd: work });
	const [fragment, shim, surfaces] = RENDERER_FILES.map((file) => fs.readFileSync(path.join(work, file), 'utf8').replace(/\r\n/g, '\n'));
	return { fragment, shim, surfaces };
}

test('the renderer patch applies to this repository and touches the shader layer and the drawing of surfaces', () => {
	execFileSync('git', ['apply', '--check', '-p1', rendererPatch], { cwd: root });
	const touched = [...fs.readFileSync(rendererPatch, 'utf8').matchAll(/^diff --git a\/(\S+)/gm)].map((m) => m[1]);
	assert.deepEqual(touched.sort(), RENDERER_FILES);
});

// VBO draws the overbrights with a texture combiner on the lightmap unit (previous x texture x 2), which WebGL has not: the shader layer does it in the shader
test('the shader layer keeps the combiner of the second unit and doubles in the fragment shader', () => {
	const { fragment, shim } = patchedRenderer();
	assert.match(fragment, /c = c \* texture\(uTex1, vTexCoord1\);\\n"\n"#endif\\n"\n"#if FEAT_SCALE2\\n"\n"c\.rgb = min\(c\.rgb \* 2\.0, 1\.0\);\\n"/);
	// the flag and its name in the shader are at the same place of their lists
	const flags = shim.slice(shim.indexOf('enum gl2wrap_flag_e'), shim.indexOf('GL2_FLAG_MAX\n}'));
	const names = shim.slice(shim.indexOf('*gl2wrap_flag_name[GL2_FLAG_MAX]'), shim.indexOf('};', shim.indexOf('*gl2wrap_flag_name[GL2_FLAG_MAX]')));
	assert.ok(flags.indexOf('GL2_FLAG_SCALE2') > flags.indexOf('GL2_FLAG_NORMAL') && names.indexOf('"FEAT_SCALE2"') > names.indexOf('"ATTR_NORMAL"'));
	// both calls of glTexEnv are heard (the renderer sets the mode back with glTexEnvf in places), and only for the second unit
	for (const call of ['GL2_TexEnvi', 'GL2_TexEnvf']) assert.match(shim, new RegExp(`static void APIENTRY ${call}\\([^)]*\\)\\n\\{\\n\\tGL2_TexEnv\\( target, pname, `), call);
	assert.match(shim, /glState\.activeTMU != XASH_TEXTURE1/);
	// every way of drawing asks for the flag
	assert.equal([...shim.matchAll(/flags = GL2_CombinerFlags\( flags \);/g)].length, 2);
});

// the second mode (full lightmaps, a constant 2/3 on the first unit, then doubled) draws what the path without VBO draws; the first (lightmaps built at 2/3) is brighter, their gamma being applied after the scale
test('in WebGL VBO draws overbrights the way that matches the picture without it, and leaves nothing set behind', () => {
	const { surfaces } = patchedRenderer();
	assert.match(surfaces, /static qboolean R_VBOOverbrightMode\( void \)\n\{\n#if XASH_WEBGL\n\treturn true;\n#else\n\treturn r_vbo_overbrightmode\.value != 0\.0f;\n#endif\n\}/);
	// the constant colour of the first unit is the current colour, which the shaders have; the combiner that names a constant stays for other renderers
	assert.match(surfaces, /#if XASH_WEBGL\n(\t\t\/\/[^\n]*\n)*\t\tpglColor4f\( 128\.0f \/ 192\.0f, 128\.0f \/ 192\.0f, 128\.0f \/ 192\.0f, 1\.0f \);\n#else\n\t\tif\( r_vbo_overbrightmode\.value == 1 \)/);
	// after the pass the colour is white again and the second unit multiplies once
	const clear = surfaces.slice(surfaces.indexOf('static void R_ClearVBOState'), surfaces.lastIndexOf('void R_DrawVBO('));
	assert.match(clear, /#if XASH_WEBGL\n(\t\t\/\/[^\n]*\n)*\t\tpglTexEnvi\( GL_TEXTURE_ENV, GL_TEXTURE_ENV_MODE, GL_MODULATE \);\n\t\tpglColor4ub\( 255, 255, 255, 255 \);\n#endif/);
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
