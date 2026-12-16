import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, useOnce, type ScreenProps, useMusic } from '/js/ui/screen.js';
import { Avatar, Emoji, Face, HostIntro } from '/js/ui/components.js';
import { Lyrics, Verse } from './lines.js';
import type { GamePart } from '/shared/protocol.js';
import type { HostApi } from '/js/common/api.js';
import type { RapHostView, RapTypes } from '/shared/games/rap.js';
import { AnswerAuthor, CensorButton, useVotersIn, VoteFoot, Voters, Writing } from '/js/ui/vote.js';
import { Scores } from '/js/ui/scores.js';

type Api = HostApi<RapTypes>;
/** Fire-and-forget events of the game. */
type Ev = GamePart<RapTypes, 'hostEvent'>;
type View = RapHostView;
/** The view data of one screen. */
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/rap/rap.css');

/** TV of "Reimschlacht". */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    {
      intro: screen(Intro),
      words: screen(Words),
      write: screen(Write),
      prep: screen(Prep),
      battle: screen(Battle),
      vote: screen(Vote),
      result: screen(Result),
      scores: screen(Scores),
    },
    { cls: 'rap', keepOut: '.rp-lyrics, .rp-col' },
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  const rules = [1, 2, 3, 4, 5].map((n) =>
    t(`rap.intro.rule${n}${n === 2 && d.words !== 'opponent' ? 'Self' : ''}`),
  );
  return (
    <HostIntro
      game="rap"
      endsAt={d.endsAt}
      rules={rules}
      music="beatDusty"
      info={t(d.voice ? 'rap.intro.infoVoice' : 'rap.intro.info', { rounds: d.rounds })}
    />
  );
}

function Header({
  api,
  d,
  children,
}: {
  api: Api;
  d: { round: number; rounds: number };
  children?: ComponentChildren;
}) {
  return (
    <div class="g-header">
      <div class="chip round">{api.t('common.round', { n: d.round, total: d.rounds })}</div>
      {children}
    </div>
  );
}

/** Words / punchlines being written: who is done, a timer. */
function Waiting({
  api,
  x,
  icon,
  text,
}: {
  api: Api;
  x: V<'words'> | V<'write'>;
  icon: string;
  text: string;
}) {
  useMusic('thinking');
  return (
    <>
      <Header api={api} d={x} />
      <Writing api={api} x={x}>
        <div class="rp-big-title">
          <Emoji e={icon} size={16} cls="inline" />
        </div>
        <div class="rp-status blink">{text}</div>
      </Writing>
    </>
  );
}

const Words = ({ data: x, api }: Props<'words'>) => (
  <Waiting
    api={api}
    x={x}
    icon="🎲"
    text={api.t(x.words === 'opponent' ? 'rap.words' : 'rap.wordsSelf')}
  />
);
const Write = ({ data: x, api }: Props<'write'>) => (
  <Waiting api={api} x={x} icon="✍️" text={api.t('rap.writing')} />
);

function Prep({ data: d, api }: Props<'prep'>) {
  useOnce(() => {
    api.audio.fadeOutMusic(1);
  });
  return (
    <>
      <Header api={api} d={d} />
      <div class="g-center">
        <div class="rp-big-title rp-pulse">
          <Emoji e="🎙️" size={16} cls="inline" />
        </div>
        <div class="rp-status blink">{api.t('rap.prep')}</div>
      </div>
    </>
  );
}

// ------------------------------------------------------------------- battle

interface Float {
  n: number;
  to: number;
  kind: 'fire' | 'boo';
  left: number;
}

