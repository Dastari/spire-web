// The lab's room: table, turntable, street, shadow, flash, smoke, and the way
// from light to screen. The game has all of this already; flash and smoke are in
// air.js.
"use strict";

const ROOM = {};
ROOM.set = [`#version 300 es
precision highp float;
layout(location=0) in vec3 aPlace; layout(location=1) in vec3 aWay; layout(location=2) in float aKind;
uniform mat4 uEye, uModel; out vec3 vPlace, vWay, vRest; flat out int vKind;
void main() { vec4 p = uModel * vec4(aPlace, 1.); vPlace = p.xyz; vRest = aPlace; vWay = mat3(uModel) * aWay; vKind = int(aKind + .5); gl_Position = uEye * p; }`,
`#version 300 es
precision highp float; precision highp int;
in vec3 vPlace, vWay, vRest; flat in int vKind; layout(location=0) out vec4 o; uniform vec3 uAim, uGround; uniform int uShow; uniform float uFold;
${GLSL.room}${GLSL.light}
float n2(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y); }
float fbm(vec2 p) { float s = 0., w = .5; for (int i = 0; i < 5; i++) { s += w * n2(p); p = p * 2.03 + 7.1; w *= .5; } return s; }
float oak(vec2 p) { float row = floor(p.y / .118); vec2 q = vec2(p.x + hash(vec2(row, 3.)) * 9., p.y); float g = fbm(vec2(q.x * 7., q.y * 120.)) * .6 + fbm(vec2(q.x * 22., q.y * 620.)) * .4, ring = .5 + .5 * sin(q.y * 330. + fbm(vec2(q.x * 3.2, q.y * 24.) + row) * 15.); return g * .75 + ring * .25; }
float street(vec2 p, out float joint, out vec2 cell) { vec2 g = p / vec2(.112, .096); g.x += .5 * mod(floor(g.y), 2.); g += (vec2(n2(p * 9.), n2(p * 9. + 40.)) - .5) * .12; cell = floor(g); vec2 f = abs(fract(g) - .5); float e = max(f.x, f.y) + .10 * smoothstep(.32, .5, min(f.x, f.y)); joint = smoothstep(.40, .485, e); return (1. - joint) * (1. - .35 * dot(f, f) * 4.) + .13 * fbm(p * 60.); }
void main() {
  vec3 N = normalize(vWay), V = normalize(uFrom - vPlace), G = N, colour; float rough, metal = 0., ao = 1., ax = 1., ay = 1.; vec3 X = vec3(1, 0, 0), Y = vec3(0, 0, 1); vec2 p = vRest.xz;
  float w = fwidth(p.x) + fwidth(p.y), near = 1. - smoothstep(.0006, .004, w);
  if (vKind == 0) {
    if (uMood == 1) { colour = vec3(.080, .080, .083); rough = .72; N = normalize(N + vec3(n2(p * 1500.) - .5, 0, n2(p * 1500. + 50.) - .5) * .10 * near); }
    else { float row = fract(p.y / .118), gap = (1. - smoothstep(.0, .012, min(row, 1. - row))) * (1. - smoothstep(.0015, .006, fwidth(p.y))), h = oak(p), tone = hash(vec2(floor(p.y / .118), 8.)); float e = .0006; vec2 s = vec2(oak(p + vec2(e, 0)) - h, oak(p + vec2(0, e)) - h) * near;
      float worn = smoothstep(.45, .75, fbm(p * 5. + 3.)), ring = 0.; colour = mix(vec3(.0055, .0036, .0026), vec3(.022, .0125, .0072), h * .9 + .1) * (.7 + .5 * tone) * (1. - .8 * gap); rough = .36 + .22 * (1. - h) + .16 * worn; ao = 1. - .8 * gap; N = normalize(N + vec3(-s.x, 0, -s.y) * 1.1); }
  } else if (vKind == 1) {
    float j; vec2 c; float h = street(p, j, c), e = .0016, j2; vec2 c2; vec2 s = vec2(street(p + vec2(e, 0), j2, c2) - h, street(p + vec2(0, e), j2, c2) - h) / e * .0065; float wet = smoothstep(.40, .62, fbm(p * 1.7 + 2.) + j * .16);
    colour = mix(vec3(.030, .031, .034), vec3(.054, .052, .050), hash(c)) * (1. - .75 * j) * (1. - .45 * wet) * (.7 + .6 * fbm(p * 90.)); rough = mix(.62, .10, wet * wet); N = normalize(N + vec3(-s.x, 0, -s.y) * (1. - .93 * wet)); ao = 1. - .6 * j * (1. - wet);
    if (uMood == 1) { colour = vec3(.080, .080, .083); rough = .72; N = G; ao = 1.; }
  } else if (vKind == 2) { float r = length(p); X = normalize(vec3(-p.y, 0, p.x) + 1e-5); Y = vec3(p.x, 0, p.y) / max(r, 1e-4); colour = vec3(.036, .036, .040); rough = .40 + .07 * n2(vec2(r * 2600., 1.)) * near + .1 * smoothstep(.5, .8, fbm(p * 14.)); metal = .0; if (abs(N.y) > .9) N = normalize(N + Y * (n2(vec2(r * 2200., 3.)) - .5) * .07 * near); }
  else if (vKind == 3) { colour = vec3(.86, .60, .27); metal = 1.; rough = .27 + .12 * n2(vec2(atan(p.y, p.x) * 60., vRest.y * 9000.)); }
  else { colour = vec3(.30, .30, .315); metal = 1.; rough = .42; }
  if (vKind == 5) { // a wall at the edge of the light: brick, two lamps against it
    float at = atan(vRest.z, vRest.x) * 4.2, y = vRest.y; vec2 g = vec2(at / .25, y / .075); g.x += .5 * mod(floor(g.y), 2.); vec2 f = abs(fract(g) - .5); float j = smoothstep(.44, .48, f.x) + smoothstep(.38, .46, f.y); float b = hash(floor(g)); vec3 w1 = vec3(at - .9, y - 2.5, 0), w2 = vec3(at + 7.4, y - 2.2, 0), w3 = vec3(at - 7.9, y - 1.4, 0);
    float cone = exp(-pow((at - .9) / (.30 + .55 * max(0., 2.75 - y)), 2.)) * smoothstep(2.8, 2.55, y) * exp(-max(0., 2.7 - y) * .55); vec3 l = vec3(.95, .60, .30) * cone * .75 + vec3(.16, .22, .34) * exp(-dot(w2, w2) * .16) * .30 + vec3(.30, .030, .018) * exp(-dot(w3, w3) * .30) * .5 + vec3(.0028, .0034, .0048);
    if (uMood == 1) l = vec3(.42); vec3 c = mix(vec3(.105, .060, .045), vec3(.16, .095, .068), b) * (1. - .55 * min(1., j)) * (.6 + .8 * fbm(vec2(at, y) * 6.)) * l; if (uMood == 1) c = uGround; if (uShow > 0) c = vec3(.02); o = vec4(uFold > .5 ? c / (1. + max(c.r, max(c.g, c.b))) : c, 1.); return; }
  float nv = max(.02, dot(N, V)), a = rough * rough; vec3 nx = dFdx(N), ny = dFdy(N); a = sqrt(min(1., a * a + min(.18, .5 * (dot(nx, nx) + dot(ny, ny))))); rough = sqrt(a); vec3 f0 = mix(vec3(.04), colour, metal), d_ = colour * (1. - metal), c = vec3(0); X = normalize(X - N * dot(N, X)); Y = cross(N, X);
  if (vKind < 2) f0 *= .6; float shade = lit(vPlace, G); vec3 l0 = normalize(uLamp[0].xyz - vPlace); shade *= mix(.10, 1., smoothstep(.70, .93, dot(-l0, uAim)));
  for (int i = 0; i < 5; i++) { if (uLamp[i].w <= 0.) continue; vec3 d = uLamp[i].xyz - vPlace; float q = dot(d, d), f = max(0., 1. - q / (uLamp[i].w * uLamp[i].w)); vec3 l = d / sqrt(q), h = uHue[i] * f * f / (q + .02) * (i == 0 ? shade : ao); c += h * (d_ * max(0., dot(N, l)) * .3183 + brush(N, V, l, f0, max(a, .01), max(a, .01), X, Y)); }
  vec3 R = reflect(-V, N); c += d_ * around(N, 1.) * ao + around(normalize(mix(R, N, a * .6)), rough) * sheen(f0, rough, nv) * ao;
  float far = length(vPlace.xz - uFrom.xz); c = mix(uGround, c, exp(-pow(max(0., far - .5) * (uMood == 1 ? .55 : .36), 1.5))); if (uShow > 0) c = vec3(.02);
  o = vec4(uFold > .5 ? c / (1. + max(c.r, max(c.g, c.b))) : c, 1.);
}`];

