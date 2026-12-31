const get = (id) => document.getElementById(id);
const canvas = document.querySelector("canvas");
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const CENTER = [7.85, 11.55];
const seconds = () => performance.now() / 1000;
/** A point given by distance from the column and angle, like the city plan. */
const polar = (r, a, z) => ({
  x: CENTER[0] - r * Math.sin(a),
  y: CENTER[1] + r * Math.cos(a),
  z,
});
const spot = (label, x, y, z, yaw, pitch) => ({ label, x, y, z, yaw, pitch });
const ringSpot = (label, r, a, z, turn, pitch) => ({
  label,
  ...polar(r, a, z),
  yaw: -a + turn,
  pitch,
});
const viewpoints = [
  spot("Market Walk", -0.19, -1.65, 0, 0.13, 0.055),
  spot("Bell Bridge", 8.5, 6.23, 0, -1.19, 0.06),
  spot("Lower Court", 4.95, 16.78, -2.1, -1.27, 0.09),
  spot("Wash Row", 14.36, 13.6, 0, 3.52, 0.04),
  ringSpot("The Quay", 30.2, 0.28, -1.94, 1.75, 0.05),
  ringSpot("The Promenade", 49.5, 0.65, 3.16, -1.45, 0.06),
  ringSpot("The Gallery", 53.4, 0.72, 8.26, -1.75, -0.08),
  ringSpot("The Skyway", 26, Math.PI / 3, 13.36, 0.12, -0.05),
  ringSpot("The Terraces", 70.5, 2.6, 8.26, -1.5, 0.08),
  ringSpot("The Warrens", 37.4, 0.62, 13.36, -1.57, -0.04),
  ringSpot("Crown Row", 37.9, 1.62, 18.46, 1.57, 0.02),
  ringSpot("The Rookery", 8.6, 4.85, 18.46, 1.45, 0.05),
  ringSpot("The High Row", 37.2, 3.32, 28.66, 1.45, 0.03),
];
// `state` is the street camera, `me` is the walker it follows.
const state = { ortho: 0, pitch: -0.55, yaw: 0, dist: 7.5, boom: 7.5 };
// How close and how far the street camera goes, and the overhead view's closest.
const NEAR = 5, FAR = 13, CLOSEST = 6.5;
// Metres a second. Shift runs, everything else walks.
const WALK = 1.6, RUN = 6.3, MARCH = 1.3, CREEP = 1.05;
// A camera that looks at the walker keeps between 30 and 60 degrees of tilt.
// Only the walker's own eyes may look level or up.
const STEEP = -Math.PI / 3, SHALLOW = -Math.PI / 6;
const tilt = (p) => clamp(p, STEEP, SHALLOW);
const ownEyes = () => state.dist < 0.7;
const nod = (p) => (ownEyes() ? clamp(p, -1.35, 1.2) : tilt(p));
const running = () => keys.has("ShiftLeft") || keys.has("ShiftRight");
let me = null;
const LEVELS = [
  [-1.94, "Quay and concourse"],
  [3.16, "The Promenade"],
  [8.26, "The Gallery"],
  [13.36, "The Warrens"],
  [18.46, "Crown Row"],
  [28.66, "The High Row"],
];
const districtView = {};
const touches = new Map();
const keys = new Set();
let overhead = true,
  zoom = 1,
  current = 0,
  drag,
  stickId,
  strafe = 0,
  advance = 0,
  riding = null,
  journey = null,
  drawing = null,
  busy = false,
  following = false, // the overhead view stays with the walker
  level = null, // chosen storey of the overhead view, or null for all of them
  glide = null; // zoom the overhead view is easing towards

