// Cheap Upscaling Triangulation ("cut", 1 to 3) and xSoft (4xSoft, 4xSoft Smart deBlur) as shaders of EmuShell's dialect (see the top of scaler-shaders.js).
//
//   cut1, cut2, cut3   Cheap Upscaling Triangulation, Copyright (c) Filippo Scognamiglio 2025, GNU General Public License version 3 or (at your option) any later version
//                      https://github.com/libretro/glsl-shaders/blob/master/cut/shaders/cut1/cut1.glsl (and cut2/cut2-pass0.glsl, cut2-pass1.glsl, cut3/cut3-pass0.glsl, cut3-pass1.glsl, cut3-pass2.glsl)
//   xsoft              4xSoft, Copyright (C) 2007 guest(r), GNU General Public License version 2 or (at your option) any later version
//                      https://github.com/libretro/glsl-shaders/blob/master/xsoft/shaders/4xsoft.glsl
//   xsoftsdb           4xSoft Smart deBlur, Copyright (C) 2016 guest(r), GNU General Public License version 2 or (at your option) any later version
//                      https://github.com/libretro/glsl-shaders/blob/master/xsoft/shaders/4xsoftSdB.glsl
//
// The originals of cut2, cut3 and xSoft run in several passes of libretro (a pass that finds the edges and writes them as colours into a picture of its own, a pass that reads those
// colours back); here every result pixel works out the pixels of those pictures that it needs from the picture itself (cut2: the one pixel of the edge picture, from 12 pixels of
// the picture; cut3: that pixel and the up to 32 more that the search along an edge walks over; xSoft: the picture of the first pass is every pixel drawn 2x2, so a tap at a place
// of it is a pixel of the picture), including the rounding the original's 8-bit picture of edges gives.  The 1.00001 on the coordinates, which the originals multiply their
// positions by so that an exact tie between two pixels falls on the pixel on the right and below, is kept (it matters for the middle pixel of an odd factor).

// the place of the result pixel in the picture, as the originals have it: the position of the centre of the pixel times 1.00001, less half a pixel; its floor is the pixel at the top
// left of the four the result is mixed from, its fract the place between them
const CUT_COMMON = `
float cutLuma(vec3 v) { return dot(v, vec3(0.299, 0.587, 0.114)); }
vec3 cutPx(float dx, float dy) { return P(dx, dy).rgb / 255.0; }
float cutL(float dx, float dy) { return cutLuma(P(dx, dy).rgb / 255.0); }
vec4 cutOut(vec3 c) { return vec4(floor(clamp(c, vec3(0.0), vec3(1.0)) * 255.0 + 0.5), P(0.0, 0.0).a); }
vec2 cutSc(float sx, float sy) { return (ip + vec2((sx + 0.5) / K, (sy + 0.5) / K)) * 1.00001 - vec2(0.5); }
`;

