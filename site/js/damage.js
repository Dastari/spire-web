// What shots do to the city: marks, crates and barrels, lamps. Put together by
// damage/pipeline/pack.py from damage/js, so change it there and not here.
"use strict";
const DAMAGE = (() => {
// Vectors, turns and small tools. The world has z up, in metres.
const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  mad: (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
  mix: (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  unit: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  /** Some direction across a unit vector. */
  side: (n) => V.unit(Math.abs(n[2]) < 0.7 ? [n[1], -n[0], 0] : [0, n[2], -n[1]]),
  /** What is left of a vector along a surface. */
  flat: (v, n) => V.mad(v, n, -V.dot(v, n)),
};
/** Turns as [x, y, z, w]. */
const Q = {
  one: () => [0, 0, 0, 1],
  axis: (a, r) => { const s = Math.sin(r / 2); return [a[0] * s, a[1] * s, a[2] * s, Math.cos(r / 2)]; },
  mul: (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]],
  back: (q) => [-q[0], -q[1], -q[2], q[3]],
  unit: (q) => { const l = Math.hypot(...q) || 1; return q.map((v) => v / l); },
  turn: (q, v) => { const [x, y, z, w] = q, a = 2 * (y * v[2] - z * v[1]), b = 2 * (z * v[0] - x * v[2]), c = 2 * (x * v[1] - y * v[0]); return [v[0] + w * a + y * c - z * b, v[1] + w * b + z * a - x * c, v[2] + w * c + x * b - y * a]; },
  /** From three unit vectors at right angles. */
  frame: (x, y, z) => { const t = x[0] + y[1] + z[2]; if (t > 0) { const s = Math.sqrt(t + 1) * 2; return [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4]; } if (x[0] > y[1] && x[0] > z[2]) { const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2; return [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]; } if (y[1] > z[2]) { const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2; return [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s]; } const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2; return [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s]; },
};
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k, smooth = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); };
/** Chance that can be repeated: the same seed gives the same numbers. */
class Chance {
  constructor(seed = 1) { this.seed(seed); }
  seed(n) { this.s = (n * 2654435761) >>> 0 || 1; return this; }
  one() { let s = (this.s = (this.s + 0x6d2b79f5) >>> 0); s = Math.imul(s ^ (s >>> 15), s | 1); s ^= s + Math.imul(s ^ (s >>> 7), s | 61); return ((s ^ (s >>> 14)) >>> 0) / 4294967296; }
  in(a, b) { return a + (b - a) * this.one(); }
  pick(list) { return list[Math.floor(this.one() * list.length)]; }
  /** Anywhere in a ball. */
  ball(r = 1) { for (;;) { const v = [this.in(-1, 1), this.in(-1, 1), this.in(-1, 1)]; if (V.dot(v, v) <= 1) return V.mul(v, r); } }
}
// The city's own faces, as a bullet and a falling board meet them. The game keeps
// every face as seven texels (see site/js/mesh.js). Here they are sorted into
// small cells, block by block, the first time something comes near.
const FACE = 7 * 4, ROW = 585, WIDTH = 4096 * 4, CX = 7.85, CY = 11.55;
const LAYER = ["iron", "paving", "brick", "render", "timber", "tin", "canvas", "pane", "sign", "print", "chrome", "ashlar", "flagstone", "relief", "plate", "setts", "foliage", "rooms", "furniture", "grime", "banner"];
const WINDOWS = 40;

class City {
  /** `c`: what the renderer lends, see patches/renderer.patch. */
  constructor(c) {
    this.data = c.data; this.units = c.units; this.blocks = c.batches; this.stamp = new Uint32Array(c.count); this.turn = 0;
    this.still = this.blocks.filter((b) => b.kind < 3); this.gone = new Set();
  }
  place(f) { return Math.floor(f / ROW) * WIDTH + (f % ROW) * FACE; }
  /** A face as [corner, edge u, edge v, warp], in metres. */
  shape(f) { const d = this.data, o = this.place(f), s = 1 / this.units; return [[d[o] * s + CX, d[o + 1] * s + CY, d[o + 2] * s], [d[o + 4] * s, d[o + 5] * s, d[o + 6] * s], [d[o + 8] * s, d[o + 9] * s, d[o + 10] * s], [d[o + 12] * s, d[o + 13] * s, d[o + 14] * s]]; }
  /** What it is made of and how it is painted. */
  look(f) { const d = this.data, o = this.place(f), a = d[o + 3], b = d[o + 7], c = d[o + 11]; return { layer: a & 63, bent: !!(a & 64), style: (a >> 8) & 255, tint: [b & 255, (b >> 8) & 255, c & 255], glow: ((c >> 8) & 255) / 16, uv: [d[o + 20] / 256, d[o + 21] / 256, d[o + 22] / 256, d[o + 23] / 256], house: d[o + 15] & 0xffff }; }
  normal(f) { const [, u, v] = this.shape(f); return V.unit(V.cross(u, v)); }
  /** All faces of a block, the coarse ones and the fine. */
  *of(b) { for (const [from, n] of b.ranges[0]) for (let f = from / 6, e = f + n / 6; f < e; f++) yield f; }

  /** The cells of a block: made once, about a millisecond for a common one. */
  cells(b) {
    if (b.cells) return b.cells;
    const faces = [...this.of(b)], n = faces.length, lo = [b.x - b.ex, b.y - b.ey, b.z - b.ez], size = [2 * b.ex, 2 * b.ey, 2 * b.ez],
      wide = clamp(Math.cbrt((size[0] * size[1] * size[2] * 5) / Math.max(1, n)), 0.35, 3), dim = size.map((s) => Math.max(1, Math.min(64, Math.ceil(s / wide)))), step = size.map((s, i) => s / dim[i]);
    const box = new Uint8Array(n * 6), d = this.data, s = 1 / this.units, count = new Uint32Array(dim[0] * dim[1] * dim[2] + 1);
    for (let i = 0; i < n; i++) {
      const o = this.place(faces[i]);
      for (let k = 0; k < 3; k++) {
        const a = d[o + k], u = d[o + 4 + k], v = d[o + 8 + k], w = d[o + 12 + k], off = (k ? (k === 1 ? CY : 0) : CX) - lo[k];
        box[i * 6 + k] = clamp(Math.floor((s * (a + Math.min(0, u, v, u + v + w)) + off - 0.004) / step[k]), 0, dim[k] - 1);
        box[i * 6 + 3 + k] = clamp(Math.floor((s * (a + Math.max(0, u, v, u + v + w)) + off + 0.004) / step[k]), 0, dim[k] - 1);
      }
    }
    const each = (i, f) => { const o = i * 6; for (let z = box[o + 2]; z <= box[o + 5]; z++) for (let y = box[o + 1]; y <= box[o + 4]; y++) for (let x = box[o]; x <= box[o + 3]; x++) f((z * dim[1] + y) * dim[0] + x); };
    for (let i = 0; i < n; i++) each(i, (c) => count[c + 1]++);
    for (let c = 1; c < count.length; c++) count[c] += count[c - 1];
    const list = new Uint32Array(count[count.length - 1]), next = count.slice();
    for (let i = 0; i < n; i++) each(i, (c) => (list[next[c]++] = faces[i]));
    return (b.cells = { lo, dim, step, from: count, list });
  }
  /** Make cells ahead of time round a spot, one block a call. True when all are there. */
  ready(at, far) {
    for (const b of this.still) if (!b.cells && Math.abs(b.x - at[0]) < b.ex + far && Math.abs(b.y - at[1]) < b.ey + far && Math.abs(b.z - at[2]) < b.ez + far) { this.cells(b); return false; }
    return true;
  }
  /** Where a line meets a face, as [distance, s, t], or null. The two halves are those the picture has. */
  meet(f, p, w, both) {
    const d = this.data, o = this.place(f), s = 1 / this.units, ax = d[o] * s + CX - p[0], ay = d[o + 1] * s + CY - p[1], az = d[o + 2] * s - p[2],
      ux = d[o + 4] * s, uy = d[o + 5] * s, uz = d[o + 6] * s, vx = d[o + 8] * s, vy = d[o + 9] * s, vz = d[o + 10] * s, cx = ux + vx + d[o + 12] * s, cy = uy + vy + d[o + 13] * s, cz = uz + vz + d[o + 14] * s;
    for (let half = 0; half < 2; half++) {
      const ex = half ? cx : ux, ey = half ? cy : uy, ez = half ? cz : uz, gx = half ? vx : cx, gy = half ? vy : cy, gz = half ? vz : cz;
      const nx = ey * gz - ez * gy, ny = ez * gx - ex * gz, nz = ex * gy - ey * gx, det = nx * w[0] + ny * w[1] + nz * w[2];
      if (both ? Math.abs(det) < 1e-12 : det > -1e-12) continue;
      const t = (nx * ax + ny * ay + nz * az) / det;
      if (t < 1e-4) continue;
      const qx = w[0] * t - ax, qy = w[1] * t - ay, qz = w[2] * t - az, i = 1 / (nx * nx + ny * ny + nz * nz),
        m = ((qy * gz - qz * gy) * nx + (qz * gx - qx * gz) * ny + (qx * gy - qy * gx) * nz) * i, n = ((ey * qz - ez * qy) * nx + (ez * qx - ex * qz) * ny + (ex * qy - ey * qx) * nz) * i;
      if (m < -1e-6 || n < -1e-6 || m + n > 1 + 1e-6) continue;
      return half ? [t, m, m + n, nx, ny, nz] : [t, m + n, n, nx, ny, nz];
    }
    return null;
  }
  /** The first face in the way of a line: { face, far, at, normal, s, t } or null. `skip(face)` lets some through. */
  trace(from, way, far = 60, skip = null) {
    const inv = way.map((v) => 1 / (Math.abs(v) < 1e-9 ? 1e-9 : v)), row = [];
    for (const b of this.still) {
      const ax = (b.x - b.ex - from[0]) * inv[0], bx = (b.x + b.ex - from[0]) * inv[0], ay = (b.y - b.ey - from[1]) * inv[1], by = (b.y + b.ey - from[1]) * inv[1], az = (b.z - b.ez - from[2]) * inv[2], bz = (b.z + b.ez - from[2]) * inv[2],
        near = Math.max(0, Math.min(ax, bx), Math.min(ay, by), Math.min(az, bz)), out = Math.min(far, Math.max(ax, bx), Math.max(ay, by), Math.max(az, bz));
      if (near <= out) row.push([near, out, b]);
    }
    row.sort((a, b) => a[0] - b[0]);
    let best = null, end = far; const turn = ++this.turn;
    for (const [near, out, b] of row) {
      if (near > end) break;
      const { lo, dim, step, from: start, list } = this.cells(b), at = [0, 0, 0], go = [0, 0, 0], next = [0, 0, 0], per = [0, 0, 0];
      for (let k = 0; k < 3; k++) {
        const p = from[k] + way[k] * near - lo[k];
        at[k] = clamp(Math.floor(p / step[k]), 0, dim[k] - 1); go[k] = way[k] > 0 ? 1 : -1; per[k] = Math.abs(step[k] * inv[k]);
        next[k] = (lo[k] + (at[k] + (way[k] > 0 ? 1 : 0)) * step[k] - from[k]) * inv[k];
      }
      for (let entry = near; entry <= Math.min(out, end); ) {
        const c = (at[2] * dim[1] + at[1]) * dim[0] + at[0];
        for (let i = start[c]; i < start[c + 1]; i++) {
          const f = list[i];
          if (this.stamp[f] === turn) continue;
          this.stamp[f] = turn;
          if (this.gone.has(f)) continue;
          const layer = this.data[this.place(f) + 3] & 63;
          if (layer === 16) continue; // leaves
          const m = this.meet(f, from, way, layer === 6);
          if (m && m[0] < end && !(skip && skip(f))) { end = m[0]; best = [f, m]; }
        }
        const k = next[0] < next[1] ? (next[0] < next[2] ? 0 : 2) : next[1] < next[2] ? 1 : 2;
        entry = next[k]; next[k] += per[k]; at[k] += go[k];
        if (at[k] < 0 || at[k] >= dim[k]) break;
      }
    }
    if (!best) return null;
    const [face, m] = best, n = V.unit([m[3], m[4], m[5]]);
    return { face, far: m[0], at: V.mad(from, way, m[0]), normal: V.dot(n, way) > 0 ? V.mul(n, -1) : n, s: m[1], t: m[2] };
  }
  /** Every face that comes into a box. */
  near(lo, hi) {
    const turn = ++this.turn, out = [];
    for (const b of this.still) {
      if (b.x - b.ex > hi[0] || b.x + b.ex < lo[0] || b.y - b.ey > hi[1] || b.y + b.ey < lo[1] || b.z - b.ez > hi[2] || b.z + b.ez < lo[2]) continue;
      const g = this.cells(b), a = [0, 1, 2].map((k) => clamp(Math.floor((lo[k] - g.lo[k]) / g.step[k]), 0, g.dim[k] - 1)), e = [0, 1, 2].map((k) => clamp(Math.floor((hi[k] - g.lo[k]) / g.step[k]), 0, g.dim[k] - 1));
      for (let z = a[2]; z <= e[2]; z++) for (let y = a[1]; y <= e[1]; y++) for (let x = a[0]; x <= e[0]; x++) {
        const c = (z * g.dim[1] + y) * g.dim[0] + x;
        for (let i = g.from[c]; i < g.from[c + 1]; i++) {
          const f = g.list[i];
          if (this.stamp[f] === turn) continue;
          this.stamp[f] = turn;
          if (this.gone.has(f)) continue;
          const [p, u, v, w] = this.shape(f);
          let inside = true;
          for (let k = 0; k < 3 && inside; k++) inside = p[k] + Math.min(0, u[k], v[k], u[k] + v[k] + w[k]) <= hi[k] && p[k] + Math.max(0, u[k], v[k], u[k] + v[k] + w[k]) >= lo[k];
          if (inside) out.push(f);
        }
      }
    }
    return out;
  }
}

// ---- what a spot is made of
const hex = (t) => (t[0] << 16) | (t[1] << 8) | t[2];
/** The openings of a facade, as windowFragment has them: brick, plaster, stone, tin or glass. */
function facade(city, f, s, t) {
  const { style, uv, tint } = city.look(f), [, U, W] = city.shape(f), kind = style & 7, masonry = (style >> 3) & 3, fr = (v) => v - Math.floor(v),
    B = V.len(U) / uv[2], H = V.len(W) / uv[3], x0 = uv[0] + s * uv[2], y0 = uv[1] + (1 - t) * uv[3], x = (fr(x0) - 0.5) * B, y = (1 - fr(y0)) * H;
  let half, sill, head, deep = 0.2, arch = 0, px = x;
  if (kind === 0) { half = Math.min(0.6, B * 0.3); sill = H * 0.24; head = H * 0.8; }
  else if (kind === 1) { half = B * 0.41; sill = H * 0.24; head = H * 0.78; }
  else if (kind === 2) { half = B * 0.43; sill = H * 0.22; head = H * 0.84; }
  else if (kind === 3) { half = B * 0.46; sill = H * 0.1; head = H * 0.86; }
  else if (kind === 4) { half = B * 0.34; sill = H * 0.17; head = H * 0.9; arch = 1; }
  else if (kind === 5) { half = B * 0.27; sill = H * 0.05; head = H * 0.94; deep = 0.3; }
  else if (kind === 6) { px = x - (x < 0 ? -1 : 1) * B * 0.235; half = B * 0.165; sill = H * 0.23; head = H * 0.79; }
  else { half = B * 0.5; sill = 0; head = H; deep = 0.045; }
  const ax = Math.abs(px);
  let side = Math.min(half - ax, Math.min(y - sill, head - y));
  if (arch && y > head - half) side = Math.min(side, half - Math.hypot(ax, y - head + half));
  if (kind === 7 || side > 0) return { on: side < 0.055 && kind !== 7 ? "wood" : "glass", deep, pane: [Math.floor(x0), Math.floor(y0)], half, sill, head, x: px, y, middle: x - px, tint };
  const under = sill - y, over = y - head;
  if (style & 32 && under > 0.16 && under < sill - 0.1 && ax < half) return { on: "iron" };
  if ((under > -0.01 && under < 0.13 && ax < half + 0.1) || (over > -0.01 && over < 0.2 && ax < half + 0.12 && masonry !== 3)) return { on: "stone" };
  return { on: ["brick", "stone", "plaster", "tin"][masonry] };
}
/** What lies in the open crates of the arcade. Nothing else in the city has these colours. */
const FRUIT_TINTS = new Set([0xa93f1f, 0xa86d24, 0x6d763a, 0x9c2e18]);
/** The name of a material: what marks, chips and sounds go by. */
function material(city, f, normal, s = 0.5, t = 0.5) {
  const { layer, tint, glow } = city.look(f), h = hex(tint);
  if (layer === WINDOWS) return facade(city, f, s, t);
  const [, u, v] = city.shape(f), name = LAYER[layer] || "ashlar";
  switch (name) {
    case "paving": case "ashlar": case "flagstone": case "setts": return { on: "stone" };
    case "brick": return { on: "brick" };
    // The same mix serves for walls and for cast steps.
    case "render": return FRUIT_TINTS.has(h) ? { on: "fruit" } : { on: Math.abs(normal[2]) > 0.7 || Math.min(V.len(u), V.len(v)) < 0.35 ? "stone" : "plaster" };
    case "timber": return { on: "wood" };
    case "tin": return { on: "tin" };
    case "canvas": case "banner": return { on: "cloth" };
    case "pane": return { on: "glass", lamp: glow > 0 };
    case "sign": return { on: "enamel" };
    case "print": return { on: "paper" };
    case "chrome": return { on: "chrome" };
    case "relief": return { on: "iron" };
    case "plate": return { on: "iron", bare: true };
  }
  if (h === 0x91603b || h === 0x5c4031) return { on: "wood" };
  if (h === 0xaa733b) return { on: "brass" };
  const most = Math.max(...tint), least = Math.min(...tint);
  return most - least > 0.22 * most ? { on: "painted" } : { on: "iron" };
}
// The pictures of the marks. The graphics card makes them once, a few a frame,
// so nothing has to be fetched. One tile covers a mark from edge to edge.
//   r height, 1 for the full depth of the mark, below the wall negative
//   g how far fresh material shows   b dust, soot, or how paint has gone
//   a above 0: lead and scorch, below 0: a crack
// `size` is half the width in metres, `deep` metres for r = 1, `lip` how far r goes above the wall.
const SCARS = {
  stone: { row: 0, size: 0.082, deep: 0.017, lip: 0 },
  brick: { row: 1, size: 0.09, deep: 0.022, lip: 0 },
  plaster: { row: 2, size: 0.15, deep: 0.013, lip: 0.05 },
  wood: { row: 3, size: 0.085, deep: 0.019, lip: 0.35, grain: true },
  woodout: { row: 4, size: 0.11, deep: 0.022, lip: 0.7, grain: true },
  iron: { row: 5, size: 0.055, deep: 0.005, lip: 0.45 },
  tin: { row: 6, size: 0.075, deep: 0.017, lip: 0.05 },
  brass: { row: 7, size: 0.045, deep: 0.005, lip: 0.4 },
  glass: { row: 8, size: 0.17, deep: 0.003, lip: 0 },
  cloth: { row: 9, size: 0.045, deep: 0.007, lip: 0.4, grain: true },
  enamel: { row: 10, size: 0.075, deep: 0.007, lip: 0.05 },
  paper: { row: 11, size: 0.07, deep: 0.005, lip: 0.5 },
  stonegroove: { row: 12, size: 0.13, deep: 0.013, lip: 0, along: true },
  irongroove: { row: 13, size: 0.12, deep: 0.004, lip: 0.5, along: true },
  woodgroove: { row: 14, size: 0.13, deep: 0.013, lip: 0.4, grain: true },
  painted: { row: 15, size: 0.075, deep: 0.007, lip: 0.2 },
};
const SCAR_ROWS = 16, SCAR_KINDS = 3; // pictures of each

const scarMaker = `
in vec2 uv;
uniform float seed;
uniform int none; // always 0: a loop up to 5+none is not written out five times, and the program is built in a third of the time
out vec4 pixel;
float h1(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 h2(vec2 p){return vec2(h1(p),h1(p+31.7));}
float vn(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h1(i),h1(i+vec2(1,0)),u.x),mix(h1(i+vec2(0,1)),h1(i+1.),u.x),u.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<5+none;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.3;a*=.5;}return s;}
/** Broken ground: flat facets that meet in edges. x height, y how near an edge. */
vec2 facets(vec2 p){
    vec2 i=floor(p),f=fract(p);float a=9.,b=9.;vec2 at=vec2(0),id=vec2(0);
    for(int y=-1;y<2+none;y++)for(int x=-1;x<2+none;x++){vec2 o=vec2(x,y),c=o+h2(i+o)*.9-f;float d=dot(c,c);if(d<a){b=a;a=d;at=c;id=i+o;}else b=min(b,d);}
    return vec2(dot(at,h2(id+5.)-.5)*1.5+h1(id+9.)*.5-.25,sqrt(b)-sqrt(a));
}
/** Noise that runs round the middle without a seam. */
float turn(vec2 p,float k,float s){return fbm(normalize(p+1e-5)*k+s);}
/** Hairlines from \`from\` outwards. */
float hairs(vec2 p,float n,float from,float to,float wide){
    float r=length(p),best=0.;
    for(float i=0.;i<n;i++){
        float a=(i+.8*h1(vec2(i,seed)))/n*6.2832,end=mix(from,to,.25+.75*h1(vec2(i,seed+3.)));
        vec2 d=vec2(cos(a),sin(a)),q=vec2(dot(p,d),dot(p,vec2(-d.y,d.x)));
        q.y+=(vn(vec2(q.x*7.+i*9.,seed))-.5)*.16*q.x+(vn(vec2(q.x*31.+i*5.,seed+2.))-.5)*.022;
        float w=wide*(1.-smoothstep(from,end,q.x)*.75);
        best=max(best,smoothstep(w,w*.35,abs(q.y))*step(0.,q.x)*smoothstep(end,end*.86,r));
    }
    return best;
}
vec4 crater(vec2 p,float size,float rough,float cells,float lines){
    vec2 f=facets(p*cells+seed*7.),g=facets(p*cells*2.6+seed*3.),e=facets(p*cells*6.+seed);
    // The edge breaks along the facets, so it is made of straight pieces.
    float r=length(p),rc=size*(.72+.55*turn(p,.8,seed*3.1))+size*(.34*f.x+.13*g.x)*rough,d=clamp(1.-r/rc,0.,1.);
    float inside=smoothstep(rc+.004,rc-.012,r),fine=.6*f.x+.32*g.x+.12*e.x;
    float h=-inside*clamp(.2+.8*pow(d,.8)+rough*.42*fine*(1.-.6*d*d)+.06*(fbm(p*40.)-.5),.06,.93);
    // Shallow flakes beside it, on one side or two.
    float rl=rc*(1.+.75*smoothstep(.5,.72,turn(p,1.7,seed*5.7+4.)))+size*.2*g.x,fl=smoothstep(rl+.003,rl-.012,r)*(1.-inside);
    h-=fl*clamp(.1+.3*g.x+.1*f.x+.05*(fbm(p*34.)-.5),.03,.2);
    float pit=smoothstep(.078,.03,r+.02*(vn(p*30.)-.5));
    h=mix(h,-.96,pit*.8);
    float c=hairs(p,lines,rc*.9,.97,.0085)*(1.-inside);
    h-=c*.14;
    float ray=fbm(vec2(atan(p.y,p.x)*3.2+seed,r*1.6)),halo=exp(-pow(r/.44,2.))*(.35+1.1*ray)+.2*exp(-r*2.4)*fbm(p*5.+seed);
    halo*=smoothstep(1.,.72,r);
    return vec4(h,max(inside*clamp(.8+.5*fine,.5,1.),fl*(.45+.3*g.x)),halo,max(pit*.8,.55*smoothstep(size*.7,.05,r)*fbm(p*24.))-c);
}
/** Strands of wood along y: which one, and how far along it one is. */
vec4 splinters(vec2 p,float w,float len,float raise,float hole){
    float wander=(vn(vec2(p.y*3.,seed))-.5)*.05,x=p.x+wander,r=length(p*vec2(1.,.86)+.014*(vn(p*34.+seed)-.5));
    float n=30.,id=floor(x*n+.4*vn(vec2(p.y*5.,seed+8.))),k=h1(vec2(id,seed)),k2=h1(vec2(id,seed+4.)),mid=fract(x*n+.4*vn(vec2(p.y*5.,seed+8.)))-.5;
    float fall=exp(-pow(abs(x)/w,2.2)),L=len*(.18+.95*k)*fall,side=p.y>0.?1.:.72+.3*k2,a=abs(p.y)/max(L*side,.001);
    float fibre=fbm(vec2(x*88.,p.y*4.+seed*3.))+.35*vn(vec2(x*210.,p.y*9.)),tip=smoothstep(1.,.93-.1*k2,a+.1*(fibre-.6));
    float torn=tip*smoothstep(.02,.09,fall);
    float h=-torn*((.1+.34*k*fall+.16*(fibre-.5))*mix(1.,.35,clamp(a,0.,1.))+.07*(1.-4.*mid*mid)*-1.);
    // Some stay on at one end and stand up.
    float up=step(.6,k2)*smoothstep(.0,.25,fall)*(1.-torn),ramp=smoothstep(1.5,1.,a)*step(1.,a);
    h+=raise*(up*ramp*(.4+.6*k)*(1.-3.2*mid*mid)+.35*step(.72,h1(vec2(id,seed+7.)))*torn*smoothstep(.3,.95,a)*(1.-3.2*mid*mid));
    float split=abs(x+.012*(vn(vec2(p.y*11.,seed+1.))-.5)),line=smoothstep(.0085,.002,split)*smoothstep(.98,.5,abs(p.y)*(1.+.4*h1(vec2(seed,step(0.,p.y)))));
    h-=line*.35;
    float through=smoothstep(hole,hole*.8,r),crush=smoothstep(hole*2.3,hole,r);
    h=mix(h-crush*.22,-1.,through);
    return vec4(h,max(torn,up*ramp*.75),clamp(.5*fibre,0.,1.)*smoothstep(1.,.6,length(p)),max(through,crush*.42)-line*.6*(1.-torn));
}
vec4 groove(vec2 p,float w,float rough){
    // Along x: shallow where the bullet came, deepest past the middle, torn off at the end.
    vec2 f=facets(vec2(p.x*7.,p.y*15.)+seed*5.),g=facets(vec2(p.x*17.,p.y*30.)+seed*2.);
    float t=p.x*.5+.5+rough*.035*g.x,run=smoothstep(.2,.62,t)*smoothstep(.86,.8,t);
    float wide=w*(.22+.8*run)*(.8+.4*vn(vec2(p.x*4.,seed)))*step(.2,t)*step(t,.86)+rough*w*(.55*f.x+.3*g.x)*run;
    float y=p.y+.03*(vn(vec2(p.x*2.5,seed))-.5),s=abs(y)/max(wide,.002),in_=smoothstep(1.06,.94,s)*step(.002,wide);
    return vec4(-in_*run*clamp(1.-pow(min(s,1.),2.4)+rough*(.4*f.x+.22*g.x),.04,1.),in_*clamp(.55+run+rough*.4*f.x,0.,1.),run,s);
}
void main(){
    vec2 p=uv*2.-1.;
    float r=length(p),a=atan(p.y,p.x);
    vec4 o=vec4(0.);
    const int k=ROW; // one program for each kind: all of them in one took the driver a second
    if(k==0)o=crater(p,.33,1.,5.,5.);
    else if(k==1){o=crater(p,.36,1.3,4.4,3.);o.r-=o.g*.12*step(.62,vn(p*13.+seed))*vn(p*27.);}
    else if(k==2){
        // The coat comes off in one jagged piece and bares what carries it.
        float rc=.2+.44*turn(p,1.1,seed*2.3)+.12*(facets(p*3.4+seed).x),e=rc-r+.035*(fbm(p*15.+seed)-.5),off=smoothstep(-.004,.012,e);
        float lift=smoothstep(-.09,-.005,e)*(1.-off),hole=smoothstep(.055,.03,r+.02*(vn(p*40.)-.5)),cone=smoothstep(.17,.03,r);
        vec4 c=vec4(0.);float line=hairs(p,6.,rc*.8,.98,.0075)*(1.-off);
        float inner=.08*smoothstep(.12,.02,e)*step(.0,e);
        o=vec4(mix(lift*.05*vn(p*5.+seed),-.62+inner*2.-.1*(fbm(p*26.)-.5)-.34*cone,off)-line*.25,off,exp(-pow(r/.55,2.))*(.4+.9*fbm(vec2(a*3.+seed,r*2.)))*smoothstep(1.,.75,r),hole-line);
    }
    else if(k==3)o=splinters(p,.1,.62,.3,.062);
    else if(k==4)o=splinters(p,.17,.9,.75,.085);
    else if(k==5){
        // Thick iron: a small cup with a rolled lip, bare round it, lead thrown out in rays.
        float q=r*(1.+.16*(turn(p,2.,seed)-.5)),cup=1.-smoothstep(0.,.17,q),lip=exp(-pow((q-.2)/.036,2.)),bare=smoothstep(.02,-.03,q-.3-.3*(turn(p,3.4,seed*2.)-.42)-.12*(fbm(p*14.)-.5));
        float ray=pow(fbm(vec2(a*7.+seed*3.,r*1.3)),2.)*smoothstep(.75,.2,r);
        o=vec4(-cup*(.95-.25*cup)+lip*(.3+.25*turn(p,5.,seed))*smoothstep(1.,.2,r)-bare*.035,max(bare,min(1.,ray*1.9)),exp(-pow(r/.5,2.))*(.5+.8*fbm(p*6.+seed))*smoothstep(1.,.7,r),.8*smoothstep(.17,.02,r)*fbm(p*30.));
    }
    else if(k==6||k==15){
        // Sheet: it gives way in a wide dent, the paint cracks off, and the middle tears open.
        bool thin=k==6;
        float q=r*(1.+.2*(turn(p,1.4,seed)-.5)),dent=exp(-pow(q/(thin?.33:.25),2.)),hr=thin?.082+.03*(turn(p,3.,seed*4.)-.5):0.,hole=thin?smoothstep(hr+.006,hr-.006,r):0.;
        float petal=thin?exp(-pow((r-hr-.014)/.018,2.))*(.4+.6*step(.5,fract(a*.955+seed))):0.;
        vec2 f=facets(p*8.+seed);
        float edge=.2+.34*turn(p,2.6,seed*1.7)+.1*f.x,off=smoothstep(.012,-.012,r-edge)+smoothstep(.62,.7,h1(floor(p*9.+f.xx*2.+seed)))*smoothstep(edge+.16,edge+.05,r)*smoothstep(.1,.16,f.y);
        off=min(off,1.);
        float line=smoothstep(.035,.01,f.y)*smoothstep(edge+.3,edge+.02,r)*(1.-off)*.8;
        float cup=thin?0.:1.-smoothstep(0.,.1,r);
        o=vec4(mix(-dent*(thin?.62:.7)-petal*.16-off*(thin?.02:.05)-line*.03-cup*.3+(thin?0.:.14*exp(-pow((r-.125)/.025,2.))),-1.,hole),off,exp(-pow(r/.42,2.))*(.55+.7*fbm(p*7.+seed))*smoothstep(1.,.7,r),max(hole,.5*smoothstep(.24,.08,r)*fbm(p*21.+seed))-line);
    }
    else if(k==7){
        float q=r*(1.+.1*(turn(p,1.6,seed)-.5)),cup=1.-smoothstep(0.,.3,q),lip=exp(-pow((q-.33)/.055,2.));
        o=vec4(-cup*(1.-.2*cup)+lip*.3+.03*sin(q*70.)*exp(-pow((q-.42)/.1,2.)),smoothstep(.42,.3,q+.06*(fbm(p*12.)-.5)),.5*exp(-pow(r/.5,2.))*smoothstep(1.,.7,r)*fbm(p*8.+seed),.7*smoothstep(.16,.02,r)*fbm(p*28.));
    }
    else if(k==8){
        // Glass: rays from the hole, rings between them, and every piece leans its own way.
        float n=11.+floor(4.*h1(vec2(seed,1.))),best=9.,near=9.,w=0.,id=0.;
        for(float i=0.;i<15.;i++){if(i>=n)break;
            float b=(i+.62*h1(vec2(i,seed)))/n*6.2832,end=.45+.62*h1(vec2(i,seed+5.));vec2 d=vec2(cos(b),sin(b)),q=vec2(dot(p,d),dot(p,vec2(-d.y,d.x)));
            q.y+=(vn(vec2(q.x*5.+i*7.,seed))-.5)*.13*q.x;
            if(q.x>0.){float e=abs(q.y)+max(0.,r-end)*3.;if(e<best)best=e;}
            float da=mod(a-b+6.2832,6.2832);if(da<near){near=da;id=i;}
        }
        float ring=9.,band=0.;
        for(int i=0;i<4;i++){float R=(.13+.2*float(i))*(.85+.3*h1(vec2(id*3.+float(i),seed+2.)));if(r>R)band+=1.;if(h1(vec2(id,seed+float(i)*2.))>.3+.12*float(i))ring=min(ring,abs(r-R*(1.+.1*near)));}
        float crack=max(clamp(1.-best/.024,0.,1.),clamp(1.-ring/.022,0.,1.)*step(r,.86)),hole=smoothstep(.042,.03,r+.012*(vn(p*50.)-.5)),crush=smoothstep(.13,.045,r)*(.5+.7*fbm(p*36.+seed));
        o=vec4(-hole,h1(vec2(id,band+seed))*smoothstep(.95,.7,r),max(crush,0.),hole-crack*smoothstep(1.,.85,r));
    }
    else if(k==9){
        vec2 g=p*13.+vec2(vn(p*3.+seed),vn(p*3.-seed));
        float thread=.5+.5*sin(g.x*6.2832)*sin(g.y*6.2832),hr=.13+.09*turn(p,2.3,seed*2.),fray=hr+.17*pow(h1(vec2(floor(a*9.5+seed),seed)),3.),strand=smoothstep(.35,.1,abs(fract(a*9.5+seed)-.5));
        float hole=smoothstep(hr+.012,hr-.012,r)*(1.-strand*step(r,hr)*step(hr*.55,r)*step(.55,h1(vec2(floor(a*9.5+seed),seed+1.))));
        float fold=sin(a*7.+3.*turn(p,1.,seed))*smoothstep(.75,.2,r)*smoothstep(.1,.3,r);
        o=vec4(mix(.16*fold-.3*smoothstep(.4,.12,r)+.12*(thread-.5)*smoothstep(.8,.3,r)+.4*smoothstep(fray,hr,r)*strand,-1.,hole),smoothstep(fray+.03,hr,r),smoothstep(.55,.1,r)*fbm(p*6.),hole+.35*smoothstep(.3,.12,r));
    }
    else if(k==10){
        // Enamel leaves in shells: white ground, then bare steel.
        vec2 f=facets(p*4.+seed*3.);float rc=.2+.42*turn(p,1.5,seed*2.)+.09*f.x+.03*(fbm(p*18.)-.5),chip=smoothstep(.006,-.006,r-rc),bare=smoothstep(.01,-.01,r-rc*(.3+.75*turn(p,2.2,seed+4.))-.03*f.x),line=hairs(p,7.,rc*.9,.96,.007)*(1.-chip);
        float shell=.5+.5*sin((r-rc)*95.+3.*turn(p,2.,seed)),dent=exp(-pow(r/.3,2.)),hole=smoothstep(.07,.05,r);
        o=vec4(mix(-dent*.6-chip*(.12+.05*shell*(1.-bare))-bare*.08-line*.05,-1.,hole),chip*.5+bare*.5,exp(-pow(r/.45,2.))*.6*fbm(p*7.+seed)*smoothstep(1.,.7,r),max(hole,.4*smoothstep(.2,.06,r))-line);
    }
    else if(k==11){
        float n=5.+floor(3.*h1(vec2(seed,2.))),f=abs(fract(a/6.2832*n+seed)-.5)*2.,rc=.15+.38*pow(f,2.2)*(.5+h1(vec2(floor(a/6.2832*n+seed+.5),seed)))+.05*(fbm(p*16.)-.5),off=smoothstep(.008,-.008,r-rc),curl=smoothstep(rc+.16,rc+.01,r)*(1.-off);
        o=vec4(mix(curl*curl*.5*(1.-f*.6),-.7-.3*smoothstep(.1,.05,r),off),off,smoothstep(rc+.05,rc+.012,r)*(1.-off),.9*smoothstep(.1,.05,r)+.25*smoothstep(.5,.1,r)*fbm(p*9.));
    }
    else if(k==12){
        vec4 g=groove(p,.085,1.),c=crater((p-vec2(.4,0.))*1.5,.3,1.1,5.,2.);
        o=vec4(min(g.x*.85,c.r*.6),max(g.y,c.g),max(exp(-pow(p.y/.2,2.))*smoothstep(-.6,.4,p.x)*smoothstep(1.,.72,r)*(.4+.8*fbm(vec2(p.x*4.,p.y*14.)+seed)),0.),.65*g.y*g.z*smoothstep(.7,.0,g.w)-max(-c.a,0.));
    }
    else if(k==13){
        vec4 g=groove(p,.06,.12);float lip=exp(-pow((g.w-1.15)/.22,2.))*g.z,scratch=vn(vec2(p.x*5.,p.y*130.+seed));
        o=vec4(g.x*.9+lip*.3+g.y*.08*(scratch-.5),max(g.y,.75*smoothstep(2.4,1.3,g.w)*g.z*smoothstep(.4,.6,fbm(p*15.+seed))),exp(-pow(p.y/.16,2.))*smoothstep(-.8,.3,p.x)*smoothstep(1.,.7,r)*fbm(vec2(p.x*3.,p.y*18.)),.35*g.y*scratch);
    }
    else{
        // Across or along, the wood tears in strands that follow its grain, which lies along y.
        vec4 g=groove(p.yx*vec2(-1.,1.),.05,.3),w=splinters(p*vec2(1.,1.15)+vec2(0.,.12),.075,.75,.5,.0001);
        o=vec4(min(w.r,g.x*.9),max(w.g,g.y),w.b,max(w.a,.5*g.y*g.z));
    }
    o*=vec4(vec3(smoothstep(1.,.93,r)),smoothstep(1.,.9,r));
    pixel=o;
}`;

