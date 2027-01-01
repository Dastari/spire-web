// Where people can walk, how the tram and lifts run, and the way from any
// door to any other. The rules match pipeline/survey.py.
const cityNav = (() => {
  const CX = 7.85,
    CY = 11.55,
    TAU = Math.PI * 2,
    CELL = 4;
  const floors = new Map(),
    walls = new Map();
  const cellKey = (i, j) => (i + 64) * 256 + j + 64;
  function put(table, item, x0, y0, x1, y1) {
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++)
      for (let j = Math.floor(y0 / CELL); j <= Math.floor(y1 / CELL); j++) {
        const k = cellKey(i, j);
        if (!table.has(k)) table.set(k, []);
        table.get(k).push(item);
      }
  }
  for (const p of district.paths) {
    if (p[0] === 0) {
      const r = Math.hypot(p[5], p[6]);
      put(floors, p, p[1] - r, p[2] - r, p[1] + r, p[2] + r);
    } else put(floors, p, CX - p[2], CY - p[2], CX + p[2], CY + p[2]);
  }
  for (const w of district.walls) {
    const r = Math.hypot(w[4], w[5]) + 0.3;
    put(walls, w, w[0] - r, w[1] - r, w[0] + r, w[1] + r);
  }
  /** Floor height of one region under a point, or null outside it. */
  function height(p, x, y) {
    if (p[0] === 0) {
      const dx = x - p[1],
        dy = y - p[2],
        u = p[3] * dx + p[4] * dy,
        v = p[3] * dy - p[4] * dx;
      if (Math.abs(u) > p[5] || Math.abs(v) > p[6]) return null;
      return p[7] + ((p[8] - p[7]) * (v + p[6])) / (2 * p[6]);
    }
    const dx = x - CX,
      dy = y - CY,
      r = Math.hypot(dx, dy);
    if (r < p[1] || r > p[2]) return null;
    const a = (((Math.atan2(-dx, dy) - p[3]) % TAU) + TAU) % TAU;
    if (a > p[4]) return null;
    return p[7] + ((p[8] - p[7]) * a) / p[4];
  }
  let onStairs = false,
    under = 0;
  function stand(x, y, z, reach = 0.5) {
    const k = cellKey(Math.floor(x / CELL), Math.floor(y / CELL));
    let best = null;
    for (const p of floors.get(k) || []) {
      const h = height(p, x, y);
      if (
        h !== null &&
        Math.abs(h - z) <= reach &&
        (best === null || h > best)
      ) {
        best = h;
        onStairs = p[7] !== p[8];
        under = p[9] || 0;
      }
    }
    if (best === null) return null;
    for (const w of walls.get(k) || [])
      if (w.left ? w.left.some((t) => bars(t, x, y, best)) : bars(w, x, y, best)) return null;
    return best;
  }
  /** Does that wall stand in the way of someone on a floor at z? */
  function bars([cx, cy, c, s, hx, hy, lo, hi], x, y, z) {
    const dx = x - cx,
      dy = y - cy;
    return hi >= z + 0.2 && lo <= z + 1.7 && Math.abs(c * dx + s * dy) < hx + 0.26 && Math.abs(c * dy - s * dx) < hy + 0.26;
  }
  // Crates and barrels, written like walls. Several that stand close together are one
  // wall in the plan, and when one of them goes the others stand for themselves.
  let small = [];
  const over = (w, [x, y, , , , , lo]) => w[4] < 1.3 && w[5] < 1.3 && Math.abs(w[2] * (x - w[0]) + w[3] * (y - w[1])) < w[4] && Math.abs(w[2] * (y - w[1]) - w[3] * (x - w[0])) < w[5] && lo > w[6] - 0.3 && lo < w[7];

  // ------------------------------------------------------------- timetable
  // Six stops round the promenade. The clock decides where the train is, so
  // every visitor sees the same service.
  const DWELL = 8,
    RUN = 10,
    LEG = DWELL + RUN,
    STEP = TAU / 6,
    FIRST = Math.PI / 6;
  function tram(t) {
    const n = Math.floor(t / LEG),
      at = t - n * LEG,
      stop = ((n % 6) + 6) % 6;
    const k = Math.max(0, (at - DWELL) / RUN);
    // Gentle start, steady running, gentle stop.
    const ease = k * k * k * (k * (6 * k - 15) + 10);
    return {
      angle: FIRST + STEP * (stop + ease),
      stop,
      next: (stop + 1) % 6,
      open: at < DWELL,
      left: at < DWELL ? DWELL - at : LEG - at,
    };
  }
  const untilStop = (t, k) => {
    const now = tram(t);
    if (now.stop === k && now.open) return 0;
    return (((k - now.stop - 1 + 12) % 6) * LEG + LEG - (t % LEG)) | 0;
  };
  // The column lifts call at the three ring decks in turn.
  const DECKS = [13.36, 18.46, 28.66];
  function lift(i, t) {
    const s = (t + i * 8) % 36,
      k = Math.floor(s / 12),
      u = Math.max(0, ((s % 12) - 5) / 7);
    return DECKS[k] + (DECKS[(k + 1) % 3] - DECKS[k]) * u * u * (3 - 2 * u);
  }
  // Lifts people can step into, as landings that share a shaft.
  const shafts = [];
  for (const [name, , x, y, z] of district.places) {
    if (!/lift/i.test(name)) continue;
    const near = shafts.find((s) => Math.hypot(s[0].x - x, s[0].y - y) < 4);
    if (near) near.push({ x, y, z });
    else shafts.push([{ x, y, z }]);
  }

  // ------------------------------------------------------------- graph
  const GRID = 0.32;
  let graph = null;
  const nodeKey = (i, j, h) =>
    ((i + 400) * 800 + j + 400) * 32 + Math.round(h / 1.2) + 6;
  /** Walk every floor once. It pauses now and then, so that the picture need
   * not wait: see `prepare`. */
  function* survey() {
    const X = [],
      Y = [],
      H = [],
      table = new Map();
    const start = [Math.round(-0.19 / GRID), Math.round(-1.65 / GRID)];
    X.push(start[0]);
    Y.push(start[1]);
    H.push(stand(start[0] * GRID, start[1] * GRID, 0));
    table.set(nodeKey(...start, H[0]), 0);
    const links = [];
    for (let n = 0; n < X.length; n++) {
      if (n % 64 === 63) yield;
      const row = [-1, -1, -1, -1];
      for (let d = 0; d < 4; d++) {
        const i = X[n] + (d === 0) - (d === 1),
          j = Y[n] + (d === 2) - (d === 3);
        const h = stand(i * GRID, j * GRID, H[n], 0.44);
        if (h === null) continue;
        const k = nodeKey(i, j, h);
        let m = table.get(k);
        if (m === undefined) {
          m = X.length;
          table.set(k, m);
          X.push(i);
          Y.push(j);
          H.push(h);
        }
        row[d] = m;
      }
      links.push(row);
    }
    // Distance from the nearest edge, so routes keep off the railings.
    yield;
    const room = new Uint8Array(X.length).fill(9);
    let front = [];
    links.forEach((row, n) => {
      if (row.includes(-1)) {
        room[n] = 0;
        front.push(n);
      }
    });
    for (let step = 1; step < 5; step++) {
      const next = [];
      for (const n of front)
        for (const m of links[n])
          if (m >= 0 && room[m] > step) {
            room[m] = step;
            next.push(m);
          }
      front = next;
      yield;
    }
    graph = { X, Y, H, links, room, table };
    // Rides join the network as extra edges.
    graph.rides = new Map();
    graph.stops = district.stops.map(([, , x, y, z]) => nearest(x, y, z));
    graph.stops.forEach((n, k) => {
      const list = [];
      for (let m = 1; m < 6; m++)
        list.push({
          to: graph.stops[(k + m) % 6],
          cost: 30 + 9 * m,
          tram: [k, (k + m) % 6, m],
        });
      graph.rides.set(n, list);
    });
    for (const shaft of shafts) {
      const at = shaft.map((p) => nearest(p.x, p.y, p.z));
      at.forEach((n, i) =>
        graph.rides.set(
          n,
          at
            .map((to, j) => ({ to, cost: 14, lift: [shaft[i], shaft[j]] }))
            .filter((_, j) => j !== i),
        ),
      );
    }
  }
  const work = survey();
  /** The network at once, for somebody who already asks for a route. */
  function build() {
    while (!work.next().done);
  }
  /** The network bit by bit, between frames. */
  function prepare() {
    const end = performance.now() + 3;
    while (performance.now() < end) if (work.next().done) return;
    setTimeout(prepare, 10);
  }
  function nearest(x, y, z, reach = 14) {
    let best = -1,
      far = 1e9;
    const ci = Math.round(x / GRID),
      cj = Math.round(y / GRID);
    for (let r = 0; r <= reach && best < 0; r += 3)
      for (let i = ci - r - 2; i <= ci + r + 2; i++)
        for (let j = cj - r - 2; j <= cj + r + 2; j++)
          for (const dz of [0, 1.2, -1.2]) {
            const n = graph.table.get(nodeKey(i, j, z + dz));
            if (n === undefined) continue;
            const d =
              Math.hypot(i * GRID - x, j * GRID - y) +
              4 * Math.abs(graph.H[n] - z);
            if (d < far && Math.abs(graph.H[n] - z) < 1.3) {
              far = d;
              best = n;
            }
          }
    return best;
  }
  /** A clear straight walk between two points, with room for shoulders. */
  function clear(a, b) {
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    if (d > 16) return false;
    const n = Math.max(1, Math.ceil(d / 0.16)),
      ox = (-(b.y - a.y) / (d || 1)) * 0.2,
      oy = ((b.x - a.x) / (d || 1)) * 0.2;
    let z = a.z;
    for (let i = 1; i <= n; i++) {
      const x = a.x + ((b.x - a.x) * i) / n,
        y = a.y + ((b.y - a.y) * i) / n;
      const h = stand(x, y, z, 0.42);
      if (h === null) return false;
      if (
        stand(x + ox, y + oy, h, 0.42) === null ||
        stand(x - ox, y - oy, h, 0.42) === null
      )
        return false;
      z = h;
    }
    return Math.abs(z - b.z) < 0.5;
  }
  /** Legs of a journey: walks are lists of points, rides name their ends. */
  function plan(from, to) {
    if (!graph) build();
    const s = nearest(from.x, from.y, from.z),
      e = nearest(to.x, to.y, to.z);
    if (s < 0 || e < 0) return null;
    const { X, Y, H, links, room, rides } = graph,
      N = X.length;
    const cost = new Float32Array(N).fill(1e9),
      back = new Int32Array(N).fill(-1),
      via = new Map(),
      heap = [],
      done = new Uint8Array(N);
    const push = (f, n) => {
      let i = heap.length;
      heap.push([f, n]);
      while (i) {
        const p = (i - 1) >> 1;
        if (heap[p][0] <= heap[i][0]) break;
        [heap[p], heap[i]] = [heap[i], heap[p]];
        i = p;
      }
    };
    const pop = () => {
      const top = heap[0],
        last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        for (let i = 0; ; ) {
          let k = 2 * i + 1;
          if (k >= heap.length) break;
          if (k + 1 < heap.length && heap[k + 1][0] < heap[k][0]) k++;
          if (heap[i][0] <= heap[k][0]) break;
          [heap[i], heap[k]] = [heap[k], heap[i]];
          i = k;
        }
      }
      return top[1];
    };
    // Rides beat walking, so the estimate has to stay below their pace.
    const guess = (n) =>
      Math.min(30, Math.hypot(X[n] - X[e], Y[n] - Y[e]) * GRID);
    cost[s] = 0;
    push(0, s);
    const edge = (n, m, c, ride) => {
      const total = cost[n] + c;
      if (total >= cost[m]) return;
      cost[m] = total;
      back[m] = n;
      ride ? via.set(m, ride) : via.delete(m);
      push(total + guess(m), m);
    };
    const tight = [2.4, 1.5, 1.15, 1, 1, 1, 1, 1, 1, 1];
    while (heap.length) {
      const n = pop();
      if (done[n]) continue;
      done[n] = 1;
      if (n === e) break;
      const row = links[n];
      for (let d = 0; d < 4; d++) {
        const m = row[d];
        if (m < 0) continue;
        const climb = Math.abs(H[m] - H[n]);
        edge(n, m, GRID * tight[room[m]] + climb * 1.6);
        if (d < 2)
          for (const f of [2, 3]) {
            const q = links[m][f];
            if (q >= 0 && row[f] >= 0)
              edge(n, q, 1.414 * GRID * tight[room[q]] + Math.abs(H[q] - H[n]) * 1.6);
          }
      }
      for (const r of rides.get(n) || []) edge(n, r.to, r.cost, r);
    }
    if (cost[e] > 1e8) return null;
    const legs = [];
    let walk = [];
    const point = (n) => ({ x: X[n] * GRID, y: Y[n] * GRID, z: H[n] });
    for (let n = e; n >= 0; n = back[n]) {
      walk.push(point(n));
      const ride = via.get(n);
      if (ride && back[n] >= 0) {
        legs.push({ points: walk.reverse() }, ride);
        walk = [];
      }
    }
    legs.push({ points: walk.reverse() });
    legs.reverse();
    for (const leg of legs) if (leg.points) leg.points = straighten(leg.points);
    const last = legs[legs.length - 1].points;
    if (stand(to.x, to.y, to.z) !== null) last.push({ ...to });
    return legs.filter((l) => !l.points || l.points.length > 1);
  }
  function straighten(points) {
    const out = [points[0]];
    for (let i = 0; i < points.length - 1; ) {
      let j = i + 1;
      for (let step = 32; step >= 1; step >>= 1)
        while (
          j + step < points.length &&
          Math.hypot(
            points[j + step].x - points[i].x,
            points[j + step].y - points[i].y,
          ) < 15 &&
          clear(points[i], points[j + step])
        )
          j += step;
      out.push(points[j]);
      i = j;
    }
    return out;
  }
  function levelName(z, x, y) {
    const r = Math.hypot(x - CX, y - CY);
    const ring = r > 32 && r < 42.4;
    if (z > 24) return ring ? "the High Row" : r < 14.5 ? "the top of the Rookery" : "the top bridges";
    if (z > 17.4) return ring ? "Crown Row" : r < 14.5 ? "the Rookery" : "the high bridges";
    if (z > 12.3) return ring ? "the Warrens" : "the Skyway";
    if (z > 7.2) return r > 65 ? "the Terraces" : "the Gallery";
    if (z > 2.4) return "the Promenade";
    if (r < 27.2) return z > -1 ? "the old quarter" : "the lower court";
    return r < 32.6 ? "the Quay" : "the concourse";
  }
  const length = (pts) =>
    pts.reduce(
      (sum, p, i) =>
        i ? sum + Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) : 0,
      0,
    );
  /** Plain directions for a planned journey. */
  function describe(legs, name) {
    const steps = [];
    legs.forEach((leg, at) => {
      if (leg.tram) {
        const [a, b, n] = leg.tram;
        steps.push(
          `Board the tram at ${district.stops[a][0]} and ride ${n} stop${n > 1 ? "s" : ""} to ${district.stops[b][0]}`,
        );
        return;
      }
      if (leg.lift) {
        const [, to] = leg.lift;
        steps.push(`Take the lift to ${levelName(to.z, to.x, to.y)}`);
        return;
      }
      // Split the walk wherever it settles on a new floor.
      const pts = leg.points;
      let from = 0;
      const flush = (to, climb) => {
        const d = Math.round(length(pts.slice(from, to + 1)));
        const p = pts[Math.min(to, from + 1)];
        if (climb)
          steps.push(
            `Take the stairs ${pts[to].z > pts[from].z ? "up" : "down"} to ${levelName(pts[to].z, pts[to].x, pts[to].y)}`,
          );
        else if (d > 5)
          steps.push(`Follow ${levelName(p.z, p.x, p.y)} for ${d} m`);
        from = to;
      };
      let i = 0;
      while (i < pts.length - 1) {
        let j = i;
        while (j < pts.length - 1 && Math.abs(pts[j + 1].z - pts[j].z) < 0.25)
          j++;
        if (j > i) {
          flush(j, false);
          i = j;
          continue;
        }
        const dir = Math.sign(pts[i + 1].z - pts[i].z);
        while (
          j < pts.length - 1 &&
          (Math.sign(pts[j + 1].z - pts[j].z) === dir ||
            (Math.abs(pts[j + 1].z - pts[j].z) < 0.25 &&
              length([pts[j], pts[j + 1]]) < 3.2))
        )
          j++;
        if (Math.abs(pts[j].z - pts[i].z) > 1) flush(j, true);
        else from = j;
        i = j;
      }
      if (at === legs.length - 1) steps.push(`Arrive at ${name}`);
    });
    // Join neighbours that say the same thing.
    return steps.filter((s, i) => s !== steps[i - 1]);
  }
  return {
    stand,
    /** What of the small things can go: [x, y, cos, sin, half its width, half its depth, bottom, top] each. */
    loose: (things) => (small = things),
    /** Such a thing that stood there is gone, or is back. */
    clear(x, y, z, gone = true) {
      const t = small.find((t) => Math.hypot(t[0] - x, t[1] - y, t[6] - z) < 0.05);
      if (!t) return;
      t.gone = gone;
      for (const w of new Set([...walls.values()].flat())) {
        if (!over(w, t)) continue;
        const all = small.filter((o) => over(w, o)), left = all.filter((o) => !o.gone);
        w.left = left.length < all.length ? left : null;
      }
    },
    stairs: () => onStairs,
    /** What the floor last stood on is made of: stone, brick, metal, timber. */
    ground: () => ["stone", "brick", "metal", "timber"][under],
    tram,
    untilStop,
    lift,
    shafts,
    plan,
    describe,
    levelName,
    length,
    prepare,
  };
})();
