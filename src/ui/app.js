// Application controller: owns the machine, the simulation, the audio engine and all UI glue.

import { Simulation } from '../sim/simulation.js';
import {
  createMachine, addElement, removeElement, cloneElements, serialize, deserialize, WORLD,
} from '../machine/model.js';
import { elementHue } from '../machine/elements.js';
import { PRESETS, presetById } from '../machine/presets.js';
import { generateMachine } from '../machine/random.js';
import { soundForEvent, quantizeTime, quantStep, QUANT_GRACE } from '../audio/mapping.js';
import { AudioEngine, createAudioContext } from '../audio/engine.js';
import { renderMachine } from '../audio/offline.js';
import { SCALES, SCALE_IDS, NOTE_NAMES } from '../audio/scales.js';
import { History } from '../util/history.js';
import { encodeMachine, decodeMachine } from '../util/codec.js';
import { clamp } from '../util/math.js';
import { Camera } from './camera.js';
import { Fx } from './fx.js';
import { Renderer, renderThumbnail } from './renderer.js';
import { Editor } from './editor.js';
import { Panels, h } from './panels.js';
import { TOOLS, toolById } from './tools.js';

const AUTOSAVE_KEY = 'murmelwerk.autosave.v1';
const PREFS_KEY = 'murmelwerk.prefs.v1';
const LOOKAHEAD = 0.045;
const MAX_TOTAL_MARBLES = 400;

const $ = (id) => document.getElementById(id);

export class App {
  constructor() {
    this.dom = {
      stage: $('stage'), view: $('view'), toolbar: $('toolbar'), panelBody: $('panel-body'),
      tabElement: $('tab-element'), tabMachine: $('tab-machine'),
      btnPlay: $('btn-play'), btnReset: $('btn-reset'), selSpeed: $('sel-speed'), btnMute: $('btn-mute'),
      inBpm: $('in-bpm'), selScale: $('sel-scale'), selRoot: $('sel-root'), rangeVolume: $('range-volume'),
      spectrum: $('spectrum'), machineName: $('machine-name'),
      btnPresets: $('btn-presets'), btnRandom: $('btn-random'), btnUndo: $('btn-undo'), btnRedo: $('btn-redo'),
      btnShare: $('btn-share'), btnFile: $('btn-file'), menuFile: $('menu-file'), fileInput: $('file-input'),
      btnHelp: $('btn-help'), btnPanel: $('btn-panel'),
      overlayStart: $('overlay-start'), btnStart: $('btn-start'), btnStartBrowse: $('btn-start-browse'),
      toast: $('toast'), hint: $('hint'),
      btnZoomIn: $('btn-zoom-in'), btnZoomOut: $('btn-zoom-out'), btnFit: $('btn-fit'),
      stMarbles: $('st-marbles'), stNotes: $('st-notes'), stTime: $('st-time'), stZoom: $('st-zoom'), stCoords: $('st-coords'),
      dlgHelp: $('dlg-help'), dlgPresets: $('dlg-presets'), presetGrid: $('preset-grid'),
      dlgShare: $('dlg-share'), shareUrl: $('share-url'), btnShareCopy: $('btn-share-copy'),
      dlgWav: $('dlg-wav'), selWavLen: $('sel-wav-len'), btnWavGo: $('btn-wav-go'), wavStatus: $('wav-status'),
    };
    this.prefs = this.loadPrefs();
    this.camera = new Camera();
    this.renderer = new Renderer(this.dom.view);
    this.fx = new Fx();
    this.history = new History(120);
    this.selection = new Set();
    this.tool = 'select';
    this.playing = false;
    this.speed = 1;
    this.muted = false;
    this.engine = null;
    this.machine = createMachine();
    this.index = new Map();
    this.sim = new Simulation(this.machine);
    this._cp = false;
    this._autosaveTimer = 0;
    this._toastTimer = 0;
    this.noteCount = 0;
    this.notesPlayedTotal = 0;
    this.noteRate = 0;
    this._rateStamp = performance.now();
    this._statStamp = 0;
    this.marbleHue = 0;
    this.anim = 0;
    this.lastFrame = performance.now();
    this.started = false;
    this.editor = new Editor(this, this.dom.view);
    this.panels = new Panels(this);
  }

