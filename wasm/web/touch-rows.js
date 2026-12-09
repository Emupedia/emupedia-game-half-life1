// The rows of Touch controls in the game bar (Controls), after Show controls: the settings of the game's own Touch options screen (Configuration, Touch, Options), on the same cvars, so that the two screens
// agree. The screen's Enable touch is the bar's Show controls (touch.js). Its profiles (a list of layouts with Activate, Delete, and a name to save a new one under) are left to the game's screen.
//
// The engine keeps these settings, but for Ignore mouse, in its touch file (touch.cfg: the settings and the layout of the buttons), not in config.cfg, and writes that file by itself only when the buttons
// have been moved; its own screen does not write it. So a change made here asks for the file to be written (touch_exportconfig), and the page keeps it with the other settings (settings.js).
// The engine also loads the file only when it first draws the touch controls, which a desktop with them off never does, and writes none before that: it is asked to load it (touch_list, which loads it and
// lists the buttons in the console) before a setting is read or changed.

export const TOUCH_FILE = 'touch.cfg';

// [label, cvar, least, most, step, start, decimals, what it does]
const LOOK = [
	['Look X', 'touch_yaw', 50, 500, 5, 120, 0, 'How fast a swipe on the right half of the screen turns the view sideways.'],
	['Look Y', 'touch_pitch', 50, 500, 5, 90, 0, 'How fast a swipe on the right half of the screen turns the view up and down.'],
	['Side', 'touch_sidezone', 0.02, 1, 0.01, 0.06, 2, 'How far the finger goes, as a part of the screen, to step sideways at full speed: less is more sensitive.'],
	['Forward', 'touch_forwardzone', 0.02, 1, 0.01, 0.06, 2, 'How far the finger goes, as a part of the screen, to run forward or back at full speed: less is more sensitive.']
];
const CURVE = [
	['Power factor', 'touch_pow_factor', 1, 1.7, 0.05, 1.3, 2, 'With acceleration: how much more a faster swipe turns the view. 1 adds nothing.'],
	['Power multiplier', 'touch_pow_mult', 100, 1000, 1, 400, 0, 'With acceleration: how slow a swipe can be and still be sped up by the power factor. Higher reaches slower swipes.'],
	['Exponent', 'touch_exp_mult', 0, 100, 1, 0, 0, 'With acceleration: a second, steeper speeding up of fast swipes. 0 is off.']
];
const GRID_SIZE = ['Grid size', 'touch_grid_count', 25, 100, 5, 50, 0, 'How many squares the grid of the button editor has across the screen.'];

const HELP = {
	mouse: 'The game takes no notice of the mouse: for a touch screen that is also a mouse to the browser. With it on, a mouse does not turn the view.',
	acceleration: 'A fast swipe turns the view further than a slow one of the same length. The three settings below shape it.',
	grid: 'The editor of the touch buttons (in the game: Configuration, Touch) shows a grid, and a button that is moved there lines up with it.',
	reset: 'Puts the sensitivity, the acceleration and the grid back as the game starts them. The places of the buttons stay.'
};

// what the Reset of the game's screen types, in its order (the screen types touch_grid, which is not a cvar of the engine; this is the grid's)
const RESET = [
	['touch_pitch', 90], ['touch_yaw', 120], ['touch_forwardzone', 0.06], ['touch_sidezone', 0.06], ['touch_grid_enable', 1],
	['touch_grid_count', 50], ['touch_nonlinear_look', 0], ['touch_pow_factor', 1.3], ['touch_pow_mult', 400], ['touch_exp_mult', 0]
];

/**
 * Makes the function that adds the rows to Touch controls (the game's `bar.menu.touch.rows(d, ui)`). engine: { cvar(name), live(name), command(text) }: the number a cvar has now (null where the engine has
 * none, or is not up: the row shows the engine's own start), the same from the running engine only (null until it is up), and a console command typed into the engine. ui is the shell's (render, arm, armed,
 * disarm).
 */
export function touchRows({ cvar, live, command }) {
	let loaded = false;
	const load = () => {
		if (loaded || live('touch_yaw') === null) return;
		command('touch_list');
		loaded = true;
	};
	const save = () => {
		command(`touch_config_file "${TOUCH_FILE}"`);
		command(`touch_exportconfig "${TOUCH_FILE}"`);
	};

	return (d, ui) => {
		load();
		const slider = ([label, name, min, max, step, start, decimals, help]) => d.push({
			kind: 'range', label, min, max, step, dflt: start, live: true, help,
			fmt: (v) => Number(v).toFixed(decimals),
			get: () => cvar(name) ?? start,
			set: (v) => {
				load();
				command(`${name} ${Number(Number(v).toFixed(decimals))}`);
				save();
			}
		});
		const toggle = (label, name, start, help, { kept = save } = {}) => {
			const on = (cvar(name) ?? start) !== 0;
			d.push({
				kind: 'toggle', label, value: on ? 'On' : 'Off', help,
				act: () => {
					load();
					command(`${name} ${on ? 0 : 1}`);
					kept();
					ui.render();
				}
			});
		};

		LOOK.forEach(slider);
		d.push({ kind: 'sep' });
		toggle('Ignore mouse', 'm_ignore', 0, HELP.mouse, { kept: () => {} });                       // (m_ignore is in config.cfg: the page writes that itself)
		toggle('Enable acceleration', 'touch_nonlinear_look', 0, HELP.acceleration);
		CURVE.forEach(slider);
		d.push({ kind: 'sep' });
		toggle('Grid', 'touch_grid_enable', 1, HELP.grid);
		slider(GRID_SIZE);
		d.push({ kind: 'sep' });
		const asking = ui.armed() === 'touchreset';
		d.push({
			kind: 'action', icon: 'reset', danger: asking, label: asking ? 'Click again to reset' : 'Reset sensitivity', help: HELP.reset,
			act: () => {
				if (ui.armed() !== 'touchreset') {
					ui.arm('touchreset');
					return;
				}
				ui.disarm();
				load();
				for (const [name, value] of RESET) command(`${name} ${value}`);
				save();
				ui.render();
			}
		});
		return d;
	};
}
