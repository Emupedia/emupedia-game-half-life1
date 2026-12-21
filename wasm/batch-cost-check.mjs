#!/usr/bin/env node
// A ONE-TIME measurement, not a routine test: what the calls that the game makes to WebGL cost on this computer, with no game in it. It needs a Chrome with a graphics card and nothing else (no game data), so it is
// not part of `node --test`; run it on two states of the computer (before and after an update, a driver, a setting) and compare.
//
//   node wasm/batch-cost-check.mjs [--batches=2400] [--seconds=4] [--width=1920] [--height=1080] [--quiet=40] [--label=<text>] [--log=<file>] [--angle=<d3d11|d3d9|gl|d3d11on12|vulkan>] [--no-facts]
//
// Why: what a view of the game costs follows how many small batches the engine draws for it (frame-check.mjs --gl-stats counts them: a view down a corridor is 2,400 batches a frame, a wall is 240),
// and a batch is a handful of calls of the same few kinds (bind a vertex array and a buffer, send about a hundred bytes with bufferData, point the attributes, ask getParameter, draw). Here every
// one of those is done --batches times a frame, alone and together, with the browser told not to wait for the screen, so that the frames a second is what the computer can do; the microseconds
// for one batch (or one call) come from it. The pattern "like the engine" is the whole batch; the others take one call out or leave one in, which says which one the cost is in. The last two measure
// the cost of one getError a frame, with and without drawing before it (the frame is submitted when it is asked).
//
// Exit code 0; the numbers are for comparing. --log=<file> adds a line of JSON for the run (see computer-facts.mjs for what it says about the computer).

import fs from 'node:fs';
import os from 'node:os';
import { facts, waitQuiet } from './computer-facts.mjs';
import { launchChrome, sleep } from './shell/tools/lib/chrome.mjs';

const option = (name, fallback) => process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const batches = Number(option('batches', 2400)), seconds = Number(option('seconds', 4));
const width = Number(option('width', 1920)), height = Number(option('height', 1080));
const quiet = Number(option('quiet', 40)), label = option('label', ''), logFile = option('log'), angle = option('angle', '');
const stamp = () => new Date().toTimeString().slice(0, 8);

