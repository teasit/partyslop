/**
 * The ground of the battlefield (./scene.ts), one canvas pixel per cell: earth in layers under a
 * grass (sand, snow) top, bedrock, concrete with windows, the things from their pictures –
 * and the fluids on a canvas of their own (in front of the tanks). Both are painted once;
 * `update()` repaints only the columns in which the world changed since then, and `low()` puts
 * the few things that move behind the tanks (lights, crates) on top without a repaint.
 */
import {
  boomOf,
  AIR,
  DIRT,
  FLUID,
  ROCK,
  STONE,
  THING,
  type Theme,
  type World,
} from '/shared/games/tanks.js';
import { loadedThings, shade } from './vehicles.js';

/** the colours of the ground (a part of the scene's palettes) */
export interface GroundColors {
  top: string;
  top2: string;
  body: string;
  body2: string;
  speck: string;
  rock: string;
  stone: string;
  stone2: string;
  /** lit windows (city) */
  lit?: string;
  /** fluid: surface, body, deep */
  fluid?: [string, string, string];
}

/** field px: x, y, width, height */
export type Rect = [number, number, number, number];

/** something small on the ground (Ground.low): painted again when its `look` changes */
export interface Low {
  look: string;
  /** all it paints on */
  at: Rect;
  paint(c: CanvasRenderingContext2D): void;
}

const touch = ([ax, ay, aw, ah]: Rect, [bx, by, bw, bh]: Rect) =>
  ax < bx + bw && bx < ax + aw && ay < by + bh && by < ay + ah;

const SIDES = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

