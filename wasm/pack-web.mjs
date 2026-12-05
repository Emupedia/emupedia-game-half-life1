#!/usr/bin/env node
// Writes the published site into docs/ at the root of the repository, the folder GitHub Pages serves, and records where every file came
// from in wasm/docs/published-files.md. The folder is replaced as a whole.
//
//   node wasm/pack-web.mjs [--engine=<webxash3d 1.2.2 browser build>] [--out=docs]
//
// The engine and game libraries are not built here: they are the verified 1.2.2 build (see wasm/README.md), and every one of them is
// checked against that build's SHA256SUMS before anything is touched.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const wasm = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(wasm, '..');
const web = path.join(wasm, 'web');

const engineBuild = { source: 'this repository at f85aa0c8 (Xash3D FWGS with the webxash3d browser commits)', tools: 'emsdk 4.0.23' };
const gameBuild = { source: 'FWGS/hlsdk-portable at 8f97b6c9 (wasm/hlsdk-portable)', tools: 'emsdk 4.0.17' };

export const ENGINE_FILES = [
	{ from: 'xash3d/raw.js', to: 'xash3d/raw.js', ...engineBuild },
	{ from: 'xash3d/xash.wasm', to: 'xash3d/xash.wasm', ...engineBuild },
	{ from: 'xash3d/filesystem_stdio.wasm', to: 'xash3d/filesystem_stdio.wasm', ...engineBuild },
	{ from: 'xash3d/libref_webgl2.wasm', to: 'xash3d/libref_webgl2.wasm', ...engineBuild },
	{ from: 'xash3d/libmenu.wasm', to: 'xash3d/libmenu.wasm', ...engineBuild, source: `${engineBuild.source}, menu from 3rdparty/mainui 0659b939` },
	{ from: 'xash3d/valve/extras.pk3', to: 'xash3d/valve/extras.pk3', ...engineBuild, source: `${engineBuild.source}, fonts and menu pictures from 3rdparty/extras/xash-extras 0c83a63d` },
	{ from: 'hlsdk/valve/dlls/hl_emscripten_wasm32.wasm', to: 'hlsdk/dlls/hl_emscripten_wasm32.wasm', ...gameBuild },
	{ from: 'hlsdk/valve/cl_dlls/client_emscripten_wasm32.wasm', to: 'hlsdk/cl_dlls/client_emscripten_wasm32.wasm', ...gameBuild }
];

const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const contains = (folder, other) => {
	const r = path.relative(folder, other);
	return r === '' || (!r.startsWith('..') && !path.isAbsolute(r));
};

function checkedBuild(engine) {
	const sums = new Map(fs.readFileSync(path.join(engine, 'SHA256SUMS'), 'utf8').split('\n').filter(Boolean)
		.map((line) => [line.slice(66).trim().replace(/^\*?(\.\/)?/, ''), line.slice(0, 64)]));
	for (const { from } of ENGINE_FILES) {
		const file = path.join(engine, from);
		if (!fs.existsSync(file) || sha256(file) !== sums.get(from)) throw new Error(`${from} does not match SHA256SUMS in ${engine}`);
	}
}

const filesUnder = (dir) => fs.readdirSync(dir, { recursive: true, withFileTypes: true })
	.filter((entry) => entry.isFile())
	.map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)).replace(/\\/g, '/'))
	.sort();

function origin(file) {
	const built = ENGINE_FILES.find((f) => f.to === file);
	if (built) return [built.source, built.tools];
	if (file.startsWith('images/')) return ['the old Emupedia page (emupedia-game-half-life1-old at 77dd4c9)', 'copied'];
	if (file.startsWith('.')) return ['wasm/pack-web.mjs', 'written'];
	return [`wasm/web/${file}`, 'copied'];
}

export function pack({ engine, out, report }) {
	out = path.resolve(out);
	if (contains(out, root) || contains(wasm, out) || path.dirname(out) === out) throw new Error(`refusing to empty ${out}: it is, or holds, the sources`);
	// .nojekyll is the mark of a folder this script wrote: anything else that has files in it is someone's work
	if (fs.existsSync(out) && fs.readdirSync(out).length && !fs.existsSync(path.join(out, '.nojekyll'))) {
		throw new Error(`refusing to empty ${out}: it holds files and has no .nojekyll, so this script did not write it`);
	}
	checkedBuild(engine);

	fs.rmSync(out, { recursive: true, force: true });
	fs.cpSync(web, out, { recursive: true });
	for (const { from, to } of ENGINE_FILES) {
		fs.mkdirSync(path.dirname(path.join(out, to)), { recursive: true });
		fs.copyFileSync(path.join(engine, from), path.join(out, to));
	}
	// without .nojekyll GitHub Pages runs Jekyll over the folder; and git must not change a byte of what was checked
	fs.writeFileSync(path.join(out, '.nojekyll'), '');
	fs.writeFileSync(path.join(out, '.gitattributes'), '* -text\n*.wasm -diff\nxash3d/raw.js -diff\n');

	const rows = filesUnder(out).map((file) => {
		const [source, tools] = origin(file);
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
	const engine = path.resolve(option('engine', path.join(root, '..', 'xash3d-fwgs-yohimik.git', 'browser-1.2.2')));
	const out = path.resolve(option('out', path.join(root, 'docs')));
	try {
		const count = pack({ engine, out, report: path.join(wasm, 'docs', 'published-files.md') });
		console.log(`wrote ${count} files to ${out}`);
	} catch (error) {
		console.error(error.message);
		process.exit(1);
	}
}
