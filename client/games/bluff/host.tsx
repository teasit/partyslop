import { useEffect, useState } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, type ScreenProps, useMusic } from '/js/ui/screen.js';
import { Emoji, Face, HostIntro, IconText } from '/js/ui/components.js';
import type { GamePart } from '/shared/protocol.js';
import type { HostApi } from '/js/common/api.js';
import {
  REVEAL_FIRST,
  REVEAL_STEP,
  type BluffHostView,
  type BluffTypes,
} from '/shared/games/bluff.js';
import { CensorButton, LETTERS, VoteFoot, Writing } from '/js/ui/vote.js';
import { Scores } from '/js/ui/scores.js';

type Api = HostApi<BluffTypes>;
/** Fire-and-forget events of the game. */
type Ev = GamePart<BluffTypes, 'hostEvent'>;
type View = BluffHostView;
/** The view data of one screen. */
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/bluff/bluff.css');

/** TV of "Lügenbaron". */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    {
      intro: screen(Intro),
      write: screen(Write),
      vote: screen(Vote),
      reveal: screen(Reveal),
      scores: screen(Scores),
    },
    { cls: 'bluff' },
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  return (
    <HostIntro
      game="bluff"
      endsAt={d.endsAt}
      rules={[
        t('bluff.intro.rule1'),
        t('bluff.intro.rule2'),
        t('bluff.intro.rule3', { truth: d.points.truth }),
        t('bluff.intro.rule4', { fooled: d.points.fooled }),
      ]}
      info={t('bluff.intro.info', { rounds: d.rounds })}
    />
  );
}

function Header({
  api,
  d,
  label,
}: {
  api: Api;
  d: { round: number; rounds: number; mult: number };
  label: string;
}) {
  const { t } = api;
  return (
    <div class="g-header">
      <div class="chip round">{t('common.round', { n: d.round, total: d.rounds })}</div>
      {d.mult > 1 && (
        <div class="chip bf-double blink">
          <Emoji e="✨" size={22} />
          {t('bluff.double')}
        </div>
      )}
      <div class="chip">{label}</div>
    </div>
  );
}

function qSize(text: string) {
  const n = text.length;
  return n < 60 ? '2.1rem' : n < 100 ? '1.8rem' : '1.5rem';
}

// -------------------------------------------------------------------- write

function Write({ data: x, api }: Props<'write'>) {
  const { t } = api;
  useMusic('thinking', { intensity: 0.2 });
  return (
    <>
      <Header api={api} d={x} label={t('bluff.writeNow')} />
      <Writing
        api={api}
        x={x}
        foot={t('bluff.lies', { n: x.done.length, total: x.players.length })}
      >
        <div class="panel bf-q">
          <div class="g-big-text" style={{ fontSize: qSize(x.q) }}>
            {x.q}
          </div>
        </div>
        <div class="bf-hint blink">
          <IconText text={`🤥 ${t('bluff.writeNow')}`} />
        </div>
      </Writing>
    </>
  );
}

// --------------------------------------------------------------------- vote

function Vote({ data: x, api }: Props<'vote'>) {
  const { t, audio } = api;
  useMusic('thinking', { intensity: 0.5 });
  useGameEvent<Ev>((e) => {
    if (e.e === 'done') audio.submit();
  });
  const visible = x.options.filter((o) => !o.censored);
  return (
    <>
      <Header api={api} d={x} label={t('bluff.voteNow')} />
      <div class="bf-q-small">{x.q}</div>
      <div class={visible.length > 6 ? 'bf-options many' : 'bf-options'}>
        {x.options.map((o, i) =>
          o.censored ? null : (
            <div
              key={o.id}
              class="panel bf-option slide-up"
              style={{ animationDelay: `${i * 0.08}s` }}
            >
              <div class="bf-letter">{LETTERS[i]}</div>
              <div class="bf-text">{o.text}</div>
              {/* the host (not the phones) may censor an inappropriate answer */}
              <CensorButton onClick={() => api.game({ a: 'censor', id: o.id })} />
            </div>
          ),
        )}
      </div>
      <VoteFoot api={api} x={{ ...x, voters: x.players }} tick />
    </>
  );
}

