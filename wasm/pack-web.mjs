#!/usr/bin/env node
// Writes the published site into docs/ at the root of the repository, the folder GitHub Pages serves, and records where every file came
// from in wasm/docs/published-files.md. The folder is replaced as a whole.
//
//   node wasm/pack-web.mjs [--rebuilt=<engine built here>] [--hlsdk=<game libraries built here>] [--opfor=<Opposing Force's built here>] [--bshift=<Blue Shift's built here>] [--bots=<the server with bots, built here>] [--shell=<the shell's web folder>] [--out=docs]
//
// The engine, with its fonts and menu pictures (extras.pk3), and the game libraries are built by wasm/build.mjs on this computer, all with one Emscripten (a library of one version need not load into an
// engine of another). Every file is checked against the SHA256SUMS of its build before anything is touched.  The page's shell (the Emupedia
// shell, a git submodule at wasm/shell) goes to docs/shell/: only the files that its entry for a game with its own canvas imports.  docs/404.html is what GitHub Pages sends for an address that does not
// exist: the page itself, with the lines that find the site's root first in its head (wasm/not-found.mjs).

import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { notFoundPage } from './not-found.mjs';

const wasm = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(wasm, '..');
const web = path.join(wasm, 'web');

// the engine's tree (wasm/recipe/versions.env): upstream and the browser layer, merged into this repository
const BASE = 'this repository (Xash3D FWGS c4107169 with the browser commits of ololoken/xash3d-fwgs 207430fc, without their JSPI loop)';
const rebuiltEngine = {
	source: `${BASE}, optimised for speed where upstream builds for size (wasm/recipe/patches/engine-optimize-speed.patch), with the sound smoothing on by default (wasm/recipe/patches/engine-sound-smoothing.patch), functions to read a cvar and its text (wasm/recipe/patches/engine-cvar-export.patch) and a function that pauses a game being played alone when the page is hidden (wasm/recipe/patches/engine-pause-export.patch), and the graphics settings written with the others when the page asks (wasm/recipe/patches/engine-glconfig-write.patch), and the loading picture and the screen over play left as they are with the console allowed, outside developer mode (wasm/recipe/patches/engine-console-quiet.patch), and the WebGL renderer named as the page names it, with a command that says to the page which one the player chose (wasm/recipe/patches/engine-renderer-choice.patch), and a define that the engine reads and the pinned build.h lacks (wasm/recipe/patches/engine-endian-define.patch), and Quit ending with an exit that the page is told of (wasm/recipe/patches/engine-web-exit.patch), and the microphone asked for only when the player first talks (wasm/recipe/patches/engine-web-microphone.patch), and the page told of every texture that the renderer makes, for another renderer to make again (wasm/recipe/patches/engine-swap-textures.patch), and the renderer changed in a running game, on the same window (wasm/recipe/patches/engine-window-kept.patch), and the date of that commit for the build number (wasm/recipe/versions.env)`,
	tools: 'emsdk 6.0.12, wasm/build.mjs'
};
const rebuiltMenu = {
	source: `${BASE}, optimised for speed where upstream builds for size (wasm/recipe/patches/engine-optimize-speed.patch), menu from 3rdparty/mainui a247761a, told how to build for the web (wasm/recipe/patches/mainui-emscripten-build.patch), with the font blur in two passes (wasm/recipe/patches/mainui-font-blur.patch) and the old button pictures drawn without a yellow line and zoomed by whole pixels (wasm/recipe/patches/mainui-button-art.patch), and the cvar ui_render_text for text instead of pictures (wasm/recipe/patches/mainui-menu-text.patch), and the cvar ui_animated_title that switches the animated title off (wasm/recipe/patches/mainui-title-switch.patch), and the hotkey underline and the big heading of the menu in text mode (wasm/recipe/patches/mainui-underline-heading.patch), and the sliders of Video options and Audio that follow the cvars (wasm/recipe/patches/mainui-video-options-live.patch, wasm/recipe/patches/mainui-audio-live.patch), and the arrow that the menu draws while the page holds the mouse, the cvar ui_draw_cursor (wasm/recipe/patches/mainui-software-cursor.patch), and the heading that is drawn once while a button turns into it (wasm/recipe/patches/mainui-banner-travel.patch), and the main menu without the Previews button (wasm/recipe/patches/mainui-no-previews.patch) and the Configuration screen without Update (wasm/recipe/patches/mainui-no-update.patch), and the cells of the glyphs drawn two rows shorter at the bottom, so that a lit button draws no line under its lettering (wasm/recipe/patches/mainui-font-cell-bottom.patch), and the check boxes of Video options that count the web renderer as GL (wasm/recipe/patches/mainui-video-options-webgl.patch), and Apply of Video modes telling the page which renderer was chosen (wasm/recipe/patches/mainui-renderer-apply.patch)`,
	tools: rebuiltEngine.tools
};
const rebuiltRenderer = {
	source: `${BASE}, optimised for speed where upstream builds for size (wasm/recipe/patches/engine-optimize-speed.patch), renderer from ref/gl with the texture combiner of the VBO overbrights drawn by its shaders (wasm/recipe/patches/ref-webgl-vbo-overbright.patch), the page's own fixes of the VBO path (wasm/recipe/patches/ref-webgl-vbo-page-fixes.patch) and VBO on by default (wasm/recipe/patches/ref-webgl-vbo-default.patch), and its textures told of and made again at their numbers (wasm/recipe/patches/ref-webgl-swap-textures.patch), and a later start of it on the context that is kept (wasm/recipe/patches/ref-webgl-window-kept.patch), and what both renderers share made ready for a change: the walls that are tiled at random the same in both, and the resampling buffer forgotten as one shuts down (wasm/recipe/patches/ref-common-window-kept.patch)`,
	tools: rebuiltEngine.tools
};
const rebuiltSoftRenderer = {
	source: `${BASE}, optimised for speed where upstream builds for size (wasm/recipe/patches/engine-optimize-speed.patch), renderer from ref/soft with the decals of a map's surfaces forgotten on a new map, whose stale lists froze the page or broke its memory (wasm/recipe/patches/ref-soft-decal-loop.patch), and the world lit as the WebGL renderer lights it, with the game bar's Brightness and Gamma, lit colours rounded to the nearest step (wasm/recipe/patches/ref-soft-overbright.patch), and see-through pictures and fills blended by their whole alpha in all of their colour bits (wasm/recipe/patches/ref-soft-picture-alpha.patch), and what starts left of the screen narrowed instead of stretched (wasm/recipe/patches/ref-soft-picture-clip.patch), and a count that upstream uses there without declaring it, without which it does not compile (wasm/recipe/patches/ref-soft-studio-skin-count.patch), and its picture put on the canvas through WebGL 2 with the context that ref/gl asks for (wasm/recipe/patches/ref-soft-gl-output.patch), and its textures told of and made again at their numbers (wasm/recipe/patches/ref-soft-swap-textures.patch), and what it holds freed as it shuts down, for a later start, and a whole fraction drawn of a window larger than 1920 by 1200, stretched over it (wasm/recipe/patches/ref-soft-window-kept.patch), and what both renderers share made ready for a change: the walls that are tiled at random the same in both, and the resampling buffer forgotten as one shuts down (wasm/recipe/patches/ref-common-window-kept.patch)`,
	tools: rebuiltEngine.tools
};
// the engine's own zip, of the same run
const rebuiltExtras = { source: `${BASE}, fonts and menu pictures from 3rdparty/extras/xash-extras f1d05ec1`, tools: rebuiltEngine.tools };
const gameBuild = { source: 'FWGS/hlsdk-portable at 8f97b6c9 (wasm/hlsdk-portable)', tools: rebuiltEngine.tools };

