#!/usr/bin/env node
// A one-time check, made whenever a data file changes (and not one of the tests that run with every change, because it needs the data repository): the sizes in
// web/games.js must equal the files in it, or the page rejects the download.
//
//   node wasm/check-data.mjs [--data=<the emupedia-data-halflife1 folder>]      (default: next to this repository)
//
// Exits 1 and lists what differs, or says that every file is as long as games.js says.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GAMES } from './web/games.js';

/** What is wrong between the data folder and the games (as in games.js): a line for each file that is missing or of another length. */
export function dataProblems(dir, games = GAMES) {
	if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return [`${dir} is not a folder`];
	const problems = [];
	for (const game of games) {
		for (const file of game.files) {
			const full = path.join(dir, file.url);
			if (!fs.existsSync(full)) problems.push(`${game.id}: ${file.url} is not in ${dir}`);
			else if (fs.statSync(full).size !== file.bytes) problems.push(`${game.id}: ${file.url} is ${fs.statSync(full).size} bytes, games.js says ${file.bytes}`);
		}
	}
	return problems;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const here = path.dirname(fileURLToPath(import.meta.url));
	const given = process.argv.slice(2).find((a) => a.startsWith('--data='));
	const dir = path.resolve(given ? given.slice('--data='.length) : process.env.HL_DATA || path.join(here, '..', '..', 'emupedia-data-halflife1.git'));
	const problems = dataProblems(dir);
	if (problems.length) {
		console.error(problems.join('\n'));
		process.exit(1);
	}
	console.log(`every file of games.js is in ${dir}, with the size it says`);
}
