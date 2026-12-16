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
 * The 3D counterpart: ./3d/stage.ts.
 */
import { Application, TextureSource, type Texture } from '/vendor/pixi.mjs';

export interface Stage2DOptions {
  width: number;
  height: number;
  /** CSS class of the canvas (it scales the picture) */
  cls: string;
  background?: number;
  /** canvas pixels per stage pixel: more for finer sprites (avatars) on the same stage */
  resolution?: number;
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
  private textures: boolean;

  constructor(
    parent: HTMLElement,
    { width, height, cls, background = 0x0b0420, resolution = 1, textures = false }: Stage2DOptions,
  ) {
    this.textures = textures;
    TextureSource.defaultOptions.scaleMode = 'nearest';
    this.ready = this.app
      .init({
        width,
        height,
        background,
        antialias: false,
        resolution,
        roundPixels: true,
        preference: 'webgl',
      })
      .then(() => {
        if (this.destroyed) return;
        this.app.canvas.classList.add(cls);
        parent.append(this.app.canvas);
        this.start();
        this.app.ticker.add((tk) => this.frame(tk.deltaMS / 1000));
      });
  }

  /** Builds the scene. */
  abstract start(): void;
  abstract frame(dt: number): void;

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.ready.then(() => {
      this.app.destroy(true, { children: true, texture: this.textures });
      for (const t of this.owned) t.destroy(true);
    });
  }
}
