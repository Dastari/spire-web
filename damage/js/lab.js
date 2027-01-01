"use strict";
// The yard: every material along a wall, floors, steps, water, barrels and crates.
// Move with WASD, Q and E, look with the right button, shoot with the left. R puts all back.
// ?small as a phone sees it, ?packed the one file the game gets.
const lab = { errors: [], heard: [], slowly: 1, still: false };
(async () => {
  const text = (url) => fetch(url).then((r) => { if (!r.ok) throw Error(url); return r.text(); }), ask = new URLSearchParams(location.search);
  const run = (code, name) => { const s = document.createElement("script"); s.text = code + "\n//# sourceURL=" + name; document.body.append(s); };
  // The game's own scripts, two of them with the changes of patches/ in them.
  const game = ["../site/js/mesh.js", "../site/js/shaders.js", "../site/js/figure.js", "../site/js/heroine.js", "../site/js/sable.js", "../site/js/renderer.js"], parts = ["space", "city", "scars", "marks", "bits", "bodies", "props", "things", "relight", "lamps", "damage"];
  const [plan, places, site, ...codes] = await Promise.all([fetch("data/lab/city.json").then((r) => r.json()), fetch("data/lab/places.json").then((r) => r.json()), fetch("../site/data/city.json").then((r) => r.json()), ...game.map(text), ...(ask.has("packed") ? [text("data/damage.js")] : parts.map((p) => text(`js/${p}.js`)))]);
  lab.sounds = await fetch("sounds/hits.json").then((r) => r.json());
  codes.splice(0, game.length).forEach((c, i) => run(c, game[i]));
  const wrap = (codes) => `window.DAMAGE = (() => {\n${codes.join("\n")}\nDAMAGE.sounds = lab.sounds;\nlab.inside = { V, Q, City, material, SCARS, Marks };\nreturn DAMAGE;\n})();`;
  run(ask.has("packed") ? codes[0] : wrap(codes), "damage.js");
  const blob = (url) => fetch(url).then((r) => r.blob());
  window.district = plan.district;
  for (const [key, name] of Object.entries(plan.files)) district[key] = blob("data/lab/" + name);
  window.surfaces = site.surfaces.map(([look, name]) => [look, blob("../site/data/" + name)]);
  const canvas = document.querySelector("canvas"), draw = await createRenderer(canvas), small = ask.has("small");
  let damage;
  // The lab's own ear: near and far, left and right. The game has a better one.
  let ear = null;
  const play = (name, more, at) => {
    const say = ear?.buffer && DAMAGE.ear(name, more);
    if (!say || lab.still) return;
    const d = at.map((k, i) => k - [v.x, v.y, v.z][i]), far = Math.hypot(...d), list = lab.sounds[say.cut], [from, long] = list[Math.floor(Math.random() * list.length)], node = ear.ctx.createBufferSource(), gain = ear.ctx.createGain(), pan = ear.ctx.createStereoPanner();
    gain.gain.value = say.level / (1 + (far / say.reach) ** 2); pan.pan.value = 0.8 * ((d[0] * Math.cos(v.yaw) - d[1] * Math.sin(v.yaw)) / (far + 0.5)); node.buffer = ear.buffer; node.playbackRate.value = say.rate * (0.94 + 0.12 * Math.random());
    node.connect(gain).connect(pan).connect(ear.ctx.destination); node.start(ear.ctx.currentTime + far / 343, from, long);
  };
  const listen = async () => { if (ear) return; ear = { ctx: new AudioContext() }; ear.buffer = await ear.ctx.decodeAudioData(await (await fetch("sounds/hits.mp3")).arrayBuffer()); };
  const start = () => { lab.damage = damage = DAMAGE.create(draw, { small, seed: 7, props: places.props }); draw.damage(damage); damage.on((name, more, at) => { lab.heard.push([name, more, at]); if (lab.heard.length > 4000) lab.heard.shift(); play(name, more, at); }); return damage.ready; };
  const ready = start();
  const v = { x: 1, y: 3, z: 1.6, yaw: 0, pitch: -0.05, ortho: 0, zoom: 0, floor: 0, tram: 0, lifts: [0, 0, 0, 0], hands: [0, 0] }, keys = new Set();
  Object.assign(lab, {
    draw, places, v, frames: 0,
    /** Stand at one spot and look at another. `zoom` 1.3 is the common lens. */
    look(at, to, zoom = 0) { const d = to.map((k, i) => k - at[i]); [v.x, v.y, v.z] = at; v.yaw = Math.atan2(d[0], d[1]); v.pitch = Math.atan2(d[2], Math.hypot(d[0], d[1])); v.zoom = zoom; },
    way: () => [Math.sin(v.yaw) * Math.cos(v.pitch), Math.cos(v.yaw) * Math.cos(v.pitch), Math.sin(v.pitch)],
    fire(from, to) { const d = to.map((k, i) => k - from[i]), l = Math.hypot(...d); return damage.shot(from, d.map((k) => k / l)); },
    /** Frames of a sixtieth, one after the other, whatever the clock says. */
    async run(n, dt = 1 / 60) { for (let i = 0; i < n; i++) { lab.time += dt; damage.step(dt, null); draw(v, lab.time); lab.frames++; if (i % 8 === 7) await draw.finished(); } await draw.finished(); },
    time: 10,
    /** Takes changed parts of damage/js/ without loading the city again. */
    async again() { const back = damage.reset(); let ok = false; back.then(() => (ok = true)); while (!ok) await lab.run(4); run(wrap(await Promise.all(parts.map((p) => text(`js/${p}.js?${Math.random()}`)))), "damage.js"); const old = damage; await start(); old.free?.(); await lab.run(40); },
  });
  draw.set({ resolution: +ask.get("resolution") || 1 });
  canvas.onpointerdown = (e) => {
    listen();
    if (e.button) return canvas.setPointerCapture(e.pointerId);
    const zoom = Math.max(1.28, (innerWidth / innerHeight) * 0.68), x = ((e.clientX / innerWidth) * 2 - 1) / zoom * (innerWidth / innerHeight), y = (1 - (e.clientY / innerHeight) * 2) / zoom, a = lab.way(), r = [Math.cos(v.yaw), -Math.sin(v.yaw), 0], u = [-Math.sin(v.yaw) * Math.sin(v.pitch), -Math.cos(v.yaw) * Math.sin(v.pitch), Math.cos(v.pitch)], d = a.map((k, i) => k + r[i] * x + u[i] * y), l = Math.hypot(...d);
    damage.shot([v.x, v.y, v.z], d.map((k) => k / l));
  };
  canvas.oncontextmenu = (e) => e.preventDefault();
  canvas.onpointermove = (e) => { if (e.buttons & 2) { v.yaw += e.movementX * 0.003; v.pitch = Math.max(-1.5, Math.min(1.5, v.pitch - e.movementY * 0.003)); } };
  onkeydown = (e) => { keys.add(e.code); if (e.code === "KeyR") damage.reset(); };
  onkeyup = (e) => keys.delete(e.code);
  let last = performance.now();
  (function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, Math.max(0.001, (now - last) / 1000)); last = now;
    if (lab.still) return;
    const f = keys.has("KeyW") - keys.has("KeyS"), s = keys.has("KeyD") - keys.has("KeyA"), step = dt * (keys.has("ShiftLeft") ? 6 : 2.2);
    v.x += (Math.sin(v.yaw) * f + Math.cos(v.yaw) * s) * step; v.y += (Math.cos(v.yaw) * f - Math.sin(v.yaw) * s) * step; v.z += (keys.has("KeyE") - keys.has("KeyQ")) * step;
    lab.time += dt * lab.slowly; damage.step(dt * lab.slowly, null); draw(v, lab.time); lab.frames++;
  })(last);
  await Promise.all([draw.enrich(), ready]);
  lab.there = true;
})().catch((e) => { console.error(e); lab.errors.push(String(e.stack || e)); });
