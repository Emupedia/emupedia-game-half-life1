import test from 'node:test';
import assert from 'node:assert/strict';
import { createMenuSound } from '../web/menu-sound.js';

// a browser's audio, as much of it as the player uses, that says what it was asked
function fake({ ok = true, state = 'suspended' } = {}) {
	const log = [];
	const context = {
		state,
		destination: { node: 'destination' },
		resume() { log.push('resume'); context.state = 'running'; return Promise.resolve(); },
		decodeAudioData(bytes) { log.push(`decode ${bytes.byteLength}`); return Promise.resolve({ buffer: bytes.byteLength }); },
		createGain() { const node = { gain: { value: 1 }, connect(to) { log.push(`gain ${node.gain.value} to ${to.node ?? 'gain'}`); } }; return node; },
		createBufferSource() { const node = { buffer: null, connect() { log.push(`source ${node.buffer?.buffer} connected`); }, start() { log.push(`start ${node.buffer?.buffer}`); } }; return node; },
	};
	const requests = [];
	const fetchFn = (url) => { requests.push(url); return Promise.resolve({ ok, status: ok ? 200 : 404, arrayBuffer: () => Promise.resolve(new ArrayBuffer(18086)) }); };
	return { log, context, requests, AudioContext: function () { log.push('context'); return context; }, fetch: fetchFn };
}

test('priming fetches the sound once and decodes it once, however often it is asked', async () => {
	const f = fake();
	const sound = createMenuSound({ url: '/data/launch_select2.wav', AudioContext: f.AudioContext, fetch: f.fetch });
	await Promise.all([sound.prime(), sound.prime()]);
	await sound.prime();
	assert.deepEqual(f.requests, ['/data/launch_select2.wav']);
	assert.deepEqual(f.log.filter((l) => l.startsWith('decode')), ['decode 18086']);
});

test('playing wakes the audio up (a browser starts it asleep, until a click), and plays the sound at the volume it is asked for then', async () => {
	const f = fake();
	let volume = 0.56;
	const sound = createMenuSound({ url: 'x.wav', volume: () => volume, AudioContext: f.AudioContext, fetch: f.fetch });
	await sound.prime();
	f.log.length = 0;
	await sound.play();
	assert.deepEqual(f.log, ['resume', 'gain 0.56 to destination', 'source 18086 connected', 'start 18086']);
	volume = 0.2;
	f.log.length = 0;
	await sound.play();
	assert.deepEqual(f.log, ['gain 0.2 to destination', 'source 18086 connected', 'start 18086']);        // (it is awake now: no second resume)
});

test('a click that comes before the sound is ready waits for it, and then it is played', async () => {
	const f = fake();
	const sound = createMenuSound({ url: 'x.wav', AudioContext: f.AudioContext, fetch: f.fetch });
	await sound.play();
	assert.ok(f.log.includes('start 18086'));
	assert.equal(f.requests.length, 1);
});

test('a sound that cannot be had is no error: the click makes none, and the page says so once', async () => {
	const f = fake({ ok: false });
	const said = [];
	const sound = createMenuSound({ url: 'x.wav', AudioContext: f.AudioContext, fetch: f.fetch, warn: (m) => said.push(m) });
	await sound.prime();
	await sound.play();
	await sound.play();
	assert.ok(!f.log.some((l) => l.startsWith('start')));
	assert.equal(said.length, 1);
	assert.match(said[0], /404|menu sound/);
});

test('a browser with no audio, or one that refuses a context, plays nothing and fails nowhere', async () => {
	const none = createMenuSound({ url: 'x.wav', AudioContext: undefined, fetch: () => Promise.reject(new Error('never asked')), warn() {} });
	await none.prime();
	await none.play();
	const refuses = createMenuSound({ url: 'x.wav', AudioContext: function () { throw new Error('not allowed'); }, fetch: fake().fetch, warn() {} });
	await refuses.prime();
	await refuses.play();
});

test('the sounds of the menu overlap: each click is a source of its own', async () => {
	const f = fake();
	const sound = createMenuSound({ url: 'x.wav', AudioContext: f.AudioContext, fetch: f.fetch });
	await sound.prime();
	await Promise.all([sound.play(), sound.play()]);
	assert.equal(f.log.filter((l) => l.startsWith('start')).length, 2);
});