ROOM.unfold = `#version 300 es
precision highp float; in vec2 vAt; out vec4 o; uniform sampler2D uA; void main() { vec3 c = texelFetch(uA, ivec2(gl_FragCoord.xy), 0).rgb; o = vec4(c / max(.004, 1. - max(c.r, max(c.g, c.b))), 1.); }`;
ROOM.corner = `#version 300 es
precision highp float; in vec2 vAt; out vec4 o; uniform highp sampler2D uDepth; uniform vec4 uLens; // near, far, tan x, tan y
uniform float uReach;
float z(vec2 u) { float d = texture(uDepth, u).r * 2. - 1.; return 2. * uLens.x * uLens.y / (uLens.y + uLens.x - d * (uLens.y - uLens.x)); }
vec3 at(vec2 u) { float d = z(u); return vec3((u * 2. - 1.) * uLens.zw * d, d); }
void main() { vec2 px = 1. / vec2(textureSize(uDepth, 0)); vec3 p = at(vAt); if (p.z > uLens.y * .6) { o = vec4(1); return; }
  vec3 r = at(vAt + vec2(px.x, 0)) - p, l = p - at(vAt - vec2(px.x, 0)), t = at(vAt + vec2(0, px.y)) - p, b = p - at(vAt - vec2(0, px.y)); vec3 n = normalize(cross(abs(t.z) < abs(b.z) ? t : b, abs(r.z) < abs(l.z) ? r : l));
  float a = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2832, s = 0.; vec2 k = uReach / p.z / uLens.zw * .5; k = min(k, vec2(.12));
  for (int i = 0; i < 14; i++) { float f = (float(i) + .5) / 14., w = a + float(i) * 2.39996; vec3 d = at(vAt + vec2(cos(w), sin(w)) * k * f) - p; float q = dot(d, d); s += max(0., dot(d, n) - .0006 - p.z * .0008) / (q + .000012) * smoothstep(uReach * uReach * 1.6, 0., q); }
  o = vec4(1. / (1. + s * uReach * .22)); }`;
