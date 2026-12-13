import type { IconKit } from '../game-icons.ts';

/** Schrabbelen: four wooden letter tiles, S L / O P. */
export default ({ fromRows }: IconKit) =>
  fromRows([
    'yyyyyyY..yyyyyyY',
    'yydddyY..ydyyyyY',
    'ydyyyyY..ydyyyyY',
    'yyddyyY..ydyyyyY',
    'yyyydyY..ydyyyyY',
    'ydddyyY..yddddyY',
    'YYYYYYY..YYYYYYY',
    '................',
    '................',
    'yyyyyyY..yyyyyyY',
    'yyddyyY..ydddyyY',
    'ydyydyY..ydyydyY',
    'ydyydyY..ydddyyY',
    'ydyydyY..ydyyyyY',
    'yyddyyY..ydyyyyY',
    'YYYYYYY..YYYYYYY',
  ]);
