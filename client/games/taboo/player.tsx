import { useEffect } from 'preact/hooks';
import type { JSX } from 'preact';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, type ScreenProps } from '/js/ui/screen.js';
import {
  Emoji,
  IconText,
  PlayerIntro,
  PlayerMessage,
  TeamsBar,
  TimerBar,
} from '/js/ui/components.js';
import type { GamePart } from '/shared/protocol.js';
import type { PlayerApi } from '/js/common/api.js';
import type { TabooCard, TabooPlayerView, TabooTypes, TeamScore } from '/shared/games/taboo.js';

type Api = PlayerApi<TabooTypes>;
/** Fire-and-forget events of the game. */
type Ev = GamePart<TabooTypes, 'playerEvent'>;
type View = TabooPlayerView;
/** The view data of one screen. */
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/taboo/taboo.css');

/** Phone of "Wortverbot": card + buttons for the explainer, buzzer for the other teams. */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    { intro: screen(Intro), turn: screen(Turn), summary: screen(Summary) },
    { fallback: screen(Wait) },
  );
}

function Wait({ api }: ScreenProps<View, Api>) {
  return <PlayerMessage text={api.t('taboo.player.waitTurn')} />;
}

/** The chip of the player's team (`empty` without a team). */
function MyTeam({
  d,
  empty = null,
}: {
  d: { teams: TeamScore[]; myTeam: number | null };
  empty?: JSX.Element | null;
}) {
  const tm = d.teams.find((x) => x.id === d.myTeam);
  return tm ? (
    <span class="team-chip" style={{ '--team': tm.color }}>
      {tm.name}
    </span>
  ) : (
    empty
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  return (
    <PlayerIntro
      game="taboo"
      rules={[1, 2, 3].map((n) => api.t(`taboo.intro.rule${n}`))}
      before={<MyTeam d={d} />}
    />
  );
}

function Card({ api, card }: { api: Api; card: TabooCard }) {
  return (
    <div class="panel tbp-card">
      <div class="tbp-term">{card.term}</div>
      <div class="tbp-banned-label">{api.t('taboo.player.banned')}</div>
      <div class="tbp-banned">
        {card.banned.map((w) => (
          <div>{w}</div>
        ))}
      </div>
    </div>
  );
}

function Turn({ data: x, api }: Props<'turn'>) {
  const { t, vibrate } = api;
  // 📳 your turn to explain
  const explain = x.role === 'explainer' && x.phase === 'ready';
  useEffect(() => {
    api.attention(explain ? { key: `${x.key}:explain`, endsAt: x.endsAt, turn: true } : null);
  }, [explain, x.key, x.endsAt]);
  const team = x.teams.find((tm) => tm.id === x.team);
  return (
    <div class="g-col tbp">
      <div class="g-top">
        <MyTeam d={x} empty={<span />} />
        <span>{t('taboo.guessed', { n: x.count })}</span>
      </div>
      <TimerBar endsAt={x.endsAt} />
      <div class="g-col">
        {x.role === 'explainer' ? (
          x.phase === 'ready' ? (
            <div class="p-center">
              <div class="qp-big">{t('taboo.player.youExplain')}</div>
              <div class="muted">{t('taboo.player.goHint')}</div>
              <button
                class="btn big yellow block"
                onClick={() => {
                  vibrate(30);
                  api.send({ a: 'go' });
                }}
              >
                {t('taboo.player.go')}
              </button>
            </div>
          ) : (
            x.card && (
              <>
                <Card api={api} card={x.card} />
                <div class="tbp-btns">
                  <button
                    class="btn green"
                    onClick={() => {
                      vibrate(25);
                      api.send({ a: 'ok', key: x.card!.key });
                    }}
                  >
                    {'✔ '}
                    {t('taboo.player.right')}
                  </button>
                  <button
                    class="btn ghost"
                    onClick={() => {
                      vibrate(10);
                      api.send({ a: 'skip', key: x.card!.key });
                    }}
                  >
                    <Emoji e="⏭" size={16} cls="inline" /> {t('taboo.player.skip')}
                  </button>
                </div>
              </>
            )
          )
        ) : x.role === 'guesser' ? (
          <div class="p-center">
            <div class="qp-big">
              {t('taboo.player.teamExplains', { name: api.player(x.explainer).name })}
            </div>
            {/* the terms done so far (no TV needed to see the hits) */}
            <div class="tbp-sum">
              {x.results.map((r) => (
                <div key={r.term}>
                  <IconText text={`${t(`taboo.res.${r.res}`)} ${r.term}`} />
                </div>
              ))}
            </div>
          </div>
        ) : x.phase === 'ready' || !x.card ? (
          <div class="p-center">
            <div class="big">{t('taboo.player.otherTeam', { team: team?.name || '' })}</div>
          </div>
        ) : (
          <>
            <Card api={api} card={x.card} />
            <div class="muted center">{t('taboo.player.buzzHint')}</div>
            <button
              class="btn red tbp-buzz"
              onClick={() => {
                vibrate([80, 30, 80]);
                api.send({ a: 'buzz', key: x.card!.key });
              }}
            >
              <Emoji e="🚨" size={16} cls="inline" /> {t('taboo.player.buzz')}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function Summary({ data: d, api }: Props<'summary'>) {
  const { t } = api;
  return (
    <div class="p-center">
      {/* as on the TV: the score, who explained, the terms and the card left open */}
      <TeamsBar api={api} teams={d.teams} active={d.team} faces={false} />
      <div class="qp-big">{t('taboo.summary')}</div>
      <div class="muted">{t('taboo.explains', { name: api.player(d.explainer).name })}</div>
      <div class="tbp-sum">
        {d.results.map((r) => (
          <div>
            <IconText text={`${t(`taboo.res.${r.res}`)} ${r.term}`} />
          </div>
        ))}
      </div>
      {d.open && <div class="muted">{t('taboo.open', { term: d.open })}</div>}
    </div>
  );
}
