// The game's settings of the pipe, kept without ever asking the graphics card
// (a question waits for everything before it, which stops the picture). The
// calls that change them are noted as they pass by.
const CALLS = { viewport: 0, scissor: 0, blendFunc: "blendFuncSeparate", blendFuncSeparate: 0, blendEquation: "blendEquationSeparate", blendEquationSeparate: 0, cullFace: 0, frontFace: 0, depthMask: 0, depthFunc: 0, colorMask: 0, clearColor: 0, polygonOffset: 0, activeTexture: 0 };
export function watch(gl, first, own) {
  if (gl.watched_) return gl.watched_;
  const g = (k) => gl.getParameter(k), SWITCHES = [gl.BLEND, gl.CULL_FACE, gl.DEPTH_TEST, gl.SCISSOR_TEST, gl.POLYGON_OFFSET_FILL, gl.SAMPLE_ALPHA_TO_COVERAGE],
    UNPACK = [gl.UNPACK_ALIGNMENT, gl.UNPACK_FLIP_Y_WEBGL, gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, gl.UNPACK_COLORSPACE_CONVERSION_WEBGL];
  // The state as it is now. Calls with numbers: a list each, which is written over and never replaced.
  const on = SWITCHES.map((k) => gl.isEnabled(k)), store = UNPACK.map(g),
    SET = { viewport: [...g(gl.VIEWPORT)], scissor: [...g(gl.SCISSOR_BOX)], blendFuncSeparate: [g(gl.BLEND_SRC_RGB), g(gl.BLEND_DST_RGB), g(gl.BLEND_SRC_ALPHA), g(gl.BLEND_DST_ALPHA)], blendEquationSeparate: [g(gl.BLEND_EQUATION_RGB), g(gl.BLEND_EQUATION_ALPHA)], cullFace: [g(gl.CULL_FACE_MODE)], frontFace: [g(gl.FRONT_FACE)], depthMask: [g(gl.DEPTH_WRITEMASK)], depthFunc: [g(gl.DEPTH_FUNC)], colorMask: [...g(gl.COLOR_WRITEMASK)], clearColor: [...g(gl.COLOR_CLEAR_VALUE)], polygonOffset: [g(gl.POLYGON_OFFSET_FACTOR), g(gl.POLYGON_OFFSET_UNITS)], activeTexture: [g(gl.ACTIVE_TEXTURE)] },
    names = Object.keys(SET), set = Object.values(SET);
  const note = (name, f) => { const go = gl[name].bind(gl); gl[name] = (a, b, c, d) => { f(a, b, c, d); go(a, b, c, d); }; };
  const turn = (to) => (k) => { const i = SWITCHES.indexOf(k); if (i >= 0) on[i] = to; };
  note("enable", turn(true)); note("disable", turn(false)); note("pixelStorei", (k, v) => { const i = UNPACK.indexOf(k); if (i >= 0) store[i] = v; });
  for (const [name, as] of Object.entries(CALLS)) {
    const v = SET[as || name], n = v.length;
    note(name, as === "blendFuncSeparate" ? (a, b) => { v[0] = v[2] = a; v[1] = v[3] = b; } : as ? (a) => { v[0] = v[1] = a; } : (a, b, c, d) => { v[0] = a; if (n > 1) v[1] = b; if (n > 2) { v[2] = c; v[3] = d; } });
  }
  // What is bound the page itself knows; these questions cost nothing.
  const BOUND = [["bindVertexArray", gl.VERTEX_ARRAY_BINDING], ["useProgram", gl.CURRENT_PROGRAM], ["bindBuffer", gl.ARRAY_BUFFER_BINDING, gl.ARRAY_BUFFER], ["bindBuffer", gl.UNIFORM_BUFFER_BINDING, gl.UNIFORM_BUFFER], ["bindBuffer", gl.PIXEL_PACK_BUFFER_BINDING, gl.PIXEL_PACK_BUFFER], ["bindRenderbuffer", gl.RENDERBUFFER_BINDING, gl.RENDERBUFFER], ["bindFramebuffer", gl.DRAW_FRAMEBUFFER_BINDING, gl.DRAW_FRAMEBUFFER], ["bindFramebuffer", gl.READ_FRAMEBUFFER_BINDING, gl.READ_FRAMEBUFFER]];
  // Which samplers she has set since the last time, one bit for each unit of hers.
  let samplers = -1; const sampler = gl.bindSampler.bind(gl);
  gl.bindSampler = (at, s) => { if (s && at >= first) samplers |= 1 << (at - first); sampler(at, s); };
  const blank = () => ({ on: [], store: [], set: set.map(() => []), bound: [] }), copy = (from, to) => { for (let i = 0; i < from.length; i++) to[i] = from[i]; };
  return (gl.watched_ = {
    /** Into `s`, which can be used again and again, or a new one. */
    keep(s = blank()) { copy(on, s.on); copy(store, s.store); for (let i = 0; i < set.length; i++) copy(set[i], s.set[i]); for (let i = 0; i < BOUND.length; i++) s.bound[i] = g(BOUND[i][1]); return s; },
    blank,
    back(s) {
      for (let i = 0; i < on.length; i++) if (on[i] !== s.on[i]) s.on[i] ? gl.enable(SWITCHES[i]) : gl.disable(SWITCHES[i]);
      for (let i = 0; i < store.length; i++) if (store[i] !== s.store[i]) gl.pixelStorei(UNPACK[i], s.store[i]);
      for (let i = 0; i < BOUND.length; i++) { const [f, , to] = BOUND[i]; to ? gl[f](to, s.bound[i]) : gl[f](s.bound[i]); }
      for (let i = 0; i < own; i++) if (samplers & (1 << i)) sampler(first + i, null);
      samplers = 0;
      for (let k = 0; k < set.length; k++) { const v = s.set[k]; for (let i = 0; i < v.length; i++) if (v[i] !== set[k][i]) { gl[names[k]](v[0], v[1], v[2], v[3]); break; } }
    },
  });
}
