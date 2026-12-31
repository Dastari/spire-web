// Styles and layout for the canvas. Classes carry the names Tailwind gave them
// and mean the same, only the values come from theme.js. A box without a class
// stacks its children, "flex" puts them in a row, "grid" in columns.
const STATES = { hover: 1, focus: 2, active: 4, on: 8, off: 16 };
const style = (() => {
  const { space, radius, text, leading, tracking, weight, shadow, time, width, screens, tones } = THEME;
  const sizes = { ...space };
  for (const n of ["control", "slot", "icon"]) for (const [k, v] of Object.entries(THEME[n])) sizes[`${n}-${k}`] = v;
  const SIDES = { "": "TRBL", t: "T", r: "R", b: "B", l: "L", x: "LR", y: "TB" },
    ROUND = { "": [0, 1, 2, 3], t: [0, 1], r: [1, 2], b: [2, 3], l: [3, 0] },
    ALIGN = ["start", "center", "end", "stretch", "baseline", "between", "around"];
  const own = (v) => /^\[(.*)\]$/.exec(v)?.[1];
  /** A step of the scale, a part of the parent or "[any pixels]". */
  function size(v, sign = 1) {
    const o = own(v);
    if (o !== undefined) return o.endsWith("%") ? { part: parseFloat(o) / 100 } : sign * parseFloat(o);
    if (v === "full") return { part: 1 };
    if (/^\d+\/\d+$/.test(v)) return { part: v.split("/").reduce((a, b) => a / b) };
    const s = sizes[v] ?? width[v];
    return s === undefined ? undefined : sign * s;
  }
  const colour = (v) => (own(v)?.startsWith("#") ? own(v) : /^tone-/.test(v) || v.split("/")[0] in THEME.color ? v : undefined),
    step = (table) => (v) => table[v] ?? (own(v) === undefined ? undefined : parseFloat(own(v))),
    one = (name, read) => (v, sign) => { const x = read(v, sign); return x === undefined ? undefined : { [name]: x }; },
    each = (names, read) => (v, sign) => { const x = read(v, sign); return x === undefined ? undefined : Object.fromEntries(names.map((n) => [n, x])); },
    align = (v) => (ALIGN.includes(v) ? v : undefined),
    spacing = (v, sign) => (v === "auto" ? "auto" : size(v, sign));
  // Whole names.
  const PLAIN = {
    block: { dir: "col", grid: false }, flex: { dir: "row", grid: false }, "flex-row": { dir: "row" }, "flex-col": { dir: "col" }, grid: { grid: true }, hidden: { gone: true }, visible: { gone: false },
    "flex-wrap": { wrap: true }, "flex-1": { grow: 1, basis: 0 }, "flex-auto": { grow: 1 }, "flex-none": { grow: 0, shrink: 0 },
    grow: { grow: 1 }, shrink: { shrink: 1 }, absolute: { out: true },
    "overflow-hidden": { clip: true }, "overflow-y-auto": { clip: true, scroll: "y" }, "overflow-x-auto": { clip: true, scroll: "x" },
    "aspect-square": { ratio: 1 }, "w-fit": { fit: true }, uppercase: { upper: true }, truncate: { cut: true, nowrap: true }, nowrap: { nowrap: true }, tabular: { tabular: true },
    "text-shadow": { soft: true }, "text-left": { align: "start" }, "text-center": { align: "center" }, "text-right": { align: "end" },
    border: { edge: 1 }, "col-span-full": { span: 99 },
  };
  // Names with a value: "gap-2", "bg-ink-3", "w-[240]".
  const KEYS = {
    gap: each(["gapX", "gapY"], size), "gap-x": one("gapX", size), "gap-y": one("gapY", size),
    w: one("w", size), h: one("h", size), size: each(["w", "h"], size), basis: one("basis", size),
    "min-w": one("minW", size), "max-w": one("maxW", size), "min-h": one("minH", size), "max-h": one("maxH", size),
    grow: one("grow", Number), shrink: one("shrink", Number), order: one("order", Number), "col-span": one("span", Number),
    items: one("items", align), self: one("self", align), justify: one("justify", align),
    top: one("top", size), right: one("right", size), bottom: one("bottom", size), left: one("left", size),
    inset: each(["top", "right", "bottom", "left"], size), "inset-x": each(["left", "right"], size), "inset-y": each(["top", "bottom"], size),
    aspect: one("ratio", (v) => own(v).split("/").reduce((a, b) => a / b)),
    // "3" for equal columns, "[auto_1fr_80]" for a list, "[fill_160]" for as many as fit.
    "grid-cols"(v) {
      const o = own(v) ?? Array(+v).fill("1fr").join("_");
      if (o.startsWith("fill")) return { grid: true, cols: { fitting: parseFloat(o.slice(5)) } };
      return { grid: true, cols: o.split("_").map((c) => (c === "auto" ? { auto: 1 } : c.endsWith("fr") ? { fr: parseFloat(c) } : { px: parseFloat(c) })) };
    },
    bg: one("bg", colour), from: one("from", colour), to: one("to", colour), glow: one("glow", colour), angle: one("angle", (v) => (v * Math.PI) / 180),
    border: (v) => (colour(v) ? { line: colour(v) } : SIDES[v] ? { sides: Object.fromEntries([...SIDES[v]].map((e) => [e, 1])) } : /[\d.]/.test(v) ? { edge: +(own(v) ?? v) } : undefined),
    shadow: one("shadow", (v) => (v === "none" ? null : shadow[v])), opacity: one("opacity", (v) => v / 100),
    scale: one("scale", (v) => v / 100), "move-x": one("moveX", size), "move-y": one("moveY", size),
    text: (v) => (colour(v) ? { color: colour(v) } : one("size", step(text))(v)),
    font: one("weight", step(weight)), leading: one("leading", step(leading)), tracking: one("tracking", step(tracking)),
    tone: one("tone", (v) => (v in tones ? v : undefined)), cursor: one("cursor", String), duration: one("time", step(time)),
    enter: one("enter", String), ring: one("ring", String),
  };
  for (const [e, sides] of Object.entries(SIDES)) {
    KEYS["p" + e] = each([...sides].map((s) => "p" + s), size);
    KEYS["m" + e] = each([...sides].map((s) => "m" + s), spacing);
    if (e) KEYS["border-" + e] = (v) => ({ sides: Object.fromEntries([...sides].map((s) => [s, +v])) });
  }
  for (const [e, corners] of Object.entries(ROUND))
    KEYS["rounded" + (e && "-" + e)] = (v) => {
      const r = step(radius)(v);
      return r === undefined ? undefined : { round: [0, 1, 2, 3].map((i) => (corners.includes(i) ? r : null)) };
    };
  function bad(name) {
    throw Error("No such class: " + name);
  }
  function rule(name) {
    if (name in PLAIN) return PLAIN[name];
    const sign = name[0] === "-" ? -1 : 1,
      body = sign < 0 ? name.slice(1) : name,
      open = body.indexOf("[");
    // The longest key that takes the rest as its value wins.
    for (let i = open < 0 ? body.lastIndexOf("-") : open - 1; i > 0; i = body.lastIndexOf("-", i - 1)) {
      const set = KEYS[body.slice(0, i)]?.(body.slice(i + 1), sign);
      if (set) return set;
    }
    return bad(name);
  }
  // Which rule wins: the plain one, wider screens, then states.
  const RANK = { sm: 1, md: 2, lg: 3, touch: 4, hover: 5, on: 6, focus: 7, active: 8, off: 9 };
  const sheets = new Map();
  function parse(cls) {
    let list = sheets.get(cls);
    if (list) return list;
    list = cls.split(/\s+/).filter(Boolean).map((whole) => {
      const parts = whole.split(/:(?![^[]*\])/),
        name = parts.pop();
      let mask = 0, wide = 0, touch = false, rank = 0;
      for (const v of parts) {
        if (!(v in RANK)) bad(whole);
        rank += RANK[v];
        if (v in STATES) mask |= STATES[v];
        else if (v === "touch") touch = true;
        else wide = screens[v];
      }
      return { mask, wide, touch, rank, set: rule(name) };
    }).sort((a, b) => a.rank - b.rank);
    list.cache = new Map();
    list.states = list.reduce((m, r) => m | r.mask, 0);
    sheets.set(cls, list);
    return list;
  }
  const merge = (s, set) => {
    for (const k in set)
      if (k === "round") s.round = set.round.map((r, i) => r ?? s.round?.[i] ?? 0);
      else if (k === "sides") s.sides = { ...s.sides, ...set.sides };
      else s[k] = set[k];
    return s;
  };
  return {
    screen: 0, // 0 to 3: below sm, sm, md, lg
    touch: false,
    /** Which states a class list listens to. */
    states: (cls) => parse(cls).states,
    of(cls, mask) {
      const list = parse(cls),
        key = (mask & list.states) * 8 + this.screen * 2 + +this.touch;
      let s = list.cache.get(key);
      if (s) return s;
      s = {};
      const wide = [0, ...Object.values(screens)][this.screen];
      for (const r of list) if ((r.mask & mask) === r.mask && r.wide <= wide && (!r.touch || this.touch)) merge(s, r.set);
      list.cache.set(key, s);
      return s;
    },
    fit(w) {
      this.screen = Object.values(screens).filter((s) => w >= s).length;
    },
  };
})();

