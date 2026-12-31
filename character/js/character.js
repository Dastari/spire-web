// One character: everything that can be set about her or him, by name. The
// sliders of the lab only call this, and a game can do the same.
//
//   c.set({ melanin: 0.02, freckles: 0.6 })
//   c.set({ freckleAt: { shoulders: 1, hands: 0.2 } })
//   c.blush(0.8)                             all over the usual places
//   c.blush({ cheeks: 1, ears: 0.6 }, 1.5)   by place, over 1.5 seconds
//   c.look.follow = "point"; c.look.point = [x, y, z]
//   c.wink("left"), c.blink()
//   const saved = c.save(); c.load(saved)
import { FRECKLE_REGIONS, BLUSH_REGIONS } from "./regions.js";
import { IRISES, createGaze } from "./eyes.js";
import { BROW } from "./brows.js";
import { LINES, aged } from "./ageing.js";
import { COSTUME } from "./garments.js";
export const FACE = ["face width", "jaw width", "chin length", "chin forward", "nose length", "nose width", "nose forward", "nose bridge", "eye size", "eye width", "eye open", "eye spacing", "eye tilt", "brow height", "mouth width", "lip fullness", "cheeks", "ear size", "ear out"];
const MODES = 22, each = (list, v) => Object.fromEntries(list.map((k) => [k, v]));
export const DEFAULTS = {
  seed: 7,
  // skin
  mouth: { border: 0.6, philtrum: 0.45, corners: 0.35 }, sculpt: null, earSet: { low: [0, 0, 0], high: [0, 0, 0], lobe: 0 }, legs: 0, chest: 1, heel: 0, foot: 1, shoulders: 0.16, melanin: 0.019, eu: 0.8, blood: 0.0112, carotene: 0.35, oiliness: 0.55, lipMoist: 0.3, pores: 0.75, age: 0.4, wrinkles: 0.5, definition: 1, down: 0.5, cleft: 0, lidfold: 0.6,
  // years: age 0 is twenty, 1 is eighty. lines: more (or less) of a line than those years bring
  sun: 0.4, sagging: 0.5, greying: 0.5, lines: each(LINES, 0),
  // marks
  freckles: 0, frecklesize: 1, frecklestrength: 1, freckleAt: each(FRECKLE_REGIONS, 1),
  moles: 0, sunspots: 0, melasma: 0, vitiligo: 0, blemishes: 0, bumps: 0, scars: 0, veins: 0.4, circles: 0.3, tan: 0,
  // blood
  blushAt: each(BLUSH_REGIONS, 0), pallor: 0, cold: 0,
  // on the skin
  air: 21, wet: 0, sweat: 0, drops: 0, mud: 0, mudwet: 0.3, soot: 0,
  // a layer of colour over the skin, apart from her own blush
  makeup: { foundation: 0, powder: 0, cheek: 0, cheekColour: [0.62, 0.16, 0.15], lip: 0, lipShine: 0.35, lipColour: [0.36, 0.03, 0.035], shadow: 0, shimmer: 0, shadowColour: [0.12, 0.06, 0.045], liner: 0, mascara: 0, brow: 0, nails: 0, nailColour: [0.06, 0.006, 0.02], smudged: 0 },
  // hair
  hairMelanin: 2.6, hairRed: 0.12, grey: 0, brows: 1, lashes: 1,
  hair: { volume: 1.1, loose: 0.5, curl: 0.5, clump: 0.6, thick: 1, density: 1, shine: 0.4 },
  brow: { ...BROW },
  // eyes
  eyes: { left: "Brown", right: null, contrast: 1, rim: 0.55, flecks: 0, wedge: 0, bloodshot: 0.06, yellowing: 0.1, specks: 0, ageRing: 0, wetness: 1, tired: 0.2, lid: 0.15 },
  // shape
  face: each(FACE, 0), average: 0, build: 0, modes: new Array(MODES).fill(0),
};
/** Pigments of the makeup, linear. */
export const TINTS = {
  cheekColour: { Rose: [0.62, 0.16, 0.15], Peach: [0.75, 0.27, 0.15], Berry: [0.4, 0.05, 0.1], Terracotta: [0.48, 0.15, 0.07] },
  lipColour: { Red: [0.36, 0.03, 0.035], Wine: [0.13, 0.012, 0.022], Rose: [0.45, 0.13, 0.13], Brick: [0.27, 0.06, 0.035], Plum: [0.1, 0.018, 0.05], Black: [0.012, 0.008, 0.009] },
  shadowColour: { Umber: [0.12, 0.06, 0.045], Smoke: [0.035, 0.034, 0.038], Bronze: [0.3, 0.14, 0.05], Slate: [0.07, 0.1, 0.15], Moss: [0.09, 0.11, 0.05], Gold: [0.55, 0.36, 0.12] },
};
const AGED = new Set(["age", "sun", "wrinkles", "sagging", "greying", "lines", "melanin"]), BAKED = new Set(["seed", "mouth", "sun", "lines", "melanin", "blood", "oiliness", "pores", "age", "wrinkles", "definition", "cleft", "lidfold", "freckles", "frecklesize", "frecklestrength", "freckleAt", "moles", "sunspots", "melasma", "vitiligo", "blemishes", "bumps", "scars", "veins", "circles", "tan", "air", "wet", "sweat", "drops", "mud", "mudwet", "soot"]), // makeup's shapes are baked once, its colours are live
  TABLE = new Set(["eu", "carotene"]), SHAPE = new Set(["sculpt", "earSet", "legs", "chest", "heel", "foot", "face", "average", "build", "modes"]), LAID = new Set(["brow", "seed"]);
