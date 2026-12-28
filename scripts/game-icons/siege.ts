import type { Grid, IconKit } from '../game-icons.ts';

/** Turmsturm: a castle tower with a red roof and a slime in front of its gate. */
export default ({ fromRows }: IconKit): Grid =>
  fromRows([
    '.......kk.......',
    '......krrk......',
    '.....krrrrk.....',
    '....krrrrrrk....',
    '...krrrrrrrrk...',
    '...kkkkkkkkkk...',
    '....kmMmmMmk....',
    '....kmmyymmk....',
    '....kMmyymMk....',
    '....kmmmmmmk....',
    '....kmDDDDMk....',
    '.kkkkmDDDDmk....',
    'kgggGkDDDDmk....',
    'kgwgwgkDDDMk....',
    'gggggggggggggggg',
    'GGGGGGGGGGGGGGGG',
  ]);
