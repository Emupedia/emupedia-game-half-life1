// The files of the site, in git and on disk.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// GitHub Pages tells names apart by their case and Windows does not: a file renamed in its case alone kept its old name in git, and the live page asked for one that was not there
test('the files of the site have in git the names, case and all, that they have on disk', () => {
	const tracked = execFileSync('git', ['-C', root, 'ls-files', '-z', 'docs'], { encoding: 'utf8' }).split('\0').filter(Boolean);
	const disk = fs.readdirSync(path.join(root, 'docs'), { recursive: true, withFileTypes: true }).filter((item) => item.isFile()).map((item) => path.relative(root, path.join(item.parentPath, item.name)).replace(/\\/g, '/'));
	const named = new Map(disk.map((file) => [file.toLowerCase(), file]));
	assert.ok(tracked.length > 100, `${tracked.length} files of the site are tracked`);
	assert.deepEqual(tracked.filter((file) => named.has(file.toLowerCase()) && named.get(file.toLowerCase()) !== file), []);
});
