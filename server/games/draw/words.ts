/**
 * Kritzeln's word lists (content/<lang>/kritzeln, plus the custom folder) – read by the game and
 * by its bot, which guesses from them (bot.ts).
 */
import {
  builtinDir,
  loadTextSets,
  parseLineFile,
  contentKey,
  type LineFile,
} from '../../content.ts';

export interface Word {
  word: string;
  /** other accepted answers */
  alt: string[];
  key: string;
}
export type WordFile = LineFile<Word> & { words: Word[] };

const BUILTIN_DIR = builtinDir('kritzeln');

/** How close a guess has to be to count (sameAnswer) – the game and its bot use the same. */
export const ANSWER_MATCH = 0.88;

/** Word list: one word per line, optional alternatives after "|" (comma separated). */
export function parseWordFile(text: string, fallbackTitle = 'Wörter'): WordFile {
  const r = parseLineFile(text, fallbackTitle, (parts): Word | string | null => {
    const [word, alt = ''] = parts;
    if (!word) return null;
    if ([...word].length > 30) return 'Wort zu lang (max. 30 Zeichen)';
    return {
      word,
      alt: alt
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      key: contentKey(word.toLowerCase()),
    };
  });
  return { ...r, words: r.items };
}

export const loadWordSets = (customDir: string | null, lang?: string) =>
  loadTextSets(builtinDir('kritzeln', lang), customDir, parseWordFile, {
    field: 'words',
    tag: 'kritzeln',
  });

/** Built-in plus custom folder, as the game reads them (contentDirs). */
export const wordDirs = (customDir: string | null | undefined) => [BUILTIN_DIR, customDir];
