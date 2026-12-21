import {
  HOME,
  GOAL,
  LAST,
  PIECES,
  absField,
  inGoal,
  onTrack,
  type LudoMove,
  type Seat,
} from '../../../shared/games/ludo.ts';

export type RollResult =
  | { ok: false; error: string }
  /** `next`: what happens now – choose a piece, roll again, or the turn passes on */
  | { ok: true; value: number; moves: LudoMove[]; next: 'move' | 'again' | 'pass' };

export type MoveResult =
  { ok: false; error: string } | { ok: true; move: LudoMove; home: boolean; again: boolean };

export interface LudoRules {
  mustCapture?: boolean;
  until?: 'first' | 'all';
}

/**
 * The rules of one board (classic German rules):
 * - a six brings a piece out of the house onto the start field, and every six rolls again
 * - the start field has to be cleared while pieces are still in the house
 * - landing on an opponent throws it back into its house; own pieces block
 * - into the goal only with the exact count, without jumping over own pieces
 * - with no piece on the track (and the goal pieces packed in), three tries to roll a six
 * - optional: a capture must be made when possible (`mustCapture`)
 */
export class LudoEngine {
  /** seats taking part, in turn order */
  seats: Seat[];
  /** positions per seat (4 entries for every seat, unused seats stay in the house) */
  pieces: number[][] = [0, 1, 2, 3].map(() => Array(PIECES).fill(HOME));
  turn: Seat;
  die: number | null = null;
  phase: 'roll' | 'move' | 'wait' = 'roll';
  tries = 3;
  /** sixes rolled in a row in this turn */
  sixes = 0;
  rolls = 0;
  moves: LudoMove[] = [];
  places: Seat[] = [];
  last: {
    seat: Seat;
    piece: number;
    from: number;
    to: number;
    captured: { seat: Seat; piece: number; at: number } | null;
  } | null = null;
  mustCapture: boolean;
  until: 'first' | 'all';

  constructor(seats: Seat[], { mustCapture = false, until = 'first' }: LudoRules = {}) {
    this.seats = [...seats].sort((a, b) => a - b);
    this.turn = this.seats[0];
    this.mustCapture = mustCapture;
    this.until = until;
    this.startTurn(this.turn);
  }

  get over(): boolean {
    if (this.until === 'first') return this.places.length > 0;
    return this.seats.length - this.places.length <= 1;
  }

  finished(seat: Seat): boolean {
    return this.pieces[seat].every(inGoal);
  }

  /** Who stands on absolute track field `f`. */
  at(f: number): { seat: Seat; piece: number } | null {
    for (const s of this.seats) {
      const i = this.pieces[s].findIndex((p) => onTrack(p) && absField(s, p) === f);
      if (i >= 0) return { seat: s, piece: i };
    }
    return null;
  }

  /** No piece on the track and the goal pieces packed in: three tries to roll a six. */
  stuck(seat: Seat): boolean {
    const ps = this.pieces[seat];
    if (ps.some(onTrack)) return false;
    const goal = ps.filter(inGoal).sort((a, b) => b - a);
    return goal.every((p, i) => p === LAST - i);
  }

  startTurn(seat: Seat) {
    this.turn = seat;
    this.die = null;
    this.phase = 'roll';
    this.sixes = 0;
    this.moves = [];
    this.tries = this.stuck(seat) ? 3 : 1;
  }

