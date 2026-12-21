/**
 * Zivtenalarm (game id `zivten`): social deduction in a cartoon version of Frankfurt's
 * Bahnhofsviertel. The crooks run shady errands all over the quarter, some of them are undercover
 * cops who only pretend – and bust whoever is alone. Everybody sees the quarter on their own phone
 * (only what their character can see), the TV shows the map, the progress and rumours.
 *
 * This file is the map, the walking and seeing maths and the contract – shared by the server, the
 * phones, the TV and the bots. One unit is one tile; (0, 0) is the top left corner.
 */
import type { PadMsg } from '../controller.ts';

// ------------------------------------------------------------------ constants

export const MAX_PLAYERS = 16;
/** one simulation step (20 per second) */
export const TICK_MS = 50;
/** the phones get every n-th tick */
export const PHONE_EVERY = 2;
/** tiles per second */
export const SPEED = 4.6;
/** a character's radius (tiles) */
export const RADIUS = 0.32;

/** how far one sees (tiles) */
export const SIGHT = 6.5;
export const SIGHT_COP = 8;
export const SIGHT_DARK = 2.4;

export const USE_RANGE = 1.5;
export const BUST_RANGE = 1.7;
export const REPORT_RANGE = 2.6;
export const GULLY_RANGE = 1.2;

/** no task is done faster than this (the phone says when a mini game is won) */
export const MIN_TASK_MS = 1500;
/** in the slammer (or in Offenbach) the errands go on by phone, one every … */
export const CELL_TASK_MS = 12_000;
export const RAID_MS = 45_000;
export const DARK_MS = 40_000;
export const DOVES_MS = 15_000;
export const SAB_CD_MS = 30_000;
/** the crisis button: not in the first moments, and not twice in a row */
export const MEET_CD_MS = 20_000;

/** selling on the street: how close, how long the same customer has enough, how long one lies low */
export const NPC_RANGE = 1.8;
export const SELL_CD_MS = 45_000;
export const AMT_BLOCK_MS = 12_000;
export const AMT_FINE = 50;
/** the public order office sees a sale this far away */
export const AMT_SIGHT = 4.5;

/** `cash`: a point per 100 € made on the street, at most `cashMax` */
export const PTS = { crookWin: 5, copWin: 8, task: 1, bust: 3, vote: 2, cash: 100, cashMax: 5 };

export const NAME_COUNT = { jobs: 14, headlines: 18, nonsense: 12 };

// ------------------------------------------------------------------ the map

export const W = 60;
export const H = 42;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const ROOMS = {
  wache: { x: 1, y: 1, w: 7, h: 11 },
  hbf: { x: 1, y: 13, w: 7, h: 18 },
  main: { x: 1, y: 32, w: 7, h: 9 },
  club: { x: 10, y: 1, w: 13, h: 8 },
  hotel: { x: 24, y: 1, w: 13, h: 8 },
  gym: { x: 38, y: 1, w: 9, h: 8 },
  schrauber: { x: 48, y: 1, w: 11, h: 8 },
  wasch: { x: 14, y: 14, w: 10, h: 5 },
  casino: { x: 29, y: 14, w: 10, h: 5 },
  apotheke: { x: 44, y: 14, w: 11, h: 5 },
  doener: { x: 14, y: 25, w: 10, h: 5 },
  kiosk: { x: 28, y: 24, w: 12, h: 7 },
  pfand: { x: 44, y: 25, w: 11, h: 5 },
  tattoo: { x: 10, y: 35, w: 13, h: 6 },
  hof: { x: 24, y: 35, w: 16, h: 6 },
  parkhaus: { x: 41, y: 35, w: 18, h: 6 },
} as const satisfies Record<string, Rect>;
export type RoomId = keyof typeof ROOMS;
export const ROOM_IDS = Object.keys(ROOMS) as RoomId[];

export const STREETS: Rect[] = [
  { x: 9, y: 10, w: 4, h: 24 }, // Am Hauptbahnhof
  { x: 25, y: 10, w: 3, h: 24 }, // Moselstraße
  { x: 40, y: 10, w: 3, h: 24 }, // Elbestraße
  { x: 56, y: 10, w: 3, h: 24 }, // Weserstraße
  { x: 9, y: 10, w: 50, h: 3 }, // Taunusstraße
  { x: 9, y: 20, w: 50, h: 4 }, // Kaiserstraße
  { x: 9, y: 31, w: 50, h: 3 }, // Münchener Straße
];
/** street names on the map: text, x, y (middle), vertical */
export const STREET_NAMES: [string, number, number, boolean][] = [
  ['TAUNUSSTR.', 34, 11.5, false],
  ['KAISERSTR.', 34, 22, false],
  ['MÜNCHENER STR.', 34, 32.5, false],
  ['MOSELSTR.', 26.5, 16.5, true],
  ['ELBESTR.', 41.5, 27.5, true],
  ['WESERSTR.', 57.5, 16.5, true],
];

