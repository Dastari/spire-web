import { loadBody } from "./body.js";
import { loadBiology } from "./biology.js";
import { createCharacter, PEOPLE, FACE, TINTS, someone } from "./character.js";
import { createView } from "./view.js";
import { LIGHTS } from "./light.js";
import { LINES } from "./ageing.js";
import { IRISES } from "./eyes.js";
import { BROW, BROW_STYLES } from "./brows.js";
import { FRECKLE_REGIONS, BLUSH_REGIONS } from "./regions.js";
import { add, norm, scale, lookAt } from "./gl.js";
const $ = (id) => document.getElementById(id), canvas = $("picture");
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const spell = (s) => (s[0].toUpperCase() + s.slice(1));
const lab = {
  light: "workshop", turn: 0, power: 1, exposure: 1, view: "Face", pose: "Portrait", wear: "costume", hair: "new", compare: "Off", shader: "Full", person: "Sable", auto: true,
  place: { x: 0, y: 0, z: 0, yaw: 0 }, spin: 0, pull: null, hand: "Camera",
  camera: { yaw: 0.42, pitch: 0.02, far: 0.95, at: null }, time: 0,
};
const NITS = { street: 9, workshop: 60, studio: 260, overcast: 1800, neon: 14 };
const STANCES = { Portrait: { body: -0.42, hips: 0.34, head: 0.246, nod: -0.319, tilt: -0.041, arms: { left: [-0.133, 0.051, 0.084, 0.396], right: [-0.103, 0.071, 0.085, -1.081] }, hands: { left: [-0.355, 0.83, 0.374, -0.24], right: [-0.321, -0.431, -0.676, -0.104] }, feet: { left: [-0.04, -0.19, 0.58], right: [-0.02, 0.08, 0.12] } } };
const RELAXED = { amount: 1, swing: 0.12, middle: 0.1, lean: 0.04, out: 0.15, bend: 0.2, wrist: 0.06, turn: 0.3, curl: 1 };
STANCES.Walk = STANCES.Idle = STANCES.Still = { relax: RELAXED };
const VIEWS = { Face: [0.4, 0.01, 0.98], Eyes: [0.12, 0.02, 0.34], Shoulders: [0.42, 0.06, 1.9], Hands: [0.75, 0.22, 0.95], Body: [0.38, 0.04, 4.4], Far: [0.42, 0.14, 9] };
async function start() {
  const [body, biology] = await Promise.all([loadBody("data/body.gz"), loadBiology("data/biology.gz")]);
  const character = createCharacter(), view = await createView(canvas, body, biology, character, "game/"), { gl, light } = view;
  Object.assign(lab, { stances: STANCES, LIGHTS, character, stage: view, body, biology, gl });
  const FOV = (26 * Math.PI) / 180;
  let info = null;
  const relight = () => light.set(LIGHTS[lab.light], lab.turn, lab.power);
  relight();
  const clip = (name, t) => [name, t % view.game.rig.clips[name].length, 1];
  let blend = 0;
  function clips(dt) {
    blend += ((lab.pose === "Walk" ? 1 : 0) - blend) * Math.min(1, dt * 5 + (dt === 0 ? 1 : 0));
    RELAXED.swing = 0.12 + 0.68 * blend; RELAXED.out = lab.wear === "plain" ? 0.13 : 0.24;
    if (lab.play) return lab.play(lab.time); // any of the game's movements, for tests
    if (lab.pose === "Still") return [["Idle_Loop", 0, 1]];
    if (lab.pose === "Arms out") return [["A_TPose", 0, 1]];
    const a = clip("Idle_Loop", lab.time), b = clip("Walk_Formal_Loop", lab.time);
    a[2] = 1 - blend; b[2] = blend;
    return [a, b];
  }
  function camera(aspect) {
    const c = lab.camera, at = add(c.at || [0, 0, 1.5], c.shift || [0, 0, 0]), d = [Math.sin(c.yaw) * Math.cos(c.pitch), Math.cos(c.yaw) * Math.cos(c.pitch), Math.sin(c.pitch)], far = c.far * Math.max(1, 0.72 / aspect);
    const eye = add(at, d, far);
    if (eye[2] < 0.05) eye[2] = 0.05;
    return { eye, view: lookAt(eye, at) };
  }
  function focus() {
    const v = lab.view, m = info?.mid || [0, 0.1, 1.64], hand = body.frame("left_hand_middle_1").at;
    return v === "Eyes" ? add(m, [0, 0, -0.004]) : v === "Face" ? add(m, [0, -0.06, -0.032]) : v === "Shoulders" ? add(m, [0, -0.06, -0.14]) : v === "Hands" ? hand : [0, 0, 0.9];
  }
  /** She has weight: a hand pulls her round like a spring, let go she turns on until the floor has slowed her. */
  function turnHer(dt) {
    for (let left = Math.min(dt, 0.1); left > 1e-5; left -= 1 / 240) { const h = Math.min(left, 1 / 240); if (lab.pull !== null) lab.spin += ((lab.pull - lab.place.yaw) * 110 - lab.spin * 15) * h; else { lab.spin *= Math.exp(-1.5 * h); lab.spin -= Math.sign(lab.spin) * Math.min(Math.abs(lab.spin), 0.7 * h); } lab.spin = Math.max(-9, Math.min(9, lab.spin)); lab.place.yaw += lab.spin * h; }
  }
  /** One picture. dt: seconds since the last. */
  function frame(dt) {
    lab.time += dt;
    const W = canvas.width, H = canvas.height, two = lab.compare !== "Off", w = two ? W >> 1 : W;
    const wanted = focus(), c = lab.camera;
    c.at = c.at && dt > 0 ? add(scale(c.at, Math.exp(-dt * 7)), wanted, 1 - Math.exp(-dt * 7)) : wanted;
    const cam = lab.through && view.headMatrix() ? lab.through(view.headMatrix(), w, H) : camera(w / H);
    if (lab.path) Object.assign(lab.place, lab.path(lab.time, dt)); else if (!lab.fixed) turnHer(dt);
    character.look.turn = lab.pose === "Portrait" ? 0 : (lab.turns ?? 0); // the portrait has its own turn of the head
    info = view.step({ place: lab.place, loose: lab.loose, wear: lab.wear, level: lab.level || 0, wind: lab.wind, touch: lab.touch, stance: STANCES[lab.pose], dt, clips: clips(dt), eye: cam.eye, nits: NITS[lab.light] * lab.power });
    if (lab.blind) return; // for checks of the movement alone
    if (!c.at || dt === 0) c.at = focus();
    const { eye, view: matrix, proj, fov } = lab.through ? lab.through(view.headMatrix(), w, H) : camera(w / H), common = { near: Math.hypot(...eye.map((x, i) => x - info.mid[i])) < 2.2, hairs: lab.hairs, hollow: lab.hollow, y: 0, w, h: H, view: matrix, eye, proj, fov: fov || FOV, wear: lab.wear, level: lab.level || 0, hair: lab.hair, exposure: lab.exposure, full: lab.shader === "Full", taps: lab.taps };
    if (lab.compare === "Current") {
      view.shadows({ ...common, model: "new" }); view.draw({ ...common, x: 0, model: "new" });
      view.shadows({ ...common, model: "current" }); view.draw({ ...common, x: w, model: "current" });
    } else if (lab.compare === "Shader") {
      view.shadows({ ...common, model: "new" }); view.draw({ ...common, x: 0, model: "new", full: true }); view.draw({ ...common, x: w, model: "new", full: false });
    } else { view.shadows({ ...common, model: lab.model || "new" }); view.draw({ ...common, x: 0, model: lab.model || "new", raw: lab.raw, furnace: lab.furnace, into: lab.into }); }
  }
  function size() {
    const k = Math.min(devicePixelRatio || 1, 2), w = Math.round(innerWidth * k), h = Math.round(innerHeight * k);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }
  Object.assign(lab, { frame, relight, size, camera_: camera, goto: (name) => { lab.view = name; const [yaw, pitch, far] = VIEWS[name]; Object.assign(lab.camera, { yaw, pitch, far, shift: null }); if (!lab.auto) lab.camera.at = null; } });
  lab.wearPerson = (name) => { lab.person = name; character.load({ ...PEOPLE[name] }); };
  controls(character, relight);
  size(); lab.goto("Face"); frame(0); frame(0);
  $("status").hidden = true;
  let last = performance.now();
  const loop = (now) => { const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now; if (lab.auto) { size(); try { frame(dt); } catch (e) { lab.auto = false; $("status").textContent = "The picture stopped"; $("status").hidden = false; throw e; } } requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  lab.ready = true;
}
// ------------------------------------------------------------- controls
function controls(character, relight) {
  const stage = $("stage"), refreshers = [];
  const choice = (title, list, get, set) => {
    const buttons = list.map((n) => el("button", { type: "button", textContent: n, onclick: () => { set(n); refresh(); } }));
    refreshers.push(() => buttons.forEach((b, i) => b.setAttribute("aria-pressed", String(get() === list[i]))));
    return el("div", {}, el("h2", { textContent: title }), ...buttons);
  };
  const refresh = () => {
    refreshers.forEach((f) => f());
    $("split").hidden = lab.compare === "Off";
    const [a, b] = $("split").children, w = innerWidth; a.textContent = lab.compare === "Shader" ? "Full" : "New"; b.textContent = lab.compare === "Shader" ? "Light" : "Current"; a.style.left = w * 0.25 + "px"; b.style.left = w * 0.68 + "px";
  };
  const names = Object.fromEntries(Object.entries(LIGHTS).map(([k, l]) => [l.name, k])), wear = { Underwear: "plain", Costume: "costume", Game: "dress" }, hair = { None: "none", New: "new", Game: "game" };
  stage.append(
    choice("Light", Object.keys(names), () => LIGHTS[lab.light].name, (n) => { lab.light = names[n]; relight(); }),
    choice("View", Object.keys(VIEWS), () => lab.view, (n) => lab.goto(n)),
    choice("Pose", ["Portrait", "Idle", "Walk", "Still"], () => lab.pose, (n) => (lab.pose = n)),
    choice("Drag", ["Camera", "Her"], () => lab.hand, (n) => (lab.hand = n)),
    choice("Clothes", Object.keys(wear), () => Object.keys(wear).find((k) => wear[k] === lab.wear), (n) => (lab.wear = wear[n])),
    choice("Hair", Object.keys(hair), () => Object.keys(hair).find((k) => hair[k] === lab.hair), (n) => (lab.hair = hair[n])),
    choice("Compare", ["Off", "Current", "Shader"], () => lab.compare, (n) => (lab.compare = n)),
  );
  // ---- sliders
  const v = () => character.values, box = $("controls");
  const slide = (name, get, set, lo = 0, hi = 1, log = false, unit = "") => {
    const to = (x) => (log ? Math.log(x / lo) / Math.log(hi / lo) : (x - lo) / (hi - lo)), of = (t) => (log ? lo * (hi / lo) ** t : lo + (hi - lo) * t);
    const input = el("input", { type: "range", min: 0, max: 1, step: 0.002 }), out = el("output"), l = el("label", {}, el("span", { textContent: name }), out, input);
    const show = () => { const x = get(); out.textContent = unit ? Math.round(x) + unit : log ? (x * 100).toFixed(x < 0.1 ? 1 : 0) + " %" : lo < 0 ? (x > 0 ? "+" : "") + Math.round(x * 100) : Math.round(to(x) * 100); };
    input.oninput = () => { set(of(+input.value)); show(); };
    refreshers.push(() => { input.value = to(get()); show(); });
    return l;
  };
  const s = (name, key, lo, hi, log) => slide(name, () => v()[key], (x) => character.set({ [key]: x }), lo, hi, log),
    sub = (name, group, key, lo, hi, log) => slide(name, () => v()[group][key], (x) => character.set({ [group]: { [key]: x } }), lo, hi, log),
    look = (name, key, lo, hi) => slide(name, () => character.look[key], (x) => (character.look[key] = x), lo, hi),
    title = (t) => el("h2", { textContent: t }),
    pick = (list, get, set) => { const b = list.map((n) => el("button", { type: "button", textContent: n, onclick: () => { set(n); refresh(); } })); refreshers.push(() => b.forEach((x, i) => x.setAttribute("aria-pressed", String(get() === list[i])))); return el("div", { className: "choices" }, ...b); };
  const tint = (key) => { const names = Object.keys(TINTS[key]); return pick(names, () => names.find((n) => TINTS[key][n].join() === v().makeup[key].join()), (n) => character.set({ makeup: { [key]: TINTS[key][n] } })); };
  const pages = {
    Skin: () => [s("Melanin", "melanin", 0.0008, 0.45, true), s("Red to brown", "eu", 0.2, 1), s("Blood", "blood", 0.004, 0.025), s("Golden", "carotene", 0, 1.5), s("Oil", "oiliness"), s("Moist lips", "lipMoist"), s("Pores", "pores"), s("Down", "down"), title("Shape"), s("Form", "definition", 0, 1.8), s("Cleft chin", "cleft"), s("Lid fold", "lidfold")],
    Age: () => [slide("Age", () => 20 + 60 * v().age, (x) => character.set({ age: (x - 20) / 60 }), 20, 80, false, " years"), s("Sun", "sun"), s("Creases", "wrinkles"), s("Sagging", "sagging"), s("Greying", "greying"), title("Lines"), ...LINES.map((k) => sub(spell(k), "lines", k, -1, 1))],
    Freckles: () => [s("Amount", "freckles"), s("Size", "frecklesize", 0.6, 1.8), s("Strength", "frecklestrength", 0.2, 2), title("Where"), ...FRECKLE_REGIONS.map((r) => sub(spell(r), "freckleAt", r))],
    Blush: () => [slide("All", () => v().blushAt.cheeks, (x) => { character.blush(x, 0.4); }), el("div", { className: "choices" }, ...[["Rise", 0.9], ["Fade", 0]].map(([n, x]) => el("button", { type: "button", textContent: n, onclick: () => { character.blush(x, 2.2); refresh(); } }))), title("Where"), ...BLUSH_REGIONS.map((r) => sub(spell(r), "blushAt", r)), title("Blood"), s("Pale", "pallor"), s("Cold", "cold")],
    Marks: () => [s("Moles", "moles"), s("Age spots", "sunspots"), s("Melasma", "melasma"), s("Vitiligo", "vitiligo"), s("Blemishes", "blemishes"), s("Small bumps", "bumps"), s("Scars", "scars"), s("Veins", "veins"), s("Dark circles", "circles"), s("Tan", "tan")],
    Weather: () => [slide("Air", () => v().air, (x) => character.set({ air: x }), -10, 45, false, " °C"), s("Sweat", "sweat"), s("Water", "wet"), s("Drops", "drops"), s("Mud", "mud"), s("Mud damp", "mudwet"), s("Soot", "soot")],
    Makeup: () => [title("Cheeks"), sub("Amount", "makeup", "cheek"), tint("cheekColour"), title("Lips"), sub("Amount", "makeup", "lip"), sub("Shine", "makeup", "lipShine"), tint("lipColour"), title("Lids"), sub("Shadow", "makeup", "shadow"), sub("Shimmer", "makeup", "shimmer"), tint("shadowColour"), sub("Liner", "makeup", "liner"), sub("Mascara", "makeup", "mascara"), title("Face"), sub("Foundation", "makeup", "foundation"), sub("Powder", "makeup", "powder"), sub("Smudged", "makeup", "smudged")],
    Eyes: () => [title("Left"), pick(Object.keys(IRISES), () => v().eyes.left, (n) => character.set({ eyes: { left: n } })), title("Right"), pick(["Same", ...Object.keys(IRISES)], () => v().eyes.right || "Same", (n) => character.set({ eyes: { right: n === "Same" ? null : n } })), sub("Fibres", "eyes", "contrast"), sub("Dark rim", "eyes", "rim"), sub("Flecks", "eyes", "flecks"), sub("Two colours", "eyes", "wedge"), title("White"), sub("Bloodshot", "eyes", "bloodshot"), sub("Yellow", "eyes", "yellowing"), sub("Specks", "eyes", "specks"), sub("Age ring", "eyes", "ageRing"), sub("Tears", "eyes", "wetness"),
      title("Pupils"), look("Wide", "dilation", -1, 1), title("Look at"), pick(["You", "Lamp", "Around", "Ahead"], () => spell(character.look.follow), (n) => (character.look.follow = n.toLowerCase())), look("Head follows", "turn"), title("Lids"), slide("Left", () => character.look.lids[0], (x) => (character.look.lids[0] = x)), slide("Right", () => character.look.lids[1], (x) => (character.look.lids[1] = x)), sub("At rest", "eyes", "lid"), look("Heavy", "heavy"), look("Squint", "squint"), look("Blinks a minute", "rate", 0, 60), look("Unsteady", "wobble"), s("Lashes", "lashes")],
    Hair: () => [s("Pigment", "hairMelanin", 0, 3.2), s("Red", "hairRed"), s("Grey", "grey"), title("Shape"), sub("Volume", "hair", "volume", 0.7, 1.7), sub("Loose", "hair", "loose"), sub("Curl", "hair", "curl", 0, 2), sub("Locks", "hair", "clump"), sub("Hairs", "hair", "density", 0.3, 1.6), sub("Thickness", "hair", "thick", 0.5, 1.8), sub("Shine", "hair", "shine")],
    Brows: () => [pick(Object.keys(BROW_STYLES), () => Object.keys(BROW_STYLES).find((n) => Object.entries({ ...BROW, ...BROW_STYLES[n] }).every(([k, x]) => k === "shade" || k === "slit" || v().brow[k] === x)), (n) => character.set({ brow: { ...BROW, ...BROW_STYLES[n], shade: v().brow.shade, slit: v().brow.slit } })), s("Amount", "brows"), sub("Thickness", "brow", "thickness", 1.5, 14), sub("Hairs", "brow", "density", 0.1, 2), sub("Hair length", "brow", "hair", 0.4, 1.8), sub("Colour", "brow", "shade", -1, 1), title("Shape"), sub("Height", "brow", "height", 8, 20), sub("Arch", "brow", "arch", 0, 12), sub("Peak", "brow", "peak", 0.35, 0.85), sub("Tail", "brow", "drop", -2, 8), sub("Tilt", "brow", "tilt", -12, 12), sub("Spacing", "brow", "spacing", 0.5, 16), sub("Length", "brow", "length", 26, 58), sub("Taper", "brow", "taper", 0, 0.7), title("Hairs"), sub("Brushed up", "brow", "brushed"), sub("Stray", "brow", "stray"), sub("Uneven", "brow", "uneven"), sub("Cut", "brow", "slit"), sub("Pencil", "makeup", "brow")],
    Face: () => [...FACE.map((f) => sub(spell(f), "face", f, -1, 1)), title("Whole"), s("Average", "average", 0, 1), s("Build", "build", -1, 1)],
    Lamp: () => [slide("Turn", () => lab.turn, (x) => { lab.turn = x; relight(); }, -Math.PI, Math.PI), slide("Power", () => lab.power, (x) => { lab.power = x; relight(); }, 0.1, 2), slide("Exposure", () => lab.exposure, (x) => (lab.exposure = x), 0.3, 3)],
  };
  const tabs = $("tabs"), own = refreshers.length;
  let page = "Skin";
  const open = (n) => { page = n; refreshers.length = keep; box.replaceChildren(...pages[n]()); [...tabs.children].forEach((b) => b.setAttribute("aria-selected", String(b.textContent === n))); refresh(); };
  void own; void page;
  for (const n of Object.keys(pages)) tabs.append(el("button", { type: "button", role: "tab", textContent: n, onclick: () => open(n) }));
  // ---- people
  const people = $("people"), hex = (rgb) => "rgb(" + rgb.map((c) => Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055))).join() + ")";
  const swatches = Object.entries(PEOPLE).map(([n, p]) => { const q = { ...character.values, ...p }; const dot_ = el("i"); dot_.style.background = hex(lab.biology.look({ melanin: q.melanin, blood: q.blood, eu: q.eu, carotene: q.carotene }).rgb.map((x) => Math.min(1, Math.max(0, x)))); return el("button", { type: "button", onclick: () => { lab.wearPerson(n); refresh(); } }, dot_, n); });
  const seed = el("input", { type: "number", min: 1, max: 999999, ariaLabel: "Seed", onchange: () => { character.set({ seed: Math.max(1, Math.round(+seed.value) || 1) }); refresh(); } });
  people.append(...swatches, el("button", { type: "button", className: "plain", textContent: "Random", onclick: () => { lab.person = null; const n = 1 + Math.floor(Math.random() * 999999); character.load(someone(n)); refresh(); } }), seed);
  refreshers.push(() => { swatches.forEach((b, i) => b.setAttribute("aria-pressed", String(Object.keys(PEOPLE)[i] === lab.person))); seed.value = character.values.seed; });
  const keep = refreshers.length;
  lab.refresh = refresh; lab.open = open;
  open("Skin");
  // ---- turning and moving closer
  let held = null;
  canvas.addEventListener("pointerdown", (e) => { held = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener("pointermove", (e) => { if (!held) return; if (lab.hand === "Her") { lab.pull = (lab.pull ?? lab.place.yaw) + (held[0] - e.clientX) * 0.009; held = [e.clientX, e.clientY]; return; } const c = lab.camera; c.yaw += (e.clientX - held[0]) * 0.006; c.pitch = Math.max(-0.5, Math.min(1.2, c.pitch + (e.clientY - held[1]) * 0.005)); held = [e.clientX, e.clientY]; });
  canvas.addEventListener("pointerup", () => { held = null; lab.pull = null; });
  canvas.addEventListener("wheel", (e) => { e.preventDefault(); lab.camera.far = Math.max(0.2, Math.min(12, lab.camera.far * Math.exp(e.deltaY * 0.001))); }, { passive: false });
  addEventListener("resize", refresh);
}
window.lab = lab;
start().catch((e) => { $("status").textContent = "This needs WebGL2 with float pictures"; console.error(e); throw e; });
void norm;
