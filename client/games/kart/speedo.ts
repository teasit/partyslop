/**
 * Vollgas – the speedometer: a needle over a dial that ends where the kart's top speed is. Beyond it
 * lies the red area: it grows along the dial and outwards the longer somebody drives without a
 * mistake, as far as their top speed grows. On the grid it shows the revs, green where the rocket
 * start is.
 */
import { CLEAN_TOP, topSpeed } from '/shared/games/kart/physics.js';
import { REV_GOOD } from '/shared/games/kart/racer.js';

function svg(
  spec: string,
  attrs: Record<string, string | number> = {},
  ...kids: SVGElement[]
): SVGElement {
  const [tag, cls] = spec.split('.');
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  if (cls) el.setAttribute('class', cls);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  el.append(...kids);
  return el;
}

/** the dial: from lower left clockwise to lower right (degrees, 0 = up) */
const FROM = -125;
const SPAN = 250;
/** where on the dial the top speed is, and where the red area can end; a boost goes beyond */
const TOP_AT = 0.7;
const RED_AT = 0.92;
/** the scale and the red area at its widest (of 50) */
const R = 40;
const THICK = 5;
const RED_OUT = 9;

const at = (x: number, r: number): [number, number] => {
  const a = ((FROM + SPAN * x) * Math.PI) / 180;
  return [50 + Math.sin(a) * r, 50 - Math.cos(a) * r];
};
const p = ([x, y]: [number, number]) => `${x.toFixed(2)} ${y.toFixed(2)}`;
/** A piece of the dial from x0 to x1 (0 … 1), between the radii r0 and r1 (at its start) … r2 (at its end). */
function band(x0: number, x1: number, r0: number, r1: number, r2 = r1): string {
  const N = 14;
  const out: string[] = [];
  for (let i = 0; i <= N; i++) out.push(p(at(x0 + ((x1 - x0) * i) / N, r1 + ((r2 - r1) * i) / N)));
  for (let i = N; i >= 0; i--) out.push(p(at(x0 + ((x1 - x0) * i) / N, r0)));
  return `M${out.join('L')}Z`;
}

/** Where a speed is on the dial (0 … 1), `x` in top speeds of the class. */
export const dialAt = (x: number): number =>
  x <= 1
    ? Math.max(0, x) * TOP_AT
    : x <= 1 + CLEAN_TOP
      ? TOP_AT + ((x - 1) / CLEAN_TOP) * (RED_AT - TOP_AT)
      : Math.min(1, RED_AT + (x - 1 - CLEAN_TOP) * 0.4);

export class Speedo {
  readonly el: SVGElement;
  private top: number;
  private red = svg('path.kt-sp-red');
  private good = svg('path.kt-sp-good', { d: band(REV_GOOD[0], REV_GOOD[1], R - THICK, R + 3) });
  private needle = svg('path.kt-sp-needle', { d: 'M48.4 56L50 14L51.6 56Z' });
  private num = svg('text.kt-sp-num', { x: 50, y: 76 });
  private bonus = svg('text.kt-sp-bonus', { x: 50, y: 97 });
  /** what is on the page (it is only touched when something is new) */
  private shown = { x: NaN, kmh: -1, clean: -1, grid: false };

  constructor(fast: boolean) {
    this.top = topSpeed(fast);
    const ticks = Array.from({ length: 8 }, (_, i) => {
      const x = (i / 7) * TOP_AT;
      return `M${p(at(x, R - THICK - 3))}L${p(at(x, R - 1))}`;
    });
    this.el = svg(
      'svg.kt-speedo',
      { viewBox: '0 0 100 100', 'aria-hidden': 'true' },
      svg('circle.kt-sp-back', { cx: 50, cy: 50, r: 49 }),
      svg('path.kt-sp-dial', { d: band(0, TOP_AT, R - THICK, R) }),
      svg('path.kt-sp-ticks', { d: ticks.join('') }),
      this.red,
      this.good,
      this.needle,
      svg('circle.kt-sp-hub', { cx: 50, cy: 50, r: 5 }),
      this.num,
      this.bonus,
    );
  }

  /** `v`: m/s; `clean`: how flawless (0 … 1); `rev`: the revs on the grid (null: it drives). */
  set(v: number, clean: number, rev: number | null) {
    const o = this.shown;
    const grid = rev !== null;
    const x = Math.round((rev ?? dialAt(v / this.top)) * 250) / 250;
    if (x !== o.x)
      this.needle.setAttribute('transform', `rotate(${FROM + SPAN * (o.x = x)} 50 50)`);
    const kmh = Math.round(v * 3.6);
    if (kmh !== o.kmh) this.num.textContent = String((o.kmh = kmh));
    const c = Math.round(clean * 50) / 50;
    if (c !== o.clean) {
      // (a mistake: the red area goes out with a flash)
      this.el.classList.toggle('lost', c === 0 && o.clean > 0.2);
      o.clean = c;
      const end = TOP_AT + (RED_AT - TOP_AT) * Math.max(0.03, c);
      this.red.setAttribute('d', band(TOP_AT, end, R - THICK, R, R + RED_OUT * c));
      this.bonus.textContent = c >= 0.1 ? `+${Math.round(c * CLEAN_TOP * 100)} %` : '';
    }
    if (grid !== o.grid) this.el.classList.toggle('grid', (o.grid = grid));
  }
}
