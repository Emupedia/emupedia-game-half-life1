// Scalers of several passes (Super-xBR, ScaleFX ...) for the WebGL, WebGL2 and WebGPU renderers, in the dialect of scaler-shaders.js.
//
// A scaler is { scale, passes }: scale is how many times as large the result is; each pass is { out, inputs, source }:
//   out     the size of the pass's result, in times the size of the picture the scaler is given (320x200, or what an earlier run of the scaler made
//           of it, see levelsFor): 1 = the same, 2 = twice as wide and high ...
//   inputs  which textures the pass reads, in the order of T0, T1, T2, T3 below: 'src' is the picture (what the scaler was asked to enlarge)
//           and 'p0', 'p1' ... are the results of the earlier passes (the pass with that index in this list)
//   source  the pass in the dialect: it defines   vec4 shade(float ox, float oy)   which gives the colour (0..1 in every channel) of the pixel
//           (ox, oy) of the result of the pass, ox and oy whole numbers counted from the top left (row 0 first), and may use
//             T0(x, y) .. T3(x, y)   the texel (x, y) of that input, 0..1 in every channel, the nearest edge texel for what is outside
//             T0W T0H .. T3W T3H     the size of the input, OUTW OUTH the size of the result of this pass (floats)
//             eq(a, b) ne(a, b)      all four channels equal / not equal (vec4)
//             fmod(x, y), idiv(n, d) floats; floor((n + 0.5) / d) for whole numbers
//           (and everything the dialect has: loops with int variables, int, float arrays, vectors; no ternary, no assignment to parameters; see
//           scaler-shaders.js and toWGSL).  Every pass draws into an RGBA8 texture (what a pass hands on to the next is quantized to 8 bits), unless the
//           pass has `float: true`: then it draws into an RGBA32F texture (what ScaleFX needs for its first two passes), which a renderer can only make
//           when the card has float render targets (its supports(name) says so).
// The last pass's result is what the renderer shows.  The renderers run the passes in a row for the picture and again for the information bar.

import { toWGSL, ANY_SCALE, SCALER_OUT, PICTURE_W as W, PICTURE_H as H } from './scaler-shaders.js';

export const PASS_SCALERS = {};

/** For checking the passes themselves: every pixel of the picture four times (nearest), made through an intermediate texture of its own. */
PASS_SCALERS.passtest = {
  scale: 2,
  passes: [
    { out: 1, inputs: ['src'], source: `
vec4 shade(float ox, float oy) {
  vec4 c = T0(ox, oy);
  return vec4(1.0 - c.r, 1.0 - c.g, 1.0 - c.b, c.a);
}` },
    { out: 2, inputs: ['p0', 'src'], source: `
vec4 shade(float ox, float oy) {
  float x = floor(ox * 0.5);
  float y = floor(oy * 0.5);
  vec4 c = T0(x, y);
  vec4 d = T1(x, y);
  return vec4(1.0 - c.r, 1.0 - c.g, 1.0 - c.b, d.a);
}` },
  ],
};

// ---- Super-xBR -----------------------------------------------------------------------------------------------------------------------
// Hyllian's Super-xBR, from the "super-xbr" shaders of libretro's common-shaders (xbr/shaders/super-xbr/super-xbr-pass0.cg, -pass1.cg, -pass2.cg),
// Copyright (c) 2015 Hyllian (sergiogdb@gmail.com), MIT.  The passes are ported line by line; the parameters are the defaults of the libretro
// `#pragma parameter` lines (and so of its presets): XBR_EDGE_STR 2.0, XBR_WEIGHT 1.0, XBR_ANTI_RINGING 1.0 (with 1.0 the extra term of the anti-ringing
// limits, (1 - XBR_ANTI_RINGING) * ..., is zero and left out).  The weights wp1..wp6 and the two filter weights are those of each pass.
//   superxbr    the preset super-xbr-2p without its last pass (custom-jinc2-sharper, a resampler to the screen: the sharp-scaling stage that follows
//               does that here): pass0 (1x) + pass1 (2x)
//   superxbr3   the preset super-xbr-3p-smoother without that pass: pass0 (1x) + pass1 (2x) + pass2 (2x)
// How it works (the layout of the 2x result):
//   pass0  out 1x, reads src: at every pixel (x, y) it filters the 4x4 pixels (x-1 .. x+2, y-1 .. y+2) of the picture into the colour in the middle of
//          the 2x2 pixels E F / H I (x .. x+1, y .. y+1) - a pixel of the result of pass 0 sits "between" the pixels of the picture, down and right of (x, y)
//   pass1  out 2x, reads p0 and src: of the four pixels of the 2x result that belong to the pixel (x, y) the one at the top left (2x, 2y) is the pixel of
//          the picture itself and the one at the bottom right (2x+1, 2y+1) is the result of pass 0; the other two, (2x+1, 2y) and (2x, 2y+1), are
//          filtered from the taps of both (a diamond around them, with the same filter turned by 45 degrees)
//   pass2  out 2x, reads p1: the same filter again, on the 2x result, which also moves the picture half a pixel back (see below)
// The picture of passes 0 and 1 is half a pixel of the 2x result (a quarter of a pixel of the picture) up and left of where it should be: the originals
// put the picture's pixel at (2x, 2y) and the colour between four pixels at (2x+1, 2y+1).  Pass 2 takes the colour between the four pixels up and left of
// each pixel, which moves it back; so `superxbr3` is in place and `superxbr` is half a pixel of the 2x result up and left, as the original preset is.
// Taps outside the picture are the nearest edge pixel, as everywhere in this file (libretro's textures default to a transparent black border; the
// oracle run for this port clamped them to the edge like T0 .. T3 do).
// Alpha: the originals use rgb only.  Here the passes work on the picture and its alpha together: the colour is multiplied by its alpha (premultiplied)
// when it is read from the picture, all four channels go through the same filter, the same blend and the same limits as the rgb of the original
// (the luma that finds the edges is that of the premultiplied colour, i.e. of the picture on black, which is what the original sees when there is no
// transparency), pass 0 and 1 hand premultiplied colours on and the last pass divides the alpha out again.  An opaque picture is the original's result
// exactly (alpha 1: nothing changes, the limits keep alpha at exactly 1); a transparent pixel is black with alpha 0 and gives no dark fringe where
// it borders an opaque colour (the interpolated alpha makes the edge soft instead).
const XBR_WEIGHTS = {                                   // wp1 .. wp6 and the two filter weights of each pass (before the XBR_WEIGHT factor, which is 1.0)
  pass0: { wp: [2, 1, -1, 4, -1, 1], weight1: '1.29633 / 10.0', weight2: '1.75068 / 10.0 / 2.0' },
  pass1: { wp: [8, 0, 0, 0, 0, 0], weight1: '1.75068 / 10.0', weight2: '1.29633 / 10.0 / 2.0' },
  pass2: { wp: [1, 0, 2, 3, -2, 1], weight1: '1.29633 / 10.0', weight2: '1.75068 / 10.0 / 2.0' },
};

