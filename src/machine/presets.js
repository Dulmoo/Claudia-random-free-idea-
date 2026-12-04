// Hand-composed example machines. Each one is verified by tests/presets.test.js
// (it must make music, stay finite and keep its marbles in play).

import { createMachine, addElement } from './model.js';

function build(name, settings, fn) {
  const m = createMachine({ name, settings });
  const add = (type, x, y, p = {}, x2, y2) => addElement(m, type, { x, y, x2, y2, p });
  fn(add);
  return m;
}

export const PRESETS = [
  {
    id: 'regenharfe',
    name: 'Regenharfe',
    description: 'Ein Plinko-Feld aus klingenden Bolzen: Drei Spender mit unterschiedlichem Takt lassen Murmeln durch eine Pentatonik-Harfe regnen.',
    build: () =>
      build('Regenharfe', { bpm: 96, scale: 'pentMajor', root: 0, gravity: 800, quant: 2, reverb: 0.55, delay: 0.3, maxMarbles: 120 }, (add) => {
        const rows = 9;
        const cols = 12;
        for (let r = 0; r < rows; r++) {
          const inst = ['kalimba', 'pluck', 'glocken'][r % 3];
          for (let c = 0; c < cols; c++) {
            const x = 250 + c * 100 + (r % 2 ? 50 : 0);
            if (x > 1400) continue;
            add('peg', x, 290 + r * 68, { r: 6, inst, degree: c - 4, octave: inst === 'glocken' ? 1 : 0, bounce: 0.55 });
          }
        }
        add('emitter', 650, 110, { beats: 2, speed: 40, spread: 40, hue: 200 });
        add('emitter', 800, 110, { beats: 3, phase: 1, speed: 40, spread: 40, hue: 150 });
        add('emitter', 950, 110, { beats: 4, phase: 2, speed: 40, spread: 40, hue: 320 });
        add('wall', 205, 240, {}, 205, 930);
        add('wall', 1445, 240, {}, 1445, 930);
        add('bar', 230, 950, { inst: 'bass', degree: -5, bounce: 0.25 }, 1420, 972);
      }),
  },

  {
    id: 'marimba-treppe',
    name: 'Marimba-Treppe',
    description: 'Zwei Xylophon-Treppen: Murmeln hüpfen die Tonleiter hinab – links Marimba, rechts Glockenspiel – und landen auf einer Bassdrum.',
    build: () =>
      build('Marimba-Treppe', { bpm: 112, scale: 'major', root: 0, gravity: 900, quant: 4, reverb: 0.4, delay: 0.25 }, (add) => {
        add('emitter', 215, 110, { beats: 3, speed: 0, spread: 0, hue: 35 });
        add('xylo', 200, 250, { keys: 8, inst: 'marimba', degree: 7, step: -1, tilt: 12 }, 700, 600);
        add('emitter', 1385, 110, { beats: 3, phase: 1.5, speed: 0, spread: 0, hue: 190 });
        add('xylo', 1400, 250, { keys: 8, inst: 'glocken', degree: 14, step: -1, tilt: 12 }, 900, 600);
        add('bar', 600, 790, { inst: 'kick', degree: 0, bounce: 0.2 }, 1000, 815);
        add('bar', 140, 860, { inst: 'bass', degree: -7, bounce: 0.25 }, 560, 890);
      }),
  },

  {
    id: 'windmuehlen-walzer',
    name: 'Windmühlen-Walzer',
    description: 'Drei Windmühlen im Dreivierteltakt schleudern Murmeln durch eine Moll-Landschaft. Trichter halten alles im Kreislauf.',
    build: () =>
      build('Windmühlen-Walzer', { bpm: 90, scale: 'minor', root: 9, gravity: 850, bounds: 'loop', quant: 3, reverb: 0.5, delay: 0.28 }, (add) => {
        add('emitter', 560, 90, { beats: 3, count: 6, speed: 0, spread: 10, hue: 280 });
        add('emitter', 1040, 90, { beats: 3, phase: 1.5, count: 6, speed: 0, spread: 10, hue: 30 });
        add('wall', 40, 170, {}, 470, 310);
        add('wall', 1560, 170, {}, 1130, 310);
        add('spinner', 620, 470, { arms: 3, len: 130, beats: 3, dir: 'cw', inst: 'glocken', degree: 0, step: 2, octave: 0 });
        add('spinner', 980, 480, { arms: 4, len: 120, beats: 4, dir: 'ccw', inst: 'epiano', degree: 2, step: 1, octave: 0 });
        add('spinner', 800, 740, { arms: 3, len: 110, beats: 6, dir: 'cw', inst: 'kalimba', degree: 4, step: 2, octave: 0 });
        add('bumper', 330, 560, { r: 30, inst: 'bell', degree: 4 });
        add('bumper', 1270, 570, { r: 30, inst: 'bell', degree: 6 });
        add('wall', 40, 800, {}, 480, 930);
        add('wall', 1560, 800, {}, 1120, 930);
      }),
  },

  {
    id: 'beat-box',
    name: 'Beat-Box',
    description: 'Rhythmus durch Fallzeit: Alle Murmeln fallen genau einen Beat lang. Ein Schlagzeug-Pattern, eine Zupf-Arpeggio-Reihe und ein Bass – alles aus Spendern im Takt.',
    build: () =>
      build('Beat-Box', { bpm: 110, scale: 'minor', root: 9, gravity: 900, quant: 4, reverb: 0.25, delay: 0.2, marbleCollisions: false }, (add) => {
        const drop = 359; // free fall of ~134 units lasts about one beat at 110 BPM
        const pad = (x, inst, beats, phase, hue, extra = {}) => {
          add('emitter', x, drop, { beats, phase, speed: 0, spread: 0, radius: 8, hue });
          add('bar', x - 45, 500, { inst, bounce: 0.05, ...extra }, x + 45, 512);
        };
        pad(150, 'kick', 1, 0, 355);
        pad(290, 'snare', 2, 1, 45);
        pad(430, 'hat', 1, 0.5, 58);
        pad(570, 'ohat', 4, 3.5, 72);
        pad(710, 'clap', 4, 2.5, 318);
        pad(850, 'tom', 4, 1.5, 18, { degree: 0, octave: -1 });
        pad(1010, 'pluck', 2, 0, 130, { degree: 0 });
        pad(1140, 'pluck', 2, 0.5, 140, { degree: 2 });
        pad(1270, 'pluck', 2, 1, 150, { degree: 4 });
        pad(1400, 'pluck', 2, 1.5, 160, { degree: 7 });
        pad(1010, 'bass', 4, 0, 350, { degree: -7 });
        add('wall', 70, 300, {}, 70, 700);
      }),
  },

  {
    id: 'endlose-kaskade',
    name: 'Endlose Kaskade',
    description: 'Vier Xylophon-Treppen im Zickzack. Fällt eine Murmel unten heraus, kommt sie oben wieder hinein – eine endlose Melodie im Kanon.',
    build: () =>
      build('Endlose Kaskade', { bpm: 76, scale: 'lydian', root: 5, gravity: 900, bounds: 'loop', quant: 2, reverb: 0.7, delay: 0.35 }, (add) => {
        add('emitter', 284, 60, { beats: 6, speed: 0, spread: 0, count: 3, hue: 190 });
        // four staircases in a serpentine; vertical backstops drop each marble onto the next staircase
        add('xylo', 250, 160, { keys: 8, inst: 'glocken', degree: 0, step: 1, tilt: 8 }, 800, 330);
        add('wall', 860, 240, {}, 860, 372);
        add('xylo', 881, 380, { keys: 8, inst: 'marimba', degree: 7, step: -1, tilt: 8 }, 331, 550);
        add('wall', 270, 470, {}, 270, 585);
        add('xylo', 249, 590, { keys: 8, inst: 'glocken', degree: 2, step: 1, tilt: 8 }, 799, 760);
        add('wall', 860, 670, {}, 860, 792);
        add('xylo', 881, 800, { keys: 8, inst: 'marimba', degree: 9, step: -1, tilt: 8 }, 331, 970);
        add('wall', 270, 890, {}, 270, 990);
      }),
  },

  {
    id: 'portal-kanon',
    name: 'Portal-Kanon',
    description: 'Zwei Portal-Paare schließen den Kreis zwischen zwei Treppen. Mit Echo und Hall entsteht ein hypnotischer Kanon.',
    build: () =>
      build('Portal-Kanon', { bpm: 100, scale: 'dorian', root: 2, gravity: 900, quant: 2, reverb: 0.6, delay: 0.45 }, (add) => {
        add('emitter', 310, 60, { beats: 5, speed: 0, spread: 0, count: 3, hue: 200 });
        add('xylo', 200, 230, { keys: 8, inst: 'marimba', degree: 7, step: -1, tilt: 12 }, 700, 530);
        add('portal', 940, 690, { r: 40, mode: 'fixed', angleA: 90, angleB: 90 }, 914, 100);
        add('xylo', 880, 240, { keys: 8, inst: 'bell', degree: 0, step: 1, octave: 0, tilt: 12 }, 1400, 540);
        add('portal', 1530, 700, { r: 40, mode: 'fixed', angleA: 90, angleB: 90 }, 236, 100);
        add('wall', 985, 560, {}, 985, 780);
        add('wall', 1582, 500, {}, 1582, 780);
        add('bumper', 800, 900, { r: 30, inst: 'pad', degree: -2 });
      }),
  },

  {
    id: 'planetarium',
    name: 'Planetarium',
    description: 'Schwerelos: Murmeln kreisen um Gravitationsquellen, streifen Klangbolzen und werden von den Fängern wieder ins All geschossen.',
    build: () =>
      build('Planetarium', { bpm: 84, scale: 'hirajoshi', root: 4, gravity: 0, bounds: 'walls', quant: 2, reverb: 0.75, delay: 0.4, maxMarbles: 40 }, (add) => {
        add('emitter', 150, 150, { beats: 4, speed: 280, spread: 10, angle: 25, hue: 190 });
        add('emitter', 1450, 850, { beats: 4, phase: 2, speed: 280, spread: 10, angle: -155, hue: 320 });
        add('well', 480, 500, { r: 280, strength: 1100, swirl: 0, core: false });
        add('catcher', 480, 500, { r: 22, mode: 'recycle', inst: 'pad', degree: 0, octave: -1 });
        add('well', 1120, 480, { r: 300, strength: 1100, swirl: 0, core: false });
        add('catcher', 1120, 480, { r: 22, mode: 'recycle', inst: 'pad', degree: 4, octave: -1 });
        add('well', 800, 780, { r: 200, strength: -900, swirl: 0, core: false });
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          add('peg', 480 + Math.cos(a) * 150, 500 + Math.sin(a) * 150, { r: 8, inst: 'glocken', degree: i, octave: 0, bounce: 0.8 });
        }
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2 + 0.3;
          add('peg', 1120 + Math.cos(a) * 170, 480 + Math.sin(a) * 170, { r: 8, inst: 'kalimba', degree: i - 2, octave: 0, bounce: 0.8 });
        }
        add('bumper', 800, 220, { r: 28, inst: 'bell', degree: 5, bounce: 1.1 });
      }),
  },
];

export const presetById = (id) => PRESETS.find((p) => p.id === id) ?? null;
