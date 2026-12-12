import { useEffect, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, useOnce, type ScreenProps } from '/js/ui/screen.js';
import {
  Avatar,
  DoneFaces,
  Emoji,
  Face,
  HostIntro,
  Standings,
  TimerBar,
} from '/js/ui/components.js';
import { LETTERS, Prompt } from './prompt.js';
import type { GamePart } from '/shared/protocol.js';
import type { HostApi } from '/js/common/api.js';
import type { QuipHostView, QuipTypes } from '/shared/games/quip.js';

type Api = HostApi<QuipTypes>;
/** Fire-and-forget events of the game. */
type Ev = GamePart<QuipTypes, 'hostEvent'>;
type View = QuipHostView;
/** The view data of one screen. */
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/quip/quip.css');

/** TV of "Pointen Duell". */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    {
      intro: screen(Intro),
      write: screen(Write),
      vote: screen(Vote),
      result: screen(Result),
      scores: screen(Scores),
    },
    { cls: 'quip', onDestroy: () => api.audio.setIntensity(0), keepOut: '.qp-card' },
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  const rules = [1, 2, 3].map((n) => t(`quip.intro.rule${n}`));
  if (d.finalRound) rules.push(t('quip.intro.rule4'));
  return (
    <HostIntro
      game="quip"
      endsAt={d.endsAt}
      rules={rules}
      info={t(d.finalRound ? 'quip.intro.info' : 'quip.intro.infoNoFinal', { rounds: d.rounds })}
    />
  );
}

function Header({
  api,
  d,
  children,
}: {
  api: Api;
  d: { final: boolean; round: number; rounds: number };
  children?: ComponentChildren;
}) {
  const { t } = api;
  return (
    <div class="g-header">
      <div class="chip round">
        {d.final ? t('quip.final') : t('common.round', { n: d.round, total: d.rounds })}
      </div>
      {children}
    </div>
  );
}

function Write({ data: x, api }: Props<'write'>) {
  const { t, audio } = api;
  useOnce(() => {
    audio.playMusic('thinking');
  });
  useGameEvent<Ev>((e) => {
    if (e.e === 'done') audio.submit();
  });
  const done = new Set(x.done);
  return (
    <>
      <Header api={api} d={x} />
      <div class="g-center">
        <div class="qp-big-title">
          {x.final ? t('quip.final') : <Emoji e="🎤" size={16} cls="inline" />}
        </div>
        <div class="qp-writing blink">{t('quip.writing')}</div>
      </div>
      <TimerBar
        endsAt={x.endsAt}
        label
        onSecond={(s) => {
          if (s <= 5 && s > 0) audio.tick(s <= 3);
        }}
      />
      <div>
        <DoneFaces
          players={x.players.map((pid) => api.player(pid))}
          done={(pid) => done.has(pid)}
        />
      </div>
    </>
  );
}

function Vote({ data: x, api }: Props<'vote'>) {
  const { t, audio } = api;
  useOnce(() => {
    audio.setIntensity(0.3);
  });
  useGameEvent<Ev>((e) => {
    if (e.e === 'vote') audio.blip();
  });
  const done = new Set(x.done);
  return (
    <>
      <Header api={api} d={x}>
        {!x.final && <div class="chip">{t('quip.duel', { n: x.duel, total: x.duels })}</div>}
      </Header>
      <Prompt text={x.prompt} />
      <div class={x.options.length > 2 ? 'qp-cards many' : 'qp-cards'}>
        {x.options.map((o, i) => (
          <div
            key={o.id}
            class={o.censored ? 'panel qp-card slide-up censored' : 'panel qp-card slide-up'}
            style={{ animationDelay: `${i * 0.15}s` }}
          >
            <div class="qp-letter">{LETTERS[i]}</div>
            <div class="qp-answer">
              {o.censored ? t('quip.censored') : (o.text ?? t('quip.noAnswer'))}
            </div>
            {o.text && !o.censored && (
              <button
                class="btn ghost small qp-censor"
                title={t('quip.censor')}
                onClick={() => api.game({ a: 'censor', id: o.id })}
              >
                <Emoji e="🚫" size={16} />
              </button>
            )}
          </div>
        ))}
      </div>
      <TimerBar endsAt={x.endsAt} label />
      <div class="qp-foot">
        <DoneFaces players={x.voters.map((pid) => api.player(pid))} done={(pid) => done.has(pid)} />
        <div class="muted qp-count">
          {`${t('quip.votes', { n: x.done.length, total: x.voters.length })}${x.audience ? ` · ${t('quip.audienceVotes', { n: x.audience })}` : ''}`}
        </div>
      </div>
    </>
  );
}

function Result({ data: d, api }: Props<'result'>) {
  const { t, audio } = api;
  // the voters' faces come in one after the other, then the audience
  const [voters, setVoters] = useState<number[]>(() => d.options.map(() => 0));
  const [audience, setAudience] = useState<boolean[]>(() => d.options.map(() => false));
  useEffect(() => {
    audio.setIntensity(0);
    const timers: ReturnType<typeof setTimeout>[] = [];
    d.options.forEach((o, i) => {
      o.voters.forEach((_, k) =>
        timers.push(
          setTimeout(
            () => {
              setVoters((v) => v.map((n, j) => (j === i ? k + 1 : n)));
              audio.blip();
            },
            500 + k * 200,
          ),
        ),
      );
      if (o.audience)
        timers.push(
          setTimeout(
            () => setAudience((a) => a.map((on, j) => on || j === i)),
            600 + o.voters.length * 200,
          ),
        );
    });
    timers.push(setTimeout(() => (d.sweep ? audio.fanfare() : audio.ding()), 900));
    return () => timers.forEach(clearTimeout);
  }, []);
  return (
    <>
      <Header api={api} d={d} />
      <Prompt text={d.prompt} />
      <div class="qp-cards results">
        {d.options.map((o, i) => {
          const p = api.player(o.pid);
          const won = i === 0 && o.voters.length > (d.options[1]?.voters.length ?? 0);
          return (
            <div
              class={won ? 'panel qp-card pop-in won' : 'panel qp-card pop-in'}
              style={{ animationDelay: `${i * 0.2}s` }}
            >
              <div class="qp-answer">
                {o.censored ? t('quip.censored') : (o.text ?? t('quip.noAnswer'))}
              </div>
              <div class="qp-voters">
                {o.voters.slice(0, voters[i]).map((v) => (
                  <span class="pop-in">
                    <Face p={api.player(v)} size={34} />
                  </span>
                ))}
                {audience[i] && (
                  <span class="qp-aud">
                    <Emoji e="👀" size={26} />
                    {`×${o.audience}`}
                  </span>
                )}
              </div>
              <div class="qp-author">
                <Avatar
                  p={p}
                  pose={won ? 'laughing' : o.points ? 'happy' : 'disappointed'}
                  scale={2}
                />
                <span>{p.name}</span>
                <b class={o.points ? undefined : 'zero'}>{`+${o.points}`}</b>
              </div>
              {d.sweep === o.pid && <div class="qp-stamp pop-in">{t('quip.pointe')}</div>}
            </div>
          );
        })}
      </div>
      {d.jinx && <div class="qp-note">{t('quip.jinx')}</div>}
      {d.forfeit && <div class="qp-note">{t('quip.forfeit')}</div>}
    </>
  );
}

function Scores({ data: d, api }: Props<'scores'>) {
  return (
    <Standings
      api={api}
      standings={d.standings}
      title={api.t(d.last ? 'common.finalStandings' : 'common.standings')}
    />
  );
}
