import type { ComponentChildren } from 'preact';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, type ScreenProps, useGameEvent, useMusic, useOnce } from '/js/ui/screen.js';
import { Emoji, HostIntro } from '/js/ui/components.js';
import { Prompt } from './prompt.js';
import type { GamePart } from '/shared/protocol.js';
import type { HostApi } from '/js/common/api.js';
import type { QuipHostView, QuipTypes } from '/shared/games/quip.js';
import {
  AnswerAuthor,
  CensorButton,
  LETTERS,
  useVotersIn,
  VoteFoot,
  Voters,
  Writing,
} from '/js/ui/vote.js';
import { Scores } from '/js/ui/scores.js';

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
    { cls: 'quip', keepOut: '.vt-card' },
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
  const { t } = api;
  useMusic('thinking');
  return (
    <>
      <Header api={api} d={x} />
      <Writing api={api} x={x}>
        <div class="qp-big-title">
          {x.final ? t('quip.final') : <Emoji e="🎤" size={16} cls="inline" />}
        </div>
        <div class="qp-writing blink">{t('quip.writing')}</div>
      </Writing>
    </>
  );
}

function Vote({ data: x, api }: Props<'vote'>) {
  const { t, audio } = api;
  useMusic('thinking', { intensity: 0.3 });
  useGameEvent<Ev>((e) => {
    if (e.e === 'vote') audio.blip();
  });
  return (
    <>
      <Header api={api} d={x}>
        {!x.final && <div class="chip">{t('quip.duel', { n: x.duel, total: x.duels })}</div>}
      </Header>
      <Prompt text={x.prompt} />
      <div class={x.options.length > 2 ? 'vt-cards many' : 'vt-cards'}>
        {x.options.map((o, i) => (
          <div
            key={o.id}
            class={o.censored ? 'panel vt-card slide-up censored' : 'panel vt-card slide-up'}
            style={{ animationDelay: `${i * 0.15}s` }}
          >
            <div class="vt-letter">{LETTERS[i]}</div>
            <div class="vt-answer">
              {o.censored ? t('common.vote.censored') : (o.text ?? t('common.vote.noAnswer'))}
            </div>
            {o.text && !o.censored && (
              <CensorButton onClick={() => api.game({ a: 'censor', id: o.id })} />
            )}
          </div>
        ))}
      </div>
      <VoteFoot api={api} x={x} />
    </>
  );
}

function Result({ data: d, api }: Props<'result'>) {
  const { t, audio } = api;
  const shown = useVotersIn(d.options, !!d.sweep);
  useOnce(() => audio.setIntensity(0));
  return (
    <>
      <Header api={api} d={d} />
      <Prompt text={d.prompt} />
      <div class="vt-cards results">
        {d.options.map((o, i) => {
          const won = i === 0 && o.voters.length > (d.options[1]?.voters.length ?? 0);
          return (
            <div
              class={won ? 'panel vt-card pop-in won' : 'panel vt-card pop-in'}
              style={{ animationDelay: `${i * 0.2}s` }}
            >
              <div class="vt-answer">
                {o.censored ? t('common.vote.censored') : (o.text ?? t('common.vote.noAnswer'))}
              </div>
              <Voters api={api} o={o} shown={shown[i]} />
              <AnswerAuthor api={api} o={o} won={won} />
              {d.sweep === o.pid && <div class="vt-stamp pop-in">{t('quip.pointe')}</div>}
            </div>
          );
        })}
      </div>
      {d.jinx && <div class="vt-note">{t('quip.jinx')}</div>}
      {d.forfeit && <div class="vt-note">{t('quip.forfeit')}</div>}
    </>
  );
}
