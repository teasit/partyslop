/**
 * A 2D pixel-art stage on the TV (PixiJS): the canvas, its loop and its end. The game's stage
 * extends it – `start()` builds the scene once the canvas is on the page, `frame(dt)` draws
 * (seconds since the last frame). The fields of the game's class are ready in both.
 *
 *   export class LaneStage extends Stage2D {
 *     constructor(parent: HTMLElement) {
 *       super(parent, { width: 640, height: 360, cls: 'bw-canvas' });
 *     }
 *     start() { this.app.stage.addChild(…); }
 *     frame(dt: number) { … }
 *   }
 *
 * `frame` may return false: nothing changed since the last one – then nothing is drawn either (the
 * canvas keeps its picture). A board that waits for a player costs a slow TV nothing that way.
 *
 * On a device that misses frames the stage gives up canvas pixels (down to `minResolution`), then
 * every second frame (./quality.ts); `quality.lean` says so to the game.
 *
 * The 3D counterpart: ./3d/stage.ts.
 */
import { Application, TextureSource, type Texture } from '/vendor/pixi.mjs';
import { Quality } from './quality.js';
import { countStage, endStage } from './stages.js';

export interface Stage2DOptions {
  width: number;
  height: number;
  /** CSS class of the canvas (it scales the picture) */
  cls: string;
  background?: number;
  /** no background: the page (a painted floor under the canvas) shows through */
  transparent?: boolean;
  /** canvas pixels per stage pixel: more for finer sprites (avatars) on the same stage – but not
   * more than the screen shows of it */
  resolution?: number;
  /** a slow device goes down to this (default 1: a canvas pixel per stage pixel) */
  minResolution?: number;
  /** destroys the textures of all sprites left on the stage, too: only if none is shared */
  textures?: boolean;
}

export abstract class Stage2D {
  app = new Application();
  /** the canvas is on the page (or the stage was destroyed before) */
  ready: Promise<void>;
  destroyed = false;
  /** textures this stage made: they go with it (never Texture.EMPTY, the stages share it) */
  owned: Texture[] = [];
  /** what this device manages */
  quality: Quality;
  private textures: boolean;
  #size: { width: number; height: number; resolution: number; min: number };
  /** screen pixels per stage pixel (0: not known yet) */
  #shown = 0;
  #shows: ResizeObserver | null = null;

  constructor(
    parent: HTMLElement,
    {
      width,
      height,
      cls,
      background = 0x0b0420,
      transparent = false,
      resolution = 1,
      minResolution = 1,
      textures = false,
    }: Stage2DOptions,
  ) {
    countStage();
    this.textures = textures;
    this.#size = { width, height, resolution, min: minResolution };
    // whole steps: every stage pixel stays as wide as the others
    const steps = Math.max(1, Math.floor(resolution - minResolution) + 1);
    this.quality = new Quality(cls, steps, () => this.#fit());
    TextureSource.defaultOptions.scaleMode = 'nearest';
    this.ready = this.app
      .init({
        width,
        height,
        // (cleared with a colour and alpha 0, the canvas would add that colour to the page)
        background: transparent ? 0 : background,
        backgroundAlpha: transparent ? 0 : 1,
        antialias: false,
        resolution: this.#resolution(),
        roundPixels: true,
        preference: 'webgl',
      })
      .then(() => {
        if (this.destroyed) return;
        this.app.canvas.classList.add(cls);
        this.#fit(); // resized while Pixi was loading
        parent.append(this.app.canvas);
        this.#shows = new ResizeObserver(([e]) => {
          const shown = (e.contentRect.width * devicePixelRatio) / this.#size.width;
          if (shown === this.#shown) return;
          this.#shown = shown;
          this.#fit();
        });
        this.#shows.observe(this.app.canvas);
        this.start();
        // the stage draws by itself: not in every frame
        this.app.ticker.remove(this.app.render, this.app);
        this.app.ticker.add((tk) => this.#tick(tk.elapsedMS, tk.deltaMS));
      });
  }

  /** A stage that fills a box instead of a fixed size: its new size in stage pixels. */
  resize(width: number, height: number) {
    if (width === this.#size.width && height === this.#size.height) return;
    Object.assign(this.#size, { width, height });
    this.#fit();
  }

  #fit() {
    this.#changed = true;
    const { width, height } = this.#size;
    // no renderer yet: `ready` fits it
    if (!this.destroyed) this.app.renderer?.resize(width, height, this.#resolution());
  }

  /** canvas pixels per stage pixel: what the game wants, the screen shows and the device manages */
  #resolution() {
    const { resolution, min } = this.#size;
    // (hidden or not on the page yet: not known)
    const most = Math.min(resolution, Math.max(1, this.#shown || resolution));
    return Math.max(Math.min(min, most), most - this.quality.picture);
  }

  /** the canvas was resized: it is empty */
  #changed = true;
  #skipped = 0;

  #tick(elapsed: number, ms: number) {
    this.quality.frame(elapsed);
    this.#skipped += ms;
    if (this.quality.skip()) return;
    const still = this.frame(this.#skipped / 1000) === false;
    this.#skipped = 0;
    if (still && !this.#changed) return;
    this.#changed = false;
    this.app.render();
  }

  /** Builds the scene. */
  abstract start(): void;
  /** Every frame; false: nothing changed, keep the picture. */
  abstract frame(dt: number): void | boolean;

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.#shows?.disconnect();
    this.ready.then(() => {
      endStage(this.app, { texture: this.textures });
      for (const t of this.owned) t.destroy(true);
    });
  }
}
