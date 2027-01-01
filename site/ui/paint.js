// Puts the interface on the canvas. Every box, letter and picture is one
// instance of the same quad, so a whole page is a single draw call. Letters
// and pictures are drawn once each, at the exact size they are shown, and kept
// in one texture.
const FONT = { family: "Lowtown", weights: [400, 500, 700], fallback: 'Futura, "Century Gothic", sans-serif' };

/** Pixels of the canvas for a pixel of the page: sharp, but never enormous. */
const canvasRatio = () => Math.min(Math.max(1, devicePixelRatio), 2, Math.sqrt(4200000 / (innerWidth * innerHeight)));
function fitCanvas(canvas) {
  const [w, h] = [innerWidth, innerHeight].map((k) => Math.max(2, Math.round(k * canvasRatio())));
  // Changing the size of a canvas blanks it, so only the window does that.
  if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
  return [w, h];
}

// ------------------------------------------------------------------- letters
/** Measures text. Widths are kept in ems, so they hold for every size. */
const type = (() => {
  const ctx = document.createElement("canvas").getContext("2d"),
    AT = 200, // measured large, where nothing is rounded
    fonts = {},
    runs = new Map();
  function font(weight) {
    if (fonts[weight]) return fonts[weight];
    ctx.font = `${weight} ${AT}px ${FONT.family}, ${FONT.fallback}`;
    const f = (fonts[weight] = { name: ctx.font, chars: new Map(), pairs: new Map() });
    f.cap = ctx.measureText("H").actualBoundingBoxAscent / AT;
    f.digit = Math.max(...[..."0123456789"].map((c) => ctx.measureText(c).width)) / AT;
    return f;
  }
  function advance(f, c) {
    let w = f.chars.get(c);
    if (w === undefined) {
      ctx.font = f.name;
      f.chars.set(c, (w = ctx.measureText(c).width / AT));
    }
    return w;
  }
  function kern(f, a, b) {
    const pair = a + b;
    let k = f.pairs.get(pair);
    if (k === undefined) {
      ctx.font = f.name;
      f.pairs.set(pair, (k = ctx.measureText(pair).width / AT - advance(f, a) - advance(f, b)));
    }
    return k;
  }
  return {
    cap: (weight) => font(weight).cap,
    /** The letters of a text, each with its offset and width in ems. */
    run(text, weight, tabular) {
      const key = weight + (tabular ? "#" : ":") + text;
      let r = runs.get(key);
      if (r) return r;
      if (runs.size > 4000) runs.clear();
      const f = font(weight),
        chars = [...text],
        adv = new Float32Array(chars.length),
        nudge = new Float32Array(chars.length);
      chars.forEach((c, i) => {
        adv[i] = advance(f, c);
        if (tabular && c >= "0" && c <= "9") {
          nudge[i] = (f.digit - adv[i]) / 2;
          adv[i] = f.digit;
        } else if (i + 1 < chars.length) adv[i] += kern(f, c, chars[i + 1]);
      });
      r = { chars, adv, nudge, weight };
      runs.set(key, r);
      return r;
    },
    forget() {
      runs.clear();
      for (const k in fonts) delete fonts[k];
    },
    /** Fetch the font. Without it the next best in the list stands in. */
    async load(address = (weight) => `fonts/lowtown-${weight}.woff2`) {
      const face = (w) => new FontFace(FONT.family, `url("${address(w)}")`, { weight: String(w) }).load(),
        later = () => new Promise((ok) => setTimeout(ok, 700)),
        all = await Promise.allSettled(FONT.weights.map((w) => face(w).catch(() => later().then(() => face(w)))));
      for (const { value } of all) if (value) document.fonts.add(value);
      this.forget();
      return all.every((r) => r.value);
    },
  };
})();

// ------------------------------------------------------------------- colours
const paints = new Map();
/** [r, g, b, a], each 0 to 1. Takes a name of the theme or a hex value, with
 * "/50" for half of its opacity. "tone-fill" depends on the tone around it. */
