// data/weapons.js the way the game will use it: beside the site's own scripts, z up, five of the game's
// lamps, a cube of surroundings, no shadow picture, one sample a point. node weapons/tests/pack.js [picture.png]
const { chromium } = require(process.env.PLAYWRIGHT || "playwright"), url = process.env.URL_WEAPONS || "http://localhost:8932/weapons/", fs = require("fs");
let bad = 0; const ok = (yes, what) => { console.log((yes ? "  ok  " : "FAIL  ") + what); if (!yes) bad++; };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME, args: ["--no-sandbox", "--ignore-gpu-blocklist", "--use-angle=gl-egl"] }), p = await b.newPage({ viewport: { width: 1280, height: 720 } }), errors = [];
  p.on("pageerror", (e) => errors.push(String(e).slice(0, 200))); p.on("console", (m) => ["error", "warning"].includes(m.type()) && errors.push(m.text().slice(0, 200)));
  await p.route("**/weapons/pack-test.html", (r) => r.fulfill({ contentType: "text/html", body: "<!doctype html><body style='margin:0;background:#000'><canvas width=1280 height=720 style='display:block'></canvas>" }));
  await p.goto(url + "pack-test.html"); const before = await p.evaluate(() => Object.getOwnPropertyNames(window).length);
  // every script of the site, only read, not run: a second name at the top level would be refused here
  const clash = await p.evaluate(async () => { const names = (t) => [...t.matchAll(/^(?:const|let|class|function)\s+(\w+)/gm)].map((m) => m[1]), out = []; const list = (await (await fetch("../site/js/boot.js")).text()).match(/const scripts = \[([^\]]*)\]/)[1].match(/"[^"]+"/g).map((s) => s.slice(1, -1)); for (const f of list) if (f !== "js/weapons" && names(await (await fetch(`../site/${f}.js`)).text()).some((n) => ["WEAPONS", "ARMS_THINGS"].includes(n))) out.push(f); return [list.length, out]; });
  ok(clash[0] > 10 && !clash[1].length, `none of the site's other ${clash[0]} scripts has the names WEAPONS or ARMS_THINGS ${clash[1]}`);
  await p.addScriptTag({ url: url + "data/weapons.js" }); ok(await p.evaluate(() => Object.getOwnPropertyNames(window).length) === before, "adds nothing to the window but WEAPONS");
  // every surface turned to face the eye exactly, where rounding goes a hair past 1: no point may come out as "not a number"
  const facing = await b.newPage({ viewport: { width: 1280, height: 720 } });
  await facing.route("**/weapons/js/skorpion.js", async (r) => { const t = await (await r.fetch()).text(), n = t.replace("float nv = clamp(dot(N, V)", "N = V * 1.00002; float nv = clamp(dot(N, V)"); if (n === t) bad++; r.fulfill({ contentType: "text/javascript", body: n }); });
  await facing.goto(url); await facing.waitForFunction(() => window.lab?.ready, null, { timeout: 60000 });
  const broken = await facing.evaluate(() => { const { now, room, look, gun } = lab, gl = document.querySelector("canvas").getContext("webgl2"), out = []; now.stop = true; now.bare = true; for (const view of ["turn", "eye", "ammo"]) { look(view); lab.step(0.5); lab.paint(); gl.bindFramebuffer(gl.FRAMEBUFFER, room.open); const d = new Float32Array(room.w * room.h * 4); gl.readPixels(0, 0, room.w, room.h, gl.RGBA, gl.FLOAT, d); let n = 0; for (const v of d) if (!Number.isFinite(v) || v < 0) n++; out.push(n); } return out; });
  ok(broken.every((n) => n === 0), "every point is a number, also straight on: " + broken); await facing.close();
  const r = await p.evaluate(async () => {
    const { V, M, Carried } = WEAPONS, gl = document.querySelector("canvas").getContext("webgl2", { antialias: false, preserveDrawingBuffer: true });
    // a street at night as the game's cube has it: z up, dark, with two lit windows and a wet floor
    const cube = gl.createTexture(), n = 32; gl.bindTexture(gl.TEXTURE_CUBE_MAP, cube); gl.getExtension("EXT_color_buffer_float");
    const way = [(s, t) => [1, -t, -s], (s, t) => [-1, -t, s], (s, t) => [s, 1, t], (s, t) => [s, -1, -t], (s, t) => [s, -t, 1], (s, t) => [-s, -t, -1]];
    way.forEach((f, i) => { const d = new Float32Array(n * n * 4); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = V.unit(f(((x + 0.5) / n) * 2 - 1, ((y + 0.5) / n) * 2 - 1)), a = Math.exp(-40 * (1 - V.dot(v, V.unit([0.3, 0.9, 0.35])))), c = Math.exp(-60 * (1 - V.dot(v, V.unit([-0.9, -0.3, 0.3])))), g = Math.max(0, -v[2]) * 0.02; d.set([0.006 + a * 1.1 + c * 0.2 + g, 0.007 + a * 0.6 + c * 0.35 + g, 0.01 + a * 0.24 + c * 0.7 + g, 1], (y * n + x) * 4); } gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, 0, gl.RGBA16F, n, n, 0, gl.RGBA, gl.FLOAT, d); });
    gl.generateMipmap(gl.TEXTURE_CUBE_MAP); gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    // she stands in the street, looks along yaw, and pulls the trigger
    const c = await Carried.load(gl, "data/"), heard = [], yaw = 0.7, eye = [12, -7, 4.62], stand = { eye, yaw, floor: 3 }, f = [Math.cos(yaw), Math.sin(yaw), 0], right = V.cross(f, [0, 0, 1]); c.on((e) => heard.push(e));
    c.gun.press(); let now; for (let i = 0; i < 300 && heard.filter((e) => e === "shot").length < 3; i++) now = c.step(1 / 240, stand);
    const mid = V.mad(now.muzzle, now.way, -0.13), from = V.add(mid, V.add(V.mul(right, -0.42), V.add(V.mul(f, 0.10), [0, 0, 0.09]))), lamps = new Float32Array(20), hues = new Float32Array(20);
    lamps.set([...V.add(mid, V.add(V.mul(right, -1.5), V.add(V.mul(f, 1.1), [0, 0, 1.9]))), 12, ...V.add(mid, V.add(V.mul(right, 1.7), V.add(V.mul(f, -1.2), [0, 0, 0.8]))), 12]); hues.set([17, 13, 8.8, -1, 7, 8.6, 11, -1]); c.lit({ lamps, hues, around: cube });
    const block = new Float32Array(44), seen = M.look(from, mid, [0, 0, 1]), tan = Math.tan(0.375); block.set(M.mul(M.lens(0.75, 16 / 9, 0.03, 60), seen)); block.set([...from, 0, -seen[2], -seen[6], -seen[10], 0, seen[0] * tan * 16 / 9, seen[4] * tan * 16 / 9, seen[8] * tan * 16 / 9, 0, seen[1] * tan, seen[5] * tan, seen[9] * tan, 0, 1280, 720, 1 / 1280, 1 / 720], 16);
    const wrist = [0, 1, 2].map((i) => now.right.wrist[12 + i] - eye[i]), ahead = V.dot(wrist, f), aside = V.dot(wrist, right), below = wrist[2];
    gl.viewport(0, 0, 1280, 720); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); c.draw({ block }); const level = c.level; c.haze({ block });
    const dot = new Uint8Array(1280 * 720 * 4); gl.readPixels(0, 0, 1280, 720, gl.RGBA, gl.UNSIGNED_BYTE, dot); let lit = 0, most = 0; for (let i = 0; i < dot.length; i += 4) { if (dot[i] + dot[i + 1] + dot[i + 2] > 6) lit++; most = Math.max(most, dot[i]); }
    return { lit: lit / 921600, most, error: gl.getError(), heard, flash: now.flash, level, ahead, aside, below, cases: c.falling.list.map((o) => Carried.out(o.p)[2] - 3) };
  });
  ok(r.error === 0, "no graphics error"); ok(r.lit > 0.08 && r.lit < 0.7, `the gun stands in the picture: ${(r.lit * 100).toFixed(0)} % of it`); ok(r.most > 60, "with highlights: " + r.most); ok(r.heard.includes("shot") && r.flash?.hue[0] > 0.3, "a shot with its flash");
  ok(r.level === 0, "close up it takes the finest level"); ok(r.ahead > 0.05 && r.ahead < 0.5 && r.aside > 0 && r.aside < 0.35 && r.below < -0.05 && r.below > -0.5, `her right wrist is ${r.ahead.toFixed(2)} m ahead, ${r.aside.toFixed(2)} to the right, ${(-r.below).toFixed(2)} below her eye`);
  ok(r.cases.length === r.heard.filter((e) => e === "case out").length && r.cases.length && r.cases.every((z) => z > 0.5), "cases in the air over her floor: " + r.cases.map((z) => z.toFixed(2)));
  if (process.argv[2]) { const raw = await p.evaluate(() => document.querySelector("canvas").toDataURL("image/png")); fs.writeFileSync(process.argv[2], Buffer.from(raw.split(",")[1], "base64")); }
  ok(!errors.length, "no errors " + errors.slice(0, 4).join(" | ")); await b.close(); process.exit(bad ? 1 : 0);
})();
