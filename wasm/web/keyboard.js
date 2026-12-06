// Keys the browser keeps for itself. Half-Life ducks with Ctrl and walks forward with W, and Ctrl+W is the browser's "close this tab": a page
// cannot cancel it, preventDefault does nothing for it. Two things help.
//
// Keyboard Lock (navigator.keyboard.lock) hands such keys to the page. Chrome and Edge honour it only while the page is fullscreen, which
// the page's own Fullscreen button starts, and only for keys the system lets go of. Firefox and Safari have no Keyboard Lock.
//
// For the rest, a leave guard makes the browser ask "Leave site?" before it closes the tab, reloads or goes elsewhere, for as long as a
// game runs. A Ctrl+W in a normal window then costs a dialog to cancel instead of the game.

// the keys that Ctrl turns into closing a tab (W), reopening one (T) or opening a window (N), which the game's keys can reach
const DEFAULT_KEYS = ['KeyW', 'KeyT', 'KeyN'];

/** Locks the keys while the document is fullscreen and gives them back when it is not. Nothing happens in a browser without the API.
 * A lock the browser refuses is warned about, not thrown. */
export function lockKeysInFullscreen({ document = globalThis.document, keyboard = globalThis.navigator?.keyboard, keys = DEFAULT_KEYS, warn = console.warn } = {}) {
	if (!document || typeof keyboard?.lock !== 'function') return;

	const update = () => {
		if (document.fullscreenElement) {
			Promise.resolve(keyboard.lock(keys)).catch((error) => warn(`The keys were not locked: ${error?.message ?? error}`));
		} else {
			keyboard.unlock?.();
		}
	};
	document.addEventListener('fullscreenchange', update);
	if (document.fullscreenElement) update();
}

/** on() makes the browser ask before the page goes away; off() stops that, as the page must before it reloads itself. */
export function createLeaveGuard(target = globalThis) {
	const ask = (event) => {
		event.preventDefault();
		event.returnValue = ''; // older browsers want this
	};
	return {
		on: () => target.addEventListener('beforeunload', ask), // the same function twice is added once
		off: () => target.removeEventListener('beforeunload', ask)
	};
}
