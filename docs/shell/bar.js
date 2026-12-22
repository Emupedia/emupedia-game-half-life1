// The bar over an edge of the picture (the bottom one unless Bar position says otherwise), and its settings panel.
//
// The bar is in the stage (dom.js): icon buttons for what is used all the time (capture the mouse, widescreen filler, shape, sound and volume,
// fullscreen) and a gear that opens the settings panel.  This file does the two things the markup cannot:
//
//   * it shows and hides the bar: it comes when the pointer is near its edge of the picture (or a finger touches it, or a button of
//     it has the keyboard focus) and goes a few seconds after the pointer leaves it, unless the panel is open, the pointer is on the bar or
//     "Keep game bar visible" is on (the default; the choice is kept in this browser).  While the mouse is captured it stays away.
//   * it builds the settings panel from the controls of the settings model: the dropdowns stay what they are, real <select>s that the other parts and the
//     game read and set, and the panel lists them: a row for each, the choice it holds on the right, a click opens the list of its choices (greyed ones stay
//     greyed, as in the dropdown) and a click on a choice sets the select and sends it a change event.  The buttons of the model are rows too and are
//     clicked for you; About opens the blocks of #help-about and How to play draws the keys and the buttons as they are now.  The panel is rebuilt when what
//     it shows changes, so it is always what the selects say.
//   * it sizes the whole of it: the UI Scale slider of the settings (75 to 400 %, kept in the browser) sets --ui on the frame, which style.css multiplies every size by.
//   * it remaps the keyboard and the mouse: Redefine keyboard keys and Redefine mouse buttons are views of the panel that change the keys of the game's INI
//     file; a key is chosen by pressing it, a button's action from a list.
//
// What the game gives is described at createShell (shell.js): its menu rows and views, the keys it can remap, its data for export and import, and its texts.

import { SCANCODES, browserOnlyKey } from './keymap.js';
import { capFile } from './cap-files.js';
import { groupActions, keysByAction, planClear, planRebind } from './gamekeys.js';
import * as ini from './ini.js';
import { makeZip, readZip } from './zip.js';

const asset = (name) => new URL(name, import.meta.url).href;

const TEXTS = {
  video: 'How the picture is made and shown: the scaler and its scale, the renderer, scanlines, the frame rate and the sub-pixel scroll.',
  sound: 'The volume.',
  controls: 'How the game is steered: what the mouse, the keyboard, a touch screen and a gamepad do, and how the game reads them.',
  keyboard: 'Which key does what in the game.',
  gamepad: 'How a gamepad steers the game: which axis does what, and how sensitive each is.',
  mouse: 'What the buttons of the mouse do, whether a click on the game captures the mouse, and how the game reads it.',
  rawInput: 'On (the default): while the mouse is captured, the browser gives the game what the mouse itself moved, with no cursor and none of the acceleration of the system, so that the view follows the hand the same at any speed. Off: the movement is what the system makes of it, with its pointer acceleration. It takes effect the next time the mouse is captured. Kept in this browser, and in Export data.',
  interface: 'How the page looks around the picture: the FPS counter, the widescreen filler, the UI Scale of the game bar and these menus, whether the game bar stays visible, and whether closing the page asks first.',
  howto: 'The keys and the mouse buttons as they are set now, and the shortcut keys of the page.',
  about: 'About the game, and about Emupedia, the nonprofit project this page is part of.',
  restartArmed: 'Click again to restart: unsaved progress is lost',
  restartNote: 'Saved. The game reads it when it starts, so restart it to use the change.',
  restartKeys: 'Restarts the game now, which reads the new keys and buttons. Unsaved progress is lost.',
  steerArmed: (name) => `Click ${name} again to restart the game and steer that way. Unsaved progress is lost.`,
  resetKeys: 'Gives every action the key the game has by default.',
  resetMouse: 'Gives every mouse button what the game has by default.',
  exportData: 'Downloads a ZIP file with everything this browser keeps for the game: its saved games and settings, and the settings of this page. Import data puts it all back, here or in another browser.',
  importData: 'Brings back what Export data made: pick its ZIP file. The game restarts to use it.',
  askLeave: 'On (the default): while the game runs, closing or reloading the page (Ctrl+W, F5, the cross of the tab) makes the browser ask first, so one wrong key does not end the mission; and where the browser lets a page stop it (in fullscreen, in Chrome and Edge) Ctrl+W does not close the page at all. Off: no question, and Ctrl+W closes the page at once. Kept in this browser, and in Export data.',
  nothingToExport: 'There is nothing to export yet: this browser has no saved games or settings of the game.',
  exportFailed: 'Export data did not work:',
  nothingToImport: 'There is nothing in the chosen file that this game can use.\n\nChoose a ZIP file made by Export data.',
  importConfirm: 'The game restarts to use it: unsaved progress is lost.',
  mouseSteers: 'The mouse steers; its buttons do what the list says.',
  mouseUnused: 'Used when Steer with is Mouse.',
  howtoTouch: '<section class="how-sec"><h3>Touch screen</h3><p class="how-note">Steer with, in Controls, chooses how to steer. Virtual Joystick: drag anywhere on the screen (Joystick sensitivity, in Touch controls, sets how far for full speed). Touch: your finger on the picture steers. The buttons are at the right.</p></section>',
};

export function createBar(core, options = {}) {
const { id, el } = core;
const menu = options.menu || {};
const remap = options.remap || null;
const settingsFileOf = options.ini || null;             // { available(), text(), write(text) }
const gameKeys = options.keys || null;                  // a game that keeps its own key bindings (web/gamekeys.js): its provider, instead of an INI file
const data = options.data || null;
const T = { ...TEXTS, ...options.texts };
const $ = (sel) => document.querySelector(sel);
const frame = el.frame, bar = $('#bar'), panel = el.barPanel, gear = $('#b-settings'), stage = el.stage, canvas = el.canvas;

const SHOW_MS = 3000;                                  // how long the bar stays after the pointer left it
const PIN_KEY = `${id}.bar`;                          // Keep game bar visible: 'auto' = turned off; nothing kept (the default) or 'pin' = on
const LEAVE_KEY = `${id}.leave`;                      // Ask before closing the page: '0' = turned off; nothing kept (the default) or '1' = on (core.askLeave, page.js)

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* the browser keeps nothing: the choice lasts until the page closes */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* the same */ } },
};
let pinned = store.get(PIN_KEY) !== 'auto';

// The UI Scale of the bar, its bubbles and the settings panel, in percent (the slider of the settings, before Keep game bar visible).  style.css measures them
// all in --u, one pixel times the --ui of the frame, which is this number / 100: so the sizes really change, and what the page measures of them stays true.  A choice is
// kept in this browser under <id>.ui, so Export data has it with the other settings.  While none is made, the size follows the window (autoUi): 100% at 640x400, in
// proportion to the smaller of the two sides (so 1280x800 gives 200%, 1920x1080 250%), in quarters, never under 75% nor over 300%; it changes with the window, in
// fullscreen too.  A double-click on the slider forgets the choice and goes back to that.
const UI_KEY = `${id}.ui`, UI_MIN = 75, UI_MAX = 400, UI_STEP = 1, UI_KEY_STEP = 5;
// The slider takes any whole percent, but sticks to a quarter (100, 125, 150 ...) when it is dragged to within a few percent of one.  The keyboard's arrows move it by 5 and do
// not stick, or they could never leave a quarter.
const UI_SNAP = 25, UI_SNAP_NEAR = 4;
const snapUi = (v) => { const q = Math.round(v / UI_SNAP) * UI_SNAP; return Math.abs(v - q) <= UI_SNAP_NEAR && q >= UI_MIN && q <= UI_MAX ? q : v; };
const UI_AUTO_W = 640, UI_AUTO_H = 400, UI_AUTO_STEP = 25, UI_AUTO_MAX = 300;
const clampUi = (v) => {
  const n = Math.round(Number(v) / UI_STEP) * UI_STEP;
  return Number.isFinite(n) ? Math.min(UI_MAX, Math.max(UI_MIN, n)) : 100;
};
const autoUi = () => {
  const quarters = Math.floor(Math.min(innerWidth / UI_AUTO_W, innerHeight / UI_AUTO_H) * 100 / UI_AUTO_STEP + 1e-9);
  return clampUi(Math.min(UI_AUTO_MAX, quarters * UI_AUTO_STEP));
};
let uiChosen = Number(store.get(UI_KEY)) > 0;                     // (no choice kept, or one that cannot be read: the window decides)
let uiPct = uiChosen ? clampUi(store.get(UI_KEY)) : autoUi();
const uiNow = () => uiPct / 100;
let uiEff = uiNow();                                            // the size in use: the one chosen, or less when the bar would not fit the window (fitBar)
let uiTimer = 0;                                                // (the slider applies its value a moment after it is let go of)
const applyUi = () => frame.style.setProperty('--ui', String(uiNow()));
applyUi();
// The bar has to fit the picture, or the buttons at its right end (Settings, and with it this very slider) cannot be reached.  So, in steps: the frame rate readout
// of the bar (the FPS counter's In the game bar) leaves when the last button would be past the picture's edge (the class bar-tight, style.css); if the buttons
// still do not fit, the whole UI is made smaller than the size chosen, just enough (the slider keeps showing the choice, and the size comes back when the window
// grows).  Measured with the real layout after each step; looked at again when the picture changes size, when the readout's text changes (it is empty at
// first and its width is that of the number) and when the FPS counter's choice or the UI Scale changes.
function fitBar() {
  const fr = frame.getBoundingClientRect();
  if (!fr.width) return;                                        // (the picture is not on the page yet)
  const side = bar.dataset.pos === 'left' || bar.dataset.pos === 'right';        // a column: it is the height that has to fit
  const lastEnd = () => { const b = $('#b-full').getBoundingClientRect(); return side ? b.bottom : b.right; };
  const over = () => lastEnd() > (side ? frame.getBoundingClientRect().bottom : frame.getBoundingClientRect().right) - 1;
  uiEff = uiNow();
  frame.style.setProperty('--ui', String(uiEff));
  bar.classList.remove('bar-tight');
  if (over()) bar.classList.add('bar-tight');
  for (let i = 0; i < 4 && over() && uiEff > 0.4; i++) {        // (the sizes are not all exactly in proportion: a few steps)
    const need = lastEnd() - (side ? fr.top : fr.left) + 8 * uiEff;               // the length the bar needs: to the last button and its padding
    uiEff = Math.max(0.4, Math.floor(100 * Math.min(uiEff * 0.99, uiEff * (side ? fr.height : fr.width) / need)) / 100);
    frame.style.setProperty('--ui', String(uiEff));
  }
  if (panelOpen()) fitPanel();
}
new ResizeObserver(fitBar).observe(frame);
new MutationObserver(fitBar).observe(frame, { attributes: true, attributeFilter: ['data-fps'] });
new MutationObserver(fitBar).observe($('#stats'), { childList: true, characterData: true, subtree: true });
function useUi(pct) {
  uiPct = pct;
  applyUi();
  fitBar();
  hideTip();                                                    // the bubble would be where the row was
  if (panelOpen()) fitPanel();                                  // the panel is as high as the picture lets it be
}
function setUi(pct) {                                           // a choice made: kept
  uiChosen = true;
  useUi(clampUi(pct));
  store.set(UI_KEY, String(uiPct));
}
function resetUi() {                                            // back to the window's own size
  uiChosen = false;
  store.del(UI_KEY);
  useUi(autoUi());
}
addEventListener('resize', () => {                              // (fullscreen too)
  if (uiChosen || autoUi() === uiPct) return;
  useUi(autoUi());
  render(true);                                                 // the rows that show the number, the slider too (its value alone does not make a redraw)
});

// A range input (the volume of the bar, the UI Scale of the settings) is drawn by the stylesheet, so that its track and thumb follow the UI Scale; the filled part of the
// track is --p, the share of it in percent, which this keeps: when the slider is dragged or moved with the keys (input events) and when the page sets its value
// (host.js does for the volume), by wrapping the value property of that one input.
const rangeValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
function syncRange(r) {
  if (r.id === 'volume') $('#b-sound').toggleAttribute('data-zero', Number(r.value) === 0);      // a volume of 0 is silence: the sound button shows the muted speaker (style.css)
  const span = Number(r.max) - Number(r.min);
  r.style.setProperty('--p', `${span > 0 ? (100 * (Number(r.value) - Number(r.min))) / span : 0}%`);
}
function watchRange(r) {
  Object.defineProperty(r, 'value', { configurable: true, get() { return rangeValue.get.call(this); }, set(v) { rangeValue.set.call(this, v); syncRange(this); } });
  r.addEventListener('input', () => syncRange(r));
  syncRange(r);
}
watchRange($('#volume'));
// The slider of a row that the pointer has: a row that is set from outside (row.sync, below: the game moved a value) leaves it alone, so that a slider that is being dragged is not
// carried off by what is read back from the game a moment later.
let heldRange = null;
// When it is let go of, the rows that the game moved while it was held catch up (a row that applies its value a moment later, the UI Scale, does not: what it shows is not yet its value).
const letGo = () => { if (!heldRange) return; heldRange = null; for (const row of document.querySelectorAll('.prange')) row.release?.(); };
window.addEventListener('pointerup', letGo);
window.addEventListener('pointercancel', letGo);

// ---- the Emupedia link: the site that is showing this page (the top window's domain, when it is one of Emupedia's), else emupedia.net ------------------------------------------
const EMU_DOMAINS = ['emupedia.net', 'emupedia.org', 'emupedia.games', 'emuos.net', 'emuos.org', 'emuos.games'];
function emupediaSite() {
  let host = '';
  try { host = window.top.location.hostname; } catch {                // a page in a frame of another site may not read it: the chain of its parents gives the top one
    try { host = new URL(location.ancestorOrigins[location.ancestorOrigins.length - 1]).hostname; } catch { host = ''; }
  }
  host = host.toLowerCase().replace(/^www\./, '');
  const domain = EMU_DOMAINS.includes(host) ? host : EMU_DOMAINS[0];
  return { domain, url: `https://${domain}/beta/emuos/` };
}
{
  const logo = $('#b-logo');                                          // the logo at the left end of the bar opens it
  if (logo) {
    const site = emupediaSite();
    logo.href = site.url;
    logo.querySelector('.tip-help').textContent = `Opens ${site.domain}`;
  }
}

// ---- the volume slider of the bar: vertical (it stands on the sound button, the default; it hangs under it with the bar at the top) or horizontal (beside the button) -------------
const VOL_KEY = `${id}.volvert`;
let volVertical = store.get(VOL_KEY) !== '0';
const volGroup = document.querySelector('.vol-group');
const applyVolDirection = () => { volGroup.dataset.vol = volVertical ? 'v' : 'h'; };
applyVolDirection();

// ---- showing and hiding the bar ------------------------------------------------------------------------------------------
let timer = 0, locked = false, dragging = false, overBar = false;
const panelOpen = () => !panel.hidden && !panel.classList.contains('closing');       // (a panel that is fading out is closed)

// Where the bar is (User Interface, Bar position, <id>.barpos): along the bottom (the default) or the top of the picture, or a column of the same buttons down its left or
// right side.  What the bar opens (the bubbles, the volume slider, the settings) opens toward the picture (style.css, the data-pos of the bar).
const POS_KEY = `${id}.barpos`, POSITIONS = ['bottom', 'top', 'left', 'right'];
const posSelect = $('#barpos');
let barPos = POSITIONS.includes(store.get(POS_KEY)) ? store.get(POS_KEY) : 'bottom';
posSelect.value = barPos;
bar.dataset.pos = barPos;
frame.dataset.barpos = barPos;                          // (the FPS counter and the toast keep clear of the bar: style.css)
const sideBar = () => barPos === 'left' || barPos === 'right';