// ------------------------------------------------------------- overhead view
function viewSize() {
  return Math.max(68, (89 * innerHeight) / innerWidth);
}
function groundLevel(x, y) {
  const r = Math.hypot(x - CENTER[0], y - CENTER[1]);
  for (const z of r < 27.6 ? [0, -2.1] : r < 45.2 ? [-1.94] : r < 66 ? [3.16] : [8.26]) {
    const h = cityNav.stand(x, y, z, 0.6);
    if (h !== null) return h;
  }
  return r < 27.6 ? 0 : r < 45.2 ? -1.94 : r < 66 ? 3.16 : 8.26;
}
function fit(settle = true) {
  get("power").setAttribute("aria-pressed", String(!!districtView.power));
  districtView.ortho = zoom * viewSize();
  const wide = clamp((districtView.ortho - 24) / 56, 0, 1);
  const ground =
    level !== null
      ? LEVELS[level][0]
      : following && me
        ? me.z
        : groundLevel(districtView.x, districtView.y);
  const to = districtView.power ? 24 : ground * (1 - wide) + 1.2 + 21 * wide;
  if (settle || districtView.z === undefined) districtView.z = to;
  else {
    const step = (to - districtView.z) * 0.12;
    if (Math.abs(step) > 0.002) districtView.z += step;
  }
  districtView.floor = ground;
  // Close to the street the view of it is kept clear. From high up nothing is cut.
  const open = 1 - clamp((districtView.ortho - 19) / 8, 0, 1);
  districtView.hero = open > 0 && !districtView.power ? [districtView.x, districtView.y, ground, 2.6 * open] : null;
  districtView.cap = level === null ? undefined : LEVELS[level][0] + 4.4;
}
/** Lift the upper storeys off the city, one at a time. */
function showLevel(by) {
  if (!overhead) switchCamera();
  const at = level === null ? LEVELS.length : level;
  const next = clamp(at + by, 0, LEVELS.length);
  level = next === LEVELS.length ? null : next;
  get("level").textContent = level === null ? "All levels" : LEVELS[level][1];
  get("up").disabled = level === null;
  get("down").disabled = level === 0;
  fit(false);
}
get("up").onclick = () => showLevel(1);
get("down").onclick = () => showLevel(-1);
function reset() {
  zoom = 1;
  glide = null;
  following = false;
  Object.assign(districtView, {
    power: false,
    x: 7.85,
    y: 11.55,
    yaw: 0.48,
    pitch: -0.755,
  });
  fit();
}
function magnify(amount) {
  glide = null;
  zoom = clamp(zoom * amount, CLOSEST / viewSize(), 1.55);
  fit();
}
function pan(dx, dy) {
  const { yaw, pitch, ortho } = districtView;
  const s = Math.sin(yaw),
    c = Math.cos(yaw),
    k = (2 * ortho) / innerHeight;
  dy /= -Math.sin(pitch);
  const x = districtView.x - 7.85 + k * (dy * s - dx * c);
  const y = districtView.y - 11.55 + k * (dy * c + dx * s);
  const limit = Math.max(1, Math.hypot(x, y) / 76);
  districtView.x = 7.85 + x / limit;
  districtView.y = 11.55 + y / limit;
}
function orbit(dt) {
  const held = (k) => +keys.has(k);
  districtView.yaw += dt * 1.42 * (held("ArrowRight") - held("ArrowLeft"));
  const rate = held("Minus") - held("Equal") + held("ArrowDown") - held("ArrowUp");
  if (rate) magnify(Math.exp(dt * rate));
  const moved = move(dt, districtView.yaw);
  if (moved && !following) {
    // Setting off brings the view down to the walker.
    following = true;
    districtView.power = false;
    if (level !== null) {
      level = LEVELS.length - 1;
      showLevel(1);
    }
    if (districtView.ortho > 17) glide = 10 / viewSize();
  }
  if (glide) {
    zoom *= Math.exp((Math.log(glide / zoom)) * Math.min(1, dt * 2.6));
    if (Math.abs(zoom / glide - 1) < 0.01) glide = null;
  }
  if (following) {
    const k = Math.min(1, dt * 7);
    districtView.x += (me.x - districtView.x) * k;
    districtView.y += (me.y - districtView.y) * k;
  }
  fit(false);
  get("needle").style.transform = "rotate(" + -districtView.yaw + "rad)";
}
function switchCamera() {
  overhead = !overhead;
  document.body.classList.toggle("overhead", overhead);
  get("switch").textContent = overhead ? "Walk streets" : "Overhead view";
  if (overhead) {
    // Rise from the walker instead of from wherever the view was left.
    Object.assign(districtView, { x: me.x, y: me.y, yaw: state.yaw, power: false });
    following = true;
    glide = null;
    zoom = 11 / viewSize();
    fit();
  } else {
    if (following) state.yaw = districtView.yaw;
    aim(0);
  }
  touches.clear();
  drag = null;
  keys.clear();
  advance = strafe = 0;
}
get("switch").onclick = switchCamera;
get("home").onclick = reset;
get("power").onclick = () => {
  if (overhead && districtView.power) {
    reset();
    return;
  }
  if (!overhead) switchCamera();
  following = false;
  Object.assign(districtView, {
    power: true,
    x: 7.85,
    y: 11.55,
    pitch: SHALLOW,
    yaw: 0.02,
  });
  zoom = Math.max(15.5, (13 * innerHeight) / innerWidth) / viewSize();
  fit();
};
get("focus").onclick = () => {
  if (districtView.power) reset();
  if (districtView.ortho < 18) {
    reset();
    return;
  }
  following = true;
  Object.assign(districtView, { x: me.x, y: me.y, pitch: -0.83 });
  zoom = CLOSEST / viewSize();
  fit();
};
get("plus").onclick = () => magnify(0.76);
get("minus").onclick = () => magnify(1 / 0.76);
addEventListener("resize", () => fit());
canvas.onwheel = (e) => {
  e.preventDefault();
  if (!overhead) {
    reachOut(clamp(e.deltaY * (e.deltaMode ? 0.05 : 0.0016), -0.5, 0.5));
    return;
  }
  const before = districtView.ortho;
  const z = districtView.z;
  magnify(
    Math.exp(clamp(e.deltaY * (e.deltaMode ? 0.045 : 0.0013), -0.44, 0.44)),
  );
  if (following) return;
  const k = 1 - before / districtView.ortho;
  // Keep the point under the pointer stationary as the camera lowers.
  const shift =
    ((z - districtView.z) * Math.cos(districtView.pitch) * innerHeight) /
    (2 * districtView.ortho);
  pan(
    (e.clientX - innerWidth * 0.5) * k,
    (e.clientY - innerHeight * 0.5) * k + shift,
  );
};
canvas.oncontextmenu = (e) => e.preventDefault();

// ------------------------------------------------------------- on foot
function settle(x, y, z) {
  const h = cityNav.stand(x, y, z, 0.7);
  Object.assign(me, { x, y, ground: h ?? z, z: h ?? z, hop: 0, airborne: false, vx: 0, vy: 0 });
  if (!cityNav.stairs()) me.floor = me.ground;
}
function jump(i) {
  current = (i + viewpoints.length) % viewpoints.length;
  const v = viewpoints[current];
  if (riding) leaveSeat();
  get("place").textContent = v.label;
  settle(v.x, v.y, v.z);
  me.yaw = v.yaw;
  Object.assign(state, { yaw: v.yaw, pitch: v.pitch });
  if (overhead) following = true;
  aim(0);
}
function step(dx, dy) {
  const n = Math.ceil(Math.hypot(dx, dy) / 0.08);
  for (let i = 0; i < n; i++) {
    for (const [ex, ey] of [
      [dx / n, 0],
      [0, dy / n],
    ]) {
      const h = cityNav.stand(me.x + ex, me.y + ey, me.ground, 0.44);
      if (h === null) continue;
      me.x += ex;
      me.y += ey;
      me.ground = h;
      if (!cityNav.stairs()) me.floor = h;
    }
  }
}
const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** Move the walker. Input is relative to whichever camera is in use, and the
 * body turns to face the way it goes. Returns whether the player is steering. */
