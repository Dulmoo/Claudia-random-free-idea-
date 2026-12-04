import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World, FIXED_DT } from '../src/physics/world.js';
import { capsule, circle } from '../src/physics/collider.js';

const G = 900;

function makeWorld(geo = {}, opts = {}) {
  const w = new World({ gravity: G, drag: 0, width: 1600, height: 1000, boundsMode: 'void', marbleCollisions: false, ...opts });
  w.setGeometry({ colliders: [], fields: [], portals: [], catchers: [], emitters: [], ...geo });
  return w;
}

function run(world, seconds) {
  const n = Math.round(seconds / FIXED_DT);
  for (let i = 0; i < n; i++) world.step();
}

test('free fall follows s = g t^2 / 2', () => {
  const w = makeWorld();
  const m = w.addMarble(800, 0, 0, 0, { r: 8 });
  run(w, 1);
  assert.ok(Math.abs(m.y - 0.5 * G) / (0.5 * G) < 0.02, `y=${m.y}`);
  assert.ok(Math.abs(m.vy - G) / G < 0.01, `vy=${m.vy}`);
});

test('marble comes to rest on a flat capsule', () => {
  const w = makeWorld({ colliders: [capsule({ ax: 100, ay: 500, bx: 1500, by: 500, r: 4, restitution: 0.3 })] });
  const m = w.addMarble(800, 300, 0, 0, { r: 9 });
  run(w, 4);
  assert.ok(Math.abs(m.y - (500 - 4 - 9)) < 0.6, `rest y=${m.y}`);
  assert.ok(Math.hypot(m.vx, m.vy) < 8, `speed=${Math.hypot(m.vx, m.vy)}`);
});

test('restitution scales the rebound speed', () => {
  const e = 0.5;
  const w = makeWorld({ colliders: [capsule({ ax: 100, ay: 500, bx: 1500, by: 500, r: 4, restitution: e })] });
  const m = w.addMarble(800, 100, 0, 0, { r: 9 });
  let impact = 0;
  let rebound = 0;
  for (let i = 0; i < 240 * 2; i++) {
    const vBefore = m.vy;
    w.step();
    if (vBefore > 100 && m.vy < 0 && impact === 0) {
      impact = vBefore;
      rebound = -m.vy;
    }
  }
  assert.ok(impact > 500, 'marble should have hit the floor');
  assert.ok(Math.abs(rebound / impact - e) < 0.06, `ratio=${rebound / impact}`);
});

test('fast marbles do not tunnel through thin capsules', () => {
  const w = makeWorld({ colliders: [capsule({ ax: 0, ay: 500, bx: 1600, by: 500, r: 3, restitution: 0.2 })] });
  const m = w.addMarble(800, 100, 0, 2400, { r: 5 });
  for (let i = 0; i < 240; i++) {
    w.step();
    assert.ok(m.y < 500, `tunneled at step ${i}, y=${m.y}`);
  }
});

test('a marble on a slope rolls with a = (2/3) g sin(theta)', () => {
  const theta = (20 * Math.PI) / 180;
  const len = 1200;
  const ax = 100;
  const ay = 100;
  const bx = ax + Math.cos(theta) * len;
  const by = ay + Math.sin(theta) * len;
  const w = makeWorld({ colliders: [capsule({ ax, ay, bx, by, r: 3, friction: 1, restitution: 0 })] });
  const r = 9;
  const nx = Math.sin(theta);
  const ny = -Math.cos(theta);
  const s0 = 60;
  const start = { x: ax + Math.cos(theta) * s0 + nx * (r + 3), y: ay + Math.sin(theta) * s0 + ny * (r + 3) };
  const m = w.addMarble(start.x, start.y, 0, 0, { r });
  run(w, 1.5);
  const vAlong = m.vx * Math.cos(theta) + m.vy * Math.sin(theta);
  const expected = ((2 / 3) * G * Math.sin(theta)) * 1.5;
  assert.ok(Math.abs(vAlong - expected) / expected < 0.08, `v=${vAlong} expected=${expected}`);
  // rolling without slipping: surface speed equals ground speed
  assert.ok(Math.abs(m.w * r - vAlong) / vAlong < 0.12, `w*r=${m.w * r}`);
});