export const DOORS: Rect[] = [
  { x: 8, y: 10, w: 1, h: 2 },
  { x: 8, y: 32, w: 1, h: 2 },
  { x: 8, y: 20, w: 1, h: 3 },
  { x: 8, y: 28, w: 1, h: 2 },
  { x: 15, y: 9, w: 3, h: 1 },
  { x: 23, y: 4, w: 1, h: 2 },
  { x: 29, y: 9, w: 2, h: 1 },
  { x: 41, y: 9, w: 2, h: 1 },
  { x: 52, y: 9, w: 2, h: 1 },
  { x: 18, y: 13, w: 2, h: 1 },
  { x: 18, y: 19, w: 2, h: 1 },
  { x: 33, y: 13, w: 2, h: 1 },
  { x: 33, y: 19, w: 2, h: 1 },
  { x: 48, y: 13, w: 2, h: 1 },
  { x: 48, y: 19, w: 2, h: 1 },
  { x: 18, y: 24, w: 2, h: 1 },
  { x: 18, y: 30, w: 2, h: 1 },
  { x: 48, y: 24, w: 2, h: 1 },
  { x: 48, y: 30, w: 2, h: 1 },
  { x: 15, y: 34, w: 3, h: 1 },
  { x: 23, y: 37, w: 1, h: 2 },
  { x: 30, y: 34, w: 3, h: 1 },
  { x: 48, y: 34, w: 3, h: 1 },
];

/** The kiosk itself (a "Wasserhäuschen") in the middle of the square. */
export const KIOSK: Rect = { x: 32, y: 26, w: 4, h: 2 };

export type PropKind =
  | 'train'
  | 'bench'
  | 'bar'
  | 'dance'
  | 'bed'
  | 'desk'
  | 'weights'
  | 'car'
  | 'washer'
  | 'table'
  | 'shelf'
  | 'spit'
  | 'crate'
  | 'bin'
  | 'chair'
  | 'copcar'
  | 'water'
  | 'lamp'
  | 'tree'
  | 'scooter'
  | 'container'
  | 'booth'
  | 'grill';
/** Furniture: in the way, but low – one sees over it ('dance' is only painted on the floor). */
export const PROPS: ({ k: PropKind } & Rect)[] = [
  { k: 'train', x: 1, y: 20, w: 2, h: 7 },
  { k: 'bench', x: 5, y: 17, w: 2, h: 1 },
  { k: 'bench', x: 5, y: 25, w: 2, h: 1 },
  { k: 'bar', x: 10, y: 3, w: 1, h: 4 },
  { k: 'dance', x: 13, y: 3, w: 5, h: 4 },
  { k: 'desk', x: 28, y: 5, w: 3, h: 1 },
  { k: 'bed', x: 32, y: 1, w: 2, h: 2 },
  { k: 'bed', x: 32, y: 6, w: 2, h: 2 },
  { k: 'weights', x: 40, y: 5, w: 2, h: 1 },
  { k: 'weights', x: 44, y: 6, w: 2, h: 1 },
  { k: 'car', x: 50, y: 3, w: 2, h: 3 },
  { k: 'crate', x: 57, y: 6, w: 2, h: 2 },
  { k: 'washer', x: 14, y: 14, w: 3, h: 1 },
  { k: 'washer', x: 21, y: 14, w: 3, h: 1 },
  { k: 'table', x: 30, y: 16, w: 2, h: 1 },
  { k: 'table', x: 36, y: 16, w: 2, h: 1 },
  { k: 'shelf', x: 44, y: 16, w: 3, h: 1 },
  { k: 'shelf', x: 51, y: 16, w: 3, h: 1 },
  { k: 'spit', x: 14, y: 27, w: 1, h: 2 },
  { k: 'table', x: 21, y: 27, w: 2, h: 1 },
  { k: 'shelf', x: 45, y: 27, w: 2, h: 1 },
  { k: 'shelf', x: 51, y: 27, w: 3, h: 1 },
  { k: 'chair', x: 13, y: 38, w: 1, h: 1 },
  { k: 'chair', x: 19, y: 38, w: 1, h: 1 },
  { k: 'crate', x: 27, y: 37, w: 2, h: 1 },
  { k: 'crate', x: 34, y: 39, w: 2, h: 2 },
  { k: 'bin', x: 25, y: 40, w: 2, h: 1 },
  { k: 'car', x: 44, y: 37, w: 2, h: 3 },
  { k: 'car', x: 51, y: 37, w: 2, h: 3 },
  { k: 'car', x: 55, y: 37, w: 2, h: 3 },
  // the police station and the bank of the river Main
  { k: 'copcar', x: 1, y: 2, w: 2, h: 3 },
  { k: 'desk', x: 4, y: 6, w: 3, h: 1 },
  { k: 'bench', x: 2, y: 9, w: 2, h: 1 },
  { k: 'water', x: 1, y: 32, w: 2, h: 9 },
  { k: 'bench', x: 5, y: 39, w: 2, h: 1 },
  // the streets
  ...(
    [
      [16, 20],
      [37, 20],
      [45, 20],
      [21, 23],
      [45, 23],
      [22, 12],
      [37, 12],
      [52, 12],
      [20, 33],
      [37, 33],
      [52, 33],
    ] as const
  ).map(([x, y]) => ({ k: 'lamp' as const, x, y, w: 1, h: 1 })),
  { k: 'tree', x: 28, y: 24, w: 1, h: 1 },
  { k: 'tree', x: 39, y: 24, w: 1, h: 1 },
  { k: 'tree', x: 28, y: 30, w: 1, h: 1 },
  { k: 'tree', x: 39, y: 30, w: 1, h: 1 },
  { k: 'scooter', x: 34, y: 10, w: 1, h: 1 },
  { k: 'scooter', x: 24, y: 23, w: 1, h: 1 },
  { k: 'scooter', x: 54, y: 23, w: 1, h: 1 },
  { k: 'container', x: 37, y: 10, w: 2, h: 1 },
  { k: 'booth', x: 12, y: 16, w: 1, h: 1 },
  { k: 'grill', x: 36, y: 23, w: 2, h: 1 },
];

