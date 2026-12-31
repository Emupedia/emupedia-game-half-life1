// The parts of the shell that a game with its own canvas needs in place of video.js and input.js: the frame counter (the picture is the game's), and the care that the
// bar's own keys do not reach a game that reads the keyboard itself.  (The game's own picture, keyboard, mouse and pointer lock are the game's.)

const CORNERS = ['off', 'bar', 'tl', 'tr', 'bl', 'br'];

// The calls of a WebGL context that put something on the canvas: the ticks of the browser in which one was made are the pictures that the game drew.
const DRAWS = ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements'];

/** The FPS counter of the stage: its choice (the FPS counter setting, kept as video.js keeps it) and the number, which is the pictures that the game drew in the last second: the
 * ticks of the browser in which its WebGL context was drawn on (the context is watched from the moment it is made, which is after this: an engine makes it when it starts), and every
 * tick for a canvas that has no such context. A game limited to 60 pictures a second on a screen of 144 shows 60, not the 144 ticks that the page had.  attach(module) and relayout()
 * are there for what createShell asks of a video; they do nothing.
 * options.frames: () => number, for a game whose context this page cannot watch (it draws on a thread of its own, from a canvas whose control went there): the game's own running count of the
 * pictures it has drawn.  The number is then the frames counted between two readings a second apart, and the canvas's getContext is left alone. */
export function createNativeVideo(core, { frames: source = null } = {}) {
  const { el, prefs } = core;
  let corner = prefs.get('fpscorner', 'bar');
  if (!CORNERS.includes(corner)) corner = 'bar';
  const apply = () => { el.frame.dataset.fps = corner; el.fpsShow.value = corner; };
  apply();
  el.fpsShow.addEventListener('change', () => {
    corner = el.fpsShow.value;
    prefs.set('fpscorner', corner);
    apply();
    el.canvas.focus();
  });

  // the game's canvas is watched for its drawing: its getContext is wrapped, and the draw calls of a WebGL context it gives are marked
  let watching = false, drew = false;
  if (!source) {
    const getContext = el.canvas.getContext;
    el.canvas.getContext = function (type, ...rest) {
      const gl = getContext.call(this, type, ...rest);
      if (gl && /^webgl/.test(String(type)) && !gl.__drawWatched) {
        gl.__drawWatched = watching = true;
        for (const name of DRAWS) {
          const original = gl[name];
          if (typeof original === 'function') gl[name] = function (...args) { drew = true; return original.apply(this, args); };
        }
      }
      return gl;
    };
  }

  let running = false, handle = 0, frames = 0, since = null, before = 0;
  function frame(t) {
    if (!running) return;
    if (since === null) {
      since = t;
      if (source) before = Number(source()) || 0;
    } else {
      if (!source && (!watching || drew)) frames++;            // (the frame that ends a second belongs to it, the next second starts from it)
      if (t - since >= 1000) {
        const now = source ? Number(source()) || 0 : 0;
        const drawn = source ? Math.max(0, now - before) : frames;              // (a count that went back, the game started again, is no frames)
        el.stats.textContent = el.fps.textContent = `${Math.round(drawn / ((t - since) / 1000))} fps`;
        frames = 0;
        before = now;
        since = t;
      }
    }
    drew = false;
    handle = requestAnimationFrame(frame);
  }
  return {
    attach() {},
    relayout() {},
    start() {
      if (running) return;
      running = true;
      frames = 0;
      since = null;
      handle = requestAnimationFrame(frame);
    },
    stop() {
      running = false;
      if (handle) cancelAnimationFrame(handle);
      el.stats.textContent = el.fps.textContent = '';                  // (no rate is left standing over a game that has stopped)
    },
  };
}

/** True when the event is for the bar and not for the game: its target is in the bar, its panel or the minimal icon, or is a form field. */
export function inBar(event) {
  const target = event.target;
  if (!(target instanceof Element)) return false;
  return !!target.closest('#bar, #b-mini, #bar-panel') || target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement;
}

/** Stops an event of the bar from going further, up to the window, where the game listens.  It is called from the stage, so the bar's own handlers, which are on the bar
 * and on what is in it, have had the event already. */
export function keepBarEvents(event) {
  if (inBar(event)) event.stopPropagation();
}

/**
 * The game reads the keyboard and the mouse button itself (SDL, in the bubble phase, on window and document), so what the bar's keys and clicks would do to it is stopped
 * on the stage, in the bubble phase: after the handlers of the bar and its panel, before the game's.  A key typed in the settings panel (the arrows, Enter, Escape,
 * letters in a field) is then not the player's.  The shell's own key handlers listen in the capture phase and are not affected.  This is called when the shell is made, which
 * is before the game starts, so that the page's gesture listeners come first on window.
 *
 * onGesture() is called for every key press and pointer press, for the browser's rule that sound starts after one (the shell's sound.unlock).  start() and attach() are there
 * for what createShell asks of an input; they do nothing.
 */
export function createNativeInput(core, { onGesture = () => {}, target = globalThis } = {}) {
  target.addEventListener('keydown', onGesture, true);
  target.addEventListener('pointerdown', onGesture, true);
  for (const type of ['keydown', 'keyup', 'keypress', 'mouseup']) core.el.stage.addEventListener(type, keepBarEvents);
  // A press on the game is the game's keyboard, wherever the focus was (the bar's button, with the keys of the bar).  The browser moves it on the mouse down, which the game may
  // cancel (SDL can), so it is done here too; and when the game has locked the pointer.
  const { canvas } = core.el;
  canvas.addEventListener('pointerdown', () => canvas.focus());
  canvas.ownerDocument?.addEventListener('pointerlockchange', () => { if (canvas.ownerDocument.pointerLockElement === canvas) canvas.focus(); });
  return { attach() {}, start() {} };
}
