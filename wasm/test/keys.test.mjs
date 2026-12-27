import test from 'node:test';
import assert from 'node:assert/strict';
import { QUICK_KEYS, addDefaultKeys, addQuickSaveKeys, arrangeMovementKeys, arrangeStoredMovementKeys, fileOf } from '../web/keys.js';

const bytes = (text) => new TextEncoder().encode(text);
const text = (data) => new TextDecoder().decode(data);

// the in-game Save/load screen names a key only if its binding reads exactly like this
const F6 = 'bind "F6" "save quick"';
const F7 = 'bind "F7" "load quick"';

const game = (config) => new Map([['valve/config.cfg', bytes(config)]]);

test('a config that clears the quick save keys gets them back, after what was there', () => {
	const config = '// written by the game\r\nunbindall\r\nbind "F5" "snapshot"'; // no newline at the end
	const files = game(config);
	addQuickSaveKeys(files);
	assert.equal(text(files.get('valve/config.cfg')), `${config}\n${F6}\n${F7}\n`);
});

test('a key the config binds itself is left as it is', () => {
	const config = 'unbindall\r\nbind\tf6\t"screenshot"\r\n';
	const files = game(config);
	addQuickSaveKeys(files);
	assert.equal(text(files.get('valve/config.cfg')), `${config}\n${F7}\n`);
});

test('a binding in a comment does not count', () => {
	const files = game('unbindall\r\n// bind F6 "nothing"\r\n// bind F7 "nothing"\r\n');
	addQuickSaveKeys(files);
	assert.ok(text(files.get('valve/config.cfg')).endsWith(`${F6}\n${F7}\n`));
});

// Day One and Retail bring none, and bind the keys in words the menu does not recognise
test('data without a config.cfg gets one that holds just the two keys', () => {
	const files = new Map([['valve/default.cfg', bytes('unbindall\n')]]);
	addQuickSaveKeys(files);
	assert.equal(text(files.get('valve/config.cfg')), `\n${F6}\n${F7}\n`);
	assert.equal(text(files.get('valve/default.cfg')), 'unbindall\n');
});

test('the quick save keys are given to the game bar as F6 and F7, worded as the menu looks them up', () => {
	assert.deepEqual(QUICK_KEYS, { F6: 'save quick', F7: 'load quick' });
});

// What a new game of an entry has for keys. The engine starts with its own (a table of keys and what they do: the keypad's arrows, the gamepad's buttons) and the entries'
// startup files (valve.rc) of Retail, Hazard Course and Uplink never run their default.cfg: the game started without WASD, and its Use Defaults button, which unbinds every key and
// binds those of kb_def.lst, gave the keys that it should have started with. The page gives the first game those keys, as config.cfg, which the engine runs last.
const KB_DEF = [
	'"w"\t\t\t\t"+forward"', '"UPARROW"\t\t"+forward"', '"a"\t\t\t\t"+moveleft"', '"\\\\"\t\t\t"+attack2"', '"F6"\t\t\t"savequick"', '"~"\t\t\t\t"toggleconsole"', ''
].join('\r\n');
const PAD_LINES = ['A_BUTTON +jump', 'B_BUTTON +use', 'X_BUTTON +reload', 'Y_BUTTON impulse 100', 'BACK pause', 'START cancelselect', 'STICK1 +speed', 'STICK2 +duck', 'L1_BUTTON +duck',
	'R1_BUTTON +attack', 'DPAD_UP impulse 201', 'DPAD_DOWN lastinv', 'DPAD_LEFT invprev', 'DPAD_RIGHT invnext', 'L2_BUTTON +speed', 'R2_BUTTON +attack2', 'LTRIGGER +speed',
	'RTRIGGER +attack2'].map((line) => { const at = line.indexOf(' '); return `bind "${line.slice(0, at)}" "${line.slice(at + 1)}"`; });
const withDefaults = (config) => { const files = new Map([['valve/gfx/shell/kb_def.lst', bytes(KB_DEF)]]); if (config !== undefined) files.set('valve/config.cfg', bytes(config)); return files; };

test('a game that has a kb_def.lst starts with its keys: every key unbound, then those of the file bound, as the Use Defaults of the Controls screen does', () => {
	const files = withDefaults();
	addDefaultKeys(files);
	assert.equal(text(files.get('valve/config.cfg')), ['', 'unbindall', 'bind "w" "+forward"', 'bind "UPARROW" "+forward"', 'bind "a" "+moveleft"', 'bind "0x5c" "+attack2"', 'bind "~" "toggleconsole"', ...PAD_LINES, ''].join('\n'));
});

