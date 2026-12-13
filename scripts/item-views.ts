// Draws the side and top pictures (<name>.side.png, <name>.top.png) of the built-in shop items
// from their front pictures – a starting point that is then touched up by hand where needed.
// Items that already have a picture for a view keep it (use --force to draw them again).
//
//   node scripts/item-views.ts                 every built-in item (content/shop)
//   node scripts/item-views.ts hat-cowboy …    only these
//   node scripts/item-views.ts --force         overwrite existing side / top pictures
//
// Per slot (the avatar's head is 40 wide from the front, 36 deep from the side, 30 × 26 from above):
//  - hats, hair: from the side squeezed to 36/40; from above the brim (the lower rows' colour)
//    around the crown (the upper rows'), hair with the texture of its top rows
//  - glasses: one lens and the temple from the side, a thin bar from above
//  - outfits, trousers: the middle 14 columns from the side; outfits: the shoulders from above
//  - capes: the outer 6 columns from the side, a cloth on the back from above
//  - boots: from above the toe cap (from the side the front picture is fine)
//  - arms: none (sleeves are drawn along the arm, gadgets keep their picture)
// Animated items (frames in the JSON) keep their frames side by side.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { ROOT } from './build-web.ts';

type RGBA = [number, number, number, number];
interface Pic {
  w: number;
  h: number;
  d: Uint8ClampedArray;
}

const args = process.argv.slice(2);
const force = args.includes('--force');
const only = new Set(args.filter((a) => !a.startsWith('--')));
const SHOP = path.join(ROOT, 'content/shop');

const pic = (w: number, h: number): Pic => ({ w, h, d: new Uint8ClampedArray(w * h * 4) });
const get = (p: Pic, x: number, y: number): RGBA => {
  const i = (y * p.w + x) * 4;
  return [p.d[i], p.d[i + 1], p.d[i + 2], p.d[i + 3]];
};
const put = (p: Pic, x: number, y: number, c: RGBA) => {
  if (x < 0 || y < 0 || x >= p.w || y >= p.h) return;
  p.d.set(c, (y * p.w + x) * 4);
};
const key = (c: RGBA) => c.join(',');
const darker = (c: RGBA, f: number): RGBA => [
  Math.round(c[0] * f),
  Math.round(c[1] * f),
  Math.round(c[2] * f),
  255,
];
const lighter = (c: RGBA, f: number): RGBA => [
  Math.round(c[0] + (255 - c[0]) * f),
  Math.round(c[1] + (255 - c[1]) * f),
  Math.round(c[2] + (255 - c[2]) * f),
  255,
];
const lum = (c: RGBA) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;

/** The most common opaque colour in some rows (outline-dark colours count less). */
function dominant(p: Pic, y0 = 0, y1 = p.h): RGBA | null {
  const n = new Map<string, [RGBA, number]>();
  for (let y = Math.max(0, y0); y < Math.min(p.h, y1); y++)
    for (let x = 0; x < p.w; x++) {
      const c = get(p, x, y);
      if (c[3] < 128) continue;
      const k = key(c);
      const e = n.get(k) ?? [c, 0];
      e[1] += lum(c) < 40 ? 0.2 : 1;
      n.set(k, e);
    }
  let best: [RGBA, number] | null = null;
  for (const e of n.values()) if (!best || e[1] > best[1]) best = e;
  return best ? [best[0][0], best[0][1], best[0][2], 255] : null;
}

/** The outline colour: the most common colour next to transparency. */
function outlineOf(p: Pic): RGBA {
  const n = new Map<string, [RGBA, number]>();
  for (let y = 0; y < p.h; y++)
    for (let x = 0; x < p.w; x++) {
      const c = get(p, x, y);
      if (c[3] < 128) continue;
      const edge =
        x === 0 ||
        y === 0 ||
        x === p.w - 1 ||
        y === p.h - 1 ||
        get(p, x - 1, y)[3] < 128 ||
        get(p, x + 1, y)[3] < 128 ||
        get(p, x, y - 1)[3] < 128 ||
        get(p, x, y + 1)[3] < 128;
      if (!edge) continue;
      const e = n.get(key(c)) ?? [c, 0];
      e[1]++;
      n.set(key(c), e);
    }
  let best: [RGBA, number] | null = null;
  for (const e of n.values()) if (!best || e[1] > best[1]) best = e;
  const c = best?.[0] ?? [20, 12, 28, 255];
  // only a dark edge is an outline
  return lum(c) < 70 ? c : [20, 12, 28, 255];
}

/** Nearest-neighbour squeeze to a width (pixel art stays crisp). */
function squeeze(p: Pic, w: number): Pic {
  const o = pic(w, p.h);
  for (let y = 0; y < p.h; y++)
    for (let x = 0; x < w; x++) put(o, x, y, get(p, Math.floor(((x + 0.5) * p.w) / w), y));
  return o;
}

