// Element registry. Every building block of a machine is described here once:
// its parameters (drives the inspector UI and validation), how it is turned into physics
// objects, and the small amount of geometry the editor needs (hit-test, bounds, handles).

import { capsule, circle } from '../physics/collider.js';
import { DEG, TAU, clamp, distToSegment } from '../util/math.js';
import { hueForInstrument } from '../audio/instrumentMeta.js';

const INST = (def) => ({ key: 'inst', label: 'Instrument', type: 'inst', default: def });
const DEGREE = (def = 0) => ({ key: 'degree', label: 'Tonstufe', type: 'int', min: -14, max: 21, step: 1, default: def });
const OCTAVE = (def = 0) => ({ key: 'octave', label: 'Oktave', type: 'int', min: -3, max: 3, step: 1, default: def });
const BOUNCE = (def, max = 1.4) => ({ key: 'bounce', label: 'Sprungkraft', type: 'range', min: 0.05, max, step: 0.05, default: def });

const TYPE_HUE = {
  emitter: 200,
  wall: 215,
  conveyor: 195,
  well: 280,
  fan: 170,
  portal: 190,
  catcher: 48,
};

const rad = (deg) => deg * DEG;

export const ELEMENTS = {
  emitter: {
    label: 'Spender',
    hint: 'Lässt im Takt Murmeln fallen. Intervall in Beats – so entsteht der Rhythmus.',
    shape: 'point',
    params: [
      { key: 'beats', label: 'Intervall (Beats)', type: 'range', min: 0.125, max: 16, step: 0.125, default: 1 },
      { key: 'phase', label: 'Versatz (Beats)', type: 'range', min: 0, max: 8, step: 0.125, default: 0 },
      { key: 'angle', label: 'Richtung (°)', type: 'range', min: -180, max: 180, step: 5, default: 90 },
      { key: 'speed', label: 'Startgeschwindigkeit', type: 'range', min: 0, max: 900, step: 10, default: 60 },
      { key: 'spread', label: 'Streuung (°)', type: 'range', min: 0, max: 90, step: 1, default: 8 },
      { key: 'radius', label: 'Murmelgröße', type: 'range', min: 5, max: 16, step: 0.5, default: 9 },
      { key: 'hue', label: 'Farbe', type: 'hue', default: 200 },
      { key: 'count', label: 'Anzahl (0 = endlos)', type: 'int', min: 0, max: 999, step: 1, default: 0 },
    ],
    build(el, ctx, out) {
      const p = el.p;
      out.emitters.push({
        elementId: el.id,
        x: el.x,
        y: el.y,
        angle: rad(p.angle),
        speed: p.speed,
        spread: rad(p.spread),
        interval: p.beats * ctx.beat,
        phase: p.phase * ctx.beat,
        count: p.count,
        radius: p.radius,
        hue: p.hue,
        hueJitter: 14,
      });
    },
    hitTest: (el, x, y, tol) => Math.hypot(x - el.x, y - el.y) < 16 + tol,
    bounds: (el) => box(el.x, el.y, 14),
    handles: (el) => [angleHandle(el, 46)],
  },

  bar: {
    label: 'Klangstab',
    hint: 'Eine Linie, die beim Aufprall einen Ton spielt. Mit Schlagzeug-Instrument wird sie zur Trommel.',
    shape: 'segment',
    secondPoint: [130, 14],
    params: [INST('marimba'), DEGREE(0), OCTAVE(0), BOUNCE(0.45)],
    build(el, ctx, out) {
      out.colliders.push(capsule({
        ax: el.x, ay: el.y, bx: el.x2, by: el.y2, r: 4,
        restitution: el.p.bounce, friction: 0.35, sound: el.p.inst !== 'none', elementId: el.id, part: 0,
      }));
    },
    ...segmentGeometry(),
  },

  wall: {
    label: 'Rampe',
    hint: 'Stumme Führungslinie. Lenkt Murmeln, macht aber keinen Ton.',
    shape: 'segment',
    secondPoint: [150, 32],
    params: [
      BOUNCE(0.3, 1.2),
      { key: 'friction', label: 'Reibung', type: 'range', min: 0, max: 1, step: 0.05, default: 0.3 },
    ],
    build(el, ctx, out) {
      out.colliders.push(capsule({
        ax: el.x, ay: el.y, bx: el.x2, by: el.y2, r: 4,
        restitution: el.p.bounce, friction: el.p.friction, sound: false, elementId: el.id,
      }));
    },
    ...segmentGeometry(),
  },

  peg: {
    label: 'Bolzen',
    hint: 'Kleiner runder Stift mit festem Ton – ideal für Plinko-Felder und Regenharfen.',
    shape: 'point',
    params: [
      { key: 'r', label: 'Radius', type: 'range', min: 4, max: 14, step: 1, default: 7 },
      INST('kalimba'), DEGREE(0), OCTAVE(0), BOUNCE(0.6),
    ],
    build(el, ctx, out) {
      out.colliders.push(circle({
        x: el.x, y: el.y, r: el.p.r, restitution: el.p.bounce, friction: 0.2,
        sound: el.p.inst !== 'none', elementId: el.id,
      }));
    },
    hitTest: (el, x, y, tol) => Math.hypot(x - el.x, y - el.y) < el.p.r + 4 + tol,
    bounds: (el) => box(el.x, el.y, el.p.r),
    handles: (el) => [radiusHandle(el, 4, 14)],
  },

  bumper: {
    label: 'Pilz',
    hint: 'Großer Bumper, der Murmeln mit Schwung zurückschleudert.',
    shape: 'point',
    params: [
      { key: 'r', label: 'Radius', type: 'range', min: 14, max: 45, step: 1, default: 26 },
      INST('bell'), DEGREE(0), OCTAVE(0), BOUNCE(1.2, 1.6),
    ],
    build(el, ctx, out) {
      out.colliders.push(circle({
        x: el.x, y: el.y, r: el.p.r, restitution: el.p.bounce, friction: 0.1,
        sound: el.p.inst !== 'none', elementId: el.id,
      }));
    },
    hitTest: (el, x, y, tol) => Math.hypot(x - el.x, y - el.y) < el.p.r + tol,
    bounds: (el) => box(el.x, el.y, el.p.r),
    handles: (el) => [radiusHandle(el, 14, 45)],
  },

  xylo: {
    label: 'Xylophon',
    hint: 'Eine Treppe aus Klangplatten: Jede Platte hat die nächste Tonstufe. Murmeln hüpfen die Tonleiter hinunter.',
    shape: 'segment',
    secondPoint: [230, 140],
    params: [
      { key: 'keys', label: 'Anzahl Platten', type: 'int', min: 2, max: 16, step: 1, default: 5 },
      INST('marimba'), DEGREE(0),
      { key: 'step', label: 'Stufe je Platte', type: 'int', min: -3, max: 3, step: 1, default: 1 },
      OCTAVE(0),
      { key: 'tilt', label: 'Neigung (°)', type: 'range', min: 0, max: 35, step: 1, default: 12 },
      BOUNCE(0.3, 1),
    ],
    build(el, ctx, out) {
      const { bounce, inst } = el.p;
      xyloKeys(el).forEach((k, i) => {
        out.colliders.push(capsule({
          ...k, r: 4, restitution: bounce, friction: 0.35, sound: inst !== 'none', elementId: el.id, part: i,
        }));
      });
    },
    ...segmentGeometry(),
  },

  spinner: {
    label: 'Windmühle',
    hint: 'Rotierende Arme, die Murmeln wegschleudern. Dreht im Tempo der Maschine; jeder Arm hat eine eigene Tonstufe.',
    shape: 'point',
    params: [
      { key: 'arms', label: 'Arme', type: 'int', min: 1, max: 8, step: 1, default: 3 },
      { key: 'len', label: 'Länge', type: 'range', min: 40, max: 220, step: 5, default: 90 },
      { key: 'beats', label: 'Umdrehung (Beats)', type: 'range', min: 0.5, max: 32, step: 0.5, default: 4 },
      { key: 'dir', label: 'Drehrichtung', type: 'select', default: 'cw', options: [{ value: 'cw', label: 'Im Uhrzeigersinn' }, { value: 'ccw', label: 'Gegen den Uhrzeigersinn' }] },
      INST('glocken'), DEGREE(0),
      { key: 'step', label: 'Stufe je Arm', type: 'int', min: -4, max: 4, step: 1, default: 2 },
      OCTAVE(0), BOUNCE(0.5, 1),
    ],
    build(el, ctx, out) {
      const { arms, len, bounce, inst } = el.p;
      const omega = spinnerOmega(el.p, ctx.beat);
      for (let i = 0; i < arms; i++) {
        const a = (i * TAU) / arms;
        out.colliders.push(capsule({
          ax: el.x, ay: el.y, bx: el.x + Math.cos(a) * len, by: el.y + Math.sin(a) * len,
          r: 4, restitution: bounce, friction: 0.3, sound: inst !== 'none', elementId: el.id, part: i,
          pivotX: el.x, pivotY: el.y, motion: { type: 'spin', omega, phase: 0 },
        }));
      }
      out.colliders.push(circle({ x: el.x, y: el.y, r: 8, restitution: 0.4, friction: 0.3, sound: false, elementId: el.id, part: 99 }));
    },
    hitTest(el, x, y, tol) {
      const d = Math.hypot(x - el.x, y - el.y);
      return d < 20 + tol || (d < el.p.len + 8 + tol && d > el.p.len - 12 - tol);
    },
    bounds: (el) => box(el.x, el.y, el.p.len),
    handles: (el) => [{ id: 'len', x: el.x + el.p.len, y: el.y, set: (e, x, y) => { e.p.len = clamp(Math.round(Math.hypot(x - e.x, y - e.y) / 5) * 5, 40, 220); } }],
  },

  paddle: {
    label: 'Schlägel',
    hint: 'Pendelnder Arm, der im Takt hin- und herschlägt und Murmeln kickt. Perfekt für Rhythmus.',
    shape: 'point',
    params: [
      { key: 'len', label: 'Länge', type: 'range', min: 50, max: 220, step: 5, default: 110 },
      { key: 'center', label: 'Ruhewinkel (°)', type: 'range', min: -180, max: 180, step: 5, default: -30 },
      { key: 'amp', label: 'Schwingweite (°)', type: 'range', min: 5, max: 90, step: 1, default: 35 },
      { key: 'beats', label: 'Takt (Beats pro Schlag)', type: 'range', min: 0.25, max: 16, step: 0.25, default: 2 },
      { key: 'phase', label: 'Versatz (Zyklus)', type: 'range', min: 0, max: 1, step: 0.05, default: 0 },
      INST('tom'), DEGREE(0), OCTAVE(-1), BOUNCE(0.8),
    ],
    build(el, ctx, out) {
      const { len, bounce, inst } = el.p;
      out.colliders.push(capsule({
        ax: el.x, ay: el.y, bx: el.x + len, by: el.y, r: 5,
        restitution: bounce, friction: 0.3, sound: inst !== 'none', elementId: el.id, part: 0,
        pivotX: el.x, pivotY: el.y,
        motion: paddleMotion(el.p, ctx.beat),
      }));
      out.colliders.push(circle({ x: el.x, y: el.y, r: 8, restitution: 0.4, sound: false, elementId: el.id, part: 99 }));
    },
    hitTest(el, x, y, tol) {
      const a = rad(el.p.center);
      const bx = el.x + Math.cos(a) * el.p.len;
      const by = el.y + Math.sin(a) * el.p.len;
      return distToSegment(x, y, el.x, el.y, bx, by) < 12 + tol;
    },
    bounds: (el) => box(el.x, el.y, el.p.len),
    handles: (el) => {
      const a = rad(el.p.center);
      return [{
        id: 'tip',
        x: el.x + Math.cos(a) * el.p.len,
        y: el.y + Math.sin(a) * el.p.len,
        set(e, x, y) {
          e.p.len = clamp(Math.round(Math.hypot(x - e.x, y - e.y) / 5) * 5, 50, 220);
          e.p.center = Math.round((Math.atan2(y - e.y, x - e.x) / DEG) / 5) * 5;
        },
      }];
    },
  },

  conveyor: {
    label: 'Förderband',
    hint: 'Ein Band, das Murmeln in Richtung seines Endpunkts transportiert.',
    shape: 'segment',
    secondPoint: [170, 0],
    params: [
      { key: 'speed', label: 'Tempo (negativ = rückwärts)', type: 'range', min: -400, max: 400, step: 10, default: 130 },
    ],
    build(el, ctx, out) {
      out.colliders.push(capsule({
        ax: el.x, ay: el.y, bx: el.x2, by: el.y2, r: 4,
        restitution: 0.1, friction: 1, sound: false, elementId: el.id, surf: el.p.speed,
      }));
    },
    ...segmentGeometry(),
  },

  well: {
    label: 'Schwerkraftquelle',
    hint: 'Zieht Murmeln an (oder stößt sie ab, wenn die Stärke negativ ist). „Wirbel“ lässt sie kreisen.',
    shape: 'point',
    params: [
      { key: 'r', label: 'Reichweite', type: 'range', min: 60, max: 320, step: 5, default: 150 },
      { key: 'strength', label: 'Stärke (negativ = abstoßend)', type: 'range', min: -2500, max: 2500, step: 50, default: 800 },
      { key: 'swirl', label: 'Wirbel', type: 'range', min: -1500, max: 1500, step: 50, default: 0 },
      { key: 'core', label: 'Fester Kern', type: 'bool', default: true },
    ],
    build(el, ctx, out) {
      out.fields.push({ kind: 'well', x: el.x, y: el.y, r: el.p.r, strength: el.p.strength, swirl: el.p.swirl });
      if (el.p.core) {
        out.colliders.push(circle({ x: el.x, y: el.y, r: 10, restitution: 0.5, friction: 0.2, sound: false, elementId: el.id }));
      }
    },
    hitTest(el, x, y, tol) {
      const d = Math.hypot(x - el.x, y - el.y);
      return d < 20 + tol || Math.abs(d - el.p.r) < 7 + tol;
    },
    bounds: (el) => box(el.x, el.y, el.p.r),
    handles: (el) => [radiusHandle(el, 60, 320, 5)],
  },

  fan: {
    label: 'Gebläse',
    hint: 'Pustet Murmeln in eine Richtung – zum Beispiel wieder nach oben für Kreisläufe.',
    shape: 'point',
    params: [
      { key: 'r', label: 'Reichweite', type: 'range', min: 40, max: 250, step: 5, default: 110 },
      { key: 'angle', label: 'Richtung (°)', type: 'range', min: -180, max: 180, step: 5, default: -90 },
      { key: 'strength', label: 'Stärke', type: 'range', min: 200, max: 3500, step: 50, default: 1700 },
    ],
    build(el, ctx, out) {
      const a = rad(el.p.angle);
      out.fields.push({ kind: 'fan', x: el.x, y: el.y, r: el.p.r, ax: Math.cos(a) * el.p.strength, ay: Math.sin(a) * el.p.strength });
    },
    hitTest(el, x, y, tol) {
      const d = Math.hypot(x - el.x, y - el.y);
      return d < 22 + tol || Math.abs(d - el.p.r) < 7 + tol;
    },
    bounds: (el) => box(el.x, el.y, el.p.r),
    handles: (el) => [angleHandle(el, 38), radiusHandle(el, 40, 250, 5, 0.5)],
  },

  portal: {
    label: 'Portal',
    hint: 'Zwei verbundene Tore: Was in das eine fällt, kommt aus dem anderen wieder heraus.',
    shape: 'pair',
    secondPoint: [320, 0],
    params: [
      { key: 'r', label: 'Größe', type: 'range', min: 14, max: 40, step: 1, default: 22 },
      { key: 'mode', label: 'Austritt', type: 'select', default: 'keep', options: [{ value: 'keep', label: 'Richtung beibehalten' }, { value: 'fixed', label: 'Feste Richtung' }] },
      { key: 'angleA', label: 'Austritt A (°)', type: 'range', min: -180, max: 180, step: 5, default: 90 },
      { key: 'angleB', label: 'Austritt B (°)', type: 'range', min: -180, max: 180, step: 5, default: 90 },
    ],
    build(el, ctx, out) {
      const i = out.portals.length;
      const base = { elementId: el.id, r: el.p.r, mode: el.p.mode };
      out.portals.push({ ...base, side: 0, x: el.x, y: el.y, angle: rad(el.p.angleA), other: i + 1 });
      out.portals.push({ ...base, side: 1, x: el.x2, y: el.y2, angle: rad(el.p.angleB), other: i });
    },
    hitTest: (el, x, y, tol) => Math.hypot(x - el.x, y - el.y) < el.p.r + 6 + tol || Math.hypot(x - el.x2, y - el.y2) < el.p.r + 6 + tol,
    bounds: (el) => ({ minx: Math.min(el.x, el.x2) - el.p.r, miny: Math.min(el.y, el.y2) - el.p.r, maxx: Math.max(el.x, el.x2) + el.p.r, maxy: Math.max(el.y, el.y2) + el.p.r }),
    handles: (el) => [
      { id: 'a', x: el.x, y: el.y, set: (e, x, y) => { e.x = x; e.y = y; } },
      { id: 'b', x: el.x2, y: el.y2, set: (e, x, y) => { e.x2 = x; e.y2 = y; } },
    ],
  },

  catcher: {
    label: 'Fänger',
    hint: 'Fängt Murmeln ein und spielt einen Ton. „Zum Spender“ schickt sie zurück – ein geschlossener Kreislauf.',
    shape: 'point',
    params: [
      { key: 'r', label: 'Radius', type: 'range', min: 16, max: 60, step: 1, default: 28 },
      { key: 'mode', label: 'Verhalten', type: 'select', default: 'recycle', options: [{ value: 'recycle', label: 'Zum Spender zurück' }, { value: 'remove', label: 'Entfernen' }] },
      INST('bell'), DEGREE(7), OCTAVE(0),
    ],
    build(el, ctx, out) {
      out.catchers.push({ elementId: el.id, x: el.x, y: el.y, r: el.p.r, mode: el.p.mode });
    },
    hitTest: (el, x, y, tol) => Math.hypot(x - el.x, y - el.y) < el.p.r + tol,
    bounds: (el) => box(el.x, el.y, el.p.r),
    handles: (el) => [radiusHandle(el, 16, 60)],
  },
};

