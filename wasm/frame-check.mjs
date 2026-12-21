#!/usr/bin/env node
// A ONE-TIME measurement, not a routine test: how fast the real game draws one chosen view, the same way every time, so that two runs on two states of the computer (before and after an
// update, a driver, a setting) can be compared. It needs the game data (the game data folder, an argument) and a Chrome with a graphics card, so it is not part of `node --test`.
//
//   node wasm/frame-check.mjs --data=<the game data folder> [--docs=<folder to serve instead of docs/>] [--entry=hl1] [--map=<map>] [--view="<steps>"]
//       [--seconds=20] [--width=1920] [--height=1080] [--mode=vsync|uncapped|both] [--quiet=40] [--label=<text>] [--log=<file>] [--keep=<folder>] [--no-facts]
//
// The view: the entry (--entry, a button of the menu) is started, then --map (a console `map` command) is loaded, then the steps of --view are run, and the view is left alone for a few seconds
// before it is measured. A step is a console command of the engine, or `wait:<ms>`; they are separated by `;`. The player moves by time, not by frame, so the same steps end in the same place at
// any frame rate: `sv_cheats 1;noclip;+forward;wait:1500;-forward;+left;wait:400;-left` goes 1.5 seconds ahead through the walls and turns about 80 degrees (cl_yawspeed 210 a second). To find
// the steps of a view that is slow: stand in it, and note the console's `viewpos` (origin and angles) next to the steps that bring the player there from the start of the map.
//
// Two modes. vsync is the page as a player has it: the engine draws once for every refresh of the screen it can keep up with (the frame times are multiples of the refresh, 6.9 ms at 144 Hz:
// a view that costs a little more than that falls from 144 to 72 frames a second at once). uncapped (the browser is told not to wait for the screen) measures how many frames the view could
// draw a second: a number that moves in small steps, which is what a comparison needs. For each it prints the average rate, the 50th, 95th and 99th percentile of the frame time, the share of
// frames that were slower than 1.25 times the median, the game's own frame counter, and the processor time that the browser spends for a frame (the page's process, the graphics process).
//
// A run waits until the whole computer is at most --quiet percent busy (default 40, for at most 4 minutes): other programs on it change the frame times more than most updates do. --log=<file>
// adds a line of JSON to that file for each mode: the numbers, the label, and what the computer is (Windows build, the last updates, the graphics cards and drivers, the power plan, whether
// virtualization-based security runs, the Gaming Services package, Defender's platform), so that a list of runs says what each was. --no-facts leaves the last out. --keep=<folder> saves a
// picture of the view.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from './serve.mjs';
import { facts, waitQuiet } from './computer-facts.mjs';
import { launchChrome, sleep } from './shell/tools/lib/chrome.mjs';

