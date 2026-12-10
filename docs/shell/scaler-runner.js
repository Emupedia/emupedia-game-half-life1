// Runs the pixel-art scalers (scaler-shaders.js, scaler-passes.js) in a WebGL context: their programs, the textures of their runs, the tables of the cases of hq and lq,
// the passes of the scalers that have several and the further runs of those that make 2x.  Used by the GL renderers of the 320x200 picture (gl-renderer.js) and by the
// display of a game that draws its own canvas (display.js), with a picture of any size.  The caller binds the geometry the programs draw: attribute 0, one triangle over
// the whole target.

import { LQ_TABLES } from './lq-table.js';
import { glslFragment, ANY_SCALE, HQ_TABLE_OF, OPTION_SCALERS, optionVectors } from './scaler-shaders.js';
import { passDefinition, passNameFor, levelName, glslPass, levelsFor, scalesOf } from './scaler-passes.js';
import { HQ2X_TABLE } from './hq2x-table.js';
import { HQ3X_TABLE, HQ4X_TABLE } from './hqx-table.js';

export const VERT_ES1 = 'attribute vec2 aPos;\nvoid main() { gl_Position = vec4(aPos, 0.0, 1.0); }\n';
export const VERT_ES3 = '#version 300 es\nin vec2 aPos;\nvoid main() { gl_Position = vec4(aPos, 0.0, 1.0); }\n';

