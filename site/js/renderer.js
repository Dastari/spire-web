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
      "WebGL 2 is required. Enable hardware acceleration to play.",
    );
  thrifty(gl);
  if (!gl.getExtension("EXT_color_buffer_float"))
    throw Error("This graphics driver cannot draw to high range textures.");
  const multi = gl.getExtension("WEBGL_multi_draw"),
    aniso = gl.getExtension("EXT_texture_filter_anisotropic");
  const TEX = gl.TEXTURE_2D,
    ARRAY = gl.TEXTURE_2D_ARRAY,
    CUBE = gl.TEXTURE_CUBE_MAP,
    VOLUME = gl.TEXTURE_3D;

  const FACES = 12; // the texture unit that always holds the mesh. From 13 on they are for Sable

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
      if (u.faces) {
        gl.useProgram(p);
        gl.uniform1i(u.faces, FACES);
      }
    });
    return Object.assign(() => {
      gl.useProgram(p);
      return u;
    }, { program: p });
  }
  const lite = "#define LITE\n",
    depthOnly = "#define DEPTH\n",
    maskOnly = "#define MASK\n";
  const programs = {
    // Most of the city is laid down without any test in the shader, so the
    // graphics card can reject hidden pixels early. Only what is dissolving,
    // and foliage, needs the slower program.
    depth: program(solidVertex, depthFragment, depthOnly),
    holes: program(solidVertex, depthFragment, depthOnly + "#define HOLES\n"),
    solid: program(solidVertex, solidFragment),
    windows: program(solidVertex, windowFragment),
    solidLite: program(solidVertex, solidFragment, lite),
    windowsLite: program(solidVertex, windowFragment, lite),
    cap: program(capVertex, capFragment),
    resolve: program(screenVertex, resolveFragment),
    ripple: program(screenVertex, rippleFragment),
    water: program(waterVertex, waterFragment),
    fall: program(fallVertex, fallFragment),
    cable: program(cableVertex, cableFragment),
    cloth: program(clothVertex, clothFragment),
    bulb: program(bulbVertex, bulbFragment),
    halo: program(haloVertex, haloFragment),
    dial: program(dialVertex, dialFragment),
    steam: program(steamVertex, steamFragment),
    lamp: program(lampVertex, lampFragment),
    route: program(routeVertex, routeFragment),
    figure: program(figureVertex, figureFragment),
    mask: program(figureVertex, maskFragment, maskOnly),
    shade: program(shadeVertex, shadeFragment),
    wake: program(screenVertex, wakeFragment),
    air: program(screenVertex, airFragment),
    mix: program(screenVertex, mixFragment),
    shrink: program(screenVertex, shrinkFragment),
    grow: program(screenVertex, growFragment),
    coat: program(screenVertex, coatFragment),
    streak: program(screenVertex, streakFragment),
    grade: program(screenVertex, gradeFragment),
    finish: program(screenVertex, finishFragment),
    noise: program(screenVertex, noiseFragment),
    fluence: program(screenVertex, fluenceFragment),
    heading: program(screenVertex, headingFragment),
  };
  for (const [name, made] of Object.entries(programs)) made.program.label = name; // for recordings
  const small = lean > 0; // little memory for pictures, see boot.js
  // Direct3D builds a program once more for the pictures it is drawn into, when there are several of them, and the
  // whole page waits for it. For some that takes seconds. There each of them gets a frame buffer of its own as well, so
  // that what can break may fill them one after the other, with programs that were built beside the others. And what
  // really has to fill them all at once draws something early, while other things still load.
  const card = gl.getExtension("WEBGL_debug_renderer_info"),
    apart = typeof lab !== "undefined" && "apart" in lab ? lab.apart : /Direct3D/.test(card ? gl.getParameter(card.UNMASKED_RENDERER_WEBGL) : "");
  if (typeof DAMAGE !== "undefined") DAMAGE.begin(gl, apart);
  if (district.figure && typeof SABLE !== "undefined" && lean <= 1) SABLE.begin(gl, { soon: !small, touch: apart && touch });
  if (apart) for (const made of [programs.solid, programs.windows]) touch(gl, made.program);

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
  /** A stack of depth pictures the shaders can hold a distance against. */
  function darkroom(size, layers) {
    const t = texture(gl.TEXTURE_2D_ARRAY);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.DEPTH_COMPONENT16, size, size, layers);
    return t;
  }
  const plate = gl.createFramebuffer();
  /** Start on one of them. */
  function develop(t, size, layer) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, plate);
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, t, 0, layer);
    gl.drawBuffers([gl.NONE]);
    gl.viewport(0, 0, size, size);
    gl.clear(gl.DEPTH_BUFFER_BIT);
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
  // Everything may still be on its way. What the first picture needs is waited
  // for, and the rest slips in later.
  const CELL = 0.35,
    GX = 476,
    GZ = 200,
    LODS = [0, 7, 20, 55],
    count = district.count;
  const unpacked = Promise.resolve(district.mesh).then((blob) =>
    buildMesh(new Blob([decode(blob)]), district, LODS, { cell: CELL, gx: GX, gz: GZ, floor: 7 }),
  );
  const rigged = district.figure
    ? Promise.resolve(district.figure).then(loadFigure)
    : Promise.resolve(null);
  const load = async (source) => image(await source);
  const [lightSheet, fogSheet, preview] = await Promise.all([
    load(district.lighting),
    load(district.fog),
    load(district.preview),
  ]);
  // Surfaces start as thumbnails in the lower mip levels.
  const TILE = lean ? 512 : 1024,
    SMALL = preview.width,
    LAYERS = surfaces.length,
    COARSE = Math.log2(TILE / SMALL);
  const maps = texture(ARRAY, gl.LINEAR_MIPMAP_LINEAR, gl.REPEAT);
  gl.texStorage3D(ARRAY, 1 + Math.log2(TILE), gl.RGBA8, TILE, TILE, LAYERS);
  const paste = (img, level, layer) =>
    gl.texSubImage3D(ARRAY, level, 0, 0, layer, img.width, img.height, 1, gl.RGBA, gl.UNSIGNED_BYTE, img);
  for (let i = 0; i < LAYERS; i++) {
    const part = await createImageBitmap(preview, 0, i * SMALL, SMALL, SMALL, {
      premultiplyAlpha: "none",
      colorSpaceConversion: "none",
    });
    gl.bindTexture(ARRAY, maps);
    paste(part, COARSE, i);
    part.close();
  }
  gl.texParameteri(ARRAY, gl.TEXTURE_BASE_LEVEL, COARSE);
  gl.generateMipmap(ARRAY);
  if (aniso) gl.texParameterf(ARRAY, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 6);
  preview.close();
  const atlas = [lightSheet.width, lightSheet.height];
  const lightmap = texture();
  gl.texImage2D(TEX, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, lightSheet);
  // Asking about a program waits until it is built, and the page with it. So first they get their time.
  const quick = gl.getExtension("KHR_parallel_shader_compile");
  if (quick)
    while (!gl.isContextLost() && Object.values(programs).some(({ program }) => !gl.getProgramParameter(program, quick.COMPLETION_STATUS_KHR)))
      await new Promise((ok) => setTimeout(ok, 10));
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
  // Which way the light falls. Flat until the real thing has arrived.
  let heading = texture();
  gl.texImage2D(TEX, 0, gl.RG8, 1, 1, 0, gl.RG, gl.UNSIGNED_BYTE, new Uint8Array([128, 128]));
  /**
   * The detail that was not waited for, a little every frame. It arrives as
   * two stacked grey images for the light, and one picture a surface.
   */
  let fine = null;
  const chores = [];
  async function enrich(tell = () => {}) {
    const frame = () => new Promise((ok) => chores.push(ok)),
      plain = { premultiplyAlpha: "none", colorSpaceConversion: "none" };
    let laid = 0;
    const tiles = surfaces.map(async ([, source], i) => {
      const blob = await source;
      // Three pictures are decoded at a time.
      await tiles[i - 3];
      const img = await image(blob);
      await frame();
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(ARRAY, maps);
      paste(img, 0, i);
      img.close();
      tell(++laid / (LAYERS + 14));
    });
    await Promise.all(tiles);
    await frame();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(ARRAY, maps);
    gl.texParameteri(ARRAY, gl.TEXTURE_BASE_LEVEL, 0);
    gl.generateMipmap(ARRAY);
    refresh();
    fine = async () => {
    const sheet = await load(district.heading),
      w = sheet.width,
      h = sheet.height / 2,
      STRIP = 256,
      exact = texture();
    gl.texStorage2D(TEX, 1, gl.RG8, w, h);
    for (let y = 0; y < h; y += STRIP) {
      const rows = Math.min(STRIP, h - y),
        halves = await Promise.all([y, y + h].map((at) => createImageBitmap(sheet, 0, at, w, rows, plain)));
      await frame();
      gl.activeTexture(gl.TEXTURE0);
      const parts = halves.map((half) => temporary(half, gl.R8, gl.RED));
      gl.bindVertexArray(blank);
      gl.disable(gl.DEPTH_TEST);
      onto(exact, w, h);
      gl.viewport(0, y, w, rows);
      const u = programs.heading();
      unit = 0;
      bind(u.east, parts[0]);
      bind(u.north, parts[1]);
      gl.uniform1i(u.from, y);
      screen();
      parts.forEach((t) => gl.deleteTexture(t));
      halves.forEach((half) => half.close());
      tell(++laid / (LAYERS + 14));
    }
    sheet.close();
    gl.deleteTexture(heading);
    heading = exact;
    heading.fine = true;
    refresh();
    };
    if (district.heading) await fine();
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
  // The same light once more for the processor, which asks for it where Sable
  // stands. To read it back from the graphics card would hold up the picture.
  const lit = new OffscreenCanvas(fogSheet.width, fogSheet.height).getContext("2d", { willReadFrequently: true });
  lit.drawImage(fogSheet, 0, 0);
  const airy = lit.getImageData(0, 0, fogSheet.width, fogSheet.height).data,
    bright = Float32Array.from({ length: 256 }, (_, i) => (2 ** ((i / 255) * 10.2) - 1) * 0.015625),
    AIRY = fogSheet.width, // its rows
    NIGHT = [0.0065, 0.0098, 0.0145];
  /** glow() of the shaders, added to `out` with a weight. */
  function glow(x, y, z, weight, out, at) {
    const cell = (v, n) => Math.max(0, Math.min(n - 1.001, v * n - 0.5)),
      fx = cell((x - 7.85 + 80) / 160, 128), fy = cell((y - 11.55 + 80) / 160, 128), fz = cell((z + 3) / 64, 40),
      i = Math.floor(fx), j = Math.floor(fy), k = Math.floor(fz);
    for (let n = 0; n < 8; n++) {
      const a = n & 1, b = (n >> 1) & 1, c = n >> 2,
        w = weight * (a ? fx - i : 1 - fx + i) * (b ? fy - j : 1 - fy + j) * (c ? fz - k : 1 - fz + k),
        p = ((((k + c) >> 3) * 128 + j + b) * AIRY + ((k + c) % 8) * 128 + i + a) * 4;
      for (let d = 0; d < 3; d++) out[at + d] += w * bright[airy[p + d]];
    }
  }
  const sides = new Float32Array(24), share = new Float32Array(6);
  /** The light of the air on her from six sides: +x -x +y -y +z -z. What is
   * stored is smeared over a metre and more, so as it is it would light her from
   * everywhere at once, and in the dark too. The brighter side counts for more
   * here, and little light for less. */
  function around(f) {
    sides.fill(0);
    let mean = 1e-6, whole = 1e-6;
    for (let i = 0; i < 6; i++) {
      const n = [0, 0, 0], at = i * 4;
      n[i >> 1] = i & 1 ? -1 : 1;
      glow(f.x + n[0] * 1.5, f.y + n[1] * 1.5, f.z + n[2] * 1.2 + 1.3, 1, sides, at);
      mean += (share[i] = sides[at] * 0.3 + sides[at + 1] * 0.5 + sides[at + 2] * 0.2) / 6;
    }
    for (let i = 0; i < 6; i++) whole += ((share[i] /= mean) ** 4) / 6;
    const x = clamp((mean - 0.02) / 0.38, 0, 1), much = (0.32 * (0.3 + 0.7 * x * x * (3 - 2 * x))) / (1 + 1.3 * mean) / whole;
    // The night itself is lifted a little, or black on black she would be a hole in the street.
    for (let i = 0; i < 6; i++) NIGHT.forEach((v, d) => (sides[i * 4 + d] = sides[i * 4 + d] * share[i] ** 3 * much + v * 2.4));
    return sides;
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
  for (const img of [lightSheet, fogSheet]) img.close();
  const ripples = texture(TEX, gl.LINEAR_MIPMAP_LINEAR, gl.REPEAT);
  gl.texStorage2D(TEX, 9, gl.RGBA16F, 256, 256);
  // Two maps in turn hold how the walker has stirred the mist.
  const WAKE = 160,
    wake = { maps: [], now: 0, x: 0, y: 0, z: 0, on: 0, vx: 0, vy: 0 };
  for (let i = 0; i < 2; i++) {
    wake.maps.push(texture(TEX, gl.LINEAR, gl.REPEAT));
    gl.texStorage2D(TEX, 1, gl.RGBA16F, WAKE, WAKE);
    onto(wake.maps[i], WAKE, WAKE);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }
  function stir(f, dt, time) {
    if (!f || !dt) return;
    const dx = f.x - wake.x,
      dy = f.y - wake.y,
      // Somewhere else altogether: a lift, a tram or a jump on the map.
      far = !wake.on || Math.hypot(dx, dy) > 1.5 || Math.abs(f.z - wake.z) > 1.2,
      k = Math.min(1, dt * 12);
    wake.vx += ((far ? 0 : dx / dt) - wake.vx) * k;
    wake.vy += ((far ? 0 : dy / dt) - wake.vy) * k;
    Object.assign(wake, { x: f.x, y: f.y, z: f.z, on: 1 });
    const was = wake.maps[wake.now];
    wake.now ^= 1;
    onto(wake.maps[wake.now], WAKE, WAKE);
    if (far) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return;
    }
    const u = programs.wake();
    unit = 0;
    bind(u.was, was);
    bind(u.noises, noises, VOLUME);
    gl.uniform4f(u.who, f.x, f.y, f.z, Math.min(dt, 0.05));
    gl.uniform4f(u.pace, wake.vx, wake.vy, time % 1000, 0);
    screen();
  }

  // ---------------------------------------------------------------- the mesh
  report("Unpacking the city");
  const mesh = await unpacked,
    solid = mesh.solid;
  const cellOf = (x, y, z) => {
    const i = Math.floor((x - 7.85) / CELL + GX / 2),
      j = Math.floor((y - 11.55) / CELL + GX / 2),
      k = Math.floor((z + 7) / CELL);
    return i < 0 || j < 0 || k < 0 || i >= GX || j >= GX || k >= GZ
      ? -1
      : (k * GX + j) * GX + i;
  };
  const filled = (x, y, z) => {
    const c = cellOf(x, y, z);
    return c >= 0 && (solid[c >> 5] >>> (c & 31)) & 1;
  };
  /** Free distance from a point along a unit direction. */
  function clearance(x, y, z, dx, dy, dz, far, from = 0) {
    for (let d = from; d < far; d += 0.12)
      if (filled(x + dx * d, y + dy * d, z + dz * d)) return d;
    return far;
  }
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
    house: null,
  }));
  const lid = {
    count: district.roof,
    kind: 0,
    ranges: LODS.map(() => []),
    lid: true,
  };
  // Three materials times four levels of detail. The ranges of neighbouring
  // blocks follow each other, so whole blocks merge into one call.
  const parts = [...batches, lid];
  parts.forEach((b, p) => {
    for (let group = 0; group < 3; group++)
      LODS.forEach((_, lod) => {
        const at = ((group * parts.length + p) * LODS.length + lod) * 2;
        b.ranges[lod][group] = [mesh.ranges[at], mesh.ranges[at + 1]];
      });
  });
  gl.activeTexture(gl.TEXTURE0 + FACES);
  const faceSheet = gl.createTexture();
  gl.bindTexture(TEX, faceSheet);
  gl.texParameteri(TEX, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(TEX, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texStorage2D(TEX, 1, gl.RGBA16I, FACE_WIDTH, mesh.height);
  gl.texSubImage2D(TEX, 0, 0, 0, FACE_WIDTH, mesh.height, gl.RGBA_INTEGER, gl.SHORT, mesh.data);
  gl.activeTexture(gl.TEXTURE0);
  const city = gl.createVertexArray();
  gl.bindVertexArray(city);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.index, gl.STATIC_DRAW);
  mesh.index = null; // the graphics card has it now. The faces stay, for what a shot meets
  // The houses, and an outline of each at every street it stands beside. One
  // byte a house tells the shader how far it has stepped aside.
  const houses = (district.houses || []).map(([x, y, c, s, hx, hy, low, high, plans]) => ({
    x, y, c, s, hx, hy, low, high, plans, gone: 0, away: false,
    // Half its extent along the axes of the world.
    ex: Math.abs(c) * hx + Math.abs(s) * hy + 0.8,
    ey: Math.abs(s) * hx + Math.abs(c) * hy + 0.8,
  }));
  batches.forEach((b, i) => (b.house = houses[mesh.homes[i] - 1] || null));
  // The walls themselves, floor by floor: [edges that face outward, bottom,
  // top]. The box of a house is wider: it takes in awnings, bays and signs.
  for (const h of houses)
    h.floors = h.plans.map(([street, ...p], i, all) => {
      const n = p.length / 2,
        mx = p.reduce((sum, v, k) => sum + (k % 2 ? 0 : v), 0) / n,
        my = p.reduce((sum, v, k) => sum + (k % 2 ? v : 0), 0) / n,
        edges = [];
      for (let k = 0; k < n; k++) {
        const x = p[k * 2], y = p[k * 2 + 1],
          dx = p[((k + 1) % n) * 2] - x, dy = p[((k + 1) % n) * 2 + 1] - y,
          l = Math.hypot(dx, dy);
        if (l < 1e-4) continue;
        const side = (mx - x) * dy - (my - y) * dx > 0 ? -1 / l : 1 / l;
        edges.push([dy * side, -dx * side, (x * dy - y * dx) * side]);
      }
      const { streets } = district.cuts;
      return [edges, i ? streets[street] : h.low, i + 1 < all.length ? streets[all[i + 1][0]] : h.high];
    });
  const EVERYWHERE = [[], -99, 999];
  /** The walls of a house at some height. */
  const floorAt = (h, z) => h.floors.find((f) => z < f[2]) || h.floors[h.floors.length - 1] || EVERYWHERE;
  /** Which part of a line runs between walls, [from, to] in lengths of it. */
  function between(edges, x, y, dx, dy, room) {
    let near = -Infinity, far = Infinity;
    for (const [a, b, d] of edges) {
      const out = a * x + b * y - d - room,
        rate = a * dx + b * dy;
      if (Math.abs(rate) < 1e-9) {
        if (out > 0) return [1, 0];
      } else if (rate < 0) near = Math.max(near, -out / rate);
      else far = Math.min(far, -out / rate);
    }
    return [near, far];
  }
  /** Whether a line that rises from a point meets the walls of any floor. */
  function meets(h, x, y, z, dx, dy, dz, room) {
    for (const [edges, low, high] of h.floors.length ? h.floors : [EVERYWHERE]) {
      if (high <= z) continue;
      const [near, far] = between(edges, x, y, dx, dy, room);
      if (Math.max(near, 0, (low - z) / dz) < Math.min(far, 1, (high - z) / dz)) return true;
    }
    return false;
  }
  const aside = new Uint8Array(256 * 4),
    asideMap = texture(TEX, gl.NEAREST);
  gl.texImage2D(TEX, 0, gl.R8, 256, 4, 0, gl.RED, gl.UNSIGNED_BYTE, aside);
  const caps = { vao: gl.createVertexArray(), of: [] };
  {
    const points = [];
    houses.forEach((house) => {
      house.caps = new Map(
        house.plans.map(([k, ...plan]) => {
          const range = [points.length / 2, plan.length / 2];
          points.push(...plan);
          return [k, range];
        }),
      );
    });
    gl.bindVertexArray(caps.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }
  /** The house something at this spot is fixed to. */
  const houseAt = (x, y, z) =>
    houses.find((h) => {
      const dx = x - h.x, dy = y - h.y;
      return (
        z > h.low && z < h.high + 1 &&
        Math.abs(dx * h.c + dy * h.s) < h.hx + 0.7 &&
        Math.abs(dy * h.c - dx * h.s) < h.hy + 0.7
      );
    });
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
    [4, 4, 4, 4, 3],
    new Float32Array(
      district.cloths.flatMap(
        ([wire, t0, t1, drop, r, g, b, art, weight, behind, before]) => [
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
          behind,
          before,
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
    [0, 0, -90, 0.05, 1, 0.84, 0.5, 0], // the walker's hand lamp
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
  // Live lamps: failing fixtures first, then two headlamps, four lift cars, a
  // lamp in her hand, the flash of a shot and the spark where it strikes.
  const LIVE = district.faulty.length,
    lampCount = LIVE + 9;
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
  const tubeHouse = tubes.map((t) => houseAt(t.x, t.y, t.z));
  // Each failing lamp has its own temper. It breathes a little, and every
  // quarter of a minute or so it may sag, sag twice, or go out and warm up
  // again. Nothing here is fast: light that flashes three times a second or
  // more is tiring to look at and can bring on a seizure.
  const chance = (n) => Math.abs(Math.sin(n) * 43758.5453) % 1,
    ramp = (x) => ((x = Math.min(1, Math.max(0, x))), x * x * (3 - 2 * x)),
    // 0 before and after, 1 while it lasts
    sag = (u, fall, stay, rise) => ramp(u / fall) * (1 - ramp((u - fall - stay) / rise));
  function temper(i, t) {
    if (damage?.out(i)) return 0;
    const a = chance(i * 12.9898 + 3),
      span = 15 + 17 * a,
      turn = t / span + a * 7,
      n = Math.floor(turn),
      roll = (k) => chance(n * 78.233 + i * 37.719 + k * 11.13),
      u = (turn - n) * span - (0.05 + 0.4 * roll(1)) * span,
      breath = 0.965 + 0.022 * Math.sin(t * 1.3 + i) + 0.013 * Math.sin(t * 2.9 + i * 1.7),
      kind = roll(2),
      deep = 0.3 + 0.35 * roll(3);
    let loss = 0;
    if (kind > 0.88) loss = 0.97 * sag(u, 0.35, 1.5 + 2.5 * roll(4), 1.6);
    else if (kind > 0.7) loss = deep * Math.max(sag(u, 0.2, 0.1, 0.45), 0.7 * sag(u - 1.1, 0.25, 0.15, 0.8));
    else if (kind > 0.35) loss = deep * sag(u, 0.25, 0.2 + 0.5 * roll(4), 0.8);
    return breath * (1 - loss);
  }
  const route = { vao: gl.createVertexArray(), buffer: gl.createBuffer(), n: 0 };
  gl.bindVertexArray(route.vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, route.buffer);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 20, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 20, 16);
  gl.bindVertexArray(null);

  // ---------------------------------------------------------------- the walker
  const rig = await rigged,
    body = gl.createVertexArray(),
    POSE = 512,
    TILES = 4; // as in the shaders
  let poses, costume;
  if (rig) {
    gl.bindVertexArray(body);
    const feed = (i, data, wide, kind, normalized, whole) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(i);
      if (whole) gl.vertexAttribIPointer(i, wide, kind, 0, 0);
      else gl.vertexAttribPointer(i, wide, kind, normalized, 0, 0);
    };
    feed(0, rig.mesh.position, 4, gl.SHORT, false);
    feed(1, rig.mesh.normal, 4, gl.BYTE, true);
    feed(2, rig.mesh.bone, 4, gl.UNSIGNED_BYTE, false, true);
    feed(4, rig.mesh.detail, 4, gl.UNSIGNED_SHORT, false);
    costume = heroineGPU(gl, rig);
    feed(3, rig.mesh.weight, 4, gl.UNSIGNED_BYTE, true);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, rig.mesh.index, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    poses = darkroom(POSE, TILES);
  }
  // Sable as she is now. The first figure of her stands in until she is ready,
  // and stays where the graphics card cannot draw her. See pipeline/sable.py.
  let sable = null, wearing = "";
  const bones = {};
  const sky = {}; // the air round her
  const herself = !rig || typeof SABLE === "undefined" || lean > 1 ? Promise.resolve(false) : SABLE.createHeroine(gl, {
    base: "", rig, lamplight, lean, soon: !small, detail: small ? "low" : "medium", // for the street. See draw.portrait for close up
    airlight: `precision highp sampler3D;\nconst vec2 CENTER=vec2(7.85,11.55);\n${airlight}`,
    load: async (name) => new Blob([decode(await district["sable-" + name.split("/").pop()])]).arrayBuffer(),
  }).then((her) => (her?.weather(sky), !!(sable = her))).catch((e) => (console.warn("Sable could not be drawn:", e), false));
  /** The breeze that moves the washing lines, in metres a second squared. */
  function breeze(f) {
    const t = f.windTime ?? 0, a = 0.09 * f.x + 0.05 * f.y,
      gust = 0.5 + 0.5 * Math.sin(t * 0.31 - a) * Math.sin(t * 0.173 - a * 0.6 + 1.3) + 0.35 * Math.max(0, Math.sin(t * 0.71 - a * 1.7)),
      force = (f.wind ?? 1) * (1 + Math.min(0.54, Math.max(0, f.z - 12) * 0.03)) * (0.3 + 0.8 * gust) * (0.45 + 0.8 * Math.sin(t * 1.7 - a + 1.1));
    return [0.874 * force, 0.486 * force];
  }
  const free = new Float32Array(5);
  /** The middle between her eyes, in her own directions. */
  function eyesOf([a, b], { at, turn, rest }) {
    const v = [0, 1, 2].map((i) => (a[i] + b[i]) / 2 - rest[i]);
    return at.map((p, r) => p + turn[r * 3] * v[0] + turn[r * 3 + 1] * v[1] + turn[r * 3 + 2] * v[2]);
  }
  const lampGrid = new Map(); // filled from the burners below
  // The strongest lamps with a clear view of the walker. Each fades in and out,
  // so stepping past a wall never snaps the light.
  const held = new Map();
  function nearbyLamps(f, dt, time) {
    const x = f.x, y = f.y, z = f.z + 1.1, best = [];
    for (let i = -1; i < 2; i++)
      for (let j = -1; j < 2; j++)
        for (const l of lampGrid.get(Math.floor(x / 8 + i) + "," + Math.floor(y / 8 + j)) || []) {
          const d2 = (l.at[0] - x) ** 2 + (l.at[1] - y) ** 2 + (l.at[2] - z) ** 2,
            reach = l.reach;
          if (d2 > reach * reach) continue;
          const power = l.power * (1 - d2 / reach / reach) ** 2 / (d2 + 0.35);
          best.push([power, l, Math.sqrt(d2)]);
        }
    best.sort((a, b) => b[0] - a[0]);
    let kept = 0;
    const now = new Set();
    for (const [, l, d] of best.slice(0, 14)) {
      if (kept > 4) break;
      // With a picture of what the lamp sees, every point of her is judged by
      // itself. Until then one look from her chest has to do.
      const u = [0, 1, 2].map((n) => (l.at[n] - [x, y, z][n]) / d);
      if (!(trust(l) > 0.99) && clearance(x, y, z, ...u, d - 0.75, 0.3) < d - 0.76) continue;
      now.add(l);
      kept++;
    }
    for (const l of now) held.set(l, Math.min(1, (held.get(l) || 0) + dt * 5));
    for (const [l, k] of held)
      if (!now.has(l)) k - dt * 5 > 0 ? held.set(l, k - dt * 5) : held.delete(l);
    return [...held]
      .map(([l, k]) => {
        const d2 = (l.at[0] - x) ** 2 + (l.at[1] - y) ** 2 + (l.at[2] - z) ** 2;
        if (l.temper !== undefined) k *= temper(l.temper, time);
        return [l, k, (l.power * k * Math.max(0, 1 - d2 / l.reach ** 2) ** 2) / (d2 + 0.35)];
      })
      .sort((a, b) => b[2] - a[2]);
  }
  const herLamp = new Float32Array(20),
    herHue = new Float32Array(20),
    herTile = new Float32Array(4),
    casters = new Float32Array(TILES * 4),
    castHue = new Float32Array(TILES * 4),
    poser = new Float32Array(TILES * 16);
  /** A lamp's view of her, as tight as it goes. */
  function portrait(f, from, out) {
    const eye = [f.x, f.y, f.z + 0.95],
      to = eye.map((v, i) => v - from[i]),
      far = Math.hypot(...to) || 1,
      d = to.map((v) => v / far),
      flat = Math.hypot(d[0], d[1]),
      right = flat > 0.02 ? [d[1] / flat, -d[0] / flat, 0] : [1, 0, 0],
      up = cross(right, d),
      wide = 1 / Math.tan(Math.asin(Math.min(0.96, 1.3 / far))),
      near = Math.max(0.12, far - 1.5);
    [right.map((v) => v * wide), up.map((v) => v * wide), d, d].forEach((v, r) => {
      for (let i = 0; i < 3; i++) out[i * 4 + r] = v[i];
      out[12 + r] = -dot(v, from) - (r === 2 ? 2 * near : 0);
    });
  }
  let posing = 0;
  // Metres past her as the camera looks, to the right, and up; reach; colour.
  const STUDIO = [[-2.6, -1.9, 2.5, 12, [17, 13, 8.8]], [1.9, 1.7, 2.7, 12, [7, 8.6, 11]]];
  function drawWalker(f, frame, scene, dt, time, cam) {
    if (sable) {
      sable.look(f.gaze || "around");
      const on = f.dressed ? JSON.stringify(f.dressed) : wearing;
      if (on !== wearing) sable.wear(JSON.parse((wearing = on)));
      // From above, how far away she would be to look as small through her own lens.
      const far = cam.ortho ? (cam.ortho / cam.ky) * 1.7 : undefined;
      sable.step(dt, f, { eye: cam.eye, far, walk: Math.min(1, f.speed / 0.6), calm: f.calm, held: f.held, loose: f.twirl, wind: breeze(f), nits: 9 });
      f.settle?.(sable.wrists(), eyesOf(sable.view.body.eyes, sable.view.body.frame("head")));
    } else {
      costume.update(f, dt);
      const c = Math.cos(f.yaw), s = Math.sin(f.yaw), end = (j) => {
        const m = rig.world.subarray(j * 12, j * 12 + 12), out = (x, y) => [c * x + s * y, c * y - s * x], rows = [0, 1, 2, 3].map((k) => [...out(m[k], m[4 + k]), m[8 + k]]);
        return { at: [f.x + rows[3][0], f.y + rows[3][1], f.z + rows[3][2]], turn: [0, 1, 2].flatMap((r) => [rows[0][r], rows[1][r], rows[2][r]]) };
      };
      f.settle?.({ left: end(rig.id.hand_l), right: end(rig.id.hand_r) });
    }
    const arms = f.arms;
    const lit = nearbyLamps(f, dt, time).filter((l) => l[2] > 1e-4),
      tiles = options.shadows > 1 ? TILES : options.shadows ? 2 : 0;
    let slot = 0, tile = 0;
    for (const a of [herLamp, herHue, casters, castHue]) a.fill(0);
    herTile.fill(-1);
    if (f.torch) {
      herLamp.set([...f.torch, 7], 0);
      herHue.set([...f.flame.slice(0, 3), -1], 0);
      slot = 1;
    }
    if (arms?.flash) {
      herLamp.set([...arms.flash.at, arms.flash.reach], slot * 4);
      herHue.set([...arms.flash.hue.map((v) => v * 3), -1], slot++ * 4);
      arms.gun.flash = null; // it is among her lamps, and one of them is enough
    }
    // On the character screen she has two lamps of her own that light nothing
    // else: a warm one beside the camera, a cool one behind her shoulder.
    posing += ((f.twirl ? 1 : 0) - posing) * Math.min(1, dt * 6);
    if (posing > 0.01 && !cam.ortho)
      for (const [ahead, right, high, reach, hue] of STUDIO) {
        const at = [0, 1].map((i) => [f.x, f.y][i] + cam.ahead[i] * ahead + cam.right[i] * right);
        herLamp.set([...at, f.z + high, reach], slot * 4);
        herHue.set([...hue.map((v) => v * posing * (f.torch ? 0.45 : 1)), -1], slot++ * 4);
      }
    for (const [l, k] of lit) {
      if (slot > 4) break;
      const sure = trust(l),
        code = sure ? slots.findIndex((s) => s.lamp === l) + Math.min(0.999, sure) : -1,
        hue = l.hue.map((v) => v * k);
      herLamp.set([...l.at, l.reach], slot * 4);
      herHue.set([...hue, code], slot * 4);
      if (sure && tile < tiles) {
        if (slot < 4) herTile[slot] = tile;
        casters.set([...l.at, l.reach], tile * 4);
        castHue.set([...hue, code + (l.temper === undefined ? 0 : 8)], tile * 4);
        portrait(f, l.at, poser.subarray(tile * 16, ++tile * 16));
      }
      slot++;
    }
    const stand = [f.x, f.y, f.z, f.yaw];
    if (sable) {
      // Lamps too weak for a shadow of hers: does her chest see them at all?
      for (let i = 0; i < 5; i++) {
        const d = [0, 1, 2].map((n) => herLamp[i * 4 + n] - [f.x, f.y, f.z + 1.1][n]), l = Math.hypot(...d) || 1;
        free[i] = !herLamp[i * 4 + 3] || (f.torch && !i) || clearance(f.x, f.y, f.z + 1.1, ...d.map((v) => v / l), l - 0.75, 0.3) >= l - 0.76 ? 1 : 0;
      }
      sable.lit({ lamps: herLamp, hues: herHue, open: free, shades, around: probe.color, sides: around(f), dt });
    }
    const paint = (u) => {
      costume.bind(u, bind);
      gl.uniform4fv(u.bones, f.bones);
      gl.uniform4f(u.stand, ...stand);
      gl.drawElements(gl.TRIANGLES, rig.mesh.index.length, gl.UNSIGNED_SHORT, 0);
    };
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(body);
    let u;
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    for (let i = 0; i < tile; i++) {
      const from = poser.subarray(i * 16, i * 16 + 16);
      develop(poses, POSE, i);
      if (sable) sable.mask(from);
      else {
        u = programs.mask();
        gl.bindVertexArray(body);
        gl.uniformMatrix4fv(u.shadow, false, from);
        paint(u);
      }
      arms?.gun.mask(from);
    }
    gl.disable(gl.DEPTH_TEST);
    const lamps = (u) => {
      bind(u.shades, shades, ARRAY);
      bind(u.poses, poses, ARRAY);
      gl.uniformMatrix4fv(u.poser, false, poser);
    };
    into(frame);
    // Darken what lies behind it.
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK); // the far sides of the box, also from within
    u = programs.shade();
    unit = 0;
    bind(u.depths, scene.depths);
    bind(u.normals, scene.textures[2]);
    bind(u.lights, scene.textures[3]);
    lamps(u);
    gl.uniform4f(u.stand, ...stand);
    gl.uniform4fv(u.casters, casters);
    gl.uniform4fv(u.castHue, castHue);
    gl.uniform2f(u.ring, f.base, options.ring ? (f.ring ?? 0) : 0);
    gl.bindVertexArray(blank);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 14);
    gl.disable(gl.CULL_FACE);
    /** The gun after her, then its flash and smoke. */
    const carried = () => {
      if (!arms) return;
      arms.gun.lit({ lamps: herLamp, hues: herHue, around: probe.color });
      arms.gun.draw({ block });
      arms.gun.haze({ block });
      gl.disable(gl.BLEND);
    };
    if (f.ghost) {
      // Through her own eyes: what she sees of herself.
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      if (sable) sable.draw({ block, own: true });
      if (arms?.up) carried();
      return;
    }
    if (sable) {
      if (f.floor !== undefined && options.reflections)
        sable.draw({ block, mirror: f.floor, floor: { paints: scene.textures[1], normals: scene.textures[2], depths: scene.depths, w: width, h: height } });
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      sable.draw({ block });
      carried();
      return;
    }
    u = programs.figure();
    unit = 0;
    bind(u.around, probe.color, CUBE);
    bind(u.fluence, fluence, VOLUME);
    bind(u.paints, scene.textures[1]);
    bind(u.normals, scene.textures[2]);
    bind(u.depths, scene.depths);
    lamps(u);
    gl.uniform4fv(u.herLamp, herLamp);
    gl.uniform4fv(u.herHue, herHue);
    gl.uniform4fv(u.herTile, herTile);
    gl.bindVertexArray(body);
    // First its image in the wet floor, then the walker.
    if (f.floor !== undefined) {
      gl.uniform1f(u.mirror, f.floor);
      paint(u);
    }
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.uniform1f(u.mirror, -99);
    paint(u);
    carried();
  }

  // ---------------------------------------------------------------- targets
  const HDR = gl.RGBA16F,
    DEPTH = gl.DEPTH_COMPONENT24;
  const targets = {};
  function target(name, divide, formats, { depth, mips, filter, apart } = {}) {
    targets[name] = { divide, formats, depth, mips, filter, apart };
  }
  target("scene", 1, [HDR, gl.RGBA8, gl.RGBA8, gl.R8], { depth: true, filter: gl.NEAREST, apart });
  target("historyA", 1, [HDR]);
  target("historyB", 1, [HDR]);
  target("frame", 1, [HDR], { depth: true });
  target("water", 2, [HDR], { depth: "buffer", mips: 5 });
  target("floor", 2, [HDR], { depth: "buffer", mips: 6 });
  target("airA", 3, [HDR]);
  target("airB", 3, [HDR]);
  target("hdr", 1, [HDR]);
  target("ldr", 1, [gl.RGBA8]);
  for (let i = 0; i < 7; i++) target("glow" + i, 2 << i, [HDR]);
  target("streakA", 8, [HDR]);
  target("streakB", 8, [HDR]);
  // What the player may choose. See the settings in menu.js.
  const options = {
    resolution: 0, // share of the window's pixels, or 0 to keep up by itself
    fog: 2, reflections: 2, // 0 off, 1 light, 2 full
    shadows: 2, // 0 off, 1 three lamps, 2 six
    shafts: 2, // 0 off, 1 coarse, 2 full
    noir: 0.5, flare: 1,
    detail: 1, bloom: 1, grain: 1, light: 1, view: 1, ring: true, soft: true,
  };
  let width = 0,
    height = 0,
    quality = lean ? 0.75 : 1, // a telephone's points are too small to miss a few
    stale = true, // the targets no longer fit the window
    sitting = null; // on the character screen: what to go back to, and how much had to be given up
  const FULL = 4200000; // pixels, enough for a street
  function resize() {
    stale = false;
    targets.airA.divide = targets.airB.divide = options.fog < 2 ? 5 : 3;
    targets.water.divide = targets.floor.divide = options.reflections < 2 ? 4 : 2;
    const ratio =
      Math.min(
        Math.max(1, devicePixelRatio),
        2,
        Math.sqrt((sitting ? FULL * 2 : FULL) / (innerWidth * innerHeight)),
      );
    const full = [innerWidth, innerHeight].map((k) => Math.max(2, Math.round(k * ratio)));
    // Changing the size of a canvas blanks it, so only the window does that.
    if (canvas.width !== full[0] || canvas.height !== full[1]) [canvas.width, canvas.height] = full;
    // Close up she gets every pixel of the window, and more samples than that where there is room.
    if (sitting) quality = (lean ? 1 : Math.max(1, Math.min(1.4, Math.sqrt(FULL / (full[0] * full[1]))))) * sitting.share;
    [width, height] = full.map((k) => Math.max(2, Math.round(k * quality)));
    for (const t of Object.values(targets)) {
      t.textures?.forEach((x) => gl.deleteTexture(x));
      if (t.depths)
        t.depth === "buffer"
          ? gl.deleteRenderbuffer(t.depths)
          : gl.deleteTexture(t.depths);
      if (t.buffer) gl.deleteFramebuffer(t.buffer);
      t.parts?.forEach((f) => gl.deleteFramebuffer(f));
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
      t.parts = !t.apart ? null : t.textures.map((x) => {
        const f = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, f);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, TEX, x, 0);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, TEX, t.depths, 0);
        return f;
      });
    }
    settled = -1;
    lastKey = "";
    lastMatrix = null;
    airReady = false;
    images.water.at = images.floor.at = -9;
  }
  // One small cube follows the viewer and feeds every reflection off chrome,
  // glass and wet stone. Its faces are refreshed one at a time.
  const CUBESIZE = 192,
    probe = { at: null, face: 6, next: null, mix: 0 };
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
    gl.viewport(0, 0, t ? t.w : canvas.width, t ? t.h : canvas.height);
  }

  // ---------------------------------------------------------------- cameras
  const viewBuffer = gl.createBuffer();
  gl.bindBuffer(gl.UNIFORM_BUFFER, viewBuffer);
  gl.bufferData(gl.UNIFORM_BUFFER, 176, gl.DYNAMIC_DRAW);
  gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, viewBuffer);
  const block = new Float32Array(44),
    NOBODY = [0, 0, 0, 0];
  const add = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
    dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  // right, up, ahead: unit vectors. ortho: half height in metres or 0.
  function lens(eye, right, up, ahead, ortho, kx, ky, jx = 0, jy = 0) {
    const m = new Float64Array(16);
    /** One row: a way times k and, for a lens moved aside, the way ahead times j. */
    const row = (r, v, k, w = 0, j = 0) => {
      const x = v[0] * k + ahead[0] * j, y = v[1] * k + ahead[1] * j, z = v[2] * k + ahead[2] * j;
      m[r] = x;
      m[4 + r] = y;
      m[8 + r] = z;
      m[12 + r] = -(x * eye[0] + y * eye[1] + z * eye[2]) + w;
    };
    if (ortho) {
      row(0, right, kx / ortho, jx);
      row(1, up, ky / ortho, jy);
      row(2, ahead, 1 / 210, -1);
      m[15] = 1;
    } else {
      row(0, right, kx, 0, jx);
      row(1, up, ky, 0, jy);
      row(2, ahead, 1.0004, -0.09);
      row(3, ahead, 1);
    }
    return m;
  }
  // Five sides of what a camera sees, the near one among them: a, b, c, d each,
  // and behind them a, b and c without their signs.
  const fence = new Float64Array(5 * 7);
  function planes(m) {
    for (let k = 0; k < 5; k++) {
      const r = k >> 1, s = k & 1 ? -1 : 1, o = k * 7;
      for (let i = 0; i < 4; i++) fence[o + i] = m[i * 4 + 3] + s * m[i * 4 + r];
      for (let i = 0; i < 3; i++) fence[o + 4 + i] = Math.abs(fence[o + i]);
    }
  }
  /** Whether any of a box, given by its middle and half its size, may be in view. */
  function within(x, y, z, ex, ey, ez) {
    for (let o = 0; o < 35; o += 7)
      if (fence[o] * x + fence[o + 1] * y + fence[o + 2] * z + fence[o + 3] + fence[o + 4] * ex + fence[o + 5] * ey + fence[o + 6] * ez < 0) return false;
    return true;
  }
  function setView(cam, w, h, frame, time, focus, cut, hero = NOBODY) {
    block.set(cam.matrix, 0);
    const k = cam.ortho || 1, { eye, ahead, right, up } = cam;
    for (let i = 0; i < 3; i++) {
      block[16 + i] = eye[i];
      block[20 + i] = ahead[i];
      block[24 + i] = (right[i] * k) / cam.kx;
      block[28 + i] = (up[i] * k) / cam.ky;
      block[36 + i] = focus[i];
    }
    block[19] = cam.ortho;
    block[23] = (2 * k) / cam.ky / h;
    block[27] = time;
    block[31] = frame;
    block[32] = w;
    block[33] = h;
    block[34] = 1 / w;
    block[35] = 1 / h;
    block[39] = cut;
    block.set(hero, 40);
    gl.bindBuffer(gl.UNIFORM_BUFFER, viewBuffer);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, block);
  }
  // Which blocks a camera sees is asked several times a picture. So the boxes and
  // the ranges of all blocks lie in flat lists, and the answers in others that
  // are used again and again.
  const members = [...still, lid], // what an answer can name
    LID = still.length * LODS.length,
    boxes = Float64Array.from(still.flatMap((b) => [b.x, b.y, b.z, b.ex, b.ey, b.ez])),
    spans = Uint32Array.from(members.flatMap((b) => b.ranges.flat(2))), // block, level, material: where it starts, how long it is
    keys = new Float64Array(members.length),
    roster = () => ({ n: 0, ids: new Uint32Array(members.length) }), // an id is block * 4 + level
    found = roster(), whole = roster(), cut = roster(), fading = roster();
  // What goes out with the next call. Ranges that follow each other become one.
  const starts = new Int32Array(members.length * 3),
    counts = new Int32Array(members.length * 3);
  let runs = 0;
  function take(from, n) {
    if (!n) return;
    if (runs && starts[runs - 1] + counts[runs - 1] * 4 === from * 4) counts[runs - 1] += n;
    else {
      starts[runs] = from * 4;
      counts[runs++] = n;
    }
  }
  function send() {
    if (multi && runs > 1) multi.multiDrawElementsWEBGL(gl.TRIANGLES, counts, 0, gl.UNSIGNED_INT, starts, 0, runs);
    else for (let i = 0; i < runs; i++) gl.drawElements(gl.TRIANGLES, counts[i], gl.UNSIGNED_INT, starts[i]);
    runs = 0;
  }
  /** Draw one material class of the visible blocks, nearest first. */
  function submit({ n, ids }, group) {
    for (let i = 0; i < n; i++) {
      const at = (ids[i] * 3 + group) * 2;
      take(spans[at], spans[at + 1]);
    }
    send();
  }
  // The same in the order in which they lie in memory, where many follow each
  // other. For passes in which every point is already decided.
  const order = new Uint8Array(members.length); // level + 1, or 0 for what is not drawn
  function arrange(...lists) {
    order.fill(0);
    for (const { n, ids } of lists) for (let i = 0; i < n; i++) order[ids[i] >> 2] = (ids[i] & 3) + 1;
  }
  function submitArranged(group) {
    for (let i = 0; i < order.length; i++) {
      if (!order[i]) continue;
      const at = ((i * 4 + order[i] - 1) * 3 + group) * 2;
      take(spans[at], spans[at + 1]);
    }
    send();
  }
  /** Things that move, each from its own list. */
  function submitParts(list, lod) {
    for (const b of list) take(...b.ranges[lod][0]);
    send();
  }
  /** The blocks in view, nearest first, each as fine as its size in the picture asks for. */
  function visible(cam, h, { cut = -99, coarse = 1, view = false } = {}) {
    const [ex, ey, ez] = cam.eye, [ax, ay, az] = cam.ahead,
      flat = cam.ortho ? (h * cam.ky) / (2 * cam.ortho) : 0;
    let n = 0;
    planes(cam.matrix);
    for (let i = 0, o = 0; i < still.length; i++, o += 6) {
      const x = boxes[o], y = boxes[o + 1], z = boxes[o + 2], wx = boxes[o + 3], wy = boxes[o + 4], wz = boxes[o + 5];
      if (z + wz < cut || !within(x, y, z, wx, wy, wz)) continue;
      const dx = x - ex, dy = y - ey, dz = z - ez;
      let scale = flat;
      if (!flat) {
        const u = Math.max(0, Math.abs(dx) - wx), v = Math.max(0, Math.abs(dy) - wy), w = Math.max(0, Math.abs(dz) - wz);
        scale = (h * cam.ky) / (2 * Math.max(0.3, Math.sqrt(u * u + v * v + w * w)));
      }
      if (Math.max(wx, wy, wz) * 2 * scale < 1.5) continue;
      // Half a metre covers `scale / 2` pixels. Leave out parts below about
      // one and a half pixels.
      const limit = (150 * coarse) / scale;
      let lod = 0;
      while (lod < 3 && LODS[lod + 1] < limit) lod++;
      if (view && still[i].hidden >= 1) continue;
      // How deep it lies, and behind that who it is: plain numbers sort fast.
      keys[n++] = Math.round((dx * ax + dy * ay + dz * az) * 1048576) * 65536 + i * 4 + lod;
    }
    keys.subarray(0, n).sort();
    for (let i = 0; i < n; i++) found.ids[i] = keys[i] - Math.floor(keys[i] / 65536) * 65536;
    found.n = n;
    return found;
  }
  // A deck or a bridge overhead lifts away as a whole when it covers the player,
  // or the ground close by, from where the lens is. Beside or behind the player
  // it stays. What else stands between the two is dissolved pixel by pixel in
  // the depth pass, and a house goes with all of its storeys or not at all.
  let hero = NOBODY,
    seen = null, // where she stands while she is looked at
    lookX = 0,
    lookY = 1;
  /** As in the shader: how high the walls of a house still stand once it left. */
  let stub = +CUT;
  function stubAt(ortho) {
    const k = ortho ? 1 : Math.max(0, Math.min(1, (hero[3] - 1.75) / 0.2));
    return 0.08 + (+CUT - 0.08) * k * k * (3 - 2 * k);
  }
  const RAYS = [[0, 0]];
  for (let k = 0; k < 16; k++) RAYS.push([Math.sin((k * Math.PI) / 8), Math.cos((k * Math.PI) / 8)].map((d) => d * (k % 2 ? 1 : 0.55)));
  /** Whether a box stands between the lens and the ground round the player. */
  function covers(v, cam, reach, x, y, z, ex, ey, ez) {
    const flat = cam.ortho > 0,
      px = hero[0] - x, py = hero[1] - y, pz = hero[2] + 1.1 - z,
      // To the lens. From above every line runs the same way, without end.
      lx = flat ? cam.ahead[0] * -90 : v.x - hero[0],
      ly = flat ? cam.ahead[1] * -90 : v.y - hero[1],
      lz = flat ? cam.ahead[2] * -90 : v.z - hero[2] - 1.1;
    // Most are nowhere near any of the lines.
    if (
      Math.max(px, px + lx) + reach < -ex || Math.min(px, px + lx) - reach > ex ||
      Math.max(py, py + ly) + reach < -ey || Math.min(py, py + ly) - reach > ey ||
      Math.max(pz, pz + lz) < -ez || Math.min(pz, pz + lz) > ez
    )
      return false;
    const iz = 1 / (lz || 1e-9),
      z0 = Math.max(0, Math.min((-ez - pz) * iz, (ez - pz) * iz)),
      z1 = Math.min(1, Math.max((-ez - pz) * iz, (ez - pz) * iz));
    if (z0 >= z1) return false;
    for (let k = 0; k < RAYS.length; k++) {
      const dx = RAYS[k][0] * reach, dy = RAYS[k][1] * reach,
        ix = 1 / ((flat ? lx : lx - dx) || 1e-9), iy = 1 / ((flat ? ly : ly - dy) || 1e-9),
        ax = (-ex - px - dx) * ix, bx = (ex - px - dx) * ix,
        ay = (-ey - py - dy) * iy, by = (ey - py - dy) * iy;
      if (Math.max(z0, Math.min(ax, bx), Math.min(ay, by)) < Math.min(z1, Math.max(ax, bx), Math.max(ay, by))) return true;
    }
    return false;
  }
  function cutaway(v, dt, cam) {
    stub = stubAt(cam.ortho);
    let changed = stepAside(v, dt, cam);
    const reach = hero[3] * 2.1;
    for (const b of still) {
      if (!b.kind) continue;
      const foot = b.z - b.ez,
        // Going and coming back happen at different distances, so nothing
        // flutters at the edge.
        slack = b.away ? 1 : 0,
        capped = v.cap !== undefined && foot > v.cap - 1.2;
      if (b.house && !capped) {
        // Its house has it in hand. Once that is gone there is nothing to draw.
        const gone = Math.max(foot > hero[2] + stub ? b.house.gone : 0, b.hidden - dt * 3.4, 0);
        b.away = false;
        if (b.hidden !== gone) {
          b.hidden = gone;
          changed = true;
        }
        continue;
      }
      b.away =
        capped ||
        (hero[3] > 0 &&
          foot > hero[2] + 2.3 - slack * 0.9 &&
          covers(v, cam, reach, b.x, b.y, b.z, b.ex + slack, b.ey + slack, b.ez + slack * 0.3));
      const to = b.away ? 1 : 0;
      if (b.hidden !== to) {
        b.hidden = Math.max(0, Math.min(1, b.hidden + (to ? dt : -dt) * 3.4));
        changed = true;
      }
    }
    return changed;
  }
  // Which faces of a house look on to a floor one can stand on. Party walls
  // and back walls do not. Worked out once a house and street.
  function fronts(h, floor) {
    const key = Math.round(floor);
    if (h.open?.key === key) return h.open;
    h.open = [];
    h.open.key = key;
    for (const [axis, sign] of [[0, 1], [0, -1], [1, 1], [1, -1]]) {
      const a = axis ? 0 : sign * (h.hx + 1), b = axis ? sign * (h.hy + 1) : 0;
      if (draw.standing?.(h.x + a * h.c - b * h.s, h.y + a * h.s + b * h.c, floor)) h.open.push([axis, sign]);
    }
    return h.open;
  }
  /** How far one can go from a point in a direction before a house is in the
   * way. Houses the point is inside of, like arcades, do not count. */
  function wall(x, y, z, dx, dy, dz, far, room = 0.45) {
    for (const h of houses) {
      const ox = x - h.x, oy = y - h.y;
      if (Math.abs(ox) > h.ex + far + 1 || Math.abs(oy) > h.ey + far + 1) continue;
      const at = [ox * h.c + oy * h.s, oy * h.c - ox * h.s, z],
        to = [dx * h.c + dy * h.s, dy * h.c - dx * h.s, dz],
        ends = [[-h.hx - room, h.hx + room], [-h.hy - room, h.hy + room], [h.low - room, h.high + room]];
      let near = -Infinity, out = Infinity;
      for (let k = 0; k < 3; k++) {
        const inverse = 1 / (to[k] || 1e-9),
          p = (ends[k][0] - at[k]) * inverse, q = (ends[k][1] - at[k]) * inverse;
        near = Math.max(near, Math.min(p, q));
        out = Math.min(out, Math.max(p, q));
      }
      if (near >= out || out <= 0) continue;
      // Standing close to a wall is already within its margin.
      const inside = Math.abs(at[0]) < h.hx && Math.abs(at[1]) < h.hy && z > h.low && z < h.high;
      if (inside) {
        // Under an awning it is still some way to the wall. Within the walls,
        // in an arcade, the house does not count.
        const [walls] = floorAt(h, z),
          [enter, leave] = between(walls, x, y, dx, dy, 0);
        if (enter > 0 && enter < Math.min(leave, out))
          far = Math.min(far, Math.max(0, between(walls, x, y, dx, dy, room)[0]));
        continue;
      }
      if (near < 0 && towards(at, to, h) >= 0) continue;
      far = Math.min(far, Math.max(0, near));
    }
    return far;
  }
  /** Below zero when a direction leads further into the nearest wall. */
  const towards = (at, to, h) => {
    const x = Math.abs(at[0]) - h.hx, y = Math.abs(at[1]) - h.hy;
    return x > y ? to[0] * Math.sign(at[0]) : to[1] * Math.sign(at[1]);
  };
  /** Take away the houses that are in the way all the same. From above that is
   * every house that covers the player or is seen from behind their street. On
   * the street the camera keeps clear of walls, so it only happens in a tight
   * corner. */
  function stepAside(v, dt, cam) {
    const [px, py, floor, wide] = hero,
      pz = floor + 1.1,
      // From the player to the lens. From above that line has no end.
      line = cam.ortho ? cam.ahead.map((k) => k * -90) : [v.x - px, v.y - py, v.z - pz];
    let changed = false;
    caps.of.length = 0;
    houses.forEach((h, i) => {
      let away = false;
      if (wide > 0 && h.high > floor + 1.2) {
        const dx = px - h.x, dy = py - h.y,
          // It leaves when touched, and returns once well clear of it.
          give = cam.ortho ? (h.away ? 0.55 : 0.12) : h.away ? 0.2 : 0,
          hx = h.hx + give, hy = h.hy + give,
          low = Math.max(h.low - 0.1, floor + 1), high = h.high + give,
          at = [dx * h.c + dy * h.s, dy * h.c - dx * h.s, pz],
          to = [line[0] * h.c + line[1] * h.s, line[1] * h.c - line[0] * h.s, line[2]];
        let near = 0, far = 1;
        [[-hx, hx], [-hy, hy], [low, high]].forEach(([a, b], k) => {
          const inverse = 1 / (to[k] || 1e-9),
            p = (a - at[k]) * inverse, q = (b - at[k]) * inverse;
          near = Math.max(near, Math.min(p, q));
          far = Math.min(far, Math.max(p, q));
        });
        // Its box may only be an awning or a sign. The walls decide.
        away = near < far && meets(h, px, py, pz, ...line, give);
        if (!away && cam.ortho && h.low < floor + 1) {
          const half = [h.hx, h.hy],
            d = Math.hypot(Math.max(0, Math.abs(at[0]) - h.hx), Math.max(0, Math.abs(at[1]) - h.hy));
          if (d < 11 + give * 2) {
            let faced = false, seen = false;
            for (const [axis, sign] of fronts(h, floor)) {
              if (sign * at[axis] < half[axis] - 0.3) continue;
              faced = true;
              // A front seen along its own face shows little but its end wall.
              if (sign * (at[axis] + to[axis]) > half[axis] + (h.away ? 1.6 : 1)) seen = true;
            }
            away = faced && !seen;
          }
        }
        if (!away && cam.ortho && h.low > floor + 2.3 - give) {
          const room = h.away ? 1 : 0;
          away = covers(v, cam, wide * 2.1, h.x, h.y, (h.low + h.high) / 2, h.ex + room, h.ey + room, (h.high - h.low) / 2);
        }
        if (!away && !cam.ortho) {
          // The lens itself may be up against a wall.
          const ex = v.x - h.x, ey = v.y - h.y, room = 0.1 + give;
          if (
            v.z > h.low - room && v.z < h.high + room &&
            Math.abs(ex * h.c + ey * h.s) < h.hx + room &&
            Math.abs(ey * h.c - ex * h.s) < h.hy + room
          ) {
            const [enter, leave] = between(floorAt(h, v.z)[0], v.x, v.y, 0, 0, room);
            away = enter < leave;
          }
        }
      }
      // The camera needs a moment to draw back. Only what stays in its way goes.
      h.blocked = away ? (h.blocked || 0) + dt : 0;
      if (away && !cam.ortho && !h.away && h.blocked < 0.3) away = false;
      h.away = away;
      const to = away ? 1 : 0;
      if (h.gone !== to) {
        h.gone = Math.max(0, Math.min(1, h.gone + (to ? dt : -dt) * 4));
        aside[i + 1] = Math.round(h.gone * 255);
        changed = true;
      }
      if (h.gone) caps.of.push(h);
    });
    if (changed) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(TEX, asideMap);
      gl.texSubImage2D(TEX, 0, 0, 0, 256, 4, gl.RED, gl.UNSIGNED_BYTE, aside);
    }
    return changed;
  }
  /** Close the houses that were cut open. */
  function drawCaps() {
    if (!caps.of.length) return;
    const level = hero[2] + stub;
    let street = 0;
    district.cuts.streets.forEach((z, k, all) => {
      if (Math.abs(z - hero[2]) < Math.abs(all[street] - hero[2])) street = k;
    });
    const u = programs.cap();
    gl.uniform1f(u.level, level);
    gl.bindVertexArray(caps.vao);
    for (const h of caps.of) {
      const range = h.caps.get(street),
        dx = hero[0] - h.x, dy = hero[1] - h.y;
      if (!range || h.low > level || h.high < level) continue;
      // Not over the head of somebody walking through it.
      if (Math.abs(dx * h.c + dy * h.s) < h.hx + 0.2 && Math.abs(dy * h.c - dx * h.s) < h.hy + 0.2) continue;
      gl.drawArrays(gl.TRIANGLE_FAN, ...range);
    }
  }
  /** Whether any part of a block may stand in front of the player. */
  function veiled(b) {
    if (b.z + b.ez < hero[2] + (seen ? 0.03 : Math.min(0.8, stub))) return false;
    for (const h of caps.of)
      if (
        Math.abs(b.x - h.x) < b.ex + h.ex &&
        Math.abs(b.y - h.y) < b.ey + h.ey &&
        b.z + b.ez > h.low && b.z - b.ez < h.high + 6
      )
        return true;
    if (!(hero[3] > 0) && !seen) return false;
    const dx = b.x - hero[0],
      dy = b.y - hero[1];
    return (
      dx * lookX + dy * lookY < Math.abs(lookX) * b.ex + Math.abs(lookY) * b.ey &&
      Math.abs(dx * lookY - dy * lookX) < Math.abs(lookY) * b.ex + Math.abs(lookX) * b.ey + Math.max(hero[3], 3.4)
    );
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
  function surfaceInputs(u, mirror, polished, still = false) {
    unit = 0;
    bind(u.maps, maps, ARRAY);
    bind(u.lightmap, lightmap);
    bind(u.heading, heading);
    bind(u.around, probe.color, CUBE);
    if (u.mirror) bind(u.mirror, mirror ? targets.floor.textures[0] : lightmap);
    if (u.mirrored && mirror) gl.uniformMatrix4fv(u.mirrored, false, mirror);
    if (u.polished) gl.uniform1f(u.polished, polished);
    if (u.power) gl.uniform1f(u.power, 1);
    if (u.shades) {
      // What moves carries the light it was baked in, so nothing falls on it.
      bind(u.shades, shades, ARRAY);
      gl.uniform4fv(u.lampAt, still ? sharpAt : nowhere);
      gl.uniform3fv(u.lampHue, sharpHue);
    }
    gl.uniform4f(u.motion, 0, 0, 0, 0);
  }
  const one = roster(); // a single block
  one.n = 1;
  /** The static city, seen by any camera. mirror: the matrix of the floor's mirror image. */
  function drawCity(list, simple, mirror = null, polished = -99) {
    // What fades is on its way out. A picture that is only reflected leaves it out.
    whole.n = cut.n = fading.n = 0;
    for (let i = 0; i < list.n; i++) {
      const id = list.ids[i], b = members[id >> 2],
        to = b.hidden > 0 ? (simple ? null : fading) : simple || !veiled(b) ? whole : cut;
      if (to) to.ids[to.n++] = id;
    }
    gl.bindVertexArray(city);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.depthMask(true);
    gl.depthFunc(gl.LEQUAL);
    if (!simple) {
      arrange(whole, cut, fading);
      let u = programs.depth();
      gl.uniform4f(u.motion, 0, 0, 0, 0);
      gl.colorMask(false, false, false, false);
      submit(whole, 0);
      submit(whole, 1);
      u = programs.holes();
      unit = 0;
      bind(u.maps, maps, ARRAY);
      bind(u.houses, asideMap);
      gl.uniform4f(u.motion, 0, 0, 0, 0);
      submit(cut, 0);
      submit(cut, 1);
      for (let i = 0; i < fading.n; i++) {
        one.ids[0] = fading.ids[i];
        gl.uniform4f(u.motion, 0, 0, 0, members[one.ids[0] >> 2].hidden);
        submit(one, 0);
        submit(one, 1);
      }
      gl.disable(gl.CULL_FACE);
      gl.uniform4f(u.motion, 0, 0, 0, 0);
      submitArranged(2);
      gl.enable(gl.CULL_FACE);
      gl.colorMask(true, true, true, true);
      gl.depthMask(false);
      gl.depthFunc(gl.EQUAL);
    }
    const all = simple ? (group) => submit(whole, group) : submitArranged;
    let u = (simple ? programs.windowsLite : programs.windows)();
    surfaceInputs(u, mirror, polished, !simple);
    all(1);
    u = (simple ? programs.solidLite : programs.solid)();
    surfaceInputs(u, mirror, polished, !simple);
    all(0);
    gl.disable(gl.CULL_FACE);
    all(2);
    gl.enable(gl.CULL_FACE);
    if (!simple) damage?.marks(mirror, polished);
    gl.depthMask(true);
    gl.depthFunc(gl.LEQUAL);
    damage?.things(simple, mirror, polished);
    if (!simple) drawCaps();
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
  // ---------------------------------------------------------------- shadows
  // Each of the lamps that matter most round the walker keeps a picture of what
  // it sees: the distance to the city on the six sides of a cube. Surfaces, the
  // walker and the haze look there which of its light gets through. The city
  // stands still, so a side is drawn once, one a frame, and a lamp fades in when
  // its six are ready.
  const SLOTS = 6, // as in the shaders
    SHADE = 512,
    GAP = 0.42; // leaves out the lantern itself
  const shades = darkroom(SHADE, SLOTS * 6);
  const nowhere = new Float32Array(SLOTS * 4),
    sharpAt = new Float32Array(SLOTS * 4), // for surfaces: only lamps the bake knows
    sharpHue = new Float32Array(SLOTS * 3),
    slots = Array.from({ length: SLOTS }, () => ({ lamp: null, side: 0, k: 0 })),
    beamsAt = new Float32Array(SLOTS * 4),
    beamsHue = new Float32Array(SLOTS * 3);
  // One lantern is several lights in the bake. Here it is one.
  const burners = [];
  {
    const cells = new Map(),
      cell = (l, i = 0, j = 0, k = 0) => [Math.floor(l[0]) + i, Math.floor(l[1]) + j, Math.floor(l[2]) + k].join();
    const add = (l, reach, temper) => {
      const power = l[3] + l[4] + l[5];
      for (let i = -1; i < 2; i++)
        for (let j = -1; j < 2; j++)
          for (let k = -1; k < 2; k++)
            for (const b of (temper === undefined && cells.get(cell(l, i, j, k))) || []) {
              if (Math.hypot(b.at[0] - l[0], b.at[1] - l[1], b.at[2] - l[2]) > 0.8) continue;
              const share = power / (b.power + power);
              for (let n = 0; n < 3; n++) {
                b.at[n] += (l[n] - b.at[n]) * share;
                b.hue[n] += l[3 + n];
              }
              b.power += power;
              b.reach = Math.max(b.reach, reach);
              b.from.push(l);
              return;
            }
      const b = { at: l.slice(0, 3), hue: l.slice(3, 6), power, reach, temper, from: [l] };
      burners.push(b);
      const key = cell(l);
      if (temper === undefined) cells.has(key) ? cells.get(key).push(b) : cells.set(key, [b]);
    };
    for (const l of district.lights) add(l, l[7]);
    district.faulty.forEach((l, i) => add(l, l[6], i));
    burners.forEach((b, i) => (b.rank = i));
    for (const b of burners) {
      const key = Math.floor(b.at[0] / 8) + "," + Math.floor(b.at[1] / 8);
      lampGrid.has(key) ? lampGrid.get(key).push(b) : lampGrid.set(key, [b]);
    }
  }
  const HALOS = small ? 60 : 160,
    halos = instances([4, 3], new Float32Array(HALOS * 7), gl.DYNAMIC_DRAW);
  // Every lamp of the city in a flat list: where it is and how strong. It is made again when one has gone or come.
  let lanterns = new Float64Array(0), glows = lanterns;
  /** The lamps whose glow in the mist is worth drawing, the strongest first. */
  function shining(cam, time) {
    const [x, y, z] = cam.eye, [ax, ay, az] = cam.ahead;
    let all = 0;
    if (lanterns.length !== burners.length * 4) {
      lanterns = Float64Array.from(burners.flatMap((b) => [...b.at, b.power]));
      glows = new Float64Array(burners.length);
    }
    for (let i = 0, o = 0; i < burners.length; i++, o += 4) {
      const dx = lanterns[o] - x, dy = lanterns[o + 1] - y, dz = lanterns[o + 2] - z, deep = dx * ax + dy * ay + dz * az;
      if (deep < -1 || deep > 110) continue;
      const k = lanterns[o + 3] / (9 + dx * dx + dy * dy + dz * dz);
      // The strength in front, whose it is behind: plain numbers sort fast.
      if (k > 0.004) glows[all++] = i - Math.round(k * 1e6) * 65536;
    }
    glows.subarray(0, all).sort();
    const n = Math.min(HALOS, all), data = halos.data;
    for (let i = 0; i < n; i++) {
      const b = burners[glows[i] - Math.floor(glows[i] / 65536) * 65536], o = i * 7,
        on = (options.shafts ? 1 - trust(b) : 1) * (b.temper === undefined ? 1 : temper(b.temper, time));
      for (let d = 0; d < 3; d++) {
        data[o + d] = b.at[d];
        data[o + 4 + d] = b.hue[d] * on;
      }
      data[o + 3] = Math.min(2.4, b.reach * 0.5);
    }
    upload(halos);
    return n;
  }
  /** How far a lamp's picture may be relied on, 0 to 1. */
  function trust(lamp) {
    for (const s of slots) if (s.lamp === lamp) return s.side > 5 ? s.k : 0;
    return 0;
  }
  function shadeSide(slot, i) {
    const [ahead, right, up] = faces[i],
      eye = slot.lamp.at,
      matrix = lens(eye, right, up, ahead, 0, 1, 1);
    matrix[14] += 0.09 - GAP * 2.0004; // its own near plane
    const cam = { eye, ahead, right, up, ortho: 0, kx: 1, ky: 1, matrix };
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.depthMask(true);
    gl.depthFunc(gl.LEQUAL);
    develop(shades, SHADE, slots.indexOf(slot) * 6 + i);
    setView(cam, SHADE, SHADE, 0, 0, eye, -99);
    gl.bindVertexArray(city);
    const u = programs.depth(),
      list = visible(cam, SHADE);
    gl.uniform4f(u.motion, 0, 0, 0, 0);
    submit(list, 0);
    submit(list, 1);
    damage?.shadows(cam);
  }
  // Only lamps within 24.5 m can cast a shadow, so the squares of the lamp grid
  // around the viewer hold them all. The list is kept until the square changes,
  // or the number of lamps.
  const NEAR = 4;
  let corner = "", closeBy = [];
  function lampsAbout(x, y) {
    const i = Math.floor(x / 8), j = Math.floor(y / 8), here = [i, j, burners.length].join();
    if (here !== corner) {
      corner = here;
      closeBy = [];
      for (let a = -NEAR; a <= NEAR; a++) for (let b = -NEAR; b <= NEAR; b++) closeBy.push(...(lampGrid.get(i + a + "," + (j + b)) || []));
      // In the order of the city, which decides between lamps that are equally good.
      closeBy.sort((a, b) => a.rank - b.rank);
    }
    return closeBy;
  }
  function castShades(cam, dt, time) {
    const most = Math.max(options.shadows, options.fog && options.shafts),
      n = cam.ortho > 20 ? 0 : most > 1 ? SLOTS : most ? 3 : 0,
      c = hero[3] || cam.ortho ? hero : add(cam.eye, cam.ahead, 5),
      x = c[0] + cam.ahead[0] * 3, y = c[1] + cam.ahead[1] * 3, z = c[2] + 2;
    const best = [];
    if (n)
      for (const b of lampsAbout(x, y)) {
        const d2 = (b.at[0] - x) ** 2 + (b.at[1] - y) ** 2 + (b.at[2] - z) ** 2 * 2;
        // Whoever has a slot keeps it until another lamp is clearly better.
        if (d2 < 600)
          best.push([(b.power / (14 + d2)) * (slots.some((s) => s.lamp === b) ? 1.5 : 1) * (held.has(b) ? 1.6 : 1), b]);
      }
    const wanted = new Set(best.sort((a, b) => b[0] - a[0]).slice(0, n).map(([, b]) => b));
    for (const s of slots) wanted.delete(s.lamp) && (s.stays = true);
    const waiting = [...wanted];
    let drawn = false, changed = false;
    slots.forEach((s, i) => {
      if (!s.stays) {
        s.k = Math.max(0, s.k - dt * 2.5);
        if (!s.lamp || Math.hypot(s.lamp.at[0] - x, s.lamp.at[1] - y) > 40) s.k = 0;
        if (!s.k) {
          s.lamp = waiting.shift() || null;
          s.side = 0;
        }
      }
      s.stays = false;
      if (s.lamp && s.side < 6 && !drawn) {
        shadeSide(s, s.side++);
        drawn = true;
      } else if (s.lamp && s.side > 5 && !waiting.includes(s.lamp)) s.k = Math.min(1, s.k + dt * 1.6);
      const b = s.lamp,
        k = b && s.side > 5 ? s.k * (b.temper === undefined ? 1 : temper(b.temper, time)) : 0;
      const known = k && b.temper === undefined && options.shadows;
      for (let d = 0; d < 4; d++) {
        const at = k ? (d < 3 ? b.at[d] : b.reach) : 0;
        beamsAt[i * 4 + d] = at;
        sharpAt[i * 4 + d] = known ? at : 0;
      }
      for (let d = 0; d < 3; d++) {
        const hue = (beamsHue[i * 3 + d] = k ? b.hue[d] * k : 0), was = sharpHue[i * 3 + d];
        sharpHue[i * 3 + d] = known ? hue : 0;
        if (sharpHue[i * 3 + d] !== was) changed = true;
      }
    });
    // A picture at rest is taken up again while a shadow comes or goes.
    if (settled > 1 && changed) settled = 1;
  }
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  function finishProbe(first) {
    gl.bindTexture(CUBE, probe.back);
    gl.generateMipmap(CUBE);
    probe.at = probe.next;
    if (first) [probe.color, probe.back] = [probe.back, probe.color];
    else probe.mix = BLENDING;
  }
  // The new surroundings are laid over the old ones in thin coats. Swapping
  // them outright made every wet stone and window jump.
  const BLENDING = 18;
  function mixProbe() {
    const u = programs.coat();
    unit = 0;
    bind(u.source, probe.back, CUBE);
    gl.bindVertexArray(blank);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendColor(0, 0, 0, 1 / probe.mix);
    gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
    gl.bindFramebuffer(gl.FRAMEBUFFER, scratch);
    for (let level = 0; level < 8; level++) {
      const w = CUBESIZE >> level;
      gl.viewport(0, 0, w, w);
      gl.uniform1f(u.level, level);
      for (let i = 0; i < 6; i++) {
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, probe.color, level);
        gl.uniform1i(u.face, i);
        screen();
      }
    }
    gl.disable(gl.BLEND);
    probe.mix--;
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
    if (!cam.ortho) list.ids[list.n++] = LID;
    drawCity(list, true);
    gl.frontFace(gl.CCW);
    gl.bindTexture(TEX, t.textures[0]);
    gl.generateMipmap(TEX);
  }
  // Both mirrors cost as much as the city itself. While the view moves they take
  // turns: a surface looks up its image with the camera that was taken for, so
  // what is a picture old still lies in its place.
  const images = {}; // at: in which picture it was taken, time: and when
  for (const name of ["water", "floor"]) images[name] = { matrix: new Float32Array(16), height: 0, at: -9, time: -9 };
  function mirror(name, height, cam, time, rests) {
    const image = images[name];
    if (rests && image.at === frames - 1 && image.height === height) return;
    if (options.reflections) reflect(targets[name], cam, height, time);
    else {
      into(targets[name]);
      gl.clearColor(0.004, 0.006, 0.007, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.bindTexture(TEX, targets[name].textures[0]);
      gl.generateMipmap(TEX);
    }
    image.matrix.set(cam.matrix);
    Object.assign(image, { at: frames, time, height });
  }
  // Behind houses nobody sees the water. The graphics card counts whether any of
  // it shows, and the answers are taken when they are there, a picture or two
  // later. Until then its image is one from a moment ago, for it is still
  // renewed now and then. Water that comes into view from the side, or after a
  // jump, is taken to be seen.
  const basin = { queries: [0, 1, 2, 3].map(() => gl.createQuery()), asked: [], inView: false, seen: true, from: [0, 0, 0] };
  function lookForWater(cam) {
    const [x, y, z] = basin.from, [ex, ey, ez] = cam.eye;
    planes(cam.matrix);
    basin.inView = within(7.85, 11.55, WATER, 32, 32, 0.1);
    while (basin.asked.length && gl.getQueryParameter(basin.asked[0], gl.QUERY_RESULT_AVAILABLE)) {
      const query = basin.asked.shift();
      basin.seen = !!gl.getQueryParameter(query, gl.QUERY_RESULT);
      basin.queries.push(query);
    }
    if (!basin.inView || Math.hypot(ex - x, ey - y, ez - z) > 1.5) basin.seen = true;
    basin.from = cam.eye;
    return basin.inView && basin.seen;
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
    movedAt = 0, // the last picture for which the camera was not where it had been
    flip = 0,
    lastTime = 0,
    slow = 0;
  const STILL = 32;
  /** Start the picture over, when something better to draw it with is in. */
  function refresh() {
    lastKey = "";
    probe.stale = true;
  }
  // Set `draw.watch` to a function to time each stage.
  const mark = (stage) => draw.watch?.(stage);
  resize();
  addEventListener("resize", () => (stale = true));
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    window.restart ? restart() : location.reload();
  });
  const LOW = [-1.94, 3.16, 8.26, 13.36, 18.46];

  function draw(v, time) {
    const dt = Math.min(0.1, Math.max(0, time - lastTime));
    lastTime = time;
    frames++;
    if (stale) resize();
    chores.shift()?.();
    const { x, y, z, yaw, pitch, ortho } = v;
    const c = Math.cos(yaw),
      s = Math.sin(yaw),
      a = Math.sin(pitch),
      b = Math.cos(pitch);
    const aspect = width / height,
      zoom = ortho ? 1 : v.zoom || Math.max(1.28, aspect * 0.68) / options.view;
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
    // Without a player to look for, the last height still serves what fades.
    hero = v.hero || [...(v.seen || hero).slice(0, 3), 0];
    seen = v.seen ? [...v.seen.slice(0, 3), 100 + v.seen[3]] : null;
    [lookX, lookY] = [s, c];
    const cutting = cutaway(v, dt, cam);
    const key =
      [x, y, z, yaw, pitch, ortho, v.zoom].map((k) => (+k || 0).toFixed(4)).join() +
      (cutting ? frames : "");
    const moved = key !== lastKey;
    settled = moved ? 0 : settled + 1;
    // Something was hit or still falls: the picture is taken up again.
    if (damage?.stirred()) settled = Math.min(settled, 1);
    lastKey = key;
    const focus = ortho ? [x, y, z] : cam.eye;

    // Reflections of the surroundings follow the point of interest.
    const want = ortho
      ? [x, y, Math.min(z + 2.2 + ortho * 0.12, 24)]
      : [x, y, z + 0.4];
    if (
      probe.face > 5 &&
      !probe.mix &&
      (!probe.at ||
        probe.stale ||
        Math.hypot(...want.map((k, i) => k - probe.at[i])) >
          (ortho ? 1.5 + ortho * 0.2 : 1.4))
    ) {
      probe.next = want;
      probe.face = 0;
      probe.stale = false;
    }
    if (probe.face < 6) {
      const first = !probe.at;
      do probeFace(probe.face++, time);
      while (first && probe.face < 6);
      if (probe.face > 5) {
        finishProbe(first);
        if (settled > 0) settled = 1;
      }
    }
    if (probe.mix) {
      mixProbe();
      if (settled > 1) settled = 1;
    }

    castShades(cam, dt, time);
    mark("probe");

    // The still city. Once the camera rests, a few dozen jittered frames are
    // averaged and then the picture is simply kept.
    const polished = ortho
      ? LOW.reduce((p, q) => (Math.abs(q - z) < Math.abs(p - z) ? q : p))
      : v.floor;
    const wet = options.reflections && (!ortho || ortho < 26);
    cam.matrix = clear;
    const turns = settled < 1 && dt < 0.02;
    if (moved) movedAt = frames;
    if (lookForWater(cam) ? settled <= 1 || images.water.at < movedAt : basin.inView && moved && time - images.water.time > 0.04)
      mirror("water", WATER, cam, time, turns && frames & 1);
    if (settled <= STILL) {
      if (settled <= 1 && wet && polished !== undefined) mirror("floor", polished, cam, time, turns && !(frames & 1));
      mark("mirrors");
      const jx = (halton((frames % 32) + 1, 2) - 0.5) / width,
        jy = (halton((frames % 32) + 1, 3) - 0.5) / height;
      const scene = targets.scene;
      cam.matrix = lens(cam.eye, cam.right, cam.up, cam.ahead, cam.ortho, cam.kx, cam.ky, jx * 2, jy * 2);
      into(scene);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      setView(cam, width, height, frames, time, focus, -99, seen || hero);
      const list = visible(cam, height, { view: true, coarse: options.detail });
      if (!ortho) list.ids[list.n++] = LID;
      // As long as nothing has moved each point finds its own place again, to the last bit.
      const own = images.floor.at === frames || settled ? cam.matrix : images.floor.matrix;
      drawCity(list, false, wet ? own : null, wet ? polished : -99);
      mark("city");
      const from = targets[flip ? "historyA" : "historyB"],
        to = targets[flip ? "historyB" : "historyA"];
      flip ^= 1;
      cam.matrix = clear;
      setView(cam, width, height, frames, time, focus, -99, seen || hero);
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
        !lastMatrix ? 1 : settled < 2 ? 0.12 : -1 / (settled + 7),
      );
      screen();
      targets.settled = to;
    }
    cam.matrix = clear;
    setView(cam, width, height, frames, time, focus, -99, seen || hero);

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
      const own = options.shadows ? slots.findIndex((s) => s.side > 5 && s.lamp?.temper === i) : -1;
      data.set([lx, ly, lz, reach, r * k, g * k, b * k, -1, own + 1, own < 0 ? 0 : slots[own].k, 0], i * 11);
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
    const torch = v.figure?.torch;
    glowing.set(torch || [0, 0, -90], (LIVE + district.beacons.length) * bulbs.size);
    glowing[(LIVE + district.beacons.length) * bulbs.size + 7] = torch ? v.figure.flame[0] * 1.6 : 0;
    data.set(
      torch ? [...torch, 7, ...v.figure.flame, -1, 0, 0, 0] : [0, 0, -90, 0.01, 0, 0, 0, -1, 0, 0, 0],
      (LIVE + 6) * 11,
    );
    // Brief lights are strong: they last for two or three pictures.
    const { glow, spark } = v.figure?.arms || {};
    [glow && [...glow.at, 9, ...glow.hue.map((h) => h * 9)], spark && [...spark.at, 3, 1.5, 0.8, 0.35]].forEach((l, i) =>
      data.set([...(l || [0, 0, -90, 0.01, 0, 0, 0]), -1, 0, 0, 0], (LIVE + 7 + i) * 11));
    upload(lamps);
    upload(bulbs);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK); // the far sides of the box, also from within
    let u = programs.lamp();
    unit = 0;
    bind(u.shades, shades, ARRAY);
    bind(u.depths, scene.depths);
    bind(u.paints, scene.textures[1]);
    bind(u.normals, scene.textures[2]);
    gl.bindVertexArray(lamps.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 14, lampCount);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);

    u = programs.solid();
    surfaceInputs(u, null, -99);
    gl.bindVertexArray(city);
    if (!v.hideTram) {
      gl.uniform4f(u.motion, train - Math.PI / 6 || 1e-7, 0, 1, 0);
      submitParts(tram, ortho > 40 ? 2 : ortho > 14 ? 1 : 0);
    }
    lifts.forEach((list, i) => {
      if (list.some((b) => b.hidden)) return;
      gl.uniform4f(u.motion, 0, v.lifts?.[i] ?? 0, 1, 0);
      submitParts(list, 0);
    });
    gl.uniform4f(u.motion, 0, 0, 1, 0);
    tubes.forEach((t, i) => {
      if (tubeHouse[i]?.gone > 0.5) return;
      gl.uniform1f(u.power, 0.03 + (tubeOwner[i] < 0 ? 1 : temper(tubeOwner[i], time)));
      submitParts([t], 0);
    });
    gl.uniform1f(u.power, 1);
    gl.uniform4f(u.motion, 0, 0, 0, 0);
    damage?.moving();
    if (rig && v.figure) drawWalker(v.figure, frame, scene, dt, time, cam);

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
    if (basin.inView) {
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
      gl.uniformMatrix4fv(u.mirrored, false, images.water.matrix);
      bind(u.bed, targets.settled.textures[0]);
      bind(u.depths, scene.depths);
      bind(u.around, probe.color, CUBE);
      bind(u.maps, maps, ARRAY);
      bind(u.fluence, fluence, VOLUME);
      gl.bindVertexArray(pools.vao);
      const query = basin.queries.pop();
      if (query) gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE, query);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 1);
      if (query) {
        gl.endQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE);
        basin.asked.push(query);
      }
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
    damage?.air(ripples);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);

    mark("water");

    // ---------------------------------------------- air
    gl.bindVertexArray(blank);
    if (options.fog) stir(v.figure, dt, time);
    const air = targets[airFlip ? "airA" : "airB"],
      was = targets[airFlip ? "airB" : "airA"];
    airFlip ^= 1;
    into(air);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    u = programs.air();
    unit = 0;
    bind(u.depths, frame.depths);
    bind(u.history, was.textures[0]);
    bind(u.noises, noises, VOLUME);
    bind(u.fluence, fluence, VOLUME);
    gl.uniformMatrix4fv(u.last, false, new Float32Array(lastMatrix || clear));
    gl.uniform1f(u.blend, !airReady ? 1 : damage?.clears() ? 0.45 : moved ? 0.16 : 0.07);
    bind(u.wake, wake.maps[wake.now]);
    gl.uniform4f(u.stirrer, wake.x, wake.y, wake.z, wake.on);
    bind(u.shades, shades, ARRAY);
    gl.uniform4fv(u.lampAt, beamsAt);
    gl.uniform3fv(u.lampHue, beamsHue);
    gl.uniform1f(u.shafts, options.shafts ? 0.036 : 0);
    gl.uniform1i(u.steps, options.shafts > 1 ? 7 : 4);
    const f = v.figure,
      here = [f?.x ?? 0, f?.y ?? 0, f?.z ?? 0, f && !f.ghost ? 1 : 0];
    gl.uniform4fv(u.body, here);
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
    if (options.fog) screen();
    airReady = !!options.fog;
    lastMatrix = clear;
    mark("air");
    into(targets.hdr);
    u = programs.mix();
    unit = 0;
    bind(u.source, frame.textures[0]);
    bind(u.air, air.textures[0]);
    bind(u.depths, frame.depths);
    bind(u.still, scene.depths);
    gl.uniform4fv(u.body, here);
    gl.uniform1f(u.feather, options.soft ? 1 : 0);
    screen();

    if (options.fog && !ortho) {
      const n = shining(cam, time);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      u = programs.halo();
      unit = 0;
      bind(u.depths, frame.depths);
      bind(u.noises, noises, VOLUME);
      gl.uniform1f(u.strength, 0.0036);
      gl.bindVertexArray(halos.vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
      gl.disable(gl.BLEND);
      gl.bindVertexArray(blank);
    }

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
    if (options.flare) {
      u = programs.streak();
      for (const [to, from, stride, least] of [["streakA", "glow2", 1, 0.9], ["streakB", "streakA", 6, 0]]) {
        into(targets[to]);
        unit = 0;
        bind(u.source, targets[from].textures[0]);
        gl.uniform1f(u.stride, stride / targets[from].w);
        gl.uniform1f(u.least, least);
        screen();
      }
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
    gl.uniform1f(u.exposure, (ortho ? 1.25 + Math.min(1.5, ortho / 45) : 1) * options.light);
    gl.uniform1f(u.glowing, options.bloom);
    bind(u.streaks, targets.streakB.textures[0]);
    gl.uniform1f(u.flare, options.flare);
    gl.uniform1f(u.noir, options.noir);
    screen();
    into(null);
    u = programs.finish();
    unit = 0;
    bind(u.source, targets.ldr.textures[0]);
    gl.uniform2f(u.texel, 1 / width, 1 / height);
    gl.uniform1f(u.seed, (frames % 61) * 1.7);
    gl.uniform1f(u.grit, options.grain);
    gl.uniform1f(u.sharp, quality < 0.99 ? 0.6 * (1 - quality) + 0.1 : 0);
    screen();
    if (options.skeleton && rig && v.figure) {
      // Her own bones, or those the clips move and hers follow.
      const own = options.skeleton === "body" && sable?.view.body, which = own ? "body" : "clips";
      if (!bones[which]) {
        bones[which] = createSkeleton(gl, program, own
          ? { joints: own.plan.joints, parents: own.plan.par, spot: (i) => own.frame(own.plan.joints[i]).at }
          : { joints: Object.keys(rig.id), parents: rig.parents, spot: rig.spot });
        pending.splice(0).forEach((f) => f());
      }
      bones[which](clear, v.figure, canvas.width, canvas.height);
    }
    mark("lens");
  }
  draw.route = (strip) => {
    route.n = strip ? strip.length / 5 : 0;
    if (!strip) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, route.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, strip, gl.STATIC_DRAW);
  };
  /** Lower the resolution when frames run late. A size that proved too much is
   * not tried again for a while, so the picture never hunts up and down. */
  let ceiling = quality,
    late = 0,
    early = 0,
    rested = 0;
  draw.pace = (ms, budget = 16.7) => {
    if (ms > 250 || document.hidden) return;
    slow = slow * 0.95 + ms * 0.05;
    if (sitting) {
      // Only when it can hardly be moved any more.
      late = slow > 45 ? late + 1 : 0;
      if (late > 40 && sitting.share > 0.6) {
        sitting.share *= 0.85;
        late = 0;
        stale = true;
      }
      return;
    }
    if (frames < 120 || options.resolution) return;
    late = slow > budget * 1.5 ? late + 1 : 0;
    early = slow < budget * 1.05 ? early + 1 : 0;
    if (++rested > 7200) ceiling = lean ? 0.75 : 1;
    let to = quality;
    if (late > 40 && quality > 0.5) {
      ceiling = Math.min(ceiling, quality * 0.95);
      to = Math.max(0.5, quality * 0.85);
    } else if (early > 400 && quality < ceiling) to = Math.min(ceiling, quality * 1.12);
    if (Math.abs(to - quality) < 0.02) return;
    quality = to;
    late = early = rested = 0;
    stale = true;
  };
  /** Remember the resolution. Call the result to have it back. */
  draw.keep = () => {
    const kept = [quality, ceiling];
    return () => {
      if (sitting || options.resolution || quality === kept[0]) return;
      [quality, ceiling] = kept;
      late = early = rested = 0;
      slow = 16.7;
      stale = true;
    };
  };
  /** The character screen: she stands close, so everything is drawn in full. */
  draw.portrait = (on) => {
    if (on === !!sitting) return;
    if (on) sitting = { quality, share: 1 };
    else {
      quality = options.resolution || sitting.quality;
      sitting = null;
    }
    late = early = 0;
    slow = 16.7;
    stale = true;
    if (!small) sable?.detail(on || beside ? "full" : "street").catch((e) => console.warn("Not in full:", e));
  };
  /** The free camera is so close to her that all of it can be seen. */
  let beside = false;
  draw.beside = (on) => {
    if (on === beside) return;
    beside = on;
    if (!small && !sitting) sable?.detail(on ? "full" : "street").catch((e) => console.warn("Not in full:", e));
  };
  /** Make ready what she needs close up: some seconds of work with short waits in it. */
  draw.programs = () => herself.then(() => !small && sable?.programs()).catch((e) => console.warn("Not in full:", e));
  /** She is drawn as from close by, and the coat over the surroundings is laid, so thin that nothing of it is seen. */
  draw.rehearse = (on) => {
    if (!small) sable?.rehearse(on);
    if (!on) return;
    const was = probe.mix;
    probe.mix = Infinity;
    mixProbe();
    probe.mix = was;
  };
  draw.prepare = () => !small && sable?.prepare().catch((e) => console.warn("Not in full:", e)).then(() => (draw.prepared = true));
  draw.set = (changes) => {
    Object.assign(options, changes);
    if (sitting) sitting.quality = options.resolution || sitting.quality;
    const to = sitting ? quality : options.resolution || quality;
    if (to !== quality || "fog" in changes || "reflections" in changes) stale = true;
    quality = to;
    refresh();
  };
  // What damage.js works with: the faces of the city, its light, and places in the picture.
  let damage = null;
  draw.damage = (d) => (damage = d);
  draw.city = {
    data: mesh.data, sheet: faceSheet, index: city, count, units: district.units, batches, solid, cell: CELL, grid: [GX, GX, GZ], ranges: mesh.ranges,
    slots, shades, burners, held, fluence, probe, maps, atlas, props, metal, block, options, hero: () => hero, cellOf,
    get lightmap() { return lightmap; }, get heading() { return heading; }, get depths() { return targets.scene.depths; }, apart, get scene() { return targets.scene; }, get size() { return [width, height]; }, get quality() { return quality; },
    /** Everything a lit surface asks for. Units from 6 to 11 are free after it. */
    inputs(u, mirror, polished) { surfaceInputs(u, mirror, polished, true); }, sharpAt, sharpHue, nowhere,
    shadeSide, trust, develop, refresh, lampGrid, lights: district.lights, small, fine: () => !!heading.fine,
    strung, strungFrom: loose.length, bulbs: bulbs.data, bulbWide: bulbs.size, airy, airyRow: AIRY,
    /** The light of the bake as it was. */
    async again() {
      const img = await load(district.lighting);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(TEX, lightmap);
      gl.texSubImage2D(TEX, 0, 0, 0, gl.RGB, gl.UNSIGNED_BYTE, img);
      img.close();
      if (district.heading) await fine?.();
      refresh();
    },
  };
  draw.rig = rig;
  /** Settles when Sable is in the picture, or will not be. */
  draw.herself = herself;
  draw.sable = () => sable;
  /** Degrees round her, and how much she has run. Her skin shows both. */
  draw.weather = (o) => sable?.weather(Object.assign(sky, o));
  draw.steam = district.steam;
  draw.gl = gl;
  draw.clearance = clearance;
  draw.filled = filled;
  draw.houses = houses;
  /** The decks and storeys, each with how far it has lifted away. */
  draw.blocks = still.filter((b) => b.kind);
  /** Call once the first picture is up. Settles when every detail is in. */
  draw.enrich = enrich;
  /** One piece of that work. Each picture does one by itself. Behind the title there are none. */
  draw.chore = () => {
    if (!chores.length) return false;
    chores.shift()();
    return true;
  };
  draw.wall = wall;
  /** Settles when the graphics card has really finished what it was given. */
  draw.finished = () =>
    new Promise((ok) => {
      const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const ask = () => {
        if (gl.isContextLost() || gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.SIGNALED) ok();
        else setTimeout(ask, 8);
      };
      setTimeout(ask, 0);
    });
  draw.temper = temper;
  draw.info = () => ({ width, height, quality, settled, count, slow });
  return draw;
}

