// xBR at 3x and 4x, in the dialect of scaler-shaders.js: the "XBRnX family of filters by Hyllian" as PixelFilterJS has them (Dael, 2019, MIT, js/filters/xbr.js: _Kernel3X
// and _Kernel4Xv2, with alpha blending on and, for 3x, its extended test, UseOriginalImplementation = false), which Hyllian's xBR is the origin of (MIT).  Hyllian's 2x is
// in scaler-shaders.js (xbr, xbra; kernel2Xv5 of xBRjs).
//
// The way of the originals: every picture pixel starts as n x n copies of itself; four kernels in turn (the same code, the neighbours turned a quarter each time: the corner
// at the bottom right, top right, top left, bottom left) look at the corner of the pixel they are for, and where it is an edge they change a few of the n x n pixels, mixing
// with what an earlier kernel has left there (a kernel reads the pixels it changes, so the order matters: this shader runs all four, in order, on the n x n pixels of the
// picture pixel and gives the one it is asked for).
//
// The colour tests are those of PixelFilterJS: the difference of two colours is 48 |dY| + 6 |dV| + 7 |dU| with whole-number Y, U, V (its Luminance and ChromaU/V, whose
// fractions are cut off: here worked out exactly in whole numbers, since a float of the card cannot be trusted at the .0 of an exact grey), and two colours are alike when
// Y differs by 48 at most, its ChromaV by 6 and its ChromaU by 7 (what its "Color Threshold" switch does).  Alpha is not part of the tests (as in the original) but two pixels
// that are not the same ARGB are not equal for the first test of a kernel.

const XN_COMMON = `
float xnlum(vec4 c) { return floor((299.0 * c.r + 587.0 * c.g + 114.0 * c.b) / 1000.0); }
float xnchu(vec4 c) { return floor((15625.0 * c.r - 13084.0 * c.g - 2541.0 * c.b + 3984375.0) / 31250.0); }
float xnchv(vec4 c) { return floor((-5273.0 * c.r - 10352.0 * c.g + 15625.0 * c.b + 3984375.0) / 31250.0); }
float xnd(vec4 a, vec4 b) { return 48.0 * abs(xnlum(a) - xnlum(b)) + 6.0 * abs(xnchv(a) - xnchv(b)) + 7.0 * abs(xnchu(a) - xnchu(b)); }
bool xnl(vec4 a, vec4 b) {
  if (abs(xnlum(a) - xnlum(b)) > 48.0) { return false; }
  if (abs(xnchv(a) - xnchv(b)) > 6.0) { return false; }
  return abs(xnchu(a) - xnchu(b)) <= 7.0;
}
vec4 xnmix(vec4 a, vec4 b, float qa, float qb) { return floor((a * qa + b * qb) / (qa + qb)); }
vec4 xn32(vec4 d, vec4 s) { return xnmix(d, s, 7.0, 1.0); }
vec4 xn64(vec4 d, vec4 s) { return xnmix(d, s, 3.0, 1.0); }
vec4 xn128(vec4 d, vec4 s) { return floor((d + s) / 2.0); }
vec4 xn192(vec4 d, vec4 s) { return xnmix(d, s, 1.0, 3.0); }
vec4 xn224(vec4 d, vec4 s) { return xnmix(d, s, 1.0, 7.0); }
`;

// the 21 pixels around the pixel: a1 b1 c1 / a0 pa pb pc c4 / d0 pd pe pf f4 / g0 pg ph pi i4 / g5 h5 i5
const XN_TAPS = [['a1', -1, -2], ['b1', 0, -2], ['c1', 1, -2], ['a0', -2, -1], ['pa', -1, -1], ['pb', 0, -1], ['pc', 1, -1], ['c4', 2, -1], ['d0', -2, 0], ['pd', -1, 0], ['pe', 0, 0],
  ['pf', 1, 0], ['f4', 2, 0], ['g0', -2, 1], ['pg', -1, 1], ['ph', 0, 1], ['pi', 1, 1], ['i4', 2, 1], ['g5', -1, 2], ['h5', 0, 2], ['i5', 1, 2]];
const XN_READ = XN_TAPS.map(([n, x, y]) => `  vec4 ${n} = P(${x}.0, ${y}.0);`).join('\n');

