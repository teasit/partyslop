/**
 * The bot of this game (server/botbrain.ts: demo mode, lobby bots, scripts/bots.ts).
 * Schnappschuss: walks through the maze from one place to the next – now and then to where somebody
 * is – and keeps an eye on what is ahead: somebody within PERIPHERAL degrees of where it walks, not
 * hidden and worth a photo → it stops, turns towards them (not quite exactly), holds the shutter for
 * a moment and snaps. Bots have no screen: they see through the positions of the ticks.
 */
import type { BotKit, GameBot } from '../../types.ts';
import { wrapDeg } from '../../../shared/controller.ts';
import { clamp, dist, type Pt } from '../../../shared/kit/geom.ts';
import { findPath } from '../../../shared/kit/grid.ts';
import {
  buildMaze,
  cellAt,
  freeSpots,
  sight,
  tileAt,
  FOV_H,
  type Album,
  type Maze,
  type SnapPlayerEvent,
  type SnapPlayerView,
  type TickRow,
} from '../../../shared/games/snapshot.ts';

/** how wide a bot looks around while walking (degrees, centred on the way ahead) */
export const PERIPHERAL = 135;
/** turned and holding the shutter this long before the photo (the TV shows the camera view) */
const AIM_MS = 450;
/** gives up a target after this long */
const AIM_MAX_MS = 1500;
/** somebody it has such a good photo of already isn't worth another one */
const GOOD = 70;
/** degrees it turns per look at the game */
const TURN_STEP = 30;
/** goes to somebody instead of just anywhere (share of its ways) */
const HUNT = 0.4;

const bearing = (a: Pt, b: Pt) => (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;

/** Walks through the maze: from goal to goal, along the middle of the passages. */
export class MazeWalker {
  way: Pt[] = [];
  private maze: Maze;
  private last = { x: 0, y: 0, t: -1 };

  constructor(maze: Maze) {
    this.maze = maze;
  }

  /** Plans the way from `me` to `goal`. */
  go(me: Pt, goal: Pt) {
    const { maze } = this;
    const tile = (p: Pt) => {
      const [x, y] = cellAt(maze, p.x, p.y);
      return { x: x + 0.5, y: y + 0.5 };
    };
    const way = findPath(maze.grid, tile(me), tile(goal), { diagonal: false }) ?? [];
    this.way = way.map((p) => tileAt(p.x - 0.5, p.y - 0.5));
  }

  /** The heading to walk now (degrees); `next` names a new goal when the old one is reached. */
  heading(me: Pt, now: number, next: () => Pt): number {
    // no progress for a while (another way in, a corner): plan again
    if (dist(me, this.last) > 0.5) this.last = { ...me, t: now };
    else if (now - this.last.t > 1500) {
      this.last.t = now;
      this.way = [];
    }
    while (this.way.length && dist(me, this.way[0]) < 0.7) this.way.shift();
    for (let i = 0; i < 5 && !this.way.length; i++) {
      this.go(me, next());
      while (this.way.length && dist(me, this.way[0]) < 0.7) this.way.shift();
    }
    return this.way.length ? bearing(me, this.way[0]) : 0;
  }
}

export function snapshotBot(kit: BotKit): GameBot {
  const snap = {
    running: false,
    done: false,
    readyAt: 0,
    me: '',
    order: [] as string[],
    album: {} as Album,
    maze: null as Maze | null,
    rows: null as TickRow[] | null,
    walker: null as MazeWalker | null,
    /** aiming at somebody: who, since when, how far off (a steady hand, just not perfect) */
    aim: null as { pid: string; since: number; off: number } | null,
    /** where it looks now */
    yaw: null as number | null,
    /** how sloppy this bot is (degrees) */
    sloppy: 2 + Math.random() * 6,
  };
  const mover = (r: TickRow) => ({ x: r[0], y: r[1], yaw: r[2], moving: r[3] === 1 });

  /** The closest one worth a photo within PERIPHERAL of the way it walks. */
  function spot(me: TickRow, ahead: number): string | null {
    const eye = { ...mover(me), yaw: ahead };
    let best: string | null = null;
    let bestD = Infinity;
    snap.order.forEach((pid, j) => {
      const r = snap.rows![j];
      if (pid === snap.me || !r || r[7] || (snap.album[pid] ?? 0) >= GOOD) return;
      // sight() measures sideways in half fields of view
      const s = sight(snap.maze!, eye, mover(r), PERIPHERAL / FOV_H);
      if (!s || s.dist >= bestD) return;
      best = pid;
      bestD = s.dist;
    });
    return best;
  }

  /** Where to next: to somebody, or anywhere. */
  function goal(maze: Maze): Pt {
    const others = snap.rows!.filter((_, i) => snap.order[i] !== snap.me);
    if (others.length && Math.random() < HUNT) return mover(kit.pick(others));
    return kit.pick(freeSpots(maze));
  }

  function loop(): boolean {
    if (snap.done) {
      kit.send({ a: 'pad', x: 0, y: 0, p: 0, b: 0 });
      snap.running = false;
      return false;
    }
    const row = snap.rows?.[snap.order.indexOf(snap.me)];
    const { maze, walker } = snap;
    if (!row || !maze || !walker) return true;
    const now = Date.now();
    const me = mover(row);
    let h = walker.heading(me, now, () => goal(maze));
    if (row[6]) snap.aim = null;
    else if (!snap.aim && now >= snap.readyAt && row[4]) {
      const pid = spot(row, h);
      if (pid) snap.aim = { pid, since: now, off: (Math.random() * 2 - 1) * snap.sloppy };
    }
    const a = snap.aim;
    if (a) {
      const r = snap.rows![snap.order.indexOf(a.pid)];
      if (!r || r[7] || now - a.since > AIM_MAX_MS) snap.aim = null;
      else {
        h = bearing(me, mover(r)) + a.off;
        if (now - a.since >= AIM_MS) {
          kit.send({ a: 'shoot' });
          snap.readyAt = now + 1500;
          snap.aim = null;
        }
      }
    }
    const aiming = snap.aim ? 1 : 0;
    snap.yaw ??= me.yaw;
    const off = wrapDeg(h - snap.yaw);
    snap.yaw = wrapDeg(snap.yaw + clamp(off, -TURN_STEP, TURN_STEP));
    // standing still while aiming (the shutter held: the TV shows its camera), else on its way
    const y = aiming || Math.abs(off) > 75 ? 0 : -1;
    kit.send({ a: 'pad', x: 0, y, p: 0, b: aiming, h: Math.round(snap.yaw) });
    return true;
  }

  return {
    view(d: SnapPlayerView) {
      if (d.screen !== 'play') {
        snap.done = true;
        return;
      }
      if (snap.maze?.seed !== d.maze.seed || snap.maze.size !== d.maze.size) {
        snap.maze = buildMaze(d.maze.seed, d.maze.size);
        snap.walker = new MazeWalker(snap.maze);
      }
      snap.me = d.me;
      snap.order = d.order;
      snap.readyAt = Math.max(snap.readyAt, d.readyAt);
      snap.done = d.done;
      snap.album = d.album;
      if (snap.running || d.done) return;
      snap.running = true;
      kit.every(loop, 100);
    },
    event(e: SnapPlayerEvent) {
      if (e.e === 'tick') snap.rows = e.s;
    },
  };
}
