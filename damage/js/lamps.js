"use strict";
// Lamps that can be shot out: lanterns, lit panes and signs, neon tubes, bulbs on a line.
// A lamp is whatever glows in one piece, together with the lights of the bake close to it.
class Lamps {
  constructor(gl, city, lent, relight, { bits, chance, say, floor, standing, small }) {
    Object.assign(this, { gl, city, lent, relight, bits, chance, say, floor, standing, small, known: new Map(), undo: [], due: [], out: new Set(), dead: new Set(), gone: [] });
    // Bulbs on a line hang where the line sags. [place, number in the picture's own list]
    this.strung = lent.strung.map((b, i) => { const [ax, ay, az, , bx, by, bz, , t, sag] = b.slice(8), k = 4 * sag * t * (1 - t); return { at: [ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t - k], slot: lent.strungFrom + i, out: false }; });
  }
  /** All that glows, sorted into cells of half a metre. Done once, before the first shot if there is time. */
  sort() { if (!this.cells) for (const _ of this.sorting()) void _; }
  /** The same with pauses. */
  async prepare() { let was = performance.now(); if (!this.cells) for (const _ of this.sorting()) if (performance.now() - was > 4) { void _; await new Promise((ok) => setTimeout(ok)); was = performance.now(); } }
  *sorting() {
    const { city } = this, d = city.data, cells = new Map();
    for (const b of city.blocks) for (const [from, n] of b.ranges[0]) for (let f = from / 6, e = f + n / 6; f < e; f++) {
      if (!(f & 8191)) yield f;
      const o = city.place(f);
      if (!((d[o + 11] >> 8) & 255) || (d[o + 3] & 63) === WINDOWS) continue;
      const [a, u, v] = city.shape(f), g = { f, at: V.mad(V.mad(a, u, 0.5), v, 0.5), r: Math.hypot(V.len(u), V.len(v)) / 2, u: V.len(u), v: V.len(v) }, k = g.at.map((x) => Math.floor(x * 2)).join();
      cells.has(k) ? cells.get(k).push(g) : cells.set(k, [g]);
    }
    this.cells = cells;
  }
  *around(at, r) { const [a, b, c] = at.map((x) => Math.floor((x - r) * 2)), [e, f, g] = at.map((x) => Math.floor((x + r) * 2)); for (let i = a; i <= e; i++) for (let j = b; j <= f; j++) for (let k = c; k <= g; k++) yield* this.cells.get(i + "," + j + "," + k) || []; }
  /** Is there glass that still burns within a hand of this place? */
  beside(at) { this.sort(); for (const g of this.around(at, 0.25)) if (V.len(V.sub(g.at, at)) < 0.25 && this.city.look(g.f).glow > 0) return true; return false; }
  /** The lamp a glowing face belongs to. */
  of(face) {
    if (this.known.has(face)) return this.known.get(face);
    this.sort();
    const [a, u, v] = this.city.shape(face), at = V.mad(V.mad(a, u, 0.5), v, 0.5), first = [...this.around(at, 0.1)].find((g) => g.f === face);
    if (!first) return null;
    const seen = new Set([first]), row = [first];
    while (row.length && seen.size < 2500) { const g = row.pop(); for (const o of this.around(g.at, g.r + 0.4)) if (!seen.has(o) && V.len(V.sub(o.at, g.at)) < g.r + o.r + 0.12 && V.len(V.sub(o.at, at)) < 4) { seen.add(o); row.push(o); } }
    return this.make([...seen]);
  }
  make(faces) {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const g of faces) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], g.at[k]); hi[k] = Math.max(hi[k], g.at[k]); }
    const lamp = { faces, lo, hi, at: V.mix(lo, hi, 0.5), wide: V.len(V.sub(hi, lo)), out: false };
    lamp.lights = this.relight.lamps.filter((l) => l.at.every((x, k) => x > lo[k] - 0.8 && x < hi[k] + 0.8) && faces.some((g) => V.len(V.sub(g.at, l.at)) < g.r + 0.72));
    lamp.tube = faces.length > 40 && faces.reduce((s, g) => s + Math.min(g.u, g.v), 0) / faces.length < 0.05;
    for (const g of faces) this.known.set(g.f, lamp);
    return lamp;
  }
  /** Bulbs on lines are no faces. A line meets them as small balls. */
  trace(from, way, far) {
    let best = null;
    for (const b of this.strung) {
      if (b.out) continue;
      const d = V.sub(b.at, from), t = V.dot(d, way);
      if (t > 0 && t < far && V.dot(d, d) - t * t < 0.0064) { far = t; best = b; }
    }
    return best && { bulb: best, at: V.mad(from, way, far), far, normal: V.mul(way, -1), on: "glass", face: -1, s: 0, t: 0 };
  }
  /** What a shot does. True if something went out. */
  shoot(hit, way) {
    if (hit.bulb) { const b = hit.bulb; b.out = true; this.burst(b.at, way, 14, 0.03); this.say("bulb.pop", {}, b.at); this.due.push([0.03, () => this.douse({ bulb: b, lights: this.relight.lamps.filter((l) => V.len(V.sub(l.at, V.add(b.at, [0, 0, -0.3]))) < 0.3), faces: [], at: b.at })]); return true; }
    const lamp = this.of(hit.face);
    if (!lamp || lamp.out) return false;
    this.dark(lamp, hit.at, way);
    return true;
  }
  burst(at, way, many, size, stuff = "glass") {
    const c = this.chance, floor = this.floor(V.mad(at, way, -0.15));
    for (let i = 0; i < many * (this.small ? 0.4 : 1); i++) this.bits.chipOff(stuff, V.add(at, c.ball(0.1)), V.add(V.mul(way, c.in(-1.2, 1.6)), c.ball(1.5)), size * (0.35 + 1.6 * c.one() ** 2.2), floor);
  }
  /** Puts a lamp out. `at` and `way`: where it was hit and from where, if it was hit at all. */
  dark(lamp, at = null, way = [0, 0, -1]) {
    if (lamp.out) return;
    lamp.out = true;
    const c = this.chance;
    if (at) {
      const hue = lamp.lights[0] ? V.mul(lamp.lights[0].hue, 1 / Math.max(...lamp.lights[0].hue)) : [1, 0.8, 0.4];
      this.burst(at, way, lamp.tube ? 34 : 60, lamp.tube ? 0.014 : 0.03);
      // The last flash, and a few sparks from the bare wire.
      this.bits.flash(lamp.tube ? at : lamp.at, V.mul(hue, 9), 5, 0.06);
      for (let i = 0; i < 12; i++) this.bits.spark(lamp.tube ? at : V.add(lamp.at, [0, 0, 0.05]), V.add(c.ball(2.4), [0, 0, 0.4]), c.in(0.15, 0.6), [11, 6.5, 2.4], this.floor(at));
      this.say("lamp.burst", { size: lamp.wide }, at); this.say("bulb.pop", {}, lamp.at);
      if (lamp.tube) this.say("crackle", {}, at); else this.due.push([0.12, () => this.say("crackle", {}, lamp.at)]);
      this.due.push([0.35, () => this.say("bit.glass", { hard: 4 }, V.add(at, [0, 0, -1.5]))]);
    }
    this.due.push([at ? 0.034 : 0, () => this.douse(lamp, at)]);
  }
  douse(lamp, at) {
    const { gl, city, lent } = this, d = city.data;
    if (lamp.lights.length) this.relight.dim(lamp.lights, this.standing(), new Set(lamp.faces.map((g) => g.f)));
    gl.activeTexture(gl.TEXTURE12);
    const put = (f, k, from) => gl.texSubImage2D(gl.TEXTURE_2D, 0, (f % ROW) * 7 + k, Math.floor(f / ROW), 1, 1, gl.RGBA_INTEGER, gl.SHORT, d, from);
    for (const { f, at: mid } of lamp.faces) {
      const o = city.place(f), was = d[o + 11];
      this.undo.push([f, was]); d[o + 11] = was & 255; put(f, 2, o + 8);
      if (!at || (d[o + 3] & 63) !== 7) continue;
      const far = V.len(V.sub(mid, at));
      if (lamp.tube ? far < 0.16 + 0.12 * this.chance.one() : far < 0.7 && this.chance.one() < 0.8) { gl.texSubImage2D(gl.TEXTURE_2D, 0, (f % ROW) * 7 + 1, Math.floor(f / ROW), 2, 1, gl.RGBA_INTEGER, gl.SHORT, new Int16Array(8)); city.gone.add(f); this.gone.push(f); }
    }
    if (lamp.bulb) lent.bulbs[lamp.bulb.slot * lent.bulbWide + 7] = 0;
    // Shafts, haze, her own light and the sharp shadows ask one list of lamps.
    const lost = new Set(lamp.lights.map((l) => lent.lights[l.i]));
    lent.burners.forEach((b) => { if (b.from.some((l) => lost.has(l)) || (b.temper !== undefined && lamp.faces.some((g) => V.len(V.sub(g.at, b.at)) < g.r + 0.6))) this.out.add(b); });
    for (const b of this.out) {
      if (b.temper !== undefined) this.dead.add(b.temper);
      const i = lent.burners.indexOf(b); if (i >= 0) lent.burners.splice(i, 1);
      for (const row of lent.lampGrid.values()) { const k = row.indexOf(b); if (k >= 0) row.splice(k, 1); }
      lent.held.delete(b);
      for (const s of lent.slots) if (s.lamp === b) { s.lamp = null; s.k = 0; s.side = 0; }
    }
    lent.refresh(); this.changed = true; this.forget = 0.14;
  }
  step(dt) {
    if (this.forget > 0) this.forget -= dt;
    for (const d of this.due) d[0] -= dt;
    const now = this.due.filter((d) => d[0] <= 0); this.due = this.due.filter((d) => d[0] > 0);
    for (const d of now) d[1]();
    const c = this.changed; this.changed = false; return c || this.due.length > 0;
  }
  /** All lamps burn again. */
  reset() {
    const { gl, city, lent } = this, d = city.data;
    this.due = [];
    gl.activeTexture(gl.TEXTURE12);
    for (const [f, was] of this.undo.reverse()) { const o = city.place(f); d[o + 11] = was; gl.texSubImage2D(gl.TEXTURE_2D, 0, (f % ROW) * 7 + 1, Math.floor(f / ROW), 2, 1, gl.RGBA_INTEGER, gl.SHORT, d, o + 4); }
    for (const f of this.gone) city.gone.delete(f);
    for (const b of this.out) { lent.burners.push(b); const k = Math.floor(b.at[0] / 8) + "," + Math.floor(b.at[1] / 8); lent.lampGrid.get(k)?.push(b); }
    for (const b of this.strung) if (b.out) { b.out = false; lent.bulbs[b.slot * lent.bulbWide + 7] = 2.6; }
    for (const l of new Set(this.known.values())) l.out = false;
    this.undo = []; this.gone = []; this.out.clear(); this.dead.clear();
  }
}
