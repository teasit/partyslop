/**
 * The brush of the backdrops: a pixel buffer that joins left and right (whatever is painted over
 * one edge comes in at the other, so every layer tiles without a seam) and that knows how far away
 * its layer is – colours fade towards the haze of the theme by themselves, more so in the mist at
 * the foot of the layer. Parts (land.ts, flora.ts, built.ts, heaven.ts) paint in plain material
 * colours and need not care about either.
 */
import { Raster, hashSeed, rnd, tint, type Color, type Rnd } from '../wimmel/raster.ts';

export { Raster, hashSeed, rnd, tint };
export type { Color, Rnd };

/** `a` → `b` by t (0 … 1). */
export function mix(a: Color, b: Color, t: number): Color {
  const ch = (s: number) => {
    const v = (a >> s) & 255;
    return Math.round(v + (((b >> s) & 255) - v) * t);
  };
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/** A colour out of a gradient of equally spaced stops (t 0 … 1). */
export function ramp(stops: readonly Color[], t: number): Color {
  const f = Math.max(0, Math.min(1, t)) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(f));
  return stops.length === 1 ? stops[0] : mix(stops[i], stops[i + 1], f - i);
}

/** Repeatable noise of a pixel: 0 … 1, the same for the same place. */
export function hash2(x: number, y: number, seed = 0): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export const wrap = (v: number, n: number) => ((v % n) + n) % n;

/** Something small that blinks on top of a layer: a star, a window, a lamp, a neon tube. */
export interface Light {
  x: number;
  y: number;
  w: number;
  h: number;
  color: Color;
  /** seconds from one flash to the next, and where in it this one starts (0 … 1) */
  period: number;
  phase: number;
  /** star: fades in and out · blink: on and off · flicker: mostly on, stutters · flash: lightning */
  kind: 'star' | 'blink' | 'flicker' | 'flash';
}

/** How bright a light is at time t (s): 0, 0.5 or 1. */
export function lightAt(l: Light, t: number): number {
  const f = wrap(t / l.period + l.phase, 1);
  if (l.kind === 'blink') return f < 0.5 ? 1 : 0;
  if (l.kind === 'flash') return f < 0.02 || (f > 0.035 && f < 0.05) ? 1 : 0;
  if (l.kind === 'flicker') return f < 0.04 || (f > 0.08 && f < 0.1) ? 0 : f < 0.14 ? 0.5 : 1;
  return f < 0.35 ? 1 : f < 0.5 || f > 0.85 ? 0.5 : 0;
}

export interface BrushOptions {
  seed: number;
  /** what far things fade to, and how much (0 near … 1 gone) */
  haze?: Color;
  fade?: number;
  /** mist at the foot of the layer: from this y down to that one, up to so much more */
  mist?: [y0: number, y1: number, amount: number];
  frame?: number;
  frames?: number;
}

/** steps of the mist (bands, not a smooth gradient) */
const MIST_STEPS = 9;

export class Brush extends Raster {
  r: Rnd;
  /** height of the field against the 360 px the parts are drawn for: scale landmarks with it */
  k: number;
  frame: number;
  frames: number;
  lights: Light[] = [];
  /** what was painted where each light sits: painted over later, the light is hidden */
  private under: number[] = [];
  private haze: Color;
  private fades: Float32Array;

  constructor(w: number, h: number, o: BrushOptions) {
    super(w, h);
    this.r = rnd(o.seed);
    this.k = h / 360;
    this.frame = o.frame ?? 0;
    this.frames = o.frames ?? 1;
    this.haze = o.haze ?? 0;
    this.fades = new Float32Array(h).fill(o.fade ?? 0);
    if (o.mist) {
      const [y0, y1, amount] = o.mist;
      for (let y = 0; y < h; y++) {
        const f = Math.max(0, Math.min(1, (y - y0) / (y1 - y0)));
        this.fades[y] +=
          (1 - this.fades[y]) * amount * (Math.floor(f * MIST_STEPS + 0.001) / MIST_STEPS);
      }
    }
  }

