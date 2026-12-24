/**
 * Panzerschlacht – the world: the battlefield as a grid of cells (one per pixel: air, dirt,
 * bedrock, glass, concrete, fluid, things), the maps of every theme, what explosions, dirt and the glass
 * dome do to it, fluids that keep their volume, and how a tank stands on, drives over and falls
 * onto the ground. Shared by the server (the truth), the TV (replays the same changes) and the
 * phones (the map).
 *
 * Coordinates: pixels, x to the right, y DOWN. A tank's pose is its foot point (the middle under
 * its tracks) and `rot`, the rotation of its sprite in degrees (clockwise, in ROT_STEP steps):
 * the tank tilts with the ground – and on the planets of the space map it drives all the way
 * around (its "up" points away from the planet's middle). Projectiles always fall down.
 */
import { rng } from '../rng.ts';

export { rng };

// ------------------------------------------------------------------ cells

export const AIR = 0;
/** earth (destructible) */
export const DIRT = 1;
/** bedrock and planet cores: nothing destroys it */
export const ROCK = 2;
/** the glass dome (destructible like earth) */
export const GLASS = 3;
/** concrete: towers, hangars, bunkers, buildings (destructible) */
export const STONE = 4;
/** water or lava: kills a tank that touches it, flows, keeps its volume */
export const FLUID = 5;
/**
 * the things that stand around (sandbags, vehicles, ruins …): THING + the index in `World.things`,
 * one code per thing. Solid and destructible, and they fall down when nothing holds them
 */
export const THING = 6;
export const MAX_THINGS = 200;

export const isSolid = (c: number) =>
  c === DIRT || c === ROCK || c === GLASS || c === STONE || c >= THING;
const breakable = (c: number) => c === DIRT || c === GLASS || c === STONE || c >= THING;

// ------------------------------------------------------------------ tank geometry

/**
 * tank size: the hit box is a circle around the point TANK_CY above the foot point (the hull and
 * the player sitting in it); the tracks are 2 × TANK_HALF wide
 */
export const TANK_R = 13;
export const TANK_CY = 10;
export const TANK_HALF = 11;
/** steepest climb a tank can drive up (px up per px sideways, over the length of its tracks) */
export const MAX_CLIMB = 1.6;
/** a bump this high (px) is driven over – spikes up to 3 px wide are ignored altogether */
export const STEP_UP = 5;
/** the tank's sprite turns in steps of this many degrees */
export const ROT_STEP = 15;
/** the tracks touch the ground in these columns (left and right of the foot point) */
const TRACK = TANK_HALF - 1;
/** the ground is looked for this far below the tracks (more than STEP_UP: a tank lifted onto a
 * bump still finds the ground beside it) */
const REACH = STEP_UP + 3;

// ------------------------------------------------------------------ maps

export const THEMES = [
  'meadow',
  'desert',
  'snow',
  'night',
  'lava',
  'island',
  'warzone',
  'space',
  'city',
] as const;
export type Theme = (typeof THEMES)[number];

export const SIZES = ['s', 'm', 'l', 'xl'] as const;
export type Size = (typeof SIZES)[number];
/** width × height of the battlefield (always 16 : 9) */
export const DIMS: Record<Size, [number, number]> = {
  s: [512, 288],
  m: [640, 360],
  l: [768, 432],
  xl: [896, 504],
};
/** a sensible size for this many players */
export const autoSize = (n: number): Size => (n <= 3 ? 's' : n <= 5 ? 'm' : n <= 7 ? 'l' : 'xl');

export type Fluid = 'water' | 'lava';

export interface Planet {
  x: number;
  y: number;
  r: number;
}

/** what can stand around (the models: tanks-things.ts) */
export type ThingKind =
  | 'sandbags'
  | 'sandwall'
  | 'hedgehog'
  | 'teeth'
  | 'palisade'
  | 'wire'
  | 'bunker'
  | 'tent'
  | 'watchtower'
  | 'house'
  | 'gable'
  | 'chimney'
  | 'tower'
  | 'wall'
  | 'rampart'
  | 'breach'
  | 'windmill'
  | 'silo'
  | 'tank'
  | 'heavy'
  | 'wreck'
  | 'jeep'
  | 'truck'
  | 'halftrack'
  | 'fieldgun'
  | 'cannon'
  | 'radar'
  | 'plane'
  | 'helicopter'
  | 'boat'
  | 'excavator'
  | 'bulldozer'
  | 'oilpump'
  | 'watertower'
  | ExplosiveKind;
/** these go off when an explosion touches them */
export type ExplosiveKind = 'fueltank' | 'gasball' | 'rocket' | 'launcher' | 'bomb' | 'shells';
/** … with this radius and damage (at the centre) */
export const BOOMS: Record<ExplosiveKind, { r: number; dmg: number }> = {
  fueltank: { r: 34, dmg: 36 },
  gasball: { r: 36, dmg: 36 },
  rocket: { r: 38, dmg: 42 },
  launcher: { r: 30, dmg: 34 },
  bomb: { r: 26, dmg: 32 },
  shells: { r: 22, dmg: 26 },
};
export const boomOf = (k: ThingKind) =>
  (BOOMS as Partial<Record<ThingKind, { r: number; dmg: number }>>)[k] ?? null;

/** a thing, or a piece of one: where its picture is (the top left corner); its cells say what is left */
export interface Thing {
  k: ThingKind;
  x: number;
  y: number;
  /** facing (1 right, −1 left) */
  f: number;
}

export interface World {
  w: number;
  h: number;
  /** row by row: cells[y * w + x] */
  cells: Uint8Array;
  theme: Theme;
  /** the bottom rows (space: the planet cores) are bedrock; off: tanks can fall out */
  bedrock: boolean;
  fluid: Fluid | null;
  /** space: the planets (a tank's "up" points away from the nearest one) */
  planets: Planet[];
  things: Thing[];
}

