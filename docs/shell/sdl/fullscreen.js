// A game that asks for fullscreen for its canvas alone (the Video menu of an Xash3D engine, SDL's own call) would take the shell's bar away: the bar is in the frame, not in
// the canvas, and the keys that the shell asks the browser for (Keyboard Lock) are asked for once its own fullscreen button has made the frame fullscreen.  So the request is
// made for the frame instead.

const REDIRECTED = Symbol('redirectFullscreen');

/** Makes ElementClass.prototype.requestFullscreen act on `frame` when it is called on an element inside it.  A call on the frame itself or on an element outside it, and
 * the options and the answer of the call, are as they were.  It does nothing twice, and nothing for a class that cannot do fullscreen. */
export function redirectFullscreen(ElementClass, frame) {
  const prototype = ElementClass?.prototype;
  if (typeof prototype?.requestFullscreen !== 'function' || Object.hasOwn(prototype, REDIRECTED)) return;
  const request = prototype.requestFullscreen;
  prototype[REDIRECTED] = true;
  prototype.requestFullscreen = function requestFullscreen(...args) {
    return request.apply(this !== frame && frame.contains(this) ? frame : this, args);
  };
}
