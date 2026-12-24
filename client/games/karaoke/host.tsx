import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, useOnce, type ScreenProps, useMusic } from '/js/ui/screen.js';
import {
  Avatar,
  Emoji,
  Face,
  HostIntro,
  Standings,
  TimerBar,
  useMount,
  useWidget,
} from '/js/ui/components.js';
import { Highway, Lyrics, type Trail } from './highway.js';
import { Backing } from './backing.js';
import type { GamePart } from '/shared/protocol.js';
import type { HostApi } from '/js/common/api.js';
import type {
  KaraokeHostView,
  KaraokeTypes,
  LineRating,
  Singer,
  TurnResult,
} from '/shared/games/karaoke.js';

type Api = HostApi<KaraokeTypes>;
type Ev = GamePart<KaraokeTypes, 'hostEvent'>;
type View = KaraokeHostView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
/** The music is loaded on the "ready" screen and keeps playing into the "sing" screen. */
interface Shared {
  backing: Backing | null;
  key: string;
}
type Props<S extends View['screen']> = ScreenProps<V<S>, Api> & { shared: Shared };

useCss('/games/karaoke/karaoke.css');

export const PART_COLORS = ['#3ee0d0', '#ff4f9a'];

/** TV of "Karaoke". */
export function mount(root: HTMLElement, api: Api) {
  const shared: Shared = { backing: null, key: '' };
  const withShared =
    <S extends View['screen']>(C: (p: Props<S>) => preact.JSX.Element) =>
    (p: ScreenProps<V<S>, Api>) => <C {...p} shared={shared} />;
  return screenRouter<View, Api, Ev>(
    root,
    api,
    {
      intro: screen(Intro),
      ready: screen(withShared(Ready)),
      sing: screen(withShared(Sing)),
      rate: screen(Rate),
      result: screen(Result),
    },
    {
      cls: 'karaoke',
      onDestroy: () => {
        shared.backing?.stop();
        shared.backing = null;
      },
    },
  );
}

/** "Brummbär" … "Superstar" for a pitch score. */
export function rankName(t: Api['t'], score: number) {
  return t(`karaoke.ranks.r${Math.min(4, Math.floor(score / 2000))}`);
}

function Intro({ data: d, api }: ScreenProps<V<'intro'>, Api>) {
  const { t } = api;
  const rules =
    d.judge === 'audience'
      ? [t('karaoke.intro.rule1'), t(`karaoke.intro.${d.mode}`), t('karaoke.intro.audience')]
      : [t('karaoke.intro.rule1'), t('karaoke.intro.rule2'), t(`karaoke.intro.${d.mode}`)];
  return (
    <HostIntro game="karaoke" endsAt={d.endsAt} rules={rules} info={t(`karaoke.modes.${d.mode}`)} />
  );
}

function SongHead({ api, d }: { api: Api; d: V<'ready' | 'sing' | 'rate' | 'result'> }) {
  const { t } = api;
  return (
    <div class="k-head">
      <div class="chip round">
        {t('karaoke.turnOf', { round: d.round, turn: d.turn, turns: d.turns })}
      </div>
      <div class="k-song">
        <b>{d.song.title}</b>
        <span class="muted">{` – ${d.song.artist}`}</span>
      </div>
      {!d.song.audio && <div class="chip">{t('karaoke.melody')}</div>}
    </div>
  );
}

function SingerCard({ api, s, children }: { api: Api; s: Singer; children?: ComponentChildren }) {
  const p = api.player(s.pid);
  return (
    <div class={`k-singer part${s.part}`} data-pid={s.pid}>
      <Avatar p={p} pose="happy" scale={4} />
      <div class="k-name">{p.name}</div>
      {children}
    </div>
  );
}

/** Loads the music for the turn (once per turn, also on a reconnect in the middle). */
function backingFor(
  shared: Shared,
  d: V<'ready' | 'sing'>,
  parts: V<'sing'>['parts'] | null,
  vocals: number,
) {
  const key = `${d.turn}`;
  if (shared.key !== key || !shared.backing) {
    shared.backing?.stop();
    shared.backing = new Backing(d.song, parts || [], vocals);
    shared.key = key;
    shared.backing.prepare();
  }
  const b = shared.backing;
  if (parts) b.parts = parts;
  b.vocals = vocals;
  return b;
}

