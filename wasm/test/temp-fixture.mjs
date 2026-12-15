// Folders in the temp folder for a test file: every one is removed when the file's tests are done, so a run leaves nothing behind.
// (temp-leftovers.test.mjs runs the test files that use it and checks that their temp folder is empty afterwards)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after } from 'node:test';

const made = [];

/** A new empty folder in the temp folder, named with the prefix, which is removed when the tests of the file are done. */
export function tempFolder(prefix) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
	made.push(dir);
	return dir;
}

after(() => {
	for (const dir of made) fs.rmSync(dir, { recursive: true, force: true });
});
