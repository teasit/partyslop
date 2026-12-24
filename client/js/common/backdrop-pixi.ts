/**
 * A parallax backdrop (./backdrop.ts) as a PixiJS container, for a `Stage2D`:
 *
 *   start() {
 *     this.back = new BackdropView(new Backdrop(meadow, { w: 640, h: 360 }));
 *     this.app.stage.addChild(this.back);      // first: it lies behind everything
 *   }
 *   frame(dt) { this.back.update({ x: this.cameraX, t: (this.t += dt) }); }
 *
 * Snow, bubbles and the like are in a container of their own (`motes`): add it to the stage again,
 * last, to have them in front of the game. `destroy()` frees the textures, too.
 */
import { Container, Graphics, Sprite, Texture, TilingSprite } from '/vendor/pixi.mjs';
import { layerShift } from '/shared/backdrops/backdrop.js';
import { motesAt } from '/shared/backdrops/motes.js';
import { lightAt } from '/shared/backdrops/paint.js';
import type { Backdrop, BackdropFrame, LayerView } from './backdrop.js';

interface Strip {
  view: LayerView;
  textures: Texture[];
  tiles: TilingSprite;
  base: Sprite | null;
  lights: Sprite[];
}

/** one pixel of light, stretched and tinted */
const dot = (color: number, w = 1, h = 1) => {
  const s = new Sprite(Texture.WHITE);
  s.tint = color;
  s.setSize(w, h);
  return s;
};

export class BackdropView extends Container {
  readonly backdrop: Backdrop;
  readonly motes = new Container();
  private strips: Strip[];
  private flakes: Sprite[] = [];
  private frameOf: Graphics;

  constructor(backdrop: Backdrop) {
    super();
    this.backdrop = backdrop;
    const { w, h } = backdrop;
    this.strips = backdrop.layers.map((view) => {
      const textures = view.frames.map((c) => {
        const t = Texture.from(c, true);
        t.source.scaleMode = 'nearest';
        t.source.addressMode = 'repeat';
        return t;
      });
      const { layer } = view;
      const tiles = new TilingSprite({
        texture: textures[0],
        width: w,
        height: view.frames[0].height,
      });
      const base = layer.base === null ? null : dot(layer.base, w, h);
      this.addChild(tiles);
      if (base) this.addChild(base);
      const lights = layer.lights.map((q) => this.addChild(dot(q.color, q.w, q.h)));
      return { view, textures, tiles, base, lights };
    });
    // nothing sticks out of the field
    this.frameOf = new Graphics().rect(0, 0, w, h).fill(0xffffff);
    this.addChild(this.motes, this.frameOf);
    this.mask = this.frameOf;
    this.update();
  }

  /** Call it every frame. */
  update({ x = 0, y = 0, t = 0, motes = true }: BackdropFrame = {}) {
    const { backdrop } = this;
    for (const { view, textures, tiles, base, lights } of this.strips) {
      const l = view.layer;
      const shift = layerShift(l, x, t, backdrop.wind);
      const top = l.y - Math.round(y * l.scroll);
      tiles.texture = textures[Math.floor(t * l.fps) % textures.length];
      tiles.tilePosition.x = -shift;
      tiles.y = top;
      if (base) base.y = top + tiles.height;
      lights.forEach((s, i) => {
        const q = l.lights[i];
        let lx = q.x - shift;
        if (lx + q.w <= 0) lx += l.w;
        s.alpha = lightAt(q, t);
        s.visible = s.alpha > 0 && lx < backdrop.w;
        s.position.set(lx, top + q.y);
      });
    }
    const def = backdrop.theme.motes;
    const list = def && motes ? motesAt(def, backdrop.w, backdrop.h, t, x, backdrop.wind) : [];
    while (this.flakes.length < list.length) this.flakes.push(this.motes.addChild(dot(0xffffff)));
    this.flakes.forEach((s, i) => {
      const m = list[i];
      s.visible = !!m;
      if (!m) return;
      s.tint = m.color;
      s.alpha = m.a;
      s.setSize(m.w, m.h);
      s.position.set(m.x, m.y);
    });
  }

  override destroy() {
    const textures = this.strips.flatMap((s) => s.textures);
    if (!this.motes.destroyed) this.motes.destroy({ children: true });
    super.destroy({ children: true });
    for (const t of textures) t.destroy(true);
  }
}