function move(dt, yaw) {
  const on = (k) => +keys.has(k);
  const forward = on("KeyW") - on("KeyS") + advance,
    right = on("KeyD") - on("KeyA") + strafe,
    push = Math.min(1, Math.hypot(forward, right));
  if (push > 0.05) stopAuto();
  if (riding) ride(dt, push, yaw + Math.atan2(right, forward));
  else if (journey?.auto && !busy) follow(dt);
  else {
    let want = 0,
      heading = me.yaw;
    if (push > 0.05 && !busy && me.release()) {
      heading = yaw + Math.atan2(right, forward);
      // The touch stick runs when it is pushed to the rim.
      want = me.crouch ? CREEP : running() || Math.hypot(advance, strafe) > 0.94 ? RUN : me.formal ? MARCH : WALK;
    }
    const grip = me.airborne ? 1.6 : want ? 8 : 11,
      k = 1 - Math.exp(-dt * grip);
    me.vx += (Math.sin(heading) * want - me.vx) * k;
    me.vy += (Math.cos(heading) * want - me.vy) * k;
    const v = Math.hypot(me.vx, me.vy);
    if (v > 0.2)
      me.yaw += angle(Math.atan2(me.vx, me.vy) - me.yaw) * (1 - Math.exp(-dt * 13));
    const lunge = me.drift(dt),
      x = me.x,
      y = me.y;
    step(
      me.vx * dt + Math.sin(me.yaw) * lunge,
      me.vy * dt + Math.cos(me.yaw) * lunge,
    );
    // Legs follow the ground really covered, so a wall brings them to rest.
    me.speed = v < 0.05 || lunge ? 0 : Math.min(v, Math.hypot(me.x - x, me.y - y) / dt);
    if (!want && v < 0.05) me.vx = me.vy = 0;
  }
  if (!riding) {
    const rise = me.ground - me.z;
    me.z = Math.abs(rise) > 1.2 || Math.abs(rise) < 0.0005 ? me.ground : me.z + rise * Math.min(1, dt * 15);
  }
  me.lamp = lampWish ?? (overhead && following);
  me.update(dt);
  if (journey) track();
  offer();
  return push > 0.05;
}
/** Scroll or pinch. The camera never comes closer than a few paces. */
function reachOut(by) {
  if (!ownEyes()) state.dist = clamp(state.dist * Math.exp(by), NEAR, FAR);
}
const seat = [0, 0, 0]; // what the camera looks at, a moment behind the walker
let shoulder = 1.3;
/** Hang the camera behind and above the walker. Its distance is only ever set
 * by the player: the renderer dissolves whatever would be in the way, so the
 * picture never lurches when a post or a wall passes by. */
function aim(dt) {
  // Coming out of first person the camera swings up to its working angle.
  const wanted = nod(state.pitch);
  state.pitch = dt ? state.pitch + (wanted - state.pitch) * Math.min(1, dt * 9) : wanted;
  const { yaw, pitch } = state,
    s = Math.sin(yaw), c = Math.cos(yaw),
    p = Math.cos(pitch),
    own = ownEyes();
  const up = own ? (riding?.seat ? 1.24 : me.crouch ? 1.2 : 1.64) : riding?.seat ? 1 : 1.2;
  shoulder = dt ? shoulder + (up - shoulder) * Math.min(1, dt * 8) : up;
  const to = [me.x, me.y, me.z + (own ? me.hop : me.hop * 0.25)],
    far = Math.hypot(to[0] - seat[0], to[1] - seat[1], to[2] - seat[2]) > 3;
  to.forEach((v, i) => {
    seat[i] = !dt || own || riding || far ? v : seat[i] + (v - seat[i]) * (1 - Math.exp(-dt * (i < 2 ? 15 : 9)));
  });
  state.boom = own ? 0 : !dt || state.boom < 0.7 ? state.dist : state.boom + (state.dist - state.boom) * (1 - Math.exp(-dt * 10));
  state.x = seat[0] - s * p * state.boom + (own ? s * 0.1 : 0);
  state.y = seat[1] - c * p * state.boom + (own ? c * 0.1 : 0);
  state.z = seat[2] + shoulder - Math.sin(pitch) * state.boom;
  state.floor = me.floor;
  // The part of the view that is kept clear, on the floor the walker stands on.
  state.hero = own || riding ? null : [seat[0], seat[1], seat[2], 1.5 + state.boom * 0.1];
}
// Seen from above the walker carries a light, unless told otherwise.
let lampWish = null;
function carryLamp() {
  lampWish = !me.lamp;
  sound.event("lamp", { on: lampWish });
}
function update(dt) {
  const on = (k) => +keys.has(k);
  state.yaw += dt * 1.9 * (on("ArrowRight") - on("ArrowLeft"));
  const by = dt * 1.1 * (on("ArrowUp") - on("ArrowDown"));
  if (by) state.pitch = nod(state.pitch + by);
  move(dt, state.yaw);
  aim(dt);
}

