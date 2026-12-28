import { useComputed, useSignal, type ReadonlySignal } from '@preact/signals';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { joystick, padButton } from '/js/common/controller/index.js';
import { screen, useGameEvent, type ScreenProps } from '/js/ui/screen.js';
import { Emoji, Face, IconText, PlayerIntro, useMount, useWidget } from '/js/ui/components.js';
import {
  PadKeys,
  PadToast,
  useController,
  useListener,
  usePadMenu,
  usePadSession,
  usePadToast,
} from '/js/ui/pad.js';
import { serverClock } from '/js/ui/time.js';
import {
  buildMaze,
  qualityStep,
  sumGain,
  sumPts,
  DAZZLE_MS,
  type Album,
  type SnapPlayerEvent,
  type SnapPlayerView,
  type SnapTypes,
} from '/shared/games/snapshot.js';
import { PhoneStage, frameSize, type PhoneRunner } from './phone3d.js';
import { NEUTRAL_PAD } from '/shared/controller.js';
import type { PlayerApi } from '/js/common/api.js';
import { fmtClock } from '/shared/clock.js';
import { HOWTO } from './howto.js';

type Api = PlayerApi<SnapTypes>;
type View = SnapPlayerView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/snapshot/snapshot.css');

/** Phone of Schnappschuss Spektakel: the maze in 3D behind the own avatar (first person through the camera while the shutter is held) with the game pad on top. */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, SnapPlayerEvent>(
    root,
    api,
    { intro: screen(Intro), play: screen(Play), show: screen(Show) },
    { cls: 'snap-p', landscape: true },
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  return (
    <PlayerIntro
      game="snapshot"
      rules={[2, 3, 4].map((n) => t(`snapshot.intro.rule${n}`, { cooldown: d.cooldown }))}
      landscape
      howto={HOWTO}
    />
  );
}

function Play(props: Props<'play'>) {
  return props.data.done ? <Done {...props} /> : <Pad {...props} />;
}

/** Dazzled by a flash: the seconds until the phone works again (a fresh element per flash). */
function Dazzle({ api, until, pop }: { api: Api; until: ReadonlySignal<number>; pop: number }) {
  const n = useComputed(() => {
    void serverClock.value;
    const dz = until.value - performance.now();
    return dz > 0 ? Math.ceil(dz / 1000) : 0;
  }).value;
  return (
    <div key={pop} class={`sn-dazzle${n > 0 ? '' : ' hidden'}${pop ? ' pop' : ''}`}>
      {n > 0 ? `${api.t('snapshot.player.dazzled')} ${n}` : ''}
    </div>
  );
}

/** The others, in colour once I have a photo of them, with its points. */
function AlbumFaces({
  api,
  others,
  album,
  size,
}: {
  api: Api;
  others: string[];
  album: Album;
  size: number;
}) {
  return (
    <>
      {others.map((pid) => (
        <span key={pid} class={album[pid] ? 'sn-pface got' : 'sn-pface'}>
          <Face p={api.player(pid)} size={size} />
          <b>{album[pid] ?? '–'}</b>
        </span>
      ))}
    </>
  );
}

