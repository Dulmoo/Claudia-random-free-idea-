// Right-hand panel: inspector for the selected element and the global machine settings.
// The controls are generated from the parameter schema in machine/elements.js.

import { ELEMENTS } from '../machine/elements.js';
import { SETTING_SPECS } from '../machine/model.js';
import { SCALES, SCALE_IDS, NOTE_NAMES, degreeToMidi, noteName } from '../audio/scales.js';
import { INSTRUMENTS, hueForInstrument } from '../audio/instrumentMeta.js';

export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'textContent' || k === 'innerHTML') el[k] = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

const QUANT_LABELS = { 0: 'Aus (freies Timing)', 1: '1/4-Noten', 2: '1/8-Noten', 3: '1/8-Triolen', 4: '1/16-Noten' };
const BOUNDS_LABELS = {
  void: 'Abgrund – Murmeln fallen heraus',
  walls: 'Wände – geschlossener Kasten',
  loop: 'Kreislauf – unten raus, oben rein',
};

export class Panels {
  constructor(app) {
    this.app = app;
    this.body = app.dom.panelBody;
    this.tab = 'machine';
    this.tabs = { element: app.dom.tabElement, machine: app.dom.tabMachine };
    for (const [name, btn] of Object.entries(this.tabs)) btn.addEventListener('click', () => this.setTab(name));
  }

  setTab(tab) {
    this.tab = tab;
    for (const [name, btn] of Object.entries(this.tabs)) {
      btn.classList.toggle('active', name === tab);
      btn.setAttribute('aria-selected', String(name === tab));
    }
    this.render();
  }

  /** Called when the selection changes: jump to the matching tab. */
  onSelection() {
    this.setTab(this.app.selection.size ? 'element' : 'machine');
  }

  render() {
    this.body.replaceChildren(this.tab === 'element' ? this.elementTab() : this.machineTab());
  }

  // ---------------------------------------------------------------- controls

  rangeField(spec, value, onInput, { format } = {}) {
    const input = h('input', { type: 'range', min: spec.min, max: spec.max, step: spec.step ?? 'any' });
    input.value = value;
    const out = h('output', { class: 'val' });
    const show = (v) => {
      out.textContent = format ? format(Number(v)) : String(Math.round(Number(v) * 1000) / 1000);
    };
    show(value);
    input.addEventListener('input', () => {
      const v = Number(input.value);
      onInput(v);
      show(v);
    });
    input.addEventListener('change', () => this.app.endGesture());
    return { node: h('div', { class: 'field' }, h('label', {}, spec.label, out), input), show, input };
  }

  selectField(label, options, value, onChange) {
    const sel = h('select', {}, options.map((o) => h('option', { value: String(o.value) }, o.label)));
    sel.value = String(value);
    sel.addEventListener('change', () => {
      onChange(sel.value);
      this.app.endGesture();
    });
    return { node: h('div', { class: 'field' }, h('label', {}, label), sel), sel };
  }

  checkField(label, checked, onChange) {
    const input = h('input', { type: 'checkbox' });
    input.checked = checked;
    input.addEventListener('change', () => {
      onChange(input.checked);
      this.app.endGesture();
    });
    return h('label', { class: 'check' }, input, h('span', { class: 'box' }), h('span', {}, label));
  }

  // ---------------------------------------------------------------- element tab

  elementTab() {
    const app = this.app;
    const els = app.machine.elements.filter((e) => app.selection.has(e.id));
    const root = h('div', { class: 'panel-section' });
    if (els.length === 0) {
      root.append(
        h('p', { class: 'empty' }, 'Wähle ein Bauteil auf der Leinwand aus, um seine Eigenschaften zu bearbeiten.'),
        h('p', { class: 'empty small' }, 'Tipp: Mit dem Rahmen-Werkzeug (Auswahl) lassen sich mehrere Bauteile gleichzeitig markieren.'),
      );
      return root;
    }
    if (els.length > 1) {
      root.append(
        h('h3', {}, `${els.length} Bauteile ausgewählt`),
        h('p', { class: 'hint' }, 'Gemeinsam verschieben, duplizieren oder löschen.'),
        this.actionRow(),
      );
      return root;
    }
    const el = els[0];
    const def = ELEMENTS[el.type];
    root.append(h('h3', {}, def.label), h('p', { class: 'hint' }, def.hint));
    const degreeRef = { show: null, spec: null };
    const refreshDegree = () => degreeRef.show?.(el.p.degree);
    for (const spec of def.params) {
      const value = el.p[spec.key];
      const set = (v) => {
        app.checkpoint();
        el.p[spec.key] = v;
        app.changed();
      };
      if (spec.type === 'range' || spec.type === 'int') {
        const isDegree = spec.key === 'degree';
        const fmt = isDegree
          ? (v) => `${v} · ${noteName(degreeToMidi(app.machine.settings.scale, app.machine.settings.root, v, el.p.octave ?? 0))}`
          : spec.type === 'int'
            ? (v) => String(Math.round(v))
            : undefined;
        const f = this.rangeField(spec, value, (v) => {
          set(spec.type === 'int' ? Math.round(v) : v);
          if (spec.key === 'octave') refreshDegree();
        }, { format: fmt });
        if (isDegree) degreeRef.show = f.show;
        root.append(f.node);
      } else if (spec.type === 'hue') {
        const f = this.rangeField({ ...spec, min: 0, max: 360, step: 1 }, value, set);
        f.input.classList.add('hue');
        root.append(f.node);
      } else if (spec.type === 'select') {
        root.append(this.selectField(spec.label, spec.options, value, (v) => set(v)).node);
      } else if (spec.type === 'bool') {
        root.append(this.checkField(spec.label, value, set));
      } else if (spec.type === 'inst') {
        const groups = ['Melodie', 'Schlagzeug'].map((g) =>
          h('optgroup', { label: g }, INSTRUMENTS.filter((i) => i.group === g).map((i) => h('option', { value: i.id }, i.label))),
        );
        const sel = h('select', {}, groups, h('option', { value: 'none' }, 'Stumm'));
        sel.value = value;
        sel.addEventListener('change', () => {
          set(sel.value);
          app.endGesture();
          app.previewElement(el);
          this.render();
        });
        const play = h('button', { class: 'icon-btn', type: 'button', title: 'Vorhören', 'aria-label': 'Vorhören', onClick: () => app.previewElement(el) }, '▶');
        root.append(h('div', { class: 'field' }, h('label', {}, spec.label), h('div', { class: 'row' }, sel, play)));
      }
    }
    root.append(this.actionRow());
    return root;
  }

