/**
 * The bot of this game (server/botbrain.ts: demo mode, lobby bots, scripts/bots.ts).
 * The words of the built-in sets carry keywords: a bot navigator radios one that fits its own
 * treasures (and neither the badger nor the others' treasures, if it can), a bot digger digs up
 * the hills whose keywords fit the clue.
 */
import type { BotKit, GameBot } from '../../types.ts';
import type { BuddelPlayerView, Under } from '../../../shared/games/buddel.ts';
import { norm } from '../../text.ts';
import { checkClue } from './field.ts';
import { loadBuddelSets } from './words.ts';

type FieldView = Extract<BuddelPlayerView, { screen: 'field' }>;

let known: Map<string, string[]> | null = null;
/** The keywords of a word (read once, when the first bot plays). */
function tagsOf(word: string): string[] {
  known ??= new Map(
    loadBuddelSets(null).flatMap((s) => s.words.map((w) => [w.word, w.tags] as const)),
  );
  return known.get(word) ?? [];
}

/** The best keyword for this crew: many own treasures, no badger, few hills of others. */
export function botClue(
  hills: { word: string; under: Under | null }[],
  map: Under[],
  team: number,
): { word: string; n: number } | null {
  const open = hills.flatMap((h, i) => (h.under === null ? [{ word: h.word, under: map[i] }] : []));
  const left = open.filter((h) => h.under === team).length;
  let best: { word: string; n: number; value: number } | null = null;
  for (const tag of new Set(open.filter((h) => h.under === team).flatMap((h) => tagsOf(h.word)))) {
    const hit = open.filter((h) => tagsOf(h.word).includes(tag));
    const n = hit.filter((h) => h.under === team).length;
    const wrong = hit.length - n;
    const value = n - wrong * 1.5 - (hit.some((h) => h.under === 'badger') ? 10 : 0);
    const words = open.map((h) => h.word);
    if ((!best || value > best.value) && checkClue(tag, n, words, left).ok)
      best = { word: tag, n, value };
  }
  return best && { word: best.word, n: best.n };
}

export function buddelBot(kit: BotKit): GameBot {
  /** What the bot digs next: a hill that fits the clue, else what a crew mate points at, else any. */
  const target = (d: FieldView, clue: string): number | null => {
    const open = d.hills.flatMap((h, i) => (h.under === null ? [i] : []));
    const fits = open.filter((i) => tagsOf(d.hills[i].word).some((x) => norm(x) === norm(clue)));
    if (fits.length) return fits[0];
    const dug = d.turns[d.turns.length - 1].dug.length;
    if (dug) return null;
    const mates = Object.values(d.marks).filter((i) => open.includes(i));
    return kit.pick(mates.length ? mates : open);
  };
  return {
    view(d: BuddelPlayerView) {
      if (d.screen !== 'field' || d.team !== d.myTeam) return;
      const turn = d.turns[d.turns.length - 1];
      const key = `${d.key}:${d.turns.length}`;
      if (d.phase === 'clue' && d.map) {
        const clue = botClue(d.hills, d.map, d.team) ?? { word: kit.pick(['Hm', 'Tja']), n: 1 };
        kit.once(`c${key}`, () => kit.send({ a: 'clue', ...clue }), 3000, 7000);
      }
      if (d.phase !== 'dig' || d.map || !turn.clue) return;
      const clue = turn.clue;
      // one step per hill: point at it, then dig (the others see where, and may be faster)
      if (!kit.fresh(`d${key}:${turn.dug.length}`)) return;
      const i = turn.dug.length < clue.n ? target(d, clue.word) : null;
      if (i === null) return kit.later(() => kit.send({ a: 'pass' }), 2500, 5000);
      kit.later(
        () => {
          kit.send({ a: 'mark', i });
          kit.later(() => kit.send({ a: 'dig', i }), 1500, 3000);
        },
        2000,
        5000,
      );
    },
  };
}
