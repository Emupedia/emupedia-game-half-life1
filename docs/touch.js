// The touch controls of the engine (its touch layer: buttons over the picture, the left half of the screen to move, the right half to look) in the game bar: Controls, Touch controls, Show
// controls. The engine has a cvar for it, touch_enable (1: the layer is used, and a finger on the picture is its input; 0: a finger is the mouse), which it keeps in config.cfg and which
// its own menu (Configuration, Touch) switches. On the web it starts at 0, as on a desktop; the page says what the player chose, as it does for the menu's look. The choice is kept in the
// shell's prefs, with the game bar's other choices (and goes with Export data), and the engine is told when it is up and at every change. (In a game that is on a network the engine keeps
// its input devices as they were when it connected; a single-player game and the menu take a change at once.)

import { bindSelectPref } from './select-pref.js';

const KEY = 'touch';

/** What a kept value means: 'on', 'off', or 'auto' for anything else. */
export const modeOf = (value) => (value === 'on' || value === 'off' ? value : 'auto');

/** What touch_enable should be: automatic is for a device whose main pointer is a finger (coarse: a phone or a tablet, not a laptop with a touch screen and a mouse). */
export const touchEnableFor = (mode, coarse) => (mode === 'on' || (mode === 'auto' && coarse) ? 1 : 0);

/** The control of the settings model of the game bar (options.stage.model): one select, which the Controls section lists as Touch controls (the shell's list for Raptor has the same). */
export const TOUCH_MODEL = `<label class="pick" title="Whether the game's touch controls are used: its buttons over the picture, the left half of the screen to move and the right half to look around. Kept in this browser, and in Export data.">
  <span>Show controls</span>
  <select id="touchmode" aria-label="Show controls">
    <option value="auto" data-help="Used on a device whose main pointer is a finger (a phone or a tablet), not with a mouse. The default.">Automatic</option>
    <option value="on" data-help="Always used, also with a mouse: the buttons are drawn over the picture and the screen answers to a finger.">On</option>
    <option value="off" data-help="Never used: a finger on the picture is the mouse, and no buttons are drawn.">Off</option>
  </select>
</label>
`;

/**
 * Makes the select act: it starts at what the prefs kept (automatic when there is nothing, or something else), and a change is kept and typed into the engine as `touch_enable` at once.
 * select: the control of TOUCH_MODEL (null when the page has none); command(text): types a console command into the engine, which does nothing until it is up; coarse(): whether the main
 * pointer of this device is a finger (asked each time the engine is told, so that automatic follows the device). Returns { apply() }: the engine is up now, so it is told what is kept.
 */
export function bindTouch({ prefs, select, command, coarse }) {
	return bindSelectPref({ prefs, key: KEY, fallback: 'auto', normalize: modeOf, select, say: (mode) => command(`touch_enable ${touchEnableFor(mode, coarse())}`) });
}