// the four kernels' arguments, in the order the originals call them: (pe, pi, ph, pf, pg, pc, pd, pb, f4, i4, h5, i5) turned by a quarter each time
const XN_ROUNDS = [
  ['pe', 'pi', 'ph', 'pf', 'pg', 'pc', 'pd', 'pb', 'f4', 'i4', 'h5', 'i5'],
  ['pe', 'pc', 'pf', 'pb', 'pi', 'pa', 'ph', 'pd', 'b1', 'c1', 'f4', 'c4'],
  ['pe', 'pa', 'pb', 'pd', 'pc', 'pg', 'pf', 'ph', 'd0', 'a0', 'b1', 'a1'],
  ['pe', 'pg', 'pd', 'ph', 'pa', 'pi', 'pb', 'pf', 'h5', 'g5', 'd0', 'g0'],
];

// the test of a kernel: 3x has the extended one (UseOriginalImplementation false), 4x the plain one
const stateOf = (n, k, a) => {
  const [pe, pi, ph, pf, pg, pc, pd, pb, f4, i4, h5, i5] = a;
  const like = (p, q) => `xnl(${p}, ${q})`;
  const unlike = (p, q) => `!xnl(${p}, ${q})`;
  const rest = n === 3
    ? `((${unlike(pf, pb)} && ${unlike(pf, pc)}) || (${unlike(ph, pd)} && ${unlike(ph, pg)}) || (${like(pe, pi)} && ((${unlike(pf, f4)} && ${unlike(pf, i4)}) || (${unlike(ph, h5)} && ${unlike(ph, i5)}))) || ${like(pe, pg)} || ${like(pe, pc)})`
    : `((${unlike(pf, pb)} && ${unlike(ph, pd)}) || (${like(pe, pi)} && (${unlike(pf, i4)} && ${unlike(ph, i5)})) || ${like(pe, pg)} || ${like(pe, pc)})`;
  return `ev${k} < iv${k} && ${rest}`;
};

// 3x: a kernel is (n2, n5, n6, n7, n8) of the pixels P[1..9], row by row
const D3 = [[3, 6, 7, 8, 9], [1, 2, 9, 6, 3], [7, 4, 3, 2, 1], [9, 8, 1, 4, 7]];
// 4x: (n15, n14, n11, n3, n7, n10, n13, n12) of the pixels P[1..16]
const D4 = [[16, 15, 12, 4, 8, 11, 14, 13], [4, 8, 3, 1, 2, 7, 12, 16], [1, 2, 5, 13, 9, 6, 3, 4], [13, 9, 14, 16, 15, 10, 5, 1]];

function kernel3(k, a, [n2, n5, n6, n7, n8]) {
  const [pe, pi, ph, pf, pg, pc, pd, pb] = a;
  const d = (n) => `d${n}`;
  return `
  if (ne(${pe}, ${ph}) && ne(${pe}, ${pf})) {
    float ev${k} = (xnd(${pe}, ${pc}) + xnd(${pe}, ${pg}) + xnd(${pi}, ${a[10]}) + xnd(${pi}, ${a[8]})) + xnd(${ph}, ${pf}) * 4.0;
    float iv${k} = (xnd(${ph}, ${pd}) + xnd(${ph}, ${a[11]}) + xnd(${pf}, ${a[9]}) + xnd(${pf}, ${pb})) + xnd(${pe}, ${pi}) * 4.0;
    vec4 px${k} = ${ph};
    if (xnd(${pe}, ${pf}) <= xnd(${pe}, ${ph})) { px${k} = ${pf}; }
    if (${stateOf(3, k, a)}) {
      float ke${k} = xnd(${pf}, ${pg});
      float ki${k} = xnd(${ph}, ${pc});
      bool ex2${k} = ne(${pe}, ${pc}) && ne(${pb}, ${pc});
      bool ex3${k} = ne(${pe}, ${pg}) && ne(${pd}, ${pg});
      bool l${k} = ke${k} * 2.0 <= ki${k} && ex3${k};
      bool u${k} = ke${k} >= ki${k} * 2.0 && ex2${k};
      if (l${k} && u${k}) {
        ${d(n7)} = xn192(${d(n7)}, px${k});
        ${d(n6)} = xn64(${d(n6)}, px${k});
        ${d(n5)} = ${d(n7)};
        ${d(n2)} = ${d(n6)};
        ${d(n8)} = px${k};
      } else if (l${k}) {
        ${d(n7)} = xn192(${d(n7)}, px${k});
        ${d(n5)} = xn64(${d(n5)}, px${k});
        ${d(n6)} = xn64(${d(n6)}, px${k});
        ${d(n8)} = px${k};
      } else if (u${k}) {
        ${d(n5)} = xn192(${d(n5)}, px${k});
        ${d(n7)} = xn64(${d(n7)}, px${k});
        ${d(n2)} = xn64(${d(n2)}, px${k});
        ${d(n8)} = px${k};
      } else {
        ${d(n8)} = xn224(${d(n8)}, px${k});
        ${d(n5)} = xn32(${d(n5)}, px${k});
        ${d(n7)} = xn32(${d(n7)}, px${k});
      }
    } else if (ev${k} <= iv${k}) {
      ${d(n8)} = xn128(${d(n8)}, px${k});
    }
  }`;
}

