import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { serverNow } from '/js/common/ws.js';
import { mic, type MicFrame } from '/js/common/mic.js';
import { noteName, pitchDistance, foldToOctave } from '/shared/pitch.js';
import { screen, type ScreenProps, useAttention, useGameEvent } from '/js/ui/screen.js';
import {
  Emoji,
  Face,
  PlayerIntro,
  PlayerMessage,
  TimerBar,
  useMount,
  useWidget,
} from '/js/ui/components.js';
import { Highway, Lyrics, type Trail } from './highway.js';
import type { GamePart } from '/shared/protocol.js';
import type { PlayerApi } from '/js/common/api.js';
import type { KaraokePlayerView, KaraokeTypes, KNote, LineRating } from '/shared/games/karaoke.js';

type Api = PlayerApi<KaraokeTypes>;
type Ev = GamePart<KaraokeTypes, 'playerEvent'>;
type View = KaraokePlayerView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/karaoke/karaoke.css');

const PART_COLORS = ['#3ee0d0', '#ff4f9a'];
const TOL = { easy: 1.6, medium: 1, hard: 0.6 };
const SEND_MS = 100;

/** Phone of "Karaoke": the microphone of the singers, the star rating of everybody else. */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    {
      intro: screen(Intro),
      ready: screen(Ready),
      sing: screen(Sing),
      rate: screen(Rate),
      result: screen(Result),
    },
    { cls: 'karaoke-p', fallback: screen(Wait) },
  );
}

function Wait({ api }: ScreenProps<View, Api>) {
  return <PlayerMessage text={api.t('common.wait')} />;
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  const rules =
    d.judge === 'audience'
      ? [t(`karaoke.intro.${d.mode}`), t('karaoke.intro.audience')]
      : [t('karaoke.intro.rule1'), t('karaoke.intro.rule2'), t(`karaoke.intro.${d.mode}`)];
  return <PlayerIntro game="karaoke" rules={rules} />;
}

function SongLine({ d }: { d: V<'ready' | 'sing' | 'rate' | 'result'> }) {
  return (
    <div class="kp-song">
      <b>{d.song.title}</b>
      <div class="muted">{d.song.artist}</div>
    </div>
  );
}

function Faces({ api, d, size }: { api: Api; d: { singers: { pid: string }[] }; size: number }) {
  return (
    <div class="kp-faces">
      {d.singers.map((s) => (
        <Face p={api.player(s.pid)} size={size} />
      ))}
    </div>
  );
}

/** Live microphone check: the note you sing and a level meter. */
function MicCheck({ api }: { api: Api }) {
  const note = useRef<HTMLDivElement>(null);
  const level = useRef<HTMLDivElement>(null);
  // (a layout effect: a plain effect's cleanup runs after the next frame, when the refs are gone)
  useLayoutEffect(
    () =>
      mic.listen((f) => {
        level.current!.style.width = `${Math.min(100, f.rms * 600)}%`;
        if (f.midi != null) note.current!.textContent = noteName(f.midi);
      }),
    [],
  );
  return (
    <div class="panel kp-check">
      <div class="muted">{api.t('karaoke.player.micCheck')}</div>
      <div class="kp-note" ref={note}>
        –
      </div>
      <div class="kp-level">
        <div class="kp-level-fill" ref={level} />
      </div>
    </div>
  );
}

