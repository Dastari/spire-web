// The lab in a browser: every control, no errors, nothing but the canvas on the
// page, and what a picture costs.
// PLAYWRIGHT and CHROME say where they are. URL=http://localhost:8932/weapons/
const { chromium } = require(process.env.PLAYWRIGHT || "playwright"), url = process.env.URL_WEAPONS || "http://localhost:8932/weapons/";
let bad = 0; const ok = (yes, what) => { console.log((yes ? "  ok  " : "FAIL  ") + what); if (!yes) bad++; };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME, args: ["--no-sandbox", "--ignore-gpu-blocklist", "--use-angle=gl-egl"] });
  const size = (w, h) => b.newPage({ viewport: { width: w, height: h } }), errors = [];
  const open = async (w, h) => { const p = await size(w, h); const files = new Set(); p.on("console", (m) => ["error", "warning"].includes(m.type()) && errors.push(m.text().slice(0, 200))); p.on("pageerror", (e) => errors.push(String(e).slice(0, 200))); p.on("response", (r) => { const m = /weapons\/(data\/.+)$/.exec(r.url()); if (m) files.add(m[1]); }); await p.goto(url); await p.waitForFunction(() => window.lab?.ready, null, { timeout: 60000 }); await p.waitForTimeout(400); p.bytes = () => [...files].reduce((n, f) => n + require("fs").statSync(require("path").join(__dirname, "..", f)).size, 0); return p; };
  await Promise.all([(async () => {
    const p = await open(1440, 810);
    const seen = await p.evaluate(() => [...document.body.querySelectorAll("*")].filter((e) => !["CANVAS", "SCRIPT"].includes(e.tagName)).filter((e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.opacity !== "0" && s.visibility !== "hidden" && !s.clipPath.includes("50%"); }).map((e) => e.tagName));
    ok(!seen.length, "nothing on the page but the canvas " + seen); ok(await p.evaluate(() => lab.gun.hold) === "one", "starts in one hand");
    const press = async (name) => { const at = await p.evaluate((n) => { const c = ui.find(n); return c && !c.p.disabled ? [c.ax + c.w / 2, c.ay + c.h / 2] : null; }, name); if (!at) return ok(false, "no control " + name); await p.mouse.click(...at); await p.waitForTimeout(40); };
    const state = () => p.evaluate(() => ({ view: lab.now.view, clip: lab.gun.clip?.name, hold: lab.gun.hold, aim: lab.gun.aim, pace: lab.gun.pace, size: lab.gun.size, mood: lab.now.mood, level: lab.now.level, speed: lab.now.speed, rounds: lab.gun.rounds, setting: lab.gun.setting }));
    const rest = () => p.waitForFunction(() => !lab.gun.clip && !lab.gun.cycle && !lab.gun.down, null, { timeout: 9000 });
    for (const [name, key, value] of [["Hand", "view", "hand"], ["Eye", "view", "eye"], ["Ammunition", "view", "ammo"], ["Turntable", "view", "turn"], ["Two hands", "hold", "two"], ["One hand", "hold", "one"], ["Raised", "aim", true], ["Low", "aim", false], ["Walk", "pace", 1], ["Run", "pace", 2], ["Stand", "pace", 0], ["Neutral", "mood", "neutral"], ["Noir", "mood", "noir"], ["¼", "speed", 0.25]]) { await press(name); const s = await state(); ok(s[key] === value, `${name}: ${key} ${s[key]}`); }
    await p.evaluate(() => (lab.now.speed = 1)); await press("Hand");
    for (const [name, clip] of [["Reload", "reload"], ["Reload from empty", "reload empty"], ["Cock", "cock"], ["Check magazine", "check"], ["Selector", "selector"], ["Stock", "stock out"], ["Stock", "stock in"], ["Inspect", "inspect"], ["Holster", "holster"], ["Draw", "draw"], ["Dry click", "dry"]]) { await press(name); const s = await state(); ok(s.clip === clip, `${name} plays ${s.clip}`); await p.evaluate(() => lab.step(6)); await rest(); }
    await p.evaluate(() => { lab.gun.rounds = 20; lab.gun.chamber = "round"; lab.gun.locked = false; }); await press("Sustained fire"); await p.waitForTimeout(1600); await rest(); const left = (await state()).rounds; ok(left < 8 && left >= 0, "sustained fire leaves " + left); await press("Single shot"); await p.waitForTimeout(500); ok((await state()).rounds === left - 1 || left === 0, "a single shot takes one");
    const words = await p.evaluate(() => ui.words()); ok(!/\b(the|with|your|you)\b/i.test(words), "names and numbers only");
    await p.waitForTimeout(1200); ok(p.bytes() < 3.2e6, `download ${(p.bytes() / 1e6).toFixed(2)} MB`); await p.close();
  })(), (async () => {
    const p = await open(390, 844); for (const n of ["Moves", "Settings"]) { const at = await p.evaluate((n) => { const c = ui.find(n); return [c.ax + c.w / 2, c.ay + c.h / 2]; }, n); await p.mouse.click(...at); await p.waitForTimeout(350); ok(await p.evaluate((n) => lab.now.panel === n.toLowerCase(), n), n + " opens on a phone"); await p.keyboard.press("Escape"); await p.waitForTimeout(350); } await p.close();
  })()]);
  ok(!errors.length, "no errors " + errors.slice(0, 4).join(" | ")); await b.close(); process.exit(bad ? 1 : 0);
})();