/** What reads them, for every shader that draws a surface with marks on it. */
const SCAR_GLSL = `
uniform highp sampler2DArray scars;
int markCount=0;
vec2 markAt[8];mat2 markBy[8];vec4 markIs[8]; // which picture, depth in metres, strength, row
float markBase[8]; // how high the wall itself is where the shot went in
float markLod=0.;
/** Height over the plain surface, in metres, of all marks at a spot d metres along it. */
float marked(vec2 d,float h){
    float up=0.;
    for(int i=0;i<markCount;i++){
        vec2 u=markAt[i]+markBy[i]*d;
        if(dot(u,u)>=1.)continue;
        float s=textureLod(scars,vec3(u*.5+.5,markIs[i].x),markLod).r*markIs[i].y*markIs[i].z;
        // A crater is cut from where the shot went in, whatever the wall's own relief does there.
        if(s<0.)h=mix(h+s,min(h+s*.3,markBase[i]+s),smoothstep(0.,.14,-s/markIs[i].y));else up=max(up,s);
    }
    return h+up;
}
/** Down a hole that goes right through. */
bool pierced(vec2 d){
    for(int i=0;i<markCount;i++){
        vec2 u=markAt[i]+markBy[i]*d;
        if(dot(u,u)<1.&&markIs[i].z>.5&&textureLod(scars,vec3(u*.5+.5,markIs[i].x),0.).r<-.985)return true;
    }
    return false;
}
/** Paints what the marks have done. \`clean\` is the surface without its dirt, \`fibre\` noise from its own picture. */
void repaint(vec2 d,float wetness,vec3 clean,float fibre,vec3 under,inout vec3 base,inout float rough,inout float metal){
    float grey=dot(clean,vec3(.3,.55,.15)),broken=0.,low=0.;
    // Where one shot has broken the ground, another leaves neither dust nor cracks.
    for(int i=0;i<markCount;i++){vec2 u=markAt[i]+markBy[i]*d;if(dot(u,u)>=1.)continue;vec4 s=textureLod(scars,vec3(u*.5+.5,markIs[i].x),markLod);if(s.g*markIs[i].z>broken)broken=s.g*markIs[i].z;low=min(low,s.r);}
    for(int i=0;i<markCount;i++){
        vec2 u=markAt[i]+markBy[i]*d;
        if(dot(u,u)>=1.)continue;
        vec4 s=textureLod(scars,vec3(u*.5+.5,markIs[i].x),markLod)*vec4(1.,vec3(markIs[i].z));
        int row=int(markIs[i].w+.5);
        float fresh=clamp(s.g,0.,1.),halo=clamp(s.b,0.,1.),lead=max(s.a,0.),line=max(-s.a,0.),grain=.72+.56*fibre;
        halo*=1.-broken*(1.-fresh);line*=1.-.9*broken;
        if(row==8)line=smoothstep(.62,1.,line)*(.12+.95*fresh*fresh);
        if(row==0||row==12){
            vec3 c=mix(vec3(grey),clean,.55)*1.1+vec3(.05,.048,.044);
            base=mix(base,c*.8,halo*.55*(1.-.8*wetness));rough=mix(rough,.94,max(fresh,halo*.7*(1.-wetness)));
            base=mix(base,c*grain*(1.+.5*s.r),fresh);
            base=mix(base,vec3(.075,.076,.08),lead*.8);metal=mix(metal,.5,lead*.6);rough=mix(rough,.5,lead);
        }else if(row==1){
            vec3 c=vec3(.31,.082,.036)*grain*(.85+.4*fibre)*(1.+.45*s.r)+vec3(.09,.05,.03)*step(.8,fibre);
            base=mix(base,vec3(.24,.115,.075),halo*.5*(1.-.8*wetness));
            base=mix(base,c,fresh);rough=mix(rough,.95,max(fresh,halo*.6));
            base=mix(base,vec3(.08,.074,.072),lead*.75);
        }else if(row==2){
            base=mix(base,vec3(.50,.47,.42),halo*.42*(1.-.8*wetness));
            // The broken edge of the coat is white, the ground behind it is not.
            float edge=smoothstep(-.56,-.3,low);
            base=mix(base,mix(under,vec3(.56,.53,.47),edge),fresh);rough=mix(rough,.93,max(fresh,halo*.6));
            base=mix(base,vec3(.012),lead);
        }else if(row==3||row==4||row==14){
            vec3 c=vec3(.56,.335,.155)*(.5+.95*s.b/max(.001,.5+.5*s.b));
            base=mix(base,c*(.8+.4*fibre),fresh);rough=mix(rough,.8,fresh);
            base*=1.-.93*lead;
        }else if(row==5||row==13||row==15||row==6||row==10){
            vec3 steel=vec3(.46,.445,.42)*(.5+.75*fibre)*(1.-.35*smoothstep(.25,.0,length(u)));
            float soot=halo*(row==10?.35:.75);
            base*=1.-.72*soot;rough=mix(rough,.8,soot*.6);
            if(row==10){float ground=smoothstep(.0,.35,fresh)*(1.-smoothstep(.55,.8,fresh));base=mix(base,vec3(.6,.58,.53),ground);fresh=smoothstep(.6,.95,fresh);steel=vec3(.2,.185,.17);metal=mix(metal,0.,ground);}
            base=mix(base,steel,fresh);metal=mix(metal,.96,fresh);rough=mix(rough,.3+.25*(1.-fibre),fresh);
            // Lead, and burnt edges.
            base=mix(base,vec3(.09,.088,.086),lead*.7);rough=mix(rough,.55,lead);
        }else if(row==7){
            vec3 c=clamp(clean*1.9+.03,0.,.95);
            base=mix(base,c,fresh);metal=mix(metal,1.,fresh);rough=mix(rough,.17+.12*(1.-fibre),fresh);base*=1.-.45*halo;
            base=mix(base,vec3(.12,.115,.11),lead*.7);
        }else if(row==8){
            base=mix(base,vec3(.62,.66,.64),max(halo*.9,line*.8));rough=mix(rough,.7,max(halo,line));metal*=1.-max(halo,line);base*=1.-lead;
        }else if(row==9){
            base=mix(base,clean*1.7+.02,fresh*.7);base*=1.-.35*halo;base*=1.-.95*lead;
        }else if(row==11){
            base=mix(base,vec3(.52,.49,.42),halo);base=mix(base,under,fresh);base*=1.-.93*lead;rough=mix(rough,.9,fresh);
        }
        base*=1.-.72*line*(row==8?0.:1.);
    }
}
/** The way the light comes, from the lamps that can be told apart and from the rest as it was baked. */
vec2 leaning(vec3 p,vec3 N,vec3 T,vec3 B,float light,vec2 tilt){
    vec3 sum=vec3(0.);float known=0.;
    for(int k=0;k<SLOTS+none;k++){
        if(lampAt[k].w<=0.)continue;
        vec3 at=lampAt[k].xyz;
        float D=dot(lampHue[k],vec3(.25,.6,.15))*falls(p-at,N,lampAt[k].w)*(1.+KEY);
        if(D<light*.04)continue;
        D*=reaches(k,lift(p,N,at)-at,.02);
        vec3 l=normalize(at-p);sum+=vec3(dot(l,T),dot(l,B),dot(l,N))*D;known+=D;
    }
    float rest=max(0.,light-known);
    sum+=vec3(tilt,sqrt(max(0.,1.-dot(tilt,tilt))))*rest;
    return sum.xy/max(known+rest,1e-5);
}
`;

/** Compiles one program after another with a pause for the picture in between. Resolves to { use, u }.
 * Some drivers link in the same thread that draws, and answer nothing meanwhile: not even COMPLETION_STATUS
 * tells the truth there. A fence behind the link is passed when it is really done, and asking for it never waits. */
class Shaders {
  /** together: nobody looks at the picture yet, so all are started at once. */
  constructor(gl, together = false) { this.gl = gl; this.together = together; this.quick = gl.getExtension("KHR_parallel_shader_compile"); this.turn = Promise.resolve(); }
  make(...a) { if (this.together) return this.one(...a); const made = this.turn.then(() => this.one(...a)); this.turn = made.then(() => this.pause(50), () => {}); return made; }
  pause(ms) { return new Promise((ok) => setTimeout(ok, ms)); }
  /** Programs that were started before anything else was there: each waits here until `one` asks for it. */
  static early = new Map();
  static link(gl, vs, fs, defines) {
    const p = gl.createProgram(), parts = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([type, text]) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, "#version 300 es\nprecision highp float;\nprecision highp int;\n" + defines + text); gl.compileShader(s); gl.attachShader(p, s);
      return s;
    });
    gl.linkProgram(p);
    return [p, parts];
  }
  async one(vs, fs, defines = "") {
    const gl = this.gl, key = defines + vs + fs, started = Shaders.early.get(key), [p, parts] = started || Shaders.link(gl, vs, fs, defines);
    Shaders.early.delete(key);
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
    for (let i = 0; i < 1000 && !gl.isContextLost() && gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED; i++) await this.pause(12);
    gl.deleteSync(fence);
    if (this.quick) for (let i = 0; i < 2000 && !gl.isContextLost() && !gl.getProgramParameter(p, this.quick.COMPLETION_STATUS_KHR); i++) await this.pause(12);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(parts.map((s) => gl.getShaderInfoLog(s)).join("\n") + gl.getProgramInfoLog(p));
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n.replace("[0]", "")] = gl.getUniformLocation(p, n); }
    const block = gl.getUniformBlockIndex(p, "View");
    if (block !== gl.INVALID_INDEX) gl.uniformBlockBinding(p, block, 0);
    gl.useProgram(p);
    if (u.faces) gl.uniform1i(u.faces, 12);
    return { p, u, use: () => (gl.useProgram(p), u) };
  }
}
const screenful = `
out vec2 uv;
void main(){uv=vec2(gl_VertexID==1?2.:0.,gl_VertexID==2?2.:0.);gl_Position=vec4(uv*2.-1.,0.,1.);}`;

/** Makes the pictures. `size` points across, `a few` layers a call until done. */
class ScarBook {
  constructor(gl, size) {
    this.gl = gl; this.size = size; this.left = SCAR_ROWS * SCAR_KINDS;
    this.sheet = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.sheet);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1 + Math.log2(size), gl.RGBA16F, size, size, this.left);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v);
    this.buffer = gl.createFramebuffer(); this.blank = gl.createVertexArray();
  }
  static layer(row, kind) { return row * SCAR_KINDS + kind; }
  async start(shaders) { this.programs = await Promise.all(Array.from({ length: SCAR_ROWS }, (_, i) => shaders.make(screenful, scarMaker, `#define ROW ${i}\n`))); }
  /** Leaves the framebuffer, program and vertex array changed. */
  some(n) {
    if (!this.left || !this.programs) return !this.left;
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.buffer); gl.viewport(0, 0, this.size, this.size); gl.bindVertexArray(this.blank);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    while (n-- && this.left) {
      const layer = --this.left, row = Math.floor(layer / SCAR_KINDS), made = this.programs[row], u = made.use();
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, this.sheet, 0, layer);
      gl.uniform1f(u.seed, 1.37 + layer * 0.731);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (layer % SCAR_KINDS === 0) gl.deleteProgram(made.p);
    }
    if (!this.left) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.sheet); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); }
    return !this.left;
  }
}
// Marks on the city. A mark is no picture laid over a wall: the very faces it
// touches are drawn once more, by the city's own shader, with the mark carved into
// their relief. So it lies in the wall, ends where the wall ends, has the wall's
// light, wet and dirt, and cannot float or flicker. Only the spot itself is drawn.
const CARVE = `
${SCAR_GLSL}
uniform highp sampler2D marks;
uniform int mark;
uniform float scarSize;
vec2 spotAt,spotTile;float spotLayer,spotDeep,spotLod,markDeep=0.,markLip=0.,markNear=0.;
/** Which marks lie here. False: none, or another one draws this spot. */
bool gather(vec3 p,vec3 T,vec3 B,vec2 behind,float px){
    for(int i=-1;i<16;i++){
        int j=i<0?mark:int(texelFetch(marks,ivec2(4+i/4,mark),0)[i%4]);
        if(j<0||markCount>7)break;
        vec4 c=texelFetch(marks,ivec2(0,j),0),X=texelFetch(marks,ivec2(1,j),0),Y=texelFetch(marks,ivec2(2,j),0),Z=texelFetch(marks,ivec2(3,j),0);
        vec3 d=p-c.xyz;
        mat2 by=mat2(dot(T,X.xyz),dot(T,Y.xyz),dot(B,X.xyz),dot(B,Y.xyz));
        vec2 u=vec2(dot(d,X.xyz),dot(d,Y.xyz));
        if(Z.w>7.5&&Z.w<9.)u+=by*behind;else if(Z.w<0.)u=(u+by*behind)*.70711;
        float r=dot(u,u);
        if(Z.w<0.)r=max(abs(u.x),abs(u.y))*1.41421;
        if(r>=1.){if(i<0)return false;continue;}
        if(j<mark)return false;
        markAt[markCount]=u;markBy[markCount]=by;markIs[markCount]=vec4(c.w,Y.w,X.w,Z.w);markCount++;
        markDeep=max(markDeep,Y.w);markLip=max(markLip,texelFetch(marks,ivec2(8,j),0).x);markNear=max(markNear,(1.-smoothstep(.55,1.,sqrt(r)))*X.w);
        if(i<0)markLod=max(0.,log2(px*length(X.xyz)*scarSize*.5));
    }
    return markCount>0;
}
float wallAt(vec2 d){return spotDeep>0.?(textureLod(maps,vec3(spotAt+vec2(d.x,-d.y)/spotTile,spotLayer),spotLod).a-1.)*spotDeep:0.;}
float ground(vec2 d){return marked(d,wallAt(d));}
/** Looks down into the relief. Gives where the eye meets it, along the wall, and how much of it is the marks' doing. */
vec2 delve(vec3 V,vec3 N,vec3 T,vec3 B,vec2 tilt,float px,inout vec3 n,inout float lit,inout float cavity,out float own){
    float bottom=spotDeep;
    for(int i=0;i<markCount;i++){
        vec2 c=-inverse(markBy[i])*markAt[i];
        markBase[i]=spotDeep>0.?(textureLod(maps,vec3(spotAt+vec2(c.x,-c.y)/spotTile,spotLayer),4.5).a-1.)*spotDeep:0.;
        bottom=max(bottom,markIs[i].y-markBase[i]);
    }
    bottom*=1.01;
    vec2 slide=-vec2(dot(V,T),dot(V,B))/max(.2,dot(V,N));
    float top=-markLip,dt=(bottom-top)/22.,t=top+dt*grain(),last=top;
    // First down the line of sight in even steps, then closer by halves, then the slope, then what stands between here
    // and the light. One loop for all of it: every further place that asks for the ground costs the driver a second.
    vec2 d=vec2(0.),run=vec2(0.);
    vec3 l=vec3(tilt,sqrt(max(.03,1.-dot(tilt,tilt))));
    float e=max(px*.75,.00042),g=0.,w=0.,gx=0.,gy=0.,rise=0.,dark=0.,j=grain(),m=0.,f=0.;
    int part=0,n_=0;
    for(int i=0;i<41+none;i++){
        if(part==1)m=.5*(last+t);
        if(part==5)f=(float(n_)+.25+.7*j)/10.;
        float h=ground(part==0?slide*t:part==1?slide*m:part==2?d:part==3?d+vec2(e,0.):part==4?d+vec2(0.,e):d+run*f);
        n_++;
        if(part==0){
            bool met=h>=-t||t>=bottom;
            if(!met){last=t;t+=dt;}
            if(met||n_==23){t=min(t,bottom);part=1;n_=0;}
        }else if(part==1){
            if(h>=-m)t=m;else last=m;
            if(n_==5){d=slide*t;part=2;}
        }else if(part==2){g=h;part=3;}
        else if(part==3){gx=h-g;part=4;}
        else if(part==4){gy=h-g;rise=-g+markLip+.0004;run=l.xy/max(l.z,.16)*rise;part=5;n_=0;}
        else{
            dark=max(dark,(h-(g+rise*f))/(.00035+.14*rise*f));
            if(n_==10)break;
        }
    }
    w=wallAt(d);
    own=smoothstep(.00004,.0005,abs(g-w));
    vec2 slope=clamp(vec2(gx,gy)/e,-2.8,2.8);
    float k=max(own,smoothstep(.12,.5,length(slope-vec2(wallAt(d+vec2(e,0.))-w,wallAt(d+vec2(0.,e))-w)/e)));
    n=normalize(mix(n,normalize(N-T*slope.x-B*slope.y),k));
    float shade=1.-clamp(dark,0.,1.)*min(1.,length(tilt)*1.7);
    lit=min(mix(lit,1.,k),shade);
    cavity=mix(cavity,clamp(1.05+.7*(g-markBase[0])/max(markDeep,.001),.32,1.),own);
    return d;
}
`;
const INTO_SOLID = {
  head: CARVE,
  place: `
    if(!gather(vWorld,s.T,s.B,vec2(0.),footprint(vWorld)))discard;
    vec2 markDown=vec2(0.);float markOwn=0.;
    spotAt=st;spotTile=metres;spotLayer=layer;`,
  relief: `
    spotDeep=relief?props.z*close*(bent?0.:1.):0.;spotLod=max(0.,log2(max(length(gx),length(gy))*1024.));
    tilt=mix(tilt,leaning(vWorld,s.N,s.T,s.B,dot(E,vec3(.25,.6,.15)),tilt),markNear);
    markDown=delve(V,s.N,s.T,s.B,tilt,px,n,s.lit,s.cavity,markOwn);
    if(markOwn>0.)st=spotAt+vec2(markDown.x,-markDown.y)/metres;
    // Broken ground is rough all the way down.
    float crumb=texture(maps,vec3(st*5.3+.17,layer)).a;
    if(markOwn>0.&&metal<.3){float m=1./900.;n=normalize(n-markOwn*.55*(s.T*(texture(maps,vec3(st*5.3+vec2(.17+m,.17),layer)).a-crumb)-s.B*(texture(maps,vec3(st*5.3+vec2(.17,.17+m),layer)).a-crumb))*min(9.,.02/m));}`,
  dress: `
    {
        vec3 clean=dye*dye*(.35+.65*dye),under=texture(maps,vec3((vUv+vec2(markDown.x,-markDown.y))/3.,2.)).rgb*vec3(.72,.55,.44);
        repaint(markDown,s.wet,clean,crumb,under*under*(.5+under),base,rough,metal);
        s.wet*=1.-markOwn*.8;
        for(int i=0;i<markCount;i++)if(abs(markIs[i].w-8.)<.5){vec2 u=markAt[i]+markBy[i]*markDown;if(dot(u,u)<1.){float a=textureLod(scars,vec3(u*.5+.5,markIs[i].x),0.).g*markIs[i].z;n=normalize(n+(s.T*sin(a*41.)+s.B*cos(a*57.))*.085*min(1.,a*20.));}}
        if(pierced(markDown)){base=vec3(.0006);rough=1.;metal=0.;emission*=.02;s.sheen=0.;s.lit=0.;}
    }`,
};
const INTO_WINDOW = {
  head: CARVE,
  place: `
    float recess=kind==SLOT?.3:kind==GLASS?.045:.2;
    if(!gather(vWorld,s.T,s.B,ray.xy*recess,footprint(vWorld)))discard;`,
  wall: `
        {
            float own;spotDeep=0.;
            tilt=mix(tilt,leaning(vWorld,s.N,s.T,s.B,dot(E,vec3(.25,.6,.15)),tilt),markNear);
            vec2 d=delve(V,s.N,s.T,s.B,tilt,px,s.n,s.lit,s.cavity,own);
            float crumb=texture(maps,vec3(st*5.3+.17,float(stuff))).a;
            vec3 under=vec3(.62,.44,.34)*texture(maps,vec3((p+d)/3.,2.)).rgb;
            repaint(d,0.,dye*dye*(.35+.65*dye),crumb,under*under*(.5+under),albedo,rough,s.metal);
            if(pierced(d)){albedo=vec3(.0006);s.lit=0.;}
            s.albedo=albedo;s.rough=rough;
        }`,
  glass: `
            for(int i=0;i<markCount;i++){
                vec2 u=markAt[i];
                if(markIs[i].w<0.){
                    // A pane that has fallen out, but for what sticks in the putty: long teeth with clean edges.
                    vec2 q=abs(u);bool side=q.x>q.y;
                    vec2 len=vec2(1./length(vec2(markBy[i][0].x,markBy[i][1].x)),1./length(vec2(markBy[i][0].y,markBy[i][1].y)))*.70711;
                    float e=min((.70711-q.x)*len.x,(.70711-q.y)*len.y)*1.41421,t=(side?u.y*len.y:u.x*len.x)*1.41421+(side?sign(u.x)*3.1:sign(u.y)*7.7)+markIs[i].x,tooth=0.;
                    for(int o=0;o<2;o++){
                        float w=o==0?.13:.047,c=floor(t/w),f=fract(t/w),k=fract(sin(c*91.7+float(o)*17.)*4375.5),m=.2+.6*fract(k*7.3);
                        tooth=max(tooth,min(f/m,(1.-f)/(1.-m))*(k*k*k*(o==0?.21:.07)+.004));
                    }
                    float aa=footprint(vWorld),gone=smoothstep(-aa,aa,e-tooth)*markIs[i].z;
                    glass=mix(glass,interior,gone);
                    glass+=E*.32*smoothstep(aa+.0016,0.,abs(e-tooth-.001))*markIs[i].z;
                }else if(abs(markIs[i].w-8.)<.5&&dot(u,u)<1.){
                    vec4 a=textureLod(scars,vec3(u*.5+.5,markIs[i].x),markLod)*markIs[i].z;
                    vec3 lean=normalize(s.n+(s.T*sin(a.g*41.)+s.B*cos(a.g*57.))*.085*min(1.,a.g*20.));
                    float hole=smoothstep(.35,.75,a.a),line=smoothstep(.62,1.,-a.a)*(.12+.95*a.g*a.g);
                    glass+=(environment(reflect(-V,lean),.05)-environment(R,.05))*F*1.2*(1.-hole);
                    glass=mix(glass,E*vec3(.30,.33,.32)+interior*.4,max(line*.75,a.b*.65)*(1.-hole));
                    glass=mix(glass,interior,hole);
                }
            }`,
};
const insert = (text, parts) => Object.entries(parts).reduce((t, [name, code]) => { const at = `//@mark ${name}\n`; if (!t.includes(at)) throw Error("The city's shader has no place for: " + name); return t.replace(at, () => code + "\n"); }, text);

// The pictures of the city, in the order its shader has them: the light, the colour with how rough it is, the way it faces, how bright the bake is there.
const PICTURES = ["vec4 pixel", "vec4 gAlbedo", "vec4 gNormal", "float gLight"];
/** The same shader for one of those pictures. What it works out for the others falls away. */
const apart = (text, k) => PICTURES.reduce((t, name, i) => {
  const at = `layout(location=${i}) out ${name};`;
  if (!t.includes(at)) throw Error("The city's shader has no picture: " + name);
  return t.replace(at, i === k ? `layout(location=0) out ${name};` : name + ";");
}, text);

const DEBUG = "";
/** The two programs of the marks, on walls and on facades, as [vertex, fragment, defines]. */
const markTexts = (split) => [insert(solidFragment, INTO_SOLID).replace(/\}\s*$/, DEBUG + "}"), insert(windowFragment, INTO_WINDOW)]
  // How bright the bake is hardly changes in a hole, so that stays what the wall had.
  .map((t) => (split ? [0, 1, 2] : [-1]).map((k) => [solidVertex, k < 0 ? t : apart(t, k), "#define MARKS\n"]));
class Marks {
  constructor(gl, city, lent, most, chance) {
    Object.assign(this, { gl, city, lent, most, chance, list: [], free: Array.from({ length: most }, (_, i) => most - 1 - i), slots: Array(most).fill(null), changed: false, moved: false });
    this.data = new Float32Array(most * 36);
    this.sheet = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.sheet); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, 9, most);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  }
  async start(shaders, book) {
    this.book = book;
    const gl = this.gl, both = await Promise.all(markTexts(this.lent.apart).map((list) => Promise.all(list.map((t) => shaders.make(...t)))));
    for (const p of both.flat()) { const u = p.use(); gl.uniform4fv(u.surface, this.lent.props); if (u.metals) gl.uniform1fv(u.metals, this.lent.metal); gl.uniform2f(u.atlasSize, ...this.lent.atlas); gl.uniform1f(u.scarSize, book.size); }
    this.programs = both;
  }
  /** Which picture suits a shot on this material. A shot that hardly touches leaves a groove. */
  static kind(on, slant) {
    const graze = slant < 0.3;
    switch (on) {
      case "stone": return graze ? "stonegroove" : "stone";
      case "brick": return graze ? "stonegroove" : "brick";
      case "plaster": return "plaster";
      case "wood": return graze ? "woodgroove" : "wood";
      case "iron": return graze ? "irongroove" : "iron";
      case "painted": return graze ? "irongroove" : "painted";
      case "brass": case "chrome": return graze ? "irongroove" : "brass";
      default: return on in SCARS ? on : "stone";
    }
  }
  /** `hit` as City.trace gives it, with `on`. `way`: how the bullet came. */
  add(hit, way, kind = Marks.kind(hit.on, -V.dot(way, hit.normal)), scale = 1) {
    const { gl, city, chance } = this, spec = SCARS[kind], n = hit.normal, pane = hit.pane && spec.row === 8, size = spec.size * scale * chance.in(0.82, 1.2), at = pane ? V.mad(hit.through, n, hit.deep) : hit.at;
    let along;
    const [, U, W] = city.shape(hit.face), { layer } = city.look(hit.face);
    if (spec.along) along = V.unit(V.flat(way, n));
    else if (spec.grain) { const g = layer === 4 || layer === 6 || layer === 20 || V.len(W) > V.len(U) ? W : U; along = V.cross(V.unit(V.flat(g, n)), n); }
    else { const a = V.side(n), b = V.cross(n, a), r = chance.in(0, 6.2832); along = V.add(V.mul(a, Math.cos(r)), V.mul(b, Math.sin(r))); }
    let across = V.cross(n, along);
    if (chance.one() < 0.5) across = V.mul(across, -1);
    if (!spec.along && chance.one() < 0.5) along = V.mul(along, -1);
    const m = { at, n, on: hit.on, kind, size, row: spec.row, x: V.mul(along, 1 / size), y: V.mul(across, 1 / size), deep: spec.deep * Math.sqrt(size / spec.size) * chance.in(0.85, 1.15), lip: 0, layer: ScarBook.layer(spec.row, Math.floor(chance.one() * SCAR_KINDS)), fade: 1, born: performance.now(), near: [] };
    m.lip = spec.lip * m.deep;
    return this.put(m, hit);
  }
  /** A pane of a facade that has lost its glass: a frame of `half` widths round `at`. */
  empty(hit, at, x, y, half) { return this.put({ at, n: hit.normal, on: "glass", kind: "empty", size: Math.hypot(...half), row: -2, x: V.mul(x, 1 / half[0]), y: V.mul(y, 1 / half[1]), deep: 0.001, lip: 0, layer: this.chance.in(0, 9), fade: 1, born: performance.now(), near: [] }, hit); }
  put(m, hit) {
    const { city } = this, r = m.size * 1.05, facade = city.look(hit.face).layer === WINDOWS;
    m.window = facade;
    m.faces = city.near(m.at.map((v) => v - r), m.at.map((v) => v + r)).filter((f) => {
      if (f === hit.face) return true;
      const look = city.look(f);
      if ((look.layer === WINDOWS) !== facade) return false;
      const [a] = city.shape(f), k = city.normal(f);
      if (V.dot(k, m.n) < 0.55 || Math.abs(V.dot(V.sub(hit.at, a), k)) > (look.bent ? 0.06 : 0.012)) return false;
      return facade || material(city, f, k).on === hit.on;
    }).slice(0, 12);
    const near = this.list.filter((o) => V.dot(o.n, m.n) > 0.4 && o.window === m.window && Math.abs(V.dot(V.sub(o.at, m.at), m.n)) < (hit.bent ? 0.05 : 0.012) && V.len(V.sub(o.at, m.at)) < o.size + m.size);
    // Sixteen may touch one another. Then the oldest there goes.
    while (near.length > 16) { this.remove(near[0]); near.shift(); }
    for (const o of near) if (o.slot >= 0 && o.near.length > 15) { const old = o.near.reduce((a, b) => (a.born < b.born ? a : b)); this.remove(old); if (near.includes(old)) near.splice(near.indexOf(old), 1); }
    if (!this.free.length) this.remove(this.list[0]);
    m.slot = this.free.pop();
    this.slots[m.slot] = m;
    for (const o of near) if (o.slot >= 0) { m.near.push(o); o.near.push(m); }
    this.list.push(m);
    this.changed = true;
    return m;
  }
  remove(m) {
    const i = this.list.indexOf(m);
    if (i < 0) return;
    this.list.splice(i, 1); this.slots[m.slot] = null; this.free.push(m.slot); m.slot = -1;
    for (const o of m.near) o.near.splice(o.near.indexOf(m), 1);
    m.near = [];
    this.changed = true;
  }
  clear() { while (this.list.length) this.remove(this.list[0]); }
  step(dt) {
    // The oldest go quietly while there is still room for new ones.
    for (let i = 0; i < this.list.length - this.most * 0.85; i++) this.list[i].leaving = true;
    for (const m of [...this.list]) if (m.leaving) { m.fade -= dt / 1.6; this.changed = true; if (m.fade <= 0) this.remove(m); }
    if (!this.changed) return;
    this.changed = false; this.moved = true;
    const d = this.data, gl = this.gl;
    for (const m of this.list) {
      const near = m.near.map((o) => o.slot).sort((a, b) => a - b);
      while (near.length < 16) near.push(-1);
      d.set([...m.at, m.layer, ...m.x, smooth(0, 1, m.fade), ...m.y, m.deep, ...m.n, m.row, ...near, m.lip, 0, 0, 0], m.slot * 36);
    }
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.sheet); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 9, this.most, gl.RGBA, gl.FLOAT, d);
  }
  /** Where a ball lies in the picture, as a box in points, or null. */
  frame(at, r, w, h) {
    const b = this.lent.block, x = b[0] * at[0] + b[4] * at[1] + b[8] * at[2] + b[12], y = b[1] * at[0] + b[5] * at[1] + b[9] * at[2] + b[13], k = b[3] * at[0] + b[7] * at[1] + b[11] * at[2] + b[15];
    const flat = b[19] > 0, far = Math.hypot(at[0] - b[16], at[1] - b[17], at[2] - b[18]);
    if (!flat && far < r * 1.5) return [0, 0, w, h, 999];
    if (!flat && k < 0.05) return null;
    const px = r / (flat ? b[23] : b[23] * Math.max(k, 0.05)), cx = (x / k * 0.5 + 0.5) * w, cy = (y / k * 0.5 + 0.5) * h, e = px * 1.25 + 3;
    const x0 = Math.max(0, Math.floor(cx - e)), y0 = Math.max(0, Math.floor(cy - e)), x1 = Math.min(w, Math.ceil(cx + e)), y1 = Math.min(h, Math.ceil(cy + e));
    return x1 > x0 && y1 > y0 ? [x0, y0, x1 - x0, y1 - y0, px] : null;
  }
  /** After the city's own faces, while only what lies exactly on them passes. */
  draw(mirror, polished, rehearsing = false) {
    if (!this.programs || this.book.left || !(this.list.length || rehearsing)) return;
    const { gl, lent } = this, [w, h] = lent.size;
    this.drawn = 0;
    for (const kind of [0, 1]) this.programs[kind].forEach((made, i) => {
      if (lent.apart) gl.bindFramebuffer(gl.FRAMEBUFFER, lent.scene.parts[i]);
      let u = null;
      const begin = () => {
        u = made.use();
        lent.inputs(u, mirror, polished);
        gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.book.sheet); gl.uniform1i(u.scars, 6);
        gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, this.sheet); gl.uniform1i(u.marks, 7);
        gl.bindVertexArray(lent.index); gl.enable(gl.SCISSOR_TEST);
      };
      // There may be no window in sight to put a mark on. A corner of any face will do.
      if (rehearsing) { begin(); gl.uniform1i(u.mark, 0); gl.scissor(0, 0, 1, 1); gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_INT, 0); }
      for (const m of this.list) {
        if (m.window !== !!kind) continue;
        const box = this.frame(m.at, m.size + (m.window ? 0.25 : 0), w, h);
        if (!box || box[4] < 1.2) continue;
        if (!u) begin();
        gl.uniform1i(u.mark, m.slot);
        gl.scissor(box[0], box[1], box[2], box[3]);
        for (const f of m.faces) gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_INT, f * 24);
        if (!i) this.drawn++;
      }
    });
    if (lent.apart) gl.bindFramebuffer(gl.FRAMEBUFFER, lent.scene.buffer);
    gl.disable(gl.SCISSOR_TEST);
  }
}
// What flies off: dust, chips, splinters, shards, drops, sparks. Many and small, so
// each knows only the floor under the place where it was struck off.
const STUFF = {
  // colour, roughness, metal, length to width to thickness, glass
  stone: { hue: [0.33, 0.32, 0.3], rough: 0.9, metal: 0, shape: [1, 0.75, 0.5] },
  brick: { hue: [0.36, 0.13, 0.07], rough: 0.95, metal: 0, shape: [1, 0.75, 0.6] },
  plaster: { hue: [0.52, 0.49, 0.43], rough: 0.95, metal: 0, shape: [1, 0.8, 0.2] },
  wood: { hue: [0.5, 0.31, 0.15], rough: 0.8, metal: 0, shape: [1, 0.1, 0.06] },
  paint: { hue: [0.16, 0.05, 0.04], rough: 0.5, metal: 0, shape: [1, 0.7, 0.05] },
  iron: { hue: [0.3, 0.28, 0.26], rough: 0.5, metal: 0.8, shape: [1, 0.6, 0.25] },
  glass: { hue: [0.05, 0.06, 0.06], rough: 0.05, metal: 0, shape: [1, 0.62, 0.05], clear: 1 },
  cloth: { hue: [0.2, 0.08, 0.06], rough: 1, metal: 0, shape: [1, 0.25, 0.04] },
  paper: { hue: [0.5, 0.47, 0.4], rough: 0.95, metal: 0, shape: [1, 0.7, 0.03] },
};
const bitLight = `
precision highp sampler3D;
precision highp sampler2DArrayShadow;
\${view}
\${airlight}
\${lamplight}
uniform samplerCube around;
uniform vec4 flash[2];uniform vec3 flashHue[2];
`;
const chipVertex = `
layout(location=0) in vec3 corner;
layout(location=1) in vec4 place; // w: length
layout(location=2) in vec4 turn;
layout(location=3) in vec4 hue;   // w: roughness
layout(location=4) in vec4 kind;  // width, thickness, metal, clear
\${LIGHT}
out vec3 p,q;flat out vec4 paint;flat out vec4 what;
vec3 spin(vec4 r,vec3 v){return v+2.*cross(r.xyz,cross(r.xyz,v)+r.w*v);}
void main(){
    // No two alike: the corners are pushed about by the piece's own turn.
    vec3 c=corner*(1.+.45*sin(turn.wxy*17.+corner.zxy*3.+place.w*900.));
    // Glass breaks into long triangles.
    if(kind.w>0.){c.x=c.x*mix(.06,1.,c.y*.5+.5)+.5*sin(place.w*500.)*c.y;}
    p=place.xyz+spin(turn,c*place.w*vec3(.5,.5*kind.x,.5*kind.y));q=c;
    paint=hue;what=kind;gl_Position=clip*vec4(p,1.);
}`;
const chipFragment = `
in vec3 p,q;flat in vec4 paint,what;
layout(location=0) out vec4 pixel;
\${LIGHT}
void main(){
    vec3 n=normalize(cross(dFdx(p),dFdy(p))),V=toward(p);
    if(dot(n,V)<0.)n=-n;
    if(stipple(gl_FragCoord.xy)<veil(p))discard;
    vec3 E=glow(p+n*.5)*.8+glow(p+vec3(0.,0.,.8))*.25+NIGHT,spec=vec3(0.);
    float a=max(.04,paint.w*paint.w);
    vec3 F0=mix(vec3(.04),paint.rgb,what.z);
    for(int k=0;k<SLOTS+2;k++){
        vec3 at,D;float vis=1.;
        if(k<SLOTS){if(lampAt[k].w<=0.)continue;at=lampAt[k].xyz;D=lampHue[k]*falls(p-at,n,lampAt[k].w);if(D.r+D.g+D.b<.0005)continue;vis=reaches(k,p+vec3(0.,0.,.012)+normalize(at-p)*.03-at,.05);}
        else{if(flash[k-SLOTS].w<=0.)continue;at=flash[k-SLOTS].xyz;D=flashHue[k-SLOTS]*falls(p-at,n,flash[k-SLOTS].w);}
        D*=vis;E+=D;
        vec3 L=normalize(at-p),H=normalize(L+V);float nh=max(0.,dot(n,H)),d=nh*nh*(a*a-1.)+1.;
        spec+=D*F0*min(40.,a*a/(4.*d*d*max(.1,dot(L,H)*dot(L,H))*(paint.w+.5)));
    }
    vec3 R=reflect(-V,n);float ndv=max(.02,dot(n,V)),F=pow(1.-ndv,5.);
    vec3 room=textureLod(around,R,paint.w*6.).rgb;
    vec3 c=paint.rgb*(1.-what.z)*E*(.75+.25*sin(q.x*9.+q.y*13.))+spec+room*(F0+(1.-F0)*F*(1.-paint.w));
    if(what.w>0.)c=c*.9+textureLod(around,-V+n*.18,1.).rgb*.55+room*.08;
    pixel=vec4(c,1.);
}`;
const puffVertex = `
layout(location=0) in vec4 place; // w: radius
layout(location=1) in vec4 hue;   // w: how dense
layout(location=2) in vec2 more;  // its own turn, 1 for a spark
layout(location=3) in vec3 pull;  // a spark is drawn out along its way
\${LIGHT}
out vec2 q;out vec3 tone,at;flat out vec4 what;
void main(){
    q=vec2(gl_VertexID%2,gl_VertexID/2)*2.-1.;
    vec3 c=place.xyz,x=normalize(sideX.xyz),y=normalize(sideY.xyz);
    if(more.y>.5){
        float px=footprint(c),w=max(place.w,px*.8);y=pull;x=normalize(cross(pull+vec3(0.,0.,1e-5),toward(c)));
        c+=x*q.x*w+y*(q.y*.5+.5);tone=hue.rgb*min(1.,place.w/w);
    }else{
        c+=(x*q.x+y*q.y)*place.w;
        vec3 E=glow(place.xyz)*.9+NIGHT*1.3;
        for(int k=0;k<SLOTS;k++)if(lampAt[k].w>0.){vec3 v=place.xyz-lampAt[k].xyz;float d2=dot(v,v),f=max(0.,1.-d2/(lampAt[k].w*lampAt[k].w));if(f>0.)E+=lampHue[k]*f*f/(d2+.2)*.45*reaches(k,v,.05);}
        for(int k=0;k<2;k++)if(flash[k].w>0.){vec3 v=place.xyz-flash[k].xyz;float d2=dot(v,v),f=max(0.,1.-d2/(flash[k].w*flash[k].w));E+=flashHue[k]*f*f/(d2+.2)*.4;}
        tone=hue.rgb*E;
    }
    what=vec4(more,hue.w,place.w);at=c;
    gl_Position=clip*vec4(c,1.);
}`;
const puffFragment = `
in vec2 q;in vec3 tone,at;flat in vec4 what;
uniform highp sampler2D depths;
out vec4 pixel;
\${view}
float h1(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),u.x),mix(h1(i+vec2(0,1)),h1(i+1.),u.x),u.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.3;a*=.5;}return s;}
void main(){
    if(what.y>.5){float a=smoothstep(1.,.2,abs(q.x))*smoothstep(-1.,.6,q.y);pixel=vec4(tone*a*what.z,0.);return;}
    float r=dot(q,q);if(r>1.)discard;
    float c=cos(what.x),s=sin(what.x);vec2 g=mat2(c,s,-s,c)*q;
    float f=fbm(g*1.7+what.x*9.)*1.25;
    float a=min(.9,what.z*1.15*(1.-r)*smoothstep(.34,1.05,f+.4*(1.-r)));
    // It thins out where it meets a wall, so no edge shows.
    vec2 uv=gl_FragCoord.xy*size.zw;vec3 there=locate(uv*2.-1.,texelFetch(depths,ivec2(gl_FragCoord.xy),0).r);
    a*=smoothstep(0.,1.,dot(at-there,toward(at))/(.7*what.w)+.12)*smoothstep(.05,.35,distance(at,eye.xyz));
    pixel=vec4(tone*a,a);
}`;
const ringVertex = `
layout(location=0) in vec4 place; // w: radius
layout(location=1) in vec4 age;   // seconds, strength
\${view}
out vec2 q;out vec3 p;flat out vec4 how;
void main(){q=vec2(gl_VertexID%2,gl_VertexID/2)*2.-1.;p=place.xyz+vec3(q*place.w,0.);how=vec4(age.xy,place.w,0.);gl_Position=clip*vec4(p,1.);}`;
const ringFragment = `
in vec2 q;in vec3 p;flat in vec4 how;
uniform samplerCube around;
out vec4 pixel;
\${view}
void main(){
    float r=length(q)*how.z,front=how.x*.62;
    if(r>how.z)discard;
    // Short waves run out from the middle and die.
    float w=exp(-pow((r-front*.72)/(.05+.2*front),2.))*how.y*exp(-how.x*1.5)*smoothstep(how.z,how.z*.7,r),s=cos((r-front)*62.)*w*.42;
    vec3 V=toward(p),n=normalize(vec3(-q/max(length(q),1e-3)*s,1.));
    float F=.03+.97*pow(1.-max(.02,dot(n,V)),5.);
    vec3 c=textureLod(around,reflect(-V,n),1.).rgb*F*1.3+textureLod(around,vec3(n.xy*3.,1.),2.).rgb*abs(s)*.25;
    float a=clamp(abs(s)*3.4,0.,.75);
    pixel=vec4(c*a,a*.55);
}`;