// what runs in the page: a context, a program, and one function for each pattern; run(pattern) draws frames for `seconds` seconds and answers the frames a second
const PAGE = `(() => {
	const canvas = document.createElement('canvas'); canvas.width = ${width}; canvas.height = ${height}; document.body.append(canvas);
	const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
	const compile = (type, text) => { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); return s; };
	const program = gl.createProgram();
	gl.attachShader(program, compile(gl.VERTEX_SHADER, '#version 300 es\\nlayout(location = 0) in vec3 p; layout(location = 1) in vec2 t; out vec2 v; void main() { v = t; gl_Position = vec4(p.xy * 0.0005, 0.0, 1.0); }'));
	gl.attachShader(program, compile(gl.FRAGMENT_SHADER, '#version 300 es\\nprecision mediump float; in vec2 v; out vec4 o; void main() { o = vec4(v, 0.5, 1.0); }'));
	gl.linkProgram(program); gl.useProgram(program);
	const vao = gl.createVertexArray(), buffer = gl.createBuffer(), index = gl.createBuffer();
	gl.bindVertexArray(vao);
	const verts = new Float32Array(6 * 5);                                       // six vertices of three and two floats: 120 bytes, about what the engine sends for a batch
	for (let i = 0; i < verts.length; i++) verts[i] = (i * 37 % 100) - 50;
	gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5]), gl.STATIC_DRAW);
	gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STREAM_DRAW);
	const attribs = () => { gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12); };
	attribs();
	const N = ${batches};
	const big = gl.createBuffer(), bigData = new Float32Array(N * 30);              // (the buffers of the two patterns that are fixes to try: a frame's batches in one buffer)
	for (let i = 0; i < bigData.length; i++) bigData[i] = (i * 37 % 100) - 50;
	const patterns = {
		'empty frame (a clear)': () => { gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); },
		'like the engine: vao, buffer, bufferData, attribs, getParameter, draw': () => { gl.clear(gl.COLOR_BUFFER_BIT); for (let i = 0; i < N; i++) { gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STREAM_DRAW); attribs(); gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING); gl.drawElements(gl.TRIANGLES, 12, gl.UNSIGNED_SHORT, 0); } },
		'the same without getParameter': () => { gl.clear(gl.COLOR_BUFFER_BIT); for (let i = 0; i < N; i++) { gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STREAM_DRAW); attribs(); gl.drawElements(gl.TRIANGLES, 12, gl.UNSIGNED_SHORT, 0); } },
		'the same with bufferSubData instead of bufferData': () => { gl.clear(gl.COLOR_BUFFER_BIT); for (let i = 0; i < N; i++) { gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, verts); attribs(); gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING); gl.drawElements(gl.TRIANGLES, 12, gl.UNSIGNED_SHORT, 0); } },
		'engine-like minus bufferData (the buffer is not sent again)': () => { gl.clear(gl.COLOR_BUFFER_BIT); for (let i = 0; i < N; i++) { gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); attribs(); gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING); gl.drawElements(gl.TRIANGLES, 12, gl.UNSIGNED_SHORT, 0); } },
		'engine-like minus the attribute setup': () => { gl.clear(gl.COLOR_BUFFER_BIT); for (let i = 0; i < N; i++) { gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STREAM_DRAW); gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING); gl.drawElements(gl.TRIANGLES, 12, gl.UNSIGNED_SHORT, 0); } },
		'engine-like minus the vertex array and buffer binds': () => { gl.clear(gl.COLOR_BUFFER_BIT); for (let i = 0; i < N; i++) { gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STREAM_DRAW); attribs(); gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING); gl.drawElements(gl.TRIANGLES, 12, gl.UNSIGNED_SHORT, 0); } },
		'engine-like minus the draw': () => { gl.clear(gl.COLOR_BUFFER_BIT); for (let i = 0; i < N; i++) { gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STREAM_DRAW); attribs(); gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING); } },
		'only what has to change: bufferData and draw (the rest bound once)': () => { gl.clear(gl.COLOR_BUFFER_BIT); for (let i = 0; i < N; i++) { gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STREAM_DRAW); gl.drawElements(gl.TRIANGLES, 12, gl.UNSIGNED_SHORT, 0); } },
		'a fix to try: one big buffer, bufferSubData at a rising offset, draw from it': () => { gl.clear(gl.COLOR_BUFFER_BIT); gl.bindBuffer(gl.ARRAY_BUFFER, big); gl.bufferData(gl.ARRAY_BUFFER, N * 120, gl.STREAM_DRAW); for (let i = 0; i < N; i++) { gl.bufferSubData(gl.ARRAY_BUFFER, i * 120, verts); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, i * 120); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, i * 120 + 12); gl.drawElements(gl.TRIANGLES, 12, gl.UNSIGNED_SHORT, 0); } },
		'a fix to try: all vertices of the frame sent once, then only pointers and draws': () => { gl.clear(gl.COLOR_BUFFER_BIT); gl.bindBuffer(gl.ARRAY_BUFFER, big); gl.bufferData(gl.ARRAY_BUFFER, bigData, gl.STREAM_DRAW); for (let i = 0; i < N; i++) { gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, i * 120); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, i * 120 + 12); gl.drawElements(gl.TRIANGLES, 12, gl.UNSIGNED_SHORT, 0); } },
		'draw only (everything bound once)': () => { gl.clear(gl.COLOR_BUFFER_BIT); for (let i = 0; i < N; i++) gl.drawElements(gl.TRIANGLES, 12, gl.UNSIGNED_SHORT, 0); },
		'bufferData only (no draw)': () => { gl.clear(gl.COLOR_BUFFER_BIT); for (let i = 0; i < N; i++) gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STREAM_DRAW); },
		'attribute setup only (enable and pointer, no draw)': () => { gl.clear(gl.COLOR_BUFFER_BIT); for (let i = 0; i < N; i++) attribs(); },
		'bind vertex array and buffer only (no draw)': () => { gl.clear(gl.COLOR_BUFFER_BIT); for (let i = 0; i < N; i++) { gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); } },
		'getParameter only': () => { gl.clear(gl.COLOR_BUFFER_BIT); for (let i = 0; i < N; i++) gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING); },
		'draw only, then one getError': () => { gl.clear(gl.COLOR_BUFFER_BIT); for (let i = 0; i < N; i++) gl.drawElements(gl.TRIANGLES, 12, gl.UNSIGNED_SHORT, 0); gl.getError(); },
		'empty frame, then one getError': () => { gl.clear(gl.COLOR_BUFFER_BIT); gl.getError(); },
	};
	window.__patterns = Object.keys(patterns);
	window.__run = (name, secs) => new Promise((resolve) => {
		const f = patterns[name], stamps = [], end = performance.now() + secs * 1000;
		const tick = (now) => { f(); stamps.push(now); if (now < end) requestAnimationFrame(tick); else { const g = []; for (let i = 1; i < stamps.length; i++) g.push(stamps[i] - stamps[i - 1]); g.sort((a, b) => a - b); const cut = g.slice(Math.floor(g.length * 0.1)); resolve({ frames: g.length, ms: cut.reduce((a, b) => a + b, 0) / cut.length, p50: g[Math.floor(g.length / 2)], p95: g[Math.floor(g.length * 0.95)] }); } };
		requestAnimationFrame(tick);
	});
	return gl.getParameter(gl.RENDERER) + '';
})()`;

