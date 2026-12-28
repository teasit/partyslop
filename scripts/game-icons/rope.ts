import type { IconKit } from '../game-icons.ts';

/** Drahtseilakt: a walker with a long pole on a rope between two roofs. */
export default ({ fromRows }: IconKit) =>
  fromRows([
    '................',
    '......nnnn......',
    '......nssn......',
    '......ssss......',
    '.......ss.......',
    'y....pppppp....y',
    'yyyyyyyyyyyyyyyy',
    'Y....sPppPs....Y',
    '......pppp......',
    '......bbbb......',
    '......b..b......',
    '......B..b......',
    '~~~~~~~~~~~~~~~~',
    '................',
    'mMM..........mMM',
    'MyM..........MyM',
  ]);
