// The engine's files (the script raw.js, its .wasm, the libraries it loads) are asked for under the version of the build, so that they are all of one build. The site is behind a CDN that keeps a .js file
// for 10 minutes and a .wasm file not at all: asked for by their names, after a deploy the script of the build before could come with the engine of the new one, and that pair does not start. The version
// is read from version.json (written by pack-web.mjs), which the CDN does not keep, when a game starts and not when the page loads, so that a page left open across a deploy gets one build of the engine; it is
// told there too that its own scripts are of the build before (newer), and it is loaded anew before anything is downloaded (launcher.js). The page fetches the files itself, so that its bar can count them with the game's data, and
// gives the engine what it fetched.

import { receive, within } from './data.js';

const STALL_MS = 60000;
const MISSING = 'The game engine did not load. Reload the page to try again.';
// the version that this page's own scripts were loaded as: the published page's import map asks for each of them with ?v= (pack-web.mjs); none where the page is served as it is written
const OWN = new URL(import.meta.url).searchParams.get('v') ?? '';

const scriptTag = (src) => new Promise((resolve, reject) => {
	document.head.append(Object.assign(document.createElement('script'), { src, onload: () => resolve(), onerror: () => reject(new Error(`${src} did not load`)) }));
});

// what version.json says is published now: the version of the engine and the size of each of its files, and the version of the page; none of them where it cannot be read
async function published(fetchFile) {
	try {
		const answer = await fetchFile('./version.json', { cache: 'no-store' });
		if (answer.ok) {
			const { engine = '', page = '', files = {} } = await answer.json();
			return { version: engine, page, sizes: files };
		}
	} catch { /* no version to be had: the files are asked for by their names */ }
	return { version: '', page: '', sizes: {} };
}

const bytesOf = (files, sizes) => files.reduce((sum, url) => sum + (sizes[url.replace(/^\.\//, '')] ?? 0), 0);

/** How many bytes of the engine each of the lists of files is, for the menu to say: 0 where that is not known. */
export async function engineSizes(lists, { fetchFile = (...request) => fetch(...request) } = {}) {
	const { sizes } = await published(fetchFile);
	return lists.map((files) => bytesOf(files, sizes));
}

/** What a game needs of the engine, `files` being the addresses of its files, the script among them. Resolves to { bytes: how much there is to fetch (0 where that is not known), newer: the version of the page that is published now where this page
 *  was loaded as another one, else '', load(onProgress) };
 *  load fetches them, saying how many bytes it has, and resolves to { factory, address }: what the script defines to start the engine with, and the address under which the engine asks for one of its files. */
export async function planEngine(files, { fetchFile = (...request) => fetch(...request), addScript = scriptTag, scope = globalThis, objectURL = (blob) => URL.createObjectURL(blob), stallMs = STALL_MS, own = OWN } = {}) {
	const { version, page, sizes } = await published(fetchFile);
	const versioned = (url) => (version ? `${url}?v=${version}` : url);
	return {
		bytes: bytesOf(files, sizes),
		newer: own && page && page !== own ? page : '',
		async load(onProgress) {
			const fetched = new Map(); // the address of a file -> the address of what was fetched of it
			let script = '', done = 0;
			try {
				for (const url of files) {
					const response = await within(fetchFile(versioned(url)), stallMs);
					if (!response.ok) throw new Error(`${url} (HTTP ${response.status})`);
					const data = await receive(response, (loaded) => onProgress(done + loaded), stallMs);
					done += data.length;
					onProgress(done);
					const code = url.endsWith('.js');
					fetched.set(url, objectURL(new Blob([data], { type: code ? 'text/javascript' : 'application/wasm' })));
					if (code) script = fetched.get(url);
				}
				await addScript(script);
			} catch (error) {
				throw new Error(MISSING, { cause: error });
			}
			if (typeof scope.Xash3D !== 'function') throw new Error(MISSING);
			return { factory: scope.Xash3D, address: (url) => fetched.get(url) ?? versioned(url) };
		}
	};
}
