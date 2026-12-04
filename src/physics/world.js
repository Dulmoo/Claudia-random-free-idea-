// Murmelwerk physics: a small, deterministic 2D engine specialised for marbles.
//
//  * Marbles are spinning discs (rolling friction emerges from Coulomb friction + angular momentum).
//  * The environment is made of circles and capsules, optionally kinematic (spinning / swinging).
//  * Fields (wells, fans), portals, catchers and emitters are handled as sensors.
//  * Everything advances in fixed 1/240 s steps -> identical results on every machine for a given seed.

import { clamp } from '../util/math.js';
import { createRng } from '../util/rng.js';
import { finalizeBounds, transformCollider } from './collider.js';

export const FIXED_DT = 1 / 240;
export const MAX_SPEED = 2600;
export const MAX_STEPS_PER_ADVANCE = 40;

const REST_THRESHOLD = 40; // below this approach speed there is no bounce (kills micro-jitter)
const EVENT_MIN_SPEED = 28; // minimum approach speed for a "hit" event
const EVENT_COOLDOWN = 0.06; // seconds between events of the same marble/collider pair
const PORTAL_COOLDOWN = 0.4;
const LOOP_ENTRY_SPEED = 220;
const IDLE_SPEED = 16; // below this a marble counts as lying still
const IDLE_LIMIT = 8; // seconds of lying still before a marble dissolves
const WALL_DAMPING = 0.88; // tangential speed kept when a marble touches a side wall
const GRID_CELL = 64;
const GRID_OFFSET_X = 256;
const GRID_OFFSET_Y = 768;

let nextMarbleId = 1;

export class World {
  constructor(opts = {}) {
    this.width = opts.width ?? 1600;
    this.height = opts.height ?? 1000;
    this.configure({
      gravity: 900,
      drag: 0.015,
      boundsMode: 'void',
      marbleCollisions: true,
      maxMarbles: 150,
      marbleRestitution: 0.6,
      marbleFriction: 0.2,
      ...opts,
    });
    this.seed = opts.seed ?? 1;
    this.colliders = [];
    this.kinematic = [];
    this.fields = [];
    this.portals = [];
    this.catchers = [];
    this.emitters = [];
    this.emitStates = [];
    this.marbles = [];
    this.events = [];
    this._cand = [];
    this._stamp = new Int32Array(0);
    this._stampId = 0;
    this._cellNext = new Int32Array(0);
    this._cellHead = new Int32Array(0);
    this._maxR = 10;
    this.reset(this.seed);
    this._buildGrid();
  }

  configure(o) {
    if (o.gravity !== undefined) this.gravity = o.gravity;
    if (o.drag !== undefined) this.drag = o.drag;
    if (o.boundsMode !== undefined) this.boundsMode = o.boundsMode;
    if (o.marbleCollisions !== undefined) this.marbleCollisions = o.marbleCollisions;
    if (o.maxMarbles !== undefined) this.maxMarbles = o.maxMarbles;
    if (o.marbleRestitution !== undefined) this.marbleRestitution = o.marbleRestitution;
    if (o.marbleFriction !== undefined) this.marbleFriction = o.marbleFriction;
  }

  /** Clears marbles and rewinds time; geometry stays. */
  reset(seed = this.seed) {
    this.seed = seed;
    this.rng = createRng(seed);
    this.time = 0;
    this.stepCount = 0;
    this.acc = 0;
    this.marbles = [];
    this.events = [];
    this.stats = { spawned: 0, removed: 0, caught: 0, hits: 0 };
    this.emitStates = this.emitters.map((e) => ({ def: e, nextT: e.phase, emitted: 0 }));
    this._maxR = 10;
  }