function Battle({ data: x, api }: Props<'battle'>) {
  const { t, audio } = api;
  // reactions: counted here as they come, the view's numbers catch up
  const [counts, setCounts] = useState(() => ({ fire: [...x.fire], boo: [...x.boo] }));
  useLayoutEffect(() => {
    setCounts((c) => ({
      fire: x.fire.map((n, r) => Math.max(c.fire[r] ?? 0, n)),
      boo: x.boo.map((n, r) => Math.max(c.boo[r] ?? 0, n)),
    }));
  }, [x]);
  const [floats, setFloats] = useState<Float[]>([]);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const latest = useRef(x);
  latest.current = x;
  useOnce(() => {
    // the beat starts with the battle: bar 1 is now, the lines fall on whole bars
    audio.stopMusic();
    audio.playMusic(x.battle % 2 ? 'beatDusty' : 'beatStreet');
    audio.setIntensity(0);
    return () => timers.current.forEach(clearTimeout);
  });
  const floatN = useRef(0);
  useGameEvent<Ev>((e) => {
    if (e.e === 'react') {
      const kind = e.kind;
      setCounts((c) => {
        const list = [...c[kind]];
        list[e.to] = (list[e.to] ?? 0) + 1;
        return { ...c, [kind]: list };
      });
      const f: Float = { n: ++floatN.current, to: e.to, kind, left: 10 + Math.random() * 70 };
      setFloats((fs) => [...fs, f]);
      timers.current.push(setTimeout(() => setFloats((fs) => fs.filter((g) => g !== f)), 1800));
      audio.pop();
    }
    if (e.e === 'verse' && e.audio) {
      const bin = atob(e.audio);
      const buf = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
      const at = latest.current.timing[e.i]?.at ?? api.serverNow();
      timers.current.push(
        setTimeout(
          () => {
            audio.playVoice(buf.buffer, 0.45);
          },
          Math.max(0, at - api.serverNow()),
        ),
      );
    }
  });
  return (
    <>
      <Header api={api} d={x}>
        <div class="chip">{t('rap.battle', { n: x.battle, total: x.battles })}</div>
      </Header>
      <div class="rp-topic">{x.topic}</div>
      <div class="rp-stage">
        {x.rappers.map((pid, r) => {
          const p = api.player(pid);
          const on = x.active === r;
          const pose = x.active < 0 ? 'angry' : on ? 'proud' : 'idle';
          return (
            <>
              {r > 0 && <div class="rp-vs">{t('rap.vs')}</div>}
              <div
                class={`rp-rapper${on ? ' active' : x.active >= 0 ? ' dim' : ''}`}
                style={{ '--c': p.color }}
              >
                <div class="rp-fx">
                  {floats
                    .filter((f) => f.to === r)
                    .map((f) => (
                      <span key={f.n} class="rp-float" style={{ left: `${f.left}%` }}>
                        <Emoji e={f.kind === 'fire' ? '🔥' : '🍅'} size={44} />
                      </span>
                    ))}
                </div>
                <div class="rp-spot" />
                <div class="rp-bob">
                  <Avatar p={p} pose={pose} scale={x.rappers.length > 2 ? 5 : 6} />
                </div>
                <div class="rp-name">{p.name}</div>
                <div class="rp-counts">
                  <span>
                    <Emoji e="🔥" size={22} />
                    {String(counts.fire[r] ?? 0)}
                  </span>
                  <span>
                    <Emoji e="🍅" size={22} />
                    {String(counts.boo[r] ?? 0)}
                  </span>
                </div>
              </div>
            </>
          );
        })}
      </div>
      <div class="panel rp-lyrics">
        <Lyrics
          key={x.active}
          api={api}
          rappers={x.rappers}
          verses={x.verses}
          timing={x.timing}
          active={x.active}
          onRhyme={() => api.audio.coin()}
        />
      </div>
    </>
  );
}

// --------------------------------------------------------------------- vote

function Vote({ data: x, api }: Props<'vote'>) {
  const { t, audio } = api;
  useMusic(x.battle % 2 ? 'beatDusty' : 'beatStreet');
  useGameEvent<Ev>((e) => {
    if (e.e === 'vote') audio.blip();
  });
  return (
    <>
      <Header api={api} d={x}>
        <div class="chip">{t('rap.battle', { n: x.battle, total: x.battles })}</div>
      </Header>
      <div class="rp-topic small">{x.topic}</div>
      <div class={x.options.length > 2 ? 'rp-cols three' : 'rp-cols'}>
        {x.options.map((o, i) => {
          const p = api.player(o.pid);
          return (
            <div
              key={o.id}
              class={o.censored ? 'panel rp-col slide-up censored' : 'panel rp-col slide-up'}
              style={{ animationDelay: `${i * 0.15}s`, '--c': p.color }}
            >
              <div class="rp-who">
                <Face p={p} size={40} />
                <span>{p.name}</span>
              </div>
              {o.censored ? (
                <div class="rp-line muted">{t('common.vote.censored')}</div>
              ) : (
                <Verse api={api} bars={o.bars} />
              )}
              {!o.censored && <CensorButton onClick={() => api.game({ a: 'censor', id: o.id })} />}
            </div>
          );
        })}
      </div>
      <VoteFoot api={api} x={x} />
    </>
  );
}

// ------------------------------------------------------------------- result

function Result({ data: d, api }: Props<'result'>) {
  const { t, audio } = api;
  const shown = useVotersIn(d.options, !!d.sweep, 600);
  useOnce(() => audio.fadeOutMusic(1.5));
  return (
    <>
      <Header api={api} d={d}>
        <div class="chip">{t('rap.battle', { n: d.battle, total: d.battles })}</div>
      </Header>
      <div class="rp-topic small">{d.topic}</div>
      <div class={d.options.length > 2 ? 'rp-cols results three' : 'rp-cols results'}>
        {d.options.map((o, i) => {
          const p = api.player(o.pid);
          const won = d.winner === o.pid;
          return (
            <div
              class={`panel rp-col pop-in${won ? ' won' : ''}${o.censored ? ' censored' : ''}`}
              style={{ animationDelay: `${i * 0.2}s`, '--c': p.color }}
            >
              <AnswerAuthor api={api} o={o} won={won} />
              {o.censored ? (
                <div class="rp-line muted">{t('common.vote.censored')}</div>
              ) : (
                <Verse api={api} bars={o.bars} />
              )}
              <div class="rp-badges">
                {o.rhymes ? <span class="chip">{t('rap.rhymes', { n: o.rhymes })}</span> : null}
                <span>
                  <Emoji e="🔥" size={20} />
                  {String(o.fire)}
                </span>
                <span>
                  <Emoji e="🍅" size={20} />
                  {String(o.boo)}
                </span>
              </div>
              <Voters api={api} o={o} shown={shown[i]} />
              {d.sweep === o.pid && <div class="vt-stamp pop-in">{t('rap.micdrop')}</div>}
            </div>
          );
        })}
      </div>
      {d.forfeit ? (
        <div class="vt-note">{t('rap.forfeit')}</div>
      ) : (
        !d.winner && <div class="vt-note">{t('rap.draw')}</div>
      )}
    </>
  );
}
