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

// VBO draws the world from buffers that are uploaded once: far fewer draws a frame, which is what a view of the browser costs.  It is on unless the player switches it off.
test('the renderer draws the world with VBO by default in WebGL, and only there', () => {
	const defaultPatch = patchFile('ref-webgl-vbo-default.patch');
	execFileSync('git', ['apply', '--check', '-p1', defaultPatch], { cwd: root });
	const work = tempFolder('hl-video-options-');
	fs.mkdirSync(path.join(work, 'ref', 'gl'), { recursive: true });
	fs.copyFileSync(path.join(root, 'ref', 'gl', 'gl_opengl.c'), path.join(work, 'ref', 'gl', 'gl_opengl.c'));
	execFileSync('git', ['apply', '-p1', defaultPatch], { cwd: work });
	const source = fs.readFileSync(path.join(work, 'ref', 'gl', 'gl_opengl.c'), 'utf8').replace(/\r\n/g, '\n');
	assert.match(source, /#if XASH_WEBGL\nCVAR_DEFINE\( r_vbo, "gl_vbo", "1", FCVAR_GLCONFIG, [^\n]*\n#else\nCVAR_DEFINE\( r_vbo, "gl_vbo", "0", FCVAR_GLCONFIG, [^\n]*\n#endif/);
});

// The VBO path as the build has it: the engine project's fixes, which the engine has, and the page's own (recipe/patches/ref-webgl-vbo-page-fixes.patch), applied on top of the overbright patch as the build does (in the order
// of the names).
const FIX_FILES = ['ref/gl/gl2_shim/fragment.glsl.inc', 'ref/gl/gl2_shim/gl2_shim.c', 'ref/gl/gl_backend.c', 'ref/gl/gl_local.h', 'ref/gl/gl_rsurf.c'];
function fixedRenderer() {
	const work = tempFolder('hl-video-options-');
	for (const file of FIX_FILES) {
		fs.mkdirSync(path.dirname(path.join(work, file)), { recursive: true });
		fs.copyFileSync(path.join(root, file), path.join(work, file));
	}
	for (const patch of [rendererPatch, patchFile('ref-webgl-vbo-page-fixes.patch')]) execFileSync('git', ['apply', '-p1', patch], { cwd: work });
	const [, shim, backend, , surfaces] = FIX_FILES.map((file) => fs.readFileSync(path.join(work, file), 'utf8').replace(/\r\n/g, '\n'));
	return { shim, backend, surfaces };
}
const count = (text, pattern) => [...text.matchAll(pattern)].length;

// a bullet mark on a grate is cut to the bars by the ordinary path (with the stencil), which the buffers' decal pass does not do; a grate without a mark stays in the buffers
test('a cut-out surface (a grate, a ladder) is drawn from the buffers until it has a mark on it', () => {
	const { surfaces } = fixedRenderer();
	assert.equal(count(surfaces, /SURF_DRAWTURB_QUADS \| SURF_TRANSPARENT/g), 0);
	const add = surfaces.slice(surfaces.indexOf('qboolean R_AddSurfToVBO( msurface_t *surf, qboolean buildlightmap )\n{'));
	assert.match(add, /if\( FBitSet\( surf->flags, SURF_TRANSPARENT \) && surf->pdecals \)\n\t\treturn false;/);
});

// a mark is put into the buffers when it is made; one made before there were buffers (VBO switched on in a running game) has to go in when they are built
test('marks that are on the walls already are put into the buffers when they are built', () => {
	const { surfaces } = fixedRenderer();
	const build = surfaces.slice(surfaces.indexOf('void R_GenerateVBO( void )\n{'), surfaces.indexOf('void R_AddDecalVBO( decal_t *pdecal, msurface_t *surf )\n{'));
	assert.match(build, /pglBufferDataARB\( GL_ARRAY_BUFFER_ARB, sizeof\( vbovertex_t \) \* DECAL_VERTS_CUT \* MAX_RENDER_DECALS[\s\S]*for\( decal_t \*pdecal = surfaces\[i\]\.pdecals; pdecal; pdecal = pdecal->pnext \)[\s\S]*R_AddDecalVBO\( pdecal, &surfaces\[i\] \);/);
});

test('every range of vertices ends at its last vertex, in the renderer and in the shader layer', () => {
	const { surfaces, backend, shim } = fixedRenderer();
	assert.match(backend, /void GL_DrawRangeElements\( GLenum mode, GLuint start, GLuint end,/);
	assert.doesNotMatch(surfaces, /pglDrawRangeElements\(/, 'the renderer draws through the helper only');
	assert.doesNotMatch(surfaces, /GL_DrawRangeElements\( GL_\w+, 0, vbo->array_len,/, 'the end is the last vertex, not one past it');
	assert.match(surfaces, /GL_DrawRangeElements\( GL_TRIANGLES, 0, max_index - min_index - 1, dlightindex,/);
	assert.doesNotMatch(shim, /size = end \* stride|\( end - start \) \* stride;|GL2_SetupArrays\( 0, count \);/);
});

test('the flashlight\'s pass keeps its walk over the decals in step with the surfaces, and a fullbright model has no lightmap in the buffers', () => {
	const { surfaces } = fixedRenderer();
	assert.match(surfaces, /if\( !pdecal->texture \)\n\t\t\tcontinue;\n\n\t\tif\( numVerts == -1 \)/);
	assert.match(surfaces, /R_DrawDlightedDecals\( vbo, newsurf, surf, decalcount, texture \);\n\t\t\t\tnewsurf = surf;/);
	assert.match(surfaces, /R_AddSurfToVBO\( gpGlobals->draw_surfaces\[i\]\.surf, drawlightmap \)/);
});

test('after the buffers\' pass the renderer\'s record of the second texture unit is cleared with the unit', () => {
	const { surfaces } = fixedRenderer();
	const clear = surfaces.slice(surfaces.indexOf('static void R_ClearVBOState'), surfaces.lastIndexOf('void R_DrawVBO('));
	assert.match(clear, /GL_CleanUpTextureUnits\( 1 \);/);
});

// the buffers' draw is one layer of fog.  It set the fog's colour and left its density to whatever the last pass used, which is half of the map's after a detail pass
test('the buffers are drawn with the map\'s own fog density', () => {
	const { surfaces } = fixedRenderer();
	const draw = surfaces.slice(surfaces.lastIndexOf('void R_DrawVBO('));
	assert.match(draw, /GL_SetupFogColorForSurfacesEx\( 1, 0\.5f, false \);\n(\t\/\/[^\n]*\n)*\tif\( glState\.isFogEnabled \)\n\t\tpglFogf\( GL_FOG_DENSITY, RI\.fogDensity \);/);
});

test('in WebGL a surface with a detail texture is drawn the ordinary way, and the detail pass leaves the holes of cut-out surfaces open', () => {
	const { surfaces } = fixedRenderer();
	assert.match(surfaces, /#if XASH_WEBGL\n\t\/\/[^\n]*\n\tif\( r_detailtextures\.value && surf->texinfo != NULL && R_TextureAnimation\( surf \)->dt_texturenum \)\n\t\treturn false;\n#endif/);
	assert.match(surfaces, /equal != !!FBitSet\( fa->flags, SURF_TRANSPARENT \)/);
});

// in fog the ordinary path lays a plain grey detail pass over a surface that has none, to fog it in three passes. The buffers fog a surface once, in full: a surface of theirs takes no such pass
test('in fog the buffers\' surfaces take no plain detail pass over them', () => {
	const { surfaces } = fixedRenderer();
	const from = surfaces.indexOf('qboolean R_AddSurfToVBO( msurface_t *surf, qboolean buildlightmap )\n{');
	const add = surfaces.slice(from, surfaces.indexOf('\n}\n', from));
	assert.match(add, /if\( !vbo_detail_pass && t->dt_texturenum \)\n\t\t\tR_RenderDetailsForSurface\( surf, t \);/);
	assert.equal(count(add, /R_RenderDetailsForSurface\(/g), 1, add.slice(0, 200));
});
