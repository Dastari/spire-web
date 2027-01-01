// What every garment is, and how worn things act on what lies beneath them.
//
// The pieces are cut close to the body, as they lie when something holds them.
// A garment that is sewn looser than that has slack: round the waist her own
// width, which a belt draws in, and the hollow between two places where the
// cloth is carried, which loose cloth bridges. Whatever is worn over it and
// presses takes the slack away near itself. The cloth does not become less, so
// what has no room any more lies in folds.
//
// All heights are those of the pattern (metres above the floor, on the figure
// the clothes were cut on). They are places on the body and not measures: on
// another body the same height is the same place.
const TURN = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x), soft = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/**
 * layer   what lies over what: a higher number lies further out
 * sewn    pieces that are sewn to each other and give way together: a name in SEWN
 * stiff   0 silk, 1 a board: how far apart folds are and how deep they can be
 * keeps   "width": a flat strip or sheet. It is laid round a wider body and not stretched
 * joins   a hanging sheet that goes on where a piece ends: { sheet: piece }
 * down    an end of the piece that nothing goes on from is sewn down at this height
 * tucked  the upper edge of a hanging sheet lies inside the piece of that layer
 * presses what it does to all that lies beneath:
 *   at     from which height to which, for something that goes round her
 *   line   or a path [[x, y, z], …] on the pattern with a width of its own: { line, closed, wide }
 *   reach  how far beyond its edges the cloth is drawn taut, and where that ends, in metres
 *   deep   how far it sinks in where the cloth already lies close, in metres
 *   firm   0 to 1: how much of the room it takes. Left out it takes all, a coat that only lies over the rest takes some
 * over    the sewn garment it is worn on, if it lies on what hangs loose
 */
export const GARMENTS = {
  Underwear: { layer: 0 },
  Blouse: { layer: 1, sewn: "suit", stiff: 0.25 },
  Waistcoat: { layer: 2, sewn: "suit", stiff: 0.45 },
  Skirt: { layer: 3, sewn: "suit", stiff: 0.4, tucked: 2 },
  Apron: { layer: 4, sewn: "suit", stiff: 0.6, keeps: "width", tucked: 2 },
  Bands: { layer: 5, sewn: "suit", stiff: 0.85, keeps: "width", joins: { tail: "band" }, down: 1.1492 },
  Belt: { layer: 8, stiff: 1, over: "suit", presses: { at: [1.152, 1.206], reach: [0.3, 0.36], deep: 0 } },
  Boots: { layer: 1, stiff: 1 },
};
/** by: the piece whose shape shows how it lies. loose: how much of a hollow the cloth bridges when nothing holds it. cloth: how much of it there is cloth for. from, to: between which heights it hangs free, from where it is carried down to where it lies on again. */
export const SEWN = { suit: { by: "waistcoat", loose: 0.5, cloth: 0.72, from: 1.292, to: 0.9 } };
/** Small hard things: each moves as one and is never bent. */
export const HARD = ["button", "brass", "eyelet"];
/** Trims that go where another piece goes. */
export const RIDES = { piping_band: "band" };
// ------------------------------------------------------------------ slack
const AROUND = 48, STEP = 0.0125;
/** Her middle line lies so far ahead of the middle of the pattern, in metres. */
export const AXIS = 0.018;
export const angle = (x, z) => Math.atan2(x, z - AXIS);
/**
 * The slack of what is sewn together, as a table over the angle round her and the height on the pattern.
 * each(take): calls take(x, y, z on the pattern, x, z on the body, x, z of how far the body under it is drawn in) for points of the outermost layer.
 */