// the filter itself, the same in the three passes; xbr() gets the 16 taps (the names of the originals: P0 P1 / B C / D E F F4 / G H I I4 / P2 P3 / H5 I5)
// as premultiplied colours and returns the colour between E F H I, premultiplied.  `last`: the pass makes the result, so its colours are made straight
const xbrCore = (w, last) => `
const float XBR_EDGE_STR = 2.0;
const float XBR_WEIGHT = 1.0;
const float WEIGHT1 = XBR_WEIGHT * ${w.weight1};
const float WEIGHT2 = XBR_WEIGHT * ${w.weight2};
const float WP1 = ${w.wp[0].toFixed(1)};
const float WP2 = ${w.wp[1].toFixed(1)};
const float WP3 = ${w.wp[2].toFixed(1)};
const float WP4 = ${w.wp[3].toFixed(1)};
const float WP5 = ${w.wp[4].toFixed(1)};
const float WP6 = ${w.wp[5].toFixed(1)};

vec4 pm(vec4 c) { return vec4(c.rgb * c.a, c.a); }
vec4 fin(vec4 c) {
${last ? `  if (c.a < 0.001) { return vec4(0.0); }
  return vec4(clamp(c.rgb / c.a, vec3(0.0), vec3(1.0)), c.a);` : '  return c;'}
}
float luma(vec4 c) { return dot(c.rgb, vec3(0.2126, 0.7152, 0.0722)); }
float df(float a, float b) { return abs(a - b); }
float d_wd(float b0, float b1, float c0, float c1, float c2, float d0, float d1, float d2, float d3, float e1, float e2, float e3, float f2, float f3) {
  return WP1 * (df(c1, c2) + df(c1, c0) + df(e2, e1) + df(e2, e3)) + WP2 * (df(d2, d3) + df(d0, d1)) + WP3 * (df(d1, d3) + df(d0, d2)) + WP4 * df(d1, d2) + WP5 * (df(c0, c2) + df(e1, e3)) + WP6 * (df(b0, b1) + df(f2, f3));
}
float hv_wd(float i1, float i2, float i3, float i4, float e1, float e2, float e3, float e4) {
  return WP4 * (df(i1, i2) + df(i3, i4)) + WP1 * (df(i1, e1) + df(i2, e2) + df(i3, e3) + df(i4, e4));
}
vec4 xbr(vec4 P0, vec4 P1, vec4 P2, vec4 P3, vec4 B, vec4 C, vec4 D, vec4 E, vec4 F, vec4 G, vec4 H, vec4 I, vec4 F4, vec4 I4, vec4 H5, vec4 I5) {
  float b = luma(B);
  float c = luma(C);
  float d = luma(D);
  float e = luma(E);
  float f = luma(F);
  float g = luma(G);
  float h = luma(H);
  float i = luma(I);
  float i4 = luma(I4);
  float p0 = luma(P0);
  float i5 = luma(I5);
  float p1 = luma(P1);
  float h5 = luma(H5);
  float p2 = luma(P2);
  float f4 = luma(F4);
  float p3 = luma(P3);
  float d_edge = d_wd(d, b, g, e, c, p2, h, f, p1, h5, i, f4, i5, i4) - d_wd(c, f4, b, f, i4, p0, e, i, p3, d, h, i5, g, h5);
  float hv_edge = hv_wd(f, i, e, h, c, i5, b, h5) - hv_wd(e, f, h, i, d, f4, g, i4);
  float limits = XBR_EDGE_STR + 0.000001;
  float edge_strength = smoothstep(0.0, limits, abs(d_edge));
  float w1a = -WEIGHT1;
  float w1b = WEIGHT1 + 0.5;
  float w2a = -WEIGHT2;
  float w2b = WEIGHT2 + 0.25;
  vec4 c1 = P2 * w1a + H * w1b + F * w1b + P1 * w1a;
  vec4 c2 = P0 * w1a + E * w1b + I * w1b + P3 * w1a;
  vec4 c3 = (D + G) * w2a + (E + H) * w2b + (F + I) * w2b + (F4 + I4) * w2a;
  vec4 c4 = (C + B) * w2a + (F + E) * w2b + (I + H) * w2b + (I5 + H5) * w2a;
  float use_d = step(0.0, d_edge);
  float use_hv = step(0.0, hv_edge);
  vec4 color = mix(mix(c1, c2, use_d), mix(c3, c4, use_hv), 1.0 - edge_strength);
  vec4 lo = min(E, min(F, min(H, I)));
  vec4 hi = max(E, max(F, max(H, I)));
  return clamp(color, lo, hi);
}
`;

// pass 0: the 4x4 taps around (x, y) of the picture, one result pixel per picture pixel
const XBR_PASS0 = (last) => xbrCore(XBR_WEIGHTS.pass0, last) + `
vec4 shade(float ox, float oy) {
  vec4 P0 = pm(T0(ox - 1.0, oy - 1.0));
  vec4 P1 = pm(T0(ox + 2.0, oy - 1.0));
  vec4 P2 = pm(T0(ox - 1.0, oy + 2.0));
  vec4 P3 = pm(T0(ox + 2.0, oy + 2.0));
  vec4 B = pm(T0(ox, oy - 1.0));
  vec4 C = pm(T0(ox + 1.0, oy - 1.0));
  vec4 H5 = pm(T0(ox, oy + 2.0));
  vec4 I5 = pm(T0(ox + 1.0, oy + 2.0));
  vec4 D = pm(T0(ox - 1.0, oy));
  vec4 F4 = pm(T0(ox + 2.0, oy));
  vec4 G = pm(T0(ox - 1.0, oy + 1.0));
  vec4 I4 = pm(T0(ox + 2.0, oy + 1.0));
  vec4 E = pm(T0(ox, oy));
  vec4 F = pm(T0(ox + 1.0, oy));
  vec4 H = pm(T0(ox, oy + 1.0));
  vec4 I = pm(T0(ox + 1.0, oy + 1.0));
  return fin(xbr(P0, P1, P2, P3, B, C, D, E, F, G, H, I, F4, I4, H5, I5));
}`;

// pass 1: T0 = the result of pass 0 (it sits at the odd, odd pixels of the 2x result), T1 = the picture (at the even, even pixels).  Those two kinds
// are passed on as they are; at the other two (odd, even and even, odd) the filter runs: g1 points from the pixel to its two neighbours that are picture
// pixels (E and I), g2 to its two neighbours that are results of pass 0 (F and H), the taps are at multiples of one 2x pixel from it (q is a pixel of
// the 2x grid, S0/S1 the texel of pass 0 / of the picture it falls in; the original reaches the same texels through steps of half a texel)
const XBR_PASS1 = (last) => xbrCore(XBR_WEIGHTS.pass1, last) + `
vec4 S0(float qx, float qy) { return T0(floor(qx * 0.5), floor(qy * 0.5)); }
vec4 S1(float qx, float qy) { return pm(T1(floor(qx * 0.5), floor(qy * 0.5))); }
vec4 shade(float ox, float oy) {
  float px = fmod(ox, 2.0);
  float py = fmod(oy, 2.0);
  if (px + py > 1.5) { return fin(S0(ox, oy)); }
  if (px + py < 0.5) { return fin(S1(ox, oy)); }
  float g1x = px;
  float g1y = 1.0 - px;
  float g2x = 1.0 - px;
  float g2y = px;
  vec4 P0 = S1(ox - 3.0 * g1x, oy - 3.0 * g1y);
  vec4 P1 = S0(ox - 3.0 * g2x, oy - 3.0 * g2y);
  vec4 P2 = S0(ox + 3.0 * g2x, oy + 3.0 * g2y);
  vec4 P3 = S1(ox + 3.0 * g1x, oy + 3.0 * g1y);
  vec4 B = S0(ox - 2.0 * g1x - g2x, oy - 2.0 * g1y - g2y);
  vec4 C = S1(ox - g1x - 2.0 * g2x, oy - g1y - 2.0 * g2y);
  vec4 D = S0(ox - 2.0 * g1x + g2x, oy - 2.0 * g1y + g2y);
  vec4 E = S1(ox - g1x, oy - g1y);
  vec4 F = S0(ox - g2x, oy - g2y);
  vec4 G = S1(ox - g1x + 2.0 * g2x, oy - g1y + 2.0 * g2y);
  vec4 H = S0(ox + g2x, oy + g2y);
  vec4 I = S1(ox + g1x, oy + g1y);
  vec4 F4 = S1(ox + g1x - 2.0 * g2x, oy + g1y - 2.0 * g2y);
  vec4 I4 = S0(ox + 2.0 * g1x - g2x, oy + 2.0 * g1y - g2y);
  vec4 H5 = S1(ox + g1x + 2.0 * g2x, oy + g1y + 2.0 * g2y);
  vec4 I5 = S0(ox + 2.0 * g1x + g2x, oy + 2.0 * g1y + g2y);
  return fin(xbr(P0, P1, P2, P3, B, C, D, E, F, G, H, I, F4, I4, H5, I5));
}`;

