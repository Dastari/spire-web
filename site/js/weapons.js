// The Škorpion vz. 61: model, materials, movements. Put together by pipeline/arms.py
// from weapons/js, so change it there and not here.
const WEAPONS = (() => {
/** The city's own files, blobs or base64 text, given as an answer from the web. */
const fetch = async (name) => {
  const file = await district["arms-" + name];
  return new Response(file instanceof Blob ? file : Uint8Array.from(atob(file), (c) => c.charCodeAt(0)));
};
// Small mathematics: vectors are arrays of 3, turns are quaternions [x, y, z, w],
// places are column-major 4 x 4 matrices.

const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  mad: (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  unit: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  mix: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
};

const Q = {
  one: () => [0, 0, 0, 1],
  axis(a, r) { const s = Math.sin(r / 2), u = V.unit(a); return [u[0] * s, u[1] * s, u[2] * s, Math.cos(r / 2)]; },
  mul: (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]],
  back: (q) => [-q[0], -q[1], -q[2], q[3]],
  unit(q) { const l = Math.hypot(...q) || 1; return q.map((v) => v / l); },
  turn(q, v) { const u = [q[0], q[1], q[2]], t = V.mul(V.cross(u, v), 2); return V.add(V.add(v, V.mul(t, q[3])), V.cross(u, t)); },
  mix(a, b, t) {
    let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], s = 1;
    if (d < 0) { d = -d; s = -1; }
    let x = 1 - t, y = t * s;
    if (d < 0.9995) { const w = Math.acos(d), k = Math.sin(w); x = Math.sin((1 - t) * w) / k; y = Math.sin(t * w) / k * s; }
    return Q.unit([a[0] * x + b[0] * y, a[1] * x + b[1] * y, a[2] * x + b[2] * y, a[3] * x + b[3] * y]);
  },
  // Muzzle up, muzzle to the left, top to the right, in degrees: pitch, yaw, roll.
  aim(p, y, r) { const k = Math.PI / 180; return Q.mul(Q.mul(Q.axis([0, 1, 0], y * k), Q.axis([0, 0, 1], p * k)), Q.axis([1, 0, 0], r * k)); },
  of(m) { // from the turning part of a matrix
    const a = m[0], b = m[1], c = m[2], d = m[4], e = m[5], f = m[6], g = m[8], h = m[9], i = m[10], t = a + e + i;
    let q;
    if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(f - h) / s, (g - c) / s, (b - d) / s, s / 4]; }
    else if (a > e && a > i) { const s = Math.sqrt(1 + a - e - i) * 2; q = [s / 4, (b + d) / s, (g + c) / s, (f - h) / s]; }
    else if (e > i) { const s = Math.sqrt(1 + e - a - i) * 2; q = [(b + d) / s, s / 4, (f + h) / s, (g - c) / s]; }
    else { const s = Math.sqrt(1 + i - a - e) * 2; q = [(g + c) / s, (f + h) / s, s / 4, (b - d) / s]; }
    return Q.unit(q);
  },
};

const M = {
  one: () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
  put(p, q = [0, 0, 0, 1], k = 1) {
    const [x, y, z, w] = q;
    return [(1 - 2 * (y * y + z * z)) * k, 2 * (x * y + z * w) * k, 2 * (x * z - y * w) * k, 0,
      2 * (x * y - z * w) * k, (1 - 2 * (x * x + z * z)) * k, 2 * (y * z + x * w) * k, 0,
      2 * (x * z + y * w) * k, 2 * (y * z - x * w) * k, (1 - 2 * (x * x + y * y)) * k, 0, p[0], p[1], p[2], 1];
  },
  mul(a, b) {
    const o = new Array(16);
    for (let c = 0; c < 16; c += 4) for (let r = 0; r < 4; r++) o[c + r] = a[r] * b[c] + a[r + 4] * b[c + 1] + a[r + 8] * b[c + 2] + a[r + 12] * b[c + 3];
    return o;
  },
  all: (...m) => m.reduce(M.mul),
  about: (p, q) => M.mul(M.put(p, q), M.put(V.mul(p, -1))),
  point: (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]],
  way: (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2], m[1] * p[0] + m[5] * p[1] + m[9] * p[2], m[2] * p[0] + m[6] * p[1] + m[10] * p[2]],
  at: (m) => [m[12], m[13], m[14]],
  back(m) { // of a turn and a move only
    const p = M.at(m), r = [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0];
    return [...r, -(m[0] * p[0] + m[1] * p[1] + m[2] * p[2]), -(m[4] * p[0] + m[5] * p[1] + m[6] * p[2]), -(m[8] * p[0] + m[9] * p[1] + m[10] * p[2]), 1];
  },
  rows: (r) => [r[0][0], r[1][0], r[2][0], 0, r[0][1], r[1][1], r[2][1], 0, r[0][2], r[1][2], r[2][2], 0, r[0][3], r[1][3], r[2][3], 1],
  mix: (a, b, t) => M.put(V.mix(M.at(a), M.at(b), t), Q.mix(Q.of(a), Q.of(b), t)),
  look(eye, at, up = [0, 1, 0]) {
    const f = V.unit(V.sub(at, eye)), s = V.unit(V.cross(f, up)), u = V.cross(s, f);
    return [s[0], u[0], -f[0], 0, s[1], u[1], -f[1], 0, s[2], u[2], -f[2], 0, -V.dot(s, eye), -V.dot(u, eye), V.dot(f, eye), 1];
  },
  lens(fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2);
    return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0];
  },
};
// The gun, its magazines, cartridges and the gloves: loading and drawing.
//
//   const arms = await Arms.load(gl, "data/");
//   arms.begin(view)               camera, lamps, shadow
//   arms.draw("gun", places)       places: { node: matrix } in the world
//   arms.glove(right, bones)
//
// The shader takes lamps as the game does: five of them, xyz and reach, with
// their colour, and the reflections from `around()`. In the game `around()`
// reads its cube picture, here it is a painted room.

const GLSL = {
  shape: `#version 300 es
precision highp float;
layout(location=0) in vec4 aPlace; layout(location=1) in float aKind; layout(location=2) in vec2 aPicture; layout(location=3) in vec2 aWay;
layout(location=4) in vec4 aBone; layout(location=5) in vec4 aWeight;
uniform mat4 uEye, uModel; uniform vec4 uBox; uniform mat4 uBones[17]; uniform bool uSkin; uniform int uSleeve;
out vec3 vPlace, vWay, vRest; out vec2 vPicture; flat out int vKind;
vec3 way(vec2 e) { vec3 n = vec3(e, 1. - abs(e.x) - abs(e.y)); if (n.z < 0.) n.xy = (1. - abs(n.yx)) * vec2(n.x >= 0. ? 1. : -1., n.y >= 0. ? 1. : -1.); return normalize(n); }
void main() {
  vec4 p = vec4(uBox.xyz + aPlace.xyz * uBox.w, 1.); vec3 n = way(aWay); vRest = p.xyz;
  if (uSkin) { ivec4 b = ivec4(aBone * 255. + .5); mat4 m = uBones[b.x] * aWeight.x + uBones[b.y] * aWeight.y + uBones[b.z] * aWeight.z + uBones[b.w] * aWeight.w; m /= max(1e-4, dot(aWeight, vec4(1))); p = m * p; p /= p.w; n = mat3(m) * n; }
  p = uModel * p; vPlace = p.xyz; vWay = mat3(uModel) * n; vPicture = aPicture; vKind = uSkin ? (gl_VertexID < uSleeve ? 16 : 17) : int(aKind * 255. + .5);
  gl_Position = uEye * p;
}`,
  shadow: `#version 300 es
precision mediump float; void main() {}`,
  // Only the outline, with all nodes of a part at once.
  outline: `#version 300 es
layout(location=0) in vec4 aPlace; layout(location=6) in float aNode;
uniform mat4 uEye, uNodes[12];
void main() { gl_Position = uEye * (uNodes[int(aNode * 255. + .5)] * vec4(aPlace.xyz, 1.)); }`,

  // The room that shows in the metal: a lamp, a blind, the street.
  room: `
uniform int uMood; uniform float uRoom;
float pane(vec3 d, vec3 to, vec3 up, vec2 half_, float soft) {
  float f = dot(d, to); if (f <= 0.02) return 0.;
  vec3 s = normalize(cross(up, to)), u = cross(to, s); vec2 q = vec2(dot(d, s), dot(d, u)) / f;
  vec2 e = smoothstep(half_ + soft, max(half_ - soft, vec2(-.0)) , abs(q));
  return e.x * e.y * min(1., (half_.x / (half_.x + soft * .7)) * (half_.y / (half_.y + soft * .7)) * 1.15) * smoothstep(.02, .25, f);
}
vec3 around(vec3 d, float rough) {
  float s = .012 + rough * rough * .95 + rough * .10;
  if (uMood == 1) { // a plain studio
    vec3 c = mix(vec3(.10, .10, .11), vec3(.34, .35, .37), smoothstep(-.5, .9, d.y));
    c += vec3(3.4, 3.35, 3.2) * pane(d, normalize(vec3(-.25, .8, -.55)), vec3(0, 0, 1), vec2(.62, .34), s);
    c += vec3(1.5, 1.6, 1.8) * pane(d, normalize(vec3(.3, .25, .92)), vec3(0, 1, 0), vec2(.20, .75), s);
    c += vec3(1.1, 1.05, 1.0) * pane(d, normalize(vec3(-.95, .12, -.3)), vec3(0, 1, 0), vec2(.16, .6), s);
    return c * uRoom;
  }
  vec3 c = mix(vec3(.0030, .0032, .0040), vec3(.0085, .0105, .0150), smoothstep(-.3, .8, d.y));
  c += vec3(.042, .056, .082) * exp(-pow((d.y - .06) / (.16 + s * .8), 2.)) * (.5 + .5 * smoothstep(-1., 1., d.z));
  c += vec3(.20, .27, .40) * pane(d, normalize(vec3(.25, .42, -.88)), vec3(0, 1, 0), vec2(.62, .16), s + .05); // the street's glow in a far window
  c += vec3(4.6, 3.05, 1.55) * pane(d, normalize(vec3(-.30, .84, -.46)), vec3(0, 0, 1), vec2(.30, .055), s);
  float slats = 0.; for (int i = 0; i < 6; i++) slats += pane(d, normalize(vec3(.42, .10 + float(i) * .095, .86)), vec3(0, 1, 0), vec2(.30, .020), s * .8);
  c += vec3(.80, 1.02, 1.42) * slats;
  c += vec3(.34, .030, .018) * pane(d, normalize(vec3(-.62, .05, .78)), vec3(0, 1, 0), vec2(.05, .34), s);
  c += vec3(.11, .12, .15) * pane(d, normalize(vec3(.90, .06, -.42)), vec3(0, 1, 0), vec2(.10, .42), s);
  c += vec3(.36, .46, .66) * pane(d, normalize(vec3(-.93, .20, .32)), vec3(0, 1, 0), vec2(.035, .55), s);
  return c * uRoom;
}`,
  light: `
uniform vec4 uLamp[5]; uniform vec3 uHue[5]; uniform vec3 uFrom; uniform mat4 uCast; uniform highp sampler2DShadow uDark; uniform float uGrain;
const vec2 DISC[12] = vec2[](vec2(-.326,-.406),vec2(-.840,-.074),vec2(-.696,.457),vec2(-.203,.621),vec2(.962,-.195),vec2(.473,-.480),vec2(.519,.767),vec2(.185,-.893),vec2(.507,.064),vec2(.896,.412),vec2(-.322,-.933),vec2(-.792,-.598));
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float lit(vec3 p, vec3 n) { // the first lamp throws the hard shadow
  vec3 l = normalize(uLamp[0].xyz - p); vec4 q = uCast * vec4(p + n * (.0006 + .0010 * (1. - max(0., dot(n, l)))), 1.); vec3 c = q.xyz / q.w * .5 + .5;
  if (q.w <= 0. || c.z >= 1. || any(lessThan(c.xy, vec2(0))) || any(greaterThan(c.xy, vec2(1)))) return 1.;
  float a = hash(gl_FragCoord.xy + uGrain) * 6.283, s = 0.; mat2 r = mat2(cos(a), sin(a), -sin(a), cos(a));
  for (int i = 0; i < 12; i++) s += texture(uDark, vec3(c.xy + r * DISC[i] * .00115, c.z - .00012));
  return s / 12.;
}
vec3 brush(vec3 n, vec3 v, vec3 l, vec3 f0, float ax, float ay, vec3 t, vec3 b) { // stretched highlight (GGX)
  vec3 h = l + v; h /= max(1e-6, length(h)); float nl = max(0., dot(n, l)), nv = clamp(dot(n, v), 1e-3, 1.), nh = clamp(dot(n, h), 0., 1.), vh = clamp(dot(v, h), 0., 1.); // a hair above 1 and pow() below is no number
  float x = dot(t, h) / ax, y = dot(b, h) / ay, d = x * x + y * y + nh * nh; float D = 1. / (3.14159 * ax * ay * d * d);
  float gv = nl * length(vec3(ax * dot(t, v), ay * dot(b, v), nv)), gn = nv * length(vec3(ax * dot(t, l), ay * dot(b, l), nl));
  return (f0 + (1. - f0) * pow(1. - vh, 5.)) * D * .5 / max(1e-5, gv + gn) * nl;
}
vec3 sheen(vec3 f0, float rough, float nv) { vec4 r = rough * vec4(-1, -.0275, -.572, .022) + vec4(1, .0425, 1.04, -.04); float a = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y; vec2 ab = vec2(-1.04, 1.04) * a + r.zw; return f0 * ab.x + ab.y; }`,
};