function paintOf(name, tone = "neutral") {
  const key = name.startsWith("tone-") ? tone + name : name;
  let c = paints.get(key);
  if (c) return c;
  const [base, part] = name.split("/"),
    hex = base.startsWith("tone-") ? THEME.tones[tone][base.slice(5)] : THEME.color[base] || base;
  if (!/^#[0-9a-f]{3,8}$/i.test(hex || "")) throw Error("No such colour: " + name);
  const full = hex.length < 6 ? hex.replace(/[0-9a-f]/gi, "$&$&") : hex;
  c = [1, 3, 5, 7].map((i) => (full.length > i ? parseInt(full.slice(i, i + 2), 16) / 255 : 1));
  if (part) c[3] *= part / 100;
  paints.set(key, c);
  return c;
}

// What item pictures are made of: light, middle, dark, and the line around it.
const MATERIALS = {
  bone: ["#fffaf0", "#e6dcc4", "#a4977b", "#4d4433"],
  coal: ["#6b6357", "#393430", "#1d1a18", "#a99e88"],
  brass: ["#ffe9ae", "#d6a344", "#7c5518", "#3a2708"],
  red: ["#f07a62", "#c23c2c", "#701c14", "#360b07"],
  steel: ["#f4f6f4", "#a9b1b1", "#5a6365", "#262c2e"],
  blue: ["#86a9c9", "#43698d", "#223b55", "#101e2d"],
  teal: ["#93d3c0", "#418d7a", "#1f4e43", "#0e2621"],
  leather: ["#c08d5d", "#83562f", "#47290f", "#231206"],
  denim: ["#8d9fb4", "#53677f", "#2c3a4b", "#151d27"],
  glow: ["#fffbe6", "#ffd377", "#e2902f", "#5c3408"],
  seam: ["#17120d"],
};

// ------------------------------------------------------------------- painter
const [BOX, LETTER, IMAGE, SHADOW, ARC, GLOW, PIE, SHEEN] = [0, 1, 2, 3, 4, 5, 6, 7];
const PAINT_VS = `#version 300 es
precision highp float;
layout(location=0) in vec4 rect;
layout(location=1) in vec4 more;
layout(location=2) in vec4 corners;
layout(location=3) in vec4 bounds;
layout(location=4) in vec4 how; // mode, edge or blur, turn, corner of the bounds
layout(location=5) in vec4 one;
layout(location=6) in vec4 two;
layout(location=7) in vec4 three;
layout(location=8) in float angle;
uniform vec2 size;
uniform vec4 shift; // x, y, opacity
flat out vec4 vMore, vCorners, vBounds, vHow, vOne, vTwo, vThree;
flat out vec2 vHalf, vAlong;
out vec2 p, at;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
  vHalf = rect.zw * .5;
  float pad = how.x == 3. ? how.y * 1.6 : how.x == 1. || how.x == 2. ? 0. : 1.;
  p = corner * (vHalf + pad);
  float c = cos(how.z), s = sin(how.z);
  at = rect.xy + vHalf + vec2(p.x * c - p.y * s, p.x * s + p.y * c);
  vAlong = vec2(sin(angle), -cos(angle));
  vMore = more; vCorners = corners; vBounds = bounds; vHow = how; vOne = one; vTwo = two; vThree = three;
  gl_Position = vec4(((at + shift.xy) / size * 2. - 1.) * vec2(1, -1), 0, 1);
}`;
const PAINT_FS = `#version 300 es
precision highp float;
uniform sampler2D atlas;
uniform vec4 shift;
flat in vec4 vMore, vCorners, vBounds, vHow, vOne, vTwo, vThree;
flat in vec2 vHalf, vAlong;
in vec2 p, at;
out vec4 color;
float box(vec2 p, vec2 h, vec4 r) {
  float k = p.x > 0. ? (p.y > 0. ? r.z : r.y) : (p.y > 0. ? r.w : r.x);
  vec2 q = abs(p) - h + k;
  return min(max(q.x, q.y), 0.) + length(max(q, 0.)) - k;
}
vec4 pre(vec4 c) { return vec4(c.rgb * c.a, c.a); }
void main() {
  int mode = int(vHow.x + .5);
  if (mode == 1 || mode == 2) {
    vec4 t = texture(atlas, mix(vMore.xy, vMore.zw, p / vHalf * .5 + .5));
    color = mode == 1 ? pre(vOne) * t.a : t * vOne.a;
  } else if (mode == 3) {
    float d = box(p, vHalf, vCorners) / vHow.y;
    color = pre(vOne) * (d > 1.5 ? 0. : .5 - .5 * tanh(d * 2.2));
  } else if (mode == 4) {
    // A ring: where it starts, how far it goes, how thick it is.
    float r = vHalf.x - vMore.z * .5, a = fract(atan(p.x, -p.y) / 6.2831853 - vMore.x);
    float lit = vMore.y >= 1. ? 1. : clamp(min(a, vMore.y - a) * 6.2831853 * r + .5, 0., 1.);
    color = mix(pre(vTwo), pre(vOne), lit) * clamp(.5 - abs(length(p) - r) + vMore.z * .5, 0., 1.);
  } else {
    float d = box(p, vHalf, vCorners), cover = clamp(.5 - d, 0., 1.), t = 0.;
    vec2 q = p / vHalf * .5 + .5;
    if (mode == 0) t = clamp(dot(p, vAlong) / (dot(abs(vAlong), vHalf) * 2.) + .5, 0., 1.);
    else if (mode == 5) t = clamp(length((q - vMore.xy) / vMore.zw), 0., 1.);
    else if (mode == 6) t = clamp(.5 - (vMore.y - fract(atan(p.x, -p.y) / 6.2831853)) * 6.2831853 * length(p), 0., 1.);
    else { t = 1. - abs(fract(q.x * .5 - vMore.x) * 2. - 1.); t *= t * t; }
    color = mix(pre(vOne), pre(vTwo), t);
    if (vHow.y > 0.) {
      vec4 line = pre(vThree);
      float k = 1. - clamp(.5 - d - vHow.y, 0., 1.);
      color = mix(color, line + color * (1. - line.a), k);
    }
    color *= cover;
  }
  if (vBounds.z > vBounds.x) {
    vec2 h = (vBounds.zw - vBounds.xy) * .5;
    color *= clamp(.5 - box(at - vBounds.xy - h, h, vec4(vHow.w)), 0., 1.);
  }
  color *= shift.z;
}`;

function createPainter(gl) {
  const program = gl.createProgram();
  for (const [kind, source] of [[gl.VERTEX_SHADER, PAINT_VS], [gl.FRAGMENT_SHADER, PAINT_FS]]) {
    const s = gl.createShader(kind);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    gl.attachShader(program, s);
    program.log = () => gl.getShaderInfoLog(s);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error("The interface could not be drawn. " + gl.getProgramInfoLog(program) + program.log());
  const at = Object.fromEntries(["size", "shift", "atlas"].map((k) => [k, gl.getUniformLocation(program, k)]));

  // ------------------------------------------------------------- the texture
  const SIZE = 2048,
    sheet = Object.assign(document.createElement("canvas"), { width: SIZE, height: SIZE }),
    ink = sheet.getContext("2d", { willReadFrequently: true });
  const texture = gl.createTexture();
  let cells = new Map(),
    shelves = [],
    floor = 0,
    fresh = [], // shelves drawn on since the last upload
    full = false,
    round = 0; // counts how often the sheet was started over
  function bindSheet() {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
  }
  bindSheet();
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, SIZE, SIZE);
  for (const [k, v] of [["MIN_FILTER", "LINEAR"], ["MAG_FILTER", "LINEAR"], ["WRAP_S", "CLAMP_TO_EDGE"], ["WRAP_T", "CLAMP_TO_EDGE"]])
    gl.texParameteri(gl.TEXTURE_2D, gl["TEXTURE_" + k], gl[v]);
  function wipe() {
    cells = new Map();
    shelves = [];
    floor = 0;
    ink.setTransform(1, 0, 0, 1, 0, 0);
    ink.clearRect(0, 0, SIZE, SIZE);
    fresh = [{ y: 0, h: SIZE, from: 0, to: SIZE }];
    full = false;
    round++;
  }
  /** Room for w by h pixels: the lowest shelf it fits on without much waste. */
  function room(w, h) {
    let best = null;
    for (const s of shelves) if (s.h >= h && s.h <= h * 1.35 + 4 && s.x + w <= SIZE && (!best || s.h < best.h)) best = s;
    if (!best) {
      if (floor + h > SIZE) return null;
      shelves.push((best = { x: 0, y: floor, h, from: 0, to: 0 }));
      floor += h;
    }
    if (best.to <= best.from) {
      best.from = best.x;
      fresh.push(best);
    }
    best.x += w;
    best.to = best.x;
    return [best.x - w, best.y];
  }
  /** Draw something once. `draw` gets the context with its corner at 0, 0. */
  function cell(key, w, h, draw, extra) {
    let c = cells.get(key);
    if (c) return c;
    const spot = w + 2 < SIZE && room(w + 2, h + 2);
    if (!spot) {
      full = true;
      return null;
    }
    const [x, y] = [spot[0] + 1, spot[1] + 1];
    ink.save();
    ink.setTransform(1, 0, 0, 1, x, y);
    ink.beginPath();
    ink.rect(-1, -1, w + 2, h + 2);
    ink.clip();
    draw(ink);
    ink.restore();
    c = { u0: x / SIZE, v0: y / SIZE, u1: (x + w) / SIZE, v1: (y + h) / SIZE, w, h, ...extra };
    cells.set(key, c);
    return c;
  }
  /** Send what is new, and only that: a few letters are a small part of a shelf. */
  function upload() {
    if (!fresh.length) return;
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    for (const s of fresh) {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, s.from, s.y, gl.RGBA, gl.UNSIGNED_BYTE, ink.getImageData(s.from, s.y, s.to - s.from, s.h));
      s.from = s.to = 0;
    }
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    fresh = [];
  }

  // ------------------------------------------------------------- the list
  const STRIDE = 24;
  let floats = new Float32Array(STRIDE * 1024),
    words = new Uint32Array(floats.buffer),
    n = 0,
    marks = [], // where the list is interrupted: { at, picture } for one with a texture of its own, { at, blur }
    first = 0; // the instance the attributes start at
  const vao = gl.createVertexArray(),
    buffer = gl.createBuffer();
  gl.bindVertexArray(vao);
  for (let i = 0; i < 9; i++) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribDivisor(i, 1);
  }
  /** WebGL cannot start in the middle of a list of instances, but its attributes can. */
  function startAt(i) {
    const o = (first = i) * STRIDE * 4;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    for (let i = 0; i < 9; i++)
      if (i < 5) gl.vertexAttribPointer(i, 4, gl.FLOAT, false, STRIDE * 4, o + i * 16);
      else if (i < 8) gl.vertexAttribPointer(i, 4, gl.UNSIGNED_BYTE, true, STRIDE * 4, o + 80 + (i - 5) * 4);
      else gl.vertexAttribPointer(8, 1, gl.FLOAT, false, STRIDE * 4, o + 92);
  }
  startAt(0);
  gl.bindVertexArray(null);
  let glass = null; // what blurs the page, see blurring()

  let scale = 1, // canvas pixels for a page pixel
    k = 1, ox = 0, oy = 0; // what a node being scaled or moved adds
  const p = {
    alpha: 1,
    clip: null, // [x0, y0, x1, y1, corner] on the page
    get round() { return round; },
    get count() { return n; },
    held: false, // while this is true, what lies behind the blur is kept as it is and need not be drawn
    /** Whether there is something to keep. */
    get kept() { return !!glass?.full && glass.w === gl.canvas.width && glass.h === gl.canvas.height; },
  };
  const NONE = [0, 0, 0, 0];
  const pack = (c, alpha = p.alpha) =>
    ((c[3] * alpha * 255 + 0.5) << 24 | (c[2] * 255 + 0.5) << 16 | (c[1] * 255 + 0.5) << 8 | (c[0] * 255 + 0.5)) >>> 0;
  /** One instance, in canvas pixels. */
  function put(mode, x, y, w, h, more, corners, edge, turn, a, b, c, angle) {
    if (n * STRIDE >= floats.length) {
      const bigger = new Float32Array(floats.length * 2);
      bigger.set(floats);
      floats = bigger;
      words = new Uint32Array(floats.buffer);
    }
    const o = n++ * STRIDE,
      q = p.clip;
    floats[o] = x; floats[o + 1] = y; floats[o + 2] = w; floats[o + 3] = h;
    floats[o + 4] = more[0]; floats[o + 5] = more[1]; floats[o + 6] = more[2]; floats[o + 7] = more[3];
    floats[o + 8] = corners[0]; floats[o + 9] = corners[1]; floats[o + 10] = corners[2]; floats[o + 11] = corners[3];
    if (q) {
      floats[o + 12] = Math.round((q[0] * k + ox) * scale); floats[o + 13] = Math.round((q[1] * k + oy) * scale);
      floats[o + 14] = Math.round((q[2] * k + ox) * scale); floats[o + 15] = Math.round((q[3] * k + oy) * scale);
      floats[o + 19] = (q[4] || 0) * k * scale;
    } else floats[o + 12] = floats[o + 13] = floats[o + 14] = floats[o + 15] = floats[o + 19] = 0;
    floats[o + 16] = mode; floats[o + 17] = edge; floats[o + 18] = turn;
    words[o + 20] = pack(a); words[o + 21] = pack(b || a); words[o + 22] = c ? pack(c) : 0;
    floats[o + 23] = angle;
  }
  /** Page rectangle to whole canvas pixels, so that edges are crisp. */
  function snap(x, y, w, h) {
    x = (x * k + ox) * scale; y = (y * k + oy) * scale; w *= k * scale; h *= k * scale;
    if (k !== 1) return [x, y, w, h];
    const x0 = Math.round(x), y0 = Math.round(y);
    return [x0, y0, Math.max(w > 0 ? 1 : 0, Math.round(x + w) - x0), Math.max(h > 0 ? 1 : 0, Math.round(y + h) - y0)];
  }
  function corners(r, w, h) {
    if (!r) return NONE;
    const most = Math.min(w, h) / 2,
      f = (v) => Math.min(v * k * scale, most);
    return typeof r === "number" ? [f(r), f(r), f(r), f(r)] : [f(r[0]), f(r[1]), f(r[2]), f(r[3])];
  }
  const line = (v) => (v ? Math.max(1, Math.round(v * scale)) * k : 0);

  Object.assign(p, {
    begin(to) {
      if (to !== scale) wipe();
      scale = to;
      n = 0;
      marks = [];
      p.alpha = 1;
      p.clip = null;
      k = 1;
      ox = oy = 0;
    },
    /** Scale around a point and move. Returns what undoes it. */
    shift(by, cx, cy, dx, dy) {
      const old = [k, ox, oy];
      ox += (cx * (1 - by) + dx) * k;
      oy += (cy * (1 - by) + dy) * k;
      k *= by;
      return () => ([k, ox, oy] = old);
    },
    /** o: to (second colour), angle, edge, line (its colour), r */
    box(x, y, w, h, fill, o = {}) {
      const s = snap(x, y, w, h);
      put(BOX, ...s, NONE, corners(o.r, s[2], s[3]), line(o.edge), o.turn || 0, fill || NONE, o.to || fill || NONE, o.line, o.angle ?? Math.PI);
    },
    shadow(x, y, w, h, r, [down, blur, dark]) {
      const s = snap(x, y + down, w, h);
      put(SHADOW, ...s, NONE, corners(r, s[2], s[3]), blur * scale * k, 0, [0, 0, 0, dark], null, null, 0);
    },
    /** A light inside a box: centre and reach as parts of its size. */
    glow(x, y, w, h, r, from, to, [cx, cy, rx, ry]) {
      const s = snap(x, y, w, h);
      put(GLOW, ...s, [cx, cy, rx, ry], corners(r, s[2], s[3]), 0, 0, from, to, null, 0);
    },
    /** Part of a ring. Start and length in turns. */
    arc(x, y, size, thick, start, long, color, track) {
      const s = snap(x, y, size, size);
      put(ARC, ...s, [start, long, thick * scale * k, 0], NONE, 0, 0, color, track || [color[0], color[1], color[2], 0], null, 0);
    },
    pie(x, y, w, h, r, part, color) {
      const s = snap(x, y, w, h);
      put(PIE, ...s, [0, part, 0, 0], corners(r, s[2], s[3]), 0, 0, color, [color[0], color[1], color[2], 0], null, 0);
    },
    sheen(x, y, w, h, r, a, b, phase) {
      const s = snap(x, y, w, h);
      put(SHEEN, ...s, [phase, 0, 0, 0], corners(r, s[2], s[3]), 0, 0, a, b, null, 0);
    },
    /** A line of text from its left end on its base line. */
    text(run, from, to, x, y, size, color, tracking = 0, soft = false) {
      const px = size * scale,
        steps = scale > 1.6 ? 2 : 4, // places a letter can take between two pixels
        base = Math.round((y * k + oy) * scale),
        weight = run.weight;
      let pen = (x * k + ox) * scale;
      const shade = soft && [0, 0, 0, color[3]];
      for (let pass = soft ? 0 : 1; pass < 2; pass++) {
        let at = pen;
        for (let i = from; i < to; i++) {
          const c = run.chars[i];
          if (c !== " " && c !== "\n") {
            const spot = Math.round((at + run.nudge[i] * px * k) * steps) / steps,
              whole = Math.floor(spot),
              g = letter(c, weight, px, spot - whole, !pass);
            if (g) put(LETTER, whole + g.x * k, base + g.y * k, g.w * k, g.h * k, [g.u0, g.v0, g.u1, g.v1], NONE, 0, 0, pass ? color : shade, null, null, 0);
          }
          at += (run.adv[i] + tracking) * px * k;
        }
      }
    },
    /** A glyph of the interface, drawn in one colour. */
    glyph(name, x, y, size, color, turn = 0) {
      const px = Math.round(size * scale),
        c = cell(`g ${name} ${px}`, px, px, (ink) => {
          const path = GLYPHS[name];
          if (!path) throw Error("No such glyph: " + name);
          ink.scale(px / 24, px / 24);
          // Small sizes take a slightly lighter line, or they clog.
          ink.lineWidth = Math.max(size < 18 ? 1.5 : size < 22 ? 1.75 : 2 * (size / 24), 1) * (24 / size);
          ink.strokeStyle = ink.fillStyle = "#fff";
          ink.miterLimit = 10;
          if (path[0] === "+") ink.fill(new Path2D(path.slice(1)));
          else ink.stroke(new Path2D(path));
        });
      const s = snap(x, y, size, size);
      if (c) put(LETTER, s[0], s[1], k === 1 ? px : s[2], k === 1 ? px : s[3], [c.u0, c.v0, c.u1, c.v1], NONE, 0, turn, color, null, null, 0);
    },
    /** The picture of an item: its photograph, or a drawing where there is none. */
    thing(name, x, y, size) {
      const photo = PICTURES.of(name);
      if (!photo) return this.picture("t " + name, x, y, size, size, (ink) => drawThing(ink, name, size));
      this.picture("i " + name, x, y, size, size, (ink) => {
        ink.scale(1 / scale, 1 / scale);
        ink.drawImage(PICTURES.sized(photo, Math.ceil(size * scale)), 0, 0);
      });
    },
    /** A picture that is on the graphics card, its first row at the bottom, premultiplied. `of` gives its texture when it is shown. */
    texture(of, x, y, w, h) {
      if (!of()) return;
      marks.push({ at: n, picture: of });
      put(IMAGE, ...snap(x, y, w, h), [0, 1, 1, 0], NONE, 0, 0, paintOf("white"), null, null, 0);
    },
    /** Blurs and darkens everything painted so far, the game too. Both from 0 to 1. */
    blur(amount, dark) {
      marks.push({ at: n, blur: [amount, dark] });
    },
    /** Gives back the memory of the blur. */
    unblur() {
      p.held = false;
      glass?.drop();
      glass = null;
    },
    /** The mark of an empty slot, in one colour. */
    mark(name, x, y, size, color) {
      this.picture("m " + name, x, y, size, size, (ink) => drawMark(ink, name, size, scale), color);
    },
    /** Any drawing, kept under its key. In colour, or tinted when one is given. */
    picture(key, x, y, w, h, draw, tint) {
      const pw = Math.ceil(w * scale), ph = Math.ceil(h * scale),
        c = cell(`p ${key} ${pw} ${ph}`, pw, ph, (ink) => {
          ink.scale(scale, scale);
          draw(ink);
        }),
        s = snap(x, y, w, h);
      if (c) put(tint ? LETTER : IMAGE, s[0], s[1], k === 1 ? pw : s[2], k === 1 ? ph : s[3], [c.u0, c.v0, c.u1, c.v1], NONE, 0, 0, tint || paintOf("white"), null, null, 0);
    },
    /** True when the texture ran out. Start it over and paint again. */
    full: () => full,
    wipe,
    end() {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, floats.subarray(0, n * STRIDE), gl.DYNAMIC_DRAW);
      bindSheet();
      upload();
    },
    /** Show the list. It stays as it is until the next `begin`. */
    show(opacity = 1) {
      const { canvas } = gl, before = gl.getParameter(gl.VERTEX_ARRAY_BINDING);
      // What is hidden behind a blur that is kept is left out.
      const keep = p.held && p.kept, veil = keep ? marks.findLastIndex((m) => m.blur) : -1;
      let i = Math.max(0, veil), from = veil < 0 ? 0 : marks[veil].at;
      const run = (to, picture) => {
        if (to <= from) return;
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.CULL_FACE);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(program);
        bindSheet();
        if (picture) gl.bindTexture(gl.TEXTURE_2D, picture);
        gl.uniform1i(at.atlas, 0);
        gl.uniform2f(at.size, canvas.width, canvas.height);
        gl.uniform4f(at.shift, 0, 0, opacity, 0);
        gl.bindVertexArray(vao);
        if (first !== from) startAt(from);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, to - from);
        from = to;
      };
      for (; i < marks.length; i++) {
        const m = marks[i];
        run(m.at);
        if (m.blur) {
          glass ||= blurring(gl);
          glass.show(...m.blur, keep);
        } else run(m.at + 1, m.picture());
      }
      run(n);
      bindSheet();
      gl.bindVertexArray(before);
      gl.disable(gl.BLEND);
    },
  });
  /** One letter at one size, a fraction of a pixel to the right. */
  function letter(c, weight, px, sub, soft) {
    const key = `${c}${weight}/${px}/${sub}${soft ? "s" : ""}`;
    let g = cells.get(key);
    if (g !== undefined) return g;
    ink.font = `${weight} ${px}px ${FONT.family}, ${FONT.fallback}`;
    const m = ink.measureText(c),
      blur = soft ? 3 * scale : 0,
      left = Math.ceil(m.actualBoundingBoxLeft + blur) + 1,
      top = Math.ceil(m.actualBoundingBoxAscent + blur) + 1,
      w = left + Math.ceil(m.actualBoundingBoxRight + sub + blur) + 1,
      h = top + Math.ceil(m.actualBoundingBoxDescent + blur) + 1;
    return cell(key, w, h, (ink) => {
      ink.font = `${weight} ${px}px ${FONT.family}, ${FONT.fallback}`;
      ink.fillStyle = "#fff";
      if (!soft) return ink.fillText(c, left + sub, top);
      // Only the shadow lands inside the cell. The letter itself is far off.
      ink.shadowColor = "#000";
      ink.shadowBlur = blur * 1.4;
      ink.shadowOffsetX = 5000;
      for (let i = 0; i < 2; i++) ink.fillText(c, left + sub - 5000, top);
    }, { x: -left, y: -top });
  }
  return p;
}