// ---- cut1: one pass ------------------------------------------------------------------------------------------------------------------------------------------
const CUT1 = `${CUT_COMMON}
float cutStep1(float e0, float e1, float t) { return clamp((t - e0) / (e1 - e0 + 0.02), 0.0, 1.0); }
float cutSharp1(float l1, float l2) {
  float contrast = cutStep1(0.0, 0.5, abs(l1 - l2));
  return mix(0.0, 0.25, contrast);
}
vec3 cutBlend1(vec3 a, vec3 b, float t) {
  float s = cutSharp1(cutLuma(a), cutLuma(b));
  return mix(a, b, cutStep1(s, 1.0 - s, t));
}
vec4 scale(float sx, float sy) {
  vec2 sc = cutSc(sx, sy);
  vec2 b = floor(sc);
  vec2 f = sc - b;
  float bx = b.x - ip.x;
  float by = b.y - ip.y;
  vec3 p0 = cutPx(bx, by);
  vec3 p1 = cutPx(bx + 1.0, by);
  vec3 p2 = cutPx(bx, by + 1.0);
  vec3 p3 = cutPx(bx + 1.0, by + 1.0);
  float l0 = cutLuma(p0);
  float l1 = cutLuma(p1);
  float l2 = cutLuma(p2);
  float l3 = cutLuma(p3);
  bool d0510 = abs(l0 - l3) * 2.0 + 0.05 < abs(l1 - l2);
  bool d0609 = abs(l1 - l2) * 2.0 + 0.05 < abs(l0 - l3);
  vec2 pc = f;
  vec3 a0 = p0;
  vec3 a1 = p1;
  vec3 a2 = p2;
  vec3 a3 = p3;
  if (d0609) {
    a0 = p1;
    a1 = p0;
    a2 = p3;
    a3 = p2;
    pc.x = 1.0 - pc.x;
  }
  vec3 q0 = a0;
  vec3 q1 = a1;
  vec3 q2 = a2;
  vec3 q3 = a3;
  float wx = pc.x;
  float wy = pc.x;
  float wz = pc.y;
  if (d0510 || d0609) {
    float cx = pc.x;
    float cy = pc.y;
    if (pc.y > pc.x) {
      q1 = a2;
      q2 = a2;
    } else {
      q1 = a1;
      q2 = a1;
      cx = pc.y;
      cy = pc.x;
    }
    wx = cy - cx;
    wy = 1.0 - wx;
    wz = (cy - wx) / (wy + 0.02);
  }
  return cutOut(cutBlend1(cutBlend1(q0, q1, wx), cutBlend1(q2, q3, wy), wz));
}
`;

// ---- cut2 and cut3: what their second and last pass does with the edges found, the same for both -----------------------------------------------------------------
// the edges are what the earlier passes wrote into the 8-bit picture: the pattern (0 none, 1 vertical, 2 horizontal, 3 and 4 the two diagonals, as the two bits triangle and flip
// say) and four edge weights in twelfths, two of them to a colour channel as a / 16 + b / 256 (cutRt: through the 8 bits of the channel and back the way the last pass unpacks
// them: the pair 8 and 0 is the one exact half of a level, 127.5, which the card rounds down, so that it comes back as 7 and 15: kept), which the last pass reads back clamped to 0.02 .. 0.98 (cutQ)
const CUT_SHADE = `
float cutAdj(float x, float m) { return 0.5 * (clamp(x / m, 0.0, 1.0) + clamp((x - m) / (1.0 - m), 0.0, 1.0)); }
vec3 cutBlend2(vec3 a, vec3 b, float t, float m, float bs) {
  float contrast = clamp(abs(a.g - b.g) * 2.0, 0.0, 1.0);
  float sharp = bs * mix(0.0, 0.35, contrast);
  float nt = cutAdj(t, m);
  nt = clamp((nt - sharp) / (1.0 - 2.0 * sharp), 0.0, 1.0);
  return mix(a, b, nt);
}
vec2 cutRt(float qa, float qb) {
  float v = qa * 0.0625 + qb * 0.00390625;
  float v8 = ceil(v * 255.0 - 0.5) / 255.0;
  float cur = (v8 + 0.001953125) * 16.0;
  float a2 = floor(cur);
  cur = (cur - a2) * 16.0;
  return vec2(a2, floor(cur));
}
vec4 cutQ(vec4 e) {
  vec4 k = floor((e * 0.5 + vec4(0.5)) * 12.0 + vec4(0.5));
  return clamp(vec4(cutRt(k.x, k.y), cutRt(k.z, k.w)) / 12.0, vec4(0.02), vec4(0.98));
}
vec3 cutShade(vec3 p0, vec3 p1, vec3 p2, vec3 p3, vec2 f, bool triangle, bool flip, vec4 ew0) {
  vec2 pc = f;
  vec3 a0 = p0;
  vec3 a1 = p1;
  vec3 a2 = p2;
  vec3 a3 = p3;
  vec4 ew = ew0;
  if (flip) {
    a0 = p1;
    a1 = p0;
    a2 = p3;
    a3 = p2;
    pc.x = 1.0 - pc.x;
  }
  bool second = triangle && (pc.x + pc.y > 1.0);
  if (second) {
    pc = vec2(1.0 - pc.y, 1.0 - pc.x);
    vec3 sw = a0;
    a0 = a3;
    a3 = sw;
    ew = vec4(1.0) - ew.yxwz;
  }
  float mx = 0.0;
  float my = 0.0;
  float bz = 1.0;
  vec3 q2 = a2;
  vec3 q3 = a3;
  if (triangle) {
    float cs = pc.x + pc.y;
    mx = ew.x * ew.w * cs / (ew.w * pc.x + ew.x * pc.y);
    my = 0.5 + 0.5 * clamp(-ew.x + ew.y - ew.z + ew.w, -1.0, 1.0);
    pc = vec2(cs, pc.y / cs);
    q2 = a0;
    q3 = a2;
    bz = 0.0;
  } else {
    mx = mix(ew.x, ew.z, pc.y);
    my = mix(ew.w, ew.y, pc.x);
  }
  return cutBlend2(cutBlend2(a0, a1, pc.x, mx, 1.0), cutBlend2(q2, q3, pc.x, mx, 1.0), pc.y, my, bz);
}
`;