// ------------------------------------------------------------- tram and lifts
const trainAt = () => cityNav.tram(seconds());
function ride(dt, push, heading) {
  const now = trainAt();
  const turned = angle(now.angle - riding.angle);
  riding.angle = now.angle;
  // Everything inside goes round with the car.
  state.yaw -= turned;
  me.yaw -= turned;
  let at = now.angle + riding.offset;
  me.speed = 0;
  if (push > 0.05) {
    if (riding.seat) {
      if (me.release()) riding.seat = false;
    } else {
      // Walk the length of the train. The doors decide when to leave.
      const along = -Math.sin(heading + at) * push * 1.35,
        was = riding.offset;
      riding.offset = clamp(was + (along * dt) / 47, -0.29, 0.29);
      me.speed = (Math.abs(riding.offset - was) * 47) / dt;
      me.yaw += angle(heading - me.yaw) * (1 - Math.exp(-dt * 10));
      at = now.angle + riding.offset;
    }
  }
  const side = (riding.side += ((riding.seat ? -0.41 : 0.1) - riding.side) * Math.min(1, dt * 5));
  Object.assign(me, polar(47 + side, at, 3.43));
  if (riding.seat) me.yaw += angle(-at - me.yaw) * Math.min(1, dt * 6);
  me.ground = me.floor = 3.16;
  if (journey?.auto && riding.to === now.stop && now.open && now.left < 6.5)
    alight();
}
function board() {
  const now = trainAt();
  const here = Math.atan2(-(me.x - CENTER[0]), me.y - CENTER[1]);
  const offset = angle(here - now.angle);
  // Step in through the nearest door and take the bench beside it.
  const car = clamp(Math.round(offset / 0.1075 + 2.5), 0, 5);
  riding = {
    angle: now.angle,
    offset: (car - 2.5) * 0.1075 + 1.35 / 47,
    side: 0.2,
    to: null,
    seat: true,
    dist: state.dist,
  };
  me.seat = true;
  me.vx = me.vy = 0;
  me.play(MOVES.Everyday.Sit);
  sound.event("board");
  // Inside, look out through the walker's own eyes. Scroll to step back.
  state.dist = 0;
  state.yaw = -now.angle;
  state.pitch = 0;
  const leg = journey?.legs[journey.leg];
  if (leg?.tram) riding.to = leg.tram[1];
}
function leaveSeat() {
  if (!state.dist) state.dist = riding.dist;
  riding = null;
  me.seat = false;
  me.finish();
}
function alight() {
  const now = trainAt();
  const p = polar(49.6, now.angle + riding.offset, 3.16);
  leaveSeat();
  sound.event("alight");
  settle(p.x, p.y, p.z);
  me.yaw = state.yaw = -now.angle;
  if (journey) {
    const leg = journey.legs[journey.leg];
    if (leg?.tram && leg.tram[1] === now.stop) nextLeg();
    else if (journey) reroute();
  }
}
async function takeLift(from, to) {
  if (busy) return;
  busy = true;
  me.play(MOVES.Everyday.Reach);
  get("fade").classList.add("dark");
  sound.event("lift", { start: true });
  await new Promise((r) => setTimeout(r, 750));
  settle(to.x, to.y, to.z);
  aim(0);
  await new Promise((r) => setTimeout(r, 420));
  get("fade").classList.remove("dark");
  sound.event("lift", { start: false });
  busy = false;
  const leg = journey?.legs[journey.leg];
  if (leg?.lift) nextLeg();
}
let offered = null;
function offer() {
  let text = "",
    action = null,
    note = "";
  const now = trainAt(),
    name = (k) => district.stops[k][0];
  if (riding) {
    note = now.open
      ? `${name(now.stop)} · departing in ${Math.ceil(now.left)}`
      : `Next stop ${name(now.next)} · ${Math.ceil(now.left)} s`;
    if (now.open) {
      text = "Leave the tram";
      action = alight;
    }
  } else {
    const r = Math.hypot(me.x - CENTER[0], me.y - CENTER[1]);
    if (Math.abs(me.ground - 3.16) < 0.3 && r > 48.2 && r < 52.4) {
      const here = Math.atan2(-(me.x - CENTER[0]), me.y - CENTER[1]);
      const stop = district.stops.findIndex(
        ([, a]) => Math.abs(Math.atan2(Math.sin(a - here), Math.cos(a - here))) < 0.34,
      );
      if (stop >= 0) {
        const wait = cityNav.untilStop(seconds(), stop);
        if (now.open && now.stop === stop) {
          note = `${name(stop)} · tram at the platform, ${Math.ceil(now.left)} s`;
          text = "Board the tram";
          action = board;
        } else note = `${name(stop)} · next tram in ${wait} s`;
      }
    }
    if (!action)
      for (const shaft of cityNav.shafts) {
        const i = shaft.findIndex(
          (p) =>
            Math.hypot(p.x - me.x, p.y - me.y) < 1.5 &&
            Math.abs(p.z - me.ground) < 1,
        );
        if (i < 0 || shaft.length < 2) continue;
        const to = shaft[(i + 1) % shaft.length];
        text = "Lift to " + cityNav.levelName(to.z, to.x, to.y);
        action = () => takeLift(shaft[i], to);
      }
  }
  offered = action;
  const button = get("prompt"),
    board_ = get("board");
  if (button.hidden === !!text) button.hidden = !text;
  if (text && button.dataset.text !== text) {
    button.dataset.text = text;
    button.innerHTML = "<kbd>E</kbd>";
    button.append(text);
  }
  if (board_.hidden === !!note) board_.hidden = !note;
  if (note && board_.textContent !== note) board_.textContent = note;
}
get("prompt").onclick = () => offered?.();

