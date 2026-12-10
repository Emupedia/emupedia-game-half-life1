// A browser key (KeyboardEvent.code) as the engine names it, for `bind` and `unbind` and for reading the bindings back (engine/client/keys.c, keynames[]): a letter or a digit is itself,
// the rest has a name; left and right Shift, Ctrl and Alt are one key to the engine, and the numpad keys have the names of the arrows they are with Num Lock off.

const OTHERS = {
	Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Quote: "'", Backquote: '`', Backslash: '\\', Comma: ',', Period: '.', Slash: '/',
	// a raw ";" ends a command, so the engine has a name for it
	Semicolon: 'SEMICOLON',
	Space: 'SPACE', Enter: 'ENTER', Tab: 'TAB', Backspace: 'BACKSPACE',
	ArrowUp: 'UPARROW', ArrowDown: 'DOWNARROW', ArrowLeft: 'LEFTARROW', ArrowRight: 'RIGHTARROW',
	ShiftLeft: 'SHIFT', ShiftRight: 'SHIFT', ControlLeft: 'CTRL', ControlRight: 'CTRL', AltLeft: 'ALT', AltRight: 'ALT',
	CapsLock: 'CAPSLOCK', ScrollLock: 'SCROLLOCK', Pause: 'PAUSE',
	Insert: 'INS', Delete: 'DEL', Home: 'HOME', End: 'END', PageUp: 'PGUP', PageDown: 'PGDN',
	Numpad0: 'KP_INS', Numpad1: 'KP_END', Numpad2: 'KP_DOWNARROW', Numpad3: 'KP_PGDN', Numpad4: 'KP_LEFTARROW', Numpad5: 'KP_5', Numpad6: 'KP_RIGHTARROW', Numpad7: 'KP_HOME',
	Numpad8: 'KP_UPARROW', Numpad9: 'KP_PGUP', NumpadDecimal: 'KP_DEL', NumpadEnter: 'KP_ENTER', NumpadAdd: 'KP_PLUS', NumpadSubtract: 'KP_MINUS', NumpadDivide: 'KP_SLASH',
};

/** The engine's name for a key, or null when it has none (or the key is refused: see refusal). */
export function engineKey(code) {
	if (typeof code !== 'string') return null;
	let match = /^Key([A-Z])$/.exec(code);
	if (match) return match[1].toLowerCase();
	match = /^Digit(\d)$/.exec(code);
	if (match) return match[1];
	match = /^F(\d+)$/.exec(code);
	if (match) return Number(match[1]) >= 1 && Number(match[1]) <= 12 && code !== 'F11' ? code : null;
	return OTHERS[code] ?? null;
}

/** Why a key cannot be given to an action, or null. */
export function refusal(code) {
	if (code === 'Escape') return 'Esc opens the game\'s menu, so it cannot be given to an action.';
	if (code === 'F11') return 'F11 is the browser\'s fullscreen.';
	// the engine opens its console on this key before it looks at any binding, and the player can never unbind it
	if (code === 'Backquote') return 'The game keeps this key for its console.';
	if (['MetaLeft', 'MetaRight', 'OSLeft', 'OSRight', 'ContextMenu'].includes(code)) return 'The browser or the system keeps that key.';
	return null;
}

const MOUSE_LABELS = {
	MOUSE1: 'Left mouse button', MOUSE2: 'Right mouse button', MOUSE3: 'Middle mouse button', MOUSE4: 'Mouse button 4', MOUSE5: 'Mouse button 5',
	MWHEELUP: 'Mouse wheel up', MWHEELDOWN: 'Mouse wheel down',
};
const LABELS = {
	UPARROW: 'Up arrow', DOWNARROW: 'Down arrow', LEFTARROW: 'Left arrow', RIGHTARROW: 'Right arrow', SPACE: 'Space', ENTER: 'Enter', TAB: 'Tab', BACKSPACE: 'Backspace',
	SHIFT: 'Shift', CTRL: 'Ctrl', ALT: 'Alt', CAPSLOCK: 'Caps Lock', SCROLLOCK: 'Scroll Lock', INS: 'Insert', DEL: 'Delete', HOME: 'Home', END: 'End', PGUP: 'Page Up', PGDN: 'Page Down',
	PAUSE: 'Pause', SEMICOLON: ';',
	KP_INS: 'Num 0', KP_END: 'Num 1', KP_DOWNARROW: 'Num 2', KP_PGDN: 'Num 3', KP_LEFTARROW: 'Num 4', KP_5: 'Num 5', KP_RIGHTARROW: 'Num 6', KP_HOME: 'Num 7', KP_UPARROW: 'Num 8',
	KP_PGUP: 'Num 9', KP_DEL: 'Num .', KP_ENTER: 'Num Enter', KP_PLUS: 'Num +', KP_MINUS: 'Num -', KP_SLASH: 'Num /',
	...MOUSE_LABELS,
};

/** What a key is called on the screen. A name that the page does not know is shown as it is. */
export function keyLabel(name) {
	if (LABELS[name]) return LABELS[name];
	return /^[a-z]$/.test(name) ? name.toUpperCase() : name;
}

/** The engine's mouse keys, with their labels. */
const MOUSE_ICONS = { MOUSE1: 'mouseL', MOUSE2: 'mouseR', MOUSE3: 'mouseM', MOUSE4: 'mouse', MOUSE5: 'mouse', MWHEELUP: 'up', MWHEELDOWN: 'down' };      // (the game bar's, by the shell's names)
export const MOUSE_KEYS = Object.keys(MOUSE_LABELS).map((key) => ({ key, label: MOUSE_LABELS[key], icon: MOUSE_ICONS[key] }));

// every name the page reads the bindings of: the keys engineKey can give, and the mouse keys
const KEYBOARD = [
	...'abcdefghijklmnopqrstuvwxyz', ...'0123456789', ...Array.from({ length: 10 }, (_, i) => `F${i + 1}`), 'F12',
	...new Set(Object.values(OTHERS)),
];
export const ENGINE_KEYS = [...new Set([...KEYBOARD, ...MOUSE_KEYS.map((m) => m.key)])];

// the first browser key that has each of the engine's names: left Shift, Ctrl and Alt for the one key the engine has for both sides
const CODE_OF = {};
for (const [code, name] of Object.entries(OTHERS)) if (!(name in CODE_OF)) CODE_OF[name] = code;

/** The KeyboardEvent.code that names the picture of an engine key (the game bar's How to play draws a key with the picture of the shell's keys/ folder), or '' for a key that has none
 * (the mouse buttons, a name the page does not know): the bar then draws the key as text. The inverse of engineKey for the keys the page lets an action have. */
export function codeOf(name) {
	if (typeof name !== 'string') return '';
	if (/^[a-z]$/.test(name)) return `Key${name.toUpperCase()}`;
	if (/^\d$/.test(name)) return `Digit${name}`;
	if (/^F(?:[1-9]|1[0-2])$/.test(name)) return name;
	return CODE_OF[name] ?? '';
}
