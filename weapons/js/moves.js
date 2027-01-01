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
"use strict";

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
