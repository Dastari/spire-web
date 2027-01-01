// The gun in her hand, in the game. Outside z is up, as in the game; in here y is, as
// everywhere in this folder. Shaped like the game's `sable`: step, lit, mask, draw.
"use strict";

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