/** The runner of a context (es3: WebGL 2). */
export function createScalerRunner(gl, es3) {
  // ---- programs ----
  function compile(type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const msg = gl.getShaderInfoLog(sh);
      gl.deleteShader(sh);
      throw new Error(`shader: ${msg}`);
    }
    return sh;
  }
  function program(fragSrc) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, es3 ? VERT_ES3 : VERT_ES1));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fragSrc));
    gl.bindAttribLocation(p, 0, 'aPos');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`program: ${gl.getProgramInfoLog(p)}`);
    const u = {};
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
      const name = gl.getActiveUniform(p, i).name;
      u[name] = gl.getUniformLocation(p, name);
    }
    return { p, u };
  }

  const scalerPrograms = new Map();                           // scaler name (and the factor, for those that are told it) -> program, made when first used
  const scalerProgram = (name, K) => {
    const key = ANY_SCALE.has(name) ? `${name}@${K}` : name;
    let sp = scalerPrograms.get(key);
    if (!sp) { sp = program(glslFragment(name, es3, K)); scalerPrograms.set(key, sp); }
    return sp;
  };

  // ---- textures ----
  function makeTex(w, h, linear = false) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    if (es3) gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const f = linear ? gl.LINEAR : gl.NEAREST;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
    return { t, w, h, linear };
  }
  // textures that a pass of a scaler can draw floats into (a pass with `float: true` in scaler-passes.js, like the first two of ScaleFX)
  const floatTargets = es3
    ? !!gl.getExtension('EXT_color_buffer_float')
    : !!gl.getExtension('OES_texture_float') && !!gl.getExtension('WEBGL_color_buffer_float');
  function makeFloatTex(w, h) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    if (es3) gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, w, h);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.FLOAT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return { t, w, h, linear: false };
  }
  function setLinear(tex, linear) {
    if (tex.linear === linear) return;
    gl.bindTexture(gl.TEXTURE_2D, tex.t);
    const f = linear ? gl.LINEAR : gl.NEAREST;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
    tex.linear = linear;
  }
  function upload(tex, bytes, w = tex.w, h = tex.h) {
    gl.bindTexture(gl.TEXTURE_2D, tex.t);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
  }

  const scaledCache = new Map();
  function scaledTex(slot, w, h) {
    const key = `${slot}:${w}x${h}`;
    let t = scaledCache.get(key);
    if (!t) { t = makeTex(w, h); scaledCache.set(key, t); }
    return t;
  }
  const hqTex = {};                                            // the tables of the cases of hq2x, hq3x and hq4x (HQ_ROWS rows of 256 cases)
  for (const [n, rows, table] of [['hq2x', 8, HQ2X_TABLE], ['hq3x', 18, HQ3X_TABLE], ['hq4x', 32, HQ4X_TABLE], ...LQ_TABLES]) { hqTex[n] = makeTex(256, rows); upload(hqTex[n], table); }
  for (const [name, of] of Object.entries(HQ_TABLE_OF)) hqTex[name] = hqTex[of];          // (the Smart ones read the table of the plain ones)

  const fbo = gl.createFramebuffer();
  // a scaler of several passes (scaler-passes.js): every pass into a texture of its own, the last into the result of the slot; returns the result.
  // `level`: which run of the scaler on its own result this is (0 for the picture), `from` is what it reads
  const passPrograms = new Map(), passTextures = new Map();
  function runPasses(name, def, from, slot, level) {
    const outs = [], bw = from.w, bh = from.h;
    def.passes.forEach((ps, i) => {
      let target;
      if (i === def.passes.length - 1) {
        target = scaledTex(slot, bw * ps.out, bh * ps.out);
      } else {
        const key = `${slot}:${name}:${level}:${i}:${bw}x${bh}`;
        target = passTextures.get(key);
        if (!target) { target = ps.float ? makeFloatTex(bw * ps.out, bh * ps.out) : makeTex(bw * ps.out, bh * ps.out); passTextures.set(key, target); }
      }
      const pkey = `${name}:${i}:${bw}x${bh}`;
      let sp = passPrograms.get(pkey);
      if (!sp) { sp = program(glslPass(name, i, es3, bw, bh)); passPrograms.set(pkey, sp); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target.t, 0);
      gl.viewport(0, 0, target.w, target.h);
      gl.disable(gl.BLEND);
      gl.disable(gl.SCISSOR_TEST);
      gl.useProgram(sp.p);
      ps.inputs.forEach((ref, j) => {
        const tex = ref === 'src' ? from : outs[Number(ref.slice(1))];
        gl.activeTexture(gl.TEXTURE0 + j);
        gl.bindTexture(gl.TEXTURE_2D, tex.t);
        gl.uniform1i(sp.u[`uT${j}`], j);
      });
      gl.activeTexture(gl.TEXTURE0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      outs.push(target);
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return outs[outs.length - 1];
  }

  // The scaler `name` on `from` (the picture) for a result `scale` times as large (the first scale it can make when it is not given): one run of its
  // shader or, for 4x and 8x of the scalers that make 2x (see levelsFor), the same shader again on what it made before; returns the result.
  function runScaler(name, from, slot, scale = 0) {
    let cur = from;
    levelsFor(name, scale || scalesOf(name)[0]).forEach((K, level) => { cur = runLevel(name, cur, slot, level, K); });
    return cur;
  }
  function runLevel(name, from, slot, level, K) {
    const pname = passNameFor(name, K), def = passDefinition(pname);
    if (def) return runPasses(pname, def, from, slot, level);
    const sname = levelName(name, level);                              // (the second run of hq3x or hq4x doubles the pixels of the first)
    const to = scaledTex(slot, from.w * K, from.h * K);
    const sp = scalerProgram(sname, K);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, to.t, 0);
    gl.viewport(0, 0, to.w, to.h);
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    gl.useProgram(sp.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, from.t);
    gl.uniform1i(sp.u.uTex, 0);
    gl.uniform2f(sp.u.uSize, from.w, from.h);
    if (OPTION_SCALERS.has(sname)) { const [a, b] = optionVectors(sname); gl.uniform4f(sp.u.uOptA, ...a); gl.uniform4f(sp.u.uOptB, ...b); }
    if (hqTex[sname]) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, hqTex[sname].t);
      gl.uniform1i(sp.u.uHq, 1);
      gl.activeTexture(gl.TEXTURE0);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return to;
  }

  return {
    program, makeTex, makeFloatTex, setLinear, upload, runScaler, fbo, floatTargets,
    /** Can this context run the scaler (the ones with float passes need float render targets)? */
    supports(name) {
      const d = passDefinition(name);
      return !(d && d.passes.some((p) => p.float)) || floatTargets;
    },
    /** Lets go of the textures and programs made for sizes of before: the pictures of a canvas change size with the window. */
    reset() {
      for (const t of scaledCache.values()) gl.deleteTexture(t.t);
      for (const t of passTextures.values()) gl.deleteTexture(t.t);
      for (const sp of passPrograms.values()) gl.deleteProgram(sp.p);
      scaledCache.clear();
      passTextures.clear();
      passPrograms.clear();
    },
  };
}