// The minimal game bar (User Interface): instead of the bar, a single icon (the Emupedia logo, #b-mini) in one of the corners of the picture (Minimal bar corner,
// <id>.barcorner), which appears only when the pointer comes near it (not anywhere along an edge, which playing reaches all the time).  A click on it opens the bar where
// Bar position puts it; the bar hides when the pointer has left it, as it always does, and the icon is there again.
const MINI_KEY = `${id}.barmin`;
let barMini = store.get(MINI_KEY) === '1';
let barOpen = false;                                    // minimal, and the bar is open
const closedMini = () => barMini && !barOpen;
const OPEN_MS = 5000;                                   // after the icon opens the bar, which may be across the picture: time to get to it
const mini = $('#b-mini'), miniHelp = mini.querySelector('.tip-help');
const MINI_HELP = miniHelp.textContent;
const CORNER_KEY = `${id}.barcorner`, CORNERS = ['bl', 'br', 'tl', 'tr'];
let barCorner = CORNERS.includes(store.get(CORNER_KEY)) ? store.get(CORNER_KEY) : 'bl';
const cornerSelect = $('#barcorner');
cornerSelect.value = barCorner;
let miniTimer = 0;
function showMini(ms = SHOW_MS) {
  if (locked) return;
  clearTimeout(miniTimer);
  mini.classList.remove('mini-hidden');
  miniTimer = setTimeout(hideMini, ms);
}
function hideMini() {
  if (!closedMini()) { mini.classList.add('mini-hidden'); return; }
  if (pinned) return;
  if (hinting() || mini.matches(':hover') || mini.matches(':focus-visible')) { clearTimeout(miniTimer); miniTimer = setTimeout(hideMini, 500); return; }
  mini.classList.add('mini-hidden');
}
function applyMini() {                                  // after a change of the mode, the corner or the state of the bar
  mini.hidden = !barMini;
  mini.dataset.corner = barCorner;
  frame.dataset.mini = barMini ? barCorner : '';        // (the same for the icon's corner)
  cornerSelect.disabled = !barMini;                     // greyed in the settings while the bar is not minimal
  if (closedMini() && !stage.hidden && !locked) {
    bar.classList.add('bar-hidden');
    setOverBar(false);
    if (pinned) { clearTimeout(miniTimer); mini.classList.remove('mini-hidden'); }
  } else {
    clearTimeout(miniTimer);
    mini.classList.add('mini-hidden');
  }
}
function openBar() {
  barOpen = true;
  applyMini();
  fitBar();
  show(OPEN_MS);
}
// A little first-time lesson: when the game starts with the minimal bar, the icon shows with its bubble saying what a click does, for some moments; every start until the icon
// has been clicked once (<id>.barhint).  The icon stays while it shows, and the bubble shows on a touch screen too, which has no other bubbles.
const HINT_KEY = `${id}.barhint`, HINT_MS = 7000;
let hintTimer = 0;
const hinting = () => mini.classList.contains('show-tip');
function startHint() {
  if (!closedMini() || store.get(HINT_KEY) === '1' || locked) return;
  mini.classList.add('show-tip');
  miniHelp.textContent = 'Click or tap here for the settings and more options.';
  showMini();
  requestAnimationFrame(() => placeBarTip(mini));
  hintTimer = setTimeout(endHint, HINT_MS);
}
function endHint() {
  if (!hinting()) return;
  clearTimeout(hintTimer);
  mini.classList.remove('show-tip');
  miniHelp.textContent = MINI_HELP;
}
mini.addEventListener('click', (e) => {
  store.set(HINT_KEY, '1');                             // they know now: no more first-time hint
  endHint();
  openBar();
  if (e.detail) canvas.focus({ preventScroll: true });  // a click: the game keeps the keys
  else $('#b-settings').focus();                        // the keyboard: on into the bar
});
mini.addEventListener('pointerover', () => placeBarTip(mini));
mini.addEventListener('focus', () => { showMini(); placeBarTip(mini); });
posSelect.addEventListener('change', () => {
  if (!POSITIONS.includes(posSelect.value)) return;
  barPos = posSelect.value;
  store.set(POS_KEY, barPos);
  bar.dataset.pos = barPos;
  frame.dataset.barpos = barPos;
  setOverBar(false);
  fitBar();
  if (panelOpen()) fitPanel();
  show();
});
cornerSelect.addEventListener('change', () => {
  if (!CORNERS.includes(cornerSelect.value)) return;
  barCorner = cornerSelect.value;
  store.set(CORNER_KEY, barCorner);
  applyMini();
});

// The pointer is on the bar (anywhere in its rectangle, the gaps between the buttons too, which take no mouse events): the mouse cursor, which the
// game's picture hides because the game draws its own, is shown there (the class bar-cursor of the frame, see style.css), and the bar stays while it is.
function setOverBar(on) {
  if (on === overBar) return;
  overBar = on;
  frame.classList.toggle('bar-cursor', on);
}

function hide() {
  // (the pointer on a button of the bar, the panel or the keyboard in them keep it; :hover is on the bar while it is on one of them, though the bar
  // itself takes no mouse events; a look again in half a second, as nothing tells us when it leaves)
  if (pinned && !(barMini && barOpen)) return;          // a bar kept visible stays; a minimal one that was opened closes again, leaving the icon
  if (dragging || overBar || panelOpen() || bar.matches(':focus-within') || bar.matches(':hover')) { clearTimeout(timer); timer = setTimeout(hide, 500); return; }
  bar.classList.add('bar-hidden');
  if (barMini && barOpen) { barOpen = false; applyMini(); }
}
function show(ms = SHOW_MS) {
  if (locked) return;                                   // captured: it stays away, also when F11 or fullscreen changes meanwhile (a bar kept visible would stay over the game)
  if (closedMini()) { showMini(ms); return; }           // minimal and closed: what shows is the icon
  clearTimeout(timer);
  bar.classList.remove('bar-hidden');
  timer = setTimeout(hide, ms);
}
function applyPin() {
  if (closedMini()) { if (pinned) applyMini(); else showMini(); return; }
  if (pinned) { clearTimeout(timer); bar.classList.remove('bar-hidden'); } else show();
}

bar.addEventListener('focusin', () => { if (closedMini()) openBar(); else show(); });     // (the keyboard came to a button of the bar)
bar.addEventListener('focusout', (e) => { if (!bar.contains(e.relatedTarget)) show(); });
$('#volume').addEventListener('pointerdown', () => { dragging = true; });
addEventListener('pointerup', () => { if (dragging) { dragging = false; show(); } }, true);

// the pointer near the edge of the picture the bar is on (or, minimal and closed, near the icon's corner); a finger or a pen anywhere on it
addEventListener('pointermove', (e) => {
  if (locked || stage.hidden) { setOverBar(false); return; }
  if (e.target instanceof Element && e.target.closest('#touch')) return;
  const r = frame.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) { setOverBar(false); return; }
  const x = e.clientX - r.left, y = e.clientY - r.top;
  if (closedMini()) {                                   // (offsets: they are not moved by the fading of the icon)
    setOverBar(false);
    const w = mini.offsetWidth, h = mini.offsetHeight;
    if (x >= mini.offsetLeft - w && x <= mini.offsetLeft + 2 * w && y >= mini.offsetTop - h && y <= mini.offsetTop + 2 * h) showMini();
    return;
  }
  const away = barPos === 'top' ? y : barPos === 'left' ? x : barPos === 'right' ? r.width - x : r.height - y;      // from the edge the bar is on
  const thick = sideBar() ? bar.offsetWidth : bar.offsetHeight;
  setOverBar(away <= thick);
  if (away <= thick + 4) show();
}, { passive: true });
frame.addEventListener('pointerleave', () => setOverBar(false));
const onTouchControls = (e) => e.target instanceof Element && !!e.target.closest('#touch');      // (touch.js: using them does not call the bar)
frame.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' && !locked && !onTouchControls(e)) show(); }, { passive: true });

document.addEventListener('pointerlockchange', () => {
  locked = !!document.pointerLockElement;
  if (locked) { setOverBar(false); closePanel(false); endHint(); clearTimeout(timer); barOpen = false; bar.classList.add('bar-hidden'); applyMini(); } else { applyMini(); show(); }
});
// Fullscreen comes two ways: the page's own (the button below, the Fullscreen API) and the browser's (F11, or its menu), which makes the window the whole screen without telling
// that API.  The browser's one shows in the media query display-mode: fullscreen, and the frame gets the class browser-full, which style.css treats as it does :fullscreen.  (Not
// in a frame of another page: there the query speaks of the window the page is part of.)
const displayFull = matchMedia('(display-mode: fullscreen)');
function syncBrowserFull() {
  frame.classList.toggle('browser-full', window === window.top && displayFull.matches && !document.fullscreenElement);
  syncFullscreenTip();
}
const FULL_HELP = $('#b-full').querySelector('.tip-help').textContent;       // (as the stage was built, with the game's own wording)
// the bubble of the fullscreen button says what a click does now
function syncFullscreenTip() {
  const btn = $('#b-full'), browser = frame.classList.contains('browser-full'), on = browser || !!document.fullscreenElement;
  const label = on ? 'Exit fullscreen' : 'Fullscreen';
  btn.setAttribute('aria-label', label);
  btn.querySelector('.tip-label').textContent = label;
  btn.querySelector('.tip-help').textContent = browser
    ? 'The browser itself is fullscreen, and only it can end that: press F11 (Control+Command+F on a Mac).'
    : on ? 'Back to the page. In Chromium Esc goes to the game, so hold it to leave fullscreen too.'
      : FULL_HELP;
}
const fullscreenChanged = () => { syncBrowserFull(); show(); if (panelOpen()) fitPanel(); };
document.addEventListener('fullscreenchange', fullscreenChanged);
displayFull.addEventListener('change', fullscreenChanged);
syncBrowserFull();                                          // (the page may open in a window that is fullscreen already)
let started = false;
const onGameShown = () => { applyMini(); show(); if (!started) { started = true; startHint(); } };
new MutationObserver(() => { if (!stage.hidden) onGameShown(); }).observe(stage, { attributes: true, attributeFilter: ['hidden'] });
bar.classList.toggle('bar-hidden', barMini || (!pinned && stage.hidden));
applyMini();
if (!stage.hidden) onGameShown();

// ---- the settings panel --------------------------------------------------------------------------------------------------
const SECTIONS = ['game', 'video', 'sound', 'controls', 'interface'];   // the sections of the first list; How to play and About follow
const sel = (name) => document.getElementById(name);
const labelOf = (select) => {
  const span = select.closest('label') && select.closest('label').querySelector('span');
  return span ? span.textContent.trim() : select.getAttribute('aria-label') || select.id;
};
// The text of the bubble of a setting: the start of the long description the page keeps for it (whole sentences until it has 120 characters, 300 at the
// most); each choice of the setting has its own bubble for the rest.
const helpOf = (select) => {
  const full = (select.closest('label') && select.closest('label').title) || '';
  let out = '';
  for (const sentence of full.split(/(?<=[.!?])\s+(?=[A-Z])/)) {
    out = out ? `${out} ${sentence}` : sentence;
    if (out.length >= 120) break;
  }
  if (out.length <= 300) return out;
  const cut = out.lastIndexOf(' ', 297);
  return `${out.slice(0, cut > 0 ? cut : 297)}…`;
};
const textOf = (opt) => opt.textContent.replace(/\s+/g, ' ').trim();
const chosen = (select) => { const o = select.options[select.selectedIndex]; return o ? textOf(o) : ''; };

// null: the list of settings; else what is open: { label, select } (the choices of a dropdown), { label, bind } (a view of the shell or of the game)
let view = null;
let lastSig = '';
let poll = 0;

// ---- remapping: the keys and the mouse buttons of the game's INI file ------------------------------------------------------------------------------------------
// remap.keys: [[the key of the INI, what it does, the default scancode, help]], remap.mouse: { buttons: [[key, which button, default]], actions: [[value, name, help]] }
const KEY_ACTIONS = remap?.keys || [];
const MOUSE_BUTTONS = remap?.mouse?.buttons || [];
const MOUSE_ACTIONS = remap?.mouse?.actions || [];
const KEY_SECTION = remap?.keySection || 'Keyboard', MOUSE_SECTION = remap?.mouseSection || 'Mouse';
const iniAvailable = () => !!settingsFileOf && settingsFileOf.available();
const iniNumber = (section, key, dflt) => (iniAvailable() ? ini.readNumber(settingsFileOf.text(), section, key, dflt) : dflt);
async function writeIni(entries) {
  let text = settingsFileOf.text();
  for (const [section, key, value] of entries) text = ini.withValue(text, section, key, value);
  await settingsFileOf.write(text);
}
const restart = () => (options.restart ? options.restart() : core.reload());
const KEY_NAMES = {
  0x01: 'Esc', 0x0e: 'Backspace', 0x0f: 'Tab', 0x1c: 'Enter', 0x1d: 'Ctrl', 0x2a: 'Left Shift', 0x36: 'Right Shift', 0x37: 'Numpad *', 0x38: 'Alt',
  0x39: 'Space', 0x3a: 'Caps Lock', 0x45: 'Num Lock', 0x46: 'Scroll Lock', 0x47: 'Home', 0x48: 'Up arrow', 0x49: 'Page Up', 0x4a: 'Numpad -',
  0x4b: 'Left arrow', 0x4d: 'Right arrow', 0x4e: 'Numpad +', 0x4f: 'End', 0x50: 'Down arrow', 0x51: 'Page Down', 0x52: 'Insert', 0x53: 'Delete',
};
const PUNCTUATION = { Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Backquote: '`', Backslash: '\\', Comma: ',', Period: '.', Slash: '/', IntlBackslash: '\\ (ISO)' };
// the name of a key by its scancode (the keys that share one, like the arrows and the keypad, are one key to the game)
function keyLabel(sc) {
  if (KEY_NAMES[sc]) return KEY_NAMES[sc];
  for (const [code, v] of Object.entries(SCANCODES)) {
    if (v !== sc) continue;
    let m = /^(?:Key|Digit)(.)$/.exec(code);
    if (m) return m[1];
    m = /^Numpad(\d)$/.exec(code);
    if (m) return `Numpad ${m[1]}`;
    if (/^F\d+$/.test(code)) return code;
    if (PUNCTUATION[code]) return PUNCTUATION[code];
  }
  return `key ${sc}`;
}
const keyOf = (key, def) => iniNumber(KEY_SECTION, key, def);

let capturing = null;                                  // { key } (an INI key) or { game: { action, slot } } while the panel waits for the key to give an action
let captureNote = '';
let restartNote = false;                               // something was changed: the game has to restart to use it

// ---- a game's own key provider: the screens of its keys and its mouse buttons, drawn from options.keys (web/gamekeys.js) --------------------------------------------
const gameKeysOn = () => !!gameKeys && (gameKeys.available?.() ?? true);
let gameKeysNote = '';                                 // what the last change did to another action, or that the keys were reset
const swallowed = new Set();                           // codes of the keys whose press the bar took for a game's keys: their repeats and their release are the bar's too
const actionName = (command) => gameKeys.actions.find((a) => a.id === command)?.label ?? command;
// the writes of a plan, the new key first: a key the game cannot take then leaves everything as it was
function writeGameKeys(ops) {
  try {
    for (const op of [...ops].reverse()) gameKeys.bind(op.key, op.action);
    return '';
  } catch (error) {
    return error.message || 'The game would not take that.';                 // (the provider says which key: it is the one that failed, not always the one pressed)
  }
}
function startGameCapture(action, slot) {
  capturing = { game: { action, slot } };
  captureNote = '';
  gameKeysNote = '';
  render();
}
function bindGameKey(e) {
  const { action, slot } = capturing.game;
  const got = gameKeys.fromEvent(e);
  if (got.refused) { captureNote = got.refused; render(); return; }
  const plan = planRebind({ bindings: gameKeys.read(), actions: gameKeys.actions, action, slot, key: got.key, label: gameKeys.label });
  const failed = writeGameKeys(plan.ops);
  if (failed) { captureNote = failed; render(); return; }
  stopCapture();
  gameKeysNote = plan.displaced !== null ? `${gameKeys.label(got.key)} no longer does ${actionName(plan.displaced)}.` : '';
  render();
}
function clearGameKey() {
  const { action, slot } = capturing.game;
  const plan = planClear({ bindings: gameKeys.read(), actions: gameKeys.actions, action, slot, label: gameKeys.label });
  const failed = writeGameKeys(plan.ops);
  if (failed) { captureNote = failed; render(); return; }                   // (the wait stays open, with what went wrong)
  stopCapture();
  render();
}
function resetGameKeys() {
  try {
    gameKeys.reset();
    gameKeysNote = 'The keys are as in a new game.';
  } catch (error) {
    gameKeysNote = error.message || 'The game would not take all of its keys.';
  }
  render();
}