// pass 2: T0 = the result of pass 1; the taps are the 2x pixels up and left of (ox, oy), the colour found is that between E F H I (premultiplied in, straight out)
const XBR_PASS2 =(last) => xbrCore(XBR_WEIGHTS.pass2, last) + `
vec4 shade(float ox, float oy) {
  vec4 P0 = T0(ox - 2.0, oy - 2.0);
  vec4 P1 = T0(ox + 1.0, oy - 2.0);
  vec4 P2 = T0(ox - 2.0, oy + 1.0);
  vec4 P3 = T0(ox + 1.0, oy + 1.0);
  vec4 B = T0(ox - 1.0, oy - 2.0);
  vec4 C = T0(ox, oy - 2.0);
  vec4 H5 = T0(ox - 1.0, oy + 1.0);
  vec4 I5 = T0(ox, oy + 1.0);
  vec4 D = T0(ox - 2.0, oy - 1.0);
  vec4 F4 = T0(ox + 1.0, oy - 1.0);
  vec4 G = T0(ox - 2.0, oy);
  vec4 I4 = T0(ox + 1.0, oy);
  vec4 E = T0(ox - 1.0, oy - 1.0);
  vec4 F = T0(ox, oy - 1.0);
  vec4 H = T0(ox - 1.0, oy);
  vec4 I = T0(ox, oy);
  return fin(xbr(P0, P1, P2, P3, B, C, D, E, F, G, H, I, F4, I4, H5, I5));
}`;

PASS_SCALERS.superxbr = {
  scale: 2,
  passes: [
    { out: 1, inputs: ['src'], source: XBR_PASS0(false) },
    { out: 2, inputs: ['p0', 'src'], source: XBR_PASS1(true) },
  ],
};

PASS_SCALERS.superxbr3 = {
  scale: 2,
  passes: [
    { out: 1, inputs: ['src'], source: XBR_PASS0(false) },
    { out: 2, inputs: ['p0', 'src'], source: XBR_PASS1(false) },
    { out: 2, inputs: ['p1'], source: XBR_PASS2(true) },
  ],
};
// ---- end of Super-xBR ----------------------------------------------------------------------------------------------------------------

// ---- ScaleFX -------------------------------------------------------------------------------------------------------------------------
// Sp00kyFox's ScaleFX, from the "scalefx" shaders of libretro's common-shaders (scalefx/shaders/scalefx-pass0.cg .. -pass4.cg, preset scalefx.cgp),
// Copyright (c) 2016 Sp00kyFox - ScaleFX@web.de, MIT.  ScaleFX is an edge interpolation made for pixel art: it finds the corners and the edges of the
// picture (slopes of up to six pixels) and fills the 3x3 sub-pixels of every pixel with the colour of the pixel itself or of one of its neighbours up,
// down, left or right (one or two pixels away), so the result has only the colours of the picture.  The passes are ported line by line; the parameters
// are the defaults of the `#pragma parameter` lines of the originals (the preset sets no others): SFX_CLR 0.50, SFX_SAA 1.00, SFX_SCN 1.0.  Passes 0 to
// 3 are 1x of what they read and pass 4 is 3x, as in the preset; passes 0 and 1 draw into RGBA32F textures (`float: true`, the preset's
// float_framebuffer: the metric must not be quantized), the others into RGBA8.  Where a renderer has no float render targets supports() says so.
//   scalefx   the preset scalefx.cgp: pass0 (1x, float) + pass1 (1x, float) + pass2 (1x) + pass3 (1x) + pass4 (3x), the result is 3x the picture
//   scalefx6  the same and a sixth pass that doubles the result (nearest), 6x; it is the `variants` entry of scalefx for a scale of 6, see passNameFor
//   scalefxhybrid, scalefxhybrid6   ScaleFX-Hybrid, the preset scalefx-hybrid.cgp: the same passes but a pass 1 with SFX_SAA 0.0 (the preset's one parameter) and
//             pass 4 of scalefx-pass4-hybrid.cg instead of scalefx-pass4.cg (see SFX_PASS4_HYBRID below); 3x and 6x like scalefx
// How it works (the four corners of a pixel are x = upper left, y = upper right, z = lower right, w = lower left; A B C / D E F / G H I are the pixel
// E and its neighbours, and the same letters name the same pixels in every pass):
//   pass0  reads src: the colour distance (Compuphase's, "redmean") from E to A, B, C and F: x y z w
//   pass1  reads p0: the strength of each of the four corners of the pixel, from the distances around it (x y z w)
//   pass2  reads p1 and p0: resolves the corner candidates that contradict each other at the junctions of four pixels (a majority vote of the "dominance"
//          of the four corners that meet there, then the strength is injected where it makes no new contradiction), drops single pixels and ends of lines,
//          and tags each corner of the pixel with 1 = there is a corner, 2 = horizontal edge, 4 = vertical edge, 8 = orientation: (sum) / 15
//   pass3  reads p2: from the tags of the pixel and of the pixels up to three away (D D0 D1, F F0 F1, B B0 B1, H H0 H1) it finds which edge level
//          (1 to 6: the levels 1, 3, 4 and 6 end in a corner, 2 and 5 in the mid of a side) is there and which of the nine pixels (0 = E, 1 = D, 2 = D0,
//          3 = F, 4 = F0, 5 = B, 6 = B0, 7 = H, 8 = H0) the four corner sub-pixels (crn) and the four mid sub-pixels (mid) take their colour from:
//          (crn + 9 * mid) / 80, one channel per corner / side
//   pass4  reads p3 and src: the result pixel (3x + i, 3y + j) is the sub-pixel (i, j) of the pixel (x, y): the colour of the neighbour that pass 3
//          named for it (the one in the middle is the pixel itself)
// The dialect has no bool vectors, so the bool4 and bool2 of the originals are floats (vec4, vec2 where the original has vectors) that are 0.0 or 1.0:
// a && b is a * b, a || b is max(a, b), !a is 1.0 - a and the ?: chains are sel(c, a, b) = c ? a : b, nested as the original nests them; the tags that
// pass 2 and pass 3 hand on are the originals' own (bits of one channel, the same encoding).  Where the original compares or computes with the data
// (distances, strengths, dominance) the expressions are the same and in the same order.
// Taps outside the picture are the nearest edge pixel, as everywhere in this file (libretro's textures default to a transparent black border; the oracle
// run for this port, the Cg passes translated to GLSL ES 3.00, clamped them to the edge like T0 .. T3 do).  That run gave the same textures after every
// pass, bit by bit, and the same result in WebGL and WebGL2 for the frames of the game and for synthetic pictures.  The result is made of copies of
// pixels, so a difference in how a compiler rounds can only change which pixel an exact tie picks: WebGPU evaluates a product like pass 1's
// (wght1 * wght2) * (a.x * a.y) as written, ANGLE's compiler regroups it, and on dithered gradients (many nearly equal colours) that flips a few ties.
// Alpha: the originals use rgb only.  The colours are never calculated with: pass 4 copies a pixel of the picture as it is (rgb and alpha, straight), so
// there is nothing to premultiply or to divide and nothing is mixed at a border of transparency: no dark fringe, and a transparent pixel stays what it
// is.  The only place where colour is looked at is the metric of pass 0, which gets the picture on black (the colour multiplied by its alpha, as in the
// Super-xBR section) and, where the alphas differ, at least that difference: dist = max(dist(rgb * a), |alpha A - alpha B|).  For an opaque picture the
// alpha difference is 0 and `max` leaves the distance as it is, so the result is the original's, exactly; a transparent pixel is a different colour than
// any opaque one (also than an opaque black one), and two transparent pixels are the same colour whatever their rgb.  Equal colours are at distance 0
// exactly (the first line of cdist; without it a compiler that fuses the multiplication by alpha with the subtraction leaves a rounding error between
// two equal translucent pixels, which pass 1 and 2 then take for a difference).  The game's pictures have alpha 0 or 1 only, where it makes no difference.
const SFX_PASS0 = `
vec4 pm(vec4 c) { return vec4(c.rgb * c.a, c.a); }
// Reference: http://www.compuphase.com/cmetric.htm (the alpha term and the first line are the additions of this port)
float cdist(vec4 A, vec4 B) {
  if (eq(A, B)) { return 0.0; }
  float r = 0.5 * (A.r + B.r);
  vec3 d = A.rgb - B.rgb;
  vec3 c = vec3(2.0 + r, 4.0, 3.0 - r);
  float m = sqrt(dot(c * d, d)) / 3.0;
  return max(m, abs(A.a - B.a));
}
vec4 shade(float ox, float oy) {
  vec4 A = pm(T0(ox - 1.0, oy - 1.0));
  vec4 B = pm(T0(ox, oy - 1.0));
  vec4 C = pm(T0(ox + 1.0, oy - 1.0));
  vec4 E = pm(T0(ox, oy));
  vec4 F = pm(T0(ox + 1.0, oy));
  return vec4(cdist(E, A), cdist(E, B), cdist(E, C), cdist(E, F));
}`;

