/**
 * Übergepäck: luggage comes down the chute, a crew stows it on the belt. A full row rolls into the
 * plane. The contract, the pieces and the rules that both sides need (does it fit, where does it
 * land).
 */

/** rows of a loading bay */
export const ROWS = 16;
export const MAX_PLAYERS = 8;
export const TICK_MS = 50;
export const COUNTDOWN_MS = 3500;

/** Points: every row loaded, a plane that is full. */
export const POINTS = { row: 1, plane: 10 };

/** relay: one after the other, faster and faster; together: everybody at once, a steady beat */
export type Flow = 'relay' | 'together';
export type Pace = 'easy' | 'normal' | 'fast';

export interface KofferSettings {
  flow: Flow;
  pace: Pace;
  /** rows that fill a plane */
  goal: number;
  /** planes per game (not in co-op, which goes on until the bay overflows) */
  flights: number;
  /** two rows at once and more send bulky luggage to the others */
  bulky: boolean;
  /** without teams: all on one plane */
  coop: boolean;
}

type Cells = readonly (readonly [number, number])[];

/** `##.` rows → cells */
const shape = (...rows: string[]): Cells =>
  rows.flatMap((r, y) => [...r].flatMap((c, x) => (c === '#' ? [[x, y] as const] : [])));

/**
 * The luggage, by index (`kind`). A set of our own: one to six cells, and the bulky pieces only
 * come when the others send them.
 */
export const KINDS: readonly { id: string; cells: Cells; weight: number }[] = [
  { id: 'handbag', cells: shape('#'), weight: 1 },
  { id: 'trolley', cells: shape('#', '#'), weight: 2 },
  { id: 'backpack', cells: shape('#.', '##'), weight: 3 },
  { id: 'duffel', cells: shape('###'), weight: 2 },
  { id: 'suitcase', cells: shape('##', '##'), weight: 3 },
  { id: 'golfbag', cells: shape('#.', '#.', '##'), weight: 2 },
  { id: 'guitar', cells: shape('.#', '.#', '##'), weight: 2 },
  { id: 'parcel', cells: shape('.#.', '###'), weight: 2 },
  { id: 'hardcase', cells: shape('##', '##', '#.'), weight: 2 },
  { id: 'trunk', cells: shape('###', '###'), weight: 1 },
  // bulky
  { id: 'surfboard', cells: shape('#####'), weight: 0 },
  { id: 'bike', cells: shape('#.#', '###'), weight: 0 },
  { id: 'bass', cells: shape('###', '.#.', '.#.'), weight: 0 },
  { id: 'cactus', cells: shape('.#.', '###', '.#.'), weight: 0 },
];
export const HANDBAG = 0;
export const BULKY = KINDS.flatMap((k, i) => (k.weight ? [] : [i]));

/** A bay's cells, row by row: 0 empty, else `cellOf(…)`. */
export type Grid = number[];

/** which neighbours belong to the same piece, and the cell that carries the piece's label */
export const N = 1,
  E = 2,
  S = 4,
  W = 8,
  TAG = 16;
export const cellOf = (kind: number, mask: number) => (kind + 1) * 32 + mask;
export const kindOf = (cell: number) => (cell >> 5) - 1;

/** The cells of a piece turned `rot` quarter turns clockwise, from its top left corner. */
export function turned(kind: number, rot: number): [number, number][] {
  let cells = KINDS[kind].cells.map(([x, y]) => [x, y] as [number, number]);
  for (let i = 0; i < (rot & 3); i++) {
    const h = Math.max(...cells.map(([, y]) => y)) + 1;
    cells = cells.map(([x, y]) => [h - 1 - y, x]);
  }
  return cells;
}

/** Width and height of a turned piece. */
export function sizeOf(kind: number, rot: number): [number, number] {
  const c = turned(kind, rot);
  return [Math.max(...c.map(([x]) => x)) + 1, Math.max(...c.map(([, y]) => y)) + 1];
}

/** The cells of a turned piece with what they look like: [x, y, cell]. */
export function pieceCells(kind: number, rot: number): [number, number, number][] {
  const c = turned(kind, rot);
  const has = (x: number, y: number) => c.some(([a, b]) => a === x && b === y);
  return c.map(([x, y], i) => [
    x,
    y,
    cellOf(
      kind,
      (has(x, y - 1) ? N : 0) |
        (has(x + 1, y) ? E : 0) |
        (has(x, y + 1) ? S : 0) |
        (has(x - 1, y) ? W : 0) |
        (i === 0 ? TAG : 0),
    ),
  ]);
}

