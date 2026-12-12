import { useComputed, useSignal, type ReadonlySignal } from '@preact/signals';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, useOnce, type ScreenProps } from '/js/ui/screen.js';
import { Emoji, Face, HostIntro, TimerBar, useMount } from '/js/ui/components.js';
import { serverClock } from '/js/ui/time.js';
import { SnapStage, colorOf, type Runner } from './scene.js';
import { PhotoCam } from './photo3d.js';
import { iconCanvas } from './icons.js';
import {
  buildMap,
  PICKUP_SPOTS,
  POINTS,
  type Caught,
  type PhotoInfo,
  type PickupKind,
  type SnapHostEvent,
  type SnapHostView,
  type SnapTypes,
} from '/shared/games/snapshot.js';
import type { HostApi } from '/js/common/api.js';
import { fmtClock } from '/shared/clock.js';

type Api = HostApi<SnapTypes>;
type View = SnapHostView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/snapshot/snapshot.css');

/** how long the points of a photo count up in the slideshow (the server waits 2 s) */
const RATE_ANIM = 1800;

/**
 * TV of Schnappschuss Spektakel: the map of the forest (no players – they are on the phones) with
 * what happens, and a side bar with time, points and the latest photos; at the end the slideshow.
 */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, SnapHostEvent>(
    root,
    api,
    { intro: screen(Intro), field: screen(Field), show: screen(Show) },
    {
      cls: 'snapshot',
      reactions: false,
      keepOut: '.sn-feed',
    },
  );
}

/** A pickup or item in its pixel art (k: pixels per art pixel). */
export function PixelIcon({ kind, k }: { kind: PickupKind; k: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    ref.current!.getContext('2d')!.drawImage(iconCanvas(kind, k), 0, 0);
  }, [kind, k]);
  return <canvas class="sn-icon" width={12 * k} height={12 * k} ref={ref} />;
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  return (
    <HostIntro
      game="snapshot"
      endsAt={d.endsAt}
      music="tension"
      rules={[1, 2, 3, 4, ...(d.pickups.length ? [5] : []), 6].map((n) =>
        t(`snapshot.intro.rule${n}`, { cooldown: d.cooldown }),
      )}
      info={
        <div class="sn-intro-info">
          <div>{t('snapshot.intro.time', { n: d.duration })}</div>
          {d.pickups.length > 0 && (
            <div class="sn-intro-items">
              {d.pickups.map((k) => (
                <span class="sn-intro-item">
                  <PixelIcon kind={k} k={3} />
                  <span>{t(`snapshot.pickup.${k}`)}</span>
                </span>
              ))}
            </div>
          )}
        </div>
      }
    />
  );
}

function runnersOf(api: Api, order: string[]): Runner[] {
  return order.map((pid) => {
    const p = api.player(pid);
    const canvas = (facing: 'front' | 'back') =>
      api.avatarEl(p, { scale: 1, react: false, facing }).querySelector('canvas')!;
    return {
      pid,
      color: colorOf(p.color || '#ff4f9a'),
      name: p.name,
      front: canvas('front'),
      back: canvas('back'),
    };
  });
}

/** The offscreen 3D camera that renders the photos. */
function photoCam(seed: number, runners: Runner[], stage?: SnapStage): PhotoCam {
  return new PhotoCam({
    map: stage?.map ?? buildMap(seed),
    ground: stage?.ground,
    avatars: runners,
  });
}

// ------------------------------------------------------------------ the round

/** Points, photos kept and whom each player has in the album – best first. */
function Board({ api, x }: { api: Api; x: V<'field'> }) {
  const others = x.order.length - 1;
  const rows = [...x.order].sort(
    (a, b) => (x.scores[b] || 0) - (x.scores[a] || 0) || (x.kept[b] || 0) - (x.kept[a] || 0),
  );
  return (
    <div class="sn-board">
      {rows.map((pid) => {
        const p = api.player(pid);
        const got = x.album[pid] || [];
        return (
          <div class="sn-row" key={pid} style={{ '--c': p.color }}>
            <Face p={p} size={28} />
            <div class="sn-name">
              <div>{p.name}</div>
              <div class="sn-album">
                {x.order
                  .filter((o) => o !== pid)
                  .map((o) => (
                    <span
                      class={got.includes(o) ? 'sn-dot on' : 'sn-dot'}
                      style={{ background: got.includes(o) ? api.player(o).color : '' }}
                      title={api.player(o).name}
                    />
                  ))}
                {others > 0 && <span class="muted">{` ${got.length}/${others}`}</span>}
              </div>
            </div>
            <div class="sn-kept">
              {String(x.kept[pid] || 0)}
              <Emoji e="🖼️" size={16} />
            </div>
            <div class="sn-pts">{String(x.scores[pid] || 0)}</div>
          </div>
        );
      })}
    </div>
  );
}

