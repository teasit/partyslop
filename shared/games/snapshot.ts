/**
 * Schnappschuss Spektakel – everybody runs through a small hedge maze at the same time and tries to
 * take photos of the others. The stick walks and turns (seen from behind: the camera always looks
 * where the player walks), the held shutter looks through the camera, letting go takes the photo.
 * What counts: how close somebody is, how central in the frame, and whether they face the camera.
 *
 * This file is shared by the server (simulation, photos), the phones (prediction) and the TV: the
 * maze is built from a seed and a size, so all of them get the same one.
 */
import { stickAxis, wrapDeg, type PadMsg } from '../controller.ts';
import { clamp, type Box, type Pt } from '../kit/geom.ts';
import { blockedAt, centreOf, solidTile, type Grid } from '../kit/grid.ts';
import { farApart } from '../kit/mapgen.ts';
import { outOfBox, outOfCircle } from '../kit/move.ts';
import { rng } from '../rng.ts';

// ------------------------------------------------------------------ sizes (metres, degrees, ms)

/** a passage and the hedge next to it: 3 m to walk, 1 m of hedge */
const PITCH = 4;
const HEDGE_T = 1;
/** nobody looks over a hedge */
export const HEDGE_H = 2.4;
export const PLAYER_R = 0.45;
/** camera height above the ground */
export const EYE = 1.6;
/** m/s at full stick */
export const SPEED = 4.8;
/** degrees per second the stick turns at full push sideways (see stickAxis for the curve) */
export const TURN = 150;
/** … and while looking through the camera: fine aiming */
export const AIM_TURN = 0.45;
/** field of view of the camera: horizontal, vertical (full angles; the photo is 16:9) and the range */
export const FOV_H = 56;
export const FOV_V = 32;
export const RANGE = 24;
export const TICK_MS = 50;
/** the dead zone of the stick (each axis) */
export const STICK_DEAD = 0.15;

/** being photographed dazzles: no walking, no photos … */
export const DAZZLE_MS = 3000;
/** … and for so long after it nobody can take another photo of that player */
export const SAFE_MS = 3000;
/** whoever caught somebody runs faster for a moment: time to get away */
export const BOOST_MS = 3000;
export const SPEED_BOOST = 1.4;

// ------------------------------------------------------------------ the maze

/** cells across and down, and how many dead ends stay (the others get a second way out) */
export const SIZES = {
  small: { w: 7, h: 5, ends: 3 },
  medium: { w: 9, h: 7, ends: 5 },
  large: { w: 12, h: 8, ends: 7 },
} as const;
export type MazeSize = keyof typeof SIZES;
export const MAZE_SIZES = Object.keys(SIZES) as MazeSize[];
export type MazeSetting = 'auto' | MazeSize;

/** The size a game is played on: as set, or the one that fits the number of players. */
export function mazeSize(setting: unknown, players: number): MazeSize {
  if (MAZE_SIZES.includes(setting as MazeSize)) return setting as MazeSize;
  return players <= 3 ? 'small' : players <= 5 ? 'medium' : 'large';
}

/** What stands in the dead ends. */
export const PROPS = ['bench', 'gnome', 'topiary', 'scarecrow', 'sunflowers'] as const;
export interface MazeProp {
  kind: (typeof PROPS)[number];
  x: number;
  y: number;
  /** where it looks (degrees, as a yaw) */
  yaw: number;
}

export interface Maze {
  seed: number;
  size: MazeSize;
  /** metres */
  w: number;
  h: number;
  /**
   * The maze in tiles: odd rows and columns are the cells, the ones between them hedge (1) or an
   * opening (0). The middle of tile (x, y) is at `tileAt`.
   */
  grid: Grid;
  /** the hedges, as long as they are straight: they stop walking and looking */
  hedges: Box[];
  /** the fountain in the middle of the square: it stops walking, one looks over it */
  fountain: Pt & { r: number };
  /** in the dead ends: they stop walking, one looks over them */
  props: MazeProp[];
  blocks: Box[];
  spawns: Pt[];
}

/** The middle of a tile in metres … */
export const tileAt = (tx: number, ty: number): Pt => ({
  x: tx * (PITCH / 2) + HEDGE_T / 2,
  y: ty * (PITCH / 2) + HEDGE_T / 2,
});
/** … and the cell (its tile) around a point. */
export function cellAt(m: Maze, x: number, y: number): [number, number] {
  const cell = (v: number, n: number) =>
    2 * clamp(Math.floor((v - HEDGE_T / 2) / PITCH), 0, (n - 3) / 2) + 1;
  return [cell(x, m.grid.w), cell(y, m.grid.h)];
}