// unbindall would take the buttons of a gamepad, whose actions are the engine's own (nothing of kb_def.lst binds them): they are bound again, so that a gamepad can still be played with
test('the buttons of a gamepad keep what the engine gives them, unless the file binds the button itself', () => {
	const files = new Map([['valve/gfx/shell/kb_def.lst', bytes('"w"\t"+forward"\r\n"A_BUTTON"\t"+use"\r\n')]]);
	addDefaultKeys(files);
	const lines = text(files.get('valve/config.cfg')).split('\n');
	assert.deepEqual(lines.slice(2, 4), ['bind "w" "+forward"', 'bind "A_BUTTON" "+use"']);
	assert.deepEqual(lines.slice(4, -1), PAD_LINES.filter((line) => !line.startsWith('bind "A_BUTTON"')));
});

test('what the data\'s config.cfg has stays as it is, first (the engine runs the keys of the file after it)', () => {
	const config = '// written by the game\r\nsensitivity "3"\r\nbind "F5" "snapshot"\xe9';
	const files = withDefaults(config);
	addDefaultKeys(files);
	assert.ok(text(files.get('valve/config.cfg')).startsWith(config));
	assert.match(text(files.get('valve/config.cfg')), /\nunbindall\nbind "w" "\+forward"\n/);
});

// the page binds Quick save and Quick load itself, in the words the Save/load screen looks them up by (see QUICK_KEYS): the file's F6 is left to that, whatever it says
test('the quick save keys are left to the page, which words them as the menu does, and are bound once', () => {
	const files = withDefaults();
	addDefaultKeys(files);
	addQuickSaveKeys(files);
	const config = text(files.get('valve/config.cfg'));
	assert.equal(config.split('bind "F6"').length - 1, 1);
	assert.ok(config.endsWith(`${F6}\n${F7}\n`));
	assert.doesNotMatch(config, /savequick/);
});

test('the keys of the file are told apart from the quick save keys in any case', () => {
	const files = new Map([['valve/gfx/shell/kb_def.lst', bytes('"f7"\t"loadquick"\r\n"w"\t"+forward"\r\n')]]);
	addDefaultKeys(files);
	assert.ok(text(files.get('valve/config.cfg')).startsWith('\nunbindall\nbind "w" "+forward"\nbind "A_BUTTON" "+jump"\n'));
	assert.doesNotMatch(text(files.get('valve/config.cfg')), /loadquick/);
});

// Day One has no kb_def.lst: its valve.rc runs its default.cfg, which has the keys
test('a game without a kb_def.lst, or with one that has no keys in it, is left alone', () => {
	const none = new Map([['valve/config.cfg', bytes('unbindall\n')]]);
	addDefaultKeys(none);
	assert.equal(text(none.get('valve/config.cfg')), 'unbindall\n');
	const empty = new Map([['valve/gfx/shell/kb_def.lst', bytes('// no keys here\r\n')]]);
	addDefaultKeys(empty);
	assert.equal(empty.has('valve/config.cfg'), false);
});

// ---- a game that was played before the first game started with its own keys. The engine wrote its own table of keys into the stored config.cfg (nothing of the player's: a new game started
// with it), and the stored copy is put over the data's, so such a player kept the engine's keys, with no WASD, for ever; Use Defaults of the Controls screen gave the keys of the data. A
// stored config whose keys are those of the engine's table, and no others, is the engine's own and not the player's: the data's keys count again.
import { engineKeysOnly, keysFromData } from '../web/keys.js';

import { OLD_ENGINE_KEYS as OLD_KEYS } from './old-config-fixture.mjs';
// what the engine wrote from the old page: the keys and a few of the settings that follow them in the file
const stored = (...lines) => ['//=====', '//	Generated by Xash3D FWGS (-1, [], [], emscripten-wasm32)', '//=====', ...lines, 'MP3Volume "1.0"', 'gamma "2.5"', 'sensitivity "3"', ''].join('\n');
// what the data and the page gave the first game: the data's config, then the keys of its kb_def.lst (addDefaultKeys)
const DATA = '// the data\nsensitivity "2"\n\nunbindall\nbind "w" "+forward"\nbind "UPARROW" "+forward"\nbind "SPACE" "+jump"\nbind "F6" "save quick"\nbind "F7" "load quick"\n';

