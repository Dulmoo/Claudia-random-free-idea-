// End-to-end tests in a real (headless) Chromium: `npm run test:e2e`
// Needs Playwright. It is resolved from node_modules or, in the sandbox, from /opt/node-tools.

import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { startServer } from '../tools/serve.mjs';
import { buildSingleFile } from '../tools/build.mjs';

async function loadPlaywright() {
  const candidates = ['/opt/node-tools/node_modules/playwright/index.js', 'playwright'];
  for (const c of candidates) {
    try {
      const mod = await import(c);
      return mod.chromium ?? mod.default.chromium;
    } catch {
      /* try next */
    }
  }
  throw new Error('Playwright wurde nicht gefunden (npm i -D playwright).');
}

const OUT = fileURLToPath(new URL('./out/', import.meta.url));
mkdirSync(OUT, { recursive: true });

const chromium = await loadPlaywright();
const server = await startServer(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });

const results = [];
async function test(name, fn, { viewport = { width: 1360, height: 820 }, url = base, hasTouch = false } = {}) {
  const ctx = await browser.newContext({ viewport, acceptDownloads: true, hasTouch });
  const page = await ctx.newPage();
  const problems = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') problems.push(`${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('requestfailed', (r) => problems.push(`request failed: ${r.url()}`));
  const started = Date.now();
  try {
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__murmelwerk?.machine?.elements?.length > 0, null, { timeout: 8000 });
    await fn(page, ctx);
    assert.deepEqual(problems, [], 'Konsolenfehler/-warnungen aufgetreten');
    results.push({ name, ok: true, ms: Date.now() - started });
    console.log(`  ✔ ${name} (${Date.now() - started} ms)`);
  } catch (err) {
    results.push({ name, ok: false, err });
    console.log(`  ✘ ${name}\n      ${String(err.message).split('\n').join('\n      ')}`);
    await page.screenshot({ path: join(OUT, `FAIL-${name.replace(/\W+/g, '_')}.png`) }).catch(() => {});
  } finally {
    await ctx.close();
  }
}

const app = (page, fn, arg) => page.evaluate(`(${fn.toString()})(window.__murmelwerk, ${JSON.stringify(arg ?? null)})`);
const ready = (page) => app(page, (a) => a.dismissStart());
const shot = (page, name) => page.screenshot({ path: join(OUT, `${name}.png`) });

/** Screen position (page pixels) of a world coordinate. */
async function toPage(page, wx, wy) {
  return page.evaluate(([x, y]) => {
    const a = window.__murmelwerk;
    const r = a.dom.view.getBoundingClientRect();
    const s = a.camera.toScreen(x, y);
    return { x: r.left + s.x, y: r.top + s.y };
  }, [wx, wy]);
}

async function drag(page, from, to, steps = 8) {
  const a = await toPage(page, from[0], from[1]);
  const b = await toPage(page, to[0], to[1]);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps });
  await page.mouse.up();
}

console.log('\nMurmelwerk – E2E-Tests\n');

await test('Seite lädt fehlerfrei und zeigt Startbildschirm, Werkzeuge und Panel', async (page) => {
  assert.equal(await page.title(), 'Murmelwerk – die Klang-Murmelmaschine');
  assert.ok(await page.isVisible('#overlay-start'));
  assert.equal(await page.locator('#toolbar button.tool').count(), 17);
  const size = await page.evaluate(() => ({ w: window.__murmelwerk.dom.view.width, h: window.__murmelwerk.dom.view.height }));
  assert.ok(size.w > 300 && size.h > 300, `Canvas zu klein: ${JSON.stringify(size)}`);
  assert.equal(await page.inputValue('#machine-name'), 'Regenharfe');
  assert.ok((await page.locator('#panel-body h3').first().textContent()).includes('Maschine'));
  await shot(page, '01-start');
});