const STEPS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
] as const;

/** The directions one can walk from a cell. */
const waysOut = (g: Grid, tx: number, ty: number) =>
  STEPS.filter(([dx, dy]) => !blockedAt(g, tx + dx, ty + dy));

/** Builds the maze of a seed (the same on the server, the phones and the TV). */
export function buildMaze(seed: number, size: MazeSize): Maze {
  const { w: cw, h: ch, ends } = SIZES[size];
  const r = rng(seed);
  const pick = <T>(l: readonly T[]) => l[Math.floor(r() * l.length)];
  const w = cw * 2 + 1,
    h = ch * 2 + 1;
  const cells = new Uint8Array(w * h).fill(1);
  const grid: Grid = { w, h, cells };
  const at = (x: number, y: number) => y * w + x;
  const inside = (x: number, y: number) => x > 0 && y > 0 && x < w - 1 && y < h - 1;

  // a random walk that goes back when it is stuck: long winding passages, all connected
  const stack: [number, number][] = [[1, 1]];
  cells[at(1, 1)] = 0;
  while (stack.length) {
    const [x, y] = stack[stack.length - 1];
    const next = STEPS.filter(
      ([dx, dy]) => inside(x + 2 * dx, y + 2 * dy) && cells[at(x + 2 * dx, y + 2 * dy)],
    );
    if (!next.length) {
      stack.pop();
      continue;
    }
    const [dx, dy] = pick(next);
    cells[at(x + dx, y + dy)] = 0;
    cells[at(x + 2 * dx, y + 2 * dy)] = 0;
    stack.push([x + 2 * dx, y + 2 * dy]);
  }

  // the square in the middle: 2 × 2 cells, with at least three ways in
  const mx = 2 * Math.floor(cw / 2),
    my = 2 * Math.floor(ch / 2);
  for (let y = my - 1; y <= my + 1; y++) for (let x = mx - 1; x <= mx + 1; x++) cells[at(x, y)] = 0;
  const doors = [-1, 1].flatMap((a) =>
    [-2, 2].flatMap((b) => [at(mx + a, my + b), at(mx + b, my + a)]),
  );
  for (let shut = doors.filter((i) => cells[i]); doors.length - shut.length < 3;)
    cells[shut.splice(Math.floor(r() * shut.length), 1)[0]] = 0;

  // few dead ends: the others are opened towards the neighbour with the fewest ways
  const deadEnds = () => {
    const out: [number, number][] = [];
    for (let y = 1; y < h; y += 2)
      for (let x = 1; x < w; x += 2) if (waysOut(grid, x, y).length === 1) out.push([x, y]);
    return out;
  };
  for (let dead = deadEnds(); dead.length > ends; dead = deadEnds()) {
    const [x, y] = pick(dead);
    const shut = STEPS.filter(([dx, dy]) => cells[at(x + dx, y + dy)] && inside(x + dx, y + dy));
    const least = Math.min(...shut.map(([dx, dy]) => waysOut(grid, x + 2 * dx, y + 2 * dy).length));
    const [dx, dy] = pick(
      shut.filter(([a, b]) => waysOut(grid, x + 2 * a, y + 2 * b).length === least),
    );
    cells[at(x + dx, y + dy)] = 0;
  }

  // hedges: every straight run is one box, so nobody gets caught on a seam
  const hedges: Box[] = [];
  const T = HEDGE_T / 2;
  const wall = (ax: number, ay: number, bx: number, by: number) => {
    const a = tileAt(ax, ay),
      b = tileAt(bx, by);
    hedges.push({ x0: a.x - T, y0: a.y - T, x1: b.x + T, y1: b.y + T });
  };
  for (let y = 0; y < h; y += 2)
    for (let x = 0, from = -1; x <= w; x++) {
      if (x < w && cells[at(x, y)]) from = from < 0 ? x : from;
      else {
        if (from >= 0 && x - from > 1) wall(from, y, x - 1, y);
        from = -1;
      }
    }
  for (let x = 0; x < w; x += 2)
    for (let y = 0, from = -1; y <= h; y++) {
      if (y < h && cells[at(x, y)]) from = from < 0 ? y : from;
      else {
        if (from >= 0 && y - from > 1) wall(x, from, x, y - 1);
        from = -1;
      }
    }

  // the fountain takes the middle of the square: ways go around it
  cells[at(mx, my)] = 1;
  const fountain = { ...tileAt(mx, my), r: 1.3 };

  // something to find in every dead end, at its far hedge
  const kinds = [...PROPS];
  const props: MazeProp[] = [];
  const blocks: Box[] = [];
  for (const [x, y] of deadEnds()) {
    const [dx, dy] = waysOut(grid, x, y)[0];
    if (!kinds.length) kinds.push(...PROPS);
    const kind = kinds.splice(Math.floor(r() * kinds.length), 1)[0];
    const c = tileAt(x, y);
    const p = { x: c.x - dx * 1.1, y: c.y - dy * 1.1 };
    props.push({ kind, ...p, yaw: (Math.atan2(dy, dx) * 180) / Math.PI });
    const wide = kind === 'bench' || kind === 'sunflowers' ? 0.9 : 0.4;
    const [hx, hy] = dx ? [0.35, wide] : [wide, 0.35];
    blocks.push({ x0: p.x - hx, y0: p.y - hy, x1: p.x + hx, y1: p.y + hy });
  }

  const far = tileAt(w - 1, h - 1);
  // eight places as far from each other as the maze allows
  const spawns = farApart(grid, 8).map((p) => tileAt(p.x - 0.5, p.y - 0.5));
  const m = { seed, size, w: far.x + T, h: far.y + T, grid, hedges, fountain, props, blocks };
  return { ...m, spawns };
}

