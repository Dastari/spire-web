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
    "Raise lamp": ["Idle_Torch_Loop"],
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

function createWalker(rig, ground) {
  const clips = rig?.clips || {};
  const w = {
    x: 0, y: 0, z: 0, ground: 0, floor: 0, yaw: 0,
    speed: 0,        // metres a second over the ground
    crouch: false, formal: false, lamp: false,
    hop: 0, rising: 0, airborne: false,
    bones: rig?.bones, torch: null, flame: [5.2, 4.3, 2.3],
    playing: "",
  };
  let phase = 0, clock = 0, low = 0, lampK = 0, formal = 0, pace = 0,
    lead = 0;
  const feet = { l: 0, r: 0 },
    down = { l: true, r: true };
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
      const creep = 0.75 * length("Crouch_Fwd_Loop") * 1.35;
      stride = (sum ? stride / sum : 1.3) * (1 - low) + creep * low;
      phase = (phase + (pace * dt) / stride) % 1;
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
    rig.overlay("Idle_Torch_Loop", clock % length("Idle_Torch_Loop"), lampK * (1 - 0.9 * taken));
    rig.chain();

    // ---------------------------------------------------------- the feet
    const free = w.airborne || w.seat ? 0 : Math.max(0, 1 - taken * 1.2),
      c = Math.cos(w.yaw), s = Math.sin(w.yaw);
    let drop = 0;
    for (const side of ["l", "r"]) {
      const f = rig.spot(rig.id["ball_" + side]),
        h = free ? ground(w.x + c * f[0] + s * f[1], w.y - s * f[0] + c * f[1], w.ground) : null,
        lifted = f[2] - 0.015; // the ball of a resting foot
      // A foot is heard when it comes down.
      if (lifted > 0.075) down[side] = false;
      else if (lifted < 0.045 && !down[side]) {
        down[side] = true;
        if (w.speed > 0.3 && free > 0.5) w.heard?.("step");
      }
      const to = h === null ? 0 : Math.max(-0.32, Math.min(0.32, h - w.ground));
      feet[side] = ease(feet[side], to * free, 16);
      drop = Math.min(drop, feet[side]);
    }
    lead = ease(lead, drop, 14);
    if (Math.abs(lead) > 0.002) rig.sink(lead);
    for (const side of ["l", "r"]) {
      const rise = feet[side] - lead;
      if (Math.abs(rise) > 0.004) rig.plant(side, rise);
    }
    // The lamp hangs from the raised hand.
    if (lampK > 0.05) {
      const h = rig.spot(rig.id.middle_01_r);
      const flicker = 0.93 + 0.05 * Math.sin(clock * 23) + 0.03 * Math.sin(clock * 41 + 1);
      w.torch = [
        w.x + c * h[0] + s * (h[1] + 0.06),
        w.y - s * h[0] + c * (h[1] + 0.06),
        w.z + w.hop + h[2] + 0.12,
      ];
      w.flame = [5.2, 4.3, 2.3].map((v) => v * lampK * flicker);
    } else w.torch = null;
    rig.skin();
  }
  /** What the renderer needs. */
  const pose = (ghost) =>
    rig && {
      x: w.x, y: w.y, z: w.z + w.hop, yaw: w.yaw,
      bones: rig.bones, torch: w.torch, flame: w.flame,
      base: w.z, floor: w.floor, ghost,
    };
  const busy = () => !!now && !now.free;
  return Object.assign(w, { play, release, jump, roll, drift, update, pose, busy, finish });
}
