import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { useComputed } from '@preact/signals';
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
import { serverClock } from '/js/ui/time.js';
import { PartEl, punchParts, setupParts, splitWords, Verse, type Part } from './lines.js';
import type { GamePart } from '/shared/protocol.js';
import type { HostApi } from '/js/common/api.js';
import type { RapHostView, RapTypes } from '/shared/games/rap.js';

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
    { cls: 'rap', onDestroy: () => api.audio.setIntensity(0), keepOut: '.rp-lyrics, .rp-col' },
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
        <div class="rp-big-title">
          <Emoji e={icon} size={16} cls="inline" />
        </div>
        <div class="rp-status blink">{text}</div>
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

/** A line of the verse on stage: it appears at its bar, word by word. */
function LyricLine({
  api,
  parts,
  cls,
  start,
  lineMs,
  rhyme,
}: {
  api: Api;
  parts: Part[];
  cls: string;
  start: number;
  lineMs: number;
  rhyme: boolean;
}) {
  // words shown (-1: not yet), and whether it is the line being rapped – from the clock
  const shown = useComputed(() => {
    const now = serverClock.value;
    if (now < start) return -1;
    return Math.min(parts.length, Math.floor(((now - start) / (lineMs * 0.75)) * parts.length) + 1);
  });
  const current = useComputed(() => {
    const now = serverClock.value;
    return now >= start && now < start + lineMs;
  });
  const n = shown.value;
  const rhymed = rhyme && n >= parts.length;
  useEffect(() => {
    if (rhymed) api.audio.coin();
  }, [rhymed]);
  return (
    <div
      class={`${cls}${n < 0 ? ' rp-hide' : ''}${current.value ? ' now' : ''}${rhymed ? ' rhymed' : ''}`}
    >
      {parts.map((p, i) => (
        <PartEl p={p} w hide={i >= n} />
      ))}
      {rhymed && <span class="rp-rhyme pop-in">{api.t('rap.rhyme')}</span>}
    </div>
  );
}

/** The verse of rapper `active` on stage (or the call-out of the battle before the first one). */
function Lyrics({ api, x }: { api: Api; x: V<'battle'> }) {
  const { t } = api;
  const tm = x.active >= 0 ? x.timing[x.active] : null;
  const gone = useComputed(() => !!tm && serverClock.value >= tm.at);
  if (x.active < 0 || !tm)
    return (
      <div class="rp-callout pop-in">
        {x.rappers.map((pid, r) => (
          <>
            {r > 0 && <span class="rp-vs">{t('rap.vs')}</span>}
            <span style={{ color: api.player(pid).color }}>{api.player(pid).name}</span>
          </>
        ))}
      </div>
    );
  const v = x.verses[x.active];
  const p = api.player(v.pid);
  return (
    <>
      <div
        class={gone.value ? 'rp-callout pop-in gone' : 'rp-callout pop-in'}
        style={{ color: p.color }}
      >
        <Emoji e="🎤" size={16} cls="inline" />
        {` ${p.name}`}
      </div>
      {v.bars.map((b, k) => (
        <>
          <LyricLine
            api={api}
            parts={splitWords(setupParts(api, b))}
            cls="rp-line rp-setup"
            start={tm.at + k * 2 * tm.lineMs}
            lineMs={tm.lineMs}
            rhyme={false}
          />
          <LyricLine
            api={api}
            parts={splitWords(punchParts(api, b))}
            cls={b.punch ? 'rp-line rp-punch' : 'rp-line rp-punch stutter'}
            start={tm.at + (k * 2 + 1) * tm.lineMs}
            lineMs={tm.lineMs}
            rhyme={b.rhymes}
          />
        </>
      ))}
    </>
  );
}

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
        <Lyrics key={x.active} api={api} x={x} />
      </div>
    </>
  );
}

// --------------------------------------------------------------------- vote

function Vote({ data: x, api }: Props<'vote'>) {
  const { t, audio } = api;
  useOnce(() => {
    audio.playMusic(x.battle % 2 ? 'beatDusty' : 'beatStreet');
  });
  useGameEvent<Ev>((e) => {
    if (e.e === 'vote') audio.blip();
  });
  const done = new Set(x.done);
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
                <div class="rp-line muted">{t('rap.censored')}</div>
              ) : (
                <Verse api={api} bars={o.bars} />
              )}
              {!o.censored && (
                <button
                  class="btn ghost small rp-censor"
                  title={t('rap.censor')}
                  onClick={() => api.game({ a: 'censor', id: o.id })}
                >
                  <Emoji e="🚫" size={16} />
                </button>
              )}
            </div>
          );
        })}
      </div>
      <TimerBar endsAt={x.endsAt} label />
      <div class="rp-foot">
        <DoneFaces players={x.voters.map((pid) => api.player(pid))} done={(pid) => done.has(pid)} />
        <div class="muted rp-count">
          {`${t('rap.votes', { n: x.done.length, total: x.voters.length })}${x.audience ? ` · ${t('rap.audienceVotes', { n: x.audience })}` : ''}`}
        </div>
      </div>
    </>
  );
}

// ------------------------------------------------------------------- result

function Result({ data: d, api }: Props<'result'>) {
  const { t, audio } = api;
  // the voters' faces come in one after the other, then the audience
  const [voters, setVoters] = useState<number[]>(() => d.options.map(() => 0));
  const [audience, setAudience] = useState<boolean[]>(() => d.options.map(() => false));
  useEffect(() => {
    audio.fadeOutMusic(1.5);
    const timers: ReturnType<typeof setTimeout>[] = [];
    d.options.forEach((o, i) => {
      o.voters.forEach((_, k) =>
        timers.push(
          setTimeout(
            () => {
              setVoters((v) => v.map((n, j) => (j === i ? k + 1 : n)));
              audio.blip();
            },
            600 + k * 200,
          ),
        ),
      );
      if (o.audience)
        timers.push(
          setTimeout(
            () => setAudience((a) => a.map((on, j) => on || j === i)),
            700 + o.voters.length * 200,
          ),
        );
    });
    timers.push(setTimeout(() => (d.sweep ? audio.fanfare() : audio.ding()), 1000));
    return () => timers.forEach(clearTimeout);
  }, []);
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
              <div class="rp-author">
                <Avatar
                  p={p}
                  pose={won ? 'laughing' : o.points ? 'happy' : 'disappointed'}
                  scale={2}
                />
                <span>{p.name}</span>
                <b class={o.points ? undefined : 'zero'}>{`+${o.points}`}</b>
              </div>
              {o.censored ? (
                <div class="rp-line muted">{t('rap.censored')}</div>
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
              <div class="rp-voters">
                {o.voters.slice(0, voters[i]).map((v) => (
                  <span class="pop-in">
                    <Face p={api.player(v)} size={34} />
                  </span>
                ))}
                {audience[i] && (
                  <span class="rp-aud">
                    <Emoji e="👀" size={26} />
                    {`×${o.audience}`}
                  </span>
                )}
              </div>
              {d.sweep === o.pid && <div class="rp-stamp pop-in">{t('rap.micdrop')}</div>}
            </div>
          );
        })}
      </div>
      {d.forfeit ? (
        <div class="rp-note">{t('rap.forfeit')}</div>
      ) : (
        !d.winner && <div class="rp-note">{t('rap.draw')}</div>
      )}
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
