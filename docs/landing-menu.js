// The entries of the page's menu, made as the game's own menu makes its buttons (style.css has the look): the name in the game menu's font and glow, the letter of the hotkey underlined, and a
// note beside it in grey, as the game menu says what each button does. A button is its name twice, the soft one that glows and the one that carries the underline of the hotkey.

/**
 * The hotkey of each name: the first letter of the name that no name before it has (a to z, in any case), as { key (lower case), at (where that letter first is in the name) }, or null for a
 * name whose letters are all taken, or that has none. The game's own menu underlines "the first letter of the name that is the hotkey" the same way.
 */
export function hotkeysOf(names) {
	const taken = new Set();
	return names.map((name) => {
		for (let at = 0; at < name.length; at++) {
			const letter = name[at].toLowerCase();
			if (!/^[a-z]$/.test(letter) || taken.has(letter)) continue;
			taken.add(letter);
			return { key: letter, at };
		}
		return null;
	});
}

/** The words over the first entry of each kind: the full games are listed first and then the demos (games.js). null for an entry that goes on under the words of one before it. */
export const groupsOf = (games) => games.map((game, index) => (index && Boolean(game.demo) === Boolean(games[index - 1].demo) ? null : game.demo ? 'Demos' : 'Full games'));

/**
 * The list item of an entry: { id, name, note?, disabled?, group? } (disabled: the reason, an entry that cannot be started; group: the words over it, groupsOf), hotkey as hotkeysOf makes it (or null). document: the page's.
 * <li><button data-id data-text aria-keyshortcuts><span class="soft" aria-hidden>Name</span><span class="name">N<span class="hot">a</span>me</span></button><span class="note">…</span></li>
 */
export function menuItem(document, { id, name, note = null, disabled = '', group = null }, hotkey) {
	const span = (className, text) => {
		const element = document.createElement('span');
		element.className = className;
		element.textContent = text;
		return element;
	};
	const button = document.createElement('button');
	button.type = 'button';
	button.dataset.id = id;
	button.dataset.text = name;
	if (hotkey) button.setAttribute('aria-keyshortcuts', hotkey.key);
	if (disabled) button.disabled = true;

	const soft = span('soft', name);
	soft.setAttribute('aria-hidden', 'true');
	const label = span('name', hotkey ? '' : name);
	if (hotkey) {
		if (hotkey.at > 0) label.append(span('', name.slice(0, hotkey.at)));
		label.append(span('hot', name[hotkey.at]));
		if (hotkey.at + 1 < name.length) label.append(span('', name.slice(hotkey.at + 1)));
	}
	button.append(soft, label);

	const item = document.createElement('li');
	if (group) item.dataset.group = group; // (the words are drawn by the style sheet: the list stays one item an entry)
	item.append(button);
	if (note !== null) item.append(span('note', note)); // (an empty one keeps the place for words that come later: writeNotes)
	return item;
}

/** Writes what is said beside each entry once, when the sizes named in it are known, so that no size is said and then another: sizes is a promise of one number an entry, say(index, size) the
 *  words; where the sizes cannot be had each is said with 0. */
export function writeNotes(notes, sizes, say) {
	const write = (known) => notes.forEach((note, index) => { note.textContent = say(index, known[index] ?? 0); });
	return sizes.then(write, () => write([]));
}

/** Shows beside the menu the picture of the entry that the cursor is on or that has the keyboard's focus, the last of the two that came: items are the menu's list items, picture an img,
 *  urlOf(index) the address of an entry's picture. */
export function bindPictures(items, picture, urlOf) {
	let shown = -1;
	const show = (index) => {
		shown = index;
		if (picture.getAttribute('src') !== urlOf(index)) picture.setAttribute('src', urlOf(index));
		picture.classList.add('shown');
	};
	const hide = (index) => {
		if (shown !== index) return;
		shown = -1;
		picture.classList.remove('shown');
	};
	items.forEach((item, index) => {
		for (const [come, go] of [['pointerenter', 'pointerleave'], ['focusin', 'focusout']]) {
			item.addEventListener(come, () => show(index));
			item.addEventListener(go, () => hide(index));
		}
	});
}

/** The id of the entry that a key press chooses: a hotkey with nothing held down (and not a repeat, and not while a field is being typed in), or null. entries: [{ id, key }]. */
export function pressedEntry(entries, event) {
	if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) return null;
	const target = event.target ?? {};
	if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable) return null;
	if (typeof event.key !== 'string' || event.key.length !== 1) return null;
	const key = event.key.toLowerCase();
	return entries.find((entry) => entry.key === key)?.id ?? null;
}
