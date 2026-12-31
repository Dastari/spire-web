// Fetch the city and start the programs that use it. The programs start at
// once and each waits only for the files it needs, so the streets appear long
// before the last texture is in. The single-file build carries the same data
// inline and skips all this.
(async () => {
  const status = document.querySelector("#status p"),
    line = document.querySelector("#status i"),
    stamp = new URL(document.currentScript.src).search;
  // The last two read the plan of the city as they start.
  const scripts = ["mesh", "shaders", "figure", "heroine", "renderer", "walker", "sound", "input", "menu", "nav", "walk"];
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
  const address = (name) => "js/" + name + ".js" + stamp,
    // Fetched side by side beforehand, so that none can fail once they run.
    ready = Promise.all(scripts.map((name) => persist(() => fetch(address(name)).then((r) => r.blob()))));
  ready.catch(() => {});
  const run = (name) =>
    new Promise((ok, fail) => {
      const s = document.createElement("script");
      s.async = false; // run in order
      s.src = address(name);
      s.onload = ok;
      s.onerror = () => fail(Error("A script could not be loaded."));
      document.body.append(s);
    });
  try {
    if (!window.DecompressionStream)
      throw Error("This browser is too old for Lowtown. Please update it.");
    const programs = ready.then(() => Promise.all(scripts.slice(0, -2).map(run)));
    programs.catch(() => {}); // reported below
    const plan = await persist(async () => {
      const r = await fetch("data/city.json" + stamp);
      return r.ok && r.json();
    });
    if (!plan) throw Error("The city plans could not be loaded.");
    const first = plan.first.map((k) => plan.files[k]),
      total = first.reduce((n, name) => n + plan.sizes[name], 0);
    let done = 0;
    async function fetchFile(name, urgent) {
      const file = await persist(() => attempt(name, urgent));
      if (!file) throw Error("Part of the city is missing: " + name);
      return file;
    }
    async function attempt(name, urgent) {
      // The stamp changes with the content, so a file may be kept for good.
      const r = await fetch(`data/${name}?v=${plan.stamps[name]}`, { priority: urgent ? "high" : "low" });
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
          const percent = Math.min(99, Math.round((100 * done) / total));
          line.style.transform = `scaleX(${percent / 100})`;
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
      district[key] = urgent[name] || later(name);
    // Failures are reported where a file is used.
    for (const file of [entered, ...surfaces.map((s) => s[1]), ...Object.values(plan.files).map((_, i) => district[Object.keys(plan.files)[i]])])
      file.catch(() => {});
    await programs;
    await Promise.all(scripts.slice(-2).map(run));
  } catch (e) {
    console.error(e);
    status.textContent = e.message;
  }
})();
