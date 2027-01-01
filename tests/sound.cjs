// Is there really sound, and does it follow the place? Measures the output.
const { open, check, done } = require("./browser.cjs");
const tap = () => {
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (to, ...rest) {
    if (to instanceof AudioDestinationNode && !(this.context instanceof OfflineAudioContext)) {
      const meter = (window.meter ||= Object.assign(this.context.createAnalyser(), { fftSize: 8192 }));
      connect.call(this, meter);
    }
    return connect.call(this, to, ...rest);
  };
};
(async () => {
  const { browser, page, errors } = await open({ prepare: tap });
  const get = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
  const level = async (ms = 2500) => {
    let sum = 0, low = 0, n = 0;
    for (let t = 0; t < ms; t += 170, n++) {
      const [all, bass] = await get(() => {
        const a = new Float32Array(meter.fftSize), f = new Float32Array(meter.frequencyBinCount);
        meter.getFloatTimeDomainData(a);
        meter.getFloatFrequencyData(f);
        let below = 0, total = 0;
        f.forEach((db, i) => {
          const p = 10 ** (db / 10);
          total += p;
          if ((i * meter.context.sampleRate) / meter.fftSize < 400) below += p;
        });
        return [a.reduce((s, v) => s + v * v, 0) / a.length, below / (total || 1)];
      });
      sum += all;
      low += bass;
      await wait(170);
    }
    return { db: 10 * Math.log10(sum / n + 1e-12), low: low / n };
  };
  check("no sound before a gesture", await get(() => !window.meter || meter.context.state !== "running"));
  await page.keyboard.press("c");
  await wait(2500);
  check("a key starts it", await get(() => window.meter?.context.state === "running"));
  await get(() => sound.set({ music: 0 }));
  await wait(1200);
  const places = {};
  for (const [name, i] of [["alley", 9], ["quay", 4], ["high row", 12]]) {
    await get((i) => jump(i), i);
    await wait(2200);
    places[name] = await level();
    check(name + " is audible", places[name].db > -62 && places[name].db < -12, `${places[name].db.toFixed(1)} dB, ${(places[name].low * 100).toFixed(0)}% below 400 Hz`);
  }
  // Footsteps, on a long straight stretch without music.
  await get(() => jump(5));
  await wait(2200);
  const still = await level(2000);
  await page.keyboard.down("w");
  await page.keyboard.down("Shift");
  await wait(500);
  const steps = await level(2000);
  await page.keyboard.up("w");
  await page.keyboard.up("Shift");
  check("running is louder than standing", steps.db > still.db + 1, `${still.db.toFixed(1)} and ${steps.db.toFixed(1)} dB`);
  // Without her shoes on the same stones.
  await get(() => { character.change("shoes", null); jump(5); });
  await wait(1200);
  await page.keyboard.down("w");
  await page.keyboard.down("Shift");
  await wait(500);
  const bare = await level(2000);
  await page.keyboard.up("w");
  await page.keyboard.up("Shift");
  check("barefoot is quieter than in shoes", bare.db < steps.db - 1, `${bare.db.toFixed(1)} and ${steps.db.toFixed(1)} dB`);
  await get(() => sound.set({ effects: 0, music: 0.65 }));
  await wait(2500);
  const music = await level(4000);
  check("music plays", music.db > -60, music.db.toFixed(1) + " dB");
  await get(() => sound.set({ muted: true }));
  await wait(1500);
  const mute = await level(800);
  check("mute is silent", mute.db < -80, mute.db.toFixed(1) + " dB");
  check("no errors", !errors.length, errors.join(" | "));
  await browser.close();
  done();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
