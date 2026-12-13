/**
 * Schrabbelen – a word tile game: the board, the letter sets, placing rules and scoring (used by
 * server, TV, phones and bots) and the contract of the game.
 *
 * Words are not checked against a dictionary: the other players vote (and, if the host allows it,
 * an AI checks the words somebody doubts).
 */

export const SIZE = 15;
export const CENTER = 7;
/** tiles on a rack */
export const RACK = 7;
/** using all seven tiles in one play */
export const BINGO = 50;

/** '.' plain, 'l' double letter, 'L' triple letter, 'w' double word, 'W' triple word, '*' start (double word). */
export type Premium = '.' | 'l' | 'L' | 'w' | 'W' | '*';

/**
 * The premium squares of one eighth of the board (row ≤ col ≤ 7), mirrored to the rest: a diamond
 * of double words, triple words off the corners.
 */
const EIGHTH: [number, number, Premium][] = [
  [0, 3, 'W'],
  [0, 7, 'l'],
  [1, 1, 'l'],
  [1, 5, 'L'],
  [2, 2, 'w'],
  [2, 5, 'l'],
  [3, 7, 'w'],
  [4, 4, 'w'],
  [6, 6, 'l'],
  [7, 7, '*'],
];

/** The premium of every square, index = y * SIZE + x. */
export const PREMIUM: Premium[] = (() => {
  const out: Premium[] = Array(SIZE * SIZE).fill('.');
  const last = SIZE - 1;
  for (const [r, c, p] of EIGHTH)
    for (const [a, b] of [
      [r, c],
      [c, r],
    ])
      for (const y of [a, last - a]) for (const x of [b, last - b]) out[y * SIZE + x] = p;
  return out;
})();

export const idx = (x: number, y: number) => y * SIZE + x;
export const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < SIZE && y < SIZE;

// ------------------------------------------------------------------ letter sets

/** letter, count, points */
type Dist = [string, number, number][];

export interface LetterSet {
  blanks: number;
  tiles: Dist;
}

/** "A:9:1, B:2:3" → tiles */
const dist = (s: string): Dist =>
  s.split(',').map((x) => {
    const [l, n, v] = x.trim().split(':');
    return [l, Number(n), Number(v)];
  });

/**
 * Tile distributions of the standard edition of each language, from
 * https://en.wikipedia.org/wiki/Scrabble_letter_distributions (December 2026).
 */
