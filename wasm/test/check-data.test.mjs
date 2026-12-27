import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { dataProblems } from '../check-data.mjs';
import { tempFolder } from './temp-fixture.mjs';

// a folder with files of the given sizes, to stand for the game data
function folder(sizes) {
	const dir = tempFolder('hl-data-');
	for (const [name, size] of Object.entries(sizes)) fs.writeFileSync(path.join(dir, name), Buffer.alloc(size));
	return dir;
}
// (the folders above are filled with zeros)
const file = (url, bytes) => ({ url, bytes, sha256: crypto.createHash('sha256').update(Buffer.alloc(bytes)).digest('hex') });
const games = [
	{ id: 'a', files: [file('a.zip', 10), file('a.wad', 3)] },
	{ id: 'b', files: [file('b.zip', 7)] }
];

test('files that are as long as games.js says are no problem', () => {
	assert.deepEqual(dataProblems(folder({ 'a.zip': 10, 'a.wad': 3, 'b.zip': 7 }), games), []);
});

test('a file of another length, and a file that is not there, are each a problem that names the game and the file', () => {
	const problems = dataProblems(folder({ 'a.zip': 11, 'b.zip': 7 }), games);
	assert.equal(problems.length, 2);
	assert.match(problems[0], /a: a\.zip is 11 bytes, games\.js says 10/);
	assert.match(problems[1], /a: a\.wad is not in/);
});

test('a file of the right length with other bytes is a problem', () => {
	const dir = folder({ 'a.zip': 10, 'a.wad': 3, 'b.zip': 7 });
	fs.writeFileSync(path.join(dir, 'b.zip'), Buffer.alloc(7, 1));
	const problems = dataProblems(dir, games);
	assert.equal(problems.length, 1);
	assert.match(problems[0], /b: b\.zip does not have the SHA-256 that games\.js says/);
});

test('a folder that is not there is one problem, not an error', () => {
	const problems = dataProblems(path.join(os.tmpdir(), 'hl-data-nowhere'), games);
	assert.equal(problems.length, 1);
	assert.match(problems[0], /is not a folder/);
});