await test('Start: Murmeln fallen, Töne erklingen, Spektrum und Statusleiste leben', async (page) => {
  await page.click('#btn-start');
  await page.waitForFunction(() => window.__murmelwerk.sim.world.marbles.length > 2 && window.__murmelwerk.engine?.stats.played > 3, null, { timeout: 15000 });
  const s = await app(page, (a) => ({
    playing: a.playing, ctx: a.engine.ctx.state, dropped: a.engine.stats.dropped, hidden: a.dom.overlayStart.classList.contains('hidden'),
  }));
  assert.equal(s.playing, true);
  assert.equal(s.ctx, 'running');
  assert.equal(s.hidden, true);
  await page.waitForTimeout(500);
  assert.match(await page.textContent('#st-marbles'), /^\d+ Murmeln$/);
  assert.notEqual(await page.textContent('#st-time'), '0.0 s');
  await shot(page, '02-laufend');
});

await test('Leertaste schaltet Pause/Start, R setzt zurück', async (page) => {
  await page.click('#btn-start');
  await page.waitForFunction(() => window.__murmelwerk.sim.world.time > 1);
  await page.keyboard.press('Space');
  assert.equal(await app(page, (a) => a.playing), false);
  const t = await app(page, (a) => a.sim.world.time);
  await page.waitForTimeout(300);
  assert.equal(await app(page, (a) => a.sim.world.time), t, 'Simulation läuft trotz Pause');
  await page.keyboard.press('Space');
  assert.equal(await app(page, (a) => a.playing), true);
  await page.keyboard.press('r');
  assert.ok((await app(page, (a) => a.sim.world.time)) < 0.5);
});

await test('Alle Galerie-Maschinen laden, laufen und klingen', async (page) => {
  await page.click('#btn-start-browse');
  await page.waitForSelector('#dlg-presets[open]');
  const cards = await page.locator('#preset-grid .preset-card').count();
  assert.equal(cards, 8, 'sieben Presets plus Zufallskarte');
  await shot(page, '03-galerie');
  await page.keyboard.press('Escape');
  const ids = await page.evaluate(async () => (await import('/src/machine/presets.js')).PRESETS.map((p) => p.id));
  assert.equal(ids.length, 7);
  await page.click('#btn-play');
  for (const [i, id] of ids.entries()) {
    await page.click('#btn-presets');
    await page.locator('#preset-grid .preset-card').nth(i).click();
    await page.waitForFunction(() => !document.getElementById('dlg-presets').open);
    const name = await page.inputValue('#machine-name');
    assert.ok(name.length > 0);
    await page.waitForTimeout(3500);
    const s = await app(page, (a) => ({ marbles: a.sim.world.marbles.length, spawned: a.sim.world.stats.spawned, played: a.engine.stats.played, t: a.sim.world.time }));
    assert.ok(s.spawned > 0, `${id}: es wurden keine Murmeln erzeugt`);
    assert.ok(s.t > 2, `${id}: Simulation steht`);
    assert.ok(s.played > 0, `${id}: kein Ton erklungen`);
    await shot(page, `04-preset-${id}`);
    await app(page, (a) => { a.engine.stats.played = 0; });
  }
});

await test('Zeichnen, Auswählen, Verschieben, Löschen, Rückgängig/Wiederholen', async (page) => {
  await ready(page);
  const count = () => app(page, (a) => a.machine.elements.length);
  const before = await count();
  await page.keyboard.press('k');
  assert.equal(await app(page, (a) => a.tool), 'bar');
  await drag(page, [300, 100], [420, 140]);
  assert.equal(await count(), before + 1, 'Klangstab wurde nicht erzeugt');
  const bar = await app(page, (a) => a.machine.elements.at(-1));
  assert.equal(bar.type, 'bar');
  // select it
  await page.keyboard.press('v');
  const mid = await toPage(page, 360, 120);
  await page.mouse.click(mid.x, mid.y);
  assert.deepEqual(await app(page, (a) => [...a.selection]), [bar.id]);
  assert.ok((await page.locator('#panel-body h3').first().textContent()).includes('Klangstab'));
  // move by dragging
  await drag(page, [360, 120], [400, 200]);
  const moved = await app(page, (a, i) => a.machine.elements.find((e) => e.id === i), bar.id);
  assert.ok(Math.abs(moved.x - bar.x - 40) < 6 && Math.abs(moved.y - bar.y - 80) < 6, `Verschieben: ${JSON.stringify([moved.x - bar.x, moved.y - bar.y])}`);
  // delete → undo → redo
  await page.keyboard.press('Delete');
  assert.equal(await count(), before);
  await page.keyboard.press('Control+z');
  assert.equal(await count(), before + 1);
  await page.keyboard.press('Control+y');
  assert.equal(await count(), before);
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z'); // verschieben zurück
  const back = await app(page, (a, i) => a.machine.elements.find((e) => e.id === i), bar.id);
  assert.ok(Math.abs(back.x - bar.x) < 1 && Math.abs(back.y - bar.y) < 1, 'Rückgängig stellt die Position nicht wieder her');
  await shot(page, '05-editieren');
});

