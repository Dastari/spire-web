// The guide: every value, every component and every state, drawn by the kit it
// describes. Each page is a list of sections; "Code" shows what made them.
(() => {
  const k = kit;
  const S = {}; // what the examples hold, by name
  const hold = (name, first) => {
    if (!(name in S)) S[name] = first;
    return { value: S[name], onChange: (v) => (S[name] = v) };
  };
  const holdOn = (name, first) => {
    const h = hold(name, first);
    return { on: h.value, onChange: h.onChange };
  };
  const typed = (name, first = "") => {
    const h = hold(name, first);
    return { value: h.value, onInput: h.onChange };
  };
  const alone = typeof front === "undefined"; // on its own page, not over the city
  let page = (alone && decodeURIComponent(location.hash.slice(1))) || "Colour",
    code = false, nav = false;
  const TONES = ["neutral", "error", "warning", "success", "info"];
  const STATES_ = [["Normal", ""], ["Hover", "hover"], ["Focus", "focus"], ["Pressed", "active"], ["Disabled", "off"]];
  const Cap = (s) => s[0].toUpperCase() + s.slice(1);

  // ------------------------------------------------------------- layout of a page
  /** A named part of a page. `source` is what stands under "Code". */
  const part = (name, source, ...kids) =>
    box("gap-4 py-7 border-b", { key: name }, k.heading(name), box("gap-4", {}, kids), code && source && box("rounded-md bg-ink-1 border p-4 overflow-x-auto", {}, text(source, "text-sm text-bone-2 leading-normal nowrap")));
  const line = (...kids) => box("flex flex-wrap items-center gap-x-4 gap-y-3", {}, kids);
  /** Rows of variants against columns of states. */
  const matrix = (rows, make, columns = STATES_, wide = 104) =>
    box("overflow-x-auto -m-1", {}, box(`p-1 grid grid-cols-[96_${columns.map(() => wide).join("_")}] gap-x-4 gap-y-3 items-center`, {},
      box(""), columns.map(([name]) => text(name, "text-xs text-dim", { key: "c" + name })),
      rows.map((r) => [text(Cap(r), "text-sm text-dim", { key: "r" + r }), columns.map(([name, force]) => box("items-start", { key: r + name }, make(r, force)))])));
  const swatch = (name, hex, dark) =>
    box("min-w-0 gap-1.5", { key: name }, box(`h-12 rounded-md bg-${name} border`), box("", {}, text(name, "text-xs nowrap"), text(hex, "text-xs text-dim nowrap")));
  const spec = (rows) =>
    k.table({ columns: [{ key: 0, label: "Name", width: 176 }, { key: 1, label: "Value", width: 96 }, { key: 2, label: "", width: "1fr", show: (v) => v }], rows: rows.map((r, i) => ({ id: i, ...r })) });

  // ------------------------------------------------------------- pages
  const px = (v) => v + " px";
  const PAGES = {
    Colour: () => [
      part("Roles", `box("bg-raised border border-line text-dim")`, box("grid grid-cols-[fill_104] gap-4", {}, ["page", "over", "raised", "fg", "dim", "faint", "accent", "line", "hover", "press"].map((n) => swatch(n, THEME.color[n])))),
      ...[["Ink", "ink"], ["Bone: text, primary", "bone"], ["Red: chosen", "red"], ["Brass: value, gain", "brass"], ["Error", "error"], ["Warning", "warning"], ["Success", "success"], ["Info", "info"]].map(([name, ramp]) =>
        part(name, "", box("grid grid-cols-[fill_104] gap-4", {}, Object.keys(THEME.color).filter((c) => c.startsWith(ramp + "-")).map((c) => swatch(c, THEME.color[c]))))),
      part("Steps of a status", `box("tone-error bg-tone-fill border border-tone-line text-tone-text")`,
        k.table({ columns: [{ key: "tone", label: "Tone", width: 88 }, ...["ground", "fill", "line", "solid", "text"].map((s) => ({ key: s, label: Cap(s), show: (_, r) => box(`h-6 rounded-sm tone-${r.tone} bg-tone-${s}`) }))], rows: Object.keys(THEME.tones).map((tone) => ({ id: tone, tone })) })),
      part("Kinds of thing", `slot({ thing: "revolver", kind: "weapon" })`, line([["weapon", "revolver"], ["armour", "vest"], ["clothing", "cloche"], ["use", "vial"], ["paper", "letter"]].map(([kind, what]) => box("gap-2 items-center", { key: kind }, k.slot({ thing: what, kind, size: "lg" }), text(Cap(kind), "text-sm text-dim"))))),
    ],
    Type: () => [
      part("Lowtown", "", box("gap-3 overflow-hidden", {}, text("ABCDEFGHIJKLMNOPQRSTUVWXYZ", "text-3xl leading-tight"), text("abcdefghijklmnopqrstuvwxyz", "text-3xl leading-tight"), text("0123456789 & @ $ % ? ! ( ) + − × ÷", "text-3xl leading-tight"))),
      part("Sizes", `text("Sable Marrow", "text-xl font-medium")`, spec(Object.entries(THEME.text).map(([n, v]) => ({ 0: "text-" + n, 1: px(v), 2: text("Sable Marrow", `text-${n} leading-tight nowrap`) })))),
      part("Weights", "", spec(Object.entries(THEME.weight).map(([n, v]) => ({ 0: "font-" + n, 1: v, 2: text("Sable Marrow", `text-xl font-${n}`) })))),
      part("Styles", "", box("grid grid-cols-[96_1fr] gap-x-4 gap-y-5 items-center", {},
        [["Title", k.title("Character")], ["Heading", k.heading("Clothing")], ["Body", text("Lift to the Gallery")], ["Label", text("Resolution", "text-sm text-bone-2")], ["Detail", text("Next stop 14 s", "text-sm text-dim")], ["Figures", text("1,860   46   11:40", "text-xl font-medium tabular")]].map(([n, t]) => [text(n, "text-sm text-dim", { key: n }), t]))),
      part("Leading and tracking", "", spec([...Object.entries(THEME.leading).map(([n, v]) => ({ 0: "leading-" + n, 1: v, 2: text("Damage, speed, range\nBlades, blows, burns", `leading-${n}`) })), ...Object.entries(THEME.tracking).map(([n, v]) => ({ 0: "tracking-" + n, 1: v + " em", 2: text("Lowtown", `tracking-${n} uppercase`) }))])),
    ],
    Spacing: () => [
      part("Scale", `box("p-4 gap-2 mt-6 w-[240]")`, spec(Object.entries(THEME.space).filter(([n]) => n !== "0").sort((a, b) => a[1] - b[1]).map(([n, v]) => ({ 0: n, 1: px(v), 2: box(`h-3 w-[${v}] bg-red-3 rounded-sm`) })))),
      part("Use", "", spec([["Inside a control", 2, "gap-2"], ["Inside a field", 3, "px-3"], ["Inside a card", 4, "p-4"], ["Between controls", 3, "gap-3"], ["Between groups", 6, "gap-6"], ["Edge of the sidebar", 7, "px-7"], ["Between slots", 1.5, "gap-1.5"]].map(([a, n, c]) => ({ 0: a, 1: px(THEME.space[n]), 2: text(c, "text-dim") })))),
      part("Heights", `button({ size: "lg" })`, box("flex flex-wrap items-end gap-6", {}, ["control", "slot", "icon"].flatMap((g) => Object.entries(THEME[g]).map(([n, v]) => box("gap-2 items-center", { key: g + n }, box(`w-[${g === "control" ? 64 : v}] h-[${v}] bg-ink-4 border border-ink-6 rounded-md`), text(`${g} ${n}`, "text-xs"), text(px(v), "text-xs text-dim")))))),
    ],
    Radius: () => [
      part("Corners", `box("rounded-lg rounded-t-none")`, box("flex flex-wrap gap-6", {}, Object.entries(THEME.radius).map(([n, v]) => box("gap-2 items-center", { key: n }, box(`size-[88] bg-ink-3 border border-ink-6 rounded-${n}`), text("rounded-" + n, "text-xs"), text(n === "full" ? "half" : px(v), "text-xs text-dim"))))),
      part("Use", "", spec([["Marks, bars", "sm"], ["Buttons, fields, rows", "md"], ["Slots, cards, menus", "lg"], ["Dialogs", "xl"], ["Tags, switches, counts", "full"]].map(([a, n]) => ({ 0: a, 1: n, 2: box(`w-[96] h-6 bg-ink-4 border border-ink-6 rounded-${n}`) })))),
      part("Lines", `box("border border-line")`, box("flex flex-wrap gap-6", {}, [["border", "border"], ["border-2 bone", "border-2 border-bone-3"], ["border strong", "border border-strong"], ["border-b", "border-b"]].map(([n, c]) => box("gap-2 items-center", { key: n }, box(`size-[88] rounded-lg ${c}`), text(n, "text-xs"))))),
    ],
    Depth: () => [
      part("Surfaces", `box("bg-ink-2 shadow-2 rounded-lg")`, box("flex flex-wrap gap-8 bg-ink-4 p-8 rounded-lg", {}, [["Page", "bg-page"], ["Card", "bg-ink-2 shadow-1"], ["Menu", "bg-ink-2 border border-ink-5 shadow-2"], ["Dialog", "bg-ink-1 border border-ink-5 shadow-3"]].map(([n, c]) => box(`w-[128] h-[88] rounded-lg items-center justify-center ${c}`, { key: n }, text(n, "text-sm"))))),
      part("Order", "", spec([["Game", "1"], ["Prompt, sidebar", "2"], ["Dialog", "3"], ["Menu", "4"], ["Notice", "5"], ["Tip", "6"]].map(([a, b]) => ({ 0: a, 1: b, 2: "" })))),
    ],
    Motion: () => [
      part("Durations", `box("bg-ink-3 hover:bg-ink-5 duration-base")`, spec(Object.entries(THEME.time).map(([n, v]) => ({ 0: "duration-" + n, 1: v + " ms", 2: { fast: text("Hover, press", "text-dim"), base: text("Switch, menu, dialog", "text-dim"), slow: text("Sidebar", "text-dim") }[n] })))),
      part("Arrivals", `box("enter-up", …)`, line(["fade", "up", "down", "pop"].map((n) => k.button({ label: Cap(n), key: n, onPress: () => (S["mo" + n] = (S["mo" + n] || 0) + 1) }))),
        box("flex flex-wrap gap-4", {}, ["fade", "up", "down", "pop"].map((n) => box("size-[88]", { key: n }, box(`size-[88] rounded-lg bg-ink-4 border border-ink-6 items-center justify-center duration-slow enter-${n}`, { key: S["mo" + n] || 0 }, text(Cap(n), "text-sm")))))),
    ],
    Layout: () => {
      const cell = (n, cls = "") => box(cx("min-h-[44] min-w-[44] px-3 bg-ink-4 border border-ink-6 rounded-md items-center justify-center", cls), { key: n }, text(n, "text-sm"));
      const frame = (cls, ...kids) => box(cx("bg-ink-1 border rounded-lg p-3", cls), {}, kids);
      const j = hold("justify", "start"), a = hold("items", "center");
      return [
        part("Flex", `box("flex items-${a.value} justify-${j.value} gap-3", {}, a, b, c)`,
          line(k.segmented({ name: "Justify", size: "sm", options: ["start", "center", "end", "between", "around"], ...j }), k.segmented({ name: "Items", size: "sm", options: ["start", "center", "end", "stretch"], ...a })),
          frame(`flex items-${a.value} justify-${j.value} gap-3 h-[128]`, cell("1"), cell("2", "min-h-[72]"), cell("3"))),
        part("Grow", `box("flex-1")   box("grow")   box("w-1/3")`, frame("flex gap-3", cell("80", "w-[80]"), cell("flex-1", "flex-1"), cell("flex-1", "flex-1")), frame("flex gap-3", cell("w-1/3", "w-1/3"), cell("grow", "grow"))),
        part("Wrap", `box("flex flex-wrap gap-3")`, frame("flex flex-wrap gap-3", ...Array.from({ length: 11 }, (_, i) => cell(String(i + 1), i % 3 ? "" : "w-[120]")))),
        part("Grid", `box("grid grid-cols-4 gap-3")   box("col-span-2")`, frame("grid grid-cols-4 gap-3", cell("1"), cell("col-span-2", "col-span-2"), cell("3"), cell("4"), cell("5"), cell("col-span-2 ", "col-span-2"))),
        part("Columns that fit", `box("grid grid-cols-[fill_120] gap-3")   box("grid grid-cols-[auto_1fr_80]")`, frame("grid grid-cols-[fill_120] gap-3", ...Array.from({ length: 7 }, (_, i) => cell(String(i + 1)))), frame("grid grid-cols-[auto_1fr_80] gap-3", cell("auto"), cell("1fr"), cell("80"))),
        part("Placed", `box("absolute right-2 top-2")`, frame("h-[128]", cell("left-3 top-3", "absolute left-3 top-3"), cell("right-3 bottom-3", "absolute right-3 bottom-3"))),
        part("Screens", `box("flex-col md:flex-row")`, spec([["Phone", "0", "from the start"], ["sm:", px(THEME.screens.sm)], ["md:", px(THEME.screens.md)], ["lg:", px(THEME.screens.lg)], ["touch:", "finger"]].map(([a, b]) => ({ 0: a, 1: b, 2: "" })))),
        part("States", `box("hover: focus: active: on: off:")`, spec([["hover:", "1"], ["on:", "2"], ["focus:", "3"], ["active:", "4"], ["off:", "5"]].map(([a, b]) => ({ 0: a, 1: b, 2: "" })))),
      ];
    },
    Icons: () => [
      part("Interface", `icon("search")   icon("search", "lg", "text-dim")`, box("grid grid-cols-[fill_92] gap-1", {}, Object.keys(GLYPHS).map((n) => box("items-center gap-2 py-3 rounded-md hover:bg-hover", { key: n, solid: true }, k.icon(n, "lg"), text(n, "text-xs text-dim truncate max-w-full"))))),
      part("Grid of the interface icons", "", box("flex flex-wrap gap-8 items-start", {}, ["search", "lock", "route"].map((n) => keyline(n, 24)),
        spec([["Grid", "24"], ["Live area", "20"], ["Line", "2"], ["Ends", "flat"], ["Corners", "mitred"], ["Angles", "45°, 90°"], ["At 16 px", "1.5 px"], ["At 20 px", "1.75 px"], ["At 24 px", "2 px"]].map(([a, b]) => ({ 0: a, 1: b, 2: "" }))))),
      part("Beside text", "", box("flex flex-wrap gap-8 items-center", {}, [["sm", "text-sm"], ["md", "text-base"], ["lg", "text-lg"]].map(([s, t]) => box("flex items-center gap-2", { key: s }, k.icon("search", s), text("Directory", t), text(`${THEME.icon[s]} / ${THEME.text[t.slice(5)]}`, "text-xs text-dim"))))),
      part("Things", `thing("revolver", 64)`, box("grid grid-cols-[fill_84] gap-1.5", {}, Object.keys(THINGS).map((n) => box("items-center gap-1 py-2", { key: n }, k.thing(n, 60), text(n, "text-xs text-dim"))))),
      part("Grid of the things", "", box("flex flex-wrap gap-8 items-start", {}, ["revolver", "vest", "locket"].map((n) => keyline(n, 48)),
        spec([["Grid", "48"], ["Live area", "40"], ["Weight", "1240 sq"], ["Light", "top left"], ["Outline", "0.8"], ["In a slot", "80%"]].map(([a, b]) => ({ 0: a, 1: b, 2: "" }))))),
      part("Empty slots", `mark("pistol", 64)`, box("grid grid-cols-[fill_84] gap-1.5", {}, Object.keys(MARKS).map((n) => box("items-center gap-1 py-2", { key: n }, k.mark(n, 60), text(n, "text-xs text-dim"))))),
      part("Grid of the empty slots", "", box("flex flex-wrap gap-8 items-start", {}, ["helmet", "belt", "boot"].map((n) => keyline(n, 48, true)),
        spec([["Grid", "48"], ["Live area", "40"], ["Line", "1.7"], ["Detail", "1.3, 60%"], ["Corners", "round"], ["Ground", "40% to 12%"], ["Colour", "one"], ["In a slot", "66%"]].map(([a, b]) => ({ 0: a, 1: b, 2: "" }))))),
      part("Materials", "", box("flex flex-wrap gap-4", {}, Object.entries(MATERIALS).filter(([, m]) => m.length > 1).map(([n, m]) => box("gap-2 items-center", { key: n }, box("flex rounded-md overflow-hidden border", {}, m.map((c) => box(`w-5 h-10 bg-[${c}]`, { key: c }))), text(Cap(n), "text-xs text-dim"))))),
    ],
    Buttons: () => [
      part("Variants", `button({ label: "Equip", variant: "solid", onPress })`, matrix(["default", "solid", "flat", "ghost"], (v, force) => k.button({ label: "Equip", variant: v, force, disabled: force === "off" }))),
      ...TONES.slice(1).map((tone) => part(Cap(tone), `button({ label: "Discard", tone: "${tone}" })`, matrix(["default", "solid", "flat", "ghost"], (v, force) => k.button({ label: { error: "Discard", warning: "Unload", success: "Confirm", info: "Compare" }[tone], variant: v, tone, force, disabled: force === "off" })))),
      part("Sizes", `button({ size: "sm" })`, line(["sm", "md", "lg"].map((s) => k.button({ key: s, label: "Equip", size: s })), ["sm", "md", "lg"].map((s) => k.button({ key: s + 2, label: "Equip", size: s, variant: "solid" })))),
      part("Icons", `button({ icon: "trash" })   button({ icon: "plus", label: "Add" })`, line(k.button({ icon: "plus", label: "Add" }), k.button({ iconEnd: "arrow-right", label: "Walk", variant: "solid" }), k.button({ icon: "trash", label: "Discard", tone: "error", variant: "flat" }), ["default", "solid", "flat", "ghost"].map((v) => k.button({ key: v, icon: "star", name: "Favourite", variant: v })), ["sm", "md", "lg"].map((s) => k.button({ key: s, icon: "close", name: "Close", size: s, variant: "ghost" })))),
      part("Toggled", `button({ on, onPress })`, line(["default", "flat", "ghost"].map((v) => k.button({ key: v, label: "Compare", variant: v, on: S["tog" + v] ?? true, onPress: () => (S["tog" + v] = !(S["tog" + v] ?? true)) })))),
      part("Busy", `button({ loading: true })`, line(k.button({ label: "Saving", loading: true }), k.button({ label: "Saving", loading: true, variant: "solid" }), k.button({ icon: "refresh", name: "Refresh", loading: true, variant: "ghost" }))),
      part("Group", `group([{ label: "Day" }, { label: "Night" }])`, line(k.group(["All", "Weapons", "Armour", "Clothing"].map((label) => ({ label, on: hold("grp", "All").value === label, onPress: () => (S.grp = label) }))), k.group([{ icon: "minus", name: "Less" }, { icon: "plus", name: "More" }]))),
      part("Full width", `button({ block: true })`, box("max-w-sm gap-2", {}, k.button({ label: "Continue", block: true, variant: "solid" }), k.button({ label: "Cancel", block: true }))),
      part("Link", `link({ label, onPress })`, line(k.link({ label: "Universal Animation Library", onPress() {} }))),
    ],
    Inputs: () => [
      part("States", `input({ value, onInput, placeholder })`, box("grid grid-cols-[fill_220] gap-4", {},
        [["Empty", {}], ["Filled", { value: "Sable Marrow" }], ["Hover", { value: "Sable Marrow", force: "hover" }], ["Focus", { value: "Sable Marrow", force: "focus" }], ["Read only", { value: "Sable Marrow", readonly: true }], ["Disabled", { value: "Sable Marrow", disabled: true }]].map(([label, p]) => k.field({ label, key: label }, k.input({ label, placeholder: "Name", ...typed("in" + label, p.value), ...p, value: typed("in" + label, p.value).value }))))),
      part("Status", `field({ label, note, tone: "error" }, input({ tone: "error" }))`, box("grid grid-cols-[fill_220] gap-4", {},
        [["error", "Name", "", "Required"], ["warning", "Name", "Sable", "Already in use"], ["success", "Name", "Sable Marrow", "Available"], ["info", "Name", "Sable", "Letters only"]].map(([tone, label, v, note]) => k.field({ label, note, tone, key: tone, required: tone === "error" }, k.input({ tone, label, ...typed("st" + tone, v) }))))),
      part("Sizes", `input({ size: "lg" })`, box("grid grid-cols-[fill_220] gap-4 items-center", {}, ["sm", "md", "lg"].map((size) => k.input({ key: size, size, label: size, placeholder: Cap(size), ...typed("sz" + size) })))),
      part("With icons and units", `input({ icon: "search", suffix: "m", clear: true })`, box("grid grid-cols-[fill_220] gap-4", {}, k.input({ icon: "search", placeholder: "Find", clear: true, label: "Find", ...typed("find", "Quay") }), k.input({ suffix: "m", label: "Distance", mode: "decimal", ...typed("dist", "5.2") }), k.input({ prefix: "No.", label: "Number", mode: "numeric", ...typed("no", "419") }), k.input({ icon: "lock", secret: true, label: "Password", ...typed("pw", "lowtown") }))),
      part("Several lines", `input({ many: true, rows: 4 })`, box("max-w-lg", {}, k.field({ label: "Note" }, k.input({ many: true, rows: 4, label: "Note", ...typed("note", "Key, number 419.\nWash Row, third door.") })))),
      part("Number", `number({ value, min: 0, max: 20, onChange })`, line(k.number({ label: "Amount", min: 0, max: 20, ...hold("num", 4) }), k.number({ label: "Amount", size: "sm", min: 0, max: 20, ...hold("num", 4) }), k.number({ label: "Amount", value: 0, min: 0, max: 20, disabled: true }))),
    ],
    Select: () => {
      const q = [["auto", "Automatic"], ["low", "Low"], ["medium", "Medium"], ["high", "High"], ["ultra", "Ultra"]];
      return [
        part("Dropdown", `select({ value, options, onChange })`, box("grid grid-cols-[fill_220] gap-4", {},
          k.field({ label: "Quality" }, k.select({ name: "Quality", options: q, ...hold("sel", "high") })),
          k.field({ label: "Nothing chosen" }, k.select({ name: "Quality 2", placeholder: "Choose", options: q, ...hold("sel2", null) })),
          k.field({ label: "With icons" }, k.select({ name: "Camera", options: [{ value: "street", label: "Street", icon: "eye", detail: "C" }, { value: "over", label: "Overhead", icon: "grid", detail: "C" }, { value: "free", label: "Free", icon: "route", detail: "N" }, { value: "none", label: "First person", icon: "ban", disabled: true }], ...hold("cam", "street") })),
          k.field({ label: "Long list" }, k.select({ name: "Stop", options: ["Bell Bridge", "Crown Row", "Lower Court", "Market Walk", "The Gallery", "The High Row", "The Promenade", "The Quay", "The Rookery", "The Skyway", "The Terraces", "The Warrens", "Wash Row"], ...hold("stop", "The Quay") })))),
        part("States", "", box("grid grid-cols-[fill_180] gap-4", {}, [["Normal", {}], ["Hover", { force: "hover" }], ["Focus", { force: "focus" }], ["Error", { tone: "error" }], ["Success", { tone: "success" }], ["Disabled", { disabled: true }]].map(([label, p]) => k.field({ label, key: label }, k.select({ name: label, value: "high", options: q, ...p }))))),
        part("Sizes", `select({ size: "sm" })`, box("grid grid-cols-[fill_180] gap-4 items-center", {}, ["sm", "md", "lg"].map((size) => k.select({ key: size, name: size, size, options: q, ...hold("ss" + size, "low") })))),
        part("Stepper", `stepper({ value, options, onChange })`, line(k.stepper({ name: "Shadows", options: [[0, "Off"], [1, "Light"], [2, "Full"]], ...hold("shadow", 2) }), k.stepper({ name: "Shadows off", value: 1, disabled: true, options: [[0, "Off"], [1, "Light"], [2, "Full"]] }))),
      ];
    },
    Autocomplete: () => {
      const places = ["Bell Bridge", "Crown Row", "Lower Court", "Market Walk", "The Gallery", "The High Row", "The Promenade", "The Quay", "The Rookery", "The Skyway", "The Terraces", "The Warrens", "Wash Row"];
      return [
        part("One", `autocomplete({ value, options, onChange })`, box("grid grid-cols-[fill_260] gap-4", {}, k.field({ label: "Place" }, k.autocomplete({ label: "Place", placeholder: "Find", options: places, ...hold("ac", null) })), k.field({ label: "Filled" }, k.autocomplete({ label: "Filled", options: places, ...hold("ac2", "Wash Row") })))),
        part("Several", `autocomplete({ many: true, value: [], options, onChange })`, box("max-w-lg", {}, k.field({ label: "Places" }, k.autocomplete({ label: "Places", many: true, placeholder: "Find", options: places, ...hold("ac3", ["The Quay", "Crown Row"]) })))),
        part("States", "", box("grid grid-cols-[fill_220] gap-4", {}, [["Focus", { force: "focus" }], ["Error", { tone: "error" }], ["Disabled", { disabled: true }]].map(([label, p]) => k.field({ label, key: label }, k.autocomplete({ label, value: "Bell Bridge", options: places, ...p }))))),
      ];
    },
    Menus: () => {
      const items = [{ label: "Equip", icon: "check", keys: "E", onPress() {} }, { label: "Compare", icon: "swap", keys: "C", onPress() {} }, { label: "Move to", icon: "arrow-right", items: [{ label: "Pocket 1", onPress() {} }, { label: "Pocket 2", onPress() {} }, { label: "Belt", disabled: true }] }, "-", { label: "Favourite", icon: "star", on: S.fav ?? true, onPress: () => (S.fav = !(S.fav ?? true)) }, { label: "Split", icon: "copy", disabled: true }, "-", { label: "Discard", icon: "trash", tone: "error", onPress() {} }];
      return [
        part("Dropdown", `dropdown({ label: "Actions", items: [{ label, icon, keys, onPress }, "-", …] })`, line(k.dropdown({ label: "Actions", items }), k.dropdown({ label: "Actions", variant: "solid", items }), k.dropdown({ icon: "more", name: "More", variant: "ghost", items }), k.dropdown({ label: "Sort", align: "end", variant: "flat", items: [{ head: "Order" }, ...["Name", "Value", "Weight"].map((label) => ({ label, on: hold("order", "Name").value === label, onPress: () => (S.order = label) }))] }))),
        part("Right click", `context({ items }, …)`, k.context({ items, cls: "max-w-sm" }, box("h-[120] rounded-lg bg-ink-1 border items-center justify-center", { solid: true }, k.thing("lamp", 72)))),
        part("Open", "", box("w-[260] rounded-lg bg-ink-2 border border-ink-5 shadow-2", {}, k.menuList({ items, onDone() {} }))),
      ];
    },
    Choices: () => [
      part("Checkbox", `checkbox({ label, on, onChange })`, matrix(["off", "on", "partly"], (v, force) => k.checkbox({ label: "Boots", on: v === "on", mixed: v === "partly", force, disabled: force === "off" })), line(k.checkbox({ label: "Weapons", ...holdOn("cb1", true) }), k.checkbox({ label: "Armour", ...holdOn("cb2", false) }), k.checkbox({ label: "Required", tone: "error", ...holdOn("cb3", false) }))),
      part("Radio", `radios({ value, options, onChange })`, matrix(["off", "on"], (v, force) => k.radio({ label: "Street", on: v === "on", force, disabled: force === "off" })), k.radios({ row: true, options: ["Street", "Overhead", "Free"], ...hold("rad", "Street") })),
      part("Switch", `toggle({ label, on, onChange })`, matrix(["off", "on"], (v, force) => k.toggle({ label: "Ring", on: v === "on", force, disabled: force === "off" })), line(k.toggle({ label: "Fullscreen", ...holdOn("sw1", true) }), k.toggle({ label: "Vibration", ...holdOn("sw2", false) }))),
      part("Segments", `segmented({ value, options, onChange })`, line(k.segmented({ name: "Fog", options: ["Off", "Light", "Full"], ...hold("seg", "Light") }), k.segmented({ name: "Fog small", size: "sm", options: ["Off", "Light", "Full"], ...hold("seg", "Light") }), k.segmented({ name: "Fog focus", options: ["Off", "Light", "Full"], value: "Full", force: "focus" }), k.segmented({ name: "Fog off", options: ["Off", "Light", "Full"], value: "Off", disabled: true })),
        box("max-w-md", {}, k.segmented({ name: "Kind", block: true, options: [{ value: 1, label: "Grid", icon: "grid" }, { value: 2, label: "List", icon: "list" }], ...hold("seg2", 1) }))),
    ],
    Slider: () => [
      part("Slider", `slider({ value, min, max, step, onChange })`, box("max-w-md gap-6", {}, ["Music", "Effects"].map((n, i) => { const h = hold("sl" + i, i ? 0.8 : 0.45); return box("gap-1", { key: n }, box("flex", {}, text(n, "flex-1"), text(Math.round(h.value * 100) + "%", "tabular text-dim")), k.slider({ label: n, step: 0.01, ...h })); }), k.slider({ label: "Steps", min: 0, max: 5, step: 1, ticks: 5, ...hold("sl3", 2) }))),
      part("States", "", box("max-w-md gap-6", {}, STATES_.map(([n, force]) => box("grid grid-cols-[96_1fr] items-center", { key: n }, text(n, "text-sm text-dim"), k.slider({ label: n, value: 0.6, force, disabled: force === "off" }))))),
      part("Tones", `slider({ tone: "success" })`, box("max-w-md gap-6", {}, ["neutral", "brass", "error", "warning", "success", "info"].map((tone, i) => k.slider({ key: tone, label: tone, tone, ...hold("sl" + tone, 0.3 + i * 0.1) })))),
    ],
    Tabs: () => {
      const o = ["Character", "Carried", { value: "Map", label: "Map" }, { value: "Log", label: "Log", disabled: true }];
      return [
        part("Line", `tabs({ value, options, onChange })`, k.tabs({ name: "Pages", options: o, ...hold("tab1", "Character") }), text(S.tab1, "text-xl")),
        part("Pill", `tabs({ variant: "pill" })`, k.tabs({ name: "Pages pill", variant: "pill", options: o, ...hold("tab2", "Carried") })),
        part("Side", `tabs({ variant: "side" })`, box("flex gap-6", {}, k.tabs({ name: "Pages side", variant: "side", options: o, ...hold("tab3", "Map") }), text(S.tab3, "text-xl py-2"))),
        part("Icons and counts", `{ label: "Notices", icon: "info", count: 3 }`, k.tabs({ name: "Pages icons", options: [{ value: 1, label: "Weapons", icon: "star" }, { value: 2, label: "Papers", icon: "copy", count: 3 }, { value: 3, label: "Keys", icon: "lock", count: 120 }], ...hold("tab4", 2) })),
        part("Focus", "", k.tabs({ name: "Pages focus", options: o, value: "Carried", force: "focus" }), k.tabs({ name: "Pages focus 2", variant: "pill", options: o, value: "Carried", force: "focus" })),
      ];
    },
    Dialogs: () => [
      part("Dialog", `dialog({ open, title, actions: [{ label, onPress }], onClose }, …)`,
        line(k.button({ label: "Dialog", onPress: () => (S.d1 = true) }), k.button({ label: "Confirm", tone: "error", onPress: () => (S.d2 = true) }), k.button({ label: "With fields", onPress: () => (S.d3 = true) }), k.button({ label: "Long", onPress: () => (S.d4 = true) })),
        k.dialog({ open: S.d1, title: "Restore the standard controls", actions: [{ label: "Cancel" }, { label: "Restore", variant: "solid" }], onClose: () => (S.d1 = false) }, text("26 keys, 12 buttons")),
        k.dialog({ open: S.d2, size: "sm", tone: "error", icon: "trash", title: "Discard Boot dirk", actions: [{ label: "Cancel" }, { label: "Discard", tone: "error", variant: "solid" }], onClose: () => (S.d2 = false) }, box("items-center", {}, k.slot({ thing: "drumgun", kind: "weapon", size: "xl" }))),
        k.dialog({ open: S.d3, title: "New outfit", actions: [{ label: "Cancel" }, { label: "Save", variant: "solid" }], onClose: () => (S.d3 = false) }, k.field({ label: "Name" }, k.input({ label: "Outfit name", autofocus: true, ...typed("outfit") })), k.field({ label: "Kind" }, k.select({ name: "Outfit kind", options: ["Street", "Evening", "Work"], ...hold("okind", "Street") }))),
        k.dialog({ open: S.d4, size: "lg", title: "Movements", actions: [{ label: "Close", variant: "solid" }], onClose: () => (S.d4 = false) }, box("grid grid-cols-[fill_160] gap-2", {}, Array.from({ length: 48 }, (_, i) => k.button({ key: i, label: "Movement " + (i + 1), variant: "flat" }))))),
      part("Sidebar", `drawer({ open, side: "left", title, onClose }, …)`, line(k.button({ label: "Left", onPress: () => (S.s1 = true) }), k.button({ label: "Right", onPress: () => (S.s2 = true) })),
        ["s1", "s2"].map((s, i) => k.drawer({ key: s, open: S[s], side: i ? "right" : "left", title: "Lowtown", onClose: () => (S[s] = false) }, ["Continue", "Directory", "Views", "Graphics", "Sound"].map((label) => k.row({ key: label, label, size: "lg", onPress: () => (S[s] = false) }))))),
      part("Popover", `popover({ button: { label } }, …)`, line(k.popover({ button: { label: "Filter", icon: "filter" } }, k.checkbox({ label: "Weapons", ...holdOn("pf1", true) }), k.checkbox({ label: "Armour", ...holdOn("pf2", true) }), k.checkbox({ label: "Clothing", ...holdOn("pf3", false) })), k.popover({ to: "right", button: { label: "Beside" } }, k.slider({ label: "Popover slider", ...hold("pfs", 0.5) })))),
    ],
    Feedback: () => [
      part("Notices", `alert({ tone, title, body, onClose })`, box("gap-3 max-w-lg", {}, [["info", "Tram at the platform", "Departing in 12 s"], ["success", "Saved", "Outfit 2"], ["warning", "Belt is full", "4 of 4 pockets"], ["error", "Not saved", "No connection"]].map(([tone, title, body]) => k.alert({ key: tone, tone, title, body, onClose: tone === "info" ? () => {} : undefined, action: tone === "error" ? { label: "Retry" } : undefined })))),
      part("Toasts", `toast({ tone: "success", title: "Saved" })`, line(TONES.slice(1).map((tone) => k.button({ key: tone, label: Cap(tone), tone, onPress: () => k.toast({ tone, title: { error: "Not saved", warning: "Belt is full", success: "Saved", info: "Tram at the platform" }[tone] }) })))),
      part("Tips", `button({ tip: "Fullscreen" })   slot({ tip: () => itemcard({ … }) })`, line(k.button({ icon: "search", name: "Find", tip: "Find" }), k.button({ icon: "sliders", name: "Settings", tip: "Settings" }), k.slot({ thing: "drumgun", kind: "weapon", label: "Boot dirk", onPress() {}, tip: () => card("drumgun") }))),
      part("Badges", `badge({ label: "New", tone: "success", variant: "solid" })`, ["soft", "solid", "line"].map((variant) => box("flex flex-wrap gap-2", { key: variant }, ["neutral", "brass", "error", "warning", "success", "info"].map((tone) => k.badge({ key: tone, tone, variant, label: Cap(tone) })))), line(k.badge({ label: "Locked", icon: "lock" }), k.count(3), k.count(120))),
      part("Tags", `tag({ label, on, onPress, onRemove })`, line(["Blade", "Club", "Pole"].map((label) => k.tag({ key: label, label, on: S["tag" + label] ?? label === "Blade", onPress: () => (S["tag" + label] = !(S["tag" + label] ?? label === "Blade")) })), k.tag({ label: "The Quay", onRemove() {} }), k.tag({ label: "Plain" }), k.tag({ label: "Disabled", disabled: true, onPress() {} }))),
    ],
    Progress: () => [
      part("Bars", `bar({ value: 0.6, tone: "success", size: "lg" })`, box("max-w-lg gap-4", {}, ["sm", "md", "lg"].map((size, i) => k.bar({ key: size, size, value: 0.35 + i * 0.2 })), ["error", "warning", "success", "info", "brass"].map((tone, i) => k.bar({ key: tone, tone, value: 0.25 + i * 0.15 })))),
      part("Waiting", `bar({ wait: true })`, box("max-w-lg gap-4", {}, k.bar({ wait: true, size: "sm" }), line(k.spinner(16), k.spinner(20), k.spinner(32)))),
      part("Comparison", `bar({ value: 46, other: 68, max: 100 })`, box("max-w-lg gap-4", {}, [["Damage", 46, 68], ["Speed", 78, 58], ["Range", 22, 22]].map(([label, a, b]) => k.stat({ key: label, label, value: a, other: b, children: k.bar({ value: a, other: b, max: 100 }) })))),
      part("Pips", `pips({ value: 2, other: 4, of: 5 })`, box("grid grid-cols-[96_160] gap-x-4 gap-y-3 items-center", {}, [["Value", { value: 3 }], ["Gain", { value: 2, other: 4 }], ["Loss", { value: 4, other: 2 }], ["Below nothing", { value: -2 }], ["Further below", { value: -1, other: -3 }]].map(([n, p]) => [text(n, "text-sm text-dim", { key: n }), k.pips(p)]))),
      part("Dials", `dial({ value: 0.7, size: 72 })`, line(k.dial({ value: 0.25, size: 40 }), k.dial({ value: 0.6 }), k.dial({ value: 0.79, size: 88, label: "79" }), k.dial({ value: 0.4, tone: "error", size: 72 }), k.dial({ value: 1, tone: "success", size: 72 }))),
      part("Live", "", box("max-w-lg gap-4", {}, k.slider({ label: "Live", ...hold("live", 0.4), step: 0.01 }), k.bar({ value: hold("live", 0.4).value, size: "lg" }), k.dial({ value: hold("live", 0.4).value, size: 72 }))),
      part("Loading", `skeleton("h-4 w-1/2")`, box("max-w-sm gap-3", {}, box("flex gap-3 items-center", {}, k.skeleton("size-10"), box("flex-1 gap-2", {}, k.skeleton("h-4 w-1/2"), k.skeleton("h-4"))), k.skeleton("h-16"))),
    ],
    Slots: () => {
      const states = [["Empty", { empty: "pistol" }], ["Filled", { thing: "revolver", kind: "weapon" }], ["Hover", { thing: "revolver", kind: "weapon", force: "hover" }], ["Focus", { thing: "revolver", kind: "weapon", force: "focus" }], ["Chosen", { thing: "revolver", kind: "weapon", on: true }], ["Worn", { thing: "revolver", kind: "weapon", worn: true }], ["Allowed", { thing: "revolver", kind: "weapon", state: "allowed" }], ["Allowed", { empty: "pistol", state: "allowed" }], ["Under it", { empty: "pistol", state: "allowed", over: true }], ["Invalid", { thing: "vest", kind: "armour", state: "invalid" }], ["Invalid", { empty: "cuirass", state: "invalid" }], ["Disabled", { thing: "revolver", kind: "weapon", disabled: true }], ["Locked", { state: "locked" }], ["New", { thing: "revolver", kind: "weapon", fresh: true }], ["Moving", { thing: "revolver", kind: "weapon", lifted: true }]];
      return [
        part("States", `slot({ thing: "revolver", kind: "weapon", state: "allowed" })`, box("grid grid-cols-[fill_88] gap-x-3 gap-y-5", {}, states.map(([n, p], i) => box("gap-2 items-center", { key: i }, k.slot({ size: "lg", label: n, onPress() {}, ...p }), text(n, "text-sm text-dim"))))),
        part("Empty", `slot({ empty: "helmet", kind: "armour" })`, box("flex flex-wrap gap-3", {}, [["weapon", "gun pistol blade lantern"], ["armour", "helmet cuirass bracers greaves"], ["clothing", "hat pendant gown belt glove trousers boot ring"], ["use", "pocket"]].flatMap(([kind, names]) => names.split(" ").map((n) => k.slot({ key: n, size: "lg", kind, empty: n, label: n, onPress() {} }))))),
        part("Marks", `slot({ count: 3, wear: 0.6, hint: "1", cool: 0.4 })`, box("flex flex-wrap gap-x-6 gap-y-5", {}, [["Count", { thing: "bandage", kind: "use", count: 3 }], ["Wear", { thing: "greaves", kind: "armour", wear: 0.8 }], ["Worn out", { thing: "greaves", kind: "armour", wear: 0.15 }], ["Key", { thing: "vial", kind: "use", hint: "1" }], ["Waiting", { thing: "vialcups", kind: "use", cool: 0.65 }], ["All", { thing: "vial", kind: "use", hint: "2", count: 12, wear: 0.4 }]].map(([n, p]) => box("gap-2 items-center", { key: n }, k.slot({ size: "lg", ...p }), text(n, "text-sm text-dim"))))),
        part("Sizes", `slot({ size: "xl" })`, box("flex flex-wrap items-end gap-4", {}, ["sm", "md", "lg", "xl"].map((size) => box("gap-2 items-center", { key: size }, k.slot({ size, thing: "lamp", kind: "use" }), text(`${size} ${THEME.slot[size]}`, "text-sm text-dim"))))),
        part("Kinds", `slot({ kind: "clothing" })`, box("flex flex-wrap gap-4", {}, [["weapon", "baton"], ["armour", "cap"], ["clothing", "black" in THINGS ? "black" : "dress"], ["use", "bread"], ["paper", "key"]].map(([kind, what]) => k.slot({ key: kind, size: "lg", kind, thing: THINGS[what] ? what : "locket" })))),
        part("Drag", `slot({ place, drag: carry({ id, thing, drop }) })`, dragging()),
        part("Item card", `itemcard({ name, type, kind, rows: [{ label, value, diff }] })`, box("flex flex-wrap gap-4 items-start", {}, card("drumgun"), card("vest"), card("cloche"))),
      ];
    },
    Lists: () => [
      part("Rows", `row({ label, detail, icon, onPress })`, box("max-w-md", {}, k.row({ label: "Continue", size: "lg", onPress() {} }), k.row({ label: "Directory", icon: "pin", detail: "G", onPress() {} }), k.row({ label: "Movements", icon: "route", iconEnd: "right", onPress() {} }), k.row({ label: "Chosen", icon: "check", on: true, onPress() {} }), k.row({ label: "Focus", icon: "star", force: "focus", onPress() {} }), k.row({ label: "Disabled", icon: "ban", disabled: true, onPress() {} }), k.row({ label: "Discard", icon: "trash", tone: "error", onPress() {} }))),
      part("Settings", `row({ label, end: slider({ … }) })`, box("max-w-md", {}, k.row({ label: "Vibration", role: "switch", on: S.ls1 ?? true, end: k.knob(), cls: "on:text-fg", onPress: () => (S.ls1 = !(S.ls1 ?? true)) }), k.row({ label: "Fog", end: k.segmented({ name: "Fog row", size: "sm", options: ["Off", "Light", "Full"], ...hold("ls2", "Full") }) }), k.row({ label: "Quality", end: k.stepper({ name: "Quality row", options: ["Low", "Medium", "High"], ...hold("ls3", "High") }) }))),
      part("Accordion", `fold({ label, open: true }, …)`, box("max-w-md", {}, [["Weapons", "Damage, speed, range"], ["Armour", "Blades, blows, burns"], ["Clothing", "Front, tact, manner"]].map(([label, t], i) => k.fold({ key: label, label, open: !i }, text(t))))),
      part("Breadcrumbs", `crumbs([{ label, onPress }, { label }])`, k.crumbs([{ label: "Lowtown" }, { label: "Settings" }, { label: "Graphics" }])),
      part("Lines", `rule("Or")`, box("max-w-md gap-4", {}, k.rule(), k.rule("Or"), box("flex gap-3 h-6 items-stretch", {}, text("Quay"), k.rule(null, true), text("Gallery"), k.rule(null, true), text("Terraces")))),
    ],
    Cards: () => [
      part("Card", `card({ title, action, foot }, …)`, box("grid grid-cols-[fill_260] gap-4 items-start", {}, k.card({ title: "Defence", action: k.badge({ label: "79", tone: "brass" }) }, ...[["Blades", 44], ["Blows", 32], ["Burns", 13]].map(([label, value]) => k.stat({ key: label, label, value, children: k.bar({ value, max: 60 }) }))), k.card({ title: "Boot dirk", foot: [k.button({ label: "Compare", size: "sm", variant: "ghost" }), k.button({ label: "Equip", size: "sm", variant: "solid" })] }, box("items-center", {}, k.slot({ size: "xl", thing: "drumgun", kind: "weapon" }))))),
      part("Choosable", `card({ onPress, on })`, box("grid grid-cols-[fill_140] gap-4", {}, [["Street", "workcoat"], ["Evening", "evening"], ["Work", "frock"]].map(([label, what]) => k.card({ key: label, title: label, on: hold("cc", "Evening").value === label, onPress: () => (S.cc = label) }, box("items-center", {}, k.thing(what, 72)))))),
    ],
    Table: () => {
      const sort = (S.sort ||= { key: "name", down: false });
      const rows = [["Service revolver", "Pistol", 46, 78], ["Drum gun", "Long gun", 34, 90], ["Watch baton", "Club", 54, 58], ["Pipefitter's spanner", "Club", 68, 36], ["Boat hook", "Pole", 60, 32]].map(([name, type, damage, speed]) => ({ id: name, name, type, damage, speed })).sort((a, b) => (a[sort.key] > b[sort.key] ? 1 : -1) * (sort.down ? -1 : 1));
      return [part("Table", `table({ columns: [{ key, label, end }], rows, sort, onSort, chosen, onChoose })`, box("max-w-xl", {}, k.table({ columns: [{ key: "name", label: "Name", width: "2fr" }, { key: "type", label: "Kind" }, { key: "damage", label: "Damage", end: true }, { key: "speed", label: "Speed", end: true }], rows, sort, onSort: (s) => (S.sort = s), chosen: S.row, onChoose: (id) => (S.row = id) })))];
    },
    Controls: () => [
      part("Keys", `key("Shift")`, line(["W", "A", "S", "D", "Shift", "Space", "Esc", "←", "↑", "→", "↓", "F1"].map((n) => box("", { key: n }, k.key(n))))),
      ...["xbox", "sony"].map((f) => part(f === "xbox" ? "Xbox" : "PlayStation", `pad(0, "${f}", "A")`, line((f === "xbox" ? ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "View", "Menu", "L3", "R3", "", "", "", ""] : ["", "", "", "", "L1", "R1", "L2", "R2", "Create", "Options", "L3", "R3", "", "", "", ""]).map((n, i) => box("", { key: i }, k.pad(i, f, n)))), box("overflow-x-auto", {}, k.gamepad({ family: f, chosen: () => 0 })))),
      part("Mouse", `mouse("left")`, line(k.mouse("left"), k.mouse("right"), k.mouse("wheel"))),
      part("Prompt", `prompt({ cap: key("E"), label, note })`, line(k.prompt({ cap: k.key("E"), label: "Board the tram", note: "12 s" }), k.prompt({ cap: k.pad(2, "xbox", "X"), label: "Lift to the Gallery" }))),
      part("Wheel", `wheel({ options: [{ value, label, icon, on, disabled }], at, onPick })`, k.wheel({ at: 1, options: [["20", "Automatic", "rounds"], ["stock", "Open stock", "stock"], ["look", "Inspect", "eye"], ["away", "Put away", "close"], ["1", "Single", "round"]].map(([value, label, icon]) => ({ value, label, icon, on: hold("wheel", "20").value === value, disabled: value === "look" })), onPick: (v) => (S.wheel = v) })),
    ],
  };
  const GROUPS = { Foundations: ["Colour", "Type", "Spacing", "Radius", "Depth", "Motion", "Layout", "Icons"], Controls: ["Buttons", "Inputs", "Select", "Autocomplete", "Menus", "Choices", "Slider", "Tabs"], Display: ["Slots", "Lists", "Cards", "Table", "Progress", "Dialogs", "Feedback", "Controls"] };

  // ------------------------------------------------------------- parts of pages
  const ITEMS = {
    revolver: ["Service revolver", "Pistol, one hand", "weapon", [["Damage", 46], ["Speed", 78], ["Range", 22]]],
    drumgun: ["Drum gun", "Long gun, both hands", "weapon", [["Damage", 34, -12], ["Speed", 90, 12], ["Range", 14, -8]]],
    vest: ["Plated vest", "Body", "armour", [["Blades", 30, 16], ["Blows", 22, 2], ["Burns", 8, 2]]],
    cap: ["Steel cap", "Head", "armour", [["Blades", 12]]],
    cloche: ["Cloche hat", "Hat", "clothing", [["Front", 1], ["Manner", 1, 1]]],
    vial: ["Draught of Swords", "To use", "use", []],
  };
  const card = (id) => k.itemcard({ name: ITEMS[id][0], type: ITEMS[id][1], kind: ITEMS[id][2], rows: ITEMS[id][3].map(([label, value, diff]) => ({ label, value, diff })) });
  const PLACES = { hand: ["Hand", "weapon", "pistol"], head: ["Head", "armour", "helmet"], body: ["Body", "armour", "cuirass"], hat: ["Hat", "clothing", "hat"], pocket: ["Pocket", "use", "pocket"] };
  function dragging() {
    const held = (S.held ||= { hand: "revolver", 0: "drumgun", 1: "vest", 2: "cap", 3: "cloche", 4: "vial" }), moving = k.carried?.id;
    const fits = (id, place) => !(place in PLACES) || PLACES[place][1] === ITEMS[id][2];
    const at = (id) => Object.keys(held).find((p) => held[p] === id);
    function drop(to, { id }) {
      const from = at(id), other = held[to];
      if (to === null || to === from) return;
      if (!fits(id, to) || (other && !fits(other, from))) return k.toast({ tone: "error", title: "Does not fit" });
      held[to] = id;
      if (other) held[from] = other;
      else delete held[from];
    }
    const one = (place, extra = {}) => {
      const id = held[place], it = id && ITEMS[id];
      return k.slot({
        key: place, place, size: "lg", thing: id, kind: it?.[2] || PLACES[place]?.[1], label: it?.[0] || PLACES[place]?.[0] || "Empty", focus: true, lifted: moving && id === moving, over: k.carried?.over === place, tip: it && !moving ? () => card(id) : undefined,
        state: moving && id !== moving ? (fits(moving, place) ? (place in PLACES || k.carried.over === place ? "allowed" : undefined) : "invalid") : undefined, drag: id ? k.carry({ id, thing: id, kind: it[2], size: "lg", drop }) : undefined, ...extra,
      });
    };
    return box("flex flex-wrap gap-8", {}, box("flex flex-wrap gap-4", {}, Object.entries(PLACES).map(([p, [name, , empty]]) => box("gap-2 items-center", { key: p }, one(p, { empty }), text(name, "text-sm text-dim")))), box("grid grid-cols-[76_76_76_76] gap-1.5", {}, Array.from({ length: 8 }, (_, i) => one(String(i)))));
  }
  /** An icon on its grid, large, with the live area and the middle marked. */
  const keyline = (name, grid, empty) =>
    box("size-[192] shrink-0", { key: name, draw(P, x, y, w, h, look) {
      const live = grid === 24 ? 2 : 4, u = w / grid, thin = look.paint("info-2/45"), strong = look.paint("info-3/90");
      P.box(x, y, w, h, look.paint("ink-1"));
      for (let i = 0; i <= grid; i += grid / 24) {
        P.box(x + i * u, y, 1, h, thin);
        P.box(x, y + i * u, w, 1, thin);
      }
      if (grid === 24) P.glyph(name, x, y, w, look.paint("bone-3"));
      else if (empty) P.mark(name, x, y, w, look.paint("bone-3"));
      else P.thing(name, x, y, w);
      P.box(x + live * u, y + live * u, w - 2 * live * u, h - 2 * live * u, null, { edge: 1.5, line: strong });
      P.box(x + w / 2, y, 1, h, look.paint("red-3/90"));
      P.box(x, y + h / 2, w, 1, look.paint("red-3/90"));
      P.box(x + live * u, y + live * u, w - 2 * live * u, h - 2 * live * u, null, { edge: 1, r: w / 2, line: strong });
    } });

  // ------------------------------------------------------------- the frame around it
  function go(name) {
    page = name;
    nav = false;
    if (alone) history.replaceState(null, "", "#" + encodeURIComponent(name));
    S.goto = true;
  }
  const links = () => Object.entries(GROUPS).map(([group, names]) => [box("px-3 pt-5 pb-2", { key: group }, k.heading(group)), names.map((n) => k.row({ key: group + n, label: n === "Controls" ? "Keys and buttons" : n, on: n === page, onPress: () => go(n) }))]);
  /** The whole guide. With `close` it lies over something else and can be left. */
  const view = (close) => {
    const wide = style.screen >= 2, name = page in PAGES ? page : "Colour";
    return box("absolute inset-0 flex bg-page", { scope: "quiet", solid: true, onBack: close },
      wide && box("w-[248] shrink-0 border-r overflow-y-auto", {}, box("px-4 pb-7", {}, box("px-3 pt-7 pb-1", {}, k.title("Lowtown")), links())),
      box("flex-1 min-w-0", {},
        box("flex items-center gap-3 px-4 md:px-10 h-[72] border-b shrink-0", {}, !wide && k.button({ icon: "menu", name: "Pages", variant: "ghost", onPress: () => (nav = true) }), k.title(name === "Controls" ? "Keys and buttons" : name, "flex-1 text-xl md:text-2xl"), k.toggle({ label: "Code", on: code, onChange: (v) => (code = v) }), close && k.button({ icon: "close", name: "Close the guide", variant: "ghost", onPress: close })),
        box("flex-1 overflow-y-auto", { key: "page " + name }, box("px-4 md:px-10 pb-16 max-w-[1080] w-full", {}, PAGES[name]()))),
      !wide && k.drawer({ open: nav, title: "Lowtown", width: "w-[320]", onClose: () => (nav = false) }, links()),
      k.toasts(), !close && k.carrying());
  };

  // ------------------------------------------------------------- start
  window.guide = { view, pages: Object.keys(PAGES), go: (n) => (go(n), ui.update()), S };
  if (!alone) return;
  ui.show(() => box("size-full", {}, view()));
  const canvas = document.querySelector("canvas"),
    gl = canvas.getContext("webgl2", { antialias: false, alpha: false, depth: false });
  type.load(window.fontAddress || ((w) => `../fonts/lowtown-${w}.woff2`)).then(() => {
    ui.start(canvas, gl);
    ui.touch = matchMedia("(pointer: coarse)").matches;
    addEventListener("keydown", (e) => {
      const used = ui.key(e);
      if (used && used !== "typing") e.preventDefault();
    });
    addEventListener("hashchange", () => ((page = decodeURIComponent(location.hash.slice(1)) || "Colour"), ui.update()));
    requestAnimationFrame(function frame(t) {
      requestAnimationFrame(frame);
      fitCanvas(canvas);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      ui.frame(t);
    });
    guide.ready = true;
  });
})();
