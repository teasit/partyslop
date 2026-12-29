/**
 * 🔍 Zoom and pan for a picture on a phone (a game map, a board): pinch with two fingers or turn
 * the mouse wheel to zoom, drag with one finger while zoomed in, and + − ⟲ buttons in the corner.
 * The element (a canvas) is scaled and moved with a CSS transform inside a wrapper that clips it;
 * it never shows anything beside the picture.
 *
 *   const zoom = new ZoomView(canvas);
 *   parent.append(zoom.wrap);
 *   zoom.wrap.addEventListener('click', (e) => { if (!zoom.dragged) tapAt(e) });
 *
 * A tap stays a tap (`dragged` is false after it); a pinch or a pan sets `dragged` until the next
 * touch. A picture that is drawn on (`drawPad`) keeps one finger for itself: `pan: false` leaves the
 * pinch (which moves the picture too) and the wheel. Used by Besiedeln (the island), Panzerschlacht (the battlefield map) and Pärchenjagd (the
 * card grid, with `wrap` and `controls`: Preact renders the grid, the buttons stand beside it).
 */
export interface ZoomOptions {
  /** the biggest zoom (default 4) */
  max?: number;
  /** extra classes of the wrapper */
  cls?: string;
  /**
   * an element that is the wrapper already (the parent of `el`, e.g. rendered by Preact) – then
   * nothing is moved in the DOM
   */
  wrap?: HTMLElement;
  /** where the + − ⟲ buttons go instead of the wrapper's corner: a column of their own beside it */
  controls?: HTMLElement;
  /** false: no + − ⟲ buttons (default true) */
  buttons?: boolean;
  /** false: one finger never moves the picture, it belongs to what is under it (default true) */
  pan?: boolean;
  /** a second finger came down: what the first one began is no tap and no stroke */
  onPinch?: () => void;
  /** the picture was zoomed or moved */
  onZoom?: (s: number) => void;
}

export class ZoomView {
  readonly wrap: HTMLElement;
  readonly el: HTMLElement;
  /** the zoom and the offset of the element (px of the wrapper) */
  s = 1;
  x = 0;
  y = 0;
  /** the last touch moved (a pinch or a pan): not a tap */
  dragged = false;
  private readonly max: number;
  private readonly onZoom?: (s: number) => void;
  private pointers = new Map<number, { x: number; y: number }>();
  private pinch: { d: number; s: number; mx: number; my: number; x: number; y: number } | null =
    null;

  constructor(
    el: HTMLElement,
    {
      max = 4,
      cls = '',
      wrap: given,
      controls,
      buttons = true,
      pan = true,
      onPinch,
      onZoom,
    }: ZoomOptions = {},
  ) {
    this.el = el;
    this.max = max;
    this.onZoom = onZoom;
    const wrap = given ?? document.createElement('div');
    wrap.classList.add('zoomwrap', ...cls.split(' ').filter(Boolean));
    this.wrap = wrap;
    el.style.transformOrigin = '0 0';
    const btn = (label: string, title: string, fn: () => void) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `btn ghost icon zoom-btn${controls ? '' : ' small'}`;
      b.textContent = label;
      b.title = title;
      b.setAttribute('aria-label', title);
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        fn();
      });
      return b;
    };
    const ctl = document.createElement('div');
    ctl.className = controls ? 'zoom-ctl side' : 'zoom-ctl';
    const mid = () => [wrap.clientWidth / 2, wrap.clientHeight / 2] as const;
    ctl.append(
      btn('+', 'Zoom in', () => this.zoomAt(this.s * 1.6, ...mid())),
      btn('−', 'Zoom out', () => this.zoomAt(this.s / 1.6, ...mid())),
      btn('⟲', 'Reset', () => this.reset()),
    );
    if (!given) wrap.append(el);
    if (buttons) (controls ?? wrap).append(ctl);

    const local = (e: PointerEvent | WheelEvent) => {
      const r = wrap.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    let downAt: { x: number; y: number } | null = null;
    wrap.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('.zoom-ctl')) return;
      // the first finger: any other still in the list was lifted without telling us
      if (e.isPrimary) {
        this.pointers.clear();
        this.pinch = null;
      }
      if (this.pointers.size === 0) {
        this.dragged = false;
        downAt = local(e);
      }
      this.pointers.set(e.pointerId, local(e));
      // the pointer is captured only once it pans or pinches: a tap reaches what is under it
      // (a card of a grid), not the wrapper
      if (this.pointers.size === 2) {
        for (const id of this.pointers.keys()) wrap.setPointerCapture?.(id);
        const [a, b] = [...this.pointers.values()];
        this.pinch = {
          d: Math.hypot(a.x - b.x, a.y - b.y) || 1,
          s: this.s,
          mx: (a.x + b.x) / 2,
          my: (a.y + b.y) / 2,
          x: this.x,
          y: this.y,
        };
        onPinch?.();
      }
    });
    wrap.addEventListener('pointermove', (e) => {
      const prev = this.pointers.get(e.pointerId);
      if (!prev) return;
      const p = local(e);
      this.pointers.set(e.pointerId, p);
      // a drag of more than a few pixels is not a tap
      if (pan && downAt && !this.dragged && Math.hypot(p.x - downAt.x, p.y - downAt.y) > 8) {
        this.dragged = true;
        wrap.setPointerCapture?.(e.pointerId);
      }
      if (this.pinch && this.pointers.size >= 2) {
        const [a, b] = [...this.pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        const s = this.clamp(this.pinch.s * (d / this.pinch.d));
        // keep the point under the fingers' first midpoint under their current midpoint
        const k = s / this.pinch.s;
        this.s = s;
        this.x = mx - (this.pinch.mx - this.pinch.x) * k;
        this.y = my - (this.pinch.my - this.pinch.y) * k;
        this.dragged = true;
        this.apply();
      } else if (pan && this.pointers.size === 1 && this.s > 1) {
        this.x += p.x - prev.x;
        this.y += p.y - prev.y;
        this.apply();
      }
    });
    const up = (e: PointerEvent) => {
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinch = null;
    };
    wrap.addEventListener('pointerup', up);
    wrap.addEventListener('pointercancel', up);
    wrap.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const p = local(e);
        this.zoomAt(this.s * (e.deltaY < 0 ? 1.15 : 1 / 1.15), p.x, p.y);
      },
      { passive: false },
    );
  }

  private clamp = (s: number) => Math.max(1, Math.min(this.max, s));

  /** Zooms to scale `s` keeping the point (x, y) of the wrapper where it is. */
  zoomAt(s: number, x: number, y: number) {
    s = this.clamp(s);
    const k = s / this.s;
    this.x = x - (x - this.x) * k;
    this.y = y - (y - this.y) * k;
    this.s = s;
    this.apply();
  }

  /** The whole picture again. */
  reset() {
    this.zoomAt(1, 0, 0);
  }

  private apply() {
    const w = this.wrap.clientWidth;
    const h = this.wrap.clientHeight;
    // never show anything outside the picture
    this.x = Math.min(0, Math.max(w - w * this.s, this.x));
    this.y = Math.min(0, Math.max(h - h * this.s, this.y));
    this.el.style.transform =
      this.s === 1 ? '' : `translate(${this.x}px, ${this.y}px) scale(${this.s})`;
    this.wrap.classList.toggle('zoomed', this.s > 1);
    this.onZoom?.(this.s);
  }
}
