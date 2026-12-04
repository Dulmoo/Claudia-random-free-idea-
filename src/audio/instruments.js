// Instrument synthesis. Every instrument is a function that builds a short-lived Web Audio
// sub-graph for one note and returns the time at which it has died away. They work on any
// BaseAudioContext, so live playback and offline rendering share exactly the same sound.

import { clamp } from '../util/math.js';
import { createRng } from '../util/rng.js';
import { karplusStrong } from './dsp.js';

const FLOOR = 0.0001;

// ---------------------------------------------------------------- shared resources (per context)

const noiseCache = new WeakMap();
function noiseBuffer(ctx) {
  let b = noiseCache.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = b.getChannelData(0);
    const rng = createRng(99);
    for (let i = 0; i < d.length; i++) d[i] = rng.next() * 2 - 1;
    noiseCache.set(ctx, b);
  }
  return b;
}

const pluckCache = new WeakMap();
function pluckBuffer(ctx, freq) {
  let m = pluckCache.get(ctx);
  if (!m) {
    m = new Map();
    pluckCache.set(ctx, m);
  }
  const key = Math.round(freq * 8);
  let b = m.get(key);
  if (!b) {
    const data = karplusStrong(ctx.sampleRate, key / 8, 1.8);
    b = ctx.createBuffer(1, data.length, ctx.sampleRate);
    b.copyToChannel(data, 0);
    m.set(key, b);
  }
  return b;
}

// ---------------------------------------------------------------- voice helper

class Voice {
  constructor(ctx, dest, t) {
    this.ctx = ctx;
    this.dest = dest;
    this.t = t;
    this.pending = 0;
    this.end = t;
  }

  _track(src, stopAt) {
    this.pending++;
    this.end = Math.max(this.end, stopAt);
    src.onended = () => {
      if (--this.pending === 0) {
        try {
          this.dest.disconnect();
        } catch {
          /* already disconnected */
        }
      }
    };
  }

  osc(type, freq, stopAt) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, this.t);
    o.start(this.t);
    o.stop(stopAt);
    this._track(o, stopAt);
    return o;
  }

  noise(stopAt) {
    const s = this.ctx.createBufferSource();
    s.buffer = noiseBuffer(this.ctx);
    s.loop = true;
    s.start(this.t, (this.t * 7.31) % 0.9);
    s.stop(stopAt);
    this._track(s, stopAt);
    return s;
  }

  buffer(buffer, stopAt) {
    const s = this.ctx.createBufferSource();
    s.buffer = buffer;
    s.start(this.t);
    s.stop(stopAt);
    this._track(s, stopAt);
    return s;
  }

  gain(value = 1) {
    const g = this.ctx.createGain();
    g.gain.value = value;
    return g;
  }

  filter(type, freq, q = 0.7) {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  }
}

/** Percussive envelope: instant-ish attack, exponential decay. */
function ping(param, t, peak, attack, decay) {
  param.setValueAtTime(FLOOR, t);
  param.linearRampToValueAtTime(Math.max(peak, FLOOR * 2), t + attack);
  param.exponentialRampToValueAtTime(FLOOR, t + attack + decay);
}

/** Lower notes ring longer, higher notes shorter. */
const decayScale = (f) => clamp(Math.pow(261.6 / f, 0.4), 0.4, 2.2);

// ---------------------------------------------------------------- melodic instruments

function marimba(ctx, dest, t, f, vel) {
  const d = 0.85 * decayScale(f);
  const v = new Voice(ctx, dest, t);
  const parts = [
    [1, 0.6, 1],
    [3.99, 0.22, 0.16],
    [10.2, 0.07, 0.05],
  ];
  for (const [ratio, level, dm] of parts) {
    if (f * ratio > 16000) continue;
    const o = v.osc('sine', f * ratio, t + d * dm + 0.15);
    const g = v.gain(0);
    ping(g.gain, t, level * vel, 0.0015, d * dm);
    o.connect(g).connect(dest);
  }
  const n = v.noise(t + 0.03);
  const bp = v.filter('bandpass', clamp(f * 2, 300, 6000), 1.2);
  const ng = v.gain(0);
  ping(ng.gain, t, 0.18 * vel, 0.001, 0.015);
  n.connect(bp).connect(ng).connect(dest);
  return v.end;
}