// ------------------------------------------------------------- directions
function ribbon(legs, from = 0) {
  // A strip a hand wide, laid on whatever floor or stair it crosses.
  const out = [];
  let run = 0;
  for (const leg of legs.slice(from)) {
    if (!leg.points) continue;
    let first = true,
      z = leg.points[0].z;
    for (let i = 0; i < leg.points.length - 1; i++) {
      const a = leg.points[i],
        b = leg.points[i + 1],
        d = Math.hypot(b.x - a.x, b.y - a.y);
      if (d < 0.02) continue;
      const nx = (-(b.y - a.y) / d) * 0.085,
        ny = ((b.x - a.x) / d) * 0.085;
      const n = Math.max(1, Math.ceil(d / 0.22));
      for (let k = i ? 1 : 0; k <= n; k++) {
        const t = k / n,
          x = a.x + (b.x - a.x) * t,
          y = a.y + (b.y - a.y) * t;
        z = cityNav.stand(x, y, z, 0.5) ?? z;
        const row = [x - nx, y - ny, z + 0.035, -1, run + d * t],
          far = [x + nx, y + ny, z + 0.035, 1, run + d * t];
        if (first && out.length) out.push(...out.slice(-5), ...row);
        first = false;
        out.push(...row, ...far);
      }
      run += d;
    }
  }
  return new Float32Array(out);
}
function startJourney(place) {
  const [name, , x, y, z] = place;
  closeDirectory();
  if (riding) alight();
  const legs = cityNav.plan(
    { x: me.x, y: me.y, z: me.ground },
    { x, y, z },
  );
  if (!legs) return;
  journey = { place, name, legs, leg: 0, point: 1, auto: false };
  get("goal").textContent = name;
  get("steps").replaceChildren(
    ...cityNav.describe(legs, name).map((text) => {
      const li = document.createElement("li");
      li.textContent = text;
      return li;
    }),
  );
  get("journey").hidden = false;
  get("auto").textContent = "Walk me there";
  drawing?.route(ribbon(legs));
  if (overhead) switchCamera();
  const first = legs.find((l) => l.points);
  if (first && !riding) {
    const p = first.points[1];
    state.yaw = Math.atan2(p.x - me.x, p.y - me.y);
    if (ownEyes()) state.pitch = -0.08;
  }
}
const reroute = () => {
  const auto = journey?.auto;
  startJourney(journey.place);
  if (auto) setAuto(true);
};
function endJourney() {
  journey = null;
  get("journey").hidden = true;
  drawing?.route(null);
}
function nextLeg() {
  journey.leg++;
  journey.point = 1;
  if (journey.leg >= journey.legs.length) arrive();
}
function arrive() {
  const { name } = journey;
  endJourney();
  get("place").textContent = name;
}
function setAuto(on) {
  if (!journey) return;
  journey.auto = on;
  get("auto").textContent = on ? "Stop" : "Walk me there";
}
const stopAuto = () => journey?.auto && setAuto(false);
function follow(dt) {
  const leg = journey.legs[journey.leg];
  if (!leg || busy) return;
  if (leg.lift) {
    takeLift(...leg.lift);
    return;
  }
  if (leg.tram) {
    me.speed = 0;
    const now = trainAt();
    const a = -district.stops[leg.tram[0]][1] + Math.PI;
    turn(a, dt);
    if (now.open && now.stop === leg.tram[0] && now.left > 0.8) board();
    return;
  }
  if (!me.release()) return;
  me.speed = running() ? RUN : WALK;
  let left = me.speed * dt;
  while (left > 0 && journey.point < leg.points.length) {
    const p = leg.points[journey.point],
      dx = p.x - me.x,
      dy = p.y - me.y,
      d = Math.hypot(dx, dy);
    if (d <= left + 0.02) {
      const h = cityNav.stand(p.x, p.y, me.ground, 0.6);
      me.x = p.x;
      me.y = p.y;
      me.ground = h ?? p.z;
      if (!cityNav.stairs()) me.floor = me.ground;
      left -= d;
      journey.point++;
    } else {
      const h = cityNav.stand(
        me.x + (dx / d) * left,
        me.y + (dy / d) * left,
        me.ground,
        0.6,
      );
      me.x += (dx / d) * left;
      me.y += (dy / d) * left;
      if (h !== null) {
        me.ground = h;
        if (!cityNav.stairs()) me.floor = h;
      }
      left = 0;
    }
  }
  if (journey.point >= leg.points.length) {
    nextLeg();
    return;
  }
  // Look a few paces ahead and dip the head on the stairs.
  let ahead = 2.6,
    at = { x: me.x, y: me.y, z: me.ground };
  for (let i = journey.point; i < leg.points.length; i++) {
    const p = leg.points[i],
      d = Math.hypot(p.x - at.x, p.y - at.y);
    if (d >= ahead) {
      const k = ahead / d;
      at = {
        x: at.x + (p.x - at.x) * k,
        y: at.y + (p.y - at.y) * k,
        z: at.z + (p.z - at.z) * k,
      };
      break;
    }
    ahead -= d;
    at = p;
  }
  if (Math.hypot(at.x - me.x, at.y - me.y) > 0.3)
    turn(Math.atan2(at.x - me.x, at.y - me.y), dt);
  const next = leg.points[journey.point];
  if (next && Math.hypot(next.x - me.x, next.y - me.y) > 0.1)
    me.yaw += angle(Math.atan2(next.x - me.x, next.y - me.y) - me.yaw) * Math.min(1, dt * 9);
  if (ownEyes()) state.pitch +=
    (clamp((at.z - me.ground) * 0.12, -0.25, 0.22) - 0.08 - state.pitch) *
    Math.min(1, dt * 2);
}
function turn(to, dt) {
  const d = Math.atan2(Math.sin(to - state.yaw), Math.cos(to - state.yaw));
  if (overhead) return;
  if (!drag) state.yaw += d * Math.min(1, dt * 2.6);
}
function track() {
  // Progress for someone walking the line themselves.
  if (journey.auto || riding) return;
  const leg = journey.legs[journey.leg];
  if (!leg) return;
  const end = journey.legs[journey.legs.length - 1].points?.at(-1);
  const near = (p, r) =>
    p &&
    Math.hypot(p.x - me.x, p.y - me.y) < r &&
    Math.abs(p.z - me.ground) < 1.2;
  if (near(end, 1.3)) {
    arrive();
    return;
  }
  if (!leg.points) return;
  for (let i = leg.points.length - 1; i >= journey.point; i--)
    if (near(leg.points[i], 1.1)) {
      journey.point = i + 1;
      break;
    }
  if (journey.point >= leg.points.length) nextLeg();
}
get("auto").onclick = () => {
  if (!journey) return;
  if (overhead) switchCamera();
  // Pick the line up again from wherever the visitor has wandered.
  if (!journey.auto && !riding) {
    startJourney(journey.place);
    setAuto(true);
  } else setAuto(!journey.auto);
};
get("skip").onclick = () => {
  const [name, , x, y, z] = journey.place;
  if (riding) leaveSeat();
  settle(x, y, z);
  get("place").textContent = name;
  endJourney();
  if (overhead) switchCamera();
};
get("cancel").onclick = endJourney;

