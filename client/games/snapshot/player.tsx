import { useComputed, useSignal, type ReadonlySignal } from '@preact/signals';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { clear, h } from '/js/common/dom.js';
import { useCss, screenRouter } from '/js/common/ui.js';
import { probeMotion } from '/js/common/motion.js';
import { joystick, padButton, tilt as tiltEl, type PpTilt } from '/js/common/controller/index.js';
import { screen, useGameEvent, type ScreenProps } from '/js/ui/screen.js';
import { Emoji, Face, IconText, PlayerIntro, useMount, useWidget } from '/js/ui/components.js';
import { useController, useListener, usePadSession } from '/js/ui/pad.js';
import { serverClock } from '/js/ui/time.js';
import { iconCanvas } from './icons.js';
import {
  buildMap,
  DAZZLE_MS,
  GRENADE_MAX_CHARGE_MS,
  STUNNED,
  type Item,
  type SnapPlayerEvent,
  type SnapPlayerView,
  type SnapTypes,
} from '/shared/games/snapshot.js';
import { PhoneStage, frameSize, type PhoneRunner } from './phone3d.js';
import type { PlayerApi } from '/js/common/api.js';
import { fmtClock } from '/shared/clock.js';

type Api = PlayerApi<SnapTypes>;
type View = SnapPlayerView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/snapshot/snapshot.css');

/** Phone of Schnappschuss Spektakel: the forest in 3D behind the own avatar (first person through the camera while the shutter is held) with the game pad on top. */
export function mount(root: HTMLElement, api: Api) {
  probeMotion();
  return screenRouter<View, Api, SnapPlayerEvent>(
    root,
    api,
    { intro: screen(Intro), play: screen(Play), show: screen(Show) },
    { cls: 'snap-p' },
  );
}

function tiltOf(api: Api): PpTilt {
  return tiltEl({
    'ask-label': api.t('snapshot.player.allow'),
    'calibrate-label': api.t('snapshot.player.calibrate'),
    'manual-label': api.t('snapshot.player.tilt'),
    max: '40',
  });
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  // try the tilt before the round starts (and allow the sensors on iPhones – that needs a tap)
  const tilt = useWidget(() => tiltOf(api));
  const panel = useMount<HTMLDivElement>(tilt, true);
  return (
    <PlayerIntro
      game="snapshot"
      rules={[2, 3, 4, 5].map((n) => t(`snapshot.intro.rule${n}`, { cooldown: d.cooldown }))}
      landscape
    >
      <div class="panel sn-try" ref={panel}>
        <div class="muted">{t('snapshot.player.tilt')}</div>
      </div>
    </PlayerIntro>
  );
}

function itemIcon(item: Item | null): Node {
  if (!item) return h('span.sn-noitem', '·');
  const c = iconCanvas(item, 4);
  c.className = 'sn-icon';
  return c;
}

function Play(props: Props<'play'>) {
  return props.data.done ? <Done {...props} /> : <Pad {...props} />;
}

