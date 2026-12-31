// The colours the page itself computes against measured skin.
//   node character/tests/colour.mjs
// Each measured spectrum was fitted once with the full model. This checks the
// page's own port, its table, and the 48x48x4 grid the shader reads.
import { readFileSync } from "node:fs";
globalThis.fetch = async (p) => new Response(readFileSync(p));
const { loadBiology, lab, difference, ita, SIZE, MELANIN_TOP, BLOOD_TOP } = await import("../js/biology.js");
const bio = await loadBiology(new URL("../data/biology.gz", import.meta.url).pathname);
const q = (a, p) => a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(p * a.length))], mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
let bad = 0;
for (const [name, set] of Object.entries(bio.data.check)) {
  const direct = [], grid = [], span = [];
  set.rgb.forEach((rgb, i) => {
    const [lm, lb, oxygen, eu, lc, spec] = set.P[i], melanin = Math.exp(lm), blood = Math.exp(lb), carotene = Math.exp(lc);
    const p = { melanin, blood, oxygen, eu, carotene }, want = lab(rgb), off = (c) => c.map((v) => v + spec);
    direct.push(difference(want, lab(off(bio.look(p).rgb))));
    span.push(ita(want));
    if (i % 8) return;
    const { colour } = bio.table({ eu, carotene }), [X, Y, Z] = SIZE,
      f = [Math.cbrt(melanin / MELANIN_TOP) * (X - 1), Math.cbrt(blood / BLOOD_TOP) * (Y - 1), ((oxygen - 0.1) / 0.85) * (Z - 1)].map((v, k) => Math.min(SIZE[k] - 1.001, Math.max(0, v))),
      o = [0, 0, 0];
    for (let k = 0; k < 8; k++) {
      const c = f.map((v, a) => (v | 0) + ((k >> a) & 1)), w = f.reduce((s, v, a) => s * ((k >> a) & 1 ? v - (v | 0) : 1 - v + (v | 0)), 1), at = ((c[2] * Y + c[1]) * X + c[0]) * 4;
      for (let a = 0; a < 3; a++) o[a] += w * colour[at + a];
    }
    grid.push(difference(want, lab(off(o))));
  });
  console.log(`${name}: ${direct.length} measured skins, ITA ${Math.min(...span).toFixed(0)} to ${Math.max(...span).toFixed(0)} degrees`);
  for (const [n, a] of [["computed", direct], ["from the shader's table", grid]]) {
    console.log(`  ${n}: difference dE00 mean ${mean(a).toFixed(2)}, median ${q(a, 0.5).toFixed(2)}, 95 % ${q(a, 0.95).toFixed(2)}, worst ${Math.max(...a).toFixed(2)} (${a.length})`);
    if (mean(a) > 1.2) bad++;
  }
}
process.exit(bad ? 1 : 0);
