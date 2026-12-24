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

type Turned = readonly (readonly [x: number, y: number])[];
type PieceCells = readonly (readonly [x: number, y: number, cell: number])[];

/** Every kind in its four turns, worked out once: server and screens ask for them all the time. */
const TURNS = KINDS.map(({ cells: upright }, kind) => {
  let cells: Turned = upright;
  return [0, 1, 2, 3].map(() => {
    const at = cells;
    const h = Math.max(...at.map(([, y]) => y)) + 1;
    const w = Math.max(...at.map(([x]) => x)) + 1;
    cells = at.map(([x, y]) => [h - 1 - y, x] as const);
    const has = (x: number, y: number) => at.some(([a, b]) => a === x && b === y);
    const looks: PieceCells = at.map(([x, y], i) => [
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
    return { cells: at, size: [w, h] as const, looks };
  });
});

/** The cells of a piece turned `rot` quarter turns clockwise, from its top left corner. */
export const turned = (kind: number, rot: number): Turned => TURNS[kind][rot & 3].cells;

/** Width and height of a turned piece. */
export const sizeOf = (kind: number, rot: number): readonly [w: number, h: number] =>
  TURNS[kind][rot & 3].size;

/** The cells of a turned piece with what they look like: [x, y, cell]. */
export const pieceCells = (kind: number, rot: number): PieceCells => TURNS[kind][rot & 3].looks;

export interface Placed {
  kind: number;
  rot: number;
  x: number;
  y: number;
}

/**
 * Whether a piece fits there (`y`: in another row): inside the walls, above the belt (y < 0 is the
 * chute), on nothing.
 */
export function fits(grid: Grid, w: number, p: Placed, y = p.y): boolean {
  for (const [dx, dy] of turned(p.kind, p.rot)) {
    const cx = p.x + dx;
    const cy = y + dy;
    if (cx < 0 || cx >= w || cy >= ROWS || (cy >= 0 && grid[cy * w + cx])) return false;
  }
  return true;
}

/** Where the piece comes to rest when it falls from where it is. */
export function landing(grid: Grid, w: number, p: Placed): number {
  let y = p.y;
  while (fits(grid, w, p, y + 1)) y++;
  return y;
}

/** The piece stays there for good (what sticks out at the top is cut off) → the rows that are full now, top first. */
export function stow(grid: Grid, w: number, p: Placed): number[] {
  const full: number[] = [];
  for (const [dx, dy, cell] of pieceCells(p.kind, p.rot))
    if (p.y + dy >= 0) grid[(p.y + dy) * w + p.x + dx] = cell;
  for (let y = 0; y < ROWS; y++) if (rowOf(grid, w, y).every(Boolean)) full.push(y);
  return full;
}

export const rowOf = (grid: Grid, w: number, y: number): Grid => grid.slice(y * w, (y + 1) * w);

/** Full rows leave: what was cut off closes up again, what is above sinks. */
export function rollOff(grid: Grid, w: number, rows: readonly number[]) {
  for (const y of rows) {
    for (let x = 0; x < w; x++) {
      if (y > 0) grid[(y - 1) * w + x] &= ~S;
      if (y < ROWS - 1) grid[(y + 1) * w + x] &= ~N;
    }
    grid.splice(y * w, w);
    grid.unshift(...Array<number>(w).fill(0));
  }
}

/** How wide the bay is: more hands, more room. */
export const widthFor = (crew: number) => Math.min(21, 7 + 2 * Math.max(1, crew));

/**
 * A piece in the air: whose, its number, kind, turn, column – and its fall: it came into row `y` at
 * `at` (server time) and needs `ms` per row. The screens let it fall by themselves (`rowAt`).
 */
export type PieceRow = [
  pid: string,
  id: number,
  kind: number,
  rot: number,
  x: number,
  y: number,
  at: number,
  ms: number,
];

export const placed = ([, , kind, rot, x, y]: PieceRow): Placed => ({ kind, rot, x, y });

/** The row a piece is in now; `land`: where it comes to rest (`landing`). */
export const rowAt = ([, , , , , y, at, ms]: PieceRow, land: number, now: number): number =>
  Math.min(land, y + Math.max(0, Math.floor((now - at) / ms)));

/** What a bay is like, apart from its luggage. */
export interface BayInfoState {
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

export interface BayState extends BayInfoState {
  /** the stowed luggage */
  grid: Grid;
  air: PieceRow[];
}

/**
 * What changed in a bay: only the pieces whose fall is a different one now (new ones, pushed,
 * turned …) and of `next` only the players who got another kind. The pile is never in it: the
 * screens stow and roll off themselves (`rest`, `load`).
 */
export interface BayTick extends Partial<BayInfoState> {
  bay: number;
  air?: PieceRow[];
}

/** The luggage of a bay as a screen or a bot knows it: the view's, kept up to date by the events. */
export class Hold {
  w: number;
  grid: Grid = [];
  /** pid → their piece in the air, and where it lands */
  air = new Map<string, { p: PieceRow; land: number }>();

  constructor(w: number, s: Pick<BayState, 'grid' | 'air'>) {
    this.w = w;
    this.set(s);
  }

  /** All of it, from a view. */
  set({ grid, air }: Pick<BayState, 'grid' | 'air'>) {
    this.grid = grid.slice();
    this.air.clear();
    this.fly(air);
  }

  /** New pieces, and pieces that fall differently now. */
  fly(rows: readonly PieceRow[]) {
    for (const p of rows) this.air.set(p[0], { p, land: landing(this.grid, this.w, placed(p)) });
  }

  rest(e: Extract<KofferEvent, { e: 'rest' }>) {
    this.air.delete(e.pid);
    stow(this.grid, this.w, e);
    this.relocate();
  }

  /** Rows leave → what was in them. */
  load(rows: readonly number[]): Grid[] {
    const cells = rows.map((y) => rowOf(this.grid, this.w, y));
    rollOff(this.grid, this.w, rows);
    this.relocate();
    return cells;
  }

  private relocate() {
    for (const f of this.air.values()) f.land = landing(this.grid, this.w, placed(f.p));
  }
}

/** A loading bay with its crew. */
export interface BayInfo {
  /** the team's name; null: a player alone, or everybody together */
  name: string | null;
  color: string;
  crew: string[];
  state: BayState;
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

/** A phone hears of the other bays only `loaded`, `points` and `over`, unless it asked (`watch`). */
export type KofferEvent =
  /** only the bays in which something changed, and only what changed */
  | { e: 'tick'; bays: BayTick[] }
  /** a piece came to rest: there */
  | { e: 'rest'; bay: number; pid: string; kind: number; rot: number; x: number; y: number }
  /** full rows roll into the plane (after the `rest` that filled them; top first) */
  | { e: 'load'; bay: number; pid: string; rows: number[] }
  | { e: 'bulky'; from: number; to: number; n: number }
  /** the plane at this bay is full and takes off */
  | { e: 'takeoff'; bay: number }
  /** too much luggage: the bay is closed, nothing is in the air any more */
  | { e: 'over'; bay: number };

export type KofferMsg =
  /** this page shows all bays, not only its own (a PC): tell it about all of them */
  | { a: 'watch' }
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