await test('Inspector ändert Parameter, Instrument-Wechsel und Mehrfachauswahl', async (page) => {
  await page.keyboard.press('Control+a');
  const n = await app(page, (a) => a.selection.size);
  assert.ok(n > 5);
  assert.match(await page.textContent('#panel-body h3'), /Bauteile ausgewählt/);
  await page.keyboard.press('Escape');
  assert.equal(await app(page, (a) => a.selection.size), 0);
  // select an element via the API, then change its instrument through the UI
  const id = await app(page, (a) => a.machine.elements.find((e) => e.type === 'peg').id);
  await app(page, (a, i) => a.setSelection([i]), id);
  const inst = (i) => app(page, (a, id2) => a.machine.elements.find((e) => e.id === id2).p.inst, i);
  const before = await inst(id);
  const next = before === 'glocken' ? 'marimba' : 'glocken';
  await page.selectOption('#panel-body select >> nth=0', next);
  assert.equal(await inst(id), next);
  await page.keyboard.press('Control+z');
  assert.equal(await inst(id), before, 'Rückgängig stellt das Instrument nicht wieder her');
});

await test('Tempo, Skala und Lautstärke aus der Kopfleiste wirken auf das Modell', async (page) => {
  await page.fill('#in-bpm', '132');
  await page.selectOption('#sel-scale', 'minor');
  await page.selectOption('#sel-root', '7');
  const s = await app(page, (a) => a.machine.settings);
  assert.equal(s.bpm, 132);
  assert.equal(s.scale, 'minor');
  assert.equal(s.root, 7);
  await page.click('#tab-machine');
  assert.equal(await page.locator('#panel-body select').nth(0).inputValue(), 'minor');
});

await test('Zoomen mit Mausrad und Knöpfen, Verschieben mit rechter Maustaste', async (page) => {
  await ready(page);
  const scale0 = await app(page, (a) => a.camera.scale);
  const box = await page.locator('#view').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -400);
  await page.waitForTimeout(100);
  assert.ok((await app(page, (a) => a.camera.scale)) > scale0 * 1.1, 'Mausrad zoomt nicht');
  await page.click('#btn-fit');
  assert.ok(Math.abs((await app(page, (a) => a.camera.scale)) - scale0) < 0.2);
  await page.click('#btn-zoom-in');
  await page.click('#btn-zoom-out');
  const cx0 = await app(page, (a) => a.camera.cx);
  await page.mouse.move(box.x + 300, box.y + 300);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(box.x + 200, box.y + 300, { steps: 5 });
  await page.mouse.up({ button: 'right' });
  assert.ok((await app(page, (a) => a.camera.cx)) > cx0 + 50, 'Rechte Maustaste verschiebt nicht');
});

await test('Teilen-Link: Maschine überlebt den Round-Trip über die URL', async (page, ctx) => {
  await app(page, (a) => a.loadPreset('portal-kanon'));
  await page.waitForTimeout(100);
  const code = await page.evaluate(async () => {
    const { encodeMachine } = await import('/src/util/codec.js');
    return encodeMachine(window.__murmelwerk.machine);
  });
  assert.ok(code.length > 200 && code.length < 12000, `Link-Länge ${code.length}`);
  const original = await app(page, (a) => JSON.stringify(a.machine));
  const page2 = await ctx.newPage();
  await page2.goto(`${base}#m=${code}`);
  await page2.waitForFunction(() => window.__murmelwerk?.machine?.name);
  const loaded = await page2.evaluate(() => JSON.stringify(window.__murmelwerk.machine));
  assert.equal(loaded, original);
  assert.equal(await page2.evaluate(() => location.hash), '', 'Hash sollte nach dem Laden entfernt werden');
  await page2.close();
});

