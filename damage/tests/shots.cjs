// Makes the pictures in damage/shots/. Each part is a browser of its own, so they can run side by side.
//   node tests/shots.cjs materials others grooves barrel crate city lamp dark    (one or more)
const fs = require("fs"), path = require("path"), { open } = require("./serve.cjs");
const out = path.resolve(__dirname, "../shots"), helper = fs.readFileSync(path.join(__dirname, "city.js"), "utf8");
fs.mkdirSync(out, { recursive: true });

/** In the page: a sheet of pictures, `cols` beside each other. */
const inPage = `(() => {
  const canvas = document.querySelector("canvas");
  lab.still = true;
  lab.sheet = (cols, rows, W = 800, H = 600) => {
    const c = document.createElement("canvas"); c.width = W * cols; c.height = H * rows; const x = c.getContext("2d"); let i = 0;
    return { async add(eye, to, zoom = 1.4, settle = 14, dt = 1 / 6000) { lab.look(eye, to, zoom); await lab.run(settle, dt); lab.draw(lab.v, lab.time); const h = canvas.height, w = (h * W) / H; x.drawImage(canvas, (canvas.width - w) / 2, 0, w, h, (i % cols) * W, Math.floor(i / cols) * H, W, H); i++; }, done: () => c.toDataURL("image/jpeg", 0.92) };
  };
  lab.fresh = async () => { let ok = false; lab.damage.reset().then(() => (ok = true)); while (!ok) await lab.run(4); await lab.run(4); };
  lab.dice = (s = 1234567) => () => (s = (s * 16807) % 2147483647) / 2147483647;
})()`;
const stages = async ([index, counts, eye, to, zoom, light]) => {
  await lab.fresh(); lab.draw.set({ light }); lab.look(eye, to, zoom); await lab.run(60);
  const s = lab.sheet(2, 2), p = lab.damage.props.list[index], R = lab.dice(); let done = 0;
  for (const n of counts) {
    for (; done < n; done++) { const h = p.size[2]; lab.fire([eye[0] + (R() - 0.5), eye[1], eye[2] + 0.3], [p.at[0] + (R() - 0.5) * p.size[0] * 0.75, p.at[1] + (R() - 0.5) * 0.1, p.at[2] + h * (0.12 + 0.76 * R())]); await lab.run(5); }
    await lab.run(done ? 200 : 8); await s.add(eye, to, zoom);
  }
  return s.done();
};
const walls = async ([names, graze, cols]) => {
  await lab.fresh();
  const s = lab.sheet(cols, Math.ceil(names.length / cols), 640, 480);
  // Pale walls close to the lamp need a smaller opening.
  const light = { stone: 0.45, plaster: 0.32, brick: 0.6, wood: 0.6, relief: 0.6, print: 0.4, glass: 0.35, cloth: 0.7, sash: 1.2 };
  for (const name of names) {
    lab.draw.set({ light: light[name] || 1 });
    const [px, py, pz, , ny] = lab.places.bays[name];
    for (const [a, b] of graze ? [[-0.12, 0.05], [0.1, -0.12]] : [[-0.17, 0.02], [0.15, 0.13], [0.12, -0.14]]) { const k = graze ? 5 : 0.25; lab.fire([px + a + k, py + ny * (graze ? 0.75 : 2), pz + b + 0.1], [px + a, py, pz + b]); }
    await lab.run(90); await s.add([px + 0.2, py + ny * (graze ? 0.7 : 0.5), pz + 0.1], [px, py, pz], 1.7);
  }
  return s.done();
};

