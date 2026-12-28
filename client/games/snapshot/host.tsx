import { useComputed, useSignal, type ReadonlySignal } from '@preact/signals';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, type ScreenProps, useMusic } from '/js/ui/screen.js';
import { Emoji, Face, HostIntro, TimerBar, useMount, useWidget } from '/js/ui/components.js';
import { serverClock } from '/js/ui/time.js';
import { TvStage } from './tv3d.js';
import type { Look as AvatarLook } from '/js/common/pixel.js';
import { PhotoCam } from './photo3d.js';
import { planCanvas } from './plan.js';
import {
  buildMaze,
  POINTS,
  type Caught,
  type PhotoInfo,
  type MazeRef,
  type SnapHostEvent,
  type SnapHostView,
  type SnapTypes,
} from '/shared/games/snapshot.js';
import type { HostApi } from '/js/common/api.js';
import { fmtClock } from '/shared/clock.js';
import { HOWTO } from './howto.js';

type Api = HostApi<SnapTypes>;
type View = SnapHostView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/snapshot/snapshot.css');

/** how long the points of a photo count up in the slideshow (the server waits 2 s) */
const RATE_ANIM = 1800;

/**
 * TV of Schnappschuss Spektakel: every player's view of the maze side by side (tv3d.ts), and a
 * side bar with time, points and the latest photos; at the end the slideshow. The maze from above
 * is shown in the intro only: to look at, not to find somebody.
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

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  const box = useMount<HTMLDivElement>(
    useWidget(() => planCanvas(buildMaze(d.maze.seed, d.maze.size))),
  );
  return (
    <HostIntro
      game="snapshot"
      endsAt={d.endsAt}
      music="tension"
      rules={[1, 2, 3, 4, 5].map((n) => t(`snapshot.intro.rule${n}`, { cooldown: d.cooldown }))}
      aside={<div class="sn-map" ref={box} />}
      howto={HOWTO}
      info={t('snapshot.intro.time', { n: d.duration })}
    />
  );
}

function runnersOf(api: Api, order: string[]): { pid: string; look: AvatarLook }[] {
  return order.map((pid) => ({ pid, look: api.player(pid) }));
}

/** The offscreen 3D camera that renders the photos. */
const photoCam = (api: Api, { maze, order }: { maze: MazeRef; order: string[] }) =>
  new PhotoCam({ maze: buildMaze(maze.seed, maze.size), avatars: runnersOf(api, order) });

// ------------------------------------------------------------------ the round