  /** Replaces all geometry. Marbles and emitter timers are preserved. */
  setGeometry(geo) {
    this.colliders = geo.colliders ?? [];
    this.kinematic = [];
    this.colliders.forEach((c, i) => {
      c.id = i;
      finalizeBounds(c);
      if (c.motion) this.kinematic.push(c);
      else transformCollider(c, 0, 0);
    });
    this.fields = geo.fields ?? [];
    this.portals = geo.portals ?? [];
    this.catchers = geo.catchers ?? [];
    const previous = new Map(this.emitStates.map((s) => [s.def.elementId, s]));
    this.emitters = geo.emitters ?? [];
    this.emitStates = this.emitters.map((e) => {
      const old = previous.get(e.elementId);
      if (old) {
        old.def = e;
        old.nextT = Math.min(old.nextT, this.time + e.interval);
        return old;
      }
      return { def: e, nextT: this.time === 0 ? e.phase : this.time + 0.02, emitted: 0 };
    });
    this._updateKinematics(this.time);
    this._buildGrid();
  }

  addMarble(x, y, vx = 0, vy = 0, o = {}) {
    const r = o.r ?? 9;
    const m = {
      id: nextMarbleId++,
      x, y, vx, vy, r,
      m: r * r * 0.01,
      angle: 0,
      w: 0,
      hue: o.hue ?? 200,
      age: 0,
      px: x,
      py: y,
      pcd: 0,
      idle: 0,
      hitC: [-1, -1, -1, -1],
      hitT: [-1, -1, -1, -1],
      hitP: 0,
      dead: false,
    };
    if (r > this._maxR) this._maxR = r;
    this.marbles.push(m);
    this.stats.spawned++;
    return m;
  }

  /** Feeds real elapsed time; returns the number of fixed steps taken. */
  advance(dt) {
    this.acc += Math.min(dt, 0.25);
    let n = 0;
    while (this.acc >= FIXED_DT * 0.999999 && n < MAX_STEPS_PER_ADVANCE) {
      this.step();
      this.acc -= FIXED_DT;
      n++;
    }
    if (n === MAX_STEPS_PER_ADVANCE) this.acc = 0;
    return n;
  }

  step() {
    const dt = FIXED_DT;
    this.stepCount++;
    this.time = this.stepCount * dt;
    const t = this.time;
    this._updateKinematics(t);
    this._emit(t);

    const marbles = this.marbles;
    const g = this.gravity;
    const dragK = Math.max(0, 1 - this.drag * dt);
    const fields = this.fields;
    for (let i = 0; i < marbles.length; i++) {
      const m = marbles[i];
      m.px = m.x;
      m.py = m.y;
      let ax = 0;
      let ay = g;
      for (let f = 0; f < fields.length; f++) {
        const fl = fields[f];
        const dx = fl.x - m.x;
        const dy = fl.y - m.y;
        const d2 = dx * dx + dy * dy;
        if (d2 >= fl.r * fl.r) continue;
        const d = Math.sqrt(d2);
        if (fl.kind === 'well') {
          const k = 1 - d / fl.r;
          if (d > 1e-3) {
            ax += (dx / d) * fl.strength * k - (dy / d) * (fl.swirl || 0) * k;
            ay += (dy / d) * fl.strength * k + (dx / d) * (fl.swirl || 0) * k;
          }
        } else {
          const k = Math.min(1, (1 - d / fl.r) * 3);
          ax += fl.ax * k;
          ay += fl.ay * k;
        }
      }
      m.vx = (m.vx + ax * dt) * dragK;
      m.vy = (m.vy + ay * dt) * dragK;
      const sp2 = m.vx * m.vx + m.vy * m.vy;
      if (sp2 > MAX_SPEED * MAX_SPEED) {
        const k = MAX_SPEED / Math.sqrt(sp2);
        m.vx *= k;
        m.vy *= k;
      }
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.angle += m.w * dt;
      m.age += dt;
      if (sp2 < IDLE_SPEED * IDLE_SPEED) {
        m.idle += dt;
        if (m.idle > IDLE_LIMIT) m.dead = true;
      } else {
        m.idle = 0;
      }
    }

    if (this.marbleCollisions && marbles.length > 1) this._collideMarbles();

    for (let iter = 0; iter < 2; iter++) {
      for (let i = 0; i < marbles.length; i++) this._collideStatic(marbles[i], iter === 0);
    }

    this._sensors(t);
    this._bounds();

    // compact dead marbles
    let w = 0;
    for (let i = 0; i < marbles.length; i++) {
      const m = marbles[i];
      if (m.dead) {
        this.stats.removed++;
        continue;
      }
      marbles[w++] = m;
    }
    marbles.length = w;
  }

