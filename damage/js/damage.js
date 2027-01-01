"use strict";
// What a shot does to the city. One name goes out: DAMAGE.
//   const damage = DAMAGE.create(draw, { props, small });
//   damage.on((name, more, at) => ...);          // for the ear
//   const hit = damage.shot(from, way);          // { at, normal, on, far, face } or null
//   damage.step(dt, walker);                     // once a frame, before the picture
const WATER_AT = -2.52, BULLET = { mass: 0.0047, speed: 317 }; // 7.65 mm Browning
const DAMAGE = {
  /** Starts the programs that take longest, before the city is there. `split`: as draw.city.apart will be. It may be left out. */
  begin(gl, split) { for (const t of [...markTexts(split).flat(), ...Object.values(pieceTexts(split)).flatMap((t) => (Array.isArray(t[0]) ? t : [t]))]) Shaders.early.set((t[2] || "") + t[0] + t[1], Shaders.link(gl, t[0], t[1], t[2] || "")); },
  create: (draw, options) => new Damage(draw, options),
  /** Which cut of hits.mp3 an event sounds like: { cut, level, reach, rate }, or null for none. */
  ear(name, more = {}) {
    const [what, kind] = name.split("."), hard = Math.min(1, (more.hard || 0) / 4), say = (cut, level, reach = 9, rate = 1) => (level > 0.004 && DAMAGE.sounds[cut] ? { cut, level, reach, rate } : null);
    if (what === "hit") return say("hit." + ({ painted: "iron", enamel: "tin", fruit: "cloth", brass: "thick", chrome: "thick" }[kind] || (more.layer === 14 ? "thick" : kind)), 0.72 * (0.45 + 0.55 * (more.power ?? 1)) * (more.slant < 0.3 ? 0.75 : 1), 9, more.slant < 0.3 ? 1.08 : 1);
    if (what === "bit") return say("bit." + ({ brick: "stone", plaster: "stone", paint: "iron" }[kind] || kind), 0.5 * hard, 4, kind === "plaster" ? 0.8 : 1);
    if (kind === "knock") return say(name, 0.75 * hard ** 0.8 * Math.min(1, 0.35 + (more.mass || 1) * 0.25), 7, 1.12 - 0.12 * Math.min(1, (more.mass || 1) / 2));
    return say(name, { "glass.fall": 0.8, "lamp.burst": 0.85, "bulb.pop": 0.5, crackle: 0.5, "wood.snap": 0.6, "wood.break": 0.6, "barrel.break": 0.85, "crate.break": 0.85, hoop: 0.55 }[name] || 0.6, 10, name === "wood.snap" && more.size < 0.4 ? 1.15 : 1);
  },
};

class Damage {
  constructor(draw, { seed = 1, small = draw.city.small, props = DAMAGE.props || [], nav = null, marks = small ? 40 : 96, together = false } = {}) {
    const lent = draw.city, gl = draw.gl;
    Object.assign(this, { draw, lent, gl, small, nav, time: 0, late: 0, moves: 0, awake: 0, hear: [], chance: new Chance(seed), seed });
    this.city = new City(lent);
    this.marksOf = new Marks(gl, this.city, lent, marks, this.chance);
    this.bits = new Bits(gl, lent, this.chance, small);
    this.bits.lands = (c, hard) => { if (c.size > 0.02 || this.chance.one() < 0.12) this.say("bit." + Object.keys(STUFF).find((k) => STUFF[k] === c.s), { hard }, c.at); };
    this.book = new ScarBook(gl, small ? 128 : 256);
    this.panes = new Map();
    this.bodies = new Bodies(this.city, { water: (p) => (this.wet(p) ? WATER_AT : -99) });
    this.props = new Props(this.bodies, new Chance(seed + 1), props, { small, bits: this.bits, say: (...a) => this.say(...a) });
    this.props.ground = (at) => this.floor(at);
    this.relight = new Relight(gl, this.city, lent, small);
    this.lamps = new Lamps(gl, this.city, lent, this.relight, { bits: this.bits, chance: this.chance, small, say: (...a) => this.say(...a), floor: (at) => this.floor(at), standing: () => this.props.list.filter((p) => !p.opened) });
    this.look = new Things(gl, this.city, lent, this.props, small);
    this.relight.things = this.look;
    this.sides = new Map();
    const shaders = new Shaders(gl, together);
    /** Resolves when everything can be drawn. Until then shots are heard but not seen. */
    this.ready = (async () => { const first = Promise.all([this.book.start(shaders), this.bits.start(shaders)]); if (!together) await first; await Promise.all([first, ...[this.marksOf.start(shaders, this.book), this.look.start(shaders, this.book), this.relight.start(shaders), this.lamps.prepare()]]); this.stir(0.2); })();
  }
  on(f) { this.hear.push(f); }
  say(name, more, at) { for (const f of this.hear) f(name, more, at); }