function crop(p: Pic, x0: number, w: number): Pic {
  const o = pic(w, p.h);
  for (let y = 0; y < p.h; y++) for (let x = 0; x < w; x++) put(o, x, y, get(p, x0 + x, y));
  return o;
}

/**
 * An ellipse seen from above: outline, the fill (or a texture), a light rim at the top-left, a
 * shadow at the bottom-right.
 */
function disc(
  w: number,
  h: number,
  fill: RGBA,
  outline: RGBA,
  texture?: (x: number, y: number) => RGBA | null,
): Pic {
  const o = pic(w, h);
  const cx = (w - 1) / 2;
  const cy = (h - 1) / 2;
  const rx = w / 2;
  const ry = h / 2;
  const inside = (x: number, y: number) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!inside(x, y)) continue;
      const edge = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
      if (edge) {
        put(o, x, y, outline);
        continue;
      }
      let c = texture?.(x, y) ?? fill;
      const u = (x - cx) / rx;
      const v = (y - cy) / ry;
      if (u + v < -0.95) c = lighter(c, 0.25);
      else if (u + v > 0.95) c = darker(c, 0.8);
      put(o, x, y, c);
    }
  return o;
}

/** Draws a picture into another one (opaque pixels only). */
function stamp(dst: Pic, src: Pic, ox: number, oy: number) {
  for (let y = 0; y < src.h; y++)
    for (let x = 0; x < src.w; x++) {
      const c = get(src, x, y);
      if (c[3] >= 128) put(dst, ox + x, oy + y, c);
    }
}

/**
 * Hair from the side: the crown as from the front (squeezed); where the front picture frames the
 * face (hair on both sides, the face free in the middle) the hair goes to the back of the head
 * (left) and the face stays free; a beard (hair in the middle again, below the face) stays at the
 * front (right).
 */
function hairSide(p: Pic): Pic {
  const w = Math.max(1, Math.round((p.w * 36) / 40));
  const s = squeeze(p, w);
  const o = pic(w, p.h);
  const opaque = (x: number, y: number) => get(p, x, y)[3] >= 128;
  const mid = Math.floor(p.w / 2);
  // the hairline: the first row where the middle of the picture is free (the face) after it was
  // covered (spikes and tufts above the hair leave gaps too); the face is at least 8 rows high
  let hairline = p.h;
  let covered = false;
  for (let y = 0; y < p.h; y++) {
    const free = !opaque(mid, y) && !opaque(mid - 1, y);
    if (!free) covered = true;
    else if (covered) {
      hairline = y;
      break;
    }
  }
  if (p.h - hairline < 8) hairline = p.h;
  const third = Math.max(1, Math.floor(p.w / 3));
  const back = Math.ceil(w * 0.5);
  for (let y = 0; y < p.h; y++) {
    if (y < hairline) {
      for (let x = 0; x < w; x++) put(o, x, y, get(s, x, y));
      continue;
    }
    // hair at the sides of the face → the back of the head, textured from the left side hair
    let side = 0;
    for (let x = 0; x < third; x++) if (opaque(x, y)) side++;
    if (side) {
      const n = Math.min(back, Math.max(side * 2, Math.ceil(back * 0.6)));
      for (let x = 0; x < n; x++) {
        const sx = Math.min(third - 1, Math.floor((x * third) / n));
        const c = get(p, sx, y);
        put(o, x, y, c[3] >= 128 ? c : get(p, Math.max(0, third - 1 - sx), y));
      }
    }
    // a beard / the middle again: the whole jaw, the gaps (the mouth) in the beard's colour
    if (opaque(mid, y)) {
      const fill = dominant(p, y, y + 1) ?? get(p, mid, y);
      let x0 = 0;
      while (x0 < w && get(s, x0, y)[3] < 128 && get(o, x0, y)[3] < 128) x0++;
      for (let x = x0; x < w; x++) {
        const c = get(s, x, y);
        if (get(o, x, y)[3] < 128 || c[3] >= 128) put(o, x, y, c[3] >= 128 ? c : fill);
      }
    }
  }
  return o;
}

function side(slot: string, p: Pic): Pic | null {
  switch (slot) {
    case 'hair':
      return hairSide(p);
    case 'hat':
      return squeeze(p, Math.max(1, Math.round((p.w * 36) / 40)));
    case 'glasses': {
      // one lens at the front (right), the temple back to the ear
      const lens = Math.max(3, Math.round(p.w / 3));
      const o = pic(lens + 12, p.h);
      stamp(o, crop(p, p.w - lens, lens), 12, 0);
      const temple = darker(dominant(p) ?? [40, 40, 40, 255], 0.6);
      for (let x = 0; x < 13; x++) put(o, x, Math.min(p.h - 1, 1), temple);
      return o;
    }
    case 'outfit':
    case 'pants': {
      const cw = Math.min(p.w, 14);
      return crop(p, Math.ceil(p.w / 2) - Math.ceil(cw / 2), cw);
    }
    case 'cape':
      return crop(p, 0, Math.min(p.w, 6));
    default:
      return null;
  }
}

