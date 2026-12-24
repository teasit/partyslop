// Pictures of the side-view kit (shared/backdrops/), drawn in Node – no browser needed:
//
//   node scripts/backdrop-sheet.ts                   every theme → shots/backdrops/backdrop-<id>.png,
//                                                    and terrain.png, platforms.png
//   node scripts/backdrop-sheet.ts meadow reef       these themes
//   node scripts/backdrop-sheet.ts --terrain         only the materials and fluids
//   node scripts/backdrop-sheet.ts --platforms       only the platform pieces
//   node scripts/backdrop-sheet.ts meadow --bare     without ground and things in front
//   node scripts/backdrop-sheet.ts meadow --x 300 --t 2.5   camera (px), time (s)
//   node scripts/backdrop-sheet.ts --docs            → docs/dev/models/*.webp (the catalogue)
//
// A theme's picture is a game's screen of 640 × 360 art pixels, doubled: the layers, its ground, its
// fluid and its platforms, and a few models as side sprites to compare the look with.
import fs from 'node:fs';
import path from 'node:path';
import sharp, { type OverlayOptions } from 'sharp';
import { buildBackdrop, renderBackdrop, type BackdropTheme } from '../shared/backdrops/backdrop.ts';
import { FLUIDS, paintFluid } from '../shared/backdrops/fluids.ts';
import { TERRAINS } from '../shared/backdrops/materials.ts';
import { motesAt } from '../shared/backdrops/motes.ts';
import { Raster, hash2, hashSeed } from '../shared/backdrops/paint.ts';
import {
  PIECES,
  STYLES,
  piece,
  type PieceId,
  type StyleId,
} from '../shared/backdrops/platforms.ts';
import { paintTerrain } from '../shared/backdrops/terrain.ts';
import { BACKDROPS } from '../shared/backdrops/themes/index.ts';
import { bakeSprite } from '../shared/models/bake.ts';
import type { Model } from '../shared/models/model.ts';
import {
  barrel,
  chest,
  crate,
  flag as pennant,
  lantern,
  signpost,
} from '../shared/models/packs/basics.ts';

const argv = process.argv.slice(2);
const flag = (name: string) => argv.includes(`--${name}`);
const option = (name: string) => {
  const i = argv.indexOf(`--${name}`);
  return i < 0 ? undefined : argv[i + 1];
};
const values = new Set(['x', 't'].map(option));
const want = argv.filter((a) => !a.startsWith('--') && !values.has(a));
const docs = flag('docs');
const OUT = docs ? 'docs/dev/models' : 'shots/backdrops';
const EXT = docs ? 'webp' : 'png';
const cameraX = Number(option('x') ?? 0);
const time = Number(option('t') ?? 1);
fs.mkdirSync(OUT, { recursive: true });

const [W, H] = [640, 360];
const img = (r: Raster) =>
  sharp(Buffer.from(r.data.buffer, r.data.byteOffset, r.data.byteLength), {
    raw: { width: r.w, height: r.h, channels: 4 },
  });
