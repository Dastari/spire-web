const stamp = new URL(document.querySelector("script[src*=boot]")?.src || location.href).search;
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
const NEAR = 2.2, FAR = 10, CLOSEST = 3.5;
// However tight the corner, the camera comes no closer than this.
const SNUG = 1.7;
// Metres a second. Shift runs, everything else walks.
const WALK = 0.975, RUN = 5.6, MARCH = 0.88, CREEP = 0.8;
// A camera that looks at the walker keeps between 30 and 60 degrees of tilt.
// Only the walker's own eyes may look level or up.
const STEEP = -Math.PI / 3, SHALLOW = -Math.PI / 6;
const tilt = (p) => clamp(p, STEEP, SHALLOW);
const ownEyes = () => state.dist < 0.7;
const nod = (p) => (ownEyes() ? clamp(p, -1.35, 1.2) : tilt(p));
const store = createStore(),
  { settings } = store,
  input = createInput(store.bindings);
state.dist = state.boom = settings.distance;
// Shift runs. For those who always run, it walks.
const running = () => !!input.held("run") !== settings.alwaysRun;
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
let overhead = true,
  flying = false, // the free camera is out, wherever the other two stand
  zoom = 1,
  current = 0,
  drag,
  stickId,
  strafe = 0,
  advance = 0,
  hurry = false,
  riding = null,
  journey = null,
  drawing = null,
  busy = false,
  following = false, // the overhead view stays with the walker
  level = null, // chosen storey of the overhead view, or null for all of them
  glide = null, // zoom the overhead view is easing towards
  swing = null, // where the street camera is turning by itself
  glance = 0, // how far the camera has been turned away from the walker's course
  idle = 0; // seconds since the player last steered
/** Turn the camera and leave the walker's course as it is. Someone who stands
 * still has no course to keep. */
function lookAside(by) {
  if (idle < 0.35) glance += by;
}

// ------------------------------------------------------------- free camera
// Flies where it looks and through walls. She stays where she is, or goes on
// walking her route. The view it left is still there on the way back.
const flight = { ortho: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, hero: null },
  wing = [0, 0, 0]; // metres a second
let airspeed = 5,
  sharpen = null, // brings back the resolution the street had
  told = 0; // when to stop explaining
