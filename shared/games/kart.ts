/**
 * Kart (game id `kart`): a kart race for up to 8, steered with the phone – with a touch
 * stick, or tilted like a steering wheel (the lobby host decides for everybody). Each phone shows
 * its own kart from behind in 3D; the TV shows the race.
 *
 * Who computes what (built for high ping):
 *
 * | what                                   | where                       | why                                     |
 * | -------------------------------------- | --------------------------- | --------------------------------------- |
 * | own kart: physics, drift, boost pads   | own phone, 240 Hz           | no input lag at any ping                |
 * | kart vs kart                           | each phone for its own kart | both push themselves apart, no wait     |
 * | other karts                            | coasted along the track     | smooth despite 20 rows/s and ping       |
 * | hit by a rocket / oil / another kart   | the victim's phone          | it knows where it really was            |
 * | slipstream                             | the phone behind            | nobody else has to know                 |
 * | rocket flight                          | everybody, from the shot    | along the road it is deterministic,     |
 * |                                        |                             | across it everybody steers it to where  |
 * |                                        |                             | they see the target: no position stream |
 * | the afterburner's ride                 | everybody, from its start   | on rails: the same way on every screen  |
 * | laps, places, finish, item boxes, dice | server                      | one truth; checkpoints stop cheats      |
 *
 * Bots are virtual phones on the server: same physics, a driver instead of a thumb.
 *
 * The track model is ./kart/track.ts, the physics ./kart/physics.ts, the wire ./kart/remote.ts, the
 * points of a team race ./kart/teams.ts.
 */
import type { Strike } from './kart/orbital.ts';
import type { KartRow } from './kart/remote.ts';
import type { RaceTeam, TeamResult } from './kart/teams.ts';
import type { Track } from './kart/track.ts';
import { JET_FAR, JET_MAX, JET_MIN } from './kart/jet.ts';
import { pickWeighted } from '../kit/loot.ts';
import { LapCounter } from '../kit/objectives.ts';

export type { KartRow, RaceTeam, TeamResult };

/** the server sends all karts this often */
export const TICK_MS = 50;
/** a phone sends its kart this often */
export const SEND_MS = 50;
/** from the race view to the start signal (the phones build the 3D scene meanwhile) */
export const COUNTDOWN_MS = 5000;
/** before it: the flight over the track (until most players have skipped it) */
export const FLY_MS = 7000;
/** after the first kart is home, the others have this long */
export const FINISH_GRACE_MS = 25_000;
/** once everybody is home the race stays on for this long: the last one's face is seen, too */
export const FINISH_SHOW_MS = 3000;
/** the item box is back after: whoever drives 5–10 m behind gets one, too */
export const BOX_RESPAWN_MS = 200;
/** … but not for the kart that took it: standing in a box is no way to roll the dice again and again */
export const BOX_AGAIN_MS = 4000;
export const MAX_PLAYERS = 8;
/** checkpoints per lap (all in order, or the lap doesn't count) */
export const SECTORS = 8;
/** ms between two emotes of a player during the game (they show over the drivers) */
export const EMOTE_CD = 1500;
/** points per place (1st, 2nd, …) when everybody drives for themselves */
export const PLACE_PTS = [15, 12, 10, 8, 6, 4, 2, 1];

export type SteerMode = 'tilt' | 'touch';
/** easy: hardly ever needs the brake; fast: more power, too fast for many a corner */
export type KartClass = 'easy' | 'fast';
/** the lobby: one class for all, or everybody picks */
export type ClassRule = KartClass | 'free';

/** What a player sets up in the garage (the options of a kart: a new one belongs in here). */
export interface Car {
  steer: SteerMode;
  /** the kart accelerates by itself */
  autoGas: boolean;
  /** the drive assist: brakes before corners, leans against the wheel at the edge of the road */
  assist: boolean;
  cls: KartClass;
}
export const DEFAULT_CAR: Car = { steer: 'touch', autoGas: false, assist: false, cls: 'easy' };

/** A car from a phone (or its storage), every field checked; the lobby's class rules. */
export function cleanCar(raw: unknown, rule: ClassRule): Car {
  const c = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof Car, unknown>>;
  return {
    steer: c.steer === 'tilt' ? 'tilt' : 'touch',
    autoGas: c.autoGas === true,
    assist: c.assist === true,
    cls: rule === 'free' ? (c.cls === 'fast' ? 'fast' : 'easy') : rule,
  };
}

