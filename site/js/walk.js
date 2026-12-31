const get = (id) => document.getElementById(id);
const canvas = document.querySelector("canvas");
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const CENTER = [7.85, 11.55],
  EYE = 1.65;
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
  ringSpot("The Promenade", 50.6, 0.36, 3.16, -1.45, 0.1),
  ringSpot("The Gallery", 53.4, 0.72, 8.26, -1.75, -0.08),
  ringSpot("The Skyway", 26, Math.PI / 3, 13.36, 0.12, -0.05),
  ringSpot("The Terraces", 70.5, 2.6, 8.26, -1.5, 0.08),
];
const state = { ortho: 0, pitch: 0 };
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
  busy = false;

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
  const level = groundLevel(districtView.x, districtView.y);
  const to = districtView.power ? 20 : level * (1 - wide) + 1.2 + 19 * wide;
  if (settle || districtView.z === undefined) districtView.z = to;
  else {
    const step = (to - districtView.z) * 0.12;
    if (Math.abs(step) > 0.002) districtView.z += step;
  }
  districtView.floor = level;
}
function reset() {
  zoom = 1;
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
  zoom = clamp(zoom * amount, 1.85 / viewSize(), 1.55);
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
  const change = dt * innerHeight * 0.48;
  districtView.yaw +=
    dt *
    1.42 *
    (held("KeyE") - held("KeyQ") + held("ArrowRight") - held("ArrowLeft"));
  if (keys.size) {
    pan(
      change * (held("KeyA") - held("KeyD")),
      change * (held("KeyW") - held("KeyS")),
    );
    const rate =
      held("Minus") - held("Equal") + held("ArrowDown") - held("ArrowUp");
    if (rate) magnify(Math.exp(dt * rate));
  }
  fit(false);
  get("needle").style.transform = "rotate(" + -districtView.yaw + "rad)";
}
function switchCamera() {
  overhead = !overhead;
  document.body.classList.toggle("overhead", overhead);
  get("switch").textContent = overhead ? "Walk streets" : "District view";
  if (!overhead && !riding && districtView.ortho < 30 && !journey) {
    // Step down into the street that was being looked at.
    const h = cityNav.stand(districtView.x, districtView.y, districtView.floor, 0.6);
    if (h !== null)
      Object.assign(state, {
        x: districtView.x,
        y: districtView.y,
        yaw: districtView.yaw,
        pitch: 0.02,
        ground: h,
      });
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
  Object.assign(districtView, {
    power: true,
    x: 7.85,
    y: 11.55,
    pitch: -0.45,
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
  Object.assign(districtView, { x: -0.92, y: 3.95, yaw: -0.65, pitch: -0.83 });
  zoom = 5.5 / viewSize();
  fit();
};
get("plus").onclick = () => magnify(0.76);
get("minus").onclick = () => magnify(1 / 0.76);
addEventListener("resize", () => fit());
canvas.onwheel = (e) => {
  if (!overhead) return;
  e.preventDefault();
  const before = districtView.ortho;
  const z = districtView.z;
  magnify(
    Math.exp(clamp(e.deltaY * (e.deltaMode ? 0.045 : 0.0013), -0.44, 0.44)),
  );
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
  Object.assign(state, { x, y, ground: h ?? z });
  if (!cityNav.stairs()) state.floor = state.ground;
}
function jump(i) {
  current = (i + viewpoints.length) % viewpoints.length;
  const v = viewpoints[current];
  riding = null;
  get("place").textContent = v.label;
  Object.assign(state, { yaw: v.yaw, pitch: v.pitch });
  settle(v.x, v.y, v.z);
  state.z = state.ground + EYE;
}
function canWalk(x, y) {
  return cityNav.stand(x, y, state.ground, 0.44) !== null;
}
function step(dx, dy) {
  const n = Math.ceil(Math.hypot(dx, dy) / 0.08);
  for (let i = 0; i < n; i++) {
    for (const [ex, ey] of [
      [dx / n, 0],
      [0, dy / n],
    ]) {
      const h = cityNav.stand(state.x + ex, state.y + ey, state.ground, 0.44);
      if (h === null) continue;
      state.x += ex;
      state.y += ey;
      state.ground = h;
      if (!cityNav.stairs()) state.floor = h;
    }
  }
}
let stride = 0;
function update(dt) {
  const held = (k) => +keys.has(k);
  const forward =
    held("KeyW") - held("KeyS") + held("ArrowUp") - held("ArrowDown") + advance;
  const right = held("KeyD") - held("KeyA") + strafe;
  state.yaw += dt * 1.65 * (held("ArrowRight") - held("ArrowLeft"));
  if (forward || right) stopAuto();
  if (riding) ride(dt, forward);
  else {
    let speed =
      (held("ShiftLeft") || held("ShiftRight") ? 5.6 : 2.85) /
      Math.max(1, Math.hypot(forward, right));
    const s = Math.sin(state.yaw),
      c = Math.cos(state.yaw);
    const before = [state.x, state.y];
    step(
      (forward * s + right * c) * speed * dt,
      (forward * c - right * s) * speed * dt,
    );
    if (journey?.auto) follow(dt);
    stride += Math.hypot(state.x - before[0], state.y - before[1]);
    // The camera glides over individual steps instead of ticking up them.
    const z = state.ground + EYE + 0.018 * Math.sin(stride * 4.4);
    state.z += (z - state.z) * Math.min(1, dt * 11);
    if (Math.abs(z - state.z) < 0.0005) state.z = z;
    if (Math.abs(state.z - z) > 1.2) state.z = z;
  }
  if (journey) track();
  offer();
}

// ------------------------------------------------------------- tram and lifts
const trainAt = () => cityNav.tram(seconds());
function ride(dt, forward) {
  const now = trainAt();
  // Walk the length of the car. The doors decide when to leave.
  const facing = Math.sin(state.yaw + now.angle);
  riding.offset = clamp(
    riding.offset - (forward * facing * dt * 1.8) / 47,
    -0.29,
    0.29,
  );
  const at = now.angle + riding.offset;
  Object.assign(state, polar(47 + 0.12, at, 3.16 + 0.27 + EYE - 0.12));
  state.yaw -= now.angle - riding.angle;
  if (Math.abs(now.angle - riding.angle) > 3) state.yaw += 0;
  riding.angle = now.angle;
  state.ground = 3.16;
  state.floor = 3.16;
  if (journey?.auto && riding.to === now.stop && now.open && now.left < 6.5)
    alight();
}
function board() {
  const now = trainAt();
  const here = Math.atan2(-(state.x - CENTER[0]), state.y - CENTER[1]);
  let offset = here - now.angle;
  offset = Math.atan2(Math.sin(offset), Math.cos(offset));
  // Step in through the nearest door.
  const car = clamp(Math.round(offset / 0.1075 + 2.5), 0, 5);
  riding = { angle: now.angle, offset: (car - 2.5) * 0.1075, to: null };
  state.yaw = -now.angle + Math.PI;
  state.pitch = 0;
  const leg = journey?.legs[journey.leg];
  if (leg?.tram) riding.to = leg.tram[1];
}
function alight() {
  const now = trainAt();
  const p = polar(49.6, now.angle + riding.offset, 3.16);
  riding = null;
  settle(p.x, p.y, p.z);
  state.yaw = -now.angle;
  if (journey) {
    const leg = journey.legs[journey.leg];
    if (leg?.tram && leg.tram[1] === now.stop) nextLeg();
    else if (journey) reroute();
  }
}
async function takeLift(from, to) {
  if (busy) return;
  busy = true;
  get("fade").classList.add("dark");
  await new Promise((r) => setTimeout(r, 750));
  settle(to.x, to.y, to.z);
  state.z = state.ground + EYE;
  await new Promise((r) => setTimeout(r, 420));
  get("fade").classList.remove("dark");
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
    const r = Math.hypot(state.x - CENTER[0], state.y - CENTER[1]);
    if (Math.abs(state.ground - 3.16) < 0.3 && r > 48.2 && r < 52.4) {
      const here = Math.atan2(-(state.x - CENTER[0]), state.y - CENTER[1]);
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
            Math.hypot(p.x - state.x, p.y - state.y) < 1.5 &&
            Math.abs(p.z - state.ground) < 1,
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
    { x: state.x, y: state.y, z: state.ground },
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
    state.yaw = Math.atan2(p.x - state.x, p.y - state.y);
    state.pitch = 0;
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
    const now = trainAt();
    const a = -district.stops[leg.tram[0]][1] + Math.PI;
    turn(a, dt);
    if (now.open && now.stop === leg.tram[0] && now.left > 0.8) board();
    return;
  }
  let left = 3.1 * dt;
  while (left > 0 && journey.point < leg.points.length) {
    const p = leg.points[journey.point],
      dx = p.x - state.x,
      dy = p.y - state.y,
      d = Math.hypot(dx, dy);
    if (d <= left + 0.02) {
      const h = cityNav.stand(p.x, p.y, state.ground, 0.6);
      state.x = p.x;
      state.y = p.y;
      state.ground = h ?? p.z;
      if (!cityNav.stairs()) state.floor = state.ground;
      left -= d;
      journey.point++;
    } else {
      const h = cityNav.stand(
        state.x + (dx / d) * left,
        state.y + (dy / d) * left,
        state.ground,
        0.6,
      );
      state.x += (dx / d) * left;
      state.y += (dy / d) * left;
      if (h !== null) {
        state.ground = h;
        if (!cityNav.stairs()) state.floor = h;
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
    at = { x: state.x, y: state.y, z: state.ground };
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
  if (Math.hypot(at.x - state.x, at.y - state.y) > 0.3)
    turn(Math.atan2(at.x - state.x, at.y - state.y), dt);
  state.pitch +=
    (clamp((at.z - state.ground) * 0.12, -0.25, 0.22) - state.pitch) *
    Math.min(1, dt * 2);
}
function turn(to, dt) {
  const d = Math.atan2(Math.sin(to - state.yaw), Math.cos(to - state.yaw));
  state.yaw += d * Math.min(1, dt * 3.4);
}
function track() {
  // Progress for someone walking the line themselves.
  if (journey.auto || riding) return;
  const leg = journey.legs[journey.leg];
  if (!leg) return;
  const end = journey.legs[journey.legs.length - 1].points?.at(-1);
  const near = (p, r) =>
    p &&
    Math.hypot(p.x - state.x, p.y - state.y) < r &&
    Math.abs(p.z - state.ground) < 1.2;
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
  riding = null;
  settle(x, y, z);
  state.z = state.ground + EYE;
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
  "High bridges",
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
addEventListener("keydown", (e) => {
  if (e.code === "Escape") closeDirectory();
  if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
  if (e.target === get("search")) return;
  keys.add(e.code);
  if (e.code === "KeyP") get("power").click();
  if (e.code === "KeyH") toggle();
  if (e.code === "KeyG") {
    e.preventDefault();
    get("find").click();
  }
  if (e.code === "KeyE" && !overhead) offered?.();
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
canvas.onpointerdown = (e) => {
  if (!get("directory").hidden) closeDirectory();
  if (!overhead && drag) return;
  touches.set(e.pointerId, e);
  drag = e;
  canvas.setPointerCapture(e.pointerId);
};
canvas.onpointermove = (e) => {
  const old = touches.get(e.pointerId);
  if (!old) return;
  touches.set(e.pointerId, e);
  if (overhead) {
    const dx = e.clientX - old.clientX,
      dy = e.clientY - old.clientY;
    if (touches.size > 1) {
      const p = [...touches.values()].find((t) => t.pointerId !== e.pointerId);
      const len = (t) =>
        Math.max(5, Math.hypot(t.clientX - p.clientX, t.clientY - p.clientY));
      magnify(len(old) / len(e));
      pan(dx * 0.5, dy * 0.5);
    } else if (e.shiftKey || e.buttons > 1) pan(dx, dy);
    else {
      districtView.yaw += dx * 0.006;
      districtView.pitch = clamp(districtView.pitch - dy * 0.004, -1.47, -0.4);
    }
    return;
  }
  if (drag?.pointerId !== e.pointerId) return;
  const sensitivity = 1.78 / Math.max(480, innerHeight);
  state.yaw += (e.clientX - drag.clientX) * sensitivity;
  state.pitch = clamp(
    state.pitch - (e.clientY - drag.clientY) * sensitivity,
    -1.48,
    1.48,
  );
  drag = e;
};
canvas.onlostpointercapture = (e) => {
  touches.delete(e.pointerId);
  drag = null;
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
reset();
jump(0);
createRenderer(canvas, (text) => (get("status").textContent = text))
  .then((draw) => {
    drawing = draw;
    let last = performance.now();
    function frame(now) {
      const delta = Math.min(0.1, (now - last) / 1000);
      if (overhead) orbit(delta);
      else update(delta);
      const v = overhead ? districtView : state,
        t = now / 1000;
      v.tram = cityNav.tram(t).angle;
      v.lifts = [0, 1, 2, 3].map((i) => cityNav.lift(i, t));
      v.hands = clockHands();
      draw(v, t);
      draw.pace(now - last);
      last = now;
      requestAnimationFrame(frame);
    }
    frame(last);
    get("status").hidden = true;
    get("hud").hidden = false;
    setTimeout(() => cityNav.build(), 400);
  })
  .catch((e) => {
    console.error(e);
    get("status").textContent = e.message;
  });
