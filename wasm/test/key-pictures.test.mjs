import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// The key pictures of How to play are asked for by name (keys/ctrl.svg), and GitHub Pages tells a name from the same name in another case, which Windows does not: on Windows git keeps the
// case that a file first had in the index (core.ignorecase), so a picture renamed in its case only (CTRL.svg to ctrl.svg, when the set of the shell changed its names) is committed under
// the old name and is a 404 on the site. What the index holds is compared with what the shell's set holds.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const shellKeys = path.join(root, 'wasm', 'shell', 'web', 'keys');

const inIndex = () => {
	try {
		return execFileSync('git', ['ls-files', 'docs/shell/keys'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').filter(Boolean).map((p) => path.posix.basename(p));
	} catch { return []; }
};

test('every key picture of the shell is in the site under the exact name the shell asks for, and there is no other', (t) => {
	if (!fs.existsSync(shellKeys)) return t.skip('the shell (wasm/shell) is not checked out');
	const tracked = inIndex();
	if (!tracked.length) return t.skip('docs/shell/keys is not tracked by a git checkout here');
	const wanted = fs.readdirSync(shellKeys).filter((f) => f.endsWith('.svg')).sort();
	const missing = wanted.filter((name) => !tracked.includes(name));
	const extra = tracked.filter((name) => !wanted.includes(name));
	assert.deepEqual(missing, [], `committed under another case, or not at all: ${missing.join(', ')} (git rm -r --cached docs/shell/keys, then git add docs/shell/keys)`);
	assert.deepEqual(extra, []);
});
