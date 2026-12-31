// The game's own mouse pointers. They are drawn here once and given to the
// browser as pictures, so they move with the hand and not with the frame rate.
// 32 x 32, dark edge, light from the top left.
const cursor = (() => {
  const INK = "#0b0a08", DART = "M3 2L9.4 26.2L13.3 16.1L23.2 12.6z", FOLD = "M3 2L13.3 16.1L23.2 12.6z";
  const dart = (left, right) => (p) => {
    p.shade(3, () => p.line(DART, INK, 3.4));
    p.fill(DART, left);
    p.fill(FOLD, right);
    p.line("M3.4 2.8L13.1 16", "#fff8", 0.7);
  };
  const turn = (fill, r) => (p) => {
    for (const [colour, more] of [[INK, 2.6], ["#e9e0cb", 0]]) {
      p.line(`M16 ${16 - r}a${r} ${r} 0 1 0 .01 0z`, colour, 1.7 + more);
      p.line("M7.2 11.4L2.8 16L7.2 20.6M24.8 11.4L29.2 16L24.8 20.6", colour, 1.9 + more);
    }
    p.fill("M16 12.8L19.2 16L16 19.2L12.8 16z", fill);
  };
  // name: [what it looks like, where it points, what a browser without pictures shows]
  const SHAPES = {
    default: [dart("#f8f3e7", "#b3a88f"), [3, 2], "default"],
    pointer: [dart("#f3d798", "#b9832b"), [3, 2], "pointer"],
    "not-allowed": [(p) => {
      dart("#8a8272", "#5d5648")(p);
      p.line("M23 19.2a4.8 4.8 0 1 0 .01 0zM19.7 27.3L26.3 20.7", INK, 4);
      p.line("M23 19.2a4.8 4.8 0 1 0 .01 0zM19.7 27.3L26.3 20.7", "#e4553f", 1.8);
    }, [3, 2], "not-allowed"],
    text: [(p) => {
      const bar = "M12 5.5q4 0 4 3.2q0-3.2 4-3.2M16 8v16M12 26.5q4 0 4-3.2q0 3.2 4 3.2";
      p.line(bar, INK, 4.2);
      p.line(bar, "#f8f3e7", 1.6);
      p.fill("M16 13.6L18.3 16L16 18.4L13.7 16z", "#d3a043");
    }, [16, 16], "text"],
    grab: [turn("#d3a043", 6.6), [16, 16], "grab"],
    grabbing: [turn("#f3d798", 5), [16, 16], "grabbing"],
  };
  const made = {};
  function picture(draw, scale) {
    const c = document.createElement("canvas"), ink = c.getContext("2d");
    c.width = c.height = 32 * scale;
    ink.scale(scale, scale);
    ink.lineJoin = "miter";
    ink.lineCap = "butt";
    draw({
      fill: (d, colour) => ((ink.fillStyle = colour), ink.fill(new Path2D(d))),
      line: (d, colour, width) => (Object.assign(ink, { strokeStyle: colour, lineWidth: width }), ink.stroke(new Path2D(d))),
      shade(blur, run) {
        ink.save();
        Object.assign(ink, { shadowColor: "#000c", shadowBlur: blur * scale, shadowOffsetY: scale });
        run();
        ink.restore();
      },
    });
    return `url(${c.toDataURL()})`;
  }
  /** What the style of the canvas needs for a shape. */
  return (shape) => (made[shape] ||= (() => {
    const [draw, at, plain] = SHAPES[shape] || [];
    if (!draw) return shape;
    const one = picture(draw, 1), sharp = `image-set(${one} 1x, ${picture(draw, 2)} 2x) ${at.join(" ")}, ${plain}`;
    return CSS.supports("cursor", sharp) ? sharp : `${one} ${at.join(" ")}, ${plain}`;
  })());
})();