/** a world on the wire */
export interface WorldView {
  w: number;
  h: number;
  theme: Theme;
  bedrock: boolean;
  fluid: Fluid | null;
  planets: Planet[];
  things: Thing[];
  /** encodeCells */
  cells: string;
}

export const emptyWorld = (w: number, h: number, theme: Theme = 'meadow'): World => ({
  w,
  h,
  cells: new Uint8Array(w * h),
  theme,
  bedrock: true,
  fluid: null,
  planets: [],
  things: [],
});

export const cloneWorld = (wd: World): World => ({
  ...wd,
  cells: wd.cells.slice(),
  things: wd.things.map((t) => ({ ...t })),
});

/** a kind of cell on the wire: a letter (a = air …), things: 'g', the index and a colon */
const letter = (c: number) => (c < THING ? String.fromCharCode(97 + c) : `g${c - THING}:`);

/** the cells column by column, as runs: the kind, then the length */
export function encodeCells(wd: World): string {
  const { w, h, cells } = wd;
  const out: string[] = [];
  let cur = -1,
    n = 0;
  for (let x = 0; x < w; x++)
    for (let y = 0; y < h; y++) {
      const c = cells[y * w + x];
      if (c === cur) n++;
      else {
        if (n) out.push(letter(cur) + n);
        cur = c;
        n = 1;
      }
    }
  if (n) out.push(letter(cur) + n);
  return out.join('');
}

export function decodeCells(str: string, w: number, h: number): Uint8Array {
  const cells = new Uint8Array(w * h);
  let p = 0;
  const total = w * h;
  for (const m of str.matchAll(/([a-f]|g(\d+):)(\d+)/g)) {
    const c = m[2] === undefined ? m[1].charCodeAt(0) - 97 : THING + Number(m[2]);
    const n = Number(m[3]);
    for (let i = 0; i < n && p < total; i++, p++) {
      if (c) cells[(p % h) * w + Math.floor(p / h)] = c;
    }
  }
  return cells;
}

export const toView = (wd: World): WorldView => ({
  w: wd.w,
  h: wd.h,
  theme: wd.theme,
  bedrock: wd.bedrock,
  fluid: wd.fluid,
  planets: wd.planets,
  things: wd.things.map((t) => ({ ...t })),
  cells: encodeCells(wd),
});

export const fromView = (v: WorldView): World => ({
  w: v.w,
  h: v.h,
  theme: v.theme,
  bedrock: v.bedrock,
  fluid: v.fluid,
  planets: v.planets,
  things: v.things.map((t) => ({ ...t })),
  cells: decodeCells(v.cells, v.w, v.h),
});

// ------------------------------------------------------------------ reading the grid

/** the cell at (x, y) – off the field it's air */
export function cellAt(wd: World, x: number, y: number): number {
  const xi = Math.floor(x),
    yi = Math.floor(y);
  if (xi < 0 || yi < 0 || xi >= wd.w || yi >= wd.h) return AIR;
  return wd.cells[yi * wd.w + xi];
}
export const solidAt = (wd: World, x: number, y: number) => isSolid(cellAt(wd, x, y));

/** the first solid cell from the top of column x (null: nothing, or fluid on top) */
export function dropAt(wd: World, x: number, from = 0): number | null {
  const xi = Math.floor(x);
  if (xi < 0 || xi >= wd.w) return null;
  for (let y = Math.max(0, Math.floor(from)); y < wd.h; y++) {
    const c = wd.cells[y * wd.w + xi];
    if (c === FLUID) return null;
    if (isSolid(c)) return y;
  }
  return null;
}

/** the first thing (ground or fluid) from the top of column x – the y below the field if none */
export function topAt(wd: World, x: number): number {
  const xi = Math.floor(x);
  if (xi < 0 || xi >= wd.w) return wd.h;
  for (let y = 0; y < wd.h; y++) if (wd.cells[y * wd.w + xi] !== AIR) return y;
  return wd.h;
}

// ------------------------------------------------------------------ changing the grid

export type Box = [number, number, number, number];

/** An explosion: the breakable ground inside the ellipse is gone (no bedrock, no fluid). */
export function carve(wd: World, cx: number, cy: number, rx: number, ry = rx): Box | null {
  const { w, h, cells } = wd;
  const x0 = Math.max(0, Math.floor(cx - rx)),
    x1 = Math.min(w - 1, Math.ceil(cx + rx));
  const y0 = Math.max(0, Math.floor(cy - ry)),
    y1 = Math.min(h - 1, Math.ceil(cy + ry));
  let hit = false;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const dx = (x + 0.5 - cx) / rx,
        dy = (y + 0.5 - cy) / ry;
      if (dx * dx + dy * dy > 1) continue;
      const i = y * w + x;
      if (breakable(cells[i])) {
        cells[i] = AIR;
        hit = true;
      }
    }
  return hit ? [x0, y0, x1, y1] : null;
}

/**
 * A clod of dirt: as much earth as the air inside the circle falls down each column and piles up
 * on the ground below (pushing fluid up, which keeps its volume).
 */
export function addDirt(wd: World, cx: number, cy: number, r: number): Box | null {
  const { w, h, cells } = wd;
  const x0 = Math.max(0, Math.ceil(cx - r)),
    x1 = Math.min(w - 1, Math.floor(cx + r));
  let hit = false,
    top = h;
  for (let x = x0; x <= x1; x++) {
    const dy = Math.sqrt(Math.max(0, r * r - (x + 0.5 - cx) ** 2));
    const a = Math.max(0, Math.ceil(cy - dy)),
      b = Math.min(h - 1, Math.floor(cy + dy));
    let n = 0;
    for (let y = a; y <= b; y++) if (cells[y * w + x] === AIR) n++;
    if (!n) continue;
    // the ground under the clod (through air and fluid)
    let g = a;
    while (g < h && !isSolid(cells[g * w + x])) g++;
    // the column above it: n earth, then the fluid that was there, then air
    let fluid = 0,
      y = g - 1;
    const seg: number[] = [];
    while (y >= 0 && (cells[y * w + x] === AIR || cells[y * w + x] === FLUID)) {
      if (cells[y * w + x] === FLUID) fluid++;
      seg.push(y);
      // enough room: past the clod and no fluid above
      if (y <= a && seg.length >= n + fluid && cells[(y - 1) * w + x] !== FLUID) break;
      y--;
    }
    for (let k = 0; k < seg.length; k++)
      cells[seg[k] * w + x] = k < n ? DIRT : k < n + fluid ? FLUID : AIR;
    if (seg.length) top = Math.min(top, seg[Math.min(seg.length - 1, n - 1)]);
    hit = true;
  }
  if (hit && wd.fluid) settleFluids(wd);
  return hit ? [x0, Math.max(0, top), x1, h - 1] : null;
}

