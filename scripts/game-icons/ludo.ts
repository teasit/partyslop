import type { Grid, IconKit } from '../game-icons.ts';

/** Rauswurf!: a red pawn next to a die showing six. */
export default ({ fromRows }: IconKit): Grid =>
  fromRows([
    '................',
    '................',
    '...rrR..........',
    '..rrrrR.........',
    '..rrrrR.........',
    '...rrR..........',
    '...rrR...wwwwwm.',
    '..rrrrR..wkwkwm.',
    '..rrrrR..wwwwwm.',
    '..rrrrR..wkwkwm.',
    '.rrrrrrR.wwwwwm.',
    '.rrrrrrR.wkwkwm.',
    '.rrrrrrR.wwwwwm.',
    '..RRRRR..mmmmmm.',
    '................',
    '................',
  ]);
