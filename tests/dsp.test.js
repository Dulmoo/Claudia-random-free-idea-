import { test } from 'node:test';
import assert from 'node:assert/strict';
import { karplusStrong, reverbImpulse, peakNormalize } from '../src/audio/dsp.js';
import { encodeWav16 } from '../src/audio/wav.js';

const SR = 44100;

function estimateFreq(buf, sr, lo, hi) {
  // autocorrelation over the first 8192 samples
  const n = 8192;
  let bestLag = 0;
  let best = -Infinity;
  for (let lag = Math.floor(sr / hi); lag <= Math.ceil(sr / lo); lag++) {
    let s = 0;
    for (let i = 0; i < n; i++) s += buf[i + 200] * buf[i + 200 + lag];
    if (s > best) {
      best = s;
      bestLag = lag;
    }
  }
  // parabolic refinement
  const corr = (lag) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += buf[i + 200] * buf[i + 200 + lag];
    return s;
  };
  const a = corr(bestLag - 1);
  const b = corr(bestLag);
  const c = corr(bestLag + 1);
  const shift = (a - c) / (2 * (a - 2 * b + c));
  return sr / (bestLag + shift);
}

test('karplusStrong is in tune across the range', () => {
  for (const f of [110, 220, 440, 880, 1760]) {
    const buf = karplusStrong(SR, f, 0.6);
    const est = estimateFreq(buf, SR, f * 0.8, f * 1.25);
    const cents = 1200 * Math.log2(est / f);
    assert.ok(Math.abs(cents) < 12, `${f} Hz is ${cents.toFixed(1)} cents off`);
  }
});

test('karplusStrong decays, is finite and normalised', () => {
  const buf = karplusStrong(SR, 330, 1.5);
  assert.equal(buf.length, Math.round(1.5 * SR));
  let peak = 0;
  for (const v of buf) {
    assert.ok(Number.isFinite(v));
    peak = Math.max(peak, Math.abs(v));
  }
  assert.ok(peak > 0.5 && peak <= 1.0001, `peak=${peak}`);
  const rms = (a, b) => Math.sqrt(buf.slice(a, b).reduce((s, v) => s + v * v, 0) / (b - a));
  assert.ok(rms(Math.floor(buf.length * 0.8), buf.length) < rms(0, Math.floor(buf.length * 0.2)) * 0.5);
});

test('karplusStrong is deterministic', () => {
  const a = karplusStrong(SR, 262, 0.2);
  const b = karplusStrong(SR, 262, 0.2);
  assert.deepEqual(Array.from(a.slice(0, 100)), Array.from(b.slice(0, 100)));
});

test('reverbImpulse is a decaying stereo tail with decorrelated channels', () => {
  const [l, r] = reverbImpulse(SR, 2.0);
  assert.equal(l.length, r.length);
  assert.equal(l.length, 2 * SR);
  const energy = (a, from, to) => a.slice(from, to).reduce((s, v) => s + v * v, 0);
  assert.ok(energy(l, SR * 1.5, SR * 2) < energy(l, 0, SR * 0.5) * 0.01);
  let same = 0;
  for (let i = 0; i < 1000; i++) if (l[i + 3000] === r[i + 3000]) same++;
  assert.ok(same < 50);
  assert.ok(l.every(Number.isFinite));
});

test('peakNormalize scales only when the signal is too loud', () => {
  const l = Float32Array.from([0.5, -2, 1]);
  const r = Float32Array.from([0.25, 0.5, -1]);
  const gain = peakNormalize([l, r], 0.9);
  assert.ok(Math.abs(Math.max(...l.map(Math.abs)) - 0.9) < 1e-6);
  assert.ok(Math.abs(gain - 0.45) < 1e-6);
  const quiet = [Float32Array.from([0.1, -0.2])];
  assert.equal(peakNormalize(quiet, 0.9), 1);
  assert.ok(Math.abs(quiet[0][1] + 0.2) < 1e-7);
});

test('encodeWav16 writes a valid stereo PCM file', () => {
  const l = Float32Array.from([0, 0.5, -0.5, 1, -1, 2]);
  const r = Float32Array.from([0, -0.5, 0.5, 0, 0, -2]);
  const wav = encodeWav16([l, r], 44100);
  const dv = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  const tag = (o) => String.fromCharCode(dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3));
  assert.equal(tag(0), 'RIFF');
  assert.equal(tag(8), 'WAVE');
  assert.equal(tag(12), 'fmt ');
  assert.equal(dv.getUint16(20, true), 1, 'PCM');
  assert.equal(dv.getUint16(22, true), 2, 'channels');
  assert.equal(dv.getUint32(24, true), 44100);
  assert.equal(dv.getUint16(34, true), 16);
  assert.equal(tag(36), 'data');
  assert.equal(dv.getUint32(40, true), 6 * 2 * 2);
  assert.equal(wav.byteLength, 44 + 6 * 2 * 2);
  assert.equal(dv.getUint32(4, true), wav.byteLength - 8);
  assert.equal(dv.getInt16(44 + 2 * 2 * 1, true), 16384, 'left sample 1 = 0.5');
  assert.equal(dv.getInt16(44 + 2 * 2 * 1 + 2, true), -16384, 'right sample 1 = -0.5');
  assert.equal(dv.getInt16(44 + 2 * 2 * 5, true), 32767, 'clipped high');
  assert.equal(dv.getInt16(44 + 2 * 2 * 5 + 2, true), -32768, 'clipped low');
});

test('encodeWav16 supports mono input', () => {
  const wav = encodeWav16([Float32Array.from([0, 0.25])], 22050);
  const dv = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  assert.equal(dv.getUint16(22, true), 1);
  assert.equal(wav.byteLength, 44 + 4);
});