ROOM.half_ = `#version 300 es
precision highp float; in vec2 vAt; out vec4 o; uniform sampler2D uA; uniform float uFirst;
vec3 f(vec2 d) { vec3 c = texture(uA, vAt + d / vec2(textureSize(uA, 0))).rgb; return uFirst > .5 ? min(c, vec3(40.)) / (1. + max(c.r, max(c.g, c.b)) * .12) : c; }
void main() { o = vec4(f(vec2(0)) * .25 + (f(vec2(1.3, 1.3)) + f(vec2(-1.3, 1.3)) + f(vec2(1.3, -1.3)) + f(vec2(-1.3, -1.3))) * .1875, 1.); }`;
ROOM.wide = `#version 300 es
precision highp float; in vec2 vAt; out vec4 o; uniform sampler2D uA, uB; uniform float uMix; void main() { vec2 d = 1.5 / vec2(textureSize(uB, 0)); vec3 c = vec3(0); for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) c += texture(uB, vAt + vec2(x, y) * d).rgb * float((2 - abs(x)) * (2 - abs(y))) / 16.; o = vec4(mix(texture(uA, vAt).rgb, c, uMix), 1.); }`;
ROOM.film = `#version 300 es
precision highp float; in vec2 vAt; out vec4 o; uniform sampler2D uA, uGlow, uCorner; uniform float uTime, uLight, uNoir, uHeat, uRaw; uniform vec4 uHot; uniform vec2 uSize;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n2(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y); }
void main() {
  vec2 u = vAt; if (uHeat > .02) { vec2 d = (u - uHot.xy) * vec2(uSize.x / uSize.y, 1.) / uHot.z; float k = exp(-d.x * d.x * 2.6) * smoothstep(-.2, .15, d.y) * exp(-max(0., d.y) * 1.3) * uHeat; vec2 q = vec2(d.x * 5., d.y * 4. - uTime * 3.2); u += (vec2(n2(q), n2(q + 31.)) - .5) * k * uHot.z * .055; }
  vec3 c = texture(uA, u).rgb; if (uRaw > .5) { o = vec4(pow(c, vec3(uRaw > 1.5 ? 1. : .4545)), 1.); return; }
  float ao = 0.; vec2 px = 1. / uSize; for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) ao += texture(uCorner, u + (vec2(x, y) - 1.5) * px).r; ao /= 16.; float bright = max(c.r, max(c.g, c.b)); c *= mix(ao, 1., smoothstep(.8, 4., bright));
  c += texture(uGlow, u).rgb * .10; c *= uLight * (1. - .38 * uNoir * pow(length((vAt - .5) * vec2(1.05, .95)) * 1.35, 2.4));
  c = c * (2.35 * c + .018) / (c * (2.3 * c + .62) + .13); c = pow(clamp(c, 0., 1.), vec3(.4545));
  float g = dot(c, vec3(.3, .59, .11)), red = smoothstep(.06, .3, c.r - max(c.g, c.b)), warm = smoothstep(.02, .22, c.r - c.b); c = mix(c, mix(vec3(g) * vec3(.985, .995, 1.02), c, clamp(.52 + .6 * red + .30 * warm, 0., 1.)), uNoir);
  c = mix(c, c * c * (3. - 2. * c), .30 + .22 * uNoir); c += (hash(gl_FragCoord.xy + fract(uTime * 7.) * 91.) - .5) * (.012 + .016 * uNoir); o = vec4(c, 1.); }`;

