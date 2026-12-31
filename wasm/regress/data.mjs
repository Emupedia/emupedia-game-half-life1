// The data as a build's page names it. A data file that has changed since a build was published is not the file that build takes (data.js checks its length and SHA-256), so the build gets the
// one that the data folder's history has, in a folder of its own.

import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');

// (links, not copies: the files are large, and nothing writes to them)
function link(from, to) {
	try {
		fs.linkSync(from, to);
	} catch {
		fs.copyFileSync(from, to);
	}
}

const linkTree = (from, to) => {
	fs.mkdirSync(to, { recursive: true });
	for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
		(entry.isDirectory() ? linkTree : link)(path.join(from, entry.name), path.join(to, entry.name));
	}
};

// the games of the site's games.js
async function gamesOf(site, scratch) {
	const copy = path.join(scratch, 'games.mjs'); // (as a module, wherever the site is: a folder of its own may say nothing of the kind of its .js files)
	fs.copyFileSync(path.join(site, 'games.js'), copy);
	const { GAMES } = await import(`${pathToFileURL(copy)}?${fs.statSync(copy).mtimeMs}`);
	fs.rmSync(copy);
	return GAMES;
}

// the files that the site's games.js names, by name, with the length and SHA-256 it expects
const named = async (site, scratch) => new Map((await gamesOf(site, scratch)).flatMap((game) => game.files.map((file) => [file.url, file])));

/** The entries that the site's page offers. */
export const entriesOffered = async (site, scratch) => new Set((await gamesOf(site, scratch)).filter((game) => !game.disabled).map((game) => game.id));

// the bytes of the version of a file of the data folder's history that is the one asked for
function fromHistory(data, name, { bytes, sha256: wanted }) {
	const git = (args, options) => execFileSync('git', ['-C', data, ...args], { maxBuffer: 1024 * 1024 * 1024, ...options });
	for (const commit of git(['log', '--all', '--format=%H', '--', name], { encoding: 'utf8' }).split('\n').filter(Boolean)) {
		try {
			if (Number(git(['cat-file', '-s', `${commit}:${name}`], { encoding: 'utf8' })) !== bytes) continue;
			const content = git(['cat-file', 'blob', `${commit}:${name}`]);
			if (sha256(content) === wanted) return content;
		} catch { /* a commit that removed it */ }
	}
	throw new Error(`${name}: no version of it in the data folder is the one this build names`);
}

/** The data folder that the site in `site` can be served with: `data` itself where every file the site names is there as it names it, and otherwise `own`, made with that folder's files (those the
 *  site names otherwise from the history of `data`, which is a git folder) and the intro films. */
export async function dataFor(site, data, own) {
	fs.rmSync(own, { recursive: true, force: true });
	fs.mkdirSync(own, { recursive: true });
	const files = await named(site, own);
	const old = [...files].filter(([name, file]) => {
		const at = path.join(data, name);
		return !fs.existsSync(at) || fs.statSync(at).size !== file.bytes || sha256(fs.readFileSync(at)) !== file.sha256;
	});
	if (!old.length) {
		fs.rmSync(own, { recursive: true, force: true });
		return data;
	}
	// every other file of the folder's own as it is (the page takes some that games.js does not name, such as the menu's sound), and never a link where an older version goes: writing it would
	// write into the data folder
	const changed = new Set(old.map(([name]) => name));
	for (const entry of fs.readdirSync(data, { withFileTypes: true })) {
		if (entry.isFile() && !changed.has(entry.name)) link(path.join(data, entry.name), path.join(own, entry.name));
	}
	for (const [name, file] of old) fs.writeFileSync(path.join(own, name), fromHistory(data, name, file));
	if (fs.existsSync(path.join(data, 'media'))) linkTree(path.join(data, 'media'), path.join(own, 'media'));
	return own;
}
