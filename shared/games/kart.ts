/**
 * Vollgas (game id `kart`): a kart race for up to 8, steered with the phone – tilted like a
 * steering wheel, or with a touch stick (the lobby host decides for everybody). Each phone shows
 * its own kart from behind in 3D; the TV shows the race.
 *
 * Who computes what (built for high ping):
 *
 * | what                                   | where                       | why                                     |
 * | -------------------------------------- | --------------------------- | --------------------------------------- |
 * | own kart: physics, drift, boost pads   | own phone, 240 Hz           | no input lag at any ping                |
 * | kart vs kart                           | each phone for its own kart | both push themselves apart, no wait     |
 * | other karts                            | coasted along the track     | smooth despite 20 rows/s and ping       |
 * | hit by a rocket / oil / a rainbow         | the victim's phone          | it knows where it really was            |
 * | slipstream                             | the phone behind            | nobody else has to know                 |
 * | rocket flight                          | everybody, from the shot    | along the road it is deterministic,     |
 * |                                        |                             | across it everybody steers it to where  |
 * |                                        |                             | they see the target: no position stream |
 * | laps, places, finish, item boxes, dice | server                      | one truth; checkpoints stop cheats      |
 *
 * Bots are virtual phones on the server: same physics, a driver instead of a thumb.
 *
 * The track model is ./kart/track.ts, the physics ./kart/physics.ts, the wire ./kart/remote.ts, the
 * points of a team race ./kart/teams.ts.
 */
import type { KartRow } from './kart/remote.ts';
import type { RaceTeam, TeamResult } from './kart/teams.ts';
import type { Track } from './kart/track.ts';

export type { KartRow, RaceTeam, TeamResult };

/** the server sends all karts this often */
export const TICK_MS = 50;
/** a phone sends its kart this often */
export const SEND_MS = 50;
/** from the race view to the start signal (the phones build the 3D scene meanwhile) */
export const COUNTDOWN_MS = 5000;
/** after the first kart is home, the others have this long */
export const FINISH_GRACE_MS = 25_000;
/** the item box is back after */
export const BOX_RESPAWN_MS = 4000;
export const MAX_PLAYERS = 8;
/** checkpoints per lap (all in order, or the lap doesn't count) */
export const SECTORS = 8;
/** ms between two emotes of a player during the game (they show over the drivers) */
export const EMOTE_CD = 1500;
/** points per place (1st, 2nd, …) when everybody drives for themselves */
export const PLACE_PTS = [15, 12, 10, 8, 6, 4, 2, 1];

export type SteerMode = 'tilt' | 'touch';

// ------------------------------------------------------------------ items

export type Item = 'boost' | 'boost3' | 'rocket' | 'oil' | 'shield' | 'rainbow';
export const ITEMS: Item[] = ['boost', 'boost3', 'rocket', 'oil', 'shield', 'rainbow'];
export const ITEM_ICON: Record<Item, string> = {
  boost: '⚡',
  boost3: '⚡',
  rocket: '🚀',
  oil: '🛢️',
  shield: '🛡️',
  rainbow: '🌈',
};
/** uses of an item */
export const ITEM_USES: Record<Item, number> = {
  boost: 1,
  boost3: 3,
  rocket: 1,
  oil: 1,
  shield: 1,
  rainbow: 1,
};
export const SHIELD_S = 8;

/**
 * The dice of an item box by place: the leaders get defence, the back gets speed.
 * `place` 1 … n, `rnd` 0 … 1.
 */
export function rollItem(place: number, n: number, rnd: number): Item {
  const k = n <= 1 ? 0.5 : (place - 1) / (n - 1);
  const odds: [Item, number][] =
    k < 0.34
      ? [
          ['oil', 40],
          ['shield', 30],
          ['rocket', 15],
          ['boost', 15],
        ]
      : k < 0.67
        ? [
            ['rocket', 35],
            ['boost', 25],
            ['oil', 20],
            ['shield', 10],
            ['boost3', 10],
            ['rainbow', 5],
          ]
        : [
            ['boost3', 30],
            ['rocket', 30],
            ['rainbow', 18],
            ['boost', 14],
            ['shield', 8],
          ];
  const sum = odds.reduce((a, [, w]) => a + w, 0);
  let x = rnd * sum;
  for (const [it, w] of odds) if ((x -= w) < 0) return it;
  return odds[0][0];
}

// ------------------------------------------------------------------ hazards

