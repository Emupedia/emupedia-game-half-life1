// Reading and writing the INI file a DOS game keeps its choices in (Apogee-style SETUP.INI: [Section] and Key=value).  The remapping menus of the bar use it
// for the keys and the mouse buttons.  A game's own reader may split a line at "=" and compare the key as it is, so every line is written as Key=value.

const sectionOf = (line) => {
  const h = /^\s*\[(.+?)\]/.exec(line);
  return h ? h[1].toLowerCase() : null;
};

/** The value of `key` in `section` of `text` as a string, or `dflt`. */
export function read(text, section, key, dflt = '') {
  let sec = '';
  for (const line of text.split(/\r?\n/)) {
    const s = sectionOf(line);
    if (s !== null) { sec = s; continue; }
    const m = /^\s*([^=;\s][^=]*?)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && sec === section.toLowerCase() && m[1].toLowerCase() === key.toLowerCase()) return m[2];
  }
  return dflt;
}

/** The same as a whole number (what the C library's atol makes of it), or `dflt`. */
export function readNumber(text, section, key, dflt) {
  const v = Number.parseInt(read(text, section, key, ''), 10);
  return Number.isFinite(v) ? v : dflt;
}

/** `text` with `key` of `section` set to `value` (the key, or the whole section, is added when it is not there). */
export function withValue(text, section, key, value) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  let sec = '', start = -1, done = false;
  for (let i = 0; i < lines.length && !done; i++) {
    const s = sectionOf(lines[i]);
    if (s !== null) { sec = s; if (s === section.toLowerCase() && start < 0) start = i; continue; }
    const m = /^\s*([^=;\s][^=]*?)\s*=/.exec(lines[i]);
    if (sec === section.toLowerCase() && m && m[1].toLowerCase() === key.toLowerCase()) { lines[i] = `${key}=${value}`; done = true; }
  }
  if (!done) {
    if (start >= 0) lines.splice(start + 1, 0, `${key}=${value}`);           // the section has no such key: first in it
    else {                                                                   // no such section: a new one at the end
      while (lines.length && lines[lines.length - 1] === '') lines.pop();
      lines.push('', `[${section}]`, `${key}=${value}`, '');
    }
  }
  return lines.join(eol);
}
