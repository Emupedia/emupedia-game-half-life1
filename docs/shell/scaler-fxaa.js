// FXAA as a scaler of the 320x200 picture, for any scale: libretro's shader (fxaa-body.js) run at the size of the result over the picture filtered bilinearly, so that
// the edges are smoothed at that size.  (libretro's preset runs it at the picture's own size and leaves the enlarging to the frontend.)
//
// Copyright (c) 2011 NVIDIA Corporation (the shader; its notice is in full in fxaa-body.js).

import { FXAA_BODY } from './fxaa-body.js';

const FXAA = `
vec3 fxaaTex(vec2 q) {
  vec2 pixel = q - vec2(0.5);
  vec2 lo = floor(pixel);
  vec2 t = pixel - lo;
  vec3 a = P(lo.x, lo.y).xyz;
  vec3 b = P(lo.x + 1.0, lo.y).xyz;
  vec3 c = P(lo.x, lo.y + 1.0).xyz;
  vec3 d = P(lo.x + 1.0, lo.y + 1.0).xyz;
  return mix(mix(a, b, t.x), mix(c, d, t.x), t.y) / 255.0;
}
${FXAA_BODY}
vec4 scale(float sx, float sy) {
  vec2 p = vec2((sx + 0.5) / K, (sy + 0.5) / K);
  return vec4(floor(clamp(fxaaAt(p), vec3(0.0), vec3(1.0)) * 255.0 + 0.5), 255.0);
}
`;

export const SCALERS_FXAA = { scalers: { fxaa: FXAA }, ids: { fxaa: 76 }, anyScale: ['fxaa'] };
