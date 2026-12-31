// Where running water goes: drops let loose on the skin walk downhill over the
// mesh, triangle by triangle, and leave a ribbon in the texture of each part.
import { dot, cross, norm, sub, add, scale } from "./gl.js";
function random(seed) {
  let a = (seed * 2654435761) >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Returns, per part (head, arms, body), vertices: uv, side, along, rank, size. */
export const traceFlows = function* (body, seed) { // in pieces: a game takes one a picture
  const { index, base, baseNormal, uv, weld, group } = body, rnd = random(seed),
    v = (i) => [base[i * 3], base[i * 3 + 1], base[i * 3 + 2]], nv = (i) => [baseNormal[i * 3], baseNormal[i * 3 + 1], baseNormal[i * 3 + 2]],
    edges = new Map(), key = (a, b) => (a < b ? a * 65536 + b : b * 65536 + a);
  for (const g of ["head", "arms", "body"])
    for (let t = group[g].first; t < group[g].first + group[g].count; t += 3)
      for (let k = 0; k < 3; k++) {
        const e = key(weld[index[t + k]], weld[index[t + ((k + 1) % 3)]]);
        edges.has(e) ? edges.get(e).push(t) : edges.set(e, [t]);
      }
  const wrist = { 1: norm(sub(body.joint("left_hand"), body.joint("left_arm"))), "-1": norm(sub(body.joint("right_hand"), body.joint("right_arm"))) },
    out = { head: [], arms: [], body: [] },
    partOf = (t) => (t < group.arms.first ? "head" : t < group.body.first ? "arms" : "body");
  function walk(t, p, rank, size, reach) {
    let along = 0, dir = null, steps = 0, sway = rnd() * 9;
    const line = [];
    while (along < reach && steps++ < 700) {
      const i = [index[t], index[t + 1], index[t + 2]], [a, b, c] = i.map(v), e1 = sub(b, a), e2 = sub(c, a), n0 = cross(e1, e2), area = dot(n0, n0), n = norm(n0),
        where = partOf(t), down = where === "arms" ? wrist[a[0] > 0 ? 1 : -1] : [0, -1, 0];
      if (where !== "arms" && n[1] < -0.72) break; // it drips off here
      let g = sub(down, scale(n, dot(down, n)));
      const steep = Math.hypot(...g);
      sway += along * 40;
      const across = cross(n, g);
      g = add(g, across, 0.34 * Math.sin(along * 190 + sway * 0.001 + rank * 60) + 0.18 * Math.sin(along * 71 + rank * 200));
      g = norm(g);
      if (dir) { const d = sub(dir, scale(n, dot(dir, n))); g = norm(add(scale(g, 0.45 + 0.4 * steep), norm(d), 0.55)); }
      // Barycentric speed along g, and the edge it meets first.
      const bary = (q) => { const d = sub(q, a), u = dot(cross(d, e2), n0) / area, w = dot(cross(e1, d), n0) / area; return [1 - u - w, u, w]; },
        l0 = bary(p), l1 = bary(add(p, g, 0.01)), rate = l1.map((x, k) => (x - l0[k]) / 0.01);
      let far = 0.004, hit = -1;
      for (let k = 0; k < 3; k++) if (rate[k] < -1e-6) { const s = Math.max(0, l0[k]) / -rate[k]; if (s < far) { far = s; hit = k; } }
      const l2 = l0.map((x, k) => Math.max(0, x + rate[k] * far)), at = (l) => [0, 1].map((k) => (uv[i[0] * 2 + k] * l[0] + uv[i[1] * 2 + k] * l[1] + uv[i[2] * 2 + k] * l[2]) / 65535),
        side = cross(n, g), uv0 = at(l0), uv1 = at(l2), ls = bary(add(p, side, 0.01)), dl = ls.map((x, k) => (x - l0[k]) / 0.01), lt = rate,
        wide = [0, 1].map((k) => (uv[i[0] * 2 + k] * dl[0] + uv[i[1] * 2 + k] * dl[1] + uv[i[2] * 2 + k] * dl[2]) / 65535),
        ahead = [0, 1].map((k) => (uv[i[0] * 2 + k] * lt[0] + uv[i[1] * 2 + k] * lt[1] + uv[i[2] * 2 + k] * lt[2]) / 65535);
      if (far > 1e-7) line.push([where, uv0, uv1, wide, ahead, along, along + far]);
      along += far;
      p = add(p, g, far);
      dir = g;
      if (hit >= 0) {
        const e = key(weld[i[(hit + 1) % 3]], weld[i[(hit + 2) % 3]]), next = (edges.get(e) || []).find((x) => x !== t);
        if (next === undefined) break;
        t = next;
        // Start a hair inside the next triangle.
        const m = [index[t], index[t + 1], index[t + 2]].map(v), mid = scale(add(add(m[0], m[1]), m[2]), 1 / 3);
        p = add(p, sub(mid, p), 0.004);
      }
    }
    if (along < 0.012) return;
    for (const [where, a, b, w, f, s0, s1] of line) {
      const end = Math.min(1, (along - s0) / 0.012) , r0 = size * (0.72 + 0.28 * Math.min(1, s0 / 0.01)) * Math.max(0.25, end), e = size * 0.6, o = out[where],
        q = (p_, sgn, s, push) => o.push(p_[0] + w[0] * sgn * r0 + f[0] * push, p_[1] + w[1] * sgn * r0 + f[1] * push, sgn, s, rank, r0);
      q(a, -1, s0, -e); q(a, 1, s0, -e); q(b, -1, s1, e);
      q(b, -1, s1, e); q(a, 1, s0, -e); q(b, 1, s1, e);
    }
  }
  // Springs: along the brow and temples, the scalp line, the nose, the neck and
  // chest, the shoulders and down the arms.
  const spots = [], tri = (t) => { const i = [index[t], index[t + 1], index[t + 2]], p = i.map(v), n = norm(add(add(nv(i[0]), nv(i[1])), nv(i[2]))), c = scale(add(add(p[0], p[1]), p[2]), 1 / 3), a = Math.hypot(...cross(sub(p[1], p[0]), sub(p[2], p[0]))) / 2; return { t, p, n, c, a, where: partOf(t) }; };
  yield; const cut = [];
  let total = 0;
  for (const g of ["head", "arms", "body"])
    for (let t = group[g].first; t < group[g].first + group[g].count; t += 3) {
      const q = tri(t), [x, y, z] = q.c, front = q.n[2];
      let w = 0;
      if (g === "head") w = y > 1.655 && y < 1.70 && z > 0.02 ? 9 : y > 1.61 && Math.abs(x) > 0.045 && z > 0.02 ? 2.4 : y < 1.53 && y > 1.44 ? 1.6 : z > 0.1 && y > 1.6 ? 0.8 : 0.25;
      else if (g === "arms") w = 0.65;
      else w = y > 1.3 ? 1.1 : y < 0.9 ? 0.28 : 0.35;
      if (q.n[1] < -0.5) w = 0;
      total += w * q.a;
      cut.push([total, q]);
    }
  yield; const drops = 230;
  for (let k = 0; k < drops; k++) {
    if (k % 12 === 11) yield;
    const r = rnd() * total;
    let lo = 0, hi = cut.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; cut[m][0] < r ? (lo = m + 1) : (hi = m); }
    const q = cut[lo][1];
    let u = rnd(), w = rnd();
    if (u + w > 1) { u = 1 - u; w = 1 - w; }
    const p = add(add(q.p[0], sub(q.p[1], q.p[0]), u), sub(q.p[2], q.p[0]), w);
    walk(q.t, p, (k + 0.5) / drops, 0.00055 + 0.0007 * rnd() ** 2, q.where === "head" ? 0.05 + 0.16 * rnd() : 0.08 + 0.3 * rnd());
  }
  return Object.fromEntries(Object.entries(out).map(([k, l]) => [k, new Float32Array(l)]));
}
