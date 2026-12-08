// Retail's data carries the menu art of the first Xash3D: a strip of buttons with their words in it (gfx/shell/btns_main.bmp) and a picture for the heading of each screen
// (gfx/shell/head_*.bmp). The menu draws a button or a heading from them whenever the file is there, and does not write it. Stretched to the size of this window they are soft and the
// letters of the buttons are unevenly spaced ("Resum e"), the headings are smeared glows that can hardly be read, and the buttons and headings that the old art does not have (Touch,
// Gamepad, Update, Custom game ...) are written as text next to them, without the rule under them the pictures have. The other entries have no such art, and the menu writes its buttons and
// headings itself, in the same font for all of them. So the pictures are left out, and Retail's menu is the other entries' menu.

const ART = /^valve\/gfx\/shell\/(btns_main|head_[^/]+)\.bmp$/i;

/** files maps path -> bytes and is changed in place */
export function dropOldMenuArt(files) {
	for (const path of [...files.keys()]) {
		if (ART.test(path)) files.delete(path);
	}
}