// `room` gives vec3 around(vec3 direction, float rough): what shows in the metal.
const metal = (room) => `#version 300 es
precision highp float; precision highp sampler2DArray; precision highp int;
in vec3 vPlace, vWay, vRest; in vec2 vPicture; flat in int vKind;
uniform sampler2D uColour, uSurface, uRelief; uniform sampler2DArray uFine; uniform float uScale, uSize; uniform int uShow; uniform float uHeat, uClose, uFold, uSoft, uCalm;
layout(location=0) out vec4 oColour;
${room}${GLSL.light}
// for each material: which fine layer, its tile in mm, depth, how brushed, varnish
const vec4 FINE[18] = vec4[](vec4(0,14,.26,0),vec4(1,11,.30,.45),vec4(0,14,.4,0),vec4(1,7,.26,.35),vec4(0,12,.34,.15),vec4(1,9,.3,.5),vec4(2,16,.40,0),vec4(0,12,.36,0),vec4(1,10,.42,.62),vec4(0,9,.4,.3),vec4(3,8,.9,0),vec4(1,6,.16,.25),vec4(1,6,.14,.2),vec4(0,6,.3,0),vec4(3,5,.8,0),vec4(3,16,.8,0),vec4(4,13,.8,0),vec4(3,14,.5,0));
float band(float x, float w) { return smoothstep(w, w * .4, abs(x)); }
float near_(vec3 q) { return 1. - smoothstep(.2, .8, length(fwidth(q))); }
void main() {
  vec3 N = normalize(vWay), V = normalize(uFrom - vPlace); if (!gl_FrontFacing) N = -N;
  vec2 uv = vPicture; vec3 colour; float ao = 1., rough, metal, h = 0.; vec4 kind = FINE[vKind];
  vec3 dx = dFdx(vPlace), dy = dFdy(vPlace); vec2 mm;
  vec2 slope = vec2(0); vec3 T, B;
  float fuzz = 0.;
  if (vKind > 15) { // glove leather with three stitched ridges on its back; coat cloth in a twill
    mm = vKind == 17 ? vec2(atan(vRest.z, vRest.y) * 41., vRest.x * 1000.) : vRest.xz * 1000.; if (vKind == 16) { vec3 w = abs(normalize(cross(dFdx(vRest), dFdy(vRest)))); if (w.y < max(w.x, w.z)) mm = w.x > w.z ? vRest.zy * 1000. : vRest.xy * 1000.; }
    vec2 d1 = dFdx(mm), d2 = dFdy(mm); if (vKind == 17 && abs(d1.x) + abs(d2.x) > 40.) { d1 = vec2(0, 1); d2 = vec2(1, 0); }
    vec3 p2 = cross(dy, N), p1 = cross(N, dx); T = p2 * d1.x + p1 * d2.x; B = p2 * d1.y + p1 * d2.y; float k = inversesqrt(max(1e-20, max(dot(T, T), dot(B, B)))); T *= k; B *= k; metal = 0.;
    if (vKind == 16) {
      vec4 wr = texture(uFine, vec3(mm / 88., 4.)), w2 = texture(uFine, vec3(mm.yx / 41. + .3, 3.)); slope += (wr.xy * 2. - 1.) * .13 + (w2.xy * 2. - 1.) * .30; colour = vec3(.0125, .0108, .0102) * (.6 + .8 * w2.z); rough = .64 + .16 * (w2.z - .5); vec3 q = vRest * 1000.;
      for (int i = 0; i < 3; i++) { vec2 e = vec2(-88., float(i) * 21. - 21.), s = vec2(-34., e.y * .62), d = s - e; if (q.y < 0.) break; float t = clamp(dot(q.xz - e, d) / dot(d, d), 0., 1.); vec2 o = q.xz - e - d * t; float far = length(o), ridge = band(far, 1.5), th = step(.42, fract(t * 24.)) * band(far, .38); slope += vec2(0., clamp(o.y, -1., 1.)) * ridge * .55; h += ridge; colour = mix(colour, vec3(.060, .050, .038), th * near_(q)); }
      float hem = band(q.x - 43., 1.1) + band(q.x - 47.5, .5); ao -= .45 * min(1., hem); rough += .1 * min(1., hem);
    } else {
      colour = vec3(.0062, .0062, .0076); rough = .90; fuzz = 1.; float w = sin((mm.x + mm.y) * 3.6) * .5 + .5, cl = 1. - smoothstep(.25, 1.2, length(fwidth(mm))); slope += vec2(.35, .35) * (w - .5) * cl; ao *= 1. - .35 * w * cl; float cuff = band(mm.y - 58., .5) + band(mm.y - 84., .5) + band(mm.y - 86.5, .4); ao *= 1. - .5 * min(1., cuff);
    }
  } else {
    vec2 d1 = dFdx(uv), d2 = dFdy(uv); vec3 p2 = cross(dy, N), p1 = cross(N, dx);
    T = p2 * d1.x + p1 * d2.x; B = p2 * d1.y + p1 * d2.y; float k = inversesqrt(max(1e-30, max(dot(T, T), dot(B, B)))); T *= k; B *= k;
    if (uClose > .5) { vec3 e = vec3(dot(V, T), dot(V, B), dot(V, N)); float z = texture(uRelief, uv).b; uv += -e.xy / max(.35, e.z) * (.5 - z) * -.8 * uScale / uSize; }
    vec3 s = texture(uSurface, uv).rgb; colour = pow(texture(uColour, uv).rgb, vec3(2.2)); ao = s.r; rough = s.g; metal = s.b;
    vec3 r = texture(uRelief, uv).rgb; slope = (r.rg * 2. - 1.) * 1.0; h = r.b; mm = uv * uSize / uScale;
  }
  T -= N * dot(N, T); if (dot(T, T) < 1e-12) T = cross(N, vec3(.36, .48, .8)); T = normalize(T); B -= N * dot(N, B); if (dot(B, B) < 1e-12) B = cross(N, T); B = normalize(B); if (abs(dot(T, B)) > .98) B = cross(N, T);
  vec3 fp = vec3(mm / kind.y, kind.x); if (vKind == 6) fp.xy = fp.yx;
  vec4 f = texture(uFine, fp); float near = 1. - smoothstep(.25, 1.4, length(fwidth(mm)) * 2.);
  slope += (f.xy * 2. - 1.) * kind.z * near; rough = clamp(rough + (f.w - .5) * .30 * mix(.5, 1., near) * kind.z * 1.4, .05, 1.); colour *= 1. + (f.z - .5) * .35 * near * step(.5, abs(float(vKind) - 11.));
  vec3 G = N; N = normalize(N + T * slope.x + B * slope.y);
  // highlights that are smaller than a pixel spread out instead of sparkling
  vec3 nx = dFdx(N), ny = dFdy(N); float spread = min(.18, .5 * (dot(nx, nx) + dot(ny, ny))); float a = sqrt(min(1., rough * rough * rough * rough + spread)); rough = sqrt(a);
  if (dot(N, V) < .02) N = normalize(N + V * (.02 - dot(N, V)));
  float nv = clamp(dot(N, V), .02, 1.); vec3 f0 = mix(vec3(.04), colour, metal), flat_ = colour * (1. - metal);
  float ax = a * (1. + kind.w), ay = a * (1. - kind.w * .6); vec3 X = normalize(cross(B, N)), Y = cross(N, X);
  float coat = vKind == 6 ? 1. : 0.; float shade = lit(vPlace, G);
  vec3 diffuse = vec3(0), shine = vec3(0), gloss = vec3(0);
  for (int i = 0; i < 5; i++) {
    vec3 d = uLamp[i].xyz - vPlace; float q = dot(d, d); if (uLamp[i].w <= 0.) continue; vec3 l = d / sqrt(q); float fade = max(0., 1. - q / (uLamp[i].w * uLamp[i].w));
    vec3 c = uHue[i] * fade * fade / (q + uSoft) * (i == 0 ? shade : mix(1., ao, .75)); if (dot(G, l) < -.05) continue;
    diffuse += c * max(0., dot(N, l)) * .3183; shine += c * brush(N, V, l, f0, max(.012, ax), max(.012, ay), X, Y);
    if (coat > 0.) gloss += c * brush(normalize(G + (N - G) * .22), V, l, vec3(.04), .026, .026, X, Y);
  }
  float open = clamp(pow(nv + ao, exp2(-16. * a - 1.)) - 1. + ao, 0., 1.); vec3 R = reflect(-V, N); R = normalize(mix(R, N, a * .5));
  open *= smoothstep(-.35, .15, dot(R, G)); diffuse += around(N, 1.) * ao * 1.2; shine += around(R, rough) * sheen(f0, rough, nv) * open;
  // A whole flat side that mirrors a lamp would be white. uCalm holds that back and leaves the rest as it is.
  shine /= 1. + uCalm * max(shine.r, max(shine.g, shine.b)); gloss /= 1. + uCalm * max(gloss.r, max(gloss.g, gloss.b));
  vec3 c = flat_ * diffuse + shine;
  if (coat > 0.) { vec3 g = normalize(G + (N - G) * .22); float fr = .04 + .96 * pow(1. - clamp(dot(g, V), 0., 1.), 5.); c = c * (1. - fr) + gloss + around(reflect(-V, g), .14) * fr * open; }
  if (fuzz > 0.) c += (diffuse * 3.1416 + around(N, 1.)) * vec3(.011, .0115, .014) * pow(1. - nv, 2.5) * ao;
  if (uHeat > 0. && vKind == 4) c += vec3(1., .16, .03) * uHeat * smoothstep(.05, 0., -vRest.x) * .05;
  if (uShow == 1) c = colour; else if (uShow == 2) c = vec3(rough); else if (uShow == 3) c = vec3(metal); else if (uShow == 4) c = N * .5 + .5; else if (uShow == 5) c = vec3(h); else if (uShow == 6) c = vec3(ao); else if (uShow == 7) c = vec3(.18) * (.25 + .75 * max(0., dot(N, normalize(vec3(-.3, .8, -.5)))));
  c = clamp(c, 0., 180.); // a small float picture holds no more, and one point too bright would spread in the glow
  // Folded so that bright edges stay smooth where the samples are mixed. In the game the
  // alpha tells its film look to leave a colour as it is, as it does for skin: brass and wood.
  float top = max(colour.r, max(colour.g, colour.b)), own = top > .02 ? smoothstep(.3, .6, 1. - min(colour.r, min(colour.g, colour.b)) / top) : 0.;
  oColour = uFold > .5 ? vec4(c / (1. + max(c.r, max(c.g, c.b))), 1.) : vec4(c, 1. - .9 * own);
}`;

