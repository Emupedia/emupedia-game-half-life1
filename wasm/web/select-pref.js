// A control of the game bar that is kept in the shell's prefs and told to the engine as a console command: the choices of the menu's look (menu-look.js, menu-art.js). It starts at what
// the prefs kept, a change is kept and told at once, and the engine is told what is kept when it is up. A select is for a choice of several (the game bar lists its choices in a view of
// their own), a switch for an On and an Off (it is a row that is a switch).

/**
 * prefs: the shell's { get(name, fallback), set(name, value) }; key: the name kept in them; fallback: the value when nothing is kept, or a function that says it (read each time);
 * normalize(value): the kept value that a value means (anything it does not know is one of the choices); select: the control (null when the page has none); say(value): types the console
 * command of a value into the engine.
 * Returns { apply(), refresh() }: apply() as the engine is up, which is then told what is kept; refresh() sets the control from what is kept now.
 */
export function bindSelectPref({ prefs, key, fallback, normalize, select, say }) {
	const kept = () => normalize(prefs.get(key, typeof fallback === 'function' ? fallback() : fallback));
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
		},
		refresh() {
			if (!select) return;
			select.value = kept();
			select.dispatchEvent(new Event('refresh', { bubbles: true })); // (the shell's settings panel reads it anew)
		}
	};
}

/**
 * The same for a switch: a button of the settings model whose aria-pressed is the state, which the game bar shows as a switch and clicks (the shell's toggleRow). The kept values are `on`
 * and `off`: normalize(value) says which one a value means; the button starts at what the prefs kept, and a click turns it, keeps what it turned to and tells the engine at once.
 */
export function bindTogglePref({ prefs, key, normalize, button, say, on = 'on', off = 'off', fallback = on }) {
	const kept = () => normalize(prefs.get(key, typeof fallback === 'function' ? fallback() : fallback));
	const state = () => (button.getAttribute('aria-pressed') === 'true' ? on : off);
	if (button) {
		button.setAttribute('aria-pressed', String(kept() === on));
		button.addEventListener('click', () => {
			const value = state() === on ? off : on;
			button.setAttribute('aria-pressed', String(value === on));
			prefs.set(key, value);
			say(value);
		});
	}
	return {
		apply() {
			say(button ? state() : kept());
		},
		refresh() {
			if (!button) return;
			button.setAttribute('aria-pressed', String(kept() === on));
			button.dispatchEvent(new Event('refresh', { bubbles: true }));
		}
	};
}
