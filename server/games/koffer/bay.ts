/** One loading bay of Übergepäck: the stowed luggage, the pieces in the air, rows that roll off. No network. */
import {
  BULKY,
  fits,
  HANDBAG,
  KINDS,
  landing,
  placed,
  rollOff,
  rowAt,
  rowOf,
  ROWS,
  sizeOf,
  stow,
  type BayInfoState,
  type BayState,
  type BayTick,
  type Grid,
  type PieceRow,
  type Placed,
} from '../../../shared/games/koffer.ts';
import { shuffled } from '../../../shared/kit/loot.ts';

/** a piece that touches down can still be pushed this long (s) … */
const REST = 0.45;
/** … and every push starts that anew, at most so many times */
const PUSHES = 10;
/** the screens let a piece fall by themselves; they are told again when they are this far off (ms) */
const DRIFT = 80;

export interface Piece extends Placed {
  id: number;
  pid: string;
  /** part of the way to the next row (0…1) */
  fall: number;
  /** seconds on the ground */
  ground: number;
  pushes: number;
  /** what the screens know of it */
  told: PieceRow | null;
}

/** What happened in a step. */
export type BayEvent =
  | { e: 'rest'; pid: string; kind: number; rot: number; x: number; y: number }
  | { e: 'load'; pid: string; rows: number[]; cells: Grid[]; handbag: boolean }
  | { e: 'over'; pid: string };

let ids = 0;

export class Bay {
  crew: string[];
  w: number;
  grid: Grid;
  air = new Map<string, Piece>();
  next: Record<string, number> = {};
  /** luggage still in the sack everybody draws from */
  sack: number[] = [];
  /** bulky pieces on their way */
  bulky: number[] = [];
  loaded = 0;
  planes = 0;
  points = 0;
  over = false;
  /** the highest pile so far (rows) */
  peak = 0;
  /** what the screens know of the rest */
  told: BayInfoState | null = null;
  /** relay: index into the crew whose turn is next */
  turn = 0;
  rnd: () => number;

  constructor(crew: string[], w: number, rnd: () => number = Math.random) {
    this.crew = crew;
    this.w = w;
    this.rnd = rnd;
    this.grid = Array<number>(w * ROWS).fill(0);
    for (const pid of crew) this.next[pid] = this.draw();
  }

  /** The next piece: every kind as often as its weight before the sack is filled again. */
  draw(): number {
    if (!this.sack.length) {
      this.sack = shuffled(
        KINDS.flatMap((k, i) => Array<number>(k.weight).fill(i)),
        this.rnd,
      );
    }
    return this.sack.pop()!;
  }

  sendBulky(n: number) {
    for (let i = 0; i < n; i++) this.bulky.push(BULKY[Math.floor(this.rnd() * BULKY.length)]);
  }

  /** The player's next piece comes down the chute, over their own part of the bay. */
  spawn(pid: string): Piece {
    const kind = this.next[pid];
    this.next[pid] = this.bulky.shift() ?? this.draw();
    const [pw, ph] = sizeOf(kind, 0);
    const lane = this.w / this.crew.length;
    const mid = lane * (this.crew.indexOf(pid) + 0.5);
    const x = Math.max(0, Math.min(this.w - pw, Math.round(mid - pw / 2)));
    const at = { kind, rot: 0, x, y: -ph };
    const p: Piece = { id: ++ids, pid, ...at, fall: 0, ground: 0, pushes: 0, told: null };
    this.air.set(pid, p);
    return p;
  }

  private place(p: Piece, to: Partial<Placed>): boolean {
    const next = { kind: p.kind, rot: p.rot, x: p.x, y: p.y, ...to };
    if (!fits(this.grid, this.w, next)) return false;
    Object.assign(p, next);
    if (p.ground && p.pushes < PUSHES) {
      p.ground = 0;
      p.pushes++;
    }
    return true;
  }

  /** Sideways by up to |d| columns, as far as there is room. */
  move(p: Piece, d: number) {
    for (let i = 0; i < Math.abs(d); i++) if (!this.place(p, { x: p.x + Math.sign(d) })) return;
  }

  /** A quarter turn around the middle; against a wall or a pile it is nudged to where it fits. */
  turnPiece(p: Piece, d: 1 | -1) {
    const rot = (p.rot + d + 4) & 3;
    const [w0, h0] = sizeOf(p.kind, p.rot);
    const [w1, h1] = sizeOf(p.kind, rot);
    // always rounded the same way: four turns end where they began
    const x = p.x + (rot & 1 ? Math.floor((w0 - w1) / 2) : -Math.floor((w1 - w0) / 2));
    const y = p.y + h0 - h1;
    for (const dy of [0, -1, -2])
      for (const dx of [0, -1, 1, -2, 2]) if (this.place(p, { rot, x: x + dx, y: y + dy })) return;
  }

