"use strict";
// Rigid bodies that fall, slide, roll, stack and come to rest. A body is one piece or
// many that still hold together. It touches the city with small balls along its edges,
// and other bodies with the same balls against their boards.
//
// Each step finds the contacts once and then goes through four short sub-steps: move the
// speeds, push apart softly, move the bodies, take the push out again. That keeps heaps
// quiet. The same start and the same steps always end the same way.
const STEP = 1 / 60, SUBS = 4, GRAVITY = 9.81, SLOP = 0.0015, NEAR = 0.013, MOST_CONTACTS = 2048, MOST_BODIES = 640;
// Numbers kept for a body: place 0, turn 3, speed 7, spin 10, moved 13, turned 16, one over its mass 19, weight against turning 20 to 28.
const BODY = 30;
// For a contact: three rows of 14 (way, arm x way for both, the same weighed for both, one over the mass), then
// the gap, the grip, three pushes, the speed they met with, the greatest push, and where it is.
const ROWS = 48, CONTACT = 60;

class Bodies {
  constructor(city, { water = null } = {}) {
    this.city = city; this.water = water; this.list = []; this.pins = []; this.ids = 0; this.rest = 0; this.n = 0; this.walker = null;
    this.c = new Float64Array(MOST_CONTACTS * CONTACT); this.a = Array(MOST_CONTACTS); this.b = Array(MOST_CONTACTS); this.key = new Float64Array(MOST_CONTACTS); this.ia = new Int32Array(MOST_CONTACTS); this.ib = new Int32Array(MOST_CONTACTS);
    // Place 0 is the city: it weighs without end and never moves. What sleeps is counted as part of it.
    this.s = new Float64Array((MOST_BODIES + 1) * BODY); this.free = Array.from({ length: MOST_BODIES }, (_, i) => MOST_BODIES - i); this.found = Array.from({ length: 96 }, () => new Float64Array(9));
    this.old = new Map(); this.faces = new Map(); this.some = []; this.hits = []; this.awake = 0;
  }
  /** `parts`: [{ at, q, half: [x, y, z], mass }], boxes in the body's own frame round any origin.
   *  `points`: [[x, y, z, r]], where it touches. `round`: { axis, circles: [[along, radius]] } for what can roll. */
  add({ parts, points, round = null, at, q = Q.one(), v = [0, 0, 0], w = [0, 0, 0], grip = 0.55, spring = 0.12, roll = 0, asleep = false, tag = null }) {
    let m = 0, c = [0, 0, 0];
    for (const p of parts) { m += p.mass; c = V.mad(c, p.at, p.mass); }
    c = V.mul(c, 1 / m);
    const I = [0, 0, 0, 0, 0, 0]; // xx yy zz xy xz yz about the middle of the mass
    for (const p of parts) {
      const [a, b, e] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((k) => Q.turn(p.q || Q.one(), k)), h = p.half.map((k) => (k * 2) ** 2 / 12), J = [h[1] + h[2], h[0] + h[2], h[0] + h[1]], d = V.sub(p.at, c), dd = V.dot(d, d);
      const t = (i, j) => p.mass * (J[0] * a[i] * a[j] + J[1] * b[i] * b[j] + J[2] * e[i] * e[j] + (i === j ? dd : 0) - d[i] * d[j]);
      I[0] += t(0, 0); I[1] += t(1, 1); I[2] += t(2, 2); I[3] += t(0, 1); I[4] += t(0, 2); I[5] += t(1, 2);
    }
    // Nothing is so thin that it could spin without effort.
    const least = m * 0.0012; I[0] += least; I[1] += least; I[2] += least;
    const [xx, yy, zz, xy, xz, yz] = I, A = yy * zz - yz * yz, B = xz * yz - xy * zz, C = xy * yz - xz * yy, det = xx * A + xy * B + xz * C;
    if (!this.free.length) return null;
    const slot = this.free.pop(), S = this.s.subarray(slot * BODY, (slot + 1) * BODY); S.fill(0);
    const body = {
      slot, S, id: ++this.ids, tag, m, im: 1 / m, c, inv: [A / det, B / det, C / det, B / det, (xx * zz - xz * xz) / det, (xy * xz - xx * yz) / det, C / det, (xy * xz - xx * yz) / det, (xx * yy - xy * xy) / det], J: S.subarray(20, 29), R: new Float64Array(9), p: S.subarray(0, 3), q: S.subarray(3, 7), v: S.subarray(7, 10), w: S.subarray(10, 13), grip, spring, roll, still: 0, calm: 0, asleep, touch: [], faces: null, seen: null, wet: 0, age: 0,
      parts: parts.map((p) => { const x = Q.turn(p.q || Q.one(), [1, 0, 0]), y = Q.turn(p.q || Q.one(), [0, 1, 0]), z = Q.turn(p.q || Q.one(), [0, 0, 1]), a = V.sub(p.at, c); return Float64Array.of(...a, ...x, ...y, ...z, ...p.half, Math.hypot(...p.half)); }),
      points: Float64Array.from(points.flatMap((p) => [p[0] - c[0], p[1] - c[1], p[2] - c[2], p[3]])), world: new Float64Array(points.length * 3),
      round: round && { axis: round.axis, circles: round.circles.map(([k, r]) => [k - V.dot(c, round.axis), r]) },
    };
    S.set(V.add(at, Q.turn(q, c)), 0); S.set(q, 3); S.set(v, 7); S.set(w, 10); S[19] = 1 / m;
    let r = 0;
    for (const p of parts) r = Math.max(r, V.len(V.sub(p.at, c)) + Math.hypot(...p.half));
    body.r = r;
    // The box round all of it, in its own frame: most pairs are told apart by it.
    body.lo = [9, 9, 9]; body.hi = [-9, -9, -9];
    for (const g of body.parts) for (let k = 0; k < 3; k++) { const e = Math.abs(g[3 + k]) * g[12] + Math.abs(g[6 + k]) * g[13] + Math.abs(g[9 + k]) * g[14]; body.lo[k] = Math.min(body.lo[k], g[k] - e); body.hi[k] = Math.max(body.hi[k], g[k] + e); }
    this.pose(body);
    this.list.push(body);
    if (!asleep) this.wake(body);
    return body;
  }
  remove(b) {
    this.wake(b);
    const i = this.list.indexOf(b); if (i >= 0) this.list.splice(i, 1);
    if (!b.dead) this.free.push(b.slot);
    b.dead = true;
    this.pins = this.pins.filter((p) => p.a !== b && p.b !== b);
  }
  clear() { for (const b of this.list) { b.dead = true; this.free.push(b.slot); } this.free.sort((a, b) => b - a); this.list = []; this.pins = []; this.old.clear(); this.n = 0; this.ids = 0; this.rest = 0; }
  /** Where the origin the body was made round is now. */
  origin(b) { return V.sub(b.p, Q.turn(b.q, b.c)); }
  /** Two bodies held at one point until the load is too great, like a board on its last nail. */
  pin(a, b, at, load, stiff = 0.5) { const p = { a, b, la: this.into(a, at), lb: b ? this.into(b, at) : at, load, stiff, j: [0, 0, 0], tired: 0 }; this.pins.push(p); return p; }
  into(b, at) { return Q.turn(Q.back(b.q), V.sub(at, b.p)); }
  out(b, l) { return V.add(b.p, Q.turn(b.q, l)); }
  speed(b, at) { return V.add(b.v, V.cross(b.w, V.sub(at, b.p))); }
  /** Wakes a body and all that leans on it. */
  wake(b) {
    const row = [b];
    while (row.length) { const o = row.pop(); if (o.dead || (!o.asleep && o !== b)) continue; o.asleep = false; o.still = 0; o.calm = 0; o.stuck = 0; o.was = null; o.age = Math.min(o.age, 1); for (const t of o.touch) if (t.asleep) row.push(t); o.touch = []; }
  }
  /** A push at a point, in newton seconds. */
  push(b, at, j) {
    this.wake(b);
    this.nudge(b, V.sub(at, b.p), j);
  }
  pose(b) {
    const [x, y, z, w] = b.q, R = b.R, I = b.inv, J = b.J;
    R[0] = 1 - 2 * (y * y + z * z); R[1] = 2 * (x * y - w * z); R[2] = 2 * (x * z + w * y); R[3] = 2 * (x * y + w * z); R[4] = 1 - 2 * (x * x + z * z); R[5] = 2 * (y * z - w * x); R[6] = 2 * (x * z - w * y); R[7] = 2 * (y * z + w * x); R[8] = 1 - 2 * (x * x + y * y);
    for (let i = 0; i < 3; i++) for (let j = i; j < 3; j++) { let s = 0; for (let k = 0; k < 3; k++) s += (R[i * 3] * I[k] + R[i * 3 + 1] * I[3 + k] + R[i * 3 + 2] * I[6 + k]) * R[j * 3 + k]; J[i * 3 + j] = J[j * 3 + i] = s; }
  }
  spread(b) { const { points: l, world: o, R, p } = b; for (let i = 0, k = 0; i < l.length; i += 4, k += 3) { const x = l[i], y = l[i + 1], z = l[i + 2]; o[k] = p[0] + R[0] * x + R[1] * y + R[2] * z; o[k + 1] = p[1] + R[3] * x + R[4] * y + R[5] * z; o[k + 2] = p[2] + R[6] * x + R[7] * y + R[8] * z; } }

