// Contact sheets of the pixel-art kit (shared/pixels/), drawn in Node – no browser needed:
//
//   node scripts/tile-sheet.ts                     every sheet → shots/pixels/<sheet>.png
//   node scripts/tile-sheet.ts tiles fx            these sheets (tiles, walls, decals, fx, light, levels)
//   node scripts/tile-sheet.ts tiles --only grass,water     a close look at some
//   node scripts/tile-sheet.ts levels --only castle         the sample level of a theme
//   node scripts/tile-sheet.ts --docs              → docs/dev/models/<sheet>.webp (the catalogue)
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {
  edgeTile,
  materialTile,
  materialOf,
  paintGround,
  MATERIAL_IDS,
  TILE,
  type MaterialId,
} from '../shared/pixels/tiles.ts';
import { wallOf, wallPieces, wallShadows, WALL_IDS } from '../shared/pixels/walls.ts';
import { decal, decalOf, DECAL_IDS, type DecalId } from '../shared/pixels/decals.ts';
import { effect, effectOf, FX_IDS } from '../shared/pixels/fx.ts';
import {
  darkness,
  drawLamps,
  fogPatch,
  fogTile,
  lightCircle,
  lightCone,
  sunRays,
  vignette,
  windowLight,
} from '../shared/pixels/light.ts';
import { buildLevel, drawLevel, type Thing } from '../shared/pixels/level.ts';
import { SAMPLES } from '../shared/pixels/samples.ts';
import { THEME_IDS, themeOf } from '../shared/pixels/themes.ts';
import { bakeSprite } from '../shared/models/bake.ts';
import { C } from '../shared/models/palette.ts';
import { loadPacks } from './model-packs.ts';
import { enlarge, Raster } from '../shared/pixels/paint.ts';

const argv = process.argv.slice(2);
const flag = (name: string) => argv.includes(`--${name}`);
const option = (name: string) => {
  const i = argv.indexOf(`--${name}`);
  return i < 0 ? undefined : argv[i + 1];
};
const only = option('only')?.split(',');
const want = argv.filter((a, i) => !a.startsWith('--') && argv[i - 1] !== '--only');
const docs = flag('docs');
const OUT = docs ? 'docs/dev/models' : 'shots/pixels';
fs.mkdirSync(OUT, { recursive: true });

const esc = (s: string) => s.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`);

interface Box {
  label: string;
  note?: string;
  pic: Raster;
}

/** Pictures with their names, in rows that fill the width. */
async function sheet(name: string, title: string, boxes: Box[], width = 1280) {
  const text: string[] = [
    `<text x="12" y="25" font-size="18" font-weight="bold" fill="#ffd23f">${esc(title)}</text>`,
  ];
  let [x, y, row] = [12, 40, 0];
  const at: { pic: Raster; x: number; y: number }[] = [];
  for (const b of boxes) {
    if (x + b.pic.w + 12 > width) {
      x = 12;
      y += row + 34;
      row = 0;
    }
    at.push({ pic: b.pic, x, y });
    text.push(
      `<text x="${x}" y="${y + b.pic.h + 17}" font-size="13" fill="#f4f0ff">${esc(b.label)}<tspan dx="10" fill="#8a7cc0" font-size="11">${esc((b.note ?? '').slice(0, Math.floor((b.pic.w - b.label.length * 8 - 20) / 6.7)))}</tspan></text>`,
    );
    x += b.pic.w + 16;
    row = Math.max(row, b.pic.h);
  }
  const all = new Raster(width, y + row + 30);
  all.rect(0, 0, all.w, all.h, 0x1c1430);
  for (const a of at) all.lay(a.pic, a.x, a.y);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${all.w}" height="${all.h}" font-family="Hack, DejaVu Sans Mono, monospace">${text.join('')}</svg>`;
  await save(all, name, svg);
}

async function save(r: Raster, name: string, svg?: string) {
  const file = path.join(OUT, `${name}.${docs ? 'webp' : 'png'}`);
  let img = sharp(Buffer.from(r.data.buffer), { raw: { width: r.w, height: r.h, channels: 4 } });
  if (svg) img = img.composite([{ input: Buffer.from(svg) }]);
  await (docs ? img.webp({ quality: 88 }) : img.png()).toFile(file);
  console.log(file);
}