// pass 1: T0 = p0.  The strength of one corner of E (the upper left one is made from D and B, the pixels beside E at it, and A, the one across): d is the
// distance between the two pixels beside E (D.z), a the distances of E to them, b those of the pixel across to them; the condition (SFX_SAA || ...) of
// the original is true with SFX_SAA 1.00
const sfxPass1 = (saa) => `
const float SFX_CLR = 0.50;
const float SFX_SAA = ${saa.toFixed(2)};
float str(float d, vec2 a, vec2 b) {
  float diff = a.x - a.y;
  float wght1 = max(SFX_CLR - d, 0.0) / SFX_CLR;
  float sg = -diff;
  if (min(a.x, b.x) + a.x > min(a.y, b.y) + a.y) { sg = diff; }
  float wght2 = clamp((1.0 - d) + sg, 0.0, 1.0);
  if (SFX_SAA > 0.5 || 2.0 * d < a.x + a.y) { return (wght1 * wght2) * (a.x * a.y); }
  return 0.0;
}
vec4 shade(float ox, float oy) {
  vec4 A = T0(ox - 1.0, oy - 1.0);
  vec4 B = T0(ox, oy - 1.0);
  vec4 D = T0(ox - 1.0, oy);
  vec4 E = T0(ox, oy);
  vec4 F = T0(ox + 1.0, oy);
  vec4 G = T0(ox - 1.0, oy + 1.0);
  vec4 H = T0(ox, oy + 1.0);
  vec4 I = T0(ox + 1.0, oy + 1.0);
  return vec4(
    str(D.z, vec2(D.w, E.y), vec2(A.w, D.y)),
    str(F.x, vec2(E.w, E.y), vec2(B.w, F.y)),
    str(H.z, vec2(E.w, H.y), vec2(H.w, I.y)),
    str(H.x, vec2(D.w, H.y), vec2(G.w, G.y)));
}`;
const SFX_PASS1 = sfxPass1(1);

// pass 2: T0 = p1 (the strengths, "As" .. "Is" below), T1 = p0 (the metric, "A" .. "I").  jS and jD are the strength and the dominance of the four
// corners that meet at one of the four junctions of the pixel (jx = at its upper left corner ...); vote() is the majority vote of the original for one of
// the four (d is its dominance, nx, op and pv those of the next, the opposite and the previous one: .yzwx, .zwxy and .wxyz of the original)
const SFX_PASS2 = `
vec4 dom(vec3 x, vec3 y, vec3 z, vec3 w) {
  return 2.0 * vec4(x.y, y.y, z.y, w.y) - (vec4(x.x, y.x, z.x, w.x) + vec4(x.z, y.z, z.z, w.z));
}
bool jclear(vec2 crn, vec2 a, vec2 b) {
  return (crn.x >= max(min(a.x, a.y), min(b.x, b.y))) && (crn.y >= max(min(a.x, b.y), min(b.x, a.y)));
}
bool vote(float d, float nx, float op, float pv) {
  return d > 0.0 && ((nx <= 0.0 && pv <= 0.0) || (d + op > nx + pv));
}
bool inject(bool jd, bool jv1, bool jv2, bool jown, float nz, float sa, float sb) {
  return jd || (!(jv1 || jv2) && nz != 0.0 && (jown || sa > sb));
}
float tag(bool res, bool clr, float h, float v, float hh, float vv) {
  float hori = float(h < v && clr);
  float vert = float(h > v && clr);
  float ori = float(h + hh > v + vv);
  return (float(res) + 2.0 * hori + 4.0 * vert + 8.0 * ori) / 15.0;
}
vec4 shade(float ox, float oy) {
  vec4 A = T1(ox - 1.0, oy - 1.0);
  vec4 B = T1(ox, oy - 1.0);
  vec4 D = T1(ox - 1.0, oy);
  vec4 E = T1(ox, oy);
  vec4 F = T1(ox + 1.0, oy);
  vec4 G = T1(ox - 1.0, oy + 1.0);
  vec4 H = T1(ox, oy + 1.0);
  vec4 I = T1(ox + 1.0, oy + 1.0);
  vec4 As = T0(ox - 1.0, oy - 1.0);
  vec4 Bs = T0(ox, oy - 1.0);
  vec4 Cs = T0(ox + 1.0, oy - 1.0);
  vec4 Ds = T0(ox - 1.0, oy);
  vec4 Es = T0(ox, oy);
  vec4 Fs = T0(ox + 1.0, oy);
  vec4 Gs = T0(ox - 1.0, oy + 1.0);
  vec4 Hs = T0(ox, oy + 1.0);
  vec4 Is = T0(ox + 1.0, oy + 1.0);

  vec4 jSx = vec4(As.z, Bs.w, Es.x, Ds.y);
  vec4 jDx = dom(As.yzw, Bs.zwx, Es.wxy, Ds.xyz);
  vec4 jSy = vec4(Bs.z, Cs.w, Fs.x, Es.y);
  vec4 jDy = dom(Bs.yzw, Cs.zwx, Fs.wxy, Es.xyz);
  vec4 jSz = vec4(Es.z, Fs.w, Is.x, Hs.y);
  vec4 jDz = dom(Es.yzw, Fs.zwx, Is.wxy, Hs.xyz);
  vec4 jSw = vec4(Ds.z, Es.w, Hs.x, Gs.y);
  vec4 jDw = dom(Ds.yzw, Es.zwx, Hs.wxy, Gs.xyz);

  bool jxx = vote(jDx.x, jDx.y, jDx.z, jDx.w);
  bool jxy = vote(jDx.y, jDx.z, jDx.w, jDx.x);
  bool jxz = vote(jDx.z, jDx.w, jDx.x, jDx.y);
  bool jxw = vote(jDx.w, jDx.x, jDx.y, jDx.z);
  bool jyx = vote(jDy.x, jDy.y, jDy.z, jDy.w);
  bool jyy = vote(jDy.y, jDy.z, jDy.w, jDy.x);
  bool jyz = vote(jDy.z, jDy.w, jDy.x, jDy.y);
  bool jyw = vote(jDy.w, jDy.x, jDy.y, jDy.z);
  bool jzx = vote(jDz.x, jDz.y, jDz.z, jDz.w);
  bool jzy = vote(jDz.y, jDz.z, jDz.w, jDz.x);
  bool jzz = vote(jDz.z, jDz.w, jDz.x, jDz.y);
  bool jzw = vote(jDz.w, jDz.x, jDz.y, jDz.z);
  bool jwx = vote(jDw.x, jDw.y, jDw.z, jDw.w);
  bool jwy = vote(jDw.y, jDw.z, jDw.w, jDw.x);
  bool jwz = vote(jDw.z, jDw.w, jDw.x, jDw.y);
  bool jww = vote(jDw.w, jDw.x, jDw.y, jDw.z);

  bool rx = inject(jxz, jxy, jxw, jxx, jSx.z, jSx.x + jSx.z, jSx.y + jSx.w);
  bool ry = inject(jyw, jyz, jyx, jyy, jSy.w, jSy.y + jSy.w, jSy.x + jSy.z);
  bool rz = inject(jzx, jzw, jzy, jzz, jSz.x, jSz.x + jSz.z, jSz.y + jSz.w);
  bool rw = inject(jwy, jwx, jwz, jww, jSw.y, jSw.y + jSw.w, jSw.x + jSw.z);

  bool fx = rx && (jxz || !(rw && ry));
  bool fy = ry && (jyw || !(rx && rz));
  bool fz = rz && (jzx || !(ry && rw));
  bool fw = rw && (jwy || !(rz && rx));

  bool cx = jclear(vec2(D.z, E.x), vec2(D.w, E.y), vec2(A.w, D.y));
  bool cy = jclear(vec2(F.x, E.z), vec2(E.w, E.y), vec2(B.w, F.y));
  bool cz = jclear(vec2(H.z, I.x), vec2(E.w, H.y), vec2(H.w, I.y));
  bool cw = jclear(vec2(H.x, G.z), vec2(D.w, H.y), vec2(G.w, G.y));

  return vec4(
    tag(fx, cx, min(D.w, A.w), min(E.y, D.y), D.w, E.y),
    tag(fy, cy, min(E.w, B.w), min(E.y, F.y), E.w, E.y),
    tag(fz, cz, min(E.w, H.w), min(H.y, I.y), E.w, H.y),
    tag(fw, cw, min(D.w, G.w), min(H.y, G.y), D.w, H.y));
}`;