/** Points and whom each player has in the album – best first. */
function Board({ api, x }: { api: Api; x: V<'field'> }) {
  const others = x.order.length - 1;
  const rows = [...x.order].sort((a, b) => (x.scores[b] || 0) - (x.scores[a] || 0));
  return (
    <div class="sn-board">
      {rows.map((pid) => {
        const p = api.player(pid);
        const got = Object.keys(x.albums[pid] || {});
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
    <div class={`sn-photo${f.animate ? ' slide-up' : ''}${p.gain ? '' : ' discarded'}`}>
      <div class="sn-polaroid" ref={ref}>
        {p.caught.length > 0 && (
          <div class="sn-snaps">
            {p.caught.map((c) => (
              <div key={c.pid} class={c.gain ? 'sn-snap' : 'sn-snap old'}>
                <Face p={api.player(c.pid)} size={20} />
              </div>
            ))}
          </div>
        )}
        {!p.gain && (
          <div class="sn-stamp">
            {p.caught.length ? t('snapshot.board.discarded') : t('snapshot.board.nobody')}
          </div>
        )}
      </div>
      <div class="sn-cap">
        <Face p={by} size={16} />
        <span>{by.name}</span>
        {p.gain > 0 && <b>{`+${p.gain}`}</b>}
      </div>
    </div>
  );
}

const SigText = ({ s, cls }: { s: ReadonlySignal<string>; cls: string }) => (
  <div class={cls}>{s}</div>
);

/** What lies over a player's view (their part of the TvStage's canvas): name, points, what they are doing. */
function ViewCell({
  api,
  pid,
  score,
  cellRef,
}: {
  api: Api;
  pid: string;
  score: number;
  cellRef: (el: HTMLDivElement | null) => void;
}) {
  const p = api.player(pid);
  return (
    <div class="sn-cell" style={{ '--c': p.color }} ref={cellRef}>
      <div class="sn-cell-dazzle" />
      <div class="sn-cell-frame">
        <div class="sn-corner tl" />
        <div class="sn-corner tr" />
        <div class="sn-corner bl" />
        <div class="sn-corner br" />
        <div class="sn-cross" />
      </div>
      <div class="sn-cell-flash" />
      <div class="sn-cell-tag">
        <Face p={p} size={26} />
        <span class="sn-cell-name">{p.name}</span>
        <span class="sn-cell-pts">{String(score)}</span>
      </div>
      <div class="sn-cell-status" />
    </div>
  );
}

function Field({ data: x, api }: Props<'field'>) {
  const { t, audio } = api;
  useMusic('tension');
  const views = useRef<HTMLDivElement>(null);
  const cur = useRef(x);
  cur.current = x;
  const stage = useMemo(
    () =>
      new TvStage({
        maze: buildMaze(x.maze.seed, x.maze.size),
        order: x.order,
        serverNow: api.serverNow,
        runners: x.order.map((pid) => {
          const p = api.player(pid);
          return {
            pid,
            name: p.name,
            color: parseInt((p.color || '#ff4f9a').slice(1, 7), 16),
            look: p,
          };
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
    const c = photoCam(api, x);
    cam.current = c;
    for (const p of x.photos.slice(-3)) addPhoto(p, false);
    // the grid: as big as the views fit (16:9 each), the cells exactly over their parts of the canvas
    const box = views.current!;
    const mv = stage.mv;
    mv.mount(box);
    mv.onGrid = (g) => {
      const px = {
        cw: g.w,
        ch: g.h,
        gx: g.gapX,
        gy: g.gapY,
        left: Math.max(0, Math.floor((box.clientWidth - g.width) / 2)),
        top: Math.max(0, Math.floor((box.clientHeight - g.height) / 2)),
      };
      box.style.setProperty('--cols', String(g.cols));
      for (const [k, v] of Object.entries(px)) box.style.setProperty(`--${k}`, `${v}px`);
    };
    const fit = () => mv.fit(box.clientWidth, box.clientHeight, 8);
    fit();
    const ro = new ResizeObserver(fit);
    // (the grid changes the padding: only the size outside counts, or it would call itself)
    ro.observe(box, { box: 'border-box' });
    // what every player does right now: classes and texts on their cell (no re-render per frame,
    // the page is only touched when something changed)
    let raf = 0;
    const shown: string[] = [];
    const loop = () => {
      raf = requestAnimationFrame(loop);
      stage.looks.forEach((l, i) => {
        const el = cells.current[i];
        if (!el || !l) return;
        const status = l.fast ? 'fast' : l.safe && !l.dazzled ? 'safe' : '';
        const now = `${status} ${l.aiming} ${l.dazzled}`;
        if (now === shown[i]) return;
        shown[i] = now;
        el.classList.toggle('aim', !!l.aiming);
        el.classList.toggle('dazzled', !!l.dazzled);
        el.dataset.status = status;
        el.querySelector('.sn-cell-status')!.textContent = status
          ? t(`snapshot.player.${status}`)
          : '';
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
    if (e.e === 'tick') stage.push(e.s, now);
    else if (e.e === 'photo') {
      if (shownPhotos.has(e.id)) return;
      shownPhotos.add(e.id);
      stage.flash(
        e.pid,
        e.caught.map((c) => c.pid),
      );
      flashCell(e.pid, 'shutter');
      for (const c of e.caught) flashCell(c.pid, 'snapped');
      addPhoto(e, true);
      audio.click();
      audio.pop();
      if (e.gain) audio.coin();
    }
  });

  return (
    <div class="sn-wrap sn-field">
      <div class="sn-views" ref={views}>
        {x.order.map((pid, i) => (
          <ViewCell
            key={pid}
            api={api}
            pid={pid}
            score={x.scores[pid] || 0}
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
          <TimerBar endsAt={x.done ? null : x.endsAt} tick={10} />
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
 * One row per player on the photo: stars for how close and how central, and whether they face the
 * camera. Each player gets an equal slice of the animation (5 + 5 stars, then the front); a row
 * re-renders only when its number of shown steps changes.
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
  const s = useComputed(() =>
    Math.floor(Math.max(0, Math.min(1, progress.value * n - slot)) * 11.999),
  ).value;
  const near = Math.min(5, s);
  const aim = Math.max(0, Math.min(5, s - 5));
  const front = s > 10;
  // the points of the stars shown so far; at the end exactly the ones of the photo
  const pts = front ? c.pts : Math.round((c.near * near + c.aim * aim) / 5);
  return (
    <div class="sn-rate-row">
      <Face p={p} size={30} />
      <span class="sn-rate-name">{p.name}</span>
      <span class="sn-rate-part">
        <small>{t('snapshot.show.near')}</small>
        <Stars n={Math.round((c.near / POINTS.near) * 5)} shown={near} />
      </span>
      <span class="sn-rate-part">
        <small>{t('snapshot.show.aim')}</small>
        <Stars n={Math.round((c.aim / POINTS.aim) * 5)} shown={aim} />
      </span>
      {c.front && (
        <span class={front ? 'sn-rate-part sn-front' : 'sn-rate-part sn-front wait'}>
          <Emoji e="👀" size={18} cls="inline" />
          {t('snapshot.show.front')}
        </span>
      )}
      <b>{`+${pts}`}</b>
    </div>
  );
}

function Show({ data: x, api }: Props<'show'>) {
  const { t, audio } = api;
  useMusic('tension');
  const cam = useMemo(() => photoCam(api, x), []);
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
      if (shownIdx.current !== -2) audio.roundOver();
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
                  <Emoji e="📷" size={16} cls="inline" />
                </span>
                <span class="muted">
                  {t('snapshot.show.of', { n: x.idx + 1, total: x.photos.length })}
                </span>
              </>
            )}
          </div>
          <div class="sn-rate" key={x.idx}>
            {p &&
              !x.final &&
              p.caught.map((c, i) => (
                <RateRow
                  key={c.pid}
                  api={api}
                  c={c}
                  slot={i}
                  n={p.caught.length}
                  progress={progress}
                />
              ))}
          </div>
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
