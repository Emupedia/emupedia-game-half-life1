// wasm/build.mjs and wasm/emsdk.mjs: the parts that can be tried without compiling. The build itself needs the Emscripten SDK and takes minutes: `node wasm/build.mjs`.
//
//   node --test wasm/test/build.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { adaptXcompile, buildEnv, dateHeader, engineFiles, engineOptions, gamePatches, missingSubmodules, patchesToApply, readVersions, unixLines, WEB_SUBMODULES, writeSums } from '../build.mjs';
import { sdk } from '../emsdk.mjs';
import { tempFolder } from './temp-fixture.mjs';

const wasm = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// the lines of scripts/waifulib/xcompile.py in the engine's and hlsdk-portable's trees
const XCOMPILE = ["	elif conf.options.EMSCRIPTEN:", "		conf.environ['CC'] = 'emcc'", "		conf.environ['CXX'] = 'em++'", "		conf.environ['AR'] = 'emar'", "		conf.environ['STRIP'] = 'emstrip'", "		conf.environ['OBJCOPY'] = 'llvm-objcopy'", ''].join('\n');

test('waf is given the compiler\'s whole file name, which on Windows has .exe that it does not add itself', () => {
	const out = adaptXcompile(XCOMPILE);
	for (const [name, tool] of [['CC', 'emcc'], ['CXX', 'em++'], ['AR', 'emar'], ['STRIP', 'emstrip']]) assert.ok(out.includes(`conf.environ['${name}'] = emsdk_tool('${tool}')`), name);
	// the launchers of the SDKs before 5 are .bat files, which cmd.exe reads -DALLOCA_H=<alloca.h> in as a redirection: their script is run instead
	assert.match(out, /def emsdk_tool\(name\):[\s\S]*\.bat[\s\S]*sys\.executable[\s\S]*\.py/);
	// waf gives the compiler paths with this computer's separator, which __FILE__ keeps: the published package's, built on Linux, has '/'
	assert.match(out, /Node\.Node\.path_from = [\s\S]*replace\('\\\\', '\/'\)/);
	assert.ok(out.includes("conf.environ['OBJCOPY'] = 'llvm-objcopy'"));
	assert.ok(adaptXcompile(XCOMPILE.replace(/\n/g, '\r\n')).startsWith(XCOMPILE.split('\n')[0] + '\r\n'), 'the line ends stay');
});

test('a source that names its compiler another way stops the build, rather than leaving waf to fail later', () => {
	assert.throws(() => adaptXcompile('nothing to see'), /xcompile\.py/);
});