export const LETTER_SETS: Record<string, LetterSet> = {
  de: {
    blanks: 2,
    tiles: dist(
      'E:15:1, N:9:1, S:7:1, I:6:1, R:6:1, T:6:1, U:6:1, A:5:1, D:4:1, H:4:2, G:3:2, L:3:2, O:3:2, M:4:3, B:2:3, W:1:3, Z:1:3, C:2:4, F:2:4, K:2:4, P:1:4, Ä:1:6, J:1:6, Ü:1:6, V:1:6, Ö:1:8, X:1:8, Q:1:10, Y:1:10',
    ),
  },
  en: {
    blanks: 2,
    tiles: dist(
      'E:12:1, A:9:1, I:9:1, O:8:1, N:6:1, R:6:1, T:6:1, L:4:1, S:4:1, U:4:1, D:4:2, G:3:2, B:2:3, C:2:3, M:2:3, P:2:3, F:2:4, H:2:4, V:2:4, W:2:4, Y:2:4, K:1:5, J:1:8, X:1:8, Q:1:10, Z:1:10',
    ),
  },
  fr: {
    blanks: 2,
    tiles: dist(
      'E:15:1, A:9:1, I:8:1, N:6:1, O:6:1, R:6:1, S:6:1, T:6:1, U:6:1, L:5:1, D:3:2, M:3:2, G:2:2, B:2:3, C:2:3, P:2:3, F:2:4, H:2:4, V:2:4, J:1:8, Q:1:8, K:1:10, W:1:10, X:1:10, Y:1:10, Z:1:10',
    ),
  },
  es: {
    blanks: 2,
    tiles: dist(
      'A:12:1, E:12:1, O:9:1, I:6:1, S:6:1, N:5:1, R:5:1, U:5:1, L:4:1, T:4:1, D:5:2, G:2:2, C:4:3, B:2:3, M:2:3, P:2:3, H:2:4, F:1:4, V:1:4, Y:1:4, CH:1:5, Q:1:5, J:1:8, LL:1:8, Ñ:1:8, RR:1:8, X:1:8, Z:1:10',
    ),
  },
  it: {
    blanks: 2,
    tiles: dist(
      'O:15:1, A:14:1, I:12:1, E:11:1, C:6:2, R:6:2, S:6:2, T:6:2, L:5:3, M:5:3, N:5:3, U:5:3, B:3:5, D:3:5, F:3:5, P:3:5, V:3:5, G:2:8, H:2:8, Z:2:8, Q:1:10',
    ),
  },
  nl: {
    blanks: 2,
    tiles: dist(
      'E:18:1, N:10:1, A:6:1, O:6:1, I:4:1, D:5:2, R:5:2, S:5:2, T:5:2, G:3:3, K:3:3, L:3:3, M:3:3, B:2:3, P:2:3, U:3:4, F:2:4, H:2:4, J:2:4, V:2:4, Z:2:4, C:2:5, W:2:5, X:1:8, Y:1:8, Q:1:10',
    ),
  },
  pt: {
    blanks: 3,
    tiles: dist(
      'A:14:1, E:11:1, I:10:1, O:10:1, S:8:1, U:7:1, M:6:1, R:6:1, T:5:1, D:5:2, L:5:2, C:4:2, P:4:2, N:4:3, B:3:3, Ç:2:3, F:2:4, G:2:4, H:2:4, V:2:4, J:2:5, Q:1:6, X:1:8, Z:1:8',
    ),
  },
  pl: {
    blanks: 2,
    tiles: dist(
      'A:9:1, I:8:1, E:7:1, O:6:1, N:5:1, Z:5:1, R:4:1, S:4:1, W:4:1, Y:4:2, C:3:2, D:3:2, K:3:2, L:3:2, M:3:2, P:3:2, T:3:2, B:2:3, G:2:3, H:2:3, J:2:3, Ł:2:3, U:2:3, Ą:1:5, Ę:1:5, F:1:5, Ó:1:5, Ś:1:5, Ż:1:5, Ć:1:6, Ń:1:7, Ź:1:9',
    ),
  },
  sv: {
    blanks: 2,
    tiles: dist(
      'A:8:1, R:8:1, S:8:1, T:8:1, E:7:1, N:6:1, D:5:1, I:5:1, L:5:1, O:5:2, G:3:2, K:3:2, M:3:2, H:2:2, F:2:3, V:2:3, Ä:2:3, U:3:4, B:2:4, P:2:4, Å:2:4, Ö:2:4, J:1:7, Y:1:7, C:1:8, X:1:8, Z:1:10',
    ),
  },
  da: {
    blanks: 2,
    tiles: dist(
      'E:9:1, A:7:1, N:6:1, R:6:1, D:5:2, L:5:2, O:5:2, S:5:2, T:5:2, B:4:3, I:4:3, K:4:3, F:3:3, G:3:3, M:3:3, U:3:3, V:3:3, H:2:4, J:2:4, P:2:4, Y:2:4, Æ:2:4, Ø:2:4, Å:2:4, C:2:8, W:1:8, X:1:8, Z:1:8',
    ),
  },
  no: {
    blanks: 2,
    tiles: dist(
      'E:9:1, A:7:1, N:6:1, R:6:1, S:6:1, T:6:1, D:5:1, I:5:1, L:5:1, F:4:2, G:4:2, K:4:2, O:4:2, M:3:2, H:3:3, B:3:4, U:3:4, V:3:4, J:2:4, P:2:4, Å:2:4, Ø:2:5, Y:1:6, Æ:1:6, W:1:8, C:1:10',
    ),
  },
  fi: {
    blanks: 2,
    tiles: dist(
      'A:10:1, I:10:1, N:9:1, T:9:1, E:8:1, S:7:1, K:5:2, L:5:2, O:5:2, Ä:5:2, U:4:3, M:3:3, H:2:4, J:2:4, P:2:4, R:2:4, V:2:4, Y:2:4, D:1:7, Ö:1:7, B:1:8, F:1:8, G:1:8, W:1:8, C:1:10',
    ),
  },
  cs: {
    blanks: 2,
    tiles: dist(
      'O:6:1, A:5:1, E:5:1, N:5:1, I:4:1, S:4:1, T:4:1, V:4:1, D:3:1, K:3:1, L:3:1, P:3:1, R:3:1, C:3:2, H:3:2, Í:3:2, M:3:2, U:3:2, Á:2:2, J:2:2, Y:2:2, Z:2:2, B:2:3, É:2:3, Ě:2:3, Ř:2:4, Š:2:4, Ý:2:4, Č:1:4, Ů:1:4, Ž:1:4, F:1:5, G:1:5, Ú:1:5, Ň:1:6, Ó:1:7, Ť:1:7, Ď:1:8, X:1:10',
    ),
  },
  tr: {
    blanks: 2,
    tiles: dist(
      'A:12:1, E:8:1, İ:7:1, K:7:1, L:7:1, R:6:1, N:5:1, T:5:1, I:4:2, M:4:2, O:3:2, S:3:2, U:3:2, B:2:3, D:2:3, Ü:2:3, Y:2:3, C:2:4, Ç:2:4, Ş:2:4, Z:2:4, G:1:5, H:1:5, P:1:5, F:1:7, Ö:1:7, V:1:7, Ğ:1:8, J:1:10',
    ),
  },
};

