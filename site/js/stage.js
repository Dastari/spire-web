// A thing by itself, large and well lit: its light, its model and the picture
// it is drawn into. The large view (showcase.js) shows it, and the pictures in
// the slots are made with it (pipeline/shots.cjs).
// Space: x to the right, y away from the eye, z up, metres, the thing in the
// middle. The eye and the lamps stand still, and the thing turns.
const STAGE_LIGHT = {
  // to: where it stands. hue: how bright. soft: how wide its shadow's edge is. size: of its glint.
  lamps: [
    { to: [-0.56, -0.64, 0.66], hue: [2.7, 2.36, 1.92], soft: 0.008, size: 0.16, wide: 0.05 }, // warm, from the left above the eye
    { to: [0.74, 0.6, 0.4], hue: [1.75, 2.3, 3.2], soft: 0.005, size: 0.12, wide: 0.03 }, // cool, from behind on the right
    { to: [-0.86, 0.5, 0.12], hue: [0.38, 0.49, 0.7], soft: 0.005, size: 0.12, wide: 0.03 }, // and a little of it on the left
  ],
  up: [0.075, 0.085, 0.105], rim: [0.05, 0.052, 0.058], down: [0.03, 0.024, 0.019],
  // What shows in metal: at, half its width and height, how bright, how soft its edge, and how much of it matt things get.
  panes: [
    { at: [-0.62, -0.5, 0.72], w: 0.42, h: 0.3, hue: [3.3, 2.65, 1.95], edge: 0.35 },
    { at: [0.82, 0.42, 0.34], w: 0.16, h: 0.8, hue: [1.9, 2.5, 3.5], edge: 0.35 },
    { at: [-0.92, 0.36, 0.1], w: 0.1, h: 0.8, hue: [1.1, 1.45, 2.1], edge: 0.35 },
    { at: [0.3, -0.9, 0.26], w: 0.85, h: 0.5, hue: [1.15, 1.1, 1.12], edge: 0.95, fill: 0.3 },
    { at: [0.15, -1, -0.12], w: 1.0, h: 0.62, hue: [0.78, 0.75, 0.77], edge: 1, fill: 0 }, // from beside the eye: the sheen of black leather and steel
    { at: [0.05, 0.15, 1], w: 0.62, h: 0.12, hue: [1.0, 1.05, 1.15], edge: 0.5, fill: 1 },
    { at: [0.1, -0.35, -0.93], w: 0.7, h: 0.35, hue: [0.2, 0.13, 0.08], edge: 0.9, fill: 1 },
  ],
};
/** What the programs of this file and of lantern.js know of the light. */
const STAGE_LAMPS = `
uniform vec3 lampDir[3], lampHue[3], sh[9]; uniform float lampSoft[3], lampSize[3]; uniform mat4 shadeClip[6]; uniform vec2 shadeSpan;
uniform highp sampler2DArrayShadow shades; uniform samplerCube around;
float pow5(float x) { float y = x * x; return y * y * x; }
vec3 soft(vec3 n) { return max(vec3(0.), sh[0] + sh[1] * n.y + sh[2] * n.z + sh[3] * n.x + sh[4] * n.x * n.y + sh[5] * n.y * n.z + sh[6] * (3. * n.z * n.z - 1.) + sh[7] * n.x * n.z + sh[8] * (n.x * n.x - n.y * n.y)); }
float glint(float a, float nh, float nl, float nv, float widen) { float k = min(1., a + widen * .5), b = k * k, d = nh * nh * (b - 1.) + 1., v = nl * sqrt(nv * nv * (1. - b) + b) + nv * sqrt(nl * nl * (1. - b) + b); return b / (d * d) * .5 / max(v, 1e-5); }
float reach(int i, vec3 p, vec3 n) { // through the finer of its two pictures, where that has the place
  int k = i * 2 + 1; vec3 s = (shadeClip[k] * vec4(p + n * .0008 + lampDir[i] * .0004, 1.)).xyz; float span = shadeSpan.y;
  if (max(abs(s.x), abs(s.y)) > .97) { k--; span = shadeSpan.x; s = (shadeClip[k] * vec4(p + n * .0012 + lampDir[i] * .0006, 1.)).xyz; }
  s = s * .5 + .5; if (s.x < 0. || s.y < 0. || s.x > 1. || s.y > 1.) return 1.;
  float a = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))), v = 0., r = lampSoft[i] * .25 / (2. * span); vec2 w = vec2(cos(a), sin(a));
  for (int j = 0; j < 14; j++) { v += texture(shades, vec4(s.xy + w * r * sqrt((float(j) + .5) / 14.), float(k), s.z)); w = vec2(w.x * -.7373689 - w.y * .6754903, w.x * .6754903 - w.y * .7373689); }
  return v / 14.;
}`;

