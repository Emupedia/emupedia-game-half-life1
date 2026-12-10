// Scale2k, Scale3k, Scale4k (AdvanceMAME), AdvInterp2x and AdvInterp3x (DOSBox) and MMPX Advanced (crashGG), in the dialect of scaler-shaders.js (see the comment at its top).
//
//   Scale2k, Scale3k, Scale4k   Andrea Mazzoleni, AdvanceMAME's ScaleK (first written in December 2012; the files carry "Copyright (C) 2003, 2004, 2008 Andrea Mazzoleni" and the GNU
//                               General Public License, version 2 or (at your option) any later version): advance/blit/scale2k.c, scale3k.c, scale4k.c (the _def functions) and scale2k.h,
//                               scale3k.h, scale4k.h (the SCALE2K, SCALE3K and SCALE4K rules) of https://github.com/amadvance/advancemame, interp.h for the blends
//   AdvInterp2x, AdvInterp3x    the DOSBox Team (Copyright (C) 2002-2010, GPL 2 or later): src/gui/render_templates.h of DOSBox, with interp_w2 of render_scalers.cpp
//   MMPX Advanced               crashGG, v3.51 (Copyright (c) 2025-2026 by crashGG, "License: MIT"), on the MMPX of Morgan McGuire and Mara Gagiu: edge-smoothing/scalenx/shaders/mmpx-ADV.slang
//                               of https://github.com/libretro/slang-shaders
// Every one of them was compared with the code it comes from, on the three renderers: Scale2k to Scale4k and AdvInterp with the original C built with Emscripten (tools/adv-ref.mjs, tools/scalek-ref.c,
// tools/advinterp-ref.c: identical, every pixel, all four channels), MMPX Advanced with crashGG's own shader run in WebGL 2 (the same colours, but for the rounding of the card, see MMPX Advanced).
//
// Alpha.  AdvanceMAME and DOSBox work on 32-bit words of red, green and blue and a byte they do not use: two pixels are equal when the words are, a copy copies the word, and the blends
// of AdvanceMAME (interp_11, interp_31) mix all four bytes with the same weights; interp_71 and DOSBox's interp_w2 keep three of them and leave the fourth zero.  Here the pixel is
// RGBA, two pixels are equal when all four channels are, a copy copies all four (so a corner next to a transparent pixel becomes transparent, as the scalers of this file do for
// every colour) and every blend mixes the four channels with the weights of the original.  MMPX Advanced, which never sees alpha, is the exception (see there).

// ---- ScaleK: Scale2k, Scale3k and Scale4k ---------------------------------------------------------------------------------------------------------------------------------------
// The picture is read as A B C / D E F / G H I around E.  Four rules (the SCALE2K .. SCALE4K macros of the headers) are applied one after the other to the result of a pixel, each
// as the macro written for the top left corner, on the neighbours turned a quarter turn at a time; a rule changes some of the pixels E0, E1, ... of the result that touch the
// corner (they hold E to begin with), by taking the colour of D or by blending it with 3:1 (interp_31: D, or the pixel already there, has the weight 3; the blend is the mean of
// the first with the mean of the two, each rounded down: interp_11 twice) or 7:1 (interp_71, Scale3k only) or 1:1 (interp_11).  Where the rules overlap on a pixel, the second blends the result of the
// first, so the shader makes the four steps for its own pixel in the same order, each knowing which pixel of the rule's corner it is (its role).
// The cases of a rule, when D == B and B != E (a diagonal line through the corner):
//   sq  B == C and D == G, and A != E         a square block that is not a star
//   hs  B == C and C != F                     a horizontal slope
//   vs  D == G and G != H                     a vertical slope
//   pd  otherwise                              a pure diagonal
// sq, hs, vs and pd below give for each case the pixels it changes, by role, and how: 'copy' = the colour of D, 'd31' = interp_31(D, pixel), 'c31' = interp_31(pixel, D), 'h11' = interp_11,
// 'd71' = interp_71(D, pixel), 'c71' = interp_71(pixel, D).  `perms`: for each of the four rules, the pixel of the result (in the order of its rows) that each role is.
const MODE_NUMBER = { copy: 1, d31: 2, c31: 3, h11: 4, d71: 5, c71: 6 };
const SCALEK = {
  2: {
    perms: [[0, 1, 2, 3], [2, 0, 3, 1], [3, 2, 1, 0], [1, 3, 0, 2]],
    sq: { 0: 'd31', 1: 'c31', 2: 'c31' },
    hs: { 0: 'd31', 1: 'c31' },
    vs: { 0: 'd31', 2: 'c31' },
    pd: { 0: 'h11' },
  },
  3: {
    perms: [[0, 1, 2, 3, 4, 5, 6, 7, 8], [6, 3, 0, 7, 4, 1, 8, 5, 2], [8, 7, 6, 5, 4, 3, 2, 1, 0], [2, 5, 8, 1, 4, 7, 0, 3, 6]],
    sq: { 0: 'd31', 1: 'd31', 2: 'c31', 3: 'd31', 6: 'c31' },
    hs: { 0: 'copy', 1: 'd31', 2: 'c31', 3: 'c31' },
    vs: { 0: 'copy', 3: 'd31', 6: 'c31', 1: 'c31' },
    pd: { 0: 'd71', 1: 'c71', 3: 'c71' },
  },
  4: {
    perms: [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], [12, 8, 4, 0, 13, 9, 5, 1, 14, 10, 6, 2, 15, 11, 7, 3], [15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0], [3, 7, 11, 15, 2, 6, 10, 14, 1, 5, 9, 13, 0, 4, 8, 12]],
    sq: { 0: 'copy', 1: 'copy', 2: 'd31', 3: 'c31', 4: 'copy', 8: 'd31', 12: 'c31', 5: 'h11' },
    hs: { 0: 'copy', 1: 'copy', 2: 'd31', 3: 'c31', 4: 'd31', 5: 'c31' },
    vs: { 0: 'copy', 4: 'copy', 8: 'd31', 12: 'c31', 1: 'd31', 5: 'c31' },
    pd: { 0: 'copy', 1: 'h11', 4: 'h11' },
  },
};

const KHELP = `
vec4 kh11(vec4 a, vec4 b) { return floor((a + b) / 2.0); }
vec4 kh31(vec4 a, vec4 b) { return kh11(a, kh11(a, b)); }
vec4 kh71(vec4 a, vec4 b) { return floor((a * 7.0 + b) / 8.0); }
vec4 kmix(float mode, vec4 d, vec4 cur) {
  if (mode == 1.0) { return d; }
  if (mode == 2.0) { return kh31(d, cur); }
  if (mode == 3.0) { return kh31(cur, d); }
  if (mode == 4.0) { return kh11(d, cur); }
  if (mode == 5.0) { return kh71(d, cur); }
  if (mode == 6.0) { return kh71(cur, d); }
  return cur;
}
vec4 krule(float role, vec4 A, vec4 B, vec4 C, vec4 D, vec4 E, vec4 F, vec4 G, vec4 H, vec4 I, vec4 cur) {
  float m = 0.0;
  if (eq(D, B) && ne(B, E)) {
    if (eq(B, C) && eq(D, G)) {
      if (ne(A, E)) { m = ksq(role); }
    } else if (eq(B, C) && ne(C, F)) {
      m = khs(role);
    } else if (eq(D, G) && ne(G, H)) {
      m = kvs(role);
    } else {
      m = kpd(role);
    }
  }
  return kmix(m, D, cur);
}
`;

