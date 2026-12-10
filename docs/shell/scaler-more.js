// Scale2xSFX, Scale3xSFX, EPX B and EPX C as shaders of EmuShell's dialect (see the top of scaler-shaders.js).
//
//   scale2xsfx, scale3xsfx  Scale2xSFX and Scale3xSFX, Sp00kyFox, 2015 ("Scale2SFX improves upon the original Scale2x (aka EPX) by avoiding the occurence of artifacts"; the 3x one also
//                           smooths 45 degree edges).  From libretro's glsl-shaders, scalenx/shaders/scale2xSFX.glsl and scale3xSFX.glsl.  The files state no licence; they are taken at the
//                           user's wish all the same, and the licence status is recorded in native/scalers/NOTICE.md.
//   epxb, epxc              "SNES9x's EPX (variant B)" and "(variant C)", modified by Hawkynt to support thresholds, as PixelFilterJS (Dael, MIT) has them in js/filters/epxb.js and epxc.js
//                           (exact equality here: its threshold switch off).  Snes9x's own licence is for non-commercial use; recorded in NOTICE.md likewise.
//
// The SFX ones compare in YUV with the thresholds 48, 7 and 6 of 255 (hqx's) and mix with 0.5 * (a + b) of the colours as they are; the originals' J, K, L, M are nJ, nK, nL, nM here (K is
// the factor).  EPX B and C compare whole colours and mix with the integer means of PixelFilterJS (floor).
const SFX = `
vec3 yuv(vec3 c) {
  return vec3(dot(c, vec3(0.299, 0.587, 0.114)), dot(c, vec3(-0.168736, -0.331264, 0.5)), dot(c, vec3(0.5, -0.418688, -0.081312)));
}
bool eqy(vec3 a, vec3 b) {
  vec3 d = abs(a - b);
  return d.x <= 48.0 / 255.0 && d.y <= 7.0 / 255.0 && d.z <= 6.0 / 255.0;
}
vec4 sfxOut(vec3 c) { return vec4(floor(clamp(c, vec3(0.0), vec3(1.0)) * 255.0 + 0.5), P(0.0, 0.0).a); }
`;

const SCALE2XSFX = `${SFX}
vec4 scale(float sx, float sy) {
  vec3 b = P(0.0, -1.0).rgb / 255.0;
  vec3 d = P(-1.0, 0.0).rgb / 255.0;
  vec3 e = P(0.0, 0.0).rgb / 255.0;
  vec3 f = P(1.0, 0.0).rgb / 255.0;
  vec3 h = P(0.0, 1.0).rgb / 255.0;
  vec3 B = yuv(b);
  vec3 D = yuv(d);
  vec3 E = yuv(e);
  vec3 F = yuv(f);
  vec3 H = yuv(h);
  vec3 A = yuv(P(-1.0, -1.0).rgb / 255.0);
  vec3 C = yuv(P(1.0, -1.0).rgb / 255.0);
  vec3 G = yuv(P(-1.0, 1.0).rgb / 255.0);
  vec3 I = yuv(P(1.0, 1.0).rgb / 255.0);
  vec3 nJ = yuv(P(0.0, -2.0).rgb / 255.0);
  vec3 nK = yuv(P(-2.0, 0.0).rgb / 255.0);
  vec3 nL = yuv(P(2.0, 0.0).rgb / 255.0);
  vec3 nM = yuv(P(0.0, 2.0).rgb / 255.0);
  bool par0 = !eqy(B, F) && !eqy(D, H);
  bool par1 = !eqy(B, D) && !eqy(F, H);
  bool AE = eqy(A, E);
  bool CE = eqy(C, E);
  bool EG = eqy(E, G);
  bool EI = eqy(E, I);
  bool art0 = CE || EG;
  bool art1 = AE || EI;
  vec3 r = e;
  if (sy < 0.5) {
    if (sx < 0.5) {
      if (eqy(B, D) && par0 && (!AE || art0 || eqy(A, nJ) || eqy(A, nK))) { r = 0.5 * (b + d); }
    } else {
      if (eqy(B, F) && par1 && (!CE || art1 || eqy(C, nJ) || eqy(C, nL))) { r = 0.5 * (b + f); }
    }
  } else {
    if (sx < 0.5) {
      if (eqy(D, H) && par1 && (!EG || art1 || eqy(G, nK) || eqy(G, nM))) { r = 0.5 * (h + d); }
    } else {
      if (eqy(F, H) && par0 && (!EI || art0 || eqy(I, nL) || eqy(I, nM))) { r = 0.5 * (h + f); }
    }
  }
  return sfxOut(r);
}
`;