// the first pass of cut2 and cut3: the 4x4 pixels around the quad (a pixel, the ones to its right and below), less the four corners, as their brightness; the four scores of a quad
// (vertical, horizontal, the two diagonals), the pattern they make (with the scores of the four quads around the quad added a quarter, when they are given), the soft edges
const CUT_EDGES = `
vec4 cutScores(float a, float b, float c, float d) {
  float ex = a - b;
  float ey = b - d;
  float ez = c - d;
  float ew = a - c;
  return vec4(abs(ex + ez), abs(ew + ey), max(abs(ex - ey), abs(ew - ez)), max(abs(ex + ew), abs(ey + ez)));
}
float cutPattern(vec4 s, vec4 adj) {
  bool diag = max(s.z, s.w) > max(s.x, s.y);
  vec4 t = s + 0.25 * adj;
  if (!diag) {
    if (t.x > t.y + 0.025) { return 1.0; }
    if (t.y > t.x + 0.025) { return 2.0; }
    return 0.0;
  }
  if (t.z > t.w + 0.025) { return 3.0; }
  if (t.w > t.z + 0.025) { return 4.0; }
  return 0.0;
}
float cutSoft(float a, float b, float c, float d) {
  float r = clamp(abs(b - c) / (abs(a - c) + 0.02), 0.0, 1.0);
  r = r - clamp(abs(c - b) / (abs(b - d) + 0.02), 0.0, 1.0);
  return clamp(2.0 * r, -1.0, 1.0);
}
`;
const GRID = [['01', 0, -1], ['02', 1, -1], ['04', -1, 0], ['05', 0, 0], ['06', 1, 0], ['07', 2, 0], ['08', -1, 1], ['09', 0, 1], ['10', 1, 1], ['11', 2, 1], ['13', 0, 2], ['14', 1, 2]];
const off = (base, d) => (d === 0 ? base : d > 0 ? `${base} + ${d}.0` : `${base} - ${-d}.0`);
const lumas = (bx, by, indent = '  ') => GRID.map(([n, dx, dy]) => `${indent}float l${n} = cutL(${off(bx, dx)}, ${off(by, dy)});`).join('\n');
const QUADS = `
  vec4 s0 = cutScores(l05, l06, l09, l10);
  vec4 s1 = cutScores(l01, l02, l05, l06);
  vec4 s2 = cutScores(l06, l07, l10, l11);
  vec4 s3 = cutScores(l09, l10, l13, l14);
  vec4 s4 = cutScores(l04, l05, l08, l09);`;
const SOFT4 = `vec4(cutSoft(l04, l05, l06, l07), cutSoft(l02, l06, l10, l14), cutSoft(l08, l09, l10, l11), cutSoft(l01, l05, l09, l13))`;

