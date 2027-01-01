// The walker: unpacks the skeleton and its clips, mixes them, and keeps the
// feet on the ground. Drawing happens in renderer.js.
async function loadFigure(blob) {
  const bytes = blob instanceof Blob ? blob : Uint8Array.from(atob(blob), (c) => c.charCodeAt(0));
  const raw = await new Response(
    new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")),
  ).arrayBuffer();
  const size = new DataView(raw).getUint32(0, true),
    plan = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, size)).trim()),
    n = plan.vertices;
  let at = 4 + size;
  const take = (Kind, count) => {
    const part = new Kind(raw, at, count);
    at += part.byteLength;
    return part;
  };
  const mesh = {
    position: take(Int16Array, n * 4),
    normal: take(Int8Array, n * 4),
    bone: take(Uint8Array, n * 4),
    weight: take(Uint8Array, n * 4),
    detail: take(Uint16Array, n * 4),
  };
  const words = plan.clips.reduce(
    (sum, c) => sum + c.frames * (c.turn.length * 4 + c.move.length * 3),
    0,
  );
  const stream = take(Int16Array, words);
  mesh.index = take(Uint16Array, plan.indices);
  const pictures = plan.atlas.map((length) => take(Uint8Array, length));
  mesh.atlas = () => Promise.all(pictures.map((p) => createImageBitmap(new Blob([p], { type: "image/webp" }), { colorSpaceConversion: "none" })));

  const J = plan.joints.length,
    parent = plan.parents,
    id = Object.fromEntries(plan.joints.map((name, i) => [name, i])),
    restQ = new Float32Array(plan.turn),
    restT = new Float32Array(plan.move),
    inverse = plan.inverse;
  /** Undo the frame deltas of a clip the first time it is played. */
  function unpack(clip) {
    if (clip.q) return clip;
    const F = clip.frames;
    clip.q = new Float32Array(F * J * 4);
    clip.t = new Float32Array(F * J * 3);
    for (let f = 0; f < F; f++) {
      clip.q.set(restQ, f * J * 4);
      clip.t.set(restT, f * J * 3);
    }
    let from = clip.at;
    const read = (out, joints, wide, scale) => {
      for (const j of joints)
        for (let k = 0; k < wide; k++) {
          let v = 0;
          for (let f = 0; f < F; f++) {
            v = ((v + stream[from++]) << 16) >> 16;
            out[(f * J + j) * wide + k] = v / scale;
          }
        }
    };
    read(clip.q, clip.turn, 4, 32767);
    read(clip.t, clip.move, 3, 10000);
    return clip;
  }
  const clips = Object.fromEntries(plan.clips.map((c) => [c.name, c]));

  // ------------------------------------------------------------- mixing
  const Q = new Float32Array(J * 4),
    T = new Float32Array(J * 3);
  let total = 0;
  function clear() {
    Q.fill(0);
    T.fill(0);
    total = 0;
  }
  /** Add one clip at `time` seconds, with a weight. */
  function mix(name, time, weight) {
    if (weight <= 0.0005) return;
    const c = unpack(clips[name]),
      f = Math.min(1, Math.max(0, time / c.length)) * (c.frames - 1),
      f0 = Math.min(c.frames - 2, Math.floor(f)),
      k = f - f0,
      a = f0 * J * 4,
      b = a + J * 4,
      ta = f0 * J * 3,
      tb = ta + J * 3;
    for (let j = 0; j < J; j++) {
      const o = j * 4;
      let x = c.q[a + o] * (1 - k) + c.q[b + o] * k,
        y = c.q[a + o + 1] * (1 - k) + c.q[b + o + 1] * k,
        z = c.q[a + o + 2] * (1 - k) + c.q[b + o + 2] * k,
        w = c.q[a + o + 3] * (1 - k) + c.q[b + o + 3] * k;
      const s =
        Q[o] * x + Q[o + 1] * y + Q[o + 2] * z + Q[o + 3] * w < 0 ? -weight : weight;
      Q[o] += x * s;
      Q[o + 1] += y * s;
      Q[o + 2] += z * s;
      Q[o + 3] += w * s;
    }
    for (let i = 0; i < J * 3; i++)
      T[i] += (c.t[ta + i] * (1 - k) + c.t[tb + i] * k) * weight;
    total += weight;
  }
  function settle() {
    for (let i = 0; i < J * 3; i++) T[i] /= total;
    for (let j = 0; j < J * 4; j += 4) {
      const l = 1 / (Math.hypot(Q[j], Q[j + 1], Q[j + 2], Q[j + 3]) || 1);
      for (let k = 0; k < 4; k++) Q[j + k] *= l;
    }
    total = 1;
  }
  // The arm that holds the lamp follows another clip than the legs.
  const arm = plan.joints
    .map((name, j) => (/_r$/.test(name) && !/thigh|calf|foot|ball/.test(name) ? j : -1))
    .filter((j) => j >= 0);
  // The left arm does the same as a mirror would show it.
  const twin = arm.map((j) => plan.joints.indexOf(plan.joints[j].replace(/_r$/, "_l"))), glass = [1, -1, -1, 1], plainly = [1, 1, 1, 1];
  /** Lay one arm of a clip, the right one, over the finished mixture of either. */
  function overlay(name, time, weight, left) {
    if (weight <= 0.001) return;
    const c = unpack(clips[name]),
      f = Math.round((time / c.length) * (c.frames - 1)) % c.frames;
    const m = left ? glass : plainly;
    arm.forEach((from, i) => {
      const o = (left ? twin[i] : from) * 4,
        a = (f * J + from) * 4;
      const s =
        Q[o] * c.q[a] * m[0] + Q[o + 1] * c.q[a + 1] * m[1] + Q[o + 2] * c.q[a + 2] * m[2] + Q[o + 3] * c.q[a + 3] * m[3] < 0
          ? -weight
          : weight;
      let l = 0;
      for (let k = 0; k < 4; k++) {
        Q[o + k] = Q[o + k] * (1 - weight) + c.q[a + k] * m[k] * s;
        l += Q[o + k] ** 2;
      }
      l = 1 / Math.sqrt(l);
      for (let k = 0; k < 4; k++) Q[o + k] *= l;
    });
  }

  // ------------------------------------------------------------- skeleton
  // Joint frames as 3x4 rows. The file has Y up and looks along +Z. Here Z is
  // up and the figure looks along +Y.
  const world = new Float32Array(J * 12),
    bones = new Float32Array(J * 12);
  function chain() {
    for (let j = 0; j < J; j++) {
      const [x, y, z, w] = Q.subarray(j * 4, j * 4 + 4),
        m = [
          1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), T[j * 3],
          2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), T[j * 3 + 1],
          2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), T[j * 3 + 2],
        ],
        o = j * 12;
      const p = parent[j] * 12;
      for (let r = 0; r < 3; r++)
        for (let c = 0; c < 4; c++) {
          const v =
            p < 0
              ? r === 0 ? -m[c] : r === 1 ? m[8 + c] : m[4 + c]
              : world[p + r * 4] * m[c] +
                world[p + r * 4 + 1] * m[4 + c] +
                world[p + r * 4 + 2] * m[8 + c] +
                (c === 3 ? world[p + r * 4 + 3] : 0);
          world[o + r * 4 + c] = v;
        }
    }
  }
  const spot = (j) => [world[j * 12 + 3], world[j * 12 + 7], world[j * 12 + 11]];
  const family = plan.joints.map((_, j) => {
    const all = [j];
    for (let k = j + 1; k < J; k++) if (all.includes(parent[k])) all.push(k);
    return all;
  });
  const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    size3 = (a) => Math.hypot(a[0], a[1], a[2]),
    dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  /** Turn a joint and all it carries about `pivot`, taking direction a to b. */
  function swing(j, pivot, a, b) {
    const la = size3(a), lb = size3(b),
      v = [
        (a[1] * b[2] - a[2] * b[1]) / la / lb,
        (a[2] * b[0] - a[0] * b[2]) / la / lb,
        (a[0] * b[1] - a[1] * b[0]) / la / lb,
      ],
      c = dot(a, b) / la / lb,
      k = 1 / (1 + c);
    if (!(c > -0.99)) return;
    const R = [
      v[0] * v[0] * k + c, v[0] * v[1] * k - v[2], v[0] * v[2] * k + v[1],
      v[0] * v[1] * k + v[2], v[1] * v[1] * k + c, v[1] * v[2] * k - v[0],
      v[0] * v[2] * k - v[1], v[1] * v[2] * k + v[0], v[2] * v[2] * k + c,
    ];
    for (const i of family[j]) {
      const o = i * 12;
      for (let col = 0; col < 4; col++) {
        const off = col === 3 ? pivot : [0, 0, 0],
          x = world[o + col] - off[0],
          y = world[o + 4 + col] - off[1],
          z = world[o + 8 + col] - off[2];
        for (let r = 0; r < 3; r++)
          world[o + r * 4 + col] = R[r * 3] * x + R[r * 3 + 1] * y + R[r * 3 + 2] * z + off[r];
      }
    }
  }
  /** Turn a joint and all it carries about an upright axis. */
  function twist(j, by) {
    const c = Math.cos(by), s = Math.sin(by), [px, py] = spot(j);
    for (const i of family[j])
      for (let col = 0; col < 4; col++) {
        const o = i * 12 + col, x = world[o] - (col === 3 ? px : 0), y = world[o + 4] - (col === 3 ? py : 0);
        world[o] = c * x + s * y + (col === 3 ? px : 0);
        world[o + 4] = c * y - s * x + (col === 3 ? py : 0);
      }
  }
  /** Turn a joint and all it carries about a line through it. */
  function spin(j, by, [x, y, z]) {
    const c = Math.cos(by), s = Math.sin(by), k = 1 - c, p = spot(j),
      R = [c + x * x * k, x * y * k - z * s, x * z * k + y * s, y * x * k + z * s, c + y * y * k, y * z * k - x * s, z * x * k - y * s, z * y * k + x * s, c + z * z * k];
    for (const i of family[j])
      for (let col = 0; col < 4; col++) {
        const o = i * 12 + col, v = [0, 1, 2].map((r) => world[o + r * 4] - (col === 3 ? p[r] : 0));
        for (let r = 0; r < 3; r++) world[o + r * 4] = R[r * 3] * v[0] + R[r * 3 + 1] * v[1] + R[r * 3 + 2] * v[2] + (col === 3 ? p[r] : 0);
      }
  }
  /** How each of these joints turns by itself, from one clip's first pose to
   * another's: [angle, line], for spin(). Leaves the skeleton in disorder. */
  function between(from, to, names) {
    const pose = (name) => (clear(), mix(name, 0, 1), settle(), chain(), names.map((n) => world.slice(id[n] * 12, id[n] * 12 + 12))),
      a = pose(from), b = pose(to), three = [0, 1, 2],
      whole = names.map((_, i) => three.map((r) => three.map((c) => three.reduce((s, k) => s + b[i][r * 4 + k] * a[i][c * 4 + k], 0))));
    return whole.map((m, i) => {
      const e = i ? three.map((r) => three.map((c) => three.reduce((s, k) => s + m[r][k] * whole[i - 1][c][k], 0))) : m,
        v = [e[2][1] - e[1][2], e[0][2] - e[2][0], e[1][0] - e[0][1]], l = size3(v);
      return [Math.atan2(l, e[0][0] + e[1][1] + e[2][2] - 1), l > 1e-6 ? v.map((x) => x / l) : [1, 0, 0]];
    });
  }
  /** Bend one leg so its ankle ends `by` away from where it was animated, with
   * the foot turned by `turn`. Returns how far it fell short. */
  function plant(side, by, turn = 0) {
    const thigh = id["thigh_" + side], calf = id["calf_" + side], foot = id["foot_" + side],
      hip = spot(thigh), knee = spot(calf), ankle = spot(foot);
    const flat = world.slice(foot * 12, foot * 12 + 12);
    if (turn) {
      const c = Math.cos(turn), s = Math.sin(turn);
      for (let col = 0; col < 3; col++) {
        const x = flat[col], y = flat[4 + col];
        flat[col] = c * x + s * y;
        flat[4 + col] = c * y - s * x;
      }
    }
    const goal = ankle.map((v, i) => v + by[i]);
    const a = size3(minus(knee, hip)), b = size3(minus(ankle, knee)),
      to = minus(goal, hip),
      d = Math.min(a + b - 0.002, size3(to));
    const l = size3(to), axis = to.map((v) => v / l);
    // Keep the knee in the plane it already bends in.
    const bend = minus(knee, hip), along = dot(bend, axis);
    let pole = bend.map((v, i) => v - axis[i] * along);
    if (size3(pole) < 0.02) pole = [0, 1, 0];
    const p = size3(pole), reach = (a * a - b * b + d * d) / (2 * d),
      out = Math.sqrt(Math.max(0, a * a - reach * reach));
    const knee2 = hip.map((v, i) => v + axis[i] * reach + (pole[i] / p) * out);
    swing(thigh, hip, minus(knee, hip), minus(knee2, hip));
    const end = hip.map((v, i) => v + axis[i] * d);
    swing(calf, spot(calf), minus(spot(foot), spot(calf)), minus(end, spot(calf)));
    // The sole keeps the angle it was animated with.
    const now = spot(foot), before = world.slice(foot * 12, foot * 12 + 12);
    for (const i of family[foot]) {
      const o = i * 12, m = world.slice(o, o + 12);
      for (let col = 0; col < 4; col++) {
        const off = col === 3 ? now : [0, 0, 0],
          v = [m[col] - off[0], m[4 + col] - off[1], m[8 + col] - off[2]];
        // Into the foot's current frame, then out through the animated one.
        const f = [0, 1, 2].map((c) => before[c] * v[0] + before[4 + c] * v[1] + before[8 + c] * v[2]);
        for (let r = 0; r < 3; r++)
          world[o + r * 4 + col] = flat[r * 4] * f[0] + flat[r * 4 + 1] * f[1] + flat[r * 4 + 2] * f[2] + off[r];
      }
    }
    return Math.max(0, l - d);
  }
  function sink(dz) {
    for (let j = 0; j < J; j++) world[j * 12 + 11] += dz;
  }
  function skin() {
    for (let j = 0; j < J; j++) {
      const o = j * 12, i = j * 16;
      for (let r = 0; r < 3; r++)
        for (let c = 0; c < 4; c++)
          bones[o + r * 4 + c] =
            world[o + r * 4] * inverse[i + c * 4] +
            world[o + r * 4 + 1] * inverse[i + c * 4 + 1] +
            world[o + r * 4 + 2] * inverse[i + c * 4 + 2] +
            (c === 3 ? world[o + r * 4 + 3] : 0);
    }
    return bones;
  }
  return { mesh, clips, joints: J, id, parents: parent, bones, world, inverse, clear, mix, settle, overlay, chain, spot, plant, twist, spin, between, sink, skin };
}
