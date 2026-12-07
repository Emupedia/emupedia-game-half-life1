// The game's own lists of what a key can do and of the keys a new game starts with, read from its data: valve/gfx/shell/kb_act.lst (a command and its name, "+forward" "Move forward",
// the list of the in-game Controls menu) and kb_def.lst (a key and its command, "w" "+forward"). Each menu entry has its own: Day One's list is not the retail one, and Day One has no
// kb_def.lst.

// the groups of the screen, in order
export const GROUPS = ['Movement', 'Looking', 'Actions', 'Weapons', 'Other'];

const MOVEMENT = ['+forward', '+back', '+moveleft', '+moveright', '+jump', '+duck', '+moveup', '+movedown', '+speed', '+strafe'];
const LOOKING = ['+left', '+right', '+lookup', '+lookdown', 'centerview', '+mlook', '+klook'];
const ACTIONS = ['+attack', '+attack2', '+reload', '+use', 'impulse 100', 'impulse 201'];
const WEAPONS = /^(slot\d+|invprev|invnext|lastinv)$/;

/** The group of a command; a command the page does not know is in Other. */
export function groupOf(command) {
	if (MOVEMENT.includes(command)) return 'Movement';
	if (LOOKING.includes(command)) return 'Looking';
	if (ACTIONS.includes(command)) return 'Actions';
	if (WEAPONS.test(command)) return 'Weapons';
	return 'Other';
}

// "text" "text", with anything between and around them; a line that is not such a pair is not read
const PAIR = /^\s*"((?:[^"\\]|\\.)*)"\s+"((?:[^"\\]|\\.)*)"\s*$/;
const unescape = (text) => text.replace(/\\(["\\])/g, '$1');

function pairs(text) {
	const out = [];
	for (const line of String(text ?? '').split(/\r?\n/)) {
		const match = PAIR.exec(line);
		if (match) out.push([unescape(match[1]), unescape(match[2])]);
	}
	return out;
}

/** kb_act.lst as [{ id: the command, label, group }], in the order of the file. */
export function parseActions(text) {
	return pairs(text).map(([id, label]) => ({ id, label, group: groupOf(id) }));
}

/** kb_def.lst as [{ key: the engine's name of the key, action: the command }], in the order of the file. */
export function parseDefaults(text) {
	return pairs(text).map(([key, action]) => ({ key, action }));
}

// a line of a cfg file that binds a key: `bind w +forward`, `bind "w" "+forward"`, `bind \ +attack2`, in any case, with a comment after it; an alias that holds a bind is not one
const BIND = /^\s*bind\s+(?:"([^"]*)"|(\S+))\s+(?:"([^"]*)"|(\S+))\s*(?:\/\/.*)?$/i;

/** The keys a new game of an entry starts with: its kb_def.lst, or, when it has none (Day One), the binds of its default.cfg. */
export function entryDefaults(kbDefText, defaultCfgText) {
	const defaults = parseDefaults(kbDefText);
	return defaults.length ? defaults : parseBindLines(defaultCfgText);
}

/** The binds of a cfg file (valve/default.cfg, which an entry without kb_def.lst has its first keys from) as [{ key, action }], in the order of the file: a key bound twice ends with the
 * last, as it does in the engine. */
export function parseBindLines(text) {
	const out = [];
	for (const line of String(text ?? '').split(/\r?\n/)) {
		const match = BIND.exec(line);
		if (match) out.push({ key: match[1] ?? match[2], action: match[3] ?? match[4] });
	}
	return out;
}
