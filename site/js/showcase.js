// The large view of a thing she wears or carries. The page behind it is
// blurred, and the thing itself, in its finest model, floats in front of it: it
// can be turned, moved and brought near enough to read what is stamped into it.
// Beside it are its card, what can be done with it, and what else fits its place.
//
// Whoever opens it says what belongs to a thing, freshly for every change:
//   about(id) => { thing: its picture and model, rounds: how many are in it, card: a box,
//                  acts: [{ label, onPress, … }] buttons, the first one is the main one,
//                  others: [{ id, …properties of a slot }] }
function createShowcase({ gl, input, arms, her, there }) {
  const small = matchMedia("(pointer: coarse)").matches,
    ROUNDS = 16, // pictures that make up one when nothing moves
    TURN = 0.0085, // radians for a point of the page
    REST = { yaw: 0, pitch: 0 };
  const stage = createStage({ gl, arms, her, small });
  const clampTo = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = (a, b, x) => { const t = clampTo((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  let id = null, last = null, // what is shown, and what was, while it fades
    about = null,
    fade = 0, // of the whole view, 0 to 1
    want = null, now = null, // names of models: the one asked for, and the one in the picture
    ready = false, waited = 0,
    solid = 0, // how much of the model can be seen
    seen = "", // the size of the window
    awake = 0, // seconds in which what lies behind is still drawn
    still = false, picture = null, drawn = "", round = 0,
    hung = 0, // seconds the suit has hung since it was last turned, Infinity once its skirt is at rest
    quality = 1, times = [], tried = 0, enough = false; // see pace()

  // ------------------------------------------------------------- how it lies
  const at = [0, 0, 0], // its middle, from the middle of the view, in metres
    rate = [0, 0], // radians a second, across and up
    pivot = [0, 0, 0]; // what it turns about, from its middle, in its own directions
  let yaw = 0, pitch = 0, zoom = 1, aim = 1, anchor = [0, 0],
    pull = null, // where the hand wants it: [yaw, pitch]
    grip = null, // where it was when the hand took hold
    homing = false;
  const model = () => (now && stage.things[now]) || null;
  const rest = () => model() || REST;
  const onto = (m, p) => [0, 1, 2].map((r) => m[r] * p[0] + m[r + 4] * p[1] + m[r + 8] * p[2]);
  const into = (m, p) => [0, 1, 2].map((c) => m[c * 4] * p[0] + m[c * 4 + 1] * p[1] + m[c * 4 + 2] * p[2]);
  const shape = () => {
    const [w, h] = ui.size;
    return w >= 1040 && h >= 560 ? "wide" : w > h ? "side" : "tall";
  };
  /** Where there is room for it: middle, width and height, in points of the page. */
  function area() {
    const [w, h] = ui.size;
    return {
      wide: () => ({ x: (w - 200) / 2, y: h * 0.49, w: Math.min(w - 640, 1500), h: h - 170 }),
      side: () => ({ x: w * 0.3, y: h * 0.5, w: w * 0.5, h: h - 60 }),
      tall: () => ({ x: w * 0.5, y: h * 0.29, w: w - 56, h: h * 0.46 }),
    }[shape()]();
  }
  /** Points of the page for a metre of it. */
  const scaleAt = (z) => {
    const m = model(), a = area();
    return m ? stage.fit(m, a.w, a.h, stage.turned(m.yaw, m.pitch)) * z : 1;
  };
  /** Near by, it turns about the spot in the middle of the view. Seen whole, about its own middle. */
  function hold() {
    const m = model(), near = smooth(1.15, 1.9, zoom);
    pivot.fill(0);
    if (!m || !near) return;
    const turn = stage.turned(yaw, pitch), { half } = m.box, from = into(turn, at.map((v) => -v)), way = into(turn, [0, 1, 0]);
    // Where a look straight ahead meets the box it lies in.
    let a = -9, b = 9;
    for (let k = 0; k < 3; k++) {
      if (Math.abs(way[k]) < 1e-6) continue;
      const p = (-half[k] - from[k]) / way[k], q = (half[k] - from[k]) / way[k];
      a = Math.max(a, Math.min(p, q));
      b = Math.min(b, Math.max(p, q));
    }
    const deep = a < b ? a : -from.reduce((s, v, k) => s + v * way[k], 0);
    for (let k = 0; k < 3; k++) pivot[k] = clampTo(from[k] + way[k] * deep, -half[k], half[k]) * near;
  }
  function turnTo(y, p) {
    const m = rest(), was = onto(stage.turned(yaw, pitch), pivot);
    yaw = y;
    pitch = clampTo(p, m.low ?? -1.45, m.high ?? 1.45);
    if (pitch !== p) rate[1] = 0;
    onto(stage.turned(yaw, pitch), pivot).forEach((v, k) => (at[k] += was[k] - v));
  }
  /** Come nearer, and keep what is at that point of the page where it is. */
  function closer(by, x, y) {
    const a = area();
    homing = false;
    aim = clampTo(aim * by, 0.75, rest().most || 4);
    anchor = x === undefined ? [0, 0] : [x - a.x, y - a.y];
  }
  function reset() {
    homing = true;
    rate.fill(0);
    pull = null;
    aim = 1;
    anchor = [0, 0];
    yaw -= Math.round((yaw - rest().yaw) / (2 * Math.PI)) * 2 * Math.PI;
  }
  /** It always stays in the view, however near. */
  function keep() {
    const m = model();
    if (!m) return;
    const turn = stage.turned(yaw, pitch), { half } = m.box, wide = (r) => Math.abs(turn[r]) * half[0] + Math.abs(turn[r + 4]) * half[1] + Math.abs(turn[r + 8]) * half[2], part = Math.max(0.5, 1 - 0.3 / zoom);
    at[0] = clampTo(at[0], -wide(0) * part, wide(0) * part);
    at[2] = clampTo(at[2], -wide(2) * part, wide(2) * part);
  }
  function step(dt) {
    const pad = input.look, trigger = input.holding.has(7) - input.holding.has(6), toward = (k) => 1 - Math.exp(-dt * k);
    if (trigger) closer(Math.exp(trigger * dt * 1.8));
    if ((pad.x || pad.y) && !pull) {
      if (!rate[0] && !rate[1]) hold();
      homing = false;
      rate[0] += (pad.x * 2.8 - rate[0]) * toward(9);
      rate[1] += (pad.y * 2.2 - rate[1]) * toward(9);
    } else if (pull) {
      // It has a little weight: it follows the hand, and goes on when that lets go.
      rate[0] = (pull[0] - yaw) * 24;
      rate[1] = (pull[1] - pitch) * 24;
    } else {
      const less = Math.exp(-dt * 3.6);
      rate.forEach((v, k) => (rate[k] = Math.abs(v * less) < 0.01 ? 0 : v * less));
    }
    if (homing) {
      const m = rest(), k = toward(7);
      pivot.fill(0);
      turnTo(yaw + (m.yaw - yaw) * k, pitch + (m.pitch - pitch) * k);
      at.forEach((v, i) => (at[i] = v * (1 - k)));
      if (Math.abs(yaw - m.yaw) + Math.abs(pitch - m.pitch) + Math.hypot(...at) < 1e-3) (homing = false), turnTo(m.yaw, m.pitch), at.fill(0);
    } else if (rate[0] || rate[1]) turnTo(yaw + rate[0] * Math.min(dt, 1 / 24), pitch + rate[1] * Math.min(dt, 1 / 24));
    if (zoom !== aim) {
      const was = scaleAt(zoom);
      zoom = Math.abs(aim / zoom - 1) < 0.0015 ? aim : zoom * (aim / zoom) ** toward(13);
      const by = 1 / scaleAt(zoom) - 1 / was;
      at[0] += anchor[0] * by;
      at[2] -= anchor[1] * by;
    }
    keep();
  }

  // ------------------------------------------------------------- its picture
  /** Draws it when something about it has changed, and then finer and finer until it is as good as it gets. */
  function render(dt) {
    const m = model();
    if (!m) return (picture = null);
    const { width, height } = gl.canvas, share = Math.min(1, Math.sqrt((small ? 1.5e6 : 4.3e6) / (width * height))), w = Math.round(width * share), h = Math.round(height * share), k = w / ui.size[0], a = area();
    m.has = about(id || last).rounds;
    const swings = m.sways && sways(dt),
      scale = scaleAt(zoom) * (0.9 + 0.1 * eased(fade)) * k,
      state = [now, yaw, pitch, ...at, scale, w, h, m.has, m.level, a.x, a.y].join(),
      moves = state !== drawn || swings;
    drawn = state;
    if (!moves && round >= ROUNDS && !m.lives) return;
    if (moves) {
      // A slow graphics card gets fewer points while it moves. When it lies still it has all of them again.
      pace(dt * 1000);
      round = 0;
    } else round++;
    picture = stage.draw({
      thing: m, turn: stage.turned(yaw, pitch), at, w, h, x: a.x * k, y: a.y * k, scale, round, quality: moves ? quality : 1,
      time: performance.now() / 1000,
      share: m.lives && round > 8 ? 1 / 8 : 0, // a flame goes on burning, so older pictures of it fade out
      look: [[0, at[1], 0], Math.hypot(a.w, a.h) * 0.62 * k / scale],
    });
  }
  /** Does the skirt still swing? Uneven frames would keep it trembling for ever, so the longer it has hung, the sooner it counts as at rest. */
  function sways(dt) {
    if (rate[0]) hung = 0;
    if (hung === Infinity) return false;
    const far = stage.swing(Math.min(dt, 1 / 24), rate[0]);
    hung += dt;
    if (!rate[0] && far < 6e-5 * 2 ** hung) hung = Infinity;
    return hung < Infinity;
  }
  /** Tries fewer points when it is slow, and keeps to that only if it helped. */
  function pace(ms) {
    if (ms > 90) return; // something else was going on
    times.push(ms);
    if (times.length < 14) return;
    const now_ = times.sort((a, b) => a - b)[7];
    times = [];
    if (tried && now_ > tried * 0.92) (quality = Math.min(1, quality / 0.8)), (enough = true);
    tried = 0;
    if (now_ > 24 && quality > 0.7 && !enough) (tried = now_), (quality *= 0.8);
  }
  const eased = (t) => 1 - (1 - t) ** 3;
  /** Fetch the model of what is asked for. She may still be on her way, then it is tried again. */
  function fetchIt(name) {
    ready = false;
    waited = 0;
    const m = stage.things[name];
    if (!m) return;
    m.ready().then(
      () => want === name && ((ready = true), ui.update()),
      () => setTimeout(() => want === name && !ready && fetchIt(name), 600),
    );
  }
  /** Once a frame, before the game is drawn. True when it need not be drawn, for it is as it was behind the blur. */
  function tick(dt) {
    if (!id && !fade) return (still = false);
    if (id && !there()) close();
    fade = clampTo(fade + (id ? dt / 0.34 : -dt / 0.22), 0, 1);
    const P = ui.painter;
    if (!id && !fade) {
      // All of its memory goes back, the programs stay for the next time.
      want = now = picture = last = about = null;
      solid = 0;
      drawn = "";
      stage.release();
      P.unblur();
      ui.update();
      return (still = false);
    }
    waited += dt;
    if (now !== want) {
      solid = Math.max(0, solid - dt / 0.12);
      if (!solid && ready) {
        now = want;
        const m = model();
        [yaw, pitch, zoom] = [m.yaw - 0.7, m.pitch, 1];
        at.fill(0);
        hung = 0;
        reset();
      }
    } else if (now) solid = Math.min(1, solid + dt / 0.2);
    if (now) {
      step(dt);
      render(dt);
    }
    // Drawing the game is also what fits the canvas to the window.
    const window_ = [innerWidth, innerHeight, devicePixelRatio].join();
    if (window_ !== seen) (seen = window_), (awake = Math.max(awake, 0.3));
    awake = Math.max(0, awake - dt);
    P.held = !!id && fade === 1 && !awake && P.kept;
    return (still = P.held);
  }

  // ------------------------------------------------------------- the page
  /** Is the thing under this point of the page? A little beside it counts too. */
  function touches(x, y, wide) {
    if (!now || solid < 0.5) return Math.hypot(x - area().x, y - area().y) < 150;
    const k = stage.size[0] / ui.size[0];
    return stage.covered(x * k, y * k, Math.round(wide * k));
  }
  let pressed = 0; // when it was last clicked
  function press(e) {
    if (!touches(e.x, e.y, input.device === "touch" ? 18 : 5)) return close();
    const t = performance.now(), twice = t - pressed < 380;
    pressed = twice ? 0 : t;
    if (twice) reset();
  }
  const drag = {
    wait: 4, any: true,
    start(e) {
      homing = false;
      hold();
      grip = { move: e.button === 2, yaw, pitch, x: 0, y: 0 };
      pull = grip.move ? null : [yaw, pitch];
      if (grip.move) rate.fill(0);
    },
    move(e) {
      if (!grip) return;
      const k = TURN * zoom ** -0.55, s = scaleAt(zoom), low = rest().low ?? -1.45, high = rest().high ?? 1.45;
      if (grip.move) {
        at[0] += (e.dx - grip.x) / s;
        at[2] -= (e.dy - grip.y) / s;
        [grip.x, grip.y] = [e.dx, e.dy];
      } else pull = [grip.yaw + e.dx * k, clampTo(grip.pitch + e.dy * k, low, high)];
    },
    // Thrown, it goes on for a while, but does not spin.
    end: () => ((grip = pull = null), rate.forEach((v, k) => (rate[k] = clampTo(v * 0.7, -4, 4)))),
  };
  const nudge = (x, y) => {
    homing = false;
    hold();
    rate[0] += x;
    rate[1] += y;
    return true;
  };
  function key(e) {
    if (/^(Equal|Minus|NumpadAdd|NumpadSubtract)$/.test(e.code)) return closer(/Equal|Add/.test(e.code) ? 1.35 : 1 / 1.35), true;
    if (e.code === "Home" || e.code === "Digit0") return reset(), true;
    const way = e.shiftKey && { ArrowLeft: [-1.4, 0], ArrowRight: [1.4, 0], ArrowUp: [0, -1.1], ArrowDown: [0, 1.1] }[e.code];
    return !!way && nudge(...way);
  }
  function open(what, describe = about) {
    if (id === what || !describe) return;
    if (!id && !fade) awake = 0;
    id = last = what;
    about = describe;
    const { thing } = about(id);
    if (thing !== want) fetchIt((want = thing));
    ui.update();
  }
  function close() {
    if (!id) return;
    id = null;
    pull = grip = null;
    awake = 0;
    ui.update();
  }
  /** Something behind has changed: show that too, for as long as it takes to settle. */
  const wake = (seconds = 0.9) => ((awake = seconds), ui.update());

  function paint(P, x, y, w, h, look) {
    const e = eased(fade), a = area();
    if (fade < 1 || (now ? solid < 1 || now !== want : waited < 0.6)) look.spin();
    P.blur(e, 0.4 * e);
    P.alpha *= e;
    if (picture && solid > 0) {
      const was = P.alpha;
      P.alpha *= solid;
      P.texture(() => picture, x, y, w, h);
      P.alpha = was;
    }
    if (want && now !== want && !(stage.things[want] && waited < 0.25)) {
      // Its small picture stands in until the model is there, and for things that have none.
      const size = Math.min(280, a.w, a.h), was = P.alpha;
      P.alpha *= stage.things[want] ? 0.4 : 1;
      P.thing(want, a.x - size / 2, a.y - size / 2, size);
      P.alpha = was;
    }
  }
  function view() {
    if (!id && !fade) return null;
    const { card, acts = [], others = [] } = about(id || last), form = shape(), going = !id, touch = input.device === "touch";
    const act = ({ onPress, stay, ...a }, i) => kit.button({ key: a.label, block: true, variant: i ? "default" : "solid", autofocus: !i, ...a, onPress: () => (onPress(), wake()) });
    const strip = others.length > 1 && box(form === "wide" ? "grid grid-cols-4 gap-1.5" : "grid grid-cols-[fill_60] gap-1.5", { key: "others" }, others.map((o) =>
      kit.slot({ key: o.id, fill: true, size: "md", ...o, on: o.id === (id || last), onPress: () => open(o.id), onContext: () => o.onContext && (o.onContext(), wake()) })));
    const parts = [box("shadow-2 rounded-lg", { key: "card" }, card), acts.length > 0 && box("gap-2", { key: "acts" }, acts.filter(Boolean).map(act)), strip];
    return box("absolute inset-0", { key: "showcase", over: { fill: true, passive: going }, scope: true, label: about(id || last).name, onBack: close, onKey: key, draw: paint },
      box("absolute inset-0 cursor-grab", { key: "stage", solid: !going, skip: true, onPress: press, drag, onZoom(e) {
        homing = false;
        const s = scaleAt(zoom);
        at[0] += e.dx / s;
        at[2] -= e.dy / s;
        closer(e.by, e.x, e.y);
      } }),
      form === "wide" ? box("absolute inset-y-0 right-8 w-[264] justify-center", { key: "side" }, box("gap-3", { solid: true, key: "col" }, parts))
        : form === "side" ? box("absolute inset-y-0 right-0 w-[40%] overflow-y-auto", { key: "side", solid: true }, box("gap-3 pl-2 pr-4 pt-[60] pb-4", {}, parts))
          : box("absolute inset-x-0 bottom-0 top-[55%] overflow-y-auto", { key: "side", solid: true }, box("gap-3 px-4 pb-5 pt-2", {}, parts)),
      form === "wide" && !touch && box("absolute left-8 bottom-5", { key: "tips" }, tips(input, [["+", 7, "Closer"]])),
      box(form === "wide" ? "absolute right-5 top-4" : "absolute right-3 top-3", { key: "shut" }, kit.button({ icon: "close", name: "Close", variant: "ghost", skip: true, cls: form === "wide" ? "" : "bg-black/45", onPress: close })));
  }
  return {
    open, close, view, tick, wake, stage,
    /** Its programs, some time before they are needed. */
    warm: () => stage.warm(),
    get shown() { return id; },
    /** The game is not drawn at the moment. */
    get still() { return still; },
    /** For the tests: how it lies, and how far its picture has come. */
    get state() { return { id, want, now, ready, solid, fade, yaw, pitch, zoom, at: [...at], round, quality, still, home: homing }; },
  };
}
