// The skirt is a closed lattice. Each row follows a section through the
// two legs, with world inertia, distance constraints and capsule contacts.
// Extra rows carry the stole ends, apron, cuffs, belt pendants and hair.
function createDrape(rig) {
  const W = 32,
    H = 16,
    step = 1 / 60;
  const data = new Float32Array(W * 42 * 4),
    goal = new Float32Array(data.length);
  const current = new Float32Array(data.length),
    previous = new Float32Array(data.length);
  const ca = new Float32Array(W),
    sa = new Float32Array(W);
  const path = new Float32Array(H * 3),
    caps = new Float32Array(8 * 8);
  const world = rig.world,
    bones = rig.bones;
  let lastX = 0,
    lastY = 0,
    lastZ = 0,
    lastYaw = 0,
    time = 0,
    carry = 0,
    first = true;
  for (let i = 0; i < W; i++) {
    ca[i] = Math.cos((i * Math.PI) / 16 - Math.PI);
    sa[i] = Math.sin((i * Math.PI) / 16 - Math.PI);
  }
  function capsule(k, a, b, r) {
    const o = k * 8;
    for (let j = 0; j < 3; j++) {
      const i = 3 + j * 4;
      caps[o + j] = world[a * 12 + i];
      caps[o + j + 3] = world[b * 12 + i] - caps[o + j];
    }
    caps[o + 6] =
      1 / (caps[o + 3] ** 2 + caps[o + 4] ** 2 + caps[o + 5] ** 2 + 1e-9);
    caps[o + 7] = r;
  }
  function contact(i, k) {
    const dx = current[i] - caps[k],
      dy = current[i + 1] - caps[k + 1],
      dz = current[i + 2] - caps[k + 2];
    const a = caps[k + 3],
      b = caps[k + 4],
      c = caps[k + 5];
    const t = Math.max(
      0,
      Math.min(1, (dx * a + dy * b + dz * c) * caps[k + 6]),
    );
    const x = dx - a * t,
      y = dy - b * t,
      z = dz - c * t,
      d = x * x + y * y + z * z,
      r = caps[k + 7];
    if (d < r * r) {
      const f = r / Math.sqrt(d + 1e-10) - 1;
      current[i] += x * f;
      current[i + 1] += y * f;
      current[i + 2] += z * f;
    }
  }
  function targets(f) {
    capsule(0, 55, 56, 0.091);
    capsule(1, 60, 61, 0.091);
    capsule(2, 56, 57, 0.072);
    capsule(3, 61, 62, 0.072);
    capsule(4, 57, 59, 0.074);
    capsule(5, 62, 64, 0.074);
    capsule(6, 55, 60, 0.108);
    const c = Math.cos(f.yaw),
      s = Math.sin(f.yaw);
    const bx = bones[24],
      by = bones[28],
      bz = bones[32];
    for (let j = 0; j < 3; j++) {
      const d = 24 + 4 * j;
      const belt = bones[d + 1] * 1.035 - bones[d + 2] * 0.008 + bones[d + 3];
      const hip = (caps[j] + caps[j + 8]) * 0.5,
        knee = (caps[j + 16] + caps[j + 24]) * 0.5;
      const foot = (caps[j + 32] + caps[j + 40]) * 0.5;
      for (let k = 0; k < H; k++) {
        const v = k / (H - 1);
        path[k * 3 + j] =
          v < 0.12
            ? belt + ((hip - belt) * v) / 0.12
            : v < 0.54
              ? hip + ((knee - hip) * (v - 0.12)) / 0.42
              : knee + ((foot - knee) * (v - 0.54)) / 0.46;
      }
    }
    // In a stride one ankle can clear the ground by half a metre.
    // Let the hem bridge the two feet and hang below the raised ankle.
    const upright = Math.min(1, Math.max(0, (path[2] - 0.65) * 3.5));
    for (let k = 0; k < H; k++) {
      const v = k / (H - 1),
        j = 3 * k,
        hang = upright * Math.max(0, (v - 0.22) / 0.78);
      path[j] += (path[0] - path[j]) * hang * 0.58;
      path[j + 1] += (path[1] - path[j + 1]) * hang * 0.51;
      path[j + 2] += (path[2] - 0.955 * v - path[j + 2]) * hang * 0.88;
    }
    for (let k = 0; k < H; k++) {
      const v = k / (H - 1),
        j = k * 3,
        top = Math.max(0, j - 6),
        end = Math.min(j + 6, H * 3 - 3);
      let ux = path[top] - path[end],
        uy = path[top + 1] - path[end + 1],
        uz = path[top + 2] - path[end + 2];
      const gravity = upright * Math.min(1, v * 4);
      ux *= 1 - 0.72 * gravity;
      uy *= 1 - 0.72 * gravity;
      uz += 0.18 * gravity;
      if (k < 2) {
        ux = bones[25];
        uy = bones[29];
        uz = bones[33];
      }
      let fx = by * uz - bz * uy,
        fy = bz * ux - bx * uz,
        fz = bx * uy - by * ux;
      let scale = 1 / Math.sqrt(fx * fx + fy * fy + fz * fz + 1e-9);
      fx *= scale;
      fy *= scale;
      fz *= scale;
      let rx = uy * fz - uz * fy,
        ry = uz * fx - ux * fz,
        rz = ux * fy - uy * fx;
      scale = 1 / Math.sqrt(rx * rx + ry * ry + rz * rz + 1e-9);
      rx *= scale;
      ry *= scale;
      rz *= scale;
      const width = 0.137 + 0.05 * Math.min(1, v * 6) + 0.151 * v * v;
      const depth = 0.112 + 0.022 * Math.min(1, v * 6) + 0.158 * v * v;
      const a = v < 0.54 ? 0 : 16,
        t = Math.min(
          1,
          Math.max(0, (v - (a ? 0.54 : 0.12)) / (a ? 0.46 : 0.42)),
        );
      const dx = caps[a] - caps[a + 8] + (caps[a + 3] - caps[a + 11]) * t;
      const dy = caps[a + 1] - caps[a + 9] + (caps[a + 4] - caps[a + 12]) * t;
      const dz = caps[a + 2] - caps[a + 10] + (caps[a + 5] - caps[a + 13]) * t;
      const extra =
        Math.min(
          0.22,
          Math.max(
            0,
            0.5 * Math.sqrt(dx * dx + dy * dy + dz * dz) -
              0.084 -
              0.113 * v * v,
          ),
        ) * Math.min(1, v * 4);
      for (let i = 0; i < W; i++) {
        const o = (k * W + i) * 4;
        const side = sa[i] * width,
          front = ca[i] * depth;
        const bias =
          (extra *
            Math.tanh(
              10 *
                ((rx * dx + ry * dy + rz * dz) * sa[i] +
                  (fx * dx + fy * dy + fz * dz) * ca[i]),
            )) /
          Math.sqrt(dx * dx + dy * dy + dz * dz + 0.0001);
        const x = path[j] + side * rx + front * fx + dx * bias;
        let y = path[j + 1] + side * ry + front * fy + dy * bias;
        // The cloth must sweep over the kicking heel before the shin
        // hits it. Reserve room progressively down the length of the leg.
        if (k > 5 && upright > 0.1) {
          const rear = Math.min(caps[33], caps[41]) - 0.095;
          const toe = Math.max(caps[33] + caps[36], caps[41] + caps[44]);
          const flare = Math.min(1, (v - 0.34) * 2.25) * upright;
          const baseline = y - dy * bias;
          if (ca[i] < 0)
            y = Math.min(
              y,
              baseline +
                Math.max(0, path[j + 1] - depth - rear) * flare * ca[i],
            );
          else
            y = Math.max(
              y,
              baseline +
                Math.max(0, toe - path[j + 1] - depth) * flare * ca[i] * 0.75,
            );
        }
        goal[o] = x;
        goal[o + 1] = y;
        goal[o + 2] = path[j + 2] + side * rz + front * fz + dz * bias;
        // The ground under her feet. f.floor is the last level floor, which on
        // the way down a stair is far above her.
        let floor = (f.base ?? f.z) - f.z;
        if (k === H - 1 && f.ground) {
          const h = f.ground(
            f.x + c * x + s * y,
            f.y - s * x + c * y,
            f.base,
            0.45,
          );
          if (h !== null) floor = Math.min(h, f.base + 0.2) - f.z;
        }
        goal[o + 3] = floor + 0.029;
      }
    }
  }

  // Limit extension relative to the moving pattern. A second-neighbour
  // constraint resists folding back on itself without stiffening the hem.
  function limit(i, j, max) {
    const x = current[i] - current[j],
      y = current[i + 1] - current[j + 1],
      z = current[i + 2] - current[j + 2];
    const d = x * x + y * y + z * z;
    if (d > max * max) {
      const r = (1 - max / Math.sqrt(d)) * 0.52;
      current[i] -= x * r;
      current[i + 1] -= y * r;
      current[i + 2] -= z * r;
    }
  }
  // Separate wool shell. Each particle keeps its own velocity and collides
  // against the moving lining. There is no spring across the front opening.
  // Use local normals of the lining as a one-sided contact constraint.
  // `whirl` throws things outwards as she spins, `sway` (0 to 1) lets the cloth
  // swing longer. Both are 0 in the street.
  let whirl = 0,
    sway = 0;
  function outer(vx, vy, vz, turn, windX, windY, reset) {
    const start = 26 * W * 4;
    for (let row = 0; row < H; row++) {
      const t = row / 15,
        free = t * t;
      for (let j = 0; j < W; j++) {
        const i = (row * W + j) * 4,
          o = start + i;
        const nx = -sa[j],
          ny = ca[j];
        const gust = 1 + 0.55 * ny + 0.24 * Math.sin(4 * time + j * 0.39);
        const side =
          (gust * windX * 1.3 - vx - turn * current[i + 1] * 1.36 + whirl * 1.25 * current[i]) * free;
        const drag =
          (-vy + turn * current[i] * 1.36 + gust * windY * 1.3 + whirl * 1.25 * current[i + 1]) * free;
        for (let d = 0; d < 3; d++) {
          const rest = current[i + d],
            x = current[o + d],
            acc =
              d === 0
                ? side
                : d === 1
                  ? drag
                  : -vz * 0.6 * free - 0.0015 * free;
          const prev = previous[o + d];
          previous[o + d] = reset ? rest : x;
          current[o + d] =
            reset || row < 2
              ? rest
              : rest + (x - rest + (0.83 + 0.11 * sway) * (x - prev) + acc) * (0.35 + (0.6 + 0.02 * sway) * t);
        }
        if (row < 2) continue;
        limit(o, o - W * 4, 0.087);
        if (j !== 19)
          limit(o, start + (row * W + ((j + 31) % W)) * 4, 0.054 + 0.038 * t);
        limit(o, o - W * 8, 0.16);
        let x = current[o] - current[i],
          y = current[o + 1] - current[i + 1],
          z = current[o + 2] - current[i + 2];
        const length = Math.sqrt(x * x + y * y + z * z),
          bound = 0.009 + 0.12 * free;
        if (length > bound) {
          x *= bound / length;
          y *= bound / length;
          z *= bound / length;
        }
        const push = Math.max(0, -(x * nx + y * ny));
        current[o] = current[i] + x + nx * push;
        current[o + 1] = current[i + 1] + y + ny * push;
        current[o + 2] = Math.max(goal[i + 3], current[i + 2] + z);
      }
    }
  }
  // Six guide curves share the two former temple rows. Recover their rest
  // centres from the mesh once, so a change of haircut needs no JS coordinates.
  const locks = new Float32Array(60 * 4),
    lastPoint = new Float64Array(60 * 3),
    speed = new Float32Array(60 * 3);
  const { position, detail } = rig.mesh;
  for (let i = 0; i < detail.length; i += 4) {
    const tag = detail[i + 3] / 4096,
      side = Math.floor(tag);
    if (side !== 2 && side !== 3) continue;
    const u = (detail[i + 1] * 9) / 65535;
    if (Math.abs(u - Math.round(u)) > 0.01) continue;
    const q =
      ((side - 2) * 30 + Math.round((tag - side) * 4) * 10 + Math.round(u)) * 4;
    for (let d = 0; d < 3; d++) locks[q + d] += position[i + d] / 8192;
    locks[q + 3]++;
  }
  for (let i = 0; i < locks.length; i += 4) {
    for (let d = 0; d < 3; d++) locks[i + d] /= Math.max(1, locks[i + 3]);
  }
  // Sample each point in world space. This includes head motion even if
  // the walker is rooted. Express inertia in the figure's rotating frame.
  function trackHair(f, dt, reset) {
    const c = Math.cos(f.yaw),
      s = Math.sin(f.yaw);
    for (let j = 0; j < 60; j++) {
      const q = j * 4,
        o = (18 * W + (j >= 30 ? 2 : 0) + j) * 4;
      const x = locks[q],
        y = locks[q + 1],
        z = locks[q + 2];
      for (let d = 0; d < 3; d++) {
        const b = 72 + 4 * d;
        goal[o + d] =
          bones[b] * x + bones[b + 1] * y + bones[b + 2] * z + bones[b + 3];
      }
      for (let d = 0; d < 3; d++) {
        const p =
          d === 0
            ? f.x + c * goal[o] + s * goal[o + 1]
            : d === 1
              ? f.y - s * goal[o] + c * goal[o + 1]
              : f.z + goal[o + 2];
        const i = j * 3 + d,
          v = reset ? 0 : (p - lastPoint[i]) / dt;
        lastPoint[i] = p;
        acceleration[j * 3 + d] = Math.max(
          -42,
          Math.min(42, (v - speed[i]) / dt),
        );
        speed[i] = v;
      }
      const i = j * 3;
      const ax = acceleration[i],
        ay = acceleration[i + 1];
      acceleration[i] = c * ax - s * ay;
      acceleration[i + 1] = s * ax + c * ay;
    }
  }
  const acceleration = new Float32Array(180);
  function moveHair(windX, windY, reset) {
    for (let j = 0; j < 60; j++) {
      const k = j % 10,
        t = k / 9,
        family = Math.floor(j / 10) % 3;
      const o = (18 * W + j + (j >= 30 ? 2 : 0)) * 4;
      const breeze = (1 + 0.27 * Math.sin(time * 3.2 + family * 2 + t)) * t;
      for (let d = 0; d < 3; d++) {
        const i = o + d,
          x = current[i];
        const force =
          (d === 0 ? windX : d === 1 ? windY : 0) * breeze * 1.7 -
          acceleration[3 * j + d] * step * step * t * 0.62;
        current[i] =
          reset || !k
            ? 0
            : (x + 0.86 * (x - previous[i]) + force) *
              (0.76 + 0.18 * t + 0.012 * family);
        previous[i] = reset ? 0 : x;
      }
      if (!k) continue;
      // Bound curvature relative to the original curl, then project each
      // segment onto its rest length. Roots never move off the hairline.
      limit(o, o - 4, 0.0015 + 0.006 * t);

      const x = goal[o] - goal[o - 4],
        y = goal[o + 1] - goal[o - 3],
        z = goal[o + 2] - goal[o - 2];
      const a = x + current[o] - current[o - 4],
        b = y + current[o + 1] - current[o - 3],
        c = z + current[o + 2] - current[o - 2];
      const scale =
        Math.sqrt((x * x + y * y + z * z) / (a * a + b * b + c * c + 1e-12)) -
        1;
      current[o] += a * scale;
      current[o + 1] += b * scale;
      current[o + 2] += c * scale;
      // Resolve the cheek and collar in head space. Keep the offset
      // outside a tapered cross-section while allowing the curl to slide.
      const q = j * 4,
        dx = current[o],
        dy = current[o + 1],
        dz = current[o + 2];
      const px = locks[q] + bones[72] * dx + bones[76] * dy + bones[80] * dz;
      const py =
        locks[q + 1] + bones[73] * dx + bones[77] * dy + bones[81] * dz;
      const pz =
        locks[q + 2] + bones[74] * dx + bones[78] * dy + bones[82] * dz;
      const cheek = Math.max(0, Math.min(1, (py - 1.55) * 16));
      const rx = 0.06 + 0.021 * cheek,
        rz = 0.063 + 0.042 * cheek;
      const r2 = (px * px) / (rx * rx) + (pz * pz) / (rz * rz);
      if (r2 < 1) {
        const push =
          (1 / Math.sqrt(Math.max(1e-8, r2)) - 1) * Math.min(1, k * 0.5);
        for (let d = 0; d < 3; d++)
          current[o + d] +=
            push * (px * bones[72 + d * 4] + pz * bones[74 + d * 4]);
      }
    }
  }
  function advance(f, vx, vy, vz, turn, reset) {
    // Match the phase of the gust travelling over the washing lines.
    // Transform the street wind into the wearer's coordinate frame.
    const a = 0.09 * f.x + 0.05 * f.y,
      t = f.windTime ?? time;
    const gust =
      0.5 +
      0.5 * Math.sin(t * 0.31 - a) * Math.sin(t * 0.173 - a * 0.6 + 1.3) +
      0.35 * Math.max(0, Math.sin(t * 0.71 - a * 1.7));
    const height = 1 + Math.min(0.54, Math.max(0, f.z - 12) * 0.03);
    const wind =
      ((f.wind ?? 1) *
        height *
        (0.00034 + 0.00077 * gust) *
        (0.42 + Math.sin(t * 1.7 - a + 1.1))) /
      (1 + 500000 * (vx * vx + vy * vy));
    const c = Math.cos(f.yaw),
      s = Math.sin(f.yaw);
    const windX = wind * (0.874 * c - 0.486 * s),
      windY = wind * (0.874 * s + 0.486 * c);
    for (let k = 0; k < H; k++) {
      const v = k / (H - 1),
        free = v * v;
      for (let j = 0; j < W; j++) {
        const i = (k * W + j) * 4;
        const pressure = (1 + 0.46 * ca[j] + 0.35 * sa[j]) * (0.4 + 0.6 * free);
        const ax =
          (windX * pressure - vx - turn * current[i + 1] + whirl * current[i]) * free;
        const ay =
          (windY * pressure - vy + turn * current[i] + whirl * current[i + 1]) * free;
        for (let b = 0; b < 3; b++) {
          const o = i + b,
            x = current[o],
            rest = goal[o];
          const force =
            b === 0 ? ax : b === 1 ? ay : -0.002 * free - vz * free * 0.4;
          current[o] =
            reset || !k
              ? rest
              : rest +
                (x - rest + (x - previous[o]) * (0.78 + 0.16 * sway) + force) *
                  (0.42 + (0.48 + 0.065 * sway) * v);
          previous[o] = reset ? rest : x;
        }
      }
    }
    for (let k = 1; k < H; k++) {
      const v = k / (H - 1);
      for (let j = 0; j < W; j++) {
        const i = (k * W + j) * 4;
        limit(i, i - W * 4, 0.086);
        if (k > 1) limit(i, i - W * 8, 0.154);
        limit(i, (k * W + ((j + 31) % W)) * 4, 0.048 + v * 0.036);
        if (k < 4) contact(i, 48);
        const a = k < 7 ? 0 : k > 10 ? 32 : 16;
        contact(i, a);
        contact(i, a + 8);
        if (k >= 7 && k <= 10) {
          contact(i, 0);
          contact(i, 8);
        }
        if (k > 10) {
          contact(i, 16);
          contact(i, 24);
        }
        current[i + 2] = Math.max(current[i + 2], goal[i + 3]);
      }
    }
    outer(vx, vy, vz, turn, windX, windY, reset);
    moveHair(windX, windY, reset);
    // Loose pieces have a pinned root and independent strand
    // constraints in local coordinates. The last three lie over the skirt.
    for (let strand = 1; strand <= 8; strand++) {
      if (strand === 2 || strand === 3) continue;
      const j = (H + strand) * W * 4;
      const length = strand === 1 ? 0.36 : strand <= 5 ? 0.105 : 0.83;
      const joint = strand === 1 || strand >= 6 ? 2 : strand === 4 ? 9 : 33;
      for (let k = 0; k < 12; k++) {
        const i = j + 4 * k,
          d = k / 11;
        const wx = world[joint * 12 + 3],
          wy = world[joint * 12 + 7];
        for (let b = 0; b < 3; b++) {
          const o = i + b,
            x = current[o],
            root = world[joint * 12 + b * 4 + 3];
          const accel = root - goal[o];
          goal[o] = root;
          const drift =
            b === 0
              ? windX - vx - sway * turn * wy + whirl * wx
              : b === 1
                ? windY - vy + sway * turn * wx + whirl * wy
                : -vz * 0.25;
          const delta = (x - previous[o]) * 0.73 + (drift - accel * 0.31) * d;
          const bound = length * (strand > 5 ? 0.11 : 0.087) * d;
          current[o] = reset
            ? 0
            : Math.max(-bound, Math.min(bound, (x + delta) * 0.84));
          previous[o] = reset ? 0 : x;
        }
        if (k) limit(i, i - 4, length * 0.018);
      }
    }
  }
  // Two damped pendulums on the belt. Sample the world position of each
  // stud, including pelvis motion and yaw, to obtain its acceleration.
  // Row 25 stores angles, leaving the metal rigid between simulation steps.
  const studs = new Float64Array(12),
    rates = new Float32Array(4);
  const hinges = 25 * W * 4;
  let elapsed = 0;
  function hangers(f, dt, reset) {
    const c = Math.cos(f.yaw),
      s = Math.sin(f.yaw);
    for (let j = 0; j < 2; j++) {
      const i = 6 * j,
        px = -0.153 - 0.014 * j,
        pz = 0.069 - 0.055 * j;
      const x = bones[24] * px + bones[25] * 1.028 + bones[26] * pz + bones[27];
      const y = bones[28] * px + bones[29] * 1.028 + bones[30] * pz + bones[31];
      const z = bones[32] * px + bones[33] * 1.028 + bones[34] * pz + bones[35];
      for (let k = 0; k < 3; k++) {
        const p =
          k === 0
            ? f.x + c * x + s * y
            : k === 1
              ? f.y - s * x + c * y
              : f.z + z;
        const v = reset ? 0 : (p - studs[i + k]) / dt;
        const a = reset ? 0 : (v - studs[i + k + 3]) / dt;
        studs[i + k] = p;
        studs[i + k + 3] = v;
        const o = hinges + 4 * j + k;
        goal[o + 8] = reset
          ? 0
          : goal[o + 8] +
            (Math.max(-38, Math.min(38, a)) - goal[o + 8]) *
              (1 - Math.exp(-18 * dt));
      }
      const o = hinges + 4 * j;
      const ax = c * goal[o + 8] - s * goal[o + 9],
        ay = s * goal[o + 8] + c * goal[o + 9],
        az = 9.81 + goal[o + 10];
      // Project effective gravity onto the belt's lateral and forward axes.
      for (let k = 0; k < 2; k++) {
        const b = 24 + 2 * k;
        goal[o + k] = -(ax * bones[b] + ay * bones[b + 4] + az * bones[b + 8]);
      }
    }
  }
  function swingHangers(reset) {
    for (let j = 0; j < 2; j++) {
      const o = hinges + j * 4;
      for (let k = 0; k < 2; k++) {
        const i = o + k,
          r = 2 * j + k;
        const angle = current[i],
          length = j ? 0.26 : 0.29;
        previous[i] = reset ? 0 : angle;
        // Gravity, leather flex and damping. The hip limits inward travel.
        const torque =
          (goal[i] * Math.cos(angle) - 9.81 * Math.sin(angle)) / length;
        const rate = rates[r] + step * (torque - 28 * angle - 5.8 * rates[r]);
        const next = angle + rate * step;
        current[i] = reset
          ? 0
          : Math.max(k ? -0.52 : -0.32, Math.min(k ? 0.52 : 0.038, next));
        rates[r] = reset
          ? 0
          : current[i] === Math.fround(next)
            ? rate
            : -0.13 * rate;
      }
      // Project the outer folds into the belt frame. A raised knee can
      // push a scabbard outward, but gravity brings it back after the step.
      let limit = -0.04;
      for (let row = 3; row < 9; row++) {
        for (let col = 0; col < W; col++) {
          const q = ((26 + row) * W + col) * 4;
          const x = current[q] - bones[27],
            y = current[q + 1] - bones[31],
            z = current[q + 2] - bones[35];
          const side = -(x * bones[24] + y * bones[28] + z * bones[32]);
          if (side < 0.15) continue;
          const drop = 1.028 - (x * bones[25] + y * bones[29] + z * bones[33]);
          if (drop < 0.13 || drop > 0.47) continue;
          const fore = x * bones[26] + y * bones[30] + z * bones[34];
          const miss =
            fore - (0.069 - 0.055 * j + drop * (0.18 + current[o + 1]));
          const radius = side + 0.05 - 2.4 * miss * miss;
          limit = Math.min(
            limit,
            (0.153 + 0.014 * j + drop * (0.27 + 0.055 * j) - radius) / drop,
          );
        }
      }
      limit = Math.max(-0.42, limit);
      if (current[o] > limit) {
        current[o] = limit;
        rates[j * 2] = Math.min(0, rates[j * 2]);
      }
      if (reset) previous[o] = current[o];
    }
    // Stop the two guards from crossing as they swing past the thigh.
    const gap = current[hinges + 5] - current[hinges + 1];
    if (gap > 0.065) {
      const correction = (gap - 0.065) * 0.5;
      current[hinges + 1] += correction;
      current[hinges + 5] -= correction;
      const impulse = Math.max(0, rates[3] - rates[1]) * 0.56;
      rates[1] += impulse;
      rates[3] -= impulse;
    }
  }
  function update(f, dt) {
    elapsed += dt;
    const dx = f.x - lastX,
      dy = f.y - lastY,
      dz = f.z - lastZ;
    const reset = first || dx * dx + dy * dy + dz * dz > 0.49 || dt > 0.18;
    carry = reset ? step : carry + Math.min(dt, 0.066);
    if (carry >= step) {
      const c = Math.cos(f.yaw),
        s = Math.sin(f.yaw);
      const vx = (c * dx - s * dy) * 0.038,
        vy = (s * dx + c * dy) * 0.038;
      // How far she turns in one step of the cloth, whatever the frame rate.
      const rate = Math.sin(f.yaw - lastYaw) / Math.max(step, elapsed),
        turn = rate * step * (0.63 - 0.2 * sway),
        spin = f.twirl && !reset ? Math.min(10, Math.abs(rate)) : 0;
      whirl = spin * spin * step * step * 2.6;
      sway = Math.max(Math.min(1, spin / 2), f.twirl ? sway - elapsed * 0.6 : 0, 0);
      targets(f);
      trackHair(f, Math.max(step / 2, elapsed), reset);
      hangers(f, Math.max(step / 2, elapsed), reset);
      elapsed = 0;
      while (carry >= step) {
        time += step;
        carry -= step;
        advance(f, vx, vy, dz * 0.04, turn, reset);
        swingHangers(reset);
      }
      first = false;
      lastX = f.x;
      lastY = f.y;
      lastZ = f.z;
      lastYaw = f.yaw;
    }
    const blend = reset ? 1 : carry / step;
    for (let i = 0; i < data.length; i++)
      data[i] = previous[i] + (current[i] - previous[i]) * blend;
    return data;
  }
  return update;
}