export function slackOf(each, { loose, cloth, from, to }) {
  const rows = Math.round((from - to) / STEP) + 1, size = rows * AROUND, far = new Float64Array(size), was = new Float64Array(size), lace = new Float64Array(size), sum = new Float64Array(size);
  each((x, y, z, X, Z, lx, lz) => {
    const v = (y - to) / STEP; if (v < -2 || v > rows + 1) return;
    const u = ((angle(x, z) / TURN + 1) % 1) * AROUND, r = Math.hypot(X, Z - AXIS) || 1e-6, r0 = Math.hypot(x, z - AXIS), give = Math.max(0, -(lx * X + lz * (Z - AXIS)) / r);
    for (let j = Math.max(0, Math.ceil(v - 2)); j <= Math.min(rows - 1, v + 2); j++) for (let i = Math.ceil(u - 2.5); i <= u + 2.5; i++) {
      const w = Math.exp(-((i - u) ** 2) * 0.9 - (j - v) ** 2 * 1.3), k = j * AROUND + ((i + AROUND) % AROUND); far[k] += w * r; was[k] += w * r0; lace[k] += w * give; sum[k] += w;
    }
  });
  for (let k = 0; k < size; k++) if (sum[k] > 1e-4) { far[k] /= sum[k]; was[k] /= sum[k]; lace[k] /= sum[k]; } else far[k] = NaN;
  // A place no point is near takes what is next to it at the same height, or below.
  for (let j = 0; j < rows; j++) for (let i = 0; i < AROUND; i++) { const k = j * AROUND + i; if (far[k] === far[k]) continue; for (let d = 1; d < AROUND / 2; d++) { const a = j * AROUND + ((i + d) % AROUND), b = j * AROUND + ((i - d + AROUND) % AROUND), q = sum[a] > 1e-4 ? a : sum[b] > 1e-4 ? b : -1; if (q >= 0) { far[k] = far[q]; was[k] = was[q]; lace[k] = lace[q]; break; } } if (!(far[k] === far[k])) far[k] = j ? far[k - AROUND] : 0.15; }
  const gap = new Float64Array(size), give = new Float64Array(size), at = new Float64Array(rows);
  for (let i = 0; i < AROUND; i++) {
    for (let j = 0; j < rows; j++) { const end = soft(0, 3, Math.min(j, rows - 1 - j)); at[j] = far[j * AROUND + i] + lace[j * AROUND + i] * end; give[j * AROUND + i] = lace[j * AROUND + i] * end; }
    // The line a thread takes that is carried above and below: it never goes into a hollow.
    const line = []; for (let j = 0; j < rows; j++) { while (line.length > 1) { const [a, b] = line.slice(-2); if ((at[b] - at[a]) * (j - a) > (at[j] - at[a]) * (b - a)) break; line.pop(); } line.push(j); }
    for (let q = 0; q + 1 < line.length; q++) for (let j = line[q]; j <= line[q + 1]; j++) gap[j * AROUND + i] = Math.max(0, at[line[q]] + ((at[line[q + 1]] - at[line[q]]) * (j - line[q])) / (line[q + 1] - line[q]) - at[j]);
  }
  const even = (t) => { for (let n = 0; n < 3; n++) { const o = t.slice(); for (let j = 0; j < rows; j++) for (let i = 0; i < AROUND; i++) { const k = j * AROUND, v = (q, c) => o[q * AROUND + ((c + AROUND) % AROUND)]; t[k + i] = (4 * o[k + i] + 2 * (v(j, i - 1) + v(j, i + 1)) + (j ? o[k + i - AROUND] : o[k + i]) + (j < rows - 1 ? o[k + i + AROUND] : o[k + i])) / 10; } } for (let i = 0; i < AROUND; i++) t[(rows - 1) * AROUND + i] = t[i] = 0; };
  even(gap); even(give);
  const read = (t, a, y) => { const v = (y - to) / STEP; if (v <= 0 || v >= rows - 1) return 0; const u = ((a / TURN + 2) % 1) * AROUND, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, i1 = (i + 1) % AROUND, k = j * AROUND, i0 = i % AROUND; return (t[k + i0] * (1 - f) + t[k + i1] * f) * (1 - g) + (t[k + AROUND + i0] * (1 - f) + t[k + AROUND + i1] * f) * g; };
  // What is not on her trunk, a sleeve for one, has nothing to do with it.
  const on = (a, y, r) => (r === undefined ? 1 : 1 - soft(0.03, 0.06, r - read(far, a, clamp(y, to + 0.001, from - STEP - 0.001))));
  return {
    on,
    /** How much farther out a place on the pattern is than the cloth there, in metres. */
    above(x, y, z) { return y > to && y < from - STEP ? Math.max(0, Math.hypot(x, z - AXIS) - read(was, angle(x, z), y)) : 0; },
    /** How far the cloth stands off further than it was cut, in metres, with nothing round it. Loose cloth does not hang like a pipe: a few wide waves go round. */
    room(a, y) { const g = read(gap, a, y); return read(give, a, y) + g * loose * (1 + 0.16 * Math.cos(a * 7 + 1.3 * Math.sin(a * 2 + 0.6) + 0.4)); },
    /** How far it would if all the cloth there is were spread out. */
    full(a, y) { return read(give, a, y) + read(gap, a, y) * cloth; },
  };
}
// ------------------------------------------------------------- what presses
/** One worn thing, ready to be asked about places on the pattern. slack: of what it is worn on. */
export function pressOf({ at, line, closed, wide, reach, deep = 0, firm = 1 }, layer, slack) {
  if (at) { // goes round her
    const [lo, hi] = at; return { layer, deep, ring: true, ask(x, y, z, o) { const d = Math.max(lo - y, y - hi, 0); o.hold = firm * (1 - soft(reach[0], reach[1], d)); if (o.hold <= 0) return false; const a = angle(x, z); o.along = Math.abs(a) * 0.12; o.side = d; o.room = 0; o.nx = Math.sin(a); o.ny = 0; o.nz = Math.cos(a); return true; } };
  }
  const n = line.length, P = line, way = P.map((_, i) => { const a = P[closed ? (i + n - 1) % n : Math.max(0, i - 1)], b = P[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], d = [0, 1, 2].map((k) => b[k] - a[k]), l = Math.hypot(...d) || 1; return d.map((v) => v / l); }), run = [0]; for (let i = 1; i < n; i++) run.push(run[i - 1] + Math.hypot(...[0, 1, 2].map((k) => P[i][k] - P[i - 1][k])));
  const whole = run[n - 1] + (closed ? Math.hypot(...[0, 1, 2].map((k) => P[0][k] - P[n - 1][k])) : 0), end = wide / 2 + reach[1], rise = P.map((p) => (slack ? slack.above(...p) : 0));
  return { layer, deep, ask(x, y, z, o) {
    let best = (end + 0.05) ** 2, k = -1; for (let i = 0; i < n; i++) { const d = (P[i][0] - x) ** 2 + (P[i][1] - y) ** 2 + (P[i][2] - z) ** 2; if (d < best) { best = d; k = i; } } if (k < 0) return false;
    const t = way[k], q = [x - P[k][0], y - P[k][1], z - P[k][2]], s = q[0] * t[0] + q[1] * t[1] + q[2] * t[2], c = [P[k][0], 0, P[k][2] - AXIS], up = [-t[1] * t[0], 1 - t[1] * t[1], -t[1] * t[2]];
    // Out of her: away from her middle line, at right angles to the strap. Over the shoulder that is upward.
    const l0 = Math.hypot(c[0], c[2]) || 1, top = clamp((y - 1.4) / 0.08), w = [c[0] / l0 * (1 - top) + up[0] * top, up[1] * top, c[2] / l0 * (1 - top) + up[2] * top], e = w[0] * t[0] + w[1] * t[1] + w[2] * t[2]; for (let j = 0; j < 3; j++) w[j] -= t[j] * e; const l = Math.hypot(...w) || 1; for (let j = 0; j < 3; j++) w[j] /= l;
    const b = [t[1] * w[2] - t[2] * w[1], t[2] * w[0] - t[0] * w[2], t[0] * w[1] - t[1] * w[0]], across = Math.abs(q[0] * b[0] + q[1] * b[1] + q[2] * b[2]), past = closed ? 0 : Math.max(0, Math.abs(s) - 0.02) * (k === 0 || k === n - 1 ? 1 : 0), d = Math.hypot(Math.max(0, across - wide / 2), past);
    o.hold = firm * (1 - soft(reach[0], reach[1], d)); if (o.hold <= 0) return false; const along = run[k] + s; o.along = closed ? Math.min(along, whole - along) : along; o.side = d; { const i = closed ? (k + (s > 0 ? 1 : n - 1)) % n : clamp(k + (s > 0 ? 1 : -1), 0, n - 1), l = Math.hypot(P[i][0] - P[k][0], P[i][1] - P[k][1], P[i][2] - P[k][2]) || 1; o.room = rise[k] + (rise[i] - rise[k]) * clamp(Math.abs(s) / l); } o.nx = w[0]; o.ny = w[1]; o.nz = w[2]; return true;
  } };
}
const FOLD = 0.026, o = { hold: 0, along: 0, side: 0, room: 0, nx: 0, ny: 0, nz: 0 };
/**
 * Where one point of the cloth is, for all that is worn over it. x, y, z: on the pattern. r: its distance from the middle line on the body.
 * presses: only what acts on this garment.
 * Gives { out: outward from the middle line, x, y, z: pressed in, along, fold: where on the pressing thing it is and how deep the folds are }. along is below -1 on a strap, which has no left and right.
 */
