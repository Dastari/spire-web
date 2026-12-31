// Behaviour of the walker: which clips play, how they blend, and how it moves.
// Every clip in the pack is used here, most of them through MOVES.
const MOVES = {
  Everyday: {
    Talk: ["Idle_Talking_Loop"],
    Reach: ["Interact"],
    "Pick up": ["PickUp_Table"],
    Repair: ["Fixing_Kneeling"],
    Push: ["Push_Loop"],
    Sit: ["Sitting_Enter", "Sitting_Idle_Loop", "Sitting_Exit"],
    "Sit and talk": ["Sitting_Enter", "Sitting_Talking_Loop", "Sitting_Exit"],
    Drive: ["Driving_Loop"],
    Dance: ["Dance_Loop"],
  },
  Fight: {
    Jab: ["Punch_Jab"],
    Cross: ["Punch_Cross"],
    "Draw sword": ["Sword_Idle"],
    "Swing sword": ["Sword_Attack"],
    "Draw pistol": ["Pistol_Idle_Loop"],
    "Aim level": ["Pistol_Aim_Neutral"],
    "Aim high": ["Pistol_Aim_Up"],
    "Aim low": ["Pistol_Aim_Down"],
    Fire: ["Pistol_Shoot"],
    Reload: ["Pistol_Reload"],
    Conjure: ["Spell_Simple_Enter", "Spell_Simple_Idle_Loop", "Spell_Simple_Exit"],
    Cast: ["Spell_Simple_Enter", "Spell_Simple_Shoot", "Spell_Simple_Exit"],
  },
  Body: {
    "Hit in the chest": ["Hit_Chest"],
    "Hit in the head": ["Hit_Head"],
    Collapse: ["Death01"],
    "Tread water": ["Swim_Idle_Loop"],
    Swim: ["Swim_Fwd_Loop"],
    "Stand square": ["A_TPose"],
  },
};
// Stances keep playing until the walker sets off again.
const HELD = /_Loop$|Sword_Idle|Aim_|A_TPose/;
const GAITS = [
  ["Walk_Loop", 0.975],
  ["Jog_Fwd_Loop", 5.357],
  ["Sprint_Loop", 8.25],
];

// What carries a turn to the side and a look up or down: joint, share of the
// turn, share of a lifted chin. BOWED: how far up and down the two clips aim.
const BENT = [["spine_01", 0.3, 0], ["spine_02", 0.32, 0], ["spine_03", 0.3, 0.14], ["neck_01", 0.04, 0.3], ["Head", 0.04, 0.28]], BOWED = 1.22;

