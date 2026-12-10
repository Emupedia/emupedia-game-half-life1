// 2xPM and Edge, two scalers of ScummVM (graphics/scaler/pm.cpp and edge.cpp, GPL 3 or later), as shaders in the dialect of scaler-shaders.js.
//
//   pm2x     2xPM: code of Pablo Medina ("pm", https://web.archive.org/web/20051018114450/http://2xpm.freeservers.com/), fixed for ScummVM by Johannes Schickel ("LordHoto").
//   edge2x   Edge, 2x (the interpolating variant, which is what ScummVM's plugin runs), and
//   edge3x   Edge, 3x: Eric A. Welsh, 2004 ("Another edge-directed 2x/3x anti-aliasing scaler for ScummVM").
// Both are the code of https://github.com/scummvm/scummvm/blob/master/graphics/scaler/pm.cpp and edge.cpp (GPL 3 or later, "either version 3 of the License, or (at your
// option) any later version") for 32 bit pixels with an alpha channel, the ColorMasks<8888> that ScummVM's scaler plugin picks for them.  The shaders give the same pixels
// as that code (checked pixel for pixel against the original files compiled with Emscripten, on the pictures of the shell's tests and on every 3x3 pattern of two and
// three colours), so the arithmetic of the originals is kept exactly: where a C integer is larger than a float can hold (the greyscale tables, the squares of their
// differences, the inertia sums, the distances between colours) a shader computes with two or three whole numbers that a float does hold; where the original uses doubles and
// a polynomial atan (the direction of the edge), the shader decides with the boundaries that polynomial has, from the exact sums.  A shader makes one pixel of the result, so
// the whole detection of the edge runs for each of them (four times for a pixel of the picture at 2x, nine times at 3x): Edge is slow in ScummVM too, and the heaviest scaler
// here (the shader takes a few seconds to compile on WebGL under Windows, about one second on WebGPU).
export const SCALERS_PM = { scalers: {}, ids: { pm2x: 46, edge2x: 47, edge3x: 48 }, anyScale: [], out: { edge3x: 3 } };
const S = SCALERS_PM.scalers;

// ---- 2xPM -------------------------------------------------------------------------------------------------------------------------------------------------
// The original fills four sub-pixels E[0..3] (top left, top right, bottom left, bottom right) of the pixel pE from the 3x3 around it with copies and interpolations of
// 1:1 and 3:1 (per channel, alpha too, rounding down); the shader makes all four in locals and returns the one it was asked for.
S.pm2x = `
vec4 i11(vec4 a, vec4 b) { return floor((a + b) / 2.0); }
vec4 i31(vec4 a, vec4 b) { return floor((3.0 * a + b) / 4.0); }
vec4 scale(float sx, float sy) {
  vec4 pA = P(-1.0, -1.0);
  vec4 pB = P(0.0, -1.0);
  vec4 pC = P(1.0, -1.0);
  vec4 pD = P(-1.0, 0.0);
  vec4 pE = P(0.0, 0.0);
  vec4 pF = P(1.0, 0.0);
  vec4 pG = P(-1.0, 1.0);
  vec4 pH = P(0.0, 1.0);
  vec4 pI = P(1.0, 1.0);
  vec4 e0 = pE;
  vec4 e1 = pE;
  vec4 e2 = pE;
  vec4 e3 = pE;
  bool done = false;
  if (ne(pD, pF)) {
    if (ne(pE, pD) && eq(pD, pH) && eq(pD, pI) && ne(pE, pG)
        && (ne(pD, pG) || ne(pE, pF) || ne(pA, pD))
        && !(eq(pD, pA) && eq(pD, pG) && eq(pE, pB) && eq(pE, pF))) {
      e2 = pH;
      e3 = i11(e3, pH);
      done = true;
    } else if (ne(pE, pF) && eq(pF, pH) && eq(pF, pG) && ne(pE, pI)
        && (ne(pF, pI) || ne(pE, pD) || ne(pC, pF))
        && !(eq(pF, pC) && eq(pF, pI) && eq(pE, pB) && eq(pE, pD))) {
      e2 = i11(e2, pH);
      e3 = pH;
      done = true;
    }
  }
  if (ne(pB, pH)) {
    if (ne(pE, pB)) {
      if (ne(pA, pB) || ne(pB, pC) || ne(pE, pH)) {
        if (eq(pB, pD) && eq(pB, pG) && ne(pE, pA)
            && !(eq(pD, pA) && eq(pD, pC) && eq(pE, pH) && eq(pE, pF))) {
          e0 = i31(pB, e0);
          e2 = i31(e2, pB);
          done = true;
        } else if (eq(pB, pF) && eq(pB, pI) && ne(pE, pC)
            && !(eq(pF, pC) && eq(pF, pA) && eq(pE, pH) && eq(pE, pD))) {
          e1 = i31(pB, e1);
          e3 = i31(e3, pB);
          done = true;
        }
      }
    }
    if (ne(pE, pH)) {
      if (ne(pG, pH) || ne(pE, pB) || ne(pH, pI)) {
        if (eq(pH, pD) && eq(pH, pA) && ne(pE, pG)
            && !(eq(pD, pG) && eq(pD, pI) && eq(pE, pB) && eq(pE, pF))) {
          e2 = i31(pH, e2);
          e0 = i31(e0, pH);
          done = true;
        } else if (eq(pH, pF) && eq(pH, pC) && ne(pE, pI)
            && !(eq(pF, pI) && eq(pF, pG) && eq(pE, pB) && eq(pE, pD))) {
          e3 = i31(pH, e3);
          e1 = i31(e1, pH);
          done = true;
        }
      }
    }
  }
  if (!done) {
    if (ne(pB, pH) && ne(pD, pF)) {
      if (eq(pB, pD) && ne(pE, pD)
          && !(eq(pE, pA) && eq(pB, pC) && eq(pE, pF))
          && !(eq(pB, pA) && eq(pB, pG))
          && !(eq(pD, pA) && eq(pD, pC) && eq(pE, pF) && ne(pG, pD) && ne(pG, pE))) {
        e0 = i11(e0, pB);
      }
      if (eq(pB, pF) && ne(pE, pF)
          && !(eq(pE, pC) && eq(pB, pA) && eq(pE, pD))
          && !(eq(pB, pC) && eq(pB, pI))
          && !(eq(pF, pA) && eq(pF, pC) && eq(pE, pD) && ne(pI, pF) && ne(pI, pE))) {
        e1 = i11(e1, pB);
      }
      if (eq(pH, pD) && (ne(pE, pG) || ne(pE, pD))
          && !(eq(pE, pG) && eq(pH, pI) && eq(pE, pF))
          && !(eq(pH, pG) && eq(pH, pA))
          && !(eq(pD, pG) && eq(pD, pI) && eq(pE, pF) && ne(pA, pD) && ne(pA, pE))) {
        e2 = i11(e2, pH);
      }
      if (eq(pH, pF) && (ne(pE, pI) || ne(pE, pF))
          && !(eq(pE, pI) && eq(pH, pG) && eq(pE, pD))
          && !(eq(pH, pI) && eq(pH, pC))
          && !(eq(pF, pG) && eq(pF, pI) && eq(pE, pD) && ne(pC, pF) && ne(pI, pE))) {
        e3 = i11(e3, pH);
      }
    } else if (eq(pD, pB) && eq(pD, pF) && eq(pD, pH) && ne(pD, pE)) {
      if (eq(pD, pG) || eq(pD, pC)) {
        e1 = i11(e1, pD);
        e2 = e1;
      }
      if (eq(pD, pA) || eq(pD, pI)) {
        e0 = i11(e0, pD);
        e3 = e0;
      }
    }
  }
  if (sy < 0.5) {
    if (sx < 0.5) { return e0; }
    return e1;
  }
  if (sx < 0.5) { return e2; }
  return e3;
}
`;

