/** Buddelfunk: two crews of moles dig for treasure – one word and a number over the radio is all the help they get. */
import type { Team } from '../protocol.ts';

/** The field: 6 × 4 hills on a big screen, 3 × 8 on an upright phone. */
export const HILLS = 24;
export const COLS = 6;
/** treasures of the crew that starts, and of the other one */
export const FIRST_TREASURES = 8;
export const SECOND_TREASURES = 7;
/** the longest word on a hill, and the longest clue */
export const WORD_MAX = 14;
export const CLUE_MAX = 20;

/** Points: a treasure, a crew's treasures all found, waking the badger. */
export const POINTS = { treasure: 1, clear: 3, badger: -3 };

export interface BuddelSettings {
  rounds: number;
  clueTime: number;
  digTime: number;
  sets: string[];
}

export interface BuddelWord {
  word: string;
  /** what the word has to do with – the bots' clues */
  tags: string[];
  key: string;
}

/** What is under a hill: a crew's treasure (its team id), a stone, or the badger. */
export type Under = number | 'stone' | 'badger';

export type TeamScore = Team & { score: number };

export interface Hill {
  word: string;
  /** null: not dug up yet */
  under: Under | null;
}

export interface Clue {
  word: string;
  n: number;
}

/** A turn that is over (or running): the clue and what was dug up. */
export interface Turn {
  team: number;
  /** null: the navigator sent nothing in time */
  clue: Clue | null;
  dug: { word: string; under: Under }[];
}

/** Why a round ended: a crew has all its treasures, the badger woke up, or a crew left. */
export type EndReason = 'clear' | 'badger' | 'left';

export interface RoundResult {
  reason: EndReason;
  /** the crew that found everything / woke the badger */
  team: number;
  /** team id → points of this round */
  points: Record<number, number>;
}

export interface Field {
  key: string;
  round: number;
  rounds: number;
  phase: 'clue' | 'dig' | 'over';
  /** whose turn it is (team id) */
  team: number;
  /** team id → who sees the treasure map this round */
  navigators: Record<number, string>;
  teams: TeamScore[];
  /** team id → treasures still in the ground */
  left: Record<number, number>;
  hills: Hill[];
  /** pid → the hill this digger points at */
  marks: Record<string, number>;
  /** this round's turns, the running one last */
  turns: Turn[];
  /** hills this crew may still dig up in this turn */
  digs: number;
  endsAt: number;
  result: RoundResult | null;
}

interface Intro {
  screen: 'intro';
  key: string;
  rounds: number;
  teams: TeamScore[];
}

export type BuddelHostView = (Intro & { endsAt: number }) | (Field & { screen: 'field' });

export type BuddelPlayerView =
  | (Intro & { myTeam: number | null })
  | (Field & {
      screen: 'field';
      myTeam: number | null;
      /** the treasure map, hill by hill: only for the navigators */
      map: Under[] | null;
    });

/** Why a clue was turned down. */
export type ClueError = 'empty' | 'oneWord' | 'onField' | 'number';

export type BuddelTypes = {
  host: BuddelHostView;
  player: BuddelPlayerView;
  hostEvent:
    | { e: 'clue' }
    | { e: 'dig'; i: number; pid: string; what: 'own' | 'other' | 'stone' | 'badger' }
    | { e: 'pass' };
  playerEvent: { e: 'error'; error: ClueError } | { e: 'dig'; good: boolean };
  playerMsg:
    | { a: 'clue'; word: string; n: number }
    | { a: 'mark'; i: number | null }
    | { a: 'dig'; i: number }
    | { a: 'pass' };
};
