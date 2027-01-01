// Her hand lamp, large: a small sister of the lanterns in the streets. A brass
// tank, a burner, a glass with four iron bars and a band round it, a bright lid
// under a black roof. Everything is turned or bent here; there is no file.
// Metres, z up from the table. Drawn by stage.js.
const createLantern = (() => {
  const [BRASS, BLACK, BRIGHT, WOOD, WIRE, WICK] = [0, 1, 2, 3, 4, 5], [NONE, HOLES, SLOTS] = [0, 1, 2], FLAME = [0, 0, 0.1125];
  // Outlines from the axis outward: how far out, how high.
  const TURNED = [
    [BRASS, NONE, [[0, 0.0016], [0.0455, 0.0016], [0.0472, 0.0002], [0.0515, 0], [0.053, 0.0008], [0.0536, 0.0026], [0.0536, 0.0056], [0.0528, 0.0074], [0.0508, 0.0082], [0.0503, 0.009], [0.051, 0.0104], [0.0527, 0.0128], [0.0536, 0.017], [0.0541, 0.0235], [0.0541, 0.03], [0.0535, 0.0366], [0.0524, 0.0404], [0.0516, 0.0416], [0.0526, 0.0424], [0.0537, 0.0436], [0.0541, 0.045], [0.0537, 0.0464], [0.0526, 0.0476], [0.0512, 0.0482], [0.0498, 0.0494], [0.0462, 0.0531], [0.0408, 0.0567], [0.0345, 0.0593], [0.0292, 0.0608], [0.0268, 0.0622], [0.0261, 0.0642], [0.0261, 0.0664], [0.027, 0.0672], [0.0284, 0.0678], [0.0289, 0.0688], [0.0289, 0.0704], [0.0282, 0.0715], [0.0262, 0.0719], [0.0236, 0.072]]],
    [BRASS, HOLES, [[0.0236, 0.072], [0.0236, 0.0745], [0.0252, 0.0772], [0.0298, 0.0809], [0.0356, 0.084], [0.0386, 0.0852]]],
    [BRASS, NONE, [[0.0386, 0.0852], [0.0402, 0.0858], [0.0409, 0.0868], [0.0409, 0.0896], [0.0403, 0.0908], [0.0391, 0.0912], [0.0381, 0.0906], [0.0378, 0.0894], [0.0376, 0.0874], [0.0356, 0.0862], [0.029, 0.0852], [0.013, 0.0848], [0.0094, 0.0856], [0.0086, 0.0872], [0.0084, 0.0946], [0.0078, 0.0954], [0.0066, 0.0954]]],
    [WICK, NONE, [[0.0066, 0.0954], [0.0064, 0.0968], [0.005, 0.0976], [0, 0.0978]]],
    [BRASS, NONE, [[0.0334, 0.166], [0.0334, 0.1716], [0.0372, 0.1716], [0.0386, 0.1704], [0.0402, 0.1694], [0.042, 0.1694], [0.0431, 0.1704], [0.0433, 0.1722], [0.0427, 0.1738], [0.041, 0.1746], [0.0386, 0.1748], [0.0378, 0.1754]]],
    [BRASS, SLOTS, [[0.0378, 0.1754], [0.0376, 0.177], [0.0376, 0.1846]]],
    [BRIGHT, NONE, [[0.0376, 0.1846], [0.0384, 0.1854], [0.052, 0.184], [0.0566, 0.1826], [0.0586, 0.1822], [0.0602, 0.1828], [0.061, 0.1842], [0.0608, 0.1858], [0.0596, 0.187], [0.0576, 0.1877], [0.0556, 0.188]]],
    [BLACK, NONE, [[0.0556, 0.188], [0.0549, 0.1888], [0.0536, 0.1896], [0.0488, 0.1918], [0.0418, 0.1958], [0.0348, 0.2008], [0.0288, 0.2064], [0.0246, 0.2116], [0.0228, 0.2146], [0.0219, 0.2152]]],
    [BLACK, SLOTS, [[0.0219, 0.2152], [0.0217, 0.2162], [0.0217, 0.2214]]],
    [BLACK, NONE, [[0.0217, 0.2214], [0.0222, 0.222], [0.026, 0.2214], [0.0284, 0.2214], [0.0295, 0.2222], [0.0297, 0.2236], [0.0289, 0.2248], [0.0256, 0.2268], [0.019, 0.2294], [0.0126, 0.231], [0.0092, 0.2314]]],
    [BRASS, NONE, [[0.0092, 0.2314], [0.0094, 0.2326], [0.0084, 0.2336], [0.0058, 0.234], [0.0052, 0.2348], [0.0056, 0.2358], [0.0078, 0.237], [0.0088, 0.2388], [0.0088, 0.2406], [0.0076, 0.2424], [0.005, 0.2436], [0, 0.244]]],
  ];
  const GLASS = [[0.0366, 0.0878], [0.0369, 0.092], [0.0388, 0.0985], [0.0415, 0.1075], [0.0433, 0.117], [0.0439, 0.1268], [0.0434, 0.137], [0.0418, 0.1472], [0.0394, 0.156], [0.037, 0.1625], [0.0356, 0.1672], [0.0352, 0.1712]];
  const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], sub = (a, b) => a.map((v, i) => v - b[i]), mad = (a, b, k) => a.map((v, i) => v + b[i] * k);

  /** More points along an outline, so that its curves are round. Sharp corners stay. */
  function finer(list, parts) {
    const out = [];
    for (let i = 0; i < list.length - 1; i++) {
      const p = list[Math.max(0, i - 1)], a = list[i], b = list[i + 1], q = list[Math.min(list.length - 1, i + 2)], long = Math.hypot(b[0] - a[0], b[1] - a[1]), way = (u, v) => unit([v[0] - u[0], v[1] - u[1]]), bend = (u, v, w) => { const s = way(u, v), t = way(v, w); return s[0] * t[0] + s[1] * t[1]; };
      const s = i && bend(p, a, b) > 0.55 ? unit([b[0] - p[0], b[1] - p[1]]) : way(a, b), t = i < list.length - 2 && bend(a, b, q) > 0.55 ? unit([q[0] - a[0], q[1] - a[1]]) : way(a, b);
      for (let k = 0; k < parts; k++) { const u = k / parts, h = [2 * u ** 3 - 3 * u * u + 1, u ** 3 - 2 * u * u + u, -2 * u ** 3 + 3 * u * u, u ** 3 - u * u]; out.push([0, 1].map((c) => h[0] * a[c] + h[1] * s[c] * long + h[2] * b[c] + h[3] * t[c] * long)); }
    }
    return [...out, list[list.length - 1]];
  }
  /** Everything solid as one list of corners: place, direction, [what it is made of, how open it lies, how worn, pattern]. */
  function shape() {
    const at = [], way = [], what = [], index = [], edges = [];
    const corner = (p, n, w) => (at.push(...p), way.push(...n), what.push(...w), at.length / 3 - 1), quad = (a, b, c, d) => index.push(a, b, c, b, d, c);
    const outlines = TURNED.map(([m, pattern, list]) => [m, pattern, finer(list, 3)]);
    for (const [, , l] of outlines) for (let i = 1; i < l.length; i++) edges.push([l[i - 1], l[i]]);
    /** How much of the half circle over a point of an outline is free. */
    const open = (p, n) => {
      let free = 0, all = 0; const o = [p[0] + n[0] * 3e-4, p[1] + n[1] * 3e-4];
      for (let i = 0; i < 15; i++) {
        const a = ((i + 0.5) / 15 - 0.5) * Math.PI, d = [n[0] * Math.cos(a) - n[1] * Math.sin(a), n[1] * Math.cos(a) + n[0] * Math.sin(a)], w = Math.cos(a); let far = 0.03; all += w;
        for (const [u, v] of edges) { const e = [v[0] - u[0], v[1] - u[1]], det = d[0] * -e[1] + d[1] * e[0]; if (Math.abs(det) < 1e-12) continue; const x = u[0] - o[0], y = u[1] - o[1], t = (x * -e[1] + y * e[0]) / det, s = (d[0] * y - d[1] * x) / det; if (t > 1e-5 && s >= 0 && s <= 1 && t < far) far = t; }
        free += w * Math.min(1, far / 0.03) ** 0.7;
      }
      return free / all;
    };
    const N = 112;
    for (const [m, pattern, l] of outlines) {
      let row = null;
      const ring = (p, n, wear) => { const o = open(p, n); return Array.from({ length: N + 1 }, (_, i) => { const a = (i / N) * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a); return corner([p[0] * c, p[0] * s, p[1]], [n[0] * c, n[0] * s, n[1]], [m, o, wear, pattern]); }); };
      const side = (i) => { const [a, b] = [l[i], l[i + 1]], d = unit([b[0] - a[0], b[1] - a[1]]); return [d[1], -d[0]]; };
      for (let i = 0; i < l.length; i++) {
        const a = i ? side(i - 1) : side(0), b = i < l.length - 1 ? side(i) : a, same = a[0] * b[0] + a[1] * b[1], out = a[0] * b[1] - a[1] * b[0], n = unit([a[0] + b[0], a[1] + b[1]]), wear = Math.max(0, Math.min(1, out * 2.2));
        if (same > 0.6) { const r = ring(l[i], n, wear); if (row) for (let k = 0; k < N; k++) quad(row[k], row[k + 1], r[k], r[k + 1]); row = r; }
        else { const r = ring(l[i], a, wear); if (row) for (let k = 0; k < N; k++) quad(row[k], row[k + 1], r[k], r[k + 1]); row = ring(l[i], b, wear); }
      }
    }
    /** A rod along a line. thick(t): its half width there, bump(t, a): what is added to it. */
    function rod(m, line, thick, sides = 14, free = 0.9, bump = null) {
      const T = line.map((p, i) => unit(sub(line[Math.min(line.length - 1, i + 1)], line[Math.max(0, i - 1)]))); let u = unit(cross(T[0], Math.abs(T[0][2]) > 0.9 ? [1, 0, 0] : [0, 0, 1])), row = null;
      line.forEach((p, i) => {
        u = unit(mad(u, T[i], -(u[0] * T[i][0] + u[1] * T[i][1] + u[2] * T[i][2]))); const v = cross(T[i], u), t = i / (line.length - 1), r = thick(t), before = thick(Math.max(0, t - 0.01)), after = thick(Math.min(1, t + 0.01)), long = Math.hypot(...sub(line[Math.min(line.length - 1, i + 1)], line[Math.max(0, i - 1)])) || 1, slope = (after - before) / (0.02 * (line.length - 1) * long * 0.5 || 1);
        const ring = Array.from({ length: sides + 1 }, (_, k) => { const a = (k / sides) * 2 * Math.PI, d = mad(u.map((x) => x * Math.cos(a)), v, Math.sin(a)), e = bump ? bump(t, a) : 0; return corner(mad(p, d, r + e), unit(mad(d, T[i], -slope)), [m, free, bump ? 0.6 : 0.15, NONE]); });
        if (row) for (let k = 0; k < sides; k++) quad(row[k], ring[k], row[k + 1], ring[k + 1]); row = ring;
      });
    }
    const steps = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n));
    // Four bars from the shoulder of the tank to the lid, bent round the glass, and the band that holds them.
    for (let k = 0; k < 4; k++) { const a = ((k + 0.5) * Math.PI) / 2, c = Math.cos(a), s = Math.sin(a); rod(BLACK, steps(30, (t) => { const r = 0.0478 + 0.0042 * Math.sin(Math.PI * Math.min(1, t * 1.02)) + 0.004 * t, z = 0.0488 + 0.1355 * t; return [r * c, r * s, z]; }), () => 0.0017, 12, 0.8); }
    const loop = (r, z, th, m) => rod(m, steps(96, (t) => [r * Math.cos(t * 6.283185), r * Math.sin(t * 6.283185), z]), () => th, 12, 0.75);
    loop(0.0512, 0.1268, 0.0016, BRASS);
    // The wheel that raises the wick, and the cap of the tank.
    const wheel = (from, d, r, thick, m = BRASS) => { const teeth = (t, a) => (t > 0.12 && t < 0.88 ? 0.00035 * Math.sign(Math.sin(a * 34)) : 0), end = (t) => r * Math.min(1, 0.72 + Math.sqrt(Math.max(0, Math.min(t, 1 - t))) * 0.9); rod(m, steps(14, (t) => mad(from, d, thick * t)), end, 204, 0.95, teeth); for (const [q, n] of [[from, d.map((v) => -v)], [mad(from, d, thick), d]]) { const u = unit(cross(n, [0.3, 0.2, 0.9])), v = cross(n, u), mid = corner(mad(q, n, 0.0006), n, [m, 0.9, 0.1, NONE]), rim = steps(40, (t) => corner(mad(mad(q, u, Math.cos(t * 6.2832) * r * 0.74), v, Math.sin(t * 6.2832) * r * 0.74), unit(mad(n, mad(u.map((x) => x * Math.cos(t * 6.2832)), v, Math.sin(t * 6.2832)), 0.25)), [m, 0.9, 0.3, NONE])); for (let i = 0; i < 40; i++) index.push(mid, rim[i], rim[i + 1]); } };
    const w = unit([Math.cos(-0.72), Math.sin(-0.72), 0]); rod(WIRE, [mad([0, 0, 0.0735], w, 0.02), mad([0, 0, 0.0735], w, 0.058)], () => 0.0013); wheel(mad([0, 0, 0.0735], w, 0.0575), w, 0.0082, 0.0042);
    const c = unit([Math.cos(3.7), Math.sin(3.7), 1.15]); wheel([Math.cos(3.7) * 0.0405, Math.sin(3.7) * 0.0405, 0.0552], c, 0.0088, 0.0062);
    // The handle: a wire through two ears on the lid, with a turned grip.
    const lean = 0.2, tip = ([x, z]) => [x, Math.sin(lean) * (z - 0.187), 0.187 + Math.cos(lean) * (z - 0.187)], bow = (t) => { const a = Math.PI * t, x = Math.cos(a); return tip([-0.0632 * Math.sign(x) * Math.abs(x) ** 0.62, 0.187 + 0.112 * Math.sin(a) ** 0.72]); };
    rod(WIRE, steps(90, bow), () => 0.00165, 12);
    for (const s of [-1, 1]) { rod(BRASS, steps(6, (t) => [s * (0.0585 + 0.0078 * t), 0, 0.187]), (t) => (t < 0.05 || t > 0.95 ? 0.003 : 0.0038), 20); }
    const grip = (t) => 0.0062 + 0.0022 * Math.sin(Math.PI * t) ** 0.8 - 0.0007 * (Math.abs(t - 0.12) < 0.02 || Math.abs(t - 0.88) < 0.02 ? 1 : 0); rod(WOOD, steps(60, (t) => tip([-0.027 + 0.054 * t, 0.299])), grip, 28);
    for (const s of [-1, 1]) rod(BRASS, steps(8, (t) => tip([s * (0.0262 + 0.0042 * t), 0.299])), (t) => 0.0068 - 0.0034 * t * t, 24);
    return { at, way, what, index };
  }

  const VERTEX = `#version 300 es
precision highp float; layout(location=0) in vec3 at; layout(location=1) in vec3 way; layout(location=2) in vec4 what; uniform mat4 lens, turn; out vec3 p, n, rest, restN; out vec4 of;
void main() { vec4 q = turn * vec4(at, 1.); p = q.xyz; n = mat3(turn) * way; rest = at; restN = way; of = what; gl_Position = lens * q; }`;
  const NOISE = `
float hash(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float value(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
float cloud(vec3 p) { return value(p) * .5 + value(p * 2.1) * .28 + value(p * 4.3) * .15 + value(p * 8.7) * .07; }`;
  const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DArrayShadow;
