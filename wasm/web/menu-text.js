// The in-game menu asks for much of its text by name (GameUI_...) and expects Half-Life's resource/gameui_english.txt to answer. That file
// is Valve's, and neither the game data nor the engine brings it, so the menu showed the names themselves. These words are this page's own.
// The names are those of the menu library, 3rdparty/mainui at 0659b939.

const PATH = 'valve/resource/gameui_english.txt';

const GAME_UI = {
	// main menu, new game, saved games
	GameMenu_ResumeGame: 'Resume game', GameMenu_Disconnect: 'Disconnect', GameMenu_Quit: 'Quit', QuitConfirmationText: 'Quit and return to the game list?',
	NewGame: 'New game', TrainingRoom: 'Hazard course', PlayGame_Alt: 'Demo chapter', Easy: 'Easy', Medium: 'Medium', Hard: 'Difficult',
	Options: 'Configuration', Multiplayer: 'Multiplayer', ChangeGame: 'Custom game', Console: 'Console',
	LoadGame: 'Load game', LoadGameHelp: 'Continue from a saved game', SaveGame: 'Save game', SaveGameHelp: 'Save the game you are playing',
	Load: 'Load', Save: 'Save', Time: 'Time', Game: 'Game', ElapsedTime: 'Elapsed',
	SaveGame_Current: 'Now', SaveGame_NewSavedGame: 'New saved game', SaveGame_New: 'New',
	// shared buttons
	OK: 'Ok', Cancel: 'Cancel', Apply: 'Apply', UseDefaults: 'Use Defaults',
	// keyboard and mouse
	Action: 'Action', KeyButton: 'Key or button', Alternate: 'Alternate', KeyboardSettingsText: 'Reset all keys to their defaults?',
	ReverseMouse: 'Reverse mouse', ReverseMouseLabel: 'Move the mouse back to look up', MouseLook: 'Mouse look', MouseLookLabel: 'Look around with the mouse',
	MouseFilter: 'Mouse filter', MouseFilterLabel: 'Smooth the mouse movement', AutoAim: 'Auto-aim', AutoaimLabel: 'Help aim at enemies',
	RawInput: 'Raw input', RawInputLabel: 'Read the mouse without acceleration', MouseSensitivity: 'Mouse sensitivity',
	Joystick: 'Gamepad', JoystickLabel: 'Joystick',
	// sound and picture
	Audio: 'Audio', SoundEffectVolume: 'Sound effects volume', MP3Volume: 'Music volume', HEVSuitVolume: 'Suit voice volume',
	Video: 'Video', Resolution: 'Resolution', VSync: 'Vertical sync', Renderer: 'Renderer', Gamma: 'Gamma', Brightness: 'Brightness',
	// multiplayer and custom games
	GameMenu_Customize: 'Customize', GameMenu_CreateServer: 'Create game', PlayerName: 'Player name', HighModels: 'High quality models',
	MultiplayerAdvanced: 'Advanced options',
	EnableVoice: 'Enable voice chat', VoiceTransmitVolume: 'Microphone volume', VoiceReceiveVolume: 'Voice chat volume',
	ServerName: 'Server name', MaxPlayers: 'Maximum players', Map: 'Map', RandomMap: 'Random map', Type: 'Type',
	Password: 'Password', PasswordPrompt: 'This server asks for a password.', ForceGameRestart: 'Changing the game restarts it. Continue?',
	// connecting
	PrecachingResources: 'Loading resources', StartingServer: 'Starting the server', EstablishingConnection: 'Connecting',
	ParseServerInfo: 'Reading server information', Disconnected: 'Disconnected'
};

// player colours
const COLOURS = { Blue: 'Blue', Brown: 'Brown', Dkgray: 'Dark grey', Green: 'Green', Ltblue: 'Light blue', Ltgray: 'Light grey', Orange: 'Orange', Red: 'Red', Yellow: 'Yellow' };

const lines = (prefix, words) => Object.entries(words).map(([name, value]) => `"${prefix}_${name}" "${value}"`);

// names the menu asks for by its own words and not by a GameUI_ name, which are short for what the pictures of the buttons say: the saved games button (Main.cpp, L("Save\\Load Game")),
// Advanced controls, Advanced options and Internet games
const BY_WORDS = ['"Save\\Load Game" "Save/load game"', '"Adv. Controls" "Advanced controls"', '"Adv. Options" "Advanced options"', '"Internet game" "Internet games"'];

// A saved game is named after its chapter, as "#C0A0TITLE", and the menu looks that up like any other name. The words are the game's own:
// titles.txt has each as the name on a line, then the text between braces.
function chapterNames(titles) {
	if (!titles) return [];
	const entries = new TextDecoder().decode(titles).matchAll(/^[ \t]*([A-Z0-9_]*TITLE[0-9]*)[ \t]*\r?\n[ \t]*\{[ \t]*\r?\n([^}]*)\}/gm);
	return [...entries]
		.map(([, name, body]) => [name, body.replace(/\s+/g, ' ').trim().replace(/"/g, '\'')])
		.filter(([, words]) => words)
		.map(([name, words]) => `"${name}" "${words}"`);
}

/** files maps path -> bytes and is changed in place. Game data that brings the file keeps its own. */
export function addMenuText(files, folder = 'valve') {
	if (files.has(PATH)) return;
	const tokens = [...lines('GameUI', GAME_UI), ...lines('Valve', COLOURS), ...BY_WORDS, ...chapterNames(files.get('valve/titles.txt')), ...(folder === 'valve' ? [] : chapterNames(files.get(`${folder}/titles.txt`)))];
	const text = ['"lang"', '{', '"Language" "english"', '"Tokens"', '{', ...tokens, '}', '}', ''].join('\n');
	files.set(PATH, new TextEncoder().encode(text));
}