export const FREE = 0;
export const WALL = 1;
export const PROP = 2;

function buildGrid(): Uint8Array {
  const g = new Uint8Array(W * H).fill(WALL);
  const fill = (r: Rect, v: number) => {
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) g[y * W + x] = v;
  };
  for (const r of STREETS) fill(r, FREE);
  for (const r of Object.values(ROOMS)) fill(r, FREE);
  for (const r of DOORS) fill(r, FREE);
  fill(KIOSK, WALL);
  for (const p of PROPS) if (p.k !== 'dance') fill(p, PROP);
  return g;
}
export const GRID = buildGrid();

/** What is on a tile (outside of the map: wall). */
export const tileAt = (x: number, y: number): number =>
  x < 0 || y < 0 || x >= W || y >= H ? WALL : GRID[Math.floor(y) * W + Math.floor(x)];

/** The room a point is in (null: on the street). */
export function roomAt(x: number, y: number): RoomId | null {
  for (const id of ROOM_IDS) {
    const r = ROOMS[id];
    if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) return id;
  }
  return null;
}

export interface Pt {
  x: number;
  y: number;
}

/** Where a round starts and where everybody stands after a meeting: around the kiosk. */
export function spawnAt(i: number, n: number): Pt {
  const a = (i / Math.max(1, n)) * Math.PI * 2 + 0.3;
  return { x: 34 + Math.cos(a) * 4.2, y: 27 + Math.sin(a) * 2.4 };
}

/** The crisis button on the kiosk. */
export const BUTTON: Pt = { x: 34, y: 28.7 };

/** Manholes: the cops know the sewers. */
export const GULLIES: Pt[] = [
  { x: 21.5, y: 7.5 },
  { x: 11, y: 30.5 },
  { x: 26.5, y: 18 },
  { x: 41.5, y: 25 },
  { x: 57.5, y: 12 },
  { x: 38.5, y: 40.2 },
  { x: 6.5, y: 35 },
];

// ------------------------------------------------------------------ stations and errands

/** The mini games on the phone (client/games/zivten/tasks.tsx). */
export type MiniGame =
  | 'weigh'
  | 'wash'
  | 'gun'
  | 'neon'
  | 'keys'
  | 'cash'
  | 'cups'
  | 'sauce'
  | 'lookout'
  | 'watch'
  | 'slots'
  | 'bouncer'
  | 'pump'
  | 'ink'
  | 'plate'
  | 'deal'
  | 'hold'
  | 'files'
  | 'spray';

