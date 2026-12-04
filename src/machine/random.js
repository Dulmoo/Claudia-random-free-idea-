// Procedural machine generator ("Würfeln"). Deterministic per seed. Three families of machines;
// all rely on layouts that are proven by tests to keep marbles in play and make music.

import { createRng } from '../util/rng.js';
import { createMachine, addElement } from './model.js';

export const RANDOM_STYLES = ['cascade', 'plinko', 'planets'];

const MELODIC = ['marimba', 'glocken', 'bell', 'pluck', 'kalimba', 'epiano', 'pling'];
const SCALE_POOL = ['pentMajor', 'pentMinor', 'major', 'minor', 'dorian', 'lydian', 'mixolydian', 'hirajoshi', 'harmonicMinor'];
const ADJECTIVES = ['Leuchtende', 'Träumende', 'Tanzende', 'Flüsternde', 'Rollende', 'Funkelnde', 'Schwebende', 'Verspielte', 'Mondhelle', 'Sanfte', 'Eilige', 'Geheimnisvolle'];
const NOUNS = {
  cascade: ['Kaskade', 'Treppe', 'Spieluhr', 'Wendeltreppe'],
  plinko: ['Harfe', 'Regenmaschine', 'Klangwiese', 'Murmelorgel'],
  planets: ['Umlaufbahn', 'Sternenwiege', 'Galaxie', 'Sphärenmusik'],
};

export function generateMachine(seed = 1, { style } = {}) {
  const rng = createRng(Math.floor(seed) * 7919 + 13);
  const chosen = style ?? rng.pick(RANDOM_STYLES);
  const name = `${rng.pick(ADJECTIVES)} ${rng.pick(NOUNS[chosen])} · #${Math.floor(seed)}`;
  const settings = {
    bpm: rng.int(72, 128),
    scale: rng.pick(SCALE_POOL),
    root: rng.int(0, 11),
    quant: rng.pick([0, 2, 2, 4]),
    reverb: round(rng.range(0.3, 0.7)),
    delay: round(rng.range(0.15, 0.4)),
    gravity: 900,
  };
  const m = createMachine({ name, settings });
  const add = (type, x, y, p = {}, x2, y2) => addElement(m, type, { x: round(x), y: round(y), x2: x2 === undefined ? undefined : round(x2), y2: y2 === undefined ? undefined : round(y2), p });
  if (chosen === 'cascade') cascade(rng, m, add);
  else if (chosen === 'plinko') plinko(rng, m, add);
  else planets(rng, m, add);
  return m;
}

const round = (v) => Math.round(v * 100) / 100;
const wrap180 = (a) => ((((a + 180) % 360) + 360) % 360) - 180;

function cascade(rng, m, add) {
  m.settings.bounds = 'loop';
  const levels = rng.int(3, 4);
  const keys = rng.int(7, 9);
  const tilt = rng.int(6, 9);
  const spacing = levels === 4 ? 215 : 280;
  const drop = levels === 4 ? 170 : 200;
  const ox = rng.int(-120, 380);
  const instA = rng.pick(MELODIC);
  const instB = rng.pick(MELODIC);
  const base = rng.int(0, 4);
  add('emitter', 284 + ox, 60, { beats: rng.pick([4, 5, 6]), speed: 0, spread: 0, count: rng.int(2, 4), hue: rng.int(0, 359) });
  for (let i = 0; i < levels; i++) {
    const y0 = 160 + i * spacing;
    const right = i % 2 === 0;
    const up = rng.chance(0.5);
    const first = base + i + (up ? 0 : keys - 1);
    const p = { keys, inst: i % 2 ? instB : instA, degree: first, step: up ? 1 : -1, tilt };
    if (right) {
      add('xylo', 250 + ox, y0, p, 800 + ox, y0 + drop);
      add('wall', 860 + ox, y0 + drop - 90, {}, 860 + ox, y0 + spacing - 8);
    } else {
      add('xylo', 881 + ox, y0, p, 331 + ox, y0 + drop);
      add('wall', 270 + ox, y0 + drop - 80, {}, 270 + ox, y0 + spacing - 8);
    }
  }
}

