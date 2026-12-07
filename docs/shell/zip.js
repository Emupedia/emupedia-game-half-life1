// A minimal ZIP writer and reader.  The writer stores files as they are (no compression: the game's saved pilots are a few hundred bytes), names in
// UTF-8, one local header and one central directory entry for each: enough for any unzip tool to open what the page exports (bar.js, Saved Data).  The
// reader takes what the page exported and what other tools make of the same files: stored or deflated entries (the browser's own DecompressionStream
// inflates them), no encryption, no ZIP64.

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

/** The CRC-32 of the bytes, as ZIP and PNG have it. */
export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** @param {{name: string, bytes: Uint8Array}[]} files  @param {Date} when the date and time every file gets
 * @returns {Uint8Array} the ZIP file */
export function makeZip(files, when = new Date()) {
  const enc = new TextEncoder();
  const time = (when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1);             // MS-DOS time and date, as ZIP has them
  const date = ((when.getFullYear() - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate();
  const parts = [], central = [];
  let offset = 0;
  for (const { name, bytes } of files) {
    const nameBytes = enc.encode(name), crc = crc32(bytes);
    const local = new Uint8Array(30 + nameBytes.length), lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);          // local file header
    lv.setUint16(4, 20, true);                  // version needed
    lv.setUint16(6, 0x0800, true);              // flags: the name is UTF-8
    lv.setUint16(8, 0, true);                   // stored
    lv.setUint16(10, time, true);
    lv.setUint16(12, date, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, bytes.length, true);       // size packed
    lv.setUint32(22, bytes.length, true);       // size unpacked
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    parts.push(local, bytes);

    const entry = new Uint8Array(46 + nameBytes.length), cv = new DataView(entry.buffer);
    cv.setUint32(0, 0x02014b50, true);          // central directory entry
    cv.setUint16(4, 20, true);                  // version made by
    cv.setUint16(6, 20, true);                  // version needed
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, time, true);
    cv.setUint16(14, date, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, bytes.length, true);
    cv.setUint32(24, bytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);             // where its local header is
    entry.set(nameBytes, 46);
    central.push(entry);
    offset += local.length + bytes.length;
  }
  const centralSize = central.reduce((n, e) => n + e.length, 0);
  const end = new Uint8Array(22), ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);            // end of central directory
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  const all = [...parts, ...central, end];
  const zip = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of all) { zip.set(p, at); at += p.length; }
  return zip;
}

// Inflates data and gives the bytes, or null when they are more than limit (the header of the entry said how many there would be: a file that lies about it, a deflate bomb, is
// stopped when it passes that, not when it has filled the memory) or are not deflate at all.
async function inflateRaw(data, limit) {
  const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > limit) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

/** The files of a ZIP file, as {name, path, bytes}; the name is the last part of the path inside the ZIP, the path all of it (with slashes).
 * @param {Uint8Array} bytes the ZIP file
 * @param {(name: string, size: number, path: string) => boolean} want says which files to unpack by name (the last part of the path), size (unpacked) and path (a game that
 *   keeps its files in folders, as Half-Life's export does, tells them apart by it), so that
 *   files nobody looks at are not inflated; folders and the files that are not wanted are skipped
 * @param {number} maxSize the largest unpacked size of one file taken, as a guard against a file that is enormous (the default takes a SoundFont of Raptor's export; a game that knows
 *   its files are smaller says so with data.limits, bar.js)
 * @param {number} maxTotal the most the files that are wanted may come to together (by what their headers say; a file that inflates to more than its header says is damaged)
 * @throws {Error} when it is not a ZIP file, or is encrypted, ZIP64, damaged, or has a file larger than maxSize, or files that come to more than maxTotal, that are wanted */
export async function readZip(bytes, want = () => true, maxSize = 512 * 1048576, maxTotal = 1024 * 1048576) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;                                                                    // the end of central directory record: the last one, up to 64 KB from the end
  for (let i = bytes.length - 22; i >= 0 && i >= bytes.length - 22 - 65535; i--) if (dv.getUint32(i, true) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error('this is not a ZIP file');
  const count = dv.getUint16(end + 10, true);
  let at = dv.getUint32(end + 16, true);
  if (count === 0xffff || at === 0xffffffff) throw new Error('ZIP64 files are not supported');
  const dec = new TextDecoder(), out = [];
  let total = 0;
  for (let n = 0; n < count; n++) {
    if (at + 46 > bytes.length || dv.getUint32(at, true) !== 0x02014b50) throw new Error('the ZIP file is damaged');
    const flags = dv.getUint16(at + 8, true), method = dv.getUint16(at + 10, true), crc = dv.getUint32(at + 16, true);
    const packed = dv.getUint32(at + 20, true), size = dv.getUint32(at + 24, true);
    const nameLen = dv.getUint16(at + 28, true), extraLen = dv.getUint16(at + 30, true), commentLen = dv.getUint16(at + 32, true), local = dv.getUint32(at + 42, true);
    const path = dec.decode(bytes.subarray(at + 46, at + 46 + nameLen));
    at += 46 + nameLen + extraLen + commentLen;
    const slashed = path.replace(/\\/g, '/');                                      // (whichever slash it was packed with)
    const name = slashed.split('/').pop();                                         // (the folders in the ZIP file are not part of the name: they are in the path)
    if (!name || /[\\/]$/.test(path) || !want(name, size, slashed)) continue;
    if (flags & 1) throw new Error(`${name} is encrypted`);
    if (size > maxSize) throw new Error(`${name} is too large (${Math.round(size / 1048576)} MB)`);
    total += size;
    if (total > maxTotal) throw new Error(`the files in the ZIP file are too large (${Math.round(total / 1048576)} MB)`);
    if (local + 30 > bytes.length || dv.getUint32(local, true) !== 0x04034b50) throw new Error('the ZIP file is damaged');
    const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
    if (start + packed > bytes.length) throw new Error('the ZIP file is damaged');
    const data = bytes.subarray(start, start + packed);
    let file;
    if (method === 0) file = data.slice();
    else if (method === 8) file = await inflateRaw(data, size);
    else throw new Error(`${name} is packed in a way this page cannot unpack (method ${method})`);
    if (!file || file.length !== size || crc32(file) !== crc) throw new Error(`${name} is damaged`);
    out.push({ name, path: slashed, bytes: file });
  }
  return out;
}
