// Emupedia Shell (EmuShell) for a game that draws its own canvas and reads its own keyboard and mouse (an Emscripten and SDL2 game, Half-Life 1 first): the stage, the game
// bar, the settings panel and the page around the game's canvas, without the 320x200 picture, its scalers and renderers, or the DOS keyboard, mouse and touch input of
// createShell (shell.js), none of which it imports.  A game's page calls createCanvasShell once, before it starts its module:
//
//   const shell = createCanvasShell({ id: 'mygame', canvas, stage: {...}, bar: {...}, volumes: [...], forget: {...}, sdl: true });
//   shell.show();                         // the stage (the game's loader is the game's to hide); its canvas is the game's
//   shell.start();                        // the frame counter runs, the game's canvas has the keyboard
//   ... start the game's module ...
//   shell.stop();                         // when it ends
//
// README.md describes the options.

import { createBar } from './bar.js';
import { bindCanvasVideo, canvasVideoModel } from './canvas-video.js';
import { createCore } from './core.js';
import { buildStage } from './dom.js';
import { checkKeysProvider } from './gamekeys.js';
import { createNativeInput, createNativeVideo } from './native.js';
import { createPage } from './page.js';
import { installSdlKit } from './sdl/index.js';
import { createStore } from './store.js';
import { bindVolumes, volumeControls } from './volumes.js';
import { createNativeCapture } from './capture.js';

/**
 * options.id              the prefix of everything kept in the browser: localStorage <id>.name, IndexedDB <id>-wasm (or options.database)
 * options.canvas          the game's canvas (required): it is moved into the stage
 * options.mount           where the stage is appended (default: <main>)
 * options.stage           see buildStage (dom.js): label, model, about, soundHint, storageHint, texts
 * options.bar             see createBar (bar.js): menu, texts, about, data, restart
 * options.volumes         the game's own volumes, see volumes.js: they get sliders in the Sound section, under the master volume
 * options.volumesWatch    for a game that moves its own volumes (a screen of its own with the same sliders): the ms between two reads of volumes[].get() while the game runs, the sliders follow it
 * options.picture         { size(width, height), density?, min?, renderer?, frameRate?, light? }: the game can be told the size, in pixels, to draw its picture at (the Scale row of the Video section); optional.
 *                         density: () => number, the pixels the game draws for each one it is asked for (the device pixel ratio for a game that draws at device resolution, 1 when left out): the Scale labels
 *                         say the resolution each size gives, "0.5x (960×540)", with it. min: { width, height }, the smallest size the game can draw (a smaller Scale asks for the smallest of the shape of the window).
 *                         renderer: the name of what draws, shown in the Video section (a row that cannot be opened), or { choices: [{ value, label, help }], dflt, set(value) } for a game that
 *                         can draw in more than one way (the choice is kept in prefs as 'renderer'; set is called when the player picks another); frameRate: { choices: [{ value, label, help }], dflt, set(value) }, the Frame rate
 *                         row; light: { brightness: { dflt, get(), set(percent) }, gamma: { ... }, watch? }, the game's own Brightness and Gamma (0 to 100), which replace the brightness filter
 *                         (watch: ms between two reads of get() while the game runs, for a game that moves them itself: the sliders follow it)
 * options.aspect          true: the game has an Aspect ratio (aspect.js): the Aspect ratio row and bar button, and Widescreen filler, for the bars it makes (needs options.picture.size)
 * options.capture         true: the game locks the pointer itself (SDL does), and the shell keeps the Capture mouse button of the bar and, in Controls, Mouse controls, Capture mouse on click and
 *                         Raw input (capture.js): every lock is raw (requestRawPointerLock) unless Raw input is off, and with Capture mouse on click off only the button captures the mouse.
 *                         An object, { raw: { get(), set(on) } }, for a game that keeps Raw input itself (get answers a boolean, or null while it cannot)
 * options.keys            a game that keeps its own key bindings (see gamekeys.js): a provider, and Controls has its Redefine keyboard keys screen
 * options.forget          see createPage (page.js): confirm, clear
 * options.fullscreenKeys  see createPage (page.js): the keys Keyboard Lock is asked for in fullscreen (default: Escape)
 * options.frames          () => number: the game's own running count of the pictures it has drawn, for a game whose context this page cannot watch (it draws on a thread of its own). The FPS counter is
 *                         then the frames counted between two readings a second apart (native.js)
 * options.effects         false for a game with no screen effects, because this page cannot copy its canvas (it was handed to a thread of its own, and the main thread gets no pixels from it): the Video section
 *                         has no Effects row, no display is made over the game, and a saved choice of an effect is ignored. Brightness (a filter of the canvas as it is shown) stays
 * options.sdl             true for an Emscripten and SDL2 game: the SDL kit (sdl/index.js) is installed, and its sound output is the one the shell's volume and mute set
 */
