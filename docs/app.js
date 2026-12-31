// The page: menu, intro videos, progress, and handing the screen to the game.

import { ANIMATED_TITLE, DATA_BASE, ENGINE_EXTRAS, folderOf, GAMES, HD_BACKGROUND, MENU_SOUND, sizeLabel, totalBytes } from './games.js';
import { paintBackground, releaseBackdrop } from './backdrop.js';
import { forgetFile, forgetOldPage, loadFile } from './data.js';
import { readZip } from './zip.js';
import { engineFiles, startEngine } from './engine.js';
import { removeRestartSave, rendererDone, rendererOf, RENDERERS, restartForUpdate, takeRestart } from './renderer.js';
import { watchContext } from './lost-context.js';
import { engineSizes, planEngine } from './engine-files.js';
import { createLauncher, whyNot } from './launcher.js';
import { createSaves } from './saves.js';
import { createSettings, readStored, writeStored } from './settings.js';
import { createDataFiles } from './data-files.js';
import { createIdbStore } from './idb-store.js';
import { createCanvasShell } from './shell/canvas-shell.js';
import { quietResize } from './resize-guard.js';
import { bindMenuArt } from './menu-art.js';
import { bindMenuCursor } from './menu-cursor.js';
import { bindPictures, groupsOf, hotkeysOf, menuItem, pressedEntry, writeNotes } from './landing-menu.js';
import { createMenuSound } from './menu-sound.js';
import { bindPageTitle } from './page-title.js';
import { bindMenuLook } from './menu-look.js';
import { bindTouch } from './touch.js';
import { loadTitleImages, startTitle } from './title-banner.js';
import { halfLifeShell } from './shell-config.js';
import { engineKeys } from './engine-keys.js';
import { fileOf, QUICK_KEYS } from './keys.js';
import { entryDefaults, parseActions } from './key-lists.js';

const $ = (selector) => document.querySelector(selector);
const container = $('.container'), logo = $('.logo'), menu = $('.menu'), progress = $('progress'), status = $('.status'), error = $('.error');
const mount = $('#shell-mount'), canvas = $('#canvas');

// ---- the shell: the game bar, the settings panel and the volumes around the game's canvas (see shell-config.js). It is made here, before any engine: the engine
// opens its sound device and asks for the mouse lock when the game starts, and the shell's SDL kit must have taken those over by then.

let settings = null; // of the entry that starts
let saves = null;    // the same: its saved games (an import stops both from writing, see data below)
let folder = 'valve'; // and its game folder, valve or a mod's
let running = null;  // { command, binding, cvar, cvarText, savedGames, saveSettings } of the engine, once it is up
let pageTitle = null; // keeps the title of the page as page-title.js says, while a game runs
// what the shell may ask of the engine (the volumes' commands, the key bindings): nothing happens until it is up
const engine = {
	command: (text) => running?.command(text),
	binding: (name) => running?.binding(name) ?? '',
	// what a cvar has now, in the running engine: NaN while there is none (the game bar then shows what the entry's config.cfg had)
	cvar: (name) => running?.cvar(name) ?? NaN,
	// the text of a cvar (the axis binding of the gamepad): null while there is no engine
	cvarText: (name) => running?.cvarText(name) ?? null,
	// the games it has saved ({ name, size } each): none while there is no engine (the Saved Data of the game bar lists them)
	savedGames: () => running?.savedGames() ?? [],
	saveSettings: () => running?.saveSettings()
};
const keys = engineKeys({ engine, quickKeys: QUICK_KEYS });
// Export data and Import data: the saved games and stored settings of every entry, whether or not it is the one that runs. An import stops what the running entry would write by itself
// first (its settings as the page closes, its saved games' store passes), or that would undo it.
const data = createDataFiles({
	store: createIdbStore({}),
	settings: { read: (id) => readStored(id), write: (id, texts) => writeStored(id, texts) },
	// (the saved games' pass that was running is waited for: it would write the older files over the imported ones)
	halt: () => {
		settings?.halt();
		return saves?.halt();
	},
	// the engine writes its settings when asked: an export has the binding that was made a moment ago, and not only the last one it wrote by itself
	prepare: () => engine.saveSettings(),
	// an import that failed has changed nothing the running game would overwrite: it goes on keeping its settings and saved games
	resume: () => {
		settings?.resume();
		saves?.resume();
	}
});
const shell = createCanvasShell({
	...halfLifeShell({
		canvas,
		engine,
		settingsText: () => settings?.text(`${folder}/config.cfg`) ?? null,
		halt: () => settings?.halt(),
		keys,
		data,
		onRenderer: () => changeRenderer()
	}),
	mount
});

