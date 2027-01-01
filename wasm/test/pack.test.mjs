import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ENGINE_FILES, engineVersion, pack, pageFiles } from '../pack-web.mjs';
import { ENGINE_EXTRAS } from '../web/games.js';
import { createServer } from '../serve.mjs';
import { tempFolder } from './temp-fixture.mjs';

const wasm = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sha = (data) => crypto.createHash('sha256').update(data).digest('hex');
const temp = () => tempFolder('hl-pack-');

// a stand-in for a build folder: the same file names, tiny contents, and a SHA256SUMS in its format
function fakeFolder(files, content) {
	const dir = temp(), sums = [];
	for (const { from } of files) {
		fs.mkdirSync(path.dirname(path.join(dir, from)), { recursive: true });
		fs.writeFileSync(path.join(dir, from), content(from));
		sums.push(`${sha(content(from))} *./${from}`);
	}
	fs.writeFileSync(path.join(dir, 'SHA256SUMS'), sums.join('\n') + '\n');
	return dir;
}

// the engine built here (with its fonts and menu pictures), and the game libraries built here (wasm/build.mjs)
const fakeHlsdk = () => fakeFolder(ENGINE_FILES.filter((f) => f.hlsdk), (from) => `hlsdk ${from}`);
const fakeOpfor = () => fakeFolder(ENGINE_FILES.filter((f) => f.opfor), (from) => `opfor ${from}`);
const fakeBshift = () => fakeFolder(ENGINE_FILES.filter((f) => f.bshift), (from) => `bshift ${from}`);
const fakeBots = () => fakeFolder(ENGINE_FILES.filter((f) => f.bots), (from) => `bots ${from}`);
const engineFilesOfBuild = ENGINE_FILES.filter((f) => !f.hlsdk && !f.opfor && !f.bshift && !f.bots);
const fakeRebuilt = () => fakeFolder(engineFilesOfBuild, (from) => `rebuilt ${from}`);
// a stand-in for the shell's web/ folder: an entry, its style sheet and nothing else
function fakeShell() {
	const dir = temp();
	fs.writeFileSync(path.join(dir, 'canvas-shell.js'), 'export const shell = 1;\n');
	fs.writeFileSync(path.join(dir, 'style.css'), 'body {}\n');
	return dir;
}
const build = () => ({ rebuilt: fakeRebuilt(), hlsdk: fakeHlsdk(), opfor: fakeOpfor(), bshift: fakeBshift(), bots: fakeBots(), shell: fakeShell() });

const filesUnder = (dir) => fs.readdirSync(dir, { recursive: true, withFileTypes: true })
	.filter((e) => e.isFile())
	.map((e) => path.relative(dir, path.join(e.parentPath, e.name)).replace(/\\/g, '/'))
	.sort();

test('the pack puts the page, the engine and the game libraries into the output', () => {
	const out = path.join(temp(), 'docs'), report = path.join(temp(), 'published-files.md');
	pack({ ...build(), out, report });
	const files = filesUnder(out);
	for (const expected of ['index.html', 'app.js', 'sw.js', 'images/bg.png', '.nojekyll', 'xash3d/raw.js', 'xash3d/xash.wasm', 'xash3d/libmenu.wasm', 'xash3d/valve/extras.pk3', 'hlsdk/dlls/hl_emscripten_wasm32.wasm', 'hlsdk/cl_dlls/client_emscripten_wasm32.wasm']) {
		assert.ok(files.includes(expected), expected);
	}
	assert.match(fs.readFileSync(path.join(out, '.gitattributes'), 'utf8'), /\* -text/);
});

test('published-files lists every file in the output with its checksum', () => {
	const out = path.join(temp(), 'docs'), report = path.join(temp(), 'published-files.md');
	pack({ ...build(), out, report });
	const text = fs.readFileSync(report, 'utf8');
	for (const file of filesUnder(out)) {
		const row = text.split('\n').find((line) => line.startsWith(`| \`${file}\` |`));
		assert.ok(row, `no row for ${file}`);
		assert.ok(row.includes(sha(fs.readFileSync(path.join(out, file)))), `checksum of ${file}`);
	}
});

