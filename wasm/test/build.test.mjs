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

test('an engine tree that brings mbedTLS is built without it, and one without it is not told of it', () => {
	assert.deepEqual(engineOptions('/tree', (file) => file.replace(/\\/g, '/') === '/tree/3rdparty/mbedtls/wscript'), ['--disable-mbedtls']);
	assert.deepEqual(engineOptions('/tree', () => false), []);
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
	assert.match(fs.readFileSync(path.join(tree, 'ref/soft/r_context.c'), 'utf8'), /Draw_FillBlended\( _x, _y, _w, _h, a \)/);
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