function scalekSource(n) {
  const def = SCALEK[n];
  const table = (name, modes) => `float ${name}(float role) {\n${Object.entries(modes).map(([r, m]) => `  if (role == ${Number(r).toFixed(1)}) { return ${MODE_NUMBER[m].toFixed(1)}; }`).join('\n')}\n  return 0.0;\n}\n`;
  const roles = def.perms.map((perm, k) => `float krole${k + 1}(float o) {\n${perm.map((o, role) => `  if (o == ${o.toFixed(1)}) { return ${role.toFixed(1)}; }`).join('\n')}\n  return 0.0;\n}\n`).join('');
  return `${table('ksq', def.sq)}${table('khs', def.hs)}${table('kvs', def.vs)}${table('kpd', def.pd)}${KHELP}${roles}
vec4 scale(float sx, float sy) {
  vec4 A = P(-1.0, -1.0);
  vec4 B = P(0.0, -1.0);
  vec4 C = P(1.0, -1.0);
  vec4 D = P(-1.0, 0.0);
  vec4 E = P(0.0, 0.0);
  vec4 F = P(1.0, 0.0);
  vec4 G = P(-1.0, 1.0);
  vec4 H = P(0.0, 1.0);
  vec4 I = P(1.0, 1.0);
  float o = sy * ${n.toFixed(1)} + sx;
  vec4 r = E;
  r = krule(krole1(o), A, B, C, D, E, F, G, H, I, r);
  r = krule(krole2(o), G, D, A, H, E, B, I, F, C, r);
  r = krule(krole3(o), I, H, G, F, E, D, C, B, A, r);
  r = krule(krole4(o), C, F, I, B, E, H, A, D, G, r);
  return r;
}
`;
}

// ---- AdvInterp2x and AdvInterp3x -------------------------------------------------------------------------------------------------------------------------------------------------
// Scale2x's and Scale3x's comparisons (AdvMAME2x and 3x of DOSBox), but where they copy a neighbour into a corner, here the corner is the neighbour mixed 5:3 with the pixel
// (interp_w2(neighbour, pixel, 5, 3): five parts of the neighbour, three of E, each channel rounded down); the edges of the 3x3 are copied as in AdvMAME3x.
const ADVINTERP = `
vec4 mixc(vec4 n, vec4 e) { return floor((n * 5.0 + e * 3.0) / 8.0); }
`;

const ADVINTERP2X = `${ADVINTERP}
vec4 scale(float sx, float sy) {
  vec4 B = P(0.0, -1.0);
  vec4 D = P(-1.0, 0.0);
  vec4 E = P(0.0, 0.0);
  vec4 F = P(1.0, 0.0);
  vec4 H = P(0.0, 1.0);
  if (eq(B, H) || eq(D, F)) { return E; }
  vec4 u = D;
  vec4 v = B;
  if (sx > 0.5) { u = F; }
  if (sy > 0.5) { v = H; }
  if (eq(u, v)) { return mixc(u, E); }
  return E;
}
`;

const ADVINTERP3X = `${ADVINTERP}
vec4 scale(float sx, float sy) {
  vec4 A = P(-1.0, -1.0);
  vec4 B = P(0.0, -1.0);
  vec4 C = P(1.0, -1.0);
  vec4 D = P(-1.0, 0.0);
  vec4 E = P(0.0, 0.0);
  vec4 F = P(1.0, 0.0);
  vec4 G = P(-1.0, 1.0);
  vec4 H = P(0.0, 1.0);
  vec4 I = P(1.0, 1.0);
  if (eq(B, H) || eq(D, F)) { return E; }
  bool bd = eq(B, D);
  bool bf = eq(B, F);
  bool hd = eq(H, D);
  bool hf = eq(H, F);
  if (sy < 0.5) {
    if (sx < 0.5) {
      if (bd) { return mixc(D, E); }
    } else if (sx < 1.5) {
      if ((bd && ne(E, C)) || (bf && ne(E, A))) { return B; }
    } else {
      if (bf) { return mixc(F, E); }
    }
  } else if (sy < 1.5) {
    if (sx < 0.5) {
      if ((bd && ne(E, G)) || (hd && ne(E, A))) { return D; }
    } else if (sx > 1.5) {
      if ((bf && ne(E, I)) || (hf && ne(E, C))) { return F; }
    }
  } else {
    if (sx < 0.5) {
      if (hd) { return mixc(D, E); }
    } else if (sx < 1.5) {
      if ((hd && ne(E, I)) || (hf && ne(E, G))) { return H; }
    } else {
      if (hf) { return mixc(F, E); }
    }
  }
  return E;
}
`;