// ---- Edge ---------------------------------------------------------------------------------------------------------------------------------------------------
// For every pixel of the picture Edge looks at the 3x3 around it (p0 p1 p2 / p3 p4 p5 / p6 p7 p8), picks one of three greyscales of it (the one in which the other eight
// differ most from the middle one: b0..b8), finds the direction of the edge through the middle from the differences of the greyscale (the principal axis of the 3x3: '-', '/',
// '|', '\\' and, from a refinement of that, one of 20 kinds of edge: the number `sub`), and then draws the 2x2 or 3x3 pixels of the result from that kind of edge, with
// copies of the middle pixel and of its neighbours (and in the 2x interpolations of them).  m0..m7 are the eight "is as similar to the middle one" flags of the original
// (sim[]) and ss their count (_simSum).  Every function below is a piece of edge.cpp; the numbers are those of its comments: edge kinds
//   -  '-  -.  \\  '|  |.  |  |'  .|  /  -'  .-  <  >  ^  v  \\'  .\\  '/  /.
//   0   1   2   3   4   5   6   7   8  9  10  11 12 13 14 15  16  17  18 19
const PIX = 'vec4 p0, vec4 p1, vec4 p2, vec4 p3, vec4 p4, vec4 p5, vec4 p6, vec4 p7, vec4 p8';
const PIXA = 'p0, p1, p2, p3, p4, p5, p6, p7, p8';
const BB = 'float b0, float b1, float b2, float b3, float b4, float b5, float b6, float b7, float b8';
const BBA = 'b0, b1, b2, b3, b4, b5, b6, b7, b8';
const MM = 'bool m0, bool m1, bool m2, bool m3, bool m4, bool m5, bool m6, bool m7';
const MMA = 'm0, m1, m2, m3, m4, m5, m6, m7';

// the greyscale tables of initTables(): table t, with R 0..31, G 0..63, B 0..31 of the colour as 5-6-5 bits (convertTo16Bit), is
//   floor(4096 * (intensity + 9 * (weights of t)) / 10 + 0.5) = floor((512 M + 3661875) / 7323750), M = c1 R + c2 G + c3 B (whole numbers),
// computed here with whole numbers that a float holds exactly (M is split in 4096s: M = 4096 mh + ml)
const GREY = [[1034271, 270382, 306243], [549486, 508927, 306243], [306243, 270382, 1034271]];
const F3 = (a) => a.map((x) => `${x}.0`).join(', ');
const CHV = (t) => F3(GREY[t].map((x) => Math.floor(x / 4096)));
const CLV = (t) => F3(GREY[t].map((x) => x % 4096));
const GREYQ = `
// the three greyscales of a colour at once
vec3 greyq3(vec4 c) {
  vec3 q = vec3(floor(c.r / 8.0), floor(c.g / 4.0), floor(c.b / 8.0));
  vec3 mh = vec3(dot(vec3(${CHV(0)}), q), dot(vec3(${CHV(1)}), q), dot(vec3(${CHV(2)}), q));
  vec3 ml = vec3(dot(vec3(${CLV(0)}), q), dot(vec3(${CLV(1)}), q), dot(vec3(${CLV(2)}), q));
  vec3 r0 = floor((mh * 4096.0 + ml) * ${(512 / 7323750).toPrecision(9)} + 0.5);
  vec3 u = floor(ml / 8.0);
  vec3 v = ml - 8.0 * u;
  vec3 r = 4096.0 * (512.0 * mh - 1788.0 * r0 + u) + (512.0 * v + 3661875.0 - 102.0 * r0);
  return r0 + step(vec3(7323750.0), r) - vec3(1.0) + step(vec3(0.0), r);
}
// the greyscale of the table that sel (one of (1, 0, 0), (0, 1, 0), (0, 0, 1)) names
float greyq(vec4 c, vec3 sel) { return dot(greyq3(c), sel); }`;

// findPrincipleAxis finds the direction of the principal axis of the nine points (h0 = sum x x, h1 = sum y x, h2 = sum y y) with doubles and a polynomial atan, fastAtan, and
// takes '-' for the angles of up to 2250 (hundredths of a degree, rounded), '/' up to 6749, '|' up to 11250, '\' up to 15749 and '-' again.  With d = h0 - h2 and s = 2 h1
// (exact whole numbers here) the axis is '-' if |s| <= K1 d (d > 0), '|' if |s| <= K2 (-d) (d < 0), else '/' (s > 0) or '\'.  K1 and K2 are where fastAtan puts the
// boundaries of 22.5 and 67.5 degrees (tan(2 atan(r)) of the r where 5729.577951307 * fastAtan(r) is 2250.5 and 6749.5): they were found by bisection, and the rule agrees
// with the doubles of the original on four million sets of sums.
const K1 = 1.0003262693, K2 = 1.0003262676;

