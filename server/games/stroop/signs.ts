/** Blaumacher's rules without a network: drawing signs and buttons, the time, the points. */
import {
  POINTS,
  type Ask,
  type ColorId,
  type Key,
  type Sign,
} from '../../../shared/games/stroop.ts';
import { shuffle } from '../../util.ts';

const ASKS: Ask[] = ['ink', 'word', 'paper'];
/** how often word and letters agree while only the letters count: "never what it says" is no trick */
const HONEST = 1 / 6;

/** The right answer. */
export const answerOf = (sign: Sign, ask: Ask): ColorId => sign[ask] ?? sign.ink;

/** The questions of a stage: always the letters, in stage 3 all three equally often. */
export function drawAsks(stage: number, n: number): Ask[] {
  if (stage < 3) return Array<Ask>(n).fill('ink');
  return shuffle(Array.from({ length: n }, (_, i) => ASKS[i % ASKS.length]));
}

/** A sign for a stage, another one than `last`. */
export function drawSign(stage: number, colors: readonly ColorId[], last?: Sign | null): Sign {
  const [a, b, c] = shuffle([...colors]);
  // stage 3 asks for any of the three, so they all differ
  const word = stage < 3 && Math.random() < HONEST ? a : b;
  const sign: Sign = { word, ink: a, paper: stage > 1 ? c : null };
  return last && last.word === sign.word && last.ink === sign.ink
    ? drawSign(stage, colors, last)
    : sign;
}

/** The buttons of a stage: plain, then in wrong colours, then in another order every time, too. */
export function drawKeys(stage: number, colors: readonly ColorId[]): Key[] {
  if (stage === 1) return colors.map((color) => ({ color, ink: null }));
  // every button borrows the colour of the next one in a random circle: never its own
  const circle = shuffle([...colors]);
  const ink = new Map(circle.map((c, i) => [c, circle[(i + 1) % circle.length]]));
  const keys = colors.map((color) => ({ color, ink: ink.get(color)! }));
  return stage === 3 ? shuffle(keys) : keys;
}

/** The time for sign `i` of `n` (ms): the last one of a stage has only 60 % of the first one's. */
export function limitOf(seconds: number, i: number, n: number): number {
  return Math.round(seconds * 1000 * (1 - 0.4 * (n > 1 ? i / (n - 1) : 0)));
}

/** The points of a right answer after `ms` of `limit`; `streak`: right ones in a row with this one. */
export function pointsOf(ms: number, limit: number, streak: number): number {
  const left = Math.min(1, Math.max(0, 1 - ms / limit));
  return (
    POINTS.right +
    Math.round((left * POINTS.speed) / 10) * 10 +
    Math.min(POINTS.streakMax, Math.max(0, streak - 1) * POINTS.streak)
  );
}

/** Fell for it: the answer was wrong, but it is on the sign. */
export const fellFor = (sign: Sign, ask: Ask, color: ColorId): boolean =>
  color !== answerOf(sign, ask) && ASKS.some((x) => sign[x] === color);