/**
 * Blurs the canvas as it is: half its size, then smaller and smaller and back up, a few points each time. That costs
 * about as much as drawing the page once, and nothing at all when the last one is kept.
 */
function blurring(gl) {
  const VS = `#version 300 es
out vec2 uv; void main() { uv = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.; gl_Position = vec4(uv * 2. - 1., 0., 1.); }`,
    HEAD = "#version 300 es\nprecision highp float; uniform sampler2D from; uniform vec2 px; uniform vec4 how; in vec2 uv; out vec4 o;\nvec3 t(float x, float y) { return texture(from, uv + vec2(x, y) * px).rgb; }\n",
    programs = [
      "o = vec4(t(0., 0.) * .5 + (t(1., 1.) + t(-1., 1.) + t(1., -1.) + t(-1., -1.)) * .125, 1.);",
      "o = vec4((t(-1., 0.) + t(1., 0.) + t(0., 1.) + t(0., -1.) + 2. * (t(.5, .5) + t(-.5, .5) + t(.5, -.5) + t(-.5, -.5))) / 12., 1.);",
      // On the page: darker, more so at its edges, and with a little noise, or dark colours would show in steps.
      "vec2 q = uv * 2. - 1.; float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5; vec3 c = t(0., 0.) * (1. - how.y) * (1. - .3 * how.y * dot(q, q)) + n / 255.; o = vec4(max(c, 0.) * how.x, how.x);",
    ].map((body) => {
      const q = gl.createProgram();
      for (const [kind, source] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, HEAD + `void main() { ${body} }`]]) {
        const s = gl.createShader(kind);
        gl.shaderSource(s, source);
        gl.compileShader(s);
        gl.attachShader(q, s);
      }
      gl.linkProgram(q);
      return { q, ...Object.fromEntries(["from", "px", "how"].map((k) => [k, gl.getUniformLocation(q, k)])) };
    });
  const empty = gl.createVertexArray();
  let rooms = [];
  function room(w, h, format) {
    const t = gl.createTexture(), f = gl.createFramebuffer();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
    for (const [k, v] of [["MIN_FILTER", "LINEAR"], ["MAG_FILTER", "LINEAR"], ["WRAP_S", "CLAMP_TO_EDGE"], ["WRAP_T", "CLAMP_TO_EDGE"]]) gl.texParameteri(gl.TEXTURE_2D, gl["TEXTURE_" + k], gl[v]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    return { t, f, w, h };
  }
  function pass({ q, from, px, how }, source, to, amount = 0, dark = 0) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, to?.f || null);
    gl.viewport(0, 0, to?.w || gl.canvas.width, to?.h || gl.canvas.height);
    gl.useProgram(q);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, source.t);
    gl.bindSampler(0, null);
    gl.uniform1i(from, 0);
    gl.uniform2f(px, 1 / source.w, 1 / source.h);
    gl.uniform4f(how, amount, dark, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  const me = {
    w: 0, h: 0, full: false,
    drop() {
      for (const r of rooms) gl.deleteTexture(r.t), gl.deleteFramebuffer(r.f);
      rooms = [];
      me.full = false;
    },
    show(amount, dark, keep) {
      const { width, height } = gl.canvas, [down, up, onto] = programs;
      for (const k of ["DEPTH_TEST", "CULL_FACE", "BLEND", "SCISSOR_TEST"]) gl.disable(gl[k]);
      gl.bindVertexArray(empty);
      if (!keep) {
        if (me.w !== width || me.h !== height || !rooms.length) {
          me.drop();
          [me.w, me.h] = [width, height];
          // The same width on a page of twice as many points needs one step more.
          rooms = (width / innerWidth > 1.5 ? [2, 4, 8, 16] : [2, 4, 8]).map((k, i) => room(Math.ceil(width / k), Math.ceil(height / k), i ? gl.RGB10_A2 : gl.RGBA8));
        }
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, rooms[0].f);
        gl.blitFramebuffer(0, 0, width, height, 0, 0, rooms[0].w, rooms[0].h, gl.COLOR_BUFFER_BIT, gl.LINEAR);
        for (let i = 1; i < rooms.length; i++) pass(down, rooms[i - 1], rooms[i]);
        for (let i = rooms.length - 1; i > 1; i--) pass(up, rooms[i], rooms[i - 1]);
        me.full = true;
      }
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      pass(onto, rooms[1], null, amount, dark);
    },
  };
  return me;
}