const SHEETS: Record<string, () => Promise<void>> = {
  async tiles() {
    // each material as a piece of a map: an island of it in a lower ground
    const boxes = MATERIAL_IDS.filter((id) => !only || only.includes(id)).map((id) => {
      const i = MATERIAL_IDS.indexOf(id);
      const low: MaterialId = i < 3 ? 'basalt' : i < 9 ? 'water' : i < 14 ? 'dirt' : 'asphalt';
      const shape = ['......', '.####.', '.#####', '.####.', '..##..', '......'];
      const pic = paintGround(6, 5, (x, y) => (shape[y]?.[x] === '#' ? id : low), i + 5);
      return { label: id, note: materialOf(id).about, pic: enlarge(pic, only ? 3 : 2) };
    });
    await sheet('tiles', 'Floors – paintGround, materialTile, edgeTile', boxes, only ? 1220 : 1624);
  },

  async walls() {
    const shape = ['#######', '#.....#', '#.##..#', '#.##...', '#.....#', '###.###', '.......'];
    const floors: Partial<Record<string, MaterialId>> = {
      concrete: 'asphalt',
      hedge: 'grass',
      palisade: 'dirt',
      scifi: 'metal',
      neonBlock: 'neonGrid',
      castle: 'flagstone',
      iceBlock: 'snow',
      bookshelf: 'planks',
      serverRack: 'lab',
      rock: 'basalt',
      sandstone: 'sand',
      shopfront: 'marble',
      hull: 'moon',
    };
    const boxes = WALL_IDS.filter((id) => !only || only.includes(id)).map((id, i) => {
      const is = (x: number, y: number) => shape[y]?.[x] === '#';
      const pic = paintGround(7, 7, () => floors[id] ?? 'pavement', i + 3);
      pic.lay(wallShadows(7, 7, is), 0, 0);
      for (const p of wallPieces(7, 7, (x, y) => (is(x, y) ? id : null), i + 3))
        pic.lay(p.pic, p.x, p.y);
      return { label: id, note: wallOf(id).about, pic: enlarge(pic, only ? 3 : 2) };
    });
    await sheet('walls', 'Walls – wallTile, wallPieces, wallShadows', boxes, only ? 1400 : 1868);
  },

  async decals() {
    const floors: Partial<Record<DecalId, MaterialId>> = {
      scorch: 'pavement',
      crack: 'pavement',
      slime: 'lab',
      papers: 'planks',
      leaves: 'grass',
      petals: 'grass',
      confetti: 'carpet',
      footprints: 'snow',
      paws: 'sand',
      tyres: 'dirt',
      bones: 'dirt',
      chalkCircle: 'flagstone',
      rug: 'planks',
      glow: 'metal',
      glowRing: 'neonGrid',
      cable: 'metal',
      grate: 'cobble',
      stairs: 'flagstone',
      shadow: 'sand',
      hazardZone: 'metal',
      hazard: 'metal',
      rubble: 'flagstone',
      target: 'metal',
    };
    const boxes = DECAL_IDS.filter((id) => !only || only.includes(id)).map((id, i) => {
      const [w, h] = [96, 80];
      const pic = new Raster(w, h);
      pic.lay(
        paintGround(3, 3, () => floors[id] ?? 'asphalt', i, { detail: 0 }),
        0,
        -8,
      );
      const join = ['tyres', 'footprints', 'paws', 'roadLine', 'roadZebra', 'roadDash'].includes(
        id,
      );
      const along = ['cable', 'hazard', 'roadStop'].includes(id);
      for (let k = join || along ? -1 : 0; k < (join || along ? 2 : 1); k++) {
        const d = decal(id, { seed: 2 });
        pic.lay(d, w / 2 - d.w / 2 + (along ? k * 32 : 0), h / 2 - d.h / 2 + (join ? k * 32 : 0));
      }
      return { label: id, note: decalOf(id).about, pic: enlarge(pic, only ? 4 : 2) };
    });
    await sheet('decals', 'Decals – decal, scatter', boxes, only ? 1240 : 1676);
  },

  async fx() {
    const boxes = FX_IDS.filter((id) => !only || only.includes(id)).map((id) => {
      const fx = effect(id, { seed: 2 });
      // up to 10 frames, spread over the film, on a checkered dark floor
      const n = Math.min(10, fx.frames.length);
      const pic = new Raster(n * (fx.w + 2), fx.h);
      for (let y = 0; y < pic.h; y++)
        for (let x = 0; x < pic.w; x++)
          pic.px(x, y, ((x >> 3) + (y >> 3)) % 2 ? 0x2a2140 : 0x2e2547);
      for (let k = 0; k < n; k++) {
        const f = fx.frames[Math.round((k * (fx.frames.length - 1)) / Math.max(1, n - 1))];
        pic.rect(k * (fx.w + 2) + fx.w, 0, 2, fx.h, 0x1c1430);
        pic.lay(f, k * (fx.w + 2), 0, 1, fx.add);
      }
      const how = `${fx.frames.length} frames, ${fx.fps}/s${fx.loop ? ', loop' : ''}`;
      return { label: id, note: `${how} – ${effectOf(id).about}`, pic: enlarge(pic, only ? 2 : 1) };
    });
    await sheet('fx', 'Effects – effect, FxPlayer', boxes, only ? 1990 : 1500);
  },

  async light() {
    const [w, h] = [184, 112];
    const room = (at: (x: number, y: number) => MaterialId) => paintGround(6, 4, at, 4);
    const box = (
      label: string,
      note: string,
      draw: (d: Raster) => void,
      on: MaterialId = 'pavement',
    ) => {
      const pic = new Raster(w, h);
      pic.lay(
        room(() => on),
        0,
        0,
      );
      draw(pic);
      return { label, note, pic: enlarge(pic, 2) };
    };
    const lamps = [
      { x: 50, y: 40, r: 44, color: C.orange },
      { x: 104, y: 78, r: 90, turn: -0.5, spread: 0.9, color: 0xfff0b8 },
    ];
    await sheet(
      'light',
      'Light and mood – lightCircle, lightCone, darkness, fog …',
      [
        box('lightCircle', 'added to a dark floor', (d) => {
          d.lay(darkness(w, h, [], { a: 0.6 }), 0, 0);
          for (const [x, y, r, color] of [
            [50, 50, 44, C.yellow],
            [120, 40, 34, C.pink],
            [150, 82, 28, C.cyan],
          ])
            d.lay(lightCircle(r, { color, squash: 0.8 }), x - r, y - r * 0.8, 0.9, true);
        }),
        box('lightCone', 'a torch, a headlight', (d) => {
          d.lay(darkness(w, h, [], { a: 0.6 }), 0, 0);
          const cone = lightCone(150, 0.8);
          d.lay(cone, 16, h / 2 - cone.h / 2, 0.9, true);
        }),
        box('darkness', 'night with holes: lamps and torches', (d) =>
          d.lay(darkness(w, h, lamps), 0, 0),
        ),
        box('darkness + drawLamps', 'and their colour', (d) => {
          d.lay(darkness(w, h, lamps), 0, 0);
          drawLamps(d, lamps);
        }),
        box('vignette', 'dark corners', (d) => d.lay(vignette(w, h, { a: 0.9 }), 0, 0), 'planks'),
        box(
          'fogTile',
          'joins itself: let it drift',
          (d) => d.lay(fogTile(w, h, { a: 0.6 }), 0, 0),
          'grass',
        ),
        box('fogPatch', 'one bank', (d) => d.lay(fogPatch(150, 70, { a: 0.7 }), 16, 20), 'dirt'),
        box(
          'fogTile (SHADE)',
          'shadows of clouds',
          (d) => d.lay(fogTile(w, h, { color: 0x1a0d2e, a: 0.45, thick: 0.4, seed: 3 }), 0, 0),
          'sand',
        ),
        box(
          'sunRays',
          'through leaves or a roof',
          (d) => d.lay(sunRays(w, h, { a: 0.5 }), 0, 0, 1, true),
          'flagstone',
        ),
        box(
          'windowLight',
          'on the floor',
          (d) => {
            d.lay(darkness(w, h, [], { a: 0.35 }), 0, 0);
            for (const x of [14, 94]) d.lay(windowLight(44, 62), x, 20, 1, true);
          },
          'planks',
        ),
      ],
      1552,
    );
  },

  async levels() {
    const models = (await loadPacks()).flatMap((p) => p.models);
    for (const id of THEME_IDS) {
      if (only && !only.includes(id)) continue;
      const s = SAMPLES[id];
      const things: Thing[] = [];
      for (const p of s.props) {
        const m = p.model.split('|').flatMap((q) => models.find((k) => k.id === q) ?? [])[0];
        if (!m) continue;
        const pic = bakeSprite(m, { ...p, view: 'field', scale: 24 * (p.scale ?? 1), t: 0.4 });
        const [c, q] = [Math.abs(Math.cos(p.turn ?? 0)), Math.abs(Math.sin(p.turn ?? 0))];
        const wide = !m.solid ? 0 : 'r' in m.solid ? m.solid.r * 2 : m.solid.w * c + m.solid.d * q;
        const at = { x: Math.round(p.x * TILE), y: Math.round(p.y * TILE) };
        things.push({
          pic,
          ax: pic.ax,
          ay: pic.ay,
          ...at,
          shadow: wide ? Math.min(90, wide * 34 + 8) : 0,
        });
      }
      for (const f of s.fx) {
        const film = effect(f.id, { color: f.color, seed: 3 });
        things.push({
          pic: film.frames[f.at],
          ax: film.ax,
          ay: film.ay,
          x: f.x * TILE,
          y: f.y * TILE + 1,
          add: film.add,
        });
      }
      const all = drawLevel(buildLevel(s), things);
      const view = new Raster(640, 360);
      view.lay(all, 0, -12);
      await save(enlarge(view, 2), `level-${id}`);
      if (only) console.log(themeOf(id).title);
    }
  },
};

for (const [name, make] of Object.entries(SHEETS))
  if (!want.length || want.includes(name)) await make();