// the owner's choice: the lineage documents leave the Raptor port out
test('neither the lineage page nor the published list mentions the Raptor port', () => {
	const out = path.join(temp(), 'docs'), report = path.join(temp(), 'published-files.md');
	pack({ ...build(), out, report });
	assert.doesNotMatch(fs.readFileSync(report, 'utf8'), /raptor/i);
	assert.doesNotMatch(fs.readFileSync(path.join(wasm, 'docs', 'half-life-family.html'), 'utf8'), /raptor/i);
});

test('the engine, its libraries, fonts and menu pictures come from the engine built here, and the game libraries from their own builds', () => {
	const out = path.join(temp(), 'docs'), report = path.join(temp(), 'published-files.md');
	pack({ ...build(), out, report });
	assert.equal(fs.readFileSync(path.join(out, 'xash3d/xash.wasm'), 'utf8'), 'rebuilt xash.wasm');
	assert.equal(fs.readFileSync(path.join(out, 'xash3d/raw.js'), 'utf8'), 'rebuilt raw.js');
	assert.equal(fs.readFileSync(path.join(out, 'xash3d/libmenu.wasm'), 'utf8'), 'rebuilt libmenu.wasm');
	assert.equal(fs.readFileSync(path.join(out, 'xash3d/libref_webgl2.wasm'), 'utf8'), 'rebuilt libref_webgl2.wasm');
	assert.equal(fs.readFileSync(path.join(out, 'xash3d/filesystem_stdio.wasm'), 'utf8'), 'rebuilt filesystem_stdio.wasm');
	assert.equal(fs.readFileSync(path.join(out, 'hlsdk/dlls/hl_emscripten_wasm32.wasm'), 'utf8'), 'hlsdk valve/dlls/hl_emscripten_wasm32.wasm');
	assert.equal(fs.readFileSync(path.join(out, 'xash3d/valve/extras.pk3'), 'utf8'), 'rebuilt valve/extras.pk3');
	const rows = fs.readFileSync(report, 'utf8').split('\n');
	assert.match(rows.find((line) => line.startsWith('| `xash3d/xash.wasm` |')), /sound smoothing/);
	assert.match(rows.find((line) => line.startsWith('| `xash3d/xash.wasm` |')), /engine-web-exit\.patch/);
	assert.match(rows.find((line) => line.startsWith('| `xash3d/xash.wasm` |')), /engine-web-microphone\.patch/);
	assert.match(rows.find((line) => line.startsWith('| `xash3d/xash.wasm` |')), /c4107169[^|]*207430fc/);          // (the engine's commit and the browser layer's)
	assert.match(rows.find((line) => line.startsWith('| `xash3d/xash.wasm` |')), /engine-endian-define\.patch/);
	assert.match(rows.find((line) => line.startsWith('| `xash3d/valve/extras.pk3` |')), /xash-extras f1d05ec1/);
	for (const line of rows) assert.doesNotMatch(line, /f85aa0c8|1\.2\.2/);
	assert.match(rows.find((line) => line.startsWith('| `xash3d/xash.wasm` |')), /functions to read a cvar and its text/);
	assert.match(rows.find((line) => line.startsWith('| `xash3d/xash.wasm` |')), /engine-glconfig-write\.patch/);
	assert.match(rows.find((line) => line.startsWith('| `xash3d/xash.wasm` |')), /engine-console-quiet\.patch/);
	const renderer = rows.find((line) => line.startsWith('| `xash3d/libref_webgl2.wasm` |'));
	assert.match(renderer, /ref-webgl-vbo-overbright\.patch/);
	assert.match(renderer, /ref-webgl-vbo-page-fixes\.patch/);
	assert.match(renderer, /ref-webgl-vbo-default\.patch/);
	assert.match(rows.find((line) => line.startsWith('| `xash3d/libref_soft.wasm` |')), /ref-soft-picture-alpha\.patch/);
	assert.match(rows.find((line) => line.startsWith('| `xash3d/libref_soft.wasm` |')), /ref-soft-picture-clip\.patch/);
	assert.match(rows.find((line) => line.startsWith('| `xash3d/libref_soft.wasm` |')), /ref-soft-gl-output\.patch/);
	assert.match(rows.find((line) => line.startsWith('| `xash3d/libref_soft.wasm` |')), /ref-soft-studio-skin-count\.patch/);
	assert.match(rows.find((line) => line.startsWith('| `xash3d/xash.wasm` |')), /engine-swap-textures\.patch/);
	assert.match(rows.find((line) => line.startsWith('| `xash3d/libref_soft.wasm` |')), /ref-soft-swap-textures\.patch/);
	assert.match(renderer, /ref-webgl-swap-textures\.patch/);
	assert.match(rows.find((line) => line.startsWith('| `xash3d/xash.wasm` |')), /engine-window-kept\.patch/);
	assert.match(rows.find((line) => line.startsWith('| `xash3d/libref_soft.wasm` |')), /ref-soft-window-kept\.patch/);
	assert.match(renderer, /ref-webgl-window-kept\.patch/);
	for (const row of [renderer, rows.find((line) => line.startsWith('| `xash3d/libref_soft.wasm` |'))]) assert.match(row, /ref-common-window-kept\.patch/);
	const menu = rows.find((line) => line.startsWith('| `xash3d/libmenu.wasm` |'));
	assert.match(menu, /mainui-video-options-webgl\.patch/);
	assert.match(menu, /mainui-font-blur\.patch/);
	assert.match(menu, /mainui-button-art\.patch/);
	assert.match(menu, /mainui-menu-text\.patch/);
	assert.match(menu, /mainui-title-switch\.patch/);
	assert.match(menu, /mainui-underline-heading\.patch/);
	assert.match(menu, /mainui-no-previews\.patch/);
	assert.match(menu, /mainui-no-update\.patch/);
	assert.match(menu, /mainui-font-cell-bottom\.patch/);
	assert.match(menu, /mainui-emscripten-build\.patch/);
	assert.match(menu, /a247761a/);
	assert.doesNotMatch(menu, /sound smoothing/);
	// all of the engine's build is made for speed
	for (const row of [rows.find((line) => line.startsWith('| `xash3d/xash.wasm` |')), renderer, menu]) assert.match(row, /engine-optimize-speed\.patch/);
});

