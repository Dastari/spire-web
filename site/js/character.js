// What she wears and carries, and the screen where it changes. Names and
// numbers stand in for the real ones; nothing in the city reads them yet,
// except that a lamp in her hand gives light.
// Left out until it is settled how armour goes with clothing. `true` brings its
// places, things and numbers back.
const ARMOUR = false;
const ITEMS = (() => {
  // name, what it is, where it goes, its numbers
  const list = {
    dagger: ["Gilt dagger", "Blade, one hand", "blade", { arm: [46, 78, 22] }],
    dirk: ["Boot dirk", "Blade, one hand", "blade", { arm: [34, 90, 14] }],
    baton: ["Watch baton", "Club, one hand", "club", { arm: [54, 58, 34] }],
    spanner: ["Pipefitter's spanner", "Club, one hand", "club", { arm: [68, 36, 30] }],
    hook: ["Boat hook", "Pole, both hands", "pole", { arm: [60, 32, 92], two: true }],
    lamp: ["Hand lamp", "Light, one hand", "lamp"],
    cap: ["Steel cap", "Head", "head", { guard: [12, 14, 4], drag: 2 }],
    coif: ["Quilted coif", "Head", "head", { guard: [5, 9, 3] }],
    vest: ["Plated vest", "Body", "body", { guard: [30, 22, 8], drag: 9 }],
    jack: ["Padded jack", "Body", "body", { guard: [14, 20, 6], drag: 3 }],
    apron: ["Foundry apron", "Body", "body", { guard: [8, 6, 36], drag: 4 }],
    bracers: ["Steel bracers", "Arms", "arms", { guard: [14, 8, 4], drag: 2 }],
    sleeves: ["Quilted sleeves", "Arms", "arms", { guard: [5, 9, 6] }],
    greaves: ["Greaves", "Legs", "legs", { guard: [14, 12, 4], drag: 3 }],
    gaiters: ["Canvas gaiters", "Legs", "legs", { guard: [6, 4, 3] }],
    cloche: ["Cloche hat", "Hat", "hat", { skill: [0, 1, 0, 0, 0, 1] }],
    cap2: ["Shift cap", "Hat", "hat", { skill: [0, 0, 2, 0, 0, -1] }],
    veil: ["Mourning veil", "Veil", "hat", { skill: [0, -2, 3, 1, 0, 0] }],
    mask: ["Green-mask", "Mask", "hat", { skill: [0, -3, 2, 2, 0, -1] }],
    specs: ["Reading glasses", "Glasses", "hat", { skill: [-1, 0, 0, 0, 2, 0] }],
    token: ["Fare-token", "Token", "neck", { skill: [0, 0, 2, 0, 0, -1] }],
    scarf: ["Red scarf", "Scarf", "neck", { skill: [0, 2, 0, 1, 0, 0] }],
    locket: ["Keep-locket", "Locket", "neck", { skill: [0, 1, 0, 0, 1, 1] }],
    shawl: ["Fringed shawl", "Shawl", "neck", { skill: [-1, 2, 1, 0, 0, 0] }],
    dress: ["Gold-braided dress", "Dress", "outfit", { skill: [2, 0, -2, 0, 0, 3] }],
    frock: ["Work frock", "Dress", "outfit", { skill: [0, 1, 3, 0, 0, -2] }],
    evening: ["Oxblood evening dress", "Dress", "outfit", { skill: [0, 2, -1, 1, 0, 2] }],
    workcoat: ["Stair-blue work coat", "Coat", "outfit", { skill: [0, 1, 2, 0, 0, -1] }],
    greatcoat: ["Watch greatcoat", "Coat", "outfit", { skill: [4, -3, 1, 1, 0, 0] }],
    belt: ["Tool belt", "Belt, four pockets", "belt", { skill: [0, 0, 1, 0, 0, -1], pockets: 4 }],
    rope: ["Rope belt", "Belt, two pockets", "belt", { skill: [0, 0, 2, 0, 0, -2], pockets: 2 }],
    kid: ["White-cuffed gloves", "Gloves", "gloves", { skill: [1, 0, 0, 0, 0, 2] }],
    gauntlet: ["Leather gauntlets", "Gloves", "gloves", { skill: [1, -1, 0, 1, 0, -1] }],
    mitts: ["Fingerless mitts", "Gloves", "gloves", { skill: [0, 1, 1, 0, 0, -1] }],
    stockings: ["Wool stockings", "Stockings", "legwear", { skill: [0, 0, 0, 0, 0, 1] }],
    trousers: ["Work trousers", "Trousers", "legwear", { skill: [0, 0, 2, 0, 0, -1] }],
    skirt: ["Pleated skirt", "Skirt", "legwear", { skill: [1, 1, 0, 0, 0, 0] }],
    boots: ["Buttoned boots", "Boots", "shoes", { skill: [1, 0, 0, 0, 0, 1] }],
    clogs: ["Iron-shod clogs", "Clogs", "shoes", { skill: [0, 0, 2, 0, 0, -1] }],
    shoes: ["Dancing shoes", "Shoes", "shoes", { skill: [0, 1, 0, -1, 0, 1] }],
    band: ["Signet ring", "Ring", "ring", { skill: [1, 0, 0, 0, 0, 1] }],
    keepring: ["Mourning ring", "Ring", "ring", { skill: [0, 1, 0, 0, 1, 0] }],
    bandage: ["Bandage", "To use", "use"],
    vial: ["Draught of Swords", "To use", "use"],
    vialcups: ["Draught of Cups", "To use", "use"],
    bread: ["Ration loaf", "To use", "use"],
    notebook: ["Notebook", "Papers and keys", "paper"],
    key: ["Key, number 419", "Papers and keys", "paper"],
    letter: ["Sealed letter", "Papers and keys", "paper"],
  };
  return Object.fromEntries(Object.entries(list).filter(([, [, , , more]]) => ARMOUR || !more?.guard).map(([id, [name, kind, fits, more]]) => [id, { id, name, kind, fits, ...more }]));
})();
/** Where things go: group, name, what fits, the outline of an empty one. */
const PLACES = Object.fromEntries([
  ["main", "Weapons", "Main weapon", "blade club pole", "dagger"], ["off", "Weapons", "Other hand", "lamp blade club", "lamp"],
  ["sheath", "Weapons", "Hidden blade", "blade", "dirk"],
  ...(ARMOUR ? [
    ["head", "Armour", "Head", "head", "cap"], ["body", "Armour", "Body", "body", "vest"],
    ["arms", "Armour", "Arms", "arms", "bracers"], ["legs", "Armour", "Legs", "legs", "greaves"],
  ] : []),
  ["hat", "Clothing", "Head", "hat", "cloche"], ["neck", "Clothing", "Neck", "neck", "locket"],
  ["outfit", "Clothing", "Body", "outfit", "dress"], ["belt", "Clothing", "Waist", "belt", "belt"],
  ["gloves", "Clothing", "Hands", "gloves", "kid"], ["legwear", "Clothing", "Legs", "legwear", "trousers"],
  ["shoes", "Clothing", "Feet", "shoes", "boots"], ["ring", "Clothing", "Ring", "ring", "band"],
  ...[1, 2, 3, 4].map((i) => ["p" + i, "Pockets", "Pocket " + i, "use", "vial"]),
].map(([id, group, label, fits, empty]) => [id, { id, group, label, fits: fits.split(" "), empty }]));

