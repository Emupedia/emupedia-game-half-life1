#!/usr/bin/env node
// A ONE-TIME measurement, not a routine test: what the screen effects of the game bar (wasm/shell, web/display.js) cost on a machine with a real graphics card, against the
// bar of the design (the 95th-percentile frame time with an effect on is at most 1.15 times the one with no effect, at 1920x1080, and the average stays at 60 frames a
// second or more). It needs the game data (the game data folder, an argument: Hazard Course is started from it) and a Chrome that draws with the graphics
// card, so it is not part of `node --test`; run it again only when the effects or the engine's drawing change.
//
//   node wasm/bench-effects.mjs --data=<the game data folder> [--seconds=15] [--width=1920] [--height=1080] [--headless] [--out=<json file>]
//       [--gpu-time] [--effects=crt,lcd] [--chunk=5] [--rounds=1] [--no-sizes] [--brightness=150]
//
// --gpu-time adds the time the card spends on the display's own work each frame (a timer query around the copy and the effect); --effects, --chunk and --rounds choose which
// effects, how many are measured between two runs with no effect, and how many times the list is repeated; --no-sizes leaves out the Half and Third runs.
//
// --brightness=<percent> measures something else: what the Brightness setting costs (a CSS filter on what shows: the game's canvas, or the display while an effect shows). Every condition
// of --effects (default: crt; and always no effect) is run at 100% and at that percent, the order swapped from round to round, --rounds times (default 4 here), at Full size. It prints,
// for each, the average rate and the 50th, 95th and 99th percentile of the frame time and the share of slow frames, as the mean of the rounds with the lowest and highest round beside
// it, and for each effect the difference between the two brightnesses next to how far the rounds at 100% differ among themselves: a difference inside that spread is noise.
//
// It serves docs/ and the data, starts a Chrome of its own with a window placed off the screen (a visible one, so that the card draws it as it would for a player; --headless
// uses the new headless mode, which may draw in software), starts Hazard Course, leaves it at its first view with no input, and records the frame times of
// requestAnimationFrame for --seconds seconds in each condition: each of the 19 effects at Full picture size, and a few effects at Half and Third. A run with no effect
// comes before and after every few effects (and at the end of each size). The frame times of this page are multiples of the screen's refresh (13.9 ms and 20.8 ms at 144 Hz,
// the game keeps to 72 frames a second), so the 95th percentile of a run with nothing changed moves between two such values from run to run; the reference of an effect
// is therefore the higher of the two runs with no effect around it (both are printed). For each effect it prints the average rate, the 50th, 95th and 99th percentile of the
// frame time, the share of frames that were slower than 1.25 times the median of the runs with no effect (a missed refresh), the ratio of its 95th percentile to its
// reference, and PASS or MISS against the bar (at Full size, the bar's own condition: ratio at most 1.15 and an average of 60 or more).
// Exit code 1 if an effect at Full size misses the bar.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from './serve.mjs';
import { launchChrome, sleep } from './shell/tools/lib/chrome.mjs';

const option = (name, fallback) => process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const data = option('data');
if (!data) {
	console.error('usage: node wasm/bench-effects.mjs --data=<the game data folder> [--seconds=20] [--width=1920] [--height=1080] [--headless] [--out=<json>]');
	process.exit(2);
}
const seconds = Number(option('seconds', 15));
const width = Number(option('width', 1920)), height = Number(option('height', 1080));
const headless = process.argv.includes('--headless') ? 'new' : false;
const out = option('out');
const gpuTime = process.argv.includes('--gpu-time');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const EFFECTS = option('effects')?.split(',') ?? ['crt', 'flatcrt', 'lcd', 'monolcd', 'zfast', 'dotmask', 'phosphor', 'tv', 'tvzero', 'bevel', 'retro', 'bead', 'rgbprinter', 'neon', 'emboss', 'kuwahara', 'grayscale', 'gbgreen', 'sgbgreen'];
const brightness = option('brightness') ? Number(option('brightness')) : null;
const chunk = Number(option('chunk', 5)), rounds = Number(option('rounds', brightness ? 4 : 1));
// [effect, picture size divisor]: a run with no effect between groups of `chunk` effects, so that every effect has one before it and one after it; --rounds repeats the whole list
const group = (effects, divisor) => [['off', divisor], ...effects.map((e) => [e, divisor]), ['off', divisor]];
const CONDITIONS = [['off', 1]];
for (let round = 0; round < rounds; round++) {
	EFFECTS.forEach((effect, i) => {
		CONDITIONS.push([effect, 1]);
		if ((i + 1) % chunk === 0 || i === EFFECTS.length - 1) CONDITIONS.push(['off', 1]);
	});
}
if (!process.argv.includes('--no-sizes')) CONDITIONS.push(...group(['crt', 'dotmask', 'lcd'], 2), ...group(['crt', 'dotmask', 'lcd'], 3));
// [effect, picture size divisor, brightness percent] (the percent is 100 when there is none)
if (brightness) {
	CONDITIONS.length = 0;
	const effects = option('effects') ? EFFECTS : ['crt'];
	for (let round = 0; round < rounds; round++) {
		const order = round % 2 ? [brightness, 100] : [100, brightness];
		for (const effect of new Set(['off', ...effects])) for (const percent of order) CONDITIONS.push([effect, 1, percent]);
	}
}

