import type { Chip } from './audio.js';

/**
 * The sound at the end of a round, matching the banner: win() when one side – a player or a team –
 * beat somebody, else roundOver() (a draw, nobody left, somebody playing alone). `wait` (seconds)
 * lets the explosion that decided it ring out first.
 */
export function roundEnd(
  audio: Pick<Chip, 'win' | 'roundOver'>,
  round: {
    winners: readonly string[];
    /** how many players took part */
    players: number;
    teamOf?: (pid: string) => { id: number } | undefined;
  },
  wait = 0,
) {
  const { winners, players, teamOf } = round;
  const team = winners.length > 1 ? teamOf?.(winners[0])?.id : undefined;
  const oneSide =
    winners.length === 1 ||
    (team !== undefined && winners.every((pid) => teamOf!(pid)?.id === team));
  if (oneSide && winners.length < players) audio.win(wait);
  else audio.roundOver(wait);
}