function heroineGPU(gl, rig) {
  const drape = createDrape(rig),
    T = gl.TEXTURE_2D;
  const textures = [0, 1].map(() => {
    const tex = gl.createTexture();
    gl.bindTexture(T, tex);
    gl.texImage2D(T, 0, gl.RGB8, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array([90, 90, 90]));
    return tex;
  });
  // She only stands in for the real one, so her pictures come when she is first needed.
  let dressed = false;
  async function dress() {
    dressed = true;
    (await rig.mesh.atlas()).forEach((bitmap, i) => {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(T, textures[i]);
      gl.texImage2D(T, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, bitmap);
      gl.generateMipmap(T);
      gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      bitmap.close();
    });
  }
  const fabric = gl.createTexture();
  gl.bindTexture(T, fabric);
  gl.texStorage2D(T, 1, gl.RGBA32F, 32, 42);
  gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  return {
    update(f, dt) {
      gl.activeTexture(gl.TEXTURE11);
      gl.bindTexture(T, fabric);
      gl.texSubImage2D(T, 0, 0, 0, 32, 42, gl.RGBA, gl.FLOAT, drape(f, dt));
      gl.activeTexture(gl.TEXTURE0);
    },
    bind(u, bind) {
      gl.uniform1i(u.cloth, 11);
      if (u.dye) {
        if (!dressed) dress().catch((e) => console.warn("Her stand-in stays plain:", e));
        bind(u.dye, textures[0]);
        bind(u.weave, textures[1]);
      }
    },
  };
}
const figureVertex = `
layout(location=0) in vec4 position; // 1/8192 m. w: 0 shell, 1 joints
layout(location=1) in vec4 direction;
layout(location=2) in uvec4 bone;
layout(location=3) in vec4 weight;
uniform vec4 bones[195];
uniform vec4 stand;  // where it stands. w: heading
uniform mat4 shadow; // light view, used when it draws the mask
uniform float mirror;// height of the floor it is mirrored in, or -99
out vec3 p,normal,rest,restNormal;
flat out float part;
${view}
layout(location=4) in vec4 pattern;
out vec2 uv;
uniform highp sampler2D cloth;
vec3 grid(int x,int y){return texelFetch(cloth,ivec2(x&31,y),0).xyz;}
vec3 drape(float u,float v,int layer){
    vec2 ij=vec2(u*32.,clamp(v,0.,1.)*15.);
    int x=int(floor(ij.x)),y=min(14,int(ij.y));
    float fy=ij.y-float(y); y+=(layer==11||layer==15)?26:0;
    return mix(mix(grid(x,y),grid(x+1,y),fract(ij.x)),
               mix(grid(x,y+1),grid(x+1,y+1),fract(ij.x)),fy);
}
vec3 fringe(int row,float v){
    float t=clamp(v,0.,1.)*11.;
    return mix(grid(int(t),16+row),grid(int(t)+1,16+row),fract(t));
}
void tailor(inout vec3 a,inout vec3 n){
    float tag=pattern.w/4096.;
    int piece=int(tag);
    uv=pattern.xy/65535.;
    if(piece>=10){
      float u=pattern.z/65535.,v=fract(tag);
      vec3 du=drape(u+.008,v,piece)-drape(u-.008,v,piece);
      vec3 dv=drape(u,v+.012,piece)-drape(u,v-.012,piece);
      vec3 face=normalize(cross(dv,du));
      float phase=u*6.2831853*19.+1.3*v+.55*sin(37.*u+v);
      float wave=sin(phase)+.25*sin(phase*2.);
      float amp=(.003+.015*v)*(piece<=11?1.:.39);
      float offset=piece==10?0.:piece==11?.016:piece==12?.025:piece==15?.041:.052;
      a=drape(u,v,piece)+face*(offset*smoothstep(.0,.15,v)+amp*wave);
      n=normalize(face-normalize(du)*(.44+.31*v)*(cos(phase)+.5*cos(phase*2.)));
      if(piece==15){
          // A doubled edge at the cut hem of the shorter wool overskirt.
          a+=face*(.006*smoothstep(.87,1.,uv.y));
          n=normalize(n+.35*smoothstep(.94,1.,uv.y)*normalize(dv));
      }else if(piece>=12){
          vec3 edge=fringe(piece-6,v)*vec3(.7,.61,.54);
          a+=edge-face*min(0.,dot(edge,face));
      }
    }else if(piece==2||piece==3){
      float t=uv.y*9.;
      int i=int(fract(tag)*4.)*10+int(t);
      a+=mix(grid(i,16+piece),grid(i+1,16+piece),fract(t));
    }else if(piece>0 && piece<9){
      float d=piece==1?(1.032-position.y/8192.)/.43:(abs(position.x/8192.)-.415)/.12;
      a+=fringe(piece,d);
    }
}
void main(){
    vec4 q=vec4(position.xyz/8192.,1.);
    vec3 localNormal=direction.xyz;
    if(int(pattern.w/4096.)==9){
        int j=pattern.w>37888.?1:0;
        vec3 pin=vec3(-.153-.014*float(j),1.028,.069-.055*float(j));
        vec2 angle=grid(j,25).xy;
        vec2 c=cos(angle),s=sin(angle);
        mat3 swing=mat3(c.x,s.x,0.,-s.x,c.x,0.,0.,0.,1.)*
                   mat3(1.,0.,0.,0.,c.y,-s.y,0.,s.y,c.y);
        q.xyz=pin+swing*(q.xyz-pin);
        localNormal=swing*localNormal;
    }
    vec4 r0=vec4(0.),r1=vec4(0.),r2=vec4(0.);
    for(int i=0;i<4;i++){
        int b=int(bone[i])*3;float w=weight[i];
        r0+=bones[b]*w;r1+=bones[b+1]*w;r2+=bones[b+2]*w;
    }
    vec3 a=vec3(dot(r0,q),dot(r1,q),dot(r2,q));
    vec3 n=vec3(dot(r0.xyz,localNormal),dot(r1.xyz,localNormal),dot(r2.xyz,localNormal));
    tailor(a,n);
    float c=cos(stand.w),s=sin(stand.w);
    p=vec3(c*a.x+s*a.y,-s*a.x+c*a.y,a.z)+stand.xyz;
    normal=vec3(c*n.x+s*n.y,-s*n.x+c*n.y,n.z);
    rest=q.xyz;restNormal=direction.xyz;part=position.w;
    if(position.w==6.){
        vec2 d=vec2(mod(pattern.z,256.),floor(pattern.z/256.))/127.5-1.;
        vec3 strand=vec3(d,1.-abs(d.x)-abs(d.y));
        if(strand.z<0.)strand.xy=(1.-abs(d.yx))*sign(d);
        vec3 dir=vec3(dot(r0.xyz,strand),dot(r1.xyz,strand),dot(r2.xyz,strand));
        restNormal=normalize(vec3(c*dir.x+s*dir.y,-s*dir.x+c*dir.y,dir.z));
    }
#ifdef MASK
    gl_Position=shadow*vec4(p,1.);
#else
    vec3 at=p;
    if(mirror>-90.)at.z=2.*mirror-at.z;
    gl_Position=clip*vec4(at,1.);
#endif
}`;
const figureFragment = `
precision highp sampler3D;
precision highp sampler2DArray;
in vec3 p,normal,rest,restNormal;
flat in float part;
uniform sampler2DArray maps;
uniform samplerCube around;
uniform sampler2D paints,normals,depths;
uniform vec4 herLamp[5];  // w: reach
uniform vec4 herHue[5];   // w: which picture of the city is this lamp's, or -1
uniform vec4 herTile;     // and which picture of her, for the first four
uniform vec4 stand;
uniform float mirror;
layout(location=0) out vec4 pixel;
${view}
${airlight}
${dither}
${lamplight}
${portrait}
uniform sampler2D dye,weave;
in vec2 uv;
// Periodic random values across a lock. Interpolation keeps the streaks
// continuous at its seam. The footprint fades subpixel fibres into the dye.
float streak(float u,float count,float footprint){
    float x=u*count;
    vec2 a=mod(floor(x)+vec2(0.,1.),count);
    a=fract(a*.1031);
    a*=a+33.33;
    a=fract(a*(a+a));
    return (mix(a.x,a.y,smoothstep(.05,.95,fract(x)))-.5)
         * (1.-smoothstep(.45,1.36,footprint*count));
}
void main(){
    float seen=1.;
    if(mirror>-90.){
        // Only level, polished floor at the same height shows a reflection.
        ivec2 at=ivec2(gl_FragCoord.xy);
        vec4 paint=texelFetch(paints,at,0);
        vec3 fn=texelFetch(normals,at,0).xyz*2.-1.;
        vec3 floor_=locate(gl_FragCoord.xy*size.zw*2.-1.,texelFetch(depths,at,0).r);
        if(p.z<mirror+.004||abs(floor_.z-mirror)>.06||fn.z<.6)discard;
        float grazing=1.-abs(dot(toward(floor_),vec3(0.,0.,1.)));
        seen=(.06+.94*pow(grazing,4.))*(1.-smoothstep(.12,.62,paint.a))*exp(-(p.z-mirror)*(.35+3.*paint.a));
        if(seen<.004)discard;
    }
    vec3 N=normalize(normal),V=toward(p);
    vec2 tile=vec2(mod(part,4.),floor(part/4.));
    vec2 coords=uv;
    if(part==8.)coords=clamp(vec2(.5+rest.x/.18,(rest.y-1.53)/.225),.002,.998);
    vec2 grad=coords;
    if(part==7.){
        grad.y*=rest.y<1.?4.:2.;
        coords.y=fract(grad.y);
    }
    vec2 st=(tile+.004+.992*coords)*.25;
    vec2 ds=dFdx(grad)*.248,dt=dFdy(grad)*.248;
    vec3 base=pow(textureGrad(dye,st,ds,dt).rgb,vec3(2.2));
    if(part==8.)base=mix(vec3(.51,.25,.16),base,smoothstep(.028,.069,rest.z));
    if(part==1.||part==2.||part==13.||part==14.){
        vec2 thread=rest.y<1.?uv*vec2(5.,2.8):uv*vec2(2.,1.);
        vec2 small=(tile+.02+.96*fract(thread))*.25;
        base*=.73+textureGrad(dye,small,dFdx(thread)*.24,dFdy(thread)*.24).r*2.35;
    }
    vec3 sample_=textureGrad(weave,st,ds,dt).rgb;
    float rough=clamp(sample_.g,.16,.98),metal=sample_.b;
    if(part==9.){
        vec2 eye=vec2(abs(rest.x)-.0315,rest.y-1.639);
        float r=length(eye);
        float fibres=sin(atan(eye.y,eye.x)*43.+r*620.);
        vec3 iris=vec3(.115,.063,.029)*(.92+.16*fibres);
        iris*=.18+.82*smoothstep(.0021,.0028,r)*(1.-smoothstep(.0043,.0061,r));
        base=mix(iris,vec3(.65,.53,.445),smoothstep(.0059,.0063,r));
        base*=.105+.65*(1.-smoothstep(.15,.88,uv.y));
        rough=.16;
        base+=vec3(.68)* (1.-smoothstep(.00022,.00076,length(eye-vec2(sign(rest.x)*.0016,.0013))));
    }
    if(part==11.){
        float lower=1.-smoothstep(1.572,1.575,rest.y);
        float corners=smoothstep(.014,.026,abs(rest.x));
        base=mix(vec3(.25,.043,.032),vec3(.42,.08,.058),lower);
        base*=(.24+.76*smoothstep(.0,.34,uv.y))*(1.-.52*corners);
        rough=mix(.5,.32,lower)+.12*corners;
    }
    if(part==8.){
        vec2 face=vec2(abs(rest.x),rest.y);
        float cheek=1.-smoothstep(.0,.029,length(face-vec2(.042,1.614)));
        float nose=1.-smoothstep(.0,.019,length(face-vec2(0.,1.604)));
        vec2 lid=vec2((face.x-.032)/.018,(face.y-1.638)/.009);
        base*=1.-.63*(1.-smoothstep(.7,1.38,length(lid)));
        rough=.52-.20*max(cheek,nose);
    }
    // Fine wires can cover only a fraction of a pixel. Preserve their
    // specular energy through the mip chain using the thread mask.
    if(part==7.){
        float thread=smoothstep(.02,.4,sample_.b);
        vec3 wire=coords.x<.058||coords.x>.942?vec3(1.,.58,.17):vec3(.95,.95,.92);
        base=mix(base,wire,thread);
        metal=thread;
        rough=mix(.86,.2,thread);
    }
    // Chased metal: brighter than the picture it was painted from.
    else if(metal>.5){
        float v=max(base.r,max(base.g,base.b));
        base=mix(base,base/max(v,.05)*.92,.6);
        rough=max(.16,rough*.7);
    }
    float h=sample_.r*(part==6.?.00004:part==8.?.00007:part==7.?.0011:.0007);
    vec3 dx=dFdx(p),dy=dFdy(p),r1=cross(dy,N),r2=cross(N,dx);
    float det=dot(dx,r1);
    vec3 bent=abs(det)*N-sign(det)*(dFdx(h)*r1+dFdy(h)*r2);
    if(dot(bent,bent)>1e-18)N=normalize(bent);
    if(dot(N,V)<0.)N=-N;
    bool wool=part==1.||part==2.||part==7.||part==13.||part==14.;
    bool skin=part==0.||part==8.;
    // Blue-black dye, with the wire embroidery left exposed.
    // The vertical UV follows the comb direction, even around the bun.
    vec3 tangent=vec3(0.,0.,1.);
    float thread=0.;
    float footprint=fwidth(uv.x)+.16*fwidth(uv.y);
    if(part==6.){
        tangent=normalize(restNormal);
        float az=uv.x*6.2831853;
        float comb=uv.x+.011*sin(dot(rest,vec3(57.,23.,14.)))+.008*sin(uv.y*13.+az*2.)+.003*sin(uv.y*24.-az*4.);
        float bundle=streak(comb,17.,footprint);
        float fine=streak(comb+.002*sin(uv.y*29.+az),47.,footprint);
        float wisps=streak(comb-.0025*sin(uv.y*23.-az),89.,footprint);
        thread=.53*bundle+1.46*fine+1.55*wisps;
        base=base.g*vec3(.15,.169,.195)*max(.23,1.+.83*thread);
        rough=.62-.095*thread;
        base+=vec3(.006,.006,.007)*smoothstep(.23,.68,thread);
        N=normalize(N+cross(N,tangent)*thread*.22);
        tangent=normalize(tangent+N*(.075*thread+.025*sin(uv.y*18.+az)));
    }
    // Black wool: what falls on it stays there. Only the metal answers.
    if(wool)base*=mix(vec3(.085,.09,.1),vec3(1.),metal);
    if(part==3.||part==15.)base*=mix(vec3(.11,.13,.15),vec3(1.),metal);
    if(rest.y>=0.&&rest.y<=1.&&wool){
        float edgeLine=1.-smoothstep(.003,.011,abs(uv.y-.981));
        if(part==2.)base*=vec3(1.65,1.6,1.57);
        if(part==13.)base*=.6;
        if(part!=7.){
            base+=vec3(.004,.0032,.0024)*edgeLine;
            rough=mix(rough,.44,edgeLine);
        }
    }
    vec3 F0=mix(vec3(wool?.003:part==6.?.007:part==9.?.042:skin?.035:.038),base,metal);
    vec3 diffuse=base*(1.-metal*.86);
    float open=.71+.29*smoothstep(-.7,.5,N.z);
    vec3 ambient=glow(p+N*.7+vec3(0.,0.,.2))*.15+glow(p-N*.5+vec3(0.,0.,.6))*.05+NIGHT;
    vec3 color=diffuse*ambient*open*1.15;
    float a=max(.05,rough*rough),ndv=clamp(dot(N,V),.03,1.),turn=grain()*6.2832;
    vec3 geometric=normalize(normal);
    if(dot(geometric,V)<0.)geometric=-geometric;
    for(int i=0;i<5;i++){
        vec3 d=herLamp[i].xyz-p;
        float d2=dot(d,d),r2=herLamp[i].w*herLamp[i].w;
        if(d2>r2)continue;
        vec3 L=d*inversesqrt(d2);
        float ndl=dot(N,L);
        float fade=1.-d2/r2,soft=max(0.,(ndl+.12)/1.12);
        vec3 E=herHue[i].rgb*(fade*fade/(d2+.35));
        if(ndl>-.12){
            // Posts and railings draw across her, and she shades herself.
            vec3 off=p+geometric*.02;
            if(herHue[i].w>=0.)E*=mix(1.,.5*(reaches(int(herHue[i].w),off-herLamp[i].xyz,.05)
                +reaches(int(herHue[i].w),off+(fract(turn*vec3(1.,3.7,7.1))-.5)*.06-herLamp[i].xyz,.05)),fract(herHue[i].w));
            if(i<4&&herTile[i]>=0.)E*=1.-blocked(int(herTile[i]),off,.0035,.03,turn);
        }
        color+=E*soft*diffuse*open;
        if(skin)color+=E*base*vec3(.16,.059,.036)*clamp(.55-abs(ndl),0.,1.);
        if(part==6.){
            vec3 h=normalize(L+V);
            float tilt=abs(dot(tangent,h));
            float sheen=pow(max(0.,1.-tilt*tilt),21.);
            float glint=sheen*sheen*sheen;
            color+=E*soft*vec3(.035,.037,.043)*(.61*sheen+.41*glint)
                 *max(.09,.86+1.09*thread);
        }
        if(ndl<=0.)continue;
        vec3 H=normalize(L+V);
        float nh=max(0.,dot(N,H)),k=nh*nh*(a*a-1.)+1.;
        // Thread and chasing turn every way a little, so metal glitters wide.
        float gloss=a*a/(4.*k*k*max(.1,dot(L,H)*dot(L,H))*(rough+.5));
        color+=E*ndl*F0*min(mix(14.,30.,metal),gloss)+E*metal*base*(1.9*pow(nh,9.)+.35)*soft;
    }
    vec3 F=F0+(max(vec3(1.-rough),F0)-F0)*pow(1.-ndv,5.);
    vec3 room=textureLod(around,reflect(-V,N),rough*6.5).rgb;
    color+=room*F*open*mix(part==6.?.1:wool?.05:.5,2.3,metal);
    if(part==6.){
        // Broad sky reflection across the fibres fills the dark side
        // between lamps. Keep it directional as the head turns.
        vec3 sky=normalize(V+vec3(.12,-.16,1.05));
        float alignment=dot(tangent,sky);
        float band=pow(max(0.,1.-alignment*alignment),5.);
        float silk=max(.04,.52+.88*thread+.74*smoothstep(.2,.76,thread));
        color+=min(ambient,vec3(.043))*vec3(.24,.185,.16)*open*(.23+.77*band)*silk;
    }
    float edge=pow(1.-ndv,2.1);
    // The least hint of an outline, and only where there is light for it.
    color+=ambient*edge*(wool?.022:part==6.?.05:.12)*vec3(.9,.91,1.);
    color+=base*(skin?.14:wool||part==6.?.02:.04)+metal*base*(.05+2.4*ambient);
    if(mirror>-90.)pixel=vec4(color*seen,seen*.8);
    else pixel=vec4(color,1.);
}`;
