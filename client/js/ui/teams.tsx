/**
 * Team play (`teams: TEAM_PLAY`, server/kit/teamplay.ts) on a game's intro: who is in which team
 * (TV), and what my team has to do (phone). Both show nothing while everybody plays for themselves.
 */
import type { HostApi, PlayerApi } from '../common/api.js';
import { t } from '../common/i18n.js';
import { myTeam } from '../common/teamplay.js';
import { Face } from './components.js';

/** TV, on the intro: the teams with their members, and that one answer counts for all of them. */
export function IntroTeams({ api }: { api: Pick<HostApi, 'player' | 'players' | 'room'> }) {
  const teams = api.room()?.teams;
  if (!teams?.together) return null;
  const playing = api.players().filter((p) => p.playing);
  return (
    <div class="g-intro-teams">
      <div class="g-teams">
        {teams.list.map((tm) => (
          <div key={tm.id} class="g-team" style={{ '--team': tm.color }}>
            <div>
              <div class="tname">{tm.name}</div>
              <div class="row">
                {playing
                  .filter((p) => teams.of[p.id] === tm.id)
                  .map((p) => (
                    <Face key={p.id} p={p} size={32} />
                  ))}
              </div>
            </div>
          </div>
        ))}
      </div>
      <div class="muted">{t('common.teamPlay.tv')}</div>
    </div>
  );
}

/** Phone, on the intro (`PlayerIntro`'s `before`): my team, and that one of us answers for all. */
export function TeamNote({ api }: { api: Pick<PlayerApi, 'me' | 'room'> }) {
  const tm = myTeam(api.me()?.id, api.room()?.teams);
  if (!tm) return null;
  return (
    <div class="g-team-note">
      <span class="team-chip" style={{ '--team': tm.color }}>
        {tm.name}
      </span>
      <div>{t('common.teamPlay.phone')}</div>
    </div>
  );
}
