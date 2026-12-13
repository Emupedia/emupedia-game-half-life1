// A game that is being played alone is paused when the page is hidden. The browser stops the frames of a hidden page, so the game stands still anyway, but it would go on the moment the page is shown,
// before the player is back (in the middle of a fight, with the page just brought to the front). Paused it waits: the game's own pause (its key, the gamepad's Back button) takes it up again. The engine
// says whether there is a game to pause (Wasm_PausePlayingAlone, recipe/patches/engine-pause-export.patch: a level of a single player game that is running, with no menu or console open and not paused
// already) and pauses it in the same call, so that a game that the player paused is not turned back on, as the toggling pause command would.

/** target: where the page is shown or hidden (the window: the event bubbles to it); hidden(): whether the page is hidden now; pause(): asks the engine to pause what it can. Returns a function that stops it. */
export function pauseWhenHidden({ target, hidden, pause }) {
	const changed = () => {
		if (hidden()) pause();
	};
	target.addEventListener('visibilitychange', changed);
	return () => target.removeEventListener('visibilitychange', changed);
}