// ---- the renderer (renderer.js): what the player chose is in the shell's prefs; the engine is started with it, and a running game changes it when the page asks

const chosenRenderer = () => rendererOf(shell.prefs.get('renderer', RENDERERS.dflt));
let renderer = RENDERERS.dflt; // the one that the game was started with
let entry = null; // and the entry that is played

function changeRenderer() {
	running?.command(`page_renderer ${chosenRenderer()}`); // no game yet: the next one starts with what is chosen; the engine does nothing for the one that runs
}
// what the engine says once it has changed it, or could not (also after Apply in the game's Video modes): kept, and the menu told the new renderer's defaults where the player chose none
function rendererChanged(name, ok) {
	rendererDone(name, ok, { prefs: shell.prefs, running: renderer, menus: [menuLook, menuArt], toast: (text) => shell.core.toast(text, 6000) });
	if (ok) renderer = rendererOf(name);
	const select = $('#renderer');
	if (select) {
		select.value = chosenRenderer();
		select.dispatchEvent(new Event('refresh', { bubbles: true }));
	}
}
// The shell's own listeners are on the window now and the engine's come when a game starts: from here the engine hears the resizes of the window once the window has been quiet
// (a drag of its edge costs it a rebuild of the menu's fonts at every few steps otherwise, see resize-guard.js).
quietResize();
// how the game's own menu is lettered (the game bar's Game section): the engine is told what the player chose when it is up, and again at every change
const menuLook = bindMenuLook({ prefs: shell.prefs, select: $('#menulook'), command: (text) => engine.command(text) });
// and its background and title (the same section)
const menuArt = bindMenuArt({ prefs: shell.prefs, background: $('#hdbackground'), title: $('#animatedtitle'), command: (text) => engine.command(text) });
// and its own arrow, which it draws while the page holds the mouse (a browser hides the pointer then, and the menu would have nothing to show where it is)
const menuCursor = bindMenuCursor({ document, command: (text) => engine.command(text) });
// and whether its touch controls are used (Controls, Touch controls): automatic is for a device whose main pointer is a finger
const touch = bindTouch({ prefs: shell.prefs, select: $('#touchmode'), command: (text) => engine.command(text), coarse: () => matchMedia('(pointer: coarse)').matches });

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

// the title of the game's menu, drawn as the game draws it (title-banner.js) from the pictures that every game starts with, which the browser keeps for the game; with Animated title Off in
// the game bar the menu has none, and when the pictures cannot be had the page falls back to its film
const titleCanvas = $('.container .title');
let title = null;
const windowSize = () => ({ width: Math.round(document.documentElement.clientWidth * devicePixelRatio), height: Math.round(document.documentElement.clientHeight * devicePixelRatio) });

function showFilmLogo() {
	const video = film('logo.mp4', { loop: true, muted: true });
	logo.replaceChildren(video);
	video.start();
}

async function showLogo() {
	if (shell.prefs.get('animatedtitle', 'on') === 'off') return;
	try {
		const files = new Map((await readZip(await loadFile(DATA_BASE + ANIMATED_TITLE.url, ANIMATED_TITLE, () => {}))).map(({ path, bytes }) => [path, bytes]));
		const images = await loadTitleImages(files);
		if (!landing) return;                                                      // (a game started while the pictures came)
		title = startTitle({ canvas: titleCanvas, images, size: windowSize });
	} catch {
		if (landing) showFilmLogo();
	}
}
addEventListener('resize', () => title?.resize());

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

