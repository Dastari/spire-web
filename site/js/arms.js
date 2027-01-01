// The gun in her hands: when she draws, raises and fires it, how her arms and
// fingers follow, and what a shot does to the street. The gun itself, its
// magazines and its movements are in weapons.js (made by pipeline/arms.py).
//
// Two spaces meet here. The world has z up, and she faces (sin yaw, cos yaw).
// Her own directions are x to her right, y ahead, z up from her feet: the space
// of the skeleton in figure.js.
function createArms({ draw, me, stand, ammo, heard, rumble, damage = () => null }) {
  const rig = draw.rig, { V, Q, M } = typeof WEAPONS === "undefined" ? {} : WEAPONS;
  const mix = (a, b, k) => a + (b - a) * k, near = (dt, rate) => 1 - Math.exp(-dt * rate);
  let gun = null, // WEAPONS.Carried once it is here
    loading = null,
    now = null, // what the gun answered last
    owned = false, // it is among what she wears
    want = false, // it should be in her hand
    aim = null, // where she faces with it: { yaw, pitch, ready: not raised yet, own: tells where her eyes are, when we look through them }
    trigger = false,
    next = false, // asked to reload while the bolt was on its way: as soon as it is home
    pulled = false,
    raised = 0, // seconds since she raised it
    loose = 1, // 1: it hangs in her hand, 0: she holds it up
    lens = [0, 0, 1.62], // her eyes from her feet, in her own directions, without the bob of her steps
    lamp = false,
    kick = 0, climb = 0, /* rounds of a burst that still throw her hand off */
    glow = 0, // what the flashes throw on the street. It fades slowly, so a burst does not strobe
    spark = null, // where a shot has just struck
    taken = null, // the magazine on its way into the gun
    filling = null, // the one she fills from the box
    after = false; // and the others in her pockets after it
  const off = { left: [0, 0, 0], right: [0, 0, 0] }; // how far her real wrists are from the skeleton's
  const arms = { left: 0, right: 0 }; // how much of each arm the gun has
  const strikes = []; // shots that still have to land

  // ---------------------------------------------------------------- places
  /** From her own directions into the world and back, as matrices. */
  const place = () => {
    const c = Math.cos(me.yaw), s = Math.sin(me.yaw);
    return [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0, me.x, me.y, me.z + me.hop, 1];
  };
  const joint = (name) => rig.id[name];
  /** The turning part of a joint since the resting pose, in which her arms are
   * stretched out sideways, palms down. */
  const HOME = rig && typeof WEAPONS !== "undefined" && Object.fromEntries(Object.entries(rig.id).map(([name, j]) => {
    const m = Array.from(rig.inverse.slice(j * 16, j * 16 + 16)), back = M.back(m);
    return [name, back];
  }));
  const world = (name) => {
    const w = rig.world, o = joint(name) * 12;
    return [w[o], w[o + 4], w[o + 8], 0, w[o + 1], w[o + 5], w[o + 9], 0, w[o + 2], w[o + 6], w[o + 10], 0, w[o + 3], w[o + 7], w[o + 11], 1];
  };
  const turned = (name) => Q.of(M.mul(world(name), M.back(turnOnly(HOME[name]))));
  const turnOnly = (m) => [...m.slice(0, 12), 0, 0, 0, 1];
  function set(name, turn, at) {
    const m = M.mul(M.put([0, 0, 0], turn), turnOnly(HOME[name])), w = rig.world, o = joint(name) * 12;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) w[o + r * 4 + c] = m[c * 4 + r];
      w[o + r * 4 + 3] = at[r];
    }
  }
  const frame = (x, y, z) => Q.of([...x, 0, ...y, 0, ...z, 0, 0, 0, 0, 1]);
  const flat = (v, u) => V.sub(v, V.mul(u, V.dot(v, u)));

  // ---------------------------------------------------------------- an arm
  /** An arm is not raised alone. The collarbone goes up and forward with it, about a
   * fifth as far, and takes the shoulder blade along. `to`: where the wrist goes. */
  const SHOULDER = { up: 0.2, ahead: 0.16, from: 0.5 };
  function follow(t, k, to, on) {
    const S = rig.spot(joint("upperarm" + t)), way = V.unit(V.sub(to, S)),
      across = V.sub(rig.spot(joint("clavicle_r")), rig.spot(joint("clavicle_l"))), flat_ = Math.hypot(across[0], across[1]) || 1,
      front = [-across[1] / flat_, across[0] / flat_, 0],
      high = Math.max(0, Math.acos(Math.max(-1, Math.min(1, -way[2]))) - SHOULDER.from);
    rig.spin(joint("clavicle" + t), -k * SHOULDER.up * high * on, front);
    rig.twist(joint("clavicle" + t), -k * SHOULDER.ahead * Math.max(0, V.dot(way, front)) * on);
  }
  /** Bring a wrist to a matrix, in her own directions, and close the fingers.
   * `on`: how much of the way from how the arm was animated. */
  function hold(side, wrist, fingers, on, grip = on) {
    const t = side === "left" ? "_l" : "_r", k = side === "left" ? -1 : 1; // which way is out
    if (!aim?.own) follow(t, k, V.sub(M.at(wrist), off[side]), on);
    const S = rig.spot(joint("upperarm" + t)), E = rig.spot(joint("lowerarm" + t)), H = rig.spot(joint("hand" + t)),
      a = V.len(V.sub(E, S)), b = V.len(V.sub(H, E));
    const was = turned("hand" + t), hand = Q.mix(was, Q.of(wrist), on), to = V.mix(H, V.sub(M.at(wrist), off[side]), on);
    // The elbow: where the clip has it, going over to where the wrist is nearly straight.
    const knuckles = V.mul(Q.turn(hand, [1, 0, 0]), k), hint = [0.55 * k, -0.45, -0.85],
      way = V.sub(to, S), far = V.len(way), u = V.unit(way), d = Math.min(far, (a + b) * 0.998),
      posed = V.unit(flat(V.sub(E, S), u)), free = V.unit(flat(V.sub(WEAPONS.elbow(S, to, hint, knuckles, a, b), S), u)),
      pole = V.unit(flat(V.mix(posed, free, on), u)),
      x = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - x * x)),
      elbow = V.add(S, V.add(V.mul(u, x), V.mul(pole, h))), end = V.add(S, V.mul(u, d));
    if (k > 0) Object.assign(arm, { reach: a + b, far });
    // Both bones bend about one hinge. At rest the arm points sideways and bends forward.
    const bone = (name, from, dest, half) => {
      const D = V.unit(V.sub(dest, from)), B = V.unit(flat(V.mul(pole, -1), D)), X = V.mul(D, -k),
        aimed = frame(X, V.cross(B, X), B), q = Q.mix(turned(name), aimed, on);
      // Mixing may have moved its end: swing it back on its line.
      const have = Q.turn(q, [-k, 0, 0]), c = V.cross(have, D), dot = V.dot(have, D);
      let out = Q.mul(Q.unit([...c, 1 + dot]), q);
      if (half) {
        // Part of what the hand turns, the forearm turns.
        const r = Q.mul(Q.back(out), hand), roll = 2 * Math.atan2(r[0], r[3]);
        out = Q.mul(out, Q.axis([1, 0, 0], Math.atan2(Math.sin(roll), Math.cos(roll)) * half * on));
      }
      set(name, out, from);
    };
    // The fingers as they were, seen from the hand.
    const back = Q.back(was), names = ["thumb", "index", "middle", "ring", "pinky"], kept = {};
    for (const f of names) for (const i of [1, 2, 3]) kept[f + i] = Q.mul(back, turned(`${f}_0${i}${t}`));
    bone("upperarm" + t, S, elbow);
    bone("lowerarm" + t, elbow, end, 0.55);
    set("hand" + t, hand, end);
    const g = gun.arms.hand, rad = Math.PI / 180, base = M.at(HOME["hand" + t]);
    for (const f of names) {
      let q = null, at = null, last = null;
      for (const i of [1, 2, 3]) {
        const name = `${f}_0${i}${t}`, rest = V.sub(M.at(HOME[name]), base);
        let r = Q.axis(g.curl[f], fingers[f][i] * rad);
        if (i === 1) r = Q.mul(Q.axis(g.spread[f], fingers[f][0] * rad), r);
        q = q ? Q.mul(q, r) : r;
        // The angles are those of a right hand. A left one is its mirror.
        const own = Q.mix(kept[f + i], k > 0 ? q : [q[0], -q[1], -q[2], q[3]], grip);
        at = last ? V.add(at, Q.turn(last.turn, V.sub(rest, last.rest))) : rest;
        last = { turn: own, rest };
        set(name, Q.mul(hand, own), V.add(end, Q.turn(hand, at)));
      }
      const tip = `${f}_04_leaf${t}`;
      if (tip in HOME) set(tip, Q.mul(hand, last.turn), V.add(end, Q.turn(hand, V.add(at, Q.turn(last.turn, V.sub(V.sub(M.at(HOME[tip]), base), last.rest))))));
    }
  }
  /** The wrist of an arm that hangs with a gun in it: it swings as the clip has
   * it, a little bent, the thumb ahead. In her own directions. */
  function hanging(slack) {
    const S = rig.spot(joint("upperarm_r")), E = rig.spot(joint("lowerarm_r")), H = rig.spot(joint("hand_r")), was = M.put(H, turned("hand_r"));
    if (slack < 0.002) return was;
    const a = V.len(V.sub(E, S)), b = V.len(V.sub(H, E)), u = V.unit(V.sub(E, S)),
      wave = Math.max(-0.6, Math.min(0.6, Math.atan2(u[1], -u[2]))) * 0.55 + 0.03, bend = 0.24 + Math.max(0, wave) * 0.5,
      line = (fore, out) => V.unit([out, Math.sin(fore), -Math.cos(fore)]),
      F = line(wave + bend, 0.1), wrist = V.add(S, V.add(V.mul(line(wave, 0.2), a), V.mul(F, b))),
      X = V.mul(F, -1), Z = V.unit(flat([-0.3, 0.95, 0], X)); // to the elbow, to the thumb
    return M.mix(was, M.put(wrist, frame(X, V.cross(Z, X), Z)), slack);
  }
  /** Where the gun is worn: at her right hip, muzzle down, moving with her hips. */
  function hip() {
    const p = rig.spot(joint("pelvis")), l = rig.spot(joint("thigh_l")), r = rig.spot(joint("thigh_r")),
      side = V.unit(V.sub(r, l)), ahead = V.unit([-side[1], side[0], 0]), mid = V.add(p, V.add(V.mul(side, HIP.out), V.add(V.mul(ahead, HIP.ahead), [0, 0, HIP.up])));
    // The gun's x is its muzzle, y its top, z its right.
    const x = V.unit(V.add([0, 0, -1], V.add(V.mul(ahead, HIP.lean), V.mul(side, HIP.flare)))), z = V.unit(flat(side, x));
    return M.put(V.mad(mid, x, 0.14), frame(x, V.cross(z, x), z)); // the muzzle is where its matrix is
  }
  const HIP = { out: 0.2, ahead: -0.045, up: 0.02, lean: 0.12, flare: 0.1 }; // metres from the middle of her hips to the middle of the gun

  // One hand on the gun: she stands sideways, that shoulder to what she aims at, so the arm is no beam out of
  // her middle. Her head turns to it and leans a little to the sights. Radians, metres.
  // Walking, her chest stands as far sideways as her legs leave it, but never square to it.
  const SIDEWAYS = { still: 0.85, least: 0.3, lean: 0.16, nod: 0.04, free: 0.1, straight: 0.975, bent: 0.93 };
  const arm = { reach: 1, far: 1 }; // how long her right arm is, and how far her hand is from her shoulder
  let sidelong = 0, // how far her chest is turned away from where she aims
    sights = 0; // how far her head has come to them
  function sighting(yaw) {
    // The resting pose stands upright along y and looks along z.
    const k = sights, at = Q.turn(turned("Head"), [0, 0, 1]), want = yaw - me.yaw,
      left = want - Math.atan2(at[0], at[1]), by = Math.atan2(Math.sin(left), Math.cos(left)) * k, way = [Math.sin(want), Math.cos(want), 0];
    rig.twist(joint("neck_01"), by * 0.4);
    rig.twist(joint("Head"), by * 0.6);
    rig.spin(joint("neck_01"), SIDEWAYS.lean * 0.4 * k, way);
    rig.spin(joint("Head"), SIDEWAYS.lean * 0.6 * k, way);
    rig.spin(joint("Head"), -SIDEWAYS.nod * k, [way[1], -way[0], 0]);
    // Turned so far, her other hand would hang in her thigh.
    rig.spin(joint("upperarm_l"), SIDEWAYS.free * k, [Math.sin(me.turn), Math.cos(me.turn), 0]);
  }

  // ---------------------------------------------------------------- each step
  /** Through her own eyes, looking steeply: her body is in the way below, and
   * above her arm runs out. The gun moves on ahead, or comes nearer. */
  function clear(eye, { yaw, pitch, ready }) {
    const s = Math.sin(pitch), c = Math.cos(pitch), on = ready ? Math.max(0, -s) * 0.16 : 0, in_ = Math.max(0, s) * (ready ? 0.1 : 0.16);
    return [eye[0] + Math.sin(yaw) * (on - in_ * c), eye[1] + Math.cos(yaw) * (on - in_ * c), eye[2] - in_ * s];
  }
  // The gun was made to be seen past her own eyes. From outside she works lower, before her chest.
  const STREET = { "one ready": { at: [0.33, -0.31, 0.1], turn: [4, 8, 5] }, "two ready": { at: [0.31, -0.33, 0.07], turn: [-4, 10, 7] }, "stock ready": { at: [0.27, -0.3, 0.115], turn: [-12, 8, 6] } };
  const FILLS = { own: { at: [0.27, -0.125, 0.005], turn: [30, 28, -4] }, street: null }; // where she holds a magazine while she fills it
  let stances = {};
  /** Called by the walker when her pose is made and before it is used. */
  me.hold = (dt) => {
    if (!gun || !owned) {
      now = null;
      arms.left = arms.right = 0;
      return arms;
    }
    const h = gun.gun, house = place(), clip = h.clip?.c;
    // ---- what the player wants
    if (filling && (trigger || (want && aim && !aim.ready))) stop();
    const out = want && !filling, leaving = !h.filling || h.filling.part === "away";
    if (out !== h.drawn && !h.busy && !h.cycle && (!out || leaving)) h.play(out ? "draw" : "holster");
    if (filling && !h.drawn && !h.busy && !h.filling) h.fill(ammo().get(filling)) || (filling = null);
    const busy = h.busy && !h.clip.soft;
    h.aim = !!aim && !aim.ready && h.drawn && !(busy && h.clip.c.left); // both hands work close to her
    raised = h.aim && !busy ? raised + dt : 0;
    Object.assign(h.moves.stances, aim?.own ? stances : STREET);
    Object.assign(h.moves.filling, aim?.own ? FILLS.own : FILLS.street);
    const pull = trigger && raised > 0.16 && !next;
    if (pull !== pulled) (pulled = pull) ? h.press() : h.release();
    if (next && !h.cycle) {
      next = false;
      if (h.drawn && better()) h.play("reload");
    }
    h.pace = me.speed < 0.15 ? 0 : me.speed < 2.6 ? 1 : 2;
    h.stride = me.stride;
    // One hand holds it. With the stock at her shoulder it takes both.
    h.hold = !lamp && (h.stock > 0.5 || h.clip?.name.startsWith("stock")) ? "two" : "one";
    // ---- how the gun is held: raised, up for a clip, or hanging
    const up = aim || h.cycle || (h.busy && !h.clip.c.holster);
    loose += ((up ? 0 : 1) - loose) * near(dt, up ? 11 : 6.5);
    const one = aim && !aim.ready && !aim.own && h.drawn && h.hold === "one", legs = one ? Math.atan2(Math.sin(me.yaw - aim.yaw), Math.cos(me.yaw - aim.yaw)) : 0,
      side = !one ? 0 : me.speed < 0.2 ? SIDEWAYS.still : Math.max(SIDEWAYS.least - 0.35 * Math.max(0, legs), Math.min(SIDEWAYS.still + 0.1, -legs));
    sidelong += (side - sidelong) * near(dt, 7);
    sights += ((one ? 1 : 0) - sights) * near(dt, 7);
    if (aim && sights > 0.004) sighting(aim.yaw);
    const eyes = rig.spot(joint("Head"));
    // Her eyes are ahead of that joint, on the side she looks to.
    const way = aim ? aim.yaw - me.yaw : 0;
    const want_ = [eyes[0] * mix(0.5, 1, sights) + Math.sin(way) * 0.085, eyes[1] + Math.cos(way) * 0.085, eyes[2] + 0.075 + off.eyes];
    lens = lens.map((v, i) => mix(v, want_[i], near(dt, i === 2 ? 9 : 14)));
    const eye = aim?.own ? clear(aim.own(), aim) : M.point(house, lens), facing = aim ? aim.yaw : me.yaw + (me.turn || 0);
    now = gun.step(dt, {
      eye, yaw: Math.PI / 2 - facing, pitch: aim ? aim.pitch : 0, floor: me.ground, hip: M.mul(house, hip()),
      carry: [M.mul(house, hanging(me.slack ?? 1)), loose * loose * (3 - 2 * loose)],
    });
    // ---- her arms
    const home = M.back(house);
    arms.right = me.parts.hands ? now.right.on : 0;
    arms.left = me.parts.hands ? now.left.on : 0;
    if (arms.right > 0.001) hold("right", M.mul(home, now.right.wrist), now.right.fingers, now.right.on);
    // Her arm is stretched out, and while she walks a little bent, to take up her steps.
    const out_ = STREET["one aim"];
    if (one && now.right.on > 0.9 && !busy) {
      const all = arm.reach * (me.speed < 0.2 ? SIDEWAYS.straight : SIDEWAYS.bent);
      out_.at[0] = Math.max(out_.least, Math.min(out_.least + 0.3, out_.at[0] + (all - arm.far) * near(dt, 4)));
    }
    if (arms.left > 0.001) hold("left", M.mul(home, now.left.wrist), now.left.fingers, now.left.on);
    kick *= Math.exp(-dt * 11);
    climb *= Math.exp(-dt * 5);
    glow = Math.max(glow * Math.exp(-dt * 7), now.flash ? 0.75 : 0);
    if (spark && (spark.left -= dt) <= 0) spark = null;
    for (let i = strikes.length - 1; i >= 0; i--) if ((strikes[i].wait -= dt) <= 0) land(...strikes.splice(i, 1)[0].at);
    return arms;
  };
  off.eyes = 0;

  // ---------------------------------------------------------------- cartridges
  /** She stops pressing them in. What is in stays in. */
  function stop() {
    filling = null;
    gun.gun.leave();
  }
  const better = () => ammo().better(gun.gun.rounds, gun.gun.size);

  // ---------------------------------------------------------------- shots
  const WATER = -2.52;
  /** Along the line of a shot to the first thing in its way. */
  function trace(from, way, far = 60) {
    const exact = damage()?.trace(from, way, far);
    if (exact !== undefined) return exact ? { at: exact.at, far: exact.far, on: exact.on } : { at: V.mad(from, way, far), far, on: null };
    let d = draw.clearance(...from, ...way, far, 0.1);
    if (d < far) {
      // The picture of the city is coarse. Halve the last step a few times.
      let a = Math.max(0, d - 0.14), b = d;
      for (let i = 0; i < 5; i++) {
        const m = (a + b) / 2;
        draw.filled(...V.mad(from, way, m)) ? (b = m) : (a = m);
      }
      d = a;
    }
    if (way[2] < -0.01) {
      // A floor is known exactly.
      for (let s = 0.3; s < Math.min(d + 0.6, far); s += 0.25) {
        const p = V.mad(from, way, s), z = stand(p[0], p[1], p[2] + 0.25);
        if (z !== null && p[2] <= z + 0.02) {
          d = s - (z + 0.02 - p[2]) / -way[2];
          break;
        }
      }
      const wet = (WATER - from[2]) / way[2];
      if (wet > 0 && wet < d) return { at: V.mad(from, way, wet), far: wet, on: "water" };
    }
    return { at: V.mad(from, way, d), far: d, on: d < far ? "stone" : null };
  }
  /** Through her own eyes: what lies under the dot in the middle, unless that is
   * too close for the gun to point at. */
  function covered() {
    const eye = aim.own(), c = Math.cos(aim.pitch), { at, far } = trace(eye, [Math.sin(aim.yaw) * c, Math.cos(aim.yaw) * c, Math.sin(aim.pitch)]);
    return far > 1.2 ? at : null;
  }
  function land(at, way, on, from) {
    if (damage()) {
      // Where it lands is asked again: what stood there may have fallen meanwhile.
      const hit = damage().shot(from, way);
      if (hit && ["iron", "painted", "tin", "enamel", "chrome"].includes(hit.on)) spark = { at: V.mad(hit.at, way, -0.03), left: 0.05 };
      return;
    }
    const p = WEAPONS.Carried.in(at), back = WEAPONS.Carried.in(way).map((v) => -v), j = (k) => (Math.random() - 0.5) * k;
    const puff = (speed, size, dense, life, grow) => gun.smoke.puff(p, V.add(V.mul(back, speed), [j(0.5), (on === "water" ? 1.6 : 0.3) + j(0.4), j(0.5)]), size, dense, life, grow);
    puff(1.6, 0.02, 0.2, 0.7, 0.16);
    puff(0.8, 0.03, 0.13, 1.3, 0.24);
    puff(2.6, 0.012, 0.16, 0.45, 0.1);
    if (on !== "water") spark = { at, left: 0.05 };
    heard("hit", { on }, at);
  }
  function happened(name, more, at) {
    if (name === "shot") {
      const { muzzle, way } = gun.end(), dot = aim?.own && covered(), at = dot ? V.unit(V.sub(dot, muzzle)) : way, s = gun.gun.facts.handling[gun.gun.hold].spread * (0.007 + 0.011 * climb),
        aimed = V.unit(V.add(at, [(Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s])), hit = trace(muzzle, aimed);
      if (hit.on) strikes.push({ wait: hit.far / gun.facts.velocity, at: [V.mad(hit.at, aimed, -0.03), aimed, hit.on, muzzle] });
      kick = Math.min(1.6, kick + 0.55);
      climb = Math.min(10, climb + 1);
      rumble(0.25, 0.6, 45);
    }
    const h = gun.gun;
    if (name === "pouch" && h.clip?.name.startsWith("reload")) {
      // Is there no better one any more, the old one goes back in.
      const got = better() && ammo().next(h.rounds, h.size);
      h.fresh = got ? got.rounds : h.rounds;
      if (got) h.size = got.size;
    }
    if (name === "loads" && !ammo().press(taken)) stop();
    if (name === "begins filling") taken = filling;
    if (name === "ends filling" && filling === taken) filling = (after && ammo().short) || null;
    heard(name, more, at);
  }

  return {
    arms, shoulder: SHOULDER, sideways: SIDEWAYS,
    /** How far her chest is turned to the left of where she aims, in radians. */
    /** One hand holds it out. */
    get single() { return sights > 0.3; },
    get sidelong() { return sidelong; },
    get gun() { return gun; },
    /** There is one, and she has it with her. */
    get ready() { return !!gun && owned; },
    /** Settles when the gun is here, if she has one. */
    get loading() { return loading || Promise.resolve(false); },
    get drawn() { return !!gun && owned && want; },
    get aiming() { return !!aim && !aim.ready && this.drawn; },
    /** The way her front has to face, if the gun asks for one. */
    get facing() { return aim && this.drawn ? aim.yaw : null; },
    /** Her eyes in the world. */
    get eyes() { return M.point(place(), lens); },
    get kick() { return kick; },
    /** Shots left, how many the magazine takes, how the gun is set, and how many she has besides. */
    get rounds() { return gun && [gun.gun.loaded, gun.gun.size, gun.gun.setting, ammo().spare]; },
    /** She presses cartridges into a magazine. */
    get filling() { return !!filling; },
    /** Fetch the gun when it is first needed. */
    load() {
      if (!rig || typeof WEAPONS === "undefined") return Promise.resolve(false);
      return (loading ||= WEAPONS.Carried.load(draw.gl, "").then((g) => {
        gun = g;
        FILLS.street = { at: g.gun.moves.filling.at, turn: g.gun.moves.filling.turn };
        // With that shoulder forward the hand gets further out.
        const { at: [out, ...at], turn } = g.gun.moves.stances["one aim"];
        STREET["one aim"] = { at: [out + 0.1, ...at], turn, least: out };
        stances = Object.fromEntries(Object.keys(STREET).map((k) => [k, g.gun.moves.stances[k]]));
        // One of them is in the chamber.
        const { size = 20, rounds = size } = ammo().inside || {};
        Object.assign(gun.gun, { drawn: false, keep: true, size, rounds: rounds - 1 });
        gun.share.left = gun.share.right = 0;
        gun.gun.stance.set(gun.gun.stanceNow());
        gun.on(happened);
        return true;
      }).catch((e) => (console.warn("The gun could not be drawn:", e), false)));
    },
    /** Flash and smoke, in pictures nobody sees. */
    rehearse: (on) => gun?.rehearse(on),
    /** What she has: the gun, and a lamp in her other hand. */
    carry(has, withLamp) {
      owned = has;
      lamp = withLamp;
      if (has) this.load();
      else {
        want = trigger = false;
        if (filling) stop();
      }
    },
    draw(on = !want) {
      if (!this.ready) return;
      if (filling) stop();
      want = on;
      next = false;
      if (!on) trigger = false;
    },
    /** Raise it that way, or let it sink again with nothing. */
    raise(way) { aim = way; },
    trigger(on) { trigger = on; },
    play(name, more) {
      if (name === "reload") return this.reload();
      if (!this.drawn || filling) return false;
      const g = gun.gun;
      if (name === "mode") return g.play("selector", { to: g.setting === "20" ? "1" : "20" });
      // Her other hand has to be free to open it.
      return !(name === "stock" && lamp && g.stock < 0.5) && g.play(name, more);
    },
    /** How it is held and set, for those who show it. */
    get handling() { return gun && { stock: gun.gun.stock > 0.5, setting: gun.gun.setting }; },
    /** The next magazine. Where magazines count and none in her pockets has more
     * than the one in the gun, she fills those from the box, one after another.
     * Once more: enough. */
    reload() {
      if (!this.ready) return false;
      const was = filling;
      if (was) stop();
      if (this.drawn && better()) return gun.gun.drawn ? gun.gun.play("reload") || (next = !!gun.gun.cycle) : true;
      const short = !was && ammo().short;
      return !!short && this.fill(short, true);
    },
    /** Fill a magazine from the box, and then the others too. */
    fill(id, all = false) {
      if (!this.ready || filling || !ammo().room(id)) return false;
      filling = id;
      after = all;
      return true;
    },
    /** Where a shot would land now. */
    mark() {
      if (!now) return null;
      const { muzzle, way } = gun.end();
      return trace(muzzle, way).at;
    },
    trace,
    /** For the renderer, once her body has taken the pose: where her real wrists
     * came out in the world, { at, turn: row by row }, and her eyes in her own
     * directions. Her arms are not as long as the skeleton's. The gun goes where
     * her hand is, but through her own eyes it stays with the picture. */
    settle(wrists, eyes) {
      if (!now) return;
      const home = M.back(place());
      for (const side of ["left", "right"]) off[side] = V.sub(M.point(home, wrists[side].at), rig.spot(joint("hand_" + side[0])));
      if (eyes) off.eyes = mix(off.eyes, eyes[2] - rig.spot(joint("Head"))[2] - 0.075, 0.1);
      const { at, turn: t } = wrists.right;
      if (gun.gun.drawn && !aim?.own) gun.settle(M.mul([t[0], t[3], t[6], 0, t[1], t[4], t[7], 0, t[2], t[5], t[8], 0, ...at, 1], M.back(turnOnly(HOME.hand_r))), arms.right * (1 - gun.away));
    },
    /** What the renderer has to draw, or null. */
    get shown() { return now && { gun, flash: now.flash, glow: glow > 0.01 && { at: V.mad(now.muzzle, now.way, 0.3), hue: [0.83 * glow, 0.43 * glow, 0.16 * glow] }, spark, up: gun.gun.drawn || !!gun.gun.clip || !!gun.gun.filling }; },
  };
}
