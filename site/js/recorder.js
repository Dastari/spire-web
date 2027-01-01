// Ten seconds of how the game ran, picture by picture, to save as a file or to copy.
// Developer, Performance. Nothing is wrapped and nothing is asked while it does not
// run, so it costs nothing then.
//
//   const rec = createRecorder(gl, { facts, state });
//   rec.start(); rec.begin(now); rec.span("city"); rec.end(); rec.note("gun shot");
//   rec.result; rec.summary();
//
// Times are milliseconds from the start of the recording. What a browser does not tell
// is null, never a guess. Times on the graphics card come some pictures late and are
// collected at the end. Every fourth picture is timed target by target, the others whole.
function createRecorder(gl, { facts, state, changed }) {
  const MOST = 2600, // pictures: ten seconds at 240 and some
    SPANS = ["input", "moving", "her", "breakables", "city", "interface", "sound", "preparing"],
    FIELDS = ["at", "called", "ended", "skipped", "draws", "triangles", "programs", "targets", "uploads", "uploaded", "asking", ...SPANS, "card"],
    F = Object.fromEntries(FIELDS.map((f, i) => [f, i])), W = FIELDS.length,
    PASSES = 30000, P = 6; // picture, target, program, processor, draws, card
  const rows = new Float64Array(MOST * W), passes = new Float32Array(PASSES * P);
  const clock = () => performance.now();
  let on = false, begun = 0, n = 0, m = 0, length = 0, inside = false, span = -1, since = 0,
    events = [], states = [], asked = [], undo = [], watchers = [], next = 0, pass = null, timer = null, split = false, lost = 0, left = 0, result = null;
  const used = new Set(), names = { targets: new Map(), programs: new Map() }, number = (map, key) => (map.has(key) ? map.get(key) : (map.set(key, map.size), map.size - 1));
  let target = null, program = null;

  // ---------------------------------------------------------------- the graphics card
  function ask(into) {
    if (!timer || asked.length > 4000) return null;
    const q = gl.createQuery();
    gl.beginQuery(timer.TIME_ELAPSED_EXT, q);
    asked.push([q, into]);
    return q;
  }
  let open = null;
  const answered = () => open && (gl.endQuery(timer.TIME_ELAPSED_EXT), (open = null));
  function leave() {
    if (pass === null) return;
    passes[pass + 3] = clock() - since_;
    if (split) answered();
    if (!passes[pass + 4] && !split) m--;
    pass = null;
  }
  let since_ = 0;
  function enter() {
    if (!inside || m >= PASSES) return;
    pass = m++ * P;
    passes.set([n, number(names.targets, target), -1, 0, 0, -1], pass);
    since_ = clock();
    if (split) open = ask(["pass", pass + 5]);
  }
  const TRIANGLES = (mode, count) => (mode === gl.TRIANGLES ? count / 3 : mode === gl.TRIANGLE_STRIP || mode === gl.TRIANGLE_FAN ? Math.max(0, count - 2) : 0);
  const size = (a) => { for (const v of a) if (ArrayBuffer.isView(v) || v instanceof ArrayBuffer) return v.byteLength; const s = a[a.length - 1]; return s?.width ? s.width * s.height * 4 : 0; };
  function wrap(of, name, make) {
    const own = Object.hasOwn(of, name), was = of[name];
    if (typeof was !== "function") return;
    of[name] = make(was);
    undo.push(() => (own ? (of[name] = was) : delete of[name]));
  }
  /** Calls that take long by themselves are told one by one. */
  const slow = (what, t, least = 4) => t > least && note(what, +t.toFixed(1));
  function hook() {
    const r = (field, by) => inside && (rows[n * W + F[field]] += by);
    for (const [name, count, times] of [["drawArrays", 2, -1], ["drawElements", 1, -1], ["drawArraysInstanced", 2, 3], ["drawElementsInstanced", 1, 4]])
      wrap(gl, name, (was) => function (...a) {
        r("draws", 1);
        r("triangles", TRIANGLES(a[0], a[count]) * (times < 0 ? 1 : a[times]));
        if (pass !== null) {
          passes[pass + 4]++;
          if (passes[pass + 2] < 0) passes[pass + 2] = number(names.programs, program);
        }
        // What is drawn with for the first time is where a driver stops to finish it.
        if (inside && !used.has(program)) {
          used.add(program);
          if (n > 30) note("first drawn with", called(program));
        }
        const t = clock();
        was.apply(gl, a);
        slow("draw " + number(names.programs, program), clock() - t);
      });
    wrap(gl, "useProgram", (was) => function (p) {
      if (p !== program) r("programs", 1);
      program = p;
      was.call(gl, p);
    });
    wrap(gl, "bindFramebuffer", (was) => function (kind, f) {
      if (kind !== gl.READ_FRAMEBUFFER && f !== target) {
        leave();
        was.call(gl, kind, f);
        target = f;
        r("targets", 1);
        enter();
      } else was.call(gl, kind, f);
    });
    for (const name of ["texImage2D", "texSubImage2D", "texImage3D", "texSubImage3D", "compressedTexImage2D", "compressedTexSubImage3D", "bufferData", "bufferSubData"])
      wrap(gl, name, (was) => function (...a) {
        const t = clock();
        was.apply(gl, a);
        const by = clock() - t;
        r("uploads", by);
        r("uploaded", size(a));
        slow(name, by);
      });
    // Each of these makes the page wait for what was sent before it.
    for (const name of ["readPixels", "getBufferSubData", "finish", "clientWaitSync", "getParameter", "getError", "getProgramParameter", "getShaderParameter", "checkFramebufferStatus", "linkProgram", "compileShader"])
      wrap(gl, name, (was) => function (...a) {
        const t = clock(), got = was.apply(gl, a), by = clock() - t;
        r("asking", by);
        slow(name, by, 1);
        return got;
      });
    wrap(CanvasRenderingContext2D.prototype, "getImageData", (was) => function (...a) {
      const t = clock(), got = was.apply(this, a), by = clock() - t;
      r("asking", by);
      slow("canvas read", by, 1);
      return got;
    });
  }
  /** What tells programs and targets apart, looked up when it is over. */
  function called(p) {
    if (!p) return "none";
    if (p.label) return p.label;
    const text = (gl.getAttachedShaders(p) || []).map((s) => gl.getShaderSource(s) || "").join("\n");
    let hash = 0;
    for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) | 0;
    const given = [...text.matchAll(/#define (\w+)\n/g)].map((v) => v[1]).slice(0, 2), seen = [...text.matchAll(/uniform (?:highp |mediump |lowp )?\w*sampler\w* (\w+)/g)].map((v) => v[1]).slice(0, 3);
    return [(hash >>> 0).toString(36), ...given, ...seen].join(" ");
  }

  // ---------------------------------------------------------------- what the page calls
  function note(name, value) {
    if (on && events.length < 4000) events.push([+(clock() - begun).toFixed(1), inside ? n : null, name, ...(value === undefined ? [] : [value])]);
  }
  function start() {
    if (on) return;
    [on, begun, n, m, events, states, asked, next, result, lost, pass, open, inside] = [true, clock(), 0, 0, [], [], [], 0, null, 0, null, null, false];
    rows.fill(0);
    used.clear();
    names.targets.clear();
    names.programs.clear();
    target = gl.getParameter(gl.FRAMEBUFFER_BINDING);
    program = gl.getParameter(gl.CURRENT_PROGRAM);
    timer = gl.getExtension("EXT_disjoint_timer_query_webgl2");
    if (timer) gl.getParameter(timer.GPU_DISJOINT_EXT); // forget what happened before
    hook();
    for (const type of ["long-animation-frame", "longtask"]) {
      if (!PerformanceObserver.supportedEntryTypes?.includes(type)) continue;
      const w = new PerformanceObserver((list) => {
        for (const e of list.getEntries())
          events.push([+(e.startTime - begun).toFixed(1), null, type, +e.duration.toFixed(1), ...(e.scripts || []).slice(0, 4).map((s) => [s.invokerType, (s.sourceURL || "").split("/").pop().split("?")[0], s.sourceFunctionName, +s.duration.toFixed(1)])]);
      });
      w.observe({ type });
      watchers.push(w);
      break;
    }
    changed?.();
  }
  function begin(now) {
    if (!on) return;
    if (n >= MOST - 1) return stop();
    const row = n * W;
    rows[row + F.at] = now - begun;
    rows[row + F.called] = clock() - begun;
    rows[row + F.card] = -1;
    inside = true;
    span = -1;
    split = n % 4 === 0;
    if (!split) open = ask(["row", row + F.card]);
    enter();
  }
  function step(name) {
    if (!inside) return;
    const t = clock();
    if (span >= 0) rows[n * W + F[SPANS[span]]] += t - since;
    span = SPANS.indexOf(name);
    since = t;
  }
  function end(skipped = false) {
    if (!inside) return;
    step(null);
    leave();
    answered();
    const t = clock() - begun;
    rows[n * W + F.ended] = t;
    rows[n * W + F.skipped] = +skipped;
    inside = false;
    n++;
    if (t > next) {
      next += 1000;
      const heap = performance.memory?.usedJSHeapSize;
      states.push({ at: Math.round(t), ...state(), heap: heap ? Math.round(heap / 1e5) / 10 : null });
      changed?.();
    }
    if (t > length) stop();
  }
  async function stop() {
    if (!on) return;
    on = inside = false;
    for (const back of undo.splice(0).reverse()) back();
    for (const w of watchers.splice(0)) w.disconnect();
    const over = clock() - begun;
    left = asked.length;
    changed?.();
    // The answers of the graphics card. Two seconds are plenty.
    for (const until = clock() + 2000; asked.length && clock() < until; await new Promise((ok) => setTimeout(ok, 30)))
      while (asked.length && gl.getQueryParameter(asked[0][0], gl.QUERY_RESULT_AVAILABLE)) {
        const [q, [kind, at]] = asked.shift();
        (kind === "row" ? rows : passes)[at] = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
        gl.deleteQuery(q);
      }
    // Something else took the card meanwhile: its times mean nothing.
    const disjoint = !!timer && gl.getParameter(timer.GPU_DISJOINT_EXT);
    lost = asked.length;
    for (const [q] of asked.splice(0)) gl.deleteQuery(q);
    result = sum(over, disjoint);
    if (!result) n = 0;
    changed?.();
  }

  // ---------------------------------------------------------------- what it comes to
  const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null), fine = (v, k = 2) => (v === null || v === undefined || Number.isNaN(v) ? null : +v.toFixed(k));
  const spread = (a) => {
    const s = [...a].sort((x, y) => x - y), at = (q) => fine(s[Math.min(s.length - 1, Math.floor(q * s.length))]);
    return s.length ? { mean: fine(mean(s)), half: at(0.5), "95%": at(0.95), "99%": at(0.99), most: at(1) } : null;
  };
  function sum(over, disjoint) {
    const row = (i) => rows.subarray(i * W, i * W + W), all = Array.from({ length: n }, (_, i) => row(i)), drawn = all.filter((r) => !r[F.skipped]);
    if (drawn.length < 3) return null; // ended at once: there is nothing to tell
    const passRows = Array.from({ length: m }, (_, i) => passes.subarray(i * P, i * P + P));
    if (disjoint) for (const r of all) r[F.card] = -1;
    // A picture that was timed by targets: together they are the whole.
    const parts = new Map();
    for (const p of passRows) if (p[5] >= 0 && !disjoint) parts.set(p[0], (parts.get(p[0]) || 0) + p[5]);
    for (const [i, ms] of parts) if (i % 4 === 0 && i < n) row(i)[F.card] = ms;
    const gaps = drawn.slice(1).map((r, i) => r[F.at] - drawn[i][F.at]), card = drawn.map((r) => r[F.card]).filter((v) => v >= 0);
    const programs = [...names.programs.keys()].map(called), targets = [...names.targets.keys()].map((t, i) => (t ? "target " + i : "screen"));
    const by = new Map();
    for (const p of passRows) {
      const key = p[1] + " " + p[2], e = by.get(key) || by.set(key, { target: targets[p[1]], first: programs[p[2]] ?? "clear only", pictures: new Set(), times: 0, draws: 0, processor: 0, card: [], most: 0 }).get(key);
      e.pictures.add(p[0]);
      e.times++;
      e.draws += p[4];
      e.processor += p[3];
      if (p[5] >= 0 && !disjoint) e.card.push(p[5]);
      e.most = Math.max(e.most, p[3]);
    }
    const passList = [...by.values()].map((e) => ({ target: e.target, first: e.first, "times a picture": fine(e.times / drawn.length), "draws each": fine(e.draws / e.times, 1), "processor each": fine(e.processor / e.times, 3), "processor most": fine(e.most), "card each": fine(mean(e.card), 3), "card a picture": e.card.length ? fine((mean(e.card) * e.times) / drawn.length, 3) : null }))
      .sort((a, b) => (b["card a picture"] ?? b["processor each"]) - (a["card a picture"] ?? a["processor each"]));
    // The slowest pictures, and what happened in each and just before it.
    const slowest = drawn.slice(1).map((r, i) => [gaps[i], r, drawn[i]]).sort((a, b) => b[0] - a[0]).slice(0, 12).map(([gap, r, before]) => {
      const i = Math.round((r.byteOffset / 8 - rows.byteOffset / 8) / W);
      return {
        picture: i, at: fine(r[F.at], 0), gap: fine(gap, 1), processor: fine(before[F.ended] - before[F.called], 1), card: before[F.card] < 0 ? null : fine(before[F.card], 1),
        spans: Object.fromEntries(SPANS.map((s) => [s, fine(before[F[s]], 1)]).filter(([, v]) => v > 0.2)), uploads: fine(before[F.uploads], 1), asking: fine(before[F.asking], 1),
        events: events.filter(([t]) => t >= before[F.at] - 1 && t <= r[F.at]).slice(0, 12).map((e) => e.slice(2).join(" ")),
      };
    });
    let step = 1e9;
    for (let k = 0, t = clock(); k < 2000; k++) { const u = clock(); if (u > t) (step = Math.min(step, u - t)), (t = u); }
    const load = performance.getEntriesByType("resource").filter((e) => e.name.startsWith(location.origin) || e.name.startsWith("file:")).map((e) => ({ file: e.name.split("/").pop().split("?")[0], from: fine(e.startTime, 0), took: fine(e.duration, 0), sent: e.transferSize ?? null, packed: e.encodedBodySize ?? null }));
    return {
      what: "Spire of Arcana, performance recording", ...facts(), lasted: fine(over, 0), "smallest step of the clock": fine(step, 3),
      summary: {
        pictures: drawn.length, skipped: n - drawn.length, "pictures a second": fine((drawn.length * 1000) / over, 1), gap: spread(gaps), processor: spread(drawn.map((r) => r[F.ended] - r[F.called])),
        card: card.length ? spread(card) : null, "card answers": { missing: lost, of: left, disjoint },
        spans: Object.fromEntries(SPANS.map((s) => [s, spread(drawn.map((r) => r[F[s]]))])), draws: spread(drawn.map((r) => r[F.draws])), triangles: spread(drawn.map((r) => r[F.triangles])),
        "program changes": spread(drawn.map((r) => r[F.programs])), targets: spread(drawn.map((r) => r[F.targets])), "uploaded, MB in all": fine(drawn.reduce((s, r) => s + r[F.uploaded], 0) / 1e6), "asking and waiting": spread(drawn.map((r) => r[F.asking])),
      },
      slowest, passes: passList, states, programs,
      pictures: { fields: FIELDS, rows: all.map((r) => Array.from(r, (v, i) => (i === F.card && v < 0 ? null : +v.toFixed(i === F.card || i >= F.input ? 2 : 1)))) },
      events, load,
      gaps,
    };
  }

  return {
    start(ms = 10000) { length = ms; start(); },
    stop, begin, end, note,
    span: step,
    get on() { return on; },
    /** Waiting for the last answers of the graphics card. */
    get closing() { return !on && !result && n > 0; },
    get left() { return on ? Math.max(0, Math.ceil((length - (clock() - begun)) / 1000)) : 0; },
    get result() { return result; },
    /** The whole recording, or what fits into a message. */
    text(short = false) {
      if (!result) return "";
      const { gaps, pictures, load, passes, ...rest } = result;
      if (!short) return JSON.stringify({ ...rest, passes, pictures, load });
      return JSON.stringify({ ...rest, passes: passes.slice(0, 25), events: rest.events.filter((e) => e[3] !== undefined || /shot|break|burst/.test(e[2])).slice(0, 120) }, null, 1);
    },
  };
}
