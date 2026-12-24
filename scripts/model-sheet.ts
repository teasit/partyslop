// Contact sheets of the model packs (shared/models/packs/), drawn in Node – no browser needed:
//
//   node scripts/model-sheet.ts                      every pack → shots/models/<pack>.png
//   node scripts/model-sheet.ts island space         these packs
//   node scripts/model-sheet.ts island --only palm,hut --turn 90
//                                                    a close look at some models, turned (degrees)
//   node scripts/model-sheet.ts island --scenes      the pack's scenes → shots/models/<pack>-<scene>.png
//   node scripts/model-sheet.ts --docs               → docs/dev/models/<pack>.webp (the catalogue)
//
// Each cell: the model in 3D, and the sprites baked from it (field view, side view) at their real
// pixels, doubled. Also prints triangles and size, and warns about models over the budget.
import fs from 'node:fs';
import path from 'node:path';
import sharp, { type OverlayOptions } from 'sharp';
import {
  boundsOf,
  buildModel,
  mergePlaced,
  stillOf,
  type Model,
  type ModelPack,
  type SceneDef,
} from '../shared/models/model.ts';
import { bakeSprite, render, type Picture } from '../shared/models/bake.ts';
import { Sculpt } from '../shared/models/sculpt.ts';
import { loadPacks } from './model-packs.ts';

const argv = process.argv.slice(2);
const flag = (name: string) => argv.includes(`--${name}`);
const option = (name: string) => {
  const i = argv.indexOf(`--${name}`);
  return i < 0 ? undefined : argv[i + 1];
};
const values = new Set(['only', 'turn', 't', 'variant', 'cols'].map(option));
const want = argv.filter((a) => !a.startsWith('--') && !values.has(a));
const only = option('only')?.split(',');
const turn = (Number(option('turn') ?? 0) * Math.PI) / 180;
const time = Number(option('t') ?? 0.4);
const variant = Number(option('variant') ?? 0);
const docs = flag('docs');
const OUT = docs ? 'docs/dev/models' : 'shots/models';
fs.mkdirSync(OUT, { recursive: true });

const BG = 0x2a2140;
const esc = (s: string) => s.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`);
const img = (p: Picture) =>
  sharp(Buffer.from(p.data.buffer, p.data.byteOffset, p.data.byteLength), {
    raw: { width: p.w, height: p.h, channels: 4 },
  });

/** A sprite at `k` times its size, at most w × h (then it shrinks to fit). */
async function sprite(p: Picture, k: number, w: number, h: number) {
  const f = Math.min(k, w / p.w, h / p.h);
  const [sw, sh] = [Math.max(1, Math.floor(p.w * f)), Math.max(1, Math.floor(p.h * f))];
  return {
    input: await img(p).resize(sw, sh, { kernel: 'nearest' }).png().toBuffer(),
    w: sw,
    h: sh,
  };
}

async function sheet(pack: ModelPack, models: Model[], file: string) {
  const big = !!only && models.length <= 6;
  const [HW, H] = big ? [420, 420] : [200, 190];
  const SW = big ? 260 : 130;
  const [CW, CH] = [HW + SW, H + 46];
  const cols = Math.min(
    models.length,
    Number(option('cols') ?? (big ? 2 : models.length > 24 ? 6 : 4)),
  );
  const [W, HH] = [cols * CW, Math.ceil(models.length / cols) * CH + 34];
  const layers: OverlayOptions[] = [];
  const text: string[] = [
    `<text x="12" y="23" font-size="18" font-weight="bold" fill="#ffd23f">${esc(pack.title)} – ${models.length}</text>`,
  ];
  for (const [i, m] of models.entries()) {
    const [x, y] = [(i % cols) * CW, Math.floor(i / cols) * CH + 34];
    const opts = { variant };
    const { solid, glow } = stillOf(m, opts, time);
    const b = boundsOf(solid, glow);
    const size = b.max.map((v, k) => v - b.min[k]);
    const r = Math.hypot(...size) / 2;
    const p = render(solid, glow, {
      w: HW - 8,
      h: H,
      at: [0, 1, 2].map((k) => (b.min[k] + b.max[k]) / 2) as [number, number, number],
      yaw: 0.6 + turn,
      pitch: 0.4,
      dist: r * 3.4,
      fov: 36,
      background: i % 2 === Math.floor(i / cols) % 2 ? BG : 0x322850,
    });
    layers.push({ input: await img(p).png().toBuffer(), left: x + 4, top: y });
    const scale = Math.min(24, 110 / Math.max(size[0], size[1] + size[2] / 2));
    for (const [k, view] of (['field', 'side'] as const).entries()) {
      const s = await sprite(
        bakeSprite(m, { ...opts, view, scale, t: time, turn }),
        big ? 3 : 2,
        SW - 8,
        H / 2 - 4,
      );
      layers.push({
        input: s.input,
        left: x + HW + Math.floor((SW - s.w) / 2),
        top: y + k * (H / 2) + Math.floor((H / 2 - s.h) / 2),
      });
    }
    const tris = (solid.idx.length + glow.idx.length) / 3;
    const dims = size.map((v) => v.toFixed(1)).join('×');
    const more = [
      m.variants && `${m.variants} var`,
      m.tint !== undefined && 'tint',
      m.parts?.length && 'moves',
    ].filter(Boolean);
    text.push(
      `<text x="${x + 10}" y="${y + H + 18}" font-size="14" fill="#f4f0ff">${esc(m.id)}</text>`,
      `<text x="${x + 10}" y="${y + H + 34}" font-size="11" fill="#8a7cc0">${[`${dims} m`, `${tris} △`, ...more].join(' · ')}</text>`,
    );
  }
  layers.push({
    input: Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${HH}" font-family="Hack, DejaVu Sans Mono, monospace">${text.join('')}</svg>`,
    ),
    left: 0,
    top: 0,
  });
  const out = sharp({
    create: { width: W, height: HH, channels: 3, background: '#1c1430' },
  }).composite(layers);
  await (docs ? out.webp({ quality: 82 }) : out.png()).toFile(file);
  console.log(file);
}

