// Works every component on the pages of the guide: by key, mouse and finger.
// node tests/ui.cjs [fields|lists|choices|drag|touch|pages ...]   all of them by default
const { launch, hands, check, done } = require("./browser.cjs");
const shots = process.env.OUT;
/** The guide on its own page. `S` holds what its examples were set to. */
async function guide(options) {
  const { browser, page, errors } = await launch(options),
    { at, has, click, tap, focus } = hands(page);
  await page.goto((process.env.URL || "http://localhost:8000/") + "ui/");
  await page.waitForFunction(() => window.guide?.ready, null, { timeout: 20000 });
  const wait = (ms) => page.waitForTimeout(ms);
  return {
    browser, page, errors, at, has, click, tap, focus, wait,
    go: async (name) => (await page.evaluate((n) => guide.go(n), name), await wait(160)),
    get: (name) => page.evaluate((n) => guide.S[n], name),
    async press(...keys) {
      for (const k of keys) await page.keyboard.press(k), await wait(50);
    },
    async type(words) {
      await page.keyboard.type(words);
      await wait(70);
    },
    shot: (name) => shots && page.screenshot({ path: `${shots}/ui-${name}.png` }),
    async end(name) {
      check(name + ": no errors", !errors.length, errors.join(" | "));
      await browser.close();
    },
  };
}
const parts = {
  async fields() {
    const { page, at, click, focus, wait, go, get, press, type, shot, end } = await guide();
    await go("Inputs");
    await click("Empty");
    await type("Sable Marrow 12");
    check("typing", (await get("inEmpty")) === "Sable Marrow 12");
    await press("Control+ArrowLeft", "Backspace");
    check("word keys and Backspace", (await get("inEmpty")) === "Sable Marrow12");
    const k = await at("Empty");
    await page.mouse.dblclick(k.l + 40, k.y);
    await wait(60);
    await type("Ada");
    check("a double click takes a word", (await get("inEmpty")) === "Ada Marrow12", await get("inEmpty"));
    await page.mouse.move(k.l + 14, k.y);
    await page.mouse.down();
    await page.mouse.move(k.l + 42, k.y, { steps: 4 });
    await page.mouse.up();
    await press("Delete");
    check("dragging selects", (await get("inEmpty")).length < 11);
    await press("Control+a", "Control+x");
    const cut = await get("inEmpty");
    await press("Control+v");
    check("cut and paste", cut === "" && (await get("inEmpty")).length > 5);
    await press("Tab");
    const on = await focus();
    await press("Shift+Tab");
    check("Tab goes on and back", on === "Filled" && (await focus()) === "Empty");
    await click("Note");
    await press("Control+End", "Enter");
    await type("Third line");
    await press("ArrowUp", "Home");
    await type("> ");
    check("several lines", (await get("note")) === "Key, number 419.\n> Wash Row, third door.\nThird line", JSON.stringify(await get("note")));
    await at("Amount");
    const before = await get("num");
    await page.evaluate(() => ui.focus("Amount", true));
    await press("ArrowRight", "ArrowRight", "ArrowLeft");
    const after = await get("num");
    await press("1", "7");
    check("a number by arrows and digits", after === before + 1 && (await get("num")) === 17);
    await click("Clear");
    check("clear", (await get("find")) === "");
    await shot("fields");
    await end("fields");
  },
  async lists() {
    const { page, has, click, focus, wait, go, get, press, type, shot, end } = await guide();
    await go("Select");
    await click("Quality", "combobox");
    check("a list opens on what is chosen", (await focus()) === "High", await focus());
    await press("ArrowDown", "Enter");
    check("arrow and Enter take the next", (await get("sel")) === "ultra" && !(await has("Ultra", "option")) && (await focus()) === "Quality");
    await press("ArrowLeft");
    check("left steps while it is shut", (await get("sel")) === "high");
    await click("Quality", "combobox");
    await page.mouse.click(1000, 700);
    await wait(60);
    check("a click beside closes", !(await has("Ultra", "option")));
    await click("Stop", "combobox");
    await press("t", "h", "e", " ", "s");
    check("letters jump", /The (Skyway|Gallery)/.test(await focus()), await focus());
    await press("Escape");
    check("Escape leaves it as it was", !(await has("Crown Row", "option")) && (await get("stop")) === "The Quay");
    await go("Autocomplete");
    await click("Place");
    await type("ro");
    await shot("autocomplete");
    check("it proposes", (await has("Crown Row", "option")) && (await has("Wash Row", "option")) && !(await has("The Quay", "option")));
    await press("ArrowDown", "Enter");
    check("and takes the second", !!(await get("ac")), await get("ac"));
    await page.evaluate(() => ui.focus("Places"));
    await type("bell");
    await press("Enter");
    const three = (await get("ac3")).join();
    await press("Escape", "Backspace");
    const two = (await get("ac3")).join();
    await click("Remove The Quay");
    check("several: adds, takes back, removes", three === "The Quay,Crown Row,Bell Bridge" && two === "The Quay,Crown Row" && (await get("ac3")).join() === "Crown Row", three);
    await go("Menus");
    await click("Actions");
    const first = await focus();
    await press("ArrowDown", "ArrowDown", "ArrowRight");
    const inner = await focus();
    await shot("menu");
    await press("ArrowLeft");
    check("a menu and the one inside it", first === "Equip" && inner === "Pocket 1" && (await focus()) === "Move to");
    await press("Escape");
    await page.mouse.click(400, 320, { button: "right" });
    await wait(80);
    check("right click", !(await has("Pocket 1")) && (await page.evaluate(() => ui.stats.layers === 1)));
    await press("Escape");
    await go("Tabs");
    await page.evaluate(() => ui.focus("Pages", true));
    await press("ArrowRight", "ArrowRight", "ArrowRight");
    check("tabs by key, past the disabled one", (await get("tab1")) === "Map");
    await go("Table");
    await click("Damage");
    await click("Boat hook", "row");
    check("a table sorts and chooses", (await get("sort")).key === "damage" && (await get("row")) === "Boat hook");
    await end("lists");
  },
  async choices() {
    const { page, at, click, focus, wait, go, get, press, type, shot, end } = await guide({ viewport: { width: 1280, height: 900 } });
    await go("Choices");
    await click("Weapons");
    await click("Overhead", "radio");
    await click("Vibration");
    check("checkbox, radio, switch", (await get("cb1")) === false && (await get("rad")) === "Overhead" && (await get("sw2")) === true);
    await page.evaluate(() => ui.focus("Fog", true));
    await press("ArrowRight");
    check("segments by key", (await get("seg")) === "Full");
    await go("Slider");
    const k = await at("Music"), near = async (v) => Math.abs((await get("sl0")) - v) < 0.02;
    await page.mouse.click(k.l + k.w * 0.75, k.y);
    await wait(60);
    const jumped = await near(0.75);
    await page.mouse.down();
    await page.mouse.move(k.l + k.w * 0.2, k.y + 40, { steps: 5 });
    await page.mouse.up();
    const dragged = await near(0.2);
    await press("End");
    const full = await near(1);
    await press("ArrowLeft");
    check("a slider by click, drag and key", jumped && dragged && full && Math.abs((await get("sl0")) - 0.99) < 0.001);
    await go("Dialogs");
    await click("Confirm");
    await wait(250);
    await shot("dialog");
    const main = await focus();
    await press("Tab");
    const inside = ["Close", "Cancel", "Discard"].includes(await focus());
    await press("Escape");
    check("a dialog takes the focus, keeps it and gives it back", main === "Discard" && inside && !(await get("d2")) && (await focus()) === "Confirm");
    await click("With fields");
    await wait(250);
    await type("Quay");
    await click("Outfit kind", "combobox");
    await wait(200);
    await press("ArrowDown", "Enter");
    check("a field and a list inside a dialog", (await get("outfit")) === "Quay" && (await get("okind")) === "Evening");
    await page.mouse.click(30, 700);
    await wait(100);
    check("a click on the veil closes it", !(await get("d3")));
    await go("Feedback");
    for (const t of ["Error", "Success"]) await click(t, "button");
    const s = await at("Boot dirk");
    await page.mouse.move(s.x, s.y);
    await wait(700);
    await shot("tip");
    check("notices and tips show", /Range/.test(await page.evaluate(() => ui.words())));
    await end("choices");
  },
  async drag() {
    const { page, at, wait, go, get, shot, end } = await guide({ viewport: { width: 1280, height: 900 } });
    await go("Slots");
    await at("Service revolver");
    const place = (id) => page.evaluate((id) => {
      const n = ui.all().find((n) => String(n.p.place) === id);
      return { x: n.ax + n.w / 2, y: n.ay + n.h / 2 };
    }, id);
    const drag = async (from, to, name) => {
      const f = await place(from), t = await place(to);
      await page.mouse.move(f.x, f.y);
      await page.mouse.down();
      await page.mouse.move((f.x + t.x) / 2, t.y, { steps: 4 });
      await page.mouse.move(t.x, t.y, { steps: 3 });
      await wait(120);
      if (name) await shot(name);
      await page.mouse.up();
      await wait(80);
    };
    await drag("0", "hand", "drag");
    check("two things change places", (await get("held")).hand === "drumgun" && (await get("held"))[0] === "revolver");
    await drag("1", "hand", "drag-bad");
    check("what does not fit goes back", (await get("held")).hand === "drumgun");
    await drag("1", "7");
    await drag("hand", "6");
    check("anything goes on a free slot", (await get("held"))[7] === "vest" && !(await get("held")).hand);
    await end("drag");
  },
  async touch() {
    const { page, at, tap, wait, go, get, shot, end } = await guide({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    const client = await page.context().newCDPSession(page),
      touch = (type, x, y) => client.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1 }] });
    const top = () => page.evaluate(() => ui.all().reduce((a, n) => Math.min(a, n.ay), 0));
    await go("Buttons");
    await touch("touchStart", 200, 600);
    for (let i = 1; i < 9; i++) await touch("touchMove", 200, 600 - i * 40), await wait(16);
    await touch("touchEnd");
    await wait(500);
    check("a finger scrolls", (await top()) < -200);
    await tap("Pages");
    await wait(500);
    await tap("Slider");
    await wait(400);
    check("the pages lie behind an icon", (await page.evaluate(() => location.hash)) === "#Slider");
    const k = await at("Music");
    await touch("touchStart", k.x, k.y);
    for (let i = 1; i < 6; i++) await touch("touchMove", k.x + i * 20, k.y + 2);
    await touch("touchEnd");
    await wait(60);
    check("a slider by finger", (await get("sl0")) > 0.6);
    await go("Slots");
    await shot("phone");
    await end("touch");
  },
  /** Every page at three widths: no error, and nothing wider than the window. */
  async pages() {
    for (const [width, scale] of [[1440, 1], [820, 2], [390, 3]]) {
      const { page, go, end } = await guide({ viewport: { width, height: 900 }, deviceScaleFactor: scale });
      const wide = [];
      for (const name of await page.evaluate(() => guide.pages)) {
        await go(name);
        const over = await page.evaluate(() => {
          const held = (n) => { for (let k = n.parent; k; k = k.parent) if (k.s.scroll === "x" || k.p.over) return true; return false; };
          return ui.all().filter((n) => !held(n) && n.ax + n.w > innerWidth + 1).map(ui.name);
        });
        if (over.length) wide.push(`${name}: ${over.slice(0, 3)}`);
      }
      check(`all pages fit ${width} px`, !wide.length, wide.join(" | "));
      await end(`${width} px`);
    }
    // Only what is in the window gets drawn, so once in a window that holds all of it.
    const { page, go, end } = await guide({ viewport: { width: 1200, height: 5200 } }), cut = [];
    for (const name of await page.evaluate(() => guide.pages)) {
      await go(name);
      if (await page.evaluate(() => Math.max(...ui.all().map((n) => n.ay + n.h)) > innerHeight)) cut.push(name);
    }
    check("all pages are drawn to the end", !cut.length, cut.join(", "));
    await end("whole pages");
  },
};
(async () => {
  for (const name of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(parts)) await parts[name]();
  done();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
