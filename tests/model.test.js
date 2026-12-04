import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createMachine, addElement, removeElement, getElement, cloneElements,
  serialize, deserialize, DEFAULT_SETTINGS, WORLD,
} from '../src/machine/model.js';
import { ELEMENT_TYPES, ELEMENTS, defaultParams } from '../src/machine/elements.js';
import { compileMachine, worldOptions } from '../src/machine/compile.js';
import { TAU } from '../src/util/math.js';

test('createMachine has sensible defaults', () => {
  const m = createMachine();
  assert.equal(m.version, 1);
  assert.deepEqual(m.elements, []);
  assert.equal(m.settings.bpm, DEFAULT_SETTINGS.bpm);
  const m2 = createMachine({ settings: { bpm: 90 } });
  assert.equal(m2.settings.bpm, 90);
  assert.equal(m2.settings.scale, DEFAULT_SETTINGS.scale);
});

test('every element type is fully described', () => {
  assert.ok(ELEMENT_TYPES.length >= 13);
  for (const t of ELEMENT_TYPES) {
    const d = ELEMENTS[t];
    assert.ok(d.label && d.hint, t);
    assert.ok(['point', 'segment', 'pair'].includes(d.shape), t);
    const p = defaultParams(t);
    for (const spec of d.params) {
      assert.ok(spec.key in p, `${t}.${spec.key}`);
      assert.ok(spec.label, `${t}.${spec.key} label`);
    }
  }
});

test('addElement assigns increasing ids and fills defaults', () => {
  const m = createMachine();
  const a = addElement(m, 'peg', { x: 10, y: 20 });
  const b = addElement(m, 'bar', { x: 0, y: 0, x2: 50, y2: 0 });
  assert.equal(a.id, 1);
  assert.equal(b.id, 2);
  assert.equal(a.p.r, defaultParams('peg').r);
  assert.equal(getElement(m, 2), b);
  assert.equal(removeElement(m, 1), true);
  assert.equal(removeElement(m, 1), false);
  assert.equal(m.elements.length, 1);
  const c = addElement(m, 'peg', { x: 0, y: 0 });
  assert.equal(c.id, 3, 'ids are never reused');
});

test('segments get a second point by default', () => {
  const m = createMachine();
  const w = addElement(m, 'wall', { x: 100, y: 100 });
  assert.ok(Number.isFinite(w.x2) && Number.isFinite(w.y2));
  assert.ok(Math.hypot(w.x2 - w.x, w.y2 - w.y) > 40);
});

test('cloneElements copies with offset and new ids', () => {
  const m = createMachine();
  const a = addElement(m, 'bumper', { x: 200, y: 200, p: { degree: 5 } });
  const [c] = cloneElements(m, [a.id], 30, 40);
  assert.notEqual(c.id, a.id);
  assert.equal(c.x, 230);
  assert.equal(c.y, 240);
  assert.equal(c.p.degree, 5);
  c.p.degree = 1;
  assert.equal(a.p.degree, 5, 'deep copy');
});

test('serialize/deserialize round-trips', () => {
  const m = createMachine({ name: 'Test' });
  addElement(m, 'emitter', { x: 800, y: 80, p: { beats: 2 } });
  addElement(m, 'xylo', { x: 100, y: 200, x2: 500, y2: 400, p: { keys: 7 } });
  const back = deserialize(serialize(m));
  assert.deepEqual(back, m);
});

test('deserialize rejects garbage but repairs damaged data', () => {
  assert.throws(() => deserialize('not json'));
  assert.throws(() => deserialize('[]'));
  const raw = {
    version: 1,
    name: 'x'.repeat(500),
    settings: { bpm: 9999, scale: 'doesNotExist', gravity: -5, reverb: 7 },
    elements: [
      { id: 1, type: 'peg', x: 'oops', y: 5, p: { r: 1000, inst: 'ghost', degree: 3.7 } },
      { id: 1, type: 'bar', x: 1e9, y: -1e9, x2: 5, y2: 5, p: {} },
      { id: 3, type: 'unknownType', x: 1, y: 1 },
      null,
    ],
  };
  const m = deserialize(raw);
  assert.equal(m.elements.length, 2);
  assert.ok(m.name.length <= 60);
  assert.ok(m.settings.bpm <= 240);
  assert.equal(m.settings.scale, DEFAULT_SETTINGS.scale);
  assert.ok(m.settings.gravity >= 0);
  assert.ok(m.settings.reverb <= 1);
  const [peg, bar] = m.elements;
  assert.ok(Number.isFinite(peg.x));
  assert.ok(peg.p.r <= 14);
  assert.equal(peg.p.inst, defaultParams('peg').inst);
  assert.equal(peg.p.degree, 4);
  assert.notEqual(peg.id, bar.id, 'duplicate ids are repaired');
  assert.ok(bar.x <= WORLD.width + 400 && bar.y >= -400);
});

