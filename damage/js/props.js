"use strict";
// Crates and barrels, made of the pieces a cooper and a crate maker would use, held
// together by nails and hoops that can bear so much and no more. A push goes into the
// piece it meets, from there into what holds that piece, and what cannot bear it lets
// go. Whatever still holds together afterwards is one body. So a cracked crate and a
// heap of boards are the same thing at different times.
//
// A piece lies in its own frame: x across the grain, y along it, z out of the prop.
const TEXELS = 16, ROW_PIECES = 256, PIECE_ROWS = 16, MOST_PIECES = ROW_PIECES * PIECE_ROWS, HOLES = 6;
const FLAT = 0, STAVE = 1, RING = 2, HEAD = 3, BALL = 4;
const WEIGHT = { wood: 560, iron: 7800, paper: 700 };
/** The bullet weighs 4.7 g and comes with 317 m/s. This much more is put in for the look of it. */
const PUNCH = 2.2;
// Long stretches of single planks in the timber picture, two metres a side: across, from, to.
const PLANKS = [[0.095, 0.83, 2.71], [0.655, 1.92, 3.8], [1.17, 0.09, 1.96], [1.525, 0.19, 2.06], [1.7125, 1.05, 2.9], [0.9925, 0.68, 2.53]];
const TINT = { oak: [0x7a, 0x55, 0x40], wood: [0x91, 0x60, 0x3b], steel: [0x65, 0x63, 0x5d], hoop: [0x49, 0x45, 0x40], paper: [0xc6, 0xb6, 0x93], stave: [0x8a, 0x60, 0x40] };

class Props {
  constructor(bodies, chance, table, { small = false, say = () => {}, bits = null } = {}) {
    Object.assign(this, { bodies, chance, say, bits, small, table, most: small ? 90 : 260 });
    this.data = new Float32Array(MOST_PIECES * TEXELS * 4); this.dirty = new Set(); this.pieces = Array(MOST_PIECES).fill(null);
    bodies.loosened = (p) => this.gaveWay(p);
    this.build();
  }
  build() {
    this.chance.seed(77); this.list = []; this.loose = []; this.later = []; this.free = Array.from({ length: MOST_PIECES }, (_, i) => MOST_PIECES - 1 - i); this.pieces.fill(null); this.touched = false; this.busy = 0;
    this.list = this.table.map((t, i) => (t[0] === "barrel" ? this.barrel(i, t) : this.crate(i, t)));
  }
  reset() { this.bodies.clear(); this.build(); }

