// What the page says under its bar while a game is fetched: how much of everything it needs is there, how fast it comes, and how long the rest takes.
//
//   node --test wasm/test/download-meter.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import { createMeter, describe } from '../web/download-meter.js';

// a meter whose clock the test moves
function meter(total) {
	const clock = { t: 0 };
	return { clock, m: createMeter(total, () => clock.t) };
}

test('it says how much of the whole is there, and once a second has passed how fast it comes and how long the rest takes', () => {
	const { clock, m } = meter(40e6);
	m.start();
	clock.t = 500;
	m.update(1e6);
	assert.deepEqual(m.read(), { done: 1e6, total: 40e6, speed: 0, left: null }); // too little time to say
	clock.t = 2000;
	m.update(8e6);
	assert.deepEqual(m.read(), { done: 8e6, total: 40e6, speed: 4e6, left: 8 });
});

test('what the browser already had is counted as there, and is not speed', () => {
	const { clock, m } = meter(40e6);
	m.start();
	m.update(20e6, { kept: true });
	m.start();
	clock.t = 2000;
	m.update(24e6);
	assert.deepEqual(m.read(), { done: 24e6, total: 40e6, speed: 2e6, left: 8 });
});

test('the time between two downloads, when the first is unpacked, is not part of the speed', () => {
	const { clock, m } = meter(40e6);
	m.start();
	clock.t = 2000;
	m.update(8e6);
	clock.t = 12000; // ten seconds of unpacking
	m.start();
	clock.t = 14000;
	m.update(16e6);
	assert.equal(m.read().speed, 4e6);
});

test('the speed is that of the last few seconds, not of the whole download', () => {
	const { clock, m } = meter(100e6);
	m.start();
	for (let i = 1; i <= 10; i++) { clock.t = i * 1000; m.update(i * 1e6); } // ten seconds at 1 MB/s
	for (let i = 1; i <= 8; i++) { clock.t = 10000 + i * 1000; m.update(10e6 + i * 5e6); } // then eight at 5 MB/s
	assert.equal(m.read().speed, 5e6);
});

test('in words', () => {
	const reading = { done: 12.34e6, total: 36.1e6, speed: 4.2e6, left: 5.66 };
	assert.equal(describe(reading), '12.3 of 36.1 MB · 4.2 MB/s · 6 s left');
	assert.equal(describe({ ...reading, speed: 0, left: null }), '12.3 of 36.1 MB');
	assert.equal(describe({ ...reading, speed: 85e3, left: 80 }), '12.3 of 36.1 MB · 85 KB/s · 1 min 20 s left');
	assert.equal(describe({ ...reading, left: 7500 }), '12.3 of 36.1 MB · 4.2 MB/s · 2 h 5 min left');
	assert.equal(describe({ ...reading, left: 0.2 }), '12.3 of 36.1 MB · 4.2 MB/s · 1 s left');
});