  // ---- what is in the way
  trace(from, way, far = 60, skip = null) {
    let thing = this.props.trace(from, way, far, skip);
    if (thing) far = thing.far;
    const bulb = this.lamps.trace(from, way, far);
    if (bulb) { thing = bulb; far = bulb.far; }
    let hit = this.city.trace(from, way, far, (f) => this.city.look(f).layer === WINDOWS + 1);
    if (hit) { Object.assign(hit, material(this.city, hit.face, hit.normal, hit.s, hit.t)); if (hit.pane) this.behind(hit, way); }
    if (way[2] < 0 && from[2] > WATER_AT) {
      const t = (WATER_AT - from[2]) / way[2], at = V.mad(from, way, t);
      if (t < (hit ? hit.far : far) && this.wet(at)) hit = { far: t, at, normal: [0, 0, 1], on: "water", face: -1 };
    }
    return hit || (thing && Object.assign(thing, { face: -1, s: 0, t: 0 }));
  }
  /** Water lies under the city wherever nothing else does. */
  wet(at) { return Math.hypot(at[0] - CX, at[1] - CY) < 32 * 1.42; }
  /** Glass in a facade sits back from the wall. */
  behind(hit, way) {
    const t = hit.deep / Math.max(0.08, -V.dot(way, hit.normal));
    hit.through = V.mad(hit.at, way, t);
    const [, U, W] = this.city.shape(hit.face), x = V.unit(U), y = V.unit(W), d = V.sub(hit.through, hit.at), n = V.dot(V.cross(x, y), hit.normal);
    hit.px = hit.x + V.dot(d, x); hit.py = hit.y - V.dot(d, y); hit.right = x; hit.up = V.mul(y, -1); void n;
    // At a slant the bullet may meet the side of the opening.
    if (hit.deep > 0.1 && (Math.abs(hit.px) > hit.half || hit.py < hit.sill || hit.py > hit.head)) { hit.on = "stone"; hit.side = true; }
  }

