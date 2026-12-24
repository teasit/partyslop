import type { Grid, IconKit } from '../game-icons.ts';

/** Übergepäck: far too much luggage, piled up on the belt. */
export default ({ fromRows }: IconKit): Grid =>
  fromRows([
    '................',
    '......pppp......',
    '......p..p......',
    '.....pppppp.....',
    '.....pPyyPp.....',
    '.....pppppp.....',
    '...cccccggggg...',
    '...cCcCcgGGGg...',
    '...cCcCcggygg...',
    '...cccccggggg...',
    '..nnnnnnnnnnnn..',
    '..nNnnyyyynnNn..',
    '..nNnnyrrynnNn..',
    '..nnnnnnnnnnnn..',
    '.mMmMmMmMmMmMmM.',
    '................',
  ]);
