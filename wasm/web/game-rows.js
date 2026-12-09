// The settings of the game's own Advanced controls screen that are not about the mouse (mouse-rows.js has the ones that are), as rows at the top of the Game section of the game bar: Crosshair and Auto-aim, on
// the cvars that the screen links, so that the two agree. The game bar types a console command for a change and reads what the engine has when its panel is drawn.

const HELP = {
	crosshair: 'Show the crosshair of the weapon that you aim with.',
	aim: 'Help aim at enemies: your weapons aim a little towards the enemy in front of the crosshair.'
};

/**
 * Makes the function that adds the rows to the Game section (the game's `bar.menu.game.rows`, which calls it first). engine: { cvar(name), command(text) }: the number a cvar has now (null where the engine has
 * none, or is not up: the row shows the engine's own start, on) and a console command typed into the engine.
 */
export function gameRows({ cvar, command }) {
	const on = (name) => (cvar(name) ?? 1) !== 0;               // (both start on: crosshair of the engine, sv_aim of the game)
	return (d, ui) => {
		const toggle = (label, name, help) => ({ kind: 'toggle', label, value: on(name) ? 'On' : 'Off', help, act: () => { command(`${name} ${on(name) ? 0 : 1}`); ui.render(); } });
		d.push(toggle('Crosshair', 'crosshair', HELP.crosshair));
		d.push(toggle('Auto-aim', 'sv_aim', HELP.aim));
		return d;
	};
}