const lamp = async ({ eye, to, at, all }) => {
  await lab.fresh();
  const s = lab.sheet(2, all ? 1 : 2, 960, 640), T = at;
  lab.look(eye, to, 1.3); await lab.run(110); await s.add(eye, to, 1.3, 2, 1 / 60);
  if (all) { const list = lab.damage.relight.lamps.filter((l) => Math.hypot(l.at[0] - eye[0], l.at[1] - eye[1]) < all).map((l) => l.at); void list; lab.damage.dark(eye, all); await lab.run(120); await s.add(eye, to, 1.3, 2, 1 / 60); return s.done(); }
  lab.fire(eye, T); await lab.run(2); await s.add(eye, to, 1.3, 1, 1 / 60); await lab.run(110); await s.add(eye, to, 1.3, 2, 1 / 60);
  await s.add(eye.map((v, k) => T[k] + (v - T[k]) * 0.2 - (k === 2 ? 0.2 : 0)), T, 1.5, 60, 1 / 60);
  return s.done();
};
const LAB = "damage/index.html", CITY = "site/";
const parts = {
  materials: [LAB, walls, [["brick", "stone", "plaster", "wood", "iron", "red", "green", "tin", "plate", "bronze", "chrome", "relief"], false, 4]],
  others: [LAB, walls, [["sign", "print", "cloth", "glass", "sash", "triple", "casement", "shop"], false, 4]],
  grooves: [LAB, walls, [["brick", "stone", "plaster", "wood", "iron", "tin"], true, 3]],
  barrel: [LAB, stages, null], crate: [LAB, stages, null],
  city: [CITY, async () => {
    await lab.fresh();
    const s = lab.sheet(2, 2), eye = [1.2, 5.2, 1.7], to = [2.6, 7.3, 0.55], R = lab.dice(99), near = lab.damage.props.list.filter((p) => Math.hypot(p.at[0] - 2.5, p.at[1] - 7.2) < 1.2);
    lab.look(eye, to, 1.3); await lab.run(110); await s.add(eye, to, 1.4, 2);
    for (const n of [8, 20, 34]) { for (let i = 0; i < n; i++) { const p = near[Math.floor(R() * near.length)]; lab.fire([eye[0] + R() * 0.3, eye[1], 1.6], [p.at[0] + (R() - 0.5) * 0.45, p.at[1] - 0.1, p.at[2] + p.size[2] * (0.1 + 0.8 * R())]); await lab.run(4); } await lab.run(150); await s.add(eye, to, 1.4, 4); }
    return s.done();
  }, null],
  lamp: [CITY, lamp, { eye: [-0.2, 3.4, 1.7], to: [-2.9, 6.4, 1.6], at: [-2.855, 5.975, 1.87] }],
  dark: [CITY, lamp, { eye: [-0.2, 3.4, 1.7], to: [-2.9, 6.4, 1.6], all: 30 }],
};
(async () => {
  const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(parts);
  // One page serves all parts that are shot in the same place: loading takes longer than the pictures.
  for (const where of [LAB, CITY]) {
    const mine = names.filter((n) => parts[n][0] === where);
    if (!mine.length) continue;
    const b = await open(where, { width: 960, height: 640 });
    try {
      if (where === LAB) await b.page.waitForFunction(() => { try { return lab.there || lab.errors.length; } catch { return false; } }, null, { timeout: 170000, polling: 500 });
      else { await b.page.waitForFunction(() => { try { return !!damage; } catch { return false; } }, null, { timeout: 170000, polling: 500 }); await b.page.evaluate((t) => { (0, eval)(t); }, helper); }
      await b.page.evaluate((t) => { (0, eval)(t); }, inPage);
      for (const name of mine) {
        let [, f, more] = parts[name];
        if (f === stages) more = await b.page.evaluate((kind) => { const all = lab.damage.props.list, p = all.find((p) => p.kind === kind && !all.some((q) => q !== p && Math.hypot(q.at[0] - p.at[0], q.at[1] - p.at[1]) < 0.65)) || all.find((p) => p.kind === kind), [x, y] = p.at; return [p.index, kind === "barrel" ? [0, 3, 6, 24] : [0, 6, 13, 30], [x + 0.55, y + 1.75, 1.35], [x, y, 0.38], 1.5, kind === "barrel" ? 1.6 : 0.8]; }, name);
        const url = await b.page.evaluate(f, more), bad = b.errors.splice(0);
        fs.writeFileSync(path.join(out, name + ".jpg"), Buffer.from(url.split(",")[1], "base64"));
        console.log(name, bad.length ? "ERRORS " + bad.slice(0, 3).join(" | ") : "no errors");
      }
    } finally { await b.close(); }
  }
})().catch((e) => { console.error(e); process.exit(1); });
