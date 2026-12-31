// Skin colour from what is in the skin. Both the colour and how far light
// travels sideways come out of the same photon table, so they always agree.
import { unpack } from "./files.js";
export const MELANIN_TOP = 0.7,
  BLOOD_TOP = 0.3,
  SIZE = [48, 48, 4];
export async function loadBiology(url) {
  const d = JSON.parse(new TextDecoder().decode(await unpack(url))),
    n = d.L.length,
    m = d.tau.length;
  const la = Float32Array.from(d.A, (v) => Math.log(v + 1e-6)),
    lr = Float32Array.from(d.r, (v) => Math.log(v + 1e-6)),
    lt = d.tau.map((v) => Math.log(v + 0.005)),
    lm = d.mud.map((v) => Math.log(v + 0.1));
  const wave = d.L.map((l) => {
    let k = 0;
    while (k < d.lam.length - 2 && d.lam[k + 1] <= l) k++;
    return [k, (l - d.lam[k]) / (d.lam[k + 1] - d.lam[k])];
  });
  const find = (list, v) => {
    if (v <= list[0]) return 0;
    let a = 0, b = m - 1;
    if (v >= list[b]) return b - 1.0001 + 1;
    while (b - a > 1) { const c = (a + b) >> 1; list[c] > v ? (b = c) : (a = c); }
    return a + (v - list[a]) / (list[b] - list[a]);
  };
  const S = new Float32Array(n), R = new Float32Array(n);
  /** Reflectance and mean sideways travel in mm at each wavelength.
   * melanin, blood: volume fractions. eu: share of eumelanin. */
  function spectrum({ melanin, blood, oxygen = 0.7, eu = 0.8, carotene = 0, vessel = 0.0015, base = 1 }) {
    for (let i = 0; i < n; i++) {
      const tau = d.te * (melanin * (eu * d.eu[i] + (1 - eu) * d.ph[i]) + base * d.base[i]),
        o = d.hbo[i] * oxygen + d.hb[i] * (1 - oxygen),
        x = Math.max(1e-9, 2 * o * vessel),
        mud = blood * o * ((1 - Math.exp(-x)) / x) + d.base[i] + carotene * d.car[i];
      const a = Math.min(m - 1.0001, find(lt, Math.log(tau + 0.005))),
        b = Math.min(m - 1.0001, find(lm, Math.log(mud + 0.1))),
        a0 = a | 0, b0 = b | 0, af = a - a0, bf = b - b0, [k, kf] = wave[i];
      let u = 0, v = 0;
      for (let q = 0; q < 8; q++) {
        const w = (q & 1 ? kf : 1 - kf) * (q & 2 ? af : 1 - af) * (q & 4 ? bf : 1 - bf);
        if (w === 0) continue;
        const at = ((k + (q & 1)) * m + a0 + ((q >> 1) & 1)) * m + b0 + ((q >> 2) & 1);
        u += w * la[at];
        v += w * lr[at];
      }
      S[i] = Math.exp(u) - 1e-6;
      R[i] = Math.exp(v);
    }
    return [S, R];
  }
  /** Linear sRGB under daylight and the mean travel for each channel, mm. */
  function look(p) {
    const [s, r] = spectrum(p), rgb = [0, 0, 0], far = [0, 0, 0];
    for (let c = 0; c < 3; c++) {
      let w = 0, t = 0;
      for (let i = 0; i < n; i++) {
        const k = d.W[c][i];
        rgb[c] += k * s[i];
        if (k > 0) { w += k * s[i]; t += k * s[i] * r[i]; }
      }
      far[c] = t / w;
    }
    return { rgb, far };
  }
  /** Table for the shader: melanin across, blood up, oxygen in depth. */
  function table(p) { const w = mixing(p); for (;;) { const s = w.next(); if (s.done) return s.value; } }
  /** The same in pieces, for a game that goes on meanwhile. */
  function* mixing({ eu, carotene, base = 1 }) {
    const [X, Y, Z] = SIZE, colour = new Float32Array(X * Y * Z * 4), travel = new Float32Array(X * Y * Z * 4),
      across = new Float32Array(X * n), up = new Float32Array(Y * Z * n);
    for (let x = 0; x < X; x++)
      for (let i = 0; i < n; i++)
        across[x * n + i] = Math.min(m - 1.0001, find(lt, Math.log(d.te * (MELANIN_TOP * (x / (X - 1)) ** 3 * (eu * d.eu[i] + (1 - eu) * d.ph[i]) + base * d.base[i]) + 0.005)));
    for (let z = 0; z < Z; z++)
      for (let y = 0; y < Y; y++)
        for (let i = 0; i < n; i++) {
          const oxygen = 0.1 + (0.85 * z) / (Z - 1), o = d.hbo[i] * oxygen + d.hb[i] * (1 - oxygen), k = Math.max(1e-9, 0.003 * o);
          up[(z * Y + y) * n + i] = Math.min(m - 1.0001, find(lm, Math.log(BLOOD_TOP * (y / (Y - 1)) ** 3 * o * ((1 - Math.exp(-k)) / k) + d.base[i] + carotene * d.car[i] + 0.1)));
        }
    let at = 0;
    for (let q = 0; q < Y * Z; q++) {
      if (q % 4 === 0) yield;
      for (let x = 0; x < X; x++, at += 4) {
        let c0 = 0, c1 = 0, c2 = 0, w0 = 0, w1 = 0, w2 = 0, t0 = 0, t1 = 0, t2 = 0;
        for (let i = 0; i < n; i++) {
          const a = across[x * n + i], b = up[q * n + i], a0 = a | 0, b0 = b | 0, af = a - a0, bf = b - b0, [k, kf] = wave[i],
            e = (k * m + a0) * m + b0, g = e + m * m,
            p00 = (1 - af) * (1 - bf), p01 = (1 - af) * bf, p10 = af * (1 - bf), p11 = af * bf,
            mix = (l) => (1 - kf) * (l[e] * p00 + l[e + 1] * p01 + l[e + m] * p10 + l[e + m + 1] * p11) + kf * (l[g] * p00 + l[g + 1] * p01 + l[g + m] * p10 + l[g + m + 1] * p11),
            s = Math.exp(mix(la)) - 1e-6, r = s * Math.exp(mix(lr)), W0 = d.W[0][i], W1 = d.W[1][i], W2 = d.W[2][i];
          c0 += W0 * s; c1 += W1 * s; c2 += W2 * s;
          if (W0 > 0) { w0 += W0 * s; t0 += W0 * r; }
          if (W1 > 0) { w1 += W1 * s; t1 += W1 * r; }
          if (W2 > 0) { w2 += W2 * s; t2 += W2 * r; }
        }
        colour[at] = Math.max(0, c0); colour[at + 1] = Math.max(0, c1); colour[at + 2] = Math.max(0, c2);
        travel[at] = t0 / w0; travel[at + 1] = t1 / w1; travel[at + 2] = t2 / w2;
        colour[at + 3] = travel[at + 3] = 1;
      }
    }
    return { colour, travel };
  }
  return { data: d, spectrum, look, table, mixing };
}
// ---- colour measures for the checks and the read-out
const M = [[0.4124564, 0.3575761, 0.1804375], [0.2126729, 0.7151522, 0.072175], [0.0193339, 0.119192, 0.9503041]],
  WHITE = [0.95047, 1, 1.08883];
