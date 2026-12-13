import { useComputed, useSignal, type ReadonlySignal } from '@preact/signals';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, useOnce, type ScreenProps } from '/js/ui/screen.js';
import { Emoji, Face, HostIntro, TimerBar, useMount } from '/js/ui/components.js';
import { serverClock } from '/js/ui/time.js';
import { MapView, colorOf } from './map.js';
import { TvStage } from './tv3d.js';
import { fitGrid } from '/js/common/3d/index.js';
import type { Look as AvatarLook } from '/js/common/pixel.js';
import { PhotoCam } from './photo3d.js';
import { iconCanvas } from './icons.js';
import {
  buildMap,
  PICKUP_SPOTS,
  POINTS,
  STATUS_MS,
  type Caught,
  type PhotoInfo,
  type Pickup,
  type PickupKind,
  type SnapMap,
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
 * TV of Schnappschuss Spektakel: every player's view of the forest side by side (tv3d.ts), and a
 * side bar with time, points and the latest photos; at the end the slideshow. The map from above
 * is a preview only (the intro).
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
      aside={<MapPreview seed={d.seed} pickups={previewPickups(d.pickups)} />}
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

function runnersOf(api: Api, order: string[]): { pid: string; look: AvatarLook }[] {
  return order.map((pid) => ({ pid, look: api.player(pid) }));
}

/** The offscreen 3D camera that renders the photos. */
function photoCam(
  seed: number,
  avatars: { pid: string; look: AvatarLook }[],
  map?: SnapMap,
): PhotoCam {
  return new PhotoCam({ map: map ?? buildMap(seed), avatars });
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

/**
 * The map of a seed from above with its pickups – a preview (the intro now, the choice of a map in
 * the lobby later).
 */
export function MapPreview({ seed, pickups = [] }: { seed: number; pickups?: Pickup[] }) {
  const box = useRef<HTMLDivElement>(null);
  const view = useRef<MapView | null>(null);
  useLayoutEffect(() => {
    const v = new MapView(box.current!, seed);
    view.current = v;
    return () => v.destroy();
  }, [seed]);
  useLayoutEffect(() => {
    const v = view.current!;
    v.ready.then(() => v.setPickups(pickups));
  }, [pickups]);
  return <div class="sn-map" ref={box} />;
}

/** The pickups of a game spread over the spots (the preview shows where things will lie). */
function previewPickups(kinds: PickupKind[]): Pickup[] {
  return kinds.length
    ? PICKUP_SPOTS.map((_, spot) => ({ spot, kind: kinds[spot % kinds.length] }))
    : [];
}

/** One player's view: the canvas of the TvStage, their name and points, what they are doing. */
function ViewCell({
  api,
  pid,
  canvas,
  score,
  kept,
  cellRef,
}: {
  api: Api;
  pid: string;
  canvas: HTMLCanvasElement;
  score: number;
  kept: number;
  cellRef: (el: HTMLDivElement | null) => void;
}) {
  const p = api.player(pid);
  const holder = useMount<HTMLDivElement>(canvas);
  return (
    <div class="sn-cell" style={{ '--c': p.color }} ref={cellRef}>
      <div class="sn-cell-pic" ref={holder} />
      <div class="sn-cell-frame">
        <div class="sn-corner tl" />
        <div class="sn-corner tr" />
        <div class="sn-corner bl" />
        <div class="sn-corner br" />
        <div class="sn-cross" />
        <div class="sn-cell-zoom" />
      </div>
      <div class="sn-cell-flash" />
      <div class="sn-cell-down">
        <div class="sn-down-title">{api.t('snapshot.player.down')}</div>
        <div class="sn-cell-count" />
      </div>
      <div class="sn-cell-tag">
        <Face p={p} size={26} />
        <span class="sn-cell-name">{p.name}</span>
        <span class="sn-cell-pts">{String(score)}</span>
        <span class="sn-cell-kept">
          {String(kept)}
          <Emoji e="🖼️" size={14} />
        </span>
      </div>
      <div class="sn-cell-status" />
    </div>
  );
}

function Field({ data: x, api }: Props<'field'>) {
  const { t, audio } = api;
  useOnce(() => {
    audio.playMusic('tension');
  });
  const views = useRef<HTMLDivElement>(null);
  const cur = useRef(x);
  cur.current = x;
  const map = useMemo(() => buildMap(x.seed), []);
  const stage = useMemo(
    () =>
      new TvStage({
        map,
        order: x.order,
        serverNow: api.serverNow,
        runners: x.order.map((pid) => {
          const p = api.player(pid);
          return { pid, name: p.name, color: colorOf(p.color || '#ff4f9a'), look: p };
        }),
      }),
    [],
  );
  const cam = useRef<PhotoCam | null>(null);
  const cells = useRef<(HTMLDivElement | null)[]>([]);
  const [feed, setFeed] = useState<FeedPhoto[]>([]);
  const shownPhotos = useRef(new Set(x.photos.map((p) => p.id))).current;

  const addPhoto = (p: PhotoInfo, animate: boolean) => {
    const pic = cam.current!.render(p);
    pic.className = 'sn-pic';
    setFeed((l) => [{ p, pic, animate }, ...l].slice(0, 3));
  };

  useLayoutEffect(() => {
    const c = photoCam(x.seed, runnersOf(api, x.order), map);
    cam.current = c;
    for (const p of x.photos.slice(-3)) addPhoto(p, false);
    // the grid: as big as the views fit (16:9 each)
    const box = views.current!;
    const fit = () => {
      const g = fitGrid(x.order.length, box.clientWidth, box.clientHeight, 16 / 9, 8);
      box.style.setProperty('--cols', String(g.cols));
      box.style.setProperty('--cw', `${Math.floor(g.w)}px`);
      box.style.setProperty('--ch', `${Math.floor(g.h)}px`);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    // what every player does right now: classes and texts on their cell (no re-render per frame)
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      stage.looks.forEach((l, i) => {
        const el = cells.current[i];
        if (!el || !l) return;
        const aim = l.zoom > 1.02 && l.status !== 'down';
        el.classList.toggle('aim', aim);
        el.classList.toggle('dazzled', l.dazzled);
        el.classList.toggle('down', l.status === 'down');
        el.dataset.status = l.status ?? '';
        const zoom = el.querySelector<HTMLElement>('.sn-cell-zoom')!;
        const zt = aim && l.zoom > 1.05 ? `${l.zoom.toFixed(1)}×` : '';
        if (zoom.textContent !== zt) zoom.textContent = zt;
        const st = el.querySelector<HTMLElement>('.sn-cell-status')!;
        const stt = l.status && l.status !== 'down' ? t(`snapshot.status.${l.status}`) : '';
        if (st.textContent !== stt) st.textContent = stt;
        if (l.status === 'down') {
          const n = String(Math.max(1, Math.ceil(STATUS_MS.down / 1000 - (l.downT ?? 0))));
          const cnt = el.querySelector<HTMLElement>('.sn-cell-count')!;
          if (cnt.textContent !== n) cnt.textContent = n;
        }
      });
    };
    loop();
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      stage.destroy();
      c.destroy();
    };
  }, []);
  useLayoutEffect(() => {
    stage.setPickups(x.pickups);
    if (x.done) audio.fadeOutMusic();
  }, [x]);

  /** a quick white flash over a player's view (their shutter, or a flash in their face) */
  const flashCell = (pid: string, cls: string) => {
    const el = cells.current[x.order.indexOf(pid)];
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  };

  // the clock as text (the timer bar is the big picture)
  const clock = useComputed(() => {
    const c = cur.current;
    return c.done
      ? t('snapshot.board.over')
      : t('snapshot.board.left', { t: fmtClock(c.endsAt - serverClock.value) });
  });

  useGameEvent<SnapHostEvent>((e, now) => {
    if (e.e === 'tick') stage.push(e.s, e.g, now);
    else if (e.e === 'photo') {
      if (shownPhotos.has(e.id)) return;
      shownPhotos.add(e.id);
      stage.flash(e.pid);
      flashCell(e.pid, 'shutter');
      for (const c of e.caught) flashCell(c.pid, 'snapped');
      addPhoto(e, true);
      audio.click();
      audio.pop();
      if (e.kept) audio.coin();
    } else if (e.e === 'pickup') audio.blip();
    else if (e.e === 'boom') {
      stage.boom(e.x, e.y);
      for (const pid of e.hits) flashCell(pid, 'hit');
      audio.knock();
      audio.noise({ t: 0, dur: 0.7, vol: 0.3, hp: 60, lp: 900 });
    } else if (e.e === 'respawn') {
      stage.respawn(e.pid, e.x, e.y);
      audio.blip();
    } else if (e.e === 'trip') {
      if (e.kind === 'banana') audio.whoosh();
      else audio.alarm();
    } else if (e.e === 'throw') audio.whoosh();
  });

  return (
    <div class="sn-wrap sn-field">
      <div class="sn-views" ref={views}>
        {x.order.map((pid, i) => (
          <ViewCell
            key={pid}
            api={api}
            pid={pid}
            canvas={stage.canvases[i]}
            score={x.scores[pid] || 0}
            kept={x.kept[pid] || 0}
            cellRef={(el) => (cells.current[i] = el)}
          />
        ))}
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
