// From emupedia-game-half-life1, wasm/web/audio.js at commit 61520765 (GPL-3.0-or-later with the Xash3D FWGS engine it was made for), with createSdlAudio added at the end.
// Sound without dropouts. The engine plays through Emscripten's SDL2, which hands the browser a ScriptProcessorNode and fills each buffer it
// asks for from the page's main thread. The engine asks for 1024 frames, 23 ms at 44.1 kHz, and the browser has just one more buffer in hand:
// when a frame of the game, a garbage collection or an upload to the graphics card keeps the page busy for longer than that, the buffer is
// late and the browser plays silence in its place, a click, and from then on plays everything that much later.
//
// widenOutputBuffers makes the node ask for longer buffers and cuts each one into the pieces the engine asked for, so the engine sees what
// it saw before. A piece is 1024 frames, the rest of the engine's sound is mixed 120 ms ahead, and two pieces make 46 ms: a page that
// stays busy for up to twice as long as before no longer breaks the sound, for a delay of one more piece.

const WIDENED = Symbol('widenOutputBuffers');

// the browser keeps the handler as a property of the node's prototype
function inheritedProperty(object, name) {
	for (let prototype = Object.getPrototypeOf(object); prototype; prototype = Object.getPrototypeOf(prototype)) {
		const property = Object.getOwnPropertyDescriptor(prototype, name);
		if (property) return property;
	}
	return undefined;
}

// the part of a buffer from..from+length, as the buffer the engine asked for
const piece = (buffer, from, length) => ({
	length,
	numberOfChannels: buffer.numberOfChannels,
	sampleRate: buffer.sampleRate,
	duration: length / buffer.sampleRate,
	getChannelData: (channel) => buffer.getChannelData(channel).subarray(from, from + length)
});

/** Makes the nodes that AudioContextClass makes for output, with a buffer shorter than size frames, run on buffers of size frames.
 * Only the handler set as onaudioprocess is served: a listener added with addEventListener sees the whole buffer. Nodes that take sound
 * in, as the microphone does, and sizes that do not divide size are left alone. It does nothing for a class that is not there. */
export function widenOutputBuffers(AudioContextClass, size = 2048) {
	const prototype = AudioContextClass?.prototype;
	if (!prototype?.createScriptProcessor || Object.hasOwn(prototype, WIDENED)) return;

	const create = prototype.createScriptProcessor;
	prototype[WIDENED] = true;
	prototype.createScriptProcessor = function createScriptProcessor(bufferSize, inputs, outputs, ...rest) {
		if (inputs !== 0 || !(bufferSize < size) || size % bufferSize !== 0) return create.call(this, bufferSize, inputs, outputs, ...rest);

		const node = create.call(this, size, inputs, outputs, ...rest);
		const native = inheritedProperty(node, 'onaudioprocess');
		const pieces = size / bufferSize;
		let handler = null;

		const split = (event) => {
			for (let i = 0; i < pieces && handler; i++) {
				const from = i * bufferSize;
				handler.call(node, {
					type: 'audioprocess',
					target: node,
					inputBuffer: event.inputBuffer,
					outputBuffer: piece(event.outputBuffer, from, bufferSize),
					playbackTime: event.playbackTime + from / event.outputBuffer.sampleRate
				});
			}
		};
		Object.defineProperty(node, 'onaudioprocess', {
			configurable: true,
			get: () => handler,
			set: (fn) => {
				handler = typeof fn === 'function' ? fn : null;
				native.set.call(node, handler && split);
			}
		});
		return node;
	};
}

const GAINED = Symbol('createSdlAudio');

/**
 * The game's sound with the master volume of the shell on it.  install() widens the buffers (above) and puts the processor node's connection to the speakers through a
 * GainNode, which the shell's volume and mute then set; out is what shell.sound.attach takes: { setVolume(0..1), setMuted(bool), unlock(), ctx }, where ctx is the
 * context that made the first processor (null before there is one).  A volume or mute set before the game has any sound is applied when it does.  A node that takes sound
 * in (the microphone) and a connection to anything but the destination are left alone.  Call install() before the game starts, once; it does nothing for a class that
 * is not there.
 */
export function createSdlAudio(AudioContextClass) {
  const state = { volume: 1, muted: false, gain: null, ctx: null };
  const apply = () => { if (state.gain) state.gain.gain.value = state.muted ? 0 : state.volume; };
  const out = {
    setVolume(volume) { state.volume = volume; apply(); },
    setMuted(muted) { state.muted = !!muted; apply(); },
    unlock() { if (state.ctx && state.ctx.state === 'suspended') state.ctx.resume?.(); },
    get ctx() { return state.ctx; },
  };

  function install() {
    widenOutputBuffers(AudioContextClass);
    const prototype = AudioContextClass?.prototype;
    if (!prototype?.createScriptProcessor || Object.hasOwn(prototype, GAINED)) return;
    const create = prototype.createScriptProcessor;
    prototype[GAINED] = true;
    prototype.createScriptProcessor = function createScriptProcessor(bufferSize, inputs, ...rest) {
      const node = create.call(this, bufferSize, inputs, ...rest);
      if (inputs !== 0) return node;                                   // (it takes sound in, as widenOutputBuffers reads it too: not the game's output)
      const context = this;
      if (!state.ctx) state.ctx = context;
      const connect = node.connect.bind(node);
      node.connect = (destination, ...more) => {
        if (destination !== context.destination) return connect(destination, ...more);
        if (!state.gain || state.ctx !== context) {                    // (a new context, if the game made one again: its own gain)
          state.ctx = context;
          state.gain = context.createGain();
          state.gain.connect(context.destination);
          apply();
        }
        connect(state.gain);
        return destination;
      };
      return node;
    };
  }
  return { out, install };
}
