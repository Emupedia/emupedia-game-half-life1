// The engine's files (the script raw.js, its .wasm, the libraries it loads) are asked for under the version of the build, so that they are all of one build. The site is behind a CDN that keeps a .js file
// for 10 minutes and a .wasm file not at all: asked for by their names, after a deploy the script of the build before could come with the engine of the new one, and that pair does not start. The version
// is read from version.json (written by pack-web.mjs), which the CDN does not keep, when a game starts and not when the page loads, so that a page left open across a deploy gets one build.

const scriptTag = (src) => new Promise((resolve, reject) => {
	document.head.append(Object.assign(document.createElement('script'), { src, onload: () => resolve(), onerror: () => reject(new Error(`${src} did not load`)) }));
});

/** Loads the engine's script. Resolves to { factory, address }: what the script defines to start the engine with, and the address under which to ask for one of the engine's files. */
export async function loadEngine({ fetchFile = (...request) => fetch(...request), addScript = scriptTag, scope = globalThis } = {}) {
	let version = '';
	try {
		const answer = await fetchFile('./version.json', { cache: 'no-store' });
		if (answer.ok) version = (await answer.json()).engine ?? '';
	} catch { /* no version to be had: the files are asked for by their names */ }
	const address = (url) => (version ? `${url}?v=${version}` : url);
	const missing = 'The game engine did not load. Reload the page to try again.';
	try {
		await addScript(address('./xash3d/raw.js'));
	} catch (error) {
		throw new Error(missing, { cause: error });
	}
	if (typeof scope.Xash3D !== 'function') throw new Error(missing);
	return { factory: scope.Xash3D, address };
}