/** A rocket (flies along the road and steers towards its target) or an oil slick (lies still). */
export interface Hazard {
  id: number;
  kind: 'rocket' | 'oil';
  owner: string;
  s: number;
  d: number;
  /** m/s along the road (oil: 0) */
  v: number;
  /** server ms since the start signal */
  t0: number;
  /** ms */
  life: number;
  /** rocket: who it is after (null: it just flies along the road) */
  to?: string | null;
  /** rocket: the shortcut it flies along (its index) */
  cut?: number | null;
  /** rocket: past its target, it doesn't turn back (each screen for itself) */
  lost?: boolean;
}

/** a rocket is at least this fast, and this much faster than the kart that fired it (m/s) */
export const ROCKET_V = 46;
export const ROCKET_FASTER = 14;
export const ROCKET_LIFE = 8500;
/** how fast it moves across the road towards its target (m/s): a late, hard swerve gets away */
export const ROCKET_SIDE = 6;
/** it finds karts this far ahead (m) */
export const ROCKET_SIGHT = 160;
/** the bazooka unfolds for this long before it fires (ms) */
export const ROCKET_LOAD_MS = 550;
export const OIL_LIFE = 40_000;

/** Who a rocket goes after: the nearest kart ahead of `s` (null: nobody in sight). */
export function pickTarget(
  track: Track,
  s: number,
  karts: Iterable<{ pid: string; s: number }>,
): string | null {
  let best: string | null = null;
  let near = ROCKET_SIGHT;
  for (const k of karts) {
    const d = track.delta(s, k.s);
    if (d > 3 && d < near) {
      near = d;
      best = k.pid;
    }
  }
  return best;
}

/** Where a hazard is at time t (server ms since the start), null when gone (or not fired yet). */
export function hazardAt(track: Track, h: Hazard, t: number): { s: number; d: number } | null {
  const age = t - h.t0;
  if (age < 0 || age > h.life) return null;
  if (h.kind === 'oil') return { s: h.s, d: h.d };
  const s = track.wrap(h.s + (h.v * age) / 1000);
  const cut = h.cut == null ? null : track.onCut(s, h.cut);
  return { s: cut ?? s, d: h.d };
}

/** Steers a rocket for `dt` seconds: towards the target where this screen sees it. */
export function steerRocket(
  track: Track,
  h: Hazard,
  t: number,
  dt: number,
  target: { s: number; d: number } | null,
) {
  if (h.kind !== 'rocket') return;
  const at = hazardAt(track, h, t);
  if (!at) return;
  const edge = track.roadAt(at.s) - 1;
  let want = Math.max(-edge, Math.min(edge, h.d));
  if (target && !h.lost) {
    if (track.delta(at.s, target.s) < -2) h.lost = true;
    else {
      // into the shortcut behind it – while the fork is still beside the rocket
      const cut = track.cutOf(target.s);
      if (cut && h.cut !== cut.i && track.delta(cut.s0, at.s) < 45) h.cut = cut.i;
      if (track.cutOf(at.s) === cut) want = target.d;
    }
  }
  const step = ROCKET_SIDE * dt;
  h.d += Math.max(-step, Math.min(step, want - h.d));
}

/** Does a kart at (s, d) touch the hazard? The owner is safe from its own rocket and fresh oil. */
export function hazardHits(
  track: Track,
  h: Hazard,
  t: number,
  pid: string,
  s: number,
  d: number,
): boolean {
  if (h.owner === pid && (h.kind === 'rocket' || t - h.t0 < 1500)) return false;
  const at = hazardAt(track, h, t);
  if (!at) return false;
  const r = h.kind === 'oil' ? 1.9 : 1.5;
  return Math.abs(track.apart(at.s, s)) < r && Math.abs(at.d - d) < r;
}

// ------------------------------------------------------------------ laps

/**
 * Counts laps from the positions a kart reports: the lap has SECTORS checkpoints, and only moving
 * on into the next one (or the one after, for a fast kart and a late row) counts. Cutting across,
 * driving backwards or teleporting earns nothing. Karts start behind the line: lap −1.
 */
export class Laps {
  lap = -1;
  sec = SECTORS - 1;
  L: number;

  constructor(L: number) {
    this.L = L;
  }

  sectorOf(s: number) {
    return Math.min(SECTORS - 1, Math.floor((s / this.L) * SECTORS));
  }

