// The machine model: plain JSON-serialisable data. Everything the editor changes lives here.

import { ELEMENTS, defaultParams, hasSecondPoint } from './elements.js';
import { SCALE_IDS } from '../audio/scales.js';
import { isValidInstrument } from '../audio/instrumentMeta.js';
import { clamp } from '../util/math.js';

export const WORLD = { width: 1600, height: 1000 };
export const MAX_ELEMENTS = 400;
export const FORMAT_VERSION = 1;

export const DEFAULT_SETTINGS = {
  bpm: 104,
  scale: 'pentMajor',
  root: 0,
  gravity: 900,
  bounds: 'void',
  quant: 0,
  reverb: 0.35,
  delay: 0.22,
  volume: 0.8,
  marbleCollisions: true,
  maxMarbles: 150,
};

export const SETTING_SPECS = {
  bpm: { type: 'int', min: 40, max: 240 },
  scale: { type: 'select', options: SCALE_IDS },
  root: { type: 'int', min: 0, max: 11 },
  gravity: { type: 'range', min: 0, max: 2500 },
  bounds: { type: 'select', options: ['void', 'walls', 'loop'] },
  quant: { type: 'select', options: [0, 1, 2, 3, 4] },
  reverb: { type: 'range', min: 0, max: 1 },
  delay: { type: 'range', min: 0, max: 1 },
  volume: { type: 'range', min: 0, max: 1 },
  marbleCollisions: { type: 'bool' },
  maxMarbles: { type: 'int', min: 10, max: 400 },
};

export function createMachine(over = {}) {
  return {
    version: FORMAT_VERSION,
    name: over.name ?? 'Unbenannte Maschine',
    settings: { ...DEFAULT_SETTINGS, ...(over.settings ?? {}) },
    elements: [],
    nextId: 1,
  };
}

export function addElement(machine, type, props = {}) {
  const def = ELEMENTS[type];
  if (!def) throw new Error(`Unbekannter Bauteil-Typ: ${type}`);
  const el = {
    id: machine.nextId++,
    type,
    x: props.x ?? 0,
    y: props.y ?? 0,
    p: { ...defaultParams(type), ...(props.p ?? {}) },
  };
  if (hasSecondPoint(type)) {
    const [dx, dy] = def.secondPoint ?? [120, 0];
    el.x2 = props.x2 ?? el.x + dx;
    el.y2 = props.y2 ?? el.y + dy;
  }
  machine.elements.push(el);
  return el;
}

export const getElement = (machine, id) => machine.elements.find((e) => e.id === id) ?? null;

export function removeElement(machine, id) {
  const i = machine.elements.findIndex((e) => e.id === id);
  if (i < 0) return false;
  machine.elements.splice(i, 1);
  return true;
}

export function cloneElements(machine, ids, dx = 24, dy = 24) {
  const copies = [];
  for (const id of ids) {
    const src = getElement(machine, id);
    if (!src) continue;
    const c = JSON.parse(JSON.stringify(src));
    c.id = machine.nextId++;
    c.x += dx;
    c.y += dy;
    if (hasSecondPoint(c.type)) {
      c.x2 += dx;
      c.y2 += dy;
    }
    machine.elements.push(c);
    copies.push(c);
  }
  return copies;
}

export const serialize = (machine) => JSON.stringify(machine);

// ------------------------------------------------------------------ validation

const num = (v, fallback, lo, hi) => {
  const n = typeof v === 'number' ? v : Number(v);
  return clamp(Number.isFinite(n) ? n : fallback, lo, hi);
};

function sanitizeValue(spec, v) {
  switch (spec.type) {
    case 'range': return num(v, spec.default, spec.min, spec.max);
    case 'int': return Math.round(num(v, spec.default, spec.min, spec.max));
    case 'hue': return num(v, spec.default, 0, 360);
    case 'bool': return typeof v === 'boolean' ? v : spec.default;
    case 'inst': return typeof v === 'string' && isValidInstrument(v) ? v : spec.default;
    case 'select': return spec.options.some((o) => o.value === v) ? v : spec.default;
    default: return spec.default;
  }
}

function sanitizeSettings(raw) {
  const out = { ...DEFAULT_SETTINGS };
  if (!raw || typeof raw !== 'object') return out;
  for (const [key, spec] of Object.entries(SETTING_SPECS)) {
    const v = raw[key];
    const def = DEFAULT_SETTINGS[key];
    switch (spec.type) {
      case 'range': out[key] = num(v, def, spec.min, spec.max); break;
      case 'int': out[key] = Math.round(num(v, def, spec.min, spec.max)); break;
      case 'bool': out[key] = typeof v === 'boolean' ? v : def; break;
      case 'select': out[key] = spec.options.includes(v) ? v : def; break;
      default: break;
    }
  }
  return out;
}

function sanitizeElement(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const def = ELEMENTS[raw.type];
  if (!def) return null;
  const lo = -400;
  const el = {
    id: Number.isInteger(raw.id) && raw.id > 0 ? raw.id : 0,
    type: raw.type,
    x: num(raw.x, 0, lo, WORLD.width + 400),
    y: num(raw.y, 0, lo, WORLD.height + 400),
    p: {},
  };
  if (hasSecondPoint(raw.type)) {
    const [dx, dy] = def.secondPoint ?? [120, 0];
    el.x2 = num(raw.x2, el.x + dx, lo, WORLD.width + 400);
    el.y2 = num(raw.y2, el.y + dy, lo, WORLD.height + 400);
  }
  const rp = raw.p && typeof raw.p === 'object' ? raw.p : {};
  for (const spec of def.params) el.p[spec.key] = sanitizeValue(spec, rp[spec.key]);
  return el;
}

/** Accepts a JSON string or an already parsed object; returns a clean, safe machine. */
export function deserialize(input) {
  const raw = typeof input === 'string' ? JSON.parse(input) : input;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Das ist keine gültige Murmelwerk-Datei.');
  const elements = [];
  const used = new Set();
  const list = Array.isArray(raw.elements) ? raw.elements.slice(0, MAX_ELEMENTS) : [];
  for (const r of list) {
    const el = sanitizeElement(r);
    if (el) elements.push(el);
  }
  let maxId = 0;
  for (const el of elements) {
    if (el.id > 0 && !used.has(el.id)) {
      used.add(el.id);
      maxId = Math.max(maxId, el.id);
    } else {
      el.id = 0;
    }
  }
  let nextId = Math.max(maxId + 1, Number.isInteger(raw.nextId) ? raw.nextId : 1);
  for (const el of elements) if (el.id === 0) el.id = nextId++;
  return {
    version: FORMAT_VERSION,
    name: typeof raw.name === 'string' ? raw.name.slice(0, 60) : 'Unbenannte Maschine',
    settings: sanitizeSettings(raw.settings),
    elements,
    nextId,
  };
}
