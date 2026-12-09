// The title of the page while a game runs. The engine gives the window the title that the game's own files name (gameinfo.txt, "title"), and the browser shows it as the title of the page: for
// Hazard Course that is "Hazard Course", for a demo "Half-Life: Uplink". A mod that is part of Half-Life is to say so (Half-Life: Hazard Course), as the retail game and the demos do, while a mod
// that is not part of a series (Counter-Strike) keeps the title it gives. games.js says which entry is part of what (`series`).

/**
 * The title of the page for a title that the engine gave: with the name of the series in front of it, "Half-Life: Hazard Course", unless the title has it already (at the start, in any case, and ends
 * a word: "Half-Life", "Half-Life: Uplink", "Half-Life Deathmatch", but not "Half-Lifeline"), and unchanged for a game that is part of no series.
 */
export function pageTitle(engineTitle, series) {
	const title = String(engineTitle ?? '').trim();
	if (!title || !series) return title;
	const lower = title.toLowerCase(), name = String(series).toLowerCase();
	if (lower === name || (lower.startsWith(name) && /[\s:]/.test(lower[name.length]))) return title;
	return `${series}: ${title}`;
}

/**
 * Keeps the title of the page as pageTitle says, now and whenever the engine sets another one (it does it when its window is made). document: the page's; series: the name of the series that
 * the entry is part of, or nothing. Returns { apply(), stop() }.
 */
export function bindPageTitle(document, series, Observer = globalThis.MutationObserver) {
	const apply = () => {
		const next = pageTitle(document.title, series);
		if (next && document.title !== next) document.title = next;
	};
	apply();
	let observer = null;
	const target = document.querySelector?.('title');
	if (typeof Observer === 'function' && target) {
		observer = new Observer(apply);
		observer.observe(target, { childList: true, characterData: true, subtree: true });
	}
	return { apply, stop() { observer?.disconnect(); } };
}