class Bits {
  constructor(gl, lent, chance, small) {
    Object.assign(this, { gl, lent, chance, chips: [], puffs: [], rings: [], flashes: [], mostChips: small ? 90 : 420, mostPuffs: small ? 60 : 180, share: small ? 0.4 : 1 });
    this.chipData = new Float32Array(this.mostChips * 16); this.puffData = new Float32Array(this.mostPuffs * 13);
    const attr = (vao, buffer, widths, stride) => { gl.bindBuffer(gl.ARRAY_BUFFER, buffer); let at = 0; widths.forEach(([i, n]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride * 4, at * 4); gl.vertexAttribDivisor(i, 1); at += n; }); };
    // A lump with eight corners.
    const cube = [], c = [-1, 1];
    for (const [a, b, e] of [[0, 1, 2], [1, 2, 0], [2, 0, 1]]) for (const s of c) { const v = (x, y) => { const p = [0, 0, 0]; p[a] = s; p[b] = x * s; p[e] = y; return p; }; for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) cube.push(...v(x, y)); }
    this.chipShape = gl.createVertexArray(); gl.bindVertexArray(this.chipShape);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(cube), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    this.chipBuffer = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.chipBuffer); gl.bufferData(gl.ARRAY_BUFFER, this.chipData.byteLength, gl.DYNAMIC_DRAW);
    attr(0, this.chipBuffer, [[1, 4], [2, 4], [3, 4], [4, 4]], 16);
    this.puffShape = gl.createVertexArray(); gl.bindVertexArray(this.puffShape);
    this.puffBuffer = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.puffBuffer); gl.bufferData(gl.ARRAY_BUFFER, this.puffData.byteLength, gl.DYNAMIC_DRAW);
    attr(0, this.puffBuffer, [[0, 4], [1, 4], [2, 2], [3, 3]], 13);
    this.ringShape = gl.createVertexArray(); gl.bindVertexArray(this.ringShape);
    this.ringBuffer = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.ringBuffer); gl.bufferData(gl.ARRAY_BUFFER, 12 * 32, gl.DYNAMIC_DRAW);
    attr(0, this.ringBuffer, [[0, 4], [1, 4]], 8);
    gl.bindVertexArray(null);
  }
  async start(shaders) {
    // The site's own pieces of shader go in here, once they are there.
    const own = (t) => t.replace("${LIGHT}", bitLight).replace("${view}", view).replace("${airlight}", airlight).replace("${lamplight}", lamplight);
    [this.chip, this.puff, this.ring] = await Promise.all([[chipVertex, chipFragment], [puffVertex, puffFragment], [ringVertex, ringFragment]].map(([v, f]) => shaders.make(own(v), own(f))));
  }
  /** One chip. `floor` is where it will come to lie. */
  chipOff(stuff, at, v, size, floor, hue = null, life = 45) {
    if (this.chips.length >= this.mostChips) this.chips.shift();
    const c = this.chance, s = STUFF[stuff];
    this.chips.push({ s, at: [...at], v: [...v], q: Q.unit([c.in(-1, 1), c.in(-1, 1), c.in(-1, 1), c.in(-1, 1)]), w: c.ball(stuff === "wood" ? 22 : 34), size, floor, hue: hue || s.hue.map((h) => h * c.in(0.75, 1.2)), age: 0, life: life * c.in(0.8, 1.2), still: false, half: size * s.shape[2] * 0.5 });
  }
  smoke(at, v, size, dense, life, grow, hue) {
    if (this.puffs.length >= this.mostPuffs) this.puffs.shift();
    this.puffs.push({ at: [...at], v: [...v], size, dense, life, grow, hue, age: 0, turn: this.chance.in(0, 6.28), spark: 0 });
  }
  spark(at, v, life = 0.35, hue = [9, 4.6, 1.5], floor = -99) {
    if (this.puffs.length >= this.mostPuffs) this.puffs.shift();
    this.puffs.push({ at: [...at], v: [...v], size: 0.0011, dense: 1, life, grow: 0, hue, age: 0, turn: 0, spark: 1, floor });
  }
  ripple(at, strength = 1) { if (this.rings.length > 11) this.rings.shift(); this.rings.push({ at: [...at], age: 0, strength }); }
  /** A short light. It is drawn on the city by the lamps of the renderer. */
  flash(at, hue, reach, life = 0.07) { this.flashes.push({ at: [...at], hue, reach, life, age: 0 }); if (this.flashes.length > 2) this.flashes.shift(); }
  clear() { this.chips = []; this.puffs = []; this.rings = []; this.flashes = []; }
  step(dt) {
    const g = 9.81;
    for (const c of this.chips) {
      c.age += dt;
      if (c.still) continue;
      const drag = c.s.shape[2] < 0.07 ? 1.6 : 0.4, k = Math.exp(-dt * drag);
      c.v = [c.v[0] * k, c.v[1] * k, c.v[2] * k - g * dt]; c.at = V.mad(c.at, c.v, dt);
      const w = V.len(c.w); if (w > 0.01) c.q = Q.unit(Q.mul(Q.axis(V.mul(c.w, 1 / w), w * dt), c.q));
      const low = c.floor + c.half + 0.001;
      if (c.at[2] < low && c.v[2] < 0) {
        c.at[2] = low;
        const hard = -c.v[2]; c.v = [c.v[0] * 0.55, c.v[1] * 0.55, hard * (c.s === STUFF.wood ? 0.18 : 0.3)]; c.w = V.mul(c.w, 0.5);
        if (hard > 0.8 && c.size > 0.012) this.lands?.(c, hard);
        if (hard < 0.55) {
          // It comes to lie on its broad side.
          const up = Q.turn(c.q, [0, 0, 1]), axis = V.cross(up, [0, 0, up[2] < 0 ? -1 : 1]), l = V.len(axis);
          if (l > 1e-3) c.q = Q.unit(Q.mul(Q.axis(V.mul(axis, 1 / l), Math.asin(Math.min(1, l))), c.q));
          c.still = true;
        }
      }
    }
    if (this.chips.length && this.chips[0].age > this.chips[0].life) this.chips.shift();
    for (const p of this.puffs) {
      p.age += dt;
      if (p.spark) { p.v[2] -= g * dt * 0.8; p.at = V.mad(p.at, p.v, dt); if (p.at[2] < p.floor + 0.004 && p.v[2] < 0) { p.at[2] = p.floor + 0.004; p.v = [p.v[0] * 0.6, p.v[1] * 0.6, -p.v[2] * 0.42]; } continue; }
      const k = Math.exp(-dt * 4.5); p.v = V.mul(p.v, k); p.v[2] -= dt * 0.25; p.at = V.mad(p.at, p.v, dt); p.size += p.grow * dt * Math.exp(-p.age * 1.6);
    }
    this.puffs = this.puffs.filter((p) => p.age < p.life);
    for (const r of this.rings) r.age += dt;
    this.rings = this.rings.filter((r) => r.age < 3);
    for (const f of this.flashes) f.age += dt;
    this.flashes = this.flashes.filter((f) => f.age < f.life);
  }
  light(u, from) {
    const { gl, lent } = this;
    const bind = (loc, t, kind) => { if (!loc) return; gl.activeTexture(gl.TEXTURE0 + from); gl.bindTexture(kind, t); gl.uniform1i(loc, from++); };
    bind(u.fluence, lent.fluence, gl.TEXTURE_3D); bind(u.shades, lent.shades, gl.TEXTURE_2D_ARRAY); bind(u.around, lent.probe.color, gl.TEXTURE_CUBE_MAP); bind(u.maps, lent.maps, gl.TEXTURE_2D_ARRAY); bind(u.depths, lent.depths, gl.TEXTURE_2D);
    if (u.lampAt) { gl.uniform4fv(u.lampAt, lent.sharpAt); gl.uniform3fv(u.lampHue, lent.sharpHue); }
    if (u.flash) { const at = new Float32Array(8), hue = new Float32Array(6); this.flashes.forEach((f, i) => { at.set([...f.at, f.reach], i * 4); hue.set(V.mul(f.hue, 1 - f.age / f.life), i * 3); }); gl.uniform4fv(u.flash, at); gl.uniform3fv(u.flashHue, hue); }
    return from;
  }
  /** Chips, with the things that move. */
  draw() {
    const { gl, chips, chipData: d } = this;
    if (!this.chip || !chips.length) return;
    chips.forEach((c, i) => { const f = Math.min(1, (c.life - c.age) * 1.2); d.set([...c.at, c.size * Math.max(0, f), ...c.q, ...c.hue, c.s.rough, c.s.shape[1], c.s.shape[2], c.s.metal, c.s.clear || 0], i * 16); });
    gl.bindBuffer(gl.ARRAY_BUFFER, this.chipBuffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d.subarray(0, chips.length * 16));
    this.light(this.chip.use(), 0);
    gl.bindVertexArray(this.chipShape); gl.disable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, chips.length);
  }
  /** Dust, sparks and rings on the water, after everything solid. */
  air() {
    const { gl, puffs, puffData: d } = this;
    if (!this.puff) return;
    gl.enable(gl.DEPTH_TEST); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.CULL_FACE);
    if (this.rings.length) {
      const r = new Float32Array(this.rings.flatMap((o) => [...o.at, 0.25 + o.age * 0.75, o.age, o.strength, 0, 0]));
      gl.bindBuffer(gl.ARRAY_BUFFER, this.ringBuffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, r);
      this.light(this.ring.use(), 0); gl.bindVertexArray(this.ringShape); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.rings.length);
    }
    if (!puffs.length) return;
    puffs.forEach((p, i) => {
      const t = p.age / p.life, a = p.spark ? (1 - t) ** 1.5 : p.dense * Math.min(1, p.age * 60) * (1 - t) ** 1.7;
      d.set([...p.at, p.size, ...p.hue, a, p.turn, p.spark, ...(p.spark ? V.mul(p.v, -0.013) : [0, 0, 0])], i * 13);
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, this.puffBuffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d.subarray(0, puffs.length * 13));
    this.light(this.puff.use(), 0);
    gl.bindVertexArray(this.puffShape); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, puffs.length);
  }
}
// Rigid bodies that fall, slide, roll, stack and come to rest. A body is one piece or
// many that still hold together. It touches the city with small balls along its edges,
// and other bodies with the same balls against their boards.
//
// Each step finds the contacts once and then goes through four short sub-steps: move the
// speeds, push apart softly, move the bodies, take the push out again. That keeps heaps
// quiet. The same start and the same steps always end the same way.
const STEP = 1 / 60, SUBS = 4, GRAVITY = 9.81, SLOP = 0.0015, NEAR = 0.013, MOST_CONTACTS = 2048, MOST_BODIES = 640;
// Numbers kept for a body: place 0, turn 3, speed 7, spin 10, moved 13, turned 16, one over its mass 19, weight against turning 20 to 28.
const BODY = 30;
// For a contact: three rows of 14 (way, arm x way for both, the same weighed for both, one over the mass), then
// the gap, the grip, three pushes, the speed they met with, the greatest push, and where it is.
const ROWS = 48, CONTACT = 60;

class Bodies {
  constructor(city, { water = null } = {}) {
    this.city = city; this.water = water; this.list = []; this.pins = []; this.ids = 0; this.rest = 0; this.n = 0; this.walker = null;
    this.c = new Float64Array(MOST_CONTACTS * CONTACT); this.a = Array(MOST_CONTACTS); this.b = Array(MOST_CONTACTS); this.key = new Float64Array(MOST_CONTACTS); this.ia = new Int32Array(MOST_CONTACTS); this.ib = new Int32Array(MOST_CONTACTS);
    // Place 0 is the city: it weighs without end and never moves. What sleeps is counted as part of it.
    this.s = new Float64Array((MOST_BODIES + 1) * BODY); this.free = Array.from({ length: MOST_BODIES }, (_, i) => MOST_BODIES - i); this.found = Array.from({ length: 96 }, () => new Float64Array(9));
    this.old = new Map(); this.faces = new Map(); this.some = []; this.hits = []; this.awake = 0;
  }
  /** `parts`: [{ at, q, half: [x, y, z], mass }], boxes in the body's own frame round any origin.
   *  `points`: [[x, y, z, r]], where it touches. `round`: { axis, circles: [[along, radius]] } for what can roll. */
  add({ parts, points, round = null, at, q = Q.one(), v = [0, 0, 0], w = [0, 0, 0], grip = 0.55, spring = 0.12, roll = 0, asleep = false, tag = null }) {
    let m = 0, c = [0, 0, 0];
    for (const p of parts) { m += p.mass; c = V.mad(c, p.at, p.mass); }
    c = V.mul(c, 1 / m);
    const I = [0, 0, 0, 0, 0, 0]; // xx yy zz xy xz yz about the middle of the mass
    for (const p of parts) {
      const [a, b, e] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((k) => Q.turn(p.q || Q.one(), k)), h = p.half.map((k) => (k * 2) ** 2 / 12), J = [h[1] + h[2], h[0] + h[2], h[0] + h[1]], d = V.sub(p.at, c), dd = V.dot(d, d);
      const t = (i, j) => p.mass * (J[0] * a[i] * a[j] + J[1] * b[i] * b[j] + J[2] * e[i] * e[j] + (i === j ? dd : 0) - d[i] * d[j]);
      I[0] += t(0, 0); I[1] += t(1, 1); I[2] += t(2, 2); I[3] += t(0, 1); I[4] += t(0, 2); I[5] += t(1, 2);
    }
    // Nothing is so thin that it could spin without effort.
    const least = m * 0.0012; I[0] += least; I[1] += least; I[2] += least;
    const [xx, yy, zz, xy, xz, yz] = I, A = yy * zz - yz * yz, B = xz * yz - xy * zz, C = xy * yz - xz * yy, det = xx * A + xy * B + xz * C;
    if (!this.free.length) return null;
    const slot = this.free.pop(), S = this.s.subarray(slot * BODY, (slot + 1) * BODY); S.fill(0);
    const body = {
      slot, S, id: ++this.ids, tag, m, im: 1 / m, c, inv: [A / det, B / det, C / det, B / det, (xx * zz - xz * xz) / det, (xy * xz - xx * yz) / det, C / det, (xy * xz - xx * yz) / det, (xx * yy - xy * xy) / det], J: S.subarray(20, 29), R: new Float64Array(9), p: S.subarray(0, 3), q: S.subarray(3, 7), v: S.subarray(7, 10), w: S.subarray(10, 13), grip, spring, roll, still: 0, calm: 0, asleep, touch: [], faces: null, seen: null, wet: 0, age: 0,
      parts: parts.map((p) => { const x = Q.turn(p.q || Q.one(), [1, 0, 0]), y = Q.turn(p.q || Q.one(), [0, 1, 0]), z = Q.turn(p.q || Q.one(), [0, 0, 1]), a = V.sub(p.at, c); return Float64Array.of(...a, ...x, ...y, ...z, ...p.half, Math.hypot(...p.half)); }),
      points: Float64Array.from(points.flatMap((p) => [p[0] - c[0], p[1] - c[1], p[2] - c[2], p[3]])), world: new Float64Array(points.length * 3),
      round: round && { axis: round.axis, circles: round.circles.map(([k, r]) => [k - V.dot(c, round.axis), r]) },
    };
    S.set(V.add(at, Q.turn(q, c)), 0); S.set(q, 3); S.set(v, 7); S.set(w, 10); S[19] = 1 / m;
    let r = 0;
    for (const p of parts) r = Math.max(r, V.len(V.sub(p.at, c)) + Math.hypot(...p.half));
    body.r = r;
    // The box round all of it, in its own frame: most pairs are told apart by it.
    body.lo = [9, 9, 9]; body.hi = [-9, -9, -9];
    for (const g of body.parts) for (let k = 0; k < 3; k++) { const e = Math.abs(g[3 + k]) * g[12] + Math.abs(g[6 + k]) * g[13] + Math.abs(g[9 + k]) * g[14]; body.lo[k] = Math.min(body.lo[k], g[k] - e); body.hi[k] = Math.max(body.hi[k], g[k] + e); }
    this.pose(body);
    this.list.push(body);
    if (!asleep) this.wake(body);
    return body;
  }
  remove(b) {
    this.wake(b);
    const i = this.list.indexOf(b); if (i >= 0) this.list.splice(i, 1);
    if (!b.dead) this.free.push(b.slot);
    b.dead = true;
    this.pins = this.pins.filter((p) => p.a !== b && p.b !== b);
  }
  clear() { for (const b of this.list) { b.dead = true; this.free.push(b.slot); } this.free.sort((a, b) => b - a); this.list = []; this.pins = []; this.old.clear(); this.n = 0; this.ids = 0; this.rest = 0; }
  /** Where the origin the body was made round is now. */
  origin(b) { return V.sub(b.p, Q.turn(b.q, b.c)); }
  /** Two bodies held at one point until the load is too great, like a board on its last nail. */
  pin(a, b, at, load, stiff = 0.5) { const p = { a, b, la: this.into(a, at), lb: b ? this.into(b, at) : at, load, stiff, j: [0, 0, 0], tired: 0 }; this.pins.push(p); return p; }
  into(b, at) { return Q.turn(Q.back(b.q), V.sub(at, b.p)); }
  out(b, l) { return V.add(b.p, Q.turn(b.q, l)); }
  speed(b, at) { return V.add(b.v, V.cross(b.w, V.sub(at, b.p))); }
  /** Wakes a body and all that leans on it. */
  wake(b) {
    const row = [b];
    while (row.length) { const o = row.pop(); if (o.dead || (!o.asleep && o !== b)) continue; o.asleep = false; o.still = 0; o.calm = 0; o.stuck = 0; o.was = null; o.age = Math.min(o.age, 1); for (const t of o.touch) if (t.asleep) row.push(t); o.touch = []; }
  }
  /** A push at a point, in newton seconds. */
  push(b, at, j) {
    this.wake(b);
    this.nudge(b, V.sub(at, b.p), j);
  }
  pose(b) {
    const [x, y, z, w] = b.q, R = b.R, I = b.inv, J = b.J;
    R[0] = 1 - 2 * (y * y + z * z); R[1] = 2 * (x * y - w * z); R[2] = 2 * (x * z + w * y); R[3] = 2 * (x * y + w * z); R[4] = 1 - 2 * (x * x + z * z); R[5] = 2 * (y * z - w * x); R[6] = 2 * (x * z - w * y); R[7] = 2 * (y * z + w * x); R[8] = 1 - 2 * (x * x + y * y);
    for (let i = 0; i < 3; i++) for (let j = i; j < 3; j++) { let s = 0; for (let k = 0; k < 3; k++) s += (R[i * 3] * I[k] + R[i * 3 + 1] * I[3 + k] + R[i * 3 + 2] * I[6 + k]) * R[j * 3 + k]; J[i * 3 + j] = J[j * 3 + i] = s; }
  }
  spread(b) { const { points: l, world: o, R, p } = b; for (let i = 0, k = 0; i < l.length; i += 4, k += 3) { const x = l[i], y = l[i + 1], z = l[i + 2]; o[k] = p[0] + R[0] * x + R[1] * y + R[2] * z; o[k + 1] = p[1] + R[3] * x + R[4] * y + R[5] * z; o[k + 2] = p[2] + R[6] * x + R[7] * y + R[8] * z; } }

  /** A face as numbers: normal, distance, then for each edge its inward normal and distance. */
  plane(f) {
    let g = this.faces.get(f);
    if (g) return g;
    const [a, u, v, w] = this.city.shape(f), n = V.unit(V.cross(u, v)), k = [a, V.add(a, u), V.add(V.add(V.add(a, u), v), w), V.add(a, v)];
    g = new Float64Array(20); g.set([...n, V.dot(n, a)]);
    for (let i = 0; i < 4; i++) { const e = V.sub(k[(i + 1) % 4], k[i]), m = V.unit(V.cross(n, e)); g.set(V.len(e) < 1e-6 ? [0, 0, 0, -1] : [...m, V.dot(m, k[i])], 4 + i * 4); }
    if (this.faces.size > 6000) this.faces.clear();
    this.faces.set(f, g);
    return g;
  }
  /** Remembers a touch for the moment: place, way, depth, key. */
  see(key, px, py, pz, nx, ny, nz, deep) { if (this.seenN < 96) { const f = this.found[this.seenN++]; f[0] = px; f[1] = py; f[2] = pz; f[3] = nx; f[4] = ny; f[5] = nz; f[6] = deep; f[7] = key; f[8] = 0; } }
  /** Of all touches with one way, the deepest and the three farthest out carry it. What only comes near counts for little:
   *  a stave on its back would rock on one point and sink. */
  keep(a, b, grip) {
    const F = this.found, n = this.seenN;
    for (let i = 0; i < n; i++) {
      const f = F[i];
      if (f[8]) continue;
      let many = 0, first = f;
      for (let j = i; j < n; j++) { const g = F[j]; if (!g[8] && f[3] * g[3] + f[4] * g[4] + f[5] * g[5] > 0.94) { g[8] = 2; many++; if (g[6] > first[6] + 1e-4) first = g; } }
      if (many <= 4) { for (let j = i; j < n; j++) if (F[j][8] === 2) { F[j][8] = 1; this.put(a, b, F[j], grip); } continue; }
      this.put(a, b, first, grip); first[8] = 1;
      let two = null, far = 0;
      for (let j = i; j < n; j++) { const g = F[j]; if (g[8] !== 2) continue; const d = ((g[0] - first[0]) ** 2 + (g[1] - first[1]) ** 2 + (g[2] - first[2]) ** 2) * (g[6] > -0.002 ? 1 : 0.01); if (d > far) { far = d; two = g; } }
      if (two) {
        two[8] = 1; this.put(a, b, two, grip);
        const ex = two[0] - first[0], ey = two[1] - first[1], ez = two[2] - first[2], cx = ey * f[5] - ez * f[4], cy = ez * f[3] - ex * f[5], cz = ex * f[4] - ey * f[3];
        let left = null, right = null, l = 1e-5, r = -1e-5;
        for (let j = i; j < n; j++) { const g = F[j]; if (g[8] !== 2) continue; const d = ((g[0] - first[0]) * cx + (g[1] - first[1]) * cy + (g[2] - first[2]) * cz) * (g[6] > -0.002 ? 1 : 0.1); if (d > l) { l = d; left = g; } else if (d < r) { r = d; right = g; } }
        if (left) this.put(a, b, left, grip); if (right) this.put(a, b, right, grip);
      }
      for (let j = i; j < n; j++) if (F[j][8] === 2) F[j][8] = 1;
    }
    this.seenN = 0;
  }
  put(a, b, f, grip) {
    if (this.n >= MOST_CONTACTS) return;
    const i = this.n, o = i * CONTACT, c = this.c, key = f[7];
    this.a[i] = a; this.b[i] = b; this.key[i] = key; this.ia[i] = a.slot; this.ib[i] = b && !b.asleep ? b.slot : 0;
    c[o] = f[3]; c[o + 1] = f[4]; c[o + 2] = f[5]; c[o + 56] = f[0]; c[o + 57] = f[1]; c[o + 58] = f[2];
    c[o + ROWS] = -f[6]; c[o + ROWS + 1] = grip;
    const was = this.old.get(key);
    c[o + ROWS + 2] = was ? was[0] : 0; c[o + ROWS + 3] = was ? was[1] : 0; c[o + ROWS + 4] = was ? was[2] : 0; c[o + ROWS + 6] = 0;
    // How fast they come together, for the bounce and the noise.
    const x = f[0] - a.p[0], y = f[1] - a.p[1], z = f[2] - a.p[2], v = a.v, w = a.w;
    let s = (v[0] + w[1] * z - w[2] * y) * f[3] + (v[1] + w[2] * x - w[0] * z) * f[4] + (v[2] + w[0] * y - w[1] * x) * f[5];
    if (b && !b.asleep) { const x = f[0] - b.p[0], y = f[1] - b.p[1], z = f[2] - b.p[2], v = b.v, w = b.w; s -= (v[0] + w[1] * z - w[2] * y) * f[3] + (v[1] + w[2] * x - w[0] * z) * f[4] + (v[2] + w[0] * y - w[1] * x) * f[5]; }
    // What is near but will not meet in this step costs only time.
    if (f[6] < -0.002 && -f[6] > 0.002 - s * STEP * 1.5) return;
    c[o + ROWS + 5] = s; this.n++;
  }
  /** Balls of one body against the city. */
  ground(b) {
    if (!b.faces || V.len(V.sub(b.seen, b.p)) > 0.12) {
      const e = b.r + 0.2, was = new Map(b.faces?.map((g, i) => [g, b.side[i]])); b.seen = [...b.p]; b.faces = this.city.near(b.p.map((k) => k - e), b.p.map((k) => k + e)).filter((f) => { const l = this.city.look(f).layer; return l !== 16 && l !== 20 && l !== 6; }).map((f) => this.plane(f));
      b.side = Uint8Array.from(b.faces, (g) => was.get(g) || 0);
    }
    // Which faces count: those the middle of the body is in front of, or came from in front of. Of a thin thing the
    // far side is left out, and a heap cannot press its lowest board through the floor.
    const { world: o, points: l, side } = b, faces = this.some; let many = 0;
    for (let i = 0; i < side.length; i++) {
      const g = b.faces[i], x = b.p[0], y = b.p[1], z = b.p[2], d = g[0] * x + g[1] * y + g[2] * z - g[3];
      if (d >= 0) side[i] = 1;
      else if (side[i] && (d < -0.3 || g[4] * x + g[5] * y + g[6] * z < g[7] || g[8] * x + g[9] * y + g[10] * z < g[11] || g[12] * x + g[13] * y + g[14] * z < g[15] || g[16] * x + g[17] * y + g[18] * z < g[19])) side[i] = 0;
      if (d < b.r + NEAR && (d > -0.01 || side[i])) faces[many++] = g;
    }
    const touch = (x, y, z, r, id) => {
      let one = null, two = null, da = 0, db = 0;
      for (let i = 0; i < many; i++) {
        const g = faces[i], d = g[0] * x + g[1] * y + g[2] * z - g[3] - r;
        if (d > NEAR || d < -0.3 - r) continue;
        if (g[4] * x + g[5] * y + g[6] * z < g[7] - 0.003 || g[8] * x + g[9] * y + g[10] * z < g[11] - 0.003 || g[12] * x + g[13] * y + g[14] * z < g[15] - 0.003 || g[16] * x + g[17] * y + g[18] * z < g[19] - 0.003) continue;
        if (!one) { one = g; da = d; continue; }
        const same = g[0] * one[0] + g[1] * one[1] + g[2] * one[2];
        if (same > 0.9) { if (d > da) { one = g; da = d; } } else if (!two || d > db) { two = g; db = d; }
      }
      // Of two, the shallower is the one it came through. The other counts if it is hardly in.
      if (two && Math.max(-da, -db) > 0.05) { if (da < db) { one = two; da = db; } two = null; }
      if (one) this.see(b.id * 4096 + id * 2, x - one[0] * r, y - one[1] * r, z - one[2] * r, one[0], one[1], one[2], -da);
      if (two) this.see(b.id * 4096 + id * 2 + 1, x - two[0] * r, y - two[1] * r, z - two[2] * r, two[0], two[1], two[2], -db);
    };
    for (let i = 0, k = 0; i < l.length; i += 4, k += 3) touch(o[k], o[k + 1], o[k + 2], l[i + 3], i / 4);
    if (b.round) {
      // Something round touches where its rim is lowest, wherever that is just now.
      const a = Q.turn(b.q, b.round.axis);
      b.round.circles.forEach(([k, r], i) => {
        const c = V.mad(b.p, a, k);
        for (let n = 0; n < many; n++) {
          const g = faces[n], s = g[0] * a[0] + g[1] * a[1] + g[2] * a[2], t = [g[0] - a[0] * s, g[1] - a[1] * s, g[2] - a[2] * s], len = V.len(t);
          if (len < 0.08) continue;
          const x = c[0] - (t[0] * r) / len, y = c[1] - (t[1] * r) / len, z = c[2] - (t[2] * r) / len, d = g[0] * x + g[1] * y + g[2] * z - g[3];
          if (d > NEAR || d < -0.1 || g[4] * x + g[5] * y + g[6] * z < g[7] || g[8] * x + g[9] * y + g[10] * z < g[11] || g[12] * x + g[13] * y + g[14] * z < g[15] || g[16] * x + g[17] * y + g[18] * z < g[19]) continue;
          this.see(b.id * 4096 + 2000 + i * 64 + (Math.round(g[0] * 3) + 3) * 9 + Math.round(g[2] * 3), x, y, z, g[0], g[1], g[2], -d);
        }
      });
    }
    this.keep(b, null, b.grip);
  }
  /** Balls of `a` against the boards of `b`. */
  meet(a, b) {
    const { world: o, points: l } = a, R = b.R, p = b.p, { lo, hi } = b; let many = 0;
    // The middle of a, seen from b: tells on which side of a thin board it is.
    const ex = a.p[0] - p[0], ey = a.p[1] - p[1], ez = a.p[2] - p[2], mx = R[0] * ex + R[3] * ey + R[6] * ez, my = R[1] * ex + R[4] * ey + R[7] * ez, mz = R[2] * ex + R[5] * ey + R[8] * ez;
    const wide = a.r + NEAR;
    if (mx < lo[0] - wide || mx > hi[0] + wide || my < lo[1] - wide || my > hi[1] + wide || mz < lo[2] - wide || mz > hi[2] + wide) return;
    for (let i = 0, k = 0; i < l.length && many < 24; i += 4, k += 3) {
      const dx = o[k] - p[0], dy = o[k + 1] - p[1], dz = o[k + 2] - p[2], r = l[i + 3], e = r + NEAR, z = R[2] * dx + R[5] * dy + R[8] * dz;
      if (z < lo[2] - e || z > hi[2] + e) continue;
      const x = R[0] * dx + R[3] * dy + R[6] * dz, y = R[1] * dx + R[4] * dy + R[7] * dz;
      if (x < lo[0] - e || x > hi[0] + e || y < lo[1] - e || y > hi[1] + e) continue;
      let best = 1e9, bx = 0, by = 0, bz = 0;
      for (const g of b.parts) {
        const qx = x - g[0], qy = y - g[1], qz = z - g[2], far = g[15] + r + NEAR;
        if (qx * qx + qy * qy + qz * qz > far * far) continue;
        const u = qx * g[3] + qy * g[4] + qz * g[5], v = qx * g[6] + qy * g[7] + qz * g[8], w = qx * g[9] + qy * g[10] + qz * g[11];
        const au = Math.abs(u) - g[12], av = Math.abs(v) - g[13], aw = Math.abs(w) - g[14];
        if (au > r + NEAR || av > r + NEAR || aw > r + NEAR) continue;
        let nu = 0, nv = 0, nw = 0, d;
        if (au > 0 || av > 0 || aw > 0) {
          nu = au > 0 ? Math.sign(u) * au : 0; nv = av > 0 ? Math.sign(v) * av : 0; nw = aw > 0 ? Math.sign(w) * aw : 0;
          d = Math.hypot(nu, nv, nw); if (d < 1e-9) continue; nu /= d; nv /= d; nw /= d; d -= r;
        } else if (aw >= av - 0.03 && aw >= au - 0.03) {
          // Inside a board: out through the side where the rest of the other piece is.
          const side = (mx - g[0]) * g[9] + (my - g[1]) * g[10] + (mz - g[2]) * g[11], s = Math.abs(side) > g[14] ? Math.sign(side) : Math.sign(w) || 1; nw = s; d = s * w - g[14] - r;
        } else if (av > au) { nv = Math.sign(v) || 1; d = av - r; } else { nu = Math.sign(u) || 1; d = au - r; }
        if (d < best) { best = d; bx = nu * g[3] + nv * g[6] + nw * g[9]; by = nu * g[4] + nv * g[7] + nw * g[10]; bz = nu * g[5] + nv * g[8] + nw * g[11]; }
      }
      if (best > NEAR || best < -0.12) continue;
      const nx = R[0] * bx + R[1] * by + R[2] * bz, ny = R[3] * bx + R[4] * by + R[5] * bz, nz = R[6] * bx + R[7] * by + R[8] * bz;
      this.see((a.id * 4096 + i / 4) * 4096 + 5e13 + b.id, o[k] - nx * r, o[k + 1] - ny * r, o[k + 2] - nz * r, nx, ny, nz, -best); many++;
    }
    if (many) this.keep(a, b, Math.min(a.grip, b.grip));
  }
  /** Her feet: a post that shoves what lies loose. */
  feet(b) {
    const f = this.walker, { world: o, points: l } = b;
    if (!f || (b.p[0] - f.x) ** 2 + (b.p[1] - f.y) ** 2 > (b.r + 0.3) ** 2 || b.p[2] - b.r > f.z + 1.6 || b.p[2] + b.r < f.z) return;
    for (let i = 0, k = 0; i < l.length; i += 4, k += 3) {
      const dx = o[k] - f.x, dy = o[k + 1] - f.y, h = o[k + 2] - f.z, d = Math.hypot(dx, dy) || 1e-6, r = 0.17 + l[i + 3];
      if (h < -0.05 || h > 1.6 || d > r) continue;
      const nx = dx / d, ny = dy / d, s = b.v[0] * nx + b.v[1] * ny, want = Math.max(0, f.vx * nx + f.vy * ny) + Math.min(1, (r - d) * 6);
      // She gives way before a heavy thing does.
      if (s < want) { const j = Math.min((want - s) * b.m * 0.6, 2.2); this.push(b, [o[k], o[k + 1], o[k + 2]], [nx * j, ny * j, 0]); }
      return;
    }
  }