const copy = (v) => JSON.parse(JSON.stringify(v));
/** Hair and brows take their colour from the same two pigments. */
export function hairColour({ hairMelanin: m, hairRed: r, grey: g }) {
  // Light crosses many hairs: the darker they are, the less of their warmth is left.
  const s = 0.06 + 0.5 * Math.exp(-1.1 * m), eu = [1 - s, 1, 1 + 1.5 * s], ph = [0.3, 0.9, 1.7];
  const c = eu.map((e, i) => 0.6 * Math.exp(-m * 2.25 * (e * (1 - r) + ph[i] * r)) + [0.0024, 0.002, 0.0017][i]);
  return c.map((v, i) => v + ([0.42, 0.41, 0.4][i] - v) * g * 0.85);
}
/** Brows are a shade of the hair: -1 much lighter, 1 much darker. */
export function browColour(v) {
  const k = v.brow.shade, c = hairColour({ hairMelanin: Math.max(0.02, v.hairMelanin * (k < 0 ? 1 + 0.75 * k : 1) + (k > 0 ? 1.4 * k : 0)), hairRed: v.hairRed, grey: v.grey * 0.8 });
  return c;
}
export function irisNumbers(e, side) {
  const name = (side === "right" && e.right) || e.left, k = typeof name === "string" ? IRISES[name] : name;
  return { iris: [k.melanin, k.yellow, k.scatter, k.backing ?? 1], ring: [k.ring, k.ringWidth, e.rim * (k.backing === undefined ? 1 : 0.35), e.flecks] };
}
export function createCharacter() {
  const v = copy(DEFAULTS), dirty = { bake: true, table: true, shape: true, brows: true }, blushNow = { ...v.blushAt };
  let tween = null, now = null;
  const gaze = createGaze();
  const c = {
    values: v, dirty, costume: { ...copy(COSTUME), dust: 0.25 },
    /** The settings as they show: with her years laid over them. */
    get now() { return (now ||= aged(v)); }, look: gaze.state, gaze, blushNow,
    set(change) {
      for (const [k, x] of Object.entries(change)) {
        if (!(k in v)) throw new Error("unknown setting: " + k);
        if (x && typeof x === "object" && !Array.isArray(x)) {
          for (const q of Object.keys(x)) if (!(q in v[k])) throw new Error(`unknown setting: ${k}.${q}`);
          v[k] = { ...v[k], ...copy(x) };
          if (k === "blushAt") { tween = null; Object.assign(blushNow, v.blushAt); }
        } else v[k] = Array.isArray(x) ? x.slice() : x;
        if (BAKED.has(k) || (k === "makeup" && ("foundation" in x || "smudged" in x))) dirty.bake = true;
        if (TABLE.has(k)) dirty.table = true;
        if (SHAPE.has(k)) dirty.shape = true;
        if (LAID.has(k)) dirty.brows = true;
        if (AGED.has(k)) dirty.bake = dirty.table = dirty.shape = true;
      }
      now = null;
      return c;
    },
    /** Blood rises or falls: 0 to 1 all over or by place, over some seconds. */
    blush(to, seconds = 1.2) {
      const usual = { cheeks: 1, nose: 0.45, ears: 0.8, forehead: 0.35, chin: 0.35, neck: 0.55, chest: 0.6, hands: 0.15, joints: 0.1 };
      const want = typeof to === "number" ? Object.fromEntries(BLUSH_REGIONS.map((k) => [k, usual[k] * to])) : { ...v.blushAt, ...to };
      for (const k of Object.keys(want)) if (!(k in v.blushAt)) throw new Error("unknown place: " + k);
      Object.assign(v.blushAt, want);
      tween = { from: { ...blushNow }, t: 0, seconds: Math.max(0.001, seconds) };
      return c;
    },
    blink: gaze.blink,
    wink(side = "left") { const i = side === "left" ? 0 : 1; gaze.state.lids[i] = 1; setTimeout(() => (gaze.state.lids[i] = 0), 230); },
    step(dt) {
      if (!tween) return;
      tween.t += dt;
      // Ears and chest follow the cheeks a little later.
      const late = { cheeks: 0, nose: 0.05, forehead: 0.15, chin: 0.15, ears: 0.12, neck: 0.25, chest: 0.35, hands: 0.3, joints: 0.3 };
      let done = true;
      for (const k of BLUSH_REGIONS) { const x = Math.min(1, Math.max(0, tween.t / tween.seconds - late[k]) / 1); if (x < 1) done = false; blushNow[k] = tween.from[k] + (v.blushAt[k] - tween.from[k]) * x * x * (3 - 2 * x); }
      if (done) tween = null;
    },
    save: () => copy(v),
    load(saved) { const s = copy(DEFAULTS); for (const [k, x] of Object.entries(copy(saved))) s[k] = x && typeof x === "object" && !Array.isArray(x) ? { ...s[k], ...x } : x; for (const k of Object.keys(s)) if (!(k in v)) delete s[k]; c.set(s); dirty.bake = dirty.table = dirty.shape = dirty.brows = true; return c; },
    shapeWeights() {
      const g = c.now.ageing.sag, w = { ...v.face, "average face": v.average, build: v.build, sag: g, sculpt: v.sculpt, earSet: v.earSet, legs: v.legs, chest: v.chest, foot: v.foot, heel: c.heelNow ?? v.heel, stays: c.laced || 0 };
      w["lip fullness"] = (w["lip fullness"] || 0) - 0.55 * g; w["ear size"] = (w["ear size"] || 0) + 0.3 * g; w["eye open"] = (w["eye open"] || 0) - 0.25 * g;
      v.modes.forEach((x, i) => (w["mode " + i] = x));
      return w;
    },
  };
  return c;
}
// ---------------------------------------------------------------- people
const SABLE = [[0, 1.5655, 0.142, 0.0065, 0, -0.93, -0.18], [0.01, 1.5665, 0.139, 0.0055, -0.37, 0.47, 0.3], [0.018, 1.5635, 0.133, 0.0055, -0.12, -1.18, -1.02], [0.0265, 1.5605, 0.122, 0.0065, 1.33, -0.52, -2.92], [0, 1.5535, 0.14, 0.007, 0, -1.13, -0.06], [0.012, 1.5535, 0.136, 0.006, -0.27, -0.09, -0.23], [0.021, 1.556, 0.128, 0.006, -0.17, 1.63, 0.47], [0, 1.538, 0.135, 0.01, 0, -3.2, -0.55], [0, 1.527, 0.12, 0.011, 0, 0.53, 0.59], [0.017, 1.534, 0.123, 0.011, 0.72, 1.83, -0.67], [0.03, 1.538, 0.108, 0.012, -1.36, 1.92, -1], [0.04, 1.545, 0.088, 0.013, -2.8, 0.33, 0.49], [0.049, 1.555, 0.066, 0.014, -0.91, 1.51, 0.09], [0.056, 1.568, 0.044, 0.015, 0.01, -0.27, -0.08], [0.042, 1.565, 0.098, 0.013, 0.81, -0.12, -1.87], [0.05, 1.585, 0.085, 0.014, 2.56, -0.72, 1.42], [0.055, 1.606, 0.08, 0.013, 0.28, 0.29, -0.29], [0.03, 1.522, 0.085, 0.014, 0.45, 1.31, 0.07], [0, 1.515, 0.095, 0.014, 0, 3.37, 0.21],
  // the jaw climbs to the ear, a hollow behind it
  [0.056, 1.571, 0.030, 0.009, -3.4, 0, 0], [0.054, 1.563, 0.034, 0.009, -4.2, 0, 0], [0.052, 1.554, 0.036, 0.009, -3.8, 0, 0], [0.049, 1.544, 0.042, 0.009, -2.6, 0, 0], [0.056, 1.572, 0.054, 0.007, 1.1, 0, 0], [0.053, 1.560, 0.055, 0.007, 1.5, 0, 0], [0.050, 1.550, 0.058, 0.007, 1.2, 0, 0]];
