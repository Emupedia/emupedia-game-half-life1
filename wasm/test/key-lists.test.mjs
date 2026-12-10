import test from 'node:test';
import assert from 'node:assert/strict';
import { GROUPS, groupOf, entryDefaults, parseActions, parseBindLines, parseDefaults } from '../web/key-lists.js';

// the shape of valve/gfx/shell/kb_act.lst of the retail data: tabs or spaces between the two quoted texts
const RETAIL_ACTIONS = [
	'"+forward"\t\t\t\t"Move forward"',
	'"+back"\t\t\t\t\t"Move back"',
	'"+moveleft"\t\t\t"Move left (strafe)"',
	'"+jump"\t\t\t\t\t"Jump"',
	'"+speed"             "Walk"',
	'"+attack"\t\t\t\t"Primary attack"',
	'"impulse 100"\t\t\t"Flashlight"',
	'"slot1"\t\t\t\t"Weapon category 1"',
	'"invnext"\t\t\t\t"Next weapon"',
	'"save quick"\t\t\t"Quick save"',
	'"quit"\t\t\t\t\t"Quit game"'
].join('\r\n');

// Day One's own list: it has the swim keys and not Quit, and a command the page does not know
const DAYONE_ACTIONS = '"+moveup"\t"Swim up"\n"+jump"\t"Jump"\n// a comment\n\n"unknowncmd"\t"Something else"\n';

const DEFAULTS = [
	'"w"\t\t\t\t"+forward"',
	'"UPARROW"\t\t"+forward"',
	'"SPACE"\t\t\t"+jump"',
	'";"\t\t\t\t"+mlook"',
	'"\\\\"\t\t\t"+attack2"',
	'"MOUSE1"\t\t"+attack"',
	'"F6"\t\t\t"save quick"'
].join('\r\n');

test('parseActions keeps the file\'s order, the labels, and commands that have a space in them', () => {
	const actions = parseActions(RETAIL_ACTIONS);
	assert.deepEqual(actions.map((a) => a.id), ['+forward', '+back', '+moveleft', '+jump', '+speed', '+attack', 'impulse 100', 'slot1', 'invnext', 'save quick', 'quit']);
	assert.deepEqual(actions.map((a) => a.label).slice(0, 3), ['Move forward', 'Move back', 'Move left (strafe)']);
	assert.equal(actions.find((a) => a.id === '+speed').label, 'Walk');
	assert.equal(actions.find((a) => a.id === 'save quick').label, 'Quick save');
});

test('parseActions puts every command of the retail list in a group, and one it does not know in Other', () => {
	const retail = parseActions(RETAIL_ACTIONS);
	assert.deepEqual(retail.map((a) => [a.id, a.group]), [
		['+forward', 'Movement'], ['+back', 'Movement'], ['+moveleft', 'Movement'], ['+jump', 'Movement'], ['+speed', 'Movement'], ['+attack', 'Actions'],
		['impulse 100', 'Actions'], ['slot1', 'Weapons'], ['invnext', 'Weapons'], ['save quick', 'Other'], ['quit', 'Other']
	]);
	const dayone = parseActions(DAYONE_ACTIONS);
	assert.deepEqual(dayone.map((a) => [a.id, a.group]), [['+moveup', 'Movement'], ['+jump', 'Movement'], ['unknowncmd', 'Other']]);
	for (const a of [...retail, ...dayone]) assert.ok(GROUPS.includes(a.group), a.group);
	assert.deepEqual(GROUPS, ['Movement', 'Looking', 'Actions', 'Weapons', 'Other']);
	assert.equal(groupOf('+lookup'), 'Looking');
	assert.equal(groupOf('slot7'), 'Weapons');
});

test('parseDefaults gives each key with its action, and unescapes the key', () => {
	assert.deepEqual(parseDefaults(DEFAULTS), [
		{ key: 'w', action: '+forward' }, { key: 'UPARROW', action: '+forward' }, { key: 'SPACE', action: '+jump' }, { key: ';', action: '+mlook' },
		{ key: '\\', action: '+attack2' }, { key: 'MOUSE1', action: '+attack' }, { key: 'F6', action: 'save quick' }
	]);
});

