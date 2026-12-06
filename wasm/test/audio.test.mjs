import test from 'node:test';
import assert from 'node:assert/strict';
import { widenOutputBuffers } from '../web/audio.js';

// What the browser gives: the handler is a property the prototype owns, and the browser calls it with an event that holds the buffer to fill.
class FakeNode {
	constructor(size, inputs, outputs, sampleRate) {
		Object.assign(this, { size, inputs, sampleRate, handler: null, channels: Array.from({ length: outputs }, () => new Float32Array(size)) });
	}

	get onaudioprocess() { return this.handler; }

	set onaudioprocess(fn) { this.handler = fn; }

	// the browser asking for the next buffer
	fire(playbackTime = 10) {
		const outputBuffer = {
			length: this.size,
			numberOfChannels: this.channels.length,
			sampleRate: this.sampleRate,
			getChannelData: (channel) => this.channels[channel]
		};
		this.handler?.call(this, { outputBuffer, inputBuffer: null, playbackTime });
	}
}

class FakeContext {
	sampleRate = 48000;
	asked = [];
	nodes = [];

	createScriptProcessor(size, inputs, outputs) {
		this.asked.push([size, inputs, outputs]);
		const node = new FakeNode(size, inputs, outputs, this.sampleRate);
		this.nodes.push(node);
		return node;
	}
}

const widened = (size) => {
	const Context = class extends FakeContext {};
	widenOutputBuffers(Context, size);
	return new Context();
};

test('a game that asks for 1024 frames gets a node of 2048, and the node the browser made', () => {
	const context = widened(2048);
	const node = context.createScriptProcessor(1024, 0, 2);
	assert.deepEqual(context.asked, [[2048, 0, 2]]);
	assert.equal(node, context.nodes[0]);
});

test('the game\'s handler is called once for each 1024 frames, each time with its own half of the buffer', () => {
	const context = widened(2048);
	const node = context.createScriptProcessor(1024, 0, 2);
	const seen = [];
	node.onaudioprocess = function (event) {
		const left = event.outputBuffer.getChannelData(0), right = event.outputBuffer.getChannelData(1);
		seen.push({ self: this, length: event.outputBuffer.length, channels: event.outputBuffer.numberOfChannels, left: left.length, right: right.length });
		left.fill(seen.length); // 1 for the first piece, 2 for the second
		right.fill(-seen.length);
	};
	node.fire();

	assert.equal(seen.length, 2);
	assert.ok(seen.every((call) => call.self === node && call.length === 1024 && call.channels === 2 && call.left === 1024 && call.right === 1024));
	assert.deepEqual([node.channels[0][0], node.channels[0][1023], node.channels[0][1024], node.channels[0][2047]], [1, 1, 2, 2]);
	assert.deepEqual([node.channels[1][0], node.channels[1][1023], node.channels[1][1024], node.channels[1][2047]], [-1, -1, -2, -2]);
});

test('the second piece is played one piece later', () => {
	const context = widened(2048);
	const node = context.createScriptProcessor(1024, 0, 2);
	const times = [];
	node.onaudioprocess = (event) => times.push(event.playbackTime);
	node.fire(10);
	assert.deepEqual(times, [10, 10 + 1024 / 48000]);
});

test('a handler that is replaced or removed is no longer called', () => {
	const context = widened(2048);
	const node = context.createScriptProcessor(1024, 0, 2);
	let first = 0, second = 0;
	node.onaudioprocess = () => first++;
	node.onaudioprocess = () => second++;
	node.fire();
	assert.deepEqual([first, second], [0, 2]);

	node.onaudioprocess = null;
	node.fire();
	assert.deepEqual([first, second], [0, 2]);
	assert.equal(node.onaudioprocess, null);
});

test('a node that takes sound in, as the microphone does, is left alone', () => {
	const context = widened(2048);
	const node = context.createScriptProcessor(512, 1, 1);
	assert.deepEqual(context.asked, [[512, 1, 1]]);
	let calls = 0;
	node.onaudioprocess = () => calls++;
	node.fire();
	assert.equal(calls, 1);
});

test('a buffer that is already as long as the wide one is left alone', () => {
	const context = widened(2048);
	context.createScriptProcessor(2048, 0, 2);
	context.createScriptProcessor(4096, 0, 2);
	assert.deepEqual(context.asked, [[2048, 0, 2], [4096, 0, 2]]);
});

test('a size that does not divide the wide one is left alone', () => {
	const context = widened(2048);
	context.createScriptProcessor(768, 0, 2);
	assert.deepEqual(context.asked, [[768, 0, 2]]);
});

test('asking for the change twice does not widen it twice', () => {
	const Context = class extends FakeContext {};
	widenOutputBuffers(Context, 2048);
	widenOutputBuffers(Context, 2048);
	const context = new Context();
	context.createScriptProcessor(1024, 0, 2);
	assert.deepEqual(context.asked, [[2048, 0, 2]]);
});

test('a browser without Web Audio is no reason to fail', () => {
	assert.doesNotThrow(() => widenOutputBuffers(undefined));
});
