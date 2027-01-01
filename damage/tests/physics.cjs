// The engine and the crates and barrels, without a browser: node tests/physics.cjs [names]
const fs = require("fs"), path = require("path"), js = path.resolve(__dirname, "../js");
const code = ["space", "city", "bodies", "props"].map((f) => fs.readFileSync(path.join(js, f + ".js"), "utf8").replace('"use strict";', "")).join("\n");
const { V, Q, Bodies, Props, Chance } = new Function("const ScarBook={layer:(r,k)=>r*3+k},SCAR_KINDS=3,BULLET={mass:.0047,speed:317};" + code + ";return{V,Q,Bodies,Props,Chance}")();
let bad = 0;
const check = (what, ok, more = "") => { if (!ok) bad++; console.log((ok ? "ok    " : "FAILED ") + what + (more ? "  (" + more + ")" : "")); };

// A yard of a few faces: a floor, three steps of 17 cm up to a landing, a wall.
const F = [], sq = (a, u, v) => F.push([a, u, v, [0, 0, 0]]);
for (let x = -8; x < 8; x += 4) for (let y = -8; y < 8; y += 4) sq([x, y, 0], [4, 0, 0], [0, 4, 0]);
for (let i = 0; i < 3; i++) { sq([2 + i * 0.3, -2, 0.17 * (i + 1)], [i === 2 ? 3 : 0.3, 0, 0], [0, 4, 0]); sq([2 + i * 0.3, 2, 0.17 * i], [0, -4, 0], [0, 0, 0.17]); }
for (let i = 0; i < 3; i++) { const w = i === 2 ? 3 : 0.3, h = 0.17 * (i + 1); sq([2 + i * 0.3, -2, 0], [w, 0, 0], [0, 0, h]); sq([2 + i * 0.3 + w, 2, 0], [-w, 0, 0], [0, 0, h]); }
sq([5.6, 2, 0], [0, -4, 0], [0, 0, 3]);
const box = F.map(([a, u, v]) => [0, 1, 2].map((k) => [a[k] + Math.min(0, u[k], v[k], u[k] + v[k]), a[k] + Math.max(0, u[k], v[k], u[k] + v[k])]));
const city = { shape: (f) => F[f], look: () => ({ layer: 1 }), near: (lo, hi) => box.flatMap((b, i) => (b.every(([l, h], k) => l <= hi[k] && h >= lo[k]) ? [i] : [])) };
const floor = (x, y) => (Math.abs(y) < 2 && x > 2 ? (x > 2.6 ? 0.51 : x > 2.3 ? 0.34 : 0.17) : 0);
const make = (table, seed = 1) => { const b = new Bodies(city), p = new Props(b, new Chance(seed), table, {}); return { b, p }; };
const run = (w, most) => { const t = []; let i = 0; for (; i < most && (i < 3 || w.b.awake || w.p?.later.length); i++) { const a = process.hrtime.bigint(); w.b.step(); w.p?.step(1 / 60); t.push(Number(process.hrtime.bigint() - a) / 1e6); } t.sort((a, b) => a - b); return { steps: i, mean: t.reduce((s, v) => s + v, 0) / i, common: t[i >> 1], worst: t[i - 1], awake: w.b.awake }; };
const shoot = (w, from, to) => { const way = V.unit(V.sub(to, from)); let power = 1, skip = null, at = from, n = 0; while (power > 0 && n++ < 12) { const h = w.p.trace(at, way, 20, skip); if (!h) break; power = w.p.shoot(h, way, power); at = V.mad(h.at, way, 0.002); skip = h; } return n; };
/** How deep the deepest corner of anything lies in the floor. Ends shorter than a hand count apart: `ends` true asks for those. */
const sunk = (w, ends = false) => { let most = 0; for (const b of w.b.list) { if (ends !== (b.r < 0.13)) continue; w.b.spread(b); for (let k = 0; k < b.world.length; k += 3) { const x = b.world[k], y = b.world[k + 1]; if ([2, 2.3, 2.6].some((e) => Math.abs(x - e) < 0.05) || Math.abs(Math.abs(y) - 2) < 0.05) continue; most = Math.max(most, floor(x, y) - (b.world[k + 2] - b.points[(k / 3) * 4 + 3])); } } return most; };
const ends = (w) => w.b.list.map((b) => [...b.p, ...b.q].map((v) => v.toFixed(9)).join()).join("|");
const break_ = (w, i, shots, c) => { const p = w.p.list[i]; for (let k = 0; k < shots; k++) { shoot(w, V.add(p.at, [c.in(-1, 1), -2.5, 1.4]), V.add(p.at, [c.in(-0.24, 0.24), 0, c.in(0.08, p.size[2] - 0.08)])); for (let j = 0; j < 6; j++) { w.b.step(); w.p.step(1 / 60); } } };