function Ready({ data: x, api }: Props<'ready'>) {
  const { t, vibrate } = api;
  const singer = x.role === 'singer';
  const ready = singer && x.ready;
  // 📳 your turn to sing
  useEffect(() => {
    if (singer) api.attention(ready ? null : { key: `${x.key}:sing`, turn: true });
  }, [singer, ready, x.key]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (x.role === 'wait') {
    const names = x.singers.map((s) => api.player(s.pid).name).join(' & ');
    return (
      <div class="p-center">
        <Faces api={api} d={x} size={56} />
        <div class="qp-big">{t('karaoke.player.waitFor', { names })}</div>
        <SongLine d={x} />
        {x.sitOut && <div class="panel kp-sitout">{t('karaoke.player.sitOut')}</div>}
      </div>
    );
  }
  const partner = x.singers.find((s) => s.pid !== api.me()?.id);
  const send = (withMic: boolean) => {
    vibrate(20);
    api.send({ a: 'ready', mic: withMic });
  };
  let rest;
  if (x.ready)
    rest = (
      <>
        <div class="big blink">{t('karaoke.player.ready')}</div>
        {mic.status === 'on' && <MicCheck api={api} />}
      </>
    );
  else if (!x.usesMic)
    rest = (
      <button class="btn yellow big block" onClick={() => send(false)}>
        {t('karaoke.player.letsGo')}
      </button>
    );
  else {
    const status = mic.check();
    rest = (
      <>
        {status !== 'insecure' && status !== 'unsupported' && (
          <button
            class="btn yellow big block"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const s = await mic.start();
              if (s === 'on') send(true);
              else {
                setBusy(false);
                setErr(
                  t(s === 'insecure' ? 'karaoke.player.micInsecure' : 'karaoke.player.micDenied'),
                );
              }
            }}
          >
            <Emoji e="🎤" size={22} />
            {t('karaoke.player.micOn')}
          </button>
        )}
        <div class="kp-err">
          {err ?? (status === 'insecure' ? t('karaoke.player.micInsecure') : '')}
        </div>
        <button class="btn ghost block" onClick={() => send(false)}>
          {t('karaoke.player.noMic')}
        </button>
      </>
    );
  }
  return (
    <div class="p-center kp-ready">
      <Emoji e="🎤" size={64} />
      <div class="qp-big">{t('karaoke.player.yourTurn')}</div>
      <SongLine d={x} />
      {x.mode === 'duet' && partner && (
        <div class="chip">
          {t('karaoke.player.duetWith', { name: api.player(partner.pid).name })}
        </div>
      )}
      {x.mode !== 'stage' && (
        <div class={`chip kp-part part${x.part}`}>
          {t('karaoke.player.yourPart', { n: x.part + 1 })}
        </div>
      )}
      {rest}
    </div>
  );
}

/** Keeps the screen on while singing (where supported). */
function wakeLock(): () => void {
  let lock: { release(): Promise<void> } | null = null;
  const nav = navigator as Navigator & {
    wakeLock?: { request(type: 'screen'): Promise<{ release(): Promise<void> }> };
  };
  nav.wakeLock
    ?.request('screen')
    .then((l) => {
      lock = l;
    })
    .catch(() => {});
  return () => {
    lock?.release().catch(() => {});
  };
}

function Sing({ data: d, api }: Props<'sing'>) {
  const { t } = api;
  if (d.role === 'listen')
    return (
      <div class="p-center">
        <Faces api={api} d={d} size={64} />
        <SongLine d={d} />
        <div class="big">
          {t(d.judge === 'pitch' ? 'karaoke.player.listenPitch' : 'karaoke.player.listen')}
        </div>
      </div>
    );
  return <Singing d={d} api={api} />;
}

function Singing({ d: me, api }: { d: Extract<V<'sing'>, { role: 'singer' }>; api: Api }) {
  const { t } = api;
  const highway = useWidget(
    () =>
      new Highway([me.lines], {
        lanes: [0],
        colors: [PART_COLORS[me.part] || PART_COLORS[0]],
        tol: TOL[me.difficulty],
        ahead: 3000,
      }),
  );
  const lyrics = useWidget(() => new Lyrics(me.lines, 'kl.kp-lyrics'));
  const stage = useMount<HTMLDivElement>(highway.el);
  const box = useMount<HTMLDivElement>(lyrics.el, true);
  const hint = useRef<HTMLDivElement>(null);
  const [score, setScore] = useState<number | null>(null);
  const [pop, setPop] = useState<{ n: number; text: string; rating: LineRating } | null>(null);
  // a layout effect: its cleanup runs while the screen still stands (see MicCheck)
  useLayoutEffect(() => {
    const release = wakeLock();
    const trail: Trail = { part: 0, color: '#ffffff', frames: [] };
    const notes: KNote[] = me.lines.flatMap((l) => l.n);
    const songMs = (serverTime: number) => me.song.from + (serverTime - me.startAt);
    // pitch frames → server every 100 ms
    let queue: number[] = [];
    let lastT = -Infinity;
    const off = me.mic
      ? mic.listen((f: MicFrame) => {
          const t0 = Math.round(songMs(serverNow() - (performance.now() - f.at)));
          if (t0 <= lastT || t0 < me.song.from || t0 > me.song.to) return;
          lastT = t0;
          const m10 = f.midi != null ? Math.round(f.midi * 10) : 0;
          queue.push(t0, m10);
          trail.frames.push(t0, m10);
        })
      : () => {};
    const flush = setInterval(() => {
      if (!queue.length) return;
      api.send({ a: 'pitch', f: queue });
      queue = [];
    }, SEND_MS);
    let raf = 0;
    let shown = '';
    const loop = () => {
      const now = songMs(serverNow());
      highway.render(now, [trail]);
      lyrics.render(now);
      // "höher / tiefer": compare the last sung pitch with the current note
      const n = notes.find(
        (x) => x.t <= now && now < x.t + x.d && x.k !== 'f' && x.k !== 'r' && x.k !== 'R',
      );
      const f = trail.frames;
      const last = f.length ? f[f.length - 1] / 10 : 0;
      let text = '';
      let cls = '';
      if (n && last && now - f[f.length - 2] < 300) {
        const folded = foldToOctave(last, n.p);
        const dist = pitchDistance(last, n.p);
        text =
          dist <= TOL[me.difficulty]
            ? '✔'
            : folded < n.p
              ? `▲ ${t('karaoke.player.higher')}`
              : `▼ ${t('karaoke.player.lower')}`;
        cls = dist <= TOL[me.difficulty] ? 'ok' : 'off';
      }
      if (text !== shown) {
        hint.current!.textContent = shown = text;
        hint.current!.className = `kp-hint ${cls}`;
      }
      raf = requestAnimationFrame(loop);
    };
    loop();
    return () => {
      off();
      clearInterval(flush);
      if (queue.length) api.send({ a: 'pitch', f: queue });
      cancelAnimationFrame(raf);
      release();
    };
  }, []);
  const popN = useRef(0);
  useGameEvent<Ev>((e) => {
    if (e.e !== 'line') return;
    setScore(e.score);
    setPop({ n: ++popN.current, text: t(`karaoke.rating.${e.rating}`), rating: e.rating });
    if (e.rating === 'perfect') api.vibrate([20, 40, 20]);
  });
  return (
    <div class="kp-sing" ref={box}>
      <div class="kp-top">
        <SongLine d={me} />
        <div class="kp-score">
          {score != null ? api.fmt(score) : me.mic ? '0' : t('karaoke.player.noMicHint')}
        </div>
      </div>
      <div class="kp-stage" ref={stage}>
        <div class="kp-hint" ref={hint} />
        {pop ? (
          <div key={pop.n} class={`k-pop ${pop.rating} show`}>
            {pop.text}
          </div>
        ) : (
          <div class="k-pop" />
        )}
      </div>
    </div>
  );
}