const option = (name, fallback) => process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const data = option('data');
if (!data) {
	console.error('usage: node wasm/frame-check.mjs --data=<the game data folder> [--docs=<folder>] [--entry=hl1] [--map=<map>] [--view="<steps>"] [--seconds=20] [--width=1920] [--height=1080]\n'
		+ '       [--mode=vsync|uncapped|both] [--quiet=40] [--label=<text>] [--log=<file>] [--keep=<folder>] [--no-facts]');
	process.exit(2);
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const docs = path.resolve(option('docs', path.join(root, 'docs')));
const entry = option('entry', 'hl1'), map = option('map', ''), view = option('view', '');
const seconds = Number(option('seconds', 20)), width = Number(option('width', 1920)), height = Number(option('height', 1080));
const mode = option('mode', 'vsync'), modes = mode === 'both' ? ['vsync', 'uncapped'] : [mode];
const quiet = Number(option('quiet', 40)), label = option('label', ''), logFile = option('log'), keep = option('keep');
const glStats = process.argv.includes('--gl-stats'), glAblate = process.argv.includes('--gl-ablate');
if (!modes.every((m) => ['vsync', 'uncapped'].includes(m))) { console.error('--mode is vsync, uncapped or both'); process.exit(2); }

// --gl-stats: every call that the page makes to WebGL is counted (and the bytes that go to buffers and textures), so that a view can be told by what it asks of the graphics process. It slows the
// page a little: compare the frame times of runs that all have it, or all have not.
const GL_COUNTERS = `(() => {
	const calls = {}, ms = {}, params = {}; let bytes = 0;
	const names = {};
	for (const k in WebGL2RenderingContext) { const v = WebGL2RenderingContext[k]; if (typeof v === 'number' && !(v in names)) names[v] = k; }
	// the bytes that a call sends: a size, or the part of a view that is named by an offset and a length (the engine hands over the whole memory of the program with both)
	const sent = (data, offset, length) => typeof data === 'number' ? data : data ? (length ? length : Math.max(0, (data.length ?? data.byteLength) - (offset || 0))) * (data.BYTES_PER_ELEMENT || 1) : 0;
	for (const C of [WebGL2RenderingContext, WebGLRenderingContext]) {
		const proto = C.prototype;
		for (const name of Object.getOwnPropertyNames(proto)) {
			const d = Object.getOwnPropertyDescriptor(proto, name);
			if (!d || typeof d.value !== 'function' || name === 'constructor') continue;
			const orig = d.value;
			Object.defineProperty(proto, name, { ...d, value: function (...args) {
				calls[name] = (calls[name] || 0) + 1;
				if (name === 'getParameter') { const p = names[args[0]] || String(args[0]); params[p] = (params[p] || 0) + 1; }
				else if (name === 'bufferData') bytes += sent(args[1], args[3], args[4]);
				else if (name === 'bufferSubData') bytes += sent(args[2], args[3], args[4]);
				else if (name === 'texImage2D' && args.length >= 9) bytes += args[3] * args[4] * 4;
				else if (name === 'texSubImage2D' && args.length >= 9) bytes += args[4] * args[5] * 4;
				const t = performance.now();
				const result = orig.apply(this, args);
				ms[name] = (ms[name] || 0) + (performance.now() - t);
				return result;
			} });
		}
	}
	window.__glSnap = () => JSON.parse(JSON.stringify({ calls, ms, params, bytes }));
})()`;
// --gl-ablate: a layer over the WebGL calls, to find which kind of call a view pays for. window.__ablate(skip, dedupe) says what it does from then on: skip lists the kinds of call that are not made at all (draw
// stands for every drawing call; getParameter gives the last answer it gave for the same question), dedupe lists the kinds whose repeats are not made (bindBuffer of the buffer that is bound, bindVertexArray of the
// array that is bound, enableVertexAttribArray of an attribute that is on, vertexAttribPointer of the same pointer). What is drawn then may be wrong: it is for the frame times, which show what the calls cost.
const GL_ABLATE = `(() => {
	let skip = new Set(), dedupe = new Set(), vao = 'none';
	const bound = {}, lastParam = {}, pointers = new Map(), enabled = new Map();
	window.__ablate = (s, d) => { skip = new Set(s); dedupe = new Set(d); for (const k of Object.keys(bound)) delete bound[k]; pointers.clear(); enabled.clear(); return [...skip].join('+') + ' | ' + [...dedupe].join('+'); };
	const proto = WebGL2RenderingContext.prototype;
	const wrap = (name, make) => { const d = Object.getOwnPropertyDescriptor(proto, name); const orig = d.value; Object.defineProperty(proto, name, { ...d, value: make(orig) }); };
	const vaoKey = (v) => (v == null ? 'none' : (v.__id ??= 'v' + Math.random()));
	wrap('getParameter', (orig) => function (p) { if (skip.has('getParameter') && p in lastParam) return lastParam[p]; return (lastParam[p] = orig.call(this, p)); });
	wrap('bindVertexArray', (orig) => function (v) { if (skip.has('bindVertexArray')) return; if (dedupe.has('bindVertexArray') && vaoKey(v) === vao) return; vao = vaoKey(v); return orig.call(this, v); });
	wrap('bindBuffer', (orig) => function (target, b) { const key = target === this.ELEMENT_ARRAY_BUFFER ? 'E' + vao : String(target); if (skip.has('bindBuffer')) return; if (dedupe.has('bindBuffer') && bound[key] === b) return; bound[key] = b; return orig.call(this, target, b); });
	wrap('enableVertexAttribArray', (orig) => function (i) { if (skip.has('enableVertexAttribArray')) return; const set = enabled.get(vao) || enabled.set(vao, new Set()).get(vao); if (dedupe.has('enableVertexAttribArray') && set.has(i)) return; set.add(i); return orig.call(this, i); });
	wrap('vertexAttribPointer', (orig) => function (i, size, type, norm, stride, offset) { if (skip.has('vertexAttribPointer')) return; const key = vao + '|' + i, sig = [size, type, norm, stride, offset, bound[String(this.ARRAY_BUFFER)] ? (bound[String(this.ARRAY_BUFFER)].__id ??= Math.random()) : 0].join(); if (dedupe.has('vertexAttribPointer') && pointers.get(key) === sig) return; pointers.set(key, sig); return orig.call(this, i, size, type, norm, stride, offset); });
	wrap('bufferData', (orig) => function (...a) { if (skip.has('bufferData')) return; return orig.apply(this, a); });
	for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) wrap(name, (orig) => function (...a) { if (skip.has('draw')) return; return orig.apply(this, a); });
})()`;

const GL_GROUPS = [
	['draw', /^(drawArrays|drawElements|drawArraysInstanced|drawElementsInstanced|drawRangeElements)$/], ['bindTexture', /^bindTexture$/], ['uniform', /^uniform/], ['useProgram', /^useProgram$/],
	['buffer', /^(bindBuffer|bufferData|bufferSubData|bindVertexArray)$/], ['attrib', /^(vertexAttrib|enableVertexAttribArray|disableVertexAttribArray)/], ['upload', /^(texImage|texSubImage|compressedTex)/],
	['state', /^(enable|disable|blendFunc|blendEquation|depthFunc|depthMask|colorMask|cullFace|frontFace|viewport|scissor|polygonOffset|stencil|activeTexture|texParameter|pixelStorei|clear)/],
	['sync', /^(getError|getParameter|readPixels|finish|flush|getUniformLocation|getAttribLocation|get[A-Z]\w*Parameter|getProgramInfoLog|getShaderInfoLog)$/],
];

const stamp = () => new Date().toTimeString().slice(0, 8);
const say = (text) => console.log(`${stamp()}  ${text}`);
const pct = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];

