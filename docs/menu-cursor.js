// The cursor of the engine's own menu while the page holds the mouse. A browser hides the pointer while a page has it locked for a game (pointer lock: the Capture mouse button of the game bar,
// Capture mouse on click, or the game itself), and the menu, which still follows the movement, then has nothing to show where it is. The menu library (libmenu.wasm, recipe/patches/
// mainui-software-cursor.patch) can draw an arrow of its own at the position of its cursor: the cvar ui_draw_cursor (0 and not saved at the start). This tells it 1 whenever the page holds the
// pointer, and 0 when it lets go. In a game the menu is not drawn, so nothing shows there.

/**
 * document: the page's (null for a page with none); command(text): types a console command into the engine, which does nothing until it is up.
 * Returns { apply(), stop() }: apply() says how the pointer is now (the engine is up: it may have missed a lock that came before), stop() follows no more.
 */
export function bindMenuCursor({ document, command }) {
	const say = () => command(`ui_draw_cursor ${document?.pointerLockElement ? 1 : 0}`);
	document?.addEventListener('pointerlockchange', say);
	return {
		apply: say,
		stop() { document?.removeEventListener('pointerlockchange', say); },
	};
}
