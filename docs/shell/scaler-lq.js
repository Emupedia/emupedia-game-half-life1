// LQ2x, LQ3x and LQ4x of AdvanceMAME ("derived from the hq effect made by Maxim Stepin"): Copyright (C) 2003, 2004, 2008 Andrea Mazzoleni; GNU General Public License, version 2 or
// later.  The cases are those of advance/blit/lq2x.dat, lq3x.dat and lq4x.dat of AdvanceMAME 3.0 (https://github.com/amadvance/advancemame, the last release that has them),
// read by tools/gen-lq.mjs into lq-table.js.  The JavaScript port in PixelFilterJS (Dael, 2019, MIT, js/filters/lqnx.js) is the other reference of the tests.
//
// Like hq2x, hq3x and hq4x (scaler-shaders.js): the neighbours of the pixel that differ from it make a case (0 .. 255); the table says what each of the n x n pixels of the result
// is made of (one of the nine pixels, or a mix of two or three of them) and which test (do two neighbours differ?) chooses between two expressions.  What differs from hq: a
// neighbour is "different" when it is not the same colour at all (all four channels), not when YUV says so; the mixes round down, and mix the alpha channel like the others.
//
// The table is a texture of 256 columns and 2 n^2 rows, read with HQ(case, row) of the shader's prelude (the renderers upload it; the shaders are told its rows by hqRows).
import { LQ_MIXES, LQ_TESTS } from './lq-table.js';

const mixes = LQ_MIXES.map(([a, b, c, d], i) => (i === LQ_MIXES.length - 1
  ? `  return lqmix(ca, cb, cc, ${a}.0, ${b}.0, ${c}.0, ${d}.0);`
  : `  if (kind < ${i + 1}.5) { return lqmix(ca, cb, cc, ${a}.0, ${b}.0, ${c}.0, ${d}.0); }`)).join('\n');

const LQ_COMMON = `
vec4 lqpick(float i, vec4 w0, vec4 w1, vec4 w2, vec4 w3, vec4 w4, vec4 w5, vec4 w6, vec4 w7, vec4 w8) {
  if (i < 0.5) { return w0; }
  if (i < 1.5) { return w1; }
  if (i < 2.5) { return w2; }
  if (i < 3.5) { return w3; }
  if (i < 4.5) { return w4; }
  if (i < 5.5) { return w5; }
  if (i < 6.5) { return w6; }
  if (i < 7.5) { return w7; }
  return w8;
}
// the weighted mix of the .dat files: every channel (alpha too) the sum of the weights times the values, divided by the sum of the weights (a power of two) and rounded down
vec4 lqmix(vec4 c1, vec4 c2, vec4 c3, float w1, float w2, float w3, float div) {
  return floor((c1 * w1 + c2 * w2 + c3 * w3) / div);
}
// an expression of the table: kind | a << 4 and b | c << 4; kind 0 is the pixel a, the others the mixes of LQ_MIXES
vec4 lqexpr(float b0, float b1, vec4 w0, vec4 w1, vec4 w2, vec4 w3, vec4 w4, vec4 w5, vec4 w6, vec4 w7, vec4 w8) {
  float kind = b0 - 16.0 * floor(b0 / 16.0);
  float ia = floor(b0 / 16.0);
  float ib = b1 - 16.0 * floor(b1 / 16.0);
  float ic = floor(b1 / 16.0);
  vec4 ca = lqpick(ia, w0, w1, w2, w3, w4, w5, w6, w7, w8);
  if (kind < 0.5) { return ca; }
  vec4 cb = lqpick(ib, w0, w1, w2, w3, w4, w5, w6, w7, w8);
  vec4 cc = lqpick(ic, w0, w1, w2, w3, w4, w5, w6, w7, w8);
${mixes}
}
`;

function lqx(n) {
  const w = (i) => `w${i}`;
  const tests = LQ_TESTS.map(([a, b], i, all) => (i === all.length - 1
    ? `{ d = ne(${w(a)}, ${w(b)}); }`
    : `if (test < ${i}.5) { d = ne(${w(a)}, ${w(b)}); } else `)).join('');
  return `${LQ_COMMON}vec4 scale(float sx, float sy) {
  vec4 w0 = P(-1.0, -1.0);
  vec4 w1 = P(0.0, -1.0);
  vec4 w2 = P(1.0, -1.0);
  vec4 w3 = P(-1.0, 0.0);
  vec4 w4 = P(0.0, 0.0);
  vec4 w5 = P(1.0, 0.0);
  vec4 w6 = P(-1.0, 1.0);
  vec4 w7 = P(0.0, 1.0);
  vec4 w8 = P(1.0, 1.0);
  float pattern = 0.0;
  if (ne(w0, w4)) { pattern += 1.0; }
  if (ne(w1, w4)) { pattern += 2.0; }
  if (ne(w2, w4)) { pattern += 4.0; }
  if (ne(w3, w4)) { pattern += 8.0; }
  if (ne(w5, w4)) { pattern += 16.0; }
  if (ne(w6, w4)) { pattern += 32.0; }
  if (ne(w7, w4)) { pattern += 64.0; }
  if (ne(w8, w4)) { pattern += 128.0; }
  float o = sx + ${n}.0 * sy;
  vec4 t = HQ(pattern, o);
  float test = HQ(pattern, ${n * n}.0 + o).x;
  bool d = false;
  ${tests}
  if (d) { return lqexpr(t.x, t.y, w0, w1, w2, w3, w4, w5, w6, w7, w8); }
  return lqexpr(t.z, t.w, w0, w1, w2, w3, w4, w5, w6, w7, w8);
}
`;
}

export const SCALERS_LQ = {
  scalers: { lq2x: lqx(2), lq3x: lqx(3), lq4x: lqx(4) },
  ids: { lq2x: 56, lq3x: 57, lq4x: 58 },
  anyScale: [],
  out: { lq3x: 3, lq4x: 4 },
  hqRows: { lq2x: 8, lq3x: 18, lq4x: 32 },                  // the rows of their tables (2 n^2): scaler-shaders.js adds these to HQ_ROWS
};
