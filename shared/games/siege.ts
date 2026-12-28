/**
 * Turmsturm (game id `siege`): a tower defense of two teams. One team attacks: it sends monsters
 * along the paths, trains them and breaks open new paths. The other one defends: it only builds
 * towers, on fixed building sites. The attackers always get through in the end – what counts is how
 * long the castle holds. Then the teams swap sides on the same map; the longer defence wins.
 *
 * Everybody has a purse of their own. What is too dear for one player can be bought by the team:
 * a teammate asks, the others vote, everybody pays an equal share (shared/kit/pool.ts).
 *
 * This file is the rules and the contract – shared by the server, the TV, the phones and the bots.
 * Places are world pixels: W × H, a cell is CELL of them.
 */
import type { MaterialId } from '../pixels/tiles.ts';

// ------------------------------------------------------------------ the field

export const CELL = 32;
export const W = 640;
export const H = 360;

/** one simulation step (20 per second) */
export const TICK_MS = 50;
/** the screens get every n-th step */
export const SEND_EVERY = 2;
/** the views are refreshed at most this often (ms) */
export const VIEW_MS = 250;

export type Point = readonly [x: number, y: number];

export const MAP_IDS = ['meadow', 'canyon', 'pass'] as const;
export type MapId = (typeof MAP_IDS)[number];

export interface SiegeMap {
  id: MapId;
  /** the floor, the paths, the ponds */
  ground: MaterialId;
  path: MaterialId;
  pond: MaterialId;
  /** where the castle stands (the end of every path) */
  castle: Point;
  /** the corners of each path in cells, from the edge to the castle: the first is open from the
   * start, the others are broken open later */
  routes: readonly (readonly Point[])[];
  /** building sites, in cells */
  sites: readonly Point[];
  /** rectangles of cells: x, y, w, h */
  ponds: readonly (readonly [number, number, number, number])[];
}

export const MAPS: Record<MapId, SiegeMap> = {
  meadow: {
    id: 'meadow',
    ground: 'grass',
    path: 'dirt',
    pond: 'water',
    castle: [18, 6],
    routes: [
      [
        [-1, 3],
        [4, 3],
        [4, 7],
        [8, 7],
        [8, 3],
        [12, 3],
        [12, 6],
        [18, 6],
      ],
      [
        [5, 12],
        [5, 10],
        [14, 10],
        [14, 6],
        [18, 6],
      ],
      [
        [16, -1],
        [16, 6],
        [18, 6],
      ],
    ],
    sites: [
      [2, 4.6],
      [6, 3.6],
      [6, 5.4],
      [6.4, 8.5],
      [10, 4.6],
      [10, 6.5],
      [9.2, 8.5],
      [12.2, 8.3],
      [13.7, 4.4],
      [10, 1.6],
      [14, 2.4],
      [15.8, 7.7],
      [17.6, 3.4],
    ],
    ponds: [[1, 8, 3, 2]],
  },
  canyon: {
    id: 'canyon',
    ground: 'sand',
    path: 'dirt',
    pond: 'water',
    castle: [2, 6],
    routes: [
      [
        [20, 9],
        [16, 9],
        [16, 5],
        [12, 5],
        [12, 9],
        [6, 9],
        [6, 6],
        [2, 6],
      ],
      [
        [17, -1],
        [17, 2],
        [6, 2],
        [6, 6],
        [2, 6],
      ],
      [
        [9, 12],
        [9, 9],
        [6, 9],
        [6, 6],
        [2, 6],
      ],
    ],
    sites: [
      [18, 7.4],
      [14, 6.5],
      [14, 8.4],
      [14.4, 3.5],
      [10.3, 7.4],
      [10.5, 5.4],
      [11.6, 3.5],
      [8.6, 3.5],
      [7.6, 7.4],
      [7.6, 5.4],
      [4.4, 4.4],
      [4.4, 7.6],
      [7.2, 10.3],
    ],
    ponds: [[1, 9, 2, 2]],
  },
  pass: {
    id: 'pass',
    ground: 'snow',
    path: 'cobble',
    pond: 'ice',
    castle: [10, 6],
    routes: [
      [
        [-1, 9],
        [2, 9],
        [2, 3],
        [6, 3],
        [6, 9],
        [10, 9],
        [10, 6],
      ],
      [
        [20, 3],
        [17, 3],
        [17, 9],
        [10, 9],
        [10, 6],
      ],
      [
        [10, -1],
        [10, 2],
        [14, 2],
        [14, 6],
        [10, 6],
      ],
    ],
    sites: [
      [0.6, 5],
      [4, 4.4],
      [4, 6.4],
      [4, 8.4],
      [7.5, 4.4],
      [7.5, 7.5],
      [8.2, 10.2],
      [12, 7.5],
      [12, 10.2],
      [15.5, 7.5],
      [15.5, 4.5],
      [12, 3.6],
      [18.6, 6],
    ],
    ponds: [[1, 0, 4, 2]],
  },
};

