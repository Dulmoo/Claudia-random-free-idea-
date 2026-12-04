// Prints a quick health report for a preset: events/s per element type, marbles alive, bounds.
import { PRESETS } from '../src/machine/presets.js';
import { runHeadless } from '../src/sim/simulation.js';
import { getElement } from '../src/machine/model.js';

const only = process.argv[2];
const secs = Number(process.argv[3] ?? 30);
for (const p of PRESETS) {
  if (only && p.id !== only) continue;
  const m = p.build();
  const { events, world } = runHeadless(m, secs);
  const byType = {};
  for (const e of events) {
    const el = getElement(m, e.elementId);
    const k = `${e.kind}:${el?.type}`;
    byType[k] = (byType[k] || 0) + 1;
  }
  const times = events.filter((e) => e.kind === 'hit').map((e) => e.t);
  const firstHalf = times.filter((t) => t < secs / 2).length;
  const late = times.filter((t) => t >= secs / 2).length;
  console.log(`${p.id.padEnd(20)} events=${events.length} (${(events.length / secs).toFixed(1)}/s)  marbles=${world.marbles.length} spawned=${world.stats.spawned} removed=${world.stats.removed} caught=${world.stats.caught}  hits first/second half: ${firstHalf}/${late}`);
  console.log('   ', JSON.stringify(byType));
}
