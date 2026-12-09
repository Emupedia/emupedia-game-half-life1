// The rows of the game itself at the top of Keyboard controls in the game bar (Controls): the built-in on-screen keyboard of the game's own Gamepad screen (osk_enable), which is the one setting there that is about
// the keyboard and not about the gamepad. Redefine keyboard keys, which the shell puts last, comes after a separator.

const HELP = 'Enable the built-in on-screen keyboard, in case your platform does not have one.';

/**
 * Makes the function that adds the rows to Keyboard controls (the game's `bar.menu.keyboard.rows(d, ui)`). engine: { cvar(name), command(text) }: the number a cvar has now (null where the engine has none, or
 * is not up: the row shows the engine's own start, off) and a console command typed into the engine.
 */
export function keyboardRows({ cvar, command }) {
	const on = () => (cvar('osk_enable') ?? 0) !== 0;
	return (d, ui) => {
		d.push({ kind: 'toggle', label: 'Builtin on-screen keyboard', value: on() ? 'On' : 'Off', help: HELP, act: () => { command(`osk_enable ${on() ? 0 : 1}`); ui.render(); } });
		return d;
	};
}