  // ---- what it does there
  shot(from, way, far = 60) { const hit = this.trace(from, way, far); if (hit) this.land(hit, way); return hit; }
  land(hit, way) {
    const slant = -V.dot(way, hit.normal);
    this.stir(0.5);
    if (hit.on === "fruit" && !hit.piece) {
      // What was one with the crate comes loose, and the same shot meets it again.
      const from = V.mad(hit.at, way, -0.3), near = this.props.list.filter((p) => p.kind === "crate" && !p.loaded).sort((a, b) => V.len(V.sub(a.at, hit.at)) - V.len(V.sub(b.at, hit.at)))[0];
      if (near && V.len(V.sub(near.at, hit.at)) < 1) { this.props.spill(near, this.look.load(near), true); const next = this.trace(from, way, 60); if (next) { next.power = hit.power; next.deepness = (hit.deepness || 0) + 1; if (next.on !== "fruit" || next.piece) return this.land(next, way); } }
      return hit;
    }
    if (hit.piece) return this.through(hit, way);
    if (hit.bulb || (!hit.pane && hit.face >= 0 && this.city.look(hit.face).glow > 0)) {
      // Glass that burns bursts and the bullet goes on.
      const { layer } = hit.bulb ? { layer: 7 } : this.city.look(hit.face);
      if (this.lamps.shoot(hit, way) && layer === 7) {
        hit.out = true;
        const next = this.trace(V.mad(hit.at, way, 0.05), way, 60, hit);
        if (next && next.far > 0.3) { next.power = (hit.power ?? 1) * 0.9; hit.next = this.land(next, way); }
        return hit;
      }
    }
    if (hit.on === "water") { this.splash(hit.at, way); return hit; }
    if (hit.pane && !hit.side) this.pane(hit, way);
    else if (!hit.side) hit.mark = this.marksOf.add(hit, way, undefined, 0.55 + 0.45 * (hit.power ?? 1));
    if (!hit.close) this.fly(hit, way);
    this.say("hit." + hit.on, { slant, layer: hit.face >= 0 ? this.city.look(hit.face).layer : -1 }, hit.at);
    // The thin iron round a lamp does not save the glass behind it.
    if (hit.face >= 0 && ["iron", "painted", "tin", "brass", "chrome"].includes(hit.on) && !(hit.deepness > 3)) {
      const next = this.city.trace(V.mad(hit.at, way, 0.004), way, 0.6, (f) => f === hit.face), look = next && this.city.look(next.face), [, u, v] = this.city.shape(hit.face);
      if (next && ((look.glow > 0 && look.layer === 7) || (next.far < 0.3 && Math.min(V.len(u), V.len(v)) < 0.07 && this.lamps.beside(next.at)))) { Object.assign(next, material(this.city, next.face, next.normal, next.s, next.t), { deepness: (hit.deepness || 0) + 1, power: 0.75 }); hit.next = this.land(next, way); }
    }
    // Cloth and glass do not stop it.
    if ((hit.on === "cloth" || hit.on === "paper" || (hit.on === "glass" && !hit.pane)) && !(hit.deepness > 3)) {
      const next = this.city.trace(V.mad(hit.at, way, 0.004), way, 60, (f) => f === hit.face);
      if (next) { Object.assign(next, material(this.city, next.face, next.normal, next.s, next.t), { deepness: (hit.deepness || 0) + 1 }); if (next.pane) this.behind(next, way); next.from = hit.at; next.close = next.far < 0.08; hit.next = this.land(next, way); }
    }
    return hit;
  }
  /** Boards slow a bullet down. It goes on with what is left. */
  through(hit, way) {
    const paper = hit.piece.stuff === "paper";
    if (hit.on === "fruit" || (!hit.close && !paper)) this.fly(hit, way);
    if (!paper) this.say("hit." + hit.on, { slant: -V.dot(way, hit.normal), power: hit.power ?? 1 }, hit.at);
    const left = this.props.shoot(hit, way, hit.power ?? 1);
    if (left > 0.05) {
      const next = this.trace(V.mad(hit.at, way, 0.002), way, 60, hit);
      if (next) { next.power = left; next.close = next.far < 0.06; hit.next = this.land(next, way); }
    }
    return hit;
  }
  /** Any push: at a place, in newton seconds, over all loose and standing things within `radius`. */
  push(at, impulse, radius) { this.stir(0.5); return this.props.push(at, impulse, radius); }
  /** A wave of air from one spot. Walls keep it off. Nothing in the game calls it yet. */
  blast(at, strength = 60, reach = 5) {
    this.stir(1);
    return this.props.blast(at, strength, reach, (from, to) => { const d = V.sub(to, from), l = V.len(d), h = this.city.trace(from, V.mul(d, 1 / l), l - 0.05); return !h; });
  }
  /** Puts lamps out: the one whose glass this face is, or all whose light hangs within `r` of a place. */
  dark(what, r = 1) {
    this.stir(0.5);
    if (typeof what === "number") { const l = this.lamps.of(what); if (l) this.lamps.dark(l); return l ? 1 : 0; }
    this.lamps.sort();
    const near = this.relight.lamps.filter((l) => !l.out && V.len(V.sub(l.at, what)) < r), done = new Set();
    for (const g of this.lamps.around(what, r)) if (V.len(V.sub(g.at, what)) < r) { const l = this.lamps.of(g.f); if (l && !l.out) { this.lamps.dark(l); done.add(l); } }
    const left = near.filter((l) => ![...done].some((d) => d.lights.includes(l)));
    for (let i = 0; i < left.length; i += 4) this.lamps.due.push([0, () => this.lamps.douse({ lights: left.slice(i, i + 4), faces: [] })]);
    for (const b of this.lamps.strung) if (!b.out && V.len(V.sub(b.at, what)) < r) { b.out = true; this.lent.bulbs[b.slot * this.lent.bulbWide + 7] = 0; }
    return done.size + left.length;
  }
  /** Asked by the renderer: is this failing lamp out for good? */
  out(i) { return this.lamps.dead.has(i); }
  /** Sight, the camera and her feet no longer meet it. */
  clear(p, gone = true) {
    this.nav?.clear(p.at[0], p.at[1], p.at[2], gone);
    const { solid, cell: size, cellOf } = this.lent;
    if (!gone) { for (const [i, was] of p.cells || []) solid[i] |= was; p.cells = null; return; }
    // The coarse picture of the city: a cell is empty when no other face comes into it.
    const r = Math.hypot(p.size[0], p.size[1]) / 2, seen = new Set(); p.cells = [];
    for (let x = p.at[0] - r; x < p.at[0] + r + size; x += size) for (let y = p.at[1] - r; y < p.at[1] + r + size; y += size) for (let z = p.at[2] + size * 0.5; z < p.at[2] + p.size[2] + size; z += size) {
      const c = cellOf(x, y, z);
      if (c < 0 || seen.has(c)) continue;
      seen.add(c);
      if (!((solid[c >> 5] >>> (c & 31)) & 1)) continue;
      const lo = [Math.floor((x - CX) / size) * size + CX, Math.floor((y - CY) / size) * size + CY, Math.floor((z + 7) / size) * size - 7];
      if (this.city.near(lo.map((v) => v + 0.004), lo.map((v) => v + size - 0.004)).length || this.props.list.some((o) => o !== p && !o.opened && V.len(V.sub([x, y, z], V.add(o.at, [0, 0, o.size[2] / 2]))) < o.r)) continue;
      p.cells.push([c >> 5, solid[c >> 5] & (1 << (c & 31))]); solid[c >> 5] &= ~(1 << (c & 31));
    }
  }
  /** A thing that has left its place lets light in where it stood. One a frame. */
  opened() {
    if (this.rehearsing) return;
    for (const p of this.props.list) {
      if (p.opened || (!p.broken && p.pieces[0]?.body.asleep && !p.pieces[0].body.shoved)) continue;
      let most = null; const count = new Map();
      for (const q of p.pieces) { const n = (count.get(q.body) || 0) + 1; count.set(q.body, n); if (!most || n > count.get(most)) most = q.body; }
      const at = most && this.bodies.origin(most);
      if (most && !p.fallen && count.get(most) > p.many * 0.45 && V.len(V.sub(at, p.at)) < 0.1 && most.R[8] > 0.98) continue;
      p.opened = true; this.props.spill(p, this.look.load(p), false); this.clear(p); this.relight.open(p, this.props.list.filter((o) => !o.opened)); this.stir(0.3);
      return;
    }
  }
  /** A pane takes some shots, then it comes down. */
  pane(hit, way) {
    const { tint, style } = this.city.look(hit.face), id = hit.face + ":" + hit.pane + ":" + Math.sign(hit.middle), p = this.panes.get(id) || { shots: 0, marks: [], out: false };
    this.panes.set(id, p);
    p.shots++; void tint; void style;
    if (p.out) return;
    p.marks.push(this.marksOf.add(hit, way, "glass", this.chance.in(0.9, 1.5)));
    if (p.shots < 3 || this.chance.one() < 0.35) return;
    p.out = true;
    for (const m of p.marks) this.marksOf.remove(m);
    const wide = Math.min(hit.half, 0.75), at = V.mad(V.mad(V.mad(hit.at, hit.right, -hit.px + hit.x + clamp(hit.px - hit.x + 0, -hit.half + wide, hit.half - wide)), hit.up, 0), hit.normal, 0);
    const mid = V.mad(V.mad(hit.at, hit.right, clamp(hit.px, -hit.half + wide, hit.half - wide) - hit.x), hit.up, (hit.sill + hit.head) / 2 - hit.y); void at;
    this.marksOf.empty(hit, mid, hit.right, hit.up, [wide, (hit.head - hit.sill) / 2]);
    this.shatter(mid, hit.right, hit.up, wide, (hit.head - hit.sill) / 2, hit.normal, way);
  }
  shatter(mid, x, y, a, b, n, way) {
    const c = this.chance, floor = this.floor(V.mad(mid, n, 0.15)), many = Math.round((this.small ? 22 : 70) * Math.min(1.6, Math.max(0.35, a * b * 1.6)));
    for (let i = 0; i < many; i++) { const at = V.mad(V.mad(V.mad(mid, x, c.in(-a, a)), y, c.in(-b, b)), n, 0.03); this.bits.chipOff("glass", at, V.add(V.mul(n, c.in(0.1, 1)), V.add(V.mul(way, c.in(-0.2, 0.4)), c.ball(0.35))), 0.012 + 0.07 * c.one() ** 2.4, floor); }
    this.say("glass.fall", { size: a * b * 4 }, mid);
  }
  floor(at) { const h = this.city.trace(at, [0, 0, -1], 14); return Math.max(h ? h.at[2] : -99, this.wet(at) ? WATER_AT : -99); }
  fly(hit, way) {
    const { bits, chance: c } = this, n = hit.normal, slant = Math.max(0, -V.dot(way, n)), off = V.add(way, V.mul(n, 2 * slant)), k = this.small ? 0.45 : 1, at = V.mad(hit.at, n, 0.012), floor = this.floor(V.mad(hit.at, n, 0.12)), graze = 1 - slant;
    const out = (fast, wide) => V.mul(V.unit(V.add(V.add(V.mul(n, 0.55 + slant * 0.5), V.mul(off, 0.25 + graze * 0.9)), c.ball(wide))), fast);
    const chips = (stuff, many, lo, hi, fast, wide = 0.75, hue = null) => { for (let i = 0; i < many * k; i++) bits.chipOff(stuff, V.add(at, c.ball(0.012)), out(fast * (0.2 + c.one() ** 1.7), wide), lo + (hi - lo) * c.one() ** 2.2, floor, hue && hue.map((h) => h * c.in(0.75, 1.2))); };
    const dust = (many, hue, size, dense, fast, life) => { for (let i = 0; i < many * Math.max(0.6, k); i++) bits.smoke(V.add(at, c.ball(0.01)), out(fast * c.in(0.15, 1), 0.5), size * c.in(0.5, 1.1), dense * c.in(0.6, 1), life * c.in(0.6, 1.2), size * c.in(1.6, 3.2), hue); };
    const sparks = (many, fast) => { for (let i = 0; i < many * k; i++) bits.spark(at, out(fast * c.in(0.25, 1), 0.8), c.in(0.08, 0.42), [11, c.in(4.4, 7), c.in(1, 2.6)], floor); };
    const own = hit.face >= 0 ? this.city.look(hit.face).tint.map((v) => (v / 255) ** 2.2) : hit.on === "fruit" ? hit.piece.tint.map((v) => v ** 2.2) : [0.3, 0.3, 0.3];
    // Dust leaves as a narrow jet, slows down at once and hangs. Only steel strikes sparks: lead and copper on
    // stone, brick or brass give none, whatever films show.
    const jet = (hue, size, dense, fast, hang = 1) => { dust(4, hue, size * 0.6, dense * 0.8, fast * 0.7, 0.4 * hang); dust(9, hue, size, dense * 0.55, fast, 1 * hang); dust(3, hue, size * 1.9, dense * 0.26, fast * 0.45, 2.8 * hang); };
    switch (hit.on) {
      case "brick": jet([0.3, 0.115, 0.065], 0.075, 0.85, 7); chips("brick", 26, 0.004, 0.026, 6); chips("brick", 10, 0.002, 0.005, 9, 0.9); break;
      case "plaster": jet([0.44, 0.42, 0.37], 0.095, 0.85, 6, 1.3); chips("plaster", 20, 0.006, 0.042, 2.6, 0.9); chips("plaster", 14, 0.003, 0.007, 6); break;
      case "wood": dust(4, [0.34, 0.25, 0.15], 0.045, 0.42, 4, 0.7); chips("wood", 18, 0.012, 0.05, 5.5, 0.75); chips("wood", 6, 0.05, 0.11, 3.2, 0.7); chips("wood", 12, 0.004, 0.01, 6.5, 0.9); break;
      case "iron": dust(3, [0.16, 0.15, 0.14], 0.035, 0.4, 4, 0.6); sparks(34, 10); chips("iron", 4, 0.003, 0.007, 5); break;
      case "painted": case "tin": case "enamel": dust(3, [0.18, 0.17, 0.16], 0.035, 0.4, 3.6, 0.6); sparks(hit.on === "tin" ? 12 : 22, 9); chips("paint", 16, 0.004, 0.015, 3.6, 0.9, own); break;
      case "brass": dust(2, [0.2, 0.19, 0.17], 0.03, 0.3, 3, 0.45); chips("iron", 7, 0.003, 0.007, 5.5); break;
      case "chrome": sparks(9, 8); chips("iron", 3, 0.003, 0.006, 5); break;
      case "glass": chips("glass", 22, 0.003, 0.024, 3.8, 0.9); chips("glass", 14, 0.002, 0.005, 6, 1); dust(3, [0.42, 0.45, 0.45], 0.04, 0.4, 3.4, 0.5); break;
      case "cloth": dust(3, own.map((v) => v * 1.2 + 0.05), 0.045, 0.35, 1.8, 0.9); chips("cloth", 6, 0.006, 0.02, 2, 0.9, own); break;
      case "fruit": chips("plaster", 14, 0.01, 0.035, 4, 0.9, own); chips("plaster", 16, 0.004, 0.012, 5, 1, own.map((v) => v * 0.5 + 0.22)); dust(3, own.map((v) => v * 0.5 + 0.12), 0.04, 0.4, 3, 0.35); break;
      case "paper": chips("paper", 9, 0.006, 0.028, 2.2, 1); jet([0.4, 0.38, 0.34], 0.05, 0.6, 4); break;
      default: jet([0.34, 0.33, 0.305], 0.08, 0.85, 7.5); chips("stone", 24, 0.004, 0.022, 6.5); chips("stone", 12, 0.002, 0.005, 9, 0.9);
    }
  }
  splash(at, way) {
    const { bits, chance: c } = this, k = this.small ? 0.5 : 1;
    bits.ripple(V.add(at, [0, 0, 0.012]), 1);
    for (let i = 0; i < 26 * k; i++) { const up = c.in(1.2, 4.6), side = c.ball(0.35 + 0.18 * up); bits.chipOff("glass", V.add(at, V.mul(c.ball(0.03), 1)), [side[0] - way[0] * 0.3, side[1] - way[1] * 0.3, up], 0.004 + 0.012 * c.one() ** 2, WATER_AT - 0.05, [0.05, 0.06, 0.06], 1.6); }
    for (let i = 0; i < 7 * k; i++) bits.smoke(V.add(at, [0, 0, 0.05 + i * 0.06]), [c.in(-0.2, 0.2), c.in(-0.2, 0.2), c.in(1.5, 5)], 0.03 + 0.012 * i, 0.55, c.in(0.35, 0.7), 0.12, [0.4, 0.44, 0.45]);
    this.say("hit.water", {}, at);
  }