test('the Opposing Force libraries come from their own build, and a changed one stops the pack', () => {
	const builds = build(), out = path.join(temp(), 'docs');
	pack({ ...builds, out, report: path.join(temp(), 'r.md') });
	for (const file of ['hlsdk/gearbox/dlls/opfor_emscripten_wasm32.wasm', 'hlsdk/gearbox/cl_dlls/client_emscripten_wasm32.wasm']) assert.match(fs.readFileSync(path.join(out, file), 'utf8'), /^opfor gearbox\//, file);
	fs.writeFileSync(path.join(builds.opfor, 'gearbox/dlls/opfor_emscripten_wasm32.wasm'), 'tampered');
	assert.throws(() => pack({ ...builds, out, report: path.join(temp(), 'r.md') }), /opfor_emscripten_wasm32\.wasm does not match/);
});

test('the Blue Shift libraries come from their own build, and a changed one stops the pack', () => {
	const builds = build(), out = path.join(temp(), 'docs'), report = path.join(temp(), 'r.md');
	pack({ ...builds, out, report });
	for (const file of ['hlsdk/bshift/dlls/bshift_emscripten_wasm32.wasm', 'hlsdk/bshift/cl_dlls/client_emscripten_wasm32.wasm']) assert.match(fs.readFileSync(path.join(out, file), 'utf8'), /^bshift bshift\//, file);
	assert.match(fs.readFileSync(report, 'utf8').split('\n').find((line) => line.startsWith('| `hlsdk/bshift/dlls/')), /branch bshift at 8cffc250/);
	fs.writeFileSync(path.join(builds.bshift, 'bshift/dlls/bshift_emscripten_wasm32.wasm'), 'tampered');
	assert.throws(() => pack({ ...builds, out, report }), /bshift_emscripten_wasm32\.wasm does not match/);
});

test('the menu\'s pictures of the entries are listed as taken from the games, not as the old page\'s', () => {
	const out = path.join(temp(), 'docs'), report = path.join(temp(), 'published-files.md');
	pack({ ...build(), out, report });
	const row = (file) => fs.readFileSync(report, 'utf8').split('\n').find((line) => line.startsWith(`| \`${file}\` |`));
	assert.match(row('images/entries/hc.jpg'), /a picture taken from the game/);
	assert.match(row('images/bg.png'), /old Emupedia page/);
});

test('the server library with bots comes from its own build, beside the game libraries that Deathmatch shares with Half-Life', () => {
	const builds = build(), out = path.join(temp(), 'docs'), report = path.join(temp(), 'r.md');
	pack({ ...builds, out, report });
	assert.equal(fs.readFileSync(path.join(out, 'hlsdk/bots/dlls/bot_emscripten_wasm32.wasm'), 'utf8'), 'bots valve/dlls/bot_emscripten_wasm32.wasm');
	assert.match(fs.readFileSync(report, 'utf8').split('\n').find((line) => line.startsWith('| `hlsdk/bots/')), /emscripten-bots at 2a77b4b1.*game-patches\/bots/);
	fs.writeFileSync(path.join(builds.bots, 'valve/dlls/bot_emscripten_wasm32.wasm'), 'tampered');
	assert.throws(() => pack({ ...builds, out, report }), /bot_emscripten_wasm32\.wasm does not match/);
});

test('a changed binary stops the pack and leaves the output alone', () => {
	const out = temp();
	fs.writeFileSync(path.join(out, 'keep.txt'), 'old site');
	fs.writeFileSync(path.join(out, '.nojekyll'), '');

	const fonts = build();
	fs.writeFileSync(path.join(fonts.rebuilt, 'valve/extras.pk3'), 'tampered');
	assert.throws(() => pack({ ...fonts, out, report: path.join(temp(), 'r.md') }), /extras\.pk3 does not match/);

	const game = build();
	fs.writeFileSync(path.join(game.hlsdk, 'valve/dlls/hl_emscripten_wasm32.wasm'), 'tampered');
	assert.throws(() => pack({ ...game, out, report: path.join(temp(), 'r.md') }), /hl_emscripten_wasm32\.wasm does not match/);

	const rebuilt = build();
	fs.writeFileSync(path.join(rebuilt.rebuilt, 'xash.wasm'), 'tampered');
	assert.throws(() => pack({ ...rebuilt, out, report: path.join(temp(), 'r.md') }), /xash\.wasm does not match/);

	const menu = build();
	fs.writeFileSync(path.join(menu.rebuilt, 'libmenu.wasm'), 'tampered');
	assert.throws(() => pack({ ...menu, out, report: path.join(temp(), 'r.md') }), /libmenu\.wasm does not match/);
	assert.deepEqual(filesUnder(out), ['.nojekyll', 'keep.txt']);
});

test('a missing rebuilt engine stops the pack', () => {
	const missing = path.join(temp(), 'nothing');
	assert.throws(() => pack({ rebuilt: missing, out: path.join(temp(), 'docs'), report: path.join(temp(), 'r.md') }), /SHA256SUMS|ENOENT/);
});

test('it refuses to empty the repository or the sources', () => {
	const builds = build(), report = path.join(temp(), 'r.md');
	for (const out of [path.resolve(wasm, '..'), wasm, path.join(wasm, 'web'), path.resolve(wasm, '../..')]) {
		assert.throws(() => pack({ ...builds, out, report }), /refusing to empty/, out);
	}
	assert.ok(fs.existsSync(path.join(wasm, 'web', 'index.html')));
});

// asks for a raw path: fetch() would tidy away the dots before sending
const status = (port, rawPath) => new Promise((resolve, reject) => {
	http.get({ host: '127.0.0.1', port, path: rawPath }, (res) => { res.resume(); resolve(res.statusCode); }).on('error', reject);
});

test('the local server serves the site and the data, and nothing outside them', async () => {
	const root = temp(), docs = path.join(root, 'docs'), data = path.join(root, 'data');
	fs.mkdirSync(docs);
	fs.mkdirSync(data);
	fs.writeFileSync(path.join(docs, 'index.html'), 'page');
	fs.writeFileSync(path.join(data, 'hc.zip'), 'zip');
	fs.writeFileSync(path.join(root, 'secret.txt'), 'no');
	const server = createServer({ docs, data });
	await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
	const { port } = server.address();

	try {
		assert.equal(await status(port, '/emupedia-game-half-life1/'), 200);
		assert.equal(await status(port, '/emupedia-data-halflife1/hc.zip'), 200);
		for (const bad of ['/emupedia-game-half-life1/../secret.txt', '/emupedia-game-half-life1/%2e%2e/secret.txt', '/emupedia-data-halflife1/..%2fsecret.txt', '/emupedia-data-halflife1/..%5csecret.txt', '/secret.txt']) {
			assert.equal(await status(port, bad), 404, bad);
		}
	} finally {
		server.close();
	}
});

test('the local server gives a picture the type that the browser needs to draw it (an SVG key picture of How to play as anything else is a broken image)', async () => {
	const root = temp(), docs = path.join(root, 'docs'), data = path.join(root, 'data');
	fs.mkdirSync(docs);
	fs.mkdirSync(data);
	fs.writeFileSync(path.join(docs, 'W.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
	fs.writeFileSync(path.join(docs, 'logo.png'), 'png');
	fs.writeFileSync(path.join(docs, 'menu.ttf'), 'ttf');
	const server = createServer({ docs, data });
	await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
	const { port } = server.address();
	const type = (file) => new Promise((resolve, reject) => {
		http.get({ host: '127.0.0.1', port, path: `/emupedia-game-half-life1/${file}` }, (res) => { res.resume(); resolve(res.headers['content-type']); }).on('error', reject);
	});
	try {
		assert.equal(await type('W.svg'), 'image/svg+xml');
		assert.equal(await type('logo.png'), 'image/png');
		assert.equal(await type('menu.ttf'), 'font/ttf');                                  // (the menu's font: the page asks for it as a font)
	} finally {
		server.close();
	}
});

test('it only replaces a folder it wrote before', () => {
	const builds = build(), report = path.join(temp(), 'r.md'), other = temp();
	fs.writeFileSync(path.join(other, 'keep.txt'), 'not a site');
	assert.throws(() => pack({ ...builds, out: other, report }), /refusing to empty/);
	assert.deepEqual(filesUnder(other), ['keep.txt']);

	const out = path.join(temp(), 'docs');
	pack({ ...builds, out, report });
	pack({ ...builds, out, report });
	assert.ok(filesUnder(out).includes('index.html'));
});

test('the published extras.pk3 is the size the page asks for', () => {
	assert.equal(fs.statSync(path.resolve(wasm, '../docs', ENGINE_EXTRAS.url)).size, ENGINE_EXTRAS.bytes);
	assert.equal(sha(fs.readFileSync(path.resolve(wasm, '../docs', ENGINE_EXTRAS.url))), ENGINE_EXTRAS.sha256);
});

// ---- versions: a deploy must not hand a visitor files of two publishes (the CDN keeps .js for 10 minutes, and .wasm and the page not at all)
const packed = (builds) => {
	const out = path.join(temp(), 'docs');
	pack({ ...builds, out, report: path.join(temp(), 'r.md') });
	return out;
};
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const importMap = (html) => JSON.parse(/<script type="importmap">([^<]*)<\/script>/.exec(html)[1]).imports;

test('the pack writes the version of the engine and of the whole site, and another engine has another', () => {
	const builds = build();
	const first = readJson(path.join(packed(builds), 'version.json'));
	assert.match(first.engine, /^[0-9a-f]{12}$/);
	assert.match(first.site, /^[0-9a-f]{12}$/);
	// the sizes of the engine's files, for the page's bar: it knows the whole before it fetches any of them
	assert.deepEqual(first.files, Object.fromEntries(ENGINE_FILES.map((f) => [f.to, fs.statSync(path.join(packed(builds), f.to)).size])));
	assert.deepEqual(readJson(path.join(packed(builds), 'version.json')), first, 'the same sources publish the same versions');

	fs.appendFileSync(path.join(builds.shell, 'canvas-shell.js'), '// changed\n');
	const scripts = readJson(path.join(packed(builds), 'version.json'));
	assert.equal(scripts.engine, first.engine);
	assert.notEqual(scripts.site, first.site);

	const other = readJson(path.join(packed({ ...builds, rebuilt: fakeFolder(engineFilesOfBuild, (from) => `another ${from}`) }), 'version.json'));
	assert.notEqual(other.engine, first.engine);
});

test('the published page asks for each of its scripts and style sheets under their version, imports as well as tags', () => {
	const out = packed(build());
	const html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
	const v = /<script type="module" src="app\.js\?v=([0-9a-f]{12})"><\/script>/.exec(html)?.[1];
	assert.ok(v, 'the entry script carries the version');
	for (const sheet of ['style.css', 'shell/style.css']) assert.ok(html.includes(`<link rel="stylesheet" href="${sheet}?v=${v}">`), sheet);
	const map = importMap(html);
	const modules = filesUnder(out).filter((file) => file.endsWith('.js') && file !== 'sw.js' && !/^(xash3d|hlsdk)\//.test(file));
	assert.ok(modules.includes('engine.js') && modules.includes('shell/canvas-shell.js'), modules.join());
	for (const file of modules) assert.equal(map[`./${file}`], `./${file}?v=${v}`, file);
	assert.equal(Object.keys(map).length, modules.length);
	assert.ok(html.indexOf('type="importmap"') < html.indexOf('type="module"'), 'an import map counts only for modules that start after it');
	assert.ok(fs.readFileSync(path.join(out, '404.html'), 'utf8').includes(`src="app.js?v=${v}"`));
	// an open page compares the version it was loaded as with this one, when a game starts (web/engine-files.js)
	assert.equal(readJson(path.join(out, 'version.json')).page, v);

	// a changed script of the page is another version of it
	const builds = build();
	fs.appendFileSync(path.join(builds.shell, 'canvas-shell.js'), '// changed\n');
	assert.notEqual(/app\.js\?v=([0-9a-f]{12})/.exec(fs.readFileSync(path.join(packed(builds), 'index.html'), 'utf8'))[1], v);
});

test('the published site is at the version of the files it holds, and does not name the engine script, which would be fetched before its version is known', () => {
	const docs = path.resolve(wasm, '..', 'docs');
	assert.equal(readJson(path.join(docs, 'version.json')).engine, engineVersion(docs), 'docs/version.json is not of this build: node wasm/pack-web.mjs');
	const html = fs.readFileSync(path.join(docs, 'index.html'), 'utf8');
	const map = importMap(html);
	for (const file of pageFiles(docs).filter((file) => file.endsWith('.js'))) assert.ok(map[`./${file}`], `${file} is not in the import map`);
	assert.equal(map['./app.js'], `./app.js?v=${readJson(path.join(docs, 'version.json')).page}`, 'docs/version.json is not of this page: node wasm/pack-web.mjs');
	for (const file of ['../docs/index.html', '../docs/404.html', 'web/index.html']) assert.doesNotMatch(fs.readFileSync(path.join(wasm, file), 'utf8'), /<script[^>]+raw\.js/, file);
});
