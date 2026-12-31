// The picture settings of a game that draws its own canvas: Scale (how large the game draws, as a fraction of the window: 1x, 0.5x, 0.33x, 0.25x; picture-size.js), Screen effect (the 21 effects of effect-shaders.js, drawn by
// display.js over the game's canvas) and Brightness.  The settings panel builds a row for each control of the settings model it finds, so this makes the controls for the
// model (canvasVideoModel) and the texts of the effects (EFFECT_CHOICES); the rows come from the bar's own Video section.
//
// This file does not import effect-shaders.js or display.js statically: a game that never chooses an effect loads none of the shader code.

import { ASPECT_CHOICES, aspectOf, fitBox, nextAspect, ratioOf } from './aspect.js';
import { createRateMeter } from './display-rate.js';
import { CLEANEDGE_CONTROLS, SCALING_LIST } from './dom.js';
import { divisorOf, pictureResolution, pictureSize } from './picture-size.js';
import { createSlowWatch } from './slow-watch.js';

const escape = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// what every effect that draws cells says last: a game's picture at the size of the window has the pixels of the screen, so a cell of it is one of them
const CELLS = 'At 1x a cell of the picture is one screen pixel and this shows little; a smaller Scale shows it.';
// the same for a game that cannot take a size: it draws at the size of the window, and has no smaller Scale to offer
const CELLS_WINDOW = 'At the size of the window a cell of the picture is one screen pixel and this shows little.';

const GROUPS = [
  { label: 'CRT', cells: true, help: 'Screens with a tube: CRT and Flat CRT, zfast CRT, a dot mask, the smeared phosphor, and the TV with its rows of lines.' },
  { label: 'LCD and handhelds', cells: true, help: 'Small screens: LCD and Monochrome LCD, and the tiles of Bevel, Retro and Bead.' },
  { label: 'Colour', cells: false, help: 'The colours of the picture changed: grey, the four greens of the Game Boy, and the four colours of the Super Game Boy.' },
  { label: 'Image', cells: false, help: 'Filters that paint over the picture: the glow of Neon, the lit edges of Emboss, and Kuwahara\'s flat painted areas.' },
];

// value (the name in effect-shaders.js), label, group (an index of GROUPS), what it does
const EFFECTS = [
  ['crt', 'CRT', 0, 'CRT: a curved tube with rounded corners, a shadow mask with the red, green and blue sub-pixels of every pixel, scanlines and a soft vertical blur.'],
  ['flatcrt', 'Flat CRT', 0, 'Flat CRT: the CRT on a flat screen, with no curve and no rounded corners.'],
  ['zfast', 'zfast CRT', 0, 'zfast CRT: the picture enlarged with a sharpened bilinear, scanlines that are darker for dark pixels and thinner for bright ones, and a mask on every other screen column.'],
  ['dotmask', 'Dot mask', 0, 'Dot mask: every pixel of the screen is red, green or blue (1.5 of it, the others 0.5) in the pattern of a VGA shadow mask.'],
  ['phosphor', 'Phosphor', 0, 'Phosphor: every pixel of the picture is three stripes of phosphor, each lit by the pixel and the two before it, which smears the picture a little to the right; brighter at the top of a row.'],
  ['tv', 'TV', 0, 'TV: the four rows of screen pixels in every pixel of the picture are the colour times 1, 5/8, 5/16 and 5/32, like the lines of an interlaced TV.'],
  ['tvzero', 'TV (interlaced)', 0, 'TV, interlaced: of every four rows of the picture, the first is as it is and the next three are the colour times 5/8, 5/16 and 5/32.'],
  ['lcd', 'LCD', 1, 'LCD: the red, green and blue sub-pixels of an LCD and the dark gaps between its rows.'],
  ['monolcd', 'Monochrome LCD', 1, 'Monochrome LCD: smooth between pixels, with a dark border to every cell and a faint shadow, like the screen of an old handheld.'],
  ['bevel', 'Bevel', 1, 'Bevel: every pixel of the picture is a tile, lighter at its top left corner and darker at the bottom right, more for dark colours.'],
  ['retro', 'Retro', 1, 'Retro: every pixel of the picture is a bright tile with a dark gap to the right and below, brighter towards its bottom right corner.'],
  ['bead', 'Bead', 1, 'Bead: every pixel of the picture is a round bead, full between a fifth and a third of the way out from its middle and fading out on both sides.'],
  ['rgbprinter', 'Dot matrix', 1, 'Dot matrix: every pixel of the picture is four dots, the top left with the whole colour, the top right with only its green, the bottom left only its blue and the bottom right only its red.'],
  ['grayscale', 'Grey', 2, 'Grey: the brightness of every pixel alone.'],
  ['gbgreen', 'Game Boy green', 2, 'Game Boy: four bands of brightness as the four greens of the first Game Boy (#0f380f, #306230, #8bac0f, #9bbc0f).'],
  ['sgbgreen', 'Super Game Boy', 2, 'Super Game Boy: four bands of brightness as the four colours of the Link\'s Awakening palette on the Super Game Boy (#5a3921, #6b8c42, #7bc67b, #ffffb5).'],
  ['neon', 'Neon', 3, 'Neon: the edges of the picture glow in the colours on both sides of them, on black.'],
  ['emboss', 'Emboss', 3, 'Emboss: middle grey, with the difference of the picture a screen pixel down and right and a screen pixel up and left on top: only the lines where two pixels of the picture meet show.'],
  ['kuwahara', 'Kuwahara', 3, 'Kuwahara: the brightness of a pixel is the mean of the least varying 2x2 square around it, and the colour is its own: flat, painted areas that keep their edges.'],
  ['fxaafx', 'FXAA', 3, 'FXAA: an anti-aliasing filter made for 3D games: it finds edges by their brightness and shifts the colour across them, which smooths jagged lines and softens small text.'],
  ['fsrfx', 'FSR 1', 3, 'FSR 1: draws the picture onto the screen by following the edge at each place, then sharpens a little, without halos.'],
];