/** where something is: in a room or on a street */
export type PlaceId = RoomId | 'taunus' | 'kaiser' | 'muenchen';
export interface Station extends Pt {
  room: PlaceId;
  icon: string;
}
export const STATIONS = {
  cups: { x: 3.5, y: 14.5, room: 'hbf', icon: '🎩' },
  locker: { x: 3.5, y: 29.5, room: 'hbf', icon: '🧳' },
  bouncer: { x: 19.5, y: 7.5, room: 'club', icon: '🕶️' },
  neon: { x: 21.5, y: 2, room: 'club', icon: '💡' },
  clubdeal: { x: 11.8, y: 7.5, room: 'club', icon: '🍸' },
  keys: { x: 29.5, y: 4, room: 'hotel', icon: '🗝️' },
  cash: { x: 35.5, y: 2.2, room: 'hotel', icon: '💋' },
  hoteldeal: { x: 35.5, y: 7.2, room: 'hotel', icon: '🛏️' },
  pump: { x: 45, y: 2.2, room: 'gym', icon: '🏋️' },
  plate: { x: 54, y: 2.2, room: 'schrauber', icon: '🔧' },
  irondeal: { x: 49.5, y: 7.5, room: 'schrauber', icon: '🎻' },
  wash: { x: 19, y: 15, room: 'wasch', icon: '🧺' },
  slots: { x: 37.5, y: 14.7, room: 'casino', icon: '🎰' },
  hotdeal: { x: 30, y: 17.8, room: 'casino', icon: '🃏' },
  weigh: { x: 46, y: 14.8, room: 'apotheke', icon: '⚖️' },
  pills: { x: 53.5, y: 17.8, room: 'apotheke', icon: '💊' },
  sauce: { x: 16, y: 26.5, room: 'doener', icon: '🥙' },
  watch: { x: 46, y: 26, room: 'pfand', icon: '⌚' },
  hehler: { x: 53.5, y: 25.8, room: 'pfand', icon: '📦' },
  ink: { x: 11.5, y: 36.5, room: 'tattoo', icon: '🐉' },
  gun: { x: 25.2, y: 36, room: 'hof', icon: '🍌' },
  crate: { x: 37.5, y: 36, room: 'hof', icon: '📦' },
  lookout: { x: 57.5, y: 35.8, room: 'parkhaus', icon: '👀' },
  files: { x: 5.5, y: 7.7, room: 'wache', icon: '📁' },
  river: { x: 3.7, y: 36.5, room: 'main', icon: '🌊' },
  // the walls for graffiti: one stands right below them
  wall1: { x: 26, y: 10.6, room: 'taunus', icon: '🎨' },
  wall2: { x: 47, y: 10.6, room: 'taunus', icon: '🎨' },
  wall3: { x: 22, y: 20.6, room: 'kaiser', icon: '🎨' },
  wall4: { x: 53, y: 20.6, room: 'kaiser', icon: '🎨' },
  wall5: { x: 22, y: 31.6, room: 'muenchen', icon: '🎨' },
  wall6: { x: 52, y: 31.6, room: 'muenchen', icon: '🎨' },
  // sabotage is repaired here
  fuse: { x: 42, y: 35.8, room: 'parkhaus', icon: '⚡' },
  west: { x: 22.5, y: 29.2, room: 'doener', icon: '🚪' },
  east: { x: 44.8, y: 18, room: 'apotheke', icon: '🚪' },
} as const satisfies Record<string, Station>;
export type StationId = keyof typeof STATIONS;

// ------------------------------------------------------------------ the people of the quarter

interface Npc {
  /** buys on the street, for this much */
  pays?: number;
  /** tiles per second along the closed route (with a rest at each point) */
  speed: number;
  route: readonly (readonly [number, number])[];
}
/**
 * Who lives here. Where they are only depends on the clock (npcAt), so the server, every phone, the
 * TV and the bots agree without a message.
 */