function glocken(ctx, dest, t, f, vel) {
  const d = 1.6 * decayScale(f);
  const v = new Voice(ctx, dest, t);
  const parts = [
    [1, 0.42, 1],
    [2.76, 0.16, 0.55],
    [5.4, 0.09, 0.3],
    [8.93, 0.05, 0.16],
  ];
  for (const [ratio, level, dm] of parts) {
    if (f * ratio > 17000) continue;
    const o = v.osc('sine', f * ratio, t + d * dm + 0.15);
    const g = v.gain(0);
    ping(g.gain, t, level * vel, 0.001, d * dm);
    o.connect(g).connect(dest);
  }
  return v.end;
}

function bell(ctx, dest, t, f, vel) {
  const d = 2.4 * decayScale(f);
  const v = new Voice(ctx, dest, t);
  const mf = f * 3.5;
  const carrier = v.osc('sine', f, t + d + 0.2);
  const mod = v.osc('sine', mf, t + d + 0.2);
  const modGain = v.gain(0);
  modGain.gain.setValueAtTime(mf * (1.2 + 3.2 * vel), t);
  modGain.gain.exponentialRampToValueAtTime(mf * 0.15, t + d * 0.5);
  mod.connect(modGain).connect(carrier.frequency);
  const g = v.gain(0);
  ping(g.gain, t, 0.36 * vel, 0.002, d);
  carrier.connect(g).connect(dest);
  return v.end;
}

function pluck(ctx, dest, t, f, vel) {
  const v = new Voice(ctx, dest, t);
  const src = v.buffer(pluckBuffer(ctx, f), t + 1.8);
  const g = v.gain(0.5 * vel);
  src.connect(g).connect(dest);
  return v.end;
}

function kalimba(ctx, dest, t, f, vel) {
  const d = 0.9 * decayScale(f);
  const v = new Voice(ctx, dest, t);
  const parts = [
    [1, 0.55, 1],
    [5.4, 0.12, 0.12],
    [8.1, 0.05, 0.06],
  ];
  for (const [ratio, level, dm] of parts) {
    if (f * ratio > 16000) continue;
    const o = v.osc('sine', f * ratio, t + d * dm + 0.1);
    const g = v.gain(0);
    ping(g.gain, t, level * vel, 0.002, d * dm);
    o.connect(g).connect(dest);
  }
  const n = v.noise(t + 0.03);
  const lp = v.filter('lowpass', 1200, 0.5);
  const ng = v.gain(0);
  ping(ng.gain, t, 0.12 * vel, 0.001, 0.02);
  n.connect(lp).connect(ng).connect(dest);
  return v.end;
}

function epiano(ctx, dest, t, f, vel) {
  const d = 1.5 * decayScale(f);
  const v = new Voice(ctx, dest, t);
  const carrier = v.osc('sine', f, t + d + 0.2);
  const mod = v.osc('sine', f, t + d + 0.2);
  const mg = v.gain(0);
  mg.gain.setValueAtTime(f * (0.9 + 1.6 * vel), t);
  mg.gain.exponentialRampToValueAtTime(f * 0.12, t + d * 0.4);
  mod.connect(mg).connect(carrier.frequency);
  const g = v.gain(0);
  ping(g.gain, t, 0.4 * vel, 0.003, d);
  carrier.connect(g).connect(dest);
  if (f * 14 < 15000) {
    const tine = v.osc('sine', f * 14, t + 0.2);
    const tg = v.gain(0);
    ping(tg.gain, t, 0.05 * vel, 0.001, 0.08);
    tine.connect(tg).connect(dest);
  }
  return v.end;
}