  /** A face as numbers: normal, distance, then for each edge its inward normal and distance. */
  plane(f) {
    let g = this.faces.get(f);
    if (g) return g;
    const [a, u, v, w] = this.city.shape(f), n = V.unit(V.cross(u, v)), k = [a, V.add(a, u), V.add(V.add(V.add(a, u), v), w), V.add(a, v)];
    g = new Float64Array(20); g.set([...n, V.dot(n, a)]);
    for (let i = 0; i < 4; i++) { const e = V.sub(k[(i + 1) % 4], k[i]), m = V.unit(V.cross(n, e)); g.set(V.len(e) < 1e-6 ? [0, 0, 0, -1] : [...m, V.dot(m, k[i])], 4 + i * 4); }
    if (this.faces.size > 6000) this.faces.clear();
    this.faces.set(f, g);
    return g;
  }
  /** Remembers a touch for the moment: place, way, depth, key. */
  see(key, px, py, pz, nx, ny, nz, deep) { if (this.seenN < 96) { const f = this.found[this.seenN++]; f[0] = px; f[1] = py; f[2] = pz; f[3] = nx; f[4] = ny; f[5] = nz; f[6] = deep; f[7] = key; f[8] = 0; } }
  /** Of all touches with one way, the deepest and the three farthest out carry it. What only comes near counts for little:
   *  a stave on its back would rock on one point and sink. */
  keep(a, b, grip) {
    const F = this.found, n = this.seenN;
    for (let i = 0; i < n; i++) {
      const f = F[i];
      if (f[8]) continue;
      let many = 0, first = f;
      for (let j = i; j < n; j++) { const g = F[j]; if (!g[8] && f[3] * g[3] + f[4] * g[4] + f[5] * g[5] > 0.94) { g[8] = 2; many++; if (g[6] > first[6] + 1e-4) first = g; } }
      if (many <= 4) { for (let j = i; j < n; j++) if (F[j][8] === 2) { F[j][8] = 1; this.put(a, b, F[j], grip); } continue; }
      this.put(a, b, first, grip); first[8] = 1;
      let two = null, far = 0;
      for (let j = i; j < n; j++) { const g = F[j]; if (g[8] !== 2) continue; const d = ((g[0] - first[0]) ** 2 + (g[1] - first[1]) ** 2 + (g[2] - first[2]) ** 2) * (g[6] > -0.002 ? 1 : 0.01); if (d > far) { far = d; two = g; } }
      if (two) {
        two[8] = 1; this.put(a, b, two, grip);
        const ex = two[0] - first[0], ey = two[1] - first[1], ez = two[2] - first[2], cx = ey * f[5] - ez * f[4], cy = ez * f[3] - ex * f[5], cz = ex * f[4] - ey * f[3];
        let left = null, right = null, l = 1e-5, r = -1e-5;
        for (let j = i; j < n; j++) { const g = F[j]; if (g[8] !== 2) continue; const d = ((g[0] - first[0]) * cx + (g[1] - first[1]) * cy + (g[2] - first[2]) * cz) * (g[6] > -0.002 ? 1 : 0.1); if (d > l) { l = d; left = g; } else if (d < r) { r = d; right = g; } }
        if (left) this.put(a, b, left, grip); if (right) this.put(a, b, right, grip);
      }
      for (let j = i; j < n; j++) if (F[j][8] === 2) F[j][8] = 1;
    }
    this.seenN = 0;
  }
  put(a, b, f, grip) {
    if (this.n >= MOST_CONTACTS) return;
    const i = this.n, o = i * CONTACT, c = this.c, key = f[7];
    this.a[i] = a; this.b[i] = b; this.key[i] = key; this.ia[i] = a.slot; this.ib[i] = b && !b.asleep ? b.slot : 0;
    c[o] = f[3]; c[o + 1] = f[4]; c[o + 2] = f[5]; c[o + 56] = f[0]; c[o + 57] = f[1]; c[o + 58] = f[2];
    c[o + ROWS] = -f[6]; c[o + ROWS + 1] = grip;
    const was = this.old.get(key);
    c[o + ROWS + 2] = was ? was[0] : 0; c[o + ROWS + 3] = was ? was[1] : 0; c[o + ROWS + 4] = was ? was[2] : 0; c[o + ROWS + 6] = 0;
    // How fast they come together, for the bounce and the noise.
    const x = f[0] - a.p[0], y = f[1] - a.p[1], z = f[2] - a.p[2], v = a.v, w = a.w;
    let s = (v[0] + w[1] * z - w[2] * y) * f[3] + (v[1] + w[2] * x - w[0] * z) * f[4] + (v[2] + w[0] * y - w[1] * x) * f[5];
    if (b && !b.asleep) { const x = f[0] - b.p[0], y = f[1] - b.p[1], z = f[2] - b.p[2], v = b.v, w = b.w; s -= (v[0] + w[1] * z - w[2] * y) * f[3] + (v[1] + w[2] * x - w[0] * z) * f[4] + (v[2] + w[0] * y - w[1] * x) * f[5]; }
    // What is near but will not meet in this step costs only time.
    if (f[6] < -0.002 && -f[6] > 0.002 - s * STEP * 1.5) return;
    c[o + ROWS + 5] = s; this.n++;
  }
  /** Balls of one body against the city. */
  ground(b) {
    if (!b.faces || V.len(V.sub(b.seen, b.p)) > 0.12) {
      const e = b.r + 0.2, was = new Map(b.faces?.map((g, i) => [g, b.side[i]])); b.seen = [...b.p]; b.faces = this.city.near(b.p.map((k) => k - e), b.p.map((k) => k + e)).filter((f) => { const l = this.city.look(f).layer; return l !== 16 && l !== 20 && l !== 6; }).map((f) => this.plane(f));
      b.side = Uint8Array.from(b.faces, (g) => was.get(g) || 0);
    }
    // Which faces count: those the middle of the body is in front of, or came from in front of. Of a thin thing the
    // far side is left out, and a heap cannot press its lowest board through the floor.
    const { world: o, points: l, side } = b, faces = this.some; let many = 0;
    for (let i = 0; i < side.length; i++) {
      const g = b.faces[i], x = b.p[0], y = b.p[1], z = b.p[2], d = g[0] * x + g[1] * y + g[2] * z - g[3];
      if (d >= 0) side[i] = 1;
      else if (side[i] && (d < -0.3 || g[4] * x + g[5] * y + g[6] * z < g[7] || g[8] * x + g[9] * y + g[10] * z < g[11] || g[12] * x + g[13] * y + g[14] * z < g[15] || g[16] * x + g[17] * y + g[18] * z < g[19])) side[i] = 0;
      if (d < b.r + NEAR && (d > -0.01 || side[i])) faces[many++] = g;
    }
    const touch = (x, y, z, r, id) => {
      let one = null, two = null, da = 0, db = 0;
      for (let i = 0; i < many; i++) {
        const g = faces[i], d = g[0] * x + g[1] * y + g[2] * z - g[3] - r;
        if (d > NEAR || d < -0.3 - r) continue;
        if (g[4] * x + g[5] * y + g[6] * z < g[7] - 0.003 || g[8] * x + g[9] * y + g[10] * z < g[11] - 0.003 || g[12] * x + g[13] * y + g[14] * z < g[15] - 0.003 || g[16] * x + g[17] * y + g[18] * z < g[19] - 0.003) continue;
        if (!one) { one = g; da = d; continue; }
        const same = g[0] * one[0] + g[1] * one[1] + g[2] * one[2];
        if (same > 0.9) { if (d > da) { one = g; da = d; } } else if (!two || d > db) { two = g; db = d; }
      }
      // Of two, the shallower is the one it came through. The other counts if it is hardly in.
      if (two && Math.max(-da, -db) > 0.05) { if (da < db) { one = two; da = db; } two = null; }
      if (one) this.see(b.id * 4096 + id * 2, x - one[0] * r, y - one[1] * r, z - one[2] * r, one[0], one[1], one[2], -da);
      if (two) this.see(b.id * 4096 + id * 2 + 1, x - two[0] * r, y - two[1] * r, z - two[2] * r, two[0], two[1], two[2], -db);
    };
    for (let i = 0, k = 0; i < l.length; i += 4, k += 3) touch(o[k], o[k + 1], o[k + 2], l[i + 3], i / 4);
    if (b.round) {
      // Something round touches where its rim is lowest, wherever that is just now.
      const a = Q.turn(b.q, b.round.axis);
      b.round.circles.forEach(([k, r], i) => {
        const c = V.mad(b.p, a, k);
        for (let n = 0; n < many; n++) {
          const g = faces[n], s = g[0] * a[0] + g[1] * a[1] + g[2] * a[2], t = [g[0] - a[0] * s, g[1] - a[1] * s, g[2] - a[2] * s], len = V.len(t);
          if (len < 0.08) continue;
          const x = c[0] - (t[0] * r) / len, y = c[1] - (t[1] * r) / len, z = c[2] - (t[2] * r) / len, d = g[0] * x + g[1] * y + g[2] * z - g[3];
          if (d > NEAR || d < -0.1 || g[4] * x + g[5] * y + g[6] * z < g[7] || g[8] * x + g[9] * y + g[10] * z < g[11] || g[12] * x + g[13] * y + g[14] * z < g[15] || g[16] * x + g[17] * y + g[18] * z < g[19]) continue;
          this.see(b.id * 4096 + 2000 + i * 64 + (Math.round(g[0] * 3) + 3) * 9 + Math.round(g[2] * 3), x, y, z, g[0], g[1], g[2], -d);
        }
      });
    }
    this.keep(b, null, b.grip);
  }
  /** Balls of `a` against the boards of `b`. */
  meet(a, b) {
    const { world: o, points: l } = a, R = b.R, p = b.p, { lo, hi } = b; let many = 0;
    // The middle of a, seen from b: tells on which side of a thin board it is.
    const ex = a.p[0] - p[0], ey = a.p[1] - p[1], ez = a.p[2] - p[2], mx = R[0] * ex + R[3] * ey + R[6] * ez, my = R[1] * ex + R[4] * ey + R[7] * ez, mz = R[2] * ex + R[5] * ey + R[8] * ez;
    const wide = a.r + NEAR;
    if (mx < lo[0] - wide || mx > hi[0] + wide || my < lo[1] - wide || my > hi[1] + wide || mz < lo[2] - wide || mz > hi[2] + wide) return;
    for (let i = 0, k = 0; i < l.length && many < 24; i += 4, k += 3) {
      const dx = o[k] - p[0], dy = o[k + 1] - p[1], dz = o[k + 2] - p[2], r = l[i + 3], e = r + NEAR, z = R[2] * dx + R[5] * dy + R[8] * dz;
      if (z < lo[2] - e || z > hi[2] + e) continue;
      const x = R[0] * dx + R[3] * dy + R[6] * dz, y = R[1] * dx + R[4] * dy + R[7] * dz;
      if (x < lo[0] - e || x > hi[0] + e || y < lo[1] - e || y > hi[1] + e) continue;
      let best = 1e9, bx = 0, by = 0, bz = 0;
      for (const g of b.parts) {
        const qx = x - g[0], qy = y - g[1], qz = z - g[2], far = g[15] + r + NEAR;
        if (qx * qx + qy * qy + qz * qz > far * far) continue;
        const u = qx * g[3] + qy * g[4] + qz * g[5], v = qx * g[6] + qy * g[7] + qz * g[8], w = qx * g[9] + qy * g[10] + qz * g[11];
        const au = Math.abs(u) - g[12], av = Math.abs(v) - g[13], aw = Math.abs(w) - g[14];
        if (au > r + NEAR || av > r + NEAR || aw > r + NEAR) continue;
        let nu = 0, nv = 0, nw = 0, d;
        if (au > 0 || av > 0 || aw > 0) {
          nu = au > 0 ? Math.sign(u) * au : 0; nv = av > 0 ? Math.sign(v) * av : 0; nw = aw > 0 ? Math.sign(w) * aw : 0;
          d = Math.hypot(nu, nv, nw); if (d < 1e-9) continue; nu /= d; nv /= d; nw /= d; d -= r;
        } else if (aw >= av - 0.03 && aw >= au - 0.03) {
          // Inside a board: out through the side where the rest of the other piece is.
          const side = (mx - g[0]) * g[9] + (my - g[1]) * g[10] + (mz - g[2]) * g[11], s = Math.abs(side) > g[14] ? Math.sign(side) : Math.sign(w) || 1; nw = s; d = s * w - g[14] - r;
        } else if (av > au) { nv = Math.sign(v) || 1; d = av - r; } else { nu = Math.sign(u) || 1; d = au - r; }
        if (d < best) { best = d; bx = nu * g[3] + nv * g[6] + nw * g[9]; by = nu * g[4] + nv * g[7] + nw * g[10]; bz = nu * g[5] + nv * g[8] + nw * g[11]; }
      }
      if (best > NEAR || best < -0.12) continue;
      const nx = R[0] * bx + R[1] * by + R[2] * bz, ny = R[3] * bx + R[4] * by + R[5] * bz, nz = R[6] * bx + R[7] * by + R[8] * bz;
      this.see((a.id * 4096 + i / 4) * 4096 + 5e13 + b.id, o[k] - nx * r, o[k + 1] - ny * r, o[k + 2] - nz * r, nx, ny, nz, -best); many++;
    }
    if (many) this.keep(a, b, Math.min(a.grip, b.grip));
  }
  /** Her feet: a post that shoves what lies loose. */
  feet(b) {
    const f = this.walker, { world: o, points: l } = b;
    if (!f || (b.p[0] - f.x) ** 2 + (b.p[1] - f.y) ** 2 > (b.r + 0.3) ** 2 || b.p[2] - b.r > f.z + 1.6 || b.p[2] + b.r < f.z) return;
    for (let i = 0, k = 0; i < l.length; i += 4, k += 3) {
      const dx = o[k] - f.x, dy = o[k + 1] - f.y, h = o[k + 2] - f.z, d = Math.hypot(dx, dy) || 1e-6, r = 0.17 + l[i + 3];
      if (h < -0.05 || h > 1.6 || d > r) continue;
      const nx = dx / d, ny = dy / d, s = b.v[0] * nx + b.v[1] * ny, want = Math.max(0, f.vx * nx + f.vy * ny) + Math.min(1, (r - d) * 6);
      // She gives way before a heavy thing does.
      if (s < want) { const j = Math.min((want - s) * b.m * 0.6, 2.2); this.push(b, [o[k], o[k + 1], o[k + 2]], [nx * j, ny * j, 0]); }
      return;
    }
  }

