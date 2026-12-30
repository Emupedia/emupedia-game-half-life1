// The background and the title of the engine's own menu (HD backgrounds and Animated game title), each On or Off in the Menu appearance list of the game bar's Game section, as a switch. On (the default, but for the HD background with the software renderer: renderer.js): the menu draws the HD background and the animated
// title of the Half-Life 25th anniversary update (hd-background.js and animated-title.js bring them to every entry). Off: the older background of the game (gfx/shell/splash.bmp), or no title.
// The menu library reads a cvar for each every time it draws, so that a choice acts at once, with the menu open and without a restart: ui_prefer_won_background (the menu's own: 1 prefers
// the older background) and ui_animated_title (recipe/patches/mainui-title-switch.patch: 0 draws no title). Both are kept in the shell's prefs, with the game bar's other choices (and go
// with Export data), and the engine is told when it is up.

import { menuDefaults } from './renderer.js';
import { bindTogglePref } from './select-pref.js';

/** What a kept value means: 'off', or 'on' for anything else. */
export const onOf = (value) => (value === 'off' ? 'off' : 'on');

/** The controls of the settings model of the game bar (options.stage.model): two buttons whose aria-pressed is the switch, which the Game section lists as switches (the shell's toggleRow). */
export const MENU_ART_MODEL = `<button type="button" id="hdbackground" class="btn" aria-pressed="true" title="On: the background of the menu of the game is the wide, sharp picture of the Half-Life 25th anniversary update. Off: it is the older picture that the game has always had. On is the default with WebGL 2, Off with the software renderer.">HD backgrounds</button>
<button type="button" id="animatedtitle" class="btn" aria-pressed="true" title="On (the default): the title at the top of the menu of the game blinks and drifts, as it does in the Half-Life 25th anniversary update. Off: the menu has no title at the top.">Animated game title</button>
`;

/**
 * Makes the two switches act: they start at what the prefs kept (when there is nothing, menuDefaults of renderer.js; on when there is something else), and a click is kept and typed into the engine at once.
 * background, title: the buttons of MENU_ART_MODEL (null when the page has none); command(text): types a console command into the engine, which does nothing until it is up.
 * Returns { apply(), refresh() }: apply() as the engine is up, which is then told what is kept (the menu starts with both on); refresh() sets the switches from what is kept now (another
 * renderer has other defaults).
 */
export function bindMenuArt({ prefs, background, title, command }) {
	const parts = [
		bindTogglePref({ prefs, key: 'hdbackground', normalize: onOf, fallback: () => menuDefaults(prefs).hdbackground, button: background, say: (value) => command(`ui_prefer_won_background ${value === 'off' ? 1 : 0}`) }),
		bindTogglePref({ prefs, key: 'animatedtitle', normalize: onOf, button: title, say: (value) => command(`ui_animated_title ${value === 'off' ? 0 : 1}`) })
	];
	return {
		apply() {
			for (const part of parts) part.apply();
		},
		refresh() {
			for (const part of parts) part.refresh();
		}
	};
}