const EDGE_COMMON = `
float bf(bool b) { if (b) { return 1.0; } return 0.0; }
bool beq(bool a, bool b) { return (a && b) || (!a && !b); }
bool bxor(bool a, bool b) { return (a && !b) || (!a && b); }
vec4 i11(vec4 a, vec4 b) { return floor((a + b) / 2.0); }
vec4 i31(vec4 a, vec4 b) { return floor((3.0 * a + b) / 4.0); }
vec4 i21(vec4 a, vec4 b) { return floor((2.0 * a + b + 0.5) / 3.0); }
${GREYQ}

// the colour as the 13 bit channels of _rgbTable (r/31, g/63, b/31 of the 5-6-5 colour times 8192, rounded)
vec3 rgbq(vec4 c) {
  float r = floor(c.r / 8.0);
  float g = floor(c.g / 4.0);
  float b = floor(c.b / 8.0);
  return vec3(idiv(16384.0 * r + 31.0, 62.0), idiv(16384.0 * g + 63.0, 126.0), idiv(16384.0 * b + 31.0, 62.0));
}
// calcPixelDiffNosqrt: (2 dr)^2 + (4 dg)^2 + db^2 of the channels (rgbq) of two colours, which is larger than a float holds: hi * 65536 + lo
vec2 pdist(vec3 a, vec3 b) {
  vec3 d = abs(a - b) * vec3(2.0, 4.0, 1.0);
  vec3 vh = floor(d / 256.0);
  vec3 vl = d - 256.0 * vh;
  float mm = 2.0 * dot(vh, vl);
  float k = floor(mm / 256.0);
  return vec2(dot(vh, vh) + k, (mm - 256.0 * k) * 256.0 + dot(vl, vl));
}
float dcmp(vec2 a, vec2 b) { return (a.x - b.x) * 65536.0 + (a.y - b.y); }
// interpolate_1_1_1 of three colours without alpha (the original drops it) and, of the three, the one nearest to it by pdist: the "choose nearest pixel" of the original
vec4 nearest3(vec4 a, vec4 b, vec4 c) {
  vec3 qm = rgbq(vec4(floor((a.rgb + b.rgb + c.rgb + 0.5) / 3.0), 0.0));
  vec2 d1 = pdist(qm, rgbq(a));
  vec2 d2 = pdist(qm, rgbq(b));
  vec2 d3 = pdist(qm, rgbq(c));
  if (dcmp(d1, d2) <= 0.0 && dcmp(d1, d3) <= 0.0) { return a; }
  if (dcmp(d2, d1) <= 0.0 && dcmp(d2, d3) <= 0.0) { return b; }
  return c;
}
// PARANOID_KNIGHTS / PARANOID_ARROWS: the interpolated colour is further from the middle in the greyscale than one of the two pixels: keep the middle pixel
bool para(vec4 c, vec4 pa, vec4 pb, float b4, float ba, float bb, vec3 sel) {
  vec4 m = vec4(floor((pa.rgb + pb.rgb + c.rgb + 0.5) / 3.0), 0.0);
  float d3 = abs(b4 - greyq(m, sel));
  return abs(b4 - ba) < d3 || abs(b4 - bb) < d3;
}

// the sum of squares of eight differences, which is larger than a float holds: hi * 4096 + lo
vec2 sq(float d) {
  float s = d * d;
  float h = floor(s / 4096.0);
  return vec2(h, s - 4096.0 * h);
}
vec2 score8(float c, float a0, float a1, float a2, float a3, float a5, float a6, float a7, float a8) {
  return sq(a0 - c) + sq(a1 - c) + sq(a2 - c) + sq(a3 - c) + sq(a5 - c) + sq(a6 - c) + sq(a7 - c) + sq(a8 - c);
}
// a * b of whole numbers below 2^14 in three parts: (a * b) = x * 4096 + y * 64 + z
vec3 limbs(float a, float b) {
  float ah = floor(a / 64.0);
  float al = a - 64.0 * ah;
  float bh = floor(b / 64.0);
  float bl = b - 64.0 * bh;
  return vec3(ah * bh, ah * bl + al * bh, al * bl);
}
// a whole number divided by 9, rounded towards zero
float tr9(float n) {
  if (n < 0.0) { return -idiv(-n, 9.0); }
  return idiv(n, 9.0);
}

// checkArrows: 1.0 when the arrow of the direction dir (5 < 6 > 7 ^ 8 v) is a good one; hf is the half_flag
float checkArrows(float dir, ${PIX}, ${MM}, float ss, float hf) {
  if (eq(p4, p0) && eq(p4, p2) && eq(p4, p6) && eq(p4, p8)) {
    if (dir == 5.0 && ne(p4, p5)) { return 0.0; }
    if (dir == 6.0 && ne(p4, p3)) { return 0.0; }
    if (dir == 7.0 && ne(p4, p7)) { return 0.0; }
    if (dir == 8.0 && ne(p4, p1)) { return 0.0; }
  }
  if (dir == 5.0) {
    if (eq(p4, p2) && eq(p4, p8) && eq(p1, p5) && eq(p5, p7)
        && (bxor(eq(p4, p0), eq(p4, p6)) || (eq(p4, p0) && eq(p4, p6) && ne(p1, p3)))) { return 0.0; }
  }
  if (dir == 6.0) {
    if (eq(p4, p0) && eq(p4, p6) && eq(p1, p3) && eq(p3, p7)
        && (bxor(eq(p4, p2), eq(p4, p8)) || (eq(p4, p2) && eq(p4, p8) && ne(p1, p5)))) { return 0.0; }
  }
  if (dir == 7.0) {
    if (eq(p4, p6) && eq(p4, p8) && eq(p3, p7) && eq(p7, p5)
        && (bxor(eq(p4, p0), eq(p4, p2)) || (eq(p4, p0) && eq(p4, p2) && ne(p3, p1)))) { return 0.0; }
  }
  if (dir == 8.0) {
    if (eq(p4, p0) && eq(p4, p2) && eq(p1, p3) && eq(p1, p5)
        && (bxor(eq(p4, p6), eq(p4, p8)) || (eq(p4, p6) && eq(p4, p8) && ne(p3, p7)))) { return 0.0; }
  }
  bool hh = hf > 0.5 && ss == 2.0;
  if (dir == 5.0) {
    if (beq(m0, m5) && beq(m1, m3) && beq(m3, m6) && ((m2 && m7) || (hh && m4 && (m2 || m7)))) { return 1.0; }
  }
  if (dir == 6.0) {
    if (beq(m2, m7) && beq(m1, m4) && beq(m4, m6) && ((m0 && m5) || (hh && m3 && (m0 || m5)))) { return 1.0; }
  }
  if (dir == 7.0) {
    if (beq(m0, m2) && beq(m1, m3) && beq(m3, m4) && ((m5 && m7) || (hh && m6 && (m5 || m7)))) { return 1.0; }
  }
  if (dir == 8.0) {
    if (beq(m5, m7) && beq(m3, m6) && beq(m4, m6) && ((m0 && m2) || (hh && m1 && (m0 || m2)))) { return 1.0; }
  }
  return 0.0;
}

// refineDirection for the four kinds of axis: the edge kind (or -1 for none) from sums of differences of the greyscale along the possible kinds of edge.  Where the original
// calls checkArrows on an arrow (5 < 6 > 7 ^ 8 v) these return 100 + its number (the axes '|' and '-', half_flag 1) or 200 + its number (the diagonals, half_flag 0), and the
// shader calls it once, below.
float refineV(${PIX}, ${BB}, ${MM}, float ss) {
  float sum = 0.0;
  float sd0 = 0.0;
  float sd1 = 0.0;
  float sd2 = 0.0;
  float sd3 = 0.0;
  float sd4 = 0.0;
  float sd5 = 0.0;
  float sd6 = 0.0;
  float sd7 = 0.0;
  float sd8 = 0.0;
  // the differences and sums of refineDirection for the axis '|', translated from edge.cpp (diff_array -> da, sums_dir -> sd, bptr -> b)
  float da0 = abs(b4 - b1);
  float da1 = abs(b4 - b7);
  float da2 = abs(b3 - b0);
  float da3 = abs(b3 - b6);
  float da4 = abs(b5 - b2);
  float da5 = abs(b5 - b8);
  float da6 = abs(b4 - b2);
  float da7 = abs(b4 - b8);
  float da8 = abs(b3 - b1);
  float da9 = abs(b3 - b7);
  float da10 = abs(b4 - b0);
  float da11 = abs(b4 - b6);
  float da12 = abs(b5 - b1);
  float da13 = abs(b5 - b7);
  float da14 = abs(b0 - b6);
  float da15 = abs(b2 - b8);
  float da16 = abs(b1 - b7);
  float da17 = abs(b0 - b1);
  float da18 = abs(b2 - b1);
  float da19 = abs(b0 - b2);
  float da20 = abs(b3 - b5);
  float da21 = abs(b6 - b8);
  float da22 = abs(b6 - b7);
  float da23 = abs(b8 - b7);
  sd0 = da0 + da1 + da2 + da3 + da4 + da5;
  sum = da8 + da9 + ((da6 + da7 + da12 + da13) * 2.0) + da14 + da16 + da15;
  sum = idiv(sum * 6.0, 13.0);
  sd5 = sum;
  sum = da12 + da13 + ((da10 + da11 + da8 + da9) * 2.0) + da15 + da16 + da14;
  sum = idiv(sum * 6.0, 13.0);
  sd6 = sum;
  sum = da8 + da12 + ((da11 + da7) * 2.0) + (da1 * 4.0) + da19 + da20 + da21;
  sum = idiv(sum * 6.0, 13.0);
  sd7 = sum;
  sum = da9 + da13 + ((da10 + da6) * 2.0) + (da0 * 4.0) + da21 + da20 + da19;
  sum = idiv(sum * 6.0, 13.0);
  sd8 = sum;
  sd1 = da1 + da5 + da10 + da12 + (da3 * 2.0);
  sum = da10 + da1 + da18 + da4 + da5 + da14;
  if (sum < sd1) { sd1 = sum; }
  sd2 = da0 + da2 + da7 + da9 + (da4 * 2.0);
  sum = da0 + da7 + da22 + da3 + da2 + da15;
  if (sum < sd2) { sd2 = sum; }
  sd3 = da1 + da3 + da6 + da8 + (da5 * 2.0);
  sum = da6 + da1 + da17 + da2 + da3 + da15;
  if (sum < sd3) { sd3 = sum; }
  sd4 = da0 + da4 + da11 + da13 + (da2 * 2.0);
  sum = da11 + da0 + da23 + da5 + da4 + da14;
  if (sum < sd4) { sd4 = sum; }
  float best = min(min(min(sd0, sd1), min(sd2, sd3)), min(min(sd4, sd5), min(sd6, sd7)));
  best = min(best, sd8);
  if (best == sd0) { return 6.0; }
  float n = bf(sd1 == best) + bf(sd2 == best) + bf(sd3 == best) + bf(sd4 == best) + bf(sd5 == best) + bf(sd6 == best) + bf(sd7 == best) + bf(sd8 == best);
  if (n > 1.0) { return 6.0; }
  float bd = 0.0;
  if (sd1 == best) { bd = 1.0; }
  if (sd2 == best) { bd = 2.0; }
  if (sd3 == best) { bd = 3.0; }
  if (sd4 == best) { bd = 4.0; }
  if (sd5 == best) { bd = 5.0; }
  if (sd6 == best) { bd = 6.0; }
  if (sd7 == best) { bd = 7.0; }
  if (sd8 == best) { bd = 8.0; }
  if (bd == 1.0) { return 4.0; }
  if (bd == 2.0) { return 5.0; }
  if (bd == 3.0) { return 7.0; }
  if (bd == 4.0) { return 8.0; }
  return 100.0 + bd;
}

float refineH(${PIX}, ${BB}, ${MM}, float ss) {
  float sum = 0.0;
  float sd0 = 0.0;
  float sd1 = 0.0;
  float sd2 = 0.0;
  float sd3 = 0.0;
  float sd4 = 0.0;
  float sd5 = 0.0;
  float sd6 = 0.0;
  float sd7 = 0.0;
  float sd8 = 0.0;
  // the differences and sums of refineDirection for the axis '-', translated from edge.cpp (diff_array -> da, sums_dir -> sd, bptr -> b)
  float da0 = abs(b4 - b3);
  float da1 = abs(b4 - b5);
  float da2 = abs(b0 - b1);
  float da3 = abs(b1 - b2);
  float da4 = abs(b7 - b6);
  float da5 = abs(b7 - b8);
  float da6 = abs(b4 - b6);
  float da7 = abs(b4 - b8);
  float da8 = abs(b1 - b3);
  float da9 = abs(b1 - b5);
  float da10 = abs(b4 - b0);
  float da11 = abs(b4 - b2);
  float da12 = abs(b7 - b3);
  float da13 = abs(b7 - b5);
  float da14 = abs(b0 - b2);
  float da15 = abs(b6 - b8);
  float da16 = abs(b3 - b5);
  float da17 = abs(b0 - b3);
  float da18 = abs(b6 - b3);
  float da19 = abs(b0 - b6);
  float da20 = abs(b1 - b7);
  float da21 = abs(b2 - b8);
  float da22 = abs(b2 - b5);
  float da23 = abs(b8 - b5);
  sd0 = da0 + da1 + da2 + da3 + da4 + da5;
  sum = da8 + da12 + ((da11 + da7) * 2.0) + (da1 * 4.0) + da19 + da20 + da21;
  sum = idiv(sum * 6.0, 13.0);
  sd5 = sum;
  sum = da9 + da13 + ((da10 + da6) * 2.0) + (da0 * 4.0) + da21 + da20 + da19;
  sum = idiv(sum * 6.0, 13.0);
  sd6 = sum;
  sum = da8 + da9 + ((da6 + da7 + da12 + da13) * 2.0) + da14 + da16 + da15;
  sum = idiv(sum * 6.0, 13.0);
  sd7 = sum;
  sum = da12 + da13 + ((da10 + da11 + da8 + da9) * 2.0) + da15 + da16 + da14;
  sum = idiv(sum * 6.0, 13.0);
  sd8 = sum;
  sd1 = da1 + da5 + da10 + da12 + (da3 * 2.0);
  sum = da10 + da1 + da18 + da4 + da5 + da14;
  if (sum < sd1) { sd1 = sum; }
  sd2 = da0 + da2 + da7 + da9 + (da4 * 2.0);
  sum = da0 + da7 + da22 + da3 + da2 + da15;
  if (sum < sd2) { sd2 = sum; }
  sd3 = da0 + da4 + da11 + da13 + (da2 * 2.0);
  sum = da11 + da0 + da23 + da5 + da4 + da14;
  if (sum < sd3) { sd3 = sum; }
  sd4 = da1 + da3 + da6 + da8 + (da5 * 2.0);
  sum = da6 + da1 + da17 + da2 + da3 + da15;
  if (sum < sd4) { sd4 = sum; }
  float best = min(min(min(sd0, sd1), min(sd2, sd3)), min(min(sd4, sd5), min(sd6, sd7)));
  best = min(best, sd8);
  if (best == sd0) { return 0.0; }
  float n = bf(sd1 == best) + bf(sd2 == best) + bf(sd3 == best) + bf(sd4 == best) + bf(sd5 == best) + bf(sd6 == best) + bf(sd7 == best) + bf(sd8 == best);
  if (n > 1.0) { return 0.0; }
  float bd = 0.0;
  if (sd1 == best) { bd = 1.0; }
  if (sd2 == best) { bd = 2.0; }
  if (sd3 == best) { bd = 3.0; }
  if (sd4 == best) { bd = 4.0; }
  if (sd5 == best) { bd = 5.0; }
  if (sd6 == best) { bd = 6.0; }
  if (sd7 == best) { bd = 7.0; }
  if (sd8 == best) { bd = 8.0; }
  if (bd == 1.0) { return 1.0; }
  if (bd == 2.0) { return 2.0; }
  if (bd == 3.0) { return 10.0; }
  if (bd == 4.0) { return 11.0; }
  return 100.0 + bd;
}

float refineD1(${PIX}, ${BB}, ${MM}, float ss) {
  float sum = 0.0;
  if (ss == 1.0) {
    if (eq(p1, p3) && eq(p3, p5) && eq(p5, p7)) {
      if (ne(p2, p1) && ne(p6, p1)) {
        sum = abs(b2 - b4) + abs(b6 - b4);
        if (m0 && sum < abs(b8 - b4) * 2.0) {
          if (b4 > b8) {
            if (b2 > b4 && b6 > b4) { return 18.0; }
          } else {
            if (b2 < b4 && b6 < b4) { return 18.0; }
          }
        }
        if (m7 && sum < abs(b0 - b4) * 2.0) {
          if (b4 > b0) {
            if (b2 > b4 && b6 > b4) { return 19.0; }
          } else {
            if (b2 < b4 && b6 < b4) { return 19.0; }
          }
        }
      }
    }
    if (m0 && abs(b4 - b0) < 512.0) { return 3.0; }
    if (m7 && abs(b4 - b8) < 512.0) { return 3.0; }
  }
  float sd0 = 0.0;
  float sd1 = 0.0;
  float sd2 = 0.0;
  float sd3 = 0.0;
  float sd4 = 0.0;
  float sd5 = 0.0;
  float sd6 = 0.0;
  float sd7 = 0.0;
  float sd8 = 0.0;
  // the differences and sums of refineDirection for the axis '\', translated from edge.cpp (diff_array -> da, sums_dir -> sd, bptr -> b)
  float da0 = abs(b4 - b0);
  float da1 = abs(b4 - b5);
  float da2 = abs(b3 - b7);
  float da3 = abs(b7 - b8);
  float da4 = abs(b1 - b2);
  float da5 = abs(b4 - b3);
  float da6 = abs(b4 - b8);
  float da7 = abs(b0 - b1);
  float da8 = abs(b1 - b5);
  float da9 = abs(b6 - b7);
  float da10 = abs(b4 - b7);
  float da11 = abs(b5 - b8);
  float da12 = abs(b3 - b6);
  float da13 = abs(b4 - b1);
  float da14 = abs(b0 - b3);
  float da15 = abs(b2 - b5);
  float da20 = abs(b0 - b2);
  float da21 = abs(b6 - b8);
  float da22 = abs(b0 - b6);
  float da23 = abs(b2 - b8);
  float da16 = abs(b4 - b2);
  float da18 = abs(b4 - b6);
  sd1 = da0 + da1 + da2 + da3 + (da4 * 2.0);
  sum = da0 + da1 + da12 + da9 + da3 + da20;
  if (sum < sd1) { sd1 = sum; }
  sd2 = da5 + da6 + da7 + da8 + (da9 * 2.0);
  sum = da6 + da5 + da15 + da4 + da7 + da21;
  if (sum < sd2) { sd2 = sum; }
  sd3 = da0 + da8 + da10 + da11 + (da12 * 2.0);
  sum = da0 + da10 + da4 + da15 + da11 + da22;
  if (sum < sd3) { sd3 = sum; }
  sd4 = da2 + da6 + da13 + da14 + (da15 * 2.0);
  sum = da13 + da6 + da9 + da12 + da14 + da23;
  if (sum < sd4) { sd4 = sum; }
  sd0 = da0 + da6 + (da2 * 2.0) + (da8 * 2.0);
  sum = abs(b3 - b1) + abs(b3 - b7) + ((abs(b4 - b2) + abs(b4 - b8) + abs(b5 - b1) + abs(b5 - b7)) * 2.0) + abs(b0 - b6) + abs(b1 - b7) + abs(b2 - b8);
  sum = idiv(sum * 6.0, 13.0);
  sd5 = sum;
  sum = abs(b5 - b1) + abs(b5 - b7) + ((abs(b4 - b0) + abs(b4 - b6) + abs(b3 - b1) + abs(b3 - b7)) * 2.0) + abs(b2 - b8) + abs(b1 - b7) + abs(b0 - b6);
  sum = idiv(sum * 6.0, 13.0);
  sd6 = sum;
  sum = abs(b1 - b3) + abs(b1 - b5) + ((abs(b4 - b6) + abs(b4 - b8) + abs(b7 - b3) + abs(b7 - b5)) * 2.0) + abs(b0 - b2) + abs(b3 - b5) + abs(b6 - b8);
  sum = idiv(sum * 6.0, 13.0);
  sd7 = sum;
  sum = abs(b7 - b3) + abs(b7 - b5) + ((abs(b4 - b0) + abs(b4 - b2) + abs(b1 - b3) + abs(b1 - b5)) * 2.0) + abs(b6 - b8) + abs(b3 - b5) + abs(b0 - b2);
  sum = idiv(sum * 6.0, 13.0);
  sd8 = sum;
  float best = min(min(min(sd0, sd1), min(sd2, sd3)), min(min(sd4, sd5), min(sd6, sd7)));
  best = min(best, sd8);
  float n = bf(sd0 == best) + bf(sd1 == best) + bf(sd2 == best) + bf(sd3 == best) + bf(sd4 == best) + bf(sd5 == best) + bf(sd6 == best) + bf(sd7 == best) + bf(sd8 == best);
  float bd = 0.0;
  if (sd1 == best) { bd = 1.0; }
  if (sd2 == best) { bd = 2.0; }
  if (sd3 == best) { bd = 3.0; }
  if (sd4 == best) { bd = 4.0; }
  if (sd5 == best) { bd = 5.0; }
  if (sd6 == best) { bd = 6.0; }
  if (sd7 == best) { bd = 7.0; }
  if (sd8 == best) { bd = 8.0; }
  if (ss == 3.0) {
    if ((bd == 0.0 || bd == 1.0) && m0 && m1 && m4) { return 1.0; }
    if ((bd == 0.0 || bd == 2.0) && m3 && m6 && m7) { return 2.0; }
    if ((bd == 0.0 || bd == 3.0) && m0 && m3 && m6) { return 4.0; }
    if ((bd == 0.0 || bd == 4.0) && m1 && m4 && m7) { return 5.0; }
  }
  if (n > 1.0 && best == sd0) { return 3.0; }
  if (n > 1.0) { return -1.0; }
  if (bd == 0.0 && (beq(m1, m4) || beq(m3, m6)) && (beq(m1, m3) || beq(m4, m6))) {
    if ((eq(p1, p3) || eq(p5, p7)) || bxor(eq(p0, p4), eq(p8, p4))) {
      if (eq(p2, p4)) { return 16.0; }
      if (eq(p6, p4)) { return 17.0; }
    }
    if (ss == 3.0 && m0 && m7 && eq(p1, p3) && eq(p3, p5) && eq(p5, p7)) {
      if (m2) { return 16.0; }
      if (m5) { return 17.0; }
    }
    if (ss == 3.0 && m2 && m5) {
      if (m0) { return 18.0; }
      if (m7) { return 19.0; }
    }
  }
  if (bd == 1.0) { return 1.0; }
  if (bd == 2.0) { return 2.0; }
  if (bd == 3.0) { return 4.0; }
  if (bd == 4.0) { return 5.0; }
  if (bd >= 5.0) { return 200.0 + bd; }
  return 3.0;
}

float refineD2(${PIX}, ${BB}, ${MM}, float ss) {
  float sum = 0.0;
  if (ss == 1.0) {
    if (eq(p1, p3) && eq(p3, p5) && eq(p5, p7)) {
      if (ne(p0, p1) && ne(p8, p1)) {
        sum = abs(b0 - b4) + abs(b8 - b4);
        if (m2 && sum < abs(b6 - b4) * 2.0) {
          if (b4 > b6) {
            if (b0 > b4 && b8 > b4) { return 16.0; }
          } else {
            if (b0 < b4 && b8 < b4) { return 16.0; }
          }
        }
        if (m5 && sum < abs(b2 - b4) * 2.0) {
          if (b4 > b2) {
            if (b0 > b4 && b8 > b4) {
              if (eq(p6, p4)) { return 17.0; }
              return 3.0;
            }
          } else {
            if (b0 < b4 && b8 < b4) {
              if (eq(p6, p4)) { return 17.0; }
              return 3.0;
            }
          }
        }
      }
    }
    if (m2 && abs(b4 - b2) < 512.0) { return 9.0; }
    if (m5 && abs(b4 - b6) < 512.0) { return 9.0; }
  }
  float sd0 = 0.0;
  float sd1 = 0.0;
  float sd2 = 0.0;
  float sd3 = 0.0;
  float sd4 = 0.0;
  float sd5 = 0.0;
  float sd6 = 0.0;
  float sd7 = 0.0;
  float sd8 = 0.0;
  // the differences and sums of refineDirection for the axis '/', translated from edge.cpp (diff_array -> da, sums_dir -> sd, bptr -> b)
  float da0 = abs(b4 - b0);
  float da1 = abs(b4 - b5);
  float da3 = abs(b7 - b8);
  float da4 = abs(b1 - b2);
  float da5 = abs(b4 - b3);
  float da6 = abs(b4 - b8);
  float da7 = abs(b0 - b1);
  float da9 = abs(b6 - b7);
  float da10 = abs(b4 - b7);
  float da11 = abs(b5 - b8);
  float da12 = abs(b3 - b6);
  float da13 = abs(b4 - b1);
  float da14 = abs(b0 - b3);
  float da15 = abs(b2 - b5);
  float da16 = abs(b4 - b2);
  float da17 = abs(b1 - b3);
  float da18 = abs(b4 - b6);
  float da19 = abs(b5 - b7);
  float da20 = abs(b0 - b2);
  float da21 = abs(b6 - b8);
  float da22 = abs(b0 - b6);
  float da23 = abs(b2 - b8);
  sd1 = da10 + da12 + da16 + da17 + (da11 * 2.0);
  sum = da16 + da10 + da7 + da14 + da12 + da23;
  if (sum < sd1) { sd1 = sum; }
  sd2 = da13 + da15 + da18 + da19 + (da14 * 2.0);
  sum = da18 + da13 + da3 + da11 + da15 + da22;
  if (sum < sd2) { sd2 = sum; }
  sd3 = da5 + da9 + da16 + da19 + (da7 * 2.0);
  sum = da16 + da5 + da11 + da3 + da9 + da20;
  if (sum < sd3) { sd3 = sum; }
  sd4 = da1 + da4 + da17 + da18 + (da3 * 2.0);
  sum = da18 + da1 + da14 + da7 + da4 + da21;
  if (sum < sd4) { sd4 = sum; }
  sd0 = da16 + da18 + (da17 * 2.0) + (da19 * 2.0);
  sum = abs(b3 - b1) + abs(b3 - b7) + ((abs(b4 - b2) + abs(b4 - b8) + abs(b5 - b1) + abs(b5 - b7)) * 2.0) + abs(b0 - b6) + abs(b1 - b7) + abs(b2 - b8);
  sum = idiv(sum * 6.0, 13.0);
  sd5 = sum;
  sum = abs(b5 - b1) + abs(b5 - b7) + ((abs(b4 - b0) + abs(b4 - b6) + abs(b3 - b1) + abs(b3 - b7)) * 2.0) + abs(b2 - b8) + abs(b1 - b7) + abs(b0 - b6);
  sum = idiv(sum * 6.0, 13.0);
  sd6 = sum;
  sum = abs(b1 - b3) + abs(b1 - b5) + ((abs(b4 - b6) + abs(b4 - b8) + abs(b7 - b3) + abs(b7 - b5)) * 2.0) + abs(b0 - b2) + abs(b3 - b5) + abs(b6 - b8);
  sum = idiv(sum * 6.0, 13.0);
  sd7 = sum;
  sum = abs(b7 - b3) + abs(b7 - b5) + ((abs(b4 - b0) + abs(b4 - b2) + abs(b1 - b3) + abs(b1 - b5)) * 2.0) + abs(b6 - b8) + abs(b3 - b5) + abs(b0 - b2);
  sum = idiv(sum * 6.0, 13.0);
  sd8 = sum;
  float best = min(min(min(sd0, sd1), min(sd2, sd3)), min(min(sd4, sd5), min(sd6, sd7)));
  best = min(best, sd8);
  float n = bf(sd0 == best) + bf(sd1 == best) + bf(sd2 == best) + bf(sd3 == best) + bf(sd4 == best) + bf(sd5 == best) + bf(sd6 == best) + bf(sd7 == best) + bf(sd8 == best);
  float bd = 0.0;
  if (sd1 == best) { bd = 1.0; }
  if (sd2 == best) { bd = 2.0; }
  if (sd3 == best) { bd = 3.0; }
  if (sd4 == best) { bd = 4.0; }
  if (sd5 == best) { bd = 5.0; }
  if (sd6 == best) { bd = 6.0; }
  if (sd7 == best) { bd = 7.0; }
  if (sd8 == best) { bd = 8.0; }
  if (ss == 3.0) {
    if ((bd == 0.0 || bd == 1.0) && m2 && m4 && m6) { return 7.0; }
    if ((bd == 0.0 || bd == 2.0) && m1 && m3 && m5) { return 8.0; }
    if ((bd == 0.0 || bd == 3.0) && m1 && m2 && m3) { return 10.0; }
    if ((bd == 0.0 || bd == 4.0) && m4 && m5 && m6) { return 11.0; }
  }
  if (n > 1.0 && best == sd0) { return 9.0; }
  if (n > 1.0) { return -1.0; }
  if (bd == 0.0 && (beq(m1, m3) || beq(m4, m6)) && (beq(m1, m4) || beq(m3, m6))) {
    if ((eq(p1, p5) || eq(p3, p7)) || bxor(eq(p2, p4), eq(p6, p4))) {
      if (eq(p0, p4)) { return 18.0; }
      if (eq(p8, p4)) { return 19.0; }
    }
    if (ss == 3.0 && m2 && m5 && eq(p1, p3) && eq(p3, p5) && eq(p5, p7)) {
      if (m0) { return 18.0; }
      if (m7) { return 19.0; }
    }
    if (ss == 3.0 && m0 && m7) {
      if (m2) { return 16.0; }
      if (m5) { return 17.0; }
    }
  }
  if (bd == 1.0) { return 7.0; }
  if (bd == 2.0) { return 8.0; }
  if (bd == 3.0) { return 10.0; }
  if (bd == 4.0) { return 11.0; }
  if (bd >= 5.0) { return 200.0 + bd; }
  return 9.0;
}

// fixKnights: "chess knight" patterns that were mis-detected
float fixKnights(float sub, ${PIX}, ${MM}, float ss) {
  bool ok = false;
  if (sub == 1.0) {
    ok = m0 && m4 && !(ss == 3.0 && m5 && eq(p0, p4) && eq(p6, p4));
  } else if (sub == 2.0) {
    ok = m3 && m7 && !(ss == 3.0 && m2 && eq(p2, p4) && eq(p8, p4));
  } else if (sub == 4.0) {
    ok = m0 && m6 && !(ss == 3.0 && m2 && eq(p0, p4) && eq(p2, p4));
  } else if (sub == 5.0) {
    ok = m1 && m7 && !(ss == 3.0 && m5 && eq(p6, p4) && eq(p8, p4));
  } else if (sub == 7.0) {
    ok = m2 && m6 && !(ss == 3.0 && m0 && eq(p0, p4) && eq(p2, p4));
  } else if (sub == 8.0) {
    ok = m1 && m5 && !(ss == 3.0 && m7 && eq(p6, p4) && eq(p8, p4));
  } else if (sub == 10.0) {
    ok = m2 && m3 && !(ss == 3.0 && m7 && eq(p2, p4) && eq(p8, p4));
  } else if (sub == 11.0) {
    ok = m4 && m5 && !(ss == 3.0 && m0 && eq(p0, p4) && eq(p6, p4));
  } else {
    return sub;
  }
  bool f1 = eq(p4, p0) && eq(p4, p5);
  bool f2 = eq(p4, p3) && eq(p4, p8);
  bool f4 = eq(p4, p0) && eq(p4, p7);
  bool f5 = eq(p4, p1) && eq(p4, p8);
  bool f7 = eq(p4, p2) && eq(p4, p7);
  bool f8 = eq(p4, p1) && eq(p4, p6);
  bool f10 = eq(p4, p3) && eq(p4, p2);
  bool f11 = eq(p4, p6) && eq(p4, p5);
  float n = bf(f1) + bf(f2) + bf(f4) + bf(f5) + bf(f7) + bf(f8) + bf(f10) + bf(f11);
  float dir = sub;
  if (f1) { dir = 1.0; }
  if (f2) { dir = 2.0; }
  if (f4) { dir = 4.0; }
  if (f5) { dir = 5.0; }
  if (f7) { dir = 7.0; }
  if (f8) { dir = 8.0; }
  if (f10) { dir = 10.0; }
  if (f11) { dir = 11.0; }
  if (n == 0.0) {
    if (ok) { return sub; }
    return -1.0;
  }
  if (n == 1.0) { return dir; }
  if (n == 2.0) {
    if (f1 && f5) { return 3.0; }
    if (f2 && f4) { return 3.0; }
    if (f7 && f11) { return 9.0; }
    if (f8 && f10) { return 9.0; }
  }
  bool fs = false;
  if (sub == 1.0) { fs = f1; }
  if (sub == 2.0) { fs = f2; }
  if (sub == 4.0) { fs = f4; }
  if (sub == 5.0) { fs = f5; }
  if (sub == 7.0) { fs = f7; }
  if (sub == 8.0) { fs = f8; }
  if (sub == 10.0) { fs = f10; }
  if (sub == 11.0) { fs = f11; }
  if (fs && ok) { return sub; }
  return -1.0;
}

// The detection of the edge: everything of antiAliasPass2x / 3x before the drawing.  It ends with the greyscales b0..b8, the table sel they are from (a vector with a 1.0 at its place), the similarity flags
// m0..m7 and their count ss, and the kind of edge sub.  A pixel without an edge (a block of one colour, no similar neighbours, no direction) is the middle pixel as it is.
`;

