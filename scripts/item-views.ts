// Draws the side and top pictures (<name>.side.png, <name>.top.png) of the built-in shop items
// from their front and back pictures (shared/avatar/views.ts), then what scripts/shop-art/sides.ts
// draws on top of that by hand. Items that already have a picture for a view keep it (use --force
// to draw them again).
//
//   node scripts/item-views.ts                 every built-in item (content/shop)
//   node scripts/item-views.ts hat-cowboy …    only these
//   node scripts/item-views.ts --side …        only the side pictures
//   node scripts/item-views.ts --force         overwrite existing side / top pictures (also those
//                                              that scripts/shop-art.ts brings along)
//
// Arms get none (sleeves are drawn along the arm, gadgets keep their picture), boots neither from
// the side (the front picture, turned to the right). Animated items (frames in the JSON) keep their
// frames side by side.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { ROOT } from './build-web.ts';
import {
  cropPx,
  mirrorPx,
  pixels,
  sideOf,
  stampPx,
  topOf,
  type Pixels,
} from '../shared/avatar/views.ts';
import { SLOT_FOLDERS, type Slot } from '../shared/items.ts';
import { SIDES } from './shop-art/sides.ts';
import { Pic } from './shop-art/kit.ts';

const args = process.argv.slice(2);
const force = args.includes('--force');
const sideOnly = args.includes('--side');
const only = new Set(args.filter((a) => !a.startsWith('--')));
const SHOP = path.join(ROOT, 'content/shop');

function toPic(p: Pixels): Pic {
  const o = new Pic(p.w, p.h);
  for (let i = 0; i < p.w * p.h; i++) {
    const [r, g, b, a] = p.d.subarray(i * 4, i * 4 + 4);
    const hex = [r, g, b, ...(a < 255 ? [a] : [])].map((c) => c.toString(16).padStart(2, '0'));
    if (a) o.d[i] = `#${hex.join('')}`;
  }
  return o;
}
function toPixels(p: Pic): Pixels {
  const o = pixels(p.w, p.h);
  p.d.forEach((c, i) => {
    if (c) o.d.set(Buffer.from(c.slice(1).padEnd(8, 'f'), 'hex'), i * 4);
  });
  return o;
}

async function load(file: string): Promise<Pixels> {
  const { data, info } = await sharp(file)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { w: info.width, h: info.height, d: new Uint8ClampedArray(data) };
}

async function save(file: string, frames: Pixels[]) {
  const w = frames.reduce((s, f) => s + f.w, 0);
  const h = Math.max(...frames.map((f) => f.h));
  const o = pixels(w, h);
  let x = 0;
  for (const f of frames) {
    // every frame the same width (the client splits the strip evenly)
    stampPx(o, f, x, 0);
    x += f.w;
  }
  await sharp(Buffer.from(o.d), { raw: { width: w, height: h, channels: 4 } })
    .png()
    .toFile(file);
}

/** The frames of a picture of an item; null: it has none. */
async function framesOf(file: string, n: number): Promise<Pixels[] | null> {
  if (!fs.existsSync(file)) return null;
  const strip = await load(file);
  const w = Math.floor(strip.w / n);
  return Array.from({ length: n }, (_, i) => cropPx(strip, i * w, w));
}

/** The side of one frame, with its touch-ups. */
function sideArt(id: string, slot: Slot, front: Pixels, back: Pixels, frame: number) {
  const made = sideOf(slot, front, back);
  const touch = SIDES[id];
  if (!made || !touch) return made;
  const p = toPic(made);
  return toPixels(touch(p, { front: toPic(front), back: toPic(back), frame }) ?? p);
}

let written = 0;
for (const [slot, dir] of Object.entries(SLOT_FOLDERS) as [Slot, string][]) {
  if (slot === 'arms') continue;
  for (const file of fs.readdirSync(path.join(SHOP, dir))) {
    const id = file.match(/^([\w-]+)\.json$/)?.[1];
    if (!id || (only.size && !only.has(id))) continue;
    const at = path.join(SHOP, dir, id);
    const meta = JSON.parse(fs.readFileSync(`${at}.json`, 'utf8'));
    const n = Math.max(1, meta.frames || 1);
    const front = await framesOf(`${at}.png`, n);
    if (!front) continue;
    const back = (await framesOf(`${at}.back.png`, n)) ?? front.map(mirrorPx);
    const views = {
      side: () => (slot === 'boots' ? [] : front.map((f, i) => sideArt(id, slot, f, back[i], i))),
      top: () => front.map((f) => topOf(slot, f)),
    };
    for (const view of sideOnly ? (['side'] as const) : (['side', 'top'] as const)) {
      const dest = `${at}.${view}.png`;
      if (fs.existsSync(dest) && !force) continue;
      const out = views[view]().filter((p) => p !== null);
      if (out.length !== n) continue;
      await save(dest, out);
      written++;
    }
  }
}
console.log(`[item-views] ${written} pictures written`);