  /** what this colour looks like at height y of this layer */
  far(c: Color, y: number): Color {
    const f = this.fades[Math.max(0, Math.min(this.h - 1, Math.floor(y)))];
    return f ? mix(c, this.haze, f) : c;
  }

  override px(x: number, y: number, c: Color) {
    y = Math.floor(y);
    if (y < 0 || y >= this.h) return;
    super.px(wrap(Math.floor(x), this.w), y, this.far(c, y));
  }

  /** As `Raster.blend`, but a transparent pixel takes the colour itself, not a darkened one. */
  override blend(x: number, y: number, c: Color, a: number) {
    x = wrap(Math.floor(x), this.w);
    y = Math.floor(y);
    if (y < 0 || y >= this.h || a <= 0) return;
    const i = (y * this.w + x) * 4;
    const d = this.data;
    const f = this.far(c, y);
    const under = d[i + 3] / 255;
    const out = a + under * (1 - a);
    for (let j = 0; j < 3; j++) {
      const v = (f >> (16 - j * 8)) & 255;
      d[i + j] = (v * a + d[i + j] * under * (1 - a)) / out;
    }
    d[i + 3] = out * 255;
  }

  override rect(x: number, y: number, w: number, h: number, c: Color) {
    const [x0, y0] = [Math.floor(x), Math.floor(y)];
    const [x1, y1] = [Math.floor(x + w), Math.floor(y + h)];
    for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) this.px(xx, yy, c);
  }

  override get(x: number, y: number): number {
    return super.get(wrap(Math.floor(x), this.w), Math.floor(y));
  }

  /** The painted alpha (0 … 255) at a pixel. */
  alpha(x: number, y: number): number {
    if (y < 0 || y >= this.h) return 0;
    return this.data[(Math.floor(y) * this.w + wrap(Math.floor(x), this.w)) * 4 + 3];
  }

  /** A blinking light on top of the picture (its colour is not hazed: light carries far). */
  light(x: number, y: number, w: number, h: number, color: Color, o: Partial<Light> = {}) {
    this.under.push(this.get(x, y));
    this.lights.push({
      x: wrap(Math.floor(x), this.w),
      y: Math.floor(y),
      w,
      h,
      color,
      period: o.period ?? 3 + this.r() * 5,
      phase: o.phase ?? this.r(),
      kind: o.kind ?? 'star',
    });
  }

  /** The lights that nothing was painted over. */
  seenLights(): Light[] {
    return this.lights.filter((l, i) => this.get(l.x, l.y) === this.under[i]);
  }

  /** A smooth line that joins at the edges: sines with whole numbers of turns. `[waves, height]` */
  wave(parts: [waves: number, height: number][]): (x: number) => number {
    // waves are given for a 640 px strip
    const ps = parts.map(
      ([n, a]) => [Math.max(1, Math.round((n * this.w) / 640)), a, this.r() * Math.PI * 2] as const,
    );
    return (x) => {
      let y = 0;
      for (const [n, a, p] of ps) y += Math.sin((x / this.w) * Math.PI * 2 * n + p) * a;
      return y;
    };
  }

  /** A jagged line that joins at the edges: −1 … 1, straight between points every `step` px. */
  jag(step: number): (x: number) => number {
    const n = Math.max(2, Math.round(this.w / step));
    const v = Array.from({ length: n }, () => this.r() * 2 - 1);
    return (x) => {
      const f = (wrap(x, this.w) / this.w) * n;
      const i = Math.floor(f);
      return v[i % n] + (v[(i + 1) % n] - v[i % n]) * (f - i);
    };
  }

  /** Places along the strip about `step` px apart (± `loose` of it): fn(x, i, n). */
  along(step: number, fn: (x: number, i: number, n: number) => void, loose = 0.5) {
    const n = Math.max(1, Math.round(this.w / step));
    for (let i = 0; i < n; i++)
      fn(Math.floor(((i + 0.5 + (this.r() - 0.5) * loose) / n) * this.w), i, n);
  }
}
