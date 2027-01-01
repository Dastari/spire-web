// The glass in front of the city. Whatever is not the city itself is drawn
// here, on the same canvas and after it: first the title, then what the game
// adds to `front.views`. There is nothing in the page but the canvas.
const front = (() => {
  const canvas = document.querySelector("canvas"),
    WELL = { antialias: false, alpha: false, depth: false, powerPreference: "high-performance" };
  const front = {
    part: 0, // how much of the city has arrived
    trouble: "", // why it will not
    there: false, // the city can be seen
    dark: false, // between two floors
    views: [], // { name, view }, lowest first. A view returns a box or nothing
    behind: null, // what to draw once under the title, so that its letters are there when they are needed
  };
  let gl = null,
    alone = false; // no city yet, so the glass keeps its own time

  const title = () =>
    box("absolute inset-0 bg-page items-center justify-center p-6 gap-8 enter-fade duration-[600]", { key: "title", solid: true },
      text("Lowtown", "text-4xl sm:text-5xl tracking-title uppercase leading-none"),
      box("w-[320] max-w-full", {}, kit.bar({ value: front.part, size: "sm", tone: "red" })),
      box("min-h-[48] max-w-[420] items-center", {}, front.trouble && text(front.trouble, "text-center text-bone-2")));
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
    ui.frame(now);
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
    ink.fillText("LOWTOWN", w / k / 2, h / k / 2 - 30);
    ink.font = `400 16px ${FONT.family}, ${FONT.fallback}`;
    let line = "", y = h / k / 2 + 20;
    for (const word of front.trouble.split(" ")) {
      if (ink.measureText(line + word).width > Math.min(420, w / k - 40)) (ink.fillText(line, w / k / 2, y), (line = ""), (y += 24));
      line += word + " ";
    }
    ink.fillText(line, w / k / 2, y);
  }
  Object.assign(front, {
    /** From 0 to 1. */
    progress(part) {
      front.part = part;
      ui.update();
    },
    fail(message) {
      front.trouble = message;
      front.there = false;
      if (!gl) return plain();
      ui.update();
      if (alone) return;
      alone = true;
      requestAnimationFrame(tick);
    },
    /** From here on whoever draws the city calls `ui.frame` after it. */
    hand: () => void (alone = false),
    enter() {
      front.there = true;
      ui.update();
    },
    ready: (async () => {
      gl = canvas.getContext("webgl2", WELL);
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
