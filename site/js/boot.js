// Fetch the city and start the programs that use it. The programs start at
// once and each waits only for the files it needs, so the streets appear long
// before the last texture is in. The single-file build carries the same data
// inline and skips all this.
(async () => {
  const stamp = new URL(document.currentScript.src).search;
  // The first eight draw the title. The last two read the plan of the city as they start.
  const scripts = ["ui/theme", "ui/cursor", "ui/icons", "ui/paint", "ui/layout", "ui/ui", "ui/kit", "js/front", "js/mesh", "js/shaders", "js/figure", "js/skeleton", "js/heroine", "js/sable", "js/weapons", "js/damage", "js/renderer", "js/walker", "js/arms", "js/stage", "js/lantern", "js/showcase", "js/sound", "js/input", "js/menu", "js/items", "js/character", "js/ammo", "js/capture", "js/recorder", "js/nav", "js/walk"];
  // How much memory there is for pictures. 0: a computer. 1: a telephone, with pictures of half the
  // width. 2: neither was enough. A page that dies for want of memory never says goodbye, so the
  // next one in this tab knows. After three within ten minutes it says so and stops.
  const deaths = (() => {
    const note = (to) => {
      try {
        const now = JSON.parse(sessionStorage.getItem("spire.runs")) || { open: false, died: [] };
        if (to) sessionStorage.setItem("spire.runs", JSON.stringify({ ...now, ...to(now) }));
        return now;
      } catch {
        return { open: false, died: [] };
      }
    };
    const { open, died } = note(),
      recent = [...died, ...(open ? [Date.now()] : [])].filter((t) => Date.now() - t < 600000),
      alive = () => note(() => ({ open: document.visibilityState === "visible" }));
    note(() => ({ open: true, died: recent.length > 2 ? [] : recent }));
    let lost = false;
    alive();
    addEventListener("visibilitychange", () => lost || alive());
    addEventListener("pagehide", () => lost || note(() => ({ open: false })));
    /** The graphics card has dropped everything. Start anew, which counts as a death. */
    window.restart = () => {
      lost = true;
      note(() => ({ open: true }));
      location.reload();
    };
    return recent.length;
  })();
  window.lean = Math.min(2, (matchMedia("(pointer: coarse)").matches ? 1 : 0) + deaths);
  /** Try again for some fifteen seconds when the connection drops. */
  async function persist(get) {
    for (let pause = 500; ; pause *= 2) {
      try {
        return await get();
      } catch (e) {
        if (pause > 8000) throw e;
        await new Promise((ok) => setTimeout(ok, pause));
      }
    }
  }
  // Fetched side by side and run in order from what came, so none can fail once they start.
  const address = (name) => name + ".js" + stamp,
    fetched = scripts.map((name, i) =>
      persist(async () => {
        const r = await fetch(address(name), { priority: i < 8 ? "high" : "auto" });
        return r.ok && `${await r.text()}\n//# sourceURL=${new URL(address(name), location.href)}`;
      }));
  for (const f of fetched) f.catch(() => {});
  async function run(from, to) {
    const codes = await Promise.all(fetched.slice(from, to));
    if (codes.includes(false)) throw Error("A script could not be loaded.");
    for (const code of codes) {
      const s = document.createElement("script");
      s.text = code;
      document.body.append(s);
    }
  }
  /** Without the title there is still the bare canvas for a few words. */
  function plain(words) {
    const canvas = document.querySelector("canvas"),
      ink = canvas.getContext("2d");
    canvas.width = innerWidth * devicePixelRatio;
    canvas.height = innerHeight * devicePixelRatio;
    ink.scale(devicePixelRatio, devicePixelRatio);
    ink.fillStyle = "#e9e0cb";
    ink.textAlign = "center";
    ink.font = "400 16px sans-serif";
    ink.fillText(words, innerWidth / 2, innerHeight / 2);
  }
  try {
    if (!window.DecompressionStream)
      throw Error("This browser is too old for this game. Please update it.");
    const title = run(0, 8);
    if (deaths > 2) await title;
    if (deaths > 2) throw Error("There is too little graphics memory for the game here. Closing other tabs may help.");
    const programs = title.then(() => run(8, -2));
    programs.catch(() => {}); // reported below
    const plan = await persist(async () => {
      const r = await fetch("data/city.json" + stamp);
      return r.ok && r.json();
    });
    if (!plan) throw Error("The city plans could not be loaded.");
    const smaller = (name) => (lean ? plan.small?.[name] : null),
      first = plan.first.map((k) => plan.files[k]),
      total = first.reduce((n, name) => n + (smaller(name)?.[0] ?? plan.sizes[name]), 0);
    let done = 0;
    async function fetchFile(name, urgent) {
      const file = await persist(() => attempt(name, urgent));
      if (!file) throw Error("Part of the city is missing: " + name);
      return file;
    }
    async function attempt(name, urgent) {
      // The stamp changes with the content, so a file may be kept for good.
      const less = smaller(name),
        r = await fetch(less ? `data/small/${name}?v=${less[1]}` : `data/${name}?v=${plan.stamps[name]}`, { priority: urgent ? "high" : "low" });
      if (!r.ok) return null;
      if (!urgent) return r.blob();
      const reader = r.body.getReader(),
        parts = [];
      let got = 0;
      try {
        for (;;) {
          const { done: end, value } = await reader.read();
          if (end) return new Blob(parts);
          parts.push(value);
          got += value.length;
          done += value.length;
          title.then(() => front.step("files", done / total), () => {});
        }
      } catch (e) {
        done -= got;
        throw e;
      }
    }
    const urgent = Object.fromEntries(first.map((name) => [name, fetchFile(name, true)])),
      entered = Promise.all(Object.values(urgent)),
      // The others wait their turn, so they never slow the first picture down.
      later = (name) => entered.then(() => fetchFile(name, false));
    window.surfaces = plan.surfaces.map(([look, name]) => [look, later(name)]);
    window.district = plan.district;
    for (const [key, name] of Object.entries(plan.files))
      district[key] = urgent[name] || (lean && key === "heading" ? null : later(name));
    // Failures are reported where a file is used.
    for (const file of [entered, ...surfaces.map((s) => s[1]), ...Object.keys(plan.files).map((key) => district[key])])
      file?.catch(() => {});
    await programs;
    await run(-2);
  } catch (e) {
    console.error(e);
    const words = e.message;
    typeof front === "undefined" ? plain(words) : front.ready.then(() => front.fail(words));
  }
})();
