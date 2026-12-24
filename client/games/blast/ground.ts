/**
 * The ground of an arena: floor, pillars and crates on one small canvas (16 px per tile, CSS scales
 * it up) under the stage (scene.ts). It only changes when a crate breaks or a pillar falls – then
 * just that tile is painted again, and the graphics card has nothing to do for it in between.
 */
import { CRATE, PILLAR } from '/shared/games/blast.js';
import { crateCanvas, floorCanvas, pillarCanvas, T, type Theme } from './sprites.js';

/** Does this tile hide what is under it (a pillar, a crate)? */
export const covers = (code: number) => code === PILLAR || code === CRATE;

export class Ground {
  canvas = document.createElement('canvas');
  private ctx: CanvasRenderingContext2D;
  private w: number;
  private h: number;
  private floors: HTMLCanvasElement[];
  private pillar: HTMLCanvasElement;
  private crate: HTMLCanvasElement;
  private dx = 0;
  private dy = 0;

  /** Goes into `parent` right away, under everything that comes later. */
  constructor(parent: HTMLElement, theme: Theme, w: number, h: number, tiles: Uint8Array) {
    this.w = w;
    this.h = h;
    this.floors = [0, 1].map((v) => floorCanvas(theme, v));
    this.pillar = pillarCanvas(theme);
    this.crate = crateCanvas(theme);
    this.canvas.className = 'bl-ground';
    this.canvas.width = w * T;
    this.canvas.height = h * T;
    // no alpha: nothing to blend with
    this.ctx = this.canvas.getContext('2d', { alpha: false })!;
    for (let i = 0; i < w * h; i++) this.tile(i, tiles[i]);
    parent.append(this.canvas);
  }

  /** Paints tile `i` (an item on it is the stage's). */
  tile(i: number, code: number) {
    const x = i % this.w;
    const y = Math.floor(i / this.w);
    const pic =
      code === PILLAR ? this.pillar : code === CRATE ? this.crate : this.floors[(x + y) % 2];
    this.ctx.drawImage(pic, x * T, y * T);
  }

  /** The shake: moved by so many art pixels. */
  move(dx: number, dy: number) {
    if (dx === this.dx && dy === this.dy) return;
    this.dx = dx;
    this.dy = dy;
    this.canvas.style.transform =
      dx || dy ? `translate(${(dx / (this.w * T)) * 100}%, ${(dy / (this.h * T)) * 100}%)` : '';
  }

  destroy() {
    this.canvas.remove();
  }
}
