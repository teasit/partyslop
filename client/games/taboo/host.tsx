import { useEffect } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, useOnce, type ScreenProps } from '/js/ui/screen.js';
import { Avatar, Face, HostIntro, IconText, TeamsBar, TimerBar } from '/js/ui/components.js';
import type { GamePart } from '/shared/protocol.js';
import type { HostApi } from '/js/common/api.js';
import type { CardResult, TabooHostView, TabooTypes } from '/shared/games/taboo.js';

type Api = HostApi<TabooTypes>;
/** Fire-and-forget events of the game. */
type Ev = GamePart<TabooTypes, 'hostEvent'>;
type View = TabooHostView;
/** The view data of one screen. */
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/taboo/taboo.css');

/** TV of "Wortverbot". The cards are secret – the TV only shows what is done. */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    { intro: screen(Intro), turn: screen(Turn), summary: screen(Summary) },
    { cls: 'taboo', onDestroy: () => api.audio.setIntensity(0) },
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  return (
    <HostIntro
      game="taboo"
      endsAt={d.endsAt}
      rules={[1, 2, 3, 4].map((n) => t(`taboo.intro.rule${n}`))}
      info={t('taboo.intro.info', { rounds: d.rounds, time: d.turnTime })}
    >
      <TeamsBar api={api} teams={d.teams} />
    </HostIntro>
  );
}

/** What happened to the cards of this turn – new ones slide in. */
function Results({ api, results }: { api: Api; results: CardResult[] }) {
  return (
    <div class="tb-results">
      {results.map((r, i) => (
        <div key={i} class={`tb-res ${r.res} slide-up`}>
          <span class="tb-res-icon">
            <IconText text={api.t(`taboo.res.${r.res}`)} />
          </span>
          <span>{r.term}</span>
          {r.by && <Face p={api.player(r.by)} size={22} />}
        </div>
      ))}
    </div>
  );
}

function Turn({ data: x, api }: Props<'turn'>) {
  const { t, audio } = api;
  useGameEvent<Ev>((e) => {
    if (e.e === 'ok') audio.coin();
    else if (e.e === 'buzz') audio.buzzer();
    else if (e.e === 'skip') audio.whoosh?.();
    else if (e.e === 'go') audio.blip();
    else if (e.e === 'end') audio.alarm?.();
  });
  // people talk and listen here – sound effects only, no music
  useEffect(() => {
    audio.stopMusic();
  }, [x.phase]);
  const team = x.teams.find((tm) => tm.id === x.team);
  const p = api.player(x.explainer);
  return (
    <>
      <div>
        <TeamsBar api={api} teams={x.teams} active={x.team} />
      </div>
      <div class="g-center">
        <div class="tb-who">
          <Avatar p={p} pose={x.phase === 'play' ? 'happy' : 'proud'} scale={6} />
          <div class="tb-name" style={{ color: team?.color }}>
            {t('taboo.explains', { name: p.name })}
          </div>
          {x.phase === 'ready' && <div class="blink tb-ready">{t('taboo.getReady')}</div>}
        </div>
        <div class="tb-count">{x.phase === 'play' ? t('taboo.guessed', { n: x.count }) : ''}</div>
      </div>
      <div class="tb-res-box">
        <Results api={api} results={x.results} />
      </div>
      <TimerBar
        endsAt={x.endsAt}
        label
        onSecond={(s) => {
          if (s <= 10 && s > 0) audio.tick(s <= 3);
        }}
      />
    </>
  );
}

function Summary({ data: d, api }: Props<'summary'>) {
  const { t, audio } = api;
  useOnce(() => {
    audio.setIntensity(0);
  });
  const team = d.teams.find((tm) => tm.id === d.team);
  return (
    <>
      <TeamsBar api={api} teams={d.teams} active={d.team} />
      <div class="g-center">
        <h1 class="tb-sum-title" style={{ color: team?.color }}>
          {t('taboo.summary')}
        </h1>
        <div class="tb-name">{t('taboo.explains', { name: api.player(d.explainer).name })}</div>
        <Results api={api} results={d.results} />
        {d.open && <div class="muted">{t('taboo.open', { term: d.open })}</div>}
      </div>
    </>
  );
}
