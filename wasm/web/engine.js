// Starting the Xash3D FWGS engine (xash3d/raw.js) with the game data in its file system.
// The library list and where each one is found follow browser-1.2.2/index.html of the webxash3d-fwgs 1.2.2 build.

const LIBRARIES = {
	'filesystem_stdio.wasm': './xash3d/filesystem_stdio.wasm',
	'libref_webgl2.wasm': './xash3d/libref_webgl2.wasm',
	'cl_dlls/menu_emscripten_wasm32.wasm': './xash3d/libmenu.wasm',
	'dlls/hl_emscripten_wasm32.wasm': './hlsdk/dlls/hl_emscripten_wasm32.wasm',
	'cl_dlls/client_emscripten_wasm32.wasm': './hlsdk/cl_dlls/client_emscripten_wasm32.wasm'
};

export const engineArguments = (game) => ['-windowed', '-ref', 'webgl2', '+map', game.map];

/** Writes the files (path -> bytes) under /rodir and runs the game. Resolves once the engine's runtime is up. */
export function startEngine({ game, files, canvas, factory = globalThis.Xash3D, onExit }) {
	return new Promise((resolve, reject) => {
		const started = factory({
			arguments: engineArguments(game),
			canvas,
			dynamicLibraries: Object.keys(LIBRARIES),
			locateFile: (name) => LIBRARIES[name] || (name === 'xash.wasm' ? './xash3d/xash.wasm' : name),
			onRuntimeInitialized() {
				try {
					for (const [path, bytes] of files) {
						const full = `/rodir/${path}`;
						this.FS.mkdirTree(full.slice(0, full.lastIndexOf('/')));
						this.FS.writeFile(full, bytes);
						files.delete(path); // the engine has its own copy now
					}
					this.FS.chdir('/rodir');
					this.FS.mkdir('/rwdir');
					resolve();
				} catch (error) {
					reject(error);
				}
			},
			onAbort: (reason) => reject(new Error(`The game stopped: ${reason}`)),
			onExit
		});
		Promise.resolve(started).catch(reject);
	});
}
