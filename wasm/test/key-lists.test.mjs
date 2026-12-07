import test from 'node:test';
import assert from 'node:assert/strict';
import { GROUPS, groupOf, parseActions, parseDefaults } from '../web/key-lists.js';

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