const site = createServer({ docs, data: path.resolve(data) });
await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${site.address().port}/emupedia-game-half-life1/`;
const computer = facts();
if (computer) say(`computer: ${computer.windows}; updates ${computer.updates.join(', ')}; ${computer.video.join(' | ')}`);

async function measure(which) {
	const port = 9400 + Math.floor(Math.random() * 90);
	const chrome = await launchChrome({
		port, headless: false,
		args: ['--disable-extensions', '--disable-component-update', '--disable-background-networking', '--window-position=-32000,0', `--window-size=${width},${height + 120}`, '--force-device-scale-factor=1',
			'--disable-features=CalculateNativeWinOcclusion', '--ignore-gpu-blocklist', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling',
			...(which === 'uncapped' ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : [])],
	});
	// the processor time of the browser's processes (the DevTools connection of the browser, which the page's own cannot ask)
	const processTimes = async () => {
		const info = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
		const ws = new WebSocket(info.webSocketDebuggerUrl);
		await new Promise((resolve) => ws.addEventListener('open', resolve, { once: true }));
		const result = await new Promise((resolve) => { ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (d.id === 1) resolve(d.result); }); ws.send(JSON.stringify({ id: 1, method: 'SystemInfo.getProcessInfo' })); });
		ws.close();
		const sum = {};
		for (const p of result.processInfo) sum[p.type] = (sum[p.type] || 0) + p.cpuTime;
		return sum;
	};
	const command = (text) => chrome.evaluate(`__mod.ccall('Cmd_ExecuteString', null, ['string'], [${JSON.stringify(text)}])`);
	const cvar = (name) => chrome.evaluate(`__mod.ccall('Wasm_CvarValue', 'number', ['string'], [${JSON.stringify(name)}])`);
	try {
		await chrome.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
		await chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('half-life.leave', '0'); localStorage.setItem('hl1-intro-seen', '1'); } catch {}` });
		if (glStats) await chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: GL_COUNTERS });
		if (glAblate) await chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: GL_ABLATE });
		await chrome.navigate(url);
		await chrome.waitFor(`document.querySelector('.menu button[data-id="${entry}"]')`, 30000, 'the menu');
		await chrome.evaluate(`(() => { const orig = globalThis.Xash3D; globalThis.Xash3D = (o) => { const f = o.onRuntimeInitialized; o.onRuntimeInitialized = function () { window.__mod = this; return f.call(this); }; return orig(o); }; })()`);
		await chrome.evaluate(`document.querySelector('.menu button[data-id="${entry}"]').click()`, { userGesture: true });
		const awake = setInterval(() => chrome.send('Page.bringToFront').catch(() => {}), 3000);
		const pendingSteps = [];
		try {
			await chrome.waitFor(`window.__mod && document.getElementById('canvas').width > 0`, 480000, `${entry} running`);
			await sleep(6000);
			if (map) { say(`${which}: loading ${map}`); await command(`map ${map}`); await sleep(9000); }
			pendingSteps.push(...view.split(';').map((t) => t.trim()).filter(Boolean));
		} finally { clearInterval(awake); }
		const samples = [];
		const browser = await chrome.evaluate(`navigator.userAgent.split('Chrome/')[1].split(' ')[0]`);
		const gpu = await chrome.evaluate(`(() => { const gl = document.createElement('canvas').getContext('webgl2'); const e = gl && gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unknown'; })()`);
		const cpu = () => os.cpus().reduce((a, c) => [a[0] + Object.values(c.times).reduce((x, y) => x + y, 0), a[1] + c.times.idle], [0, 0]);
		/** Measures the view as it is now for `secs` seconds. */
		const sample = async (name, secs) => {
			const cvars = { gl_vsync: await cvar('gl_vsync'), fps_max: await cvar('fps_max') };
			const gl0 = glStats ? await chrome.evaluate('window.__glSnap()') : null;
			const busy0 = cpu(), proc0 = await processTimes();
			const r = await chrome.evaluate(`new Promise((resolve) => {
				const stamps = [], counter = [], end = performance.now() + ${secs * 1000};
				const timer = setInterval(() => { const m = /^(\\d+) fps/.exec(document.getElementById('fps')?.textContent || ''); if (m) counter.push(Number(m[1])); }, 500);
				const tick = (now) => { stamps.push(now); if (now < end) requestAnimationFrame(tick); else { clearInterval(timer); resolve({ stamps, counter }); } };
				requestAnimationFrame(tick);
			})`);
			const busy1 = cpu(), proc1 = await processTimes();
			const gl1 = glStats ? await chrome.evaluate('window.__glSnap()') : null;
			const gaps = [];
			for (let i = 1; i < r.stamps.length; i++) gaps.push(r.stamps[i] - r.stamps[i - 1]);
			const sorted = gaps.slice(Math.floor(gaps.length * 0.05)).sort((x, y) => x - y);
			const mean = sorted.reduce((x, y) => x + y, 0) / sorted.length, p50 = pct(sorted, 50);
			const counter = [...r.counter].sort((x, y) => x - y);
			const frames = r.stamps.length - 1;
			const perFrame = (type) => (1000 * ((proc1[type] || 0) - (proc0[type] || 0))) / frames;
			let gl = null;
			if (gl0 && gl1) {
				const per = {}, msPer = {}, paramsPer = {};
				for (const [call, n] of Object.entries(gl1.calls)) per[call] = (n - (gl0.calls[call] || 0)) / frames;
				for (const [call, t] of Object.entries(gl1.ms)) msPer[call] = (t - (gl0.ms[call] || 0)) / frames;
				for (const [p, n] of Object.entries(gl1.params)) paramsPer[p] = (n - (gl0.params[p] || 0)) / frames;
				const groups = {};
				for (const [call, n] of Object.entries(per)) { const g = GL_GROUPS.find(([, re]) => re.test(call)); const key = g ? g[0] : 'other'; groups[key] = (groups[key] || 0) + n; }
				gl = {
					callsPerFrame: +Object.values(per).reduce((x, y) => x + y, 0).toFixed(1), groups: Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, +v.toFixed(1)])),
					kilobytesPerFrame: +((gl1.bytes - gl0.bytes) / frames / 1024).toFixed(1), top: Object.entries(per).sort((x, y) => y[1] - x[1]).slice(0, 6).map(([k, v]) => `${k} ${v.toFixed(1)}`),
					msPerFrame: +Object.values(msPer).reduce((x, y) => x + y, 0).toFixed(2), slowest: Object.entries(msPer).sort((x, y) => y[1] - x[1]).slice(0, 5).map(([k, v]) => `${k} ${v.toFixed(2)} ms`),
					queries: Object.entries(paramsPer).sort((x, y) => y[1] - x[1]).slice(0, 5).map(([k, v]) => `${k} ${v.toFixed(0)}`),
				};
			}
			return {
				name, mode: which, fps: +(1000 / mean).toFixed(1), p50: +p50.toFixed(2), p95: +pct(sorted, 95).toFixed(2), p99: +pct(sorted, 99).toFixed(2),
				slowPercent: +((sorted.filter((g) => g > 1.25 * p50).length / sorted.length) * 100).toFixed(1),
				counter: counter.length ? { min: counter[0], median: pct(counter, 50), max: counter[counter.length - 1] } : null,
				cpuMsPerFrame: { page: +perFrame('renderer').toFixed(2), graphics: +perFrame('GPU').toFixed(2) },
				machineBusyPercent: +(100 * (1 - (cpu()[1] - busy0[1]) / (cpu()[0] - busy0[0]))).toFixed(0), cvars, browser, gpu, gl,
			};
		};
		// the steps of the view, in order; measure:<name>[:<seconds>] measures the view as it is at that point
		let shown = chrome.logs.length;
		for (const raw of pendingSteps) {
			const wait = /^wait:(\d+)$/.exec(raw), measureStep = /^measure:([^:]+)(?::(\d+))?$/.exec(raw);
			if (wait) await sleep(Number(wait[1]));
			else if (measureStep) { await sleep(2000); samples.push(await sample(measureStep[1], Number(measureStep[2] || 5))); }
			else if (raw.startsWith('ablate:')) {
				const groups = Object.fromEntries(raw.slice(7).split(',').filter((g) => g.includes('=')).map((g) => [g.split('=')[0], g.split('=')[1].split('+').filter(Boolean)]));
				await chrome.evaluate(`window.__ablate(${JSON.stringify(groups.skip || [])}, ${JSON.stringify(groups.dedupe || [])})`);
			}
			else if (raw === 'show-all') { await sleep(500); console.log(chrome.logs.map((l) => `    ${l}`).join('\n')); shown = chrome.logs.length; }
			else if (raw === 'show') { await sleep(500); console.log(chrome.logs.slice(shown).map((l) => `    ${l}`).join('\n')); shown = chrome.logs.length; }
			else await command(raw);
		}
		await sleep(4000);                                                      // (the view is left alone: the engine settles, the first frames of a view are not its own)
		if (keep) { fs.mkdirSync(keep, { recursive: true }); fs.writeFileSync(path.join(keep, `view-${which}.png`), Buffer.from((await chrome.send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); }
		samples.push(await sample('view', seconds));
		return samples;
	} finally { await chrome.close(); }
}

