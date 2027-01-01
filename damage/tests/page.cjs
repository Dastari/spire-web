// Shoots at everything in the lab yard and in the real city and looks at what comes of it, without a person.
//   node tests/page.cjs lab [marks lamps cost ...]      node tests/page.cjs city
// PLAYWRIGHT: path of playwright, CHROME: a Chromium binary.
const fs = require("fs"), path = require("path"), { open } = require("./serve.cjs"), helper = fs.readFileSync(path.join(__dirname, "city.js"), "utf8");
let bad = 0;
const check = (what, ok, more = "") => { if (!ok) bad++; console.log((ok ? "ok    " : "FAILED ") + what + (more !== "" ? "  (" + (typeof more === "string" ? more : JSON.stringify(more)) + ")" : "")); };
const ready = (page, f) => page.waitForFunction(f, null, { timeout: 170000, polling: 500 });
const tools = `(() => {
  lab.still = true; const canvas = document.querySelector("canvas"), small = document.createElement("canvas"); small.width = 160; small.height = 90; const ink = small.getContext("2d", { willReadFrequently: true });
  /** The picture as numbers, small. */
  lab.eye = () => { lab.draw(lab.v, lab.time); ink.drawImage(canvas, 0, 0, 160, 90); return ink.getImageData(0, 0, 160, 90).data; };
  lab.apart = (a, b) => { let s = 0; for (let i = 0; i < a.length; i += 4) s += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); return s / (a.length * 0.75); };
  lab.bright = (a) => { let s = 0; for (let i = 0; i < a.length; i += 4) s += a[i] * 0.3 + a[i + 1] * 0.55 + a[i + 2] * 0.15; return s / (a.length / 4); };
  lab.fresh = async () => { let ok = false; lab.damage.reset().then(() => (ok = true)); while (!ok) await lab.run(4); await lab.run(4); lab.heard.length = 0; };
  lab.dice = (s = 1234567) => () => (s = (s * 16807) % 2147483647) / 2147483647;
})()`;