/** The 21 screen effects, in the order of the list: { value (the name in effect-shaders.js), label, group, what (what it does), help (what it does, and for the ones that draw cells the
 * sentence about a smaller Scale), cells (it draws cells, so it needs a picture smaller than the window) }. */
export const EFFECT_CHOICES = EFFECTS.map(([value, label, group, what]) => ({
  value, label, group: GROUPS[group].label, cells: GROUPS[group].cells, what, help: GROUPS[group].cells ? `${what} ${CELLS}` : what,
}));
const helpOf = (choice, picture) => (choice.cells && !picture ? `${choice.what} ${CELLS_WINDOW}` : choice.help);

/** What a saved or given effect means: the name of one of the 19, or `off` for Off and for anything else. */
export function effectOf(value) {
  return value === 'off' || EFFECT_CHOICES.some((c) => c.value === value) ? value : 'off';
}

const SIZES = [
  ['1', '1x', 'The game draws at the size of your window or screen: the sharpest picture, and how the game always looks.'],
  ['2', '0.5x', 'The game draws half as wide and half as high as the window (0.5 times its size), and the Scaler enlarges it: easier on a slow card. A cell of a screen effect is 2 screen pixels.'],
  ['3', '0.33x', 'The game draws a third as wide and a third as high as the window (0.33 times its size): with the pixelated Scaler a chunky, retro picture. A cell of a screen effect is 3 screen pixels.'],
  ['4', '0.25x', 'The game draws a quarter as wide and a quarter as high as the window (0.25 times its size): with the pixelated Scaler the chunkiest picture. A cell of a screen effect is 4 screen pixels.'],
];

// how a picture smaller than the window is enlarged to it: Pixelated, the browser's, or one of the GPU scalers of the 320x200 game's list (dom.js, family for family), which a canvas game has without the
// browser's other ways (Native), without Depixelizing (Vector, made on the processor), and without the words about renderers and about the factors of that game's Scale list
const PIXELATED = 'Nearest pixels: every pixel of the game becomes a block with hard edges. The default.';
const FACTORS = /^(\d+x( (and|or) \d+x)?( only)?|\d+x, and \d+x by doubling.*|Any Scale|Needs a GPU renderer.*|(It makes|Makes) \d.*|The default)[.]?$/;
const plain = (help) => help.split(/(?<=[.])\s+/).filter((sentence) => !FACTORS.test(sentence)).join(' ').replace('at 2x', 'at Scale 0.5x')
  .replace('; WebGPU takes a few seconds', '');                           // (the player of a canvas game has no WebGPU renderer to choose)
const SCALER_FAMILIES = [...SCALING_LIST.matchAll(/<optgroup label="([^"]*)"([^>]*)>([\s\S]*?)<\/optgroup>/g)]
  .filter(([, label]) => label !== 'Native' && label !== 'Vector')
  .map(([, label, attributes, body]) => ({
    label,
    attributes: attributes.replace(/data-help="([^"]*)"/, (all, help) => `data-help="${plain(help)}"`),
    options: [...body.matchAll(/<option value="([^"]*)"[^>]*?data-help="([^"]*)"[^>]*>([^<]*)<\/option>/g)]
      .map(([, value, help, name]) => ({ value, help: value === 'fsr' ? `${plain(help)} At Scale 1x it sharpens the picture.` : plain(help), label: name.replace(' (GPU renderers)', '') })),
  }));
const SCALER_VALUES = new Set(['pixel', ...SCALER_FAMILIES.flatMap((family) => family.options.map((o) => o.value))]);
const scalerOf = (value) => (SCALER_VALUES.has(value) ? value : 'pixel');