/** The direction (a yaw) with the longest free view from a cell: how players start. */
export function openYaw(m: Maze, x: number, y: number): number {
  const see = ([dx, dy]: readonly [number, number]) => {
    let d = 0;
    while (d < RANGE && lineOfSight(m, { x, y }, { x: x + dx * (d + 1), y: y + dy * (d + 1) })) d++;
    return d;
  };
  const [dx, dy] = STEPS.reduce((a, b) => (see(b) > see(a) ? b : a));
  return (Math.atan2(dy, dx) * 180) / Math.PI;
}

/** All cells and openings one can stand in (metres). */
export function freeSpots(m: Maze): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < m.grid.w * m.grid.h; i++) {
    if (solidTile(m.grid, i)) continue;
    const c = centreOf(m.grid, i);
    out.push(tileAt(c.x - 0.5, c.y - 0.5));
  }
  return out;
}

// ------------------------------------------------------------------ movement

export interface Mover {
  x: number;
  y: number;
  /** direction of the camera (degrees, 0 = east, 90 = south – screen coordinates) */
  yaw: number;
  moving: boolean;
}

/** Pushes a point out of everything that stands in the way. */
export function collide(m: Maze, p: Pt) {
  for (let it = 0; it < 3; it++) {
    outOfCircle(p, m.fountain.x, m.fountain.y, m.fountain.r + PLAYER_R);
    for (const b of m.blocks) outOfBox(p, b, PLAYER_R);
    for (const b of m.hedges) outOfBox(p, b, PLAYER_R);
  }
}

/** Degrees per second the stick's x turns (curved: a light push turns slowly, for aiming). */
export function turnRate(x: number): number {
  return stickAxis(x, STICK_DEAD) * TURN;
}

/** degrees per second of a turn round */
const U_TURN = 480;

/**
 * Pulling the stick back turns the player round – once per pull, whichever way the stick leans.
 * There is no walking backwards: the camera always looks where the player walks.
 */
export class TurnRound {
  /** degrees still to turn (+ = clockwise) */
  left = 0;
  private armed = true;

  /** The degrees to turn in this step. */
  update(stick: Pt, dt: number): number {
    if (stick.y < 0.3) this.armed = true;
    else if (this.armed && stick.y > 0.6 && stick.y > Math.abs(stick.x)) {
      this.armed = false;
      this.left = stick.x < 0 ? -180 : 180;
    }
    const d = clamp(this.left, -U_TURN * dt, U_TURN * dt);
    this.left -= d;
    return d;
  }

  stop() {
    this.left = 0;
  }
}

/**
 * One step of a player: the stick's y walks forward, its x turns. A phone sends its heading (`h`) –
 * it turns by itself – and the heading wins; without one (tests) the stick turns here. `aiming`:
 * looking through the camera one stands still.
 */
