// Canvas 2D renderer: neon-glow machine, glassy rolling marbles, trails, ripples, selection overlay.

import { TAU, clamp, DEG } from '../util/math.js';
import { ELEMENTS, elementHue, spinnerOmega, paddleAngle, xyloKeys } from '../machine/elements.js';
import { isPercussion } from '../audio/instrumentMeta.js';
import { WORLD } from '../machine/model.js';
import { Camera } from './camera.js';
import { flashKey } from './fx.js';

const hsl = (h, s, l, a = 1) => `hsla(${Math.round(((h % 360) + 360) % 360)},${s}%,${l}%,${a})`;
const TRAIL_LEN = 14;
const HUE_BUCKETS = 30;

const ACCENT = '#7cf5ff';

// ------------------------------------------------------------------ small drawing helpers

function line(ctx, ax, ay, bx, by, width, style) {
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(bx, by);
  ctx.lineWidth = width;
  ctx.strokeStyle = style;
  ctx.lineCap = 'round';
  ctx.stroke();
}

function glowLine(ctx, ax, ay, bx, by, hue, width, flash, lightness = 64, alpha = 1) {
  line(ctx, ax, ay, bx, by, width + 10 + flash * 12, hsl(hue, 95, 60, (0.1 + flash * 0.4) * alpha));
  line(ctx, ax, ay, bx, by, width, hsl(hue, 90, lightness + flash * 22, 0.95 * alpha));
}

function circle(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.01, r), 0, TAU);
}

function arrow(ctx, x, y, angle, len, head, style, width) {
  const ex = x + Math.cos(angle) * len;
  const ey = y + Math.sin(angle) * len;
  ctx.strokeStyle = style;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(ex, ey);
  ctx.moveTo(ex - Math.cos(angle - 0.5) * head, ey - Math.sin(angle - 0.5) * head);
  ctx.lineTo(ex, ey);
  ctx.lineTo(ex - Math.cos(angle + 0.5) * head, ey - Math.sin(angle + 0.5) * head);
  ctx.stroke();
}

const fl = (v, el, part = 0) => v.fx.flash.get(flashKey(el.id, part)) ?? 0;

// ------------------------------------------------------------------ element painters