/** A Scale label with the resolution it gives for a box (the frame's, or the part of it that the Aspect ratio gives the picture), "0.5x (960×540)"; the label alone with no box (the stage is
 * hidden, or the game is not up). divisor: the Scale's; density: pixels the game draws for each it is asked for (picture-size.js, pictureResolution). */
export function sizeLabel(label, box, { divisor = 1, density = 1, min = null } = {}) {
  if (!box || !box.width || !box.height) return label;
  const { width, height } = pictureResolution({ width: box.width, height: box.height, divisor, density, min });
  return `${label} (${width}×${height})`;
}

const SIZE_TITLE = 'How large the game draws its picture, as a multiple of the size of your window: 1x is the window itself, and each size says the resolution it gives for the window as it is now. A smaller picture is enlarged to the window as the Scaler says, and has the cells that the screen effects need.';
const SCALER_TITLE = 'How a picture smaller than the window (Scale below 1x) is enlarged to it, on the graphics card. At 1x there is nothing to enlarge (FSR 1 then sharpens), and while a screen effect is on it draws the picture instead.';
const EFFECT_TITLE = 'Screen effects, which draw the picture one pixel of it at a time: CRT and LCD looks, handheld tiles, the colours of the Game Boy and a few paintings of the picture. At 1x the game\'s picture has the pixels of your screen, so the effects that draw cells show little: choose a smaller Scale for them. The Brightness setting still applies.';
const EFFECT_TITLE_WINDOW = 'Screen effects, which draw the picture one pixel of it at a time: CRT and LCD looks, handheld tiles, the colours of the Game Boy and a few paintings of the picture. The game draws at the size of your window, so its picture has the pixels of your screen and the effects that draw cells show little. The Brightness setting still applies.';
const BRIGHTNESS_TITLE = 'How bright the picture is, from 50% to 200%. 100% leaves it as the game draws it.';

const ASPECT_TITLE = 'The shape of the picture in the window: Stretch to fill takes all of it, the others keep their shape in the middle with bars at the sides or above and below, and the game draws only what is seen. The Aspect ratio button of the bar goes through them.';
const RENDERER_TITLE = 'What draws the picture. The game chose it when it started; it cannot be changed here.';
const RENDERER_CHOICE_TITLE = 'What draws the picture of the game.';
const FRAME_RATE_TITLE = 'How many pictures the game makes in a second at most. A game that waits for your screen makes as many as your screen shows; a lower number is easier on the processor and the graphics card, and what moves is less smooth.';
const BRIGHTNESS_ENGINE_TITLE = 'How bright the game draws the picture, as in the Video options of its own menu. Double-click the slider to go back to the default.';
const GAMMA_TITLE = 'The gamma of the game\'s picture, as in the Video options of its own menu: higher is a lighter picture in the dark parts. Double-click the slider to go back to the default.';
// Performance mode: for a device that cannot afford the copies of the game's picture that the screen effects, the Scaler and the Widescreen filler make on every frame
// (the help names only what the game has: a game with no Scale says nothing of one)
const listOf = (items) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : items[0]);
function performanceTitle({ picture, aspect }) {
  const off = listOf(['the screen effects', ...(picture ? ['the Scaler'] : []), ...(aspect ? ['the Widescreen filler'] : [])]);
  const stays = [...(aspect ? ['Aspect ratio'] : []), ...(picture ? ['Scale'] : []), 'Brightness'];
  return `Turns off what copies the game's picture on every frame: ${off}, for a device that is too slow for them. ${listOf(stays)} ${stays.length > 1 ? 'stay as they are' : 'stays as it is'}, and what you chose comes back when it is off.`;
}
const OFF_BY_PERFORMANCE = 'Off while Performance mode is on: it needs a copy of the game\'s picture on every frame.';
const FILLER_OFF_BY_PERFORMANCE = 'Off while Performance mode is on: the filler is a second, blurred copy of the game\'s picture, made on every frame.';
const SLOW_TOAST = 'This device is slow with the screen effect, the Scaler or the Widescreen filler on: Performance mode (Settings, Video) turns them off.';

/**
 * The controls of the settings model, as HTML for options.stage.model: Scale and Scaler (only for a game that can take a size: `picture`), Screen effect and Brightness; and what a game
 * asks for besides:
 *   aspect      the Aspect ratio select (the choices of aspect.js; the bar's button and Widescreen filler come with it, dom.js)
 *   renderer    the name of what draws, as a select that cannot be changed; or { choices: [{ value, label, help }], dflt, set(value) }: a select of the renderers the game has
 *   frameRate   { choices: [{ value, label, help, display? }], dflt }: the Frame rate select (the slowest choice first and the display rate last, as Raptor's list has them; display: the choice
 *               that follows the screen: its name says the rate of the screen once the game runs, "Display rate (144 fps)", read from the animation frames, display-rate.js)
 *   light       { brightness: { dflt }, gamma?: { dflt } }: sliders from 0 to 100 that the game itself acts on (its own Brightness and Gamma), instead of the filter of 50 to 200; a game that has
 *               only a brightness leaves gamma out, and has the one slider
 *   effects     false for a game whose canvas this page cannot copy (it was handed to a thread of its own): no Effects select, so nothing for the display to draw over the game
 */