function takeOff() {
  if (flying) return;
  const v = overhead ? districtView : state,
    // The overhead view has no eye. Start as far off as shows the same.
    back = overhead ? Math.min(v.ortho * 1.35, 60) : 0,
    p = Math.cos(v.pitch);
  Object.assign(flight, {
    x: v.x - Math.sin(v.yaw) * p * back,
    y: v.y - Math.cos(v.yaw) * p * back,
    z: v.z - Math.sin(v.pitch) * back,
    yaw: v.yaw,
    pitch: v.pitch,
  });
  wing.fill(0);
  flying = true;
  sharpen = drawing?.keep();
  told = seconds() + 6;
  fence();
}
function land() {
  if (!flying) return;
  flying = false;
  sharpen?.();
  if (!overhead) aim(0);
}
/** Keep the camera above the water, below the lid and inside the wall. */
function fence() {
  const x = flight.x - CENTER[0],
    y = flight.y - CENTER[1],
    out = Math.max(1, Math.hypot(x, y) / 76);
  flight.x = CENTER[0] + x / out;
  flight.y = CENTER[1] + y / out;
  flight.z = clamp(flight.z, -2.2, 56);
}
function throttle(by) {
  airspeed = clamp(airspeed * Math.exp(by), 0.3, 40);
  told = seconds() + 3;
}
function tip(dx, dy) {
  flight.yaw += dx;
  flight.pitch = clamp(flight.pitch + dy, -1.54, 1.54);
}
function fly(dt) {
  const { held, look } = input,
    ahead = held("forward") - held("back") + advance - input.move.y,
    side = held("right") - held("left") + strafe + input.move.x,
    rise = Math.max(held("jump"), held("interact")) - Math.max(held("crouch"), held("roll"));
  tip(
    dt * (1.9 * (held("turnRight") - held("turnLeft")) + 2.7 * settings.stick * look.x),
    dt * (1.1 * (held("turnUp") - held("turnDown")) - 1.6 * settings.stick * look.y * upright()),
  );
  const rate = held("closer") - held("further");
  if (rate) throttle(rate * dt * 1.5);
  const s = Math.sin(flight.yaw),
    c = Math.cos(flight.yaw),
    p = Math.cos(flight.pitch),
    v = (airspeed * (held("run") || hurry ? 4 : 1)) / Math.max(1, Math.hypot(ahead, side, rise)),
    ease = 1 - Math.exp(-dt * 7);
  [s * p * ahead + c * side, c * p * ahead - s * side, Math.sin(flight.pitch) * ahead + rise].forEach((want, i) => {
    wing[i] += (want * v - wing[i]) * ease;
  });
  flight.x += wing[0] * dt;
  flight.y += wing[1] * dt;
  flight.z += wing[2] * dt;
  fence();
  // The level floor below is the one that can mirror.
  flight.floor = undefined;
  for (let h = flight.z - 0.2; h > -3; h -= 0.9) {
    const on = cityNav.stand(flight.x, flight.y, h, 0.5);
    if (on === null) continue;
    if (!cityNav.stairs()) flight.floor = on;
    break;
  }
  move(dt, state.yaw);
}
/** Turn the free camera to face her. */
function findHer() {
  const x = me.x - flight.x,
    y = me.y - flight.y,
    z = me.z + 1.1 - flight.z;
  flight.yaw = Math.atan2(x, y);
  flight.pitch = clamp(Math.atan2(z, Math.hypot(x, y)), -1.54, 1.54);
}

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
/** Lift the storeys above one off the city. Null shows all of them. */
function showLevel(i) {
  if (!overhead) switchCamera();
  level = i === null || i >= LEVELS.length ? null : Math.max(0, i);
  fit(false);
}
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
  const { held, look } = input;
  districtView.yaw += dt * (1.42 * (held("turnRight") - held("turnLeft")) + 2.4 * settings.stick * look.x);
  const lean = dt * (0.8 * (held("turnUp") - held("turnDown")) - 1.3 * settings.stick * look.y * upright());
  if (lean) districtView.pitch = tilt(districtView.pitch + lean);
  const rate = held("further") - held("closer");
  if (rate) magnify(Math.exp(dt * rate));
  const moved = move(dt, districtView.yaw);
  if (moved && !following) {
    // Setting off brings the view down to the walker.
    following = true;
    districtView.power = false;
    level = null;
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
}
function switchCamera() {
  overhead = !overhead;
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
}
function showPower() {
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
}
addEventListener("resize", () => fit());
canvas.onwheel = (e) => {
  e.preventDefault();
  if (flying) {
    throttle(-clamp(e.deltaY * (e.deltaMode ? 0.05 : 0.0016), -0.5, 0.5));
    return;
  }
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
  settle(v.x, v.y, v.z);
  me.yaw = v.yaw;
  glance = 0;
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
  const { held } = input;
  const forward = flying ? 0 : held("forward") - held("back") + advance - input.move.y,
    right = flying ? 0 : held("right") - held("left") + strafe + input.move.x,
    push = Math.min(1, Math.hypot(forward, right));
  if (push > 0.05) stopAuto();
  // Forward means away from the camera when she sets off. After that only
  // steering changes it, not a look around.
  idle = push > 0.05 ? 0 : idle + dt;
  if (idle >= 0.35) glance = 0;
  const course = yaw - glance;
  if (riding) ride(dt, push, course + Math.atan2(right, forward));
  else if (journey?.auto && !busy) follow(dt);
  else {
    let want = 0,
      heading = me.yaw;
    if (push > 0.05 && !busy && me.release()) {
      heading = course + Math.atan2(right, forward);
      // A stick pushed halfway walks slower still.
      want = (me.crouch ? CREEP : running() || hurry ? RUN : me.formal ? MARCH : WALK) * clamp(push * 1.1, 0.5, 1);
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
  // She looks where the player looks, as far as a neck goes.
  me.look = character.open ? character.facing : overhead || riding || flying ? undefined : yaw;
  me.lamp = lampInHand;
  me.update(dt);
  if (journey) track();
  offer();
  return push > 0.05;
}
/** Scroll or pinch. The camera never comes closer than a few paces. */
function reachOut(by) {
  if (ownEyes()) return;
  settings.distance = state.dist = clamp(state.dist * Math.exp(by), NEAR, FAR);
  store.save(input.save);
}
const seat = [0, 0, 0]; // what the camera looks at, a moment behind the walker
let shoulder = 1.3;
/** How far back the camera can go before a house or a tower stops it. A look
 * to either side warns of corners, so it draws in before it gets there. */
function clearance(yaw, pitch) {
  let far = state.dist;
  for (const off of [0, -0.14, 0.14, -0.3, 0.3]) {
    const p = Math.cos(pitch),
      d = drawing.wall(seat[0], seat[1], seat[2] + shoulder, -Math.sin(yaw + off) * p, -Math.cos(yaw + off) * p, -Math.sin(pitch), state.dist);
    far = Math.min(far, d + Math.abs(off) * 7);
  }
  return Math.max(Math.min(SNUG, state.dist), far);
}
/** Hang the camera behind and above the walker. Buildings hold it back. Small
 * things in the way do not: the renderer dissolves them. */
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
  const back = own || riding || !drawing ? state.dist : clearance(yaw, pitch);
  // In at once, out again without haste.
  state.boom = own ? 0 : !dt || state.boom < 0.7 ? back : state.boom + (back - state.boom) * (1 - Math.exp(-dt * (back < state.boom ? 16 : 3)));
  state.x = seat[0] - s * p * state.boom + (own ? s * 0.1 : 0);
  state.y = seat[1] - c * p * state.boom + (own ? c * 0.1 : 0);
  state.z = seat[2] + shoulder - Math.sin(pitch) * state.boom;
  state.floor = me.floor;
  // The part of the view that is kept clear, on the floor the walker stands on.
  state.hero = own || riding ? null : [seat[0], seat[1], seat[2], 1.5 + state.boom * 0.1];
}
// A hand lamp is something she carries. The inventory will call this when one
// goes into her hand or out of it.
let lampInHand = false;
function carryLamp(on) {
  lampInHand = on;
  sound.event("lamp", { on });
}
const upright = () => (settings.invert ? -1 : 1);
function update(dt) {
  const { held, look } = input,
    turn = 1.9 * (held("turnRight") - held("turnLeft")) + 2.7 * settings.stick * look.x,
    lean = 1.1 * (held("turnUp") - held("turnDown")) - 1.6 * settings.stick * look.y * upright(),
    away = held("further") - held("closer");
  if (turn) swing = null;
  if (swing !== null) {
    const left = angle(swing - state.yaw),
      by = left * Math.min(1, dt * 7);
    state.yaw += by;
    lookAside(by);
    if (Math.abs(left) < 0.01) swing = null;
  }
  state.yaw += dt * turn;
  if (lean) state.pitch = nod(state.pitch + dt * lean);
  if (away) reachOut(dt * away);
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
  if (!state.dist) state.dist = riding.dist || settings.distance;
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
  glance = 0;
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
  front.dark = true;
  ui.update();
  sound.event("lift", { start: true });
  await new Promise((r) => setTimeout(r, 750));
  settle(to.x, to.y, to.z);
  aim(0);
  await new Promise((r) => setTimeout(r, 420));
  front.dark = false;
  ui.update();
  sound.event("lift", { start: false });
  busy = false;
  const leg = journey?.legs[journey.leg];
  if (leg?.lift) nextLeg();
}
let offered = null,
  offering = null; // what the line at the foot of the picture says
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
  let does = "interact";
  if (flying) {
    // Without keys the line is the way back, so it stays.
    const brief = seconds() < told || input.device === "touch";
    text = brief ? "Leave the free camera" : "";
    note = brief ? `${airspeed.toFixed(airspeed < 10 ? 1 : 0)} m/s` : "";
    action = land;
    does = "free";
  }
  offered = action;
  const line = (settings.hints || flying) && (text || note) ? { text, note, does } : null;
  if (line?.text === offering?.text && line?.note === offering?.note) return;
  offering = line;
  ui.update();
}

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
  if (riding) alight();
  const legs = cityNav.plan(
    { x: me.x, y: me.y, z: me.ground },
    { x, y, z },
  );
  if (!legs) return;
  journey = { place, name, legs, leg: 0, point: 1, auto: false, steps: cityNav.describe(legs, name) };
  chalk();
  if (overhead) switchCamera();
  const first = legs.find((l) => l.points);
  if (first && !riding) {
    const p = first.points[1];
    state.yaw = Math.atan2(p.x - me.x, p.y - me.y);
    if (ownEyes()) state.pitch = -0.08;
  }
}
/** The line on the floor that leads there. */
const chalk = () => drawing?.route(journey && settings.route ? ribbon(journey.legs) : null);
const reroute = () => {
  const auto = journey?.auto;
  startJourney(journey.place);
  if (auto) setAuto(true);
};
function endJourney() {
  journey = null;
  chalk();
}
function nextLeg() {
  journey.leg++;
  journey.point = 1;
  if (journey.leg >= journey.legs.length) arrive();
}
const arrive = endJourney;
function setAuto(on) {
  if (!journey) return;
  journey.auto = on;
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
function walkRoute() {
  if (!journey) return;
  if (overhead) switchCamera();
  // Pick the line up again from wherever the visitor has wandered.
  if (!journey.auto && !riding) {
    startJourney(journey.place);
    setAuto(true);
  } else setAuto(!journey.auto);
}
function skipRoute() {
  const [, , x, y, z] = journey.place;
  if (riding) leaveSeat();
  settle(x, y, z);
  endJourney();
  if (overhead) switchCamera();
}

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
/** The register of addresses by quarter, narrowed down by a few words. */
function places(filter = "") {
  const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
  return ORDER.map((quarter) => {
    const all = district.places.filter((p) => p[1] === quarter),
      seen = {};
    // Doors that share a name are numbered.
    const named = all.map(([name, ...rest]) => {
      seen[name] = (seen[name] || 0) + 1;
      return [name + (all.filter((p) => p[0] === name).length > 1 ? " " + seen[name] : ""), ...rest];
    });
    return [quarter, named.filter(([name]) => words.every((w) => (name + " " + quarter).toLowerCase().includes(w)))];
  }).filter(([, found]) => found.length);
}

// ------------------------------------------------------------- input
async function fullscreen(on = !document.fullscreenElement) {
  if (!document.fullscreenEnabled) return;
  if (!on) return document.exitFullscreen();
  await document.documentElement.requestFullscreen();
  // Escape opens the menu here too. Holding it still leaves fullscreen.
  navigator.keyboard?.lock?.(["Escape"]).catch(() => {});
}
const free = () => !riding && !busy;
// Her own actions rest while the free camera is out. Their keys fly it.
const GROUNDED = new Set(["jump", "roll", "crouch", "march", "interact", "eyes", "levelUp", "levelDown"]);
const PRESSED = {
  jump: () => free() && me.jump(),
  roll: () => free() && me.roll(),
  crouch: () => (me.crouch = !me.crouch),
  march: () => (me.formal = !me.formal),
  interact: () => offered?.(),
  auto: () => walkRoute(),
  view: () => (flying ? land() : switchCamera()),
  free: () => (flying ? land() : takeOff()),
  eyes() {
    if (!overhead) state.dist = ownEyes() ? settings.distance : 0;
  },
  character: () => character?.toggle(),
  recentre: () => (flying ? findHer() : overhead ? reset() : (swing = me.yaw)),
  levelUp: () => overhead && showLevel(level === null ? null : level + 1),
  levelDown: () => overhead && showLevel((level ?? LEVELS.length) - 1),
  menu: () => (character?.open ? character.close() : menu.toggle()),
  directory: () => (character?.close(), menu.toggle("Directory")),
  moves: () => (character?.close(), menu.toggle("Movements")),
  mute: () => menu.change({ muted: !settings.muted }),
  hud: () => ((bare = !bare), ui.update()),
  fullscreen: () => fullscreen(),
};
input.press = (name) => {
  sound.start();
  if (me && !(flying && GROUNDED.has(name))) PRESSED[name]?.();
};
input.changed = () => {
  ui.touch = input.device === "touch";
  menu.refresh();
};
/** Put changed settings to work and keep them. */
const PICTURE = ["resolution", "fog", "shadows", "shafts", "reflections", "detail", "noir", "bloom", "flare", "light", "grain", "view", "ring"];
function apply(changes) {
  const seen = PICTURE.filter((k) => k in changes);
  if (seen.length) drawing?.set(Object.fromEntries(seen.map((k) => [k, settings[k]])));
  sound.set({ music: settings.music, effects: settings.effects, muted: settings.muted });
  input.deadzone = settings.deadzone;
  if ("distance" in changes && !ownEyes()) state.dist = settings.distance;
  if ("route" in changes) chalk();
  store.save(input.save);
}
ui.onPress = () => sound.event("ui");
ui.onTouch = () => input.touch();
addEventListener("fullscreenchange", () => ui.update());
addEventListener("blur", () => {
  touches.clear();
  advance = strafe = 0;
  drag = null;
});
// Hold the left button and drag to look around. The right one steers too: she
// turns to walk where the camera points. So does a finger. Shift or the middle
// button pans the overhead view. Two fingers zoom.
let still = true; // no drag yet, so it may be a click
canvas.onpointerdown = (e) => {
  if (e.pointerType === "touch") input.touch();
  swing = null;
  if (e.button === 1) e.preventDefault();
  touches.set(e.pointerId, e);
  drag = e;
  still = true;
  canvas.setPointerCapture(e.pointerId);
  if (e.pointerType === "mouse") canvas.classList.add("held");
};
canvas.onpointermove = (e) => {
  const old = touches.get(e.pointerId);
  if (!old) return;
  touches.set(e.pointerId, e);
  const dx = e.clientX - old.clientX,
    dy = e.clientY - old.clientY;
  if (Math.hypot(e.clientX - drag?.clientX, e.clientY - drag?.clientY) > 5) still = false;
  if (touches.size > 1) {
    const p = [...touches.values()].find((t) => t.pointerId !== e.pointerId);
    const len = (t) =>
      Math.max(5, Math.hypot(t.clientX - p.clientX, t.clientY - p.clientY));
    if (flying) {
      // Two fingers: apart to go in, together to go out, up and down to rise.
      const by = Math.log(len(e) / len(old)) * 6,
        q = Math.cos(flight.pitch);
      flight.x += Math.sin(flight.yaw) * q * by;
      flight.y += Math.cos(flight.yaw) * q * by;
      flight.z += Math.sin(flight.pitch) * by + dy * 0.01;
      return;
    }
    if (overhead) {
      magnify(len(old) / len(e));
      following = false;
      pan(dx * 0.5, dy * 0.5);
    } else reachOut(Math.log(len(old) / len(e)) * 1.4);
    return;
  }
  if (flying) {
    const rate = (2.5 * settings.mouse) / Math.max(480, innerHeight);
    tip(dx * rate, -dy * rate * upright());
    return;
  }
  const steers = e.pointerType !== "mouse" || !(e.buttons & 1) || e.buttons & 2,
    turn = dx * (overhead ? 0.006 * settings.mouse : (2.5 * settings.mouse) / Math.max(480, innerHeight));
  if (overhead) {
    const walking = ["forward", "back", "left", "right"].some(input.held);
    if ((e.shiftKey && !walking) || e.buttons & 4) {
      following = false;
      pan(dx, dy);
    } else {
      if (steers) glance = 0;
      else lookAside(turn);
      districtView.yaw += turn;
      districtView.pitch = tilt(districtView.pitch - dy * 0.004 * settings.mouse * upright());
    }
    return;
  }
  const rate = (2.5 * settings.mouse) / Math.max(480, innerHeight);
  if (steers) glance = 0;
  else lookAside(turn);
  state.yaw += turn;
  state.pitch = nod(state.pitch - dy * rate * upright());
};
canvas.onlostpointercapture = (e) => {
  touches.delete(e.pointerId);
  drag = null;
  canvas.classList.remove("held");
  // A click beside the drawer shuts it. A drag only turns the view.
  if (still) menu.close();
};

// ------------------------------------------------------------- on the picture
let bare = false, // nothing but the city
  rate = "";
/** A stick for the thumb. Pulled well past its rim she runs. */
const thumb = {
  start: (e) => thumb.move(e),
  move(e) {
    const x = e.x - e.node.ax - 48,
      y = e.y - e.node.ay - 48,
      r = Math.max(32, Math.hypot(x, y));
    hurry = r > 74;
    strafe = x / r;
    advance = -y / r;
  },
  end() {
    hurry = false;
    advance = strafe = 0;
  },
};
/** A way into the menu and, where there is something to board or ride, one
 * line about it. */
function hud() {
  if (bare || character?.open || guideShown) return null;
  const { text: does, note, does: name } = offering || {};
  return box("absolute inset-0", {},
    box("absolute left-4 top-4", { key: "menu" }, kit.button({ icon: "menu", name: "Menu", variant: "ghost", size: "lg", skip: true, cls: "bg-black/30 text-shadow", onPress: () => menu.open() })),
    settings.rate && text(rate, "absolute right-5 top-5 text-xs text-bone-2 tabular text-shadow", { key: "rate" }),
    offering && box("absolute inset-x-0 bottom-[10%] items-center touch:bottom-[24%]", { key: "prompt" },
      kit.prompt({ cap: does && input.device !== "touch" ? capOf(input, name) : null, label: does, note, skip: true, cls: "bg-black/45 pr-4 rounded-lg", onPress: offered ? () => offered?.() : undefined })),
    input.device === "touch" && !menu.page() && box("absolute left-6 bottom-6 size-[96] rounded-full border border-bone-3/30 bg-black/20", {
      key: "stick", role: "stick", label: "Walk", skip: true, drag: thumb,
      draw: (P, x, y, w, h, look) => P.box(x + 28 + strafe * 31, y + 28 - advance * 31, 40, 40, look.paint("bone-3/45"), { r: 20 }),
    }));
}
// The pages that show every component. They are fetched when first asked for.
let guideShown = false;
async function showGuide() {
  if (!window.guide)
    await new Promise((ok) => {
      const s = document.createElement("script");
      Object.assign(s, { src: "ui/guide.js" + stamp, onload: ok, onerror: () => (s.remove(), ok()) });
      document.body.append(s);
    });
  guideShown = !!window.guide;
  ui.seen = ui.keyed;
  ui.update();
}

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
  if (flying) Object.assign(ears, { x: v.x, y: v.y, z: v.z });
  else if (overhead) Object.assign(ears, { x: v.x, y: v.y, z: v.z + 1.5 });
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
    yaw: v.yaw, overhead: overhead && !flying, ortho: v.ortho || 0, riding: !!riding && !flying,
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
  if (!flying && overhead && districtView.ortho > 32) return;
  // From the free camera she is heard from where it hangs.
  const off = flying ? Math.hypot(me.x - flight.x, me.y - flight.y, me.z - flight.z) : 0;
  if (off > 22) return;
  cityNav.stand(me.x, me.y, me.ground, 0.3);
  sound.event(name, { surface: cityNav.ground(), speed: me.speed, wet: me.ground < 2.5, level: 1 / (1 + (off / 5) ** 2) });
  if (settings.rumble && name === "land") input.rumble(0.35, 0.5, 110);
}
// Browsers only allow sound after a first touch or key.
for (const type of ["pointerdown", "keydown"]) addEventListener(type, () => sound.start(), { capture: true });