const results = [];
try {
	for (const which of modes) {
		const busy = await waitQuiet(quiet, 240);
		say(`${which}: the computer is ${busy.toFixed(0)}% busy${busy > quiet ? ` (more than ${quiet}: measured anyway)` : ''}; measuring ${seconds} s at ${width}x${height}${map ? `, map ${map}` : ''}`);
		for (const result of await measure(which)) {
			results.push(result);
			console.log(`${(result.name === 'view' ? which : `${which}/${result.name}`).padEnd(14)} ${String(result.fps).padStart(6)} fps  p50 ${result.p50} ms  p95 ${result.p95}  p99 ${result.p99}  slow ${result.slowPercent}%  counter ${result.counter ? `${result.counter.min}/${result.counter.median}/${result.counter.max}` : '-'}`
				+ `  cpu per frame: page ${result.cpuMsPerFrame.page} ms, graphics ${result.cpuMsPerFrame.graphics} ms  busy ${result.machineBusyPercent}%  gl_vsync ${result.cvars.gl_vsync} fps_max ${result.cvars.fps_max}  ${result.browser}`);
			if (result.gl) console.log(`${''.padEnd(14)}        webgl per frame: ${result.gl.callsPerFrame} calls (${Object.entries(result.gl.groups).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${v}`).join(', ')}), ${result.gl.kilobytesPerFrame} KB into buffers and textures; most: ${result.gl.top.join(', ')}`);
			if (result.gl) console.log(`${''.padEnd(14)}        time inside the calls: ${result.gl.msPerFrame} ms a frame (${result.gl.slowest.join(', ')}); getParameter asked for: ${result.gl.queries.join(', ')}`);
			if (logFile) fs.appendFileSync(logFile, `${JSON.stringify({ at: new Date().toISOString(), label, entry, map, view, width, height, seconds, ...result, computer })}\n`);
		}
	}
} finally { site.close(); }
process.exit(0);