  // ---- once a frame
  /** The still picture is taken up again for a while. */
  stir(seconds) { this.awake = Math.max(this.awake, seconds); }
  step(dt, walker = null) {
    this.time += dt;
    dt = Math.min(dt, 0.05);
    this.bodies.walker = walker;
    // The faces round her are sorted a block at a time, before they are asked for.
    if (walker && !this.sorted) this.sorted = this.city.ready([walker.x, walker.y, walker.z + 1], 14); else if (walker && this.time % 1 < dt) this.sorted = false;
    // Always steps of a sixtieth, so the same shots end the same way on every screen.
    for (this.late = Math.min(this.late + dt, 0.05); this.late >= STEP - 1e-6; this.late -= STEP) { this.bodies.step(); if (this.props.step(STEP)) this.moves = 0.3; }
    if (this.moves > 0) { this.moves -= dt; this.stir(0.05); this.shade(); this.opened(); }
    if (this.lamps.step(dt)) this.stir(0.3);
    this.relight.tell();
    if (this.book.left && this.book.programs) { this.book.some(this.small ? 1 : 3); if (!this.book.left) this.stir(0.1); }
    this.awake -= dt;
    this.marksOf.step(dt);
    if (this.marksOf.moved) { this.marksOf.moved = false; this.stir(0.05); }
    this.bits.step(dt);
    this.look.send();
  }
  /** Many drivers finish a program only when it first draws. So behind the title, in pictures nobody sees, there is a mark, a
   * broken crate, dust, sparks and a ring on the water for a moment. `reset` takes it all back. from: somewhere above a floor. */
  rehearse(from) {
    this.rehearsing = true;
    this.relight.rehearse();
    const down = [0, 0, -1], hit = this.city.trace(from, down, 30);
    if (hit) {
      Object.assign(hit, material(this.city, hit.face, hit.normal, hit.s, hit.t));
      this.marksOf.add(hit, down);
      for (const on of ["stone", "iron", "glass"]) this.fly({ ...hit, on }, down);
      this.bits.ripple(V.add(hit.at, [0, 0, 0.02]), 1);
    }
    const far = (p) => V.len(V.sub(p.at, from)), p = [...this.props.list].sort((a, b) => far(a) - far(b))[0];
    for (const way of p ? [[1, 0, 0], [0, 1, 0], [-1, 0, 0], [0, -1, 0]] : []) {
      const hole = this.props.trace(V.mad(V.add(p.at, [0, 0, p.size[2] * 0.4]), way, -1.5), way, 3);
      if (!hole) continue;
      this.props.shoot(hole, way, 1);
      break;
    }
    this.stir(1);
  }
  reset() { this.rehearsing = false; this.marksOf.clear(); this.bits.clear(); this.panes.clear(); for (const p of this.props.list) if (p.opened) this.clear(p, false); this.look.unload(); this.props.reset(); this.lamps.reset(); this.moves = 0.3; const back = this.relight.reset(); this.chance.seed(this.seed); this.stir(0.2); return back; }