  /** One step of a sixtieth. `hits` then holds what struck hard: [body, other, place, normal, speed, push]. */
  step() {
    const { list, c } = this;
    this.hits.length = 0; this.n = 0;
    const up = list.filter((b) => !b.asleep); this.awake = up.length;
    if (!up.length) return;
    for (const b of up) { b.age += STEP; if (b.slack > 0) b.slack -= STEP; if (this.walker) this.feet(b); }
    for (const b of list) if (!b.asleep || b.world.used !== b.age) { this.spread(b); b.world.used = b.age; }
    for (const a of up) this.ground(a);
    const near = (this.near ??= new Float64Array(MOST_BODIES * 4)), many = list.length;
    for (let i = 0; i < many; i++) { const b = list[i]; near[i * 4] = b.p[0]; near[i * 4 + 1] = b.p[1]; near[i * 4 + 2] = b.p[2]; near[i * 4 + 3] = b.r + NEAR; }
    for (let i = 0; i < many; i++) for (let j = 0, a = list[i], ax = near[i * 4], ay = near[i * 4 + 1], az = near[i * 4 + 2], ar = near[i * 4 + 3], e = a.asleep ? 0 : many * 4; j < e; j += 4) {
      const x = ax - near[j], y = ay - near[j + 1], z = az - near[j + 2], r = ar + near[j + 3];
      if (x > r || x < -r || y > r || y < -r || x * x + y * y + z * z > r * r) continue;
      const b = list[j / 4];
      if (a === b || (!b.asleep && b.id < a.id) || (a.apart && a.apart === b.apart && a.age < 0.12) || ((a.slack > 0 || b.slack > 0) && a.tag && b.tag && a.tag[0].prop === b.tag[0].prop)) continue;
      const from = this.n;
      this.meet(a, b); this.meet(b, a);
      // What sleeps wakes when it is struck or loses its hold.
      if (b.asleep && this.n > from) { let hard = 0; for (let i = from; i < this.n; i++) hard = Math.max(hard, Math.abs(c[i * CONTACT + ROWS + 5])); if (hard * a.m > 0.25 && hard > 0.12) this.wake(b); }
    }
    // Great heaps are reckoned a little coarser.
    const n = this.n, S = this.s, subs = n > 420 ? SUBS - 1 : SUBS, dt = STEP / subs;
    for (let i = 0; i < n; i++) if (this.ib[i] === 0 && this.b[i] && !this.b[i].asleep) this.ib[i] = this.b[i].slot;
    for (let i = 0; i < n; i++) this.ready(i);
    const soft = this.soft(dt);
    for (const b of up) b.S.fill(0, 13, 19);
    for (let s = 0; s < subs; s++) {
      for (const b of up) {
        const T = b.S, g = b.wet ? GRAVITY * (1 - 1.9 * b.wet) : GRAVITY, k = 1 - dt * (0.06 + b.wet * 3), t = 1 - dt * (0.25 + b.roll + b.wet * 3);
        T[7] *= k; T[8] *= k; T[9] = T[9] * k - g * dt; T[10] *= t; T[11] *= t; T[12] *= t;
      }
      for (let i = 0; i < n; i++) { const o = i * CONTACT; if (c[o + ROWS + 2]) for (let r = 0; r < 3; r++) this.give(o + r * 16, this.ia[i] * BODY, this.ib[i] * BODY, c[o + ROWS + 2 + r]); }
      if (this.pins.length) this.hold(dt);
      this.pass(n, dt, soft.bias, soft.mass, soft.less);
      for (const b of up) {
        const T = b.S, fast = Math.hypot(T[10], T[11], T[12]); if (fast > 40) { T[10] *= 40 / fast; T[11] *= 40 / fast; T[12] *= 40 / fast; }
        for (let k = 0; k < 3; k++) { T[k] += T[7 + k] * dt; T[13 + k] += T[7 + k] * dt; T[16 + k] += T[10 + k] * dt; }
        const x = T[3], y = T[4], z = T[5], w = T[6], a = T[10], e = T[11], g = T[12], h = dt / 2, X = x + h * (a * w + e * z - g * y), Y = y + h * (e * w + g * x - a * z), Z = z + h * (g * w + a * y - e * x), W = w - h * (a * x + e * y + g * z), l = 1 / Math.sqrt(X * X + Y * Y + Z * Z + W * W);
        T[3] = X * l; T[4] = Y * l; T[5] = Z * l; T[6] = W * l;
      }
      this.pass(n, dt, 0, 1, 0);
    }
    // Bounce, and what struck hard.
    for (let i = 0; i < n; i++) {
      const o = i * CONTACT, came = c[o + ROWS + 5];
      if (c[o + ROWS + 6] <= 0 || came > -0.45) continue;
      const a = this.a[i], b = this.b[i];
      if (came < -0.7) {
        const A = this.ia[i] * BODY, B = this.ib[i] * BODY, v = this.along(o, A, B), was = c[o + ROWS + 2], now = Math.max(0, was - c[o + 14] * (v + came * a.spring));
        c[o + ROWS + 2] = now; this.give(o, A, B, now - was);
      }
      this.hits.push([a, b, [c[o + 56], c[o + 57], c[o + 58]], [c[o], c[o + 1], c[o + 2]], -came, c[o + ROWS + 6]]);
    }
    this.old.clear();
    for (let i = 0; i < n; i++) { const o = i * CONTACT + ROWS; if (c[o + 2] > 0) this.old.set(this.key[i], [c[o + 2], c[o + 3], c[o + 4]]); }
    for (const b of up) { this.pose(b); if (this.water) { const deep = this.water(b.p) - b.p[2]; b.wet = clamp(deep / 0.12 + 0.5, 0, 1) * (deep > -0.1 ? 1 : 0); } }
    // A nail that has worked to and fro for some seconds is out. Until then it takes some of the swing.
    let out = false;
    for (const p of this.pins) {
      if (p.a.asleep && (!p.b || p.b.asleep)) continue;
      const d = V.sub(p.a.w, p.b ? p.b.w : [0, 0, 0]), k = p.b && !p.b.asleep ? p.b.m / (p.a.m + p.b.m) : 1;
      for (let i = 0; i < 3; i++) { p.a.w[i] -= d[i] * 0.09 * k; if (k < 1) p.b.w[i] += d[i] * 0.09 * (1 - k); }
      if (p.a.still === 0 || (p.b && !p.b.asleep && p.b.still === 0)) p.tired += STEP;
      if (p.tired > 5) out = p.gone = true;
    }
    if (out) this.pins = this.pins.filter((p) => !p.gone);
    this.settle(up);
  }
  soft(dt) { const hertz = 30, z = 10, w = 2 * Math.PI * hertz, a = 2 * z + dt * w, b = dt * w * a, k = 1 / (1 + b); return { bias: w / a, mass: b * k, less: k }; }
  /** The three rows of a contact: along its way, and two across it for the grip. */
  ready(i) {
    const o = i * CONTACT, c = this.c, S = this.s, A = this.ia[i] * BODY, B = this.ib[i] * BODY, nx = c[o], ny = c[o + 1], nz = c[o + 2];
    let tx, ty, tz; if (Math.abs(nz) < 0.7) { const l = Math.hypot(nx, ny); tx = ny / l; ty = -nx / l; tz = 0; } else { const l = Math.hypot(ny, nz); tx = 0; ty = nz / l; tz = -ny / l; }
    c[o + 16] = tx; c[o + 17] = ty; c[o + 18] = tz; c[o + 32] = ny * tz - nz * ty; c[o + 33] = nz * tx - nx * tz; c[o + 34] = nx * ty - ny * tx;
    const ax = c[o + 56] - S[A], ay = c[o + 57] - S[A + 1], az = c[o + 58] - S[A + 2], bx = c[o + 56] - S[B], by = c[o + 57] - S[B + 1], bz = c[o + 58] - S[B + 2];
    for (let r = o; r < o + 48; r += 16) {
      const x = c[r], y = c[r + 1], z = c[r + 2], p = ay * z - az * y, q = az * x - ax * z, s = ax * y - ay * x, J = A + 20;
      c[r + 3] = p; c[r + 4] = q; c[r + 5] = s;
      const P = S[J] * p + S[J + 1] * q + S[J + 2] * s, R = S[J + 3] * p + S[J + 4] * q + S[J + 5] * s, U = S[J + 6] * p + S[J + 7] * q + S[J + 8] * s;
      c[r + 6] = P; c[r + 7] = R; c[r + 8] = U;
      let k = S[A + 19] + p * P + q * R + s * U;
      if (B) {
        const p = by * z - bz * y, q = bz * x - bx * z, s = bx * y - by * x, J = B + 20, P = S[J] * p + S[J + 1] * q + S[J + 2] * s, R = S[J + 3] * p + S[J + 4] * q + S[J + 5] * s, U = S[J + 6] * p + S[J + 7] * q + S[J + 8] * s;
        c[r + 9] = p; c[r + 10] = q; c[r + 11] = s; c[r + 12] = P; c[r + 13] = R; c[r + 15] = U; k += S[B + 19] + p * P + q * R + s * U;
      } else c[r + 9] = c[r + 10] = c[r + 11] = c[r + 12] = c[r + 13] = c[r + 15] = 0;
      c[r + 14] = 1 / k;
    }
  }
  give(r, A, B, j) {
    const c = this.c, S = this.s, x = c[r] * j, y = c[r + 1] * j, z = c[r + 2] * j, m = S[A + 19];
    S[A + 7] += x * m; S[A + 8] += y * m; S[A + 9] += z * m; S[A + 10] += c[r + 6] * j; S[A + 11] += c[r + 7] * j; S[A + 12] += c[r + 8] * j;
    if (B) { const m = S[B + 19]; S[B + 7] -= x * m; S[B + 8] -= y * m; S[B + 9] -= z * m; S[B + 10] -= c[r + 12] * j; S[B + 11] -= c[r + 13] * j; S[B + 12] -= c[r + 15] * j; }
  }
  along(r, A, B) {
    const c = this.c, S = this.s;
    let s = S[A + 7] * c[r] + S[A + 8] * c[r + 1] + S[A + 9] * c[r + 2] + S[A + 10] * c[r + 3] + S[A + 11] * c[r + 4] + S[A + 12] * c[r + 5];
    if (B) s -= S[B + 7] * c[r] + S[B + 8] * c[r + 1] + S[B + 9] * c[r + 2] + S[B + 10] * c[r + 9] + S[B + 11] * c[r + 10] + S[B + 12] * c[r + 11];
    return s;
  }
  /** Once over all contacts. With `bias` they are also pushed apart. */
  pass(n, dt, bias, mass, less) {
    const c = this.c, S = this.s, { ia, ib } = this;
    // The floor comes last, so it has the last word.
    for (let i = n - 1; i >= 0; i--) {
      const o = i * CONTACT, A = ia[i] * BODY, B = ib[i] * BODY;
      let gap = c[o + 48] + S[A + 13] * c[o] + S[A + 14] * c[o + 1] + S[A + 15] * c[o + 2] + S[A + 16] * c[o + 3] + S[A + 17] * c[o + 4] + S[A + 18] * c[o + 5];
      if (B) gap -= S[B + 13] * c[o] + S[B + 14] * c[o + 1] + S[B + 15] * c[o + 2] + S[B + 16] * c[o + 9] + S[B + 17] * c[o + 10] + S[B + 18] * c[o + 11];
      const was = c[o + 50];
      let add = 0, k = 1, l = 0;
      if (gap > 0) add = gap / dt; else if (bias) { add = Math.max(bias * Math.min(0, gap + SLOP), -1.6); k = mass; l = less; }
      const now = Math.max(0, was - c[o + 14] * k * (this.along(o, A, B) + add) - l * was);
      c[o + 50] = now; if (now > c[o + 54]) c[o + 54] = now;
      if (now !== was) this.give(o, A, B, now - was);
      if (now === 0 && c[o + 51] === 0 && c[o + 52] === 0) continue;
      const most = c[o + 49] * now;
      for (let r = 1; r < 3; r++) {
        const R = o + r * 16, t = c[o + 50 + r]; let q = t - c[R + 14] * this.along(R, A, B);
        q = q > most ? most : q < -most ? -most : q;
        c[o + 50 + r] = q; if (q !== t) this.give(R, A, B, q - t);
      }
    }
  }
  /** The pins. One that is asked too much lets go. */
  hold(dt) {
    for (const p of this.pins) {
      const { a, b } = p;
      if (a.asleep && (!b || b.asleep)) continue;
      const ra = Q.turn(a.q, p.la), at = V.add(a.p, ra), rb = b ? Q.turn(b.q, p.lb) : [0, 0, 0], to = b ? V.add(b.p, rb) : p.lb, off = V.sub(at, to);
      for (let k = 0; k < 2; k++) for (const d of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
        const va = V.add(a.v, V.cross(a.w, ra)), vb = b ? V.add(b.v, V.cross(b.w, rb)) : [0, 0, 0], s = V.dot(V.sub(va, vb), d) + V.dot(off, d) * 14;
        const arm = (e, r) => { const x = V.cross(r, d), J = e.J; return e.im + x[0] * (J[0] * x[0] + J[1] * x[1] + J[2] * x[2]) + x[1] * (J[3] * x[0] + J[4] * x[1] + J[5] * x[2]) + x[2] * (J[6] * x[0] + J[7] * x[1] + J[8] * x[2]); };
        const mass = 1 / (arm(a, ra) + (b && !b.asleep ? arm(b, rb) : 0)), j = -s * mass; p.j = V.mad(p.j, d, j);
        this.nudge(a, ra, V.mul(d, j)); if (b && !b.asleep) this.nudge(b, rb, V.mul(d, -j));
      }
      // It turns stiffly round its nail.
      const k = Math.exp(-dt * p.stiff * 6), wb = b ? b.w : [0, 0, 0]; a.w.set(V.add(wb, V.mul(V.sub(a.w, wb), k)));
      p.most = Math.max(p.most || 0, V.len(p.j)); if (V.len(p.j) > p.load) p.gone = true; p.j = [0, 0, 0];
    }
    if (this.pins.some((p) => p.gone)) { for (const p of this.pins) if (p.gone) this.loosened?.(p); this.pins = this.pins.filter((p) => !p.gone); }
  }
  nudge(b, r, j) { const t = V.cross(r, j), { J, v, w, im } = b; for (let k = 0; k < 3; k++) { v[k] += j[k] * im; w[k] += J[k * 3] * t[0] + J[k * 3 + 1] * t[1] + J[k * 3 + 2] * t[2]; } }
  /** What has been quiet for half a second sleeps, together with all it touches. */
  settle(up) {
    const root = new Map(up.map((b) => [b, b])), find = (b) => { while (root.get(b) !== b) { root.set(b, root.get(root.get(b))); b = root.get(b); } return b; };
    for (const b of up) {
      const v = V.dot(b.v, b.v), w = V.dot(b.w, b.w), old = 1 + 3 * smooth(1, 4, b.calm);
      b.still = v < 0.0025 * old && w < 0.02 * old ? b.still + STEP : 0; b.next = [];
      // Small shivers die sooner than great swings, and the longer they last the sooner.
      b.calm = v < 0.06 && w < 1.2 ? b.calm + STEP : 0;
      // What shakes on one spot and gets nowhere for most of a second is at rest too.
      if (!b.was || b.age - b.was[7] > 0.7) {
        const o = b.was, d = o ? Math.abs(b.p[0] - o[0]) + Math.abs(b.p[1] - o[1]) + Math.abs(b.p[2] - o[2]) + b.r * 2 * Math.sqrt(Math.max(0, 1 - (b.q[0] * o[3] + b.q[1] * o[4] + b.q[2] * o[5] + b.q[3] * o[6]) ** 2)) : 9;
        b.stuck = d < 0.014 ? 1 : d < 0.04 && b.age > 4 ? 1 : 0; b.was = [...b.p, ...b.q, b.age];
      }
      if (b.stuck && v < 0.05 && w < 2) b.still = Math.max(b.still, 0.5);
      // The bent end of a stave would rock on its belly for ever.
      if (b.stuck && b.age > 2) for (let i = 0; i < 3; i++) { b.v[i] *= 0.94; b.w[i] *= 0.9; }
      if (v < 0.012 * old && w < 0.12 * old) { const k = 0.95 - 0.04 * old; for (let i = 0; i < 3; i++) { b.v[i] *= k + 0.02; b.w[i] *= k; } }
    }
    const join = (a, b) => { if (root.has(a) && b && root.has(b)) root.set(find(a), find(b)); };
    for (let i = 0; i < this.n; i++) if (this.c[i * CONTACT + ROWS + 2] > 0) { const a = this.a[i], b = this.b[i]; join(a, b); if (b) { a.next?.push(b); b.next?.push(a); } }
    for (const p of this.pins) { join(p.a, p.b); p.a.next?.push(p.b); if (p.b) p.b.next?.push(p.a); }
    // A heap sleeps when all of it is quiet. One or two that still shiver, and get nowhere, do not keep a great heap up.
    const heaps = new Map();
    for (const b of up) {
      const r = find(b); let h = heaps.get(r); if (!h) heaps.set(r, (h = [0, 0, false])); h[0]++;
      if (b.still <= 0.45) { h[1]++; if (b.age < 2.5 || b.calm < 0.4 || V.dot(b.v, b.v) > 0.01 || V.dot(b.w, b.w) > 0.3) h[2] = true; }
    }
    const rests = ([all, up, wild]) => !up || (!wild && up <= all * 0.12);
    for (const b of up) if (rests(heaps.get(find(b)))) { b.asleep = true; b.S.fill(0, 7, 13); b.touch = [...new Set(b.next.filter(Boolean))]; for (const t of b.touch) if (t.asleep && !t.touch.includes(b)) t.touch.push(b); }
  }
}
// Crates and barrels, made of the pieces a cooper and a crate maker would use, held
// together by nails and hoops that can bear so much and no more. A push goes into the
// piece it meets, from there into what holds that piece, and what cannot bear it lets
// go. Whatever still holds together afterwards is one body. So a cracked crate and a
// heap of boards are the same thing at different times.
//
// A piece lies in its own frame: x across the grain, y along it, z out of the prop.
const TEXELS = 16, ROW_PIECES = 256, PIECE_ROWS = 16, MOST_PIECES = ROW_PIECES * PIECE_ROWS, HOLES = 6;
const FLAT = 0, STAVE = 1, RING = 2, HEAD = 3, BALL = 4;
const WEIGHT = { wood: 560, iron: 7800, paper: 700 };
/** The bullet weighs 4.7 g and comes with 317 m/s. This much more is put in for the look of it. */
const PUNCH = 2.2;
// Long stretches of single planks in the timber picture, two metres a side: across, from, to.
const PLANKS = [[0.095, 0.83, 2.71], [0.655, 1.92, 3.8], [1.17, 0.09, 1.96], [1.525, 0.19, 2.06], [1.7125, 1.05, 2.9], [0.9925, 0.68, 2.53]];
const TINT = { oak: [0x7a, 0x55, 0x40], wood: [0x91, 0x60, 0x3b], steel: [0x65, 0x63, 0x5d], hoop: [0x49, 0x45, 0x40], paper: [0xc6, 0xb6, 0x93], stave: [0x8a, 0x60, 0x40] };

class Props {
  constructor(bodies, chance, table, { small = false, say = () => {}, bits = null } = {}) {
    Object.assign(this, { bodies, chance, say, bits, small, table, most: small ? 90 : 260 });
    this.data = new Float32Array(MOST_PIECES * TEXELS * 4); this.dirty = new Set(); this.pieces = Array(MOST_PIECES).fill(null);
    bodies.loosened = (p) => this.gaveWay(p);
    this.build();
  }
  build() {
    this.chance.seed(77); this.list = []; this.loose = []; this.later = []; this.free = Array.from({ length: MOST_PIECES }, (_, i) => MOST_PIECES - 1 - i); this.pieces.fill(null); this.touched = false; this.busy = 0;
    this.list = this.table.map((t, i) => (t[0] === "barrel" ? this.barrel(i, t) : this.crate(i, t)));
  }
  reset() { this.bodies.clear(); this.build(); }

