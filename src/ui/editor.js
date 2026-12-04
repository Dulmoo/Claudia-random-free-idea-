// Pointer & keyboard interaction on the canvas: tools, selection, dragging, handles, pan/zoom.

import { ELEMENTS, hasSecondPoint } from '../machine/elements.js';
import { addElement, removeElement, WORLD } from '../machine/model.js';
import { clamp } from '../util/math.js';
import { toolById, toolByKey } from './tools.js';

const SNAP = 10;
const MIN_SEGMENT = 14;

const snap = (v, e) => (e && e.altKey ? Math.round(v) : Math.round(v / SNAP) * SNAP);

export class Editor {
  constructor(app, canvas) {
    this.app = app;
    this.canvas = canvas;
    this.pointers = new Map();
    this.gesture = null;
    this.hoverId = null;
    this.ghost = null;
    this.rubber = null;
    this.activeHandle = null;
    this.clipboard = null;
    this.lastMouse = { x: 0, y: 0 };

    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', (e) => this.onDown(e));
    canvas.addEventListener('pointermove', (e) => this.onMove(e));
    canvas.addEventListener('pointerup', (e) => this.onUp(e));
    canvas.addEventListener('pointercancel', (e) => this.onUp(e));
    canvas.addEventListener('pointerleave', () => {
      if (!this.gesture) this.setHover(null);
    });
    canvas.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => this.onKey(e));
  }

  // ---------------------------------------------------------------- coordinates & picking

  rel(e) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  world(e) {
    const p = this.rel(e);
    return this.app.camera.toWorld(p.x, p.y);
  }

  pick(wx, wy) {
    const tol = 6 / this.app.camera.scale;
    const els = this.app.machine.elements;
    for (let i = els.length - 1; i >= 0; i--) {
      if (ELEMENTS[els[i].type].hitTest(els[i], wx, wy, tol)) return els[i];
    }
    return null;
  }

  selectedElement() {
    const app = this.app;
    if (app.selection.size !== 1) return null;
    return app.machine.elements.find((e) => app.selection.has(e.id)) ?? null;
  }

  handlesFor(el) {
    return el ? ELEMENTS[el.type].handles(el) : [];
  }

  pickHandle(wx, wy) {
    const el = this.selectedElement();
    if (!el) return null;
    const tol = 12 / this.app.camera.scale;
    for (const h of this.handlesFor(el)) if (Math.hypot(h.x - wx, h.y - wy) < tol) return { el, handle: h };
    return null;
  }

  /** Handles for the renderer (single selection only). */
  visibleHandles() {
    const el = this.selectedElement();
    if (!el) return [];
    return this.handlesFor(el).map((h) => ({ x: h.x, y: h.y, active: this.activeHandle === h.id }));
  }

  setHover(id) {
    this.hoverId = id;
  }

  updateCursor(wx, wy) {
    const tool = this.app.tool;
    let cursor = 'default';
    if (this.gesture?.type === 'pan' || this.gesture?.type === 'pinch') cursor = 'grabbing';
    else if (tool === 'select') cursor = this.pickHandle(wx, wy) ? 'pointer' : this.pick(wx, wy) ? 'move' : 'default';
    else if (tool === 'erase') cursor = 'not-allowed';
    else cursor = 'crosshair';
    this.canvas.style.cursor = cursor;
  }

  // ---------------------------------------------------------------- pointer events

  onDown(e) {
    const app = this.app;
    this.canvas.setPointerCapture?.(e.pointerId);
    const rel = this.rel(e);
    this.pointers.set(e.pointerId, { x: rel.x, y: rel.y });
    app.dismissStart?.();

    if (this.pointers.size === 2) {
      this.cancelGesture();
      const [a, b] = [...this.pointers.values()];
      this.gesture = { type: 'pinch', dist: Math.hypot(a.x - b.x, a.y - b.y), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
      return;
    }
    if (this.pointers.size > 2) return;

    const w = this.world(e);
    const panButton = e.button === 1 || e.button === 2;
    if (panButton) {
      this.gesture = { type: 'pan', last: rel };
      e.preventDefault();
      return;
    }
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    const tool = app.tool;
    if (tool === 'select') return this.downSelect(e, w, rel);
    if (tool === 'marble') {
      app.dropMarble(w.x, w.y);
      this.gesture = { type: 'marble', last: performance.now(), pos: w };
      return;
    }
    if (tool === 'erase') {
      this.gesture = { type: 'erase' };
      this.eraseAt(w);
      return;
    }
    const def = toolById(tool);
    if (!def?.type) return;
    const shape = ELEMENTS[def.type].shape;
    if (shape === 'point') {
      app.checkpoint();
      const el = addElement(app.machine, def.type, { x: clamp(snap(w.x, e), 0, WORLD.width), y: clamp(snap(w.y, e), 0, WORLD.height), p: def.preset });
      app.setSelection([el.id], { silent: true });
      app.changed();
      this.gesture = { type: 'move', start: w, origins: this.captureOrigins([el]), moved: true, placing: true };
    } else {
      this.gesture = { type: 'create', def, start: { x: snap(w.x, e), y: snap(w.y, e) }, end: null };
    }
  }

  downSelect(e, w, rel) {
    const app = this.app;
    const hit = this.pickHandle(w.x, w.y);
    if (hit) {
      this.activeHandle = hit.handle.id;
      this.gesture = { type: 'handle', el: hit.el, id: hit.handle.id, moved: false };
      return;
    }
    const el = this.pick(w.x, w.y);
    if (el) {
      if (e.shiftKey) {
        const next = new Set(app.selection);
        if (next.has(el.id)) next.delete(el.id);
        else next.add(el.id);
        app.setSelection([...next]);
        this.gesture = null;
        return;
      }
      if (!app.selection.has(el.id)) app.setSelection([el.id]);
      const els = app.machine.elements.filter((x) => app.selection.has(x.id));
      this.gesture = { type: 'move', start: w, origins: this.captureOrigins(els), moved: false };
      return;
    }
    if (!e.shiftKey && app.selection.size) app.setSelection([]);
    this.gesture = { type: 'rubber', start: w, additive: e.shiftKey, base: new Set(app.selection) };
  }

  captureOrigins(els) {
    return els.map((el) => ({ el, x: el.x, y: el.y, x2: el.x2, y2: el.y2 }));
  }

  onMove(e) {
    const app = this.app;
    const rel = this.rel(e);
    this.lastMouse = rel;
    if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, { x: rel.x, y: rel.y });
    const w = app.camera.toWorld(rel.x, rel.y);
    app.setCoords?.(w);
    const g = this.gesture;
    if (!g) {
      this.setHover(app.tool === 'select' ? this.pick(w.x, w.y)?.id ?? null : null);
      this.updateCursor(w.x, w.y);
      return;
    }
    switch (g.type) {
      case 'pan':
        app.camera.panBy(rel.x - g.last.x, rel.y - g.last.y);
        g.last = rel;
        break;
      case 'pinch': {
        if (this.pointers.size < 2) break;
        const [a, b] = [...this.pointers.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        app.camera.panBy(mid.x - g.mid.x, mid.y - g.mid.y);
        if (g.dist > 0) app.camera.zoomAt(mid.x, mid.y, dist / g.dist);
        g.dist = dist;
        g.mid = mid;
        break;
      }
      case 'move': this.dragMove(e, w, g); break;
      case 'handle': this.dragHandle(e, w, g); break;
      case 'create': this.dragCreate(e, w, g); break;
      case 'rubber': this.dragRubber(w, g); break;
      case 'erase': this.eraseAt(w); break;
      case 'marble': {
        g.pos = w;
        break;
      }
      default: break;
    }
  }

  onUp(e) {
    const app = this.app;
    this.pointers.delete(e.pointerId);
    const g = this.gesture;
    if (!g) return;
    if (g.type === 'pinch') {
      if (this.pointers.size < 2) this.gesture = null;
      return;
    }
    if (g.type === 'create') this.finishCreate(e, g);
    this.gesture = null;
    this.ghost = null;
    this.rubber = null;
    this.activeHandle = null;
    app.endGesture();
    if (g.type === 'move' && g.placing) app.panels.onSelection();
    const w = this.world(e);
    this.updateCursor(w.x, w.y);
  }

  cancelGesture() {
    this.gesture = null;
    this.ghost = null;
    this.rubber = null;
    this.activeHandle = null;
    this.app.endGesture();
  }

  /** Called every frame: continuous marble dropping while the button is held. */
  tick(now) {
    const g = this.gesture;
    if (g?.type === 'marble' && now - g.last > 90) {
      g.last = now;
      this.app.dropMarble(g.pos.x + (Math.random() - 0.5) * 8, g.pos.y);
    }
  }

  // ---------------------------------------------------------------- gestures

  dragMove(e, w, g) {
    const app = this.app;
    const dx = w.x - g.start.x;
    const dy = w.y - g.start.y;
    if (!g.moved && Math.hypot(dx, dy) * app.camera.scale < 3) return;
    if (!g.moved) {
      app.checkpoint();
      g.moved = true;
    }
    const first = g.origins[0];
    const ax = snap(first.x + dx, e) - first.x;
    const ay = snap(first.y + dy, e) - first.y;
    for (const o of g.origins) {
      const el = o.el;
      el.x = clamp(o.x + ax, -100, WORLD.width + 100);
      el.y = clamp(o.y + ay, -100, WORLD.height + 100);
      if (hasSecondPoint(el.type)) {
        el.x2 = clamp(o.x2 + ax, -100, WORLD.width + 100);
        el.y2 = clamp(o.y2 + ay, -100, WORLD.height + 100);
      }
    }
    app.changed({ quiet: true });
  }

  dragHandle(e, w, g) {
    const app = this.app;
    if (!g.moved) {
      app.checkpoint();
      g.moved = true;
    }
    const isPoint = g.id === 'a' || g.id === 'b';
    const handle = this.handlesFor(g.el).find((h) => h.id === g.id);
    if (!handle) return;
    let x = isPoint ? snap(w.x, e) : w.x;
    let y = isPoint ? snap(w.y, e) : w.y;
    if (isPoint && e.shiftKey && hasSecondPoint(g.el.type)) {
      const anchor = g.id === 'a' ? { x: g.el.x2, y: g.el.y2 } : { x: g.el.x, y: g.el.y };
      ({ x, y } = this.constrainAngle(anchor, { x, y }));
    }
    handle.set(g.el, clamp(x, -100, WORLD.width + 100), clamp(y, -100, WORLD.height + 100));
    app.changed({ quiet: true });
  }

  dragCreate(e, w, g) {
    let end = { x: snap(w.x, e), y: snap(w.y, e) };
    if (e.shiftKey) end = this.constrainAngle(g.start, end);
    g.end = end;
    if (Math.hypot(end.x - g.start.x, end.y - g.start.y) < 4) {
      this.ghost = null;
      return;
    }
    this.ghost = this.makeElement(g.def, g.start, end);
  }

  finishCreate(e, g) {
    const app = this.app;
    const end = g.end && Math.hypot(g.end.x - g.start.x, g.end.y - g.start.y) >= MIN_SEGMENT ? g.end : null;
    app.checkpoint();
    const el = addElement(app.machine, g.def.type, { x: g.start.x, y: g.start.y, x2: end?.x, y2: end?.y, p: g.def.preset });
    app.setSelection([el.id], { silent: true });
    app.changed();
    app.panels.onSelection();
  }

  makeElement(def, a, b) {
    const el = { id: -1, type: def.type, x: a.x, y: a.y, x2: b.x, y2: b.y, p: {} };
    for (const spec of ELEMENTS[def.type].params) el.p[spec.key] = spec.default;
    Object.assign(el.p, def.preset ?? {});
    return el;
  }

  constrainAngle(a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    const step = Math.PI / 12;
    const ang = Math.round(Math.atan2(dy, dx) / step) * step;
    return { x: Math.round((a.x + Math.cos(ang) * len) / SNAP) * SNAP, y: Math.round((a.y + Math.sin(ang) * len) / SNAP) * SNAP };
  }

  dragRubber(w, g) {
    const r = {
      minx: Math.min(g.start.x, w.x),
      miny: Math.min(g.start.y, w.y),
      maxx: Math.max(g.start.x, w.x),
      maxy: Math.max(g.start.y, w.y),
    };
    this.rubber = r;
    const ids = new Set(g.additive ? g.base : []);
    for (const el of this.app.machine.elements) {
      const b = ELEMENTS[el.type].bounds(el);
      if (b.maxx >= r.minx && b.minx <= r.maxx && b.maxy >= r.miny && b.miny <= r.maxy) ids.add(el.id);
    }
    this.app.setSelection([...ids], { silent: true });
  }

  eraseAt(w) {
    const el = this.pick(w.x, w.y);
    if (!el) return;
    const app = this.app;
    app.checkpoint();
    removeElement(app.machine, el.id);
    app.selection.delete(el.id);
    app.changed();
    app.panels.onSelection();
  }

  onWheel(e) {
    e.preventDefault();
    const rel = this.rel(e);
    const k = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : e.deltaMode === 1 ? 0.05 : 0.0016));
    this.app.camera.zoomAt(rel.x, rel.y, k);
  }

  // ---------------------------------------------------------------- keyboard

  onKey(e) {
    const app = this.app;
    const target = e.target;
    const typing = target && (target.tagName === 'INPUT' && !['range', 'checkbox'].includes(target.type) ? true : target.tagName === 'TEXTAREA' || target.isContentEditable);
    if (typing) return;
    if (document.querySelector('dialog[open]') && e.key !== 'Escape') return;
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();

    if (e.code === 'Space') {
      if (target.tagName === 'BUTTON' || target.tagName === 'SELECT') return;
      e.preventDefault();
      app.toggle();
      return;
    }
    if (mod && key === 'z') {
      e.preventDefault();
      if (e.shiftKey) app.redo();
      else app.undo();
      return;
    }
    if (mod && key === 'y') {
      e.preventDefault();
      app.redo();
      return;
    }
    if (mod && key === 'd') {
      e.preventDefault();
      app.duplicateSelection();
      return;
    }
    if (mod && key === 'a') {
      e.preventDefault();
      app.setSelection(app.machine.elements.map((x) => x.id));
      return;
    }
    if (mod && key === 'c') {
      this.clipboard = app.copySelection();
      return;
    }
    if (mod && key === 'v') {
      if (this.clipboard) app.paste(this.clipboard);
      return;
    }
    if (mod) return;

    if (key === 'delete' || key === 'backspace') {
      e.preventDefault();
      app.deleteSelection();
      return;
    }
    if (key === 'escape') {
      this.cancelGesture();
      app.setSelection([]);
      app.setTool('select');
      return;
    }
    if (key.startsWith('arrow') && app.selection.size) {
      e.preventDefault();
      const step = e.altKey ? 1 : e.shiftKey ? 50 : 10;
      const dx = key === 'arrowleft' ? -step : key === 'arrowright' ? step : 0;
      const dy = key === 'arrowup' ? -step : key === 'arrowdown' ? step : 0;
      app.nudgeSelection(dx, dy);
      return;
    }
    if (key === 'r') {
      app.reset();
      return;
    }
    if (key === '0' || key === 'home') {
      app.fitView();
      return;
    }
    if (key === '+' || key === '=') {
      app.zoomBy(1.25);
      return;
    }
    if (key === '-' || key === '_') {
      app.zoomBy(0.8);
      return;
    }
    if (key === '?' || key === 'f1') {
      e.preventDefault();
      app.openHelp();
      return;
    }
    const tool = toolByKey(key);
    if (tool) app.setTool(tool.id);
  }
}
