// Small mathematics: vectors are arrays of 3, turns are quaternions [x, y, z, w],
// places are column-major 4 x 4 matrices.
"use strict";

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