const ORDER = [
  "Old quarter",
  "The Quay",
  "Concourse",
  "The Promenade",
  "The Gallery",
  "The Terraces",
  "The Skyway",
  "The Warrens",
  "Crown Row",
  "The High Row",
  "The Rookery",
  "High bridges",
  "Stilt Row",
];
function list(filter = "") {
  const words = filter.toLowerCase().split(/\s+/).filter(Boolean),
    box = get("results");
  box.replaceChildren();
  for (const quarter of ORDER) {
    const seen = {};
    const found = district.places.filter(
      ([name, q]) =>
        q === quarter &&
        words.every((w) => (name + " " + q).toLowerCase().includes(w)),
    );
    if (!found.length) continue;
    const h = document.createElement("h3");
    h.textContent = quarter;
    box.append(h);
    for (const place of found) {
      const b = document.createElement("button");
      seen[place[0]] = (seen[place[0]] || 0) + 1;
      const twins = found.filter((p) => p[0] === place[0]).length;
      b.textContent = place[0] + (twins > 1 ? " " + seen[place[0]] : "");
      b.onclick = () => startJourney([b.textContent, ...place.slice(1)]);
      box.append(b);
    }
  }
  if (!box.children.length) {
    const p = document.createElement("p");
    p.textContent = "Nothing is registered under that name.";
    box.append(p);
  }
}
function openDirectory() {
  toggleMoves(false);
  get("directory").hidden = false;
  keys.clear();
  list(get("search").value);
  if (matchMedia("(pointer: fine)").matches) get("search").focus();
}
function closeDirectory() {
  get("directory").hidden = true;
  get("search").blur();
}
get("find").onclick = () =>
  get("directory").hidden ? openDirectory() : closeDirectory();
get("closeDirectory").onclick = closeDirectory;
get("search").oninput = (e) => list(e.target.value);

