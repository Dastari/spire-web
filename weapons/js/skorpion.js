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
"use strict";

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