test('a sliding marble acquires spin and ends in pure rolling on a flat floor', () => {
  const w = makeWorld({ colliders: [capsule({ ax: 0, ay: 500, bx: 1600, by: 500, r: 4, friction: 0.8, restitution: 0 })] });
  const m = w.addMarble(300, 500 - 4 - 9, 300, 0, { r: 9 });
  run(w, 1);
  assert.ok(Math.abs(m.w * 9 - m.vx) < 8, `w*r=${m.w * 9} vx=${m.vx}`);
  assert.ok(m.vx > 150 && m.vx < 300, `vx=${m.vx}`);
});

test('impact emits one hit event with element id, part and speed; resting contact emits none', () => {
  const w = makeWorld({ colliders: [capsule({ ax: 100, ay: 500, bx: 1500, by: 500, r: 4, restitution: 0.4, sound: true, elementId: 42, part: 3 })] });
  w.addMarble(800, 380, 0, 0, { r: 9 });
  run(w, 5);
  const hits = w.events.filter((e) => e.kind === 'hit');
  assert.ok(hits.length >= 1 && hits.length <= 6, `hits=${hits.length}`);
  assert.equal(hits[0].elementId, 42);
  assert.equal(hits[0].part, 3);
  const expectedSpeed = Math.sqrt(2 * G * (500 - 4 - 9 - 380));
  assert.ok(Math.abs(hits[0].speed - expectedSpeed) / expectedSpeed < 0.06, `speed=${hits[0].speed} vs ${expectedSpeed}`);
  const late = hits.filter((e) => e.t > 3);
  assert.equal(late.length, 0, 'no events while resting');
});

test('silent colliders emit no events', () => {
  const w = makeWorld({ colliders: [capsule({ ax: 100, ay: 500, bx: 1500, by: 500, r: 4, sound: false })] });
  w.addMarble(800, 200, 0, 0, { r: 9 });
  run(w, 2);
  assert.equal(w.events.length, 0);
});

test('circle colliders deflect marbles sideways', () => {
  const w = makeWorld({ colliders: [circle({ x: 800, y: 500, r: 20, restitution: 0.6, sound: true, elementId: 1 })] });
  const m = w.addMarble(805, 300, 0, 0, { r: 8 });
  run(w, 1.2);
  assert.ok(m.vx > 20, `vx=${m.vx}`);
  assert.ok(w.events.some((e) => e.kind === 'hit' && e.elementId === 1));
});

test('bumper restitution above 1 adds energy', () => {
  const w = makeWorld({ colliders: [capsule({ ax: 0, ay: 500, bx: 1600, by: 500, r: 4, restitution: 1.2 })] });
  const m = w.addMarble(800, 300, 0, 0, { r: 8 });
  let maxUp = 0;
  for (let i = 0; i < 240; i++) {
    w.step();
    maxUp = Math.max(maxUp, -m.vy);
  }
  const impact = Math.sqrt(2 * G * (500 - 4 - 8 - 300));
  assert.ok(maxUp > impact * 1.1, `maxUp=${maxUp} impact=${impact}`);
});

test('a spinning arm throws a marble', () => {
  const arm = capsule({
    ax: 800, ay: 500, bx: 900, by: 500, r: 4, restitution: 0.5, friction: 0.3, sound: true, elementId: 7,
    pivotX: 800, pivotY: 500, motion: { type: 'spin', omega: 4, phase: 0 },
  });
  const w = makeWorld({ colliders: [arm] }, { gravity: 0 });
  // marble sits in the arm's path, arm moves clockwise on screen (positive omega)
  const m = w.addMarble(800 + 60, 500 + 30, 0, 0, { r: 8 });
  run(w, 0.5);
  assert.ok(Math.hypot(m.vx, m.vy) > 60, `speed=${Math.hypot(m.vx, m.vy)}`);
  assert.ok(w.events.some((e) => e.elementId === 7));
});

