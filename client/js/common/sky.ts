/**
 * ☁️ An animated pixel sky for 2D games (Canvas 2D): a banded gradient, the sun or the moon,
 * twinkling stars, clouds in two layers that drift with the wind (the far ones slower), and now
 * and then a flock of birds crossing. Everything is seeded, so a sky looks the same on every
 * screen; the gradient and the sun are painted once, a frame costs a drawImage and a few rects.
 *
 *   const sky = new Sky2D({ w: 640, h: 360, colors: ['#4a8cff', '#bdeef0'], body: 'sun' });
 *   sky.wind = 6;            // clouds drift to the right (−10 … 10, any number works)
 *   sky.draw(ctx, dt);       // every frame, first: it covers w × h
 *
 * Sizes are in the units of the context's transform (a game field scaled up keeps its own units);
 * `snap` is the pixel grid the drifting things stay on (1 / scale for a scaled canvas: smooth
 * steps that are still whole canvas pixels).
 */
import { rng } from '/shared/rng.js';

export interface SkyOptions {
  w: number;
  h: number;
  /** top and bottom colour of the gradient ('#rrggbb') */
  colors: [string, string];
  /** gradient bands (pixel look) */
  bands?: number;
  /** what shines: the sun, a crescent moon or nothing */
  body?: 'sun' | 'moon' | null;
  /** where it shines (default: top right) */
  bodyAt?: [number, number];
  bodyColor?: string;
  /** stars that twinkle (count; for night skies) */
  stars?: number;
  /** clouds in the near and far layer together */
  clouds?: number;
  cloudColor?: string;
  /** clouds stay in this band of the height (0 … 1) */
  cloudBand?: [number, number];
  /** a flock now and then (day skies) */
  birds?: boolean;
  /** drift speed per point of wind (units per second); clouds also drift a little without wind */
  drift?: number;
  snap?: number;
  seed?: number;
}

interface Cloud {
  x: number;
  y: number;
  w: number;
  far: boolean;
}
interface Flock {
  x: number;
  y: number;
  dir: number;
  n: number;
}

