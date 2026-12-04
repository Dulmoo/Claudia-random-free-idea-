// Collider factories. A collider is a circle or a capsule (segment with radius).
// Kinematic colliders rotate around a pivot ("spin" = constant, "swing" = sinusoidal).
// Geometry is given in absolute coordinates for angle 0; the world transforms it each step.

const DEFAULTS = {
  r: 3,
  restitution: 0.4,
  friction: 0.4,
  sound: false,
  elementId: -1,
  part: 0,
  surf: 0,
  motion: null,
  pivotX: 0,
  pivotY: 0,
};

function base(kind, o) {
  const c = { ...DEFAULTS, ...o, kind };
  c.isCircle = kind === 'circle';
  c.px = c.pivotX;
  c.py = c.pivotY;
  c.id = -1;
  // world-space state
  c.wax = c.way = c.wbx = c.wby = 0;
  c.tx = 1;
  c.ty = 0;
  c.angVel = 0;
  // collision bounds for the broadphase (filled by finalize)
  c.minx = c.miny = c.maxx = c.maxy = 0;
  return c;
}

export function capsule(o) {
  const c = base('capsule', o);
  c.lax = o.ax - c.px;
  c.lay = o.ay - c.py;
  c.lbx = o.bx - c.px;
  c.lby = o.by - c.py;
  return c;
}

export function circle(o) {
  const c = base('circle', o);
  c.lax = o.x - c.px;
  c.lay = o.y - c.py;
  c.lbx = c.lax;
  c.lby = c.lay;
  return c;
}

/** Computes the (static) broadphase bounds, covering the whole swept area for kinematic colliders. */
export function finalizeBounds(c) {
  if (c.motion) {
    const ext = Math.max(Math.hypot(c.lax, c.lay), Math.hypot(c.lbx, c.lby)) + c.r;
    c.minx = c.px - ext;
    c.maxx = c.px + ext;
    c.miny = c.py - ext;
    c.maxy = c.py + ext;
  } else {
    c.minx = Math.min(c.lax, c.lbx) + c.px - c.r;
    c.maxx = Math.max(c.lax, c.lbx) + c.px + c.r;
    c.miny = Math.min(c.lay, c.lby) + c.py - c.r;
    c.maxy = Math.max(c.lay, c.lby) + c.py + c.r;
  }
}

/** Sets world-space endpoints for rotation angle `th` (radians) and angular velocity `w`. */
export function transformCollider(c, th, w) {
  const cs = Math.cos(th);
  const sn = Math.sin(th);
  c.wax = c.px + c.lax * cs - c.lay * sn;
  c.way = c.py + c.lax * sn + c.lay * cs;
  c.wbx = c.px + c.lbx * cs - c.lby * sn;
  c.wby = c.py + c.lbx * sn + c.lby * cs;
  c.angVel = w;
  const dx = c.wbx - c.wax;
  const dy = c.wby - c.way;
  const len = Math.hypot(dx, dy);
  if (len > 1e-9) {
    c.tx = dx / len;
    c.ty = dy / len;
  }
}