// pass 3: T0 = p2.  The flags of a tag are bits of the channel (loadCorn .. loadOr of the original), 0.0 or 1.0 here; c, h, v, r (o in the original) after
// the pixel's letter are the corner, horizontal edge, vertical edge and orientation flags (x y z w: one per corner) of that pixel (E D D0 D1 F F0 F1 B
// B0 B1 H H0 H1).  lvl1 .. lvl6 are the candidates of the originals' levels, 1, 3, 4 and 6 at the corners and 2 and 5 at the mids; where there are two
// (vec2) they are the horizontal and the vertical way (corners) or left and right / up and down (mids)
const SFX_PASS3 = `
const float SFX_SCN = 1.0;
float sel(float c, float a, float b) { return mix(b, a, c); }
vec4 digits(vec4 x, float k, float o) {
  vec4 t = x * k + vec4(o);
  return floor(t - 2.0 * floor(t / 2.0));
}
vec4 loadCorn(vec4 x) { return digits(x, 15.0, 0.5); }
vec4 loadHori(vec4 x) { return digits(x, 7.5, 0.25); }
vec4 loadVert(vec4 x) { return digits(x, 3.75, 0.125); }
vec4 loadOr(vec4 x) { return digits(x, 1.875, 0.0625); }
vec4 shade(float ox, float oy) {
  vec4 E = T0(ox, oy);
  vec4 D = T0(ox - 1.0, oy);
  vec4 D0 = T0(ox - 2.0, oy);
  vec4 D1 = T0(ox - 3.0, oy);
  vec4 F = T0(ox + 1.0, oy);
  vec4 F0 = T0(ox + 2.0, oy);
  vec4 F1 = T0(ox + 3.0, oy);
  vec4 B = T0(ox, oy - 1.0);
  vec4 B0 = T0(ox, oy - 2.0);
  vec4 B1 = T0(ox, oy - 3.0);
  vec4 H = T0(ox, oy + 1.0);
  vec4 H0 = T0(ox, oy + 2.0);
  vec4 H1 = T0(ox, oy + 3.0);

  vec4 Ec = loadCorn(E);
  vec4 Eh = loadHori(E);
  vec4 Ev = loadVert(E);
  vec4 Eo = loadOr(E);
  vec4 Dc = loadCorn(D);
  vec4 Dh = loadHori(D);
  vec4 Dr = loadOr(D);
  vec4 D0c = loadCorn(D0);
  vec4 D0h = loadHori(D0);
  vec4 D1h = loadHori(D1);
  vec4 Fc = loadCorn(F);
  vec4 Fh = loadHori(F);
  vec4 Fr = loadOr(F);
  vec4 F0c = loadCorn(F0);
  vec4 F0h = loadHori(F0);
  vec4 F1h = loadHori(F1);
  vec4 Bc = loadCorn(B);
  vec4 Bv = loadVert(B);
  vec4 Br = loadOr(B);
  vec4 B0c = loadCorn(B0);
  vec4 B0v = loadVert(B0);
  vec4 B1v = loadVert(B1);
  vec4 Hc = loadCorn(H);
  vec4 Hv = loadVert(H);
  vec4 Hr = loadOr(H);
  vec4 H0c = loadCorn(H0);
  vec4 H0v = loadVert(H0);
  vec4 H1v = loadVert(H1);

  float lvl1x = Ec.x * max(max(Dc.z, Bc.z), SFX_SCN);
  float lvl1y = Ec.y * max(max(Fc.w, Bc.w), SFX_SCN);
  float lvl1z = Ec.z * max(max(Fc.x, Hc.x), SFX_SCN);
  float lvl1w = Ec.w * max(max(Dc.y, Hc.y), SFX_SCN);

  vec2 lvl2x = vec2((Ec.x * Eh.y) * Dc.z, (Ec.y * Eh.x) * Fc.w);
  vec2 lvl2y = vec2((Ec.y * Ev.z) * Bc.w, (Ec.z * Ev.y) * Hc.x);
  vec2 lvl2z = vec2((Ec.w * Eh.z) * Dc.y, (Ec.z * Eh.w) * Fc.x);
  vec2 lvl2w = vec2((Ec.x * Ev.w) * Bc.z, (Ec.w * Ev.x) * Hc.y);

  vec2 lvl3x = vec2(lvl2x.y * (Dh.y * Dh.x) * Fh.z, lvl2w.y * (Bv.w * Bv.x) * Hv.z);
  vec2 lvl3y = vec2(lvl2x.x * (Fh.x * Fh.y) * Dh.w, lvl2y.y * (Bv.z * Bv.y) * Hv.w);
  vec2 lvl3z = vec2(lvl2z.x * (Fh.w * Fh.z) * Dh.x, lvl2y.x * (Hv.y * Hv.z) * Bv.x);
  vec2 lvl3w = vec2(lvl2z.y * (Dh.z * Dh.w) * Fh.y, lvl2w.x * (Hv.x * Hv.w) * Bv.y);

  vec2 lvl4x = vec2((Dc.x * Dh.y * Eh.x * Eh.y * Fh.x * Fh.y) * (D0c.z * D0h.w), (Bc.x * Bv.w * Ev.x * Ev.w * Hv.x * Hv.w) * (B0c.z * B0v.y));
  vec2 lvl4y = vec2((Fc.y * Fh.x * Eh.y * Eh.x * Dh.y * Dh.x) * (F0c.w * F0h.z), (Bc.y * Bv.z * Ev.y * Ev.z * Hv.y * Hv.z) * (B0c.w * B0v.x));
  vec2 lvl4z = vec2((Fc.z * Fh.w * Eh.z * Eh.w * Dh.z * Dh.w) * (F0c.x * F0h.y), (Hc.z * Hv.y * Ev.z * Ev.y * Bv.z * Bv.y) * (H0c.x * H0v.w));
  vec2 lvl4w = vec2((Dc.w * Dh.z * Eh.w * Eh.z * Fh.w * Fh.z) * (D0c.y * D0h.x), (Hc.w * Hv.x * Ev.w * Ev.x * Bv.w * Bv.x) * (H0c.y * H0v.z));

  vec2 lvl5x = vec2(lvl4x.x * (F0h.x * F0h.y) * (D1h.z * D1h.w), lvl4y.x * (D0h.y * D0h.x) * (F1h.w * F1h.z));
  vec2 lvl5y = vec2(lvl4y.y * (H0v.y * H0v.z) * (B1v.w * B1v.x), lvl4z.y * (B0v.z * B0v.y) * (H1v.x * H1v.w));
  vec2 lvl5z = vec2(lvl4w.x * (F0h.w * F0h.z) * (D1h.y * D1h.x), lvl4z.x * (D0h.z * D0h.w) * (F1h.x * F1h.y));
  vec2 lvl5w = vec2(lvl4x.y * (H0v.x * H0v.w) * (B1v.z * B1v.y), lvl4w.y * (B0v.w * B0v.x) * (H1v.y * H1v.z));

  vec2 lvl6x = vec2(lvl5x.y * (D1h.y * D1h.x), lvl5w.y * (B1v.w * B1v.x));
  vec2 lvl6y = vec2(lvl5x.x * (F1h.x * F1h.y), lvl5y.y * (B1v.z * B1v.y));
  vec2 lvl6z = vec2(lvl5z.x * (F1h.w * F1h.z), lvl5y.x * (H1v.y * H1v.z));
  vec2 lvl6w = vec2(lvl5z.y * (D1h.z * D1h.w), lvl5w.x * (H1v.x * H1v.w));

  float crnx5 = max(max(lvl1x * Eo.x, lvl3x.x * Eo.y), max(lvl4x.x * Dr.x, lvl6x.x * Fr.y));
  float crnx1 = max(max(lvl1x, lvl3x.y * (1.0 - Eo.w)), max(lvl4x.y * (1.0 - Br.x), lvl6x.y * (1.0 - Hr.w)));
  float crnx = sel(crnx5, 5.0, sel(crnx1, 1.0, sel(lvl3x.x, 3.0, sel(lvl3x.y, 7.0, sel(lvl4x.x, 2.0, sel(lvl4x.y, 6.0, sel(lvl6x.x, 4.0, sel(lvl6x.y, 8.0, 0.0))))))));
  float crny5 = max(max(lvl1y * Eo.y, lvl3y.x * Eo.x), max(lvl4y.x * Fr.y, lvl6y.x * Dr.x));
  float crny3 = max(max(lvl1y, lvl3y.y * (1.0 - Eo.z)), max(lvl4y.y * (1.0 - Br.y), lvl6y.y * (1.0 - Hr.z)));
  float crny = sel(crny5, 5.0, sel(crny3, 3.0, sel(lvl3y.x, 1.0, sel(lvl3y.y, 7.0, sel(lvl4y.x, 4.0, sel(lvl4y.y, 6.0, sel(lvl6y.x, 2.0, sel(lvl6y.y, 8.0, 0.0))))))));
  float crnz7 = max(max(lvl1z * Eo.z, lvl3z.x * Eo.w), max(lvl4z.x * Fr.z, lvl6z.x * Dr.w));
  float crnz3 = max(max(lvl1z, lvl3z.y * (1.0 - Eo.y)), max(lvl4z.y * (1.0 - Hr.z), lvl6z.y * (1.0 - Br.y)));
  float crnz = sel(crnz7, 7.0, sel(crnz3, 3.0, sel(lvl3z.x, 1.0, sel(lvl3z.y, 5.0, sel(lvl4z.x, 4.0, sel(lvl4z.y, 8.0, sel(lvl6z.x, 2.0, sel(lvl6z.y, 6.0, 0.0))))))));
  float crnw7 = max(max(lvl1w * Eo.w, lvl3w.x * Eo.z), max(lvl4w.x * Dr.w, lvl6w.x * Fr.z));
  float crnw1 = max(max(lvl1w, lvl3w.y * (1.0 - Eo.x)), max(lvl4w.y * (1.0 - Hr.w), lvl6w.y * (1.0 - Br.x)));
  float crnw = sel(crnw7, 7.0, sel(crnw1, 1.0, sel(lvl3w.x, 3.0, sel(lvl3w.y, 5.0, sel(lvl4w.x, 2.0, sel(lvl4w.y, 8.0, sel(lvl6w.x, 4.0, sel(lvl6w.y, 6.0, 0.0))))))));

  float midx5 = max(max(lvl2x.x * Eo.x, lvl2x.y * Eo.y), max(lvl5x.x * Dr.x, lvl5x.y * Fr.y));
  float midxe = Ec.x * Dc.z * Ec.y * Fc.w;
  float midx = sel(midx5, 5.0, sel(lvl2x.x, 1.0, sel(lvl2x.y, 3.0, sel(lvl5x.x, 2.0, sel(lvl5x.y, 4.0, sel(midxe, sel(Eo.x, sel(Eo.y, 5.0, 3.0), 1.0), 0.0))))));
  float midy3 = max(max(lvl2y.x * (1.0 - Eo.y), lvl2y.y * (1.0 - Eo.z)), max(lvl5y.x * (1.0 - Br.y), lvl5y.y * (1.0 - Hr.z)));
  float midye = Ec.y * Bc.w * Ec.z * Hc.x;
  float midy = sel(midy3, 3.0, sel(lvl2y.x, 5.0, sel(lvl2y.y, 7.0, sel(lvl5y.x, 6.0, sel(lvl5y.y, 8.0, sel(midye, sel(1.0 - Eo.y, sel(1.0 - Eo.z, 3.0, 7.0), 5.0), 0.0))))));
  float midz7 = max(max(lvl2z.x * Eo.w, lvl2z.y * Eo.z), max(lvl5z.x * Dr.w, lvl5z.y * Fr.z));
  float midze = Ec.z * Fc.x * Ec.w * Dc.y;
  float midz = sel(midz7, 7.0, sel(lvl2z.x, 1.0, sel(lvl2z.y, 3.0, sel(lvl5z.x, 2.0, sel(lvl5z.y, 4.0, sel(midze, sel(Eo.z, sel(Eo.w, 7.0, 1.0), 3.0), 0.0))))));
  float midw1 = max(max(lvl2w.x * (1.0 - Eo.x), lvl2w.y * (1.0 - Eo.w)), max(lvl5w.x * (1.0 - Br.x), lvl5w.y * (1.0 - Hr.w)));
  float midwe = Ec.w * Hc.y * Ec.x * Bc.z;
  float midw = sel(midw1, 1.0, sel(lvl2w.x, 5.0, sel(lvl2w.y, 7.0, sel(lvl5w.x, 6.0, sel(lvl5w.y, 8.0, sel(midwe, sel(1.0 - Eo.w, sel(1.0 - Eo.x, 1.0, 5.0), 7.0), 0.0))))));

  vec4 crn = vec4(crnx, crny, crnz, crnw);
  vec4 mid = vec4(midx, midy, midz, midw);
  return (crn + 9.0 * mid) / 80.0;
}`;

