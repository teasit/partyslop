import type { Grid, IconKit } from '../game-icons.ts';

/** Epochenschlacht: a stone tower with a blue banner, a sword crossing a club in front. */
export default ({ fromRows }: IconKit): Grid =>
  fromRows([
    '.....kbbbk......',
    '.....kbBBk......',
    '.....k..........',
    '...kkkkkkkk.....',
    '...kmkmkmkk.....',
    '...kmmmmmmk.....',
    '...kmMmmmMk..w..',
    '...kmmmmmmk.wk..',
    '...kmmDDmmkwk...',
    '...kmMDDmMwk....',
    '...kmmDDmwkn....',
    '...kMmDDMkknn...',
    '..kkkkkkkkn.nn..',
    '.ggggggggnggnng.',
    '.GGGGGGGGGGGGGG.',
    '................',
  ]);
