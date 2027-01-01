// What she wears and carries, and the screen where it changes. Nothing in the
// city reads the numbers yet. A lamp in her other hand gives light.
// `false` leaves armour out: its places, things and numbers.
const ARMOUR = true;
const ITEMS = Object.fromEntries(Object.entries(STOCK.things).filter(([, [, , , more]]) => ARMOUR || !more?.guard).map(([id, [name, kind, fits, more]]) => [id, { id, name, kind, fits, ...more }]));
/** Where things go: group, name, what fits, the mark of an empty one. */
const PLACES = Object.fromEntries([
  ["main", "Weapons", "Main weapon", "long pistol blade club pole", "gun"], ["side", "Weapons", "Sidearm", "pistol", "pistol"],
  ["sheath", "Weapons", "Blade", "blade", "blade"], ["off", "Weapons", "Other hand", "lamp pistol blade club", "lantern"],
  ...(ARMOUR ? [
    ["head", "Armour", "Head", "head", "helmet"], ["body", "Armour", "Body", "body", "cuirass"],
    ["arms", "Armour", "Arms", "arms", "bracers"], ["legs", "Armour", "Legs", "legs", "greaves"],
  ] : []),
  ["hat", "Clothing", "Head", "hat", "hat"], ["neck", "Clothing", "Neck", "neck", "pendant"],
  ["outfit", "Clothing", "Body", "outfit", "gown"], ["belt", "Clothing", "Waist", "belt", "belt"],
  ["gloves", "Clothing", "Hands", "gloves", "glove"], ["legwear", "Clothing", "Legs", "legwear", "trousers"],
  ["shoes", "Clothing", "Feet", "shoes", "boot"], ["ring", "Clothing", "Ring", "ring", "ring"],
  ...[1, 2, 3, 4].map((i) => ["p" + i, "Pockets", "Pocket " + i, "use", "pocket"]),
  ["loaded", "", "In the gun", "use", ""], // the magazine in it. Nothing shows this place, and only a reload changes it
].map(([id, group, label, fits, empty]) => [id, { id, group, label, fits: fits.split(" "), empty }]));

const pictureOf = (id) => ITEMS[id]?.picture || id;