function createWalker(rig, ground) {
  const clips = rig?.clips || {};
  const w = {
    x: 0, y: 0, z: 0, ground: 0, floor: 0, yaw: 0,
    speed: 0,        // metres a second over the ground
    spin: 0,         // radians a second that something else than her legs turns her
    crouch: false, formal: false, lamp: false,
    turn: 0,         // how far her upper body is turned from her legs, to where she aims
    lean: 0,         // how far up she looks along the gun, or with her own eyes
    raised: false,   // she looks along it
    back: false,     // she walks backwards
    hold: null,      // whatever has her arms sets them, once she is posed: (dt) => how much of each
    slack: 1,        // how far the arms may hang by themselves
    stride: 0,       // how far she is through two steps, 0 to 1
    hop: 0, rising: 0, airborne: false,
    bones: rig?.bones, torch: null, flame: [5.2, 4.3, 2.3],
    parts: { feet: true, head: true, hands: true }, // what is worked out on top of the clips: feet on the floor, the look, arms that hold
    calm: { left: 1, right: 1 }, // how far each arm may hang by itself: when she stands or walks and has nothing in it
    playing: "",
  };
  let phase = 0, clock = 0, low = 0, lampK = 0, formal = 0, pace = 0,
    lead = 0;
  // Where each foot is held in the world while it bears weight. `k`: how much
  // of the hold is left, `z`: the floor under it, `lift`: a small step's arc.
  const leg = () => ({ held: false, down: true, x: 0, y: 0, yaw: 0, k: 0, ox: 0, oy: 0, oa: 0, z: null, step: 0 });
  const feet = { l: leg(), r: leg() };
  let bends = null, gaze = 0, twist = 0, tilt = 0, chin = 0, lastX = 0, lastY = 0;
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  let now = null;      // the action in charge
  const fading = [];   // earlier ones on their way out
  const length = (name) => clips[name]?.length ?? 0.5;

  function start(steps, options = {}) {
    if (now) fading.push(now);
    now = { steps, i: 0, t: 0, k: 0, ...options };
    w.playing = steps[0];
  }
  function finish() {
    if (now) fading.push(now);
    now = null;
    w.playing = "";
  }
  /** Play a list of clips. A trailing exit clip waits until it is asked for. */
  function play(steps, options) {
    if (!rig || w.airborne) return;
    start(steps, options);
  }
  const waiting = () => now && HELD.test(now.steps[now.i]);
  /** The player wants to move. True when the body is free to do so. */
  function release() {
    if (!now) return true;
    if (now.free) return true;
    if (now.steps[now.i] === "Death01") {
      finish();
      return true;
    }
    if (waiting()) {
      if (now.i + 1 < now.steps.length) {
        fading.push({ ...now });
        now = { ...now, i: now.i + 1, t: 0, k: 0 };
        w.playing = now.steps[now.i];
        return false;
      }
      finish();
      return true;
    }
    // Short gestures give way, whole-body moves run to their end.
    if (now.whole || now.steps.length > 1) return false;
    finish();
    return true;
  }
  function jump() {
    if (w.airborne || (now && !release())) return;
    w.airborne = true;
    w.rising = 4.1;
    w.heard?.("jump");
    start(["Jump_Start", "Jump_Loop"], { free: true, air: true });
  }
  function roll() {
    if (w.airborne || now?.whole) return;
    if (now && !release()) return;
    w.heard?.("roll");
    start(["Roll"], { whole: true, travel: clips.Roll?.travel });
  }

  /** Distance the current clip wants to cover this frame. */
  function drift(dt) {
    if (!now?.travel) return 0;
    const n = now.travel.length - 1,
      at = (t) => {
        const f = Math.min(1, t / length("Roll")) * n, i = Math.min(n - 1, Math.floor(f));
        return now.travel[i] + (now.travel[i + 1] - now.travel[i]) * (f - i);
      };
    return at(now.t + dt) - at(now.t);
  }

  function update(dt) {
    clock += dt;
    const ease = (v, to, rate) => v + (to - v) * Math.min(1, dt * rate);
    pace = ease(pace, w.speed, 9);
    if (pace < 0.02 && !w.speed) pace = 0;
    low = ease(low, +w.crouch, 9);
    lampK = ease(lampK, +w.lamp, 8);
    formal = ease(formal, +w.formal, 6);
    // Height off the floor.
    if (w.airborne) {
      w.rising -= 11.5 * dt;
      w.hop += w.rising * dt;
      if (w.hop <= 0) {
        w.hop = 0;
        w.airborne = false;
        w.heard?.("land");
        start(["Jump_Land"], { free: true, short: w.speed > 1 });
      }
    }
    if (!rig) return;
    // Actions move on by themselves, except the ones that hold.
    if (now) {
      now.t += dt * (now.rate || 1);
      now.k = Math.min(1, now.k + dt * (now.air ? 12 : 6.5));
      const name = now.steps[now.i], end = length(name);
      if (now.short && (now.t > 0.16 || w.speed > 2.5)) finish();
      else if (name === "Death01") now.t = Math.min(now.t, end);
      else if (HELD.test(name)) now.t %= end;
      else if (now.t >= end - (now.i + 1 < now.steps.length ? 0 : 0.16)) {
        if (now.i + 1 < now.steps.length) {
          fading.push({ ...now, t: end });
          now = { ...now, i: now.i + 1, t: 0, k: 0 };
          w.playing = now.steps[now.i];
        } else finish();
      }
    }
    for (let i = fading.length - 1; i >= 0; i--) {
      const f = fading[i], end = length(f.steps[f.i]);
      f.k -= dt * 6.5;
      f.t = HELD.test(f.steps[f.i]) ? (f.t + dt) % end : Math.min(end, f.t + dt);
      if (f.k <= 0) fading.splice(i, 1);
    }

    // ---------------------------------------------------------- the mixture
    bends ||= ["Down", "Up"].map((way) => rig.between("Pistol_Aim_Neutral", "Pistol_Aim_" + way, BENT.map(([name]) => name)));
    rig.clear();
    let taken = 0;
    const layers = [];
    for (const f of now ? [now, ...fading] : fading) {
      const k = Math.min(1 - taken, f.k * f.k * (3 - 2 * f.k));
      if (k <= 0) continue;
      layers.push([f.steps[f.i], f.t, k]);
      taken += k;
    }
    const base = 1 - taken;
    if (base > 0.001) {
      // Each gait is mixed so that the feet cover exactly the ground walked.
      const s = Math.min(pace, GAITS[2][1]),
        weights = [0, 0, 0];
      let idle = 0;
      if (s < GAITS[0][1]) {
        weights[0] = s / GAITS[0][1];
        idle = 1 - weights[0];
        weights[0] = Math.min(1, weights[0] * 1.6);
        idle = 1 - weights[0];
      } else {
        const i = s < GAITS[1][1] ? 0 : 1,
          k = Math.min(1, (s - GAITS[i][1]) / (GAITS[i + 1][1] - GAITS[i][1]));
        weights[i] = 1 - k;
        weights[i + 1] = k;
      }
      let stride = 0, sum = 0;
      GAITS.forEach(([name, v], i) => {
        stride += weights[i] * v * length(name);
        sum += weights[i];
      });
      const creep = 0.718 * length("Crouch_Fwd_Loop");
      stride = (sum ? stride / sum : 1.3) * (1 - low) + creep * low;
      phase = (phase + ((w.back ? -pace : pace) * dt) / stride + 1) % 1;
      w.stride = phase;
      const up = base * (1 - low), down = base * low;
      rig.mix("Idle_Loop", clock % length("Idle_Loop"), up * idle);
      rig.mix("Walk_Loop", phase * length("Walk_Loop"), up * weights[0] * (1 - formal));
      rig.mix("Walk_Formal_Loop", phase * length("Walk_Formal_Loop"), up * weights[0] * formal);
      rig.mix("Jog_Fwd_Loop", phase * length("Jog_Fwd_Loop"), up * weights[1]);
      rig.mix("Sprint_Loop", phase * length("Sprint_Loop"), up * weights[2]);
      const moving = Math.min(1, pace / 0.4);
      rig.mix("Crouch_Idle_Loop", clock % length("Crouch_Idle_Loop"), down * (1 - moving));
      rig.mix("Crouch_Fwd_Loop", phase * length("Crouch_Fwd_Loop"), down * moving);
    }
    for (const layer of layers) rig.mix(...layer);
    rig.settle();
    rig.overlay("Idle_Torch_Loop", clock % length("Idle_Torch_Loop"), lampK * (1 - 0.9 * taken), true);
    rig.chain();
    // Her upper body follows the gun, her legs the way she walks. Up and down
    // she bends as she does in the clips that aim there.
    twist = ease(twist, w.turn * (1 - taken), 14);
    tilt = ease(tilt, w.lean * (1 - taken), 12);
    // Bent low she lifts her head to see along it.
    chin = ease(chin, w.raised ? low * (1 - taken) : 0, 10);
    if (Math.abs(twist) + Math.abs(tilt) + chin > 0.003) {
      const way = bends[tilt < 0 ? 0 : 1], much = Math.min(1.1, Math.abs(tilt) / BOWED);
      BENT.reduce((at, [name, k, nod], i) => {
        at += twist * k;
        const c = Math.cos(at), s = Math.sin(at), [by, [x, y, z]] = way[i];
        rig.twist(rig.id[name], twist * k);
        rig.spin(rig.id[name], by * much, [c * x + s * y, c * y - s * x, z]);
        if (chin * nod > 0.002) rig.spin(rig.id[name], chin * nod, [c, -s, 0]);
        return at;
      }, 0);
    }

    // ---------------------------------------------------------- the gaze
    // Head, neck and chest share a look to where the player looks.
    const calm = Math.max(0, 1 - taken * 1.4),
      wanted = wrap((w.look ?? w.yaw + twist) - w.yaw - twist),
      seen = w.parts.head && Math.abs(wanted) < 2 ? Math.max(-1, Math.min(1, wanted)) : 0;
    gaze = ease(gaze, seen * calm * (w.speed > 0.1 ? 0.4 : 0.7), 3.2);
    if (Math.abs(gaze) > 0.004) {
      rig.twist(rig.id.spine_03, gaze * 0.18);
      rig.twist(rig.id.neck_01, gaze * 0.34);
      rig.twist(rig.id.Head, gaze * 0.48);
    }
    stand(dt, w.airborne || w.seat || !w.parts.feet ? 0 : Math.max(0, 1 - taken * 1.2), ease);

    w.slack += ((busy() || w.playing || w.crouch || w.airborne || w.speed > 2.2 ? 0 : 1) - w.slack) * Math.min(1, dt * 7);
    const has = w.hold?.(dt), free = (side) => 1 - Math.min(1, Math.max(0, has?.[side] || 0));
    w.calm = { left: w.slack * free("left") * (1 - Math.min(1, Math.max(0, lampK))), right: w.slack * free("right") };

    // The lamp hangs from her left hand.
    if (lampK > 0.05) {
      const h = rig.spot(rig.id.middle_01_l), c = Math.cos(w.yaw), s = Math.sin(w.yaw);
      const flicker = 0.95 + 0.035 * Math.sin(clock * 3.1) + 0.015 * Math.sin(clock * 7.3 + 1);
      w.torch = [
        w.x + c * h[0] + s * (h[1] + 0.06),
        w.y - s * h[0] + c * (h[1] + 0.06),
        w.z + w.hop + h[2] + 0.12,
      ];
      w.flame = [5.2, 4.3, 2.3].map((v) => v * lampK * flicker);
    } else w.torch = null;
    rig.skin();
  }
  /**
   * Legs that stand. A foot that comes down is held to its spot on the floor
   * until the stride lifts it, whatever the body does above it. In the air it
   * clears the stair ahead. Hips sink to whichever foot stands lower.
   */
  function stand(dt, free, ease) {
    const c = Math.cos(w.yaw), s = Math.sin(w.yaw),
      out = (f) => [w.x + c * f[0] + s * f[1], w.y - s * f[0] + c * f[1]],
      vx = (w.x - lastX) / dt, vy = (w.y - lastY) / dt,
      // Moved by something else than legs: a lift, a tram, a jump on the map.
      thrown = Math.hypot(w.x - lastX, w.y - lastY) > 0.5;
    lastX = w.x;
    lastY = w.y;
    // At a run contact is too short to hold on to.
    // Turned slowly she steps along; turned fast her feet go round with her.
    const grip = free * Math.max(0, Math.min(1, (4.6 - pace) / 2, 2.2 - Math.abs(w.spin) * 0.7)),
      still = w.speed < 0.05 && pace < 0.15;
    let drop = 0;
    const plans = [];
    for (const side of ["l", "r"]) {
      const f = feet[side], other = feet[side === "l" ? "r" : "l"],
        ankle = rig.spot(rig.id["foot_" + side]), ball = rig.spot(rig.id["ball_" + side]),
        [ax, ay] = out(ankle), [bx, by] = out(ball),
        lifted = ball[2] - 0.015; // the ball of a resting foot
      // A foot is heard when it comes down.
      if (lifted > 0.075) f.down = false;
      else if (lifted < 0.045 && !f.down) {
        f.down = true;
        if (w.speed > 0.3 && free > 0.5) w.heard?.("step");
      }
      if (thrown || free < 0.05) Object.assign(f, { held: false, k: 0, step: 0, z: null });
      // ------------------------------------------- hold on, or let go
      // The ball of the foot is what stays put. The heel rolls off over it.
      const bearing = lifted < 0.03;
      if (!f.held && bearing && grip > 0.05 && (f.step ? f.k <= 0.02 : f.k < 0.5)) {
        // It comes down where the leg has it now, leftovers included.
        const k = f.k * f.k * (3 - 2 * f.k);
        Object.assign(f, { held: true, x: bx + f.ox * k, y: by + f.oy * k, yaw: w.yaw + f.oa * k, k: 1, step: 0 });
      }
      if (f.held) {
        f.ox = f.x - bx;
        f.oy = f.y - by;
        f.oa = wrap(f.yaw - w.yaw);
        const stray = Math.hypot(f.ox, f.oy);
        if (!bearing || grip <= 0.05 || stray > (still ? 0.13 : 0.2) || Math.abs(f.oa) > 0.6) {
          // Turning on the spot she lifts one foot after the other.
          if (!still || !other.step) {
            f.held = false;
            f.step = still ? 1 : 0;
          }
        }
      }
      if (!f.held) {
        f.k = Math.max(0, f.k - dt * (f.step ? 4 : 5.5));
        f.step = f.step && f.k > 0 ? f.k : 0;
      }
      const k = f.held ? 1 : f.k * f.k * (3 - 2 * f.k),
        ox = f.ox * k * grip, oy = f.oy * k * grip;
      // ------------------------------------------- the floor below
      const at = (x, y) => (free ? ground(x + ox, y + oy, w.ground) : null) ?? w.ground,
        toe = at(bx, by), heel = at(ax, ay);
      let floor = lifted < 0.05 ? toe : Math.max(toe, heel);
      // On its way up a stair it rises before it reaches the step.
      if (!f.held && w.speed > 0.2) {
        const early = Math.min(0.13, 0.26 / w.speed);
        floor = Math.max(floor, at(bx + vx * early, by + vy * early));
      }
      floor = w.ground + Math.max(-0.34, Math.min(0.34, floor - w.ground));
      f.z = f.z === null ? w.z : ease(f.z, floor, f.held ? 26 : 17);
      const rise = (f.z - w.z) * free + (f.step ? Math.sin(Math.PI * f.step) * 0.045 : 0);
      drop = Math.min(drop, rise);
      // Back from the street to the body's own directions. The foot turns
      // about the ankle, so the ankle moves for the ball to stay.
      const turn = f.oa * k * grip, ct = Math.cos(turn), st = Math.sin(turn),
        fx = ball[0] - ankle[0], fy = ball[1] - ankle[1];
      plans.push([
        side, c * ox - s * oy + fx - (ct * fx + st * fy), s * ox + c * oy + fy - (ct * fy - st * fx), rise, turn, f,
      ]);
    }
    lead = ease(lead, drop, 14);
    if (Math.abs(lead) > 0.001) rig.sink(lead);
    for (const [side, x, y, rise, turn, f] of plans) {
      if (Math.abs(rise - lead) + Math.abs(x) + Math.abs(y) + Math.abs(turn) < 0.002) continue;
      // A leg stretched to its end lets go.
      if (rig.plant(side, [x, y, rise - lead], turn) > 0.05 && f.held) f.held = false;
    }
  }
  /** What the renderer needs. */
  const pose = (ghost) =>
    rig && {
      x: w.x, y: w.y, z: w.z + w.hop, yaw: w.yaw,
      bones: rig.bones, torch: w.torch, flame: w.flame, calm: w.calm, speed: w.speed,
      base: w.z, floor: w.floor, ground, ghost,
    };
  const busy = () => !!now && !now.free;
  return Object.assign(w, { play, release, jump, roll, drift, update, pose, busy, finish });
}