test('a swinging collider reports its world position over time', () => {
  const arm = capsule({
    ax: 500, ay: 500, bx: 600, by: 500, r: 4, pivotX: 500, pivotY: 500,
    motion: { type: 'swing', center: 0, amp: Math.PI / 4, omega: Math.PI * 2, phase: 0 },
  });
  const w = makeWorld({ colliders: [arm] });
  run(w, 0.25);
  const c = w.colliders[0];
  const ang = Math.atan2(c.wby - c.way, c.wbx - c.wax);
  assert.ok(Math.abs(ang - Math.PI / 4) < 0.03, `ang=${ang}`);
});

test('conveyor drags marbles along the surface', () => {
  const w = makeWorld({ colliders: [capsule({ ax: 100, ay: 500, bx: 1500, by: 500, r: 4, friction: 1, restitution: 0, surf: 200 })] });
  const m = w.addMarble(300, 500 - 13, 0, 0, { r: 9 });
  run(w, 1.5);
  assert.ok(m.vx > 100, `vx=${m.vx}`);
});

test('emitters spawn marbles on a fixed beat', () => {
  const w = makeWorld({ emitters: [{ elementId: 5, x: 800, y: 100, angle: Math.PI / 2, speed: 0, spread: 0, interval: 0.5, phase: 0, count: 0, radius: 9, hue: 200, hueJitter: 0 }] });
  run(w, 2.01);
  // spawns at t = 0, 0.5, 1.0, 1.5, 2.0
  assert.equal(w.stats.spawned, 5);
});

test('emitter respects a limited count', () => {
  const w = makeWorld({ emitters: [{ elementId: 5, x: 800, y: 100, angle: Math.PI / 2, speed: 0, spread: 0, interval: 0.1, phase: 0, count: 3, radius: 9, hue: 200, hueJitter: 0 }] }, { gravity: 0 });
  run(w, 2);
  assert.equal(w.stats.spawned, 3);
});

test('maxMarbles caps the population', () => {
  const w = makeWorld({ emitters: [{ elementId: 5, x: 800, y: 100, angle: Math.PI / 2, speed: 0, spread: 0, interval: 0.05, phase: 0, count: 0, radius: 6, hue: 200, hueJitter: 0 }] }, { gravity: 0, maxMarbles: 10 });
  run(w, 3);
  assert.ok(w.marbles.length <= 10);
});

test('simulation is deterministic for equal seeds', () => {
  const geo = () => ({
    colliders: [
      circle({ x: 790, y: 300, r: 10, restitution: 0.7, sound: true, elementId: 1 }),
      circle({ x: 820, y: 420, r: 10, restitution: 0.7, sound: true, elementId: 2 }),
      capsule({ ax: 500, ay: 700, bx: 1100, by: 760, r: 4, restitution: 0.4, sound: true, elementId: 3 }),
    ],
    emitters: [{ elementId: 9, x: 800, y: 50, angle: Math.PI / 2, speed: 50, spread: 0.4, interval: 0.2, phase: 0, count: 0, radius: 8, hue: 120, hueJitter: 30 }],
  });
  const a = makeWorld(geo(), { marbleCollisions: true, seed: 7 });
  const b = makeWorld(geo(), { marbleCollisions: true, seed: 7 });
  run(a, 6);
  run(b, 6);
  assert.equal(a.marbles.length, b.marbles.length);
  for (let i = 0; i < a.marbles.length; i++) {
    assert.equal(a.marbles[i].x, b.marbles[i].x);
    assert.equal(a.marbles[i].y, b.marbles[i].y);
  }
  assert.equal(a.events.length, b.events.length);
  assert.ok(a.events.length > 0);
  const c = makeWorld(geo(), { marbleCollisions: true, seed: 8 });
  run(c, 6);
  const same = c.marbles.length === a.marbles.length && c.marbles.every((m, i) => m.x === a.marbles[i].x);
  assert.equal(same, false, 'different seed should change the outcome');
});

