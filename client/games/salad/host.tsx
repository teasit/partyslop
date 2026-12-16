import type { ComponentChildren } from 'preact';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, type ScreenProps, useGameEvent, useMusic, useOnce } from '/js/ui/screen.js';
import { Emoji, Face, HostIntro } from '/js/ui/components.js';
import { Words } from './words.js';
import type { GamePart } from '/shared/protocol.js';
import type { HostApi } from '/js/common/api.js';
import type { SaladHostView, SaladTypes } from '/shared/games/salad.js';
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

type Api = HostApi<SaladTypes>;
type Ev = GamePart<SaladTypes, 'hostEvent'>;
type View = SaladHostView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/salad/salad.css');

/** TV of "Wortsalat". */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    {
      intro: screen(Intro),
      write: screen(Write),
      build: screen(Build),
      vote: screen(Vote),
      result: screen(Result),
      scores: screen(Scores),
    },
    { cls: 'salad', keepOut: '.vt-card' },
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  const rules = [
    t('salad.intro.rule1', { n: d.minWords }),
    t('salad.intro.rule2'),
    t('salad.intro.rule3'),
    t('salad.intro.rule4'),
    t('salad.intro.rule5', { n: d.mixAuthors }),
  ];
  if (d.finalRound) rules.push(t('salad.intro.rule6'));
  return (
    <HostIntro
      game="salad"
      endsAt={d.endsAt}
      rules={rules}
      info={t(d.finalRound ? 'salad.intro.info' : 'salad.intro.infoNoFinal', { rounds: d.rounds })}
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
        {d.final ? t('salad.final') : t('common.round', { n: d.round, total: d.rounds })}
      </div>
      {children}
    </div>
  );
}

/** Waiting for the phones (writing and building look alike). */
function Waiting({
  api,
  x,
  children,
  note,
}: {
  api: Api;
  x: V<'write'> | V<'build'>;
  children: ComponentChildren;
  note?: string;
}) {
  useMusic('thinking');
  return (
    <>
      <Header api={api} d={x} />
      <Writing api={api} x={x}>
        {children}
        <div class="muted sl-sub">{note}</div>
      </Writing>
    </>
  );
}

function Write({ data: x, api }: Props<'write'>) {
  return (
    <Waiting api={api} x={x}>
      <div>
        <div class="sl-big-title">
          {x.final ? api.t('salad.final') : <Emoji e="🥗" size={16} cls="inline" />}
        </div>
        <div class="sl-status blink">{api.t('salad.writing')}</div>
      </div>
    </Waiting>
  );
}

const DECO = ['Wort', 'und', '!', 'Salat', '?', 'ich', 'Chef', '…', 'nie'];

function Build({ data: x, api }: Props<'build'>) {
  return (
    <>
      {/* a little shower of word tiles while everybody is building */}
      <div class="sl-confetti">
        {DECO.map((w, i) => (
          <span
            class="sl-tile float"
            style={{ animationDelay: `${i * 0.4}s`, left: `${6 + i * 10}%` }}
          >
            {w}
          </span>
        ))}
      </div>
      <Waiting api={api} x={x} note={api.t('salad.tiles', { n: x.words })}>
        <div>
          <div class="sl-big-title">
            <Emoji e="✂️" size={16} cls="inline" />
          </div>
          <div class="sl-status blink">{api.t('salad.building')}</div>
        </div>
      </Waiting>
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
        {!x.final && <div class="chip">{t('salad.duel', { n: x.duel, total: x.duels })}</div>}
      </Header>
      <div class="sl-question">{x.question}</div>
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
  const top = d.options[0];
  const won = (i: number) =>
    i === 0 && (d.forfeit ? !!top.text : top.voters.length > (d.options[1]?.voters.length ?? 0));
  return (
    <>
      <Header api={api} d={d} />
      <div class="sl-question">{d.question}</div>
      <div class={d.options.length > 2 ? 'vt-cards results many' : 'vt-cards results'}>
        {d.options.map((o, i) => {
          // the players whose words are in this answer
          const from = [...new Set(o.words.map((w) => w.by).filter((b): b is string => !!b))];
          return (
            <div
              class={won(i) ? 'panel vt-card pop-in won' : 'panel vt-card pop-in'}
              style={{ animationDelay: `${i * 0.2}s` }}
            >
              {o.text ? (
                <Words api={api} words={o.words} cls="vt-answer" />
              ) : (
                <div class="vt-answer muted">
                  {o.censored ? t('common.vote.censored') : t('common.vote.noAnswer')}
                </div>
              )}
              {from.length > 0 && (
                <div class="sl-from">
                  {from.map((b) => (
                    <span class="sl-dot" style={{ '--wc': api.player(b).color }}>
                      <Face p={api.player(b)} size={22} />
                    </span>
                  ))}
                </div>
              )}
              <Voters api={api} o={o} shown={shown[i]} />
              <AnswerAuthor api={api} o={o} won={won(i)} />
              {o.mix && <div class="sl-mix pop-in">{t('salad.mix')}</div>}
              {d.sweep === o.pid && <div class="vt-stamp pop-in">{t('salad.sweep')}</div>}
            </div>
          );
        })}
      </div>
      {d.suppliers.length > 0 && (
        <div class="sl-suppliers slide-up" style={{ animationDelay: '1.2s' }}>
          <span class="muted">{t('salad.suppliers')}</span>
          {d.suppliers.map((s) => (
            <span class="sl-sup">
              <Face p={api.player(s.pid)} size={28} />
              <b>{`+${s.points}`}</b>
            </span>
          ))}
        </div>
      )}
      {d.forfeit && <div class="vt-note">{t('salad.forfeit')}</div>}
    </>
  );
}