export const NPCS = {
  banker: {
    pays: 150,
    speed: 1.5,
    route: [
      [26.5, 11.5],
      [41.5, 11.5],
      [41.5, 22],
      [26.5, 22],
    ],
  },
  techno: {
    pays: 80,
    speed: 1.8,
    route: [
      [10.5, 11.5],
      [26.5, 11.5],
      [26.5, 22],
      [10.5, 22],
    ],
  },
  hippie: {
    pays: 50,
    speed: 0.9,
    route: [
      [41.5, 22],
      [57.5, 22],
      [57.5, 32.5],
      [41.5, 32.5],
    ],
  },
  messe: {
    pays: 120,
    speed: 1.2,
    route: [
      [26.5, 22],
      [10.5, 22],
      [10.5, 32.5],
      [26.5, 32.5],
    ],
  },
  tourist: {
    pays: 100,
    speed: 1.3,
    route: [
      [57.5, 11.5],
      [57.5, 22],
      [41.5, 22],
      [41.5, 11.5],
    ],
  },
  /** the public order office: never sell in front of them */
  amt: {
    speed: 1.6,
    route: [
      [10.5, 11.5],
      [57.5, 11.5],
      [57.5, 32.5],
      [10.5, 32.5],
    ],
  },
  chantal: {
    speed: 0.7,
    route: [
      [28, 10.7],
      [32, 10.7],
    ],
  },
  kalle: { speed: 1, route: [[36.7, 26.6]] },
  dove1: {
    speed: 1.1,
    route: [
      [30, 29.4],
      [37.5, 29.4],
      [37.5, 25],
      [30, 25],
    ],
  },
  dove2: {
    speed: 0.8,
    route: [
      [4.5, 33],
      [4.5, 38],
    ],
  },
  rat: {
    speed: 3,
    route: [
      [29.5, 38.5],
      [33, 38.5],
      [33, 36],
      [29.5, 36],
    ],
  },
} as const satisfies Record<string, Npc>;
export type NpcId = keyof typeof NPCS;
export const NPC_IDS = Object.keys(NPCS) as NpcId[];
export type BuyerId = 'banker' | 'techno' | 'hippie' | 'messe' | 'tourist';
export const BUYERS: BuyerId[] = ['banker', 'techno', 'hippie', 'messe', 'tourist'];
export const isBuyer = (id: unknown): id is BuyerId => BUYERS.includes(id as BuyerId);

const REST_MS = 2500;
/** Where somebody of the quarter is at `now` (the server's clock). */
export function npcAt(id: NpcId, now: number): Pt & { left: boolean; moving: boolean } {
  const { route, speed }: Npc = NPCS[id];
  const legs = route.map((a, i) => {
    const b = route[(i + 1) % route.length];
    return { a, b, ms: (Math.hypot(b[0] - a[0], b[1] - a[1]) / speed) * 1000 };
  });
  let t = now % legs.reduce((n, l) => n + l.ms + REST_MS, 0);
  for (const { a, b, ms } of legs) {
    const left = b[0] < a[0];
    if (t < REST_MS) return { x: a[0], y: a[1], left, moving: false };
    t -= REST_MS;
    if (t < ms) {
      const k = t / ms;
      return { x: a[0] + (b[0] - a[0]) * k, y: a[1] + (b[1] - a[1]) * k, left, moving: true };
    }
    t -= ms;
  }
  return { x: route[0][0], y: route[0][1], left: false, moving: false };
}

// ------------------------------------------------------------------ graffiti

/** The motifs one can spray, 14 × 8. */
export const ARTS: string[][] = [
  [
    '..........##..',
    '.........##...',
    '##......###...',
    '###....####...',
    '.##########...',
    '..########....',
    '....####......',
    '..............',
  ],
  [
    '.##..###..###.',
    '#..#.#....#.#.',
    '#..#.#....#.#.',
    '#..#.###..###.',
    '#..#.#.#....#.',
    '#..#.#.#....#.',
    '.##..###..###.',
    '..............',
  ],
  [
    '..###....###..',
    '.#####..#####.',
    '.############.',
    '..##########..',
    '...########...',
    '....######....',
    '.....####.....',
    '......##......',
  ],
  [
    '..............',
    '.#....##....#.',
    '.##..####..##.',
    '.############.',
    '.############.',
    '.############.',
    '..............',
    '.############.',
  ],
  [
    '...###........',
    '..##.#........',
    '.#####........',
    '...###....##..',
    '...#########..',
    '....#######...',
    '.....#####....',
    '.....#..#.....',
  ],
  [
    '..............',
    '.####....####.',
    '######..######',
    '##..##..##..##',
    '##..##..##..##',
    '######..######',
    '.####....####.',
    '..............',
  ],
];
export const TAG_COLORS = ['#ff4f9a', '#3ee0d0', '#ffe14d', '#6fdc4a', '#ff9a3c', '#b36bff'];
/** what is on each wall: motif and colour (nobody knows by whom) */
export type Art = [motif: number, color: number];
export type Wall = Art | null;
export const WALLS = ['wall1', 'wall2', 'wall3', 'wall4', 'wall5', 'wall6'] as const;

// ------------------------------------------------------------------ errands

/** A mini game at a place or with somebody on the street. */
export type Stop =
  | { at: StationId; npc?: undefined; game: MiniGame }
  | { npc: BuyerId; at?: undefined; game: MiniGame };
