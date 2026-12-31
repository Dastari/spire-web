// The movements without a screen: node weapons/tests/moves.js
const fs = require("fs"), vm = require("vm"), path = require("path"), here = path.join(__dirname, "..") + "/";
const c = vm.createContext({ console, Math, failed: [], ok: (yes, what) => { console.log((yes ? "  ok  " : "FAIL  ") + what); if (!yes) c.failed.push(what); } });
for (const f of ["js/space.js", "js/moves.js"]) vm.runInContext(fs.readFileSync(here + f, "utf8").replace(/^const (V|Q|M) =/gm, "var $1 =").replace(/^class (\w+)/gm, "var $1 = class"), c);
for (const [k, f] of [["facts", "skorpion"], ["poses", "poses"], ["moves", "moves"], ["grips", "grips"]]) c[k] = JSON.parse(fs.readFileSync(`${here}data/${f}.json`));
vm.runInContext(`
const make = (more = {}) => { const g = new Handling(facts, poses, moves); Object.assign(g, more); g.stance.set(g.stanceNow()); g.log = []; g.on((n) => g.log.push([g.t, n])); return g; };
const run = (g, s, f, h = 1 / 240) => { for (let i = 0, n = Math.round(s / h); i < n; i++) f ? f(g.step(h), i) : g.step(h); };
const count = (g, n) => g.log.filter((l) => l[1] === n).length, times = (g, n) => g.log.filter((l) => l[1] === n).map((l) => l[0]);
const bent = (m) => m.some((x) => !Number.isFinite(x));

ok(make().hold === "one", "held in one hand from the start");
{ const g = make(); g.press(); run(g, 2); const t = times(g, "shot"), rate = 60 * (t.length - 1) / (t.at(-1) - t[0]);
  ok(t.length === 21, "20 in the magazine and 1 in the chamber are 21 shots: " + t.length); ok(Math.abs(rate - facts.rate.game) < 12, "rounds a minute: " + rate.toFixed(0)); ok(count(g, "case out") === 21, "a case for every shot"); ok(g.locked && g.rounds === 0 && g.look().bolt > 0.95, "the bolt stays back after the last"); }
{ const g = make({ setting: "1" }); g.press(); run(g, 1); ok(count(g, "shot") === 1, "single: one shot for one pull"); g.release(); run(g, 0.2); g.press(); run(g, 0.3); ok(count(g, "shot") === 2, "and one more for the next"); }
{ const g = make({ setting: "0" }); g.press(); run(g, 0.5); ok(count(g, "shot") === 0 && count(g, "safe") === 1, "safe: no shot"); }
{ const g = make({ rounds: 0, chamber: null }); g.press(); run(g, 0.5); ok(count(g, "dry click") === 1 && count(g, "shot") === 0, "empty chamber: a click"); }
{ const g = make({ rounds: 7 }); g.play("reload"); run(g, 3); ok(g.rounds === 20 && g.chamber === "round", "reload with rounds left: 20 and 1"); ok(["release", "magazine out", "magazine in"].every((n) => count(g, n) === 1), "its events come once each"); }
{ const g = make({ rounds: 0, chamber: null, locked: true }); g.play("reload"); run(g, 3); ok(g.rounds === 19 && g.chamber === "round" && !g.locked, "reload from empty: 19 and 1"); ok(count(g, "drops magazine") === 1 && count(g, "bolt forward") === 1, "drops the old one, sends the bolt home"); }
{ const g = make({ rounds: 0, chamber: null, locked: true, keep: true, fresh: 12 }); g.play("reload"); run(g, 0.8); ok(g.loaded === 0, "the magazine out and nothing in the chamber: no shot left"); run(g, 2.4); ok(g.rounds === 11 && g.chamber === "round" && g.loaded === 12 && !g.locked, "one that was filled to 12 gives 12"); ok(count(g, "drops magazine") === 0 && count(g, "bolt forward") === 1, "and the empty one is kept"); }
{ const g = make({ setting: "1" }); const seen = new Set(); g.press(); run(g, 0.4, () => seen.add(g.loaded)); ok([...seen].join() === "20", "a round on its way counts: " + [...seen]); }
{ const g = make(); ok(!g.fill({ size: 20, rounds: 3 }), "no filling with the gun in her hand"); g.drawn = false; g.fill({ size: 20, rounds: 3, room: 7 }); let most = 0, was = null, far = 0, gap = 0, state = null;
  run(g, 6, (p) => { const f = p.fill; if (f) { most = Math.max(most, f.rounds); const l = f.live && M.at(f.live), r = f.hands.right.on && M.at(f.hands.right.at), m = M.at(f.mag); if (was) { far = Math.max(far, V.len(V.sub(m, was.m)), r && was.r ? V.len(V.sub(r, was.r)) : 0); if (l && was.l) gap = Math.max(gap, V.len(V.sub(l, was.l))); } was = { l, r, m }; } else was = null; });
  ok(most === 10 && count(g, "loads") === 7 && count(g, "ends filling") === 1 && !g.filling, "seven more from the box: " + most); ok(count(g, "grab") === 2, "with a second reach after five"); ok(far < 0.02 && gap < 0.02, "neither the hands nor the cartridge jump: " + (far * 240).toFixed(1) + " and " + (gap * 240).toFixed(1) + " m/s"); }
{ const g = make({ drawn: false }); g.fill({ size: 10, rounds: 0 }); run(g, 1.6); g.leave(); const n = count(g, "loads"); run(g, 1); ok(n === 2 && count(g, "loads") === 2 && !g.filling, "stopped, what is in stays in: " + n); }
{ const g = make({ size: 10, rounds: 0, chamber: null, locked: true }); g.play("reload"); run(g, 3); ok(g.rounds === 9, "the short magazine holds 10"); }
{ const g = make(); g.play("cock"); run(g, 1.5); ok(count(g, "round out") === 1 && g.rounds === 19 && g.chamber === "round", "cocking throws out a live round"); }
{ const g = make(); g.play("stock"); run(g, 2); ok(g.stock === 1, "stock opens"); g.play("stock"); run(g, 2); ok(g.stock === 0, "stock folds"); }
{ const g = make(); const seen = []; for (let i = 0; i < 3; i++) { g.play("selector"); run(g, 1); seen.push(g.setting); } ok(seen.join() === "0,1,20", "selector goes round: " + seen); }
{ const g = make(); g.play("holster"); run(g, 1.5); ok(!g.drawn && !g.play("reload"), "in the holster nothing else goes"); g.play("draw"); run(g, 1.5); ok(g.drawn, "and out again"); }

// nothing may jump: between two pictures 1/240 s apart
const ANATOMY = 65, jumps = [];
let worst = 0, where = "", bend = [0, ""], magJump = [0, ""];
for (const hold of ["one", "two"]) for (const aim of [false, true]) for (const pace of [0, 1, 2]) for (const name of Object.keys(moves.clips)) {
  const g = make({ hold, aim, pace }); if (name === "stock in") g.stock = 1; if (name === "reload empty") Object.assign(g, { rounds: 0, chamber: null, locked: true }); if (name === "reload kept") Object.assign(g, { rounds: 0, chamber: null, locked: true, keep: true }); if (name === "draw") g.drawn = false; run(g, 1.2);
  if (!g.play(/^reload/.test(name) ? "reload" : name)) { jumps.push(name + " does not start"); continue; } let was = null, state = "gun";
  run(g, moves.clips[name].length + 0.4, (p) => {
    const at = [p.gun, M.mul(p.gun, p.hands.left.at), M.mul(p.gun, p.hands.right.at)]; if (at.some(bent)) jumps.push(name + " is not a number");
    if (was) at.forEach((m, i) => { const d = V.len(V.sub(M.at(m), M.at(was[i]))), q = Math.abs(1 - Math.abs(Q.of(m).reduce((s, x, k) => s + x * Q.of(was[i])[k], 0))), a = 2 * Math.acos(Math.min(1, 1 - q)) * 57.3; if (d > 0.034 || a > 13) jumps.push([name, hold, aim, pace, ["gun", "left", "right"][i], (d * 1000).toFixed(0) + " mm", a.toFixed(0) + " degrees", p.time.toFixed(2)].join(" ")); if (d > worst) { worst = d; where = [name, hold, p.time.toFixed(2)].join(" "); } });
    was = at; if (p.magState !== state && [state, p.magState].includes("gun")) { const d = V.len(M.at(M.mul(p.hands.left.at, M.back(p.hands.left.pose)))); if (d > magJump[0]) magJump = [d, name + " to " + p.magState]; } state = p.magState;
    if (!pace && !aim) for (const [s, h] of Object.entries(p.hands)) { const k = s === "left" ? -1 : 1, w = M.mul(p.gun, h.at), sh = [-0.06, -0.20, 0.185 * k], back = V.mul(V.unit(M.way(w, [1, 0, 0])), k), e = elbow(sh, M.at(w), [-0.35, -0.85, 0.42 * k], back), b = Math.acos(clamp(V.dot(V.unit(V.sub(e, M.at(w))), back), -1, 1)) * 57.3; if (b > bend[0]) bend = [b, [name, hold, s, p.time.toFixed(2)].join(" ")]; }
  });
}
ok(!jumps.length, "nothing jumps; fastest " + (worst * 240).toFixed(1) + " m/s in " + where + (jumps.length ? "\\n      " + jumps.slice(0, 8).join("\\n      ") : ""));
ok(magJump[0] < 0.004, "the magazine passes from gun to hand within " + (magJump[0] * 1000).toFixed(1) + " mm (" + magJump[1] + ")");
ok(bend[0] < 70, "wrists bend no more than 70 degrees: " + bend[0].toFixed(0) + ", " + bend[1]);

{ const f = new Falling(0), r = facts.cartridge, hits = []; for (let i = 0; i < 12; i++) f.add("case", M.put([0.1 * i, 1.5, 0], Q.axis([0, 0, 1], i)), [0.2, 3.5, 0.2], [i, 2, 40 + i * 3], { half: r.case / 2 - 0.0042, r: 0.00425, from: 0.0042, bounce: 0.42 }); let top = 0; for (let i = 0; i < 1200; i++) { f.step(1 / 200, (n, m) => hits.push(m)); top = Math.max(top, ...f.list.map((o) => o.p[1])); }
  ok(top > 2 && top < 2.3, "cases rise " + (top - 1.5).toFixed(2) + " m"); ok(f.list.every((o) => o.still > 0.3 && o.p[1] > 0.002 && o.p[1] < 0.016), "and come to rest on the floor, not in it" + JSON.stringify(f.list.map((o) => [+o.still.toFixed(2), +o.p[1].toFixed(4), +V.len(o.v).toFixed(3), +V.len(o.w).toFixed(2)]).filter((o) => o[0] < 0.3 || o[1] > 0.016 || o[1] < 0.002))); }
{ const g = make(); const s = g.stack(20, 20).rounds.map(M.at); let least = 1; for (let i = 0; i < 20; i++) for (let j = i + 1; j < 20; j++) least = Math.min(least, V.len(V.sub(s[i], s[j]))); ok(least > 0.0084, "rounds in the magazine do not run into each other: " + (least * 1000).toFixed(2) + " mm apart"); }
ok(Object.values(facts.rig.grips).every((h) => h.matrix.flat().every(Number.isFinite) && Object.keys(h.fingers).length === 5), "every grip has a hand and five fingers");
`, c);
process.exit(c.failed.length ? 1 : 0);