test('a stored config that has the engine\'s own keys and no others is the engine\'s, not the player\'s', () => {
	assert.equal(engineKeysOnly(stored(...OLD_KEYS)), true);
	assert.equal(engineKeysOnly(stored()), true);                                           // (no keys at all: nothing of the player's either)
	assert.equal(engineKeysOnly(stored(...OLD_KEYS).replace(/\n/g, '\r\n')), true);
});

test('a key the engine does not have, or has for another action, or a key that is unbound, is the player\'s', () => {
	assert.equal(engineKeysOnly(stored(...OLD_KEYS, 'bind w "+forward"')), false);          // (WASD)
	assert.equal(engineKeysOnly(stored(...OLD_KEYS, 'bind F9 "echo hi"')), false);
	assert.equal(engineKeysOnly(stored(...OLD_KEYS.map((l) => (l === 'bind SPACE "+jump"' ? 'bind SPACE "+use"' : l)))), false);
	assert.equal(engineKeysOnly(stored(...OLD_KEYS, 'unbind F8')), false);
});

test('the names of keys and the quotes round them are read as the engine writes them and as the page does, in any case', () => {
	assert.equal(engineKeysOnly(stored('unbindall', 'bind "space" "+JUMP"', 'bind  "F6"  "save quick"')), true);
	assert.equal(engineKeysOnly(stored('bind "w" "+forward"')), false);
	assert.equal(engineKeysOnly(stored('// bind w "+forward"', 'bind SPACE "+jump" // the jump')), true);
	assert.equal(engineKeysOnly(stored('bind w "+forward" // WASD')), false);                    // (and a key with a comment after it is still a key)        // (a comment is not a key)
});

test('the keys of a game that was played before come from the data, and what else the player set stays, after the data\'s own', () => {
	const merged = keysFromData(DATA, stored(...OLD_KEYS));
	assert.ok(merged.startsWith(DATA));
	assert.ok(merged.includes('\nsensitivity "3"'));                                         // (the player's settings come after the data's)
	assert.ok(merged.includes('\nMP3Volume "1.0"') && merged.includes('\ngamma "2.5"'));
	assert.equal((merged.match(/^\s*(bind|unbindall)\b/gm) ?? []).length, 6);                  // (the data's: unbindall and five binds; none of the stored ones)
	assert.ok(!/KP_UPARROW/.test(merged));
});

test('nothing is changed for a player who has keys of their own, or for a game that has no defaults of its own to bring', () => {
	assert.equal(keysFromData(DATA, stored(...OLD_KEYS, 'bind w "+forward"')), null);
	assert.equal(keysFromData(DATA, stored('unbindall', 'bind "g" "drop"')), null);
	assert.equal(keysFromData('// the data\nsensitivity "2"\n', stored(...OLD_KEYS)), null);   // (no unbindall: no kb_def.lst: Day One, whose keys come from its default.cfg)
	assert.equal(keysFromData(null, stored(...OLD_KEYS)), null);
});

// ---- the movement keys: WASD and the arrows walk and step to the sides, and the comma and the period turn
const MOVE_LIST = ['"w"\t\t\t"+forward"', '"UPARROW"\t\t"+forward"', '"s"\t\t\t"+back"', '"DOWNARROW"\t\t"+back"', '"LEFTARROW"\t\t"+left"', '"RIGHTARROW"\t\t"+right"',
	'"a"\t\t\t"+moveleft"', '","\t\t\t"+moveleft"', '"d"\t\t\t"+moveright"', '"."\t\t\t"+moveright"', '"SPACE"\t\t\t"+jump"'].join('\r\n') + '\r\n';
const MOVE_CFG = ['// the keys', 'bind\tw\t\t\t+forward', 'bind\tLEFTARROW\t\t+left', 'bind\tRIGHTARROW\t\t+right', 'bind\t,\t\t\t+moveleft', 'bind\t.\t\t\t+moveright', 'bind\ta\t\t\t+moveleft', 'bind\td\t\t\t+moveright', 'bind\tSPACE\t\t+jump'].join('\n') + '\n';

