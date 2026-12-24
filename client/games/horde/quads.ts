/**
 * The small shapes of the arena – shadows, splats, tracers, sparks, health bars – as pictures of one
 * atlas in one draw. A PixiJS `Graphics` that is painted anew in every frame cuts each circle into
 * triangles again and sends them all to the graphics card: with 45 zombies and eight guns that was
 * most of a frame on a Raspberry Pi.
 *
 *   const shapes = shapesOf(atlas);              // the atlas holds SHAPES
 *   const glow = new Quads(shapes, 'add');
 *   // every frame:
 *   glow.begin();
 *   glow.disc(x, y, 5, 5, 0xffffff, 0.9);
 *   glow.line(x0, y0, x1, y1, 2, 0xffe14d, 1);
 *   glow.end();
 */
import { Particle, ParticleContainer, type Texture } from '/vendor/pixi.mjs';
import type { Atlas } from '/js/common/atlas.js';
import { canvasOf } from './sprites.js';

/** the radius of the painted disc: hard edges, also when a grenade makes it big */
const DISC = 128;
/** the ring on the floor around a player: radii and line width (world units), painted this much bigger */
const RING = { rx: 11, ry: 4, line: 1.5, k: 8 };

/** Fills an ellipse row by row: hard edges like everything here, no grey ones. */
function fillEllipse(c: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number) {
  for (let row = Math.ceil(y - ry); row < y + ry; row++) {
    const f = (row + 0.5 - y) / ry;
    if (Math.abs(f) >= 1) continue;
    const half = Math.round(rx * Math.sqrt(1 - f * f));
    c.fillRect(x - half, row, half * 2, 1);
  }
}

function ringCanvas(): HTMLCanvasElement {
  const { rx, ry, line, k } = RING;
  const [w, h] = [(rx + line / 2) * k, (ry + line / 2) * k];
  return canvasOf(w * 2, h * 2, (c) => {
    c.fillStyle = '#fff';
    fillEllipse(c, w, h, w, h);
    c.globalCompositeOperation = 'destination-out';
    fillEllipse(c, w, h, w - line * k, h - line * k);
  });
}

/** The white pictures the shapes are made of: they belong into the atlas. */
export const shapeCanvases = () => ({
  pixel: canvasOf(4, 4, (c) => {
    c.fillStyle = '#fff';
    c.fillRect(0, 0, 4, 4);
  }),
  disc: canvasOf(DISC * 2, DISC * 2, (c) => {
    c.fillStyle = '#fff';
    fillEllipse(c, DISC, DISC, DISC, DISC);
  }),
  ring: ringCanvas(),
});
export type Shapes = Record<keyof ReturnType<typeof shapeCanvases>, Texture>;

export const shapesOf = (c: ReturnType<typeof shapeCanvases>, atlas: Atlas): Shapes => ({
  pixel: atlas.of(c.pixel),
  disc: atlas.of(c.disc),
  ring: atlas.of(c.ring),
});

export class Quads extends ParticleContainer {
  private shapes: Shapes;
  private pool: Particle[] = [];
  private n = 0;

  /** `still`: painted now and then, not in every frame – sent to the graphics card only then. */
  constructor(shapes: Shapes, blend: 'normal' | 'add' = 'normal', still = false) {
    const moves = !still;
    super({
      texture: shapes.pixel,
      dynamicProperties: {
        vertex: moves,
        position: moves,
        rotation: moves,
        uvs: moves,
        color: moves,
      },
    });
    this.shapes = shapes;
    this.blendMode = blend;
  }

  begin() {
    this.n = 0;
  }

  end() {
    this.particleChildren.length = this.n;
    this.update();
  }

  /** `color`: 0xrrggbb; (x, y) is the point at the anchor. */
  private add(
    t: Texture,
    x: number,
    y: number,
    w: number,
    h: number,
    color: number,
    alpha: number,
    ax: number,
    ay: number,
    turn = 0,
  ) {
    const i = this.n++;
    const p = (this.pool[i] ??= new Particle(t));
    this.particleChildren[i] = p;
    p.texture = t;
    p.x = x;
    p.y = y;
    p.scaleX = w / t.width;
    p.scaleY = h / t.height;
    p.anchorX = ax;
    p.anchorY = ay;
    p.rotation = turn;
    // as the graphics card reads it: alpha, blue, green, red
    p.color =
      ((Math.min(1, Math.max(0, alpha)) * 255) << 24) |
      ((color & 0xff) << 16) |
      (color & 0xff00) |
      (color >> 16);
  }

  /** (x, y): the top left corner. */
  rect(x: number, y: number, w: number, h: number, color: number, alpha = 1) {
    this.add(this.shapes.pixel, x, y, w, h, color, alpha, 0, 0);
  }

  /** (x, y): the middle. */
  disc(x: number, y: number, rx: number, ry: number, color: number, alpha = 1) {
    this.add(this.shapes.disc, x, y, rx * 2, ry * 2, color, alpha, 0.5, 0.5);
  }

  /** The ring on the floor around a player. */
  ring(x: number, y: number, color: number, alpha = 1) {
    const { rx, ry, line } = RING;
    this.add(this.shapes.ring, x, y, rx * 2 + line, ry * 2 + line, color, alpha, 0.5, 0.5);
  }

  line(x0: number, y0: number, x1: number, y1: number, width: number, color: number, alpha = 1) {
    const [dx, dy] = [x1 - x0, y1 - y0];
    const len = Math.sqrt(dx * dx + dy * dy);
    if (!len) return;
    this.add(this.shapes.pixel, x0, y0, len, width, color, alpha, 0, 0.5, Math.atan2(dy, dx));
  }
}
