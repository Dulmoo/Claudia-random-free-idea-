// Web Audio engine: master chain (reverb, ping-pong delay, compressor), voice management.
// Works on live AudioContext and OfflineAudioContext alike.

import { clamp } from '../util/math.js';
import { reverbImpulse } from './dsp.js';
import { SYNTHS } from './instruments.js';

const impulseCache = new WeakMap();

function impulseFor(ctx) {
  let buf = impulseCache.get(ctx);
  if (!buf) {
    const [l, r] = reverbImpulse(ctx.sampleRate, 2.6);
    buf = ctx.createBuffer(2, l.length, ctx.sampleRate);
    buf.copyToChannel(l, 0);
    buf.copyToChannel(r, 1);
    impulseCache.set(ctx, buf);
  }
  return buf;
}

export function createAudioContext() {
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) throw new Error('Dein Browser unterstützt Web Audio nicht.');
  return new Ctor({ latencyHint: 'interactive' });
}

export class AudioEngine {
  constructor(ctx, { maxVoices = 56 } = {}) {
    this.ctx = ctx;
    this.maxVoices = maxVoices;
    this.active = [];
    this.stats = { played: 0, dropped: 0 };

    const c = ctx;
    this.input = c.createGain();
    this.dry = c.createGain();
    this.master = c.createGain();
    this.comp = c.createDynamicsCompressor();
    this.comp.threshold.value = -16;
    this.comp.knee.value = 18;
    this.comp.ratio.value = 4;
    this.comp.attack.value = 0.004;
    this.comp.release.value = 0.22;
    this.analyser = c.createAnalyser();
    this.analyser.fftSize = 1024;
    this.analyser.smoothingTimeConstant = 0.78;

    // reverb
    this.reverbSend = c.createGain();
    this.convolver = c.createConvolver();
    this.convolver.buffer = impulseFor(c);
    this.reverbReturn = c.createGain();
    this.reverbReturn.gain.value = 0.9;

    // ping-pong delay
    this.delaySend = c.createGain();
    this.delayReturn = c.createGain();
    this.delayL = c.createDelay(2);
    this.delayR = c.createDelay(2);
    const fb1 = c.createGain();
    const fb2 = c.createGain();
    fb1.gain.value = fb2.gain.value = 0.4;
    const lpL = c.createBiquadFilter();
    const lpR = c.createBiquadFilter();
    lpL.type = lpR.type = 'lowpass';
    lpL.frequency.value = lpR.frequency.value = 3200;
    const panL = c.createStereoPanner();
    const panR = c.createStereoPanner();
    panL.pan.value = -0.65;
    panR.pan.value = 0.65;

    this.input.connect(this.dry).connect(this.master);
    this.input.connect(this.reverbSend).connect(this.convolver).connect(this.reverbReturn).connect(this.master);
    this.input.connect(this.delaySend).connect(this.delayL);
    this.delayL.connect(lpL).connect(panL).connect(this.delayReturn);
    this.delayL.connect(fb1).connect(this.delayR);
    this.delayR.connect(lpR).connect(panR).connect(this.delayReturn);
    this.delayR.connect(fb2).connect(this.delayL);
    this.delayReturn.connect(this.master);
    this.master.connect(this.comp).connect(this.analyser).connect(c.destination);

    this._spectrum = null;
  }

  /** Applies volume / reverb / delay / tempo from the machine settings. */
  applySettings(s, immediate = false) {
    const now = this.ctx.currentTime;
    const set = (param, v) => {
      if (immediate) param.value = v;
      else param.setTargetAtTime(v, now, 0.05);
    };
    set(this.master.gain, 0.9 * Math.pow(s.volume, 1.6));
    set(this.reverbSend.gain, s.reverb * 0.95);
    set(this.delaySend.gain, s.delay * 0.75);
    const t = clamp((60 / s.bpm) * 0.75, 0.05, 1.9);
    set(this.delayL.delayTime, t);
    set(this.delayR.delayTime, t);
  }

  /**
   * Plays a note. `when` is in audio-context time; notes in the past start immediately.
   * @returns {boolean} false if the note was dropped (unknown instrument or voice limit)
   */
  play(sound, when) {
    const synth = SYNTHS[sound.inst];
    if (!synth) return false;
    const ctx = this.ctx;
    const t = Math.max(when, ctx.currentTime + 0.003);
    const act = this.active;
    let w = 0;
    for (let i = 0; i < act.length; i++) if (act[i] > t) act[w++] = act[i];
    act.length = w;
    if (act.length >= this.maxVoices) {
      this.stats.dropped++;
      return false;
    }
    const pan = ctx.createStereoPanner();
    pan.pan.value = clamp(sound.pan ?? 0, -1, 1);
    pan.connect(this.input);
    const end = synth(ctx, pan, t, clamp(sound.freq, 20, 12000), clamp(sound.vel, 0.02, 1));
    act.push(end);
    this.stats.played++;
    return true;
  }

  resume() {
    return this.ctx.state === 'suspended' ? this.ctx.resume() : Promise.resolve();
  }

  /** Fills (and returns) a Uint8Array with the current magnitude spectrum. */
  spectrum() {
    if (!this._spectrum) this._spectrum = new Uint8Array(this.analyser.frequencyBinCount);
    this.analyser.getByteFrequencyData(this._spectrum);
    return this._spectrum;
  }

  close() {
    return this.ctx.close?.();
  }
}
