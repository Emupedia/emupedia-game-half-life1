// Capturing the mouse for a game that has its own canvas and so locks the pointer itself (SDL, in an Emscripten game, asks for the lock on the canvas when the game wants the mouse
// for looking around, and the browser gives it at the next click).  It is what input.js does for the 320x200 picture, with the engine's lock in place of the shell's own:
//
//  - the Capture mouse button of the bar locks the pointer to the game (Esc, or the button again, lets go), and shows the lock however it was made;
//  - Controls, Capture mouse on click (<id>.autocapture, on unless it was turned off): on, the game's own requests for the lock go through, so a click on the game captures the mouse;
//    off, they are held back (answered as if they were made, and nothing is locked) and only the button captures it.
//
// Every lock that is made is raw (requestRawPointerLock, pointer.js) unless Controls, Mouse Controls, Raw input (<id>.rawinput, on unless it was turned off) is off: the movement of the
// mouse itself, without the cursor and the acceleration of the system, where the browser has it, and the ordinary lock where it has not.  Raw input off asks for the ordinary lock, with
// unadjustedMovement false said (the shell's SDL kit has made the browser's function ask for raw movement when it is not told).  The game's request goes through the browser's function,
// and so does the button's.  A game that keeps the setting itself (the engine's m_rawinput) says it with options.raw, { get(): boolean or null, set(on) }: its value is the one that counts.

import { requestRawPointerLock } from './pointer.js';

/**
 * Installs the capture of the game with core.el.canvas (the shell's core, core.js): the button core.el.capture (#b-capture), the setting core.el.autocapture (#b-autocapture, a
 * switch of the settings model) and the function on the canvas that the game asks for the lock through.  Call it before the game starts, so that its requests come through it.
 * It puts core.rawInput, { get(), set(on) }, on the core: the setting Raw input, which the bar lists in Mouse Controls.  raw: { get(), set(on) } of a game that keeps that setting itself.
 */
export function createNativeCapture(core, { raw } = {}) {
  const { el, prefs, log, toggle } = core;
  const { canvas } = el;
  const doc = canvas.ownerDocument;
  let autoCapture = prefs.get('autocapture', '1') === '1';
  let byButton = false;
  let rawInput = prefs.get('rawinput', '1') === '1';
  // what a lock asks for: the game's own setting where it has one and can say (null while its engine is not up), the page's otherwise
  const isRaw = () => {
    const value = raw?.get?.();
    if (typeof value !== 'boolean') return rawInput;
    if (value !== rawInput) {                      // (the game's own screen can change it: what the page keeps follows, so that the next start has what the game said last)
      rawInput = value;
      prefs.set('rawinput', value ? '1' : '0');
    }
    return value;
  };
  core.rawInput = {
    get: isRaw,
    set(on) {
      rawInput = !!on;
      prefs.set('rawinput', rawInput ? '1' : '0');
      raw?.set?.(rawInput);
    },
  };

  // what the game asks the lock through is the canvas's own function, which is the browser's, or the SDL kit's that adds raw movement to the browser's
  const browser = canvas.requestPointerLock;
  canvas.requestPointerLock = function requestPointerLock() {
    if (!autoCapture && !byButton) return Promise.resolve();                 // (the game is not refused: it asks, and nothing happens; an error would be the game's to handle)
    if (!isRaw()) return browser.call(this, { unadjustedMovement: false });  // (Raw input is off: the ordinary lock; the options say it, as the SDL kit's function would add raw movement to none)
    return requestRawPointerLock(this, (...args) => browser.apply(this, args));
  };

  function failed(why) {
    el.capture?.setAttribute('aria-pressed', 'false');
    log(`mouse capture unavailable: ${why}`, true);
  }

  el.autocapture.setAttribute('aria-pressed', String(autoCapture));
  el.autocapture.addEventListener('click', () => {
    autoCapture = toggle(el.autocapture, !autoCapture);
    prefs.set('autocapture', autoCapture ? '1' : '0');
    canvas.focus();
  });

  if (el.capture) {
    el.capture.addEventListener('click', () => {
      if (doc.pointerLockElement === canvas) doc.exitPointerLock();
      else {
        byButton = true;
        try {
          Promise.resolve(canvas.requestPointerLock()).catch((e) => failed(e?.message ?? String(e)));
        } catch (e) {
          failed(e?.message ?? String(e));
        } finally {
          byButton = false;
        }
      }
      canvas.focus();
    });
    // the button shows the lock, however it was made (the game's own request, the button, or Esc that lets go)
    doc.addEventListener('pointerlockchange', () => el.capture.setAttribute('aria-pressed', String(doc.pointerLockElement === canvas)));
  }
  return {};
}
