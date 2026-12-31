// Which renderer draws the game. The engine is started with the player's (-ref) and changes it in a running game when the page asks (page_renderer), without loading anything anew.

export const RENDERERS = {
	dflt: 'webgl2',
	choices: [
		{ value: 'webgl2', label: 'WebGL 2', help: 'The graphics card draws the picture. The default.' },
		{ value: 'soft', label: 'Software', help: 'The processor draws the picture, as the game did on a computer with no 3D card: blockier, and slower at large sizes.' }
	]
};

export const rendererOf = (value) => (RENDERERS.choices.some((c) => c.value === value) ? value : RENDERERS.dflt);

/** How the game's menu looks where the player has not said (Menu style and HD backgrounds, menu-look.js and menu-art.js): the software renderer starts with the bitmap buttons and the older
 *  background, the menu of the game as it was on the computers that drew it so. prefs: the shell's { get(name, fallback) }. index.html says the same of the background before any module runs. */
export const menuDefaults = (prefs) => (rendererOf(prefs.get('renderer', RENDERERS.dflt)) === 'soft' ? { menulook: 'pictures', hdbackground: 'off' } : { menulook: 'text', hdbackground: 'on' });

/** The saved game of a restart (after a publish): written for it, and removed as soon as it has been taken up. */
export const RESTART_SAVE = '_restart';
const KEY = 'half-life.restart'; // what a restart leaves for the page that comes up (sessionStorage: this tab, this visit)
const UPDATED = 'half-life.updated'; // the published version of the page that this tab has loaded itself anew for

/** Removes the saved game of a restart from the game folder's saves. */
export function removeRestartSave(FS, folder) {
	for (const kind of ['sav', 'bmp']) {
		try {
			FS.unlink(`/rodir/${folder}/save/${RESTART_SAVE}.${kind}`);
		} catch { /* it was not there */ }
	}
}

const toText = (bytes) => {
	let text = '';
	for (let at = 0; at < bytes.length; at += 32768) text += String.fromCharCode(...bytes.subarray(at, at + 32768));
	return btoa(text);
};
const toBytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
export const keepRestart = (store, entry, save) => store.setItem(KEY, JSON.stringify({ entry, save: save ? toText(save) : null }));

/**
 * What the engine says of a change of renderer that it made in a running game (the engine patch engine-window-kept.patch): where the renderer took over, it is what is kept, and the menus that
 * depend on it are told its defaults; where it did not, the one that runs is kept again and the player is told.
 * prefs: the shell's { set(name, value) }; running: the renderer the game had; menus: what reads the kept renderer, { refresh(), apply() } each; toast(text): tells the player.
 */
export function rendererDone(name, ok, { prefs, running, menus, toast }) {
	prefs.set('renderer', ok ? rendererOf(name) : running);
	if (!ok) {
		toast('The renderer could not be changed.');
		return;
	}
	for (const menu of menus) {
		menu.refresh();
		menu.apply();
	}
}

/** A publish since the page was loaded (engine-files.js): loads the page anew, which takes up the same entry. Once for each published version, so that a page that still comes up
 *  as the old one starts as it is instead of loading itself for ever. Answers false, doing nothing, where that was done already or the browser keeps nothing. */
export function restartForUpdate({ entry, save, version, store, reload }) {
	try {
		if (store.getItem(UPDATED) === version) return false;
		store.setItem(UPDATED, version);
		keepRestart(store, entry, save);
	} catch {
		return false;
	}
	reload();
	return true;
}

/** What a restart left to be taken up, once: { entry, save: the saved game's bytes, or null }; null where there is none. */
export function takeRestart(store) {
	try {
		const kept = store.getItem(KEY);
		store.removeItem(KEY);
		if (!kept) return null;
		const { entry, save } = JSON.parse(kept);
		return typeof entry === 'string' ? { entry, save: save ? toBytes(save) : null } : null;
	} catch {
		return null;
	}
}