/** the stick pushed up this far is the gas pedal, pulled down this far the brake */
const STICK_GAS = 0.2;
const STICK_BRAKE = 0.55;

/**
 * The pedals of a phone: `pull` is the stick (−1 up … 1 down), `gas` and `brake` the buttons and
 * keys. The brake wins; with `auto` the kart accelerates whenever nobody brakes. `stickGas`: the
 * stick never brakes, up and down are both gas (a player with the brake button, ⚙).
 */
export function pedals(
  o: { pull: number; gas: boolean; brake: boolean; stickGas?: boolean },
  auto: boolean,
): { gas: number; brake: boolean } {
  const pull = o.stickGas ? -Math.abs(o.pull) : o.pull;
  const brake = o.brake || pull > STICK_BRAKE;
  return { gas: !brake && (auto || o.gas || pull < -STICK_GAS) ? 1 : 0, brake };
}

// ------------------------------------------------------------------ items

export type Item =
  'boost' | 'boost3' | 'rocket' | 'oil' | 'shield' | 'shock' | 'rainbow' | 'orbital' | 'jet';
export const ITEMS: Item[] = [
  'boost',
  'boost3',
  'rocket',
  'oil',
  'shield',
  'shock',
  'rainbow',
  'orbital',
  'jet',
];
export const ITEM_ICON: Record<Item, string> = {
  boost: '⚡',
  boost3: '⚡',
  rocket: '🚀',
  oil: '🛢️',
  shield: '🛡️',
  shock: '💥',
  orbital: '🛰️',
  rainbow: '🌈',
  jet: '☄️',
};
/** uses of an item */
export const ITEM_USES: Record<Item, number> = {
  boost: 1,
  boost3: 3,
  rocket: 1,
  oil: 1,
  shield: 1,
  shock: 1,
  orbital: 1,
  rainbow: 1,
  jet: 1,
};
export const SHIELD_S = 8;
/** the shockwave throws karts aside this close (m), and blows up rockets that are this close */
export const SHOCK_R = 13;
export const SHOCK_ROCKET_R = 30;
/** a kart that was thrown aside is believed for this long after the wave (ms) */
export const SHOCK_REPORT_MS = 1500;

/** this far behind the front (m) the dice help as much as they can */
export const GAP_FAR = 150;

type Odds = Partial<Record<Item, number>>;
/** in front: defence */
const LEAD: Odds = { oil: 34, shield: 28, boost: 20, shock: 18 };
/** right behind the front … */
const NEAR: Odds = { rocket: 32, boost: 24, oil: 16, shield: 10, shock: 9, boost3: 7, rainbow: 2 };
/** … and GAP_FAR or more behind it: speed */
const FAR: Odds = { boost3: 32, rocket: 28, rainbow: 22, boost: 12, orbital: 8, shield: 6, jet: 4 };

/** wild items: so much more of the strong ones, wherever the kart is */
const WILD: Odds = { boost3: 25, shock: 20, rainbow: 20, orbital: 8 };

export interface RollFor {
  /** metres to the first kart still on the road (0: this is the first) */
  gap: number;
  /** a rocket would find somebody */
  aim: boolean;
  /** nobody else is racing (any more): no place to defend, nobody to hit */
  alone?: boolean;
  /** the last one on the road: metres to the first, also one who is home (everybody else: 0) */
  last?: number;
  /** false: no afterburner (this kart has one) */
  jet?: boolean;
  /** an orbital strike would find somebody in front, and nobody else has one */
  strike?: boolean;
  /** the lobby wants the strong ones more often */
  wild?: boolean;
  /** the items the lobby has ticked (missing: all of them) */
  only?: readonly Item[];
}

/**
 * What an item box holds for this kart, and how often. When the lobby has left out everything that
 * suits its place, it gets one of the others that are any use to it – all 0: the box is empty.
 */