// ------------------------------------------------------------- input
function toggle() {
  get("hud").hidden = !get("hud").hidden;
  get("show").hidden = !get("hud").hidden;
  advance = strafe = 0;
}
async function fullscreen() {
  if (document.fullscreenElement) await document.exitFullscreen();
  else await document.documentElement.requestFullscreen();
}
if (!document.fullscreenEnabled) get("full").hidden = true;
get("full").onclick = fullscreen;
get("prev").onclick = () => jump(current - 1);
get("next").onclick = () => jump(current + 1);
get("show").onclick = get("hide").onclick = toggle;
function listMoves() {
  const box = get("gestures");
  const button = (label, run, note) => {
    const b = document.createElement("button");
    b.textContent = label;
    if (note) {
      const k = document.createElement("kbd");
      k.textContent = note;
      b.append(k);
    }
    b.onclick = run;
    return b;
  };
  const group = (title, buttons) => {
    const h = document.createElement("h3");
    h.textContent = title;
    box.append(h, ...buttons);
  };
  const flip = (name) => () => {
    me[name] = !me[name];
    refreshMoves();
  };
  group("Getting about", [
    button("Crouch", flip("crouch"), "X"),
    button("March", flip("formal"), "Z"),
    button("Carry a lamp", carryLamp, "L"),
    button("Jump", me.jump, "Space"),
    button("Roll", me.roll, "Q"),
  ]);
  for (const [title, moves] of Object.entries(MOVES))
    group(
      title,
      Object.entries(moves).map(([label, steps]) => {
        const b = button(label, () => {
          stopAuto();
          if (!riding) me.play(steps);
        });
        b.dataset.clips = steps.join();
        return b;
      }),
    );
}
function refreshMoves() {
  if (get("moves").hidden) return;
  const on = [me.crouch, me.formal, me.lamp];
  get("gestures")
    .querySelectorAll("button")
    .forEach((b, i) => {
      const lit = i < 3 ? on[i] : !!me.playing && b.dataset.clips?.split(",").includes(me.playing);
      if ((b.getAttribute("aria-pressed") === "true") !== lit) b.setAttribute("aria-pressed", String(lit));
    });
}
function toggleMoves(show = get("moves").hidden) {
  closeDirectory();
  get("moves").hidden = !show;
}
get("gesture").onclick = () => toggleMoves();
get("closeMoves").onclick = () => toggleMoves(false);
// A pressed button must not catch the next tap of the space bar.
addEventListener("click", (e) => {
  const button = e.target.closest?.("button");
  if (!button) return;
  button.blur();
  sound.event("ui");
});
addEventListener("keydown", (e) => {
  if (e.code === "Escape") {
    closeDirectory();
    toggleMoves(false);
    get("volume").hidden = true;
  }
  if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
  if (e.target.closest?.("input")) return;
  keys.add(e.code);
  if (e.code === "KeyP") get("power").click();
  if (e.code === "KeyH") toggle();
  if (e.code === "KeyG") {
    e.preventDefault();
    get("find").click();
  }
  if (e.code === "KeyE") offered?.();
  if (e.code === "Space") {
    e.preventDefault();
    if (!riding && !busy) me.jump();
  }
  if (e.code === "KeyQ" && !riding && !busy) me.roll();
  if (e.code === "KeyX") me.crouch = !me.crouch;
  if (e.code === "KeyZ") me.formal = !me.formal;
  if (e.code === "KeyL") carryLamp();
  if (e.code === "KeyM") hush({ muted: !sound.levels.muted });
  if (e.code === "KeyT") toggleMoves();
  if (e.code === "KeyV" && !overhead) state.dist = state.dist < 0.7 ? 7.5 : 0;
  if (e.code === "PageUp" || e.code === "PageDown") {
    e.preventDefault();
    showLevel(e.code === "PageUp" ? 1 : -1);
  }
  if (e.code === "KeyF" && document.fullscreenEnabled) fullscreen();
  if (e.code === "KeyR") overhead ? reset() : jump(current);
  if (e.code === "KeyC") {
    e.preventDefault();
    switchCamera();
  }
  if (/^Digit[1-9]$/.test(e.code)) {
    if (overhead) switchCamera();
    jump(+e.code.at(-1) - 1);
  }
});
addEventListener("keyup", (e) => keys.delete(e.code));
addEventListener("blur", () => {
  keys.clear();
  touches.clear();
  advance = strafe = 0;
  drag = null;
});
// Hold any mouse button and drag to orbit. Shift or the middle button pans the
// overhead view. Two fingers zoom.
canvas.onpointerdown = (e) => {
  if (!get("directory").hidden) closeDirectory();
  if (e.button === 1) e.preventDefault();
  touches.set(e.pointerId, e);
  drag = e;
  canvas.setPointerCapture(e.pointerId);
  if (e.pointerType === "mouse") canvas.classList.add("held");
};
canvas.onpointermove = (e) => {
  const old = touches.get(e.pointerId);
  if (!old) return;
  touches.set(e.pointerId, e);
  const dx = e.clientX - old.clientX,
    dy = e.clientY - old.clientY;
  if (touches.size > 1) {
    const p = [...touches.values()].find((t) => t.pointerId !== e.pointerId);
    const len = (t) =>
      Math.max(5, Math.hypot(t.clientX - p.clientX, t.clientY - p.clientY));
    if (overhead) {
      magnify(len(old) / len(e));
      following = false;
      pan(dx * 0.5, dy * 0.5);
    } else reachOut(Math.log(len(old) / len(e)) * 1.4);
    return;
  }
  if (overhead) {
    const walking = ["KeyW", "KeyA", "KeyS", "KeyD"].some((k) => keys.has(k));
    if ((e.shiftKey && !walking) || e.buttons & 4) {
      following = false;
      pan(dx, dy);
    } else {
      districtView.yaw += dx * 0.006;
      districtView.pitch = tilt(districtView.pitch - dy * 0.004);
    }
    return;
  }
  const rate = 2.5 / Math.max(480, innerHeight);
  state.yaw += dx * rate;
  state.pitch = nod(state.pitch - dy * rate);
};
canvas.onlostpointercapture = (e) => {
  touches.delete(e.pointerId);
  drag = null;
  canvas.classList.remove("held");
};
const stick = get("stick");
stick.onpointerdown = (e) => {
  stickId = e.pointerId;
  stick.setPointerCapture(stickId);
  stick.onpointermove(e);
};
stick.onpointermove = (e) => {
  if (stickId !== e.pointerId) return;
  const rect = stick.getBoundingClientRect(),
    x = e.clientX - rect.x - 48,
    y = e.clientY - rect.y - 48;
  const r = Math.max(32, Math.hypot(x, y));
  strafe = x / r;
  advance = -y / r;
  stick.firstElementChild.style.transform =
    "translate(" + strafe * 31 + "px," + -advance * 31 + "px)";
};
stick.onlostpointercapture = () => {
  stickId = null;
  advance = strafe = 0;
  stick.firstElementChild.style.transform = "";
};

// ------------------------------------------------------------- sound
const sound = createSound();
// What the place around the listener is like. A few rays a frame keep it
// current: eight across, eight slanting up, eight over the nearest edge.
const space = { walls: new Float32Array(8).fill(8), roof: 24, drop: 0, covered: 0 },
  lids = new Float32Array(8),
  edges = new Float32Array(8),
  ears = { x: 0, y: 0, z: 0, yaw: 0, space, walker: {}, reach };
