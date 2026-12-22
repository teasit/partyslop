import type { BaseApi } from '/js/common/api.js';
import type { SongMode } from '/shared/games/songs.js';

/** The rules of the intro, on the TV and on the phones. */
export function introRules(
  t: BaseApi['t'],
  d: { mode: SongMode; target: number; steal: boolean },
  teams: boolean,
): string[] {
  const keys =
    d.mode === 'timeline'
      ? teams
        ? ['team1', 'team2', 'team3', 'team4', ...(d.steal ? ['team5'] : [])]
        : ['timeline1', 'timeline2', 'timeline3', 'timeline4']
      : teams
        ? ['teamYear1', 'year2', 'teamYear3', 'teamYear4']
        : ['year1', 'year2', 'year3'];
  return keys.map((k) => t(`songs.intro.${k}`, { target: d.target }));
}
