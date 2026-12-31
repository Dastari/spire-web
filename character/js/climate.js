// What the air does to a body. Warm air: blood rises to the skin and sweat
// spreads as a thin, even film that makes it shine; drops only form when asked
// for. Cold air: blood leaves the ends of the body.
export const PLEASANT = 21; // degrees
const step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** v.air in degrees, v.sweat from work or fear. */
export function climate(v) {
  const heat = Math.min(1, Math.max(0, (v.air - PLEASANT) / 21)), chill = step(12, -8, v.air);
  return {
    heat, chill,
    sheen: 1 - (1 - Math.min(1, heat ** 0.75)) * (1 - v.sweat),
    flush: 0.34 * step(0.15, 1, heat),
    cold: Math.max(v.cold, chill), pallor: Math.max(v.pallor, 0.35 * chill),
  };
}