// pass 4: T0 = p3, T1 = src (what the original calls PASSPREV5: the picture).  (fx, fy) is the sub-pixel of the pixel (x, y), sp the pixel it is taken from
const SFX_PASS4 = `
vec4 digits(vec4 x, float k, float o) {
  vec4 t = x * k + vec4(o);
  return floor(t - 9.0 * floor(t / 9.0));
}
vec4 loadCrn(vec4 x) { return digits(x, 80.0, 0.5); }
vec4 loadMid(vec4 x) { return digits(x, 8.888888, 0.055555); }
vec4 shade(float ox, float oy) {
  float x = idiv(ox, 3.0);
  float y = idiv(oy, 3.0);
  float fx = ox - 3.0 * x;
  float fy = oy - 3.0 * y;
  vec4 E = T0(x, y);
  vec4 crn = loadCrn(E);
  vec4 mid = loadMid(E);
  float sp = 0.0;
  if (fy < 0.5) {
    if (fx < 0.5) { sp = crn.x; } else if (fx < 1.5) { sp = mid.x; } else { sp = crn.y; }
  } else if (fy < 1.5) {
    if (fx < 0.5) { sp = mid.w; } else if (fx < 1.5) { sp = 0.0; } else { sp = mid.y; }
  } else {
    if (fx < 0.5) { sp = crn.w; } else if (fx < 1.5) { sp = mid.z; } else { sp = crn.z; }
  }
  float dx = 0.0;
  float dy = 0.0;
  if (sp > 7.5) { dy = 2.0; }
  else if (sp > 6.5) { dy = 1.0; }
  else if (sp > 5.5) { dy = -2.0; }
  else if (sp > 4.5) { dy = -1.0; }
  else if (sp > 3.5) { dx = 2.0; }
  else if (sp > 2.5) { dx = 1.0; }
  else if (sp > 1.5) { dx = -2.0; }
  else if (sp > 0.5) { dx = -1.0; }
  return T1(x + dx, y + dy);
}`;

