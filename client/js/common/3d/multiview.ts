/**
 * Split screen for the TV: one 3D scene seen by several cameras (every player's view), with a
 * single WebGL context. An offscreen Stage3D renders the views one after another and copies each
 * picture into its own 2D canvas, which the page lays out (`fitGrid`) and scales up pixelated.
 *
 *   const mv = new MultiView(forestStage({ width: 480, height: 270 }), order.length);
 *   grid.append(...mv.canvases);
 *   mv.start({
 *     frame: (dt) => world.update(dt),            // once per animation frame
 *     view: (i, dt) => placeCameraFor(order[i]),  // before view i is rendered
 *   });
 *
 * When the frame budget is used up the remaining views wait for the next frame (round robin), so
 * many players on a slow TV get fewer frames per view, never a frozen page.
 */
import { Stage3D, type StageOptions } from './stage.js';

export interface GridFit {
  cols: number;
  rows: number;
  /** cell size (px) */
  w: number;
  h: number;
}

/** The grid that shows `n` cells of `aspect` (w/h) biggest in a W×H box. */
export function fitGrid(n: number, W: number, H: number, aspect = 16 / 9, gap = 0): GridFit {
  let best: GridFit = { cols: 1, rows: Math.max(1, n), w: 0, h: 0 };
  for (let cols = 1; cols <= Math.max(1, n); cols++) {
    const rows = Math.ceil(n / cols);
    const w = Math.min((W - gap * (cols - 1)) / cols, ((H - gap * (rows - 1)) / rows) * aspect);
    if (w > best.w) best = { cols, rows, w, h: w / aspect };
  }
  return best;
}

export interface MultiViewLoop {
  /** once per animation frame, before the views (animations, particles, effects) */
  frame?(dt: number): void;
  /** before view `i` renders: place the camera, show what this view shows; dt since its last render */
  view(i: number, dt: number): void;
}

export class MultiView {
  stage: Stage3D;
  canvases: HTMLCanvasElement[];
  /** ms per animation frame the views may take (default 12: most of a 60 Hz frame) */
  budget = 12;
  private raf = 0;
  private next = 0;
  private last: number[];
  private prev = 0;

  constructor(o: StageOptions, count: number) {
    const width = o.width ?? 480,
      height = o.height ?? 270;
    this.stage = new Stage3D({ ...o, parent: undefined, width, height });
    this.canvases = Array.from({ length: count }, () => {
      const c = document.createElement('canvas');
      c.width = width;
      c.height = height;
      c.className = 'pp-view';
      return c;
    });
    this.last = this.canvases.map(() => 0);
  }

  get ready() {
    return this.stage.ready;
  }

  /** Renders the views every animation frame until stop(). */
  start(loop: MultiViewLoop) {
    this.stop();
    const tick = (now: number) => {
      this.raf = requestAnimationFrame(tick);
      if (this.stage.destroyed || !this.stage.view) return;
      const dt = this.prev ? Math.min(0.1, (now - this.prev) / 1000) : 0;
      this.prev = now;
      loop.frame?.(dt);
      const n = this.canvases.length;
      const t0 = performance.now();
      for (let k = 0; k < n; k++) {
        const i = this.next;
        this.next = (this.next + 1) % n;
        const vdt = this.last[i] ? Math.min(0.25, (now - this.last[i]) / 1000) : dt;
        this.last[i] = now;
        loop.view(i, vdt);
        this.stage.capture(this.canvases[i]);
        if (performance.now() - t0 > this.budget) break;
      }
    };
    this.stage.ready.then(() => {
      if (!this.stage.destroyed) this.raf = requestAnimationFrame(tick);
    });
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  destroy() {
    this.stop();
    this.stage.destroy();
  }
}