await test('Teilen: ohne Zwischenablage-Recht erscheint ein Dialog, mit Recht wird kopiert', async (page, ctx) => {
  await page.click('#btn-share');
  await page.waitForSelector('#dlg-share[open]');
  const url = await page.inputValue('#share-url');
  assert.ok(url.startsWith(base) && url.includes('#m='), `unerwarteter Link: ${url.slice(0, 80)}`);
  await page.keyboard.press('Escape');
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base.replace(/\/$/, '') });
  await page.click('#btn-share');
  await page.waitForFunction(() => /Link kopiert/.test(document.getElementById('toast').textContent));
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), url);
  // der kopierte Link lädt dieselbe Maschine
  const page2 = await ctx.newPage();
  await page2.goto(url);
  await page2.waitForFunction(() => window.__murmelwerk?.machine?.elements?.length > 0);
  assert.equal(await page2.inputValue('#machine-name'), await page.inputValue('#machine-name'));
  await page2.close();
});

await test('Datei-Export (JSON) und Import', async (page) => {
  await app(page, (a) => a.loadPreset('beat-box'));
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btn-file').then(() => page.click('#menu-file [data-act=save]'))]);
  const path = join(OUT, 'export.murmelwerk.json');
  await dl.saveAs(path);
  const parsed = JSON.parse(readFileSync(path, 'utf8'));
  assert.equal(parsed.name, 'Beat-Box');
  assert.ok(parsed.elements.length > 5);
  await app(page, (a) => a.newMachine());
  assert.equal(await page.inputValue('#machine-name'), 'Neue Maschine');
  await page.setInputFiles('#file-input', path);
  await page.waitForFunction(() => window.__murmelwerk.machine.name === 'Beat-Box');
  // kaputte Datei darf nichts zerstören
  await page.setInputFiles('#file-input', { name: 'kaputt.json', mimeType: 'application/json', buffer: Buffer.from('{"foo":') });
  await page.waitForTimeout(200);
  assert.equal(await app(page, (a) => a.machine.name), 'Beat-Box');
  assert.match(await page.textContent('#toast'), /konnte nicht geladen/);
});

await test('WAV-Export liefert eine gültige, nicht stumme Datei', async (page) => {
  await page.click('#btn-file');
  await page.click('#menu-file [data-act=wav]');
  await page.waitForSelector('#dlg-wav[open]');
  await page.selectOption('#sel-wav-len', '15');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('#btn-wav-go')]);
  const path = join(OUT, 'export.wav');
  await dl.saveAs(path);
  const buf = readFileSync(path);
  assert.equal(buf.toString('ascii', 0, 4), 'RIFF');
  assert.equal(buf.toString('ascii', 8, 12), 'WAVE');
  assert.equal(buf.readUInt16LE(22), 2, 'Stereo erwartet');
  assert.ok(statSync(path).size > 15 * 44100 * 4, 'Datei zu kurz');
  let peak = 0;
  for (let i = 44; i < buf.length - 1; i += 2) peak = Math.max(peak, Math.abs(buf.readInt16LE(i)));
  assert.ok(peak > 2000, `Datei ist (fast) stumm, Peak ${peak}`);
  await page.waitForFunction(() => /Fertig/.test(document.getElementById('wav-status').textContent));
});