// --gpu-time: the time the card spends on the display's own work each frame (the copy of the game's canvas and the effect's draw), from a timer query put around them in this
// page. It is the cost of an effect without the noise of the frame times, which are multiples of the refresh and move with whatever else the machine does.
const GPU_TIMER = `(() => {
	const proto = WebGL2RenderingContext.prototype;
	const state = new WeakMap();
	window.__gpuMs = [];
	const info = (gl) => {
		let s = state.get(gl);
		if (!s) { s = { ext: gl.canvas.classList && gl.canvas.classList.contains('display') ? gl.getExtension('EXT_disjoint_timer_query_webgl2') : null, open: null, pending: [] }; state.set(gl, s); }
		return s;
	};
	const collect = (gl, s) => {
		while (s.pending.length) {
			const q = s.pending[0];
			if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
			s.pending.shift();
			if (!gl.getParameter(s.ext.GPU_DISJOINT_EXT)) window.__gpuMs.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
			gl.deleteQuery(q);
		}
	};
	for (const name of ['texSubImage2D', 'texImage2D']) {
		const was = proto[name];
		proto[name] = function (...args) {
			const s = info(this);
			if (s.ext && !s.open && args.length >= 6 && args[args.length - 1] instanceof HTMLCanvasElement) {
				collect(this, s);
				s.open = this.createQuery();
				this.beginQuery(s.ext.TIME_ELAPSED_EXT, s.open);
			}
			return was.apply(this, args);
		};
	}
	const draw = proto.drawArrays;
	proto.drawArrays = function (...args) {
		const r = draw.apply(this, args);
		const s = state.get(this);
		if (s && s.open) { this.endQuery(s.ext.TIME_ELAPSED_EXT); s.pending.push(s.open); s.open = null; }
		return r;
	};
})()`;

const percentile = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];

