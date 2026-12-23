/** The rules of Buddelfunk without a network: what lies where, what a clue may be. */
import {
  CLUE_MAX,
  FIRST_TREASURES,
  HILLS,
  SECOND_TREASURES,
  type ClueError,
  type Under,
} from '../../../shared/games/buddel.ts';
import { shuffle } from '../../util.ts';
import { cleanText, norm } from '../../text.ts';

/** A treasure map: 8 treasures of the crew that starts, 7 of the other, one badger, else stones. */
export function drawMap(first: number, second: number): Under[] {
  const map: Under[] = [
    ...Array<Under>(FIRST_TREASURES).fill(first),
    ...Array<Under>(SECOND_TREASURES).fill(second),
    'badger',
  ];
  while (map.length < HILLS) map.push('stone');
  return shuffle(map);
}

/**
 * Checks a clue: one word (a hyphen is fine) that isn't on an open hill, is no part of one and
 * contains none ("Apfel" / "Apfelbaum"); `n` from 1 to the treasures the crew still looks for.
 */
export function checkClue(
  word: unknown,
  n: unknown,
  open: string[],
  left: number,
): { ok: true; word: string; n: number } | { ok: false; error: ClueError } {
  // one character more than allowed, so a clue that is too long is refused, not cut
  const text = typeof word === 'string' ? cleanText(word, CLUE_MAX + 1) : '';
  const bare = (s: string) => norm(s).replace(/ /g, '');
  const clue = bare(text);
  if (!clue) return { ok: false, error: 'empty' };
  if (/\s/.test(text) || [...text].length > CLUE_MAX) return { ok: false, error: 'oneWord' };
  for (const w of open.map(bare)) {
    if (w === clue) return { ok: false, error: 'onField' };
    // very short words are in everything ("Ei" in "Reise")
    if ((w.length >= 3 && clue.includes(w)) || (clue.length >= 3 && w.includes(clue)))
      return { ok: false, error: 'onField' };
  }
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > left)
    return { ok: false, error: 'number' };
  return { ok: true, word: text, n };
}