function createCharacter({ input, me, wall, lamp, wears, loaded, physical, showcase }) {
  const STORE = "lowtown.worn", SEEN = "lowtown.things", // what she wears, and what there was when that was kept
    KIND = { Weapons: "weapon", Armour: "armour", Clothing: "clothing", Pockets: "use" },
    ARM = ["Damage", "Speed", "Range"], GUARD = ["Cuts", "Blows", "Heat"],
    SKILLS = ["Command", "Warmth", "Front", "Nerve", "Insight", "Standing"];
  const placesOf = (group) => Object.values(PLACES).filter((p) => p.group === group),
    placeFor = (it) => Object.values(PLACES).find((p) => p.fits.includes(it.fits)),
    kindOf = (it) => KIND[placeFor(it)?.group] || "paper";

  // ------------------------------------------------------------- what she wears
  let worn = { ...STOCK.worn };
  for (const p in worn) if (!PLACES[p]) delete worn[p];
  const pockets = (of) => ITEMS[of.belt]?.pockets ?? 4,
    shut = (place, of = worn) => PLACES[place].group === "Pockets" && +place[1] > pockets(of),
    /** A pole takes both hands. */
    both = (of) => !!ITEMS[of.main]?.two,
    fits = (id, place, of = worn) => PLACES[place].fits.includes(ITEMS[id].fits) && !shut(place, of),
    loose = () => {
      const on = new Set(Object.values(worn));
      return Object.keys(ITEMS).filter((id) => !on.has(id));
    },
    // The first place something fits. Of the pockets an empty one before a full one.
    home = (id) => {
      const all = Object.keys(PLACES).filter((p) => fits(id, p));
      return all.find((p) => PLACES[p].group === "Pockets" && !worn[p]) || all[0];
    };
  /** What she would wear then. Null when it cannot be done. */
  function put(of, place, id) {
    const next = { ...of };
    if (id) {
      if (!fits(id, place, of)) return null;
      const from = Object.keys(of).find((p) => of[p] === id);
      if (from) {
        // From one place to another: what was there goes the other way, or away.
        if (of[place] && fits(of[place], from, of)) next[from] = of[place];
        else delete next[from];
      }
      next[place] = id;
      if (place === "main" && both(next)) delete next.off;
      if (place === "off" && both(next)) delete next.main;
    } else delete next[place];
    for (const p in PLACES) if (shut(p, next)) delete next[p];
    return next;
  }
  function sums(of) {
    const arm = [0, 0, 0], guard = [0, 0, 0], skill = SKILLS.map(() => 0),
      main = ITEMS[of.main], off = ITEMS[of.off]?.arm;
    let drag = 0;
    if (main) main.arm.forEach((v, i) => (arm[i] = v));
    if (off) {
      arm[0] += Math.round(off[0] / 4);
      arm[2] = Math.max(arm[2], off[2]);
      if (!main) arm[1] = off[1];
    }
    for (const id of Object.values(of)) {
      ITEMS[id].guard?.forEach((v, i) => (guard[i] += v));
      ITEMS[id].skill?.forEach((v, i) => (skill[i] += v));
      drag += ITEMS[id].drag || 0;
    }
    arm[1] = Math.max(0, arm[1] - drag);
    return { arm, guard, skill, defence: guard[0] + guard[1] + guard[2] };
  }
  try {
    const saved = JSON.parse(localStorage.getItem(STORE));
    const kept = {};
    // A place may be gone since then. What was there goes where it fits now.
    for (const [was, id] of Object.entries(saved || {})) {
      const to = ITEMS[id] && !Object.values(kept).includes(id) && [was, ...Object.keys(PLACES)].find((p) => PLACES[p]?.fits.includes(ITEMS[id].fits) && !kept[p]);
      if (to) kept[to] = id;
    }
    if (saved) {
      // Clothes that came into the game since then she has on, unless the place is taken.
      const seen = JSON.parse(localStorage.getItem(SEEN)) || ["lamp"];
      for (const [p, id] of Object.entries(worn)) if (!kept[p] && !seen.includes(id) && !Object.values(kept).includes(id)) kept[p] = id;
      for (const p in kept) if (shut(p, kept)) delete kept[p];
      if (both(kept)) delete kept.off;
      worn = kept;
    }
    localStorage.setItem(SEEN, JSON.stringify(Object.keys(ITEMS)));
  } catch {
    // Nothing kept, or not allowed to look.
  }
  if (worn.off === "lamp") lamp(true);
  const dress = () => ({ outfit: worn.outfit === "suit", belt: worn.belt === "straps", shoes: worn.shoes === "heels" });
  let dressed = dress();
  wears?.(worn);
  function change(place, id) {
    const next = put(worn, place, id);
    if (!next) return false;
    const lit = worn.off === "lamp";
    worn = next;
    dressed = dress();
    trying = null;
    if ((worn.off === "lamp") !== lit) lamp(!lit);
    wears?.(worn);
    try {
      localStorage.setItem(STORE, JSON.stringify(worn));
    } catch {}
    ui.update();
    return true;
  }

  const ammo = createAmmo({ worn: () => worn, change, way: physical });

  // ------------------------------------------------------------- the camera
  let open = false,
    tab = "Character",
    choosing = null, // the place whose spares are out
    trying = null, // [place, id] that is being looked at
    grip = 0, // her facing when the hand took hold
    slid = [0, 0], // and where the camera was
    from = 0, // where the camera stands, seen from her
    shot = null; // how she stands in the picture, easing towards where she should
  // She has weight. A hand on her pulls like a spring, a stick pushes, and
  // when they let go she turns on until the floor has slowed her down.
  const turn = {
    rate: 0, // radians a second
    pull: null, // the facing the hand asks for
    MOST: 9, PUSH: 16, SPRING: 110, HOLD: 15, DRAG: 1.9, RUB: 0.7,
    step(dt, stick) {
      for (let left = Math.min(dt, 0.1); left > 1e-5; left -= 1 / 240) {
        const h = Math.min(left, 1 / 240);
        if (this.pull !== null) this.rate += ((this.pull - me.yaw) * this.SPRING - this.rate * this.HOLD) * h;
        else {
          this.rate += stick * this.PUSH * h;
          this.rate *= Math.exp(-this.DRAG * h);
          if (!stick) this.rate -= Math.sign(this.rate) * Math.min(Math.abs(this.rate), this.RUB * h);
        }
        this.rate = Math.max(-this.MOST, Math.min(this.MOST, this.rate));
        me.yaw += this.rate * h;
      }
      me.spin = this.rate;
    },
  };
  const eye = { ortho: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, zoom: 1, hero: null };
  const shape = () => {
    const [w, h] = ui.size;
    return w >= 1040 && h >= 560 ? "wide" : w > h ? "side" : "tall";
  };
  /** Her middle and her height, as parts of the screen. */
  function frame() {
    const [w] = ui.size;
    return { wide: tab === "Character" ? [0.5, 0.445, 0.72] : [(490 + w - 330) / 2 / w, 0.445, 0.72], side: [0.2, 0.52, 0.8], tall: [0.5, 0.235, 0.32] }[shape()];
  }
  const SHY = 0.3, // kept from walls
    FAR = 4.4,
    TALL = 1.89, // with heels and hair
    NEAREST = 0.3; // metres of her from the top of the screen to the bottom, when nearest
  // How much nearer the camera has come, and what of her that moves away from
  // where she stood: parts of the screen.
  const near = { by: 1, x: 0, y: 0 };
  let bare = false; // so near that the columns are in the way
  /** Where her middle belongs, and her height. */
  function aimed() {
    const [x, y, tall] = frame(), k = near.by - 1, [w, h] = ui.size;
    // Never so far that nothing of her is left.
    const across = ((0.3 / TALL) * tall * k * h) / w + Math.min(0.06, k * 0.05), along = 0.5 * tall * k + Math.min(0.22, k * 0.15);
    near.x = Math.max(-across, Math.min(across, near.x));
    near.y = Math.max(-along, Math.min(along, near.y));
    return [x + near.x, y + near.y, tall * near.by];
  }
  /** Come nearer, and keep what is at that point of the screen where it is. Without one: her face. */
  function closer(by, to) {
    const base = frame(), [x, y, tall] = aimed(), [w, h] = ui.size, half = ((0.17 / TALL) * tall * h) / w,
      // Beside her the nearest of her counts.
      px = Math.max(x - half, Math.min(x + half, to ? to[0] / w : base[0])),
      py = Math.max(y - tall / 2, Math.min(y + tall / 2, to ? to[1] / h : near.by < 1.3 ? y - (0.66 / TALL) * tall : 0.45)),
      was = near.by;
    near.by = Math.max(1, Math.min(TALL / NEAREST / base[2], was * by));
    near.x = px - ((px - x) * near.by) / was - base[0];
    near.y = py - ((py - y) * near.by) / was - base[1];
    aimed();
    if (bare !== (bare = near.by > 1.7)) ui.update();
  }
  const free = (yaw) => wall(me.x, me.y, me.z + 1.1, -Math.sin(yaw), -Math.cos(yaw), 0, FAR + SHY) - SHY;
  /** The camera while the screen is open. It stands in front of her and stays there; she turns. */
  function look(dt) {
    // While a thing is shown large, triggers and stick are for that.
    const stick = showcase.shown ? { x: 0, y: 0 } : input.look, pull = showcase.shown ? 0 : input.holding.has(7) - input.holding.has(6);
    if (pull) closer(Math.exp(pull * dt * 1.7));
    if (stick.y) near.y -= stick.y * dt * 0.9;
    const want = aimed();
    if (!shot) {
      // Straight ahead of her, or as near to that as there is room.
      from = me.yaw + Math.PI + ([0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9, 1.3, -1.3].find((a) => free(me.yaw + Math.PI + a) >= FAR - 0.1) ?? 0);
      shot = { at: [...want], far: Math.max(1.6, free(from)) };
    }
    turn.step(dt, stick.x);
    const k = 1 - Math.exp(-dt * 9);
    shot.at.forEach((v, i) => (shot.at[i] += (want[i] - v) * k));
    const yaw = from,
      far = Math.max(1.6, free(yaw));
    shot.far = far < shot.far ? far : shot.far + (far - shot.far) * k;
    const [x, y, tall] = shot.at,
      Z = shot.far,
      zoom = (2 * tall * Z) / TALL,
      s = Math.sin(yaw), c = Math.cos(yaw),
      side = ((2 * x - 1) * Z * innerWidth) / innerHeight / zoom,
      // To stand high in the picture she needs a low camera. It never goes
      // below her knees; what is still missing it tilts.
      up = Math.min(0.42, ((1 - 2 * y) * Z) / zoom),
      pitch = -Math.atan((1 - 2 * y) / zoom - up / Z);
    return Object.assign(eye, { x: me.x - s * Z - c * side, y: me.y - c * Z + s * side, z: me.z + 0.935 - up, yaw, pitch, zoom, floor: me.floor, seen: [me.x, me.y, me.z, 1.4] });
  }

  // ------------------------------------------------------------- pieces
  const card = (id, place, foot) => {
    const it = ITEMS[id], old = place && worn[place] !== id ? ITEMS[worn[place]] : null, rows = [], same = !place || worn[place] === id;
    const row = (label, value, was, show) => rows.push({ label, value, show: show?.(value), diff: same ? 0 : value - was });
    if (it.arm) ARM.forEach((n, i) => row(n, it.arm[i], old?.arm?.[i] || 0));
    for (const { id: k, name } of ammo.kinds) if (k === it.ammo) rows.push({ label: "Ammunition", show: name });
    for (const { id: k, name } of ammo.kinds) if (it.carry?.[k] || old?.carry?.[k]) row(name, it.carry?.[k] || 0, old?.carry?.[k] || 0, kit.signed);
    if (it.guard) GUARD.forEach((n, i) => row(n, it.guard[i], old?.guard?.[i] || 0));
    if (it.drag || (it.guard && old?.drag)) row("Speed", -(it.drag || 0), -(old?.drag || 0), kit.signed);
    if (it.skill) SKILLS.forEach((n, i) => (it.skill[i] || old?.skill?.[i]) && row(n, it.skill[i], old?.skill?.[i] || 0, kit.signed));
    return kit.itemcard({ name: it.name, type: it.kind, kind: kindOf(it), rows, foot, cls: "w-full" });
  };
  const beside = (id, place) => () => box("w-[248] rounded-lg shadow-2", {}, card(id, place));
  const drag = (id, size) => kit.carry({ id, thing: pictureOf(id), kind: kindOf(ITEMS[id]), size, lift: () => ((choosing = null), (trying = null)), over: (to) => (trying = to in PLACES ? [to, id] : null), drop(to) {
    trying = null;
    if (to in PLACES) change(to, id);
    else if (to === "bag") for (const p in worn) if (worn[p] === id) change(p, null);
  } });
  /** Rounds in a magazine or a box, and in the gun. */
  const holds = (id) => (id === "skorpion" ? loaded?.() : ammo.of(id));
  /** What the large view of a thing shows with it. More buttons go into `acts`. */
  const about = (id) => {
    // What lies in a place that is not shown is neither offered nor taken off.
    const lies = (o) => Object.keys(worn).find((p) => worn[p] === o), hidden = (o) => lies(o) && !PLACES[lies(o)].group,
      it = ITEMS[id], on = lies(id), to = on || home(id), alike = (o) => (to ? PLACES[to].fits.includes(ITEMS[o].fits) : ITEMS[o].fits === it.fits),
      swap = (o) => (lies(o) ? change(lies(o), null) : home(o) && change(home(o), o));
    return {
      name: it.name, thing: pictureOf(id), rounds: holds(id), card: card(id, to),
      acts: [
        to && !hidden(id) && { label: on ? "Unequip" : "Equip", onPress: () => swap(id) },
        ammo.room(id) > 0 && { label: "Fill", onPress: () => { while (ammo.press(id)); ui.update(); } },
      ].filter(Boolean),
      others: Object.keys(ITEMS).filter((o) => alike(o) && !hidden(o)).map((o) => ({ id: o, thing: pictureOf(o), kind: kindOf(ITEMS[o]), label: ITEMS[o].name, count: holds(o), worn: !!lies(o), onContext: () => swap(o) })),
    };
  };
  const inspect = (id) => ((choosing = trying = null), showcase.open(id, about));
  /** What else would go there. */
  const spare = (p) => loose().filter((id) => p.fits.includes(ITEMS[id].fits));
  /** A place on her, with whatever is in it. */
  function place(p, size, fill, tipTo, named) {
    const two = p.id === "off" && both(worn), id = worn[p.id], it = ITEMS[id], moving = kit.carried;
    return kit.slot({
      key: p.id, place: p.id, size, fill, label: /^(Armour|Clothing)$/.test(p.group) ? `${p.label}, ${p.group.toLowerCase()}` : p.label, value: (two ? ITEMS[worn.main] : it)?.name || "empty", tipTo,
      thing: pictureOf(two ? worn.main : id), count: holds(id), kind: KIND[p.group], empty: p.empty, lifted: two || (moving && moving.id === id), on: choosing === p.id,
      state: moving ? (fits(moving.id, p.id) ? "allowed" : moving.over === p.id ? "invalid" : "barred") : undefined, over: moving?.over === p.id,
      onPress: () => (id ? inspect(id) : (choosing = choosing === p.id || !spare(p).length ? null : p.id)), onContext: () => change(p.id, null),
      onKey: (e) => /^(Delete|Backspace)$/.test(e.code) && (change(p.id, null), true),
      tip: moving || choosing ? undefined : it ? beside(id, p.id) : named ? undefined : p.label, drag: it ? drag(id, size) : undefined,
    });
  }
  /** The spares for a place, beside it. The card of one comes and goes, so where the
      panel grows upwards it is on top: the spares have to stay under the pointer. */
  function spares(p, to, low) {
    const list = spare(p), now = worn[p.id], touch = input.device === "touch",
      show = trying?.[1] || now, take = (id) => change(p.id, id) && (choosing = null);
    const cell = (id) => kit.slot({
      key: id, fill: true, size: "md", thing: pictureOf(id), count: holds(id), kind: KIND[p.group], label: ITEMS[id].name, on: trying?.[1] === id, drag: drag(id, "md"),
      onHover: (over) => !touch && (trying = over ? [p.id, id] : null), onFocus: (on) => ui.seen && (trying = on ? [p.id, id] : null),
      onPress: () => (touch && trying?.[1] !== id ? (trying = [p.id, id]) : take(id)),
    });
    const act = touch && show && (show !== now ? kit.button({ label: "Equip", variant: "solid", size: "sm", block: true, onPress: () => take(show) }) : kit.button({ label: "Unequip", size: "sm", block: true, onPress: () => take(null) }));
    if (!list.length && !show) return null;
    const parts = [list.length > 0 && box("grid grid-cols-4 gap-1.5", { key: "all" }, list.map(cell)), show && box("", { key: "card" }, card(show, p.id, act || undefined))],
      up = to === "above" || low;
    return box("w-[250] p-2 gap-2 rounded-lg bg-ink-0/90 border border-ink-5 shadow-2 enter-fade", { key: "spares", over: { to, align: low ? "end" : "start", gap: 8 }, solid: true, onBack: () => ((choosing = null), (trying = null)) },
      up ? parts.reverse() : parts);
  }
  const chosen = (p, to, low) => choosing === p.id && spares(p, to, low);
  function numbers(which) {
    const now = sums(worn), to = trying ? sums(put(worn, ...trying) || worn) : now;
    const bars = (names, key) => names.map((label, i) => kit.stat({ key: label, label, value: now[key][i], other: to[key][i], children: kit.bar({ value: now[key][i], other: to[key][i], max: 100, size: "sm" }) }));
    const d = to.defence - now.defence, then = trying ? put(worn, ...trying) || worn : worn;
    /** Rounds of each kind, and how many she can hold. */
    const rounds = ({ id, name }) => {
      const most = ammo.most(id), other = ammo.most(id, then);
      return kit.stat({ key: id, label: name, value: most, other, show: (n) => `${ammo.left(id, then)} / ${n}`, children: kit.bar({ value: ammo.left(id, then), max: Math.max(most, other, 1), size: "sm" }) });
    };
    return which === "body"
      ? box("gap-3 text-shadow", { key: "body" },
        ARMOUR && box("gap-1", {}, text("Defence", "text-sm text-bone-2 leading-tight"), text(to.defence, cx("text-4xl font-medium leading-none tabular", d > 0 ? "text-brass-4" : d < 0 ? "text-error-4" : ""))),
        ARMOUR && box("h-1"), bars(ARM, "arm"), ARMOUR && [box("h-1"), bars(GUARD, "guard")])
      : box("gap-3 text-shadow", { key: "skills" }, SKILLS.map((label, i) => kit.stat({ key: label, label, value: now.skill[i], other: to.skill[i], show: kit.signed, children: kit.pips({ value: now.skill[i], other: to.skill[i], of: 10, size: 5 }) })),
        ammo.kinds.length > 0 && [box("h-1"), text("Ammunition", "text-sm text-bone-2 leading-tight"), ammo.kinds.map(rounds)]);
  }
  const plate = (cls = "") =>
    box(cx("items-center gap-4", cls), { key: "plate" }, text("Sable Marrow", "text-3xl font-medium leading-none text-shadow"),
      box("flex gap-1.5", {}, placesOf("Pockets").filter((p) => !shut(p.id)).map((p) => box("", { key: p.id }, place(p, "md", false, "above"), chosen(p, "above")))));
  /** One place a line, with the names on the outside. */
  const column = (groups, size, right) =>
    box(cx(ui.size[0] >= 1400 ? "w-[314]" : "w-[232]", size === "sm" ? "gap-1.5" : "gap-2"), { key: groups[0] }, groups.map((g, i) => [
      box(cx("pb-0.5", i && "pt-3", !right && "items-end"), { key: g }, kit.heading(g)),
      placesOf(g).map((p) => {
        const it = ITEMS[worn[p.id]], two = p.id === "off" && both(worn) && ITEMS[worn.main],
          names = box(cx("flex-1 min-w-0 leading-tight text-shadow", !right && "items-end"), {}, (it || two) && text((it || two).name, cx("font-medium", !right && "text-right")), text(p.label, "text-sm text-bone-2")),
          all = groups.flatMap(placesOf), low = all.indexOf(p) >= all.length / 2,
          slot = box("", {}, place(p, size, false, right ? "right" : "left", true), chosen(p, right ? "right" : "left", low));
        return box("flex items-center gap-3", { key: p.id }, right ? [slot, names] : [names, slot]);
      }),
    ]));
  /** The same places close together. */
  const grid = (groups, fill, to) =>
    box("gap-5", { key: "grid" }, groups.map((g) => box("gap-2", { key: g }, kit.heading(g),
      box(fill ? "grid grid-cols-4 gap-2" : "grid grid-cols-[60_60_60_60] gap-1.5", {}, placesOf(g).map((p) => box("", { key: p.id }, place(p, "md", fill, to), chosen(p, to)))))));
  function bag() {
    const groups = { Equipment: [], "To use": [], "Papers and keys": [] };
    for (const id of loose()) groups[{ use: "To use", paper: "Papers and keys" }[ITEMS[id].fits] || "Equipment"].push(id);
    const slot = (id) => {
      const to = home(id);
      return kit.slot({
        key: id, size: "md", fill: true, thing: pictureOf(id), count: holds(id), kind: kindOf(ITEMS[id]), label: ITEMS[id].name, lifted: kit.carried?.id === id, tipTo: "right",
        tip: kit.carried ? undefined : beside(id, to), drag: drag(id, "md"), onPress: () => inspect(id), onContext: () => to && change(to, id),
        onHover: (over) => !kit.carried && (trying = over && to ? [to, id] : null), onFocus: (on) => ui.seen && (trying = on && to ? [to, id] : null),
      });
    };
    // Room for more. Whole rows, whether six fit side by side or five.
    const room = Array.from({ length: Math.max(0, 30 - groups.Equipment.length) }, (_, i) => kit.slot({ key: "room" + i, size: "md", fill: true }));
    return box("gap-5 min-h-full", { key: "bag", place: "bag", solid: true }, Object.entries(groups).map(([name, ids], i) => (!i || ids.length > 0) && box("gap-2", { key: name }, kit.heading(name), kit.slots({ size: "md" }, ...ids.map(slot), ...(i ? [] : room)))));
  }

  // ------------------------------------------------------------- the screen
  const page = (by) => (tab = tab === "Character" ? "Carried" : "Character") && ((choosing = trying = null), by);
  function view() {
    if (!open) return null;
    const form = shape(), wide = form === "wide", [w, h] = ui.size, pad = input.device === "pad", keys = input.device !== "touch",
      size = h >= 860 ? "lg" : h >= 720 ? "md" : "sm",
      room = h >= { lg: 860, md: 740, sm: 610 }[size] && (tab === "Carried" || w >= 1400); // for a line below the places, beside the pockets
    const tabs = box("flex items-center gap-4", { key: "tabs" },
      wide && keys && (pad ? kit.pad(4, input.family(), input.glyph(4)) : kit.key("Q")),
      kit.tabs({ name: "Pages", value: tab, options: ["Character", "Carried"], onChange: page, skip: true }),
      wide && keys && (pad ? kit.pad(5, input.family(), input.glyph(5)) : kit.key("E")));
    const shutter = kit.button({ key: "close", icon: "close", name: "Close", variant: "ghost", skip: true, cls: wide ? "" : "bg-black/45", onPress: close });
    const side = (w >= 1400 ? 314 : 232) + 240, reach = tab === "Character" ? [side, side] : [498, 290],
      fade = Math.round(Math.min(120, Math.max(30, w / 2 - side - 40)));
    const all = ["Weapons", ARMOUR && "Armour", "Clothing"].filter(Boolean);
    const veil = cx("absolute inset-0 duration-slow", bare && "opacity-0");
    return box("absolute inset-0 enter-fade duration-base cursor-grab", {
      solid: true, scope: true, skip: true, label: "Sable Marrow", onBack: close, onTurn: page,
      onKey: (e) => (bare && /^(Arrow|Tab|Enter)/.test(e.code) && (closer(0), false)) || ((e.code === "KeyQ" || e.code === "KeyE") && !e.repeat && (page(1), true)) || (/^(Equal|Minus|NumpadAdd|NumpadSubtract)$/.test(e.code) && (closer(/Equal|Add/.test(e.code) ? 1.3 : 1 / 1.3), true)),
      onZoom(e) {
        near.x += e.dx / w;
        near.y += e.dy / h;
        closer(e.by, [e.x, e.y]);
      },
      // Across turns her, up and down moves the camera along her. The right button moves it both ways.
      drag: {
        wait: 4, any: true,
        start: (e) => ((grip = me.yaw), (slid = [near.x, near.y]), (turn.pull = e.button === 2 ? null : grip)),
        move(e) {
          if (e.button === 2) near.x = slid[0] + e.dx / w;
          else turn.pull = grip + e.dx * 0.009 * near.by ** -0.4;
          near.y = slid[1] + e.dy / h;
        },
        end: () => (turn.pull = null),
      },
    },
      wide ? [box(veil, { key: "all" },
        // Dark enough to read on as far as the columns reach, then gone before it reaches her.
        box("absolute inset-y-0 left-0 flex", { key: "l" }, box(`w-[${reach[0]}] from-black/90 to-black/60 angle-90`), box(`w-[${fade}] from-black/60 to-black/0 angle-90`)),
        box("absolute inset-y-0 right-0 flex", { key: "r" }, box(`w-[${fade}] from-black/0 to-black/60 angle-90`), box(`w-[${reach[1]}] from-black/60 to-black/90 angle-90`)),
        box("absolute inset-x-0 bottom-0 h-[34%] from-black/0 to-black/85", { key: "b" }), box("absolute inset-x-0 top-0 h-[110] from-black/80 to-black/0", { key: "t" }),
        tab === "Character"
          ? box("absolute inset-0 flex justify-between px-8 pt-[76]", { key: "worn" },
            box("flex gap-8 items-start", {}, column(all.slice(0, -1), size), box("w-[176] pt-7", {}, numbers("body"))),
            box("flex gap-8 items-start", {}, box("w-[176] pt-7", {}, numbers("skills")), column(["Clothing"], size, true)))
          : box(cx("absolute inset-0 flex justify-between px-8 pt-[76]", keys && room ? "pb-[72]" : "pb-8"), { key: "carried" },
            box("w-[466] h-full overflow-y-auto -ml-2 pl-2 pr-3", {}, bag()), box("w-[258]", {}, grid(all, false, "left"))),
        box(cx("absolute bottom-8 flex justify-center", tab === "Character" ? "inset-x-0" : "left-[490] right-[330]"), { key: "name" }, plate()),
        keys && room && box("absolute left-8 bottom-5", { key: "tips" }, tips(input, [tab === "Character" && ["Del", 2, "Unequip"], ["+", 7, "Closer"]].filter(Boolean))),
        box("absolute inset-x-0 top-5 flex justify-center", { key: "pages" }, tabs)),
        box("absolute right-5 top-4", { key: "shut" }, shutter),
      ] : [
        box(form === "tall" ? "absolute inset-x-0 bottom-0 top-[42%] bg-ink-0/92 border-t" : "absolute inset-y-0 right-0 left-[40%] bg-ink-0/92 border-l", { key: "sheet", solid: true },
          box("flex items-end justify-between px-4 pt-2", {}, tabs),
          box("flex-1 overflow-y-auto border-t", { key: tab }, box("px-4 py-5 gap-6", {},
            tab === "Character" ? [plate(), grid(all, true, "below"), box("grid grid-cols-2 gap-6", { key: "numbers" }, numbers("body"), numbers("skills"))] : bag()))),
        box("absolute right-3 top-3", { key: "shut" }, shutter),
      ]);
  }
  function close() {
    if (!open) return;
    open = false;
    choosing = trying = shot = turn.pull = null;
    turn.rate = me.spin = 0;
    Object.assign(near, { by: 1, x: 0, y: 0 });
    bare = false;
    ui.update();
  }
  return {
    view, close, look, inspect, change, ammo,
    get open() { return open; },
    get worn() { return { ...worn }; },
    /** How near the camera has come, 1 for all of her. */
    get near() { return near.by; },
    /** Which of the garments that can be seen on her she has on. */
    get dressed() { return dressed; },
    /** Which way her head should turn: to whoever looks at her. */
    get facing() {
      const a = from - Math.PI - me.yaw;
      return Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 1.7 ? me.yaw + a : undefined;
    },
    show() {
      open = true;
      tab = "Character";
      from = me.yaw + Math.PI;
      showcase.warm();
      ui.seen = ui.keyed;
      input.clear();
      ui.update();
    },
    toggle() {
      open ? close() : this.show();
    },
  };
}