function kernel4(k, a, [n15, n14, n11, n3, n7, n10, n13, n12]) {
  const [pe, pi, ph, pf, pg, pc, pd, pb] = a;
  const d = (n) => `d${n}`;
  return `
  if (ne(${pe}, ${ph}) && ne(${pe}, ${pf})) {
    float ev${k} = (xnd(${pe}, ${pc}) + xnd(${pe}, ${pg}) + xnd(${pi}, ${a[10]}) + xnd(${pi}, ${a[8]})) + xnd(${ph}, ${pf}) * 4.0;
    float iv${k} = (xnd(${ph}, ${pd}) + xnd(${ph}, ${a[11]}) + xnd(${pf}, ${a[9]}) + xnd(${pf}, ${pb})) + xnd(${pe}, ${pi}) * 4.0;
    vec4 px${k} = ${ph};
    if (xnd(${pe}, ${pf}) <= xnd(${pe}, ${ph})) { px${k} = ${pf}; }
    if (${stateOf(4, k, a)}) {
      float ke${k} = xnd(${pf}, ${pg});
      float ki${k} = xnd(${ph}, ${pc});
      bool ex2${k} = ne(${pe}, ${pc}) && ne(${pb}, ${pc});
      bool ex3${k} = ne(${pe}, ${pg}) && ne(${pd}, ${pg});
      bool l${k} = ke${k} * 2.0 <= ki${k} && ex3${k};
      bool u${k} = ke${k} >= ki${k} * 2.0 && ex2${k};
      if (l${k} || u${k}) {
        if (l${k}) {
          ${d(n11)} = xn192(${d(n11)}, px${k});
          ${d(n13)} = xn192(${d(n13)}, px${k});
          ${d(n10)} = xn64(${d(n10)}, px${k});
          ${d(n12)} = xn64(${d(n12)}, px${k});
          ${d(n14)} = px${k};
          ${d(n15)} = px${k};
        }
        if (u${k}) {
          ${d(n14)} = xn192(${d(n14)}, px${k});
          ${d(n7)} = xn192(${d(n7)}, px${k});
          ${d(n10)} = xn64(${d(n10)}, px${k});
          ${d(n3)} = xn64(${d(n3)}, px${k});
          ${d(n11)} = px${k};
          ${d(n15)} = px${k};
        }
      } else {
        ${d(n11)} = xn128(${d(n11)}, px${k});
        ${d(n14)} = xn128(${d(n14)}, px${k});
        ${d(n15)} = px${k};
      }
    } else if (ev${k} <= iv${k}) {
      ${d(n15)} = xn128(${d(n15)}, px${k});
    }
  }`;
}

function xbrn(n) {
  const count = n * n;
  const decl = Array.from({ length: count }, (_, i) => `  vec4 d${i + 1} = pe;`).join('\n');
  const rounds = XN_ROUNDS.map((a, k) => (n === 3 ? kernel3(k + 1, a, D3[k]) : kernel4(k + 1, a, D4[k]))).join('\n');
  const pick = Array.from({ length: count }, (_, i) => (i === count - 1 ? `  return d${i + 1};` : `  if (o < ${i}.5) { return d${i + 1}; }`)).join('\n');
  return `${XN_COMMON}
vec4 scale(float sx, float sy) {
${XN_READ}
${decl}
${rounds}
  float o = sx + ${n}.0 * sy;
${pick}
}
`;
}

export const SCALERS_XBRN = {
  scalers: { xbr3x: xbrn(3), xbr4x: xbrn(4) },
  ids: { xbr3x: 73, xbr4x: 74 },
  anyScale: [],
  out: { xbr3x: 3, xbr4x: 4 },
};