// ------------------------------------------------------------------- layout
// Works on nodes that carry `s` (their style), `t` (inherited text style) and
// `kids`. Leaves x, y (inside the parent), w and h on each of them.
const flow = (() => {
  const { min, max } = Math;
  const dim = (v, base) => (typeof v === "number" ? v : v && base !== undefined && base !== null ? v.part * base : undefined);
  const num = (v) => (typeof v === "number" ? v : 0);
  const insideX = (s) => num(s.pL) + num(s.pR), insideY = (s) => num(s.pT) + num(s.pB);
  const aroundX = (s) => num(s.mL) + num(s.mR), aroundY = (s) => num(s.mT) + num(s.mB);
  const limit = (v, lo, hi) => max(lo ?? 0, min(hi ?? Infinity, v));
  const boundW = (s, v, base) => limit(v, dim(s.minW, base), dim(s.maxW, base));
  const boundH = (s, v, base) => limit(v, dim(s.minH, base), dim(s.maxH, base));
  const inFlow = (n) => n.kids.filter((k) => !k.s.out && !k.s.gone);

  // ------------------------------------------------------------- text
  function words(n) {
    if (n.run) return n.run;
    const t = n.t,
      str = t.upper ? n.str.toUpperCase() : n.str;
    return (n.run = type.run(str, t.weight, t.tabular));
  }
  function reach(n, from, to) {
    const r = words(n), t = n.t;
    let w = 0;
    for (let i = from; i < to; i++) w += r.adv[i] + t.tracking;
    return max(0, w - (to > from ? t.tracking : 0)) * t.size;
  }
  function longest(n) {
    const c = words(n).chars;
    let best = 0, from = 0;
    for (let i = 0; i <= c.length; i++)
      if (i === c.length || c[i] === " " || c[i] === "\n") {
        best = max(best, reach(n, from, i));
        from = i + 1;
      }
    return best;
  }
  function naturalText(n) {
    const c = words(n).chars;
    let best = 0, from = 0;
    for (let i = 0; i <= c.length; i++)
      if (i === c.length || c[i] === "\n") {
        best = max(best, reach(n, from, i));
        from = i + 1;
      }
    return best;
  }
  /** Break a text into lines: [from, to, width]. */
  function lines(n, w) {
    const { chars, adv } = words(n), t = n.t, out = [], room = w + 0.05;
    if (n.s.cut) {
      if (naturalText(n) <= room) return [[0, chars.length, reach(n, 0, chars.length)]];
      const dots = type.run("…", t.weight).adv[0] * t.size;
      let i = 0, at = 0;
      while (i < chars.length && at + adv[i] * t.size + dots <= room) at += (adv[i++] + t.tracking) * t.size;
      while (i && chars[i - 1] === " ") i--;
      return [[0, i, reach(n, 0, i), true]];
    }
    let from = 0, at = 0, gap = -1;
    for (let i = 0; i < chars.length; i++) {
      if (chars[i] === "\n") {
        out.push([from, i, reach(n, from, i)]);
        from = i + 1; at = 0; gap = -1;
        continue;
      }
      if (chars[i] === " ") gap = i;
      at += adv[i] * t.size;
      if (at > room && !n.s.nowrap && chars[i] !== " " && i > from) {
        // Break at the last gap, or inside a word that fits nowhere.
        const cut = gap >= from ? gap : i;
        out.push([from, cut, reach(n, from, cut)]);
        from = gap >= from ? cut + 1 : cut;
        gap = -1;
        at = 0;
        for (let j = from; j <= i; j++) at += (adv[j] + (j < i ? t.tracking : 0)) * t.size;
      }
      at += t.tracking * t.size;
    }
    out.push([from, chars.length, reach(n, from, chars.length)]);
    return out;
  }

  // ------------------------------------------------------------- widths
  /** How wide it would like to be. */
  function natural(n) {
    if (n.nat !== undefined) return n.nat;
    const { s } = n;
    let w;
    if (typeof s.w === "number") w = s.w;
    else if (n.str !== undefined) w = Math.ceil(naturalText(n) * 8) / 8;
    else {
      const kids = inFlow(n), want = (k) => natural(k) + aroundX(k.s);
      if (s.ratio && typeof s.h === "number") w = s.h * s.ratio - insideX(s);
      else if (s.grid) {
        const gap = num(s.gapX);
        if (s.cols?.fitting) w = kids.length * (s.cols.fitting + gap) - gap;
        else {
          const tracks = columns(n, kids);
          const each = tracks.map((c, i) => c.px ?? max(0, ...kids.filter((k) => k.col === i && k.span === 1).map(want)));
          const share = max(0, ...tracks.map((c, i) => (c.fr ? each[i] / c.fr : 0)));
          w = tracks.reduce((a, c, i) => a + (c.fr ? share * c.fr : each[i]), gap * (tracks.length - 1));
        }
      } else if (s.dir === "row") w = kids.reduce((a, k) => a + want(k), num(s.gapX) * max(0, kids.length - 1));
      else w = max(0, ...kids.map(want));
      w += insideX(s);
    }
    return (n.nat = boundW(s, w));
  }
  /** How narrow it can get before something spills. */
  function least(n) {
    if (n.low !== undefined) return n.low;
    const { s } = n;
    let w;
    if (typeof s.minW === "number") w = s.minW;
    else if (typeof s.w === "number") w = s.shrink ? 0 : s.w;
    else if (n.str !== undefined) w = s.cut ? 0 : s.nowrap ? natural(n) : longest(n);
    else if (s.clip && s.scroll !== "y") w = 0;
    else {
      const kids = inFlow(n), want = (k) => (k.s.shrink === 0 ? natural(k) : least(k)) + aroundX(k.s);
      if (s.grid) w = s.cols?.fitting ? 0 : columns(n, kids).reduce((a, c, i) => a + (c.px ?? max(0, ...kids.filter((k) => k.col === i && k.span === 1).map(want))), num(s.gapX) * (s.cols.length - 1));
      else if (s.dir === "row" && !s.wrap) w = kids.reduce((a, k) => a + want(k), num(s.gapX) * max(0, kids.length - 1));
      else w = max(0, ...kids.map(want));
      w += insideX(s);
    }
    return (n.low = min(w, dim(s.maxW) ?? Infinity));
  }
  function columns(n, kids, count) {
    const tracks = Array.isArray(n.s.cols) ? n.s.cols : Array.from({ length: count || 1 }, () => ({ fr: 1 }));
    let col = 0, row = 0;
    for (const k of kids) {
      const span = min(k.s.span || 1, tracks.length);
      if (col + span > tracks.length) (col = 0), row++;
      Object.assign(k, { col, row, span });
      col += span;
    }
    return tracks;
  }
  /** Share out room as flexbox does, freezing whatever meets its limits. */
  function share(items, room) {
    const growing = items.reduce((a, i) => a + i.basis, 0) < room;
    for (const i of items) i.size = i.basis;
    let live = items.filter((i) => (growing ? i.grow > 0 : i.shrink > 0));
    while (live.length) {
      const taken = items.reduce((a, i) => a + (live.includes(i) ? i.basis : i.size), 0),
        weight = (i) => (growing ? i.grow : i.shrink * max(i.basis, 0.01)),
        total = live.reduce((a, i) => a + weight(i), 0);
      let over = 0;
      for (const i of live) {
        i.raw = i.basis + ((room - taken) * weight(i)) / total;
        i.size = limit(i.raw, i.min, i.max);
        over += i.size - i.raw;
      }
      const stuck = live.filter((i) => (over > 0 ? i.size > i.raw : over < 0 ? i.size < i.raw : i.size !== i.raw));
      if (!stuck.length) break;
      live = live.filter((i) => !stuck.includes(i));
    }
  }
  /** Offsets along a line for `justify`. Automatic margins take the rest first. */
  function spread(s, items, rest, gap, sides) {
    const autos = items.reduce((a, i) => a + (i.k.s[sides[0]] === "auto") + (i.k.s[sides[1]] === "auto"), 0),
      each = autos && rest > 0 ? rest / autos : 0;
    if (each) rest = 0;
    rest = max(0, rest);
    const how = s.justify, n = items.length;
    let at = how === "center" ? rest / 2 : how === "end" ? rest : how === "around" ? rest / n / 2 : 0;
    const step = gap + (how === "between" && n > 1 ? rest / (n - 1) : how === "around" ? rest / n : 0);
    for (const i of items) {
      at += i.k.s[sides[0]] === "auto" ? each : num(i.k.s[sides[0]]);
      i.at = at;
      at += i.size + (i.k.s[sides[1]] === "auto" ? each : num(i.k.s[sides[1]])) + step;
    }
  }
  /** Where the first line of text stands. */
  function base(n) {
    if (n.str !== undefined) return (n.t.leading * n.t.size + type.cap(n.t.weight) * n.t.size) / 2;
    const k = inFlow(n)[0];
    return k ? k.y + base(k) : n.h;
  }

  // ------------------------------------------------------------- placing
  /** Give a node its width, and its height when that is settled. */
  function lay(n, w, h = null) {
    if (n.laidW === w && n.laidH === h) return n.h;
    if (!Number.isFinite(w)) throw Error("No width for: " + (n.cls || n.str));
    n.laidW = w;
    n.laidH = h;
    const { s } = n;
    n.w = w;
    if (n.str !== undefined) {
      n.lines = lines(n, w);
      return (n.h = h ?? n.lines.length * n.t.leading * n.t.size);
    }
    if (h === null && s.ratio) h = w / s.ratio;
    const kids = inFlow(n), iw = max(0, w - insideX(s)), ih = h === null ? null : max(0, h - insideY(s));
    if (s.order || kids.some((k) => k.s.order)) kids.sort((a, b) => (a.s.order || 0) - (b.s.order || 0));
    const used = s.grid ? layGrid(n, kids, iw, ih) : s.dir === "row" ? layRow(n, kids, iw, ih) : layColumn(n, kids, iw, ih);
    n.inner = used + insideY(s);
    n.h = h ?? boundH(s, n.inner);
    // Bounded by a limit: once more, so that what is inside can scroll or fill.
    if (h === null && Math.abs(n.h - n.inner) > 0.01 && kids.length) {
      const height = n.h;
      lay(n, w, height);
      n.laidH = null;
    }
    for (const k of n.kids) if (k.s.out && !k.s.gone) layOut(k, w, n.h);
    return n.h;
  }
  function layOut(k, w, h) {
    const { s } = k, edge = (v, b) => dim(v, b);
    const l = edge(s.left, w), r = edge(s.right, w), t = edge(s.top, h), b = edge(s.bottom, h);
    let kw = dim(s.w, w) ?? (l !== undefined && r !== undefined ? w - l - r : undefined),
      kh = dim(s.h, h) ?? (t !== undefined && b !== undefined ? h - t - b : null);
    if (kw === undefined) kw = s.ratio && kh !== null ? kh * s.ratio : min(natural(k), max(w, natural(k) < 400 ? natural(k) : w));
    lay(k, boundW(s, kw, w), kh === null ? null : boundH(s, kh, h));
    k.x = (l ?? (r !== undefined ? w - r - k.w : 0)) + num(s.mL);
    k.y = (t ?? (b !== undefined ? h - b - k.h : 0)) + num(s.mT);
  }
  function layRow(n, kids, iw, ih) {
    const { s } = n, gap = num(s.gapX);
    const items = kids.map((k) => {
      const c = k.s, fixed = dim(c.w, iw);
      let basis = dim(c.basis, iw) ?? fixed ?? (c.ratio && (dim(c.h, ih) ?? null) !== null ? dim(c.h, ih) * c.ratio : natural(k));
      basis = boundW(c, basis, iw);
      return { k, basis, grow: c.grow || 0, shrink: c.shrink ?? 1, min: dim(c.minW, iw) ?? (c.shrink === 0 ? basis : min(least(k), basis || Infinity)), max: dim(c.maxW, iw) ?? Infinity };
    });
    const rows = [[]];
    let taken = 0;
    for (const i of items) {
      const need = i.basis + aroundX(i.k.s);
      if (s.wrap && rows.at(-1).length && taken + gap + need > iw + 0.05) rows.push([]), (taken = 0);
      taken += (rows.at(-1).length ? gap : 0) + need;
      rows.at(-1).push(i);
    }
    let y = num(s.pT);
    rows.forEach((row, r) => {
      const room = iw - gap * (row.length - 1) - row.reduce((a, i) => a + aroundX(i.k.s), 0);
      share(row, room);
      spread(s, row, room - row.reduce((a, i) => a + i.size, 0), gap, ["mL", "mR"]);
      let tall = 0;
      for (const i of row) {
        const c = i.k.s, kh = dim(c.h, ih);
        lay(i.k, i.size, kh === undefined ? null : boundH(c, kh, ih));
        tall = max(tall, i.k.h + aroundY(c));
      }
      const align = s.items || "stretch", lead = row.some((i) => (i.k.s.self || align) === "baseline") ? max(...row.map((i) => ((i.k.s.self || align) === "baseline" ? base(i.k) : 0))) : 0;
      if (lead) tall = max(tall, ...row.map((i) => ((i.k.s.self || align) === "baseline" ? lead - base(i.k) + i.k.h : 0)));
      const line = rows.length === 1 && ih !== null ? ih : tall;
      for (const i of row) {
        const c = i.k.s, how = c.self || align;
        if (how === "stretch" && c.h === undefined && !c.ratio && i.k.str === undefined) lay(i.k, i.size, boundH(c, line - aroundY(c), ih));
        const rest = line - i.k.h - aroundY(c);
        i.k.x = num(s.pL) + i.at;
        i.k.y = y + num(c.mT) + (c.mT === "auto" && c.mB === "auto" ? rest / 2 : c.mT === "auto" ? rest : how === "center" ? rest / 2 : how === "end" ? rest : how === "baseline" ? lead - base(i.k) : 0);
      }
      y += line + (r < rows.length - 1 ? num(s.gapY) : 0);
    });
    n.wide = max(0, ...items.map((i) => i.k.x + i.k.w + num(i.k.s.mR))) + num(s.pR);
    return y - num(s.pT);
  }
  function layColumn(n, kids, iw, ih) {
    const { s } = n, gap = num(s.gapY), align = s.items || "stretch";
    const items = kids.map((k) => {
      const c = k.s, how = c.self || (c.fit ? "start" : align), room = iw - aroundX(c);
      const auto = c.mL === "auto" || c.mR === "auto";
      let kw = dim(c.w, iw) ?? (c.ratio && dim(c.h, ih) !== undefined ? dim(c.h, ih) * c.ratio : how === "stretch" && (!auto || c.maxW !== undefined) ? room : min(natural(k), room));
      kw = boundW(c, kw, iw);
      const kh = dim(c.basis, ih) ?? dim(c.h, ih);
      const basis = boundH(c, kh ?? lay(k, kw), ih);
      const soft = c.scroll === "y" || (c.clip && c.shrink);
      return { k, kw, how, set: kh !== undefined, basis, grow: c.grow || 0, shrink: soft ? 1 : c.shrink || 0, min: dim(c.minH, ih) ?? (soft ? 0 : basis), max: dim(c.maxH, ih) ?? Infinity };
    });
    const gaps = gap * max(0, items.length - 1), margins = items.reduce((a, i) => a + aroundY(i.k.s), 0);
    if (ih !== null) share(items, ih - gaps - margins);
    else for (const i of items) i.size = i.basis;
    const sum = items.reduce((a, i) => a + i.size, gaps + margins);
    spread(s, items, ih === null ? 0 : ih - sum, gap, ["mT", "mB"]);
    for (const i of items) {
      const { k } = i, c = k.s;
      if (i.set || Math.abs(i.size - k.h) > 0.01) lay(k, i.kw, i.size);
      const rest = iw - k.w - aroundX(c);
      k.x = num(s.pL) + num(c.mL) + (c.mL === "auto" && c.mR === "auto" ? rest / 2 : c.mL === "auto" ? rest : i.how === "center" ? rest / 2 : i.how === "end" ? rest : 0);
      k.y = num(s.pT) + i.at;
    }
    return sum;
  }
  function layGrid(n, kids, iw, ih) {
    const { s } = n, gx = num(s.gapX), gy = num(s.gapY);
    const tracks = columns(n, kids, s.cols?.fitting ? max(1, Math.floor((iw + gx) / (s.cols.fitting + gx))) : 1);
    const room = iw - gx * (tracks.length - 1);
    const wide = tracks.map((c, i) => c.px ?? (c.auto ? max(0, ...kids.filter((k) => k.col === i && k.span === 1).map((k) => natural(k) + aroundX(k.s))) : 0));
    const frs = tracks.reduce((a, c) => a + (c.fr || 0), 0),
      left = room - wide.reduce((a, b) => a + b, 0);
    if (frs) tracks.forEach((c, i) => c.fr && (wide[i] = max(0, (left * c.fr) / frs)));
    else if (left < 0) tracks.forEach((c, i) => c.auto && (wide[i] = max(0, wide[i] + (left * wide[i]) / wide.reduce((a, b, j) => a + (tracks[j].auto ? b : 0), 0))));
    const starts = [];
    wide.reduce((x, w, i) => ((starts[i] = x), x + w + gx), num(s.pL));
    const rows = [];
    for (const k of kids) {
      const c = k.s, cw = wide.slice(k.col, k.col + k.span).reduce((a, b) => a + b, gx * (k.span - 1)) - aroundX(c);
      k.cell = cw;
      const how = c.self || (c.fit ? "start" : "stretch");
      const kw = boundW(c, dim(c.w, cw) ?? (how === "stretch" ? cw : min(natural(k), cw)), cw), kh = dim(c.h, ih);
      lay(k, kw, kh === undefined ? null : kh);
      rows[k.row] = max(rows[k.row] || 0, k.h + aroundY(c));
    }
    // A box taller than its rows shares the rest out among them.
    const spare = ih === null ? 0 : (ih - rows.reduce((a, b) => a + b, gy * (rows.length - 1))) / rows.length;
    if (spare > 0) rows.forEach((h, i) => (rows[i] = h + spare));
    let y = num(s.pT);
    const tops = rows.map((h) => (y += h + gy) - h - gy);
    const align = s.items || "stretch";
    for (const k of kids) {
      const c = k.s, tall = rows[k.row];
      if (align === "stretch" && !c.self && c.h === undefined && !c.ratio && k.str === undefined) lay(k, k.w, boundH(c, tall - aroundY(c), ih));
      k.x = starts[k.col] + num(c.mL) + (c.self === "center" ? (k.cell - k.w) / 2 : c.self === "end" ? k.cell - k.w : 0);
      k.y = tops[k.row] + num(c.mT) + (align === "center" || c.self === "center" ? (tall - k.h - aroundY(c)) / 2 : align === "end" ? tall - k.h - aroundY(c) : 0);
    }
    return rows.length ? y - gy - num(s.pT) : 0;
  }
  return { lay, natural, reach, base };
})();
