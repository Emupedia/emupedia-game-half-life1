// A browser session that plays a build of the page: the game is started from the page's own menu, scripts run inside the engine a frame at a time, its log and files are read, and pictures of the game are
// compared. For the regression harness (wasm/regress.mjs).

import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { createServer } from '../serve.mjs';
import { launchChrome, sleep } from '../shell/tools/lib/chrome.mjs';
import { folderOf, GAMES } from '../web/games.js';
import { loudness } from './analyze.mjs';

export { sleep };

/** A build's site folder served on a port of its own, so that no build sees another's saved games, settings or cached data. */
export async function serveSite(site, data) {
	const server = createServer({ docs: site, data: path.resolve(data) });
	await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
	return { url: `http://127.0.0.1:${server.address().port}/emupedia-game-half-life1/`, close: () => { server.closeAllConnections?.(); server.close(); } };
}

// Runs before the page's own scripts. The engine seeds its random numbers from the clock (time(), which is Date.now): held still, the same scripted play gives the same game. The frame clock is
// performance.now: with `virtual`, it moves one step for each frame the browser draws, so that what the engine waits for in real time (connecting after a map loads) takes the same number of frames on
// every run; without it (for measuring speed) it goes on as it does. The sound that the engine makes is summed, to compare two builds' sound.
const init = (virtual, freeze, renderer) => `(() => {
	try { localStorage.setItem('half-life.leave', '0'); localStorage.setItem('hl1-intro-seen', '1'); localStorage.setItem('half-life.renderer', '${renderer}'); } catch {}
	const at = 1700000000000;
	if (${freeze}) Date.now = () => at;
	if (${virtual}) {
		let now = 1000, frame = null;
		performance.now = () => now;
		const request = window.requestAnimationFrame.bind(window);
		// (every callback of one frame has the frame's own time: the clock moves once a frame, however many ask)
		window.requestAnimationFrame = (callback) => request((real) => { if (real !== frame) { frame = real; now += 1000 / 60; } callback(now); });
	}
	window.__sound = [];
	// (what reaches the speakers, however the engine and the page's shell route it: every node connected to a context's output is also connected to a meter of the harness's own, one a context:
	// the engine has one and the menu's click another, and they are added up by loudness() of analyze.mjs)
	const connect = window.AudioNode?.prototype.connect, meter = window.BaseAudioContext?.prototype.createScriptProcessor;
	if (connect && meter) window.AudioNode.prototype.connect = function (to, ...rest) {
		const result = connect.call(this, to, ...rest);
		const context = this.context;
		if (to instanceof window.AudioDestinationNode && this !== context.__meter) {
			if (!context.__meter) {
				const node = meter.call(context, 4096, 2, 1);
				const heard = { squares: 0, samples: 0, peak: 0 };
				window.__sound.push(heard);
				node.onaudioprocess = (event) => {
					const data = event.inputBuffer.getChannelData(0);
					for (let i = 0; i < data.length; i++) { const v = data[i]; heard.squares += v * v; if (Math.abs(v) > heard.peak) heard.peak = Math.abs(v); }
					heard.samples += data.length;
				};
				context.__meter = node;
				connect.call(node, context.destination);
			}
			connect.call(this, context.__meter);
		}
		return result;
	};
})()`;

// the engine's module, with its log switched on (the harness's own: the page asks for none). With `boot`, a script is written among the game's files as they arrive and the engine runs it as it starts
// (after the page's own map): on the same frame on every run, where a command typed from outside would come on whatever frame it happened to.
const hook = (extra, boot) => `(() => { let real; window.__mod = null; const boot = ${JSON.stringify(boot)}; const kept = (o) => { o.arguments = ['-log', ...${JSON.stringify(extra)}, ...o.arguments, ...(boot ? ['+exec', 'regress.cfg'] : [])]; const ready = o.onRuntimeInitialized; o.onRuntimeInitialized = function () { window.__mod = this; const done = ready.call(this); if (boot) this.FS.writeFile('/rodir/' + boot.folder + '/regress.cfg', boot.text); return done; }; return real(o); }; Object.defineProperty(window, 'Xash3D', { configurable: true, get: () => real && kept, set: (v) => { real = v; } }); })()`;

/** `args` are engine arguments of the harness's own, such as -nosound. */
// a port that nothing listens on: the driver finds its browser by it, and on one that another browser has it would take that one over
const freePort = () => new Promise((resolve, reject) => {
	const probe = net.createServer().on('error', reject).listen(0, '127.0.0.1', () => {
		const { port } = probe.address();
		probe.close(() => resolve(port));
	});
});