  // ---- making them
  prop(index, kind, [, x, y, z, yaw], size) { return { index, kind, at: [x, y, z], q: Q.axis([0, 0, 1], yaw), size, pieces: [], broken: false, whole: true, r: Math.hypot(...size) / 2 }; }
  piece(prop, { shape = FLAT, at, x, y, L, W, T, bend = 0, off = 0, tint, layer = 4, stuff = "wood", flags = 0, inset = 0, uv = null, part }) {
    const c = this.chance, id = this.free.pop(), [px, from, to] = PLANKS[Math.floor(c.one() * PLANKS.length)], k = c.in(0.82, 1.12), warm = c.in(-0.03, 0.03);
    const p = { id, prop, shape, at, q: Q.frame(x, y, V.cross(x, y)), L, W, T, bend, off, layer, stuff, flags, inset, part, lo: -L / 2, hi: L / 2, endLo: 0, endHi: 0, holes: [], bonds: [], body: null, own: 0, fade: 0,
      tint: tint.map((v, i) => clamp((v / 255) * k * (1 + (1 - i) * warm))), uv: uv || [px + c.in(-0.01, 0.01), c.in(from + L / 2, Math.max(from + L / 2 + 0.01, to - L / 2))] };
    p.mass = L * W * T * WEIGHT[stuff]; p.bends = shape === STAVE ? 0.074 : 0.07;
    this.pieces[id] = p; prop.pieces.push(p);
    return p;
  }
  bond(a, b, at, load) { const o = { a, b, at, load: load * this.chance.in(0.8, 1.25), full: load }; a.bonds.push(o); b.bonds.push(o); return o; }
  crate(index, t) {
    const [w, d, h] = [t[5] || 0.71, t[6] || 0.57, t[7] || 0.56], prop = this.prop(index, "crate", t, [w, d, h]), c = this.chance, X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1], X_ = [-1, 0, 0], Y_ = [0, -1, 0];
    const T = 0.014, B = 0.028, high = 0.072, wall = 0.022, gap = 0.004, posts = {}, rails = {};
    const plank = (o) => this.piece(prop, { T, tint: TINT.oak, flags: 1, inset: 0.034, ...o }), batten = (o) => this.piece(prop, { T: B, tint: TINT.wood, flags: 1, inset: 0.03, ...o });
    for (const s of [-1, 1]) for (const e of [0, 1]) {
      const z = e ? h - high / 2 : high / 2;
      rails["y" + s + e] = batten({ part: "rail", at: [0, s * (d / 2 - 0.001), z], x: s < 0 ? Z : [0, 0, -1], y: X, L: w + 0.018, W: high });
      rails["x" + s + e] = batten({ part: "rail", at: [s * (w / 2 - 0.001), 0, z], x: s > 0 ? Z : [0, 0, -1], y: Y, L: d - 0.034, W: high });
    }
    for (const s of [-1, 1]) for (const e of [-1, 1]) posts["" + s + e] = batten({ part: "post", at: [e * (w / 2 - 0.035), s * (d / 2 - 0.001), h / 2], x: s < 0 ? X : X_, y: Z, L: h - 2 * high - 0.004, W: 0.068 });
    // Walls, lid and floor.
    const rows = Math.max(3, Math.round((h - 0.03) / 0.115)), tall = (h - 0.036) / rows, across = Math.max(3, Math.round((d - 0.05) / 0.115)), deep = (d - 0.046) / across;
    for (const s of [-1, 1]) for (let i = 0; i < rows; i++) {
      const z = 0.018 + (i + 0.5) * tall;
      const a = plank({ part: "wall", at: [c.in(-0.002, 0.002), s * (d / 2 - wall), z], x: s < 0 ? Z : [0, 0, -1], y: X, L: w - 0.03, W: tall - gap }), b = plank({ part: "wall", at: [s * (w / 2 - wall), c.in(-0.002, 0.002), z], x: s > 0 ? Z : [0, 0, -1], y: Y, L: d - 0.062, W: tall - gap });
      for (const e of [-1, 1]) { this.bond(a, posts["" + s + e], [e * (w / 2 - 0.035), s * (d / 2 - 0.015), z], 2.4); this.bond(b, posts["" + e + s], [s * (w / 2 - wall), e * (d / 2 - 0.035), z], 2.4); }
      if (i === 0 || i === rows - 1) { this.bond(a, rails["y" + s + (i ? 1 : 0)], [0, s * (d / 2 - 0.015), z], 2.6); this.bond(b, rails["x" + s + (i ? 1 : 0)], [s * (w / 2 - 0.015), 0, z], 2.6); }
    }
    const lid = [];
    for (const e of [0, 1]) for (let i = 0; i < across; i++) {
      const y = -d / 2 + 0.023 + (i + 0.5) * deep, a = plank({ part: e ? "lid" : "floor", at: [0, y, e ? h - 0.0155 : 0.0095], x: e ? Y_ : Y, y: X, L: w - 0.032, W: deep - gap });
      for (const s of [-1, 1]) this.bond(a, rails["x" + s + e], [s * (w / 2 - 0.02), y, e ? h - 0.02 : 0.02], e ? 1.8 : 2.8);
      if (i === 0 || i === across - 1) this.bond(a, rails["y" + (i ? 1 : -1) + e], [0, y, e ? h - 0.02 : 0.02], 2);
      if (e) lid.push(a);
    }
    for (const s of [-1, 1]) for (const e of [0, 1]) for (const k of [-1, 1]) { this.bond(rails["y" + s + e], posts["" + s + k], [k * (w / 2 - 0.035), s * d / 2, e ? h - high : high], 5.5); this.bond(rails["x" + k + e], posts["" + s + k], [k * (w / 2 - 0.01), s * (d / 2 - 0.02), e ? h - high : high], 5.5); }
    // A brace across the front, and steel bands that fold over the lid.
    const run = [w - 0.17, h - 2 * high - 0.03], l = Math.hypot(...run), a = [run[0] / l, 0, run[1] / l], brace = batten({ part: "brace", at: [0, -d / 2 - 0.002, h / 2], x: V.cross(a, Y_), y: a, L: l - 0.03, W: 0.066, T: 0.022 });
    this.bond(brace, posts["-1-1"], [-w / 2 + 0.09, -d / 2, high + 0.03], 3.2); this.bond(brace, posts["-11"], [w / 2 - 0.09, -d / 2, h - high - 0.03], 3.2);
    for (const s of [-1, 1]) {
      const strap = (o) => this.piece(prop, { part: "band", W: 0.038, T: 0.0028, tint: TINT.steel, layer: 0, stuff: "iron", flags: 4, inset: 0.02, uv: [c.in(0, 2), c.in(0, 2)], ...o }), x = s * w * 0.28, top = strap({ at: [x, 0, h - 0.007], x: X_, y: Y, L: d + 0.032 });
      for (const i of [0, Math.floor(across / 2), across - 1]) this.bond(top, lid[i], [x, lid[i].at[1], h - 0.01], 2.2);
      for (const e of [-1, 1]) { const side = strap({ at: [x, e * (d / 2 + 0.0145), h / 2 - 0.004], x: e < 0 ? X : X_, y: Z, L: h - 0.02 }); this.bond(side, top, [x, e * d / 2, h - 0.01], 3); for (const k of [0, 1]) this.bond(side, rails["y" + e + k], [x, e * (d / 2 + 0.01), k ? h - 0.03 : 0.03], 2.4); }
    }
    const ticket = this.piece(prop, { part: "ticket", at: [-0.01, lid[Math.floor(across / 2)].at[1], h - 0.0072], x: V.unit([1, 0.09, 0]), y: V.unit([-0.09, 1, 0]), L: Math.min(0.105, deep * 0.95), W: 0.15, T: 0.0009, tint: TINT.paper, layer: 9, stuff: "paper", uv: [0.125, 0.875] });
    this.bond(ticket, lid[Math.floor(across / 2)], ticket.at, 0.5);
    prop.boards = prop.pieces.filter((p) => p.part === "wall" || p.part === "brace").length;
    return this.stand(prop);
  }
  barrel(index, t) {
    const h = 0.83, r = 0.29, R = r * 1.11, n = 18, prop = this.prop(index, "barrel", t, [2 * R + 0.02, 2 * R + 0.02, h]), c = this.chance, T = 0.022, staves = [], hoops = [], bung = Math.floor(c.one() * n);
    prop.round = { r, R }; prop.staves = staves; prop.hoops = hoops;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 2 * Math.PI, out = [Math.cos(a), Math.sin(a), 0];
      staves.push(this.piece(prop, { part: "stave", shape: STAVE, at: [out[0] * (R - T / 2), out[1] * (R - T / 2), h / 2], x: [-out[1], out[0], 0], y: [0, 0, 1], L: h, W: (2 * Math.PI * R) / n - 0.0014, T, bend: R - r, off: R, tint: TINT.stave, flags: i === bung ? 2 : 0 }));
    }
    [0.05, 0.25, 0.72, 0.93].forEach((k) => {
      const z = h * k + 0.004, f = (2 * z) / h - 1, q = r + (R - r) * (1 - f * f) + 0.0022, o = this.piece(prop, { part: "hoop", shape: RING, at: [0, 0, z], x: [1, 0, 0], y: [0, 1, 0], L: 2 * Math.PI * q, W: 0.04, T: 0.0036, bend: q, off: 0, tint: TINT.hoop, layer: 0, stuff: "iron", flags: 4, uv: [c.in(0, 2), c.in(0, 2)] });
      o.turned = c.in(0, 6.28); o.q = Q.axis([0, 0, 1], o.turned); o.high = z > h / 2;
      hoops.push(o);
      for (const s of staves) this.bond(o, s, [s.at[0], s.at[1], z], 7);
    });
    // Five boards make a head. They sit in a groove of the staves.
    for (const e of [0, 1]) {
      const rh = r - 0.017, turn = c.in(0, 3.14), u = [Math.cos(turn), Math.sin(turn), 0], v = [-u[1], u[0], 0], wide = (2 * rh) / 5, row = [];
      for (let i = 0; i < 5; i++) {
        const o = (i - 2) * wide, edge = Math.max(0, Math.abs(o) - wide / 2), L = 2 * Math.sqrt(rh * rh - edge * edge), z = e ? h - 0.045 : 0.045, x = e ? u : V.mul(u, -1), b = this.piece(prop, { part: "head", shape: HEAD, at: V.add(V.mul(u, o), [0, 0, z]), x, y: v, L, W: wide - 0.0014, T: 0.017, bend: rh, off: e ? o : -o, tint: TINT.stave });
        for (const s of [-1, 1]) { const p = V.add(V.mul(u, o), V.mul(v, (s * L) / 2)), near = [...staves].sort((a, b) => V.len(V.sub([a.at[0], a.at[1], 0], p)) - V.len(V.sub([b.at[0], b.at[1], 0], p))).slice(0, 2); for (const n of near) this.bond(b, n, [p[0], p[1], z], 2.6); }
        if (i) this.bond(b, row[i - 1], [u[0] * (o - wide / 2), u[1] * (o - wide / 2), z], 2);
        row.push(b);
      }
    }
    return this.stand(prop);
  }
  /** As it stands in the city: one sleeping body. */
  stand(prop) {
    prop.many = prop.pieces.length; prop.opened = false;
    this.embody(prop.pieces, { at: prop.at, q: prop.q, asleep: true });
    prop.body = prop.pieces[0].body;
    for (const p of prop.pieces) this.write(p);
    return prop;
  }

  /** What lay on a crate, as single things that can roll away: [[place, tint]], in the city's metres. */
  spill(prop, fruit, asleep) {
    if (prop.spilt) return;
    prop.spilt = { index: prop.index, kind: "fruit", at: prop.at, q: prop.q, size: prop.size, pieces: [], bonds: [] };
    const c = this.chance;
    for (const [at, tint] of fruit) {
      if (!this.free.length) return;
      const r = c.in(0.056, 0.063), p = this.piece(prop.spilt, { part: "fruit", shape: BALL, at: [0, 0, 0], x: V.unit([1, c.in(-0.9, 0.9), 0]), y: [0, 0, 1], L: 2 * r, W: 2 * r, T: 2 * r, tint, layer: 3, stuff: "fruit" });
      p.q = Q.mul(Q.axis([c.in(-1, 1), 1, 0], c.in(-0.3, 0.3)), p.q); p.mass = 0.26; p.own = 1; p.wide = r;
      const b = this.embody([p], { at: [at[0], at[1], at[2] + r], q: Q.one(), asleep }); if (b) this.loose.push(b);
      this.write(p);
    }
    if (asleep && prop.body) { const own = prop.spilt.pieces.map((p) => p.body); prop.body.touch.push(...own); for (const b of own) b.touch.push(prop.body); }
    this.thin();
  }

  // ---- bodies from pieces
  /** The box of a piece, or some for a hoop, in the frame of the prop. */
  boxes(p) {
    if (p.shape === BALL) { const h = p.wide * 0.62; return [{ at: p.at, q: p.q, half: [h, h, h], mass: p.mass }]; }
    if (p.shape === RING) return Array.from({ length: 12 }, (_, i) => { const a = ((i + 0.5) / 12) * 6.2832, o = [Math.cos(a) * p.bend, Math.sin(a) * p.bend, 0]; return { at: V.add(p.at, Q.turn(p.q, o)), q: Q.mul(p.q, Q.axis([0, 0, 1], a + Math.PI / 2)), half: [p.bend * 0.262, p.T / 2, p.W / 2], mass: p.mass / 12 }; });
    const mid = (p.lo + p.hi) / 2, half = (p.hi - p.lo) / 2, share = (2 * half) / p.L, sag = p.shape === STAVE ? -p.bend * (2 * mid / p.L) ** 2 : 0, thick = p.shape === STAVE ? p.T / 2 + p.bend * share * share * 0.4 : p.T / 2;
    const tilt = p.shape === STAVE ? Math.atan((-8 * p.bend * mid) / p.L ** 2) : 0, wide = (p.W / 2) * (p.shape === HEAD ? 0.97 : 1);
    return [{ at: V.add(p.at, Q.turn(p.q, [0, mid, sag])), q: Q.mul(p.q, Q.axis([1, 0, 0], tilt)), half: [wide, half, thick], mass: p.mass * share }];
  }
  /** Where it can touch: small balls along both edges. */
  balls(p, fine) {
    const out = [], put = (x, y, z, r) => { const o = V.add(p.at, Q.turn(p.q, [x, y, z])); out.push([...o, r]); };
    if (p.shape === RING) { for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.2832; for (const s of [-1, 1]) put(Math.cos(a) * p.bend, Math.sin(a) * p.bend, s * (p.W / 2 - 0.002), 0.003); } return out; }
    if (p.shape === BALL) return [[...p.at, p.wide]];
    const l = p.hi - p.lo, r = Math.max(0.003, p.T / 2), n = fine ? Math.max(1, Math.ceil(l / 0.13)) : 1, wide = p.shape === HEAD ? 0.6 : 1;
    for (let i = 0; i <= n; i++) { const y = p.lo + Math.min(r, l / 3) + (i / n) * (l - 2 * Math.min(r, l / 3)), s = p.shape === STAVE ? -p.bend * (2 * y / p.L) ** 2 : 0, k = i === 0 || i === n ? wide : 1; for (const e of [-1, 1]) put(e * Math.max(0, (p.W / 2) * k - r), y, s, r); }
    return out;
  }
  embody(pieces, { at, q, v, w, asleep = false }) {
    const single = pieces.length === 1, parts = pieces.flatMap((p) => this.boxes(p));
    let points = pieces.flatMap((p) => this.balls(p, pieces.length < 5));
    if (points.length > 40) {
      // Of many only those that stick out in some direction can touch anything.
      const keep = new Set();
      for (let i = 0; i < 90; i++) { const z = 1 - (2 * i + 1) / 90, r = Math.sqrt(1 - z * z), a = i * 2.39996, d = [Math.cos(a) * r, Math.sin(a) * r, z * 1.4]; let best = -1e9, at = 0; points.forEach((p, k) => { const s = p[0] * d[0] + p[1] * d[1] + p[2] * d[2] + p[3]; if (s > best + 1e-5) { best = s; at = k; } }); keep.add(at); }
      points = [...keep].map((k) => points[k]);
    }
    let round = null;
    const one = pieces[0];
    if (single && one.shape === RING) round = { axis: Q.turn(one.q, [0, 0, 1]), circles: [[V.dot(one.at, Q.turn(one.q, [0, 0, 1])) - one.W / 2, one.bend + 0.002], [V.dot(one.at, Q.turn(one.q, [0, 0, 1])) + one.W / 2, one.bend + 0.002]] };
    else if (one.prop.round && pieces.filter((p) => p.part === "stave" && p.hi - p.lo > 0.7).length > 13) { const { r, R } = one.prop.round, h = one.prop.size[2]; round = { axis: [0, 0, 1], circles: [[0.002, r + 0.001], [h * 0.05, r + 0.012], [h / 2, R + 0.001], [h * 0.95, r + 0.012], [h - 0.002, r + 0.001]] }; }
    const iron = pieces.every((p) => p.stuff === "iron"), body = this.bodies.add({ parts, points, round, at, q, v, w, asleep, grip: iron ? 0.36 : 0.52, spring: iron ? 0.3 : 0.14, roll: one.shape === BALL ? 2.2 : 0, tag: [...pieces] });
    if (!body) { for (const p of pieces) this.drop(p); return null; }
    for (const p of pieces) p.body = body;
    return body;
  }

  // ---- the numbers the graphics card reads
  write(p) {
    const d = this.data, o = p.id * TEXELS * 4, b = p.body, m = p.prop;
    if (!b) return;
    const from = this.bodies.origin(b), at = V.add(from, Q.turn(b.q, p.at)), q = Q.mul(b.q, p.q);
    d[o] = at[0]; d[o + 1] = at[1]; d[o + 2] = at[2]; d[o + 3] = p.shape; d[o + 4] = q[0]; d[o + 5] = q[1]; d[o + 6] = q[2]; d[o + 7] = q[3];
    d.set([p.L, p.W, p.T, p.bend, ...p.tint, p.layer, ...p.uv, p.off, p.fade, p.lo, p.hi, p.endLo, p.endHi, m.index, p.own, p.holes.length, p.flags, ...p.at, p.inset, ...p.q, ...m.size, m.kind === "barrel" ? 1 : 0], o + 8);
    p.holes.forEach((h, i) => d.set([h.x, h.y, h.size * h.side, h.layer], o + 40 + i * 4));
    this.dirty.add(Math.floor(p.id / ROW_PIECES));
  }
  drop(p) { if (this.pieces[p.id] !== p) return; this.pieces[p.id] = null; this.free.push(p.id); p.gone = true; const i = p.prop.pieces.indexOf(p); if (i >= 0) p.prop.pieces.splice(i, 1); }

  // ---- a shot
  /** The first piece in the way: { far, piece, x, y, side, at, normal } or null. */
  trace(from, way, far, skip = null) {
    let best = null, end = far;
    for (const b of this.bodies.list) {
      if (!b.tag) continue;
      const d = V.sub(b.p, from), t = V.dot(d, way);
      if (t < -b.r || t - b.r > end || V.dot(d, d) - t * t > b.r * b.r) continue;
      const o = this.bodies.origin(b), q = Q.back(b.q), f = Q.turn(q, V.sub(from, o)), w = Q.turn(q, way);
      for (const p of b.tag) {
        if (p.gone || p === skip?.piece) continue;
        const h = this.cross(p, f, w, end);
        if (h && h.far > 1e-4) { end = h.far; best = { ...h, piece: p, body: b }; }
      }
    }
    if (!best) return null;
    const { piece: p, body: b } = best;
    best.at = V.mad(from, way, best.far); best.normal = Q.turn(b.q, Q.turn(p.q, best.n)); best.on = p.stuff === "iron" ? "tin" : p.stuff === "fruit" ? "fruit" : "wood"; best.prop = p.prop;
    return best;
  }
  cross(p, from, way, end) {
    const q = Q.back(p.q), f = Q.turn(q, V.sub(from, p.at)), w = Q.turn(q, way);
    if (p.shape === BALL) { const b = V.dot(f, w), D = b * b - V.dot(f, f) + p.wide * p.wide, t = -b - Math.sqrt(Math.max(0, D)); return D > 0 && t > 0 && t < end ? { far: t, x: 0, y: 0, side: 0, n: V.unit(V.mad(f, w, t)) } : null; }
    if (p.shape === RING) {
      const a = w[0] * w[0] + w[1] * w[1], b = f[0] * w[0] + f[1] * w[1], R = p.bend, c = f[0] * f[0] + f[1] * f[1] - R * R, D = b * b - a * c;
      if (a < 1e-9 || D < 0) return null;
      for (const s of [-1, 1]) { const t = (-b + s * Math.sqrt(D)) / a, z = f[2] + w[2] * t; if (t > 0 && t < end && Math.abs(z) < p.W / 2) { const x = (f[0] + w[0] * t) / R, y = (f[1] + w[1] * t) / R, k = -s; return { far: t, x: z, y: Math.atan2(y, x) * R, side: k, n: [x * k, y * k, 0] }; } }
      return null;
    }
    if (Math.abs(w[2]) > 0.03) {
      const side = w[2] < 0 ? 1 : -1; let t = 0;
      // The bend of a stave: a few rounds are enough.
      for (let i = 0; i < 4; i++) { const x = f[0] + w[0] * t, y = f[1] + w[1] * t, z = (side * p.T) / 2 + (p.shape === STAVE && Math.abs(y) < p.L ? -p.bend * (2 * y / p.L) ** 2 - (x * x) / (2 * p.off) : 0); t = (z - f[2]) / w[2]; }
      const x = f[0] + w[0] * t, y = f[1] + w[1] * t;
      if (t > 0 && t < end && Math.abs(x) < p.W / 2 && y > p.lo && y < p.hi && !(p.shape === HEAD && Math.hypot(x + p.off, y) > p.bend)) {
        // Through a hole that is there already it flies on.
        for (const h of p.holes) if (Math.hypot(h.x - x, h.y - y) < h.size * 0.07) return null;
        return { far: t, x, y, side, n: [0, 0, side] };
      }
    }
    // The narrow sides.
    for (const [k, lo, hi] of [[0, -p.W / 2, p.W / 2], [1, p.lo, p.hi]]) {
      if (Math.abs(w[k]) < 1e-6) continue;
      const t = ((w[k] > 0 ? lo : hi) - f[k]) / w[k], u = V.mad(f, w, t);
      if (t > 0 && t < end && Math.abs(u[2] + (p.shape === STAVE ? p.bend * (2 * u[1] / p.L) ** 2 : 0)) < p.T / 2 && (k ? Math.abs(u[0]) < p.W / 2 : u[1] > p.lo && u[1] < p.hi)) { const n = [0, 0, 0]; n[k] = w[k] > 0 ? -1 : 1; return { far: t, x: u[0], y: u[1], side: 0, n }; }
    }
    return null;
  }
  /** A bullet meets a piece. `power` is what is left of it, 1 when fresh. Returns what is left behind the piece. */
  shoot(hit, way, power) {
    const p = hit.piece, c = this.chance, slant = Math.abs(V.dot(way, hit.normal)), J = BULLET.mass * BULLET.speed * PUNCH * power;
    this.touched = true;
    if (p.stuff === "fruit") { for (const t of p.body.touch) if (t.asleep) this.bodies.push(t, t.p, V.mul(V.add(way, c.ball(0.8)), J * 0.08)); this.lose(p.body); return Math.max(0, power - 0.05); }
    p.prop.broken = true;
    if (p.stuff === "wood") {
      if (hit.side) {
        const deep = p.T / Math.max(0.15, slant), back = V.mad(hit.at, way, deep);
        this.hole(p, hit.x, hit.y, 3, hit.side, 0.075 * c.in(0.85, 1.2));
        const l = this.inside(p, back); this.hole(p, l[0], l[1], 4, -hit.side, 0.1 * c.in(0.85, 1.25));
      }
      const cost = 0.13 + p.T * 7 / Math.max(0.25, slant), left = Math.max(0, power - cost);
      this.strike(p, hit, way, J * (left > 0 ? 0.5 : 1), true);
      return left;
    }
    if (p.stuff === "iron") {
      if (hit.side) this.hole(p, hit.x, hit.y, 6, hit.side, 0.05 * c.in(0.9, 1.1), hit.side);
      p.cut = (p.cut || 0) + (hit.side ? c.in(0.42, 0.75) : 0.3);
      this.strike(p, hit, way, J * 0.6, false);
      if (p.cut > 1 && !p.sprung) this.spring(p, way);
      return Math.max(0, power - 0.28);
    }
    this.strike(p, hit, way, J * 0.05, false);
    return power;
  }
  inside(p, at) { const b = p.body; return Q.turn(Q.back(p.q), V.sub(Q.turn(Q.back(b.q), V.sub(at, this.bodies.origin(b))), p.at)); }
  hole(p, x, y, row, side, size) {
    if (p.holes.length >= HOLES) p.holes.shift();
    p.holes.push({ x: clamp(x, -p.W / 2, p.W / 2), y, side, size, layer: ScarBook.layer(row, Math.floor(this.chance.one() * SCAR_KINDS)) });
    this.write(p);
  }
  /** A push into one piece at one place. What holds it takes its share, and lets go if it must. */
  strike(p, hit, way, J, wound) {
    const c = this.chance, pinned = this.bodies.pins.find((o) => o.piece === p);
    if (wound) p.wounds = [...(p.wounds || []), hit.y];
    let given = 0, broke = false;
    const l = this.inside(p, hit.at);
    for (const o of [...p.bonds]) {
      const at = this.inside_(o, p), d = Math.abs(at[1] - l[1]), near = 1 / (1 + (d / 0.2) ** 2);
      o.load -= J * near * (o.full > 6 ? 1.1 : o.full > 5 ? 0.4 : 0.62);
      if (o.load <= 0) { this.part(o); given += Math.max(0, o.full * 0.12); broke = true; }
    }
    if (pinned) pinned.load -= J * 0.8;
    // Holes close together leave too little wood to hold.
    if (wound && p.stuff === "wood" && p.hi - p.lo > 0.09) {
      const lost = p.wounds.reduce((s, y) => s + Math.exp(-(((y - hit.y) / 0.06) ** 2)) * p.bends, 0);
      if (lost > p.W * c.in(0.55, 0.95) && hit.y - p.lo > 0.03 && p.hi - hit.y > 0.03) { this.snap(p, hit.y, way, hit.at); broke = true; }
    }
    if (broke) this.regroup(p.prop);
    const b = p.gone ? p.halves?.sort((a, b) => a.body.m - b.body.m)[0]?.body : p.body;
    if (b && !b.dead) this.bodies.push(b, hit.at, V.mul(way, Math.min(J, b.m * 7)));
    if (p.halves) for (const h of p.halves) if (h.body !== b && h.body.m < 2) this.bodies.push(h.body, hit.at, V.mul(V.add(way, c.ball(0.5)), Math.min(J * 0.4, h.body.m * 4)));
    if (broke) this.say("wood.break", { size: p.L }, hit.at);
  }
  inside_(o, p) { return Q.turn(Q.back(p.q), V.sub(o.at, p.at)); }
  part(o) { for (const p of [o.a, o.b]) { const i = p.bonds.indexOf(o); if (i >= 0) p.bonds.splice(i, 1); } }
  /** A board breaks across at y. Its halves keep their grain, their holes and the nails on their side. */
  snap(p, y, way, at) {
    const c = this.chance, seed = 1 + Math.floor(c.one() * 900), body = p.body;
    if (this.free.length < 4) return;
    const cut = clamp(y, p.lo + 0.03, p.hi - 0.03), halves = [[p.lo, cut, p.endLo, seed], [cut, p.hi, seed, p.endHi]].map(([lo, hi, endLo, endHi]) => {
      const h = { ...p, id: this.free.pop(), lo, hi, endLo, endHi, holes: p.holes.filter((o) => o.y > lo - 0.05 && o.y < hi + 0.05).map((o) => ({ ...o })), bonds: [], wounds: (p.wounds || []).filter((v) => v > lo && v < hi), mass: p.mass, halves: null, gone: false };
      this.pieces[h.id] = h; p.prop.pieces.push(h);
      return h;
    });
    for (const o of [...p.bonds]) { const l = this.inside_(o, p)[1], h = halves[l < cut ? 0 : 1], other = o.a === p ? o.b : o.a; this.part(o); const n = { ...o, a: h, b: other, load: o.load * 0.7, now: null }; o.now = n; h.bonds.push(n); other.bonds.push(n); }
    for (const o of this.bodies.pins) if (o.piece === p) { const l = this.inside(p, this.bodies.out(o.a, o.la))[1]; o.piece = halves[l < cut ? 0 : 1]; }
    const i = body.tag.indexOf(p); if (i >= 0) body.tag.splice(i, 1, ...halves);
    for (const h of halves) h.body = body;
    p.halves = halves; this.drop(p); p.prop.snapped = (p.prop.snapped || 0) + (p.part === "stave" ? 1 : 0);
    // Slivers fly out of the break.
    if (this.bits) { const floor = this.floor(at); for (let k = 0; k < (this.small ? 8 : 26); k++) this.bits.chipOff("wood", V.add(at, c.ball(0.04)), V.add(V.mul(way, c.in(-0.5, 2.6)), c.ball(1.9)), 0.015 + 0.11 * c.one() ** 2.4, floor); for (let k = 0; k < 3; k++) this.bits.smoke(at, V.add(V.mul(way, c.in(0.3, 2)), c.ball(0.5)), 0.06, 0.3, 0.9, 0.16, [0.34, 0.25, 0.15]); }
    this.say("wood.snap", { size: p.L }, at);
  }
  floor(at) { return this.ground ? this.ground(at) : at[2] - 1; }
  /** A hoop shot through leaps off its barrel. */
  spring(p, way) {
    p.sprung = true; p.cut = 2;
    for (const o of [...p.bonds]) this.part(o);
    if (p.shape === RING) { p.off = this.chance.in(0.05, 0.11); p.bend *= 1.035; this.say("hoop", { size: 1 }, V.add(p.body.p, [0, 0, 0])); }
    this.regroup(p.prop);
    const b = p.body; if (b && b.tag.length === 1) this.bodies.push(b, V.add(b.p, this.chance.ball(0.2)), V.mul(V.add(V.mul(way, 0.7), [0, 0, 0.8]), b.m * 1.6));
    this.write(p);
  }
  /** Which pieces still hang together? Each lot becomes a body of its own. */
  regroup(prop) {
    if (prop.kind === "barrel") this.cooper(prop); else this.sag(prop);
    const seen = new Set(), c = this.chance;
    for (const body of new Set(prop.pieces.map((p) => p.body))) {
      if (!body || body.dead) continue;
      const mine = body.tag.filter((p) => !p.gone), lots = [];
      for (const p of mine) {
        if (seen.has(p)) continue;
        const lot = [], row = [p]; seen.add(p);
        while (row.length) { const a = row.pop(); lot.push(a); for (const o of a.bonds) { const b = o.a === a ? o.b : o.a; if (!seen.has(b) && b.body === body) { seen.add(b); row.push(b); } } }
        lots.push(lot);
      }
      // A board on its last nails swings from them.
      const hang = [];
      for (const lot of lots) if (lot.length > 3) for (const p of [...lot]) if (p.bonds.length === 1 && (p.part === "wall" || p.part === "lid" || p.part === "floor" || p.part === "band" || p.part === "brace")) {
        const o = p.bonds[0], other = o.a === p ? o.b : o.a;
        if (other.bonds.length < 2) continue;
        lot.splice(lot.indexOf(p), 1); hang.push([p, other, o]);
      }
      if (lots.length === 1 && !hang.length && lots[0].length === body.tag.length && !body.changed) continue;
      const at = this.bodies.origin(body), q = [...body.q], pins = this.bodies.pins.filter((o) => o.a === body || o.b === body), move = pins.map((o) => this.bodies.out(o.a, o.la));
      const speed = (lot) => { let m = 0, s = [0, 0, 0]; for (const p of lot) for (const x of this.boxes(p)) { m += x.mass; s = V.mad(s, x.at, x.mass); } return this.bodies.speed(body, V.add(at, Q.turn(q, V.mul(s, 1 / m)))); };
      const made = [...lots, ...hang.map(([p]) => [p])].filter((l) => l.length).map((lot) => ({ lot, v: speed(lot) })), w = [...body.w], group = {};
      this.bodies.remove(body);
      for (const { lot, v } of made) { const b = this.embody(lot, { at, q, v, w }); if (b) { b.apart = group; for (const p of lot) { p.own = p.own || (lot.length < prop.pieces.length * 0.35 ? 1e-3 : 0); this.write(p); } if (lot.length < 4 && !this.loose.includes(b)) this.loose.push(b); } }
      for (const [p, other, o] of hang) { this.part(o); if (p.body && other.body) { const pin = this.bodies.pin(p.body, other.body, V.add(at, Q.turn(q, o.at)), Math.max(1.2, o.load) * 0.9, 0.7); pin.piece = p; pin.other = other; } }
      pins.forEach((o, i) => { const a = o.piece?.body, b = o.other?.gone ? null : o.other?.body; if (a && b && a !== b && !a.dead && !b.dead) { const pin = this.bodies.pin(a, b, move[i], o.load, o.stiff); pin.piece = o.piece; pin.other = o.other; } });
    }
    prop.whole = prop.pieces.length && prop.pieces.every((p) => p.body === prop.pieces[0].body); prop.body = prop.whole ? prop.pieces[0].body : null; void c;
    this.thin();
  }
  /** Staves stay up only while hoops press them together at both ends, and only as a full ring. */
  cooper(prop) {
    if (prop.fallen) return;
    const c = this.chance, held = (s) => { let up = 0, down = 0; for (const o of s.bonds) { const h = o.a === s ? o.b : o.a; if (h.part === "hoop" && !h.gone) h.high ? up++ : down++; } return [up, down]; };
    const staves = prop.pieces.filter((p) => p.part === "stave"), long = staves.filter((s) => s.hi - s.lo > 0.6), loose = long.filter((s) => { const [u, d] = held(s); return !u || !d; });
    const weak = 18 - long.length + loose.length, open = prop.hoops.filter((h) => h.sprung || h.gone || h.bonds.length < 9).length;
    if (weak >= 4 || open >= 2 || weak + open * 2 >= 4) {
      // The hoops let go and drop, then it opens like a flower, one stave after the other.
      prop.fallen = true;
      const free = (p) => { for (const o of [...p.bonds]) this.part(o); };
      this.later.push([0.02, () => { for (const h of prop.pieces.filter((p) => p.part === "hoop")) { free(h); h.slack = 0.45; } this.regroup(prop); for (const h of prop.pieces) if (h.slack && h.body) { h.body.slack = h.slack; h.slack = 0; } }]);
      staves.forEach((s) => this.later.push([0.03 + c.in(0, 0.36) ** 1.3, () => {
        if (s.gone) return;
        for (const o of [...s.bonds]) if ((o.a === s ? o.b : o.a).part !== "head" || c.one() < 0.85) this.part(o);
        this.regroup(prop);
        const b = s.body; if (!b || b.dead || b.tag.length > 3) return;
        const out = V.unit([b.p[0] - prop.at[0] + 1e-3, b.p[1] - prop.at[1], 0]); this.bodies.push(b, V.add(b.p, [0, 0, 0.16]), V.mul(out, b.m * c.in(0.7, 1.7)));
      }]));
      this.say("barrel.break", { size: 1 }, V.add(prop.at, [0, 0, 0.4]));
    } else for (const s of loose) if (!s.going) { s.going = true; this.later.push([c.in(0.05, 0.5), () => { if (s.gone) return; for (const o of [...s.bonds]) this.part(o); this.regroup(prop); }]); }
  }
  /** Boards brace a crate. With a quarter of them gone the frame leans, and its own nails draw one after the other. */
  sag(prop) {
    const c = this.chance, whole = prop.pieces.filter((p) => (p.part === "wall" || p.part === "brace") && p.hi - p.lo > p.L * 0.8 && p.bonds.length > 1).length;
    if (prop.fallen || whole > prop.boards * 0.72) return;
    prop.fallen = true;
    // A weight on top leaves no post standing.
    const top = prop.at[2] + prop.size[2], rides = () => this.bodies.list.some((b) => b.tag && b.tag[0].prop !== prop && b.m > 4 && Math.abs(b.p[0] - prop.at[0]) < 0.5 && Math.abs(b.p[1] - prop.at[1]) < 0.5 && b.p[2] > top - 0.05 && b.p[2] < top + 0.6), under = rides(), firm = under || c.one() > 0.25 ? null : c.pick(prop.pieces.filter((p) => p.part === "post"));
    const lean = V.unit([c.in(-1, 1), c.in(-1, 1), 0]), mid = V.add(prop.at, [0, 0, prop.size[2] / 2]);
    /** What came loose leans outwards, once. Boards would else stand on each other like cards. */
    const done = new Set(), nudge = (p) => { const b = p.gone ? null : p.body; if (!b || b.dead || b.tag.length > 4 || done.has(b)) return; done.add(b); const o = V.sub(b.p, mid), out = V.add(V.unit([o[0] + 1e-3, o[1], 0]), V.mul(lean, 0.6)); this.bodies.push(b, V.add(b.p, [0, 0, 0.06]), V.mul(out, b.m * c.in(0.3, 0.8) * (under ? 2 : 1))); };
    for (const p of prop.pieces.filter((p) => p.part === "post" || p.part === "rail")) for (const o of [...p.bonds]) if (c.one() < (p.part === "post" && p !== firm ? 0.93 : 0.5)) this.later.push([c.in(0.02, 0.7), () => { let n = o; while (n.now) n = n.now; if (n.a.gone || n.b.gone || !n.a.bonds.includes(n)) return; this.part(n); this.regroup(prop); nudge(n.a); nudge(n.b); }]);
    if (under) for (const p of prop.pieces.filter((p) => p.part === "post" && p.hi - p.lo > 0.2)) this.later.push([c.in(0.1, 0.5), () => { if (p.gone || !p.body) return; const at = V.add(this.bodies.origin(p.body), Q.turn(p.body.q, p.at)); this.snap(p, c.in(-0.05, 0.05), lean, at); this.regroup(prop); for (const h of p.halves || []) if (h.body && !h.body.dead) this.bodies.push(h.body, h.body.p, V.mul(V.add(lean, c.ball(0.5)), Math.min(h.body.m * 2, 2))); }]);
    // As long as the load, or the frame of it, still stands up there the rest gives way too. One in four keeps a corner standing.
    const stands = () => prop.pieces.some((p) => { const b = p.body; if (!b || b.dead) return false; this.bodies.spread(b); for (let k = 2; k < b.world.length; k += 3) if (b.world[k] > prop.at[2] + prop.size[2] * 0.66) return true; return false; });
    if (!firm) for (const wait of [0.75, 1.2, 1.7, 2.3, 3]) this.later.push([wait, () => {
      if (!rides() && !stands()) return;
      for (const q of [...prop.pieces]) if (q.part !== "ticket") for (const o of [...q.bonds]) if (c.one() < 0.5) this.part(o);
      this.regroup(prop); done.clear(); for (const q of [...prop.pieces]) nudge(q);
    }]);
    this.say("crate.break", { size: 1 }, V.add(prop.at, [0, 0, prop.size[2] / 2]));
  }
  gaveWay(pin) { const p = pin.piece; if (p && !p.gone) this.say("wood.snap", { size: 0.2 }, pin.a.p); }

  // ---- pushes that are no shots
  /** Any push at a place, spread over all within `radius`. */
  push(at, j, radius = 0.12) {
    let any = false, sum = 0;
    const len = V.len(j), way = V.mul(j, 1 / (len || 1)), met = [];
    for (const b of [...this.bodies.list]) {
      if (!b.tag || V.len(V.sub(b.p, at)) > b.r + radius) continue;
      for (const p of b.tag) { const l = this.inside(p, at), d = Math.hypot(Math.max(0, Math.abs(l[0]) - p.W / 2), Math.max(0, p.lo - l[1], l[1] - p.hi), Math.max(0, Math.abs(l[2]) - p.T / 2)); if (d < radius) { const k = (1 - d / radius) ** 2; sum += k; met.push([p, l, k]); } }
    }
    // What a fist's breadth takes alone breaks. The same push on many boards at once only moves them.
    for (const [p, l, k] of met) {
      const J = (len * k) / sum;
      this.touched = any = true;
      if (p.gone || !p.body || p.body.dead) continue;
      if (J > 1.2 && p.stuff !== "fruit") { p.prop.broken = true; this.strike(p, { at, x: l[0], y: clamp(l[1], p.lo, p.hi) }, way, J, false); if (J > 14 && !p.gone && p.stuff === "wood" && this.chance.one() < J / 40) { this.snap(p, clamp(l[1], p.lo + 0.05, p.hi - 0.05), way, at); this.regroup(p.prop); } }
      else this.bodies.push(p.body, at, V.mul(way, J));
    }
    return any;
  }
  /** Air pressure from one spot. It falls with the distance, walls keep it off, and each board takes what its face catches.
   *  `strength` is the push on a square metre one metre away, in newton seconds. */
  blast(at, strength, reach, open = () => true) {
    const hits = [], c = this.chance;
    for (const b of this.bodies.list) {
      if (!b.tag || V.len(V.sub(b.p, at)) > reach + b.r) continue;
      const from = this.bodies.origin(b), clear = open(at, b.p) ? 1 : 0.06;
      for (const p of b.tag) {
        const mid = V.add(from, Q.turn(b.q, V.add(p.at, Q.turn(p.q, p.shape === RING ? [0, 0, 0] : [0, (p.lo + p.hi) / 2, 0])))), d = V.sub(mid, at), l = Math.max(0.25, V.len(d));
        if (l > reach) continue;
        const out = V.mul(d, 1 / l), n = Q.turn(b.q, Q.turn(p.q, [0, 0, 1])), face = p.shape === RING ? 0.02 : (p.hi - p.lo) * p.W * (0.25 + 0.75 * Math.abs(V.dot(n, out)));
        hits.push([p, mid, out, (strength * face * clear * (1 - l / reach)) / (l * l), l]);
      }
    }
    // First everything that holds is tried, then all is pushed.
    const props = new Set();
    for (const [p, , , j] of hits) if (j > 0.15) { p.prop.broken = this.touched = true; props.add(p.prop); for (const o of [...p.bonds]) { o.load -= j * c.in(0.7, 1.4); if (o.load <= 0) this.part(o); } }
    for (const [p, mid, out, j] of hits) if (!p.gone && p.stuff === "wood" && j > 7 * c.in(0.7, 1.6) && p.hi - p.lo > 0.25) { this.snap(p, mix(p.lo, p.hi, c.in(0.25, 0.75)), out, mid); }
    for (const p of props) { if (p.kind === "barrel") for (const h of p.pieces.filter((x) => x.part === "hoop" && x.bonds.length < 9 && !x.sprung)) { h.sprung = true; for (const o of [...h.bonds]) this.part(o); } this.regroup(p); }
    for (const [p, mid, out, j] of hits) for (const h of p.gone ? p.halves || [] : [p]) { const b = h.body; if (b && !b.dead) this.bodies.push(b, V.add(mid, c.ball(0.05)), V.mul(V.unit(V.add(out, [0, 0, 0.18])), Math.min(j / (p.gone ? 2 : 1), (b.m * 11) / Math.max(1, b.tag.length * 0.2)))); }
    return props.size;
  }

  // ---- once a frame
  step(dt) {
    for (const l of this.later) l[0] -= dt;
    const due = this.later.filter((l) => l[0] <= 0); this.later = this.later.filter((l) => l[0] > 0);
    for (const l of due) l[1]();
    // What falls hard enough breaks.
    for (const [a, b, at, n, speed, j] of this.bodies.hits) {
      const body = a.tag ? a : b, light = a.tag && a.tag.length === 1 ? a.tag[0] : null;
      if (body?.tag && body.tag.length > 6 && j > 9 && speed > 2.2 && !body.dead) { const p = body.tag.reduce((m, p) => { const l = this.inside(p, at), d = Math.abs(l[2]) + Math.max(0, Math.abs(l[0]) - p.W / 2) + Math.max(0, p.lo - l[1], l[1] - p.hi); return d < m[0] ? [d, p] : m; }, [9, null])[1]; if (p) { const l = this.inside(p, at); p.prop.broken = true; this.strike(p, { at, x: l[0], y: clamp(l[1], p.lo, p.hi) }, n, Math.min(9, j * 0.35), false); } }
      const iron = light?.stuff === "iron" || (b?.tag?.length === 1 && b.tag[0].stuff === "iron"), mass = Math.min(a.m, 40);
      // The ear cannot tell more than a few apart.
      if (light?.stuff !== "paper" && light?.stuff !== "fruit" && speed > 0.6 && !(a.spoke > 0) && this.busy < 4) { a.spoke = 0.14; this.busy += 1; this.say(iron ? "iron.knock" : mass > 6 ? "crate.knock" : "wood.knock", { hard: speed, mass }, at); }
    }
    this.busy = Math.max(0, this.busy - dt * 18); for (const b of this.bodies.list) if (b.spoke > 0) b.spoke -= dt;
    let stirs = false;
    for (const b of this.bodies.list) if (b.tag && (!b.asleep || !b.calmed)) {
      stirs = true; b.calmed = b.asleep;
      for (const p of b.tag) { if (p.own > 0 && p.own < 1) p.own = Math.min(1, p.own + dt * 4); else if (p.own === 0 && b.tag.length < 60 && (Math.abs(b.p[0] - p.prop.at[0]) > 0.25 || Math.abs(b.p[1] - p.prop.at[1]) > 0.25 || b.R[8] < 0.97)) p.own = 1e-3; if (p.own > 0 && p.own < 1) b.calmed = false; this.write(p); }
      if (b.p[2] < -14) this.lose(b);
    }
    for (const b of this.loose) if (b.leaving) { b.leaving += dt / 1.5; for (const p of b.tag) { p.fade = Math.min(1, b.leaving); this.write(p); } if (b.leaving >= 1) this.lose(b); stirs = true; }
    return stirs;
  }
  lose(b) { for (const p of [...b.tag]) { const o = p.id * TEXELS * 4; this.data.fill(0, o, o + TEXELS * 4); this.dirty.add(Math.floor(p.id / ROW_PIECES)); this.drop(p); } this.bodies.remove(b); const i = this.loose.indexOf(b); if (i >= 0) this.loose.splice(i, 1); }
  /** Only so many may lie about. The oldest go quietly. */
  thin() { this.loose = this.loose.filter((b) => !b.dead); let over = this.loose.length - this.most; for (const b of this.loose) { if (over-- <= 0) break; b.leaving = b.leaving || 1e-3; } }
}
// Draws the pieces of crates and barrels. One mesh of a bar serves them all: the
// graphics card reads what a piece is from a sheet of numbers and bends the bar into a
// board, a stave or a hoop. The surface is the city's own shader, so wood here is lit,
// wetted and worn as wood is everywhere else.
const CELL_W = 72, CELL_H = 12, CELLS = 7; // the light of a prop as it stood in the bake: six sides of 12 by 12
const FETCH = `
uniform highp sampler2D pieces;
#define PIECE(id,k) texelFetch(pieces,ivec2((id)%${ROW_PIECES}*${TEXELS}+(k),(id)/${ROW_PIECES}),0)
float bitHash(float n){return fract(sin(n*12.9898)*43758.5453);}
/** Where a board has torn, as height over the middle of the break. Both halves use the same line. */
float tornAt(float x,float seed){
    float s=0.;
    for(int i=0;i<3;i++){float w=i==0?.031:i==1?.0113:.0041,c=floor(x/w+seed*3.7+float(i)*9.),f=fract(x/w+seed*3.7+float(i)*9.);
        float a=bitHash(c+seed*17.+float(i)*31.),b=bitHash(c+1.+seed*17.+float(i)*31.);
        s+=(mix(a,b,smoothstep(i==0?.15:.72,1.,f))-.5)*(i==0?.075:i==1?.045:.02);}
    return s;
}
vec3 spin(vec4 r,vec3 v){return v+2.*cross(r.xyz,cross(r.xyz,v)+r.w*v);}
`;
const pieceVertex = `
layout(location=0) in vec4 bar;    // along -1..1, side x, side z, which face
layout(location=1) in vec4 skin;   // bevel x, bevel z, way x, way z
layout(location=2) in float along; // way along, for the ends
layout(location=3) in uint which;
${FETCH}
\${view}
#ifndef DEPTH
out vec3 vWorld,vNormal;out vec2 vUv,vLight;flat out vec3 vTangent;flat out ivec2 vKind;flat out vec4 vPaint;flat out vec2 vCell;
out vec3 bit;flat out ivec2 piece;out float inner;
#endif
void main(){
    int id=int(which);
    vec4 a=PIECE(id,0),turn=PIECE(id,1),size=PIECE(id,2),more=PIECE(id,4),cut=PIECE(id,5);
    int shape=int(a.w);
    float bevel=min(.0028,size.z*.22),T=size.z,W=size.y;
    float lo=cut.x-(cut.z>0.?.06:0.),hi=cut.y+(cut.w>0.?.06:0.);
    float x=bar.y*(W*.5-skin.x*bevel),z=bar.z*(T*.5-skin.y*bevel),y=mix(lo,hi,bar.x*.5+.5);
    vec3 n=vec3(skin.z,along,skin.w),p,t=vec3(1.,0.,0.);
    if(shape==2){
        // A hoop. One that was shot through stands open.
        float R=size.w,k=1.-more.z,o=y/R*k;
        vec2 e=vec2(cos(o),sin(o));
        p=vec3(e*(R+z+more.z*.05*o*o),x);n=vec3(e*n.z+vec2(-e.y,e.x)*n.y,n.x);t=vec3(0.,0.,1.);
    }else if(shape==1){
        float f=2.*y/size.x,R=more.z,r=R-size.w*f*f,slope=-8.*size.w*y/(size.x*size.x);
        x*=r/R;
        p=vec3(x,y,z-size.w*f*f-x*x*.5/R);n=normalize(vec3(n.x+n.z*x/R,n.y-n.z*slope,n.z));
    }else if(shape==4){
        // Turned like an apple: the bar's sides become its girth.
        vec2 g=normalize(bar.yz*(1.-skin.xy*.586));float h=(bar.x*.5+.5)*3.14159;
        n=vec3(g.x*sin(h),-cos(h),g.y*sin(h));p=n*size.x*.5;p.y*=.93-.2*smoothstep(.8,1.,abs(n.y));
    }else p=vec3(x,y,z);
    vec3 w=a.xyz+spin(turn,p);
    gl_Position=clip*vec4(w,1.);
#ifndef DEPTH
    vec4 look=PIECE(id,3),own=PIECE(id,6),at=PIECE(id,7),was=PIECE(id,8),whole=PIECE(id,9);
    vWorld=w;vNormal=spin(turn,n);vTangent=spin(turn,t);
    int face=int(bar.w+.5);
    // The grain runs along the board on every side of it.
    vUv=more.xy+vec2(face==1?-x:face>1&&face<4?z+W*.5:x,(face==1||face==2?1.:-1.)*y);
    if(face>3)vUv=more.xy+vec2(x,z*.6);
    vKind=ivec2(int(look.w)|64,0);vPaint=vec4(look.rgb,0.);vCell=vec2(0.);
    if(look.w==9.)vUv=more.xy+vec2(-y,-x)*vec2(.244/.15,.244/.105)*.9*vec2(1.,1.);
    bit=vec3(x,y,z);piece=ivec2(id,face);
    // Where on the prop this is, for the light it had there.
    vec3 q=at.xyz+spin(was,p),m=spin(was,n),h=whole.xyz;
    vec2 cell=vec2(mod(own.x,${CELLS}.)*${CELL_W}.,floor(own.x/${CELLS}.)*${CELL_H}.),uv;float tile;
    vec3 c=q-vec3(0.,0.,h.z*.5);
    if(whole.w>.5){
        // Round: the four sides unrolled into one strip.
        vec3 o=spin(was,vec3(0.,0.,1.));vec2 mid=shape==2?normalize(q.xy):normalize(at.xy+1e-4);
        inner=shape==3?sign(at.z-h.z*.5)*m.z:dot(m.xy,normalize(q.xy+1e-4));
        if(shape==3){tile=4.;uv=q.xy/h.xy+.5;}
        else{float u=atan(q.y,q.x)/6.283185;float u0=atan(mid.y,mid.x)/6.283185;if(u-u0>.5)u-=1.;if(u0-u>.5)u+=1.;u=u<0.?u+1.:u;tile=0.;uv=vec2(clamp(u*4.,.05,3.95),q.z/h.z);}
    }else{
        vec3 g=abs(m);
        inner=dot(m,c/h)*4.;
        if(g.z>g.x&&g.z>g.y){tile=4.;uv=q.xy/h.xy+.5;inner=m.z>0.&&q.z>h.z*.5?1.:-1.;}
        else if(g.x>g.y){tile=m.x>0.?0.:1.;uv=vec2(q.y/h.y+.5,q.z/h.z);if(c.x*m.x<0.)inner=-1.;}
        else{tile=m.y>0.?2.:3.;uv=vec2(q.x/h.x+.5,q.z/h.z);if(c.y*m.y<0.)inner=-1.;}
    }
    vLight=(cell+vec2(tile*12.,0.)+vec2(whole.w>.5&&tile<4.?clamp(uv.x*12.,.6,47.4):clamp(uv.x,.05,.95)*12.,clamp(uv.y,.05,.95)*12.))/vec2(${CELL_W * CELLS}.,${CELL_H * 16}.);
#endif
}`;
const INTO_PIECE = {
  head: `
${FETCH}
in vec3 bit;flat in ivec2 piece;in float inner;
uniform highp sampler2D lit;
#ifndef LITE
${SCAR_GLSL}
uniform highp sampler2D marks;uniform int mark;
\${DELVE}
vec4 biscuits[7];
void wounds(float px){
    int id=piece.x,face=piece.y;
    if(face>1)return;
    int n=min(${HOLES},int(PIECE(id,6).z));
    float up=face==0?1.:-1.;
    for(int i=0;i<n;i++){
        vec4 h=PIECE(id,10+i);
        float s=abs(h.z);vec2 u=(bit.xy-h.xy)/s;
        // The same hole seen from the other side.
        if(h.z*up<0.)continue;
        if(dot(u,u)>=1.)continue;
        markAt[markCount]=u;markBy[markCount]=mat2(1./s,0.,0.,up/s);
        int row=int(h.w)/${"${SCAR_KINDS}"};
        float deep=row==6?.008:row==4?.017:.0165;
        markIs[markCount]=vec4(h.w,deep,1.,float(row));markDeep=max(markDeep,deep);markLip=max(markLip,row==6?.0008:row==4?.011:.005);markNear=1.;
        markLod=max(0.,log2(px/s*scarSize*.5));markCount++;
    }
}
#endif`,
  place: `
    vec4 bitSize=PIECE(piece.x,2),bitCut=PIECE(piece.x,5),bitOwn=PIECE(piece.x,6),bitMore=PIECE(piece.x,4);
    float raw=0.,bitPx=footprint(vWorld);
    if(bitCut.w>0.){float e=bitCut.y+tornAt(bit.x+bit.z*.25,bitCut.w)-bit.y;if(e<0.)discard;raw=max(raw,1.-smoothstep(.0,.016+.03*bitHash(floor(bit.x*140.)+bitCut.w),e));}
    if(bitCut.z>0.){float e=bit.y-bitCut.x-tornAt(bit.x+bit.z*.25,bitCut.z);if(e<0.)discard;raw=max(raw,1.-smoothstep(.0,.016+.03*bitHash(floor(bit.x*140.)+bitCut.z),e));}
    if(bitSize.w>0.&&PIECE(piece.x,0).w==3.&&length(vec2(bit.x+bitMore.z,bit.y))>bitSize.w)discard;
    if(bitMore.w>0.&&stipple(gl_FragCoord.xy)<bitMore.w)discard;
    // Through a break one sees the torn wood behind it.
    if(!gl_FrontFacing){s.N=-s.N;s.B=cross(s.N,s.T);if(bitCut.z>0.||bitCut.w>0.)raw=1.;}
    vec2 markDown=vec2(0.);float markOwn=0.;`,
  relief: `
#ifndef LITE
    {
        vec4 d=texture(lit,vLight);vec3 l=d.xyz*2.-1.;
        tilt=vec2(dot(l,s.T),dot(l,s.B))*step(.02,d.a);
        // Off its place, or on its inside, a board has the light of the air round it and of the lamps it can see.
        float own=max(bitOwn.y,1.-smoothstep(-.35,.05,inner)),shut=bitOwn.y>0.?mix(.3,1.,bitOwn.y):.16;
        if(own>0.){
            vec3 g=glow(vWorld+s.N*.3)*.34*(.75+.25*s.N.z)+NIGHT,key=vec3(0.),way=vec3(0.);
            for(int k=0;k<SLOTS;k++){
                if(lampAt[k].w<=0.)continue;
                vec3 at=lampAt[k].xyz,D=lampHue[k]*falls(vWorld-at,s.N,lampAt[k].w);
                if(D.r+D.g+D.b<.0004)continue;
                D*=(1.+KEY)*reaches(k,lift(vWorld,s.N,at)+normalize(at-vWorld)*.02-at,.045);
                key+=D;way+=normalize(at-vWorld)*luma(D);
            }
            vec3 free=g*shut+key;
            way/=max(luma(free),1e-5);
            E=mix(E,free,own);tilt=mix(tilt,vec2(dot(way,s.T),dot(way,s.B)),own);
        }
    }
    wounds(px);
    if(markCount>0){
        spotDeep=0.;
        markDown=delve(V,s.N,s.T,s.B,tilt,px,n,s.lit,s.cavity,markOwn);
        // The bullet went through, so there is a hole to look through.
        if(pierced(markDown))discard;
        if(markOwn>0.)st+=vec2(markDown.x,-markDown.y)/metres;
    }
    float crumb=texture(maps,vec3(st*5.3+.17,layer)).a;
#endif`,
  dress: `
    {
        // Edges are rubbed pale, the hollows between boards keep the dirt.
        float edge=min(bitSize.y*.5-abs(bit.x),min(bit.y-bitCut.x,bitCut.y-bit.y));
        int flags=int(bitOwn.w+.5);
        bool wood=kind==4;
        if(wood&&piece.y<2)base*=mix(.62,1.,smoothstep(.0,.012,edge))*(1.+.35*smoothstep(.0035,.001,edge));
        if(wood&&piece.y>3)base*=vec3(.62,.58,.55)*(.7+.5*fract(bit.z*170.+sin(bit.x*60.)*.8));
        float inset=PIECE(piece.x,7).w;
        if(inset>0.&&piece.y==0&&flags!=4){
            // Two nails at each end, a little sunk, with rust run down from them.
            vec2 c=vec2(sign(bit.x)*bitSize.y*.27,bit.y>0.?bitSize.x*.5-inset:-bitSize.x*.5+inset),d=bit.xy-c;float r=length(d);
            if(max(-c.y,c.y)<max(-bitCut.x,bitCut.y)+.001){
                float in_=smoothstep(.0048,.0040,r);
                base*=mix(.45,1.,smoothstep(.0045,.009,r));base=mix(base,base*vec3(.5,.33,.22),smoothstep(.02,.0,abs(d.x)*2.6+max(0.,-d.y*(1.))*.25+max(0.,d.y)*3.)*.6);
                base=mix(base,vec3(.09,.075,.065)*(.6+.9*crumbOr),in_);metal=mix(metal,.7,in_);rough=mix(rough,.5,in_);n=normalize(n+(s.T*d.x+s.B*d.y)*in_*95.);
            }
        }
        if(flags==4&&inset>=0.){
            // Rivets hold a hoop or a strap, and rust gathers beside them.
            float far=PIECE(piece.x,0).w==2.?abs(abs(bit.y)-.022):min(abs(bit.y-bitSize.x*.5+.02),abs(bit.y+bitSize.x*.5-.02));vec2 d=vec2(bit.x,far);float r=length(d),in_=smoothstep(.0078,.0066,r);
            if(piece.y==0){n=normalize(n+(s.T*d.x)*in_*70.);base=mix(base*mix(.55,1.,smoothstep(.007,.012,r)),base*1.5+.02,in_);
            if(PIECE(piece.x,0).w==2.)base*=mix(.35,1.,smoothstep(.0,.002,abs(abs(bit.y)-.048)));}
        }
        if(flags==2){float r=length(bit.xy-vec2(0.,.02)),in_=smoothstep(.0275,.026,r);if(piece.y==0){base=mix(base,base*vec3(.5,.45,.42),in_);base*=mix(.25,1.,smoothstep(.0,.0022,abs(r-.0275)));n=normalize(n+(s.T*bit.x+s.B*(bit.y-.02))*smoothstep(.0275,.024,r)*smoothstep(.018,.026,r)*30.);}}
#ifndef LITE
        vec3 clean=dye*dye*(.35+.65*dye);
        if(markCount>0)repaint(markDown,s.wet,clean,crumb,vec3(.1),base,rough,metal);
        if(markOwn>0.&&metal<.3){float m=1./900.;n=normalize(n-markOwn*.5*(s.T*(texture(maps,vec3(st*5.3+vec2(.17+m,.17),layer)).a-crumb)-s.B*(texture(maps,vec3(st*5.3+vec2(.17,.17+m),layer)).a-crumb))*min(9.,.02/m));}
        vec3 raws=vec3(.56,.335,.155)*(.42+.8*crumb)*(.75+.5*fract(bit.x*190.+sin(bit.y*40.)));
#else
        vec3 raws=vec3(.4,.24,.11);
#endif
        if(wood){base=mix(base,raws,raw*.94);rough=mix(rough,.85,raw);}
        if(!gl_FrontFacing)base*=.8;
    }`,
};
/** The same light the bake gave the old faces, seen from the six sides of the prop. */
const cellVertex = `
precision highp isampler2D;
layout(location=0) in ivec2 what; // face, prop
uniform isampler2D faces;
uniform highp sampler2D props;
uniform vec2 atlasSize;uniform float grow;
out vec2 vLight;flat out vec3 T,B,N;
void main(){
    int face=what.x,corner=int[6](0,1,2,0,2,3)[gl_VertexID%6];
    ivec2 at=ivec2(face%\${FACES_ROW}*\${FACE_TEXELS},face/\${FACES_ROW});
    ivec2 q=ivec2(corner==1||corner==2,corner>1);
    ivec4 o=texelFetch(faces,at,0),U=texelFetch(faces,at+ivec2(1,0),0),V=texelFetch(faces,at+ivec2(2,0),0),rect=texelFetch(faces,at+ivec2(4,0),0);
    ivec3 spot=o.xyz+q.x*U.xyz+q.y*V.xyz;if(corner==2)spot+=texelFetch(faces,at+ivec2(3,0),0).xyz;
    vec4 a=texelFetch(props,ivec2(0,what.y),0),s=texelFetch(props,ivec2(1,what.y),0);
    float c=cos(a.w),n=sin(a.w);
    mat3 M=mat3(c,-n,0.,n,c,0.,0.,0.,1.);
    vec3 p=M*(vec3(spot)/390.+vec3(7.85,11.55,0.)-a.xyz);
    vec3 u=normalize(vec3(U.xyz)),v=vec3(V.xyz);N=normalize(cross(u,v));T=u;B=cross(N,T);
    vec3 m=M*N,g=abs(m),mid=M*((vec3(o.xyz)+.5*vec3(U.xyz+V.xyz))/390.+vec3(7.85,11.55,0.)-a.xyz);
    vec2 uv;float tile,deep;
    if(g.z>.8){tile=m.z>0.?4.:5.;uv=p.xy/s.xy+.5;deep=p.z*sign(m.z);uv.x+=tile;}
    else if(s.w>.5){float x=atan(p.y,p.x)/6.283185,x0=atan(mid.y,mid.x)/6.283185;if(x-x0>.5)x-=1.;if(x0-x>.5)x+=1.;uv=vec2((x<0.&&x0<0.?x+1.:x)*4.,p.z/s.z);deep=length(p.xy);if(x0<0.&&x>=0.)uv.x+=4.;}
    else if(g.x>g.y){tile=m.x>0.?0.:1.;uv=vec2(p.y/s.y+.5+tile,p.z/s.z);deep=abs(p.x);}
    else{tile=m.y>0.?2.:3.;uv=vec2(p.x/s.x+.5+tile,p.z/s.z);deep=abs(p.y);}
    vec2 cell=vec2(float(what.y%${CELLS}),float(what.y/${CELLS}));
    vec2 px=(cell*vec2(${CELL_W}.,${CELL_H}.)+uv*12.)/vec2(${CELL_W * CELLS}.,${CELL_H * 16}.);
    vLight=(vec2(rect.xy+q*(rect.zw-1))+.5)/atlasSize;
    gl_Position=vec4(px*2.-1.,.5-deep*.4-grow,1.);
}`;
const cellFragment = `
in vec2 vLight;flat in vec3 T,B,N;
uniform sampler2D lightmap,heading;
layout(location=0) out vec4 light;
layout(location=1) out vec4 way;
void main(){light=vec4(texture(lightmap,vLight).rgb,1.);vec2 t=texture(heading,vLight).rg*2.-1.;way=vec4((T*t.x+B*t.y+N*sqrt(max(0.,1.-dot(t,t))))*.5+.5,1.);}`;

