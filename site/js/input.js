// Keys and controllers, both mapped to the same named actions. The menu lists
// this table and lets every entry be changed.
const ACTIONS = {
  // name: [label, key, controller button, group]
  forward: ["Walk forward", "KeyW", null, "On foot"],
  back: ["Walk back", "KeyS", null, "On foot"],
  left: ["Walk left", "KeyA", null, "On foot"],
  right: ["Walk right", "KeyD", null, "On foot"],
  run: ["Run", "ShiftLeft", 7, "On foot"],
  jump: ["Jump", "Space", 0, "On foot"],
  roll: ["Roll", "KeyQ", 1, "On foot"],
  crouch: ["Crouch", "KeyX", 6, "On foot"],
  march: ["March", "KeyZ", 10, "On foot"],
  interact: ["Board, leave, ride a lift", "KeyE", 2, "On foot"],
  auto: ["Follow the route by itself", "KeyJ", null, "On foot"],
  draw: ["Draw or put away", "Digit1", 3, "Weapon"],
  aim: ["Aim", "ShiftRight", 6, "Weapon"],
  fire: ["Fire", "Enter", 7, "Weapon"],
  reload: ["Reload", "KeyR", 2, "Weapon"],
  mode: ["Single or automatic", "KeyB", 12, "Weapon"],
  stock: ["Open or fold the stock", "KeyT", 14, "Weapon"],
  wheel: ["Weapon wheel, held", "Tab", 5, "Weapon"],
  inspect: ["Look at the weapon", "KeyY", null, "Weapon"],
  turnLeft: ["Turn left", "ArrowLeft", null, "Camera"],
  turnRight: ["Turn right", "ArrowRight", null, "Camera"],
  turnUp: ["Tilt up", "ArrowUp", null, "Camera"],
  turnDown: ["Tilt down", "ArrowDown", null, "Camera"],
  closer: ["Closer", "Equal", 5, "Camera"],
  further: ["Further away", "Minus", 4, "Camera"],
  view: ["Street or overhead view", "KeyC", 13, "Camera"],
  eyes: ["Through the walker's eyes", "KeyV", 11, "Camera"],
  free: ["Free camera", "KeyN", null, "Camera"],
  recentre: ["Look where the walker looks", "KeyL", null, "Camera"],
  levelUp: ["Show one level more", "PageUp", 15, "Camera"],
  levelDown: ["Lift one level off", "PageDown", 14, "Camera"],
  menu: ["Menu", "Escape", 9, "Interface"],
  character: ["Character", "KeyI", 8, "Interface"],
  directory: ["Directory", "KeyG", null, "Interface"],
  moves: ["Poses", "KeyP", 12, "Interface"],
  mute: ["Mute", "KeyM", null, "Interface"],
  hud: ["Hide or show the interface", "KeyH", null, "Interface"],
  fullscreen: ["Fullscreen", "KeyF", null, "Interface"],
  record: ["Record performance", "KeyO", null, "Interface"],
};
const PADS = {
  xbox: ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "View", "Menu", "L3", "R3", "Up", "Down", "Left", "Right", "Guide"],
  sony: ["✕", "○", "□", "△", "L1", "R1", "L2", "R2", "Create", "Options", "L3", "R3", "Up", "Down", "Left", "Right", "PS"],
};
const KEYS = {
  Space: "Space", Escape: "Esc", ShiftLeft: "Shift", ShiftRight: "Right Shift",
  ControlLeft: "Ctrl", ControlRight: "Right Ctrl", AltLeft: "Alt", AltRight: "Right Alt",
  ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓",
  PageUp: "Page Up", PageDown: "Page Down", Equal: "+", Minus: "−",
  Enter: "Enter", Backspace: "Backspace", Tab: "Tab", CapsLock: "Caps Lock",
};