function Pad({ data: x, api }: Props<'play'>) {
  const { t, vibrate } = api;
  const cur = useRef(x);
  cur.current = x;
  const pad = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const fp = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const quality = useRef<HTMLSpanElement>(null);
  const flash = useRef<HTMLDivElement>(null);

  const stick = useWidget(() => joystick({ label: t('snapshot.player.stick') }));
  const shutter = useWidget(() =>
    padButton({ label: t('snapshot.player.shutter'), class: 'sn-shutter' }, api.emojiImg('📸', 44)),
  );
  const left = useMount<HTMLDivElement>(stick);
  const right = useMount<HTMLDivElement>(shutter);
  // its own camera view is the game: no column next to the TV picture on a PC
  usePadSession(pad, { desk: false });

  /** the shutter is held: first person, through the camera */
  const aiming = useRef(false);
  const dazzledUntil = useSignal(0);
  const [pop, setPop] = useState(0);
  /** what I am for a moment: fast after a photo, safe after having been on one */
  const status = useSignal<'fast' | 'safe' | null>(null);

  // registered before the controller: the photo goes out before the pad says "let go"
  useListener(shutter, 'hold', (e) => {
    if ((e as CustomEvent<boolean>).detail) {
      aiming.current = true;
      return;
    }
    if (!aiming.current) return;
    aiming.current = false;
    if (!shutter.ready || dazzledUntil.peek() > performance.now()) return;
    api.send({ a: 'shoot' });
    vibrate(35);
    const f = flash.current!;
    f.classList.remove('on');
    void f.offsetWidth;
    f.classList.add('on');
    // optimistic; the server's readyAt follows with the view
    shutter.cooldown(cur.current.cooldown * 1000);
  });
  useListener(shutter, 'press', () => vibrate(10));
  useListener(shutter, 'ready', () => vibrate(15));
  useListener(shutter, 'denied', () => vibrate([10, 30, 10]));

  const ctl = useController(() => ({
    send: (s) => api.send({ a: 'pad', ...s }),
    stick,
    buttons: [{ el: shutter, bit: 0, key: ' ' }],
  }));
  const menu = usePadMenu(api, 'snapshot.pad', {
    stick,
    radius: 66,
    ctl,
    options: { labels: { invertY: t('common.pad.forward') } },
  });

  // the maze (after the controller: the stage reads its state)
  const stage = useRef<PhoneStage | null>(null);
  useLayoutEffect(() => {
    const runners: PhoneRunner[] = x.order.map((pid) => {
      const p = api.player(pid);
      return {
        pid,
        name: p.name,
        color: parseInt((p.color || '#ff4f9a').slice(1, 7), 16),
        look: p,
      };
    });
    const s = new PhoneStage(view.current!, {
      maze: buildMaze(x.maze.seed, x.maze.size),
      me: x.me,
      order: x.order,
      runners,
      // the controller comes with a later effect: a frame may be drawn before it
      pad: () => ctl.current?.state ?? NEUTRAL_PAD,
      aiming: () => aiming.current,
      heading: (yaw) => ctl.current?.set({ h: yaw }),
    });
    stage.current = s;

    // the overlay of the first person view follows the stage every frame
    let raf = 0;
    const p = pad.current!;
    let n = 0;
    const overlay = () => {
      raf = requestAnimationFrame(overlay);
      const on = s.first;
      fp.current!.classList.toggle('hidden', !on);
      p.classList.toggle('aiming', on);
      if (!on) return;
      const { fw, fh } = frameSize(p.clientWidth, p.clientHeight);
      frame.current!.style.width = `${fw}px`;
      frame.current!.style.height = `${fh}px`;
      // how good the photo would be right now (a few times a second is enough)
      if (n++ % 4 === 0) {
        const caught = s.preview(cur.current.album);
        const pts = sumPts(caught);
        const q = quality.current!;
        q.style.setProperty('--q', Math.min(1, pts / 100).toFixed(3));
        q.dataset.q = String(qualityStep(pts));
        // good, but I have a better one of everybody on it
        q.classList.toggle('old', pts > 0 && !sumGain(caught));
      }
      frame.current!.classList.toggle('cooling', !shutter.ready);
    };
    overlay();
    return () => {
      cancelAnimationFrame(raf);
      s.destroy();
    };
  }, []);

  // a new view: the shutter's cooldown
  useLayoutEffect(() => {
    const wait = x.readyAt - api.serverNow();
    if (wait > 50) shutter.cooldown(wait);
  }, [x]);

  const clock = useComputed(() => fmtClock(cur.current.endsAt - serverClock.value));
  const [toast, say] = usePadToast(2000);
  const names = (pids: string[]) => pids.map((p) => api.player(p).name).join(', ');

  useGameEvent<SnapPlayerEvent>((e) => {
    const s = stage.current;
    if (e.e === 'tick') {
      s?.push(e.s);
      const me = e.s[x.order.indexOf(x.me)];
      status.value = me?.[8] ? 'fast' : me?.[7] && !me[6] ? 'safe' : null;
    } else if (e.e === 'flash') s?.flash(e.pid);
    else if (e.e === 'shot') {
      const { caught, safe } = e;
      const gain = sumGain(caught);
      if (!caught.length)
        say(
          safe.length
            ? t('snapshot.player.isSafe', { names: names(safe) })
            : t('snapshot.player.nobody'),
          'miss',
        );
      else {
        for (const c of caught) s?.stars(c.pid);
        const who = { names: names(caught.map((c) => c.pid)) };
        if (gain) say(`${t('snapshot.player.got', who)} +${gain}`, 'hit');
        else say(t('snapshot.player.noBetter', who), 'miss');
        vibrate([40, 40, 80]);
      }
    } else if (e.e === 'snapped') {
      say(
        t(e.front ? 'snapshot.player.snappedFront' : 'snapshot.player.snapped', {
          name: api.player(e.by).name,
        }),
        'snapped',
      );
      vibrate([80, 40, 80]);
      dazzledUntil.value = performance.now() + DAZZLE_MS;
      setPop((n) => n + 1);
      aiming.current = false;
    }
  });

  const st = status.value;
  return (
    <div class={menu.cls('sn-pad')} data-status={st ?? ''} ref={pad}>
      <div class="sn-3d" ref={view} />
      {/* first person: the photo frame (16:9), dark outside */}
      <div class="sn-fp hidden" ref={fp}>
        <div class="sn-frame" ref={frame}>
          <div class="sn-corner tl" />
          <div class="sn-corner tr" />
          <div class="sn-corner bl" />
          <div class="sn-corner br" />
          <div class="sn-cross" />
          <div class="sn-rec">● REC</div>
          <span class="sn-quality" data-q="0" title={t('snapshot.player.quality')} ref={quality}>
            <i />
          </span>
        </div>
      </div>
      <Dazzle api={api} until={dazzledUntil} pop={pop} />
      <div class="sn-hud">
        <div class="sn-hud-l">
          <span class="chip sn-score">{t('snapshot.player.score', { n: x.score })}</span>
          {st && <span class={`chip sn-status ${st}`}>{t(`snapshot.player.${st}`)}</span>}
        </div>
        <div class="sn-hud-c">
          <span class="chip sn-clock">
            <Emoji e="⏱" size={14} cls="inline" /> <span>{clock}</span>
          </span>
        </div>
        <div class="sn-hud-r">
          {menu.gear}
          <div class="sn-palbum">
            <AlbumFaces api={api} others={x.others} album={x.album} size={18} />
          </div>
        </div>
      </div>
      <div class="pp-pad-left sn-left" ref={left} />
      <div class="pp-pad-right sn-right" ref={right} />
      <div class="sn-pflash" ref={flash} />
      <PadToast toast={toast} />
      {menu.panel}
      <PadKeys text={t('snapshot.player.keys')} />
    </div>
  );
}