in vec3 p, n, rest, restN; in vec4 of; layout(location=0) out vec4 o; uniform vec3 eye, fire; uniform float flicker; uniform mat4 turn;
` + STAGE_LAMPS + NOISE;
  const SOLID = HEAD + `
void main() {
  int m = int(of.x + .5), pattern = int(of.w + .5); vec3 N = normalize(n), V = normalize(eye - p); if (dot(N, V) < 0.) N = -N; float ao = of.y, wear = of.z, foot = max(length(dFdx(rest)), length(dFdy(rest)));
  float r = length(rest.xy), a = atan(rest.y, rest.x), big = cloud(rest * 70. + 3.), small_ = cloud(rest * 420.), scratch = value(vec3(a * 26., rest.z * 5200., r * 5200.)), clear_ = 1. - smoothstep(.00006, .0003, foot);
  vec3 color, F0; float rough, metal = 1., hole = 0.; vec3 G = N;
  // Fine rings from the lathe.
  float grain = (scratch - .5) * clear_;
  if (m == 0) { float old = smoothstep(.42, .78, big * .62 + (1. - ao) * .72 + small_ * .16 - wear * .35); color = mix(vec3(.86, .6, .27), vec3(.36, .215, .095), old * .82); color = mix(color, vec3(.10, .115, .07), smoothstep(.8, 1.05, old + (1. - ao) * .5) * .5); rough = mix(.2, .46, old) + (small_ - .5) * .16; }
  else if (m == 1) { float chip = smoothstep(.62, .74, wear * .62 + small_ * .42 + big * .16); color = mix(vec3(.0115, .0108, .0105), vec3(.42, .40, .38), chip); metal = chip; rough = mix(.27 + big * .16, .42, chip) + (1. - ao) * .18; }
  else if (m == 2) { float old = smoothstep(.5, .9, big + (1. - ao) * .6); color = mix(vec3(.66, .655, .64), vec3(.33, .31, .28), old * .7); rough = .17 + old * .22 + (small_ - .5) * .1; }
  else if (m == 3) { float g = value(vec3(rest.x * 26., rest.yz * 900.)) * .6 + value(vec3(rest.x * 60., rest.yz * 2300.)) * .4; color = mix(vec3(.075, .030, .014), vec3(.19, .085, .036), g) * (.75 + .5 * big); metal = 0.; rough = .36 + .2 * (1. - g); }
  else if (m == 4) { color = vec3(.36, .35, .34) * (.7 + .5 * big); rough = .33 + small_ * .2; }
  else { color = vec3(.012); metal = 0.; rough = .9; }
  if (pattern == 1) { vec2 q = vec2(fract(a * 24. / 6.2831853) - .5, (r - .0304) / .0042); q.x *= 1.9; hole = 1. - smoothstep(.34, .40, length(vec2(q.x, q.y * .5)) - foot * 30.); }
  if (pattern == 2) { bool low = rest.z < .2; vec2 q = vec2((fract(a * (low ? 20. : 14.) / 6.2831853) - .5) * (low ? 11.8 : 9.7), (rest.z - (low ? .1806 : .2188)) * 1000.); vec2 d = abs(q) - vec2(1.5, low ? 1.4 : .8); hole = 1. - smoothstep(-.05, .22, length(max(d, 0.)) + min(max(d.x, d.y), 0.) - .8); }
  if (m == 0 || m == 2) { vec3 up = turn[2].xyz, run = up - N * dot(N, up); if (dot(run, run) > 1e-4) N = normalize(N + normalize(run) * grain * .10); } // across the rings
  vec3 bend = vec3(small_, cloud(rest * 420. + 11.), cloud(rest * 420. + 23.)) - .5; N = normalize(N + bend * (m == 1 ? .07 : .035));
  vec3 dx = dFdx(N), dy = dFdy(N); rough = clamp(sqrt(sqrt(pow(clamp(rough, .1, 1.), 4.) + min(.15, .4 * (dot(dx, dx) + dot(dy, dy))))), .12, 1.);
  float nv = max(.03, dot(N, V)); F0 = mix(vec3(.045), color, metal); vec3 flat_ = color * (1. - metal), lit = soft(N) * ao, shine = vec3(0.), R = reflect(-V, N);
  for (int i = 0; i < 3; i++) {
    vec3 L = lampDir[i]; float nl = dot(N, L); if (nl <= 0.) continue; float s = reach(i, p, G); vec3 H = normalize(L + V), h = lampHue[i] * s * nl; float F = pow5(1. - max(0., dot(V, H)));
    lit += h; shine += h * (F0 + (1. - F0) * F) * glint(rough * rough, max(0., dot(N, H)), nl, nv, lampSize[i]) * mix(.5, 1., ao);
  }
  // Its own flame, where neither the burner nor the ring over the glass is in the way.
  { vec3 q = vec3(0., 0., .1125) - rest; float d2 = dot(q, q); vec3 L = normalize(fire - p); float nl = max(0., dot(N, L)), low = r * (.1125 - .0905) / max(1e-4, .1125 - rest.z), high = r * (.1694 - .1125) / max(1e-4, rest.z - .1125), free = 1.;
    if (rest.z < .0905) free = smoothstep(.0385, .0425, low); if (rest.z > .1735) free = smoothstep(.0415, .045, high); if (rest.z > .1755 && r < .0384) free = 0.; vec3 h = vec3(1., .47, .15) * .0052 * flicker * free * nl / (d2 + .0002); vec3 H = normalize(L + V);
    lit += h; shine += h * F0 * glint(rough * rough, max(0., dot(N, H)), nl, nv, .5) * .6; }
  float edge = pow5(1. - nv); vec3 env = textureLod(around, R, rough * 6.5).rgb * (F0 + (max(vec3(1. - rough), F0) - F0) * edge) * mix(.35, 1., ao);
  vec3 c = flat_ * lit + shine + env; c = mix(c, vec3(.002) + (m == 0 && rest.z > .1 ? vec3(.9, .34, .08) * .35 * flicker : vec3(0.)), hole);
  if (m == 5) c += vec3(1., .22, .03) * .7 * smoothstep(.0962, .0978, rest.z);
  o = vec4(min(c, vec3(24.)), 1.);
}`;
  const CLEAR = HEAD + `uniform float inner;