const esc = (s: string) => s.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`);

/** Draws a picture over another one. */
function over(
  out: Raster,
  src: { w: number; h: number; data: ArrayLike<number> },
  x0: number,
  y0: number,
) {
  for (let y = 0; y < src.h; y++)
    for (let x = 0; x < src.w; x++) {
      const i = (y * src.w + x) * 4;
      const a = src.data[i + 3];
      if (a)
        out.blend(
          Math.round(x0) + x,
          Math.round(y0) + y,
          (src.data[i] << 16) | (src.data[i + 1] << 8) | src.data[i + 2],
          a / 255,
        );
    }
}

async function save(name: string, r: Raster) {
  const file = path.join(OUT, `${name}.${EXT}`);
  const big = img(r).resize(r.w * 2, r.h * 2, { kernel: 'nearest' });
  await (docs ? big.webp({ lossless: true, effort: 6 }) : big.png()).toFile(file);
  console.log(file);
}

/** things that lie about, things that stand */
const THINGS = [crate, barrel, chest];
const POSTS = [lantern, signpost, lantern];

/** A screen of a game that uses this theme. */
function screen(theme: BackdropTheme): Raster {
  const out = renderBackdrop(buildBackdrop(theme, { w: W, h: H }), { x: cameraX, t: time });
  if (flag('bare')) return out;
  const seed = hashSeed(theme.id) % 97;
  const style = theme.platforms as StyleId;

  // the ground: two banks, a pool between them, an islet above
  const solid = new Uint8Array(W * H);
  const pool = new Uint8Array(W * H);
  const LEVEL = 312;
  const step = (x: number, at: number, len: number) => {
    const f = Math.max(0, Math.min(1, (x - at) / len));
    return f * f * (3 - 2 * f);
  };
  const ground = (x: number) =>
    294 +
    Math.sin(x / 47 + seed) * 2.2 +
    step(x, 236, 44) * 58 -
    step(x, 372, 40) * 72 +
    step(x, 560, 50) * 8;
  // under water there is no pool
  const dry = theme.motes?.kind !== 'bubbles';
  for (let x = 0; x < W; x++)
    for (let y = 0; y < H; y++) {
      const isle = Math.hypot(
        (x - 176) / 44,
        (y - 214) / (y < 214 ? 5 : 20 + hash2(x >> 3, 5) * 3),
      );
      if (y >= ground(x) || isle < 1) solid[y * W + x] = 1;
      else if (dry && y >= LEVEL && x > 200 && x < 460) pool[y * W + x] = 1;
    }
  const at = (id: PieceId, x: number, y: number, o = {}, frame = 0) =>
    over(out, piece(style, id, o).frames[frame], x, y);
  at('ladder', 440, 196, { m: 6 });
  at('ledge', 456, 196, { n: 4 });
  at('oneway', 292, 212, { n: 4 });
  at('mover', 300, 262, { n: 3 }, 1);
  over(out, paintFluid(pool, W, H, FLUIDS[theme.fluid], { frame: 3 }, solid), 0, 0);
  over(out, paintTerrain(solid, W, H, TERRAINS[theme.terrain], seed), 0, 0);
  const put = (m: Model, x: number, y: number, variant = 0) => {
    const s = bakeSprite(m, { view: 'side', variant });
    over(out, s, x - s.ax, y - s.ay);
  };
  const top = (x: number) => Math.ceil(ground(x));
  const first = seed % 3;
  put(THINGS[first], 60, top(60) + 1);
  put(POSTS[first], 112, top(112) + 1);
  put(pennant, 176, 210);
  put(THINGS[(first + 1) % 3], 500, 197);
  at('spring', 560, top(568) - 31);
  at('spikes', 596, top(612) - 15, { n: 2 });

  if (theme.motes)
    for (const m of motesAt(theme.motes, W, H, time, cameraX)) {
      for (let j = 0; j < m.h; j++)
        for (let i = 0; i < m.w; i++) out.blend(m.x + i, m.y + j, m.color, m.a);
    }
  return out;
}

/** Cells with a name under each: the catalogue pages. */
async function sheet(
  name: string,
  cols: number,
  cells: { r: Raster; label: string }[],
  bg: string,
) {
  const [cw, ch] = [cells[0].r.w * 2 + 12, cells[0].r.h * 2 + 30];
  const layers: OverlayOptions[] = [];
  for (const [i, c] of cells.entries()) {
    const [left, top] = [(i % cols) * cw + 6, Math.floor(i / cols) * ch + 4];
    const [w, h] = [c.r.w * 2, c.r.h * 2];
    layers.push({
      input: await img(c.r).resize(w, h, { kernel: 'nearest' }).png().toBuffer(),
      left,
      top,
    });
    const text = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="24"><text x="4" y="17" font-family="sans-serif" font-size="15" font-weight="700" fill="#f4f0ff">${esc(c.label)}</text></svg>`;
    layers.push({ input: Buffer.from(text), left, top: top + h });
  }
  const file = path.join(OUT, `${name}.${EXT}`);
  const page = sharp({
    create: {
      width: cw * cols,
      height: Math.ceil(cells.length / cols) * ch + 4,
      channels: 3,
      background: bg,
    },
  }).composite(layers);
  await (docs ? page.webp({ lossless: true, effort: 6 }) : page.png()).toFile(file);
  console.log(file);
}

