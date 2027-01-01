#!/usr/bin/env node
// Builds what this repository builds from source, with the Emscripten SDK on this computer (emsdk.mjs): the engine, with the patches of recipe/patches, and the two game libraries of each of Half-Life, Opposing
// Force and Blue Shift, and those of the server with bots that Deathmatch plays. All with one compiler: a library built by one Emscripten need not load into an engine built by another.
//
//   node wasm/build.mjs [engine] [hlsdk] [opfor] [bshift] [bots] [--work=<folder>] [--engine-source=<folder>] [--jobs=<n>] [--skip-patch=<name>[,<name>]]        all five when none is named
//
// --skip-patch leaves some of the engine's patches out (for comparing builds, see regress.mjs).
//
// The results are <work>/patched/dist (the engine), <work>/hlsdk/dist, <work>/opfor/dist, <work>/bshift/dist and <work>/bots/dist (the game libraries), each with a SHA256SUMS; wasm/pack-web.mjs reads them. <work> is ../hl1-engine-build beside the repository. The engine's
// source is this repository itself (what git tracks of it outside wasm/ and docs/, with its submodules; --engine-source takes another tree), and the libraries' is wasm/hlsdk-portable: Half-Life's at the commit that is checked out there, Opposing
// Force's and Blue Shift's at the ones that recipe/versions.env names. All are copied and never written to. Half of the processors are used, for compiling and for linking, unless --jobs says otherwise.

import { execFileSync, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sdk } from './emsdk.mjs';

const wasm = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(wasm, '..');

/** The NAME=value lines of a file such as recipe/versions.env, as a shell reads them: of NAME=${NAME:-value} the value, unless the environment has that name set. */
export const readVersions = (text, env = process.env) => Object.fromEntries(text.split(/\r?\n/).map((line) => /^([A-Z0-9_]+)=([^#]*?)\s*(?:#.*)?$/.exec(line)).filter(Boolean)
	.map(([, name, value]) => [name, value.replace(/^\$\{(\w+):-(.*)\}$/, (all, variable, fallback) => env[variable] || fallback)]));

// The tools of the SDK as waf can run them: the whole file name, and for the .bat launchers of SDKs before 5 the Python script behind them (cmd.exe reads -DALLOCA_H=<alloca.h> as a redirection)
const EMSDK_TOOL = `
def emsdk_tool(name):
\timport shutil, sys
\tfound = shutil.which(name)
\tif not found.lower().endswith('.bat'):
\t\treturn found
\t# (on Windows waf splits this at spaces and keeps any quotes, so neither path may have a space)\n\tassert ' ' not in sys.executable + found, 'the SDK and Python must be in folders without spaces'\n\treturn '%s -E %s' % (sys.executable.replace('\\\\', '/'), found[:-4].replace('\\\\', '/') + '.py')
`;

// waf gives the compiler its source and include paths with this computer's separator, and __FILE__ keeps them: with '\' the data of the modules differs from the published package's, built on Linux
const SLASHES = `
from waflib import Node as _Node
_path_from = _Node.Node.path_from
_Node.Node.path_from = lambda self, other: _path_from(self, other).replace('\\\\', '/')
`;

/** xcompile.py with what the SDK needs: its tools named so that waf finds them (it looks for a file called emcc, which on Windows is emcc.exe or emcc.bat), and paths with '/'. */
export function adaptXcompile(text) {
	let named = 0;
	const out = text.replace(/^([ \t]*conf\.environ\['(?:CC|CXX|AR|STRIP)'\] = )'(emcc|em\+\+|emar|emstrip)'(?=\r?$)/gm, (line, before, tool) => {
		named++;
		return `${before}emsdk_tool('${tool}')`;
	});
	if (named < 3) throw new Error('scripts/waifulib/xcompile.py does not name the compiler as this script expects');
	return `${out}${(SLASHES + EMSDK_TOOL).replace(/\n/g, text.includes('\r\n') ? '\r\n' : '\n')}`;
}

const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
const two = (n) => String(n).padStart(2, '0');

/** The header that pins __DATE__ and __TIME__ to a moment (seconds since 1970) and, for the engine, gives it the date of its source's commit: a copy with no .git has none, and calls itself build -1. */
export function dateHeader(epoch, commitDate) {
	const d = new Date(epoch * 1000);
	const date = `${MONTHS[d.getUTCMonth()]} ${String(d.getUTCDate()).padStart(2)} ${d.getUTCFullYear()}`;
	const header = `#undef __DATE__\n#undef __TIME__\n#define __DATE__ "${date}"\n#define __TIME__ "${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())}"\n`;
	return commitDate ? `${header}#ifdef XASH_BUILD_COMMIT_DATE\n#undef XASH_BUILD_COMMIT_DATE\n#define XASH_BUILD_COMMIT_DATE "${commitDate}"\n#endif\n` : header;
}

const filesUnder = (dir) => fs.readdirSync(dir, { recursive: true, withFileTypes: true })
	.filter((entry) => entry.isFile())
	.map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)).replace(/\\/g, '/'))
	.sort();

