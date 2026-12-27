// For the checks that run the real engine: the page loads the engine's script when a game starts (web/engine-files.js), so there is nothing to wrap while the menu is up. This is put in the factory's place
// before then, and wraps whatever the script defines there.

/** Page source, to be run at the menu: the module of the game that starts is kept in window.__mod. */
export const KEEP_ENGINE = `(() => {
	let real = window.Xash3D;
	window.__mod = null;
	const kept = (options) => { const ready = options.onRuntimeInitialized; options.onRuntimeInitialized = function () { window.__mod = this; return ready.call(this); }; return real(options); };
	Object.defineProperty(window, 'Xash3D', { configurable: true, get: () => real && kept, set: (value) => { real = value; } });
})()`;