export async function openBrowser({ uncapped = false, width = 1280, height = 720, virtual = false, freeze = true, renderer = 'webgl2', args = [] } = {}) {
	const launch = async () => launchChrome({
		port: await freePort(), headless: false,
		args: ['--window-position=-32000,0', `--window-size=${width},${height + 120}`, '--force-device-scale-factor=1', '--ignore-gpu-blocklist', '--disable-features=CalculateNativeWinOcclusion',
			'--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', ...(uncapped ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : [])]
	});
	const chrome = await launch().catch(launch); // (once more, on another port: in a run of hours a Chrome now and then does not start)
	const awake = setInterval(() => chrome.send('Page.bringToFront').catch(() => {}), 3000);
	const dialogs = [];
	chrome.onEvent((event) => {
		if (event.method !== 'Page.javascriptDialogOpening') return;
		dialogs.push(event.params.message);
		chrome.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
	});
	await chrome.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
	await chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: init(virtual, freeze, renderer) });

	// a browser call that never answers must not hang the whole run
	const within = (ms, what, work) => {
		let timer;
		return Promise.race([work(), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`no answer: ${what}`)), ms); })]).finally(() => clearTimeout(timer));
	};
	const evaluate = (expression, options, ms = 60000) => within(ms, expression.slice(0, 60), () => chrome.evaluate(expression, options));

	let entry = null, logFile = null, marks = 0, seen = 0; // (seen: the bytes of the log already given out)
	const session = {
		chrome, dialogs,
		get entry() { return entry; },
		/** The game folder of the entry that plays. */
		get folder() { return folderOf(GAMES.find((g) => g.id === entry)); },

		/** Starts an entry from the page's menu; answers how long it took to draw, in seconds. With `lines`, the engine runs them as it starts, and this answers once the last has run. */
		async start(url, id, { timeout = 180000, lines } = {}) {
			entry = id;
			logFile = null;
			seen = 0;
			await within(30000, 'leave', () => chrome.navigate('about:blank'));
			await sleep(1500); // (two navigations at once leave the second unanswered)
			await within(30000, 'open', () => chrome.navigate(url));
			// (the driver's waitFor stops at its limit only between two answers: a page that answers no more must not hold the run for ever)
			const awaited = (expression, ms, what) => within(ms + 30000, what, () => chrome.waitFor(expression, ms, what));
			await awaited(`document.querySelector('.menu button[data-id="${id}"]')`, 60000, 'the menu');
			const mark = `regress-mark-${++marks}-end`;
			await evaluate(hook(args, lines && { folder: folderOf(GAMES.find((g) => g.id === id)), text: `${[...lines, `echo ${mark}`].join('\n')}\n` }));
			const began = Date.now();
			await evaluate(`document.querySelector('.menu button[data-id="${id}"]').click()`, { userGesture: true });
			await awaited(`window.__mod && /^[1-9]\\d* fps$/.test(document.getElementById('fps')?.textContent || '')`, timeout, `the game ${id}`);
			const took = (Date.now() - began) / 1000;
			if (lines) {
				for (const end = Date.now() + timeout; !(await this.tail(0)).text.includes(mark);) {
					if (Date.now() > end) throw new Error('the script did not end');
					await sleep(200);
				}
				return took;
			}
			await sleep(2000);
			await this.command('con_notifytime 0');
			return took;
		},

		command: (text) => evaluate(`window.__mod.ccall('Cmd_ExecuteString', null, ['string'], [${JSON.stringify(text)}])`),
		cvarText: (name) => evaluate(`window.__mod.ccall('Wasm_CvarString', 'string', ['string'], [${JSON.stringify(name)}])`),

		/** The engine's log from a byte on: its text and its length. */
		async tail(from) {
			if (!logFile) {
				logFile = await evaluate(`(() => { const FS = window.__mod.FS; const find = (d, depth) => { let list = []; try { list = FS.readdir(d); } catch { return null; } for (const n of list) { if (n === '.' || n === '..') continue; const p = d.replace(/\\/$/, '') + '/' + n; if (n === 'engine.log') return p; if (depth < 3) { try { if (FS.isDir(FS.stat(p).mode)) { const f = find(p, depth + 1); if (f) return f; } } catch {} } } return null; }; return find('/', 0); })()`);
			}
			if (!logFile) return { text: '', length: 0 };
			return evaluate(`(() => { const bytes = window.__mod.FS.readFile(${JSON.stringify(logFile)}); return { text: new TextDecoder().decode(bytes.subarray(${from})), length: bytes.length }; })()`);
		},

		/** The whole log, as lines. */
		async log() { return (await this.tail(0)).text.split('\n'); },

		/** The log's lines since the last call of this. */
		async news() {
			const { text, length } = await this.tail(seen);
			seen = length;
			return text.split('\n');
		},

		/** Runs console lines inside the engine (a `wait` line passes a frame) and answers when the last one has run. */
		async script(lines, { timeout = 120000, until } = {}) {
			const mark = `regress-mark-${++marks}-end`;
			await evaluate(`window.__mod.FS.writeFile('/rodir/${this.folder}/regress.cfg', ${JSON.stringify(`${[...lines, `echo ${mark}`].join('\n')}\n`)})`);
			await this.command('exec regress.cfg');
			const wanted = until ?? mark, end = Date.now() + timeout;
			for (;;) {
				if ((await this.tail(seen)).text.includes(wanted)) return;
				if (chrome.logs.some((line) => /^exception.*RuntimeError|Aborted\(/s.test(line) && !line.includes('regress-seen'))) throw new Error('the engine stopped');
				if (Date.now() > end) throw new Error(`the script did not end (${wanted})`);
				await sleep(150);
			}
		},

		/** Runs console lines and answers the milliseconds between the lines that log `from` and `to`, taken in the page. */
		async timed(lines, from, to, { timeout = 600000 } = {}) {
			const { length } = await this.tail(seen);
			await evaluate(`window.__mod.FS.writeFile('/rodir/${this.folder}/regress.cfg', ${JSON.stringify(`${lines.join('\n')}\n`)})`);
			await this.command('exec regress.cfg');
			return evaluate(`new Promise((resolve, reject) => {
				const FS = window.__mod.FS, file = ${JSON.stringify(logFile)}, began = performance.now();
				let start = null, size = -1;
				const look = () => { try { step(); } catch (error) { reject(error); } }; // (an error in a later frame must end the wait, not leave it open)
				const step = () => {
					const now = FS.stat(file).size;
					if (now !== size) {
						size = now;
						const text = new TextDecoder().decode(FS.readFile(file).subarray(${length}));
						if (start === null && text.includes(${JSON.stringify(from)})) start = performance.now();
						if (start !== null && text.includes(${JSON.stringify(to)})) return resolve(performance.now() - start);
					}
					if (performance.now() - began > ${timeout}) return reject(new Error('the frames did not end'));
					requestAnimationFrame(look);
				};
				look();
			})`, undefined, timeout + 30000);
		},

		/** The bytes of a file of the engine's file system, or null. */
		async read(file) {
			const text = await evaluate(`(() => { try { const b = window.__mod.FS.readFile(${JSON.stringify(file)}); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); } catch { return null; } })()`, undefined, 120000);
			return text === null ? null : Buffer.from(text, 'base64');
		},

		write: (file, bytes) => evaluate(`(() => { const s = atob(${JSON.stringify(bytes.toString('base64'))}); const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); window.__mod.FS.mkdirTree(${JSON.stringify(path.posix.dirname(file))}); window.__mod.FS.writeFile(${JSON.stringify(file)}, b); })()`, undefined, 120000),

		/** A picture of the page. */
		shot: async () => (await within(60000, 'a picture', () => chrome.send('Page.captureScreenshot', { format: 'png' }))).data,

		/** How two pictures differ above the game bar: the mean difference of brightness (0 to 255) and the share of pixels that differ clearly. */
		difference: (a, b) => evaluate(`(async () => {
			const read = async (png) => { const i = new Image(); i.src = 'data:image/png;base64,' + png; await i.decode(); const c = new OffscreenCanvas(i.width, i.height), g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height - 120).data; };
			const x = await read(${JSON.stringify(a)}), y = await read(${JSON.stringify(b)});
			let sum = 0, changed = 0;
			for (let i = 0; i < x.length; i += 4) { const d = Math.abs((x[i] + x[i + 1] + x[i + 2]) - (y[i] + y[i + 1] + y[i + 2])) / 3; sum += d; if (d > 24) changed++; }
			return { mean: sum / (x.length / 4), changed: changed / (x.length / 4) };
		})()`, undefined, 120000),

		sound: async () => loudness(await evaluate(`window.__sound`)),
		soundReset: () => evaluate(`window.__sound.forEach((heard) => Object.assign(heard, { squares: 0, samples: 0, peak: 0 }))`),

		/** Errors thrown in the page since `from` (an index of chrome.logs). */
		thrown: (from = 0) => chrome.logs.slice(from).filter((line) => /^exception|Aborted\(|RuntimeError/.test(line)).map((line) => line.slice(0, 300)),

		async close() {
			clearInterval(awake);
			await Promise.race([chrome.close(), sleep(30000)]);
		}
	};
	return session;
}

/** Writes a picture (base64 PNG) to a file. */
export const keepPicture = (file, png) => {
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, Buffer.from(png, 'base64'));
};