/** SHA256SUMS of everything in a built folder, as sha256sum writes it. */
export function writeSums(dir) {
	const lines = filesUnder(dir).filter((file) => file !== 'SHA256SUMS').map((file) => `${crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, file))).digest('hex')}  ${file}\n`);
	fs.writeFileSync(path.join(dir, 'SHA256SUMS'), lines.join(''));
}

const slashes = (file) => file.replace(/\\/g, '/');
const step = (text) => console.log(`\n[${new Date().toTimeString().slice(0, 8)}] ${text}`);
const run = (command, args, options) => new Promise((resolve, reject) => {
	const child = spawn(command, args, { stdio: 'inherit', ...options });
	child.on('error', reject);
	child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${path.basename(command)} ${args.join(' ')} ended with ${code}`))));
});

/** The environment of a waf run: the SDK's, the compiler given the date header (and what else `flags` says, then what EMCC_CFLAGS already says), git kept from taking the copy for a repository's, and the time zone UTC: the engine zips its fonts and
 * pictures (extras.pk3) with the files' times, which a zip holds as local time. */
export const buildEnv = (tool, { tree, header, flags = '', jobs }) => ({ ...tool.env, ...(jobs ? { EMCC_CORES: String(jobs), BINARYEN_CORES: String(jobs) } : {}), TZ: 'UTC0', EMCC_CFLAGS: `${flags} -Wno-builtin-macro-redefined -include "${slashes(header)}" ${tool.env.EMCC_CFLAGS ?? ''}`.trim(), GIT_CEILING_DIRECTORIES: path.dirname(tree) });

/** The patches that the engine gets, in the order of their names: all of the folder's but those left out by name. */
export function patchesToApply(names, { skip = [] } = {}) {
	const patches = names.filter((name) => name.endsWith('.patch')).sort();
	const unknown = skip.find((name) => !patches.includes(name));
	if (unknown) throw new Error(`there is no patch ${unknown} to leave out`);
	return patches.filter((name) => !skip.includes(name));
}

/** The submodules of the engine that a build for the web compiles. A build leaves a part whose folder is empty out without a word, so each of these has to be checked out. */
export const WEB_SUBMODULES = ['3rdparty/MultiEmulator', '3rdparty/bzip2/bzip2', '3rdparty/extras/xash-extras', '3rdparty/libbacktrace/libbacktrace', '3rdparty/libogg/libogg', '3rdparty/library_suffix',
	'3rdparty/mainui', '3rdparty/mainui/miniutl', '3rdparty/mpg123/mpg123', '3rdparty/opus/opus', '3rdparty/opusfile/opusfile', '3rdparty/vorbis/vorbis-src'];

/** Those of `needed` that `git submodule status --recursive` does not report at the commit the tree names (the first column of such a line is a space). */
export function missingSubmodules(status, needed = WEB_SUBMODULES) {
	const ready = new Set(status.split('\n').filter((line) => line.startsWith(' ')).map((line) => line.trim().split(' ')[1]));
	return needed.filter((name) => !ready.has(name));
}

/** What of the repository's tracked files is the engine's source: all but the port's own folders. */
export const engineFiles = (tracked) => tracked.filter((file) => !/^(wasm|docs)(\/|$)/.test(file));

const gitAt = (folder, ...args) => execFileSync('git', ['-C', folder, ...args], { encoding: 'utf8', maxBuffer: 1 << 26 });

// the engine's files of the repository, once the libraries it needs are there: at their commits, and none of their files gone
function repositoryFiles(repo) {
	const missing = missingSubmodules(gitAt(repo, 'submodule', 'status', '--recursive', '--', '3rdparty'));
	const emptied = WEB_SUBMODULES.filter((name) => !missing.includes(name) && gitAt(path.join(repo, name), 'diff', '--name-only', '--diff-filter=D', 'HEAD').trim());
	if (missing.length || emptied.length) {
		throw new Error(`the engine needs these submodules, ${missing.length ? 'checked out at their pinned commits' : 'with all their files'}: ${[...missing, ...emptied].join(', ')}\n  git submodule update --init --recursive --force -- <those folders>`);
	}
	return engineFiles(gitAt(repo, 'ls-files', '-z', '--recurse-submodules').split('\0').filter(Boolean));
}

// copies the named files of one folder into another (a name with no file, as of a submodule that the build does not need, is passed over)
function copyFiles(from, to, files) {
	for (const file of files) {
		const source = path.join(from, file);
		if (!fs.statSync(source, { throwIfNoEntry: false })?.isFile()) continue;
		const target = path.join(to, file);
		fs.mkdirSync(path.dirname(target), { recursive: true });
		fs.copyFileSync(source, target);
	}
}

/** What the engine's configure is told beyond the target: a tree that brings mbedTLS is built without it (its HTTPS is for a desktop, and its sources are a submodule that a web build does not need), and a tree whose
 * software renderer has to be asked for is asked for it (the page offers it, and a build without it says nothing). */
export const engineOptions = (tree, exists = fs.existsSync, read = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '')) => [
	...(exists(path.join(tree, '3rdparty', 'mbedtls', 'wscript')) ? ['--disable-mbedtls'] : []),
	...(/RefDll\('soft',\s*'[^']*',\s*False\b/.test(read(path.join(tree, 'wscript'))) ? ['--enable-soft'] : [])
];

/** Rewrites a text file with Unix line ends: the compiler writes the engine's script with CR LF on Windows, and the published one has LF. */
export const unixLines = (file) => fs.writeFileSync(file, fs.readFileSync(file, 'latin1').replace(/\r\n/g, '\n'), 'latin1');

// configure, build and install a waf tree into its out/
async function waf({ tool, tree, header, flags, jobs, options = [] }) {
	const env = buildEnv(tool, { tree, header, flags, jobs });
	const xcompile = path.join(tree, 'scripts', 'waifulib', 'xcompile.py');
	fs.writeFileSync(xcompile, adaptXcompile(fs.readFileSync(xcompile, 'utf8')));
	// (without naming the compiler's family waf asks for Microsoft's first on Windows, and stops at what em++ says to it)
	for (const args of [['configure', '--emscripten', '-T', 'release', '--check-c-compiler=clang', '--check-cxx-compiler=clang', ...options], ['build', `-j${jobs}`], ['install', '--destdir', 'out']]) {
		step(`waf ${args[0]}`);
		await run(tool.python, ['waf', ...args], { cwd: tree, env });
	}
}

async function buildEngine({ tool, work, source, versions, jobs, skip }) {
	if (!fs.existsSync(path.join(source, 'engine', 'client'))) throw new Error(`${source} is not an engine source tree (--engine-source=)`);
	const ctx = path.join(work, 'patched'), tree = path.join(ctx, 'xash3d-fwgs'), dist = path.join(ctx, 'dist');
	const files = source === root ? repositoryFiles(root) : null; // (before the last build is removed: a library that is missing stops here)
	step(`copy the engine source to ${tree}`);
	fs.rmSync(ctx, { recursive: true, force: true });
	if (files) copyFiles(root, tree, files);
	else fs.cpSync(source, tree, { recursive: true, filter: (from) => path.basename(from) !== '.git' });
	const patches = path.join(wasm, 'recipe', 'patches');
	// every patch of the folder, in the order of their names (of those that touch the same files, ref-webgl-vbo-page-fixes.patch goes on top of ref-webgl-vbo-overbright.patch)
	for (const patch of patchesToApply(fs.readdirSync(patches), { skip })) {
		step(`apply patches/${patch}`);
		await run('git', ['apply', '-p1', path.join(patches, patch)], { cwd: tree, env: { ...process.env, GIT_CEILING_DIRECTORIES: ctx } }); // (the copy is no repository's)
	}
	const epoch = Number(versions.ENGINE_SOURCE_DATE_EPOCH);
	for (const file of filesUnder(tree)) fs.utimesSync(path.join(tree, file), epoch, epoch); // (the engine's own zip, extras.pk3, keeps the files' times)
	const header = path.join(ctx, 'build-date.h');
	fs.writeFileSync(header, dateHeader(epoch, versions.ENGINE_COMMIT_DATE));
	await waf({ tool, tree, header, flags: '-s USE_SDL=2', jobs, options: engineOptions(tree) });
	fs.renameSync(path.join(tree, 'out', 'xash.js'), path.join(tree, 'out', 'raw.js'));
	unixLines(path.join(tree, 'out', 'raw.js'));
	fs.cpSync(path.join(tree, 'out'), dist, { recursive: true });
	writeSums(dist);
	return dist;
}

const hlsdk = path.join(wasm, 'hlsdk-portable');
const git = (...args) => execFileSync('git', ['-C', hlsdk, ...args], { encoding: 'utf8' }).trim();

/** The patches of a game's own, in the order of their names: recipe/game-patches/<name>/*.patch, none for a game that has no folder there. */
export const gamePatches = (name, folder = path.join(wasm, 'recipe', 'game-patches', name)) => (fs.existsSync(folder) ? fs.readdirSync(folder).filter((file) => file.endsWith('.patch')).sort().map((file) => path.join(folder, file)) : []);

// a game's two libraries, from one commit of hlsdk-portable, into <work>/<name>/dist
async function buildGame({ tool, work, name, commit, jobs }) {
	try {
		git('cat-file', '-e', `${commit}^{commit}`);
	} catch {
		throw new Error(`wasm/hlsdk-portable has no commit ${commit}: fetch it (Opposing Force's is on the opfor branch, Blue Shift's on the bshift branch, the bots' on a fork's: see recipe/versions.env)`);
	}
	const ctx = path.join(work, name), tree = path.join(ctx, 'hlsdk-portable'), dist = path.join(ctx, 'dist');
	step(`take ${commit.slice(0, 8)} of the game code`);
	fs.rmSync(ctx, { recursive: true, force: true });
	fs.mkdirSync(tree, { recursive: true });
	git('archive', '-o', path.join(ctx, 'source.tar'), commit);
	await run('tar', ['-xf', '../source.tar'], { cwd: tree }); // (a relative name: a tar may read "C:" as another computer)
	fs.rmSync(path.join(ctx, 'source.tar'));
	for (const patch of gamePatches(name)) {
		step(`apply game-patches/${name}/${path.basename(patch)}`);
		await run('git', ['apply', '-p1', patch], { cwd: tree, env: { ...process.env, GIT_CEILING_DIRECTORIES: ctx } }); // (the copy is no repository's)
	}
	const header = path.join(ctx, 'build-date.h');
	fs.writeFileSync(header, dateHeader(Number(git('log', '-1', '--format=%ct', commit))));
	await waf({ tool, tree, header, jobs });
	fs.cpSync(path.join(tree, 'out'), dist, { recursive: true });
	writeSums(dist);
	return dist;
}

const TARGETS = {
	engine: buildEngine,
	hlsdk: (options) => buildGame({ ...options, name: 'hlsdk', commit: git('rev-parse', 'HEAD') }),
	opfor: (options) => buildGame({ ...options, name: 'opfor', commit: options.versions.HLSDK_OPFOR_COMMIT }),
	bshift: (options) => buildGame({ ...options, name: 'bshift', commit: options.versions.HLSDK_BSHIFT_COMMIT }),
	bots: (options) => buildGame({ ...options, name: 'bots', commit: options.versions.HLSDK_BOTS_COMMIT })
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const option = (name, fallback) => process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
	const named = process.argv.slice(2).filter((a) => !a.startsWith('--'));
	const targets = named.length ? named : Object.keys(TARGETS);
	try {
		const unknown = targets.find((target) => !TARGETS[target]);
		if (unknown) throw new Error(`there is no ${unknown} to build: ${Object.keys(TARGETS).join(', ')}`);
		const versions = readVersions(fs.readFileSync(path.join(wasm, 'recipe', 'versions.env'), 'utf8'));
		const tool = sdk();
		if (tool.version !== versions.EMCC_VERSION) console.warn(`The builds were tried with Emscripten ${versions.EMCC_VERSION}; this SDK is ${tool.version}.`);
		const work = path.resolve(option('work', path.join(root, '..', 'hl1-engine-build')));
		const source = path.resolve(option('engine-source', root));
		const jobs = Number(option('jobs', Math.max(1, Math.floor(os.availableParallelism() / 2))));
		const skip = option('skip-patch', '').split(',').filter(Boolean);
		const took = [];
		for (const target of targets) {
			const began = Date.now();
			const dist = await TARGETS[target]({ tool, work, source, versions, jobs, skip });
			took.push(`${target}: ${Math.round((Date.now() - began) / 1000)} s, ${dist}`);
		}
		step(`done\n${took.join('\n')}`);
	} catch (error) {
		console.error(error.message);
		process.exit(1);
	}
}