test('marble–marble collisions conserve momentum', () => {
  const w = makeWorld({}, { gravity: 0, marbleCollisions: true });
  const a = w.addMarble(700, 500, 300, 0, { r: 10 });
  const b = w.addMarble(900, 505, -100, 0, { r: 10 });
  const p0 = { x: a.m * a.vx + b.m * b.vx, y: a.m * a.vy + b.m * b.vy };
  run(w, 1);
  const p1 = { x: a.m * a.vx + b.m * b.vx, y: a.m * a.vy + b.m * b.vy };
  assert.ok(Math.abs(p1.x - p0.x) < 1e-6 * Math.abs(p0.x) + 1e-6, `px ${p0.x} -> ${p1.x}`);
  assert.ok(Math.abs(p1.y - p0.y) < 1e-3, `py ${p1.y}`);
  assert.ok(b.vx > 0 && a.vx < 300, 'they bounced off each other');
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 20 - 0.5, 'no overlap remains');
});

test('marbles can be disabled from colliding with each other', () => {
  const w = makeWorld({}, { gravity: 0, marbleCollisions: false });
  const a = w.addMarble(700, 500, 300, 0, { r: 10 });
  const b = w.addMarble(900, 500, -300, 0, { r: 10 });
  run(w, 1);
  assert.ok(a.x > b.x, 'passed through each other');
});

test('portals teleport once and do not ping-pong', () => {
  const portals = [
    { elementId: 3, side: 0, x: 300, y: 500, r: 24, mode: 'keep', angle: 0, other: 1 },
    { elementId: 3, side: 1, x: 1200, y: 300, r: 24, mode: 'keep', angle: 0, other: 0 },
  ];
  const w = makeWorld({ portals }, { gravity: 0 });
  const m = w.addMarble(250, 500, 400, 0, { r: 8 });
  run(w, 1.5);
  const ev = w.events.filter((e) => e.kind === 'portal');
  assert.equal(ev.length, 2, 'one entry and one exit event');
  assert.ok(m.x > 1200, `x=${m.x}`);
  assert.ok(Math.abs(m.y - 300) < 5, `y=${m.y}`);
  assert.ok(Math.abs(m.vx - 400) < 1);
});

test('catchers remove marbles and emit a catch event', () => {
  const w = makeWorld({ catchers: [{ elementId: 11, x: 800, y: 600, r: 30, mode: 'remove' }] });
  w.addMarble(800, 200, 0, 0, { r: 9 });
  run(w, 2);
  assert.equal(w.marbles.length, 0);
  assert.equal(w.events.filter((e) => e.kind === 'catch').length, 1);
});

test('recycling catchers send marbles back to an emitter', () => {
  const emitters = [{ elementId: 9, x: 800, y: 100, angle: Math.PI / 2, speed: 0, spread: 0, interval: 100, phase: 100, count: 0, radius: 9, hue: 10, hueJitter: 0 }];
  const w = makeWorld({ emitters, catchers: [{ elementId: 11, x: 800, y: 600, r: 30, mode: 'recycle' }] });
  const m = w.addMarble(800, 300, 0, 0, { r: 9 });
  run(w, 1.2);
  assert.ok(w.marbles.includes(m), 'marble survives');
  assert.equal(w.events.filter((e) => e.kind === 'catch').length >= 1, true);
  assert.ok(m.y < 400, `marble was sent back, y=${m.y}`);
});

test('gravity wells attract marbles', () => {
  const w = makeWorld({ fields: [{ kind: 'well', x: 800, y: 500, r: 200, strength: 1500, swirl: 0 }] }, { gravity: 0 });
  const m = w.addMarble(700, 500, 0, 0, { r: 8 });
  run(w, 0.3);
  assert.ok(m.vx > 100, `vx=${m.vx}`);
});

test('repulsive wells push marbles away', () => {
  const w = makeWorld({ fields: [{ kind: 'well', x: 800, y: 500, r: 200, strength: -1500, swirl: 0 }] }, { gravity: 0 });
  const m = w.addMarble(850, 500, 0, 0, { r: 8 });
  run(w, 0.3);
  assert.ok(m.vx > 100, `vx=${m.vx}`);
});

test('fans accelerate marbles in their direction', () => {
  const w = makeWorld({ fields: [{ kind: 'fan', x: 800, y: 500, r: 120, ax: 0, ay: -2000 }] });
  const m = w.addMarble(800, 520, 0, 0, { r: 8 });
  run(w, 0.4);
  assert.ok(m.vy < -100, `vy=${m.vy}`);
});