void main() { // the glass: what it mirrors, a little soot and the haze round the flame
  vec3 N = normalize(n), V = normalize(eye - p); if (dot(N, V) < 0.) N = -N; float nv = max(.02, dot(N, V)), F = .04 + .96 * pow5(1. - nv); vec3 wave = vec3(cloud(rest * 60.), cloud(rest * 60. + 9.), cloud(rest * 60. + 17.)) - .5; N = normalize(N + wave * .05);
  vec3 c = textureLod(around, reflect(-V, N), .8).rgb * F; for (int i = 0; i < 3; i++) { vec3 L = lampDir[i], H = normalize(L + V); float nl = dot(N, L); if (nl > 0.) c += lampHue[i] * nl * F * glint(.006, max(0., dot(N, H)), nl, nv, .10); }
  float soot = smoothstep(.140, .172, rest.z) * (.32 + .3 * cloud(rest * 90.)) + smoothstep(.45, .8, cloud(rest * 130.)) * .05, thick = pow(1. - nv, 2.5);
  c += vec3(1., .5, .17) * (.035 + .10 * thick + .16 * soot) * flicker * exp(-abs(rest.z - .118) * 26.) * 1.4;
  o = vec4(min(c, vec3(16.)) * (inner > .5 ? .55 : 1.), min(1., F * .55 + soot * .5 + thick * .22));
}`;
  const FLAME_V = `#version 300 es