export function step(
  m: Maze,
  p: Mover,
  stick: { x: number; y: number; h?: number },
  dt: number,
  { speed = 1, aiming = false }: { speed?: number; aiming?: boolean } = {},
) {
  if (stick.h != null && Number.isFinite(stick.h)) p.yaw = wrapDeg(stick.h);
  else p.yaw = wrapDeg(p.yaw + turnRate(stick.x) * (aiming ? AIM_TURN : 1) * dt);
  p.moving = false;
  const f = Math.max(0, stickAxis(-stick.y, STICK_DEAD, 1));
  if (!f || aiming) return;
  const rad = (p.yaw * Math.PI) / 180;
  const dist = SPEED * speed * (0.35 + 0.65 * f) * dt;
  const to = { x: p.x + Math.cos(rad) * dist, y: p.y + Math.sin(rad) * dist };
  collide(m, to);
  p.moving = Math.hypot(to.x - p.x, to.y - p.y) > 1e-4;
  p.x = to.x;
  p.y = to.y;
}

// ------------------------------------------------------------------ photos

/** Is there no hedge between two points? */
export function lineOfSight(m: Maze, a: Pt, b: Pt): boolean {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  return !m.hedges.some((box) => {
    let t0 = 0,
      t1 = 1;
    const slab = (p: number, d: number, lo: number, hi: number) => {
      if (Math.abs(d) < 1e-9) return p > lo && p < hi;
      const u = (lo - p) / d,
        v = (hi - p) / d;
      t0 = Math.max(t0, Math.min(u, v));
      t1 = Math.min(t1, Math.max(u, v));
      return t0 < t1;
    };
    return slab(a.x, dx, box.x0, box.x1) && slab(a.y, dy, box.y0, box.y1);
  });
}

/** Someone who can be on a photo (`safe`: dazzled or just recovered – they don't count). */
export type Target = Mover & { pid: string; safe?: boolean };

/** Where a target appears in the camera: hx −1 … 1 is inside the frame (+ = right). */
export interface Sighting {
  hx: number;
  dist: number;
  /** the target looks towards the camera */
  front: boolean;
}

/** the target faces the camera when it looks back along the line within this angle */
const FRONT = 60;

/** Where `t` is seen from the camera of `m` (null: outside of ± `maxH` frames, too far, hidden). */
export function sight(m: Maze, me: Mover, t: Mover, maxH = 1): Sighting | null {
  const dist = Math.hypot(t.x - me.x, t.y - me.y);
  if (dist > RANGE || dist < 0.05) return null;
  const bearing = (Math.atan2(t.y - me.y, t.x - me.x) * 180) / Math.PI;
  const hx = wrapDeg(bearing - me.yaw) / (FOV_H / 2);
  if (Math.abs(hx) > maxH || !lineOfSight(m, me, t)) return null;
  return { hx, dist, front: Math.abs(wrapDeg(t.yaw - bearing - 180)) < FRONT };
}

/** The points of one player on a photo: together 100 at most. */
export const POINTS = { near: 40, aim: 40, front: 20 } as const;
/** as close as it gets (m), and from where on being close gives nothing */
const NEAR = { full: 2, none: 18 } as const;

export const nearPoints = (dist: number) =>
  Math.round(POINTS.near * clamp((NEAR.none - dist) / (NEAR.none - NEAR.full), 0, 1));
/** hx: 0 = in the middle, ±1 = at the edge */
export const aimPoints = (hx: number) => Math.round(POINTS.aim * clamp(1 - Math.abs(hx), 0, 1));

export interface Caught {
  pid: string;
  near: number;
  aim: number;
  /** from the front: POINTS.front on top */
  front: boolean;
  pts: number;
  /** what it adds to the score: only the best photo of every player counts (0: there was a better one) */
  gain: number;
}

/**
 * Everybody the camera of `me` catches right now, and who was in the frame but can't be photographed
 * yet. `best`: the points of the best photo of each player so far.
 */
export function photo(
  m: Maze,
  me: Mover,
  others: Target[],
  best: Readonly<Record<string, number>>,
): { caught: Caught[]; safe: string[] } {
  const caught: Caught[] = [];
  const safe: string[] = [];
  for (const t of others) {
    const s = sight(m, me, t);
    if (!s) continue;
    if (t.safe) {
      safe.push(t.pid);
      continue;
    }
    const near = nearPoints(s.dist),
      aim = aimPoints(s.hx);
    const pts = Math.max(1, near + aim + (s.front ? POINTS.front : 0));
    const gain = Math.max(0, pts - (best[t.pid] ?? 0));
    caught.push({ pid: t.pid, near, aim, front: s.front, pts, gain });
  }
  return { caught, safe };
}

