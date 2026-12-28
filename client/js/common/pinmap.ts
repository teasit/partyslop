/**
 * A picture with pins on it – a world map, a wimmel picture. Positions are fractions (0..1) of the
 * picture, as the server sends and checks them.
 *
 * TV: the whole picture, fitted into its parent. Phone and PC (`interactive`): drag to pan, pinch,
 * wheel or `zoom()` to zoom, a tap calls `onPin` (the game shows the pin with `setPin`). Markers
 * and the pin keep their size at every zoom. `over` is an SVG above the picture (lines, a hint
 * circle …), its units are the picture's pixels.
 *
 *   const map = new PinMap({ url, width, height, interactive: true, onPin: (xy) => map.setPin(xy) });
 *   const box = useMount<HTMLDivElement>(map.el);   // … map.destroy() at the end
 *
 * CSS `.pm*` in pixel.css; `cls` is the game's own class of `el`. To zoom a canvas without pins:
 * ./zoom.ts.
 */
import { clear, h } from './dom.js';

export type XY = [number, number];

export interface PinMapOptions {
  url: string;
  /** size of the picture (only their ratio counts, and the units of `over`) */
  width: number;
  height: number;
  cls?: string;
  interactive?: boolean;
  onPin?: (xy: XY) => void;
  maxZoom?: number;
  /** interactive: start as high as the box (a picture wider than a phone), not as wide */
  startHigh?: boolean;
  /**
   * interactive: draws the part that is in view, sharper than the picture. Called when a zoomed
   * picture comes to rest (and by `redraw()`); while it moves, the last drawing moves with it.
   */
  detail?: (c: CanvasRenderingContext2D, view: PinMapView) => void;
}

/** What `detail` draws: one unit of the canvas is a CSS pixel, 0/0 the corner of the view. */
export interface PinMapView {
  /** size of the view */
  width: number;
  height: number;
  /** where the picture's corner is, and how wide the whole picture is at this zoom */
  x: number;
  y: number;
  full: number;
  scale: number;
}

/** px a finger may move in a tap */
const TAP_SLOP = 8;
/** ms without a movement until the detail is drawn */
const REST_MS = 90;

export class PinMap {
  el: HTMLElement;
  over = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  private inner: HTMLElement;
  private markers = h('div.pm-markers');
  private pin: HTMLElement | null = null;
  private o: PinMapOptions;
  private aspect: number;
  private scale = 1;
  private tx = 0;
  private ty = 0;
  private started = false;
  private refit = 0;
  private ro: ResizeObserver;
  private sharp: HTMLCanvasElement | null = null;
  private rest: ReturnType<typeof setTimeout> | undefined;

  constructor(o: PinMapOptions) {
    this.o = o;
    this.aspect = o.width / o.height;
    this.over.setAttribute('class', 'pm-over');
    this.over.setAttribute('viewBox', `0 0 ${o.width} ${o.height}`);
    this.over.setAttribute('preserveAspectRatio', 'none');
    this.inner = h(
      'div.pm-inner',
      { style: { aspectRatio: String(this.aspect) } },
      h('img.pm-img', { src: o.url, alt: '', draggable: 'false' }),
      o.detail && (this.sharp = h('canvas.pm-sharp', { hidden: true })),
      this.over,
      this.markers,
    );
    this.el = h('div.pm', this.inner);
    if (o.cls) this.el.classList.add(o.cls);
    if (o.interactive) this.listen();
    // a new size of the box → fit again, a frame later: fitting resizes the picture, which is
    // observed itself (and maybe its box with it) – a size changed inside the callback that cannot
    // be measured again in the same frame is a page error, "ResizeObserver loop completed with
    // undelivered notifications" (seen now and then in the TV previews on a slow machine)
    this.ro = new ResizeObserver(() => {
      if (o.interactive) this.fit();
      this.apply();
      if (!this.refit && !o.interactive)
        this.refit = requestAnimationFrame(() => {
          this.refit = 0;
          this.fit();
          this.apply();
        });
    });
    this.ro.observe(this.el);
    this.refit = requestAnimationFrame(() => {
      this.refit = 0;
      if (this.el.parentElement && !o.interactive) this.ro.observe(this.el.parentElement);
      this.fit();
    });
  }

  // ------------------------------------------------------------------ pins

  setPin(xy: XY | null) {
    this.pin?.remove();
    this.pin = xy && this.place(h('div.pm-pin'), xy);
  }

  /** A marker (face, flag …) at xy; `cls`: its classes ('pop-in' pops its content). */
  addMarker(xy: XY, node: Node, cls = ''): HTMLElement {
    // pop-in animates `transform`, which positions the marker: it goes on an inner box
    const parts = cls.split(' ').filter(Boolean);
    const m = h('div.pm-marker', parts.includes('pop-in') ? h('div.pop-in', node) : node);
    m.classList.add(...parts.filter((c) => c !== 'pop-in'));
    return this.place(m, xy);
  }

  /** Takes the markers and the pin away (`over` is the game's). */
  clearMarkers() {
    clear(this.markers);
    this.pin = null;
  }

  private place(node: HTMLElement, [x, y]: XY) {
    node.style.left = `${x * 100}%`;
    node.style.top = `${y * 100}%`;
    this.markers.append(node);
    return node;
  }

  // ------------------------------------------------------------------ zoom