// the part of scale() that finds the kind of edge (the same for 2x and 3x)
const EDGE_DETECT = `
  vec4 p0 = P(-1.0, -1.0);
  vec4 p1 = P(0.0, -1.0);
  vec4 p2 = P(1.0, -1.0);
  vec4 p3 = P(-1.0, 0.0);
  vec4 p4 = P(0.0, 0.0);
  vec4 p5 = P(1.0, 0.0);
  vec4 p6 = P(-1.0, 1.0);
  vec4 p7 = P(0.0, 1.0);
  vec4 p8 = P(1.0, 1.0);
  vec3 g0 = greyq3(p0);
  vec3 g1 = greyq3(p1);
  vec3 g2 = greyq3(p2);
  vec3 g3 = greyq3(p3);
  vec3 g4 = greyq3(p4);
  vec3 g5 = greyq3(p5);
  vec3 g6 = greyq3(p6);
  vec3 g7 = greyq3(p7);
  vec3 g8 = greyq3(p8);
  // chooseGreyscale: the table in which the eight differ most from the middle one, ties in the order of tables 1, 0, 2 (green, red, blue)
  vec2 sc0 = score8(g4.x, g0.x, g1.x, g2.x, g3.x, g5.x, g6.x, g7.x, g8.x);
  vec2 sc1 = score8(g4.y, g0.y, g1.y, g2.y, g3.y, g5.y, g6.y, g7.y, g8.y);
  vec2 sc2 = score8(g4.z, g0.z, g1.z, g2.z, g3.z, g5.z, g6.z, g7.z, g8.z);
  float c10 = (sc1.x - sc0.x) * 4096.0 + (sc1.y - sc0.y);
  float c12 = (sc1.x - sc2.x) * 4096.0 + (sc1.y - sc2.y);
  float c02 = (sc0.x - sc2.x) * 4096.0 + (sc0.y - sc2.y);
  vec3 sel = vec3(0.0, 0.0, 1.0);
  vec2 top = sc2;
  if (c10 >= 0.0 && c12 >= 0.0) {
    sel = vec3(0.0, 1.0, 0.0);
    top = sc1;
  } else if (c10 <= 0.0 && c02 >= 0.0) {
    sel = vec3(1.0, 0.0, 0.0);
    top = sc0;
  }
  if (top.x == 0.0 && top.y == 0.0) { return p4; }
  float b0 = dot(g0, sel);
  float b1 = dot(g1, sel);
  float b2 = dot(g2, sel);
  float b3 = dot(g3, sel);
  float b4 = dot(g4, sel);
  float b5 = dot(g5, sel);
  float b6 = dot(g6, sel);
  float b7 = dot(g7, sel);
  float b8 = dot(g8, sel);
  // findPrincipleAxis: the eight differences to the middle one, scaled so that the largest is 4096 (colorScale = (1 << 24) / max)
  float a0 = abs(b0 - b4);
  float a1 = abs(b1 - b4);
  float a2 = abs(b2 - b4);
  float a3 = abs(b3 - b4);
  float a4 = abs(b5 - b4);
  float a5 = abs(b6 - b4);
  float a6 = abs(b7 - b4);
  float a7 = abs(b8 - b4);
  float mx = max(max(max(a0, a1), max(a2, a3)), max(max(a4, a5), max(a6, a7)));
  float cs1 = idiv(4096.0, mx);
  float cr1 = 4096.0 - cs1 * mx;
  float cs2 = idiv(64.0 * cr1, mx);
  float cr2 = 64.0 * cr1 - cs2 * mx;
  float cs3 = idiv(64.0 * cr2, mx);
  float cs = 4096.0 * cs1 + 64.0 * cs2 + cs3;
  float v0 = floor(a0 * cs / 4096.0 + 0.5);
  float v1 = floor(a1 * cs / 4096.0 + 0.5);
  float v2 = floor(a2 * cs / 4096.0 + 0.5);
  float v3 = floor(a3 * cs / 4096.0 + 0.5);
  float v4 = floor(a4 * cs / 4096.0 + 0.5);
  float v5 = floor(a5 * cs / 4096.0 + 0.5);
  float v6 = floor(a6 * cs / 4096.0 + 0.5);
  float v7 = floor(a7 * cs / 4096.0 + 0.5);
  // the similarity to the middle pixel, first with the cutoff 1 << 9, which decides whether the pattern is reversed
  bool q0 = v0 < 512.0;
  bool q1 = v1 < 512.0;
  bool q2 = v2 < 512.0;
  bool q3 = v3 < 512.0;
  bool q4 = v4 < 512.0;
  bool q5 = v5 < 512.0;
  bool q6 = v6 < 512.0;
  bool q7 = v7 < 512.0;
  float s1 = bf(q0) + bf(q1) + bf(q2) + bf(q3) + bf(q4) + bf(q5) + bf(q6) + bf(q7);
  bool rev = true;
  if (s1 >= 3.0 && s1 <= 5.0) {
    if (q1 && q4 && q5 && !q3 && !q6 && bxor(q0, q7)) {
      rev = false;
    } else if (q2 && q3 && q6 && !q1 && !q4 && bxor(q0, q7)) {
      rev = false;
    } else if (q4 && q6 && q0 && !q1 && !q3 && bxor(q2, q5)) {
      rev = false;
    } else if (q1 && q3 && q7 && !q4 && !q6 && bxor(q2, q5)) {
      rev = false;
    } else if (s1 == 3.0) {
      if ((q0 && q1 && q3) || (q1 && q2 && q4) || (q3 && q5 && q6) || (q4 && q6 && q7)) { rev = false; }
    }
  }
  // and with the cutoff 1 << 11, which is the similarity the rest uses
  bool m0 = v0 < 2048.0;
  bool m1 = v1 < 2048.0;
  bool m2 = v2 < 2048.0;
  bool m3 = v3 < 2048.0;
  bool m4 = v4 < 2048.0;
  bool m5 = v5 < 2048.0;
  bool m6 = v6 < 2048.0;
  bool m7 = v7 < 2048.0;
  float ss = bf(m0) + bf(m1) + bf(m2) + bf(m3) + bf(m4) + bf(m5) + bf(m6) + bf(m7);
  if (ss == 0.0) { return p4; }
  float w0 = v0;
  float w1 = v1;
  float w2 = v2;
  float w3 = v3;
  float w4 = v4;
  float w5 = v5;
  float w6 = v6;
  float w7 = v7;
  if (rev) {
    w0 = 4096.0 - v0;
    w1 = 4096.0 - v1;
    w2 = 4096.0 - v2;
    w3 = 4096.0 - v3;
    w4 = 4096.0 - v4;
    w5 = 4096.0 - v5;
    w6 = 4096.0 - v6;
    w7 = 4096.0 - v7;
  }
  w0 = floor(w0 * 2896.0 / 4096.0 + 0.5);
  w2 = floor(w2 * 2896.0 / 4096.0 + 0.5);
  w5 = floor(w5 * 2896.0 / 4096.0 + 0.5);
  w7 = floor(w7 * 2896.0 / 4096.0 + 0.5);
  // the nine points, moved so that their centroid (rounded towards zero) is 0,0
  float cx = tr9(-w0 + w2 - w3 + w4 - w5 + w7);
  float cy = tr9(w0 + w1 + w2 - w5 - w6 - w7);
  float x0 = -w0 - cx;
  float y0 = w0 - cy;
  float x1 = -cx;
  float y1 = w1 - cy;
  float x2 = w2 - cx;
  float y2 = w2 - cy;
  float x3 = -w3 - cx;
  float y3 = -cy;
  float x4 = -cx;
  float y4 = -cy;
  float x5 = w4 - cx;
  float y5 = -cy;
  float x6 = -w5 - cx;
  float y6 = -w5 - cy;
  float x7 = -cx;
  float y7 = -w6 - cy;
  float x8 = w7 - cx;
  float y8 = -w7 - cy;
  // the inertia tensor: h0 = sum of x x, h1 = sum of y x, h2 = sum of y y, as exact whole numbers (in three parts, see limbs)
  vec3 lxx = limbs(x0, x0) + limbs(x1, x1) + limbs(x2, x2) + limbs(x3, x3) + limbs(x4, x4) + limbs(x5, x5) + limbs(x6, x6) + limbs(x7, x7) + limbs(x8, x8);
  vec3 lyy = limbs(y0, y0) + limbs(y1, y1) + limbs(y2, y2) + limbs(y3, y3) + limbs(y4, y4) + limbs(y5, y5) + limbs(y6, y6) + limbs(y7, y7) + limbs(y8, y8);
  vec3 lxy = limbs(x0, y0) + limbs(x1, y1) + limbs(x2, y2) + limbs(x3, y3) + limbs(x4, y4) + limbs(x5, y5) + limbs(x6, y6) + limbs(x7, y7) + limbs(x8, y8);
  vec3 ld = lxx - lyy;
  vec3 ls = 2.0 * lxy;
  float dd = ld.x * 4096.0 + (ld.y * 64.0 + ld.z);
  float sg = ls.x * 4096.0 + (ls.y * 64.0 + ls.z);
  // dd = h0 - h2 and sg = 2 h1: no direction when both are 0 ('*'); else the axis is '-' (|sg| up to K1 dd), '|' (dd < 0, |sg| up to K2 -dd), '/' (sg > 0) or '\\\\'
  if (dd == 0.0 && sg == 0.0) { return p4; }
  float asg = abs(sg);
  float sub = 0.0;
  if (dd > 0.0 && asg <= ${K1} * dd) {
    sub = refineH(${PIXA}, ${BBA}, ${MMA}, ss);
  } else if (dd < 0.0 && asg <= ${K2} * (-dd)) {
    sub = refineV(${PIXA}, ${BBA}, ${MMA}, ss);
  } else if (sg > 0.0) {
    sub = refineD2(${PIXA}, ${BBA}, ${MMA}, ss);
  } else {
    sub = refineD1(${PIXA}, ${BBA}, ${MMA}, ss);
  }
  // an arrow (the refinements return 100 + its direction, or 200 + it for the diagonals) is checked once here
  if (sub > 99.0) {
    float adir = sub - 100.0;
    float ahf = 1.0;
    if (sub > 199.0) {
      adir = sub - 200.0;
      ahf = 0.0;
    }
    if (checkArrows(adir, ${PIXA}, ${MMA}, ss, ahf) > 0.5) {
      sub = 12.0 + adir - 5.0;
    } else {
      sub = -1.0;
    }
  }
  if (sub < 0.0) { return p4; }
  sub = fixKnights(sub, ${PIXA}, ${MMA}, ss);
  if (sub < 0.0) { return p4; }
`;

