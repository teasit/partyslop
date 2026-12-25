/**
 * Where Halbe-Halbe is played: a wooden table in a garden, seen from above – put together from the
 * kits: floors and decals (shared/pixels/), things and animals (shared/models/packs/).
 */
import { useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import { rasterCanvas } from '/js/common/raster-canvas.js';
import { Dom } from '/js/ui/components.js';
import { modelFrames, modelSprite, type ModelSprite } from '/js/common/model-sprites.js';
import { decal, scatter } from '/shared/pixels/decals.js';
import { Raster, SHADE, rnd, vary } from '/shared/pixels/paint.js';
import { materialTile, paintGround } from '/shared/pixels/tiles.js';
import type { Model } from '/shared/models/model.js';
import type { BakeOptions } from '/shared/models/bake.js';
import { bee, butterfly, chicken } from '/shared/models/packs/creatures.js';
import { berryBush, sunflower, wildFlowers } from '/shared/models/packs/nature.js';
import { apple, coffeeMug, drinkCan, tomato } from '/shared/models/packs/pickups.js';
import {
  appleTree,
  beeHive,
  farmFence,
  hayBale,
  vegetablePatch,
} from '/shared/models/packs/seasons.js';

/** the garden's height in its own pixels; its width follows the screen */
const GARDEN_H = 270;
const TILE = 32;
const INK = 0x140c1c;

/** the table keeps this far from the edges of the screen */
const TABLE = { side: 30, top: 40, bottom: 12 };

interface Thing {
  model: Model;
  /** its foot point; negative: from the right or the bottom */
  x: number;
  y: number;
  look?: BakeOptions;
}

/** around the table, back to front */
const YARD: Thing[] = [
  { model: beeHive, x: 186, y: 36, look: { variant: 1 } },
  { model: sunflower, x: 60, y: 36, look: { seed: 2 } },
  { model: sunflower, x: 78, y: 38, look: { seed: 5 } },
  { model: berryBush, x: 112, y: 36, look: { seed: 3 } },
  { model: hayBale, x: -140, y: 38, look: { turn: 0.5 } },
  { model: appleTree, x: 16, y: 74, look: { seed: 4 } },
  { model: berryBush, x: -10, y: 70, look: { variant: 0, seed: 8 } },
  { model: wildFlowers, x: 12, y: 120, look: { seed: 1 } },
  { model: wildFlowers, x: -13, y: 132, look: { seed: 6, variant: 1 } },
  { model: vegetablePatch, x: -4, y: 196, look: { turn: Math.PI / 2 } },
  { model: wildFlowers, x: 15, y: 226, look: { seed: 9, variant: 2 } },
  { model: berryBush, x: 4, y: -4, look: { seed: 12 } },
];
/** on the table, where the game leaves room; bigger: it is near */
const ON_TABLE: Thing[] = [
  { model: coffeeMug, x: 52, y: 66, look: { tint: 0xff4f9a } },
  { model: tomato, x: 50, y: -40 },
  { model: tomato, x: 66, y: -30, look: { turn: 1.2 } },
  { model: apple, x: 48, y: -22, look: { variant: 1 } },
  { model: drinkCan, x: -48, y: -26 },
];

/** Everything that stands still. */
function paintGarden(w: number): HTMLCanvasElement {
  const h = GARDEN_H;
  const cells = (px: number) => Math.ceil(px / TILE);
  const ground = paintGround(cells(w), cells(h), () => 'grass', 7);
  const { side, top, bottom } = TABLE;
  const [tw, th] = [w - 2 * side, h - top - bottom];
  const onTable = (x: number, y: number) =>
    x > side - 6 && x < w - side + 6 && y > top - 6 && y < h - bottom + 8;
  for (const s of scatter(16, w, h, ['petals', 'leaves'], 3, (x, y) => !onTable(x, y))) {
    const d = decal(s.id, { seed: s.seed });
    ground.lay(d, s.x - d.w / 2, s.y - d.h / 2);
  }
  // the table: its shadow in the grass, an edge, the boards
  ground.shade(side + 4, top + 8, tw + 2, th + 2, SHADE, 0.4);
  ground.rect(side - 1, top - 1, tw + 2, th + 8, INK);
  ground.rect(side, h - bottom, tw, 6, 0x6b3f22);
  const boards = paintGround(cells(tw), cells(th), () => 'planks', 21, { detail: 0.25 });
  const wood = new Raster(tw, th);
  wood.lay(boards, 0, 0);
  wood.rect(0, 0, tw, 1, 0xd8a070);
  ground.lay(wood, side, top);

  const canvas = rasterCanvas({ w: ground.w, h: ground.h, data: ground.data });
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  out.className = 'hh-garden';
  const g = out.getContext('2d')!;
  g.drawImage(canvas, 0, 0);
  const put = (s: ModelSprite, x: number, y: number) =>
    g.drawImage(s.canvas, Math.round(x - s.ax), Math.round(y - s.ay));
  const at = (v: number, size: number) => (v < 0 ? size + v : v);
  // white pickets along the back
  const post = modelSprite(farmFence, { view: 'field', variant: 1 });
  for (let x = 24; x < w + 24; x += 48) put(post, x, 20);
  for (const { model, x, y, look } of YARD)
    put(modelSprite(model, { view: 'field', ...look }), at(x, w), at(y, h));
  for (const { model, x, y, look } of ON_TABLE)
    put(modelSprite(model, { view: 'field', scale: 44, ...look }), at(x, w), at(y, h));
  return out;
}

/** What moves: how it looks, and its path in halbe.css (`hh-<path>`, `ms` for one time through). */
interface Critter {
  path: string;
  ms: number;
  frames: ModelSprite[];
  /** ms per frame */
  pace: number;
}

let animals: Critter[] | null = null;
function critters(): Critter[] {
  const film = (m: Model, look: BakeOptions, n: number, period: number) =>
    modelFrames(m, { view: 'field', ...look }, n, period);
  return (animals ??= [
    {
      path: 'flutter',
      ms: 38_000,
      frames: film(butterfly, { scale: 17, turn: 0.6 }, 4, 0.5),
      pace: 110,
    },
    {
      path: 'flutter2',
      ms: 47_000,
      frames: film(butterfly, { scale: 15, turn: -0.8, tint: 0x4a8cff }, 4, 0.5),
      pace: 120,
    },
    { path: 'buzz', ms: 29_000, frames: film(bee, { scale: 13, turn: 1.2 }, 4, 0.2), pace: 70 },
    { path: 'peck', ms: 52_000, frames: film(chicken, { turn: 1.1 }, 6, 2.4), pace: 200 },
  ]);
}

function Animal({ of: { path, ms, frames, pace }, w }: { of: Critter; w: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [cw, ch] = [frames[0].canvas.width, frames[0].canvas.height];
  useLayoutEffect(() => {
    const g = ref.current!.getContext('2d')!;
    let i = 0;
    const next = () => {
      g.clearRect(0, 0, cw, ch);
      g.drawImage(frames[i++ % frames.length].canvas, 0, 0);
    };
    next();
    const timer = setInterval(next, pace);
    return () => clearInterval(timer);
  }, []);
  return (
    <div
      class={`hh-path hh-${path}`}
      // every screen builds the garden anew: the animals go on where they were
      style={{ animationDelay: `${-(performance.now() % ms)}ms`, animationDuration: `${ms}ms` }}
    >
      <canvas
        ref={ref}
        width={cw}
        height={ch}
        style={{ width: `${(cw / w) * 100}vw`, height: `${(ch / GARDEN_H) * 100}vh` }}
      />
    </div>
  );
}

let painted: { w: number; canvas: HTMLCanvasElement } | null = null;

/** The garden, all over the TV. `dim`: darker, there is something to read. */
export function Garden({ dim = false }: { dim?: boolean }) {
  const { w, canvas } = useMemo(() => {
    const width = Math.round((GARDEN_H * innerWidth) / Math.max(1, innerHeight));
    if (painted?.w !== width) painted = { w: width, canvas: paintGarden(width) };
    return painted!;
  }, []);
  return (
    <div class={dim ? 'hh-scene dim' : 'hh-scene'}>
      <Dom node={canvas} />
      {critters().map((c) => (
        <Animal key={c.path} of={c} w={w} />
      ))}
    </div>
  );
}

/** The table's boards as a repeating background (a phone shows only the table). */
let boards = '';
export function planksUrl(): string {
  if (boards) return boards;
  const r = new Raster(TILE * 2, TILE * 2);
  const luck = rnd(4);
  for (const [x, y] of [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ])
    r.lay(materialTile('planks', { variant: luck.int(0, 1) }), x * TILE, y * TILE);
  for (let i = 0; i < r.w * r.h; i++) {
    const [x, y] = [i % r.w, Math.floor(i / r.w)];
    const k = i * 4;
    const c = (r.data[k] << 16) | (r.data[k + 1] << 8) | r.data[k + 2];
    r.px(x, y, vary(c, 0.2, 0.4));
  }
  return (boards = `url(${rasterCanvas(r).toDataURL()})`);
}
