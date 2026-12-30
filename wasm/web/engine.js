// Starting the Xash3D FWGS engine (xash3d/raw.js, which engine-files.js loads) with the game data in its file system.
// The library list and where each one is found follow browser-1.2.2/index.html of the webxash3d-fwgs 1.2.2 build.

import { pauseWhenHidden, resumeOnClick } from './auto-pause.js';
import { folderOf } from './games.js';
import { RENDERERS } from './renderer.js';
import { createTextureRecord } from './texture-record.js';

// the engine's own libraries, among them both renderers' (renderer.js): the engine starts with the player's (-ref), and a change in a running game loads the other with nothing to download
const ENGINE_LIBRARIES = {
	'filesystem_stdio.wasm': './xash3d/filesystem_stdio.wasm',
	...Object.fromEntries(RENDERERS.choices.map(({ value }) => [`libref_${value}.wasm`, `./xash3d/libref_${value}.wasm`])),
	'cl_dlls/menu_emscripten_wasm32.wasm': './xash3d/libmenu.wasm'
};

// the two libraries of each game folder's game: the engine asks for the server's by the name in the game's liblist.gam (hl.dll, opfor.dll; Blue Shift's names a Linux library, bshift.so, and that name is taken)
const GAME_LIBRARIES = {
	valve: { 'dlls/hl_emscripten_wasm32.wasm': './hlsdk/dlls/hl_emscripten_wasm32.wasm', 'cl_dlls/client_emscripten_wasm32.wasm': './hlsdk/cl_dlls/client_emscripten_wasm32.wasm' },
	gearbox: { 'dlls/opfor_emscripten_wasm32.wasm': './hlsdk/gearbox/dlls/opfor_emscripten_wasm32.wasm', 'cl_dlls/client_emscripten_wasm32.wasm': './hlsdk/gearbox/cl_dlls/client_emscripten_wasm32.wasm' },
	bshift: { 'dlls/bshift_emscripten_wasm32.wasm': './hlsdk/bshift/dlls/bshift_emscripten_wasm32.wasm', 'cl_dlls/client_emscripten_wasm32.wasm': './hlsdk/bshift/cl_dlls/client_emscripten_wasm32.wasm' },
	// an entry's own, where it names them: the server with bots, under the name that Half-Life's server is asked for, and Half-Life's client
	bots: { 'dlls/hl_emscripten_wasm32.wasm': './hlsdk/bots/dlls/bot_emscripten_wasm32.wasm', 'cl_dlls/client_emscripten_wasm32.wasm': './hlsdk/cl_dlls/client_emscripten_wasm32.wasm' }
};
const gameLibraries = (game) => GAME_LIBRARIES[game.libraries ?? folderOf(game)];

/** Every file of the engine that this game needs: the script, the engine and the libraries it asks for. */
export const engineFiles = (game) => ['./xash3d/raw.js', './xash3d/xash.wasm', ...Object.values({ ...ENGINE_LIBRARIES, ...gameLibraries(game) })];

// -console: the engine opens its console on the ` key, which it keeps for that (key-names.js), and its main menu has Console.  +sv_cheats 1: cheats are on, set before the map is loaded
// load: the saved game to take up instead of starting on the entry's map
export const engineArguments = (game, { renderer = RENDERERS.dflt, load } = {}) => ['-windowed', '-console', '-ref', renderer, ...(folderOf(game) === 'valve' ? [] : ['-game', folderOf(game)]), '+sv_cheats', '1', ...(game.args ?? []), ...(load ? ['+load', load] : ['+map', game.map])];


// holds the engine back until the stored saves are in its file system
const restoreFirst = (saves) => (Module) => {
	Module.addRunDependency('saves');
	saves.restore(Module.FS).finally(() => Module.removeRunDependency('saves'));
};

/** Writes the files (path -> bytes) under /rodir and runs the game. Resolves once the engine's runtime is up, with { command(text), binding(key), cvar(name), cvarText(name), savedGames(), saveSettings(), FS }: a console command typed into the running engine,
 * what a key does there (by the engine's name for it), the value of a cvar there now and its text, the games it has saved (name and size of each), the engine's settings written and a copy kept at once, pausePlayingAlone() (pauses a game that is being played alone and says whether it did), resumePausedByPage() (takes up a game that the page paused, and says whether it did), and its file system.
 * onStop is called once if the running game then quits or dies; target is where the browser reports uncaught errors.
 * saves (see saves.js) keeps the saved games and settings (see settings.js) the key bindings and settings; without them both last as long
 * as the page. */
