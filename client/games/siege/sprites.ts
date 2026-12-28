/**
 * The pictures of Turmsturm, baked from the shared models: monsters and soldiers in three
 * directions (the fourth is mirrored), towers per level, the castle in the defenders' colour, and
 * the painted floor of a map.
 */
import { modelFrames, modelSprite, type ModelSprite } from '/js/common/model-sprites.js';
import { rasterCanvas } from '/js/common/raster-canvas.js';
import {
  bat,
  dragon,
  ghost,
  golem,
  knight,
  loopOf,
  slime,
  wolf,
} from '/shared/models/packs/creatures.js';
import {
  bunker,
  castleKeep,
  castleTower,
  commandTent,
  oldCannon,
  watchtower,
} from '/shared/models/packs/battlefield.js';
import {
  bigBoulder,
  cactus,
  fieldRock,
  firTree,
  leafyTree,
  wildFlowers,
} from '/shared/models/packs/nature.js';
import type { BakeOptions } from '/shared/models/bake.js';
import type { Model } from '/shared/models/model.js';
import { paintGround } from '/shared/pixels/tiles.js';
import { rng } from '/shared/rng.js';
import {
  CELL,
  H,
  MAPS,
  px,
  SOLDIER,
  UNITS,
  W,
  type MapId,
  type SiegeMap,
  type TowerId,
  type UnitId,
} from '/shared/games/siege.js';

/** a little from above: one sees faces and roofs */
const VIEW = { yaw: 0, pitch: 0.62 };
const colorOf = (css: string) => parseInt(css.slice(1), 16) || 0xffffff;

const LOOK: Record<UnitId, { model: Model; scale: number; variant?: number }> = {
  slime: { model: slime, scale: 14 },
  wolf: { model: wolf, scale: 14 },
  knight: { model: knight, scale: 14, variant: 1 },
  ghost: { model: ghost, scale: 15 },
  bat: { model: bat, scale: 15 },
  golem: { model: golem, scale: 13 },
  dragon: { model: dragon, scale: 8.5 },
};

/** to the viewer, to the right, away */
export const TURNS = [0, Math.PI / 2, Math.PI];
export const STEPS = 4;

/** The walk of a monster (index in UNITS) or a soldier: per direction, STEPS frames. */
export function walkFrames(kind: number, color: string): ModelSprite[][] {
  const { model, scale, variant } =
    kind === SOLDIER ? { model: knight, scale: 12, variant: 0 } : LOOK[UNITS[kind]];
  // only the knights and soldiers wear their team's colour
  const tint = model === knight ? colorOf(color) : undefined;
  return TURNS.map((turn) =>
    modelFrames(model, { view: VIEW, scale, turn, tint, variant }, STEPS, loopOf(model)),
  );
}

/** A monster for a button. */
export const unitIcon = (unit: UnitId, color: string): HTMLCanvasElement =>
  walkFrames(UNITS.indexOf(unit), color)[unit === 'wolf' ? 1 : 0][0].canvas;

/** Pictures laid over each other at their foot points: [picture, x, y]. */
function pile(list: [ModelSprite, number, number][]): ModelSprite {
  const x0 = Math.min(...list.map(([s, x]) => x - s.ax));
  const y0 = Math.min(...list.map(([s, , y]) => y - s.ay));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(...list.map(([s, x]) => x - s.ax + s.canvas.width)) - x0;
  canvas.height = Math.max(...list.map(([s, , y]) => y - s.ay + s.canvas.height)) - y0;
  const g = canvas.getContext('2d')!;
  for (const [s, x, y] of list) g.drawImage(s.canvas, x - s.ax - x0, y - s.ay - y0);
  return { canvas, ax: -x0, ay: -y0 };
}

const towers = new Map<string, ModelSprite>();
/** A tower: it grows with its level and gets a gold stud for each. */
export function towerPic(tower: TowerId, level: number, color: string): ModelSprite {
  const key = `${tower}|${level}|${color}`;
  let pic = towers.get(key);
  if (!pic) {
    const k = 0.84 + level * 0.09;
    const o = (scale: number, more: BakeOptions = {}) => ({
      view: VIEW,
      scale: scale * k,
      tint: colorOf(color),
      ...more,
    });
    if (tower === 'archer') pic = modelSprite(watchtower, o(9));
    else if (tower === 'mage')
      pic = modelSprite(castleTower, o(6.6, { variant: 1, tint: 0x9a5ce0 }));
    else if (tower === 'barracks') pic = modelSprite(commandTent, o(8.2));
    else
      pic = pile([
        [modelSprite(bunker, o(8.4)), 0, 0],
        [modelSprite(oldCannon, o(14)), 0, Math.round(-13 * k)],
      ]);
    towers.set(key, (pic = studs(pic, level)));
  }
  return pic;
}

function studs(pic: ModelSprite, level: number): ModelSprite {
  const canvas = document.createElement('canvas');
  canvas.width = pic.canvas.width;
  canvas.height = pic.canvas.height + 5;
  const g = canvas.getContext('2d')!;
  g.drawImage(pic.canvas, 0, 0);
  const x0 = Math.round(canvas.width / 2 - level * 2.5);
  for (let i = 0; i < level; i++) {
    g.fillStyle = '#140c1c';
    g.fillRect(x0 + i * 5, canvas.height - 5, 5, 5);
    g.fillStyle = '#ffd23f';
    g.fillRect(x0 + i * 5 + 1, canvas.height - 4, 3, 3);
  }
  return { canvas, ax: pic.ax, ay: pic.ay };
}

export const castlePic = (color: string) =>
  modelSprite(castleKeep, { view: VIEW, scale: 9, tint: colorOf(color) });