// each entry is made as a button of the game's own menu is (landing-menu.js): its name with the letter of its hotkey underlined, and a few words beside it in grey
const hotkeys = hotkeysOf(GAMES.map((game) => game.name));
// the size said of an entry is everything that it needs before it can be seen, as the bar under the menu counts it: the engine (once its size is read) as well as the game's data
const noteOf = (game, engine) => game.disabled || `${game.about} (${sizeLabel(engine + ENGINE_EXTRAS.bytes + totalBytes(game))})`;
const groups = groupsOf(GAMES); // full games, and demos
GAMES.forEach((game, index) => {
	menu.append(menuItem(document, { id: game.id, name: game.name, note: game.disabled ?? '', disabled: game.disabled, group: groups[index] }, hotkeys[index]));
});
// the picture of the entry under the cursor, in the room to the right of the menu; all of them are asked for at once, so that none is waited for when its entry is pointed at
const pictureOf = (index) => `images/entries/${GAMES[index].id}.jpg`;
bindPictures([...menu.children], $('.container .picture'), pictureOf);
GAMES.forEach((game, index) => { new Image().src = pictureOf(index); });
writeNotes([...menu.querySelectorAll('.note')], engineSizes(GAMES.map((game) => engineFiles(game))), (index, engine) => noteOf(GAMES[index], engine));
// and the sound that a button of the game's menu makes when it is pressed, at the volume of the game bar's Master and of the engine's own Sound FX (0.7 until the game says otherwise)
const menuSound = createMenuSound({ url: MENU_SOUND.url, volume: () => 0.7 * Math.min(1, Math.max(0, Number(shell.prefs.get('volume', '80')) / 100)) });
menuSound.prime();
// and its hotkeys work: the letter that is underlined starts the entry, as it does in the game's menu
const entryKeys = GAMES.map((game, index) => ({ id: game.id, key: hotkeys[index]?.key ?? null }));
document.addEventListener('keydown', (event) => {
	if (!container || container.hidden || document.querySelector('.intro')) return;                   // (not while a film of the intro is over the menu)
	const id = pressedEntry(entryKeys, event);
	const button = id && menu.querySelector(`button[data-id="${id}"]`);
	if (button && !button.disabled) {
		event.preventDefault();
		button.click();
	}
});

function showError(message) {
	mount.hidden = true;
	container.hidden = false;
	progress.hidden = true;
	status.textContent = '';
	error.textContent = message;
	error.hidden = false;
}

// ---- the HD background of the game's menu, behind the page's menu (backdrop.js): painted from the zip that every game starts with, which the browser then keeps for the game.
// The older picture is behind the menu until it is there, just where it will be, and covers the window when it is not to be had.

const backdrop = $('.container .backdrop');
let landing = true; // false once a game has the screen
paintBackground(document.documentElement, {
	canvas: backdrop, unzip: readZip,
	load: () => loadFile(DATA_BASE + HD_BACKGROUND.url, HD_BACKGROUND, () => {})
}).then(() => { if (!landing) releaseBackdrop(backdrop); });

// ---- starting a game

const forgotten = forgetOldPage(); // done before anything is downloaded