// ------------------------------------------------------------- menu
const menu = createMenu({
  settings, input, apply,
  game: {
    levels: LEVELS, viewpoints, places, fullscreen,
    jump: (i) => (land(), jump(i)),
    showLevel: (i) => (land(), showLevel(i)),
    journey: () => journey,
    auto: walkRoute, skip: skipRoute, forget: endJourney,
    go: (place) => (land(), startJourney(place)),
    camera: () => (flying ? "free" : overhead ? "overhead" : "street"),
    look(way) {
      if (way === "free") return takeOff();
      land();
      if ((way === "overhead") !== overhead) switchCamera();
    },
    level: () => level,
    power: () => (land(), showPower()),
    overview() {
      land();
      if (!overhead) switchCamera();
      reset();
    },
    me: () => me,
    character: () => character?.show(),
    components: showGuide,
    play(steps) {
      stopAuto();
      if (!riding) me.play(steps);
    },
  },
});
let character = null; // as soon as she is there
front.views.push(
  { name: "hud", view: hud },
  { name: "menu", view: menu.view },
  { name: "character", view: () => character?.view() },
  { name: "guide", view: () => guideShown && guide.view(() => (guideShown = false)) },
  { name: "carried", view: kit.carrying },
);
if (matchMedia("(pointer: coarse)").matches) input.touch();
input.changed();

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
createRenderer(canvas)
  .then(async (draw) => {
    drawing = draw;
    me = createWalker(draw.rig, (x, y, z) => cityNav.stand(x, y, z, 0.6));
    me.heard = heard;
    character = createCharacter({ input, me, wall: draw.wall, lamp: carryLamp });
    draw.standing = (x, y, z) => cityNav.stand(x, y, z, 0.7) !== null;
    apply(settings);
    reset();
    switchCamera();
    jump(0);
    let last = performance.now(),
      counted = [last, 0],
      ready = false, whole = false, quiet = 0, stood = "";
    function frame(now) {
      requestAnimationFrame(frame);
      show(now);
    }
    function show(now) {
      const least = settings.cap ? 1000 / settings.cap : 0;
      if (now - last < least - 3) return;
      input.poll();
      const delta = clamp((now - last) / 1000, 0.001, 0.1);
      if (flying) fly(delta);
      else if (overhead) orbit(delta);
      else update(delta);
      // Aboard and between floors there is no room for a camera in front of her.
      const facing = character.open && !riding && !busy,
        v = facing ? character.look(delta) : flying ? flight : overhead ? districtView : state,
        t = now / 1000;
      v.tram = cityNav.tram(t).angle;
      v.lifts = [0, 1, 2, 3].map((i) => cityNav.lift(i, t));
      v.hands = clockHands();
      v.figure = me.pose(!facing && !flying && !overhead && state.boom < 0.75);
      draw.portrait(facing);
      // Her finest pictures are made ready while nothing moves, or behind the menu.
      if (!ready) {
        const still = `${me.x} ${me.y} ${me.yaw} ${v.yaw} ${v.pitch}`;
        quiet = still === stood ? quiet + delta : 0;
        stood = still;
        if (whole && (quiet > 1.5 || menu.open)) draw.prepare(ready = true);
      }
      if (v.figure) {
        v.figure.ground = cityNav.stand;
        v.figure.windTime = t;
        v.figure.twirl = facing;
        v.figure.dressed = character.dressed;
      }
      if (v.figure) v.figure.ring = facing || flying || riding || (!overhead && ownEyes()) ? 0 : overhead ? 1.5 : 0.42;
      draw(v, t);
      ui.frame(now);
      draw.pace(now - last, Math.max(16.7, least));
      listen(delta, v, t);
      last = now;
      counted[1]++;
      if (now - counted[0] > 500) {
        if (settings.rate) {
          rate = `${Math.round((counted[1] * 1000) / (now - counted[0]))} fps  ${Math.round(draw.info().quality * 100)}%`;
          ui.update();
        }
        counted = [now, 0];
        menu.tick();
      }
    }
    // Drivers finish their programs when they are first used. That happens
    // behind the title, so the first steps do not stutter.
    await front.ready;
    front.hand();
    // She comes in behind the title too. Whoever has to wait too long for her starts with her stand-in.
    await Promise.race([draw.herself, new Promise((ok) => setTimeout(ok, 20000))]);
    for (let k = 0; k < 8; k++) {
      show(last + 16);
      await draw.finished();
    }
    last = performance.now();
    counted = [last, 0];
    frame(last);
    front.enter();
    draw.whole = draw.enrich().catch((e) => console.error(e)).then(() => (whole = true));
    setTimeout(cityNav.prepare, 400);
  })
  .catch((e) => {
    console.error(e);
    front.fail(e.message);
  });
