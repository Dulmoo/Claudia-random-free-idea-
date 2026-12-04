import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCALES, SCALE_IDS, degreeToMidi, midiToFreq, noteName, NOTE_NAMES } from '../src/audio/scales.js';
import { INSTRUMENTS, instrumentById, isPercussion } from '../src/audio/instrumentMeta.js';
import { soundForEvent, velocityFromSpeed, quantizeTime } from '../src/audio/mapping.js';
import { createMachine, addElement } from '../src/machine/model.js';

test('scale degrees map onto midi notes across octaves', () => {
  assert.equal(degreeToMidi('major', 0, 0), 60);
  assert.equal(degreeToMidi('major', 0, 2), 64);
  assert.equal(degreeToMidi('major', 0, 7), 72);
  assert.equal(degreeToMidi('major', 0, -1), 59);
  assert.equal(degreeToMidi('major', 0, -7), 48);
  assert.equal(degreeToMidi('pentMajor', 0, 5), 72);
  assert.equal(degreeToMidi('major', 0, 0, 1), 72);
  assert.equal(degreeToMidi('minor', 9, 0), 57); // roots above F♯ drop an octave: A minor starts on A3
  assert.equal(degreeToMidi('major', 7, 0), 55); // G stays in the central register
});

test('every scale is sorted, starts at 0 and stays within an octave', () => {
  for (const id of SCALE_IDS) {
    const s = SCALES[id];
    assert.ok(s.name && s.steps.length >= 5, id);
    assert.equal(s.steps[0], 0);
    for (let i = 1; i < s.steps.length; i++) assert.ok(s.steps[i] > s.steps[i - 1], id);
    assert.ok(s.steps.at(-1) < 12, id);
  }
});

test('frequency and note names', () => {
  assert.ok(Math.abs(midiToFreq(69) - 440) < 1e-9);
  assert.ok(Math.abs(midiToFreq(60) - 261.6256) < 1e-3);
  assert.equal(noteName(60), 'C4');
  assert.equal(noteName(70), 'B4');
  assert.equal(noteName(71), 'H4');
  assert.equal(NOTE_NAMES.length, 12);
});

test('instrument registry is consistent', () => {
  const ids = new Set();
  for (const i of INSTRUMENTS) {
    assert.ok(!ids.has(i.id), `duplicate ${i.id}`);
    ids.add(i.id);
    assert.ok(i.label && Number.isFinite(i.hue));
  }
  assert.ok(isPercussion('kick'));
  assert.ok(!isPercussion('marimba'));
  assert.equal(instrumentById('nope'), null);
  assert.ok(instrumentById('marimba'));
});

const settings = { scale: 'major', root: 0 };

test('hit events become notes using the element parameters', () => {
  const m = createMachine();
  const bar = addElement(m, 'bar', { x: 100, y: 100, p: { inst: 'marimba', degree: 2, octave: 0 } });
  const s = soundForEvent(bar, { kind: 'hit', speed: 600, x: 800, part: 0 }, settings);
  assert.equal(s.inst, 'marimba');
  assert.equal(s.midi, 64);
  assert.ok(s.vel > 0.2 && s.vel <= 1);
  assert.ok(Math.abs(s.pan) <= 0.75);
});

test('xylophone keys and spinner arms ascend by their step', () => {
  const m = createMachine();
  const x = addElement(m, 'xylo', { x: 100, y: 100, x2: 400, y2: 300, p: { degree: 0, step: 1 } });
  const notes = [0, 1, 2, 3].map((part) => soundForEvent(x, { kind: 'hit', speed: 400, x: 200, part }, settings).midi);
  assert.deepEqual(notes, [60, 62, 64, 65]);
  const sp = addElement(m, 'spinner', { x: 500, y: 500, p: { degree: 0, step: 2 } });
  const arms = [0, 1, 2].map((part) => soundForEvent(sp, { kind: 'hit', speed: 400, x: 500, part }, settings).midi);
  assert.deepEqual(arms, [60, 64, 67]);
});

test('silent elements and muted instruments produce no sound', () => {
  const m = createMachine();
  const wall = addElement(m, 'wall', { x: 0, y: 0 });
  const mute = addElement(m, 'bar', { x: 0, y: 0, p: { inst: 'none' } });
  assert.equal(soundForEvent(wall, { kind: 'hit', speed: 500, x: 10, part: 0 }, settings), null);
  assert.equal(soundForEvent(mute, { kind: 'hit', speed: 500, x: 10, part: 0 }, settings), null);
});

test('portals whoosh and catchers chime', () => {
  const m = createMachine();
  const p = addElement(m, 'portal', { x: 0, y: 0, x2: 100, y2: 0 });
  const c = addElement(m, 'catcher', { x: 0, y: 0, p: { inst: 'bell', degree: 4 } });
  assert.equal(soundForEvent(p, { kind: 'portal', speed: 300, x: 10, side: 0 }, settings).inst, 'whoosh');
  const cs = soundForEvent(c, { kind: 'catch', speed: 300, x: 10 }, settings);
  assert.equal(cs.inst, 'bell');
  assert.equal(cs.midi, 67);
});

test('velocity grows monotonically with impact speed and stays in range', () => {
  let last = 0;
  for (const sp of [10, 50, 150, 400, 800, 1600, 5000]) {
    const v = velocityFromSpeed(sp);
    assert.ok(v >= last && v >= 0.08 && v <= 1, `${sp}: ${v}`);
    last = v;
  }
});

test('quantizeTime snaps to the next grid line', () => {
  assert.equal(quantizeTime(1.01, 0, 0.25), 1.25);
  assert.equal(quantizeTime(1.25, 0, 0.25), 1.25);
  assert.ok(Math.abs(quantizeTime(2.0001, 0.1, 0.25) - 2.1) < 1e-9);
  assert.equal(quantizeTime(1.01, 0, 0), 1.01);
});

test('quantizeTime with grace pulls events that are just late back to the grid line', () => {
  assert.equal(quantizeTime(1.01, 0, 0.25, 0.3), 1.0);
  assert.equal(quantizeTime(1.1, 0, 0.25, 0.3), 1.25);
  assert.equal(quantizeTime(0.99, 0, 0.25, 0.3), 1.0);
});
