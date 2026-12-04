// Renders a machine to audio without playing it: runs the deterministic physics headlessly,
// turns every event into a note and mixes them through the same engine used live.

import { runHeadless } from '../sim/simulation.js';
import { soundForEvent, quantizeTime, quantStep, QUANT_GRACE } from './mapping.js';
import { AudioEngine } from './engine.js';
import { peakNormalize } from './dsp.js';
import { encodeWav16 } from './wav.js';

export const TAIL_SECONDS = 3;

/**
 * @param {object} machine
 * @param {number} seconds simulated duration (a reverb tail is appended)
 * @returns {Promise<{channels: Float32Array[], sampleRate: number, wav: Uint8Array, notes: number, events: number, peak: number}>}
 */
export async function renderMachine(machine, seconds, { sampleRate = 44100, seed = 1 } = {}) {
  const { events } = runHeadless(machine, seconds, { seed });
  const byId = new Map(machine.elements.map((e) => [e.id, e]));
  const frames = Math.ceil((seconds + TAIL_SECONDS) * sampleRate);
  const ctx = new OfflineAudioContext(2, frames, sampleRate);
  const engine = new AudioEngine(ctx, { maxVoices: 160 });
  engine.applySettings(machine.settings, true);
  const step = quantStep(machine.settings);
  for (const ev of events) {
    const sound = soundForEvent(byId.get(ev.elementId), ev, machine.settings);
    if (!sound) continue;
    engine.play(sound, quantizeTime(ev.t, 0, step, QUANT_GRACE));
  }
  const rendered = await ctx.startRendering();
  const channels = [rendered.getChannelData(0).slice(), rendered.getChannelData(1).slice()];
  let peak = 0;
  for (const ch of channels) for (let i = 0; i < ch.length; i++) peak = Math.max(peak, Math.abs(ch[i]));
  peakNormalize(channels, 0.97);
  return {
    channels,
    sampleRate,
    wav: encodeWav16(channels, sampleRate),
    notes: engine.stats.played,
    events: events.length,
    peak,
  };
}