// Fine surfaces that repeat, made on the graphics card at the start: oxide,
// tool marks, wood fibre, grit, leather. Slope, height, roughness.
GLSL.full = `#version 300 es
out vec2 vAt; void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vAt = p; gl_Position = vec4(p * 2. - 1., 0., 1.); }`;
GLSL.fine = `#version 300 es
precision highp float; in vec2 vAt; out vec4 o; uniform int uLayer, none; // none: always 0. Loops up to 5 + none are not written out by the driver, so the program is built in a second and not in thirteen
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n2(vec2 p, vec2 per) { vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); vec2 a = mod(i, per), b = mod(i + 1., per); return mix(mix(hash(a), hash(vec2(b.x, a.y)), f.x), mix(hash(vec2(a.x, b.y)), hash(b), f.x), f.y); }
float fbm(vec2 p, vec2 per) { float s = 0., w = .5; for (int i = 0; i < 5 + none; i++) { s += w * n2(p, per); p = p * 2. + 0.; per *= 2.; w *= .5; } return s; }
float cells(vec2 p, vec2 per) { vec2 i = floor(p); float a = 9., b = 9.; for (int y = -1; y < 2 + none; y++) for (int x = -1; x < 2 + none; x++) { vec2 c = i + vec2(x, y), k = mod(c, per); float d = length(c + vec2(hash(k), hash(k + 57.)) * .85 - p); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return b - a; }
float hair(vec2 p, float per, float seed) { float s = 0.; for (int k = 0; k < 3 + none; k++) { float a = float(k) * 1. - 1.; vec2 q = vec2(p.x * per, p.y * per + p.x * per * a); vec2 i = floor(q * vec2(.25, 1.)); float r = hash(mod(i, vec2(per * .25, per)) + seed + float(k) * 13.); s = max(s, step(.93, r) * smoothstep(.5, .1, abs(fract(q.y) - .5)) * r); } return s; }
float height(vec2 p) {
  if (uLayer == 0) return .55 * fbm(p * 24., vec2(24)) + .35 * fbm(p * 96., vec2(96)) - .05 * hair(p, 64., 3.);
  if (uLayer == 1) return .65 * n2(p * vec2(3., 84.), vec2(3., 84.)) + .40 * n2(p * vec2(8., 200.), vec2(8., 200.)) + .10 * fbm(p * 40., vec2(40)) - .04 * hair(p, 48., 9.);
  if (uLayer == 2) return .8 * n2(p * vec2(4., 70.), vec2(4., 70.)) + .5 * n2(p * vec2(10., 180.), vec2(10., 180.)) + .1 * fbm(p * 30., vec2(30));
  if (uLayer == 3) return .55 * fbm(p * 70., vec2(70)) + .55 * smoothstep(.0, .5, cells(p * 64., vec2(64))) * .5 + .2 * fbm(p * 12., vec2(12));
  return .75 * smoothstep(.02, .42, cells(p * 26. + .35 * n2(p * 13., vec2(13)), vec2(26))) + .22 * smoothstep(0., .5, cells(p * 74., vec2(74))) + .12 * fbm(p * 12., vec2(12));
}
void main() { float e = 1. / 512., k = uLayer == 4 ? .055 : uLayer == 3 ? .034 : .030; float H[5]; for (int i = 0; i < 5 + none; i++) H[i] = height(vAt + vec2(i == 1 ? e : i == 2 ? -e : 0., i == 3 ? e : i == 4 ? -e : 0.)); float h = H[0], x = H[1] - H[2], y = H[3] - H[4];
  o = vec4(clamp(-vec2(x, y) * k / (2. * e) * .25, -1., 1.) * .5 + .5, h, uLayer == 4 ? .8 - .55 * h : .25 + .5 * h); }`;
GLSL.relief = `#version 300 es
precision highp float; in vec2 vAt; out vec4 o; uniform sampler2D uFrom_; uniform float uStep; // slope in mm per mm for one pixel
void main() { ivec2 i = ivec2(gl_FragCoord.xy), m = textureSize(uFrom_, 0) - 1;
  #define H(x, y) texelFetch(uFrom_, clamp(i + ivec2(x, y), ivec2(0), m), 0).r
  float x = (H(1, 0) - H(-1, 0)) * 2. + H(1, 1) - H(-1, 1) + H(1, -1) - H(-1, -1), y = (H(0, 1) - H(0, -1)) * 2. + H(1, 1) - H(1, -1) + H(-1, 1) - H(-1, -1);
  o = vec4(clamp(-vec2(x, y) * uStep / 8., -1., 1.) * .5 + .5, H(0, 0), 1.); }`;

// Starts building a program. What is in it is asked for when it is first used: the answer waits until it is done, so give `built` some time before.
function program(gl, vertex, fragment) {
  const p = gl.createProgram(), shaders = [];
  for (const [kind, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const s = gl.createShader(kind); gl.shaderSource(s, text); gl.compileShader(s);
    gl.attachShader(p, s); shaders.push(s);
  }
  gl.linkProgram(p); let places = null;
  return { p, get at() {
    if (places) return places;
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(shaders.map((s) => gl.getShaderInfoLog(s)).join("\n") + gl.getProgramInfoLog(p));
    places = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const u = gl.getActiveUniform(p, i); places[u.name.replace("[0]", "")] = gl.getUniformLocation(p, u.name); }
    return places;
  } };
}
async function built(gl, ...programs) {
  const quick = gl.getExtension("KHR_parallel_shader_compile");
  if (quick) while (!gl.isContextLost() && programs.some(({ p }) => !gl.getProgramParameter(p, quick.COMPLETION_STATUS_KHR))) await new Promise((ok) => setTimeout(ok, 15));
}

// Planes of a file, each [from, bytes a corner, to], woven into one row a corner.
function weave(b, start, n, planes, step) { const o = new Uint8Array(n * step); for (const [from, bytes, to] of planes) for (let i = 0, a = start + from, c = to; i < n; i++, a += bytes, c += step) for (let k = 0; k < bytes; k++) o[c + k] = b[a + k]; return o; }

class Arms {
  static async load(gl, from = "data/", { room = GLSL.room, set } = {}) {
    const a = new Arms(); a.gl = gl; a.set = set;
    const bytes = async (f) => new Uint8Array(await new Response((await fetch(from + f)).body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
    const image = async (f) => createImageBitmap(await (await fetch(from + f)).blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
    const files = ["gun", "ammo"].flatMap((s) => ["colour", "surface", "height"].map((k) => `skorpion-${s}-${k}.webp`));
    a.metal = program(gl, GLSL.shape, metal(room)); a.cast = program(gl, GLSL.shape, GLSL.shadow); a.whole = program(gl, GLSL.outline, GLSL.shadow);
    a.fineP = program(gl, GLSL.full, GLSL.fine); a.reliefP = program(gl, GLSL.full, GLSL.relief);
    const [gun, hands, ...pictures] = await Promise.all([bytes("skorpion.bin.gz"), bytes("hands.bin.gz"), ...files.map(image)]);
    await built(gl, a.metal, a.cast, a.whole, a.fineP, a.reliefP);
    a.fine = a.makeFine(); a.day = a.makeDay(); a.sheets = {};
    a.build(gun); a.buildHands(hands);
    ["gun", "ammo"].forEach((s, i) => { const [c, f, h] = pictures.slice(i * 3, i * 3 + 3), k = a.info.sheets[s], less = h.width / k.size; /* telephones get half the width */ k.size *= less; k.scale *= less; a.sheets[s] = { colour: a.picture(c), surface: a.picture(f), relief: a.relief(h, k.scale), scale: k.scale, size: k.size }; });
    a.level = 0; return a;
  }

  build(b) {
    const gl = this.gl, n = new DataView(b.buffer).getUint32(0, true), info = this.info = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + n)).trim());
    const v = info.verts, start = 4 + n, tris = info.tris, faces = new Uint32Array(tris * 3), d = new Int16Array(b.slice(start + v * 16).buffer);
    const vao = this.vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    // 16 bytes a corner, each part on four: place (4 x int16), picture (2 x uint16), way and material (4 x int8)
    const set = (i, n, kind, norm, step, at) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, kind, norm, step, at); };
    const corners = weave(b, start, v, [[0, 6, 0], [8 * v, 4, 8], [12 * v, 2, 12], [6 * v, 1, 14]], 16), nth = {}; // the last byte: which node of its part
    for (const h of info.parts) { const key = h.part + h.lod, k = (nth[key] = (nth[key] ?? -1) + 1); for (let i = h.verts[0]; i < h.verts[0] + h.verts[1]; i++) corners[i * 16 + 15] = k; }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, corners, gl.STATIC_DRAW); set(6, 1, gl.UNSIGNED_BYTE, true, 16, 15);
    set(0, 4, gl.SHORT, true, 16, 0); set(2, 2, gl.UNSIGNED_SHORT, true, 16, 8); set(3, 2, gl.BYTE, true, 16, 12); set(1, 1, gl.UNSIGNED_BYTE, true, 16, 14); // bytes as shares of 255: as whole floats some drivers have to turn them over for every call
    let at = 0; for (let i = 0; i < faces.length; i++) faces[i] = at = (at + d[i]) & 0xffff;
    this.parts = {};
    for (const h of info.parts) { for (let i = h.tris[0] * 3; i < (h.tris[0] + h.tris[1]) * 3; i++) faces[i] += h.verts[0]; ((this.parts[h.part] ??= [])[h.lod] ??= []).push(h); }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, faces, gl.STATIC_DRAW);
    // edges, for the net view
    this.net = gl.createVertexArray(); this.faces = faces; gl.bindVertexArray(null);
  }

  buildHands(b) {
    const gl = this.gl, n = new DataView(b.buffer).getUint32(0, true), info = this.hand = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + n)).trim()), v = info.verts, s = 4 + n;
    this.handVao = gl.createVertexArray(); gl.bindVertexArray(this.handVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, weave(b, s, v, [[0, 6, 0], [6 * v, 2, 8], [8 * v, 4, 12], [12 * v, 4, 16], [16 * v, 4, 20]], 24), gl.STATIC_DRAW);
    const set = (i, n, kind, norm, step, at) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, kind, norm, step, at); };
    set(0, 4, gl.SHORT, true, 24, 0); set(3, 2, gl.BYTE, true, 24, 8); set(4, 4, gl.UNSIGNED_BYTE, true, 24, 12); set(5, 4, gl.UNSIGNED_BYTE, true, 24, 16); set(2, 2, gl.UNSIGNED_SHORT, true, 24, 20);
    const f = new Uint16Array(b.slice(s + v * 20).buffer); info.first = f.findIndex((c, i) => i % 3 === 0 && Math.min(c, f[i + 1], f[i + 2]) >= info.sleeve) / 3;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, f, gl.STATIC_DRAW); gl.bindVertexArray(null);
  }

  picture(image) {
    const gl = this.gl, t = gl.createTexture(), far = gl.getExtension("EXT_texture_filter_anisotropic"); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image); gl.generateMipmap(gl.TEXTURE_2D); this.wrap(gl.TEXTURE_2D, gl.CLAMP_TO_EDGE); if (far) gl.texParameterf(gl.TEXTURE_2D, far.TEXTURE_MAX_ANISOTROPY_EXT, 8); return t;
  }

  wrap(kind, how) { const gl = this.gl; gl.texParameteri(kind, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(kind, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(kind, gl.TEXTURE_WRAP_S, how); gl.texParameteri(kind, gl.TEXTURE_WRAP_T, how); }

  paint(p, size, attach, set) { // one pass over a square picture
    const gl = this.gl, f = gl.createFramebuffer(), old = gl.getParameter(gl.FRAMEBUFFER_BINDING); gl.bindFramebuffer(gl.FRAMEBUFFER, f); this.empty ??= gl.createVertexArray();
    gl.viewport(0, 0, size, size); gl.useProgram(p.p); gl.bindVertexArray(this.empty); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); attach(); set(); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, old); gl.deleteFramebuffer(f);
  }

  relief(image, scale) {
    const gl = this.gl, from = this.picture(image), p = this.reliefP, t = gl.createTexture(), n = image.width, far = gl.getExtension("EXT_texture_filter_anisotropic");
    gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, Math.log2(n) + 1, gl.RGBA8, n, n);
    this.paint(p, n, () => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0), () => { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, from); gl.uniform1i(p.at.uFrom_, 0); gl.uniform1f(p.at.uStep, 2 * this.info.deep * 1000 * scale); });
    gl.bindTexture(gl.TEXTURE_2D, t); gl.generateMipmap(gl.TEXTURE_2D); this.wrap(gl.TEXTURE_2D, gl.CLAMP_TO_EDGE); if (far) gl.texParameterf(gl.TEXTURE_2D, far.TEXTURE_MAX_ANISOTROPY_EXT, 8); gl.deleteTexture(from); return t;
  }

  makeDay() { // stands in where there is no shadow picture: nothing is in the way
    const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT16, 1, 1, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_SHORT, new Uint16Array([65535]));
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t;
  }

  makeFine() {
    const gl = this.gl, p = this.fineP, t = gl.createTexture(), far = gl.getExtension("EXT_texture_filter_anisotropic"); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 10, gl.RGBA8, 512, 512, 5);
    for (let i = 0; i < 5; i++) this.paint(p, 512, () => gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, t, 0, i), () => gl.uniform1i(p.at.uLayer, i));
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); this.wrap(gl.TEXTURE_2D_ARRAY, gl.REPEAT); if (far) gl.texParameterf(gl.TEXTURE_2D_ARRAY, far.TEXTURE_MAX_ANISOTROPY_EXT, 8); gl.deleteProgram(p.p); this.fineP = null; return t;
  }

  // view: { eye (matrix), from, lamps [[x,y,z,reach]], hues, cast, dark, mood, room, show, grain, heat, close, fold, soft }
  // Without `dark` nothing throws a shadow. `soft` is added to the square of a lamp's distance (the game: 0.35).
  begin(view, shadow = false) {
    const gl = this.gl, p = this.now = shadow ? this.cast : this.metal, u = p.at; gl.useProgram(p.p); this.sheet = null; this.count = shadow ? this.count : 0;
    gl.uniformMatrix4fv(u.uEye, false, shadow ? view.cast : view.eye); if (shadow) return;
    gl.uniform3fv(u.uFrom, view.from); gl.uniform4fv(u.uLamp, view.lamps.flat()); gl.uniform3fv(u.uHue, view.hues.flat()); gl.uniformMatrix4fv(u.uCast, false, view.cast || M.one());
    gl.uniform1i(u.uMood, view.mood | 0); gl.uniform1f(u.uRoom, view.room ?? 1); gl.uniform1i(u.uShow, view.show | 0); gl.uniform1f(u.uGrain, view.grain || 0); gl.uniform1f(u.uHeat, view.heat || 0); gl.uniform1f(u.uClose, view.close ?? 1); gl.uniform1f(u.uFold, view.fold ? 1 : 0); gl.uniform1f(u.uSoft, view.soft ?? 0.02); gl.uniform1f(u.uCalm, view.calm || 0); this.set?.(gl, u);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.fine); gl.uniform1i(u.uFine, 3); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, view.dark || this.day); gl.uniform1i(u.uDark, 4);
    gl.uniform1i(u.uColour, 0); gl.uniform1i(u.uSurface, 1); gl.uniform1i(u.uRelief, 2);
  }

  use(sheet) {
    if (this.sheet === sheet || this.now !== this.metal) return; this.sheet = sheet; const gl = this.gl, s = this.sheets[sheet];
    [s.colour, s.surface, s.relief].forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); }); gl.uniform1f(this.now.at.uScale, s.scale); gl.uniform1f(this.now.at.uSize, s.size);
  }

  // Draws a part. `places` gives a matrix for each node, or one for all.
  draw(part, places, level = this.level) {
    const gl = this.gl, u = this.now.at, one = Array.isArray(places) ? places : null; gl.bindVertexArray(this.vao); gl.uniform1i(u.uSkin, 0);
    for (const h of this.parts[part][level]) {
      const m = one || places[h.node]; if (!m) continue; this.use(h.sheet); gl.uniformMatrix4fv(u.uModel, false, m); gl.uniform4f(u.uBox, h.mid[0], h.mid[1], h.mid[2], h.r);
      gl.drawElements(gl.TRIANGLES, h.tris[1] * 3, gl.UNSIGNED_INT, h.tris[0] * 12); this.count += h.tris[1];
    }
  }

  // Everything in a list of [part, places] as an outline, through the matrix `cast`. The nodes of a
  // part lie one after the other in the file, so each part is one call.
  outline(cast, list, level) {
    const gl = this.gl, u = this.whole.at, all = (this.nodes ??= new Float32Array(12 * 16)); gl.useProgram(this.whole.p); gl.uniformMatrix4fv(u.uEye, false, cast); gl.bindVertexArray(this.vao);
    for (const [part, places] of list) {
      const nodes = this.parts[part][level], one = Array.isArray(places) ? places : null; let tris = 0;
      nodes.forEach((h, k) => { const m = one || places[h.node], [x, y, z] = h.mid; tris += h.tris[1]; for (let r = 0; r < 4; r++) { const o = k * 16 + r; if (!m) { all[o] = all[o + 4] = all[o + 8] = all[o + 12] = 0; continue; } all[o] = m[r] * h.r; all[o + 4] = m[r + 4] * h.r; all[o + 8] = m[r + 8] * h.r; all[o + 12] = m[r] * x + m[r + 4] * y + m[r + 8] * z + m[r + 12]; } });
      gl.uniformMatrix4fv(u.uNodes, false, all, 0, nodes.length * 16); gl.drawElements(gl.TRIANGLES, tris * 3, gl.UNSIGNED_INT, nodes[0].tris[0] * 12);
    }
  }

  // The net of a part, as lines.
  wires(part, places, level = this.level) {
    const gl = this.gl, u = this.now.at, one = Array.isArray(places) ? places : null; this.lines ??= {}; gl.uniform1i(u.uSkin, 0);
    for (const h of this.parts[part][level]) {
      const m = one || places[h.node]; if (!m) continue; const key = part + level + h.node; let l = this.lines[key];
      if (!l) { const seen = new Set(), out = []; for (let i = h.tris[0]; i < h.tris[0] + h.tris[1]; i++) for (let e = 0; e < 3; e++) { const a = this.faces[i * 3 + e], b = this.faces[i * 3 + (e + 1) % 3], k = a < b ? a * 1e6 + b : b * 1e6 + a; if (!seen.has(k)) { seen.add(k); out.push(a, b); } }
        l = this.lines[key] = { b: gl.createBuffer(), n: out.length }; gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, l.b); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(out), gl.STATIC_DRAW); }
      gl.bindVertexArray(this.vao); const old = gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, l.b); this.use(h.sheet);
      gl.uniformMatrix4fv(u.uModel, false, m); gl.uniform4f(u.uBox, h.mid[0], h.mid[1], h.mid[2], h.r); gl.drawElements(gl.LINES, l.n, gl.UNSIGNED_INT, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, old);
    }
  }

  // A glove: `place` is the hand's matrix (already mirrored for the left), `bones` 17 matrices in its own space.
  // `cloth`: only the sleeve.
  glove(place, bones, left, cloth) {
    const gl = this.gl, u = this.now.at, h = this.hand; gl.bindVertexArray(this.handVao); gl.uniform1i(u.uSkin, 1); gl.uniform1i(u.uSleeve, h.sleeve); this.use("gun"); gl.uniformMatrix4fv(u.uModel, false, place); gl.uniformMatrix4fv(u.uBones, false, bones.flat()); gl.uniform4f(u.uBox, ...h.mid, h.r);
    gl.frontFace(left ? gl.CW : gl.CCW); const a = cloth ? h.first : 0; gl.drawElements(gl.TRIANGLES, (h.tris - a) * 3, gl.UNSIGNED_SHORT, a * 6); gl.frontFace(gl.CCW); this.count += h.tris - a;
  }
}
// The gun as something held and fired: what it does over time, with no drawing
// in it. Any figure can follow the answer.
//
//   const gun = new Handling(facts, poses, moves);
//   gun.on((name, where) => ...)             events: shot, case out, bolt back ...
//   gun.press(); gun.release(); gun.play("reload"); gun.aim = true;
//   gun.keep = true; gun.fresh = 12;         an empty magazine is put away, not dropped, and the next has 12 rounds
//   gun.fill({ size: 20, rounds: 3, room: 17 }); gun.leave();   presses cartridges into a magazine, the gun away
//   gun.stride = 0.25;                       how far she is through two steps (0 to 1), if somebody knows
//   const now = gun.step(seconds);
//     now.gun     matrix of the gun, seen from the eye: x forward, y up, z right
//     now.nodes   matrix of every moving part in the gun's space
//     now.hands   { right, left }: matrix of the wrist in the gun's own space, fingers
//                 in degrees (spread, curl, curl, curl), and `on`, how much it matters
//     now.fill    while she fills a magazine: it, the cartridge and both hands, seen from the eye