/**
 * Photographs of the items, by the name of their picture. pipeline/shots.cjs takes them of the real models, and they
 * come with the first files of the page.
 */
const PICTURES = (() => {
  const all = new Map(), sizes = new Map();
  /** How much of its neighbours a point of a smaller picture takes, by their distance. */
  const near = (x) => (x = Math.abs(x)) < 1e-6 ? 1 : x >= 2 ? 0 : (2 * Math.sin(Math.PI * x) * Math.sin((Math.PI * x) / 2)) / (Math.PI * x) ** 2;
  /** One direction, turned on its side, so that twice gives both. Four numbers a point, colours by their cover. */
  function thinner(from, w, h, to) {
    const out = new Float32Array(to * h * 4), step = w / to, wide = Math.max(1, step);
    for (let x = 0; x < to; x++) {
      const mid = (x + 0.5) * step - 0.5, a = Math.max(0, Math.ceil(mid - wide * 2)), b = Math.min(w - 1, Math.floor(mid + wide * 2)), part = [];
      let sum = 0;
      for (let i = a; i <= b; i++) sum += (part[i - a] = near((i - mid) / wide));
      for (let y = 0; y < h; y++) for (let k = 0; k < 4; k++) {
        let v = 0;
        for (let i = a; i <= b; i++) v += from[(y * w + i) * 4 + k] * part[i - a];
        out[(x * h + y) * 4 + k] = v / sum;
      }
    }
    return out;
  }
  const sheet = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h });
  return {
    of: (name) => all.get(name),
    /** Those among the page's files: item-<name>.webp. */
    fetch(files) {
      for (const key in files) {
        const [, name] = key.match(/^item-(.+)\.webp$/) || [];
        // In the single file they are text.
        const file = async () => (typeof files[key] === "string" ? new Blob([Uint8Array.from(atob(files[key]), (c) => c.charCodeAt(0))], { type: "image/webp" }) : files[key]);
        if (name) file().then((blob) => this.add(name, blob)).catch(() => {}); // then its drawing stays
      }
    },
    async add(name, blob) {
      const image = await createImageBitmap(blob), { width: w, height: h } = image, ink = sheet(w, h).getContext("2d", { willReadFrequently: true });
      ink.drawImage(image, 0, 0);
      image.close();
      const { data } = ink.getImageData(0, 0, w, h), points = Float32Array.from(data);
      for (let i = 0; i < points.length; i += 4) for (let k = 0; k < 3; k++) points[i + k] *= points[i + 3] / 255;
      all.set(name, { name, w, h, points });
      ui.update();
    },
    /** One as a square of so many points. Browsers differ in how well they make a picture smaller, so it is done here. */
    sized({ name, w, h, points }, px) {
      const key = name + px, old = sizes.get(key);
      if (old) return old;
      const small = thinner(thinner(points, w, h, px), h, px, px), c = sheet(px, px), ink = c.getContext("2d"), image = ink.createImageData(px, px);
      for (let i = 0; i < small.length; i += 4) {
        const a = (image.data[i + 3] = Math.max(0, Math.min(255, small[i + 3])));
        for (let k = 0; k < 3; k++) image.data[i + k] = a > 0.5 ? (small[i + k] * 255) / a : 0;
      }
      ink.putImageData(image, 0, 0);
      if (sizes.size > 60) sizes.clear();
      sizes.set(key, c);
      return c;
    },
  };
})();