const face = (o) => ({ ...each(FACE, 0), ...o }), modes = (...m) => Array.from({ length: MODES }, (_, i) => m[i] || 0);
export const PEOPLE = {
  Sable: {
    melanin: 0.025,
    // fitted to the picture by pipeline/facefit.py: jaw, chin, lips
    sculpt: SABLE, earSet: { low: [-6, -2.5, 11], high: [-2.5, 0, 3], lobe: 0.45 }, legs: 1.1, foot: 1.7, shoulders: 0.2, mouth: { border: 1, philtrum: 0.75, corners: 0.9 },
    oiliness: 0.5, lipMoist: 0.6, air: 16, cleft: 0.6, lidfold: 1, age: 0.32, wrinkles: 0.4, sun: 0, greying: 0, sagging: 0.3, lines: { ...each(LINES, 0), forehead: 0.13, frown: 0.17, "nose to mouth": 0.16, "crow's feet": -0.1, hands: 0.26, forearms: 0.2 }, circles: 0.04, blushAt: { ...each(BLUSH_REGIONS, 0), cheeks: 0.16, nose: 0.1, ears: 0.05 },
    brow: { density: 1.9, thickness: 7.4, hair: 0.62, stray: 0.02, brushed: 0.3 }, eyes: { left: "Dark hazel", rim: 0.5, bloodshot: 0.05, lid: 0.3 }, face: { "eye size": 0.8, "eye width": 0.8, "eye open": 0.3, "ear size": -0.75, "ear out": -0.35, "lip fullness": -0.3 },
    makeup: { cheek: 0.2, cheekColour: [0.66, 0.2, 0.17], lip: 0.85, lipShine: 0.6, lipColour: [0.25, 0.034, 0.042], shadow: 0.62, shadowColour: [0.115, 0.055, 0.038], liner: 0.62, mascara: 0.8, brow: 0.7 },
  },
  1: { seed: 21, melanin: 0.0055, eu: 0.45, blood: 0.0128, carotene: 0.2, oiliness: 0.4, age: 0.25, freckles: 0.75, hairMelanin: 0.42, hairRed: 0.85, veins: 0.7, circles: 0.35, eyes: { left: "Green", rim: 0.6, flecks: 0.4 }, average: 0.75, modes: modes(0.5, -0.6, 0.4, 0.3, -0.5, 0.2), face: face({ "nose length": -0.4, "lip fullness": 0.2 }), moles: 0.25 },
  2: { seed: 33, melanin: 0.011, eu: 0.65, blood: 0.0122, carotene: 0.25, age: 0.72, wrinkles: 0.6, freckles: 0.15, sunspots: 0.45, hairMelanin: 0.3, hairRed: 0.3, grey: 0.7, eyes: { left: "Blue", rim: 0.5, ageRing: 0.4, yellowing: 0.25 }, average: 0.8, modes: modes(-0.7, 0.5, 0.2, -0.6, 0.4, -0.3, 0.3), face: face({ "cheeks": -0.3 }), moles: 0.3 },
  3: { seed: 5, melanin: 0.024, eu: 0.82, blood: 0.0108, carotene: 0.75, oiliness: 0.5, age: 0.2, hairMelanin: 2.4, hairRed: 0.04, eyes: { left: "Deep brown", rim: 0.4 }, average: 0.85, modes: modes(0.6, 0.7, -0.6, 0.5, 0.3, 0.4, -0.3), face: face({ "nose bridge": -0.7, "face width": 0.35, "eye tilt": 0.5, "nose forward": -0.5 }), circles: 0.2 },
  4: { seed: 48, melanin: 0.037, eu: 0.85, blood: 0.0115, carotene: 0.55, oiliness: 0.62, age: 0.35, hairMelanin: 1.9, hairRed: 0.12, eyes: { left: "Hazel" }, average: 0.8, modes: modes(-0.4, -0.7, 0.6, 0.6, -0.4, -0.2, 0.5), face: face({ "nose length": 0.5, "nose forward": 0.4, "brow height": -0.2 }), moles: 0.35, circles: 0.55 },
  5: { seed: 52, melanin: 0.056, eu: 0.88, blood: 0.012, carotene: 0.5, oiliness: 0.65, age: 0.3, hairMelanin: 2.2, hairRed: 0.1, eyes: { left: "Brown" }, average: 0.85, modes: modes(0.8, -0.3, -0.7, -0.4, 0.5, 0.3, 0.2), face: face({ "lip fullness": 0.45, "nose width": 0.4, "cheeks": 0.4 }), melasma: 0.25 },
  6: { seed: 64, melanin: 0.084, eu: 0.9, blood: 0.0125, carotene: 0.45, oiliness: 0.65, age: 0.5, hairMelanin: 2.5, hairRed: 0.06, eyes: { left: "Brown", yellowing: 0.2 }, average: 0.85, modes: modes(-0.6, 0.4, 0.7, 0.3, 0.6, -0.5, -0.3), face: face({ "nose length": 0.3, "jaw width": 0.3 }), circles: 0.6, moles: 0.2 },
  7: { seed: 71, melanin: 0.125, eu: 0.9, blood: 0.0135, carotene: 0.4, oiliness: 0.7, age: 0.22, hairMelanin: 2.7, hairRed: 0.05, eyes: { left: "Amber" }, average: 0.85, modes: modes(0.3, 0.8, 0.3, -0.7, -0.4, 0.4, 0.4), face: face({ "lip fullness": 0.6, "nose width": 0.5, "nose bridge": -0.3 }), freckles: 0.35 },
  8: { seed: 83, melanin: 0.185, eu: 0.92, blood: 0.014, carotene: 0.35, oiliness: 0.72, age: 0.42, hairMelanin: 2.9, hairRed: 0.03, eyes: { left: "Deep brown", yellowing: 0.22 }, average: 0.85, modes: modes(-0.5, -0.5, -0.4, 0.6, 0.6, 0.6, 0.2), face: face({ "lip fullness": 0.55, "nose width": 0.6, "face width": 0.2 }), moles: 0.3 },
  9: { seed: 95, melanin: 0.265, eu: 0.93, blood: 0.0145, carotene: 0.3, oiliness: 0.75, age: 0.3, hairMelanin: 3, hairRed: 0.02, eyes: { left: "Deep brown", yellowing: 0.25 }, average: 0.85, modes: modes(0.7, 0.2, 0.8, 0.4, -0.6, -0.4, 0.5), face: face({ "lip fullness": 0.7, "nose width": 0.65, "cheeks": 0.5, "nose bridge": -0.4 }) },
  10: { seed: 104, melanin: 0.39, eu: 0.94, blood: 0.015, carotene: 0.3, oiliness: 0.78, age: 0.26, hairMelanin: 3.1, hairRed: 0.02, eyes: { left: "Deep brown", yellowing: 0.28 }, average: 0.85, modes: modes(0.2, 0.9, -0.5, 0.7, 0.3, -0.7, 0.6), face: face({ "lip fullness": 0.65, "nose width": 0.55, "chin length": 0.3 }) },
  Albinism: { seed: 12, melanin: 0.0008, eu: 0.5, blood: 0.0135, carotene: 0.15, oiliness: 0.45, age: 0.2, hairMelanin: 0.07, hairRed: 0.4, eyes: { left: "Albino", rim: 0.1 }, average: 0.85, modes: modes(0.4, 0.6, 0.6, -0.4, 0.3, 0.5, 0.2), face: face({ "lip fullness": 0.45, "nose width": 0.35 }), veins: 0.8, freckles: 0 },
  Vitiligo: { seed: 9, melanin: 0.16, eu: 0.91, blood: 0.0138, carotene: 0.35, oiliness: 0.68, age: 0.3, vitiligo: 0.6, hairMelanin: 2.8, hairRed: 0.04, eyes: { left: "Brown" }, average: 0.85, modes: modes(-0.3, 0.6, 0.5, 0.5, -0.5, 0.4, -0.4), face: face({ "lip fullness": 0.5, "nose width": 0.4 }) },
};
/** A whole new adult from one number. */
export function someone(seed) {
  let a = (seed * 2654435761) >>> 0 || 1;
  const r = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; },
    g = () => Math.sqrt(-2 * Math.log(1 - r() * 0.999)) * Math.cos(6.2832 * r()), some = (p, top) => (r() < p ? r() * top : 0);
  const melanin = Math.exp(Math.log(0.0055) + r() * Math.log(0.4 / 0.0055)), dark = Math.min(1, melanin / 0.12), age = 0.08 + 0.85 * r() ** 1.3,
    light = melanin < 0.02, eye = r(), names = light ? ["Blue", "Grey", "Green", "Hazel", "Brown", "Pale blue"] : melanin < 0.06 ? ["Brown", "Hazel", "Amber", "Deep brown", "Green"] : ["Deep brown", "Deep brown", "Brown", "Amber"], left = names[Math.floor(eye * names.length)];
  const red = light && r() < 0.25;
  return {
    seed, melanin, eu: red ? 0.45 : 0.72 + 0.22 * dark, blood: 0.0095 + 0.005 * r(), carotene: 0.15 + 0.6 * r() * (1 - 0.4 * dark), oiliness: 0.3 + 0.5 * r(), pores: 0.5 + 0.45 * r(), age, wrinkles: 0.35 + 0.3 * r(), definition: 0.8 + 0.4 * r(), down: 0.3 + 0.5 * r(),
    freckles: red ? 0.5 + 0.5 * r() : some(light ? 0.5 : 0.25, 0.7), frecklesize: 0.8 + 0.5 * r(), frecklestrength: 0.7 + 0.5 * r(), freckleAt: Object.fromEntries(FRECKLE_REGIONS.map((k) => [k, 0.6 + 0.4 * r()])),
    moles: some(0.6, 0.6), sunspots: some(age, age * 0.9), melasma: some(0.15, 0.7), vitiligo: some(0.02, 0.7), blemishes: some(0.3, 0.45), scars: some(0.12, 0.5), veins: 0.3 + 0.5 * r(), circles: 0.1 + 0.6 * r(), tan: 0,
    blushAt: each(BLUSH_REGIONS, 0), pallor: 0, cold: 0,
    hairMelanin: red ? 0.35 + 0.3 * r() : light ? 0.25 + 2 * r() : 1.8 + 1.3 * r(), hairRed: red ? 0.85 : 0.18 * r(), grey: age > 0.55 ? r() * (age - 0.35) * 1.4 : 0,
    eyes: { left, right: r() < 0.012 ? names[Math.floor(r() * names.length)] : null, rim: 0.25 + 0.5 * r(), flecks: some(0.3, 0.8), wedge: r() < 0.03 ? 0.6 : 0, yellowing: 0.06 + 0.2 * dark, ageRing: age > 0.7 ? r() * 0.6 : 0, bloodshot: 0.03 + 0.12 * r() },
    average: 0.85, build: 0, face: Object.fromEntries(FACE.map((k) => [k, Math.max(-1, Math.min(1, g() * 0.32))])), modes: Array.from({ length: MODES }, () => Math.max(-1.6, Math.min(1.6, g() * 0.6))),
  };
}