function startCapture(key) {
  capturing = { key };
  captureNote = '';
  render();
}
function stopCapture() {
  capturing = null;
  captureNote = '';
}
// while a key is waited for, every key goes here, before anything else on the page (the numpad shortcuts included): this file is loaded before host.js
addEventListener('keydown', (e) => {
  if (!capturing) {
    if (swallowed.has(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); }          // (the key is still held: the game never saw its press, so it must not see it start again)
    return;
  }
  e.preventDefault();
  e.stopImmediatePropagation();
  if (capturing.game) swallowed.add(e.code);
  if (e.repeat) return;
  if (e.code === 'Escape') { stopCapture(); render(); return; }
  if (capturing.game) { bindGameKey(e); return; }
  const sc = SCANCODES[e.code];
  if (!sc || browserOnlyKey(e)) { captureNote = `${e.key.length === 1 ? e.key.toUpperCase() : e.code} cannot be used for the game.`; render(); return; }
  bindKey(capturing.key, sc);
}, true);
addEventListener('keyup', (e) => {
  // the release of a key whose press the bar took is the bar's; a key that was already down when the wait began was the game's, and its release goes to the game.  The wait for an INI key
  // (Raptor) takes every release, as it always did.
  const mine = swallowed.has(e.code);
  if (!mine && !(capturing && !capturing.game)) return;
  swallowed.delete(e.code);
  e.preventDefault();
  e.stopImmediatePropagation();
}, true);
addEventListener('blur', () => swallowed.clear());                  // (a release that happens while the page is not in front never comes)

async function bindKey(key, sc) {
  stopCapture();
  const entries = [[KEY_SECTION, key, sc]];
  const mine = KEY_ACTIONS.find((a) => a[0] === key);
  for (const [k, , def] of KEY_ACTIONS) {                      // another action that has this key takes the one this action had: no key is bound twice
    if (k !== key && keyOf(k, def) === sc) entries.push([KEY_SECTION, k, keyOf(key, mine[2])]);
  }
  await writeIni(entries);
  restartNote = true;
  render();
}
async function resetKeys() {
  await writeIni(KEY_ACTIONS.map(([k, , def]) => [KEY_SECTION, k, def]));
  restartNote = true;
  render();
}
async function resetMouse() {
  await writeIni(MOUSE_BUTTONS.map(([k, , def]) => [MOUSE_SECTION, k, def]));
  restartNote = true;
  render();
}
async function setMouse(key, action) {
  await writeIni([[MOUSE_SECTION, key, action]]);
  restartNote = true;
  view = view.parent;
  render(true);
}
// A choice that loses the mission asks for a second click in the panel itself: a dialog (confirm) may be blocked, in a preview pane or a frame, and then nothing would happen.
let armed = '', armTimer = 0;
function arm(key) {
  armed = key;
  clearTimeout(armTimer);
  armTimer = setTimeout(() => { armed = ''; render(); }, 6000);
  render();
}
function restartRow(d, help) {
  const on = armed === 'restart';
  d.push({
    kind: 'action', icon: 'reset', danger: on, label: on ? T.restartArmed : 'Restart the game', help,
    act: () => { if (armed === 'restart') { armed = ''; restart(); } else arm('restart'); },
  });
}
// the lines that say the game has to restart, at the top of a view of the remapping
function restartRows(d) {
  if (!restartNote) return;
  d.push({ kind: 'note', label: T.restartNote });
  restartRow(d, T.restartKeys);
}
// a row that opens the list of the choices of a dropdown of the page (from whichever view it is in: the back button comes back to that view)
function selectRow(select) {
  const off = select.disabled || [...select.options].every((o) => o.disabled);
  // (a select that is read-only, data-readonly, says what it says and cannot be opened: the Renderer of a game that has one)
  return { kind: 'go', label: labelOf(select), value: off && !select.dataset.readonly ? '—' : chosen(select), disabled: off, help: helpOf(select), act: () => { view = { label: labelOf(select), select, parent: view }; render(true); } };
}
// a row that is a switch of a button of the settings model
function toggleRow(button, label = button.textContent.trim()) {
  return { kind: 'toggle', label, value: button.getAttribute('aria-pressed') === 'true' ? 'On' : 'Off', help: button.title, disabled: button.disabled, act: () => { button.click(); render(); } };
}
// a row that is a slider of the settings model
function sliderRow(input, label, dflt, extra = {}) {
  return {
    kind: 'range', label, min: Number(input.min), max: Number(input.max), step: Number(input.step), dflt, live: true, help: input.title,
    get: () => Number(input.value), set: (v) => { input.value = String(v); input.dispatchEvent(new Event('input', { bubbles: true })); }, ...extra,
  };
}
// The settings of a family of scalers (data-settings of its optgroup): the rows below its choices.  cleanEdge's are those of its own page: Slopes, Line width, Highest colour.
function settingsRows(name, d) {
  if (name !== 'cleanedge') return;
  const slopes = sel('ce-slopes'), width = sel('ce-width'), colour = sel('ce-color');
  if (!slopes || !width || !colour) return;
  d.push({ kind: 'grp', label: 'cleanEdge settings' });
  d.push(toggleRow(slopes, 'Slopes'));
  d.push(sliderRow(width, 'Line width', 1, { fmt: (v) => Number(v).toFixed(2) }));
  d.push({
    kind: 'colour', label: 'Highest colour', help: colour.title,
    get: () => colour.value, set: (v) => { colour.value = v; colour.dispatchEvent(new Event('input', { bubbles: true })); },
  });
}
// a row that opens a view of the shell or of the game
const goRow = (label, bind, value, help) => ({ kind: 'go', label, value, help, act: () => { view = { label, bind, parent: view }; render(true); } });
// The Effects row of the Video section opens a list of two choices: the scanlines and the screen effect.  Its value says what is on: the effect (without the words about
// the renderers), with "+ scanlines" when they are on as well, or the scanlines alone, or Off.
function effectsRow() {
  const scan = sel('scan'), fx = sel('effect');
  const effect = fx && fx.value !== 'off' ? chosen(fx).replace(/\s*\(GPU renderers\)$/, '') : '';
  const lines = !!scan && scan.value !== 'off';
  const value = effect ? (lines ? `${effect} + scanlines` : effect) : lines ? chosen(scan) : 'Off';
  // (a game with its own canvas has no scanline overlay: the row is the screen effect's own, which opens its list at once)
  if (!scan && fx) return selectRow(fx);
  return goRow('Effects', 'effects', value, 'Scanlines over the picture, and the screen effects: CRT and LCD looks, handheld tiles, the colours of the Game Boy and a few paintings of the picture.');
}
function describeEffects(d) {
  for (const name of ['scan', 'effect']) {
    const select = sel(name);
    if (select) d.push(selectRow(select));
  }
  return d;
}
// the Video section: the scaler and its scale, the renderer, the effects (with the scanlines), the frame rate, the game's own switches and the sub-pixel scroll
function describeVideo(d) {
  // (Scale is the same row for both kinds of game: a game with its own canvas has the fraction of the window it draws at, 1x, 0.5x, 0.33x or 0.25x, a game with a scaler the multiple of its picture the scaler makes; after the Aspect ratio)
  for (const name of ['renderer', 'smooth', 'shape', 'picturesize', 'scale', 'scaling']) {
    const select = sel(name);
    if (select) d.push(selectRow(select));
  }
  if (sel('scan') || sel('effect')) d.push(effectsRow());
  const bright = sel('brightness');                    // (video.js keeps it)
  const startOf = (input, fallback) => (input.dataset.default === undefined || input.dataset.default === '' ? fallback : Number(input.dataset.default));
  const gamma = sel('gamma');                          // (a game's own, canvas-video.js)
  // (two sliders one under the other, a game's own Brightness and Gamma: the labels are as wide, so that the sliders are, as the three volumes' are; Brightness alone keeps its row as it was)
  const pair = bright && gamma ? { cls: 'mix' } : {};
  if (bright) d.push(sliderRow(bright, 'Brightness', startOf(bright, 115), pair));       // (a game with its own canvas says its own: 100, or 0 to 100 that the game itself acts on)
  if (gamma) d.push(sliderRow(gamma, 'Gamma', startOf(gamma, 58), pair));
  const subpixel = sel('b-subpixel');                   // greyed while the frame rate is Original (the scroll in between needs the pictures in between)
  if (menu.video || subpixel) d.push({ kind: 'sep' });  // (a game with nothing to put after the rows above has no separator at the end)
  menu.video?.(d, ui);
  if (subpixel) d.push(toggleRow(subpixel, 'Sub-pixel scroll'));
  const perf = sel('b-performance');                    // (canvas-video.js: a game whose picture can be copied has it; it turns off the effect, the Scaler and the Widescreen filler)
  if (perf) {
    if (d.at(-1)?.kind !== 'sep') d.push({ kind: 'sep' });
    d.push(toggleRow(perf, 'Performance mode'));
  }
  return d;
}

// The settings of the page: everything it keeps in this browser's localStorage under <id>. (the choices of the panel and of the bar).  They go in the export
// as <id>-web-settings.json and an import puts them back as they were: what the file does not have returns to its default.
const SETTINGS_FILE = `${id}-web-settings.json`, SETTINGS_FORMAT = `${id}-wasm-settings`;
const SETTING_KEY = new RegExp(`^${id}\\.[\\w.]+$`);
const edition = () => data?.edition?.() || '';
function pageSettings() {
  const out = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (SETTING_KEY.test(k)) out[k] = localStorage.getItem(k);
    }
  } catch { /* the browser keeps nothing: there is nothing to export */ }
  return out;
}
function settingsFile() {
  const doc = { format: SETTINGS_FORMAT, version: 1, saved: new Date().toISOString(), edition: edition(), settings: pageSettings() };
  return { name: SETTINGS_FILE, bytes: new TextEncoder().encode(`${JSON.stringify(doc, null, 2)}\n`) };
}
// the settings in the bytes of such a file: {settings: {key: value}, edition}, or null when it is not one
function readSettings(bytes) {
  let doc;
  try { doc = JSON.parse(new TextDecoder().decode(bytes)); } catch { return null; }
  if (!doc || doc.format !== SETTINGS_FORMAT || !doc.settings || typeof doc.settings !== 'object') return null;
  const out = {};
  for (const [k, v] of Object.entries(doc.settings)) if (SETTING_KEY.test(k) && typeof v === 'string' && v.length <= 200) out[k] = v;
  return { settings: out, edition: typeof doc.edition === 'string' ? doc.edition : '' };
}
function applySettings(settings) {
  try {
    for (const k of Object.keys(pageSettings())) localStorage.removeItem(k);
    for (const [k, v] of Object.entries(settings)) localStorage.setItem(k, v);
  } catch { /* the browser keeps nothing: the settings stay as they were */ }
}

