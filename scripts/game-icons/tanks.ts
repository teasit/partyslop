import type { Grid, IconKit } from '../game-icons.ts';

/** Panzerschlacht: a green tank firing up to the right. */
export default ({ fromRows }: IconKit): Grid =>
  fromRows([
    '................',
    '..............^.',
    '.............^*^',
    '..............^.',
    '...........Mm...',
    '..........Mm....',
    '.........Mm.....',
    '......ggMm......',
    '.....gggg.......',
    '..gggggggggggg..',
    '..gGGGGGGGGGGg..',
    '..GGGGGGGGGGGG..',
    '.dddddddddddddd.',
    '.dmmdmmdmmdmmdd.',
    '..dddddddddddd..',
    '................',
  ]);
