// Opens the page in Chromium for the checks in this folder.
// PLAYWRIGHT: path of playwright-core, CHROME: a Chromium binary, URL: the page,
// PATIENCE: milliseconds a busy machine may take to show the city, 60000 without it.
// APART: draw with one picture for each program, as on Direct3D.
const { chromium } = require(process.env.PLAYWRIGHT || "playwright-core");
exports.launch = async ({ prepare, before, items, capture, ...options } = {}) => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || undefined,
    args: ["--no-sandbox", "--ignore-gpu-blocklist", "--use-angle=" + (process.env.ANGLE || "gl-egl"), "--autoplay-policy=user-gesture-required"],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, ...options }),
    errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // When the machine's own network changes the page asks again.
  page.on("console", (m) => m.type() === "error" && !m.text().includes("ERR_NETWORK_CHANGED") && errors.push(m.text()));
  if (process.env.PATIENCE) page.setDefaultNavigationTimeout(+process.env.PATIENCE);
  if (prepare) await page.addInitScript(prepare);
  if (process.env.APART) await page.addInitScript(() => { window.lab = { apart: true }; });
  // Most checks drag. A captured mouse is for those that ask for it.
  if (!capture) await page.addInitScript(() => { if (!localStorage.getItem("lowtown.settings")) localStorage.setItem("lowtown.settings", JSON.stringify({ settings: { capture: false } })); });
  // The game has next to nothing to wear yet, so some checks bring their own.
  if (items) await page.route(/\/js\/items\.js/, (route) => route.fulfill({ contentType: "text/javascript", path: __dirname + "/items.js" }));
  if (before) await before(page);
  return { browser, page, errors };
};
exports.open = async (options) => {
  const { browser, page, errors } = await exports.launch(options);
  await page.goto(process.env.URL || "http://localhost:8000/");
  await exports.entered(page);
  return { browser, page, errors };
};
/** The title is gone and the city can be seen. */
exports.entered = (page) =>
  page.waitForFunction(() => { try { return front.there || (front.trouble && "trouble: " + front.trouble); } catch { return false; } }, null, { timeout: +process.env.PATIENCE || 60000, polling: 100 })
    .then((got) => got.jsonValue()).then((said) => { if (said !== true) throw Error("The page did not start, " + said); });
/** Hands for an interface that is drawn: it is asked where things are. */
exports.hands = (page) => {
  const at = (name, role) => page.evaluate(([name, flags, role]) => {
    const n = ui.find(flags === null ? name : RegExp(name, flags), role);
    if (!n) throw Error("Not on show: " + name);
    ui.reveal(n);
// Lists glide to where they are sent. Wait until it has stood still for some frames.
    return new Promise((ok) => {
      const t = performance.now();
      let was = "", still = 0;
      requestAnimationFrame(function look() {
        const { ax, ay, w, h } = n.memo.node, now = [ax, ay, w, h].map(Math.round).join();
        still = now === was ? still + 1 : 0;
        was = now;
        if (still < 5 && performance.now() - t < 2000) return requestAnimationFrame(look);
        ok({ x: ax + w / 2, y: ay + h / 2, l: ax, t: ay, w, h });
      });
    });
  }, [name.source ?? name, name.flags ?? null, role]);
  return {
    at,
    has: (name, role) => page.evaluate(([name, role]) => !!ui.find(name, role), [name, role]),
    async click(name, role, options) {
      const p = await at(name, role);
      await page.mouse.click(p.x, p.y, options);
      await page.waitForTimeout(80);
    },
    async tap(name, role) {
      const p = await at(name, role);
      await page.touchscreen.tap(p.x, p.y);
      await page.waitForTimeout(80);
    },
    focus: () => page.evaluate(() => ui.focused && ui.name(ui.focused)),
    words: () => page.evaluate(() => ui.words()),
  };
};
let failed = 0;
exports.check = (what, ok, detail = "") => {
  if (!ok) failed++;
  console.log((ok ? "ok    " : "FAIL  ") + what + (detail === "" ? "" : "  " + detail));
};
exports.done = () => process.exit(failed ? 1 : 0);