function createInput(saved = {}) {
  const keys = {}, buttons = {}; // action name to key code or button number
  const down = new Set(), // key codes held now
    held = new Set(), // controller buttons held now
    repeat = new Map();
  const input = {
    keys, buttons, down, holding: held,
    move: { x: 0, y: 0 }, look: { x: 0, y: 0 },
    deadzone: 0.16,
    device: "keys", // what was used last: keys, pad or touch
    pad: null,
    press: () => {}, // an action begins
    steer: (way) => ui.steer(way), // up, down, left, right, accept, more, previous, next, back
    steering: () => ui.busy(), // true while a page is open
    changed: () => {}, // device or bindings changed
  };
  let capture = null, layout = null;
  navigator.keyboard?.getLayoutMap?.().then((map) => {
    layout = map;
    input.changed();
  }, () => {});

  function defaults() {
    for (const [name, [, key, button]] of Object.entries(ACTIONS)) {
      keys[name] = key;
      buttons[name] = button;
    }
  }
  defaults();
  // The directory gave its button to the character screen.
  if (saved.buttons?.directory === 8 && !("character" in saved.buttons)) delete saved.buttons.directory;
  for (const [table, own, i] of [[keys, saved.keys, 1], [buttons, saved.buttons, 2]])
    for (const name of own ? Object.keys(ACTIONS) : []) {
      // An action newer than the stored choices leaves their keys alone. Two that share one by themselves go on doing so.
      const taken = (v) => Object.entries(own).some(([other, now]) => now === v && ACTIONS[other]?.[i] !== v);
      if (name in own) table[name] = own[name];
      else if (taken(table[name])) table[name] = null;
    }
  // The menu must stay within reach whatever was stored.
  keys.menu ??= "Escape";

  function use(device) {
    if (input.device === device) return;
    input.device = device;
    input.changed();
  }
  const family = (input.family = () => (/dualsense|dualshock|054c|playstation/i.test(input.pad?.id || "") ? "sony" : "xbox"));
  input.key = (name) => {
    const code = keys[name];
    if (!code) return "–";
    const own = layout?.get(code);
    return KEYS[code] || (own && own.trim() ? own.toUpperCase() : code.replace(/^(Key|Digit|Numpad)/, ""));
  };
  input.glyph = (i) => PADS[family()][i] || "Button " + i;
  input.button = (name) => (Number.isInteger(buttons[name]) ? input.glyph(buttons[name]) : "–");
  /** What to press for an action, on whatever is in the player's hands. */
  input.label = (name) => (input.device === "pad" && buttons[name] !== null ? input.button(name) : input.key(name));
  input.held = (name) => input.steering() ? 0 : +(down.has(keys[name]) || (buttons[name] !== null && held.has(buttons[name])));

  /** Wait for a key or button and give it to an action. Whatever had it takes
   * the old one in exchange, so nothing is left without. */
  input.rebind = (name, kind) =>
    new Promise((ok) => {
      capture?.done(false);
      capture = {
        kind,
        done(value) {
          capture = null;
          if (value !== false) {
            const table = kind === "key" ? keys : buttons,
              other = Object.keys(table).find((k) => k !== name && table[k] === value);
            if (other) table[other] = table[name];
            table[name] = value;
          }
          input.changed();
          ok(value !== false);
        },
      };
    });
  input.cancel = () => capture?.done(false);
  input.waiting = () => !!capture;
  input.reset = () => {
    defaults();
    input.changed();
  };
  // Buttons stay: they are read afresh, and one that is still down must not
  // count as pressed again.
  input.clear = () => down.clear();

  addEventListener("keydown", (e) => {
    if (capture?.kind === "key") {
      e.preventDefault();
      // Escape gives up, except where Escape is the point.
      if (!e.repeat) capture.done(e.code === "Escape" && keys.menu === "Escape" ? false : e.code);
      return;
    }
    if (capture) {
      if (e.code === "Escape") capture.done(false);
      return;
    }
    const plain = !e.ctrlKey && !e.altKey && !e.metaKey;
    // The keyboard of a phone is still a finger.
    if (plain && !(input.device === "touch" && ui.typing())) use("keys");
    const used = ui.key(e);
    if (used) {
      if (used !== "typing") e.preventDefault();
      return;
    }
    if (!plain) return;
    // With a page open only the keys that work the interface count.
    const names = Object.keys(keys).filter((n) => keys[n] === e.code && (!input.steering() || ACTIONS[n][3] === "Interface"));
    if (names.length) e.preventDefault();
    if (e.repeat) return;
    down.add(e.code);
    for (const name of names) input.press(name);
  });
  addEventListener("keyup", (e) => down.delete(e.code));
  addEventListener("blur", input.clear);

  const ease = (x, y) => {
    // A round dead zone, then a gentle curve for fine aiming.
    const r = Math.hypot(x, y);
    if (r < input.deadzone) return [0, 0];
    const k = Math.min(1, (r - input.deadzone) / (0.96 - input.deadzone)) / r;
    return [x * k, y * k];
  };
  function push(way, on, now) {
    if (!on) {
      repeat.delete(way);
      return;
    }
    const due = repeat.get(way);
    if (due === undefined || now > due) {
      repeat.set(way, now + (due === undefined ? 380 : 110));
      input.steer(way);
    }
  }
  /** Read the controller. Browsers only offer it on request. */
  input.poll = () => {
    const { move, look } = input;
    move.x = move.y = look.x = look.y = 0;
    const pads = navigator.getGamepads?.() || [];
    let pad = null;
    for (const p of pads) if (p?.connected && p.mapping === "standard" && (!pad || p.timestamp > pad.timestamp)) pad = p;
    if (pad?.id !== input.pad?.id) {
      input.pad = pad;
      input.changed();
    }
    input.pad = pad;
    if (!pad) {
      held.clear();
      return;
    }
    const now = performance.now();
    const fresh = [];
    pad.buttons.forEach((b, i) => {
      const on = b.pressed || b.value > 0.4;
      if (on && !held.has(i)) fresh.push(i);
      on ? held.add(i) : held.delete(i);
    });
    const [mx, my] = ease(pad.axes[0] || 0, pad.axes[1] || 0),
      [lx, ly] = ease(pad.axes[2] || 0, pad.axes[3] || 0);
    if (fresh.length || mx || my || lx || ly) use("pad");
    if (capture?.kind === "button") {
      if (fresh.length) capture.done(fresh[0]);
      return;
    }
    if (input.steering()) {
      push("up", held.has(12) || my < -0.55, now);
      push("down", held.has(13) || my > 0.55, now);
      push("left", held.has(14) || mx < -0.65, now);
      push("right", held.has(15) || mx > 0.65, now);
      for (const i of fresh) {
        if (i === 0) input.steer("accept");
        else if (i === 1) input.steer("back");
        else if (i === 2) input.steer("more");
        else if (i === 4 || i === 5) input.steer(i === 4 ? "previous" : "next");
        else if (i < 12) for (const name in buttons) if (buttons[name] === i && ACTIONS[name][3] === "Interface") input.press(name);
      }
      look.x = lx;
      look.y = ly;
      return;
    }
    Object.assign(move, { x: mx, y: my });
    Object.assign(look, { x: lx, y: ly });
    for (const i of fresh)
      for (const name in buttons) if (buttons[name] === i) input.press(name);
  };
  /** A knock in the hands, where the controller has motors. */
  input.rumble = (strong, weak, ms) =>
    input.pad?.vibrationActuator?.playEffect?.("dual-rumble", {
      duration: ms, strongMagnitude: strong, weakMagnitude: weak,
    }).catch(() => {});
  input.touch = () => use("touch");
  /** Only what differs from the standard, so better defaults reach everybody. */
  input.save = () => {
    const own = (table, i) => Object.fromEntries(Object.entries(table).filter(([name, v]) => v !== ACTIONS[name][i]));
    return { keys: own(keys, 1), buttons: own(buttons, 2) };
  };
  return input;
}