// A smooth curve through keys [[t, value]], with no overshoot of its own.
function curve(keys, t) {
  const n = keys.length; if (t <= keys[0][0]) return keys[0][1]; if (t >= keys[n - 1][0]) return keys[n - 1][1];
  let i = 0; while (t > keys[i + 1][0]) i++;
  const one = (g) => {
    const v = (k) => g(keys[k][1]), h = keys[i + 1][0] - keys[i][0], s = (k) => (v(k + 1) - v(k)) / (keys[k + 1][0] - keys[k][0]);
    const slope = (k) => { if (k <= 0 || k >= n - 1) return 0; const a = s(k - 1), b = s(k); return a * b <= 0 ? 0 : 2 * a * b / (a + b) ; };
    const u = (t - keys[i][0]) / h, u2 = u * u, u3 = u2 * u;
    return v(i) * (2 * u3 - 3 * u2 + 1) + v(i + 1) * (3 * u2 - 2 * u3) + h * (slope(i) * (u3 - 2 * u2 + u) + slope(i + 1) * (u3 - u2));
  };
  return Array.isArray(keys[0][1]) ? keys[0][1].map((_, a) => one((x) => x[a])) : one((x) => x);
}

// A weight on a spring: beats a second, and how calm (1 = no swing back).
class Spring {
  constructor(n) { this.x = new Array(n).fill(0); this.v = new Array(n).fill(0); this.to = new Array(n).fill(0); }
  step(dt, beat, calm) { const w = beat * 6.2832, m = Math.max(1, Math.ceil(dt * w * 4)), h = dt / m; for (let k = 0; k < m; k++) for (let i = 0; i < this.x.length; i++) { this.v[i] += (w * w * (this.to[i] - this.x[i]) - 2 * calm * w * this.v[i]) * h; this.x[i] += this.v[i] * h; } return this.x; }
  set(x) { this.x = [...x]; this.to = [...x]; this.v.fill(0); }
}

const FINGERS = ["thumb", "index", "middle", "ring", "pinky"], clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const mixFingers = (a, b, t) => Object.fromEntries(FINGERS.map((f) => [f, a[f].map((v, i) => v + (b[f][i] - v) * t)]));

class Handling {
  constructor(facts, poses, moves, seed = 7) {
    Object.assign(this, { facts, moves, seed, listeners: [], hold: facts.handling.default, stock: 0, setting: "20", size: 20, rounds: 20, chamber: "round", locked: false, aim: false, pace: 0, sight: "75", heat: 0, drawn: true, t: 0, endless: false, keep: false, fresh: null, seated: true, filling: null });
    this.poses = Object.fromEntries(Object.entries(poses).map(([k, p]) => [k, { m: M.rows(p.at), fingers: p.fingers }]));
    const g = this.facts.rig.nodes; this.pins = g; this.pivot = [-0.235, -0.060, 0];
    this.palm = Object.fromEntries(Object.entries({ release: "left_release", mag: "left_magazine", knob: "left_knobs", palm: "left_strike", fold: "left_fold" }).map(([k, v]) => [k, facts.rig.grips[v].palm])); this.palm.open = M.point(this.poses.open.m, [0.062, -0.0165, -0.024]);
    this.stance = new Spring(6); this.kick = new Spring(6); this.climb = [0, 0]; this.drag = new Spring(3); this.both = new Spring(1); this.finger = new Spring(1); this.pull = new Spring(1); this.running = new Spring(1);
    this.stance.set(this.stanceNow()); this.phase = 0; this.wasAt = this.stance.x.slice(3); this.cycle = null; this.down = false; this.fired = 0; this.flash = 0; this.stepped = 0; this.clip = null;
  }

  on(f) { this.listeners.push(f); }
  tell(name, more = {}) { for (const f of this.listeners) f(name, more); }
  random() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
  get busy() { return !!this.clip; }
  /** Shots left without a change: in the magazine, in the chamber, and on the way between them. */
  get loaded() { return (this.seated ? this.rounds : 0) + (this.chamber === "round" || (this.cycle?.done.feeds && !this.cycle.done["bolt forward"]) ? 1 : 0); }
  get interval() { return 60 / this.facts.rate.game; }
  get recoil() { const h = this.facts.handling; return (this.stock > 0.5 && this.hold === "two" ? h.stock : h[this.hold]).recoil; }
  group() { return this.hold === "one" ? "one" : this.stock > 0.5 ? "stock" : "two"; }
  stanceNow() { const s = this.moves.stances, k = !this.drawn ? s.holster : s[`${this.group()} ${this.aim ? "aim" : this.pace > 1.5 ? "run" : "ready"}`]; return [...k.at, ...k.turn]; }

  // ---- what the player asks for
  press() { this.down = true; this.fired = 0; if (this.clip && !this.clip.soft) return; this.tryShot(true); }
  release() { this.down = false; }
  tryShot(first) {
    if (this.cycle || !this.drawn) return false;
    if (this.setting === "0") { if (first) this.tell("safe"); return false; }
    if (this.chamber !== "round") { if (first) this.play("dry"); return false; }
    if (!first && this.setting === "1") return false; this.shoot(); return true;
  }
  shoot() {
    this.cycle = { t: 0, done: {}, last: false }; this.chamber = "case"; this.fired++; this.flash = 1; this.flashSeed = this.random() * 100; this.heat = Math.min(1, this.heat + 0.045);
    const k = this.moves.springs.kick, r = this.recoil, w = k.beat * 6.2832, j = () => this.random() * 2 - 1;
    const push = [-k.back * r, 0.0012 * r, j() * 0.0016 * r, k.up * r * (0.85 + 0.3 * this.random()), (0.25 + j()) * k.side * r, (0.35 + j() * 0.8) * k.roll * r];
    for (let i = 0; i < 6; i++) this.kick.v[i] += push[i] * w * 1.9;
    this.climb[0] += k.climb * r * (0.7 + 0.6 * this.random()); this.climb[1] += (0.12 + j() * 0.5) * k.climb * r; this.tell("shot", { left: this.rounds });
  }

