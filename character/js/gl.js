// Small WebGL2 helpers.
export const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler3D;
precision highp sampler2DArray;
#define NONE
uniform int none; // always 0: a loop up to 27+none is not written out 27 times over, so the program is built in half the time
float sq(float x){return x*x;}
`;
/** For a game that draws her in its own picture: which programs to leave out, what to add to a material, where the camera block is bound. */
export const settings = { light: false, soon: false, early: false, later: null, edit: null, block: 7, unit: 0, pause: (promise) => promise, breath: async () => {}, easy: async () => {} }; // easy: a breath, but only once this picture's share of the time is used up
const waiting = new Map(), early = new Map(), text_ = (s) => s.replace(/\s+/g, " ").slice(-60);
/** Starts building a program. Many build side by side; call ready() before use. */
export function program(gl, vertex, fragment, defines = "", u = {}) {
  const wait = settings.light && defines.includes("#define FULL"); // not needed yet, perhaps never. soon: but start with it, so that it is built beside the others
  if (wait && !settings.soon) { settings.later?.push(() => program(gl, vertex, fragment, defines, u)); return u; }
  if (settings.edit && !wait && !defines.includes("#define MASK")) fragment = settings.edit(fragment);
  const key = defines + vertex + fragment, done = early.get(key);
  if (done && !settings.early) { early.delete(key); if (wait) settings.later.push(() => waiting.set(done.u, done.list)); else waiting.set(done.u, done.list); return done.u; }
  const p = gl.createProgram(), list = []; u.program = p;
  for (const [kind, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const s = gl.createShader(kind);
    gl.shaderSource(s, HEAD + defines + text);
    gl.compileShader(s);
    gl.attachShader(p, s);
    list.push([s, HEAD + defines + text]);
  }
  gl.linkProgram(p);
  if (settings.early) early.set(key, { u, list }); else if (wait) settings.later.push(() => waiting.set(u, list)); else waiting.set(u, list);
  settings.made?.push([p, defines, fragment.slice(-60), u]);
  return u;
}
export async function ready(gl) {
  const quick = gl.getExtension("KHR_parallel_shader_compile");
  if (quick) while ([...waiting.keys()].some((u) => !gl.getProgramParameter(u.program, quick.COMPLETION_STATUS_KHR))) await settings.pause(new Promise((r) => setTimeout(r, 15)));
  // First everything that has to be asked, then everything that is only told: a question waits for what was told before it.
  const told = []; for (const [u, list] of [...waiting]) { waiting.delete(u); told.push(inspect(gl, u, list)); await settings.easy(); }
  for (const tell of told) { tell(); await settings.easy(); }
}
/** Whether a program can be used at once. wait: stop until it can. */
export function made(gl, u, wait = true) {
  const list = waiting.get(u); if (!list) return true;
  const quick = gl.getExtension("KHR_parallel_shader_compile"); if (!wait && quick && !gl.getProgramParameter(u.program, quick.COMPLETION_STATUS_KHR)) return false;
  waiting.delete(u); inspect(gl, u, list)(); return true;
}
function inspect(gl, u, list) {
  const p = u.program;
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    let log = gl.getProgramInfoLog(p) || "";
    for (const [s, text] of list) {
      const l = gl.getShaderInfoLog(s);
      if (!l) continue;
      const lines = text.split("\n");
      log += "\n" + l + [...l.matchAll(/ERROR: 0:(\d+)/g)].slice(0, 6).map((m) => m[1] + ": " + (lines[m[1] - 1] || "").slice(0, 300)).join("\n");
    }
    throw new Error(log);
  }
  let unit = settings.unit; const samplers = [];
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
    const a = gl.getActiveUniform(p, i),
      name = a.name.replace(/\[0\]$/, "");
    if (name.includes(".")) continue;
    const at = gl.getUniformLocation(p, a.name);
    if (!at) continue;
    u[name] = at;
    if (SAMPLERS.has(a.type)) {
      const units = new Int32Array(a.size).map(() => unit++);
      samplers.push([at, units]);
      u["#" + name] = units[0];
    }
  }
  const block = gl.getUniformBlockIndex(p, "View");
  return () => { gl.useProgram(p); for (const [at, units] of samplers) gl.uniform1iv(at, units); if (block !== gl.INVALID_INDEX) gl.uniformBlockBinding(p, block, settings.block); };
}
const SAMPLERS = new Set([0x8b5e, 0x8b5f, 0x8b60, 0x8b62, 0x8dc1, 0x8dc4, 0x8dc5, 0x8dd2, 0x8dca]);
/** Bind a texture to a named sampler of a program. */
export function bind(gl, u, name, texture, target = gl.TEXTURE_2D, sampler = null) {
  const unit = u["#" + name];
  if (unit === undefined) return;
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(target, texture);
  gl.bindSampler(unit, sampler);
}
export function texture(gl, format, w, h, { levels = 1, min = gl.LINEAR, mag = gl.LINEAR, wrap = gl.CLAMP_TO_EDGE, depth = 0, target, aniso = 8 } = {}) {
  const t = gl.createTexture(),
    T = target || (depth ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D);
  gl.activeTexture(gl.TEXTURE0 + settings.unit);
  gl.bindTexture(T, t);
  if (depth) gl.texStorage3D(T, levels, format, w, h, depth);
  else gl.texStorage2D(T, levels, format, w, h);
  if (levels > 1 && aniso) { const e = gl.getExtension("EXT_texture_filter_anisotropic"); if (e) gl.texParameterf(T, e.TEXTURE_MAX_ANISOTROPY_EXT, aniso); }
  gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, min);
  gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, mag);
  gl.texParameteri(T, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(T, gl.TEXTURE_WRAP_T, wrap);
  return t;
}
export function target(gl, textures, depth) { // (whether it is whole is not asked while a game waits)
  const f = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, f);
  textures.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
  if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
  gl.drawBuffers(textures.length ? textures.map((_, i) => gl.COLOR_ATTACHMENT0 + i) : [gl.NONE]);
  const s = settings.trust ? gl.FRAMEBUFFER_COMPLETE : gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  if (s !== gl.FRAMEBUFFER_COMPLETE) throw new Error("framebuffer " + s.toString(16));
  return f;
}
export const SCREEN = `
out vec2 uv;
void main(){
    vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.;
    uv=q; gl_Position=vec4(q*2.-1.,0.,1.);
}`;
let empty;
export function screen(gl) {
  empty ||= gl.createVertexArray();
  gl.bindVertexArray(empty);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}
// ---- matrices, column major
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); },
  scale = (a, k) => a.map((v) => v * k);
export function multiply(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
export function lookAt(eye, at, up = [0, 0, 1]) {
  const f = norm(sub(at, eye)), s = norm(cross(f, up)), t = cross(s, f);
  return new Float32Array([s[0], t[0], -f[0], 0, s[1], t[1], -f[1], 0, s[2], t[2], -f[2], 0, -dot(s, eye), -dot(t, eye), dot(f, eye), 1]);
}
export function perspective(fov, aspect, near, far) {
  const f = 1 / Math.tan(fov / 2);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]);
}
export function ortho(w, h, near, far) {
  return new Float32Array([1 / w, 0, 0, 0, 0, 1 / h, 0, 0, 0, 0, 2 / (near - far), 0, 0, 0, (far + near) / (near - far), 1]);
}
