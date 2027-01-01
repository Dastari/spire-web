// The site with the newest data/damage.js in it, and the lab. As long as the game does not have the changes,
// the changed scripts of damage/game stand in for its own. Nothing outside damage/ is touched.
//   node tests/serve.cjs            prints the address and stays until it is stopped
//   const { serve, open } = require("./serve.cjs")
const http = require("http"), fs = require("fs"), path = require("path");
const here = path.resolve(__dirname, ".."), root = path.resolve(here, "..");
const types = { ".js": "text/javascript", ".html": "text/html", ".json": "application/json", ".webp": "image/webp", ".svg": "image/svg+xml", ".mp3": "audio/mpeg", ".woff2": "font/woff2" };
/** Files that stand in for those of the site, or are new there. */
const merged = fs.existsSync(path.join(root, "site/js/damage.js"));
const changed = merged ? {} : Object.fromEntries(fs.readdirSync(path.join(here, "game")).map((f) => ["/site/js/" + f, path.join(here, "game", f)]));
changed["/site/js/damage.js"] = path.join(here, "data/damage.js");
changed["/site/data/hits.mp3"] = path.join(here, "sounds/hits.mp3");

/** plain: the site as it is, for a comparison. */
function serve({ port = 0, plain = false } = {}) {
  const server = http.createServer((q, r) => {
    const name = decodeURIComponent(q.url.split("?")[0]).replace(/\/$/, "/index.html"), file = path.normalize((!plain && changed[name]) || path.join(root, name));
    if (!file.startsWith(root + path.sep)) return r.writeHead(403).end();
    fs.readFile(file, (e, d) => { r.writeHead(e ? 404 : 200, { "content-type": types[path.extname(file)] || "application/octet-stream", "cache-control": "no-store" }); r.end(d); });
  });
  return new Promise((ok) => server.listen(port, "127.0.0.1", () => ok({ server, at: `http://127.0.0.1:${server.address().port}/` })));
}

/** A browser on a page of it: { page, errors, close }. */
async function open(where, { width = 1280, height = 720, before, plain, ...more } = {}) {
  const { server, at } = await serve({ plain }), { chromium } = require(process.env.PLAYWRIGHT || "playwright"), errors = [];
  const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ["--no-sandbox", "--ignore-gpu-blocklist", "--use-angle=gl-egl", "--autoplay-policy=no-user-gesture-required"] });
  const page = await browser.newPage({ viewport: { width, height }, ...more });
  page.on("pageerror", (e) => errors.push("page: " + e.message + "\n" + (e.stack || "").slice(0, 500)));
  page.on("console", (m) => { if (["error", "warning"].includes(m.type())) errors.push(m.type() + ": " + m.text().slice(0, 600)); });
  if (before) await page.addInitScript(before);
  await page.goto(at + where);
  return { page, errors, browser, close: async () => { await browser.close(); server.close(); } };
}
module.exports = { serve, open };
if (require.main === module) serve({ port: +process.argv[2] || 0 }).then(({ at }) => console.log(at + "damage/\n" + at + "site/"));
