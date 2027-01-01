// The settings and the sidebar that shows them. A page is a function that
// describes it, and is asked again whenever something changes.
const DEFAULTS = {
  quality: "auto", resolution: 0, fog: 2, shadows: 2, shafts: 2, reflections: 2, detail: 1,
  noir: 0.5, bloom: 1, flare: 1,
  light: 1, grain: 1, view: 1, soft: true, cap: 0, rate: false,
  music: 0.65, effects: 0.8, muted: false,
  mouse: 1, capture: true, stick: 1, invert: false, deadzone: 0.16, distance: 5.2,
  alwaysRun: false, ring: true, hints: true, rumble: true, route: true,
  physical: false, speed: 1, skeleton: "", feet: true, head: true, hands: true, air: 16, wet: 0, // for developers
};
// What each quality sets. Automatic lets the resolution follow the frame rate.
const QUALITIES = {
  auto: { resolution: 0, fog: 2, shadows: 2, shafts: 2, reflections: 2, detail: 1 },
  low: { resolution: 0.6, fog: 1, shadows: 1, shafts: 0, reflections: 0, detail: 1.9 },
  medium: { resolution: 0.75, fog: 1, shadows: 1, shafts: 1, reflections: 1, detail: 1.35 },
  high: { resolution: 1, fog: 2, shadows: 2, shafts: 2, reflections: 2, detail: 1 },
  ultra: { resolution: 1, fog: 2, shadows: 2, shafts: 2, reflections: 2, detail: 0.6 },
};
const STORE = "lowtown.settings";

function createStore() {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(STORE)) || {};
  } catch {
    // Private windows may refuse. Settings then last for this visit.
  }
  const settings = { ...DEFAULTS };
  for (const key of Object.keys(DEFAULTS))
    if (typeof saved.settings?.[key] === typeof DEFAULTS[key]) settings[key] = saved.settings[key];
  let timer;
  return {
    settings,
    bindings: saved.bindings,
    save(bindings) {
      clearTimeout(timer);
      timer = setTimeout(() => {
        try {
          // Only what was changed, so better defaults still reach everybody.
          const own = Object.fromEntries(Object.entries(settings).filter(([k, v]) => v !== DEFAULTS[k] && k !== "speed"));
          localStorage.setItem(STORE, JSON.stringify({ settings: own, bindings: bindings() }));
        } catch {}
      }, 200);
    },
  };
}

/** What to press for an action, as a picture. */
function capOf(input, name, kind = input.device === "pad" && Number.isInteger(input.buttons[name]) ? "button" : "key") {
  if (kind === "button") return Number.isInteger(input.buttons[name]) ? kit.pad(input.buttons[name], input.family(), input.button(name)) : null;
  return input.keys[name] ? kit.key(input.key(name)) : null;
}
/** What the keys or buttons do on a page that is open. */
const tips = (input, more = []) => {
  if (input.device === "touch") return null;
  const pad = input.device === "pad",
    say = (caps, label) => box("flex items-center gap-1.5", { key: label }, caps, text(label, "text-sm text-dim ml-1 nowrap"));
  return box("flex flex-wrap items-center gap-x-4 gap-y-2", {},
    pad
      ? [say(kit.pad(0, input.family(), input.glyph(0)), "Choose"), ...more.map(([, i, label]) => say(kit.pad(i, input.family(), input.glyph(i)), label)), say(kit.pad(1, input.family(), input.glyph(1)), "Back")]
      : [say([kit.key("↑"), kit.key("↓")], "Move"), say(kit.key("Enter"), "Choose"), ...more.map(([key, , label]) => say(kit.key(key), label)), say(kit.key("Esc"), "Back")]);
};