  /** Every legal move of `seat` with a roll of `d` (forced moves applied). */
  legalMoves(seat: Seat, d: number): LudoMove[] {
    const ps = this.pieces[seat];
    const own = (rel: number) => ps.some((p) => p === rel);
    const out: LudoMove[] = [];
    let outDone = false;
    ps.forEach((pos, i) => {
      if (pos === HOME) {
        if (d !== 6 || outDone || own(0)) return;
        outDone = true;
        out.push({ piece: i, from: HOME, to: 0, captures: this.foe(seat, 0) });
        return;
      }
      const to = pos + d;
      if (to > LAST) return;
      if (to >= GOAL) {
        // no jumping over (or onto) own pieces in the goal
        for (let g = Math.max(pos + 1, GOAL); g <= to; g++) if (own(g)) return;
        out.push({ piece: i, from: pos, to, captures: null });
        return;
      }
      if (own(to)) return;
      out.push({ piece: i, from: pos, to, captures: this.foe(seat, to) });
    });
    // a six brings a piece out when it can
    const outs = out.filter((m) => m.from === HOME);
    if (outs.length) return outs;
    // the start field has to be cleared while pieces wait in the house
    if (ps.includes(HOME)) {
      const clear = out.filter((m) => m.from === 0);
      if (clear.length) return clear;
    }
    if (this.mustCapture) {
      const caps = out.filter((m) => m.captures);
      if (caps.length) return caps;
    }
    return out;
  }

  /** An opponent standing where `seat` would land with relative position `rel`. */
  foe(seat: Seat, rel: number): { seat: Seat; piece: number } | null {
    const o = this.at(absField(seat, rel));
    return o && o.seat !== seat ? o : null;
  }

  roll(seat: Seat, value = 1 + Math.floor(Math.random() * 6)): RollResult {
    if (this.over) return { ok: false, error: 'over' };
    if (seat !== this.turn) return { ok: false, error: 'not_your_turn' };
    if (this.phase !== 'roll') return { ok: false, error: 'must_move' };
    this.die = value;
    this.rolls++;
    if (value === 6) this.sixes++;
    const moves = this.legalMoves(seat, value);
    this.moves = moves;
    if (moves.length) {
      this.phase = 'move';
      return { ok: true, value, moves, next: 'move' };
    }
    // nothing to move: a six rolls again, otherwise use up a try
    if (value === 6) return { ok: true, value, moves, next: 'again' };
    this.tries--;
    if (this.tries > 0) return { ok: true, value, moves, next: 'again' };
    this.phase = 'wait';
    return { ok: true, value, moves, next: 'pass' };
  }

  move(seat: Seat, piece: number): MoveResult {
    if (this.over) return { ok: false, error: 'over' };
    if (seat !== this.turn) return { ok: false, error: 'not_your_turn' };
    if (this.phase !== 'move') return { ok: false, error: 'must_roll' };
    const m = this.moves.find((x) => x.piece === piece);
    if (!m) return { ok: false, error: 'illegal' };
    let captured: { seat: Seat; piece: number; at: number } | null = null;
    if (m.captures) {
      const v = m.captures;
      captured = { ...v, at: this.pieces[v.seat][v.piece] };
      this.pieces[v.seat][v.piece] = HOME;
    }
    this.pieces[seat][piece] = m.to;
    this.last = { seat, piece, from: m.from, to: m.to, captured };
    this.moves = [];
    const home = this.finished(seat);
    if (home) this.places.push(seat);
    const again = !home && this.die === 6 && !this.over;
    this.phase = 'wait';
    if (again) {
      this.phase = 'roll';
      this.die = null;
      this.tries = this.stuck(seat) ? 3 : 1;
    }
    return { ok: true, move: m, home, again };
  }

  /** Hands the turn to the next seat that still plays. */
  next() {
    if (this.over) {
      this.phase = 'wait';
      return;
    }
    const i = this.seats.indexOf(this.turn);
    for (let k = 1; k <= this.seats.length; k++) {
      const s = this.seats[(i + k) % this.seats.length];
      if (!this.places.includes(s)) return this.startTurn(s);
    }
  }

  /** Steps a seat's pieces have gone (0 … 4 × 44): for the ranking of unfinished players. */
  progress(seat: Seat): number {
    return this.pieces[seat].reduce((n, p) => n + (p === HOME ? 0 : p + 1), 0);
  }
}
