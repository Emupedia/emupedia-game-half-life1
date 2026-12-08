// The Aspect ratio of a game that draws its own canvas (canvas-video.js): the shape of the picture in the window. Stretch to fill is the default and takes the whole window, as such a
// game always did; the others keep the picture at their shape in the middle of the window, and the game is asked to draw at that size (the Picture size setting divides it), so that
// nothing is drawn that is not seen. The bars at the sides of a wide window can be filled by Widescreen filler. (Raptor's Aspect ratio, with its three choices of a 320x200 picture, is video.js.)

/** The choices, in the order of the list and of the bar's button: id (kept in the prefs), label, what it does. */
export const ASPECT_CHOICES = [
  { id: 'fill', label: 'Stretch to fill', ratio: 0, help: 'The picture takes the whole window whatever its shape: an ultrawide screen gets a very wide picture. The default.' },
  { id: '4:3', label: '4:3 (original)', ratio: 4 / 3, help: 'The shape of the screens that games were made for when this one was: the picture in the middle of the window, with bars at the sides of a wide one.' },
  { id: '16:10', label: '16:10', ratio: 16 / 10, help: 'The shape of many laptop screens: a little wider than 4:3, with bars at the sides of a wider window.' },
  { id: '16:9', label: '16:9', ratio: 16 / 9, help: 'The shape of a television or a monitor: with bars at the sides of an ultrawide window, and above and below a tall one.' },
  { id: '21:9', label: '21:9', ratio: 21 / 9, help: 'An ultrawide picture: bars above and below it in a window of the shape of a monitor.' },
];

/** What a saved or given choice means: its id, or `fill` (Stretch to fill) for anything else. */
export function aspectOf(value) {
  return typeof value === 'string' && ASPECT_CHOICES.some((c) => c.id === value) ? value : 'fill';
}

/** The width over the height of a choice, or 0 for Stretch to fill (and for anything that is no choice). */
export function ratioOf(id) {
  return ASPECT_CHOICES.find((c) => c.id === id)?.ratio ?? 0;
}

/** The choice after this one, for the button of the bar: the list goes round. */
export function nextAspect(id) {
  const at = ASPECT_CHOICES.findIndex((c) => c.id === aspectOf(id));
  return ASPECT_CHOICES[(at + 1) % ASPECT_CHOICES.length].id;
}

/** The box a picture of a ratio takes in a frame (width and height in pixels): as large as fits, whole pixels, at least one each way. A ratio of 0 takes the whole frame. */
export function fitBox({ width, height }, ratio) {
  const whole = (n) => Math.max(1, Math.round(n));
  if (!ratio || width <= 0 || height <= 0) return { width: whole(width), height: whole(height) };
  return width / height > ratio ? { width: whole(height * ratio), height: whole(height) } : { width: whole(width), height: whole(width / ratio) };
}
