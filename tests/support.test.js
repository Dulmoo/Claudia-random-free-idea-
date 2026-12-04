import { test } from 'node:test';
import assert from 'node:assert/strict';
import { History } from '../src/util/history.js';
import { encodeMachine, decodeMachine, bytesToB64url, b64urlToBytes } from '../src/util/codec.js';
import { generateMachine, RANDOM_STYLES } from '../src/machine/random.js';
import { runHeadless } from '../src/sim/simulation.js';
import { serialize, deserialize } from '../src/machine/model.js';
import { PRESETS } from '../src/machine/presets.js';

test('history undoes and redoes snapshots in order', () => {
  const h = new History(10);
  assert.equal(h.canUndo, false);
  h.record('A'); // state A was current before the change to B
  h.record('B'); // ... then to C
  assert.equal(h.canUndo, true);
  assert.equal(h.undo('C'), 'B');
  assert.equal(h.undo('B'), 'A');
  assert.equal(h.undo('A'), null);
  assert.equal(h.canRedo, true);
  assert.equal(h.redo('A'), 'B');
  assert.equal(h.redo('B'), 'C');
  assert.equal(h.redo('C'), null);
});

test('recording a new change clears the redo stack; the limit drops the oldest entries', () => {
  const h = new History(3);
  h.record('1');
  h.record('2');
  h.undo('3');
  assert.equal(h.canRedo, true);
  h.record('X');
  assert.equal(h.canRedo, false);
  for (const s of ['a', 'b', 'c', 'd', 'e']) h.record(s);
  let n = 0;
  while (h.undo('now') !== null) n++;
  assert.equal(n, 3);
});

test('recording an identical snapshot twice in a row is ignored', () => {
  const h = new History(10);
  h.record('same');
  h.record('same');
  assert.equal(h.undo('cur'), 'same');
  assert.equal(h.undo('same'), null);
});

test('base64url round-trips arbitrary bytes without padding or unsafe characters', () => {
  const bytes = Uint8Array.from({ length: 300 }, (_, i) => (i * 37) % 256);
  const s = bytesToB64url(bytes);
  assert.match(s, /^[A-Za-z0-9_-]+$/);
  assert.deepEqual(Array.from(b64urlToBytes(s)), Array.from(bytes));
});

test('machines survive the share-link codec and get smaller than raw JSON', async () => {
  const m = PRESETS[0].build();
  const code = await encodeMachine(m);
  assert.match(code, /^[zj][A-Za-z0-9_-]+$/);
  assert.ok(code.length < serialize(m).length, `${code.length} vs ${serialize(m).length}`);
  assert.deepEqual(await decodeMachine(code), m);
});

test('decodeMachine rejects broken input', async () => {
  await assert.rejects(() => decodeMachine('zzzz!!!'));
  await assert.rejects(() => decodeMachine(''));
  await assert.rejects(() => decodeMachine('jbm90LWpzb24'));
});

test('generator is deterministic per seed and varies between seeds', () => {
  const a = generateMachine(42);
  const b = generateMachine(42);
  const c = generateMachine(43);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
  assert.ok(a.name.length > 3);
});

test('generated machines are valid, sounding and keep playing (3 styles x 20 seeds)', () => {
  assert.deepEqual(RANDOM_STYLES, ['cascade', 'plinko', 'planets']);
  for (const style of RANDOM_STYLES) {
    for (let seed = 1; seed <= 20; seed++) {
      const m = generateMachine(seed, { style });
      const label = `${style} #${seed} (${m.name})`;
      assert.deepEqual(deserialize(serialize(m)), m, `${label} not valid`);
      assert.ok(m.elements.length >= 6 && m.elements.length <= 250, `${label}: ${m.elements.length} elements`);
      const { events } = runHeadless(m, 25);
      const hits = events.filter((e) => e.kind === 'hit' || e.kind === 'catch');
      assert.ok(hits.length >= 25, `${label} only ${hits.length} events`);
      const late = hits.filter((e) => e.t > 12).length;
      assert.ok(late >= 8, `${label} died: ${late} late events`);
    }
  }
});

test('without an explicit style the generator picks all three families over many seeds', () => {
  const kinds = new Set();
  for (let seed = 1; seed <= 40; seed++) {
    const m = generateMachine(seed);
    const types = new Set(m.elements.map((e) => e.type));
    kinds.add(types.has('xylo') ? 'cascade' : types.has('well') ? 'planets' : 'plinko');
  }
  assert.equal(kinds.size, 3);
});