// ---- cut2: two passes -----------------------------------------------------------------------------------------------------------------------------------------
// pass 0 (at the size of the picture) finds, for the quad whose top left pixel it is, the pattern and the four edge weights (the hard ones from the patterns of the four quads around,
// the soft ones from the brightness of the pixels in line) and writes them as colours; pass 1 reads the edge picture at the pixel at the top left of the result pixel's four, and the
// four pixels, and mixes them by the pattern.  The pixel of the edge picture at the left or top edge of the picture is the one of the edge (clamped), not one found from pixels
// beyond the edge.
const CUT2 = `${CUT_COMMON}${CUT_SHADE}${CUT_EDGES}
float cutHard(float cp, float np, float v, float pd, float nd) {
  if ((cp == v && np == pd) || (np == v && cp == nd)) { return 0.5; }
  if ((cp == v && np == nd) || (np == v && cp == pd)) { return -0.5; }
  return 0.0;
}
vec4 scale(float sx, float sy) {
  vec2 sc = cutSc(sx, sy);
  vec2 b = floor(sc);
  vec2 f = sc - b;
  float bx = b.x - ip.x;
  float by = b.y - ip.y;
  float fx = max(bx, 0.0 - ip.x);
  float fy = max(by, 0.0 - ip.y);
${lumas('fx', 'fy')}
${QUADS}
  float pat0 = cutPattern(s0, vec4(0.0));
  float n1 = cutPattern(s1, vec4(0.0));
  float n2 = cutPattern(s2, vec4(0.0));
  float n3 = cutPattern(s3, vec4(0.0));
  float n4 = cutPattern(s4, vec4(0.0));
  vec4 edges = vec4(cutHard(pat0, n1, 1.0, 4.0, 3.0), cutHard(pat0, n2, 2.0, 3.0, 4.0), cutHard(pat0, n3, 1.0, 3.0, 4.0), cutHard(pat0, n4, 2.0, 4.0, 3.0));
  vec4 soft = ${SOFT4};
  edges = clamp(edges + soft, min(edges, soft), max(edges, soft));
  float pat = cutPattern(s0, s1 + s2 + s3 + s4);
  if (pat == 3.0) {
    edges = vec4(-edges.x, edges.w, -edges.z, edges.y);
  }
  vec3 p0 = cutPx(bx, by);
  vec3 p1 = cutPx(bx + 1.0, by);
  vec3 p2 = cutPx(bx, by + 1.0);
  vec3 p3 = cutPx(bx + 1.0, by + 1.0);
  return cutOut(cutShade(p0, p1, p2, p3, f, pat >= 3.0, pat == 3.0, cutQ(edges)));
}
`;