/** The errands: a mini game at one place, or goods that are fetched here and sold there. */
export const TASKS = {
  weigh: [{ at: 'weigh', game: 'weigh' }],
  wash: [{ at: 'wash', game: 'wash' }],
  gun: [{ at: 'gun', game: 'gun' }],
  neon: [{ at: 'neon', game: 'neon' }],
  keys: [{ at: 'keys', game: 'keys' }],
  cash: [{ at: 'cash', game: 'cash' }],
  cups: [{ at: 'cups', game: 'cups' }],
  sauce: [{ at: 'sauce', game: 'sauce' }],
  lookout: [{ at: 'lookout', game: 'lookout' }],
  watch: [{ at: 'watch', game: 'watch' }],
  slots: [{ at: 'slots', game: 'slots' }],
  bouncer: [{ at: 'bouncer', game: 'bouncer' }],
  pump: [{ at: 'pump', game: 'pump' }],
  ink: [{ at: 'ink', game: 'ink' }],
  plate: [{ at: 'plate', game: 'plate' }],
  snow: [
    { at: 'locker', game: 'hold' },
    { at: 'clubdeal', game: 'deal' },
  ],
  iron: [
    { at: 'crate', game: 'hold' },
    { at: 'irondeal', game: 'deal' },
  ],
  rubber: [
    { at: 'pills', game: 'hold' },
    { at: 'hoteldeal', game: 'deal' },
  ],
  hot: [
    { at: 'hehler', game: 'hold' },
    { at: 'hotdeal', game: 'deal' },
  ],
  files: [{ at: 'files', game: 'files' }],
  rug: [
    { at: 'hoteldeal', game: 'hold' },
    { at: 'river', game: 'hold' },
  ],
  // customers on the street
  coke: [
    { at: 'weigh', game: 'hold' },
    { npc: 'banker', game: 'deal' },
  ],
  pills: [
    { at: 'pills', game: 'hold' },
    { npc: 'techno', game: 'deal' },
  ],
  weed: [
    { at: 'crate', game: 'hold' },
    { npc: 'hippie', game: 'deal' },
  ],
  blue: [
    { at: 'pills', game: 'hold' },
    { npc: 'messe', game: 'deal' },
  ],
  oregano: [
    { at: 'sauce', game: 'hold' },
    { npc: 'tourist', game: 'deal' },
  ],
  // graffiti
  tag1: [{ at: 'wall1', game: 'spray' }],
  tag2: [{ at: 'wall2', game: 'spray' }],
  tag3: [{ at: 'wall3', game: 'spray' }],
  tag4: [{ at: 'wall4', game: 'spray' }],
  tag5: [{ at: 'wall5', game: 'spray' }],
  tag6: [{ at: 'wall6', game: 'spray' }],
} as const satisfies Record<string, readonly Stop[]>;
export type TaskId = keyof typeof TASKS;
export const TASK_IDS = Object.keys(TASKS) as TaskId[];
export const stopsOf = (id: TaskId): readonly Stop[] => TASKS[id];
export const stopAt = (s: Stop, now: number): Pt => (s.npc ? npcAt(s.npc, now) : STATIONS[s.at]);

/** `n` different errands: a graffiti and a customer on the street for everybody, some parcels. */
export function drawTasks(n: number, rnd: () => number = Math.random): TaskId[] {
  const mix = (list: TaskId[]) => {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  };
  const some = (f: (stops: readonly Stop[]) => boolean) =>
    mix(TASK_IDS.filter((id) => f(stopsOf(id))));
  const tags = some((s) => s[0].game === 'spray');
  const street = some((s) => s.some((x) => x.npc));
  const parcels = some((s) => s.length > 1 && !s.some((x) => x.npc));
  const single = some((s) => s.length === 1 && s[0].game !== 'spray');
  const p = Math.floor((n - 2) / 3);
  return mix([tags[0], street[0], ...parcels.slice(0, p), ...single.slice(0, n - 2 - p)]);
}

// ------------------------------------------------------------------ walking and seeing

/** Moves a character by (dx, dy) and stops at walls and furniture (slides along them). */
export function walk(p: Pt, dx: number, dy: number): Pt {
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 0.2));
  let { x, y } = p;
  const free = (cx: number, cy: number) =>
    tileAt(cx - RADIUS, cy - RADIUS) === FREE &&
    tileAt(cx + RADIUS, cy - RADIUS) === FREE &&
    tileAt(cx - RADIUS, cy + RADIUS) === FREE &&
    tileAt(cx + RADIUS, cy + RADIUS) === FREE;
  for (let i = 0; i < steps; i++) {
    if (free(x + dx / steps, y)) x += dx / steps;
    if (free(x, y + dy / steps)) y += dy / steps;
  }
  return { x, y };
}