test('text that is not a pair of quoted texts is ignored, and no text is no list', () => {
	assert.deepEqual(parseActions('// only a comment\nnot quoted at all\n"one text"\n'), []);
	assert.deepEqual(parseDefaults(''), []);
	assert.deepEqual(parseActions(undefined), []);
});

// the shape of valve/default.cfg of Day One, which has no kb_def.lst: CRLF, bare and quoted words, a spaced key, a key that is a backslash, a command in capitals, a bind written binD,
// aliases that hold a bind, other commands, and no newline at the end
const DEFAULT_CFG = [
	'// default.cfg',
	'unbindall',
	'bind w +forward',
	'bind "a" "+moveleft"',
	'binD s +back',
	'bind ENTER +ATTACK',
	'bind \\ +attack2',
	'bind  "F6"\t"echo Quicksaving...; wait; save quick"  ',
	'bind MOUSE1 "+attack" // the left button',
	'alias +zoom "bind F11 something"',
	'alias both "wait;bind F12 +x"',
	'sensitivity 3',
	'bind only_a_key',
	'bind e +use'
].join('\r\n');

test('parseBindLines reads the binds of a cfg file in order, whatever the case, quoting and spacing, and nothing else', () => {
	assert.deepEqual(parseBindLines(DEFAULT_CFG), [
		{ key: 'w', action: '+forward' }, { key: 'a', action: '+moveleft' }, { key: 's', action: '+back' }, { key: 'ENTER', action: '+ATTACK' }, { key: '\\', action: '+attack2' },
		{ key: 'F6', action: 'echo Quicksaving...; wait; save quick' }, { key: 'MOUSE1', action: '+attack' }, { key: 'e', action: '+use' }
	]);
	assert.deepEqual(parseBindLines(undefined), []);
	assert.deepEqual(parseBindLines('// nothing to bind here\r\nunbindall'), []);
});

test("an entry's defaults are its kb_def.lst, or the binds of its default.cfg when it has none (Day One), or nothing", () => {
	assert.deepEqual(entryDefaults(DEFAULTS, DEFAULT_CFG).map((d) => d.key), ["w", "UPARROW", "SPACE", ";", "\\", "MOUSE1", "F6"]);
	assert.deepEqual(entryDefaults("", DEFAULT_CFG).map((d) => d.key), ["w", "a", "s", "ENTER", "\\", "F6", "MOUSE1", "e"]);
	assert.deepEqual(entryDefaults(undefined, undefined), []);
});

test('every action has an icon for the game bar, by its command: a compound command has that of its part, one the page does not know a key', () => {
	const icons = (text) => Object.fromEntries(parseActions(text).map((a) => [a.id, a.icon]));
	assert.deepEqual(icons(RETAIL_ACTIONS), {
		'+forward': 'up', '+back': 'down', '+moveleft': 'left', '+jump': 'up', '+speed': 'gauge', '+attack': 'target',
		'impulse 100': 'sun', slot1: 'layers', invnext: 'right', 'save quick': 'save', quit: 'power'
	});
	assert.equal(icons('"echo Quickloading...; wait; load quick"	"Quick load"')['echo Quickloading...; wait; load quick'], 'folder');
	assert.equal(icons(DAYONE_ACTIONS).unknowncmd, 'keyboard');
	// the actions of the retail data and of Opposing Force
	const rest = ['+moveright', '+duck', '+moveup', '+movedown', '+strafe', '+left', '+right', '+lookup', '+lookdown', 'centerview', '+mlook', '+attack2', '+reload', '+use', 'impulse 201', 'invprev', 'lastinv', 'slot7', 'snapshot', 'load quick', 'pause', '+showscores', 'messagemode', 'messagemode2', '+voicerecord'];
	for (const id of rest) assert.notEqual(icons(`"${id}" "x"`)[id], 'keyboard', id);
	assert.equal(icons('"+klook" "x"')['+klook'], 'keyboard');
});