test('compile: emitter timing follows the tempo', () => {
  const m = createMachine({ settings: { bpm: 120 } });
  addElement(m, 'emitter', { x: 800, y: 100, p: { beats: 2, phase: 1, speed: 0, angle: 90, spread: 0 } });
  const g = compileMachine(m);
  assert.equal(g.emitters.length, 1);
  assert.ok(Math.abs(g.emitters[0].interval - 1.0) < 1e-9);
  assert.ok(Math.abs(g.emitters[0].phase - 0.5) < 1e-9);
  assert.ok(Math.abs(g.emitters[0].angle - Math.PI / 2) < 1e-9);
});

test('compile: bars are sounding capsules, walls are silent', () => {
  const m = createMachine();
  const bar = addElement(m, 'bar', { x: 100, y: 500, x2: 300, y2: 520, p: { bounce: 0.6 } });
  const wall = addElement(m, 'wall', { x: 400, y: 500, x2: 600, y2: 520 });
  const g = compileMachine(m);
  assert.equal(g.colliders.length, 2);
  const cb = g.colliders.find((c) => c.elementId === bar.id);
  const cw = g.colliders.find((c) => c.elementId === wall.id);
  assert.equal(cb.sound, true);
  assert.equal(cb.restitution, 0.6);
  assert.equal(cw.sound, false);
});

test('compile: xylophone yields one key per part, tilted along the travel direction', () => {
  const m = createMachine();
  const x = addElement(m, 'xylo', { x: 100, y: 100, x2: 500, y2: 400, p: { keys: 5, tilt: 10 } });
  const g = compileMachine(m);
  const keys = g.colliders.filter((c) => c.elementId === x.id);
  assert.equal(keys.length, 5);
  assert.deepEqual(keys.map((k) => k.part), [0, 1, 2, 3, 4]);
  assert.ok(keys.every((k) => k.sound));
  const k0 = keys[0];
  assert.ok(k0.lby > k0.lay, 'key slopes downwards in the travel direction');
});

test('compile: spinner arms rotate in tempo; direction can be reversed', () => {
  const m = createMachine({ settings: { bpm: 120 } });
  const s = addElement(m, 'spinner', { x: 800, y: 400, p: { arms: 3, beats: 4, dir: 'cw', len: 90 } });
  const g = compileMachine(m);
  const arms = g.colliders.filter((c) => c.elementId === s.id && c.sound);
  assert.equal(arms.length, 3);
  assert.ok(Math.abs(arms[0].motion.omega - TAU / 2) < 1e-9);
  s.p.dir = 'ccw';
  const g2 = compileMachine(m);
  assert.ok(g2.colliders.find((c) => c.elementId === s.id && c.sound).motion.omega < 0);
});

test('compile: portals come as linked pair; catchers, wells and fans become sensors', () => {
  const m = createMachine();
  addElement(m, 'portal', { x: 100, y: 100, x2: 900, y2: 700 });
  addElement(m, 'catcher', { x: 500, y: 900 });
  addElement(m, 'well', { x: 500, y: 500, p: { strength: -800 } });
  addElement(m, 'fan', { x: 300, y: 800, p: { angle: -90, strength: 1000 } });
  const g = compileMachine(m);
  assert.equal(g.portals.length, 2);
  assert.equal(g.portals[0].other, 1);
  assert.equal(g.portals[1].other, 0);
  assert.equal(g.catchers.length, 1);
  assert.equal(g.fields.filter((f) => f.kind === 'well').length, 1);
  const fan = g.fields.find((f) => f.kind === 'fan');
  assert.ok(Math.abs(fan.ay + 1000) < 1e-6 && Math.abs(fan.ax) < 1e-6);
});

test('worldOptions mirrors machine settings', () => {
  const m = createMachine({ settings: { gravity: 500, bounds: 'loop', marbleCollisions: false, maxMarbles: 80 } });
  assert.deepEqual(worldOptions(m), { gravity: 500, boundsMode: 'loop', marbleCollisions: false, maxMarbles: 80 });
});