let ray = 0;
function listen(dt, v, t) {
  if (overhead) Object.assign(ears, { x: v.x, y: v.y, z: v.z + 1.5 });
  else Object.assign(ears, { x: me.x, y: me.y, z: me.z + 1.6 });
  const { x, y, z } = ears,
    feel = drawing.clearance;
  for (let n = 0; n < 3; n++) {
    const i = ray >> 1 & 7,
      dx = Math.sin((i * Math.PI) / 4),
      dy = Math.cos((i * Math.PI) / 4);
    if (ray < 16) {
      if (ray & 1) lids[i] = +(feel(x, y, z, dx * 0.6, dy * 0.6, 0.8, 14, 0.5) < 14);
      else space.walls[i] = feel(x, y, z, dx, dy, 0, 24, 0.4);
    } else if (ray < 24) {
      const k = ray - 16,
        ex = Math.sin((k * Math.PI) / 4) * 3.2,
        ey = Math.cos((k * Math.PI) / 4) * 3.2;
      edges[k] = space.walls[k] > 3.4 ? Math.max(0, feel(x + ex, y + ey, z, 0, 0, -1, 32) - 2.2) : 0;
    } else space.roof = feel(x, y, z, 0, 0, 1, 24, 0.5);
    ray = (ray + 1) % 25;
  }
  const ease = Math.min(1, dt * 3);
  space.covered += (lids.reduce((a, b) => a + b) / 8 - space.covered) * ease;
  space.drop += (Math.max(...edges) - space.drop) * ease;
  const now = trainAt();
  Object.assign(ears, {
    yaw: v.yaw, overhead, ortho: v.ortho || 0, riding: !!riding,
    tram: { angle: now.angle, open: now.open, stop: now.stop },
    lifts: v.lifts, hands: v.hands,
  });
  Object.assign(ears.walker, {
    x: me.x, y: me.y, z: me.z, speed: me.speed, crouch: me.crouch, airborne: me.airborne,
  });
  sound.update(dt, ears);
}
/** How freely sound travels from somewhere to the listener, 0 to 1. */
function reach(x, y, z) {
  const open = (up) => {
    const dx = x - ears.x, dy = y - ears.y, dz = z - ears.z + up,
      d = Math.hypot(dx, dy, dz) || 1;
    return drawing.clearance(ears.x, ears.y, ears.z, dx / d, dy / d, dz / d, d - 1.2, 0.5) >= d - 1.2;
  };
  // Over the roofs it still arrives, only duller.
  return open(0) ? 1 : open(4) ? 0.6 : 0.25;
}
function heard(name) {
  if (overhead && districtView.ortho > 32) return;
  cityNav.stand(me.x, me.y, me.ground, 0.3);
  sound.event(name, { surface: cityNav.ground(), speed: me.speed, wet: me.ground < 2.5 });
}
// Browsers only allow sound after a first touch or key.
for (const type of ["pointerdown", "keydown"]) addEventListener(type, () => sound.start(), { capture: true });
const SOUND = "lowtown-sound";
function hush(change) {
  sound.set(change);
  const { music, effects, muted } = sound.levels;
  get("music").value = music;
  get("effects").value = effects;
  get("mute").textContent = muted ? "Sound off" : "Sound on";
  get("mute").setAttribute("aria-pressed", String(!muted));
  get("noise").classList.toggle("off", muted);
  try {
    localStorage.setItem(SOUND, JSON.stringify({ music, effects, muted }));
  } catch {
    // Private windows may refuse. The setting then lasts for this visit.
  }
}
{
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(SOUND)) || {};
  } catch {}
  hush(saved);
}
get("mute").onclick = () => hush({ muted: !sound.levels.muted });
get("music").oninput = get("effects").oninput = (e) => hush({ [e.target.id]: +e.target.value, muted: false });
get("noise").onclick = () => {
  const box = get("volume");
  box.hidden = !box.hidden;
};
get("closeVolume").onclick = () => (get("volume").hidden = true);

// ------------------------------------------------------------- the loop
/** Turns of the three hands for the visitor's own time of day. */
function clockHands() {
  const d = new Date(),
    s = d.getSeconds() + d.getMilliseconds() / 1000,
    m = d.getMinutes() + s / 60,
    // The second hand steps and rings a little, like a station clock.
    tick = Math.floor(s) + 1 - Math.exp(-(s % 1) * 11) * Math.cos((s % 1) * 34);
  return [((d.getHours() % 12) + m / 60) / 12, m / 60, (tick - 1) / 60];
}
createRenderer(canvas, (text) => (get("status").textContent = text))
  .then((draw) => {
    drawing = draw;
    me = createWalker(draw.rig, (x, y, z) => cityNav.stand(x, y, z, 0.6));
    me.heard = heard;
    draw.standing = (x, y, z) => cityNav.stand(x, y, z, 0.7) !== null;
    listMoves();
    reset();
    jump(0);
    following = false;
    let last = performance.now();
    function frame(now) {
      const delta = clamp((now - last) / 1000, 0.001, 0.1);
      if (overhead) orbit(delta);
      else update(delta);
      const v = overhead ? districtView : state,
        t = now / 1000;
      v.tram = cityNav.tram(t).angle;
      v.lifts = [0, 1, 2, 3].map((i) => cityNav.lift(i, t));
      v.hands = clockHands();
      v.figure = me.pose(!overhead && state.boom < 0.75);
      if (v.figure) v.figure.ring = riding || (!overhead && ownEyes()) ? 0 : overhead ? 1.5 : 0.42;
      draw(v, t);
      draw.pace(now - last);
      listen(delta, v, t);
      refreshMoves();
      last = now;
      requestAnimationFrame(frame);
    }
    frame(last);
    get("status").hidden = true;
    get("hud").hidden = false;
    draw.whole = draw.enrich().catch((e) => console.error(e));
    setTimeout(() => cityNav.build(), 400);
  })
  .catch((e) => {
    console.error(e);
    get("status").textContent = e.message;
  });