// Export data: the game's files (data.files()) and the settings of the page, in a ZIP file that the browser downloads
// why a game's promise was rejected, in words: a rejection is not always an Error (an IndexedDB request can give null)
const why = (e) => (e && e.message) || (e ? String(e) : 'no reason was given');
async function exportData() {
  let files;
  try {
    files = await data.files();                      // (a game whose saved games are in IndexedDB answers with a promise)
  } catch (e) {
    core.toast(`${T.exportFailed} ${why(e)}`, 6000);
    return;
  }
  const notes = files.notes || [];                  // (what the game could not put in: it says so, and the file has the rest)
  if (!files.length) { core.toast(notes.length ? notes.join(' ') : T.nothingToExport, 6000); return; }
  files.push(settingsFile());
  const now = new Date(), pad = (n) => String(n).padStart(2, '0');
  const name = `${id}-save-data-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}.zip`;
  const url = URL.createObjectURL(new Blob([makeZip(files, now)], { type: 'application/zip' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  if (notes.length) core.toast(notes.join(' '), 8000);
}

// Import data: the files the player picked (a ZIP file from Export data, or the files that are in one), sorted into what the game knows (data.read) and the
// settings of the page.  Asked about once, then kept, and the game restarts to read them.
const importInput = sel('pick-import');
if (data?.accept) importInput.accept = data.accept;
// (name: the last part of the path in the ZIP file, which a game with flat files looks at; path: all of it, for a game that keeps its files in folders; size: the bytes it is when unpacked,
// which the game may refuse it by before anything is unpacked; readZip asks with the size between)
const importable = (name, size, path = name) => name.toLowerCase() === SETTINGS_FILE || data.importable(name, path, size);
async function readImport(picked) {
  const got = { settings: null, edition: '', unusable: [] };
  const entries = [], others = [];
  for (const file of picked) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.length > 3 && bytes[0] === 0x50 && bytes[1] === 0x4b) {                          // "PK": a ZIP file
      try { entries.push(...await readZip(bytes, importable, data.limits?.maxSize, data.limits?.maxTotal)); } catch (e) { throw new Error(`${file.name}: ${e.message}`); }
    } else if (importable(file.name, file.size)) entries.push({ name: file.name, path: file.name, bytes });
    else got.unusable.push(file.name);
  }
  for (const { name, path, bytes } of entries) {
    if (name.toLowerCase() === SETTINGS_FILE) {
      const read = readSettings(bytes);
      if (read) { got.settings = read.settings; got.edition = read.edition; } else got.unusable.push(name);
    } else others.push({ name, path, bytes });
  }
  // { lines, later: what the question lists before and after the page's settings, parts: what apply() keeps, unusable: names it cannot use }
  const game = await data.read(others);
  got.unusable.push(...(game.unusable || []));
  got.lines = game.lines;
  got.later = game.later || [];
  got.parts = game.parts;
  return got;
}
async function importPicked() {
  const picked = [...importInput.files];
  importInput.value = '';                                                   // (so that the same file can be picked again)
  if (!picked.length) return;
  let got;
  try { got = await readImport(picked); } catch (e) { alert(`Could not read the data: ${why(e)}`); return; }
  const lines = [...got.lines];
  if (got.settings) lines.push(`• the settings of this page (${Object.keys(got.settings).length} choices; the ones the file does not have return to their default)`);
  lines.push(...got.later);
  if (!lines.length) { alert(T.nothingToImport); return; }
  const other = got.edition && edition() && got.edition !== edition() ? `\n\n(The file was made by the ${got.edition} game; this is the ${edition()} one.)` : '';
  const skipped = got.unusable.length ? `\n\nNot used: ${got.unusable.join(', ')}.` : '';
  if (!confirm(`Import this data into this browser?\n\n${lines.join('\n')}${other}${skipped}\n\n${T.importConfirm}`)) return;
  try {
    await data.apply(got.parts);
  } catch (e) { alert(`This browser would not keep the data: ${why(e)}`); return; }
  if (got.settings) applySettings(got.settings);
  restart();
}
if (importInput && data) importInput.addEventListener('change', importPicked);

// the rows that export, import and forget the data (for the game's view of its saved games)
function dataRows(d) {
  d.push({ kind: 'sep' });
  d.push({ kind: 'action', label: 'Export data', disabled: !data?.available(), help: T.exportData, act: exportData });
  d.push({ kind: 'action', label: 'Import data…', disabled: !data?.available(), help: T.importData, act: () => { closePanel(false); importInput.click(); } });
  d.push({ kind: 'sep' });
  const forget = sel('b-forget');
  if (forget) d.push({ kind: 'action', danger: true, label: forget.textContent.trim(), help: forget.title, act: () => { closePanel(false); forget.click(); } });
  return d;
}

// the About section: About the game and About Emupedia, each a list entry that opens its own text
const about = options.about || {};
function describeAbout(d) {
  d.push({ kind: 'go', label: about.label, help: about.help, act: () => { view = { label: about.label, bind: 'aboutblock', block: 'game', parent: view }; render(true); } });
  d.push({ kind: 'go', label: 'About Emupedia', help: 'The nonprofit project this page is part of: a hub and community for video game preservation and computer history.', act: () => { view = { label: 'About Emupedia', bind: 'aboutblock', block: 'emupedia', parent: view }; render(true); } });
  return d;
}
// the Touch controls list, inside Controls: when the controls show, and what the shell has for them, then, after a separator, the rows of the game itself (menu.touch.rows)
const hasTouchControls = () => !!(sel('touchmode') || menu.touch?.rows);
function describeTouch(d) {
  const show = sel('touchmode');
  if (show) d.push(selectRow(show));
  const stick = sel('sticksens');                       // (input.js keeps it and touch.js uses it)
  if (stick) d.push(sliderRow(stick, 'Joystick sensitivity', 100));
  if (sel('osk')) d.push(selectRow(sel('osk')));
  if (menu.touch?.rows) { if (d.length > 1) d.push({ kind: 'sep' }); menu.touch.rows(d, ui); }
  return d;
}
function describeControls(d) {
  const steer = sel('control');
  if (steer) {
    const off = steer.disabled || [...steer.options].every((o) => o.disabled);
    d.push({ kind: 'go', label: labelOf(steer), value: off ? '—' : chosen(steer), disabled: off, help: helpOf(steer), act: () => { view = { label: labelOf(steer), select: steer, parent: view }; render(true); } });
  }
  if (hasMouseControls()) d.push(goRow('Mouse controls', 'mousecontrols', '', T.mouse));
  if (hasKeyboardControls()) d.push(goRow('Keyboard controls', 'keyboardcontrols', '', T.keyboard));
  const show = sel('touchmode');
  if (hasTouchControls()) d.push({ kind: 'go', label: 'Touch controls', value: show ? chosen(show) : '', help: menu.touch?.help || 'The joystick and buttons for phones and tablets: when they show, how sensitive the joystick is, and which on-screen keyboard comes up.', act: () => { view = { label: 'Touch controls', bind: 'touch', parent: view }; render(true); } });
  if (menu.gamepad?.rows) d.push(goRow('Gamepad controls', 'gamepadcontrols', '', menu.gamepad.help || T.gamepad));
  return d;
}
// whether Keyboard controls has anything in it: the keys of the game that can be remapped, and what the game adds (menu.keyboard.rows)
const hasKeyboardControls = () => gameKeysOn() || KEY_ACTIONS.length > 0 || !!menu.keyboard?.rows;
// the Keyboard controls list, inside Controls: the rows of the game itself first (its on-screen keyboard ...), and, after a separator, Redefine keyboard keys
function describeKeyboardControls(d) {
  menu.keyboard?.rows?.(d, ui);
  const redefine = [];
  if (gameKeysOn()) redefine.push({ kind: 'go', label: 'Redefine keyboard keys', help: 'Choose the keys of each action: two for most of them. A key does one thing, so a key that another action has is taken from it.', act: () => { view = { label: 'Redefine keyboard keys', bind: 'gamekeys', parent: view }; render(true); } });
  if (KEY_ACTIONS.length) redefine.push({ kind: 'go', label: 'Redefine keyboard keys', help: remap.keysHelp || 'Choose the key of each action.', act: () => { view = { label: 'Redefine keyboard keys', bind: 'keys', parent: view }; render(true); } });
  if (redefine.length) { if (d.length > 1) d.push({ kind: 'sep' }); d.push(...redefine); }
  return d;
}
// whether Mouse controls has anything in it: the buttons of the mouse that can be remapped, a click that captures it, the raw input of that capture, and what the game adds (menu.mouse.rows)
const hasMouseControls = () => !!((gameKeysOn() && gameKeys.mouse?.buttons.length) || MOUSE_BUTTONS.length || sel('b-autocapture') || core.rawInput || menu.mouse?.rows);
// the Mouse controls list, inside Controls: the rows of the game itself first (its sensitivity, its mouse filter ...), then how the mouse is read and captured (Raw input, Capture mouse on click), and,
// after a separator, what its buttons do
function describeMouseControls(d) {
  menu.mouse?.rows?.(d, ui);
  if (core.rawInput) d.push({ kind: 'toggle', label: 'Raw input', value: core.rawInput.get() ? 'On' : 'Off', help: T.rawInput, act: () => { core.rawInput.set(!core.rawInput.get()); render(); } });
  const grab = sel('b-autocapture');                    // (input.js keeps it: a click on the game captures the mouse)
  if (grab) d.push(toggleRow(grab, 'Capture mouse on click'));
  const redefine = [];
  if (gameKeysOn() && gameKeys.mouse?.buttons.length) redefine.push({ kind: 'go', label: 'Redefine mouse buttons', help: 'Choose what each button of the mouse, and the wheel, does.', act: () => { view = { label: 'Redefine mouse buttons', bind: 'gamemouse', parent: view }; render(true); } });
  if (MOUSE_BUTTONS.length) redefine.push({ kind: 'go', label: 'Redefine mouse buttons', help: remap.mouseHelp || 'Choose what the left, right and middle button of the mouse do.', act: () => { view = { label: 'Redefine mouse buttons', bind: 'mouse', parent: view }; render(true); } });
  if (redefine.length) { if (d.length > 1) d.push({ kind: 'sep' }); d.push(...redefine); }
  return d;
}

// the User Interface section: the FPS counter, the widescreen filler, the UI Scale of the bar and the menus, and whether the game bar stays visible
function describeInterface(d) {
  const fps = sel('fpsshow');
  if (fps) d.push(selectRow(fps));
  const wide = sel('b-wide');                           // the button of the bar: its bubble has the explanation
  if (wide) d.push({ kind: 'toggle', label: 'Widescreen filler', value: wide.getAttribute('aria-pressed') === 'true' ? 'On' : 'Off', help: wide.querySelector('.tip-help').textContent, disabled: wide.disabled, act: () => { wide.click(); render(); } });
  d.push({
    kind: 'range', label: 'UI Scale', min: UI_MIN, max: UI_MAX, step: UI_STEP, keyStep: UI_KEY_STEP, snap: snapUi, get: () => uiPct, set: setUi, reset: resetUi,
    help: 'How large the game bar, its bubbles and these menus are, from 75% to 400%; the slider sticks to the quarters (100, 125, 150 ...) when it comes near one. Until you choose, it follows the window: 100% at 640×400, more in a larger one. A size you choose is kept in this browser, and in Export data; double-click the slider to follow the window again.',
  });
  d.push({
    kind: 'toggle', label: 'Vertical volume slider', value: volVertical ? 'On' : 'Off',
    help: 'On: the volume slider of the bar stands upright, opening from the sound button (upwards; downwards with the bar at the top). Off: it opens lying down beside the button. Kept in this browser, and in Export data.',
    act: () => { volVertical = !volVertical; store.set(VOL_KEY, volVertical ? '1' : '0'); applyVolDirection(); render(); },
  });
  d.push(selectRow(posSelect));
  d.push({
    kind: 'toggle', label: 'Minimal game bar', value: barMini ? 'On' : 'Off',
    help: 'On: instead of the bar, a single icon (the Emupedia logo) shows in a corner, when the pointer comes near it; a click on it opens the bar where Bar position puts it. The bar stays while these settings are open. Kept in this browser, and in Export data.',
    act: () => { barMini = !barMini; barOpen = barMini; store.set(MINI_KEY, barMini ? '1' : '0'); applyMini(); show(); render(); },       // (open now, as the settings are on it: it closes once they are)
  });
  d.push(selectRow(cornerSelect));
  d.push({ kind: 'toggle', label: 'Keep game bar visible', value: pinned ? 'On' : 'Off', help: 'On (the default): the bar (or, minimal, its icon) stays over the picture, except while the mouse is captured. Off: it shows when the pointer is near its edge (or the icon\'s corner) and hides a few seconds later.', act: () => { pinned = !pinned; store.set(PIN_KEY, pinned ? 'pin' : 'auto'); applyPin(); render(); } });
  d.push({
    kind: 'toggle', label: 'Ask before closing the page', value: core.askLeave ? 'On' : 'Off',
    help: T.askLeave,
    act: () => { core.askLeave = !core.askLeave; store.set(LEAVE_KEY, core.askLeave ? '1' : '0'); render(); },
  });
  return d;
}
// the Sound section: the master volume, then what the game adds
function describeSound(d) {
  const vol = $('#volume'), snd = $('#b-sound');
  if (vol) {
    d.push({
      kind: 'range', cls: 'mix', label: 'Master', aria: 'Master volume', min: 0, max: 100, step: 1, dflt: 80, live: true, get: () => Number(vol.value), muted: !!snd && snd.getAttribute('aria-pressed') === 'false',
      set: (v) => { vol.value = String(v); vol.dispatchEvent(new Event('input', { bubbles: true })); },
      silent: () => !!snd && (snd.getAttribute('aria-pressed') === 'false' || Number(vol.value) === 0), onIcon: () => { if (snd) snd.click(); },
      help: 'How loud everything is, from 0 to 100% (double-click the slider to go back to 80%). At 0 the speaker is crossed out, and a click on the speaker switches the sound off and on (the sound button of the bar does the same). Kept in this browser, and in Export data.',
      ...menu.master,
    });
  }
  menu.sound?.(d, ui);
  return d;
}

function describeKeys(d) {
  if (!iniAvailable()) { d.push({ kind: 'note', info: true, label: 'The game has not started yet.' }); return d; }
  restartRows(d);
  if (capturing) d.push({ kind: 'note', info: !captureNote, label: captureNote || 'Press the key to use, or Esc to leave it as it is.' });
  for (const [key, name, def, help] of KEY_ACTIONS) {
    const listening = !!capturing && capturing.key === key;
    d.push({ kind: 'bind', label: name, value: listening ? 'Press a key…' : keyLabel(keyOf(key, def)), listening, help, act: () => startCapture(key) });
  }
  d.push({ kind: 'sep' });
  d.push({ kind: 'action', label: 'Reset the keys', help: T.resetKeys, act: resetKeys });
  return d;
}
// the keys of a game that has its own bindings: the actions in their groups, each in a row for every key it can have, and a row to give a slot no key while one is waited for
function describeGameKeys(d) {
  if (!gameKeysOn()) { d.push({ kind: 'note', info: true, label: 'The game has not started yet.' }); return d; }
  const by = keysByAction(gameKeys.read(), gameKeys.actions, gameKeys.label);
  if (capturing?.game) {
    d.push({ kind: 'note', info: !captureNote, label: captureNote || 'Press the key to use, or Esc to leave it as it is.' });
    d.push({ kind: 'action', label: 'Leave this key empty', help: 'The action has no key in this place.', act: clearGameKey });
  } else if (gameKeysNote) d.push({ kind: 'note', info: true, label: gameKeysNote });
  for (const { group, actions } of groupActions(gameKeys.actions)) {
    d.push({ kind: 'grp', label: group });
    for (const action of actions) {
      const have = by.get(action.id);
      // a row for every key it has, and an empty one to add another, except where the game keeps a single key an action (slots 1)
      for (let slot = 0, rows = gameKeys.slots === 1 ? Math.max(1, have.length) : Math.max(gameKeys.slots, have.length + 1); slot < rows; slot++) {
        const key = have[slot];
        const listening = capturing?.game?.action === action.id && capturing.game.slot === slot;
        d.push({
          kind: 'bind', icon: action.icon, label: slot ? `${action.label} (key ${slot + 1})` : action.label, value: listening ? 'Press a key…' : key === undefined ? '—' : gameKeys.label(key),
          listening, help: action.help || '', act: () => startGameCapture(action.id, slot),
        });
      }
    }
  }
  d.push({ kind: 'sep' });
  d.push({ kind: 'action', label: 'Reset the keys', help: 'Give every key the action it has in a new game.', act: resetGameKeys });
  return d;
}
// the mouse buttons of a game that has its own bindings: what each does, and a list of the actions to choose from
function describeGameMouse(d) {
  const bindings = gameKeys.read();
  for (const { key, label, icon } of gameKeys.mouse.buttons) {
    const command = bindings[key];
    d.push({
      kind: 'go', label, icon, value: command === undefined ? 'Nothing' : actionName(command),
      help: `What the ${label.toLowerCase()} does in the game.`,
      act: () => { view = { label, icon, parent: view, mouseChoice: key }; render(true); },
    });
  }
  return d;
}
function describeGameMouseChoice(d) {
  const key = view.mouseChoice, now = gameKeys.read()[key];
  const choose = (action) => { try { gameKeys.bind(key, action); } catch { /* the game cannot take it: the button keeps what it did */ } view = view.parent; render(true); };
  d.push({ kind: 'opt', label: 'Nothing', checked: now === undefined, help: 'The button does nothing in the game.', act: () => choose(null) });
  for (const { group, actions } of groupActions(gameKeys.actions)) {
    d.push({ kind: 'grp', label: group });
    for (const action of actions) d.push({ kind: 'opt', label: action.label, checked: now === action.id, help: action.help || '', act: () => choose(action.id) });
  }
  return d;
}
function describeMouse(d) {
  if (!iniAvailable()) { d.push({ kind: 'note', info: true, label: 'The game has not started yet.' }); return d; }
  restartRows(d);
  for (const [key, name, def] of MOUSE_BUTTONS) {
    const now = iniNumber(MOUSE_SECTION, key, def), action = MOUSE_ACTIONS.find((a) => a[0] === now);
    d.push({
      kind: 'go', label: name, value: action ? action[1] : `button ${now}`,
      help: `What the ${name.toLowerCase()} of the mouse does in the game. Only used when Steer with is Mouse.`,
      act: () => { view = { label: name, parent: view, choice: { key, def } }; render(true); },
    });
  }
  d.push({ kind: 'sep' });
  d.push({ kind: 'action', label: 'Reset the buttons', help: T.resetMouse, act: resetMouse });
  return d;
}
// a row that opens a list of choices that the game keeps itself (a cvar of its engine, which the settings model has no control for): { label, value (what the row shows), help, choices() }, where choices() answers
// the choices as they are now, each { label, help, checked, set() }. A choice is made at once and the list stays, with the mark moved, as the list of a dropdown does; the way back shows the new value, when the
// game draws the row again.
function choiceRow({ label, value, help, choices }) {
  return { kind: 'go', label, value, help, act: () => { view = { label, parent: view, options: choices }; render(true); } };
}
function describeOptions(d) {
  for (const choice of view.options()) d.push({ kind: 'opt', label: choice.label, checked: choice.checked, help: choice.help || '', act: () => { choice.set(); render(); } });
  return d;
}
function describeChoice(d) {
  const { key, def } = view.choice, now = iniNumber(MOUSE_SECTION, key, def);
  for (const [value, name, help] of MOUSE_ACTIONS) d.push({ kind: 'opt', label: name, checked: now === value, help, act: () => setMouse(key, value) });
  return d;
}

// ---- How to play: the keys and the mouse buttons as the game's INI file has them now, drawn with the keys of keys/ (see README.md); the game's own parts come from menu.howTo -------------------------
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// the file (keys/NAME.svg) that shows a key, by its KeyboardEvent.code: cap-files.js, the key pictures of the speedflips set under the names they have there; a key with none (the two tall
// Enters) is drawn as text on a key of the same look
// the key the game means by a scancode: the one that is not on the keypad, or on the right, when two share it (the arrows and the keypad are one key to the game)
function codeOfScan(sc) {
  const codes = Object.entries(SCANCODES).filter(([, v]) => v === sc).map(([c]) => c);
  return codes.find((c) => !/^Numpad/.test(c) && !/Right$/.test(c)) || codes.find((c) => !/^Numpad/.test(c)) || codes[0] || '';
}
const capCode = (code, name) => {
  const file = capFile(code);
  return file ? `<img class="cap" src="${asset(`keys/${file}.svg`)}" alt="${esc(name)}" title="${esc(name)}">` : `<span class="cap cap-text" title="${esc(name)}">${esc(name)}</span>`;
};
const capScan = (sc) => capCode(codeOfScan(sc), keyLabel(sc));
const capText = (name) => `<span class="cap cap-text" title="${esc(name)}">${esc(name)}</span>`;           // a key drawn as text, of the same look
// the colour of what a button does, the same for the key, the mouse button and the dot: 0 guns, 1 special weapon, 2 change weapon, 3 mega bomb
const dot = (a) => `<span class="dot${tint(a)}" aria-hidden="true"></span>`;
const keyRow = (caps, text, a) => `<li>${caps.startsWith('<span class="caps') ? caps : `<span class="caps">${caps}</span>`}<span class="what">${a === undefined ? '' : dot(a)}${text}</span></li>`;
const tint = (a) => (a === undefined ? '' : ` a${a}`);                 // (a button that does nothing has none: it is grey)
const mouseSvg = (acts) => `<svg class="mouse" viewBox="0 0 64 88" aria-hidden="true">`
  + '<rect class="mbody" x="4" y="4" width="56" height="80" rx="26"/>'
  + `<path class="mbtn${tint(acts[0])}" d="M4 30A26 26 0 0 1 30 4H31V40H4Z"/><path class="mbtn${tint(acts[1])}" d="M60 30A26 26 0 0 0 34 4H33V40H60Z"/>`
  + `<rect class="mbtn${tint(acts[2])}" x="28" y="14" width="8" height="18" rx="4"/><path class="mline" d="M4 40H60"/></svg>`;
function howToHtml() {
  const how = menu.howTo || {};
  const steering = sel('control') ? sel('control').value : '1';
  const steerWithMouse = steering === '1';
  const mouse = MOUSE_BUTTONS.map(([k, name, def]) => {
    const a = iniNumber(MOUSE_SECTION, k, def), act = MOUSE_ACTIONS.find((x) => x[0] === a);
    return { name, a, text: act ? act[1] : `Button ${a}` };
  });
  const tag = '<span class="tag">in use</span>';
  // what the game's parts are drawn with
  const kit = { key: keyOf, cap: capScan, capCode, capText, row: keyRow, steering, steerWithMouse };
  const mouseSec = mouse.length ? `<section class="how-sec"><h3>Mouse ${steerWithMouse ? tag : ''}</h3>`
    + `<div class="how-mouse">${mouseSvg(mouse.map((m) => m.a))}<ul class="how-list">${mouse.map((m) => `<li><b>${m.name}</b><span class="what">${dot(m.a)}${m.text}</span></li>`).join('')}</ul></div>`
    + `<p class="how-note">${steerWithMouse ? T.mouseSteers : T.mouseUnused}</p></section>` : '';
  const keyboardSec = how.keyboard ? `<section class="how-sec"><h3>Keyboard ${steering === '0' ? tag : ''}</h3><ul class="how-keys">${how.keyboard(kit)}</ul></section>` : '';
  const pageSec = '<section class="how-sec"><h3>This page</h3><ul class="how-keys compact">'
    + keyRow(`<span class="caps stack">${capCode('NumpadSubtract', 'Num −')}${capCode('NumpadAdd', 'Num +')}</span>`, 'Previous and next scaler')       // (the "-" over the tall "+", as on a number pad)
    + keyRow(capCode('NumLock', 'Num Lock'), 'Sub-pixel scroll on and off')
    + keyRow(`${capCode('NumpadDivide', 'Num /')}${capCode('NumpadMultiply', 'Num *')}`, 'Smaller and larger Scale')
    + keyRow([0, 1, 2, 3].map((n) => capCode(`Numpad${n}`, `Num ${n}`)).join(''), 'Canvas 2D, WebGL, WebGL 2 or WebGPU as the renderer')
    + `${keyRow(capCode('Escape', 'Esc'), 'Lets go of the mouse when it is captured (by a click on the game, or the Capture mouse button)')}</ul>`
    + `<p class="how-note">${barMini ? 'The Emupedia icon in its corner opens the game bar.' : pinned ? `The game bar stays along the ${barPos} edge of the picture.` : `The game bar comes when the pointer is near the ${barPos} edge of the picture.`} Keys and buttons are changed under Controls in the settings.</p></section>`;
  const touchSec = sel('touchmode') && sel('touchmode').value === 'off' ? '' : T.howtoTouch;
  const onTouch = matchMedia('(pointer: coarse)').matches;                  // (a phone or a tablet reads about its own controls first)
  return `<div class="how">${onTouch ? touchSec : ''}${steerWithMouse ? mouseSec + keyboardSec : keyboardSec + mouseSec}${how.middle?.(kit) || ''}${onTouch ? '' : touchSec}${how.more?.(kit) || ''}${pageSec}</div>`;
}

// How to play of a game that keeps its own key bindings (its keys provider, gamekeys.js): the keys as they are bound now, a section for each group of its actions, drawn with the key
// pictures where the game gives the code of a key and as text where not; then the mouse buttons that do something, what the game has to say (menu.howTo.more) and this page
function howToGameKeysHtml() {
  const bindings = gameKeys.read(), actions = gameKeys.actions;
  const mouseButtons = gameKeys.mouse?.buttons ?? [], mouseKeys = new Set(mouseButtons.map((b) => b.key));
  const cap = (key) => {
    const code = gameKeys.code?.(key) || '';
    return code ? capCode(code, gameKeys.label(key)) : capText(gameKeys.label(key));
  };
  const keysOf = keysByAction(bindings, actions, gameKeys.label);
  const keyboardKeys = (id) => (keysOf.get(id) || []).filter((key) => !mouseKeys.has(key));
  // what a part of the game draws itself (menu.howTo.keyboard: the keys of the movement as the clusters of a keyboard, and keys side by side) is not listed again below: a pair of an action and a key that it drew is left out
  const drawn = new Set();
  const draw = ([id, key]) => { drawn.add(`${id}\n${key}`); return cap(key); };
  const cluster = ({ up, down, left, right }) => {
    const at = (entry) => (entry ? draw(entry) : '<span></span>');                 // (a place with no key is blank, so that the others keep theirs)
    return `<span class="caps arrows"><span></span>${at(up)}<span></span>${at(left)}${at(down)}${at(right)}</span>`;
  };
  // some keys of the game's own choice, side by side (a pair that is not a cluster: the keys that turn), as [action, key] or nothing for a place with none
  const caps = (entries) => entries.filter(Boolean).map(draw).join('');
  const keyboardRows = menu.howTo?.keyboard?.({ keysOf: keyboardKeys, cluster, caps, capCode, capText, row: keyRow, label: gameKeys.label }) || '';
  const keyboardSec = keyboardRows ? `<section class="how-sec"><h3>Keyboard</h3><ul class="how-keys">${keyboardRows}</ul></section>` : '';
  const sections = groupActions(actions).map(({ group, actions: inGroup }) => {
    const rows = inGroup
      .map((action) => ({ action, keys: keyboardKeys(action.id).filter((key) => !drawn.has(`${action.id}\n${key}`)) }))
      .filter(({ keys }) => keys.length)
      .map(({ action, keys }) => keyRow(keys.map(cap).join(''), esc(action.label)));
    return rows.length ? `<section class="how-sec"><h3>${esc(group)}</h3><ul class="how-keys">${rows.join('')}</ul></section>` : '';
  }).join('');
  const labelOf = new Map(actions.map((a) => [a.id, a.label]));
  // the mouse as Raptor's page shows it: a picture of the mouse with its buttons in the colour of what they do, and a list of the buttons that do something, each with the same coloured dot.
  // A colour goes to an action, the first four in the order of the buttons (more would repeat them: the list has the names)
  const buttons = mouseButtons.filter((b) => labelOf.has(bindings[b.key]));
  const colours = [...new Set(buttons.map((b) => bindings[b.key]))];
  const tintOf = (key) => (labelOf.has(bindings[key]) ? colours.indexOf(bindings[key]) % 4 : undefined);
  // which of the picture's three buttons (left, right, middle) a button of the game paints: its `paints` (left, right, middle or wheel), or by Half-Life's names for the ones that give none.  The wheel paints the
  // middle place when the middle button does nothing itself.
  const PAINTS = { MOUSE1: 'left', MOUSE2: 'right', MOUSE3: 'middle', MWHEELUP: 'wheel', MWHEELDOWN: 'wheel' };
  const paintedBy = (place) => { const b = mouseButtons.find((x) => (x.paints ?? PAINTS[x.key]) === place && tintOf(x.key) !== undefined); return b ? tintOf(b.key) : undefined; };
  // A game whose mouse buttons cannot be changed gives what the left, right and middle one do instead (menu.howTo.mouse: a text each, or nothing), drawn the same way
  const fixed = mouseButtons.length ? [] : menu.howTo?.mouse ?? [];
  const listed = mouseButtons.length
    ? buttons.map((b) => ({ name: b.label, tint: tintOf(b.key), what: labelOf.get(bindings[b.key]) }))
    : ['Left button', 'Right button', 'Middle button'].map((name, i) => ({ name, tint: i, what: fixed[i] })).filter((b) => b.what);
  const painted = mouseButtons.length ? [paintedBy('left'), paintedBy('right'), paintedBy('middle') ?? paintedBy('wheel')] : [0, 1, 2].map((i) => (fixed[i] ? i : undefined));
  const mouseSec = listed.length
    ? `<section class="how-sec"><h3>Mouse</h3><div class="how-mouse">${mouseSvg(painted)}`
      + `<ul class="how-list">${listed.map((b) => `<li><b>${esc(b.name)}</b><span class="what">${dot(b.tint)}${esc(b.what)}</span></li>`).join('')}</ul></div>`
      + `${menu.howTo?.mouseNote ? `<p class="how-note">${menu.howTo.mouseNote}</p>` : ''}</section>` : '';
  const kit = { capCode, capText, row: keyRow, touchOff: sel('touchmode')?.value === 'off' };
  const barLine = barMini ? 'The Emupedia icon in its corner opens the game bar.' : pinned ? `The game bar stays along the ${barPos} edge of the picture.` : `The game bar comes when the pointer is near the ${barPos} edge of the picture.`;
  const leaveLine = core.askLeave ? ' Closing or reloading the page (Ctrl+W, F5, the cross of the tab) asks first; in fullscreen Ctrl+W does nothing.' : '';
  const pageSec = `<section class="how-sec"><h3>This page</h3><ul class="how-keys compact">${keyRow(capCode('F11', 'F11'), 'Fullscreen (or the button of the game bar)')}</ul>`
    + `<p class="how-note">${barLine} Keys and buttons are changed under Controls in the settings.${leaveLine}</p></section>`;
  // (the game's bindings are known once its engine runs: before that the page says so, and the lists below are what there is)
  const waiting = gameKeysOn() ? '' : '<p class="how-note">The game has not started yet: the keys it uses are listed here once it runs.</p>';
  return `<div class="how">${waiting}${mouseSec}${keyboardSec}${sections}${menu.howTo?.more?.(kit) || ''}${pageSec}</div>`;
}

// the text of one block of #help-about (data-about: game or emupedia: the logo, the name and the description); the game may change its own first
const aboutHtml = (block) => {
  const copy = $(`#help-about [data-about="${block}"]`).cloneNode(true);
  about.prepare?.(copy);
  const link = copy.querySelector('a[href^="https://emupedia."]');                 // the site that shows this page, as the logo of the bar opens it
  if (link) { const at = emupediaSite(); link.href = at.url; link.textContent = at.domain; }
  return copy.outerHTML;                               // (with the block itself: its class styles the name and the logo)
};

// the Video row of a game with its own canvas (no scaler to show, as Raptor's row does): its screen effect when there is one, and its Scale (1x, 0.5x, ...) when it can take one
function canvasVideoValue() {
  const effect = sel('effect'), size = sel('picturesize'), scaler = sel('scaling');
  return [effect && effect.value !== 'off' ? chosen(effect) : '', scaler && scaler.value !== 'pixel' ? chosen(scaler) : '', size ? chosen(size) : ''].filter(Boolean).join(', ');
}

function describe() {
  const d = [];
  if (view) {
    d.push({ kind: 'back', label: view.label, icon: view.icon, act: () => { stopCapture(); gameKeysNote = ''; view = view.parent || null; render(true); } });
    if (view.html !== undefined) { d.push({ kind: 'text', html: view.html }); return d; }
    if (view.bind === 'video') return describeVideo(d);
    if (view.bind === 'effects') return describeEffects(d);
    if (view.bind === 'about') return describeAbout(d);
    if (view.bind === 'aboutblock') { d.push({ kind: 'text', html: aboutHtml(view.block) }); return d; }
    if (view.bind === 'howto') { d.push({ kind: 'text', html: gameKeys && !KEY_ACTIONS.length && !MOUSE_BUTTONS.length ? howToGameKeysHtml() : howToHtml() }); return d; }
    if (view.bind === 'controls') return describeControls(d);
    if (view.bind === 'interface') return describeInterface(d);
    if (view.bind === 'sound') return describeSound(d);
    if (view.bind === 'touch') return describeTouch(d);
    if (view.bind === 'keys') return describeKeys(d);
    if (view.bind === 'gamekeys') return describeGameKeys(d);
    if (view.bind === 'gamemouse') return describeGameMouse(d);
    if (view.mouseChoice !== undefined) return describeGameMouseChoice(d);
    if (view.bind === 'mousecontrols') return describeMouseControls(d);
    if (view.bind === 'keyboardcontrols') return describeKeyboardControls(d);
    if (view.bind === 'gamepadcontrols') return menu.gamepad.rows(d, ui);
    if (view.bind === 'mouse') return describeMouse(d);
    if (view.bind === 'game') return menu.game.rows(d, ui);
    if (view.bind) return menu.views[view.bind](d, ui);
    if (view.options) return describeOptions(d);
    if (view.choice) return describeChoice(d);
    const select = view.select;
    if (select.id === 'control' && armed.startsWith('control:')) {
      const want = [...select.options].find((o) => o.value === armed.slice(8));
      d.push({ kind: 'note', label: T.steerArmed(want ? textOf(want) : 'it') });
    }
    // (only a game whose own choice is neither keyboard nor mouse restarts to steer another way; between those two it changes as it runs)
    const restarts = (value) => select.id === 'control' && value !== 'joystick' && !['0', '1'].includes(select.dataset.game);
    const add = (opt) => opt.hidden || d.push(menu.option?.(select, opt, ui) || {
      kind: 'opt', label: textOf(opt), checked: select.value === opt.value, disabled: opt.disabled, help: opt.dataset.help || '',
      act: () => {
        if (select.value !== opt.value && restarts(opt.value) && armed !== `control:${opt.value}`) { arm(`control:${opt.value}`); return; }     // (the game restarts: ask first)
        armed = '';
        select.value = opt.value; select.dispatchEvent(new Event('change', { bubbles: true })); render();
      },
    });
    // An <optgroup data-family> is a family of choices: one row that shows the chosen one when it is in it and opens a list of its own choices (view.family), with the
    // family's name for the way back.  A data-heading is a heading over it.  The other groups are headings over their choices, as ever.
    const family = view.family || null;
    for (const child of family ? [family] : select.children) {
      if (child.tagName !== 'OPTGROUP') { add(child); continue; }
      if (family) { for (const opt of child.children) add(opt); settingsRows(child.dataset.settings, d); continue; }
      if (child.dataset.family !== undefined) {
        const opts = [...child.children], now = opts.find((o) => o.value === select.value);
        if (child.dataset.heading) d.push({ kind: 'grp', label: child.dataset.heading });
        d.push({
          kind: 'go', family: true, label: child.label, value: now ? textOf(now) : '', current: !!now, help: child.dataset.help || '', disabled: opts.every((o) => o.disabled || o.hidden),
          act: () => { view = { label: child.label, select, family: child, parent: view }; render(true); },
        });
      } else {
        d.push({ kind: 'grp', label: child.label });
        for (const opt of child.children) add(opt);
      }
    }
    menu.after?.(select, d, ui);
    return d;
  }
  if (document.body.dataset.storage === 'problem') d.push({ kind: 'note', label: $('#help-storage').textContent });
  // (a section is listed when the game has something in it: a game with its own canvas has no scaler, no steering and no keys of an INI file to show)
  const hasVideo = ['scaling', 'renderer', 'effect', 'scan', 'brightness', 'picturesize'].some((name) => sel(name));
  const hasControls = ['control', 'touchmode', 'b-autocapture'].some((name) => sel(name)) || KEY_ACTIONS.length || MOUSE_BUTTONS.length || gameKeysOn() || hasMouseControls() || hasKeyboardControls() || hasTouchControls() || !!menu.gamepad?.rows;
  for (const section of SECTIONS) {
    if (section === 'video') {
      if (!hasVideo) continue;
      const scaler = sel('scaling');
      d.push(goRow('Video', 'video', scaler && !sel('picturesize') ? chosen(scaler) : canvasVideoValue(), T.video));      // (a game with its own canvas has a Scaler too, but says its picture)
    } else if (section === 'controls') {
      if (!hasControls) continue;
      const steer = sel('control');
      d.push(goRow('Controls', 'controls', steer ? chosen(steer) : '', T.controls));
    } else if (section === 'game') {
      if (menu.game) d.push(goRow('Game', 'game', menu.game.value?.(ui) ?? '', menu.game.help));
    } else if (section === 'interface') {
      d.push(goRow('User Interface', 'interface', `${uiPct}%`, T.interface));
    } else {
      d.push(goRow('Sound', 'sound', menu.soundValue?.(ui) ?? '', T.sound));
    }
  }
  menu.top?.(d, ui);
  d.push({ kind: 'sep' });
  if (KEY_ACTIONS.length || MOUSE_BUTTONS.length || menu.howTo || gameKeysOn()) d.push({ kind: 'go', label: 'How to play', help: T.howto, act: () => { view = { label: 'How to play', bind: 'howto' }; render(true); } });
  d.push({ kind: 'go', label: 'About', help: T.about, act: () => { view = { label: 'About', bind: 'about' }; render(true); } });
  return d;
}


// ---- icons of the rows: line drawings on a 24 by 24 grid, drawn in the colour of the text (style.css gives them their size and weight) --------------------------------
const ICON = {
  video: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  sound: '<path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>',
  gamepad: '<rect x="2.5" y="7" width="19" height="10" rx="5"/><path d="M7 10v4M5 12h4M16 11h.01M18 13h.01"/>',
  // the plane of the first game that had an icon of its own: not the Game row's (that is the invader), but an icon that Raptor names for its About row (menu.icons)
  jet: '<path d="M12 2.5l1.8 6.5 7.2 4.5v2L13.8 13l-.5 4.5 2.2 1.7V21L12 20l-3.5 1v-1.8l2.2-1.7-.5-4.5L3 15.5v-2L10.2 9 12 2.5z"/>',
  talon: '<path d="M12 2l3.1 7.3 4.4 7.2v1.3l-1.5 1.6L13.9 22h-3.8L6 19.4l-1.5-1.6v-1.3l4.4-7.2L12 2z"/>',       // (Tyrian's own, for its About row and so for Game: the outline of the USP Talon, traced from the upgrade screen's picture of it)
  invader: '<path fill="currentColor" stroke="none" d="M5.35 4.4h1.9v1.9h-1.9zM16.75 4.4h1.9v1.9h-1.9zM7.25 6.3h1.9v1.9h-1.9zM14.85 6.3h1.9v1.9h-1.9zM5.35 8.2h13.3v1.9h-13.3zM3.45 10.1h3.8v1.9h-3.8zM9.15 10.1h5.7v1.9h-5.7zM16.75 10.1h3.8v1.9h-3.8zM1.55 12h20.9v1.9h-20.9zM1.55 13.9h1.9v1.9h-1.9zM5.35 13.9h13.3v1.9h-13.3zM20.55 13.9h1.9v1.9h-1.9zM1.55 15.8h1.9v1.9h-1.9zM5.35 15.8h1.9v1.9h-1.9zM16.75 15.8h1.9v1.9h-1.9zM20.55 15.8h1.9v1.9h-1.9zM7.25 17.7h3.8v1.9h-3.8zM12.95 17.7h3.8v1.9h-3.8z"/>',       // (the Game section: the pixel invader, the usual picture of a video game: any game's, as the shell is for every game)
  sliders: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/>',
  sparkles: '<path d="M10 3l1.8 5.2L17 10l-5.2 1.8L10 17l-1.8-5.2L3 10l5.2-1.8L10 3z"/><path d="M19 15v5M16.5 17.5h5"/>',
  egg: '<path d="M12 3c-3.5 0-6 5-6 9a6 6 0 0 0 12 0c0-4-2.5-9-6-9z"/><path d="M8.5 13.5l2-1.5 2 1.5 2-1.5"/>',
  save: '<path d="M5 4h11l3 3v13H5V4z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>',
  delta: '<path d="M12 4l9 16H3L12 4z"/>',
  layers: '<path d="M12 4l9 4.5-9 4.5-9-4.5L12 4z"/><path d="M3 12.5L12 17l9-4.5M3 16.5L12 21l9-4.5"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z"/>',
  bolt: '<path d="M13 2L5 14h6l-1 8 8-12h-6l1-8z"/>',
  cake: '<rect x="4" y="12" width="16" height="8" rx="1.5"/><path d="M4 16c3 2 5-2 8 0s5 2 8 0M12 12V9M12 6c-1 .8-1 1.7 0 2.5 1-.8 1-1.7 0-2.5"/>',
  ghost: '<path d="M5 20V11a7 7 0 0 1 14 0v9l-3-2-2 2-2-2-2 2-2-2-3 2z"/><path d="M9.5 11h.01M14.5 11h.01"/>',
  tree: '<path d="M12 7l-4 4.5h2.2L6.5 15.5H9L4.5 20h15L15 15.5h2.5l-3.7-4H16L12 7zM12 20v2.8"/><path d="M12 1.2l.8 1.6 1.8.3-1.3 1.2.3 1.8-1.6-.9-1.6.9.3-1.8-1.3-1.2 1.8-.3z" fill="currentColor" stroke-width="1"/>',       // (a Christmas tree with its star)
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
  note: '<path d="M9 18V6l10-2v12"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="16" r="2"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>',
  download: '<path d="M12 4v11M7 11l5 5 5-5M4 20h16"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
  steer: '<path d="M12 3l7 17-7-4-7 4 7-17z"/>',
  keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
  mouse: '<rect x="6" y="3" width="12" height="18" rx="6"/><path d="M12 3v7M6 10h12"/>',
  mouseL: '<rect x="6" y="3" width="12" height="18" rx="6"/><path d="M12 3v7M6 10h12"/><path d="M6 10a6 6 0 0 1 6-7v7H6z" fill="currentColor"/>',
  mouseR: '<rect x="6" y="3" width="12" height="18" rx="6"/><path d="M12 3v7M6 10h12"/><path d="M18 10a6 6 0 0 0-6-7v7h6z" fill="currentColor"/>',
  mouseM: '<rect x="6" y="3" width="12" height="18" rx="6"/><path d="M6 10h12M12 5.5v3.5"/>',
  gauge: '<path d="M4 17a8 8 0 1 1 16 0"/><path d="M12 17l4-6"/>',
  wide: '<rect x="2" y="5.5" width="20" height="13" rx="2"/><path d="M6.5 12h11M9 9.5L6.5 12 9 14.5M15 9.5l2.5 2.5-2.5 2.5"/>',       // (Widescreen filler: the drawing of its button of the bar, dom.js; the rows that have a button have its drawing, the stage check compares them)
  capture: '<rect x="6" y="2.5" width="12" height="19" rx="6"/><path d="M12 2.5v7.5M6 10h12"/>',       // (Capture mouse on click: the drawing of the Capture mouse button of the bar)
  expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  pin: '<path d="M9 4h6l-1 6 3 3H7l3-3-1-6zM12 13v7"/>',
  chip: '<rect x="6" y="6" width="12" height="12" rx="1.5"/><path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3"/>',
  stopwatch: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/>',
  ratio: '<rect x="3.5" y="5" width="17" height="14" rx="1.5"/><path d="M7.5 9H11M7.5 9v3.5M16.5 15H13M16.5 15v-3.5"/>',       // (Aspect ratio: the drawing of its button of the bar)
  zoom: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l5 5M11 8v6M8 11h6"/>',
  grid: '<rect x="4" y="4" width="6" height="6"/><rect x="14" y="4" width="6" height="6"/><rect x="4" y="14" width="6" height="6"/><rect x="14" y="14" width="6" height="6"/>',
  lines: '<path d="M3 6h18M3 10h18M3 14h18M3 18h18"/>',
  effects: '<rect x="3" y="5" width="18" height="13" rx="3"/><path d="M9 21.5h6M12 18v3.5M9 9.5l1 2 2 1-2 1-1 2-1-2-2-1 2-1z"/><path d="M15.5 8.5v2M14.5 9.5h2"/>',
  ffwd: '<path d="M4 6l8 6-8 6V6zM12 6l8 6-8 6V6z"/>',
  vmove: '<path d="M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4"/>',
  book: '<path d="M4 5.5C6.5 4 9.5 4 12 5.5c2.5-1.5 5.5-1.5 8 0V19c-2.5-1.5-5.5-1.5-8 0-2.5-1.5-5.5-1.5-8 0V5.5z"/><path d="M12 5.5V19"/>',
  emupedia: '<g stroke-width="0.85"><path d="M6.4 11L8.7 12.4L8.4 13.2L15.6 13.2L15.3 12.4L17.6 11L18.3 12.4L20.3 13.6L18.9 15.3L8.2 15.3L8.7 16.6L6.1 18.2L5.7 17.8L5 17.6L5.6 16.4L5 15.2L3.7 13.5L5.7 12.4z"/><path d="M8.8 16.8L10 17.8L10.8 18.2L11.9 18.4L11.9 20.8L9.7 22.5L8.6 20L7.9 19.4L6.4 19.7L6.4 18.9L6.3 18.4z"/><path d="M15.1 16.8L17.7 18.4L17.5 19L17.6 19.7L16.1 19.4L15.3 20L14.3 22.6L12.1 20.8L12.1 18.4L13 18.3L13.9 17.9z"/><path d="M10.7 7.5L11.4 8L11.9 8.1L11.9 10.7L10.8 10.8L10 11.2L8.9 12.3L6.3 10.7L6.3 8.3L8.8 8.9L10 8.5z"/><path d="M13.2 7.5L14 8.5L15.2 8.9L17.7 8.3L17.7 10.7L15.2 12.3L13.9 11.1L13 10.7L12.1 10.7L12.1 8.1L12.9 7.9z"/><path d="M15.6 15.9L18.6 15.9L18.4 16.5L19 17.6L18.5 17.7L17.8 18.2L15.3 16.6z"/><circle cx="4.8" cy="19.2" r="1.4"/><circle cx="12" cy="6.4" r="1.4"/><circle cx="19.1" cy="19.2" r="1.4"/><path d="M12 1.4L13.1 5.3L12.4 4.9L11.7 4.8L10.8 5.3z"/><path d="M3.2 19.2L3.5 20.2L3.9 20.6L4.6 20.9L1 22.2z"/><path d="M20.8 19.2L23 22.2L19.4 20.9L20.4 20.3z"/></g>',       // (the pieces of the Emupedia logo of web/emupedia-logo.svg, traced from the picture that the browser draws of it: every piece an outline, the six plates of the ring, the three orbs and the three points, like the other drawings)
  halo: '<path d="M3 8.1L5.4 4.3L9.9 2.5L14.2 2L16.7 2.7L19.2 5.3L20.4 7.1L20.7 9.3L20.4 11.8L20.7 13.3L20 15.8L17.9 19.8L16.7 21.1L13 22L10.8 22L8 21.3L6.7 20.1L5.8 17.6L4.6 14.6L4.6 11.8L4.8 9.5z"/><path d="M5.3 9.9L7.7 8.8L18.6 8.5L19.2 9.5L18.8 12.1L17.4 14.6L13 16.4L7.7 15.5L5.9 13.3z"/><path d="M3 8.1L5.9 6.6L10.5 8.3M11.6 8.3L20.4 7.1"/><path d="M14.2 18.6H16.4M14.4 19.6H16.2M7.4 18.6H8.8M7.6 19.6H8.9"/>',       // (Master Chief's helmet, as a line drawing of the icon of Halo: Combat Evolved: the shell, the visor, the brow and the vents of the chin, on the 24 grid)
  volume: '<path d="M4 9.5v5h4l5 4v-13l-5 4H4z"/><path d="M16.5 9a4.2 4.2 0 0 1 0 6M19 6.2a8 8 0 0 1 0 11.6"/>',     // (the drawings of the sound button of the bar: speaker with waves, and crossed out)
  mute: '<path d="M4 9.5v5h4l5 4v-13l-5 4H4z"/><path d="M16.5 9.5l5 5M21.5 9.5l-5 5"/>',
  voice: '<path d="M4 5.5h16v11h-8.5L7 20.5v-4H4z"/><path d="M8.5 9.5v3M12 8v6M15.5 9.5v3"/>',       // (a speech bubble with the bars of a voice: Suit voice, the HEV suit's)
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  left: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  right: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  target: '<circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>',
  rocket: '<path d="M14.5 4.5c3.3-.8 5-.5 5-.5s.3 1.7-.5 5L13.5 14.5l-4-4 5-6z"/><path d="M9.5 14.5L6 18M6.5 11l-2.5 1.5M12.5 17.5L11 20"/><circle cx="15.5" cy="8.5" r="1.2"/>',
  repeat: '<path d="M17 3l4 4-4 4M21 7H8a4 4 0 0 0-4 4M7 21l-4-4 4-4M3 17h13a4 4 0 0 0 4-4"/>',
  bomb: '<circle cx="10.5" cy="14" r="6.5"/><path d="M15 9.5c1-1.2 1.3-2.5 3-3M19.5 3.5l-1 2M21 6.5l-2-.5M17 3.5l.5 2"/>',
  reset: '<path d="M4 4v6h6M4.5 13a8 8 0 1 0 2-7.5L4 10"/>',
  tag: '<path d="M3 12V4h8l10 10-8 8L3 12z"/><circle cx="7.5" cy="8.5" r="1.2"/>',
  minibar: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><rect x="6" y="13" width="4" height="4" rx="1"/>',
  corner: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/><rect x="5.5" y="14.5" width="4" height="4" rx="1"/>',
  dock: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M3 15.5h18M7 18h.01M11 18h.01"/>',
  joystick: '<circle cx="12" cy="6" r="3.5"/><path d="M12 9.5V16"/><rect x="4" y="16" width="16" height="4.5" rx="2"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/>',
  contrast: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor"/>',
  image: '<rect x="3" y="4.5" width="18" height="15" rx="2"/><circle cx="8.5" cy="9.5" r="1.7"/><path d="M4 17.5l5-5 3.5 3.5 3-3 5 5"/>',
  type: '<path d="M5 8V5h14v3M12 5v14M9 19h6"/>',
  list: '<path d="M9 6.5h11M9 12h11M9 17.5h11M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01"/>',
  hand: '<path d="M8 13V6a1.5 1.5 0 0 1 3 0v5.5M11 11V4.5a1.5 1.5 0 0 1 3 0V11M14 11.5V6a1.5 1.5 0 0 1 3 0v8.5c0 3.9-2.6 6.5-6 6.5-2.6 0-4.4-1.2-5.8-3.6L3.4 14a1.5 1.5 0 0 1 2.5-1.6L8 14.5V13"/>',
  power: '<path d="M12 3v9M6.8 6.8a8 8 0 1 0 10.4 0"/>',
  brush: '<path d="M20.5 3.5c-3.8 1.3-7.8 4.8-10 8.5l1.5 1.5c3.7-2.2 7.2-6.2 8.5-10z"/><path d="M10.3 12.4c-2.3.1-3.8 1.6-3.8 3.9 0 1.7-1.2 2.9-3 3.2 1 1 2.4 1.5 3.9 1.5 2.8 0 4.7-2 4.5-4.7"/>',
  lambda: '<path d="M6.9 2.5V5.5H9.4L10.4 8.7 2.8 20.5H6.6L12 12.5 15.6 21.5 21.2 19.7 20.3 17 17.7 17.8 11.6 2.5z"/>',       // (the outline of the lambda of Orange_lambda.svg on Wikimedia Commons, as a line drawing)
  quake: '<path stroke-width="0.8" d="M15.4 1L17.6 2.3L19.1 4.1L19.9 5.9L20.3 9L19.9 9.6L20.1 9.8L19.4 11.7L17.7 13.9L17.4 14L17.4 13.5L17 14.6L13.8 16L13.8 18.3L13 22.9L12.3 18.1L12.3 16.2L11.7 16.1L11.7 18.7L11 23L10.2 18.4L10.2 17.7L10.4 17.7L10.1 15.9L6.9 14.4L6.7 13.5L6.2 13.7L4.9 12.2L4.6 11.6L4.9 11.3L4.3 11.1L4 10.2L3.7 7.9L3.9 6.8L4.7 4.6L5.9 2.8L7.7 1.4L8.8 1.1L7 2.4L5.8 3.9L5.1 5.7L5 8.4L4.6 8.7L5.2 8.8L5.9 10.8L6.8 12L8.3 13.4L9.6 13.7L9.7 14.2L10.2 13.9L10.4 13.5L10.2 11.9L10 11.1L9.2 10.9L9.2 10.6L14.9 10.7L13.9 11.4L13.8 13.9L15.1 13.4L16.7 12.4L18.3 10.7L19.1 7.4L19.4 7.2L19.1 7.2L18.7 4.5L18.1 3.7L17.1 2.5L15.3 1.2zM11.9 11.2L11.6 14L12.3 14L12.3 11.8z"/>',       // (the outline of the logo of Quake II, traced from its Quake2.svg: wasm/tools/outline-icon.mjs of emupedia-game-quake2 draws it, as a line drawing, for its About row and so for Game)
};
// which icon goes with which row, by its label (a row can also name its own with `icon`; the game adds its own labels in menu.icons); the rows of a choice
// (a tick), the lists of pilots and the texts have none
const ICON_OF = {
  'Video': 'video', 'Sound': 'sound', 'Controls': 'gamepad', 'Game': 'invader', 'User Interface': 'sliders', 'About': 'info',
  'Renderer': 'chip', 'Frame rate': 'stopwatch', 'Aspect ratio': 'ratio', 'Scale': 'zoom', 'Scaler': 'grid', 'Scanlines': 'lines', 'Effects': 'effects', 'Screen effect': 'effects', 'Brightness': 'sun', 'Gamma': 'contrast', 'Sub-pixel scroll': 'vmove',
  'Master': 'volume', 'Vertical volume slider': 'vmove',
  'Steer with': 'steer', 'Touch controls': 'joystick', 'Show controls': 'eye', 'Joystick sensitivity': 'gauge', 'Redefine keyboard keys': 'keyboard', 'Redefine mouse buttons': 'mouse', 'Mouse controls': 'mouse', 'Keyboard controls': 'keyboard', 'Gamepad controls': 'gamepad', 'Raw input': 'bolt', 'Left button': 'mouseL', 'Right button': 'mouseR', 'Middle button': 'mouseM',
  'Reset the keys': 'reset', 'Reset the buttons': 'reset', 'Leave this key empty': 'trash', 'Slopes': 'delta', 'Line width': 'lines', 'Highest colour': 'contrast', 'Restart the game': 'reset',
  'Saved Data': 'save', 'Export data': 'download', 'Import data…': 'upload', 'Forget data': 'trash',
  'FPS counter': 'gauge', 'Performance mode': 'gauge', 'Widescreen filler': 'wide', 'Capture mouse on click': 'capture', 'UI Scale': 'expand', 'Bar position': 'dock', 'Minimal game bar': 'minibar', 'Minimal bar corner': 'corner', 'Keep game bar visible': 'pin', 'Ask before closing the page': 'shield', 'On-screen keyboard': 'keyboard',
  'About Emupedia': 'emupedia', 'How to play': 'book',
  ...menu.icons,
};
// The Game section has the icon of the game's own About row when the game names one (menu.icons: Half-Life's lambda, Raptor's plane), and the generic one, the invader, only for a game that
// names none (or one that is not in the table). A game that names an icon for Game itself has that.
const aboutIcon = about.label && menu.icons?.[about.label];
if (!menu.icons?.Game && aboutIcon && ICON[aboutIcon]) ICON_OF.Game = aboutIcon;
function iconNode(item) {
  if (item.kind === 'opt' || item.kind === 'info') return null;
  const name = item.icon || ICON_OF[item.label];
  if (!name || !ICON[name]) return null;
  const span = document.createElement('span');
  span.className = 'ico';
  span.setAttribute('aria-hidden', 'true');
  span.innerHTML = `<svg viewBox="0 0 24 24">${ICON[name]}</svg>`;
  return span;
}

function node(item) {
  if (item.kind === 'sep') { const s = document.createElement('div'); s.className = 'sep'; s.setAttribute('role', 'separator'); return s; }
  if (item.kind === 'grp') { const g = document.createElement('div'); g.className = 'grp'; g.setAttribute('role', 'presentation'); g.textContent = item.label; return g; }
  if (item.kind === 'note') { const n = document.createElement('div'); n.className = item.info ? 'note' : 'note warn'; n.setAttribute('role', 'note'); n.textContent = item.label; return n; }
  if (item.kind === 'info') {
    const r = document.createElement('div');
    r.className = 'pinfo';
    r.setAttribute('role', 'listitem');
    if (item.help) { r.dataset.help = item.help; r.dataset.tip = item.label; }
    const l = document.createElement('span'); l.className = 'rl'; l.textContent = item.label; r.appendChild(l);
    const v = document.createElement('span'); v.className = 'rv'; v.textContent = item.value || ''; r.appendChild(v);
    return r;
  }
  if (item.kind === 'text') { const t = document.createElement('div'); t.className = 'ptext'; t.innerHTML = item.html; return t; }   // (the page's own markup, from index.html)
  if (item.kind === 'colour') {                                     // a colour of the settings model: the browser's own picker, in the row
    const row = document.createElement('div'), label = document.createElement('span'), value = document.createElement('span'), input = document.createElement('input');
    row.className = 'prange pcolour';
    row.setAttribute('role', 'group');
    if (item.help) { row.dataset.help = item.help; row.dataset.tip = item.label; }
    label.className = 'rl'; label.textContent = item.label;
    value.className = 'rv'; value.textContent = item.get();
    input.type = 'color'; input.value = item.get();
    input.setAttribute('aria-label', item.label);
    input.addEventListener('input', () => { value.textContent = input.value; item.set(input.value); });
    const drawn = iconNode(item);
    if (drawn) row.append(drawn);
    row.append(label, input, value);
    return row;
  }
  if (item.kind === 'range') {
    const row = document.createElement('div'), label = document.createElement('span'), value = document.createElement('span'), input = document.createElement('input');
    row.className = item.cls ? `prange ${item.cls}` : 'prange';
    row.setAttribute('role', 'group');
    if (item.help) { row.dataset.help = item.help; row.dataset.tip = item.label; }
    label.className = 'rl';
    label.textContent = item.label;
    value.className = 'rv';
    input.type = 'range';
    input.min = item.min; input.max = item.max; input.step = item.step;
    watchRange(input);
    input.setAttribute('aria-label', item.aria || item.label);
    const text = (v) => (item.fmt ? item.fmt(v) : `${v}%`);
    const show = (v) => { input.value = v; value.textContent = text(v); input.setAttribute('aria-valuetext', text(v)); };
    show(item.get());
    // while the slider is dragged only the number changes: the panel under the pointer would change size with every step and carry the slider away from the pointer;
    // the size is applied when it is let go of, a third of a second later (a double-click then still finds the slider where the first click left it: it goes back to the default, which for the UI Scale is the window's own size)
    let byKey = false;                                  // (a slider with snap points sticks to them under the pointer, not under the keyboard)
    input.addEventListener('keydown', (e) => {
      byKey = true;
      if (!item.keyStep || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
      e.preventDefault();
      e.stopPropagation();
      input.value = Number(input.value) + (e.key === 'ArrowRight' ? item.keyStep : -item.keyStep);    // (the input keeps it between min and max)
      input.dispatchEvent(new Event('input'));
      input.dispatchEvent(new Event('change'));
    });
    input.addEventListener('keyup', () => { byKey = false; });
    input.addEventListener('blur', () => { byKey = false; });
    input.addEventListener('input', () => {
      if (item.snap && !byKey) input.value = item.snap(Number(input.value));
      value.textContent = text(input.value);
      hideTip();
      if (item.live) item.set(Number(input.value));     // (live: the volume, which changes nothing about the panel)
    });
    input.addEventListener('change', () => {
      if (item.live) return;
      clearTimeout(uiTimer);
      uiTimer = setTimeout(() => { item.set(Number(input.value)); show(item.get()); }, 350);
    });
    input.addEventListener('dblclick', () => { clearTimeout(uiTimer); if (item.reset) item.reset(); else item.set(item.dflt); show(item.get()); });
    const ico = iconNode(item);
    if (ico) row.append(ico);
    if (ico && item.silent) {                          // (the volume: the speaker is crossed out when the sound is off or the slider is at 0, and a click on it switches the sound)
      const setIcon = () => { const silent = item.silent(); ico.firstChild.innerHTML = ICON[silent ? 'mute' : 'volume']; ico.classList.toggle('on', silent); };
      ico.classList.add('ico-click');                 // (not "btn": that is the page's own button style)
      ico.addEventListener('click', () => { item.onIcon(); setIcon(); });
      input.addEventListener('input', setIcon);
      setIcon();
    }
    row.append(label, input, value);
    input.addEventListener('pointerdown', () => { heldRange = input; });
    row.release = () => { if (item.live) show(item.get()); };
    row.sync = () => { if (heldRange !== input) show(item.get()); };      // (for a value that changed outside the panel: the game's own sliders: its volumes, its Brightness and Gamma)
    return row;
  }
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'prow' + (item.kind === 'go' || item.sub ? ' go' : '') + (item.kind === 'back' ? ' back' : '') + (item.kind === 'opt' ? ' opt' : '') + (item.danger ? ' danger' : '') + (item.listening ? ' listen' : '');
  b.setAttribute('role', item.kind === 'opt' ? 'menuitemradio' : item.kind === 'toggle' ? 'menuitemcheckbox' : 'menuitem');
  if (item.current) b.setAttribute('aria-current', 'true');            // (the family that has the chosen scaler in it)
  if (item.help) { b.dataset.help = item.help; b.dataset.tip = item.label; }       // the bubble of showTip, not the browser's tooltip
  if (item.kind === 'opt') {
    b.setAttribute('aria-checked', String(!!item.checked));
    const ck = document.createElement('span'); ck.className = 'ck'; ck.textContent = item.checked ? '✓' : ''; b.appendChild(ck);
  }
  if (item.family) {                                               // a family of choices has the column of the ticks as well (so that the names line up), ticked when the chosen one is in it
    const ck = document.createElement('span'); ck.className = 'ck'; ck.textContent = item.current ? '✓' : ''; b.appendChild(ck);
  }
  if (item.kind === 'toggle') b.setAttribute('aria-checked', String(item.value === 'On'));
  const ico = iconNode(item);
  if (ico) b.appendChild(ico);
  const l = document.createElement('span'); l.className = 'rl'; l.textContent = item.label; b.appendChild(l);
  if (item.kind === 'toggle') {                                    // a switch, not the words On and Off (the state is aria-checked of the row, which the stylesheet draws)
    const sw = document.createElement('span'); sw.className = 'sw'; sw.setAttribute('aria-hidden', 'true'); b.appendChild(sw);
  } else if (item.value !== undefined || item.kind === 'go') {      // (a row that opens a text has an empty value: it keeps the arrow at the right edge)
    const v = document.createElement('span'); v.className = 'rv'; v.textContent = item.value || ''; b.appendChild(v);
  }
  if (item.disabled) b.setAttribute('aria-disabled', 'true');
  b.addEventListener('click', () => { if (!item.disabled) item.act(); });
  return b;
}

// How deep the open view is (0 the list of sections, 1 a section, 2 a list inside a section): going deeper brings the rows in from the right, going back from the left,
// and a list that opens (or the same depth) rises from below.  Only a change of view animates: a row that changed its value in place does not move.
const depthOf = (v) => { let n = 0; for (; v; v = v.parent) n++; return n; };
let lastDepth = 0;
const togglePrev = new Map();                          // the state each switch had when the panel was last drawn, so that the knob can slide to the new one
const prefersReducedMotion = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

// The sliders of a page all have the same size: the same label column (the stylesheet gives a slider row's label 7em, or --rl-w), the same icon column, so each starts and ends where
// the others do, whatever a game calls them and whatever class it gave the row.  A label longer than 7em makes the column of the whole page that wide, up to 9em (measured in em, so
// that the UI Scale does not change it): a name longer than that ends in an ellipsis, so that a very long one does not take the slider's room, and the bubble of the row (the mouse
// over it, the keyboard on it) has the whole name.  A slider row without an icon, beside rows that have one, gets an empty one.  Called when the rows are in the panel: it needs their layout.
const SLIDER_LABEL_EM = { least: 7, most: 9 };
function alignSliders() {
  panel.style.removeProperty('--rl-w');
  const rows = [...panel.querySelectorAll('.prange:not(.pcolour)')];
  if (!rows.length) return;
  let em = SLIDER_LABEL_EM.least;
  for (const row of rows) {
    const label = row.querySelector('.rl'), size = label ? parseFloat(getComputedStyle(label).fontSize) : 0;
    if (size > 0) em = Math.max(em, Math.ceil((label.scrollWidth / size) * 100) / 100);
  }
  em = Math.min(em, SLIDER_LABEL_EM.most);
  if (em > SLIDER_LABEL_EM.least) panel.style.setProperty('--rl-w', `${em}em`);
  for (const row of rows) {
    const label = row.querySelector('.rl');
    if (label && label.scrollWidth > label.clientWidth + 1 && !row.dataset.tip) row.dataset.tip = label.textContent;   // (cut short: the bubble says it, with the help text if the row has one)
  }
  if (!rows.some((row) => row.querySelector('.ico'))) return;
  for (const row of rows) {
    if (row.querySelector('.ico')) continue;
    const blank = document.createElement('span');
    blank.className = 'ico';
    blank.setAttribute('aria-hidden', 'true');
    row.prepend(blank);
  }
}

// the panel shows what describe() lists; it is rebuilt only when that changed (the keyboard focus and the scroll position stay)
function render(force) {
  if (panel.hidden) return;
  const items = describe();
  const sigStr = (view ? view.label : '') + JSON.stringify(items.map(({ act, ...rest }) => rest));
  if (!force && sigStr === lastSig) return;
  lastSig = sigStr;
  const rows = [...panel.querySelectorAll('.prow')];
  const focused = rows.indexOf(document.activeElement);
  const top = panel.scrollTop;
  hideTip();
  const nodes = items.map(node);
  if (!force) panel.classList.remove('nav');                  // (a list that is only redrawn, a choice that was made, does not come in again)
  // a switch that was changed: it is drawn as it was and given the new state a moment later, so that the knob slides (a rebuilt row would just jump)
  const flips = [];
  items.forEach((it, i) => {
    if (it.kind !== 'toggle') return;
    const key = `${view ? view.label : ''}|${it.label}`, was = togglePrev.get(key);
    if (!force && was !== undefined && was !== it.value && !prefersReducedMotion()) { nodes[i].setAttribute('aria-checked', String(was === 'On')); flips.push([nodes[i], it.value === 'On']); }
    togglePrev.set(key, it.value);
  });
  panel.replaceChildren(...nodes);
  alignSliders();
  if (flips.length) {                                          // (a timer too: a page that is not shown gets no animation frames, and the switch must not stay as it was)
    let done = false;
    const flip = () => { if (!done) { done = true; flips.forEach(([n, on]) => n.setAttribute('aria-checked', String(on))); } };
    requestAnimationFrame(() => requestAnimationFrame(flip));
    setTimeout(flip, 120);
  }
  if (force) {
    const depth = depthOf(view);
    panel.dataset.nav = depth > lastDepth ? 'fwd' : depth < lastDepth ? 'back' : 'same';
    lastDepth = depth;
    nodes.forEach((n, i) => n.style.setProperty('--i', i));      // (the rows come one after the other: the stylesheet staggers them by this number)
    panel.classList.remove('nav');
    void panel.offsetWidth;                                       // (so that the same animation can start again)
    panel.classList.add('nav');
  }
  panel.scrollTop = force ? 0 : top;
  if (view && view.select && force) {                   // a list of choices: show the chosen one
    const on = panel.querySelector('[aria-checked="true"], [aria-current="true"]');
    if (on) on.scrollIntoView({ block: 'nearest' });
  }
  if (focused >= 0) {                                   // the keyboard was in the panel: keep it on the same row (the first of a new list)
    const again = panel.querySelectorAll('.prow')[force ? 0 : focused];
    if (again) again.focus({ preventScroll: true });
  }
}

// The bubble of a button of the bar sits above it, aligned with its left edge: moved to the left as far as it takes for all of it to be inside the
// picture (the buttons at the right end), and kept to the width of the picture.  Looked at again whenever the pointer or the keyboard comes to the
// button and after a click (the name of the Sound and Aspect ratio buttons changes, and so does the width).
function placeBarTip(btn) {
  const tip = btn.querySelector('.tip');
  if (!tip) return;
  const M = 8, fr = frame.getBoundingClientRect();
  const where = btn === mini ? (barCorner[0] === 't' ? 'below' : 'above') : { bottom: 'above', top: 'below', left: 'right', right: 'left' }[barPos];
  if (btn.closest('.vol-group') && volVertical && !sideBar()) {                                    // the sound button: its bubble is at the left of the button (style.css), as wide as the room there is
    tip.style.left = ''; tip.style.top = ''; tip.style.maxHeight = ''; tip.style.overflow = '';
    tip.style.maxWidth = `${Math.max(120, Math.min(280 * uiEff, btn.getBoundingClientRect().left - fr.left - 2 * M - 10 * uiEff))}px`;
    return;
  }
  tip.style.maxHeight = ''; tip.style.overflow = ''; tip.style.left = ''; tip.style.top = '';
  if (where === 'right' || where === 'left') {                                                       // a column of buttons: beside the button, level with it, inside the picture
    const br = bar.getBoundingClientRect();
    tip.style.maxWidth = `${Math.max(120, Math.min(280 * uiEff, fr.width - br.width - 2 * M - 10 * uiEff))}px`;
    const b = btn.getBoundingClientRect(), h = tip.offsetHeight;
    // (the horizontal volume slider opens beside the sound button: its bubble goes under it)
    const wanted = btn.closest('.vol-group') && !volVertical ? b.bottom + 4 : b.top + b.height / 2 - h / 2;
    const top = Math.max(fr.top + M, Math.min(wanted, fr.bottom - h - M));
    tip.style.top = `${top - b.top}px`;
    tip.style.transformOrigin = where === 'right' ? '0 50%' : '100% 50%';
    return;
  }
  tip.style.maxWidth = `${Math.min(280 * uiEff, fr.width - 2 * M)}px`;
  tip.style.left = '0px';
  const b = btn.getBoundingClientRect();
  // a text taller than the room above the button (a long bubble at a large UI Scale in a small window): as wide as the picture, then cut off at its top edge
  const margin = parseFloat(getComputedStyle(tip)[where === 'below' ? 'marginTop' : 'marginBottom'] || '0');
  const room = where === 'below' ? fr.bottom - b.bottom - M - margin : b.top - fr.top - M - margin;
  if (tip.offsetHeight > room) tip.style.maxWidth = `${fr.width - 2 * M}px`;
  if (tip.offsetHeight > room) { tip.style.maxHeight = `${Math.max(0, room)}px`; tip.style.overflow = 'hidden'; }
  const w = tip.offsetWidth;
  const left = Math.max(fr.left + M, Math.min(b.left, fr.right - M - w));          // where its left edge goes, in the page
  tip.style.left = `${left - b.left}px`;
  tip.style.transformOrigin = `${b.left + b.width / 2 - left}px ${where === 'below' ? '0' : '100%'}`;     // it grows from the button
}
bar.addEventListener('pointerover', (e) => { const b = e.target.closest && e.target.closest('.bb'); if (b) placeBarTip(b); });
bar.addEventListener('focusin', (e) => { const b = e.target.closest && e.target.closest('.bb'); if (b) placeBarTip(b); });
bar.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('.bb'); if (b) requestAnimationFrame(() => placeBarTip(b)); });

