// Plays the page the way a visitor would: keys, mouse, menu, controller, touch.
// node tests/play.cjs [keys|mouse|eyes|close|camera|menu|character|show|gun|stance|wheel|climb|ammo|damage|triggers|pad|touch|hide|title|phone|death|load ...]   all of them by default
const { launch, open, entered, hands, check, done } = require("./browser.cjs");
const shots = process.env.OUT;
/** A controller that is not there. tap(button) presses it for a moment. */
const fake = () => {
  const pad = { id: "Xbox Wireless Controller", index: 0, connected: true, mapping: "standard", timestamp: 1, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  window.pad = pad;
  // A pad is read once a frame, and a busy machine draws few of them.
  const hold = async () => {
    await new Promise((r) => setTimeout(r, 120));
    for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
  };
  window.tap = async (i) => {
    pad.buttons[i] = { pressed: true, value: 1 };
    await hold();
    pad.buttons[i] = { pressed: false, value: 0 };
    await hold();
  };
  navigator.getGamepads = () => [pad];
};
/** Until everything that loads after the first picture is there. Before that a busy machine may stand still for seconds. */
const settled = async (page) => {
  await page.evaluate(() => drawing.whole);
  await page.waitForFunction(() => arms?.gun && drawing.prepared, null, { timeout: 180000, polling: 100 });
  await page.waitForTimeout(700);
};

/** As long as the gun and the breakables need where nothing finer is made ready. */
const settledOn = (page) => page.evaluate(() => drawing.whole).then(() => page.waitForFunction(() => arms?.gun, null, { timeout: 60000, polling: 100 }));

/** Which way her head, her chest and her hips are turned from the aim, and how far her arm is stretched. The resting pose looks along z. */
const looking = () => {
  const r = drawing.rig, yaw = posing ? posing.yaw : sight.yaw, turned = (name) => {
    const m = r.inverse, j = r.id[name], a = [m[j * 16 + 8], m[j * 16 + 9], m[j * 16 + 10]], [x, y] = [0, 1].map((k) => a.reduce((s, v, i) => s + r.world[j * 12 + k * 4 + i] * v, 0));
    return angle(Math.atan2(x, y) + me.yaw - yaw);
  };
  const at = (name) => r.spot(r.id[name]), far = (a, b) => Math.hypot(...at(a).map((v, i) => v - at(b)[i]));
  return [turned("Head"), turned("spine_03"), turned("pelvis"), far("upperarm_r", "hand_r") / (far("upperarm_r", "lowerarm_r") + far("lowerarm_r", "hand_r"))];
};

const parts = {
  /** Houses and decks leave when they cover the player, and only then. */
  async hide() {
    const { browser, page, errors } = await open({ viewport: { width: 640, height: 360 } });
    await page.evaluate(() => drawing.whole);
    const look = (r, deg, z, turn, dist, top) => page.evaluate(async ([r, a, z, turn, dist, top]) => {
      if (overhead) switchCamera();
      const p = polar(r, a, z);
      settle(p.x, p.y, cityNav.stand(p.x, p.y, z, 1.2) ?? z);
      Object.assign(state, { yaw: turn - a, dist, pitch: -0.62 });
      aim(0);
      if (top) { switchCamera(); zoom = 10 / viewSize(); fit(); }
      // Until nothing fades any more, however few pictures there are.
      const still = () => state.boom.toFixed(2) + drawing.houses.map((h) => h.gone.toFixed(2)) + drawing.blocks.map((b) => (b.hidden || 0).toFixed(2));
      let was = "";
      for (let i = 0; i < 24; i++) await new Promise(requestAnimationFrame);
      for (let i = 0, same = 0; i < 40 && same < 4; i++) {
        await new Promise((ok) => setTimeout(ok, 200));
        same = was === (was = still()) ? same + 1 : 0;
      }
      const v = top ? districtView : state, ahead = [Math.sin(v.yaw), Math.cos(v.yaw)],
        // How far beyond the player the nearest part of something is.
        beyond = (x, y, ex, ey) => (x - me.x) * ahead[0] + (y - me.y) * ahead[1] - Math.abs(ahead[0]) * ex - Math.abs(ahead[1]) * ey,
        near = drawing.houses.filter((h) => h.high > me.z + 1.2).sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[0];
      return {
        boom: state.boom, front: near.gone,
        storeys: drawing.blocks.filter((b) => b.house === near && b.z - b.ez > me.z + 1).map((b) => b.hidden),
        gone: drawing.houses.filter((h) => h.gone).length, lifted: drawing.blocks.filter((b) => !b.house && b.hidden).length,
        behind: drawing.blocks.filter((b) => !b.house && b.hidden && beyond(b.x, b.y, b.ex, b.ey) > 7).length,
      };
    }, [r, (deg * Math.PI) / 180, z, (turn * Math.PI) / 180, dist, top]);
    let s = await look(53.4, 268, 8.26, 25, 10);
    check("a house behind her keeps its storeys", s.storeys.length > 0 && s.front === 0 && s.storeys.every((h) => !h), JSON.stringify(s));
    for (const r of [54.2, 54.6, 54.9]) {
      s = await look(r, 272, 8.26, 35, 10);
      check(`and stays when she is under its signs, ${r} m out`, s.front === 0 && s.gone === 0 && s.boom > 9, JSON.stringify(s));
    }
    s = await look(54.9, 272, 8.26, 180, 7.5);
    check("with her back to it the camera stays with her", s.boom < 2 && s.front === 1 && s.storeys.every((h) => h === 1), JSON.stringify(s));
    s = await look(49.6, 22.5, 3.16, 30, 10, true);
    check("from above, what covers her leaves", s.gone > 0 && s.lifted > 0, JSON.stringify(s));
    check("and what is behind her stays", s.behind === 0);
    s = await look(53.4, 268, 8.26, 25, 10);
    check("everything comes back", s.gone === 0 && s.front === 0 && s.storeys.every((h) => !h), JSON.stringify(s));
    check("no errors", !errors.length, errors.join(" | "));
    await browser.close();
  },
  async keys() {
    const { browser, page, errors } = await open();
    const get = (f) => page.evaluate(f), wait = (ms) => page.waitForTimeout(ms);
    const where = () => get(() => [me.x, me.y]), gone = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    await wait(900);
    const seen = await get(() => ui.all().map(ui.name));
    check("only the menu icon is on the picture", seen.join() === "Menu", seen.join());
    const page_ = await get(() => [...document.body.children].filter((e) => !/^(CANVAS|SCRIPT)$/.test(e.tagName) && e.getBoundingClientRect().width > 1).length);
    check("and nothing but the canvas is in the page", page_ === 0);
    check("starts on the street", await get(() => !overhead));
    if (shots) await page.screenshot({ path: shots + "/play-start.png" });
    const a = await where();
    await page.keyboard.down("w");
    await wait(1500);
    const walk = await get(() => me.speed);
    await page.keyboard.down("Shift");
    await wait(900);
    const run = await get(() => me.speed);
    await page.keyboard.up("Shift");
    await page.keyboard.up("w");
    check("W walks", gone(a, await where()) > 1.5, gone(a, await where()).toFixed(1) + " m");
    check("walk by default, Shift runs", walk < 2 && run > 4, `${walk.toFixed(1)} and ${run.toFixed(1)} m/s`);
    const yaw = await get(() => state.yaw);
    await page.mouse.move(640, 360);
    await page.mouse.down({ button: "right" });
    await page.mouse.move(840, 360, { steps: 6 });
    await wait(300);
    const turned = (await get(() => state.yaw)) - yaw;
    await page.mouse.move(840, 0, { steps: 6 });
    await wait(700);
    const one = await get(() => state.pitch * 57.2958);
    await page.mouse.up({ button: "right" });
    await page.mouse.move(840, 10);
    await page.mouse.down({ button: "right" });
    await page.mouse.move(840, 719, { steps: 9 });
    await page.mouse.up({ button: "right" });
    await wait(900);
    const other = await get(() => state.pitch * 57.2958);
    check("holding the right button orbits", turned > 0.4, turned.toFixed(2));
    // In the open, so that no wall bends her way.
    await get(() => { const a = Math.PI / 3 + 0.35; settle(7.85 - 51 * Math.sin(a), 11.55 + 51 * Math.cos(a), 3.16); state.yaw = Math.PI / 2 - a; aim(0); });
    const way = () => get(() => Math.atan2(me.vx, me.vy));
    const bend = (p, q) => Math.abs(Math.atan2(Math.sin(p - q), Math.cos(p - q)));
    await page.mouse.move(640, 300);
    await page.keyboard.down("w");
    await wait(700);
    const straight = await way(), before = await get(() => state.yaw);
    await page.mouse.down();
    await page.mouse.move(840, 300, { steps: 6 });
    await wait(300);
    const aside = await way(), looked = (await get(() => state.yaw)) - before;
    await page.mouse.up();
    await wait(200);
    const kept = await way();
    await page.mouse.down({ button: "right" });
    await page.mouse.move(850, 300, { steps: 3 });
    await wait(700);
    const steered = await way(), camera = await get(() => state.yaw);
    await page.mouse.up({ button: "right" });
    await page.keyboard.up("w");
    check("left drag looks around and keeps her course", looked > 0.4 && bend(aside, straight) < 0.03 && bend(kept, straight) < 0.03, `camera ${looked.toFixed(2)}, course ${bend(kept, straight).toFixed(3)}`);
    check("right drag steers", bend(steered, straight) > 0.4 && bend(steered, camera) < 0.05, `${bend(steered, straight).toFixed(2)}, off camera ${bend(steered, camera).toFixed(3)}`);
    await wait(600);
    // On the way down a stair the last level floor is above her. The hem must not wait up there.
    const hem = await get(() => {
      const cloth = createDrape(drawing.rig), f = { ...me.pose(), ground: undefined, floor: me.z + 1.5 };
      let last;
      for (let i = 0; i < 60; i++) last = cloth(f, 1 / 60);
      return Math.max(...Array.from({ length: 32 }, (_, j) => last[(15 * 32 + j) * 4 + 2]));
    });
    check("her skirt hangs to her feet on a stair", hem < 0.35, `${(hem * 100).toFixed(0)} cm`);
    check("tilt stays within 30 to 60", [one, other].every((p) => -p > 29.9 && -p < 60.1), `${-one.toFixed(1)} and ${-other.toFixed(1)}`);
    for (let i = 0; i < 25; i++) await page.mouse.wheel(0, -400);
    await wait(700);
    const near = await get(() => state.boom);
    for (let i = 0; i < 40; i++) await page.mouse.wheel(0, 400);
    await wait(900);
    const far = await get(() => state.boom);
    check("distance is limited", near > 1.6 && near < 2.3 && far > 2.3 && far < 10.1, `${near.toFixed(1)} to ${far.toFixed(1)} m`);
    await page.keyboard.press("Space");
    await wait(250);
    check("Space jumps", await get(() => me.airborne || me.hop > 0));
    await wait(900);
    check("keys: no errors", !errors.length, errors.join(" | "));
    await browser.close();
  },
  /** The other views, the free camera, a lift and the failing lamps. */
  async camera() {
    const { browser, page, errors } = await open();
    const get = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
    await wait(900);
    await page.keyboard.press("v");
    await wait(600);
    check("V looks through the walker's eyes", await get(() => ownEyes() && state.boom < 0.7));
    await page.keyboard.press("v");
    await page.keyboard.press("c");
    await wait(300);
    check("C goes overhead", await get(() => overhead));
    // The free camera leaves her standing, flies where it looks and stays inside the city.
    for (const from of ["overhead", "street"]) {
      await get((way) => { flying && land(); if (overhead !== (way === "overhead")) switchCamera(); }, from);
      await wait(300);
      const view = await get(() => ({ v: { ...(overhead ? districtView : state) }, me: [me.x, me.y, me.z] }));
      await page.keyboard.press("n");
      await wait(200);
      const start = await get(() => ({ ...flight }));
      await page.keyboard.down("w");
      await page.waitForFunction((a) => Math.hypot(flight.x - a.x, flight.y - a.y, flight.z - a.z) > 1.6, start, { timeout: 15000, polling: 30 }).catch(() => {});
      await page.keyboard.up("w");
      const end = await get(() => ({ ...flight, me: [me.x, me.y, me.z] }));
      const run = [end.x - start.x, end.y - start.y, end.z - start.z], far = Math.hypot(...run),
        p = Math.cos(start.pitch), line = [Math.sin(start.yaw) * p, Math.cos(start.yaw) * p, Math.sin(start.pitch)];
      const straight = run.reduce((a, v, i) => a + v * line[i], 0) / far;
      check(`N frees the camera from the ${from} view`, far > 1.5 && straight > 0.999, `${far.toFixed(1)} m`);
      check("she stays where she is", Math.hypot(...end.me.map((v, i) => v - view.me[i])) < 0.02);
      await page.keyboard.press("n");
      await wait(400);
      check("N goes back", await get((way) => !flying && overhead === (way === "overhead"), from));
    }
    await page.keyboard.press("n");
    await get(() => ((airspeed = 40), (flight.pitch = 1.5)));
    await page.keyboard.down("Shift");
    await page.keyboard.down("w");
    // A slow machine draws few pictures, and she flies no more than a step in each.
    const there = (f) => page.waitForFunction(f, null, { timeout: 15000, polling: 100 }).catch(() => {});
    await there(() => flight.z > 50);
    await wait(600);
    const top = await get(() => flight.z);
    await get(() => (flight.pitch = 0));
    await there(() => Math.hypot(flight.x - 7.85, flight.y - 11.55) > 75);
    await wait(600);
    await page.keyboard.up("w");
    await page.keyboard.up("Shift");
    const edge = await get(() => Math.hypot(flight.x - 7.85, flight.y - 11.55));
    check("the free camera stays inside the city", top > 50 && top <= 56 && edge <= 76.01, `${top.toFixed(0)} m up, ${edge.toFixed(0)} m out`);
    await get(() => findHer());
    check("R finds her", await get(() => Math.abs(angle(Math.atan2(me.x - flight.x, me.y - flight.y) - flight.yaw)) < 0.01));
    await page.keyboard.press("Space");
    check("her own keys rest meanwhile", await get(() => !me.airborne && !me.hop));
    // A slow moment in the air must not leave the street blurred.
    const sharp = await get(() => {
      land();
      const before = drawing.info().quality;
      takeOff();
      for (let i = 0; i < 300; i++) drawing.pace(120);
      const air = drawing.info().quality;
      land();
      return [before, air, drawing.info().quality];
    });
    check("landing brings the resolution back", sharp[2] === sharp[0] && sharp[1] <= sharp[0], sharp.map((q) => q.toFixed(2)).join(", "));
    await get(() => ((airspeed = 5), overhead || switchCamera()));
    await page.keyboard.press("c");
    // A lift, by its prompt.
    await get(() => {
      const p = cityNav.shafts.find((s) => s.length > 1)[0];
      settle(p.x, p.y, p.z);
    });
    await wait(500);
    const [text, z] = await get(() => [ui.words(), me.z]);
    if (shots) await page.screenshot({ path: shots + "/play-prompt.png" });
    await page.keyboard.press("e");
    await wait(2300);
    check("E takes the lift", /Lift to/.test(text) && Math.abs((await get(() => me.z)) - z) > 1, text.replace(/\s+/g, " "));
    // Ten minutes of every failing lamp: count swings of a tenth or more.
    const lamps = await get(() => {
      let most = 0, dips = 0;
      district.faulty.forEach((_, i) => {
        const swings = [];
        let low = 1, high = 0, way = 0;
        for (let t = 0; t < 600; t += 1 / 60) {
          const k = drawing.temper(i, t);
          low = Math.min(low, k);
          high = Math.max(high, k);
          if (way >= 0 && k < high - 0.1) (way = -1), (low = k), swings.push(t);
          else if (way <= 0 && k > low + 0.1) (way = 1), (high = k), swings.push(t);
        }
        dips += swings.length / 2;
        swings.forEach((t, n) => (most = Math.max(most, swings.slice(n).filter((s) => s < t + 1).length)));
      });
      return [most / 2, dips / district.faulty.length / 10];
    });
    check("no lamp flashes fast", lamps[0] <= 1.5 && lamps[1] > 0.5, `at most ${lamps[0]} in a second, ${lamps[1].toFixed(1)} a minute`);
    check("camera: no errors", !errors.length, errors.join(" | "));
    await browser.close();
  },
  /** The title: a bar that tells the truth, a fade, and nothing left to make after it. */
  async title() {
    const { browser, page, errors } = await launch({
      prepare: () => {
        window.seen = { bar: [], words: "", faded: 0, late: [], stops: [] };
        const link = WebGL2RenderingContext.prototype.linkProgram;
        WebGL2RenderingContext.prototype.linkProgram = function (p) {
          try {
            if (front.there) seen.late.push(Error().stack.split("\n").slice(2, 4).join(" "));
          } catch {}
          return link.call(this, p);
        };
        let last = performance.now();
        requestAnimationFrame(function look(now) {
          requestAnimationFrame(look);
          try {
            if (front.there) now - last > 250 && seen.stops.push(Math.round(now - last));
            else {
              if (front.part !== seen.bar.at(-1)) seen.bar.push(front.part);
              if (front.part > 0.2 && front.part < 0.6) seen.words = [ui.words()].flat().join(" ").replace(/\s+/g, " ").trim();
              if (front.full) seen.faded ||= now;
            }
            if (front.there) seen.there ||= now;
          } catch {}
          last = now;
        });
      },
    });
    await page.goto(process.env.URL || "http://localhost:8000/");
    await entered(page);
    const crates = await page.evaluate(() => damage.look.there && !damage.book.left);
    await page.waitForTimeout(12000);
    const { bar, words, faded, there, late, stops } = await page.evaluate(() => seen),
      come = await page.evaluate(() => front.come());
    check("the title names the game and its version", /^spire arcana technical demo \d+\.\d+\.\d+$/i.test(words), words);
    check("the bar fills in many small steps and never goes back", bar.length > 25 && bar.every((b, i) => !i || b > bar[i - 1]), `${bar.length} steps, the largest ${Math.max(...bar.map((b, i) => b - (bar[i - 1] ?? 0))).toFixed(2)}`);
    check("it is full when the title goes", bar.at(-1) > 0.995, bar.at(-1).toFixed(3));
    check("it counts on as many programs as there are", Math.abs(come.linked / come.expected - 1) < 0.06, `${come.linked} of ${come.expected}`);
    check("the words fade before the city shows", there - faded > 600, `${Math.round(there - faded)} ms`);
    check("no program is made after the title", !late.length, late.join(" "));
    check("nothing stands still for long after it", stops.length < 4, `longer than 250 ms: ${stops.join(", ") || "none"}`);
    check("crates and barrels are there from the start", crates, `${crates}`);
    check("no errors on the way in", !errors.length && !(await page.evaluate(() => canvas.getContext("webgl2").getError())), errors.join(" | "));
    await browser.close();
  },
  /** A telephone gets smaller pictures. */
  async phone() {
    const asked = [];
    const { browser, page, errors } = await open({
      viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true,
      before: (page) => page.on("request", (r) => asked.push(new URL(r.url()).pathname)),
    });
    await settledOn(page);
    const pictures = asked.filter((a) => /\/(surface-|arms-.*webp|sable-body)/.test(a));
    check("every large picture comes at half the width", pictures.length === 28 && pictures.every((a) => a.includes("/small/")), `${pictures.length}, ${pictures.filter((a) => !a.includes("/small/"))}`);
    check("what it can do without stays away", !asked.some((a) => a.includes("heading")));
    check("she and her gun are there", await page.evaluate(() => !!drawing.sable() && !!arms.gun));
    await page.waitForTimeout(1500);
    if (shots) await page.screenshot({ path: shots + "/phone.png" });
    check("telephone: no errors", !errors.length && !(await page.evaluate(() => canvas.getContext("webgl2").getError())), errors.join(" | "));
    await browser.close();
  },
  /** A page that died for want of memory comes back with less, and stops when that is no use. */
  async death() {
    const died = (n) => `if (!sessionStorage.getItem("spire.runs")) sessionStorage.setItem("spire.runs", JSON.stringify({ open: true, died: Array(${n}).fill(Date.now() - 20000) }))`;
    await Promise.all([
      (async () => {
        const { browser, page, errors } = await open({ prepare: died(1) });
        check("after two it does without her finer self", await page.evaluate(() => lean === 2 && !drawing.sable() && !!me));
        check("and has its crates", await page.evaluate(() => damage.look.there && !damage.book.left));
        await page.reload();
        check("whoever leaves and returns did not die", await page.evaluate(() => JSON.parse(sessionStorage.getItem("spire.runs")).died.length === 2));
        check("lean: no errors", !errors.length, errors.join(" | "));
        await browser.close();
      })(),
      (async () => {
        const { browser, page } = await launch({ prepare: died(2) });
        await page.goto(process.env.URL || "http://localhost:8000/");
        const said = await page.waitForFunction(() => { try { return front.trouble; } catch { return ""; } }, null, { timeout: 30000, polling: 100 }).then((h) => h.jsonValue());
        check("after three it says so", /memory/.test(said), said);
        check("and the next visit starts afresh", await page.evaluate(() => !JSON.parse(sessionStorage.getItem("spire.runs")).died.length));
        await browser.close();
      })(),
    ]);
  },
  async load() {
    // Every file fails once. The city must still be whole.
    const seen = new Set();
    let broken = 0;
    const { browser, page, errors } = await open({
      before: (page) =>
        page.route(/\/(js|ui|data|fonts)\//, (route) => {
          const url = route.request().url();
          if (seen.has(url)) return route.continue();
          seen.add(url);
          broken++;
          return route.abort("connectionreset");
        }),
    });
    await page.evaluate(() => drawing.whole);
    const real = errors.filter((e) => !/Failed to load resource/.test(e));
    check("the city loads over a broken connection", broken > 30 && !real.length, `${broken} files failed once ${real.join(" | ")}`);
    await browser.close();
  },
  async menu() {
    const { browser, page, errors } = await open();
    const get = (f) => page.evaluate(f), wait = (ms) => page.waitForTimeout(ms);
    const press = async (...keys) => {
      for (const k of keys) await page.keyboard.press(k);
      await wait(60);
    };
    const { click, has, focus } = hands(page);
    const title = () => get(() => menu.page() && ui.words().includes(menu.page()) && menu.page());
    await wait(500);
    await click("Menu");
    await wait(400);
    check("the icon opens the drawer", (await title()) === "Lowtown");
    if (shots) await page.screenshot({ path: shots + "/menu.png" });
    const still = await get(() => [me.x, me.y].join());
    await page.keyboard.down("w");
    await wait(500);
    await page.keyboard.up("w");
    check("no walking while it is open", still === (await get(() => [me.x, me.y].join())));
    for (const name of ["Directory", "Graphics", "Sound", "Gameplay", "Controls", "Credits", "Developer", "Poses", "Rig", "Views"]) {
      const from = await title();
      await click(name);
      await wait(120);
      const wide = await get(() => Math.max(...ui.all().map((n) => n.ax + n.w)));
      check(name + " opens", (await title()) === name && wide <= 400, wide > 400 ? wide + " px wide" : "");
      if (shots) await page.screenshot({ path: `${shots}/menu-${name.toLowerCase()}.png` });
      if (name === "Developer") continue; // the last three lie below it
      await press("Escape");
      check(name + " goes back", (await title()) === from && (await focus()) === name);
    }
    // The guide to every component lies one row away.
    await click("Components");
    await page.waitForFunction(() => window.guide && ui.words().includes("Palette") || window.guide, null, { timeout: 5000 });
    await wait(300);
    await click("Slots");
    check("the component guide opens in the game", /Drag/.test(await get(() => ui.words())));
    await click("Close the guide");
    check("and closes", !(await has("Slots")) && (await has("Menu")));
    // By keyboard alone: Graphics, then the second row, stepped right.
    await get(() => menu.open("Graphics"));
    await press("ArrowDown", "ArrowRight");
    check("arrows change a setting", (await get(() => settings.resolution)) === 0.5 && (await get(() => settings.quality)) === "custom");
    await press("ArrowUp", "ArrowRight");
    for (const q of ["low", "ultra"]) {
      await page.evaluate((v) => menu.change({ quality: v }), q);
      await wait(500);
      const r = await get(() => ({ err: canvas.getContext("webgl2").getError(), ...drawing.info() }));
      check(`quality ${q}`, !r.err, `${r.width}x${r.height}, ${r.count} blocks`);
    }
    await page.evaluate(() => menu.change({ quality: "auto" }));
    const offered = [];
    for (const name of ["Poses", "Gameplay", "Controls"]) offered.push(await page.evaluate((n) => (menu.open(n), ui.words()), name));
    check("the hand lamp is no menu matter", !/lamp/i.test(offered.join()));
    await get(() => menu.open("Views"));
    const ways = [];
    for (const way of ["Above", "Free", "Street"]) {
      await click(way, "radio");
      ways.push(await get(() => ui.find("Camera").p.value + " " + (flying ? "free" : overhead ? "overhead" : "street")));
    }
    check("the menu picks the camera", ways.join() === "Above overhead,Free free,Street street", ways.join());
    await click("Levels", "combobox");
    await click("The Gallery", "option");
    check("a list picks the level", await get(() => overhead && level === 2 && menu.page() === "Views"));
    await get(() => (showLevel(null), switchCamera()));
    // Sound by slider
    await get(() => menu.open("Sound"));
    await press("ArrowDown", "ArrowLeft", "ArrowLeft");
    check("arrows move a slider", Math.abs((await get(() => sound.levels.music)) - 0.55) < 0.001, String(await get(() => sound.levels.music)));
    // Rebinding: jump on J, and J's former owner swaps.
    await get(() => menu.open("Controls"));
    await click("Jump");
    await press("q");
    check("a key can be changed", await get(() => input.keys.jump === "KeyQ" && input.keys.roll === "Space"));
    await wait(400);
    await press("Escape", "Escape");
    check("Escape leaves", (await title()) === null);
    await page.reload();
    await entered(page);
    check("settings and keys are kept", await get(() => input.keys.jump === "KeyQ" && Math.abs(settings.music - 0.55) < 0.001));
    await wait(400);
    await press("q");
    await wait(200);
    check("the new key works", await get(() => me.airborne || me.hop > 0));
    // The directory leads somewhere.
    await press("g");
    await wait(200);
    await page.keyboard.type("no such door");
    await wait(100);
    const none = (await get(() => ui.words())).includes("No results");
    await press("Control+a");
    await page.keyboard.type("12 quay");
    await wait(100);
    const goal = await get(() => ui.all().filter((n) => n.p.role === "button" && !n.p.skip).map(ui.name).join());
    check("the directory looks things up", none && goal === "12 Quayside", goal);
    await press("Enter");
    await wait(300);
    check("the directory plans a route", await get(() => !!journey && !menu.page()), goal);
    if (shots) { await wait(600); await page.screenshot({ path: shots + "/route.png" }); }
    await press("Escape");
    await wait(300);
    if (shots) await page.screenshot({ path: shots + "/menu-route.png" });
    await click("Walk there");
    const a = await get(() => [me.x, me.y]);
    await wait(2500);
    check("and walks it", await page.evaluate((a) => journey?.auto && Math.hypot(me.x - a[0], me.y - a[1]) > 1, a));
    await press("Escape");
    await click("Skip to the door");
    check("or skips it", await get(() => !journey));
    // A click on the city shuts the drawer, a drag does not.
    await wait(400);
    await click("Menu");
    await page.mouse.move(900, 300);
    await page.mouse.down();
    await page.mouse.move(1000, 320, { steps: 4 });
    await page.mouse.up();
    const kept = await title();
    await page.mouse.click(900, 300);
    check("a click on the city shuts it", kept === "Lowtown" && (await title()) === null);
    check("menu: no errors", !errors.length, errors.join(" | "));
    await browser.close();
  },
  /** What she wears: by key, by mouse, by hand, and kept. */
  async character() {
    const { browser, page, errors } = await open({ viewport: { width: 1440, height: 860 }, items: true });
    check("Sable herself is there", await page.evaluate(() => !!drawing.sable()));
    // How far the hem of her skirt is from her middle.
    await page.evaluate(() => (window.hem = () => {
      const { nets, cloth } = drawing.sable().view.garments, m = nets.find((m) => m.name === "skirt") || nets[0], from = m.first + (m.rows - 1) * m.cols;
      let far = 0;
      for (let i = from; i < from + m.cols; i++) far += Math.hypot(cloth.p[i * 3], cloth.p[i * 3 + 1]) / m.cols;
      return far;
    }));
    const get = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms), { at, click, focus } = hands(page);
    const press = async (...keys) => {
      for (const k of keys) await page.keyboard.press(k), await wait(70);
    };
    const worn = () => get(() => character.worn);
    const drag = async (from, to, look) => {
      const a = await at(from, "slot"), b = await at(to, "slot");
      await page.mouse.move(a.x, a.y);
      await page.mouse.down();
      await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 5 });
      await page.mouse.move(b.x, b.y, { steps: 4 });
      await wait(150);
      if (shots && look) await page.screenshot({ path: `${shots}/${look}.png` });
      await page.mouse.up();
      await wait(100);
    };
    await wait(500);
    await press("i");
    await wait(900);
    check("I opens the character screen", (await focus()) === "Main weapon" && (await get(() => ui.words().includes("Sable Marrow"))));
    // She stands in the middle of the picture, whole, and faces it.
    const seen = await get(() => {
      const v = character.look(0), s = Math.sin(v.yaw), c = Math.cos(v.yaw), p = [Math.sin(v.pitch), Math.cos(v.pitch)];
      const on = (z) => { const d = [me.x - v.x, me.y - v.y, me.z + z - v.z], a = d[0] * s + d[1] * c, far = a * p[1] + d[2] * p[0]; return [0.5 + ((d[0] * c - d[1] * s) / far) * v.zoom * innerHeight / innerWidth / 2, 0.5 - ((d[2] * p[1] - a * p[0]) / far) * v.zoom / 2]; };
      return { feet: on(0), head: on(1.8), front: Math.cos(v.yaw - me.yaw) };
    });
    check("she stands whole in the middle", Math.abs(seen.head[0] - 0.5) < 0.02 && seen.head[1] > 0.02 && seen.feet[1] < 0.95 && seen.front < -0.5, JSON.stringify(seen));
    if (shots) await page.screenshot({ path: shots + "/character.png" });
    await press("ArrowDown", "ArrowDown", "ArrowDown", "Enter");
    // The spares come out a frame later, and a busy machine draws few of them.
    await page.waitForFunction(() => ui.focused && ui.name(ui.focused) !== "Other hand", null, { timeout: 10000 }).catch(() => {});
    check("a place opens its spares", (await focus()) === "Watch baton", await focus());
    await press("ArrowRight", "ArrowRight");
    const lamp = await focus();
    await press("Enter");
    check("the lamp goes into her other hand and lights", lamp === "Hand lamp" && (await worn()).off === "lamp" && (await get(() => lampInHand)), lamp);
    await page.waitForFunction((n) => ui.focused && ui.name(ui.focused) === n, "Other hand", { timeout: 10000 }).catch(() => {});
    check("the focus is back on the place", (await focus()) === "Other hand");
    await press("Delete");
    check("Delete puts it away", !(await worn()).off && !(await get(() => lampInHand)));
    await click("Main weapon", "slot");
    check("a click on what she wears shows it large", await get(() => showcase.shown === "dagger" && character.worn.main === "dagger"));
    await click("Boat hook", "slot");
    await click("Equip");
    await press("Escape");
    await wait(300);
    check("a pole takes both hands", (await worn()).main === "hook" && (await get(() => ui.find("Other hand", "slot").p.value === "Boat hook")));
    await click("Body, clothing", "slot");
    await press("Escape");
    await wait(300);
    await press("Delete");
    check("Delete empties any place", !(await worn()).outfit);
    await press("e");
    await wait(300);
    check("E shows what she carries", await get(() => ui.words().toLowerCase().includes("papers and keys")));
    await drag("Shift cap", "Head, clothing", "character-drag");
    check("a hat dragged to her head is worn", (await worn()).hat === "cap2");
    await drag("Reading glasses", "Feet, clothing", "character-drag-bad");
    check("glasses are no shoes", (await worn()).shoes === "boots" && (await worn()).hat === "cap2");
    await drag("Head, clothing", "Head, armour");
    check("a hat is no helmet", !(await worn()).head && (await worn()).hat === "cap2");
    await drag("Head, clothing", "Gilt dagger");
    check("dragged to the bag it comes off", !(await worn()).hat);
    await click("Waist, clothing", "slot", { button: "right" });
    check("without a belt there are four pockets", await get(() => !character.worn.belt && character.worn.p2 === "vial" && !!ui.find("Pocket 4", "slot")));
    await click("Rope belt", "slot", { button: "right" });
    check("a belt sets how many", await get(() => character.worn.belt === "rope" && !!ui.find("Pocket 2", "slot") && !ui.find("Pocket 3", "slot")));
    const turned = await get(() => [me.yaw, character.look(0).yaw, hem()]);
    // Look at every frame from here on, a check between two of them would come too late.
    await get(() => { window.most = [0, 0]; requestAnimationFrame(function see() { most = [Math.max(most[0], Math.abs(me.spin)), Math.max(most[1], hem())]; requestAnimationFrame(see); }); });
    await page.mouse.move(640, 560);
    await page.mouse.down();
    await page.mouse.move(980, 560, { steps: 6 });
    await page.mouse.up();
    const loose = await get(() => me.yaw);
    await page.waitForFunction(() => me.spin === 0, null, { timeout: 12000 }).catch(() => {});
    await wait(1500);
    const [yaw, eye, out, most] = await get(() => [me.yaw, character.look(0).yaw, hem(), window.most]);
    check("a drag turns her, not the camera", yaw - turned[0] > 0.6 && Math.abs(eye - turned[1]) < 1e-6, (yaw - turned[0]).toFixed(2));
    check("let go she turns on, and comes to rest", yaw - loose > 0.3 && (await get(() => me.spin === 0)), (yaw - loose).toFixed(2));
    check("her skirt flies out and falls back", most[1] > turned[2] + 0.04 && Math.abs(out - turned[2]) < 0.015, [turned[2], most[1], out].map((v) => v.toFixed(3)).join(" "));
    await press("Escape");
    check("Escape leaves", await get(() => !character.open));
    await page.reload();
    await entered(page);
    check("what she wears is kept", await get(() => character.worn.main === "hook" && character.worn.belt === "rope" && !character.worn.hat));
    // What an earlier version kept, when a coat, a face and a belt had places of their own.
    await get(() => localStorage.setItem("lowtown.worn", JSON.stringify({ dress: "frock", main: "baton", body: "jack", belt: "rope", hat: "veil", face: "mask", coat: "greatcoat", shoes: "clogs", p1: "vial", p3: "bandage" })));
    await page.reload();
    await entered(page);
    check("older clothes find their new places", JSON.stringify(await worn()) === JSON.stringify({ outfit: "frock", main: "baton", body: "jack", belt: "rope", hat: "veil", shoes: "clogs", p1: "vial" }), JSON.stringify(await worn()));
    check("character: no errors", !errors.length, errors.join(" | "));
    await browser.close();
  },
  /** The game's own things: what she starts in, off and on again, and a lamp to carry. */
  async own() {
    // What someone kept before there were clothes, with things that are gone.
    const { browser, page, errors } = await open({ viewport: { width: 1440, height: 860 }, prepare: () => localStorage.getItem("lowtown.worn") ?? localStorage.setItem("lowtown.worn", JSON.stringify({ main: "dagger", hat: "cloche", p1: "vial" })) });
    const get = (f, a) => page.evaluate(f, a), { click, has } = hands(page), worn = () => get(() => Object.values(character.worn).sort().join(" ")),
      show = async () => (await get(() => character.show()), await page.waitForTimeout(700));
    await show();
    const clothes = { Body: "The Apocathary Suit", Waist: "Double Strap Belt", Feet: "Heeled Combat Boots" };
    const armed = { "Main weapon": "Škorpion vz. 61", "Pocket 1": "Magazine, 20 rounds", "Pocket 2": "Magazine, 10 rounds", "Pocket 3": "Cartridges, box of 50" }, ALL = "cartridgebox heels magazine10 magazine20 magazine20b skorpion straps suit", BARE = "cartridgebox magazine10 magazine20 magazine20b skorpion";
    const names = ["Sidearm", "Blade", "Other hand", ...["Head", "Body", "Arms", "Legs"].map((n) => n + ", armour"), ...["Head", "Neck", "Hands", "Legs", "Ring"].map((n) => n + ", clothing"), "Pocket 4"];
    const full = await get((names) => names.filter((n) => ui.find(n, "slot")?.p.value !== "empty"), names);
    check("every other place is there and empty", !full.length, full.join(", "));
    const on = await get((c) => Object.entries(c).filter(([n, v]) => ui.find(n + ", clothing", "slot")?.p.value !== v).map(([n]) => n), clothes);
    check("she starts in her suit, belt and boots", !on.length && (await worn()) === ALL, on.join(", "));
    const has_ = await get((c) => Object.entries(c).filter(([n, v]) => ui.find(n, "slot")?.p.value !== v).map(([n]) => n), armed);
    check("with a gun, two magazines and a box", !has_.length, has_.join(", "));
    const drawn = () => get(() => { const { width } = drawing.info(), c = document.querySelector("canvas"); return width / c.width; });
    await get(() => drawing.set({ resolution: 0.6 }));
    const close = await drawn();
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => Math.abs(drawing.info().width / document.querySelector("canvas").width - 0.6) < 0.01, null, { timeout: 8000 }).catch(() => {});
    check("she is drawn in full here, whatever the street has", close >= 1 && Math.abs((await drawn()) - 0.6) < 0.01, `${close.toFixed(2)} and ${(await drawn()).toFixed(2)}`);
    await get(() => drawing.set({ resolution: 0 }));
    await show();
    if (shots) await page.screenshot({ path: shots + "/own.png" });
    await click("Head, clothing", "slot");
    check("a place nothing fits stays shut", await get(() => !ui.all().some((n) => n.p.role === "slot" && n.p.on)));
    for (const [place, thing] of Object.entries(clothes)) {
      await click(place + ", clothing", "slot", { button: "right" });
      const off = await get((n) => ui.find(n, "slot").p.value === "empty", place + ", clothing"), left = await worn();
      if (place === "Body" && shots) await page.screenshot({ path: shots + "/own-body.png" });
      await click(place + ", clothing", "slot");
      // What opens for the spare under the pointer must not move it from under there.
      const at = () => get((n) => { const { ax, ay } = ui.find(n, "slot").memo.node; return [ax, ay].map(Math.round).join(); }, thing), was = await at();
      const { ax, ay, w, h } = await get((n) => { const { ax, ay, w, h } = ui.find(n, "slot").memo.node; return { ax, ay, w, h }; }, thing);
      await page.mouse.move(ax + w / 2, ay + h / 2);
      await page.waitForTimeout(250);
      check(place + ": the spare stays where it is", (await at()) === was, was);
      await click(thing, "slot");
      check(thing + " comes off and goes on again", off && left.split(" ").length === 7 && (await worn()) === ALL, left);
    }
    await click("Main weapon", "slot", { button: "right" });
    const without = await get(() => !arms.ready);
    await click("Main weapon", "slot");
    await click(armed["Main weapon"], "slot");
    check("the gun comes off and goes on again", without && (await get(() => arms.ready)) && (await worn()) === ALL);
    for (const place in clothes) await click(place + ", clothing", "slot", { button: "right" });
    check("all three come off", (await worn()) === BARE && (await get(() => Object.values(character.dressed).every((v) => !v))));
    if (shots) await page.screenshot({ path: shots + "/own-off.png" });
    await page.reload();
    await entered(page);
    check("what is off stays off", (await worn()) === BARE);
    await show();
    await page.keyboard.press("e");
    await page.waitForTimeout(300);
    if (shots) await page.screenshot({ path: shots + "/own-carried.png" });
    for (const thing of Object.values(clothes)) await click(thing, "slot", { button: "right" });
    check("and on again from what she carries", (await worn()) === ALL && (await get(() => Object.values(character.dressed).every((v) => v))));
    await click("Hand lamp", "slot", { button: "right" });
    check("the lamp is carried and lights in her other hand", await get(() => character.worn.off === "lamp" && lampInHand));
    check("nothing is left to carry", !(await has("Hand lamp", "slot")) || (await get(() => ui.find("Other hand", "slot").p.value)) === "Hand lamp");
    check("own: no errors", !errors.length, errors.join(" | "));
    await browser.close();
  },
  /** What shots do: a lamp goes out, a crate falls apart and is no longer in her way, walls keep marks, and all of it can be mended. */
  async damage() {
    // A shader that draws for the first time stops the picture, for seconds on some computers. All of them have to draw behind the title.
    const prepare = () => {
      const P = WebGL2RenderingContext.prototype, seen = new WeakSet(), use = P.useProgram;
      let now = null;
      window.late = [];
      P.useProgram = function (p) { now = p; return use.call(this, p); };
      for (const f of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced"]) {
        const draw = P[f];
        P[f] = function (...a) {
          if (now && !seen.has(now)) seen.add(now), typeof front !== "undefined" && front.there && late.push(window.doing || "walking");
          return draw.apply(this, a);
        };
      }
    };
    const { browser, page, errors } = await open({ viewport: { width: 640, height: 400 }, prepare });
    const get = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
    const until = (f, ms = 20000) => page.waitForFunction(f, null, { timeout: ms, polling: 50 }).then(() => true, () => false);
    await settled(page);
    check("everything that can break is ready", (await until(() => !!damage, 60000)) && (await get(() => damage.props.list.length > 40)), await get(() => damage.props.list.length));
    await get(() => { window.broke = []; damage.on((name) => broke.push(name)); me.x = -0.9; me.y = -2.2; me.yaw = state.yaw = -1.5; });
    await wait(400);
    /** A shot from where she stands. */
    const shoot = (at) => get((at) => { const from = [me.x, me.y, me.ground + 1.5], d = at.map((v, i) => v - from[i]), l = Math.hypot(...d); return damage.shot(from, d.map((v) => v / l))?.on; }, at);
    const lit = () => get(() => drawing.city.burners.length), before = await lit();
    await shoot([-4.56, -2.18, 2.0]);
    check("a lamp goes out", (await until(() => damage.relight.lamps.some((l) => l.out))) && (await lit()) < before && (await get(() => broke.includes("lamp.burst"))), `${before} ${await lit()}`);
    check("a wall keeps a mark", /brick|stone/.test(await shoot([-4.9, 0.4, 1.2])) || (await get(() => damage.marksOf.list.length > 0)), await get(() => damage.marksOf.list.length));
    const crate = await get(() => { const p = damage.props.list.filter((p) => p.kind === "crate" && Math.abs(p.at[2] - me.ground) < 0.2).sort((a, b) => Math.hypot(a.at[0] - me.x, a.at[1] - me.y) - Math.hypot(b.at[0] - me.x, b.at[1] - me.y))[0]; return { i: p.index, at: p.at, size: p.size }; });
    const stands = () => get(({ at }) => cityNav.stand(at[0], at[1], at[2] + 0.2, 0.6), crate);
    check("a crate stands in her way", (await stands()) === null);
    for (let n = 0; n < 60 && !(await get((i) => damage.props.list[i].opened, crate.i)); n++) {
      await shoot(crate.at.map((v, k) => v + (k === 2 ? crate.size[2] * (0.15 + 0.7 * ((n * 0.37) % 1)) : (((n * 0.61) % 1) - 0.5) * crate.size[k] * 0.9)));
      await wait(60);
    }
    check("a crate falls apart", (await get((i) => damage.props.list[i].opened, crate.i)) && (await get(() => broke.includes("crate.break"))), await get(() => [...new Set(broke)].join(" ")));
    check("and is out of her way", (await stands()) !== null);
    check("no shader was new to any of it", await get(() => !late.length), await get(() => late.length));
    if (shots) await page.screenshot({ path: shots + "/damage.png" });
    await get(() => menu.open("Developer"));
    await wait(400);
    await hands(page).click("Mend what is broken", "button").catch(() => hands(page).click("Mend what is broken"));
    check("all of it is mended", await until(() => !damage.props.list.some((p) => p.opened) && !damage.relight.lamps.some((l) => l.out) && !damage.marksOf.list.length));
    check("the lamps burn and the crate is back", (await lit()) === before && (await stands()) === null, `${before} ${await lit()}`);
    check("damage: no errors", !errors.length, errors.join(" | "));
    await browser.close();
  },
  /** A thing shown large: opened, turned, moved, brought near, equipped, closed. */
  async show() {
    const { browser, page, errors } = await open({ viewport: { width: 1440, height: 860 }, prepare: fake });
    const get = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms), { at, click, focus, has } = hands(page), lies = () => get(() => showcase.state);
    const until = (f, a, ms = 30000) => page.waitForFunction(f, a, { timeout: ms, polling: 50 }).then(() => true, () => false);
    const there = (id) => until((id) => { const s = showcase.state; return s.id === id && s.now === id && s.solid === 1 && s.fade === 1 && !s.home && s.round >= 16; }, id), gone = () => until(() => !showcase.shown && showcase.state.fade === 0, null, 20000);
    const drag = async (from, to, button = "left") => {
      await page.mouse.move(...from);
      await page.mouse.down({ button });
      for (let i = 1; i <= 8; i++) await page.mouse.move(from[0] + ((to[0] - from[0]) * i) / 8, from[1] + ((to[1] - from[1]) * i) / 8), await wait(30);
      await page.mouse.up({ button });
    };
    await get(() => character.show());
    // The last programs are made while nothing moves, and until then a slow computer may stand still for seconds.
    await settled(page);
    const before = await get(() => JSON.stringify(character.worn));
    check("nothing of it is there before", await get(() => !ui.painter.kept && !showcase.still && showcase.stage.size[0] === 1));

    await click("Main weapon", "slot");
    check("a click shows the gun large", (await there("skorpion")) && (await has("Unequip")) && (await get(() => ui.words().includes("Škorpion vz. 61"))), JSON.stringify(await lies()));
    check("what she wears stays as it was", (await get(() => JSON.stringify(character.worn))) === before);
    const [x, y] = await get(() => { const [w, h] = ui.size; return [(w - 200) / 2, h * 0.49]; });
    check("it can be seen, and not where it is not", await get(([x, y]) => { const k = showcase.stage.size[0] / ui.size[0]; return showcase.stage.covered(x * k, y * k) && !showcase.stage.covered(20, 20); }, [x, y]));
    check("the city behind it rests", await get(async () => { const n = drawing.info().frame ?? 0; await new Promise((ok) => setTimeout(ok, 300)); return showcase.still && (drawing.info().frame ?? 0) === n; }));
    if (shots) await page.screenshot({ path: shots + "/show-gun.png" });
    const a = await lies();
    await drag([x, y], [x + 160, y + 30]);
    const b = await lies();
    await wait(1800);
    await there("skorpion");
    let c = await lies(), on = c.yaw - b.yaw;
    check("a drag turns it, both ways", b.id && b.yaw - a.yaw > 0.5 && b.pitch - a.pitch > 0.1 && b.zoom === 1, `${(b.yaw - a.yaw).toFixed(2)} ${(b.pitch - a.pitch).toFixed(2)}`);
    // A machine that stands still between the last move and letting go gives it no swing.
    for (let i = 0; i < 4 && !(on > 0); i++) {
      await drag([x, y], [x + 160, y]);
      const from = await lies();
      await wait(1800);
      await there("skorpion");
      on = (c = await lies()).yaw - from.yaw;
    }
    check("let go it turns on a little, and rests", on > 0 && on < 1.5 && (await there("skorpion")), on.toFixed(2));
    await drag([x, y], [x + 60, y + 40], "right");
    const d = await lies();
    check("the right button moves it", d.id && d.at[0] > 0.004 && d.at[2] < -0.002 && Math.abs(d.yaw - c.yaw) < 0.05 && (await get(() => JSON.stringify(character.worn))) === before, d.at.map((v) => v.toFixed(3)).join());
    await page.mouse.move(x, y);
    for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -240), await wait(40);
    await until(() => showcase.state.zoom > 5);
    await there("skorpion");
    const e = await lies();
    check("the wheel brings it nearer", e.zoom > 5 && e.zoom <= 8, e.zoom.toFixed(1));
    if (shots) await page.screenshot({ path: shots + "/show-near.png" });
    await page.keyboard.press("-");
    const f = await until((z) => showcase.state.zoom < z * 0.8, e.zoom);
    await page.keyboard.press("+");
    check("so do + and -", f && (await until((z) => showcase.state.zoom > z * 0.95, e.zoom)));
    // On the gun, wherever it has been turned and moved to. Beside it a click closes.
    await page.mouse.dblclick(...(await get(([x, y]) => { const k = showcase.stage.size[0] / ui.size[0]; for (let r = 0; r < 300; r += 8) for (let a = 0; a < 6.3; a += 0.5) { const p = [x + r * Math.cos(a), y + r * Math.sin(a)]; if (showcase.stage.covered(p[0] * k, p[1] * k)) return p; } return [x, y]; }, [x, y])));
    await until(() => !showcase.state.home && showcase.state.zoom === 1);
    const h = await lies();
    check("twice brings it back to how it lay", h.id === "skorpion" && h.zoom === 1 && Math.abs(h.yaw - a.yaw) < 0.01 && Math.hypot(...h.at) < 1e-6, JSON.stringify(h));

    await page.keyboard.press("Escape");
    check("Escape closes it, not the page", (await gone()) && (await get(() => character.open)));
    check("and its memory is given back", await get(() => !ui.painter.kept && showcase.stage.size[0] === 1));
    const focused = await focus();
    await page.keyboard.press("Enter");
    const opened = await until(() => showcase.shown === "skorpion" && ui.focused && ui.name(ui.focused) === "Unequip");
    check("Enter opens what has the focus, with its button ready", focused === "Main weapon" && opened, `${focused} ${await focus()}`);
    await there("skorpion");
    // Whether the city was drawn again, seen in every frame from here on.
    await get(() => { window.drew = false; requestAnimationFrame(function see() { drew ||= !showcase.still; requestAnimationFrame(see); }); });
    await page.keyboard.press("Enter");
    check("Unequip takes it off, and offers it again", await until(() => !character.worn.main && showcase.shown === "skorpion" && !!ui.find("Equip")));
    check("then what lies behind is drawn again for a moment", (await until(() => drew)) && (await until(() => showcase.still)));
    await click("Equip");
    check("Equip puts it on", await get(() => character.worn.main === "skorpion"));
    await page.mouse.click(60, 400);
    check("a click beside it closes it", (await gone()) && (await get(() => character.open)));

    await click("Pocket 3", "slot", { button: "right" });
    check("the right button takes off at once", await get(() => !character.worn.p3 && !showcase.shown));

    // The strip: what else fits the same place.
    await click("Pocket 1", "slot");
    await there("magazine20");
    const others = await get(() => ["Magazine, 20 rounds", "Magazine, 10 rounds", "Cartridges, box of 50"].every((n) => ui.find(n, "slot")));
    if (shots) await page.screenshot({ path: shots + "/show-strip.png" });
    await click("Cartridges, box of 50", "slot");
    check("another one of its kind is a click away", others && (await there("cartridgebox")) && (await get(() => !Object.values(character.worn).includes("cartridgebox"))));
    await click("Equip");
    check("and equipped from there", await get(() => character.worn.p3 === "cartridgebox"));
    await page.keyboard.press("Escape");
    await gone();
    await click("Pocket 3", "slot", { button: "right" });

    // Things are still dragged from place to place.
    const p1 = await at("Pocket 1", "slot"), p4 = await at("Pocket 4", "slot");
    await drag([p1.x, p1.y], [p4.x, p4.y]);
    await wait(200);
    check("a drag moves a thing and opens nothing", await get(() => character.worn.p4 === "magazine20" && !character.worn.p1 && !showcase.shown));
    await click("Pocket 1", "slot");
    check("an empty place opens its spares", await get(() => !showcase.shown && !!ui.find("Cartridges, box of 50", "slot")));
    await page.keyboard.press("Escape");

    for (const [name, id] of [["Body, clothing", "suit"], ["Waist, clothing", "straps"], ["Feet, clothing", "heels"]]) {
      await click(name, "slot");
      check(`${id} is shown`, await there(id), JSON.stringify(await lies()));
      const seen = await get(() => { const s = showcase.stage, [w, h] = s.size; let n = 0; for (let i = 1; i < 24; i++) for (let j = 1; j < 16; j++) n += s.covered((w * i) / 24, (h * j) / 16); return n; });
      check(`${id} can be seen`, seen >= 6, `${seen} of 345 points`);
      if (shots) await page.screenshot({ path: `${shots}/show-${id}.png` });
      await page.keyboard.press("Escape");
      await gone();
    }
    await page.keyboard.press("e");
    await wait(300);
    await click("Hand lamp", "slot");
    check("a click in the bag shows a thing too", (await there("lamp")) && !(await get(() => lampInHand)));
    if (shots) await page.screenshot({ path: shots + "/show-lamp.png" });
    await click("Equip");
    check("and it can be put on from there", await get(() => character.worn.off === "lamp" && lampInHand));
    await page.keyboard.press("Escape");
    await gone();
    await page.keyboard.press("q");
    await wait(300);

    // A controller: A opens, the right stick turns, the triggers bring it nearer, B closes.
    await get(() => ui.focus("Main weapon", true));
    await get(() => tap(0));
    await there("skorpion");
    const i = await lies();
    await get(() => (pad.axes[2] = 1));
    await until((yaw) => Math.abs(showcase.state.yaw - yaw) > 0.4, i.yaw);
    await get(() => ((pad.axes[2] = 0), (pad.buttons[7] = { pressed: true, value: 1 })));
    await until(() => showcase.state.zoom > 1.3);
    await get(() => (pad.buttons[7] = { pressed: false, value: 0 }));
    const j = await lies(), spun = await get(() => me.spin);
    check("the stick turns it and the trigger brings it nearer", i.id === "skorpion" && Math.abs(j.yaw - i.yaw) > 0.4 && j.zoom > 1.3 && !spun, `${(j.yaw - i.yaw).toFixed(2)} ${j.zoom.toFixed(2)}`);
    await get(() => tap(1));
    check("B closes it", (await gone()) && (await get(() => character.open)));
    await click("Main weapon", "slot");
    await page.keyboard.press("Escape");
    await gone();
    await page.keyboard.press("Escape");
    await gone();
    check("twice Escape leaves the page as well", await get(() => !character.open && !showcase.shown && !showcase.still));
    check("show: no errors", !errors.length, errors.join(" | "));
    await browser.close();
  },
  async pad() {
    const { browser, page, errors } = await open({ prepare: fake, items: true });
    const get = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms), { click } = hands(page);
    await wait(500);
    const a = await get(() => [me.x, me.y, state.yaw]);
    await get(() => ((pad.axes[1] = -1), (pad.axes[2] = 0.7)));
    await wait(1200);
    const turned = await page.evaluate((y) => Math.abs(state.yaw - y), a[2]);
    // Straight on along the Promenade, away from walls.
    await get(() => ((pad.axes[2] = 0), jump(5)));
    await wait(900);
    const walk = await get(() => me.speed);
    await get(() => (pad.buttons[7] = { pressed: true, value: 1 }));
    await wait(900);
    const run = await get(() => me.speed);
    await get(() => ((pad.axes[1] = pad.axes[2] = 0), (pad.buttons[7] = { pressed: false, value: 0 })));
    check("sticks walk and look", walk > 0.8 && turned > 0.5, turned.toFixed(2));
    check("the trigger runs", walk < 2 && run > 3, `${walk.toFixed(1)} and ${run.toFixed(1)} m/s`);
    const jumped = await get(async () => {
      let up = false, down = false;
      tap(0).then(() => (down = true));
      while (!down) {
        await new Promise(requestAnimationFrame);
        up ||= me.airborne || me.hop > 0;
      }
      return up;
    });
    check("A jumps", jumped);
    await wait(1000);
    await get(() => tap(9));
    check("Menu opens the drawer", await get(() => menu.page() === "Lowtown"));
    check("its buttons are named", /A Choose/.test((await get(() => ui.words())).replace(/\s+/g, " ")));
    for (let i = 0; i < 9 && !(await get(() => ui.focused && ui.name(ui.focused) === "Graphics")); i++) await get(() => tap(13));
    await get(() => tap(0));
    check("the cross pad and A choose", await get(() => menu.page() === "Graphics"), await get(() => menu.page()));
    const q = await get(() => settings.quality);
    await get(() => tap(15));
    check("right changes a setting", q !== (await get(() => settings.quality)));
    await get(() => tap(14));
    await get(() => tap(1));
    await get(() => tap(1));
    check("B goes back and out", await get(() => !menu.page()));
    await get(() => tap(8));
    await wait(300);
    await get(() => tap(5));
    check("View opens the character screen, RB turns the page", await get(() => character.open && ui.words().toLowerCase().includes("papers and keys")));
    if (shots) await page.screenshot({ path: shots + "/character-pad.png" });
    await get(() => tap(1));
    await get(() => menu.open("Controls"));
    await click("Jump");
    await get(() => tap(2));
    check("a button can be changed", await get(() => input.buttons.jump === 2 && input.buttons.interact === 0));
    if (shots) await page.screenshot({ path: shots + "/menu-pad.png" });
    check("pad: no errors", !errors.length, errors.join(" | "));
    await browser.close();
  },
  /** The mouse is the game's while she is out, and the visitor's on every page. */
  async mouse() {
    const { browser, page, errors } = await open({ viewport: { width: 960, height: 540 }, capture: true });
    const get = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms), k = page.keyboard;
    const until = (f, ms = 6000) => page.waitForFunction(f, null, { timeout: ms, polling: 30 }).then(() => true, () => false);
    const caught = () => until(() => captured.on), freed = () => until(() => !captured.on);
    await until(() => arms?.gun, 20000);
    check("nothing is captured before anything is pressed", await get(() => !captured.on));
    await page.mouse.move(470, 290);
    await wait(200);
    check("it has a pointer of its own", await get(() => /^(-webkit-)?image-set\(|^url\(/.test(canvas.style.cursor)), await get(() => canvas.style.cursor.slice(0, 24)));
    await page.mouse.click(480, 300);
    check("a click captures it", await caught());
    const yaw = await get(() => state.yaw);
    await page.mouse.move(600, 300, { steps: 6 });
    await wait(200);
    check("moving it turns the view, with no button held", (await get(() => state.yaw)) - yaw > 0.3, String((await get(() => state.yaw)) - yaw));
    await k.press("1");
    await until(() => arms.gun.gun.drawn && !arms.gun.gun.clip);
    await page.mouse.down();
    check("the left button raises the gun and fires", await until(() => arms.rounds[0] < 20));
    await page.mouse.up();
    await page.mouse.down({ button: "right" });
    check("the right one aims", await until(() => arms.aiming));
    await page.mouse.up({ button: "right" });
    await k.press("i");
    check("her own screen gives it back", await freed());
    await k.press("i");
    check("and takes it again after", await caught());
    await k.press("Escape");
    check("so does the menu", (await freed()) && (await get(() => !!menu.page())));
    await wait(400);
    const at = await get(() => state.yaw);
    await page.mouse.move(700, 400, { steps: 4 });
    check("the view stays while a page is open", Math.abs((await get(() => state.yaw)) - at) < 0.001);
    await hands(page).click("Continue");
    check("and it goes on where it was", await caught());
    const rounds = await get(() => arms.rounds[0]);
    await wait(300);
    check("the click that brought it back fires nothing", (await get(() => arms.rounds[0])) === rounds);
    await get(() => menu.change({ capture: false }));
    check("switched off it is left alone", await freed());
    // The menu opens in the middle of a drag. Its end is never seen.
    await page.mouse.move(500, 300);
    await page.mouse.down();
    await page.mouse.move(540, 300, { steps: 3 });
    check("a hand that turns the view hides its pointer", await until(() => canvas.classList.contains("held")));
    await k.press("Escape");
    check("and the menu shows it", await until(() => !!menu.page() && !canvas.classList.contains("held") && getComputedStyle(canvas).cursor !== "none"));
    await page.mouse.up();
    check("mouse: no errors", !errors.length, errors.join(" | "));
    await browser.close();
  },
  /** Through her own eyes: a steady hand, a dot, and never inside her own body. */
  async eyes() {
    const { browser, page, errors } = await open({ viewport: { width: 640, height: 400 } });
    const get = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms), k = page.keyboard;
    const until = (f, ms = 6000) => page.waitForFunction(f, null, { timeout: ms, polling: 30 }).then(() => true, () => false);
    await until(() => arms?.gun, 20000);
    // In the street she looks ahead of her, not at the camera.
    check("her eyes rest ahead of her", await get(() => drawing.sable().character.look.follow === "around"));
    await k.press("1");
    await until(() => arms.gun.gun.drawn && !arms.gun.gun.clip);
    await k.press("v");
    await wait(700);
    check("a dot marks the middle", await get(() => gunState().endsWith("true")));
    // How the gun lies in the picture, frame by frame, while she steps aside.
    await k.down("a");
    await wait(400);
    const jerk = await get(() => new Promise((ok) => {
      const seen = [];
      const look = () => {
        const s = Math.sin(state.yaw), c = Math.cos(state.yaw), { muzzle } = arms.gun.end(), x = muzzle[0] - state.x, y = muzzle[1] - state.y;
        seen.push(c * x - s * y);
        if (seen.length < 40) return requestAnimationFrame(look);
        let sum = 0;
        for (let i = 2; i < seen.length; i++) sum += (seen[i] - 2 * seen[i - 1] + seen[i - 2]) ** 2;
        ok(Math.sqrt(sum / (seen.length - 2)) * 1000);
      };
      requestAnimationFrame(look);
    }));
    await k.up("a");
    check("the gun is steady while she steps aside", jerk < 3, jerk.toFixed(2) + " mm from picture to picture");
    await get(() => { window.off = 0; const settle = arms.settle, { M, Carried } = WEAPONS; arms.settle = (w, e) => { settle(w, e); const g = arms.gun, m = M.all(Carried.STREET, g.at, g.pose.hands.right.at); off = Math.hypot(...[0, 1, 2].map((i) => m[12 + i] - w.right.at[i])); }; });
    for (const pitch of [-1.35, 0, 1.2]) {
      await get((p) => { tiltTo = null; state.pitch = p; }, pitch);
      await wait(900);
      const s = await get(() => ({ off, ahead: (state.x - me.x) * Math.sin(state.yaw) + (state.y - me.y) * Math.cos(state.yaw), gun: ((p) => (p[0] - me.x) * Math.sin(state.yaw) + (p[1] - me.y) * Math.cos(state.yaw))(arms.gun.end().muzzle) }));
      check(`looking ${pitch < 0 ? "down" : pitch ? "up" : "ahead"} her hand is on the gun`, s.off < 0.06, (s.off * 1000).toFixed(0) + " mm");
      if (pitch < 0) check("and she bends over, eyes and gun clear of her body", s.ahead > 0.28 && s.gun > 0.3, `${s.ahead.toFixed(2)} and ${s.gun.toFixed(2)} m ahead`);
      if (shots) await page.screenshot({ path: `${shots}/eyes${pitch}.png` });
    }
    // Weather reaches her skin.
    const cold = await get(() => drawing.sable().character.values.air);
    await get(() => drawing.sable().weather({ air: 34 }));
    check("her skin follows the air", cold < 30 && (await get(() => drawing.sable().character.values.air)) !== cold, cold + " °C");
    check("eyes: no errors", !errors.length, errors.join(" | "));
    await browser.close();
  },
  /** On her own screen the camera goes to any part of her. */
  async close() {
    const { browser, page, errors } = await open({ viewport: { width: 1280, height: 720 } });
    const get = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
    await page.keyboard.press("i");
    await wait(1200);
    const tall = () => get(() => character.near);
    const whole = await tall();
    await page.mouse.move(640, 130);
    for (let i = 0; i < 8; i++) await page.mouse.wheel(0, -200), await wait(40);
    await wait(700);
    const near = await tall();
    check("the wheel brings her closer", near > whole * 2, `${whole.toFixed(2)} to ${near.toFixed(2)}`);
    if (shots) await page.screenshot({ path: shots + "/close.png" });
    for (let i = 0; i < 14; i++) await page.mouse.wheel(0, 200), await wait(40);
    await wait(500);
    check("and back to all of her", Math.abs((await tall()) - whole) < 0.02, String(await tall()));
    for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -200), await wait(40);
    await page.keyboard.press("i");
    await wait(300);
    await page.keyboard.press("i");
    await wait(900);
    check("opened again she stands whole", Math.abs((await tall()) - whole) < 0.02);
    check("close: no errors", !errors.length, errors.join(" | "));
    await browser.close();
  },
  /** The gun: drawn, raised, fired, reloaded, put away. */
  async gun() {
    const { browser, page, errors } = await open({ viewport: { width: 960, height: 540 } });
    const get = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms), { words } = hands(page);
    const until = (f, ms = 25000) => page.waitForFunction(f, null, { timeout: ms, polling: 30 }).then(() => true, () => false);
    const front = () => get(looking).then(([head]) => head);
    check("the gun arrives", await until(() => arms?.gun, 20000));
    await settled(page);
    await get(() => menu.change({ physical: true })); // magazines and a box. See ammo() for the other way
    await get(() => { window.heardGun = []; arms.gun.on((name) => heardGun.push(name)); });
    check("she wears it and it is not in her hand", await get(() => arms.ready && !arms.drawn && !!arms.shown));
    check("nothing on the picture tells of it", (await get(() => ui.all().map(ui.name).join())) === "Menu");
    const was = await get(() => ({ pitch: state.pitch, boom: state.boom }));
    await page.keyboard.press("1");
    check("1 draws it", await until(() => arms.gun.gun.drawn && !arms.gun.gun.clip && heardGun.includes("leaves holster")));
    check("its rounds show, and those in her pockets", /20 \/ 30.*Automatic/s.test((await words()).join?.(" ") ?? (await words())), String(await words()));
    await page.mouse.move(480, 270);
    await page.mouse.down();
    await wait(400);
    check("the left button alone only looks", await get(() => arms.rounds[0] === 20 && !arms.aiming));
    await page.mouse.up();
    await page.mouse.down({ button: "right" });
    check("the right button raises it, the camera comes over her shoulder", await until(() => arms.aiming && leaning > 0.985 && state.boom < 1.7), await get(() => `${leaning.toFixed(2)} ${state.boom.toFixed(2)}`));
    const apart = await get(() => { // where the shot goes against what the middle of the picture shows
      const p = Math.cos(state.pitch), way = [Math.sin(state.yaw) * p, Math.cos(state.yaw) * p, Math.sin(state.pitch)], m = arms.mark(), d = m.map((v, i) => v - [state.x, state.y, state.z][i]), l = Math.hypot(...d);
      return Math.acos(Math.min(1, d.reduce((s, v, i) => s + v * way[i], 0) / l)) * 57.3;
    });
    check("it points at the middle of the picture", apart < 1.2, apart.toFixed(2) + "°");
    await page.mouse.down();
    await until(() => arms.rounds[0] <= 16);
    await page.mouse.up();
    await wait(150);
    const left = await get(() => arms.rounds[0]);
    await wait(300);
    check("then the left button fires until it is let go", left > 0 && left <= 16 && (await get(() => arms.rounds[0])) === left, left + " left");
    check("cases fly and shots strike", await until(() => heardGun.includes("case out") && heardGun.includes("lands")), await get(() => [...new Set(heardGun)].join()));
    const at = await get(() => [me.x, me.y, sight.yaw]);
    await page.keyboard.down("a");
    const aside = ([x, y, yaw]) => (me.x - x) * Math.cos(yaw) - (me.y - y) * Math.sin(yaw);
    let slid = 0;
    for (let i = 0; i < 25 && slid > -0.5; i++) await wait(150), (slid = await get(aside, at));
    check("she steps aside and keeps her eyes on the sights", slid < -0.4 && Math.abs(await front()) < 0.15, `${slid.toFixed(1)} m, ${(await front()).toFixed(2)}`);
    await page.keyboard.up("a");
    await page.keyboard.down("s");
    check("and walks backwards", await until(() => me.back && me.speed > 0.5));
    await page.keyboard.up("s");
    await page.mouse.up({ button: "right" });
    await wait(1000);
    await page.waitForFunction((was) => Math.abs(state.pitch - was.pitch) < 0.06 && state.boom > 1.7 && leaning < 0.01, was, { timeout: 25000 }).catch(() => {});
    const now = await get(() => ({ pitch: state.pitch, boom: state.boom, aiming: arms.aiming }));
    check("let go, the camera is back where it was", !now.aiming && Math.abs(now.pitch - was.pitch) < 0.06 && now.boom > 1.7, JSON.stringify([was, now]));
    await page.keyboard.press("r");
    check("R changes the magazine for the full one, and the round in the chamber stays", await until(() => heardGun.includes("magazine in") && arms.rounds[0] === 21 && !arms.gun.gun.clip), await get(() => arms.rounds.join()));
    check("the old one is in her pocket with what was left in it", await get((left) => character.ammo.of("magazine20b") === left - 1 && character.worn.p1 === "magazine20b", left));
    // Down to the last round, and once more.
    await page.keyboard.down("Enter");
    check("Enter raises and fires it, down to the last", await until(() => arms.rounds[0] === 0 && heardGun.includes("bolt stays back")), await get(() => arms.rounds.join()));
    await page.keyboard.up("Enter");
    await wait(200);
    await page.keyboard.press("Enter", { delay: 500 });
    await page.keyboard.press("r");
    check("an empty one is kept and the bolt is let go", await until(() => heardGun.lastIndexOf("bolt forward") > heardGun.lastIndexOf("magazine in") && heardGun.lastIndexOf("magazine in") > heardGun.lastIndexOf("bolt stays back") && !arms.gun.gun.clip) && await get((left) => arms.rounds[0] === left - 1 && character.ammo.of("magazine20") === 0 && !heardGun.includes("drops magazine"), left), await get(() => arms.rounds.join()));
    await page.keyboard.press("b");
    await until(() => !arms.gun.gun.clip && arms.rounds[2] === "1");
    const set = await get(() => arms.rounds);
    await page.keyboard.down("Enter");
    await page.waitForFunction((n) => arms.rounds[0] < n, set[0], { timeout: set[2] === "1" ? 25000 : 1500 }).catch(() => {});
    await wait(700);
    await page.keyboard.up("Enter");
    await wait(200);
    const shots = set[0] - (await get(() => arms.rounds[0]));
    check("B sets it to single shots", set[2] === "1" && shots === 1, `${set[2]}: ${shots} shots`);
    await get(() => { window.drawnAt = seconds(); (function on() { drawnAt = seconds(); requestAnimationFrame(on); })(); });
    await page.keyboard.down("ShiftRight");
    const up = await until(() => arms.aiming);
    const why = await get(() => JSON.stringify({ down: [...input.down], steering: input.steering(), busy, hers: me.busy(), page: menu.page(), drawn: arms.drawn, filling: arms.filling, clip: arms.gun.gun.clip?.name, held: input.held("aim"), way: [flying, riding, !!journey?.auto, overhead, character.open], me: [me.raised, me.speed], late: Math.round(performance.now() - lag - 1000 * drawnAt) }));
    await page.keyboard.press("Escape");
    check("the menu lowers it", up && (await until(() => !arms.aiming && input.steering())), `${up} ${why}`);
    await page.keyboard.up("ShiftRight");
    await page.keyboard.press("Escape");
    await wait(300);
    // Nothing in her pockets has more than the one in the gun: she fills them.
    const all = () => get(() => ["magazine20", "magazine10", "cartridgebox"].reduce((n, id) => n + character.ammo.of(id), 0)), had = await all();
    await page.keyboard.press("r");
    check("with none better she puts the gun away and fills one from the box", await until(() => arms.filling && !arms.gun.gun.drawn && character.ammo.of("magazine20") >= 3 && character.ammo.of("cartridgebox") < 48, 20000), await get(() => character.ammo.of("magazine20") + " in it, " + character.ammo.of("cartridgebox") + " in the box"));
    await page.keyboard.press("r");
    check("R again: enough, and the gun is back in her hand", await until(() => !arms.filling && !arms.gun.gun.filling && arms.gun.gun.drawn && !arms.gun.gun.clip));
    check("no round is lost", (await all()) === had, `${had} and ${await all()}`);
    await get(() => { character.change("p1", null); character.change("p2", null); character.change("p4", null); heardGun.length = 0; });
    await page.keyboard.press("r");
    await wait(500);
    check("without a magazine in a pocket there is nothing to change", await get(() => !heardGun.length));
    await page.keyboard.press("1");
    check("1 puts it away", await until(() => !arms.gun.gun.drawn && !arms.drawn && heardGun.includes("in holster")));
    await get(() => carries({}));
    check("taken off it is gone", await until(() => !arms.ready && !arms.shown && !document.hidden));
    check("gun: no errors", !errors.length, errors.join(" | "));
    await browser.close();
  },
  /** One hand, sideways to the aim: how she stands and how she walks with it. */
  async stance() {
    const { browser, page, errors } = await open({ viewport: { width: 320, height: 240 } });
    const get = (f, a) => page.evaluate(f, a), pictures = (n) => get((n) => new Promise((ok) => { const on = () => (n-- > 0 ? requestAnimationFrame(on) : ok()); on(); }), n);
    const until = (f, ms = 20000) => page.waitForFunction(f, null, { timeout: ms, polling: 30 }).then(() => true, () => false);
    await until(() => arms?.gun);
    await get(() => { menu.change({ resolution: 0.5, shadows: 1, shafts: 0, reflections: 0 }); menu.open("Poses"); });
    await hands(page).click("Aim, one hand", "switch");
    check("a pose of its own for developers", await until(() => posing && arms.drawn && arms.aiming && arms.sidelong > 0.8));
    await get(() => menu.close());
    await pictures(40);
    const [head, chest, , reach] = await get(looking);
    check("she stands sideways and looks along the gun", Math.abs(head) < 0.08 && chest < -0.5 && chest > -1, `${head.toFixed(2)} ${chest.toFixed(2)}`);
    check("with a long arm", reach > 0.95 && reach <= 1, reach.toFixed(3));
    await get(() => { pose(null); arms.draw(true); mouseAim = true; });
    for (const [keys, legs, back] of [["w", 0, false], ["wd", 0.79, false], ["d", -1.25, true], ["sd", -0.79, true], ["s", 0, true], ["sa", 0.79, true], ["a", -1.25, false], ["wa", -0.79, false]]) {
      await get(() => { me.x = -0.9; me.y = 1; state.yaw = 0; });
      for (const k of keys) await page.keyboard.down(k);
      await pictures(28);
      const [head, chest, hips] = await get(looking), is = await get(() => ({ back: me.back, speed: me.speed }));
      for (const k of keys) await page.keyboard.up(k);
      check("walking " + keys.toUpperCase(), Math.abs(head) < 0.1 && chest < 0.15 && chest > -1.15 && Math.abs(hips - legs) < 0.3 && is.back === back && is.speed < 1.6, `head ${head.toFixed(2)}, chest ${chest.toFixed(2)}, hips ${hips.toFixed(2)} ${JSON.stringify(is)}`);
    }
    await page.keyboard.down("w");
    await page.keyboard.down("Shift");
    await pictures(40);
    const held = await get(() => me.speed);
    await get(() => { mouseAim = false; });
    await until(() => me.speed > 2.4);
    check("she does not run with it raised", held < 1.6 && (await get(() => me.speed)) > 2.4, held.toFixed(2));
    await page.keyboard.up("Shift");
    await page.keyboard.up("w");
    check("stance: no errors", !errors.length, errors.join(" | "));
    await browser.close();
  },
  /** The ring of what the gun can do, and the two that have a key of their own. */
  async wheel() {
    const ready = (page) => page.waitForFunction(() => arms?.gun, null, { timeout: 60000, polling: 50 }), pictures = (page, n) => page.evaluate((n) => new Promise((ok) => { const on = () => (n-- > 0 ? requestAnimationFrame(on) : ok()); on(); }), n);
    const calm = (page) => pictures(page, 3).then(() => page.waitForFunction(() => arms.gun.gun.drawn && !arms.gun.gun.clip, null, { timeout: 30000, polling: 30 })).then(() => pictures(page, 2));
    const set = (page) => page.evaluate(() => { return `${arms.handling.setting} ${arms.handling.stock ? "open" : "folded"} ${arms.gun.gun.hold === "two" ? "both" : "one"}`; });
    await Promise.all([
      (async () => {
        const { browser, page, errors } = await open({ viewport: { width: 960, height: 600 }, capture: true }), get = (f, a) => page.evaluate(f, a), k = page.keyboard;
        await ready(page);
        await page.mouse.click(480, 300);
        await page.waitForFunction(() => captured.on, null, { timeout: 10000 });
        await k.press("1");
        await calm(page);
        check("T opens the stock and takes it in both hands", (await k.press("t"), await calm(page), await set(page)) === "20 open both", await set(page));
        check("T again, folded and in one hand", (await k.press("t"), await calm(page), await set(page)) === "20 folded one", await set(page));
        check("B: single shots", (await k.press("b"), await calm(page), await set(page)) === "1 folded one", await set(page));
        check("B again: automatic", (await k.press("b"), await calm(page), await set(page)) === "20 folded one", await set(page));
        const yaw = await get(() => state.yaw);
        await k.down("Tab");
        await pictures(page, 3);
        check("Tab opens the wheel, nothing chosen", await get(() => !!wheel && wheel.at === null && ui.all().map(ui.name).filter((n) => n !== "Menu").join() === "Automatic,Open stock,Inspect,Put away,Single"));
        await page.mouse.move(560, 240, { steps: 4 });
        await pictures(page, 3);
        check("the mouse points and the view stays", await get((yaw) => wheel.at === 1 && state.yaw === yaw, yaw), await get(() => wheel.at));
        if (shots) await page.screenshot({ path: shots + "/wheel.png" });
        await k.up("Tab");
        await calm(page);
        check("letting go chooses", (await set(page)) === "20 open both" && (await get(() => !wheel)), await set(page));
        await k.down("Tab");
        await pictures(page, 3);
        await page.mouse.move(480, 200, { steps: 4 });
        await page.mouse.move(400, 200, { steps: 4 });
        await pictures(page, 2);
        const rounds = await get(() => arms.rounds[0]);
        await page.mouse.down();
        await page.mouse.move(402, 202);
        await calm(page);
        await pictures(page, 10);
        await page.mouse.up();
        await k.up("Tab");
        check("a click chooses too and fires nothing", (await set(page)).startsWith("1 ") && (await get(() => arms.rounds[0])) === rounds, await set(page));
        await k.down("Tab");
        await pictures(page, 3);
        await page.mouse.move(402, 400, { steps: 4 });
        await k.press("Escape");
        await pictures(page, 3);
        await k.up("Tab");
        check("Esc leaves it without", await get(() => !wheel && !arms.gun.gun.clip && arms.drawn), await get(() => JSON.stringify([wheel, arms.gun.gun.clip?.name, arms.drawn, menu.page()])));
        check("wheel: no errors", !errors.length, errors.join(" | "));
        await browser.close();
      })(),
      (async () => {
        const { browser, page, errors } = await open({ prepare: fake, viewport: { width: 640, height: 400 } }), get = (f, a) => page.evaluate(f, a), hold = (i, on) => get(([i, on]) => (pad.buttons[i] = { pressed: on, value: +on }), [i, on]);
        await ready(page);
        await get(() => tap(3));
        await calm(page);
        await get(() => tap(12));
        await calm(page);
        check("up on the cross: single shots, and no page opens", (await set(page)) === "1 folded one" && (await get(() => !menu.page())), await set(page));
        await get(() => tap(14));
        await calm(page);
        check("left: the stock", (await set(page)) === "1 open both", await set(page));
        const was = await get(() => [state.yaw, state.dist]);
        await hold(5, true);
        await pictures(page, 4);
        await get(() => (pad.axes[3] = -0.9));
        await pictures(page, 4);
        check("RB opens the wheel, the right stick points", await get(([yaw, dist]) => wheel?.at === 0 && state.yaw === yaw && state.dist === dist, was));
        await hold(5, false);
        await get(() => (pad.axes[3] = 0));
        await calm(page);
        check("letting go chooses, on a controller", (await set(page)) === "20 open both", await set(page));
        await get(() => tap(3));
        await page.waitForFunction(() => !arms.drawn && !arms.gun.gun.drawn, null, { timeout: 20000 });
        await hold(5, true);
        await pictures(page, 12);
        check("without the gun RB brings the camera nearer", await get((d) => !wheel && state.dist < d, was[1]));
        await hold(5, false);
        check("wheel, controller: no errors", !errors.length, errors.join(" | "));
        await browser.close();
      })(),
      (async () => {
        const { browser, page, errors } = await open({ viewport: { width: 740, height: 360 }, hasTouch: true, isMobile: true }), h = hands(page);
        await ready(page);
        await page.touchscreen.tap(300, 120);
        await pictures(page, 4);
        await h.tap("Draw");
        await calm(page);
        await h.tap("Weapon");
        await pictures(page, 4);
        await h.tap("Open stock");
        await calm(page);
        check("a finger opens it at the read-out and taps", (await set(page)) === "20 open both" && (await page.evaluate(() => !wheel)), await set(page));
        check("wheel, touch: no errors", !errors.length, errors.join(" | "));
        await browser.close();
      })(),
    ]);
  },
  /** Up the longest stairs on foot: nothing bars the way. */
  async record() {
    const { browser, page, errors } = await open({ viewport: { width: 960, height: 600 } }), get = (f, a) => page.evaluate(f, a);
    // Everything it listens to has to be as it was when it is over.
    const own = () => get(() => [Object.keys(drawing.gl).length, ...["drawArrays", "drawElementsInstanced", "bindFramebuffer", "useProgram", "texImage2D", "getParameter"].map((n) => drawing.gl[n] === WebGL2RenderingContext.prototype[n]), String(CanvasRenderingContext2D.prototype.getImageData).includes("native")].join());
    const before = await own();
    await get(() => menu.open("Performance"));
    await hands(page).click("Record 10 seconds", "button");
    await page.waitForFunction(() => recorder.on, null, { timeout: 10000 });
    check("the menu makes way for it", await get(() => !menu.page()));
    await page.keyboard.down("w");
    await page.waitForTimeout(1500);
    await page.keyboard.up("w");
    check("it ends by itself and shows what it found", await page.waitForFunction(() => recorder.result && menu.page() === "Performance", null, { timeout: 30000 }).then(() => true, () => false), await get(() => String(menu.page())));
    check("everything is as it was before", (await own()) === before, `${before} / ${await own()}`);
    const r = await get(() => JSON.parse(recorder.text())), rows = r.pictures.rows, at = (f) => r.pictures.fields.indexOf(f);
    check("ten seconds, every frame", r.lasted > 9900 && r.lasted < 13000 && rows.length === r.summary.pictures + r.summary.skipped && rows.length > 20, `${r.lasted} ms, ${rows.length} frames`);
    check("with times that fit", rows.every((v, i) => v[at("ended")] >= v[at("called")] && v[at("draws")] >= 0 && (!i || v[at("at")] >= rows[i - 1][at("at")])) && rows.some((v) => v[at("draws")] > 50));
    check("the programs have names", r.programs.length > 20 && r.passes.length > 10 && r.passes.every((p) => p.first));
    check("the summary fits a message", await get(() => { const s = recorder.text(true); return JSON.parse(s).summary.pictures > 0 && s.length < 60000; }), await get(() => recorder.text(true).length));
    const [file] = await Promise.all([page.waitForEvent("download", { timeout: 10000 }), hands(page).click("Save", "button")]);
    check("it is saved as a file", /^spire-performance-[\d-]+\.json$/.test(file.suggestedFilename()), file.suggestedFilename());
    await get(() => menu.close());
    await page.keyboard.press("o");
    check("O records again, O ends it", await page.waitForFunction(() => recorder.on, null, { timeout: 10000 }).then(() => page.waitForFunction(() => recorder.left < 10, null, { timeout: 15000 })).then(() => page.keyboard.press("o")).then(() => page.waitForFunction(() => !recorder.on && recorder.result?.lasted < 9000, null, { timeout: 15000 })).then(() => true, () => false));
    await get(() => menu.close());
    check("ended at once it has nothing to show", await get(async () => { recorder.start(); recorder.stop(); await new Promise((ok) => setTimeout(ok, 300)); menu.open("Performance"); return !recorder.on && !recorder.closing && !recorder.result; }));
    await page.waitForTimeout(500);
    check("record: no errors", !errors.length, errors.join(" | "));
    await browser.close();
  },
  async climb() {
    const { browser, page, errors } = await open({ viewport: { width: 480, height: 320 } }), get = (f, a) => page.evaluate(f, a);
    const flights = await get(() => district.paths.map((p, i) => [Math.abs(p[7] - p[8]), i]).filter(([rise, i]) => rise > 2 && district.paths[i][0] === 0).sort((a, b) => b[0] - a[0]).slice(0, 6).map(([, i]) => i));
    for (const i of flights) {
      const from = await get((i) => {
        const p = district.paths[i], up = p[8] > p[7] ? 1 : -1, v = -up * (p[6] - 0.3), way = [-p[4] * up, p[3] * up];
        me.vx = me.vy = 0;
        Object.assign(me, { x: p[1] - p[4] * v, y: p[2] + p[3] * v, z: Math.min(p[7], p[8]) + 0.1, ground: Math.min(p[7], p[8]) + 0.1, yaw: Math.atan2(...way) });
        state.yaw = me.yaw;
        return [Math.min(p[7], p[8]), Math.max(p[7], p[8]), p[6] * 2];
      }, i);
      await page.keyboard.down("Shift");
      await page.keyboard.down("w");
      const up = await page.waitForFunction((top) => me.z > top - 0.25, from[1], { timeout: 30000, polling: 50 }).then(() => true, () => false);
      await page.keyboard.up("w");
      await page.keyboard.up("Shift");
      check(`stairs ${i} from ${from[0]} to ${from[1]} m`, up, await get(() => [me.x, me.y, me.z].map((v) => v.toFixed(1)).join(" ")));
    }
    check("climb: no errors", !errors.length, errors.join(" | "));
    await browser.close();
  },
  /** Rounds by kind, and the page for developers that switches to magazines. */
  async ammo() {
    await Promise.all([
      (async () => {
        const { browser, page, errors } = await open({ viewport: { width: 960, height: 640 } });
        const get = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms), { words, click } = hands(page);
        const until = (f, ms = 8000) => page.waitForFunction(f, null, { timeout: ms, polling: 30 }).then(() => true, () => false);
        const said = async () => [].concat(await words()).join(" "), held = () => get(() => character.ammo.kinds.map((k) => character.ammo.left(k.id)).join());
        await settled(page);
        await get(() => { window.shotsFired = 0; arms.gun.on((name) => (shotsFired += name === "shot")); });
        check("she starts with all she can hold", (await held()) === "200,50,6", await held());
        await page.keyboard.press("1");
        await until(() => arms.gun.gun.drawn && !arms.gun.gun.clip);
        check("the gun shows its rounds, their kind and the rest", /20 \/ 200.*Light/s.test(await said()), await said());
        await page.keyboard.down("Enter");
        await until(() => arms.rounds[0] <= 12);
        await page.keyboard.up("Enter");
        await until(() => !arms.gun.gun.cycle);
        await page.keyboard.press("r");
        await until(() => arms.gun.gun.clip);
        check("R fills it up again", await until(() => !arms.gun.gun.clip && arms.rounds[0] === 21, 12000));
        check("out of the light ones, and none is lost", await get(() => arms.rounds[0] + character.ammo.left("light") === 220 - shotsFired), await held());
        // The last five.
        await get(() => { character.ammo.take("light", 999); character.ammo.add("light", 5); });
        await page.keyboard.down("Enter");
        await until(() => arms.rounds[0] === 0, 12000);
        await page.keyboard.up("Enter");
        await wait(300);
        await page.keyboard.press("r");
        await until(() => arms.gun.gun.clip?.name.startsWith("reload"));
        check("the last ones do not fill it", await until(() => !arms.gun.gun.clip && arms.rounds[0] === 5, 12000), await get(() => arms.rounds.join()));
        await page.keyboard.press("r");
        await wait(500);
        check("and then there is nothing to reload", await get(() => !arms.gun.gun.clip && !arms.filling && arms.rounds[3] === 0));
        await get(() => menu.open("Developer"));
        await click("Refill");
        check("refilled", (await held()) === "200,50,6", await held());
        await click("Physicalised ammo", "switch");
        check("switched over, her magazines count", await get(() => arms.rounds[3] === 30 && !character.ammo.kinds.length && character.ammo.of("cartridgebox") === 50), await get(() => arms.rounds.join()));
        await click("Physicalised ammo", "switch");
        check("and back again", await get(() => arms.rounds[3] === 200 && arms.rounds[0] === 5));
        await click("Tenth", "radio");
        const slow = await get(async () => { const a = seconds(), b = performance.now(); await new Promise((ok) => setTimeout(ok, 900)); return (seconds() - a) / ((performance.now() - b) / 1000); });
        check("time runs slower", slow < 0.35, slow.toFixed(2));
        await click("Full", "radio");
        await get(() => menu.change({ air: 38 }));
        check("her skin feels the temperature", await until(() => drawing.sable()?.character.values.air === 38, 20000));
        await get(() => menu.open("Rig"));
        await click("Clips", "radio");
        await wait(300);
        await click("Body", "radio");
        for (const name of ["Feet on the floor", "Head follows the view", "Hands on the gun"]) await click(name, "switch"), await wait(200);
        check("the rig shows and its parts can be left out", await get(() => settings.skeleton === "body" && !me.parts.feet && !me.parts.head && !me.parts.hands && !arms.arms.right && !canvas.getContext("webgl2").getError()));
        if (shots) await page.screenshot({ path: shots + "/rig.png" });
        await get(() => menu.open("Developer"));
        await click("Restore defaults");
        check("restored", await get(() => !settings.skeleton && me.parts.feet && me.parts.hands && settings.air === 16));
        check("ammo: no errors", !errors.length, errors.join(" | "));
        await browser.close();
      })(),
      (async () => {
        const { browser, page, errors } = await open({ items: true, viewport: { width: 1280, height: 720 } });
        const get = (f, a) => page.evaluate(f, a), { words } = hands(page), most = () => get(() => character.ammo.kinds.map((k) => character.ammo.left(k.id) + "/" + character.ammo.most(k.id)).join());
        check("another kind is one more line", (await most()) === "200/200,50/50,6/6,3/3", await most());
        await get(() => character.change("belt", "rope"));
        check("what she wears changes how many she can hold", (await most()) === "200/240,50/50,4/4,3/3", await most());
        await get(() => character.change("belt", "belt"));
        check("nothing is lost by taking it off and on", (await most()) === "200/200,50/50,6/6,3/3", await most());
        await page.keyboard.press("i");
        await page.waitForTimeout(600);
        check("her screen shows them", /Light.*200 \/ 200.*Explosive.*6 \/ 6.*Flare/s.test([].concat(await words()).join(" ")));
        if (shots) await page.screenshot({ path: shots + "/ammo.png" });
        check("kinds: no errors", !errors.length, errors.join(" | "));
        await browser.close();
      })(),
    ]);
  },
  /** The same gun with a controller, and with two thumbs. */
  async triggers() {
    const gun = (page) => page.waitForFunction(() => arms?.gun, null, { timeout: 20000, polling: 50 });
    await Promise.all([
      (async () => {
        const { browser, page, errors } = await open({ prepare: fake, viewport: { width: 640, height: 400 } });
        const get = (f, a) => page.evaluate(f, a), hold = (i, on) => get(([i, on]) => (pad.buttons[i] = { pressed: on, value: +on }), [i, on]), wait = (ms) => page.waitForTimeout(ms);
        await gun(page);
        await get(() => tap(3));
        await wait(900);
        check("Y draws it", await get(() => arms.drawn && arms.gun.gun.drawn));
        await hold(6, true);
        await wait(700);
        check("the left trigger raises it and does not crouch", await get(() => arms.aiming && !me.crouch));
        await hold(7, true);
        await wait(500);
        await hold(7, false);
        const left = await get(() => arms.rounds[0]);
        check("the right one fires", left < 20, left + " left");
        await hold(6, false);
        await get(() => tap(2));
        await page.waitForFunction(() => arms.rounds[0] === 21 && !arms.gun.gun.clip, null, { timeout: 25000 }).catch(() => {});
        check("X changes the magazine, even while the bolt is moving", await get(() => arms.rounds[0] === 21), await get(() => `${arms.rounds.join()} ${arms.gun.gun.clip?.name || ""}`));
        await get(() => tap(3));
        await wait(1200);
        await get(() => tap(6));
        check("away again, the left trigger crouches", await get(() => !arms.gun.gun.drawn && me.crouch));
        check("controller: no errors", !errors.length, errors.join(" | "));
        await browser.close();
      })(),
      (async () => {
        const { browser, page, errors } = await open({ viewport: { width: 780, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
        const get = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms), { at, tap, has } = hands(page);
        await gun(page);
        await wait(300);
        check("no trigger while it is away", !(await has("Fire")) && (await has("Draw")));
        await tap("Draw");
        await wait(1000);
        const stick = await at("Walk", "stick"), fire = await at("Fire"), client = await page.context().newCDPSession(page);
        const touch = (type, ...points) => client.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
        const walking = [stick.x, stick.y - 40];
        await get(() => { window.fingers = []; canvas.addEventListener("pointerdown", (e) => fingers.push(e.pointerId), true); window.addEventListener("pointerdown", (e) => fingers.includes(e.pointerId) || fingers.push(e.pointerId), true); });
        await touch("touchStart", [stick.x, stick.y]);
        await touch("touchMove", walking);
        await wait(300);
        await touch("touchStart", walking, [fire.x, fire.y]);
        await wait(900);
        if (shots) await page.screenshot({ path: shots + "/touch-gun.png" });
        const yaw = await get(() => state.yaw), both = await get(() => ({ rounds: arms.rounds[0], aiming: arms.aiming, walks: advance > 0.5 && me.speed > 0.4 }));
        check("two thumbs walk and fire at once", both.rounds < 20 && both.aiming && both.walks, JSON.stringify(both));
        for (let i = 1; i < 6; i++) await touch("touchMove", walking, [fire.x - i * 12, fire.y]);
        await wait(100);
        check("the thumb on the trigger turns the view", (await get(() => state.yaw)) < yaw - 0.1);
        // The browser's test interface only lifts all fingers at once, so this one is lifted in the page.
        await get(([x, y]) => canvas.dispatchEvent(new PointerEvent("pointerup", { pointerId: fingers[1], pointerType: "touch", clientX: x, clientY: y, bubbles: true, cancelable: true })), [fire.x - 60, fire.y]);
        await wait(400);
        const left = await get(() => arms.rounds[0]);
        await wait(300);
        const after = await get(() => ({ rounds: arms.rounds[0], aiming: arms.aiming, advance }));
        check("let go it is quiet, and she walks on", after.rounds === left && !after.aiming && after.advance > 0.5, left + " " + JSON.stringify(after));
        await touch("touchEnd");
        check("fingers: no errors", !errors.length, errors.join(" | "));
        await browser.close();
      })(),
    ]);
  },
  async touch() {
    const { browser, page, errors } = await open({ items: true, viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    const get = (f) => page.evaluate(f), wait = (ms) => page.waitForTimeout(ms), { at, tap, has } = hands(page);
    await wait(700);
    if (shots) await page.screenshot({ path: shots + "/touch.png" });
    check("the stick shows on touch screens", await has("Walk", "stick"));
    const stick = await at("Walk", "stick"), box = { x: stick.l, y: stick.t };
    const a = await get(() => [me.x, me.y]);
    const client = await page.context().newCDPSession(page);
    const touch = (type, x, y) => client.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1 }] });
    await touch("touchStart", box.x + 48, box.y + 48);
    await touch("touchMove", box.x + 48, box.y + 8);
    await wait(1200);
    // A second finger looks around while the first one walks.
    const two = (type, x) => client.send("Input.dispatchTouchEvent", { type, touchPoints: [{ x: box.x + 48, y: box.y + 8, id: 1 }, { x, y: 300, id: 2 }] });
    const before = await get(() => state.yaw);
    await two("touchStart", 200);
    for (let i = 1; i < 5; i++) await two("touchMove", 200 + i * 20);
    await wait(200);
    check("a second finger looks around meanwhile", Math.abs((await get(() => state.yaw)) - before) > 0.1 && (await get(() => advance > 0.5)));
    await touch("touchEnd");
    const b = await get(() => [me.x, me.y]);
    check("it walks", Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.5 && (await get(() => advance === 0)));
    const yaw = await get(() => state.yaw);
    await touch("touchStart", 200, 300);
    for (let i = 1; i < 6; i++) await touch("touchMove", 200 + i * 20, 300);
    await touch("touchEnd");
    check("a finger turns the view", Math.abs((await get(() => state.yaw)) - yaw) > 0.15);
    // Chrome swallows a tap that follows a swipe within an instant.
    await wait(500);
    await tap("Menu");
    await wait(400);
    if (shots) await page.screenshot({ path: shots + "/touch-menu.png" });
    await tap("Developer");
    await tap("Views");
    await tap("The Quay");
    await wait(300);
    check("a view closes the drawer on a phone", await get(() => !menu.page()));
    await wait(400);
    await tap("Menu");
    await tap("Character");
    await wait(500);
    await tap("Head, clothing", "slot");
    await tap("Mourning veil", "slot");
    const looked = await get(() => [showcase.shown, character.worn.hat].join());
    await tap("Equip");
    check("a finger looks first, then equips", looked === "veil,cloche" && (await get(() => character.worn.hat)) === "veil");
    if (shots) await page.screenshot({ path: shots + "/touch-show-drawn.png" });
    // One thing with a model, among the made-up ones: the lamp.
    await get(() => showcase.open("lamp"));
    await page.waitForFunction(() => showcase.state.solid === 1, null, { timeout: 40000 });
    await wait(1200);
    const lies = () => get(() => showcase.state), one = await lies();
    await touch("touchStart", 190, 220);
    for (let i = 1; i < 6; i++) await touch("touchMove", 190 + i * 16, 220);
    await touch("touchEnd");
    await wait(300);
    const two_ = await lies();
    check("a finger turns it", two_.id === "lamp" && Math.abs(two_.yaw - one.yaw) > 0.3 && two_.zoom === 1, (two_.yaw - one.yaw).toFixed(2));
    const fingers = (type, x, y, wide) => client.send("Input.dispatchTouchEvent", { type, touchPoints: [{ x: x - wide, y, id: 1 }, { x: x + wide, y, id: 2 }] });
    await touch("touchStart", 160, 220);
    await fingers("touchStart", 195, 220, 35);
    for (let i = 1; i < 6; i++) await fingers("touchMove", 195 + i * 4, 220 - i * 4, 35 + i * 12);
    await touch("touchEnd");
    await wait(900);
    const three = await lies();
    check("two fingers bring it nearer and move it", three.id === "lamp" && three.zoom > 1.8 && Math.hypot(...three.at) > 0.004, `${three.zoom.toFixed(2)} ${three.at.map((v) => v.toFixed(3))}`);
    if (shots) await page.screenshot({ path: shots + "/touch-show.png" });
    await get(() => ui.back());
    await wait(500);
    check("back closes it", await get(() => !showcase.shown && character.open));
    if (shots) await page.screenshot({ path: shots + "/touch-character.png" });
    check("touch: no errors", !errors.length, errors.join(" | "));
    await browser.close();
  },
};
(async () => {
  for (const name of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(parts)) await parts[name]();
  done();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
