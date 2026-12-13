/**
 * Schrabbelen – the tiles: board, bag and racks, checking and applying plays and swaps. The turn
 * order, the review of words and the clocks live in index.ts.
 */
import { shuffle } from '../../util.ts';
import {
  analyze,
  LETTER_SETS,
  RACK,
  SIZE,
  idx,
  letters,
  type Analysis,
  type Cell,
  type Placed,
  type Tile,
} from '../../../shared/games/schrabbelen.ts';

export type CheckResult =
  | { ok: true; placed: Placed[]; ids: number[]; a: Extract<Analysis, { ok: true }> }
  | { ok: false; error: string };

export class SchrabbelenEngine {
  board: (Cell | null)[] = Array(SIZE * SIZE).fill(null);
  bag: Tile[] = [];
  racks = new Map<string, Tile[]>();
  letters: string;

  constructor(code: string, pids: string[], { random = true } = {}) {
    this.letters = LETTER_SETS[code] ? code : 'de';
    const set = LETTER_SETS[this.letters];
    let id = 0;
    const tiles: Tile[] = [];
    for (const [l, n, v] of set.tiles) for (let i = 0; i < n; i++) tiles.push({ id: id++, l, v });
    for (let i = 0; i < set.blanks; i++) tiles.push({ id: id++, l: '', v: 0 });
    this.bag = random ? shuffle(tiles) : tiles;
    for (const pid of pids) {
      this.racks.set(pid, []);
      this.draw(pid);
    }
  }

  rack(pid: string): Tile[] {
    return this.racks.get(pid) ?? [];
  }

  /** Fills a rack up to RACK tiles from the bag. */
  draw(pid: string) {
    const r = this.rack(pid);
    while (r.length < RACK && this.bag.length) r.push(this.bag.pop()!);
  }

  /** Checks a play of `pid` (tiles from their rack) without changing anything. */
  check(pid: string, raw: unknown): CheckResult {
    if (!Array.isArray(raw) || !raw.length || raw.length > RACK)
      return { ok: false, error: 'empty' };
    const rack = this.rack(pid);
    const valid = new Set(letters(this.letters));
    const ids = new Set<number>();
    const placed: Placed[] = [];
    for (const t of raw) {
      if (!t || typeof t !== 'object') return { ok: false, error: 'empty' };
      const id = Number(t.id);
      const tile = rack.find((x) => x.id === id);
      if (!tile || ids.has(id)) return { ok: false, error: 'not_yours' };
      ids.add(id);
      const x = Number(t.x);
      const y = Number(t.y);
      if (!Number.isInteger(x) || !Number.isInteger(y)) return { ok: false, error: 'occupied' };
      if (tile.l) placed.push({ x, y, l: tile.l, v: tile.v });
      else {
        const l = String(t.l ?? '').toUpperCase();
        if (!valid.has(l)) return { ok: false, error: 'blank' };
        placed.push({ x, y, l, v: 0, b: true });
      }
    }
    const a = analyze(this.board, placed);
    if (!a.ok) return a;
    return { ok: true, placed, ids: [...ids], a };
  }

  /** Puts checked tiles on the board, takes them off the rack and draws new ones. */
  apply(pid: string, placed: Placed[], ids: number[]) {
    for (const p of placed) {
      const c: Cell = { l: p.l, v: p.v, pid };
      if (p.b) c.b = true;
      this.board[idx(p.x, p.y)] = c;
    }
    this.racks.set(
      pid,
      this.rack(pid).filter((t) => !ids.includes(t.id)),
    );
    this.draw(pid);
  }

  /** Can tiles be swapped? (only while the bag still holds a full rack) */
  canSwap() {
    return this.bag.length >= RACK;
  }

  /** Swaps tiles of a rack with the bag; false if not allowed. */
  swap(pid: string, raw: unknown): number {
    if (!this.canSwap() || !Array.isArray(raw)) return 0;
    const rack = this.rack(pid);
    const ids = new Set(raw.map(Number));
    const out = rack.filter((t) => ids.has(t.id));
    if (!out.length) return 0;
    const keep = rack.filter((t) => !ids.has(t.id));
    this.racks.set(pid, keep);
    this.draw(pid);
    this.bag = shuffle([...this.bag, ...out]);
    return out.length;
  }

  empty() {
    return this.board.every((c) => !c);
  }
}
