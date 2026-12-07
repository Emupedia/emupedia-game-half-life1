import test from 'node:test';
import assert from 'node:assert/strict';
import { quietResize } from '../web/resize-guard.js';

// a window with a clock the test turns by hand: events are dispatched on it, and the guard's timer runs when the test says
function make({ quiet = 300 } = {}) {
	const target = new EventTarget();
	const timers = [];
	let now = 0;
	const clock = {
		set: (task, ms) => { const timer = { task, at: now + ms }; timers.push(timer); return timer; },
		clear: (timer) => { const i = timers.indexOf(timer); if (i >= 0) timers.splice(i, 1); },
	};
	const advance = (ms) => {
		now += ms;
		for (const timer of timers.filter((t) => t.at <= now)) { timers.splice(timers.indexOf(timer), 1); timer.task(); }
	};
	const calls = { before: 0, after: 0 };
	target.addEventListener('resize', () => { calls.before++; });                       // (the shell's own: registered before the guard)
	const stop = quietResize({ target, quiet, timers: clock, makeEvent: () => new Event('resize') });
	target.addEventListener('resize', () => { calls.after++; });                        // (the engine's: registered after it)
	return { target, advance, calls, stop, pending: () => timers.length };
}
const resize = (target) => target.dispatchEvent(new Event('resize'));

test('a listener registered after the guard hears one resize, once the window has been quiet', () => {
	const { target, advance, calls } = make();
	resize(target);
	assert.equal(calls.after, 0);
	advance(299);
	assert.equal(calls.after, 0);
	advance(1);
	assert.equal(calls.after, 1);
});

test('a drag, which is a resize event every few milliseconds, is one delivery after it stops, each event starting the quiet again', () => {
	const { target, advance, calls } = make();
	for (let i = 0; i < 100; i++) { resize(target); advance(16); }                    // (1.6 s of dragging)
	assert.equal(calls.after, 0);
	advance(283);                                                                     // (16 ms have gone by since the last event: 299 in all)
	assert.equal(calls.after, 0);
	advance(1);
	assert.equal(calls.after, 1);
	advance(5000);
	assert.equal(calls.after, 1);
});

test('a listener registered before the guard (the shell\'s own) hears every event at once', () => {
	const { target, calls } = make();
	for (let i = 0; i < 5; i++) resize(target);
	assert.equal(calls.before, 5);
});

test('what the guard delivers is not held back again, and is the shell\'s to hear too', () => {
	const { target, advance, calls } = make();
	resize(target);
	advance(300);
	assert.deepEqual(calls, { before: 2, after: 1 });                                    // (the real event, and the one the guard let through)
	advance(1000);
	assert.deepEqual(calls, { before: 2, after: 1 });
});

test('two drags with a pause between are two deliveries', () => {
	const { target, advance, calls } = make();
	resize(target); advance(100); resize(target); advance(300);
	assert.equal(calls.after, 1);
	resize(target); advance(300);
	assert.equal(calls.after, 2);
});

test('stopping the guard lets events through again and cancels the one that was waiting', () => {
	const { target, advance, calls, stop, pending } = make();
	resize(target);
	assert.equal(pending(), 1);
	stop();
	assert.equal(pending(), 0);
	advance(1000);
	assert.equal(calls.after, 0);
	resize(target);
	assert.equal(calls.after, 1);
});

test('the quiet is a choice, and 300 ms by default', () => {
	const target = new EventTarget();
	const set = [];
	const timers = { set: (task, ms) => { set.push(ms); return 1; }, clear() {} };
	quietResize({ target, timers, makeEvent: () => new Event('resize') });
	target.dispatchEvent(new Event('resize'));
	const other = new EventTarget();
	quietResize({ target: other, quiet: 80, timers, makeEvent: () => new Event('resize') });
	other.dispatchEvent(new Event('resize'));
	assert.deepEqual(set, [300, 80]);
});