export function itemOdds({
  gap,
  aim,
  alone = false,
  last = 0,
  jet = true,
  strike = false,
  wild = false,
  only = ITEMS,
}: RollFor): [Item, number][] {
  const far = Math.min(1, Math.max(0, gap) / GAP_FAR);
  const usable = (it: Item) => {
    if (!only.includes(it)) return false;
    // (none of these for the one in front)
    if (it === 'rocket') return aim && !alone && gap > 0;
    if (it === 'orbital') return strike && !alone && gap > 0;
    if (it === 'jet') return jet && gap > 0;
    return !alone || (it !== 'oil' && it !== 'shock');
  };
  const weight = (it: Item) => {
    if (!usable(it)) return 0;
    const base = alone
      ? (FAR[it] ?? 0)
      : gap <= 0
        ? (LEAD[it] ?? 0)
        : (NEAR[it] ?? 0) * (1 - far) + (FAR[it] ?? 0) * far;
    return base + (wild ? (WILD[it] ?? 0) : 0);
  };
  const odds = ITEMS.map((it): [Item, number] => [it, weight(it)]);
  const lastOne = jet && last > 0 && only.includes('jet');
  // nothing (but the afterburner) suits this place
  if (!odds.some(([it, w]) => w > 0 && !(lastOne && it === 'jet')))
    return ITEMS.map((it) => [it, usable(it) || (lastOne && it === 'jet') ? 1 : 0]);
  if (!lastOne) return odds;
  // the last one: this share of all boxes, whatever else is in them
  const share = JET_MIN + (JET_MAX - JET_MIN) * Math.min(1, last / JET_FAR);
  const rest = odds.reduce((sum, [it, w]) => sum + (it === 'jet' ? 0 : w), 0);
  return odds.map(([it, w]) => [it, it === 'jet' ? (rest * share) / (1 - share) : w]);
}

/**
 * The dice of an item box, `rnd` 0 … 1: defence in front, more and more speed the further behind.
 * null: none of the ticked items is any use to this kart (only rockets, and it is in front).
 */
export function rollItem(o: RollFor, rnd: number): Item | null {
  const odds = itemOdds(o).filter(([, w]) => w > 0);
  return odds.length ? pickWeighted(rnd, odds) : null;
}

// ------------------------------------------------------------------ what a kart holds

/** The item in hand and the one after it: the same button uses the first, then the second. */
export interface Held {
  item: Item | null;
  /** uses left of `item` */
  uses: number;
  next: Item | null;
}

/** Puts an item into the first free slot; false: both are taken. */
export function takeItem(h: Held, it: Item): boolean {
  if (h.next) return false;
  if (h.item) h.next = it;
  else {
    h.item = it;
    h.uses = ITEM_USES[it];
  }
  return true;
}