/**
 * The glass dome: an arch of radius R standing on (cx, cy), 3 px thick; its ends reach down to
 * the ground, so it is closed even on uneven ground. Glass only goes where there is air (not into
 * the tanks in `keepFree`: [x, y, r] circles).
 */
export function placeDome(
  wd: World,
  cx: number,
  cy: number,
  R: number,
  keepFree: [number, number, number][] = [],
): Box {
  const { w, h, cells } = wd;
  const free = (x: number, y: number) =>
    !keepFree.some(([fx, fy, fr]) => (x + 0.5 - fx) ** 2 + (y + 0.5 - fy) ** 2 <= fr * fr);
  const x0 = Math.max(0, Math.floor(cx - R)),
    x1 = Math.min(w - 1, Math.ceil(cx + R));
  const y0 = Math.max(0, Math.floor(cy - R));
  for (let y = y0; y <= Math.min(h - 1, cy); y++)
    for (let x = x0; x <= x1; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      if (d > R || d <= R - 3) continue;
      const i = y * w + x;
      if (cells[i] === AIR && free(x, y)) cells[i] = GLASS;
    }
  // the walls at both ends, down to the ground
  for (const [a, b] of [
    [Math.round(cx - R), Math.round(cx - R + 3)],
    [Math.round(cx + R - 3), Math.round(cx + R)],
  ])
    for (let x = Math.max(0, a); x <= Math.min(w - 1, b); x++)
      for (let y = Math.max(0, Math.floor(cy)); y < h; y++) {
        const i = y * w + x;
        if (cells[i] !== AIR) break;
        if (free(x, y)) cells[i] = GLASS;
      }
  return [x0, y0, x1, h - 1];
}

// ------------------------------------------------------------------ things

/**
 * Scratch marks, one per cell, shared by all worlds: a mark counts only while it equals the stamp
 * of its walk, so nothing has to be cleared or allocated (an explosion asks for several walks over
 * up to 450,000 cells – on the server and again on the TV).
 */
let marks = new Int32Array(0);
/** a second number per cell: the next one in a queue, or the piece it belongs to */
let links = new Int32Array(0);
/** the cells of the fluid, one body after the other */
let pool = new Int32Array(0);
let lastStamp = 0;
function scratch(n: number) {
  if (marks.length >= n) return;
  marks = new Int32Array(n);
  links = new Int32Array(n);
  pool = new Int32Array(n);
  lastStamp = 0;
}
/** a stamp no cell has yet */
function newStamp(): number {
  if (lastStamp > 0x7ffffff0) {
    marks.fill(0);
    lastStamp = 0;
  }
  return ++lastStamp;
}

/**
 * The pieces of all things (cells ≥ THING) in one go, corners count: `only` takes just the cells of
 * that code. Each piece starts with its first cell row by row.
 */
function allPieces(wd: World, only = 0): { code: number; list: number[] }[] {
  const { w, h, cells } = wd;
  const n = w * h;
  scratch(n);
  const stamp = newStamp();
  const out: { code: number; list: number[] }[] = [];
  for (let i = 0; i < n; i++) {
    const code = cells[i];
    if (code < THING || (only && code !== only) || marks[i] === stamp) continue;
    const list = [i];
    marks[i] = stamp;
    for (let k = 0; k < list.length; k++) {
      const c = list[k];
      const x = c % w;
      const x0 = x > 0 ? -1 : 0,
        x1 = x < w - 1 ? 1 : 0;
      for (let row = c - w; row <= c + w; row += w) {
        if (row < 0 || row >= n) continue;
        for (let j = row + x0; j <= row + x1; j++) {
          if (cells[j] !== code || marks[j] === stamp) continue;
          marks[j] = stamp;
          list.push(j);
        }
      }
    }
    out.push({ code, list });
  }
  return out;
}

/** the cells of a thing, one list per piece that hangs together (corners count) */
export const pieces = (wd: World, code: number): number[][] =>
  allPieces(wd, code).map((p) => p.list);

/** a piece smaller than this crumbles */
const CRUMB = 6;

/**
 * Things after the ground changed: each piece that nothing holds any more falls straight down until
 * it lies on something (through a fluid, which moves up around it), or out of the field. Crumbs
 * vanish. Deterministic like the rest: the TV gets the same as the server.
 */