function mix(a: string, b: string, f: number): string {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * f)).join(',')})`;
}

/** a filled circle from horizontal lines (crisp pixels) */
function disk(c: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  for (let dy = -Math.floor(r); dy <= r; dy++) {
    const w = Math.floor(Math.sqrt(Math.max(0, r * r - dy * dy)));
    c.fillRect(Math.round(cx) - w, Math.round(cy) + dy, w * 2 + 1, 1);
  }
}

export class Sky2D {
  /** the wind: clouds (and birds) drift with it */
  wind = 0;
  readonly o: Required<Omit<SkyOptions, 'bodyAt'>> & { bodyAt: [number, number] };
  private back: HTMLCanvasElement;
  private clouds: Cloud[] = [];
  private stars: { x: number; y: number; ph: number; big: boolean }[] = [];
  private flock: Flock | null = null;
  private nextFlock: number;
  private t = 0;
  private r: () => number;

  constructor(opts: SkyOptions) {
    const night = opts.body === 'moon';
    this.o = {
      bands: 12,
      body: 'sun',
      bodyColor: night ? '#fff4c8' : '#fffbe0',
      stars: 0,
      clouds: night ? 3 : 7,
      cloudColor: night ? 'rgba(201,191,232,.35)' : 'rgba(255,255,255,.85)',
      cloudBand: [0.08, 0.38],
      birds: !night,
      drift: 3,
      snap: 1,
      seed: 7,
      // options left undefined keep their default
      ...(Object.fromEntries(
        Object.entries(opts).filter(([, v]) => v !== undefined),
      ) as SkyOptions),
      bodyAt: opts.bodyAt ?? [opts.w * 0.86, opts.h * 0.14],
    };
    this.r = rng(this.o.seed);
    this.back = this.paintBack();
    const { w, h, cloudBand } = this.o;
    for (let i = 0; i < this.o.clouds; i++) {
      const far = i % 2 === 1;
      this.clouds.push({
        x: this.r() * w,
        y: h * (cloudBand[0] + this.r() * (cloudBand[1] - cloudBand[0])),
        w: Math.round((far ? 16 : 26) + this.r() * (far ? 14 : 30)),
        far,
      });
    }
    // the far ones behind the near ones
    this.clouds.sort((a, b) => Number(b.far) - Number(a.far));
    for (let i = 0; i < this.o.stars; i++)
      this.stars.push({
        x: Math.floor(this.r() * w),
        y: Math.floor(this.r() * h * 0.6),
        ph: this.r() * Math.PI * 2,
        big: i % 9 === 0,
      });
    this.nextFlock = 6 + this.r() * 10;
  }

  /** the gradient and the sun / moon: painted once */
  private paintBack(): HTMLCanvasElement {
    const { w, h, colors, bands, body, bodyAt, bodyColor } = this.o;
    const c = document.createElement('canvas');
    c.width = Math.ceil(w);
    c.height = Math.ceil(h);
    const g = c.getContext('2d')!;
    for (let i = 0; i < bands; i++) {
      g.fillStyle = mix(colors[0], colors[1], i / (bands - 1));
      g.fillRect(0, Math.floor((i * h) / bands), w, Math.ceil(h / bands) + 1);
    }
    const [bx, by] = bodyAt;
    const r = Math.max(6, Math.round(h * 0.045));
    if (body === 'sun') {
      // a soft glow ring, then the sun
      g.fillStyle = 'rgba(255,255,255,.18)';
      disk(g, bx, by, r + 4);
      g.fillStyle = bodyColor;
      disk(g, bx, by, r);
    } else if (body === 'moon') {
      g.fillStyle = bodyColor;
      disk(g, bx, by, r - 2);
      g.fillStyle = colors[0];
      disk(g, bx + 6, by - 5, r - 4);
    }
    return c;
  }

  private snap(v: number) {
    const s = this.o.snap;
    return Math.round(v / s) * s;
  }

  /** Paints the sky over w × h and moves it on by dt seconds. */
  draw(c: CanvasRenderingContext2D, dt: number) {
    const { w, h, drift, cloudColor } = this.o;
    this.t += dt;
    c.drawImage(this.back, 0, 0, w, h);
    // stars twinkle: each one fades on its own beat
    for (const s of this.stars) {
      const a = 0.45 + 0.55 * Math.sin(this.t * 1.7 + s.ph);
      if (a < 0.15) continue;
      c.globalAlpha = a;
      c.fillStyle = s.big ? '#ffffff' : '#c9bfe8';
      c.fillRect(s.x, s.y, 1, 1);
      if (s.big && a > 0.8) {
        c.fillRect(s.x - 1, s.y, 3, 1);
        c.fillRect(s.x, s.y - 1, 1, 3);
      }
    }
    c.globalAlpha = 1;
    // clouds: a breeze without wind, faster with it; the far layer at half speed; around the edges
    const speed = (Math.abs(this.wind) < 0.5 ? 1.2 : this.wind) * drift;
    c.fillStyle = cloudColor;
    for (const cl of this.clouds) {
      cl.x += speed * (cl.far ? 0.5 : 1) * dt;
      if (cl.x > w + 4) cl.x = -cl.w - 4;
      else if (cl.x < -cl.w - 4) cl.x = w + 4;
      this.cloud(c, this.snap(cl.x), Math.round(cl.y), cl.w, cl.far);
    }
    this.birds(c, dt);
  }

  /**
   * How fast the fastest thing in it moves now (units per second): a sky that only drifts on by a
   * pixel now and then need not be painted in every frame.
   */
  get speed(): number {
    const wind = Math.abs(this.wind);
    const clouds = this.clouds.length ? (wind < 0.5 ? 1.2 : wind) * this.o.drift : 0;
    return Math.max(clouds, this.flock ? 22 + wind * 2 : 0);
  }

  /** a pixel cloud: a flat bottom, two puffs on top */
  private cloud(c: CanvasRenderingContext2D, x: number, y: number, w: number, far: boolean) {
    const k = far ? 0.7 : 1;
    c.globalAlpha = far ? 0.7 : 1;
    c.fillRect(x, y, w, Math.round(5 * k));
    c.fillRect(x + Math.round(w * 0.15), y - Math.round(4 * k), Math.round(w * 0.45), 4 * k);
    c.fillRect(x + Math.round(w * 0.45), y - Math.round(6 * k), Math.round(w * 0.3), 6 * k);
    c.fillRect(x + Math.round(w * 0.3), y - Math.round(7 * k), Math.round(w * 0.2), 3 * k);
    c.globalAlpha = 1;
  }

  private birds(c: CanvasRenderingContext2D, dt: number) {
    if (!this.o.birds) return;
    const { w, h } = this.o;
    if (!this.flock) {
      this.nextFlock -= dt;
      if (this.nextFlock > 0) return;
      // with the wind (from the left without)
      const dir = this.wind < 0 ? -1 : 1;
      this.flock = {
        x: dir > 0 ? -20 : w + 20,
        y: h * (0.12 + this.r() * 0.2),
        dir,
        n: 3 + Math.floor(this.r() * 3),
      };
    }
    const f = this.flock;
    f.x += f.dir * (22 + Math.abs(this.wind) * 2) * dt;
    if (f.x < -40 || f.x > w + 40) {
      this.flock = null;
      this.nextFlock = 14 + this.r() * 20;
      return;
    }
    c.fillStyle = '#2a2838';
    for (let i = 0; i < f.n; i++) {
      // a V behind the leader, every bird flapping on its own beat
      const bx = this.snap(f.x - f.dir * i * 6);
      const by = Math.round(f.y + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 3);
      const up = Math.floor(this.t * 6 + i) % 2 === 0;
      c.fillRect(bx - 2, by + (up ? -1 : 0), 2, 1);
      c.fillRect(bx, by, 1, 1);
      c.fillRect(bx + 1, by + (up ? -1 : 0), 2, 1);
    }
  }
}
