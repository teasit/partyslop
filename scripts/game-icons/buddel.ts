import type { Grid, IconKit } from '../game-icons.ts';

/** Buddelfunk: a mole with a headset peeks out of its hill, radio waves next to the aerial. */
export default ({ fromRows }: IconKit): Grid =>
  fromRows([
    '................',
    '..........y.^...',
    '..........y..^..',
    '....yyyyyyy.^...',
    '...yMMMMMMy.....',
    '..yyMMMMMMyy....',
    '..yyMkMMkMyy....',
    '..yyMMMMMMyy....',
    '....MMppMM......',
    '....MwwwwMy.....',
    '...ssMMMMssy....',
    '..nnnnnnnnnnn...',
    '.nnnNnnnnnNnnn..',
    '.nNnnnnNnnnnnn..',
    'NNNNNNNNNNNNNNN.',
    '................',
  ]);
