// The drawer: everything that is not the city itself. Pages are described as
// lists of rows, so keyboard, mouse, touch and controller share one way through.
const DEFAULTS = {
  quality: "auto", resolution: 0, fog: 2, shadows: 2, shafts: 2, reflections: 2, detail: 1,
  noir: 0.5, bloom: 1, flare: 1,
  light: 1, grain: 1, view: 1, cap: 0, rate: false,
  music: 0.65, effects: 0.8, muted: false,
  mouse: 1, stick: 1, invert: false, deadzone: 0.16, distance: 5.2,
  alwaysRun: false, ring: true, lamp: true, hints: true, rumble: true, route: true,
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
          const own = Object.fromEntries(Object.entries(settings).filter(([k, v]) => v !== DEFAULTS[k]));
          localStorage.setItem(STORE, JSON.stringify({ settings: own, bindings: bindings() }));
        } catch {}
      }, 200);
    },
  };
}

// Keys, mouse and controller as pictures. Everything is drawn here.
const ARROWS = { "←": 180, "→": 0, "↑": -90, "↓": 90 };
const CROSS = "M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z",
  ARMS = { 12: "M9 3h6v6H9Z", 13: "M9 15h6v6H9Z", 14: "M3 9h6v6H3Z", 15: "M15 9h6v6h-6Z" };
const SHAPES = [
  '<path d="m7 7 10 10M17 7 7 17"/>', '<circle cx="12" cy="12" r="5.6"/>',
  '<path d="M7 7h10v10H7Z"/>', '<path d="m12 6 6 10.6H6Z"/>',
];
function keycap(label) {
  const turn = ARROWS[label];
  return turn === undefined
    ? `<span class="key">${label.replace(/[<&]/g, (c) => ({ "<": "&lt;", "&": "&amp;" })[c])}</span>`
    : `<span class="key"><svg viewBox="0 0 24 24" style="rotate:${turn}deg"><path d="M5 12h13m-5-5 5 5-5 5"/></svg></span>`;
}
function padcap(i, family, name) {
  const svg = (inside, extra = "") => `<svg viewBox="0 0 24 24" ${extra}>${inside}</svg>`;
  if (i < 4) return `<span class="face ${family}${i}">${family === "sony" ? svg(SHAPES[i]) : name}</span>`;
  if (i < 8) return `<span class="${i < 6 ? "bumper" : "trigger"} ${i % 2 ? "right" : "left"}">${name}</span>`;
  if (i > 11 && i < 16) return `<span class="cross">${svg(`<path d="${CROSS}"/><path class="arm" d="${ARMS[i]}"/>`)}</span>`;
  if (i === 10 || i === 11) return `<span class="thumb">${name}</span>`;
  const icon = { 8: '<path d="M5 5h9v9H5ZM10 14v5h9v-9h-5"/>', 9: '<path d="M5 7h14M5 12h14M5 17h14"/>' }[i];
  return `<span class="pill">${icon && family === "xbox" ? svg(icon) : name}</span>`;
}
const MOUSE = (part) => `<svg class="mouse" viewBox="0 0 48 64"><rect x="6" y="3" width="36" height="58" rx="18"/><path d="M6 26h36M24 3v23"/>${
  part === "wheel" ? '<path class="lit" d="M24 11v9"/><path d="m18 38 6-6 6 6m-12 8 6 6 6-6"/>' : `<path class="fill" d="${part === "left" ? "M23 4v21H7V21A17 17 0 0 1 23 4Z" : "M25 4v21h16V21A17 17 0 0 0 25 4Z"}"/><path d="m16 38-6 6 6 6m16-12 6 6-6 6M10 44h28"/>`
}</svg>`;
/** A controller with every button in its place. Buttons carry their number. */
function gamepad(family) {
  const sony = family === "sony",
    stick = (i, x, y) => `<g class="stick" data-stick="${i - 10}"><circle cx="${x}" cy="${y}" r="25"/><circle class="b" data-b="${i}" cx="${x}" cy="${y}" r="17"/></g>`,
    [lx, ly, dx, dy] = sony ? [154, 142, 104, 94] : [104, 94, 154, 142];
  const faces = [[0, 24], [24, 0], [-24, 0], [0, -24]].map(([x, y], i) => {
    const cx = 296 + x, cy = 94 + y;
    return `<circle class="b ${family}${i}" data-b="${i}" cx="${cx}" cy="${cy}" r="12.5"/>` +
      (sony ? `<g class="${family}${i} sign" transform="translate(${cx - 9} ${cy - 9}) scale(.75)">${SHAPES[i]}</g>` : `<text class="${family}${i}" x="${cx}" y="${cy + 5}">${"ABXY"[i]}</text>`);
  }).join("");
  const arms = Object.entries(ARMS).map(([i, d]) => `<path class="b" data-b="${i}" d="${d}"/>`).join("");
  return `<svg class="gamepad" viewBox="0 0 400 250" role="img" aria-label="Controller">
    <path class="b" data-b="6" d="M80 30c2-16 14-24 32-24 12 0 20 4 22 12l2 12Z"/><path class="b" data-b="7" d="M320 30c-2-16-14-24-32-24-12 0-20 4-22 12l-2 12Z"/>
    <path class="b" data-b="4" d="M66 50c6-12 20-16 40-16h38l2 12c-32 0-56 0-80 4Z"/><path class="b" data-b="5" d="M334 50c-6-12-20-16-40-16h-38l-2 12c32 0 56 0 80 4Z"/>
    <path class="shell" d="M106 48c30-6 58 0 94 0s64-6 94 0c36 5 50 34 66 92 14 52 12 92-10 98-24 6-40-30-62-52-8-7-16-10-28-10H140c-12 0-20 3-28 10-22 22-38 58-62 52-22-6-24-46-10-98 16-58 30-87 66-92Z"/>
    ${stick(10, lx, ly)}${stick(11, 246, 142)}
    <g transform="translate(${dx - 30} ${dy - 30}) scale(2.5)">${arms}</g>
    <rect class="b" data-b="8" x="${sony ? 142 : 163}" y="${sony ? 62 : 86}" width="16" height="10" rx="5"/><rect class="b" data-b="9" x="${sony ? 242 : 221}" y="${sony ? 62 : 86}" width="16" height="10" rx="5"/>
    ${sony ? '<rect class="pane" x="166" y="60" width="68" height="44" rx="7"/>' : '<circle class="pane" cx="200" cy="66" r="10"/>'}
    ${faces}</svg>`;
}