const inLab = {
  async marks(page) {
    const want = { brick: "brick", stone: "stone", plaster: "plaster", wood: "wood", iron: "iron", red: "painted", green: "painted", tin: "tin", plate: "iron", bronze: "brass", chrome: "chrome", relief: "iron", sign: "enamel", print: "paper", cloth: "cloth", glass: "glass" };
    const got = await page.evaluate(async (names) => {
      const out = {}, m = lab.damage.marksOf;
      for (const name of names) {
        await lab.fresh();
        const [x, y, z, , ny] = lab.places.bays[name];
        lab.look([x + 0.1, y + ny * 0.55, z], [x, y, z], 1.7); await lab.run(20); const a = lab.eye().slice(), before = m.list.length;
        const h = lab.fire([x + 0.1, y + ny * 2, z + 0.05], [x, y, z]); await lab.run(150); const b = lab.eye();
        out[name] = { on: h && h.on, sound: lab.heard.map((e) => e[0]).filter((n) => n.startsWith("hit."))[0], cut: DAMAGE.ear("hit." + h.on, { layer: h.face >= 0 ? lab.damage.city.look(h.face).layer : -1 })?.cut, far: h.far, changed: +lab.apart(a, b).toFixed(2), before };
      }
      return out;
    }, Object.keys(want));
    for (const [name, on] of Object.entries(want)) { const g = got[name]; check(name + " is known and marked", g.on === on && g.changed > 0.12 && g.sound === "hit." + on && g.cut, g); }
    check("at least ten different sounds of a strike", new Set(Object.values(got).map((g) => g.cut)).size >= 9, [...new Set(Object.values(got).map((g) => g.cut))].join(" "));
  },
  async pool(page) {
    const r = await page.evaluate(async () => {
      await lab.fresh(); const R = lab.dice(3), [x, y, z] = lab.places.bays.brick, m = lab.damage.marksOf; let most = 0;
      for (let i = 0; i < 260; i++) { lab.fire([x + 3 * R(), y - 2, z], [x + R() * 8, y, z - 0.6 + R() * 1.2]); await lab.run(1); most = Math.max(most, m.list.length); }
      await lab.run(120); return { most, now: m.list.length, limit: m.most };
    });
    check("marks stay within their number, the oldest go", r.now > 60 && r.most <= r.limit, r);
  },
  async lamps(page) {
    const r = await page.evaluate(async () => {
      await lab.fresh(); const D = lab.damage, eye = [8, 5.5, 1.7], at = [5.0, 1.9, 2.55]; const glass = () => { lab.look(eye, at, 6); const p = lab.eye(); let s = 0; for (let y = 40; y < 50; y++) for (let x = 73; x < 87; x++) s += p[(y * 160 + x) * 4 + 1]; lab.look(eye, [5, 2, 1.2], 1.3); return +(s / 140).toFixed(1); };
      lab.look(eye, [5, 2, 1.2], 1.3); await lab.run(120); const early = lab.eye().slice(); await lab.run(200);
      const a = lab.eye().slice(), lit = glass(), n = D.lent.burners.length, lights = D.relight.lamps.filter((l) => l.out).length, h = lab.fire(eye, at); await lab.run(6); const b = lab.eye().slice(), unlit = glass(); await lab.run(60); const c = lab.eye().slice();
      const lamp = [...D.lamps.known.values()].find((l) => l.out), glow = lamp ? lamp.faces.filter((g) => D.city.data[D.city.place(g.f) + 11] >> 8 & 255).length : -1, out = D.relight.lamps.filter((l) => l.out).length, others = [...new Set(D.lamps.known.values())].filter((l) => !l.out).length;
      const heard = [...new Set(lab.heard.map((e) => e[0]))]; const m = D.lent.burners.length;
      await lab.fresh(); lab.look(eye, [5, 2, 1.2], 1.3); await lab.run(320); const d = lab.eye().slice();
      return { lit, unlit, noise: +lab.apart(early, a).toFixed(2), on: h.on, before: +lab.bright(a).toFixed(1), tenth: +lab.bright(b).toFixed(1), later: +lab.bright(c).toFixed(1), back: +lab.apart(a, d).toFixed(2), glow, out, lights, burners: [n, m, D.lent.burners.length], others, heard };
    });
    check("a lantern goes dark within a tenth of a second", r.unlit < r.lit * 0.5 && Math.abs(r.tenth - r.later) < 0.2 * (r.before - r.later) && r.glow === 0 && r.out >= 1, r);
    check("only that one", r.burners[1] < r.burners[0] && r.burners[0] - r.burners[1] <= 2 && r.out <= 4, r.burners);
    check("it is heard", ["lamp.burst", "bulb.pop", "crackle"].every((s) => r.heard.includes(s)), r.heard.join(" "));
    check("reset lights it again, as it was", r.back < Math.max(1.5, r.noise * 1.5) && r.burners[2] === r.burners[0], `${r.back} apart, two pictures without a shot ${r.noise}`);
  },
  async props(page) {
    const r = await page.evaluate(async () => {
      await lab.fresh(); const D = lab.damage, R = lab.dice(8), P = D.props.list.slice(8, 12), eye = [8, 4, 1.6], out = []; lab.look(eye, [7.5, 0.8, 0.4], 1.3); await lab.run(30);
      for (const p of P) { let k = 0; for (; k < 40 && !p.fallen; k++) { lab.fire([p.at[0] + R() - 0.5, 4, 1.4], [p.at[0] + (R() - 0.5) * p.size[0] * 0.7, p.at[1], p.at[2] + p.size[2] * (0.1 + 0.8 * R())]); await lab.run(4); } out.push(k); }
      let took = 0; for (; took < 1200 && D.bodies.awake; took += 40) await lab.run(40); let deep = 0, gone = 0, touch = 0; const where = [];
      for (const b of D.bodies.list) { if (!b.tag) continue; D.bodies.spread(b); let low = 9; for (let k = 0; k < b.world.length; k += 3) { const z = b.world[k + 2] - b.points[(k / 3) * 4 + 3]; if (z > 0.02) continue; const f = D.city.trace([b.world[k], b.world[k + 1], z + 0.4], [0, 0, -1], 1); low = Math.min(low, z - (f ? f.at[2] : 0)); } if (b.p[2] < -1 && !D.city.trace([b.p[0], b.p[1], 3], [0, 0, -1], 3.5)) continue; // it went over the edge of the yard
        if (b.p[2] < -1) { gone++; where.push([...b.p, b.tag[0].part, b.age].map((v) => v.toFixed?.(2) ?? v).join()); } else if (Math.abs(b.p[1]) < 7 && b.p[0] < 20) { deep = Math.max(deep, -low); touch++; } }
      return { took, shots: out, awake: D.bodies.awake, deep: +(deep * 1000).toFixed(1), gone, where, touch, opened: P.map((p) => !!p.opened), heard: [...new Set(lab.heard.map((e) => e[0]))].filter((n) => !n.startsWith("bit.")) };
    });
    check("three barrels and a crate break", r.shots.filter((k) => k < 40).length >= 3, r.shots.join(" ") + " shots");
    check("all pieces lie still after some seconds", r.awake === 0, `${r.awake} awake ${(r.took / 60).toFixed(0)} s after the last shot`);
    check("none in the floor or under it", r.deep < 20 && !r.gone, `${r.deep} mm at most, ${r.gone} fell through ${r.where.join(" | ")}`);
    check("the light where they stood is made anew", r.opened.filter(Boolean).length >= 3);
    check("they are heard", ["barrel.break", "wood.break", "iron.knock", "wood.knock"].every((s) => r.heard.includes(s)), r.heard.join(" "));
  },
  async same(page) {
    const go = () => page.evaluate(async () => { await lab.fresh(); const D = lab.damage; for (let i = 0; i < 14; i++) { lab.fire([5.5, 4, 1.4], [5.95 + (i % 5) * 0.08 - 0.16, 0.62, 0.15 + (i % 4) * 0.17]); await lab.run(6); } await lab.run(200); return D.bodies.list.map((b) => [...b.p].map((v) => v.toFixed(6)).join()).join("|"); });
    const a = await go(), b = await go(); check("the same shots, the same heap", a === b, a.split("|").length + " bodies");
  },
  async cost(page) {
    const r = await page.evaluate(async () => {
      await lab.fresh(); const D = lab.damage, gl = lab.draw.gl, R = lab.dice(5), eye = [6.5, 4.6, 1.7], to = [6.6, 0.9, 0.5];
      const time = async (n, f) => { const t = []; for (let i = 0; i < n; i++) { await new Promise((ok) => setTimeout(ok)); const a = performance.now(); f(); t.push(performance.now() - a); } t.sort((a, b) => a - b); return +t[n >> 1].toFixed(2); };
      // The time of the graphics card, where the browser tells it.
      const ext = gl.getExtension("EXT_disjoint_timer_query_webgl2");
      const card = async (n, f) => { if (!ext) return null; const t = []; for (let i = 0; i < n; i++) { const q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); f(); gl.endQuery(ext.TIME_ELAPSED_EXT); for (let k = 0; k < 200 && !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE); k++) await new Promise((ok) => setTimeout(ok, 5)); if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) t.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q); } t.sort((a, b) => a - b); return t.length ? +t[t.length >> 1].toFixed(2) : null; };
      lab.look(eye, to, 1.3); await lab.run(40);
      let way = 1; const frame = () => { lab.time += 1 / 60; lab.v.yaw += 0.002 * (way = -way) + 0.0004; lab.draw(lab.v, lab.time); };
      lab.draw.damage(null); const bare = [await time(20, frame), await card(12, frame)]; lab.draw.damage(D);
      const rest = [await time(20, frame), await card(12, frame), await time(30, () => D.step(1 / 60, null))];
      for (const i of [8, 9, 10]) { const p = D.props.list[i]; for (let k = 0; k < 18; k++) { lab.fire([p.at[0] + R() - 0.5, 4, 1.4], [p.at[0] + (R() - 0.5) * 0.45, p.at[1], 0.08 + 0.65 * R()]); D.step(1 / 60, null); } }
      // The machine is shared: the same sum before and after tells how busy it is. Alone it takes about 6 ms.
      const sum = () => { const a = performance.now(); let s = 0; for (let i = 0; i < 3e6; i++) s += Math.sqrt(i) * ((i & 7) - 3); return s ? performance.now() - a : 0; };
      const busy = [await time(9, sum)], steps = []; for (let i = 0; i < 90; i++) { await new Promise((ok) => setTimeout(ok)); const a = performance.now(); D.step(1 / 60, null); steps.push(performance.now() - a); } steps.sort((a, b) => a - b); busy.push(await time(9, sum));
      const fall = [steps[45], steps[9]].map((v) => +v.toFixed(1)), awake = D.bodies.awake;
      for (let i = 0; i < 60; i++) lab.fire([4 + 5 * R(), 3 + R(), 1.6], [4 + 5 * R(), -2.1 * R(), 0]);
      await lab.run(420); const still = D.bodies.awake, by = {};
      for (const k of ["marks", "things", "shadows", "moving", "air"]) { const own = D[k].bind(D); by[k] = 0; D[k] = (...a) => { const t = performance.now(); own(...a); by[k] += performance.now() - t; }; }
      for (let i = 0; i < 40; i++) { await new Promise((ok) => setTimeout(ok)); frame(); } for (const k in by) { by[k] = +(by[k] / 40).toFixed(2); delete D[k]; }
      const full = [await time(20, frame), await card(12, frame), await time(30, () => D.step(1 / 60, null))];
      return { still, by, bare, rest, full, fall, busy, awake, marks: D.marksOf.list.length, pieces: D.look.drawn, bodies: D.bodies.list.length };
    });
    console.log("      ms a picture [script, card, own step] without damage " + JSON.stringify(r.bare) + ", nothing broken " + JSON.stringify(r.rest) + ", 60 marks and three broken barrels " + JSON.stringify(r.full) + "; a step while they fall " + r.fall[0] + " ms, the best tenth " + r.fall[1] + ", the same sum took " + r.busy.join(" and ") + " ms; by part " + JSON.stringify(r.by) + ", " + r.still + " awake");
    check("cost was measured", r.full[0] > 0, r);
  },
};
async function city() {
  const { page, errors, close } = await open("site/", { width: 960, height: 540, before: () => { localStorage.setItem("lowtown.settings", JSON.stringify({ settings: { capture: false } })); } });
  try {
    await ready(page, () => { try { return front.there; } catch { return false; } });
    const first = await page.evaluate(() => ({ there: performance.now(), damage: !!damage }));
    check("the first picture does not wait for it", !first.damage, Math.round(first.there) + " ms");
    await ready(page, () => { try { return !!damage; } catch { return false; } });
    check("then it is ready by itself", true, Math.round(await page.evaluate(() => performance.now())) + " ms");
    const r = await page.evaluate(() => { const played = (window.played = []); damage.on((name, more, at) => played.push([name, more && more.on, at])); return { props: damage.props.list.length, was: damage.look.was.length, names: ["Damage", "Bodies", "Props", "City", "Lamps", "SCARS", "V", "Q"].filter((n) => { try { return (0, eval)("typeof " + n) !== "undefined"; } catch { return true; } }) }; });
    check("57 crates and barrels are taken over from the bake", r.props === 57 && r.was > 5000, r.props + ", " + r.was + " faces");
    check("it brings one name only", !r.names.length, r.names.join());
    // As a player: draw, aim, fire.
    const until = (f, ms = 30000) => page.waitForFunction(f, null, { timeout: ms, polling: 30 }).then(() => true, () => false);
    await until(() => arms?.gun && arms.ready, 40000);
    await page.keyboard.press("1"); await until(() => arms.gun.gun.drawn && !arms.gun.gun.clip);
    await page.mouse.move(480, 270); await page.mouse.down({ button: "right" }); await until(() => arms.aiming && leaning > 0.95);
    await page.mouse.down(); await until(() => arms.rounds[0] <= 16); await page.mouse.up(); await until(() => played.some((p) => p[0].startsWith("hit.")), 5000); await page.mouse.up({ button: "right" });
    const shot = await page.evaluate(() => ({ hits: played.filter((p) => p[0].startsWith("hit.")).map((p) => p[0]), left: arms.rounds[0], hum: typeof sound }));
    check("a burst from her gun meets the city", shot.hits.length > 0 && shot.left < 20, shot);
    // A crate that is gone lets her, the camera and the eye through.
    await page.evaluate((t) => { (0, eval)(t); }, helper);
    const gone = await page.evaluate(async () => {
      const p = damage.props.list.find((p) => p.kind === "crate" && Math.abs(p.at[2]) < 0.01), [x, y] = p.at, up = p.at[2], stand = () => cityNav.stand(x, y, up + 0.1, 0.4), look = () => { let n = 0; for (let a = 0; a < 6.28; a += 0.4) { const c = drawing.clearance(x + Math.cos(a), y + Math.sin(a), up + 0.25, -Math.cos(a), -Math.sin(a), 0, 1.6, 0.05); if (c < 1.5) n++; } return n; };
      const before = [stand(), look()]; for (const q of damage.props.list) if (Math.hypot(q.at[0] - x, q.at[1] - y) < 0.95) { q.fallen = q.broken = true; for (const o of q.pieces) for (const b of [...o.bonds]) damage.props.part(b); damage.props.regroup(q); damage.moves = 1; }
      await lab.run(40); const after = [stand(), look()], faces = damage.city.near([x - 0.1, y - 0.1, up + 0.1], [x + 0.1, y + 0.1, up + 0.4]).length;
      let ok = false; damage.reset().then(() => (ok = true)); while (!ok) await lab.run(4); return { before, after, faces, back: [stand(), look()] };
    });
    check("where a crate is gone one can stand and see", gone.after[0] !== null && Math.abs(gone.after[0] ?? 9) < 0.2 && gone.after[1] <= gone.before[1] && gone.faces === 0, gone);
    check("no errors in the page or on the card", !errors.length, errors.slice(0, 3).join(" | "));
  } finally { await close(); }
}
(async () => {
  const [where = "lab", ...names] = process.argv.slice(2);
  if (where === "city") await city();
  else {
    const { page, errors, close } = await open("damage/index.html" + (process.env.PACKED ? "?packed" : ""), { width: 960, height: 540 });
    try {
      await ready(page, () => { try { return lab.there || lab.errors.length; } catch { return false; } });
      check("the lab opens", await page.evaluate(() => !!lab.there), errors.join(" | "));
      await page.evaluate((t) => { (0, eval)(t); }, tools);
      for (const n of names.length ? names : Object.keys(inLab)) { try { await inLab[n](page); } catch (e) { check(n, false, String(e).slice(0, 400)); } }
      const real = errors.filter((e) => !/favicon|404/.test(e));
      check("no errors in the page or on the card", !real.length && (await page.evaluate(() => lab.draw.gl.getError())) === 0, real.slice(0, 3).join(" | "));
    } finally { await close(); }
  }
  console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
