/**
 * A whole level from a few lines of text: floor, walls with their shadows, decals and light of a
 * theme (./themes.ts). One character per cell:
 *
 *   .  floor     ,  the second floor     :  a way     ~  liquid (nobody walks there)
 *   #  wall      =  cover                blank: as `.`
 *
 *   const level = buildLevel({ theme: 'castle', rows, seed: 3, lamps: [{ x: 4.5, y: 3, r: 3 }] });
 *   level.blocked(x, y);                    // the same on the server: readLevel paints nothing
 *   level.ground, level.walls, level.lamps  // the layers for a game
 *   drawLevel(level, things);               // or everything in one picture
 */
import { decal, scatter, type DecalId } from './decals.ts';
import { darkness, drawLamps, fogTile, vignette, type Lamp } from './light.ts';
import { SHADE, type Color, type Raster } from './paint.ts';
import { themeOf, type ThemeId } from './themes.ts';
import { isLiquid, paintGround, TILE, type MaterialId } from './tiles.ts';
import { wallPieces, wallShadows, type WallId, type WallPiece } from './walls.ts';

export interface PlacedDecal {
  id: DecalId;
  /** its middle, in cells: (0.5, 0.5) is the middle of the first cell */
  x: number;
  y: number;
  seed?: number;
  size?: number;
  color?: Color;
  turn?: number;
}

export interface LevelDef {
  theme: ThemeId;
  rows: readonly string[];
  seed?: number;
  decals?: PlacedDecal[];
  /** so many decals of the theme here and there (default: one per 14 free cells) */
  litter?: number;
  /** x, y and r in cells */
  lamps?: Lamp[];
}

const FLOORS: Record<string, 'floor' | 'second' | 'path' | 'liquid'> = {
  '.': 'floor',
  ' ': 'floor',
  ',': 'second',
  ':': 'path',
  '~': 'liquid',
};
/** where a wall takes its floor from: first what lies in front of it */
const BESIDE = [
  [0, 1],
  [1, 0],
  [-1, 0],
  [0, -1],
  [1, 1],
  [-1, 1],
];

export interface LevelMap {
  w: number;
  h: number;
  /** what lies on the floor of a cell; beside the map its edge goes on */
  material(x: number, y: number): MaterialId;
  wall(x: number, y: number): WallId | null;
  /** walls, liquids and everything outside */
  blocked(x: number, y: number): boolean;
}

/** Reads the rows of a level: no pictures, cheap, for the server too. */
export function readLevel({ theme, rows }: Pick<LevelDef, 'theme' | 'rows'>): LevelMap {
  const t = themeOf(theme);
  const h = rows.length;
  const w = Math.max(...rows.map((r) => r.length));
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h;
  const clip = (v: number, n: number) => Math.max(0, Math.min(n - 1, v));
  const at = (x: number, y: number) => rows[clip(y, h)][clip(x, w)] ?? '.';
  const material = (x: number, y: number): MaterialId => {
    const c = FLOORS[at(x, y)];
    if (c) return t[c];
    for (const [dx, dy] of BESIDE) {
      const n = FLOORS[at(x + dx, y + dy)];
      if (n && !isLiquid(t[n])) return t[n];
    }
    return t.floor;
  };
  const wall = (x: number, y: number) => {
    const c = inside(x, y) ? at(x, y) : '';
    return c === '#' ? t.wall : c === '=' ? t.cover : null;
  };
  return {
    w,
    h,
    material,
    wall,
    blocked: (x, y) => !inside(x, y) || !!wall(x, y) || isLiquid(material(x, y)),
  };
}

/** The liquid cells as few rectangles (cells): where moving tiles have to be. */
export function liquidAreas(map: LevelMap): { x: number; y: number; w: number; h: number }[] {
  const { w, h } = map;
  const open = new Set<number>();
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) if (isLiquid(map.material(x, y))) open.add(y * w + x);
  const out: ReturnType<typeof liquidAreas> = [];
  // the first cell in reading order: to the right as far as it goes, then down
  for (const i of open) {
    const [x, y] = [i % w, Math.floor(i / w)];
    let [aw, ah] = [1, 1];
    while (x + aw < w && open.has(i + aw)) aw++;
    const row = (r: number) => Array.from({ length: aw }, (_, k) => (y + r) * w + x + k);
    while (row(ah).every((k) => open.has(k))) ah++;
    for (let r = 0; r < ah; r++) for (const k of row(r)) open.delete(k);
    out.push({ x, y, w: aw, h: ah });
  }
  return out;
}

