// Holds the window's resize events back from the engine until the window has been quiet, so that dragging the edge of the window is one resize for it, not a hundred.
//
// The engine takes the size of its canvas again on every resize event (SDL's window handler, which the browser calls for each one), and its menu then builds all its fonts again whenever
// the height has moved by more than a tenth of 768 pixels since the last time (mainui, CFontManager::VidInit), in the game as well as in the menu. That is 0.3 to 0.9 s of the main
// thread for each new size, with the game stopped; a drag of the window edge asks for one every few steps. Held back, the game goes on drawing at the old size and the browser stretches
// its canvas to the new box, and when the drag is over the engine hears one resize, for the size the window has. That needs the canvas to be the whole box whatever shape its picture
// has (the shell's style sheet, for a game with its own canvas in fullscreen too): the engine takes the size of the canvas's box, so a box that follows the old picture's shape would
// be the size it keeps.
//
// The guard is a listener on the window that is registered after the page's own (the shell's, which hear every event as before) and before the engine's (the engine starts when a game
// is chosen): it stops the event there, and dispatches a new one to the window after the quiet. That one passes, to the engine and the others alike.

/** The quiet, in milliseconds, after the last resize event before the engine hears of it. */
export const QUIET = 300;

/**
 * target: the window; quiet: how long it has to be quiet; timers: { set(task, ms), clear(timer) }, makeEvent(): the event to dispatch (both for tests).
 * Returns a function that stops guarding (the event that was waiting is dropped).
 */
export function quietResize({
	target = globalThis, quiet = QUIET,
	timers = { set: (task, ms) => setTimeout(task, ms), clear: (timer) => clearTimeout(timer) },
	makeEvent = () => (typeof UIEvent === 'function' ? new UIEvent('resize', { view: globalThis }) : new Event('resize'))
} = {}) {
	const delivered = new WeakSet();
	let timer = null;

	const onResize = (event) => {
		if (delivered.has(event)) return;                                       // (the one that was let through)
		event.stopImmediatePropagation();
		if (timer !== null) timers.clear(timer);
		timer = timers.set(() => {
			timer = null;
			const again = makeEvent();
			delivered.add(again);
			target.dispatchEvent(again);
		}, quiet);
	};

	target.addEventListener('resize', onResize);
	return () => {
		target.removeEventListener('resize', onResize);
		if (timer !== null) timers.clear(timer);
		timer = null;
	};
}
