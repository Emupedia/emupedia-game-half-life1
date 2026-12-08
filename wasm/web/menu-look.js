// How the engine's own menu is lettered: its buttons and headings written in its own font (Text, the default), or drawn from the pictures that the game has for them (Pictures:
// Half-Life: Retail brings the old pictures of the first Xash3D, the other entries the ones that come with the engine). The menu library (libmenu.wasm, recipe/patches/
// mainui-menu-text.patch) has a cvar for it, ui_render_text (1: text, 0: pictures), which it reads every time it draws, so that the choice of the game bar acts at once, with the menu
// open and without a restart. The choice is kept in the shell's prefs, with the game bar's other choices (and goes with Export data), and the engine is told when it is up.

const KEY = 'menulook';

/** What a kept value means: 'pictures', or 'text' for anything else. */
export const lookOf = (value) => (value === 'pictures' ? 'pictures' : 'text');

/** The control of the settings model of the game bar (options.stage.model): one select, which the Game section lists. */
export const MENU_LOOK_MODEL = `<label class="pick" title="How the menu of the game writes its buttons and headings: in its own font, or with the pictures that the game has for them.">
  <span>Menu lettering</span>
  <select id="menulook" aria-label="Menu lettering">
    <option value="text" data-help="The menu writes its buttons and headings itself, in one font, the same in every game. The default.">Text</option>
    <option value="pictures" data-help="The menu draws the pictures that the game has for its buttons and headings: Half-Life: Retail brings the old ones of the first Xash3D, the other games the ones that come with the engine.">Pictures</option>
  </select>
</label>
`;

/**
 * Makes the select act: it starts at what the prefs kept (text when there is nothing, or something else), and a change is kept and typed into the engine as `ui_render_text`
 * at once. select: the control of MENU_LOOK_MODEL (null when the page has none); command(text): types a console command into the engine, which does nothing until it is up.
 * Returns { apply() }: the engine is up now, so it is told what is kept (the menu starts with text).
 */
export function bindMenuLook({ prefs, select, command }) {
	const say = (look) => command(`ui_render_text ${look === 'pictures' ? 0 : 1}`);
	const current = () => lookOf(select ? select.value : prefs.get(KEY, 'text'));
	if (select) {
		select.value = lookOf(prefs.get(KEY, 'text'));
		select.addEventListener('change', () => {
			const look = lookOf(select.value);
			select.value = look;
			prefs.set(KEY, look);
			say(look);
		});
	}
	return {
		apply() {
			say(select ? current() : lookOf(prefs.get(KEY, 'text')));
		}
	};
}
