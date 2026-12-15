import { useEffect, useState } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, useOnce, type ScreenProps } from '/js/ui/screen.js';
import {
  DoneFaces,
  Emoji,
  Face,
  HostIntro,
  IconText,
  Standings,
  TimerBar,
} from '/js/ui/components.js';
import type { GamePart } from '/shared/protocol.js';
import type { HostApi } from '/js/common/api.js';
import {
  REVEAL_FIRST,
  REVEAL_STEP,
  type BluffHostView,
  type BluffTypes,
} from '/shared/games/bluff.js';

type Api = HostApi<BluffTypes>;
/** Fire-and-forget events of the game. */
type Ev = GamePart<BluffTypes, 'hostEvent'>;
type View = BluffHostView;
/** The view data of one screen. */
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/bluff/bluff.css');

const LETTERS = 'ABCDEFGHIJKLMNOP';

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
    { cls: 'bluff', onDestroy: () => api.audio.setIntensity(0) },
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

function Timed({ api, endsAt }: { api: Api; endsAt: number }) {
  return (
    <TimerBar
      endsAt={endsAt}
      label
      onSecond={(s) => {
        if (s <= 5 && s > 0) api.audio.tick(s <= 3);
      }}
    />
  );
}

function Foot({
  api,
  x,
  count,
}: {
  api: Api;
  x: { players: string[]; done: string[] };
  count: string;
}) {
  const done = new Set(x.done);
  return (
    <div class="bf-foot">
      <div>
        <DoneFaces
          players={x.players.map((pid) => api.player(pid))}
          done={(pid) => done.has(pid)}
        />
      </div>
      <div class="muted bf-count">{count}</div>
    </div>
  );
}

// -------------------------------------------------------------------- write

function Write({ data: x, api }: Props<'write'>) {
  const { t, audio } = api;
  useOnce(() => {
    audio.playMusic('thinking');
    audio.setIntensity(0.2);
  });
  useGameEvent<Ev>((e) => {
    if (e.e === 'done') audio.submit();
  });
  return (
    <>
      <Header api={api} d={x} label={t('bluff.writeNow')} />
      <div class="g-center">
        <div class="panel bf-q">
          <div class="g-big-text" style={{ fontSize: qSize(x.q) }}>
            {x.q}
          </div>
        </div>
        <div class="bf-hint blink">
          <IconText text={`🤥 ${t('bluff.writeNow')}`} />
        </div>
      </div>
      <Timed api={api} endsAt={x.endsAt} />
      <Foot
        api={api}
        x={x}
        count={t('bluff.lies', { n: x.done.length, total: x.players.length })}
      />
    </>
  );
}

// --------------------------------------------------------------------- vote

function Vote({ data: x, api }: Props<'vote'>) {
  const { t, audio } = api;
  useOnce(() => {
    audio.setIntensity(0.5);
  });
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
              <button
                class="btn ghost small bf-censor"
                title={t('bluff.censor')}
                onClick={() => api.game({ a: 'censor', id: o.id })}
              >
                <Emoji e="🚫" size={16} />
              </button>
            </div>
          ),
        )}
      </div>
      <Timed api={api} endsAt={x.endsAt} />
      <Foot
        api={api}
        x={x}
        count={`${t('bluff.votes', { n: x.done.length, total: x.players.length })}${x.audience ? ` · ${t('bluff.audienceVotes', { n: x.audience })}` : ''}`}
      />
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

function Scores({ data: d, api }: Props<'scores'>) {
  return (
    <Standings
      api={api}
      standings={d.standings}
      title={api.t(d.last ? 'common.finalStandings' : 'common.standings')}
    />
  );
}