const SCALE3XSFX = `${SFX}
vec4 scale(float sx, float sy) {
  vec3 b = P(0.0, -1.0).rgb / 255.0;
  vec3 d = P(-1.0, 0.0).rgb / 255.0;
  vec3 e = P(0.0, 0.0).rgb / 255.0;
  vec3 f = P(1.0, 0.0).rgb / 255.0;
  vec3 h = P(0.0, 1.0).rgb / 255.0;
  vec3 B = yuv(b);
  vec3 D = yuv(d);
  vec3 E = yuv(e);
  vec3 F = yuv(f);
  vec3 H = yuv(h);
  vec3 A = yuv(P(-1.0, -1.0).rgb / 255.0);
  vec3 C = yuv(P(1.0, -1.0).rgb / 255.0);
  vec3 G = yuv(P(-1.0, 1.0).rgb / 255.0);
  vec3 I = yuv(P(1.0, 1.0).rgb / 255.0);
  vec3 nJ = yuv(P(0.0, -2.0).rgb / 255.0);
  vec3 nK = yuv(P(-2.0, 0.0).rgb / 255.0);
  vec3 nL = yuv(P(2.0, 0.0).rgb / 255.0);
  vec3 nM = yuv(P(0.0, 2.0).rgb / 255.0);
  bool AE = eqy(A, E);
  bool AJ = eqy(A, nJ);
  bool AK = eqy(A, nK);
  bool BD = eqy(B, D);
  bool BF = eqy(B, F);
  bool CE = eqy(C, E);
  bool CJ = eqy(C, nJ);
  bool CL = eqy(C, nL);
  bool DH = eqy(D, H);
  bool EG = eqy(E, G);
  bool EI = eqy(E, I);
  bool FH = eqy(F, H);
  bool GK = eqy(G, nK);
  bool GM = eqy(G, nM);
  bool IL = eqy(I, nL);
  bool IM = eqy(I, nM);
  bool par0 = !(BF || DH);
  bool par1 = !(BD || FH);
  bool dia0 = AE || EI;
  bool dia1 = CE || EG;
  bool art0 = BD && par0 && (!AE || dia1 || AJ || AK);
  bool art2 = BF && par1 && (!CE || dia0 || CJ || CL);
  bool art6 = DH && par1 && (!EG || dia0 || GK || GM);
  bool art8 = FH && par0 && (!EI || dia1 || IL || IM);
  vec3 r = e;
  if (sy < 0.5) {
    if (sx < 0.5) {
      if (art0 || (BD && ((CE && !CJ && !AE) || (EG && !AE && !GK)))) { r = 0.5 * (b + d); }
    } else if (sx < 1.5) {
      if ((art0 && !CE) || (art2 && !AE)) { r = b; }
    } else {
      if (art2 || (BF && ((AE && !AJ && !CE) || (EI && !CE && !IL)))) { r = 0.5 * (b + f); }
    }
  } else if (sy < 1.5) {
    if (sx < 0.5) {
      if ((art0 && !EG) || (art6 && !AE)) { r = d; }
    } else if (sx > 1.5) {
      if ((art8 && !CE) || (art2 && !EI)) { r = f; }
    }
  } else {
    if (sx < 0.5) {
      if (art6 || (DH && ((AE && !AK && !EG) || (EI && !EG && !IM)))) { r = 0.5 * (h + d); }
    } else if (sx < 1.5) {
      if ((art8 && !EG) || (art6 && !EI)) { r = h; }
    } else {
      if (art8 || (FH && ((CE && !CL && !EI) || (EG && !EI && !GM)))) { r = 0.5 * (h + f); }
    }
  }
  return sfxOut(r);
}
`;

const EPX_MIX = `
vec4 ip2(vec4 a, vec4 b) { return floor((a + b) / 2.0); }
vec4 ip3(vec4 a, vec4 b, vec4 c) { return floor((a + b + c) / 3.0); }
vec4 ipq(vec4 a, vec4 b, float qa, float qb) { return floor((a * qa + b * qb) / (qa + qb)); }
`;

const EPXB = `${EPX_MIX}
vec4 scale(float sx, float sy) {
  vec4 c0 = P(-1.0, -1.0);
  vec4 c1 = P(0.0, -1.0);
  vec4 c2 = P(1.0, -1.0);
  vec4 c3 = P(-1.0, 0.0);
  vec4 c4 = P(0.0, 0.0);
  vec4 c5 = P(1.0, 0.0);
  vec4 c6 = P(-1.0, 1.0);
  vec4 c7 = P(0.0, 1.0);
  vec4 c8 = P(1.0, 1.0);
  vec4 p = c4;
  if (ne(c3, c5) && ne(c1, c7) && (eq(c4, c3) || eq(c4, c7) || eq(c4, c5) || eq(c4, c1) || ((ne(c0, c8) || eq(c4, c6) || eq(c4, c2)) && (ne(c6, c2) || eq(c4, c0) || eq(c4, c8))))) {
    if (sy < 0.5) {
      if (sx < 0.5) {
        if (eq(c1, c3) && (ne(c4, c0) || ne(c4, c8) || ne(c1, c2) || ne(c3, c6))) { p = ip2(c1, c3); }
      } else {
        if (eq(c5, c1) && (ne(c4, c2) || ne(c4, c6) || ne(c5, c8) || ne(c1, c0))) { p = ip2(c5, c1); }
      }
    } else {
      if (sx < 0.5) {
        if (eq(c3, c7) && (ne(c4, c6) || ne(c4, c2) || ne(c3, c0) || ne(c7, c8))) { p = ip2(c3, c7); }
      } else {
        if (eq(c7, c5) && (ne(c4, c8) || ne(c4, c0) || ne(c7, c6) || ne(c5, c2))) { p = ip2(c7, c5); }
      }
    }
  }
  return p;
}
`;