  // Starts a clip by name. Says no when it makes no sense.
  play(name, more = {}) {
    if (this.clip && !this.clip.soft) return false; if (this.cycle && name !== "dry") return false;
    if (name === "reload") name = this.locked || this.chamber !== "round" ? (this.keep ? "reload kept" : "reload empty") : "reload";
    if (name === "stock") name = this.stock > 0.5 ? "stock in" : "stock out"; if (name === "stock out" && this.stock > 0.5 || name === "stock in" && this.stock < 0.5) return false;
    if (name === "draw" ? this.drawn : !this.drawn) return false;
    const c = this.moves.clips[name]; if (!c) return false;
    this.clip = { name, c, t: 0, told: 0, soft: name === "dry", mag: "gun", ...more, from: this.setting }; if (name === "selector") this.clip.to = more.to ?? { "0": "1", "1": "20", "20": "0" }[this.setting];
    if (name === "draw") { this.drawn = true; this.stance.set(this.stanceNow()); }
    if ((name === "reload empty" || name === "reload kept") && !this.locked) { this.locked = true; this.chamber = null; }  // the empty chamber opens on the empty magazine
    this.tell("begins " + name); return true;
  }
  done(c) { if (c.name === "holster") { this.drawn = false; this.stance.set(this.stanceNow()); } this.clip = null; this.tell("ends " + c.name); if (this.down && this.setting === "20") this.tryShot(false); }

  happen(name) { // events of a clip that change what is in the gun
    const c = this.clip;
    if (name === "magazine out") this.seated = false; if (name === "magazine in") this.seated = true;
    if (name === "magazine in" && c.name !== "check") { this.rounds = this.fresh ?? this.size; }
    if (name === "magazine dropped") this.tell("drops magazine", { rounds: this.rounds });
    if (name === "bolt back" && c.name === "cock") { if (this.chamber) this.tell(this.chamber === "round" ? "round out" : "case out", { live: this.chamber === "round" }); this.chamber = null; this.locked = this.rounds < 1; }
    if (name === "bolt forward") { if (this.rounds > 0) { this.rounds--; this.chamber = "round"; } this.locked = false; }
    if (name === "selector") this.setting = c.to;
    this.tell(name);
  }

  // ---- time
  // Without `look` only time goes by: for all but the last of several short steps.
  step(dt, look = true) {
    let left = Math.min(dt, 0.25); this.t += left; const s = this.moves.springs, c = this.clip;
    if (c) {
      const a = c.t; c.t += left; for (const [t, name] of c.c.events) if (t > a - 1e-9 && t <= c.t || (t === 0 && a === 0)) if (!(t <= c.told && c.told > 0)) { this.happen(name); c.told = t; }
      if (c.t >= c.c.length) this.done(c);
    }
    if (this.filling) this.pressOn(left);
    if (this.cycle) this.turnOver(left); else if (this.down && !this.busy && this.setting === "20") this.tryShot(false);
    // stance, weight, recoil
    this.stance.to = this.stanceNow(); const way = this.pace > 1.5 && !this.aim ? s.run : this.aim ? s.raise : s.lower, was = [...this.stance.x]; this.stance.step(left, way.beat, way.calm);
    const v = this.stance.v; this.drag.to = [clamp(-v[1] * 34, -9, 9) * s.drag.much * 10, clamp(v[2] * 30, -9, 9) * s.drag.much * 10, clamp(-v[2] * 40, -12, 12) * s.drag.much * 10]; this.drag.step(left, s.drag.beat, s.drag.calm);
    this.kick.to = [-this.climb[0] * 0.0016, this.climb[0] * 0.0007, 0, this.climb[0], this.climb[1], this.climb[1] * 0.6]; this.kick.step(left, s.kick.beat, s.kick.calm);
    const ease = Math.exp(-left * s.kick.settle); this.climb[0] *= ease; this.climb[1] *= ease; this.climb[0] = Math.min(this.climb[0], 5.5 * this.recoil);
    this.both.to = [this.hold === "two" && this.drawn ? 1 : 0]; this.both.step(left, 1.7, 0.95);
    const ready = (this.aim || this.down || this.cycle) && this.setting !== "0" ? 1 : 0; this.finger.to = [ready]; this.finger.step(left, 3.6, 0.95);
    this.pull.to = [this.down && !(this.clip && !this.clip.soft) ? 1 : 0]; this.pull.step(left, 9.5, 0.9);
    this.running.to = [clamp(this.pace, 0, 2)]; this.running.step(left, 1.6, 1);
    const p = this.running.x[0], beat = p < 1 ? this.moves.walk.beat : this.moves.walk.beat + (this.moves.run.beat - this.moves.walk.beat) * (p - 1); this.phase = this.stride ?? this.phase + left * beat * (p > 0.02 ? 1 : 0);
    this.flash = Math.max(0, this.flash - left / 0.030); this.heat = Math.max(0, this.heat - left * 0.035);
    if (this.clip?.c.stock) this.stock = curve(this.clip.c.stock, this.clip.t);
    return look ? this.look() : null;
  }

  // One shot: bolt back, held a moment by the rate reducer, forward again.
  turnOver(dt) {
    const c = this.cycle, k = this.moves.cycle, once = (at, name, f) => { if (!c.done[name] && c.t >= at) { c.done[name] = true; f?.(); this.tell(name); } }; c.t += dt;
    once(k.case, "case out", () => { this.chamber = null; }); once(k.back, "bolt back", () => { if (this.rounds < 1) { c.last = true; } });
    if (c.last) { if (c.t > 0.05) { this.locked = true; this.cycle = null; this.tell("bolt stays back"); } return; }
    const go = k.back + k.held; once(go + k.feed, "feeds", () => { if (this.endless) return; this.rounds--; });
    once(go + k.forward, "bolt forward", () => { this.chamber = "round"; });
    if (c.t >= this.interval) { const over = c.t - this.interval; this.cycle = null; if (this.down && this.setting === "20" && !this.busy) { if (this.tryShot(false) && this.cycle) this.cycle.t = over; } }
  }
  boltNow() {
    if (this.clip?.c.bolt) { const b = curve(this.clip.c.bolt, this.clip.t); if (this.clip.name === "cock" && this.locked) return Math.max(b, this.clip.t < 0.49 ? 1 : this.rounds < 1 ? 1 : b); if (this.clip.name === "cock" && this.rounds < 1 && this.clip.t > 0.49) return 1; return b; }
    const c = this.cycle, k = this.moves.cycle; if (!c) return this.locked ? 1 : 0; const t = c.t;
    if (t < k.back) { const u = t / k.back; return 1 - (1 - u) ** 1.55; } if (c.last) return 1 - 0.03 * Math.sin(clamp((t - k.back) / 0.03) * 3.14);
    if (t < k.back + k.held) return 1 - 0.035 * Math.sin(clamp((t - k.back) / 0.018) * 3.14); const u = (t - k.back - k.held) / k.forward; if (u < 1) return 1 - (0.35 * u + 0.65 * u * u); return 0.022 * Math.max(0, Math.sin((u - 1) * 9)) * Math.exp(-(u - 1) * 6);
  }

  // Places along the magazine: down from the top, forward from the rear edge, side.
  along(s, d = 0, z = 0) {
    const k = this.facts.magazine, a = Math.max(0, s - k.bend) / k.radius, r = k.radius - d, cx = k.rear + k.radius, cy = k.head - k.bend;
    const p = s < k.bend ? [k.rear + d, k.head - s, z] : [cx - r * Math.cos(a), cy - r * Math.sin(a), z]; return M.put(p, Q.axis([0, 0, 1], a));
  }
  // Cartridges and follower for a number of rounds, in the magazine's space. `lift` is how far the column has still to rise.
  stack(rounds, most = 4, lift = 0) {
    const k = this.facts.magazine, out = []; for (let i = 0; i < Math.min(rounds, most); i++) out.push(this.along(k.first + (i + lift) * k.pitch, k.seat, ((rounds - 1 - i) % 2 ? -1 : 1) * k.stagger));
    const f = rounds ? k.first + (rounds + lift) * k.pitch + 0.0015 : 0.0034; return { rounds: out, follower: M.mul(this.along(f), M.put([-k.rear, 0, 0])) };
  }

  // ---- where everything is now
  look() {
    const m = this.moves, c = this.clip, t = c ? c.t : 0, pace = this.running.x[0], aim = this.aim ? 1 : 0;
    let s = [...this.stance.x]; const add = (move, turn, k = 1) => { for (let i = 0; i < 3; i++) { s[i] += move[i] * k; s[i + 3] += turn[i] * k; } };
    let still = this.drawn ? 1 : 0; // how much breath and steps show: not in the holster
    if (c?.c.holster) { const h = m.stances.holster, w = curve(c.c.holster, t), b = [...h.at, ...h.turn]; s = s.map((v, i) => v + (b[i] - v) * w); still = clamp(1 - w); }
    else if (!this.drawn) { const h = m.stances.holster; s = [...h.at, ...h.turn]; }
    if (c?.c.gun) add(curve(c.c.gun.move, t), curve(c.c.gun.turn, t));
    // breath and steps
    const b = m.breath, [bm, bt] = aim ? b.aim : b.ready, w = this.t * 6.2832 / b.every;
    add([Math.sin(w * 0.5 + 1) * 0.4 * bm, Math.sin(w) * bm, Math.sin(w * 0.37) * 0.8 * bm], [Math.sin(w - 0.5) * bt + Math.sin(w * 2.9) * bt * 0.13, Math.sin(w * 0.61 + 2) * bt * 0.8 + Math.sin(w * 3.7) * bt * 0.1, Math.sin(w * 0.43) * bt], still * (this.hold === "one" ? 1.35 : 1));
    if (pace > 0.01) { // one round of the phase is two steps: to either side once, down with each foot
      const p = this.phase * 6.2832, k1 = clamp(pace) * (1 - clamp(pace - 1)), k2 = clamp(pace - 1), calm = aim ? 0.35 : 1, side = Math.sin(p), down = Math.cos(p * 2 + 0.4);
      for (const [g, k] of [[m.walk, k1], [m.run, k2]]) add([Math.sin(p * 2) * g.move[0], down * g.move[1], side * g.move[2]], [Math.sin(p * 2 - 0.5) * g.turn[0], Math.sin(p - 0.3) * g.turn[1], Math.sin(p - 0.7) * g.turn[2]], k * calm * still);
    }
    const k = this.kick.x, d = this.drag.x; add([k[0], k[1], k[2]], [k[3] + d[0], k[4] + d[1], k[5] + d[2]], still);
    const gun = M.mul(M.put([s[0], s[1], s[2]], Q.aim(s[3], s[4], s[5])), M.put(V.mul(this.pivot, -1)));
    const bolt = this.boltNow(), g = this.pins, id = M.one(), hinge = (n, deg) => M.about(n.at, Q.axis(n.axis, deg * Math.PI / 180));
    if (c?.c.stock) this.stock = curve(c.c.stock, t); const st = this.stock;
    const trig = Math.max(0, c?.c.trigger ? curve(c.c.trigger, t) : this.setting === "0" ? this.pull.x[0] * 0.12 : this.pull.x[0]), button = c?.c.button ? curve(c.c.button, t) : 0;
    let turn = g.selector.degrees[this.setting]; if (c?.c.turnover) { const a = g.selector.degrees[c.from], z = g.selector.degrees[c.to]; turn = a + (z - a) * curve(c.c.turnover, t); }
    const back = bolt * g.bolt.by, squeeze = (g.spring.rest - back - g.spring.squeezes_to) / (g.spring.rest - g.spring.squeezes_to), spring = M.one(); spring[0] = squeeze; spring[12] = g.spring.squeezes_to * (1 - squeeze);
    const nodes = { frame: id, bolt: M.put([-back, 0, 0]), spring, trigger: hinge(g.trigger, g.trigger.degrees * trig), selector: hinge(g.selector, turn), stock: hinge(g.stock, g.stock.degrees * st), "mag button": M.put([0, 0, g["mag button"].by * button]), "bolt catch": M.put([0, this.locked ? 0.0012 : 0, 0]), "rear sight": hinge(g["rear sight"], g["rear sight"].degrees[this.sight]) };
    const hands = this.handsNow(gun, nodes, trig);
    // the magazine: in the gun, in the hand, or away
    let state = "gun"; if (c?.c.mag) for (const [at, who] of c.c.mag) if (t >= at) state = who;
    let mag = null, count = this.rounds; if (state === "gun") mag = id; else if (state === "left" || state === "new") { mag = M.mul(hands.left.at, M.back(hands.left.pose)); if (state === "new") count = this.fresh ?? this.size; }
    if (state !== "gun" && mag === null) count = 0; const lift = this.cycle && this.cycle.done.feeds ? clamp(1 - (this.cycle.t - m.cycle.back - m.cycle.held - m.cycle.feed) / 0.012) : 0;
    // a cartridge on its way in, or the case on its way out
    let live = null; const br = this.facts.rig.points.breech.at[0];
    if (this.chamber === "round" || this.chamber === "case") live = { kind: this.chamber, at: M.put([br - back + 0.0006, 0, 0]) };
    else if (this.cycle?.done.feeds && !this.cycle.done["bolt forward"]) { const u = clamp(1 - bolt), f = smooth(u * 1.5), e = this.along(this.facts.magazine.first, this.facts.magazine.seat, (count % 2 ? -1 : 1) * this.facts.magazine.stagger), p = M.at(e); live = { kind: "round", at: M.put([Math.max(p[0], br - back), p[1] * (1 - f), p[2] * (1 - f)], Q.axis([0, 0, 1], Math.sin(f * 3.14) * 0.13)) }; }
    return { gun, nodes, hands, mag, magState: state, rounds: count, lift, live, bolt, trigger: trig, stock: st, setting: this.setting, flash: this.flash, flashSeed: this.flashSeed, heat: this.heat, clip: c?.name || null, time: t, fill: this.filling && this.fillNow() };
  }

