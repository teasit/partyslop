/**
 * Split screen for the TV: one 3D scene seen by several cameras (every player's view), with a
 * single WebGL context and one canvas. Every view has its part of the canvas; the page puts its
 * frames and names over it, in the grid that `fit` works out:
 *
 *   const mv = new MultiView(forestStage({ width: 480, height: 270 }), order.length, 'forest-tv');
 *   const off = mv.fill(box, 8);                // the canvas under the cells of `box` (.pp-cells)
 *   mv.start({
 *     frame: (dt) => world.update(dt),            // once per animation frame
 *     view: (i, dt) => placeCameraFor(order[i]),  // before view i is rendered
 *   });
 *
 * When the frame budget is used up the remaining views wait for the next frame (round robin). While
 * frames are missing the views get fewer pixels (`Quality`, remembered per `key`) and not all of them
 * are drawn per frame (`ViewTurns`): many players on a slow TV get fewer pictures per view, never a
 * frozen page.
 */
import { Container, type WebGLRenderer } from '/vendor/pixi.mjs';
import { Quality } from '../quality.js';
import { Stage3D, type StageOptions } from './stage.js';
import { viewGrid, ViewTurns, type ViewGrid } from './viewgrid.js';

export interface MultiViewLoop {
  /** once per animation frame, before the views (animations, particles, effects) */
  frame?(dt: number): void;
  /** before view `i` renders: place the camera, show what this view shows; dt since its last render */
  view(i: number, dt: number): void;
}

/** the pixels of a view, best first (Quality) */
const SCALES = [1, 0.8, 0.64];

export class MultiView {
  stage: Stage3D;
  /** ms per animation frame the views may take (default 12: most of a 60 Hz frame) */
  budget = 12;
  /** what this device manages */
  quality: Quality;
  grid: ViewGrid;
  /** the cells moved (`fit`, or fewer pixels) */
  onGrid: (g: ViewGrid) => void = () => {};
  readonly count: number;
  /** the canvas between the views (0xrrggbb) */
  private back: number;
  /** the names over the scene, drawn on their own: cut off at the edge of the view */
  private names = new Container();
  /** pixels of a view: at its best, and now */
  private full: { w: number; h: number };
  /** one picture instead of the views (`solo`), and its pixels */
  private one: { w: number; h: number } | null = null;
  private size: { w: number; h: number };
  private box = { w: 0, h: 0, gap: 0 };
  /** the canvas has a new size, so it is empty: every view has to be drawn */
  private empty = true;
  private turns: ViewTurns;
  private raf = 0;
  private next = 0;
  private last: number[];
  private prev = 0;

  /** `width` and `height`: the pixels of one view; `key`: the quality is remembered under this name. */
  constructor(o: StageOptions & { back?: number }, count: number, key: string) {
    const w = o.width ?? 480,
      h = o.height ?? 270;
    this.count = count;
    this.turns = new ViewTurns(count);
    this.back = o.back ?? 0;
    this.full = { w, h };
    this.last = Array.from({ length: count }, () => 0);
    this.quality = new Quality(key, SCALES.length, () => this.resize());
    this.size = this.pixels();
    this.grid = viewGrid(count, w, h, w, h);
    this.stage = new Stage3D({ ...o, parent: undefined, width: w, height: h });
    this.stage.ready.then(() => {
      if (this.stage.destroyed) return;
      // the canvas is not cleared: every view covers its last picture itself
      this.stage.view.background = o.background ?? 0x000000;
      this.names.addChild(this.stage.tags.layer);
      this.resize();
    });
  }

  get ready() {
    return this.stage.ready;
  }

  /** Puts the canvas into the page, before what is there: the cells lie over it. */
  mount(parent: HTMLElement) {
    this.ready.then(() => {
      if (this.stage.destroyed) return;
      const c = this.stage.app.canvas;
      c.classList.add('pp-views');
      parent.prepend(c);
    });
  }

  /**
   * Fills a box of the page: the canvas under what is there, the views as big as they fit, again
   * whenever the box changes. Its children (class `pp-cells`, pixel.css) lie exactly over the views:
   * --cols, --cw, --ch, --gx, --gy, --left, --top. Returns the function that stops it.
   */
  fill(box: HTMLElement, gap: number, onGrid?: (g: ViewGrid) => void): () => void {
    this.mount(box);
    this.onGrid = (g) => {
      const px = {
        cw: g.w,
        ch: g.h,
        gx: g.gapX,
        gy: g.gapY,
        left: Math.max(0, Math.floor((box.clientWidth - g.width) / 2)),
        top: Math.max(0, Math.floor((box.clientHeight - g.height) / 2)),
      };
      box.style.setProperty('--cols', String(g.cols));
      for (const [k, v] of Object.entries(px)) box.style.setProperty(`--${k}`, `${v}px`);
      onGrid?.(g);
    };
    const fit = () => this.fit(box.clientWidth, box.clientHeight, gap);
    fit();
    const sized = new ResizeObserver(fit);
    // (the grid changes the padding: only the size outside counts, or it would call itself)
    sized.observe(box, { box: 'border-box' });
    return () => sized.disconnect();
  }