/** The country whose flag stands for a letter set's language (shared/ui-icons.ts: flag-<country>). */
export const LANG_FLAG: Record<string, string> = {
  de: 'de',
  en: 'gb',
  fr: 'fr',
  es: 'es',
  it: 'it',
  nl: 'nl',
  pt: 'pt',
  pl: 'pl',
  sv: 'se',
  da: 'dk',
  no: 'no',
  fi: 'fi',
  cs: 'cz',
  tr: 'tr',
};

/** The letter sets in the order of the lobby setting. */
export const LANGS = Object.keys(LETTER_SETS);

/** Number of tiles in a set (blanks included). */
export const setSize = (code: string) => {
  const s = LETTER_SETS[code];
  return s.blanks + s.tiles.reduce((a, [, n]) => a + n, 0);
};

/** The letters a blank may stand for. */
export const letters = (code: string) => LETTER_SETS[code].tiles.map(([l]) => l);

/** Points of a letter in a set (0 if not in it). */
export const points = (code: string, l: string) =>
  LETTER_SETS[code].tiles.find(([x]) => x === l)?.[2] ?? 0;

// ------------------------------------------------------------------ tiles and placing

/** A tile on a rack. `l` is '' for a blank. */
export interface Tile {
  id: number;
  l: string;
  v: number;
}

/** A tile on the board. */
export interface Cell {
  l: string;
  v: number;
  /** a blank (worth 0, `l` is what it stands for) */
  b?: true;
  /** who laid it */
  pid: string;
}

/** One tile put down in a play. `l` is the letter (a blank's chosen letter). */
export interface Placed {
  x: number;
  y: number;
  l: string;
  v: number;
  b?: true;
}

export interface Word {
  w: string;
  /** the squares, index = y * SIZE + x */
  at: number[];
  score: number;
}

export type PlaceError = 'empty' | 'occupied' | 'line' | 'gap' | 'center' | 'detached' | 'short';

export type Analysis =
  | { ok: true; words: Word[]; score: number; bingo: boolean }
  | { ok: false; error: PlaceError };

/**
 * Checks where a play's tiles go and which words they form (main word + cross words), with their
 * scores: letter premiums and word premiums count only for the new tiles, a bingo adds BINGO.
 */
