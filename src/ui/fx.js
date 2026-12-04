// Short-lived visual state: flashes (glow of struck elements), ripples and floating note names.

import { noteName } from '../audio/scales.js';

const MAX_RIPPLES = 90;
const MAX_LABELS = 28;

export const flashKey = (elementId, part = 0) => elementId * 100 + Math.min(part, 99);

export class Fx {
  constructor() {
    this.flash = new Map();
    this.ripples = [];
    this.labels = [];
  }

  /** Registers an event for visual feedback. `sound` may be null (silent elements still light up). */
  hit(ev, hue, sound, showLabels) {
    const power = sound ? sound.vel : Math.min(1, ev.speed / 900);
    const key = flashKey(ev.elementId, ev.kind === 'portal' ? ev.side : ev.part);
    this.flash.set(key, Math.max(this.flash.get(key) ?? 0, 0.35 + 0.65 * power));
    if (this.ripples.length >= MAX_RIPPLES) this.ripples.shift();
    this.ripples.push({ x: ev.x, y: ev.y, hue, age: 0, power });
    if (showLabels && sound && this.labels.length < MAX_LABELS) {
      this.labels.push({ x: ev.x, y: ev.y, text: noteName(sound.midi), hue, age: 0 });
    }
  }

  update(dt) {
    for (const [k, v] of this.flash) {
      const nv = v - dt * 3.2;
      if (nv <= 0.01) this.flash.delete(k);
      else this.flash.set(k, nv);
    }
    for (const r of this.ripples) r.age += dt;
    this.ripples = this.ripples.filter((r) => r.age < 0.7);
    for (const l of this.labels) l.age += dt;
    this.labels = this.labels.filter((l) => l.age < 1.1);
  }

  clear() {
    this.flash.clear();
    this.ripples.length = 0;
    this.labels.length = 0;
  }
}
