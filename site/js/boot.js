// Fetch the city, then start the programs that use it. The single-file build
// carries the same data inline and skips the downloads.
(async () => {
  const status = document.getElementById("status");
  const scripts = ["shaders", "renderer", "nav", "walk"];
  try {
    if (!window.DecompressionStream)
      throw Error("This browser is too old for Lowtown. Please update it.");
    const index = await fetch("data/city.json");
    if (!index.ok) throw Error("The city plans could not be loaded.");
    const plan = await index.json();
    const names = Object.values(plan.files).concat(plan.surfaces.map((s) => s[1]));
    const total = plan.bytes;
    let done = 0;
    const files = {};
    await Promise.all(
      names.map(async (name) => {
        const r = await fetch("data/" + name);
        if (!r.ok) throw Error("Part of the city is missing: " + name);
        const reader = r.body.getReader(),
          parts = [];
        for (;;) {
          const { done: end, value } = await reader.read();
          if (end) break;
          parts.push(value);
          done += value.length;
          status.textContent =
            "Entering Lowtown " + Math.min(99, Math.round((100 * done) / total)) + "%";
        }
        files[name] = new Blob(parts);
      }),
    );
    window.surfaces = plan.surfaces.map(([p, name]) => [p, files[name]]);
    window.district = plan.district;
    for (const [key, name] of Object.entries(plan.files))
      window.district[key] = files[name];
    for (const name of scripts)
      await new Promise((ok, fail) => {
        const s = document.createElement("script");
        s.src = "js/" + name + ".js";
        s.onload = ok;
        s.onerror = () => fail(Error("A script could not be loaded."));
        document.body.append(s);
      });
  } catch (e) {
    console.error(e);
    status.textContent = e.message;
  }
})();
