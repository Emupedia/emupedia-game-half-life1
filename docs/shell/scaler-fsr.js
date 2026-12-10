// FSR 1 (FidelityFX Super Resolution 1.0) as a scaler of the 320x200 picture, for any scale: the same single pass as fsr-shader.js (the display of a game that draws its
// own canvas), written in the dialect of scaler-shaders.js so that WebGL, WebGL 2 and WebGPU run it.  The code is the optimised single pass for phones by atyuwen
// (EASU, the enlargement, and RCAS, the sharpening, in one: https://atyuwen.github.io/posts/optimizing-fsr/, opt_fsr.fxh), which is based on AMD's ffx_fsr1.h
// (https://github.com/GPUOpen-Effects/FidelityFX-FSR).
//
// What differs from fsr-shader.js: the five filtered samples are mixed here from the twelve pixels of the kernel (a scaler reads whole pixels), and 1 / sqrt stands for
// inversesqrt, which WGSL spells another way.  The pixel of the result is placed as there (its middle at (r + 0.5) / K of a picture pixel), worked out in whole numbers:
// at 3x some land exactly on the middle of a picture pixel, where the four pixels the result is kept within would otherwise depend on how the card rounds a division.
//
// Copyright (c) 2021 Advanced Micro Devices, Inc. All rights reserved.
// Copyright (c) 2021 atyuwen.
// The MIT licence, in full at the head of fsr-shader.js.

