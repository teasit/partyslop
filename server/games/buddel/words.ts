/** The words on the hills: content/<lang>/buddelfunk/ and the host's own files. */
import path from 'node:path';
import {
  builtinDir,
  contentKey,
  loadTextSets,
  parseLineFile,
  type LineFile,
} from '../../content.ts';
import { cleanText } from '../../text.ts';
import type { Config } from '../../config.ts';
import { CLUE_MAX, WORD_MAX, type BuddelWord } from '../../../shared/games/buddel.ts';

const DIR = 'buddelfunk';
export const contentDirs = (config: Config) => [builtinDir(DIR), customDir(config)];
export const customDir = (config: Config) => path.join(config.contentDir, DIR);

/** Word file: Wort | Stichwort, Stichwort … (the keywords are the bots' clues, optional) */
export function parseWordFile(
  text: string,
  fallbackTitle = 'Wörter',
): LineFile<BuddelWord> & { words: BuddelWord[] } {
  const r = parseLineFile(text, fallbackTitle, ([raw, tags = '']): BuddelWord | string | null => {
    const word = cleanText(raw, 60);
    if (!word) return null;
    if ([...word].length > WORD_MAX) return `höchstens ${WORD_MAX} Zeichen: ${word}`;
    return {
      word,
      tags: tags
        .split(',')
        .map((s) => cleanText(s, CLUE_MAX))
        .filter(Boolean),
      key: contentKey(word.toLowerCase()),
    };
  });
  return { ...r, words: r.items };
}

export const loadBuddelSets = (custom: string | null, lang?: string) =>
  loadTextSets(builtinDir(DIR, lang), custom, parseWordFile, { field: 'words', tag: DIR });
