/** What the TV and the phones of Turmsturm both show: the clocks, the teams, the result of a half. */
import { useComputed } from '@preact/signals';
import { Face, Emoji } from '/js/ui/components.js';
import { serverClock, useTimeLeft } from '/js/ui/time.js';
import type { BaseApi } from '/js/common/api.js';
import type { FieldInfo, HalfResult, TeamInfo } from '/shared/games/siege.js';
import { fmtClock } from '/shared/clock.js';

type Api = Pick<BaseApi, 't' | 'player'>;

/** the music of a half */
export const MUSIC = 'medieval';

export const RULES = [1, 2, 3, 4, 5].map((n) => `siege.intro.rule${n}`);

/** How long the castle has held so far (stands still once the half is over). */
export function HeldClock({ field }: { field: FieldInfo }) {
  const { startAt, held } = field;
  const text = useComputed(() => fmtClock(Math.max(0, held ?? serverClock.value - startAt)));
  return <span class="siege-held">{text}</span>;
}

/** "Next wave: 12" – or how long there is still to build. */
export function NextWave({ field, t }: { field: FieldInfo; t: Api['t'] }) {
  const left = useTimeLeft(field.nextAt).seconds.value;
  return (
    <span class="siege-next">
      {t(field.wave ? 'siege.board.next' : 'siege.board.starts', { s: left })}
    </span>
  );
}

export function TeamCard({ team, note, api }: { team: TeamInfo; note: string; api: Api }) {
  return (
    <div class="siege-team" style={{ '--team': team.color }}>
      <b class="siege-team-name">{team.name}</b>
      <span class="siege-team-note">{note}</span>
      <div class="siege-faces">
        {team.members.map((pid) => (
          <Face key={pid} p={api.player(pid)} size={32} />
        ))}
      </div>
    </div>
  );
}

/** Who held out how long, with the best of both sides. */
export function Results({
  teams,
  results,
  winner,
  api,
}: {
  teams: TeamInfo[];
  results: HalfResult[];
  winner: number | null;
  api: Api;
}) {
  const { t } = api;
  // in the order they defended
  const order = [
    ...results.map((r) => r.team),
    ...(results.length < 2 ? [1 - results[0].team] : []),
  ];
  return (
    <div class="siege-results">
      {order.map((i) => {
        const r = results.find((x) => x.team === i);
        return (
          <div
            key={i}
            class={winner === i ? 'siege-result won' : 'siege-result'}
            style={{ '--team': teams[i].color }}
          >
            <b class="siege-team-name">{teams[i].name}</b>
            {r ? (
              <>
                <span class="siege-result-time">{fmtClock(r.held)}</span>
                <span class="siege-result-wave">{t('siege.board.reached', { n: r.wave })}</span>
                {r.builder && (
                  <span class="siege-best">
                    <Emoji e="🏹" size={18} />
                    {t('siege.board.builder', { name: api.player(r.builder.pid).name })}
                  </span>
                )}
                {r.raider && (
                  <span class="siege-best">
                    <Emoji e="⚔️" size={18} />
                    {t('siege.board.raider', { name: api.player(r.raider.pid).name })} (
                    {t('siege.board.hearts', { n: r.raider.n })})
                  </span>
                )}
              </>
            ) : (
              <span class="siege-result-wave">{t('siege.board.pending')}</span>
            )}
          </div>
        );
      })}
    </div>
  );
}
