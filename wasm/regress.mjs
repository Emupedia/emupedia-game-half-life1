#!/usr/bin/env node
// The regression harness: plays several builds of the page side by side and judges each against the first, the baseline. Before an engine built another way (another compiler, other options) goes to
// players. It needs the game data, a graphics card and a computer doing little else, and takes hours; it is not part of `node --test`.
//
//   node wasm/regress.mjs --data=<the game data folder> --build=<name>=<source> --build=<name>=<source> ... [--out=<folder>] [--suites=static,boot,maps,determinism,saves,speed,sound,checks]
//                         [--entries=hc,uplink,dayone,hl1,opfor] [--maps=<n>] [--rounds=7] [--quiet=30]
//
// A source is rev:<commit> (the docs/ of that commit), work:<folder> (a folder that build.mjs wrote into with --work, packed; what it did not build is taken from ../hl1-engine-build) or site:<folder> (a site as
// it is, such as docs). The first build is the baseline. --maps takes only the first n maps of each entry (for a quick look). The report is <out>/report.md, with results.json, the pictures that differ and
// the logs of the checks beside it. regress/analyze.mjs holds the judgements, regress/suites.mjs the suites.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pack } from './pack-web.mjs';
import { parseBuild, report, verdict } from './regress/analyze.mjs';
import { dataFor } from './regress/data.mjs';
import { serveSite } from './regress/browser.mjs';
import { entryMaps, SUITES } from './regress/suites.mjs';

const wasm = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(wasm, '..');
const engineWork = path.join(root, '..', 'hl1-engine-build');

// the folder of a build's site, made where it has to be
function siteOf(build, out) {
	if (build.kind === 'site') return path.resolve(build.at);
	const folder = path.join(out, 'sites', build.name);
	fs.rmSync(folder, { recursive: true, force: true });
	fs.mkdirSync(folder, { recursive: true });
	if (build.kind === 'rev') {
		execFileSync('git', ['-C', root, 'archive', '-o', path.join(folder, 'docs.tar'), build.at, 'docs']);
		execFileSync('tar', ['-xf', 'docs.tar'], { cwd: folder }); // (a relative name: a tar may read "C:" as another computer)
		fs.rmSync(path.join(folder, 'docs.tar'));
	} else {
		const own = path.resolve(build.at), from = (name) => (fs.existsSync(path.join(own, name, 'dist')) ? path.join(own, name, 'dist') : path.join(engineWork, name, 'dist'));
		pack({ engine: path.join(root, '..', 'xash3d-fwgs-yohimik.git', 'browser-1.2.2'), rebuilt: from('patched'), hlsdk: from('hlsdk'), opfor: from('opfor'), shell: path.join(wasm, 'shell', 'web'), out: path.join(folder, 'docs'), report: path.join(folder, 'published-files.md') });
	}
	return path.join(folder, 'docs');
}

const option = (name, fallback) => process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;

async function main() {
	const builds = process.argv.slice(2).filter((a) => a.startsWith('--build=')).map((a) => parseBuild(a.slice('--build='.length)));
	const data = option('data');
	if (!data || builds.length < 2) throw new Error('usage: node wasm/regress.mjs --data=<the game data folder> --build=<name>=rev:<commit>|work:<folder>|site:<folder> (two or more; the first is the baseline) [--out=] [--suites=] [--entries=] [--maps=] [--rounds=] [--quiet=]');
	const out = path.resolve(option('out', path.join(engineWork, 'regress', new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-'))));
	const names = option('suites', Object.keys(SUITES).join(',')).split(',');
	const unknown = names.find((name) => !SUITES[name]);
	if (unknown) throw new Error(`there is no suite ${unknown}: ${Object.keys(SUITES).join(', ')}`);
	fs.mkdirSync(out, { recursive: true });

	const began = Date.now(), results = [], took = [];
	let last = began;
	const stamp = () => new Date().toTimeString().slice(0, 8);
	const ctx = {
		data: path.resolve(data), out, results,
		rounds: Number(option('rounds', 7)), quiet: Number(option('quiet', 30)),
		builds: builds.map((build) => ({ ...build, site: null })),
		add(result) {
			results.push(result);
			if (result.status === 'fail' || result.status === 'warn') console.log(`[${stamp()}]   ${result.status === 'fail' ? 'FAIL' : 'warn'} ${result.build} ${result.suite} ${result.name}: ${result.detail ?? ''}`.slice(0, 400));
		},
		step(text) {
			const now = Date.now();
			console.log(`[${stamp()}] ${text} (${Math.round((now - last) / 1000)} s)`);
			took.push({ text, seconds: (now - last) / 1000 });
			last = now;
			write();
		}
	};
	const write = () => { // (at every step: a run that is stopped leaves what it found)
		fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ builds, results }, null, '\t'));
		const facts = `Computer: ${os.cpus()[0].model.trim()}, ${os.cpus().length} threads.`;
		const maps = ctx.entries ? [`Maps an entry: ${ctx.entries.map((id) => `${id} ${ctx.maps[id].length}`).join(', ')}. Suites: ${names.join(', ')}.`] : [];
		fs.writeFileSync(path.join(out, 'report.md'), report({ baseline: builds[0].name, builds: builds.map((b) => b.name), results, seconds: (Date.now() - began) / 1000, notes: [facts, ...maps] }));
	};
	ctx.baseline = ctx.builds[0];
	ctx.candidates = ctx.builds.slice(1);
	for (const build of ctx.builds) build.site = siteOf(build, out);
	ctx.step('the sites are ready');

	const servers = new Map();
	for (const build of ctx.builds) {
		build.data = await dataFor(build.site, ctx.data, path.join(out, 'data', build.name)); // (a build that was published with older data takes that)
		servers.set(build.name, await serveSite(build.site, build.data));
	}
	ctx.url = (build) => servers.get(build.name).url;
	const maps = await entryMaps(ctx.data), limit = Number(option('maps', 0));
	ctx.entries = option('entries', Object.keys(maps).join(',')).split(',');
	ctx.maps = Object.fromEntries(Object.entries(maps).map(([id, list]) => [id, limit ? list.slice(0, limit) : list]));
	ctx.step(`maps: ${ctx.entries.map((id) => `${id} ${ctx.maps[id].length}`).join(', ')}`);

	try {
		for (const name of names) {
			console.log(`[${stamp()}] ---- ${name}`);
			try {
				await SUITES[name](ctx);
			} catch (error) {
				ctx.add({ suite: name, name: 'the suite itself', build: ctx.candidates.map((b) => b.name).join(','), status: 'fail', detail: error.stack?.split('\n').slice(0, 3).join(' ') ?? error.message });
			}
			ctx.step(`${name} done`);
		}
	} finally {
		for (const server of servers.values()) server.close();
		write();
	}
	console.log('\nslowest steps:');
	for (const step of [...took].sort((a, b) => b.seconds - a.seconds).slice(0, 8)) console.log(`  ${Math.round(step.seconds)} s  ${step.text}`);
	for (const build of ctx.candidates) console.log(`${build.name}: ${verdict(results.filter((r) => r.build === build.name)).word}`);
	console.log(`report: ${path.join(out, 'report.md')}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	main().catch((error) => {
		console.error(error.message);
		process.exit(1);
	});
}
