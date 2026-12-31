// Unpacks the city's mesh away from the page's own thread.
//
// Every face is kept once, as seven RGBA16I texels, and its four corners are
// worked out in the vertex shader. That takes a third of the memory of an
// ordinary vertex buffer and leaves far less to upload.
//   0 corner x y z, layer | style   1 edge u, red | green   2 edge v, blue | glow
//   3 warp of the far corner, house 4 light atlas x y w h   5 texture u v du dv
//   6 one packed normal a corner (curved faces only)
const FACE_TEXELS = 7,
  FACES_ROW = 585,
  FACE_WIDTH = 4096;

/** Runs inside a worker, so it may use nothing from outside. */
async function unpackMesh({ blob, count, curved, units, batches, roof, split, lods, layout, grid }) {
  const raw = await new Response(
    new Blob([blob]).stream().pipeThrough(new DecompressionStream("gzip")),
  ).arrayBuffer();
  const bytes = new Uint8Array(raw),
    cols = [];
  for (let k = 0; k < 20; k++) {
    if (!split) {
      cols.push(new Int16Array(raw, k * 2 * count, count));
      continue;
    }
    // Low and high bytes travel apart, which packs better.
    const c = new Int16Array(count),
      at = k * 2 * count;
    for (let i = 0; i < count; i++) c[i] = bytes[at + i] | (bytes[at + count + i] << 8);
    if (k === 12) for (let i = 1; i < count; i++) c[i] += c[i - 1];
    cols.push(c);
  }
  const attr = (k) => bytes.subarray((40 + k) * count, (41 + k) * count),
    bent = new Int8Array(raw, count * 48),
    house = bytes.subarray(count * 48 + curved * 12); // low bytes, then high
  const [ax, ay, az, ux, uy, uz, wx, wy, wz, vx, vy, vz, lx, ly, lw, lh, tu, tv, du, dv] = cols,
    [red, green, blue, layers, emits, details, styles] = [0, 1, 2, 3, 4, 5, 6].map(attr);
  // Undo the row deltas. Sixteen bit wrap-around is intended.
  for (const c of [ax, ay, az]) for (let i = 1; i < count; i++) c[i] += c[i - 1];

  // Faces are ordered by shading class, then block, then size. Any level of
  // detail of a block is then simply the front part of its range.
  const parts = [...batches.map((b) => b[0]), roof],
    P = parts.length,
    T = lods.length,
    sizes = new Uint32Array(3 * P * T),
    owner = new Uint32Array(count);
  const slotOf = (f, p) => {
    const kind = layers[f] & 63,
      group = kind === 40 ? 1 : kind === 16 ? 2 : 0;
    let tier = 0;
    while (tier + 1 < T && details[f] >= lods[tier + 1]) tier++;
    return (group * P + p) * T + (T - 1 - tier);
  };
  for (let p = 0, f = 0; p < P; p++)
    for (const end = f + parts[p]; f < end; f++) sizes[(owner[f] = slotOf(f, p))]++;
  // The house a whole block belongs to, counted from one, or none.
  const homes = new Uint16Array(batches.length);
  for (let p = 0, f = 0; p < homes.length; f += parts[p++]) {
    const of = (i) => house[i] | (house[count + i] << 8),
      home = of(f);
    let i = f + 1;
    while (i < f + parts[p] && of(i) === home) i++;
    if (i === f + parts[p]) homes[p] = home;
  }
  const starts = new Uint32Array(sizes.length);
  for (let i = 1; i < starts.length; i++) starts[i] = starts[i - 1] + sizes[i - 1];
  // ranges[(group * P + part) * T + level] = first index and number of indices
  const ranges = new Uint32Array(3 * P * T * 2);
  for (let g = 0; g < 3 * P; g++)
    for (let level = 0; level < T; level++) {
      let n = 0;
      for (let k = 0; k < T - level; k++) n += sizes[g * T + k];
      ranges[(g * T + level) * 2] = starts[g * T] * 6;
      ranges[(g * T + level) * 2 + 1] = n * 6;
    }

  const { texels, row, width } = layout,
    height = Math.ceil(count / row),
    data = new Int16Array(width * height * 4);
  // Unit vector folded onto a square, a byte a side.
  const fold = (x, y, z) => {
    const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
    let a = x / l,
      b = y / l;
    if (z < 0) [a, b] = [(1 - Math.abs(b)) * (a < 0 ? -1 : 1), (1 - Math.abs(a)) * (b < 0 ? -1 : 1)];
    return (Math.round(a * 127) & 255) | ((Math.round(b * 127) & 255) << 8);
  };
  const next = starts.slice();
  for (let f = 0, curve = 0; f < count; f++) {
    const at = next[owner[f]]++,
      o = (Math.floor(at / row) * width + (at % row) * texels) * 4;
    data[o] = ax[f]; data[o + 1] = ay[f]; data[o + 2] = az[f]; data[o + 3] = layers[f] | (styles[f] << 8);
    data[o + 4] = ux[f]; data[o + 5] = uy[f]; data[o + 6] = uz[f]; data[o + 7] = red[f] | (green[f] << 8);
    data[o + 8] = vx[f]; data[o + 9] = vy[f]; data[o + 10] = vz[f]; data[o + 11] = blue[f] | (emits[f] << 8);
    data[o + 12] = wx[f]; data[o + 13] = wy[f]; data[o + 14] = wz[f];
    data[o + 15] = house[f] | (house[count + f] << 8);
    data[o + 16] = lx[f]; data[o + 17] = ly[f]; data[o + 18] = lw[f]; data[o + 19] = lh[f];
    data[o + 20] = tu[f]; data[o + 21] = tv[f]; data[o + 22] = du[f]; data[o + 23] = dv[f];
    if (layers[f] & 64) {
      for (let i = 0; i < 4; i++)
        data[o + 24 + i] = fold(
          bent[curve + i * 3 * curved],
          bent[curve + (i * 3 + 1) * curved],
          bent[curve + (i * 3 + 2) * curved],
        );
      curve++;
    }
  }
  const index = new Uint32Array(count * 6);
  for (let f = 0, i = 0, k = 0; f < count; f++, k += 4) {
    index[i++] = k; index[i++] = k + 1; index[i++] = k + 2;
    index[i++] = k; index[i++] = k + 2; index[i++] = k + 3;
  }

  // A coarse solid copy of the city tells which lamps can see the walker.
  const { cell, gx, gz, floor } = grid,
    solid = new Uint32Array((gx * gx * gz) / 32),
    s = 1 / units;
  for (let p = 0, f = 0; p < batches.length; p++)
    for (const end = f + batches[p][0]; f < end; f++) {
      const l = layers[f] & 63;
      if (batches[p][1] > 2 || l === 16 || l === 6) continue;
      const u = Math.hypot(ux[f], uy[f], uz[f]) * s,
        v = Math.hypot(vx[f], vy[f], vz[f]) * s;
      if (Math.min(u, v) < 0.3) continue;
      const a = Math.ceil(u / 0.3),
        b = Math.ceil(v / 0.3);
      for (let i = 0; i <= a; i++)
        for (let j = 0; j <= b; j++) {
          const m = (i / a) * s,
            n = (j / b) * s,
            X = Math.floor((ax[f] * s + ux[f] * m + vx[f] * n) / cell + gx / 2),
            Y = Math.floor((ay[f] * s + uy[f] * m + vy[f] * n) / cell + gx / 2),
            Z = Math.floor((az[f] * s + uz[f] * m + vz[f] * n + floor) / cell);
          if (X < 0 || Y < 0 || Z < 0 || X >= gx || Y >= gx || Z >= gz) continue;
          const c = (Z * gx + Y) * gx + X;
          solid[c >> 5] |= 1 << (c & 31);
        }
    }
  return { data, index, ranges, solid, height, homes };
}

function buildMesh(blob, district, lods, grid) {
  const job = {
    blob,
    lods,
    grid,
    layout: { texels: FACE_TEXELS, row: FACES_ROW, width: FACE_WIDTH },
    ...Object.fromEntries(["count", "curved", "units", "batches", "roof", "split"].map((k) => [k, district[k]])),
  };
  return new Promise((ok, fail) => {
    const source = `const run=${unpackMesh};onmessage=async(e)=>{try{const r=await run(e.data);
      postMessage(r,[r.data.buffer,r.index.buffer,r.ranges.buffer,r.solid.buffer])}catch(e){postMessage({error:String(e)})}}`;
    const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
    // Without workers it still opens, only less smoothly.
    const here = () => unpackMesh(job).then(ok, fail);
    let worker;
    try {
      worker = new Worker(url);
    } catch {
      here();
      return;
    }
    const done = () => {
      worker.terminate();
      URL.revokeObjectURL(url);
    };
    worker.onmessage = ({ data }) => {
      done();
      data.error ? fail(Error("The city could not be unpacked: " + data.error)) : ok(data);
    };
    worker.onerror = () => {
      done();
      here();
    };
    worker.postMessage(job);
  });
}