/** Uses the item in hand once; used up, the next one moves up. Returns what was used. */
export function spendItem(h: Held): Item | null {
  const it = h.item;
  if (!it || --h.uses > 0) return it;
  h.item = h.next;
  h.uses = h.item ? ITEM_USES[h.item] : 0;
  h.next = null;
  return it;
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

/** Counts the laps of a kart: SECTORS checkpoints per lap, all in order (the kit's lap counter). */
export class Laps extends LapCounter {
  constructor(L: number) {
    super(L, SECTORS);
  }
}

// ------------------------------------------------------------------ contract

export interface KartSettings {
  races: number;
  laps: number;
  track: string;
  classes: ClassRule;
  items: boolean;
  /** what can be in the item boxes */
  kinds: Item[];
  /** wild: strong items come more often */
  chaos: 'normal' | 'wild';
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

/** Where a phone goes on in a running race (after a pause, loaded again). */
export interface KartBack extends Held {
  /** the last row the server took from it */
  row: KartRow;
  /** LapCounter: the laps so far and the sector it is in */
  lap: number;
  sec: number;
  /** how often it has pressed the item button (as in the `item` event) */
  used: number;
}

/** Per kart in the order of the race: [lap, place, finished (0/1)] */
export type Standing = [number, number, number];

/** How a driver feels who is home: an emotion of the avatars (shared/items.ts). */
export type FinishMood = 'happy' | 'proud' | 'sad';
/** … and what pops up over their head */
export const FINISH_EMOJI: Record<FinishMood, string> = { happy: '🥳', proud: '😎', sad: '😭' };
/**
 * While the others are still on the road: the first one home cheers, the last one of all cries,
 * everybody between them looks cool. (Alone on the track: the first.)
 */
export function finishMood(place: number, karts: number): FinishMood {
  if (place <= 1) return 'happy';
  return place >= karts ? 'sad' : 'proud';
}

interface RaceBase {
  key: string;
  race: number;
  races: number;
  track: string;
  laps: number;
  /** server ms (Date.now) of the start signal; rows count from here */
  goAt: number;
  /** ms since the start signal when this view was made: after a pause the race goes on from here */
  at: number;
  /** the karts of this race (grid order) */
  order: string[];
  /** a team race (else empty) */
  teams: RaceTeam[];
  /** who drives the fast class */
  fast: string[];
  items: boolean;
  /** item box id → server ms (since the start) when it is back (missing: there) */
  boxes: Record<number, number>;
  hazards: Hazard[];
  /** the orbital strike that is on (one at a time) */
  strike: Strike | null;
  /** the flight over the track: who wants to skip it, and how many it takes */
  skips: string[];
  skipsNeeded: number;
}

/** The garage before every race: everybody sets up their kart until all are ready. */
interface GarageBase {
  screen: 'garage';
  key: string;
  race: number;
  races: number;
  track: string;
  laps: number;
  endsAt: number;
  classes: ClassRule;
  /** the players of this race, and who is ready */
  order: string[];
  ready: string[];
  teams: RaceTeam[];
}

export type KartHostView =
  | (GarageBase & {
      /** who drives the fast class */
      fast: string[];
    })
  | {
      screen: 'intro';
      key: string;
      endsAt: number;
      races: number;
      laps: number;
      /** what can be in the item boxes (empty: no items) */
      kinds: Item[];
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
      /** what can be in the item boxes (empty: no items) */
      kinds: Item[];
      /** my team (null: everybody for themselves) */
      team: RaceTeam | null;
    }
  | ({
      screen: 'race';
      me: string;
      color: string;
      /** how I set up my kart */
      car: Car;
      /** my kart in a race that is already running (null: on the grid) */
      mine: KartBack | null;
    } & RaceBase)
  | (GarageBase & { me: string; car: Car })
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
  /** enough of the flight over the track */
  | { a: 'skip' }
  /** the own kart */
  | { a: 'st'; k: KartRow }
  /** drove through an item box */
  | { a: 'box'; id: number }
  /** used the item at this place, `at` ms since the start signal (never call a field `t`: see GameMsg) */
  | { a: 'use'; s: number; d: number; v: number; at: number }
  /** touched a hazard; `ok`: it hurt (else a shield or the rainbow took it) */
  | { a: 'hit'; id: number; ok: boolean }
  /** the shockwave of `by` got me; `ok`: it threw me aside */
  | { a: 'shoved'; by: string; ok: boolean }
  /** the beam of the orbital strike on me is here; `ok`: it got me */
  | { a: 'zapped'; ok: boolean }
  /** the garage: how I want my kart, and whether I am ready */
  | { a: 'car'; car: Car }
  | { a: 'ready'; on: boolean };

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
  /** a shockwave around this kart (where the server last saw it) */
  | { e: 'wave'; pid: string; s: number; d: number }
  /** … threw somebody aside (`ok`; else a shield or the rainbow took it) */
  | { e: 'shoved'; victim: string; by: string; ok: boolean }
  /** an orbital strike begins */
  | { e: 'strike'; strike: Strike }
  /** … and has burnt its target to the bones (`ok`; else the target was safe) */
  | { e: 'zapped'; victim: string; by: string; ok: boolean }
  | { e: 'lap'; pid: string; lap: number }
  | { e: 'fin'; pid: string; place: number; time: number };

export type KartPlayerEvent =
  | KartEvent
  | (Held & {
      e: 'item';
      /** so many presses of the item button are in this (a phone may be ahead of it) */
      used: number;
      /** the answer to a box: what was in it (null: nothing). Not there after a use */
      got?: Item | null;
    });

export type KartTypes = {
  host: KartHostView;
  player: KartPlayerView;
  hostEvent: KartEvent;
  playerEvent: KartPlayerEvent;
  playerMsg: KartMsg;
};