  // ---------------------------------------------------------------- kinematics

  _updateKinematics(t) {
    for (let i = 0; i < this.kinematic.length; i++) {
      const c = this.kinematic[i];
      const mo = c.motion;
      let th;
      let w;
      if (mo.type === 'spin') {
        th = mo.phase + mo.omega * t;
        w = mo.omega;
      } else {
        const arg = mo.omega * t + mo.phase;
        th = mo.center + mo.amp * Math.sin(arg);
        w = mo.amp * mo.omega * Math.cos(arg);
      }
      transformCollider(c, th, w);
    }
  }

  // ---------------------------------------------------------------- emitters

  _emit(t) {
    for (let i = 0; i < this.emitStates.length; i++) {
      const s = this.emitStates[i];
      const e = s.def;
      let guard = 0;
      while (s.nextT <= t && (e.count === 0 || s.emitted < e.count) && guard++ < 4) {
        s.nextT += Math.max(0.02, e.interval);
        if (this.marbles.length >= this.maxMarbles) continue;
        this._spawn(e);
        s.emitted++;
      }
      if (guard >= 4 && s.nextT < t) s.nextT = t + e.interval;
    }
  }

  _spawn(e) {
    const a = e.angle + (this.rng.next() - 0.5) * e.spread;
    const hue = e.hue + (this.rng.next() - 0.5) * 2 * e.hueJitter;
    return this.addMarble(e.x, e.y, Math.cos(a) * e.speed, Math.sin(a) * e.speed, { r: e.radius, hue });
  }

  // ---------------------------------------------------------------- broadphase