const FSR = `
const float FSR_SHARP = 0.8705506;
const float FSR_LIMIT = 0.1875;
const float FSR_TINY = 0.000030517578125;
float fsrLuma(vec3 c) {
  return c.x * 0.5 + c.y;
}
vec4 fsrTap(vec2 off, vec2 dir, vec2 stretched, float lob, float clp, vec3 c) {
  vec2 v = vec2(off.x * dir.x + off.y * dir.y, off.y * dir.x - off.x * dir.y) * stretched;
  float d2 = min(dot(v, v), clp);
  float core = 0.4 * d2 - 1.0;
  float fall = lob * d2 - 1.0;
  float w = (1.5625 * core * core - 0.5625) * fall * fall;
  return vec4(c * w, w);
}
vec4 scale(float sx, float sy) {
  float nx = 2.0 * sx + 1.0 - K;
  float ny = 2.0 * sy + 1.0 - K;
  float x = 0.0;
  float y = 0.0;
  if (nx < 0.0) {
    x = -1.0;
  }
  if (ny < 0.0) {
    y = -1.0;
  }
  vec2 at = vec2((nx - 2.0 * K * x) / (2.0 * K), (ny - 2.0 * K * y) / (2.0 * K));
  vec3 b0 = P(x, y - 1.0).xyz / 255.0;
  vec3 b1 = P(x + 1.0, y - 1.0).xyz / 255.0;
  vec3 e0 = P(x - 1.0, y).xyz / 255.0;
  vec3 f0 = P(x, y).xyz / 255.0;
  vec3 g0 = P(x + 1.0, y).xyz / 255.0;
  vec3 h0 = P(x + 2.0, y).xyz / 255.0;
  vec3 i0 = P(x - 1.0, y + 1.0).xyz / 255.0;
  vec3 j0 = P(x, y + 1.0).xyz / 255.0;
  vec3 k0 = P(x + 1.0, y + 1.0).xyz / 255.0;
  vec3 l0 = P(x + 2.0, y + 1.0).xyz / 255.0;
  vec3 n0 = P(x, y + 2.0).xyz / 255.0;
  vec3 o0 = P(x + 1.0, y + 2.0).xyz / 255.0;
  vec3 sA = mix(mix(b0, b1, at.x), mix(f0, g0, at.x), at.y);
  vec3 sB = mix(mix(e0, f0, at.x), mix(i0, j0, at.x), at.y);
  vec3 sC = mix(mix(f0, g0, at.x), mix(j0, k0, at.x), at.y);
  vec3 sD = mix(mix(g0, h0, at.x), mix(k0, l0, at.x), at.y);
  vec3 sE = mix(mix(j0, k0, at.x), mix(n0, o0, at.x), at.y);
  vec3 mn4 = min(min(sA, sB), min(sD, sE));
  vec3 mx4 = max(max(sA, sB), max(sD, sE));
  vec3 hitMin = mn4 / max(4.0 * mx4, vec3(FSR_TINY));
  vec3 hitMax = (vec3(1.0) - mx4) / min(4.0 * mn4 - vec3(4.0), vec3(-FSR_TINY));
  vec3 lobes = max(-hitMin, hitMax);
  float lobe = max(-FSR_LIMIT, min(max(lobes.x, max(lobes.y, lobes.z)), 0.0)) * FSR_SHARP;
  float rcpL = 1.0 / (4.0 * lobe + 1.0);
  vec3 ring = lobe * (sA + sB + sD + sE) * rcpL;
  vec3 low = min(min(f0, g0), min(j0, k0));
  vec3 high = max(max(f0, g0), max(j0, k0));
  float lA = fsrLuma(sA);
  float lB = fsrLuma(sB);
  float lC = fsrLuma(sC);
  float lD = fsrLuma(sD);
  float lE = fsrLuma(sE);
  vec2 dir = vec2(lD - lB, lE - lA);
  float lenX = clamp(abs(dir.x) / max(max(abs(lD - lC), abs(lC - lB)), FSR_TINY), 0.0, 1.0);
  float lenY = clamp(abs(dir.y) / max(max(abs(lE - lC), abs(lC - lA)), FSR_TINY), 0.0, 1.0);
  float edge = lenX * lenX + lenY * lenY;
  float dirR = dot(dir, dir);
  if (dirR < 0.015625) {
    return vec4(floor(clamp(ring + sC * rcpL, low, high) * 255.0 + 0.5), 255.0);
  }
  vec2 d = dir * (1.0 / sqrt(dirR));
  float long1 = edge * 0.5;
  float long2 = long1 * long1;
  float stretch = dot(d, d) / max(abs(d.x), abs(d.y));
  vec2 stretched = vec2(1.0 + (stretch - 1.0) * long2, 1.0 - 0.5 * long2);
  float lob = 0.5 + (0.21 - 0.5) * long2;
  float clp = 1.0 / lob;
  vec4 sum = fsrTap(vec2(0.0, -1.0) - at, d, stretched, lob, clp, b0);
  sum += fsrTap(vec2(1.0, -1.0) - at, d, stretched, lob, clp, b1);
  sum += fsrTap(vec2(-1.0, 0.0) - at, d, stretched, lob, clp, e0);
  sum += fsrTap(vec2(0.0, 0.0) - at, d, stretched, lob, clp, f0);
  sum += fsrTap(vec2(1.0, 0.0) - at, d, stretched, lob, clp, g0);
  sum += fsrTap(vec2(2.0, 0.0) - at, d, stretched, lob, clp, h0);
  sum += fsrTap(vec2(-1.0, 1.0) - at, d, stretched, lob, clp, i0);
  sum += fsrTap(vec2(0.0, 1.0) - at, d, stretched, lob, clp, j0);
  sum += fsrTap(vec2(1.0, 1.0) - at, d, stretched, lob, clp, k0);
  sum += fsrTap(vec2(2.0, 1.0) - at, d, stretched, lob, clp, l0);
  sum += fsrTap(vec2(0.0, 2.0) - at, d, stretched, lob, clp, n0);
  sum += fsrTap(vec2(1.0, 2.0) - at, d, stretched, lob, clp, o0);
  return vec4(floor(clamp(ring + sum.xyz / sum.w * rcpL, low, high) * 255.0 + 0.5), 255.0);
}
`;

export const SCALERS_FSR = { scalers: { fsr: FSR }, ids: { fsr: 75 }, anyScale: ['fsr'] };
