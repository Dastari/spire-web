// Her, for a game that has a picture of its own. The game keeps its camera,
// its lamps, its shadows and its walking; this puts the new body, the skin,
// the hair and the clothes on them. See README.md for how to call it.
import { settings, program, bind, ready, texture, target, SCREEN, screen } from "./gl.js";
import { loadBody } from "./body.js";
import { loadBiology } from "./biology.js";
import { createCharacter, PEOPLE } from "./character.js";
import { createView } from "./view.js";
import { skinPictures, skinPrograms } from "./bake.js";
import { clothPrograms } from "./garments.js";
import { skinVertex, skinFragment } from "./skin.js";
import { eyeVertex, eyeFragment, smallVertex, smallFragment } from "./eyes.js";
import { files } from "./files.js";
import { watch } from "./pipe.js";
import { engine } from "./cloth.js";
/** The places of the game, and what of the costume each thing is. */
const THINGS = { outfit: ["Blouse", "Waistcoat", "Bands", "Skirt", "Apron"], belt: ["Belt"], shoes: ["Boots"] };
/** How fine. maps: the skin's pictures. shade: her own shadows, in points. lamps: how many throw one. hairs, segments: strands. live: metres within which the cloth is worked out. */
export const DETAIL = {
  high: { maps: 1, shade: 2048, lamps: 3, hairs: 9000, segments: 16, live: 18, middle: 18, far: 40 },
  medium: { maps: 0.5, shade: 1024, lamps: 2, hairs: 5000, segments: 11, live: 14, middle: 14, far: 30 },
  low: { maps: 0.25, shade: 512, lamps: 1, hairs: 2400, segments: 8, live: 9, middle: 9, far: 20 },
};
/** As in the lab, for a screen that is about her. */
const WHOLE = { maps: 1, shade: 2048, lamps: 3, hairs: 15000, segments: 20, live: 99, middle: 99, far: 999, full: true };
// ---- what every material gains: its image in a wet floor, and thin hair as dots where the game smooths over time
const HEAD = `
uniform float mirrorAt; uniform sampler2D floorSeen; uniform float dots;
`;
const TAIL = `
void main(){
    float seen=1.;
    if(mirrorAt>-90.){ vec4 f=texelFetch(floorSeen,ivec2(gl_FragCoord.xy*2.),0); float up=p.z-mirrorAt; if(up<.004||f.x<=0.)discard; seen=f.x*exp(-up*(.35+3.*f.y)); if(seen<.004)discard; }
    herself_();
    if(dots>.5&&pixel.a<.995){ float g=fract(52.9829189*fract(dot(gl_FragCoord.xy+5.588238*mod(sideY.w,64.),vec2(.06711056,.00583715)))); if(pixel.a<g)discard; pixel.a=1.; }
    if(mirrorAt>-90.)pixel=vec4(pixel.rgb*seen,seen*.8); else pixel.a=1.-flesh;
}`;
const edit = (s) => (s.includes("lampDir[3]") && s.includes("out vec4 pixel") ? s.replace("void main(){", HEAD + "void herself_(){") + TAIL : s);
// ---- how much a level, polished floor shows at every point of the picture
const FLOOR = `
in vec2 uv; layout(location=0) out vec4 o; uniform sampler2D paints,normals,depths; uniform float height; uniform vec3 eye_,ahead_,side_,up_;
void main(){
    ivec2 at=ivec2(gl_FragCoord.xy); vec4 paint=texelFetch(paints,at,0); vec3 n=texelFetch(normals,at,0).xyz*2.-1.; vec2 q=uv*2.-1.;
    vec3 way=ahead_+side_*q.x+up_*q.y,p=eye_+way*(.09/max(1.0004-(texelFetch(depths,at,0).r*2.-1.),1e-6));
    if(abs(p.z-height)>.06||n.z<.6){o=vec4(0.);return;}
    float g=1.-abs(normalize(way).z); o=vec4((.06+.94*pow(g,4.))*(1.-smoothstep(.12,.62,paint.a)),paint.a,0.,1.);
}`;
// ---- the light of the air round her, from six sides, read back a few pictures later so nothing waits
const AIR = (code) => `${code}
layout(location=0) out vec4 o; uniform vec3 chest;
void main(){int i=int(gl_FragCoord.x); vec3 N=vec3(0.); N[i>>1]=(i&1)==0?1.:-1.; o=vec4(glow(chest+N*.7+vec3(0.,0.,.2))*.15+glow(chest-N*.5+vec3(0.,0.,.6))*.05+NIGHT,1.);}`;
// ---- where the city stands between her and a lamp: written into her own shadow picture of that lamp, as something close to it
const CITY = (code) => `${code}
in vec2 uv; uniform int slot; uniform vec3 at,mid,wide_,tall_;
void main(){ vec2 q=uv*2.-1.; vec3 p=mid+wide_*q.x+tall_*q.y; if(reaches(slot,p-at,.05)>.5)discard; gl_FragDepth=0.; }`;
/**
 * options: base     where character/ is, ending in "/"
 *          rig      the game's own, from loadFigure
 *          airlight the game's GLSL for the light of the air: glow(vec3), NIGHT, and CENTER which it needs
 *          lamplight the game's GLSL for what a lamp sees of the city: reaches(slot, v, bias) on "shades". Without it lamps shine through walls
 *          detail   "high", "medium", "low", or an object like those above
 *          lean     1 where there is little memory for pictures
 *          soon     true where the complete programs will be wanted straight away: they are then built beside the others
 *          person   who, a name in PEOPLE
 */