export interface Placed {
  kind: number;
  rot: number;
  x: number;
  y: number;
}

/** Whether a piece fits there: inside the walls, above the belt (y < 0 is the chute), on nothing. */
export function fits(grid: Grid, w: number, p: Placed): boolean {
  return turned(p.kind, p.rot).every(([dx, dy]) => {
    const x = p.x + dx;
    const y = p.y + dy;
    return x >= 0 && x < w && y < ROWS && (y < 0 || !grid[y * w + x]);
  });
}

/** Where the piece comes to rest when it falls from where it is. */
export function landing(grid: Grid, w: number, p: Placed): number {
  let y = p.y;
  while (fits(grid, w, { ...p, y: y + 1 })) y++;
  return y;
}

/** How wide the bay is: more hands, more room. */
export const widthFor = (crew: number) => Math.min(21, 7 + 2 * Math.max(1, crew));

/** A piece in the air: whose, its number, kind, turn, column, row. */
export type PieceRow = [pid: string, id: number, kind: number, rot: number, x: number, y: number];

/** What changes in a bay while it is loaded. */
export interface BayState {
  /** the stowed luggage – in a tick only when it changed */
  grid?: Grid;
  air: PieceRow[];
  /** rows in the plane at the gate */
  loaded: number;
  /** planes that took off (co-op) */
  planes: number;
  points: number;
  /** pid → the kind they get next */
  next: Record<string, number>;
  /** relay: whose turn it is next */
  up: string | null;
  /** bulky pieces on their way */
  bulky: number;
  /** the luggage came out at the top: too much */
  over: boolean;
}

/** A loading bay with its crew. */
export interface BayInfo {
  /** the team's name; null: a player alone, or everybody together */
  name: string | null;
  color: string;
  crew: string[];
  state: BayState & { grid: Grid };
}

export interface Play {
  key: string;
  flight: number;
  /** 0: co-op, it goes on until the bay overflows */
  flights: number;
  goal: number;
  /** columns of every bay */
  w: number;
  flow: Flow;
  goAt: number;
  /** co-op: the most points a crew of this size ever had */
  record: number;
  bays: BayInfo[];
}

/** How a bay did in a flight. */
export interface BayResult {
  name: string | null;
  color: string;
  crew: string[];
  /** rows loaded in this flight */
  loaded: number;
  over: boolean;
  won: boolean;
  gained: number;
  points: number;
}

interface Intro {
  screen: 'intro';
  key: string;
  flow: Flow;
  coop: boolean;
  goal: number;
  flights: number;
  bulky: boolean;
}

interface Result {
  screen: 'result';
  key: string;
  flight: number;
  flights: number;
  /** full: a plane took off; over: only one bay was left */
  how: 'full' | 'over';
  /** co-op: planes loaded, and the record before this game */
  planes: number;
  record: number;
  last: boolean;
  bays: BayResult[];
}

export type KofferHostView =
  (Intro & { endsAt: number }) | (Play & { screen: 'play' }) | (Result & { endsAt: number });

/** `me`: whose phone it is ('' for the audience) */
export type KofferPlayerView = Intro | (Play & { screen: 'play'; me: string }) | Result;

export type KofferEvent =
  | { e: 'tick'; bays: BayState[] }
  /** a piece came to rest */
  | { e: 'rest'; bay: number; pid: string; kind: number }
  /** full rows roll into the plane: their row numbers (top first) and cells before they left */
  | { e: 'load'; bay: number; pid: string; rows: number[]; cells: Grid[] }
  | { e: 'bulky'; from: number; to: number; n: number }
  /** the plane at this bay is full and takes off */
  | { e: 'takeoff'; bay: number }
  /** too much luggage: the bay is closed */
  | { e: 'over'; bay: number };

export type KofferMsg =
  /** `id`: the piece it is for – a late tap never moves the next one */
  | { a: 'move'; id: number; d: number }
  | { a: 'turn'; id: number; d: 1 | -1 }
  | { a: 'down'; id: number }
  | { a: 'drop'; id: number };

export type KofferTypes = {
  host: KofferHostView;
  player: KofferPlayerView;
  audience: KofferPlayerView;
  hostEvent: KofferEvent;
  playerEvent: KofferEvent;
  playerMsg: KofferMsg;
};

/** The rules of the intro: i18n keys under koffer.intro. */
export function introRules(d: Pick<Intro, 'flow' | 'coop' | 'bulky'>): string[] {
  return [
    'stow',
    d.flow,
    d.coop ? 'coop' : 'versus',
    ...(d.bulky && !d.coop ? ['bulky'] : []),
    'over',
  ];
}
