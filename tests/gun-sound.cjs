// Does everything the gun does sound, and as loud as it should? Follows which
// cut of gun.mp3 starts when, and measures what comes out.
const { open, check, done } = require("./browser.cjs");
const tap = () => {
  const connect = AudioNode.prototype.connect, start = AudioBufferSourceNode.prototype.start;
  AudioNode.prototype.connect = function (to, ...rest) {
    if (to instanceof AudioDestinationNode && !(this.context instanceof OfflineAudioContext)) connect.call(this, (window.meter ||= Object.assign(this.context.createAnalyser(), { fftSize: 16384 })));
    return connect.call(this, to, ...rest);
  };
  window.started = [];
  window.struck = 0;
  AudioBufferSourceNode.prototype.start = function (when, from, long) {
    if (from !== undefined && long !== undefined && this.buffer?.duration > 50) struck++; // hits.mp3
    else if (from !== undefined && long !== undefined && this.buffer?.duration > 25) started.push([from, (when || 0) - this.context.currentTime]);
    return start.call(this, when, ...(from === undefined ? [] : long === undefined ? [from] : [from, long]));
  };
};
(async () => {
  const { browser, page, errors } = await open({ prepare: tap, viewport: { width: 640, height: 400 } });
  const get = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
  const names = () => get(() => started.splice(0).map(([from]) => Object.entries(WEAPONS.sounds).find(([, l]) => l.some(([s]) => Math.abs(s - from) < 0.06))?.[0]));
  /** The loudest value, and the mean, of what comes out for so long. */
  const level = (ms) => get((ms) => new Promise((ok) => {
    const a = new Float32Array(meter.fftSize), until = performance.now() + ms;
    let peak = 0, sum = 0, n = 0;
    (function look() {
      meter.getFloatTimeDomainData(a);
      for (const v of a) (peak = Math.max(peak, Math.abs(v))), (sum += v * v);
      n += a.length;
      performance.now() < until ? setTimeout(look, 150) : ok({ peak: 20 * Math.log10(peak + 1e-9), mean: 10 * Math.log10(sum / n + 1e-12) });
    })();
  }), ms);
  await page.waitForFunction(() => arms?.gun, null, { timeout: 30000, polling: 100 });
  await page.keyboard.press("l"); // any key lets the browser play
  await get(() => sound.set({ music: 0 }));
  await wait(1500);
  await get(() => { window.shotsFired = 0; arms.gun.on((name) => (shotsFired += name === "shot")); });
  const quiet = await level(900);
  await names();
  await page.keyboard.press("1");
  await wait(1100);
  let heard = await names();
  check("it leaves its place", heard.includes("holster"), heard.join());
  await page.keyboard.down("Enter");
  await page.waitForFunction(() => shotsFired > 0, null, { timeout: 10000, polling: 20 }); // measured from the first shot on
  const burst = await level(1500);
  await page.keyboard.up("Enter");
  await wait(900);
  heard = await names();
  for (let i = 0; i < 20 && !heard.some((h) => h.startsWith("case")); i++) await wait(500), heard.push(...(await names())); // a slow picture lets the brass fall late
  const of = (n) => heard.filter((h) => h === n).length, shots = await get(() => shotsFired);
  check("every shot sounds, with its echo", shots > 1 && of("shot") === shots && of("tail") === shots, `${shots} shots, ${of("shot")} heard`);
  const struck = of("hitstone") + of("hitwater") + (await get(() => window.struck));
  check("shots strike and cases ring", struck > 0 && of("case") + of("casemetal") > 0, `${struck} and ${of("case") + of("casemetal")}`);
  check("a burst is loud and does not clip", burst.peak > -9 && burst.peak < -1 && burst.mean > quiet.mean + 9, // a slow machine fires few shots in this time
    `peak ${burst.peak.toFixed(1)} dB, mean ${burst.mean.toFixed(1)} against ${quiet.mean.toFixed(1)} dB`);
  await page.waitForFunction(() => !arms.gun.gun.cycle, null, { timeout: 20000 });
  await page.keyboard.press("r");
  const change = await level(1200);
  await page.waitForFunction(() => !arms.gun.gun.clip, null, { timeout: 40000 });
  heard = await names();
  check("the magazine is heard out, fetched and in", ["release", "magout", "grab", "magin"].every((n) => heard.includes(n)), heard.join());
  check("quieter than a shot, louder than nothing", change.peak < burst.peak - 6 && change.peak > quiet.peak, `${change.peak.toFixed(1)} dB`);
  const over = async (ms) => (await wait(ms), page.waitForFunction(() => !arms.gun.gun.clip, null, { timeout: 40000 })); // the movement has ended
  await page.keyboard.press("2");
  await over(900);
  await page.keyboard.press("3");
  await over(1800);
  heard = await names();
  check("selector and stock", heard.includes("selector") && heard.filter((n) => n === "stock").length === 2, heard.join());
  await get(() => sound.set({ muted: true }));
  await wait(300);
  await names();
  await page.keyboard.press("Enter", { delay: 500 });
  check("mute keeps it still", !(await names()).length);
  check("no errors", !errors.length, errors.join(" | "));
  await browser.close();
  done();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