function createMenu({ settings, input, apply, game }) {
  let page = null, // null while the sidebar is shut
    trail = [], // pages to go back to, with the row that was chosen
    hands = "keys", // which controls the page shows
    pads = null, // the controller that was there last
    waiting = null, // the action that is getting a new key
    given = null, // the button that has just done its work
    words = ""; // what is looked up in the directory

  // ------------------------------------------------------------------ rows
  const ROW = "flex items-center gap-4 px-3 min-h-[46]";
  const heading = (label) => box("px-3 pt-6 pb-2", { key: "# " + label }, kit.heading(label));
  const group = (...rows) => box("pb-5", {}, rows);
  const link = (label, onPress, more = {}) => kit.row({ key: label, label, onPress, ...more });
  const line = (label, control) => box(ROW, { key: label }, text(label, "flex-1 leading-tight"), control);
  function toggle(label, on, set) {
    const to = (v) => v !== on && set(v);
    return box(cx(ROW, "rounded-md bg-clear hover:bg-hover ring-none"),
      { key: label, role: "switch", label, on, onPress: () => set(!on), onSteer: (way) => (way === "left" || way === "right") && (to(way === "right"), true) },
      text(label, "flex-1 leading-tight"),
      box("p-[2] -mr-1 rounded-full border-2 border-clear focus:border-bone-3", {}, kit.knob()));
  }
  /** Few choices lie side by side, many open as a list. */
  const choice = (label, options, value, onChange) =>
    line(label, options.length < 4
      ? kit.segmented({ name: label, size: "sm", options, value, onChange })
      : box("w-[176]", {}, kit.select({ name: label, size: "sm", options, value, onChange, placeholder: "Custom" })));
  const pick = (label, key, options) => choice(label, options, settings[key], (v) => change({ [key]: v }));
  const flip = (label, key) => toggle(label, settings[key], (v) => change({ [key]: v }));
  const slider = (label, key, min, max, step, show) =>
    box("px-3 pt-2 pb-3 gap-2", { key: label },
      box("flex justify-between leading-tight", {}, text(label), text(show(settings[key]), "tabular text-bone-2")),
      kit.slider({ label, value: settings[key], min, max, step, onChange: (v) => change({ [key]: v }) }));
  const percent = (v) => Math.round(v * 100) + "%";
  const restore = (names) =>
    box("px-3 pt-6", { key: "restore" }, kit.button({ label: "Restore defaults", icon: "refresh", variant: "flat", block: true, onPress: () => change(Object.fromEntries(names.map((k) => [k, DEFAULTS[k]]))) }));

  function change(changes) {
    if (changes.quality) Object.assign(changes, QUALITIES[changes.quality]);
    else if (["resolution", "fog", "shadows", "shafts", "reflections", "detail"].some((k) => k in changes)) changes.quality = "custom";
    Object.assign(settings, changes);
    apply(changes);
    ui.update();
  }

  /** Where the walker is being led, while there is a route. */
  function directions() {
    const j = game.journey();
    if (!j) return null;
    return box("px-3 pb-6", { key: "route" },
      kit.card({ title: j.name, action: kit.button({ icon: "close", name: "Clear the route", variant: "ghost", size: "sm", cls: "-my-1 -mr-1", onPress: game.forget }) },
        box("gap-2", {}, j.steps.map((step, i) => box("flex gap-3 leading-tight", { key: i }, text(i + 1, "text-dim tabular min-w-[16]"), text(step, "flex-1")))),
        box("flex gap-2 pt-1", {},
          kit.button({ label: j.auto ? "Stop" : "Walk there", icon: "walk", variant: "solid", size: "sm", onPress: () => (close(), game.auto()) }),
          kit.button({ label: "Skip to the door", size: "sm", onPress: () => (close(), game.skip()) }))));
  }

  // ------------------------------------------------------------------ pages
  const LEVELS = [[0, "Off"], [1, "Light"], [2, "Full"]];
  const pages = {
    Lowtown: () => [
      directions(),
      ...[["Continue"], ["Character", "Directory"], ["Graphics", "Sound", "Gameplay", "Controls"], ["Developer", "Credits"]].map((names) =>
        group(...names.map((name) => link(name, { Continue: close, Character: () => (close(), game.character()) }[name] || (() => show(name)), { size: "lg", autofocus: name === "Continue" })))),
    ],
    Directory: () => {
      const found = game.places(words);
      return [
        box("px-3 pb-1", {}, kit.input({ label: "Find", icon: "search", placeholder: "Find", clear: true, value: words, autofocus: input.device !== "touch", onInput: (v) => (words = v), onEnter: () => found[0] && (close(), game.go(found[0][1][0])) })),
        found.length
          ? found.map(([quarter, places]) => [heading(quarter), places.map((place, i) => link(place[0], () => (close(), game.go(place)), { key: quarter + i }))])
          : text("No results", "text-dim px-3 py-4"),
      ];
    },
    Views: () => [
      choice("Camera", [["street", "Street"], ["overhead", "Above"], ["free", "Free"]], game.camera(), (v) => game.look(v)),
      choice("Levels", [[null, "All"], ...game.levels.map(([, name], i) => [i, name])], game.level(), (v) => game.showLevel(v)),
      heading("Viewpoints"),
      ...game.viewpoints.map((v, i) => link(v.label, () => look(() => game.jump(i)))),
      link("The power column", () => look(game.power)),
      link("The whole city", () => look(game.overview)),
    ],
    Developer: () => [
      group(...["Poses", "Rig", "Views", "Performance"].map((name) => link(name, () => show(name), { autofocus: name === "Poses" })), link("Components", () => (close(), game.components()))),
      heading("Ammunition"),
      flip("Physicalised ammo", "physical"),
      link("Refill", game.refill),
      heading("City"),
      link("Mend what is broken", game.mend),
      heading("Skin"),
      slider("Temperature", "air", -10, 45, 1, (v) => v + " °C"),
      slider("Wetness", "wet", 0, 1, 0.25, percent),
      heading("Time"),
      pick("Speed", "speed", [[1, "Full"], [0.5, "Half"], [0.1, "Tenth"]]),
      flip("Show frame rate", "rate"),
      restore(["physical", "air", "wet", "speed", "rate", "skeleton", "feet", "head", "hands"]),
    ],
    Performance: () => {
      const rec = game.recorder(), r = rec?.result, s = r?.summary, ms = (v) => (v === null || v === undefined ? "–" : v.toFixed(1) + " ms"), row = (label, value) => line(label, text(value, "text-bone-2 tabular"));
      const give = (name, done, run) => kit.button({ label: given === name ? done : name, variant: "flat", cls: "flex-1", onPress: async () => ((given = await run().then(() => name, () => null)), ui.update(), setTimeout(() => ((given = null), ui.update()), 2000)) });
      return [
        box("px-3 pt-3 pb-2", { key: "record" }, kit.button({ label: rec?.closing ? "One moment" : "Record 10 seconds", variant: "solid", block: true, autofocus: true, disabled: !rec || rec.closing, onPress: game.record })),
        r && [
          heading("Frames"),
          box("mx-3 mb-3 h-[84] bg-ink-1 rounded-md overflow-hidden", { key: "chart", draw(P, x, y, w, h, look) {
            const n = Math.min(r.gaps.length, Math.floor(w / 2)), top = Math.min(200, Math.max(40, s.gap.most)), red = look.paint("error-4"), calm = look.paint("bone-3");
            for (let i = 0; i < n; i++) {
              const v = Math.max(...r.gaps.slice(Math.floor((i * r.gaps.length) / n), Math.max(Math.floor(((i + 1) * r.gaps.length) / n), Math.floor((i * r.gaps.length) / n) + 1))), high = Math.max(1, Math.min(1, v / top) * (h - 4));
              P.box(x + (i * w) / n, y + h - high, Math.max(1, w / n - 1), high, v > 50 ? red : calm);
            }
          } }),
          row("Frames per second", String(s["pictures a second"])), row("Median", ms(s.gap.half)), row("99%", ms(s.gap["99%"])), row("Slowest", ms(s.gap.most)),
          heading("Per frame"),
          row("Processor", ms(s.processor.half)), row("Graphics card", ms(s.card?.half)), row("Draws", String(Math.round(s.draws.half))), row("Triangles", Math.round(s.triangles.half).toLocaleString("en")),
          box("flex gap-3 px-3 pt-5", { key: "give" },
            give("Save", "Saved", async () => {
              const a = document.createElement("a"), url = URL.createObjectURL(new Blob([rec.text()], { type: "application/json" }));
              Object.assign(a, { href: url, download: `spire-performance-${r.made.slice(0, 19).replace(/[:T]/g, "-")}.json` }).click();
              setTimeout(() => URL.revokeObjectURL(url), 5000);
            }),
            give("Copy summary", "Copied", () => navigator.clipboard.writeText(rec.text(true)))),
        ],
      ];
    },
    Rig: () => [
      pick("Skeleton", "skeleton", [["", "Off"], ["body", "Body"], ["clips", "Clips"]]),
      flip("Feet on the floor", "feet"),
      flip("Head follows the view", "head"),
      flip("Hands on the gun", "hands"),
    ],
    Poses: () => {
      const me = game.me(), gun = game.gun();
      return [
        heading("Stance"),
        toggle("Crouch", !!me.crouch, (v) => (me.crouch = v)),
        toggle("March", !!me.formal, (v) => (me.formal = v)),
        gun && toggle("Gun drawn", gun.drawn, gun.draw),
        gun?.drawn && toggle("Stock open", gun.stock, () => gun.play("stock")),
        gun && [
          heading("Aiming"),
          toggle("Aim, one hand", gun.posing?.hands === "one", (v) => gun.pose(v ? "one" : null)),
          toggle("Aim, stock open", gun.posing?.hands === "two", (v) => gun.pose(v ? "two" : null)),
          gun.posing && choice("Height", [[-0.7, "Down"], [0, "Level"], [0.6, "Up"]], gun.posing.pitch, (v) => gun.pose(gun.posing.hands, v)),
        ],
        ...Object.entries(MOVES).map(([name, moves]) => [
          heading(name),
          box("grid grid-cols-2 gap-x-1", { key: name }, Object.entries(moves).map(([label, steps]) => link(label, () => game.play(steps), { on: steps.includes(me.playing) }))),
        ]),
      ];
    },
    Graphics: () => [
      pick("Quality", "quality", [["auto", "Automatic"], ["low", "Low"], ["medium", "Medium"], ["high", "High"], ["ultra", "Ultra"]]),
      pick("Resolution", "resolution", [[0, "Automatic"], [0.5, "50%"], [0.6, "60%"], [0.75, "75%"], [0.87, "87%"], [1, "100%"]]),
      pick("Fog and cloud", "fog", LEVELS),
      pick("Shadows", "shadows", LEVELS),
      pick("Light shafts", "shafts", LEVELS),
      pick("Reflections", "reflections", LEVELS),
      pick("Distant detail", "detail", [[1.9, "Low"], [1.35, "Medium"], [1, "High"], [0.6, "Ultra"]]),
      heading("Picture"),
      slider("Brightness", "light", 0.6, 1.8, 0.05, percent),
      slider("Noir", "noir", 0, 1, 0.05, percent),
      slider("Lamp glow", "bloom", 0, 2, 0.05, percent),
      slider("Lens streaks", "flare", 0, 2, 0.05, percent),
      slider("Film grain", "grain", 0, 2, 0.05, percent),
      flip("Soft character edges", "soft"),
      pick("Field of view", "view", [[0.85, "Narrow"], [1, "Normal"], [1.15, "Wide"], [1.3, "Very wide"]]),
      heading("Frames"),
      pick("Frame limit", "cap", [[0, "None"], [0.5, "Half"], [60, "60"], [30, "30"]]),
      document.fullscreenEnabled && toggle("Fullscreen", !!document.fullscreenElement, game.fullscreen),
      restore(["quality", "resolution", "fog", "shadows", "shafts", "reflections", "detail", "light", "noir", "bloom", "flare", "grain", "soft", "view", "cap"]),
    ],
    Sound: () => [
      toggle("Sound", !settings.muted, (v) => change({ muted: !v })),
      slider("Music", "music", 0, 1, 0.05, percent),
      slider("City and footsteps", "effects", 0, 1, 0.05, percent),
      restore(["music", "effects", "muted"]),
    ],
    Gameplay: () => [
      flip("Always run", "alwaysRun"),
      slider("Camera distance", "distance", 2.2, 10, 0.1, (v) => v.toFixed(1) + " m"),
      flip("Ring under the walker", "ring"),
      flip("Chalk line along a route", "route"),
      flip("On-screen hints", "hints"),
      heading("Looking around"),
      slider("Mouse speed", "mouse", 0.3, 3, 0.1, percent),
      flip("Capture the mouse", "capture"),
      slider("Controller speed", "stick", 0.3, 3, 0.1, percent),
      flip("Invert up and down", "invert"),
      heading("Controller"),
      slider("Dead zone", "deadzone", 0.05, 0.4, 0.01, percent),
      flip("Vibration", "rumble"),
      restore(["alwaysRun", "distance", "ring", "route", "hints", "mouse", "capture", "stick", "invert", "deadzone", "rumble"]),
    ],
    Controls: () => {
      const pad = hands === "pad", kind = pad ? "button" : "key",
        under = (picture, label) => box("items-center justify-end gap-3", { key: label }, picture, text(label, "text-sm text-dim text-center leading-tight"));
      const picture = pad
        ? box("items-center gap-3 pt-6 pb-2", { key: "pad" },
          kit.gamepad({ family: input.pad ? input.family() : "xbox", width: 304, faint: !input.pad, down: input.pad ? () => input.holding : undefined, axes: () => input.pad?.axes || [0, 0, 0, 0], chosen: () => input.buttons[ui.focused?.p.bound] }),
          kit.badge({ label: !input.pad ? "Not connected" : input.family() === "sony" ? "PlayStation" : "Xbox", tone: input.pad ? "success" : undefined }))
        : box("flex justify-between items-end px-3 pt-7 pb-3", { key: "keys" },
          under(box("items-center gap-1", {}, kit.key(input.key("forward")), box("flex gap-1", {}, ["left", "back", "right"].map((name) => box("", { key: name }, kit.key(input.key(name)))))), "Walk"),
          under(kit.mouse("left", 60), "Look, fire"), under(kit.mouse("right", 60), settings.capture ? "Aim" : "Steer, aim"), under(kit.mouse("wheel", 60), "Distance"));
      const rows = [];
      let part = "";
      if (pad) rows.push(heading("Sticks"), line("Walk", text("Left stick", "text-bone-2")), line("Look", text("Right stick", "text-bone-2")));
      for (const [name, [label, , standard, in_]] of Object.entries(ACTIONS)) {
        // The sticks walk and look. Nothing to choose there.
        if (pad && standard === null && input.buttons[name] === null && /^(forward|back|left|right|turn)/.test(name)) continue;
        if (in_ !== part) rows.push(heading((part = in_)));
        const now = waiting === name;
        rows.push(box(cx(ROW, "rounded-md ring-none bg-clear hover:bg-hover focus:bg-bone-3 focus:text-black py-1.5"), {
          key: name, bound: name, role: "button", label, value: pad ? input.button(name) : input.key(name), force: now ? "focus" : "",
          async onPress() {
            waiting = name;
            await input.rebind(name, kind);
            waiting = null;
            apply({});
            ui.update();
          },
        }, text(label, "flex-1 leading-tight"), now ? text(pad ? "Press a button" : "Press a key", "text-sm") : capOf(input, name, kind) || text("–", "text-dim focus:text-black px-3")));
      }
      return [
        box("px-3", { key: "tabs" }, kit.tabs({ name: "Controls", autofocus: true, value: hands, options: [["keys", "Keyboard and mouse"], ["pad", "Controller"]], onChange: (v) => (hands = v) })),
        picture, rows,
        box("px-3 pt-6", { key: "restore" }, kit.button({ label: "Restore defaults", icon: "refresh", variant: "flat", block: true, onPress: () => (input.reset(), apply({})) })),
      ];
    },
    Credits: () =>
      [["Music", ["Last Register"]], ["Animation", ["Universal Animation Library", "Quaternius", "CC0"]], ["Footsteps", ["Vrymaa", "alec_mackay", "SpliceSound", "sturmankin", "Breezy2000uk", "IENBA", "Freesound, CC0"]], ["Gun", ["Still North Media", "Freesound, CC0"]]].map(([name, lines]) => [
        heading(name), box("px-3 gap-1", { key: name }, lines.map((l, i) => text(l, i ? "text-bone-2" : ""))),
      ]),
  };

  /** Show something in the city. On a phone the sidebar has to make way. */
  function look(run) {
    run();
    if (innerWidth < 700) close();
  }

  // ------------------------------------------------------------------ moving about
  function show(name, replace = false) {
    if (page && !replace && page !== name) trail.push([page, ui.focused && ui.name(ui.focused)]);
    if (name === "Controls" && page !== name) hands = input.device === "pad" || (input.pad && input.device !== "keys") ? "pad" : "keys";
    if (name === "Directory" && page !== name) words = "";
    if (!page) ui.seen = ui.keyed;
    page = name;
    input.clear();
    ui.update();
  }
  function close() {
    if (!page) return;
    input.cancel();
    page = null;
    trail = [];
    ui.update();
  }
  function goBack() {
    if (input.waiting()) return input.cancel();
    if (!trail.length) return close();
    const [name, at] = trail.pop();
    show(name, true);
    if (at) ui.focus(at);
  }
  const view = () =>
    page && box("absolute inset-y-0 left-0 w-[400] max-w-full bg-page border-r enter-left duration-slow", { solid: true, scope: true, onBack: goBack, label: "Menu" },
      box("flex items-center gap-2 pl-7 pr-4 pt-6 pb-5 shrink-0", {},
        trail.length > 0 && kit.button({ key: "back", icon: "left", name: "Back", variant: "ghost", cls: "-ml-3", skip: true, onPress: goBack }),
        kit.title(page, "flex-1"),
        kit.button({ key: "shut", icon: "close", name: "Close", variant: "ghost", skip: true, onPress: close })),
      box("flex-1 overflow-y-auto", { key: "page " + page }, box("px-4 pb-7", {}, pages[page]())),
      input.device !== "touch" && box("px-7 py-4 shrink-0 border-t", { key: "tips" }, tips(input)));
  return {
    view,
    open(name = "Lowtown") {
      const over = { Poses: "Developer", Rig: "Developer", Views: "Developer", Performance: "Developer" }[name];
      trail = name === "Lowtown" ? [] : over ? [["Lowtown", over], [over, name]] : [["Lowtown", name]];
      show(name, true);
    },
    close,
    toggle(name = "Lowtown") {
      page && (name === "Lowtown" || page === name) ? close() : this.open(name);
    },
    page: () => page,
    change,
    /** The controls changed, or what is held. */
    refresh() {
      const now = input.pad && input.family();
      if (page === "Controls" && now && now !== pads) hands = "pad";
      pads = now;
      ui.update();
    },
    /** Twice a second: what the walker does may have changed by itself. */
    tick: () => page === "Poses" && ui.update(),
  };
}
