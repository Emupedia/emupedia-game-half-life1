import test from 'node:test';
import assert from 'node:assert/strict';
import { readZip } from '../web/zip.js';
import { buildZip } from './zip-fixture.mjs';

const text = (bytes) => Buffer.from(bytes).toString();

test('readZip keeps folder paths and skips folder entries', async () => {
	const files = await readZip(buildZip([{ name: 'valve/' }, { name: 'valve/models/v_9mm.mdl', text: 'a' }, { name: 'valve/sound/v_9mm.mdl', text: 'b' }]));
	assert.deepEqual(files.map((f) => [f.path, text(f.bytes)]), [['valve/models/v_9mm.mdl', 'a'], ['valve/sound/v_9mm.mdl', 'b']]);
});

test('readZip reads stored and deflated entries', async () => {
	const long = 'half-life '.repeat(500);
	const files = await readZip(buildZip([{ name: 'a.txt', text: long }, { name: 'b.txt', text: long, deflate: true }]));
	assert.deepEqual(files.map((f) => text(f.bytes)), [long, long]);
});

test('readZip rejects a truncated file', async () => {
	const zip = buildZip([{ name: 'a.txt', text: 'hello', deflate: true }]);
	await assert.rejects(readZip(zip.subarray(0, zip.length - 30)), /not a ZIP file|damaged/);
});

test('readZip rejects a file whose contents do not match its checksum', async () => {
	const zip = buildZip([{ name: 'a.txt', text: 'hello' }]);
	zip[30 + 'a.txt'.length] ^= 1;
	await assert.rejects(readZip(zip), /damaged/);
});
