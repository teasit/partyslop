/**
 * The standings between two rounds – the screens for `RoundGame.sendStandings`
 * (server/games/base.ts): `scores: screen(Scores)` on the TV, `scores: screen(PlayerScores)` on
 * the phone; `Points`: what a phone's player got for an answer.
 */
import type { BaseApi } from '../common/api.js';
import { t } from '../common/i18n.js';
import type { Standing } from '/shared/games/common.js';
import { Standings } from './components.js';
import type { ScreenProps } from './screen.js';

type Api = Pick<BaseApi, 'player' | 'fmt'>;

/** TV: everybody's score. */
export function Scores({
  data: d,
  api,
}: ScreenProps<{ standings: (Standing & { delta?: number })[]; last: boolean }, Api>) {
  return (
    <Standings
      api={api}
      standings={d.standings}
      title={t(d.last ? 'common.finalStandings' : 'common.standings')}
      // with the points of the round next to it there is only room for the number
      label={d.standings.some((r) => r.delta) ? api.fmt : undefined}
    />
  );
}

/** Phone: the own place, score and the points of this round. */
export function PlayerScores({
  data: d,
  api,
}: ScreenProps<{ rank?: number | null; score?: number; delta?: number; players: number }, Api>) {
  return (
    <div class="p-center">
      {d.rank ? (
        <div class="qp-big">{t('common.place', { rank: d.rank, total: d.players })}</div>
      ) : null}
      <div class="title">{t('common.totalPoints', { n: api.fmt(d.score ?? 0) })}</div>
      {d.delta ? <Points n={d.delta} /> : null}
      <div class="muted blink">{t('common.wait')}</div>
    </div>
  );
}

/** "+300" popping in, a "+0" greyed out. */
export function Points({ n }: { n: number }) {
  return <div class={n ? 'qp-points pop-in' : 'qp-points pop-in zero'}>{`+${n}`}</div>;
}