  // ---- called by the renderer
  /** A lamp has just gone out: the haze in the air is taken anew. */
  clears() { return this.lamps.forget > 0; }
  stirred() { return this.awake > 0; }
  marks(mirror, polished) { this.marksOf.draw(mirror, polished, this.rehearsing); }
  things(simple, mirror, polished) { this.look.draw(simple ? "lite" : "full", mirror, polished); }
  shadows() { this.look.draw("depth"); }
  /** What moves near a lamp throws a new shadow: one side of a lamp's picture a frame is taken again. */
  shade() {
    const { lent, sides } = this, dirty = (at, r) => { for (const s of lent.slots) { if (!s.lamp || s.side < 6) continue; const d = V.sub(at, s.lamp.at), l = V.len(d); if (l > s.lamp.reach + r) continue; for (let k = 0; k < 3; k++) for (const e of [0, 1]) { const a = (e ? -1 : 1) * d[k], o = Math.max(Math.abs(d[(k + 1) % 3]), Math.abs(d[(k + 2) % 3])); if (a + r > 0 && o - r * 1.5 < a + r) sides.set(s.lamp.at.join() + "/" + k + e, [s, s.lamp, k * 2 + e]); } } };
    for (const b of this.bodies.list) if (b.tag && (!b.asleep || !b.shaded)) { b.shaded = b.asleep; dirty(b.p, b.r); }
    let n = 0;
    for (const [key, [s, lamp, side]] of sides) { sides.delete(key); if (s.lamp !== lamp) continue; this.look.send(); lent.shadeSide(s, side); if (++n > 0) break; }
    if (sides.size) this.moves = Math.max(this.moves, 0.05);
  }
  moving() { this.bits.draw(); }
  air() { this.bits.air(); }
}
