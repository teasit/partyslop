/**
 * Rauswurf! – the classic cross-and-circle race game (the Ludo family): the board geometry (used
 * by server, TV, phones and bots) and the contract of the game. Up to four players share a board;
 * with five to eight players two boards are played in parallel.
 */

/** Seats on a board: 0 = red (left), 1 = blue (top), 2 = green (right), 3 = yellow (bottom). */
export type Seat = 0 | 1 | 2 | 3;
export const SEATS: Seat[] = [0, 1, 2, 3];

/** Pieces per player. */
export const PIECES = 4;
/** Fields of the shared track. */
export const TRACK = 40;
/** Track fields between the start fields of two neighbouring seats. */
export const SEAT_GAP = TRACK / 4;
/** The board is SIZE × SIZE grid cells. */
export const SIZE = 11;

/**
 * Position of a piece, relative to its owner:
 *   HOME (-1)        in the house (the corner), waiting for a six
 *   0 … 39           steps on the track, 0 = the own start field
 *   40 … 43          the own goal fields (43 = the innermost)
 */
export const HOME = -1;
export const GOAL = TRACK;
export const LAST = TRACK + PIECES - 1;

export const inGoal = (pos: number) => pos >= GOAL;
export const onTrack = (pos: number) => pos >= 0 && pos < GOAL;

/** The absolute track field (0…39) of a relative position of `seat`. */
export const absField = (seat: number, pos: number) => (pos + seat * SEAT_GAP) % TRACK;

type XY = [number, number];
/** Rotates a grid cell by 90° clockwise around the centre: seat 0 → 1 → 2 → 3. */
const rot = ([x, y]: XY, times: number): XY => {
  let p: XY = [x, y];
  for (let i = 0; i < times; i++) p = [SIZE - 1 - p[1], p[0]];
  return p;
};

/** The ten track fields from seat 0's start field to the field before seat 1's start. */
const QUARTER: XY[] = [
  [0, 4],
  [1, 4],
  [2, 4],
  [3, 4],
  [4, 4],
  [4, 3],
  [4, 2],
  [4, 1],
  [4, 0],
  [5, 0],
];

/** Grid cells of the 40 track fields, clockwise from seat 0's start field. */
export const TRACK_XY: XY[] = SEATS.flatMap((s) => QUARTER.map((c) => rot(c, s)));
/** Grid cells of every seat's goal fields (outermost first). */
export const GOAL_XY: XY[][] = SEATS.map((s) =>
  [
    [1, 5],
    [2, 5],
    [3, 5],
    [4, 5],
  ].map((c) => rot(c as XY, s)),
);
/** Grid cells of every seat's house (the corner before its start field). */
export const HOUSE_XY: XY[][] = SEATS.map((s) =>
  [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ].map((c) => rot(c as XY, s)),
);

/** The grid cell of piece `piece` of `seat` at `pos`. */
export function cellOf(seat: number, piece: number, pos: number): XY {
  if (pos === HOME) return HOUSE_XY[seat][piece];
  if (inGoal(pos)) return GOAL_XY[seat][pos - GOAL];
  return TRACK_XY[absField(seat, pos)];
}

/** The seats used with n players on one board (2 sit opposite each other). */
export function seatsFor(n: number): Seat[] {
  if (n <= 2) return [0, 2];
  if (n === 3) return [0, 1, 2];
  return [0, 1, 2, 3];
}

/** Players per board: up to four on one board, five to eight on two (as even as possible). */
export const MAX_PER_BOARD = 4;
export const MAX_BOARDS = 2;
export function tableSizes(n: number): number[] {
  if (n <= MAX_PER_BOARD) return [n];
  return [Math.ceil(n / 2), Math.floor(n / 2)];
}

// ------------------------------------------------------------------ contract

export interface LudoSettings {
  /** seconds to roll or to choose a piece (then the server does it) */
  turnTime: number;
  /** a capture must be made when one is possible */
  mustCapture: boolean;
  /** a board ends when the first player is home ('first') or when all places are decided ('all') */
  until: 'first' | 'all';
}

/** One move of a piece. `to` is the relative target position. */
export interface LudoMove {
  piece: number;
  from: number;
  to: number;
  /** the piece it throws out */
  captures: { seat: Seat; piece: number } | null;
}

/** One board as everybody sees it. */
export interface LudoBoard {
  id: number;
  /** pid per seat, null where nobody sits */
  seats: (string | null)[];
  /** per seat the positions of its four pieces ([] for an empty seat) */
  pieces: number[][];
  turn: Seat;
  /** the last roll of the player to move (null before the first roll of the turn) */
  die: number | null;
  /** counts every roll on this board – the TV rolls its die when it changes */
  rolls: number;
  /** what the player to move does now */
  phase: 'roll' | 'move' | 'wait';
  /** with no piece on the track: rolls left to get a six */
  tries: number;
  endsAt: number;
  last: {
    seat: Seat;
    piece: number;
    from: number;
    to: number;
    captured: { seat: Seat; piece: number; at: number } | null;
  } | null;
  /** pids that brought all pieces home, in that order */
  places: string[];
  over: boolean;
}

/** What the player to move may do. */
export type LudoAct =
  { kind: 'roll'; tries: number } | { kind: 'move'; die: number; moves: LudoMove[] };

export type LudoEvent =
  | { e: 'roll'; board: number; pid: string; value: number }
  | { e: 'move'; board: number; pid: string; out: boolean; goal: boolean }
  | { e: 'capture'; board: number; pid: string; victim: string }
  | { e: 'pass'; board: number; pid: string }
  | { e: 'home'; board: number; pid: string; place: number }
  | { e: 'over'; board: number };

export type LudoHostView =
  | {
      screen: 'intro';
      key: string;
      endsAt: number;
      tables: (string | null)[][];
      mustCapture: boolean;
      until: LudoSettings['until'];
    }
  | { screen: 'play'; key: string; boards: LudoBoard[]; done: boolean };

export type LudoPlayerView =
  | { screen: 'intro'; key: string; seat: Seat; board: number; boards: number; mates: string[] }
  | { screen: 'play'; key: string; board: LudoBoard; me: Seat; act: LudoAct | null };

export type LudoMsg = { a: 'roll' } | { a: 'move'; piece: number };

export type LudoTypes = {
  host: LudoHostView;
  player: LudoPlayerView;
  hostEvent: LudoEvent;
  playerEvent: LudoEvent | { e: 'error'; error: string };
  playerMsg: LudoMsg;
};

/**
 * A sensible move when the player doesn't choose (time up, offline) and for bots: throw a piece
 * out, then reach the goal, then come out of the house, otherwise move the piece furthest ahead.
 */
export function pickMove(moves: LudoMove[]): LudoMove | null {
  if (!moves.length) return null;
  const score = (m: LudoMove) =>
    (m.captures ? 1000 : 0) +
    (inGoal(m.to) && !inGoal(m.from) ? 500 : 0) +
    (m.from === HOME ? 300 : 0) +
    m.from;
  return moves.reduce((a, b) => (score(b) > score(a) ? b : a));
}
