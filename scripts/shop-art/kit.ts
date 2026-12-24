// Tools for drawing shop items in code (scripts/shop-art.ts): a picture of hex colours with
// rectangles, ellipses, lines and little sprites, all in art pixels.

/** A colour like "#ff80ff"; null erases. */
export type Color = string | null;

/** Bare skin and the wearer's colour: painted by the client (PLAYER_MARKS in shared/items.ts). */
export const SKIN = '#ff80ff';
export const SKIN_SHADE = '#ff00ff';
/** the darkest tone: eyes, outlines, writing */
export const INK = '#1e1a28';

/** Lighter (f > 0) or darker (f < 0). */
export function tint(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `#${[n >> 16, (n >> 8) & 255, n & 255]
    .map((c) => Math.round(f >= 0 ? c + (255 - c) * f : c * (1 + f)))
    .map((c) => c.toString(16).padStart(2, '0'))
    .join('')}`;
}

/** The colour at t (0 … 1) of a gradient, in a few flat steps. */
export function ramp(colors: string[], t: number): string {
  return colors[Math.max(0, Math.min(colors.length - 1, Math.floor(t * colors.length)))];
}

/** The same "random" number (0 … 1) for the same place on every run. */
export function noise(x: number, y: number): number {
  let n = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 2 ** 32;
}

export class Pic {
  readonly w: number;
  readonly h: number;
  readonly d: Color[];
  /** the origin: added to every coordinate that is drawn */
  ox = 0;
  oy = 0;

  constructor(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.d = new Array<Color>(w * h).fill(null);
  }
  origin(x: number, y: number): this {
    this.ox = x;
    this.oy = y;
    return this;
  }
  get(x: number, y: number): Color {
    x += this.ox;
    y += this.oy;
    return x < 0 || y < 0 || x >= this.w || y >= this.h ? null : this.d[y * this.w + x];
  }
  p(x: number, y: number, c: Color) {
    x = Math.round(x) + this.ox;
    y = Math.round(y) + this.oy;
    if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.d[y * this.w + x] = c;
  }
  r(x: number, y: number, w: number, h: number, c: Color) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.p(x + i, y + j, c);
  }
  /** a filled ellipse around the middle (cx, cy) */
  ell(cx: number, cy: number, rx: number, ry: number, c: Color) {
    for (let y = Math.floor(cy - ry); y <= cy + ry; y++)
      for (let x = Math.floor(cx - rx); x <= cx + rx; x++)
        if (((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1) this.p(x, y, c);
  }
  line(x0: number, y0: number, x1: number, y1: number, c: Color, w = 1) {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 1.5));
    for (let i = 0; i <= n; i++)
      this.r(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), w, w, c);
  }
  /** rows of letters; `pal` maps them to colours, everything else is left alone */
  spr(x: number, y: number, rows: string[], pal: Record<string, Color>, flip = false) {
    rows.forEach((row, j) =>
      [...row].forEach((ch, i) => {
        if (ch in pal) this.p(x + (flip ? row.length - 1 - i : i), y + j, pal[ch]);
      }),
    );
  }
  /** recolours what is there already: `fn` gets the place and the colour */
  map(fn: (x: number, y: number, c: string) => Color | undefined) {
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        const c = this.d[y * this.w + x];
        if (!c) continue;
        const n = fn(x - this.ox, y - this.oy, c);
        if (n !== undefined) this.d[y * this.w + x] = n;
      }
  }
  /** the picture turned around, left ↔ right, some of its colours changed */
  mirrored(colors: Record<string, Color> = {}): Pic {
    const o = new Pic(this.w, this.h);
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) o.d[y * this.w + x] = this.d[y * this.w + this.w - 1 - x];
    o.map((_x, _y, c) => colors[c]);
    return o;
  }
}

/** What the art files describe: the pictures of an item and its settings (shared/itemfiles.ts). */
export interface ItemArt {
  id: string;
  de: string;
  en: string;
  /** more settings of the JSON: tier, frames, offset, limb … */
  meta?: Record<string, unknown>;
  /** one picture per frame; arm skins may have none */
  front?: Pic[];
  back?: Pic[];
  /** else drawn from the front picture by scripts/item-views.ts */
  side?: Pic[];
  pattern?: Pic;
}

/** `n` pictures of the same size, painted by `fn(picture, frame)`. */
export function frames(n: number, w: number, h: number, fn: (p: Pic, i: number) => void): Pic[] {
  return Array.from({ length: n }, (_, i) => {
    const p = new Pic(w, h);
    fn(p, i);
    p.origin(0, 0);
    return p;
  });
}
export const pic = (w: number, h: number, fn: (p: Pic) => void) => frames(1, w, h, fn);

// ------------------------------------------------------------------ little things

/** A blossom of 5×5 pixels around (x, y). */
export function flower(p: Pic, x: number, y: number, c: string, mid = '#ffd23f') {
  p.r(x - 1, y - 2, 3, 5, c);
  p.r(x - 2, y - 1, 5, 3, c);
  p.p(x - 1, y + 2, tint(c, -0.2));
  p.p(x + 1, y + 2, tint(c, -0.2));
  p.r(x, y, 1, 1, mid);
}
/** Rows of 3 bits per letter. */
const FONT: Record<string, string> = Object.fromEntries(
  (
    'A25755 B65656 C34443 D65556 E74647 F74644 G34553 H55755 I72227 J11152 K55655 L44447 M57755 ' +
    'N65555 O25552 P65644 R65655 S34216 T72222 U55557 V55552 W55775 X55255 Y55222 Z71247 ' +
    '075557 126227 261247 361216 455711 574616 634652 771222 825252 925316 €36763 !22202 ?61202 %51245'
  )
    .split(' ')
    .map((g) => [g[0], g.slice(1)]),
);
/** Writing in capitals, 3×5 pixels a letter, 4 apart, from the top left corner (x, y) on. */
export function text(p: Pic, x: number, y: number, words: string, c: string) {
  [...words].forEach((ch, i) =>
    [...(FONT[ch] ?? '')].forEach((row, j) => {
      for (let b = 0; b < 3; b++) if (+row & (4 >> b)) p.p(x + i * 4 + b, y + j, c);
    }),
  );
}
/** A bow, 2·s + 3 wide, around (x, y). */
export function bow(p: Pic, x: number, y: number, c: string, s = 4) {
  for (let i = 0; i < s; i++) {
    const h = 1 + Math.ceil(((i + 1) * 3) / s);
    for (const dir of [-1, 1]) {
      p.r(x + dir * (i + 2), y - h + 1, 1, 2 * h - 1, i % 3 === 2 ? tint(c, 0.25) : c);
      p.p(x + dir * (i + 2), y + h - 1, tint(c, -0.3));
    }
  }
  p.r(x - 1, y - 1, 3, 3, tint(c, -0.3));
}
export function heart(p: Pic, x: number, y: number, c: string) {
  p.spr(
    x - 2,
    y - 2,
    ['h.h.', 'hhhhh', '.hhh.', '..h..'].map((r) => r.padEnd(5, '.')),
    { h: c },
  );
  p.p(x + 1, y - 2, c);
  p.p(x + 2, y - 2, null);
}
/** A four-pointed sparkle. */
export function sparkle(p: Pic, x: number, y: number, c = '#ffffff', big = true) {
  p.p(x, y, c);
  if (!big) return;
  for (const [i, j] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ])
    p.p(x + i, y + j, c);
}