  /** One step of a sixtieth. `hits` then holds what struck hard: [body, other, place, normal, speed, push]. */
  step() {
    const { list, c } = this;
    this.hits.length = 0; this.n = 0;
    const up = list.filter((b) => !b.asleep); this.awake = up.length;
    if (!up.length) return;
    for (const b of up) { b.age += STEP; if (b.slack > 0) b.slack -= STEP; if (this.walker) this.feet(b); }
    for (const b of list) if (!b.asleep || b.world.used !== b.age) { this.spread(b); b.world.used = b.age; }
    for (const a of up) this.ground(a);
    const near = (this.near ??= new Float64Array(MOST_BODIES * 4)), many = list.length;
    for (let i = 0; i < many; i++) { const b = list[i]; near[i * 4] = b.p[0]; near[i * 4 + 1] = b.p[1]; near[i * 4 + 2] = b.p[2]; near[i * 4 + 3] = b.r + NEAR; }
    for (let i = 0; i < many; i++) for (let j = 0, a = list[i], ax = near[i * 4], ay = near[i * 4 + 1], az = near[i * 4 + 2], ar = near[i * 4 + 3], e = a.asleep ? 0 : many * 4; j < e; j += 4) {
      const x = ax - near[j], y = ay - near[j + 1], z = az - near[j + 2], r = ar + near[j + 3];
      if (x > r || x < -r || y > r || y < -r || x * x + y * y + z * z > r * r) continue;
      const b = list[j / 4];
      if (a === b || (!b.asleep && b.id < a.id) || (a.apart && a.apart === b.apart && a.age < 0.12) || ((a.slack > 0 || b.slack > 0) && a.tag && b.tag && a.tag[0].prop === b.tag[0].prop)) continue;
      const from = this.n;
      this.meet(a, b); this.meet(b, a);
      // What sleeps wakes when it is struck or loses its hold.
      if (b.asleep && this.n > from) { let hard = 0; for (let i = from; i < this.n; i++) hard = Math.max(hard, Math.abs(c[i * CONTACT + ROWS + 5])); if (hard * a.m > 0.25 && hard > 0.12) this.wake(b); }
    }
    // Great heaps are reckoned a little coarser.
    const n = this.n, S = this.s, subs = n > 420 ? SUBS - 1 : SUBS, dt = STEP / subs;
    for (let i = 0; i < n; i++) if (this.ib[i] === 0 && this.b[i] && !this.b[i].asleep) this.ib[i] = this.b[i].slot;
    for (let i = 0; i < n; i++) this.ready(i);
    const soft = this.soft(dt);
    for (const b of up) b.S.fill(0, 13, 19);
    for (let s = 0; s < subs; s++) {
      for (const b of up) {
        const T = b.S, g = b.wet ? GRAVITY * (1 - 1.9 * b.wet) : GRAVITY, k = 1 - dt * (0.06 + b.wet * 3), t = 1 - dt * (0.25 + b.roll + b.wet * 3);
        T[7] *= k; T[8] *= k; T[9] = T[9] * k - g * dt; T[10] *= t; T[11] *= t; T[12] *= t;
      }
      for (let i = 0; i < n; i++) { const o = i * CONTACT; if (c[o + ROWS + 2]) for (let r = 0; r < 3; r++) this.give(o + r * 16, this.ia[i] * BODY, this.ib[i] * BODY, c[o + ROWS + 2 + r]); }
      if (this.pins.length) this.hold(dt);
      this.pass(n, dt, soft.bias, soft.mass, soft.less);
      for (const b of up) {
        const T = b.S, fast = Math.hypot(T[10], T[11], T[12]); if (fast > 40) { T[10] *= 40 / fast; T[11] *= 40 / fast; T[12] *= 40 / fast; }
        for (let k = 0; k < 3; k++) { T[k] += T[7 + k] * dt; T[13 + k] += T[7 + k] * dt; T[16 + k] += T[10 + k] * dt; }
        const x = T[3], y = T[4], z = T[5], w = T[6], a = T[10], e = T[11], g = T[12], h = dt / 2, X = x + h * (a * w + e * z - g * y), Y = y + h * (e * w + g * x - a * z), Z = z + h * (g * w + a * y - e * x), W = w - h * (a * x + e * y + g * z), l = 1 / Math.sqrt(X * X + Y * Y + Z * Z + W * W);
        T[3] = X * l; T[4] = Y * l; T[5] = Z * l; T[6] = W * l;
      }
      this.pass(n, dt, 0, 1, 0);
    }
    // Bounce, and what struck hard.
    for (let i = 0; i < n; i++) {
      const o = i * CONTACT, came = c[o + ROWS + 5];
      if (c[o + ROWS + 6] <= 0 || came > -0.45) continue;
      const a = this.a[i], b = this.b[i];
      if (came < -0.7) {
        const A = this.ia[i] * BODY, B = this.ib[i] * BODY, v = this.along(o, A, B), was = c[o + ROWS + 2], now = Math.max(0, was - c[o + 14] * (v + came * a.spring));
        c[o + ROWS + 2] = now; this.give(o, A, B, now - was);
      }
      this.hits.push([a, b, [c[o + 56], c[o + 57], c[o + 58]], [c[o], c[o + 1], c[o + 2]], -came, c[o + ROWS + 6]]);
    }
    this.old.clear();
    for (let i = 0; i < n; i++) { const o = i * CONTACT + ROWS; if (c[o + 2] > 0) this.old.set(this.key[i], [c[o + 2], c[o + 3], c[o + 4]]); }
    for (const b of up) { this.pose(b); if (this.water) { const deep = this.water(b.p) - b.p[2]; b.wet = clamp(deep / 0.12 + 0.5, 0, 1) * (deep > -0.1 ? 1 : 0); } }
    // A nail that has worked to and fro for some seconds is out. Until then it takes some of the swing.
    let out = false;
    for (const p of this.pins) {
      if (p.a.asleep && (!p.b || p.b.asleep)) continue;
      const d = V.sub(p.a.w, p.b ? p.b.w : [0, 0, 0]), k = p.b && !p.b.asleep ? p.b.m / (p.a.m + p.b.m) : 1;
      for (let i = 0; i < 3; i++) { p.a.w[i] -= d[i] * 0.09 * k; if (k < 1) p.b.w[i] += d[i] * 0.09 * (1 - k); }
      if (p.a.still === 0 || (p.b && !p.b.asleep && p.b.still === 0)) p.tired += STEP;
      if (p.tired > 5) out = p.gone = true;
    }
    if (out) this.pins = this.pins.filter((p) => !p.gone);
    this.settle(up);
  }
  soft(dt) { const hertz = 30, z = 10, w = 2 * Math.PI * hertz, a = 2 * z + dt * w, b = dt * w * a, k = 1 / (1 + b); return { bias: w / a, mass: b * k, less: k }; }
  /** The three rows of a contact: along its way, and two across it for the grip. */
  ready(i) {
    const o = i * CONTACT, c = this.c, S = this.s, A = this.ia[i] * BODY, B = this.ib[i] * BODY, nx = c[o], ny = c[o + 1], nz = c[o + 2];
    let tx, ty, tz; if (Math.abs(nz) < 0.7) { const l = Math.hypot(nx, ny); tx = ny / l; ty = -nx / l; tz = 0; } else { const l = Math.hypot(ny, nz); tx = 0; ty = nz / l; tz = -ny / l; }
    c[o + 16] = tx; c[o + 17] = ty; c[o + 18] = tz; c[o + 32] = ny * tz - nz * ty; c[o + 33] = nz * tx - nx * tz; c[o + 34] = nx * ty - ny * tx;
    const ax = c[o + 56] - S[A], ay = c[o + 57] - S[A + 1], az = c[o + 58] - S[A + 2], bx = c[o + 56] - S[B], by = c[o + 57] - S[B + 1], bz = c[o + 58] - S[B + 2];
    for (let r = o; r < o + 48; r += 16) {
      const x = c[r], y = c[r + 1], z = c[r + 2], p = ay * z - az * y, q = az * x - ax * z, s = ax * y - ay * x, J = A + 20;
      c[r + 3] = p; c[r + 4] = q; c[r + 5] = s;
      const P = S[J] * p + S[J + 1] * q + S[J + 2] * s, R = S[J + 3] * p + S[J + 4] * q + S[J + 5] * s, U = S[J + 6] * p + S[J + 7] * q + S[J + 8] * s;
      c[r + 6] = P; c[r + 7] = R; c[r + 8] = U;
      let k = S[A + 19] + p * P + q * R + s * U;
      if (B) {
        const p = by * z - bz * y, q = bz * x - bx * z, s = bx * y - by * x, J = B + 20, P = S[J] * p + S[J + 1] * q + S[J + 2] * s, R = S[J + 3] * p + S[J + 4] * q + S[J + 5] * s, U = S[J + 6] * p + S[J + 7] * q + S[J + 8] * s;
        c[r + 9] = p; c[r + 10] = q; c[r + 11] = s; c[r + 12] = P; c[r + 13] = R; c[r + 15] = U; k += S[B + 19] + p * P + q * R + s * U;
      } else c[r + 9] = c[r + 10] = c[r + 11] = c[r + 12] = c[r + 13] = c[r + 15] = 0;
      c[r + 14] = 1 / k;
    }
  }
  give(r, A, B, j) {
    const c = this.c, S = this.s, x = c[r] * j, y = c[r + 1] * j, z = c[r + 2] * j, m = S[A + 19];
    S[A + 7] += x * m; S[A + 8] += y * m; S[A + 9] += z * m; S[A + 10] += c[r + 6] * j; S[A + 11] += c[r + 7] * j; S[A + 12] += c[r + 8] * j;
    if (B) { const m = S[B + 19]; S[B + 7] -= x * m; S[B + 8] -= y * m; S[B + 9] -= z * m; S[B + 10] -= c[r + 12] * j; S[B + 11] -= c[r + 13] * j; S[B + 12] -= c[r + 15] * j; }
  }
  along(r, A, B) {
    const c = this.c, S = this.s;
    let s = S[A + 7] * c[r] + S[A + 8] * c[r + 1] + S[A + 9] * c[r + 2] + S[A + 10] * c[r + 3] + S[A + 11] * c[r + 4] + S[A + 12] * c[r + 5];
    if (B) s -= S[B + 7] * c[r] + S[B + 8] * c[r + 1] + S[B + 9] * c[r + 2] + S[B + 10] * c[r + 9] + S[B + 11] * c[r + 10] + S[B + 12] * c[r + 11];
    return s;
  }
  /** Once over all contacts. With `bias` they are also pushed apart. */
  pass(n, dt, bias, mass, less) {
    const c = this.c, S = this.s, { ia, ib } = this;
    // The floor comes last, so it has the last word.
    for (let i = n - 1; i >= 0; i--) {
      const o = i * CONTACT, A = ia[i] * BODY, B = ib[i] * BODY;
      let gap = c[o + 48] + S[A + 13] * c[o] + S[A + 14] * c[o + 1] + S[A + 15] * c[o + 2] + S[A + 16] * c[o + 3] + S[A + 17] * c[o + 4] + S[A + 18] * c[o + 5];
      if (B) gap -= S[B + 13] * c[o] + S[B + 14] * c[o + 1] + S[B + 15] * c[o + 2] + S[B + 16] * c[o + 9] + S[B + 17] * c[o + 10] + S[B + 18] * c[o + 11];
      const was = c[o + 50];
      let add = 0, k = 1, l = 0;
      if (gap > 0) add = gap / dt; else if (bias) { add = Math.max(bias * Math.min(0, gap + SLOP), -1.6); k = mass; l = less; }
      const now = Math.max(0, was - c[o + 14] * k * (this.along(o, A, B) + add) - l * was);
      c[o + 50] = now; if (now > c[o + 54]) c[o + 54] = now;
      if (now !== was) this.give(o, A, B, now - was);
      if (now === 0 && c[o + 51] === 0 && c[o + 52] === 0) continue;
      const most = c[o + 49] * now;
      for (let r = 1; r < 3; r++) {
        const R = o + r * 16, t = c[o + 50 + r]; let q = t - c[R + 14] * this.along(R, A, B);
        q = q > most ? most : q < -most ? -most : q;
        c[o + 50 + r] = q; if (q !== t) this.give(R, A, B, q - t);
      }
    }
  }
  /** The pins. One that is asked too much lets go. */
  hold(dt) {
    for (const p of this.pins) {
      const { a, b } = p;
      if (a.asleep && (!b || b.asleep)) continue;
      const ra = Q.turn(a.q, p.la), at = V.add(a.p, ra), rb = b ? Q.turn(b.q, p.lb) : [0, 0, 0], to = b ? V.add(b.p, rb) : p.lb, off = V.sub(at, to);
      for (let k = 0; k < 2; k++) for (const d of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
        const va = V.add(a.v, V.cross(a.w, ra)), vb = b ? V.add(b.v, V.cross(b.w, rb)) : [0, 0, 0], s = V.dot(V.sub(va, vb), d) + V.dot(off, d) * 14;
        const arm = (e, r) => { const x = V.cross(r, d), J = e.J; return e.im + x[0] * (J[0] * x[0] + J[1] * x[1] + J[2] * x[2]) + x[1] * (J[3] * x[0] + J[4] * x[1] + J[5] * x[2]) + x[2] * (J[6] * x[0] + J[7] * x[1] + J[8] * x[2]); };
        const mass = 1 / (arm(a, ra) + (b && !b.asleep ? arm(b, rb) : 0)), j = -s * mass; p.j = V.mad(p.j, d, j);
        this.nudge(a, ra, V.mul(d, j)); if (b && !b.asleep) this.nudge(b, rb, V.mul(d, -j));
      }
      // It turns stiffly round its nail.
      const k = Math.exp(-dt * p.stiff * 6), wb = b ? b.w : [0, 0, 0]; a.w.set(V.add(wb, V.mul(V.sub(a.w, wb), k)));
      p.most = Math.max(p.most || 0, V.len(p.j)); if (V.len(p.j) > p.load) p.gone = true; p.j = [0, 0, 0];
    }
    if (this.pins.some((p) => p.gone)) { for (const p of this.pins) if (p.gone) this.loosened?.(p); this.pins = this.pins.filter((p) => !p.gone); }
  }
  nudge(b, r, j) { const t = V.cross(r, j), { J, v, w, im } = b; for (let k = 0; k < 3; k++) { v[k] += j[k] * im; w[k] += J[k * 3] * t[0] + J[k * 3 + 1] * t[1] + J[k * 3 + 2] * t[2]; } }
  /** What has been quiet for half a second sleeps, together with all it touches. */
  settle(up) {
    const root = new Map(up.map((b) => [b, b])), find = (b) => { while (root.get(b) !== b) { root.set(b, root.get(root.get(b))); b = root.get(b); } return b; };
    for (const b of up) {
      const v = V.dot(b.v, b.v), w = V.dot(b.w, b.w), old = 1 + 3 * smooth(1, 4, b.calm);
      b.still = v < 0.0025 * old && w < 0.02 * old ? b.still + STEP : 0; b.next = [];
      // Small shivers die sooner than great swings, and the longer they last the sooner.
      b.calm = v < 0.06 && w < 1.2 ? b.calm + STEP : 0;
      // What shakes on one spot and gets nowhere for most of a second is at rest too.
      if (!b.was || b.age - b.was[7] > 0.7) {
        const o = b.was, d = o ? Math.abs(b.p[0] - o[0]) + Math.abs(b.p[1] - o[1]) + Math.abs(b.p[2] - o[2]) + b.r * 2 * Math.sqrt(Math.max(0, 1 - (b.q[0] * o[3] + b.q[1] * o[4] + b.q[2] * o[5] + b.q[3] * o[6]) ** 2)) : 9;
        b.stuck = d < 0.014 ? 1 : d < 0.04 && b.age > 4 ? 1 : 0; b.was = [...b.p, ...b.q, b.age];
      }
      if (b.stuck && v < 0.05 && w < 2) b.still = Math.max(b.still, 0.5);
      // The bent end of a stave would rock on its belly for ever.
      if (b.stuck && b.age > 2) for (let i = 0; i < 3; i++) { b.v[i] *= 0.94; b.w[i] *= 0.9; }
      if (v < 0.012 * old && w < 0.12 * old) { const k = 0.95 - 0.04 * old; for (let i = 0; i < 3; i++) { b.v[i] *= k + 0.02; b.w[i] *= k; } }
    }
    const join = (a, b) => { if (root.has(a) && b && root.has(b)) root.set(find(a), find(b)); };
    for (let i = 0; i < this.n; i++) if (this.c[i * CONTACT + ROWS + 2] > 0) { const a = this.a[i], b = this.b[i]; join(a, b); if (b) { a.next?.push(b); b.next?.push(a); } }
    for (const p of this.pins) { join(p.a, p.b); p.a.next?.push(p.b); if (p.b) p.b.next?.push(p.a); }
    // A heap sleeps when all of it is quiet. One or two that still shiver, and get nowhere, do not keep a great heap up.
    const heaps = new Map();
    for (const b of up) {
      const r = find(b); let h = heaps.get(r); if (!h) heaps.set(r, (h = [0, 0, false])); h[0]++;
      if (b.still <= 0.45) { h[1]++; if (b.age < 2.5 || b.calm < 0.4 || V.dot(b.v, b.v) > 0.01 || V.dot(b.w, b.w) > 0.3) h[2] = true; }
    }
    const rests = ([all, up, wild]) => !up || (!wild && up <= all * 0.12);
    for (const b of up) if (rests(heaps.get(find(b)))) { b.asleep = true; b.S.fill(0, 7, 13); b.touch = [...new Set(b.next.filter(Boolean))]; for (const t of b.touch) if (t.asleep && !t.touch.includes(b)) t.touch.push(b); }
  }
}