export const sumPts = (caught: Caught[]) => caught.reduce((a, c) => a + c.pts, 0);
export const sumGain = (caught: Caught[]) => caught.reduce((a, c) => a + c.gain, 0);

/** The colour step of a photo worth `pts` (0 none, 1 red, 2 orange, 3 yellow, 4 green). */
export function qualityStep(pts: number): 0 | 1 | 2 | 3 | 4 {
  return pts <= 0 ? 0 : pts < 35 ? 1 : pts < 55 ? 2 : pts < 78 ? 3 : 4;
}

// ------------------------------------------------------------------ contract

export interface SnapSettings {
  /** seconds of the round */
  duration: number;
  /** seconds the flash needs to charge after a photo */
  cooldown: number;
  maze: MazeSetting;
}

/** Which maze this game is played in. */
export interface MazeRef {
  seed: number;
  size: MazeSize;
}

/**
 * A player on the field (tick), in `order`: [x, y, yaw, moving, flash ready, aiming (looking through
 * the camera), dazzled, safe (dazzled or just recovered), fast (just caught somebody)] – 0/1 from
 * `moving` on.
 */
export type TickRow = [number, number, number, number, number, number, number, number, number];

/** Somebody on a photo, as they stood: [pid, x, y, yaw]. */
export type SceneRow = [string, number, number, number];

export interface PhotoInfo {
  id: number;
  pid: string;
  x: number;
  y: number;
  yaw: number;
  caught: Caught[];
  /** the points of everybody on it */
  pts: number;
  /** what it added to the score (0: nobody on it, or there were better ones) */
  gain: number;
  /** everybody around (for drawing the picture) */
  scene: SceneRow[];
}

/** pid → the points of the best photo of them */
export type Album = Record<string, number>;

export type SnapHostView =
  | {
      screen: 'intro';
      key: string;
      /** the maze of this game (the TV shows it from above) */
      maze: MazeRef;
      endsAt: number;
      duration: number;
      cooldown: number;
    }
  | {
      screen: 'field';
      key: string;
      maze: MazeRef;
      endsAt: number;
      order: string[];
      /** pid → points so far */
      scores: Record<string, number>;
      albums: Record<string, Album>;
      /** the last photos (newest last) */
      photos: PhotoInfo[];
      done: boolean;
    }
  | {
      screen: 'show';
      key: string;
      maze: MazeRef;
      order: string[];
      /** the best photo of every player, the winner's last */
      photos: PhotoInfo[];
      idx: number;
      /** rate: the points count up (2 s), hold: the picture stays (3 s) */
      stage: 'rate' | 'hold';
      /** who pressed stop (the show waits) */
      paused: string | null;
      /** the final points of the players whose photo was shown */
      totals: Record<string, number>;
      final: boolean;
    };

export type SnapPlayerView =
  | { screen: 'intro'; key: string; cooldown: number }
  | {
      screen: 'play';
      key: string;
      /** the own pid, the maze and the order of the tick rows */
      me: string;
      maze: MazeRef;
      order: string[];
      endsAt: number;
      score: number;
      /** server time when the flash is charged again (0: ready) */
      readyAt: number;
      cooldown: number;
      album: Album;
      others: string[];
      done: boolean;
    }
  | {
      screen: 'show';
      key: string;
      owner: string;
      idx: number;
      count: number;
      caught: Caught[];
      pts: number;
      paused: string | null;
      final: boolean;
      total: number;
    };

export type SnapMsg =
  | PadMsg
  | { a: 'shoot' }
  /** the slideshow at the end: stop / go on */
  | { a: 'stop' };

export type SnapHostEvent =
  /** where everybody is (the TV shows every player's view), 20 times per second */
  { e: 'tick'; s: TickRow[] } | ({ e: 'photo' } & PhotoInfo);

export type SnapPlayerEvent =
  /** where everybody is, 20 times per second */
  | { e: 'tick'; s: TickRow[] }
  /** somebody's flash went off (every phone shows it in the maze) */
  | { e: 'flash'; pid: string }
  /** the own photo: who is on it, and who was in the frame but can't be photographed yet */
  | { e: 'shot'; caught: Caught[]; safe: string[] }
  | { e: 'snapped'; by: string; front: boolean };

export type SnapTypes = {
  host: SnapHostView;
  player: SnapPlayerView;
  hostEvent: SnapHostEvent;
  playerEvent: SnapPlayerEvent;
  playerMsg: SnapMsg;
};
