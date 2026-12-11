// FSR 1 (FidelityFX Super Resolution 1.0) as a scaler of the 320x200 picture, for any scale: the pass of fsr-body.js, which the screen effect shares.
//
// The pixel of the result is placed as in fsr-shader.js (its middle at (r + 0.5) / K of a picture pixel), worked out in whole numbers: at 3x some land exactly on the
// middle of a picture pixel, where the four pixels the result is kept within would otherwise depend on how the card rounds a division.
//
// Copyright (c) 2021 Advanced Micro Devices, Inc. All rights reserved.
// Copyright (c) 2021 atyuwen.
// The MIT licence, in full at the head of fsr-shader.js.

import { FSR_BODY } from './fsr-body.js';

const FSR = `
vec3 fsrTex(vec2 q) {
  return P(q.x, q.y).xyz / 255.0;
}
${FSR_BODY}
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
  return vec4(floor(fsrAt(vec2(x, y), at) * 255.0 + 0.5), 255.0);
}
`;

export const SCALERS_FSR = { scalers: { fsr: FSR }, ids: { fsr: 75 }, anyScale: ['fsr'] };