export function lab(rgb) {
  const f = M.map((r, i) => {
    const t = (r[0] * rgb[0] + r[1] * rgb[1] + r[2] * rgb[2]) / WHITE[i];
    return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  });
  return [116 * f[1] - 16, 500 * (f[0] - f[1]), 200 * (f[1] - f[2])];
}
export const ita = ([L, , b]) => (Math.atan2(L - 50, b) * 180) / Math.PI;
export function difference(p, q) {
  const [L1, a1, b1] = p, [L2, a2, b2] = q, rad = Math.PI / 180,
    c = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2,
    G = 0.5 * (1 - Math.sqrt(c ** 7 / (c ** 7 + 25 ** 7))),
    x1 = a1 * (1 + G), x2 = a2 * (1 + G), c1 = Math.hypot(x1, b1), c2 = Math.hypot(x2, b2),
    h1 = (Math.atan2(b1, x1) / rad + 360) % 360, h2 = (Math.atan2(b2, x2) / rad + 360) % 360,
    dh = ((h2 - h1 + 540) % 360) - 180, dL = L2 - L1, dC = c2 - c1, dH = 2 * Math.sqrt(c1 * c2) * Math.sin((dh / 2) * rad),
    Lm = (L1 + L2) / 2, Cm = (c1 + c2) / 2, hm = (h1 + dh / 2 + 360) % 360,
    t = 1 - 0.17 * Math.cos((hm - 30) * rad) + 0.24 * Math.cos(2 * hm * rad) + 0.32 * Math.cos((3 * hm + 6) * rad) - 0.2 * Math.cos((4 * hm - 63) * rad),
    SL = 1 + (0.015 * (Lm - 50) ** 2) / Math.sqrt(20 + (Lm - 50) ** 2), SC = 1 + 0.045 * Cm, SH = 1 + 0.015 * Cm * t,
    RT = -2 * Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)) * Math.sin(60 * Math.exp(-(((hm - 275) / 25) ** 2)) * rad);
  return Math.sqrt((dL / SL) ** 2 + (dC / SC) ** 2 + (dH / SH) ** 2 + ((RT * dC) / SC) * (dH / SH));
}