function top(slot: string, p: Pic): Pic | null {
  const out = outlineOf(p);
  const main = dominant(p) ?? [128, 128, 128, 255];
  switch (slot) {
    case 'hat': {
      // the brim (the lower rows) around the crown (the upper rows)
      const tw = Math.max(8, Math.round((p.w * 30) / 40));
      const th = Math.max(8, Math.round(Math.min(tw, 36) * 0.85));
      const brim = dominant(p, Math.floor(p.h * 0.7)) ?? main;
      const crown = dominant(p, 0, Math.ceil(p.h * 0.6)) ?? main;
      const o = disc(tw, th, brim, out);
      const cw = Math.max(4, Math.round(Math.min(tw, 30) * 0.62));
      const ch = Math.max(4, Math.round(cw * 0.85));
      const inner = disc(cw, ch, crown, key(brim) === key(crown) ? darker(crown, 0.8) : out);
      stamp(o, inner, Math.round((tw - cw) / 2), Math.round((th - ch) / 2));
      return o;
    }
    case 'hair': {
      // the texture of the top rows, stretched over the head seen from above
      const rows = Math.max(2, Math.ceil(p.h * 0.4));
      return disc(32, 28, main, out, (x, y) => {
        const c = get(p, Math.floor((x * p.w) / 32), Math.floor((y * rows) / 28));
        return c[3] >= 128 && lum(c) > 40 ? c : null;
      });
    }
    case 'glasses': {
      const o = pic(Math.min(p.w, 32), 2);
      const c = darker(main, 0.7);
      for (let x = 0; x < o.w; x++) for (let y = 0; y < 2; y++) put(o, x, y, c);
      return o;
    }
    case 'outfit':
      return disc(Math.max(p.w, 40), 14, dominant(p, 0, Math.ceil(p.h / 3)) ?? main, out);
    case 'cape':
      return disc(
        Math.max(12, Math.round(p.w * 0.8)),
        Math.max(6, Math.round(p.h / 3)),
        main,
        out,
      );
    case 'boots':
      return disc(8, 10, main, out);
    default:
      return null;
  }
}

async function load(file: string): Promise<Pic> {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { w: info.width, h: info.height, d: new Uint8ClampedArray(data) };
}

async function save(file: string, frames: Pic[]) {
  const w = frames.reduce((s, f) => s + f.w, 0);
  const h = Math.max(...frames.map((f) => f.h));
  const o = pic(w, h);
  let x = 0;
  for (const f of frames) {
    // every frame the same width (the client splits the strip evenly)
    stamp(o, f, x, 0);
    x += f.w;
  }
  await sharp(Buffer.from(o.d), { raw: { width: w, height: h, channels: 4 } })
    .png()
    .toFile(file);
}

const SLOT_OF: Record<string, string> = {
  hut: 'hat',
  frisur: 'hair',
  brille: 'glasses',
  kleidung: 'outfit',
  hose: 'pants',
  arme: 'arms',
  umhang: 'cape',
  schuhe: 'boots',
};

let written = 0;
for (const dir of fs.readdirSync(SHOP)) {
  const slot = SLOT_OF[dir];
  if (!slot || slot === 'arms') continue;
  for (const file of fs.readdirSync(path.join(SHOP, dir))) {
    const m = file.match(/^([\w-]+)\.png$/);
    if (!m) continue;
    const id = m[1];
    if (only.size && !only.has(id)) continue;
    const json = path.join(SHOP, dir, `${id}.json`);
    const meta = fs.existsSync(json) ? JSON.parse(fs.readFileSync(json, 'utf8')) : {};
    const n = Math.max(1, meta.frames || 1);
    const strip = await load(path.join(SHOP, dir, file));
    const fw = Math.floor(strip.w / n);
    const frames = Array.from({ length: n }, (_, i) => crop(strip, i * fw, fw));
    for (const [view, make] of [
      ['side', side],
      ['top', top],
    ] as const) {
      const dest = path.join(SHOP, dir, `${id}.${view}.png`);
      if (fs.existsSync(dest) && !force) continue;
      const out = frames.map((f) => make(slot, f));
      if (out.some((f) => !f)) continue;
      await save(dest, out as Pic[]);
      written++;
    }
  }
}
console.log(`[item-views] ${written} pictures written`);
