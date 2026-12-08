// The size a game that draws its own canvas is asked to draw at (canvas-video.js, the Scale setting).  The game draws a whole number of times fewer pixels than the
// window has, in each direction, and the page stretches the picture to the window: a cell of a screen effect is then exactly that many screen pixels at any window size.

/** What the Scale setting can be: 1x, 0.5x, 0.33x and 0.25x of the window, which are the divisors 1, 2, 3 and 4 (the number a pixel of the game's picture is across, in screen pixels). */
export const PICTURE_DIVISORS = [1, 2, 3, 4];

/** The divisor a saved or given value means: a number, or a string of one, that is one of PICTURE_DIVISORS; anything else is Full (1). */
export function divisorOf(value) {
  const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  return PICTURE_DIVISORS.includes(number) ? number : 1;
}

/** The size, in pixels, to ask the game to draw at: the frame's box in CSS pixels (width, height) times the device pixel ratio (dpr, 1 unless a caller wants device pixels:
 * canvas-video.js passes none, because a game that draws at device resolution multiplies by the ratio itself), divided by the divisor, rounded, at least
 * one pixel each way. */
export function pictureSize({ width, height, dpr = 1, divisor = 1 }) {
  const size = (cssPixels) => Math.max(1, Math.round((cssPixels * dpr) / divisor));
  return { width: size(width), height: size(height) };
}

/** Calls callback() whenever the device pixel ratio changes (the window moved to another screen, the page zoomed): the CSS size of the window may stay the same then, and a
 * ResizeObserver says nothing. Returns a function that stops watching. matchMedia says it for one ratio at a time, so it is asked again for the new one after each change. */
export function watchPixelRatio(callback, win = globalThis) {
  if (typeof win.matchMedia !== 'function') return () => {};
  let query = null, stopped = false;
  const onChange = () => {
    if (stopped) return;
    arm();
    callback();
  };
  function arm() {
    query?.removeEventListener('change', onChange);
    query = win.matchMedia(`(resolution: ${win.devicePixelRatio}dppx)`);
    query.addEventListener('change', onChange);
  }
  arm();
  return () => {
    stopped = true;
    query?.removeEventListener('change', onChange);
  };
}
