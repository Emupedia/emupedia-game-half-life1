// The rows of Gamepad controls in the game bar (Controls): the settings of the game's own Gamepad screen (Configuration, Gamepad), on the same cvars, so that the two screens agree. The game bar types a console
// command for a change, and reads what the engine has when its panel is drawn (the game's screen reads the cvars when it opens, and writes them when it closes).
//
// The screen has six choices for the axes of a gamepad, one for each (the first two are the left stick, the next two the right stick, then the triggers): which movement the axis makes, in joy_axis_binding, a
// string of one letter for each axis, "sfpyrl" at the start. The letters are the engine's and its screen writes them for the names it shows: Yaw is p and Pitch is y (the engine names its horizontal look
// pitch, joy_pitch, which the screen calls Look X, and the vertical one yaw, joy_yaw, Look Y). Then the built-in on-screen keyboard (osk_enable), and the sensitivity of each of four movements, from 0, with a
// checkbox for each that inverts it (the cvar is negative then).

// the choices of an axis, as the game's screen has them: the letter of joy_axis_binding and the name
export const AXES = [['s', 'Side'], ['f', 'Forward'], ['p', 'Yaw'], ['y', 'Pitch'], ['r', 'Right Trigger'], ['l', 'Left Trigger'], ['0', 'Not bound']];
export const DEFAULT_BINDING = 'sfpyrl';                         // (the engine's own start)
const NAMES = new Map(AXES);
const COUNT = 6;

// [label, cvar, most, start, what it does]
const SENSITIVITIES = [
	['Side', 'joy_side', 1, 1, 'How far the stick moves you to the side: 0 to 1.'],
	['Forward', 'joy_forward', 1, 1, 'How far the stick moves you forward and back: 0 to 1.'],
	['Look X', 'joy_pitch', 200, 100, 'How fast the stick turns the view sideways.'],
	['Look Y', 'joy_yaw', 200, 100, 'How fast the stick turns the view up and down.']
];
const INVERT_HELP = {
	Side: 'Move to the other side: the stick that moved you left moves you right.',
	Forward: 'Move the other way: the stick that moved you forward moves you back.',
	'Look X': 'Turn the other way sideways.',
	'Look Y': 'Look the other way up and down: pushed forward looks up.'
};
const AXIS_HELP = 'What this axis of the gamepad does. The first two are usually the left stick (sideways, then forward and back), the next two the right stick, then the triggers.';
const OSK_HELP = 'Enable the built-in on-screen keyboard, in case your platform does not have one.';

/**
 * Makes the function that adds the rows to Gamepad controls (the game's `bar.menu.gamepad.rows(d, ui)`). engine: { cvar(name), text(name), command(text) }: the number a cvar has now (null where the engine has
 * none, or is not up: the row shows the engine's own start), the text of a cvar (null likewise), and a console command typed into the engine. ui is the shell's (choiceRow, render).
 */
export function gamepadRows({ cvar, text, command }) {
	// the binding now, six letters: a letter that means nothing, or none, is not bound
	const binding = () => {
		const now = text('joy_axis_binding') ?? DEFAULT_BINDING;
		return Array.from({ length: COUNT }, (_, i) => (NAMES.has(now[i]) ? now[i] : '0')).join('');
	};
	const number = (value) => Math.round(value * 10) / 10;

	return (d, ui) => {
		const toggle = (label, value, help, act) => ({ kind: 'toggle', label, value: value ? 'On' : 'Off', help, act: () => { act(); ui.render(); } });
		d.push({ kind: 'grp', label: 'Axis binding map' });
		const now = binding();
		for (let i = 0; i < COUNT; i++) {
			d.push(ui.choiceRow({
				label: `Axis ${i + 1}`, value: NAMES.get(now[i]), help: AXIS_HELP,
				choices: () => AXES.map(([letter, name]) => ({
					label: name, help: letter === '0' ? 'The axis does nothing.' : `The axis makes the ${name.toLowerCase()} movement.`, checked: binding()[i] === letter,
					set: () => { const bound = binding(); command(`joy_axis_binding ${bound.slice(0, i)}${letter}${bound.slice(i + 1)}`); }
				}))
			}));
		}
		d.push(toggle('Builtin on-screen keyboard', (cvar('osk_enable') ?? 0) !== 0, OSK_HELP, () => command(`osk_enable ${(cvar('osk_enable') ?? 0) !== 0 ? 0 : 1}`)));
		for (const [label, name, most, start, help] of SENSITIVITIES) {
			const value = () => cvar(name) ?? start;
			d.push({
				kind: 'range', label, min: 0, max: most, step: 0.1, dflt: start, live: true, help, fmt: (v) => Number(v).toFixed(1),
				get: () => Math.abs(value()),
				set: (v) => command(`${name} ${value() < 0 ? -number(v) : number(v)}`)
			});
			d.push(toggle(`Invert ${label === 'Side' || label === 'Forward' ? label.toLowerCase() : label}`, value() < 0, INVERT_HELP[label], () => command(`${name} ${number(-value())}`)));
		}
		return d;
	};
}