const parts = {
  break() {
    for (const kind of ["barrel", "crate"]) {
      const down = [], w0 = []; let awake = 0, deep = 0, bits = 0;
      for (let s = 1; s <= 5; s++) { const w = make([[kind, 0, 0, 0, 0]], s), c = new Chance(s * 31); let k = 0; for (; k < 34 && !w.p.list[0].fallen; k++) { shoot(w, [0.4, -3, 1.3], [c.in(-0.26, 0.26), -0.28, c.in(0.08, kind === "barrel" ? 0.78 : 0.5)]); run(w, 90); } down.push(k); const r = run(w, 1200); awake += r.awake; deep = Math.max(deep, sunk(w)); bits = Math.max(bits, sunk(w, true)); w0.push(w.p.list[0].fallen); }
      check(`a ${kind} comes apart under fire`, w0.filter(Boolean).length >= 4, "after " + down.join(", ") + " shots");
      check(`its pieces come to rest`, awake === 0, awake + " awake");
      check(`and none sinks into the floor`, deep < 0.012 && bits < 0.02, `${(deep * 1000).toFixed(1)} mm at most, ends shorter than a hand ${(bits * 1000).toFixed(1)}`);
    }
  },
  stairs() {
    const w = make([["barrel", 2.9, 0, 0.51, 0], ["crate", 2.95, 0.95, 0.51, 0.2]]), c = new Chance(5); w.p.list.forEach((_, i) => break_(w, i, 16, c)); for (const b of w.b.list) if (!b.asleep) w.b.push(b, b.p, [-b.m * 1.5, 0, b.m * 0.5]);
    const r = run(w, 1500), low = w.b.list.filter((b) => b.p[0] < 1.98).length;
    check("broken on a landing, some of it falls down the steps", low > 0, low + " of " + w.b.list.length);
    check("all of it comes to rest on them", r.awake === 0 && sunk(w) < 0.012 && sunk(w, true) < 0.02, `${r.steps} steps, ${(sunk(w) * 1000).toFixed(1)} mm deep`);
  },
  stack() {
    const w = make([["crate", 0, 0, 0, 0], ["crate", 0.02, 0, 0.5605, 0.1, 0.58, 0.48, 0.49]]), high = w.p.list[1].pieces[0].body.p[2]; for (let i = 0; i < 40; i++) { w.b.step(); w.p.step(1 / 60); }
    check("two crates stand on each other", Math.abs(w.p.list[1].pieces[0].body.p[2] - high) < 0.004);
    break_(w, 0, 30, new Chance(3)); run(w, 900); const now = Math.max(...w.p.list[1].pieces.map((p) => p.body.p[2]));
    check("when the lower one breaks the upper one falls", now < high - 0.12, `${(high - now).toFixed(2)} m`);
  },
  same() {
    const go = () => { const w = make([["barrel", 0, 0, 0, 0], ["crate", 0.8, 0, 0, 0]], 9), c = new Chance(4); break_(w, 0, 14, c); break_(w, 1, 14, c); run(w, 400); return ends(w); };
    const a = go(); check("the same shots end the same way to the last digit", a === go(), a.split("|").length + " bodies");
  },
  push() {
    const w = make([["crate", 0, 0, 0, 0]]); w.p.push([0, -0.29, 0.3], [0, 30, 0], 0.4); const r = run(w, 600), p = w.p.list[0].pieces[0].body.p; check("a shove moves a crate", p[1] > 0.05 && r.awake === 0, p[1].toFixed(2) + " m");
    const v = make([["barrel", 0, 1.2, 0, 0], ["crate", 0, 4, 0, 0], ["crate", 1.4, 0, 0, 0]]), blocked = (from, to) => !(to[0] > 1); v.p.blast([0, 0, 0.3], 260, 5, blocked);
    const pieces = v.p.list.map((p) => new Set(p.pieces.map((q) => q.body)).size), far = run(v, 900);
    check("a blast breaks what is near, less what is far, and nothing behind a wall", pieces[0] > 8 && pieces[1] < pieces[0] && pieces[2] === 1, pieces.join(" / ") + " bodies");
    check("and it settles", far.awake <= 2, far.awake + " awake after " + far.steps + " steps");
  },
  hold() {
    for (const many of [60, 120, 200]) {
      const w = { b: new Bodies(city) }, c = new Chance(many), t = [], warm = { b: new Bodies(city) }; void warm;
      for (let i = 0; i < many; i++) { const L = c.in(0.25, 0.8), W = c.in(0.07, 0.12), T = c.in(0.014, 0.022), n = Math.max(2, Math.ceil(L / 0.12)), points = []; for (let k = 0; k <= n; k++) for (const s of [-1, 1]) points.push([(k / n - 0.5) * (L - T), (s * (W - T)) / 2, 0, T / 2]); w.b.add({ parts: [{ at: [0, 0, 0], half: [L / 2, W / 2, T / 2], mass: L * W * T * 600 }], points, at: [((i % 4) - 1.5) * 0.62, ((Math.floor(i / 4) % 3) - 1) * 0.5, 0.3 + Math.floor(i / 12) * 0.22], q: Q.axis([0, 0, 1], c.in(-0.6, 0.6)), v: c.ball(1), w: c.ball(4) }); }
      let all = 0; for (let i = 0; i < 900 && (i < 3 || w.b.awake); i++) { const up = w.b.awake, a = process.cpuUsage().user; w.b.step(); if (up > many * 0.9) t.push((process.cpuUsage().user - a) / 1000); all++; }
      const mean = t.reduce((s, v) => s + v, 0) / t.length;
      check(`${many} loose boards in one heap settle`, w.b.awake === 0, `${all} steps, ${mean.toFixed(2)} ms of the processor a step while nearly all move`);
    }
  },
};
for (const name of process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(parts)) parts[name]();
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