  // ================================================================ lifecycle

  async init() {
    this.buildToolbar();
    this.buildTopbarOptions();
    this.bindUi();
    this.observeSize();
    await this.loadInitial();
    this.setTool('select');
    this.panels.setTab('machine');
    this.updateTransport();
    requestAnimationFrame((t) => this.frame(t));
  }

  async loadInitial() {
    let machine = null;
    if (location.hash.startsWith('#m=')) {
      try {
        machine = await decodeMachine(location.hash.slice(3));
        history.replaceState(null, '', location.pathname + location.search);
      } catch (err) {
        this.toast(`Der Link konnte nicht geladen werden: ${err.message}`);
      }
    }
    if (!machine) {
      try {
        const raw = localStorage.getItem(AUTOSAVE_KEY);
        if (raw) machine = deserialize(raw);
      } catch {
        machine = null;
      }
    }
    if (!machine) machine = presetById('regenharfe').build();
    this.setMachine(machine, { history: false, fit: true });
    this.history.clear();
    this.updateUndoButtons();
  }

  observeSize() {
    const apply = () => {
      const { w, h } = this.renderer.resize();
      const first = this.camera.w === 800 && this.camera.h === 600;
      this.camera.resize(w, h);
      if (first) this.fitView();
    };
    new ResizeObserver(apply).observe(this.dom.stage);
    apply();
  }

