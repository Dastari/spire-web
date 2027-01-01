// How much graphics memory the page takes, by what it is and who made it.
// node tests/memory.cjs [phone|desk]   both without a name. Counts what is asked for; a card may round up.
const { launch, entered, check, done } = require("./browser.cjs");
const MOST = { phone: 440, desk: 1320 }; // MB once everything is there
const count = () => {
  const G = WebGL2RenderingContext, P = G.prototype;
  const wide = new Map([[16, ["RGBA32F", "RGBA32UI", "RGBA32I"]], [8, ["RGBA16F", "RGBA16I", "RGBA16UI", "RG32F", "RGB16F"]], [2, ["RG8", "R16F", "R16I", "R16UI", "DEPTH_COMPONENT16"]], [1, ["R8", "R8UI", "LUMINANCE", "ALPHA"]]].flatMap(([n, names]) => names.map((k) => [G[k], n])));
  const bytes = (format) => wide.get(format) || 4;
  const live = new Map(), bound = new Map(), indices = new Map(), sum = (window.graphics = { now: 0, most: 0, live });
  let unit = 0, vao = null;
  const maker = () => Error().stack.split("\n").slice(4, 10).map((l) => (l.match(/at (?:async )?(?:new )?([\w.$]+) .*?(\w+\.js)/) || []).slice(1).join(" in ")).find(Boolean) || "";
  const put = (o, size, what) => {
    if (!o) return;
    sum.now += size - (live.get(o)?.size || 0);
    live.set(o, { size, what, maker: maker() });
    sum.most = Math.max(sum.most, sum.now);
  };
  const drop = (o) => (sum.now -= live.get(o)?.size || 0, live.delete(o));
  const before = (name, f) => {
    const was = P[name];
    P[name] = function (...a) {
      f(...a);
      return was.apply(this, a);
    };
  };
  const cube = (t) => t >= G.TEXTURE_CUBE_MAP_POSITIVE_X && t <= G.TEXTURE_CUBE_MAP_NEGATIVE_Z, at = (t) => bound.get(unit + ":" + (cube(t) ? G.TEXTURE_CUBE_MAP : t));
  const steps = (size, levels) => (levels > 1 ? (size * 4) / 3 : size);
  before("activeTexture", (u) => (unit = u));
  before("bindTexture", (t, o) => bound.set(unit + ":" + t, o));
  before("bindRenderbuffer", (t, o) => bound.set("r", o));
  before("bindVertexArray", (o) => (vao = o));
  before("bindBuffer", (t, o) => (t === G.ELEMENT_ARRAY_BUFFER ? indices.set(vao, o) : bound.set("b" + t, o)));
  before("bufferData", (t, d) => put(t === G.ELEMENT_ARRAY_BUFFER ? indices.get(vao) : bound.get("b" + t), typeof d === "number" ? d : d?.byteLength || 0, "numbers"));
  before("texStorage2D", (t, l, f, w, h) => put(at(t), steps(w * h * bytes(f) * (t === G.TEXTURE_CUBE_MAP ? 6 : 1), l), `${w} x ${h}`));
  before("texStorage3D", (t, l, f, w, h, d) => put(at(t), steps(w * h * d * bytes(f), l), `${w} x ${h} x ${d}`));
  before("texImage2D", (t, l, f, ...a) => {
    if (l) return;
    const [w, h] = a.length > 4 ? a : [a.at(-1).width, a.at(-1).height];
    put(at(t), w * h * bytes(f) * (cube(t) ? 6 : 1), `${w} x ${h}`);
    if (live.has(at(t))) live.get(at(t)).image = true;
  });
  before("generateMipmap", (t) => {
    const e = live.get(at(t));
    if (!e?.image) return; // texStorage has counted them
    put(at(t), (e.size * 4) / 3, e.what);
  });
  before("renderbufferStorage", (t, f, w, h) => put(bound.get("r"), w * h * bytes(f), `${w} x ${h}`));
  before("renderbufferStorageMultisample", (t, n, f, w, h) => put(bound.get("r"), w * h * bytes(f) * Math.max(1, n), `${w} x ${h}, ${n} times`));
  for (const name of ["deleteTexture", "deleteBuffer", "deleteRenderbuffer"]) before(name, drop);
};
(async () => {
  for (const kind of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(MOST)) {
    const { browser, page } = await launch({
      prepare: count,
      ...(kind === "phone" ? { viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true } : { viewport: { width: 1440, height: 900 } }),
    });
    await page.goto(process.env.URL || "http://localhost:8000/");
    await entered(page);
    await page.evaluate(() => drawing.whole);
    if (kind !== "phone") await page.waitForFunction(() => drawing.prepared, null, { timeout: 180000, polling: 200 });
    // What was needed only to make her finer goes back a while later. Measured when nothing has moved much for six seconds.
    await page.waitForFunction(() => {
      const g = graphics, t = performance.now();
      if (!(Math.abs(g.now - g.was) < 8 << 20)) (g.was = g.now), (g.since = t);
      return t - g.since > 6000;
    }, null, { timeout: 90000, polling: 250 });
    const { now, most, all } = await page.evaluate(() => {
      const kinds = {};
      for (const { size, what, maker } of graphics.live.values()) {
        const k = (kinds[`${what}  ${maker}`] ||= [0, 0]);
        k[0] += size;
        k[1]++;
      }
      return { now: graphics.now, most: graphics.most, all: Object.entries(kinds).sort((a, b) => b[1][0] - a[1][0]).slice(0, 24) };
    });
    const mb = (n) => (n / 1048576).toFixed(0).padStart(5);
    for (const [name, [size, n]] of all) console.log(`${mb(size)} MB  ${String(n).padStart(3)}  ${name}`);
    check(`${kind}: no more than ${MOST[kind]} MB of graphics memory`, now / 1048576 < MOST[kind], `${mb(now).trim()}, at most ${mb(most).trim()} on the way`);
    await browser.close();
  }
  done();
})().catch((e) => (console.error(e), process.exit(1)));