test('the arrows step to the sides and the comma and the period turn, in the list of keys that Use Defaults binds and a new game starts with', () => {
	const files = new Map([['valve/gfx/shell/kb_def.lst', bytes(MOVE_LIST)]]);
	arrangeMovementKeys(files);
	const list = text(files.get('valve/gfx/shell/kb_def.lst')).split('\r\n');
	assert.deepEqual(list.filter((line) => /LEFTARROW|RIGHTARROW|","|"\."/.test(line)), ['"LEFTARROW"\t\t"+moveleft"', '"RIGHTARROW"\t\t"+moveright"', '","\t\t\t"+left"', '"."\t\t\t"+right"']);
	// nothing else is touched: the same lines, in the same order, with the same spaces, and the line ends
	assert.equal(list.length, MOVE_LIST.split('\r\n').length);
	assert.deepEqual(list.filter((line) => !/LEFTARROW|RIGHTARROW|","|"\."/.test(line)), MOVE_LIST.split('\r\n').filter((line) => !/LEFTARROW|RIGHTARROW|","|"\."/.test(line)));
});

test('the same in the default.cfg of a game that has no list (Day One): the lines that bind with tabs and no quotes, and those with quotes', () => {
	const files = new Map([['valve/default.cfg', bytes(MOVE_CFG + 'bind "UPARROW" "+forward"\nbind "RIGHTARROW" "+right" // turn\n')]]);
	arrangeMovementKeys(files);
	const lines = text(files.get('valve/default.cfg')).split('\n');
	assert.deepEqual(lines.filter((line) => /ARROW|,|\.\t/.test(line)), ['bind\tLEFTARROW\t\t+moveleft', 'bind\tRIGHTARROW\t\t+moveright', 'bind\t,\t\t\t+left', 'bind\t.\t\t\t+right', 'bind "UPARROW" "+forward"', 'bind "RIGHTARROW" "+moveright" // turn']);
	assert.equal(lines.length, MOVE_CFG.split('\n').length + 2);
});

test('a key that the file binds to something else, or a file that is not there, is left alone', () => {
	const other = '"LEFTARROW"\t"invprev"\r\n","\t"+jump"\r\n"RIGHTARROW"\t"+right"\r\n';
	const files = new Map([['valve/gfx/shell/kb_def.lst', bytes(other)]]);
	arrangeMovementKeys(files);
	assert.equal(text(files.get('valve/gfx/shell/kb_def.lst')), '"LEFTARROW"\t"invprev"\r\n","\t"+jump"\r\n"RIGHTARROW"\t"+moveright"\r\n');
	const none = new Map();
	arrangeMovementKeys(none);
	assert.equal(none.size, 0);
	const quick = new Map([['valve/config.cfg', bytes('bind "LEFTARROW" "+left"\n')]]);
	arrangeMovementKeys(quick);
	assert.equal(text(quick.get('valve/config.cfg')), 'bind "LEFTARROW" "+left"\n');           // (the config of the player or of the data is theirs)
});

test('a new game starts with those keys: once arranged, the config of a new game binds the arrows to the steps and the comma and the period to the turns', () => {
	const files = new Map([['valve/gfx/shell/kb_def.lst', bytes(MOVE_LIST)]]);
	arrangeMovementKeys(files);
	addDefaultKeys(files);
	const config = text(files.get('valve/config.cfg'));
	for (const line of ['bind "LEFTARROW" "+moveleft"', 'bind "RIGHTARROW" "+moveright"', 'bind "," "+left"', 'bind "." "+right"', 'bind "a" "+moveleft"', 'bind "d" "+moveright"']) assert.ok(config.includes(line + '\n'), line);
	for (const line of ['bind "LEFTARROW" "+left"', 'bind "," "+moveleft"']) assert.ok(!config.includes(line), line);
});

// a config that the engine wrote, as a player who has not changed the movement keys has it: the arrows turn, and the comma and the period step to the sides (the data's own keys, from before the page arranged them)
const OLD_MOVEMENT_KEYS = ['bind "w" "+forward"', 'bind "UPARROW" "+forward"', 'bind "LEFTARROW" "+left"', 'bind "RIGHTARROW" "+right"', 'bind "," "+moveleft"', 'bind "." "+moveright"', 'bind "a" "+moveleft"', 'bind "d" "+moveright"'];
const configWith = (lines, eol = '\r\n') => `//===\r\n//\tGenerated by Xash3D FWGS\r\n//===\r\n${lines.join(eol)}${eol}sensitivity "3"${eol}`;

