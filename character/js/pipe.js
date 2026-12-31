// The game's settings of the pipe, kept without ever asking the graphics card
// (a question waits for everything before it, which stops the picture). The
// calls that change them are noted as they pass by.
const CALLS = { viewport: 0, scissor: 0, blendFunc: "blendFuncSeparate", blendFuncSeparate: 0, blendEquation: "blendEquationSeparate", blendEquationSeparate: 0, cullFace: 0, frontFace: 0, depthMask: 0, depthFunc: 0, colorMask: 0, clearColor: 0, polygonOffset: 0, activeTexture: 0 };
export function watch(gl, first, own) {
  if (gl.watched_) return gl.watched_;
  const on = new Map(), set = new Map(), store = new Map(), g = (k) => gl.getParameter(k), real = {};
  for (const k of [gl.BLEND, gl.CULL_FACE, gl.DEPTH_TEST, gl.SCISSOR_TEST, gl.POLYGON_OFFSET_FILL, gl.SAMPLE_ALPHA_TO_COVERAGE]) on.set(k, gl.isEnabled(k));
  for (const k of [gl.UNPACK_ALIGNMENT, gl.UNPACK_FLIP_Y_WEBGL, gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, gl.UNPACK_COLORSPACE_CONVERSION_WEBGL]) store.set(k, g(k));
  for (const [k, v] of Object.entries({ viewport: [...g(gl.VIEWPORT)], scissor: [...g(gl.SCISSOR_BOX)], blendFuncSeparate: [g(gl.BLEND_SRC_RGB), g(gl.BLEND_DST_RGB), g(gl.BLEND_SRC_ALPHA), g(gl.BLEND_DST_ALPHA)], blendEquationSeparate: [g(gl.BLEND_EQUATION_RGB), g(gl.BLEND_EQUATION_ALPHA)], cullFace: [g(gl.CULL_FACE_MODE)], frontFace: [g(gl.FRONT_FACE)], depthMask: [g(gl.DEPTH_WRITEMASK)], depthFunc: [g(gl.DEPTH_FUNC)], colorMask: g(gl.COLOR_WRITEMASK), clearColor: [...g(gl.COLOR_CLEAR_VALUE)], polygonOffset: [g(gl.POLYGON_OFFSET_FACTOR), g(gl.POLYGON_OFFSET_UNITS)], activeTexture: [g(gl.ACTIVE_TEXTURE)] })) set.set(k, v);
  const note = (name, f) => { real[name] = gl[name].bind(gl); gl[name] = (...a) => { f(a); real[name](...a); }; };
  note("enable", ([k]) => on.has(k) && on.set(k, true)); note("disable", ([k]) => on.has(k) && on.set(k, false)); note("pixelStorei", ([k, v]) => store.has(k) && store.set(k, v));
  for (const [name, as] of Object.entries(CALLS)) note(name, as === "blendFuncSeparate" ? (a) => set.set(as, [a[0], a[1], a[0], a[1]]) : as ? (a) => set.set(as, [a[0], a[0]]) : (a) => set.set(name, a));
  // What is bound the page itself knows; these questions cost nothing.
  const BOUND = [["bindVertexArray", gl.VERTEX_ARRAY_BINDING], ["useProgram", gl.CURRENT_PROGRAM], ["bindBuffer", gl.ARRAY_BUFFER_BINDING, gl.ARRAY_BUFFER], ["bindBuffer", gl.UNIFORM_BUFFER_BINDING, gl.UNIFORM_BUFFER], ["bindBuffer", gl.PIXEL_PACK_BUFFER_BINDING, gl.PIXEL_PACK_BUFFER], ["bindRenderbuffer", gl.RENDERBUFFER_BINDING, gl.RENDERBUFFER], ["bindFramebuffer", gl.DRAW_FRAMEBUFFER_BINDING, gl.DRAW_FRAMEBUFFER], ["bindFramebuffer", gl.READ_FRAMEBUFFER_BINDING, gl.READ_FRAMEBUFFER]];
  return (gl.watched_ = {
    keep: () => ({ on: new Map(on), set: new Map(set), store: new Map(store), bound: BOUND.map(([, k]) => g(k)) }),
    back(s) {
      for (const [k, v] of s.on) if (on.get(k) !== v) v ? gl.enable(k) : gl.disable(k);
      for (const [k, v] of s.store) if (store.get(k) !== v) gl.pixelStorei(k, v);
      BOUND.forEach(([f, , to], i) => (to ? gl[f](to, s.bound[i]) : gl[f](s.bound[i])));
      for (let i = 0; i < own; i++) gl.bindSampler(first + i, null);
      for (const [k, v] of s.set) if (set.get(k).some((x, i) => x !== v[i])) gl[k](...v);
    },
  });
}
