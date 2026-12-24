import type { Grid, IconKit } from '../game-icons.ts';

/** Blaumacher: a yellow sign on a post, a red word on it, a blue and a green button below. */
export default ({ fromRows }: IconKit): Grid =>
  fromRows([
    '................',
    '.yyyyyyyyyyyyyy.',
    '.yyyyyyyyyyyyyy.',
    '.yrrryrrryrrryy.',
    '.yryryryryyryyy.',
    '.yrryyryryyryyy.',
    '.yryryrrryyryyy.',
    '.yyyyyyyyyyyyyy.',
    '.YYYYYYYYYYYYYY.',
    '................',
    '..bbbbb..ggggg..',
    '.bbbbbbbggggggg.',
    '.bbbbbbbggggggg.',
    '.BBBBBBBGGGGGGG.',
    '..BBBBB..GGGGG..',
    '................',
  ]);
