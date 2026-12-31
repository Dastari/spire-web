// What the weapon costs to draw at 1920 x 1080, shadow and light together: the
// picture with it drawn 13 times less the picture with it once, by 12. node weapons/tests/cost.js
const { chromium } = require(process.env.PLAYWRIGHT || "playwright"), url = process.env.URL_WEAPONS || "http://localhost:8932/weapons/";
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME, args: ["--no-sandbox", "--ignore-gpu-blocklist", "--use-angle=gl-egl"] }), p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  await p.goto(url); await p.waitForFunction(() => window.lab?.ready); await p.waitForTimeout(1500);
  const rows = await p.evaluate(async () => {
    const { now, gun } = lab, gl = document.querySelector("canvas").getContext("webgl2"), timer = gl.getExtension("EXT_disjoint_timer_query_webgl2"), out = {}, most = 12, soon = () => new Promise((r) => setTimeout(r, 4)); now.stop = true; now.still = true; if (!timer) return { "no timer": {} };
    const middle = async (n = 9) => { const t = []; for (let i = 0; i < n + 3; i++) { const q = gl.createQuery(); gl.beginQuery(timer.TIME_ELAPSED_EXT, q); lab.paint(); gl.endQuery(timer.TIME_ELAPSED_EXT); gl.flush(); while (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) await soon(); if (i > 2 && !gl.getParameter(timer.GPU_DISJOINT_EXT)) t.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q); } return t.sort((a, b) => a - b)[t.length >> 1]; };
    for (const view of ["turn", "hand", "eye"]) { lab.look(view); lab.step(0.6); now.still = true; for (const level of [0, 1, 2]) { now.level = level; now.times = 1; const once = await middle(); now.times = most + 1; const many = await middle(); out[`${view}, level ${level}`] = { triangles: now.tris, "weapon ms": +((many - once) / most).toFixed(3), "whole lab ms": +once.toFixed(2) }; } }
    now.level = 0; now.times = 0; const a = performance.now(); for (let i = 0; i < 4000; i++) gun.step(1 / 60); out["handling, script"] = { triangles: 0, "weapon ms": +((performance.now() - a) / 4000).toFixed(3) }; return out;
  });
  console.table(rows); await b.close();
})();