// ---- cut3: three passes ----------------------------------------------------------------------------------------------------------------------------------------
// pass 0 finds the pattern of every quad (as cut2 does, with the scores of the quads around added) and throws it out (makes it negative) where the edge is not one that goes on
// (a diagonal with the opposite diagonal or a corner next to it, no neighbour in line with it, a strong soft edge); pass 1 walks from the quad along the edge, up to 8 pixels each
// way, over the patterns of pass 0, counts how far it goes and what ends it, and writes the edge weights; pass 2 is the last pass of cut2.  cutPat3 is pass 0 for the quad at the
// pixel (ox, oy) from ip (the pixel of the edge picture is clamped to the picture like the original's texture), cutWalk is one walk of pass 1 (a step that is not of the
// pattern walked ends it).
const CUT3 = `${CUT_COMMON}${CUT_SHADE}${CUT_EDGES}
float cutPat3(float ox, float oy) {
  vec2 sz = srcSize();
  float cx = clamp(ip.x + ox, 0.0, sz.x - 1.0) - ip.x;
  float cy = clamp(ip.y + oy, 0.0, sz.y - 1.0) - ip.y;
${lumas('cx', 'cy')}
${QUADS}
  float pat = cutPattern(s0, s1 + s2 + s3 + s4);
  float c0 = max(max(l05, l06), max(l09, l10)) - min(min(l05, l06), min(l09, l10));
  float c1 = max(max(l01, l02), max(l05, l06)) - min(min(l01, l02), min(l05, l06));
  float c2 = max(max(l06, l07), max(l10, l11)) - min(min(l06, l07), min(l10, l11));
  float c3 = max(max(l09, l10), max(l13, l14)) - min(min(l09, l10), min(l13, l14));
  float c4 = max(max(l04, l05), max(l08, l09)) - min(min(l04, l05), min(l08, l09));
  vec4 nc = max(vec4(c0), vec4(c1, c2, c3, c4));
  vec4 me = vec4(abs(l05 - l06), abs(l06 - l10), abs(l09 - l10), abs(l05 - l09));
  bool k1 = me.x >= 0.5 * nc.x;
  bool k2 = me.y >= 0.5 * nc.y;
  bool k3 = me.z >= 0.5 * nc.z;
  bool k4 = me.w >= 0.5 * nc.w;
  float n1 = 0.0;
  float n2 = 0.0;
  float n3 = 0.0;
  float n4 = 0.0;
  if (k1) { n1 = cutPattern(s1, vec4(0.0)); }
  if (k2) { n2 = cutPattern(s2, vec4(0.0)); }
  if (k3) { n3 = cutPattern(s3, vec4(0.0)); }
  if (k4) { n4 = cutPattern(s4, vec4(0.0)); }
  bool vertical = n1 == 1.0 || n3 == 1.0;
  bool horizontal = n2 == 2.0 || n4 == 2.0;
  bool corner = vertical && horizontal;
  float opp = 3.0;
  if (pat == 3.0) { opp = 4.0; }
  bool opposite = n1 == opp || n2 == opp || n3 == opp || n4 == opp;
  bool reject = (pat >= 3.0 && (opposite || corner)) || !(k1 || k2 || k3 || k4);
  vec4 soft = ${SOFT4};
  if (abs(soft.x) + abs(soft.y) + abs(soft.z) + abs(soft.w) > 2.0) { reject = true; }
  if (reject) { return 0.0 - pat; }
  return pat;
}
vec4 cutSoftQ(float ox, float oy) {
${lumas('ox', 'oy')}
  vec4 soft = ${SOFT4};
  vec4 k = floor((soft * 0.5 + vec4(0.5)) * 12.0 + vec4(0.5));
  return vec4(cutRt(k.x, k.y), cutRt(k.z, k.w)) / 12.0;
}
vec2 cutWalk(float fx, float fy, float dx, float dy, float r0, float r1, float cont) {
  vec2 res = vec2(0.0);
  for (int i = 1; i <= 8; i++) {
    float cur = cutPat3(fx + dx * float(i), fy + dy * float(i));
    if (cur == 3.0) { res.y = r0; } else if (cur == 4.0) { res.y = r1; }
    if (cur == 3.0 || cur == 4.0) { res.x = res.x + 0.03125; } else if (cur == cont) { res.x = res.x + 0.0625; }
    if (cur != cont) { return res; }
  }
  return res;
}
float cutBw(vec2 d1, vec2 d2) {
  float total = d1.x + d2.x;
  float ratio = d1.x / total;
  if (total <= 0.02) { return 0.0; }
  if (total <= 0.5) {
    if (d1.x < d2.x) { return mix(d1.y, 0.0, 2.0 * ratio); }
    return mix(0.0, d2.y, (ratio - 0.5) * 2.0);
  }
  if (d1.x <= 0.28125) { return mix(d1.y, 0.0, d1.x / 0.28125); }
  if (d2.x <= 0.28125) { return mix(d2.y, 0.0, d2.x / 0.28125); }
  return 0.0;
}
vec4 scale(float sx, float sy) {
  vec2 sc = cutSc(sx, sy);
  vec2 b = floor(sc);
  vec2 f = sc - b;
  float bx = b.x - ip.x;
  float by = b.y - ip.y;
  float fx = max(bx, 0.0 - ip.x);
  float fy = max(by, 0.0 - ip.y);
  float pat = cutPat3(fx, fy);
  vec2 rn = vec2(0.0);
  vec2 rs = vec2(0.0);
  vec2 rw = vec2(0.0);
  vec2 re = vec2(0.0);
  if (pat == 1.0 || pat == 3.0 || pat == 4.0) {
    rn = cutWalk(fx, fy, 0.0, -1.0, -1.0, 1.0, 1.0);
    rs = cutWalk(fx, fy, 0.0, 1.0, 1.0, -1.0, 1.0);
  }
  if (pat == 2.0 || pat == 3.0 || pat == 4.0) {
    rw = cutWalk(fx, fy, -1.0, 0.0, -1.0, 1.0, 2.0);
    re = cutWalk(fx, fy, 1.0, 0.0, 1.0, -1.0, 2.0);
  }
  vec4 e0 = vec4(0.0);
  vec4 e1 = vec4(0.0);
  vec4 e2 = vec4(0.0);
  vec4 e3 = vec4(0.0);
  if (pat == 1.0) {
    e0 = vec4(rn, rs + vec2(0.0625, 0.0));
    e2 = vec4(rn + vec2(0.0625, 0.0), rs);
  } else if (pat == 2.0) {
    e3 = vec4(rw, re + vec2(0.0625, 0.0));
    e1 = vec4(rw + vec2(0.0625, 0.0), re);
  } else if (pat == 3.0) {
    e0 = vec4(rn, 0.03125, 1.0);
    e2 = vec4(0.03125, -1.0, rs);
    e3 = vec4(rw, 0.03125, 1.0);
    e1 = vec4(0.03125, -1.0, re);
  } else if (pat == 4.0) {
    e0 = vec4(rn, 0.03125, -1.0);
    e2 = vec4(0.03125, 1.0, rs);
    e3 = vec4(rw, 0.03125, -1.0);
    e1 = vec4(0.03125, 1.0, re);
  }
  vec4 edges = vec4(cutBw(e0.xy, e0.zw), cutBw(e1.xy, e1.zw), cutBw(e2.xy, e2.zw), cutBw(e3.xy, e3.zw));
  vec4 soft = 2.0 * (cutSoftQ(fx, fy) - vec4(0.5));
  edges = clamp(edges + soft, min(edges, soft), max(edges, soft));
  float orig = abs(pat);
  if (orig == 3.0) {
    edges = vec4(-edges.x, edges.w, -edges.z, edges.y);
  }
  vec3 p0 = cutPx(bx, by);
  vec3 p1 = cutPx(bx + 1.0, by);
  vec3 p2 = cutPx(bx, by + 1.0);
  vec3 p3 = cutPx(bx + 1.0, by + 1.0);
  return cutOut(cutShade(p0, p1, p2, p3, f, orig >= 3.0, orig == 3.0, cutQ(edges)));
}
`;

