// Her body on the GNM model: geometry, face controls, eyelids and the rig that
// follows the game's own skeleton. Metres. The file has Y up and looks along
// +Z. `bones` puts it in the game's space: Z up, looking along +Y.
import { dot, cross, norm, sub } from "./gl.js";
import { unpack } from "./files.js";
import { sink } from "./ageing.js";
import { carve, seat } from "./sculpt.js";
const KIND = { i2: Int16Array, u2: Uint16Array, i1: Int8Array, u1: Uint8Array, f4: Float32Array, u4: Uint32Array };
export async function loadBody(url) {
  const raw = await unpack(url),
    size = new DataView(raw).getUint32(0, true),
    plan = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, size))),
    a = {};
  for (const [name, [kind, at, count]] of Object.entries(plan.arrays)) a[name] = new KIND[kind](raw, 4 + size + at, count);
  const image = async (name) => createImageBitmap(new Blob([a["image " + name]], { type: "image/webp" }), { colorSpaceConversion: "none", premultiplyAlpha: "none" }),
    images = Object.fromEntries(Object.keys(plan.images).map((n) => [n, () => image(n)])); // unpacked one by one: together they would be 100 MB
  const n = a.position.length / 3,
    skins = plan.skins,
    base = Float32Array.from(a.position, (v) => v / 16000),
    baseNormal = Float32Array.from(a.normal, (v) => v / 127),
    lid = Float32Array.from(a.lid, (v) => v / 2e6),
    part = Uint8Array.from(a.part, (v) => v >> 2),
    layer = Uint8Array.from(a.part, (v) => v & 3),
    index = a.index,
    starts = [0];
  plan.counts.forEach((c, i) => starts.push(starts[i] + c * 3));
  const group = Object.fromEntries(plan.groups.map((g, i) => [g, { first: starts[i], count: plan.counts[i] * 3 }]));
  // Vertices split along the seams of the picture share one normal.
  const seen = new Map(), weld = new Uint16Array(n);
  for (let i = 0; i < n; i++) {
    const key = i < skins ? a.used[i] : -1 - i;
    if (!seen.has(key)) seen.set(key, seen.size);
    weld[i] = seen.get(key);
  }
  const moving = [], sideOf = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    let m = 0;
    for (let s = 0; s < 3; s++) for (let k = 0; k < 3; k++) m = Math.max(m, Math.abs(lid[(s * n + i) * 3 + k]));
    if (m > 2e-5) moving.push(i);
    sideOf[i] = base[i * 3] > 0 ? 0 : 1;
  }
  const inLid = new Uint8Array(n);
  for (const i of moving) inLid[i] = 1;
  const lidTris = [];
  for (let t = 0; t < group.eyes.first; t += 3) if (inLid[index[t]] || inLid[index[t + 1]] || inLid[index[t + 2]]) lidTris.push(t);
  const nearLid = new Uint8Array(n);
  for (const t of lidTris) for (let k = 0; k < 3; k++) nearLid[index[t + k]] = 1;
  const lidSkin = [];
  for (let i = 0; i < skins; i++) if (nearLid[i]) lidSkin.push(i);
  // All that a blink changes, as runs of vertices: only these go to the graphics card again.
  const lidRuns = [];
  for (let i = 0; i < n; i++) {
    if (!inLid[i] && !(i < skins && nearLid[i])) continue;
    const run = lidRuns[lidRuns.length - 1];
    // A short gap is cheaper sent along than left out.
    if (run && i - run[0] - run[1] < 200) run[1] = i - run[0] + 1;
    else lidRuns.push([i, 1]);
  }

  const sum = new Float32Array(seen.size * 3);
  /** Area-weighted normals of `p`, over all skin or over some triangles. */
  function smooth(p, tris) {
    sum.fill(0);
    const one = (t) => {
      const i = index[t] * 3, j = index[t + 1] * 3, k = index[t + 2] * 3,
        ax = p[j] - p[i], ay = p[j + 1] - p[i + 1], az = p[j + 2] - p[i + 2],
        bx = p[k] - p[i], by = p[k + 1] - p[i + 1], bz = p[k + 2] - p[i + 2],
        x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx;
      for (let q = 0; q < 3; q++) {
        const w = weld[index[t + q]] * 3;
        sum[w] += x; sum[w + 1] += y; sum[w + 2] += z;
      }
    };
    if (tris) for (const t of tris) one(t);
    else for (let t = 0; t < group.eyes.first; t += 3) one(t);
    return sum;
  }
  const unit = (s, w, out) => {
    const l = 1 / (Math.hypot(s[w], s[w + 1], s[w + 2]) || 1);
    out[0] = s[w] * l; out[1] = s[w + 1] * l; out[2] = s[w + 2] * l;
  };
  const ears = [1, -1].map((side) => {
    const list = []; if (a.ear) for (let i = 0; i < skins; i++) if (a.ear[i] > 2 && base[i * 3] * side > 0) list.push([i, a.ear[i] / 255]);
    const rim = list.filter(([, w]) => w > 0.05 && w < 0.6), use = rim.length > 4 ? rim : list; return { side, list, use: use.map(([i]) => i), at: [0, 1, 2].map((c) => use.reduce((x, [i]) => x + base[i * 3 + c], 0) / Math.max(1, use.length)) };
  });
  const lidScale = new Float32Array(n).fill(1), plain = new Float32Array(n * 3), tmp = [0, 0, 0];
  smooth(base);
  for (let i = 0; i < skins; i++) { unit(sum, weld[i] * 3, tmp); plain.set(tmp, i * 3); }

  const shaped = base.slice(), shapedNormal = baseNormal.slice(), shapedPlain = plain.slice(),
    position = base.slice(), normal = baseNormal.slice(),
    eyes = plan.eye.centre.map((c) => c.slice());
  // Legs reach further down, the heel stands higher, the foot is shorter. The hips and all above stay where they are.
  const soft = (a_, b_, x) => { const t = Math.min(1, Math.max(0, (x - a_) / (b_ - a_))); return t * t * (3 - 2 * t); }, stretch = { legs: 0, heel: 0, foot: 0 };
  function reach(x, y, z) {
    if (y > 0.93 || Math.abs(x) > 0.3) return [0, 0];
    return [-stretch.legs * Math.min(1, Math.max(0, (0.93 - y) / 0.83)) - stretch.heel * soft(-0.015, 0.095, z) * (1 - soft(0.05, 0.17, y)), -stretch.foot * Math.max(0, z + 0.053) * (1 - soft(0.08, 0.17, y))];
  }
  /** weights: { control name: amount }, 1 is the full reach of a control. */
  function shape(weights) {
    shaped.set(base);
    plan.eye.centre.forEach((c, e) => c.forEach((v, k) => (eyes[e][k] = v)));
    plan.names.forEach((name, m) => {
      const w = weights[name] || 0;
      if (!w) return;
      const s = w * plan.scale[m], at = m * n * 3;
      for (let i = 0; i < n * 3; i++) shaped[i] += s * a.morph[at + i];
      for (let e = 0; e < 2; e++) for (let k = 0; k < 3; k++) eyes[e][k] += w * plan.eye.shift[m][e][k];
    });
    if (a.chest) for (let i = 0, k = (weights.chest ?? 1) * 2e-6; i < skins * 3; i++) shaped[i] += k * a.chest[i];
    if (a.stays && weights.stays) for (let i = 0, k = weights.stays * 2e-6; i < skins * 3; i++) shaped[i] += k * a.stays[i]; // laced in under the dress
    body_.laced = weights.stays || 0; sink(shaped, base, n, weights.sag || 0, eyes);
    if (weights.sculpt) carve(shaped, base, n, weights.sculpt, eyes);
    if (weights.earSet) seat(shaped, base, skins, weights.earSet);
    Object.assign(stretch, { legs: 0.05 * (weights.legs || 0), heel: weights.heel || 0, foot: 0.1 * (weights.foot ?? 1) });
    for (let i = 0; i < skins; i++) if (base[i * 3 + 1] < 0.93) { const [dy, dz] = reach(base[i * 3], base[i * 3 + 1], base[i * 3 + 2]); shaped[i * 3 + 1] += dy; shaped[i * 3 + 2] += dz; }
    for (let i = 0; i < count; i++) { const [dy, dz] = own[i] === 2 ? reach(J[i * 3], J[i * 3 + 1], J[i * 3 + 2]) : [0, 0]; J1[i * 3] = J[i * 3]; J1[i * 3 + 1] = J[i * 3 + 1] + dy; J1[i * 3 + 2] = J[i * 3 + 2] + dz; }
    const big = weights["ear size"] || 0, off = weights["ear out"] || 0;
    if (a.ear && (big || off)) for (const e of ears) { for (let c = 0; c < 3; c++) e.at[c] = e.use.reduce((x, i) => x + shaped[i * 3 + c], 0) / Math.max(1, e.use.length); for (const [i, w] of e.list) {
      // Ears grow and turn about the line where they join the head.
      const k = i * 3, v = [0, 1, 2].map((c) => shaped[k + c] - e.at[c]), s_ = 1 + 0.2 * big * w, t = 0.38 * off * w * e.side, c_ = Math.cos(t), q_ = Math.sin(t);
      shaped[k] = e.at[0] + (c_ * v[0] + q_ * v[2]) * s_; shaped[k + 1] = e.at[1] + v[1] * s_; shaped[k + 2] = e.at[2] + (c_ * v[2] - q_ * v[0]) * s_;
    } }
    lidScale.fill(1);
    const wide = (weights["eye width"] || 0) * 0.24, tall = (weights["eye open"] || 0) * 0.2;
    if (wide || tall) for (let e = 0; e < 2; e++) for (const i of moving) {
      // Longer, more open lids: spread about the ball, never into it.
      const k = i * 3, c = eyes[e]; if (sideOf[i] !== e) continue;
      const v = [shaped[k] - c[0], shaped[k + 1] - c[1], shaped[k + 2] - c[2]], out_ = e ? -v[0] : v[0], far = Math.hypot(v[0] / 1.25, v[1]), w = Math.exp(-((far / 0.0165) ** 4)), r = Math.hypot(...v), sx = 1 + wide * w * (out_ < 0 ? 1.35 : 0.42), sy = 1 + tall * w;
      v[0] *= sx; v[1] = v[1] * sy - (out_ < 0 ? wide * w * 0.004 * Math.min(1, -out_ / 0.012) : 0);
      const n_ = Math.hypot(...v), floor = Math.min(r, plan.eye.ball + 0.0012); if (n_ < floor) for (let q = 0; q < 3; q++) v[q] *= floor / n_;
      for (let q = 0; q < 3; q++) shaped[k + q] = c[q] + v[q];
      lidScale[i] = sy;
    }
    smooth(shaped);
    for (let i = 0; i < skins; i++) {
      unit(sum, weld[i] * 3, tmp);
      shapedPlain.set(tmp, i * 3);
      const q = [0, 1, 2].map((k) => baseNormal[i * 3 + k] + tmp[k] - plain[i * 3 + k]);
      shapedNormal.set(norm(q), i * 3);
    }
    position.set(shaped);
    normal.set(shapedNormal);
    last = "";
  }
  let last = "";
  const openLid = new Float32Array(lidSkin.length * 3); // the normals of the open lid, as far as its own triangles make them
  /** Eyelids. closed: how far each eye is shut, 0 to 1. squint likewise.
   * fine: how many steps there are from open to shut. Returns whether anything moved. */
  function lids(closed, squint, fine = 1000) {
    const step = (v) => Math.round(v * fine) / fine;
    closed = [step(closed[0]), step(closed[1])]; squint = [step(squint[0]), step(squint[1])];
    const key = closed.join() + "," + squint.join();
    if (key === last) return false;
    if (!last) {
      smooth(shaped, lidTris);
      lidSkin.forEach((i, k) => { unit(sum, weld[i] * 3, tmp); openLid.set(tmp, k * 3); });
    }
    last = key;
    const N = n * 3;
    for (const i of moving) {
      const s = sideOf[i], t = closed[s], h = 4 * t * (1 - t), q = squint[s];
      for (let k = i * 3; k < i * 3 + 3; k++) position[k] = shaped[k] + (t * lid[k] + h * lid[N + k] + q * lid[2 * N + k]) * lidScale[i];
    }
    smooth(position, lidTris);
    // Only part of the ring round a border vertex is summed, so compare with
    // the same part of the open lid.
    for (let k = 0; k < lidSkin.length; k++) {
      const i = lidSkin[k] * 3, o = k * 3;
      unit(sum, weld[lidSkin[k]] * 3, tmp);
      const x = shapedNormal[i] + tmp[0] - openLid[o], y = shapedNormal[i + 1] + tmp[1] - openLid[o + 1], z = shapedNormal[i + 2] + tmp[2] - openLid[o + 2], l = 1 / (Math.hypot(x, y, z) || 1);
      normal[i] = x * l; normal[i + 1] = y * l; normal[i + 2] = z * l;
    }
    return true;
  }

  // ---------------------------------------------------------------- the rig
  const J = a.J, G = a.G, P0 = a.p, par = plan.par, count = par.length, g2 = plan.g2,
    joints = plan.joints,
    own = joints.map((s) => (s.includes("hand") || /_(shoulder|arm|elbow)$/.test(s) ? 1 : /_(leg|knee|foot|toe_base)$/.test(s) ? 2 : 0)), J1 = Float32Array.from(J), feet = joints.map((s, i) => [s, i]).filter(([s]) => s.endsWith("_foot")).map(([, i]) => i),
    R = Array.from({ length: count }, () => new Float32Array(9)), at = Array.from({ length: count }, () => [0, 0, 0]),
    bones = new Float32Array(plan.dj.length * 12),
    joint = (i) => [J1[i * 3], J1[i * 3 + 1], J1[i * 3 + 2]],
    mul = (o, x, y) => { for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = x[r * 3] * y[c] + x[r * 3 + 1] * y[3 + c] + x[r * 3 + 2] * y[6 + c]; return o; },
    turn = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]],
    axisOf = plan.child.map((c, i) => (c < 0 ? null : norm(sub(joint(c), joint(i))))),
    shift = new Map(), want = [], body_ = { lift: 0 };
  /** Rotation matrix about a unit axis. */
  const about = (u, t) => {
    const c = Math.cos(t), s = Math.sin(t), k = 1 - c, [x, y, z] = u;
    return [c + x * x * k, x * y * k - z * s, x * z * k + y * s, y * x * k + z * s, c + y * y * k, y * z * k - x * s, z * x * k - y * s, z * y * k + x * s, c + z * z * k];
  };
  /** How far m turns about u. */
  const twist = (m, u) => {
    // Quaternion of the matrix, then its share along the axis.
    const t = m[0] + m[4] + m[8];
    let w, v;
    if (t > 0) { const s = Math.sqrt(t + 1) * 2; w = s / 4; v = [(m[7] - m[5]) / s, (m[2] - m[6]) / s, (m[3] - m[1]) / s]; }
    else if (m[0] > m[4] && m[0] > m[8]) { const s = Math.sqrt(1 + m[0] - m[4] - m[8]) * 2; w = (m[7] - m[5]) / s; v = [s / 4, (m[1] + m[3]) / s, (m[2] + m[6]) / s]; }
    else if (m[4] > m[8]) { const s = Math.sqrt(1 + m[4] - m[0] - m[8]) * 2; w = (m[2] - m[6]) / s; v = [(m[1] + m[3]) / s, s / 4, (m[5] + m[7]) / s]; }
    else { const s = Math.sqrt(1 + m[8] - m[0] - m[4]) * 2; w = (m[3] - m[1]) / s; v = [(m[2] + m[6]) / s, (m[5] + m[7]) / s, s / 4]; }
    let a_ = 2 * Math.atan2(dot(v, u), w);
    if (a_ > Math.PI) a_ -= 2 * Math.PI;
    if (a_ < -Math.PI) a_ += 2 * Math.PI;
    return a_;
  };
  const rel = new Float32Array(9), flip = (m) => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
  /** game: the 3x4 matrices figure.js makes, already in the game's space. */
  function pose(game) {
    for (let i = 0; i < count; i++) {
      const o = g2[i] * 12,
        M = [game[o], game[o + 1], game[o + 2], game[o + 4], game[o + 5], game[o + 6], game[o + 8], game[o + 9], game[o + 10]],
        g = G.subarray(i * 9, i * 9 + 9), q = par[i];
      mul(R[i], M, g);
      const p = turn(M, [P0[i * 3], P0[i * 3 + 1], P0[i * 3 + 2]]).map((v, k) => v + game[o + k * 4 + 3]);
      if (own[i]) {
        const d = turn(R[q], sub(joint(i), joint(q)));
        at[i] = d.map((v, k) => v + at[q][k]);
        if (own[i] === 1) shift.set(g2[i], sub(at[i], p)); else want[i] = p;
      } else at[i] = p;
    }
    // Stand on the floor again: the lower foot decides, the upper hardly counts.
    let lift = 0, sure = 0; for (const f of feet) { const w = Math.exp(-want[f][2] / 0.012); lift += w * (want[f][2] - at[f][2] + stretch.heel); sure += w; } lift /= sure || 1;
    for (let i = 0; i < count; i++) at[i][2] += lift; body_.lift = lift;
    for (let k = 0; k < plan.dj.length; k++) {
      const i = plan.dj[k], d = plan.dd[k], u = axisOf[i];
      let m = R[i];
      if (d >= 0 && u) {
        const t = d === i ? twist(mul(rel, flip(R[par[i]]), R[i]), u) * (plan.df[k] - 1) : twist(mul(rel, flip(R[i]), R[d]), u) * plan.df[k];
        m = mul(new Float32Array(9), R[i], about(u, t));
      }
      const j = turn(m, joint(i));
      for (let r = 0; r < 3; r++) {
        bones.set([m[r * 3], m[r * 3 + 1], m[r * 3 + 2], at[i][r] - j[r]], k * 12 + r * 4);
      }
    }
    return bones;
  }
  // Edges of the openings in the face: eyelids and nostrils, as rings of vertices.
  const openings = (() => {
    const seenEdge = new Map(), own_ = new Map(), { first, count: many } = group.head;
    for (let t = first; t < first + many; t += 3) for (let q = 0; q < 3; q++) { const i = index[t + q], j = index[t + ((q + 1) % 3)], a_ = weld[i], b_ = weld[j]; own_.set(a_, i); own_.set(b_, j); const k = Math.min(a_, b_) * 65536 + Math.max(a_, b_); seenEdge.set(k, seenEdge.has(k) ? null : [a_, b_]); }
    const next = new Map(); for (const e of seenEdge.values()) if (e) next.set(e[0], e[1]);
    const rings = []; while (next.size) { const [s] = next.keys(), r = []; let k = s; while (next.has(k)) { const n_ = next.get(k); next.delete(k); r.push(own_.get(k)); k = n_; } if (r.length > 8) rings.push(r); }
    const mid = (r) => [0, 1, 2].map((c) => r.reduce((x, i) => x + base[i * 3 + c], 0) / r.length), lids_ = [null, null], nose = [];
    for (const r of rings) { const m = mid(r), e = plan.eye.centre.findIndex((c) => Math.hypot(c[0] - m[0], c[1] - m[1]) < 0.01); if (e >= 0) lids_[e] = r; else if (Math.abs(m[0]) < 0.02 && m[1] > 1.575 && m[1] < 1.615 && m[2] > 0.09) nose.push(r); }
    // Each lid from the inner corner outward: the upper edge, then the lower.
    return { nose, lids: lids_.map((r) => { const x = (i) => Math.abs(base[i * 3]), a_ = r.indexOf(r.reduce((p_, i) => (x(i) < x(p_) ? i : p_))), q = [...r.slice(a_), ...r.slice(0, a_)], b_ = q.indexOf(q.reduce((p_, i) => (x(i) > x(p_) ? i : p_))), one = q.slice(0, b_ + 1), two = [...q.slice(b_), q[0]].reverse(), h = (l) => l.reduce((y, i) => y + base[i * 3 + 1], 0) / l.length; return h(one) > h(two) ? { up: one, low: two } : { up: two, low: one }; }) };
  })();
  const id = Object.fromEntries(joints.map((s, i) => [s, i]));
  return {
    plan, images, group, index, count: n, skins, uv: a.uv, part, layer, bone: a.bone, weight: a.weight, base, baseNormal, weld,
    /** The clothes are cut for this figure: what it adds to the resting shape. */
    cutFor: Float32Array.from(a.chest || new Int16Array(skins * 3), (v) => v * 2e-6), lacedFor: Float32Array.from({ length: skins * 3 }, (_, i) => ((a.chest?.[i] || 0) + (a.stays?.[i] || 0)) * 2e-6),
    position, normal, shaped, eyes, shape, state: body_, reach, lids, pose, bones, shift, joint: (s) => joint(id[s]),
    /** Where a joint is and how it is turned after the last pose(). */
    frame: (s) => ({ at: at[id[s]], turn: R[id[s]], rest: joint(id[s]) }),
    lid, lidRuns, openings,
  };
}