class Room {
  constructor(gl) {
    this.gl = gl; const need = (n) => { const e = gl.getExtension(n); if (!e) throw new Error(n); return e; }; need("EXT_color_buffer_float"); gl.getExtension("OES_texture_float_linear");
    this.set = program(gl, ...ROOM.set); 
    for (const k of ["unfold", "corner", "half_", "wide", "film"]) this[k] = program(gl, GLSL.full, ROOM[k]);
    this.empty = gl.createVertexArray();
    // shadow of the first lamp
    this.darkSize = 2048; this.dark = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.dark); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT32F, this.darkSize, this.darkSize);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.darkF = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.darkF); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.dark, 0); gl.drawBuffers([gl.NONE]);
    this.breath = new Air(gl); gl.bindVertexArray(null);
    this.build();
  }

  build() { // ground, disc, stand
    const gl = this.gl, P = [], F = [], add = (p, n, k) => (P.push(...p, ...n, k), P.length / 7 - 1); this.ranges = {};
    const part = (name, f) => { const a = F.length; f(); this.ranges[name] = [a, F.length - a]; };
    const flat = (k) => () => { const s = 9, i = [[-s, -s], [s, -s], [s, s], [-s, s]].map(([x, z]) => add([x, 0, z], [0, 1, 0], k)); F.push(i[0], i[2], i[1], i[0], i[3], i[2]); }; part("table", flat(0)); part("street", flat(1));
    const lathe = (outline, at = [0, 0, 0], sides = 128) => { for (let e = 0; e + 1 < outline.length; e++) { const [r0, y0, k] = outline[e], [r1, y1] = outline[e + 1], n = V.unit([y0 - y1, r1 - r0, 0]).map((v) => -v), b = P.length / 7; for (let i = 0; i <= sides; i++) { const a = i / sides * 6.28318, c = Math.cos(a), s = Math.sin(a); for (const [r, y] of [[r0, y0], [r1, y1]]) add([at[0] + r * c, at[1] + y, at[2] + r * s], [n[0] * c, n[1], n[0] * s], k); } for (let i = 0; i < sides; i++) { const q = b + i * 2; F.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } } };
    part("disc", () => lathe([[0.001, 0.014, 2], [0.196, 0.014, 2], [0.1975, 0.0132, 3], [0.1990, 0.0118, 3], [0.1995, 0.0100, 3], [0.1990, 0.0082, 3], [0.1975, 0.0070, 2], [0.1965, 0.0006, 2], [0.1965, 0, 2]]));
    part("wall", () => lathe([[4.2, 0, 5], [4.2, 5, 5]], [0, 0, 0], 96));
    const bar = (a, b, r, n = 20) => { const d = V.unit(V.sub(b, a)), x = V.unit(V.cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), y = V.cross(d, x), s = P.length / 7; for (let i = 0; i <= n; i++) { const t = i / n * 6.28318, w = V.add(V.mul(x, Math.cos(t)), V.mul(y, Math.sin(t))); add(V.mad(a, w, r), w, 4); add(V.mad(b, w, r), w, 4); } for (let i = 0; i < n; i++) { const q = s + i * 2; F.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } };
    this.stand = (posts) => { const a = F.length; for (const [x, top, wide] of posts) { bar([x, 0.013, 0], [x, top - 0.012, 0], 0.0024); bar([x, top - 0.012, -wide], [x, top - 0.012, wide], 0.0024); for (const s of [-1, 1]) bar([x, top - 0.0135, s * wide], [x, top + 0.004, s * wide], 0.0024); lathe([[0.001, 0.0185, 4], [0.0085, 0.0185, 4], [0.0095, 0.0175, 4], [0.0095, 0.014, 4]], [x, 0, 0], 32); } this.ranges.stand = [a, F.length - a]; this.upload(P, F); };
  }
  upload(P, F) { const gl = this.gl; this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(P), gl.STATIC_DRAW); [[0, 3, 0], [1, 3, 12], [2, 1, 24]].forEach(([i, n, o]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 28, o); }); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(F), gl.STATIC_DRAW); gl.bindVertexArray(null); }

  size(w, h) {
    if (this.w === w && this.h === h) return; const gl = this.gl; this.w = w; this.h = h; for (const t of this.made || []) t(); this.made = [];
    const tex = (kind, w, h, soft) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, kind, w, h); const f = soft ? gl.LINEAR : gl.NEAREST; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); this.made.push(() => gl.deleteTexture(t)); return t; };
    const frame = (colour, depth, extra) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); if (colour) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, colour, 0); if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0); extra?.(); this.made.push(() => gl.deleteFramebuffer(f)); return f; };
    const store = (kind, where) => { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, this.samples, kind, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, where, gl.RENDERBUFFER, r); this.made.push(() => gl.deleteRenderbuffer(r)); };
    this.samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES)); this.many = frame(null, null, () => { store(gl.RGBA16F, gl.COLOR_ATTACHMENT0); store(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT); });
    this.folded = tex(gl.RGBA16F, w, h); this.depth = tex(gl.DEPTH_COMPONENT24, w, h); this.one = frame(this.folded, this.depth); this.light = tex(gl.RGBA16F, w, h, true); this.open = frame(this.light, this.depth); this.cornerT = tex(gl.R8, w, h, true); this.cornerF = frame(this.cornerT);
    this.glow = []; for (let i = 0, a = w, b = h; i < 6; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); const down = tex(gl.RGBA16F, a, b, true), up = tex(gl.RGBA16F, a, b, true); this.glow.push({ w: a, h: b, down, up, downF: frame(down), upF: frame(up) }); }
  }

  pass(p, to, w, h, images, set) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, to); gl.viewport(0, 0, w, h); gl.useProgram(p.p); Object.entries(images).forEach(([n, t], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(p.at[n], i); }); set?.(p.at); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3); }

  startShadow() { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, this.darkF); gl.viewport(0, 0, this.darkSize, this.darkSize); gl.depthMask(true); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.clear(gl.DEPTH_BUFFER_BIT); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.1, 2); }
  start(ground) { const gl = this.gl; gl.disable(gl.POLYGON_OFFSET_FILL); gl.bindFramebuffer(gl.FRAMEBUFFER, this.many); gl.viewport(0, 0, this.w, this.h); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clearColor(...ground, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.disable(gl.BLEND); }

  things(view, list, shadow) { // ground, disc, stand with a matrix each
    const gl = this.gl, p = this.set, u = p.at; gl.useProgram(p.p); gl.uniformMatrix4fv(u.uEye, false, shadow ? view.cast : view.eye); gl.uniform3fv(u.uFrom, view.from); gl.uniform4fv(u.uLamp, view.lamps.flat()); gl.uniform3fv(u.uHue, view.hues.flat()); gl.uniformMatrix4fv(u.uCast, false, view.cast); gl.uniform1i(u.uMood, view.mood); gl.uniform1f(u.uRoom, view.room); gl.uniform1f(u.uGrain, view.grain); gl.uniform3fv(u.uAim, view.aim); gl.uniform3fv(u.uGround, view.ground); gl.uniform1i(u.uShow, view.show); gl.uniform1f(u.uFold, shadow ? 0 : 1);
    if (!shadow) { gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, view.dark); } gl.uniform1i(u.uDark, 4); if (shadow) { gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, null); }
    gl.bindVertexArray(this.vao); for (const [name, m] of list) { const [a, n] = this.ranges[name]; gl.uniformMatrix4fv(u.uModel, false, m); gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_INT, a * 4); }
  }

  resolve() {
    const gl = this.gl; gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.many); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.one); gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.disable(gl.CULL_FACE); this.pass(this.unfold, this.open, this.w, this.h, { uA: this.folded });
  }

  develop(view, more) {
    const gl = this.gl, { w, h } = this; gl.disable(gl.BLEND); this.pass(this.corner, this.cornerF, w, h, { uDepth: this.depth }, (u) => { gl.uniform4f(u.uLens, view.near, view.far, view.tan[0], view.tan[1]); gl.uniform1f(u.uReach, 0.022); });
    let from = this.light; this.glow.forEach((g, i) => { this.pass(this.half_, g.downF, g.w, g.h, { uA: from }, (u) => gl.uniform1f(u.uFirst, i ? 0 : 1)); from = g.down; });
    let last = this.glow.at(-1).down; for (let i = this.glow.length - 2; i >= 0; i--) { const g = this.glow[i]; this.pass(this.wide, g.upF, g.w, g.h, { uA: g.down, uB: last }, (u) => gl.uniform1f(u.uMix, 0.62)); last = g.up; }
    this.pass(this.film, null, w, h, { uA: this.light, uGlow: last, uCorner: this.cornerT }, (u) => { gl.uniform1f(u.uTime, more.time); gl.uniform1f(u.uLight, more.light); gl.uniform1f(u.uNoir, view.mood ? 0 : 1); gl.uniform1f(u.uHeat, more.heat); gl.uniform4f(u.uHot, ...more.hot); gl.uniform1f(u.uRaw, more.raw); gl.uniform2f(u.uSize, w, h); });
  }
}
