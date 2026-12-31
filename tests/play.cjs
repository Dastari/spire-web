// Plays the page the way a visitor would: keys, mouse, menu, controller, touch.
// node tests/play.cjs [keys|menu|pad|touch|hide ...]   all of them by default
const { open, check, done } = require("./browser.cjs");
const shots = process.env.OUT;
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
      await new Promise((ok) => setTimeout(ok, 1300));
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
    const seen = await get(() => [...document.querySelectorAll("#hud > *, #drawer, #status")].filter((e) => !e.hidden && getComputedStyle(e).visibility === "visible" && getComputedStyle(e).display !== "none").map((e) => e.id));
    check("only the menu icon is on the picture", seen.join() === "open", seen.join());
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
      await wait(900);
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
    await wait(1500);
    const top = await get(() => flight.z);
    await get(() => (flight.pitch = 0));
    await wait(2500);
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
    const [text, z] = await get(() => [document.getElementById("prompt").innerText, me.z]);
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
    check("keys: no errors", !errors.length, errors.join(" | "));
    await browser.close();
  },
  async load() {
    // Every file fails once. The city must still be whole.
    const seen = new Set();
    let broken = 0;
    const { browser, page, errors } = await open({
      before: (page) =>
        page.route(/\/(js|data)\/(?!boot)/, (route) => {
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
    const title = () => get(() => menu.page() && document.querySelector("#drawer h2").textContent);
    await wait(500);
    await page.click("#open");
    await wait(400);
    check("the icon opens the drawer", (await title()) === "Lowtown");
    if (shots) await page.screenshot({ path: shots + "/menu.png" });
    const still = await get(() => [me.x, me.y].join());
    await page.keyboard.down("w");
    await wait(500);
    await page.keyboard.up("w");
    check("no walking while it is open", still === (await get(() => [me.x, me.y].join())));
    for (const name of ["Directory", "Views", "Movements", "Graphics", "Sound", "Gameplay", "Controls", "Credits"]) {
      await page.getByRole("button", { name, exact: true }).click();
      await wait(120);
      const wide = await get(() => document.querySelector("#drawer .page").scrollWidth - document.querySelector("#drawer .page").clientWidth);
      check(name + " opens", (await title()) === name && wide <= 0, wide > 0 ? wide + " px too wide" : "");
      if (shots) await page.screenshot({ path: `${shots}/menu-${name.toLowerCase()}.png` });
      await press("Escape");
      check(name + " goes back", (await title()) === "Lowtown");
    }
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
    for (const name of ["Movements", "Gameplay", "Controls"]) offered.push(await page.evaluate((n) => (menu.open(n), document.querySelector("#drawer .page").innerText), name));
    check("the hand lamp is no menu matter", !/lamp/i.test(offered.join()));
    await get(() => menu.open("Views"));
    const camera = page.getByRole("button", { name: /^Camera: / });
    const ways = [];
    for (let i = 0; i < 3; i++) {
      await camera.press("ArrowRight");
      await wait(60);
      ways.push(await camera.getAttribute("aria-label") + " " + (await get(() => (flying ? "free" : overhead ? "overhead" : "street"))));
    }
    check("the menu picks the camera", ways.join() === "Camera: Overhead overhead,Camera: Free free,Camera: Street street", ways.join());
    // Sound by slider
    await get(() => menu.open("Sound"));
    await press("ArrowDown", "ArrowLeft", "ArrowLeft");
    check("arrows move a slider", Math.abs((await get(() => sound.levels.music)) - 0.55) < 0.001, String(await get(() => sound.levels.music)));
    // Rebinding: jump on J, and J's former owner swaps.
    await get(() => menu.open("Controls"));
    await page.getByRole("button", { name: /^Jump, key/ }).click();
    await press("q");
    check("a key can be changed", await get(() => input.keys.jump === "KeyQ" && input.keys.roll === "Space"));
    await wait(400);
    await press("Escape", "Escape");
    check("Escape leaves", (await title()) === null);
    await page.reload();
    await page.waitForFunction(() => window.district && document.getElementById("status").hidden, null, { timeout: 60000 });
    check("settings and keys are kept", await get(() => input.keys.jump === "KeyQ" && Math.abs(settings.music - 0.55) < 0.001));
    await wait(400);
    await press("q");
    await wait(200);
    check("the new key works", await get(() => me.airborne || me.hop > 0));
    // The directory leads somewhere.
    await press("g");
    await page.locator("#drawer input[type=search]").fill("bakery");
    await wait(100);
    const found = await get(() => document.querySelectorAll("#drawer .results .link").length);
    if (!found) await page.locator("#drawer input[type=search]").fill("");
    const first = page.locator("#drawer .results .link").nth(found ? 0 : 40);
    const goal = await first.innerText();
    await first.click();
    await wait(300);
    check("the directory plans a route", await get(() => !!journey && !menu.page()), goal);
    if (shots) { await wait(600); await page.screenshot({ path: shots + "/route.png" }); }
    await press("Escape");
    await wait(300);
    if (shots) await page.screenshot({ path: shots + "/menu-route.png" });
    await page.getByRole("button", { name: "Walk me there" }).click();
    const a = await get(() => [me.x, me.y]);
    await wait(2500);
    check("and walks it", await page.evaluate((a) => journey?.auto && Math.hypot(me.x - a[0], me.y - a[1]) > 1, a));
    await press("Escape");
    await page.getByRole("button", { name: "Skip to the door" }).click();
    check("or skips it", await get(() => !journey));
    // A click on the city shuts the drawer, a drag does not.
    await page.click("#open");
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
  async pad() {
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
    const { browser, page, errors } = await open({ prepare: fake });
    const get = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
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
    check("its buttons are named", /^A/.test(await get(() => document.querySelector(".tips").innerText)));
    for (let i = 0; i < 4; i++) await get(() => tap(13));
    await get(() => tap(0));
    check("the cross pad and A choose", await get(() => menu.page() === "Graphics"), await get(() => menu.page()));
    const q = await get(() => settings.quality);
    await get(() => tap(15));
    check("right changes a setting", q !== (await get(() => settings.quality)));
    await get(() => tap(14));
    await get(() => tap(1));
    await get(() => tap(1));
    check("B goes back and out", await get(() => !menu.page()));
    await get(() => menu.open("Controls"));
    await page.getByRole("button", { name: /^Jump, controller/ }).click();
    await get(() => tap(2));
    check("a button can be changed", await get(() => input.buttons.jump === 2 && input.buttons.interact === 0));
    check("pad: no errors", !errors.length, errors.join(" | "));
    await browser.close();
  },
  async touch() {
    const { browser, page, errors } = await open({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    const get = (f) => page.evaluate(f), wait = (ms) => page.waitForTimeout(ms);
    await wait(700);
    if (shots) await page.screenshot({ path: shots + "/touch.png" });
    const box = await page.locator("#stick").boundingBox();
    check("the stick shows on touch screens", !!box);
    const a = await get(() => [me.x, me.y]);
    const client = await page.context().newCDPSession(page);
    const touch = (type, x, y) => client.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1 }] });
    await touch("touchStart", box.x + 48, box.y + 48);
    await touch("touchMove", box.x + 48, box.y + 8);
    await wait(1200);
    await touch("touchEnd");
    const b = await get(() => [me.x, me.y]);
    check("it walks", Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.5);
    const yaw = await get(() => state.yaw);
    await touch("touchStart", 200, 300);
    for (let i = 1; i < 6; i++) await touch("touchMove", 200 + i * 20, 300);
    await touch("touchEnd");
    check("a finger turns the view", Math.abs((await get(() => state.yaw)) - yaw) > 0.15);
    // Chrome swallows a tap that follows a swipe within an instant.
    await wait(500);
    await page.tap("#open");
    await wait(400);
    if (shots) await page.screenshot({ path: shots + "/touch-menu.png" });
    await page.getByRole("button", { name: "Views" }).tap();
    await page.getByRole("button", { name: "The Quay" }).tap();
    await wait(300);
    check("a view closes the drawer on a phone", await get(() => !menu.page()));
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