test('void bounds remove marbles that fall out', () => {
  const w = makeWorld({}, { boundsMode: 'void' });
  w.addMarble(800, 900, 0, 0, { r: 8 });
  run(w, 2);
  assert.equal(w.marbles.length, 0);
});

test('loop bounds re-enter marbles at the top', () => {
  const w = makeWorld({}, { boundsMode: 'loop' });
  const m = w.addMarble(800, 900, 0, 0, { r: 8 });
  run(w, 2);
  assert.ok(w.marbles.includes(m));
  assert.ok(m.y < 1100 && m.y > -200);
});

test('wall bounds keep marbles inside', () => {
  const w = makeWorld({}, { boundsMode: 'walls' });
  const m = w.addMarble(800, 900, 500, 0, { r: 8 });
  run(w, 6);
  assert.ok(w.marbles.includes(m));
  assert.ok(m.x >= 0 && m.x <= 1600 && m.y <= 1000);
});

test('geometry can be swapped live without losing marbles', () => {
  const w = makeWorld({ colliders: [capsule({ ax: 0, ay: 500, bx: 1600, by: 500, r: 4 })] });
  const m = w.addMarble(800, 300, 0, 0, { r: 9 });
  run(w, 0.2);
  w.setGeometry({ colliders: [], fields: [], portals: [], catchers: [], emitters: [] });
  run(w, 1);
  assert.ok(w.marbles.includes(m));
  assert.ok(m.y > 500, 'floor is gone, marble falls through');
});

test('no NaN appears even with degenerate geometry', () => {
  const w = makeWorld({ colliders: [capsule({ ax: 500, ay: 500, bx: 500, by: 500, r: 4, sound: true }), circle({ x: 500, y: 500, r: 0.0001 })] });
  const m = w.addMarble(500, 500, 0, 0, { r: 9 });
  run(w, 1);
  assert.ok(Number.isFinite(m.x) && Number.isFinite(m.y) && Number.isFinite(m.vx) && Number.isFinite(m.w));
});

test('advance() consumes real time in fixed steps and respects the step cap', () => {
  const w = makeWorld();
  const n = w.advance(1 / 60);
  assert.equal(n, 4);
  const n2 = w.advance(10);
  assert.ok(n2 <= 40, `capped steps=${n2}`);
});

test('loop bounds brake marbles on re-entry so energy cannot grow without limit', () => {
  const w = makeWorld({}, { boundsMode: 'loop', gravity: 900 });
  const m = w.addMarble(800, 100, 0, 0, { r: 8 });
  run(w, 40);
  assert.ok(Math.hypot(m.vx, m.vy) < 1500, `speed after 40 s of looping = ${Math.hypot(m.vx, m.vy)}`);
});

test('marbles that lie still for too long dissolve and free their slot', () => {
  const w = makeWorld({ colliders: [capsule({ ax: 100, ay: 500, bx: 1500, by: 500, r: 4, restitution: 0.1 })] });
  const m = w.addMarble(800, 480, 0, 0, { r: 9 });
  run(w, 5);
  assert.ok(w.marbles.includes(m), 'still there after 5 s');
  run(w, 5);
  assert.equal(w.marbles.length, 0, 'gone after 10 s of lying still');
});

test('marbles that keep moving never dissolve', () => {
  const w = makeWorld({}, { gravity: 0 });
  const m = w.addMarble(800, 500, 60, 0, { r: 9 });
  run(w, 10);
  assert.ok(w.marbles.includes(m) || m.x > 1500);
});

test('closed boxes in zero gravity dissipate energy, so marbles do not ricochet forever', () => {
  const w = makeWorld({}, { gravity: 0, boundsMode: 'walls' });
  const m = w.addMarble(15, 500, -300, 200, { r: 9 });
  run(w, 25);
  assert.ok(Math.hypot(m.vx, m.vy) < 100, `speed=${Math.hypot(m.vx, m.vy)} (started at 360)`);
});