  down(p: Piece) {
    if (this.place(p, { y: p.y + 1 })) p.fall = 0;
  }

  drop(p: Piece): BayEvent[] {
    p.y = landing(this.grid, this.w, p);
    return this.rest(p);
  }

  /** Time passes; `fall`: seconds a piece needs per row. */
  step(dt: number, fall: number): BayEvent[] {
    const out: BayEvent[] = [];
    for (const p of this.air.values()) {
      p.fall += dt / fall;
      while (p.fall >= 1) {
        p.fall--;
        if (!fits(this.grid, this.w, p, p.y + 1)) {
          p.fall = 0;
          break;
        }
        p.y++;
        p.ground = 0;
      }
      if (fits(this.grid, this.w, p, p.y + 1)) p.ground = 0;
      else {
        p.ground += dt;
        if (p.ground >= REST) out.push(...this.rest(p));
      }
    }
    return out;
  }

  /** The piece stays where it is; full rows roll off. */
  rest(p: Piece): BayEvent[] {
    const { w, grid } = this;
    const { pid, kind, rot, x, y } = p;
    this.air.delete(pid);
    const out: BayEvent[] = [{ e: 'rest', pid, kind, rot, x, y }];
    const rows = stow(grid, w, p);
    if (rows.length) {
      const cells = rows.map((r) => rowOf(grid, w, r));
      out.push({ e: 'load', pid, rows, cells, handbag: kind === HANDBAG });
      rollOff(grid, w, rows);
      this.loaded += rows.length;
    }
    // a row that rolls off makes room again: only what sticks out without one is too much
    if (y < 0 && !rows.length) {
      this.over = true;
      this.air.clear();
      out.push({ e: 'over', pid });
      return out;
    }
    const top = grid.findIndex(Boolean);
    this.peak = Math.max(this.peak, top < 0 ? 0 : ROWS - Math.floor(top / w));
    // pieces in the air pass through each other, but not through what lies: up until they are free
    for (const o of this.air.values()) while (!fits(grid, w, o)) o.y--;
    return out;
  }

  /** A new plane, the same bay (co-op). */
  nextPlane(goal: number) {
    this.loaded -= goal;
    this.planes++;
  }

  private info(up: string | null): BayInfoState {
    const { loaded, planes, points, over } = this;
    return { loaded, planes, points, next: { ...this.next }, up, bulky: this.bulky.length, over };
  }

  /** A piece at the time `now` (ms), falling at `ms` per row. */
  private row(p: Piece, now: number, ms: number): PieceRow {
    return [p.pid, p.id, p.kind, p.rot, p.x, p.y, Math.round(now - p.fall * ms), Math.round(ms)];
  }

  /** Everything, for a view. */
  state(up: string | null, now: number, ms: number): BayState {
    const air = [...this.air.values()].map((p) => this.row(p, now, ms));
    return { grid: this.grid, air, ...this.info(up) };
  }

  /** Whether the screens, which let it fall by themselves, see the piece where it is. */
  private known(p: Piece, now: number): boolean {
    const { told } = p;
    if (!told || told[3] !== p.rot || told[4] !== p.x || told[5] > p.y) return false;
    const land = landing(this.grid, this.w, placed(told));
    if (land < p.y) return false;
    if (land === p.y && rowAt(told, land, now) === land) return true;
    const [, , , , , y, at, ms] = told;
    return Math.abs(now - at - (p.y + p.fall - y) * ms) < DRIFT;
  }

  /**
   * What the screens don't know yet at the time `now` (ms; pieces fall at `ms` per row) – null:
   * nothing. A piece that just falls is not news.
   */
  news(up: string | null, now: number, ms: number): Omit<BayTick, 'bay'> | null {
    const out: Omit<BayTick, 'bay'> = {};
    for (const p of this.air.values())
      if (!this.known(p, now)) (out.air ??= []).push((p.told = this.row(p, now, ms)));
    const { told } = this;
    const info = this.info(up);
    this.told = info;
    if (!told) return { ...out, ...info };
    if (info.loaded !== told.loaded) out.loaded = info.loaded;
    if (info.planes !== told.planes) out.planes = info.planes;
    if (info.points !== told.points) out.points = info.points;
    if (info.up !== told.up) out.up = info.up;
    if (info.bulky !== told.bulky) out.bulky = info.bulky;
    if (info.over !== told.over) out.over = info.over;
    for (const pid of this.crew)
      if (info.next[pid] !== told.next[pid]) (out.next ??= {})[pid] = info.next[pid];
    for (const _ in out) return out;
    return null;
  }
}