PASS_SCALERS.scalefx = {
  scale: 3,
  passes: [
    { out: 1, inputs: ['src'], source: SFX_PASS0, float: true },
    { out: 1, inputs: ['p0'], source: SFX_PASS1, float: true },
    { out: 1, inputs: ['p1', 'p0'], source: SFX_PASS2 },
    { out: 1, inputs: ['p2'], source: SFX_PASS3 },
    { out: 3, inputs: ['p3', 'src'], source: SFX_PASS4 },
  ],
};
// 6x: the same five passes and a sixth that gives every pixel of the 3x result twice the width and height (nearest).  ScaleFX has no finer grid than 3x3
// sub-pixels, so this keeps all of what it found (the same picture, the same colours as at 3x) on a texture twice as large; the Scale dropdown can then
// hold 6x for it like for the other scalers.  scalefx6 is not a scaler of its own: `variants` below makes the renderers run it for a scale of 6.
const SFX_DOUBLE = `
vec4 shade(float ox, float oy) {
  return T0(idiv(ox, 2.0), idiv(oy, 2.0));
}`;
PASS_SCALERS.scalefx6 = {
  scale: 6,
  passes: PASS_SCALERS.scalefx.passes.concat([{ out: 6, inputs: ['p4'], source: SFX_DOUBLE }]),
};
PASS_SCALERS.scalefx.variants = { 6: 'scalefx6' };

// ScaleFX-Hybrid: the preset scalefx-hybrid.cgp of libretro's common-shaders (scalefx/scalefx-hybrid.cgp, scalefx/shaders/scalefx-pass4-hybrid.cg, Copyright (c) 2016
// Sp00kyFox, MIT).  Passes 0 to 3 are those of ScaleFX, except that the preset sets SFX_SAA to 0.0 (the filter of pass 1 that leaves out the strengths that no
// pixel beside it supports: `sfxPass1(0)`); pass 4 is ScaleFX's with the reverse antialiasing of the "+rAA" preset added: where ScaleFX has found nothing to
// move into a sub-pixel (it would show the pixel itself, a hard block), the sub-pixel is interpolated from the pixel and the ones beside it instead (the filter
// res2x, SFX_RAA = 2.0 by default of the `#pragma parameter` line), limited to the range of the five pixels of the cross so that it never overshoots; where
// ScaleFX has found an edge the sub-pixel is a copy of a neighbour, as in ScaleFX.  So slopes come out as clean as in ScaleFX and gradients and curved shapes
// stay smooth instead of turning into blocks.  The reverse antialiasing is off beside a sub-pixel that ScaleFX moved (the neighbour test of the original, the
// `hn` and `vn` taps of pass 3's result), so it does not blur an edge ScaleFX made.
// Differences from the original: its taps outside the picture are the nearest edge pixel (as everywhere in this file); and the colours of the rAA are only
// calculated with where all nine pixels it reads are opaque (alpha 1): beside transparency the sub-pixel shows the pixel itself, as in ScaleFX, so that no
// translucent fringe comes of it (the game's pictures have alpha 0 or 1 only, and the information bar's holes are where this matters).  For an opaque picture
// the result is the original's, with the same rounding (the filter is its own code, line for line, on the rgb channels).
const SFX_DIGITS = `
vec4 digits(vec4 x, float k, float o) {
  vec4 t = x * k + vec4(o);
  return floor(t - 9.0 * floor(t / 9.0));
}
vec4 loadCrn(vec4 x) { return digits(x, 80.0, 0.5); }
vec4 loadMid(vec4 x) { return digits(x, 8.888888, 0.055555); }
`;
// pass 4 of the hybrid: T0 = p3, T1 = src.  (fx, fy) is the sub-pixel of the pixel (x, y), fc the place of its middle in the pixel (frac(texCoord * size) of the
// original), hn and vn the tags of the pixel beside it on the side of the sub-pixel (the one left of the left sub-pixels, right of the right ones ...: x + fx - 1)
// and above or below it; res is the original's float3 (sp, hp, vp): the pixel the sub-pixel is taken from, and what the corner or mid of the pixel beside it
// (horizontally, vertically) says; the taps E0 .. H1 are those of the original (the pixel and up to two beside it)
const SFX_PASS4_HYBRID = `
const float SFX_RAA = 2.0;
${SFX_DIGITS}
vec3 res2x(vec3 pre2, vec3 pre1, vec3 px, vec3 pos1, vec3 pos2) {
  vec3 d0 = pre1 - pre2;
  vec3 d1 = px - pre1;
  vec3 d2 = pos1 - px;
  vec3 d3 = pos2 - pos1;
  vec3 m = mix(px, 1.0 - px, step(px, vec3(0.5)));
  m = SFX_RAA * min(m, min(abs(d1), abs(d2)));
  vec3 t = (7.0 * (d1 + d2) - 3.0 * (d0 + d3)) / 16.0;
  return clamp(t, -m, m);
}
vec4 shade(float ox, float oy) {
  float x = idiv(ox, 3.0);
  float y = idiv(oy, 3.0);
  float fx = ox - 3.0 * x;
  float fy = oy - 3.0 * y;
  vec2 fc = vec2((fx + 0.5) / 3.0, (fy + 0.5) / 3.0);
  vec4 E = T0(x, y);
  vec4 hn = T0(x + fx - 1.0, y);
  vec4 vn = T0(x, y + fy - 1.0);
  vec4 crn = loadCrn(E);
  vec4 hc = loadCrn(hn);
  vec4 vc = loadCrn(vn);
  vec4 mid = loadMid(E);
  vec4 hm = loadMid(hn);
  vec4 vm = loadMid(vn);
  float sp = 0.0;
  float hp = 0.0;
  float vp = 0.0;
  if (fy < 0.5) {
    if (fx < 0.5) { sp = crn.x; hp = hc.y; vp = vc.w; }
    else if (fx < 1.5) { sp = mid.x; vp = vm.z; }
    else { sp = crn.y; hp = hc.x; vp = vc.z; }
  } else if (fy < 1.5) {
    if (fx < 0.5) { sp = mid.w; hp = hm.y; }
    else if (fx > 1.5) { sp = mid.y; hp = hm.w; }
  } else {
    if (fx < 0.5) { sp = crn.w; hp = hc.z; vp = vc.x; }
    else if (fx < 1.5) { sp = mid.z; vp = vm.x; }
    else { sp = crn.z; hp = hc.w; vp = vc.y; }
  }
  float dx = 0.0;
  float dy = 0.0;
  if (sp > 7.5) { dy = 2.0; }
  else if (sp > 6.5) { dy = 1.0; }
  else if (sp > 5.5) { dy = -2.0; }
  else if (sp > 4.5) { dy = -1.0; }
  else if (sp > 3.5) { dx = 2.0; }
  else if (sp > 2.5) { dx = 1.0; }
  else if (sp > 1.5) { dx = -2.0; }
  else if (sp > 0.5) { dx = -1.0; }
  if (sp > 0.5) { return T1(x + dx, y + dy); }
  vec4 E0 = T1(x, y);
  vec4 B0 = T1(x, y - 1.0);
  vec4 B1 = T1(x, y - 2.0);
  vec4 H0 = T1(x, y + 1.0);
  vec4 H1 = T1(x, y + 2.0);
  vec4 D0 = T1(x - 1.0, y);
  vec4 D1 = T1(x - 2.0, y);
  vec4 F0 = T1(x + 1.0, y);
  vec4 F1 = T1(x + 2.0, y);
  float alpha = min(min(min(E0.a, min(B0.a, B1.a)), min(H0.a, H1.a)), min(min(D0.a, D1.a), min(F0.a, F1.a)));
  if (alpha < 0.999) { return E0; }
  float wx = 2.0 * fc.x - 1.0;
  float wy = 2.0 * fc.y - 1.0;
  if (hp != 0.0) { wx = 0.0; }
  if (vp != 0.0) { wy = 0.0; }
  vec3 t1 = res2x(D1.rgb, D0.rgb, E0.rgb, F0.rgb, F1.rgb);
  vec3 t2 = res2x(B1.rgb, B0.rgb, E0.rgb, H0.rgb, H1.rgb);
  vec3 lo = min(min(min(min(B0.rgb, D0.rgb), E0.rgb), F0.rgb), H0.rgb);
  vec3 hi = max(max(max(max(B0.rgb, D0.rgb), E0.rgb), F0.rgb), H0.rgb);
  return vec4(clamp(E0.rgb + wx * t1 + wy * t2, lo, hi), 1.0);
}`;