export function createCanvasShell(options) {
  const { id, canvas } = options;
  if (!canvas) throw new Error('createCanvasShell needs the canvas of the game');
  if (options.picture && typeof options.picture.size !== 'function') throw new Error('options.picture.size must be a function');
  if (options.aspect && !options.picture) throw new Error('options.aspect needs options.picture: the game is asked to draw at the size of the shape');
  const volumes = options.volumes?.length ? volumeControls(options.volumes) : null;

  // the game's own volumes: their sliders in the model, and their rows after the ones the game's menu adds to the Sound section; and the picture settings (canvas-video.js:
  // Scale when the game can take a size, Screen effect, Brightness), whose rows the bar's Video section builds
  const effects = options.effects !== false;
  const videoModel = canvasVideoModel({ picture: !!options.picture, aspect: !!options.aspect, renderer: options.picture?.renderer, frameRate: options.picture?.frameRate, light: options.picture?.light, effects });
  const stageOptions = { ...options.stage, canvas, aspect: !!options.aspect, capture: !!options.capture, model: `${options.stage?.model || ''}${volumes ? `\n${volumes.model}\n` : ''}\n${videoModel}` };
  if (options.keys) checkKeysProvider(options.keys);
  // the words of the bar that are about a game with a picture of 320x200 and a scaler (Raptor's) are put right for a game with its own canvas; the game's own come over them
  const texts = {
    video: `How the picture is shown: ${options.picture ? 'how large the game draws it and how it is enlarged, ' : ''}${effects ? 'the screen effects and the brightness' : 'the brightness'}.`,
    interface: 'How the page looks around the picture: the FPS counter, the UI Scale of the game bar and these menus, whether the game bar stays visible, and whether closing the page asks first.',
    ...options.bar?.texts,
  };
  const barOptions = { ...options.bar, texts, menu: { ...options.bar?.menu }, keys: options.keys };
  if (volumes) {
    const own = barOptions.menu.sound;
    barOptions.menu.sound = (d, ui) => { own?.(d, ui); volumes.sound(d, ui); };
  }

  const store = createStore(options.database || `${id}-wasm`);
  buildStage(options.mount || document.querySelector('main'), stageOptions);
  const core = createCore({ id, canvas });
  const canvasVideo = bindCanvasVideo(core, { picture: options.picture, aspect: !!options.aspect, effects });     // before the bar: it reads the controls with what the player left in them
  const bar = createBar(core, barOptions);                      // first: the key it waits for in Redefine keyboard keys comes to it before anything else
  const video = createNativeVideo(core, { frames: options.frames });
  // lockOnFullscreen: the game may start fullscreen itself (its own Video menu), and the keys are to be the game's then too
  const page = createPage(core, video, { forget: options.forget, fullscreenKeys: options.fullscreenKeys, lockOnFullscreen: true });
  const input = createNativeInput(core, { onGesture: () => page.sound.unlock() });
  if (options.capture) createNativeCapture(core, typeof options.capture === 'object' ? options.capture : {});                // (before the game starts: its requests for the pointer lock come through it)
  const bound = volumes ? bindVolumes(options.volumes, globalThis.document, { watch: options.volumesWatch }) : null;
  const kit = options.sdl ? installSdlKit({ frame: core.el.frame }) : null;
  if (kit) {
    page.sound.attach(kit.audio);
    // what the player left (the volume, Sound: off) is on the game's sound from its first sample, not only after the next click on the bar
    kit.audio.setVolume(page.sound.volume);
    kit.audio.setMuted(page.sound.muted);
  }

  return {
    core, store, bar, video, input, kit,
    el: core.el,
    prefs: core.prefs,
    log: core.log,
    toast: core.toast,
    sound: page.sound,
    showEnd: page.showEnd,
    storageProblem: page.storageProblem,
    get running() { return core.running; },
    /** For a game with options.picture: the game is up, so it is asked for the size of the Scale choice (the game's page calls this once its engine runs). */
    picture: { apply: () => canvasVideo.apply(), get display() { return canvasVideo.display; } },
    /** The game's volumes, and its own Brightness and Gamma, have other values now (another game started): the sliders are set from options.volumes[].get() and options.picture.light again. */
    refreshVolumes() { bound?.refresh(); canvasVideo.refresh(); },
    /** Shows the stage (the game's loader is the game's to hide). */
    show() { core.el.stage.hidden = false; },
    /** The game runs from now on: the frame counter, and the keyboard is the game's. */
    start() {
      input.start();
      core.running = true;
      video.start();
      canvasVideo.start();
      bound?.start();
      core.el.canvas.focus();
    },
    /** The game does not run any more (it exited or failed). */
    stop() {
      core.running = false;
      video.stop();
      canvasVideo.stop();
      bound?.stop();
    },
  };
}
