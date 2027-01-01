// Put into the page of the game: the same handles the lab has, so that pictures and
// tests can be made in the real city. The game's own loop is held while they work.
(() => {
  const own = window.requestAnimationFrame.bind(window), wait = [];
  window.requestAnimationFrame = (f) => (lab.still ? (wait.push(f), 0) : own(f));
  const v = { x: 0, y: 0, z: 1.6, yaw: 0, pitch: 0, ortho: 0, zoom: 1.3, floor: 0, tram: 0, lifts: [0, 0, 0, 0], hands: [0.4, 0.3, 0] };
  window.lab = {
    still: true, v, time: performance.now() / 1000, frames: 0, heard: [], errors: [],
    get damage() { return damage; }, get draw() { return drawing; },
    /** The game goes on by itself again. */
    free() { this.still = false; for (const f of wait.splice(0)) own(f); },
    look(at, to, zoom = 1.3) { const d = to.map((k, i) => k - at[i]); [v.x, v.y, v.z] = at; v.yaw = Math.atan2(d[0], d[1]); v.pitch = Math.atan2(d[2], Math.hypot(d[0], d[1])); v.zoom = zoom; },
    way: () => [Math.sin(v.yaw) * Math.cos(v.pitch), Math.cos(v.yaw) * Math.cos(v.pitch), Math.sin(v.pitch)],
    fire(from, to) { const d = to.map((k, i) => k - from[i]), l = Math.hypot(...d); return damage.shot(from, d.map((k) => k / l)); },
    async run(n, dt = 1 / 60, walker = null) { for (let i = 0; i < n; i++) { this.time += dt; damage.step(dt, walker); drawing(v, this.time); this.frames++; if (i % 8 === 7) await drawing.finished(); } await drawing.finished(); },
  };
  const listen = () => damage.on((name, more, at) => lab.heard.push([name, more, at]));
  listen();
  /** Takes a changed damage.js without loading the city again. */
  lab.again = async () => {
    let back = false; damage.reset().then(() => (back = true)); while (!back) await lab.run(4);
    damage.lamps.reset(); const old = damage;
    // The faces of crates and barrels come back for the new one to find.
    const gl = drawing.gl; gl.activeTexture(gl.TEXTURE12);
    for (const [f] of old.look.was) gl.texSubImage2D(gl.TEXTURE_2D, 0, (f % 585) * 7 + 1, Math.floor(f / 585), 2, 1, gl.RGBA_INTEGER, gl.SHORT, old.city.data, old.city.place(f) + 4);
    (0, eval)((await (await fetch("js/damage.js?" + Math.random())).text()).replace("const DAMAGE =", "window.DAMAGE ="));
    const made = window.DAMAGE.create(drawing, { nav: cityNav }); await made.ready; drawing.damage(made); damage = made; listen(); await lab.run(8);
  };
})();
