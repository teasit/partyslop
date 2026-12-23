/**
 * The canal of the Tauchente (duck.ts): which obstacles and fireflies come up in the three lanes.
 * Pure logic without canvas or DOM, so that test/arcade-duck.test.ts can check that every row can
 * be passed.
 *
 * Distances are in metres. A row lies across the canal; per lane it holds nothing or one obstacle:
 *
 *   log     floats on the water: flutter over it
 *   laundry hangs on a line down to just above the water: dive under it
 *   barge   high and deep: only another lane helps
 */
export const LANES = 3;

export type ObstacleKind = 'log' | 'laundry' | 'barge';

export interface Obstacle {
  kind: ObstacleKind;
  lane: number;
  /** distance of its front from the start, and how long it is */
  at: number;
  len: number;
}

export interface Pickup {
  kind: 'firefly' | 'bubble';
  lane: number;
  at: number;
  /** height above the water */
  up: number;
  taken?: boolean;
}

export interface Row {
  at: number;
  obstacles: Obstacle[];
  pickups: Pickup[];
}

/** seconds a flutter and a dive last (the duck covers the more metres the faster it is) */
export const FLUTTER_TIME = 0.72;
export const DIVE_TIME = 0.62;
/** seconds to glide from one lane to the next */
export const LANE_TIME = 0.14;
/** height of a flutter at its top, and how high the duck must be to clear a log */
export const FLUTTER_UP = 1.7;
export const LOG_UP = 0.6;

const LENGTH: Record<ObstacleKind, number> = { log: 0.8, laundry: 0.6, barge: 9 };

/** metres before the first obstacle */
const RUN_UP = 26;
/** a bubble shows up every so many metres */
const BUBBLE_EVERY = 420;

/** 0 at the start, 1 from 1.400 m */
export const difficulty = (metres: number) => Math.min(1, Math.max(0, metres / 1400));

/** Metres per second after `metres`. */
export const speedAt = (metres: number) => 13 + 13 * difficulty(metres);

/** Height of the duck `time` seconds into a flutter. */
export function flutterHeight(time: number): number {
  const p = time / FLUTTER_TIME;
  return p <= 0 || p >= 1 ? 0 : 4 * FLUTTER_UP * p * (1 - p);
}

/** Does the duck pass an obstacle in its lane, `up` metres high or diving? */
export function clears(kind: ObstacleKind, up: number, diving: boolean): boolean {
  if (kind === 'log') return up >= LOG_UP;
  if (kind === 'laundry') return diving;
  return false;
}

/** Metres of open water behind a row: time to see the next one, and to get two lanes over. */
export const gapAt = (metres: number) => speedAt(metres) * (1.25 - 0.4 * difficulty(metres));

/** Lays the canal, row after row; `random` returns 0–1 like Math.random. */
export function createTrack(random: () => number = Math.random) {
  let next = RUN_UP;
  let nextBubble = BUBBLE_EVERY * 0.6;
  /** the lane that was open last: the fireflies lead on from there */
  let open = 1;

  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)];
  const shuffled = (list: number[]) => {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };

  function row(): Row {
    const at = next;
    const d = difficulty(at);
    const obstacles: Obstacle[] = [];
    const pickups: Pickup[] = [];
    const add = (kind: ObstacleKind, lane: number) =>
      obstacles.push({ kind, lane, at, len: LENGTH[kind] });

    // the way through: one lane without a barge; the others are filled the more the later it is
    const way = pick([0, 1, 2].filter((l) => Math.abs(l - open) <= 1));
    const others = shuffled([0, 1, 2].filter((l) => l !== way));
    const trick: ObstacleKind | null =
      random() < 0.3 + 0.35 * d ? pick(['log', 'laundry'] as const) : null;
    if (trick) add(trick, way);
    others.forEach((lane, i) => {
      if (random() < (i === 0 ? 0.85 : 0.35 + 0.5 * d))
        add(random() < 0.45 + 0.15 * d ? 'barge' : pick(['log', 'laundry'] as const), lane);
    });
    if (!obstacles.length) add('barge', others[0]);

    // fireflies mark the way: an arc over a log, a line on the water otherwise
    if (random() < 0.7) {
      const v = speedAt(at);
      if (trick === 'log') {
        for (let i = 0; i < 5; i++) {
          const time = (FLUTTER_TIME * (i + 1)) / 6;
          pickups.push({
            kind: 'firefly',
            lane: way,
            at: at + LENGTH.log / 2 + (time - FLUTTER_TIME / 2) * v,
            up: flutterHeight(time),
          });
        }
      } else
        for (let i = 0; i < 4; i++)
          pickups.push({ kind: 'firefly', lane: way, at: at + 2 + i * 2, up: 0 });
    }

    const end = Math.max(...obstacles.map((o) => o.at + o.len));
    const gap = gapAt(at);
    if (at > nextBubble) {
      pickups.push({ kind: 'bubble', lane: pick([0, 1, 2]), at: end + gap / 2, up: 0 });
      nextBubble = at + BUBBLE_EVERY;
    }
    open = way;
    next = end + gap;
    return { at, obstacles, pickups };
  }

  return { row, nextAt: () => next };
}
