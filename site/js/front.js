// The glass in front of the city. Whatever is not the city itself is drawn
// here, on the same canvas and after it: first the title, then what the game
// adds to `front.views`. There is nothing in the page but the canvas.
const front = (() => {
  const canvas = document.querySelector("canvas"),
    WELL = { antialias: false, alpha: false, depth: false, powerPreference: "high-performance" };
  const front = {
    version: "1.0.5", // one higher with every release
    part: 0, // how much of the bar is full
    trouble: "", // why it will not
    full: false, // everything is made: the title fades, and after it the dark
    there: false, // the city can be seen
    dark: false, // between two floors
    views: [], // { name, view }, lowest first. A view returns a box or nothing
    behind: null, // what to draw once under the title, so that its letters are there when they are needed
  };
  // What loading is made of, and how much of the bar each part is worth. `step` tells how far a part has come.
  const SHARES = { files: 0.3, programs: 0.32, her: 0.12, detail: 0.1, street: 0.16 },
    PROGRAMS = 110, // as many as are made before the city is shown, see tests/play.cjs
    come = { files: 0, programs: 0, her: 0, detail: 0, street: 0 },
    ends = {};
  let gl = null,
    alone = false, // no city yet, so the glass keeps its own time
    seen = 0;
  /** Every program is counted when the graphics card has finished it. Most drivers work on several at once. */
  const linking = new Set();
  let quick = null, linked = 0;
  function count(gl) {
    quick = gl.getExtension("KHR_parallel_shader_compile");
    const link = gl.linkProgram.bind(gl);
    gl.linkProgram = (p) => {
      link(p);
      if (!front.there) linking.add(p);
    };
    // One that is thrown away may no longer be asked about.
    const drop = gl.deleteProgram.bind(gl);
    gl.deleteProgram = (p) => {
      if (linking.delete(p)) linked++;
      drop(p);
    };
  }
  function look() {
    let busy = 0;
    for (const p of linking) {
      if (quick && !gl.getProgramParameter(p, quick.COMPLETION_STATUS_KHR)) {
        if (++busy > 2) break; // asking is not free
        continue;
      }
      linking.delete(p);
      linked++;
    }
    front.step("programs", linked / PROGRAMS);
  }

  const title = () =>
    box("absolute inset-0 bg-page items-center justify-center p-6 enter-fade duration-[900]", { key: "title", solid: true },
      box("items-center gap-8 max-w-full on:opacity-0 duration-[500]", { key: "words", on: front.full },
        box("items-center gap-4", {},
          text("Spire of Arcana", "text-2xl sm:text-5xl tracking-title uppercase leading-none nowrap"),
          text(`Technical demo ${front.version}`, "text-xs tracking-title uppercase leading-none nowrap text-bone-3")),
        box("w-[320] max-w-full", {}, kit.bar({ value: front.part, size: "sm", tone: "red" })),
        box("min-h-[48] max-w-[420] items-center", {}, front.trouble && text(front.trouble, "text-center text-bone-2"))));
  const view = () =>
    box("size-full", {},
      box("absolute inset-0 bg-black opacity-0 on:opacity-100 duration-[480]", { key: "dark", on: front.dark }),
      front.there && front.views.map(({ name, view }) => {
        const b = view();
        if (b) b.p.key ??= name;
        return b;
      }),
      !front.there && front.behind?.(),
      !front.there && title());

  function tick(now) {
    if (!alone) return;
    requestAnimationFrame(tick);
    fitCanvas(canvas);
    look();
    fill(now);
    ui.frame(now);
  }
  const reached = () => Object.entries(SHARES).reduce((n, [name, share]) => n + share * come[name], 0);
  /** The bar glides to where loading has come, and never back. */
  function fill(now) {
    const to = reached(),
      dt = Math.min(0.1, (now - seen) / 1000);
    seen = now;
    const part = Math.max(front.part, front.part + (to - front.part) * (1 - Math.exp(-dt * 7)));
    if (Math.abs(part - front.part) < 0.0004) return;
    front.part = part;
    ui.update();
  }
  /** Without a graphics card there is still the plain canvas for a few words. */
  function plain() {
    const ink = canvas.getContext("2d"),
      [w, h] = fitCanvas(canvas),
      k = w / innerWidth;
    if (!ink) return;
    ink.scale(k, k);
    ink.fillStyle = "#e9e0cb";
    ink.textAlign = "center";
    ink.font = `400 44px ${FONT.family}, ${FONT.fallback}`;
    ink.fillText("SPIRE OF ARCANA", w / k / 2, h / k / 2 - 30);
    ink.font = `400 16px ${FONT.family}, ${FONT.fallback}`;
    let line = "", y = h / k / 2 + 20;
    for (const word of front.trouble.split(" ")) {
      if (ink.measureText(line + word).width > Math.min(420, w / k - 40)) (ink.fillText(line, w / k / 2, y), (line = ""), (y += 24));
      line += word + " ";
    }
    ink.fillText(line, w / k / 2, y);
  }
  Object.assign(front, {
    /** A part of loading has come so far, from 0 to 1. */
    step(name, part) {
      if (part >= 1) ends[name] ??= performance.now();
      come[name] = Math.max(come[name], Math.min(1, part));
    },
    /** When each part was done, in milliseconds since the page was asked for. */
    ends,
    /** How far each part is, and how many programs there were. For the tests. */
    come: () => ({ ...come, linked, expected: PROGRAMS }),
    fail(message) {
      front.trouble = message;
      front.there = front.full = false;
      if (!gl) return plain();
      ui.update();
      if (alone) return;
      alone = true;
      requestAnimationFrame(tick);
    },
    /** From here on whoever draws the city calls `ui.frame` after it. */
    hand: () => void (alone = false),
    /** The bar as it is, for who draws the title from then on. */
    level() {
      front.part = Math.max(front.part, reached());
      ui.update();
    },
    /** The bar reaches its end, the words go, and then the dark they stood on. */
    async enter(ready) {
      // So long, and so many pictures: where they are slow, a movement needs more time.
      const pass = async (ms, pictures) => {
        for (const from = performance.now(); pictures-- > 0 || performance.now() - from < ms; ) await new Promise(requestAnimationFrame);
      };
      ui.update();
      // Keep the original cover if either loading deadline expired.
      await pass(ready ? 50 : 300, ready ? 2 : 5);
      front.full = true;
      ui.update();
      await pass(ready ? 650 : 800, 10);
      if (front.trouble) return;
      front.there = true;
      ends.there = performance.now();
      ui.update();
    },
    ready: (async () => {
      gl = canvas.getContext("webgl2", WELL);
      if (gl) count(gl); // before anything can make a program, however long the letters take
      await type.load(window.fontAddress);
      if (!gl) return;
      ui.start(canvas, gl);
      ui.show(view);
      alone = true;
      requestAnimationFrame(tick);
    })(),
  });
  return front;
})();
