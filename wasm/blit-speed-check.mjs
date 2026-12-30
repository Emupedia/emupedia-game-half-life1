#!/usr/bin/env node
// A ONE-TIME check, not a routine test: the software renderer's time for a frame, the site of a build before a change of its output beside the site as it is now. It needs the game data and a
// Chrome with a graphics card.
//
//   node wasm/blit-speed-check.mjs --data=<the game data folder> --old=<the older site> [--docs=<folder>] [--rounds=3]
//
// Each round starts Hazard Course in the old site and then in the new one, and times the engine's frames (its requestAnimationFrame callbacks over 1 ms) in game, with the console open and on
// the menu. Each scene's median over the rounds: the new may take 1.10 times the old's at most (what two measurements of one build differ by). Exit code 1 where one takes more.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openBrowser, serveSite, sleep } from './regress/browser.mjs';

const option = (name, fallback) => process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const data = option('data', process.env.HL_DATA), old = option('old');
if (!data || !old) {
	console.error('usage: node wasm/blit-speed-check.mjs --data=<the game data folder> --old=<the older site> [--docs=<folder>] [--rounds=3]');
	process.exit(2);
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sites = { old: path.resolve(old), new: path.resolve(option('docs', path.join(root, 'docs'))) };
const rounds = Number(option('rounds', 3));
const HOOK = `(() => { const raf = window.requestAnimationFrame.bind(window); window.__frames = []; window.requestAnimationFrame = (callback) => raf((t) => { const s = performance.now(); callback(t); const took = performance.now() - s; if (took > 1) window.__frames.push(took); }); })()`;
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
const time = async (session) => {
	await sleep(1500);
	await session.chrome.evaluate('window.__frames = []');
	await sleep(5000);
	return median(await session.chrome.evaluate('window.__frames'));
};

const times = { old: { game: [], console: [], menu: [] }, new: { game: [], console: [], menu: [] } };
for (let round = 0; round < rounds; round++) {
	for (const [name, site] of Object.entries(sites)) {
		const server = await serveSite(site, path.resolve(data));
		const session = await openBrowser({ width: 1421, height: 978, renderer: 'soft', freeze: false });
		try {
			await session.start(server.url, 'hc');
			await sleep(3000);
			await session.command('impulse 101');
			await session.chrome.evaluate(HOOK);
			times[name].game.push(await time(session));
			await session.command('toggleconsole');
			times[name].console.push(await time(session));
			await session.command('toggleconsole');
			await sleep(500);
			for (const type of ['keyDown', 'keyUp']) await session.chrome.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
			times[name].menu.push(await time(session));
			console.log(`${new Date().toTimeString().slice(0, 8)} round ${round + 1} ${name}: game ${times[name].game.at(-1).toFixed(1)} ms, console ${times[name].console.at(-1).toFixed(1)} ms, menu ${times[name].menu.at(-1).toFixed(1)} ms`);
		} finally {
			await session.close();
			await server.close();
		}
	}
}
let failed = false;
for (const scene of ['game', 'console', 'menu']) {
	const a = median(times.old[scene]), b = median(times.new[scene]), ratio = a ? b / a : Infinity;
	const ok = ratio <= 1.1;
	failed ||= !ok;
	console.log(`${ok ? 'ok   ' : 'MISS '} ${scene}: ${b.toFixed(1)} ms a frame against ${a.toFixed(1)} (${((ratio - 1) * 100).toFixed(0)}%)`);
}
process.exit(failed ? 1 : 0);