export const boulderPic = () => modelSprite(bigBoulder, { view: VIEW, scale: 11 });

// ------------------------------------------------------------------ the floor

const inside = (x: number, y: number, [x0, y0, w, h]: readonly number[]) =>
  x >= x0 && x < x0 + w && y >= y0 && y < y0 + h;

/** Does a path run over this cell? */
export function onPath(map: SiegeMap, open: number, x: number, y: number): boolean {
  return map.routes.slice(0, open).some((route) =>
    route.some((b, i) => {
      if (!i) return false;
      const a = route[i - 1];
      return (
        x >= Math.min(a[0], b[0]) &&
        x <= Math.max(a[0], b[0]) &&
        y >= Math.min(a[1], b[1]) &&
        y <= Math.max(a[1], b[1])
      );
    }),
  );
}

const floors = new Map<string, HTMLCanvasElement>();
/**
 * The floor with the first `open` paths. The others show as a trail of footprints: everybody sees
 * where the next one will come from. Building sites are round stone plates.
 */
export function floorCanvas(id: MapId, open: number): HTMLCanvasElement {
  const key = `${id}|${open}`;
  const kept = floors.get(key);
  if (kept) return kept;
  const map = MAPS[id];
  const ground = paintGround(
    W / CELL,
    Math.ceil(H / CELL),
    (x, y) =>
      onPath(map, open, x, y)
        ? map.path
        : map.ponds.some((p) => inside(x, y, p))
          ? map.pond
          : map.ground,
    MAPS[id].routes[0].length * 7 + id.length,
    { detail: 0.35 },
  );
  for (const route of map.routes.slice(open))
    for (let i = 1; i < route.length; i++) {
      const [ax, ay] = px(route[i - 1]);
      const [bx, by] = px(route[i]);
      const n = Math.round(Math.hypot(bx - ax, by - ay) / 11);
      for (let k = 0; k < n; k++) {
        const [x, y] = [ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n];
        const cell = [Math.floor(x / CELL), Math.floor(y / CELL)] as const;
        if (onPath(map, open, ...cell)) continue;
        const off = k % 2 ? 3 : -3;
        const [ox, oy] = ax === bx ? [off, 0] : [0, off];
        for (let v = 0; v < 3; v++)
          for (let u = 0; u < 3; u++) ground.blend(x + ox + u, y + oy + v, 0x2a1c3c, 0.34);
      }
    }
  for (const site of map.sites) {
    const [cx, cy] = px(site);
    for (let y = -11; y <= 13; y++)
      for (let x = -19; x <= 19; x++) {
        const q = (x / 18) ** 2 + (y / 10.5) ** 2;
        const low = (x / 18) ** 2 + ((y - 2) / 10.5) ** 2;
        if (q <= 1) {
          const joint =
            (x + 40 + (Math.floor((y + 12) / 6) % 2) * 5) % 10 === 0 || (y + 12) % 6 === 0;
          ground.px(cx + x, cy + y, q > 0.8 ? 0xd8d0e4 : joint ? 0x7d7494 : 0xa59cb8);
        } else if (low <= 1) ground.px(cx + x, cy + y, 0x564c70);
      }
  }
  const canvas = rasterCanvas(ground);
  floors.set(key, canvas);
  return canvas;
}

export interface Prop {
  pic: ModelSprite;
  x: number;
  y: number;
}
const FLORA: Record<MapId, { model: Model; scale: number }[]> = {
  meadow: [
    { model: leafyTree, scale: 9 },
    { model: firTree, scale: 9 },
    { model: wildFlowers, scale: 14 },
    { model: fieldRock, scale: 12 },
  ],
  canyon: [
    { model: cactus, scale: 12 },
    { model: fieldRock, scale: 14 },
    { model: fieldRock, scale: 10 },
  ],
  pass: [
    { model: firTree, scale: 10 },
    { model: firTree, scale: 8 },
    { model: fieldRock, scale: 13 },
  ],
};

/** Trees and stones where nothing else is: never on a path, a site, a pond or the castle. */
export function propsOf(id: MapId): Prop[] {
  const map = MAPS[id];
  const rnd = rng(31 + id.length);
  const [cx, cy] = px(map.castle);
  const list: Prop[] = [];
  for (let i = 0; i < 400 && list.length < 26; i++) {
    const [x, y] = [Math.round(rnd() * W), Math.round(20 + rnd() * (H - 24))];
    const cell = [x / CELL - 0.5, y / CELL - 0.5];
    const near = (dx: number, dy: number) =>
      onPath(map, 3, Math.round(cell[0] + dx), Math.round(cell[1] + dy));
    if (near(0.4, 0.3) || near(-0.4, 0.3) || near(0.4, -0.6) || near(-0.4, -0.6)) continue;
    if (near(0, -1)) continue;
    if (
      map.ponds.some((p) =>
        inside(x / CELL + 0.3, y / CELL, [p[0], p[1] - 0.2, p[2] + 0.6, p[3] + 1]),
      )
    )
      continue;
    // a tree right below a site would hide the tower's foot
    if (
      map.sites.some((s) => {
        const [sx, sy] = px(s);
        return Math.abs(sx - x) < 30 && y > sy - 26 && y < sy + 48;
      })
    )
      continue;
    if (Math.abs(x - cx) < 56 && y > cy - 70 && y < cy + 40) continue;
    if (list.some((p) => Math.hypot(p.x - x, p.y - y) < 26)) continue;
    const kind = FLORA[id][Math.floor(rnd() * FLORA[id].length)];
    const pic = modelSprite(kind.model, { view: VIEW, scale: kind.scale, seed: 1 + (i % 3) });
    list.push({ pic, x, y });
  }
  return list;
}