function pad(ctx, dest, t, f, vel) {
  const len = 2.0;
  const v = new Voice(ctx, dest, t);
  const lp = v.filter('lowpass', 500 + 1800 * vel, 0.8);
  lp.frequency.setValueAtTime(500 + 1800 * vel, t);
  lp.frequency.exponentialRampToValueAtTime(300 + 300 * vel, t + len);
  const g = v.gain(0);
  g.gain.setValueAtTime(FLOOR, t);
  g.gain.linearRampToValueAtTime(0.2 * vel, t + 0.12);
  g.gain.exponentialRampToValueAtTime(FLOOR, t + len);
  for (const detune of [-8, 8]) {
    const o = v.osc('sawtooth', f, t + len + 0.1);
    o.detune.value = detune;
    o.connect(lp);
  }
  const sub = v.osc('triangle', f / 2, t + len + 0.1);
  const sg = v.gain(0.6);
  sub.connect(sg).connect(lp);
  lp.connect(g).connect(dest);
  return v.end;
}

function bass(ctx, dest, t, freq, vel) {
  const f = freq / 2; // always an octave below the written pitch
  const d = 0.55;
  const v = new Voice(ctx, dest, t);
  const o = v.osc('sine', f, t + d + 0.1);
  o.frequency.setValueAtTime(f * 1.6, t);
  o.frequency.exponentialRampToValueAtTime(f, t + 0.035);
  const tri = v.osc('triangle', f, t + d + 0.1);
  const lp = v.filter('lowpass', 420, 0.7);
  const tg = v.gain(0.5);
  tri.connect(tg).connect(lp);
  const g = v.gain(0);
  ping(g.gain, t, 0.75 * vel, 0.004, d);
  o.connect(lp);
  lp.connect(g).connect(dest);
  return v.end;
}

function pling(ctx, dest, t, f, vel) {
  const d = 0.4;
  const v = new Voice(ctx, dest, t);
  const o = v.osc('sawtooth', f, t + d + 0.1);
  const lp = v.filter('lowpass', 4200, 4);
  lp.frequency.setValueAtTime(900 + 3600 * vel, t);
  lp.frequency.exponentialRampToValueAtTime(260, t + d * 0.6);
  const g = v.gain(0);
  ping(g.gain, t, 0.6 * vel, 0.002, d);
  o.connect(lp).connect(g).connect(dest);
  return v.end;
}

// ---------------------------------------------------------------- percussion

function kick(ctx, dest, t, f, vel) {
  const v = new Voice(ctx, dest, t);
  const o = v.osc('sine', 150, t + 0.5);
  o.frequency.setValueAtTime(160, t);
  o.frequency.exponentialRampToValueAtTime(46, t + 0.11);
  const g = v.gain(0);
  ping(g.gain, t, 0.95 * vel, 0.002, 0.36);
  o.connect(g).connect(dest);
  const n = v.noise(t + 0.02);
  const hp = v.filter('highpass', 1800);
  const ng = v.gain(0);
  ping(ng.gain, t, 0.22 * vel, 0.0005, 0.012);
  n.connect(hp).connect(ng).connect(dest);
  return v.end;
}

function snare(ctx, dest, t, f, vel) {
  const v = new Voice(ctx, dest, t);
  const n = v.noise(t + 0.3);
  const hp = v.filter('highpass', 1400);
  const ng = v.gain(0);
  ping(ng.gain, t, 0.7 * vel, 0.001, 0.18);
  n.connect(hp).connect(ng).connect(dest);
  const o = v.osc('triangle', 185, t + 0.15);
  o.frequency.setValueAtTime(240, t);
  o.frequency.exponentialRampToValueAtTime(170, t + 0.06);
  const og = v.gain(0);
  ping(og.gain, t, 0.45 * vel, 0.001, 0.1);
  o.connect(og).connect(dest);
  return v.end;
}

