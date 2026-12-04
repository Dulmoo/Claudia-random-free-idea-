// Small math helpers shared by physics, editor and renderer.

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const wrapAngle = (a) => {
  a %= TAU;
  if (a > Math.PI) a -= TAU;
  else if (a < -Math.PI) a += TAU;
  return a;
};

/** Parameter t in [0,1] of the point on segment AB closest to P. */
export function closestParam(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const l2 = abx * abx + aby * aby;
  if (l2 < 1e-12) return 0;
  const t = ((px - ax) * abx + (py - ay) * aby) / l2;
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

export function distToSegment(px, py, ax, ay, bx, by) {
  const t = closestParam(px, py, ax, ay, bx, by);
  return Math.hypot(px - (ax + (bx - ax) * t), py - (ay + (by - ay) * t));
}

export const hsl = (h, s, l, a = 1) => `hsla(${((h % 360) + 360) % 360},${s}%,${l}%,${a})`;
