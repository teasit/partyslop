/**
 * Where the views of a split screen lie (multiview.ts): the biggest grid that fits a box, and the
 * same grid in the pixels of the canvas.
 */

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

/** The cells of the views on the page (CSS pixels) and their parts of the canvas. */
export interface ViewGrid extends GridFit {
  /** between two cells */
  gapX: number;
  gapY: number;
  /** all of it */
  width: number;
  height: number;
  /** canvas pixels between two views */
  gap: number;
}

/**
 * The grid for `n` views of `w`×`h` canvas pixels in a W×H box: the gaps are whole canvas pixels, so
 * that every view starts exactly where its cell does.
 */
export function viewGrid(n: number, w: number, h: number, W: number, H: number, gap = 0): ViewGrid {
  const { cols, rows, w: fit } = fitGrid(n, W, H, w / h, gap);
  const g = gap && fit ? Math.max(1, Math.round((gap * w) / fit)) : 0;
  const pw = cols * w + (cols - 1) * g,
    ph = rows * h + (rows - 1) * g;
  const scale = Math.max(0, Math.min(W / pw, H / ph));
  const cw = Math.floor(w * scale),
    ch = Math.floor(h * scale);
  return {
    cols,
    rows,
    w: cw,
    h: ch,
    gapX: (g * cw) / w,
    gapY: (g * ch) / h,
    width: (pw * cw) / w,
    height: (ph * ch) / h,
    gap: g,
  };
}

/** ms between two frames, on average: more is a page that stutters (28 fps) … */
const SLOW_MS = 36;
/** … and less has time for one more view */
const FAST_MS = 20;

/**
 * How many views a device draws per frame: all of them, fewer while the page stutters, one more when
 * there is time again. All views get fewer pictures then, but every picture
 * is on the screen sooner, and the page (names, points, time) stays smooth.
 */
export class ViewTurns {
  now: number;
  private n = 0;
  private ms = 0;

  constructor(count: number) {
    this.now = count;
  }

  /** Every animation frame: ms since the last one; returns the views to draw in it, at most `most`. */
  frame(ms: number, most: number): number {
    this.now = Math.min(this.now, most);
    this.n++;
    // (a hidden tab is one long frame, not a slow device)
    this.ms += Math.min(500, ms);
    if (this.ms < 1000) return this.now;
    const avg = this.ms / this.n;
    this.n = this.ms = 0;
    if (avg > SLOW_MS)
      this.now = Math.max(1, Math.min(this.now - 1, Math.round((this.now * SLOW_MS) / avg)));
    else if (avg < FAST_MS) this.now = Math.min(most, this.now + 1);
    return this.now;
  }
}
