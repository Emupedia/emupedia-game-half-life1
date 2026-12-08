// A select of the game bar that is kept in the shell's prefs and told to the engine as a console command: the choices of the menu's look (menu-look.js, menu-art.js). It starts at what
// the prefs kept, a change is kept and told at once, and the engine is told what is kept when it is up.

/**
 * prefs: the shell's { get(name, fallback), set(name, value) }; key: the name kept in them; fallback: the value when nothing is kept; normalize(value): the kept value that a value
 * means (anything it does not know is one of the choices); select: the control (null when the page has none); say(value): types the console command of a value into the engine.
 * Returns { apply() }: the engine is up now, so it is told what is kept.
 */
export function bindSelectPref({ prefs, key, fallback, normalize, select, say }) {
	const kept = () => normalize(prefs.get(key, fallback));
	if (select) {
		select.value = kept();
		select.addEventListener('change', () => {
			const value = normalize(select.value);
			select.value = value;
			prefs.set(key, value);
			say(value);
		});
	}
	return {
		apply() {
			say(select ? normalize(select.value) : kept());
		}
	};
}
