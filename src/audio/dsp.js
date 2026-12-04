// Pure DSP helpers (no Web Audio objects) so they can run in tests and offline rendering alike.

import { createRng } from '../util/rng.js';

/**
 * Karplus-Strong plucked string with a fractional-delay all-pass for accurate tuning.
 * Returns a mono Float32Array normalised to a peak of 1.
 */
export function karplusStrong(sampleRate, freq, seconds = 1.6, { damping = 0.9965, brightness = 0.55 } = {}) {
  const len = Math.round(sampleRate * seconds);
  const out = new Float32Array(len);
  const period = sampleRate / freq;
  const n = Math.max(2, Math.floor(period - 1)); // line length; averager adds 0.5, all-pass the rest
  const d = period - 0.5 - n; // fractional delay in [0.5, 1.5)
  const a = (1 - d) / (1 + d);

  const rng = createRng(Math.round(freq * 10));
  const line = new Float32Array(n);
  let lp = 0;
  for (let i = 0; i < n; i++) {
    const x = rng.next() * 2 - 1;
    lp += brightness * (x - lp); // darker excitation for softer plucks
    line[i] = lp;
  }
  let rmsSum = 0;
  for (let i = 0; i < n; i++) rmsSum += line[i] * line[i];
  const norm = 1 / Math.sqrt(rmsSum / n + 1e-12);
  for (let i = 0; i < n; i++) line[i] *= norm * 0.5;

  let prev = 0;
  let apX = 0;
  let apY = 0;
  let idx = 0;
  let peak = 0;
  for (let i = 0; i < len; i++) {
    const cur = line[idx];
    const avg = damping * 0.5 * (cur + prev);
    prev = cur;
    const y = a * avg + apX - a * apY;
    apX = avg;
    apY = y;
    line[idx] = y;
    out[i] = cur;
    if (Math.abs(cur) > peak) peak = Math.abs(cur);
    idx = idx + 1 === n ? 0 : idx + 1;
  }
  const fadeStart = Math.floor(len * 0.9);
  const scale = peak > 0 ? 1 / peak : 1;
  for (let i = 0; i < len; i++) {
    const fade = i > fadeStart ? 1 - (i - fadeStart) / (len - fadeStart) : 1;
    out[i] *= scale * fade;
  }
  return out;
}

/** Synthetic stereo room impulse response: exponentially decaying noise that gets darker over time. */
export function reverbImpulse(sampleRate, seconds = 2.4, { predelay = 0.012, decayDb = 60 } = {}) {
  const len = Math.round(sampleRate * seconds);
  const pre = Math.round(predelay * sampleRate);
  const channels = [];
  for (let ch = 0; ch < 2; ch++) {
    const rng = createRng(1234 + ch * 777);
    const buf = new Float32Array(len);
    const k = (decayDb / 20) * Math.LN10; // amplitude decay constant over `seconds`
    let lp = 0;
    for (let i = pre; i < len; i++) {
      const t = (i - pre) / sampleRate;
      const env = Math.exp((-k * t) / seconds);
      const cutoff = 0.9 * Math.exp(-1.6 * (t / seconds)) + 0.06; // one-pole coefficient shrinks over time
      lp += cutoff * ((rng.next() * 2 - 1) - lp);
      buf[i] = lp * env * 2.2;
    }
    channels.push(buf);
  }
  return channels;
}

/** Scales channels in place so the peak does not exceed `target`. Returns the applied gain. */
export function peakNormalize(channels, target = 0.97) {
  let peak = 0;
  for (const ch of channels) for (let i = 0; i < ch.length; i++) peak = Math.max(peak, Math.abs(ch[i]));
  if (peak <= target || peak === 0) return 1;
  const gain = target / peak;
  for (const ch of channels) for (let i = 0; i < ch.length; i++) ch[i] *= gain;
  return gain;
}