// The bubble of a row of the panel: the same as the bubbles over the buttons of the bar (the name in bold, what it does under it), at the left of the
// panel, level with the row.  It comes when the pointer rests on a row (or the keyboard is on it) and goes when the pointer leaves it.
const bubble = document.createElement('div');
bubble.className = 'tip tip-float';
bubble.setAttribute('role', 'tooltip');
bar.appendChild(bubble);
let tipTimer = 0;
function hideTip() {
  clearTimeout(tipTimer);
  bubble.classList.remove('on');
}
// Where the bubble of a row goes, so that all of it is inside the picture: level with the row at the left of the panel when it fits there, else at the right of
// the panel, else (a narrow picture, where the panel takes the width) narrowed to the larger of the two sides when that leaves it 120 pixels, else above the
// panel; and kept inside the picture, above the bar, whatever the size.
function placeRowTip(row) {
  const M = 8, GAP = 10;                                                  // from the edge of the picture, from the panel
  const br = bar.getBoundingClientRect(), fr = frame.getBoundingClientRect(), pr = panel.getBoundingClientRect(), rr = row.getBoundingClientRect();
  bubble.style.maxWidth = ''; bubble.style.maxHeight = ''; bubble.style.overflow = '';
  let w = bubble.offsetWidth, h = bubble.offsetHeight;
  const ceil = barPos === 'top' ? Math.max(fr.top, br.bottom) : fr.top;   // the bubbles stay clear of the bar, whichever edge of the picture it is on
  const floor = barPos === 'bottom' ? Math.min(fr.bottom, br.top) : fr.bottom;
  const leftEdge = barPos === 'left' ? Math.max(fr.left, br.right) : fr.left, rightEdge = barPos === 'right' ? Math.min(fr.right, br.left) : fr.right;
  const roomLeft = pr.left - leftEdge - M - GAP, roomRight = rightEdge - pr.right - M - GAP, availH = floor - ceil - 2 * M;
  const clampY = (y, hh) => Math.max(ceil + M, Math.min(y, floor - hh - M));
  const clampX = (x, ww) => Math.max(leftEdge + M, Math.min(x, rightEdge - ww - M));
  const widen = (maxW) => { bubble.style.maxWidth = `${maxW}px`; w = bubble.offsetWidth; h = bubble.offsetHeight; };
  // taller than the picture (a long text in a low picture): as wide as the room there is makes it lower, and what still does not fit is cut off at the picture
  const lower = (maxW) => {
    if (h > availH && maxW > w) widen(maxW);
    if (h > availH) { bubble.style.maxHeight = `${availH}px`; bubble.style.overflow = 'hidden'; h = availH; }
  };
  let left, top;
  if (roomLeft >= w || roomRight >= w || Math.max(roomLeft, roomRight) >= 120) {
    const useLeft = roomLeft >= w || (roomRight < w && roomLeft >= roomRight);
    const room = useLeft ? roomLeft : roomRight;
    if (room < w) widen(room);                                            // narrowed to the room there is
    lower(room);
    left = useLeft ? pr.left - GAP - w : pr.right + GAP;
    top = clampY(rr.top + rr.height / 2 - h / 2, h);
  } else {                                                                // no room at the sides: above the panel
    widen(Math.max(120, fr.width - 2 * M));
    lower(fr.width - 2 * M);
    left = clampX(rr.left, w);
    top = barPos === 'top' ? clampY(Math.max(pr.bottom, ceil) + GAP, h)    // below the panel when the bar is at the top
      : clampY(Math.min(pr.top, floor) - GAP - h, h);                     // above the panel, and above the bar when the panel is below the picture
  }
  bubble.style.left = `${clampX(left, w) - br.left}px`;
  bubble.style.top = `${top - br.top}px`;
}