const PAINT = {
  emitter(ctx, el, v) {
    const { hue, radius, angle, beats } = el.p;
    const a = angle * DEG;
    const es = v.emitters.get(el.id);
    const interval = beats * v.beat;
    const progress = es && v.running ? clamp(1 - (es.nextT - v.simTime) / interval, 0, 1) : 0;
    circle(ctx, el.x, el.y, 20);
    ctx.fillStyle = hsl(hue, 80, 50, 0.1);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = hsl(hue, 80, 65, 0.3);
    ctx.stroke();
    if (progress > 0) {
      ctx.beginPath();
      ctx.arc(el.x, el.y, 20, -Math.PI / 2, -Math.PI / 2 + progress * TAU);
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = hsl(hue, 95, 68, 0.95);
      ctx.stroke();
    }
    circle(ctx, el.x, el.y, radius);
    ctx.fillStyle = hsl(hue, 85, 60, 0.95);
    ctx.fill();
    circle(ctx, el.x - radius * 0.3, el.y - radius * 0.3, radius * 0.3);
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fill();
    arrow(ctx, el.x + Math.cos(a) * 26, el.y + Math.sin(a) * 26, a, 12, 7, hsl(hue, 90, 75, 0.9), 2.5);
    if (el.p.count > 0) {
      ctx.font = '600 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = hsl(hue, 60, 80, 0.85);
      ctx.fillText(`×${el.p.count}`, el.x, el.y + 38);
    }
  },

  bar(ctx, el, v) {
    const hue = elementHue(el);
    const f = fl(v, el);
    const muted = el.p.inst === 'none';
    if (isPercussion(el.p.inst)) {
      glowLine(ctx, el.x, el.y, el.x2, el.y2, hue, 8, f, 62);
      ctx.setLineDash([2, 9]);
      line(ctx, el.x, el.y, el.x2, el.y2, 3, 'rgba(8,10,20,0.85)');
      ctx.setLineDash([]);
    } else {
      glowLine(ctx, el.x, el.y, el.x2, el.y2, hue, muted ? 5 : 6, f, muted ? 45 : 64, muted ? 0.45 : 1);
    }
  },

  wall(ctx, el, v) {
    const f = fl(v, el);
    line(ctx, el.x, el.y, el.x2, el.y2, 9 + f * 4, 'rgba(120,140,210,0.12)');
    line(ctx, el.x, el.y, el.x2, el.y2, 5, `rgba(${150 + f * 80},${165 + f * 60},230,0.75)`);
  },

  peg(ctx, el, v) {
    const hue = elementHue(el);
    const f = fl(v, el);
    const r = el.p.r * (1 + f * 0.45);
    circle(ctx, el.x, el.y, r + 6 + f * 8);
    ctx.fillStyle = hsl(hue, 95, 60, 0.1 + f * 0.35);
    ctx.fill();
    circle(ctx, el.x, el.y, r);
    ctx.fillStyle = hsl(hue, 85, 58 + f * 25, el.p.inst === 'none' ? 0.4 : 1);
    ctx.fill();
    circle(ctx, el.x - r * 0.3, el.y - r * 0.3, r * 0.33);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fill();
  },

  bumper(ctx, el, v) {
    const hue = elementHue(el);
    const f = fl(v, el);
    const r = el.p.r * (1 + f * 0.12);
    circle(ctx, el.x, el.y, r + 8 + f * 12);
    ctx.fillStyle = hsl(hue, 95, 60, 0.08 + f * 0.3);
    ctx.fill();
    circle(ctx, el.x, el.y, r);
    ctx.fillStyle = hsl(hue, 80, 45, 0.35 + f * 0.4);
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = hsl(hue, 90, 65 + f * 20, 0.95);
    ctx.stroke();
    circle(ctx, el.x, el.y, r * 0.55);
    ctx.lineWidth = 2;
    ctx.strokeStyle = hsl(hue, 90, 75, 0.5 + f * 0.5);
    ctx.stroke();
    circle(ctx, el.x, el.y, r * 0.16);
    ctx.fillStyle = hsl(hue, 90, 80, 0.9);
    ctx.fill();
  },

  xylo(ctx, el, v) {
    const hue = elementHue(el);
    const keys = xyloKeys(el);
    const n = keys.length;
    keys.forEach((k, i) => {
      glowLine(ctx, k.ax, k.ay, k.bx, k.by, hue + (i / n) * 40 - 20, 7, fl(v, el, i), 60, el.p.inst === 'none' ? 0.4 : 1);
    });
  },

  spinner(ctx, el, v) {
    const hue = elementHue(el);
    const { arms, len } = el.p;
    const theta = spinnerOmega(el.p, v.beat) * v.simTime;
    circle(ctx, el.x, el.y, len);
    ctx.lineWidth = 1.5;
    ctx.setLineDash([3, 8]);
    ctx.strokeStyle = hsl(hue, 70, 70, 0.14);
    ctx.stroke();
    ctx.setLineDash([]);
    let hub = 0;
    for (let i = 0; i < arms; i++) {
      const a = theta + (i * TAU) / arms;
      const f = fl(v, el, i);
      hub = Math.max(hub, f);
      glowLine(ctx, el.x, el.y, el.x + Math.cos(a) * len, el.y + Math.sin(a) * len, hue + i * 12, 8, f, 62);
    }
    circle(ctx, el.x, el.y, 9 + hub * 3);
    ctx.fillStyle = hsl(hue, 70, 22, 1);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = hsl(hue, 90, 72, 0.95);
    ctx.stroke();
  },

  paddle(ctx, el, v) {
    const hue = elementHue(el);
    const { len, center, amp } = el.p;
    ctx.beginPath();
    ctx.moveTo(el.x, el.y);
    ctx.arc(el.x, el.y, len, (center - amp) * DEG, (center + amp) * DEG);
    ctx.closePath();
    ctx.fillStyle = hsl(hue, 80, 60, 0.06);
    ctx.fill();
    const a = paddleAngle(el.p, v.beat, v.simTime);
    const f = fl(v, el);
    glowLine(ctx, el.x, el.y, el.x + Math.cos(a) * len, el.y + Math.sin(a) * len, hue, 10, f, 62);
    circle(ctx, el.x, el.y, 9);
    ctx.fillStyle = hsl(hue, 70, 22, 1);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = hsl(hue, 90, 72, 0.95);
    ctx.stroke();
  },

  conveyor(ctx, el, v) {
    const hue = 195;
    const dx = el.x2 - el.x;
    const dy = el.y2 - el.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    line(ctx, el.x, el.y, el.x2, el.y2, 14, hsl(hue, 60, 50, 0.12));
    line(ctx, el.x, el.y, el.x2, el.y2, 8, hsl(hue, 60, 35, 0.9));
    const speed = el.p.speed;
    const spacing = 22;
    const off = (((v.anim * speed * 0.6) % spacing) + spacing) % spacing;
    const sgn = speed >= 0 ? 1 : -1;
    ctx.strokeStyle = hsl(hue, 95, 75, 0.95);
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    for (let d = off; d < len; d += spacing) {
      const cx = el.x + ux * d;
      const cy = el.y + uy * d;
      ctx.beginPath();
      ctx.moveTo(cx - ux * 3 * sgn - uy * 3, cy - uy * 3 * sgn + ux * 3);
      ctx.lineTo(cx + ux * 2 * sgn, cy + uy * 2 * sgn);
      ctx.lineTo(cx - ux * 3 * sgn + uy * 3, cy - uy * 3 * sgn - ux * 3);
      ctx.stroke();
    }
    circle(ctx, el.x, el.y, 6);
    circle(ctx, el.x2, el.y2, 6);
    ctx.fillStyle = hsl(hue, 70, 55, 1);
    ctx.fill();
  },

  well(ctx, el, v) {
    const { r, strength } = el.p;
    const hue = strength >= 0 ? 280 : 20;
    const g = ctx.createRadialGradient(el.x, el.y, 0, el.x, el.y, r);
    g.addColorStop(0, hsl(hue, 85, 60, 0.2));
    g.addColorStop(1, hsl(hue, 85, 60, 0));
    circle(ctx, el.x, el.y, r);
    ctx.fillStyle = g;
    ctx.fill();
    for (let k = 0; k < 3; k++) {
      const ph = (v.anim * 0.28 + k / 3) % 1;
      const rr = (strength >= 0 ? 1 - ph : ph) * r;
      circle(ctx, el.x, el.y, rr);
      ctx.lineWidth = 2;
      ctx.strokeStyle = hsl(hue, 90, 70, (1 - ph) * 0.3);
      ctx.stroke();
    }
    circle(ctx, el.x, el.y, el.p.core ? 10 : 6);
    ctx.fillStyle = hsl(hue, 90, 80, 0.95);
    ctx.fill();
  },

  fan(ctx, el, v) {
    const { r, angle, strength } = el.p;
    const a = angle * DEG;
    const ux = Math.cos(a);
    const uy = Math.sin(a);
    circle(ctx, el.x, el.y, r);
    ctx.fillStyle = hsl(170, 80, 55, 0.06);
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 8]);
    ctx.strokeStyle = hsl(170, 80, 65, 0.25);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.save();
    circle(ctx, el.x, el.y, r);
    ctx.clip();
    const spacing = 34;
    const off = (((v.anim * strength * 0.06) % spacing) + spacing) % spacing;
    ctx.strokeStyle = hsl(170, 90, 75, 0.7);
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    for (let lane = -2; lane <= 2; lane++) {
      const lx = -uy * lane * (r / 3);
      const ly = ux * lane * (r / 3);
      for (let d = -r + off; d < r; d += spacing) {
        const cx = el.x + lx + ux * d;
        const cy = el.y + ly + uy * d;
        ctx.beginPath();
        ctx.moveTo(cx - ux * 5 - uy * 5, cy - uy * 5 + ux * 5);
        ctx.lineTo(cx + ux * 3, cy + uy * 3);
        ctx.lineTo(cx - ux * 5 + uy * 5, cy - uy * 5 - ux * 5);
        ctx.stroke();
      }
    }
    ctx.restore();
    circle(ctx, el.x, el.y, 8);
    ctx.fillStyle = hsl(170, 70, 30, 1);
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = hsl(170, 90, 70, 0.95);
    ctx.stroke();
  },

  portal(ctx, el, v) {
    const r = el.p.r;
    ctx.setLineDash([3, 9]);
    line(ctx, el.x, el.y, el.x2, el.y2, 1.5, 'rgba(160,200,255,0.18)');
    ctx.setLineDash([]);
    const ends = [
      { x: el.x, y: el.y, hue: 190, ang: el.p.angleA, side: 0 },
      { x: el.x2, y: el.y2, hue: 310, ang: el.p.angleB, side: 1 },
    ];
    for (const e of ends) {
      const f = fl(v, el, e.side);
      const g = ctx.createRadialGradient(e.x, e.y, r * 0.2, e.x, e.y, r * 1.5);
      g.addColorStop(0, hsl(e.hue, 90, 60, 0.4 + f * 0.4));
      g.addColorStop(1, hsl(e.hue, 90, 60, 0));
      circle(ctx, e.x, e.y, r * 1.5);
      ctx.fillStyle = g;
      ctx.fill();
      for (let k = 0; k < 3; k++) {
        const rr = r * (0.45 + k * 0.28);
        circle(ctx, e.x, e.y, rr);
        ctx.setLineDash([7 + k * 3, 6]);
        ctx.lineDashOffset = -v.anim * (28 + k * 10) * (k % 2 ? -1 : 1);
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = hsl(e.hue, 95, 72, 0.9 - k * 0.2);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.lineDashOffset = 0;
      if (el.p.mode === 'fixed') arrow(ctx, e.x + Math.cos(e.ang * DEG) * r * 0.2, e.y + Math.sin(e.ang * DEG) * r * 0.2, e.ang * DEG, r * 0.9, 7, hsl(e.hue, 95, 85, 0.9), 2.5);
    }
  },

  catcher(ctx, el, v) {
    const hue = elementHue(el);
    const f = fl(v, el);
    const r = el.p.r;
    const g = ctx.createRadialGradient(el.x, el.y, 0, el.x, el.y, r * 1.4);
    g.addColorStop(0, hsl(hue, 90, 60, 0.35 + f * 0.4));
    g.addColorStop(1, hsl(hue, 90, 60, 0));
    circle(ctx, el.x, el.y, r * 1.4);
    ctx.fillStyle = g;
    ctx.fill();
    circle(ctx, el.x, el.y, r);
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = hsl(hue, 90, 66 + f * 20, 0.95);
    ctx.stroke();
    ctx.setLineDash([4, 7]);
    circle(ctx, el.x, el.y, r * 0.6);
    ctx.lineWidth = 2;
    ctx.lineDashOffset = -v.anim * 14;
    ctx.strokeStyle = hsl(hue, 90, 75, 0.7);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineDashOffset = 0;
    if (el.p.mode === 'recycle') arrow(ctx, el.x, el.y + 3, -Math.PI / 2, 9, 5, hsl(hue, 90, 85, 0.85), 2);
  },
};

