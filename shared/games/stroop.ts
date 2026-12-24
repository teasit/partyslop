/** Blaumacher: a word for a colour, printed in another colour, on a third one – which one counts? (the Stroop effect) */
import type { Standing } from './common.ts';

export type ColorId = 'red' | 'blue' | 'green' | 'yellow' | 'purple' | 'white' | 'black';

/** How the colours look, on signs and buttons. */
export const HEX: Record<ColorId, string> = {
  red: '#f0283c',
  blue: '#2468ff',
  green: '#23b23a',
  yellow: '#ffd91a',
  purple: '#a43df0',
  white: '#ffffff',
  black: '#17131f',
};

/** The colours of a game; `clear` can be told apart with a colour vision deficiency, too. */
export const PALETTES = {
  four: ['red', 'blue', 'green', 'yellow'],
  six: ['red', 'blue', 'green', 'yellow', 'purple', 'white'],
  clear: ['blue', 'yellow', 'white', 'black'],
} as const satisfies Record<string, readonly ColorId[]>;
export type PaletteId = keyof typeof PALETTES;

/** What is asked: the colour of the letters, the colour the word says, or the colour behind it. */
export type Ask = 'ink' | 'word' | 'paper';

/** 1: letters on a dark sign. 2: a coloured sign, coloured buttons. 3: another question every time, the buttons move. */
export const STAGES = 3;

/** Points of a right answer: always `right`, up to `speed` more the faster it is, `streak` for each right one before it in a row. */
export const POINTS = { right: 100, speed: 100, streak: 10, streakMax: 50 };

export interface StroopSettings {
  signs: number;
  answerTime: number;
  colors: PaletteId;
}

export interface Sign {
  word: ColorId;
  ink: ColorId;
  /** null: a plain dark sign (stage 1) */
  paper: ColorId | null;
}

/** An answer button: it stands for the colour it says – `ink` is only there to confuse (null: plain). */
export interface Key {
  color: ColorId;
  ink: ColorId | null;
}

/** A player during a sign. */
export interface Row {
  pid: string;
  score: number;
  done: boolean;
  /** once the sign is over (null: no answer) */
  right: boolean | null;
  /** how long the answer took, and its points – once the sign is over */
  ms: number | null;
  points: number;
}

interface Intro {
  screen: 'intro';
  key: string;
  signs: number;
}

/** A new stage: its rule, with an example. */
interface Stage {
  screen: 'stage';
  key: string;
  stage: number;
  ask: Ask;
  example: Sign;
  keys: Key[];
  endsAt: number;
}

interface Head {
  key: string;
  stage: number;
  /** the sign's number in this stage, and how many there are */
  n: number;
  total: number;
  ask: Ask;
  rows: Row[];
}

/** "Get ready": the question is there, the sign is not. */
interface Ready extends Head {
  screen: 'ready';
  /** how many buttons there will be */
  buttons: number;
}

interface Show extends Head {
  screen: 'sign';
  sign: Sign;
  keys: Key[];
  endsAt: number;
  /** the right colour once the sign is over */
  answer: ColorId | null;
  /** who was right first (once the sign is over) */
  fastest: string | null;
}

export type StroopHostView =
  | (Intro & { endsAt: number })
  | Stage
  | Ready
  | Show
  | { screen: 'scores'; key: string; standings: Standing[]; last: boolean };

export type StroopPlayerView =
  | Intro
  | Stage
  | Ready
  | (Show & {
      /** the running number of the sign, sent back with the answer */
      no: number;
      mine: ColorId | null;
      /** right answers in a row, this one included */
      streak: number;
    })
  | ({ screen: 'scores'; key: string; players: number } & Partial<Standing>);

export type StroopTypes = {
  host: StroopHostView;
  player: StroopPlayerView;
  hostEvent: { e: 'picked'; pid: string };
  playerMsg: { a: 'pick'; no: number; color: ColorId };
};
