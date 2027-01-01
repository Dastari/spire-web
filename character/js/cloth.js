// Live cloth. Each hanging layer is a net of points that knows how far its
// threads reach. Points fall, are held at the waist, keep off the legs and the
// hands, lie on the layer beneath, and give way to a touch.
import { SOLVER } from "./solver.js";
import { beneath, NEAR } from "./layers.js";
const len = Math.hypot;
/** The part that is done thousands of times, as WebAssembly. Without it the same is done here, more slowly. */
export async function engine() {
  try {
    const bytes = Uint8Array.from(atob(SOLVER), (c) => c.charCodeAt(0)), { instance } = await WebAssembly.instantiate(bytes, {}), e = instance.exports, room = e.memory.buffer;
    const F = (k, n) => new Float32Array(room, e.at(k), n);
    return { ...e, F, U8: (k, n) => new Uint8Array(room, e.at(k), n), U16: (k, n) => new Uint16Array(room, e.at(k), n), I32: (k, n) => new Int32Array(room, e.at(k), n) };
  } catch { return null; }
}
export function createCloth(nets, rest, bone, weight, E = null) {
  const n = rest.length / 3, base = rest; if (n > 4090) E = null;
  const F = (k, m) => (E ? E.F(k, m) : new Float32Array(m)), X0 = F(4, n * 3), goal = F(2, n * 3), p = F(0, n * 3), was = F(1, n * 3), next = F(3, n * 3), mass = F(6, n), reach = F(7, n), down = F(8, n), tug = F(5, n), away = F(21, n * 2), top = E ? E.U16(12, n) : new Uint16Array(n), over = E ? E.I32(13, n) : new Int32Array(n), pull = new Float32Array(n), normal0 = new Float32Array(n * 3);
  for (const a of [X0, p, was]) a.set(rest); over.fill(-1); if (E) { E.F(9, n * 4).set(weight); E.U8(11, n * 4).set(bone); }
  const place = E && E.F(10, 1056), how = E && E.F(19, 32), many_ = E && E.I32(20, 8), arms = E && E.F(17, 32 * 10);
  let I = [], J = [], kind = [];
  for (const m of nets) {
    const at = (r, c) => m.first + r * m.cols + (m.closed ? (c + m.cols) % m.cols : c);
    for (let r = 0; r < m.rows; r++) {
      for (let c = 0; c < m.cols; c++) { const i = at(r, c), t = r / (m.rows - 1); mass[i] = r === 0 ? 0 : 1; pull[i] = r === 0 ? 1 : 0.012 + 0.22 * Math.exp(-t * 9) + (m.layer < 2 ? 0.004 : 0); top[i] = at(0, c); }
      if (!r) continue;
      // Row after row from the waist down, and within a row so that threads which follow each other share no point: the processor then works on several at once.
      const tie = (a, b, q) => { I.push(a); J.push(b); kind.push(q); }, most = (k) => (m.closed ? m.cols : m.cols - k), every = (k, f) => { for (let s = 0; s < k * 2; s++) for (let c = 0; c < most(k); c++) if (c % (k * 2) === s) f(c); };
      for (let c = 0; c < m.cols; c++) tie(at(r - 1, c), at(r, c), 0);
      every(1, (c) => tie(at(r, c), at(r, c + 1), 1));
      for (let c = 0; c < most(1); c++) tie(at(r - 1, c), at(r, c + 1), 2);
      for (let c = 0; c < most(1); c++) tie(at(r - 1, c + 1), at(r, c), 2);
      if (r > 1) for (let c = 0; c < m.cols; c++) tie(at(r - 2, c), at(r, c), 3);
      every(2, (c) => tie(at(r, c), at(r, c + 2), 4));
    }
  }
  if (E) { many_[0] = n; many_[4] = nets.length; nets.forEach((m, k) => E.I32(18, 32).set([m.first, m.rows * m.cols], k * 2)); }
  I = Uint16Array.from(I); J = Uint16Array.from(J); kind = Uint8Array.from(kind);
  const L = new Float32Array(I.length), STIFF = [1, 0.75, 0.18, 0.25, 0.12], SOFT = [1, 0.35, 0.12, 0.25, 0.12]; // stretching, pressing together
  // ---- which points lie on which layer. Worked out without making anything new, as it is done in every picture while the cut changes.
  const pairs = []; for (const a of nets) for (const b of beneath(nets, a)) pairs.push({ a, b, near: new Int32Array(a.rows * a.cols).fill(-1) }); // the nearest layer first
  const some = new Uint8Array(n), LI = E ? E.I32(15, 6144 * 4) : new Int32Array(6144 * 4), LF = E ? E.F(16, 6144 * 6) : new Float32Array(6144 * 6); let lies = 0;
  const apart = (i, j) => { const x = X0[i * 3] - X0[j * 3], y = X0[i * 3 + 1] - X0[j * 3 + 1], z = X0[i * 3 + 2] - X0[j * 3 + 2]; return x * x + y * y + z * z; };
  function layers() {
    lies = 0; some.fill(0);
    for (const { a, b, near } of pairs) for (let i = a.first + a.cols, end = a.first + a.rows * a.cols; i < end && lies < 6144; i++) {
      let k = near[i - a.first], best;
      if (k < 0) { best = 1e9; for (let j = b.first; j < b.first + b.rows * b.cols; j++) { const d = apart(i, j); if (d < best) { best = d; k = j; } } }
      else { best = apart(i, k); for (let on = true; on; ) { // the nearest when the cut was another: on to the next as long as that is nearer
        on = false; const c = (k - b.first) % b.cols, r = ((k - b.first) / b.cols) | 0;
        for (let dr = -1; dr < 2; dr++) for (let dc = -1; dc < 2; dc++) { const r_ = r + dr, c_ = b.closed ? (c + dc + b.cols) % b.cols : c + dc; if (r_ < 0 || r_ >= b.rows || c_ < 0 || c_ >= b.cols) continue; const j = b.first + r_ * b.cols + c_, d = apart(i, j); if (d < best - 1e-12) { best = d; k = j; on = true; } }
      } }
      near[i - a.first] = k;
      const c = (k - b.first) % b.cols, r = ((k - b.first) / b.cols) | 0, r1 = r === b.rows - 1 ? r - 1 : r + 1, c1 = b.closed ? (c + 1) % b.cols : c === b.cols - 1 ? c - 1 : c + 1, K = k * 3, C = (b.first + r * b.cols + c1) * 3, R = (b.first + r1 * b.cols + c) * 3, sr = r1 > r ? 1 : -1, sc = b.closed || c1 > c ? 1 : -1, x = X0[K], y = X0[K + 1], z = X0[K + 2],
        ex = (X0[C] - x) * sc, ey = (X0[C + 1] - y) * sc, ez = (X0[C + 2] - z) * sc, fx = (X0[R] - x) * sr, fy = (X0[R + 1] - y) * sr, fz = (X0[R + 2] - z) * sr, ox = fy * ez - fz * ey, oy = fz * ex - fx * ez, oz = fx * ey - fy * ex, l = Math.sqrt(ox * ox + oy * oy + oz * oz) || 1,
        dx = X0[i * 3] - x, dy = X0[i * 3 + 1] - y, dz = X0[i * 3 + 2] - z, h = Math.abs(dx * ox + dy * oy + dz * oz) / l, u = (dx * ex + dy * ey + dz * ez) / (ex * ex + ey * ey + ez * ez), v = (dx * fx + dy * fy + dz * fz) / (fx * fx + fy * fy + fz * fz);
      if (Math.abs(u) > 1.05 || Math.abs(v) > 1.05 || (some[i] && h > NEAR)) continue; // hangs past its edge, or there is another in between and this one is too far to touch
      some[i] = 1; const q = lies * 4, w = lies++ * 6; LI[q] = i * 3; LI[q + 1] = K; LI[q + 2] = C; LI[q + 3] = R; LF[w] = sc; LF[w + 1] = sr; LF[w + 2] = u; LF[w + 3] = v; LF[w + 4] = Math.max(0.003, h * 0.8); LF[w + 5] = ox * x + oz * (z - 0.018) > 0 ? 1 : -1;
    }
    if (E) many_[2] = lies;
  }
  // What a thread needs in every round, laid out in order: two places, its length, how hard it holds when long and when short.
  const slot = new Int32Array(E ? I.length : 0); let TI = new Uint16Array(0), TL = new Float32Array(0), HI = new Uint16Array(0), HL = new Float32Array(0);
  function lay() {
    if (E) { // in fours that share no point, a run of one kind at a time; what is missing at its end holds on to nothing
      const at4 = E.at(14), room = E.memory.buffer; let f = 0;
      for (let k = 0; k < I.length; ) {
        const seen = new Set(), four = []; while (k < I.length && four.length < 4 && !seen.has(I[k]) && !seen.has(J[k])) { seen.add(I[k]); seen.add(J[k]); four.push(k++); }
        const ij = new Uint16Array(room, at4 + f * 96, 8).fill(n * 3), v = new Float32Array(room, at4 + f * 96 + 16, 20).fill(0); f++;
        four.forEach((t, c) => { const a = mass[I[t]], b = mass[J[t]], w = a + b || 1; ij[c] = I[t] * 3; ij[4 + c] = J[t] * 3; v[c] = L[t]; slot[t] = (at4 + (f - 1) * 96 + 16) / 4 + c; v[4 + c] = STIFF[kind[t]]; v[8 + c] = SOFT[kind[t]]; v[12 + c] = a / w; v[16 + c] = b / w; });
      }
      many_[1] = f; return;
    }
    const ti = [], tl = [], hi = [], hl = [];
    for (let k = 0; k < I.length; k++) { const a = mass[I[k]], b = mass[J[k]], q = kind[k]; if (a && b) { ti.push(I[k] * 3, J[k] * 3); tl.push(L[k], STIFF[q] * 0.5, SOFT[q] * 0.5); } else if (a || b) { hi.push((a ? J : I)[k] * 3, (a ? I : J)[k] * 3); hl.push(L[k], STIFF[q], SOFT[q]); } }
    TI = Uint16Array.from(ti); TL = Float32Array.from(tl); HI = Uint16Array.from(hi); HL = Float32Array.from(hl);
  }
  function measure() { for (let k = 0; k < I.length; k++) { const i = I[k] * 3, j = J[k] * 3; L[k] = len(X0[i] - X0[j], X0[i + 1] - X0[j + 1], X0[i + 2] - X0[j + 2]); } for (const m of nets) for (let c = 0; c < m.cols; c++) for (let r = 1, s = 0; r < m.rows; r++) { const i = m.first + r * m.cols + c, j = i - m.cols; s += len(X0[i * 3] - X0[j * 3], X0[i * 3 + 1] - X0[j * 3 + 1], X0[i * 3 + 2] - X0[j * 3 + 2]); reach[i] = s * 1.004; over[i] = j; down[i] = len(X0[i * 3] - X0[j * 3], X0[i * 3 + 1] - X0[j * 3 + 1], X0[i * 3 + 2] - X0[j * 3 + 2]); } }
  /** Cut to a body: how far every point of the pattern moves. */
  function fit(shift) { for (let i = 0; i < n * 3; i++) X0[i] = base[i] + (shift ? shift[i] : 0); measure(); lay(); layers(); fresh = true; }
  /**
   * From one cut to another while it is worn. Nothing starts anew: each point lies at once on what it will lie on in the
   * end, but as near to it as it is now, and from there it comes to its own distance; what it lay on lets go of it in
   * the same time. Then turn(x), x from 0 to 1.
   */
  let way = null; const all = E && new Float32Array(E.memory.buffer);
  /** How far a point is from the layer that a tie holds it on. */
  function height(q) {
    const i = LI[q * 4], k = LI[q * 4 + 1], c = LI[q * 4 + 2], r = LI[q * 4 + 3], f = q * 6, sc = LF[f], sr = LF[f + 1], u = LF[f + 2], v = LF[f + 3], ex = (p[c] - p[k]) * sc, ey = (p[c + 1] - p[k + 1]) * sc, ez = (p[c + 2] - p[k + 2]) * sc, fx = (p[r] - p[k]) * sr, fy = (p[r + 1] - p[k + 1]) * sr, fz = (p[r + 2] - p[k + 2]) * sr, ox = fy * ez - fz * ey, oy = fz * ex - fx * ez, oz = fx * ey - fy * ex, l = (Math.sqrt(ox * ox + oy * oy + oz * oz) || 1) * LF[f + 5];
    return ((p[i] - p[k] - ex * u - fx * v) * ox + (p[i + 1] - p[k + 1] - ey * u - fy * v) * oy + (p[i + 2] - p[k + 2] - ez * u - fz * v) * oz) / l;
  }
  function toward(from, to) {
    const old = []; for (let q = 0; q < lies; q++) if (height(q) < LF[q * 6 + 4] + 0.0015) old.push([LI.slice(q * 4, q * 4 + 4), LF.slice(q * 6, q * 6 + 6)]);
    for (let i = 0; i < n * 3; i++) X0[i] = base[i] + to[i]; layers(); const own = lies; for (const [i, f] of old) if (lies < 6144) { LI.set(i, lies * 4); LF.set(f, lies++ * 6); } if (E) many_[2] = lies;
    const gaps = new Float32Array(lies * 2); for (let q = 0; q < lies; q++) { const g = LF[q * 6 + 4]; gaps[q * 2] = q < own ? Math.min(height(q), g) : g; gaps[q * 2 + 1] = q < own ? g : g - 0.03; }
    way = { from, to, gaps, own }; turn(0);
  }
  function turn(x) {
    const { from, to, gaps, own } = way; for (let i = 0; i < n * 3; i++) X0[i] = base[i] + from[i] + (to[i] - from[i]) * x; measure(); if (E) for (let k = 0; k < L.length; k++) all[slot[k]] = L[k]; else lay();
    for (let q = 0; q < lies; q++) LF[q * 6 + 4] = gaps[q * 2] + (gaps[q * 2 + 1] - gaps[q * 2]) * x; if (x === 1) { lies = own; if (E) many_[2] = lies; }
  }
  let fresh = true, time = 0, before = null;
  function aim(M) { // where the bones alone would carry every point
    if (E) { place.set(M); E.aim(); return; }
    for (let i = 0; i < n; i++) { let x = 0, y = 0, z = 0; const a = X0[i * 3], b = X0[i * 3 + 1], c = X0[i * 3 + 2];
      for (let k = 0; k < 4; k++) { const w = weight[i * 4 + k]; if (!w) continue; const m = bone[i * 4 + k] * 12; x += w * (M[m] * a + M[m + 1] * b + M[m + 2] * c + M[m + 3]); y += w * (M[m + 4] * a + M[m + 5] * b + M[m + 6] * c + M[m + 7]); z += w * (M[m + 8] * a + M[m + 9] * b + M[m + 10] * c + M[m + 11]); }
      next[i * 3] = x; next[i * 3 + 1] = y; next[i * 3 + 2] = z; }
  }
  function outward(m) { // which way is out, for every point
    for (let i = 0; i < n; i++) { const x = goal[i * 3] - m[0], y = goal[i * 3 + 1] - m[1], l = Math.sqrt(x * x + y * y) || 1; away[i * 2] = x / l; away[i * 2 + 1] = y / l; } }
  // Steps are H long, so nothing depends on how many pictures there are in a
  // second. The last one ends a little after the picture, and the picture shows
  // the moment between the last two. When pictures come late the steps grow
  // longer, and in the end the cloth falls behind: late pictures must not make
  // the next one later.
  const H = 1 / 120, MOST = E ? 5 : 3, SLOW = 1 / 60, DEAD = 0.92, AIR = 0.7, STEEP = 0.34,
    // Heavy wool. DAMP: speed kept in a step. SHAPE: how hard it keeps the shape it was cut in, CREEP: how much of that is slow giving
    // way and not a spring. LATE: seconds until her own speed has reached it, THROW: how much a start or a stop throws it, FULL: turns
    // faster than this, in radians a second, lift it no further.
    DAMP = 0.965, SHAPE = 1.6, CREEP = 0.93, LATE = 0.13, THROW = 0.82, FULL = 2.6, e_ = [0, 0, 0], f_ = [0, 0, 0], o_ = [0, 0, 0];
  // How she herself moves, in her own directions: metres and radians a second, and how fast that changes.
  const ride = { vx: 0, vy: 0, w: 0, ax: 0, ay: 0, aw: 0 };
  /** Every point's goal goes on by a share of what is left. */
  function lead(s, m) { if (E) { how[16] = m[0]; how[17] = m[1]; E.lead(s); return; } for (let i = 0; i < n * 3; i++) goal[i] += (next[i] - goal[i]) * s; outward(m); }
  let H0 = H; const box = nets.map(() => new Float32Array(6)); let tugOf = "";
  function sub(limbs, o, h = H) {
    const hh = h * h, part = h / H, g = -9.81 * hh, damp = Math.pow(DAMP, part) * (h / H0), FAST = 3.2 * h, wx = o.wind[0], wy = o.wind[1], loose = o.loose ?? 1, { vx: RX, vy: RY } = ride, W = Math.max(-FULL, Math.min(FULL, ride.w)), AX = ride.ax * THROW, AY = ride.ay * THROW, AW = ride.aw * THROW, turning = W || AW || RX || RY || AX || AY;
    H0 = h;
    { const key = part.toFixed(4) + loose; if (key !== tugOf) { tugOf = key; for (let i = 0; i < n; i++) tug[i] = 1 - Math.pow(1 - pull[i] * (pull[i] < 0.5 ? loose * SHAPE : 1), part); } }
    if (E) {
      how.set([h, hh, g, damp, FAST, wx, wy, turning ? 1 : 0, RX, RY, W, AX, AY, AW, time, 0, o.middle[0], o.middle[1], DEAD, STEEP, AIR, CREEP]); many_[5] = o.rounds || 4; many_[3] = limbs.length;
      limbs.forEach(([a, b, ra, rb, leg], k) => { const q = k * 10; arms[q] = a[0]; arms[q + 1] = a[1]; arms[q + 2] = a[2]; arms[q + 3] = b[0]; arms[q + 4] = b[1]; arms[q + 5] = b[2]; arms[q + 6] = ra; arms[q + 7] = rb; arms[q + 8] = leg ? 1 : 0; arms[q + 9] = a.out ? 1 : 0; });
      E.move();
    } else for (let i = 0; i < n; i++) {
      const k = i * 3; if (!mass[i]) { p[k] = goal[k]; p[k + 1] = goal[k + 1]; p[k + 2] = goal[k + 2]; continue; }
      const gust = wx || wy ? (0.5 + 0.5 * Math.sin(time * 2.1 + p[k] * 7 + p[k + 1] * 5) * Math.sin(time * 3.7 + p[k + 2] * 6)) * hh : 0;
      const vx = (p[k] - was[k]) * damp, vy = (p[k + 1] - was[k + 1]) * damp, vz = (p[k + 2] - was[k + 2]) * damp; was[k] = p[k]; was[k + 1] = p[k + 1]; was[k + 2] = p[k + 2];
      const v_ = Math.sqrt(vx * vx + vy * vy + vz * vz), lag = v_ > FAST ? FAST / v_ : 1; p[k] += vx * lag + wx * gust; p[k + 1] += vy * lag + wy * gust; p[k + 2] += vz * lag + g * 0.8;
      if (turning) { // the cloth would rather stay where it is in the world: it lags, flares out and swings past
        const x = was[k], y = was[k + 1], ux = vx / h, uy = vy / h; // air holds it back as well
        p[k] += (W * W * x + AW * y + 2 * W * uy - AX - AIR * (RX - W * y)) * hh; p[k + 1] += (W * W * y - AW * x - 2 * W * ux - AY - AIR * (RY + W * x)) * hh;
      }
      const s = tug[i], dx = (goal[k] - p[k]) * s, dy = (goal[k + 1] - p[k + 1]) * s, dz = (goal[k + 2] - p[k + 2]) * s; // back into shape, without the rebound of a spring
      p[k] += dx; p[k + 1] += dy; p[k + 2] += dz; was[k] += dx * CREEP; was[k + 1] += dy * CREEP; was[k + 2] += dz * CREEP;
    }
    if (o.touch) { const t = o.touch, a = t.from, d = t.way, r = t.radius; // a finger along a line of sight
      for (let i = 0; i < n; i++) { if (!mass[i]) continue; const k = i * 3, x = p[k] - a[0], y = p[k + 1] - a[1], z = p[k + 2] - a[2], s = x * d[0] + y * d[1] + z * d[2], ux = x - s * d[0], uy = y - s * d[1], uz = z - s * d[2], q = len(ux, uy, uz); if (q > r * 2.5 || (t.depth && s > t.depth + 0.12)) continue; const w = Math.exp(-(q * q) / (r * r)); p[k] += t.push[0] * w; p[k + 1] += t.push[1] * w; p[k + 2] += t.push[2] * w; } }
    if (E) E.solve(); else plainly(limbs, o);
    time += h;
  }
  /** solve() of solver.c, for a browser that cannot run it. */
  function plainly(limbs, o) {
    for (let it = 0, all = o.rounds || 4; it < all; it++) {
      for (let k = 0, q = 0, m = HI.length; k < m; k += 2, q += 3) { // from a held point
        const i = HI[k], j = HI[k + 1], x = p[j] - p[i], y = p[j + 1] - p[i + 1], z = p[j + 2] - p[i + 2], l = Math.sqrt(x * x + y * y + z * z) || 1e-6, d = l - HL[q], s = ((d > 0 ? HL[q + 1] : HL[q + 2]) * d) / l; p[j] -= x * s; p[j + 1] -= y * s; p[j + 2] -= z * s;
      }
      for (let k = 0, q = 0, m = TI.length; k < m; k += 2, q += 3) {
        const i = TI[k], j = TI[k + 1], ax = p[i], ay = p[i + 1], az = p[i + 2], bx = p[j], by = p[j + 1], bz = p[j + 2], x = bx - ax, y = by - ay, z = bz - az, l = Math.sqrt(x * x + y * y + z * z) || 1e-6, d = l - TL[q], s = ((d > 0 ? TL[q + 1] : TL[q + 2]) * d) / l, sx = x * s, sy = y * s, sz = z * s;
        p[i] = ax + sx; p[i + 1] = ay + sy; p[i + 2] = az + sz; p[j] = bx - sx; p[j + 1] = by - sy; p[j + 2] = bz - sz;
      }
      if (it % 2) continue;
      for (const [a, b, ra, rb, long] of limbs) if (long) { // thighs and shins: every point stays on its own side of them, however fast they pass
        const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], q = 1 / (dx * dx + dy * dy + dz * dz), steep = Math.abs(dz) * Math.sqrt(q) > 0.5, z0 = Math.min(a[2], b[2]) - 0.02, end = Math.max(a[2], b[2]), z1 = end + 0.04; // and round at the upper end
        for (let i = 0; i < n; i++) { const k = i * 3, pz = p[k + 2]; if (pz < z0 || pz > z1 || !mass[i]) continue;
          const px = p[k], py = p[k + 1], t = Math.max(0, Math.min(1, steep ? (pz - a[2]) / dz : ((px - a[0]) * dx + (py - a[1]) * dy + (pz - a[2]) * dz) * q)), e = Math.max(0, pz - end) * 25, r = (ra + (rb - ra) * t) * (1 - 0.3 * e * e), x = px - a[0] - dx * t, y = py - a[1] - dy * t, ox = away[i * 2], oy = away[i * 2 + 1], side = x * oy - y * ox; if (side >= r || side <= -r) continue;
          const s = Math.sqrt(r * r - side * side) - x * ox - y * oy; if (s <= 0) continue; const m = Math.min(s, 0.03); p[k] += ox * m; p[k + 1] += oy * m; was[k] += ox * m * DEAD; was[k + 1] += oy * m * DEAD; } }
      for (let q = 0; q < nets.length; q++) { const m = nets[q], c = box[q]; c[0] = c[1] = c[2] = 1e9; c[3] = c[4] = c[5] = -1e9; for (let k = m.first * 3, e = (m.first + m.rows * m.cols) * 3; k < e; k += 3) { const x = p[k], y = p[k + 1], z = p[k + 2]; if (x < c[0]) c[0] = x; if (x > c[3]) c[3] = x; if (y < c[1]) c[1] = y; if (y > c[4]) c[4] = y; if (z < c[2]) c[2] = z; if (z > c[5]) c[5] = z; } }
      for (const [a, b, ra, rb, long] of limbs) if (!long) { // feet, arms, hands
        const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], q = 1 / (dx * dx + dy * dy + dz * dz), big = Math.max(ra, rb), x0 = Math.min(a[0], b[0]) - big, x1 = Math.max(a[0], b[0]) + big, y0 = Math.min(a[1], b[1]) - big, y1 = Math.max(a[1], b[1]) + big, z0 = Math.min(a[2], b[2]) - big, z1 = Math.max(a[2], b[2]) + big, sure = a.out;
        for (let w = 0; w < nets.length; w++) { const c = box[w], net = nets[w]; if (c[0] > x1 || c[3] < x0 || c[1] > y1 || c[4] < y0 || c[2] > z1 || c[5] < z0) continue;
        for (let i = net.first, e = net.first + net.rows * net.cols; i < e; i++) { const k = i * 3, px = p[k], py = p[k + 1], pz = p[k + 2]; if (px < x0 || px > x1 || py < y0 || py > y1 || pz < z0 || pz > z1 || !mass[i]) continue;
          const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy + (pz - a[2]) * dz) * q)), r = ra + (rb - ra) * t, cx = a[0] + dx * t, cy = a[1] + dy * t, cz = a[2] + dz * t; const ux = px - cx, uy = py - cy, uz = pz - cz, l = Math.sqrt(ux * ux + uy * uy + uz * uz); if (l >= r) continue;
          if (sure) { const s = (r - l) / (l || 1e-6); p[k] += ux * s; p[k + 1] += uy * s; p[k + 2] += uz * s; was[k] += ux * s * DEAD; was[k + 1] += uy * s * DEAD; was[k + 2] += uz * s * DEAD; } // legs: out of the leg, without being thrown
          else { const m = o.middle, hx = cx - m[0], hy = cy - m[1], h = len(hx, hy) || 1, s = (r - l) * 0.5; p[k] -= (hx / h) * s; p[k + 1] -= (hy / h) * s; } } } } // hands press the cloth in
      for (let q = 0; q < lies; q++) { // each layer stays on the one beneath
        const i = LI[q * 4], k = LI[q * 4 + 1], c = LI[q * 4 + 2], r = LI[q * 4 + 3], sc = LF[q * 6], sr = LF[q * 6 + 1], u = LF[q * 6 + 2], v = LF[q * 6 + 3], gap = LF[q * 6 + 4], way = LF[q * 6 + 5], kx = p[k], ky = p[k + 1], kz = p[k + 2];
        const ex = (p[c] - kx) * sc, ey = (p[c + 1] - ky) * sc, ez = (p[c + 2] - kz) * sc, fx = (p[r] - kx) * sr, fy = (p[r + 1] - ky) * sr, fz = (p[r + 2] - kz) * sr, ox = fy * ez - fz * ey, oy = fz * ex - fx * ez, oz = fx * ey - fy * ex, l = (Math.sqrt(ox * ox + oy * oy + oz * oz) || 1) * way, x = ox / l, y = oy / l, z = oz / l;
        const h = (p[i] - kx - ex * u - fx * v) * x + (p[i + 1] - ky - ey * u - fy * v) * y + (p[i + 2] - kz - ez * u - fz * v) * z; if (h >= gap) continue; const t = gap - h, d = t * DEAD; p[i] += x * t; p[i + 1] += y * t; p[i + 2] += z * t; was[i] += x * d; was[i + 1] += y * d; was[i + 2] += z * d;
      }
    }
    // A thread hangs: it may swing far out, but never doubles back up on itself.
    for (let i = 0; i < n; i++) { const j = over[i]; if (j < 0) continue; const k = i * 3, q = j * 3, l = down[i], most = p[q + 2] - l * Math.min(STEEP, Math.max(-0.2, ((goal[q + 2] - goal[k + 2]) / l) * 0.45)); if (p[k + 2] > most) { const d = p[k + 2] - most; p[k + 2] -= d * 0.7; was[k + 2] -= d * 0.7 * DEAD; } }
    for (let i = 0; i < n; i++) { if (!mass[i]) continue; const k = i * 3, j = top[i] * 3, x = p[k] - p[j], y = p[k + 1] - p[j + 1], z = p[k + 2] - p[j + 2], l = Math.sqrt(x * x + y * y + z * z); if (l > reach[i]) { const s = reach[i] / l; p[k] = p[j] + x * s; p[k + 1] = p[j + 1] + y * s; p[k + 2] = p[j + 2] + z * s; } if (p[k + 2] < 0.012) p[k + 2] = 0.012; }
  }
  // What is seen. ahead: how far the last step is beyond it, since: seconds since
  // the picture that `then` (her bones) and `seen` (her limbs) are from.
  const shown = new Float32Array(n * 3), prior = new Float32Array(n * 3), then = new Float32Array(n * 3); let ahead = 0, since = 0, seen = null;
  function blend(t) { for (let i = 0; i < n * 3; i++) shown[i] = prior[i] + (p[i] - prior[i]) * t; }
  function stay(limbs) { prior.set(p); shown.set(p); then.set(next); before = seen = limbs; ahead = since = 0; }
  /** She moves on for a moment as she did since the last steps: the goals and limbs at their end. */
  function onward(limbs, t) {
    for (let i = 0; i < n * 3; i++) { const now = next[i]; next[i] = now + (now - then[i]) * t; then[i] = now; }
    const to = limbs.map(([a, b, ...more], i) => [between(seen[i][0], a, 1 + t), between(seen[i][1], b, 1 + t), ...more]); seen = limbs; return to;
  }
  function between(x, y, t) { const v = [x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]; v.out = y.out; return v; }
  return {
    p: shown, goal, rest: X0, fast: !!E, count: n, normal0, fit, toward, turn, threads: I.length, ties: () => Array.from({ length: lies }, (_, q) => [LI[q * 4] / 3, LI[q * 4 + 1] / 3, LF[q * 6 + 2], LF[q * 6 + 3], LF[q * 6 + 4]]),
    /** M: 88 bone matrices. limbs: [from, to, radius, radius, leg], both in her own directions.
     * o.ride: how she moves through the world, see motion.js. o.loose: 1, less for cloth that swings more freely. */
    step(dt, M, limbs, o) {
      const r = o.ride;
      if (fresh || !o.live || !before) { aim(M); lead(1, o.middle); p.set(goal); was.set(goal); H0 = H; for (const k in ride) ride[k] = 0; const f = fresh; fresh = false; if (o.live && f) for (let i = 0; i < (o.settle ?? 50); i++) sub(limbs, o); stay(limbs); return; }
      since += dt; ahead -= dt; const due = Math.ceil(-ahead / H - 0.02); if (due < 1) { blend(1 - Math.max(0, ahead) / H); return; } // there already
      const behind = due > MOST, many = behind ? MOST : due, h = behind ? Math.min(-ahead / MOST, SLOW) : H, span = many * h; ahead = behind ? 0 : Math.max(0, ahead + span);
      aim(M); const start = before, end = onward(limbs, Math.min(1.5, ahead / since)); since = 0;
      const from = { vx: ride.vx, vy: ride.vy, w: ride.w }, late = 1 - Math.exp(-span / LATE), to = {}; for (const k in from) to[k] = from[k] + ((r?.[k] || 0) - from[k]) * late;
      ride.ax = (to.vx - from.vx) / span; ride.ay = (to.vy - from.vy) / span; ride.aw = (to.w - from.w) / span;
      for (let k = 1; k <= many; k++) { // she moves on evenly between two pictures
        const t = k / many; lead(1 / (many - k + 1), o.middle); ride.vx = from.vx + (to.vx - from.vx) * t; ride.vy = from.vy + (to.vy - from.vy) * t; ride.w = from.w + (to.w - from.w) * t;
        if (k === many) prior.set(p);
        sub(end.map(([a, b, ...more], i) => [between(start[i][0], a, t), between(start[i][1], b, t), ...more]), o, h);
      }
      before = end; blend(1 - ahead / h);
    },
    settle(M, limbs, o, steps = 60) { aim(M); lead(1, o.middle); for (let i = 0; i < steps; i++) sub(limbs, o); stay(limbs); },
    again() { fresh = true; },
  };
}