export function startEngine({ game, files, canvas, factory = globalThis.Xash3D, address = (url) => url, onStop, target = globalThis, saves, settings, renderer = RENDERERS.dflt, load, onRendererChanged, hidden = () => globalThis.document?.visibilityState === 'hidden' }) {
	return new Promise((resolve, reject) => {
		let up = false, stopped = false, engine = null;
		const libraries = { ...ENGINE_LIBRARIES, ...gameLibraries(game) };
		// where the engine writes the games it saves (saves.js keeps that folder across reloads)
		const saveDir = `/rodir/${folderOf(game)}/save`;
		const stop = () => {
			if (stopped) return;
			stopped = true;
			if (engine) settings?.keep(engine.FS); // quitting has just written them
			if (saves) saves.flush().finally(onStop);
			else onStop();
		};
		// The page may be about to close. Escape leaves a settings screen without writing anything, so the engine is asked to write now.
		const command = (text) => engine.ccall('Cmd_ExecuteString', null, ['string'], [text]);
		// what a key does, by the engine's name for it ('w', 'UPARROW', 'MOUSE1'): '' for none (Wasm_KeyBinding is the engine patch of recipe/patches/engine-key-binding-export.patch)
		const binding = (name) => engine.ccall('Wasm_KeyBinding', 'string', ['string'], [name]);
		// the value of a cvar, as the engine has it now (Wasm_CvarValue is the engine patch of recipe/patches/engine-cvar-export.patch): NaN from an engine that has not got the function
		const cvar = (name) => {
			try {
				return engine.ccall('Wasm_CvarValue', 'number', ['string'], [name]);
			} catch {
				return NaN;
			}
		};
		// the text of a cvar (Wasm_CvarString, of recipe/patches/engine-cvar-export.patch as well: the gamepad's axis binding, joy_axis_binding, is one): null where the engine has none, or has not the function
		const cvarText = (name) => {
			try {
				const text = engine.ccall('Wasm_CvarString', 'string', ['string'], [name]);
				return typeof text === 'string' && text !== '' ? text : null;
			} catch {
				return null;
			}
		};
		// pauses a game that is being played alone, and says whether it did (Wasm_PausePlayingAlone, recipe/patches/engine-pause-export.patch): false from an engine that has not got the function, or has no game to pause
		const asked = (name) => {
			try {
				return engine.ccall(name, 'number', [], []) === 1;
			} catch {
				return false;
			}
		};
		const pausePlayingAlone = () => asked('Wasm_PausePlayingAlone');
		// takes up a game that the page paused (and no other pause), and says whether it did (Wasm_ResumePausedByPage, the same patch)
		const resumePausedByPage = () => asked('Wasm_ResumePausedByPage');
		// the games the engine has saved (valve/save/NAME.sav, with NAME.bmp beside each), by name, with the size of each file: [] where the folder is not there yet
		const savedGames = () => {
			try {
				return engine.FS.readdir(saveDir).filter((file) => /\.sav$/i.test(file)).map((file) => ({ name: file.replace(/\.sav$/i, ''), size: engine.FS.stat(`${saveDir}/${file}`).size }))
					.sort((a, b) => a.name.localeCompare(b.name));
			} catch {
				return [];
			}
		};
		const saveSettings = () => {
			if (stopped) return;
			try {
				command('host_writeconfig');
			} catch (error) {
				console.warn(`The engine did not write its settings: ${error}`);
			}
			settings?.keep(engine.FS);
		};
		const writeSettings = saveSettings;
		const watch = () => {
			// a page that is hidden pauses a game that is being played alone, and leaves it paused for the player (auto-pause.js)
			pauseWhenHidden({ target, hidden, pause: () => { if (up && !stopped) pausePlayingAlone(); } });
			// and a click on the game takes it up again if it is the page that paused it
			if (typeof canvas?.addEventListener === 'function') resumeOnClick({ element: canvas, resume: () => { if (up && !stopped) resumePausedByPage(); } });
			if (!settings) return;
			target.addEventListener('visibilitychange', writeSettings);
			target.addEventListener('pagehide', writeSettings);
		};

		const textures = createTextureRecord(); // what the renderer of this game makes, for another one to make again
		const started = factory({
			arguments: engineArguments(game, { renderer, load }),
			canvas,
			dynamicLibraries: Object.keys(libraries),
			locateFile: (name) => address(libraries[name] || (name === 'xash.wasm' ? './xash3d/xash.wasm' : name)),
			preRun: saves ? [restoreFirst(saves)] : [],
			// the engine's filesystem library calls this after writing or deleting a file
			callbacks: {
				fsSyncRequired: () => {
					saves?.changed();
					if (engine) settings?.changed(engine.FS);
				},
				// the renderer changed in the running game, as the game bar or the game's Video modes asked (the engine patch engine-window-kept.patch): ok is false where it did not take over
				rendererChanged: (name, ok) => onRendererChanged?.(name, ok),
				// each texture that the renderer makes for the engine, its libraries and the models, and the numbers that are kept for them (recipe/patches/engine-swap-textures.patch)
				textureMade: (entry) => textures.made(entry),
				textureFreed: (num) => textures.freed(num),
				textureReserved: (num) => textures.has(num),
				textureCount: () => textures.count(),
				textureAt: (index) => textures.at(index)
			},
			onRuntimeInitialized() {
				try {
					engine = this;
					settings?.apply(files); // the player's own over what the data brought
					for (const [path, bytes] of files) {
						const full = `/rodir/${path}`;
						this.FS.mkdirTree(full.slice(0, full.lastIndexOf('/')));
						this.FS.writeFile(full, bytes);
						files.delete(path); // the engine has its own copy now
					}
					this.FS.chdir('/rodir');
					this.FS.mkdir('/rwdir');
					up = true;
					watch();
					resolve({ command, binding, cvar, cvarText, savedGames, saveSettings, pausePlayingAlone, resumePausedByPage, FS: this.FS });
				} catch (error) {
					reject(error);
				}
			},
			onAbort: (reason) => up ? stop() : reject(new Error(`The game stopped: ${reason}`)),
			// Quit and fatal errors end the engine with an exit (recipe/patches/engine-web-exit.patch). Other uncaught errors, a refused pointer lock for one, leave the game running.
			onExit: () => stop()
		});
		Promise.resolve(started).catch(reject);
	});
}