test('the pinned date is written as the compiler writes __DATE__ and __TIME__, and the engine is given its commit\'s date too', () => {
	const plain = dateHeader(Date.UTC(2026, 0, 6, 9, 5, 3) / 1000);
	assert.ok(plain.includes('#define __DATE__ "Jan  6 2026"'), plain);
	assert.ok(plain.includes('#define __TIME__ "09:05:03"'), plain);
	assert.doesNotMatch(plain, /XASH_BUILD_COMMIT_DATE/);
	assert.match(dateHeader(0, '2026-01-19'), /#undef XASH_BUILD_COMMIT_DATE\n#define XASH_BUILD_COMMIT_DATE "2026-01-19"\n/);
});

test('the versions file is read as the shell reads it, and names the compiler the builds were tried with', () => {
	assert.deepEqual(readVersions('# a comment\nA=1\n\nB=two words # not part\r\n', {}), { A: '1', B: 'two words' });
	// a value with a default, as the shell takes it: one set in the environment wins
	assert.deepEqual(readVersions('C=${C:-5}\n', {}), { C: '5' });
	assert.deepEqual(readVersions('C=${C:-5}\n', { C: '9' }), { C: '9' });
	const versions = readVersions(fs.readFileSync(path.join(wasm, 'recipe', 'versions.env'), 'utf8'));
	assert.match(versions.EMCC_VERSION, /^\d+\.\d+\.\d+$/);
	assert.match(versions.HLSDK_OPFOR_COMMIT, /^[0-9a-f]{40}$/);
	assert.match(versions.HLSDK_BSHIFT_COMMIT, /^[0-9a-f]{40}$/);
	assert.match(versions.HLSDK_BOTS_COMMIT, /^[0-9a-f]{40}$/);
	assert.match(versions.ENGINE_COMMIT_DATE, /^\d{4}-\d\d-\d\d$/);
	assert.match(versions.ENGINE_SOURCE_DATE_EPOCH, /^\d+$/);
	// the engine's compiler date and its commit's date, which the build number is counted from, are of one commit
	assert.equal(new Date(Number(versions.ENGINE_SOURCE_DATE_EPOCH) * 1000).toISOString().slice(0, 10), versions.ENGINE_COMMIT_DATE);
});

// to compare one patch's effect (the engine built for size: --skip-patch=engine-optimize-speed.patch)
test('the engine takes every patch in the order of the names, and all but those left out by name', () => {
	const names = ['b.patch', 'a.patch', 'notes.txt'];
	assert.deepEqual(patchesToApply(names, {}), ['a.patch', 'b.patch']);
	assert.deepEqual(patchesToApply(names, { skip: ['a.patch'] }), ['b.patch']);
	assert.throws(() => patchesToApply(names, { skip: ['c.patch'] }), /there is no patch c\.patch/);
});

test('the engine source is what the repository tracks, without the port\'s own folders', () => {
	assert.deepEqual(engineFiles(['.gitmodules', 'docs/index.html', 'engine/wscript', 'filesystem/sys.c', 'wasm/build.mjs', 'wasm/shell', 'wscript', 'documentation/a.md', '3rdparty/mainui/BaseMenu.cpp']),
		['.gitmodules', 'engine/wscript', 'filesystem/sys.c', 'wscript', 'documentation/a.md', '3rdparty/mainui/BaseMenu.cpp']);
});

// (a build leaves out a part whose folder is empty without a word, so a page with no menu would be built)
test('a library that the web build compiles and that is not checked out at its pinned commit is named', () => {
	const status = [' 73569f7c13 3rdparty/library_suffix (73569f7)', '+a247761a9c 3rdparty/mainui (continuous-602)', '-048a416f4c 3rdparty/mainui/miniutl', '-c75f1326f9 3rdparty/nanogl', ''].join('\n');
	assert.deepEqual(missingSubmodules(status, ['3rdparty/library_suffix', '3rdparty/mainui', '3rdparty/mainui/miniutl', '3rdparty/opus/opus']), ['3rdparty/mainui', '3rdparty/mainui/miniutl', '3rdparty/opus/opus']);
	// the list is of folders that the repository has, the menu's library and what it needs among them
	const modules = fs.readFileSync(path.join(wasm, '..', '.gitmodules'), 'utf8');
	for (const name of WEB_SUBMODULES.filter((one) => one !== '3rdparty/mainui/miniutl')) assert.ok(modules.includes(`path = ${name}\n`), name);
	assert.ok(WEB_SUBMODULES.includes('3rdparty/mainui') && WEB_SUBMODULES.includes('3rdparty/mainui/miniutl'));
});

// (upstream adds libraries, and a build is quiet about one that is not there)
test('every library of the repository is asked for by the build, or known to be for something else', () => {
	const modules = fs.readFileSync(path.join(wasm, '..', '.gitmodules'), 'utf8').split(/^\[submodule /m).slice(1);
	const paths = modules.filter((part) => !/^\s*update = none\s*$/m.test(part)).map((part) => /^\s*path = (.+?)\s*$/m.exec(part)[1]);
	// other platforms' renderers and interfaces, the HTTPS that the build turns off, and the port's own two
	const elsewhere = ['3rdparty/freevgui', '3rdparty/gl-wes-v2', '3rdparty/gl4es/gl4es', '3rdparty/maintui', '3rdparty/mbedtls/mbedtls', '3rdparty/nanogl', 'wasm/hlsdk-portable', 'wasm/shell'];
	assert.deepEqual(paths.filter((one) => !WEB_SUBMODULES.includes(one) && !elsewhere.includes(one)), []);
});

test('an engine tree that brings mbedTLS is built without it, and one without it is not told of it', () => {
	assert.deepEqual(engineOptions('/tree', (file) => file.replace(/\\/g, '/') === '/tree/3rdparty/mbedtls/wscript'), ['--disable-mbedtls']);
	assert.deepEqual(engineOptions('/tree', () => false), []);
});

// upstream made the software renderer one that has to be asked for: without the option the build has none, and says nothing
test('a tree whose software renderer has to be asked for is told to build it', () => {
	const tree = (chosen) => () => `REFDLLS = [\n\tRefDll('soft', 'Software', ${chosen}, all_renderers = False),\n]\n`;
	assert.deepEqual(engineOptions('/tree', () => false, tree('False')), ['--enable-soft']);
	assert.deepEqual(engineOptions('/tree', () => false, tree('True')), []);
	assert.ok(engineOptions(path.join(wasm, '..')).includes('--enable-soft'), 'this tree');
});

test('the build runs in UTC, so that what it zips does not depend on where it is built, and gives the compiler the date header', () => {
	const env = buildEnv({ env: { PATH: 'x' } }, { tree: '/work/tree', header: 'C:\\work\\build-date.h', flags: '-s USE_SDL=2' });
	assert.equal(env.TZ, 'UTC0');
	assert.equal(env.EMCC_CFLAGS, '-s USE_SDL=2 -Wno-builtin-macro-redefined -include "C:/work/build-date.h"');
	assert.equal(env.PATH, 'x');
	// flags given in the environment are kept, after the build's own
	assert.match(buildEnv({ env: { EMCC_CFLAGS: '-DX=1' } }, { tree: '/w/tree', header: '/w/h.h' }).EMCC_CFLAGS, /include "\/w\/h\.h" -DX=1$/);
	// the link step (emcc) and its optimiser (wasm-opt) start as many threads as there are processors: --jobs holds for them too
	const limited = buildEnv({ env: {} }, { tree: '/work/tree', header: '/work/build-date.h', jobs: 3 });
	assert.deepEqual([limited.EMCC_CORES, limited.BINARYEN_CORES], ['3', '3']);
});

test('the engine\'s script is written with Unix line ends on Windows too, as the published one was', () => {
	const dir = tempFolder('hl-lines-');
	fs.writeFileSync(path.join(dir, 'raw.js'), 'var Xash3D=1;\r\nif(x){}\r\n');
	unixLines(path.join(dir, 'raw.js'));
	assert.equal(fs.readFileSync(path.join(dir, 'raw.js'), 'utf8'), 'var Xash3D=1;\nif(x){}\n');
});

test('the sums of a built folder are lines that pack-web.mjs reads', () => {
	const dir = tempFolder('hl-sums-');
	fs.mkdirSync(path.join(dir, 'valve'));
	fs.writeFileSync(path.join(dir, 'raw.js'), 'a');
	fs.writeFileSync(path.join(dir, 'valve', 'b.pk3'), 'b');
	writeSums(dir);
	const lines = fs.readFileSync(path.join(dir, 'SHA256SUMS'), 'utf8').split('\n').filter(Boolean);
	assert.deepEqual(lines.map((line) => line.slice(66)), ['raw.js', 'valve/b.pk3']);
	for (const line of lines) assert.match(line, /^[0-9a-f]{64}  [^ ]+$/);
});

test('the SDK is the folder EMSDK names, its tools go first on PATH, and a folder with no SDK in it is said', () => {
	const found = sdk({ env: { EMSDK: '/opt/emsdk', PATH: '/usr/bin' }, platform: 'linux', exists: () => true, list: () => ['3.13'], read: () => '"6.0.12"' });
	const parts = found.env.PATH.split(path.delimiter);
	assert.ok(parts[0].includes('emsdk') && parts.includes(path.join('/opt/emsdk', 'upstream', 'emscripten')) && parts.at(-1) === '/usr/bin', found.env.PATH);
	assert.equal(found.env.EM_CONFIG, path.join('/opt/emsdk', '.emscripten'));
	assert.equal(found.version, '6.0.12');
	assert.throws(() => sdk({ env: { EMSDK: '/nowhere' }, platform: 'linux', exists: () => false }), /EMSDK/);
});

test('a game can have patches of its own, applied to its code before it is built', () => {
	assert.deepEqual(gamePatches('bots').map((file) => path.basename(file)), ['bot-unset-sounds.patch']);
	for (const name of ['hlsdk', 'opfor', 'bshift']) assert.deepEqual(gamePatches(name), []);
});

// the bot code played a sound it had never chosen, when a bot of a model with no sounds of its own taunted or was hit; the commit is a fork's, which a checkout has only once it is fetched
test('the bots\' patch applies to the commit that is built, and nothing is played that was not chosen', (t) => {
	const commit = readVersions(fs.readFileSync(path.join(wasm, 'recipe', 'versions.env'), 'utf8')).HLSDK_BOTS_COMMIT;
	const stored = (file) => execFileSync('git', ['-C', path.join(wasm, 'hlsdk-portable'), 'cat-file', 'blob', `${commit}:${file}`], { stdio: ['ignore', 'pipe', 'ignore'] });
	const files = ['dlls/bot/bot.cpp', 'dlls/bot/bot_combat.cpp'];
	const tree = tempFolder('hl-bots-');
	fs.mkdirSync(path.join(tree, 'dlls/bot'), { recursive: true });
	try {
		for (const file of files) fs.writeFileSync(path.join(tree, file), stored(file));
	} catch {
		return t.skip('the fork\'s commit is not fetched here (wasm/recipe/versions.env says how)');
	}
	for (const patch of gamePatches('bots')) execFileSync('git', ['apply', '-p1', patch], { cwd: tree, env: { ...process.env, GIT_CEILING_DIRECTORIES: path.dirname(tree) } });
	for (const file of files) {
		const text = fs.readFileSync(path.join(tree, file), 'utf8');
		assert.match(text, /sound\[0\] = '\\0';/, file);
		assert.match(text, /if ?\(sound\[0\]\)\s+EMIT_SOUND\(/, file);
	}
});

// a see-through picture was drawn in 8 levels of alpha with only the high bits of its colours blended: the soft glows of the menu's title came out as hard, tinted rings
test('the software renderer\'s patches apply in their order to its source, and it blends a picture, and the fill behind a dialog, by their whole alpha in all their colour bits', () => {
	const tree = tempFolder('hl-soft-'), root = path.join(wasm, '..');
	fs.cpSync(path.join(root, 'ref/soft'), path.join(tree, 'ref/soft'), { recursive: true });
	const patches = path.join(wasm, 'recipe/patches');
	for (const patch of patchesToApply(fs.readdirSync(patches)).filter((name) => name.startsWith('ref-soft-'))) execFileSync('git', ['apply', '-p1', path.join(patches, patch)], { cwd: tree, env: { ...process.env, GIT_CEILING_DIRECTORIES: path.dirname(tree) } });
	const draw = fs.readFileSync(path.join(tree, 'ref/soft/r_draw.c'), 'utf8');
	assert.match(draw, /R_DrawPicBlended\( x, y, w, h, height, skip, s1, t1, s2, t2, pic \);/);
	assert.match(draw, /\( pic->alpha8 \|\| \( !pic->alpha_pixels && vid\.alpha < 7 \)\) && vid\.rendermode != kRenderTransAdd/);
	assert.match(draw, /void Draw_FillBlended\( int x, int y, int w, int h, int a \)/);
	assert.match(fs.readFileSync(path.join(tree, 'ref/soft/r_context.c'), 'utf8'), /Draw_FillBlended\( _x \+ vid\.offset2d\[0\], _y \+ vid\.offset2d\[1\], _w, _h, a \)/);
});

// Emscripten 6 throws its own EmscriptenSjLj for a longjmp with nowhere to land, which the page does not know for the end of the game: Quit left a black page and then a double free
test('in the browser the engine ends with an exit, which the page is told of, and not with a longjmp that has nowhere to land', () => {
	const tree = tempFolder('hl-exit-'), root = path.join(wasm, '..');
	fs.mkdirSync(path.join(tree, 'engine/common'), { recursive: true });
	fs.copyFileSync(path.join(root, 'engine/common/host.c'), path.join(tree, 'engine/common/host.c'));
	execFileSync('git', ['apply', '-p1', path.join(wasm, 'recipe/patches/engine-web-exit.patch')], { cwd: tree, env: { ...process.env, GIT_CEILING_DIRECTORIES: path.dirname(tree) } });
	const host = fs.readFileSync(path.join(tree, 'engine/common/host.c'), 'utf8');
	assert.match(host, /void Host_ExitInMain\( void \)\s*\{\s*#if XASH_EMSCRIPTEN[^#]*emscripten_force_exit\( error_on_exit \);\s*#else\s*longjmp\( return_from_main_buf, 1 \);\s*#endif/);
});

// the server announces voice chat as every map starts, and opening a capture device in a browser asks the player for their microphone and shows that the page listens
test('in the browser the microphone is opened when the player first talks, not when a map starts', () => {
	const tree = tempFolder('hl-voice-'), root = path.join(wasm, '..');
	fs.mkdirSync(path.join(tree, 'engine/client/sound'), { recursive: true });
	fs.copyFileSync(path.join(root, 'engine/client/sound/voice.c'), path.join(tree, 'engine/client/sound/voice.c'));
	execFileSync('git', ['apply', '-p1', path.join(wasm, 'recipe/patches/engine-web-microphone.patch')], { cwd: tree, env: { ...process.env, GIT_CEILING_DIRECTORIES: path.dirname(tree) } });
	const voice = fs.readFileSync(path.join(tree, 'engine/client/sound/voice.c'), 'utf8');
	const init = voice.slice(voice.indexOf('qboolean Voice_Init('), voice.indexOf('voice_audio_info_t Voice_GetAudioInfo')), record = voice.slice(voice.indexOf('void Voice_RecordStart( void )'), voice.indexOf('void Voice_Disconnect'));
	assert.match(init, /#if !XASH_EMSCRIPTEN[^#]*voice\.device_opened = VoiceCapture_Init\(\);[^#]*#endif/);
	assert.match(record, /#if XASH_EMSCRIPTEN[^#]*voice\.device_opened = VoiceCapture_Init\(\);[^#]*#endif[\s\S]*VoiceCapture_Activate\( true \)/);
});

// the engine once kept a pointer to the name of a file and told the page the path when it closed it, by when the buffer was someone else's: the page got a level file's name for a save's
test('in the browser the engine keeps its own copy of the name of a file that it can write, and frees it with the file', () => {
	const root = path.join(wasm, '..'), read = (file) => fs.readFileSync(path.join(root, 'filesystem', file), 'utf8').replace(/\r\n/g, '\n');
	const sys = read('sys.c'), io = read('io.c');
	assert.match(sys, /Q_strncpy\( stored, filepath, len \);\s*file->filepath = stored;/);
	assert.doesNotMatch(sys, /file->filepath = filepath;/);
	const close = io.slice(io.indexOf('int FS_Close( file_t *file )'), io.indexOf('int FS_Flush( file_t *file )'));
	assert.match(close, /do_sync\( file->filepath, "write", NULL \);[\s\S]*Mem_Free\( \(void \*\)file->filepath \);[\s\S]*Mem_Free\( file \);/);
});

// the browser layer that the engine comes with runs it in a blocking loop with JSPI, which not every browser has: the port keeps the browser's frame loop
test('in the browser the engine runs by the frame loop of the page, and needs neither JSPI nor Asyncify', () => {
	const root = path.join(wasm, '..'), read = (...parts) => fs.readFileSync(path.join(root, ...parts), 'utf8');
	assert.doesNotMatch(read('engine', 'wscript'), /JSPI|ASYNCIFY/);
	assert.match(read('engine', 'common', 'host.c'), /emscripten_set_main_loop_arg\( Host_MainLoop,/);
	assert.doesNotMatch(read('filesystem', 'io.c'), /EM_ASYNC_JS/);
});

// upstream holds the frames to a limit under vsync too, for a driver that ignores vsync. In a page the browser calls the frames at the display's own rate: the limit skipped frames on a display faster
// than it, and waited for the next in a loop that holds the page, for ever under a clock that stands still
test('in the browser the engine puts no limit of its own on the frames under vsync', () => {
	const tree = tempFolder('hl-vsync-'), root = path.join(wasm, '..');
	fs.mkdirSync(path.join(tree, 'engine/common'), { recursive: true });
	fs.copyFileSync(path.join(root, 'engine/common/host.c'), path.join(tree, 'engine/common/host.c'));
	const patches = path.join(wasm, 'recipe/patches');
	for (const patch of patchesToApply(fs.readdirSync(patches)).filter((name) => fs.readFileSync(path.join(patches, name), 'utf8').includes('+++ b/engine/common/host.c'))) execFileSync('git', ['apply', '-p1', '--include=engine/common/host.c', path.join(patches, patch)], { cwd: tree, env: { ...process.env, GIT_CEILING_DIRECTORIES: path.dirname(tree) } });
	const host = fs.readFileSync(path.join(tree, 'engine/common/host.c'), 'utf8').replace(/\r\n/g, '\n');
	assert.match(host, /#if XASH_EMSCRIPTEN\n(\/\/[^\n]*\n)*#define FPS_UNDER_VSYNC\( limit \) 0\.0\n#else\n#define FPS_UNDER_VSYNC\( limit \) \( limit \)\n#endif/);
	const calc = host.slice(host.indexOf('static double Host_CalcFPS( void )'), host.indexOf('static qboolean Host_Autosleep'));
	assert.match(calc, /fps = gl_vsync\.value \? FPS_UNDER_VSYNC\( MAX_FPS_HARD \) : host_maxfps\.value;/);
	assert.match(calc, /if\( gl_vsync\.value \)\s*fps = FPS_UNDER_VSYNC\( max_fps \);/);
});

// upstream looks for a half-downloaded copy of each file a map lists, in the downloads folder, which walks every search path; for the local server's own files too, from which nothing is ever
// downloaded. In a page each look is a call into JavaScript, and it made a map load a fifth slower
test('the engine looks for no half-downloaded files of its own server', () => {
	const tree = tempFolder('hl-local-'), root = path.join(wasm, '..'), file = 'engine/client/cl_custom.c';
	fs.mkdirSync(path.join(tree, 'engine/client'), { recursive: true });
	fs.copyFileSync(path.join(root, file), path.join(tree, file));
	const patches = path.join(wasm, 'recipe/patches');
	for (const patch of patchesToApply(fs.readdirSync(patches)).filter((name) => fs.readFileSync(path.join(patches, name), 'utf8').includes(`+++ b/${file}`))) execFileSync('git', ['apply', '-p1', `--include=${file}`, path.join(patches, patch)], { cwd: tree, env: { ...process.env, GIT_CEILING_DIRECTORIES: path.dirname(tree) } });
	const source = fs.readFileSync(path.join(tree, file), 'utf8').replace(/\r\n/g, '\n');
	const has = source.slice(source.indexOf('qboolean CL_HasResourceFile('), source.indexOf('qboolean CL_CheckFile('));
	// the local server is answered before the downloads folder is asked about
	assert.match(has, /if\( Host_IsLocalClient\(\s*\) \|\| !COM_IsSafeFileToDownload\( filepath \)\)\s*return FS_FileExists\( filepath, false \);/);
	assert.ok(has.indexOf('Host_IsLocalClient') < has.indexOf('COM_DownloadCachePath'));
});

// a picture that starts left of the screen (a drifting glow of the title, a tile of the background) was drawn as wide as before from what was left of it: stretched sideways
test('the software renderer narrows what starts left of the screen, a picture or a fill, and does not stretch it', () => {
	const tree = tempFolder('hl-clip-'), root = path.join(wasm, '..');
	fs.cpSync(path.join(root, 'ref/soft'), path.join(tree, 'ref/soft'), { recursive: true });
	const patches = path.join(wasm, 'recipe/patches');
	for (const patch of patchesToApply(fs.readdirSync(patches)).filter((name) => name.startsWith('ref-soft-'))) execFileSync('git', ['apply', '-p1', path.join(patches, patch)], { cwd: tree, env: { ...process.env, GIT_CEILING_DIRECTORIES: path.dirname(tree) } });
	const draw = fs.readFileSync(path.join(tree, 'ref/soft/r_draw.c'), 'utf8');
	assert.match(draw, /if\( x < 0 \)\s*\{\s*s1 \+= \( -x \) \* \( s2 - s1 \) \/ w;\s*w \+= x;[^\n]*\s*x = 0;\s*\}/);
	assert.match(draw.slice(draw.indexOf('void Draw_Fill( int x'), draw.indexOf('void Draw_FillBlended')), /if\( x < 0 \)\s*\{\s*w \+= x;\s*x = 0;\s*\}/);
});

// upstream's bounds checks of 2026-12-18 (452a60bd) bound a model's skins by a variable that the software renderer never declares: it does not compile, where it is asked for
test('the software renderer declares the count of a model\'s skins where it bounds them', () => {
	const tree = tempFolder('hl-skins-'), root = path.join(wasm, '..');
	fs.cpSync(path.join(root, 'ref/soft'), path.join(tree, 'ref/soft'), { recursive: true });
	const patches = path.join(wasm, 'recipe/patches');
	for (const patch of patchesToApply(fs.readdirSync(patches)).filter((name) => name.startsWith('ref-soft-'))) execFileSync('git', ['apply', '-p1', path.join(patches, patch)], { cwd: tree, env: { ...process.env, GIT_CEILING_DIRECTORIES: path.dirname(tree) } });
	const studio = fs.readFileSync(path.join(tree, 'ref/soft/r_studio.c'), 'utf8');
	const skin = studio.slice(studio.indexOf('static void R_StudioSetupSkin'), studio.indexOf('R_StudioGetTexture'));
	assert.match(skin, /int numtextures = ptexturehdr->numtextures;/);
});

// both renderers must draw on one canvas for a change between them in a running game: the software one puts its picture there by a draw call, with the context that ref/gl asks for
test('in the browser the software renderer draws through the WebGL context that the other renderer would have asked for', () => {
	const tree = tempFolder('hl-out-'), root = path.join(wasm, '..');
	fs.cpSync(path.join(root, 'ref/soft'), path.join(tree, 'ref/soft'), { recursive: true });
	const patches = path.join(wasm, 'recipe/patches');
	for (const patch of patchesToApply(fs.readdirSync(patches)).filter((name) => name.startsWith('ref-soft-'))) execFileSync('git', ['apply', '-p1', path.join(patches, patch)], { cwd: tree, env: { ...process.env, GIT_CEILING_DIRECTORIES: path.dirname(tree) } });
	const main = fs.readFileSync(path.join(tree, 'ref/soft/r_main.c'), 'utf8'), blit = fs.readFileSync(path.join(tree, 'ref/soft/r_glblit.c'), 'utf8');
	assert.match(main, /#if XASH_EMSCRIPTEN[^#]*glblit = true;[^#]*#endif/);
	assert.match(blit, /REF_GL_DEPTH_SIZE, 24/);
	assert.match(blit, /REF_GL_STENCIL_SIZE, 8/);
	assert.match(blit, /GL_UNPACK_ALIGNMENT, 2/);
	assert.match(blit, /pglDrawArrays\( GL_TRIANGLES, 0, 3 \)/);
	assert.match(blit, /pglDeleteTextures\(/);
});

// a change of renderer in a running game makes every texture again at its number: each renderer tells the page of what it makes for the engine, its libraries and the models, and not of its own
test('each renderer tells of the textures it makes and frees, keeps a number that is kept for one, and can make one at a number', () => {
	const tree = tempFolder('hl-tex-'), root = path.join(wasm, '..');
	for (const part of ['ref/soft', 'ref/gl', 'engine']) fs.cpSync(path.join(root, part), path.join(tree, part), { recursive: true });
	const patches = path.join(wasm, 'recipe/patches');
	const env = { ...process.env, GIT_CEILING_DIRECTORIES: path.dirname(tree) };
	for (const patch of patchesToApply(fs.readdirSync(patches)).filter((name) => /^(engine|ref-soft|ref-webgl)-/.test(name))) execFileSync('git', ['apply', '-p1', '--include=ref/soft/*', '--include=ref/gl/*', '--include=engine/*', path.join(patches, patch)], { cwd: tree, env });
	const read = (file) => fs.readFileSync(path.join(tree, file), 'utf8');
	assert.match(read('engine/ref_api.h'), /#define REF_API_VERSION 21\b/);
	const body = (source, start) => source.slice(source.indexOf(start), source.indexOf('\n}\n', source.indexOf(start)));
	for (const file of ['ref/gl/gl_image.c', 'ref/soft/r_image.c']) {
		const source = read(file);
		for (const entry of ['GL_LoadTexture( const char *name, const byte *buf', 'GL_LoadTextureFromBuffer( const char *name, rgbdata_t *pic']) assert.match(body(source, entry), /GL_ReportTexture\(/, `${file}: ${entry}`);
		assert.match(body(source, 'GL_DeleteTexture( '), /R_TextureFreed\(/, `${file}: freed`);
		assert.match(body(source, 'GL_AllocTexture( const char *name'), /R_SlotReserved\(/, `${file}: the numbers kept`);
		assert.match(source, /int GL_MakeTextureAt\( int texnum, const char \*name, int flags, rgbdata_t \*pic \)|int GAME_EXPORT GL_MakeTextureAt\( int texnum, const char \*name, int flags, rgbdata_t \*pic \)/, `${file}: made at a number`);
		assert.match(body(source, 'static void GL_NoteBuiltin( '), /REF_DEFAULT_TEXTURE[\s\S]*REF_PARTICLE_TEXTURE[\s\S]*REF_WHITE_TEXTURE[\s\S]*REF_GRAY_TEXTURE[\s\S]*REF_BLACK_TEXTURE/, `${file}: the built-in pictures`);
		assert.match(body(source, 'static void GL_ReportTexture( '), /"\*lightmap"[^;]*"\*dlight"[^;]*\)\)\s*gEngfuncs\.R_TextureMade\(/, `${file}: the renderer's own are not told of`);
	}
});
// the record stays while the renderer that is being unloaded frees what it has, and the page hears of each texture with what another renderer needs to make it
test('the engine passes the page each texture and keeps quiet while a renderer is unloaded', () => {
	const patch = fs.readFileSync(path.join(wasm, 'recipe/patches/engine-swap-textures.patch'), 'utf8').replaceAll('\r\n', '\n');
	assert.match(patch, /\+\s*r_unloading = true;\n[+ ]\s*ref\.dllFuncs\.R_Shutdown\(\);\n\+\s*r_unloading = false;/);
	assert.match(patch, /\+\s*if\( !r_unloading \)\n\+\s*EM_ASM\( \{ Module\.callbacks\?\.textureFreed/);
	for (const field of ['num', 'name', 'flags', 'width', 'height', 'type', 'picFlags', 'pixels', 'palette', 'depth', 'mips', 'encode', 'fog']) assert.match(patch, new RegExp(`[\\s{,]${field}: `), field);
});

// a change of renderer in a running game: the engine does it between two of the client's frames, not while a map loads, on the window it has, and the map is set up again as at its start
test('the engine changes its renderer between two client frames, keeping the window, the models and the server', () => {
	const tree = tempFolder('hl-swap-'), root = path.join(wasm, '..');
	for (const part of ['ref/soft', 'ref/gl', 'ref/common', 'engine']) fs.cpSync(path.join(root, part), path.join(tree, part), { recursive: true });
	const patches = path.join(wasm, 'recipe/patches'), env = { ...process.env, GIT_CEILING_DIRECTORIES: path.dirname(tree) };
	for (const patch of patchesToApply(fs.readdirSync(patches)).filter((name) => /^(engine|ref)-/.test(name))) execFileSync('git', ['apply', '-p1', '--include=ref/soft/*', '--include=ref/gl/*', '--include=ref/common/*', '--include=engine/*', path.join(patches, patch)], { cwd: tree, env });
	const read = (file) => fs.readFileSync(path.join(tree, file), 'utf8').replaceAll('\r\n', '\n');
	const body = (source, start) => { const at = source.indexOf(start); assert.ok(at >= 0, `no ${start}`); return source.slice(at, source.indexOf('\n}\n', at)); };
	const common = read('engine/client/dll_int/ref_common.c'), video = read('engine/platform/sdl2/vid_sdl2.c');

	// page_renderer queues a renderer the engine knows, and the queue is emptied at the start of a client frame, but not while a map loads or changes
	assert.match(body(common, 'static void R_PageRenderer_f( void )'), /R_QueueRenderer\( Cmd_Argv\( 1 \)\);/);
	assert.match(body(common, 'void R_ApplyRenderer( void )'), /nextstate != STATE_RUNFRAME[\s\S]*cls\.changelevel[\s\S]*R_ChangeRenderer\([\s\S]*rendererChanged/);
	assert.match(body(read('engine/client/cl_main.c'), 'void Host_ClientFrame( void )'), /R_ApplyRenderer\(\);/);

	// the change: decals and the map's data first, the other library on the same window, every texture again, the map set up again; never Mod_FreeAll
	// ref/soft draws at most 1920 by 1200 (its tables, and its 12.20 fixed point across the screen): in a larger window it draws a whole fraction of the size, and the output stretches that over the window
	const fit = body(read('ref/soft/r_glblit.c'), 'void R_FitWindow( int *width, int *height )');
	assert.match(fit, /out_window_width = \*width;\s+out_window_height = \*height;[\s\S]*while\( \*width \/ divisor > MAXWIDTH \|\| \*height \/ divisor > MAXHEIGHT \)\s+divisor\+\+;\s+\*width \/= divisor;\s+\*height \/= divisor;/);
	assert.match(body(read('ref/soft/r_glblit.c'), 'static void R_Unlock_Canvas( void )'), /pglViewport\( 0, 0, out_window_width, out_window_height \);/);
	assert.match(read('ref/soft/r_context.c'), /R_DropMapData,\n\s*R_FitWindow,\n\};/);
	assert.match(body(read('engine/client/vid_common.c'), 'void VID_SetDisplayTransform( int *render_w, int *render_h )'), /if\( ref\.dllFuncs\.R_FitWindow \)\s+ref\.dllFuncs\.R_FitWindow\( render_w, render_h \);/);
	// the size changes with the renderer then: the client and the menu are told once the new one has every texture, not while it starts
	assert.match(body(read('engine/client/vid_common.c'), 'void R_SaveVideoMode('), /if\( !vid_keep_window \)\s+SCR_VidInit\(\);/);
	assert.doesNotMatch(body(common, 'void R_ApplyRenderer( void )'), /too-large|1920/);
	const change = body(common, 'static qboolean R_ChangeRenderer( ');
	assert.match(change, /R_SwapRenderer\([\s\S]*if\( refState\.width != drawn\.width \|\| refState\.height != drawn\.height \)\s+SCR_VidInit\(\);[\s\S]*R_SetUpMapAgain\(/);
	assert.match(change, /R_CreateDecalList\([\s\S]*R_DropMapData\(\)[\s\S]*vid_keep_window = true;[\s\S]*R_SwapRenderer\([\s\S]*vid_keep_window = false;[\s\S]*CL_InitStudioAPI\(\);[\s\S]*R_InitRenderAPI\(\);[\s\S]*R_SetUpMapAgain\(/);
	const swap = body(common, 'static qboolean R_SwapRenderer( ');
	assert.match(swap, /R_UnloadProgs\(\);[\s\S]*refState = kept;[\s\S]*R_LoadProgs\([\s\S]*R_ReplayTextures\(\);/);
	assert.match(body(common, 'static void R_ReplayTextures( void )'), /GL_MakeTextureAt\(/);
	assert.match(body(common, 'static void R_SetUpMapAgain( '), /GL_SubdivideSurface\([\s\S]*R_SetupSky\([\s\S]*R_NewMap\(\);[\s\S]*Mod_LoadDetailTextures\([\s\S]*R_DecalShoot\(/);
	for (const part of [change, swap]) assert.doesNotMatch(part, /Mod_FreeAll|R_Shutdown\(\)/);
	// what the engine tells a renderer once, the new one is told again, and marks of what was visible do not outlive the renderer that made them
	assert.match(change, /R_ProcessEntData\( true, clgame\.entities, clgame\.maxEntities \);/);
	// clearing the player colours frees their table too, which the engine makes only with the entities: a later remap would write through nothing
	// (made again whenever it was there, with or without entities: the engine would not make it again for a table it believes it has)
	assert.match(change, /table = clgame\.remap_info != NULL;[^;]*?CL_ClearAllRemaps\(\);[^;]*?if\( table \)\s+clgame\.remap_info = [^;]*Mem_Calloc\(/);
	assert.match(body(common, 'static void R_SetUpMapAgain( '), /nodes\[[^\]]*\]\.visframe = 0;[\s\S]*leafs\[[^\]]*\]\.visframe = 0;[\s\S]*R_NewMap\(\);/);
	assert.match(body(read('ref/soft/r_main.c'), 'void GAME_EXPORT R_NewMap( void )'), /r_oldviewcluster = -1;/);
	// the library stays loaded after a renderer is unloaded: its settings must not keep pointing at the freed text, or the next start reads freed memory
	assert.match(body(read('engine/common/cvar.c'), 'static int Cvar_UnlinkVar('), /freestring\( var->string \);[\s\S]*?if\( FBitSet\( var->flags, FCVAR_REFDLL \) && FBitSet\( var->flags, FCVAR_EXTENDED \)\)\s+var->string = var->def_string;/);
	// and a change unlinks the renderer's own settings only: the engine's video settings share the other flags, and nothing would register them again
	assert.match(body(common, 'static void R_UnloadProgs( void )'), /Cvar_Unlink\( r_changing \? FCVAR_REFDLL : FCVAR_RENDERINFO \| FCVAR_GLCONFIG \| FCVAR_REFDLL \);/);
	// its settings file runs as it starts, and nothing that waits in the command buffer runs with it
	assert.match(change, /Cbuf_Hold\([\s\S]*R_SwapRenderer\([\s\S]*Cbuf_Release\(/);
	assert.match(body(read('engine/common/cmd.c'), 'char *Cbuf_Hold('), /cmd_text\.cursize = 0;[\s\S]*cmd_wait = 0;/);
	// a paused game hands a renderer no entities and no light styles in its frames: once, for the one that took over, or it draws the map black and empty
	assert.match(body(common, 'static void R_SetUpMapAgain( '), /R_NewMap\(\);[\s\S]*if\( cl\.paused \)\s*\{\s*cl\.paused = false;\s*CL_EmitEntities\(\);\s*cl\.paused = true;/);
	assert.match(body(common, 'static qboolean R_LoadProgs( const char *name )'), /if\( !r_changing \)\s+R_CreateBuiltinTextures\(\);/);

	// the window and its context are made once
	assert.match(body(video, 'void R_Free_Video( void )'), /if\( vid_keep_window \)\s*\{\s*ref\.dllFuncs\.GL_ClearExtensions\(\);\s*return;/);
	assert.match(body(video, 'qboolean R_Init_Video( ref_graphic_apis_t type )'), /if\( vid_keep_window[^)]*\)[\s\S]*?GL_InitExtensions\(\);[\s\S]*?return true;/);

	// each renderer can drop what it hangs on the map, and leaves nothing behind that a second start would make twice or find stale
	for (const file of ['ref/soft/r_context.c', 'ref/gl/gl_context.c']) assert.match(read(file), /GL_MakeTextureAt,\n\s*R_DropMapData,/, file);
	assert.match(read('ref/gl/gl_context.c'), /R_DropMapData,\n\};/, 'ref/gl draws a window of any size');
	assert.match(body(read('ref/soft/r_main.c'), 'void GAME_EXPORT R_Shutdown( void )'), /R_FreeBlit\(\);[\s\S]*D_ForgetCaches\(\);[\s\S]*Mem_FreePool\( &r_temppool \);[\s\S]*memset\( &vid, 0[\s\S]*memset\( &tr, 0/);
	assert.match(body(read('ref/gl/gl_opengl.c'), 'void R_Shutdown( void )'), /memset\( &tr, 0[\s\S]*memset\( &RI, 0/);
	// a picture that is made again from its file is read with the same flags as the first time (a decal's see-through background comes from one)
	assert.match(body(read('engine/common/imagelib/img_main.c'), 'static MALLOC_LIKE( FS_FreeImage, 1 ) rgbdata_t *ImagePack('), /image\.used_flags = image\.force_flags;[\s\S]*image\.force_flags = 0;/);
	assert.match(body(common, 'static void R_TextureMade('), /force: \$15[\s\S]*pic \? 0 : image\.used_flags \);/);
	assert.match(body(common, 'static void R_ReplayTextures( void )'), /Image_SetForceFlags\( info\[12\] \);[\s\S]*GL_MakeTextureAt\([\s\S]*Image_ClearForceFlags\(\);/);
	// the walls that are tiled at random follow the clock, as in the original, and look the same after a change: the engine keeps the first renderer's table for the next one
	const tiles = body(read('ref/common/ref_context.c'), 'void GL_InitRandomTable( void )');
	assert.match(tiles, /COM_RandomLong\([\s\S]*COM_SetRandomSeed\( 0 \);[\s\S]*R_KeepRandomTable\( &rtable\[0\]\[0\], MOD_FRAMES \* MOD_FRAMES \);/);
	assert.doesNotMatch(tiles, /COM_SetRandomSeed\( 255 \)/);
	assert.match(body(common, 'static void R_KeepRandomTable('), /if\( have \)\s+memcpy\( table, kept, sizeof\( kept \)\);[\s\S]*memcpy\( kept, table, sizeof\( kept \)\);\s+have = true;/);

	// the buffer that pictures are resampled in is in the renderer's pool, which its shutdown frees: a later start of the library must not take it for its own
	const resample = read('ref/common/ref_image.c');
	assert.match(resample, /^static byte\s*\*scaledImage;/m);
	assert.match(body(resample, 'void GL_ForgetScaled( void )'), /scaledImage = NULL;/);
	assert.match(body(read('ref/soft/r_main.c'), 'void GAME_EXPORT R_Shutdown( void )'), /GL_ForgetScaled\(\);[\s\S]*Mem_FreePool\( &r_temppool \);/);
	assert.match(body(read('ref/gl/gl_opengl.c'), 'void R_Shutdown( void )'), /GL_ForgetScaled\(\);/);

	const shim = read('ref/gl/gl2_shim/gl2_shim.c');
	assert.doesNotMatch(shim, /r_temppool/);
	assert.match(body(shim, 'int GL2_ShimInit( void )'), /if\( gl2wrap_init \)\s*\{[\s\S]*GL2_ShimInstall\(\);[\s\S]*gl2wrap\.cur_prog = NULL;/);
});