/** the middle of a cell in world pixels */
export const px = ([x, y]: Point): [number, number] => [(x + 0.5) * CELL, (y + 0.5) * CELL];

/** A path as the monsters walk it: its corners in pixels and how far along each one is. */
export interface Way {
  pts: [number, number][];
  at: number[];
  length: number;
}

export function wayOf(route: readonly Point[]): Way {
  const pts = route.map(px);
  const at = [0];
  for (let i = 1; i < pts.length; i++)
    at.push(at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { pts, at, length: at[at.length - 1] };
}

/** The place `s` pixels along a path, `side` pixels off its middle. */
export function along(way: Way, s: number, side = 0): [number, number] {
  let i = 1;
  while (i < way.pts.length - 1 && way.at[i] < s) i++;
  const [ax, ay] = way.pts[i - 1];
  const [bx, by] = way.pts[i];
  const len = way.at[i] - way.at[i - 1] || 1;
  const t = Math.max(0, Math.min(1, (s - way.at[i - 1]) / len));
  // off the middle by the same corner of the lane everywhere: no jumps where the path turns
  return [ax + (bx - ax) * t + side, ay + (by - ay) * t + side];
}

// ------------------------------------------------------------------ the monsters

export const UNITS = ['slime', 'wolf', 'knight', 'ghost', 'bat', 'golem', 'dragon'] as const;
export type UnitId = (typeof UNITS)[number];

export interface UnitDef {
  /** gold for one order, and how many come */
  price: number;
  n: number;
  hp: number;
  /** px per second */
  speed: number;
  /** damage per second against soldiers */
  dmg: number;
  /** share of physical and of magic damage it shrugs off */
  armor: number;
  resist: number;
  /** flies straight over soldiers and cannons */
  fly?: boolean;
  /** walks through soldiers */
  slips?: boolean;
  /** hearts it takes from the castle */
  hearts: number;
  /** can be sent from this wave on */
  from: number;
}

export const UNIT: Record<UnitId, UnitDef> = {
  slime: { price: 12, n: 3, hp: 24, speed: 36, dmg: 4, armor: 0, resist: 0, hearts: 1, from: 1 },
  wolf: { price: 18, n: 2, hp: 34, speed: 64, dmg: 8, armor: 0, resist: 0, hearts: 1, from: 1 },
  knight: {
    price: 24,
    n: 1,
    hp: 110,
    speed: 28,
    dmg: 14,
    armor: 0.6,
    resist: 0,
    hearts: 1,
    from: 2,
  },
  ghost: {
    price: 24,
    n: 1,
    hp: 80,
    speed: 38,
    dmg: 0,
    armor: 0,
    resist: 0.75,
    slips: true,
    hearts: 1,
    from: 2,
  },
  bat: {
    price: 26,
    n: 2,
    hp: 36,
    speed: 48,
    dmg: 0,
    armor: 0,
    resist: 0,
    fly: true,
    hearts: 1,
    from: 3,
  },
  golem: {
    price: 80,
    n: 1,
    hp: 560,
    speed: 19,
    dmg: 40,
    armor: 0.35,
    resist: 0,
    hearts: 3,
    from: 4,
  },
  dragon: {
    price: 190,
    n: 1,
    hp: 1000,
    speed: 25,
    dmg: 0,
    armor: 0.2,
    resist: 0.2,
    fly: true,
    hearts: 5,
    from: 7,
  },
};
/** dear enough to ask the team for */
export const BIG_UNITS: readonly UnitId[] = ['golem', 'dragon'];

/** training: +health and +speed per level, for the whole team */
export const LEVEL_HP = 0.35;
export const LEVEL_SPEED = 0.06;
export const LEVEL_PRICES: Record<UnitId, readonly number[]> = {
  slime: [40, 80, 150],
  wolf: [40, 80, 150],
  knight: [50, 100, 180],
  ghost: [50, 100, 180],
  bat: [50, 100, 180],
  golem: [90, 180, 300],
  dragon: [120, 240, 400],
};
export const MAX_LEVEL = 3;

/** at most this many monsters on the field: the rest waits at the edge */
export const UNIT_CAP = 110;
/** the time between two monsters on the same path */
export const SPAWN_GAP_MS = 320;

// ------------------------------------------------------------------ the towers

export const TOWERS = ['archer', 'mage', 'cannon', 'barracks'] as const;
export type TowerId = (typeof TOWERS)[number];

export interface TowerDef {
  /** gold for level 1, 2, 3 */
  prices: readonly [number, number, number];
  dmg: readonly [number, number, number];
  /** ms between two shots */
  cd: number;
  range: number;
  magic?: boolean;
  /** radius of the blast */
  blast?: number;
  /** can't hit what flies */
  ground?: boolean;
}

export const TOWER: Record<TowerId, TowerDef> = {
  archer: { prices: [60, 90, 150], dmg: [9, 17, 31], cd: 550, range: 104 },
  mage: { prices: [85, 125, 200], dmg: [27, 50, 92], cd: 1300, range: 96, magic: true },
  cannon: {
    prices: [100, 150, 240],
    dmg: [24, 44, 80],
    cd: 2200,
    range: 96,
    blast: 34,
    ground: true,
  },
  // its damage is each soldier's per second
  barracks: { prices: [70, 100, 160], dmg: [9, 16, 28], cd: 0, range: 76, ground: true },
};
export const RANGE_LEVEL = 0.08;
export const rangeOf = (t: TowerId, level: number) =>
  TOWER[t].range * (1 + RANGE_LEVEL * (level - 1));

/** the soldiers of a barracks */
export const SOLDIERS = 3;
export const SOLDIER_HP: readonly [number, number, number] = [70, 130, 230];
/** a fallen one comes back after */
export const SOLDIER_BACK_MS = 9000;
/** … and one that doesn't fight heals this share per second */
export const SOLDIER_HEAL = 0.1;

/** a tower gives back this share of what it cost, split between the team */
export const SELL_SHARE = 0.6;
export const sellValue = (t: TowerId, level: number) =>
  Math.round(
    TOWER[t].prices.slice(0, level).reduce((a: number, b: number) => a + b, 0) * SELL_SHARE,
  );

// ------------------------------------------------------------------ gold, waves, hearts

export const HEARTS = 20;
/** the defenders build before the first wave */
export const PREP_MS = 20_000;
export const WAVE_MS = 20_000;

/** a team's gold at the start and with every wave (wave 1 is the first) */
export const START_GOLD = { attack: 0, defend: 260 } as const;
/** the attackers' gold grows by this factor with every wave */
export const GREED: Record<Length, number> = { short: 1.17, normal: 1.11, long: 1.08 };
export const attackGold = (length: Length, wave: number) =>
  Math.round(55 * GREED[length] ** (wave - 1) + 15);
export const defendGold = (wave: number) => 45 + 7 * wave;
/** the defenders get this share of the price of a monster they beat */
export const BOUNTY = 0.12;
/** bigger teams get more of everything: + this per player beyond the first (of the bigger team) */
export const CROWD_GOLD = 0.3;
export const crowd = (players: number) => 1 + CROWD_GOLD * (Math.max(1, players) - 1);

/** the 2nd and the 3rd path: when they can be bought, the price, when they open by themselves */
export const OPENINGS: readonly { from: number; price: number; auto: number }[] = [
  { from: 3, price: 90, auto: 6 },
  { from: 6, price: 180, auto: 10 },
];

/** The monsters that come with every wave for free: the castle falls even if nobody attacks. */
export function freeWave(wave: number): [UnitId, number][] {
  const list: [UnitId, number][] = [
    ['slime', 2 + Math.floor(wave / 2)],
    ['wolf', Math.floor(wave / 4) * 2],
    ['knight', Math.floor(wave / 5)],
    ['bat', wave >= 8 ? Math.floor(wave / 4) : 0],
    ['golem', Math.floor(wave / 9)],
    ['dragon', Math.floor(wave / 14)],
  ];
  return list.filter(([, n]) => n > 0);
}

export const LENGTHS = ['short', 'normal', 'long'] as const;
export type Length = (typeof LENGTHS)[number];
/** the monsters get this much tougher with every wave: that ends every defence */
export const FURY: Record<Length, number> = { short: 1.17, normal: 1.07, long: 1.03 };
export const fury = (length: Length, wave: number) => FURY[length] ** (wave - 1);

/** asking the team for gold */
export const ASK_MS = 8000;
export const ASK_AGAIN_MS = 4000;

// ------------------------------------------------------------------ what a player can do

export type Act =
  // the defenders
  | { k: 'build'; site: number; tower: TowerId }
  | { k: 'up'; site: number }
  // the attackers
  | { k: 'send'; unit: UnitId; route: number }
  | { k: 'level'; unit: UnitId }
  | { k: 'route' };

export type SiegeMsg =
  /** `pool`: ask the team to pay it together */
  | { a: 'buy'; act: Act; pool?: boolean }
  | { a: 'sell'; site: number }
  | { a: 'vote'; yes: boolean };

export type Side = 'attack' | 'defend';

// ------------------------------------------------------------------ the wire

export interface TowerInfo {
  site: number;
  tower: TowerId;
  level: number;
  by: string;
}

export interface TeamInfo {
  id: number;
  name: string;
  color: string;
  members: string[];
}

/** What everybody sees of a half. */
export interface FieldInfo {
  map: MapId;
  /** 0: the first half, 1: the sides are swapped */
  half: number;
  teams: TeamInfo[];
  /** index of the defending team */
  defend: number;
  hearts: number;
  wave: number;
  /** the first wave comes (or came) then; from there on the time counts */
  startAt: number;
  /** the next wave comes then */
  nextAt: number;
  towers: TowerInfo[];
  /** open paths: the first n */
  open: number;
  levels: Record<UnitId, number>;
  /** how long the other team held out (ms): the time to beat */
  target: number | null;
  /** the half is over: how long the castle held */
  held: number | null;
}

/** A request to pay together. */
export interface Ask {
  by: string;
  act: Act;
  price: number;
  endsAt: number;
  votes: Record<string, boolean>;
}

export interface Me {
  id: string;
  side: Side;
  gold: number;
  /** of the whole team */
  teamGold: number;
  /** players on my team */
  mates: number;
  ask: Ask | null;
  /** I can ask again then */
  askAt: number;
}

/** [id, kind, x, y, health 0…100, flags]; kind: index in UNITS, or SOLDIER */
export type Row = [number, number, number, number, number, number];
export const SOLDIER = UNITS.length;
export const F_FIGHT = 1;

/** a shot since the last tick: [site, to x, to y] */
export type Shot = [number, number, number];

export interface SiegeTick {
  u: Row[];
  s: Shot[];
}

/** The best of a half: who did the most damage and who took the most hearts. */
export interface Best {
  pid: string;
  n: number;
}

export interface HalfResult {
  team: number;
  held: number;
  wave: number;
  builder: Best | null;
  raider: Best | null;
}

export interface SiegeSettings {
  map: MapId | 'random';
  length: Length;
}

interface IntroView {
  screen: 'intro';
  key: string;
  endsAt: number;
  map: MapId;
  teams: TeamInfo[];
  /** the team that defends first */
  defend: number;
}
interface HalfView {
  screen: 'half';
  key: string;
  endsAt: number;
  teams: TeamInfo[];
  results: HalfResult[];
  /** the winning team once both have defended; -1: a draw */
  winner: number | null;
}

export type SiegeHostView =
  IntroView | { screen: 'play'; key: string; field: FieldInfo } | HalfView;
export type SiegePlayerView =
  | (IntroView & { team: number })
  | { screen: 'play'; key: string; field: FieldInfo; me: Me }
  | (HalfView & { team: number });

export type SiegeEvent =
  | ({ e: 'tick' } & SiegeTick)
  | { e: 'wave'; wave: number }
  | { e: 'open'; route: number; by: string | null }
  | { e: 'hit'; hearts: number }
  | { e: 'built'; site: number; tower: TowerId; level: number }
  | { e: 'level'; unit: UnitId; level: number };

export type SiegePlayerEvent =
  SiegeEvent | { e: 'denied'; why: 'gold' | 'taken' | 'no' } | { e: 'paid'; share: number };

export type SiegeTypes = {
  host: SiegeHostView;
  player: SiegePlayerView;
  hostEvent: SiegeEvent;
  playerEvent: SiegePlayerEvent;
  playerMsg: SiegeMsg;
};