// ---- Edge 2x ------------------------------------------------------------------------------------------------------------------------------------------------
// The pixels of the 2x2 (k = 0 top left, 1 top right, 2 bottom left, 3 bottom right) for the kind of edge `sub`, antiAliasGrid2x with interpolate_2x set.  Every corner of
// the 2x2 is made from the two pixels beside the middle one that it touches: corner 0 from p1 and p3, 1 from p1 and p5, 2 from p3 and p7, 3 from p5 and p7 (the original
// writes them out in every case).  Every kind of edge makes the pixel k in one of four ways (mode):
//   1  a knight: the corner T (want 0) or the corner O beside it (want 1) of the two the knight changes; qbc is the greyscale the knight compares with
//   2  a diagonal: the nearest pixel of p's of corner k and the middle one, mixed 1:1 with the middle one
//   3  an arrow, which has two corners X (want 0) and Y (want 1), made from the pixels of the corners cA and cB; hA, hB are its "half-arrow" cases
//   0  the middle pixel
const KNIGHTS = [      // sub, [T, O] in 2x, [T, O] in 3x, the greyscale compared with, and the corner (in 2x numbers, 0..3) of T
  [1, [2, 3], [6, 7], 'b8', 2], [2, [1, 0], [2, 1], 'b0', 1], [4, [1, 3], [2, 5], 'b8', 1], [5, [2, 0], [6, 3], 'b0', 2],
  [7, [0, 2], [0, 3], 'b6', 0], [8, [3, 1], [8, 5], 'b2', 3], [10, [3, 2], [8, 7], 'b6', 3], [11, [0, 1], [0, 1], 'b2', 0],
];
const knightLines = (col) => KNIGHTS.map(([sub, two, three, bc, corner], i) => {
  const [T, O] = col === 2 ? two : three;
  return `  ${i ? '} else ' : ''}if (sub == ${sub}.0) {
    qbc = ${bc};
    cA = ${corner}.0;
    if (k == ${T}.0) { mode = 1.0; want = 0.0; }
    if (k == ${O}.0) { mode = 1.0; want = 1.0; }`;
}).join('\n');
// the two pixels of a corner and their greyscales, for the corner number c
const CORNER = (a, b, ba, bb, c) => `  vec4 ${a} = p1;
  vec4 ${b} = p3;
  float ${ba} = b1;
  float ${bb} = b3;
  if (${c} > 0.5) {
    ${b} = p5;
    ${bb} = b5;
  }
  if (${c} > 1.5) {
    ${a} = p3;
    ${ba} = b3;
    ${b} = p7;
    ${bb} = b7;
  }
  if (${c} > 2.5) {
    ${a} = p5;
    ${ba} = b5;
  }`;