// ---- MMPX Advanced ---------------------------------------------------------------------------------------------------------------------------------------------------------------
// crashGG's mmpx-ADV.slang (v3.51, the 2x pass) turned into the dialect with nothing changed in what it does:
//  * a pixel is a number, r * 65536 + g * 256 + b (exact in a float), where the original packs the three bytes into a uint: two pixels are equal when the numbers are, as in the original,
//    which never sees the alpha channel (so neither do the comparisons here; the result pixel keeps the alpha of the picture pixel); a colour is a vec3 of 0..1 as there;
//  * eq, ne and the macros all_eq2 ... not_eq5 of the original are functions here (eq and ne are written as eq( and ne( below and renamed keq and kne when the source is made: the dialect's
//    own eq and ne compare vec4), the macros mixXE and mixXEoff are mixX and mixXoff, `c ? a : b` is selF or selV, the integer scores are floats, P is Pp (P is the dialect's reader);
//  * the original draws the four pixels of the 2x result at once into J K L M (top left, top right, bottom left, bottom right) and the shader picks the one it is, as scale3x does;
//  * a value of 2 or 4 or 8 added to a result of admixX is the original's way of telling "slope rule not met" (slopeOFF, slopeBAD, theEXIT): kept as it is.
// The picture edge: the original replaces the colours (not the pixels) of the neighbours that fall outside by 1.234, to make them bright; ip and srcSize() tell where the pixel is.
// The result is rounded to a whole level here, as every scaler does.  The original hands its float colour to the card, and a card may round a fraction a little above .5 down (the NVIDIA
// card of the checks, through Direct3D 11, rounds anything up to about .55 down): the colour before the rounding is the same as the original's, but 1 pixel in 2000 is one level more.
const MMPXADV = `
float selF(bool c, float a, float b) { if (c) { return a; } return b; }
vec3 selV(bool c, vec3 a, vec3 b) { if (c) { return a; } return b; }
bool keq(float a, float b) { return a == b; }
bool kne(float a, float b) { return a != b; }
bool any_eq2(float a, float b1, float b2) { return eq(a, b1) || eq(a, b2); }
bool any_eq3(float a, float b1, float b2, float b3) { return eq(a, b1) || eq(a, b2) || eq(a, b3); }
bool not_eq2(float a, float b1, float b2) { return ne(a, b1) && ne(a, b2); }
bool not_eq3(float a, float b1, float b2, float b3) { return ne(a, b1) && ne(a, b2) && ne(a, b3); }
bool not_eq4(float a, float b1, float b2, float b3, float b4) { return ne(a, b1) && ne(a, b2) && ne(a, b3) && ne(a, b4); }
bool not_eq5(float a, float b1, float b2, float b3, float b4, float b5) { return ne(a, b1) && ne(a, b2) && ne(a, b3) && ne(a, b4) && ne(a, b5); }
bool all_eq2(float a, float b1, float b2) { return eq(a, b1) && eq(a, b2); }
bool all_eq3(float a, float b1, float b2, float b3) { return eq(a, b1) && eq(a, b2) && eq(a, b3); }
bool all_eq4(float a, float b1, float b2, float b3, float b4) { return eq(a, b1) && eq(a, b2) && eq(a, b3) && eq(a, b4); }
bool checkblack(vec3 c) { return c.r < 0.1 && c.g < 0.078 && c.b < 0.1; }
bool checkwhite(vec3 c) { return c.r > 0.92 && c.g > 0.92 && c.b > 0.92; }
bool checkeq(vec3 a, vec3 b) { return a.r == b.r && a.g == b.g && a.b == b.b; }
float pk(float dx, float dy) {
  vec4 c = P(dx, dy);
  return c.r * 65536.0 + c.g * 256.0 + c.b;
}
vec3 pc(float dx, float dy) { return P(dx, dy).rgb / 255.0; }
vec3 unp(float k) {
  float r = floor(k / 65536.0);
  float g = floor((k - r * 65536.0) / 256.0);
  float b = k - r * 65536.0 - g * 256.0;
  return vec3(r, g, b) / 255.0;
}

float luma(vec3 col) {
  float colBT601 = dot(col, vec3(0.299, 0.587, 0.114));
  return colBT601 * (1.0 + step(col.r + col.g, 0.01));
}

bool simb(vec3 col1, vec3 col2) {
  vec3 diff = col1 - col2;
  float delta_range = max(diff.r, max(diff.g, diff.b)) - min(diff.r, min(diff.g, diff.b));
  float dot_diff = dot(diff, diff);
  float factor = (delta_range * delta_range) * 46.9787;
  return dot_diff < mix(0.0638587, 0.0, factor);
}

bool sim(vec3 col1, vec3 col2) {
  vec3 diff = col1 - col2;
  float delta_range = max(diff.r, max(diff.g, diff.b)) - min(diff.r, min(diff.g, diff.b));
  float dot_diff = dot(diff, diff);
  float factor = (delta_range * delta_range) * 6.8541;
  return dot_diff < mix(0.0638587, 0.0, factor);
}

float mixGate(vec3 col1, vec3 col2) {
  vec3 diff = col1 - col2;
  float delta_range = max(diff.r, max(diff.g, diff.b)) - min(diff.r, min(diff.g, diff.b));
  float dot_diff = dot(diff, diff);
  float factor = (delta_range * delta_range) * 2.618034;
  return step(dot_diff, mix(0.75, 0.0, factor));
}

vec3 mixX(vec3 vX, vec3 vE, float mixFactor) { return mix(vX, vE, mixFactor); }
vec3 mixXoff(vec3 vX, vec3 vE, float mixFactor) { return mix(vX, vE, mixFactor) + vec3(2.0); }

vec3 admixC(vec3 vX, vec3 vE) {
  float mixFactor = mixGate(vX, vE) * (-0.381966) + 1.0;
  return mixX(vX, vE, mixFactor);
}

vec3 admixK(vec3 vX, vec3 vE) {
  vec3 diff = vX - vE;
  float mixFactor = clamp(dot(diff, diff), 0.0, 1.0) * 0.5 + 0.5;
  return mixX(vX, vE, mixFactor);
}

vec3 admixX(float A, float B, float C, float D, float E, float F, float G, float H, float I,
            float Pp, float PA, float PC, float Q, float QA, float QG, float R, float RC, float RI, float S, float SG, float SI, float AA, float CC, float GG,
            float El, float Bl, float Dl, float Fl, float Hl, bool simEC, bool simEG, bool simEI,
            vec3 vE, vec3 vB, vec3 vD) {
  bool doubleWall = eq(B, C) && eq(D, G);
  bool Xisblack = checkblack(vB);
  bool triBlack = Xisblack && El > 0.5 && (Fl < 0.078 || Hl < 0.078);
  if (doubleWall || triBlack) { return vec3(4.0); }

  if (ne(B, D)) {
    vec3 vX = selV(Bl > Dl, vB, vD);
    float mixFactor = 0.145898 * mixGate(vX, vE);

    if (eq(E, A)) {
      vX = selV(El < Bl, selV(Bl > Dl, vD, vB), vX);
      bool okB = eq(E, C) && eq(A, Pp) && eq(B, PC);
      bool okD = eq(E, G) && eq(A, Q) && eq(D, QG);
      bool okE3 = El > Bl && all_eq2(E, C, G) && any_eq2(A, Pp, Q);
      bool okA3 = El > Bl && all_eq2(A, Pp, Q) && any_eq2(E, C, G);
      bool bad = eq(B, PA) || eq(D, QA) || El < 0.08;
      bool ok = (okB || okD || okE3 || okA3) && !bad;
      return mixXoff(vX, vE, mixFactor) + vec3(float(!ok) * 2.0);
    }

    if (not_eq2(A, B, D)) {
      bool na1 = all_eq2(A, Pp, Q);
      bool na2 = eq(A, Pp) && eq(B, PC) && ne(B, C);
      bool na3 = eq(A, Q) && eq(D, QG) && ne(D, G);
      bool na4 = eq(A, Pp) && eq(E, G);
      bool na5 = eq(A, Q) && eq(E, C);
      bool goodFH = (min(Fl, Hl) > max(Bl, Dl) + 0.145898) || (min(Fl, Hl) >= El);
      bool na6 = eq(E, C) && eq(B, Pp) && not_eq2(B, PA, PC) && goodFH;
      bool na7 = eq(E, G) && eq(D, Q) && not_eq2(D, QA, QG) && goodFH;
      bool na8 = eq(E, C) && eq(D, G) && ne(D, S) && (ne(D, Q) || ne(D, QG));
      bool na9 = eq(E, G) && eq(B, C) && ne(B, R) && (ne(B, Pp) || ne(B, PC));
      vec3 vA = unp(A);
      float Al = luma(vA);
      float BDscore = float(eq(D, Q) && ne(B, PC)) + float(eq(E, G)) + float(eq(B, C)) - float(eq(B, Pp) && ne(D, QG)) - float(eq(D, G)) - float(eq(E, C));
      bool Disbetter = BDscore > 0.0 && Al > Bl;
      bool Bisbetter = BDscore < 0.0 && Al > Dl;
      vX = selV(Disbetter, vD, selV(Bisbetter, vB, vX));
      if (na1 || na2 || na3 || na4 || na5 || na6 || na7 || na8 || na9) { return mixXoff(vX, vE, mixFactor); }
    }

    vX = selV(eq(A, D) && ne(E, G), vB, selV(eq(A, B) && ne(E, C), vD, vX));

    if (eq(F, H)) {
      bool FH1 = eq(E, C) && ne(D, G) && (ne(E, F) || ne(E, Pp));
      bool FH2 = eq(E, G) && ne(B, C) && (ne(E, F) || ne(E, Q));
      bool FH3 = ne(E, F) && eq(B, PC) && eq(F, RC);
      bool FH4 = ne(E, F) && eq(D, QG) && eq(H, SG);
      if (FH1 || FH2 || FH3 || FH4) { return mixXoff(vX, vE, mixFactor); }
    }

    bool ECG1 = all_eq2(E, C, G);
    bool ECG2 = eq(E, C) && eq(B, PC) && ne(B, Pp);
    bool ECG3 = eq(E, G) && eq(D, QG) && ne(D, Q);
    return mixXoff(vX, vE, mixFactor) + vec3(float(!ECG1 && !ECG2 && !ECG3) * 2.0);
  }

  // B == D
  vec3 vX = vB;
  float mixFactor = 0.145898 * mixGate(vX, vE);

  bool B_slope;
  bool B_tower;
  bool B_wall;
  bool D_slope;
  bool D_tower;
  bool D_wall;

  bool comboE3 = all_eq2(E, C, G);
  bool comboA3 = all_eq2(A, Pp, Q);

  if (eq(E, A)) {
    bool Eisblack = checkblack(vE);

    if (comboE3 && not_eq2(E, F, H) && eq(E, I)) {
      mixFactor = 0.618034 - 1.618034 * mixFactor;
      return mixXoff(vX, vE, mixFactor) + vec3(float(Eisblack) * 8.0);
    }

    if (comboA3 && eq(A, AA) && not_eq2(A, PA, QA)) {
      mixFactor = 0.8541 - 1.618034 * mixFactor - 0.236068 * float(ne(B, PA) && eq(PA, QA));
      return mixXoff(vX, vE, mixFactor) + vec3(float(Eisblack) * 8.0);
    }

    if (comboE3 && comboA3 && (eq(B, PC) || eq(D, QG)) && eq(D, QA) && eq(B, PA)) {
      mixFactor = 0.8541 - 1.618034 * mixFactor;
      return mixXoff(vX, vE, mixFactor);
    }

    if (comboE3 && eq(D, QA) && eq(B, PA) && ((eq(A, Pp) && eq(D, QG) && eq(E, H)) || (eq(A, Q) && eq(B, PC) && eq(E, F)))) {
      mixFactor = 0.8541 - 1.618034 * mixFactor;
      return mixXoff(vX, vE, mixFactor);
    }

    mixFactor = mixFactor * selF(comboA3, 0.145898, 1.0);

    bool ECG1 = comboA3;
    bool ECG2 = comboE3;

    B_slope = eq(B, PC) && not_eq3(B, Pp, C, PA);
    D_slope = eq(D, QG) && not_eq3(D, Q, G, QA);

    bool ECG3 = B_slope && eq(E, G);
    bool ECG4 = D_slope && eq(E, C);
    if (ECG1 || ECG2 || ECG3 || ECG4) { return mixXoff(vX, vE, mixFactor); }

    B_wall = eq(B, C) && not_eq3(B, PC, Pp, PA);
    D_wall = eq(D, G) && not_eq3(D, QG, Q, QA);

    B_tower = eq(B, Pp) && not_eq3(B, PC, C, PA);
    D_tower = eq(D, Q) && not_eq3(D, QG, G, QA);

    float scoreE = 0.0;

    scoreE = scoreE + float(eq(E, C)) * (1.0 + float(eq(F, H)) + float(eq(B, PC) && ne(B, PA)) + float(eq(A, Q)));

    scoreE = scoreE + float(eq(E, G)) * (1.0 + float(eq(F, H)) + float(eq(D, QG) && ne(D, QA)) + float(eq(A, Pp)));

    bool AEstrong = min(Bl, min(Fl, Hl)) > El + 0.145898 && !simEC && !simEG;

    scoreE = scoreE + float(((B_slope || B_wall) && eq(A, Q)) || ((D_slope || D_wall) && eq(A, Pp))) * float(!AEstrong);

    bool En3 = all_eq2(E, F, H);

    bool EisWhite = checkwhite(vE);

    if (scoreE == 0.0 && !En3) {
      bool leftA = eq(A, QA) && not_eq4(A, PA, AA, Pp, Q);
      bool upA = eq(A, PA) && not_eq4(A, QA, AA, Pp, Q);

      bool leftA_leftD = leftA == D_tower;
      bool upA_upB = upA == B_tower;

      bool upA_leftD = upA == D_tower;
      bool leftA_downD = leftA == D_wall;

      bool EAbolderBD = (El + 0.333 < Bl && Bl < 0.92) || Eisblack || EisWhite;

      bool bad1a = B_wall && eq(E, F) && ne(E, I) && (leftA || leftA_leftD || (EAbolderBD && ne(A, Pp)));
      bool bad1b = B_wall && D_tower && leftA && (EAbolderBD && ne(A, Pp));

      bool bad2a = D_wall && eq(E, H) && ne(E, I) && (upA || upA_upB || (EAbolderBD && ne(A, Q)));
      bool bad2b = D_wall && B_tower && upA && (EAbolderBD && ne(A, Q));

      bool bad3 = B_wall && eq(E, H) && ne(E, I) && (upA || upA_leftD);
      bool bad4 = D_wall && eq(E, F) && ne(E, I) && (leftA || leftA_downD);

      if (bad1a || bad1b || bad2a || bad2b || bad3 || bad4) { return vec3(8.0); }
    }

    scoreE = scoreE + float((B_slope && eq(A, Pp)) || (D_slope && eq(A, Q)));

    float scoreZ = 0.0;

    bool ext_FH = any_eq2(F, RC, SG);

    bool En4 = En3 && eq(E, I);

    if (!En4 && eq(F, H)) {
      bool badcond0 = AEstrong;

      bool badcond1 = En3 && !ext_FH && !simEC && !simEG && !simEI && mixFactor < 0.01;
      bool badcond2 = eq(F, I) && (Eisblack || EisWhite || !(ext_FH || any_eq2(F, C, R) || any_eq2(H, G, S)));

      bool condZ1 = eq(B, C) && ne(B, Pp);
      bool condZ2 = eq(D, G) && ne(D, Q);

      scoreZ = float((condZ1 || condZ2) && !badcond0 && !badcond1 && !badcond2);
    }

    bool An4 = all_eq3(A, AA, PA, QA);

    scoreZ = scoreZ + float(eq(PA, QA) && !An4 && scoreZ == 1.0);

    bool Bn4 = all_eq3(B, Pp, PC, C);
    bool Dn4 = all_eq3(D, Q, QG, G);

    float in_B = float(eq(C, Pp) && !Bn4);
    float in_D = float(eq(G, Q) && !Dn4);

    float scoreB = 0.0;

    scoreB = scoreB - float(eq(B, PA)) * (1.0 + float(eq(C, Pp)) + float(eq(A, AA)));

    scoreB = scoreB - in_B * float(eq(A, AA));

    float scoreD = 0.0;

    scoreD = scoreD - float(eq(D, QA)) * (1.0 + float(eq(G, Q)) + float(eq(A, AA)));

    scoreD = scoreD - in_D * float(eq(A, AA));

    scoreZ = clamp(scoreZ - in_B - in_D, 0.0, 1.0);

    float scoreFinal = scoreE + scoreB + scoreD + scoreZ;
    scoreFinal = scoreFinal + float(scoreFinal == 0.0 && scoreB == 0.0 && scoreD == 0.0 && !Eisblack && !EisWhite && ((B_wall && D_tower) || (B_tower && D_wall)));

    mixFactor = mixFactor * selF(scoreFinal >= 2.0, 0.145898, 1.0);
    bool closeB = all_eq4(E, C, F, Pp, PC) && eq(A, PA) && (ne(D, G) || eq(D, Q));
    bool closeD = all_eq4(E, H, G, Q, QG) && eq(A, QA) && (ne(B, C) || eq(B, Pp));

    return mixX(vX, vE, mixFactor) + vec3(float(scoreFinal <= 0.0) * 4.0) + vec3(float(closeB || closeD) * 8.0);
  }

  mixFactor = mixFactor * selF(comboA3, 0.145898, 1.0);

  if (eq(E, C)) {
    bool badC = ne(E, G) && all_eq2(B, A, PA) && all_eq3(E, F, Pp, PC);
    return mixX(vX, vE, mixFactor) + vec3(float(badC) * 8.0);
  }

  if (eq(E, G)) {
    bool badC = ne(E, C) && all_eq2(D, A, QA) && all_eq3(E, H, Q, QG);
    return mixX(vX, vE, mixFactor) + vec3(float(badC) * 8.0);
  }

  B_slope = eq(B, PC) && ne(B, Pp) && ne(B, C) && (ne(C, Pp) || eq(A, Pp));
  D_slope = eq(D, QG) && ne(D, Q) && ne(D, G) && (ne(G, Q) || eq(A, Q));

  bool B_slopeFoot = B_slope && (ne(B, RC) || eq(C, CC));
  bool D_slopeFoot = D_slope && (ne(D, SG) || eq(G, GG));

  bool B_slopeHead = B_slope && (ne(B, PA) || ne(A, AA));
  bool D_slopeHead = D_slope && (ne(D, QA) || ne(A, AA));

  bool B_slopeL2 = B_slopeHead && B_slopeFoot;
  bool D_slopeL2 = D_slopeHead && D_slopeFoot;
  B_tower = eq(B, Pp) && ne(B, PC) && ne(B, C);
  D_tower = eq(D, Q) && ne(D, QG) && ne(D, G);

  bool anyWall = eq(B, C) || eq(D, G);
  bool anySlope = eq(B, PC) || eq(D, QG);

  bool anyStickE = eq(E, F) || eq(E, H);

  if (ne(A, B)) {
    bool na1 = comboA3 && anySlope;

    bool na2a = B_slopeL2 && D_slopeL2;
    bool na2b = B_slope && D_tower;
    bool na2c = B_tower && D_slope;

    bool na2 = na2a || na2b || na2c;

    bool na3 = B_slopeFoot && eq(A, Pp);
    bool na4 = D_slopeFoot && eq(A, Q);

    bool na5 = B_slopeFoot && eq(A, Q) && ne(D, G);
    bool na6 = D_slopeFoot && eq(A, Pp) && ne(B, C);

    bool na7a = B_slopeHead && simEC;
    bool na7b = D_slopeHead && simEG;
    bool na7c = B_slopeL2 && (simEG && ne(D, G));
    bool na7d = D_slopeL2 && (simEC && ne(B, C));

    bool na7 = na7a || na7b || na7c || na7d;

    bool na81 = eq(A, Q) && ne(A, QA) && (simEC && ne(B, C)) && anySlope;
    bool na82 = eq(A, Pp) && ne(A, PA) && (simEG && ne(D, G)) && anySlope;
    bool na8 = na81 || na82;

    bool na9 = (B_slopeL2 || D_slopeL2) && eq(F, H);

    bool na10 = B_slopeL2 && eq(H, SG);
    bool na11 = D_slopeL2 && eq(F, RC);

    mixFactor = mixFactor * float(!na2);

    if (na1 || na2 || na3 || na4 || na5 || na6 || na7 || na8 || na9 || na10 || na11) { return mixX(vX, vE, mixFactor) + vec3(float(!anyStickE) * 2.0); }
  }

  float E_lumDiff = mix(0.33, 0.10, clamp((El - 0.8541) * 6.8541, 0.0, 1.0));
  bool aloneE = mixFactor < 0.01 && !simEC && !simEG && !simEI && El - max(Fl, Hl) > E_lumDiff;

  bool En3 = all_eq2(E, F, H);
  bool ext_FH = eq(F, H) && (eq(F, RC) || eq(H, SG));

  bool badEn3 = En3 && mixFactor < 0.01 && !ext_FH && !simEC && !simEG && !simEI;

  bool En4 = En3 && eq(E, I);

  bool BorderSiege1 = eq(E, S) == eq(E, SI) && eq(E, R) == eq(E, RI);
  bool BorderSiege2 = eq(B, C) && eq(G, S) && not_eq2(E, R, RI);
  bool BorderSiege3 = eq(D, G) && eq(C, R) && not_eq2(E, S, SI);
  bool aloneEn4 = !ext_FH && !simEC && !simEG && (BorderSiege1 || BorderSiege2 || BorderSiege3);
  bool badEn4a = mixFactor < 0.01 && aloneEn4;
  bool badEn4b = ((eq(B, C) && eq(B, RC) && eq(E, R)) || (eq(D, G) && eq(D, SG) && eq(E, S))) && aloneEn4;
  bool badEn4c = eq(A, B) && anyWall;

  bool badEn4 = En4 && (badEn4a || badEn4b || badEn4c);

  if (!anyWall && !aloneE && !badEn4) {
    bool B_hook = eq(B, PA) && not_eq2(A, Pp, AA);
    bool D_hook = eq(D, QA) && not_eq2(A, Q, AA);

    bool nwall01 = ne(A, B) && ((B_slopeL2 && D_hook) || (B_hook && D_slopeL2));

    bool goodFH = (min(Fl, Hl) > Bl + 0.145898) || (min(Fl, Hl) >= El);
    bool nwall02 = ne(A, B) && B_tower && goodFH && (ne(E, H) || eq(E, I) || simEC || simEG);
    bool nwall03 = ne(A, B) && D_tower && goodFH && (ne(E, F) || eq(E, I) || simEC || simEG);

    bool aloneBD = !anyWall && !anySlope && ne(B, Pp) && ne(D, Q);
    bool BDfirefly = eq(F, H) && eq(F, I) && El - Fl > 0.06 && any_eq2(F, Pp, Q);
    bool shortFH = eq(F, H) && not_eq2(F, E, I) && !ext_FH;

    bool badBD1 = aloneBD && (eq(A, B) || BDfirefly);
    bool badBD2 = aloneBD && (eq(A, B) || ne(F, H) || BDfirefly || shortFH);

    bool nwall1 = comboA3 && eq(F, H) && !badBD1;
    bool nwall4 = comboA3 && ne(B, PA) && eq(PA, QA) && !badBD1;

    bool nwall2 = (comboA3 || (ne(A, B) && eq(A, Pp))) && eq(B, PC) && eq(C, CC);
    bool nwall3 = (comboA3 || (ne(A, B) && eq(A, Q))) && eq(D, QG) && eq(G, GG);

    bool nwall7 = eq(A, Q) && (ne(A, AA) || eq(A, B) || eq(A, PA) || eq(PA, QA)) && (ne(B, PA) || eq(B, Pp)) && simEC && !badBD1;
    bool nwall8 = eq(A, Pp) && (ne(A, AA) || eq(A, B) || eq(A, QA) || eq(PA, QA)) && (ne(D, QA) || eq(D, Q)) && simEG && !badBD1;

    bool nwall9 = (ne(A, B) || eq(A, Pp) || eq(A, Q) || eq(A, PA) || eq(A, QA)) && simEC && simEG && !badBD2;

    bool nwall10 = ne(A, B) && En4;

    if (nwall01 || nwall02 || nwall03 || nwall1 || nwall2 || nwall3 || nwall4 || nwall7 || nwall8 || nwall9 || nwall10) { return mixXoff(vX, vE, mixFactor); }
  }

  bool betterFH = (eq(F, H) && (ne(E, I) || not_eq2(F, RI, SI))) || En4;

  if (ne(A, B) && eq(B, C) && (ne(B, R) || eq(F, RC))) {
    bool bad1 = not_eq3(B, PC, PA, CC) && not_eq3(D, Q, QA, QG) && ne(F, H);
    bool bad2 = eq(H, I) && ne(F, H) && Bl > Hl - 0.01;
    bool bad = bad1 || bad2 || badEn4;

    B_wall = not_eq2(B, Pp, PC);
    bool longH = B_wall && D_tower;
    bool snake = not_eq2(B, Pp, PA) && eq(C, CC) && ne(C, RC) && (eq(A, Pp) || eq(A, Q) || eq(PA, QA) || (eq(A, QA) && eq(D, Q))) && (ne(PC, RC) || eq(F, RC));
    bool good1 = all_eq2(F, I, RC);
    bool good2 = simEG;
    bool good3 = betterFH && ((!aloneE && !badEn3) || longH);
    bool good4 = B_wall && all_eq2(D, Q, QG);
    bool good = snake || good1 || good2 || good3 || good4;
    return mixX(vX, vE, mixFactor) + vec3(float(bad || !good) * 4.0) + vec3(float(!anyStickE) * 2.0);
  }

  if (ne(A, B) && eq(D, G) && (ne(D, S) || eq(H, SG))) {
    bool bad1 = not_eq3(D, QG, QA, GG) && not_eq3(B, Pp, PA, PC) && ne(F, H);
    bool bad2 = eq(F, I) && ne(F, H) && Bl > Fl - 0.01;
    bool bad = bad1 || bad2 || badEn4;
    D_wall = not_eq2(D, Q, QG);
    bool longV = D_wall && B_tower;
    bool snake = not_eq2(D, Q, QA) && eq(G, GG) && ne(G, SG) && (eq(A, Pp) || eq(A, Q) || eq(PA, QA) || (eq(A, PA) && eq(B, Pp))) && (ne(QG, SG) || eq(H, SG));
    bool good1 = all_eq2(H, I, SG);
    bool good2 = simEC;
    bool good3 = betterFH && ((!aloneE && !badEn3) || longV);
    bool good4 = D_wall && all_eq2(B, Pp, PC);
    bool good = snake || good1 || good2 || good3 || good4;
    return mixX(vX, vE, mixFactor) + vec3(float(bad || !good) * 4.0) + vec3(float(!anyStickE) * 2.0);
  }

  bool ext1 = ne(A, B) && all_eq2(F, H, RC) && eq(B, PC) && (eq(B, Pp) != eq(B, C));
  bool ext2 = ne(A, B) && all_eq2(F, H, SG) && eq(D, QG) && (eq(D, Q) != eq(D, G));

  bool sideW1 = ne(A, B) && betterFH && (eq(B, PC) && ne(Pp, C) && ne(B, RC));
  bool sideW2 = ne(A, B) && betterFH && (eq(D, QG) && ne(Q, G) && ne(D, SG));

  bool lastgood = (ext1 || ext2 || sideW1 || sideW2) && !aloneE && !badEn3 && !badEn4;

  return mixX(vX, vE, mixFactor) + vec3(float(!lastgood) * 4.0) + vec3(float(!anyStickE) * 2.0);
}

vec3 admixS(float A, float B, float C, float D, float E, float F, float G, float H, float I,
            float Q, float R, float RC, float RI, float S, float SG, float SI, float CC, bool simEC,
            vec3 vE, vec3 vF) {
  bool bad1 = any_eq2(F, C, I);

  bool bad2 = (eq(F, RI) || eq(G, S) || eq(R, RI)) && ne(R, I);

  bool bad3 = eq(H, S) && not_eq2(H, I, SG);

  bool bad4 = eq(R, RC) || eq(G, SG);

  bool extC = any_eq2(C, RC, CC);

  vec3 vX = vF;
  float mixFactor = 0.381966 * mixGate(vX, vE);

  if (bad1 || bad2 || bad3 || bad4) { mixFactor = 1.0; }

  if (all_eq2(E, C, D)) {
    if (checkwhite(vE) && !extC) { mixFactor = 1.0; }
    return mixX(vX, vE, mixFactor);
  }

  bool ok1 = eq(E, C) && eq(B, D) && (extC || any_eq2(D, Q, A) || eq(A, Q));

  bool ok2 = simEC && eq(E, D) && eq(B, C);

  bool ok3 = (simEC || mixFactor > 0.01) && all_eq2(B, C, D) && (extC || any_eq2(Q, A, D)) && !all_eq2(E, A, I);

  if (!(ok1 || ok2 || ok3)) { mixFactor = 1.0; }
  return mixX(vX, vE, mixFactor);
}

vec4 scale(float sx, float sy) {
  vec3 vE = pc(0.0, 0.0);
  vec3 vB = pc(0.0, -1.0);
  vec3 vD = pc(-1.0, 0.0);
  vec3 vF = pc(1.0, 0.0);
  vec3 vH = pc(0.0, 1.0);

  vec3 res = vE;

  float E = pk(0.0, 0.0);
  float B = pk(0.0, -1.0);
  float D = pk(-1.0, 0.0);
  float F = pk(1.0, 0.0);
  float H = pk(0.0, 1.0);

  bool skiprest = all_eq2(E, D, F) || all_eq2(E, B, H) || (eq(B, H) && eq(D, F));
  if (!skiprest) {
    vec3 vA = pc(-1.0, -1.0);
    vec3 vC = pc(1.0, -1.0);
    vec3 vG = pc(-1.0, 1.0);
    vec3 vI = pc(1.0, 1.0);

    float A = pk(-1.0, -1.0);
    float C = pk(1.0, -1.0);
    float G = pk(-1.0, 1.0);
    float I = pk(1.0, 1.0);

    bool simEA = sim(vE, vA);
    bool simEC = sim(vE, vC);
    bool simEG = sim(vE, vG);
    bool simEI = sim(vE, vI);

    float Pp = pk(0.0, -2.0);
    float Q = pk(-2.0, 0.0);
    float R = pk(2.0, 0.0);
    float S = pk(0.0, 2.0);

    vec2 texSize = srcSize();
    if (ip.y - 1.0 < 0.0) { vB = vec3(1.234); }
    if (ip.x - 1.0 < 0.0) { vD = vec3(1.234); }
    if (ip.x + 1.0 >= texSize.x) { vF = vec3(1.234); }
    if (ip.y + 1.0 >= texSize.y) { vH = vec3(1.234); }

    float Bl = luma(vB);
    float Dl = luma(vD);
    float El = luma(vE);
    float Fl = luma(vF);
    float Hl = luma(vH);

    vec3 J = vE;
    vec3 K = vE;
    vec3 L = vE;
    vec3 M = vE;

    if (ne(B, H) && ne(D, F)) {
      float PA = pk(-1.0, -2.0);
      float PC = pk(1.0, -2.0);
      float QA = pk(-2.0, -1.0);
      float QG = pk(-2.0, 1.0);
      float RC = pk(2.0, -1.0);
      float RI = pk(2.0, 1.0);
      float SG = pk(-1.0, 2.0);
      float SI = pk(1.0, 2.0);
      float AA = pk(-2.0, -2.0);
      float CC = pk(2.0, -2.0);
      float GG = pk(-2.0, 2.0);
      float II = pk(2.0, 2.0);

      bool slope1 = (ne(D, H) && ne(B, F) &&
                     ((eq(E, A) && El < min(Bl, Dl)) || El > max(Bl, Dl)) && (not_eq2(A, B, D) || ne(E, Pp) || ne(E, Q)) &&
                     ((eq(B, D) && (eq(E, A) || any_eq3(B, Pp, C, PC) || any_eq3(D, Q, G, QG) || simEC || simEG)) || (simb(vB, vD) && (eq(F, H) || any_eq2(E, C, G)))));
      bool slope2 = (ne(B, D) && ne(F, H) &&
                     ((eq(E, C) && El < min(Bl, Fl)) || El > max(Bl, Fl)) && (not_eq2(C, B, F) || ne(E, Pp) || ne(E, R)) &&
                     ((eq(B, F) && (eq(E, C) || any_eq3(B, Pp, A, PA) || any_eq3(F, R, I, RI) || simEI || simEA)) || (simb(vB, vF) && (eq(D, H) || any_eq2(E, A, I)))));
      bool slope3 = (ne(F, H) && ne(B, D) &&
                     ((eq(E, G) && El < min(Dl, Hl)) || El > max(Dl, Hl)) && (not_eq2(G, D, H) || ne(E, S) || ne(E, Q)) &&
                     ((eq(D, H) && (eq(E, G) || any_eq3(D, A, Q, QA) || any_eq3(H, S, I, SI) || simEA || simEI)) || (simb(vD, vH) && (eq(B, F) || any_eq2(E, A, I)))));
      bool slope4 = (ne(B, F) && ne(D, H) &&
                     ((eq(E, I) && El < min(Fl, Hl)) || El > max(Fl, Hl)) && (not_eq2(I, F, H) || ne(E, R) || ne(E, S)) &&
                     ((eq(F, H) && (eq(E, I) || any_eq3(F, R, C, RC) || any_eq3(H, S, G, SG) || simEG || simEC)) || (simb(vF, vH) && (eq(B, D) || any_eq2(E, C, G)))));

      bool slope1end = false;
      bool slope2end = false;
      bool slope3end = false;
      bool slope4end = false;

      if (slope1) {
        J = admixX(A, B, C, D, E, F, G, H, I,
                   Pp, PA, PC, Q, QA, QG, R, RC, RI, S, SG, SI, AA, CC, GG,
                   El, Bl, Dl, Fl, Hl, simEC, simEG, simEI,
                   vE, vB, vD);
        bool slope1ok = (J.b < 1.01) && max(sign(El - Dl) * (Fl - El), sign(El - Dl) * (Hl - El)) > -0.1;
        bool isCopy = checkeq(J, vD);
        vec3 mixL2 = mix(J, vE, 0.145898);
        bool longH = slope1ok && all_eq2(D, C, Q) && ne(D, QG) && (ne(D, R) || eq(D, RI)) && (ne(D, QA) || eq(D, A));
        bool longV = slope1ok && all_eq2(D, G, Pp) && ne(D, PC) && (ne(D, S) || eq(D, SI)) && (ne(D, PA) || eq(D, A));
        K = selV(longH, selV(isCopy, J, mixL2), K);
        L = selV(longV, selV(isCopy, J, mixL2), L);
        slope1end = (J.b < 3.99);

        J = selV(J.b > 3.99, vE, selV(J.b > 1.01, J - vec3(2.0), J));
      }

      if (slope2) {
        K = admixX(C, F, I, B, E, H, A, D, G,
                   R, RC, RI, Pp, PC, PA, S, SI, SG, Q, QA, QG, CC, II, AA,
                   El, Fl, Bl, Hl, Dl, simEI, simEA, simEG,
                   vE, vF, vB);

        bool slope2ok = K.b < 1.01 && max(sign(El - Fl) * (Dl - El), sign(El - Fl) * (Hl - El)) > -0.1;
        bool isCopy = checkeq(K, vF);
        vec3 mixL2 = mix(K, vE, 0.145898);
        bool longH = slope2ok && all_eq2(F, A, R) && ne(F, RI) && (ne(F, RC) || eq(F, C)) && (ne(F, Q) || eq(F, QG));
        bool longV = slope2ok && all_eq2(F, I, Pp) && ne(F, PA) && (ne(F, PC) || eq(F, C)) && (ne(F, S) || eq(F, SG));
        J = selV(longH, selV(isCopy, K, mixL2), J);
        M = selV(longV, selV(isCopy, K, mixL2), M);
        slope2end = (K.b < 3.99);

        K = selV(K.b > 3.99, vE, selV(K.b > 1.01, K - vec3(2.0), K));
      }

      if (slope3) {
        L = admixX(G, D, A, H, E, B, I, F, C,
                   Q, QG, QA, S, SG, SI, Pp, PA, PC, R, RI, RC, GG, AA, II,
                   El, Dl, Hl, Bl, Fl, simEA, simEI, simEC,
                   vE, vD, vH);

        bool slope3ok = (L.b < 1.01) && max(sign(El - Dl) * (Bl - El), sign(El - Dl) * (Fl - El)) > -0.1;
        bool isCopy = checkeq(L, vD);
        vec3 mixL2 = mix(L, vE, 0.145898);
        bool longH = slope3ok && all_eq2(D, I, Q) && ne(D, QA) && (ne(D, QG) || eq(D, G)) && (ne(D, R) || eq(D, RC));
        bool longV = slope3ok && all_eq2(D, A, S) && ne(D, SI) && (ne(D, SG) || eq(D, G)) && (ne(D, Pp) || eq(D, PC));
        M = selV(longH, selV(isCopy, L, mixL2), M);
        J = selV(longV, selV(isCopy, L, mixL2), J);

        slope3end = (L.b < 3.99);
        L = selV(L.b > 3.99, vE, selV(L.b > 1.01, L - vec3(2.0), L));
      }

      if (slope4) {
        M = admixX(I, H, G, F, E, D, C, B, A,
                   S, SI, SG, R, RI, RC, Q, QG, QA, Pp, PC, PA, II, GG, CC,
                   El, Hl, Fl, Dl, Bl, simEG, simEC, simEA,
                   vE, vH, vF);

        bool slope4ok = (M.b < 1.01) && max(sign(El - Fl) * (Bl - El), sign(El - Fl) * (Dl - El)) > -0.1;
        bool isCopy = checkeq(M, vF);
        vec3 mixL2 = mix(M, vE, 0.145898);
        bool longH = slope4ok && all_eq2(F, G, R) && ne(F, RC) && (ne(F, RI) || eq(F, I)) && (ne(F, Q) || eq(F, QA));
        bool longV = slope4ok && all_eq2(F, C, S) && ne(F, SG) && (ne(F, SI) || eq(F, I)) && (ne(F, Pp) || eq(F, PA));
        L = selV(longH, selV(isCopy, M, mixL2), L);
        K = selV(longV, selV(isCopy, M, mixL2), K);

        slope4end = (M.b < 3.99);
        M = selV(M.b > 3.99, vE, selV(M.b > 1.01, M - vec3(2.0), M));
      }

      skiprest = slope1 || slope2 || slope3 || slope4;

      bool bottonH = not_eq5(H, E, A, C, D, F);

      if (bottonH && !slope4end && !slope2 && !slope3 && ne(B, F) && ne(E, F) && eq(H, R) && eq(F, G)) {
        M = admixS(A, B, C, D, E, F, G, H, I,
                   Q, R, RC, RI, S, SG, SI, CC, simEC,
                   vE, vF);
        skiprest = true;
      }

      if (bottonH && !slope3end && !slope1 && !slope4 && ne(B, D) && ne(E, D) && eq(H, Q) && eq(D, I)) {
        L = admixS(C, B, A, F, E, D, I, H, G,
                   R, Q, QA, QG, S, SI, SG, AA, simEA,
                   vE, vD);
        skiprest = true;
      }

      bool topH = not_eq5(B, E, G, I, D, F);

      if (topH && !slope2end && !slope1 && !slope4 && ne(F, H) && ne(E, F) && eq(B, R) && eq(A, F)) {
        K = admixS(G, H, I, D, E, F, A, B, C,
                   Q, R, RI, RC, Pp, PA, PC, II, simEI,
                   vE, vF);
        skiprest = true;
      }

      if (topH && !slope1end && !slope2 && !slope3 && ne(D, H) && ne(E, D) && eq(B, Q) && eq(C, D)) {
        J = admixS(I, H, G, F, E, D, C, B, A,
                   R, Q, QG, QA, Pp, PC, PA, GG, simEG,
                   vE, vD);
        skiprest = true;
      }

      bool leftV = not_eq5(D, E, C, I, B, H);

      if (leftV && !slope3end && !slope1 && !slope4 && ne(F, H) && ne(E, H) && eq(D, S) && eq(A, H)) {
        L = admixS(C, F, I, B, E, H, A, D, G,
                   Pp, S, SI, SG, Q, QA, QG, II, simEI,
                   vE, vH);
        skiprest = true;
      }

      if (leftV && !slope1end && !slope2 && !slope3 && ne(B, F) && ne(E, B) && eq(D, Pp) && eq(B, G)) {
        J = admixS(I, F, C, H, E, B, G, D, A,
                   S, Pp, PC, PA, Q, QG, QA, CC, simEC,
                   vE, vB);
        skiprest = true;
      }

      bool rightV = not_eq5(F, E, A, G, B, H);

      if (rightV && !slope4end && !slope2 && !slope3 && ne(D, H) && ne(E, H) && eq(F, S) && eq(H, C)) {
        M = admixS(A, D, G, B, E, H, C, F, I,
                   Pp, S, SG, SI, R, RC, RI, GG, simEG,
                   vE, vH);
        skiprest = true;
      }

      if (rightV && !slope2end && !slope1 && !slope4 && ne(B, D) && ne(E, B) && eq(F, Pp) && eq(B, I)) {
        K = admixS(G, D, A, H, E, B, I, F, C,
                   S, Pp, PA, PC, R, RI, RC, AA, simEA,
                   vE, vB);
        skiprest = true;
      }
    }

    if (!skiprest) {
      if (Bl < El && not_eq4(E, A, C, D, F) && all_eq4(E, G, H, I, S)) {
        bool DD = eq(A, D);
        bool FF = eq(C, F);

        if (any_eq2(B, A, C)) { Bl = -1.0; }

        float tinS = 0.0;
        if (eq(D, F) && DD != FF) { tinS = 2.0; }

        float brightLoss = float(ne(D, F)) + abs(Dl - El) * 1.618034;

        Dl = Dl - step(El, Dl) * brightLoss - float(DD) + tinS;
        Fl = Fl - step(El, Fl) * brightLoss - float(FF) + tinS;

        float maxl = max(Bl, max(Dl, Fl));

        vec3 vT = selV(any_eq2(B, D, F), vB, selV(maxl <= 0.0, vE, selV(maxl <= Dl, vD, selV(maxl <= Fl, vF, vB))));
        vT = admixC(vT, vE);

        bool nolink = ne(D, F) && !DD && !FF;

        J = selV(Dl < 0.0 && nolink, vE, vT);
        K = selV(Fl < 0.0 && nolink, vE, vT);
      }

      if (Hl < El && not_eq4(E, G, I, D, F) && all_eq4(E, A, B, C, Pp)) {
        bool DD = eq(D, G);
        bool FF = eq(F, I);

        if (any_eq2(H, G, I)) { Hl = -1.0; }

        float tinS = 0.0;
        if (eq(D, F) && DD != FF) { tinS = 2.0; }

        float brightLoss = float(ne(D, F)) + abs(Dl - El) * 1.618034;

        Dl = Dl - step(El, Dl) * brightLoss - float(DD) + tinS;
        Fl = Fl - step(El, Fl) * brightLoss - float(FF) + tinS;

        float maxl = max(Hl, max(Dl, Fl));

        vec3 vT = selV(any_eq2(H, D, F), vH, selV(maxl <= 0.0, vE, selV(maxl <= Dl, vD, selV(maxl <= Fl, vF, vH))));
        vT = admixC(vT, vE);

        bool nolink = ne(D, F) && !DD && !FF;

        L = selV(Dl < 0.0 && nolink, vE, vT);
        M = selV(Fl < 0.0 && nolink, vE, vT);
      }

      if (Fl < El && not_eq4(E, B, C, H, I) && all_eq4(E, A, D, G, Q)) {
        bool BB = eq(B, C);
        bool HH = eq(H, I);

        if (any_eq2(F, C, I)) { Fl = -1.0; }

        float tinS = 0.0;
        if (eq(B, H) && BB != HH) { tinS = 2.0; }

        float brightLoss = float(ne(B, H)) + abs(Bl - El) * 1.618034;

        Bl = Bl - step(El, Bl) * brightLoss - float(BB) + tinS;
        Hl = Hl - step(El, Hl) * brightLoss - float(HH) + tinS;

        float maxl = max(Fl, max(Bl, Hl));

        vec3 vT = selV(any_eq2(F, B, H), vF, selV(maxl <= 0.0, vE, selV(maxl <= Bl, vB, selV(maxl <= Hl, vH, vF))));
        vT = admixC(vT, vE);

        bool nolink = ne(B, H) && !BB && !HH;

        K = selV(Bl < 0.0 && nolink, vE, vT);
        M = selV(Hl < 0.0 && nolink, vE, vT);
      }

      if (Dl < El && not_eq4(E, A, B, G, H) && all_eq4(E, C, F, I, R)) {
        bool BB = eq(B, A);
        bool HH = eq(H, G);

        if (any_eq2(D, A, G)) { Dl = -1.0; }

        float tinS = 0.0;
        if (eq(B, H) && BB != HH) { tinS = 2.0; }

        float brightLoss = float(ne(B, H)) + abs(Bl - El) * 1.618034;

        Bl = Bl - step(El, Bl) * brightLoss - float(BB) + tinS;
        Hl = Hl - step(El, Hl) * brightLoss - float(HH) + tinS;

        float maxl = max(Dl, max(Bl, Hl));

        vec3 vT = selV(any_eq2(D, B, H), vD, selV(maxl <= 0.0, vE, selV(maxl <= Bl, vB, selV(maxl <= Hl, vH, vD))));
        vT = admixC(vT, vE);

        bool nolink = ne(B, H) && !BB && !HH;

        J = selV(Bl < 0.0 && nolink, vE, vT);
        L = selV(Hl < 0.0 && nolink, vE, vT);
      }

      if (ne(E, F) && all_eq2(B, F, H) && all_eq3(E, D, C, I) && (eq(E, Q) || El > Fl) && ne(F, pk(3.0, 0.0))) { K = admixK(vF, vE); M = K; }
      if (ne(E, D) && all_eq2(B, D, H) && all_eq3(E, F, A, G) && (eq(E, R) || El > Dl) && ne(D, pk(-3.0, 0.0))) { J = admixK(vD, vE); L = J; }
      if (ne(E, H) && all_eq2(D, F, H) && all_eq3(E, B, G, I) && (eq(E, Pp) || El > Hl) && ne(H, pk(0.0, 3.0))) { L = admixK(vH, vE); M = L; }
      if (ne(E, B) && all_eq2(B, D, F) && all_eq3(E, H, A, C) && (eq(E, S) || El > Bl) && ne(B, pk(0.0, -3.0))) { J = admixK(vB, vE); K = J; }
    }

    if (sx < 0.5) {
      if (sy < 0.5) { res = J; } else { res = L; }
    } else {
      if (sy < 0.5) { res = K; } else { res = M; }
    }
  }
  return vec4(floor(clamp(res, vec3(0.0), vec3(1.0)) * 255.0 + 0.5), P(0.0, 0.0).a);
}
`.replace(/\beq\(/g, 'keq(').replace(/\bne\(/g, 'kne(');

export const SCALERS_ADV = {
  scalers: { scale2k: scalekSource(2), scale3k: scalekSource(3), scale4k: scalekSource(4), advinterp2x: ADVINTERP2X, advinterp3x: ADVINTERP3X, mmpxadv: MMPXADV },
  ids: { scale2k: 50, scale3k: 51, scale4k: 52, advinterp2x: 53, advinterp3x: 54, mmpxadv: 55 },
  anyScale: [],
  out: { scale3k: 3, scale4k: 4, advinterp3x: 3 },
};