function Done({ data: d, api }: Props<'play'>) {
  const { t } = api;
  return (
    <div class="p-center sn-done">
      <Emoji e="📸" size={72} />
      <div class="qp-big">{t('snapshot.player.done')}</div>
      <div class="big">{t('snapshot.player.score', { n: d.score })}</div>
      <div class="sn-palbum">
        <AlbumFaces api={api} others={d.others} album={d.album} size={28} />
      </div>
    </div>
  );
}

/** The slideshow: whose photo it is, its points once rated – and a button to stop it. */
function Show({ data: x, api }: Props<'show'>) {
  const { t } = api;
  if (x.final)
    return (
      <div class="p-center sn-pshow">
        <Emoji e="🏆" size={64} />
        <div class="qp-big">{t('snapshot.player.final')}</div>
        <div class="big">{t('snapshot.player.total', { n: x.total })}</div>
      </div>
    );
  const owner = api.player(x.owner);
  return (
    <div class="p-center sn-pshow">
      <div class="sn-pshow-owner">
        <Face p={owner} size={36} />
        <span>{t('snapshot.player.showOf', { name: owner.name })}</span>
        <span class="muted">{`${x.idx + 1}/${x.count}`}</span>
      </div>
      {x.caught.length ? (
        <div class="sn-pshow-caught">
          {x.caught.map((c) => (
            <span key={c.pid} class="sn-pface got">
              <Face p={api.player(c.pid)} size={30} />
              <b>{c.pts}</b>
            </span>
          ))}
        </div>
      ) : (
        <div class="sn-pshow-caught">…</div>
      )}
      <div class="big sn-score">{x.pts ? t('snapshot.player.rating', { n: x.pts }) : ''}</div>
      <button
        class={x.paused ? 'btn big sn-stop paused' : 'btn big sn-stop'}
        onClick={() => api.send({ a: 'stop' })}
      >
        <IconText text={x.paused ? t('snapshot.player.go') : t('snapshot.player.stop')} />
      </button>
      <div class="muted">{t('snapshot.player.total', { n: x.total })}</div>
    </div>
  );
}
