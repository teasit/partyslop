import type { IconKit } from '../game-icons.ts';

/** Schlangengrube: an S-shaped snake, head up right with its tongue out, a glowing orb below. */
export default ({ fromRows }: IconKit) =>
  fromRows([
    '................',
    '......gggggggg..',
    '.....gGGGGGGwgg.',
    '....gG.....ggggr',
    '....gG..........',
    '....gG..........',
    '.....gGggggg....',
    '......GGGGGGg...',
    '...........gG...',
    '...........gG...',
    '...........gG...',
    '..ggg.....gGG...',
    '..GGGggggggG....',
    '....GGGGGGG..yy.',
    '.............yy.',
    '................',
  ]);
