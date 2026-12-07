// The page: menu, intro videos, progress, and handing the screen to the game.

import { DATA_BASE, GAMES, sizeLabel, totalBytes } from './games.js';
import { forgetFile, forgetOldPage, loadFile } from './data.js';
import { readZip } from './zip.js';
import { startEngine } from './engine.js';
import { createLauncher, whyNot } from './launcher.js';
import { createSaves } from './saves.js';
import { createSettings } from './settings.js';
import { createCanvasShell } from './shell/canvas-shell.js';
import { halfLifeShell } from './shell-config.js';

const $ = (selector) => document.querySelector(selector);
const container = $('.container'), logo = $('.logo'), menu = $('.menu'), progress = $('progress'), status = $('.status'), error = $('.error');
const mount = $('#shell-mount'), canvas = $('#canvas');

// ---- the shell: the game bar, the settings panel and the volumes around the game's canvas (see shell-config.js). It is made here, before any engine: the engine
// opens its sound device and asks for the mouse lock when the game starts, and the shell's SDL kit must have taken those over by then.

let settings = null; // of the entry that starts
let running = null;  // { command } of the engine, once it is up
const shell = createCanvasShell({
	...halfLifeShell({
		canvas,
		engine: { command: (text) => running?.command(text) },
		settingsText: () => settings?.text('valve/config.cfg') ?? null,
		halt: () => settings?.halt()
	}),
	mount
});

// ---- intro: the Sierra and Valve films once, then the looping logo

const INTRO_SEEN = 'hl1-intro-seen';

function film(name, options = {}) {
	const video = Object.assign(document.createElement('video'), { src: `${DATA_BASE}media/${name}`, playsInline: true, autoplay: true }, options);
	// browsers may refuse to start a film with sound: play it muted then
	video.start = () => video.play().catch(() => {
		video.muted = true;
		return video.play().catch(() => {});
	});
	return video;
}

function showLogo() {
	const video = film('logo.mp4', { loop: true, muted: true });
	logo.replaceChildren(video);
	video.start();
}

function playIntro() {
	let seen = false;
	try { seen = localStorage.getItem(INTRO_SEEN) !== null; } catch { /* storage blocked: show it again */ }
	if (seen) return showLogo();

	const video = film('sierra.mp4', { className: 'intro' });
	let second = false;
	const finish = () => {
		video.remove();
		try { localStorage.setItem(INTRO_SEEN, '1'); } catch { /* it will play again next time */ }
		showLogo();
	};
	const next = () => {
		if (second) return finish();
		second = true;
		video.src = `${DATA_BASE}media/valve.mp4`;
		video.start();
	};
	video.addEventListener('ended', next);
	video.addEventListener('click', next);
	video.addEventListener('error', finish);
	container.prepend(video);
	video.start();
}

const stopFilms = () => document.querySelectorAll('video').forEach((video) => video.remove());

// ---- menu

for (const game of GAMES) {
	const button = document.createElement('button');
	button.type = 'button';
	button.dataset.id = game.id;
	button.textContent = `${game.title} [${sizeLabel(totalBytes(game))}]`;
	if (game.disabled) {
		button.disabled = true;
		button.append(Object.assign(document.createElement('small'), { textContent: ` ${game.disabled}` }));
	}
	const item = document.createElement('li');
	item.append(button);
	menu.append(item);
}

function showError(message) {
	mount.hidden = true;
	container.hidden = false;
	progress.hidden = true;
	status.textContent = '';
	error.textContent = message;
	error.hidden = false;
}

// ---- starting a game

const forgotten = forgetOldPage(); // done before anything is downloaded

const launcher = createLauncher({
	games: GAMES,
	load: async (url, bytes, onProgress) => {
		await forgotten;
		return loadFile(url, bytes, onProgress);
	},
	unzip: readZip,
	forget: forgetFile,
	start: ({ game, files }) => {
		stopFilms();
		container.hidden = true;
		mount.hidden = false;
		settings = createSettings(game.id);
		shell.show();
		shell.start();
		shell.refreshVolumes(); // the sliders show what this entry has saved
		// a game that has quit or died cannot be started again in the same page: back to the menu by loading it anew, without asking
		return startEngine({
			game,
			files,
			canvas,
			saves: createSaves(game.id),
			settings,
			onStop: () => {
				shell.stop();
				shell.core.reload();
			}
		}).then((started) => {
			running = started;
		}, (error) => {
			shell.stop();
			throw error;
		});
	},
	show: {
		busy: (busy) => {
			for (const button of menu.querySelectorAll('button')) {
				button.disabled = busy || Boolean(GAMES.find((g) => g.id === button.dataset.id).disabled);
			}
			if (busy) {
				error.hidden = true;
				progress.hidden = false;
				progress.removeAttribute('value');
			}
		},
		progress: (loaded, total) => {
			progress.max = total;
			progress.value = loaded;
		},
		status: (text) => { status.textContent = text; },
		error: showError
	}
});

menu.addEventListener('click', (event) => {
	const button = event.target.closest('button');
	if (button) launcher.start(button.dataset.id);
});

canvas.addEventListener('contextmenu', (event) => event.preventDefault());

const reason = whyNot(window);
if (reason) {
	for (const button of menu.querySelectorAll('button')) button.disabled = true;
	showError(reason);
} else {
	playIntro();
}