  loadPrefs() {
    const defaults = { trails: true, labels: false, grid: true };
    try {
      return { ...defaults, ...JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') };
    } catch {
      return defaults;
    }
  }

  setPref(key, value) {
    this.prefs[key] = value;
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(this.prefs));
    } catch {
      /* storage may be unavailable */
    }
  }

  // ================================================================ main loop

  frame(now) {
    const dt = Math.min(0.1, Math.max(0, (now - this.lastFrame) / 1000));
    this.lastFrame = now;
    this.anim = now / 1000;
    if (this.playing) {
      this.sim.advance(dt * this.speed);
      const events = this.sim.drainEvents();
      if (events.length) this.handleEvents(events);
    }
    this.fx.update(dt);
    this.editor.tick(now);
    this.renderer.draw({
      camera: this.camera,
      machine: this.machine,
      world: this.sim.world,
      fx: this.fx,
      selection: this.selection,
      hoverId: this.editor.hoverId,
      ghost: this.editor.ghost,
      rubber: this.editor.rubber,
      handles: this.editor.visibleHandles(),
      prefs: this.prefs,
      anim: this.anim,
      running: this.playing,
    });
    this.drawSpectrum();
    this.updateStats(now);
    requestAnimationFrame((t) => this.frame(t));
  }

  handleEvents(events) {
    const world = this.sim.world;
    const settings = this.machine.settings;
    const step = quantStep(settings);
    const engine = this.engine;
    const now = engine ? engine.ctx.currentTime : 0;
    for (const ev of events) {
      const el = this.index.get(ev.elementId);
      if (!el) continue;
      const sound = soundForEvent(el, ev, settings);
      this.fx.hit(ev, sound ? sound.hue : elementHue(el), sound, this.prefs.labels);
      if (sound && engine && !this.muted) {
        const tq = quantizeTime(ev.t, 0, step, QUANT_GRACE);
        const when = now + LOOKAHEAD + (tq - world.time) / this.speed;
        if (engine.play(sound, Math.max(when, now + 0.006))) {
          this.noteCount++;
          this.notesPlayedTotal++;
        }
      }
    }
  }

  drawSpectrum() {
    const c = this.dom.spectrum;
    const g = c.getContext('2d');
    g.clearRect(0, 0, c.width, c.height);
    if (!this.engine || !this.playing) return;
    const data = this.engine.spectrum();
    const bars = 28;
    const bw = c.width / bars;
    for (let i = 0; i < bars; i++) {
      const from = Math.floor(Math.pow(i / bars, 1.8) * 120) + 1;
      const to = Math.max(from + 1, Math.floor(Math.pow((i + 1) / bars, 1.8) * 120) + 1);
      let m = 0;
      for (let k = from; k < to; k++) m = Math.max(m, data[k]);
      const hgt = Math.max(1.5, (m / 255) * c.height);
      g.fillStyle = `hsl(${185 + i * 5}, 90%, ${55 + (m / 255) * 20}%)`;
      g.fillRect(i * bw + 1, c.height - hgt, bw - 2, hgt);
    }
  }

  updateStats(now) {
    if (now - this._statStamp < 250) return;
    this._statStamp = now;
    const span = (now - this._rateStamp) / 1000;
    if (span >= 0.5) {
      this.noteRate = this.noteCount / span;
      this.noteCount = 0;
      this._rateStamp = now;
    }
    const d = this.dom;
    d.stMarbles.textContent = `${this.sim.world.marbles.length} Murmeln`;
    d.stNotes.textContent = `${this.noteRate.toFixed(1)} Noten/s`;
    d.stTime.textContent = `${this.sim.world.time.toFixed(1)} s`;
    d.stZoom.textContent = `${Math.round(this.camera.scale * 100)} %`;
  }

  setCoords(w) {
    this.dom.stCoords.textContent = `${Math.round(w.x)}, ${Math.round(w.y)}`;
  }

  // ================================================================ transport

  async ensureAudio() {
    if (!this.engine) {
      try {
        this.engine = new AudioEngine(createAudioContext());
        this.engine.applySettings(this.machine.settings, true);
      } catch (err) {
        this.engine = null;
        this.toast(`Audio nicht verfügbar: ${err.message}`);
        return false;
      }
    }
    await this.engine.resume();
    return true;
  }

  async play() {
    this.dismissStart();
    await this.ensureAudio();
    this.playing = true;
    this.updateTransport();
  }

  pause() {
    this.playing = false;
    this.updateTransport();
  }

  toggle() {
    return this.playing ? this.pause() : this.play();
  }

  reset() {
    this.sim.reset();
    this.fx.clear();
    this.renderer.clearTrails();
  }

  clearMarbles() {
    this.sim.world.marbles.length = 0;
    this.renderer.clearTrails();
  }

  setSpeed(v) {
    this.speed = v;
  }

  updateTransport() {
    const b = this.dom.btnPlay;
    b.textContent = this.playing ? '⏸' : '▶';
    b.title = this.playing ? 'Pause (Leertaste)' : 'Start (Leertaste)';
    b.setAttribute('aria-label', this.playing ? 'Pause' : 'Start');
    b.classList.toggle('on', this.playing);
    this.dom.btnMute.textContent = this.muted ? '🔇' : '🔊';
    this.dom.btnMute.setAttribute('aria-pressed', String(this.muted));
  }

  dismissStart() {
    if (this.started) return;
    this.started = true;
    this.dom.overlayStart.classList.add('hidden');
  }

  dropMarble(x, y) {
    if (this.sim.world.marbles.length >= MAX_TOTAL_MARBLES) return;
    this.marbleHue = (this.marbleHue + 47) % 360;
    this.sim.world.addMarble(x, y, (Math.random() - 0.5) * 40, 0, { r: 9, hue: this.marbleHue });
  }

  /** Plays the sound of an element so its instrument/pitch can be auditioned while editing. */
  async previewElement(el) {
    if (!(await this.ensureAudio())) return;
    const kind = el.type === 'catcher' ? 'catch' : 'hit';
    const sound = soundForEvent(el, { kind, speed: 650, x: WORLD.width / 2, part: 0 }, this.machine.settings);
    if (sound) this.engine.play(sound, this.engine.ctx.currentTime + 0.02);
  }

  // ================================================================ model changes & history

  snapshot() {
    return serialize(this.machine);
  }

  /** Records an undo point once per gesture (call before the first mutation). */
  checkpoint() {
    if (this._cp) return;
    this._cp = true;
    this.history.record(this.snapshot());
    this.updateUndoButtons();
  }

  endGesture() {
    this._cp = false;
  }

  /** Must be called after every mutation of the machine. */
  changed({ refreshPanel = false } = {}) {
    this.index = new Map(this.machine.elements.map((e) => [e.id, e]));
    this.sim.apply(this.machine);
    this.engine?.applySettings(this.machine.settings);
    this.syncTopbar();
    this.scheduleAutosave();
    this.updateUndoButtons();
    if (refreshPanel) this.panels.render();
  }

  setMachine(machine, { history = true, fit = true, reset = true } = {}) {
    if (history) {
      this.history.record(this.snapshot());
      this._cp = false;
    }
    this.machine = machine;
    this.selection = new Set([...this.selection].filter((id) => machine.elements.some((e) => e.id === id)));
    if (reset) {
      this.sim.reset();
      this.fx.clear();
      this.renderer.clearTrails();
    }
    this.changed();
    if (fit) this.fitView();
    this.panels.onSelection();
  }

  undo() {
    const prev = this.history.undo(this.snapshot());
    if (prev) this.setMachine(deserialize(prev), { history: false, fit: false, reset: false });
    this.updateUndoButtons();
  }

  redo() {
    const next = this.history.redo(this.snapshot());
    if (next) this.setMachine(deserialize(next), { history: false, fit: false, reset: false });
    this.updateUndoButtons();
  }

  updateUndoButtons() {
    this.dom.btnUndo.disabled = !this.history.canUndo;
    this.dom.btnRedo.disabled = !this.history.canRedo;
  }

  scheduleAutosave() {
    clearTimeout(this._autosaveTimer);
    this._autosaveTimer = setTimeout(() => {
      try {
        localStorage.setItem(AUTOSAVE_KEY, this.snapshot());
      } catch {
        /* quota or privacy mode */
      }
    }, 500);
  }

  // ================================================================ selection & editing commands

  setSelection(ids, { silent = false } = {}) {
    this.selection = new Set(ids);
    if (!silent) this.panels.onSelection();
  }

  deleteSelection() {
    if (!this.selection.size) return;
    this.checkpoint();
    for (const id of this.selection) removeElement(this.machine, id);
    this.selection.clear();
    this.changed();
    this.endGesture();
    this.panels.onSelection();
  }

  duplicateSelection() {
    if (!this.selection.size) return;
    this.checkpoint();
    const copies = cloneElements(this.machine, [...this.selection], 30, 30);
    this.selection = new Set(copies.map((c) => c.id));
    this.changed();
    this.endGesture();
    this.panels.onSelection();
  }

  copySelection() {
    const list = this.machine.elements.filter((e) => this.selection.has(e.id)).map((e) => JSON.stringify(e));
    if (list.length) this.toast(`${list.length} Bauteil${list.length > 1 ? 'e' : ''} kopiert`);
    return list;
  }

  paste(list) {
    if (!list?.length) return;
    this.checkpoint();
    const ids = [];
    for (const raw of list) {
      const el = JSON.parse(raw);
      el.id = this.machine.nextId++;
      el.x += 40;
      el.y += 40;
      if (el.x2 !== undefined) {
        el.x2 += 40;
        el.y2 += 40;
      }
      this.machine.elements.push(el);
      ids.push(el.id);
    }
    this.selection = new Set(ids);
    this.changed();
    this.endGesture();
    this.panels.onSelection();
  }

  nudgeSelection(dx, dy) {
    this.checkpoint();
    for (const el of this.machine.elements) {
      if (!this.selection.has(el.id)) continue;
      el.x += dx;
      el.y += dy;
      if (el.x2 !== undefined) {
        el.x2 += dx;
        el.y2 += dy;
      }
    }
    this.changed();
    this.endGesture();
  }

  setTool(id) {
    this.tool = id;
    for (const btn of this.dom.toolbar.querySelectorAll('button[data-tool]')) {
      const on = btn.dataset.tool === id;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
    }
    const def = toolById(id);
    this.dom.hint.textContent = def ? def.hint : '';
    this.dom.view.style.cursor = id === 'select' ? 'default' : 'crosshair';
  }

  // ================================================================ view

  fitView() {
    this.camera.fit({ minx: 0, miny: 0, maxx: WORLD.width, maxy: WORLD.height }, 20);
  }

  zoomBy(f) {
    this.camera.zoomAt(this.camera.w / 2, this.camera.h / 2, f);
  }

  toast(msg, ms = 2600) {
    const t = this.dom.toast;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => t.classList.remove('show'), ms);
  }

  // ================================================================ machines: new / presets / random / files

  newMachine() {
    const m = createMachine({ name: 'Neue Maschine' });
    addElement(m, 'emitter', { x: 800, y: 120, p: { beats: 2, speed: 0, spread: 0 } });
    addElement(m, 'bar', { x: 690, y: 520, x2: 910, y2: 570, p: { inst: 'marimba', degree: 2 } });
    this.setMachine(m);
    this.toast('Neue Maschine – baue etwas Eigenes!');
  }

  loadPreset(id) {
    const p = presetById(id);
    if (!p) return;
    this.setMachine(p.build());
    this.dom.dlgPresets.close();
    this.toast(`„${p.name}“ geladen – mit Strg+Z kehrst du zurück.`);
  }

  randomize() {
    const seed = Math.floor(Math.random() * 9000) + 1000;
    const m = generateMachine(seed);
    this.setMachine(m);
    this.toast(`Zufallsmaschine: ${m.name}`);
  }

  async shareLink() {
    let url;
    try {
      url = `${location.origin === 'null' ? location.href.split('#')[0] : location.origin + location.pathname}#m=${await encodeMachine(this.machine)}`;
    } catch (err) {
      this.toast(`Teilen fehlgeschlagen: ${err.message}`);
      return;
    }
    if (await this.copyText(url)) {
      this.toast(`Link kopiert (${url.length} Zeichen) – jeder kann deine Maschine damit öffnen.`);
      return;
    }
    // Clipboard unavailable (e.g. sandboxed frame): show the link so it can be copied by hand.
    this.dom.shareUrl.value = url;
    this.dom.dlgShare.showModal();
    this.dom.shareUrl.select();
  }

  async copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }

  download(bytes, filename, type) {
    const url = URL.createObjectURL(new Blob([bytes], { type }));
    const a = h('a', { href: url, download: filename });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  slug() {
    return (this.machine.name || 'murmelwerk').toLowerCase().replace(/[^a-z0-9äöüß]+/g, '-').replace(/^-+|-+$/g, '') || 'murmelwerk';
  }

  exportJson() {
    this.download(JSON.stringify(this.machine, null, 2), `${this.slug()}.murmelwerk.json`, 'application/json');
    this.toast('Maschine als Datei gespeichert.');
  }

  async importFile(file) {
    try {
      const text = await file.text();
      this.setMachine(deserialize(text));
      this.toast(`„${this.machine.name}“ geladen.`);
    } catch (err) {
      this.toast(`Datei konnte nicht geladen werden: ${err.message}`);
    }
  }

  async exportWav(seconds) {
    const { btnWavGo, wavStatus } = this.dom;
    btnWavGo.disabled = true;
    wavStatus.textContent = `Berechne ${seconds} Sekunden Physik und mische den Klang …`;
    await new Promise((r) => setTimeout(r, 40));
    try {
      const t0 = performance.now();
      const res = await renderMachine(this.machine, seconds);
      this.download(res.wav, `${this.slug()}.wav`, 'audio/wav');
      wavStatus.textContent = `Fertig: ${res.notes} Noten in ${((performance.now() - t0) / 1000).toFixed(1)} s gerendert (${(res.wav.length / 1048576).toFixed(1)} MB).`;
    } catch (err) {
      wavStatus.textContent = `Fehler beim Rendern: ${err.message}`;
    } finally {
      btnWavGo.disabled = false;
    }
  }

  // ================================================================ UI construction & binding

  buildToolbar() {
    const root = this.dom.toolbar;
    let group = null;
    for (const t of TOOLS) {
      if (t.group !== group) {
        group = t.group;
        root.append(h('div', { class: 'tool-group' }, group));
      }
      root.append(h('button', {
        type: 'button', class: 'tool', 'data-tool': t.id, title: `${t.label} (${t.key.toUpperCase()}) – ${t.hint}`,
        'aria-label': t.label, onClick: () => this.setTool(t.id),
      }, h('span', { class: 'ico', innerHTML: t.icon }), h('span', { class: 'lbl' }, t.label), h('kbd', {}, t.key.toUpperCase())));
    }
  }

  buildTopbarOptions() {
    const { selScale, selRoot, selWavLen } = this.dom;
    selScale.replaceChildren(...SCALE_IDS.map((id) => h('option', { value: id }, SCALES[id].name)));
    selRoot.replaceChildren(...NOTE_NAMES.map((n, i) => h('option', { value: i }, n)));
    selWavLen.replaceChildren(...[15, 30, 60, 120].map((s) => h('option', { value: s }, `${s} Sekunden`)));
    selWavLen.value = '30';
  }

  syncTopbar() {
    const s = this.machine.settings;
    const d = this.dom;
    if (document.activeElement !== d.inBpm) d.inBpm.value = s.bpm;
    d.selScale.value = s.scale;
    d.selRoot.value = String(s.root);
    d.rangeVolume.value = s.volume;
    if (document.activeElement !== d.machineName) d.machineName.value = this.machine.name;
  }

  bindUi() {
    const d = this.dom;
    const edit = (fn) => {
      this.checkpoint();
      fn(this.machine.settings);
      this.changed({ refreshPanel: this.panels.tab === 'machine' });
    };
    // Mouse users should not keep keyboard focus on a button, otherwise Space would re-trigger it.
    document.addEventListener('click', (e) => {
      const btn = e.target.closest?.('button');
      if (btn && e.detail > 0 && !btn.closest('dialog')) btn.blur();
    });
    d.btnPlay.addEventListener('click', () => this.toggle());
    d.btnReset.addEventListener('click', () => this.reset());
    d.btnMute.addEventListener('click', () => {
      this.muted = !this.muted;
      this.updateTransport();
    });
    d.selSpeed.addEventListener('change', () => this.setSpeed(Number(d.selSpeed.value)));
    d.inBpm.addEventListener('input', () => {
      const v = Number(d.inBpm.value);
      if (Number.isFinite(v) && v >= 40 && v <= 240) edit((s) => { s.bpm = Math.round(v); });
    });
    d.inBpm.addEventListener('change', () => {
      this.endGesture();
      this.syncTopbar();
    });
    d.selScale.addEventListener('change', () => {
      edit((s) => { s.scale = d.selScale.value; });
      this.endGesture();
    });
    d.selRoot.addEventListener('change', () => {
      edit((s) => { s.root = Number(d.selRoot.value); });
      this.endGesture();
    });
    d.rangeVolume.addEventListener('input', () => edit((s) => { s.volume = Number(d.rangeVolume.value); }));
    d.rangeVolume.addEventListener('change', () => this.endGesture());
    d.machineName.addEventListener('input', () => {
      this.checkpoint();
      this.machine.name = d.machineName.value.slice(0, 60);
      this.scheduleAutosave();
    });
    d.machineName.addEventListener('change', () => this.endGesture());

    d.btnUndo.addEventListener('click', () => this.undo());
    d.btnRedo.addEventListener('click', () => this.redo());
    d.btnRandom.addEventListener('click', () => this.randomize());
    d.btnShare.addEventListener('click', () => this.shareLink());
    d.btnHelp.addEventListener('click', () => this.openHelp());
    d.btnPanel.addEventListener('click', () => document.body.classList.toggle('panel-open'));
    d.btnZoomIn.addEventListener('click', () => this.zoomBy(1.25));
    d.btnZoomOut.addEventListener('click', () => this.zoomBy(0.8));
    d.btnFit.addEventListener('click', () => this.fitView());

    d.btnPresets.addEventListener('click', () => this.openPresets());
    d.btnStart.addEventListener('click', () => this.play());
    d.btnStartBrowse.addEventListener('click', () => {
      this.dismissStart();
      this.openPresets();
    });

    // file menu
    d.btnFile.addEventListener('click', (e) => {
      e.stopPropagation();
      d.menuFile.hidden = !d.menuFile.hidden;
    });
    document.addEventListener('click', () => { d.menuFile.hidden = true; });
    d.menuFile.addEventListener('click', (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (!act) return;
      d.menuFile.hidden = true;
      if (act === 'new') this.newMachine();
      else if (act === 'save') this.exportJson();
      else if (act === 'load') d.fileInput.click();
      else if (act === 'wav') this.openWav();
      else if (act === 'share') this.shareLink();
    });
    d.fileInput.addEventListener('change', () => {
      const f = d.fileInput.files?.[0];
      if (f) this.importFile(f);
      d.fileInput.value = '';
    });
    d.stage.addEventListener('dragover', (e) => e.preventDefault());
    d.stage.addEventListener('drop', (e) => {
      e.preventDefault();
      const f = e.dataTransfer?.files?.[0];
      if (f) this.importFile(f);
    });

    // dialogs
    for (const dlg of [d.dlgHelp, d.dlgPresets, d.dlgWav, d.dlgShare]) {
      dlg.addEventListener('click', (e) => {
        if (e.target === dlg) dlg.close();
      });
      dlg.querySelector('[data-close]')?.addEventListener('click', () => dlg.close());
    }
    d.btnWavGo.addEventListener('click', () => this.exportWav(Number(d.selWavLen.value)));
    d.btnShareCopy.addEventListener('click', async () => {
      d.shareUrl.select();
      this.toast((await this.copyText(d.shareUrl.value)) ? 'Link kopiert.' : 'Markiert – bitte mit Strg+C kopieren.');
    });

    window.addEventListener('hashchange', async () => {
      if (!location.hash.startsWith('#m=')) return;
      try {
        this.setMachine(await decodeMachine(location.hash.slice(3)));
        history.replaceState(null, '', location.pathname + location.search);
      } catch (err) {
        this.toast(`Der Link konnte nicht geladen werden: ${err.message}`);
      }
    });
  }

  openHelp() {
    if (!this.dom.dlgHelp.open) this.dom.dlgHelp.showModal();
  }

  openWav() {
    this.dom.wavStatus.textContent = 'Die Maschine wird von Anfang an simuliert – exakt so, wie sie nach „Zurücksetzen“ klingt.';
    this.dom.dlgWav.showModal();
  }

  openPresets() {
    const grid = this.dom.presetGrid;
    if (!grid.childElementCount) {
      for (const p of PRESETS) {
        const canvas = h('canvas', { width: 320, height: 200, 'aria-hidden': 'true' });
        grid.append(h('button', { type: 'button', class: 'preset-card', onClick: () => this.loadPreset(p.id) },
          canvas,
          h('strong', {}, p.name),
          h('span', {}, p.description),
        ));
        renderThumbnail(canvas, p.build());
      }
      grid.append(h('button', { type: 'button', class: 'preset-card dice', onClick: () => { this.dom.dlgPresets.close(); this.randomize(); } },
        h('div', { class: 'dice-art', 'aria-hidden': 'true' }, '🎲'),
        h('strong', {}, 'Zufallsmaschine'),
        h('span', {}, 'Würfelt eine komplett neue, garantiert klingende Maschine – Kaskade, Regenharfe oder Planetensystem.'),
      ));
    }
    if (!this.dom.dlgPresets.open) this.dom.dlgPresets.showModal();
  }
}

export { clamp };
