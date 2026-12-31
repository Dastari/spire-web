// Unpacks the baked city, then draws it. Nothing is fetched from
// other sites. See pipeline/.
async function createRenderer(canvas, report = () => {}) {
  const gl = canvas.getContext("webgl2", {
    antialias: false,
    alpha: false,
    depth: false,
    powerPreference: "high-performance",
  });
  if (!gl)
    throw Error(
      "WebGL 2 is required. Enable hardware acceleration to enter Lowtown.",
    );
  if (!gl.getExtension("EXT_color_buffer_float"))
    throw Error("This graphics driver cannot draw to high range textures.");
  const multi = gl.getExtension("WEBGL_multi_draw"),
    aniso = gl.getExtension("EXT_texture_filter_anisotropic");
  gl.getExtension("KHR_parallel_shader_compile");
  const TEX = gl.TEXTURE_2D,
    ARRAY = gl.TEXTURE_2D_ARRAY,
    CUBE = gl.TEXTURE_CUBE_MAP,
    VOLUME = gl.TEXTURE_3D;

  // ---------------------------------------------------------------- programs
  const pending = [];
  function program(vs, fs, defines = "") {
    const p = gl.createProgram(),
      shaders = [];
    for (const [type, src] of [
      [gl.VERTEX_SHADER, vs],
      [gl.FRAGMENT_SHADER, fs],
    ]) {
      const sh = gl.createShader(type);
      gl.shaderSource(
        sh,
        "#version 300 es\nprecision highp float;\nprecision highp int;\n" +
          defines +
          src,
      );
      gl.compileShader(sh);
      gl.attachShader(p, sh);
      shaders.push(sh);
    }
    gl.linkProgram(p);
    const u = {};
    pending.push(() => {
      if (!gl.getProgramParameter(p, gl.LINK_STATUS))
        throw Error(
          shaders.map((s) => gl.getShaderInfoLog(s)).join("\n") +
            gl.getProgramInfoLog(p),
        );
      for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
        const key = gl.getActiveUniform(p, i).name.replace("[0]", "");
        u[key] = gl.getUniformLocation(p, key);
      }
      const block = gl.getUniformBlockIndex(p, "View");
      if (block !== gl.INVALID_INDEX) gl.uniformBlockBinding(p, block, 0);
    });
    return () => {
      gl.useProgram(p);
      return u;
    };
  }
  const lite = "#define LITE\n",
    depthOnly = "#define DEPTH\n";
  const programs = {
    depth: program(solidVertex, depthFragment, depthOnly),
    solid: program(solidVertex, solidFragment),
    windows: program(solidVertex, windowFragment),
    solidLite: program(solidVertex, solidFragment, lite),
    windowsLite: program(solidVertex, windowFragment, lite),
    resolve: program(screenVertex, resolveFragment),
    ripple: program(screenVertex, rippleFragment),
    water: program(waterVertex, waterFragment),
    fall: program(fallVertex, fallFragment),
    cable: program(cableVertex, cableFragment),
    cloth: program(clothVertex, clothFragment),
    bulb: program(bulbVertex, bulbFragment),
    dial: program(dialVertex, dialFragment),
    steam: program(steamVertex, steamFragment),
    lamp: program(lampVertex, lampFragment),
    route: program(routeVertex, routeFragment),
    air: program(screenVertex, airFragment),
    mix: program(screenVertex, mixFragment),
    shrink: program(screenVertex, shrinkFragment),
    grow: program(screenVertex, growFragment),
    grade: program(screenVertex, gradeFragment),
    finish: program(screenVertex, finishFragment),
    noise: program(screenVertex, noiseFragment),
    fluence: program(screenVertex, fluenceFragment),
    heading: program(screenVertex, headingFragment),
  };

  // ---------------------------------------------------------------- textures
  function texture(kind = TEX, filter = gl.LINEAR, wrap = gl.CLAMP_TO_EDGE) {
    const t = gl.createTexture();
    gl.bindTexture(kind, t);
    gl.texParameteri(kind, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(
      kind,
      gl.TEXTURE_MAG_FILTER,
      filter === gl.NEAREST ? gl.NEAREST : gl.LINEAR,
    );
    for (const axis of [
      gl.TEXTURE_WRAP_S,
      gl.TEXTURE_WRAP_T,
      gl.TEXTURE_WRAP_R,
    ])
      gl.texParameteri(kind, axis, wrap);
    return t;
  }
  let unit = 0;
  function bind(location, t, kind = TEX) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(kind, t);
    gl.uniform1i(location, unit++);
  }
  const image = async (blob) => {
    return createImageBitmap(new Blob([decode(blob)], { type: "image/webp" }), {
      premultiplyAlpha: "none",
      colorSpaceConversion: "none",
    });
  };
  /** Assets are blobs, or base64 text in the single-file build. */
  function decode(encoded) {
    if (encoded instanceof Blob) return encoded;
    if (Uint8Array.fromBase64) return Uint8Array.fromBase64(encoded);
    const str = atob(encoded),
      data = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) data[i] = str.charCodeAt(i);
    return data;
  }
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  report("Unpacking the city");
  const inflate = new Response(
    new Blob([decode(district.mesh)])
      .stream()
      .pipeThrough(new DecompressionStream("gzip")),
  ).arrayBuffer();
  const [lightSheet, headingSheet, fogSheet, ...tiles] = await Promise.all([
    image(district.lighting),
    image(district.heading),
    image(district.fog),
    ...surfaces.map((m) => image(m[1])),
  ]);
  const maps = texture(ARRAY, gl.LINEAR_MIPMAP_LINEAR, gl.REPEAT);
  const tile = tiles[0].width;
  gl.texStorage3D(
    ARRAY,
    1 + Math.floor(Math.log2(tile)),
    gl.RGBA8,
    tile,
    tile,
    tiles.length,
  );
  tiles.forEach((img, i) => {
    gl.texSubImage3D(
      ARRAY,
      0,
      0,
      0,
      i,
      tile,
      tile,
      1,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      img,
    );
    img.close();
  });
  gl.generateMipmap(ARRAY);
  if (aniso) gl.texParameterf(ARRAY, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 6);
  const atlas = [lightSheet.width, lightSheet.height];
  const lightmap = texture();
  gl.texImage2D(TEX, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, lightSheet);
  pending.splice(0).forEach((check) => check());

  const scratch = gl.createFramebuffer(),
    blank = gl.createVertexArray();
  function onto(t, w, h, slice = -1) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, scratch);
    if (slice < 0)
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        TEX,
        t,
        0,
      );
    else
      gl.framebufferTextureLayer(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        t,
        0,
        slice,
      );
    gl.viewport(0, 0, w, h);
  }
  function screen() {
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  gl.bindVertexArray(blank);
  function temporary(img, format = gl.RGB8, source = gl.RGB) {
    const t = texture(TEX, gl.NEAREST);
    gl.texImage2D(TEX, 0, format, source, gl.UNSIGNED_BYTE, img);
    return t;
  }
  // The dominant light direction arrives as two stacked grey images, possibly
  // at a lower resolution than the light itself.
  const headingSize = [headingSheet.width, headingSheet.height / 2];
  const heading = texture();
  gl.texStorage2D(TEX, 1, gl.RG8, ...headingSize);
  {
    const sheet = temporary(headingSheet);
    onto(heading, ...headingSize);
    const u = programs.heading();
    unit = 0;
    bind(u.sheet, sheet);
    gl.uniform1f(u.rows, headingSize[1]);
    screen();
    gl.deleteTexture(sheet);
  }
  const fluence = texture(VOLUME);
  gl.texStorage3D(VOLUME, 1, gl.RGBA16F, 128, 128, 40);
  {
    const sheet = temporary(fogSheet);
    const u = programs.fluence();
    unit = 0;
    bind(u.sheet, sheet);
    for (let k = 0; k < 40; k++) {
      onto(fluence, 128, 128, k);
      gl.uniform2f(u.slot, (k % 8) * 128, (k >> 3) * 128);
      screen();
    }
    gl.deleteTexture(sheet);
  }
  const noises = texture(VOLUME, gl.LINEAR, gl.REPEAT);
  gl.texStorage3D(VOLUME, 1, gl.RGBA8, 96, 96, 96);
  {
    const u = programs.noise();
    for (let k = 0; k < 96; k++) {
      onto(noises, 96, 96, k);
      gl.uniform1f(u.slice, (k + 0.5) / 96);
      screen();
    }
  }
  for (const img of [lightSheet, headingSheet, fogSheet]) img.close();
  const ripples = texture(TEX, gl.LINEAR_MIPMAP_LINEAR, gl.REPEAT);
  gl.texStorage2D(TEX, 9, gl.RGBA16F, 256, 256);

  // ---------------------------------------------------------------- the mesh
  const raw = await inflate,
    count = district.count;
  const cols = new Int16Array(raw, 0, count * 20),
    attrs = new Uint8Array(raw, count * 40, count * 8),
    bent = new Int8Array(raw, count * 48);
  const STRIDE = 32,
    vertices = new ArrayBuffer(count * 4 * STRIDE);
  const shorts = new Int16Array(vertices),
    ushorts = new Uint16Array(vertices),
    bytes = new Uint8Array(vertices),
    ints = new Int32Array(vertices);
  const pack = (x, y, z, w = 0) =>
    (Math.round(x * 511) & 1023) |
    ((Math.round(y * 511) & 1023) << 10) |
    ((Math.round(z * 511) & 1023) << 20) |
    (w << 30);
  const col = (k) => cols.subarray(k * count, (k + 1) * count);
  const attr = (k) => attrs.subarray(k * count, (k + 1) * count);
  const [ax, ay, az, ux, uy, uz, wx, wy, wz, vx, vy, vz] = Array.from(
    { length: 12 },
    (_, k) => col(k),
  );
  const [lx, ly, lw, lh] = [12, 13, 14, 15].map(
      (k) => new Uint16Array(raw, k * count * 2, count),
    ),
    [tu, tv, du, dv] = [16, 17, 18, 19].map(col),
    [red, green, blue, layers, emits, details, styles] = [
      0, 1, 2, 3, 4, 5, 6,
    ].map(attr);
  let px = 0,
    py = 0,
    pz = 0,
    curve = 0;
  const curves = district.curved,
    classes = new Uint8Array(count);
  for (let f = 0; f < count; f++) {
    // Undo the row deltas. Sixteen bit wrap-around is intended.
    px = ((px + ax[f]) << 16) >> 16;
    py = ((py + ay[f]) << 16) >> 16;
    pz = ((pz + az[f]) << 16) >> 16;
    const Ux = ux[f],
      Uy = uy[f],
      Uz = uz[f],
      Vx = vx[f],
      Vy = vy[f],
      Vz = vz[f];
    let nx = Uy * Vz - Uz * Vy,
      ny = Uz * Vx - Ux * Vz,
      nz = Ux * Vy - Uy * Vx;
    const nl = 1 / (Math.hypot(nx, ny, nz) || 1),
      ul = Math.hypot(Ux, Uy, Uz) || 1,
      vl = Math.hypot(Vx, Vy, Vz) || 1;
    const normal = pack(nx * nl, ny * nl, nz * nl),
      tangent = pack(Ux / ul, Uy / ul, Uz / ul);
    const layer = layers[f],
      kind = layer & 63,
      soft = layer & 64,
      facade = kind === 40;
    classes[f] = facade ? 1 : kind === 16 ? 2 : 0;
    const cellW = facade ? (ul / district.units / (du[f] / 256)) * 32 : 0,
      cellH = facade ? (vl / district.units / (dv[f] / 256)) * 32 : 0;
    const ring = styles[f] && !facade;
    for (let i = 0; i < 4; i++) {
      const u = +(i === 1 || i === 2),
        v = +(i >= 2),
        o = (f * 4 + i) * STRIDE,
        s = o >> 1;
      shorts[s] = px + u * Ux + v * Vx + (i === 2 ? wx[f] : 0);
      shorts[s + 1] = py + u * Uy + v * Vy + (i === 2 ? wy[f] : 0);
      shorts[s + 2] = pz + u * Uz + v * Vz + (i === 2 ? wz[f] : 0);
      bytes[o + 6] = layer;
      bytes[o + 7] = styles[f];
      shorts[s + 4] = ring ? tu[f] : tu[f] + u * du[f];
      shorts[s + 5] = ring ? tv[f] : tv[f] + (1 - v) * dv[f];
      ushorts[s + 6] = lx[f] + u * (lw[f] - 1);
      ushorts[s + 7] = ly[f] + v * (lh[f] - 1);
      bytes[o + 16] = red[f];
      bytes[o + 17] = green[f];
      bytes[o + 18] = blue[f];
      bytes[o + 19] = emits[f];
      ints[(o + 20) >> 2] = soft
        ? pack(
            bent[curve + i * 3 * curves] / 127,
            bent[curve + (i * 3 + 1) * curves] / 127,
            bent[curve + (i * 3 + 2) * curves] / 127,
          )
        : normal;
      ints[(o + 24) >> 2] = tangent;
      bytes[o + 28] = Math.min(255, cellW);
      bytes[o + 29] = Math.min(255, cellH);
    }
    if (soft) curve++;
  }
  // Three materials times four levels of detail, each in the same spatial
  // order, so neighbouring blocks merge into one range.
  const CLASSES = 3,
    LODS = [0, 7, 20, 55];
  const batches = district.batches.map((box) => ({
    count: box[0],
    kind: box[1],
    x: box[2],
    y: box[3],
    z: box[4],
    ex: box[5],
    ey: box[6],
    ez: box[7],
    ranges: LODS.map(() => []),
    hidden: 0,
    near: 0,
  }));
  const lid = {
    count: district.roof,
    kind: 0,
    ranges: LODS.map(() => []),
    lid: true,
  };
  let needed = 0;
  const parts = [...batches, lid];
  {
    let f = 0;
    for (const b of parts) {
      b.from = f;
      f += b.count;
    }
    for (let i = 0; i < count; i++)
      for (const limit of LODS) if (details[i] >= limit) needed += 6;
  }
  const indices = new Uint32Array(needed);
  let written = 0;
  LODS.forEach((limit, lod) => {
    for (let group = 0; group < CLASSES; group++)
      for (const b of parts) {
        const start = written;
        for (let f = b.from; f < b.from + b.count; f++) {
          if (classes[f] !== group || details[f] < limit) continue;
          const k = f * 4;
          indices[written++] = k;
          indices[written++] = k + 1;
          indices[written++] = k + 2;
          indices[written++] = k;
          indices[written++] = k + 2;
          indices[written++] = k + 3;
        }
        b.ranges[lod][group] = [start, written - start];
      }
  });
  const city = gl.createVertexArray();
  gl.bindVertexArray(city);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
  for (let i = 0; i < 5; i++) gl.enableVertexAttribArray(i);
  gl.vertexAttribIPointer(0, 4, gl.SHORT, STRIDE, 0);
  gl.vertexAttribIPointer(1, 4, gl.SHORT, STRIDE, 8);
  gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, STRIDE, 16);
  gl.vertexAttribIPointer(3, 2, gl.UNSIGNED_INT, STRIDE, 20);
  gl.vertexAttribIPointer(4, 4, gl.UNSIGNED_BYTE, STRIDE, 28);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
  const still = batches.filter((b) => b.kind < 3),
    tram = batches.filter((b) => b.kind === 3),
    lifts = [4, 5, 6, 7].map((k) => batches.filter((b) => b.kind === k)),
    tubes = batches.filter((b) => b.kind === 9);

  // ---------------------------------------------------------------- moving parts
  function instances(widths, data, usage = gl.STATIC_DRAW) {
    const vao = gl.createVertexArray(),
      buffer = gl.createBuffer(),
      size = widths.reduce((a, b) => a + b);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, usage);
    let at = 0;
    widths.forEach((n, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, size * 4, at * 4);
      gl.vertexAttribDivisor(i, 1);
      at += n;
    });
    return { vao, buffer, data, size, count: data.length / size };
  }
  function upload(set) {
    gl.bindBuffer(gl.ARRAY_BUFFER, set.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, set.data);
  }
  const seedOf = (i) => (i * 0.61803) % 1;
  const wireData = district.wires.map(
    ([ax, ay, az, bx, by, bz, sag, radius], i) => [
      [ax, ay, az, sag],
      [bx, by, bz, radius],
      seedOf(i),
    ],
  );
  const cables = instances(
    [4, 4, 1],
    new Float32Array(
      wireData.filter((w) => w[1][3] > 0).flatMap(([a, b, s]) => [...a, ...b, s]),
    ),
  );
  const washing = instances(
    [4, 4, 4, 4, 1],
    new Float32Array(
      district.cloths.flatMap(
        ([wire, t0, t1, drop, r, g, b, art, weight], i) => [
          ...wireData[wire][0],
          ...wireData[wire][1],
          t0,
          t1,
          drop,
          weight,
          r,
          g,
          b,
          art,
          // The cloth has to follow the very cable it is pegged to.
          wireData[wire][2],
        ],
      ),
    ),
  );
  const strung = district.wires.flatMap(([, , , , , , , , bulbs], i) =>
    Array.from({ length: bulbs || 0 }, (_, k) => [
      0,
      0,
      0,
      0.045,
      1,
      0.62,
      0.28,
      2.6,
      ...wireData[i][0],
      ...wireData[i][1],
      (k + 0.5) / bulbs,
      wireData[i][2],
    ]),
  );
  const loose = [
    ...district.faulty.map(([x, y, z, r, g, b]) => {
      const m = Math.max(r, g, b);
      return [x, y, z, 0.07, r / m, g / m, b / m, 1];
    }),
    ...district.beacons.map(([x, y, z]) => [x, y, z, 0.16, 1, 0.05, 0.02, 1]),
  ].map((v) => [...v, 0, 0, 0, 0, 0, 0, 0, 0, -1, 0]);
  const bulbs = instances(
    [4, 4, 4, 4, 2],
    new Float32Array([...loose, ...strung].flat()),
    gl.DYNAMIC_DRAW,
  );
  const dials = instances(
    [4, 2],
    new Float32Array(
      district.clocks.flatMap(([x, y, z, nx, ny, r]) => [x, y, z, r, nx, ny]),
    ),
  );
  const vents = instances(
    [4, 1],
    new Float32Array(
      district.steam.flatMap((vent, i) =>
        Array.from({ length: 16 }, (_, j) => [
          ...vent,
          (j + i * 0.73) / 16,
        ]).flat(),
      ),
    ),
  );
  const WATER = -2.52;
  const pools = instances(
    [4],
    new Float32Array([[7.85, 11.55, WATER, 32], ...district.pools].flat()),
  );
  // Live lamps: failing fixtures first, then two headlamps and four lift cars.
  const LIVE = district.faulty.length,
    lampCount = LIVE + 6;
  const lamps = instances(
    [4, 4, 3],
    new Float32Array(lampCount * 11),
    gl.DYNAMIC_DRAW,
  );
  const tubeOwner = tubes.map((t) => {
    let best = -1,
      far = 9;
    district.faulty.forEach(([x, y, z], i) => {
      const d = Math.hypot(x - t.x, y - t.y, z - t.z);
      if (d < far) [best, far] = [i, d];
    });
    return best;
  });
  // Each failing lamp has its own temper: some buzz, some drop out for a
  // second, some struggle to strike.
  function temper(i, t) {
    const a = seedOf(i + 3),
      slow = Math.sin(t * (0.23 + a * 0.4) + i * 2.1) * Math.sin(t * 0.171 + i),
      cell = Math.floor(t * (7 + 9 * a)),
      coin = Math.abs(Math.sin(cell * 91.7 + i * 47.3) * 43758.5) % 1,
      buzz = 0.93 + 0.07 * Math.sin(t * 91 + i);
    if (slow > 0.42) return coin < 0.45 ? 0.06 : (0.5 + 0.6 * coin) * buzz;
    if (slow < -0.74) return coin > 0.86 ? 0.7 : 0.025;
    return buzz * (coin > 0.965 ? 0.55 : 1);
  }
  const route = { vao: gl.createVertexArray(), buffer: gl.createBuffer(), n: 0 };
  gl.bindVertexArray(route.vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, route.buffer);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 20, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 20, 16);
  gl.bindVertexArray(null);

  // ---------------------------------------------------------------- targets
  const HDR = gl.RGBA16F,
    DEPTH = gl.DEPTH_COMPONENT24;
  const targets = {};
  function target(name, divide, formats, { depth, mips, filter } = {}) {
    targets[name] = { divide, formats, depth, mips, filter };
  }
  target("scene", 1, [HDR, gl.RGBA8, gl.RGBA8], { depth: true, filter: gl.NEAREST });
  target("historyA", 1, [HDR]);
  target("historyB", 1, [HDR]);
  target("frame", 1, [HDR], { depth: true });
  target("water", 2, [HDR], { depth: "buffer", mips: 5 });
  target("floor", 2, [HDR], { depth: "buffer", mips: 6 });
  target("airA", 2, [HDR]);
  target("airB", 2, [HDR]);
  target("hdr", 1, [HDR]);
  target("ldr", 1, [gl.RGBA8]);
  for (let i = 0; i < 7; i++) target("glow" + i, 2 << i, [HDR]);
  let width = 0,
    height = 0,
    quality = 1;
  function resize() {
    const ratio =
      Math.min(
        Math.max(1, devicePixelRatio),
        2,
        Math.sqrt(4200000 / (innerWidth * innerHeight)),
      ) * quality;
    width = Math.max(2, Math.round(innerWidth * ratio));
    height = Math.max(2, Math.round(innerHeight * ratio));
    canvas.width = width;
    canvas.height = height;
    for (const t of Object.values(targets)) {
      t.textures?.forEach((x) => gl.deleteTexture(x));
      if (t.depths)
        t.depth === "buffer"
          ? gl.deleteRenderbuffer(t.depths)
          : gl.deleteTexture(t.depths);
      if (t.buffer) gl.deleteFramebuffer(t.buffer);
      t.w = Math.max(1, Math.ceil(width / t.divide));
      t.h = Math.max(1, Math.ceil(height / t.divide));
      t.buffer = gl.createFramebuffer();
      const levels = Math.min(
        t.mips || 1,
        1 + Math.floor(Math.log2(Math.max(t.w, t.h))),
      );
      t.textures = t.formats.map((format) => {
        const x = texture(
          TEX,
          t.mips ? gl.LINEAR_MIPMAP_LINEAR : t.filter || gl.LINEAR,
        );
        gl.texStorage2D(TEX, levels, format, t.w, t.h);
        return x;
      });
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.buffer);
      t.textures.forEach((x, i) =>
        gl.framebufferTexture2D(
          gl.FRAMEBUFFER,
          gl.COLOR_ATTACHMENT0 + i,
          TEX,
          x,
          0,
        ),
      );
      gl.drawBuffers(t.textures.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
      if (t.depth === "buffer") {
        t.depths = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, t.depths);
        gl.renderbufferStorage(gl.RENDERBUFFER, DEPTH, t.w, t.h);
        gl.framebufferRenderbuffer(
          gl.FRAMEBUFFER,
          gl.DEPTH_ATTACHMENT,
          gl.RENDERBUFFER,
          t.depths,
        );
      } else if (t.depth) {
        t.depths = texture(TEX, gl.NEAREST);
        gl.texStorage2D(TEX, 1, DEPTH, t.w, t.h);
        gl.framebufferTexture2D(
          gl.FRAMEBUFFER,
          gl.DEPTH_ATTACHMENT,
          TEX,
          t.depths,
          0,
        );
      }
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    settled = -1;
    lastKey = "";
    airReady = false;
  }
  // One small cube follows the viewer and feeds every reflection off chrome,
  // glass and wet stone. Its faces are refreshed one at a time.
  const CUBESIZE = 192,
    probe = { at: null, face: 6, next: null };
  probe.color = texture(CUBE, gl.LINEAR_MIPMAP_LINEAR);
  gl.texStorage2D(CUBE, 8, HDR, CUBESIZE, CUBESIZE);
  probe.back = texture(CUBE, gl.LINEAR_MIPMAP_LINEAR);
  gl.texStorage2D(CUBE, 8, HDR, CUBESIZE, CUBESIZE);
  probe.depth = gl.createRenderbuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER, probe.depth);
  gl.renderbufferStorage(gl.RENDERBUFFER, DEPTH, CUBESIZE, CUBESIZE);
  probe.buffer = gl.createFramebuffer();
  function into(t) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.buffer : null);
    gl.viewport(0, 0, t ? t.w : width, t ? t.h : height);
  }

  // ---------------------------------------------------------------- cameras
  const viewBuffer = gl.createBuffer();
  gl.bindBuffer(gl.UNIFORM_BUFFER, viewBuffer);
  gl.bufferData(gl.UNIFORM_BUFFER, 160, gl.DYNAMIC_DRAW);
  gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, viewBuffer);
  const block = new Float32Array(40);
  const add = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
    dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  // right, up, ahead: unit vectors. ortho: half height in metres or 0.
  function lens(eye, right, up, ahead, ortho, kx, ky, jx = 0, jy = 0) {
    const m = new Float64Array(16);
    const row = (r, v, k, w = 0) => {
      for (let i = 0; i < 3; i++) m[i * 4 + r] = v[i] * k;
      m[12 + r] = -dot(v, eye) * k + w;
    };
    if (ortho) {
      row(0, right, kx / ortho, jx);
      row(1, up, ky / ortho, jy);
      row(2, ahead, 1 / 210, -1);
      m[15] = 1;
    } else {
      row(0, add(right.map((v) => v * kx), ahead, jx), 1);
      row(1, add(up.map((v) => v * ky), ahead, jy), 1);
      row(2, ahead, 1.0004, -0.09);
      row(3, ahead, 1);
    }
    return m;
  }
  function planes(m) {
    const p = [];
    for (const [r, s] of [
      [0, 1],
      [0, -1],
      [1, 1],
      [1, -1],
      [2, 1],
    ])
      p.push([0, 1, 2, 3].map((i) => m[i * 4 + 3] + s * m[i * 4 + r]));
    return p;
  }
  function setView(cam, w, h, frame, time, focus, cut) {
    block.set(cam.matrix, 0);
    const k = cam.ortho || 1;
    block.set([...cam.eye, cam.ortho], 16);
    block.set([...cam.ahead, (2 * k) / cam.ky / h], 20);
    block.set([...cam.right.map((v) => (v * k) / cam.kx), time], 24);
    block.set([...cam.up.map((v) => (v * k) / cam.ky), frame], 28);
    block.set([w, h, 1 / w, 1 / h], 32);
    block.set([...focus, cut], 36);
    gl.bindBuffer(gl.UNIFORM_BUFFER, viewBuffer);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, block);
  }
  const starts = [],
    counts = [];
  const orderBuffer = [];
  /** Draw one material class of the visible blocks, nearest first. */
  function submit(list, group) {
    starts.length = counts.length = 0;
    for (const [b, lod] of list) {
      const [from, n] = b.ranges[lod][group];
      if (!n) continue;
      const last = starts.length - 1;
      if (last >= 0 && starts[last] + counts[last] * 4 === from * 4)
        counts[last] += n;
      else {
        starts.push(from * 4);
        counts.push(n);
      }
    }
    if (!starts.length) return;
    if (multi)
      multi.multiDrawElementsWEBGL(
        gl.TRIANGLES,
        counts,
        0,
        gl.UNSIGNED_INT,
        starts,
        0,
        starts.length,
      );
    else
      for (let i = 0; i < starts.length; i++)
        gl.drawElements(gl.TRIANGLES, counts[i], gl.UNSIGNED_INT, starts[i]);
  }
  function visible(cam, h, { cut = -99, coarse = 1, view = null } = {}) {
    const sides = planes(cam.matrix),
      list = [];
    for (const b of still) {
      if (b.z + b.ez < cut) continue;
      let out = false;
      for (const p of sides)
        if (
          p[0] * b.x +
            p[1] * b.y +
            p[2] * b.z +
            p[3] +
            Math.abs(p[0]) * b.ex +
            Math.abs(p[1]) * b.ey +
            Math.abs(p[2]) * b.ez <
          0
        ) {
          out = true;
          break;
        }
      if (out) continue;
      const dx = b.x - cam.eye[0],
        dy = b.y - cam.eye[1],
        dz = b.z - cam.eye[2];
      const depth = dot([dx, dy, dz], cam.ahead);
      let scale;
      if (cam.ortho) scale = (h * cam.ky) / (2 * cam.ortho);
      else {
        const near = Math.hypot(
          Math.max(0, Math.abs(dx) - b.ex),
          Math.max(0, Math.abs(dy) - b.ey),
          Math.max(0, Math.abs(dz) - b.ez),
        );
        scale = (h * cam.ky) / (2 * Math.max(0.3, near));
      }
      if (Math.max(b.ex, b.ey, b.ez) * 2 * scale < 1.5) continue;
      // Half a metre covers `scale / 2` pixels. Leave out parts below about
      // one and a half pixels.
      const limit = (150 * coarse) / scale;
      let lod = 0;
      while (lod < 3 && LODS[lod + 1] < limit) lod++;
      if (view && b.hidden >= 1) continue;
      list.push([b, lod, depth]);
    }
    return list.sort((a, b) => a[2] - b[2]);
  }
  // Upper storeys and bridges between the viewer and the street dissolve.
  function cutaway(v, dt) {
    let changed = false;
    const s = Math.sin(v.yaw),
      c = Math.cos(v.yaw),
      rise = -Math.tan(v.pitch);
    for (const b of still) {
      if (!b.kind) continue;
      let hide = false;
      if (v.ortho && v.ortho < 26) {
        const along = -((b.x - v.x) * s + (b.y - v.y) * c),
          across = Math.abs((b.x - v.x) * c - (b.y - v.y) * s);
        const depth = Math.abs(s) * b.ex + Math.abs(c) * b.ey,
          wide = Math.abs(c) * b.ex + Math.abs(s) * b.ey;
        const line = v.z + Math.max(0, along - depth) * rise;
        hide =
          along > depth * 0.15 &&
          across < wide + v.ortho * 0.62 &&
          b.z + b.ez > line - v.ortho * 0.25 &&
          b.z - b.ez > v.z - 1.4;
        if (b.kind === 2 && b.z - b.ez > v.z + 1.2 && along > -depth)
          hide = across < wide + v.ortho && Math.abs(along) < depth + 26;
      }
      const to = hide ? 1 : 0;
      if (b.hidden !== to) {
        b.hidden = Math.max(0, Math.min(1, b.hidden + (hide ? dt : -dt) * 4.5));
        changed = true;
      }
    }
    return changed;
  }

  // ---------------------------------------------------------------- passes
  const props = surfaces.flatMap(([[w, h, d, r]]) => [w, h, d, r]),
    metal = surfaces.map(([m]) => m[4]);
  for (const p of [
    programs.solid,
    programs.windows,
    programs.solidLite,
    programs.windowsLite,
  ]) {
    const u = p();
    gl.uniform4fv(u.surface, props);
    if (u.metals) gl.uniform1fv(u.metals, metal);
    gl.uniform2f(u.atlasSize, ...atlas);
  }
  for (const p of [programs.water, programs.fall]) {
    const u = p();
    gl.uniform3fv(
      u.outlets,
      district.outfalls.slice(0, 4).flatMap((f) => f.slice(0, 3)),
    );
    gl.uniform2fv(
      u.flow,
      district.outfalls.slice(0, 4).flatMap((f) => f.slice(3)),
    );
  }
  function surfaceInputs(u, mirror, polished) {
    unit = 0;
    bind(u.maps, maps, ARRAY);
    bind(u.lightmap, lightmap);
    bind(u.heading, heading);
    bind(u.around, probe.color, CUBE);
    if (u.mirror) bind(u.mirror, mirror || lightmap);
    if (u.polished) gl.uniform1f(u.polished, polished);
    if (u.power) gl.uniform1f(u.power, 1);
    gl.uniform4f(u.motion, 0, 0, 0, 0);
  }
  /** The static city, seen by any camera. */
  function drawCity(list, simple, mirror = null, polished = -99) {
    const solid = list.filter(([b]) => !(b.hidden > 0)),
      fading = simple ? [] : list.filter(([b]) => b.hidden > 0);
    gl.bindVertexArray(city);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.depthMask(true);
    gl.depthFunc(gl.LEQUAL);
    if (!simple) {
      const u = programs.depth();
      unit = 0;
      bind(u.maps, maps, ARRAY);
      gl.uniform4f(u.motion, 0, 0, 0, 0);
      gl.colorMask(false, false, false, false);
      submit(solid, 0);
      submit(solid, 1);
      for (const item of fading) {
        gl.uniform4f(u.motion, 0, 0, 0, item[0].hidden);
        submit([item], 0);
        submit([item], 1);
      }
      gl.disable(gl.CULL_FACE);
      gl.uniform4f(u.motion, 0, 0, 0, 0);
      submit(list, 2);
      gl.enable(gl.CULL_FACE);
      gl.colorMask(true, true, true, true);
      gl.depthMask(false);
      gl.depthFunc(gl.EQUAL);
    }
    const all = solid.concat(fading);
    let u = (simple ? programs.windowsLite : programs.windows)();
    surfaceInputs(u, mirror, polished);
    submit(all, 1);
    u = (simple ? programs.solidLite : programs.solid)();
    surfaceInputs(u, mirror, polished);
    submit(all, 0);
    gl.disable(gl.CULL_FACE);
    submit(all, 2);
    gl.enable(gl.CULL_FACE);
    gl.depthMask(true);
    gl.depthFunc(gl.LEQUAL);
  }
  const faces = [
    [[1, 0, 0], [0, 0, -1], [0, -1, 0]],
    [[-1, 0, 0], [0, 0, 1], [0, -1, 0]],
    [[0, 1, 0], [1, 0, 0], [0, 0, 1]],
    [[0, -1, 0], [1, 0, 0], [0, 0, -1]],
    [[0, 0, 1], [1, 0, 0], [0, -1, 0]],
    [[0, 0, -1], [-1, 0, 0], [0, -1, 0]],
  ];
  function probeFace(i, time) {
    const [ahead, right, up] = faces[i];
    const cam = {
      eye: probe.next,
      ahead,
      right,
      up,
      ortho: 0,
      kx: 1,
      ky: 1,
      matrix: lens(probe.next, right, up, ahead, 0, 1, 1),
    };
    gl.bindFramebuffer(gl.FRAMEBUFFER, probe.buffer);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_CUBE_MAP_POSITIVE_X + i,
      probe.back,
      0,
    );
    gl.framebufferRenderbuffer(
      gl.FRAMEBUFFER,
      gl.DEPTH_ATTACHMENT,
      gl.RENDERBUFFER,
      probe.depth,
    );
    gl.viewport(0, 0, CUBESIZE, CUBESIZE);
    gl.clearColor(0.004, 0.006, 0.009, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    setView(cam, CUBESIZE, CUBESIZE, 0, time, probe.next, -99);
    // A cube face is a mirror image, so its triangles wind the other way.
    gl.frontFace(dot(cross(right, up), ahead) > 0 ? gl.CW : gl.CCW);
    drawCity(visible(cam, CUBESIZE, { coarse: 1.6 }), true);
    gl.frontFace(gl.CCW);
  }
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  function finishProbe() {
    gl.bindTexture(CUBE, probe.back);
    gl.generateMipmap(CUBE);
    [probe.color, probe.back] = [probe.back, probe.color];
    probe.at = probe.next;
  }
  function reflect(t, cam, plane, time) {
    // Look at the city from below the surface.
    const flip = (v) => [v[0], v[1], -v[2]];
    const eye = [cam.eye[0], cam.eye[1], 2 * plane - cam.eye[2]];
    const m = {
      ...cam,
      eye,
      ahead: flip(cam.ahead),
      right: flip(cam.right),
      up: flip(cam.up),
    };
    m.matrix = lens(eye, m.right, m.up, m.ahead, cam.ortho, cam.kx, cam.ky);
    into(t);
    gl.clearColor(0.002, 0.003, 0.0045, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    setView(m, t.w, t.h, 0, time, [0, 0, 0], plane + 0.03);
    gl.frontFace(gl.CW);
    const list = visible(m, t.h, { cut: plane, coarse: 1.3, view: true });
    if (!cam.ortho) list.push([lid, 0, 99]);
    drawCity(list, true);
    gl.frontFace(gl.CCW);
    gl.bindTexture(TEX, t.textures[0]);
    gl.generateMipmap(TEX);
  }
  const halton = (i, b) => {
    let f = 1,
      r = 0;
    while (i > 0) {
      f /= b;
      r += f * (i % b);
      i = Math.floor(i / b);
    }
    return r;
  };

  let settled = -1,
    lastKey = "",
    lastMatrix = null,
    airReady = false,
    airFlip = 0,
    frames = 0,
    flip = 0,
    lastTime = 0,
    slow = 0;
  const STILL = 24;
  // Set `draw.watch` to a function to time each stage.
  const mark = (stage) => draw.watch?.(stage);
  resize();
  addEventListener("resize", resize);
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    location.reload();
  });
  const LOW = [-1.94, 3.16, 8.26, 13.36, 18.46];

  function draw(v, time) {
    const dt = Math.min(0.1, Math.max(0, time - lastTime));
    lastTime = time;
    frames++;
    const { x, y, z, yaw, pitch, ortho } = v;
    const c = Math.cos(yaw),
      s = Math.sin(yaw),
      a = Math.sin(pitch),
      b = Math.cos(pitch);
    const aspect = width / height,
      zoom = ortho ? 1 : Math.max(1.28, aspect * 0.68);
    const cam = {
      ahead: [s * b, c * b, a],
      right: [c, -s, 0],
      up: [-s * a, -c * a, b],
      ortho: ortho || 0,
      kx: zoom / aspect,
      ky: zoom,
    };
    cam.eye = ortho ? add([x, y, z], cam.ahead, -200) : [x, y, z];
    const clear = lens(cam.eye, cam.right, cam.up, cam.ahead, cam.ortho, cam.kx, cam.ky);
    const cutting = cutaway(v, dt);
    const key =
      [x, y, z, yaw, pitch, ortho].map((k) => (+k || 0).toFixed(4)).join() +
      (cutting ? frames : "");
    const moved = key !== lastKey;
    settled = moved ? 0 : settled + 1;
    lastKey = key;
    const focus = ortho ? [x, y, z] : cam.eye;

    // Reflections of the surroundings follow the point of interest.
    const want = ortho
      ? [x, y, Math.min(z + 2.2 + ortho * 0.12, 24)]
      : [x, y, z + 0.4];
    if (
      probe.face > 5 &&
      (!probe.at ||
        Math.hypot(...want.map((k, i) => k - probe.at[i])) >
          (ortho ? 1.5 + ortho * 0.2 : 1.4))
    ) {
      probe.next = want;
      probe.face = 0;
    }
    if (probe.face < 6) {
      const first = !probe.at;
      do probeFace(probe.face++, time);
      while (first && probe.face < 6);
      if (probe.face > 5) {
        finishProbe();
        if (settled > 0) settled = 1;
      }
    }

    mark("probe");

    // The still city. Once the camera rests, a few dozen jittered frames are
    // averaged and then the picture is simply kept.
    const polished = ortho
      ? LOW.reduce((p, q) => (Math.abs(q - z) < Math.abs(p - z) ? q : p))
      : v.floor;
    const wet = !ortho || ortho < 26;
    if (settled <= STILL) {
      if (settled <= 1) {
        if (!moved || frames % 2 || quality > 0.8) {
          reflect(targets.water, cam, WATER, time);
          if (wet && polished !== undefined)
            reflect(targets.floor, cam, polished, time);
        }
      }
      mark("mirrors");
      const jx = (halton((frames % 32) + 1, 2) - 0.5) / width,
        jy = (halton((frames % 32) + 1, 3) - 0.5) / height;
      const scene = targets.scene;
      cam.matrix = lens(cam.eye, cam.right, cam.up, cam.ahead, cam.ortho, cam.kx, cam.ky, jx * 2, jy * 2);
      into(scene);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      setView(cam, width, height, frames, time, focus, -99);
      const list = visible(cam, height, { view: true });
      if (!ortho) list.push([lid, 0, 999]);
      drawCity(list, false, wet ? targets.floor.textures[0] : null, wet ? polished : -99);
      mark("city");
      const from = targets[flip ? "historyA" : "historyB"],
        to = targets[flip ? "historyB" : "historyA"];
      flip ^= 1;
      cam.matrix = clear;
      setView(cam, width, height, frames, time, focus, -99);
      into(to);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.bindVertexArray(blank);
      const u = programs.resolve();
      unit = 0;
      bind(u.source, scene.textures[0]);
      bind(u.history, from.textures[0]);
      bind(u.depths, scene.depths);
      gl.uniformMatrix4fv(u.last, false, new Float32Array(lastMatrix || clear));
      gl.uniform1f(
        u.weight,
        !lastMatrix ? 1 : settled < 2 ? 0.14 : -1 / (settled + 1),
      );
      screen();
      targets.settled = to;
    }
    cam.matrix = clear;
    setView(cam, width, height, frames, time, focus, -99);

    mark("resolve");

    // ---------------------------------------------- things that move
    const frame = targets.frame,
      scene = targets.scene;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, targets.settled.buffer);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, frame.buffer);
    gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, scene.buffer);
    gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    into(frame);

    // Unsteady lamps, headlamps and lift cars.
    const data = lamps.data,
      glowing = bulbs.data;
    district.faulty.forEach(([lx, ly, lz, r, g, b, reach], i) => {
      const k = temper(i, time);
      data.set([lx, ly, lz, reach, r * k, g * k, b * k, -1, 0, 0, 0], i * 11);
      glowing[i * bulbs.size + 7] = 4.5 * k;
    });
    district.beacons.forEach(([, , , phase], i) => {
      const t = (time * 0.42 + phase) % 1;
      glowing[(LIVE + i) * bulbs.size + 7] =
        0.05 + 9 * Math.exp(-((t - 0.3) ** 2) * 190);
    });
    const train = v.tram ?? Math.PI / 6;
    for (const side of [0, 1]) {
      // Both headlamps ride at the leading corners of the first car.
      const at = train + 3.12 * 0.1075,
        r = 47 + (side ? 0.62 : -0.62),
        dir = [-Math.cos(at + 0.05), -Math.sin(at + 0.05), -0.09];
      data.set(
        [7.85 - r * Math.sin(at), 11.55 + r * Math.cos(at), 4.35, 19, 26, 23, 16, 0.93, ...dir],
        (LIVE + side) * 11,
      );
    }
    (v.lifts || [0, 0, 0, 0]).forEach((h, i) => {
      const t = Math.PI / 8 + (i * Math.PI) / 2;
      data.set(
        [7.85 + 8.1 * Math.sin(t), 11.55 - 8.1 * Math.cos(t), h + 1.6, 6.5, 5, 2.9, 1.2, -1, 0, 0, 0],
        (LIVE + 2 + i) * 11,
      );
    });
    upload(lamps);
    upload(bulbs);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.FRONT);
    let u = programs.lamp();
    unit = 0;
    bind(u.depths, scene.depths);
    bind(u.paints, scene.textures[1]);
    bind(u.normals, scene.textures[2]);
    gl.bindVertexArray(lamps.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 14, lampCount);
    gl.cullFace(gl.BACK);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);

    u = programs.solid();
    surfaceInputs(u, null, -99);
    gl.bindVertexArray(city);
    if (!v.hideTram) {
      gl.uniform4f(u.motion, train - Math.PI / 6 || 1e-7, 0, 0, 0);
      submit(tram.map((b) => [b, ortho > 40 ? 2 : ortho > 14 ? 1 : 0]), 0);
    }
    lifts.forEach((list, i) => {
      if (list.some((b) => b.hidden)) return;
      gl.uniform4f(u.motion, 0, v.lifts?.[i] ?? 0, 0, 0);
      submit(list.map((b) => [b, 0]), 0);
    });
    gl.uniform4f(u.motion, 0, 0, 0, 0);
    tubes.forEach((t, i) => {
      gl.uniform1f(u.power, 0.03 + (tubeOwner[i] < 0 ? 1 : temper(tubeOwner[i], time)));
      submit([[t, 0]], 0);
    });
    gl.uniform1f(u.power, 1);

    gl.disable(gl.CULL_FACE);
    if (dials.count) {
      u = programs.dial();
      unit = 0;
      bind(u.around, probe.color, CUBE);
      gl.uniform3f(u.hands, ...v.hands);
      gl.bindVertexArray(dials.vao);
      gl.enable(gl.CULL_FACE);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, dials.count);
      gl.disable(gl.CULL_FACE);
    }
    if (washing.count) {
      u = programs.cloth();
      unit = 0;
      bind(u.maps, maps, ARRAY);
      bind(u.fluence, fluence, VOLUME);
      gl.bindVertexArray(washing.vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 12 * 16 * 6, washing.count);
    }

    mark("moving");

    // ---------------------------------------------- water
    {
      onto(ripples, 256, 256);
      gl.disable(gl.DEPTH_TEST);
      gl.bindVertexArray(blank);
      u = programs.ripple();
      gl.uniform1f(u.time, time);
      screen();
      gl.bindTexture(TEX, ripples);
      gl.generateMipmap(TEX);
      into(frame);
      gl.enable(gl.DEPTH_TEST);
      u = programs.water();
      unit = 0;
      bind(u.ripples, ripples);
      bind(u.image, targets.water.textures[0]);
      bind(u.bed, targets.settled.textures[0]);
      bind(u.depths, scene.depths);
      bind(u.around, probe.color, CUBE);
      bind(u.maps, maps, ARRAY);
      bind(u.fluence, fluence, VOLUME);
      gl.bindVertexArray(pools.vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 1);
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    u = programs.fall();
    unit = 0;
    bind(u.maps, maps, ARRAY);
    bind(u.fluence, fluence, VOLUME);
    gl.bindVertexArray(blank);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 42, district.outfalls.length);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    u = programs.cable();
    unit = 0;
    bind(u.fluence, fluence, VOLUME);
    gl.bindVertexArray(cables.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 58, cables.count);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    programs.bulb();
    gl.bindVertexArray(bulbs.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, bulbs.count);
    if (route.n) {
      u = programs.route();
      gl.bindVertexArray(route.vao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, route.n);
    }
    u = programs.steam();
    unit = 0;
    bind(u.maps, maps, ARRAY);
    bind(u.fluence, fluence, VOLUME);
    gl.bindVertexArray(vents.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, vents.count);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);

    mark("water");

    // ---------------------------------------------- air
    gl.bindVertexArray(blank);
    const air = targets[airFlip ? "airA" : "airB"],
      was = targets[airFlip ? "airB" : "airA"];
    airFlip ^= 1;
    into(air);
    u = programs.air();
    unit = 0;
    bind(u.depths, frame.depths);
    bind(u.history, was.textures[0]);
    bind(u.noises, noises, VOLUME);
    bind(u.fluence, fluence, VOLUME);
    gl.uniformMatrix4fv(u.last, false, new Float32Array(lastMatrix || clear));
    gl.uniform1f(u.blend, !airReady ? 1 : moved ? 0.24 : 0.1);
    gl.uniform1f(u.cover, ortho ? Math.max(0, Math.min(1, (ortho - 16) / 34)) * 0.72 : 1);
    const beams = [],
      stands = [];
    for (let k = 0; k < 3; k++) {
      const stand = 0.55 + (k * Math.PI * 2) / 3,
        turn = stand + 1.1 * Math.sin(time * 0.083 + k * 2.2),
        tilt = 0.52 + 0.22 * Math.sin(time * 0.061 + k * 1.7);
      stands.push(7.85 - 78 * Math.sin(stand), 11.55 + 78 * Math.cos(stand), 19);
      beams.push(Math.sin(turn) * Math.cos(tilt), -Math.cos(turn) * Math.cos(tilt), Math.sin(tilt));
    }
    gl.uniform3fv(u.beams, beams);
    gl.uniform3fv(u.stands, stands);
    screen();
    airReady = true;
    lastMatrix = clear;
    mark("air");
    into(targets.hdr);
    setView(cam, width, height, frames, time, focus, -99);
    u = programs.mix();
    unit = 0;
    bind(u.source, frame.textures[0]);
    bind(u.air, air.textures[0]);
    screen();

    // ---------------------------------------------- lens
    let source = targets.hdr;
    u = programs.shrink();
    for (let i = 0; i < 7; i++) {
      const t = targets["glow" + i];
      into(t);
      unit = 0;
      bind(u.source, source.textures[0]);
      gl.uniform2f(u.texel, 1 / source.w, 1 / source.h);
      gl.uniform1f(u.first, i ? 0 : 1);
      screen();
      source = t;
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    u = programs.grow();
    for (let i = 5; i >= 0; i--) {
      const t = targets["glow" + i],
        wide = targets["glow" + (i + 1)];
      into(t);
      unit = 0;
      bind(u.source, wide.textures[0]);
      gl.uniform2f(u.texel, 1 / wide.w, 1 / wide.h);
      gl.uniform1f(u.strength, 0.82);
      screen();
    }
    gl.disable(gl.BLEND);
    into(targets.ldr);
    u = programs.grade();
    unit = 0;
    bind(u.source, targets.hdr.textures[0]);
    bind(u.bloom, targets.glow0.textures[0]);
    // Open the lens for the whole city, stop down for a lit street.
    gl.uniform1f(u.exposure, ortho ? 1.25 + Math.min(1.5, ortho / 45) : 1);
    screen();
    into(null);
    u = programs.finish();
    unit = 0;
    bind(u.source, targets.ldr.textures[0]);
    gl.uniform2f(u.texel, 1 / width, 1 / height);
    gl.uniform1f(u.seed, (frames % 61) * 1.7);
    screen();
    mark("lens");
  }
  draw.route = (strip) => {
    route.n = strip ? strip.length / 5 : 0;
    if (!strip) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, route.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, strip, gl.STATIC_DRAW);
  };
  /** Lower the resolution when frames run late, raise it when they do not. */
  draw.pace = (ms) => {
    slow = slow * 0.95 + ms * 0.05;
    if (frames < 90 || frames % 45) return;
    if (slow > 27 && quality > 0.5) quality = Math.max(0.5, quality * 0.84);
    else if (slow < 13 && quality < 1) quality = Math.min(1, quality * 1.12);
    else return;
    resize();
  };
  draw.info = () => ({ width, height, quality, settled, count, slow });
  return draw;
}
