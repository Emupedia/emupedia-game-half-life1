// The progress of `node --test`: how many tests are done and how long is left, going by the run before (wasm/progress.mjs), and the slowest at the end. Beside the ordinary report:
//
//   node --test --test-reporter=spec --test-reporter-destination=stdout --test-reporter=./wasm/test/progress-reporter.mjs --test-reporter-destination=stderr "wasm/test/*.test.mjs"

import path from 'node:path';
import { track } from '../progress.mjs';

export default async function* report(source) {
	const said = [];
	const progress = track('unit tests', { ...(process.env.CHECK_TIMINGS ? { file: process.env.CHECK_TIMINGS } : {}), out: (line) => said.push(`${line}\n`) });
	for await (const { type, data } of source) {
		if ((type === 'test:pass' || type === 'test:fail') && data.details?.type !== 'suite') progress.step(`${path.basename(data.file ?? '')} ${data.name}`.slice(0, 90));
		yield* said.splice(0);
	}
	progress.end();
	yield* said.splice(0);
}