const EPXC = `${EPX_MIX}
vec4 scale(float sx, float sy) {
  vec4 c0 = P(-1.0, -1.0);
  vec4 c1 = P(0.0, -1.0);
  vec4 c2 = P(1.0, -1.0);
  vec4 c3 = P(-1.0, 0.0);
  vec4 c4 = P(0.0, 0.0);
  vec4 c5 = P(1.0, 0.0);
  vec4 c6 = P(-1.0, 1.0);
  vec4 c7 = P(0.0, 1.0);
  vec4 c8 = P(1.0, 1.0);
  vec4 p1 = c4;
  vec4 p2 = c4;
  vec4 p3 = c4;
  vec4 p4 = c4;
  if (ne(c3, c5) && ne(c7, c1)) {
    bool neq40 = ne(c4, c0);
    bool neq41 = ne(c4, c1);
    bool neq42 = ne(c4, c2);
    bool neq43 = ne(c4, c3);
    bool neq45 = ne(c4, c5);
    bool neq46 = ne(c4, c6);
    bool neq47 = ne(c4, c7);
    bool neq48 = ne(c4, c8);
    bool eq13 = eq(c1, c3) && (neq40 || neq48 || ne(c1, c2) || ne(c3, c6));
    bool eq37 = eq(c3, c7) && (neq46 || neq42 || ne(c3, c0) || ne(c7, c8));
    bool eq75 = eq(c7, c5) && (neq48 || neq40 || ne(c7, c6) || ne(c5, c2));
    bool eq51 = eq(c5, c1) && (neq42 || neq46 || ne(c5, c8) || ne(c1, c0));
    if (eq13) { p1 = ip2(c1, c3); }
    if (eq51) { p2 = ip2(c5, c1); }
    if (eq37) { p3 = ip2(c3, c7); }
    if (eq75) { p4 = ip2(c7, c5); }
    if (!neq40 || !neq41 || !neq42 || !neq43 || !neq45 || !neq46 || !neq47 || !neq48) {
      vec4 c3A = c4;
      if ((eq13 && neq46) && (eq37 && neq40)) { c3A = ip3(c3, c1, c7); } else if (eq13 && neq46) { c3A = ip2(c3, c1); } else if (eq37 && neq40) { c3A = ip2(c3, c7); }
      vec4 c7B = c4;
      if ((eq37 && neq48) && (eq75 && neq46)) { c7B = ip3(c7, c3, c5); } else if (eq37 && neq48) { c7B = ip2(c7, c3); } else if (eq75 && neq46) { c7B = ip2(c7, c5); }
      vec4 c5C = c4;
      if ((eq75 && neq42) && (eq51 && neq48)) { c5C = ip3(c5, c1, c7); } else if (eq75 && neq42) { c5C = ip2(c5, c7); } else if (eq51 && neq48) { c5C = ip2(c5, c1); }
      vec4 c1D = c4;
      if ((eq51 && neq40) && (eq13 && neq42)) { c1D = ip3(c1, c3, c5); } else if (eq51 && neq40) { c1D = ip2(c1, c5); } else if (eq13 && neq42) { c1D = ip2(c1, c3); }
      p1 = floor((p1 * 5.0 + c1D + c3A + c4) / 8.0);
      p2 = floor((p2 * 5.0 + c7B + c5C + c4) / 8.0);
      p3 = floor((p3 * 5.0 + c3A + c7B + c4) / 8.0);
      p4 = floor((p4 * 5.0 + c5C + c1D + c4) / 8.0);
    } else {
      p1 = ipq(c4, p1, 3.0, 1.0);
      p2 = ipq(c4, p2, 3.0, 1.0);
      p3 = ipq(c4, p3, 3.0, 1.0);
      p4 = ipq(c4, p4, 3.0, 1.0);
    }
  }
  if (sy < 0.5) {
    if (sx < 0.5) { return p1; }
    return p2;
  }
  if (sx < 0.5) { return p3; }
  return p4;
}
`;

export const SCALERS_MORE = {
  scalers: { scale2xsfx: SCALE2XSFX, scale3xsfx: SCALE3XSFX, epxb: EPXB, epxc: EPXC },
  ids: { scale2xsfx: 66, scale3xsfx: 67, epxb: 68, epxc: 69 },
  out: { scale3xsfx: 3 },
};