export function canvasVideoModel({ picture = false, aspect = false, renderer = '', frameRate = null, light = null, effects = true } = {}) {
  const size = picture ? `<label class="pick" title="${escape(SIZE_TITLE)}">
  <span>Scale</span>
  <select id="picturesize" aria-label="Scale">
${SIZES.map(([value, label, help]) => `    <option value="${value}" data-help="${escape(help)}">${label}</option>`).join('\n')}
  </select>
</label>
<label class="pick" title="${escape(SCALER_TITLE)}">
  <span>Scaler</span>
  <select id="scaling" aria-label="Scaler">
    <option value="pixel" data-help="${escape(PIXELATED)}">Pixelated (nearest)</option>
${SCALER_FAMILIES.map((family) => `    <optgroup label="${family.label}"${family.attributes}>
${family.options.map((o) => `      <option value="${o.value}" data-help="${o.help}">${o.label}</option>`).join('\n')}
    </optgroup>`).join('\n')}
  </select>
</label>
${CLEANEDGE_CONTROLS.replaceAll(' For the GPU renderers.', '')}
` : '';
  const shape = aspect ? `<label class="pick" title="${escape(ASPECT_TITLE)}">
  <span>Aspect ratio</span>
  <select id="shape" aria-label="Aspect ratio">
${ASPECT_CHOICES.map((c) => `    <option value="${c.id}" data-help="${escape(c.help)}">${escape(c.label)}</option>`).join('\n')}
  </select>
</label>
` : '';
  // a game with one renderer names it in a row that cannot be opened; one that can use another gives its choices
  const drawn = !renderer ? '' : typeof renderer === 'string' ? `<label class="pick" title="${escape(RENDERER_TITLE)}">
  <span>Renderer</span>
  <select id="renderer" aria-label="Renderer" disabled data-readonly="true">
    <option value="renderer" data-help="${escape(RENDERER_TITLE)}">${escape(renderer)}</option>
  </select>
</label>
` : `<label class="pick" title="${escape(RENDERER_CHOICE_TITLE)}">
  <span>Renderer</span>
  <select id="renderer" aria-label="Renderer">
${renderer.choices.map((c) => `    <option value="${escape(c.value)}" data-help="${escape(c.help)}">${escape(c.label)}</option>`).join('\n')}
  </select>
</label>
`;
  const rate = frameRate ? `<label class="pick" title="${escape(FRAME_RATE_TITLE)}">
  <span>Frame rate</span>
  <select id="smooth" aria-label="Frame rate" data-default="${escape(frameRate.dflt)}">
${frameRate.choices.map((c) => `    <option value="${escape(c.value)}" data-help="${escape(c.help)}"${c.display ? ' data-display' : ''}>${escape(c.label)}</option>`).join('\n')}
  </select>
</label>
` : '';
  const groups = GROUPS.map((group) => `    <optgroup label="${escape(group.label)}" data-family data-help="${escape(group.help)}">
${EFFECT_CHOICES.filter((c) => c.group === group.label).map((c) => `      <option value="${c.value}" data-help="${escape(helpOf(c, picture))}">${escape(c.label)}</option>`).join('\n')}
    </optgroup>`).join('\n');
  const brightness = light
    ? `<input id="brightness" type="range" min="0" max="100" step="1" value="${Number(light.brightness.dflt)}" data-default="${Number(light.brightness.dflt)}" aria-label="Brightness" title="${escape(BRIGHTNESS_ENGINE_TITLE)}">
${light.gamma ? `<input id="gamma" type="range" min="0" max="100" step="1" value="${Number(light.gamma.dflt)}" data-default="${Number(light.gamma.dflt)}" aria-label="Gamma" title="${escape(GAMMA_TITLE)}">
` : ''}`
    : `<input id="brightness" type="range" min="50" max="200" step="5" value="100" data-default="100" aria-label="Brightness" title="${escape(BRIGHTNESS_TITLE)}">
`;
  const effect = effects ? `<label class="pick" title="${escape(picture ? EFFECT_TITLE : EFFECT_TITLE_WINDOW)}">
  <span>Effects</span>
  <select id="effect" aria-label="Screen effect">
    <option value="off" data-help="No effect.">Off</option>
${groups}
  </select>
</label>
` : '';
  // (a game with no screen effects has no copy of its picture to turn off: no row)
  const mode = effects ? `<button id="b-performance" class="btn" aria-pressed="false" title="${escape(performanceTitle({ picture, aspect }))}">Performance mode</button>
` : '';
  return `${drawn}${rate}${shape}${size}${effect}${brightness}${mode}`;
}

