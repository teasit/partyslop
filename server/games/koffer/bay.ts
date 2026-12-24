/** One loading bay of Übergepäck: the stowed luggage, the pieces in the air, rows that roll off. No network. */
import {
  BULKY,
  fits,
  HANDBAG,
  KINDS,
  landing,
  N,
  pieceCells,
  ROWS,
  S,
  sizeOf,
  type BayState,
  type Grid,
  type Placed,
} from '../../../shared/games/koffer.ts';
import { shuffled } from '../../../shared/kit/loot.ts';

/** a piece that touches down can still be pushed this long (s) … */
const REST = 0.45;
/** … and every push starts that anew, at most so many times */
const PUSHES = 10;

export interface Piece extends Placed {
  id: number;
  pid: string;
  /** part of the way to the next row (0…1) */
  fall: number;
  /** seconds on the ground */
  ground: number;
  pushes: number;
}

/** What happened in a step. */
export type BayEvent =
  | { e: 'rest'; pid: string; kind: number }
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
  /** the grid changed since the last tick */
  dirty = true;
  /** a piece fell a row since the last step */
  moved = false;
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
    const p = { id: ++ids, pid, kind, rot: 0, x, y: -ph, fall: 0, ground: 0, pushes: 0 };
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
    for (const p of [...this.air.values()]) {
      if (this.over) break;
      p.fall += dt / fall;
      while (p.fall >= 1) {
        p.fall--;
        if (!fits(this.grid, this.w, { ...p, y: p.y + 1 })) {
          p.fall = 0;
          break;
        }
        p.y++;
        p.ground = 0;
        this.moved = true;
      }
      if (fits(this.grid, this.w, { ...p, y: p.y + 1 })) p.ground = 0;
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
    this.air.delete(p.pid);
    this.dirty = true;
    const out: BayEvent[] = [{ e: 'rest', pid: p.pid, kind: p.kind }];
    let above = false;
    for (const [dx, dy, cell] of pieceCells(p.kind, p.rot)) {
      if (p.y + dy < 0) above = true;
      else grid[(p.y + dy) * w + p.x + dx] = cell;
    }
    const row = (y: number) => grid.slice(y * w, (y + 1) * w);
    const full = Array.from({ length: ROWS }, (_, y) => y).filter((y) => row(y).every(Boolean));
    if (full.length) {
      out.push({
        e: 'load',
        pid: p.pid,
        rows: full,
        cells: full.map(row),
        handbag: p.kind === HANDBAG,
      });
      this.rollOff(full);
      this.loaded += full.length;
    }
    // a row that rolls off makes room again: only what sticks out without one is too much
    if (above && !full.length) {
      this.over = true;
      this.air.clear();
      out.push({ e: 'over', pid: p.pid });
      return out;
    }
    const top = grid.findIndex(Boolean);
    this.peak = Math.max(this.peak, top < 0 ? 0 : ROWS - Math.floor(top / w));
    // pieces in the air pass through each other, but not through what lies: up until they are free
    for (const o of this.air.values()) while (!fits(grid, w, o)) o.y--;
    return out;
  }

  private rollOff(rows: number[]) {
    const { w } = this;
    for (const y of rows) {
      // what was cut off closes up again
      for (let x = 0; x < w; x++) {
        if (y > 0) this.grid[(y - 1) * w + x] &= ~S;
        if (y < ROWS - 1) this.grid[(y + 1) * w + x] &= ~N;
      }
      this.grid.splice(y * w, w);
      this.grid.unshift(...Array<number>(w).fill(0));
    }
  }

  /** A new plane, the same bay (co-op). */
  nextPlane(goal: number) {
    this.loaded -= goal;
    this.planes++;
  }

  state(up: string | null, full: boolean): BayState {
    const { loaded, planes, points, next, over } = this;
    return {
      ...(full ? { grid: this.grid } : {}),
      air: [...this.air.values()].map((p) => [p.pid, p.id, p.kind, p.rot, p.x, p.y]),
      loaded,
      planes,
      points,
      next: { ...next },
      up,
      bulky: this.bulky.length,
      over,
    };
  }
}