  // ---- making them
  prop(index, kind, [, x, y, z, yaw], size) { return { index, kind, at: [x, y, z], q: Q.axis([0, 0, 1], yaw), size, pieces: [], broken: false, whole: true, r: Math.hypot(...size) / 2 }; }
  piece(prop, { shape = FLAT, at, x, y, L, W, T, bend = 0, off = 0, tint, layer = 4, stuff = "wood", flags = 0, inset = 0, uv = null, part }) {
    const c = this.chance, id = this.free.pop(), [px, from, to] = PLANKS[Math.floor(c.one() * PLANKS.length)], k = c.in(0.82, 1.12), warm = c.in(-0.03, 0.03);
    const p = { id, prop, shape, at, q: Q.frame(x, y, V.cross(x, y)), L, W, T, bend, off, layer, stuff, flags, inset, part, lo: -L / 2, hi: L / 2, endLo: 0, endHi: 0, holes: [], bonds: [], body: null, own: 0, fade: 0,
      tint: tint.map((v, i) => clamp((v / 255) * k * (1 + (1 - i) * warm))), uv: uv || [px + c.in(-0.01, 0.01), c.in(from + L / 2, Math.max(from + L / 2 + 0.01, to - L / 2))] };
    p.mass = L * W * T * WEIGHT[stuff]; p.bends = shape === STAVE ? 0.074 : 0.07;
    this.pieces[id] = p; prop.pieces.push(p);
    return p;
  }
  bond(a, b, at, load) { const o = { a, b, at, load: load * this.chance.in(0.8, 1.25), full: load }; a.bonds.push(o); b.bonds.push(o); return o; }
  crate(index, t) {
    const [w, d, h] = [t[5] || 0.71, t[6] || 0.57, t[7] || 0.56], prop = this.prop(index, "crate", t, [w, d, h]), c = this.chance, X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1], X_ = [-1, 0, 0], Y_ = [0, -1, 0];
    const T = 0.014, B = 0.028, high = 0.072, wall = 0.022, gap = 0.004, posts = {}, rails = {};
    const plank = (o) => this.piece(prop, { T, tint: TINT.oak, flags: 1, inset: 0.034, ...o }), batten = (o) => this.piece(prop, { T: B, tint: TINT.wood, flags: 1, inset: 0.03, ...o });
    for (const s of [-1, 1]) for (const e of [0, 1]) {
      const z = e ? h - high / 2 : high / 2;
      rails["y" + s + e] = batten({ part: "rail", at: [0, s * (d / 2 - 0.001), z], x: s < 0 ? Z : [0, 0, -1], y: X, L: w + 0.018, W: high });
      rails["x" + s + e] = batten({ part: "rail", at: [s * (w / 2 - 0.001), 0, z], x: s > 0 ? Z : [0, 0, -1], y: Y, L: d - 0.034, W: high });
    }
    for (const s of [-1, 1]) for (const e of [-1, 1]) posts["" + s + e] = batten({ part: "post", at: [e * (w / 2 - 0.035), s * (d / 2 - 0.001), h / 2], x: s < 0 ? X : X_, y: Z, L: h - 2 * high - 0.004, W: 0.068 });
    // Walls, lid and floor.
    const rows = Math.max(3, Math.round((h - 0.03) / 0.115)), tall = (h - 0.036) / rows, across = Math.max(3, Math.round((d - 0.05) / 0.115)), deep = (d - 0.046) / across;
    for (const s of [-1, 1]) for (let i = 0; i < rows; i++) {
      const z = 0.018 + (i + 0.5) * tall;
      const a = plank({ part: "wall", at: [c.in(-0.002, 0.002), s * (d / 2 - wall), z], x: s < 0 ? Z : [0, 0, -1], y: X, L: w - 0.03, W: tall - gap }), b = plank({ part: "wall", at: [s * (w / 2 - wall), c.in(-0.002, 0.002), z], x: s > 0 ? Z : [0, 0, -1], y: Y, L: d - 0.062, W: tall - gap });
      for (const e of [-1, 1]) { this.bond(a, posts["" + s + e], [e * (w / 2 - 0.035), s * (d / 2 - 0.015), z], 2.4); this.bond(b, posts["" + e + s], [s * (w / 2 - wall), e * (d / 2 - 0.035), z], 2.4); }
      if (i === 0 || i === rows - 1) { this.bond(a, rails["y" + s + (i ? 1 : 0)], [0, s * (d / 2 - 0.015), z], 2.6); this.bond(b, rails["x" + s + (i ? 1 : 0)], [s * (w / 2 - 0.015), 0, z], 2.6); }
    }
    const lid = [];
    for (const e of [0, 1]) for (let i = 0; i < across; i++) {
      const y = -d / 2 + 0.023 + (i + 0.5) * deep, a = plank({ part: e ? "lid" : "floor", at: [0, y, e ? h - 0.0155 : 0.0095], x: e ? Y_ : Y, y: X, L: w - 0.032, W: deep - gap });
      for (const s of [-1, 1]) this.bond(a, rails["x" + s + e], [s * (w / 2 - 0.02), y, e ? h - 0.02 : 0.02], e ? 1.8 : 2.8);
      if (i === 0 || i === across - 1) this.bond(a, rails["y" + (i ? 1 : -1) + e], [0, y, e ? h - 0.02 : 0.02], 2);
      if (e) lid.push(a);
    }
    for (const s of [-1, 1]) for (const e of [0, 1]) for (const k of [-1, 1]) { this.bond(rails["y" + s + e], posts["" + s + k], [k * (w / 2 - 0.035), s * d / 2, e ? h - high : high], 5.5); this.bond(rails["x" + k + e], posts["" + s + k], [k * (w / 2 - 0.01), s * (d / 2 - 0.02), e ? h - high : high], 5.5); }
    // A brace across the front, and steel bands that fold over the lid.
    const run = [w - 0.17, h - 2 * high - 0.03], l = Math.hypot(...run), a = [run[0] / l, 0, run[1] / l], brace = batten({ part: "brace", at: [0, -d / 2 - 0.002, h / 2], x: V.cross(a, Y_), y: a, L: l - 0.03, W: 0.066, T: 0.022 });
    this.bond(brace, posts["-1-1"], [-w / 2 + 0.09, -d / 2, high + 0.03], 3.2); this.bond(brace, posts["-11"], [w / 2 - 0.09, -d / 2, h - high - 0.03], 3.2);
    for (const s of [-1, 1]) {
      const strap = (o) => this.piece(prop, { part: "band", W: 0.038, T: 0.0028, tint: TINT.steel, layer: 0, stuff: "iron", flags: 4, inset: 0.02, uv: [c.in(0, 2), c.in(0, 2)], ...o }), x = s * w * 0.28, top = strap({ at: [x, 0, h - 0.007], x: X_, y: Y, L: d + 0.032 });
      for (const i of [0, Math.floor(across / 2), across - 1]) this.bond(top, lid[i], [x, lid[i].at[1], h - 0.01], 2.2);
      for (const e of [-1, 1]) { const side = strap({ at: [x, e * (d / 2 + 0.0145), h / 2 - 0.004], x: e < 0 ? X : X_, y: Z, L: h - 0.02 }); this.bond(side, top, [x, e * d / 2, h - 0.01], 3); for (const k of [0, 1]) this.bond(side, rails["y" + e + k], [x, e * (d / 2 + 0.01), k ? h - 0.03 : 0.03], 2.4); }
    }
    const ticket = this.piece(prop, { part: "ticket", at: [-0.01, lid[Math.floor(across / 2)].at[1], h - 0.0072], x: V.unit([1, 0.09, 0]), y: V.unit([-0.09, 1, 0]), L: Math.min(0.105, deep * 0.95), W: 0.15, T: 0.0009, tint: TINT.paper, layer: 9, stuff: "paper", uv: [0.125, 0.875] });
    this.bond(ticket, lid[Math.floor(across / 2)], ticket.at, 0.5);
    prop.boards = prop.pieces.filter((p) => p.part === "wall" || p.part === "brace").length;
    return this.stand(prop);
  }
  barrel(index, t) {
    const h = 0.83, r = 0.29, R = r * 1.11, n = 18, prop = this.prop(index, "barrel", t, [2 * R + 0.02, 2 * R + 0.02, h]), c = this.chance, T = 0.022, staves = [], hoops = [], bung = Math.floor(c.one() * n);
    prop.round = { r, R }; prop.staves = staves; prop.hoops = hoops;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 2 * Math.PI, out = [Math.cos(a), Math.sin(a), 0];
      staves.push(this.piece(prop, { part: "stave", shape: STAVE, at: [out[0] * (R - T / 2), out[1] * (R - T / 2), h / 2], x: [-out[1], out[0], 0], y: [0, 0, 1], L: h, W: (2 * Math.PI * R) / n - 0.0014, T, bend: R - r, off: R, tint: TINT.stave, flags: i === bung ? 2 : 0 }));
    }
    [0.05, 0.25, 0.72, 0.93].forEach((k) => {
      const z = h * k + 0.004, f = (2 * z) / h - 1, q = r + (R - r) * (1 - f * f) + 0.0022, o = this.piece(prop, { part: "hoop", shape: RING, at: [0, 0, z], x: [1, 0, 0], y: [0, 1, 0], L: 2 * Math.PI * q, W: 0.04, T: 0.0036, bend: q, off: 0, tint: TINT.hoop, layer: 0, stuff: "iron", flags: 4, uv: [c.in(0, 2), c.in(0, 2)] });
      o.turned = c.in(0, 6.28); o.q = Q.axis([0, 0, 1], o.turned); o.high = z > h / 2;
      hoops.push(o);
      for (const s of staves) this.bond(o, s, [s.at[0], s.at[1], z], 7);
    });
    // Five boards make a head. They sit in a groove of the staves.
    for (const e of [0, 1]) {
      const rh = r - 0.017, turn = c.in(0, 3.14), u = [Math.cos(turn), Math.sin(turn), 0], v = [-u[1], u[0], 0], wide = (2 * rh) / 5, row = [];
      for (let i = 0; i < 5; i++) {
        const o = (i - 2) * wide, edge = Math.max(0, Math.abs(o) - wide / 2), L = 2 * Math.sqrt(rh * rh - edge * edge), z = e ? h - 0.045 : 0.045, x = e ? u : V.mul(u, -1), b = this.piece(prop, { part: "head", shape: HEAD, at: V.add(V.mul(u, o), [0, 0, z]), x, y: v, L, W: wide - 0.0014, T: 0.017, bend: rh, off: e ? o : -o, tint: TINT.stave });
        for (const s of [-1, 1]) { const p = V.add(V.mul(u, o), V.mul(v, (s * L) / 2)), near = [...staves].sort((a, b) => V.len(V.sub([a.at[0], a.at[1], 0], p)) - V.len(V.sub([b.at[0], b.at[1], 0], p))).slice(0, 2); for (const n of near) this.bond(b, n, [p[0], p[1], z], 2.6); }
        if (i) this.bond(b, row[i - 1], [u[0] * (o - wide / 2), u[1] * (o - wide / 2), z], 2);
        row.push(b);
      }
    }
    return this.stand(prop);
  }
  /** As it stands in the city: one sleeping body. */
  stand(prop) {
    prop.many = prop.pieces.length; prop.opened = false;
    this.embody(prop.pieces, { at: prop.at, q: prop.q, asleep: true });
    prop.body = prop.pieces[0].body;
    for (const p of prop.pieces) this.write(p);
    return prop;
  }

  /** What lay on a crate, as single things that can roll away: [[place, tint]], in the city's metres. */
  spill(prop, fruit, asleep) {
    if (prop.spilt) return;
    prop.spilt = { index: prop.index, kind: "fruit", at: prop.at, q: prop.q, size: prop.size, pieces: [], bonds: [] };
    const c = this.chance;
    for (const [at, tint] of fruit) {
      if (!this.free.length) return;
      const r = c.in(0.056, 0.063), p = this.piece(prop.spilt, { part: "fruit", shape: BALL, at: [0, 0, 0], x: V.unit([1, c.in(-0.9, 0.9), 0]), y: [0, 0, 1], L: 2 * r, W: 2 * r, T: 2 * r, tint, layer: 3, stuff: "fruit" });
      p.q = Q.mul(Q.axis([c.in(-1, 1), 1, 0], c.in(-0.3, 0.3)), p.q); p.mass = 0.26; p.own = 1; p.wide = r;
      const b = this.embody([p], { at: [at[0], at[1], at[2] + r], q: Q.one(), asleep }); if (b) this.loose.push(b);
      this.write(p);
    }
    if (asleep && prop.body) { const own = prop.spilt.pieces.map((p) => p.body); prop.body.touch.push(...own); for (const b of own) b.touch.push(prop.body); }
    this.thin();
  }

  // ---- bodies from pieces
  /** The box of a piece, or some for a hoop, in the frame of the prop. */
  boxes(p) {
    if (p.shape === BALL) { const h = p.wide * 0.62; return [{ at: p.at, q: p.q, half: [h, h, h], mass: p.mass }]; }
    if (p.shape === RING) return Array.from({ length: 12 }, (_, i) => { const a = ((i + 0.5) / 12) * 6.2832, o = [Math.cos(a) * p.bend, Math.sin(a) * p.bend, 0]; return { at: V.add(p.at, Q.turn(p.q, o)), q: Q.mul(p.q, Q.axis([0, 0, 1], a + Math.PI / 2)), half: [p.bend * 0.262, p.T / 2, p.W / 2], mass: p.mass / 12 }; });
    const mid = (p.lo + p.hi) / 2, half = (p.hi - p.lo) / 2, share = (2 * half) / p.L, sag = p.shape === STAVE ? -p.bend * (2 * mid / p.L) ** 2 : 0, thick = p.shape === STAVE ? p.T / 2 + p.bend * share * share * 0.4 : p.T / 2;
    const tilt = p.shape === STAVE ? Math.atan((-8 * p.bend * mid) / p.L ** 2) : 0, wide = (p.W / 2) * (p.shape === HEAD ? 0.97 : 1);
    return [{ at: V.add(p.at, Q.turn(p.q, [0, mid, sag])), q: Q.mul(p.q, Q.axis([1, 0, 0], tilt)), half: [wide, half, thick], mass: p.mass * share }];
  }
  /** Where it can touch: small balls along both edges. */
  balls(p, fine) {
    const out = [], put = (x, y, z, r) => { const o = V.add(p.at, Q.turn(p.q, [x, y, z])); out.push([...o, r]); };
    if (p.shape === RING) { for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.2832; for (const s of [-1, 1]) put(Math.cos(a) * p.bend, Math.sin(a) * p.bend, s * (p.W / 2 - 0.002), 0.003); } return out; }
    if (p.shape === BALL) return [[...p.at, p.wide]];
    const l = p.hi - p.lo, r = Math.max(0.003, p.T / 2), n = fine ? Math.max(1, Math.ceil(l / 0.13)) : 1, wide = p.shape === HEAD ? 0.6 : 1;
    for (let i = 0; i <= n; i++) { const y = p.lo + Math.min(r, l / 3) + (i / n) * (l - 2 * Math.min(r, l / 3)), s = p.shape === STAVE ? -p.bend * (2 * y / p.L) ** 2 : 0, k = i === 0 || i === n ? wide : 1; for (const e of [-1, 1]) put(e * Math.max(0, (p.W / 2) * k - r), y, s, r); }
    return out;
  }
  embody(pieces, { at, q, v, w, asleep = false }) {
    const single = pieces.length === 1, parts = pieces.flatMap((p) => this.boxes(p));
    let points = pieces.flatMap((p) => this.balls(p, pieces.length < 5));
    if (points.length > 40) {
      // Of many only those that stick out in some direction can touch anything.
      const keep = new Set();
      for (let i = 0; i < 90; i++) { const z = 1 - (2 * i + 1) / 90, r = Math.sqrt(1 - z * z), a = i * 2.39996, d = [Math.cos(a) * r, Math.sin(a) * r, z * 1.4]; let best = -1e9, at = 0; points.forEach((p, k) => { const s = p[0] * d[0] + p[1] * d[1] + p[2] * d[2] + p[3]; if (s > best + 1e-5) { best = s; at = k; } }); keep.add(at); }
      points = [...keep].map((k) => points[k]);
    }
    let round = null;
    const one = pieces[0];
    if (single && one.shape === RING) round = { axis: Q.turn(one.q, [0, 0, 1]), circles: [[V.dot(one.at, Q.turn(one.q, [0, 0, 1])) - one.W / 2, one.bend + 0.002], [V.dot(one.at, Q.turn(one.q, [0, 0, 1])) + one.W / 2, one.bend + 0.002]] };
    else if (one.prop.round && pieces.filter((p) => p.part === "stave" && p.hi - p.lo > 0.7).length > 13) { const { r, R } = one.prop.round, h = one.prop.size[2]; round = { axis: [0, 0, 1], circles: [[0.002, r + 0.001], [h * 0.05, r + 0.012], [h / 2, R + 0.001], [h * 0.95, r + 0.012], [h - 0.002, r + 0.001]] }; }
    const iron = pieces.every((p) => p.stuff === "iron"), body = this.bodies.add({ parts, points, round, at, q, v, w, asleep, grip: iron ? 0.36 : 0.52, spring: iron ? 0.3 : 0.14, roll: one.shape === BALL ? 2.2 : 0, tag: [...pieces] });
    if (!body) { for (const p of pieces) this.drop(p); return null; }
    for (const p of pieces) p.body = body;
    return body;
  }

  // ---- the numbers the graphics card reads
  write(p) {
    const d = this.data, o = p.id * TEXELS * 4, b = p.body, m = p.prop;
    if (!b) return;
    const from = this.bodies.origin(b), at = V.add(from, Q.turn(b.q, p.at)), q = Q.mul(b.q, p.q);
    d[o] = at[0]; d[o + 1] = at[1]; d[o + 2] = at[2]; d[o + 3] = p.shape; d[o + 4] = q[0]; d[o + 5] = q[1]; d[o + 6] = q[2]; d[o + 7] = q[3];
    d.set([p.L, p.W, p.T, p.bend, ...p.tint, p.layer, ...p.uv, p.off, p.fade, p.lo, p.hi, p.endLo, p.endHi, m.index, p.own, p.holes.length, p.flags, ...p.at, p.inset, ...p.q, ...m.size, m.kind === "barrel" ? 1 : 0], o + 8);
    p.holes.forEach((h, i) => d.set([h.x, h.y, h.size * h.side, h.layer], o + 40 + i * 4));
    this.dirty.add(Math.floor(p.id / ROW_PIECES));
  }
  drop(p) { if (this.pieces[p.id] !== p) return; this.pieces[p.id] = null; this.free.push(p.id); p.gone = true; const i = p.prop.pieces.indexOf(p); if (i >= 0) p.prop.pieces.splice(i, 1); }

  // ---- a shot
  /** The first piece in the way: { far, piece, x, y, side, at, normal } or null. */
  trace(from, way, far, skip = null) {
    let best = null, end = far;
    for (const b of this.bodies.list) {
      if (!b.tag) continue;
      const d = V.sub(b.p, from), t = V.dot(d, way);
      if (t < -b.r || t - b.r > end || V.dot(d, d) - t * t > b.r * b.r) continue;
      const o = this.bodies.origin(b), q = Q.back(b.q), f = Q.turn(q, V.sub(from, o)), w = Q.turn(q, way);
      for (const p of b.tag) {
        if (p.gone || p === skip?.piece) continue;
        const h = this.cross(p, f, w, end);
        if (h && h.far > 1e-4) { end = h.far; best = { ...h, piece: p, body: b }; }
      }
    }
    if (!best) return null;
    const { piece: p, body: b } = best;
    best.at = V.mad(from, way, best.far); best.normal = Q.turn(b.q, Q.turn(p.q, best.n)); best.on = p.stuff === "iron" ? "tin" : p.stuff === "fruit" ? "fruit" : "wood"; best.prop = p.prop;
    return best;
  }
  cross(p, from, way, end) {
    const q = Q.back(p.q), f = Q.turn(q, V.sub(from, p.at)), w = Q.turn(q, way);
    if (p.shape === BALL) { const b = V.dot(f, w), D = b * b - V.dot(f, f) + p.wide * p.wide, t = -b - Math.sqrt(Math.max(0, D)); return D > 0 && t > 0 && t < end ? { far: t, x: 0, y: 0, side: 0, n: V.unit(V.mad(f, w, t)) } : null; }
    if (p.shape === RING) {
      const a = w[0] * w[0] + w[1] * w[1], b = f[0] * w[0] + f[1] * w[1], R = p.bend, c = f[0] * f[0] + f[1] * f[1] - R * R, D = b * b - a * c;
      if (a < 1e-9 || D < 0) return null;
      for (const s of [-1, 1]) { const t = (-b + s * Math.sqrt(D)) / a, z = f[2] + w[2] * t; if (t > 0 && t < end && Math.abs(z) < p.W / 2) { const x = (f[0] + w[0] * t) / R, y = (f[1] + w[1] * t) / R, k = -s; return { far: t, x: z, y: Math.atan2(y, x) * R, side: k, n: [x * k, y * k, 0] }; } }
      return null;
    }
    if (Math.abs(w[2]) > 0.03) {
      const side = w[2] < 0 ? 1 : -1; let t = 0;
      // The bend of a stave: a few rounds are enough.
      for (let i = 0; i < 4; i++) { const x = f[0] + w[0] * t, y = f[1] + w[1] * t, z = (side * p.T) / 2 + (p.shape === STAVE && Math.abs(y) < p.L ? -p.bend * (2 * y / p.L) ** 2 - (x * x) / (2 * p.off) : 0); t = (z - f[2]) / w[2]; }
      const x = f[0] + w[0] * t, y = f[1] + w[1] * t;
      if (t > 0 && t < end && Math.abs(x) < p.W / 2 && y > p.lo && y < p.hi && !(p.shape === HEAD && Math.hypot(x + p.off, y) > p.bend)) {
        // Through a hole that is there already it flies on.
        for (const h of p.holes) if (Math.hypot(h.x - x, h.y - y) < h.size * 0.07) return null;
        return { far: t, x, y, side, n: [0, 0, side] };
      }
    }
    // The narrow sides.
    for (const [k, lo, hi] of [[0, -p.W / 2, p.W / 2], [1, p.lo, p.hi]]) {
      if (Math.abs(w[k]) < 1e-6) continue;
      const t = ((w[k] > 0 ? lo : hi) - f[k]) / w[k], u = V.mad(f, w, t);
      if (t > 0 && t < end && Math.abs(u[2] + (p.shape === STAVE ? p.bend * (2 * u[1] / p.L) ** 2 : 0)) < p.T / 2 && (k ? Math.abs(u[0]) < p.W / 2 : u[1] > p.lo && u[1] < p.hi)) { const n = [0, 0, 0]; n[k] = w[k] > 0 ? -1 : 1; return { far: t, x: u[0], y: u[1], side: 0, n }; }
    }
    return null;
  }
  /** A bullet meets a piece. `power` is what is left of it, 1 when fresh. Returns what is left behind the piece. */
  shoot(hit, way, power) {
    const p = hit.piece, c = this.chance, slant = Math.abs(V.dot(way, hit.normal)), J = BULLET.mass * BULLET.speed * PUNCH * power;
    this.touched = true;
    if (p.stuff === "fruit") { for (const t of p.body.touch) if (t.asleep) this.bodies.push(t, t.p, V.mul(V.add(way, c.ball(0.8)), J * 0.08)); this.lose(p.body); return Math.max(0, power - 0.05); }
    p.prop.broken = true;
    if (p.stuff === "wood") {
      if (hit.side) {
        const deep = p.T / Math.max(0.15, slant), back = V.mad(hit.at, way, deep);
        this.hole(p, hit.x, hit.y, 3, hit.side, 0.075 * c.in(0.85, 1.2));
        const l = this.inside(p, back); this.hole(p, l[0], l[1], 4, -hit.side, 0.1 * c.in(0.85, 1.25));
      }
      const cost = 0.13 + p.T * 7 / Math.max(0.25, slant), left = Math.max(0, power - cost);
      this.strike(p, hit, way, J * (left > 0 ? 0.5 : 1), true);
      return left;
    }
    if (p.stuff === "iron") {
      if (hit.side) this.hole(p, hit.x, hit.y, 6, hit.side, 0.05 * c.in(0.9, 1.1), hit.side);
      p.cut = (p.cut || 0) + (hit.side ? c.in(0.42, 0.75) : 0.3);
      this.strike(p, hit, way, J * 0.6, false);
      if (p.cut > 1 && !p.sprung) this.spring(p, way);
      return Math.max(0, power - 0.28);
    }
    this.strike(p, hit, way, J * 0.05, false);
    return power;
  }
  inside(p, at) { const b = p.body; return Q.turn(Q.back(p.q), V.sub(Q.turn(Q.back(b.q), V.sub(at, this.bodies.origin(b))), p.at)); }
  hole(p, x, y, row, side, size) {
    if (p.holes.length >= HOLES) p.holes.shift();
    p.holes.push({ x: clamp(x, -p.W / 2, p.W / 2), y, side, size, layer: ScarBook.layer(row, Math.floor(this.chance.one() * SCAR_KINDS)) });
    this.write(p);
  }
  /** A push into one piece at one place. What holds it takes its share, and lets go if it must. */
  strike(p, hit, way, J, wound) {
    const c = this.chance, pinned = this.bodies.pins.find((o) => o.piece === p);
    if (wound) p.wounds = [...(p.wounds || []), hit.y];
    let given = 0, broke = false;
    const l = this.inside(p, hit.at);
    for (const o of [...p.bonds]) {
      const at = this.inside_(o, p), d = Math.abs(at[1] - l[1]), near = 1 / (1 + (d / 0.2) ** 2);
      o.load -= J * near * (o.full > 6 ? 1.1 : o.full > 5 ? 0.4 : 0.62);
      if (o.load <= 0) { this.part(o); given += Math.max(0, o.full * 0.12); broke = true; }
    }
    if (pinned) pinned.load -= J * 0.8;
    // Holes close together leave too little wood to hold.
    if (wound && p.stuff === "wood" && p.hi - p.lo > 0.09) {
      const lost = p.wounds.reduce((s, y) => s + Math.exp(-(((y - hit.y) / 0.06) ** 2)) * p.bends, 0);
      if (lost > p.W * c.in(0.55, 0.95) && hit.y - p.lo > 0.03 && p.hi - hit.y > 0.03) { this.snap(p, hit.y, way, hit.at); broke = true; }
    }
    if (broke) this.regroup(p.prop);
    const b = p.gone ? p.halves?.sort((a, b) => a.body.m - b.body.m)[0]?.body : p.body;
    if (b && !b.dead) this.bodies.push(b, hit.at, V.mul(way, Math.min(J, b.m * 7)));
    if (p.halves) for (const h of p.halves) if (h.body !== b && h.body.m < 2) this.bodies.push(h.body, hit.at, V.mul(V.add(way, c.ball(0.5)), Math.min(J * 0.4, h.body.m * 4)));
    if (broke) this.say("wood.break", { size: p.L }, hit.at);
  }
  inside_(o, p) { return Q.turn(Q.back(p.q), V.sub(o.at, p.at)); }
  part(o) { for (const p of [o.a, o.b]) { const i = p.bonds.indexOf(o); if (i >= 0) p.bonds.splice(i, 1); } }
  /** A board breaks across at y. Its halves keep their grain, their holes and the nails on their side. */
  snap(p, y, way, at) {
    const c = this.chance, seed = 1 + Math.floor(c.one() * 900), body = p.body;
    if (this.free.length < 4) return;
    const cut = clamp(y, p.lo + 0.03, p.hi - 0.03), halves = [[p.lo, cut, p.endLo, seed], [cut, p.hi, seed, p.endHi]].map(([lo, hi, endLo, endHi]) => {
      const h = { ...p, id: this.free.pop(), lo, hi, endLo, endHi, holes: p.holes.filter((o) => o.y > lo - 0.05 && o.y < hi + 0.05).map((o) => ({ ...o })), bonds: [], wounds: (p.wounds || []).filter((v) => v > lo && v < hi), mass: p.mass, halves: null, gone: false };
      this.pieces[h.id] = h; p.prop.pieces.push(h);
      return h;
    });
    for (const o of [...p.bonds]) { const l = this.inside_(o, p)[1], h = halves[l < cut ? 0 : 1], other = o.a === p ? o.b : o.a; this.part(o); const n = { ...o, a: h, b: other, load: o.load * 0.7, now: null }; o.now = n; h.bonds.push(n); other.bonds.push(n); }
    for (const o of this.bodies.pins) if (o.piece === p) { const l = this.inside(p, this.bodies.out(o.a, o.la))[1]; o.piece = halves[l < cut ? 0 : 1]; }
    const i = body.tag.indexOf(p); if (i >= 0) body.tag.splice(i, 1, ...halves);
    for (const h of halves) h.body = body;
    p.halves = halves; this.drop(p); p.prop.snapped = (p.prop.snapped || 0) + (p.part === "stave" ? 1 : 0);
    // Slivers fly out of the break.
    if (this.bits) { const floor = this.floor(at); for (let k = 0; k < (this.small ? 8 : 26); k++) this.bits.chipOff("wood", V.add(at, c.ball(0.04)), V.add(V.mul(way, c.in(-0.5, 2.6)), c.ball(1.9)), 0.015 + 0.11 * c.one() ** 2.4, floor); for (let k = 0; k < 3; k++) this.bits.smoke(at, V.add(V.mul(way, c.in(0.3, 2)), c.ball(0.5)), 0.06, 0.3, 0.9, 0.16, [0.34, 0.25, 0.15]); }
    this.say("wood.snap", { size: p.L }, at);
  }
  floor(at) { return this.ground ? this.ground(at) : at[2] - 1; }
  /** A hoop shot through leaps off its barrel. */
  spring(p, way) {
    p.sprung = true; p.cut = 2;
    for (const o of [...p.bonds]) this.part(o);
    if (p.shape === RING) { p.off = this.chance.in(0.05, 0.11); p.bend *= 1.035; this.say("hoop", { size: 1 }, V.add(p.body.p, [0, 0, 0])); }
    this.regroup(p.prop);
    const b = p.body; if (b && b.tag.length === 1) this.bodies.push(b, V.add(b.p, this.chance.ball(0.2)), V.mul(V.add(V.mul(way, 0.7), [0, 0, 0.8]), b.m * 1.6));
    this.write(p);
  }
  /** Which pieces still hang together? Each lot becomes a body of its own. */
  regroup(prop) {
    if (prop.kind === "barrel") this.cooper(prop); else this.sag(prop);
    const seen = new Set(), c = this.chance;
    for (const body of new Set(prop.pieces.map((p) => p.body))) {
      if (!body || body.dead) continue;
      const mine = body.tag.filter((p) => !p.gone), lots = [];
      for (const p of mine) {
        if (seen.has(p)) continue;
        const lot = [], row = [p]; seen.add(p);
        while (row.length) { const a = row.pop(); lot.push(a); for (const o of a.bonds) { const b = o.a === a ? o.b : o.a; if (!seen.has(b) && b.body === body) { seen.add(b); row.push(b); } } }
        lots.push(lot);
      }
      // A board on its last nails swings from them.
      const hang = [];
      for (const lot of lots) if (lot.length > 3) for (const p of [...lot]) if (p.bonds.length === 1 && (p.part === "wall" || p.part === "lid" || p.part === "floor" || p.part === "band" || p.part === "brace")) {
        const o = p.bonds[0], other = o.a === p ? o.b : o.a;
        if (other.bonds.length < 2) continue;
        lot.splice(lot.indexOf(p), 1); hang.push([p, other, o]);
      }
      if (lots.length === 1 && !hang.length && lots[0].length === body.tag.length && !body.changed) continue;
      const at = this.bodies.origin(body), q = [...body.q], pins = this.bodies.pins.filter((o) => o.a === body || o.b === body), move = pins.map((o) => this.bodies.out(o.a, o.la));
      const speed = (lot) => { let m = 0, s = [0, 0, 0]; for (const p of lot) for (const x of this.boxes(p)) { m += x.mass; s = V.mad(s, x.at, x.mass); } return this.bodies.speed(body, V.add(at, Q.turn(q, V.mul(s, 1 / m)))); };
      const made = [...lots, ...hang.map(([p]) => [p])].filter((l) => l.length).map((lot) => ({ lot, v: speed(lot) })), w = [...body.w], group = {};
      this.bodies.remove(body);
      for (const { lot, v } of made) { const b = this.embody(lot, { at, q, v, w }); if (b) { b.apart = group; for (const p of lot) { p.own = p.own || (lot.length < prop.pieces.length * 0.35 ? 1e-3 : 0); this.write(p); } if (lot.length < 4 && !this.loose.includes(b)) this.loose.push(b); } }
      for (const [p, other, o] of hang) { this.part(o); if (p.body && other.body) { const pin = this.bodies.pin(p.body, other.body, V.add(at, Q.turn(q, o.at)), Math.max(1.2, o.load) * 0.9, 0.7); pin.piece = p; pin.other = other; } }
      pins.forEach((o, i) => { const a = o.piece?.body, b = o.other?.gone ? null : o.other?.body; if (a && b && a !== b && !a.dead && !b.dead) { const pin = this.bodies.pin(a, b, move[i], o.load, o.stiff); pin.piece = o.piece; pin.other = o.other; } });
    }
    prop.whole = prop.pieces.length && prop.pieces.every((p) => p.body === prop.pieces[0].body); prop.body = prop.whole ? prop.pieces[0].body : null; void c;
    this.thin();
  }
  /** Staves stay up only while hoops press them together at both ends, and only as a full ring. */
  cooper(prop) {
    if (prop.fallen) return;
    const c = this.chance, held = (s) => { let up = 0, down = 0; for (const o of s.bonds) { const h = o.a === s ? o.b : o.a; if (h.part === "hoop" && !h.gone) h.high ? up++ : down++; } return [up, down]; };
    const staves = prop.pieces.filter((p) => p.part === "stave"), long = staves.filter((s) => s.hi - s.lo > 0.6), loose = long.filter((s) => { const [u, d] = held(s); return !u || !d; });
    const weak = 18 - long.length + loose.length, open = prop.hoops.filter((h) => h.sprung || h.gone || h.bonds.length < 9).length;
    if (weak >= 4 || open >= 2 || weak + open * 2 >= 4) {
      // The hoops let go and drop, then it opens like a flower, one stave after the other.
      prop.fallen = true;
      const free = (p) => { for (const o of [...p.bonds]) this.part(o); };
      this.later.push([0.02, () => { for (const h of prop.pieces.filter((p) => p.part === "hoop")) { free(h); h.slack = 0.45; } this.regroup(prop); for (const h of prop.pieces) if (h.slack && h.body) { h.body.slack = h.slack; h.slack = 0; } }]);
      staves.forEach((s) => this.later.push([0.03 + c.in(0, 0.36) ** 1.3, () => {
        if (s.gone) return;
        for (const o of [...s.bonds]) if ((o.a === s ? o.b : o.a).part !== "head" || c.one() < 0.85) this.part(o);
        this.regroup(prop);
        const b = s.body; if (!b || b.dead || b.tag.length > 3) return;
        const out = V.unit([b.p[0] - prop.at[0] + 1e-3, b.p[1] - prop.at[1], 0]); this.bodies.push(b, V.add(b.p, [0, 0, 0.16]), V.mul(out, b.m * c.in(0.7, 1.7)));
      }]));
      this.say("barrel.break", { size: 1 }, V.add(prop.at, [0, 0, 0.4]));
    } else for (const s of loose) if (!s.going) { s.going = true; this.later.push([c.in(0.05, 0.5), () => { if (s.gone) return; for (const o of [...s.bonds]) this.part(o); this.regroup(prop); }]); }
  }
  /** Boards brace a crate. With a quarter of them gone the frame leans, and its own nails draw one after the other. */
  sag(prop) {
    const c = this.chance, whole = prop.pieces.filter((p) => (p.part === "wall" || p.part === "brace") && p.hi - p.lo > p.L * 0.8 && p.bonds.length > 1).length;
    if (prop.fallen || whole > prop.boards * 0.72) return;
    prop.fallen = true;
    // A weight on top leaves no post standing.
    const top = prop.at[2] + prop.size[2], rides = () => this.bodies.list.some((b) => b.tag && b.tag[0].prop !== prop && b.m > 4 && Math.abs(b.p[0] - prop.at[0]) < 0.5 && Math.abs(b.p[1] - prop.at[1]) < 0.5 && b.p[2] > top - 0.05 && b.p[2] < top + 0.6), under = rides(), firm = under || c.one() > 0.25 ? null : c.pick(prop.pieces.filter((p) => p.part === "post"));
    const lean = V.unit([c.in(-1, 1), c.in(-1, 1), 0]), mid = V.add(prop.at, [0, 0, prop.size[2] / 2]);
    /** What came loose leans outwards, once. Boards would else stand on each other like cards. */
    const done = new Set(), nudge = (p) => { const b = p.gone ? null : p.body; if (!b || b.dead || b.tag.length > 4 || done.has(b)) return; done.add(b); const o = V.sub(b.p, mid), out = V.add(V.unit([o[0] + 1e-3, o[1], 0]), V.mul(lean, 0.6)); this.bodies.push(b, V.add(b.p, [0, 0, 0.06]), V.mul(out, b.m * c.in(0.3, 0.8) * (under ? 2 : 1))); };
    for (const p of prop.pieces.filter((p) => p.part === "post" || p.part === "rail")) for (const o of [...p.bonds]) if (c.one() < (p.part === "post" && p !== firm ? 0.93 : 0.5)) this.later.push([c.in(0.02, 0.7), () => { let n = o; while (n.now) n = n.now; if (n.a.gone || n.b.gone || !n.a.bonds.includes(n)) return; this.part(n); this.regroup(prop); nudge(n.a); nudge(n.b); }]);
    if (under) for (const p of prop.pieces.filter((p) => p.part === "post" && p.hi - p.lo > 0.2)) this.later.push([c.in(0.1, 0.5), () => { if (p.gone || !p.body) return; const at = V.add(this.bodies.origin(p.body), Q.turn(p.body.q, p.at)); this.snap(p, c.in(-0.05, 0.05), lean, at); this.regroup(prop); for (const h of p.halves || []) if (h.body && !h.body.dead) this.bodies.push(h.body, h.body.p, V.mul(V.add(lean, c.ball(0.5)), Math.min(h.body.m * 2, 2))); }]);
    // As long as the load, or the frame of it, still stands up there the rest gives way too. One in four keeps a corner standing.
    const stands = () => prop.pieces.some((p) => { const b = p.body; if (!b || b.dead) return false; this.bodies.spread(b); for (let k = 2; k < b.world.length; k += 3) if (b.world[k] > prop.at[2] + prop.size[2] * 0.66) return true; return false; });
    if (!firm) for (const wait of [0.75, 1.2, 1.7, 2.3, 3]) this.later.push([wait, () => {
      if (!rides() && !stands()) return;
      for (const q of [...prop.pieces]) if (q.part !== "ticket") for (const o of [...q.bonds]) if (c.one() < 0.5) this.part(o);
      this.regroup(prop); done.clear(); for (const q of [...prop.pieces]) nudge(q);
    }]);
    this.say("crate.break", { size: 1 }, V.add(prop.at, [0, 0, prop.size[2] / 2]));
  }
  gaveWay(pin) { const p = pin.piece; if (p && !p.gone) this.say("wood.snap", { size: 0.2 }, pin.a.p); }

  // ---- pushes that are no shots
  /** Any push at a place, spread over all within `radius`. */
  push(at, j, radius = 0.12) {
    let any = false, sum = 0;
    const len = V.len(j), way = V.mul(j, 1 / (len || 1)), met = [];
    for (const b of [...this.bodies.list]) {
      if (!b.tag || V.len(V.sub(b.p, at)) > b.r + radius) continue;
      for (const p of b.tag) { const l = this.inside(p, at), d = Math.hypot(Math.max(0, Math.abs(l[0]) - p.W / 2), Math.max(0, p.lo - l[1], l[1] - p.hi), Math.max(0, Math.abs(l[2]) - p.T / 2)); if (d < radius) { const k = (1 - d / radius) ** 2; sum += k; met.push([p, l, k]); } }
    }
    // What a fist's breadth takes alone breaks. The same push on many boards at once only moves them.
    for (const [p, l, k] of met) {
      const J = (len * k) / sum;
      this.touched = any = true;
      if (p.gone || !p.body || p.body.dead) continue;
      if (J > 1.2 && p.stuff !== "fruit") { p.prop.broken = true; this.strike(p, { at, x: l[0], y: clamp(l[1], p.lo, p.hi) }, way, J, false); if (J > 14 && !p.gone && p.stuff === "wood" && this.chance.one() < J / 40) { this.snap(p, clamp(l[1], p.lo + 0.05, p.hi - 0.05), way, at); this.regroup(p.prop); } }
      else this.bodies.push(p.body, at, V.mul(way, J));
    }
    return any;
  }
  /** Air pressure from one spot. It falls with the distance, walls keep it off, and each board takes what its face catches.
   *  `strength` is the push on a square metre one metre away, in newton seconds. */
  blast(at, strength, reach, open = () => true) {
    const hits = [], c = this.chance;
    for (const b of this.bodies.list) {
      if (!b.tag || V.len(V.sub(b.p, at)) > reach + b.r) continue;
      const from = this.bodies.origin(b), clear = open(at, b.p) ? 1 : 0.06;
      for (const p of b.tag) {
        const mid = V.add(from, Q.turn(b.q, V.add(p.at, Q.turn(p.q, p.shape === RING ? [0, 0, 0] : [0, (p.lo + p.hi) / 2, 0])))), d = V.sub(mid, at), l = Math.max(0.25, V.len(d));
        if (l > reach) continue;
        const out = V.mul(d, 1 / l), n = Q.turn(b.q, Q.turn(p.q, [0, 0, 1])), face = p.shape === RING ? 0.02 : (p.hi - p.lo) * p.W * (0.25 + 0.75 * Math.abs(V.dot(n, out)));
        hits.push([p, mid, out, (strength * face * clear * (1 - l / reach)) / (l * l), l]);
      }
    }
    // First everything that holds is tried, then all is pushed.
    const props = new Set();
    for (const [p, , , j] of hits) if (j > 0.15) { p.prop.broken = this.touched = true; props.add(p.prop); for (const o of [...p.bonds]) { o.load -= j * c.in(0.7, 1.4); if (o.load <= 0) this.part(o); } }
    for (const [p, mid, out, j] of hits) if (!p.gone && p.stuff === "wood" && j > 7 * c.in(0.7, 1.6) && p.hi - p.lo > 0.25) { this.snap(p, mix(p.lo, p.hi, c.in(0.25, 0.75)), out, mid); }
    for (const p of props) { if (p.kind === "barrel") for (const h of p.pieces.filter((x) => x.part === "hoop" && x.bonds.length < 9 && !x.sprung)) { h.sprung = true; for (const o of [...h.bonds]) this.part(o); } this.regroup(p); }
    for (const [p, mid, out, j] of hits) for (const h of p.gone ? p.halves || [] : [p]) { const b = h.body; if (b && !b.dead) this.bodies.push(b, V.add(mid, c.ball(0.05)), V.mul(V.unit(V.add(out, [0, 0, 0.18])), Math.min(j / (p.gone ? 2 : 1), (b.m * 11) / Math.max(1, b.tag.length * 0.2)))); }
    return props.size;
  }

  // ---- once a frame
  step(dt) {
    for (const l of this.later) l[0] -= dt;
    const due = this.later.filter((l) => l[0] <= 0); this.later = this.later.filter((l) => l[0] > 0);
    for (const l of due) l[1]();
    // What falls hard enough breaks.
    for (const [a, b, at, n, speed, j] of this.bodies.hits) {
      const body = a.tag ? a : b, light = a.tag && a.tag.length === 1 ? a.tag[0] : null;
      if (body?.tag && body.tag.length > 6 && j > 9 && speed > 2.2 && !body.dead) { const p = body.tag.reduce((m, p) => { const l = this.inside(p, at), d = Math.abs(l[2]) + Math.max(0, Math.abs(l[0]) - p.W / 2) + Math.max(0, p.lo - l[1], l[1] - p.hi); return d < m[0] ? [d, p] : m; }, [9, null])[1]; if (p) { const l = this.inside(p, at); p.prop.broken = true; this.strike(p, { at, x: l[0], y: clamp(l[1], p.lo, p.hi) }, n, Math.min(9, j * 0.35), false); } }
      const iron = light?.stuff === "iron" || (b?.tag?.length === 1 && b.tag[0].stuff === "iron"), mass = Math.min(a.m, 40);
      // The ear cannot tell more than a few apart.
      if (light?.stuff !== "paper" && light?.stuff !== "fruit" && speed > 0.6 && !(a.spoke > 0) && this.busy < 4) { a.spoke = 0.14; this.busy += 1; this.say(iron ? "iron.knock" : mass > 6 ? "crate.knock" : "wood.knock", { hard: speed, mass }, at); }
    }
    this.busy = Math.max(0, this.busy - dt * 18); for (const b of this.bodies.list) if (b.spoke > 0) b.spoke -= dt;
    let stirs = false;
    for (const b of this.bodies.list) if (b.tag && (!b.asleep || !b.calmed)) {
      stirs = true; b.calmed = b.asleep;
      for (const p of b.tag) { if (p.own > 0 && p.own < 1) p.own = Math.min(1, p.own + dt * 4); else if (p.own === 0 && b.tag.length < 60 && (Math.abs(b.p[0] - p.prop.at[0]) > 0.25 || Math.abs(b.p[1] - p.prop.at[1]) > 0.25 || b.R[8] < 0.97)) p.own = 1e-3; if (p.own > 0 && p.own < 1) b.calmed = false; this.write(p); }
      if (b.p[2] < -14) this.lose(b);
    }
    for (const b of this.loose) if (b.leaving) { b.leaving += dt / 1.5; for (const p of b.tag) { p.fade = Math.min(1, b.leaving); this.write(p); } if (b.leaving >= 1) this.lose(b); stirs = true; }
    return stirs;
  }
  lose(b) { for (const p of [...b.tag]) { const o = p.id * TEXELS * 4; this.data.fill(0, o, o + TEXELS * 4); this.dirty.add(Math.floor(p.id / ROW_PIECES)); this.drop(p); } this.bodies.remove(b); const i = this.loose.indexOf(b); if (i >= 0) this.loose.splice(i, 1); }
  /** Only so many may lie about. The oldest go quietly. */
  thin() { this.loose = this.loose.filter((b) => !b.dead); let over = this.loose.length - this.most; for (const b of this.loose) { if (over-- <= 0) break; b.leaving = b.leaving || 1e-3; } }
}