export function analyze(board: (Cell | null)[], placed: Placed[]): Analysis {
  if (!placed.length) return { ok: false, error: 'empty' };
  const at = new Map<number, Placed>();
  for (const p of placed) {
    if (!inside(p.x, p.y) || board[idx(p.x, p.y)] || at.has(idx(p.x, p.y)))
      return { ok: false, error: 'occupied' };
    at.set(idx(p.x, p.y), p);
  }
  const row = placed.every((p) => p.y === placed[0].y);
  const col = placed.every((p) => p.x === placed[0].x);
  if (!row && !col) return { ok: false, error: 'line' };
  const letter = (x: number, y: number) =>
    inside(x, y) ? (at.get(idx(x, y)) ?? board[idx(x, y)]) : null;
  // the main direction: along the line, or (one tile) wherever it makes a word
  let dx = row ? 1 : 0;
  let dy = row ? 0 : 1;
  if (placed.length === 1) {
    const p = placed[0];
    if (!letter(p.x - 1, p.y) && !letter(p.x + 1, p.y)) [dx, dy] = [0, 1];
  }
  // no holes between the first and the last new tile
  const sorted = [...placed].sort((a, b) => a.x + a.y - (b.x + b.y));
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  for (let x = first.x, y = first.y; x <= last.x && y <= last.y; x += dx, y += dy)
    if (!letter(x, y)) return { ok: false, error: 'gap' };

  const empty = board.every((c) => !c);
  if (empty && !at.has(idx(CENTER, CENTER))) return { ok: false, error: 'center' };

  /** the word through (x, y) along (dx, dy), null if it is a single letter */
  const wordAt = (x: number, y: number, dx: number, dy: number): Word | null => {
    while (letter(x - dx, y - dy)) {
      x -= dx;
      y -= dy;
    }
    let w = '';
    let sum = 0;
    let mult = 1;
    const cells: number[] = [];
    for (; letter(x, y); x += dx, y += dy) {
      const i = idx(x, y);
      const c = letter(x, y)!;
      w += c.l;
      cells.push(i);
      const fresh = at.get(i);
      if (!fresh) {
        sum += c.v;
        continue;
      }
      const pr = PREMIUM[i];
      sum += c.v * (pr === 'l' ? 2 : pr === 'L' ? 3 : 1);
      if (pr === 'w' || pr === '*') mult *= 2;
      else if (pr === 'W') mult *= 3;
    }
    if (cells.length < 2) return null;
    return { w, at: cells, score: sum * mult };
  };

  const words: Word[] = [];
  const main = wordAt(first.x, first.y, dx, dy);
  if (main) words.push(main);
  for (const p of placed) {
    const cross = wordAt(p.x, p.y, dy, dx);
    if (cross) words.push(cross);
  }
  if (!words.length) return { ok: false, error: empty ? 'short' : 'detached' };
  // after the first play, a word must use a tile that is already there
  if (!empty && !words.some((w) => w.at.some((i) => !at.has(i))))
    return { ok: false, error: 'detached' };
  const bingo = placed.length === RACK;
  const score = words.reduce((a, w) => a + w.score, 0) + (bingo ? BINGO : 0);
  return { ok: true, words, score, bingo };
}

/** Sum of the points on a rack (what is left at the end counts against you). */
export const rackValue = (rack: Tile[]) => rack.reduce((a, t) => a + t.v, 0);

// ------------------------------------------------------------------ contract

export interface SchrabbelenSettings {
  /** letter set (language code, see LETTER_SETS) */
  letters: string;
  /** rounds to play (0 = until the bag is empty and somebody is out; a select: '8') */
  rounds: string | number;
  /** seconds per turn */
  turnTime: number;
  /** seconds the others have to doubt the words of a play */
  reviewTime: number;
  /** the AI checks words that somebody doubts (only offered with an AI) */
  aiCheck?: boolean;
  /** … and the players may overrule the AI by vote: it only suggests */
  aiOverrule?: boolean;
}

/** One word of a play under review. */
export interface ReviewWord {
  w: string;
  at: number[];
  score: number;
  /** how many players doubt it */
  flags: number;
  /** what the AI said (null: not asked, or no answer) */
  ai: { valid: boolean; note: string } | null;
  /** after the decision: kept or thrown out */
  ok: boolean | null;
}

