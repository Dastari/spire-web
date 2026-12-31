// Lowtown. The render loop only publishes positions and transition flags.
// Audio runs on its own clock, including the envelopes on individual impacts.
function createSound() {
  const levels = { music: 0.65, effects: 0.8, muted: false };
  let ctx, master, score, effects, scene, noise, timer, loading = false;
  let state, lastOpen, doorChange = 0, lastSecond = -1, tick = false, strikes = 0;
  let nextStrike = 0, nextDrip = 0, nextCall = 18, nextJoint = 0, nextSpark = 0;
  let tramX, tramY, tramSpeed = 0, angle, brake = false, lastSpeed = 0;
  let x = 0, y = 0, z = 0, rightX = 1, rightY = 0, spread = 1;
  const lifts = new Float64Array(4).fill(NaN), moving = new Uint8Array(4);
  const liftEdge = new Int8Array(4), neon = [], vents = [], clocks = [], falls = [];
  const clamp = v => Math.max(0, Math.min(1, v));
  const random = Math.random;
  const voices = Object.create(null);

  function gain(output, volume) {
    const g = ctx.createGain();
    g.gain.value = volume;
    g.connect(output);
    return g;
  }

  function ease(param, value, lag = 0.045) {
    param.setTargetAtTime(value, ctx.currentTime, lag);
  }

  function set(options) {
    for (const key of ["music", "effects"])
      if (Number.isFinite(options[key])) levels[key] = clamp(options[key]);
    if (typeof options.muted === "boolean") levels.muted = options.muted;
    if (!master) return;
    ease(master.gain, levels.muted || document.hidden ? 0 : 1, 0.012);
    ease(score.gain, levels.music);
    ease(effects.gain, levels.effects);
    loadScore();
  }

  async function loadScore() {
    if (loading || !score || !levels.music || levels.muted || document.hidden) return;
    loading = true;
    try {
      const embedded = window.district?.score;
      const url = embedded ? "data:audio/mpeg;base64," + embedded : "data/register.mp3";
      const response = await fetch(url);
      if (!response.ok) throw Error();
      const music = ctx.createBufferSource();
      music.buffer = await ctx.decodeAudioData(await response.arrayBuffer());
      music.loop = true;
      music.connect(score);
      music.start();
    } catch {
      loading = false; // A later gesture can retry offline or interrupted loads.
    }
  }

  function visibility() {
    if (!master) return;
    clearInterval(timer);
    master.gain.cancelScheduledValues(ctx.currentTime);
    if (document.hidden) {
      master.gain.value = 0;
      ctx.suspend().catch(() => {});
    } else {
      ctx.resume().catch(() => {});
      timer = setInterval(pulse, 50);
      set(levels);
    }
  }

  function source(output, type, hz, loop) {
    if (type === "noise") {
      const b = ctx.createBufferSource(), filter = ctx.createBiquadFilter();
      b.loop = loop;
      b.buffer = noise;
      filter.type = "bandpass";
      filter.frequency.value = hz;
      filter.Q.value = 0.82;
      b.connect(filter).connect(output);
      return b;
    }
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = hz;
    osc.connect(output);
    return osc;
  }

  // World (east, north, up) maps to Web Audio (east, up, south).
  // The distance law is applied once, at the source, including height.
  const sources = new Map(), tails = [], taps = [];
  let cursor = 0, nextDetail = 4, nextDistant = 41, nextLap = 0;
  let alley = 0, high = 0, water = 0, cover = 0;
  const square = n => n * n;

  function setPoint(node, a, b, c, smooth) {
    if (!node.positionX) return node.setPosition(a, c, -b);
    if (smooth) {
      ease(node.positionX, a); ease(node.positionY, c); ease(node.positionZ, -b);
    } else {
      node.positionX.value = a; node.positionY.value = c; node.positionZ.value = -b;
    }
  }

  function locate(v, fresh) {
    const dx = v.x - x, dy = v.y - y;
    if (state.overhead) {
      const side = (dx * rightX + dy * rightY) * spread;
      const front = 3 + 0.5 * Math.hypot(dx, dy);
      setPoint(v.pan, x + side * rightX - front * rightY,
        y + side * rightY + front * rightX, z, !fresh);
    } else setPoint(v.pan, v.x, v.y, v.z, !fresh);
    const binaural = !state.overhead && v.important;
    const model = binaural ? "HRTF" : "equalpower";
    if (v.pan.panningModel !== model) v.pan.panningModel = model;
  }

  // A group of partials, transients and running noise shares a single
  // acoustic path. Retire it once the last scheduled sound has decayed.
  function point(id, px, py, pz, important = false) {
    let v = sources.get(id);
    if (!v) {
      const pan = ctx.createPanner(), filter = ctx.createBiquadFilter();
      pan.rolloffFactor = 0;
      pan.connect(scene);
      filter.frequency.value = 12000;
      filter.Q.value = -3;
      filter.connect(pan);
      v = { pan, filter, input: gain(filter, 1), until: 0, fresh: true };
      sources.set(id, v);
    }
    v.x = px; v.y = py; v.z = pz; v.important = important;
    v.until = Math.max(v.until, ctx.currentTime + 0.32);
    return v;
  }

  function spatialise(t) {
    const listener = ctx.listener;
    setPoint(listener, x, y, z, true);
    if (listener.forwardX) {
      listener.forwardX.value = -rightY;
      listener.forwardZ.value = -rightX;
    } else listener.setOrientation(-rightY, 0, -rightX, 0, 1, 0);
    let i = 0;
    const n = sources.size;
    // Round robin even when a source spends several seconds behind a wall.
    for (const [id, v] of sources) {
      const check = (i++ + n - cursor % n) % n < 6;
      if (v.volume && t - v.last > 0.11) {
        ease(v.volume.gain, 0, 0.056);
        v.last = NaN; // send just one release until the next running() call
      }
      if (t > v.until) {
        if (v.loop) v.loop.stop();
        v.pan.disconnect();
        sources.delete(id);
        continue;
      }
      locate(v, v.fresh);
      if (check) {
        let open = 1;
        if (!state.overhead && typeof state.reach === "function") {
          try {
            const r = state.reach(v.x, v.y, v.z);
            if (Number.isFinite(r)) open = clamp(r);
          } catch { /* The traversal grid may still be loading. */ }
        }
        const cutoff = state.overhead ? 3700 : 510 + 12500 * square(open);
        const volume = state.overhead ? 0.62 : 0.12 + 0.88 * open;
        if (v.fresh) {
          v.filter.frequency.value = cutoff;
          v.input.gain.value = volume;
        } else {
          ease(v.filter.frequency, cutoff, 0.12);
          ease(v.input.gain, volume, 0.12);
        }
      }
      v.fresh = false;
    }
    cursor = n ? (cursor + 6) % n : 0;
  }

  // Seamless, band-limited noise. Warm the two one-pole filters with the
  // same samples that lead into the join. Several sources share each buffer.
  const bands = {};
  function texture(lo, hi) {
    const sr = 16000, b = ctx.createBuffer(1, sr * 5, sr), a = b.getChannelData(0);
    const l = 1 - Math.exp(-2 * Math.PI * lo / sr), h = 1 - Math.exp(-2 * Math.PI * hi / sr);
    for (let i = 0; i < a.length; i++) a[i] = random() * 2 - 1;
    let low = 0, top = 0, power = 0;
    for (let i = -sr; i < a.length; i++) {
      const sample = a[i < 0 ? i + a.length : i];
      low += l * (sample - low);
      top += h * (sample - top);
      if (i >= 0) { a[i] = top - low; power += square(a[i]); }
    }
    const scale = 0.19 / Math.sqrt(power / a.length);
    for (let i = 0; i < a.length; i++) a[i] *= scale;
    // Centre the wrap on a shared sample, with a short cosine taper.
    const join = (a[0] + a[a.length - 1]) / 2;
    for (let i = 0; i < 12; i++) {
      const weight = 0.5 + 0.5 * Math.cos(Math.PI * i / 12);
      for (const j of [i, a.length - 1 - i]) a[j] += (join - a[j]) * weight;
    }
    return b;
  }

  function layer(output, kind) {
    const volume = gain(output, 0);
    const loop = typeof kind === "number" ? ctx.createOscillator() : ctx.createBufferSource();
    if (typeof kind === "number") {
      loop.type = "triangle";
      loop.frequency.value = kind;
    } else {
      loop.buffer = bands[kind];
      loop.loop = true;
    }
    loop.connect(volume);
    loop.start(0, random() * 4);
    return { loop, volume };
  }

  function running(v, kind, level, rate = 1) {
    v.last = ctx.currentTime;
    if (!v.loop && level > 0.0005) Object.assign(v, layer(v.input, kind));
    if (!v.loop) return;
    ease(v.volume.gain, level, 0.088);
    if (v.loop.playbackRate) ease(v.loop.playbackRate, rate, 0.15);
    else ease(v.loop.frequency, kind * rate, 0.1);
    if (level > 0.0005) v.until = Math.max(v.until, ctx.currentTime + 0.85);
  }

  function acoustics() {
    bands.heels = Array.from({ length: 5 }, heelSample);
    bands.city = texture(40, 124);
    bands.wind = texture(138, 725);
    bands.water = texture(230, 1540);
    bands.hiss = texture(1500, 4800);
    for (const name of ["city", "wind", "water"]) voices[name] = layer(effects, name);
    for (let i = 0; i < 2; i++) {
      const delay = ctx.createDelay(0.2), pan = ctx.createStereoPanner();
      scene.connect(delay).connect(pan);
      taps.push({ delay, pan, level: gain(effects, 0) });
      pan.connect(taps[i].level);
    }
    // Build one diffuse stereo response per idle period, never on update().
    const audio = ctx;
    function impulse(index) {
      if (audio !== ctx || audio.state === "closed") return;
      const length = index ? 1.85 : 0.68, start = index ? 0.082 : 0.013;
      const ir = audio.createBuffer(2, Math.floor(audio.sampleRate * length), audio.sampleRate);
      for (let channel = 0; channel < 2; channel++) {
        const a = ir.getChannelData(channel);
        let dark = 0, power = 0;
        for (let i = Math.ceil(start * audio.sampleRate); i < a.length; i++) {
          const age = i / audio.sampleRate - start;
          dark += (random() * 2 - 1 - dark) * (index ? 0.14 : 0.36);
          a[i] = dark * Math.exp(-6 * age / length) * Math.min(1, age / 0.009);
          power += square(a[i]);
        }
        const scale = 1 / Math.sqrt(power);
        for (let i = 0; i < a.length; i++) a[i] *= scale;
      }
      const convolver = audio.createConvolver();
      convolver.normalize = false;
      convolver.buffer = ir;
      tails[index] = gain(effects, 0);
      scene.connect(convolver).connect(tails[index]);
      if (!index) idle(() => impulse(1));
    }
    function idle(fn) {
      if (window.requestIdleCallback) window.requestIdleCallback(fn, { timeout: 900 });
      else setTimeout(fn, 40);
    }
    idle(() => impulse(0));
  }

  function environment(t, radius, outlet) {
    const space = state.space, walls = space?.walls;
    const roof = space?.roof ?? 24, overhead = state.overhead ? 0.4 : 1;
    let axis = 0, narrow = 48;
    if (walls) for (let i = 0; i < 4; i++) {
      const width = walls[i] + walls[i + 4];
      if (width < narrow) { narrow = width; axis = i; }
    }
    cover = clamp((8 - roof) / 5 + (space?.covered || 0) * 0.42);
    alley = clamp((14 - narrow) / 10) * (1 - 0.54 * cover);
    high = clamp((z - 6) / 22 + (space?.drop || 0) / 15) *
      (1 - 0.88 * cover) * (1 - 0.75 * alley);
    const shore = Math.max(0, 22 - radius, radius - 36);
    water = 1 / (1 + square(shore / 4) + square((z + 2.52) / 4.8));
    const reflect = overhead * (1 - 0.97 * high);
    for (let i = 0; i < 2; i++) {
      const tap = taps[i], dir = axis + i * 4, a = dir * Math.PI / 4;
      const d = Math.max(0.3, walls?.[dir] ?? 24);
      ease(tap.delay.delayTime, (2 * d + 1.4) / 343, 0.17);
      ease(tap.pan.pan, 0.88 * (rightX * Math.sin(a) + rightY * Math.cos(a)), 0.075);
      ease(tap.level.gain, reflect * 0.34 * clamp((15 - d) / 13) / (1 + d / 6), 0.16);
    }
    if (tails[0]) ease(tails[0].gain, reflect * (0.035 + cover * 0.24 + alley * 0.075), 0.36);
    if (tails[1]) ease(tails[1].gain, reflect * (0.115 + alley * 0.19) * (1 - 0.74 * cover), 0.42);
    const gust = 0.52 + 0.29 * Math.sin(t * 0.67) + 0.17 * Math.sin(t * 1.73);
    ease(voices.city.volume.gain, 0.034 + 0.022 * high + 0.006 * Math.sin(t * 0.37), 0.53);
    ease(voices.city.loop.playbackRate, 1 - 0.42 * high, 0.67);
    ease(voices.wind.volume.gain, (0.025 + 0.085 * gust) * high, 0.35);
    if (outlet) water = Math.max(water, distance(outlet[0], outlet[1], outlet[2], 6));
    ease(voices.water.volume.gain, water * (0.056 + 0.016 * Math.sin(t * 1.73)), 0.38);
  }

  function start() {
    try {
      if (master) {
        if (!document.hidden && ctx.state !== "running") visibility();
        else loadScore();
        return;
      }
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      ctx = new Audio();
      const limit = ctx.createWaveShaper(), curve = new Float32Array(4097);
      for (let i = 0; i < curve.length; i++) {
        const v = i / 2048 - 1;
        curve[i] = Math.sign(v) * (Math.abs(v) < 0.52 ? Math.abs(v)
          : 0.52 + 0.26 * Math.tanh((Math.abs(v) - 0.52) / 0.26));
      }
      limit.curve = curve;
      limit.connect(ctx.destination);
      const out = gain(limit, 0);
      score = gain(out, levels.music);
      effects = gain(out, levels.effects);
      scene = gain(effects, 1);
      acoustics();
      noise = ctx.createBuffer(1, ctx.sampleRate * 5, ctx.sampleRate);
      const data = noise.getChannelData(0);
      let seed = 2191;
      for (let i = 0; i < data.length; i++) {
        seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
        data[i] = seed / 2147483648 - 1;
      }
      // Join at zero. Filters run continuously across the source boundary.
      data[0] = data[data.length - 1] = 0;
      const d = window.district || {};
      for (const p of d.lights || [])
        if (p[5] > p[3] * 1.4 || p[3] > p[4] * 2.5 || p[4] > p[3] * 2.5) neon.push(p);
      neon.push(...(d.faulty || []));
      vents.push(...(d.steam || d.plumes || []));
      falls.push(...(d.outfalls || []));
      clocks.push(...(d.clocks || []));
      master = out;
      document.addEventListener("visibilitychange", visibility);
      visibility();
    } catch {
      if (ctx) ctx.close().catch(() => {});
      master = score = null;
    }
  }

  function distance(px, py, pz, radius) {
    return 1 / (1 + ((px - x) ** 2 + (py - y) ** 2 + (pz - z) ** 2) / (radius * radius));
  }

  function nearest(points) {
    let best = 0, point;
    for (const p of points) {
      const v = distance(p[0], p[1], p[2], 1);
      if (v > best) { best = v; point = p; }
    }
    return point;
  }

  function hit(type, hz, level, duration, pan = 0, delay = 0, end = hz, rise = 0.004) {
    if (level < 0.0002) return;
    const t = ctx.currentTime + delay;
    let p = scene;
    if (typeof pan === "object") {
      p = pan.input;
      pan.until = Math.max(pan.until, t + duration + 0.12);
    } else if (pan) {
      p = ctx.createStereoPanner();
      p.pan.value = pan;
      p.connect(scene);
    }
    const g = gain(p, 0), node = source(g, type, hz, false);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + rise);
    g.gain.exponentialRampToValueAtTime(0.00001, t + duration);
    if (type !== "noise") {
      node.frequency.setValueAtTime(hz, t);
      node.frequency.exponentialRampToValueAtTime(end, t + duration);
    }
    node.start(t, random() * 1.5);
    node.stop(t + duration + 0.01);
  }

  function bell(hz, level, pan, decay) {
    hit("sine", hz, level, decay, pan);
    hit("sine", hz * 2.014, level * 0.53, decay * 0.65, pan);
    hit("sine", hz * 2.71, level * 0.36, decay * 0.48, pan);
    hit("sine", hz * 4.17, level * 0.22, decay * 0.26, pan);
  }

  function latch(starting, v, p) {
    hit("noise", 600, 0.28 * v, 0.43, p);
    hit("triangle", starting ? 79 : 136, 0.095 * v, 0.48, p, 0.06, starting ? 179 : 53);
    hit("noise", 1900, 0.18 * v, 0.16, p, 0.17);
  }

  // The small hard heel excites short, inharmonic modes in the shoe and
  // the stone. Reuse each strike for its returns from the two facades.
  function heelStrike(brick, weight, pitch, pan) {
    const t = ctx.currentTime, rate = pitch * (brick ? 1.08 : 1) * (1 + foot * 0.025);
    const walls = state?.space?.walls;
    const reflect = (0.19 + 0.11 * alley + 0.07 * cover) * (1 - 0.86 * high);
    const sample = bands.heels[(random() * 5) | 0];
    for (let i = 0; i < 3; i++) {
      const side = i === 1 ? -1 : 1;
      const d = Math.min(18, walls?.[i === 1 ? 6 : 2] ?? 10);
      const delay = i ? (i === 1 ? 0.044 : 0.134) + d * 2 / 343 : 0;
      const out = ctx.createStereoPanner(), node = ctx.createBufferSource();
      out.pan.value = i ? side * 0.61 : pan;
      out.connect(i ? effects : scene);
      const volume = gain(out, weight * (i ? reflect * (i === 1 ? 1 : 0.48) : 1));
      node.buffer = sample;
      node.playbackRate.value = rate;
      if (i) {
        const wall = ctx.createBiquadFilter();
        wall.type = "lowpass";
        wall.frequency.value = i === 1 ? 3450 : 2240;
        node.connect(wall).connect(volume);
      } else node.connect(volume);
      node.start(t + delay);
    }
  }

  function heelSample() {
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.125), ctx.sampleRate);
    const data = buffer.getChannelData(0), tune = 0.955 + 0.09 * random();
    let low = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / ctx.sampleRate, a = 2 * Math.PI * t * tune;
      const n = random() * 2 - 1;
      low += (n - low) * 0.47;
      data[i] = Math.min(1, t * 2500) * (
        0.31 * low * Math.exp(-295 * t) +
        0.14 * Math.sin(2180 * a) * Math.exp(-245 * t) +
        0.13 * Math.sin(1267 * a) * Math.exp(-171 * t) +
        0.105 * Math.sin(716 * a) * Math.exp(-116 * t) +
        0.084 * Math.sin(286 * a) * Math.exp(-71 * t)
      );
    }
    return buffer;
  }

  let foot = 1;
  function event(name, detail = {}) {
    if (!master || document.hidden || levels.muted || ctx.state === "closed") return;
    const pitch = 0.92 + random() * 0.16;
    switch (name) {
      case "step": {
        const surface = detail.surface, run = clamp(((detail.speed || 0) - 2) / 3);
        const v = (0.7 + run * 0.42) * (state?.walker?.crouch ? 0.48 : 1);
        const metal = surface === "metal" || surface === "iron" || surface === "plate";
        const wood = surface === "timber" || surface === "wood";
        const brick = surface === "brick" || surface === "setts";
        // A heel strike, then the sole coming down. Running shortens the
        // interval. A little asymmetry keeps a long walk from sounding looped.
        foot = -foot;
        const pan = foot * 0.095, toe = 0.074 - run * 0.037 + random() * 0.013;
        const weight = v * (0.92 + random() * 0.12 + foot * 0.04);
        const paving = !wood && !metal;
        if (paving) {
          heelStrike(brick, weight, pitch, pan);
          hit("sine", 146 * pitch, 0.052 * weight, 0.11, pan, 0, 83);
          hit("noise", 1380 * pitch, 0.146 * weight, 0.115, pan, toe, 0, 0.002);
          hit("noise", 580 * pitch, 0.12 * weight, 0.14, pan, toe);
        } else {
          hit("sine", (wood ? 162 : 112) * pitch, 0.13 * weight, 0.18, pan, 0, 51);
          hit("noise", (brick ? 1350 : wood ? 510 : 825) * pitch, 0.36 * weight, 0.16, pan);
          hit("noise", (brick ? 3800 : 2100) * pitch, 0.13 * v, 0.18, pan, toe);
          hit("noise", 470 * pitch, 0.2 * weight, 0.19, pan, toe, 0, 0.014);
        }
        if (metal) {
          // A plate rings briefly under the boot, damped by the sole.
          hit("sine", 319 * pitch, 0.044 * v, 0.31, pan);
          hit("sine", 857 * pitch, 0.023 * v, 0.19, pan);
          hit("noise", 2970, 0.15 * weight, 0.085, pan);
        } else if (wood) {
          hit("triangle", 213 * pitch, 0.038 * v, 0.25, pan, 0.027, 186);
          hit("sine", 372 * pitch, 0.031 * v, 0.13, pan, toe, 331);
        } else if (brick) {
          for (let i = 0; i < 3; i++)
            hit("noise", 1700 + random() * 2600, 0.066 * v, 0.058, pan, toe + random() * 0.071);
        }
        if (detail.wet || surface === "wet") {
          hit("noise", 3270, (paving ? 0.065 : 0.19) * v, 0.32, pan, 0.02, 0, 0.032);
          for (let i = 0; i < 3; i++) {
            const hz = 480 + random() * 540;
            hit("sine", hz, (paving ? 0.005 : 0.012) * v, 0.074, pan, toe + random() * 0.103, hz * 1.8);
          }
        }
        break;
      }
      case "jump": hit("noise", 900, 0.37, 0.32, 0, 0, 0, 0.045); break;
      case "land":
      case "roll":
        hit("sine", 127, 0.24, 0.43, 0, 0, 39);
        hit("noise", 340, 0.68, 0.53);
        if (name === "roll") hit("noise", 1200, 0.29, 0.84, 0, 0.08, 0, 0.17);
        break;
      case "lamp":
        hit("noise", 2800, 0.24, 0.089);
        hit("triangle", detail.on ? 950 : 600, 0.049, 0.083, 0, 0.038, 372);
        break;
      case "lift": latch(detail.start, 0.8, 0); break;
      case "board":
      case "alight": latch(name === "board", 0.7, 0); break;
      case "ui": hit("sine", 705, 0.035, 0.083, 0, 0, 519); break;
    }
  }

  function announcement(p) {
    bell(524, 0.023, p, 1.7);
    hit("sine", 392, 0.026, 1.6, p, 0.49);
    // Filtered bursts in three changing formant bands, without words.
    let time = 1.62;
    for (let i = 0; i < 17; i++) {
      const duration = 0.14 + random() * 0.26, f = 102 + random() * 27;
      for (const h of [4, 7, 12])
        hit("triangle", f * h, 0.005 + 0.005 * random(), duration, p, time, f * h * 0.92, 0.055);
      hit("noise", 1950, 0.02, duration, p, time);
      time += duration * 0.7 + (i % 5 === 4 ? 0.37 : 0);
    }
  }

  function incidental(t) {
    const angle = random() * 2 * Math.PI, dx = Math.sin(angle), dy = Math.cos(angle);
    if (t > nextLap && water > 0.15) {
      const shore = point("lap", x + 3 * dx, y + 3 * dy, -2.5, true);
      hit("noise", 430, water * 0.12, 1.8, shore, 0, 0, 0.31);
      hit("noise", 1840, water * 0.052, 1.1, shore, 0.24, 0, 0.17);
      nextLap = t + 2 + random() * 5;
    }
    if (t > nextDrip && alley + cover + water > 0.24) {
      const p = point("drip", x + 2 * dx, y + 2 * dy, z - 1.4);
      const v = 0.02 * clamp(alley + cover + water);
      hit("sine", 430 + random() * 450, v, 0.14, p, 0, 1480);
      hit("noise", 2470, v * 1.3, 0.19, p, 0.012);
      nextDrip = t + 0.5 + random() ** 2 * 6.2;
    }
    if (t > nextDistant) {
      const horn = water > 0.4 && random() < 0.52;
      const p = point("distant", x + 52 * dx, y + 52 * dy, horn ? -1 : 16);
      if (horn) {
        hit("sine", 91, 0.028, 6, p, 0, 89, 0.72);
        hit("sine", 137, 0.015, 5, p, 0, 135, 0.76);
      } else {
        hit("sine", 306, 0.01, 7, p, 0, 537, 2.1);
        hit("sine", 393, 0.008, 6, p, 2.8, 227, 0.75);
      }
      nextDistant = t + 86 + random() * 125;
    }
    if (t < nextDetail) return;
    nextDetail = t + 6 + random() * 13;
    const choice = random();
    if (high > 0.35) {
      const p = point("gantry", x + 4 * dx, y + 4 * dy, z + 1.7);
      if (choice < 0.4) {
        hit("sine", 543, high * 0.012, 4.6, p, 0, 683, 1.1);
        hit("noise", 915, high * 0.074, 4.5, p, 0, 0, 0.9);
      } else if (choice < 0.65) {
        hit("triangle", 147, high * 0.032, 1.7, p, 0, 86, 0.23);
        hit("noise", 370, high * 0.11, 1.5, p, 0, 0, 0.2);
      } else {
        for (let i = 0; i < 4; i++) {
          const at = i * 0.22 + random() * 0.11;
          hit("noise", 610 + random() * 540, high * 0.068, 0.34, p, at, 0, 0.046);
          if (choice > 0.83) hit("triangle", 282, high * 0.014, 0.25, p, at, 254);
        }
      }
    } else if (water > 0.35) {
      const p = point("chain", x + 5 * dx, y + 5 * dy, -1);
      for (let i = 0; i < 3; i++) {
        const at = i * 0.17 + random() * 0.12;
        hit("sine", 716 + random() * 85, water * 0.014, 0.39, p, at);
        hit("noise", 1780, water * 0.064, 0.16, p, at);
      }
    } else if (alley + cover > 0.3) {
      const r = choice < 0.18 ? 23 : 6;
      const p = point("street", x + dx * r, y + dy * r, z + dy * 2);
      if (choice < 0.18) {
        for (const at of [0, 0.41]) {
          hit("triangle", 247, 0.014, 0.43, p, at, 82, 0.047);
          hit("noise", 567, 0.056, 0.39, p, at, 0, 0.044);
        }
      } else if (choice < 0.45) {
        latch(false, 0.22, p);
        hit("noise", 164, 0.24, 0.47, p, 0.29);
      } else if (choice < 0.7) {
        for (const at of [0, 0.23, 0.8]) {
          hit("sine", 362, 0.018, 0.46, p, at);
          hit("noise", 780, 0.066, 0.18, p, at);
        }
      } else {
        hit("noise", 836, 0.028, 4.9, p, 0, 0, 0.63);
        for (let i = 0; i < 6; i++)
          hit("triangle", 304 + random() * 108, 0.007, 0.76, p, 0.33 * i, 268, 0.13);
      }
    }
  }

  function pulse() {
    if (!state || document.hidden || ctx.state !== "running") return;
    const t = ctx.currentTime, radius = Math.hypot(x - 7.85, y - 11.55);
    const fall = nearest(falls);
    environment(t, radius, fall);
    incidental(t);
    const core = 1 / (1 + square(radius / 15));
    if (core > 0.055)
      running(point("motor", 7.85, 11.55, z), 48, core * 0.074, 1 + 0.008 * Math.sin(t * 0.43));
    const steam = nearest(vents), lamp = nearest(neon), clock = nearest(clocks);
    if (fall && distance(fall[0], fall[1], fall[2], 5) > 0.032) {
      const v = distance(fall[0], fall[1], fall[2], 5);
      running(point("fall", fall[0], fall[1], fall[2], v > 0.16), "hiss", 0.114 * v, 0.68);
    }
    if (steam) {
      const v = distance(steam[0], steam[1], steam[2], 3.3);
      if (v > 0.044) running(point("steam", steam[0], steam[1], steam[2], v > 0.35),
        "hiss", 0.092 * v * (0.64 + 0.36 * Math.sin(t * 1.22 + steam[0])));
    }
    if (lamp) {
      const v = distance(lamp[0], lamp[1], lamp[2], 2.9);
      if (v > 0.052) {
        const p = point("gas", lamp[0], lamp[1], lamp[2]);
        running(p, 100, (0.026 + 0.006 * Math.cos(t * 19)) * v);
        if (t > nextSpark) {
          hit("noise", 3650, 0.073 * v, 0.19, p);
          nextSpark = t + 0.15 + random() ** 2 * 6;
        }
      }
    }
    if (tick && clock) {
      const v = distance(clock[0], clock[1], clock[2], 6);
      if (v > 0.035) hit("noise", lastSecond % 2 ? 1630 : 1170, v * 0.18, 0.115,
        point("tick", clock[0], clock[1], clock[2]));
      tick = false;
    }
    if (strikes && t >= nextStrike) {
      bell(195, 0.091 * distance(7.9, -8.53, 5.9, 39), point("bell", 7.9, -8.53, 5.9, true), 6.5);
      strikes--;
      nextStrike = t + 2.13;
    }
    if (t > nextCall) {
      announcement(point("pa", 7.85, 11.55, 16));
      nextCall = t + 54 + random() * 72;
    }
    const tv = distance(tramX, tramY, 3.4, 13);
    if (tv > 0.036 && (tramSpeed || brake || doorChange)) {
      const tp = point("rail", tramX, tramY, 3.4, true);
      running(tp, "city", 0.18 * tv * tramSpeed, 0.92 + tramSpeed);
      if (tramSpeed > 0.1 && t > nextJoint) {
        hit("noise", 482, tv * 0.22, 0.21, tp);
        hit("noise", 710, tv * 0.13, 0.17, tp, 0.085);
        nextJoint = t + 0.34 / tramSpeed;
      }
      if (brake) {
        hit("sine", 1150, tv * 0.026, 2.1, tp, 0, 708, 0.37);
        hit("noise", 1840, tv * 0.19, 2.4, tp, 0, 0, 0.26);
      }
      if (doorChange) {
        latch(doorChange > 0, tv, tp);
        hit("noise", 2940, tv * 0.17, 0.91, tp, 0.03, 0, 0.08);
        if (doorChange < 0) bell(731, 0.088 * tv, tp, 2.6);
      }
    }
    brake = false;
    doorChange = 0;
    for (let i = 0; i < 4; i++) {
      if (!Number.isFinite(lifts[i])) continue;
      const a = Math.PI / 8 + i * Math.PI / 2;
      const lx = 7.85 + 7.18 * Math.sin(a), ly = 11.55 - 7.18 * Math.cos(a);
      const v = distance(lx, ly, lifts[i] + 1, 6);
      if (v > 0.094 && (moving[i] || liftEdge[i])) {
        const p = point(i, lx, ly, lifts[i] + 1, v > 0.58);
        running(p, 84 + 2 * i, v * moving[i] * 0.046);
        if (liftEdge[i]) latch(liftEdge[i] > 0, v * 0.66, p);
      }
      liftEdge[i] = 0;
    }
    spatialise(t);
  }

  function update(dt, s) {
    if (!master || document.hidden || !s) return;
    state = s;
    x = s.x; y = s.y; z = s.z;
    rightX = Math.cos(s.yaw);
    rightY = -Math.sin(s.yaw);
    spread = s.overhead ? 1 / (1 + (s.ortho || 12) / 28) : 1;
    if (s.tram) {
      const a = s.tram.angle;
      tramX = 7.85 - 47 * Math.sin(a);
      tramY = 11.55 + 47 * Math.cos(a);
      if (lastOpen !== undefined && s.tram.open !== lastOpen) doorChange = s.tram.open ? 1 : -1;
      lastOpen = s.tram.open;
      tramSpeed = !lastOpen && angle !== undefined && dt > 0 ? clamp(Math.abs(a - angle) * 5 / dt) : 0;
      if (lastSpeed >= 0.38 && tramSpeed < 0.38 && !lastOpen) brake = true;
      lastSpeed = tramSpeed;
      angle = a;
    }
    if (s.lifts) for (let i = 0; i < 4; i++) {
      const active = Math.abs(lifts[i] - s.lifts[i]) > 0.00001 ? 1 : 0;
      if (moving[i] !== active) liftEdge[i] = active ? 1 : -1;
      moving[i] = active;
      lifts[i] = s.lifts[i];
    }
    if (s.hands) {
      // Use the smooth minute hand because the second hand springs past its mark.
      const second = Math.floor(s.hands[1] * 3600);
      if (second !== lastSecond && lastSecond >= 0) {
        tick = true;
        if (second === 0) strikes = Math.round(s.hands[0] * 12) || 12;
      }
      lastSecond = second;
    }
  }

  return { start, set, update, event, get levels() { return { ...levels }; } };
}