const opforBuild = { source: 'FWGS/hlsdk-portable, branch opfor at 790be1f1', tools: rebuiltEngine.tools };
const bshiftBuild = { source: 'FWGS/hlsdk-portable, branch bshift at 8cffc250', tools: rebuiltEngine.tools };
const botsBuild = { source: 'ololoken/hlsdk-portable, branch emscripten-bots at 2a77b4b1 (botman\'s HPB bot), with the sounds it never chose silenced (wasm/recipe/game-patches/bots)', tools: rebuiltEngine.tools };

export const ENGINE_FILES = [
	// raw.js belongs to xash.wasm: it names the places in it where the engine's inline JavaScript is
	{ from: 'raw.js', to: 'xash3d/raw.js', ...rebuiltEngine },
	{ from: 'xash.wasm', to: 'xash3d/xash.wasm', ...rebuiltEngine },
	{ from: 'filesystem_stdio.wasm', to: 'xash3d/filesystem_stdio.wasm', ...rebuiltEngine },
	// the renderer too is built by the same run, and is at the top of the rebuilt folder
	{ from: 'libref_webgl2.wasm', to: 'xash3d/libref_webgl2.wasm', ...rebuiltRenderer },
	// the other renderer, of the same run: the page fetches the one that the player chose (web/renderer.js)
	{ from: 'libref_soft.wasm', to: 'xash3d/libref_soft.wasm', ...rebuiltSoftRenderer },
	// the menu is built by the same run as the engine: the rebuilt folder has it beside raw.js and xash.wasm
	{ from: 'libmenu.wasm', to: 'xash3d/libmenu.wasm', ...rebuiltMenu },
	{ from: 'valve/extras.pk3', to: 'xash3d/valve/extras.pk3', ...rebuiltExtras },
	{ from: 'valve/dlls/hl_emscripten_wasm32.wasm', to: 'hlsdk/dlls/hl_emscripten_wasm32.wasm', hlsdk: true, ...gameBuild },
	{ from: 'valve/cl_dlls/client_emscripten_wasm32.wasm', to: 'hlsdk/cl_dlls/client_emscripten_wasm32.wasm', hlsdk: true, ...gameBuild },
	// Opposing Force's own two, from their build
	{ from: 'gearbox/dlls/opfor_emscripten_wasm32.wasm', to: 'hlsdk/gearbox/dlls/opfor_emscripten_wasm32.wasm', opfor: true, ...opforBuild },
	{ from: 'gearbox/cl_dlls/client_emscripten_wasm32.wasm', to: 'hlsdk/gearbox/cl_dlls/client_emscripten_wasm32.wasm', opfor: true, ...opforBuild },
	// and Blue Shift's two
	{ from: 'bshift/dlls/bshift_emscripten_wasm32.wasm', to: 'hlsdk/bshift/dlls/bshift_emscripten_wasm32.wasm', bshift: true, ...bshiftBuild },
	{ from: 'bshift/cl_dlls/client_emscripten_wasm32.wasm', to: 'hlsdk/bshift/cl_dlls/client_emscripten_wasm32.wasm', bshift: true, ...bshiftBuild },
	// the server library with bots, for Deathmatch: its client is Half-Life's own
	{ from: 'valve/dlls/bot_emscripten_wasm32.wasm', to: 'hlsdk/bots/dlls/bot_emscripten_wasm32.wasm', bots: true, ...botsBuild }
];