const EDGE2X = `
vec4 draw2(float mode, float want, vec4 c, vec4 qa, vec4 qb, float qba, float qbb, float qbc, bool hA, vec4 ra, vec4 rb, float rba, float rbb, bool hB, float b4, vec3 sel) {
  vec4 tA = nearest3(qa, qb, c);
  if (mode > 1.5 && mode < 2.5) { return i11(tA, c); }
  bool pcA = para(c, qa, qb, b4, qba, qbb, sel);
  if (mode < 1.5) {
    if (pcA) { return c; }
    if (abs(b4 - greyq(tA, sel)) <= abs(b4 - qbc)) {
      if (want < 0.5) { return i31(tA, c); }
      return i31(c, tA);
    }
    if (want < 0.5) { return i11(tA, c); }
    return c;
  }
  vec4 tB = nearest3(ra, rb, c);
  bool pcB = para(c, ra, rb, b4, rba, rbb, sel);
  vec4 cA = c;
  bool bA = false;
  if (!pcA) {
    if (hA) {
      cA = i11(c, tA);
      bA = true;
    } else {
      cA = i21(c, tA);
    }
  }
  vec4 cB = c;
  bool bB = false;
  if (!pcB) {
    if (hB) {
      cB = i11(c, tB);
      bB = true;
    } else {
      cB = i21(c, tB);
    }
  }
  if (want < 0.5) {
    if (!bA && bB) { return i21(c, cB); }
    return cA;
  }
  if (bA) { return i21(c, cA); }
  return cB;
}
vec4 scale(float sx, float sy) {${EDGE_DETECT}
  float k = sy * 2.0 + sx;
  float mode = 0.0;
  float want = 0.0;
  float cA = 0.0;
  float cB = 0.0;
  float qbc = b0;
  bool hA = false;
  bool hB = false;
${knightLines(2)}
  } else if (sub == 3.0 || sub == 16.0 || sub == 17.0) {
    if (k == 1.0 && sub != 16.0) {
      mode = 2.0;
      cA = 1.0;
    }
    if (k == 2.0 && sub != 17.0) {
      mode = 2.0;
      cA = 2.0;
    }
  } else if (sub == 9.0 || sub == 18.0 || sub == 19.0) {
    if (k == 0.0 && sub != 18.0) { mode = 2.0; }
    if (k == 3.0 && sub != 19.0) {
      mode = 2.0;
      cA = 3.0;
    }
  } else if (sub == 12.0) {
    cB = 2.0;
    hA = ss == 2.0 && m4 && m2;
    hB = ss == 2.0 && m4 && m7;
    if (k == 0.0) { mode = 3.0; want = 0.0; }
    if (k == 2.0) { mode = 3.0; want = 1.0; }
  } else if (sub == 13.0) {
    cA = 1.0;
    cB = 3.0;
    hA = ss == 2.0 && m3 && m0;
    hB = ss == 2.0 && m3 && m5;
    if (k == 1.0) { mode = 3.0; want = 0.0; }
    if (k == 3.0) { mode = 3.0; want = 1.0; }
  } else if (sub == 14.0) {
    cB = 1.0;
    hA = ss == 2.0 && m6 && m5;
    hB = ss == 2.0 && m6 && m7;
    if (k == 0.0) { mode = 3.0; want = 0.0; }
    if (k == 1.0) { mode = 3.0; want = 1.0; }
  } else if (sub == 15.0) {
    cA = 2.0;
    cB = 3.0;
    hA = ss == 2.0 && m1 && m0;
    hB = ss == 2.0 && m1 && m2;
    if (k == 2.0) { mode = 3.0; want = 0.0; }
    if (k == 3.0) { mode = 3.0; want = 1.0; }
  }
  if (mode < 0.5) { return p4; }
${CORNER('qa', 'qb', 'qba', 'qbb', 'cA')}
${CORNER('ra', 'rb', 'rba', 'rbb', 'cB')}
  return draw2(mode, want, p4, qa, qb, qba, qbb, qbc, hA, ra, rb, rba, rbb, hB, b4, sel);
}
`;