function drawThing(ink, name, px) {
  const [[x, y, s], ...parts] = THINGS[name] || [[0, 0, 1]]; // without a picture the slot stays empty
  if (!parts.length) throw Error("No such picture: " + name);
  ink.scale(px / 48, px / 48);
  ink.translate(x, y);
  ink.scale(s, s);
  ink.lineJoin = "round";
  for (const [material, d, bx, by, bw, bh, width, dash] of parts) {
    const path = new Path2D(d),
      m = MATERIALS[material];
    let paint = m ? m[Math.min(1, m.length - 1)] : material;
    if (m?.length > 1) {
      // Lit from the top left, whatever the shape of the part.
      const r = Math.max(bw, bh, 6) * 0.5, cx = bx + bw / 2, cy = by + bh / 2;
      paint = ink.createLinearGradient(cx - r * 0.75, cy - r, cx + r * 0.75, cy + r);
      [m[0], m[1], m[1], m[2]].forEach((c, i) => paint.addColorStop([0, 0.36, 0.52, 1][i], c));
    }
    if (width) {
      if (m?.length > 1) {
        ink.lineWidth = width + 1.3;
        ink.strokeStyle = m[3];
        ink.stroke(path);
      }
      ink.lineWidth = width;
      ink.strokeStyle = paint;
      ink.setLineDash(dash || []);
      ink.stroke(path);
      ink.setLineDash([]);
      continue;
    }
    ink.fillStyle = paint;
    ink.fill(path);
    if (!m) continue;
    // A thin edge keeps the parts apart, and a light one lies inside it.
    ink.save();
    ink.clip(path);
    ink.translate(0.5, 0.6);
    ink.lineWidth = 1.1;
    ink.strokeStyle = m[0] + "70";
    ink.stroke(path);
    ink.restore();
    ink.lineWidth = 0.8;
    ink.strokeStyle = m[3];
    ink.stroke(path);
  }
}