  _buildGrid() {
    this._nx = Math.ceil((this.width + GRID_OFFSET_X * 2) / GRID_CELL);
    this._ny = Math.ceil((this.height + GRID_OFFSET_Y + 256) / GRID_CELL);
    this._cells = new Array(this._nx * this._ny);
    for (const c of this.colliders) {
      const x0 = this._cx(c.minx);
      const x1 = this._cx(c.maxx);
      const y0 = this._cy(c.miny);
      const y1 = this._cy(c.maxy);
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const k = y * this._nx + x;
          (this._cells[k] || (this._cells[k] = [])).push(c);
        }
      }
    }
    if (this._stamp.length < this.colliders.length) this._stamp = new Int32Array(this.colliders.length + 64);
  }

  _cx(x) {
    return clamp(Math.floor((x + GRID_OFFSET_X) / GRID_CELL), 0, this._nx - 1);
  }

  _cy(y) {
    return clamp(Math.floor((y + GRID_OFFSET_Y) / GRID_CELL), 0, this._ny - 1);
  }

  // ---------------------------------------------------------------- marble vs. environment

  _collideStatic(m, first) {
    if (m.dead || this.colliders.length === 0) return;
    const x0 = this._cx(m.x - m.r);
    const x1 = this._cx(m.x + m.r);
    const y0 = this._cy(m.y - m.r);
    const y1 = this._cy(m.y + m.r);
    const stampId = ++this._stampId;
    const stamp = this._stamp;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const cell = this._cells[y * this._nx + x];
        if (!cell) continue;
        for (let k = 0; k < cell.length; k++) {
          const c = cell[k];
          if (stamp[c.id] === stampId) continue;
          stamp[c.id] = stampId;
          this._collide(m, c, first);
        }
      }
    }
  }

  _collide(m, c, report) {
    let cx;
    let cy;
    if (c.isCircle) {
      cx = c.wax;
      cy = c.way;
    } else {
      const abx = c.wbx - c.wax;
      const aby = c.wby - c.way;
      const l2 = abx * abx + aby * aby;
      let t = l2 > 1e-9 ? ((m.x - c.wax) * abx + (m.y - c.way) * aby) / l2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      cx = c.wax + abx * t;
      cy = c.way + aby * t;
    }
    const dx = m.x - cx;
    const dy = m.y - cy;
    const rr = m.r + c.r;
    const d2 = dx * dx + dy * dy;
    if (d2 >= rr * rr) return;

    const d = Math.sqrt(d2);
    let nx;
    let ny;
    let pen = rr - d;
    if (d > 1e-6) {
      nx = dx / d;
      ny = dy / d;
      // Fast marbles can jump across a thin shape within one step. If the previous position lay on the
      // opposite side, resolve against that side instead of pushing the marble through.
      if (nx * (m.px - cx) + ny * (m.py - cy) < -1e-6) {
        nx = -nx;
        ny = -ny;
        pen = rr + d;
      }
    } else if (!c.isCircle && (c.wbx !== c.wax || c.wby !== c.way)) {
      // marble centre exactly on the segment: pick the side opposing its motion
      nx = -c.ty;
      ny = c.tx;
      if (nx * m.vx + ny * m.vy > 0) {
        nx = -nx;
        ny = -ny;
      }
    } else {
      const sp = Math.hypot(m.vx, m.vy);
      nx = sp > 1e-6 ? -m.vx / sp : 0;
      ny = sp > 1e-6 ? -m.vy / sp : -1;
    }
    m.x += nx * pen;
    m.y += ny * pen;

    // velocity of the shape at the contact point
    let svx = 0;
    let svy = 0;
    if (c.angVel !== 0) {
      const rx = cx - c.px;
      const ry = cy - c.py;
      svx = -c.angVel * ry;
      svy = c.angVel * rx;
    }
    if (c.surf !== 0) {
      svx += c.tx * c.surf;
      svy += c.ty * c.surf;
    }

    // marble surface velocity at the contact point (centre velocity + spin)
    const sx = m.vx + m.w * m.r * ny;
    const sy = m.vy - m.w * m.r * nx;
    const rvx = sx - svx;
    const rvy = sy - svy;
    const vn = rvx * nx + rvy * ny;
    if (vn >= 0) return;

    const e = -vn > REST_THRESHOLD ? c.restitution : 0;
    const dvn = -(1 + e) * vn;
    m.vx += nx * dvn;
    m.vy += ny * dvn;

    // friction
    const tx = -ny;
    const ty = nx;
    const maxF = c.friction * dvn;
    if (c.surf !== 0) {
      // conveyor: the belt drags the marble's centre, the marble rolls along with it
      const vtc = (m.vx - svx) * tx + (m.vy - svy) * ty;
      const dvt = clamp(-vtc, -maxF, maxF);
      m.vx += tx * dvt;
      m.vy += ty * dvt;
      m.w = ((m.vx - svx) * tx + (m.vy - svy) * ty) / m.r;
    } else {
      const vt = rvx * tx + rvy * ty;
      const dvt = clamp(-vt / 3, -maxF, maxF);
      m.vx += tx * dvt;
      m.vy += ty * dvt;
      m.w += (-2 * dvt) / m.r;
    }

    if (report && c.sound && -vn >= EVENT_MIN_SPEED && this._cooldownOk(m, c.id)) {
      this.stats.hits++;
      this.events.push({
        kind: 'hit',
        t: this.time,
        elementId: c.elementId,
        part: c.part,
        speed: -vn,
        x: m.x - nx * m.r,
        y: m.y - ny * m.r,
        marble: m.id,
        hue: m.hue,
      });
    }
  }

  _cooldownOk(m, cid) {
    const ids = m.hitC;
    const ts = m.hitT;
    for (let i = 0; i < 4; i++) {
      if (ids[i] === cid) {
        if (this.time - ts[i] < EVENT_COOLDOWN) {
          ts[i] = this.time;
          return false;
        }
        ts[i] = this.time;
        return true;
      }
    }
    const p = m.hitP;
    ids[p] = cid;
    ts[p] = this.time;
    m.hitP = (p + 1) & 3;
    return true;
  }

  // ---------------------------------------------------------------- marble vs. marble

  _collideMarbles() {
    const marbles = this.marbles;
    const n = marbles.length;
    const cs = Math.max(40, this._maxR * 2 + 2);
    const nx = Math.ceil(this.width / cs) + 3;
    const ny = Math.ceil(this.height / cs) + 8;
    if (this._cellHead.length < nx * ny) this._cellHead = new Int32Array(nx * ny);
    if (this._cellNext.length < n) this._cellNext = new Int32Array(n + 64);
    const head = this._cellHead;
    const next = this._cellNext;
    head.fill(-1, 0, nx * ny);
    const cellOf = (m) => {
      const cx = clamp(Math.floor(m.x / cs) + 1, 0, nx - 1);
      const cy = clamp(Math.floor(m.y / cs) + 4, 0, ny - 1);
      return cy * nx + cx;
    };
    for (let i = 0; i < n; i++) {
      const c = cellOf(marbles[i]);
      next[i] = head[c];
      head[c] = i;
    }
    for (let i = 0; i < n; i++) {
      const a = marbles[i];
      const cx = clamp(Math.floor(a.x / cs) + 1, 0, nx - 1);
      const cy = clamp(Math.floor(a.y / cs) + 4, 0, ny - 1);
      for (let yy = Math.max(0, cy - 1); yy <= Math.min(ny - 1, cy + 1); yy++) {
        for (let xx = Math.max(0, cx - 1); xx <= Math.min(nx - 1, cx + 1); xx++) {
          for (let j = head[yy * nx + xx]; j >= 0; j = next[j]) {
            if (j > i) this._pair(a, marbles[j]);
          }
        }
      }
    }
  }

  _pair(a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const rr = a.r + b.r;
    const d2 = dx * dx + dy * dy;
    if (d2 >= rr * rr) return;
    const d = Math.sqrt(d2);
    let nx = 1;
    let ny = 0;
    if (d > 1e-6) {
      nx = dx / d;
      ny = dy / d;
    }
    const ia = 1 / a.m;
    const ib = 1 / b.m;
    const s = ia + ib;
    const pen = rr - d;
    a.x -= nx * pen * (ia / s);
    a.y -= ny * pen * (ia / s);
    b.x += nx * pen * (ib / s);
    b.y += ny * pen * (ib / s);

    const rvn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (rvn >= 0) return;
    const e = -rvn > REST_THRESHOLD ? this.marbleRestitution : 0;
    const j = (-(1 + e) * rvn) / s;
    a.vx -= j * ia * nx;
    a.vy -= j * ia * ny;
    b.vx += j * ib * nx;
    b.vy += j * ib * ny;

    // tangential friction with spin
    const tx = -ny;
    const ty = nx;
    const vt = (b.vx - a.vx) * tx + (b.vy - a.vy) * ty - b.w * b.r - a.w * a.r;
    const jt = clamp(-vt / (3 * s), -this.marbleFriction * j, this.marbleFriction * j);
    a.vx -= jt * ia * tx;
    a.vy -= jt * ia * ty;
    b.vx += jt * ib * tx;
    b.vy += jt * ib * ty;
    a.w += (-2 * jt * ia) / a.r;
    b.w += (-2 * jt * ib) / b.r;
  }

  // ---------------------------------------------------------------- sensors

  _sensors(t) {
    const marbles = this.marbles;
    for (let i = 0; i < marbles.length; i++) {
      const m = marbles[i];
      if (m.dead) continue;

      for (let p = 0; p < this.portals.length; p++) {
        const po = this.portals[p];
        if (t < m.pcd) continue;
        const dx = m.x - po.x;
        const dy = m.y - po.y;
        if (dx * dx + dy * dy >= po.r * po.r) continue;
        const target = this.portals[po.other];
        if (!target) continue;
        const speed = Math.hypot(m.vx, m.vy);
        let dirx;
        let diry;
        if (target.mode === 'fixed' || speed < 30) {
          dirx = Math.cos(target.angle);
          diry = Math.sin(target.angle);
        } else {
          dirx = m.vx / speed;
          diry = m.vy / speed;
        }
        const out = Math.max(speed, 90);
        this.events.push({ kind: 'portal', t, elementId: po.elementId, side: po.side, speed, x: po.x, y: po.y, marble: m.id, hue: m.hue });
        m.x = target.x + dirx * (target.r + m.r + 4);
        m.y = target.y + diry * (target.r + m.r + 4);
        m.vx = dirx * out;
        m.vy = diry * out;
        m.pcd = t + PORTAL_COOLDOWN;
        this.events.push({ kind: 'portal', t, elementId: target.elementId, side: target.side, speed: out, x: target.x, y: target.y, marble: m.id, hue: m.hue });
        break;
      }

      for (let c = 0; c < this.catchers.length; c++) {
        const ca = this.catchers[c];
        const dx = m.x - ca.x;
        const dy = m.y - ca.y;
        if (dx * dx + dy * dy >= ca.r * ca.r) continue;
        this.stats.caught++;
        this.events.push({ kind: 'catch', t, elementId: ca.elementId, speed: Math.hypot(m.vx, m.vy), x: ca.x, y: ca.y, marble: m.id, hue: m.hue });
        const em = ca.mode === 'recycle' ? this._nearestEmitter(m.x, m.y) : null;
        if (em) {
          const a = em.angle + (this.rng.next() - 0.5) * em.spread;
          m.x = em.x;
          m.y = em.y;
          m.vx = Math.cos(a) * em.speed;
          m.vy = Math.sin(a) * em.speed;
          m.w = 0;
          m.pcd = t + 0.1;
        } else {
          m.dead = true;
        }
        break;
      }
    }
  }

  _nearestEmitter(x, y) {
    let best = null;
    let bd = Infinity;
    for (const e of this.emitters) {
      const d = (e.x - x) ** 2 + (e.y - y) ** 2;
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    return best;
  }

  // ---------------------------------------------------------------- bounds

  _bounds() {
    const W = this.width;
    const H = this.height;
    const mode = this.boundsMode;
    const marbles = this.marbles;
    for (let i = 0; i < marbles.length; i++) {
      const m = marbles[i];
      if (m.dead) continue;
      if (!Number.isFinite(m.x) || !Number.isFinite(m.y)) {
        m.dead = true;
        continue;
      }
      if (m.y < -2200) {
        m.dead = true;
        continue;
      }
      if (mode === 'void') {
        if (m.y > H + 160 || m.x < -160 || m.x > W + 160) m.dead = true;
      } else {
        if (m.x < m.r) {
          m.x = m.r;
          m.vy *= WALL_DAMPING;
          if (m.vx < 0) m.vx *= -0.6;
        } else if (m.x > W - m.r) {
          m.x = W - m.r;
          m.vy *= WALL_DAMPING;
          if (m.vx > 0) m.vx *= -0.6;
        }
        if (mode === 'walls') {
          if (m.y > H - m.r) {
            m.y = H - m.r;
            if (m.vy > 0) m.vy = m.vy > REST_THRESHOLD ? -m.vy * 0.5 : 0;
          } else if (m.y < m.r) {
            m.y = m.r;
            if (m.vy < 0) m.vy *= -0.6;
          }
        } else if (m.y > H + 50) {
          // re-entry at the top: slow down, otherwise the free-fall energy would grow with every lap
          m.y = -50;
          m.vy = Math.min(m.vy, LOOP_ENTRY_SPEED);
          m.vx = clamp(m.vx, -LOOP_ENTRY_SPEED, LOOP_ENTRY_SPEED);
          m.w = 0;
        }
      }
    }
  }
}
