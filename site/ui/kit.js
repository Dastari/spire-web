// The components. Each is a function that takes its properties and returns a
// box, so they nest freely. Values belong to whoever uses them: a control shows
// `value` (or `on`) and calls `onChange`. Every control takes `disabled` and
// `force`, which the guide uses to show the states side by side.
const kit = (() => {
  const { max, min, round, abs } = Math;
  const clampTo = (v, a, b) => max(a, min(b, v));
  const optionsOf = (list) => (list || []).map((o) => (Array.isArray(o) ? { value: o[0], label: o[1] } : typeof o === "object" ? o : { value: o, label: String(o) }));
  /** For those that hold other boxes: makes the children a property. */
  const nest = (make) => (props = {}, ...kids) => make({ ...props, kids });

  // ------------------------------------------------------------- pictures
  const icon = (name, size = "md", cls = "", turn = 0) =>
    box(cx(typeof size === "number" ? `size-[${size}]` : `size-icon-${size}`, "shrink-0", cls), { draw: (P, x, y, w, h, look) => P.glyph(name, x, y, w, look.color, turn) });
  const thing = (name, size = 48, cls = "") => box(cx(`size-[${size}] shrink-0`, cls), { draw: (P, x, y, w) => P.thing(name, x, y, w) });
  const mark = (name, size = 48, cls = "") => box(cx(`size-[${size}] shrink-0`, cls), { draw: (P, x, y, w, h, look) => P.mark(name, x, y, w, look.color) });
  const spinner = (size = 20, cls = "") =>
    box(cx(`size-[${size}] shrink-0`, cls), { draw: (P, x, y, w, h, look) => P.arc(x, y, w, max(2, w / 9), (look.spin() * 1.2) % 1, 0.28, look.color, [...look.color.slice(0, 3), 0.22]) });

  // ------------------------------------------------------------- buttons
  const BUTTON = {
    default: "bg-tone-fill border border-tone-line text-tone-text hover:bg-tone-fill2 hover:border-tone-line2 active:bg-tone-fill3 on:bg-tone-solid on:border-tone-solid on:text-black",
    solid: "bg-tone-solid text-black hover:bg-tone-solid2 active:bg-tone-solid3",
    flat: "bg-tone-solid/12 text-tone-text hover:bg-tone-solid/22 active:bg-tone-solid/32 on:bg-tone-solid on:text-black",
    ghost: "bg-clear text-tone-text hover:bg-tone-solid/14 active:bg-tone-solid/26 on:bg-tone-solid/22",
  };
  const SIZE = { sm: "h-control-sm px-3 gap-1.5 text-sm", md: "h-control-md px-4 gap-2", lg: "h-control-lg px-6 gap-2 text-lg" };
  const SQUARE = { sm: "size-control-sm", md: "size-control-md", lg: "size-control-lg" };
  /** variant: default, solid, flat, ghost. tone: any of the theme. size: sm, md, lg. */
  function button({ label, name, variant = "default", tone, size = "md", icon: mark, iconEnd, loading, block, cls, onPress, round: corners = "rounded-md", ...p }) {
    const small = size === "sm" ? "sm" : size === "lg" ? "lg" : "md", bare = !label;
    return box(
      cx("flex items-center justify-center shrink-0 font-medium leading-none nowrap off:opacity-40", BUTTON[variant], bare ? SQUARE[size] : SIZE[size], corners, tone && "tone-" + tone, block && "w-full", cls),
      { role: "button", label: name || label, ...p, onPress: onPress || (() => {}), disabled: p.disabled || loading, force: loading ? "busy" : p.force },
      loading ? [spinner(small === "lg" ? 20 : 16), label && text(label)] : [mark && icon(mark, small), label && text(label), iconEnd && icon(iconEnd, small)],
    );
  }
  /** Buttons that belong together share their edges. */
  const group = (list, shared = {}) =>
    box("flex", {}, list.map((b, i) => button({ ...shared, ...b, key: i, round: i ? (i === list.length - 1 ? "rounded-r-md" : "rounded-none") : "rounded-l-md", cls: i ? "-ml-px" : "" })));
  const link = ({ label, onPress, ...p }) =>
    box("text-fg hover:text-bone-4 rounded-sm w-fit", { role: "link", label, onPress, ...p }, text(label), box("h-px bg-ink-6 hover:bg-bone-3"));

  // ------------------------------------------------------------- fields
  const FIELD = "flex items-center rounded-md bg-ink-1 border border-ink-5 hover:border-ink-7 focus:border-bone-3 focus:border-2 focus:bg-ink-2 off:opacity-40 ring-none min-w-0";
  const toned = (tone) => (tone ? `tone-${tone} border-tone-solid hover:border-tone-solid2 focus:border-tone-solid` : "");
  const FIELDSIZE = { sm: "min-h-control-sm px-2 gap-1.5 text-sm", md: "min-h-control-md px-3 gap-2", lg: "min-h-control-lg px-4 gap-2 text-lg" };
  const SIGN = { error: "error", warning: "warning", success: "success", info: "info" };
  /** A label above a control and a line below it. */
  const field = ({ label, note, tone, required }, ...control) =>
    box("gap-1.5 min-w-0", {},
      label && box("flex gap-1 text-sm leading-tight text-bone-2", {}, text(label), required && text("*", "text-error-4")),
      control,
      note && box(cx("flex gap-1.5 items-center text-xs leading-tight", tone ? `tone-${tone} text-tone-text` : "text-dim"), {}, tone && icon(SIGN[tone] || "info", 14), text(note, "flex-1")));
  function input({ value = "", onInput, placeholder = "", icon: mark, prefix, suffix, clear, tone, size = "md", many, rows = 3, readonly, mode, max: most, secret, onEnter, cls, extra, ...p }) {
    const shown = secret ? "•".repeat([...String(value)].length) : String(value);
    return box(
      cx(FIELD, FIELDSIZE[size], toned(tone), readonly && "bg-page", many && "items-start", cls),
      { role: "textbox", value, ...p, edit: { value: String(value), onInput, many, readonly, mode, max: most, onEnter } },
      mark && icon(mark, size === "sm" ? "sm" : "md", cx("text-dim", many && "mt-2")), prefix && text(prefix, "text-dim"), extra,
      box(cx("flex-1 overflow-hidden px-px", many && "my-2", many && `min-h-[${round(rows * 22.4)}]`), {},
        text(shown || placeholder, cx(!many && "nowrap", !shown && "text-bone-1"), { pen: true, empty: !shown })),
      suffix && text(suffix, "text-dim"),
      tone && icon(SIGN[tone] || "info", "md", "text-tone-solid"),
      clear && value !== "" && !p.disabled && button({ icon: "close", name: "Clear", variant: "ghost", size: "sm", cls: "-mr-2", skip: true, onPress: () => onInput?.("") }),
    );
  }
  /** A number with a step down and a step up. */
  const number = component(({ value, min: least = -Infinity, max: most = Infinity, step = 1, onChange, show = String, size = "md", ...p }, me) => {
    const set = (v) => {
      v = clampTo(+(round(v / step) * step).toFixed(6), least, most);
      if (v !== value) onChange?.(v);
      return true;
    };
    const key = (way, by) => button({ icon: by < 0 ? "minus" : "plus", name: by < 0 ? "Less" : "More", variant: "ghost", size, skip: true, disabled: p.disabled || (by < 0 ? value <= least : value >= most), onPress: () => set(value + by) });
    return box(cx(FIELD, "w-fit"), { role: "spinbutton", value, ...p, focus: true, onSteer: (way) => (way === "left" || way === "right" ? set(value + (way === "left" ? -step : step)) : false),
      onKey(e) {
        // Typing digits replaces the number.
        if (!/^[0-9.-]$|^Backspace$/.test(e.key)) return (me.typed = ""), false;
        me.typed = e.key === "Backspace" ? "" : (me.typed || "") + e.key;
        if (!isNaN(parseFloat(me.typed))) set(parseFloat(me.typed));
        return true;
      } },
      key("left", -step), text(show(value), cx("tabular text-center min-w-[40]", size === "sm" && "text-sm")), key("right", step));
  });

  // ------------------------------------------------------------- lists that open
  const PANEL = "rounded-lg bg-ink-2 border border-ink-5 shadow-2 enter-down duration-fast min-w-[160] max-w-[380]";
  const OPTION = "flex items-center gap-2 px-3 py-1.5 min-h-[36] rounded-md leading-tight ring-none text-tone-text hover:bg-hover focus:bg-tone-solid focus:text-black off:opacity-40";
  const QUIET = "text-dim text-sm focus:text-black";
  /** The words of an option, with what was typed picked out. */
  function marked(label, typed) {
    const at = typed ? label.toLowerCase().indexOf(typed.toLowerCase()) : -1;
    return at < 0 ? text(label, "flex-1")
      : box("flex flex-1", {}, at > 0 && text(label.slice(0, at), "nowrap"), text(label.slice(at, at + typed.length), "nowrap text-brass-3 focus:text-black"), text(label.slice(at + typed.length), "nowrap"));
  }
  const option = (o, { on, typed, tick = true, ...p }) =>
    box(OPTION, { role: "option", label: o.label, disabled: o.disabled, on, key: o.value === undefined ? o.label : String(o.value), ...p },
      o.icon && icon(o.icon, "md", QUIET), marked(o.label, typed), o.detail && text(o.detail, cx(QUIET, "nowrap")), tick && (on ? icon("check", "sm", "text-accent focus:text-black") : box("size-icon-sm")));
  /** A list below a button. options: values, [value, label] or { value, label, icon, detail, disabled }. */
  const select = component(({ value, options, onChange, placeholder = "", size = "md", tone, icon: mark, name, ...p }, me) => {
    const list = optionsOf(options), now = list.find((o) => o.value === value), close = () => (me.open = false);
    return box(cx(FIELD, FIELDSIZE[size], toned(tone), me.open && "border-bone-3 border-2 bg-ink-2"), {
      role: "combobox", label: name, value: now?.label, ...p, onPress: () => (me.open = !me.open),
      onSteer: (way) => {
        if (way !== "left" && way !== "right") return false;
        const usable = list.filter((o) => !o.disabled), to = usable[clampTo(usable.indexOf(now) + (way === "left" ? -1 : 1), 0, usable.length - 1)];
        if (to && to !== now) onChange?.(to.value);
        return true;
      },
    },
      (now?.icon || mark) && icon(now?.icon || mark, size === "sm" ? "sm" : "md", "text-dim"),
      text(now?.label ?? placeholder, cx("flex-1 truncate", !now && "text-bone-1")),
      icon("down", "sm", "text-dim", me.open ? Math.PI : 0),
      me.open && box(PANEL, { over: { to: "below", wide: true }, onBack: close, solid: true, onKey: (e) => {
        // Letters jump to the option that starts with them.
        const t = performance.now(), going = t - (me.when || 0) < 700;
        if (e.key.length !== 1 || (e.key === " " && !going)) return false;
        me.typed = going ? me.typed + e.key : e.key;
        me.when = t;
        const to = list.find((o) => !o.disabled && o.label.toLowerCase().startsWith(me.typed.toLowerCase()));
        if (to) ui.focus(to.label, true);
        return true;
      } },
        box("p-1 overflow-y-auto max-h-[304]", {}, list.map((o) => option(o, { on: o === now, autofocus: o === now, onPress: () => (close(), o.value !== value && onChange?.(o.value)) })))));
  });
  /** A field that proposes. With `many` it collects several values. */
  const autocomplete = component(({ value, options, onChange, placeholder = "", many, own, limit = 8, icon: mark = "search", empty = "No results", ...p }, me) => {
    const list = optionsOf(options), chosen = many ? value || [] : [], now = many ? null : list.find((o) => o.value === value);
    me.typed ??= null;
    const typed = me.typed ?? (now ? now.label : many ? "" : value || ""), looking = me.typed || "";
    const found = list.filter((o) => !chosen.includes(o.value) && o.label.toLowerCase().includes(looking.toLowerCase()))
      .sort((a, b) => b.label.toLowerCase().startsWith(looking.toLowerCase()) - a.label.toLowerCase().startsWith(looking.toLowerCase())).slice(0, limit);
    const take = (o) => {
      if (!o || o.disabled) return;
      me.typed = many ? "" : null;
      me.open = !!many;
      me.at = 0;
      onChange?.(many ? [...chosen, o.value] : o.value);
    };
    const show = (on) => ((me.open = on), (me.at = 0));
    return box("", {
      onKey(e) {
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          if (!me.open) return show(true), true;
          me.at = ((me.at || 0) + (e.key === "ArrowDown" ? 1 : -1) + found.length) % (found.length || 1);
          return true;
        }
        if (e.key === "Enter" && me.open) return found[me.at || 0] ? take(found[me.at || 0]) : own && looking && take({ value: looking }), true;
        if (e.key === "Tab" && me.open) return show(false), false;
        if (e.key === "Backspace" && many && !looking && chosen.length) return onChange?.(chosen.slice(0, -1)), true;
        return false;
      },
    },
      input({
        role: "combobox", ...p, icon: mark, value: typed, placeholder: chosen.length ? "" : placeholder, clear: !many, cls: chosen.length ? "flex-wrap py-1.5" : "",
        onInput(v) {
          me.typed = v;
          show(true);
          if (!v && !many) onChange?.(null), (me.typed = null);
        },
        extra: chosen.map((v) => tag({ label: list.find((o) => o.value === v)?.label ?? v, key: v, onRemove: p.disabled ? undefined : () => onChange?.(chosen.filter((c) => c !== v)) })),
      }),
      me.open && !p.disabled && box(PANEL, { over: { to: "below", wide: true, quiet: true }, onBack: () => ((me.open = false), (me.typed = many ? "" : null)), solid: true },
        box("p-1 overflow-y-auto max-h-[304]", {},
          found.length ? found.map((o, i) => option(o, { typed: looking, tick: false, skip: true, force: i === (me.at || 0) ? "focus" : "", onPress: () => take(o) })) : text(empty, "text-dim mx-3 my-2"))));
  });
  /** The rows of a menu. An entry: { label, icon, keys, detail, tone, on, disabled, onPress, items }, "-" for a line, { head }. */
  const menuList = component(({ items, onDone }, me) =>
    box("p-1 overflow-y-auto max-h-[420]", {}, items.map((it, i) =>
      it === "-" ? box("h-px bg-line my-1")
        : it.head ? box("px-3 pt-2 pb-1", {}, heading(it.head))
          : box(cx(OPTION, it.tone && "tone-" + it.tone, me.sub === i && "bg-hover"), {
            key: it.label, role: "menuitem", label: it.label, on: it.on, disabled: it.disabled,
            onHover: (over) => over && (me.sub = it.items ? i : null),
            onSteer: (way) => (way === "right" && it.items ? ((me.sub = i), true) : false),
            onPress: () => (it.items ? (me.sub = i) : (onDone(), it.onPress?.())),
          },
            it.icon && icon(it.icon, "md", it.tone ? "" : QUIET), text(it.label, "flex-1"), it.detail && text(it.detail, cx(QUIET, "nowrap")), it.keys && text(it.keys, cx(QUIET, "nowrap")),
            it.on !== undefined && (it.on ? icon("check", "sm", "text-accent focus:text-black") : box("size-icon-sm")),
            it.items && icon("right", "sm", QUIET),
            it.items && me.sub === i && box(PANEL, { over: { to: "right", gap: 2 }, solid: true, onBack: () => (me.sub = null), onOutside: onDone, onSteer: (way) => way === "left" && ((me.sub = null), true) }, menuList({ items: it.items, onDone }))))));
  /** A menu below a button. Takes everything a button does. */
  const dropdown = component(({ items, align = "start", ...p }, me) => {
    const close = () => (me.open = false);
    return box("w-fit", {},
      button({ iconEnd: p.label ? "down" : undefined, ...p, on: me.open || p.on, onPress: () => (me.open = !me.open) }),
      me.open && box(PANEL, { over: { to: "below", align }, solid: true, onBack: close }, menuList({ items, onDone: close })));
  });
  /** The same menu where the right button was pressed. */
  const context = component(({ items, cls, kids, ...p }, me) =>
    box(cls || "", { ...p, onContext: (e) => (me.at = [e.x, e.y]) }, kids,
      me.at && box(PANEL, { key: me.at.join(), over: { to: "below", gap: 0, point: me.at }, solid: true, onBack: () => (me.at = null) }, menuList({ items, onDone: () => (me.at = null) }))));

  // ------------------------------------------------------------- choices
  const CHOICE = "flex items-center gap-3 min-h-[28] rounded-md off:opacity-40 w-fit";
  const checkbox = ({ label, on, mixed, tone, onChange, ...p }) =>
    box(cx(CHOICE, tone && "tone-" + tone), { role: "checkbox", label, on: on || mixed, value: mixed ? "partly" : undefined, ...p, onPress: () => onChange?.(!on) },
      box(cx("size-[20] shrink-0 rounded-md bg-ink-1 border-[1.5] hover:border-bone-3 on:bg-red-3 on:border-red-3 on:hover:bg-red-4 on:hover:border-red-4 items-center justify-center", tone && !on ? "border-tone-solid" : "border-ink-7"), {},
        (on || mixed) && icon(mixed ? "minus" : "check", "sm", "text-bone-4")),
      label && text(label));
  const radio = ({ label, on, tone, onChange, ...p }) =>
    box(cx(CHOICE, tone && "tone-" + tone), { role: "radio", label, on, ...p, onPress: () => !on && onChange?.(true) },
      box(cx("size-[20] shrink-0 rounded-full bg-ink-1 border-[1.5] hover:border-bone-3 on:bg-red-3 on:border-red-3 on:hover:bg-red-4 on:hover:border-red-4 items-center justify-center", tone && !on ? "border-tone-solid" : "border-ink-7"), {},
        box("size-2 rounded-full bg-bone-4 opacity-0 scale-20 on:opacity-100 on:scale-100")),
      label && text(label));
  const radios = ({ value, options, onChange, row: across, ...p }) =>
    box(across ? "flex flex-wrap gap-x-6 gap-y-2" : "gap-1", {}, optionsOf(options).map((o) => radio({ ...p, key: String(o.value), label: o.label, on: o.value === value, disabled: p.disabled || o.disabled, onChange: () => onChange?.(o.value) })));
  const toggle = ({ label, on, onChange, ...p }) =>
    box(CHOICE, { role: "switch", label, on: !!on, ...p, onPress: () => onChange?.(!on) }, knob(), label && text(label));
  /** The moving part of a switch. Reads its state from the control around it. */
  const knob = () =>
    box("w-10 h-[22] shrink-0 rounded-full bg-ink-4 border border-ink-6 hover:border-bone-1 on:bg-red-3 on:border-red-3 on:hover:bg-red-4 on:hover:border-red-4 duration-base", {},
      box("absolute left-[3] top-[3] size-4 rounded-full bg-bone-1 on:bg-bone-4 on:move-x-[18] duration-base"));
  /** One of a few, all in sight. Left and right change it. */
  const segmented = ({ value, options, onChange, size = "md", block, name, ...p }) => {
    const list = optionsOf(options), at = list.findIndex((o) => o.value === value);
    const go = (to) => list[to] && !list[to].disabled && to !== at && onChange?.(list[to].value);
    return box(cx("flex gap-0.5 p-[3] rounded-lg bg-ink-1 border border-ink-5 off:opacity-40", block ? "w-full" : "w-fit"), {
      role: "radiogroup", label: name, value: list[at]?.label, ...p, focus: true,
      onSteer: (way) => (way === "left" || way === "right" ? (go(clampTo(at + (way === "left" ? -1 : 1), 0, list.length - 1)), true) : false),
    },
      list.map((o, i) => box(cx("flex items-center justify-center gap-1.5 rounded-md leading-none nowrap bg-clear text-dim hover:text-fg on:bg-ink-5 on:text-bone-4 on:font-medium off:opacity-40", block && "flex-1", size === "sm" ? "h-[26] px-2 text-sm" : "h-[34] px-3"),
        { key: String(o.value), role: "radio", label: o.label, skip: true, on: i === at, disabled: p.disabled || o.disabled, onPress: () => go(i) }, o.icon && icon(o.icon, "sm"), o.label && !o.bare && text(o.label))));
  };
  /** One of many, one at a time: ‹ value ›. */
  const stepper = ({ value, options, onChange, round: around = true, name, cls, ...p }) => {
    const list = optionsOf(options), at = list.findIndex((o) => o.value === value);
    const go = (by) => {
      const to = around ? (at + by + list.length) % list.length : clampTo(at + by, 0, list.length - 1);
      if (to !== at) onChange?.(list[to].value);
      return true;
    };
    const arrow = (by) => button({ icon: by < 0 ? "left" : "right", name: by < 0 ? "Previous" : "Next", variant: "ghost", size: "sm", skip: true, disabled: p.disabled || (!around && !list[at + by]), onPress: () => go(by) });
    return box(cx("flex items-center gap-1 rounded-md w-fit", cls), { role: "spinbutton", label: name, value: list[at]?.label, ...p, focus: true, onSteer: (way) => (way === "left" || way === "right" ? go(way === "left" ? -1 : 1) : false) },
      arrow(-1), box("", {}, text(list[at]?.label ?? "Custom", "text-center"), list.map((o) => box("h-0 overflow-hidden", { key: "w" + o.value }, text(o.label, "nowrap")))), arrow(1));
  };
  const slider = component(({ value, min: least = 0, max: most = 1, step = (most - least) / 20, onChange, tone, ticks, cls, ...p }, me) => {
    const set = (v) => {
      v = clampTo(+(least + round((v - least) / step) * step).toFixed(6), least, most);
      if (v !== value) onChange?.(v);
    };
    const to = (e) => set(least + ((e.x - e.node.ax - 5) / (e.node.w - 10)) * (most - least));
    return box(cx("h-5 rounded-sm off:opacity-40 ring-none", tone && "tone-" + tone, cls), {
      role: "slider", value, ...p, drag: { start: to, move: to },
      onSteer: (way) => (way === "left" || way === "right" ? (set(value + (way === "left" ? -step : step)), true) : false),
      onKey: (e) => (e.key === "Home" ? (set(least), true) : e.key === "End" ? (set(most), true) : false),
      draw(P, x, y, w, h, look) {
        const at = look.ease("at", (value - least) / (most - least), 60), cx_ = x + at * (w - 10), mid = y + h / 2;
        const bright = look.mask & (STATES.hover | STATES.focus | STATES.active);
        P.box(x, mid - 2, w, 4, look.paint("ink-5"), { r: 2 });
        P.box(x, mid - 2, cx_ - x + 5, 4, look.paint(tone ? "tone-solid" : "red-3"), { r: 2 });
        if (ticks) for (let i = 0; i <= ticks; i++) P.box(x + 4.5 + ((w - 10) * i) / ticks, mid + 9, 1, 4, look.paint("ink-6"));
        if (look.mask & STATES.focus) P.box(cx_ - 4, y - 4, 18, h + 8, null, { r: 5, edge: 2, line: look.paint("bone-3") });
        P.box(cx_ - 2, y, 14, h, look.paint("page"), { r: 3 });
        P.box(cx_, y, 10, h, look.paint(bright ? "white" : "bone-3"), { r: 2 });
      },
    });
  });

  // ------------------------------------------------------------- tabs
  /** variant: line, pill, side. Left and right (or up and down) change it. */
  const tabs = ({ value, options, onChange, variant = "line", name, ...p }) => {
    const list = optionsOf(options), at = list.findIndex((o) => o.value === value), side = variant === "side";
    const steps = side ? { up: -1, down: 1 } : { left: -1, right: 1 };
    const go = (by) => {
      let to = at + by;
      while (list[to]?.disabled) to += by;
      if (!list[to]) return false;
      onChange?.(list[to].value);
      return true;
    };
    return box(cx(side ? "border-l" : variant === "line" ? "flex gap-5 border-b" : "flex gap-1", "ring-none shrink-0"), { role: "tablist", label: name, value: list[at]?.label, ...p, focus: true, onSteer: (way) => (steps[way] ? go(steps[way]) || !side : false) },
      list.map((o, i) => box(cx("flex items-center gap-2 leading-tight nowrap text-dim hover:text-fg on:text-fg off:opacity-40", variant === "pill" ? "h-[34] px-3 rounded-md bg-clear hover:bg-hover on:bg-ink-5 on:text-bone-4" : side ? "py-2 px-4 -ml-px" : "pt-2 pb-3"),
        { key: String(o.value), role: "tab", label: o.label, skip: true, on: i === at, disabled: p.disabled || o.disabled, onPress: () => i !== at && onChange?.(o.value) },
        o.icon && icon(o.icon, "md"), text(o.label), o.count !== undefined && count(o.count),
        variant !== "pill" && box(cx("absolute bg-red-3 opacity-0 on:opacity-100", side ? "left-0 inset-y-0 w-0.5" : "inset-x-0 bottom-0 h-0.5")),
      )),
      box("absolute inset-0 rounded-md opacity-0 focus:opacity-100", { draw(P, x, y, w, h, look) {
        // The ring goes around the tab in use, not around the whole list.
        const t = look.memo.home.node?.kids[at];
        if (t && look.mask & STATES.focus) P.box(t.ax - (variant === "line" ? 8 : 0), t.ay, t.w + (variant === "line" ? 16 : 0), t.h - (variant === "line" ? 4 : 0), null, { r: 4, edge: 2, line: look.paint("bone-3") });
      } }));
  };

  // ------------------------------------------------------------- text and rows
  const heading = (str) => text(str, "text-xs font-medium tracking-label uppercase text-red-4 leading-tight");
  const title = (str, cls = "") => text(str, cx("text-2xl font-medium tracking-title uppercase leading-none", cls));
  const rule = (label, down) =>
    label ? box("flex items-center gap-3 text-sm text-dim", {}, box("flex-1 h-px bg-line"), text(label), box("flex-1 h-px bg-line")) : box(down ? "w-px self-stretch bg-line" : "h-px bg-line");
  /** A line of a list. With `onPress` it turns to bone under the focus. */
  const row = ({ label, detail, icon: mark, iconEnd, on, size = "md", tone, onPress, end, cls, ...p }) =>
    box(cx("flex items-center gap-3 px-3 py-1.5 min-h-control-md rounded-md leading-tight ring-none off:opacity-40", tone && "tone-" + tone, size === "lg" && "text-xl", onPress ? "text-tone-text bg-clear hover:bg-hover active:bg-press on:text-red-4 focus:bg-bone-3 focus:text-black" : "", cls),
      onPress ? { role: "button", label, on, ...p, onPress } : p,
      mark && icon(mark, "md", QUIET), text(label, "flex-1"), detail !== undefined && detail !== "" && text(detail, cx(QUIET, "text-right shrink")), end, iconEnd && icon(iconEnd, "sm", QUIET));
  const card = nest(({ title: head, action, foot, onPress, on, cls, kids, ...p }) =>
    box(cx("rounded-lg bg-ink-2 border border-line overflow-hidden ring-none", onPress && "hover:bg-ink-3 focus:border-bone-3 focus:border-2 on:border-bone-3 on:border-2 off:opacity-40", cls), onPress ? { role: "button", label: typeof head === "string" ? head : undefined, on, ...p, onPress } : p,
      head && box("flex items-center justify-between gap-3 px-4 py-3 border-b", {}, typeof head === "string" ? text(head, "font-medium flex-1") : head, action),
      kids.length > 0 && box("p-4 gap-3", {}, kids),
      foot && box("flex justify-end gap-2 px-4 py-3 border-t", {}, foot)));
  /** A line that opens. */
  const fold = component(({ label, open, kids, disabled }, me) => {
    me.open ??= !!open;
    return box("border-b", {},
      box("flex items-center justify-between gap-3 min-h-[48] py-2 font-medium off:opacity-40 rounded-md ring-in", { role: "button", label, disabled, value: me.open ? "open" : "closed", onPress: () => (me.open = !me.open) },
        text(label, "flex-1"), icon(me.open ? "up" : "down", "md", "text-dim hover:text-fg")),
      me.open && box("pb-4 gap-2 text-bone-2 enter-down", {}, kids));
  });
  const crumbs = (list) =>
    box("flex flex-wrap items-center gap-x-1.5 gap-y-1", {}, list.map((c, i) => [
      i > 0 && icon("right", 14, "text-faint"),
      i < list.length - 1 ? box("text-dim hover:text-fg rounded-sm", { key: c.label, role: "link", label: c.label, onPress: c.onPress || (() => {}) }, text(c.label)) : text(c.label),
    ]));
  /** columns: { key, label, end, show, width }. Heads sort when `onSort` is there. */
  const table = ({ columns, rows, sort, onSort, chosen, onChoose, cls }) => {
    const cols = `grid grid-cols-[${columns.map((c) => c.width || "1fr").join("_")}]`,
      cell = (c, kid) => box(cx("px-3 justify-center min-w-0", c.end && "items-end"), {}, kid);
    return box(cx("min-w-0", cls), {},
      box(cx(cols, "h-control-md border-b text-sm font-medium"), {}, columns.map((c) => cell(c, onSort && c.sort !== false
        ? box(cx("flex items-center gap-1 rounded-sm", sort?.key === c.key ? "text-fg" : "text-dim hover:text-fg"), { role: "columnheader", label: c.label, value: sort?.key === c.key ? (sort.down ? "falling" : "rising") : undefined, onPress: () => onSort({ key: c.key, down: sort?.key === c.key && !sort.down }) }, text(c.label), sort?.key === c.key ? icon(sort.down ? "down" : "up", 14) : c.end ? null : box("size-[14]"))
        : text(c.label, "text-dim")))),
      rows.map((r, i) => box(cx(cols, "min-h-control-md border-b ring-in bg-clear hover:bg-hover on:bg-ink-4"), { key: r.id ?? i, ...(onChoose ? { role: "row", label: String(r[columns[0].key]), on: chosen === (r.id ?? i), onPress: () => onChoose(r.id ?? i) } : { solid: true }) },
        columns.map((c) => cell(c, c.show ? c.show(r[c.key], r) : text(r[c.key], c.end ? "tabular" : ""))))));
  };

  // ------------------------------------------------------------- small signs
  /** variant: soft, solid, line. */
  const badge = ({ label, tone, variant = "soft", icon: mark }) =>
    box(cx("flex items-center gap-1 h-[22] px-2 rounded-md text-xs font-medium leading-none nowrap w-fit shrink-0", tone && "tone-" + tone, { soft: "bg-tone-fill text-tone-text", solid: "bg-tone-solid text-black", line: "border border-tone-line text-tone-text" }[variant]), {}, mark && icon(mark, 14), text(label));
  const count = (n) => box("h-5 min-w-[20] px-1.5 rounded-full bg-red-3 text-white text-xs font-bold leading-none items-center justify-center shrink-0", {}, text(n > 99 ? "99+" : n, "tabular"));
  const tag = ({ label, icon: mark, on, onPress, onRemove, disabled, ...p }) =>
    box(cx("flex items-center gap-1 h-7 px-3 rounded-full text-sm leading-none nowrap border border-ink-6 shrink-0 off:opacity-40", onPress && "bg-clear hover:bg-hover hover:border-ink-7 on:bg-bone-3 on:border-bone-3 on:text-black", onRemove && "pr-1"), { ...p, disabled, ...(onPress ? { role: "button", label, on, onPress } : {}) },
      mark && icon(mark, "sm"), text(label),
      onRemove && box("size-5 rounded-full items-center justify-center text-dim hover:bg-bone-3 hover:text-black focus:bg-bone-3 focus:text-black ring-none", { role: "button", label: "Remove " + label, onPress: onRemove }, icon("close", 12)));

  // ------------------------------------------------------------- progress
  const BAR = { sm: 4, md: 8, lg: 16 };
  /** `other` compares: more shows in brass, less in red. `wait` has no end in sight. */
  const bar = ({ value = 0, max: most = 1, other, tone, size = "md", wait, cls }) =>
    box(cx(`h-[${BAR[size]}]`, tone && "tone-" + tone, cls), { draw(P, x, y, w, h, look) {
      const r = size === "lg" ? 4 : size === "sm" ? 2 : 2, part = (v) => clampTo(v / most, 0, 1);
      P.box(x, y, w, h, look.paint("ink-5"), { r });
      if (wait) {
        const t = (look.spin() * 0.75) % 1.35, a = clampTo(t - 0.35, 0, 1), b = clampTo(t, 0, 1);
        return b > a && P.box(x + a * w, y, (b - a) * w, h, look.paint("tone-solid"), { r });
      }
      const from = look.ease("from", part(other === undefined ? value : min(value, other)), 180), to = look.ease("to", part(other === undefined ? value : max(value, other)), 180);
      if (to > from + 0.001) P.box(x, y, to * w, h, look.paint(other > value ? "brass-3" : "error-3"), { r });
      if (from > 0.001) P.box(x, y, from * w, h, look.paint("tone-solid"), { r: to > from + 0.001 ? [r, 0, 0, r] : r });
      if (to > from + 0.001 && from > 0.001) P.box(x + from * w - 1, y, 2, h, look.paint("page"));
    } });
  /** Small whole numbers. Those below nothing count in red outlines. */
  const pips = ({ value = 0, other, of = 5, tone, size = 8 }) =>
    box(cx("flex gap-[3]", tone && "tone-" + tone), {}, Array.from({ length: of }, (_, i) => {
      const less = (v) => v < 0 && i < -v, on = (v) => i < v, to = other ?? value;
      const look = to < 0 || value < 0
        ? less(to) && less(value) ? "border-[1.5] border-error-3" : less(to) ? "bg-error-3" : less(value) ? "bg-brass-3" : on(to) ? "bg-brass-3" : "bg-ink-5"
        : on(value) && on(to) ? "bg-tone-solid" : on(to) ? "bg-brass-3" : on(value) ? "bg-error-3" : "bg-ink-5";
      return box(cx("flex-1 rounded-[1.5]", `h-[${size}]`, look), { key: i });
    }));
  const dial = ({ value = 0, size = 56, tone, label }) =>
    box(cx(`size-[${size}] items-center justify-center font-medium shrink-0`, `text-[${round(size * 0.27)}]`, tone && "tone-" + tone), { draw: (P, x, y, w, h, look) => P.arc(x, y, w, max(3, w * 0.08), 0, look.ease("v", clampTo(value, 0, 1), 180), look.paint("tone-solid"), look.paint("ink-5")) }, text(label ?? round(value * 100), "tabular leading-none"));
  const skeleton = (cls = "h-4 w-full") =>
    box(cx("rounded-md", cls), { draw: (P, x, y, w, h, look) => P.sheen(x, y, w, h, 4, look.paint("ink-3"), look.paint("ink-5"), (look.spin() * 0.6) % 1) });
  const SIGNED = (v) => (v > 0 ? "+" + v : v < 0 ? "−" + -v : "0");
  /** A name, a number and what the number would become. */
  const stat = ({ label, value, other, show = String, better = 1, children, cls }) => {
    const d = other === undefined ? 0 : (other - value) * better;
    return box(cx("gap-1.5 leading-tight", cls), {},
      box("flex gap-2 items-baseline", {}, text(label, "flex-1"),
        text(show(other ?? value), cx("font-medium tabular text-right", d > 0 ? "text-brass-4" : d < 0 ? "text-error-4" : ""))),
      children);
  };

  // ------------------------------------------------------------- what comes on top
  const DIALOG = { sm: "max-w-[340]", md: "max-w-[440]", lg: "max-w-[680]" };
  /** Shows while `open`. actions: button properties. The last one is the main one. */
  const dialog = nest(({ open, title: head, icon: mark, tone, size = "md", actions = [], onClose, kids }) =>
    open && box(cx("items-center justify-center p-4 bg-veil enter-fade", tone && "tone-" + tone), { over: { fill: true }, solid: true, onBack: onClose, onPress: null },
      box("absolute inset-0", { onPress: onClose, focus: false, skip: true, role: "veil", label: "Close behind" }),
      box(cx("w-full max-h-full rounded-xl bg-ink-1 border border-ink-5 shadow-3 enter-up", DIALOG[size]), { solid: true, label: head, role: "dialog" },
        box("flex items-center gap-3 pl-6 pr-4 pt-4 pb-2 shrink-0", {}, mark && icon(mark, "lg", "text-tone-solid"), text(head, "flex-1 text-xl font-medium leading-tight"), onClose && button({ icon: "close", name: "Close", variant: "ghost", onPress: onClose })),
        box("overflow-y-auto shrink", {}, box("px-6 pt-1 pb-5 gap-4 text-bone-2", {}, kids)),
        actions.length > 0 && box("flex flex-wrap justify-end gap-2 px-6 pt-2 pb-5 shrink-0", {}, actions.map((a, i) => button({ key: a.label, autofocus: i === actions.length - 1, ...a, onPress: () => (a.onPress?.(), a.stay || onClose?.()) }))))));
  const drawer = nest(({ open, title: head, side = "left", onClose, foot, kids, width: w = "w-[400]" }) =>
    open && box("bg-veil enter-fade", { over: { fill: true }, solid: true, onBack: onClose },
      box("absolute inset-0", { onPress: onClose, skip: true, role: "veil", label: "Close beside" }),
      box(cx("absolute inset-y-0 bg-page max-w-full duration-slow", w, side === "left" ? "left-0 border-r enter-left" : "right-0 border-l enter-right"), { solid: true },
        box("flex items-center gap-2 pl-7 pr-5 pt-6 pb-5 shrink-0", {}, title(head, "flex-1"), button({ icon: "close", name: "Close", variant: "ghost", onPress: onClose })),
        box("flex-1 overflow-y-auto", {}, box("px-4 pb-7 gap-1", {}, kids)),
        foot && box("px-7 py-4 shrink-0", {}, foot))));
  /** Any content beside a button. */
  const popover = component(({ button: b, to = "below", align = "start", kids, width: w = "w-[280]" }, me) => {
    const close = () => (me.open = false);
    return box("w-fit", {}, button({ ...b, on: me.open, onPress: () => (me.open = !me.open) }),
      me.open && box(cx(PANEL, w), { over: { to, align, gap: 6 }, solid: true, onBack: close }, box("p-4 gap-3", {}, typeof kids[0] === "function" ? kids[0](close) : kids)));
  });
  const alert = ({ title: head, body, tone = "info", onClose, action, shadow }) =>
    box(cx(`flex items-start gap-3 pl-4 pr-3 py-3 rounded-lg bg-tone-ground border border-tone-line leading-tight tone-${tone}`, shadow && "shadow-2"), { solid: !!shadow, role: "alert" },
      icon(SIGN[tone] || "info", "md", "text-tone-solid"),
      box("flex-1 gap-1", {}, head && text(head, "font-medium text-tone-text"), body && text(body)),
      action && button({ size: "sm", variant: "flat", tone, cls: "-my-1.5", ...action }),
      onClose && button({ icon: "close", name: "Dismiss", size: "sm", variant: "ghost", cls: "-my-1.5", onPress: onClose }));
  let notes = [], noted = 0;
  /** A notice that leaves by itself. */
  function toast(what) {
    const note = { id: ++noted, time: 4200, ...what };
    notes = [...notes.slice(-3), note];
    if (note.time) setTimeout(() => dismiss(note.id), note.time);
    ui.say?.({ p: { label: [note.title, note.body].filter(Boolean).join(". "), role: "notice" }, kids: [] });
    ui.update();
    return () => dismiss(note.id);
  }
  function dismiss(id) {
    notes = notes.filter((n) => n.id !== id);
    ui.update();
  }
  /** Where toasts appear. Put it once at the end of the page. */
  const toasts = () =>
    notes.length > 0 && box("justify-end items-end p-5 gap-2", { over: { fill: true, passive: true } }, notes.map((n) => box("w-[340] max-w-full enter-up", { key: n.id }, alert({ ...n, shadow: true, onClose: () => dismiss(n.id) }))));

  // ------------------------------------------------------------- slots
  const slotEdge = { allowed: "border-2 border-success-3", invalid: "border-2 border-error-3" };
  /**
   * A place for a thing. state: allowed, invalid, locked. Marks: count, wear,
   * hint, worn, fresh, cool. `empty` is the mark of what belongs here.
   */
  function slot({ thing: what, kind, size = "md", state, on, worn, fresh, count: n, wear, hint, cool, empty, over, lifted, label, disabled, cls, onPress, fill, ...p }) {
    const px = THEME.slot[size], locked = state === "locked", part = what ? 0.8 : 0.66, control = !!(onPress || p.drag || p.focus);
    const ground = state === "allowed" ? "bg-success-1/60" : state === "invalid" ? "bg-error-1/60" : what ? "bg-ink-2" : "bg-ink-1";
    const sign = (cls_, name) => box(cx("absolute top-[5] right-[5] size-4 rounded-full text-black items-center justify-center", cls_), {}, icon(name, 11));
    return box(cx(fill ? "w-full aspect-square" : `size-[${px}]`, "shrink-0 rounded-lg off:opacity-35", ground, state === "barred" && "opacity-30", cls), {
      role: "slot", label, on, disabled: disabled || locked, ...p, onPress,
      draw(P, x, y, w, h, look) {
        const r = 6, lit = look.ease("lit", look.mask & (STATES.hover | STATES.focus) && !(look.mask & STATES.off) ? 1 : 0, 90);
        if (what && !lifted) {
          const c = look.paint(kind ? "kind-" + kind : "ink-5"), a = kind ? 1 : 0.6;
          P.glow(x, y, w, h, r, [c[0], c[1], c[2], (0.82 + 0.18 * lit) * a], [c[0], c[1], c[2], (0.16 + 0.14 * lit) * a], [0.5, 1.1, 1.05, 1.05]);
        } else {
          // Empty: only a breath of the colour of its kind.
          if (kind) {
            const c = look.paint("kind-" + kind);
            P.glow(x, y, w, h, r, [c[0], c[1], c[2], 0.26 + 0.2 * lit], [c[0], c[1], c[2], 0.02], [0.5, 1.15, 1.05, 0.95]);
          }
          if (lit) P.box(x, y, w, h, look.paint("bone-3/6"), { r });
        }
        // Light from above, as on everything she carries.
        P.box(x + 1, y + 1, w - 2, h * 0.45, [1, 1, 1, what ? 0.07 : 0.025], { to: [1, 1, 1, 0], r: [r - 1, r - 1, 0, 0] });
      },
    },
      box("absolute inset-0 items-center justify-center", {}, box("hover:scale-106 active:scale-96 duration-base", {},
        locked ? icon("lock", max(16, round(px * 0.3)), "text-ink-7")
          : what ? box(cx("w-full items-center justify-center", lifted && "opacity-20"), { }, picture(what, px, part, fill))
            : empty && box(state === "allowed" ? "text-success-4" : state === "invalid" ? "text-error-4" : "text-bone-3 opacity-55 hover:opacity-85 on:opacity-85", {}, picture(empty, px, part, fill, true)))),
      cool > 0 && box("absolute inset-0", { draw: (P, x, y, w, h) => P.pie(x, y, w, h, 6, cool, [0, 0, 0, 0.68]) }),
      hint && text(hint, "absolute left-[7] top-[5] text-xs font-medium leading-none text-bone-2 text-shadow"),
      n !== undefined && text(n, "absolute right-[7] bottom-[6] text-sm font-bold leading-none tabular text-shadow"),
      wear !== undefined && box(cx("absolute left-[6] right-[6] bottom-[5] h-[3]", wear < 0.25 ? "tone-error" : wear < 0.5 ? "tone-warning" : ""), { draw(P, x, y, w, h, look) {
        P.box(x, y, w, h, [0, 0, 0, 0.6], { r: 1 });
        P.box(x, y, max(2, w * wear), h, look.paint("tone-solid"), { r: 1 });
      } }),
      state === "invalid" ? sign("bg-error-3", "close") : state === "allowed" && what ? sign("bg-success-3", "check") : worn ? sign("bg-bone-3", "check") : fresh && box("absolute top-[7] right-[7] size-2 rounded-full bg-brass-3"),
      box(cx("absolute inset-0 rounded-lg", slotEdge[state] || cx("border border-line on:border-2 on:border-bone-3", control && "hover:border-bone-1 on:hover:border-bone-3"), over && "border-[3]")));
  }
  /** The picture of a slot follows the size the slot really has. */
  const picture = (name, px, part, fill, empty) =>
    fill
      ? box(`size-[${round(px * part)}]`, { draw(P, x, y, w, h, look) {
        let n = look.memo.node;
        while (n && n.p.role !== "slot") n = n.parent;
        const s = n ? n.w * part : w;
        P[empty ? "mark" : "thing"](name, x + (w - s) / 2, y + (h - s) / 2, s, look.color);
      } })
      : (empty ? mark : thing)(name, round(px * part));
  const slots = nest(({ size = "md", cols, gap = "1.5", kids }) =>
    box(cx(cols ? `grid grid-cols-${cols}` : `grid grid-cols-[fill_${THEME.slot[size]}]`, `gap-${gap}`), {}, kids));

  let carried = null;
  /** What makes a slot's thing movable. `drop` gets the id of the slot below. */
  function carry({ id, thing: what, kind, size = "md", drop, lift, over: onOver }) {
    const under = (e) => ui.under(e.x, e.y).find((n) => n.p.place !== undefined)?.p.place ?? null;
    return {
      wait: 5,
      start(e) {
        carried = { id, thing: what, kind, size, x: e.x, y: e.y, over: null };
        lift?.(id);
      },
      move(e) {
        if (!carried) return;
        const to = under(e);
        Object.assign(carried, { x: e.x, y: e.y });
        if (to !== carried.over) onOver?.((carried.over = to));
      },
      end(e) {
        const was = carried;
        carried = null;
        if (was) drop?.(e.cancelled ? null : under(e), was);
      },
    };
  }
  /** What hangs at the pointer. Put it once at the end of the page. */
  const carrying = () => {
    if (!carried) return null;
    const px = THEME.slot[carried.size];
    return box("", { over: { point: [carried.x - px / 2, carried.y - px / 2], gap: 0, to: "below", passive: true } }, box("rounded-lg shadow-2 scale-84", {}, slot({ thing: carried.thing, kind: carried.kind, size: carried.size })));
  };
  /** Everything there is to know about a thing: name, kind, numbers. */
  const itemcard = ({ name, type: what, kind, rows = [], foot, cls }) =>
    box(cx("w-[248] rounded-lg bg-ink-1 border border-ink-5 overflow-hidden", cls), {},
      box("px-4 py-3 gap-0.5 leading-tight", { draw(P, x, y, w, h, look) {
        const c = look.paint(kind ? "kind-" + kind : "ink-5");
        P.box(x, y, w, h, [c[0], c[1], c[2], 0.85], { to: [c[0], c[1], c[2], 0.25], angle: 1.75 });
      } }, text(name, "text-lg font-medium"), what && text(what, "text-sm text-bone-3/80")),
      rows.length > 0 && box("grid grid-cols-[1fr_auto_auto] gap-x-2 gap-y-1.5 px-4 py-3 leading-tight", {}, rows.map((r) => [
        text(r.label, "", { key: r.label }), text(r.show || r.value, "font-medium tabular text-right", { key: r.label + "v" }),
        text(r.diff ? SIGNED(r.diff) : "", cx("text-sm tabular text-right min-w-[30]", r.diff > 0 === !r.less ? "text-brass-4" : "text-error-4"), { key: r.label + "d" }),
      ])),
      foot && box("px-4 pb-4 gap-2", {}, foot));

  // ------------------------------------------------------------- keys and controllers
  const CAP = "flex items-center justify-center shrink-0 text-sm font-medium leading-none nowrap text-[#efe8d8]";
  const ARROW = { "←": "arrow-left", "→": "arrow-right", "↑": "arrow-up", "↓": "arrow-down" };
  const capped = (r, low = 3) => (P, x, y, w, h, look) => {
    P.box(x, y, w, h, look.paint("#15130f"), { r, edge: 1, line: look.paint("#56503f") });
    P.box(x + 1, y + 1, w - 2, h - 2 - low, look.paint("#403c35"), { to: look.paint("#2a2722"), r: r - 1 });
    P.box(x + 3, y + 1, w - 6, 1, [1, 1, 1, 0.18]);
  };
  const key = (label) => box(cx(CAP, "h-[30] min-w-[30] px-2 pb-[3]"), { draw: capped(5) }, ARROW[label] ? icon(ARROW[label], 16) : text(label));
  const FACE = { xbox: ["#7fc45a", "#e0564a", "#5aa0e0", "#e6bd45"], sony: ["#8fb2ea", "#e0564a", "#dd8fc0", "#6cc7a8"] };
  const SHAPES = ["M7 7l10 10M17 7L7 17", "M12 6.4a5.6 5.6 0 1 0 0 11.2 5.6 5.6 0 0 0 0-11.2z", "M7 7h10v10H7z", "M12 6l6 10.6H6z"];
  const CROSS = "M9 3h6v6h6v6h-6v6H9v-6H3V9h6z", ARMS = { 12: "M9 3h6v6H9z", 13: "M9 15h6v6H9z", 14: "M3 9h6v6H3z", 15: "M15 9h6v6h-6z" };
  const stroked = (name, d, width = 2.2) => (P, x, y, w, h, color) => P.picture("s " + name, x, y, w, h, (ink) => {
    ink.scale(w / 24, h / 24);
    ink.lineWidth = width;
    ink.strokeStyle = "#fff";
    ink.stroke(new Path2D(d));
  }, color);
  const filled = (name, d) => (P, x, y, w, h, color) => P.picture("f " + name, x, y, w, h, (ink) => {
    ink.scale(w / 24, h / 24);
    ink.fillStyle = "#fff";
    ink.fill(new Path2D(d));
  }, color);
  /** A controller button by its number. */
  function pad(i, family = "xbox", name = "") {
    const plate = (r) => (P, x, y, w, h, look) => P.box(x, y, w, h, look.paint("#3a3731"), { to: look.paint("#1f1d19"), r, edge: 1, line: look.paint("#56503f") });
    if (i < 4) return box(cx(CAP, "size-[30] font-bold", `text-[${FACE[family][i]}]`), { draw(P, x, y, w, h, look) {
      P.box(x, y, w, h, look.paint("#24221e"), { r: 15, edge: 1, line: look.paint("#56503f") });
      if (family === "sony") stroked("shape" + i, SHAPES[i])(P, x + 5, y + 5, 20, 20, look.color);
    } }, family !== "sony" && text(name));
    if (i < 6) return box(cx(CAP, "h-[24] min-w-[44] px-2"), { draw: plate(i === 4 ? [12, 5, 5, 5] : [5, 12, 5, 5]) }, text(name));
    if (i < 8) return box(cx(CAP, "h-[30] min-w-[40] px-2"), { draw: plate([12, 12, 5, 5]) }, text(name));
    if (i > 11 && i < 16) return box("size-[32] shrink-0", { draw(P, x, y, w, h, look) {
      filled("cross", CROSS)(P, x, y, w, h, look.paint("#4a453a"));
      filled("arm" + i, ARMS[i])(P, x, y, w, h, look.paint("bone-3"));
    } });
    if (i === 10 || i === 11) return box(cx(CAP, "size-[30] text-xs"), { draw(P, x, y, w, h, look) {
      P.box(x, y, w, h, look.paint("#171613"), { r: 15, edge: 1, line: look.paint("#56503f") });
      P.box(x + 4, y + 4, w - 8, h - 8, look.paint("#35322c"), { r: 11 });
    } }, text(name));
    const sign = family === "xbox" && { 8: "M5 5h9v9H5zM10 14v5h9v-9h-5", 9: "M5 7h14M5 12h14M5 17h14" }[i];
    return box(cx(CAP, "h-[24] min-w-[34] px-2"), { draw(P, x, y, w, h, look) {
      plate(12)(P, x, y, w, h, look);
      if (sign) stroked("pad" + i, sign, 2)(P, x + w / 2 - 9, y + 3, 18, 18, look.color);
    } }, !sign && text(name));
  }
  /** What to press and what it does. */
  const prompt = ({ cap, label, note, onPress, cls, ...p }) =>
    box(cx("flex items-center gap-3 min-h-control-md px-2 rounded-md text-shadow nowrap", cls), onPress ? { role: "button", label, onPress, ...p } : {}, cap, label && text(label), note && text(note, "text-sm text-bone-2"));
  /** Choices in a ring, for a hand that has no pointer: held open, pointed at, let go. The first
   * stands at the top and the others follow with the clock. `at` is the one pointed at. */
  const wheel = ({ options, at = null, onPick, size = 380, cls, ...p }) => {
    const list = optionsOf(options), part = 1 / list.length, thick = size * 0.28, middle = (size - thick) / 2, gap = 2 / (Math.PI * size);
    return box(cx(`size-[${size}] shrink-0`, cls), { ...p, draw(P, x, y, w, h, look) {
      const inner = w - 2 * thick - 8;
      list.forEach((o, i) => {
        const from = (i - 0.5) * part, lit = i === at && !o.disabled;
        P.arc(x, y, w, thick, from + gap, part - 2 * gap, look.paint(lit ? "tone-solid" : "ink-1/80"));
        if (o.on) P.arc(x + (w - inner) / 2, y + (h - inner) / 2, inner, 3, from + gap * 3, part - gap * 6, look.paint("brass-4"));
      });
    } }, list.map((o, i) => {
      const a = i * part * 2 * Math.PI, wide = Math.min(104, size * 0.27), high = size * 0.18;
      return box(cx(`absolute left-[${round(size / 2 + Math.sin(a) * middle - wide / 2)}] top-[${round(size / 2 - Math.cos(a) * middle - high / 2)}] w-[${round(wide)}] h-[${round(high)}] items-center justify-center gap-1.5 rounded-md text-center leading-tight off:opacity-35`, i === at && !o.disabled ? "text-black" : "text-bone-4"),
        { key: String(o.value), role: "button", label: o.label, on: o.on, disabled: o.disabled, skip: true, onPress: () => onPick?.(o.value) },
        o.mark ? mark(o.mark, 26) : o.icon && icon(o.icon, 24), text(o.label, "text-sm font-medium"));
    }));
  };
  const MOUSE = {
    body: "M24 3a18 18 0 0 1 18 18v22a18 18 0 0 1-36 0V21A18 18 0 0 1 24 3zM6 26h36M24 3v23",
    left: "M23 4v21H7V21A17 17 0 0 1 23 4z", right: "M25 4v21h16V21A17 17 0 0 0 25 4z", turn: "M18 39l-5 5 5 5M30 39l5 5-5 5M14 44h20",
    wheel: "M24 10v10", roll: "M18 38l6-6 6 6M18 46l6 6 6-6",
  };
  const mouse = (part, size = 64) =>
    box(`w-[${size * 0.75}] h-[${size}] shrink-0`, { draw(P, x, y, w, h, look) {
      P.picture("mouse " + part, x, y, w, h, (ink) => {
        ink.scale(w / 48, h / 64);
        ink.fillStyle = "#1b1815";
        ink.fill(new Path2D(MOUSE.body.split("M6")[0]));
        ink.fillStyle = "#c8332a";
        if (part !== "wheel") ink.fill(new Path2D(MOUSE[part]));
        ink.strokeStyle = "#9d9581";
        ink.lineWidth = 2;
        ink.stroke(new Path2D(MOUSE.body));
        ink.strokeStyle = part === "wheel" ? "#e9695c" : "#e9e0cb";
        if (part === "wheel") (ink.lineWidth = 4), ink.stroke(new Path2D(MOUSE.wheel));
        ink.lineWidth = 2.2;
        ink.strokeStyle = "#e9e0cb";
        ink.stroke(new Path2D(part === "wheel" ? MOUSE.roll : MOUSE.turn));
      });
    } });
  const SHELL = "M106 48c30-6 58 0 94 0s64-6 94 0c36 5 50 34 66 92 14 52 12 92-10 98-24 6-40-30-62-52-8-7-16-10-28-10H140c-12 0-20 3-28 10-22 22-38 58-62 52-22-6-24-46-10-98 16-58 30-87 66-92z";
  const TOPS = {
    6: "M80 30c2-16 14-24 32-24 12 0 20 4 22 12l2 12z", 7: "M320 30c-2-16-14-24-32-24-12 0-20 4-22 12l-2 12z",
    4: "M66 50c6-12 20-16 40-16h38l2 12c-32 0-56 0-80 4z", 5: "M334 50c-6-12-20-16-40-16h-38l-2 12c32 0 56 0 80 4z",
  };
  const TOPBOX = { 6: [78, 4, 60, 28], 7: [262, 4, 60, 28], 4: [64, 32, 84, 20], 5: [252, 32, 84, 20] };
  /** The whole controller. `down` holds the pressed buttons, `chosen` one to point out, `axes` moves the sticks. */
  const gamepad = ({ family = "xbox", down, chosen, axes = () => [0, 0, 0, 0], width: wide = 320, faint }) =>
    box(cx(`w-[${wide}] h-[${wide * 0.625}] shrink-0`, faint && "opacity-45"), { draw(P, x, y, w, h, look) {
      const k = w / 400, sony = family === "sony", at = (a, b) => [x + a * k, y + b * k];
      const state = (i) => (down?.().has(i) ? "red-3" : i === chosen?.() ? "brass-3" : null);
      if (down) look.spin();
      const top = (i) => {
        const [bx, by, bw, bh] = TOPBOX[i];
        P.picture(`top${i} ${state(i)} ${wide}`, ...at(bx, by), bw * k, bh * k, (ink) => {
          ink.scale(k, k);
          ink.translate(-bx, -by);
          ink.fillStyle = state(i) ? THEME.color[state(i)] : "#2a2621";
          ink.strokeStyle = "#7d7462";
          ink.lineWidth = 1.5;
          ink.fill(new Path2D(TOPS[i]));
          ink.stroke(new Path2D(TOPS[i]));
        });
      };
      [6, 7, 4, 5].forEach(top);
      P.picture(`shell ${wide}`, x, y, w, h, (ink) => {
        ink.scale(k, k);
        const g = ink.createLinearGradient(0, 46, 0, 238);
        g.addColorStop(0, "#2a2621");
        g.addColorStop(1, "#12100e");
        ink.fillStyle = g;
        ink.strokeStyle = "#7d7462";
        ink.lineWidth = 1.5;
        ink.fill(new Path2D(SHELL));
        ink.stroke(new Path2D(SHELL));
      });
      const disc = (cx_, cy, r, fill, line) => P.box(...at(cx_ - r, cy - r), 2 * r * k, 2 * r * k, look.paint(fill), { r: r * k, edge: 1, line: look.paint(line) });
      const [lx, ly, dx, dy] = sony ? [154, 142, 104, 94] : [104, 94, 154, 142], a = axes();
      for (const [i, sx, sy, n] of [[10, lx, ly, 0], [11, 246, 142, 2]]) {
        disc(sx, sy, 25, "ink-0", "ink-6");
        disc(sx + (a[n] || 0) * 8, sy + (a[n + 1] || 0) * 8, 17, state(i) || "ink-5", "ink-7");
      }
      const s = 60 * k;
      filled("cross", CROSS)(P, ...at(dx - 30, dy - 30), s, s, look.paint("ink-6"));
      for (const i in ARMS) if (state(+i)) filled("arm" + i, ARMS[i])(P, ...at(dx - 30, dy - 30), s, s, look.paint(state(+i)));
      for (const [i, mx] of [[8, sony ? 142 : 163], [9, sony ? 242 : 221]]) P.box(...at(mx, sony ? 62 : 86), 16 * k, 10 * k, look.paint(state(i) || "ink-6"), { r: 5 * k });
      if (sony) P.box(...at(166, 60), 68 * k, 44 * k, look.paint("ink-1"), { r: 7 * k, edge: 1, line: look.paint("ink-6") });
      else disc(200, 66, 10, "ink-1", "ink-6");
      [[0, 24], [24, 0], [-24, 0], [0, -24]].forEach(([ox, oy], i) => {
        disc(296 + ox, 94 + oy, 12.5, state(i) || "ink-1", "ink-7");
        const c = state(i) ? [0, 0, 0, 1] : look.paint(FACE[family][i]), z = 18 * k;
        if (sony) stroked("shape" + i, SHAPES[i])(P, ...at(296 + ox - 9, 94 + oy - 9), z, z, c);
        else {
          const r = type.run("ABXY"[i], 700), size = 14 * k;
          P.text(r, 0, 1, x + (296 + ox) * k - (r.adv[0] * size) / 2, y + (94 + oy) * k + (type.cap(700) * size) / 2, size, c);
        }
      });
    } });

  return {
    icon, thing, mark, spinner, button, group, link, field, input, number, select, autocomplete, menuList, dropdown, context, checkbox, radio, radios, toggle, knob, segmented, stepper, slider,
    tabs, heading, title, rule, row, card, fold, crumbs, table, badge, count, tag, bar, pips, dial, skeleton, stat, signed: SIGNED, dialog, drawer, popover, alert, toast, toasts,
    slot, slots, carry, carrying, get carried() { return carried; }, itemcard, key, pad, prompt, wheel, mouse, gamepad, options: optionsOf,
  };
})();
