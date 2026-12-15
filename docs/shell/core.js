// What the parts of the shell share: the elements of the stage, the choices kept in the browser, the console log, the toast and the state of the game
// (its module, and whether it is running).

import { createPrefs } from './prefs.js';

// canvas: the game's own canvas, when the stage was built for one (dom.js, buildStage's canvas option); else the 320x200 picture's.  An element the stage does not have
// is null in el.
export function createCore({ id, canvas }) {
  const $ = (sel) => document.querySelector(sel);
  const el = {
    stage: $('#stage'), frame: $('#frame'), canvas: canvas || $('#screen'), backdrop: $('#backdrop'), scanmask: $('#scanmask'),
    toast: $('#toast'), stats: $('#stats'), fps: $('#fps'),
    overlay: $('#overlay'), overlayTitle: $('#overlay-title'), overlayText: $('#overlay-text'), restart: $('#restart'),
    barPanel: $('#bar-panel'), full: $('#b-full'), capture: $('#b-capture'), aspect: $('#b-aspect'), wide: $('#b-wide'), sound: $('#b-sound'), volume: $('#volume'),
    shape: $('#shape'), scaling: $('#scaling'), scale: $('#scale'), smooth: $('#smooth'), scan: $('#scan'), effect: $('#effect'), renderer: $('#renderer'), fpsShow: $('#fpsshow'),
    brightness: $('#brightness'), gamma: $('#gamma'), picturesize: $('#picturesize'), subpixel: $('#b-subpixel'), performance: $('#b-performance'), ceSlopes: $('#ce-slopes'), ceWidth: $('#ce-width'), ceColor: $('#ce-color'), autocapture: $('#b-autocapture'), forget: $('#b-forget'),
    control: $('#control'), touchMode: $('#touchmode'), osk: $('#osk'), stickSens: $('#sticksens'),
  };

  // Everything the page and the game say (the game's own output too) goes to the browser's console, with [<id>] in front.
  function log(text, isErr = false) {
    (isErr ? console.warn : console.log)(`[${id}]`, text);
  }

  // A line over the picture for a moment (what the shortcut keys just did)
  let toastTimer = 0;
  function toast(text, ms = 1600) {
    el.toast.textContent = text;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove('show'), ms);
  }

  const toggle = (btn, on) => { btn.setAttribute('aria-pressed', String(on)); return on; };
  // The name of a button of the bar: what its bubble says and what a screen reader reads.
  function setLabel(btn, text) {
    btn.setAttribute('aria-label', text);
    const dyn = btn.querySelector('.tip-dyn');
    if (dyn) dyn.textContent = text;
  }

  const prefs = createPrefs(id);
  const core = {
    id, el, prefs, log, toast, toggle, setLabel,
    module: null,                  // the game's wasm module, once it is loaded (shell.attach)
    running: false,                // whether the game runs: the picture is drawn and the input goes to it
    // Closing or reloading the page by accident (Ctrl+W, F5, the cross of the tab) ends the mission, so while the game runs the page asks first (page.js).  The
    // choice is Ask before closing the page in the settings: on unless <id>.leave is '0'.  A reload the page asks for itself (Restart, a new version of the
    // game, Forget data) goes through reload(), which does not ask.
    askLeave: prefs.get('leave', '1') !== '0',
    leaving: false,
    reload() { core.leaving = true; location.reload(); },
  };
  return core;
}
