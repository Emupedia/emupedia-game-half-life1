import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

// the test files that make folders in the temp folder; each runs on its own with a temp folder of its own, which has to be empty when the run ends
// (a run of the suite used to leave hundreds of hl-pack-*, hl-shell-* and hl-data-* folders behind)
const MAKE_TEMP_FOLDERS = ['check-data', 'pack-shell', 'pack', 'auto-pause', 'video-options'];

// A Chrome that starts with a new profile begins to install the extensions that are registered for the user (Acrobat, Docs Offline ...) and, when the check ends it a few seconds later,
// leaves the downloads and their scoped_dir* folders in the temp folder: 20 to 50 MB for each start (864 folders and 22 GB were found there). A Chrome of ours loads no extensions.
// One that is closed a second after it starts also leaves an empty chrome_chrome_url_fetcher_* folder, from the update of its components, which it does not do either.
const CHROME_FLAGS = ['--disable-extensions', '--disable-component-update', '--disable-background-networking'];
test(`every script and test that starts a Chrome passes ${CHROME_FLAGS.join(', ')} to it`, () => {
	const wasm = path.resolve(here, '..');
	const files = [
		...fs.readdirSync(wasm).filter((f) => f.endsWith('.mjs')).map((f) => path.join(wasm, f)),
		...fs.readdirSync(here).filter((f) => f.endsWith('.mjs') && f !== 'temp-leftovers.test.mjs').map((f) => path.join(here, f))
	];
	const wrong = [];
	for (const file of files) {
		const text = fs.readFileSync(file, 'utf8');
		const starts = (text.match(/launchChrome\(/g) ?? []).length;
		for (const flag of CHROME_FLAGS) {
			if (starts && (text.match(new RegExp(flag, 'g')) ?? []).length < starts) wrong.push(`${path.relative(wasm, file).replace(/\\/g, '/')} lacks ${flag}`);
		}
	}
	assert.deepEqual(wrong, []);
});

for (const name of MAKE_TEMP_FOLDERS) {
	test(`${name}.test.mjs passes and leaves nothing in the temp folder`, () => {
		const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'hl-leftovers-'));
		try {
			// (NODE_TEST_CONTEXT marks a process that the test runner started; left in, the file would not run as a test of its own)
			const { NODE_TEST_CONTEXT, ...env } = process.env;
			const run = spawnSync(process.execPath, [path.join(here, `${name}.test.mjs`)], { env: { ...env, TEMP: temp, TMP: temp, TMPDIR: temp }, encoding: 'utf8' });
			assert.equal(run.status, 0, `the test file passes:\n${(run.stdout + run.stderr).slice(-1500)}`);
			assert.match(run.stdout, /(# |ℹ )pass [1-9]/, 'and it ran tests');
			assert.deepEqual(fs.readdirSync(temp), []);
		} finally {
			fs.rmSync(temp, { recursive: true, force: true });
		}
	});
}