/** The status chip (speed, cloak … with the seconds left). */
function StatusChip({ api, x }: { api: Api; x: { current: V<'play'> } }) {
  const text = useComputed(() => {
    const c = x.current;
    const sLeft = Math.ceil((c.statusUntil - serverClock.value) / 1000);
    return c.status && sLeft > 0 ? `${api.t(`snapshot.status.${c.status}`)} ${sLeft}s` : null;
  }).value;
  return <span class={text ? 'chip sn-chip' : 'chip sn-chip hidden'}>{text ?? ''}</span>;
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

function Pad({ data: x, api }: Props<'play'>) {
  const { t, vibrate } = api;
  const cur = useRef(x);
  cur.current = x;
  const pad = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const fp = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const info = useRef<HTMLDivElement>(null);
  const flash = useRef<HTMLDivElement>(null);
  const power = useRef<HTMLDivElement>(null);
  const btns = useRef<HTMLDivElement>(null);

  const stick = useWidget(() => joystick({ label: t('snapshot.player.stick') }));
  const shutter = useWidget(() =>
    padButton({ label: t('snapshot.player.shutter'), class: 'sn-shutter' }, api.emojiImg('📸', 44)),
  );
  const itemBtn = useWidget(() =>
    padButton({ label: t('snapshot.player.item'), class: 'sn-item' }),
  );
  const tilt = useWidget(() => tiltOf(api));
  const left = useMount<HTMLDivElement>(stick);
  const right = useMount<HTMLDivElement>(tilt);
  useLayoutEffect(() => {
    // the item button, the grenade's power bar, the shutter
    btns.current!.prepend(itemBtn);
    btns.current!.append(shutter);
  }, []);
  usePadSession(pad);
  const keys = useMemo(() => matchMedia('(pointer: fine)').matches, []);

  /** the shutter is held: first person, zooming while the flash is charged */
  const aiming = useRef(false);
  const charge = useRef({ at: 0, raf: 0 });
  const dazzledUntil = useSignal(0);
  const [pop, setPop] = useState(0);
  const stunnedNow = () => cur.current.status != null && STUNNED.includes(cur.current.status);

  // registered before the controller: the photo goes out before the pad says "let go"
  useListener(shutter, 'hold', (e) => {
    if ((e as CustomEvent<boolean>).detail) {
      aiming.current = true;
      return;
    }
    if (!aiming.current) return;
    aiming.current = false;
    if (!shutter.ready || stunnedNow() || dazzledUntil.peek() > performance.now()) return;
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

  // the item: hold to charge a grenade throw, let go to use it
  useListener(itemBtn, 'press', () => {
    const c = charge.current;
    if (!cur.current.item) return;
    c.at = performance.now();
    if (cur.current.item !== 'grenade') return;
    const bar = power.current!;
    bar.classList.remove('hidden');
    const loop = () => {
      const k = Math.min(1, (performance.now() - c.at) / GRENADE_MAX_CHARGE_MS);
      bar.style.setProperty('--p', String(k));
      if (c.at) c.raf = requestAnimationFrame(loop);
    };
    loop();
  });
  useListener(itemBtn, 'hold', (e) => {
    const c = charge.current;
    if ((e as CustomEvent<boolean>).detail || !c.at) return;
    const k = Math.min(1, (performance.now() - c.at) / GRENADE_MAX_CHARGE_MS);
    c.at = 0;
    cancelAnimationFrame(c.raf);
    power.current!.classList.add('hidden');
    api.send({ a: 'use', power: Math.round(k * 100) / 100 });
    vibrate(25);
  });
  useEffect(() => () => cancelAnimationFrame(charge.current.raf), []);

  const ctl = useController(() => ({
    send: (s) => api.send({ a: 'pad', ...s }),
    stick,
    tilt,
    buttons: [
      { el: shutter, bit: 0, key: ' ' },
      { el: itemBtn, bit: 1, key: 'f' },
    ],
  }));

  // the forest (after the controller: the stage reads its state)
  const stage = useRef<PhoneStage | null>(null);
  useEffect(() => {
    const runners: PhoneRunner[] = x.order.map((pid) => {
      const p = api.player(pid);
      const canvas = (facing: 'front' | 'back') =>
        api.avatarEl(p, { scale: 1, react: false, facing }).querySelector('canvas')!;
      return {
        pid,
        name: p.name,
        color: parseInt((p.color || '#ff4f9a').slice(1, 7), 16),
        front: canvas('front'),
        back: canvas('back'),
      };
    });
    const s = new PhoneStage(view.current!, {
      map: buildMap(x.seed),
      me: x.me,
      order: x.order,
      runners,
      pad: () => ctl.current!.state,
      aiming: () => aiming.current,
    });
    stage.current = s;
    s.setPickups(cur.current.pickups);
    s.setHazards(cur.current.hazards);

    // the overlay of the first person view follows the stage every frame
    let raf = 0;
    const p = pad.current!;
    const zoomIcon = info.current!.querySelector('img')!;
    const zoomText = info.current!.querySelector<HTMLElement>('.sn-zoom')!;
    const pitchText = info.current!.querySelector<HTMLElement>('.sn-pitch')!;
    const overlay = () => {
      raf = requestAnimationFrame(overlay);
      const on = s.first;
      fp.current!.classList.toggle('hidden', !on);
      p.classList.toggle('aiming', on);
      if (!on) return;
      const { fw, fh } = frameSize(p.clientWidth, p.clientHeight);
      frame.current!.style.width = `${fw}px`;
      frame.current!.style.height = `${fh}px`;
      const z = s.me.zoom;
      zoomText.textContent = z > 1.05 ? `${z.toFixed(1)}×` : '';
      zoomIcon.classList.toggle('hidden', z <= 1.05);
      const pitch = s.me.pitch;
      pitchText.textContent = `${pitch > 0 ? '▲' : pitch < 0 ? '▼' : '•'} ${Math.abs(Math.round(pitch))}°`;
      frame.current!.classList.toggle('cooling', !shutter.ready);
    };
    overlay();
    return () => {
      cancelAnimationFrame(raf);
      s.destroy();
    };
  }, []);

  // a new view: the item, the pickups and traps, the shutter's cooldown
  useLayoutEffect(() => {
    clear(itemBtn).append(itemIcon(x.item));
    itemBtn.toggleAttribute('disabled', !x.item);
    itemBtn.title = x.item ? t(`snapshot.pickup.${x.item}`) : t('snapshot.player.noItem');
  }, [x.item]);
  useLayoutEffect(() => {
    stage.current?.setPickups(x.pickups);
    stage.current?.setHazards(x.hazards);
    const wait = x.readyAt - api.serverNow();
    if (wait > 50) shutter.cooldown(wait);
  }, [x]);

  const clock = useComputed(() => fmtClock(cur.current.endsAt - serverClock.value));

  const [toast, setToast] = useState({ text: '', cls: '', show: false });
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(toastTimer.current), []);
  const say = (text: string, cls = '') => {
    setToast({ text, cls, show: true });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast((o) => ({ ...o, show: false })), 2000);
  };
  const names = (pids: string[]) => pids.map((p) => api.player(p).name).join(', ');

  useGameEvent<SnapPlayerEvent>((e) => {
    const s = stage.current;
    if (e.e === 'tick') s?.push(e.s, e.g);
    else if (e.e === 'flash') s?.flash(e.pid);
    else if (e.e === 'boom') s?.boom(e.x, e.y);
    else if (e.e === 'shot') {
      if (!e.caught.length) say(t('snapshot.player.nobody'), 'miss');
      else if (!e.kept)
        say(t('snapshot.player.discarded', { names: names(e.caught.map((c) => c.pid)) }), 'miss');
      else {
        const pts = e.caught.reduce((a, c) => a + c.pts, 0);
        say(
          `${t('snapshot.player.got', { names: names(e.caught.filter((c) => c.counted).map((c) => c.pid)) })} +${pts}`,
          'hit',
        );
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
      if (dazzledUntil.peek() < performance.now()) {
        dazzledUntil.value = performance.now() + DAZZLE_MS;
        setPop((n) => n + 1);
      }
      aiming.current = false;
    } else if (e.e === 'hit') {
      say(
        e.by === api.me()?.id
          ? t('snapshot.player.hitSelf')
          : t('snapshot.player.hit', { name: api.player(e.by).name }),
        'snapped',
      );
      vibrate([200, 60, 200]);
    } else if (e.e === 'trip') {
      say(
        t(e.kind === 'banana' ? 'snapshot.player.tripBanana' : 'snapshot.player.tripClaymore'),
        'snapped',
      );
      vibrate([120, 40, 120]);
      aiming.current = false;
    }
  });

  const stun = x.status != null && STUNNED.includes(x.status);
  return (
    <div class="sn-pad" data-status={x.status || ''} ref={pad}>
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
          <div class="sn-frame-info" ref={info}>
            <span class="sn-pitch" />
            <Emoji e="🔍" size={14} cls="inline hidden" />
            <span class="sn-zoom" />
          </div>
        </div>
      </div>
      <Dazzle api={api} until={dazzledUntil} pop={pop} />
      <div class={stun ? `sn-stunned ${x.status}` : 'sn-stunned hidden'}>
        {stun ? t(`snapshot.status.${x.status}`) : ''}
      </div>
      <div class="sn-hud">
        <div class="sn-hud-l">
          <span class="chip sn-score">{t('snapshot.player.score', { n: x.score })}</span>
          <span class="chip">{t('snapshot.player.kept', { n: x.kept })}</span>
        </div>
        <div class="sn-hud-c">
          <span class="chip sn-clock">
            <Emoji e="⏱" size={14} cls="inline" /> <span>{clock}</span>
          </span>
        </div>
        <div class="sn-hud-r">
          <StatusChip api={api} x={cur} />
          <div class="sn-palbum">
            {x.others.map((pid) => (
              <span class={x.album.includes(pid) ? 'sn-pface got' : 'sn-pface'}>
                <Face p={api.player(pid)} size={18} />
              </span>
            ))}
          </div>
        </div>
      </div>
      <div class="sn-left" ref={left} />
      <div class="sn-right" ref={right}>
        <div class="sn-btns" ref={btns}>
          <div class="sn-power hidden" ref={power}>
            <div class="sn-power-bar" />
          </div>
        </div>
      </div>
      <div class="sn-pflash" ref={flash} />
      <div class={`sn-toast${toast.show ? ' show' : ''}${toast.cls ? ` ${toast.cls}` : ''}`}>
        {toast.text && <IconText text={toast.text} />}
      </div>
      {keys && <div class="sn-keys">{t('snapshot.player.keys')}</div>}
    </div>
  );
}

function Done({ data: d, api }: Props<'play'>) {
  const { t } = api;
  return (
    <div class="p-center sn-done">
      <Emoji e="📸" size={72} />
      <div class="qp-big">{t('snapshot.player.done')}</div>
      <div class="big">{t('snapshot.player.kept', { n: d.kept })}</div>
      <div class="sn-palbum">
        <span class="muted">{`${t('snapshot.player.album')} `}</span>
        {d.others.map((pid) => (
          <span class={d.album.includes(pid) ? 'sn-pface got' : 'sn-pface'}>
            <Face p={api.player(pid)} size={28} />
          </span>
        ))}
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
            <span class={c.counted ? 'sn-pface got' : 'sn-pface'}>
              <Face p={api.player(c.pid)} size={30} />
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
