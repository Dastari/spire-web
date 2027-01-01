// Photographs of the things she wears and carries, for the slots: site/data/item-<name>.webp.
// They are taken of the same models and in the same light as the large view, see site/js/stage.js.
//
//   URL=http://localhost:8000/ node pipeline/shots.cjs [name ...]     all of them by default
//   PYTHONPATH=… python3 pipeline/plan.py                             afterwards, so that the page knows them
//
// OUT: another folder for them. PLAYWRIGHT, CHROME: as for the checks in tests/browser.cjs.
const { writeFileSync } = require("fs"), { join } = require("path");
const { launch } = require("../tests/browser.cjs");
const SIZE = 256, // of a side; the largest slot shows some 230 points on a sharp screen
  FINER = 3, // times as large it is drawn
  ROUNDS = 16; // pictures that are laid over each other, each with the light a little elsewhere
// How each lies so that it fills a square and is known at a glance. fill: part of the square, light: its strength.
const SHOTS = {
  skorpion: { yaw: -0.3, pitch: 0.2, roll: -0.5, fill: 1, light: 2.2 },
  magazine20: { yaw: -0.55, pitch: 0.3, roll: 0.55, fill: 0.98, light: 0.95, rounds: 20 },
  magazine10: { yaw: -0.55, pitch: 0.3, roll: 0.55, fill: 0.84, light: 0.95, rounds: 10 },
  cartridge: { yaw: 0.2, pitch: 0.42, roll: 0, fill: 0.9, light: 1.3 },
  cartridgebox: { yaw: 0.62, pitch: 0.52, roll: 0, fill: 1, light: 1.3, rounds: 50 },
  suit: { yaw: Math.PI - 0.34, pitch: 0.04, roll: 0, fill: 1, light: 1.6, soft: 2.6 },
  straps: { yaw: Math.PI - 0.34, pitch: 0.42, roll: -0.12, fill: 1, light: 2, soft: 2.4 },
  heels: { yaw: Math.PI + 0.55, pitch: 0.2, roll: 0, fill: 1, light: 2, soft: 2.4 },
  lamp: { yaw: 0.5, pitch: 0.16, roll: 0, fill: 1, light: 1.3 },
};
/** In the light of the large view, with more of it from the sides: a small picture needs its outline. */
const brighter = () => {
  STAGE_LIGHT.lamps[1].hue = STAGE_LIGHT.lamps[1].hue.map((v) => v * 1.7);
  STAGE_LIGHT.lamps[2].hue = STAGE_LIGHT.lamps[2].hue.map((v) => v * 3);
  for (const p of STAGE_LIGHT.panes) p.hue = p.hue.map((v) => v * 1.5);
};

(async () => {
  const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SHOTS), out = process.env.OUT || join(__dirname, "../site/data");
  const { browser, page, errors } = await launch({ viewport: { width: 480, height: 320 } });
  let sum = 0;
  try {
    await page.goto(process.env.URL || "http://localhost:8000/");
    await page.waitForFunction(() => { try { return !!drawing.sable() && !!arms; } catch { return false; } }, null, { timeout: 120000, polling: 200 });
    // The game itself stands still meanwhile, the graphics card has enough to do.
    await page.evaluate(() => (window.requestAnimationFrame = (f) => (f.name === "frame" ? 0 : setTimeout(() => f(performance.now()), 16))));
    await page.evaluate(brighter);
    for (const name of names) {
      const { fill, light, soft = 1, rounds, ...lies } = SHOTS[name];
      const base = await page.evaluate(async ([name, lies, fill, light, soft, rounds, SIZE, FINER, ROUNDS]) => {
        const stage = (window.studio ||= createStage({ gl: drawing.gl, arms, her: drawing.sable })), thing = stage.things[name], W = SIZE * FINER;
        await thing.ready(true);
        const was = thing.fill;
        thing.has = rounds;
        thing.fill = (was || 1) * soft;
        const turn = stage.turned(lies.yaw, lies.pitch, lies.roll), o = { thing, turn, at: [0, 0, 0], w: W, h: W, x: W / 2, y: W / 2, scale: stage.fit(thing, W * 0.8, W * 0.8, turn), round: 0, power: light, time: 1.3, shine: 0 };
        // A first look says how much room it takes. Then it fills the square, whatever its shape.
        stage.draw(o);
        const first = stage.read().px;
        let x0 = W, y0 = W, x1 = 0, y1 = 0;
        for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) if (first[((W - 1 - y) * W + x) * 4 + 3] > 60) (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y));
        const larger = (W * 0.97 * fill) / Math.max(x1 - x0, y1 - y0);
        Object.assign(o, { scale: o.scale * larger, x: W / 2 + (W / 2 - (x0 + x1) / 2) * larger, y: W / 2 + (W / 2 - (y0 + y1) / 2) * larger });
        for (o.round = 1; o.round <= ROUNDS; o.round++) {
          stage.draw(o);
          if (o.round % 4 === 0) await new Promise((ok) => setTimeout(ok));
        }
        thing.fill = was;
        // Its rows are from the bottom up and its colours already weighed by their cover, so points can simply be added up.
        const { px } = stage.read(), image = new ImageData(SIZE, SIZE);
        for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
          const s = [0, 0, 0, 0];
          for (let j = 0; j < FINER; j++) for (let i = 0; i < FINER; i++) for (let k = 0, o = ((W - 1 - y * FINER - j) * W + x * FINER + i) * 4; k < 4; k++) s[k] += px[o + k];
          const o = (y * SIZE + x) * 4;
          for (let k = 0; k < 3; k++) image.data[o + k] = s[3] ? Math.min(255, (s[k] * 255) / s[3]) : 0;
          image.data[o + 3] = s[3] / FINER / FINER;
        }
        const c = new OffscreenCanvas(SIZE, SIZE);
        c.getContext("2d").putImageData(image, 0, 0);
        const bytes = new Uint8Array(await (await c.convertToBlob({ type: "image/webp", quality: 0.76 })).arrayBuffer());
        return btoa(String.fromCharCode(...bytes));
      }, [name, lies, fill, light, soft, rounds, SIZE, FINER, ROUNDS]);
      const bytes = Buffer.from(base, "base64");
      writeFileSync(join(out, `item-${name}.webp`), bytes);
      sum += bytes.length;
      console.log(`item-${name}.webp  ${(bytes.length / 1024).toFixed(1)} KB`);
    }
    console.log(`${(sum / 1024).toFixed(1)} KB in all`);
    if (errors.length) throw Error(errors.join(" | "));
  } finally {
    await browser.close();
  }
})().catch((e) => (console.error(e.message), process.exit(1)));