  // ---- filling a magazine: the left hand holds it before her, the right one presses the cartridges in,
  // a few from each reach into her pocket. It takes both hands, so the gun has to be away.
  fill({ size = 20, rounds = 0, room = size - rounds }) {
    if (this.drawn || this.clip || this.filling || room < 1) return false;
    this.filling = { size, rounds, room, part: "take", t: 0, n: 0, done: {} }; this.tell("begins filling"); return true;
  }
  /** Enough. What is in stays in. */
  leave() { const f = this.filling; if (f && f.part !== "away") Object.assign(f, { from: this.fillNow().mag, part: "away", t: 0, done: {} }); }
  pressOn(dt) {
    const f = this.filling, s = this.moves.filling, once = (at, name, g) => { if (!f.done[name] && f.t >= at * s[f.part]) { f.done[name] = true; g?.(); this.tell(name, { size: f.size, rounds: f.rounds }); } }; f.t += dt;
    if (f.part === "take") once(0.4, "pouch"); else if (f.part === "reach") once(0.45, "grab"); else if (f.part === "round") once(0.8, "loads", () => { f.rounds++; f.n++; f.room--; }); else once(0.7, "grab");
    if (this.filling !== f || f.t < s[f.part]) return;
    if (f.part === "away") { this.filling = null; this.tell("ends filling", { size: f.size, rounds: f.rounds }); return; }
    if (f.part === "round" && f.room < 1) return this.leave(); f.t -= s[f.part]; f.part = f.part === "round" && f.n % s.hand === 0 ? "reach" : "round"; f.done = {};
  }
  fillNow() {
    const f = this.filling, s = this.moves.filling, P = this.poses, h = this.moves.rest.pouch, k = this.facts.magazine, u = clamp(f.t / s[f.part]), first = f.n % s.hand === 0;
    const seat = this.along(k.first, k.seat), over = M.mul(M.put([0, s.up, 0]), seat), side = f.rounds % 2 ? -1 : 1;
    const away = M.all(M.put(h.palm, Q.aim(...h.turn)), M.put(V.mul(this.palm.mag, -1))), chest = M.all(M.put(s.at, Q.aim(...s.turn)), M.put([0.14, 0.007, 0]));
    let mag = chest, live = null, lift = 0, push = 0, hand = null, fingers = P.pinch.fingers;
    if (f.part === "take") mag = M.mix(away, chest, smooth((u - 0.42) / 0.5)); if (f.part === "away") mag = M.mix(f.from, away, smooth(u / 0.8));
    if (f.part === "round") { push = clamp((u - 0.4) / 0.4) ** 1.6; mag = M.mul(M.put([0, -0.004 * (f.done.loads ? clamp((1 - u) / 0.2) : push), 0]), mag); } // it gives a little
    // the right hand: in her pocket the fingers point down and a little ahead, at the magazine across it
    const hip = M.all(M.put(s.hip, Q.mul(Q.axis([0, 0, 1], 0.52), Q.mul(Q.axis([1, 0, 0], 0.73), Q.axis([0.57735, 0.57735, 0.57735], -2.0944)))), M.put(V.mul(M.at(over), -1)), P.pinch.m), pinch = M.mul(mag, P.pinch.m), press = M.mul(mag, P.press.m);
    const go = (a, b, w) => { const m = M.mix(a, b, smooth(w)), arc = Math.sin(Math.PI * clamp(w)); m[13] += 0.02 * arc; m[14] += 0.035 * arc; return m; };
    if (f.part === "take" || f.part === "reach") {
      hand = u < 0.45 ? (f.part === "take" ? hip : go(press, hip, u / 0.45)) : go(hip, M.mul(chest, P.pinch.m), (u - 0.45) / 0.55);
      if (u > 0.45) live = M.all(hand, M.back(P.pinch.m), over);
    } else if (f.part === "round") {
      const up = first ? 1 : smooth(u / 0.38), w = first ? 1 : smooth((u - 0.06) / 0.3), down = s.up * (1 - push);
      hand = M.mix(press, pinch, up * (1 - push)); fingers = mixFingers(P.press.fingers, P.pinch.fingers, up * (1 - push));
      if (!f.done.loads) { // the next one comes out of the closed hand and between the fingers
        lift = clamp(1 - down / k.pitch); const at = this.along(k.first, k.seat, side * k.stagger * lift); if (first || u > 0.06) live = M.all(mag, M.put(V.mul([0.004, -0.012, 0.034], 1 - w)), M.put([0, down, 0]), at);
      }
    }
    const left = { at: M.mul(mag, P.mag.m), fingers: f.part === "take" ? mixFingers(P.open.fingers, P.mag.fingers, smooth(u / 0.42)) : P.mag.fingers, on: 1 };
    return { part: f.part, size: f.size, rounds: f.rounds, lift, mag, held: f.part === "take" ? u > 0.4 : f.part !== "away" || u < 0.75, live, hands: { left, right: { at: hand, fingers, on: hand ? 1 : 0 } } };
  }

  // the middle of a magazine, with x along its length
  middle(size = this.size) { const l = this.facts.magazines.find((m) => m.rounds === size).length; return M.mul(this.along(l * 0.52, 0.0157), M.put([0, 0, 0], Q.axis([0, 0, 1], -Math.PI / 2))); }

  handsNow(gun, nodes, trig) {
    const c = this.clip, t = c ? c.t : 0, P = this.poses, back = M.back(gun);
    // right: on the grip; the finger lies along the frame until it is needed
    let pose = P.grip.m, fingers = mixFingers(P.grip.fingers, P.trigger.fingers, clamp(this.finger.x[0])); if (trig > 0) fingers = mixFingers(fingers, P.pull.fingers, clamp(trig, 0, 1.05));
    if (c?.c.right) { const w = curve(c.c.right.map((k) => [k.t, k.pose === "base" ? 0 : 1]), t); pose = M.mix(pose, P.selector.m, w); fingers = mixFingers(fingers, P.selector.fingers, w); }
    const right = { at: pose, pose, fingers, on: 1 };
    // left: hangs free, holds the magazine, or does what the clip says
    const body = (name, place) => { const p = this.palm[name]; return M.all(back, M.put(place.palm, Q.aim(...place.turn)), M.put(V.mul(p, -1)), P[name].m); };
    const sway = Math.sin(this.t * 1.6) * 0.004, r = this.moves.rest.left, pace = this.running.x[0], arm = Math.sin(this.phase * 6.2832 + 3.3) * pace;
    const free = body("open", { palm: [r.palm[0] + arm * 0.045, r.palm[1] + sway + Math.abs(arm) * 0.015, r.palm[2]], turn: [r.turn[0] + arm * 6, r.turn[1], r.turn[2]] });
    const w = smooth(this.both.x[0]), base = { at: w < 1e-3 ? free : M.mix(free, P.mag.m, w), pose: P.mag.m, fingers: mixFingers(P.open.fingers, P.mag.fingers, w) };
    if (w > 0.001 && w < 0.999) { base.at[13] -= Math.sin(w * 3.14) * 0.03; base.at[14] -= Math.sin(w * 3.14) * 0.03; }
    let left = base;
    if (c?.c.left) {
      const keys = c.c.left, n = keys.length, place = (k) => {
        if (k.pose === "base") return base; const p = P[k.pose], q = this.palm[k.pose], at = k.move || [0, 0, 0], tn = Q.aim(...(k.turn || [0, 0, 0]));
        if (k.on === "body") return { at: body(k.pose, k), pose: p.m, fingers: p.fingers };
        if (k.on === "rest") return { at: free, pose: p.m, fingers: p.fingers };
        if (k.on === "pouch") { const h = this.moves.rest.pouch; return { at: body(k.pose, { palm: V.add(h.palm, at), turn: h.turn }), pose: p.m, fingers: p.fingers }; }
        const on = k.on === "bolt" ? nodes.bolt : k.on === "stock" ? nodes.stock : M.one(); return { at: M.all(on, M.put(V.add(q, at), tn), M.put(V.mul(q, -1)), p.m), pose: p.m, fingers: p.fingers };
      };
      let i = 0; while (i < n - 1 && t > keys[i + 1].t) i++;
      if (i >= n - 1) left = place(keys[n - 1]); else {
        const K = [Math.max(0, i - 1), i, i + 1, Math.min(n - 1, i + 2)], S = K.map((j) => place(keys[j])), a = keys[i], b = keys[i + 1], h = b.t - a.t, u = (t - a.t) / h, u2 = u * u, u3 = u2 * u;
        const X = S.map((q) => M.at(q.at)), speed = (p, z, q) => V.mul(V.sub(X[z], X[p]), (q.flow || 0) / Math.max(0.03, keys[K[z]].t - keys[K[p]].t)), va = speed(0, 2, a), vb = speed(1, 3, b);
        const p = [0, 1, 2].map((e) => X[1][e] * (2 * u3 - 3 * u2 + 1) + X[2][e] * (3 * u2 - 2 * u3) + h * (va[e] * (u3 - 2 * u2 + u) + vb[e] * (u3 - u2)) + (b.arc ? b.arc[e] * Math.sin(3.14159 * u) : 0));
        const fa = Math.min(1, a.flow || 0), fb = Math.min(1, b.flow || 0), e = clamp((3 * u2 - 2 * u3) + fa * (u3 - 2 * u2 + u) + fb * (u3 - u2)), turn = Q.mix(Q.of(S[1].at), Q.of(S[2].at), e), lead = clamp(e * 1.0);
        left = { at: M.put(p, turn), pose: M.mix(S[1].pose, S[2].pose, e), fingers: mixFingers(S[1].fingers, S[2].fingers, a.pose === "mag" && b.pose !== "mag" ? smooth(u * 1.8) : b.pose === "mag" && a.pose !== "mag" ? smooth(u * 1.25 - 0.25) : lead) };
      }
    }
    left.on = c?.c.left ? 1 : w; return { right, left };
  }
}

// ---- arms: an elbow between shoulder and wrist, for figures without a skeleton of their own
// `back` is the way from the knuckles to the wrist: the elbow swings round until
// the wrist is nearly straight, and only then follows `hint`.
function elbow(shoulder, wrist, hint, back = null, upper = 0.285, fore = 0.262) {
  const d = V.sub(wrist, shoulder), l = Math.min(V.len(d), (upper + fore) * 0.999), u = V.unit(d), a = clamp((upper * upper + l * l - fore * fore) / (2 * upper * l), -1, 1), flat = (v) => V.sub(v, V.mul(u, V.dot(v, u)));
  let way = V.mul(V.unit(hint), 0.10); if (back) way = V.add(way, V.mad(V.mul(d, 0), back, fore)); let side = flat(way); if (V.len(side) < 1e-4) side = flat([0, -1, 0]); side = V.unit(side);
  return V.add(shoulder, V.add(V.mul(u, upper * a), V.mul(side, upper * Math.sqrt(1 - a * a))));
}

// Matrices for the seventeen bones of a glove from finger angles.
function boneMatrices(hand, fingers, arm) {
  const out = { hand: M.one(), lowerarm: arm || M.one() }, k = Math.PI / 180;
  for (const f of FINGERS) { let m = M.one(); for (let i = 1; i < 4; i++) { const p = hand.at[`${f}_0${i}`]; let q = Q.axis(hand.curl[f], fingers[f][i] * k); if (i === 1) q = Q.mul(Q.axis(hand.spread[f], fingers[f][0] * k), q); m = M.mul(m, M.about(p, q)); out[`${f}_0${i}`] = m; } }
  return hand.bones.map((b) => out[b]);
}