function Rate({ data: x, api }: Props<'rate'>) {
  const { t, vibrate } = api;
  const singing = x.singers.some((s) => s.pid === api.me()?.id);
  // the audience shares one view, so the own vote is remembered here
  const [picked, setPicked] = useState<number | null>(x.role === 'rater' ? x.stars : null);
  const mine = (x.role === 'rater' && x.stars != null ? x.stars : null) ?? picked;
  const owes = x.role === 'rater' && mine == null;
  useAttention(api, owes ? { key: x.key, endsAt: x.endsAt } : null);
  if (x.role === 'wait')
    return (
      <div class="p-center">
        <SongLine d={x} />
        <div class="big blink">{t(singing ? 'karaoke.player.rateWait' : 'common.wait')}</div>
        <TimerBar endsAt={x.endsAt} />
      </div>
    );
  return (
    <div class="p-center kp-rate">
      <Faces api={api} d={x} size={56} />
      <SongLine d={x} />
      <div class="qp-big">{t('karaoke.player.rate')}</div>
      <div class="kp-stars">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            class={mine != null && n <= mine ? 'kp-star on' : 'kp-star'}
            onClick={() => {
              vibrate(15);
              setPicked(n);
              api.send({ a: 'rate', stars: n });
            }}
          >
            ★
          </button>
        ))}
      </div>
      <div class="muted">{mine != null ? t('karaoke.player.rated', { n: mine }) : ''}</div>
      {x.weight > 1 && <div class="chip">{t('karaoke.player.sitOut')}</div>}
      <TimerBar endsAt={x.endsAt} />
    </div>
  );
}

function Result({ data: d, api }: Props<'result'>) {
  const { t } = api;
  return (
    <div class="p-center">
      <SongLine d={d} />
      <div class="kp-faces">
        {d.results.map((r) => (
          <div class="kp-res">
            <Face p={api.player(r.pid)} size={56} />
            {r.pitch != null && (
              <div>
                <Emoji e="🎯" size={16} cls="inline" />
                {` ${api.fmt(r.pitch)}`}
              </div>
            )}
            {r.stars != null && <div>{`★ ${r.stars.toFixed(1).replace('.', ',')}`}</div>}
            <div class="kp-res-pts">{`+${api.fmt(r.points)}`}</div>
          </div>
        ))}
      </div>
      {d.mine != null && (
        <div class="panel">
          <div class="muted">{t('karaoke.player.yourPoints')}</div>
          <div class="qp-big">{`+${api.fmt(d.mine)}`}</div>
        </div>
      )}
    </div>
  );
}