function drawMark(ink, name, size, scale) {
  const [turn, ...parts] = MARKS[name] || [];
  if (!parts.length) throw Error("No such mark: " + name);
  const k = size / 48,
    line = Math.max(1.7, 1.35 / (k * scale)); // never thinner than a pixel and a bit
  ink.scale(k, k);
  ink.translate(24, 24);
  ink.rotate((turn * Math.PI) / 180);
  ink.translate(-24, -24);
  ink.lineJoin = "round";
  ink.strokeStyle = "#fff";
  const shade = ink.createLinearGradient(0, 4, 0, 44);
  shade.addColorStop(0, "#ffffff66");
  shade.addColorStop(1, "#ffffff1f");
  for (const [how, d] of parts) {
    const path = new Path2D(d), detail = how === "line" || how === "dash";
    ink.globalAlpha = detail ? 0.6 : how === "solid" ? 0.85 : 1;
    ink.lineWidth = detail ? line * 0.75 : line;
    ink.setLineDash(how === "dash" ? [2.4, 1.8] : []);
    if (how === "body" || how === "hole") {
      ink.globalCompositeOperation = "destination-out";
      ink.fillStyle = "#fff";
      ink.fill(path);
      ink.globalCompositeOperation = "source-over";
    }
    if (how === "body" || how === "solid") {
      ink.fillStyle = how === "body" ? shade : "#fff";
      ink.fill(path);
    }
    if (how !== "solid") ink.stroke(path);
  }
}
