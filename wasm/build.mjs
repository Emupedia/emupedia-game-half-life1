#!/usr/bin/env node
// Builds what this repository builds from source, with the Emscripten SDK on this computer (emsdk.mjs): the engine, with the patches of recipe/patches, the two game libraries of Half-Life and the two of Opposing
// Force. All with one compiler: a library built by one Emscripten need not load into an engine built by another.
//
//   node wasm/build.mjs [engine] [hlsdk] [opfor] [--work=<folder>] [--engine-source=<folder>] [--jobs=<n>]        all three when none is named
//
// The results are <work>/patched/dist (the engine), <work>/hlsdk/dist and <work>/opfor/dist (the game libraries), each with a SHA256SUMS; wasm/pack-web.mjs reads them. <work> is ../hl1-engine-build beside the repository. The engine's
// source is <work>/pristine-src (packages/xash3d-fwgs/xash3d-fwgs of the webxash3d-fwgs 1.2.2 tree), and the libraries' is wasm/hlsdk-portable: Half-Life's at the commit that is checked out there, Opposing
// Force's at the one that recipe/versions.env names. All are copied and never written to. Half of the processors are used, for compiling and for linking, unless --jobs says otherwise.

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

/** xcompile.py with the compiler's tools named by their whole files: waf looks for a file called emcc, which on Windows is emcc.exe. */
export function nameCompilers(text) {
	let named = 0;
	const out = text.replace(/^([ \t]*conf\.environ\['(?:CC|CXX|AR|STRIP)'\] = )'(emcc|em\+\+|emar|emstrip)'(?=\r?$)/gm, (line, before, tool) => {
		named++;
		return `${before}__import__('shutil').which('${tool}')`;
	});
	if (named < 3) throw new Error('scripts/waifulib/xcompile.py does not name the compiler as this script expects');
	return out;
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

/** The environment of a waf run: the SDK's, the compiler given the date header (and what else `flags` says), git kept from taking the copy for a repository's, and the time zone UTC: the engine zips its fonts and
 * pictures (extras.pk3) with the files' times, which a zip holds as local time. */
export const buildEnv = (tool, { tree, header, flags = '', jobs }) => ({ ...tool.env, ...(jobs ? { EMCC_CORES: String(jobs), BINARYEN_CORES: String(jobs) } : {}), TZ: 'UTC0', EMCC_CFLAGS: `${flags} -Wno-builtin-macro-redefined -include "${slashes(header)}"`.trim(), GIT_CEILING_DIRECTORIES: path.dirname(tree) });

// configure, build and install a waf tree into its out/
async function waf({ tool, tree, header, flags, jobs }) {
	const env = buildEnv(tool, { tree, header, flags, jobs });
	const xcompile = path.join(tree, 'scripts', 'waifulib', 'xcompile.py');
	fs.writeFileSync(xcompile, nameCompilers(fs.readFileSync(xcompile, 'utf8')));
	// (without naming the compiler's family waf asks for Microsoft's first on Windows, and stops at what em++ says to it)
	for (const args of [['configure', '--emscripten', '-T', 'release', '--check-c-compiler=clang', '--check-cxx-compiler=clang'], ['build', `-j${jobs}`], ['install', '--destdir', 'out']]) {
		step(`waf ${args[0]}`);
		await run(tool.python, ['waf', ...args], { cwd: tree, env });
	}
}

async function buildEngine({ tool, work, source, versions, jobs }) {
	if (!fs.existsSync(path.join(source, 'engine', 'client'))) throw new Error(`${source} is not an engine source tree (--engine-source=)`);
	const ctx = path.join(work, 'patched'), tree = path.join(ctx, 'xash3d-fwgs'), dist = path.join(ctx, 'dist');
	step(`copy the engine source to ${tree}`);
	fs.rmSync(ctx, { recursive: true, force: true });
	fs.cpSync(source, tree, { recursive: true, filter: (from) => path.basename(from) !== '.git' });
	const patches = path.join(wasm, 'recipe', 'patches');
	// every patch of the folder, in the order of their names (of those that touch the same files, ref-webgl-vbo-upstream-fixes.patch goes on top of ref-webgl-vbo-overbright.patch)
	for (const patch of fs.readdirSync(patches).filter((name) => name.endsWith('.patch')).sort()) {
		step(`apply patches/${patch}`);
		await run('git', ['apply', '-p1', path.join(patches, patch)], { cwd: tree, env: { ...process.env, GIT_CEILING_DIRECTORIES: ctx } }); // (the copy is no repository's)
	}
	const epoch = Number(versions.SOURCE_DATE_EPOCH);
	for (const file of filesUnder(tree)) fs.utimesSync(path.join(tree, file), epoch, epoch); // (the engine's own zip, extras.pk3, keeps the files' times)
	const header = path.join(ctx, 'build-date.h');
	fs.writeFileSync(header, dateHeader(epoch, versions.ENGINE_COMMIT_DATE));
	await waf({ tool, tree, header, flags: '-s USE_SDL=2', jobs });
	fs.renameSync(path.join(tree, 'out', 'xash.js'), path.join(tree, 'out', 'raw.js'));
	fs.cpSync(path.join(tree, 'out'), dist, { recursive: true });
	writeSums(dist);
	return dist;
}

const hlsdk = path.join(wasm, 'hlsdk-portable');
const git = (...args) => execFileSync('git', ['-C', hlsdk, ...args], { encoding: 'utf8' }).trim();

// a game's two libraries, from one commit of hlsdk-portable, into <work>/<name>/dist
async function buildGame({ tool, work, name, commit, jobs }) {
	try {
		git('cat-file', '-e', `${commit}^{commit}`);
	} catch {
		throw new Error(`wasm/hlsdk-portable has no commit ${commit}: fetch it (Opposing Force's is on the opfor branch)`);
	}
	const ctx = path.join(work, name), tree = path.join(ctx, 'hlsdk-portable'), dist = path.join(ctx, 'dist');
	step(`take ${commit.slice(0, 8)} of the game code`);
	fs.rmSync(ctx, { recursive: true, force: true });
	fs.mkdirSync(tree, { recursive: true });
	git('archive', '-o', path.join(ctx, 'source.tar'), commit);
	await run('tar', ['-xf', '../source.tar'], { cwd: tree }); // (a relative name: a tar may read "C:" as another computer)
	fs.rmSync(path.join(ctx, 'source.tar'));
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
	opfor: (options) => buildGame({ ...options, name: 'opfor', commit: options.versions.HLSDK_OPFOR_COMMIT })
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
		const source = path.resolve(option('engine-source', path.join(work, 'pristine-src')));
		const jobs = Number(option('jobs', Math.max(1, Math.floor(os.availableParallelism() / 2))));
		const took = [];
		for (const target of targets) {
			const began = Date.now();
			const dist = await TARGETS[target]({ tool, work, source, versions, jobs });
			took.push(`${target}: ${Math.round((Date.now() - began) / 1000)} s, ${dist}`);
		}
		step(`done\n${took.join('\n')}`);
	} catch (error) {
		console.error(error.message);
		process.exit(1);
	}
}