// ---- Edge 3x ------------------------------------------------------------------------------------------------------------------------------------------------
// antiAliasGridClean3x: the 3x3 pixels (k = 0 .. 8) are the middle pixel except for the corners of the kind of edge (k 0, 2, 6, 8: the corners 0, 1, 2, 3 of the 2x2):
// modes as above, with no interpolation:
//   1  a knight: the corner T (want 0) is the nearest pixel, its neighbour O (want 1) too if the greyscale of that is as near to the middle one as qbc's
//   2  a diagonal: the nearest pixel
//   3  an arrow: the nearest pixel
// and for the knights and the arrows the middle pixel again when PARANOID_KNIGHTS / PARANOID_ARROWS say so.
const EDGE3X = `
vec4 draw3(float mode, float want, vec4 c, vec4 qa, vec4 qb, float qba, float qbb, float qbc, float b4, vec3 sel) {
  vec4 t = nearest3(qa, qb, c);
  if (mode > 1.5 && mode < 2.5) { return t; }
  if (para(c, qa, qb, b4, qba, qbb, sel)) { return c; }
  if (mode < 1.5 && want > 0.5) {
    if (abs(b4 - greyq(t, sel)) <= abs(b4 - qbc)) { return t; }
    return c;
  }
  return t;
}
vec4 scale(float sx, float sy) {${EDGE_DETECT}
  float k = sy * 3.0 + sx;
  float mode = 0.0;
  float want = 0.0;
  float cA = 0.0;
  float qbc = b0;
${knightLines(3)}
  } else if (sub == 3.0 || sub == 16.0 || sub == 17.0) {
    if (k == 2.0 && sub != 16.0) {
      mode = 2.0;
      cA = 1.0;
    }
    if (k == 6.0 && sub != 17.0) {
      mode = 2.0;
      cA = 2.0;
    }
  } else if (sub == 9.0 || sub == 18.0 || sub == 19.0) {
    if (k == 0.0 && sub != 18.0) { mode = 2.0; }
    if (k == 8.0 && sub != 19.0) {
      mode = 2.0;
      cA = 3.0;
    }
  } else if (sub == 12.0) {
    if (k == 0.0) { mode = 3.0; }
    if (k == 6.0) {
      mode = 3.0;
      cA = 2.0;
    }
  } else if (sub == 13.0) {
    if (k == 2.0) {
      mode = 3.0;
      cA = 1.0;
    }
    if (k == 8.0) {
      mode = 3.0;
      cA = 3.0;
    }
  } else if (sub == 14.0) {
    if (k == 0.0) { mode = 3.0; }
    if (k == 2.0) {
      mode = 3.0;
      cA = 1.0;
    }
  } else if (sub == 15.0) {
    if (k == 6.0) {
      mode = 3.0;
      cA = 2.0;
    }
    if (k == 8.0) {
      mode = 3.0;
      cA = 3.0;
    }
  }
  if (mode < 0.5) { return p4; }
${CORNER('qa', 'qb', 'qba', 'qbb', 'cA')}
  return draw3(mode, want, p4, qa, qb, qba, qbb, qbc, b4, sel);
}
`;

S.edge2x = EDGE_COMMON + EDGE2X;
S.edge3x = EDGE_COMMON + EDGE3X;