export function settleThings(wd: World): boolean {
  const { w, h, cells, things } = wd;
  const n = w * h;
  let changed = false;
  let left: { code: number; list: number[]; low: number }[] = [];
  // every thing's largest piece keeps its code, the others (negative) broke off
  const all = allPieces(wd).sort(
    (a, b) => a.code - b.code || b.list.length - a.list.length || a.list[0] - b.list[0],
  );
  let last = 0;
  for (const { code, list } of all) {
    const first = code !== last;
    last = code;
    if (list.length < CRUMB) {
      for (const c of list) cells[c] = AIR;
      changed = true;
      continue;
    }
    let low = 0;
    for (const c of list) if (c > low) low = c;
    left.push({ code: first ? code : -code, list, low });
  }
  // the lowest first; what lies on another one may have to wait for it, so go round again
  for (let round = 0; round < 12 && left.length; round++) {
    left.sort((a, b) => b.low - a.low);
    let moved = false;
    for (const p of left) {
      // its own cells don't hold it
      const own = newStamp();
      for (const c of p.list) marks[c] = own;
      let d = h;
      let edge = false;
      for (const c of p.list) {
        let j = c + w;
        if (j < n && marks[j] === own) continue;
        let free = 0;
        while (j < n && (marks[j] === own || cells[j] === AIR || cells[j] === FLUID)) {
          free++;
          j += w;
        }
        if (j >= n) edge = true;
        else if (free < d) d = free;
        if (!d) break;
      }
      if (!d) continue;
      moved = changed = true;
      const from = things[Math.abs(p.code) - THING];
      let code = p.code;
      if (code < 0) {
        // a piece that broke off is a thing of its own from now on (fuel and ammunition crumble)
        if (things.length < MAX_THINGS && !boomOf(from.k)) {
          things.push({ ...from });
          code = THING + things.length - 1;
        } else edge = true;
      }
      for (const c of p.list) cells[c] = AIR;
      if ((edge && d === h) || code < 0) {
        p.list = [];
        continue;
      }
      p.code = code;
      things[code - THING].y += d;
      // the fluid it falls into goes where it was
      let wet = 0;
      const to = p.list.map((c) => c + d * w);
      for (const c of to) {
        if (cells[c] === FLUID) wet++;
        cells[c] = code;
      }
      for (const c of [...p.list].sort((a, b) => b - a)) {
        if (!wet) break;
        if (cells[c] !== AIR) continue;
        cells[c] = FLUID;
        wet--;
      }
      p.list = to;
      p.low += d * w;
    }
    left = left.filter((p) => p.list.length);
    if (!moved) break;
  }
  return changed;
}

