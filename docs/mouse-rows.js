// The game's own mouse settings, as rows of Mouse controls in the game bar (Controls). They are the ones of the game's Advanced controls screen (Configuration, Controls, Advanced) that change what the mouse
// does in this build, on the same cvars that it has, so that the two screens agree: the game bar types a console command for a change, and reads what the engine has when its panel is drawn (the game's
// screen reads them when it opens, and writes them when it closes).
//
// Not here: Crosshair and Auto-aim of that screen, which are not about the mouse (they are at the top of the Game section, game-rows.js), and Mouse look, Look spring and Look strafe, which change nothing here. The client of this page (hlsdk-portable) has
// the engine collect the mouse itself (IN_ClientLookEvent: the engine's IN_CollectInput turns the view with m_pitch, m_yaw and look_filter, and the sensitivity), and never asks the client's mouse look
// button (in_mlook) or lookspring or lookstrafe: on the real engine the view turns by the same picture with the button up and down and lookstrafe 1 (wasm/mouse-check.mjs says it in its header).
// Raw input, the last of the screen's, is the shell's (capture.js: it is how the browser is asked for the lock of the mouse), and shell-config.js links it to the engine's m_rawinput.

export const SENSITIVITY = { min: 0, max: 20, step: 0.1, dflt: 3 };      // (the slider of the game's screen: 0 to 20 in tenths; the game starts at 3: default.cfg)
const PITCH = 0.022;                                                      // (m_pitch of the engine: a negative one reverses the mouse)

const HELP = {
	sensitivity: 'How far the view turns for each movement of the mouse. The game starts at 3; a double-click on the slider goes back to it.',
	reverse: 'Move the mouse back to look up (and forward to look down), as a flight stick does.',
	filter: 'Smooth the mouse movement: each movement is averaged with the one before it.'
};

/**
 * Makes the function that adds the rows to Mouse controls (the game's `bar.menu.mouse.rows(d, ui)`). engine: { cvar(name), command(text) }: the number a cvar has now (null where the engine has
 * none, or is not up: the row shows the game's own start), and a console command typed into the engine.
 */
export function mouseRows({ cvar, command }) {
	// a cvar as an on or off, with what it is when the engine has none
	const flag = (name, fallback = false) => {
		const value = cvar(name);
		return value === null ? fallback : value !== 0;
	};
	const toggle = (ui, label, value, help, act) => ({ kind: 'toggle', label, value: value ? 'On' : 'Off', help, act: () => { act(); ui.render(); } });

	return (d, ui) => {
		d.push({
			kind: 'range', label: 'Mouse sensitivity', ...SENSITIVITY, live: true, help: HELP.sensitivity,
			fmt: (v) => Number(v).toFixed(1),
			get: () => cvar('sensitivity') ?? SENSITIVITY.dflt,
			set: (v) => command(`sensitivity ${Math.round(v * 10) / 10}`)
		});

		const pitch = cvar('m_pitch') || PITCH;                           // (a pitch of 0, or none yet, turns to the game's own)
		d.push(toggle(ui, 'Reverse mouse', pitch < 0, HELP.reverse, () => command(`m_pitch ${Number((-pitch).toFixed(6))}`)));

		// the engine's look_filter, and the client's m_filter with it (the game's screen writes both)
		const filter = flag('look_filter', flag('m_filter'));
		d.push(toggle(ui, 'Mouse filter', filter, HELP.filter, () => { command(`look_filter ${filter ? 0 : 1}`); command(`m_filter ${filter ? 0 : 1}`); }));
		return d;
	};
}