const computer = facts();
if (computer) console.log(`${stamp()}  computer: ${computer.windows}; updates ${computer.updates.join(', ')}; ${computer.video.join(' | ')}`);
const busy = await waitQuiet(quiet, 240);
console.log(`${stamp()}  the computer is ${busy.toFixed(0)}% busy${busy > quiet ? ` (more than ${quiet}: measured anyway)` : ''}; ${batches} batches a frame, ${seconds} s a pattern, ${width}x${height}, no wait for the screen`);

const chrome = await launchChrome({
	port: 9500 + Math.floor(Math.random() * 90), headless: false,
	args: ['--disable-extensions', '--disable-component-update', '--disable-background-networking', '--window-position=-32000,0', `--window-size=${width},${height + 120}`, '--force-device-scale-factor=1',
		'--disable-features=CalculateNativeWinOcclusion', '--ignore-gpu-blocklist', '--disable-frame-rate-limit', '--disable-gpu-vsync', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', ...(angle ? [`--use-angle=${angle}`] : [])],
});
const rows = [];
try {
	await chrome.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
	await chrome.navigate('data:text/html,<body style="margin:0;background:%23000">');
	await sleep(1000);
	const renderer = await chrome.evaluate(PAGE);
	const browser = await chrome.evaluate(`navigator.userAgent.split('Chrome/')[1].split(' ')[0]`);
	const names = await chrome.evaluate('window.__patterns');
	await chrome.evaluate(`window.__run(${JSON.stringify(names[0])}, 1)`);        // (a warm-up)
	console.log(`${browser}, ${renderer}\n`);
	console.log('pattern'.padEnd(72) + 'frames/s'.padStart(9) + 'ms/frame'.padStart(10) + '  p95 ms' + '   us per batch (above the empty frame)');
	let empty = null;
	for (const name of names) {
		const r = await chrome.evaluate(`window.__run(${JSON.stringify(name)}, ${seconds})`);
		if (empty === null) empty = r.ms;
		const perBatch = name.startsWith('empty') ? null : Math.max(0, r.ms - empty) * 1000 / batches;
		rows.push({ pattern: name, fps: +(1000 / r.ms).toFixed(1), msPerFrame: +r.ms.toFixed(3), p95: +r.p95.toFixed(2), usPerBatch: perBatch === null ? null : +perBatch.toFixed(2) });
		console.log(name.padEnd(72) + (1000 / r.ms).toFixed(1).padStart(9) + r.ms.toFixed(3).padStart(10) + r.p95.toFixed(2).padStart(9) + (perBatch === null ? '' : `   ${perBatch.toFixed(2)}`));
	}
	if (logFile) fs.appendFileSync(logFile, `${JSON.stringify({ at: new Date().toISOString(), kind: 'batch-cost', label, batches, width, height, seconds, rows, browser, renderer, computer, machineBusyPercent: +busy.toFixed(0) })}\n`);
} finally { await chrome.close(); }
process.exit(0);