export const ELEMENT_TYPES = Object.keys(ELEMENTS);

// ------------------------------------------------------------------ helpers

function box(x, y, r) {
  return { minx: x - r, miny: y - r, maxx: x + r, maxy: y + r };
}

function segmentGeometry() {
  return {
    hitTest: (el, x, y, tol) => distToSegment(x, y, el.x, el.y, el.x2, el.y2) < 9 + tol,
    bounds: (el) => ({ minx: Math.min(el.x, el.x2) - 6, miny: Math.min(el.y, el.y2) - 6, maxx: Math.max(el.x, el.x2) + 6, maxy: Math.max(el.y, el.y2) + 6 }),
    handles: (el) => [
      { id: 'a', x: el.x, y: el.y, set: (e, x, y) => { e.x = x; e.y = y; } },
      { id: 'b', x: el.x2, y: el.y2, set: (e, x, y) => { e.x2 = x; e.y2 = y; } },
    ],
  };
}

function radiusHandle(el, min, max, snap = 1, angle = 0) {
  return {
    id: 'radius',
    x: el.x + Math.cos(angle) * el.p.r,
    y: el.y + Math.sin(angle) * el.p.r,
    set: (e, x, y) => {
      e.p.r = clamp(Math.round(Math.hypot(x - e.x, y - e.y) / snap) * snap, min, max);
    },
  };
}