const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
// ---- versions: the CDN in front of the site keeps a .js or .css file for 10 minutes, and a .wasm file and the page itself not at all, so after a deploy a visitor could be handed files of two publishes.
// The page asks for the engine's files under the engine's version (web/engine-files.js reads it from version.json), and for its own scripts and style sheets under theirs: the tags carry it, and an import
// map gives it to every module that another one imports. No file moves and the server ignores the query: it only makes the address one that nothing has kept an older copy of.
const together = (folder, files) => files.reduce((hash, file) => hash.update(`${file}\0`).update(fs.readFileSync(path.join(folder, file))), crypto.createHash('sha256')).digest('hex').slice(0, 12);

/** The version of the engine published in a folder. */
export const engineVersion = (folder) => together(folder, ENGINE_FILES.map((file) => file.to).sort());

/** The scripts and style sheets of the page (the shell's with them) in a published folder: not the engine's, and not sw.js, which the page never loads. */
export const pageFiles = (folder) => filesUnder(folder).filter((file) => /\.(js|css)$/.test(file) && file !== 'sw.js' && !/^(xash3d|hlsdk)\//.test(file));

/** The version of the page published in a folder. */
export const pageVersion = (folder) => together(folder, pageFiles(folder));

function versionedPage(html, folder) {
	const files = pageFiles(folder), version = pageVersion(folder);
	const put = (tag, versioned) => {
		if (!html.includes(tag)) throw new Error(`index.html has no ${tag}, which is given the version of the page`);
		html = html.replace(tag, versioned);
	};
	for (const sheet of ['shell/style.css', 'style.css']) put(`<link rel="stylesheet" href="${sheet}">`, `<link rel="stylesheet" href="${sheet}?v=${version}">`);
	put('<script type="module" src="app.js"></script>', `<script type="module" src="app.js?v=${version}"></script>`);
	const imports = Object.fromEntries(files.filter((file) => file.endsWith('.js')).map((file) => [`./${file}`, `./${file}?v=${version}`]));
	put('</head>', `\t<script type="importmap">${JSON.stringify({ imports })}</script>\n</head>`);
	return html;
}

const contains = (folder, other) => {
	const r = path.relative(folder, other);
	return r === '' || (!r.startsWith('..') && !path.isAbsolute(r));
};

function checkedBuild(folder, files) {
	const sums = new Map(fs.readFileSync(path.join(folder, 'SHA256SUMS'), 'utf8').split('\n').filter(Boolean)
		.map((line) => [line.slice(66).trim().replace(/^\*?(\.\/)?/, ''), line.slice(0, 64)]));
	for (const { from } of files) {
		const file = path.join(folder, from);
		if (!fs.existsSync(file) || sha256(file) !== sums.get(from)) throw new Error(`${from} does not match SHA256SUMS in ${folder}`);
	}
}

const filesUnder = (dir) => fs.readdirSync(dir, { recursive: true, withFileTypes: true })
	.filter((entry) => entry.isFile())
	.map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)).replace(/\\/g, '/'))
	.sort();