export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/** No wall between two points (furniture is low, one sees over it). */
export function clearLine(a: Pt, b: Pt): boolean {
  const n = Math.ceil(dist(a, b) / 0.15);
  for (let i = 1; i < n; i++)
    if (tileAt(a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n) === WALL) return false;
  return true;
}

/** How far one sees from `p` in direction `ang` (tiles, at most `max`). */
export function castRay(p: Pt, ang: number, max: number): number {
  const dx = Math.cos(ang),
    dy = Math.sin(ang);
  let cx = Math.floor(p.x),
    cy = Math.floor(p.y);
  const sx = dx > 0 ? 1 : -1,
    sy = dy > 0 ? 1 : -1;
  const ix = dx ? Math.abs(1 / dx) : Infinity,
    iy = dy ? Math.abs(1 / dy) : Infinity;
  let tx = dx ? (dx > 0 ? cx + 1 - p.x : p.x - cx) * ix : Infinity,
    ty = dy ? (dy > 0 ? cy + 1 - p.y : p.y - cy) * iy : Infinity;
  for (;;) {
    let d: number;
    if (tx < ty) {
      d = tx;
      tx += ix;
      cx += sx;
    } else {
      d = ty;
      ty += iy;
      cy += sy;
    }
    if (d >= max) return max;
    if (tileAt(cx, cy) === WALL) return d;
  }
}

/** Steps to `to` from every tile (−1: no way) – the bots walk downhill. */
export function distanceField(to: Pt): Int16Array {
  const f = new Int16Array(W * H).fill(-1);
  const start = Math.floor(to.y) * W + Math.floor(to.x);
  const queue = [start];
  f[start] = 0;
  for (let i = 0; i < queue.length; i++) {
    const c = queue[i];
    const x = c % W;
    for (const n of [c - W, c + W, x > 0 ? c - 1 : -1, x < W - 1 ? c + 1 : -1]) {
      if (n < 0 || n >= W * H || f[n] >= 0 || GRID[n] !== FREE) continue;
      f[n] = f[c] + 1;
      queue.push(n);
    }
  }
  return f;
}

// ------------------------------------------------------------------ rules

/** How many undercover cops: 0 = by the number of players; the crooks always start as majority. */
export function copCount(n: number, wanted = 0): number {
  const auto = n >= 11 ? 3 : n >= 7 ? 2 : 1;
  return Math.max(1, Math.min(wanted || auto, Math.floor((n - 1) / 2)));
}

export interface ZivtenSettings {
  rounds: number;
  /** minutes per round */
  roundTime: number;
  /** '0' = automatic */
  cops: string;
  tasks: number;
  bustCd: number;
  meetTime: number;
  /** say after a vote whether it was a cop */
  reveal: boolean;
  /** Oma Gerda's rumours and the surveillance camera on the TV */
  oma: boolean;
}

// ------------------------------------------------------------------ the wire

export type Role = 'crook' | 'cop';
/** free, busted (in the slammer) or voted out (moved to Offenbach) */
export type Fate = 'free' | 'jail' | 'out';
export type SabKind = 'dark' | 'raid' | 'doves';

export interface Sabotage {
  k: SabKind;
  endsAt: number;
  /** raid: the west and the east door are barred */
  fixed: [boolean, boolean];
}

export interface TaskState {
  id: TaskId;
  /** stops done; all done = stopsOf(id).length */
  step: number;
}

/** why a round ended */
export type EndWhy = 'tasks' | 'votes' | 'busts' | 'raid' | 'time';

export interface Reveal {
  pid: string;
  role: Role;
  job: number;
  fate: Fate;
  tasks: number;
  busts: number;
  /** € made on the street */
  cash: number;
  pts: number;
}

/** Why there is a meeting: somebody found a slipper, or pressed the button. */
export interface MeetCall {
  by: string;
  /** whose slipper was found (null: the button) */
  slipper: string | null;
  room: RoomId | null;
}

interface MeetBase {
  key: string;
  call: MeetCall;
  /** the players of the round and what everybody knows about them */
  fates: Record<string, Fate>;
  endsAt: number;
}

export interface VoteResult {
  /** voter → suspect ('' = skipped) */
  votes: Record<string, string>;
  out: string | null;
  /** was it a cop? null: nobody went, or the setting keeps it secret */
  wasCop: boolean | null;
}

