#!/usr/bin/env node
// A one-time check, made whenever a data file changes (and not one of the tests that run with every change, because it needs the game data): the sizes and the
// SHA-256 hashes in web/games.js must be those of the files in it, or the page rejects the download.
//
//   node wasm/check-data.mjs --data=<the game data folder>      (or set HL_DATA)
//
// Exits 1 and lists what differs, or says that every file is as games.js says.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GAMES } from './web/games.js';

/** What is wrong between the data folder and the games (as in games.js): a line for each file that is missing, of another length or with other bytes. */
export function dataProblems(dir, games = GAMES) {
	if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return [`${dir} is not a folder`];
	const problems = [];
	const hashes = new Map(); // (several entries share files)
	const hashOf = (full) => hashes.get(full) ?? hashes.set(full, crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex')).get(full);
	for (const game of games) {
		for (const file of game.files) {
			const full = path.join(dir, file.url);
			if (!fs.existsSync(full)) problems.push(`${game.id}: ${file.url} is not in ${dir}`);
			else if (fs.statSync(full).size !== file.bytes) problems.push(`${game.id}: ${file.url} is ${fs.statSync(full).size} bytes, games.js says ${file.bytes}`);
			else if (hashOf(full) !== file.sha256) problems.push(`${game.id}: ${file.url} does not have the SHA-256 that games.js says`);
		}
	}
	return problems;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const given = process.argv.slice(2).find((a) => a.startsWith('--data='));
	const folder = given ? given.slice('--data='.length) : process.env.HL_DATA;
	if (!folder) {
		console.error('usage: node wasm/check-data.mjs --data=<the game data folder>   (or set HL_DATA)');
		process.exit(2);
	}
	const dir = path.resolve(folder);
	const problems = dataProblems(dir);
	if (problems.length) {
		console.error(problems.join('\n'));
		process.exit(1);
	}
	console.log(`every file of games.js is in ${dir}, with the size and the SHA-256 it says`);
}
