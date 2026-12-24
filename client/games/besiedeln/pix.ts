/**
 * The pixels of the island: a picture in memory, one 32-bit number (ABGR) per pixel.
 *
 * The island is a few hundred tiny sprites of flat colours. Copying them here costs a few memory
 * writes each; as calls of a 2D canvas they were most of the frame's time. The finished picture
 * goes to the canvas in one piece (`putImageData`), so the canvas never holds a half-drawn one.
 *
 * (`Raster` in shared/raster.ts paints pictures that are kept; this one is painted anew for every
 * step of the animation, so it only knows whole pixels, rectangles and sprites.)
 */

/** '#rrggbb' → a pixel; `a`: its opacity 0 … 1 */
export function pack(hex: string, a = 1): number {
  const n = parseInt(hex.slice(1), 16);
  return ((Math.round(a * 255) << 24) | ((n & 255) << 16) | (n & 0xff00) | ((n >> 16) & 255)) >>> 0;
}

/** `c` over `under` with opacity k / 256; nothing under it: `c`, that much see-through. */
function mix(under: number, c: number, k: number): number {
  if (under >>> 24 === 0) return (((k * 255) >> 8) << 24) | (c & 0xffffff);
  const l = 256 - k;
  // two channels at once, each has 8 bits of room above it
  const rb = (Math.imul(under & 0xff00ff, l) + Math.imul(c & 0xff00ff, k) + 0x800080) >>> 8;
  const g = (Math.imul(under & 0xff00, l) + Math.imul(c & 0xff00, k) + 0x8000) >>> 8;
  return (under & 0xff000000) | (rb & 0xff00ff) | (g & 0xff00);
}

export class Pix {
  readonly width: number;
  readonly height: number;
  readonly data: Uint32Array;
  /** like a canvas's globalAlpha: everything is drawn with this opacity */
  alpha = 1;
  /** nothing is drawn from this row down (the kraken's waterline) */
  bottom: number;

  constructor(width: number, height: number, data = new Uint32Array(width * height)) {
    this.width = width;
    this.height = height;
    this.data = data;
    this.bottom = height;
  }

  /** The pixel at `i` (inside the picture). */
  dot(i: number, c: number) {
    const k = Math.round(this.alpha * (c >>> 24) * (256 / 255));
    if (k >= 256) this.data[i] = c;
    else if (k > 0) this.data[i] = mix(this.data[i], c, k);
  }

  /** A filled rectangle at whole pixels. */
  rect(x: number, y: number, w: number, h: number, c: number) {
    const k = Math.round(this.alpha * (c >>> 24) * (256 / 255));
    if (k <= 0) return;
    const { data, width } = this;
    const x0 = Math.max(0, x);
    const x1 = Math.min(width, x + w);
    const y1 = Math.min(this.bottom, y + h);
    for (let yy = Math.max(0, y); yy < y1; yy++) {
      const end = yy * width + x1;
      for (let i = yy * width + x0; i < end; i++) data[i] = k >= 256 ? c : mix(data[i], c, k);
    }
  }

  /** A sprite (its pixels are solid or empty) with its corner at a whole pixel. */
  draw(src: Pix, x: number, y: number) {
    const k = Math.round(this.alpha * 256);
    if (k <= 0) return;
    const { data, width } = this;
    const s = src.data;
    const x0 = Math.max(0, -x);
    const x1 = Math.min(src.width, width - x);
    const y1 = Math.min(src.height, this.bottom - y);
    for (let sy = Math.max(0, -y); sy < y1; sy++) {
      const from = sy * src.width;
      const to = (y + sy) * width + x;
      for (let sx = x0; sx < x1; sx++) {
        const c = s[from + sx];
        if (c) data[to + sx] = k >= 256 ? c : mix(data[to + sx], c, k);
      }
    }
  }

  /** Mirrored left ↔ right. */
  flipped(): Pix {
    const { width: w, height: h } = this;
    const out = new Pix(w, h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) out.data[y * w + x] = this.data[y * w + w - 1 - x];
    return out;
  }

  /** `scale` times as large in the middle of a new canvas of `w` × `h` pixels of this picture. */
  toCanvas(scale: number, w = this.width, h = this.height): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = w * scale;
    c.height = h * scale;
    // on the CPU: these become image URLs
    const g = c.getContext('2d', { willReadFrequently: true })!;
    const img = g.createImageData(c.width, c.height);
    const to = new Uint32Array(img.data.buffer);
    const ox = Math.floor((w - this.width) / 2) * scale;
    const oy = Math.floor((h - this.height) / 2) * scale;
    for (let y = 0; y < this.height * scale; y++)
      for (let x = 0; x < this.width * scale; x++)
        to[(oy + y) * c.width + ox + x] =
          this.data[Math.floor(y / scale) * this.width + Math.floor(x / scale)];
    g.putImageData(img, 0, 0);
    return c;
  }
}