test('a stored config with the old movement keys (the arrows turn, the comma and the period step) gets the page\'s: the arrows step, the comma and the period turn, and nothing else changes', () => {
	const before = configWith(OLD_MOVEMENT_KEYS);
	const after = arrangeStoredMovementKeys(before);
	assert.equal(after, before.replace('"LEFTARROW" "+left"', '"LEFTARROW" "+moveleft"').replace('"RIGHTARROW" "+right"', '"RIGHTARROW" "+moveright"').replace('"," "+moveleft"', '"," "+left"').replace('"." "+moveright"', '"." "+right"'));
	// the line ends and the spaces stay as they were, and the key names may be written without quotes
	const plain = configWith(['bind LEFTARROW "+left"', 'bind RIGHTARROW "+right"', 'bind "," "+moveleft"', 'bind "." "+moveright"'], '\n');
	assert.equal(arrangeStoredMovementKeys(plain), plain.replace('LEFTARROW "+left"', 'LEFTARROW "+moveleft"').replace('RIGHTARROW "+right"', 'RIGHTARROW "+moveright"').replace('"," "+moveleft"', '"," "+left"').replace('"." "+moveright"', '"." "+right"'));
});

test('a config where a player set any of the four keys otherwise, or that already has the page\'s, or that has none of them, is left as it is', () => {
	const custom = configWith(OLD_MOVEMENT_KEYS.map((line) => (line.includes('","') ? 'bind "," "+use"' : line)));
	assert.equal(arrangeStoredMovementKeys(custom), custom);                                  // (the comma is the player\'s: the four are not the data\'s)
	const arranged = arrangeStoredMovementKeys(configWith(OLD_MOVEMENT_KEYS));
	assert.equal(arrangeStoredMovementKeys(arranged), arranged);                               // (done once: the page\'s keys are not changed again)
	const engineOwn = configWith(['bind "LEFTARROW" "+left"', 'bind "RIGHTARROW" "+right"', 'bind "w" "+forward"']);
	assert.equal(arrangeStoredMovementKeys(engineOwn), engineOwn);                             // (the engine\'s own keys have no comma or period of the data\'s: keysFromData\'s)
	assert.equal(arrangeStoredMovementKeys(''), '');
	assert.equal(arrangeStoredMovementKeys(undefined), undefined);
});

// a mod's data is in a folder of its own, over the base game's: the engine reads the mod's file where there is one, and writes its config there
test('a mod starts with the keys of its own list, arranged as the base game\'s are, in a config of its own folder', () => {
	const files = new Map([
		['valve/gfx/shell/kb_def.lst', bytes('"w"\t"+forward"\n"x"\t"+valveonly"\n')],
		['gearbox/gfx/shell/kb_def.lst', bytes('"w"\t"+forward"\n"LEFTARROW"\t"+left"\n')],
		['gearbox/default.cfg', bytes('bind "LEFTARROW" "+left"\n')]
	]);
	arrangeMovementKeys(files, 'gearbox');
	addDefaultKeys(files, 'gearbox');
	addQuickSaveKeys(files, 'gearbox');
	const config = text(files.get('gearbox/config.cfg'));
	assert.match(config, /^unbindall$/m);
	assert.match(config, /bind "w" "\+forward"/);
	assert.match(config, /bind "LEFTARROW" "\+moveleft"/);
	assert.match(config, /bind "F6" "save quick"/);
	assert.doesNotMatch(config, /valveonly/);
	assert.ok(!files.has('valve/config.cfg'));
	assert.match(text(files.get('gearbox/default.cfg')), /\+moveleft/);
});

test('a file that the mod has not is the base game\'s', () => {
	const files = new Map([['valve/gfx/shell/kb_act.lst', bytes('base')], ['valve/default.cfg', bytes('base')], ['gearbox/default.cfg', bytes('mod')]]);
	assert.equal(text(fileOf(files, 'gearbox', 'gfx/shell/kb_act.lst')), 'base');
	assert.equal(text(fileOf(files, 'gearbox', 'default.cfg')), 'mod');
	assert.equal(text(fileOf(files, 'valve', 'default.cfg')), 'base');
	assert.equal(fileOf(files, 'gearbox', 'nothing'), undefined);
});
