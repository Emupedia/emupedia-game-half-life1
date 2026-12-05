// Day One's gameinfo.txt names a training map its data does not have. The in-game menu offers "Hazard course" whenever one is named, and
// choosing it there ends the current game and stays on the loading screen. The line is dropped, so the menu does not offer it.
// Maps are looked for as files of their own, which is how all these data sets carry them.

const PATH = 'valve/gameinfo.txt';
const LINE = /^[ \t]*trainmap[ \t]+"([^"]*)"[^\n]*(\n|$)/im;

/** files maps path -> bytes and is changed in place */
export function dropMissingTraining(files) {
	const bytes = files.get(PATH);
	if (!bytes) return;

	const info = new TextDecoder().decode(bytes);
	const line = info.match(LINE);
	if (!line) return;

	const map = `valve/maps/${line[1]}.bsp`.toLowerCase();
	if ([...files.keys()].some((path) => path.toLowerCase() === map)) return;

	files.set(PATH, new TextEncoder().encode(info.replace(line[0], '')));
}
