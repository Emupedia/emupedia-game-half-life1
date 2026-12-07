// What an Emscripten and SDL2 game needs from the page to behave in a browser, for createCanvasShell (sdl: true): wide sound buffers with the shell's master volume on
// them (audio.js), raw mouse movement in the pointer lock the game asks for (pointer.js) and the game's fullscreen requests made for the shell's frame (fullscreen.js).
// It has to run before the game starts: the game makes its sound device and asks for the lock itself.

import { createSdlAudio } from './audio.js';
import { redirectFullscreen } from './fullscreen.js';
import { requestRawMouseMovement } from './pointer.js';

/** Installs the three.  Returns { audio }: what shell.sound.attach takes. */
export function installSdlKit({ frame, AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext, ElementClass = globalThis.Element } = {}) {
  const audio = createSdlAudio(AudioContextClass);
  audio.install();
  requestRawMouseMovement(ElementClass);
  redirectFullscreen(ElementClass, frame);
  return { audio: audio.out };
}