async function scene(pack: ModelPack, s: SceneDef) {
  const { solid, glow } = mergePlaced(s.items, time);
  const g = new Sculpt({ ground: false });
  g.at(0, -0.4, 0, () => g.block(s.size * 2, 0.4, s.size * 2, s.ground));
  const [w, h] = [1280, 720];
  const base = g.count;
  for (const v of solid.pos) g.pos.push(v);
  for (const v of solid.nor) g.nor.push(v);
  for (const v of solid.col) g.col.push(v);
  for (const v of solid.idx) g.idx.push(base + v);
  const p = render(g, glow, {
    w,
    h,
    at: [0, 0.6, 0],
    yaw: s.view?.yaw ?? 0.6,
    pitch: s.view?.pitch ?? 0.45,
    dist: s.view?.dist ?? s.size * 2.5,
    background: s.sky,
    aa: 2,
    light: s.night ? { ambient: 0.38 } : {},
  });
  const file = path.join(OUT, `${pack.id}-${s.id}.${docs ? 'webp' : 'png'}`);
  await (docs ? img(p).webp({ quality: 82 }) : img(p).png()).toFile(file);
  console.log(file);
}

for (const pack of await loadPacks(want)) {
  if (flag('scenes')) {
    for (const s of pack.scenes ?? []) await scene(pack, s);
    continue;
  }
  const models = pack.models.filter((m) => !only || only.includes(m.id));
  if (!models.length) continue;
  for (const m of models) {
    const b = buildModel(m);
    const n = [b.solid, b.glow, ...b.parts.flatMap((q) => [q.solid, q.glow])].reduce(
      (s, q) => s + q.idx.length / 3,
      0,
    );
    if (n > 1500) console.warn(`${m.id}: ${n} triangles`);
  }
  // a page holds 24 models, a catalogue picture all of them
  const page = docs ? models.length : 24;
  for (let i = 0; i < models.length; i += page)
    await sheet(
      pack,
      models.slice(i, i + page),
      path.join(
        OUT,
        `${pack.id}${only ? '-some' : i ? `-${i / page + 1}` : ''}.${docs ? 'webp' : 'png'}`,
      ),
    );
}