export type ZivtenHostView =
  | { screen: 'intro'; key: string; endsAt: number; rounds: number }
  | { screen: 'roles'; key: string; endsAt: number; cops: number; round: number; rounds: number }
  | {
      screen: 'play';
      key: string;
      round: number;
      rounds: number;
      endsAt: number;
      done: number;
      total: number;
      /** as known since the last meeting – the TV never gives a fresh bust away */
      fates: Record<string, Fate>;
      sab: Sabotage | null;
      /** the room the camera shows right now */
      cam: RoomId | null;
      walls: Wall[];
    }
  | ({ screen: 'meet'; voted: string[] } & MeetBase)
  | ({ screen: 'verdict' } & MeetBase & VoteResult)
  | {
      screen: 'end';
      key: string;
      endsAt: number;
      round: number;
      rounds: number;
      winner: Role;
      why: EndWhy;
      reveal: Reveal[];
      totals: Record<string, number>;
    };

export type ZivtenPlayerView =
  | { screen: 'intro'; key: string }
  | {
      screen: 'roles';
      key: string;
      endsAt: number;
      role: Role;
      job: number;
      mates: string[];
    }
  | {
      screen: 'play';
      key: string;
      me: string;
      /** the players of the round: the index in the tick rows */
      order: string[];
      role: Role;
      mates: string[];
      fate: Fate;
      tasks: TaskState[];
      done: number;
      total: number;
      endsAt: number;
      sab: Sabotage | null;
      /** cops: when the next bust / sabotage is possible */
      bustAt: number;
      sabAt: number;
      /** the crisis button: how often I still may, and from when on */
      meets: number;
      meetAt: number;
      /** jail and Offenbach: when the next errand can be done */
      cellAt: number;
      walls: Wall[];
      /** € made on the street, when each customer wants more, lying low until */
      cash: number;
      soldAt: Partial<Record<BuyerId, number>>;
      blockAt: number;
    }
  | ({
      screen: 'meet';
      me: string;
      fate: Fate;
      /** my vote: null = none yet, '' = skipped */
      vote: string | null;
      mates: string[];
    } & MeetBase)
  | { screen: 'verdict'; key: string; out: string | null; wasCop: boolean | null; me: string }
  | {
      screen: 'end';
      key: string;
      role: Role;
      won: boolean;
      why: EndWhy;
      pts: number;
      total: number;
    };

/** [index in `order`, x×100, y×100] */
export type Row = [number, number, number];

export interface PhoneTick {
  /** where I am [x×100, y×100] */
  me: [number, number];
  /** whom I can see */
  seen: Row[];
  /** lonely slippers I can see */
  slippers: Row[];
  /** cops: in a manhole (its index) */
  gully: number | null;
  /** whom I could bust right now (index) */
  bust: number | null;
  /** a slipper to report is in reach */
  report: boolean;
}

/** What Oma Gerda saw from her window. */
export type Rumour =
  | { k: 'count'; room: RoomId; n: number }
  | { k: 'seen'; room: RoomId; pid: string }
  | { k: 'smell'; room: RoomId }
  | { k: 'nonsense'; n: number };

export type ZivtenHostEvent =
  | { e: 'cam'; p: [number, number][] }
  | { e: 'oma'; r: Rumour }
  | { e: 'task' }
  | { e: 'fixed'; k: SabKind };

export type ZivtenPlayerEvent =
  | ({ e: 'tick' } & PhoneTick)
  /** I was busted (by whom – too late to tell anybody) */
  | { e: 'busted'; by: string }
  /** cops: got them */
  | { e: 'bust'; pid: string }
  /** the public order office saw the deal */
  | { e: 'amt' }
  | { e: 'sold'; eur: number };

export type ZivtenMsg =
  | PadMsg
  /** a mini game is won: errand `i` (graffiti: sprayed like this) */
  | { a: 'done'; i: number; art?: Art }
  /** haggling with a customer starts … and ends with a sale on the side */
  | { a: 'talk'; npc: BuyerId }
  | { a: 'sell'; npc: BuyerId }
  | { a: 'fix'; at: StationId }
  | { a: 'report' }
  | { a: 'button' }
  | { a: 'bust' }
  | { a: 'gully'; to: 'in' | 'next' | 'out' }
  | { a: 'sab'; k: SabKind }
  | { a: 'vote'; pid: string };

export type ZivtenTypes = {
  host: ZivtenHostView;
  player: ZivtenPlayerView;
  hostEvent: ZivtenHostEvent;
  playerEvent: ZivtenPlayerEvent;
  playerMsg: ZivtenMsg;
};

/** Where a sabotage is repaired (doves: they just leave). */
export function fixStops(s: Sabotage | null): { at: StationId; game: MiniGame }[] {
  if (s?.k === 'dark') return [{ at: 'fuse', game: 'neon' }];
  if (s?.k === 'raid')
    return (['west', 'east'] as const)
      .filter((_, i) => !s.fixed[i])
      .map((at) => ({ at, game: 'hold' }));
  return [];
}
