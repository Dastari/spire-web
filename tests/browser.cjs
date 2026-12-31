// Opens the page in Chromium for the checks in this folder.
// PLAYWRIGHT: path of playwright-core, CHROME: a Chromium binary, URL: the page.
const { chromium } = require(process.env.PLAYWRIGHT || "playwright-core");
exports.open = async ({ prepare, before, ...options } = {}) => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || undefined,
    args: ["--no-sandbox", "--ignore-gpu-blocklist", "--use-angle=" + (process.env.ANGLE || "gl-egl"), "--autoplay-policy=user-gesture-required"],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, ...options }),
    errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  if (prepare) await page.addInitScript(prepare);
  if (before) await before(page);
  await page.goto(process.env.URL || "http://localhost:8000/");
  await page.waitForFunction(() => window.district && document.getElementById("status").hidden, null, { timeout: 60000, polling: 100 });
  return { browser, page, errors };
};
let failed = 0;
exports.check = (what, ok, detail = "") => {
  if (!ok) failed++;
  console.log((ok ? "ok    " : "FAIL  ") + what + (detail === "" ? "" : "  " + detail));
};
exports.done = () => process.exit(failed ? 1 : 0);