const launcher = createLauncher({
	games: GAMES,
	load: async (url, file, onProgress) => {
		await forgotten;
		return loadFile(url, file, onProgress);
	},
	unzip: readZip,
	forget: forgetFile,
	engine: (game) => {
		renderer = chosenRenderer(); // of this start: what is fetched and what the engine is given
		return planEngine(engineFiles(game));
	},
	// published since the page was loaded: loaded anew, it starts this entry again (renderer.js)
	renew: (what) => restartForUpdate({ ...what, store: sessionStorage, reload: () => shell.core.reload() }),
	// (`runtime`, not `engine`: that name is what the page asks of the running engine, which the lines below do)
	start: ({ game, files, engine: runtime, load }) => {
		entry = game.id;
		stopFilms();
		pageTitle?.stop();
		pageTitle = bindPageTitle(document, game.series);               // (the engine names the page after the game's own title: Half-Life: in front of a mod of Half-Life)
		title?.stop();
		title = null;
		container.hidden = true;
		landing = false;
		releaseBackdrop(backdrop); // the game has the screen: the picture's 24 MB are given back
		mount.hidden = false;
		folder = folderOf(game);
		settings = createSettings(game.id, { folder });
		saves = createSaves(game.id, { folder });
		shell.show();
		shell.start();
		shell.refreshVolumes(); // the sliders show what this entry has saved
		// the entry's own lists of actions and default keys, read before the engine takes the files
		const text = (path) => new TextDecoder().decode(fileOf(files, folder, path) ?? new Uint8Array(0));
		const lists = { actions: parseActions(text('gfx/shell/kb_act.lst')), defaults: entryDefaults(text('gfx/shell/kb_def.lst'), text('default.cfg')) };
		// a game that has quit or died cannot be started again in the same page: back to the menu by loading it anew, without asking
		return startEngine({
			...runtime, // the factory and the address of each of its files, all of one build (engine-files.js)
			game,
			files,
			canvas,
			saves,
			settings,
			renderer,
			load,
			// the engine says it from inside one of its frames: acted on once that frame is done
			onRendererChanged: (name, ok) => setTimeout(() => rendererChanged(name, ok), 0),
			onStop: () => {
				shell.stop();
				shell.core.reload();
			}
		}).then((started) => {
			running = started;
			changeRenderer();                           // a renderer chosen while the game loaded is taken up now (nothing changes where it is the one that started)
			keys.start(lists);                          // the game bar's key screens appear now: the bindings can be read
			shell.picture.apply();                      // the engine is up: it is asked for the Scale the player chose (1x asks nothing)
			menuLook.apply();                           // and told how the player wants its menu lettered (it starts with text)
			menuArt.apply();                            // and which background and title it draws (it starts with both)
			menuCursor.apply();                         // and whether the page holds the mouse (its menu then draws an arrow of its own)
			touch.apply();                              // and whether its touch controls are used (it starts without)
			if (settings?.text(`${folder}/touch.cfg`)) engine.command('touch_list');   // and to load the touch file the page kept: by itself it does that only when it draws the touch controls
			const rawInput = shell.prefs.get('rawinput', null);   // Raw input (Mouse controls) as it was last said: what the player chose before this engine was up reaches its m_rawinput now
			if (rawInput !== null) engine.command(`m_rawinput ${rawInput}`);
			if (load) {                                   // the save of a restart is removed once the game has taken it up
				const taken = setInterval(() => {
					if (started.cvar('host_serverstate') !== 2) return;
					clearInterval(taken);
					removeRestartSave(started.FS, folder);
					saves.changed();
				}, 500);
			}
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
		waiting: () => progress.removeAttribute('value'), // (the bar sweeps: see style.css)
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
	if (!button) return;
	if (!button.disabled) menuSound.play();                  // (a pressed button of the game's menu clicks; one that is grayed does not)
	launcher.start(button.dataset.id);
});

canvas.addEventListener('contextmenu', (event) => event.preventDefault());
watchContext({ // a lost WebGL context: the game is saved, and the page loaded anew takes it up (lost-context.js)
	canvas, store: sessionStorage,
	game: () => (running ? { entry, folder, engine: running, saves } : null),
	reload: () => shell.core.reload(),
	ended: (title, text) => shell.showEnd(title, text),
	toast: (text) => shell.core.toast(text, 6000)
});

const reason = whyNot(window);
if (reason) {
	for (const button of menu.querySelectorAll('button')) button.disabled = true;
	showError(reason);
} else {
	const restart = takeRestart(sessionStorage); // (the page was loaded anew, for another renderer or a newer publish: the entry goes on)
	playIntro();
	if (restart) launcher.start(restart.entry, { save: restart.save });
}
