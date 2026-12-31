// How she moves through the world, for everything that hangs from her: cloth
// and hair. Her place is { x, y, z, yaw }: metres, and radians clockwise seen
// from above, as the game keeps it. Her own directions: x to her right, y
// ahead, z up.
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export function createMotion() {
  let last = null;
  const out = { yaw: 0, c: 1, s: 0, vx: 0, vy: 0, vz: 0, w: 0, thrown: false };
  /** One step. Gives her speed in her own directions and her turning, anticlockwise. */
  out.step = (place, dt) => {
    const at = { x: place?.x || 0, y: place?.y || 0, z: place?.z || 0, yaw: place?.yaw || 0 };
    out.yaw = at.yaw; out.c = Math.cos(at.yaw); out.s = Math.sin(at.yaw);
    if (!last) last = at;
    if (dt > 0) {
      const dx = at.x - last.x, dy = at.y - last.y, turn = wrap(at.yaw - last.yaw);
      out.thrown = Math.hypot(dx, dy, at.z - last.z) > Math.max(0.5, 14 * dt); // carried off: a lift, a jump on the map
      if (out.thrown) out.vx = out.vy = out.vz = out.w = 0;
      else { out.vx = (out.c * dx - out.s * dy) / dt; out.vy = (out.s * dx + out.c * dy) / dt; out.vz = (at.z - last.z) / dt; out.w = Math.max(-16, Math.min(16, -turn / dt)); }
      last = at;
    }
    return out;
  };
  /** Between the world (seen from her feet) and her own directions. */
  out.toWorld = (v) => [out.c * v[0] + out.s * v[1], out.c * v[1] - out.s * v[0], v[2]];
  out.toHer = (v) => [out.c * v[0] - out.s * v[1], out.c * v[1] + out.s * v[0], v[2]];
  /** Bone matrices, rows of 3x4, turned with her into the world. */
  out.turn = (m, to = new Float32Array(m.length)) => {
    for (let i = 0; i < m.length; i += 12) for (let k = 0; k < 4; k++) { const x = m[i + k], y = m[i + 4 + k]; to[i + k] = out.c * x + out.s * y; to[i + 4 + k] = out.c * y - out.s * x; to[i + 8 + k] = m[i + 8 + k]; }
    return to;
  };
  return out;
}
