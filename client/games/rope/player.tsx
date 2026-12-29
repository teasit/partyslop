import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { useSignal } from '@preact/signals';
import { useCss, screenRouter } from '/js/common/ui.js';
import { joystick, padButton, Wheel, type WheelState } from '/js/common/controller/index.js';
import { isPc } from '/js/common/device.js';
import { onMotionChange, probeMotion, requestMotion } from '/js/common/motion.js';
import {
  PadKeys,
  PadToast,
  useController,
  useListener,
  usePadMenu,
  usePadSession,
  usePadToast,
} from '/js/ui/pad.js';
import { screen, useGameEvent, type ScreenProps } from '/js/ui/screen.js';
import { Emoji, Face, PlayerIntro, useMount, useWidget } from '/js/ui/components.js';
import type { PlayerApi } from '/js/common/api.js';
import { fmtClock } from '/shared/clock.js';
import {
  FALL_S,
  TIGHT,
  troubleText,
  type RopePlayerEvent,
  type RopePlayerView,
  type RopeTypes,
} from '/shared/games/rope.js';
import { howtoFor } from './howto.js';

type Api = PlayerApi<RopeTypes>;
type View = RopePlayerView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/rope/rope.css');

/** this phone balances by tilting (default) or with the stick */
const TILT_KEY = 'rope.tilt';
const wantsTilt = () => {
  try {
    return localStorage.getItem(TILT_KEY) !== '0';
  } catch {
    return true;
  }
};

/**
 * Phone of Drahtseilakt, held sideways: the phone itself is the balancing pole (its tilt from
 * gravity), or the stick on the left is; the button on the right walks. In the middle how far the
 * walker leans. On a PC the TV picture fills the screen and the keys play.
 */
export function mount(root: HTMLElement, api: Api) {
  probeMotion();
  return screenRouter<View, Api, RopePlayerEvent>(
    root,
    api,
    { intro: screen(Intro), play: screen(Play), break: screen(Break) },
    { cls: 'hw-p', landscape: true },
  );
}