/** A photo in the feed: the polaroid (with who is on it) and who took it. */
interface FeedPhoto {
  p: PhotoInfo;
  pic: HTMLCanvasElement;
  animate: boolean;
}

function Polaroid({ api, f }: { api: Api; f: FeedPhoto }) {
  const { t } = api;
  const { p } = f;
  const by = api.player(p.pid);
  const ref = useMount<HTMLDivElement>(f.pic);
  return (
    <div class={`sn-photo${f.animate ? ' slide-up' : ''}${p.kept ? '' : ' discarded'}`}>
      <div class="sn-polaroid" ref={ref}>
        {p.caught.length > 0 && (
          <div class="sn-snaps">
            {p.caught.map((c) => (
              <div class={c.counted ? 'sn-snap' : 'sn-snap old'}>
                <Face p={api.player(c.pid)} size={20} />
              </div>
            ))}
          </div>
        )}
        {!p.kept && (
          <div class="sn-stamp">
            {p.caught.length ? t('snapshot.board.discarded') : t('snapshot.board.nobody')}
          </div>
        )}
      </div>
      <div class="sn-cap">
        <Face p={by} size={16} />
        <span>{by.name}</span>
        {p.zoom > 1.2 && <b>{`${p.zoom.toFixed(1)}×`}</b>}
      </div>
    </div>
  );
}

const SigText = ({ s, cls }: { s: ReadonlySignal<string>; cls: string }) => (
  <div class={cls}>{s}</div>
);