// ---- xSoft: the first pass of its preset draws every pixel 2x2 (nearest), the second reads that picture at 13 places around the pixel it makes, 1 and 1/2 of a pixel of it away: a
// place is the pixel of the picture at (the place in the picture) + offset / 2 (the result is 4x the picture, so the centre of a result pixel is at (s + 0.5) / 4 of a picture pixel;
// the places are never on the border between two pixels, so no tie to break) ----------------------------------------------------------------------------------------------------
const XS_COMMON = `
vec3 xsT(float fx, float fy, float ox, float oy) { return P(floor(fx + ox * 0.5), floor(fy + oy * 0.5)).rgb / 255.0; }
vec4 xsOut(vec3 c) { return vec4(floor(clamp(c, vec3(0.0), vec3(1.0)) * 255.0 + 0.5), P(0.0, 0.0).a); }
`;
const XS_TAPS = `
  float fx = (sx + 0.5) / K;
  float fy = (sy + 0.5) / K;
  vec3 dt = vec3(1.0);
  vec3 c11 = xsT(fx, fy, 0.0, 0.0);
  vec3 c00 = xsT(fx, fy, -1.0, -1.0);
  vec3 c20 = xsT(fx, fy, 1.0, -1.0);
  vec3 c22 = xsT(fx, fy, 1.0, 1.0);
  vec3 c02 = xsT(fx, fy, -1.0, 1.0);
  vec3 s00 = xsT(fx, fy, -0.5, -0.5);
  vec3 s20 = xsT(fx, fy, 0.5, -0.5);
  vec3 s22 = xsT(fx, fy, 0.5, 0.5);
  vec3 s02 = xsT(fx, fy, -0.5, 0.5);
  vec3 c01 = xsT(fx, fy, -1.0, 0.0);
  vec3 c21 = xsT(fx, fy, 1.0, 0.0);
  vec3 c10 = xsT(fx, fy, 0.0, -1.0);
  vec3 c12 = xsT(fx, fy, 0.0, 1.0);
  float d1 = dot(abs(c00 - c22), dt) + 0.0001;
  float d2 = dot(abs(c20 - c02), dt) + 0.0001;
  float hl = dot(abs(c01 - c21), dt) + 0.0001;
  float vl = dot(abs(c10 - c12), dt) + 0.0001;`;
