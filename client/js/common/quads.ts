import { Container, Sprite, Texture } from '/vendor/pixi.mjs';

interface Quad {
  sprite: Sprite;
  x: number;
  y: number;
  w: number;
  h: number;
  color: number;
  alpha: number;
  angle: number;
}

/**
 * Rectangles that are new in every frame (health bars, shots, puffs): one white pixel each,
 * stretched and tinted, from a pool that only grows. They go into the same draw call as the sprites
 * around them, and no geometry is built for them. `begin()`, `rect()` …, `end()`: true if anything looks different.
 */
export class Quads extends Container {
  quads: Quad[] = [];
  used = 0;
  shown = 0;
  changed = false;

  begin() {
    this.used = 0;
    this.changed = false;
  }

  /** `angle`: turned around (x, y) */
  rect(x: number, y: number, w: number, h: number, color: number, alpha = 1, angle = 0) {
    let q = this.quads[this.used++];
    if (!q) {
      const sprite = new Sprite(Texture.WHITE);
      q = { sprite, x: 0, y: 0, w: 1, h: 1, color: 0xffffff, alpha: 1, angle: 0 };
      this.quads.push(q);
      this.addChild(sprite);
      this.changed = true;
    }
    const s = q.sprite;
    if (q.x !== x || q.y !== y) {
      s.position.set((q.x = x), (q.y = y));
      this.changed = true;
    }
    if (q.w !== w || q.h !== h) {
      s.scale.set((q.w = w), (q.h = h));
      this.changed = true;
    }
    if (q.angle !== angle) {
      s.rotation = q.angle = angle;
      this.changed = true;
    }
    if (q.color !== color) {
      s.tint = q.color = color;
      this.changed = true;
    }
    if (q.alpha !== alpha) {
      s.alpha = q.alpha = alpha;
      this.changed = true;
    }
  }

  /** a straight line, `th` thick */
  line(x0: number, y0: number, x1: number, y1: number, th: number, color: number) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    if (!len) return;
    const k = th / 2 / len;
    this.rect(x0 + dy * k, y0 - dx * k, len, th, color, 1, Math.atan2(dy, dx));
  }

  end(): boolean {
    // the rest of the last frame has no size: hiding it would make Pixi sort out its batches again
    for (let i = this.used; i < this.shown; i++) {
      const q = this.quads[i];
      q.sprite.scale.set((q.w = 0), (q.h = 0));
      this.changed = true;
    }
    this.shown = this.used;
    return this.changed;
  }
}