const UNIT = 13, OWN = 19; // the texture units she uses: 13 to 31. The game keeps 0 to 12.
/** Starts the programs that take longest, before anything of her is loaded, so that they are built while it comes.
 * The same gl, soon and person as for createHeroine, and it may be left out.
 * touch(gl, program): what to do with the one that fills four pictures, see touch() in the renderer of the game.
 */
export function begin(gl, { soon = false, person = "Sable", touch = null } = {}) {
  const c = createCharacter(), old = { ...settings }; c.load({ ...PEOPLE[person] });
  Object.assign(settings, { light: true, soon, early: true, later: [], edit });
  for (const [v, f] of skinPrograms(c.now)) program(gl, v, f);
  for (const [v, f] of [[skinVertex, skinFragment], [eyeVertex, eyeFragment], [smallVertex, smallFragment], ...clothPrograms()]) for (const d of soon ? ["#define FULL\n", ""] : [""]) { const u = program(gl, v, f, d); if (touch && d && f === skinFragment) touch(gl, u.program); }
  for (const k of ["light", "soon", "early", "later", "edit"]) settings[k] = old[k];
}
export async function createHeroine(gl, { base = "character/", load, rig, airlight, lamplight, detail = "medium", lean = 0, soon = false, person = "Sable", report }) {
  if (gl.isContextLost()) throw new Error("the picture is lost");
  if (!gl.getExtension("EXT_color_buffer_float")) throw new Error("no float pictures");
  gl.getExtension("OES_texture_float_linear"); if (load) files.load = load;
  const street = typeof detail === "string" ? DETAIL[detail] : { ...DETAIL.medium, ...detail }, character = createCharacter();
  character.load({ ...PEOPLE[person] }); character.look.turn = 0; character.look.widest = 4.6; // the game turns her head. Pupils as wide as the dark would have them hide her eyes
  const [body, biology] = await Promise.all([loadBody(base + "data/body.gz"), loadBiology(base + "data/biology.gz")]);
  let D = street;
  // While she loads the game goes on drawing. Before every wait the pipe is put
  // back as it was, and taken up again after it.
  const pipe = watch(gl, UNIT, OWN);
  let kept = pipe.keep(), clock = performance.now(), long = []; const later = [];
  const pause = async (p) => { settings.probe?.(); long.push(Math.round(performance.now() - clock)); pipe.back(kept); try { return await p; } finally { if (gl.isContextLost()) throw new Error("the picture is lost"); kept = pipe.keep(); clock = performance.now(); } };
  /** Work that takes longer than a picture may: the game goes on in every breath. */
  async function aside(how, work) {
    const old = { ...settings }; long = []; kept = pipe.keep(); clock = performance.now();
    // How long one piece may take: more where the game itself is slow, or she would never be done.
    let began = clock, share = 8;
    const breath = async () => { const t = performance.now(); await pause(new Promise((r) => requestAnimationFrame(() => r()))); began = performance.now(); share = Math.min(30, Math.max(8, (began - t) * 0.7)); };
    Object.assign(settings, { pause, breath, easy: async () => { if (performance.now() - began > share) await breath(); } }, how);
    try { return await work(); } finally { pipe.back(kept); long.push(Math.round(performance.now() - clock)); report?.({ slices: long }); for (const k of ["light", "soon", "later", "edit", "pause", "breath", "easy"]) settings[k] = old[k]; }
  }
  const extra = { mirrorAt: -99, dots: 1, floor: null, stock: 1, eyeLight: 0.38 }, blackout = texture(gl, gl.RGBA8, 1, 1);
  const dress = (u) => { if (u.mirrorAt) gl.uniform1f(u.mirrorAt, extra.mirrorAt); if (u.dots) gl.uniform1f(u.dots, extra.dots); if (u.stock) gl.uniform1f(u.stock, extra.stock); if (u.eyeLight) gl.uniform1f(u.eyeLight, extra.eyeLight); bind(gl, u, "floorSeen", extra.floor || blackout); };
  let floorP, overP, airP, cityP, view;
  Object.assign(settings, { unit: UNIT, trust: true, lean }); // whether a frame buffer is whole is never asked: the answer waits for all that the card still has to do
  await aside({ light: true, soon, later, edit }, async () => {
    const pictures = await skinPictures(gl, body);
    floorP = program(gl, SCREEN, FLOOR); overP = program(gl, SCREEN, "in vec2 uv; layout(location=0) out vec4 o; uniform sampler2D seen; void main(){o=texture(seen,uv); if(o.a<=0.)discard;}"); airP = airlight ? program(gl, SCREEN, AIR(airlight)) : null; cityP = lamplight ? program(gl, SCREEN, CITY(lamplight)) : null;
    view = await createView(gl, body, biology, character, "", { rig, maps: D.maps, shade: D.shade, base, dress, pictures });
    await ready(gl); await view.paint(); view.bake.rest();
  });
  kept = pipe.keep();
  const { light, garments } = view, L = light.state, costume = character.costume, worn = { outfit: true, belt: true, shoes: true };
  // ---- the light of the air
  const six = texture(gl, gl.RGBA32F, 6, 1, { min: gl.NEAREST, mag: gl.NEAREST }), sixF = target(gl, [six]), store = gl.createBuffer(), got = new Float32Array(24), air = new Float32Array(27);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, store); gl.bufferData(gl.PIXEL_PACK_BUFFER, 96, gl.STREAM_READ); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  let fence = null, since = 1, known = false;
  /** E: light on a wall that faces each way, in the order +x -x +y -y +z -z. */
  function surround(E, ease = 1) {
    for (let c = 0; c < 3; c++) {
      const e = (i) => E[i * 4 + c] * 1.136, X = (e(0) + e(1)) / 2, Y = (e(2) + e(3)) / 2, Z = (e(4) + e(5)) / 2, all = (X + Y + Z) / 3, to = [all, (e(2) - e(3)) / 2, (e(4) - e(5)) / 2, (e(0) - e(1)) / 2, 0, 0, (Z - all) / 2, 0, (X - Y) / 2];
      for (let k = 0; k < 9; k++) air[k * 3 + c] += (to[k] - air[k * 3 + c]) * (known ? ease : 1);
    }
    known = true;
  }
  function breathe(fluence, at, dt) {
    since += dt;
    if (fence) {
      const s = gl.clientWaitSync(fence, 0, 0); if (s !== gl.ALREADY_SIGNALED && s !== gl.CONDITION_SATISFIED) return;
      gl.deleteSync(fence); fence = null; gl.bindBuffer(gl.PIXEL_PACK_BUFFER, store); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, got); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); if (got.every(isFinite)) surround(got, Math.min(1, since * 4)); since = 0;
    }
    if (!airP || !fluence || (known && since < 0.4)) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, sixF); gl.viewport(0, 0, 6, 1); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST);
    gl.useProgram(airP.program); bind(gl, airP, "fluence", fluence, gl.TEXTURE_3D); gl.uniform3fv(airP.chest, at); screen(gl);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, store); gl.readPixels(0, 0, 6, 1, gl.RGBA, gl.FLOAT, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
  }
  // ---- the lamps: the strongest as beams with her own shadow, what is left as light from that side
  const seen = new Map(), beams = [];
  function lamps(at, hue, feet, open, dt) {
    const all = []; beams.length = 0; const now = new Set(); L.sh.set(air); L.hue.fill(0); L.dirs = [];
    for (let i = 0; i * 4 < at.length; i++) {
      const reach = at[i * 4 + 3]; if (!(reach > 0)) continue;
      const d = [at[i * 4] - feet[0], at[i * 4 + 1] - feet[1], at[i * 4 + 2] - feet[2] - 1.15], d2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2, l = Math.sqrt(d2) || 1, k = Math.max(0, 1 - d2 / (reach * reach)) ** 2 / (d2 + 0.35), h = [0, 1, 2].map((c) => hue[i * 4 + c] * k), p = h[0] * 0.25 + h[1] * 0.6 + h[2] * 0.15;
      if (!(p > 1e-5)) continue;
      const key = [0, 1, 2].map((c) => at[i * 4 + c].toFixed(1)).join(), was = seen.get(key), free = open?.[i] ?? 1, v = was === undefined ? free : was + (free - was) * Math.min(1, dt * 6); seen.set(key, v); now.add(key);
      all.push({ d: d.map((v) => v / l), h, p: p * Math.max(0.02, v), l, v, code: hue[i * 4 + 3], at: [at[i * 4] - feet[0], at[i * 4 + 1] - feet[1], at[i * 4 + 2] - feet[2]] });
    }
    for (const k of seen.keys()) if (!now.has(k)) seen.delete(k);
    all.sort((a, b) => b.p - a.p);
    const next = all[D.lamps]?.p || 0; L.count = Math.min(D.lamps, all.length);
    all.forEach((q, i) => {
      const own = i < D.lamps ? 1 - next / q.p : 0; // so that nothing jumps when two change places
      if (i < D.lamps) { beams.push(q); L.dirs.push(q.d); L.dir.set(q.d, i * 3); L.hue.set(q.h.map((v) => v * own), i * 3); L.soft[i] = 0.0045; L.size[i] = Math.min(0.2, 0.12 / q.l); }
      for (let c = 0; c < 3; c++) { const v = q.h[c] * (1 - own) * q.v; L.sh[c] += v * 0.25; L.sh[3 + c] += v * 0.5 * q.d[1]; L.sh[6 + c] += v * 0.5 * q.d[2]; L.sh[9 + c] += v * 0.5 * q.d[0]; }
    });
    L.mean = [L.sh[0], L.sh[1], L.sh[2]];
  }
  function city(shades) {
    if (!cityP || !shades) return; gl.disable(gl.CULL_FACE); gl.depthFunc(gl.ALWAYS); let on = false;
    beams.forEach((q, i) => {
      if (!(q.code >= 0 && q.code % 1 > 0.5)) return; if (!on) { gl.useProgram(cityP.program); bind(gl, cityP, "shades", shades, gl.TEXTURE_2D_ARRAY); on = true; }
      gl.uniform1i(cityP.slot, Math.floor(q.code)); gl.uniform3fv(cityP.at, q.at);
      for (let k = 0; k < (near ? 2 : 1); k++) {
        const m = L.clip.subarray((i * 2 + k) * 16, (i * 2 + k) * 16 + 16), a = [m[0], m[4], m[8]], b = [m[1], m[5], m[9]], c = [m[2], m[6], m[10]], n = (v) => v[0] ** 2 + v[1] ** 2 + v[2] ** 2, A = n(a), B = n(b), Z = n(c); // three ways at right angles
        const hub = k ? view.brow() : [0, 0, 0.95], z = c[0] * hub[0] + c[1] * hub[1] + c[2] * hub[2]; // the plane through her middle
        gl.uniform3fv(cityP.mid, [0, 1, 2].map((j) => (-m[12] * a[j]) / A - (m[13] * b[j]) / B + (z * c[j]) / Z)); gl.uniform3fv(cityP.wide_, a.map((v) => v / A)); gl.uniform3fv(cityP.tall_, b.map((v) => v / B));
        gl.bindFramebuffer(gl.FRAMEBUFFER, light.shadeF[i * 2 + k]); gl.viewport(0, 0, light.size, light.size); screen(gl);
      }
    });
    gl.depthFunc(gl.LEQUAL);
  }
  // ---- state of the pipe: the game keeps its own
  const slate = pipe.blank(), safe = (f) => (...a) => { pipe.keep(slate); try { return f(...a); } finally { pipe.back(slate); } }; // these calls never lie within each other
  let feet = [0, 0, 0], level = 0, near = true, far = 4;
  const wrist = Object.fromEntries([["left", "_l"], ["right", "_r"]].map(([side, t]) => [side, { j: rig.id["hand" + t], at: [0, 0, 0], turn: new Array(9).fill(0) }]));
  /** Where her hands are now, while the skeleton still has all that a step adds to it. */
  function hold(yaw) {
    const c = Math.cos(yaw), s = Math.sin(yaw), w = rig.world, out = (x, y) => [c * x + s * y, c * y - s * x];
    for (const side in wrist) { const h = wrist[side], p = view.body.frame(side + "_hand").at, q = out(p[0], p[1]); h.at = [feet[0] + q[0], feet[1] + q[1], feet[2] + p[2]];
      for (let k = 0; k < 3; k++) { const a = h.j * 12 + k, v = out(w[a], w[a + 4]); h.turn[k] = v[0]; h.turn[3 + k] = v[1]; h.turn[6 + k] = w[a + 8]; } }
  }
  const keepW = new Float32Array(rig.world.length), keepB = new Float32Array(rig.bones.length), relax = { amount: { left: 1, right: 1 }, swing: 0.8, middle: 0.1, lean: 0.04, out: 0.24, bend: 0.2, wrist: 0.06, turn: 0.3, curl: 1 };
  const flags = (o = {}) => ({ x: 0, y: 0, w: 1, h: 1, fov: 1, model: "new", wear: "costume", hair: "new", near, coarse: !near, level, thin: 1, forward: true, full: false, exposure: 1, hairs: Math.round(D.hairs * (level ? 0.5 : 1)), ...o });
  // ---- changing clothes, one piece of the work a picture: off at once, then the body takes its shape, the clothes theirs, and what is new is there
  const wants = () => `${worn.shoes},${worn.outfit || worn.belt}`; // what of it the body takes part in: her heels, and being laced
  let change = -1, stepped = false, cutTo = wants();
  const show = (what) => { for (const [k, on] of Object.entries(what)) for (const p of THINGS[k]) costume.on[p] = on; };
  const has = () => Object.fromEntries(Object.keys(THINGS).map((k) => [k, costume.on[THINGS[k][0]]]));
  function dressing() {
    if (change < 0) return; const now = has();
    if (change === 0) show(Object.fromEntries(Object.keys(THINGS).map((k) => [k, now[k] && worn[k]])));
    if (change === 1) view.shapeFor(worn.shoes, worn.outfit || worn.belt); // the body
    if (change === 2) view.fitted(); // the clothes, cut to it
    if (change === 3) { if (worn.outfit && !now.outfit) garments.cloth.again(); show(worn); change = -1; cutTo = wants(); return; }
    change++;
  }
  let full = null, made = null, wanted = "street", hung = null;
  const her = {
    character, view, light, worn, get level() { return level; }, get pictureOfHer() { return last; }, get detailNow() { return D === street ? "street" : "full"; },
    /** Only the programs of the full level. For behind a title, where nobody sees that the picture waits for them. */
    programs() {
      return (made ||= aside({ light: false, later: null, edit: null }, async () => { for (const make of later.splice(0)) { make(); await settings.easy(); } await ready(gl); }));
    },
    /** Draws her with the programs of the full level, and the street's pictures. For a picture or two behind a title:
     * many drivers finish a program only when it first draws, and that can take seconds. */
    rehearse(on) { if (wanted === "full" || later.length) return; D = on ? WHOLE : street; if (!on) view.release(); },
    /** Makes the full level ready while the game goes on. Ask early; asked again it gives the same promise. */
    prepare() {
      return (full ||= Promise.resolve(made).then(() => aside({ light: false, later: null, edit: null }, async () => {
        for (const make of later.splice(0)) { make(); await settings.breath(); }
        await ready(gl); await settings.breath(); light.resize(WHOLE.shade); await settings.breath(); await view.refine(WHOLE.maps);
      })).catch((e) => { full = null; throw e; }));
    },
    /** "full" for a screen that is about her, "street" for the game. The promise tells when it is so; until then she is as she was. */
    async detail(to) { wanted = to; if (to === "full") { await her.prepare(); if (wanted === "full") D = WHOLE; } else { D = street; view.release(); } },
    /** What she has on, any mix: { outfit, belt, shoes }. What is left out stays as it is. The undergarments always stay on. */
    wear(what) {
      for (const [k, on] of Object.entries(what)) { if (!(k in THINGS)) throw new Error("no such thing: " + k); worn[k] = !!on; }
      // What only lies over the rest, a belt, needs no new cut: the cloth beneath gives way by itself, see layers.js.
      if (!stepped) { show(worn); cutTo = wants(); } else if (change >= 0 || cutTo !== wants()) change = 0; else { if (worn.outfit && !has().outfit) garments.cloth.again(); show(worn); }
      return { ...worn };
    },
    /** One step of time, after walker.update. figure: { x, y, z, yaw }.
     * o: { eye: the camera in the world, far: metres to it, calm: 1 while her arms may hang (0 to 1, or { left, right }), held: 1 for an arm that holds something, likewise: its hand keeps the turn the game gave it, walk: how much she walks, nits, wind: [x, y] metres a second squared, loose } */
    step(dt, figure, o = {}) {
      feet = [figure.x, figure.y, figure.z]; far = o.far ?? (o.eye ? Math.hypot(o.eye[0] - feet[0], o.eye[1] - feet[1], o.eye[2] - feet[2] - 1) : 4);
      // A little slack, so that it does not go to and fro.
      const edge = [0, D.middle, D.far]; while (level < 2 && far > edge[level + 1] * 1.06) level++; while (level > 0 && far < edge[level] * 0.94) level--; near = far < 7;
      dressing(); stepped = true;
      const calm = o.calm ?? 1; relax.amount = typeof calm === "number" ? { left: calm, right: calm } : calm; relax.held = typeof o.held === "number" ? { left: o.held, right: o.held } : o.held; relax.swing = 0.12 + 0.68 * (o.walk ?? 1); relax.out = worn.outfit ? 0.24 : 0.13;
      keepW.set(rig.world); keepB.set(rig.bones);
      view.step({ dt, place: figure, rig, wear: "costume", level, stance: { relax }, eye: o.eye, far: o.far, fine: !!D.full, nits: o.nits ?? 9, wind: o.wind, loose: o.loose, coarse: !near, settle: 14, dressed: change >= 0 });
      hold(figure.yaw); rig.world.set(keepW); rig.bones.set(keepB);
    },
    /** Her wrists after the last step, in the world: { left, right }, each { at: [x, y, z], turn: 9 numbers, row by row }.
     * turn has the axes of hand_l and hand_r in rig.world, so a point q of that joint is at + turn * q. */
    wrists() { const one = (h) => ({ at: h.at.slice(), turn: h.turn.slice() }); return { left: one(wrist.left), right: one(wrist.right) }; },
    /** What lights her. o: { lamps: herLamp, hues: herHue (4 numbers each, as the game keeps them), open: for each lamp 1 if her chest sees it, else 0 (for the weaker ones), shades: its pictures of what the lamps see (the fourth number of a hue says which, as in the game), around: its cube of the surroundings, fluence: its light of the air, or sides: 24 numbers, dt } Draws her own shadows. */
    lit(o) {
      if (o.sides) surround(o.sides); else breathe(o.fluence, [feet[0], feet[1], feet[2] + 1.1], o.dt ?? 0.016);
      lamps(o.lamps, o.hues, feet, o.open, o.dt ?? 0.016); if (o.around) L.around = o.around;
      const hips = view.stand && character ? view.hips() : [0, 0, 0.95]; light.aim([hips[0], hips[1], hips[2] - 0.05], view.brow(), !near);
      view.shadows(flags()); city(o.shades);
    },
    /** Her outline alone into the depth buffer that is bound, through a matrix of the game's. */
    mask(matrix) { const m = Float32Array.from(matrix); for (let r = 0; r < 4; r++) m[12 + r] += m[r] * feet[0] + m[4 + r] * feet[1] + m[8 + r] * feet[2]; gl.disable(gl.CULL_FACE); view.outline(m, flags()); },
    /** Into the frame buffer that is bound. o: { block: the 44 numbers of the game's View, mirror: height of a wet floor or nothing,
     * floor: { paints, normals, depths, w, h } for that, dots: false when the picture has several samples a point,
     * own: true for a camera between her eyes: no head, no neck above the collar, no hair. Her image in the floor stays whole } */
    draw(o) {
      const b = Float32Array.from(o.block), m = b.subarray(0, 16), wet = o.mirror !== undefined && o.mirror !== null && o.mirror > -90, z = wet ? 2 * o.mirror - feet[2] : feet[2];
      if (wet && b[19] > 0) return;
      for (let r = 0; r < 4; r++) { m[12 + r] += m[r] * feet[0] + m[4 + r] * feet[1] + m[8 + r] * z; if (wet) m[8 + r] = -m[8 + r]; }
      if (b[19] > 0) { for (let c = 0; c < 3; c++) b[16 + c] = (c === 2 ? 1 : 0) - b[20 + c] * 1000; b[23] /= 1000; b[19] = 0; } // from above, without perspective: a lens far away
      else { b[16] -= feet[0]; b[17] -= feet[1]; b[18] = wet ? 2 * o.mirror - b[18] - feet[2] : b[18] - feet[2]; }
      const into = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING), box = [0, 0, b[32], b[33]];
      if (wet) { b[32] = Math.ceil(b[32] / 2); b[33] = Math.ceil(b[33] / 2); b[34] = 1 / b[32]; b[35] = 1 / b[33]; b[23] *= 2; }
      extra.mirrorAt = wet ? o.mirror - feet[2] : -99; extra.dots = o.dots === false ? 0 : 1; extra.floor = wet ? polished(o) : null;
      if (wet) { gl.bindFramebuffer(gl.FRAMEBUFFER, half.f); gl.viewport(0, 0, b[32], b[33]); gl.colorMask(true, true, true, true); gl.depthMask(true); gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]); gl.clearBufferfv(gl.DEPTH, 0, [1]); }
      if (D.full && !wet && far < 14) { whole(b, m, into, !!o.own); return; }
      view.draw(flags({ own: !!o.own && !wet, thin: wet ? 1 : 0, block: b, w: b[32], h: b[33], near: near && !wet, hairs: Math.round(flags().hairs * (wet ? 0.35 : 1)), segments: D.segments }));
      if (wet) { gl.bindFramebuffer(gl.FRAMEBUFFER, into); gl.viewport(...box); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.useProgram(overP.program); bind(gl, overP, "seen", half.t); screen(gl); }
    },
    /** Air in degrees (sweat, flush, pallor), how wet she is, and sweat of her own from running, both 0 to 1. The skin is drawn afresh, so not every picture. */
    weather({ air: a, wet, sweat }) { const v = {}; if (sweat !== undefined && Math.abs(sweat - character.values.sweat) >= 0.1) v.sweat = sweat; if (a !== undefined && Math.abs(a - character.values.air) >= 1) v.air = a; if (wet !== undefined && Math.abs(wet - character.values.wet) >= 0.12) v.wet = wet; if (Object.keys(v).length) character.set(v); },
    /** Her clothes with nobody in them, for a picture of their own: see hung() in view.js. Made when first asked for. */
    empty() {
      return (hung ||= engine().then((E) => {
        const h = safe(() => view.hung(E))(), draw = h.draw;
        h.draw = (o) => { extra.mirrorAt = -99; extra.dots = 0; extra.floor = null; draw(o); };
        for (const k of ["place", "mask", "draw"]) h[k] = safe(h[k]);
        return h;
      }));
    },
    /** Where her eyes go: "you" (the camera), "ahead", "around", or a point in the world. */
    look(at) { if (Array.isArray(at)) { character.look.follow = "point"; character.look.point = at; } else character.look.follow = at; },
  };
  // ---- the full picture of her: with four samples a point in a picture of her own, the light spreads under the skin, then it is laid over the game's
  let bw = 0, bh = 0, last = null;
  function whole(b, m, into, own) {
    const W = b[32], H = b[33]; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    const reach = (k) => { const p = view.body.frame(k).at; return Math.hypot(p[0], p[1]) + 0.24; }, wide = Math.max(worn.outfit ? 0.6 : 0.36, reach("left_hand"), reach("right_hand")), tall = Math.max(1.95, view.body.frame("left_hand").at[2] + 0.25, view.body.frame("right_hand").at[2] + 0.25); // a drum round all of her
    for (let i = 0; i < 24; i++) { const x = Math.cos((i * Math.PI) / 6) * wide, y = Math.sin((i * Math.PI) / 6) * wide, z = i < 12 ? tall : -0.06, w = m[3] * x + m[7] * y + m[11] * z + m[15]; if (w < 0.1) { x0 = y0 = 0; x1 = W; y1 = H; break; } const px = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5) * W, py = ((m[1] * x + m[5] * y + m[9] * z + m[13]) / w * 0.5 + 0.5) * H; x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py); }
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(W, Math.ceil(x1)); y1 = Math.min(H, Math.ceil(y1)); if (x1 <= x0 || y1 <= y0) return;
    const up = (v, most) => Math.min(most, Math.ceil(v / 128) * 128), w0 = up(x1 - x0, W), h0 = up(y1 - y0, H);
    if (w0 > bw || h0 > bh || bw > W || bh > H || w0 * h0 < bw * bh * 0.4) { bw = w0; bh = h0; } // the same size as long as it will do
    const w = bw, h = bh, x = Math.round(Math.min(Math.max(0, (x0 + x1 - w) / 2), W - w)), y = Math.round(Math.min(Math.max(0, (y0 + y1 - h) / 2), H - h)), sx = W / w, sy = H / h, tx = (W - 2 * x - w) / w, ty = (H - 2 * y - h) / h;
    for (let c = 0; c < 4; c++) { m[c * 4] = m[c * 4] * sx + m[c * 4 + 3] * tx; m[c * 4 + 1] = m[c * 4 + 1] * sy + m[c * 4 + 3] * ty; }
    const deepAt = (d) => { const p = [b[20] * d, b[21] * d, 1 + b[22] * d], f = (r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]; return (f(2) / f(3)) * 0.5 + 0.5; };
    b.set([w, h, 1 / w, 1 / h], 32); last = [w, h, w * h > 5.2e6 ? 2 : view.samples];
    view.draw(flags({ forward: false, full: true, own, over: true, into, thin: 0, block: b, x, y, w, h, focal: 1 / b[23], middle: deepAt(0), beyond: deepAt(0.95), samples: w * h > 5.2e6 ? Math.min(2, view.samples) : view.samples, segments: D.segments }));
  }
  for (const k of ["step", "lit", "mask", "draw", "release"].filter((k) => her[k])) her[k] = safe(her[k]);
  pipe.back(kept);
  let half = null, mirrorT = null, mirrorF = null, mw = 0, mh = 0;
  function polished(o) {
    const f = o.floor, b = o.block; if (mw !== f.w || mh !== f.h) { if (mirrorT) { gl.deleteTexture(mirrorT); gl.deleteFramebuffer(mirrorF); } mw = f.w; mh = f.h; mirrorT = texture(gl, gl.RGBA8, mw, mh, { min: gl.NEAREST, mag: gl.NEAREST }); mirrorF = target(gl, [mirrorT]);
      if (half) { gl.deleteTexture(half.t); gl.deleteTexture(half.z); gl.deleteFramebuffer(half.f); } const hw = Math.ceil(mw / 2), hh = Math.ceil(mh / 2), t = texture(gl, gl.RGBA16F, hw, hh), z = texture(gl, gl.DEPTH_COMPONENT24, hw, hh, { min: gl.NEAREST, mag: gl.NEAREST }); half = { t, z, f: target(gl, [t], z) }; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, mirrorF); gl.viewport(0, 0, mw, mh); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.useProgram(floorP.program);
    for (const k of ["paints", "normals", "depths"]) bind(gl, floorP, k, f[k]); gl.uniform1f(floorP.height, o.mirror); gl.uniform3f(floorP.eye_, b[16], b[17], b[18]); gl.uniform3f(floorP.ahead_, b[20], b[21], b[22]); gl.uniform3f(floorP.side_, b[24], b[25], b[26]); gl.uniform3f(floorP.up_, b[28], b[29], b[30]); screen(gl);
    return mirrorT;
  }
  return her;
}