const own = (t) => t.replace("${view}", view).replaceAll("${FACES_ROW}", ROW).replaceAll("${FACE_TEXELS}", 7);
/** The programs of the pieces, as [vertex, fragment, defines]: the full one, in parts where the driver wants that, the lite one, and for depth. */
function pieceTexts(split) {
  // Only the reading and carving of CARVE is wanted here, not how marks on walls are gathered.
  const vertex = own(pieceVertex), delve = "uniform float scarSize;\nvec2 spotAt=vec2(0.),spotTile=vec2(1.);float spotLayer=0.,spotDeep=0.,spotLod=0.,markDeep=0.,markLip=0.,markNear=0.;\n" + CARVE.slice(CARVE.indexOf("float wallAt("));
  const parts = Object.fromEntries(Object.entries(INTO_PIECE).map(([k, t]) => [k, t.replace("${DELVE}", () => delve).replace("${SCAR_KINDS}", SCAR_KINDS).replaceAll("crumbOr", "tex.a")]));
  // Two things the shader of the city does not have by itself.
  const text = insert(solidFragment.replace("precision highp sampler3D;", "precision highp sampler3D;\n#define HAS_GLOW\n"), parts).replace("//@mark head", "").replace(FETCH, () => airGlow() + FETCH);
  return { full: split ? [0, 1, 2, 3].map((k) => [vertex, apart(text, k)]) : [[vertex, text]], lite: [vertex, text, "#define LITE\n"], depth: [vertex, "void main(){}", "#define DEPTH\n"] };
}
class Things {
  constructor(gl, city, lent, props, small) {
    Object.assign(this, { gl, city, lent, props, small, drawn: 0 });
    this.sheet = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.sheet); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, ROW_PIECES * TEXELS, PIECE_ROWS);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    this.ids = gl.createBuffer(); this.list = new Uint16Array(MOST_PIECES * 2);
    // Fine, common and coarse bars: [parts along, bevelled].
    this.bars = [[1, true], [10, true], [40, true], [1, false], [5, false], [18, false]].map(([n, bevel]) => this.bar(n, bevel));
  }
  bar(n, bevel) {
    const { gl } = this, v = [], quad = (a, b, c, d) => v.push(...a, ...b, ...c, ...a, ...c, ...d), k = Math.SQRT1_2;
    // Round the bar: [x, z, bevel x, bevel z] and which way each strip looks.
    const ring = bevel ? [[-1, 1, 1, 0], [1, 1, 1, 0], [1, 1, 0, 1], [1, -1, 0, 1], [1, -1, 1, 0], [-1, -1, 1, 0], [-1, -1, 0, 1], [-1, 1, 0, 1]] : [[-1, 1, 0, 0], [1, 1, 0, 0], [1, -1, 0, 0], [-1, -1, 0, 0]];
    const ways = bevel ? [[0, 1, 0], [k, k, 0], [1, 0, 2], [k, -k, 1], [0, -1, 1], [-k, -k, 1], [-1, 0, 3], [-k, k, 0]] : [[0, 1, 0], [1, 0, 2], [0, -1, 1], [-1, 0, 3]];
    const at = (a, p, w, face, along = 0) => [a, p[0], p[1], face, p[2], p[3], w[0], w[1], along];
    ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length], w = ways[i]; for (let s = 0; s < n; s++) { const a = (s / n) * 2 - 1, b = ((s + 1) / n) * 2 - 1; quad(at(b, p, w, w[2]), at(a, p, w, w[2]), at(a, q, w, w[2]), at(b, q, w, w[2])); } });
    for (const e of [-1, 1]) for (let i = 1; i < ring.length - 1; i++) { const t = [ring[0], ring[i], ring[i + 1]].map((p) => at(e, p, [0, 0], 4, e)); if (e > 0) t.reverse(); v.push(...t.flat()); }
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    for (const [i, size, from] of [[0, 4, 0], [1, 4, 16], [2, 1, 32]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, 36, from); }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ids); gl.enableVertexAttribArray(3); gl.vertexAttribIPointer(3, 1, gl.UNSIGNED_SHORT, 0, 0); gl.vertexAttribDivisor(3, 1);
    gl.bindVertexArray(null);
    return { vao, n: v.length / 9 };
  }
  /** Finds the faces the props had in the mesh, and takes them out of the picture. */
  async old(breathe) {
    const { city, props } = this, out = (this.was = []), iron = new Set([0x5c4031, 0x65635d, 0x91603b, 0xc6b693, 0x494540]);
    let k = -1;
    for (const p of props.list) {
      k++; await breathe();
      const [w, d, h] = p.size, c = Math.cos(p.q[2] === 0 ? 0 : 2 * Math.atan2(p.q[2], p.q[3])), s = Math.sin(2 * Math.atan2(p.q[2], p.q[3])), r = Math.hypot(w, d) / 2 + 0.12;
      for (const f of city.near([p.at[0] - r, p.at[1] - r, p.at[2] - 0.03], [p.at[0] + r, p.at[1] + r, p.at[2] + h + 0.05])) {
        const look = city.look(f), t = hex(look.tint);
        if (![0, 4, 9].includes(look.layer) || !iron.has(t) || (p.kind === "barrel") !== (t === 0x494540) && !(p.kind === "barrel" && t === 0x91603b)) continue;
        const [a, u, v, e] = city.shape(f), inside = [a, V.add(a, u), V.add(V.add(V.add(a, u), v), e), V.add(a, v)].every((q) => { const x = q[0] - p.at[0], y = q[1] - p.at[1], lx = c * x + s * y, ly = -s * x + c * y, z = q[2] - p.at[2]; return p.kind === "barrel" ? Math.hypot(lx, ly) < 0.37 && z > -0.02 && z < 0.86 : Math.abs(lx) < w / 2 + 0.03 && Math.abs(ly) < d / 2 + 0.08 && z > -0.02 && z < h + 0.035; });
        if (inside) out.push([f, k]);
      }
    }
    for (const [f] of out) city.gone.add(f);
  }
  /** What lies on a crate: [[place, tint]], and its faces go out of the mesh. */
  load(prop) {
    const { city, gl } = this, [x, y, z] = prop.at, h = prop.size[2], yaw = 2 * Math.atan2(prop.q[2], prop.q[3]), c = Math.cos(yaw), s = Math.sin(yaw), found = new Map();
    if (prop.kind === "barrel" || prop.loaded) return [];
    prop.loaded = [];
    for (const f of city.near([x - 0.45, y - 0.45, z + h - 0.05], [x + 0.45, y + 0.45, z + h + 0.17])) {
      const look = city.look(f);
      if (look.layer !== 3 || !FRUIT_TINTS.has(hex(look.tint))) continue;
      const [a, u, v] = city.shape(f), m = V.mad(V.mad(a, u, 0.5), v, 0.5), dx = m[0] - x, dy = m[1] - y, i = Math.round((c * dx + s * dy + 0.26) / 0.13), j = Math.round((c * dy - s * dx + 0.19) / 0.125);
      if (i < 0 || i > 4 || j < 0 || j > 3) continue;
      const lx = i * 0.13 - 0.26, ly = j * 0.125 - 0.19;
      prop.loaded.push(f); found.set(i * 4 + j, [[x + c * lx - s * ly, y + s * lx + c * ly, z + h - 0.008], look.tint]);
    }
    gl.activeTexture(gl.TEXTURE12);
    for (const f of prop.loaded) { city.gone.add(f); gl.texSubImage2D(gl.TEXTURE_2D, 0, (f % ROW) * 7 + 1, Math.floor(f / ROW), 2, 1, gl.RGBA_INTEGER, gl.SHORT, new Int16Array(8)); }
    return [...found].sort((a, b) => a[0] - b[0]).map((e) => e[1]);
  }
  /** Before the props are made anew. */
  unload() {
    const { city, gl } = this;
    gl.activeTexture(gl.TEXTURE12);
    for (const p of this.props.list) for (const f of p.loaded || []) { city.gone.delete(f); gl.texSubImage2D(gl.TEXTURE_2D, 0, (f % ROW) * 7 + 1, Math.floor(f / ROW), 2, 1, gl.RGBA_INTEGER, gl.SHORT, city.data, city.place(f) + 4); }
  }
  /** Shrinks the old faces to nothing. Their light is read first. */
  clear() {
    const { gl, lent } = this;
    gl.activeTexture(gl.TEXTURE12);
    for (const [f] of this.was) gl.texSubImage2D(gl.TEXTURE_2D, 0, (f % ROW) * 7 + 1, Math.floor(f / ROW), 2, 1, gl.RGBA_INTEGER, gl.SHORT, new Int16Array(8));
    void lent;
  }
  async start(shaders, book) {
    const { gl, lent } = this, texts = pieceTexts(lent.apart);
    this.book = book;
    const [full, lite, depth, cells] = await Promise.all([Promise.all(texts.full.map((t) => shaders.make(...t))), shaders.make(...texts.lite), shaders.make(...texts.depth), shaders.make(own(cellVertex), cellFragment)]);
    Object.assign(this, { full, lite, depth, cells });
    await this.old(() => new Promise((ok) => setTimeout(ok)));
    for (const p of [...full, lite]) { const u = p.use(); gl.uniform4fv(u.surface, lent.props); if (u.metals) gl.uniform1fv(u.metals, lent.metal); if (u.scarSize) gl.uniform1f(u.scarSize, book.size); }
    this.light();
    this.clear();
    this.there = true;
  }
  /** The light of every prop, from the faces it had. Asked for again when finer light arrives. */
  light() {
    const { gl, lent, props } = this, w = CELL_W * CELLS, h = CELL_H * 16;
    if (!this.cell) {
      this.cell = [0, 1].map(() => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; });
      this.frame = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame);
      this.cell.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0)); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
      const z = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, z); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, z);
      this.table = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.table); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, 2, Math.max(1, props.list.length));
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
      if (props.list.length) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 2, props.list.length, gl.RGBA, gl.FLOAT, new Float32Array(props.list.flatMap((p) => [...p.at, 2 * Math.atan2(p.q[2], p.q[3]), ...p.size, p.kind === "barrel" ? 1 : 0])));
      this.cellShape = gl.createVertexArray(); gl.bindVertexArray(this.cellShape); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Int32Array(this.was.flat()), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribIPointer(0, 2, gl.INT, 0, 0); gl.vertexAttribDivisor(0, 1);
      // The old faces are gone from the mesh by the time finer light comes, so their numbers are kept.
      this.kept = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.kept); const rows = Math.ceil(this.was.length / ROW) || 1; gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16I, 4096, rows); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
      const copy = new Int16Array(rows * WIDTH); this.was.forEach(([f], i) => { const o = this.city.place(f), t = Math.floor(i / ROW) * WIDTH + (i % ROW) * FACE; copy.set(this.city.data.subarray(o, o + FACE), t); }); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 4096, rows, gl.RGBA_INTEGER, gl.SHORT, copy);
      gl.bindVertexArray(this.cellShape); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Int32Array(this.was.flatMap(([, k], i) => [i, k])), gl.STATIC_DRAW); gl.vertexAttribIPointer(0, 2, gl.INT, 0, 0);
    }
    const u = this.cells.use();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame); gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const bind = (i, l, t) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(l, i); };
    bind(0, u.lightmap, lent.lightmap); bind(1, u.heading, lent.heading); bind(2, u.props, this.table); bind(3, u.faces, this.kept);
    gl.uniform2f(u.atlasSize, ...lent.atlas); gl.uniform1f(u.grow, 0);
    gl.bindVertexArray(this.cellShape); if (this.was.length) gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.was.length);
    this.from = [lent.lightmap, lent.heading];
  }
  /** The old faces near some lamps, for relight.js: [number among those kept, place in its sheet]. */
  lit(lamps) {
    if (!this.there) return null;
    const { city, props } = this, out = []; let x = 0, y = 0, row = 0;
    this.was.forEach(([f, k], i) => {
      const p = props.list[k];
      if (!lamps.some((l) => V.len(V.sub(l.at, p.at)) < l.reach + 0.8)) return;
      const o = city.place(f), w = city.data[o + 18] & 65535, h = city.data[o + 19] & 65535;
      if (x + w > 1024) { x = 0; y += row; row = 0; }
      if (y + h > 1024) return;
      out.push(i, x | (y << 16)); x += w; row = Math.max(row, h);
    });
    return out.length ? out : null;
  }
  /** New numbers to the graphics card, a row at a time. */
  send() {
    const { gl, props, lent } = this;
    if (this.there && (this.again || this.from[0] !== lent.lightmap || this.from[1] !== lent.heading)) { this.again = false; this.light(); }
    if (!props.dirty.size) return false;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.sheet);
    const n = ROW_PIECES * TEXELS;
    for (const r of props.dirty) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, r, n, 1, gl.RGBA, gl.FLOAT, props.data, r * n * 4);
    props.dirty.clear();
    return true;
  }
  /** The pieces in this picture, sorted by the bar they need. */
  choose(coarse, only = null) {
    const { lent, props } = this, b = lent.block, rows = [[], [], [], [], [], []], eye = [b[16], b[17], b[18]], flat = b[19] > 0, kx = Math.hypot(b[0], b[4], b[8]), ky = Math.hypot(b[1], b[5], b[9]);
    let any = false;
    for (const o of props.bodies.list) {
      if (!o.tag || (only && !only(o))) continue;
      const [x, y, z] = o.p, w = b[3] * x + b[7] * y + b[11] * z + b[15];
      if (!flat && w < -o.r) continue;
      if (Math.abs(b[0] * x + b[4] * y + b[8] * z + b[12]) > Math.abs(w) + o.r * (kx + 1) || Math.abs(b[1] * x + b[5] * y + b[9] * z + b[13]) > Math.abs(w) + o.r * (ky + 1)) continue;
      const far = flat ? 20 : Math.hypot(x - eye[0], y - eye[1], z - eye[2]);
      if (far > (coarse ? 26 : 60)) continue;
      const fine = !coarse && far < (this.small ? 3 : 8);
      any = true;
      for (const p of o.tag) rows[p.shape === BALL ? (coarse ? 4 : 1) : p.shape === RING ? (fine ? 2 : 5) : p.shape === STAVE ? (fine ? 1 : 4) : fine ? 0 : 3].push(p.id);
    }
    return any && rows;
  }
  /** `kind`: full, lite or depth. */
  draw(kind, mirror, polished, only) {
    if (!this.there || (kind === "full" && this.book.left)) return;
    const { gl, lent } = this;
    const rows = this.choose(kind !== "full", only);
    if (!rows) return;
    const begin = (made) => {
      const u = made.use();
      if (kind !== "depth") {
        lent.inputs(u, mirror, polished);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.cell[0]); // its own light in place of the city's
        const bind = (i, l, t, k = gl.TEXTURE_2D) => { if (!l) return; gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(k, t); gl.uniform1i(l, i); };
        bind(6, u.scars, this.book.sheet, gl.TEXTURE_2D_ARRAY); bind(8, u.lit, this.cell[1]); bind(9, u.fluence, lent.fluence, gl.TEXTURE_3D);
      }
      gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, this.sheet); gl.uniform1i(u.pieces, 7);
    };
    gl.disable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL);
    const total = rows.reduce((n, r) => n + r.length, 0); let at = 0;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ids);
    gl.bufferData(gl.ARRAY_BUFFER, total * 2, gl.STREAM_DRAW);
    for (const r of rows) for (const id of r) this.list[at++] = id;
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.list.subarray(0, total));
    const all = () => { at = 0; rows.forEach((r, i) => { if (!r.length) return; const { vao, n } = this.bars[i]; gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.ids); gl.vertexAttribIPointer(3, 1, gl.UNSIGNED_SHORT, 0, at * 2); gl.drawArraysInstanced(gl.TRIANGLES, 0, n, r.length); at += r.length; }); };
    if (kind !== "full") { begin(this[kind]); all(); }
    else {
      this.full.forEach((made, i) => { if (lent.apart) gl.bindFramebuffer(gl.FRAMEBUFFER, lent.scene.parts[i]); begin(made); all(); });
      if (lent.apart) gl.bindFramebuffer(gl.FRAMEBUFFER, lent.scene.buffer);
    }
    this.drawn = total;
    gl.enable(gl.CULL_FACE);
  }
}
/** glow() and what it needs, taken from the city's own text. */
const airGlow = () => airlight;
// Takes light out of the bake, or lets it in, while the game runs. The bake holds the
// sum of all lamps. It says of each lamp where it is, how strong and how far it
// reaches, so the share of one can be worked out again, by the very formula of
// pipeline/bake.cpp, for every point of light it falls on, with pictures of what the
// lamp sees for the shadows. A lamp that goes out is subtracted. Where a crate or
// barrel stood, the light it kept away is added.
//
// All of it happens on the graphics card, on the faces within reach only, in a sheet of
// their own; then the light map gets the result. Nothing needs to be baked again.
const SHEET = 1024, CUBE = 384, MOST_BOXES = 8;
const CUBE_SIDES = [[[1, 0, 0], [0, 0, -1], [0, -1, 0]], [[-1, 0, 0], [0, 0, 1], [0, -1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, 1]], [[0, -1, 0], [1, 0, 0], [0, 0, -1]], [[0, 0, 1], [1, 0, 0], [0, -1, 0]], [[0, 0, -1], [-1, 0, 0], [0, -1, 0]]]; // looking, right, up, as graphics cards count them
const REL_NEAR = 0.03, REL_FAR = 40;
const reFaces = `
precision highp isampler2D;
precision highp sampler3D;
precision highp samplerCubeShadow;
uniform isampler2D faces;
#define TEXEL(f,k) texelFetch(faces,ivec2((f)%${ROW}*7+(k),(f)/${ROW}),0)
const vec3 MID=vec3(${CX},${CY},0.);
`;
const reCast = `${reFaces}
uniform mat4 lens;uniform float units;
void main(){
    int f=gl_VertexID>>2,c=gl_VertexID&3;
    ivec4 o=TEXEL(f,0);ivec3 p=o.xyz;
    if(c==1||c==2)p+=TEXEL(f,1).xyz;
    if(c>1)p+=TEXEL(f,2).xyz;
    if(c==2)p+=TEXEL(f,3).xyz;
    // Leaves let the light by, as in the bake.
    gl_Position=(o.w&63)==16?vec4(2.,2.,2.,1.):lens*vec4(vec3(p)/units+MID,1.);
}`;
/** Lays the light of each face out in the sheet, or back into the map. */
const reSpread = `${reFaces}
layout(location=0) in ivec2 what; // face, place in the sheet
uniform vec2 whole;uniform bool back;uniform float units;
flat out int face;flat out ivec4 rect;flat out ivec2 home;flat out float own;out vec2 at;
void main(){
    int c=int[6](0,1,2,0,2,3)[gl_VertexID%6];
    ivec2 q=ivec2(c==1||c==2,c>1);
    face=what.x&0x3fffffff;own=what.x>face?1.:0.;rect=TEXEL(face,4)&65535;home=ivec2(what.y&65535,what.y>>16);
    at=vec2(q*rect.zw);
    gl_Position=vec4((vec2((back?rect.xy:home)+q*rect.zw))/whole*2.-1.,0.,1.);
}`;
const reLamp = `${reFaces}
flat in int face;flat in ivec4 rect;in vec2 at;
layout(location=0) out vec4 light;
layout(location=1) out vec4 way;
uniform float units;
uniform vec4 lamp;     // w: reach
uniform vec3 hue;
uniform vec3 from;     // the lamp again, a little beside itself: a flame is no point
uniform samplerCubeShadow seen;
uniform vec4 boxAt[${MOST_BOXES}],boxSize[${MOST_BOXES}]; // things that stand about: place and turn; size, 1 for a round one
uniform int boxes;
uniform bool opens;    // the first box is no longer there: only the light it kept away counts
float sees(vec3 p){
    vec3 d=p-from,a=abs(d);float m=max(a.x,max(a.y,a.z)),n=${REL_NEAR},f=${REL_FAR.toFixed(1)};
    m=max(n*1.01,m*.9985-.008);
    return texture(seen,vec4(d,((f+n)/(f-n)-2.*f*n/((f-n)*m))*.5+.5));
}
bool stops(int i,vec3 p,vec3 to){
    float c=cos(boxAt[i].w),s=sin(boxAt[i].w);
    mat3 M=mat3(c,-s,0.,s,c,0.,0.,0.,1.);
    vec3 o=M*(p-boxAt[i].xyz),d=M*(to-p),h=boxSize[i].xyz;
    float z0=-o.z/(abs(d.z)<1e-6?1e-6:d.z),z1=(h.z-o.z)/(abs(d.z)<1e-6?1e-6:d.z),lo=max(0.,min(z0,z1)),hi=min(1.,max(z0,z1));
    if(boxSize[i].w>.5){
        float r=h.x*.482,A=dot(d.xy,d.xy),B=dot(o.xy,d.xy),C=dot(o.xy,o.xy)-r*r,D=B*B-A*C;
        if(D<0.)return false;
        D=sqrt(D);lo=max(lo,(-B-D)/max(A,1e-9));hi=min(hi,(-B+D)/max(A,1e-9));
    }else{
        vec2 e=vec2(abs(d.x)<1e-6?1e-6:d.x,abs(d.y)<1e-6?1e-6:d.y),a=(-h.xy*.5-o.xy)/e,b=(h.xy*.5-o.xy)/e;
        lo=max(lo,max(min(a.x,b.x),min(a.y,b.y)));hi=min(hi,min(max(a.x,b.x),max(a.y,b.y)));
    }
    return hi>lo+1e-4;
}
void main(){
    vec2 k=(floor(at)+.5)/vec2(rect.zw);
    ivec4 o=TEXEL(face,0),U=TEXEL(face,1),W=TEXEL(face,2);
    vec3 u=vec3(U.xyz),v=vec3(W.xyz),p=(vec3(o.xyz)+k.x*u+k.y*v+k.x*k.y*vec3(TEXEL(face,3).xyz))/units+MID;
    vec3 x=normalize(u),N=normalize(cross(u,v)),y=cross(N,x);
    int kind=o.w&63;
    vec3 d=lamp.xyz-p;float d2=dot(d,d);
    light=vec4(0.);way=vec4(0.);
    if(d2>lamp.w*lamp.w*1.7)return;
    float ndl=dot(N,d)/sqrt(d2+.001),fade=max(0.,1.-d2/(lamp.w*lamp.w)),side=1.,pass=1.;
    vec3 tint=vec3(1.);
    if(ndl<=0.&&kind==6){side=-1.;pass=.34;vec3 a=vec3(U.w&255,U.w>>8&255,W.w&255)/255.;tint=a*a*.85+.06;}
    else if(ndl<=0.)pass=0.;
    vec3 q=p+N*(.009*side);
    float open=1.;
    if(opens){if(!stops(0,q,from))return;}
    for(int i=opens?1:0;i<boxes;i++)if(stops(i,q,from)){open=0.;break;}
    float power=abs(ndl)*fade*fade*pass/(d2+.12);
    if(power>0.)power*=open*sees(q);
    light.rgb=hue*tint*power;
    vec3 l=side<0.?N:d/sqrt(d2+.001);
    way.xy=vec2(dot(l,x),dot(l,y))*dot(light.rgb,vec3(.3,.55,.15));
    // What it gave to the air near by. The light that came off other walls goes with it.
    vec3 b=p+N*.45;vec3 e=lamp.xyz-b;float b2=dot(e,e),r=lamp.w*1.35,t=max(0.,1.-b2/(r*r));
    light.a=opens?0.:dot(hue,vec3(.3,.55,.15))*t*t/(b2+1.1)*(.3+.7*sees(b))*open;
}`;
const reOld = `${reFaces}
flat in int face;flat in ivec4 rect;in vec2 at;
layout(location=0) out vec4 light;
layout(location=1) out vec4 way;
uniform sampler2D lightmap,heading;uniform bool flat_;
void main(){
    ivec2 t=rect.xy+ivec2(at);
    light=vec4((exp2(texelFetch(lightmap,t,0).rgb*10.2)-1.)/64.,1.);
    way=vec4(flat_?vec2(0.):texelFetch(heading,t,0).rg*2.-1.,0.,1.);
}`;
const reNew = `${reFaces}
flat in int face;flat in ivec4 rect;flat in ivec2 home;flat in float own;in vec2 at;
layout(location=0) out vec4 pixel;
uniform float units;
uniform sampler2D light,way,add,ways;
uniform sampler3D fluence;
uniform vec4 boxAt[${MOST_BOXES}],boxSize[${MOST_BOXES}];
uniform int boxes;
uniform bool opens,turns;uniform vec3 hue;uniform vec2 bounce; // of the air's light, how much comes back from walls
vec3 air(vec3 p){return textureLod(fluence,vec3((p.xy-MID.xy+80.)/160.,(p.z+3.)/64.),0.).rgb;}
bool stops(int i,vec3 p,vec3 d){
    float c=cos(boxAt[i].w),s=sin(boxAt[i].w);
    mat3 M=mat3(c,-s,0.,s,c,0.,0.,0.,1.);
    vec3 o=M*(p-boxAt[i].xyz),h=boxSize[i].xyz;d=M*d;d+=vec3(lessThan(abs(d),vec3(1e-6)))*1e-6;
    vec3 a=(vec3(-h.xy*.5,0.)-o)/d,b=(vec3(h.xy*.5,h.z)-o)/d,l=min(a,b),m=max(a,b);
    return min(m.x,min(m.y,m.z))>max(0.,max(l.x,max(l.y,l.z)));
}
void main(){
    ivec2 t=home+ivec2(at);
    vec4 was=texelFetch(light,t,0),more=texelFetch(add,t,0);
    vec2 w0=texelFetch(way,t,0).xy,w1=texelFetch(ways,t,0).xy;
    vec3 now;float l0=dot(was.rgb,vec3(.3,.55,.15));vec2 lean;
    if(opens){
        vec2 k=(floor(at)+.5)/vec2(rect.zw);
        vec3 u=vec3(TEXEL(face,1).xyz),v=vec3(TEXEL(face,2).xyz),p=(vec3(TEXEL(face,0).xyz)+k.x*u+k.y*v+k.x*k.y*vec3(TEXEL(face,3).xyz))/units+MID,x=normalize(u),N=normalize(cross(u,v)),y=cross(N,x);
        // How much of the sky of this point the box took up.
        float shut=0.;
        for(int i=0;i<40;i++){float r=(float(i)+.5)/40.,a=float(i)*2.39996;vec3 d=(x*cos(a)+y*sin(a))*sqrt(r)+N*sqrt(1.-r);if(stops(0,p+N*.004,d)){bool other=false;for(int j=1;j<boxes;j++)if(stops(j,p+N*.004,d))other=true;if(!other)shut+=.025;}}
        now=was.rgb+more.rgb+shut*(air(p+N*.45)*bounce.x+vec3(.0065,.0098,.0145)*.5);
        lean=w0*l0*(1.-shut)+w1;
    }else{
        // First what came straight from the lamp, then what other walls gave back of it.
        now=max(was.rgb-more.rgb,vec3(0.));
        vec3 back=hue*more.a*bounce.y;
        now=max(now-back,now*.06);
        // Where nearly all of the light was this lamp's, little is left but the errors of the sum, and those
        // have a colour of their own. There the light has the colour of the air, and never more than it.
        vec2 k=(floor(at)+.5)/vec2(rect.zw);
        vec3 u=vec3(TEXEL(face,1).xyz),v=vec3(TEXEL(face,2).xyz),p=(vec3(TEXEL(face,0).xyz)+k.x*u+k.y*v)/units+MID,N=normalize(cross(u,v)),a=air(p+N*.6)*.5+vec3(.0065,.0098,.0145)*.4;
        float left=dot(now,vec3(.3,.55,.15))/max(l0,1e-5),doubt=max(own,1.-smoothstep(.04,.22,left));
        vec3 part=now/a;
        // Red neon takes nearly all the red and leaves the green and blue of others. What little red they
        // brought is lost in the errors of the sum, so it comes back in the colour of the air.
        float most=max(hue.r,max(hue.g,hue.b)),pure=smoothstep(.7,.9,1.-min(hue.r,min(hue.g,hue.b))/max(most,1e-5));
        vec3 sure=smoothstep(vec3(.05),vec3(.4),now/max(was.rgb,vec3(1e-5)));float sum=dot(sure,vec3(1.));
        if(pure>0.&&sum>.3){now=max(now,a*(dot(sure,part)/sum)*.85*pure*(1.-sure));now=min(now,was.rgb);part=now/a;}
        now=mix(now,a*min(own>0.?.8:4.,min(part.x,min(part.y,part.z))),doubt);
        lean=w0*l0-w1;
    }
    float l1=dot(now,vec3(.3,.55,.15));
    lean/=max(l1,1e-4);lean/=max(1.,length(lean)/.97);
    pixel=turns?vec4(lean*.5+.5,0.,1.):vec4(log2(1.+now*64.)/10.2,1.);
}`;
/** One layer of the air, less the lamp. */
const reAir = `
precision highp sampler3D;precision highp samplerCubeShadow;
in vec2 uv;
layout(location=0) out vec4 pixel;
uniform sampler2D before;uniform samplerCubeShadow seen;
uniform vec4 lamp;uniform vec3 hue,from;uniform float level;
void main(){
    ivec2 t=ivec2(gl_FragCoord.xy);
    vec3 p=vec3((gl_FragCoord.xy/128.)*160.-80.+vec2(${CX},${CY}),(level+.5)/40.*64.-3.),d=lamp.xyz-p,e=p-from,a=abs(e);
    float d2=dot(d,d),r=lamp.w*1.35,k=max(0.,1.-d2/(r*r)),m=max(a.x,max(a.y,a.z)),n=${REL_NEAR},f=${REL_FAR.toFixed(1)};
    m=max(n*1.01,m*.995-.02);
    float v=texture(seen,vec4(e,((f+n)/(f-n)-2.*f*n/((f-n)*m))*.5+.5));
    vec3 was=texelFetch(before,t,0).rgb;
    pixel=vec4(max(was-hue*k*k*v/(d2+1.1),was*.02),1.);
}`;