  actionRow() {
    const app = this.app;
    return h('div', { class: 'btn-row' },
      h('button', { type: 'button', class: 'btn', onClick: () => app.duplicateSelection() }, 'Duplizieren'),
      h('button', { type: 'button', class: 'btn danger', onClick: () => app.deleteSelection() }, 'Löschen'),
    );
  }

  // ---------------------------------------------------------------- machine tab

  machineTab() {
    const app = this.app;
    const s = app.machine.settings;
    const root = h('div', { class: 'panel-section' });
    const set = (key, v) => {
      app.checkpoint();
      s[key] = v;
      app.changed();
    };
    const range = (key, label, spec, format) => this.rangeField({ ...spec, label }, s[key], (v) => set(key, v), { format }).node;

    const nameInput = h('input', { type: 'text', maxlength: 60, class: 'text' });
    nameInput.value = app.machine.name;
    nameInput.addEventListener('input', () => {
      app.checkpoint();
      app.machine.name = nameInput.value;
      app.changed({ quiet: true });
    });
    nameInput.addEventListener('change', () => app.endGesture());

    root.append(
      h('h3', {}, 'Maschine'),
      h('div', { class: 'field' }, h('label', {}, 'Name'), nameInput),
      h('h4', {}, 'Musik'),
      range('bpm', 'Tempo (BPM)', SETTING_SPECS.bpm, (v) => `${Math.round(v)}`),
      this.selectField('Tonleiter', SCALE_IDS.map((id) => ({ value: id, label: SCALES[id].name })), s.scale, (v) => set('scale', v)).node,
      this.selectField('Grundton', NOTE_NAMES.map((n, i) => ({ value: i, label: n })), s.root, (v) => set('root', Number(v))).node,
      this.selectField('Quantisierung', SETTING_SPECS.quant.options.map((q) => ({ value: q, label: QUANT_LABELS[q] })), s.quant, (v) => set('quant', Number(v))).node,
      h('h4', {}, 'Klang'),
      range('volume', 'Lautstärke', SETTING_SPECS.volume, (v) => `${Math.round(v * 100)} %`),
      range('reverb', 'Hall', SETTING_SPECS.reverb, (v) => `${Math.round(v * 100)} %`),
      range('delay', 'Echo', SETTING_SPECS.delay, (v) => `${Math.round(v * 100)} %`),
      h('h4', {}, 'Physik'),
      range('gravity', 'Schwerkraft', SETTING_SPECS.gravity, (v) => `${Math.round(v)}`),
      this.selectField('Rand der Welt', SETTING_SPECS.bounds.options.map((b) => ({ value: b, label: BOUNDS_LABELS[b] })), s.bounds, (v) => set('bounds', v)).node,
      range('maxMarbles', 'Max. Murmeln', SETTING_SPECS.maxMarbles, (v) => `${Math.round(v)}`),
      this.checkField('Murmeln stoßen sich gegenseitig', s.marbleCollisions, (v) => set('marbleCollisions', v)),
      h('h4', {}, 'Ansicht'),
      this.checkField('Leuchtspuren', app.prefs.trails, (v) => app.setPref('trails', v)),
      this.checkField('Notennamen einblenden', app.prefs.labels, (v) => app.setPref('labels', v)),
      this.checkField('Raster anzeigen', app.prefs.grid, (v) => app.setPref('grid', v)),
      h('div', { class: 'btn-row' },
        h('button', { type: 'button', class: 'btn', onClick: () => app.clearMarbles() }, 'Murmeln entfernen'),
        h('button', { type: 'button', class: 'btn danger', onClick: () => app.newMachine() }, 'Neue Maschine'),
      ),
    );
    return root;
  }
}

export { hueForInstrument };