// ---- things that fall: cases, cartridges, magazines. A rod with two round ends.
class Falling {
  constructor(floor = -0.5) { this.floor = floor; this.list = []; this.most = 60; }
  add(kind, at, v, spin, size) { if (this.list.length >= this.most) this.list.shift(); const o = { kind, p: M.at(at), q: Q.of(at), v, w: spin, age: 0, still: 0, ...size }; this.list.push(o); return o; }
  // What leaves the gun: `name` and `more` are its event, `pose` where its parts are, `m` its place in the world.
  hear(name, more, gun, pose, m, random = Math.random) {
    const F = gun.facts, between = (a, b) => a + (b - a) * random(), side = V.unit(M.way(m, [0, 0, 1])), up = V.unit(M.way(m, [0, 1, 0])), way = V.unit(M.way(m, [1, 0, 0]));
    if (name === "case out" || name === "round out") {
      const live = name === "round out", at = M.mul(m, M.put([-0.155, live ? 0.012 : 0.010, 0], Q.axis([0, 0, 1], 0.35))), fast = live ? 0.42 : 1, l = live ? F.cartridge.length : F.cartridge.case;
      const v = V.add(V.mul(up, between(...F.case.speed) * fast), V.add(V.mul(way, between(-0.75, -0.15) * fast), V.mul(side, between(-0.15, 0.55) * fast))), w = V.add(V.mul(side, between(...F.case.spin) * fast), V.add(V.mul(way, between(-14, 14) * fast), V.mul(up, between(-9, 9) * fast)));
      return this.add(live ? "round" : "case", M.mul(at, M.put([l / 2, 0, 0])), v, w, { half: l / 2 - 0.0042, r: 0.00425, from: 0.0042, bounce: live ? 0.22 : 0.42 });
    }
    if (name === "drops magazine") return this.add("mag", M.all(m, pose.hands.left.at, M.back(pose.hands.left.pose), gun.middle()), [0.05, -0.35, -0.12], [1.2, 0.6, -3.4], { half: gun.size === 20 ? 0.045 : 0.022, r: 0.014, from: 0, bounce: 0.16, rounds: more.rounds, big: gun.size });
  }
  step(dt, tell) {
    const n = Math.max(1, Math.ceil(dt / 0.002)), h = dt / n;
    for (const o of this.list) { o.age += dt; if (o.still > 0.35) continue; for (let i = 0; i < n; i++) this.one(o, h, tell); }
  }
  one(o, h, tell) {
    o.v[1] -= 9.81 * h; o.p = V.mad(o.p, o.v, h); const l = V.len(o.w); if (l > 1e-4) o.q = Q.unit(Q.mul(Q.axis(o.w, l * h), o.q));
    const ax = Q.turn(o.q, [1, 0, 0]), I = o.r * o.r * 0.25 + o.half * o.half / 3; let touch = 0;
    for (const s of [-1, 1]) {
      const c = V.mad(o.p, ax, s * o.half), down = V.unit(V.sub([0, -1, 0], V.mul(ax, -ax[1]))), flat = Math.abs(ax[1]) > 0.9995, e = flat ? c : V.mad(c, down, o.r), deep = this.floor - e[1]; if (deep <= 0) continue;
      touch++; const r = V.sub(e, o.p), v = V.add(o.v, V.cross(o.w, r)), vn = v[1], push = (dir, want) => { const rn = V.cross(r, dir), k = 1 + V.dot(rn, rn) / I, j = want / k; o.v = V.mad(o.v, dir, j); o.w = V.mad(o.w, rn, j / I); return j; };
      o.p[1] += deep * 0.4; if (vn < 0) { const bounce = vn < -0.35 ? o.bounce : 0, j = push([0, 1, 0], -(1 + bounce) * vn); if (vn < -0.5) tell?.("lands", { kind: o.kind, speed: -vn, at: o.p }); const v2 = V.add(o.v, V.cross(o.w, r)), slip = [v2[0], 0, v2[2]], sl = V.len(slip); if (sl > 1e-4) push(V.mul(slip, -1 / sl), Math.min(sl, 0.42 * j * (1 + V.dot(r, r) / I))); }
    }
    if (touch) { o.w = V.mul(o.w, Math.exp(-h * (touch === 2 ? 3.2 : 1.2))); o.v = [o.v[0] * Math.exp(-h * 1.4), o.v[1], o.v[2] * Math.exp(-h * 1.4)]; }
    o.stir = (o.stir ?? 1) + (V.len(o.v) + V.len(o.w) * 0.006 - (o.stir ?? 1)) * Math.min(1, h * 14); o.air = touch ? 0 : (o.air || 0) + h; o.still = o.stir < 0.035 && o.air < 0.05 ? o.still + h : 0;
  }
  places(kind) { return this.list.filter((o) => o.kind === kind).map((o) => M.mul(M.put(o.p, o.q), M.put([-o.half - (o.from || 0), 0, 0]))); }
}
// Muzzle flash and powder smoke.

const AIR = {};
AIR.flash = [`#version 300 es
precision highp float; layout(location=0) in vec2 aAt; uniform mat4 uEye; uniform vec3 uAt, uX, uY; out vec2 v; void main() { v = aAt; gl_Position = uEye * vec4(uAt + uX * aAt.x + uY * aAt.y, 1.); }`,
`#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform float uSeed, uPower; uniform int uKind;
float hash(float n) { return fract(sin(n * 12.9898 + uSeed) * 43758.5453); }
float n1(float x) { float i = floor(x), f = x - i; return mix(hash(i), hash(i + 1.), f * f * (3. - 2. * f)); }
void main() {
  float e; float r = length(v), a = atan(v.y, v.x);
  if (uKind == 0) { float k = 6.2832 / 5.; float s = 0.; for (int i = 0; i < 5; i++) { float at = (float(i) + (hash(float(i) + 3.) - .5) * .7) * k; float d = abs(mod(a - at + 3.14159, 6.2832) - 3.14159); float lng = .35 + .6 * hash(float(i) + 11.); s += exp(-d * d * 60. / (r + .15)) * smoothstep(lng, .0, r); } e = s * .9 + exp(-r * r * 26.) * 2.2; }
  else { float x = v.x * .5 + .5, w = (.16 + .42 * sin(min(1., x * 1.25) * 3.1416)) * (.75 + .5 * n1(x * 7.)) ; float y = abs(v.y + (n1(x * 5. + 9.) - .5) * .25 * x); e = smoothstep(w, w * .12, y) * smoothstep(1., .30, x) * (.6 + .8 * n1(x * 11. + 30.)) + exp(-pow(length(vec2(x * 3.4, v.y * 2.2)), 2.) * 2.4) * 1.5; }
  e *= smoothstep(1., .8, max(abs(v.x), abs(v.y))) * uPower; vec3 c = vec3(1., .46, .13) * e + vec3(1., .80, .48) * e * e * .8 + vec3(1., .96, .88) * e * e * e * .35; o = vec4(c * 3.2, 0.); }`];

AIR.smoke = [`#version 300 es
precision highp float; layout(location=0) in vec2 aAt; layout(location=1) in vec4 aSpot; layout(location=2) in vec4 aLook; uniform mat4 uEye; uniform vec3 uX, uY; out vec2 v; out vec3 vPlace; out vec2 vLook;
void main() { float c = cos(aLook.y), s = sin(aLook.y); vec2 q = mat2(c, s, -s, c) * aAt * aSpot.w; vPlace = aSpot.xyz + uX * q.x + uY * q.y; v = aAt; vLook = vec2(aLook.x, aLook.z); gl_Position = uEye * vec4(vPlace, 1.); }`,
`#version 300 es
precision highp float; in vec2 v, vLook; in vec3 vPlace; out vec4 o; uniform vec4 uLamp[5]; uniform vec3 uHue[5]; uniform float uAmbient;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n2(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y); }
void main() { float r = length(v); if (r > 1.) discard; vec2 p = v * 1.7 + vLook.y * 37.; p += (vec2(n2(p * 1.6), n2(p * 1.6 + 9.)) - .5) * 1.2; float d = n2(p * 1.5) * .5 + n2(p * 3.1) * .3 + n2(p * 6.3) * .2; d = smoothstep(.22, .95, d + .20 * (1. - r)) * smoothstep(1., .05, r) * 1.5; float a = d * vLook.x; if (a < .002) discard;
  vec3 c = vec3(uAmbient); for (int i = 0; i < 5; i++) if (uLamp[i].w > 0.) { vec3 e = uLamp[i].xyz - vPlace; float q = dot(e, e), f = max(0., 1. - q / (uLamp[i].w * uLamp[i].w)); c += uHue[i] * f * f / (q + .05) * .11; } c /= 1. + .9 * max(c.r, c.g); o = vec4(c * a, a); }`];

class Air {
  constructor(gl) {
    this.gl = gl; this.flashP = program(gl, ...AIR.flash); this.smokeP = program(gl, ...AIR.smoke);
    this.quad = gl.createVertexArray(); gl.bindVertexArray(this.quad); const corners = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, corners); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.smokeB = gl.createBuffer(); this.smokeV = gl.createVertexArray(); gl.bindVertexArray(this.smokeV); gl.bindBuffer(gl.ARRAY_BUFFER, corners); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ARRAY_BUFFER, this.smokeB);
    for (const i of [1, 2]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, (i - 1) * 16); gl.vertexAttribDivisor(i, 1); } gl.bindVertexArray(null);
  }

  // flash: { at, way, up, power, seed, size }, smoke: instances
  // Into the picture that is bound, over what is there and behind what is nearer.
  draw(view, flash, smoke) {
    const gl = this.gl; gl.enable(gl.DEPTH_TEST); gl.depthMask(false); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND);
    if (smoke.length) { gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); const p = this.smokeP; gl.useProgram(p.p); gl.uniformMatrix4fv(p.at.uEye, false, view.eye); gl.uniform3fv(p.at.uX, view.right); gl.uniform3fv(p.at.uY, view.up); gl.uniform4fv(p.at.uLamp, view.lamps.flat()); gl.uniform3fv(p.at.uHue, view.hues.flat()); gl.uniform1f(p.at.uAmbient, view.ambient ?? 0.012); gl.bindVertexArray(this.smokeV); gl.bindBuffer(gl.ARRAY_BUFFER, this.smokeB); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(smoke), gl.DYNAMIC_DRAW); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, smoke.length / 8); }
    if (flash && flash.power > 0.01) { gl.blendFunc(gl.ONE, gl.ONE); const p = this.flashP, u = p.at, f = flash; gl.useProgram(p.p); gl.uniformMatrix4fv(u.uEye, false, view.eye); gl.bindVertexArray(this.quad); const go = (at, x, y, kind, seed, k) => { gl.uniform3fv(u.uAt, at); gl.uniform3fv(u.uX, x); gl.uniform3fv(u.uY, y); gl.uniform1i(u.uKind, kind); gl.uniform1f(u.uSeed, seed); gl.uniform1f(u.uPower, k * f.power); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
      const s = f.size, side = V.cross(f.way, f.up), look = V.unit(V.sub(view.from, f.at)), end = Math.abs(V.dot(look, f.way)); go(V.mad(f.at, f.way, 0.006), V.mul(view.right, s * 0.62), V.mul(view.up, s * 0.62), 0, f.seed, 0.35 + 0.65 * end); for (let i = 0; i < 3; i++) { const a = f.seed + i * 1.05, y = V.add(V.mul(side, Math.cos(a)), V.mul(f.up, Math.sin(a))), face = Math.abs(V.dot(V.cross(f.way, y), look)); go(V.mad(f.at, f.way, s * 0.9), V.mul(f.way, s * 0.9), V.mul(y, s * 0.42), 1, f.seed + i * 7.7, 0.75 * face); } }
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
  }
}

// Powder smoke: puffs from the muzzle and the port, a thread from a hot barrel.
class Smoke {
  constructor(random) { this.list = []; this.random = random; this.wait = 0; }
  puff(at, v, size, dense, life, grow) { if (this.list.length > 90) this.list.shift(); const r = this.random; this.list.push({ at, v, size, dense, life, grow, age: 0, turn: r() * 6.28, spin: (r() - 0.5) * 1.2, seed: r() }); }
  shot(muzzle, way, port, up) { const r = this.random, j = (k) => [(r() - 0.5) * k, (r() - 0.5) * k, (r() - 0.5) * k]; this.puff(V.mad(muzzle, way, 0.02), V.add(V.mul(way, 2.2), j(0.4)), 0.012, 0.085, 0.8, 0.11); this.puff(V.mad(muzzle, way, 0.05), V.add(V.mul(way, 3.4), j(0.5)), 0.018, 0.060, 1.2, 0.15); this.puff(port, V.add(V.mul(up, 0.55), j(0.15)), 0.006, 0.055, 0.7, 0.06); }
  step(dt, muzzle, heat) {
    this.wait -= dt; if (heat > 0.22 && this.wait <= 0) { this.wait = 0.045; const r = this.random; this.puff(muzzle, [(r() - 0.5) * 0.02, 0.05, (r() - 0.5) * 0.02], 0.0032, 0.085 * Math.min(1, heat * 1.6), 1.6, 0.024); }
    for (const p of this.list) { p.age += dt; const slow = Math.exp(-dt * 5.5); p.v = [p.v[0] * slow + 0.012 * Math.sin(p.age * 3 + p.seed * 9) * dt * 6, p.v[1] * slow + 0.42 * dt, p.v[2] * slow + 0.012 * Math.cos(p.age * 2.6 + p.seed * 7) * dt * 6]; p.at = V.mad(p.at, p.v, dt); p.turn += p.spin * dt; }
    this.list = this.list.filter((p) => p.age < p.life);
  }
  instances(from) { const far = (p) => { const d = V.sub(p.at, from); return V.dot(d, d); }; return [...this.list].sort((a, b) => far(b) - far(a)).flatMap((p) => { const u = p.age / p.life, size = p.size + p.grow * (1 - (1 - u) ** 2); return [...p.at, size, p.dense * Math.min(1, u * 14) * (1 - u) ** 1.6, p.turn, p.seed, 0]; }); }
}
// The gun in her hand, in the game. Outside z is up, as in the game; in here y is, as
// everywhere in this folder. Shaped like the game's `sable`: step, lit, mask, draw.