function Ready({ data: x, api, shared }: Props<'ready'>) {
  const { t, audio } = api;
  useMusic('thinking');
  useState(() => backingFor(shared, x, null, 0.8));
  useGameEvent<Ev>((e) => {
    if (e.e === 'ready') audio.blip();
  });
  return (
    <div class="k-ready center-screen">
      <SongHead api={api} d={x} />
      <h2 class="k-nextup">{t('karaoke.nextUp')}</h2>
      <div class="k-singers">
        {x.singers.map((s) => (
          <SingerCard api={api} s={s}>
            <div class="k-ready-state">
              {(x.singers.length > 1 || x.mode === 'duet') && (
                <span class="chip">{t('karaoke.part', { n: s.part + 1 })}</span>
              )}
              {s.ready ? (
                <span class="k-ok">{s.mic && <Emoji e="🎤" size={16} cls="inline" />}✔</span>
              ) : (
                <span class="muted blink">…</span>
              )}
            </div>
          </SingerCard>
        ))}
      </div>
      <div class="muted k-sitout">
        {x.sitOut ? t('karaoke.sitOut', { name: api.player(x.sitOut).name }) : ''}
      </div>
      <div class="muted blink">{t('karaoke.getReady')}</div>
      <TimerBar endsAt={x.endsAt} />
    </div>
  );
}

/** "Perfekt!" over a singer: a new element each time, so the animation starts over. */
interface Pop {
  n: number;
  text: string;
  rating: LineRating;
}

function Sing({ data: d, api, shared }: Props<'sing'>) {
  const { t, audio } = api;
  const [backing] = useState(() => backingFor(shared, d, d.parts, d.vocals));
  const lanes = d.parts.length > 1 && d.singers.some((s) => s.part === 1) ? [0, 1] : [0];
  const highway = useWidget(() => new Highway(d.parts, { lanes, colors: PART_COLORS, tol: 1 }));
  const lyrics = useWidget(() => lanes.map((p) => new Lyrics(d.parts[p], `kl.part${p}`)));
  const trails = useWidget(
    () =>
      new Map<string, Trail>(
        d.singers.map((s) => [
          s.pid,
          { part: s.part, color: api.player(s.pid).color || PART_COLORS[s.part], frames: [] },
        ]),
      ),
  );
  const [scores, setScores] = useState<Record<string, number>>({});
  const [pops, setPops] = useState<Record<string, Pop>>({});
  const [blocked, setBlocked] = useState<(() => void) | null>(null);
  const stage = useMount<HTMLDivElement>(highway.el);
  const lyricsBox = useRef<HTMLDivElement>(null);
  const count = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    lyricsBox.current!.append(...lyrics.map((l) => l.el));
  }, []);
  // a layout effect: its cleanup runs while the screen still stands – the one of a plain effect only
  // after the next frame, when the refs are gone and the loop would draw once more
  useLayoutEffect(() => {
    backing.onBlocked = (retry) => setBlocked(() => retry);
    backing.start(d.startAt);
    let raf = 0;
    const first = d.parts.flat()[0]?.t ?? d.song.from;
    const singing = [...trails.values()];
    let shown = '';
    const loop = () => {
      const now = backing.now(d.startAt);
      const left = Math.ceil((first - now) / 1000);
      const text = left > 0 && left <= 3 ? String(left) : '';
      if (text !== shown) count.current!.textContent = shown = text;
      highway.render(now, singing);
      for (const l of lyrics) l.render(now);
      raf = requestAnimationFrame(loop);
    };
    loop();
    return () => {
      cancelAnimationFrame(raf);
      // the music stops when the turn is over
      shared.backing?.stop();
      shared.backing = null;
    };
  }, []);
  const popN = useRef(0);
  useGameEvent<Ev>((e) => {
    if (e.e === 'pitch') {
      const tr = trails.get(e.pid);
      if (tr) tr.frames.push(...e.f);
    } else if (e.e === 'line') {
      if (!trails.has(e.pid)) return;
      setScores((s) => ({ ...s, [e.pid]: e.score }));
      const pop = { n: ++popN.current, text: t(`karaoke.rating.${e.rating}`), rating: e.rating };
      setPops((p) => ({ ...p, [e.pid]: pop }));
      if (e.rating === 'perfect') audio.ding();
    }
  });
  return (
    <>
      <div class="k-sing">
        <SongHead api={api} d={d} />
        <div class="k-live">
          {d.singers.map((s) => {
            const p = api.player(s.pid);
            const pop = pops[s.pid];
            return (
              <div class={`k-live-singer part${s.part}`}>
                <Face p={p} size={40} />
                <div class="k-live-name">{p.name}</div>
                <div class="k-live-score">
                  {scores[s.pid] != null ? (
                    api.fmt(scores[s.pid])
                  ) : s.mic ? (
                    '0'
                  ) : (
                    <>
                      <Emoji e="🎤" size={16} cls="inline" />✖
                    </>
                  )}
                </div>
                {pop ? (
                  <div key={pop.n} class={`k-pop ${pop.rating} show`}>
                    {pop.text}
                  </div>
                ) : (
                  <div class="k-pop" />
                )}
              </div>
            );
          })}
        </div>
        <div class="k-stage" ref={stage}>
          <div class="k-count" ref={count} />
        </div>
        <div class="k-lyrics" ref={lyricsBox} />
      </div>
      {blocked && (
        <button
          class="btn yellow big k-play"
          onClick={() => {
            blocked();
            setBlocked(null);
          }}
        >
          ▶
        </button>
      )}
    </>
  );
}

