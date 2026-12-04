import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Simulation, runHeadless } from '../src/sim/simulation.js';
import { createMachine, addElement } from '../src/machine/model.js';
import { soundForEvent } from '../src/audio/mapping.js';
import { getElement } from '../src/machine/model.js';

function staircase() {
  const m = createMachine({ settings: { bpm: 112, scale: 'major', root: 0 } });
  addElement(m, 'emitter', { x: 215, y: 110, p: { beats: 8, speed: 0, spread: 0, count: 1 } });
  addElement(m, 'xylo', { x: 200, y: 250, x2: 700, y2: 600, p: { keys: 8, degree: 7, step: -1, inst: 'marimba' } });
  return m;
}

test('a marble running down a xylophone staircase plays the scale downwards', () => {
  const m = staircase();
  const { events } = runHeadless(m, 6);
  const xylo = m.elements.find((e) => e.type === 'xylo');
  const hits = events.filter((e) => e.kind === 'hit' && e.elementId === xylo.id);
  assert.ok(hits.length >= 5, `only ${hits.length} keys were hit`);
  const midi = hits.map((h) => soundForEvent(xylo, h, m.settings).midi);
  // melody must be non-increasing, ending lower than it started
  for (let i = 1; i < midi.length; i++) assert.ok(midi[i] <= midi[i - 1], `notes ${midi.join(',')}`);
  assert.ok(midi[0] > midi.at(-1));
});

test('headless runs are reproducible', () => {
  const a = runHeadless(staircase(), 5, { seed: 3 });
  const b = runHeadless(staircase(), 5, { seed: 3 });
  assert.equal(a.events.length, b.events.length);
  assert.deepEqual(a.events.map((e) => e.t), b.events.map((e) => e.t));
});

test('Simulation applies live edits without losing marbles', () => {
  const m = createMachine();
  addElement(m, 'emitter', { x: 800, y: 100, p: { beats: 0.5, speed: 0, spread: 0 } });
  const sim = new Simulation(m);
  for (let i = 0; i < 600; i++) sim.world.step();
  const before = sim.world.marbles.length;
  assert.ok(before > 3);
  addElement(m, 'peg', { x: 800, y: 600 });
  sim.apply(m);
  assert.equal(sim.world.marbles.length, before);
  assert.equal(sim.world.colliders.length, 1);
  sim.reset();
  assert.equal(sim.world.marbles.length, 0);
  assert.equal(sim.world.time, 0);
});

test('drainEvents hands over and clears pending events', () => {
  const m = staircase();
  const sim = new Simulation(m);
  for (let i = 0; i < 240 * 3; i++) sim.world.step();
  const ev = sim.drainEvents();
  assert.ok(ev.length > 0);
  assert.equal(sim.drainEvents().length, 0);
});

test('element lookup by event works for all event kinds', () => {
  const m = staircase();
  const { events } = runHeadless(m, 4);
  for (const e of events) assert.ok(getElement(m, e.elementId), `event for unknown element ${e.elementId}`);
});