/** What a saved or given brightness means: a number from 50 to 200, or 100 (the picture as the game draws it) for anything else. */
export function brightnessOf(value) {
  const number = Number(value);
  return value !== null && value !== undefined && value !== '' && number >= 50 && number <= 200 ? number : 100;
}

/**
 * Makes the controls of the model act (the stage must have them: canvasVideoModel): the choices are kept in core.prefs (picturesize, effect, brightness, aspect, wide, framerate) and are
 * what they were when the page was left.
 * picture: { size(width, height), density?(), min? } of the game, when it can take a size (density(): how many pixels it draws for each pixel it is asked for, 1 when it has none: a game that
 * draws at device resolution answers the device pixel ratio, and the Scale labels, which say the resolution each size gives, "0.5x (960×540)", then say the pixels it draws; min: { width, height },
 * the smallest size it can draw: a Scale that would ask for less asks for the smallest of that shape, and its label says so); and, for a game that
 * gives them (see canvasVideoModel), frameRate: { choices, dflt, set(value) } and
 * light: { brightness: { dflt, get(), set(percent) }, gamma: { ... }, watch? }, which the game acts on itself (get() answers the game's own number, from 0 to 100, or null for its default).
 * watch: when the game can move them itself (a screen of its own with the same two sliders), the ms between two reads of get() while the game runs, from apply() to stop(): the sliders follow it.
 * aspect: the game has an Aspect ratio (the model has it, and the stage has the bar's buttons for it and for Widescreen filler): the canvas is kept at the shape chosen in the middle of the
 * frame (style.css, .boxed), the game is asked to draw at that size, and Widescreen filler fills the bars with a blurred copy of the game's picture (a video of its canvas).
 * effects: false for a game with no screen effects (see canvasVideoModel): what was saved as its effect is ignored, so the display is not made over the game.
 * load(): the module of the display (display.js), asked for the first time an effect other than Off is chosen.  debounce: the quiet, in ms, after a change of the frame's box before the
 * game is asked for a size again.
 * Returns { apply(), refresh(), display, stop(), start() }.  The page calls apply() once the game is up: it is then asked for the size of the choice (not before: there is nothing to ask)
 * and given the Frame rate.  A game that is at Full, with no shape of its own, and has never been asked is not asked at all, so a player who touches nothing costs the game nothing.  After
 * that the game is asked again whenever the choice or the frame's box changes: the game takes the size of the window again on its own when the window changes (the engine does), so the
 * shell says it once more.  refresh() sets Brightness and Gamma from the game again (another game, or another saved setting, started).
 */