const createStage = (() => {
  const SCREEN = `#version 300 es
out vec2 uv; void main() { uv = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.; gl_Position = vec4(uv * 2. - 1., 0., 1.); }`;
  const HEAD = "#version 300 es\nprecision highp float; precision highp sampler2DArrayShadow;\nin vec2 uv; layout(location=0) out vec4 o;\n";
  // The surroundings as rougher and rougher metal shows them.
  const ROUGHER = HEAD + `uniform mat3 face; uniform samplerCube sharp; uniform float rough;
void main() {
  vec3 n = normalize(face * vec3(uv * 2. - 1., 1.)); if (rough < .05) { o = vec4(textureLod(sharp, n, 0.).rgb, 1.); return; }
  vec3 t = normalize(cross(abs(n.z) < .9 ? vec3(0., 0., 1.) : vec3(1., 0., 0.), n)), b = cross(n, t), s = vec3(0.); float a = rough * rough, w = 0.;
  for (int i = 0; i < 160; i++) {
    float u = (float(i) + .5) / 160., f = 6.2831853 * fract(float(i) * .61803398875), c = sqrt((1. - u) / (1. + (a * a - 1.) * u)), k = sqrt(1. - c * c); vec3 h = t * k * cos(f) + b * k * sin(f) + n * c, l = 2. * dot(n, h) * h - n; float nl = dot(n, l);
    if (nl <= 0.) continue; float q = c * c * (a * a - 1.) + 1., pdf = a * a / (3.14159 * q * q) * .25 + 1e-4; s += textureLod(sharp, l, clamp(.5 * log2(6. * 128. * 128. / (12.566 * 160. * pdf)) + .7, 0., 6.)).rgb * nl; w += nl;
  }
  o = vec4(s / w, 1.);
}`;
  const COPY = HEAD + "uniform sampler2D from; uniform vec2 part; void main() { o = texture(from, uv * part); }";
  // The glow round what is brighter than white: smaller and smaller, then back up.
  const DOWN = HEAD + `uniform sampler2D from; uniform vec2 part, step_; uniform float fold, first;
vec3 at(vec2 d) { vec4 c = texture(from, min(uv * part + d * step_, part - step_ * .5)); if (first < .5) return c.rgb; vec3 q = c.a > .002 ? c.rgb / c.a : vec3(0.); if (fold > .5) q /= max(.03, 1. - max(q.r, max(q.g, q.b))); q *= c.a; float m = max(q.r, max(q.g, q.b)); return min(q * max(0., m - 1.1) / max(m, 1e-4), vec3(14.)); }
void main() { o = vec4(at(vec2(0.)) * .5 + (at(vec2(1., 1.)) + at(vec2(-1., 1.)) + at(vec2(1., -1.)) + at(vec2(-1., -1.))) * .125, 1.); }`;
  const UP = HEAD + `uniform sampler2D from; uniform vec2 step_; uniform float gain;
void main() { vec3 s = vec3(0.); for (int i = 0; i < 8; i++) { float a = float(i) * .7853982; s += texture(from, uv + vec2(cos(a), sin(a)) * step_ * 1.4).rgb; } o = vec4((s * .09 + texture(from, uv).rgb * .28) * gain, 1.); }`;
  const FINISH = HEAD + `uniform sampler2D from, glow; uniform vec2 part; uniform float fold, light, shine;
vec3 film(vec3 c) { // the usual curve of a colour film
  c = mat3(.59719, .076, .0284, .35458, .90834, .13383, .04823, .01566, .83777) * c; c = (c * (c + .0245786) - .000090537) / (c * (.983729 * c + .4329510) + .238081);
  c = clamp(mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602) * c, 0., 1.); return mix(c * 12.92, 1.055 * pow(max(c, 1e-6), vec3(1. / 2.4)) - .055, step(.0031308, c));
}
void main() {
  vec4 c = texture(from, uv * part); vec3 q = c.a > .002 ? c.rgb / c.a : vec3(0.); if (fold > .5) q /= max(.012, 1. - max(q.r, max(q.g, q.b)));
  vec3 g = texture(glow, uv).rgb * shine; float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5;
  o = vec4(max(vec3(0.), film((q + g) * light) + n / 255.) * c.a + film(g * light) * (1. - c.a), c.a);
}`;
  // Column by column, as the graphics card wants them.
  const FACES = [[0, 0, -1, 0, -1, 0, 1, 0, 0], [0, 0, 1, 0, -1, 0, -1, 0, 0], [1, 0, 0, 0, 0, 1, 0, 1, 0], [1, 0, 0, 0, 0, -1, 0, -1, 0], [1, 0, 0, 0, -1, 0, 0, 0, 1], [-1, 0, 0, 0, -1, 0, 0, 0, -1]];
  const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); },
    cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  /** Two 4 by 4 matrices, column by column. */
  const mul = (a, b) => Array.from({ length: 16 }, (_, i) => { const c = i & 12, r = i & 3; return a[r] * b[c] + a[r + 4] * b[c + 1] + a[r + 8] * b[c + 2] + a[r + 12] * b[c + 3]; });
  const point = (m, p) => [0, 1, 2].map((r) => m[r] * p[0] + m[r + 4] * p[1] + m[r + 8] * p[2] + m[r + 12]);
  const move = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
  /** Turned about its upright line, then nodded toward the eye, then tilted like a picture on a wall. */
  const turned = (yaw, pitch, roll = 0) => {
    const [a, b, c, s, d, t] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch), Math.cos(roll), Math.sin(roll)];
    return mul([d, 0, -t, 0, 0, 1, 0, 0, t, 0, d, 0, 0, 0, 0, 1], mul([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1], [a, b, 0, 0, -b, a, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]));
  };

  /** Asks for a program without waiting for it: drivers make several side by side. */
  const early = new Map();
  function begun(gl, vertex, fragment) {
    const key = vertex + fragment, old = early.get(key);
    if (old) return early.delete(key), old;
    const p = gl.createProgram(), made = [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]].map(([kind, text]) => { const s = gl.createShader(kind); gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s); return s; });
    gl.linkProgram(p);
    return { p, made };
  }
  const ahead = (gl, vertex, fragment) => early.set(vertex + fragment, begun(gl, vertex, fragment));
  function program(gl, vertex, fragment) {
    const { p, made } = begun(gl, vertex, fragment);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error("A thing cannot be shown. " + gl.getProgramInfoLog(p) + made.map((s) => gl.getShaderInfoLog(s)).join("\n"));
    const u = { p };
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const { name } = gl.getActiveUniform(p, i); u[name.replace("[0]", "")] = gl.getUniformLocation(p, name); }
    return u;
  }

  return function ({ gl, arms, her, small = false }) {
    const FIRST = 13; // the game keeps the texture units below this
    let P = null, empty = null, light = null, room = null, shade = null, one = null;
    const screen = () => { gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    const hang = (u, name, k, t, kind = gl.TEXTURE_2D) => { if (!u[name]) return; gl.activeTexture(gl.TEXTURE0 + FIRST + k); gl.bindTexture(kind, t); gl.bindSampler(FIRST + k, null); gl.uniform1i(u[name], FIRST + k); };
    const picture = (format, w, h, how = gl.LINEAR) => {
      const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + FIRST); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
      for (const [k, v] of [["MIN_FILTER", how], ["MAG_FILTER", how], ["WRAP_S", gl.CLAMP_TO_EDGE], ["WRAP_T", gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, gl["TEXTURE_" + k], v);
      const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f, w, h };
    };
    const drop = (q) => q && (gl.deleteTexture(q.t), gl.deleteFramebuffer(q.f));
    /** The game's settings of the graphics card are as before when `work` is done. */
    function aside(work) {
      const pipe = gl.watched_, was = pipe?.keep();
      try { return work(); } finally {
        for (let i = 0; i < 8; i++) gl.bindSampler(FIRST + i, null);
        if (pipe) pipe.back(was);
        else { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindVertexArray(null); for (const k of [gl.BLEND, gl.DEPTH_TEST, gl.CULL_FACE, gl.SCISSOR_TEST, gl.POLYGON_OFFSET_FILL]) gl.disable(k); gl.depthMask(true); gl.colorMask(true, true, true, true); }
        gl.activeTexture(gl.TEXTURE0);
      }
    }

    // ------------------------------------------------------------- the light
    /** What stands round the thing, seen that way. all: with what the lamps themselves already give. */
    function sky(d, all) {
      const { up, rim, down, panes } = STAGE_LIGHT, k = Math.abs(d[2]) ** 0.62, c = rim.map((v, i) => v + ((d[2] > 0 ? up : down)[i] - v) * k);
      for (const q of panes) {
        if (!all && !q.fill) continue;
        const f = dot(d, q.n); if (f <= 0.02) continue;
        const fade = (v) => { const t = Math.min(1, Math.max(0, (1 - v) / q.edge)); return t * t * (3 - 2 * t); }, e = fade(Math.abs(dot(d, q.r)) / f / q.w) * fade(Math.abs(dot(d, q.t)) / f / q.h) * (all ? 1 : q.fill);
        for (let i = 0; i < 3; i++) c[i] += q.hue[i] * e;
      }
      return c;
    }
    const towards = (m, u, v) => unit([m[0] * u + m[3] * v + m[6], m[1] * u + m[4] * v + m[7], m[2] * u + m[5] * v + m[8]]);
    function makeLight() {
      const CUBE = gl.TEXTURE_CUBE_MAP, S = 128, L = 7;
      for (const q of STAGE_LIGHT.panes) { q.n = unit(q.at); q.r = unit(cross(Math.abs(q.n[2]) > 0.98 ? [0, 1, 0] : [0, 0, 1], q.n)); q.t = cross(q.n, q.r); }
      const cube = () => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + FIRST); gl.bindTexture(CUBE, t); gl.texStorage2D(CUBE, L, gl.RGBA16F, S, S); gl.texParameteri(CUBE, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(CUBE, gl.TEXTURE_MAG_FILTER, gl.LINEAR); return t; };
      const sharp = cube(), px = new Float32Array(S * S * 4), align = gl.getParameter(gl.UNPACK_ALIGNMENT); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
      FACES.forEach((m, i) => { for (let y = 0, o = 0; y < S; y++) for (let x = 0; x < S; x++, o += 4) px.set([...sky(towards(m, ((x + 0.5) / S) * 2 - 1, ((y + 0.5) / S) * 2 - 1), true), 1], o); gl.texSubImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, 0, 0, 0, S, S, gl.RGBA, gl.FLOAT, px); });
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, align); gl.generateMipmap(CUBE);
      const around = cube(), f = gl.createFramebuffer(), u = P.rougher; gl.bindFramebuffer(gl.FRAMEBUFFER, f); flat(); gl.useProgram(u.p); hang(u, "sharp", 0, sharp, CUBE);
      for (let l = 0; l < L; l++) for (let i = 0; i < 6; i++) { gl.viewport(0, 0, S >> l, S >> l); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, around, l); gl.uniformMatrix3fv(u.face, false, FACES[i]); gl.uniform1f(u.rough, l / (L - 1)); screen(); }
      gl.deleteFramebuffer(f); gl.deleteTexture(sharp);
      // The soft light as nine numbers: what a white matt surface shows that faces each way.
      const sum = new Float64Array(27), K = [0.282095, 0.488603, 0.488603, 0.488603, 1.092548, 1.092548, 0.315392, 1.092548, 0.546274], A = [1, 2 / 3, 2 / 3, 2 / 3, 0.25, 0.25, 0.25, 0.25, 0.25], N = 16; let all = 0;
      for (const m of FACES) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const u = ((x + 0.5) / N) * 2 - 1, v = ((y + 0.5) / N) * 2 - 1, w = (1 + u * u + v * v) ** -1.5, d = towards(m, u, v), [a, b, c] = d, s = sky(d, false), Y = [1, b, c, a, a * b, b * c, 3 * c * c - 1, a * c, a * a - b * b]; all += w;
        for (let k = 0; k < 9; k++) for (let i = 0; i < 3; i++) sum[k * 3 + i] += Y[k] * K[k] * w * s[i];
      }
      const compare = gl.createSampler(), plain = gl.createSampler(); gl.samplerParameteri(compare, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
      for (const [s, how] of [[compare, gl.LINEAR], [plain, gl.NEAREST]]) { for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.samplerParameteri(s, k, how); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.samplerParameteri(s, k, gl.CLAMP_TO_EDGE); }
      const lamps = STAGE_LIGHT.lamps;
      // The same names as in character/js/light.js, whose materials read it.
      return { around, compare, plain, sh: null, air: Float32Array.from(sum, (v, i) => ((v * 4 * Math.PI) / all) * A[(i / 3) | 0] * K[(i / 3) | 0]), dir: new Float32Array(9), hue: new Float32Array(9), soft: Float32Array.from(lamps, (l) => l.soft), size: Float32Array.from(lamps, (l) => l.size), clip: new Float32Array(96), extent: new Float32Array(2), count: 3, dirs: [], shade: null };
    }
    /** Pictures of the thing as each lamp sees it: all of it, and once more what is looked at. */
    function makeShade(kind) {
      const size = small ? 1024 : kind === "gun" ? 2048 : 1536, gun = kind === "gun", T = gun ? gl.TEXTURE_2D : gl.TEXTURE_2D_ARRAY, t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + FIRST); gl.bindTexture(T, t);
      gun ? gl.texStorage2D(T, 1, gl.DEPTH_COMPONENT24, size, size) : gl.texStorage3D(T, 1, gl.DEPTH_COMPONENT24, size, size, 6);
      for (const [k, v] of [["MIN_FILTER", gun ? gl.LINEAR : gl.NEAREST], ["MAG_FILTER", gun ? gl.LINEAR : gl.NEAREST], ["WRAP_S", gl.CLAMP_TO_EDGE], ["WRAP_T", gl.CLAMP_TO_EDGE], ["COMPARE_MODE", gun ? gl.COMPARE_REF_TO_TEXTURE : gl.NONE]]) gl.texParameteri(T, gl["TEXTURE_" + k], v);
      const f = Array.from({ length: gun ? 1 : 6 }, (_, i) => { const q = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, q); gun ? gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, T, t, 0) : gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, t, 0, i); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); return q; });
      return { kind, t, f, size };
    }
    /** From a lamp: straight lines, `r` metres to every side of `c`. */
    function through(d, c, r, deep) {
      const s = unit(cross([0, 0, 1], d)), t = cross(d, s), row = [s.map((v) => v / r), t.map((v) => v / r), d.map((v) => -v / deep)];
      return [0, 1, 2].flatMap((k) => [row[0][k], row[1][k], row[2][k], 0]).concat(-dot(row[0], c), -dot(row[1], c), dot(d, [0, 0, 0]), 1);
    }

    // ------------------------------------------------------------- the picture
    const flat = () => { for (const k of [gl.DEPTH_TEST, gl.BLEND, gl.CULL_FACE, gl.SCISSOR_TEST]) gl.disable(k); };
    function makeRoom(w, h) {
      const most = Math.max(1, ...(gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES) || [])), samples = Math.min(small || w * h > 2.7e6 ? 2 : 4, most), many = gl.createFramebuffer(), store = (format, to) => { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, to, gl.RENDERBUFFER, r); return r; };
      gl.bindFramebuffer(gl.FRAMEBUFFER, many); const color = store(gl.RGBA16F, gl.COLOR_ATTACHMENT0), depth = store(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT);
      const glow = [4, 8, 16, 32].map((k) => picture(gl.RGBA16F, Math.max(1, Math.ceil(w / k)), Math.max(1, Math.ceil(h / k))));
      return { w, h, many, color, depth, flat: picture(gl.RGBA16F, w, h), sum: picture(gl.RGBA16F, w, h), out: picture(gl.RGBA8, w, h), glow, drop() { gl.deleteFramebuffer(many); gl.deleteRenderbuffer(color); gl.deleteRenderbuffer(depth); [this.flat, this.sum, this.out, ...glow].forEach(drop); } };
    }
    function glowing(from, part, fold) {
      let last = from, share = part; flat(); let u = P.down; gl.useProgram(u.p);
      room.glow.forEach((g, i) => { gl.bindFramebuffer(gl.FRAMEBUFFER, g.f); gl.viewport(0, 0, g.w, g.h); hang(u, "from", 0, last.t); gl.uniform2fv(u.part, share); gl.uniform2f(u.step_, 1.2 / last.w, 1.2 / last.h); gl.uniform1f(u.fold, fold); gl.uniform1f(u.first, i ? 0 : 1); screen(); last = g; share = [1, 1]; });
      u = P.up; gl.useProgram(u.p); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      for (let i = room.glow.length - 1; i > 0; i--) { const g = room.glow[i], to = room.glow[i - 1]; gl.bindFramebuffer(gl.FRAMEBUFFER, to.f); gl.viewport(0, 0, to.w, to.h); hang(u, "from", 0, g.t); gl.uniform2f(u.step_, 1 / g.w, 1 / g.h); gl.uniform1f(u.gain, 0.8); screen(); }
      gl.disable(gl.BLEND);
    }

    // ------------------------------------------------------------- the things
    // Each: ready() fetches it, box: its middle and half its size, mask(lens, at) and draw(cam, at) put it into what is bound.
    let clothes = null, lantern = null, gun = null;
    const steel = (parts, more) => ({
      kind: "gun", fold: 1, ready: async () => { if (!(await arms.load())) throw Error("no gun"); gun = arms.gun; }, ...more,
      mask(lens, at) { const { Carried, M } = WEAPONS; gun.arms.begin({ cast: M.mul(lens, Carried.STREET) }, true); this.each(at); },
      draw(cam, at) {
        const { Carried, M } = WEAPONS, FAR = 40, was = gun.around;
        gun.around = light.around;
        const lamps = [], hues = []; for (let i = 0; i < 5; i++) { lamps.push(i < 3 ? [...Carried.in(light.dirs[i].map((v) => v * FAR)), 4000] : [0, 0, 0, 0]); hues.push(i < 3 ? [0, 1, 2].map((c) => light.hue[i * 3 + c] * Math.PI * FAR * FAR) : [0, 0, 0]); }
        gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
        gun.arms.begin({ eye: M.mul(cam.clip, Carried.STREET), from: Carried.in(cam.eye), lamps, hues, soft: 0, calm: 0.35, fold: 1, close: 1, heat: 0, grain: cam.round * 7.3, cast: M.mul(Array.from(light.clip.subarray(16, 32)), Carried.STREET), dark: shade.t });
        this.each(at); gl.disable(gl.CULL_FACE); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, null); gun.around = was;
      },
      /** Every part, with y up as it is there. */
      each(at) { const { Carried, M } = WEAPONS, m = M.all(Carried.HOUSE, at, Carried.STREET); for (const [part, places] of parts(this.has ?? this.full)) { const all = Array.isArray(places) ? M.mul(m, places) : Object.fromEntries(Object.entries(places).map(([k, v]) => [k, M.mul(m, v)])); gun.arms.draw(part, all, 0); } },
    });
    const magazine = (size, rounds, at) => { const { M } = WEAPONS, s = gun.gun.stack(rounds, 5); return [["mag" + size, { mag: at, follower: M.mul(at, s.follower) }], ...s.rounds.map((r) => ["round", M.mul(at, r)])]; };
    const upright = (size) => WEAPONS.M.mul(WEAPONS.M.put([0, 0, 0], WEAPONS.Q.axis([0, 0, 1], -Math.PI / 2)), WEAPONS.M.back(gun.gun.middle(size)));
    const cloth = (on, more) => ({
      kind: "cloth", fold: 0, async ready(finest) { const h = her(); if (!h) throw Error("not here yet"); clothes ||= await h.empty(); if (finest) await h.prepare();
        const [lo, hi] = clothes.span(on, this.each?.(clothes.feet)); this.box = { mid: lo.map((v, k) => (v + hi[k]) / 2), half: lo.map((v, k) => (hi[k] - v) / 2 + 0.004) }; }, ...more,
      /** Its best material may come later. */
      get level() { return !small && clothes?.fine ? 1 : 0; },
      set(at) { const r = [0, 1, 2].flatMap((k) => [at[k], at[k + 4], at[k + 8], at[k + 12]]); clothes.place(r, this.each?.(clothes.feet)); },
      mask(lens) { clothes.mask(Float32Array.from(lens), on); },
      draw(cam) { clothes.draw({ on, block: cam.block, light, fine: !small }); },
    });
    const outfit = { Blouse: true, Waistcoat: true, Bands: true, Skirt: true, Apron: true }, belt = { Belt: true }, boots = { Boots: true };
    const THINGS_3D = {
      skorpion: steel(() => { const g = gun.gun, p = g.look(), { M } = WEAPONS; return [["gun", p.nodes], ...(p.mag || !g.rounds ? magazine(g.size, p.rounds, M.one()) : []), ...(p.live ? [[p.live.kind, p.live.at]] : [])]; }, { box: { mid: [-0.134, 0, -0.053], half: [0.136, 0.02, 0.085] }, yaw: -0.38, pitch: 0.2, roll: 0.1, most: 8, power: 1.25 }),
      magazine20: steel((n) => magazine(20, n, upright(20)), { full: 20, box: { mid: [0, 0, 0], half: [0.03, 0.01, 0.063] }, yaw: -0.62, pitch: 0.34, roll: 0.3, most: 7, power: 1.6 }),
      magazine10: steel((n) => magazine(10, n, upright(10)), { full: 10, box: { mid: [0, 0, 0], half: [0.026, 0.01, 0.04] }, yaw: -0.62, pitch: 0.34, roll: 0.3, most: 5, power: 1.6 }),
      cartridge: steel(() => { const { M, Q } = WEAPONS; return [[-0.011, 0.006, 0], [0.001, -0.006, 2], [0.012, 0.004, 4]].map(([x, z, r]) => ["round", M.put([x, -0.0125, z], Q.mul(Q.axis([0, 1, 0], r), Q.axis([0, 0, 1], Math.PI / 2)))]); }, { box: { mid: [0, 0, 0], half: [0.018, 0.012, 0.014] }, yaw: 0.2, pitch: 0.42, most: 3 }),
      cartridgebox: steel((n) => {
        const { M, Q } = WEAPONS, spots = gun.facts.box.spots, out = 0.046, tray = M.put([-out / 2, -0.0245, 0]), sleeve = M.put([out / 2, -0.0245, 0]);
        // It is emptied from the open end.
        const left = [...spots].sort((a, b) => b[0] - a[0] || a[2] - b[2]).slice(0, n).filter((s) => s[0] < 0.012);
        return [["box", { tray, sleeve }], ...left.map((s) => ["round", M.mul(tray, M.put(s, Q.axis([0, 0, 1], -Math.PI / 2)))])];
      }, { full: 50, box: { mid: [0, 0, 0], half: [0.074, 0.0165, 0.026] }, yaw: 0.62, pitch: 0.5, most: 6 }),
      suit: cloth(outfit, { power: 2.3, fill: 26, round: true, yaw: Math.PI - 0.34, pitch: 0.05, most: 14, low: -0.4, sways: true }),
      straps: cloth(belt, { power: 2, fill: 8, round: true, yaw: Math.PI - 0.3, pitch: 0.32, most: 6 }),
      heels: cloth(boots, {
        power: 1.9, fill: 8, yaw: Math.PI + 0.5, pitch: 0.16, most: 8,
        // As a pair in a shop: closer together than she stands, one turned a little further than the other.
        each: (feet) => feet.map((f, i) => { const a = [0.1, -0.42][i], c = Math.cos(a), s = Math.sin(a), to = [[-0.072, 0.03], [0.072, -0.01]][i]; return [c, -s, 0, to[0] - c * f[0] + s * f[1], s, c, 0, to[1] - s * f[0] - c * f[1], 0, 0, 1, 0]; }),
      }),
      lamp: { kind: "lamp", fold: 0, ready: async () => { lantern ||= aside(() => createLantern(gl, program)); }, box: { mid: [0, 0, 0.15], half: [0.075, 0.075, 0.155] }, round: true, yaw: 0.5, pitch: 0.16, most: 6, lives: true,
        mask: (lens, at) => lantern.mask(lens, at), draw: (cam, at) => lantern.draw(cam, at, (u) => shine(u)) },
    };
    /** The light, for a program that reads STAGE_LAMPS. */
    function shine(u) {
      gl.uniform3fv(u.lampDir, light.dir); gl.uniform3fv(u.lampHue, light.hue); gl.uniform1fv(u.lampSoft, light.soft); gl.uniform1fv(u.lampSize, light.size); gl.uniform3fv(u.sh, light.sh); gl.uniformMatrix4fv(u.shadeClip, false, light.clip); gl.uniform2fv(u.shadeSpan, light.extent);
      hang(u, "around", 1, light.around, gl.TEXTURE_CUBE_MAP); hang(u, "shades", 2, light.shade, gl.TEXTURE_2D_ARRAY); gl.bindSampler(FIRST + 2, light.compare);
    }
    function start() {
      if (P) return;
      P = { rougher: program(gl, SCREEN, ROUGHER), copy: program(gl, SCREEN, COPY), down: program(gl, SCREEN, DOWN), up: program(gl, SCREEN, UP), finish: program(gl, SCREEN, FINISH) };
      empty = gl.createVertexArray(); light = makeLight();
    }

    /** How large the thing is at first, in points a metre, so that it fills w by h points. */
    function fit(thing, w, h, m = turned(thing.yaw, thing.pitch, thing.roll)) {
      let x = 0, z = 0; const { half } = thing.box, n = thing.round ? 24 : 1;
      // Of a round thing the widest ring, of any other the corners.
      for (const k of [-1, 1]) for (let i = 0; i < n; i++) for (const s of thing.round ? [1] : [-1, 1]) for (const t of thing.round ? [1] : [-1, 1]) {
        const a = (i / n) * 6.2832, p = thing.round ? [Math.cos(a) * half[0], Math.sin(a) * half[1], half[2] * k] : [half[0] * s, half[1] * t, half[2] * k];
        x = Math.max(x, Math.abs(m[0] * p[0] + m[4] * p[1] + m[8] * p[2])); z = Math.max(z, Math.abs(m[2] * p[0] + m[6] * p[1] + m[10] * p[2]));
      }
      return Math.min(w / 2 / x, h / 2 / z);
    }
    const halton = (i, b) => { let f = 1, r = 0; for (; i > 0; i = Math.floor(i / b)) { f /= b; r += f * (i % b); } return r; };

    /**
     * Draw a thing into the stage's own picture.
     * o: { thing, turn: matrix, at: [x, y, z] of its middle, w, h: the size of the picture, x, y: where the middle of
     * the stage is in it from the top left, scale: points a metre there, look: [centre, radius] of what is looked at,
     * round: 0 for a fresh picture, then 1, 2 … to refine the same, share: what a round counts for when not all alike, quality: part of the points while it moves, power, dt }
     */
    function draw(o) {
      const { thing, w, h, round = 0 } = o; start();
      if (room?.w !== w || room?.h !== h) { room?.drop(); room = makeRoom(w, h); }
      if (shade?.kind !== (thing.kind === "gun" ? "gun" : "rest")) { if (shade) { gl.deleteTexture(shade.t); shade.f.forEach((f) => gl.deleteFramebuffer(f)); } shade = makeShade(thing.kind === "gun" ? "gun" : "rest"); }
      light.shade = shade.t; one = thing;
      const q = o.quality || 1, W = Math.round(w * q), H = Math.round(h * q), R = Math.hypot(...thing.box.half), D = R * 9, at = mul(move(...o.at), mul(o.turn, move(...thing.box.mid.map((v) => -v))));
      // ---- the lamps. In every round they stand a little elsewhere, and together they are as wide as real ones.
      STAGE_LIGHT.lamps.forEach((l, i) => {
        const d = unit(l.to), s = unit(cross([0, 0, 1], d)), t = cross(d, s), a = 6.2832 * halton(round, 3), r = round ? l.wide * Math.sqrt(halton(round, 2)) : 0, to = unit(d.map((v, k) => v + (s[k] * Math.cos(a) + t[k] * Math.sin(a)) * r));
        light.dirs[i] = to; light.dir.set(to, i * 3); light.hue.set(l.hue.map((v) => v * (o.power || 1) * (thing.power || 1)), i * 3);
        const [c, near] = o.look || [[0, 0, 0], R], far = R * 1.08 + Math.hypot(...o.at), deep = (R + Math.hypot(...o.at)) * 1.3;
        light.clip.set(through(to, [0, 0, 0], far, deep), i * 32); light.clip.set(through(to, c, Math.min(far, near), deep), i * 32 + 16); light.extent.set([far, Math.min(far, near)]); light.whole = near >= far;
      });
      light.sh = light.air.map((v) => v * (thing.fill || 1));
      thing.set?.(at);
      flat(); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3); gl.viewport(0, 0, shade.size, shade.size);
      shade.f.forEach((f, i) => { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.clearBufferfv(gl.DEPTH, 0, [1]); const k = shade.f.length === 1 ? 1 : i; if (light.whole && k % 2 === 0) return; /* seen whole, the finer one has all of it */ thing.mask(Array.from(light.clip.subarray(k * 16, k * 16 + 16)), at); });
      gl.disable(gl.POLYGON_OFFSET_FILL);
      // ---- the eye: far away, so nothing is drawn out of shape. Coming nearer only makes its picture larger.
      const jx = round ? halton(round, 2) - 0.5 : 0, jy = round ? halton(round, 3) - 0.5 : 0, k = o.scale * q, ax = (2 * (o.x * q + jx)) / W - 1, ay = 1 - (2 * (o.y * q + jy)) / H, fx = (2 * k) / W, fy = (2 * k) / H, n = D - R * 2.2 - Math.abs(o.at[1]), f = D + R * 2.2 + Math.abs(o.at[1]), A = (f + n) / (f - n), B = (-2 * f * n) / (f - n);
      const clip = [fx * D, 0, 0, 0, ax, ay, A, 1, 0, fy * D, 0, 0, ax * D, ay * D, A * D + B, D], block = new Float32Array(44);
      block.set(clip); block.set([0, -D, 0, 0, 0, 1, 0, 1 / (k * D), 1 / fx / D, 0, 0, o.time || 0, 0, 0, 1 / fy / D, 0, W, H, 1 / W, 1 / H, 0, 0, 0, 99], 16);
      const cam = { clip, block, eye: [0, -D, 0], round, w: W, h: H, time: o.time || 0, point: 1 / k };
      gl.bindFramebuffer(gl.FRAMEBUFFER, room.many); gl.viewport(0, 0, W, H); gl.drawBuffers([gl.COLOR_ATTACHMENT0]); flat(); gl.enable(gl.DEPTH_TEST); gl.colorMask(true, true, true, true); gl.depthMask(true);
      gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]); gl.clearBufferfv(gl.DEPTH, 0, [1]);
      thing.draw(cam, at);
      // ---- one picture out of many samples, then out of many rounds
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, room.many); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, room.flat.f); gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]); flat();
      const part = [W / w, H / h]; let from = room.flat;
      if (round) { // round 1 starts the sum, each further one has its fair share
        gl.bindFramebuffer(gl.FRAMEBUFFER, room.sum.f); gl.viewport(0, 0, W, H); gl.useProgram(P.copy.p); hang(P.copy, "from", 0, room.flat.t); gl.uniform2fv(P.copy.part, part);
        if (round > 1) { gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, o.share || 1 / round); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA); }
        screen(); gl.disable(gl.BLEND); from = room.sum;
      }
      glowing(from, part, thing.fold);
      const u = P.finish; gl.bindFramebuffer(gl.FRAMEBUFFER, room.out.f); gl.viewport(0, 0, w, h); gl.useProgram(u.p); hang(u, "from", 0, from.t); hang(u, "glow", 1, room.glow[0].t); gl.uniform2fv(u.part, part); gl.uniform1f(u.fold, thing.fold); gl.uniform1f(u.light, thing.light || 1); gl.uniform1f(u.shine, o.shine ?? 0.1); screen();
      return room.out.t;
    }
    /** Whether the thing covers a point of the picture, from the top left, or one at most so many points beside it. */
    function covered(x, y, wide = 0) {
      if (!room) return false;
      const n = wide * 2 + 1, px = new Uint8Array(n * n * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, room.out.f); gl.readPixels(Math.floor(x) - wide, room.h - 1 - Math.floor(y) - wide, n, n, gl.RGBA, gl.UNSIGNED_BYTE, px);
      for (let i = 3; i < px.length; i += 4) if (px[i] > 60) return true;
      return false;
    }
    return {
      things: THINGS_3D, turned, mul, point, unit, fit,
      draw: (o) => aside(() => draw(o)), covered: (...a) => aside(() => covered(...a)), get size() { return room ? [room.w, room.h] : [1, 1]; },
      /** Starts the programs. Nothing waits for them until the first picture. */
      warm() { if (!P && !early.size) for (const part of [ROUGHER, COPY, DOWN, UP, FINISH]) ahead(gl, SCREEN, part); },
      /** The skirt swings when the suit is turned. Answers how far its points went, in metres. */
      swing: (dt, rate) => (clothes ? aside(() => clothes.swing(dt, rate)) : 0),
      /** The picture as it is, from the top left, premultiplied. */
      read() { const { w, h, out } = room, px = new Uint8Array(w * h * 4); aside(() => { gl.bindFramebuffer(gl.FRAMEBUFFER, out.f); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); }); return { w, h, px }; },
      /** Gives back the memory. The light and the programs stay for the next time. */
      release() { aside(() => { room?.drop(); if (shade) { gl.deleteTexture(shade.t); shade.f.forEach((f) => gl.deleteFramebuffer(f)); } room = shade = null; }); },
    };
  };
})();
