// The interface: a tree of boxes that is described anew whenever something
// changes, laid out by layout.js and painted by paint.js. What must outlast a
// change (focus, scrolling, movement, a component's own state) is kept by place
// in the tree. There is no page behind it, only the canvas.
//
//   ui.show(() => box("flex gap-2 p-4", button({ label: "Save", onPress })));
//
// box(classes, properties, ...children). Properties a box understands:
//   key       tells siblings apart when their order changes
//   onPress   makes it a control; also focus, disabled, on, label, role, value
//   onSteer   gets left, right, up, down first; true when it used it
//   onKey     gets every key first; true when it used it
//   onTurn    gets -1 or 1 from the shoulder buttons of a controller
//   drag      { wait, any, start, move, end }; wait: pixels before a press is a drag; any: with the right button too
//   onZoom    gets the wheel where nothing scrolls, and two fingers: { by, x, y, dx, dy }, by: how much nearer
//   onHover, onFocus, onContext (right button, or X on a controller), onOutside, onBack
//   solid     lets nothing through to what lies below
//   scope     keyboard and controller stay inside
//   over      leaves the flow: { to, align, gap, wide, fill, point, passive, quiet }
//             passive: only to look at; quiet: usable, but the keys stay where they are
//   tip       words or a box that show beside it (tipTo: above, below, left, right)
//   draw      (painter, x, y, w, h, look) paints anything else
//   edit      { value, onInput, many } makes it a text field
//   force     "hover focus" shows a state without its cause
const box = (cls, props, ...kids) => {
  const plain = props && typeof props === "object" && !Array.isArray(props) && !props.node;
  return { node: true, cls: cls || "", p: plain ? props : {}, kids: plain ? kids : [props, ...kids] };
};
const text = (str, cls = "", props = {}) => ({ node: true, cls, p: props, str: String(str ?? "") });
/** A component: a function of its properties and a state object that is kept. */
const component = (make) => (props = {}, ...kids) => ({ node: true, make, p: { ...props, kids }, key: props.key });
const cx = (...names) => names.filter(Boolean).join(" ");