export function laid(to, x, y, z, r, garment, slack, presses) {
  const a = angle(x, z), on = slack ? slack.on(a, y, r) : 0, room = on && slack.room(a, y) * on, all = on && slack.full(a, y) * on; let out = room, along = Math.abs(a) * 0.12, most = 0, px = 0, py = 0, pz = 0, dent = 0, own = 0;
  for (const p of presses) {
    if (!p.ask(x, y, z, o)) continue;
    // A strap that is taut goes straight over a hollow, and the cloth comes in no further than to it.
    out += (Math.min(out, o.room) - out) * o.hold; const deep = p.deep * o.hold * (1 - soft(0, 0.004, o.room));
    if (deep) { px -= o.nx * deep; py -= o.ny * deep; pz -= o.nz * deep; dent = Math.max(dent, deep * soft(-0.001, 0.006, o.side)); }
    if (!p.ring) { if (o.hold > most) { most = o.hold; if (most > 0.15) along = -1 - o.along; } own = Math.max(own, o.hold); }
  }
  // The length that has no room, as waves of one width: how deep they have to be. Near a strap they stand across it, and between those and the others the cloth is smooth.
  const k = Math.sqrt(Math.max(0, ((r + Math.max(all, out)) / (r + out)) ** 2 - 1)), turn = own > 0.15 ? soft(0.15, 0.5, own) : 1 - soft(0, 0.15, own);
  to.out = out; to.x = px; to.y = py; to.z = pz; to.along = along;
  to.fold = (1 - garment.stiff) * Math.min(0.0042, 0.62 * k * (FOLD / Math.PI) + dent * 0.5) * turn;
  return to;
}
/** How much of a place nobody sees, 0 to 1, because something that goes round her lies right on it. */
export function hidden(x, y, z, presses) { let most = 0; for (const p of presses) if (p.ring && p.ask(x, y, z, o)) most = Math.max(most, soft(0.35, 1, o.hold) * (1 - soft(0, 0.012, o.side))); return most; }
// -------------------------------------------------------- layers of live cloth
/** The layers a point may lie on: the one right beneath it, and every other that is near enough to touch. */
export const NEAR = 0.018;
export const beneath = (nets, m) => nets.filter((q) => q.layer < m.layer).sort((p, q) => q.layer - p.layer);