async function terrainSheet() {
  const [w, h] = [200, 120];
  const cells = Object.values(TERRAINS).map((m) => {
    const theme = Object.values(BACKDROPS).find((t) => t.terrain === m.id);
    const mask = new Uint8Array(w * h);
    for (let x = 0; x < w; x++)
      for (let y = 0; y < h; y++) {
        const top = 24 + Math.sin(x / 30) * 8 + Math.sin(x / 9) * 1.5;
        const cave = Math.hypot((x - 146) / 26, (y - 62) / 13) < 1;
        mask[y * w + x] = y > top && !cave ? 1 : 0;
      }
    const r = new Raster(w, h);
    r.rect(0, 0, w, h, theme ? theme.haze : 0x8ab0d8);
    // darker inside the cave
    r.shade(110, 45, 72, 34, 0x140c2c, 0.45);
    over(r, paintTerrain(mask, w, h, m, 22), 0, 0);
    return { r, label: `${m.id} – ${m.title}` };
  });
  await sheet('terrain', 5, cells, '#2a2140');
  const fluids = Object.values(FLUIDS).map((f) => {
    const theme = Object.values(BACKDROPS).find((t) => t.fluid === f.id)!;
    const solid = new Uint8Array(w * 72);
    const pool = new Uint8Array(w * 72);
    for (let x = 0; x < w; x++)
      for (let y = 0; y < 72; y++) {
        const g = 60 - Math.max(0, Math.abs(x - w / 2) - 68) * 1.7;
        if (y > g) solid[y * w + x] = 1;
        else if (y >= 24) pool[y * w + x] = 1;
      }
    const r = new Raster(w, 72);
    r.rect(0, 0, w, 72, theme.haze);
    over(r, paintFluid(pool, w, 72, f, { frame: 5 }, solid), 0, 0);
    over(r, paintTerrain(solid, w, 72, TERRAINS[theme.terrain], 5), 0, 0);
    return { r, label: `${f.id} – ${f.title}` };
  });
  await sheet('fluids', 4, fluids, '#2a2140');
}

async function platformSheet() {
  const cells = Object.values(STYLES).map((s) => {
    const r = new Raster(316, 172);
    r.rect(0, 0, r.w, r.h, 0x4a5a98);
    const at = (id: PieceId, x: number, y: number, o = {}, frame = 0) =>
      over(r, piece(s.id, id, o).frames[frame], x, y);
    at('ledge', 6, 8, { n: 5 });
    at('ledge', 92, 8, { n: 1 });
    at('block', 114, 8);
    at('block', 136, 8, { n: 2, m: 2 });
    at('oneway', 6, 34, { n: 3 });
    at('oneway', 60, 34, { n: 1 });
    at('mover', 6, 56, { n: 3 }, 0);
    at('mover', 62, 56, { n: 2 }, 1);
    at('bridge', 6, 84, { n: 6 });
    at('spikes', 6, 112, { n: 4 });
    at('button', 80, 112, {}, 0);
    at('button', 100, 112, {}, 1);
    for (let i = 0; i < 3; i++) at('spring', 6 + i * 22, 134, {}, i);
    at('ladder', 180, 8, { m: 4 });
    at('pillar', 204, 8, { m: 4 });
    at('chain', 226, 8, { m: 4 });
    for (let i = 0; i < 5; i++) at('door', 122 + i * 38, 86, {}, i);
    at('ledge', 116, 134, { n: 12 });
    at('ledge', 250, 14, { n: 2, scale: 2 });
    at('spikes', 250, 48, { n: 2, scale: 2 });
    return { r, label: `${s.id} – ${s.title}` };
  });
  await sheet('platforms', 2, cells, '#2a2140');
  console.log(Object.keys(PIECES).join(' '));
}

const parts = flag('terrain') || flag('platforms');
if (!parts || want.length)
  for (const id of want.length ? want : Object.keys(BACKDROPS)) {
    if (!BACKDROPS[id]) throw new Error(`no theme ${id}: ${Object.keys(BACKDROPS).join(' ')}`);
    await save(`backdrop-${id}`, screen(BACKDROPS[id]));
  }
if (flag('terrain') || (!parts && !want.length)) await terrainSheet();
if (flag('platforms') || (!parts && !want.length)) await platformSheet();