const ui = (() => {
  const { max, min, abs, round, hypot } = Math;
  const clampTo = (v, a, b) => max(a, min(b, v));
  const BASE = { size: 16, weight: 400, leading: 1.4, tracking: 0, align: "start", upper: false, tabular: false };
  const INHERITED = Object.keys(BASE);
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let canvas, P, view = () => null,
    tree = null, // the page itself
    layers = [], // what lies above it, lowest first
    ghosts = [], // what is on its way out
    memos = fresh(),
    tick = 0,
    now = 0, step = 0,
    dirty = true, // describe it anew
    moved = true, // paint it anew
    wake = Infinity, // when to paint again by itself
    size = [0, 0],
    scale = 1;
  let focused = null, // all of these are memos, which outlive the nodes
    shown = false, // the focus came by key and should be seen
    keyed = false, // the last thing used was a key or a controller
    pressed = null,
    chain = new Set(), // what the pointer is over, with everything around it
    hits = [],
    hand = null, // the gesture in progress
    pointer = null,
    tipping = null,
    flings = new Map();

  function fresh(home, make) {
    return { kids: new Map(), home, make, state: null, an: null, born: 0, tick: 0, node: null };
  }

  // ------------------------------------------------------------- describing
  const isControl = (n) => !!(n.p.onPress || n.p.drag || n.p.edit || n.p.focus);
  function maskOf(n, above) {
    const { p, memo } = n;
    let m = isControl(n) ? 0 : above;
    if (isControl(n)) {
      if (chain.has(memo) && !(hand && hand.dragging) && pointer?.type !== "touch") m |= STATES.hover;
      if (focused === memo && (shown || p.edit)) m |= STATES.focus;
      if (pressed === memo) m |= STATES.active;
    }
    if (p.on) m |= STATES.on;
    if (p.disabled) m = STATES.off | (m & STATES.on);
    if (p.force) for (const f of p.force.split(" ")) m |= STATES[f] || 0;
    return m;
  }
  function describe(d, parent, home, key, above, mask) {
    let memo = home.kids.get(key);
    if (!memo || memo.make !== d.make) {
      memo = fresh(home, d.make);
      memo.born = now;
      home.kids.set(key, memo);
    }
    memo.tick = tick;
    if (d.make) {
      memo.state ||= {};
      const inner = d.make(d.p, memo.state, memo);
      return inner ? describe(inner, parent, memo, "", above, mask) : null;
    }
    const n = { cls: d.cls, p: d.p, str: d.str, memo, parent, kids: [], s: null, t: above, x: 0, y: 0, w: 0, h: 0, ax: 0, ay: 0 };
    memo.node = n;
    mask = maskOf(n, mask);
    const s = (n.s = style.of(d.cls, mask));
    for (const k of INHERITED)
      if (s[k] !== undefined && s[k] !== n.t[k]) {
        if (n.t === above) n.t = { ...above };
        n.t[k] = s[k];
      }
    if (d.p.over) {
      n.anchor = parent;
      n.parent = null;
      layers.push(n);
    }
    let i = 0;
    const add = (kid) => {
      if (kid === null || kid === undefined || kid === false || kid === true || kid === "") return;
      if (Array.isArray(kid)) return kid.forEach(add);
      const d = kid.node ? kid : text(kid),
        own = d.p.key ?? d.key,
        k = describe(d, n, memo, own !== undefined ? "=" + own : i++, n.t, mask);
      if (k && !k.p.over) n.kids.push(k);
    };
    d.kids?.forEach(add);
    return n;
  }
  /** Forget what is gone. What came in with a movement also leaves with one. */
  function prune(memo) {
    for (const [key, m] of memo.kids) {
      if (m.tick === tick) {
        prune(m);
        continue;
      }
      memo.kids.delete(key);
      const gone = (m, top) => {
        if (top && m.node?.s.enter && !calm.matches) ghosts.push({ n: m.node, since: now }), (top = false);
        if (focused === m) focused = null;
        if (pressed === m) pressed = null;
        if (hand?.memo === m) {
          const { drag } = m.node?.p || {};
          if (hand.dragging && drag?.end) queueMicrotask(() => call(drag.end, { cancelled: true }));
          hand.memo = null;
        }
        for (const [id, k] of others)
          if (k === m) {
            const { drag } = m.node?.p || {};
            if (drag?.end) queueMicrotask(() => call(drag.end, { cancelled: true }));
            others.set(id, { dead: true });
          }
        for (const k of m.kids.values()) gone(k, top);
        if (m.back !== undefined && !focused) focused = alive(m.back) ? m.back : null;
        m.dead = true;
      };
      gone(m, true);
    }
  }
  const alive = (m) => m && !m.dead && m.tick === tick;
  function build() {
    tick++;
    layers = [];
    const before = focused;
    const d = view();
    tree = d && describe(d, null, memos, "page", BASE, 0);
    if (tipping && alive(tipping.memo) && tipping.memo.node.p.tip) {
      let what = tipping.memo.node.p.tip;
      if (typeof what === "function") what = what();
      if (what)
        describe(box(what.node ? "enter-fade" : "enter-fade max-w-[260] px-3 py-1.5 rounded-md bg-bone-3 text-black text-sm", { over: { to: tipping.memo.node.p.tipTo || "above", align: "center", gap: 8, passive: true } }, what), tipping.memo.node, memos, "tip", BASE, 0);
    }
    prune(memos);
    dirty = false; // what follows may ask for another round
    // Whatever opens takes the focus and hands it back when it closes.
    const scope = scopeNow();
    if (scope && scope.memo.back === undefined) {
      scope.memo.back = before;
      if (!inside(focused, scope)) focused = null;
    }
    if (scope && !focused) {
      const list = stops(scope),
        first = list.find((n) => n.p.autofocus) || (scope.p.scope !== "quiet" && list[0]);
      if (first) focus(first.memo, shown);
    }
    layout();
  }
  const inside = (m, n) => {
    for (let k = m; k; k = k.home) if (k === n.memo) return true;
    return false;
  };

  // ------------------------------------------------------------- placing
  function layout() {
    const [w, h] = size;
    if (tree) {
      flow.lay(tree, w, h);
      place(tree, 0, 0);
    }
    for (const n of layers) settle(n, w, h);
    moved = true;
  }
  function settle(n, vw, vh) {
    const o = n.p.over;
    if (o.fill) {
      flow.lay(n, vw, vh);
      n.x = n.y = 0;
      return place(n, 0, 0);
    }
    const a = o.point ? { ax: o.point[0], ay: o.point[1], w: 0, h: 0 } : n.anchor,
      gap = o.gap ?? 4, edge = 8,
      s = n.s,
      limit = (v) => max(typeof s.minW === "number" ? s.minW : 0, min(v, typeof s.maxW === "number" ? s.maxW : Infinity, vw - edge * 2));
    let w = typeof s.w === "number" ? s.w : limit(flow.natural(n));
    if (o.wide) w = max(w, a.w);
    let h = flow.lay(n, w);
    let { to } = o, x, y;
    const across = to === "left" || to === "right";
    if (across) {
      if (to === "right" && a.ax + a.w + gap + w > vw - edge && a.ax - gap - w > edge) to = "left";
      else if (to === "left" && a.ax - gap - w < edge) to = "right";
      x = to === "right" ? a.ax + a.w + gap : a.ax - gap - w;
      y = o.align === "center" ? a.ay + a.h / 2 - h / 2 : o.align === "end" ? a.ay + a.h - h : a.ay;
    } else {
      const below = vh - edge - (a.ay + a.h + gap), above = a.ay - gap - edge;
      if (to === "above" ? h > above && below > above : h > below && above > below) to = to === "above" ? "below" : "above";
      const room = to === "above" ? above : below;
      if (h > room && !o.passive) h = flow.lay(n, w, max(60, room));
      y = to === "above" ? a.ay - gap - h : a.ay + a.h + gap;
      x = o.align === "end" ? a.ax + a.w - w : o.align === "center" ? a.ax + a.w / 2 - w / 2 : a.ax;
    }
    n.x = clampTo(x, edge, max(edge, vw - edge - w));
    n.y = clampTo(y, edge, max(edge, vh - edge - h));
    n.side = to;
    place(n, 0, 0);
  }
  function place(n, px, py) {
    n.ax = px + n.x;
    n.ay = py + n.y;
    let { ax, ay } = n;
    if (n.s.scroll) {
      const m = n.memo, long = reachOf(n);
      m.scroll = clampTo(m.scroll || 0, 0, long);
      m.goal = clampTo(m.goal ?? m.scroll, 0, long);
      if (n.s.scroll === "y") ay -= m.scroll;
      else ax -= m.scroll;
    }
    for (const k of n.kids) if (!k.s.gone) place(k, ax, ay);
  }
  /** How far a box can scroll. */
  const reachOf = (n) => max(0, n.s.scroll === "y" ? n.inner - n.h : (n.wide || 0) - n.w);

  // ------------------------------------------------------------- moving
  /** Ease a kept number or colour towards its goal. */
  function ease(m, key, to, ms = THEME.time.fast) {
    const an = (m.an ||= {}), was = an[key];
    if (was === undefined || was === null || to === null || to === undefined || calm.matches || !ms) return (an[key] = to);
    const k = 1 - Math.exp((-step * 3.2) / ms);
    if (typeof to === "number") {
      const v = was + (to - was) * k;
      if (abs(v - to) < 0.002 * max(1, abs(to))) return (an[key] = to);
      moved = true;
      return (an[key] = v);
    }
    let far = 0;
    const v = to.map((t, i) => {
      far = max(far, abs(t - was[i]));
      return was[i] + (t - was[i]) * k;
    });
    if (far < 0.006) return (an[key] = to);
    moved = true;
    return (an[key] = v);
  }
  const out = (t) => 1 - (1 - t) ** 3;
  const span = (s) => s.time ?? (s.enter === "fade" ? 120 : THEME.time.base);

  // ------------------------------------------------------------- painting
  let ringed = null;
  function paintNode(n, mask, color, tone, soft, leaving) {
    const { p, memo, cls } = n;
    mask = maskOf(n, mask);
    const s = cls ? style.of(cls, mask) : n.s;
    if (s.gone) return;
    if (s.tone) tone = s.tone;
    if (s.soft) soft = true;
    const x = n.ax, y = n.ay, { w, h } = n, clip = P.clip;
    if (clip && !leaving && (x > clip[2] + 60 || y > clip[3] + 60 || x + w < clip[0] - 60 || y + h < clip[1] - 60)) return;
    const live = cls && style.states(cls), ms = s.time ?? THEME.time.fast,
      paint = (key, name) => {
        const to = name ? paintOf(name, tone) : null;
        // From nothing to a colour: start from the same colour, clear.
        if (!live || !to) return live && memo.an?.[key] ? ease(memo, key, [...memo.an[key].slice(0, 3), 0], ms) : to;
        if (memo.an && key in memo.an && !memo.an[key]) memo.an[key] = [to[0], to[1], to[2], 0];
        return ease(memo, key, to, ms);
      };
    if (s.color) color = paint("color", s.color);
    let opacity = s.opacity ?? 1, grown = s.scale ?? 1, dx = s.moveX || 0, dy = s.moveY || 0;
    if (live) {
      opacity = ease(memo, "opacity", opacity, ms);
      grown = ease(memo, "scale", grown, ms);
      dx = ease(memo, "moveX", dx, ms);
      dy = ease(memo, "moveY", dy, ms);
    }
    if (s.enter && !calm.matches) {
      const t = clampTo((now - (leaving ?? memo.born)) / span(s), 0, 1),
        e = leaving === undefined ? out(t) : 1 - out(t);
      if (t < 1) moved = true;
      if (s.enter === "left") dx -= (1 - e) * (x + w);
      else if (s.enter === "right") dx += (1 - e) * (size[0] - x);
      else {
        opacity *= e;
        if (s.enter === "up") dy += (1 - e) * 10;
        else if (s.enter === "down") dy -= (1 - e) * 5;
        else if (s.enter === "pop") grown *= 0.96 + 0.04 * e;
      }
    }
    const alpha = P.alpha,
      undo = (grown !== 1 || dx || dy) && P.shift(grown, x + w / 2, y + h / 2, dx, dy);
    P.alpha *= opacity;
    if (P.alpha > 0.003) {
      const r = s.round;
      if (leaving === undefined && (isControl(n) || p.solid || p.tip || p.onContext || s.scroll || p.over)) {
        const c = clip || [0, 0, size[0], size[1]];
        if (!(p.over?.passive)) hits.push({ n, x0: max(c[0], x), y0: max(c[1], y), x1: min(c[2], x + w), y1: min(c[3], y + h) });
      }
      if (s.shadow) P.shadow(x, y, w, h, r, s.shadow);
      const from = s.from ? paintOf(s.from, tone) : paint("bg", s.bg), to = s.to && paintOf(s.to, tone);
      const edge = paint("line", s.line) || (s.edge && paintOf("line"));
      if (from || (s.edge && edge)) P.box(x, y, w, h, from, { r, to, angle: s.angle, edge: s.edge && edge ? s.edge : 0, line: edge });
      if (s.sides) {
        const c = edge || paintOf("line"), { T, R, B, L } = s.sides;
        if (T) P.box(x, y, w, T, c);
        if (B) P.box(x, y + h - B, w, B, c);
        if (L) P.box(x, y, L, h, c);
        if (R) P.box(x + w - R, y, R, h, c);
      }
      const look = { color, tone, mask, memo, now, paint: (name) => paintOf(name, tone), ease: (key, to, ms) => ease(memo, "." + key, to, ms), spin: () => ((moved = true), now / 1000) };
      if (p.draw) p.draw(P, x, y, w, h, look);
      if (n.str !== undefined) paintText(n, color, soft);
      if (n.kids.length) {
        if (s.clip) {
          const c = clip || [0, 0, size[0], size[1]];
          P.clip = [max(c[0], x), max(c[1], y), min(c[2], x + w), min(c[3], y + h), r ? max(...r) : 0];
          // Only cut round corners where this box itself ends.
          if (P.clip[1] > y + 0.5 || P.clip[3] < y + h - 0.5) P.clip[4] = 0;
        }
        for (const k of n.kids) paintNode(k, mask, color, tone, soft, leaving === undefined ? undefined : leaving);
        P.clip = clip;
      }
      if (p.after) p.after(P, x, y, w, h, look);
      if (s.scroll === "y") scrollbar(n, x, y, w, h);
      if (mask & STATES.focus && isControl(n) && s.ring !== "none") ringed = [n, r, s.ring === "in" ? 0 : 4, P.clip];
      if (ringed && ringed[0] === n) {
        const o = ringed[2], rr = r ? r.map((v) => (v ? v + o : v)) : 0;
        P.box(x - o, y - o, w + o * 2, h + o * 2, null, { r: rr || (o ? 4 : 0), edge: 2, line: paintOf("bone-3") });
        ringed = null;
      }
    }
    P.alpha = alpha;
    undo && undo();
  }
  function scrollbar(n, x, y, w, h) {
    const long = reachOf(n);
    if (long < 1) return;
    const { memo } = n, tall = max(28, (h * h) / n.inner), at = y + 2 + ((h - 4 - tall) * memo.scroll) / long,
      over = chain.has(memo) || hand?.bar === memo;
    const c = ease(memo, "bar", over || memo.goal !== memo.scroll ? 0.5 : 0.2, 160), ink = paintOf("bone-3");
    P.box(x + w - 7, at, 4, tall, [ink[0], ink[1], ink[2], c], { r: 2 });
    hits.push({ n, bar: { long, tall, h: h - 4 }, x0: x + w - 14, y0: y, x1: x + w, y1: y + h, thumb: [at, at + tall] });
  }
  function paintText(n, color, soft) {
    const t = n.t, L = t.leading * t.size, rise = (L + type.cap(t.weight) * t.size) / 2,
      field = n.p.pen && fieldOf(n);
    let slide = 0;
    if (field) slide = paintPen(n, field, L);
    n.lines.forEach(([from, to, w, cut], i) => {
      const x = n.ax - slide + (t.align === "center" ? (n.w - w) / 2 : t.align === "end" ? n.w - w : 0),
        y = n.ay + i * L + rise;
      if (P.clip && (y < P.clip[1] - L || y > P.clip[3] + L)) return;
      P.text(n.run, from, to, x, y, t.size, color, t.tracking, soft);
      if (cut) P.text(type.run("…", t.weight), 0, 1, x + w, y, t.size, color, 0, soft);
    });
  }
  function paint() {
    for (let go = 0; go < 2; go++) {
      moved = false;
      hits = [];
      P.begin(scale);
      const ink = paintOf("fg");
      if (tree) paintNode(tree, 0, ink, "neutral", false);
      for (const n of layers) {
        P.clip = null;
        if (!n.p.over.passive && n.p.over.fill) hits.push({ n, x0: 0, y0: 0, x1: size[0], y1: size[1] });
        paintNode(n, 0, ink, "neutral", false);
      }
      P.clip = null;
      ghosts = ghosts.filter((g) => now - g.since < span(g.n.s));
      for (const g of ghosts) paintNode(g.n, 0, ink, "neutral", false, g.since);
      if (!P.full() || go) break;
      P.wipe();
    }
    P.end();
  }

  // ------------------------------------------------------------- text fields
  // An unseen input takes the keys, so that writing aids, the clipboard and the
  // keyboards of phones all work. What is written shows on the canvas.
  let pen = null, writing = null, blink = 0;
  const fieldOf = (n) => {
    for (let k = n; k; k = k.parent) if (k.p.edit) return k;
    return null;
  };
  function write(m) {
    const n = m?.node, e = n?.p.edit;
    if (!e || n.p.disabled) {
      if (writing) {
        writing = null;
        pen.remove();
        pen = null;
        canvas.focus({ preventScroll: true });
      }
      return;
    }
    if (writing === m) return;
    pen?.remove();
    pen = document.createElement(e.many ? "textarea" : "input");
    Object.assign(pen, { value: e.value ?? "", readOnly: !!e.readonly, autocomplete: "off", spellcheck: false, ariaLabel: n.p.label || "" });
    if (e.mode) pen.inputMode = e.mode;
    if (e.max) pen.maxLength = e.max;
    pen.style.cssText = `position:fixed;left:${n.ax}px;top:${n.ay}px;width:${n.w}px;height:${n.h}px;opacity:0;pointer-events:none;border:0;padding:0;margin:0;font-size:16px;z-index:-1;resize:none`;
    pen.oninput = () => {
      const e = m.node.p.edit, { value } = pen;
      blink = now;
      e.onInput?.(value);
      ui.update();
    };
    canvas.parentNode.append(pen);
    writing = m;
    pen.focus({ preventScroll: true });
    pen.setSelectionRange(pen.value.length, pen.value.length);
    blink = now;
  }
  document.addEventListener("selectionchange", () => {
    if (!pen) return;
    blink = now;
    moved = true;
  });
  const lineAt = (n, i) => {
    const at = n.lines.findIndex(([from, to], k) => i <= to || k === n.lines.length - 1);
    return max(0, at);
  };
  function paintPen(n, field, L) {
    const live = writing === field.memo && pen;
    if (!live) {
      n.memo.slide = 0;
      return 0;
    }
    // A field that corrects its own value has the last word.
    const want = String(field.p.edit.value ?? "");
    if (pen.value !== want && !dirty) {
      const i = pen.selectionStart;
      pen.value = want;
      pen.setSelectionRange(min(i, want.length), min(i, want.length));
    }
    const empty = n.p.empty, a = empty ? 0 : min(pen.selectionStart, n.run ? n.run.chars.length : 0), b = empty ? 0 : min(pen.selectionEnd, n.run ? n.run.chars.length : 0),
      caret = pen.selectionDirection === "backward" ? a : b;
    const x = (i) => {
      const [from] = n.lines[lineAt(n, i)];
      return flow.reach(n, from, i) + (i > from ? n.t.tracking * n.t.size : 0);
    };
    let slide = 0;
    if (!field.p.edit.many) {
      const room = (n.parent || n).w - 2, at = x(caret), all = n.lines[0][2];
      slide = clampTo(n.memo.slide || 0, at - room, at);
      slide = clampTo(slide, 0, max(0, all - room + 1));
      n.memo.slide = slide;
    }
    if (b > a)
      for (let i = lineAt(n, a); i <= lineAt(n, b); i++) {
        const [from, to] = n.lines[i], l = i === lineAt(n, a) ? x(a) : 0, r = i === lineAt(n, b) ? x(b) : flow.reach(n, from, to) + 4;
        P.box(n.ax - slide + l, n.ay + i * L, r - l, L, paintOf("info-2/70"));
      }
    else if ((now - blink) % 1060 < 560 && !field.p.edit.readonly) P.box(n.ax - slide + x(caret) - 0.5, n.ay + lineAt(n, caret) * L + L * 0.12, 1.5, L * 0.76, paintOf("bone-4"));
    wake = min(wake, now + 120);
    return slide;
  }
  const penText = (n) => {
    if (n.p.pen) return n;
    for (const k of n.kids) {
      const f = penText(k);
      if (f) return f;
    }
    return null;
  };
  /** The letter nearest to a point. */
  function letterAt(field, x, y) {
    const n = penText(field);
    if (!n || n.p.empty) return 0;
    const L = n.t.leading * n.t.size, [from, to] = n.lines[clampTo(Math.floor((y - n.ay) / L), 0, n.lines.length - 1)],
      goal = x - n.ax + (n.memo.slide || 0);
    let i = from, at = 0;
    while (i < to) {
      const w = (n.run.adv[i] + n.t.tracking) * n.t.size;
      if (at + w / 2 > goal) break;
      at += w;
      i++;
    }
    return i;
  }
  function select(from, to) {
    pen?.setSelectionRange(min(from, to), max(from, to), to < from ? "backward" : "forward");
    blink = now;
    moved = true;
  }

  // ------------------------------------------------------------- focus
  function stops(scope) {
    const list = [];
    (function walk(n) {
      if (n.s.gone) return;
      if (isControl(n) && !n.p.disabled && !n.p.skip) list.push(n);
      n.kids.forEach(walk);
    })(scope);
    return list;
  }
  function scopeNow() {
    for (let i = layers.length - 1; i >= 0; i--) if (!layers[i].p.over.passive && !layers[i].p.over.quiet) return layers[i];
    let last = null;
    (function walk(n) {
      if (!n || n.s.gone) return;
      if (n.p.scope) last = n;
      n.kids.forEach(walk);
    })(tree);
    return last;
  }
  const words = (n) => (n.str !== undefined ? n.str : n.kids.map(words).filter(Boolean).join(" "));
  const nameOf = (n) => n.p.label || words(n);
  function focus(m, seen = shown) {
    shown = seen;
    if (focused !== m) {
      if (alive(focused) && focused.node.p.onFocus) call(focused.node.p.onFocus, false);
      focused = m;
      if (seen && m?.node) say(m.node);
      if (m?.node?.p.onFocus) call(m.node.p.onFocus, true);
    }
    // Who moves by key gets the tip at once, without a pointer to rest on it.
    if (seen && m?.node?.p.tip) (tipping = { memo: m, up: true }), (dirty = true);
    else if (tipping?.up && seen) (tipping = null), (dirty = true);
    write(m);
    moved = true;
  }
  let voice = null;
  /** What has the focus, for those who listen instead of look. */
  function say(n) {
    if (!voice) return;
    const { p } = n, bits = [nameOf(n), p.role, p.value ?? (p.role === "switch" || p.role === "checkbox" ? (p.on ? "on" : "off") : p.on ? "chosen" : ""), p.disabled && "not available"];
    voice.textContent = bits.filter((b) => b || b === 0).join(", ");
  }
  function reveal(n) {
    let top = n.ay, end = n.ay + n.h, l = n.ax, r = n.ax + n.w;
    for (let k = n.parent; k; k = k.parent) {
      if (!k.s.scroll) continue;
      const m = k.memo, down = k.s.scroll === "y", pad = down ? min(48, k.h / 5) : 24,
        a = down ? top - k.ay + m.scroll : l - k.ax + m.scroll, b = down ? end - k.ay + m.scroll : r - k.ax + m.scroll, view = down ? k.h : k.w;
      if (a - pad < m.goal) m.goal = a - pad;
      else if (b + pad > m.goal + view) m.goal = b + pad - view;
      m.goal = clampTo(m.goal, 0, reachOf(k));
      if (!down) break;
      top += m.scroll - m.goal;
      end += m.scroll - m.goal;
      moved = true;
    }
  }
  function next(way, from, list) {
    let best = null, least = Infinity;
    const [ux, uy] = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[way];
    const a = [from.ax, from.ay, from.ax + from.w, from.ay + from.h];
    for (const n of list) {
      if (n === from) continue;
      const b = [n.ax, n.ay, n.ax + n.w, n.ay + n.h];
      // From edge to edge along the way, and how far off to the side.
      const along = ux ? (ux > 0 ? b[0] - a[2] : a[0] - b[2]) : uy > 0 ? b[1] - a[3] : a[1] - b[3],
        mid = ux ? ux * (b[0] + b[2] - a[0] - a[2]) : uy * (b[1] + b[3] - a[1] - a[3]);
      if (along < -4 || mid <= 0) continue;
      const side = ux ? max(0, b[1] - a[3], a[1] - b[3]) : max(0, b[0] - a[2], a[0] - b[2]),
        off = ux ? abs(b[1] + b[3] - a[1] - a[3]) / 2 : abs(b[0] - a[0]);
      if (ux && side > 0) continue; // sideways stays in the row
      const cost = max(0, along) + side * 2.5 + off * 0.08;
      if (cost < least) (least = cost), (best = n);
    }
    return best;
  }
  function call(f, ...args) {
    const r = f?.(...args);
    dirty = true;
    return r;
  }
  const press = (n, e = {}) => {
    if (!n || n.p.disabled || !n.p.onPress) return;
    ui.onPress?.();
    call(n.p.onPress, { x: n.ax + n.w / 2, y: n.ay + n.h / 2, ...e, node: n });
  };
  /** One step by key or controller: up, down, left, right, accept, more, previous, next, back. */
  function steer(way) {
    keyed = true;
    if (dirty) build();
    const scope = scopeNow();
    if (way === "back") return back();
    if (!scope) return false;
    const n = alive(focused) ? focused.node : null;
    shown = true;
    moved = true;
    if (way === "accept") {
      press(n);
      return true;
    }
    if (way === "previous" || way === "next") {
      for (let k = n || scope; k; k = k.parent) if (k.p.onTurn) return call(k.p.onTurn, way === "next" ? 1 : -1), true;
      return true;
    }
    if (way === "more") {
      if (n && !n.p.disabled && n.p.onContext) call(n.p.onContext, { x: n.ax + n.w / 2, y: n.ay + n.h / 2, node: n });
      return true;
    }
    if (n) for (let k = n; k; k = k.parent) if (k.p.onSteer && !k.p.disabled && call(k.p.onSteer, way)) return true;
    const list = stops(scope);
    if (!list.length) return false;
    const to = n && inside(focused, scope) ? next(way, n, list) : list.find((k) => k.p.autofocus) || list[0];
    if (to) {
      focus(to.memo, true);
      reveal(to);
    } else if (n && (way === "up" || way === "down")) {
      for (let k = n.parent; k; k = k.parent) if (k.s.scroll === "y") return (k.memo.goal = clampTo(k.memo.goal + (way === "up" ? -90 : 90), 0, reachOf(k))), true;
    }
    return true;
  }
  function back() {
    for (let i = layers.length - 1; i >= 0; i--) {
      const { p } = layers[i];
      if (p.over.passive) continue;
      if (p.onBack) call(p.onBack);
      return true;
    }
    const scope = scopeNow();
    if (!scope?.p.onBack) return false;
    call(scope.p.onBack);
    return true;
  }
  const WAYS = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };
  /** A key. True when the interface used it. */
  function key(e) {
    keyed = true;
    if (dirty) build();
    const n = alive(focused) ? focused.node : null, scope = scopeNow(), field = n?.p.edit && writing === focused;
    if (!scope && !field) return false;
    if (e.code !== "Escape" && n) for (let k = n; k; k = k.parent) if (k.p.onKey && call(k.p.onKey, e)) return true;
    if (e.code === "Escape") {
      if (e.repeat) return true;
      if (tipping) (tipping = null), (dirty = true);
      return back();
    }
    if (e.code === "Tab" && scope) {
      const list = stops(scope), at = list.indexOf(n), to = list[(at + (e.shiftKey ? -1 : 1) + list.length) % list.length];
      if (to) {
        focus(to.memo, true);
        reveal(to);
      }
      return true;
    }
    if (field) {
      if (n.p.edit.many && WAYS[e.code] && /Up|Down/.test(e.code)) {
        const t = penText(n), i = pen.selectionStart, at = lineAt(t, i), to = at + (e.code === "ArrowUp" ? -1 : 1);
        if (to < 0 || to >= t.lines.length) return true;
        const L = t.t.leading * t.t.size;
        select(...Array(2).fill(letterAt(n, t.ax + flow.reach(t, t.lines[at][0], i), t.ay + (to + 0.5) * L)));
        return true;
      }
      if (/^Arrow(Up|Down)$/.test(e.code)) return steer(WAYS[e.code]);
      if (e.code === "Enter" && !n.p.edit.many) {
        call(n.p.edit.onEnter, n.p.edit.value);
        return true;
      }
      return "typing";
    }
    if (e.ctrlKey || e.altKey || e.metaKey) return false;
    if (WAYS[e.code]) return steer(WAYS[e.code]);
    if (e.code === "Enter" || e.code === "Space") {
      if (!e.repeat) {
        shown = true;
        press(n);
      }
      return true;
    }
    if (e.code === "PageUp" || e.code === "PageDown") {
      for (let k = n || scope; k; k = k.parent) if (k.s.scroll === "y") return (k.memo.goal = clampTo(k.memo.goal + k.h * (e.code === "PageUp" ? -0.8 : 0.8), 0, reachOf(k))), true;
    }
    return false;
  }

  // ------------------------------------------------------------- pointer
  const hitAt = (x, y) => {
    for (let i = hits.length - 1; i >= 0; i--) {
      const h = hits[i];
      if (x >= h.x0 && x < h.x1 && y >= h.y0 && y < h.y1) return h;
    }
    return null;
  };
  const upTo = (n, test) => {
    for (let k = n; k; k = k.parent) if (test(k)) return k;
    return null;
  };
  let arrow = ""; // the pointer now
  function hover(x, y) {
    const h = pointer && pointer.type !== "touch" ? hitAt(x, y) : null, now_ = new Set();
    for (let k = h?.n; k; k = k.parent) now_.add(k.memo);
    let same = now_.size === chain.size;
    if (same) for (const m of now_) if (!chain.has(m)) same = false;
    if (!same) {
      const old = chain;
      chain = now_;
      moved = true;
      for (const m of old) if (!now_.has(m) && alive(m)) m.node.p.onHover && call(m.node.p.onHover, false);
      for (const m of now_) if (!old.has(m)) m.node.p.onHover && call(m.node.p.onHover, true);
      const over = h && upTo(h.n, (k) => k.p.tip);
      if (over?.memo !== tipping?.memo) {
        if (tipping?.up) dirty = true;
        tipping = null;
        clearTimeout(hover.timer);
        if (over && !hand) hover.timer = setTimeout(() => ((tipping = { memo: over.memo, up: true }), (dirty = true)), over.p.tipAfter ?? 380);
      }
    }
    const c = h && upTo(h.n, isControl),
      s = h?.n && upTo(h.n, (k) => k.s.cursor || k === c);
    const shape = hand?.dragging && hand.grab ? "grabbing" : h?.bar ? "default" : c?.p.disabled ? "not-allowed" : s?.s.cursor ? s.s.cursor : c?.p.edit ? "text" : c?.p.onPress ? "pointer" : "default";
    if (shape !== arrow) canvas.style.cursor = cursor((arrow = shape));
    return h;
  }
  const local = (e, n) => ({ x: e.clientX, y: e.clientY, node: n, button: e.button, shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey, touch: e.pointerType === "touch" });
  /** Takes the event away from whatever else listens to the canvas. */
  function take(e) {
    e.stopImmediatePropagation();
    if (e.cancelable && e.type !== "pointermove") e.preventDefault();
  }
  let pinch = null; // two fingers on a box that wants them: { memo, id, at: { id: [x, y] } }
  function pinched(e) {
    const [a, b] = Object.values(pinch.at), was = [hypot(a[0] - b[0], a[1] - b[1]), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    pinch.at[e.pointerId] = [e.clientX, e.clientY];
    const [c, d] = Object.values(pinch.at), x = (c[0] + d[0]) / 2, y = (c[1] + d[1]) / 2;
    if (alive(pinch.memo)) call(pinch.memo.node.p.onZoom, { by: max(20, hypot(c[0] - d[0], c[1] - d[1])) / max(20, was[0]), x, y, dx: x - was[1], dy: y - was[2] });
  }
  const others = new Map(), captured = new Set(); // further fingers and what each holds, pointers that are ours
  function letGo(e, cancelled) {
    const memo = others.get(e.pointerId);
    if (!others.delete(e.pointerId)) return false;
    take(e);
    const n = alive(memo) ? memo.node : null;
    if (n?.p.drag) call(n.p.drag.end, { ...local(e, n), cancelled });
    else if (n && !cancelled && within(n, e)) call(n.p.onPress, local(e, n));
    return true;
  }
  const events = {
    pointerdown(e) {
      keyed = false;
      // One finger works the interface. A second one is for what lies behind,
      // or for a button or a stick of its own.
      if (hand && hand.id !== e.pointerId) {
        const h = hitAt(e.clientX, e.clientY), n = h && upTo(h.n, isControl);
        if (h) take(e);
        const both = h && !pinch && hand.touch && upTo(h.n, (k) => k.p.onZoom || k.p.solid);
        if (both?.p.onZoom && hand.memo === both.memo) {
          // The first finger lets go of what it held: from now on the two work together.
          if (hand.dragging) call(both.p.drag?.end, { cancelled: true });
          pinch = { memo: both.memo, at: { [hand.id]: [pointer.x, pointer.y], [e.pointerId]: [e.clientX, e.clientY] } };
          hand = { id: hand.id };
          pressed = null;
          canvas.setPointerCapture(e.pointerId);
          return;
        }
        if (!n || n.p.disabled || layers.length || n.p.edit || n.p.drag?.wait) return;
        others.set(e.pointerId, n.memo);
        canvas.setPointerCapture(e.pointerId);
        call(n.p.drag?.start, local(e, n));
        return;
      }
      pointer = { id: e.pointerId, type: e.pointerType, x: e.clientX, y: e.clientY };
      if (dirty) build(), paint();
      else if (moved) paint();
      const h = hitAt(e.clientX, e.clientY);
      // A press beside something that floats closes it, and does no more.
      const at = h && upTo(h.n, (k) => !k.parent);
      for (const n of layers.filter((n) => n.p.over.quiet).reverse())
        if (at !== n && !(h && upTo(h.n, (k) => k === n.anchor))) call(n.p.onOutside || n.p.onBack);
      const top = layers.findLast((n) => !n.p.over.passive && !n.p.over.quiet);
      if (top && (!h || !upTo(h.n, (k) => k === top)) && !(h && layers.indexOf(at) > layers.indexOf(top))) {
        call(top.p.onOutside || top.p.onBack);
        hand = { id: e.pointerId };
        return take(e);
      }
      if (!h) {
        if (focused && !scopeNow()) focus(null, false);
        return;
      }
      take(e);
      canvas.setPointerCapture(e.pointerId);
      if (e.pointerType === "touch") ui.onTouch?.();
      if (tipping) (tipping = null), (dirty = true);
      clearTimeout(hover.timer);
      hand = { id: e.pointerId, button: e.button, x: e.clientX, y: e.clientY, touch: e.pointerType === "touch", since: performance.now(), scroller: upTo(h.n, (k) => k.s.scroll && reachOf(k) > 0)?.memo };
      if (h.bar && e.pointerType !== "touch") {
        const on = e.clientY >= h.thumb[0] && e.clientY < h.thumb[1];
        Object.assign(hand, { bar: h.n.memo, shape: h.bar, from: on ? h.n.memo.scroll : ((e.clientY - h.y0 - h.bar.tall / 2) / (h.bar.h - h.bar.tall)) * h.bar.long });
        h.n.memo.goal = h.n.memo.scroll = hand.from;
        return replace();
      }
      const n = upTo(h.n, isControl);
      if (e.button === 2 && !n?.p.drag?.any) return;
      if (!n || n.p.disabled) return;
      hand.memo = pressed = n.memo;
      if (!n.p.skip) focus(n.memo, false);
      moved = true;
      if (n.p.edit) {
        const i = letterAt(n, e.clientX, e.clientY);
        hand.text = i;
        // Twice takes the word, three times all of it.
        const again = performance.now() - (events.last || 0) < 350 ? (events.times = (events.times || 1) + 1) : (events.times = 1);
        events.last = performance.now();
        const v = pen?.value || "";
        if (again === 2) select(v.slice(0, i).search(/\S*$/), i + v.slice(i).search(/\s|$/));
        else if (again > 2) select(0, v.length);
        else select(e.shiftKey ? pen.selectionStart : i, i);
        return;
      }
      if (n.p.drag && !n.p.drag.wait) startDrag(n, e);
    },
    pointermove(e) {
      if (pinch?.at[e.pointerId]) return take(e), pinched(e);
      const other = others.get(e.pointerId)?.node;
      if (other) return take(e), call(other.p.drag?.move, local(e, other));
      if (hand && hand.id !== e.pointerId) return;
      const was = pointer;
      pointer = { id: e.pointerId, type: e.pointerType, x: e.clientX, y: e.clientY };
      if (!hand || hand.id !== e.pointerId) {
        const h = hover(e.clientX, e.clientY);
        if (h && !e.buttons) take(e);
        return;
      }
      take(e);
      const dx = e.clientX - hand.x, dy = e.clientY - hand.y, n = hand.memo?.node;
      if (hand.bar) {
        const m = hand.bar, { long, tall, h } = hand.shape;
        m.goal = m.scroll = hand.from + (dy / (h - tall)) * long;
        return replace();
      }
      if (hand.text !== undefined && n) return select(hand.text, letterAt(n, e.clientX, e.clientY));
      if (hand.dragging) return call(n?.p.drag?.move, { ...local(e, n), button: hand.button, dx, dy, startX: hand.x, startY: hand.y });
      if (hand.panning) {
        const m = hand.scroller, d = m.node.s.scroll === "y" ? was.y - e.clientY : was.x - e.clientX;
        m.goal = m.scroll = m.scroll + d;
        const t = performance.now();
        hand.speed = 0.7 * (d / max(1, t - (hand.last || t - 16))) + 0.3 * (hand.speed || 0);
        hand.last = t;
        return replace();
      }
      if (hypot(dx, dy) < (hand.touch ? 8 : n?.p.drag?.wait || 6)) return;
      // A finger scrolls, unless it goes across what can be dragged.
      const pan = hand.touch && hand.scroller && (hand.scroller.node.s.scroll === "y" ? abs(dy) > abs(dx) : abs(dx) > abs(dy));
      if (n?.p.drag && !pan) return startDrag(n, e);
      if (pan) {
        hand.panning = true;
        pressed = null;
        moved = true;
      } else if (n && !within(n, e)) {
        if (pressed) moved = true;
        pressed = null;
      } else if (n && pressed !== n.memo) (pressed = n.memo), (moved = true);
    },
    pointerup(e) {
      if (pinch?.at[e.pointerId]) return take(e), (pinch = hand = null);
      if (letGo(e)) return;
      if (!hand || hand.id !== e.pointerId) return;
      take(e);
      const { memo, dragging, panning, speed, scroller, text } = hand, n = alive(memo) ? memo.node : null, was = pressed;
      hand = null;
      pressed = null;
      moved = true;
      if (dragging) call(n?.p.drag?.end, local(e, n));
      else if (panning) abs(speed) > 0.05 && flings.set(scroller, speed);
      else if (n && was === memo && within(n, e) && text === undefined && e.button !== 2) {
        ui.onPress?.();
        n.p.onPress && call(n.p.onPress, local(e, n));
      }
      if (e.pointerType === "touch") {
        pointer = null;
        chain = new Set();
      } else hover(e.clientX, e.clientY);
    },
    pointercancel(e) {
      if (pinch?.at[e.pointerId]) return take(e), (pinch = hand = null);
      if (letGo(e, true)) return;
      if (!hand || hand.id !== e.pointerId) return;
      take(e);
      if (hand.dragging) call(hand.memo?.node?.p.drag?.end, { cancelled: true });
      hand = pressed = null;
      moved = true;
    },
    lostpointercapture(e) {
      if (captured.delete(e.pointerId)) e.stopImmediatePropagation();
    },
    gotpointercapture(e) {
      if (hand?.id === e.pointerId || others.has(e.pointerId)) captured.add(e.pointerId);
    },
    pointerleave() {
      if (hand) return;
      pointer = null;
      hover(-1, -1);
    },
    wheel(e) {
      const h = hitAt(e.clientX, e.clientY);
      if (!h) return;
      take(e);
      const by = (e.deltaY || (e.shiftKey ? 0 : 0)) * (e.deltaMode ? 32 : 1), across = e.deltaX * (e.deltaMode ? 32 : 1);
      for (let k = h.n; k; k = k.parent) {
        if (!k.s.scroll) continue;
        const d = k.s.scroll === "y" ? by : across || (e.shiftKey ? by : 0), m = k.memo, long = reachOf(k);
        if (!d || !long || (d < 0 && m.goal <= 0) || (d > 0 && m.goal >= long)) continue;
        m.goal = clampTo(m.goal + d, 0, long);
        moved = true;
        return;
      }
      const n = upTo(h.n, (k) => k.p.onZoom || k.p.solid);
      if (n?.p.onZoom && by) call(n.p.onZoom, { by: Math.exp(-clampTo(by, -300, 300) * 0.0022), x: e.clientX, y: e.clientY, dx: 0, dy: 0 });
    },
    contextmenu(e) {
      const h = hitAt(e.clientX, e.clientY);
      if (!h) return;
      take(e);
      const n = upTo(h.n, (k) => k.p.onContext);
      if (n && !n.p.disabled) call(n.p.onContext, local(e, n));
    },
  };
  const within = (n, e) => e.clientX >= n.ax && e.clientX < n.ax + n.w && e.clientY >= n.ay && e.clientY < n.ay + n.h;
  function startDrag(n, e) {
    hand.dragging = true;
    hand.grab = !!n.p.drag.wait;
    moved = true;
    call(n.p.drag.start, { ...local(e, n), button: hand.button, startX: hand.x, startY: hand.y });
  }
  function replace() {
    if (tree) place(tree, 0, 0);
    for (const n of layers) place(n, 0, 0);
    moved = true;
  }

  // ------------------------------------------------------------- frames
  function glideScroll() {
    let any = false;
    const go = (n) => {
      const m = n.memo;
      if (n.s.scroll) {
        const fling = flings.get(m);
        if (fling) {
          m.goal = m.scroll = m.scroll + fling * step;
          const slower = fling * Math.exp(-step / 325);
          if (abs(slower) < 0.02 || m.scroll <= 0 || m.scroll >= reachOf(n)) flings.delete(m);
          else flings.set(m, slower);
          any = true;
        } else if (m.goal !== undefined && m.goal !== m.scroll) {
          const d = m.goal - m.scroll;
          m.scroll = abs(d) < 0.4 || calm.matches ? m.goal : m.scroll + d * (1 - Math.exp(-step / 55));
          any = true;
        }
      }
      for (const k of n.kids) if (!k.s.gone) go(k);
    };
    if (tree) go(tree);
    layers.forEach(go);
    if (any) {
      replace();
      if (pointer) hover(pointer.x, pointer.y);
    }
  }

  const ui = {
    /** Take over a canvas. Everything it draws comes on top of what is there. */
    start(on, gl) {
      canvas = on;
      P = createPainter(gl);
      // While the mouse is captured it has no place, so nothing here is under it.
      const lent = () => document.pointerLockElement === canvas;
      for (const [name, f] of Object.entries(events)) canvas.addEventListener(name, (e) => (hand || e.pointerType === "touch" || !lent()) && f(e), { capture: true, passive: false });
      document.addEventListener("pointerlockchange", () => lent() && !hand && events.pointerleave());
      voice = Object.assign(document.createElement("div"), { role: "status" });
      voice.style.cssText = "position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)";
      canvas.after(voice);
      calm.onchange = () => ui.update();
    },
    /** What to show: a function that describes the whole interface. */
    show(f) {
      view = f;
      dirty = true;
    },
    /** Something changed. Costs nothing until the next frame. */
    update: () => void (dirty = true),
    /** Bring everything up to date and draw it. Call once a frame. */
    frame(time) {
      step = clampTo(time - now, 0, 100);
      now = time;
      const w = innerWidth, h = innerHeight, k = canvas.width / w;
      if (w !== size[0] || h !== size[1] || k !== scale) {
        size = [w, h];
        scale = k;
        style.fit(w);
        dirty = true;
      }
      if (dirty) build();
      glideScroll();
      if (moved || now >= wake) {
        wake = Infinity;
        paint();
        if (pointer && !hand) hover(pointer.x, pointer.y);
      }
      P.show();
    },
    set touch(on) {
      if (style.touch === on) return;
      style.touch = on;
      dirty = true;
    },
    steer, key, back, press, reveal, say,
    /** The interface has the keys: a menu, a dialog or a text field is open. */
    busy: () => !!scopeNow() || !!writing,
    typing: () => !!writing,
    get focused() { return alive(focused) ? focused.node : null; },
    get keyed() { return keyed; },
    get seen() { return shown; },
    set seen(v) { shown = v; moved = true; },
    get size() { return size; },
    get pointer() { return pointer; },
    /** What puts it on the canvas. Whoever holds what lies behind (see paint.js) asks it. */
    get painter() { return P; },
    get stats() { return { instances: P.count, layers: layers.length }; },
    focus(what, seen) {
      if (dirty) build();
      const n = typeof what === "string" ? ui.find(what) : what?.node || what;
      if (n && !n.p.disabled) focus(n.memo, seen), reveal(n);
    },
    scroll(by) {
      const s = scopeNow();
      let best = null;
      if (s) (function walk(n) { if (n.s.scroll === "y" && reachOf(n) > 0) best ||= n; n.kids.forEach(walk); })(s);
      if (best) (best.memo.goal = clampTo(best.memo.goal + by, 0, reachOf(best))), (moved = true);
    },
    /** The nodes under a point, innermost first. */
    under(x, y) {
      const list = [];
      for (let k = hitAt(x, y)?.n; k; k = k.parent) list.push(k);
      return list;
    },
    /** Every control on show, for tests and for finding one by name. */
    all() {
      if (dirty) build();
      const list = [];
      const walk = (n) => {
        if (n.s.gone) return;
        if (isControl(n)) list.push(n);
        n.kids.forEach(walk);
      };
      if (tree) walk(tree);
      layers.forEach(walk);
      return list;
    },
    find(name, role) {
      const fits = typeof name === "string" ? (n) => nameOf(n) === name : (n) => name.test(nameOf(n));
      const list = ui.all().filter((n) => fits(n) && (!role || n.p.role === role));
      return list.findLast((n) => !n.p.disabled) || list.at(-1) || null;
    },
    name: nameOf,
    words: () => {
      if (dirty) build();
      return [tree, ...layers].filter(Boolean).map(words).join("\n");
    },
    memos: () => memos,
  };
  return ui;
})();