const XSOFT = `${XS_COMMON}
vec4 scale(float sx, float sy) {${XS_TAPS}
  float m1 = dot(abs(s00 - s22), dt) + 0.001;
  float m2 = dot(abs(s02 - s20), dt) + 0.001;
  vec3 ta = (hl * (c10 + c12) + vl * (c01 + c21) + (hl + vl) * c11) / (3.0 * (hl + vl));
  vec3 tb = (d1 * (c20 + c02) + d2 * (c00 + c22) + (d1 + d2) * c11) / (3.0 * (d1 + d2));
  return xsOut(0.25 * (ta + tb + (m2 * (s00 + s22) + m1 * (s02 + s20)) / (m1 + m2)));
}
`;
// Smart deBlur: the same mix, then pulled towards the darkest or the lightest colour of the 3x3 pixels around (of the first pass's picture) by how far the mix is from each, to the power
// of a number between 1 and 2 that grows with the distance of the mix from them
const XSOFTSDB = `${XS_COMMON}
vec4 scale(float sx, float sy) {${XS_TAPS}
  float m1 = dot(abs(s00 - s22), dt) + 0.0001;
  float m2 = dot(abs(s02 - s20), dt) + 0.0001;
  vec3 mn1 = min(min(c00, c01), c02);
  vec3 mn2 = min(min(c10, c11), c12);
  vec3 mn3 = min(min(c20, c21), c22);
  vec3 mx1 = max(max(c00, c01), c02);
  vec3 mx2 = max(max(c10, c11), c12);
  vec3 mx3 = max(max(c20, c21), c22);
  vec3 mnn = min(min(mn1, mn2), mn3);
  vec3 mxx = max(max(mx1, mx2), mx3);
  vec3 ta = (hl * (c10 + c12) + vl * (c01 + c21) + (hl + vl) * c11) / (3.0 * (hl + vl));
  vec3 tb = (d1 * (c20 + c02) + d2 * (c00 + c22) + (d1 + d2) * c11) / (3.0 * (d1 + d2));
  vec3 mixc = 0.25 * (ta + tb + (m2 * (s00 + s22) + m1 * (s02 + s20)) / (m1 + m2));
  vec3 dif1 = abs(mixc - mnn) + vec3(0.001);
  vec3 dif2 = abs(mixc - mxx) + vec3(0.001);
  float dif = max(length(dif1), length(dif2));
  float fp = clamp(2.25 * dif, 1.0, 2.0);
  vec3 pw1 = vec3(pow(dif1.x, fp), pow(dif1.y, fp), pow(dif1.z, fp));
  vec3 pw2 = vec3(pow(dif2.x, fp), pow(dif2.y, fp), pow(dif2.z, fp));
  return xsOut(vec3((pw1.x * mxx.x + pw2.x * mnn.x) / (pw1.x + pw2.x), (pw1.y * mxx.y + pw2.y * mnn.y) / (pw1.y + pw2.y), (pw1.z * mxx.z + pw2.z * mnn.z) / (pw1.z + pw2.z)));
}
`;

export const SCALERS_CUT = {
  scalers: { cut1: CUT1, cut2: CUT2, cut3: CUT3, xsoft: XSOFT, xsoftsdb: XSOFTSDB },
  ids: { cut1: 59, cut2: 60, cut3: 61, xsoft: 62, xsoftsdb: 63 },
  anyScale: ['cut1', 'cut2', 'cut3'],
  out: { xsoft: 4, xsoftsdb: 4 },
};