class Carried {
  static async load(gl, from = "data/") {
    const c = new Carried(), json = async (f) => (await fetch(`${from}${f}.json`)).json(); c.gl = gl;
    const air = new Air(gl), [facts, poses, moves, arms] = await Promise.all([json("skorpion"), json("poses"), json("moves"), Arms.load(gl, from, { room: Carried.CUBE, set: (g, u) => { g.activeTexture(g.TEXTURE7); g.bindTexture(g.TEXTURE_CUBE_MAP, c.around); g.uniform1i(u.uAround, 7); } })]);
    Object.assign(c, { facts, arms, gun: new Handling(facts, poses, moves), air, smoke: new Smoke(Math.random), falling: new Falling(0), lamps: [], hues: [], told: [], held: M.one(), share: { right: 0, left: 0 }, sides: { right: {}, left: {} } });
    await built(gl, air.flashP, air.smokeP);
    c.gun.on((name, more) => c.hear(name, more)); return c;
  }

  // f(name, more, at): every event with the place of the muzzle, for sound
  on(f) { this.told.push(f); }
  hear(name, more) {
    const pose = this.gun.look(), m = M.mul(this.held, pose.gun); this.falling.hear(name, more, this.gun, pose, m);
    if (name === "shot") this.smoke.shot(M.point(m, [0.004, 0, 0]), V.unit(M.way(m, [1, 0, 0])), M.point(m, this.facts.rig.points.port.at), V.unit(M.way(m, [0, 1, 0])));
    for (const f of this.told) f(name, more, Carried.out(M.at(m)));
  }

  // eye: the middle of her eyes, yaw and pitch: where she aims, floor: its height under her.
  // hip: matrix of the gun where she wears it, in the world. With it the gun shows also when it is put away, and is drawn from there.
  // carry: [matrix of her right wrist in the world, 0 to 1]: how far the gun hangs in that hand and is not held up.
  // Answers in the world: right and left { wrist (matrix), fingers, on (0 to 1: how much of the way from her own pose to this one) }, muzzle, way, flash { at, hue, reach } or null.
  step(dt, { eye, yaw, pitch = 0, floor = this.falling.floor, hip, carry }) {
    this.held = M.put(Carried.in(eye), Q.mul(Q.axis([0, 1, 0], yaw), Q.axis([0, 0, 1], pitch))); this.falling.floor = floor;
    const n = Math.max(1, Math.ceil(dt / 0.004)), lands = (name, more) => { for (const f of this.told) f(name, more, Carried.out(more.at)); };
    let p, lit = 0; for (let i = 0; i < n; i++) { p = this.gun.step(dt / n, i === n - 1); lit = Math.max(lit, this.gun.flash); this.smoke.step(dt / n, this.at ? M.point(this.at, [0.003, 0.002, 0]) : [0, 0, 0], this.gun.drawn ? this.gun.heat : 0); this.falling.step(dt / n, lands); }
    const c = this.gun.clip, away = c?.c.holster ? curve(c.c.holster, c.t) : this.gun.drawn ? 0 : 1; this.pose = p; this.away = away; this.worn = !!hip;
    let m = M.mul(this.held, p.gun); if (carry && carry[1] > 0) m = M.mix(m, M.all(Carried.HOUSE, carry[0], M.back(p.hands.right.at)), carry[1]);
    if (hip && away > 0) m = M.mix(m, M.mul(Carried.HOUSE, hip), away); this.at = m; this.lists = [];
    // Each hand is at the gun or at the magazine she fills. From the one to the other it goes in a moment, and what it leaves for her own pose it leaves where it was.
    const held = this.gun.drawn || p.clip, back = M.back(this.held), hand = (side) => {
      const s = this.sides[side], h = p.hands[side], fill = p.fill?.hands[side], who = fill?.on ? "fill" : held ? "gun" : null; this.share[side] += clamp((fill?.on ? 1 : held ? h.on : 0) - this.share[side], -dt / 0.22, dt / 0.16);
      if (who && who !== s.who) { s.old = s.who && this.share[side] > 0.05 ? s.now : null; s.who = who; s.turn = 1; } s.turn = Math.max(0, (s.turn || 0) - dt / 0.25);
      let now = s.who === "fill" ? (fill?.on ? { at: fill.at, fingers: fill.fingers } : s.now) : { at: M.all(back, m, h.at), fingers: h.fingers }; if (s.old && s.turn > 0) { const k = smooth(1 - s.turn); now = { at: M.mix(s.old.at, now.at, k), fingers: mixFingers(s.old.fingers, now.fingers, k) }; }
      s.now = now; return { wrist: M.all(Carried.STREET, this.held, now.at), fingers: now.fingers, on: smooth(this.share[side]) };
    }; this.peak = Math.max(lit, this.trial || 0); // a flash is shorter than a picture, and each one is seen
    this.flash = lit > 0.01 ? { at: V.mad(M.at(m), V.unit(M.way(m, [1, 0, 0])), 0.05), hue: [2.6 * lit, 1.35 * lit, 0.5 * lit], reach: 4.5 } : null;
    return { right: hand("right"), left: hand("left"), ...this.end(), flash: this.flash && { at: Carried.out(this.flash.at), hue: this.flash.hue.map((v) => v / Math.PI), reach: this.flash.reach }, pose: p };
  }
  // Where the muzzle is and which way it points.
  end() { return { muzzle: Carried.out(M.at(this.at)), way: Carried.out(V.unit(M.way(this.at, [1, 0, 0]))) }; }
  // Her right wrist as it came out in the end, a matrix in the world. The gun lies in that hand, not beside it.
  settle(wrist, on = 1) { if (on > 0) this.at = M.mix(this.at, M.all(Carried.HOUSE, wrist, M.back(this.pose.hands.right.at)), on); this.lists = []; return this.end(); }

  // lamps, hues: four numbers each, as the game keeps them for her. around: the cube of what is about her.
  // The game leaves out the 1/π of a matt surface and this shader does not, hence the π here and above.
  lit({ lamps, hues, around }) {
    this.around = around; this.lamps = []; this.hues = [];
    for (let i = 0; i < 5; i++) { this.lamps.push([...Carried.in(lamps.slice(i * 4, i * 4 + 3)), lamps[i * 4 + 3]]); this.hues.push([0, 1, 2].map((k) => hues[i * 4 + k] * Math.PI)); }
    if (this.flash) { const i = Math.max(0, this.lamps.findIndex((l) => l[3] <= 0)), j = this.lamps.some((l) => l[3] <= 0) ? i : 4; this.lamps[j] = [...this.flash.at, this.flash.reach]; this.hues[j] = this.flash.hue; }
  }

  // everything there is, as [part, places, level]. Worked out once a picture for every level that is asked for.
  lists = [];
  list(level) { return (this.lists[level] ??= this.gather(level)); }
  gather(level) {
    const p = this.pose, m = this.at, g = this.gun, out = [], magazine = (at, size, rounds, lift = 0) => { const s = g.stack(rounds, level ? 1 : 4, lift); out.push(["mag" + size, { mag: at, follower: M.mul(at, s.follower) }, level]); if (level < 2) for (const r of s.rounds) out.push(["round", M.mul(at, r), level]); };
    if (g.drawn || p.clip || this.worn) { const at = {}; for (const [n, x] of Object.entries(p.nodes)) at[n] = M.mul(m, x); out.push(["gun", at, level]); if (p.mag) magazine(M.mul(m, p.mag), g.size, p.rounds, p.lift); if (p.live) out.push([p.live.kind, M.mul(m, p.live.at), level]); }
    const f = p.fill; if (f?.held) magazine(M.mul(this.held, f.mag), f.size, f.rounds, f.lift); if (f?.live) out.push(["round", M.mul(this.held, f.live), level]);
    for (const o of this.falling.list) { const at = M.put(o.p, o.q); if (o.kind === "mag") magazine(M.mul(at, M.back(g.middle(o.big))), o.big, o.rounds); else out.push([o.kind, M.mul(at, M.put([-o.half - o.from, 0, 0])), o.age < 1.2 ? level : Math.max(1, level)]); } return out;
  }

  // Into the depth buffer that is bound, through a matrix of the game's.
  mask(matrix) { const gl = this.gl; gl.disable(gl.CULL_FACE); this.arms.outline(M.mul(matrix, Carried.STREET), this.list(2), 2); gl.bindVertexArray(null); }

  // The game's View block, turned to y up.
  view(b) {
    const far = b[19] > 0, from = Carried.in(far ? [0, 1, 2].map((i) => b[36 + i] - b[20 + i] * 1000) : b.slice(16, 19)), x = Carried.in(b.slice(24, 27)), y = Carried.in(b.slice(28, 31));
    return { eye: M.mul(b, Carried.STREET), from, right: V.unit(x), up: V.unit(y), lamps: this.lamps, hues: this.hues, soft: 0.35, calm: 1.6, heat: this.gun.heat, fold: 0, ambient: 0.012, tall: (b[33] * 0.27) / (2 * V.len(y) * (far ? 1 : Math.max(0.05, V.len(V.sub(from, M.at(this.at)))))) };
  }

  // Into the picture that is bound, with its depth. The level follows from how many points long the gun is there.
  draw({ block, level }) {
    const gl = this.gl, v = this.view(block), l = level ?? (v.tall > 420 ? 0 : v.tall > 110 ? 1 : 2); this.level = l; gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    this.arms.begin({ ...v, close: l ? 0 : 1 }); for (const [p, at, n] of this.list(l)) this.arms.draw(p, at, n); gl.disable(gl.CULL_FACE); gl.bindVertexArray(null); gl.activeTexture(gl.TEXTURE0);
  }

  // Flash and smoke for some pictures that nobody sees, so that their programs are finished before the first shot.
  rehearse(on) { this.trial = on ? 0.01 : 0; this.smoke.list.length = 0; if (on) this.smoke.puff([...M.at(this.at || this.held)], [0, 0, 0], 0.01, 0.05, 30, 0); }

  // Flash and smoke, after everything solid.
  haze({ block }) {
    const gl = this.gl, v = this.view(block), m = this.at, p = this.pose, s = p.flashSeed || 0; this.air.draw(v, { at: M.at(m), way: V.unit(M.way(m, [1, 0, 0])), up: V.unit(M.way(m, [0, 1, 0])), power: this.peak ** 0.55 * 1.9, seed: s || 1, size: 0.085 * (0.8 + 0.4 * (s % 1)) }, this.smoke.instances(v.from));
    gl.bindVertexArray(null); gl.depthMask(true); gl.enable(gl.DEPTH_TEST);
  }
}
Carried.in = ([x, y, z]) => [x, z, -y];
Carried.out = ([x, y, z]) => [x, -z, y];
Carried.STREET = [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1];
Carried.HOUSE = M.back(Carried.STREET);
// What shows in the metal is the street about her, and as on her a little of the night, or black steel would be a hole in the picture.
Carried.CUBE = "uniform samplerCube uAround; vec3 around(vec3 d, float rough) { return textureLod(uAround, vec3(d.x, -d.z, d.y), rough * 6.5).rgb + vec3(.075, .080, .090) * (.5 + .5 * d.y); }\n";
return { V, Q, M, Handling, Falling, elbow, Carried, sounds: {"shot":[[0.085,0.42],[1.2249,0.42]],"tail":[[2.9149,1.7],[4.7849,1.7]],"dry":[[6.6548,0.16],[6.9848,0.22]],"selector":[[7.3748,0.16],[7.7048,0.18]],"release":[[8.0547,0.2]],"magout":[[8.4247,0.45],[9.0447,0.45]],"magin":[[9.6647,0.65],[10.4846,0.65]],"magdrop":[[11.3046,0.9],[12.3746,0.6]],"boltback":[[13.1446,0.22],[13.5346,0.22]],"boltforward":[[13.9245,0.11],[14.2045,0.24]],"stock":[[14.6145,0.52],[15.3045,0.34]],"holster":[[15.8144,0.4],[16.3844,0.48]],"grab":[[17.0344,0.45]],"case":[[17.6544,0.45],[18.2744,0.5],[18.9443,0.68],[19.7943,0.55],[20.5143,0.68]],"casemetal":[[21.3643,0.55],[22.0842,0.4],[22.6542,0.5]],"hitstone":[[23.3242,0.65],[24.1442,0.65],[24.9641,0.65],[25.7841,0.4]],"hitmetal":[[26.3541,0.36],[26.8841,0.36],[27.4141,0.38],[27.964,0.7]],"hitwood":[[28.834,0.22],[29.224,0.3]],"hitwater":[[29.6939,0.45],[30.3139,0.55]],"load":[[31.0339,0.14],[31.3439,0.14],[31.6539,0.14],[31.9638,0.14]]} };
})();