precision highp float; uniform mat4 lens; uniform vec3 fire, right, up_; out vec2 q; void main() { q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; vec3 p = fire + right * q.x * .0135 + up_ * (q.y * .021 + .0045); gl_Position = lens * vec4(p, 1.); }`;
  const FLAME_F = `#version 300 es
precision highp float; in vec2 q; layout(location=0) out vec4 o; uniform float time, flicker;
void main() { // a flat wick gives a broad flame with a pointed tip: dark and blue below, white in the middle
  float y = q.y * .5 + .5, sway = sin(time * 5.1 + y * 3.) * .03 * y * y + sin(time * 11.7) * .012 * y, x = q.x - sway, t = clamp((y - .07) / (.80 * flicker), 0., 1.2);
  float wide = .52 * pow(max(0., 1. - t), .62) * smoothstep(-.12, .30, t) + .02, d = abs(x) / wide, body = (1. - smoothstep(.45, 1.02, d)) * smoothstep(0., .06, y - .04) * step(t, 1.);
  float core = (1. - smoothstep(0., .75, d)) * smoothstep(.12, .42, t); vec3 c = mix(vec3(1., .36, .07) * 3.2, vec3(1., .74, .38) * 9., core) * smoothstep(.02, .30, t) + vec3(.10, .22, 1.) * .5 * (1. - smoothstep(.0, .24, t));
  o = vec4(c * body, body * .75 * smoothstep(.05, .3, t));
}`;

  return function (gl, program) {
    const s = shape(), solid = program(gl, VERTEX, SOLID), clear = program(gl, VERTEX, CLEAR), dark = program(gl, VERTEX, "#version 300 es\nprecision mediump float; void main() {}"), flame = program(gl, FLAME_V, FLAME_F);
    const mesh = ({ at, way, what, index }) => {
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      [[at, 3], [way, 3], [what, 4]].forEach(([list, n], i) => { gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(list), gl.STATIC_DRAW); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 0, 0); });
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(index), gl.STATIC_DRAW); gl.bindVertexArray(null); return { vao, n: index.length };
    };
    /** The glass has two sides, drawn from the back to the front. */
    const pane = (thin) => { const l = finer(GLASS, 4), at = [], way = [], what = [], index = [], N = 96; l.forEach((p, i) => { const a = l[Math.max(0, i - 1)], b = l[Math.min(l.length - 1, i + 1)], d = unit([b[0] - a[0], b[1] - a[1]]); for (let k = 0; k <= N; k++) { const t = (k / N) * 2 * Math.PI, c = Math.cos(t), e = Math.sin(t), r = p[0] - thin; at.push(r * c, r * e, p[1]); way.push(d[1] * c, d[1] * e, -d[0]); what.push(0, 1, 0, 0); if (i && k) { const q = i * (N + 1) + k; index.push(q - N - 2, q - N - 1, q - 1, q - N - 1, q, q - 1); } } }); return mesh({ at, way, what, index }); };
    const body = mesh(s), outer = pane(0), inner = pane(0.0016), empty = gl.createVertexArray();
    const show = (m) => { gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0); };
    return {
      triangles: s.index.length / 3,
      mask(lens, at) { gl.useProgram(dark.p); gl.uniformMatrix4fv(dark.lens, false, lens); gl.uniformMatrix4fv(dark.turn, false, at); show(body); },
      draw(cam, at, light) {
        const t = cam.time, flicker = 1 + 0.035 * Math.sin(t * 9.1) * Math.sin(t * 3.3) + 0.02 * Math.sin(t * 23), fire = [0, 1, 2].map((r) => at[r + 8] * FLAME[2] + at[r + 12]);
        const use = (u) => { gl.useProgram(u.p); gl.uniformMatrix4fv(u.lens, false, cam.clip); gl.uniformMatrix4fv(u.turn, false, at); gl.uniform3fv(u.eye, cam.eye); gl.uniform3fv(u.fire, fire); gl.uniform1f(u.flicker, flicker); light(u); };
        use(solid); show(body);
        gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.CULL_FACE);
        use(clear); gl.uniform1f(clear.inner, 1); gl.cullFace(gl.FRONT); show(outer); show(inner);
        const up = [at[8], 0, at[10]], l = Math.hypot(...up) || 1, U = l > 0.2 ? up.map((v) => v / l) : [0, 0, 1];
        gl.disable(gl.CULL_FACE); gl.useProgram(flame.p); gl.uniformMatrix4fv(flame.lens, false, cam.clip); gl.uniform3fv(flame.fire, fire); gl.uniform3f(flame.right, U[2], 0, -U[0]); gl.uniform3fv(flame.up_, at.slice(8, 11)); gl.uniform1f(flame.time, t); gl.uniform1f(flame.flicker, flicker); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.enable(gl.CULL_FACE); use(clear); gl.uniform1f(clear.inner, 1); gl.cullFace(gl.BACK); show(inner); gl.uniform1f(clear.inner, 0); show(outer);
        gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.depthMask(true);
      },
    };
  };
})();