/** Leaves out every call that would set what is set already. That is a third of
 * all calls of a picture, and each has to be packed, sent and unpacked again.
 * A uniform keeps its value in its program, so its location remembers the last one. */
/** Draws one triangle that nobody sees into four pictures, as soon as the program is built, so that the driver builds
 * it for them too. Nothing is changed for whoever draws next. */
async function touch(gl, p) {
  const quick = gl.getExtension("KHR_parallel_shader_compile"), INTS = [gl.INT, gl.INT_VEC2, gl.INT_VEC3, gl.INT_VEC4], COUNTS = [gl.UNSIGNED_INT, gl.UNSIGNED_INT_VEC2, gl.UNSIGNED_INT_VEC3, gl.UNSIGNED_INT_VEC4];
  while (quick && !gl.isContextLost() && !gl.getProgramParameter(p, quick.COMPLETION_STATUS_KHR)) await new Promise((ok) => setTimeout(ok, 20));
  // After the title it would stop the game: then it waits for its own first picture.
  if (gl.isContextLost() || (typeof front !== "undefined" && front.there) || !gl.getProgramParameter(p, gl.LINK_STATUS)) return;
  const was = [gl.CURRENT_PROGRAM, gl.VERTEX_ARRAY_BINDING, gl.DRAW_FRAMEBUFFER_BINDING, gl.READ_FRAMEBUFFER_BINDING, gl.RENDERBUFFER_BINDING, gl.UNIFORM_BUFFER_BINDING].map((k) => gl.getParameter(k));
  const undo = [], spare = gl.createBuffer(), blank = gl.createVertexArray(), into = gl.createFramebuffer(), kinds = new Map();
  gl.useProgram(p);
  gl.bindVertexArray(blank);
  // Samplers of two kinds may not share a unit, and a picture of another kind may not hang there.
  const unit = gl.getParameter(gl.ACTIVE_TEXTURE), HANG = [[gl.TEXTURE_2D, gl.TEXTURE_BINDING_2D], [gl.TEXTURE_2D_ARRAY, gl.TEXTURE_BINDING_2D_ARRAY], [gl.TEXTURE_3D, gl.TEXTURE_BINDING_3D], [gl.TEXTURE_CUBE_MAP, gl.TEXTURE_BINDING_CUBE_MAP]];
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
    const { type, name, size } = gl.getActiveUniform(p, i);
    if (!((type >= 0x8b5e && type <= 0x8b62) || (type >= 0x8dc1 && type <= 0x8dd7))) continue;
    const at = gl.getUniformLocation(p, name), had = size > 1 ? null : gl.getUniform(p, at);
    if (!kinds.has(type)) {
      const k = kinds.size;
      kinds.set(type, k);
      gl.activeTexture(gl.TEXTURE0 + k);
      const held = gl.getParameter(gl.SAMPLER_BINDING);
      if (held) gl.bindSampler(k, null), undo.push(() => gl.bindSampler(k, held));
      for (const [target, ask] of HANG) {
        const t = gl.getParameter(ask);
        if (t) gl.bindTexture(target, null), undo.push(() => (gl.activeTexture(gl.TEXTURE0 + k), gl.bindTexture(target, t)));
      }
    }
    gl.uniform1iv(at, new Int32Array(size).fill(kinds.get(type)));
    undo.push(() => gl.uniform1iv(at, had === null ? new Int32Array(size) : [had]));
  }
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORM_BLOCKS); i++) {
    const at = gl.getActiveUniformBlockParameter(p, i, gl.UNIFORM_BLOCK_BINDING);
    if (gl.getIndexedParameter(gl.UNIFORM_BUFFER_BINDING, at)) continue;
    gl.bindBuffer(gl.UNIFORM_BUFFER, spare);
    gl.bufferData(gl.UNIFORM_BUFFER, 4096, gl.STATIC_DRAW);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, at, spare);
    undo.push(() => gl.bindBufferBase(gl.UNIFORM_BUFFER, at, null));
  }
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); i++) {
    const { type, name } = gl.getActiveAttrib(p, i), at = gl.getAttribLocation(p, name);
    if (at < 0) continue;
    if (INTS.includes(type)) gl.vertexAttribI4i(at, 0, 0, 0, 0);
    else if (COUNTS.includes(type)) gl.vertexAttribI4ui(at, 0, 0, 0, 0);
    else continue;
    undo.push(() => gl.vertexAttrib4f(at, 0, 0, 0, 1));
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, into);
  const paints = [0, 1, 2, 3].map((i) => {
    const r = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, r);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, 4, 4);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.RENDERBUFFER, r);
    return r;
  });
  gl.drawBuffers(paints.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  for (const f of undo) f();
  gl.activeTexture(unit);
  gl.useProgram(was[0]);
  gl.bindVertexArray(was[1]);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, was[2]);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, was[3]);
  gl.bindRenderbuffer(gl.RENDERBUFFER, was[4]);
  gl.bindBuffer(gl.UNIFORM_BUFFER, was[5]);
  for (const r of paints) gl.deleteRenderbuffer(r);
  gl.deleteFramebuffer(into);
  gl.deleteVertexArray(blank);
  gl.deleteBuffer(spare);
  gl.flush();
}
function thrifty(gl) {
  if (gl.thrifty) return;
  gl.thrifty = true;
  const real = (name) => gl[name].bind(gl);
  for (const kind of ["1f", "1i", "2f", "3f", "4f"]) {
    const set = real("uniform" + kind);
    gl["uniform" + kind] = (at, a, b, c, d) => {
      if (!at || (at.a === a && at.b === b && at.c === c && at.d === d)) return;
      at.a = a; at.b = b; at.c = c; at.d = d;
      at.list = null;
      set(at, a, b, c, d);
    };
  }
  for (const kind of ["1fv", "2fv", "3fv", "4fv"]) {
    const set = real("uniform" + kind);
    gl["uniform" + kind] = (at, list, from, many) => {
      if (!at) return;
      if (from !== undefined) return (at.list = null), set(at, list, from, many);
      const n = list.length, old = at.list;
      if (old?.length === n) {
        let i = 0;
        while (i < n && old[i] === list[i]) i++;
        if (i === n) return;
        for (; i < n; i++) old[i] = list[i];
      } else at.list = Array.from(list);
      at.a = undefined;
      set(at, list);
    };
  }
  // What is bound, for each unit. Something deleted is never bound again, so it cannot be mistaken for what is there.
  const activate = real("activeTexture"), hang = real("bindTexture"), hung = {}, sampler = real("bindSampler"), samplers = [];
  let unit = gl.getParameter(gl.ACTIVE_TEXTURE);
  gl.activeTexture = (u) => void (u !== unit && activate((unit = u)));
  gl.bindTexture = (kind, t) => {
    const here = (hung[unit] ??= {});
    if (here[kind] !== t) hang(kind, (here[kind] = t));
  };
  gl.bindSampler = (u, s) => void (samplers[u] !== s && sampler(u, (samplers[u] = s)));
  const array = real("bindVertexArray"), buffer = real("bindBuffer"), frame = real("bindFramebuffer");
  let vao, corners, read, write;
  gl.bindVertexArray = (v) => void (v !== vao && array((vao = v)));
  gl.bindBuffer = (kind, b) => {
    if (kind === gl.ARRAY_BUFFER) {
      if (b === corners) return;
      corners = b;
    }
    buffer(kind, b);
  };
  gl.bindFramebuffer = (kind, f) => {
    const [r, w] = [kind !== gl.DRAW_FRAMEBUFFER, kind !== gl.READ_FRAMEBUFFER];
    if ((!r || read === f) && (!w || write === f)) return;
    if (r) read = f;
    if (w) write = f;
    frame(kind, f);
  };
  const on = new Map();
  for (const [name, to] of [["enable", true], ["disable", false]]) {
    const turn = real(name);
    gl[name] = (k) => void (on.get(k) !== to && (on.set(k, to), turn(k)));
  }
  for (const name of ["depthMask", "depthFunc", "cullFace"]) {
    const set = real(name);
    let now;
    gl[name] = (v) => void (v !== now && set((now = v)));
  }
}
