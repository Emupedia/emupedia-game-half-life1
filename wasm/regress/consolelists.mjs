// The engine's printed lists (cvarlist, cmdlist, modellist, texturelist, soundlist) read from its log. A list that did not come is an error: an empty list would match another empty one.

const untimed = (line) => line.replace(/^\s*\[[^\]]*\]/, '');

function listed(lines, pattern, pick) {
	const found = lines.map((line) => pattern.exec(untimed(line))).filter(Boolean).map(pick);
	if (!found.length) throw new Error('the list did not come');
	return found;
}

/** Console variables with their values, as a Map. */
export const cvarsIn = (lines) => new Map(listed(lines, /^\s*([A-Za-z_+\-][\w.+\-]*)\s+"(.*?)"(?:\s|$)/, ([, name, value]) => [name, value]));

/** Console commands, by name. */
export const commandsIn = (lines) => listed(lines, /^ ([A-Za-z_+\-][\w.+\-]*) +(?!")\S/, ([, name]) => name);

/** The model files loaded (a map's own brush models, *1 and on, are left out). An engine of before June 2026 lists the names alone, later ones number them. */
export const modelsIn = (lines) => listed(lines, /^\s*(?:\d+:\s+)?((?:\*\d+|\S+\.(?:bsp|mdl|spr)))\s*$/i, ([, name]) => name).filter((name) => !name.startsWith('*')).sort();

/** The textures loaded. */
export const texturesIn = (lines) => listed(lines, /^\s*\d+:\s+\d+\s+\d+\s.*\s(\S+)\s*$/, ([, name]) => name).sort();

/** The sounds loaded. */
export const soundsIn = (lines) => listed(lines, /^\s*L?\s*\(\s*\d+b\)\s.*\s:\s(\S+)\s*$/, ([, name]) => name).sort();