function createCharacter({ input, me, wall, lamp }) {
  const STORE = "lowtown.worn",
    KIND = { Weapons: "weapon", Armour: "armour", Clothing: "clothing", Pockets: "use" },
    ARM = ["Strike", "Speed", "Reach"], GUARD = ["Cuts", "Blows", "Heat"],
    SKILLS = ["Command", "Warmth", "Front", "Nerve", "Insight", "Standing"];
  const placesOf = (group) => Object.values(PLACES).filter((p) => p.group === group),
    placeFor = (it) => Object.values(PLACES).find((p) => p.fits.includes(it.fits)),
    kindOf = (it) => KIND[placeFor(it)?.group] || "paper";

  // ------------------------------------------------------------- what she wears
  let worn = { main: "dagger", sheath: "dirk", body: "jack", arms: "bracers", legs: "gaiters", hat: "cloche", neck: "locket", outfit: "dress", belt: "belt", gloves: "kid", legwear: "stockings", shoes: "boots", ring: "band", p1: "bandage", p2: "vial" };
  for (const p in worn) if (!PLACES[p]) delete worn[p];
  const pockets = (of) => ITEMS[of.belt]?.pockets || 1,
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
    } else {
      if (place === "outfit") return null; // she changes, she does not undress
      delete next[place];
    }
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
    if (!main && !off) arm.splice(0, 3, 8, 60, 10);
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
    if (kept.outfit) {
      for (const p in kept) if (shut(p, kept)) delete kept[p];
      if (both(kept)) delete kept.off;
      worn = kept;
    }
  } catch {
    // Nothing kept, or not allowed to look.
  }
  if (worn.off === "lamp") lamp(true);
  function change(place, id) {
    const next = put(worn, place, id);
    if (!next) return false;
    const lit = worn.off === "lamp";
    worn = next;
    trying = null;
    if ((worn.off === "lamp") !== lit) lamp(!lit);
    try {
      localStorage.setItem(STORE, JSON.stringify(worn));
    } catch {}
    ui.update();
    return true;
  }

  // ------------------------------------------------------------- the camera
  let open = false,
    tab = "Character",
    choosing = null, // the place whose spares are out
    trying = null, // [place, id] that is being looked at
    spin = 0,
    shot = null; // how she stands in the picture, easing towards where she should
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
    FAR = 4.4;
  const free = (yaw) => wall(me.x, me.y, me.z + 1.1, -Math.sin(yaw), -Math.cos(yaw), 0, FAR + SHY) - SHY;
  /** The camera while the screen is open. It stands in front of her. */
  function look(dt) {
    const want = frame();
    if (!shot) {
      // Straight ahead of her, or as near to that as there is room.
      spin = [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9, 1.3, -1.3].find((a) => free(me.yaw + Math.PI + a) >= FAR - 0.1) ?? 0;
      shot = { at: [...want], far: Math.max(1.6, free(me.yaw + Math.PI + spin)) };
    }
    spin -= input.look.x * dt * 2.6;
    const k = 1 - Math.exp(-dt * 9);
    shot.at.forEach((v, i) => (shot.at[i] += (want[i] - v) * k));
    const yaw = me.yaw + Math.PI + spin,
      far = Math.max(1.6, free(yaw));
    shot.far = far < shot.far ? far : shot.far + (far - shot.far) * k;
    const [x, y, tall] = shot.at,
      Z = shot.far,
      zoom = (2 * tall * Z) / 1.78,
      s = Math.sin(yaw), c = Math.cos(yaw),
      side = ((2 * x - 1) * Z * innerWidth) / innerHeight / zoom,
      // To stand high in the picture she needs a low camera. It never goes
      // below her knees; what is still missing it tilts.
      up = Math.min(0.42, ((1 - 2 * y) * Z) / zoom),
      pitch = -Math.atan((1 - 2 * y) / zoom - up / Z);
    return Object.assign(eye, { x: me.x - s * Z - c * side, y: me.y - c * Z + s * side, z: me.z + 0.88 - up, yaw, pitch, zoom, floor: me.floor });
  }

  // ------------------------------------------------------------- pieces
  const card = (id, place, foot) => {
    const it = ITEMS[id], old = place && worn[place] !== id ? ITEMS[worn[place]] : null, rows = [], same = !place || worn[place] === id;
    const row = (label, value, was, show) => rows.push({ label, value, show: show?.(value), diff: same ? 0 : value - was });
    if (it.arm) ARM.forEach((n, i) => row(n, it.arm[i], old?.arm?.[i] || 0));
    if (it.guard) GUARD.forEach((n, i) => row(n, it.guard[i], old?.guard?.[i] || 0));
    if (it.drag || (it.guard && old?.drag)) row("Speed", -(it.drag || 0), -(old?.drag || 0), kit.signed);
    if (it.skill) SKILLS.forEach((n, i) => (it.skill[i] || old?.skill?.[i]) && row(n, it.skill[i], old?.skill?.[i] || 0, kit.signed));
    return kit.itemcard({ name: it.name, type: it.kind, kind: kindOf(it), rows, foot, cls: "w-full" });
  };
  const beside = (id, place) => () => box("w-[248] rounded-lg shadow-2", {}, card(id, place));
  const drag = (id, size) => kit.carry({ id, thing: id, kind: kindOf(ITEMS[id]), size, lift: () => ((choosing = null), (trying = null)), over: (to) => (trying = to in PLACES ? [to, id] : null), drop(to) {
    trying = null;
    if (to in PLACES) change(to, id);
    else if (to === "bag") for (const p in worn) if (worn[p] === id) change(p, null);
  } });
  /** A place on her, with whatever is in it. */
  function place(p, size, fill, tipTo) {
    const two = p.id === "off" && both(worn), id = worn[p.id], it = ITEMS[id], moving = kit.carried;
    return kit.slot({
      key: p.id, place: p.id, size, fill, label: /^(Armour|Clothing)$/.test(p.group) ? `${p.label}, ${p.group.toLowerCase()}` : p.label, value: (two ? ITEMS[worn.main] : it)?.name || "empty", tipTo,
      thing: two ? worn.main : id, kind: it || two ? KIND[p.group] : undefined, empty: p.empty, lifted: two || (moving && moving.id === id), on: choosing === p.id,
      state: moving ? (fits(moving.id, p.id) ? "allowed" : moving.over === p.id ? "invalid" : "barred") : undefined, over: moving?.over === p.id,
      onPress: () => (choosing = choosing === p.id ? null : p.id), onContext: () => change(p.id, null),
      onKey: (e) => /^(Delete|Backspace)$/.test(e.code) && (change(p.id, null), true),
      tip: it && !moving && !choosing ? beside(id, p.id) : undefined, drag: it ? drag(id, size) : undefined,
    });
  }
  /** The spares for a place, beside it. */
  function spares(p, to) {
    const list = loose().filter((id) => p.fits.includes(ITEMS[id].fits)), now = worn[p.id], touch = input.device === "touch",
      show = trying?.[1] || now, take = (id) => change(p.id, id) && (choosing = null);
    const cell = (id) => kit.slot({
      key: id, fill: true, size: "md", thing: id, kind: KIND[p.group], label: ITEMS[id].name, on: trying?.[1] === id, drag: drag(id, "md"),
      onHover: (over) => !touch && (trying = over ? [p.id, id] : null), onFocus: (on) => ui.seen && (trying = on ? [p.id, id] : null),
      onPress: () => (touch && trying?.[1] !== id ? (trying = [p.id, id]) : take(id)),
    });
    const act = touch && show && (show !== now ? kit.button({ label: "Equip", variant: "solid", size: "sm", block: true, onPress: () => take(show) }) : p.id !== "outfit" && kit.button({ label: "Unequip", size: "sm", block: true, onPress: () => take(null) }));
    if (!list.length && !show) return null;
    return box("w-[250] p-2 gap-2 rounded-lg bg-ink-0/90 border border-ink-5 shadow-2 enter-fade", { key: "spares", over: { to, align: "start", gap: 8 }, solid: true, onBack: () => ((choosing = null), (trying = null)) },
      list.length > 0 && box("grid grid-cols-4 gap-1.5", {}, list.map(cell)),
      show && card(show, p.id, act || undefined));
  }
  const chosen = (p, to) => choosing === p.id && spares(p, to);
  function numbers(which) {
    const now = sums(worn), to = trying ? sums(put(worn, ...trying) || worn) : now;
    const bars = (names, key) => names.map((label, i) => kit.stat({ key: label, label, value: now[key][i], other: to[key][i], children: kit.bar({ value: now[key][i], other: to[key][i], max: 100, size: "sm" }) }));
    const d = to.defence - now.defence;
    return which === "body"
      ? box("gap-3 text-shadow", { key: "body" },
        ARMOUR && box("gap-1", {}, text("Defence", "text-sm text-bone-2 leading-tight"), text(to.defence, cx("text-4xl font-medium leading-none tabular", d > 0 ? "text-brass-4" : d < 0 ? "text-error-4" : ""))),
        ARMOUR && box("h-1"), bars(ARM, "arm"), ARMOUR && [box("h-1"), bars(GUARD, "guard")])
      : box("gap-3 text-shadow", { key: "skills" }, SKILLS.map((label, i) => kit.stat({ key: label, label, value: now.skill[i], other: to.skill[i], show: kit.signed, children: kit.pips({ value: now.skill[i], other: to.skill[i], of: 10, size: 5 }) })));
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
          slot = box("", {}, place(p, size, false, right ? "right" : "left"), chosen(p, right ? "right" : "left"));
        return box("flex items-center gap-3", { key: p.id }, right ? [slot, names] : [names, slot]);
      }),
    ]));
  /** The same places close together. */
  const grid = (groups, fill, to) =>
    box("gap-5", { key: "grid" }, groups.map((g) => box("gap-2", { key: g }, kit.heading(g),
      box(fill ? "grid grid-cols-4 gap-2" : "grid grid-cols-[60_60_60_60] gap-1.5", {}, placesOf(g).map((p) => box("", { key: p.id }, place(p, "md", fill, to), chosen(p, to)))))));
  function bag() {
    const groups = { "To wear": [], "To use": [], "Papers and keys": [] };
    for (const id of loose()) groups[{ use: "To use", paper: "Papers and keys" }[ITEMS[id].fits] || "To wear"].push(id);
    const slot = (id) => {
      const to = home(id);
      return kit.slot({
        key: id, size: "md", fill: true, thing: id, kind: kindOf(ITEMS[id]), label: ITEMS[id].name, lifted: kit.carried?.id === id, tipTo: "right",
        tip: kit.carried ? undefined : beside(id, to), drag: drag(id, "md"), onPress: () => to && change(to, id), onContext: () => to && change(to, id),
        onHover: (over) => !kit.carried && (trying = over && to ? [to, id] : null), onFocus: (on) => ui.seen && (trying = on && to ? [to, id] : null),
      });
    };
    return box("gap-5 min-h-full", { key: "bag", place: "bag", solid: true }, Object.entries(groups).map(([name, ids]) => ids.length > 0 && box("gap-2", { key: name }, kit.heading(name), kit.slots({ size: "md" }, ...ids.map(slot)))));
  }

  // ------------------------------------------------------------- the screen
  const turn = (by) => (tab = tab === "Character" ? "Carried" : "Character") && ((choosing = trying = null), by);
  function view() {
    if (!open) return null;
    const form = shape(), wide = form === "wide", [w, h] = ui.size, pad = input.device === "pad", keys = input.device !== "touch",
      size = h >= 860 ? "lg" : h >= 720 ? "md" : "sm",
      room = h >= { lg: 860, md: 740, sm: 610 }[size] && (tab === "Carried" || w >= 1240); // for a line below the places, beside the pockets
    const tabs = box("flex items-center gap-4", { key: "tabs" },
      wide && keys && (pad ? kit.pad(4, input.family(), input.glyph(4)) : kit.key("Q")),
      kit.tabs({ name: "Pages", value: tab, options: ["Character", "Carried"], onChange: turn, skip: true }),
      wide && keys && (pad ? kit.pad(5, input.family(), input.glyph(5)) : kit.key("E")));
    const shutter = kit.button({ key: "close", icon: "close", name: "Close", variant: "ghost", skip: true, cls: wide ? "" : "bg-black/45", onPress: close });
    const side = (w >= 1400 ? 314 : 232) + 240, reach = tab === "Character" ? [side, side] : [498, 290],
      fade = Math.round(Math.min(120, Math.max(30, w / 2 - side - 40)));
    const all = ["Weapons", ARMOUR && "Armour", "Clothing"].filter(Boolean);
    return box("absolute inset-0 enter-fade duration-base cursor-grab", {
      solid: true, scope: true, skip: true, label: "Sable Marrow", onBack: close, onTurn: turn,
      onKey: (e) => (e.code === "KeyQ" || e.code === "KeyE") && !e.repeat && (turn(1), true),
      drag: { wait: 4, move: (e) => ((spin -= (e.dx - (view.dx || 0)) * 0.008), (view.dx = e.dx)), end: () => (view.dx = 0) },
    },
      wide ? [
        // Dark enough to read on as far as the columns reach, then gone before it reaches her.
        box("absolute inset-y-0 left-0 flex", { key: "l" }, box(`w-[${reach[0]}] from-black/90 to-black/60 angle-90`), box(`w-[${fade}] from-black/60 to-black/0 angle-90`)),
        box("absolute inset-y-0 right-0 flex", { key: "r" }, box(`w-[${fade}] from-black/0 to-black/60 angle-90`), box(`w-[${reach[1]}] from-black/60 to-black/90 angle-90`)),
        box("absolute inset-x-0 bottom-0 h-[34%] from-black/0 to-black/85", { key: "b" }), box("absolute inset-x-0 top-0 h-[110] from-black/80 to-black/0", { key: "t" }),
        tab === "Character"
          ? box("absolute inset-0 flex justify-between px-8 pt-[76]", { key: "worn" },
            box("flex gap-8 items-start", {}, column(all.slice(0, -1), size), box("w-[176] pt-7", {}, numbers("body"))),
            box("flex gap-8 items-start", {}, box("w-[176] pt-7", {}, numbers("skills")), column(["Clothing"], size, true)))
          : box("absolute inset-0 flex justify-between px-8 pt-[76] pb-8", { key: "carried" },
            box("w-[466] h-full overflow-y-auto -ml-2 pl-2 pr-3", {}, bag()), box("w-[258]", {}, grid(all, false, "left"))),
        box(cx("absolute bottom-8 flex justify-center", tab === "Character" ? "inset-x-0" : "left-[490] right-[330]"), { key: "name" }, plate()),
        keys && room && box("absolute left-8 bottom-5", { key: "tips" }, tips(input, tab === "Character" ? [["Del", 2, "Unequip"]] : [])),
        box("absolute inset-x-0 top-5 flex justify-center", { key: "pages" }, tabs),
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
    choosing = trying = shot = null;
    ui.update();
  }
  return {
    view, close, look,
    get open() { return open; },
    get worn() { return { ...worn }; },
    /** Which way her head should turn: to whoever looks at her. */
    get facing() { return Math.abs(Math.atan2(Math.sin(spin), Math.cos(spin))) < 1.7 ? me.yaw + spin : undefined; },
    show() {
      open = true;
      tab = "Character";
      spin = 0;
      ui.seen = ui.keyed;
      input.clear();
      ui.update();
    },
    toggle() {
      open ? close() : this.show();
    },
  };
}