class Relight {
  constructor(gl, city, lent, small) {
    Object.assign(this, { gl, city, lent, small, jobs: [], spent: 0 });
    this.lamps = lent.lights.map((l, i) => ({ i, at: l.slice(0, 3), hue: l.slice(3, 6), size: l[6], reach: l[7], power: 0.3 * l[3] + 0.55 * l[4] + 0.15 * l[5], out: false }));
  }
  async start(shaders) {
    const { gl } = this, plain = "void main(){}", text = "precision highp sampler2D;\n";
    [this.cast, this.old, this.lamp, this.fresh, this.airs] = await Promise.all([shaders.make(reCast, plain), shaders.make(reSpread, text + reOld), shaders.make(reSpread, text + reLamp), shaders.make(reSpread, text + reNew), shaders.make(screenful, text + reAir)]);
    const flat = (format, size) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, format, size, size); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); return t; };
    this.make = (size = SHEET, cube = CUBE) => {
      if (this.sheets) return;
      this.sheets = [0, 1, 2, 3].map(() => flat(gl.RGBA16F, size)); // light, way, add, ways
      this.frames = [0, 1, 2].map(() => gl.createFramebuffer());
      for (const i of [0, 1]) { gl.bindFramebuffer(gl.FRAMEBUFFER, this.frames[i]); for (const k of [0, 1]) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + k, gl.TEXTURE_2D, this.sheets[i * 2 + k], 0); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]); }
      this.cube = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_CUBE_MAP, this.cube); gl.texStorage2D(gl.TEXTURE_CUBE_MAP, 1, gl.DEPTH_COMPONENT24, cube, cube);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_CUBE_MAP, k, v);
      this.dark = gl.createFramebuffer();
      this.list = gl.createVertexArray(); this.rows = gl.createBuffer(); gl.bindVertexArray(this.list); gl.bindBuffer(gl.ARRAY_BUFFER, this.rows); gl.enableVertexAttribArray(0); gl.vertexAttribIPointer(0, 2, gl.INT, 0, 0); gl.vertexAttribDivisor(0, 1); gl.bindVertexArray(null);
      this.level = flat(gl.RGBA16F, Math.max(size, 128));
    };
  }
  /** Many drivers finish a program only when it first draws, and five of them would hold up the picture when the
   * first lamp is shot. So each draws once behind the title, into small sheets that are thrown away again. What
   * belongs to the city is touched in a single point, and that one keeps its value: the lamp has no light. */
  rehearse() {
    if (!this.cast || this.sheets) return;
    const { gl, lent } = this, l = this.lamps[0], lamp = { ...l, hue: [0, 0, 0] }, [w, h] = lent.atlas;
    this.make(16, 16); this.reach = 1;
    const size = (u, w, h) => { gl.uniform2f(u.whole, w, h); gl.uniform1f(u.units, this.city.units); };
    const target = (i) => { gl.bindFramebuffer(gl.FRAMEBUFFER, this.frames[i]); gl.viewport(0, 0, 16, 16); };
    gl.disable(gl.SCISSOR_TEST); gl.colorMask(true, true, true, true);
    gl.bindVertexArray(this.list); gl.bindBuffer(gl.ARRAY_BUFFER, this.rows); gl.bufferData(gl.ARRAY_BUFFER, new Int32Array([0, 0]), gl.STREAM_DRAW);
    const one = () => { gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.disable(gl.CULL_FACE); gl.bindVertexArray(this.list); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, 1); };
    let u = this.old.use(); target(0); size(u, 16, 16); gl.disable(gl.BLEND); gl.uniform1i(u.back, 0); gl.uniform1i(u.flat_, lent.fine() ? 0 : 1);
    this.bind(0, u.lightmap, lent.lightmap); this.bind(1, u.heading, lent.heading); one();
    this.shadow(l.at, null, 16);
    u = this.lamp.use(); target(1); size(u, 16, 16); gl.uniform1i(u.back, 0); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE);
    gl.uniform4f(u.lamp, ...l.at, l.reach); gl.uniform3f(u.hue, 0, 0, 0); gl.uniform3f(u.from, ...l.at); this.boxes(u, []); this.bind(0, u.seen, this.cube, gl.TEXTURE_CUBE_MAP); one();
    gl.disable(gl.BLEND);
    u = this.fresh.use(); gl.uniform1i(u.back, 1); gl.uniform3f(u.hue, 1, 1, 1); gl.uniform2f(u.bounce, ...BOUNCE); this.boxes(u, []);
    this.bind(0, u.light, this.sheets[0]); this.bind(1, u.way, this.sheets[1]); this.bind(2, u.add, this.sheets[2]); this.bind(3, u.ways, this.sheets[3]); this.bind(4, u.fluence, lent.fluence, gl.TEXTURE_3D);
    // The last point of the sheet. The face that is drawn does not reach it.
    gl.enable(gl.SCISSOR_TEST); gl.scissor(w - 1, h - 1, 1, 1);
    for (const turns of lent.fine() ? [0, 1] : [0]) { gl.uniform1i(u.turns, turns); size(u, w, h); gl.bindFramebuffer(gl.FRAMEBUFFER, this.frames[2]); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, turns ? lent.heading : lent.lightmap, 0); gl.drawBuffers([gl.COLOR_ATTACHMENT0]); gl.viewport(0, 0, w, h); one(); }
    gl.disable(gl.SCISSOR_TEST);
    this.thin(lamp, l.at);
    for (const t of [...this.sheets, this.cube, this.level, this.kept]) gl.deleteTexture(t);
    for (const f of [...this.frames, this.dark]) gl.deleteFramebuffer(f);
    gl.deleteVertexArray(this.list); gl.deleteBuffer(this.rows);
    this.sheets = this.kept = this.box = null;
    gl.depthMask(true); gl.enable(gl.DEPTH_TEST); gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  /** The faces some light can fall on, each with a place in the sheet. Several lists if one sheet is too small. */
  faces(lamps, near = null, own = null) {
    const { city } = this, d = city.data, found = [], lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const l of lamps) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], l.at[k] - l.reach); hi[k] = Math.max(hi[k], l.at[k] + l.reach); }
    if (near) for (let k = 0; k < 3; k++) { lo[k] = Math.max(lo[k], near.at[k] - near.r); hi[k] = Math.min(hi[k], near.at[k] + near.r); }
    // A city has hundreds of thousands of faces, so they are weighed in its own whole numbers and without a single new array.
    const U = city.units, lx = (lo[0] - CX) * U, ly = (lo[1] - CY) * U, lz = lo[2] * U, hx = (hi[0] - CX) * U, hy = (hi[1] - CY) * U, hz = hi[2] * U, n_ = lamps.length,
      spots = new Float64Array(n_ * 4); // place and reach of the lamps, in the same numbers
    lamps.forEach((l, i) => spots.set([(l.at[0] - CX) * U, (l.at[1] - CY) * U, l.at[2] * U, l.reach * U], i * 4));
    for (const b of city.still) {
      if (b.x - b.ex > hi[0] || b.x + b.ex < lo[0] || b.y - b.ey > hi[1] || b.y + b.ey < lo[1] || b.z - b.ez > hi[2] || b.z + b.ez < lo[2]) continue;
      for (const [from, n] of b.ranges[0]) for (let f = from / 6, e = f + n / 6; f < e; f++) {
        const o = Math.floor(f / ROW) * WIDTH + (f % ROW) * FACE;
        let a = d[o], u = d[o + 4], v = d[o + 8], w = u + v + d[o + 12], x = Math.min(0, u, v, w), y = Math.max(0, u, v, w);
        if (a + x > hx || a + y < lx) continue;
        const m0 = a + (x + y) / 2; let r = (y - x) * (y - x);
        a = d[o + 1]; u = d[o + 5]; v = d[o + 9]; w = u + v + d[o + 13]; x = Math.min(0, u, v, w); y = Math.max(0, u, v, w);
        if (a + x > hy || a + y < ly) continue;
        const m1 = a + (x + y) / 2; r += (y - x) * (y - x);
        a = d[o + 2]; u = d[o + 6]; v = d[o + 10]; w = u + v + d[o + 14]; x = Math.min(0, u, v, w); y = Math.max(0, u, v, w);
        if (a + x > hz || a + y < lz) continue;
        const m2 = a + (x + y) / 2; r += (y - x) * (y - x);
        if ((d[o + 3] & 63) === 16 || city.gone.has(f)) continue;
        r = Math.sqrt(r) / 2;
        for (let i = 0; i < n_ * 4; i += 4) {
          const p = spots[i] - m0, q = spots[i + 1] - m1, t = spots[i + 2] - m2, far = spots[i + 3] + r;
          if (p * p + q * q + t * t < far * far) { found.push([f, d[o + 18] & 65535, d[o + 19] & 65535]); break; }
        }
      }
    }
    found.sort((a, b) => b[2] - a[2]);
    const lists = []; let now = [], x = 0, y = 0, row = 0;
    for (const [f, w, h] of found) {
      if (w > SHEET || h > SHEET) continue;
      if (x + w > SHEET) { x = 0; y += row; row = 0; }
      if (y + h > SHEET) { lists.push(now); now = []; x = y = row = 0; }
      now.push(own?.has(f) ? f | (1 << 30) : f, x | (y << 16)); x += w; row = Math.max(row, h);
    }
    if (now.length) lists.push(now);
    return lists;
  }
  bind(i, l, t, kind = this.gl.TEXTURE_2D) { const { gl } = this; if (!l) return; gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(kind, t); gl.uniform1i(l, i); }
  /** What can be seen from one spot, on the sides that are asked for. */
  shadow(at, only = null, side = CUBE) {
    const { gl, lent } = this, u = this.cast.use(), a = (REL_FAR + REL_NEAR) / (REL_FAR - REL_NEAR), b = (-2 * REL_FAR * REL_NEAR) / (REL_FAR - REL_NEAR);
    gl.uniform1i(u.faces, 5); gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, lent.sheet);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.dark); gl.viewport(0, 0, side, side); gl.bindVertexArray(lent.index); gl.uniform1f(u.units, this.city.units);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.clearDepth(1);
    // The blocks within reach are the same for all six sides.
    const near = (this.nearby ||= []), { reach } = this, [px, py, pz] = at; near.length = 0;
    for (const o of this.city.still) { const p = Math.max(0, Math.abs(o.x - px) - o.ex), q = Math.max(0, Math.abs(o.y - py) - o.ey), t = Math.max(0, Math.abs(o.z - pz) - o.ez); if (p * p + q * q + t * t <= reach * reach) near.push(o); }
    CUBE_SIDES.forEach(([z, x, y], i) => {
      if (only && !only(z)) return;
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, this.cube, 0);
      gl.drawBuffers([gl.NONE]); gl.clear(gl.DEPTH_BUFFER_BIT);
      const m = new Float32Array(16);
      for (let k = 0; k < 3; k++) { m[k * 4] = x[k]; m[k * 4 + 1] = y[k]; m[k * 4 + 2] = z[k] * a; m[k * 4 + 3] = z[k]; }
      m[12] = -V.dot(x, at); m[13] = -V.dot(y, at); m[14] = -V.dot(z, at) * a + b; m[15] = -V.dot(z, at);
      gl.uniformMatrix4fv(u.lens, false, m);
      const [x0, x1, x2] = x, [y0, y1, y2] = y, [z0, z1, z2] = z;
      for (const o of near) {
        const p = o.x - px, q = o.y - py, t = o.z - pz, { ex, ey, ez } = o, edge = p * z0 + q * z1 + t * z2 + Math.abs(z0) * ex + Math.abs(z1) * ey + Math.abs(z2) * ez;
        if (edge < 0 || Math.abs(p * x0 + q * x1 + t * x2) - (Math.abs(x0) * ex + Math.abs(x1) * ey + Math.abs(x2) * ez) > edge || Math.abs(p * y0 + q * y1 + t * y2) - (Math.abs(y0) * ex + Math.abs(y1) * ey + Math.abs(y2) * ez) > edge) continue;
        for (const [from, n] of o.ranges[0]) if (n) gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_INT, from * 4);
      }
    });
  }
  boxes(u, list) {
    const { gl } = this, at = new Float32Array(MOST_BOXES * 4), size = new Float32Array(MOST_BOXES * 4);
    list.slice(0, MOST_BOXES).forEach((p, i) => { at.set([...p.at, 2 * Math.atan2(p.q[2], p.q[3])], i * 4); size.set([p.size[0] - 0.05, p.size[1] - 0.05, p.size[2] - 0.025, p.kind === "barrel" ? 1 : 0], i * 4); });
    gl.uniform4fv(u.boxAt, at); gl.uniform4fv(u.boxSize, size); gl.uniform1i(u.boxes, Math.min(list.length, MOST_BOXES));
  }
  /** Lamps that go out all at once. `stand`: crates and barrels still in place. */
  dim(lamps, stand, own = null) {
    lamps = lamps.filter((l) => !l.out);
    if (!lamps.length) return;
    for (const l of lamps) l.out = true;
    const reach = Math.max(...lamps.map((l) => l.reach)), mid = V.mul(lamps.reduce((s, l) => V.add(s, l.at), [0, 0, 0]), 1 / lamps.length);
    const near = stand.map((p) => [V.len(V.sub(p.at, mid)), p]).filter(([d]) => d < reach + 1).sort((a, b) => a[0] - b[0]).slice(0, MOST_BOXES).map(([, p]) => p), power = lamps.reduce((s, l) => s + l.power, 0), hue = lamps.reduce((s, l) => V.add(s, l.hue), [0, 0, 0]);
    const each = Math.max(this.small ? 3 : 4, Math.round((this.small ? 4 : 12) / lamps.length));
    this.work(this.faces(lamps, null, own), lamps.map((l) => [l, each]), near, false, V.mul(hue, 1 / Math.max(power, 1e-6)));
    // The boards of crates and barrels keep their light in the places of the faces they replace.
    const boards = this.things?.lit(lamps);
    if (boards) { this.gl.activeTexture(this.gl.TEXTURE12); this.gl.bindTexture(this.gl.TEXTURE_2D, this.things.kept); this.work([boards], lamps.map((l) => [l, 2]), near, false, V.mul(hue, 1 / Math.max(power, 1e-6)), undefined, false); this.gl.activeTexture(this.gl.TEXTURE12); this.gl.bindTexture(this.gl.TEXTURE_2D, this.lent.sheet); this.things.again = true; }
  }
  /** A thing that stood in the light since the bake is gone. */
  open(prop, stand) {
    const top = V.add(prop.at, [0, 0, prop.size[2] / 2]), r = prop.r;
    const lamps = this.lamps.filter((l) => !l.out).map((l) => { const d = Math.max(0.2, V.len(V.sub(l.at, top)) - r * 0.6); return [d < l.reach ? (l.power * (1 - (d / l.reach) ** 2) ** 2) / (d * d + 0.12) : 0, l]; }).filter(([k]) => k > 0.004).sort((a, b) => b[0] - a[0]).slice(0, this.small ? 4 : 10).map(([, l]) => l);
    const boxes = [prop, ...stand.filter((p) => p !== prop && V.len(V.sub(p.at, prop.at)) < 6).sort((a, b) => V.len(V.sub(a.at, prop.at)) - V.len(V.sub(b.at, prop.at))).slice(0, MOST_BOXES - 1)];
    this.work(this.faces(lamps.length ? lamps : [{ at: top, reach: 1.5 }], { at: top, r: 4.5 }), lamps.map((l) => [l, this.small ? 2 : 5]), boxes, true, [1, 1, 1], (l) => (z) => { const d = V.sub(top, l.at), a = V.dot(d, z), o = V.len(V.sub(d, V.mul(z, a))); return a + r > 0 && o - r * 1.6 < a + r; });
  }
  work(lists, lamps, boxes, opens, hue, only = () => null, air = true) {
    if (!this.cast) return;
    this.make();
    this.changed = true;
    const { gl, lent } = this, was = performance.now(), chance = new Chance(5), size = (u, w, h) => { gl.uniform2f(u.whole, w, h); gl.uniform1f(u.units, this.city.units); };
    const target = (i) => { gl.bindFramebuffer(gl.FRAMEBUFFER, this.frames[i]); gl.viewport(0, 0, SHEET, SHEET); };
    gl.disable(gl.SCISSOR_TEST); gl.colorMask(true, true, true, true);
    this.count = 0;
    lists.forEach((list, part) => {
      const n = list.length / 2; this.count += n;
      gl.bindVertexArray(this.list); gl.bindBuffer(gl.ARRAY_BUFFER, this.rows); gl.bufferData(gl.ARRAY_BUFFER, new Int32Array(list), gl.STREAM_DRAW);
      const all = () => { gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.disable(gl.CULL_FACE); gl.bindVertexArray(this.list); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, n); };
      let u = this.old.use(); target(0); size(u, SHEET, SHEET); gl.disable(gl.BLEND); gl.uniform1i(u.back, 0); gl.uniform1i(u.flat_, lent.fine() ? 0 : 1);
      this.bind(0, u.lightmap, lent.lightmap); this.bind(1, u.heading, lent.heading); all();
      target(1); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      for (const [l, each] of lamps) {
        this.reach = l.reach * 1.35;
        for (let k = 0; k < each; k++) {
          const off = l.size * (each > 1 ? 1 : 0), from = V.add(l.at, [chance.in(-0.5, 0.5) * off, chance.in(-0.5, 0.5) * off, chance.in(-0.5, 0.5) * off]);
          this.shadow(from, only(l));
          u = this.lamp.use(); target(1); size(u, SHEET, SHEET); gl.uniform1i(u.back, 0); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE);
          gl.uniform4f(u.lamp, ...l.at, l.reach); gl.uniform3f(u.hue, ...V.mul(l.hue, 1 / each)); gl.uniform3f(u.from, ...from); gl.uniform1i(u.opens, +opens); this.boxes(u, boxes); this.bind(0, u.seen, this.cube, gl.TEXTURE_CUBE_MAP); all();
          if (air && !opens && k === each - 1 && part === lists.length - 1) this.thin(l, from);
        }
      }
      gl.disable(gl.BLEND);
      u = this.fresh.use(); gl.uniform1i(u.back, 1); gl.uniform1i(u.opens, +opens); gl.uniform3f(u.hue, ...hue); gl.uniform2f(u.bounce, ...BOUNCE); this.boxes(u, boxes);
      this.bind(0, u.light, this.sheets[0]); this.bind(1, u.way, this.sheets[1]); this.bind(2, u.add, this.sheets[2]); this.bind(3, u.ways, this.sheets[3]); this.bind(4, u.fluence, lent.fluence, gl.TEXTURE_3D);
      for (const turns of lent.fine() ? [0, 1] : [0]) { gl.uniform1i(u.turns, turns); size(u, ...lent.atlas); gl.bindFramebuffer(gl.FRAMEBUFFER, this.frames[2]); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, turns ? lent.heading : lent.lightmap, 0); gl.drawBuffers([gl.COLOR_ATTACHMENT0]); gl.viewport(0, 0, ...lent.atlas); all(); }
    });
    gl.depthMask(true); gl.enable(gl.DEPTH_TEST); gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    lent.refresh();
    this.spent = performance.now() - was;
  }
  /** Takes a lamp out of the air, for haze, smoke and whatever moves. */
  thin(l, from) {
    const { gl, lent } = this, r = l.reach * 1.35, cell = (v, k) => (k === 2 ? ((v + 3) / 64) * 40 : ((v - (k ? CY : CX) + 80) / 160) * 128), a = l.at.map((v, k) => Math.floor(cell(v - r, k))), b = l.at.map((v, k) => Math.ceil(cell(v + r, k)));
    const x = clamp(a[0], 0, 127), y = clamp(a[1], 0, 127), w = clamp(b[0], 1, 128) - x, h = clamp(b[1], 1, 128) - y;
    if (w <= 0 || h <= 0) return;
    this.keep();
    const u = this.airs.use(); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    gl.uniform4f(u.lamp, ...l.at, l.reach); gl.uniform3f(u.hue, ...l.hue); gl.uniform3f(u.from, ...from); this.bind(0, u.seen, this.cube, gl.TEXTURE_CUBE_MAP);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frames[2]); gl.bindVertexArray(this.list); gl.enable(gl.SCISSOR_TEST); gl.scissor(x, y, w, h); gl.viewport(0, 0, 128, 128);
    for (let k = clamp(a[2], 0, 39); k < clamp(b[2], 0, 40); k++) {
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, lent.fluence, 0, k); gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.level); gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, x, y, x, y, w, h); gl.uniform1i(u.before, 1);
      gl.uniform1f(u.level, k); gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.disable(gl.SCISSOR_TEST);
    a[0] = x; a[1] = y; a[2] = clamp(a[2], 0, 39); b[0] = x + w; b[1] = y + h; b[2] = clamp(b[2], 1, 40);
    this.box = this.box ? [0, 1, 2].map((k) => [Math.min(this.box[k][0], a[k]), Math.max(this.box[k][1], b[k])]) : a.map((v, k) => [v, b[k]]);
  }
  /** The air as the bake has it, kept aside before the first change. */
  keep() {
    if (this.kept) return;
    const { gl, lent } = this, t = (this.kept = gl.createTexture());
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_3D, t); gl.texStorage3D(gl.TEXTURE_3D, 1, gl.RGBA16F, 128, 128, 40);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frames[2]);
    for (let k = 0; k < 40; k++) { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, lent.fluence, 0, k); gl.copyTexSubImage3D(gl.TEXTURE_3D, 0, 0, 0, k, 0, 0, 128, 128); }
    this.airy = lent.airy.slice();
  }
  /** The processor has the air's light too, for what it draws by itself. It is told a few pictures later, so nobody waits. */
  tell() {
    const { gl, lent } = this;
    if (this.asked) {
      const { box: [[x0, x1], [y0, y1], [z0, z1]], fence, buffer, frames } = this.asked;
      if (frames < 2 || gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) { this.asked.frames++; return; }
      const w = x1 - x0, h = y1 - y0, got = new Float32Array(w * h * (z1 - z0) * 4);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, got); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); gl.deleteBuffer(buffer); gl.deleteSync(fence);
      for (let k = z0, i = 0; k < z1; k++) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++, i += 4) { const p = (((k >> 3) * 128 + y) * lent.airyRow + (k % 8) * 128 + x) * 4; for (let c = 0; c < 3; c++) lent.airy[p + c] = Math.min(255, (Math.log2(1 + got[i + c] * 64) / 10.2) * 255); }
      this.asked = null;
    }
    if (!this.box) return;
    const box = this.box, [[x0, x1], [y0, y1], [z0, z1]] = box, w = x1 - x0, h = y1 - y0, buffer = gl.createBuffer(); this.box = null;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer); gl.bufferData(gl.PIXEL_PACK_BUFFER, w * h * (z1 - z0) * 16, gl.STREAM_READ); gl.bindFramebuffer(gl.FRAMEBUFFER, this.frames[2]);
    for (let k = z0; k < z1; k++) { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, lent.fluence, 0, k); gl.readPixels(x0, y0, w, h, gl.RGBA, gl.FLOAT, (k - z0) * w * h * 16); }
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.asked = { box, fence: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), buffer, frames: 0 };
  }
  /** The bake as it was. Resolves when all of it is back. */
  reset() {
    const { gl, lent } = this;
    this.asked = this.box = null;
    for (const l of this.lamps) l.out = false;
    if (this.kept) {
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_3D, lent.fluence); gl.bindFramebuffer(gl.FRAMEBUFFER, this.frames[2]);
      for (let k = 0; k < 40; k++) { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, this.kept, 0, k); gl.copyTexSubImage3D(gl.TEXTURE_3D, 0, 0, 0, k, 0, 0, 128, 128); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); lent.airy.set(this.airy);
    }
    const was = this.changed; this.changed = false;
    return was ? lent.again() : Promise.resolve();
  }
}
// Light that comes back from other walls: when a thing no longer hides them, and of a lamp. Fitted to the baker, see tests/truth.py.
const BOUNCE = [0.1, 0.012];
// Lamps that can be shot out: lanterns, lit panes and signs, neon tubes, bulbs on a line.
// A lamp is whatever glows in one piece, together with the lights of the bake close to it.
class Lamps {
  constructor(gl, city, lent, relight, { bits, chance, say, floor, standing, small }) {
    Object.assign(this, { gl, city, lent, relight, bits, chance, say, floor, standing, small, known: new Map(), undo: [], due: [], out: new Set(), dead: new Set(), gone: [] });
    // Bulbs on a line hang where the line sags. [place, number in the picture's own list]
    this.strung = lent.strung.map((b, i) => { const [ax, ay, az, , bx, by, bz, , t, sag] = b.slice(8), k = 4 * sag * t * (1 - t); return { at: [ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t - k], slot: lent.strungFrom + i, out: false }; });
  }
  /** All that glows, sorted into cells of half a metre. Done once, before the first shot if there is time. */
  sort() { if (!this.cells) for (const _ of this.sorting()) void _; }
  /** The same with pauses. */
  async prepare() { let was = performance.now(); if (!this.cells) for (const _ of this.sorting()) if (performance.now() - was > 4) { void _; await new Promise((ok) => setTimeout(ok)); was = performance.now(); } }
  *sorting() {
    const { city } = this, d = city.data, cells = new Map();
    for (const b of city.blocks) for (const [from, n] of b.ranges[0]) for (let f = from / 6, e = f + n / 6; f < e; f++) {
      if (!(f & 8191)) yield f;
      const o = city.place(f);
      if (!((d[o + 11] >> 8) & 255) || (d[o + 3] & 63) === WINDOWS) continue;
      const [a, u, v] = city.shape(f), g = { f, at: V.mad(V.mad(a, u, 0.5), v, 0.5), r: Math.hypot(V.len(u), V.len(v)) / 2, u: V.len(u), v: V.len(v) }, k = g.at.map((x) => Math.floor(x * 2)).join();
      cells.has(k) ? cells.get(k).push(g) : cells.set(k, [g]);
    }
    this.cells = cells;
  }
  *around(at, r) { const [a, b, c] = at.map((x) => Math.floor((x - r) * 2)), [e, f, g] = at.map((x) => Math.floor((x + r) * 2)); for (let i = a; i <= e; i++) for (let j = b; j <= f; j++) for (let k = c; k <= g; k++) yield* this.cells.get(i + "," + j + "," + k) || []; }
  /** Is there glass that still burns within a hand of this place? */
  beside(at) { this.sort(); for (const g of this.around(at, 0.25)) if (V.len(V.sub(g.at, at)) < 0.25 && this.city.look(g.f).glow > 0) return true; return false; }
  /** The lamp a glowing face belongs to. */
  of(face) {
    if (this.known.has(face)) return this.known.get(face);
    this.sort();
    const [a, u, v] = this.city.shape(face), at = V.mad(V.mad(a, u, 0.5), v, 0.5), first = [...this.around(at, 0.1)].find((g) => g.f === face);
    if (!first) return null;
    const seen = new Set([first]), row = [first];
    while (row.length && seen.size < 2500) { const g = row.pop(); for (const o of this.around(g.at, g.r + 0.4)) if (!seen.has(o) && V.len(V.sub(o.at, g.at)) < g.r + o.r + 0.12 && V.len(V.sub(o.at, at)) < 4) { seen.add(o); row.push(o); } }
    return this.make([...seen]);
  }
  make(faces) {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const g of faces) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], g.at[k]); hi[k] = Math.max(hi[k], g.at[k]); }
    const lamp = { faces, lo, hi, at: V.mix(lo, hi, 0.5), wide: V.len(V.sub(hi, lo)), out: false };
    lamp.lights = this.relight.lamps.filter((l) => l.at.every((x, k) => x > lo[k] - 0.8 && x < hi[k] + 0.8) && faces.some((g) => V.len(V.sub(g.at, l.at)) < g.r + 0.72));
    lamp.tube = faces.length > 40 && faces.reduce((s, g) => s + Math.min(g.u, g.v), 0) / faces.length < 0.05;
    for (const g of faces) this.known.set(g.f, lamp);
    return lamp;
  }
  /** Bulbs on lines are no faces. A line meets them as small balls. */
  trace(from, way, far) {
    let best = null;
    for (const b of this.strung) {
      if (b.out) continue;
      const d = V.sub(b.at, from), t = V.dot(d, way);
      if (t > 0 && t < far && V.dot(d, d) - t * t < 0.0064) { far = t; best = b; }
    }
    return best && { bulb: best, at: V.mad(from, way, far), far, normal: V.mul(way, -1), on: "glass", face: -1, s: 0, t: 0 };
  }
  /** What a shot does. True if something went out. */
  shoot(hit, way) {
    if (hit.bulb) { const b = hit.bulb; b.out = true; this.burst(b.at, way, 14, 0.03); this.say("bulb.pop", {}, b.at); this.due.push([0.03, () => this.douse({ bulb: b, lights: this.relight.lamps.filter((l) => V.len(V.sub(l.at, V.add(b.at, [0, 0, -0.3]))) < 0.3), faces: [], at: b.at })]); return true; }
    const lamp = this.of(hit.face);
    if (!lamp || lamp.out) return false;
    this.dark(lamp, hit.at, way);
    return true;
  }
  burst(at, way, many, size, stuff = "glass") {
    const c = this.chance, floor = this.floor(V.mad(at, way, -0.15));
    for (let i = 0; i < many * (this.small ? 0.4 : 1); i++) this.bits.chipOff(stuff, V.add(at, c.ball(0.1)), V.add(V.mul(way, c.in(-1.2, 1.6)), c.ball(1.5)), size * (0.35 + 1.6 * c.one() ** 2.2), floor);
  }
  /** Puts a lamp out. `at` and `way`: where it was hit and from where, if it was hit at all. */
  dark(lamp, at = null, way = [0, 0, -1]) {
    if (lamp.out) return;
    lamp.out = true;
    const c = this.chance;
    if (at) {
      const hue = lamp.lights[0] ? V.mul(lamp.lights[0].hue, 1 / Math.max(...lamp.lights[0].hue)) : [1, 0.8, 0.4];
      this.burst(at, way, lamp.tube ? 34 : 60, lamp.tube ? 0.014 : 0.03);
      // The last flash, and a few sparks from the bare wire.
      this.bits.flash(lamp.tube ? at : lamp.at, V.mul(hue, 9), 5, 0.06);
      for (let i = 0; i < 12; i++) this.bits.spark(lamp.tube ? at : V.add(lamp.at, [0, 0, 0.05]), V.add(c.ball(2.4), [0, 0, 0.4]), c.in(0.15, 0.6), [11, 6.5, 2.4], this.floor(at));
      this.say("lamp.burst", { size: lamp.wide }, at); this.say("bulb.pop", {}, lamp.at);
      if (lamp.tube) this.say("crackle", {}, at); else this.due.push([0.12, () => this.say("crackle", {}, lamp.at)]);
      this.due.push([0.35, () => this.say("bit.glass", { hard: 4 }, V.add(at, [0, 0, -1.5]))]);
    }
    this.due.push([at ? 0.034 : 0, () => this.douse(lamp, at)]);
  }
  douse(lamp, at) {
    const { gl, city, lent } = this, d = city.data;
    if (lamp.lights.length) this.relight.dim(lamp.lights, this.standing(), new Set(lamp.faces.map((g) => g.f)));
    gl.activeTexture(gl.TEXTURE12);
    const put = (f, k, from) => gl.texSubImage2D(gl.TEXTURE_2D, 0, (f % ROW) * 7 + k, Math.floor(f / ROW), 1, 1, gl.RGBA_INTEGER, gl.SHORT, d, from);
    for (const { f, at: mid } of lamp.faces) {
      const o = city.place(f), was = d[o + 11];
      this.undo.push([f, was]); d[o + 11] = was & 255; put(f, 2, o + 8);
      if (!at || (d[o + 3] & 63) !== 7) continue;
      const far = V.len(V.sub(mid, at));
      if (lamp.tube ? far < 0.16 + 0.12 * this.chance.one() : far < 0.7 && this.chance.one() < 0.8) { gl.texSubImage2D(gl.TEXTURE_2D, 0, (f % ROW) * 7 + 1, Math.floor(f / ROW), 2, 1, gl.RGBA_INTEGER, gl.SHORT, new Int16Array(8)); city.gone.add(f); this.gone.push(f); }
    }
    if (lamp.bulb) lent.bulbs[lamp.bulb.slot * lent.bulbWide + 7] = 0;
    // Shafts, haze, her own light and the sharp shadows ask one list of lamps.
    const lost = new Set(lamp.lights.map((l) => lent.lights[l.i]));
    lent.burners.forEach((b) => { if (b.from.some((l) => lost.has(l)) || (b.temper !== undefined && lamp.faces.some((g) => V.len(V.sub(g.at, b.at)) < g.r + 0.6))) this.out.add(b); });
    for (const b of this.out) {
      if (b.temper !== undefined) this.dead.add(b.temper);
      const i = lent.burners.indexOf(b); if (i >= 0) lent.burners.splice(i, 1);
      for (const row of lent.lampGrid.values()) { const k = row.indexOf(b); if (k >= 0) row.splice(k, 1); }
      lent.held.delete(b);
      for (const s of lent.slots) if (s.lamp === b) { s.lamp = null; s.k = 0; s.side = 0; }
    }
    lent.refresh(); this.changed = true; this.forget = 0.14;
  }
  step(dt) {
    if (this.forget > 0) this.forget -= dt;
    for (const d of this.due) d[0] -= dt;
    const now = this.due.filter((d) => d[0] <= 0); this.due = this.due.filter((d) => d[0] > 0);
    for (const d of now) d[1]();
    const c = this.changed; this.changed = false; return c || this.due.length > 0;
  }
  /** All lamps burn again. */
  reset() {
    const { gl, city, lent } = this, d = city.data;
    this.due = [];
    gl.activeTexture(gl.TEXTURE12);
    for (const [f, was] of this.undo.reverse()) { const o = city.place(f); d[o + 11] = was; gl.texSubImage2D(gl.TEXTURE_2D, 0, (f % ROW) * 7 + 1, Math.floor(f / ROW), 2, 1, gl.RGBA_INTEGER, gl.SHORT, d, o + 4); }
    for (const f of this.gone) city.gone.delete(f);
    for (const b of this.out) { lent.burners.push(b); const k = Math.floor(b.at[0] / 8) + "," + Math.floor(b.at[1] / 8); lent.lampGrid.get(k)?.push(b); }
    for (const b of this.strung) if (b.out) { b.out = false; lent.bulbs[b.slot * lent.bulbWide + 7] = 2.6; }
    for (const l of new Set(this.known.values())) l.out = false;
    this.undo = []; this.gone = []; this.out.clear(); this.dead.clear();
  }
}
// What a shot does to the city. One name goes out: DAMAGE.
//   const damage = DAMAGE.create(draw, { props, small });
//   damage.on((name, more, at) => ...);          // for the ear
//   const hit = damage.shot(from, way);          // { at, normal, on, far, face } or null
//   damage.step(dt, walker);                     // once a frame, before the picture
const WATER_AT = -2.52, BULLET = { mass: 0.0047, speed: 317 }; // 7.65 mm Browning
const DAMAGE = {
  /** Starts the programs that take longest, before the city is there. `split`: as draw.city.apart will be. It may be left out. */
  begin(gl, split) { for (const t of [...markTexts(split).flat(), ...Object.values(pieceTexts(split)).flatMap((t) => (Array.isArray(t[0]) ? t : [t]))]) Shaders.early.set((t[2] || "") + t[0] + t[1], Shaders.link(gl, t[0], t[1], t[2] || "")); },
  create: (draw, options) => new Damage(draw, options),
  /** Which cut of hits.mp3 an event sounds like: { cut, level, reach, rate }, or null for none. */
  ear(name, more = {}) {
    const [what, kind] = name.split("."), hard = Math.min(1, (more.hard || 0) / 4), say = (cut, level, reach = 9, rate = 1) => (level > 0.004 && DAMAGE.sounds[cut] ? { cut, level, reach, rate } : null);
    if (what === "hit") return say("hit." + ({ painted: "iron", enamel: "tin", fruit: "cloth", brass: "thick", chrome: "thick" }[kind] || (more.layer === 14 ? "thick" : kind)), 0.72 * (0.45 + 0.55 * (more.power ?? 1)) * (more.slant < 0.3 ? 0.75 : 1), 9, more.slant < 0.3 ? 1.08 : 1);
    if (what === "bit") return say("bit." + ({ brick: "stone", plaster: "stone", paint: "iron" }[kind] || kind), 0.5 * hard, 4, kind === "plaster" ? 0.8 : 1);
    if (kind === "knock") return say(name, 0.75 * hard ** 0.8 * Math.min(1, 0.35 + (more.mass || 1) * 0.25), 7, 1.12 - 0.12 * Math.min(1, (more.mass || 1) / 2));
    return say(name, { "glass.fall": 0.8, "lamp.burst": 0.85, "bulb.pop": 0.5, crackle: 0.5, "wood.snap": 0.6, "wood.break": 0.6, "barrel.break": 0.85, "crate.break": 0.85, hoop: 0.55 }[name] || 0.6, 10, name === "wood.snap" && more.size < 0.4 ? 1.15 : 1);
  },
};

