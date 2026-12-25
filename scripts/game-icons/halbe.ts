import type { Grid, IconKit } from '../game-icons.ts';

/** Halbe-Halbe: a donut cut in two, the knife between the halves. */
export default ({ fromRows }: IconKit): Grid =>
  fromRows([
    '........w.......',
    '.......mw.......',
    '...ppp.mw.ppp...',
    '..pppp.mw.pppp..',
    '.pwppp.mw.ppypp.',
    '.pppp..mw..pppp.',
    '.pypp..mw..ppcp.',
    '.pppp..mw..pppp.',
    '.ppcp..mw..pypp.',
    '.Ppppp.mw.pppwP.',
    '..Ppyp.mw.ppPP..',
    '...PPP.nn.PPP...',
    '.......nN.......',
    '.......nn.......',
    '.......nN.......',
    '.......nn.......',
  ]);