// ------------------------------------------------------------------- reveal

/** The answers one after the other: who fell for it, then whose lie it was (or the truth). */
function Reveal({ data: d, api }: Props<'reveal'>) {
  const { t, audio } = api;
  const [cur, setCur] = useState<{
    i: number;
    voters: number;
    audience: boolean;
    stamp: boolean;
  } | null>(null);
  const [info, setInfo] = useState(false);
  useEffect(() => {
    audio.setIntensity(0);
    audio.fadeOutMusic(0.5);
    const timers: ReturnType<typeof setTimeout>[] = [];
    const later = (ms: number, fn: () => void) => timers.push(setTimeout(fn, ms));
    const step = (i: number, change: Partial<NonNullable<typeof cur>>) =>
      setCur((c) => (c && c.i === i ? { ...c, ...change } : c));
    d.reveal.forEach((o, i) => {
      later(REVEAL_FIRST + i * REVEAL_STEP, () => {
        setCur({ i, voters: 0, audience: false, stamp: false });
        audio.flip?.();
        o.voters.forEach((_, k) =>
          later(500 + k * 220, () => {
            step(i, { voters: k + 1 });
            audio.blip();
          }),
        );
        if (o.audience) later(500 + o.voters.length * 220, () => step(i, { audience: true }));
        later(1700, () => {
          step(i, { stamp: true });
          if (o.truth) audio.ding();
          else if (o.voters.length) audio.coin();
          else audio.knock?.();
        });
      });
    });
    later(REVEAL_FIRST + d.reveal.length * REVEAL_STEP, () => setInfo(!!d.info));
    return () => timers.forEach(clearTimeout);
  }, []);
  const o = cur && d.reveal[cur.i];
  return (
    <>
      <div class="bf-q-small">{d.q}</div>
      <div class="bf-stage">
        {o && cur && (
          <div
            key={cur.i}
            class={o.truth ? 'panel bf-reveal-card pop-in truth' : 'panel bf-reveal-card pop-in'}
          >
            <div class="bf-text big">{o.text}</div>
            <div class="bf-fell">
              {o.voters.length || o.audience
                ? t('bluff.fellFor')
                : o.truth
                  ? ''
                  : t('bluff.nobodyFell')}
            </div>
            <div class="bf-voters">
              {o.voters.slice(0, cur.voters).map((pid) => (
                <div class="bf-voter pop-in">
                  <Face p={api.player(pid)} size={48} />
                  <div class="n">{api.player(pid).name}</div>
                </div>
              ))}
              {cur.audience && (
                <div class="bf-voter aud pop-in">
                  <Emoji e="👀" size={40} />
                  <div class="n">{`${o.audience}× ${t('common.audience')}`}</div>
                </div>
              )}
            </div>
            <div class="bf-stamp">
              {cur.stamp &&
                (o.truth ? (
                  <div class="bf-stamp-truth pop-in">{t('bluff.truth')}</div>
                ) : (
                  <div class="bf-stamp-lie pop-in">
                    {t('bluff.lieOf')}
                    {o.authors.map((pid) => (
                      <span class="bf-author">
                        <Face p={api.player(pid)} size={40} />
                        {api.player(pid).name}
                      </span>
                    ))}
                    {o.voters.length > 0 && (
                      <span class="bf-pts">
                        {`+${o.points * o.voters.filter((v) => !o.authors.includes(v)).length}`}
                      </span>
                    )}
                  </div>
                ))}
            </div>
          </div>
        )}
      </div>
      <div class="bf-done">
        {info && (
          <div class="panel bf-info slide-up">
            <Emoji e="💡" size={28} />
            <span>{d.info}</span>
          </div>
        )}
      </div>
    </>
  );
}

// ------------------------------------------------------------------- scores
