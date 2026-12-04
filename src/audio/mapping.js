// Translates physics events into musical notes. Pure functions (shared by live playback,
// offline rendering and tests).

import { clamp } from '../util/math.js';
import { degreeToMidi, midiToFreq } from './scales.js';
import { hueForInstrument } from './instrumentMeta.js';

const WORLD_WIDTH = 1600;

/** Fraction of a grid step within which a slightly late event is pulled back to the previous grid line. */
export const QUANT_GRACE = 0.3;

/** Grid spacing in seconds for the machine's quantisation setting (0 = off). */
export function quantStep(settings) {
  return settings.quant > 0 ? 60 / settings.bpm / settings.quant : 0;
}

export function velocityFromSpeed(speed) {
  return clamp(Math.pow(Math.max(speed, 0) / 900, 0.55), 0.08, 1);
}

/**
 * Snaps time `t` to a grid (origin t0, spacing `step`; step <= 0 disables).
 * Normally the next grid line is chosen. With `grace` (fraction of a step, e.g. 0.3) events that fall
 * just after a grid line are pulled back to it instead of being pushed a whole step later.
 */
export function quantizeTime(t, t0, step, grace = 0) {
  if (!(step > 0)) return t;
  const k = Math.ceil((t - t0) / step - 1e-9 - grace);
  return t0 + k * step;
}

/**
 * @returns {{inst:string, midi:number, freq:number, vel:number, pan:number, hue:number}|null}
 */
export function soundForEvent(el, ev, settings) {
  if (!el) return null;
  const pan = clamp(((ev.x ?? WORLD_WIDTH / 2) / WORLD_WIDTH) * 2 - 1, -1, 1) * 0.75;
  const vel = velocityFromSpeed(ev.speed ?? 300);
  const p = el.p;

  if (ev.kind === 'portal') {
    const midi = 55 + (ev.side ? 7 : 0);
    return { inst: 'whoosh', midi, freq: midiToFreq(midi), vel: clamp(vel * 0.8, 0.1, 0.8), pan, hue: 190 };
  }

  let degree;
  if (ev.kind === 'catch') {
    degree = p.degree;
  } else if (ev.kind === 'hit') {
    switch (el.type) {
      case 'bar':
      case 'peg':
      case 'bumper':
      case 'paddle':
        degree = p.degree;
        break;
      case 'xylo':
      case 'spinner':
        degree = p.degree + (ev.part ?? 0) * p.step;
        break;
      default:
        return null;
    }
  } else {
    return null;
  }
  if (!p.inst || p.inst === 'none') return null;
  const midi = degreeToMidi(settings.scale, settings.root, degree, p.octave ?? 0);
  return { inst: p.inst, midi, freq: midiToFreq(midi), vel, pan, hue: hueForInstrument(p.inst) };
}