function Stars({ n, size = 'big' }: { n: number | null; size?: string }) {
  if (n == null) return null;
  const full = Math.round(n);
  return (
    <div class={`k-stars ${size}`}>
      {'★'.repeat(full) + '☆'.repeat(5 - full)}
      <span class="k-stars-n">{n.toFixed(1).replace('.', ',')}</span>
    </div>
  );
}

function Rate({ data: x, api }: ScreenProps<V<'rate'>, Api>) {
  const { t } = api;
  useMusic('thinking');
  return (
    <div class="k-rate center-screen">
      <SongHead api={api} d={x} />
      <h1 class="k-rate-title">{t('karaoke.rateTitle')}</h1>
      <div class="k-singers">
        {x.singers.map((s) => (
          <SingerCard api={api} s={s} />
        ))}
      </div>
      <div class="k-big-stars">★ ★ ★ ★ ★</div>
      <div class="k-voted">{t('karaoke.voted', { n: x.voted, m: x.voters })}</div>
      <TimerBar endsAt={x.endsAt} label />
    </div>
  );
}

function ResultCard({ api, r, judge }: { api: Api; r: TurnResult; judge: V<'result'>['judge'] }) {
  const { t } = api;
  const p = api.player(r.pid);
  return (
    <div class={`k-res part${r.part} pop-in`}>
      <Avatar
        p={p}
        pose={r.points >= 7000 ? 'proud' : r.points >= 4000 ? 'happy' : 'sad'}
        scale={5}
      />
      <div class="k-name">{p.name}</div>
      {r.pitch != null && (
        <div class="k-res-pitch">
          <div class="k-res-label">{t('karaoke.pitch')}</div>
          <div class="k-meter">
            <div class="k-meter-fill" style={{ '--w': `${r.pitch / 100}%` }} />
          </div>
          <div class="k-res-num">{api.fmt(r.pitch)}</div>
          <div class="k-rank">{rankName(t, r.pitch)}</div>
        </div>
      )}
      {judge !== 'pitch' && (
        <div class="k-res-stars">
          <div class="k-res-label">{t('karaoke.stars')}</div>
          {r.stars != null ? <Stars n={r.stars} /> : <span class="muted">–</span>}
        </div>
      )}
      <div class="k-res-points">{t('karaoke.points', { n: api.fmt(r.points) })}</div>
    </div>
  );
}

function Result({ data: d, api }: ScreenProps<V<'result'>, Api>) {
  const { audio } = api;
  useOnce(() => {
    const best = Math.max(0, ...d.results.map((r) => r.points));
    if (best >= 7000) audio.win();
    else audio.ding();
  });
  return (
    <div class="k-result">
      <SongHead api={api} d={d} />
      <div class="k-res-row">
        {d.results.map((r) => (
          <ResultCard api={api} r={r} judge={d.judge} />
        ))}
      </div>
      <Standings api={api} standings={d.scores} label={(s) => api.fmt(s)} />
    </div>
  );
}