class Damage {
  constructor(draw, { seed = 1, small = draw.city.small, props = DAMAGE.props || [], nav = null, marks = small ? 40 : 96, together = false } = {}) {
    const lent = draw.city, gl = draw.gl;
    Object.assign(this, { draw, lent, gl, small, nav, time: 0, late: 0, moves: 0, awake: 0, hear: [], chance: new Chance(seed), seed });
    this.city = new City(lent);
    this.marksOf = new Marks(gl, this.city, lent, marks, this.chance);
    this.bits = new Bits(gl, lent, this.chance, small);
    this.bits.lands = (c, hard) => { if (c.size > 0.02 || this.chance.one() < 0.12) this.say("bit." + Object.keys(STUFF).find((k) => STUFF[k] === c.s), { hard }, c.at); };
    this.book = new ScarBook(gl, small ? 128 : 256);
    this.panes = new Map();
    this.bodies = new Bodies(this.city, { water: (p) => (this.wet(p) ? WATER_AT : -99) });
    this.props = new Props(this.bodies, new Chance(seed + 1), props, { small, bits: this.bits, say: (...a) => this.say(...a) });
    this.props.ground = (at) => this.floor(at);
    this.relight = new Relight(gl, this.city, lent, small);
    this.lamps = new Lamps(gl, this.city, lent, this.relight, { bits: this.bits, chance: this.chance, small, say: (...a) => this.say(...a), floor: (at) => this.floor(at), standing: () => this.props.list.filter((p) => !p.opened) });
    this.look = new Things(gl, this.city, lent, this.props, small);
    this.relight.things = this.look;
    this.sides = new Map();
    const shaders = new Shaders(gl, together);
    /** Resolves when everything can be drawn. Until then shots are heard but not seen. */
    this.ready = (async () => { const first = Promise.all([this.book.start(shaders), this.bits.start(shaders)]); if (!together) await first; await Promise.all([first, ...[this.marksOf.start(shaders, this.book), this.look.start(shaders, this.book), this.relight.start(shaders), this.lamps.prepare()]]); this.stir(0.2); })();
  }
  on(f) { this.hear.push(f); }
  say(name, more, at) { for (const f of this.hear) f(name, more, at); }

  // ---- what is in the way
  trace(from, way, far = 60, skip = null) {
    let thing = this.props.trace(from, way, far, skip);
    if (thing) far = thing.far;
    const bulb = this.lamps.trace(from, way, far);
    if (bulb) { thing = bulb; far = bulb.far; }
    let hit = this.city.trace(from, way, far, (f) => this.city.look(f).layer === WINDOWS + 1);
    if (hit) { Object.assign(hit, material(this.city, hit.face, hit.normal, hit.s, hit.t)); if (hit.pane) this.behind(hit, way); }
    if (way[2] < 0 && from[2] > WATER_AT) {
      const t = (WATER_AT - from[2]) / way[2], at = V.mad(from, way, t);
      if (t < (hit ? hit.far : far) && this.wet(at)) hit = { far: t, at, normal: [0, 0, 1], on: "water", face: -1 };
    }
    return hit || (thing && Object.assign(thing, { face: -1, s: 0, t: 0 }));
  }
  /** Water lies under the city wherever nothing else does. */
  wet(at) { return Math.hypot(at[0] - CX, at[1] - CY) < 32 * 1.42; }
  /** Glass in a facade sits back from the wall. */
  behind(hit, way) {
    const t = hit.deep / Math.max(0.08, -V.dot(way, hit.normal));
    hit.through = V.mad(hit.at, way, t);
    const [, U, W] = this.city.shape(hit.face), x = V.unit(U), y = V.unit(W), d = V.sub(hit.through, hit.at), n = V.dot(V.cross(x, y), hit.normal);
    hit.px = hit.x + V.dot(d, x); hit.py = hit.y - V.dot(d, y); hit.right = x; hit.up = V.mul(y, -1); void n;
    // At a slant the bullet may meet the side of the opening.
    if (hit.deep > 0.1 && (Math.abs(hit.px) > hit.half || hit.py < hit.sill || hit.py > hit.head)) { hit.on = "stone"; hit.side = true; }
  }

  // ---- what it does there
  shot(from, way, far = 60) { const hit = this.trace(from, way, far); if (hit) this.land(hit, way); return hit; }
  land(hit, way) {
    const slant = -V.dot(way, hit.normal);
    this.stir(0.5);
    if (hit.on === "fruit" && !hit.piece) {
      // What was one with the crate comes loose, and the same shot meets it again.
      const from = V.mad(hit.at, way, -0.3), near = this.props.list.filter((p) => p.kind === "crate" && !p.loaded).sort((a, b) => V.len(V.sub(a.at, hit.at)) - V.len(V.sub(b.at, hit.at)))[0];
      if (near && V.len(V.sub(near.at, hit.at)) < 1) { this.props.spill(near, this.look.load(near), true); const next = this.trace(from, way, 60); if (next) { next.power = hit.power; next.deepness = (hit.deepness || 0) + 1; if (next.on !== "fruit" || next.piece) return this.land(next, way); } }
      return hit;
    }
    if (hit.piece) return this.through(hit, way);
    if (hit.bulb || (!hit.pane && hit.face >= 0 && this.city.look(hit.face).glow > 0)) {
      // Glass that burns bursts and the bullet goes on.
      const { layer } = hit.bulb ? { layer: 7 } : this.city.look(hit.face);
      if (this.lamps.shoot(hit, way) && layer === 7) {
        hit.out = true;
        const next = this.trace(V.mad(hit.at, way, 0.05), way, 60, hit);
        if (next && next.far > 0.3) { next.power = (hit.power ?? 1) * 0.9; hit.next = this.land(next, way); }
        return hit;
      }
    }
    if (hit.on === "water") { this.splash(hit.at, way); return hit; }
    if (hit.pane && !hit.side) this.pane(hit, way);
    else if (!hit.side) hit.mark = this.marksOf.add(hit, way, undefined, 0.55 + 0.45 * (hit.power ?? 1));
    if (!hit.close) this.fly(hit, way);
    this.say("hit." + hit.on, { slant, layer: hit.face >= 0 ? this.city.look(hit.face).layer : -1 }, hit.at);
    // The thin iron round a lamp does not save the glass behind it.
    if (hit.face >= 0 && ["iron", "painted", "tin", "brass", "chrome"].includes(hit.on) && !(hit.deepness > 3)) {
      const next = this.city.trace(V.mad(hit.at, way, 0.004), way, 0.6, (f) => f === hit.face), look = next && this.city.look(next.face), [, u, v] = this.city.shape(hit.face);
      if (next && ((look.glow > 0 && look.layer === 7) || (next.far < 0.3 && Math.min(V.len(u), V.len(v)) < 0.07 && this.lamps.beside(next.at)))) { Object.assign(next, material(this.city, next.face, next.normal, next.s, next.t), { deepness: (hit.deepness || 0) + 1, power: 0.75 }); hit.next = this.land(next, way); }
    }
    // Cloth and glass do not stop it.
    if ((hit.on === "cloth" || hit.on === "paper" || (hit.on === "glass" && !hit.pane)) && !(hit.deepness > 3)) {
      const next = this.city.trace(V.mad(hit.at, way, 0.004), way, 60, (f) => f === hit.face);
      if (next) { Object.assign(next, material(this.city, next.face, next.normal, next.s, next.t), { deepness: (hit.deepness || 0) + 1 }); if (next.pane) this.behind(next, way); next.from = hit.at; next.close = next.far < 0.08; hit.next = this.land(next, way); }
    }
    return hit;
  }
  /** Boards slow a bullet down. It goes on with what is left. */
  through(hit, way) {
    const paper = hit.piece.stuff === "paper";
    if (hit.on === "fruit" || (!hit.close && !paper)) this.fly(hit, way);
    if (!paper) this.say("hit." + hit.on, { slant: -V.dot(way, hit.normal), power: hit.power ?? 1 }, hit.at);
    const left = this.props.shoot(hit, way, hit.power ?? 1);
    if (left > 0.05) {
      const next = this.trace(V.mad(hit.at, way, 0.002), way, 60, hit);
      if (next) { next.power = left; next.close = next.far < 0.06; hit.next = this.land(next, way); }
    }
    return hit;
  }
  /** Any push: at a place, in newton seconds, over all loose and standing things within `radius`. */
  push(at, impulse, radius) { this.stir(0.5); return this.props.push(at, impulse, radius); }
  /** A wave of air from one spot. Walls keep it off. Nothing in the game calls it yet. */
  blast(at, strength = 60, reach = 5) {
    this.stir(1);
    return this.props.blast(at, strength, reach, (from, to) => { const d = V.sub(to, from), l = V.len(d), h = this.city.trace(from, V.mul(d, 1 / l), l - 0.05); return !h; });
  }
  /** Puts lamps out: the one whose glass this face is, or all whose light hangs within `r` of a place. */
  dark(what, r = 1) {
    this.stir(0.5);
    if (typeof what === "number") { const l = this.lamps.of(what); if (l) this.lamps.dark(l); return l ? 1 : 0; }
    this.lamps.sort();
    const near = this.relight.lamps.filter((l) => !l.out && V.len(V.sub(l.at, what)) < r), done = new Set();
    for (const g of this.lamps.around(what, r)) if (V.len(V.sub(g.at, what)) < r) { const l = this.lamps.of(g.f); if (l && !l.out) { this.lamps.dark(l); done.add(l); } }
    const left = near.filter((l) => ![...done].some((d) => d.lights.includes(l)));
    for (let i = 0; i < left.length; i += 4) this.lamps.due.push([0, () => this.lamps.douse({ lights: left.slice(i, i + 4), faces: [] })]);
    for (const b of this.lamps.strung) if (!b.out && V.len(V.sub(b.at, what)) < r) { b.out = true; this.lent.bulbs[b.slot * this.lent.bulbWide + 7] = 0; }
    return done.size + left.length;
  }
  /** Asked by the renderer: is this failing lamp out for good? */
  out(i) { return this.lamps.dead.has(i); }
  /** Sight, the camera and her feet no longer meet it. */
  clear(p, gone = true) {
    this.nav?.clear(p.at[0], p.at[1], p.at[2], gone);
    const { solid, cell: size, cellOf } = this.lent;
    if (!gone) { for (const [i, was] of p.cells || []) solid[i] |= was; p.cells = null; return; }
    // The coarse picture of the city: a cell is empty when no other face comes into it.
    const r = Math.hypot(p.size[0], p.size[1]) / 2, seen = new Set(); p.cells = [];
    for (let x = p.at[0] - r; x < p.at[0] + r + size; x += size) for (let y = p.at[1] - r; y < p.at[1] + r + size; y += size) for (let z = p.at[2] + size * 0.5; z < p.at[2] + p.size[2] + size; z += size) {
      const c = cellOf(x, y, z);
      if (c < 0 || seen.has(c)) continue;
      seen.add(c);
      if (!((solid[c >> 5] >>> (c & 31)) & 1)) continue;
      const lo = [Math.floor((x - CX) / size) * size + CX, Math.floor((y - CY) / size) * size + CY, Math.floor((z + 7) / size) * size - 7];
      if (this.city.near(lo.map((v) => v + 0.004), lo.map((v) => v + size - 0.004)).length || this.props.list.some((o) => o !== p && !o.opened && V.len(V.sub([x, y, z], V.add(o.at, [0, 0, o.size[2] / 2]))) < o.r)) continue;
      p.cells.push([c >> 5, solid[c >> 5] & (1 << (c & 31))]); solid[c >> 5] &= ~(1 << (c & 31));
    }
  }
  /** A thing that has left its place lets light in where it stood. One a frame. */
  opened() {
    if (this.rehearsing) return;
    for (const p of this.props.list) {
      if (p.opened || (!p.broken && p.pieces[0]?.body.asleep && !p.pieces[0].body.shoved)) continue;
      let most = null; const count = new Map();
      for (const q of p.pieces) { const n = (count.get(q.body) || 0) + 1; count.set(q.body, n); if (!most || n > count.get(most)) most = q.body; }
      const at = most && this.bodies.origin(most);
      if (most && !p.fallen && count.get(most) > p.many * 0.45 && V.len(V.sub(at, p.at)) < 0.1 && most.R[8] > 0.98) continue;
      p.opened = true; this.props.spill(p, this.look.load(p), false); this.clear(p); this.relight.open(p, this.props.list.filter((o) => !o.opened)); this.stir(0.3);
      return;
    }
  }
  /** A pane takes some shots, then it comes down. */
  pane(hit, way) {
    const { tint, style } = this.city.look(hit.face), id = hit.face + ":" + hit.pane + ":" + Math.sign(hit.middle), p = this.panes.get(id) || { shots: 0, marks: [], out: false };
    this.panes.set(id, p);
    p.shots++; void tint; void style;
    if (p.out) return;
    p.marks.push(this.marksOf.add(hit, way, "glass", this.chance.in(0.9, 1.5)));
    if (p.shots < 3 || this.chance.one() < 0.35) return;
    p.out = true;
    for (const m of p.marks) this.marksOf.remove(m);
    const wide = Math.min(hit.half, 0.75), at = V.mad(V.mad(V.mad(hit.at, hit.right, -hit.px + hit.x + clamp(hit.px - hit.x + 0, -hit.half + wide, hit.half - wide)), hit.up, 0), hit.normal, 0);
    const mid = V.mad(V.mad(hit.at, hit.right, clamp(hit.px, -hit.half + wide, hit.half - wide) - hit.x), hit.up, (hit.sill + hit.head) / 2 - hit.y); void at;
    this.marksOf.empty(hit, mid, hit.right, hit.up, [wide, (hit.head - hit.sill) / 2]);
    this.shatter(mid, hit.right, hit.up, wide, (hit.head - hit.sill) / 2, hit.normal, way);
  }
  shatter(mid, x, y, a, b, n, way) {
    const c = this.chance, floor = this.floor(V.mad(mid, n, 0.15)), many = Math.round((this.small ? 22 : 70) * Math.min(1.6, Math.max(0.35, a * b * 1.6)));
    for (let i = 0; i < many; i++) { const at = V.mad(V.mad(V.mad(mid, x, c.in(-a, a)), y, c.in(-b, b)), n, 0.03); this.bits.chipOff("glass", at, V.add(V.mul(n, c.in(0.1, 1)), V.add(V.mul(way, c.in(-0.2, 0.4)), c.ball(0.35))), 0.012 + 0.07 * c.one() ** 2.4, floor); }
    this.say("glass.fall", { size: a * b * 4 }, mid);
  }
  floor(at) { const h = this.city.trace(at, [0, 0, -1], 14); return Math.max(h ? h.at[2] : -99, this.wet(at) ? WATER_AT : -99); }
  fly(hit, way) {
    const { bits, chance: c } = this, n = hit.normal, slant = Math.max(0, -V.dot(way, n)), off = V.add(way, V.mul(n, 2 * slant)), k = this.small ? 0.45 : 1, at = V.mad(hit.at, n, 0.012), floor = this.floor(V.mad(hit.at, n, 0.12)), graze = 1 - slant;
    const out = (fast, wide) => V.mul(V.unit(V.add(V.add(V.mul(n, 0.55 + slant * 0.5), V.mul(off, 0.25 + graze * 0.9)), c.ball(wide))), fast);
    const chips = (stuff, many, lo, hi, fast, wide = 0.75, hue = null) => { for (let i = 0; i < many * k; i++) bits.chipOff(stuff, V.add(at, c.ball(0.012)), out(fast * (0.2 + c.one() ** 1.7), wide), lo + (hi - lo) * c.one() ** 2.2, floor, hue && hue.map((h) => h * c.in(0.75, 1.2))); };
    const dust = (many, hue, size, dense, fast, life) => { for (let i = 0; i < many * Math.max(0.6, k); i++) bits.smoke(V.add(at, c.ball(0.01)), out(fast * c.in(0.15, 1), 0.5), size * c.in(0.5, 1.1), dense * c.in(0.6, 1), life * c.in(0.6, 1.2), size * c.in(1.6, 3.2), hue); };
    const sparks = (many, fast) => { for (let i = 0; i < many * k; i++) bits.spark(at, out(fast * c.in(0.25, 1), 0.8), c.in(0.08, 0.42), [11, c.in(4.4, 7), c.in(1, 2.6)], floor); };
    const own = hit.face >= 0 ? this.city.look(hit.face).tint.map((v) => (v / 255) ** 2.2) : hit.on === "fruit" ? hit.piece.tint.map((v) => v ** 2.2) : [0.3, 0.3, 0.3];
    // Dust leaves as a narrow jet, slows down at once and hangs. Only steel strikes sparks: lead and copper on
    // stone, brick or brass give none, whatever films show.
    const jet = (hue, size, dense, fast, hang = 1) => { dust(4, hue, size * 0.6, dense * 0.8, fast * 0.7, 0.4 * hang); dust(9, hue, size, dense * 0.55, fast, 1 * hang); dust(3, hue, size * 1.9, dense * 0.26, fast * 0.45, 2.8 * hang); };
    switch (hit.on) {
      case "brick": jet([0.3, 0.115, 0.065], 0.075, 0.85, 7); chips("brick", 26, 0.004, 0.026, 6); chips("brick", 10, 0.002, 0.005, 9, 0.9); break;
      case "plaster": jet([0.44, 0.42, 0.37], 0.095, 0.85, 6, 1.3); chips("plaster", 20, 0.006, 0.042, 2.6, 0.9); chips("plaster", 14, 0.003, 0.007, 6); break;
      case "wood": dust(4, [0.34, 0.25, 0.15], 0.045, 0.42, 4, 0.7); chips("wood", 18, 0.012, 0.05, 5.5, 0.75); chips("wood", 6, 0.05, 0.11, 3.2, 0.7); chips("wood", 12, 0.004, 0.01, 6.5, 0.9); break;
      case "iron": dust(3, [0.16, 0.15, 0.14], 0.035, 0.4, 4, 0.6); sparks(34, 10); chips("iron", 4, 0.003, 0.007, 5); break;
      case "painted": case "tin": case "enamel": dust(3, [0.18, 0.17, 0.16], 0.035, 0.4, 3.6, 0.6); sparks(hit.on === "tin" ? 12 : 22, 9); chips("paint", 16, 0.004, 0.015, 3.6, 0.9, own); break;
      case "brass": dust(2, [0.2, 0.19, 0.17], 0.03, 0.3, 3, 0.45); chips("iron", 7, 0.003, 0.007, 5.5); break;
      case "chrome": sparks(9, 8); chips("iron", 3, 0.003, 0.006, 5); break;
      case "glass": chips("glass", 22, 0.003, 0.024, 3.8, 0.9); chips("glass", 14, 0.002, 0.005, 6, 1); dust(3, [0.42, 0.45, 0.45], 0.04, 0.4, 3.4, 0.5); break;
      case "cloth": dust(3, own.map((v) => v * 1.2 + 0.05), 0.045, 0.35, 1.8, 0.9); chips("cloth", 6, 0.006, 0.02, 2, 0.9, own); break;
      case "fruit": chips("plaster", 14, 0.01, 0.035, 4, 0.9, own); chips("plaster", 16, 0.004, 0.012, 5, 1, own.map((v) => v * 0.5 + 0.22)); dust(3, own.map((v) => v * 0.5 + 0.12), 0.04, 0.4, 3, 0.35); break;
      case "paper": chips("paper", 9, 0.006, 0.028, 2.2, 1); jet([0.4, 0.38, 0.34], 0.05, 0.6, 4); break;
      default: jet([0.34, 0.33, 0.305], 0.08, 0.85, 7.5); chips("stone", 24, 0.004, 0.022, 6.5); chips("stone", 12, 0.002, 0.005, 9, 0.9);
    }
  }
  splash(at, way) {
    const { bits, chance: c } = this, k = this.small ? 0.5 : 1;
    bits.ripple(V.add(at, [0, 0, 0.012]), 1);
    for (let i = 0; i < 26 * k; i++) { const up = c.in(1.2, 4.6), side = c.ball(0.35 + 0.18 * up); bits.chipOff("glass", V.add(at, V.mul(c.ball(0.03), 1)), [side[0] - way[0] * 0.3, side[1] - way[1] * 0.3, up], 0.004 + 0.012 * c.one() ** 2, WATER_AT - 0.05, [0.05, 0.06, 0.06], 1.6); }
    for (let i = 0; i < 7 * k; i++) bits.smoke(V.add(at, [0, 0, 0.05 + i * 0.06]), [c.in(-0.2, 0.2), c.in(-0.2, 0.2), c.in(1.5, 5)], 0.03 + 0.012 * i, 0.55, c.in(0.35, 0.7), 0.12, [0.4, 0.44, 0.45]);
    this.say("hit.water", {}, at);
  }

  // ---- once a frame
  /** The still picture is taken up again for a while. */
  stir(seconds) { this.awake = Math.max(this.awake, seconds); }
  step(dt, walker = null) {
    this.time += dt;
    dt = Math.min(dt, 0.05);
    this.bodies.walker = walker;
    // The faces round her are sorted a block at a time, before they are asked for.
    if (walker && !this.sorted) this.sorted = this.city.ready([walker.x, walker.y, walker.z + 1], 14); else if (walker && this.time % 1 < dt) this.sorted = false;
    // Always steps of a sixtieth, so the same shots end the same way on every screen.
    for (this.late = Math.min(this.late + dt, 0.05); this.late >= STEP - 1e-6; this.late -= STEP) { this.bodies.step(); if (this.props.step(STEP)) this.moves = 0.3; }
    if (this.moves > 0) { this.moves -= dt; this.stir(0.05); this.shade(); this.opened(); }
    if (this.lamps.step(dt)) this.stir(0.3);
    this.relight.tell();
    if (this.book.left && this.book.programs) { this.book.some(this.small ? 1 : 3); if (!this.book.left) this.stir(0.1); }
    this.awake -= dt;
    this.marksOf.step(dt);
    if (this.marksOf.moved) { this.marksOf.moved = false; this.stir(0.05); }
    this.bits.step(dt);
    this.look.send();
  }
  /** Many drivers finish a program only when it first draws. So behind the title, in pictures nobody sees, there is a mark, a
   * broken crate, dust, sparks and a ring on the water for a moment. `reset` takes it all back. from: somewhere above a floor. */
  rehearse(from) {
    this.rehearsing = true;
    this.relight.rehearse();
    const down = [0, 0, -1], hit = this.city.trace(from, down, 30);
    if (hit) {
      Object.assign(hit, material(this.city, hit.face, hit.normal, hit.s, hit.t));
      this.marksOf.add(hit, down);
      for (const on of ["stone", "iron", "glass"]) this.fly({ ...hit, on }, down);
      this.bits.ripple(V.add(hit.at, [0, 0, 0.02]), 1);
    }
    const far = (p) => V.len(V.sub(p.at, from)), p = [...this.props.list].sort((a, b) => far(a) - far(b))[0];
    for (const way of p ? [[1, 0, 0], [0, 1, 0], [-1, 0, 0], [0, -1, 0]] : []) {
      const hole = this.props.trace(V.mad(V.add(p.at, [0, 0, p.size[2] * 0.4]), way, -1.5), way, 3);
      if (!hole) continue;
      this.props.shoot(hole, way, 1);
      break;
    }
    this.stir(1);
  }
  reset() { this.rehearsing = false; this.marksOf.clear(); this.bits.clear(); this.panes.clear(); for (const p of this.props.list) if (p.opened) this.clear(p, false); this.look.unload(); this.props.reset(); this.lamps.reset(); this.moves = 0.3; const back = this.relight.reset(); this.chance.seed(this.seed); this.stir(0.2); return back; }

  // ---- called by the renderer
  /** A lamp has just gone out: the haze in the air is taken anew. */
  clears() { return this.lamps.forget > 0; }
  stirred() { return this.awake > 0; }
  marks(mirror, polished) { this.marksOf.draw(mirror, polished, this.rehearsing); }
  things(simple, mirror, polished) { this.look.draw(simple ? "lite" : "full", mirror, polished); }
  shadows() { this.look.draw("depth"); }
  /** What moves near a lamp throws a new shadow: one side of a lamp's picture a frame is taken again. */
  shade() {
    const { lent, sides } = this, dirty = (at, r) => { for (const s of lent.slots) { if (!s.lamp || s.side < 6) continue; const d = V.sub(at, s.lamp.at), l = V.len(d); if (l > s.lamp.reach + r) continue; for (let k = 0; k < 3; k++) for (const e of [0, 1]) { const a = (e ? -1 : 1) * d[k], o = Math.max(Math.abs(d[(k + 1) % 3]), Math.abs(d[(k + 2) % 3])); if (a + r > 0 && o - r * 1.5 < a + r) sides.set(s.lamp.at.join() + "/" + k + e, [s, s.lamp, k * 2 + e]); } } };
    for (const b of this.bodies.list) if (b.tag && (!b.asleep || !b.shaded)) { b.shaded = b.asleep; dirty(b.p, b.r); }
    let n = 0;
    for (const [key, [s, lamp, side]] of sides) { sides.delete(key); if (s.lamp !== lamp) continue; this.look.send(); lent.shadeSide(s, side); if (++n > 0) break; }
    if (sides.size) this.moves = Math.max(this.moves, 0.05);
  }
  moving() { this.bits.draw(); }
  air() { this.bits.air(); }
}
return Object.assign(DAMAGE, { props: [["barrel",-3.5,-4.0,0.0,-0.14537],["crate",-3.4827,-4.71,0.0,-0.14537],["barrel",-2.36,7.84,0.0,-0.10222],["crate",-2.3121,7.1314,0.0,-0.10222],["crate",-2.2712,7.1373,0.56,-0.10222,0.58,0.48,0.49],["barrel",2.43,7.6,0.0,0.08267],["crate",2.6074,6.9123,0.0,0.08267],["crate",2.6464,6.9256,0.56,0.08267,0.58,0.48,0.49],["barrel",3.12,21.9,-2.1,0.21679],["crate",3.3878,21.2422,-2.1,0.21679],["crate",3.4247,21.2606,-1.54,0.21679,0.58,0.48,0.49],["barrel",-8.4,16.4,-2.1,0.18025],["crate",-8.1565,15.7329,-2.1,0.18025],["barrel",14.3,2.7,0.0,-0.2352],["crate",14.2536,1.9913,0.0,-0.2352],["barrel",16.4,17.0,0.0,0.10785],["crate",16.5947,16.317,0.0,0.10785],["crate",-6.9974,39.4664,-1.94,0.5236],["barrel",-9.5242,38.123,-1.94,0.5236],["crate",-23.75,12.65,-1.94,1.5708],["barrel",-23.85,9.79,-1.94,1.5708],["crate",-8.9026,-15.2664,-1.94,2.61799],["barrel",-6.4758,-16.783,-1.94,2.61799],["crate",22.6974,-16.3664,-1.94,-2.61799],["barrel",25.2242,-15.023,-1.94,-2.61799],["crate",39.45,10.45,-1.94,-1.5708],["barrel",39.55,13.31,-1.94,-1.5708],["crate",24.6026,38.3664,-1.94,-0.5236],["barrel",22.1758,39.883,-1.94,-0.5236],["crate",-36.2348,4.7375,-1.94,1.7017],["crate",-36.3392,5.5306,-1.94,1.7017],["crate",-36.4437,6.3238,-1.94,1.7017],["crate",-15.2685,-26.5999,-1.94,2.57436],["crate",-15.9432,-26.1701,-1.94,2.57436],["crate",-16.6179,-25.7403,-1.94,2.57436],["crate",-8.2926,-30.0348,-1.94,2.74889],["crate",-9.0317,-29.7287,-1.94,2.74889],["crate",-9.7708,-29.4225,-1.94,2.74889],["crate",29.3296,-27.5462,-1.94,-2.66163],["crate",28.62,-27.9156,-1.94,-2.66163],["crate",27.9103,-28.285,-1.94,-2.66163],["crate",16.3,-8.97,0.0,3.14159],["crate",14.74,-8.97,0.0,3.14159],["crate",14.74,20.8,0.0,0.0],["crate",16.3,20.8,0.0,0.0],["crate",-3.76,-1.43,0.0,1.5708],["crate",-3.78,-1.43,0.57,1.5708,0.55,0.5,0.43],["crate",-3.7,-2.33,0.0,1.5708,0.86,0.6,0.42],["crate",-4.02,8.69,0.0,1.5708],["crate",-4.04,8.69,0.57,1.5708,0.55,0.5,0.43],["crate",-3.96,7.79,0.0,1.5708,0.86,0.6,0.42],["crate",-13.27,22.12,-2.1,0.0],["crate",-13.27,22.14,-1.53,0.0,0.55,0.5,0.43],["crate",-14.17,22.06,-2.1,0.0,0.86,0.6,0.42],["crate",16.56,10.74,0.0,-1.5708],["crate",16.58,10.74,0.57,-1.5708,0.55,0.5,0.43],["crate",16.5,11.64,0.0,-1.5708,0.86,0.6,0.42]], sounds: {"hit.stone":[[0.06,0.65],[0.83,0.54],[1.49,0.65],[2.26,0.46],[2.84,0.5]],"hit.brick":[[3.46,0.45],[4.03,0.46],[4.61,0.45],[5.18,0.45]],"hit.plaster":[[5.75,0.5],[6.37,0.65],[7.14,0.54]],"hit.wood":[[7.8,0.22],[8.14,0.3],[8.56,0.28],[8.96,0.22],[9.3,0.265]],"hit.tin":[[9.685,0.45],[10.255,0.25],[10.625,0.45],[11.195,0.37],[11.685,0.48]],"hit.iron":[[12.285,0.5],[12.905,0.42],[13.445,0.55],[14.115,0.4]],"hit.thick":[[14.635,0.22],[14.975,0.6],[15.695,0.45]],"hit.glass":[[16.265,0.39],[16.775,0.5],[17.395,0.42]],"hit.cloth":[[17.935,0.2],[18.255,0.2],[18.575,0.31]],"hit.paper":[[19.005,0.25],[19.375,0.2],[19.695,0.18]],"hit.water":[[19.995,0.45],[20.565,0.5],[21.185,0.35],[21.655,0.45]],"wood.break":[[22.225,0.6],[22.945,0.3],[23.365,0.7],[24.1849,0.5]],"wood.snap":[[24.8049,0.25],[25.1749,0.6],[25.8949,0.25],[26.2649,0.4],[26.7849,0.16],[27.0649,0.2]],"crate.break":[[27.3849,1.5],[29.0049,0.9]],"barrel.break":[[30.0249,0.95],[31.0949,0.95]],"hoop":[[32.1649,0.85],[33.1349,0.8],[34.0549,0.75]],"wood.knock":[[34.9249,0.2],[35.2449,0.16],[35.5249,0.16],[35.8049,0.12],[36.0449,0.14],[36.3049,0.22],[36.6449,0.4]],"crate.knock":[[37.1649,0.32],[37.6049,0.36],[38.0849,0.32]],"iron.knock":[[38.5249,0.34],[38.9849,0.24],[39.3449,0.4],[39.8649,0.3]],"glass.fall":[[40.2849,1.1],[41.5049,1.5],[43.1249,1.9]],"lamp.burst":[[45.1449,0.95],[46.2149,0.8],[47.1349,1.02]],"bulb.pop":[[48.2749,0.3],[48.6949,0.4],[49.2149,0.36]],"crackle":[[49.6949,1.6],[51.4149,0.8],[52.3349,0.7]],"bit.glass":[[53.1549,0.35],[53.6249,0.5],[54.2449,0.35],[54.7149,0.16],[54.9949,0.18]],"bit.stone":[[55.2949,0.16],[55.5749,0.2],[55.8949,0.26]],"bit.wood":[[56.2749,0.1],[56.4949,0.12],[56.7349,0.1]],"bit.iron":[[56.9549,0.2],[57.2749,0.3]]} });
})();