function plinko(rng, m, add) {
  const rows = rng.int(6, 9);
  const cols = rng.int(8, 12);
  const dx = 100;
  const x0 = 800 - ((cols - 1) * dx) / 2;
  const x1 = x0 + (cols - 1) * dx;
  const stepC = rng.pick([1, 1, 2]);
  const rowShift = rng.int(0, 2);
  const instA = rng.pick(MELODIC);
  let instB = rng.pick(MELODIC);
  if (instB === instA) instB = 'kalimba';
  const bumpers = [];
  for (let i = 0; i < rng.int(1, 2); i++) bumpers.push({ x: rng.int(Math.round(x0 + 150), Math.round(x1 - 150)), y: 290 + rng.int(2, rows - 3) * 68 });
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = x0 + c * dx + (r % 2 ? dx / 2 : 0);
      if (x > x1 + 40) continue;
      const y = 290 + r * 68;
      if (bumpers.some((b) => Math.hypot(b.x - x, b.y - y) < 75)) continue;
      add('peg', x, y, { r: 6, inst: r % 2 ? instB : instA, degree: ((c * stepC + r * rowShift) % 12) - 4, octave: 0, bounce: 0.55 });
    }
  }
  for (const b of bumpers) add('bumper', b.x, b.y, { r: 28, inst: 'bell', degree: rng.int(0, 7), octave: 0, bounce: 1.1 });
  const nEm = rng.int(2, 3);
  for (let i = 0; i < nEm; i++) {
    add('emitter', 800 + (i - (nEm - 1) / 2) * 170, 110, { beats: rng.pick([1.5, 2, 3, 4]), phase: i, speed: 40, spread: 40, hue: rng.int(0, 359) });
  }
  add('wall', x0 - 55, 240, {}, x0 - 55, 930);
  add('wall', x1 + 95, 240, {}, x1 + 95, 930);
  add('bar', x0 - 40, 950, { inst: 'bass', degree: -5, bounce: 0.25 }, x1 + 80, 972);
}

function planets(rng, m, add) {
  m.settings.gravity = 0;
  m.settings.bounds = 'walls';
  m.settings.maxMarbles = 40;
  const centers = [];
  const n = rng.int(2, 3);
  for (let tries = 0; centers.length < n && tries < 200; tries++) {
    const c = { x: rng.int(380, 1220), y: rng.int(330, 700) };
    if (centers.every((o) => Math.hypot(o.x - c.x, o.y - c.y) > 440)) centers.push(c);
  }
  if (centers.length < 2) centers.push({ x: 450, y: 500 }, { x: 1150, y: 500 });
  centers.forEach((c, k) => {
    const instRing = rng.pick(MELODIC);
    add('well', c.x, c.y, { r: rng.int(240, 300), strength: rng.int(18, 26) * 50, swirl: 0, core: false });
    add('catcher', c.x, c.y, { r: 28, mode: 'recycle', inst: rng.pick(['pad', 'bell', 'epiano']), degree: rng.int(0, 4), octave: -1 });
    const count = rng.int(8, 12);
    const ring = rng.int(120, 150);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + k;
      add('peg', c.x + Math.cos(a) * ring, c.y + Math.sin(a) * ring, { r: 8, inst: instRing, degree: i - 2, octave: 0, bounce: 0.8 });
    }
    const outer = ring + rng.int(70, 95);
    for (let i = 0; i < count; i++) {
      const a = ((i + 0.5) / count) * Math.PI * 2 + k;
      add('peg', c.x + Math.cos(a) * outer, c.y + Math.sin(a) * outer, { r: 7, inst: 'glocken', degree: i + 3, octave: 0, bounce: 0.8 });
    }
  });
  if (rng.chance(0.6)) add('well', 800, rng.int(740, 820), { r: 200, strength: -900, swirl: 0, core: false });
  const spots = [{ x: 150, y: 150 }, { x: 1450, y: 850 }, { x: 1450, y: 150 }, { x: 150, y: 850 }];
  for (let i = 0; i < 2; i++) {
    const s = spots[i];
    const target = centers[i % centers.length];
    const ang = wrap180(Math.round(((Math.atan2(target.y - s.y, target.x - s.x) * 180) / Math.PI + rng.int(-20, 20)) / 5) * 5);
    add('emitter', s.x, s.y, { beats: rng.pick([2, 3, 3]), phase: i * 1.5, speed: 240 + rng.int(0, 40), spread: 10, angle: ang, hue: rng.int(0, 359) });
  }
}