  /** A new position; returns true when a lap was completed. */
  see(s: number): boolean {
    const n = this.sectorOf(s);
    const step = (n - this.sec + SECTORS) % SECTORS;
    if (step === 1 || step === 2) {
      const wrapped = n < this.sec;
      this.sec = n;
      if (wrapped) {
        this.lap++;
        return true;
      }
    } else if (step === SECTORS - 1) {
      // back by one (a respawn, rolling back): allowed, a lap back if over the line
      if (n > this.sec) this.lap--;
      this.sec = n;
    }
    return false;
  }

  /** metres driven since the start line (for the places) */
  dist(s: number): number {
    const n = this.sectorOf(s);
    const sInSec = n === this.sec ? s : (this.sec * this.L) / SECTORS;
    return this.lap * this.L + sInSec;
  }
}

// ------------------------------------------------------------------ contract

export interface KartSettings {
  races: number;
  laps: number;
  track: string;
  steer: SteerMode;
  items: boolean;
}

export interface RaceResult {
  pid: string;
  place: number;
  /** ms from the start signal, null: not home */
  time: number | null;
  /** best lap (ms) */
  best: number | null;
  /** in a team race: what the place gives the team */
  pts: number;
}

/** Per kart in the order of the race: [lap, place, finished (0/1)] */
export type Standing = [number, number, number];

interface RaceBase {
  key: string;
  race: number;
  races: number;
  track: string;
  laps: number;
  /** server ms (Date.now) of the start signal; rows count from here */
  goAt: number;
  /** the karts of this race (grid order) */
  order: string[];
  /** a team race (else empty) */
  teams: RaceTeam[];
  steer: SteerMode;
  items: boolean;
  /** item box id → server ms (since the start) when it is back (missing: there) */
  boxes: Record<number, number>;
  hazards: Hazard[];
}

export type KartHostView =
  | {
      screen: 'intro';
      key: string;
      endsAt: number;
      races: number;
      laps: number;
      steer: SteerMode;
      items: boolean;
      teams: RaceTeam[];
    }
  | ({
      screen: 'race';
      scores: Record<string, number>;
      /** team id → points so far */
      teamScores: Record<number, number>;
    } & RaceBase)
  | {
      screen: 'results';
      key: string;
      race: number;
      races: number;
      track: string;
      results: RaceResult[];
      totals: Record<string, number>;
      /** a team race: the teams, best of the race first (else empty) */
      teams: TeamResult[];
      endsAt: number;
      next: 'race' | 'end';
    };

export type KartPlayerView =
  | {
      screen: 'intro';
      key: string;
      steer: SteerMode;
      items: boolean;
      /** my team (null: everybody for themselves) */
      team: RaceTeam | null;
    }
  | ({ screen: 'race'; me: string; color: string } & RaceBase)
  | { screen: 'watch'; key: string }
  | {
      screen: 'results';
      key: string;
      place: number | null;
      time: number | null;
      pts: number;
      total: number;
      rank: number;
      /** a team race: my team's result (`total` and `rank` are then the team's) */
      team: TeamResult | null;
      next: 'race' | 'end';
    };

export type KartMsg =
  /** the own kart */
  | { a: 'st'; k: KartRow }
  /** drove through an item box */
  | { a: 'box'; id: number }
  /** used the item at this place, `at` ms since the start signal (never call a field `t`: see GameMsg) */
  | { a: 'use'; s: number; d: number; v: number; at: number }
  /** touched a hazard; `ok`: it hurt (else a shield or the rainbow took it) */
  | { a: 'hit'; id: number; ok: boolean };

export interface KartTick {
  /** server ms since the start signal */
  t: number;
  /** rows in the race order (null: nothing heard yet) */
  k: (KartRow | null)[];
  /** every 5th tick */
  st?: Standing[];
}

export type KartEvent =
  | ({ e: 'tick' } & KartTick)
  | { e: 'box'; id: number; at: number }
  | { e: 'shot'; h: Hazard }
  /** somebody drove into it; `ok`: it hurt */
  | { e: 'gone'; id: number; victim: string; by: string; kind: Hazard['kind']; ok: boolean }
  | { e: 'lap'; pid: string; lap: number }
  | { e: 'fin'; pid: string; place: number; time: number };

export type KartPlayerEvent = KartEvent | { e: 'item'; item: Item | null; uses: number };

export type KartTypes = {
  host: KartHostView;
  player: KartPlayerView;
  hostEvent: KartEvent;
  playerEvent: KartPlayerEvent;
  playerMsg: KartMsg;
};