function hat(ctx, dest, t, f, vel, open = false) {
  const d = open ? 0.38 : 0.05;
  const v = new Voice(ctx, dest, t);
  const n = v.noise(t + d + 0.05);
  const hp = v.filter('highpass', 7000, 0.8);
  const bp = v.filter('peaking', 10000, 1);
  bp.gain.value = 6;
  const g = v.gain(0);
  ping(g.gain, t, (open ? 0.42 : 0.7) * vel, 0.001, d);
  n.connect(hp).connect(bp).connect(g).connect(dest);
  return v.end;
}

function clap(ctx, dest, t, f, vel) {
  const v = new Voice(ctx, dest, t);
  const n = v.noise(t + 0.3);
  const bp = v.filter('bandpass', 1300, 1.3);
  const g = v.gain(0);
  g.gain.setValueAtTime(FLOOR, t);
  for (let i = 0; i < 3; i++) {
    const s = t + i * 0.011;
    g.gain.linearRampToValueAtTime(1.4 * vel, s + 0.001);
    g.gain.exponentialRampToValueAtTime(0.2, s + 0.009);
  }
  g.gain.linearRampToValueAtTime(1.2 * vel, t + 0.035);
  g.gain.exponentialRampToValueAtTime(FLOOR, t + 0.2);
  n.connect(bp).connect(g).connect(dest);
  return v.end;
}

function tom(ctx, dest, t, f, vel) {
  const base = clamp(f, 70, 400);
  const v = new Voice(ctx, dest, t);
  const o = v.osc('sine', base, t + 0.6);
  o.frequency.setValueAtTime(base * 1.7, t);
  o.frequency.exponentialRampToValueAtTime(base, t + 0.09);
  const g = v.gain(0);
  ping(g.gain, t, 0.8 * vel, 0.002, 0.42);
  o.connect(g).connect(dest);
  const n = v.noise(t + 0.03);
  const bp = v.filter('bandpass', 2500, 1);
  const ng = v.gain(0);
  ping(ng.gain, t, 0.12 * vel, 0.001, 0.015);
  n.connect(bp).connect(ng).connect(dest);
  return v.end;
}

function wood(ctx, dest, t, f, vel) {
  const base = clamp(f * 2, 500, 2200);
  const v = new Voice(ctx, dest, t);
  const o = v.osc('triangle', base, t + 0.15);
  const g = v.gain(0);
  ping(g.gain, t, 0.95 * vel, 0.001, 0.07);
  o.connect(g).connect(dest);
  const o2 = v.osc('sine', base * 2.4, t + 0.1);
  const g2 = v.gain(0);
  ping(g2.gain, t, 0.25 * vel, 0.001, 0.04);
  o2.connect(g2).connect(dest);
  return v.end;
}

// ---------------------------------------------------------------- effects

function whoosh(ctx, dest, t, f, vel) {
  const v = new Voice(ctx, dest, t);
  const n = v.noise(t + 0.55);
  const bp = v.filter('bandpass', 300, 3.5);
  bp.frequency.setValueAtTime(300, t);
  bp.frequency.exponentialRampToValueAtTime(clamp(f * 8, 1200, 5000), t + 0.3);
  const g = v.gain(0);
  g.gain.setValueAtTime(FLOOR, t);
  g.gain.linearRampToValueAtTime(1.8 * vel, t + 0.08);
  g.gain.exponentialRampToValueAtTime(FLOOR, t + 0.45);
  n.connect(bp).connect(g).connect(dest);
  return v.end;
}

export const SYNTHS = {
  marimba,
  glocken,
  bell,
  pluck,
  kalimba,
  epiano,
  pad,
  bass,
  pling,
  kick,
  snare,
  hat,
  ohat: (ctx, dest, t, f, vel) => hat(ctx, dest, t, f, vel, true),
  clap,
  tom,
  wood,
  whoosh,
};
