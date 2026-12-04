// Pan/zoom camera. `cx, cy` is the world point shown at the centre of the viewport.

import { clamp } from '../util/math.js';

export const MIN_SCALE = 0.15;
export const MAX_SCALE = 4;

export class Camera {
  constructor() {
    this.cx = 800;
    this.cy = 500;
    this.scale = 0.6;
    this.w = 800;
    this.h = 600;
  }

  resize(w, h) {
    this.w = w;
    this.h = h;
  }

  toScreen(wx, wy) {
    return { x: (wx - this.cx) * this.scale + this.w / 2, y: (wy - this.cy) * this.scale + this.h / 2 };
  }

  toWorld(sx, sy) {
    return { x: (sx - this.w / 2) / this.scale + this.cx, y: (sy - this.h / 2) / this.scale + this.cy };
  }

  zoomAt(sx, sy, factor) {
    const before = this.toWorld(sx, sy);
    this.scale = clamp(this.scale * factor, MIN_SCALE, MAX_SCALE);
    const after = this.toWorld(sx, sy);
    this.cx += before.x - after.x;
    this.cy += before.y - after.y;
  }

  panBy(dxScreen, dyScreen) {
    this.cx -= dxScreen / this.scale;
    this.cy -= dyScreen / this.scale;
  }

  fit(rect, pad = 36) {
    const rw = Math.max(1, rect.maxx - rect.minx);
    const rh = Math.max(1, rect.maxy - rect.miny);
    this.scale = clamp(Math.min((this.w - pad * 2) / rw, (this.h - pad * 2) / rh), MIN_SCALE, MAX_SCALE);
    this.cx = (rect.minx + rect.maxx) / 2;
    this.cy = (rect.miny + rect.maxy) / 2;
  }

  /** Applies the world transform to a 2D context (device pixels). */
  apply(ctx, dpr) {
    const s = this.scale * dpr;
    ctx.setTransform(s, 0, 0, s, (this.w / 2 - this.cx * this.scale) * dpr, (this.h / 2 - this.cy * this.scale) * dpr);
  }
}