  /** Zooms by a factor around the middle (the + and − buttons). */
  zoom(f: number) {
    this.zoomAt(f, this.el.clientWidth / 2, this.el.clientHeight / 2);
  }

  /** Shows a point in the middle at this zoom. */
  focus([x, y]: XY, scale: number) {
    this.scale = this.clamp(scale);
    this.tx = this.el.clientWidth / 2 - x * this.inner.clientWidth * this.scale;
    this.ty = this.el.clientHeight / 2 - y * this.inner.clientHeight * this.scale;
    this.started = true;
    this.apply();
  }

  /** Draws the detail anew (its data has come). */
  redraw() {
    const { el, inner, sharp, scale } = this;
    clearTimeout(this.rest);
    if (!sharp) return;
    const [width, height] = [el.clientWidth, el.clientHeight];
    const full = inner.clientWidth * scale;
    sharp.hidden = scale <= 1 || !width || !height;
    if (sharp.hidden) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    sharp.width = Math.round(width * dpr);
    sharp.height = Math.round(height * dpr);
    // it lies in the picture, which is moved and scaled: exactly over the frame for now
    sharp.style.width = `${width / scale}px`;
    sharp.style.height = `${height / scale}px`;
    sharp.style.left = `${-this.tx / scale}px`;
    sharp.style.top = `${-this.ty / scale}px`;
    const c = sharp.getContext('2d')!;
    c.scale(dpr, dpr);
    this.o.detail!(c, { width, height, x: this.tx, y: this.ty, full, scale });
  }

  destroy() {
    clearTimeout(this.rest);
    this.ro.disconnect();
    cancelAnimationFrame(this.refit);
  }

  private clamp(s: number) {
    return Math.max(1, Math.min(this.o.maxZoom ?? 8, s));
  }

  private apply() {
    // the picture stays inside the frame; smaller than it: in the middle
    const inside = (at: number, frame: number, size: number) =>
      size < frame ? (frame - size) / 2 : Math.min(0, Math.max(frame - size, at));
    const { el, inner, scale } = this;
    this.tx = inside(this.tx, el.clientWidth, inner.clientWidth * scale);
    this.ty = inside(this.ty, el.clientHeight, inner.clientHeight * scale);
    inner.style.transform = `translate(${this.tx}px, ${this.ty}px) scale(${scale})`;
    el.style.setProperty('--zoom', String(scale));
    if (!this.sharp) return;
    clearTimeout(this.rest);
    this.rest = setTimeout(() => this.redraw(), REST_MS);
  }

  private zoomAt(f: number, cx: number, cy: number) {
    const s = this.clamp(this.scale * f);
    this.tx = cx - ((cx - this.tx) * s) / this.scale;
    this.ty = cy - ((cy - this.ty) * s) / this.scale;
    this.scale = s;
    this.apply();
  }

  private fit() {
    const { el, aspect } = this;
    if (this.o.interactive) {
      if (!this.o.startHigh || this.started || !el.clientWidth || !el.clientHeight) return;
      this.started = true;
      this.zoom(Math.max(1, (el.clientHeight * aspect) / el.clientWidth));
      return;
    }
    const w = el.parentElement?.clientWidth;
    const hh = el.parentElement?.clientHeight;
    if (!w || !hh) return;
    const width = Math.min(w, hh * aspect);
    el.style.width = `${width}px`;
    el.style.height = `${width / aspect}px`;
  }

  private listen() {
    const { el, inner } = this;
    el.classList.add('interactive');
    const pts = new Map<number, XY>();
    let moved = 0;
    let pinch: { d: number; s: number } | null = null;
    const spread = () => {
      const [a, b] = [...pts.values()];
      return {
        d: Math.hypot(a[0] - b[0], a[1] - b[1]),
        x: (a[0] + b[0]) / 2,
        y: (a[1] + b[1]) / 2,
      };
    };
    const zoomTo = (f: number, x: number, y: number) => {
      const r = el.getBoundingClientRect();
      this.zoomAt(f, x - r.left, y - r.top);
    };
    el.addEventListener('pointerdown', (e) => {
      el.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      moved = 0;
      if (pts.size === 2) pinch = { d: spread().d, s: this.scale };
    });
    el.addEventListener('pointermove', (e) => {
      const prev = pts.get(e.pointerId);
      if (!prev) return;
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 2 && pinch) {
        const { d, x, y } = spread();
        zoomTo((pinch.s * d) / pinch.d / this.scale, x, y);
        moved = 99;
        return;
      }
      const dx = e.clientX - prev[0];
      const dy = e.clientY - prev[1];
      this.tx += dx;
      this.ty += dy;
      moved += Math.abs(dx) + Math.abs(dy);
      this.apply();
    });
    el.addEventListener('pointerup', (e) => {
      const was = pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (!was || moved > TAP_SLOP || pts.size) return;
      const r = inner.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width;
      const y = (e.clientY - r.top) / r.height;
      if (x >= 0 && x <= 1 && y >= 0 && y <= 1) this.o.onPin?.([x, y]);
    });
    el.addEventListener('pointercancel', (e) => {
      pts.delete(e.pointerId);
      pinch = null;
    });
    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        zoomTo(e.deltaY < 0 ? 1.25 : 0.8, e.clientX, e.clientY);
      },
      { passive: false },
    );
  }
}
