import type { Grid, IconKit } from '../game-icons.ts';

/** Schiffe versenken: a warship goes down stern up, on fire, in blue water. */
export default ({ fromRows }: IconKit): Grid =>
  fromRows([
    '................',
    '.......y........',
    '......yoy...mM..',
    '......oro..mmM..',
    '.....yoroymmmM..',
    '......orrmmmM...',
    '....w..rmmmmM...',
    '....wrrmmmmM....',
    '.....rmmmmM.....',
    '....mmmmmM......',
    '...mmmmmM.......',
    'lbbmmmmMbblbbbl.',
    'bbbbbbbbbbbbbbb.',
    'bBbbblbbbBbbblb.',
    'BBBbBBBbBBBbBBB.',
    '................',
  ]);