const FIELD_TYPES = new Set(['well', 'fan']);

// ------------------------------------------------------------------ renderer

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = 1;
    this.w = 0;
    this.h = 0;
    this.sprites = new Map();
    this.gloss = null;
    this.glow = new Map();
    this.trails = new Map();
    this.frame = 0;
    this._bg = null;
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = Math.max(1, Math.round(rect.width));
    this.h = Math.max(1, Math.round(rect.height));
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this._bg = null;
    return { w: this.w, h: this.h };
  }

  clearTrails() {
    this.trails.clear();
  }

  /**
   * @param {object} s {camera, machine, world, fx, selection:Set, hoverId, ghost, rubber, handles, prefs, anim, running}
   */
  draw(s) {
    const ctx = this.ctx;
    const dpr = this.dpr;
    this.frame++;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    this._background();

    s.camera.apply(ctx, dpr);
    const scale = s.camera.scale;
    const settings = s.machine.settings;
    const v = {
      fx: s.fx,
      beat: 60 / settings.bpm,
      simTime: s.world ? s.world.time : 0,
      anim: s.anim,
      running: s.running,
      emitters: new Map((s.world?.emitStates ?? []).map((e) => [e.def.elementId, e])),
      scale,
    };

    this._backdrop(s, scale);

    const els = s.machine.elements;
    for (const el of els) if (FIELD_TYPES.has(el.type)) PAINT[el.type](ctx, el, v);
    for (const el of els) if (!FIELD_TYPES.has(el.type)) PAINT[el.type](ctx, el, v);
    if (s.ghost) {
      ctx.globalAlpha = 0.6;
      PAINT[s.ghost.type](ctx, s.ghost, v);
      ctx.globalAlpha = 1;
    }

    if (s.world) this._marbles(s, scale);
    this._effects(s, scale);
    this._overlay(s, scale);
  }

  // ---------------------------------------------------------------- layers

  _background() {
    const { ctx, canvas } = this;
    if (!this._bg) {
      const g = ctx.createRadialGradient(canvas.width / 2, canvas.height * 0.45, 0, canvas.width / 2, canvas.height / 2, Math.hypot(canvas.width, canvas.height) * 0.6);
      g.addColorStop(0, '#0d1226');
      g.addColorStop(1, '#04050b');
      this._bg = g;
    }
    ctx.fillStyle = this._bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  _backdrop(s, scale) {
    const ctx = this.ctx;
    const { width: W, height: H } = WORLD;
    ctx.fillStyle = 'rgba(120,140,255,0.022)';
    ctx.fillRect(0, 0, W, H);
    if (s.prefs.grid && scale > 0.3) {
      ctx.fillStyle = 'rgba(160,180,255,0.16)';
      const d = 1.5 / scale;
      for (let x = 0; x <= W; x += 50) for (let y = 0; y <= H; y += 50) ctx.fillRect(x - d / 2, y - d / 2, d, d);
    }
    const mode = s.machine.settings.bounds;
    ctx.lineWidth = 2 / scale;
    ctx.strokeStyle = mode === 'walls' ? 'rgba(124,245,255,0.5)' : 'rgba(140,160,255,0.2)';
    ctx.strokeRect(0, 0, W, H);
    if (mode === 'loop') {
      ctx.setLineDash([10 / scale, 8 / scale]);
      ctx.strokeStyle = 'rgba(124,245,255,0.55)';
      ctx.beginPath();
      ctx.moveTo(0, H);
      ctx.lineTo(W, H);
      ctx.moveTo(0, 0);
      ctx.lineTo(W, 0);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (mode === 'void') {
      const g = ctx.createLinearGradient(0, H - 70, 0, H + 60);
      g.addColorStop(0, 'rgba(255,90,120,0)');
      g.addColorStop(1, 'rgba(255,90,120,0.14)');
      ctx.fillStyle = g;
      ctx.fillRect(0, H - 70, W, 130);
    }
  }

  _hueSprite(hue) {
    const key = Math.round((((hue % 360) + 360) % 360) / (360 / HUE_BUCKETS)) % HUE_BUCKETS;
    let sp = this.sprites.get(key);
    if (!sp) {
      const h = key * (360 / HUE_BUCKETS);
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d');
      const base = g.createRadialGradient(32, 32, 4, 32, 32, 32);
      base.addColorStop(0, hsl(h, 85, 62));
      base.addColorStop(0.7, hsl(h, 85, 46));
      base.addColorStop(1, hsl(h + 10, 90, 30));
      g.fillStyle = base;
      g.beginPath();
      g.arc(32, 32, 31, 0, TAU);
      g.fill();
      // swirl: makes the rolling visible
      g.save();
      g.beginPath();
      g.arc(32, 32, 31, 0, TAU);
      g.clip();
      g.lineCap = 'round';
      g.lineWidth = 9;
      g.strokeStyle = hsl(h + 35, 95, 80, 0.75);
      g.beginPath();
      g.arc(32, 32, 18, 0.3, 2.3);
      g.stroke();
      g.strokeStyle = hsl(h - 30, 90, 25, 0.55);
      g.beginPath();
      g.arc(32, 32, 20, 3.5, 5.4);
      g.stroke();
      g.restore();
      sp = c;
      this.sprites.set(key, sp);
    }
    return sp;
  }

  _glossSprite() {
    if (!this.gloss) {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d');
      const shade = g.createRadialGradient(24, 22, 2, 32, 32, 32);
      shade.addColorStop(0, 'rgba(255,255,255,0.0)');
      shade.addColorStop(0.65, 'rgba(0,0,20,0.0)');
      shade.addColorStop(1, 'rgba(0,0,20,0.5)');
      g.fillStyle = shade;
      g.beginPath();
      g.arc(32, 32, 31, 0, TAU);
      g.fill();
      const hi = g.createRadialGradient(22, 20, 0, 22, 20, 14);
      hi.addColorStop(0, 'rgba(255,255,255,0.95)');
      hi.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = hi;
      g.beginPath();
      g.arc(22, 20, 14, 0, TAU);
      g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.35)';
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(32, 32, 30, 0, TAU);
      g.stroke();
      this.gloss = c;
    }
    return this.gloss;
  }

  _glowSprite(hue) {
    const key = Math.round((((hue % 360) + 360) % 360) / (360 / HUE_BUCKETS)) % HUE_BUCKETS;
    let sp = this.glow.get(key);
    if (!sp) {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d');
      const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, hsl(key * (360 / HUE_BUCKETS), 95, 60, 0.55));
      grad.addColorStop(1, hsl(key * (360 / HUE_BUCKETS), 95, 60, 0));
      g.fillStyle = grad;
      g.fillRect(0, 0, 64, 64);
      sp = c;
      this.glow.set(key, sp);
    }
    return sp;
  }

  _marbles(s, scale) {
    const ctx = this.ctx;
    const marbles = s.world.marbles;
    const frame = this.frame;

    // trails
    if (s.prefs.trails) {
      ctx.globalCompositeOperation = 'lighter';
      for (const m of marbles) {
        let tr = this.trails.get(m.id);
        if (!tr) {
          tr = { pts: new Float32Array(TRAIL_LEN * 2), head: 0, n: 0, seen: 0 };
          this.trails.set(m.id, tr);
        }
        tr.seen = frame;
        if (s.running || tr.n === 0) {
          const last = tr.n ? ((tr.head - 1 + TRAIL_LEN) % TRAIL_LEN) * 2 : -1;
          if (last < 0 || Math.hypot(tr.pts[last] - m.x, tr.pts[last + 1] - m.y) > 0.6) {
            tr.pts[tr.head * 2] = m.x;
            tr.pts[tr.head * 2 + 1] = m.y;
            tr.head = (tr.head + 1) % TRAIL_LEN;
            tr.n = Math.min(TRAIL_LEN, tr.n + 1);
          }
        }
        ctx.lineCap = 'round';
        for (let i = 1; i < tr.n; i++) {
          const a = ((tr.head - tr.n + i - 1 + TRAIL_LEN * 2) % TRAIL_LEN) * 2;
          const b = ((tr.head - tr.n + i + TRAIL_LEN * 2) % TRAIL_LEN) * 2;
          const k = i / tr.n;
          ctx.strokeStyle = hsl(m.hue, 90, 62, k * 0.38);
          ctx.lineWidth = m.r * 1.5 * k;
          ctx.beginPath();
          ctx.moveTo(tr.pts[a], tr.pts[a + 1]);
          ctx.lineTo(tr.pts[b], tr.pts[b + 1]);
          ctx.stroke();
        }
      }
      for (const [id, tr] of this.trails) if (tr.seen !== frame) this.trails.delete(id);
    } else if (this.trails.size) {
      this.trails.clear();
    }

    // halos
    ctx.globalCompositeOperation = 'lighter';
    for (const m of marbles) {
      const r = m.r * 3.2;
      ctx.drawImage(this._glowSprite(m.hue), m.x - r, m.y - r, r * 2, r * 2);
    }
    ctx.globalCompositeOperation = 'source-over';

    // glass bodies
    const gloss = this._glossSprite();
    for (const m of marbles) {
      const sp = this._hueSprite(m.hue);
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(m.angle);
      ctx.drawImage(sp, -m.r, -m.r, m.r * 2, m.r * 2);
      ctx.restore();
      ctx.drawImage(gloss, m.x - m.r, m.y - m.r, m.r * 2, m.r * 2);
    }
  }

  _effects(s, scale) {
    const ctx = this.ctx;
    ctx.globalCompositeOperation = 'lighter';
    for (const r of s.fx.ripples) {
      const p = r.age / 0.7;
      ctx.beginPath();
      ctx.arc(r.x, r.y, 6 + p * (24 + r.power * 34), 0, TAU);
      ctx.lineWidth = 2.5 * (1 - p) + 0.5;
      ctx.strokeStyle = hsl(r.hue, 95, 72, (1 - p) * (0.3 + r.power * 0.5));
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
    if (s.prefs.labels) {
      ctx.textAlign = 'center';
      ctx.font = `700 ${13 / scale}px system-ui, sans-serif`;
      for (const l of s.fx.labels) {
        const k = l.age / 1.1;
        ctx.fillStyle = hsl(l.hue, 90, 80, 1 - k);
        ctx.fillText(l.text, l.x, l.y - 14 / scale - k * 36 / scale);
      }
    }
  }

  _overlay(s, scale) {
    const ctx = this.ctx;
    const sel = s.machine.elements.filter((e) => s.selection.has(e.id));
    ctx.lineWidth = 1.5 / scale;
    ctx.setLineDash([6 / scale, 5 / scale]);
    for (const el of sel) {
      const b = ELEMENTS[el.type].bounds(el);
      ctx.strokeStyle = 'rgba(124,245,255,0.85)';
      ctx.strokeRect(b.minx - 6, b.miny - 6, b.maxx - b.minx + 12, b.maxy - b.miny + 12);
    }
    ctx.setLineDash([]);
    if (s.hoverId != null && !s.selection.has(s.hoverId)) {
      const el = s.machine.elements.find((e) => e.id === s.hoverId);
      if (el) {
        const b = ELEMENTS[el.type].bounds(el);
        ctx.strokeStyle = 'rgba(255,255,255,0.28)';
        ctx.strokeRect(b.minx - 4, b.miny - 4, b.maxx - b.minx + 8, b.maxy - b.miny + 8);
      }
    }
    for (const h of s.handles ?? []) {
      const r = (h.active ? 8 : 6) / scale;
      ctx.beginPath();
      ctx.arc(h.x, h.y, r, 0, TAU);
      ctx.fillStyle = '#0b0f1e';
      ctx.fill();
      ctx.lineWidth = 2 / scale;
      ctx.strokeStyle = ACCENT;
      ctx.stroke();
    }
    if (s.rubber) {
      const r = s.rubber;
      ctx.fillStyle = 'rgba(124,245,255,0.07)';
      ctx.fillRect(r.minx, r.miny, r.maxx - r.minx, r.maxy - r.miny);
      ctx.setLineDash([5 / scale, 4 / scale]);
      ctx.lineWidth = 1.2 / scale;
      ctx.strokeStyle = 'rgba(124,245,255,0.8)';
      ctx.strokeRect(r.minx, r.miny, r.maxx - r.minx, r.maxy - r.miny);
      ctx.setLineDash([]);
    }
  }
}

/** Draws a static preview of a machine (no marbles) onto any canvas. Used for the preset gallery. */
export function renderThumbnail(canvas, machine) {
  const r = new Renderer(canvas);
  const dpr = 1;
  r.dpr = dpr;
  r.w = canvas.width;
  r.h = canvas.height;
  const cam = new Camera();
  cam.resize(r.w, r.h);
  cam.fit({ minx: 0, miny: 0, maxx: WORLD.width, maxy: WORLD.height }, 6);
  // sprite creation needs `document`, which is only available in the browser (this is browser-only code)
  r.draw({
    camera: cam,
    machine,
    world: null,
    fx: { flash: new Map(), ripples: [], labels: [] },
    selection: new Set(),
    hoverId: null,
    ghost: null,
    rubber: null,
    handles: [],
    prefs: { trails: false, labels: false, grid: false },
    anim: 0,
    running: false,
  });
}
