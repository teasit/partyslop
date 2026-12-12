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
import { LETTERS, Words } from './words.js';
import type { GamePart } from '/shared/protocol.js';
import type { HostApi } from '/js/common/api.js';
import type { SaladHostView, SaladTypes } from '/shared/games/salad.js';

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
    { cls: 'salad', onDestroy: () => api.audio.setIntensity(0), keepOut: '.sl-card' },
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
  const { audio } = api;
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
        {children}
        <div class="muted sl-sub">{note}</div>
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
        {!x.final && <div class="chip">{t('salad.duel', { n: x.duel, total: x.duels })}</div>}
      </Header>
      <div class="sl-question">{x.question}</div>
      <div class={x.options.length > 2 ? 'sl-cards many' : 'sl-cards'}>
        {x.options.map((o, i) => (
          <div
            key={o.id}
            class={o.censored ? 'panel sl-card slide-up censored' : 'panel sl-card slide-up'}
            style={{ animationDelay: `${i * 0.15}s` }}
          >
            <div class="sl-letter">{LETTERS[i]}</div>
            <div class="sl-answer">
              {o.censored ? t('salad.censored') : (o.text ?? t('salad.noAnswer'))}
            </div>
            {o.text && !o.censored && (
              <button
                class="btn ghost small sl-censor"
                title={t('salad.censor')}
                onClick={() => api.game({ a: 'censor', id: o.id })}
              >
                <Emoji e="🚫" size={16} />
              </button>
            )}
          </div>
        ))}
      </div>
      <TimerBar endsAt={x.endsAt} label />
      <div class="sl-foot">
        <DoneFaces players={x.voters.map((pid) => api.player(pid))} done={(pid) => done.has(pid)} />
        <div class="muted sl-count">
          {`${t('salad.votes', { n: x.done.length, total: x.voters.length })}${x.audience ? ` · ${t('salad.audienceVotes', { n: x.audience })}` : ''}`}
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
  const top = d.options[0];
  const won = (i: number) =>
    i === 0 && (d.forfeit ? !!top.text : top.voters.length > (d.options[1]?.voters.length ?? 0));
  return (
    <>
      <Header api={api} d={d} />
      <div class="sl-question">{d.question}</div>
      <div class={d.options.length > 2 ? 'sl-cards results many' : 'sl-cards results'}>
        {d.options.map((o, i) => {
          const p = api.player(o.pid);
          // the players whose words are in this answer
          const from = [...new Set(o.words.map((w) => w.by).filter((b): b is string => !!b))];
          return (
            <div
              class={won(i) ? 'panel sl-card pop-in won' : 'panel sl-card pop-in'}
              style={{ animationDelay: `${i * 0.2}s` }}
            >
              {o.text ? (
                <Words api={api} words={o.words} cls="sl-answer" />
              ) : (
                <div class="sl-answer muted">
                  {o.censored ? t('salad.censored') : t('salad.noAnswer')}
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
              <div class="sl-voters">
                {o.voters.slice(0, voters[i]).map((v) => (
                  <span class="pop-in">
                    <Face p={api.player(v)} size={34} />
                  </span>
                ))}
                {audience[i] && (
                  <span class="sl-aud">
                    <Emoji e="👀" size={26} />
                    {`×${o.audience}`}
                  </span>
                )}
              </div>
              <div class="sl-author">
                <Avatar
                  p={p}
                  pose={won(i) ? 'laughing' : o.points ? 'happy' : 'disappointed'}
                  scale={2}
                />
                <span>{p.name}</span>
                <b class={o.points ? undefined : 'zero'}>{`+${o.points}`}</b>
              </div>
              {o.mix && <div class="sl-mix pop-in">{t('salad.mix')}</div>}
              {d.sweep === o.pid && <div class="sl-stamp pop-in">{t('salad.sweep')}</div>}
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
      {d.forfeit && <div class="sl-note">{t('salad.forfeit')}</div>}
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
