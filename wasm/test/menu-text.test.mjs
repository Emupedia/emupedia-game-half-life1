import test from 'node:test';
import assert from 'node:assert/strict';
import { addMenuText } from '../web/menu-text.js';

const PATH = 'valve/resource/gameui_english.txt';

// every name the menu library asks for by L("...") and has no English of its own for: 3rdparty/mainui at 0659b939
const ASKED = `Action Alternate Apply Audio AutoAim AutoaimLabel Brightness Cancel ChangeGame Console Disconnected Easy ElapsedTime EnableVoice
EstablishingConnection ForceGameRestart Game GameMenu_CreateServer GameMenu_Customize GameMenu_Disconnect GameMenu_Quit GameMenu_ResumeGame
Gamma HEVSuitVolume Hard HighModels Joystick JoystickLabel KeyButton KeyboardSettingsText Load LoadGame LoadGameHelp MP3Volume Map MaxPlayers
Medium MouseFilter MouseFilterLabel MouseLook MouseLookLabel MouseSensitivity Multiplayer MultiplayerAdvanced NewGame OK Options
ParseServerInfo Password PasswordPrompt PlayGame_Alt PlayerName PrecachingResources QuitConfirmationText RandomMap RawInput RawInputLabel
Renderer Resolution ReverseMouse ReverseMouseLabel Save SaveGame SaveGameHelp SaveGame_Current SaveGame_New SaveGame_NewSavedGame ServerName
SoundEffectVolume StartingServer Time TrainingRoom Type UseDefaults VSync Video VoiceReceiveVolume VoiceTransmitVolume`.split(/\s+/).map((name) => `GameUI_${name}`)
	.concat('Blue Brown Dkgray Green Ltblue Ltgray Orange Red Yellow'.split(' ').map((name) => `Valve_${name}`));

// reads the file the way the menu does: quoted words and braces, "lang" { "Language" <name> "Tokens" { <key> <value> ... } }
function parse(bytes) {
	const words = [...new TextDecoder().decode(bytes).matchAll(/"([^"]*)"|([{}])/g)].map((match) => match[1] ?? match[2]);
	assert.deepEqual([words[0], words[1], words[2], words[4], words[5]], ['lang', '{', 'Language', 'Tokens', '{']);
	assert.deepEqual(words.slice(-2), ['}', '}']);
	const pairs = words.slice(6, -2);
	assert.equal(pairs.length % 2, 0);
	return new Map(Array.from({ length: pairs.length / 2 }, (_, i) => [pairs[2 * i], pairs[2 * i + 1]]));
}

test('every name the menu asks for has words', () => {
	const files = new Map();
	addMenuText(files);
	const text = parse(files.get(PATH));
	assert.deepEqual(ASKED.filter((name) => !text.get(name)), []);
	assert.equal(text.get('GameUI_Time'), 'Time');
	assert.equal(text.get('GameUI_QuitConfirmationText'), 'Quit and return to the game list?');
});

// a saved game is named by a chapter name such as #C0A0TITLE, which the menu looks up like any other text
test('chapter names for saved games come from the game\'s own titles.txt', () => {
	const titles = ['$position -1 0.7', '// a comment', 'C0A0TITLE', '{', 'BLACK MESA INBOUND', '}', '', 'T0A0TITLE', '{', '}', '',
		'C2A4TITLE1', '{', 'QUESTIONABLE "ETHICS"', '}', 'HINTNAME', '{', 'not a chapter', '}', ''].join('\r\n');
	const files = new Map([['valve/titles.txt', new TextEncoder().encode(titles)]]);
	addMenuText(files);
	const text = parse(files.get(PATH));
	assert.equal(text.get('C0A0TITLE'), 'BLACK MESA INBOUND');
	assert.equal(text.get('C2A4TITLE1'), 'QUESTIONABLE \'ETHICS\'');
	assert.equal(text.has('T0A0TITLE'), false);
	assert.equal(text.has('HINTNAME'), false);
	assert.equal(text.get('GameUI_Time'), 'Time');
});

// the menu asks for this one by the words themselves (L("Save\\Load Game") in Main.cpp), and without an answer it shows them, with the backslash
test('the label of the saved games button is not shown with a backslash', () => {
	const files = new Map();
	addMenuText(files);
	const text = parse(files.get(PATH));
	assert.equal(text.get('Save\\Load Game'), 'Save/load game');
});

test('game data that brings its own menu text keeps it', () => {
	const own = new Uint8Array([1, 2, 3]), files = new Map([[PATH, own]]);
	addMenuText(files);
	assert.equal(files.get(PATH), own);
});

// Retail's data has the old pictures of the buttons (gfx/shell/btns_main.bmp, 62 of them, read off the strip), and the page's words for the same buttons are theirs: the menu in text
// mode says what it says with the pictures. [the name the menu asks for, the words of the picture of the button that has it]
const PICTURE_WORDS = [
	['GameUI_GameMenu_ResumeGame', 'Resume game'], ['GameUI_NewGame', 'New game'], ['GameUI_TrainingRoom', 'Hazard course'], ['GameUI_Options', 'Configuration'],
	['GameUI_LoadGame', 'Load game'], ['GameUI_SaveGame', 'Save game'], ['GameUI_Multiplayer', 'Multiplayer'], ['GameUI_GameMenu_Quit', 'Quit'],
	['GameUI_Easy', 'Easy'], ['GameUI_Medium', 'Medium'], ['GameUI_Hard', 'Difficult'], ['GameUI_Cancel', 'Cancel'], ['GameUI_Video', 'Video'], ['GameUI_Audio', 'Audio'],
	['GameUI_UseDefaults', 'Use Defaults'], ['GameUI_OK', 'Ok'], ['GameUI_GameMenu_Customize', 'Customize'], ['GameUI_GameMenu_CreateServer', 'Create game'],
	['GameUI_GameMenu_Disconnect', 'Disconnect'], ['GameUI_Console', 'Console'], ['GameUI_ChangeGame', 'Custom game'],
	// the Gamepad button of Configuration has a picture of its own (btn_gamepad.tga of the engine's extras.pk3)
	['GameUI_Joystick', 'Gamepad'],
	// the menu asks for these by their own words, which are short for what the pictures say
	['Save\\Load Game', 'Save/load game'], ['Adv. Controls', 'Advanced controls'], ['Adv. Options', 'Advanced options'], ['Internet game', 'Internet games']
];

test('the words of the buttons are the words of their pictures', () => {
	const files = new Map();
	addMenuText(files);
	const text = parse(files.get(PATH));
	assert.deepEqual(PICTURE_WORDS.filter(([name, words]) => text.get(name) !== words).map(([name]) => `${name}: ${text.get(name)}`), []);
});

test('a mod\'s chapters are named too: the saved games of its levels are listed by name', () => {
	const chapter = (name, words) => `${name}\n{\n${words}\n}\n`;
	const files = new Map([['valve/titles.txt', new TextEncoder().encode(chapter('C0A0TITLE', 'ANOMALOUS MATERIALS'))], ['gearbox/titles.txt', new TextEncoder().encode(chapter('OF1A1TITLE', 'WELCOME TO BLACK MESA'))]]);
	addMenuText(files, 'gearbox');
	const words = parse(files.get(PATH));
	assert.equal(words.get('C0A0TITLE'), 'ANOMALOUS MATERIALS');
	assert.equal(words.get('OF1A1TITLE'), 'WELCOME TO BLACK MESA');
});
