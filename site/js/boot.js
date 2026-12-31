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
  const run = (name) =>
    new Promise((ok, fail) => {
      const s = document.createElement("script");
      s.async = false; // fetched side by side, run in order
      s.src = "js/" + name + ".js" + stamp;
      s.onload = ok;
      s.onerror = () => fail(Error("A script could not be loaded."));
      document.body.append(s);
    });
  try {
    if (!window.DecompressionStream)
      throw Error("This browser is too old for Lowtown. Please update it.");
    const programs = Promise.all(scripts.slice(0, -2).map(run)),
      index = await fetch("data/city.json" + stamp);
    if (!index.ok) throw Error("The city plans could not be loaded.");
    const plan = await index.json(),
      first = plan.first.map((k) => plan.files[k]),
      total = first.reduce((n, name) => n + plan.sizes[name], 0);
    let done = 0;
    async function fetchFile(name, urgent) {
      // The stamp changes with the content, so a file may be kept for good.
      const r = await fetch(`data/${name}?v=${plan.stamps[name]}`, { priority: urgent ? "high" : "low" });
      if (!r.ok) throw Error("Part of the city is missing: " + name);
      if (!urgent) return r.blob();
      const reader = r.body.getReader(),
        parts = [];
      for (;;) {
        const { done: end, value } = await reader.read();
        if (end) return new Blob(parts);
        parts.push(value);
        done += value.length;
        const percent = Math.min(99, Math.round((100 * done) / total));
        line.style.transform = `scaleX(${percent / 100})`;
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