PASS_SCALERS.scalefxhybrid = {
  scale: 3,
  passes: [
    { out: 1, inputs: ['src'], source: SFX_PASS0, float: true },
    { out: 1, inputs: ['p0'], source: sfxPass1(0), float: true },
    { out: 1, inputs: ['p1', 'p0'], source: SFX_PASS2 },
    { out: 1, inputs: ['p2'], source: SFX_PASS3 },
    { out: 3, inputs: ['p3', 'src'], source: SFX_PASS4_HYBRID },
  ],
};
PASS_SCALERS.scalefxhybrid6 = {
  scale: 6,
  passes: PASS_SCALERS.scalefxhybrid.passes.concat([{ out: 6, inputs: ['p4'], source: SFX_DOUBLE }]),
};
PASS_SCALERS.scalefxhybrid.variants = { 6: 'scalefxhybrid6' };
// ---- end of ScaleFX ------------------------------------------------------------------------------------------------------------------

export const passDefinition = (name) => PASS_SCALERS[name] || null;

/** The name of the definition that makes a result `scale` times as large: that of the scaler itself, or the one its `variants` name for that scale
 * (ScaleFX at 6x runs its own five passes and a sixth that doubles the result). */
export const passNameFor = (name, scale) => (PASS_SCALERS[name] && PASS_SCALERS[name].variants && PASS_SCALERS[name].variants[scale]) || name;

/** How many times as large the result of one run of a scaler is: 2 for those of one pass (scaler-shaders.js; hq3x makes 3 and hq4x 4), what the definition says for the others. */
/** The scalers that make one scale only, as the run of another scaler's shader (RotSprite: Scale2x three times, Fast RotSprite: Scale3x once). */
export const FIXED_SCALE = { rotsprite: 8, fastrotsprite: 3 };
export const outScaleOf = (name) => (PASS_SCALERS[name] ? PASS_SCALERS[name].scale : SCALER_OUT[name] || 2);

/** The choices of the Scale dropdown. */
export const SCALE_CHOICES = [2, 3, 4, 6, 8];

/** The scales (times as large as the picture) a shader scaler can make: any of the choices for those of ANY_SCALE (their shader is told the factor);
 * for the others the scale of their own run and its powers (2x: 2, 4, 8), since the scaler is run again on its own result. */
export function scalesOf(name) {
  if (name in FIXED_SCALE) return [FIXED_SCALE[name]];
  if (ANY_SCALE.has(name)) return SCALE_CHOICES.slice();
  if (name in SCALER_OUT) {                              // the hq family: hq2x 2x; hq3x 3x and 6x, hq4x 4x and 8x (a run and every pixel of its result doubled)
    const n = SCALER_OUT[name];
    return n >= 3 && SCALE_CHOICES.includes(2 * n) ? [n, 2 * n] : [n];
  }
  const d = PASS_SCALERS[name];
  if (d && d.variants) return [d.scale].concat(Object.keys(d.variants).map(Number)).sort((a, b) => a - b);   // its own scale and the ones it has a variant for
  const n = outScaleOf(name), out = [];
  for (let s = n; s <= SCALE_CHOICES[SCALE_CHOICES.length - 1]; s *= n) if (SCALE_CHOICES.includes(s)) out.push(s);
  return out;
}

/** The runs that make a result `scale` times as large as the picture, as the factor of each: [scale] for the scalers of ANY_SCALE, else their own
 * scale as often as it takes (2x to 8x: 2, 2, 2), each run reading what the one before made.  An impossible scale gives the nearest one that works. */
export function levelsFor(name, scale) {
  if (name === 'rotsprite') return [2, 2, 2];
  if (name === 'fastrotsprite') return [3];
  const have = scalesOf(name);
  let t = have[0];
  for (const s of have) if (Math.abs(s - scale) < Math.abs(t - scale)) t = s;
  if (ANY_SCALE.has(name) || (PASS_SCALERS[name] && PASS_SCALERS[name].variants)) return [t];   // one run (of the variant for t)
  if (name in SCALER_OUT) return t === SCALER_OUT[name] ? [t] : [SCALER_OUT[name], 2];          // the run, then the doubling (levelName)
  const n = outScaleOf(name), levels = [];
  for (let s = 1; s < t; s *= n) levels.push(n);
  return levels;
}

/** The scaler that makes level `level` of the runs for a scale: the scaler itself, but after the first run of the hq family the doubling of every pixel. */
export const levelName = (name, level) => (level > 0 && name in SCALER_OUT ? 'double2' : name);

function inputSize(name, ref, baseW, baseH) {
  if (ref === 'src') return [baseW, baseH];
  const ps = PASS_SCALERS[name].passes[Number(ref.slice(1))];
  return [baseW * ps.out, baseH * ps.out];
}

const f1 = (n) => n.toFixed(1);

const GLSL_HELPERS = `float fmod(float x, float y) { return x - y * floor(x / y); }
float idiv(float n, float d) { return floor((n + 0.5) / d); }
bool eq(vec4 a, vec4 b) { return all(equal(a, b)); }
bool ne(vec4 a, vec4 b) { return !all(equal(a, b)); }
`;

/** The fragment shader of pass `index` of a scaler in GLSL (WebGL: ES 1.00, WebGL2: ES 3.00) for a picture of baseW x baseH pixels.  Uniforms: the sampler2D
 * uT0 .. (nearest, clamped). */
export function glslPass(name, index, es3, baseW = W, baseH = H) {
  const def = PASS_SCALERS[name], ps = def.passes[index];
  let s = es3
    ? '#version 300 es\nprecision highp float;\nprecision highp sampler2D;\nout vec4 fragColor;\n#define texture2D texture\n'
    : 'precision highp float;\n';
  ps.inputs.forEach((ref, j) => {
    const [w, h] = inputSize(name, ref, baseW, baseH);
    s += `uniform sampler2D uT${j};\nconst float T${j}W = ${f1(w)};\nconst float T${j}H = ${f1(h)};\n`;
    s += `vec4 T${j}(float x, float y) { return texture2D(uT${j}, (vec2(clamp(x, 0.0, T${j}W - 1.0), clamp(y, 0.0, T${j}H - 1.0)) + 0.5) / vec2(T${j}W, T${j}H)); }\n`;
  });
  s += `const float OUTW = ${f1(baseW * ps.out)};\nconst float OUTH = ${f1(baseH * ps.out)};\n${GLSL_HELPERS}${ps.source}\n`;
  s += `void main() {\n  vec2 o = floor(gl_FragCoord.xy);\n  vec4 c = shade(o.x, o.y);\n  ${es3 ? 'fragColor = c;' : 'gl_FragColor = c;'}\n}\n`;
  return s;
}

/** The WGSL module of pass `index` of a scaler for a picture of baseW x baseH pixels.  Bindings of group 0: 0 .. n-1 the inputs (read with textureLoad). */
export function wgslPass(name, index, baseW = W, baseH = H) {
  const def = PASS_SCALERS[name], ps = def.passes[index];
  let s = '';
  ps.inputs.forEach((ref, j) => {
    const [w, h] = inputSize(name, ref, baseW, baseH);
    s += `@group(0) @binding(${j}) var t${j}: texture_2d<f32>;\nconst T${j}W: f32 = ${f1(w)};\nconst T${j}H: f32 = ${f1(h)};\n`;
    s += `fn T${j}(x: f32, y: f32) -> vec4<f32> { return textureLoad(t${j}, vec2<i32>(clamp(i32(x), 0, ${w - 1}), clamp(i32(y), 0, ${h - 1})), 0); }\n`;
  });
  s += `const OUTW: f32 = ${f1(baseW * ps.out)};\nconst OUTH: f32 = ${f1(baseH * ps.out)};\n`;
  s += `fn fmod(x: f32, y: f32) -> f32 { return x - y * floor(x / y); }
fn idiv(n: f32, d: f32) -> f32 { return floor((n + 0.5) / d); }
fn eq(a: vec4<f32>, b: vec4<f32>) -> bool { return all(a == b); }
fn ne(a: vec4<f32>, b: vec4<f32>) -> bool { return !all(a == b); }
${toWGSL(ps.source)}
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4<f32> {
  var p = array<vec2<f32>, 3>(vec2<f32>(-1.0, -1.0), vec2<f32>(3.0, -1.0), vec2<f32>(-1.0, 3.0));
  return vec4<f32>(p[i], 0.0, 1.0);
}
@fragment fn fs(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
  return shade(floor(pos.x), floor(pos.y));
}
`;
  return s;
}
