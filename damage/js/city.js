"use strict";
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
