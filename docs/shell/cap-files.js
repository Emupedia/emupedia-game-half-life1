// Which picture of keys/ shows a key (How to play draws the keys of a game with them). The pictures are the key drawings of Kai Noack's speedflips set (see README.md, Licence), with the
// names that they have there: a file is keys/NAME.svg, and every one of the set is kept, also those that no game asks for yet.
//
// The set has the keys of a US keyboard, as pictures of one key each: a letter or a digit is its own file, a key with two legends is the one of its place ("comma-lt" is the < and the , key, the
// one that the engines call comma), and a key with two files has the left one and the right one (shift, shift-right; alt, alt-right; ctrl, ctrl-2). The number pad has its own keys as on a real
// pad (the digit with Home, End, the arrows, PgUp ... under it, a double wide 0, a "+" two keys tall, which style.css gives its height). Enter and the Enter of the number pad are two keys
// tall on a keyboard and are drawn as text, on a key of the same look, as they were before the set was kept whole.

const FILES = {
  Escape: 'esc', Backspace: 'backspace', Tab: 'tab', CapsLock: 'capslock', ShiftLeft: 'shift', ShiftRight: 'shift-right', ControlLeft: 'ctrl', ControlRight: 'ctrl-2',
  AltLeft: 'alt', AltRight: 'alt-right', Space: 'spacebar', NumLock: 'num-lock', ScrollLock: 'scroll-lock', Pause: 'pause', PrintScreen: 'print',
  Home: 'home', End: 'end', PageUp: 'page-up', PageDown: 'page-down', Insert: 'insert', Delete: 'delete',
  ArrowUp: 'cursor-up', ArrowDown: 'cursor-down', ArrowLeft: 'cursor-left', ArrowRight: 'cursor-right',
  Minus: 'minus', Equal: 'equals-plus', BracketLeft: 'bracket-open', BracketRight: 'bracket-close', Semicolon: 'semicolon-dble', Quote: 'comma', Backquote: 'apostroph',
  Backslash: 'backslash', IntlBackslash: 'backslash', Comma: 'comma-lt', Period: 'period-gt', Slash: 'slash-questionmark',
  NumpadAdd: 'keypad-plus', NumpadSubtract: 'keypad-minus', NumpadMultiply: 'keypad-asterix', NumpadDivide: 'keypad-slash', NumpadDecimal: 'keypad-period',
  MetaLeft: 'win', MetaRight: 'win', OSLeft: 'win', OSRight: 'win', ContextMenu: 'context-menu',
};

/** The file (keys/NAME.svg, without the extension) that shows a key, by its KeyboardEvent.code, or null when the key has none (it is drawn as text). */
export function capFile(code) {
  if (typeof code !== 'string') return null;
  let m;
  if ((m = /^Key([A-Z])$/.exec(code))) return m[1].toLowerCase();
  if ((m = /^Digit(\d)$/.exec(code))) return m[1];
  if (/^F(?:[1-9]|1[0-2])$/.test(code)) return code.toLowerCase();
  if ((m = /^Numpad(\d)$/.exec(code))) return `keypad-${m[1]}`;
  return Object.hasOwn(FILES, code) ? FILES[code] : null;
}