await test('Würfeln erzeugt eine neue, laufende Maschine; Autosave überlebt Neuladen', async (page) => {
  await page.click('#btn-play');
  await page.click('#btn-random');
  const name = await page.inputValue('#machine-name');
  assert.match(name, /#\d+/);
  await page.waitForTimeout(4000);
  assert.ok((await app(page, (a) => a.sim.world.stats.spawned)) > 0);
  await page.waitForTimeout(700); // Autosave ist entprellt
  await page.reload();
  await page.waitForFunction(() => window.__murmelwerk?.machine?.name);
  assert.equal(await page.inputValue('#machine-name'), name);
});

await test('Kopieren/Einfügen, Duplizieren und Pfeiltasten', async (page) => {
  const id = await app(page, (a) => a.machine.elements.find((e) => e.type === 'bar' || e.type === 'peg').id);
  await app(page, (a, i) => a.setSelection([i]), id);
  const n0 = await app(page, (a) => a.machine.elements.length);
  await page.keyboard.press('Control+d');
  assert.equal(await app(page, (a) => a.machine.elements.length), n0 + 1);
  await page.keyboard.press('Control+c');
  await page.keyboard.press('Control+v');
  assert.equal(await app(page, (a) => a.machine.elements.length), n0 + 2);
  const sel = await app(page, (a) => [...a.selection][0]);
  const x0 = await app(page, (a, i) => a.machine.elements.find((e) => e.id === i).x, sel);
  await page.keyboard.press('ArrowRight');
  assert.equal(await app(page, (a, i) => a.machine.elements.find((e) => e.id === i).x, sel), x0 + 10);
  await page.keyboard.press('Alt+ArrowRight');
  assert.equal(await app(page, (a, i) => a.machine.elements.find((e) => e.id === i).x, sel), x0 + 11);
});

await test('Hilfe-Dialog öffnet mit ? und schließt mit Esc', async (page) => {
  await page.click('#btn-start');
  await page.keyboard.press('?');
  await page.waitForSelector('#dlg-help[open]');
  assert.ok((await page.textContent('#dlg-help')).includes('Tastenkürzel'));
  await shot(page, '06-hilfe');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#dlg-help[open]').count(), 0);
});

await test('Mobile Ansicht: Panel als Schublade, Werkzeuge erreichbar', async (page) => {
  assert.ok(await page.isVisible('#btn-panel'));
  const x = (await page.locator('#panel').boundingBox()).x;
  assert.ok(x >= 390 - 4, 'Panel sollte außerhalb liegen');
  await page.click('#btn-panel');
  await page.waitForTimeout(350);
  assert.ok((await page.locator('#panel').boundingBox()).x < 390 - 200);
  await shot(page, '07-mobil');
}, { viewport: { width: 390, height: 780 } });

await test('Touch: Zwei-Finger-Pinch zoomt, Tippen setzt Murmeln', async (page, ctx) => {
  await ready(page);
  const cdp = await ctx.newCDPSession(page);
  const box = await page.locator('#view').boundingBox();
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const scale0 = await app(page, (a) => a.camera.scale);
  const pts = (d) => [{ x: cx - d, y: cy, id: 1 }, { x: cx + d, y: cy, id: 2 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(60) });
  for (let d = 60; d <= 160; d += 20) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(d) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  assert.ok((await app(page, (a) => a.camera.scale)) > scale0 * 1.5, 'Pinch zoomt nicht');
  await app(page, (a) => { a.sim.world.marbles.length = 0; a.setTool('marble'); });
  await page.touchscreen.tap(cx, cy);
  await page.waitForTimeout(100);
  assert.equal(await app(page, (a) => a.sim.world.marbles.length), 1);
}, { hasTouch: true });

await test('Zufallsgenerator-Karte in der Galerie funktioniert', async (page) => {
  await page.click('#btn-start-browse');
  await page.locator('#preset-grid .preset-card.dice').click();
  assert.match(await page.inputValue('#machine-name'), /#\d+/);
  assert.equal(await page.locator('#dlg-presets[open]').count(), 0);
});

const built = await buildSingleFile();
await test('Gebaute Einzeldatei (dist/murmelwerk.html) startet per file:// und klingt', async (page) => {
  assert.ok(built.bytes < 400 * 1024, `Einzeldatei zu groß: ${built.bytes}`);
  assert.equal(await page.locator('script[src], link[rel=stylesheet]').count(), 0, 'es darf nichts extern nachgeladen werden');
  await page.click('#btn-start');
  await page.waitForFunction(() => window.__murmelwerk.engine?.stats.played > 3, null, { timeout: 15000 });
  await page.click('#btn-presets');
  await page.locator('#preset-grid .preset-card').nth(3).click();
  await page.waitForTimeout(1500);
  assert.equal(await page.inputValue('#machine-name'), 'Beat-Box');
}, { url: pathToFileURL(built.file).href });

await browser.close();
server.close();

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} E2E-Tests bestanden. Screenshots: tests/out/\n`);
process.exit(failed.length ? 1 : 0);