// ---- the shell: the files of its web/ folder that the page's entry needs, and no others (the scaler and renderer code is most of the folder)
export const SHELL_ENTRY = 'canvas-shell.js';
// import x from './y.js', import './y.js', export ... from './y.js' and import('./y.js'); and the files a module names with asset('name') (the pictures it shows)
const IMPORT = /\b(?:import|export)\s*(?:[^'";]*?\bfrom\s*)?['"](\.{1,2}\/[^'"]+)['"]|\bimport\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g;
const ASSET = /\basset\(\s*['"]([^'"`$]+)['"]\s*\)/g;

/** The files, relative to dir, of entry and everything it imports, with the assets those modules name. A file that is needed and is not there is an error. */
export function shellClosure(entry, dir) {
	const seen = new Set();
	const visit = (file, needer) => {
		if (seen.has(file)) return;
		if (!fs.existsSync(path.join(dir, file))) throw new Error(`${file}, which ${needer} needs, is not in ${dir}`);
		seen.add(file);
		if (!file.endsWith('.js')) return;
		const text = fs.readFileSync(path.join(dir, file), 'utf8');
		const near = (name) => path.posix.normalize(path.posix.join(path.posix.dirname(file), name));
		for (const match of text.matchAll(IMPORT)) visit(near(match[1] ?? match[2]), file);
		for (const match of text.matchAll(ASSET)) visit(near(match[1]), file);
	};
	visit(entry, 'the page');
	return [...seen].sort();
}

// the key pictures of How to play (keys/NAME.svg): the shell names them in code, which the closure above cannot follow, so the whole folder goes
const keyPictures = (dir) => (fs.existsSync(path.join(dir, 'keys')) ? filesUnder(path.join(dir, 'keys')).map((file) => `keys/${file}`) : []);

/** What goes to docs/shell/: the entry's files, the style sheet the page links, and the key pictures. */
export const shellFiles = (dir) => [...new Set([...shellClosure(SHELL_ENTRY, dir), 'style.css', ...keyPictures(dir)])].sort();

function origin(file, shellCommit = '') {
	const built = ENGINE_FILES.find((f) => f.to === file);
	if (built) return [built.source, built.tools];
	if (file.startsWith('shell/')) return [`wasm/shell${shellCommit ? ` at ${shellCommit}` : ''}`, 'copied'];
	if (file.startsWith('images/entries/')) return ['wasm/web, a picture taken from the game of that entry, run by this page', 'copied'];
	if (file.startsWith('images/')) return ['the old Emupedia page (emupedia-game-half-life1-old at 77dd4c9)', 'copied'];
	if (file.startsWith('.') || file === 'version.json') return ['wasm/pack-web.mjs', 'written'];
	if (file === 'index.html') return ['wasm/web/index.html, with the versions of the page\'s scripts and style sheets', 'written'];
	if (file === '404.html') return ['wasm/web/index.html, with the lines of wasm/not-found.mjs', 'written'];
	return [`wasm/web/${file}`, 'copied'];
}

export function pack({ rebuilt, hlsdk, opfor, bshift, bots, shell, shellCommit = '', out, report }) {
	out = path.resolve(out);
	if (contains(out, root) || contains(wasm, out) || path.dirname(out) === out) throw new Error(`refusing to empty ${out}: it is, or holds, the sources`);
	// .nojekyll is the mark of a folder this script wrote: anything else that has files in it is someone's work
	if (fs.existsSync(out) && fs.readdirSync(out).length && !fs.existsSync(path.join(out, '.nojekyll'))) {
		throw new Error(`refusing to empty ${out}: it holds files and has no .nojekyll, so this script did not write it`);
	}
	// the folder that each file is taken from
	const folders = new Map(ENGINE_FILES.map((f) => [f, f.bots ? bots : f.bshift ? bshift : f.opfor ? opfor : f.hlsdk ? hlsdk : rebuilt]));
	for (const folder of [rebuilt, hlsdk, opfor, bshift, bots]) checkedBuild(folder, ENGINE_FILES.filter((f) => folders.get(f) === folder));
	const shellList = shellFiles(shell);                   // (before anything is touched: a file the entry needs and the folder lacks stops the pack)

	fs.rmSync(out, { recursive: true, force: true });
	fs.cpSync(web, out, { recursive: true });
	for (const file of shellList) {
		fs.mkdirSync(path.dirname(path.join(out, 'shell', file)), { recursive: true });
		fs.copyFileSync(path.join(shell, file), path.join(out, 'shell', file));
	}
	for (const file of ENGINE_FILES) {
		fs.mkdirSync(path.dirname(path.join(out, file.to)), { recursive: true });
		fs.copyFileSync(path.join(folders.get(file), file.from), path.join(out, file.to));
	}
	const page = path.join(out, 'index.html');
	fs.writeFileSync(page, versionedPage(fs.readFileSync(page, 'utf8'), out));
	fs.writeFileSync(path.join(out, '404.html'), notFoundPage(fs.readFileSync(page, 'utf8'), 'app.js'));
	// without .nojekyll GitHub Pages runs Jekyll over the folder; and git must not change a byte of what was checked
	fs.writeFileSync(path.join(out, '.nojekyll'), '');
	fs.writeFileSync(path.join(out, '.gitattributes'), '* -text\n*.wasm -diff\nxash3d/raw.js -diff\n');
	// the versions of the engine and of the page's scripts, which an open page reads when a game starts, and of the whole site, which says when a deploy has arrived
	// (and the size of each file of the engine, so that the page's bar knows the whole of what a game needs before it fetches any of it)
	const sizes = Object.fromEntries(ENGINE_FILES.map((file) => [file.to, fs.statSync(path.join(out, file.to)).size]));
	fs.writeFileSync(path.join(out, 'version.json'), `${JSON.stringify({ engine: engineVersion(out), page: pageVersion(out), site: together(out, filesUnder(out)), files: sizes })}\n`);

	const rows = filesUnder(out).map((file) => {
		const [source, tools] = origin(file, shellCommit);
		return `| \`${file}\` | ${source} | ${tools} | ${sha256(path.join(out, file))} |`;
	});
	fs.writeFileSync(report, [
		'# Files published in docs/',
		'',
		'Written by `node wasm/pack-web.mjs`; do not edit. See `half-life-family.html` for the sources themselves.',
		'',
		'| File | Built or taken from | Tools | SHA-256 |',
		'|---|---|---|---|',
		...rows,
		''
	].join('\n'));
	return rows.length;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const option = (name, fallback) => process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
	const rebuilt = path.resolve(option('rebuilt', path.join(root, '..', 'hl1-engine-build', 'patched', 'dist')));
	const hlsdk = path.resolve(option('hlsdk', path.join(root, '..', 'hl1-engine-build', 'hlsdk', 'dist')));
	const opfor = path.resolve(option('opfor', path.join(root, '..', 'hl1-engine-build', 'opfor', 'dist')));
	const bshift = path.resolve(option('bshift', path.join(root, '..', 'hl1-engine-build', 'bshift', 'dist')));
	const bots = path.resolve(option('bots', path.join(root, '..', 'hl1-engine-build', 'bots', 'dist')));
	const shell = path.resolve(option('shell', path.join(wasm, 'shell', 'web')));
	let shellCommit = '';
	try { shellCommit = execFileSync('git', ['-C', path.dirname(shell), 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim(); } catch { /* not a checkout: the rows say no commit */ }
	const out = path.resolve(option('out', path.join(root, 'docs')));
	try {
		const count = pack({ rebuilt, hlsdk, opfor, bshift, bots, shell, shellCommit, out, report: path.join(wasm, 'docs', 'published-files.md') });
		console.log(`wrote ${count} files to ${out}`);
	} catch (error) {
		console.error(error.message);
		process.exit(1);
	}
}