function createMenu({ settings, input, apply, game }) {
  const el = (tag, props = {}, ...children) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) k in e ? (e[k] = v) : e.setAttribute(k, v);
    e.append(...children);
    return e;
  };
  const drawer = document.getElementById("drawer"),
    body = drawer.querySelector(".page"),
    title = drawer.querySelector("h2"),
    back = drawer.querySelector(".back"),
    tips = drawer.querySelector(".tips");
  let page = null, // null while the drawer is shut
    trail = [], // pages to go back to, with the row that was chosen
    refreshers = [];

  let hands = "keys", // which controls the page shows
    padShown = null;
  /** What to press for an action, as a picture. */
  const picto = (name, kind) =>
    kind === "button"
      ? Number.isInteger(input.buttons[name]) ? padcap(input.buttons[name], input.family(), input.button(name)) : '<span class="none">none</span>'
      : input.keys[name] ? keycap(input.key(name)) : '<span class="none">none</span>';
  function cap(name) {
    const e = el("span", { className: "cap" });
    e.innerHTML = picto(name, input.device === "pad" && input.buttons[name] !== null ? "button" : "key");
    return e;
  }

  // ------------------------------------------------------------------ rows
  const heading = (text) => el("h3", { textContent: text });
  const note = (text) => el("p", { textContent: text });
  const link = (text, run, detail = "") =>
    el("button", { className: "link", onclick: run }, el("span", { textContent: text }), el("small", { textContent: detail }));
  function live(update) {
    refreshers.push(update);
    update();
  }
  /** A row that steps through fixed choices. */
  function choice(label, choices, get, set) {
    const value = el("output"),
      row = el("button", { className: "row choice" }, el("span", { textContent: label }), value);
    const step = (by) => {
      const at = choices.findIndex(([v]) => v === get());
      set(choices[(at + by + choices.length) % choices.length][0]);
      refresh();
    };
    row.onclick = (e) => step(e.detail && e.target === value && e.offsetX < value.offsetWidth / 2 ? -1 : 1);
    row.steer = step;
    live(() => {
      value.textContent = choices.find(([v]) => v === get())?.[1] ?? "Custom";
      row.setAttribute("aria-label", `${label}: ${value.textContent}`);
    });
    return row;
  }
  const onOff = [[true, "On"], [false, "Off"]];
  const setting = (key) => [() => settings[key], (v) => change({ [key]: v })];
  const pick = (label, key, choices) => choice(label, choices, ...setting(key));
  const toggle = (label, key) => pick(label, key, onOff);
  function slider(label, key, min, max, step, show) {
    const value = el("output"),
      range = el("input", { type: "range", min, max, step, "aria-label": label });
    range.oninput = () => change({ [key]: +range.value });
    live(() => {
      range.value = settings[key];
      range.style.setProperty("--at", ((settings[key] - min) / (max - min)) * 100 + "%");
      value.textContent = show(settings[key]);
    });
    return el("label", { className: "row slider" }, el("span", { textContent: label }), value, range);
  }
  const percent = (v) => Math.round(v * 100) + "%";

  function change(changes) {
    if (changes.quality) Object.assign(changes, QUALITIES[changes.quality]);
    else if (["resolution", "fog", "shadows", "shafts", "reflections", "detail"].some((k) => k in changes)) changes.quality = "custom";
    Object.assign(settings, changes);
    apply(changes);
    refresh();
  }
  const refresh = () => refreshers.forEach((f) => f());

  /** Where the walker is being led, while there is a route. */
  function directions() {
    const j = game.journey();
    if (!j) return [];
    return [
      el("div", { className: "route" },
        heading(j.name),
        el("ol", {}, ...j.steps.map((text) => el("li", { textContent: text }))),
        link(j.auto ? "Stop walking" : "Walk me there", () => (close(), game.auto())),
        link("Skip to the door", () => (close(), game.skip())),
        link("Clear the route", () => (game.forget(), show("Lowtown", true))),
      ),
    ];
  }

  // ------------------------------------------------------------------ pages
  const pages = {
    Lowtown: () => [
      ...directions(),
      ...[["Continue"], ["Directory", "Views", "Movements"], ["Graphics", "Sound", "Gameplay", "Controls"], ["Credits"]].map((names) =>
        el("div", { className: "group" }, ...names.map((name) => link(name, name === "Continue" ? close : () => show(name)))),
      ),
    ],
    Directory: () => {
      const search = el("input", { type: "search", placeholder: "A name, a street, a stop", "aria-label": "Find a place", autocomplete: "off" }),
        results = el("div", { className: "results" });
      const list = () => {
        results.replaceChildren();
        for (const [quarter, places] of game.places(search.value)) {
          results.append(heading(quarter));
          for (const place of places) results.append(link(place[0], () => (close(), game.go(place))));
        }
        if (!results.children.length) results.append(note("Nothing is registered under that name."));
      };
      search.oninput = list;
      list();
      return [search, results];
    },
    Views: () => [
      choice("Camera", [["street", "Street"], ["overhead", "Overhead"], ["free", "Free"]], game.camera, game.look),
      choice("Levels shown", [[null, "All"], ...game.levels.map(([, name], i) => [i, name])], game.level, game.showLevel),
      heading("Viewpoints"),
      ...game.viewpoints.map((v, i) => link(v.label, () => look(() => game.jump(i)))),
      link("The power column", () => look(game.power)),
      link("The whole city", () => look(game.overview)),
    ],
    Movements: () => {
      const stance = (label, name) =>
        choice(label, onOff, () => !!game.me()[name], (v) => (name === "lamp" ? game.lamp(v) : (game.me()[name] = v)));
      return [
        stance("Crouch", "crouch"), stance("March", "formal"), stance("Carry a lamp", "lamp"),
        ...Object.entries(MOVES).flatMap(([group, moves]) => [
          heading(group),
          ...Object.entries(moves).map(([label, steps]) => {
            const b = link(label, () => game.play(steps));
            live(() => b.classList.toggle("on", steps.includes(game.me().playing)));
            return b;
          }),
        ]),
      ];
    },
    Graphics: () => [
      pick("Quality", "quality", [["auto", "Automatic"], ["low", "Low"], ["medium", "Medium"], ["high", "High"], ["ultra", "Ultra"]]),
      pick("Resolution", "resolution", [[0, "Automatic"], [0.5, "50%"], [0.6, "60%"], [0.75, "75%"], [0.87, "87%"], [1, "100%"]]),
      pick("Fog and cloud", "fog", [[0, "Off"], [1, "Light"], [2, "Full"]]),
      pick("Shadows", "shadows", [[0, "Off"], [1, "Light"], [2, "Full"]]),
      pick("Light shafts", "shafts", [[0, "Off"], [1, "Light"], [2, "Full"]]),
      pick("Reflections", "reflections", [[0, "Off"], [1, "Light"], [2, "Full"]]),
      pick("Distant detail", "detail", [[1.9, "Low"], [1.35, "Medium"], [1, "High"], [0.6, "Ultra"]]),
      heading("Picture"),
      slider("Brightness", "light", 0.6, 1.8, 0.05, percent),
      slider("Noir", "noir", 0, 1, 0.05, percent),
      slider("Lamp glow", "bloom", 0, 2, 0.05, percent),
      slider("Lens streaks", "flare", 0, 2, 0.05, percent),
      slider("Film grain", "grain", 0, 2, 0.05, percent),
      pick("Field of view", "view", [[0.85, "Narrow"], [1, "Normal"], [1.15, "Wide"], [1.3, "Very wide"]]),
      heading("Frames"),
      pick("Frame limit", "cap", [[0, "None"], [60, "60"], [30, "30"]]),
      toggle("Show frame rate", "rate"),
      ...(document.fullscreenEnabled ? [choice("Fullscreen", onOff, () => !!document.fullscreenElement, game.fullscreen)] : []),
      restore(["quality", "resolution", "fog", "shadows", "shafts", "reflections", "detail", "light", "noir", "bloom", "flare", "grain", "view", "cap", "rate"]),
    ],
    Sound: () => [
      choice("Sound", onOff, () => !settings.muted, (v) => change({ muted: !v })),
      slider("Music", "music", 0, 1, 0.05, percent),
      slider("City and footsteps", "effects", 0, 1, 0.05, percent),
      restore(["music", "effects", "muted"]),
    ],
    Gameplay: () => [
      toggle("Always run", "alwaysRun"),
      slider("Camera distance", "distance", 2.2, 10, 0.1, (v) => v.toFixed(1) + " m"),
      toggle("Ring under the walker", "ring"),
      toggle("Lamp in the overhead view", "lamp"),
      toggle("Chalk line along a route", "route"),
      toggle("On-screen hints", "hints"),
      heading("Looking around"),
      slider("Mouse speed", "mouse", 0.3, 3, 0.1, percent),
      slider("Controller speed", "stick", 0.3, 3, 0.1, percent),
      toggle("Invert up and down", "invert"),
      heading("Controller"),
      slider("Dead zone", "deadzone", 0.05, 0.4, 0.01, percent),
      toggle("Vibration", "rumble"),
      restore(["alwaysRun", "distance", "ring", "lamp", "route", "hints", "mouse", "stick", "invert", "deadzone", "rumble"]),
    ],
    Controls: () => {
      const pads = hands === "pad",
        kind = pads ? "button" : "key";
      const tab = (name, label) =>
        el("button", {
          className: "tab" + (hands === name ? " on" : ""),
          "aria-pressed": String(hands === name),
          onclick: () => ((hands = name), show("Controls", true), body.querySelectorAll(".tab")[name === "pad" ? 1 : 0].focus()),
        }, label);
      const rows = [el("div", { className: "tabs" }, tab("keys", "Keyboard and mouse"), tab("pad", "Controller"))];
      const picture = el("div", { className: "picture " + hands });
      if (pads) {
        picture.innerHTML = input.pad ? gamepad(input.family()) : gamepad("xbox");
        picture.classList.toggle("absent", !input.pad);
        picture.append(el("p", { textContent: !input.pad ? "Connect a controller and press any button." : input.family() === "sony" ? "PlayStation controller connected" : "Controller connected" }));
      } else {
        live(() => {
          const key = (name) => keycap(input.key(name));
          picture.innerHTML = `<div><div class="cluster">${key("left")}<div>${key("forward")}${key("back")}</div>${key("right")}</div><p>Walk</p></div>
            <div>${MOUSE("left")}<p>Look around</p></div><div>${MOUSE("right")}<p>Look and steer</p></div><div>${MOUSE("wheel")}<p>Distance</p></div>`;
        });
      }
      rows.push(picture);
      let group = "";
      for (const [name, [label, , standard, in_]] of Object.entries(ACTIONS)) {
        // The left stick walks and the right one looks. Nothing to choose there.
        if (pads && standard === null && input.buttons[name] === null && /^(forward|back|left|right|turn)/.test(name)) continue;
        if (in_ !== group) rows.push(heading((group = in_)));
        const b = el("button", { className: "row bind" }, el("span", { textContent: label }), el("span", { className: "cap" })),
          cap = b.lastChild;
        b.dataset.bound = name;
        b.onclick = async () => {
          b.classList.add("waiting");
          cap.textContent = pads ? "Press a button" : "Press a key";
          await input.rebind(name, kind);
          b.classList.remove("waiting");
          apply({});
          refresh();
        };
        live(() => {
          if (b.classList.contains("waiting")) return;
          cap.innerHTML = picto(name, kind);
          b.setAttribute("aria-label", `${label}, ${pads ? "controller" : "key"}: ${pads ? input.button(name) : input.key(name)}`);
        });
        rows.push(b);
      }
      if (pads) rows.splice(3, 0, el("p", { textContent: "The left stick walks, the right stick looks around." }));
      rows.push(
        link("Restore the standard controls", () => {
          input.reset();
          apply({});
          refresh();
        }),
      );
      return rows;
    },
    Credits: () => [
      note("Lowtown is a lower level of the Spire, drawn entirely by code."),
      heading("Animation"),
      note("Movements from the Universal Animation Library by Quaternius, in the public domain (CC0)."),
      heading("Type"),
      note("Jost by Owen Earl, indestructible type, under the SIL Open Font License."),
      heading("Footsteps"),
      note("Recorded by Vrymaa, alec_mackay and SpliceSound, from Freesound, in the public domain (CC0)."),
      heading("Score"),
      note("“Last Register”, composed and performed by the same code."),
    ],
  };
  const restore = (names) =>
    link("Restore these settings", () => change(Object.fromEntries(names.map((k) => [k, DEFAULTS[k]]))));

  /** Show something in the city. On a phone the drawer has to make way. */
  function look(run) {
    run();
    refresh();
    if (innerWidth < 700) close();
  }

  // ------------------------------------------------------------------ moving about
  const stops = () => [...drawer.querySelectorAll("button, input")].filter((e) => e.offsetParent && !e.disabled);
  function show(name, replace = false) {
    if (page && !replace && page !== name) trail.push([page, stops().indexOf(document.activeElement)]);
    if (name === "Controls" && page !== name) hands = input.device === "pad" || (input.pad && input.device !== "keys") ? "pad" : "keys";
    page = name;
    padShown = input.pad && input.family();
    refreshers = [];
    title.textContent = name;
    back.hidden = !trail.length;
    input.clear();
    body.replaceChildren(...pages[name]());
    body.scrollTop = 0;
    body.dataset.page = name;
    drawer.inert = false;
    document.body.classList.add("menu");
    label();
    // Nobody wants a touch keyboard to jump up unasked.
    const first = body.querySelector(name === "Directory" && input.device === "touch" ? "button" : ".tab.on, button:not(.tab), input");
    first?.focus({ preventScroll: true });
  }
  function close() {
    if (!page) return;
    input.cancel();
    page = null;
    trail = [];
    refreshers = [];
    drawer.inert = true;
    document.body.classList.remove("menu");
    document.activeElement?.blur();
  }
  function goBack() {
    if (input.waiting()) return input.cancel();
    if (!trail.length) return close();
    const [name, at] = trail.pop();
    show(name, true);
    stops()[at]?.focus();
  }
  function label() {
    tips.hidden = input.device === "touch";
    const pad = input.device === "pad",
      sign = (i) => padcap(i, input.family(), input.glyph(i));
    tips.innerHTML = pad
      ? `${sign(0)}<span>Choose</span>${sign(1)}<span>Back</span><span class="device">${gamepad(input.family())}</span>`
      : `${keycap("↑")}${keycap("↓")}<span>Move</span>${keycap("Enter")}<span>Choose</span>${keycap(input.key("menu"))}<span>Back</span>`;
  }
  function steer(way) {
    if (way === "back") return goBack();
    const list = stops(),
      at = list.indexOf(document.activeElement),
      now = list[at];
    if (way === "accept") return now?.click();
    if (way === "left" || way === "right") {
      const by = way === "left" ? -1 : 1;
      if (now?.type === "range") {
        by < 0 ? now.stepDown() : now.stepUp();
        now.oninput();
      } else if (now?.steer) now.steer(by);
      else if (now?.classList.contains("tab")) list[at + by]?.classList.contains("tab") && list[at + by].click();
      return;
    }
    let to = at + (way === "up" ? -1 : 1);
    // The two tabs are one stop.
    while (list[to]?.classList.contains("tab") && !list[to].classList.contains("on")) to += way === "up" ? -1 : 1;
    const next = list[Math.max(0, Math.min(list.length - 1, to))];
    next?.focus();
    next?.scrollIntoView({ block: "nearest" });
  }
  back.onclick = goBack;
  drawer.querySelector(".shut").onclick = close;
  input.steer = steer;
  input.steering = () => !!page;
  return {
    open: (name = "Lowtown") => {
      trail = name === "Lowtown" ? [] : [["Lowtown", 0]];
      show(name, true);
    },
    close,
    toggle(name = "Lowtown") {
      page && (name === "Lowtown" || page === name) ? close() : this.open(name);
    },
    page: () => page,
    change,
    cap,
    refresh() {
      if (!page) return;
      if (page === "Controls" && padShown !== (input.pad && input.family())) {
        // A controller came or went.
        if (input.pad) hands = "pad";
        const at = stops().indexOf(document.activeElement);
        show(page, true);
        stops()[at]?.focus({ preventScroll: true });
        return;
      }
      refresh();
      label();
    },
    /** The picture of the controller follows the real one. */
    frame() {
      if (page !== "Controls" || hands !== "pad" || !input.pad) return;
      const chosen = input.buttons[document.activeElement?.dataset?.bound];
      for (const b of body.querySelectorAll(".gamepad .b")) {
        b.classList.toggle("down", input.holding.has(+b.dataset.b));
        b.classList.toggle("chosen", +b.dataset.b === chosen);
      }
      for (const g of body.querySelectorAll(".gamepad .stick")) {
        const k = +g.dataset.stick * 2,
          [x, y] = [input.pad.axes[k] || 0, input.pad.axes[k + 1] || 0];
        g.lastElementChild.setAttribute("transform", `translate(${(x * 8).toFixed(1)} ${(y * 8).toFixed(1)})`);
      }
    },
    /** Twice a second: what the walker does may have changed by itself. */
    tick: () => page === "Movements" && refresh(),
  };
}
