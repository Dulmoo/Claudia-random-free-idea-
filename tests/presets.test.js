import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS, presetById } from '../src/machine/presets.js';
import { runHeadless } from '../src/sim/simulation.js';
import { getElement, serialize, deserialize } from '../src/machine/model.js';
import { soundForEvent } from '../src/audio/mapping.js';

test('there are at least six presets with unique ids', () => {
  assert.ok(PRESETS.length >= 6);
  assert.equal(new Set(PRESETS.map((p) => p.id)).size, PRESETS.length);
  assert.ok(presetById('regenharfe'));
  assert.equal(presetById('gibt-es-nicht'), null);
});

for (const preset of PRESETS) {
  test(`preset "${preset.name}" survives validation unchanged`, () => {
    const m = preset.build();
    assert.ok(preset.description.length > 20);
    assert.deepEqual(deserialize(serialize(m)), m, 'all parameters are within their valid ranges');
  });

  test(`preset "${preset.name}" makes music for 30 seconds without dying`, () => {
    const m = preset.build();
    const { events, world } = runHeadless(m, 30);
    const hits = events.filter((e) => e.kind === 'hit' || e.kind === 'catch');
    assert.ok(hits.length >= 30, `only ${hits.length} sounding events`);
    assert.ok(hits.length / 30 < 40, `too busy: ${hits.length / 30} events/s`);

    // every event maps to a real element and (mostly) to a sound
    let sounding = 0;
    for (const e of events) {
      const el = getElement(m, e.elementId);
      assert.ok(el, `unknown element ${e.elementId}`);
      if (soundForEvent(el, e, m.settings)) sounding++;
    }
    assert.ok(sounding / events.length > 0.9, 'events should be audible');

    // activity continues in the second half
    const first = hits.filter((e) => e.t < 15).length;
    const second = hits.filter((e) => e.t >= 15).length;
    assert.ok(second > first * 0.35, `activity collapsed: ${first} -> ${second}`);

    for (const mb of world.marbles) {
      assert.ok(Number.isFinite(mb.x) && Number.isFinite(mb.y) && Number.isFinite(mb.vx) && Number.isFinite(mb.vy));
      assert.ok(Math.hypot(mb.vx, mb.vy) <= 2600.001);
    }
  });
}

test('Beat-Box hits land on the beat grid thanks to the one-beat fall time', () => {
  const m = presetById('beat-box').build();
  const { events } = runHeadless(m, 20);
  const beat = 60 / m.settings.bpm;
  const kick = m.elements.find((e) => e.type === 'bar' && e.p.inst === 'kick');
  const times = events.filter((e) => e.elementId === kick.id).map((e) => e.t);
  assert.ok(times.length > 20);
  const offsets = times.map((t) => {
    const r = (t / beat) % 1;
    return Math.min(r, 1 - r) * beat;
  });
  const worst = Math.max(...offsets);
  assert.ok(worst < 0.03, `kick drifts ${(worst * 1000).toFixed(0)} ms from the beat`);
});