const site = createServer({ docs: path.join(root, 'docs'), data: path.resolve(data) });
await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${site.address().port}/emupedia-game-half-life1/`;
const chrome = await launchChrome({
	port: 9345, headless,
	args: ['--disable-extensions', '--disable-component-update', '--disable-background-networking', `--window-position=-32000,0`, `--window-size=${width},${height + 120}`, '--force-device-scale-factor=1', '--disable-features=CalculateNativeWinOcclusion', '--ignore-gpu-blocklist'],
});

const shine = (percent) => chrome.evaluate(`(() => { const i = document.getElementById('brightness'); i.value = ${percent}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
const pick = (id, value) => chrome.evaluate(`(() => { const s = document.getElementById(${JSON.stringify(id)}); s.value = ${JSON.stringify(value)}; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
async function frameTimes(ms) {
	const stamps = await chrome.evaluate(`new Promise((resolve) => { const t = []; const end = performance.now() + ${ms}; const tick = (now) => { t.push(now); if (now < end) requestAnimationFrame(tick); else resolve(t); }; requestAnimationFrame(tick); })`);
	const deltas = [];
	for (let i = 1; i < stamps.length; i++) deltas.push(stamps[i] - stamps[i - 1]);
	return deltas.slice(Math.floor(deltas.length * 0.05));                       // (the first 5% settle: a program that was just made, a size that was just taken)
}

const results = [];
let failed = false;
try {
	await chrome.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
	if (gpuTime) await chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: GPU_TIMER });
	// Ask before closing the page is turned off before every load: with it on, a reload while the game runs waits for a question that nobody answers
	await chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: "try { localStorage.setItem('half-life.leave', '0'); } catch { /* storage blocked */ }" });
	await chrome.navigate(url);
	await chrome.waitFor(`document.querySelector('.menu button[data-id]')`);
	const gpu = await chrome.evaluate(`(() => { const gl = document.createElement('canvas').getContext('webgl2'); const e = gl && gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unknown'; })()`);
	console.log(`graphics: ${gpu}\nwindow: ${width}x${height}, ${seconds} s a condition, ${headless ? 'headless' : 'a visible window placed off the screen'}`);
	await chrome.evaluate(`document.querySelector('.menu button[data-id]').click()`, { userGesture: true });
	await chrome.waitFor(`document.getElementById('canvas').width > 0 && /^[1-9]\\d* fps$/.test(document.getElementById('fps')?.textContent || '')`, 240000, 'Hazard Course running');
	await sleep(6000);
	console.log('game running; measuring\n');

	let size = 1, shown = 100;
	for (const [effect, divisor, percent = 100] of CONDITIONS) {
		if (divisor !== size) { await pick('picturesize', String(divisor)); size = divisor; }
		if (percent !== shown) { await shine(percent); shown = percent; }
		await pick('effect', effect);
		await sleep(3500);
		if (gpuTime) await chrome.evaluate(`window.__gpuMs.length = 0`);
		const deltas = await frameTimes(seconds * 1000);
		const sorted = [...deltas].sort((a, b) => a - b);
		const mean = deltas.reduce((a, b) => a + b, 0) / deltas.length;
		const canvas = await chrome.evaluate(`[document.getElementById('canvas').width, document.getElementById('canvas').height]`);
		const gpuSorted = gpuTime ? (await chrome.evaluate(`window.__gpuMs.slice()`)).sort((a, b) => a - b) : [];
		results.push({
			effect, divisor, percent, canvas, frames: deltas.length, fps: 1000 / mean, p50: percentile(sorted, 50), p95: percentile(sorted, 95), p99: percentile(sorted, 99), deltas,
			gpuFrames: gpuSorted.length, gpuMedian: gpuSorted.length ? percentile(gpuSorted, 50) : null, gpuP95: gpuSorted.length ? percentile(gpuSorted, 95) : null,
		});
		process.stdout.write('.');
	}
	console.log('\n');

	if (brightness) {
		// per condition: the runs at one brightness, as the mean of the rounds with the lowest and the highest round beside it
		const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
		const reference = median(results.filter((r) => r.effect === 'off' && r.percent === 100).map((r) => r.p50));
		for (const r of results) r.slow = (r.deltas.filter((d) => d > 1.25 * reference).length / r.deltas.length) * 100;
		const cell = (runs, f, digits) => {
			const values = runs.map(f);
			return `${(values.reduce((a, b) => a + b, 0) / values.length).toFixed(digits)} (${Math.min(...values).toFixed(digits)}-${Math.max(...values).toFixed(digits)})`;
		};
		const metrics = [['avg fps', (r) => r.fps, 1], ['p50 ms', (r) => r.p50, 2], ['p95 ms', (r) => r.p95, 2], ['p99 ms', (r) => r.p99, 2], ['slow %', (r) => r.slow, 1]];
		const widths = [14, 8, ...metrics.map(() => 24)];
		const row = (cells) => cells.map((c, i) => String(c).padEnd(widths[i])).join('');
		console.log(row(['condition', 'bright', ...metrics.map(([name]) => name + ' mean (low-high)')]));
		const summary = [];
		for (const effect of [...new Set(results.map((r) => r.effect))]) {
			const at = (percent) => results.filter((r) => r.effect === effect && r.percent === percent);
			for (const percent of [100, brightness]) console.log(row([effect === 'off' ? 'no effect' : effect, `${percent}%`, ...metrics.map(([, f, digits]) => cell(at(percent), f, digits))]));
			const mean = (percent, f) => at(percent).reduce((a, r) => a + f(r), 0) / at(percent).length;
			const spread = (f) => Math.max(...at(100).map(f)) - Math.min(...at(100).map(f));
			summary.push({ effect, ...Object.fromEntries(metrics.map(([name, f]) => [name, { difference: mean(brightness, f) - mean(100, f), spreadAt100: spread(f) }])) });
		}
		console.log(`\nthe filter at ${brightness}% against 100%, with how far the ${rounds} rounds at 100% differ among themselves (a difference inside that spread is noise):`);
		for (const entry of summary) {
			console.log(`  ${entry.effect === 'off' ? 'no effect' : entry.effect}: ${metrics.map(([name, , digits]) => `${name} ${entry[name].difference >= 0 ? '+' : ''}${entry[name].difference.toFixed(digits)} (spread ${entry[name].spreadAt100.toFixed(digits)})`).join(', ')}`);
		}
		if (out) fs.writeFileSync(out, `${JSON.stringify({ gpu, width, height, seconds, rounds, brightness, summary, rows: results.map(({ deltas, ...rest }) => rest) }, null, 2)}\n`);
	} else {
		// the reference of a run is the higher 95th percentile of the two runs with no effect nearest to it, before and after, at the same picture size
		const off = (i, step) => { for (let j = i + step; j >= 0 && j < results.length; j += step) if (results[j].effect === 'off' && results[j].divisor === results[i].divisor) return results[j]; return null; };
		const offs = results.filter((r) => r.effect === 'off');
		const medianOff = (divisor) => { const runs = offs.filter((r) => r.divisor === divisor).map((r) => r.p50).sort((a, b) => a - b); return runs[Math.floor(runs.length / 2)]; };
		const rows = results.map((r, i) => {
			const before = off(i, -1), after = off(i, 1);
			const reference = r.effect === 'off' ? null : Math.max(before.p95, after.p95);
			const ratio = reference === null ? null : r.p95 / reference;
			const slow = (r.deltas.filter((d) => d > 1.25 * medianOff(r.divisor)).length / r.deltas.length) * 100;
			const verdict = r.effect === 'off' ? '' : r.divisor === 1 ? (ratio <= 1.15 && r.fps >= 60 ? 'PASS' : 'MISS') : '(info)';
			if (verdict === 'MISS') failed = true;
			const { deltas, ...rest } = r;
			return { ...rest, reference, ratio, slow, verdict };
		});
		const line = (cells) => cells.map((c, i) => String(c).padEnd([18, 6, 11, 9, 8, 8, 8, 8, 9, 7, 9, 9][i])).join('');
		console.log(line(['condition', 'size', 'canvas', 'avg fps', 'p50 ms', 'p95 ms', 'p99 ms', 'slow %', 'ref p95', 'ratio', ...(gpuTime ? ['gpu med', 'gpu p95'] : [])]) + 'bar');
		for (const r of rows) {
			console.log(line([r.effect === 'off' ? 'no effect' : r.effect, r.divisor === 1 ? 'Full' : r.divisor === 2 ? 'Half' : 'Third', r.canvas.join('x'), r.fps.toFixed(1), r.p50.toFixed(2), r.p95.toFixed(2), r.p99.toFixed(2), r.slow.toFixed(1),
				r.reference === null ? '' : r.reference.toFixed(2), r.ratio === null ? '' : r.ratio.toFixed(2),
				...(gpuTime ? [r.gpuMedian === null ? '' : r.gpuMedian.toFixed(2), r.gpuP95 === null ? '' : r.gpuP95.toFixed(2)] : [])]) + r.verdict);
		}
		const fullOffs = offs.filter((r) => r.divisor === 1);
		console.log(`
	no effect at Full, the ${fullOffs.length} runs: p95 ${fullOffs.map((r) => r.p95.toFixed(1)).join(', ')} ms; avg ${fullOffs.map((r) => r.fps.toFixed(0)).join(', ')} fps`);
		const missed = rows.filter((r) => r.verdict === 'MISS');
		console.log(missed.length ? `MISSED the bar: ${missed.map((r) => r.effect).join(', ')}` : 'every effect at Full size meets the bar');
		if (out) fs.writeFileSync(out, `${JSON.stringify({ gpu, width, height, seconds, rows }, null, 2)}\n`);
	}
} catch (error) {
	console.error(`measurement failed: ${error.message}`);
	failed = true;
} finally {
	await chrome.close();
	await new Promise((resolve) => site.close(resolve));
}
process.exit(failed ? 1 : 0);
