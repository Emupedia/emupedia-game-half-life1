// How the engine's own menu is drawn (the Menu style row of the Menu appearance list of the game bar's Game section): its buttons and headings written in its own font (Fonts, the default with WebGL 2), or drawn from the bitmap pictures that the game has
// for them (Bitmaps: Half-Life brings the old pictures of the first Xash3D, the other entries the ones that come with the engine). The values kept stay 'text' and 'pictures', as they
// were when the row was called Menu lettering with the choices Text and Pictures (later In-Game Menu Renderer and Renderer), so what was kept still means the same. The menu library (libmenu.wasm, recipe/patches/
// mainui-menu-text.patch) has a cvar for it, ui_render_text (1: text, 0: pictures), which it reads every time it draws, so that the choice of the game bar acts at once, with the menu
// open and without a restart. The choice is kept in the shell's prefs, with the game bar's other choices (and goes with Export data), and the engine is told when it is up.

import { menuDefaults } from './renderer.js';
import { bindSelectPref } from './select-pref.js';

const KEY = 'menulook';

/** What a kept value means: 'pictures', or 'text' for anything else. */
export const lookOf = (value) => (value === 'pictures' ? 'pictures' : 'text');

/** The control of the settings model of the game bar (options.stage.model): one select, which the Game section lists. */
export const MENU_LOOK_MODEL = `<label class="pick" title="How the menu of the game draws its buttons and headings: with its own fonts, or with the bitmap pictures that the game has for them.">
  <span>Menu style</span>
  <select id="menulook" aria-label="Menu style">
    <option value="text" data-help="The menu writes its buttons and headings itself, with one font, the same in every game. The default with WebGL 2.">Fonts</option>
    <option value="pictures" data-help="The menu draws the bitmap pictures that the game has for its buttons and headings: Half-Life brings the old ones of the first Xash3D, the other games the ones that come with the engine. The default with the software renderer.">Bitmaps</option>
  </select>
</label>
`;

/**
 * Makes the select act: it starts at what the prefs kept (when there is nothing, menuDefaults of renderer.js; text when there is something else), and a change is kept and typed into the engine as `ui_render_text`
 * at once. select: the control of MENU_LOOK_MODEL (null when the page has none); command(text): types a console command into the engine, which does nothing until it is up.
 * Returns { apply(), refresh() }: apply() as the engine is up, which is then told what is kept (the menu starts with text); refresh() sets the select from what is kept now (another
 * renderer has other defaults).
 */
export function bindMenuLook({ prefs, select, command }) {
	return bindSelectPref({ prefs, key: KEY, fallback: () => menuDefaults(prefs).menulook, normalize: lookOf, select, say: (look) => command(`ui_render_text ${look === 'pictures' ? 0 : 1}`) });
}