  /** Lays the views out in a box of the page (CSS pixels), as big as they fit. */
  fit(w: number, h: number, gap = 0) {
    this.box = { w, h, gap };
    this.resize();
  }

  /**
   * One picture over the whole canvas instead of the views, `width` × `height` pixels: `view(0)` is
   * asked for it (a flight over the map, a replay). null: the views again.
   */
  solo(size: { width: number; height: number } | null) {
    if (!size === !this.one) return;
    this.one = size && { w: size.width, h: size.height };
    this.next = 0;
    this.last.fill(0);
    this.resize();
  }

  /** the pictures on the canvas right now */
  private get shown() {
    return this.one ? 1 : this.count;
  }

  private pixels() {
    const k = SCALES[this.quality.picture];
    const { w, h } = this.one ?? this.full;
    return { w: Math.round(w * k), h: Math.round(h * k) };
  }

  private resize() {
    const { w, h } = (this.size = this.pixels());
    const g = (this.grid = viewGrid(this.shown, w, h, this.box.w, this.box.h, this.box.gap));
    const { app, view, destroyed } = this.stage;
    if (view && !destroyed) {
      app.renderer.resize(g.cols * (w + g.gap) - g.gap, g.rows * (h + g.gap) - g.gap, 1);
      app.canvas.style.width = `${g.width}px`;
      app.canvas.style.height = `${g.height}px`;
      view.setSize(w, h);
      this.empty = true;
    }
    this.onGrid(g);
  }

  /** Renders the views every animation frame until stop(). */
  start(loop: MultiViewLoop) {
    this.stop();
    const tick = (now: number) => {
      this.raf = requestAnimationFrame(tick);
      if (this.stage.destroyed || !this.stage.view) return;
      const ms = this.prev ? now - this.prev : 0;
      if (ms) this.quality.frame(ms);
      const dt = Math.min(0.1, ms / 1000);
      this.prev = now;
      loop.frame?.(dt);
      // (after `frame`, which may have changed it)
      const { quality: q, shown: n } = this;
      const all = this.empty;
      // the last step: half of the views per frame; fewer while the page stutters
      const some = this.turns.frame(ms, q.level >= q.levels ? Math.ceil(n / 2) : n);
      const most = all ? n : Math.min(n, some);
      const t0 = performance.now();
      for (let k = 0; k < most; k++) {
        const i = this.next;
        this.next = (this.next + 1) % n;
        const vdt = this.last[i] ? Math.min(0.25, (now - this.last[i]) / 1000) : dt;
        this.last[i] = now;
        this.draw(i, () => loop.view(i, vdt));
        if (!all && performance.now() - t0 > this.budget) break;
      }
    };
    this.stage.ready.then(() => {
      if (!this.stage.destroyed) this.raf = requestAnimationFrame(tick);
    });
  }

  /** Renders view `i` into its part of the canvas; `place` puts the camera and the names there. */
  private draw(i: number, place: () => void) {
    const { app, view, tags } = this.stage;
    const { w, h } = this.size;
    const { cols, gap } = this.grid;
    const x = (i % cols) * (w + gap),
      y = Math.floor(i / cols) * (h + gap);
    view.position.set(x, y);
    place();
    // (the view fills its part with the background and clears the depth there by itself)
    app.renderer.render({ container: app.stage, clear: this.empty, clearColor: this.back });
    this.empty = false;
    if (!tags.layer.children.some((t) => t.visible)) return;
    // a name at the edge must not reach into the next view
    const gl = (app.renderer as Partial<WebGLRenderer>).gl;
    gl?.enable(gl.SCISSOR_TEST);
    gl?.scissor(x, app.canvas.height - y - h, w, h);
    app.renderer.render({ container: this.names, clear: false });
    gl?.disable(gl.SCISSOR_TEST);
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  destroy() {
    this.stop();
    this.stage.destroy();
    this.ready.then(() => this.names.destroy({ children: true }));
  }
}