/** iOS wants a tap before it hands out the sensors: better in the intro than on the rope. */
function AskSensors({ api }: { api: Api }) {
  const [ask, setAsk] = useState(false);
  useEffect(() => {
    probeMotion().then((s) => setAsk(s === 'ask'));
    return onMotionChange((s) => setAsk(s === 'ask'));
  }, []);
  if (!ask || isPc()) return null;
  return (
    <button class="btn yellow hw-ask" onClick={() => requestMotion()}>
      {api.t('rope.player.ask')}
    </button>
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  return (
    <PlayerIntro
      game="rope"
      rules={[t(`rope.intro.rule1${d.control}`), t('rope.intro.rule2'), t('rope.intro.rule3')]}
      landscape
      howto={howtoFor(d.control)}
    >
      {d.control !== 'touch' && <AskSensors api={api} />}
    </PlayerIntro>
  );
}

function Play({ data: d, api }: Props<'play'>) {
  const { t, vibrate } = api;
  const stick = useWidget(() => joystick({ label: t('rope.player.balance') }));
  const walk = useWidget(() =>
    padButton({ label: t('rope.player.walk'), class: 'hw-walk' }, api.emojiImg('👣', 52)),
  );
  const pad = useRef<HTMLDivElement>(null);
  const left = useRef<HTMLDivElement>(null);
  const right = useMount<HTMLDivElement>(walk);
  usePadSession(pad, { desk: 'hud' });
  useListener(walk, 'press', () => vibrate(8));
  const ctl = useController(() => ({
    send: (s) => api.send({ a: 'pad', ...s }),
    stick,
    buttons: [{ el: walk, bit: 0, key: ' ' }],
  }));
  const [toast, say] = usePadToast(2200);

  // ---- the pole: the phone, or the stick
  const [tilt, setTilt] = useState(() => {
    if (isPc()) return false;
    return d.control === 'free' ? wantsTilt() : d.control === 'tilt';
  });
  const pickTilt = (on: boolean) => {
    try {
      localStorage.setItem(TILT_KEY, on ? '1' : '0');
    } catch {
      /* private mode */
    }
    setTilt(on);
  };
  const menu = usePadMenu(api, 'rope.pad', {
    stick,
    radius: 70,
    ctl,
    options: {
      more:
        d.control === 'free' && !isPc()
          ? [{ label: t('rope.player.tilt'), on: tilt, set: pickTilt }]
          : [],
    },
  });
  const wheel = useRef<Wheel | null>(null);
  const [sensor, setSensor] = useState<WheelState>('wait');
  const inverted = useRef(false);
  inverted.current = menu.prefs.invertX;
  /** the pole as the phone holds it, −1 … 1 */
  const pole = useSignal(0);
  useLayoutEffect(() => {
    if (tilt) {
      stick.remove();
      return;
    }
    left.current!.append(stick);
  }, [tilt]);
  useEffect(() => {
    if (!tilt) return;
    setSensor('wait');
    const w = new Wheel((s) => {
      setSensor(s);
      if (s !== 'none') return;
      say(t('rope.player.noSensor'));
      setTilt(false);
    });
    wheel.current = w;
    const loop = setInterval(() => {
      if (w.state !== 'ok') return;
      ctl.current?.set({ x: inverted.current ? -w.steer : w.steer });
      pole.value = Math.round(w.steer * 50) / 50;
    }, 16);
    return () => {
      clearInterval(loop);
      w.destroy();
      wheel.current = null;
      pole.value = 0;
      ctl.current?.set({ x: 0 });
    };
  }, [tilt]);

  // ---- how it is going
  const lean = useSignal(0);
  const [me, setMe] = useState({ togo: 0, place: 0, back: 0, roof: true });
  const [warn, setWarn] = useState<{ text: string; side: string } | null>(null);
  const warnOff = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(warnOff.current), []);
  const tight = useRef(0);
  useGameEvent<RopePlayerEvent>((e) => {
    if (e.e === 'tick') {
      lean.value = e.a;
      const back = e.fell ? Math.max(1, Math.ceil(FALL_S - e.fell)) : 0;
      setMe((m) =>
        m.togo === e.togo && m.place === e.place && m.back === back && m.roof === e.roof
          ? m
          : { togo: e.togo, place: e.place, back, roof: e.roof },
      );
      // it gets tight: the phone says so, too
      if (Math.abs(e.a) > TIGHT && !e.fell && performance.now() - tight.current > 500) {
        tight.current = performance.now();
        vibrate(25);
      }
    } else if (e.e === 'trouble') {
      vibrate([40, 40, 40]);
      const side = e.x.kind === 'shake' ? 'shake' : e.x.power > 0 ? 'left' : 'right';
      setWarn({ text: t(troubleText(e.x)), side });
      clearTimeout(warnOff.current);
      warnOff.current = setTimeout(() => setWarn(null), e.in + e.x.dur * 1000);
    } else if (e.e === 'fall') vibrate([200, 80, 200]);
    else if (e.e === 'home') vibrate([40, 40, 120]);
  });

  // the countdown and the clock
  const count = useSignal('');
  const clock = useSignal('');
  const cur = useRef(d);
  cur.current = d;
  useLayoutEffect(() => {
    const step = () => {
      const { goAt, endsAt } = cur.current;
      const now = api.serverNow();
      count.value = now < goAt ? String(Math.ceil((goAt - now) / 1000)) : '';
      clock.value = fmtClock(Math.max(0, Math.min(endsAt - now, endsAt - goAt)));
    };
    step();
    const loop = setInterval(step, 200);
    return () => clearInterval(loop);
  }, []);

  const status = d.done
    ? t('rope.player.home', { n: d.done.place })
    : me.back
      ? t('rope.player.fell', { n: me.back })
      : me.roof
        ? t('rope.player.roof')
        : '';
  const a = Math.max(-1, Math.min(1, lean.value));
  return (
    <div
      class={menu.cls(`hw-pad${me.back ? ' fell' : ''}${tilt ? ' tilting' : ''}`)}
      style={{ '--c': api.player(d.me).color }}
      ref={pad}
    >
      <div class="hw-hud">
        <span class="chip">{me.place ? t('rope.player.place', { n: me.place }) : ''}</span>
        <span class="chip">
          <Emoji e="⏱" size={14} cls="inline" /> <span>{clock}</span>
        </span>
        <span class="chip">{t('rope.board.togo', { n: me.togo })}</span>
        <span class="hw-hud-r">
          {menu.gear}
          <Face p={api.player(d.me)} size={30} />
        </span>
      </div>
      <div class={warn ? `hw-pwarn ${warn.side}` : 'hw-pwarn hidden'}>{warn?.text ?? ''}</div>
      <div class={Math.abs(a) > TIGHT ? 'hw-gauge tight' : 'hw-gauge'}>
        <div class="hw-man" style={{ transform: `rotate(${Math.round(a * 50)}deg)` }}>
          <i class="hw-head" />
          <i class="hw-body" />
          {tilt && (
            <i class="hw-pole" style={{ transform: `rotate(${Math.round(pole.value * 30)}deg)` }} />
          )}
        </div>
        <div class="hw-line" />
      </div>
      <div class={status ? 'hw-status' : 'hw-status hidden'}>{status}</div>
      <div class="pp-pad-left hw-left" ref={left} />
      {tilt && (
        <div class="pp-pad-left hw-tiltbox">
          {sensor === 'ask' && (
            <button class="btn yellow" onClick={() => wheel.current?.ask()}>
              {t('rope.player.ask')}
            </button>
          )}
          {sensor === 'ok' && (
            <button class="btn small ghost" onClick={() => wheel.current?.calibrate()}>
              {t('rope.player.straight')}
            </button>
          )}
        </div>
      )}
      <div class="pp-pad-right" ref={right} />
      <div class={count.value ? 'hw-pcount' : 'hw-pcount hidden'}>{count.value}</div>
      <PadToast toast={toast} />
      <PadKeys text={t('rope.player.keys')} />
      {menu.panel}
    </div>
  );
}

function Break({ data: d, api }: Props<'break'>) {
  const { t } = api;
  const r = d.result;
  return (
    <div class="p-center">
      {r && (
        <>
          <div class="qp-big">
            {r.place === 1 && r.time !== null ? (
              <Emoji e="🏆" size={48} />
            ) : (
              t('rope.player.place', { n: r.place })
            )}
          </div>
          <div class="big hw-ppts">{t('rope.player.pts', { n: r.pts })}</div>
        </>
      )}
      <div class="muted">{t('rope.player.total', { n: d.total, rank: d.rank })}</div>
      {d.last && <div class="muted">{t('rope.player.look')}</div>}
    </div>
  );
}
