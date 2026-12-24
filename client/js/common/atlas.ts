/**
 * Many small canvases on a few textures: PixiJS draws the sprites of one texture together, a
 * hundred textures of their own cost a slow TV many times as much.
 *
 *   const atlas = new Atlas(things.map((t) => t.pic.canvas));
 *   const sprite = new Sprite(atlas.of(pic.canvas));
 *   atlas.destroy();                                   // the textures belong to it
 */
import { Rectangle, Texture } from '/vendor/pixi.mjs';
import { packShelves } from '/shared/pixels/pack.js';

export class Atlas {
  private textures = new Map<HTMLCanvasElement, Texture>();
  private pages: Texture[];

  constructor(pictures: Iterable<HTMLCanvasElement>) {
    const list = [...new Set(pictures)];
    const { at, pages } = packShelves(list.map((c) => ({ w: c.width, h: c.height })));
    const sheets = pages.map(({ w, h }) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      return c;
    });
    list.forEach((c, i) => sheets[at[i].page].getContext('2d')!.drawImage(c, at[i].x, at[i].y));
    this.pages = sheets.map((c) => Texture.from(c, true));
    list.forEach((c, i) => {
      const { page, x, y } = at[i];
      const frame = new Rectangle(x, y, c.width, c.height);
      this.textures.set(c, new Texture({ source: this.pages[page].source, frame }));
    });
  }

  /** The texture of a canvas given to the constructor. */
  of(c: HTMLCanvasElement): Texture {
    const t = this.textures.get(c);
    if (!t) throw new Error('atlas: this canvas is not in it');
    return t;
  }

  destroy() {
    for (const t of this.textures.values()) t.destroy();
    for (const p of this.pages) p.destroy(true);
    this.textures.clear();
  }
}
