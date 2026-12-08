// The background and the title of the engine's own menu, each On or Off in the game bar's Game section. On (the default): the menu draws the HD background and the animated title of the
// Half-Life 25th anniversary update (hd-background.js and animated-title.js bring them to every entry). Off: the older background of the game (gfx/shell/splash.bmp), or no title.
// The menu library reads a cvar for each every time it draws, so that a choice acts at once, with the menu open and without a restart: ui_prefer_won_background (the menu's own: 1 prefers
// the older background) and ui_animated_title (recipe/patches/mainui-title-switch.patch: 0 draws no title). Both are kept in the shell's prefs, with the game bar's other choices (and go
// with Export data), and the engine is told when it is up.

import { bindSelectPref } from './select-pref.js';

/** What a kept value means: 'off', or 'on' for anything else. */
export const onOf = (value) => (value === 'off' ? 'off' : 'on');

/** The controls of the settings model of the game bar (options.stage.model): two selects, which the Game section lists. */
export const MENU_ART_MODEL = `<label class="pick" title="The background picture of the menu of the game.">
  <span>HD background</span>
  <select id="hdbackground" aria-label="HD background">
    <option value="on" data-help="The menu's background is the wide, sharp picture of the Half-Life 25th anniversary update. The default.">On</option>
    <option value="off" data-help="The menu's background is the older picture that the game has always had.">Off</option>
  </select>
</label>
<label class="pick" title="The title at the top of the menu of the game.">
  <span>Animated title</span>
  <select id="animatedtitle" aria-label="Animated title">
    <option value="on" data-help="The title at the top of the menu blinks and drifts, as it does in the Half-Life 25th anniversary update. The default.">On</option>
    <option value="off" data-help="The menu has no title at the top.">Off</option>
  </select>
</label>
`;

/**
 * Makes the two selects act: they start at what the prefs kept (on when there is nothing, or something else), and a change is kept and typed into the engine at once.
 * background, title: the controls of MENU_ART_MODEL (null when the page has none); command(text): types a console command into the engine, which does nothing until it is up.
 * Returns { apply() }: the engine is up now, so it is told what is kept (the menu starts with both on).
 */
export function bindMenuArt({ prefs, background, title, command }) {
	const parts = [
		bindSelectPref({ prefs, key: 'hdbackground', fallback: 'on', normalize: onOf, select: background, say: (value) => command(`ui_prefer_won_background ${value === 'off' ? 1 : 0}`) }),
		bindSelectPref({ prefs, key: 'animatedtitle', fallback: 'on', normalize: onOf, select: title, say: (value) => command(`ui_animated_title ${value === 'off' ? 0 : 1}`) })
	];
	return {
		apply() {
			for (const part of parts) part.apply();
		}
	};
}