/** hex '#rrggbb' → 0xAABBGGRR for ImageData */
const rgba = (hex: string, a = 255) => {
  const n = parseInt(hex.slice(1, 7), 16);
  return ((a << 24) | ((n & 0xff) << 16) | (n & 0xff00) | ((n >> 16) & 0xff)) >>> 0;
};
export const hash = (x: number, y: number) => {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
};
const shadeHex = (hex: string, f: number) => {
  const m = shade(hex, f).match(/\d+/g)!.map(Number);
  return `#${m.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
};

/** an image as big as the field with its pixels as numbers (rgba()) */
function layer(w: number, h: number) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  return { canvas, ctx, img, px: new Uint32Array(img.data.buffer) };
}

export class Ground {
  /** the ground, and what is painted on it with low() */
  readonly canvas: HTMLCanvasElement;
  /** water / lava (in front of the tanks: a sinking tank goes under); null: a dry map */
  readonly fluid: HTMLCanvasElement | null;
  /** the cells (indices) of the fluids' surface */
  surface: number[] = [];
  /** on the things that can go off */
  lights: { x: number; y: number }[] = [];
  private readonly w: number;
  private readonly h: number;
  private readonly theme: Theme;
  private readonly g: ReturnType<typeof layer>;
  private readonly fl: ReturnType<typeof layer> | null;
  private readonly col;
  /** what the canvases show: the cells, where the things were, whether their pictures were there */
  private readonly shown: Uint8Array;
  private things: string[] = [];
  private pictures = false;
  /** 1: this column has to be painted again */
  private readonly stale: Uint8Array;
  /** what low() painted, and whether the ground was repainted since then */
  private over: Low[] = [];
  private fresh = true;
  /** the surface pixels that shine now */
  private shining: number[] = [];

  constructor(world: World, p: GroundColors) {
    const { w, h } = world;
    this.w = w;
    this.h = h;
    this.theme = world.theme;
    this.g = layer(w, h);
    this.canvas = this.g.canvas;
    this.fl = world.fluid ? layer(w, h) : null;
    this.fluid = this.fl?.canvas ?? null;
    this.shown = new Uint8Array(w * h);
    this.stale = new Uint8Array(w);
    const [fTop, fBody, fDeep] = p.fluid ?? ['#bdf4ff', '#2f9ae0', '#1a5aa8'];
    const lava = world.fluid === 'lava';
    const fa = lava ? 255 : 215;
    this.col = {
      top: rgba(p.top),
      top2: rgba(p.top2),
      body: rgba(p.body),
      body2: rgba(p.body2),
      speck: rgba(p.speck),
      rock: rgba(p.rock),
      rock2: rgba(shadeHex(p.rock, 0.12)),
      stone: rgba(p.stone),
      stone2: rgba(p.stone2),
      seam: rgba(shadeHex(p.stone, -0.35)),
      roof: rgba(shadeHex(p.stone, 0.25)),
      win: rgba('#1e1c2c'),
      lit: rgba(p.lit ?? '#ffd23f'),
      fluidTop: rgba(fTop, 255),
      fluidBody: rgba(fBody, fa),
      fluidDeep: rgba(fDeep, fa),
      wave: fTop,
      shine: lava ? '#fff4c8' : '#ffffff',
    };
    this.stale.fill(1);
    this.update(world);
  }

  /** Paints what changed in the world since the last time. */
  update(world: World) {
    this.compare(world);
    const { w, h, stale } = this;
    const runs: [number, number][] = [];
    for (let x = 0; x < w; x++) {
      if (!stale[x]) continue;
      const from = x;
      while (x < w && stale[x]) x++;
      runs.push([from, x]);
    }
    if (!runs.length) return;
    this.surface = this.surface.filter((i) => !stale[i % w]);
    for (const [a, b] of runs) {
      for (let x = a; x < b; x++) this.column(world, x);
      this.g.ctx.putImageData(this.g.img, 0, 0, a, 0, b - a, h);
      this.fl?.ctx.putImageData(this.fl.img, 0, 0, a, 0, b - a, h);
    }
    // the shining pixels went with the columns
    this.shining = this.shining.filter((i) => !stale[i % w]);
    stale.fill(0);
    this.fresh = true;
    this.shown.set(world.cells);
    this.findLights(world);
  }

  /** marks the columns that look different from what the canvases show */
  private compare({ cells, things }: World) {
    const { w, h, shown, stale } = this;
    // four cells at a time (the fields are a multiple of 16 wide)
    const now = new Uint32Array(cells.buffer, cells.byteOffset, cells.length >> 2);
    const old = new Uint32Array(shown.buffer);
    const n = w >> 2;
    const changed = new Uint8Array(n);
    for (let y = 0, i = 0; y < h; y++)
      for (let x = 0; x < n; x++, i++) if (now[i] !== old[i]) changed[x] = 1;
    // … and a cell further: things have an edge where their neighbour is gone
    for (let x = 0; x < n; x++) if (changed[x]) stale.fill(1, Math.max(0, x * 4 - 1), x * 4 + 5);
    // a thing that fell takes its picture along, and the pictures come late
    const pics = loadedThings();
    things.forEach((t, k) => {
      const at = `${t.k} ${t.f} ${t.x} ${t.y}`;
      if (at === this.things[k] && this.pictures === !!pics) return;
      this.things[k] = at;
      stale.fill(1, Math.max(0, t.x), t.x + (pics ? pics.thingPicture(t.k, t.f).w : w));
    });
    this.pictures = !!pics;
  }

  private column(world: World, x: number) {
    const { w, h, col } = this;
    const { cells } = world;
    const d = this.g.px;
    const fl = this.fl?.px;
    const island = this.theme === 'island';
    const city = this.theme === 'city';
    const wave = Math.round(Math.sin(x / 23) * 3);
    let depth = 0,
      fdepth = 0;
    for (let y = 0, i = x; y < h; y++, i += w) {
      const c = cells[i];
      d[i] = 0;
      if (fl) fl[i] = 0;
      if (c === AIR) {
        depth = 0;
        fdepth = 0;
        continue;
      }
      if (c === FLUID) {
        if (fl) fl[i] = fdepth === 0 ? col.fluidTop : fdepth < 12 ? col.fluidBody : col.fluidDeep;
        if (fdepth === 0) this.surface.push(i);
        fdepth++;
        depth = 0;
        continue;
      }
      if (c === DIRT) {
        // on the island the shore is sand
        const sandy = island && fdepth > 0;
        const hh = hash(x, y);
        if (depth < 2) d[i] = sandy ? col.top2 : col.top;
        else if (depth < 4) d[i] = hh % 3 ? col.top2 : col.body;
        else if (hh % 23 === 0) d[i] = col.speck;
        else d[i] = ((y + wave) >> 3) % 2 ? col.body : col.body2;
      } else if (c === ROCK) d[i] = hash(x, y) % 7 ? col.rock : col.rock2;
      else if (c === STONE) {
        if (depth === 0) d[i] = col.roof;
        else if (city) {
          // windows in rows (some lit), the floors between them
          const wx = x % 6,
            wy = y % 7;
          const window = (wx === 2 || wx === 3) && (wy === 2 || wy === 3 || wy === 4);
          d[i] = window
            ? hash(x >> 1, y >> 3) % 3 === 0
              ? col.lit
              : col.win
            : wy === 6
              ? col.stone2
              : col.stone;
        } else
          d[i] =
            y % 8 === 0 || (x + (y >> 3) * 3) % 12 === 0
              ? col.seam
              : hash(x, y) % 9
                ? col.stone
                : col.stone2;
      } else d[i] = this.thingPixel(world, c - THING, x, y);
      depth++;
      fdepth = 0;
    }
  }

  /** a pixel of a thing from its picture (plain until it is there); where something was shot off,
   * it is charred */
  private thingPixel({ w, cells, things: all }: World, index: number, x: number, y: number) {
    const t = all[index];
    const things = loadedThings();
    if (!things || !t) return this.col.stone;
    const pic = things.thingPicture(t.k, t.f);
    const px = x - t.x,
      py = y - t.y;
    if (!things.inPicture(pic, px, py)) return this.col.stone;
    let k = 1;
    for (const [a, o] of SIDES)
      if (things.inPicture(pic, px + a, py + o) && cells[(y + o) * w + x + a] !== THING + index)
        k = 0.3;
    const i = (py * pic.w + px) * 4;
    const [r, g, b] = [pic.data[i], pic.data[i + 1], pic.data[i + 2]];
    return ((255 << 24) | ((b * k) << 16) | ((g * k) << 8) | (r * k)) >>> 0;
  }

  /** where the lights of the explosive things are: on top of what is left of them */
  private findLights({ cells, things }: World) {
    const { w } = this;
    this.lights = [];
    things.forEach((t, index) => {
      if (!boomOf(t.k)) return;
      let [n, sum, top] = [0, 0, 0];
      // (nothing of a thing is above its picture)
      for (let i = Math.max(0, t.y) * w; i < cells.length; i++) {
        if (cells[i] !== THING + index) continue;
        const y = Math.floor(i / w);
        if (n && y > top + 1) break;
        if (!n) top = y;
        sum += i % w;
        n++;
      }
      if (n) this.lights.push({ x: Math.round(sum / n), y: top - 1 });
    });
  }

  /**
   * Paints small things on the ground (behind the tanks). Only what looks different from the last
   * call is taken away and painted again, with whatever it touches: a crate stays untouched while
   * a light blinks somewhere else.
   */
  low(items: Low[]) {
    const { ctx, img } = this.g;
    const now = new Set(items.map((o) => o.look));
    const old = new Set(this.over.map((o) => o.look));
    // the places to clean: of what is gone, and of what is new (`fresh`: the ground was repainted)
    const dirty = [
      ...this.over.filter((o) => this.fresh || !now.has(o.look)),
      ...items.filter((o) => this.fresh || !old.has(o.look)),
    ].map((o) => o.at);
    this.fresh = false;
    this.over = items;
    if (!dirty.length) return;
    // … and what lies there, until nothing else touches it
    const paint = new Set<Low>();
    for (const r of dirty)
      for (const o of items)
        if (!paint.has(o) && touch(o.at, r)) {
          paint.add(o);
          dirty.push(o.at);
        }
    for (const r of dirty) ctx.putImageData(img, 0, 0, ...r);
    for (const o of items) if (paint.has(o)) o.paint(ctx);
  }

  /** The surface of the fluids shimmers: the pixels that shine at step `ph`. */
  shimmer(ph: number) {
    const c = this.fl?.ctx;
    if (!c) return;
    const { w } = this;
    const dots = (list: number[], color: string) => {
      c.fillStyle = color;
      for (const i of list) c.fillRect(i % w, Math.floor(i / w), 1, 1);
    };
    dots(this.shining, this.col.wave);
    this.shining = this.surface.filter((i) => ((i % w) + ph) % 11 <= 1);
    dots(this.shining, this.col.shine);
  }
}