function showTip(row) {
  clearTimeout(tipTimer);
  if (!row || !(row.dataset.help || row.dataset.tip)) { bubble.classList.remove('on'); return; }       // (a name that is cut short has the bubble with only the name)
  tipTimer = setTimeout(() => {
    const label = document.createElement('b'), help = document.createElement('span');
    label.className = 'tip-label'; label.textContent = row.dataset.tip || '';
    help.className = 'tip-help'; help.textContent = row.dataset.help || '';
    bubble.replaceChildren(...(row.dataset.help ? [label, help] : [label]));
    placeRowTip(row);
    bubble.classList.add('on');
  }, 350);
}
panel.addEventListener('pointerover', (e) => showTip(e.target.closest('.prow, .pinfo, .prange')));
panel.addEventListener('pointerleave', hideTip);
panel.addEventListener('focusin', (e) => showTip(e.target.closest && e.target.closest('.prow, .prange')));
panel.addEventListener('focusout', hideTip);
panel.addEventListener('scroll', hideTip, { passive: true });

function fitPanel() {
  if (sideBar()) {                                      // beside the column of buttons: the room it leaves, and the picture's whole height
    panel.style.setProperty('--pop-w', `${Math.max(160, frame.clientWidth - bar.offsetWidth - 16)}px`);
    panel.style.setProperty('--pop-h', `${Math.max(120, frame.clientHeight - 16)}px`);
    return;
  }
  panel.style.removeProperty('--pop-w');
  panel.style.setProperty('--pop-h', `${Math.max(120, frame.clientHeight - bar.offsetHeight - 16)}px`);
}
let closeTimer = 0;
function openPanel(fromKeyboard) {
  view = null;
  lastSig = '';
  lastDepth = 0;
  clearTimeout(closeTimer);
  panel.classList.remove('closing');
  panel.hidden = false;
  gear.setAttribute('aria-expanded', 'true');
  fitPanel();
  render(true);
  show();
  clearInterval(poll);
  poll = setInterval(() => render(), 250);
  if (fromKeyboard) { const first = panel.querySelector('.prow'); if (first) first.focus(); }
}
function closePanel(focusCanvas = true) {
  if (!panelOpen()) return;
  if (prefersReducedMotion()) panel.hidden = true;
  else {                                                         // it fades out, then goes (openPanel before that cancels it)
    panel.classList.add('closing');
    closeTimer = setTimeout(() => { panel.hidden = true; panel.classList.remove('closing'); }, 150);
  }
  stopCapture();
  gameKeysNote = '';
  hideTip();
  clearInterval(poll);
  gear.setAttribute('aria-expanded', 'false');
  view = null;
  if (focusCanvas && bar.contains(document.activeElement)) canvas.focus();
  show();
}