export interface Level extends LevelMap {
  def: LevelDef;
  /** the floor with its decals and the shadows of the walls, 32 px per cell */
  ground: Raster;
  walls: WallPiece[];
  /** the lamps in px */
  lamps: Lamp[];
}

export interface BuildOptions {
  /** the frame of the liquids and of blinking walls */
  frame?: number;
  /** liquids stay open: moving tiles go below (see `paintGround`) */
  holes?: boolean;
}

/** Paints the layers of a level. */
export function buildLevel(def: LevelDef, o: BuildOptions = {}): Level {
  const map = readLevel(def);
  const t = themeOf(def.theme);
  const seed = def.seed ?? 1;
  const { w, h } = map;
  const ground = paintGround(w, h, map.material, seed, { ...o, neon: t.neon });
  const put = (d: PlacedDecal) => {
    const pic = decal(d.id, d);
    ground.lay(pic, d.x * TILE - pic.w / 2, d.y * TILE - pic.h / 2);
  };
  // litter keeps away from liquids (half of it would swim) and does not hide behind walls
  const dry = (x: number, y: number) => !isLiquid(map.material(x, y));
  const free = (x: number, y: number) =>
    !map.blocked(x, y) &&
    !map.wall(x, y + 1) &&
    dry(x - 1, y) &&
    dry(x + 1, y) &&
    dry(x, y - 1) &&
    dry(x, y + 1);
  let room = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (free(x, y)) room++;
  for (const s of scatter(def.litter ?? Math.round(room / 14), w, h, t.decals, seed, free))
    put({ ...s, x: s.x / TILE, y: s.y / TILE });
  for (const d of def.decals ?? []) put(d);
  const shadows = wallShadows(w, h, (x, y) => !!map.wall(x, y));
  ground.lay(shadows, 0, 0);
  return {
    ...map,
    def,
    ground,
    walls: wallPieces(w, h, map.wall, seed, { neon: t.neon, frame: o.frame }),
    lamps: (def.lamps ?? []).map((l) => ({ ...l, x: l.x * TILE, y: l.y * TILE, r: l.r * TILE })),
  };
}

/** Something that stands on the floor: a sprite of a model, a figure, an effect. */
export interface Thing {
  pic: { w: number; h: number; data: Uint8ClampedArray };
  /** its foot point in the picture and on the map, px */
  ax: number;
  ay: number;
  x: number;
  y: number;
  /** the width of its shadow, px (0: none) */
  shadow?: number;
  /** light: drawn over the dark */
  add?: boolean;
}

/** The level with things on it as one picture. */
export function drawLevel(level: Level, things: Thing[] = []): Raster {
  const t = themeOf(level.def.theme);
  const out = level.ground.clone();
  for (const s of things) {
    if (!s.shadow) continue;
    const d = decal('shadow', { size: s.shadow });
    out.lay(d, s.x - d.w / 2 + 1, s.y - d.h / 2);
  }
  const all = [
    ...level.walls.map((p) => ({ foot: p.foot, draw: () => out.lay(p.pic, p.x, p.y) })),
    ...things
      .filter((s) => !s.add)
      .map((s) => ({ foot: s.y, draw: () => out.lay(s.pic, s.x - s.ax, s.y - s.ay) })),
  ].sort((a, b) => a.foot - b.foot);
  for (const a of all) a.draw();
  if (t.fog !== undefined) out.lay(fogTile(out.w, out.h, { color: t.fog, seed: 5, a: 0.26 }), 0, 0);
  if (t.night) out.lay(darkness(out.w, out.h, level.lamps, { a: t.night, color: t.dark }), 0, 0);
  drawLamps(out, level.lamps);
  for (const s of things) if (s.add) out.lay(s.pic, s.x - s.ax, s.y - s.ay, 1, true);
  const corners = t.night ? { color: t.dark, a: 0.6 } : { color: SHADE, a: 0.4 };
  out.lay(vignette(out.w, out.h, corners), 0, 0);
  return out;
}