/** The explosive things an explosion (as in `carve`) touches: their indices. */
export function explosivesIn(wd: World, cx: number, cy: number, rx: number, ry = rx): number[] {
  const out = new Set<number>();
  if (!wd.things.length) return [];
  for (let y = Math.max(0, Math.floor(cy - ry)); y <= Math.min(wd.h - 1, Math.ceil(cy + ry)); y++)
    for (let x = Math.max(0, Math.floor(cx - rx)); x <= Math.min(wd.w - 1, cx + rx); x++) {
      const c = wd.cells[y * wd.w + x];
      if (c < THING || out.has(c - THING)) continue;
      if (((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 > 1) continue;
      if (boomOf(wd.things[c - THING].k)) out.add(c - THING);
    }
  return [...out];
}

/** The middle of what is left of a thing (null: nothing). */
export function thingMiddle(wd: World, index: number): [number, number] | null {
  const { w, cells } = wd;
  const code = THING + index;
  let sx = 0,
    sy = 0,
    n = 0;
  for (let i = cells.indexOf(code); i >= 0; i = cells.indexOf(code, i + 1)) {
    sx += i % w;
    sy += Math.floor(i / w);
    n++;
  }
  return n ? [Math.round(sx / n), Math.round(sy / n)] : null;
}

/** A thing goes off: nothing is left of it. */
export function removeThing(wd: World, index: number) {
  const { cells } = wd;
  const code = THING + index;
  for (let i = cells.indexOf(code); i >= 0; i = cells.indexOf(code, i + 1)) cells[i] = AIR;
}

/** After every change of the ground: things fall, fluids flow. */
export function settleWorld(wd: World) {
  if (wd.things.length) settleThings(wd);
  if (wd.fluid) settleFluids(wd);
}

// ------------------------------------------------------------------ fluids

/**
 * Lets all water (lava) flow: every connected body keeps its volume and fills the lowest cells it
 * can reach – it runs down into new craters and spills over a ridge only when its level gets
 * there. Bodies that reach each other merge and share one level. Nothing leaves the field.
 * Deterministic: the TV gets the same result as the server.
 */
export function settleFluids(wd: World): boolean {
  if (!wd.fluid) return false;
  const { w, h, cells } = wd;
  const n = w * h;
  scratch(n);
  // the bodies: the cells each one starts with
  const groups: Int32Array[] = [];
  const body = newStamp();
  let flows = false;
  let end = 0;
  for (let i = cells.indexOf(FLUID); i >= 0; i = cells.indexOf(FLUID, i + 1)) {
    if (marks[i] === body) continue;
    const start = end;
    pool[end++] = i;
    marks[i] = body;
    /** the deepest air next to the body */
    let air = -1;
    const visit = (nb: number) => {
      if (nb < 0 || nb >= n) return;
      const c = cells[nb];
      if (c === AIR) {
        if (nb > air) air = nb;
      } else if (c === FLUID && marks[nb] !== body) {
        marks[nb] = body;
        pool[end++] = nb;
      }
    };
    for (let k = start; k < end; k++) {
      const j = pool[k];
      const x = j % w;
      visit(j - w);
      visit(j + w);
      if (x > 0) visit(j - 1);
      if (x < w - 1) visit(j + 1);
    }
    groups.push(pool.subarray(start, end));
    // its first cell is in its top row: air deeper than that fills up, air up there stays
    if (Math.floor(air / w) > Math.floor(i / w)) flows = true;
  }
  // most explosions don't reach the fluid: every body lies as deep as it can already
  if (!flows) return false;

  const parent = groups.map((_, i) => i);
  const find = (a: number): number => (parent[a] === a ? a : (parent[a] = find(parent[a])));
  /** the body that filled a cell (only read for cells filled in this round) */
  const owner = new Int32Array(n);
  /** a queue per row: its first and last cell, `links` holds the one after a cell (−1: none) */
  const heads = new Int32Array(h);
  const tails = new Int32Array(h);
  for (let round = 0; round < groups.length + 1; round++) {
    if (round) for (let i = 0; i < n; i++) if (cells[i] === FLUID) cells[i] = AIR;
    // the bodies (merged ones together), the deepest first
    const roots = new Map<number, { root: number; parts: Int32Array[]; deep: number }>();
    groups.forEach((g, i) => {
      const root = find(i);
      let r = roots.get(root);
      if (!r) roots.set(root, (r = { root, parts: [], deep: 0 }));
      r.parts.push(g);
      let low = 0;
      for (const c of g) {
        cells[c] = AIR;
        if (c > low) low = c;
      }
      r.deep = Math.max(r.deep, Math.floor(low / w));
    });
    const order = [...roots.values()].sort((a, b) => b.deep - a.deep);
    let merged = false;
    for (const { root, parts } of order) {
      const seen = newStamp();
      let vol = 0;
      // the deepest reachable cell fills next (ties: first come)
      heads.fill(-1);
      let cur = 0;
      const push = (i: number) => {
        marks[i] = seen;
        links[i] = -1;
        const y = Math.floor(i / w);
        if (heads[y] < 0) heads[y] = i;
        else links[tails[y]] = i;
        tails[y] = i;
        if (y > cur) cur = y;
      };
      const reach = (nb: number) => {
        if (nb < 0 || nb >= n) return;
        const c = cells[nb];
        if (c === FLUID) {
          const other = find(owner[nb]),
            own = find(root);
          if (other !== own) {
            parent[other] = own;
            merged = true;
          }
        } else if (c === AIR && marks[nb] !== seen) push(nb);
      };
      for (const seeds of parts) {
        vol += seeds.length;
        for (const s of seeds) if (cells[s] === AIR && marks[s] !== seen) push(s);
      }
      while (vol > 0) {
        while (cur >= 0 && heads[cur] < 0) cur--;
        if (cur < 0) break;
        const i = heads[cur];
        heads[cur] = links[i];
        if (cells[i] !== AIR) continue;
        cells[i] = FLUID;
        owner[i] = root;
        vol--;
        const x = i % w;
        reach(i + w);
        if (x > 0) reach(i - 1);
        if (x < w - 1) reach(i + 1);
        reach(i - w);
      }
    }
    if (!merged) break;
  }
  // it keeps its volume: something moved when a cell that was wet is dry now
  for (const g of groups) for (const c of g) if (cells[c] !== FLUID) return true;
  return false;
}

// ------------------------------------------------------------------ tanks on the ground

/** which way is "up" at (x, y): away from the nearest planet in space, otherwise up */
export function upAt(wd: World, x: number, y: number): [number, number] {
  if (!wd.planets.length) return [0, -1];
  let best = wd.planets[0],
    bd = Infinity;
  for (const p of wd.planets) {
    const d = Math.hypot(x - p.x, y - p.y) - p.r;
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  const dx = x - best.x,
    dy = y - best.y;
  const d = Math.hypot(dx, dy);
  return d < 1 ? [0, -1] : [dx / d, dy / d];
}

/** the "up" of a tank sprite turned by rot degrees */
export function rotUp(rot: number): [number, number] {
  const a = (rot * Math.PI) / 180;
  return [Math.sin(a), -Math.cos(a)];
}

export interface Pose {
  x: number;
  y: number;
  rot: number;
}

export interface Stand extends Pose {
  /** ground under the tracks */
  ok: boolean;
  /** stuck in the ground (a wall where it wants to be) */
  blocked: boolean;
  /** the slope under the tracks (px up per px to the right, in the tank's own frame) */
  slope: number;
}

const normRot = (r: number) => {
  let a = r % 360;
  if (a > 180) a -= 360;
  if (a <= -180) a += 360;
  return a || 0; // no -0
};

/**
 * Where a tank put down near (x, y) stands: on the ground under its tracks, looked for from
 * STEP_UP above to REACH below. The three highest columns are ignored (thin spikes don't lift it);
 * the tilt is the slope under the tracks, in ROT_STEP steps (it keeps `prevRot` while the slope
 * is close to it, so it doesn't flicker between two steps).
 */
export function stand(wd: World, x: number, y: number, prevRot?: number): Stand {
  const [ux, uy] = upAt(wd, x, y);
  const rx = -uy,
    ry = ux;
  const ks: number[] = [];
  const hs: number[] = [];
  for (let k = -TRACK; k <= TRACK; k++) {
    const bx = x + rx * k,
      by = y + ry * k;
    for (let d = STEP_UP; d >= -REACH; d--) {
      if (solidAt(wd, bx + ux * d, by + uy * d)) {
        ks.push(k);
        hs.push(d);
        break;
      }
    }
  }
  if (hs.length < 4) return { x, y, rot: prevRot ?? 0, ok: false, blocked: false, slope: 0 };
  const sorted = [...hs].sort((a, b) => b - a);
  const H = sorted[Math.min(3, sorted.length - 1)];
  const blocked = H >= STEP_UP;
  // the slope under the tracks (the spikes cut off)
  let mk = 0,
    mh = 0;
  for (let i = 0; i < ks.length; i++) {
    mk += ks[i];
    mh += Math.min(hs[i], H);
  }
  mk /= ks.length;
  mh /= ks.length;
  let num = 0,
    den = 0;
  for (let i = 0; i < ks.length; i++) {
    num += (ks[i] - mk) * (Math.min(hs[i], H) - mh);
    den += (ks[i] - mk) ** 2;
  }
  const slope = den ? num / den : 0;
  const base = (Math.atan2(ux, -uy) * 180) / Math.PI;
  const tilt = Math.max(-60, Math.min(60, (Math.atan(slope) * 180) / Math.PI));
  const raw = normRot(base - tilt);
  let rot = normRot(Math.round(raw / ROT_STEP) * ROT_STEP);
  if (prevRot !== undefined && Math.abs(normRot(raw - prevRot)) < ROT_STEP * 0.8) rot = prevRot;
  return { x: x + ux * H, y: y + uy * H, rot, ok: true, blocked, slope };
}

/** fluid where the tracks and the hull are */
export function inFluid(wd: World, x: number, y: number): boolean {
  if (!wd.fluid) return false;
  const [ux, uy] = upAt(wd, x, y);
  const rx = -uy,
    ry = ux;
  for (let k = -TRACK; k <= TRACK; k += 2)
    for (let d = 0; d <= 5; d++)
      if (cellAt(wd, x + rx * k + ux * d, y + ry * k + uy * d) === FLUID) return true;
  return false;
}

/** off the field (fell out of the bottom or the sides) */
export const outside = (wd: World, x: number, y: number) =>
  y > wd.h + 6 || y < -wd.h || x < -30 || x > wd.w + 30;

export interface Settled extends Pose {
  /** gone: fell out of the field, or sank in the fluid */
  dead: null | 'fall' | 'sink';
}

/**
 * A tank after the ground changed: it stays, climbs out when buried, or falls (down – in space
 * towards its planet) until it stands again, sinks in a fluid or falls out of the field.
 */
export function settleTank(wd: World, p: Pose): Settled {
  let { x, y } = p;
  let rot = p.rot;
  for (let i = 0; i < 800; i++) {
    if (outside(wd, x, y)) return { x, y, rot, dead: 'fall' };
    if (inFluid(wd, x, y)) return { x, y, rot, dead: 'sink' };
    const s = stand(wd, x, y, rot);
    const [ux, uy] = upAt(wd, x, y);
    if (s.ok && !s.blocked) {
      if (inFluid(wd, s.x, s.y)) return { x: s.x, y: s.y, rot: s.rot, dead: 'sink' };
      return { x: s.x, y: s.y, rot: s.rot, dead: null };
    }
    if (s.ok) {
      // buried: climb out
      x += ux * STEP_UP;
      y += uy * STEP_UP;
      continue;
    }
    x -= ux * 2;
    y -= uy * 2;
    rot = s.rot;
  }
  return { x, y, rot, dead: 'fall' };
}

/**
 * Drives up to `dist` px to the left (−1) or right (1) of the tank (in space: around its planet),
 * one pixel at a time: over bumps up to STEP_UP, down ledges (never into the void), not up slopes
 * steeper than MAX_CLIMB, not into a fluid and not off the side of the field.
 */
export function driveTank(wd: World, p: Pose, dir: number, dist: number): Pose & { moved: number } {
  let cur: Pose = { ...p };
  let moved = 0;
  while (moved < dist - 1e-6) {
    const step = Math.min(1, dist - moved);
    const [ux, uy] = upAt(wd, cur.x, cur.y);
    const cx = cur.x - uy * dir * step,
      cy = cur.y + ux * dir * step;
    let s = stand(wd, cx, cy, cur.rot);
    if (!s.ok) {
      // a ledge: drop down to the ground below (not into the void)
      let found: Stand | null = null;
      for (let d = 3; d <= 90; d += 3) {
        if (outside(wd, cx - ux * d, cy - uy * d)) break;
        const t = stand(wd, cx - ux * d, cy - uy * d, cur.rot);
        if (t.ok) {
          found = t;
          break;
        }
      }
      if (!found) break;
      s = found;
    }
    if (s.blocked || s.slope * dir > MAX_CLIMB) break;
    if (inFluid(wd, s.x, s.y)) break;
    if (!wd.planets.length && (s.x < TANK_HALF || s.x > wd.w - TANK_HALF)) break;
    cur = { x: s.x, y: s.y, rot: s.rot };
    moved += step;
  }
  return { ...cur, moved };
}

/** where a crate at (x, y) ends up after the ground changed (null: fell out or sank) */
export function crateFall(wd: World, x: number, y: number): number | null {
  if (solidAt(wd, x, y)) {
    // buried: up to the top
    let yy = Math.floor(y);
    while (yy > 0 && solidAt(wd, x, yy - 1)) yy--;
    return yy;
  }
  for (let yy = Math.floor(y); yy < wd.h; yy++) {
    const c = cellAt(wd, x, yy);
    if (c === FLUID) return null;
    if (isSolid(c)) return yy;
  }
  return null;
}

// ------------------------------------------------------------------ random

// ------------------------------------------------------------------ building the maps

/** the smallest spread between two tanks at the start */
export const MIN_GAP = 50;

const smooth = (a: number, b: number, t: number) => {
  const x = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
};

/** rolling hills: a few overlapping waves, sometimes a mountain or a valley in the middle */
function hills(r: () => number, w: number, h: number, base: number, amp = 1): Float64Array {
  const k = h / 360;
  const surf = new Float64Array(w);
  const waves = Array.from({ length: 4 }, (_, i) => ({
    a: (40 - i * 8) * (0.5 + r()) * k * amp,
    f: (i + 1) * (0.6 + r() * 0.8) * (w / 640),
    p: r() * Math.PI * 2,
  }));
  const feature = Math.floor(r() * 3);
  const fh = (40 + r() * 50) * k * amp;
  for (let x = 0; x < w; x++) {
    let y = base;
    for (const wv of waves) y += wv.a * Math.sin((x / w) * Math.PI * 2 * wv.f + wv.p);
    const m = Math.exp(-(((x - w / 2) / (w * 0.12)) ** 2));
    if (feature === 1) y -= fh * m;
    else if (feature === 2) y += fh * 0.7 * m;
    surf[x] = y;
  }
  return surf;
}

/** n start columns, spread evenly with some jitter – only where `ok` (the nearest such column) */
function spread(
  r: () => number,
  n: number,
  w: number,
  ok: (x: number) => boolean = () => true,
): number[] {
  const margin = 24;
  const step = (w - margin * 2) / Math.max(1, n);
  const xs: number[] = [];
  for (let i = 0; i < n; i++) {
    const jitter = (r() - 0.5) * Math.max(0, step - MIN_GAP);
    const want = Math.round(margin + step * (i + 0.5) + jitter);
    let x = want;
    for (let d = 0; d < step / 2; d++) {
      if (ok(want + d)) {
        x = want + d;
        break;
      }
      if (ok(want - d)) {
        x = want - d;
        break;
      }
    }
    xs.push(Math.max(TANK_HALF + 2, Math.min(w - TANK_HALF - 2, x)));
  }
  return xs;
}

/** levels the ground under each start column (blending into the slope around it) */
function level(surf: Float64Array, xs: number[], cap = Infinity) {
  const w = surf.length;
  for (const x of xs) {
    let sum = 0,
      cnt = 0;
    for (let k = -TANK_HALF - 2; k <= TANK_HALF + 2; k++)
      if (x + k >= 0 && x + k < w) ((sum += surf[x + k]), cnt++);
    const y = Math.round(Math.min(cap, sum / cnt));
    const flatR = TANK_HALF + 2,
      blend = cap < Infinity ? 30 : 18;
    for (let k = -flatR - blend; k <= flatR + blend; k++) {
      if (x + k < 0 || x + k >= w) continue;
      const f = Math.min(1, Math.max(0, (flatR + blend - Math.abs(k)) / blend));
      surf[x + k] = surf[x + k] * (1 - f) + y * f;
    }
  }
}

/** fills the columns below the surface with earth (and the bedrock rows) */
function fillGround(wd: World, surf: Float64Array, ceil: number) {
  const { w, h, cells } = wd;
  const bed = h - Math.round(h * 0.022);
  for (let x = 0; x < w; x++) {
    const s = Math.round(Math.max(ceil, Math.min(h - 4, surf[x])));
    surf[x] = s;
    for (let y = s; y < h; y++) cells[y * w + x] = wd.bedrock && y >= bed ? ROCK : DIRT;
  }
}

/** fluid in every air cell below `lvl` that is open to the sky */
function flood(wd: World, lvl: number) {
  const { w, h, cells } = wd;
  for (let x = 0; x < w; x++)
    for (let y = 0; y < h; y++) {
      const i = y * w + x;
      if (cells[i] !== AIR) break;
      if (y >= lvl) cells[i] = FLUID;
    }
}

const rect = (wd: World, x0: number, y0: number, x1: number, y1: number, c: number) => {
  for (let y = Math.max(0, Math.round(y0)); y <= Math.min(wd.h - 1, Math.round(y1)); y++)
    for (let x = Math.max(0, Math.round(x0)); x <= Math.min(wd.w - 1, Math.round(x1)); x++)
      wd.cells[y * wd.w + x] = c;
};

/** the structures of the warzone (concrete, they act as ground) */
function tower(wd: World, x: number, g: number, r: () => number) {
  const k = wd.h / 360;
  const th = Math.round((50 + r() * 34) * k);
  rect(wd, x - 5, g - th, x + 5, g + 3, STONE);
  // the lookout on top, with battlements
  rect(wd, x - 10, g - th - 9, x + 10, g - th, STONE);
  for (let i = -10; i <= 10; i += 4) rect(wd, x + i, g - th - 13, x + i + 1, g - th - 10, STONE);
}
function hangar(wd: World, x: number, g: number, surf: Float64Array) {
  const k = wd.h / 360;
  const R = Math.round(30 * k);
  // flatten the ground under it
  for (let c = x - R - 2; c <= x + R + 2; c++) {
    if (c < 0 || c >= wd.w) continue;
    for (let y = 0; y < wd.h; y++) {
      const i = y * wd.w + c;
      if (wd.cells[i] === ROCK) break;
      wd.cells[i] = y >= g ? DIRT : AIR;
    }
    surf[c] = g;
  }
  for (let y = g - R; y < g; y++)
    for (let c = x - R; c <= x + R; c++) {
      const d = Math.hypot(c + 0.5 - x, y + 0.5 - g);
      if (d <= R && d > R - 4 && c >= 0 && c < wd.w) wd.cells[y * wd.w + c] = STONE;
    }
}
function bunker(wd: World, x: number, g: number) {
  const k = wd.h / 360;
  const hh = Math.round(16 * k);
  for (let r = 0; r < hh; r++) {
    const hw = Math.round(14 * k + r * 0.6);
    rect(wd, x - hw, g - hh + r, x + hw, g - hh + r, r === Math.round(hh * 0.35) ? AIR : STONE);
  }
  rect(
    wd,
    x - 12 * k,
    g - hh + Math.round(hh * 0.35),
    x - 9 * k,
    g - hh + Math.round(hh * 0.35),
    STONE,
  );
  rect(
    wd,
    x + 9 * k,
    g - hh + Math.round(hh * 0.35),
    x + 12 * k,
    g - hh + Math.round(hh * 0.35),
    STONE,
  );
}

export interface Built {
  world: World;
  /** the tanks' start poses (standing on the ground) */
  spawns: Pose[];
}

/** The battlefield of a round: the theme's map for n tanks. */
export function buildWorld(
  theme: Theme,
  size: Size,
  n: number,
  seed: number,
  bedrock = true,
): Built {
  const r = rng(seed);
  const [w, h] = DIMS[size];
  const k = h / 360;
  const wd = emptyWorld(w, h, theme);
  wd.bedrock = bedrock;
  const ceil = Math.round(40 * k);
  let starts: [number, number][] = [];

  if (theme === 'space') {
    // planets: one for every tank and a spare one
    const count = n + 1 + (w > 700 ? 1 : 0);
    let rad = [0.075, 0.12];
    for (let attempt = 0; attempt < 30 && wd.planets.length < count; attempt++) {
      wd.planets = [];
      for (let tries = 0; tries < 400 && wd.planets.length < count; tries++) {
        const pr = Math.max(20, Math.round(h * (rad[0] + r() * (rad[1] - rad[0]))));
        const px = Math.round(pr + 14 + r() * (w - 2 * pr - 28));
        const py = Math.round(h * 0.22 + pr * 0.5 + r() * (h * 0.7 - pr * 1.5));
        if (wd.planets.some((p) => Math.hypot(p.x - px, p.y - py) < p.r + pr + 40)) continue;
        wd.planets.push({ x: px, y: py, r: pr });
      }
      rad = [rad[0] * 0.9, rad[1] * 0.9];
    }
    wd.planets.sort((a, b) => a.x - b.x);
    for (const p of wd.planets) {
      const a1 = r() * 6.3,
        a2 = r() * 6.3;
      for (let y = p.y - p.r - 4; y <= p.y + p.r + 4; y++)
        for (let x = p.x - p.r - 4; x <= p.x + p.r + 4; x++) {
          if (x < 0 || y < 0 || x >= w || y >= h) continue;
          const d = Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y);
          const a = Math.atan2(y - p.y, x - p.x);
          const rr = p.r * (1 + 0.05 * Math.sin(3 * a + a1) + 0.03 * Math.sin(7 * a + a2));
          if (d <= rr) wd.cells[y * w + x] = bedrock && d <= p.r * 0.35 ? ROCK : DIRT;
        }
    }
    // everybody on a planet of their own (as far as there are planets), towards the top
    const order = wd.planets.map((_, i) => i);
    const pick = Array.from(
      { length: n },
      (_, i) => order[Math.round(((i + 0.5) * order.length) / n - 0.5) % order.length],
    );
    starts = pick.map((pi) => {
      const p = wd.planets[pi];
      const a = -Math.PI / 2 + (r() - 0.5) * 1.4;
      return [p.x + Math.cos(a) * (p.r + 10), p.y + Math.sin(a) * (p.r + 10)];
    });
  } else if (theme === 'city') {
    const street = Math.round(h * 0.86);
    const surf = new Float64Array(w).fill(street);
    fillGround(wd, surf, ceil);
    const tops: [number, number, number][] = [];
    let x = 4 + Math.round(r() * 10);
    while (x < w - 30) {
      // narrow enough that everybody gets a roof
      const most = Math.max(30, (w - 8) / (n + 1) - 12);
      const bw = Math.min(
        w - 4 - x,
        Math.round(Math.min(most, (30 + r() * 30) * Math.max(1, k * 0.9))),
      );
      if (bw < 26) break;
      const bh = Math.round(h * (0.16 + r() * 0.4));
      rect(wd, x, street - bh, x + bw - 1, street - 1, STONE);
      // a ledge on the roof now and then
      if (r() < 0.4)
        rect(wd, x + 3, street - bh - 4, x + Math.round(bw / 3), street - bh - 1, STONE);
      tops.push([x + bw / 2, street - bh, bw]);
      x += bw + Math.round(5 + r() * 12);
    }
    const wide = tops.filter((t) => t[2] >= 30);
    const list = wide.length >= n ? wide : tops;
    starts = Array.from({ length: n }, (_, i) => {
      const t = list[Math.round(((i + 0.5) * list.length) / n - 0.5) % list.length];
      return [t[0], t[1] - 6];
    });
  } else {
    const lava = theme === 'lava',
      island = theme === 'island',
      war = theme === 'warzone';
    let surf: Float64Array;
    let sea = Infinity;
    if (island) {
      sea = Math.round(h * 0.64);
      const top = hills(r, w, h, h * 0.44, 0.45);
      const c = w / 2 + (r() - 0.5) * w * 0.08;
      const a = w * (0.33 + r() * 0.05);
      surf = new Float64Array(w);
      for (let x = 0; x < w; x++) {
        const t = Math.abs(x - c) / a;
        const bed = h * 0.86 + Math.sin(x / 17) * 3 * k;
        surf[x] = top[x] + (bed - top[x]) * smooth(0.72, 1.05, t);
      }
    } else if (lava) {
      sea = Math.round(h * 0.72);
      surf = hills(r, w, h, h * (0.52 + r() * 0.06), 1.1);
      // jagged rock, and two or three deep cracks
      for (let x = 0; x < w; x++) surf[x] += Math.abs(Math.sin(x / (5 + (x % 3)))) * 5 * k;
      const cracks = 2 + Math.floor(r() * 2);
      for (let i = 0; i < cracks; i++) {
        const cx = w * (0.18 + (0.64 * (i + r() * 0.6)) / cracks);
        const cw = w * (0.04 + r() * 0.03);
        for (let x = 0; x < w; x++)
          surf[x] = Math.max(
            surf[x],
            surf[x] + (h * 0.84 - surf[x]) * Math.exp(-(((x - cx) / cw) ** 2)),
          );
      }
    } else {
      surf = hills(r, w, h, h * (0.55 + r() * 0.12), war ? 0.7 : 1);
    }
    for (let x = 0; x < w; x++) surf[x] = Math.max(ceil, Math.min(h - 12 * k, surf[x]));
    const dry = (x: number) => {
      for (let d = -TANK_HALF - 4; d <= TANK_HALF + 4; d++) {
        const c = Math.round(x + d);
        if (c < 0 || c >= w || surf[c] > sea - 14 * k) return false;
      }
      return true;
    };
    const xs = spread(r, n, w, dry);
    // on the lava and the island everybody starts on dry land (raised where there was none)
    level(surf, xs, sea - 18 * k);
    fillGround(wd, surf, ceil);
    if (war) {
      // towers, hangars, bunkers between the tanks
      const count = 2 + Math.floor(w / 320);
      const taken = [...xs];
      for (let i = 0; i < count; i++) {
        for (let tries = 0; tries < 30; tries++) {
          const x = Math.round(30 + r() * (w - 60));
          if (taken.some((t) => Math.abs(t - x) < 46 * k)) continue;
          taken.push(x);
          const kind = Math.floor(r() * 3);
          const g = Math.round(surf[Math.max(0, Math.min(w - 1, x))]);
          if (kind === 0) tower(wd, x, g, r);
          else if (kind === 1) hangar(wd, x, g, surf);
          else bunker(wd, x, g);
          break;
        }
      }
    }
    if (lava || island) {
      wd.fluid = lava ? 'lava' : 'water';
      flood(wd, sea);
    }
    starts = xs.map((x) => [x, surf[x] - 4]);
  }
  const spawns = starts.map(([x, y]) => {
    const s = settleTank(wd, { x, y, rot: 0 });
    return { x: s.x, y: s.y, rot: s.rot };
  });
  return { world: wd, spawns };
}