function Field({ data: x, api }: Props<'field'>) {
  const { t, audio } = api;
  useOnce(() => {
    audio.playMusic('tension');
  });
  const box = useRef<HTMLDivElement>(null);
  const cur = useRef(x);
  cur.current = x;
  const stage = useRef<SnapStage | null>(null);
  const cam = useRef<PhotoCam | null>(null);
  const [feed, setFeed] = useState<FeedPhoto[]>([]);
  const shownPhotos = useRef(new Set(x.photos.map((p) => p.id))).current;

  const addPhoto = (p: PhotoInfo, animate: boolean) => {
    const pic = cam.current!.render(p);
    pic.className = 'sn-pic';
    setFeed((l) => [{ p, pic, animate }, ...l].slice(0, 3));
  };

  useLayoutEffect(() => {
    const s = new SnapStage(box.current!, x.seed);
    stage.current = s;
    const c = photoCam(x.seed, runnersOf(api, x.order), s);
    cam.current = c;
    for (const p of x.photos.slice(-3)) addPhoto(p, false);
    return () => {
      s.destroy();
      c.destroy();
    };
  }, []);
  useLayoutEffect(() => {
    const s = stage.current!;
    s.ready.then(() => s.setPickups(x.pickups));
    if (x.done) audio.fadeOutMusic();
  }, [x]);

  // the clock as text (the timer bar is the big picture)
  const clock = useComputed(() => {
    const c = cur.current;
    return c.done
      ? t('snapshot.board.over')
      : t('snapshot.board.left', { t: fmtClock(c.endsAt - serverClock.value) });
  });

  useGameEvent<SnapHostEvent>((e) => {
    const s = stage.current!;
    if (e.e === 'photo') {
      if (shownPhotos.has(e.id)) return;
      shownPhotos.add(e.id);
      s.ready.then(() => s.snapped(e, colorOf(api.player(e.pid).color || '#ffffff')));
      addPhoto(e, true);
      audio.click();
      audio.pop();
      if (e.kept) audio.coin();
    } else if (e.e === 'pickup') {
      const [px, py] = PICKUP_SPOTS[e.spot];
      s.ready.then(() => {
        s.sparkle(px, py);
        s.label(t(`snapshot.pickup.${e.kind}`), px, py, 0xffe14d);
      });
      audio.blip();
    } else if (e.e === 'boom') {
      s.ready.then(() => s.boom(e.x, e.y, e.respawn));
      audio.knock();
      audio.noise({ t: 0, dur: 0.5, vol: 0.25, hp: 80, lp: 900 });
    } else if (e.e === 'trip') {
      s.ready.then(() => s.trip(e.kind, e.x, e.y));
      if (e.kind === 'banana') audio.whoosh();
      else audio.alarm();
    } else if (e.e === 'throw') audio.whoosh();
  });

  return (
    <div class="sn-wrap">
      <div class="sn-stage" ref={box}>
        <div class={x.done ? 'sn-over' : 'sn-over hidden'}>
          <div class="sn-over-title">{t('snapshot.board.over')}</div>
        </div>
      </div>
      <div class="sn-side">
        <div class="sn-time">
          <SigText s={clock} cls="sn-clock" />
          <TimerBar
            endsAt={x.done ? null : x.endsAt}
            onSecond={(sec) => {
              if (sec <= 10 && sec > 0) audio.tick(sec <= 3);
            }}
          />
        </div>
        <Board api={api} x={x} />
        <div class="sn-feed-title">
          <Emoji e="📸" size={16} cls="inline" />{' '}
          <span class="muted">{t('snapshot.board.latest')}</span>
        </div>
        <div class="sn-feed">
          {feed.map((f) => (
            <Polaroid key={f.p.id} api={api} f={f} />
          ))}
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ the slideshow

function Stars({ n, shown }: { n: number; shown: number }) {
  return (
    <span class="sn-stars">
      {Array.from({ length: 5 }, (_, i) => (
        <span class={`sn-star${i < n ? ' on' : ''}${i < shown ? '' : ' wait'}`}>★</span>
      ))}
    </span>
  );
}

/**
 * One row per player on the photo: base + distance stars + aim stars = points. Each counted
 * player gets an equal slice of the animation (5 + 5 stars); a row re-renders only when its
 * number of shown stars changes.
 */
function RateRow({
  api,
  c,
  slot,
  n,
  progress,
}: {
  api: Api;
  c: Caught;
  slot: number;
  n: number;
  progress: ReadonlySignal<number>;
}) {
  const { t } = api;
  const p = api.player(c.pid);
  const shownStars = useComputed(() => {
    const local = Math.max(0, Math.min(1, progress.value * n - slot));
    return local > 0 ? Math.floor(local * 10.999) : -1;
  }).value;
  const s = Math.max(0, shownStars);
  const dist = Math.min(c.dist, s);
  const aim = Math.min(c.aim, Math.max(0, s - 5));
  return (
    <div class="sn-rate-row">
      <Face p={p} size={30} />
      <span class="sn-rate-name">
        {p.name}
        {c.front && (
          <>
            {' '}
            <Emoji e="👀" size={16} cls="inline" />
          </>
        )}
      </span>
      <span class="sn-rate-part">
        <small>{t('snapshot.show.dist')}</small>
        <Stars n={c.dist} shown={Math.min(5, s)} />
      </span>
      <span class="sn-rate-part">
        <small>{t('snapshot.show.aim')}</small>
        <Stars n={c.aim} shown={Math.max(0, s - 5)} />
      </span>
      <b>{`+${shownStars >= 0 ? POINTS.base + POINTS.level * (dist + aim) : 0}`}</b>
    </div>
  );
}

function RateRows({
  api,
  caught,
  progress,
}: {
  api: Api;
  caught: Caught[];
  progress: ReadonlySignal<number>;
}) {
  const { t } = api;
  const n = caught.filter((c) => c.counted).length || 1;
  let k = 0;
  return (
    <div class="sn-rate">
      {caught.map((c) => {
        if (!c.counted) {
          const p = api.player(c.pid);
          return (
            <div class="sn-rate-row old">
              <Face p={p} size={30} />
              <span class="sn-rate-name">{p.name}</span>
              <span class="muted">{t('snapshot.show.already')}</span>
              <b>+0</b>
            </div>
          );
        }
        return <RateRow api={api} c={c} slot={k++} n={n} progress={progress} />;
      })}
    </div>
  );
}

function Show({ data: x, api }: Props<'show'>) {
  const { t, audio } = api;
  useOnce(() => {
    audio.playMusic('tension');
  });
  const cam = useMemo(() => photoCam(x.seed, runnersOf(api, x.order)), []);
  useEffect(() => () => cam.destroy(), []);
  const pic = useRef<HTMLCanvasElement>(null);
  /** how far the points of the current photo have counted up (0 … 1) */
  const progress = useSignal(1);
  const anim = useRef(0);
  useEffect(() => () => cancelAnimationFrame(anim.current), []);

  const animate = (p: PhotoInfo) => {
    cancelAnimationFrame(anim.current);
    const start = performance.now();
    let lastStars = -1;
    const stepFn = () => {
      const k = Math.min(1, (performance.now() - start) / RATE_ANIM);
      progress.value = k;
      const s = Math.floor(k * 20);
      if (s !== lastStars) {
        lastStars = s;
        audio.tick(false);
      }
      if (k < 1) anim.current = requestAnimationFrame(stepFn);
      else if (p.pts) audio.coin();
    };
    stepFn();
  };

  const shownIdx = useRef(-1);
  useLayoutEffect(() => {
    if (x.final) {
      cancelAnimationFrame(anim.current);
      if (shownIdx.current !== -2) audio.fanfare();
      shownIdx.current = -2;
      return;
    }
    const p = x.photos[x.idx];
    if (!p) return;
    if (x.idx !== shownIdx.current) {
      shownIdx.current = x.idx;
      const c = pic.current!;
      cam.render(p, c);
      c.classList.remove('flash');
      void c.offsetWidth;
      c.classList.add('flash');
      audio.click();
      if (x.stage === 'rate' && !x.paused) animate(p);
      else progress.value = 1;
    } else if (x.stage === 'hold') {
      cancelAnimationFrame(anim.current);
      progress.value = 1;
    }
  }, [x]);

  const order = [...x.order].sort((a, b) => (x.totals[b] || 0) - (x.totals[a] || 0));
  const p = x.photos[x.idx];
  const by = p ? api.player(p.pid) : null;
  return (
    <div class="sn-wrap sn-show">
      <div class="sn-show-main">
        <div class={x.final || !p ? 'sn-big hidden' : 'sn-big'}>
          <div class="sn-big-frame">
            <canvas class="sn-big-pic" ref={pic} />
            <div class={x.paused ? 'sn-paused' : 'sn-paused hidden'}>
              {x.paused && (
                <>
                  <Emoji e="⏸" size={16} cls="inline" />
                  {` ${t('snapshot.show.paused', { name: api.player(x.paused).name })}`}
                </>
              )}
            </div>
          </div>
          <div class="sn-show-head">
            {p && by && !x.final && (
              <>
                <Face p={by} size={30} />
                <span>{t('snapshot.show.by', { name: by.name })}</span>
                <span class="chip">
                  {p.zoom > 1.2 ? (
                    t('snapshot.show.zoom', { z: p.zoom.toFixed(1) })
                  ) : (
                    <Emoji e="📷" size={16} cls="inline" />
                  )}
                </span>
                <span class="muted">
                  {t('snapshot.show.of', { n: x.idx + 1, total: x.photos.length })}
                </span>
              </>
            )}
          </div>
          {p && !x.final ? (
            <RateRows key={x.idx} api={api} caught={p.caught} progress={progress} />
          ) : (
            <div class="sn-rate" />
          )}
        </div>
        <div class={x.final ? 'sn-final' : 'sn-final hidden'}>
          {x.final && (
            <>
              <div class="sn-show-title">{t('snapshot.show.final')}</div>
              <div class="sn-final-list">
                {order.map((pid, i) => {
                  const pl = api.player(pid);
                  return (
                    <div
                      class="sn-final-row slide-up"
                      style={{ '--c': pl.color, animationDelay: `${i * 0.15}s` }}
                    >
                      <span class="sn-rank">{`${i + 1}.`}</span>
                      <Face p={pl} size={44} />
                      <span class="sn-rate-name">{pl.name}</span>
                      <b>{t('snapshot.label', { n: x.totals[pid] || 0 })}</b>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
      <div class="sn-side">
        <div class="sn-show-title">{t('snapshot.show.title')}</div>
        <div class="sn-board">
          {order.map((pid) => {
            const pl = api.player(pid);
            const on = !x.final && x.photos[x.idx]?.pid === pid;
            return (
              <div class={on ? 'sn-row on' : 'sn-row'} key={pid} style={{ '--c': pl.color }}>
                <Face p={pl} size={28} />
                <div class="sn-name">
                  <div>{pl.name}</div>
                </div>
                <div class="sn-pts">{String(x.totals[pid] || 0)}</div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
