// Draws the character. Full: light is kept apart from colour, spread under the
// skin on the screen, then put together. Light: one pass, light wraps round
// curves by a table.
import { settings, program, bind, texture, target, SCREEN, screen, sub, add, scale, norm, cross, dot, multiply, lookAt, perspective } from "./gl.js";
import * as S from "./skin.js";
import * as E from "./eyes.js";
import { plainVertex, plainFragment, loadGame } from "./wardrobe.js";
import { createLight } from "./light.js";
import { createBake, skinPictures } from "./bake.js";
import { SIZE } from "./biology.js";
import { BLUSH_REGIONS } from "./regions.js";
import { hairColour, browColour, irisNumbers } from "./character.js";
import { createHair } from "./hair.js";
import { createBrows } from "./brows.js";
import { toenails } from "./feet.js";
import { climate } from "./climate.js";
import { createMotion } from "./motion.js";
import { createGarments } from "./garments.js";
/** Where warm air brings blood to the skin first. */
const WARMS = { cheeks: 1, nose: 0.6, ears: 0.9, forehead: 0.35, chin: 0.4, neck: 0.5, chest: 0.5, hands: 0.3, joints: 0.1 };
/** options: { rig: the game's own, then nothing of the old figure is loaded; maps: how fine the skin's pictures are, 1, .5 or .25; shade: size of the shadow pictures; base: where data/ and garments/ are } */
export async function createView(canvas, body, biology, character, gameBase, options = {}) {
  const base = options.base || "", gl = !canvas.getContext ? canvas : canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance", preserveDrawingBuffer: false });
  if (!gl) throw new Error("WebGL2 is missing");
  gl.getExtension("EXT_color_buffer_float"); gl.getExtension("OES_texture_float_linear");
  const timer = gl.getExtension("EXT_disjoint_timer_query_webgl2");
  const pictures_ = options.pictures || (await skinPictures(gl, body)), light = createLight(gl, options.shade), game = options.rig ? { rig: options.rig, programs: {}, triangles: {}, update() {}, fit() {}, draw() {} } : await loadGame(gl, gameBase);
  // The table of her colours takes a third of a second: worked out while the card still builds the programs.
  const mixing = async () => { if (!options.rig) return null; character.step(0); const v = { ...character.now }, w = biology.mixing(v); for (;;) { const s = w.next(); if (s.done) return { v, t: s.value }; await settings.easy(); } };
  const FULL = "#define FULL\n", MASK = "#define MASK\n", nothing = "void main(){}",
    both = (v, f) => ({ full: program(gl, v, f, FULL), light: program(gl, v, f) }),
    // a breath after every program that takes long to build, or the game would wait for all of them at once
    skinP = both(S.skinVertex, S.skinFragment), b1 = await settings.breath(), eyeP = both(E.eyeVertex, E.eyeFragment), b2 = await settings.breath(), smallP = both(E.smallVertex, E.smallFragment),
    skinM = program(gl, S.skinVertex, `in vec3 home; uniform vec3 cutA,cutB; uniform float cut; void main(){vec3 q=vec3(abs(home.x),home.yz); if(dot(q-cutA,cutB-cutA)/dot(cutB-cutA,cutB-cutA)<cut)discard;}`, MASK),
    finish = both(SCREEN, S.finish), hair = await createHair(gl, base + "data/hair.gz"), brows = createBrows(gl, body), garments = await createGarments(gl, body, base + "data/apothecary.gz", base + "garments/filigree.svg"), mixed = await mixing(), bake = await createBake(gl, body, options.maps ?? 1, pictures_, character.now); // waits for every program
  await settings.easy(); await garments.start(!options.rig); await settings.breath();
  if (!options.rig) bake.everybody(); // the lab can turn her into anybody
  // ---- buffers
  const vao = gl.createVertexArray(), buffers = {};
  gl.bindVertexArray(vao);
  const feed = (name, at, data, n, kind, unit, use, whole) => {
    const b = (buffers[name] = gl.createBuffer());
    gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, use); gl.enableVertexAttribArray(at);
    whole ? gl.vertexAttribIPointer(at, n, kind, 0, 0) : gl.vertexAttribPointer(at, n, kind, unit, 0, 0);
  };
  feed("position", 0, body.position, 3, gl.FLOAT, false, gl.DYNAMIC_DRAW); feed("normal", 1, body.normal, 3, gl.FLOAT, false, gl.DYNAMIC_DRAW);
  feed("uv", 2, body.uv, 2, gl.UNSIGNED_SHORT, true, gl.STATIC_DRAW); feed("bone", 3, body.bone, 4, gl.UNSIGNED_BYTE, false, gl.STATIC_DRAW, true); feed("weight", 4, body.weight, 4, gl.UNSIGNED_BYTE, true, gl.STATIC_DRAW);
  feed("rest", 5, body.base, 3, gl.FLOAT, false, gl.STATIC_DRAW); feed("restN", 6, body.baseNormal, 3, gl.FLOAT, false, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, body.index, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  // The flesh in the inner corners of the eyes: two small balls.
  const flesh = { vao: gl.createVertexArray(), at: gl.createBuffer(), way: gl.createBuffer(), data: null, count: 0 };
  { const dirs = [], tris = [], R = 8, C_ = 12; for (let r = 0; r <= R; r++) for (let c = 0; c <= C_; c++) { const a = (r / R) * Math.PI, b = (c / C_) * 2 * Math.PI; dirs.push([Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)]); }
    for (let r = 0; r < R; r++) for (let c = 0; c < C_; c++) { const i = r * (C_ + 1) + c; tris.push(i, i + 1, i + C_ + 1, i + 1, i + C_ + 2, i + C_ + 1); }
    const n = dirs.length; flesh.dirs = dirs; flesh.count = tris.length * 4; flesh.data = new Float32Array(n * 12);
    gl.bindVertexArray(flesh.vao); gl.bindBuffer(gl.ARRAY_BUFFER, flesh.at); gl.bufferData(gl.ARRAY_BUFFER, n * 48, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, flesh.way); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([...dirs, ...dirs, ...dirs, ...dirs].flat()), gl.STATIC_DRAW); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 3].flatMap((k) => tris.map((i) => i + n * k))), gl.STATIC_DRAW); gl.bindVertexArray(null); }
  function placeFlesh() {
    const n = flesh.dirs.length;
    for (let e = 0; e < 2; e++) { const at = (i) => [0, 1, 2].map((c) => body.position[i * 3 + c]), l = body.openings.lids[e], a = at(l.up[0]), b = at(l.up[l.up.length - 1]), out = norm(sub(b, a));
      [[a, 0.0012, 0.0030, 0.0017, 0.0017, -0.0014], [b, -0.0010, 0.0026, 0.0018, 0.0016, -0.0018]].forEach(([p, along, rx, ry, rz, dz], k) => { const c = [p[0] + out[0] * along, p[1] + out[1] * along - (k ? 0 : 0.0002), p[2] + out[2] * along + dz];
        flesh.dirs.forEach((d, i) => flesh.data.set([c[0] + d[0] * rx, c[1] + d[1] * ry, c[2] + d[2] * rz], ((e * 2 + k) * n + i) * 3)); }); }
    gl.bindBuffer(gl.ARRAY_BUFFER, flesh.at); gl.bufferSubData(gl.ARRAY_BUFFER, 0, flesh.data);
  }
  const rigT = texture(gl, gl.RGBA32F, 3, 88, { min: gl.NEAREST, mag: gl.NEAREST });
  const cube3 = (data) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, t); gl.texStorage3D(gl.TEXTURE_3D, 1, gl.RGBA16F, SIZE[0], SIZE[1], SIZE[2] * 2); for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, p, gl.LINEAR); for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, p, gl.CLAMP_TO_EDGE); void data; return t; },
    colourT = cube3(); // the colour of skin, and above it how far light travels in it
  const split = (() => { const { S: n, data } = S.splitTable(), t = texture(gl, gl.RG16F, n, n); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, n, n, gl.RG, gl.FLOAT, data); return t; })(),
    scatter = (() => { const { W, H, data } = S.wrapTable(), t = texture(gl, gl.R16F, W, H); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W, H, gl.RED, gl.FLOAT, data); return t; })(),
    ubo = gl.createBuffer(), block = new Float32Array(16 + 28);
  gl.bindBuffer(gl.UNIFORM_BUFFER, ubo); gl.bufferData(gl.UNIFORM_BUFFER, block.byteLength, gl.DYNAMIC_DRAW); gl.bindBufferBase(gl.UNIFORM_BUFFER, settings.block, ubo);
  const fans = { 12: S.fan(12), 20: S.fan(20), 28: S.fan(28) };
  // ---- where the lids are, for the shade they throw on the eye
  const rims = [[], []];
  { let row = [], last = -1; const { first, count } = body.group.tears, ids = [...new Set(body.index.subarray(first, first + count))].sort((a, b) => a - b), rows = [];
    for (const i of ids) { if (body.uv[i * 2] > 100) continue; if (body.uv[i * 2 + 1] < last) { rows.push(row); row = []; } row.push(i); last = body.uv[i * 2 + 1]; }
    rows.push(row); rows.forEach((r, k) => rims[k >> 1].push(r)); }
  const lidUp = new Float32Array(34), lidLow = new Float32Array(34);
  function lidLines() {
    for (let s = 0; s < 2; s++) rims[s].forEach((row, k) => {
      const c = body.eyes[s], out = s ? -1 : 1, pts = row.map((i) => { const x = body.position[i * 3] - c[0], y = body.position[i * 3 + 1] - c[1], z = body.position[i * 3 + 2] - c[2]; return [Math.atan2(x, z) * out, Math.asin(y / Math.hypot(x, y, z))]; }).sort((a, b) => a[0] - b[0]), to = k ? lidLow : lidUp;
      for (let q = 0; q < 17; q++) { const a = (q / 16) * 2.1 - 1.05; let j = pts.findIndex((p) => p[0] > a); let e; if (j < 0) e = pts[pts.length - 1][1]; else if (j === 0) e = pts[0][1]; else { const [p0, p1] = [pts[j - 1], pts[j]]; e = p0[1] + ((a - p0[0]) / Math.max(1e-6, p1[0] - p0[0])) * (p1[1] - p0[1]); } to[s * 17 + q] = e; }
    });
  }
  // ---- pictures to draw into
  const sets = new Map(), most = () => (many_ ||= Math.min(4, ...gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES).slice(0, 1), 8) || 1); let many_ = 0;
  function pictures(w, h, full, samples = most()) {
    const key = [w, h, full, samples].join();
    if (sets.has(key)) return sets.get(key);
    if (sets.size > (options.rig ? 0 : 5)) { for (const s of sets.values()) s.drop(); sets.clear(); }
    const formats = full ? [gl.RGBA16F, gl.RGBA16F, gl.RGBA16F, gl.RGBA16F] : [gl.RGBA16F], levels = 7, made = [];
    const many = gl.createFramebuffer(); let first = null; gl.bindFramebuffer(gl.FRAMEBUFFER, many);
    formats.forEach((f, i) => { const r = gl.createRenderbuffer(); first ||= r; made.push(() => gl.deleteRenderbuffer(r)); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, f, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.RENDERBUFFER, r); });
    const z = gl.createRenderbuffer(); made.push(() => gl.deleteRenderbuffer(z)); gl.bindRenderbuffer(gl.RENDERBUFFER, z); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, z);
    gl.drawBuffers(formats.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    const one = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, one); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, first); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, z);
    if (!settings.trust && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error("the drawing buffer cannot be made");
    const flat = formats.map((f, i) => { const deep = full && i > 1, l = deep ? Math.min(levels, Math.floor(Math.log2(Math.max(w, h))) + 1) : 1, t = texture(gl, f, w, h, { levels: l, aniso: 0, min: deep ? gl.LINEAR_MIPMAP_LINEAR : gl.NEAREST, mag: deep ? gl.LINEAR : gl.NEAREST }), b = target(gl, [t]); made.push(() => { gl.deleteTexture(t); gl.deleteFramebuffer(b); }); return { t, b, deep }; });
    const deepT = full && options.rig ? texture(gl, gl.DEPTH_COMPONENT24, w, h, { min: gl.NEAREST, mag: gl.NEAREST }) : null, deepF = deepT && target(gl, [], deepT); if (deepT) made.push(() => { gl.deleteTexture(deepT); gl.deleteFramebuffer(deepF); });
    const from = formats.map((_, i) => gl.COLOR_ATTACHMENT0 + i), s = { w, h, many, one, flat, from, deepT, deepF, drop: () => { made.forEach((d) => d()); gl.deleteFramebuffer(many); gl.deleteFramebuffer(one); } };
    sets.set(key, s);
    return s;
  }
  // ------------------------------------------------------------ state
  const ride = createMotion(), turned = new Float32Array(88 * 12);
  const stand = { x: 0, y: 0, z: 0, yaw: 0, base: 0, floor: 0, wind: 0, windTime: 0 };
  const headBone = body.plan.dj.indexOf(body.plan.joints.indexOf("head"));
  let headRows = null, eyeState = null, clipNow = null, eyeW = null, first = true;
  const mesh = (g) => { const { first: f, count } = body.group[g]; gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, f * 2); };
  function lamps(u, s = light.state) {
    gl.uniform3fv(u.lampDir, s.dir); if (u.lampHue) gl.uniform3fv(u.lampHue, s.hue); if (u.lampSoft) gl.uniform1fv(u.lampSoft, s.soft); if (u.lampSize) gl.uniform1fv(u.lampSize, s.size); if (u.lamps) gl.uniform1i(u.lamps, s.count);
    if (u.shadeClip) gl.uniformMatrix4fv(u.shadeClip, false, s.clip); if (u.shadeSpan) gl.uniform2fv(u.shadeSpan, s.extent); if (u.sh) gl.uniform3fv(u.sh, s.sh);
    bind(gl, u, "around", s.around, gl.TEXTURE_CUBE_MAP); bind(gl, u, "split", split);
    bind(gl, u, "shades", s.shade, gl.TEXTURE_2D_ARRAY, s.compare); bind(gl, u, "depths_", s.shade, gl.TEXTURE_2D_ARRAY, s.plain); options.dress?.(u);
  }
  const at3 = (a, m) => { const o = []; for (let r = 0; r < 3; r++) o.push(m[r * 4] * a[0] + m[r * 4 + 1] * a[1] + m[r * 4 + 2] * a[2] + m[r * 4 + 3]); return o; };
  // ---- how she stands and where her head turns
  const names = ["neck_01", "Head"].map((n) => game.rig.id[n] ?? game.rig.id[n.toLowerCase()]), held = { yaw: 0, nod: 0, tilt: 0 };
  function nod(j, by, side) { // about the line from ear to ear
    const w = game.rig.world, p = game.rig.spot(j), c = Math.cos(by), s = Math.sin(by), [x, y, z] = side, k = 1 - c, R = [c + x * x * k, x * y * k - z * s, x * z * k + y * s, y * x * k + z * s, c + y * y * k, y * z * k - x * s, z * x * k - y * s, z * y * k + x * s, c + z * z * k];
    for (const i of j === names[0] ? names : [names[1]]) for (let col = 0; col < 4; col++) { const a = i * 12 + col, off = col === 3 ? p : [0, 0, 0], v = [w[a] - off[0], w[a + 4] - off[1], w[a + 8] - off[2]]; for (let r = 0; r < 3; r++) w[a + r * 4] = R[r * 3] * v[0] + R[r * 3 + 1] * v[1] + R[r * 3 + 2] * v[2] + off[r]; }
  }
  const kin = (j) => { const id = game.rig.id, all = Object.entries(id), name = all.find(([, i]) => i === j)[0], tag = name.slice(-2), stem = name.slice(0, -2), chain = { clavicle: 0, upperarm: 1, lowerarm: 2, hand: 3, thigh: 0, calf: 1, foot: 2, ball: 3 }, finger = /^(index|middle|ring|pinky|thumb)_/;
    if (finger.test(stem)) { const f = stem.split("_")[0], n = +stem.split("_")[1]; return all.filter(([s]) => s.endsWith(tag) && s.startsWith(f) && +s.split("_")[1] >= n).map(([, i]) => i); }
    const leg = /thigh|calf|foot|ball/.test(stem); return all.filter(([s]) => { if (!s.endsWith(tag)) return false; const b = s.slice(0, -2).replace("_leaf", ""); if (finger.test(b)) return !leg; return /thigh|calf|foot|ball/.test(b) === leg && chain[b] >= chain[stem]; }).map(([, i]) => i); };
  const kins = {}, family = (j) => (kins[j] ||= kin(j));
  /** Turn a joint and all it carries so that direction a becomes b. */
  function swing(j, a, b) {
    const w = game.rig.world, p = game.rig.spot(j), la = Math.hypot(...a), lb = Math.hypot(...b), v = [(a[1] * b[2] - a[2] * b[1]) / la / lb, (a[2] * b[0] - a[0] * b[2]) / la / lb, (a[0] * b[1] - a[1] * b[0]) / la / lb], c = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / la / lb, k = 1 / (1 + c);
    const R = [v[0] * v[0] * k + c, v[0] * v[1] * k - v[2], v[0] * v[2] * k + v[1], v[0] * v[1] * k + v[2], v[1] * v[1] * k + c, v[1] * v[2] * k - v[0], v[0] * v[2] * k - v[1], v[1] * v[2] * k + v[0], v[2] * v[2] * k + c];
    for (const i of family(j)) for (let col = 0; col < 4; col++) { const at = i * 12 + col, off = col === 3 ? p : [0, 0, 0], q = [w[at] - off[0], w[at + 4] - off[1], w[at + 8] - off[2]]; for (let r = 0; r < 3; r++) w[at + r * 4] = R[r * 3] * q[0] + R[r * 3 + 1] * q[1] + R[r * 3 + 2] * q[2] + off[r]; }
  }
  /** Two bones reach for a point; `out` swings the joint between them round the line to it. The end keeps its own turn. */
  function reachFor(a, b, c, move, out) {
    const rig = game.rig, w = rig.world, S = rig.spot(a), E = rig.spot(b), H = rig.spot(c), hand = family(c), keep = hand.map((i) => w.slice(i * 12, i * 12 + 12)), T = add(H, move), l1 = Math.hypot(...sub(E, S)), l2 = Math.hypot(...sub(H, E)), way = sub(T, S), d = Math.min(Math.hypot(...way), (l1 + l2) * 0.998), u = scale(way, 1 / Math.hypot(...way)), x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), r = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    let q = sub(E, S); const along = q[0] * u[0] + q[1] * u[1] + q[2] * u[2]; q = sub(q, scale(u, along)); const lq = Math.hypot(...q) || 1; q = scale(q, 1 / lq);
    const s = [u[1] * q[2] - u[2] * q[1], u[2] * q[0] - u[0] * q[2], u[0] * q[1] - u[1] * q[0]], pole = add(scale(q, Math.cos(out)), s, Math.sin(out)) /* 0: as animated */, E2 = add(add(S, u, x), pole, r);
    swing(a, sub(E, S), sub(E2, S)); const e = rig.spot(b); swing(b, sub(rig.spot(c), e), sub(add(S, u, d), e));
    const end = rig.spot(c); hand.forEach((i, k) => { for (let m = 0; m < 12; m++) w[i * 12 + m] = keep[k][m]; for (let m = 0; m < 3; m++) w[i * 12 + m * 4 + 3] += end[m] - H[m]; });
  }
  /** Turn a joint and all it carries by an angle about a line through it. */
  function spin(j, by, way) {
    const w = game.rig.world, p = game.rig.spot(j), c = Math.cos(by), s = Math.sin(by), k = 1 - c, l = Math.hypot(...way) || 1, [x, y, z] = scale(way, 1 / l), R = [c + x * x * k, x * y * k - z * s, x * z * k + y * s, y * x * k + z * s, c + y * y * k, y * z * k - x * s, z * x * k - y * s, z * y * k + x * s, c + z * z * k];
    for (const i of family(j)) for (let col = 0; col < 4; col++) { const at = i * 12 + col, off = col === 3 ? p : [0, 0, 0], q = [w[at] - off[0], w[at + 4] - off[1], w[at + 8] - off[2]]; for (let r = 0; r < 3; r++) w[at + r * 4] = R[r * 3] * q[0] + R[r * 3 + 1] * q[1] + R[r * 3 + 2] * q[2] + off[r]; }
  }
  /** The arm hangs: what the clip does to it is kept only as a swing. The hand goes on in the line of the forearm, its back outward, the fingers a little curled. */
  function hang(t, k, r, left, front) {
    const rig = game.rig, { id } = rig, j = (n) => id[n + t], out = scale(left, k), down = [0, 0, -1], a = j("upperarm"), b = j("lowerarm"), h = j("hand"), mixed = (x, y, w) => norm(add(scale(x, 1 - w), y, w)), w = (typeof r.amount === "object" ? r.amount[t === "_l" ? "left" : "right"] : r.amount) ?? 1; if (w < 0.001) return;
    const S = rig.spot(a), E = rig.spot(b), H = rig.spot(h), u = norm(sub(E, S)), f = norm(sub(H, E)), wave = Math.max(-0.7, Math.min(0.7, Math.atan2(dot(u, front), -u[2]) - (r.middle ?? 0))) * r.swing + (r.lean || 0);
    const at = (fore, side) => norm(add(add(scale(down, Math.cos(fore)), front, Math.sin(fore)), out, side)), U = mixed(u, at(wave, r.out), w), bend = r.bend + Math.max(0, wave) * 0.55, F = mixed(f, at(wave + bend, r.out * 0.25), w);
    swing(a, sub(E, S), U); swing(b, sub(rig.spot(h), rig.spot(b)), F);
    const palm = rig.spot(h), mid = rig.spot(j("middle_01")), way = mixed(norm(sub(mid, palm)), norm(add(F, scale(front, 1), r.wrist || 0)), w); swing(h, sub(mid, palm), way);
    const flat = (x) => norm(sub(x, scale(way, dot(x, way)))), have = flat(sub(rig.spot(j("index_01")), rig.spot(j("pinky_01")))), want = flat(add(scale(front, Math.cos(r.turn)), out, -Math.sin(r.turn))), c = cross(have, want); spin(h, Math.atan2(dot(c, way), dot(have, want)) * w, way);
    const knuckles = flat(sub(rig.spot(j("index_01")), rig.spot(j("pinky_01")))), inward = cross(way, knuckles), side = Math.sign(dot(inward, out)) > 0 ? -1 : 1;
    ["index", "middle", "ring", "pinky"].forEach((n, i) => { let sum = 0; [["_01", "_02", 0.16], ["_02", "_03", 0.34], ["_03", "_04_leaf", 0.24]].forEach(([p, q, x]) => { sum += x * (r.curl + i * 0.16); const A = j(n + p), B = j(n + q); if (A === undefined || B === undefined) return; swing(A, sub(rig.spot(B), rig.spot(A)), mixed(norm(sub(rig.spot(B), rig.spot(A))), norm(add(add(scale(way, Math.cos(sum)), inward, side * Math.sin(sum)), knuckles, (1.2 - i) * 0.05)), w)); }); });
  }
  /** An arm that holds something goes down with its shoulder as it was set, not turned. g: how much, 0 to 1. */
  function carry(arm, as, by, g) {
    const w = game.rig.world; arm.forEach((i, k) => { const o = i * 12, m = as[k]; for (let r = 0; r < 3; r++) m[r * 4 + 3] += by[r]; if (g < 1) for (let q = 0; q < 12; q++) m[q] = w[o + q] + (m[q] - w[o + q]) * g;
      if (g < 1) { const col = (c) => [m[c], m[4 + c], m[8 + c]], x = norm(col(0)), z = norm(cross(x, col(1))), y = cross(z, x); for (let r = 0; r < 3; r++) { m[r * 4] = x[r]; m[r * 4 + 1] = y[r]; m[r * 4 + 2] = z[r]; } } w.set(m, o); });
  }
  /** Shoulders let down, hands where they were; in a held pose hands and feet are set too. */
  function bearing(s, look, turn_) {
    const { id } = game.rig, rig = game.rig, still = s.still ?? 1, left = [-Math.cos(turn_), Math.sin(turn_), 0], front = [Math.sin(turn_), Math.cos(turn_), 0];
    for (const [t, k] of [["_l", 1], ["_r", -1]]) {
      const c = id["clavicle" + t], a = id["upperarm" + t], b = id["lowerarm" + t], h = id["hand" + t]; if (c === undefined) return;
      // A shoulder that bears a raised arm is not let down.
      const U = sub(rig.spot(b), rig.spot(a)), high = Math.min(1, Math.max(0, (Math.acos(-U[2] / Math.hypot(...U)) - 0.5) / 0.9)), drop = (character.now.shoulders || 0) * (1 - high * high * (3 - 2 * high)); if (Math.abs(drop) > 1e-4) { const g = s.relax?.held?.[k > 0 ? "left" : "right"] || 0, w = rig.world, arm = g > 0 ? family(a) : [], as = arm.map((i) => w.slice(i * 12, i * 12 + 12)), H = rig.spot(h), S = rig.spot(c), A = rig.spot(a), v = sub(A, S), l = Math.hypot(...v), flat = Math.hypot(v[0], v[1]) || 1, up = Math.asin(v[2] / l) - drop, to = [(v[0] / flat) * Math.cos(up) * l, (v[1] / flat) * Math.cos(up) * l, Math.sin(up) * l]; swing(c, v, to); const by = sub(rig.spot(a), A); if (g < 1) reachFor(a, b, h, sub(add(H, by), rig.spot(h)), 0); if (g > 0) carry(arm, as, by, g); }
      const m = s.arms?.[k > 0 ? "left" : "right"]; if (m) reachFor(a, b, h, add(add(scale(left, m[0] * still), front, m[1] * still), [0, 0, 1], m[2] * still), m[3] * still); // to her left, ahead, up, and how far the elbow swings
      if (s.relax) hang(t, k, s.relax, left, front);
      const g = s.hands?.[k > 0 ? "left" : "right"]; if (g) { // turn of the wrist about her left, ahead and up; then the curl of the fingers
        const v = add(add(scale(left, g[0]), front, g[1]), [0, 0, 1], g[2]); spin(h, Math.hypot(g[0], g[1], g[2]) * still, v);
        for (const f of ["index", "middle", "ring", "pinky"]) for (const n of ["_01", "_02", "_03"]) { const j = id[f + n + t]; if (j !== undefined) spin(j, k * g[3] * still * (n === "_03" ? 0.6 : 1), sub(rig.spot(id["index_01" + t]), rig.spot(id["pinky_01" + t]))); }
      }
      const hl = turn_ + (s.hips || 0), foot = s.feet?.[k > 0 ? "left" : "right"]; if (foot) { reachFor(id["thigh" + t], id["calf" + t], id["foot" + t], add(scale([-Math.cos(hl), Math.sin(hl), 0], foot[0] * still), [Math.sin(hl), Math.cos(hl), 0], foot[1] * still), 0); rig.twist(id["foot" + t], -(foot[2] || 0) * still); }
    }
  }
  function stance(o) {
    const rig = game.rig, look = character.look, s = o.stance || {}, body_ = s.body || 0, root = rig.id.pelvis ?? rig.id.root ?? 0;
    if (body_) rig.twist(root, body_);
    if (s.hips) { rig.twist(root, s.hips); const up_ = rig.id.spine_01; if (up_ !== undefined) rig.twist(up_, -s.hips); }
    bearing(s, look, body_);
    let yaw = s.head || 0, up = s.nod || 0;
    if (look.turn > 0) { // the head takes part of the way to what the eyes follow
      const h = rig.spot(names[1]), to = look.follow === "lamp" ? add(h, ride.toHer(light.state.dirs[0] || [0, 1, 0]), 3) : look.follow === "point" ? ride.toHer(seen(look.point, o)) : look.follow === "you" && o.eye ? ride.toHer(seen(o.eye, o)) : null;
      if (to) { const d = sub(to, [h[0], h[1], h[2] + 0.09]); let a = Math.atan2(d[0], d[1]) - body_; a = Math.atan2(Math.sin(a), Math.cos(a)); if (Math.abs(a) < 2) { yaw += Math.max(-0.95, Math.min(0.95, a)) * look.turn; up += Math.max(-0.4, Math.min(0.4, Math.atan2(d[2], Math.hypot(d[0], d[1])))) * look.turn * 0.8; } }
    }
    const k = o.dt > 0 && !first ? 1 - Math.exp(-o.dt * 5) : o.dt > 0 ? 1 : 0; held.yaw += (yaw - held.yaw) * k; held.nod += (up - held.nod) * k; held.tilt += ((s.tilt || 0) - held.tilt) * k;
    if (Math.abs(held.yaw) + Math.abs(held.nod) + Math.abs(held.tilt) < 1e-4) return;
    names.forEach((j, i) => { rig.twist(j, held.yaw * (i ? 0.58 : 0.42)); const t = body_ + held.yaw * (i ? 1 : 0.42); nod(j, held.nod * (i ? 0.58 : 0.42), [Math.cos(t), -Math.sin(t), 0]); if (held.tilt) nod(j, held.tilt * (i ? 0.55 : 0.45), [Math.sin(t), Math.cos(t), 0]); });
  }
  /** Legs, forearms and hands as rounded bars the cloth keeps off. */
  function limbs() {
    const at = (s) => body.frame(s).at, out = [];
    for (const s of ["left", "right"]) {
      const hip = at(s + "_leg").slice(), knee = at(s + "_knee").slice(), foot = at(s + "_foot"), toe = at(s + "_toe_base"), elbow_ = at(s + "_elbow"), hand_ = at(s + "_hand"), tip = at(s + "_hand_middle_2");
      hip.out = knee.out = true; const f = foot.slice(); f.out = true; out.push([hip, knee, 0.088, 0.066, true], [knee, foot, 0.066, 0.052, true], [f, toe, 0.052, 0.045], [elbow_, hand_, 0.042, 0.032], [hand_, tip, 0.036, 0.022]);
    }
    return out;
  }
  let recut = false, again = false, job = null, growing = false; void recut;
  const table = (v, t = biology.table(v)) => { gl.activeTexture(gl.TEXTURE0 + settings.unit); gl.bindTexture(gl.TEXTURE_3D, colourT); [t.colour, t.travel].forEach((d, k) => gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, k * SIZE[2], ...SIZE, gl.RGBA, gl.FLOAT, d)); character.dirty.table = false; };
  /** Cut body, brows and clothes to the shape that is asked for. */
  const reshape = (v) => {
    const new_ = character.dirty.shape;
    if (new_) { body.shape(character.shapeWeights()); character.dirty.shape = false; garments.fit(); if (!character.dirty.brows) brows.fit(); }
    if (character.dirty.brows) { brows.lay(v.brow, v.seed); character.dirty.brows = false; }
    return new_;
  };
  /** A point of the world, seen from her feet. */
  const seen = (v, o) => { const p = o.place || {}; return [v[0] - (p.x || 0), v[1] - (p.y || 0), v[2] - (p.z || 0)]; };
  /** One step of time: pose, face, eyes, cloth, hair.
   * o: { dt, place: { x, y, z, yaw } where she stands in the world, clips: [[name, seconds, weight]] or rig: the game's own
   * rig already posed, stance: { relax … }, eye (camera), nits (how bright it is), wear, level, wind, touch, loose } */
  function step(o) {
    const { rig } = game;
    character.step(o.dt); const v = character.now;
    if (character.dirty.table) table(v);
    if (options.rig) { if (!growing) { if (character.dirty.bake) { job = bake.work({ ...v }); character.dirty.bake = false; } if (job?.next().done) job = null; } } // in a game one piece a picture
    else if (character.dirty.bake) { bake.run(v); character.dirty.bake = false; } // see paint() for the first time
    let moved = first; if (!o.dressed) { const h = o.wear === "costume" && character.costume.on.Boots ? 0.062 : null; const l = o.wear === "costume" && ["Blouse", "Waistcoat", "Bands", "Belt", "Skirt", "Apron"].some((k) => character.costume.on[k]) ? 1 : 0; if (l !== (character.laced || 0)) { character.laced = l; character.dirty.shape = true; } if (h !== character.heelNow) { character.heelNow = h; character.dirty.shape = true; } }
    if (reshape(v) || again) moved = true; again = false;
    ride.step(o.place, o.dt);
    if (o.rig) rig.world.set(o.rig.world); else { rig.clear(); for (const [name, time, w] of o.clips) rig.mix(name, time, w); rig.settle(); rig.chain(); }
    stance(o); rig.skin();
    const own = body.pose(rig.bones), bones = ride.turn(own, turned); // her own directions, and the world's (from her feet)
    stand.yaw = ride.yaw;
    if (o.turnHead) { /* the lab keeps the head as animated */ }
    game.fit(body.shift); game.update(stand, o.dt); first = false;
    gl.activeTexture(gl.TEXTURE0 + settings.unit); gl.bindTexture(gl.TEXTURE_2D, rigT); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 3, 88, gl.RGBA, gl.FLOAT, bones);
    // The eyes in the world, and where they look.
    const head = body.frame("head"), k = body.plan.dj.indexOf(body.plan.joints.indexOf("head")), m = bones.subarray(k * 12, k * 12 + 12), H = [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]], col = (i) => [H[i], H[i + 3], H[i + 6]];
    void head; headRows = m; hair.step(m, o.dt, o.place, o.wind ? [o.wind[0], o.wind[1], 0] : undefined, ride.thrown);
    const eyes = body.eyes.map((e) => at3(e, m)), frame = { eyes, right: col(0), up: col(1), front: col(2) }, mid = scale(add(eyes[0], eyes[1]), 0.5), key = light.state.dirs[0] || [0, 1, 0];
    const you = o.eye && seen(o.eye, o); character.gaze.state.rest = v.eyes.lid; eyeState = character.gaze.update(o.dt, frame, { you: you && Math.hypot(...sub(you, mid)) > 0.3 ? you : add(mid, frame.front, 6) /* the camera is in her own head: ahead */, lamp: add(mid, key, 2.5) }, o.nits, 20 + 60 * v.age);
    const G = [0, 1].map((e) => { const y = eyeState.yaw[e], p = eyeState.pitch[e], cy = Math.cos(y), sy = Math.sin(y), cp = Math.cos(p), sp = Math.sin(p); return { z: [sy * cp, sp, cy * cp], x: [cy, 0, -sy], y: [-sy * sp, cp, -cy * sp] }; });
    eyeW = { gaze: new Float32Array(18), to: new Float32Array(18), frame, mid };
    G.forEach((g, e) => { eyeW.gaze.set([...g.x, ...g.y, ...g.z], e * 9);
      // world to eye: rows are the eye's axes in the world
      const w = [g.x, g.y, g.z].map((a) => [0, 1, 2].map((r) => H[r * 3] * a[0] + H[r * 3 + 1] * a[1] + H[r * 3 + 2] * a[2]));
      eyeW.to.set([w[0][0], w[1][0], w[2][0], w[0][1], w[1][1], w[2][1], w[0][2], w[1][2], w[2][2]], e * 9); });
    // Her lids tremble a little in every picture. A step of theirs is worth the work when it shows: up close
    // always, further off when it is a tenth of a point of the picture, and not while she looks away.
    const off = you ? Math.hypot(...sub(you, mid)) : 0, away = options.rig && you && (off < 0.3 || dot(sub(you, mid), frame.front) < -0.3 * off),
      fine = o.fine || !options.rig || (o.far ?? off) < 1.5 ? 1000 : Math.max(8, 120 / (o.far ?? off)), blink = (moved || !away) && body.lids(eyeState.closed, eyeState.squint, fine);
    if (moved || blink) { for (const k of ["position", "normal"]) { gl.bindBuffer(gl.ARRAY_BUFFER, buffers[k]); for (const [from, many] of moved ? [[0, body.count]] : body.lidRuns) gl.bufferSubData(gl.ARRAY_BUFFER, from * 12, body[k], from * 3, many * 3); } lidLines(); placeFlesh(); }
    const hips = body.frame("hips").at;
    if (o.wear === "costume" || o.wear === "plain") garments.step(o.dt, { coarse: o.coarse, idle: o.wear === "plain", level: o.level || 0, look: character.costume, bones: own, limbs: limbs(o.stance), middle: hips, wind: o.wind && ride.toHer([o.wind[0], o.wind[1], 0]), touch: o.touch && { ...o.touch, from: ride.toHer(seen(o.touch.from, o)), way: ride.toHer(o.touch.way), push: ride.toHer(o.touch.push) }, ride, loose: o.loose, settle: o.settle });
    const hw = ride.toWorld(hips); light.aim([hw[0], hw[1], hw[2] - 0.05], add(mid, frame.front, -0.045), !!o.coarse);
    return { head: frame, mid, frameOf: body.frame };
  }
  // -------------------------------------------------------- drawing
  const elbow = body.joint("left_elbow"), hand = body.joint("left_hand"), knee = body.joint("left_knee");
  const toes = toenails(body.plan);
  // Through her own eyes the neck ends in the collar, or bare where it grows out of the shoulders, and is closed there.
  const neckBone = body.plan.dj.indexOf(body.plan.joints.indexOf("neck")), COLLAR = 1.505, BARE = 1.485, rings = Object.fromEntries([COLLAR, BARE].map((y) => { const { first: f, count } = body.group.head; return [y, [...new Set(body.index.subarray(f, f + count))].filter((i) => Math.abs(body.base[i * 3 + 1] - y) < 0.012)]; }));
  function stump(u, o) {
    if (!o.own) { gl.uniform4f(u.stump, 0, 0, 0, 0); return; }
    const y = o.wear === "costume" && character.costume.on.Blouse ? COLLAR : BARE, lo = [9, 9], hi = [-9, -9], P = body.position; let rise = 0;
    for (const i of rings[y]) { rise += P[i * 3 + 1] - body.base[i * 3 + 1]; [0, 2].forEach((c, k) => { lo[k] = Math.min(lo[k], P[i * 3 + c]); hi[k] = Math.max(hi[k], P[i * 3 + c]); }); }
    gl.uniform4f(u.stump, (lo[0] + hi[0]) / 2, y + rise / rings[y].length, (lo[1] + hi[1]) / 2, y); gl.uniform2f(u.round_, (hi[0] - lo[0]) * 0.46, (hi[1] - lo[1]) * 0.46); gl.uniform1i(u.neckBone, neckBone);
    const front = rings[y].reduce((a, i) => (P[i * 3 + 2] > P[a * 3 + 2] ? i : a)); gl.uniform3f(u.plug, body.uv[front * 2] / 65535, body.uv[front * 2 + 1] / 65535, y === BARE ? 1 : 0);
  }
  const covered = (o) => o.wear === "dress" || (o.wear === "costume" && character.costume.on.Blouse && character.costume.on.Skirt), cutOf = (o) => (o.wear === "dress" ? 0.02 : o.wear === "costume" && character.costume.on.Blouse ? 0.3 : -99);
  function eyeUniforms(u) {
    const e = body.plan.eye, r = e.centre;
    gl.uniform3fv(u.restCentre0, r[0]); gl.uniform3fv(u.restCentre1, r[1]); gl.uniform3fv(u.centre, [...body.eyes[0], ...body.eyes[1]]); gl.uniformMatrix3fv(u.gaze, false, eyeW.gaze);
    gl.uniform4f(u.shapeOf, e.ball, e.cornea, 0, 0); gl.uniform3fv(u.cornea, e.offset);
  }
  /** Her outline into the depth buffer that is bound, through any matrix. i: even for all of her, odd for a picture of the head alone. */
  function outline(lens, o, i = 0) {
    const v = character.now;
    if (o.model !== "current" && !o.hollow) {
      gl.useProgram(skinM.program); bind(gl, skinM, "rig", rigT); gl.uniformMatrix4fv(skinM.lens, false, lens); gl.uniform1f(skinM.lift, 0);
      gl.uniform3fv(skinM.cutA, elbow); gl.uniform3fv(skinM.cutB, hand); gl.uniform1f(skinM.cut, -99);
      gl.bindVertexArray(vao); mesh("head"); if (!covered(o)) mesh("body");
      gl.uniform1f(skinM.cut, cutOf(o)); mesh("arms");
    }
    const u = game.programs.mask, put = !u ? () => {} : (piece, own) => { gl.useProgram(u.program); gl.uniformMatrix4fv(u.shadow, false, lens); game.draw(u, piece, stand, null, own); };
    if (o.model === "current") put("whole", false);
    else { if (o.wear === "dress") put("dress", true); if (o.wear === "costume" || o.wear === "plain") garments.draw("mask", { only: o.wear === "plain" ? "Underwear" : null, level: o.level || 0, thin: o.thin, rig: rigT, lens }); if (o.hair === "game") put("hair", true); if (o.hair === "new") hair.draw("mask", headRows, { hair: v.hair, small: i % 2 === 0, count: i % 2 ? (o.thin ? 1200 : 2600) : 0, thick: o.thin ? 0.0024 : 0.0016, segments: o.thin ? 7 : 10, lens }, null); }
  }
  function shadows(o) {
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3);
    gl.viewport(0, 0, light.size, light.size);
    for (let i = 0; i < light.state.count * 2; i++) {
      if (o.near === false && i % 2 && o.coarse) continue; // from afar one picture of all of her is enough
      gl.bindFramebuffer(gl.FRAMEBUFFER, light.shadeF[i]);
      gl.clearBufferfv(gl.DEPTH, 0, [1]);
      const lens = light.state.clip.subarray(i * 16, i * 16 + 16);
      outline(lens, o, i);
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
  }
  /** Draw into a part of the canvas, or with `forward: true` straight into the frame buffer that is bound, among what is there:
   * linear light, one colour output, the light material, no clearing, no finishing. For a game that has its own picture.
   * o: { own: without head, face and hair, for a camera between her eyes, at: [x,y,z] where her feet are, x,y,w,h, view, eye, fov, model, wear, hair, full, exposure, raw, furnace } */
  function draw(o) {
    if (o.forward) o.full = false;
    if (o.at) { const [x, y, z] = o.at, m = o.view.slice ? o.view.slice() : [...o.view]; for (let r = 0; r < 4; r++) m[12 + r] += m[r] * x + m[4 + r] * y + m[8 + r] * z; o = { ...o, view: m, eye: sub(o.eye, o.at), at: null }; } // the camera, seen from her feet
    const v = character.now, mode = o.full ? "full" : "light", s = o.forward ? null : pictures(o.w, o.h, o.full, o.samples), hairC = hairColour(v), browC = browColour(v), wet = Math.min(1, v.wet * 1.2), air = climate(v);
    if (o.block) block.set(o.block); else { block.set(multiply(o.proj || perspective(o.fov, o.w / o.h, 0.05, 30), o.view), 0); block.set([...o.eye, 0], 16); block.set([0, 0, 0, (2 * Math.tan(o.fov / 2)) / o.h], 20); block.set([o.w, o.h, 1 / o.w, 1 / o.h], 32); block.set([0, 0, 0, 99], 36); }
    gl.bindBuffer(gl.UNIFORM_BUFFER, ubo); gl.bufferSubData(gl.UNIFORM_BUFFER, 0, block); gl.bindBufferBase(gl.UNIFORM_BUFFER, settings.block, ubo);
    if (!o.forward) { gl.bindFramebuffer(gl.FRAMEBUFFER, s.many); gl.viewport(0, 0, o.w, o.h); }
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); if (o.blend) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
    const back = o.furnace ? [1, 1, 1] : o.over ? [0, 0, 0] : light.state.back;
    if (o.forward); else if (o.full) { gl.clearBufferfv(gl.COLOR, 0, [...back, 1]); gl.clearBufferfv(gl.COLOR, 1, [0, 0, 0, 0]); gl.clearBufferfv(gl.COLOR, 2, [0, 0, 0, 0]); gl.clearBufferfv(gl.COLOR, 3, [0, 0, 0, 0]); } else gl.clearBufferfv(gl.COLOR, 0, [...back, 1]);
    if (!o.forward) gl.clearBufferfv(gl.DEPTH, 0, [1]);
    if (o.model === "current") { if (o.full) gl.bindFramebuffer(gl.FRAMEBUFFER, s.one); const u = game.programs[mode]; gl.useProgram(u.program); lamps(u); game.draw(u, "whole", stand, light.state, false); }
    else {
      // Skin comes first, except in the full picture: there it is the only thing that fills all four, so it is laid round what is there already.
      const t = smallP[mode], skin = () => {
      const u = skinP[mode]; gl.bindVertexArray(vao); gl.useProgram(u.program); lamps(u); bind(gl, u, "rig", rigT); bind(gl, u, "tile", bake.tile); bind(gl, u, "hide", bake.hide); bind(gl, u, "beneath", garments.beneath); bind(gl, u, "scatter", scatter);
      bind(gl, u, "skinColour", colourT, gl.TEXTURE_3D); bind(gl, u, "light", bake.pictures.light); bind(gl, u, "form", bake.pictures.form);
      gl.uniform1f(u.lift, 0); stump(u, o); if (u.micro) gl.uniform1f(u.micro, v.pores * 1.1); gl.uniform1f(u.fuzz, v.down); gl.uniform1f(u.hairy, o.hair === "none" ? 0 : 1); gl.uniform1f(u.pallor, air.pallor); gl.uniform1f(u.lipMoist, v.lipMoist); gl.uniform1f(u.cold, air.cold); gl.uniform1f(u.gloss, 0.35 + v.oiliness);
      gl.uniform3fv(u.hairColour, hairC); gl.uniform3fv(u.mudColour, o.mudColour || [0.27, 0.185, 0.12]); gl.uniform1f(u.browAmount, v.brows); gl.uniform1f(u.browPencil, v.makeup.brow); gl.uniform3fv(u.browColour, browC); bind(gl, u, "brows", brows.picture); { const k = v.makeup; gl.uniform3fv(u.cheekColour, k.cheekColour); gl.uniform3fv(u.lipColour, k.lipColour); gl.uniform4f(u.polish, ...k.nailColour, k.nails); gl.uniform3fv(u.shadowColour, k.shadowColour); gl.uniform4f(u.makeupA, k.cheek, k.lip, k.shadow, k.liner); gl.uniform3f(u.makeupB, k.lipShine, k.shimmer, k.powder); }
      gl.uniform1fv(u.blushAt, BLUSH_REGIONS.map((k) => character.blushNow[k] + air.flush * (WARMS[k] ?? 0.4)));
      if (u.worn) { const on = character.costume.on, c = o.wear === "costume", plain = o.wear === "plain"; gl.uniform4f(u.worn, plain || (c && on.Underwear && !on.Blouse) ? 1 : 0, plain || (c && on.Underwear && !on.Skirt) ? 1 : 0, c && on.Blouse ? 1 : 0, o.wear === "dress" || (c && on.Skirt) ? 1 : 0); }
      if (u.shod) gl.uniform1f(u.shod, o.wear === "costume" && character.costume.on.Boots ? 0.2 : 0);
      if (u.nailAt) { gl.uniform3fv(u.nailAt, toes.at); gl.uniform3fv(u.nailWay, toes.way); gl.uniform3fv(u.nailUp, toes.up); gl.uniform2fv(u.nailSize, toes.size); }
      gl.uniform3fv(u.foreA, elbow); gl.uniform3fv(u.foreB, hand); gl.uniform3fv(u.knee, [Math.abs(knee[0]), knee[1], knee[2]]);
      for (const g of covered(o) ? ["head", "arms"] : ["head", "arms", "body"]) { const mp = bake.maps[g]; for (const [n, t] of [["slopes", mp.slope], ["stateA", mp.a], ["stateB", mp.b], ["stateC", mp.c], ["paint", mp.paint]]) bind(gl, u, n, t); gl.uniform1f(u.part, bake.order.indexOf(g)); if (u.span) gl.uniform1f(u.span, mp.span); if (u.cut) gl.uniform1f(u.cut, cutOf(o)); mesh(g); }
      }, eyes = () => {
      gl.bindVertexArray(vao); const e = eyeP[mode], n = v.eyes, L = irisNumbers(n, "left"), R = irisNumbers(n, "right");
      gl.useProgram(e.program); lamps(e); bind(gl, e, "rig", rigT); eyeUniforms(e); gl.uniformMatrix3fv(e.toEye, false, eyeW.to);
      gl.uniform1fv(e.pupil, eyeState.pupil.map((w) => w / 2)); gl.uniform1i(e.eyeSeed, v.seed); gl.uniform4fv(e.iris, [...L.iris, ...R.iris]); gl.uniform4fv(e.ring, [...L.ring, ...R.ring]);
      gl.uniform4fv(e.wedge, [2.2, 0.5, L.iris[0] > 0.3 ? 0.02 : 0.8, n.wedge > 0 ? 1 : 0, 0.6, 0.35, 0.8, 0]); gl.uniform4f(e.white_, n.bloodshot, n.yellowing, Math.max(0, 0.35 - v.age * 0.5), n.ageRing); gl.uniform4f(e.whitePigment, n.specks, n.wetness, n.contrast, n.tired);
      gl.uniform1fv(e.lidUp, lidUp); gl.uniform1fv(e.lidLow, lidLow); mesh("eyes");
      gl.useProgram(t.program); lamps(t); bind(gl, t, "rig", rigT); gl.uniform3fv(t.hairColour, hairC.map((c) => c * 0.7 * (1 - v.makeup.mascara) + 0.003 * v.makeup.mascara)); gl.uniform1f(t.density, Math.min(1, v.lashes * (1 + 0.3 * v.makeup.mascara))); gl.uniform1f(t.damp, n.wetness);
      { const c = biology.look({ melanin: v.melanin, blood: v.blood * 1.6, eu: v.eu, carotene: v.carotene }).rgb; gl.uniform3fv(t.corner, c.map((x) => Math.max(0.004, x))); } gl.uniform1i(t.kind, 3); gl.vertexAttribI4ui(3, headBone, 0, 0, 0); gl.vertexAttrib4f(4, 1, 0, 0, 0); gl.vertexAttrib2f(2, 0, 0.5); gl.bindVertexArray(flesh.vao); gl.drawElements(gl.TRIANGLES, flesh.count, gl.UNSIGNED_SHORT, 0); gl.bindVertexArray(vao);
      gl.uniform1i(t.kind, 1); mesh("dark"); gl.uniform1i(t.kind, 0); if (v.lashes > 0) mesh("lashes");
      }, tears = () => {
      if (o.full) { gl.bindVertexArray(vao); gl.useProgram(t.program); lamps(t); bind(gl, t, "rig", rigT); }
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.uniform1i(t.kind, 2); if (!o.blend) mesh("tears"); gl.disable(gl.BLEND); gl.depthMask(true); if (o.blend) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
      }, strands = () => {
      // The fourth number of a hair says how much of the point it covers, and is not kept: what is there then is hers.
      if (o.full) { gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ZERO, gl.ZERO, gl.ZERO); }
      if (v.brows > 0 && o.near) brows.draw(mode, headRows, { colour: browC, grey: v.grey * 0.7, wet, amount: v.brows }, lamps);
      if (o.hair === "new") { const h = v.hair, k = o.hairs ?? (o.full ? 15000 : 3600), t = 0.00078 * Math.sqrt(15000 / k) * h.thick; hair.draw(mode, headRows, { hair: h, colour: hairC, grey: v.grey, wet, small: false, count: k * h.density, thick: t, segments: o.segments || (o.full ? 20 : 11), fill: o.full ? 0.2 : 0.55 }, lamps); }
      if (o.full) gl.disable(gl.BLEND);
      }, into = (f) => o.full && gl.bindFramebuffer(gl.FRAMEBUFFER, f), nobody = o.hollow, face = !nobody && !o.own; // hollow: the clothes with nobody in them. own: she does not see her own face and hair
      into(s?.one);
      if (!nobody && !o.full) skin();
      if (face) { eyes(); if (!o.full) tears(); strands(); }
      if (o.wear === "costume" || o.wear === "plain") garments.draw(mode, { only: o.wear === "plain" ? "Underwear" : null, level: o.level || 0, thin: o.thin, rig: rigT, soil: [wet, v.mud, v.soot, character.costume.dust], mudColour: o.mudColour }, lamps);
      const d = game.programs[mode]; if (d) { gl.useProgram(d.program); lamps(d); }
      if (o.wear === "dress") game.draw(d, "dress", stand, light.state, true);
      if (o.hair === "game") game.draw(d, "hair", stand, light.state, true);
      if (!nobody && o.full) { into(s.many); skin(); into(s.one); if (face) tears(); }
    }
    gl.bindVertexArray(null); if (o.forward) return;
    // ---- one picture out of many samples
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, s.many);
    s.flat.forEach((f, i) => { gl.readBuffer(gl.COLOR_ATTACHMENT0 + i); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, f.b); gl.blitFramebuffer(0, 0, o.w, o.h, 0, 0, o.w, o.h, gl.COLOR_BUFFER_BIT, gl.NEAREST); });
    if (o.over) { gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, s.deepF); gl.blitFramebuffer(0, 0, o.w, o.h, 0, 0, o.w, o.h, gl.DEPTH_BUFFER_BIT, gl.NEAREST); }
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [...s.from, gl.DEPTH_ATTACHMENT]);
    gl.activeTexture(gl.TEXTURE0 + settings.unit);
    for (const f of s.flat) if (f.deep) { gl.bindTexture(gl.TEXTURE_2D, f.t); gl.generateMipmap(gl.TEXTURE_2D); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, o.into || null); gl.viewport(o.x, o.y, o.w, o.h); gl.disable(gl.DEPTH_TEST);
    if (o.over) { gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
    const u = finish[mode]; gl.useProgram(u.program);
    if (o.full) { ["over", "colour", "lit", "travel"].forEach((n, i) => bind(gl, u, n, s.flat[i].t)); gl.uniform4f(u.frame, o.w, o.h, o.focal || o.h / (2 * Math.tan(o.fov / 2)), o.middle ?? 0); if (o.over) { bind(gl, u, "deep", s.deepT); gl.uniform1f(u.beyond, o.beyond); } const taps = o.taps || 20; gl.uniform1i(u.taps, taps); gl.uniform2fv(u.fan, fans[taps]); } else bind(gl, u, "over", s.flat[0].t);
    gl.uniform1f(u.exposure, (o.exposure || 1) * light.state.exposure); gl.uniform1f(u.raw, o.over ? 2 : o.raw ? 1 : 0); gl.uniform1f(u.vignette, 0.35);
    // The finishing pass reads whole pixels of its own picture.
    if (u.origin) gl.uniform2f(u.origin, o.x, o.y);
    screen(gl);
    // Over a game's picture: where she is skin, the fourth number is left low, so that its film knows.
    if (o.full && o.over) { gl.uniform1f(u.raw, 3); gl.colorMask(false, false, false, true); gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA); screen(gl); gl.colorMask(true, true, true, true); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
  }
  /** Everything that takes long, one piece a picture: the table of colours, the shape, the skin's pictures. */
  async function paint() {
    character.step(0); const v = character.now;
    table(v, mixed && ["eu", "carotene", "base"].every((k) => mixed.v[k] === v[k]) ? mixed.t : undefined); await settings.easy();
    if (character.dirty.shape) { body.shape(character.shapeWeights()); character.dirty.shape = false; await settings.easy(); garments.fit(); await settings.easy(); if (!character.dirty.brows) brows.fit(); }
    reshape(v); await settings.breath();
    for (const g of bake.order) await bake.spread(v, g, settings.breath);
    character.dirty.bake = false;
  }
  /** For a change of clothes: heel and lacing first, then the cut, each in a picture of its own. */
  function shapeFor(heel, laced) { character.laced = laced ? 1 : 0; character.heelNow = heel ? 0.062 : null; body.shape(character.shapeWeights()); character.dirty.shape = false; recut = true; again = true; }
  function fitted() { garments.fit(); if (!character.dirty.brows) brows.fit(); recut = false; }
  /** Finer pictures of the skin while a game goes on. */
  async function refine(fine) { growing = true; job = null; try { await bake.grow({ ...character.now }, fine, settings.breath); } finally { growing = false; } }
  // ---- her clothes with nobody in them, for a picture of their own
  const HANGING = { relax: { amount: 1, swing: 0, middle: 0, lean: 0.02, out: 0.34, bend: 0.2, wrist: 0, turn: 0.3, curl: 1 } };
  /** They hang as they would on her: the body takes the shape they are cut for and stands still for a moment, and then everything is as it was. E: an engine() of their own. */
  function hung(E) {
    const { rig } = game, held = [rig.world.slice(), rig.bones.slice()], was = [character.laced, character.heelNow], other = was[0] !== 1 || was[1] !== 0.062;
    const shape = (laced, heel) => { character.laced = laced; character.heelNow = heel; body.shape(character.shapeWeights()); };
    if (other) shape(1, 0.062);
    rig.clear(); rig.mix("Idle_Loop", 0, 1); rig.settle(); rig.chain(); bearing(HANGING, character.look, 0); rig.skin();
    const bones = body.pose(rig.bones).slice(), legs = limbs().filter((l) => l[4]), middle = body.frame("hips").at.slice(), feet = ["left", "right"].map((s) => body.frame(s + "_foot").at.slice()), own = garments.again(E, bones);
    if (other) { shape(...was); again = true; }
    rig.world.set(held[0]); rig.bones.set(held[1]);
    const T = texture(gl, gl.RGBA32F, 3, 3, { min: gl.NEAREST, mag: gl.NEAREST }), rows = new Float32Array(36), look = character.costume, clean = [0, 0, 0, 0], one = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], before = own.cloth.p.slice(),
      fall = (dt, rate, settle) => own.cloth.step(dt, bones, legs, { live: true, wind: [0, 0], middle, ride: { vx: 0, vy: 0, w: rate }, settle, rounds: 4 }),
      onto = (x, y) => [0, 1, 2].flatMap((r) => [0, 1, 2, 3].map((c) => x[r * 4] * y[c] + x[r * 4 + 1] * y[4 + c] + x[r * 4 + 2] * y[8 + c] + (c === 3 ? x[r * 4 + 3] : 0))),
      carry = (at, each) => [one, ...(each || [one, one])].forEach((m, i) => rows.set(onto(at, m), i * 12));
    fall(0, 0, 240);
    return {
      /** Where her feet stood, left and right. */
      feet,
      /** The skirt swings when the whole is turned. rate: radians a second. Answers how far its points went, in metres. */
      swing(dt, rate) { before.set(own.cloth.p); fall(dt, rate); let far = 0; for (let i = 0; i < before.length; i++) far = Math.max(far, Math.abs(before[i] - own.cloth.p[i])); return far; },
      /** The box round some of them as they hang: [least, most]. */
      span(on, each) { carry(one, each); return own.span(rows, on); },
      /** Where they are seen: twelve numbers, row by row, and the same for what belongs to each foot. */
      place(at, each) {
        carry(at, each);
        gl.activeTexture(gl.TEXTURE0 + settings.unit); gl.bindTexture(gl.TEXTURE_2D, T); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 3, 3, gl.RGBA, gl.FLOAT, rows);
        garments.sheetOf(own.cloth.p, look, 1, 0, own, at);
      },
      get fine() { return garments.fine; },
      /** Into the depth buffer that is bound. on: which of the clothes. */
      mask(lens, on) { garments.draw("mask", { on, of: own, level: 0, rig: T, lens }); },
      /** Into the frame buffer that is bound. o: { on, block: as in draw(), light: a state as light.js keeps it, fine } */
      draw(o) {
        gl.bindBuffer(gl.UNIFORM_BUFFER, ubo); gl.bufferSubData(gl.UNIFORM_BUFFER, 0, o.block); gl.bindBufferBase(gl.UNIFORM_BUFFER, settings.block, ubo);
        garments.draw(o.fine && garments.fine ? "full" : "light", { on: o.on, of: own, level: 0, rig: T, soil: clean }, (u) => lamps(u, o.light));
      },
    };
  }
  /** Gives back the memory of the pictures she was drawn into. */
  function release() { for (const s of sets.values()) s.drop(); sets.clear(); }
  return { hung, refine, release, get samples() { return most(); }, outline, shapeFor, fitted, paint, hips: () => ride.toWorld(body.frame("hips").at), brow: () => add(eyeW.mid, eyeW.frame.front, -0.045), headMatrix: () => headRows, garments, hair, brows, gl, timer, light, bake, game, step, shadows, draw, stand, body, triangles: () => ({ now: Object.values(body.plan.counts).reduce((a, b) => a + b, 0), body: body.plan.counts, game: game.triangles }), eyeState: () => eyeState, lookAt, sub, norm, cross, dot };
}
