// Turns a machine (editor model) into the geometry the physics world understands.

import { ELEMENTS } from './elements.js';

export function compileMachine(machine) {
  const out = { colliders: [], fields: [], portals: [], catchers: [], emitters: [] };
  const ctx = { beat: 60 / machine.settings.bpm, settings: machine.settings };
  for (const el of machine.elements) ELEMENTS[el.type]?.build(el, ctx, out);
  return out;
}

export function worldOptions(machine) {
  const s = machine.settings;
  return {
    gravity: s.gravity,
    boundsMode: s.bounds,
    marbleCollisions: s.marbleCollisions,
    maxMarbles: s.maxMarbles,
  };
}