function angleHandle(el, dist) {
  const a = rad(el.p.angle);
  return {
    id: 'angle',
    x: el.x + Math.cos(a) * dist,
    y: el.y + Math.sin(a) * dist,
    set: (e, x, y) => {
      e.p.angle = Math.round(Math.atan2(y - e.y, x - e.x) / DEG / 5) * 5;
    },
  };
}

// ------------------------------------------------------------------ shared geometry (physics + renderer)

/** Angular velocity (rad/s) of a spinner; positive = clockwise on screen. */
export function spinnerOmega(p, beat) {
  return ((p.dir === 'ccw' ? -1 : 1) * TAU) / (p.beats * beat);
}

export function paddleMotion(p, beat) {
  return { type: 'swing', center: rad(p.center), amp: rad(p.amp), omega: TAU / (p.beats * beat), phase: p.phase * TAU };
}

/** Current angle of the paddle arm at simulation time t. */
export function paddleAngle(p, beat, t) {
  const m = paddleMotion(p, beat);
  return m.center + m.amp * Math.sin(m.omega * t + m.phase);
}

/** Key capsules (absolute coordinates) of a xylophone element. */
export function xyloKeys(el) {
  const { keys, tilt } = el.p;
  const sgn = el.x2 >= el.x ? 1 : -1;
  const len = Math.hypot(el.x2 - el.x, el.y2 - el.y);
  const keyLen = clamp((len / keys) * 0.92, 18, 80);
  const dx = sgn * Math.cos(rad(tilt));
  const dy = Math.sin(rad(tilt));
  const out = [];
  for (let i = 0; i < keys; i++) {
    const t = (i + 0.5) / keys;
    const cx = el.x + (el.x2 - el.x) * t;
    const cy = el.y + (el.y2 - el.y) * t;
    out.push({ ax: cx - (dx * keyLen) / 2, ay: cy - (dy * keyLen) / 2, bx: cx + (dx * keyLen) / 2, by: cy + (dy * keyLen) / 2 });
  }
  return out;
}

// ------------------------------------------------------------------ public helpers

export function defaultParams(type) {
  const p = {};
  for (const spec of ELEMENTS[type].params) p[spec.key] = spec.default;
  return p;
}

export function elementHue(el) {
  if (el.type === 'emitter') return el.p.hue;
  if (el.p.inst) return hueForInstrument(el.p.inst, 210);
  return TYPE_HUE[el.type] ?? 210;
}

/** Whether the element has a second anchor point (segments and portals). */
export const hasSecondPoint = (type) => ELEMENTS[type].shape !== 'point';

export function moveElement(el, dx, dy) {
  el.x += dx;
  el.y += dy;
  if (hasSecondPoint(el.type)) {
    el.x2 += dx;
    el.y2 += dy;
  }
}