export function bindCanvasVideo(core, { picture = null, aspect = false, effects = true, load = () => import('./display.js'), debounce = 100 } = {}) {
  const { el, prefs } = core;
  const light = picture?.light ?? null, rate = picture?.frameRate ?? null;

  // ---- Performance mode: while it is on nothing copies the game's picture on every frame (no screen effect, no scaler, no Widescreen filler); what was chosen is kept and comes back. It is off
  // until the player turns it on (kept as performance); the offer of it below (performancehint) never turns it on. A game with no screen effects (effects: false) has no such copy and no row.
  const modeButton = effects ? el.performance : null;
  let lowPower = !!modeButton && prefs.get('performance', '0') === '1';

  // ---- Screen effect and Scaler: what the display draws over the game's canvas
  let display = null, effect = effects ? effectOf(prefs.get('effect', 'off')) : 'off', wanted = 0, stopped = false;
  let scaler = picture && el.scaling ? scalerOf(prefs.get('scaling', 'pixel')) : 'pixel';
  // a screen effect, or else FSR 1 (which sharpens at 1x too) or another scaler for a picture smaller than the window, or else nothing (the game's canvas as the browser shows it)
  const smaller = () => !!(picture && el.picturesize && divisorOf(el.picturesize.value) > 1);
  const showing = () => (lowPower ? null : effect !== 'off' ? effect : scaler === 'fsr' || (scaler !== 'pixel' && smaller()) ? scaler : null);
  // cleanEdge's settings, kept as a 320x200 game keeps them (video.js)
  const number = Number(prefs.get('ce-width', '1')), colour = String(prefs.get('ce-color', '')).toLowerCase();
  const cleanEdge = { slopes: prefs.get('ce-slopes', '1') === '1', width: Number.isFinite(number) ? Math.min(2, Math.max(0, number)) : 1, color: /^#[0-9a-f]{6}$/.test(colour) ? colour : '#ffffff' };
  const fail = (message) => {
    const wasScaler = effect === 'off' && showing() !== null;
    if (wasScaler) {
      scaler = 'pixel';
      el.scaling.value = 'pixel';
      prefs.set('scaling', 'pixel');
    } else {
      effect = 'off';
      if (el.effect) el.effect.value = 'off';
      prefs.set('effect', 'off');
    }
    display?.hide();
    core.toast(`${wasScaler ? 'Scaler' : 'Screen effect'}: ${message}`, 4000);
    if (!wasScaler && showing()) present();
  };
  async function present() {
    const name = showing(), turn = ++wanted;
    if (!name) { display?.hide(); syncWatch(); return; }
    if (!display) {
      let module;
      try { module = await load(); } catch (error) { return fail(error?.message || 'the effects could not be loaded'); }
      if (turn !== wanted) return;                                          // (another choice came while the code loaded)
      display = module.createDisplay({ frame: el.frame, source: el.canvas, onProblem: fail });
      display.cleanEdge(cleanEdge);
      if (stopped) display.pause();                                         // (the game has ended already)
    }
    display.show(name);
    syncWatch();
  }
  if (el.effect) {
    el.effect.value = effect;
    el.effect.addEventListener('change', () => {
      effect = effectOf(el.effect.value);
      prefs.set('effect', effect);
      present();
    });
  }
  if (picture && el.ceSlopes && el.ceWidth && el.ceColor) {
    const show = () => { core.toggle(el.ceSlopes, cleanEdge.slopes); el.ceWidth.value = String(cleanEdge.width); el.ceColor.value = cleanEdge.color; display?.cleanEdge(cleanEdge); };
    el.ceSlopes.addEventListener('click', () => { cleanEdge.slopes = !cleanEdge.slopes; prefs.set('ce-slopes', cleanEdge.slopes ? '1' : '0'); show(); });
    el.ceWidth.addEventListener('input', () => { cleanEdge.width = Number(el.ceWidth.value); prefs.set('ce-width', String(cleanEdge.width)); show(); });
    el.ceColor.addEventListener('input', () => { cleanEdge.color = el.ceColor.value.toLowerCase(); prefs.set('ce-color', cleanEdge.color); show(); });
    show();
  }
  if (picture && el.scaling) {
    el.scaling.value = scaler;
    el.scaling.addEventListener('change', () => {
      scaler = scalerOf(el.scaling.value);
      prefs.set('scaling', scaler);
      present();
    });
  }

  // ---- Brightness: a filter over the picture, or, for a game that has its own (light), the game's, with its Gamma
  const shine = () => {
    const percent = brightnessOf(el.brightness.value);
    el.frame.classList.toggle('bright', percent !== 100);                  // (at 100 no filter at all: nothing for the browser to do)
    el.frame.style.setProperty('--bright', String(percent / 100));
  };
  const sliders = light ? [[el.brightness, light.brightness], [el.gamma, light.gamma]].filter(([input, v]) => input && v) : [];
  const showLight = () => {
    for (const [input, v] of sliders) {
      const now = v.get?.();
      input.value = String(now === null || now === undefined || !Number.isFinite(Number(now)) ? v.dflt : Math.min(100, Math.max(0, Number(now))));
    }
  };
  // The game moves them as well (its own Video options screen): while it runs they are read from it every light.watch ms, and what moved is said to the settings panel ('refresh' on the
  // slider of the model, which the bar listens for, bar.js), so that its rows move with the game's, whether or not the panel is open. A value that the game cannot give (null) is left alone.
  let watching = 0;
  const follow = () => {
    for (const [input, v] of sliders) {
      const now = v.get?.();
      if (now === null || now === undefined || !Number.isFinite(Number(now))) continue;
      const next = String(Math.min(100, Math.max(0, Number(now))));
      if (input.value !== next) { input.value = next; input.dispatchEvent(new Event('refresh', { bubbles: true })); }
    }
  };
  const watchLight = () => {
    clearInterval(watching);
    watching = light?.watch > 0 && sliders.length ? setInterval(follow, light.watch) : 0;
  };
  if (light) {
    showLight();
    for (const [input, v] of sliders) input.addEventListener('input', () => v.set(Number(input.value)));
  } else if (el.brightness) {
    el.brightness.value = String(brightnessOf(prefs.get('brightness', '100')));
    shine();
    el.brightness.addEventListener('input', () => {
      prefs.set('brightness', String(brightnessOf(el.brightness.value)));
      shine();
    });
  }

  // ---- Renderer: the choice of a game that has more than one, kept here; the game is told when the player picks another, and reads what is kept (prefs 'renderer') as it starts
  const drawer = typeof picture?.renderer === 'object' ? picture.renderer : null;
  const drawerOf = (value) => (drawer.choices.some((c) => c.value === value) ? value : drawer.dflt);
  if (drawer && el.renderer) {
    el.renderer.value = drawerOf(prefs.get('renderer', drawer.dflt));
    el.renderer.addEventListener('change', () => {
      const value = drawerOf(el.renderer.value);
      el.renderer.value = value;
      prefs.set('renderer', value);
      drawer.set(value);
    });
  }

  // ---- Frame rate: a choice of the game's, kept here and given to the game when it is up and at every change
  const rateOf = (value) => (rate && rate.choices.some((c) => c.value === value) ? value : rate?.dflt);
  if (rate && el.smooth) {
    el.smooth.value = rateOf(prefs.get('framerate', rate.dflt));
    el.smooth.addEventListener('change', () => {
      const value = rateOf(el.smooth.value);
      el.smooth.value = value;
      prefs.set('framerate', value);
      rate.set(value);
    });
  }

  // the choice that follows the screen says the rate of the screen in its name, as the display rate of Raptor's list does: read from the animation frames while the game runs
  const displayOption = el.smooth ? [...el.smooth.options].find((o) => o.hasAttribute('data-display')) : null;
  let measuring = 0;
  const measure = () => {
    if (!displayOption || measuring) return;
    const meter = createRateMeter(), name = displayOption.textContent, win = el.frame.ownerDocument.defaultView;
    const tick = (t) => {
      const hz = meter.note(t);
      if (hz) displayOption.textContent = `${name} (${hz} fps)`;
      measuring = win.requestAnimationFrame(tick);
    };
    measuring = win.requestAnimationFrame(tick);
  };
  const stopMeasuring = () => { if (measuring) el.frame.ownerDocument.defaultView.cancelAnimationFrame(measuring); measuring = 0; };

  // ---- Aspect ratio and Widescreen filler
  let shape = aspect && el.aspect && el.shape ? aspectOf(prefs.get('aspect', 'fill')) : 'fill';
  let wide = prefs.get('wide', '0') === '1', filler = null;
  const ratio = () => ratioOf(shape);
  function applyFiller() {
    const on = wide && ratio() > 0 && !lowPower;                           // (Performance mode keeps the choice, and the filler is off while it is on)
    el.frame.classList.toggle('wide', on);
    if (el.wide) core.toggle(el.wide, wide && !lowPower);
    if (on && !filler) {
      const video = el.frame.ownerDocument.createElement('video');
      video.className = 'filler';
      video.muted = true;
      video.playsInline = true;
      video.setAttribute('aria-hidden', 'true');
      try {
        video.srcObject = el.canvas.captureStream();
        video.play().catch(() => {});
        el.frame.prepend(video);                                           // (under the game's canvas: it is first in the frame)
        filler = video;
      } catch { /* a canvas that cannot be captured has no filler */ }
    } else if (!on && filler) {
      filler.srcObject?.getTracks().forEach((track) => track.stop());
      filler.remove();
      filler = null;
    }
  }
  function applyAspect() {
    const choice = ASPECT_CHOICES.find((c) => c.id === shape);
    el.frame.classList.toggle('boxed', ratio() > 0);
    el.frame.style.setProperty('--ratio', String(ratio()));
    core.setLabel(el.aspect, `Aspect ratio: ${choice.label}`);
    el.shape.value = shape;
    prefs.set('aspect', shape);
    applyFiller();
  }
  if (aspect && el.aspect && el.shape) {
    applyAspect();
    el.aspect.addEventListener('click', () => { shape = nextAspect(shape); applyAspect(); syncWatch(); ask(); el.canvas.focus(); });
    el.shape.addEventListener('change', () => { shape = aspectOf(el.shape.value); applyAspect(); syncWatch(); ask(); el.canvas.focus(); });
    if (el.wide) el.wide.addEventListener('click', () => { wide = !wide; prefs.set('wide', wide ? '1' : '0'); applyFiller(); syncWatch(); el.canvas.focus(); });
  }

  // ---- Scale
  let up = false, asked = false, timer = 0;
  // the labels of the Scale list say the resolution each one gives, "0.5x (960×540)", for the box of the picture as it is now (the frame, or the part of it that the Aspect ratio gives it), and
  // are the plain labels while the frame has no box. The list is made again by the panel each time it opens, so this runs whenever the choice or the box changes (ask() below)
  const labels = el.picturesize ? new Map([...el.picturesize.options].map((o) => [o.value, o.textContent])) : null;
  const pictureBox = () => (el.frame.clientWidth && el.frame.clientHeight ? fitBox({ width: el.frame.clientWidth, height: el.frame.clientHeight }, ratio()) : null);
  function showSizes() {
    if (!picture || !el.picturesize) return;
    const box = pictureBox(), density = Number(picture.density?.()) > 0 ? Number(picture.density()) : 1;
    for (const option of el.picturesize.options) option.textContent = sizeLabel(labels.get(option.value), box, { divisor: divisorOf(option.value), density, min: picture.min });
  }
  function ask() {
    showSizes();
    if (!picture || !up || !el.picturesize) return;
    if (!el.frame.clientWidth || !el.frame.clientHeight) return;            // (the stage is hidden: the box is asked for when it is back, the observer below says so)
    const divisor = divisorOf(el.picturesize.value);
    if (divisor === 1 && !asked && ratio() === 0) return;
    // in CSS pixels: the box of the picture (the frame's, or the part of it that the Aspect ratio gives the canvas) over the divisor, with no device pixel ratio in it. A game that draws at
    // device resolution multiplies by the ratio itself (the Xash3D engine does: its canvas is the size of its window times the ratio, so its own Full is the box times the ratio, and a
    // third of the box is a third of that), and one that does not has the browser stretch what it draws. (Sent as device pixels, Third drew 1.5 times too many pixels at a ratio of
    // 1.5, and Full after Third 2.25 times: seen on the real engine.)
    const box = pictureBox();
    const { width, height } = pictureSize({ width: box.width, height: box.height, divisor, min: picture.min });
    asked = true;
    picture.size(width, height);
  }
  // a picture smaller than the window is stretched with sharp pixels (style.css, .chunky); at Full the browser keeps doing what it did
  const chunk = () => el.frame.classList.toggle('chunky', divisorOf(el.picturesize.value) > 1);
  if (picture && el.picturesize) {
    el.picturesize.value = String(divisorOf(prefs.get('picturesize', '1')));
    chunk();
    showSizes();
    el.picturesize.addEventListener('change', () => {
      prefs.set('picturesize', String(divisorOf(el.picturesize.value)));
      chunk();
      ask();
      present();                                                            // (a scaler is for a picture smaller than the window)
    });
    const later = () => { clearTimeout(timer); timer = setTimeout(ask, debounce); };
    if (typeof ResizeObserver === 'function') new ResizeObserver(later).observe(el.frame);
    // the engine takes the size of the screen itself when the page goes fullscreen (and the one of the window when it leaves): the shell says its own once more, after it
    el.frame.ownerDocument.addEventListener('fullscreenchange', later);
  }
  // ---- Performance mode: its button, and the rows that it greys (the effect, the Scaler and the filler say why, and have their own help back when it is off)
  const originals = new Map();
  const reword = (node, read, write, reason) => {
    if (!originals.has(node)) originals.set(node, read(node));
    write(node, lowPower ? `${reason} ${originals.get(node)}` : originals.get(node));
  };
  function syncMode() {
    core.toggle(modeButton, lowPower);
    for (const select of [el.effect, el.scaling]) {
      if (!select) continue;
      const label = select.closest?.('label');
      if (label) reword(label, (n) => n.title, (n, text) => { n.title = text; }, OFF_BY_PERFORMANCE);
      select.disabled = lowPower;
    }
    if (el.wide) {
      const help = el.wide.querySelector?.('.tip-help');
      if (help) reword(help, (n) => n.textContent, (n, text) => { n.textContent = text; }, FILLER_OFF_BY_PERFORMANCE);
      el.wide.disabled = lowPower;
    }
  }
  if (modeButton) {
    syncMode();
    modeButton.addEventListener('click', () => {
      lowPower = !lowPower;
      prefs.set('performance', lowPower ? '1' : '0');
      syncMode();
      applyFiller();
      present();                                                            // (nothing shows while it is on; what was chosen shows again when it is off)
      syncWatch();
      el.canvas.focus();
    });
  }

  // ---- The offer: a page that has a screen effect, a scaler or the filler on and cannot keep up (seconds below 30 a second, or below 45 and less than half of its best: slow-watch.js)
  // is told once that Performance mode turns them off. It is only told: it is never turned on for the player, and the offer is not made again in this browser (performancehint).
  let hinted = prefs.get('performancehint', '') === '1', slow = null, slowFrame = 0;
  function syncWatch() {
    const win = el.frame.ownerDocument.defaultView;
    const should = !!modeButton && up && !stopped && !lowPower && !hinted && (!!showing() || !!filler);
    if (should && !slowFrame) {
      slow = createSlowWatch();
      const step = (t) => { slowFrame = win.requestAnimationFrame(step); if (slow.note(t)) offer(); };
      slowFrame = win.requestAnimationFrame(step);
    } else if (!should && slowFrame) {
      win.cancelAnimationFrame(slowFrame);
      slowFrame = 0;
    }
  }
  function offer() {
    hinted = true;
    prefs.set('performancehint', '1');
    syncWatch();
    core.toast(SLOW_TOAST, 9000);
  }

  if (showing()) present();                                                 // (what was chosen before: the Scale is set by now)

  return {
    apply() { up = true; ask(); if (rate) rate.set(rateOf(prefs.get('framerate', rate.dflt))); watchLight(); measure(); syncWatch(); },
    refresh() { showLight(); },
    get display() { return display; },
    /** The game has ended: the display stops copying (its effect stays on the last picture), and nothing is read from the game. */
    stop() { stopped = true; display?.pause(); filler?.pause(); clearInterval(watching); watching = 0; stopMeasuring(); syncWatch(); },
    /** The game runs (again). */
    start() { stopped = false; display?.resume(); filler?.play().catch(() => {}); if (up) { watchLight(); measure(); } syncWatch(); },
  };
}