gear.addEventListener('click', (e) => { if (panelOpen()) closePanel(); else openPanel(e.detail === 0); });
document.addEventListener('pointerdown', (e) => {
  if (panelOpen() && !panel.contains(e.target) && !gear.contains(e.target)) closePanel(false);
}, true);
addEventListener('resize', () => { if (panelOpen()) fitPanel(); });

// the keyboard: arrows move over the rows, Left or Escape go back, Escape closes
panel.addEventListener('keydown', (e) => {
  const rows = [...panel.querySelectorAll('.prow, .prange input')].filter((r) => r.getAttribute('aria-disabled') !== 'true');    // (left and right keep their own use on the slider)
  const at = rows.indexOf(document.activeElement);
  if (document.activeElement.type === 'range' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return;       // (the slider moves; without this Left left the view instead)
  if (e.key === 'ArrowDown') rows[(at + 1) % rows.length].focus();
  else if (e.key === 'ArrowUp') rows[(at - 1 + rows.length) % rows.length].focus();
  else if (e.key === 'Home') rows[0].focus();
  else if (e.key === 'End') rows[rows.length - 1].focus();
  else if ((e.key === 'ArrowLeft' || e.key === 'Escape') && view) { view = view.parent || null; render(true); const first = panel.querySelector('.prow'); if (first) first.focus(); }
  else if (e.key === 'Escape') { closePanel(false); gear.focus(); }
  else return;
  e.preventDefault();
  e.stopPropagation();
});
gear.addEventListener('keydown', (e) => { if (e.key === 'Escape' && panelOpen()) { closePanel(false); e.preventDefault(); } });

// ---- what the game's own rows are made with ----------------------------------------------------------------------------------------------------------------
const ui = {
  sel, labelOf, helpOf, chosen, textOf, selectRow, toggleRow, sliderRow, goRow, choiceRow, dataRows, restartRow,
  render: (force) => render(force),
  closePanel: (focusCanvas) => closePanel(focusCanvas),
  /** Opens a view: { label, bind } (one of menu.views) or { label, select } (the choices of a dropdown); the back row returns to where it was opened. */
  open: (next) => { view = { ...next, parent: view }; render(true); },
  /** The restart a choice asks for: arm(key) shows it asking, armed() says which one is waiting for its second click. */
  arm, armed: () => armed, disarm: () => { armed = ''; },
};
// (the game says when something it shows has changed: a 'refresh' event on a control of the settings model; a range only moves its slider, without a redraw)
$('#settings-model').addEventListener('refresh', (e) => {
  if (e.target.type === 'range') { for (const row of document.querySelectorAll('.prange')) row.sync?.(); } else render();
}, true);

return { ui, refresh: () => render() };
}
