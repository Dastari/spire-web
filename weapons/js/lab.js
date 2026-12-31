// The lab: the weapon on a turntable, in the hand and at the eye. Everything on
// screen is drawn in the canvas.
"use strict";
(() => {
  const k = kit, canvas = document.querySelector("canvas"), gl = canvas.getContext("webgl2", { antialias: false, alpha: false, depth: false, powerPreference: "high-performance" });
  const RAD = Math.PI / 180, MIRROR = [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], HIGH = 0.232, EYE = [0, 1.62, 0];
  const now = { view: "turn", mood: "noir", map: 0, net: false, speed: 1, level: 0, spin: true, panel: null, orbit: { turn: [2.62, 0.30, 0.62], hand: [2.35, 0.12, 0.85], ammo: [0.5, 0.62, 0.62] }, aim: { turn: [0, 0, 0], hand: [0, 0, 0], ammo: [0, 0, 0] }, table: 0, still: false, time: 0, shapes: true };
  let arms, room, gun, facts, falling, smoke, last = 0, pose = null, dirty = true, dragging = null, clock = null, cost = 0, handAt = null, seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647, clampTo = (x, a, b) => Math.min(b, Math.max(a, x));

  // ------------------------------------------------------------- what happens
  const inHand = () => now.view === "hand" || now.view === "eye";
  const world = () => inHand() ? M.mul(M.put(EYE), pose.gun) : now.view === "turn" ? M.all(M.put([0, HIGH, 0], Q.axis([0, 1, 0], now.table)), M.put([0.150, 0, 0])) : null;
  function go(name) { // hands are only there in the hand
    if (["reload", "cock", "check", "inspect", "draw", "holster"].includes(name) && !inHand()) look("hand");
    if (now.view === "ammo") look("hand"); gun.play(name); ui.update();
  }
  function look(view) { now.view = view; falling.list.length = 0; smoke.list.length = 0; ui.update(); }
  function hear(name, more) {
    dirty = true; ui.update(); if (!arms || now.view === "ammo") return; pose = gun.look(); const m = world();
    if (name === "shot") smoke.shot(M.point(m, [0.004, 0, 0]), V.unit(M.way(m, [1, 0, 0])), M.point(m, facts.rig.points.port.at), V.unit(M.way(m, [0, 1, 0])));
    falling.hear(name, more, gun, pose, m, random);
  }

  function advance(dt) {
    if (!gun || now.still) return; const d = dt * now.speed, n = Math.max(1, Math.ceil(d / 0.004)); now.time += d;
    for (let i = 0; i < n; i++) { pose = gun.step(d / n); if (now.view !== "ammo") { const m = world(); smoke.step(d / n, M.point(m, [0.003, 0.002, 0]), gun.heat); } falling.step(d / n); }
    if (now.view === "turn" && now.spin && !dragging) now.table += dt * 0.32;
  }

  // ------------------------------------------------------------- light and camera
  const LAMPS = { // the same places as the panes in `room`
    noir: { lamps: [[[-0.30, 0.84, -0.46], 1.45, 6, [21, 13.6, 7.2]], [[0.42, 0.38, 0.86], 1.7, 6, [3.2, 4.2, 6.2]], [[-0.62, 0.05, 0.78], 1.1, 5, [0.34, 0.030, 0.018]], [[-0.93, 0.2, 0.32], 1.2, 5, [1.3, 1.75, 2.6]]], room: 1, light: 1.0, ground: [0.0007, 0.0008, 0.0011] },
    neutral: { lamps: [[[-0.25, 0.8, -0.55], 1.7, 9, [22, 21.4, 20.4]], [[0.3, 0.25, 0.92], 1.7, 9, [7.5, 7.8, 8.4]], [[-0.95, 0.2, -0.3], 1.6, 9, [5.4, 5.2, 5.0]], [[0.6, 0.7, -0.4], 1.8, 9, [5, 5, 5.2]]], room: 0.62, light: 0.92, ground: [0.052, 0.052, 0.055] },
  };
  function camera() {
    const w = room.w, h = room.h; let from, at, fov, near = 0.02;
    if (now.view === "eye") { from = EYE; const a = gun.stance.x[0] > 0 && gun.aim ? 1 : 0; now.zoom = (now.zoom ?? 0) + (a - (now.zoom ?? 0)) * (now.still ? 1 : 0.12); fov = (50 - 12 * now.zoom) * RAD; const k = gun.kick.x; const p = (k[3] * 0.22) * RAD, y = (k[4] * 0.22) * RAD; at = V.add(from, [Math.cos(p) * Math.cos(y), Math.sin(p), -Math.sin(y)]); near = 0.03; if (now.lookAt) { from = now.lookAt[0]; at = now.lookAt[1]; } }
    else {
      const [yaw, pitch, far] = now.orbit[now.view], pan = now.aim[now.view], c = now.view === "turn" ? V.add([0, HIGH - 0.03, 0], pan) : now.view === "ammo" ? V.add([0, 0.012, 0], pan) : V.add(handAt, pan); at = c;
      from = V.add(c, [Math.sin(yaw) * Math.cos(pitch) * far, Math.sin(pitch) * far, Math.cos(yaw) * Math.cos(pitch) * far]); if (from[1] < 0.02) from[1] = 0.02; fov = 28 * RAD;
    }
    const aspect = w / h; if (aspect < 1.15 && now.view !== "eye") fov = 2 * Math.atan(Math.tan(fov / 2) * 1.15 / aspect); const seen = M.look(from, at), farest = 14, lens = M.lens(fov, aspect, near, farest);
    return { from, eye: M.mul(lens, seen), right: [seen[0], seen[4], seen[8]], up: [seen[1], seen[5], seen[9]], near, far: farest, tan: [Math.tan(fov / 2) * aspect, Math.tan(fov / 2)], fov };
  }

  // ------------------------------------------------------------- the picture
  function paint() {
    const w = canvas.width, h = canvas.height; room.size(w, h); pose = pose || gun.look(); const mood = LAMPS[now.mood], m = world(), level = +now.level;
    const target = now.view === "ammo" ? [0, 0.01, 0] : M.point(m, [-0.16, -0.04, 0]); if (now.view === "hand") { handAt = handAt && !now.still ? V.mix(handAt, V.add(M.at(M.mul(m, M.put([-0.19, -0.07, 0.01]))), [0, 0, 0]), 0.08) : V.add(M.at(M.mul(m, M.put([-0.19, -0.07, 0.01]))), [0, 0, 0]); }
    const centre = now.view === "hand" ? handAt : now.view === "eye" ? V.add(EYE, [0.36, -0.2, 0.05]) : target, view = { ...camera(), mood: now.mood === "noir" ? 0 : 1, room: mood.room, show: now.map, grain: now.still ? 3 : (now.time * 60) % 97, heat: gun.heat, close: level === 0 ? 1 : 0, dark: room.dark, fold: 1, ground: mood.ground, ambient: now.mood === "noir" ? 0.012 : 0.25 };
    view.lamps = mood.lamps.map(([d, far, reach]) => [...V.mad(centre, V.unit(d), far), reach]); view.hues = mood.lamps.map((l) => l[3]);
    const muzzle = m ? M.point(m, [0, 0, 0]) : [0, 0, 0], way = m ? V.unit(M.way(m, [1, 0, 0])) : [1, 0, 0], lit = m ? pose.flash : 0; view.lamps.push([...V.mad(muzzle, way, 0.05), lit > 0 ? 4.5 : 0]); view.hues.push([2.6 * lit, 1.35 * lit, 0.5 * lit]);
    const key = view.lamps[0].slice(0, 3), dist = V.len(V.sub(key, centre)), wide = now.view === "ammo" ? 0.33 : 0.43; view.aim = V.unit(V.sub(centre, key)); view.cast = M.mul(M.lens(2 * Math.asin(wide / dist), 1, Math.max(0.05, dist - 0.75), dist + 2.4), M.look(key, centre, Math.abs(view.aim[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0]));

    // what there is to draw
    const list = [], gloves = [], show = (part, at, l = level) => list.push([part, at, l]);
    const magazine = (at, size, rounds, lift = 0) => { const s = gun.stack(rounds, 4, lift); show("mag" + size, { mag: at, follower: M.mul(at, s.follower) }); for (const r of s.rounds) show("round", M.mul(at, r)); };
    if (m) {
      const at = {}; for (const [n, x] of Object.entries(pose.nodes)) at[n] = M.mul(m, x); show("gun", at);
      const lastKick = gun.chamber || pose.live; if (pose.mag && (inHand() || pose.magState === "gun")) magazine(M.mul(m, pose.mag), gun.size, pose.rounds, pose.lift);
      if (lastKick && pose.live) show(pose.live.kind, M.mul(m, pose.live.at));
      if (inHand()) for (const [side, hand] of Object.entries(pose.hands)) gloves.push(...glove(side, hand, m));
    } else shelf(show, magazine);
    for (const o of falling.list) { const at = M.mul(M.put(o.p, o.q), o.kind === "mag" ? M.one() : M.put([-o.half - o.from, 0, 0])); if (o.kind === "mag") magazine(M.mul(at, M.back(gun.middle(o.big))), o.big, o.rounds); else show(o.kind, at, o.age < 1.2 ? level : Math.max(level, 1)); }

    if (now.hide) list.length = gloves.length = 0;
    const ground = now.view === "turn" ? [["table", M.one()], ["disc", M.put([0, 0, 0])], ["stand", M.put([0, 0, 0], Q.axis([0, 1, 0], now.table))]] : now.view === "ammo" ? [["table", M.one()]] : [["street", M.one()], ["wall", M.one()]];
    room.startShadow(); arms.begin(view, true); for (let i = 0; i < (now.times || 1); i++) { for (const [p, at, l] of list) arms.draw(p, at, l); for (const g of gloves) arms.glove(...g); } if (now.view === "turn") room.things(view, ground.slice(1), true);
    room.start(now.map ? [0.006, 0.006, 0.007] : mood.ground); if (now.view !== "hand" || now.map === 0) room.things(view, ground, false); arms.begin(view); if (now.net) { gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1, 1); }
    if (now.times) gl.depthFunc(gl.LEQUAL); for (let i = 0; i < (now.times || 1); i++) { arms.count = 0; for (const [p, at, l] of list) arms.draw(p, at, l); for (const g of gloves) arms.glove(...g); } now.tris = arms.count;
    if (now.net) { gl.disable(gl.POLYGON_OFFSET_FILL); arms.begin({ ...view, show: 8 }); for (const [p, at, l] of list) if (p !== "round" || list.length < 40) arms.wires(p, at, l); }
    room.resolve(); gl.bindFramebuffer(gl.FRAMEBUFFER, room.open); room.breath.draw(view, m && { at: muzzle, way, up: V.unit(M.way(m, [0, 1, 0])), power: pose.flash ** 0.55 * 1.9, seed: pose.flashSeed || 1, size: 0.066 * (0.8 + 0.4 * ((pose.flashSeed || 0) % 1)) }, now.map ? [] : smoke.instances(view.from));
    const hot = m ? project(view, M.point(m, [-0.03, 0.03, 0])) : [0, 0, 1]; room.develop(view, { time: now.time, light: mood.light * (now.light ?? 1), heat: now.map ? 0 : clampTo((gun.heat - 0.25) * 1.2, 0, 1), hot: [hot[0], hot[1], hot[2], 0], raw: now.map === 0 || now.map === 7 ? 0 : now.map === 1 ? 1 : 2 });
  }
  const project = (view, p) => { const e = view.eye, w = e[3] * p[0] + e[7] * p[1] + e[11] * p[2] + e[15], q = M.point(e, p); return [q[0] / w * 0.5 + 0.5, q[1] / w * 0.5 + 0.5, 0.055 / (w * view.tan[1])]; };

  const turnTo = (d) => { const u = V.unit(d), ax = V.cross([1, 0, 0], u), l = V.len(ax); return l < 1e-5 ? Q.one() : Q.axis(ax, Math.atan2(l, u[0])); };
  function glove(side, hand, m) { // the hand, a forearm that points to the elbow, and the arm above it
    const left = side === "left", s = left ? -1 : 1, wrist = M.mul(m, hand.at), at = M.at(wrist), shoulder = V.add(EYE, [-0.06, -0.20, 0.185 * s]), back = V.mul(V.unit(M.way(wrist, [1, 0, 0])), s), e = elbow(shoulder, at, [-0.35, -0.85, 0.42 * s], back), place = left ? M.mul(wrist, MIRROR) : wrist, d = M.way(M.back(wrist), V.sub(e, at)); if (left) d[0] *= -1;
    const up = turnTo(V.sub(e, shoulder)); return [[place, boneMatrices(arms.hand, hand.fingers, M.put([0, 0, 0], turnTo(d))), left], [M.mul(M.put(e, up), M.put([-0.277, 0, 0])), boneMatrices(arms.hand, hand.fingers), false, true]];
  }

  // the ammunition, laid out: [magazines, box, rounds, cases]
  function shelf(show, magazine) {
    const flat = (x, z, turn, big, rounds) => magazine(M.all(M.put([x, 0.0098, z], Q.mul(Q.axis([0, 1, 0], turn), Q.axis([1, 0, 0], Math.PI / 2))), M.back(gun.middle(big))), big, rounds);
    flat(-0.150, 0.000, 1.45, 20, 20); flat(-0.090, 0.004, 1.55, 20, 0); flat(-0.030, 0.026, 1.50, 10, 10); flat(0.022, 0.028, 1.62, 10, 0);
    const b = facts.box.size, open = M.put([0.128, 0, -0.030], Q.axis([0, 1, 0], -0.30)), shut = M.put([0.085, 0, -0.120], Q.axis([0, 1, 0], 0.16)); show("box", { tray: M.mul(open, M.put([-0.030, 0, 0])), sleeve: M.mul(open, M.put([0.012, 0, 0])) }); show("box", { tray: shut, sleeve: shut });
    for (const [i, s] of facts.box.spots.entries()) if (s[0] < 0.030 && i !== 7 && i !== 3) show("round", M.all(open, M.put([s[0] - 0.030, s[1], s[2]], Q.axis([0, 0, 1], -Math.PI / 2))), Math.max(1, +now.level));
    const lie = (x, z, a, roll, kind) => show(kind, M.put([x, 0.0043, z], Q.mul(Q.axis([0, 1, 0], a), Q.axis([1, 0, 0], roll)))), stand = (x, z, kind, r = 0) => show(kind, M.put([x, 0, z], Q.mul(Q.axis([0, 1, 0], r), Q.axis([0, 0, 1], Math.PI / 2))));
    stand(0.074, 0.052, "round"); stand(0.088, 0.060, "round", 1); stand(0.101, 0.050, "round", 2); lie(0.082, 0.082, 0.5, 0.4, "round"); lie(0.118, 0.078, -0.75, 1.9, "round"); lie(0.150, 0.054, 2.5, 3.1, "round"); lie(0.108, 0.098, 2.9, 0, "round");
    lie(-0.050, 0.104, 0.3, 0, "case"); lie(-0.020, 0.112, 2.2, 1, "case"); lie(0.006, 0.098, -0.9, 2, "case"); stand(0.034, 0.106, "case", 0.4); lie(0.052, 0.118, 1.5, 2, "case"); stand(0.146, 0.088, "case");
  }

  // ------------------------------------------------------------- interface
  const MAPS = [[0, "Lit"], [1, "Colour"], [2, "Roughness"], [3, "Metal"], [4, "Normal"], [5, "Height"], [6, "Shade"], [7, "Clay"]];
  const MOVES = [["shot", "Single shot"], ["burst", "Sustained fire"], ["last", "Last round"], ["dry", "Dry click"], ["reload", "Reload"], ["empty", "Reload from empty"], ["cock", "Cock"], ["check", "Check magazine"], ["selector", "Selector"], ["stock", "Stock"], ["inspect", "Inspect"], ["draw", "Draw"], ["holster", "Holster"]];
  let trigger = 0;
  const once = (seconds) => { trigger = seconds; gun.press(); };
  const act = {
    shot() { const s = gun.setting; if (s !== "1") gun.setting = "1"; once(0.12); }, burst() { gun.setting = "20"; once(1.2); },
    last() { gun.rounds = 2; gun.chamber = "round"; gun.locked = false; gun.setting = "20"; once(0.6); }, dry() { gun.chamber = null; if (gun.setting === "0") gun.setting = "1"; once(0.12); },
    reload() { if (gun.chamber !== "round") { gun.chamber = "round"; gun.locked = false; } if (gun.rounds >= gun.size) gun.rounds = Math.round(gun.size * 0.35); go("reload"); }, empty() { gun.rounds = 0; gun.chamber = null; gun.locked = true; go("reload"); },
    cock: () => go("cock"), check: () => go("check"), selector: () => go("selector"), stock() { go("stock"); }, inspect: () => go("inspect"), draw() { if (gun.drawn && !gun.clip) { gun.drawn = false; gun.stance.set(gun.stanceNow()); } go("draw"); }, holster: () => go("holster"),
  };
  const run = (name) => { if (now.view === "ammo") look("hand"); if (!inHand() && ["shot", "burst", "last", "dry"].includes(name)) now.spin = now.spin; act[name](); ui.update(); };
  const labelled = (label, ...kids) => box("gap-1.5", { key: label }, text(label, "text-sm text-dim"), kids);
  const pick = (label, value, options, onChange, more = {}) => labelled(label, k.segmented({ name: label, size: "sm", block: true, value, options, onChange: (v) => (onChange(v), ui.update()), ...more }));
  const moves = () => MOVES.map(([id, label]) => k.row({ key: id, label, on: gun.clip && { reload: "reload", empty: "reload empty", cock: "cock", check: "check", selector: "selector", inspect: "inspect", draw: "draw", holster: "holster", dry: "dry" }[id] === gun.clip.name, onPress: () => run(id), cls: "min-h-[32] py-1 text-sm" }));
  const settings = () => [
    pick("Hold", gun.hold, [["one", "One hand"], ["two", "Two hands"]], (v) => (gun.hold = v)),
    pick("Aim", gun.aim, [[false, "Low"], [true, "Raised"]], (v) => (gun.aim = v)),
    pick("Pace", gun.pace, [[0, "Stand"], [1, "Walk"], [2, "Run"]], (v) => (gun.pace = v)),
    pick("Magazine", gun.size, [[10, "10"], [20, "20"]], (v) => { gun.size = v; gun.rounds = Math.min(gun.rounds, v); }),
    pick("Rounds", null, [["less", "−"], ["more", "+"], ["all", "All"]], (v) => { gun.rounds = v === "all" ? gun.size : clampTo(gun.rounds + (v === "more" ? 1 : -1), 0, gun.size); if (gun.rounds && gun.locked && !gun.clip) { gun.locked = false; gun.chamber = "round"; gun.rounds--; } }),
    pick("Speed", now.speed, [[1, "1"], [0.5, "½"], [0.25, "¼"], [0.1, "⅒"]], (v) => (now.speed = v)),
    pick("Light", now.mood, [["noir", "Noir"], ["neutral", "Neutral"]], (v) => (now.mood = v)),
    pick("Detail", now.level, [[0, "0"], [1, "1"], [2, "2"]], (v) => (now.level = v)),
    labelled("Map", k.select({ name: "Map", size: "sm", value: now.map, options: MAPS, onChange: (v) => (now.map = v) })),
    k.toggle({ label: "Wireframe", on: now.net, onChange: (v) => (now.net = v) }), k.toggle({ label: "Turning", on: now.spin, onChange: (v) => (now.spin = v) }),
  ];
  const figures = (side = "items-end") => box(`${side} gap-1`, {}, box("flex items-baseline gap-2", {}, text(String(gun.rounds + (gun.chamber === "round" ? 1 : 0)), "text-5xl font-medium tabular leading-none"), text(`/ ${gun.size}`, "text-xl text-dim tabular")), box("flex gap-4 text-sm text-dim tabular", {}, text(gun.setting, "text-brass-4 font-medium"), text(`${facts.rate.game} / min`), text(`${facts.velocity} m/s`)), box("flex gap-4 text-xs text-dim tabular", {}, text(`${(now.tris || 0).toLocaleString("en")} triangles`), cost ? text(`${cost.toFixed(2)} ms`) : null));
  const views = () => k.segmented({ name: "View", value: now.view, options: [["turn", "Turntable"], ["hand", "Hand"], ["eye", "Eye"], ["ammo", "Ammunition"]], size: style.screen >= 2 ? "md" : "sm", onChange: look });
  const page = () => {
    if (!gun) return box("size-full"); if (now.bare) return box("size-full"); const wide = style.screen >= 3, name = k.title(facts.name, "text-xl");
    return box("absolute inset-0", {},
      wide ? [box("absolute left-0 top-0 bottom-0 w-[260] py-5 pl-5 gap-4", { key: "l" }, name, box("gap-0 -ml-3", {}, moves())), box("absolute right-0 top-0 w-[232] p-5 gap-3 max-h-full overflow-y-auto", { key: "r" }, settings()), box("absolute left-0 bottom-5 w-full flex justify-center", { key: "v" }, views()), box("absolute left-5 bottom-5", { key: "f" }, figures("items-start"))]
        : [box("absolute left-0 top-0 w-full p-4 flex items-center gap-2", { key: "t" }, box("flex-1", {}, name), k.button({ icon: "bolt", name: "Moves", variant: "ghost", onPress: () => (now.panel = "moves") }), k.button({ icon: "sliders", name: "Settings", variant: "ghost", onPress: () => (now.panel = "settings") })), box("absolute left-0 bottom-4 w-full px-4 gap-4", { key: "b" }, box("w-full items-end", {}, figures()), box("w-full flex justify-center", {}, views())),
          k.drawer({ open: now.panel === "moves", title: "Moves", width: "w-[280]", onClose: () => (now.panel = null) }, box("gap-0", {}, moves())), k.drawer({ open: now.panel === "settings", title: "Settings", width: "w-[280]", onClose: () => (now.panel = null) }, box("gap-3", {}, settings()))]);
  };

  // ------------------------------------------------------------- hands on it
  const mine = (e) => !ui.busy() && !ui.under(e.clientX, e.clientY).some((n) => n.p.onPress || n.p.drag || n.p.solid || n.s.scroll);
  canvas.addEventListener("pointerdown", (e) => { if (!gun || !mine(e)) return; canvas.focus(); canvas.setPointerCapture(e.pointerId); dragging = { id: e.pointerId, x: e.clientX, y: e.clientY, pan: e.button === 2 || e.shiftKey }; if (now.view === "eye") { if (e.button === 2) gun.aim = !gun.aim; else gun.press(); ui.update(); } });
  canvas.addEventListener("pointermove", (e) => {
    if (!dragging || dragging.id !== e.pointerId || now.view === "eye") return; const dx = e.clientX - dragging.x, dy = e.clientY - dragging.y; dragging.x = e.clientX; dragging.y = e.clientY; const o = now.orbit[now.view];
    if (dragging.pan) { const c = camera(), s = o[2] * 2 * c.tan[1] / innerHeight; now.aim[now.view] = V.add(now.aim[now.view], V.add(V.mul(c.right, -dx * s), V.mul(c.up, dy * s))); } else { o[0] -= dx * 0.006; o[1] = clampTo(o[1] + dy * 0.005, now.view === "hand" ? -1.2 : 0.02, 1.5); }
  });
  const let_ = (e) => { if (dragging?.id === e.pointerId) { dragging = null; if (now.view === "eye") gun.release(); } }; canvas.addEventListener("pointerup", let_); canvas.addEventListener("pointercancel", let_); canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  canvas.addEventListener("wheel", (e) => { if (!gun || now.view === "eye" || !mine(e)) return; e.preventDefault(); const o = now.orbit[now.view]; o[2] = clampTo(o[2] * Math.exp(e.deltaY * 0.0011), 0.09, 2.2); }, { passive: false });
  const KEYS = { f: "fire", r: "reload", c: "cock", v: "check", b: "selector", x: "stock", i: "inspect", h: "holster", g: "draw" };
  addEventListener("keydown", (e) => { const used = ui.key(e); if (used) { if (used !== "typing") e.preventDefault(); return; } if (e.repeat || e.ctrlKey || e.metaKey || !gun) return; const a = KEYS[e.key.toLowerCase()]; if (a === "fire") gun.press(); else if (a === "reload") act[gun.chamber === "round" ? "reload" : "empty"](); else if (a) run(a); else if (e.key === "q") { gun.aim = !gun.aim; ui.update(); } });
  addEventListener("keyup", (e) => { if (e.key.toLowerCase() === "f") gun?.release(); });

  // ------------------------------------------------------------- start
  const timer = gl.getExtension("EXT_disjoint_timer_query_webgl2"), asked = [], costs = [];
  function measure(f) { if (!timer || asked.length > 4) return f(); const q = gl.createQuery(); gl.beginQuery(timer.TIME_ELAPSED_EXT, q); f(); gl.endQuery(timer.TIME_ELAPSED_EXT); asked.push(q); while (asked.length && gl.getQueryParameter(asked[0], gl.QUERY_RESULT_AVAILABLE)) { const a = asked.shift(); if (!gl.getParameter(timer.GPU_DISJOINT_EXT)) { const t = gl.getQueryParameter(a, gl.QUERY_RESULT) / 1e6; costs.push(t); if (costs.length > 45) costs.shift(); cost = costs.length > 12 ? [...costs].sort((a, b) => a - b)[costs.length >> 1] : 0; } gl.deleteQuery(a); } }
  function frame(t) {
    requestAnimationFrame(frame); const dt = Math.min(0.1, (t - last) / 1000 || 0); last = t; fitCanvas(canvas); if (!gun || now.stop) return; step(dt); measure(paint); if (Math.floor(t / 400) !== clock) { clock = Math.floor(t / 400); ui.update(); } gl.disable(gl.DEPTH_TEST); ui.frame(t);
  }
  function step(dt) { if (trigger > 0 && !now.still) { trigger -= dt * now.speed; if (trigger <= 0) { gun.release(); } } advance(dt); }
  ui.show(() => box("size-full", {}, page()));
  const json = async (f) => (await fetch("data/" + f)).json();
  (async () => {
    const [f, poses, clips, a] = await Promise.all([json("skorpion.json"), json("poses.json"), json("moves.json"), Arms.load(gl, "data/"), type.load((w) => `../site/fonts/lowtown-${w}.woff2`)]);
    facts = f; arms = a; room = new Room(gl); room.stand([[0.150 - 0.062, HIGH - 0.0225, 0.0135], [0.150 - 0.236, HIGH - 0.1335, 0.0135]]); falling = new Falling(0); smoke = new Smoke(random); gun = new Handling(f, poses, clips); gun.on(hear); pose = gun.look();
    ui.start(canvas, gl); ui.touch = matchMedia("(pointer: coarse)").matches; requestAnimationFrame(frame);
    window.lab = { now, gun, act: run, look, facts, arms, falling, smoke, get room() { return room; }, step(s) { const was = now.still; now.still = false; for (let i = 0, n = Math.ceil(s / 0.008); i < n; i++) step(s / n); now.still = was; }, paint, ready: true };
  })().catch((e) => { window.failed = String(e.stack || e); console.error(e); });
})();