/**
 * A play the others are looking at:
 * - `doubt`: everybody (but the player) may flag words – nobody does → accepted
 * - `ai`: the AI is checking the doubted words
 * - `vote`: voting on the doubted words (the AI's verdict pre-selected, if it was asked)
 * - `result`: shown for a moment, then the play counts or the player tries again
 */
export interface Review {
  pid: string;
  stage: 'doubt' | 'ai' | 'vote' | 'result';
  tiles: Placed[];
  words: ReviewWord[];
  score: number;
  bingo: boolean;
  /** who may doubt / vote */
  voters: string[];
  /** who has sent their verdict */
  done: string[];
  endsAt: number;
  /** after `result`: accepted or not */
  accepted: boolean | null;
}

export type MoveKind = 'play' | 'swap' | 'pass' | 'timeout';

export interface LogEntry {
  n: number;
  pid: string;
  kind: MoveKind;
  /** words of a play (accepted) */
  words: string[];
  score: number;
  bingo?: boolean;
  /** tiles swapped */
  swapped?: number;
  /** rejected words before this play was accepted (or the turn ran out) */
  rejected?: string[];
}

export interface FinalRow {
  pid: string;
  /** points left on the rack (subtracted) */
  left: number;
  /** the one who went out gets everybody's leftovers */
  bonus: number;
  score: number;
}

/** What TV and phones both see of the table. */
export interface Table {
  board: (Cell | null)[];
  letters: string;
  order: string[];
  scores: Record<string, number>;
  /** tiles on each rack */
  racks: Record<string, number>;
  turn: string;
  /** the turn's clock (0 while the others review – then `turnLeft` is what is left) */
  turnEndsAt: number;
  turnLeft: number;
  round: number;
  rounds: number;
  bag: number;
  review: Review | null;
  /** the squares of the last accepted play (highlight) */
  last: number[];
  log: LogEntry[];
  ai: { check: boolean; overrule: boolean };
  /** the game is over: the final reckoning */
  final: FinalRow[] | null;
}

export interface Intro {
  key: string;
  endsAt: number;
  order: string[];
  letters: string;
  rounds: number;
  ai: { check: boolean; overrule: boolean };
}

export type SchrabbelenHostView =
  | ({ screen: 'intro' } & Intro)
  | ({ screen: 'play'; key: string } & Table);

export type SchrabbelenPlayerView =
  | ({ screen: 'intro' } & Intro)
  | ({
      screen: 'play';
      key: string;
      me: string;
      rack: Tile[];
      /** swapping needs RACK tiles in the bag */
      canSwap: boolean;
      /** my verdict in the current review stage was sent */
      voted: boolean;
    } & Table);

export type SchrabbelenEvent =
  | { e: 'played'; pid: string; score: number; bingo: boolean; words: string[] }
  | { e: 'review'; pid: string }
  | { e: 'doubt'; pid: string }
  | { e: 'rejected'; pid: string; words: string[]; by: 'vote' | 'ai' }
  | { e: 'swap'; pid: string; n: number }
  | { e: 'pass'; pid: string; timeout: boolean }
  | { e: 'turn'; pid: string }
  | { e: 'draft'; pid: string; tiles: { x: number; y: number; l: string }[] }
  | { e: 'over' };

export type SchrabbelenMsg =
  /** lay tiles (`l`: the letter a blank stands for) */
  | { a: 'play'; tiles: { id: number; x: number; y: number; l?: string }[] }
  | { a: 'swap'; ids: number[] }
  | { a: 'pass' }
  /** what the player is laying out right now (TV preview) */
  | { a: 'draft'; tiles: { x: number; y: number; l: string }[] }
  /** doubt stage: the words (indexes) I doubt – empty: all fine */
  | { a: 'doubt'; words: number[] }
  /** vote stage: the doubted words (indexes) I think are not real */
  | { a: 'vote'; invalid: number[] };

export type SchrabbelenTypes = {
  host: SchrabbelenHostView;
  player: SchrabbelenPlayerView;
  hostEvent: SchrabbelenEvent;
  playerEvent: SchrabbelenEvent | { e: 'error'; error: string };
  playerMsg: SchrabbelenMsg;
};
