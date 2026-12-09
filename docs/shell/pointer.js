// Asking for the pointer lock (Capture mouse).  Chrome on Windows works out the movement of a locked pointer from the OS cursor, which it keeps putting back in the
// middle of the window: a fast move of a mouse that reports often (1000 Hz) can then give an event that is the way back to the middle, and the view turns suddenly
// by that much.  unadjustedMovement asks for the raw mouse instead: no cursor, no putting back, no acceleration of the OS (so the mouse may feel a little different
// from before).  A browser or a system that cannot give it answers with NotSupportedError, and then the ordinary request follows; browsers that do not know the
// option ignore it.

/**
 * Locks the pointer to `element`, with raw movement where that can be had.  Settles when the lock is made or refused (older browsers answer with nothing and
 * report through pointerlockerror).  A refusal other than NotSupportedError (no click or key press first, a lock that was just left) is passed on as it is.
 * `request` is what asks the browser, the element's own requestPointerLock unless it is given: a caller that has put a function of its own on the element (capture.js, to hold back
 * the game's requests while Capture mouse on click is off) asks through the browser's, so that the lock it lets through is raw as well.
 * raw false (Controls, Mouse Controls, Raw input is off): the ordinary lock is asked for, once, with unadjustedMovement said to be false (the SDL kit has made the browser's function add raw movement to a call that
 * does not say), and a refusal is passed on as it is.
 */
export async function requestRawPointerLock(element, request = (...args) => element.requestPointerLock(...args), raw = true) {
  if (!raw) return request({ unadjustedMovement: false });
  try {
    return await request({ unadjustedMovement: true });
  } catch (e) {
    if (e?.name !== 'NotSupportedError') throw e;
    return request();
  }
}
