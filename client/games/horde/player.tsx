import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { useSignal } from '@preact/signals';
import { useCss, screenRouter } from '/js/common/ui.js';
import { joystick, padButton } from '/js/common/controller/index.js';
import { PhoneField, PhoneViewButton, usePhoneView } from '/js/ui/phoneview.js';
import { screen, useGameEvent, type ScreenProps } from '/js/ui/screen.js';
import { Face, IconText, PlayerIntro, useMount, useWidget } from '/js/ui/components.js';
import { EmoteStrip, useListener, usePadMenu, usePadSession } from '/js/ui/pad.js';
import {
  WEAPONS,
  type HordeFx,
  type HordeMsg,
  type HordePlayerEvent,
  type HordePlayerView,
  type HordeTypes,
  type MeRow,
} from '/shared/games/horde.js';
import { WeaponIcon } from './host.js';
import type { PlayerApi } from '/js/common/api.js';
import { dropArena, prepareArena } from './furnished.js';
import { HOWTO } from './howto.js';
import { PhoneStage } from './phoneview.js';
import { lookOf } from './scene.js';

type Api = PlayerApi<HordeTypes>;
type View = HordePlayerView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/horde/horde.css');

/** the emote cooldown of the game (server/games/horde emoteCooldown) */
const EMOTE_CD = 5000;
/** at most this often a message with the sticks (ms), and at least this often (heartbeat) */
const RATE = 16;
const HEARTBEAT = 1000;

/**
 * Phone of Hordenalarm: a twin-stick pad. The left stick walks, the right one aims and shoots
 * (pushed far enough), the button in the middle switches weapons, ⚙ sets up the pad. The arena is on
 * the TV, and under the pad with the own player in the middle if the player wants it (📱/📺; without
 * a TV it starts there). The phone shows the own health, level, XP and ammo, and buzzes when a
 * zombie bites.
 * On a computer: WASD walks, the arrow keys shoot, Q / E (or Space) switch weapons.
 */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, HordePlayerEvent>(
    root,
    api,
    { intro: screen(Intro), play: screen(Play) },
    { cls: 'horde-p', landscape: true, onDestroy: dropArena },
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  const view = usePhoneView(api, 'horde');
  // paint the map while the rules are on the screen (after the first picture of the intro)
  useEffect(() => {
    if (!view.on) return;
    const id = setTimeout(() => prepareArena(d.map), 500);
    return () => clearTimeout(id);
  }, [d.map, view.on]);
  return (
    <PlayerIntro
      game="horde"
      rules={[t('horde.intro.rule1'), t('horde.player.pad')]}
      landscape
      howto={HOWTO}
    />
  );
}

/** Sends the two sticks: when they change (at most every RATE ms) and as a heartbeat. */
function sticks(send: (m: HordeMsg) => void) {
  const st = { mx: 0, my: 0, ax: 0, ay: 0 };
  let sent = { ...st };
  let sentAt = 0;
  const r = (v: number) => Math.round(v * 100) / 100;
  const flush = () => {
    sent = { mx: r(st.mx), my: r(st.my), ax: r(st.ax), ay: r(st.ay) };
    sentAt = performance.now();
    send({ a: 'in', ...sent });
  };
  const timer = setInterval(() => {
    const changed =
      Math.abs(st.mx - sent.mx) > 0.04 ||
      Math.abs(st.my - sent.my) > 0.04 ||
      Math.abs(st.ax - sent.ax) > 0.04 ||
      Math.abs(st.ay - sent.ay) > 0.04;
    if (changed || performance.now() - sentAt > HEARTBEAT) flush();
  }, RATE);
  return { st, flush, stop: () => clearInterval(timer) };
}

function Play({ data: x, api }: Props<'play'>) {
  const { t, vibrate } = api;
  const move = useWidget(() => joystick({ label: t('horde.player.move') }, t('horde.player.move')));
  const aim = useWidget(() => joystick({ label: t('horde.player.aim') }, t('horde.player.aim')));
  const swap = useWidget(() => {
    const ico = document.createElement('span');
    ico.className = 'hd-swap-ico';
    ico.textContent = '⇄';
    return padButton({ label: t('horde.player.swap'), class: 'hd-swap' }, ico);
  });
  const pad = useRef<HTMLDivElement>(null);
  const left = useMount<HTMLDivElement>(move);
  const right = useMount<HTMLDivElement>(aim);
  const center = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    // the swap button sits between the gun and the emotes
    center.current!.children[0].after(swap);
  }, []);
  usePadSession(pad);
  const menu = usePadMenu(api, 'horde.pad', {
    stick: [move, aim],
    radius: 56,
    options: { labels: { hand: t('horde.player.walkStick') } },
  });
  const prefs = useRef(menu.prefs);
  prefs.current = menu.prefs;
  useLayoutEffect(() => {
    swap.classList.toggle('hidden', x.weapons.length < 2);
  }, [x.weapons.length]);

  const cycle = (dir: number) => {
    api.send({ a: 'weapon', d: dir });
    vibrate(10);
  };
  useListener(swap, 'press', () => cycle(1));

  // the sticks → the server; the keyboard: WASD walks, the arrows shoot, Q/E or Space switch
  useEffect(() => {
    const io = sticks((m) => api.send(m));
    const onStick = (which: 'm' | 'a') => (e: Event) => {
      const { x, y } = (e as CustomEvent<{ x: number; y: number }>).detail;
      const sx = prefs.current.invertX ? -x : x;
      const sy = prefs.current.invertY ? -y : y;
      if (which === 'm') {
        io.st.mx = sx;
        io.st.my = sy;
      } else {
        io.st.ax = sx;
        io.st.ay = sy;
      }
    };
    const om = onStick('m'),
      oa = onStick('a');
    move.addEventListener('stick', om);
    aim.addEventListener('stick', oa);
    const keys = new Set<string>();
    const keyStick = () => {
      const axis = (pos: string[], neg: string[]) =>
        (pos.some((k) => keys.has(k)) ? 1 : 0) - (neg.some((k) => keys.has(k)) ? 1 : 0);
      const norm = (a: number, b: number): [number, number] => {
        const l = Math.hypot(a, b);
        return l > 1 ? [a / l, b / l] : [a, b];
      };
      const [mx, my] = norm(axis(['d'], ['a']), axis(['s'], ['w']));
      const [ax, ay] = norm(axis(['ArrowRight'], ['ArrowLeft']), axis(['ArrowDown'], ['ArrowUp']));
      move.setValue(mx, my);
      aim.setValue(ax, ay);
    };
    const onKey = (down: boolean) => (e: KeyboardEvent) => {
      const tg = e.target as HTMLElement | null;
      if (tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA')) return;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (['w', 'a', 's', 'd', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) {
        e.preventDefault();
        if (down) keys.add(k);
        else keys.delete(k);
        keyStick();
      } else if (down && !e.repeat && (k === 'q' || k === 'e' || k === ' ' || k === 'Tab')) {
        e.preventDefault();
        cycleRef.current(k === 'q' ? -1 : 1);
      }
    };
    const kd = onKey(true),
      ku = onKey(false);
    const blur = () => {
      keys.clear();
      keyStick();
    };
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    window.addEventListener('blur', blur);
    return () => {
      io.stop();
      io.st.mx = io.st.my = io.st.ax = io.st.ay = 0;
      io.flush();
      move.removeEventListener('stick', om);
      aim.removeEventListener('stick', oa);
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
      window.removeEventListener('blur', blur);
    };
  }, []);
  const cycleRef = useRef(cycle);
  cycleRef.current = cycle;

  // my numbers from the ticks
  const [me, setMe] = useState<MeRow | null>(null);
  const weapon = me ? (WEAPONS[me[2]] ?? 'pistol') : x.weapon;
  const level = me ? me[4] : x.level;

  // the countdown (a signal: no re-render every 200 ms)
  const count = useSignal<string | null>(null);
  const cur = useRef(x);
  cur.current = x;
  useLayoutEffect(() => {
    const step = () => {
      const c = cur.current;
      const rest = c.phaseEndsAt - api.serverNow();
      count.value = c.phase === 'countdown' && rest > 0 ? String(Math.ceil(rest / 1000)) : null;
    };
    const loop = setInterval(step, 200);
    return () => clearInterval(loop);
  }, []);

  const [toast, setToast] = useState<{ text: string; cls: string; on: boolean } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(toastTimer.current), []);
  const say = (text: string, cls = '') => {
    setToast({ text, cls, on: true });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast((o) => o && { ...o, on: false }), 2000);
  };

  // the arena under the pad: the server sends every tick and the effects to the phones that ask
  // for it (again with every new view: the message may have got lost with the connection)
  const view = usePhoneView(api, 'horde');
  const stage = useRef<PhoneStage | null>(null);
  useLayoutEffect(() => {
    api.send({ a: 'view', on: view.on });
  }, [x, view.on]);

  /** what the TV says in big letters */
  const announce = (fx: HordeFx) => {
    if (fx.e === 'wave')
      say(
        fx.boss
          ? `${t('horde.board.bossWave', { n: fx.n })} ${t('horde.board.bossHint')}`
          : t('horde.board.waveStart', { n: fx.n }),
        fx.boss ? 'bad' : '',
      );
    else if (fx.e === 'down' && fx.pid !== x.me)
      say(t('horde.board.down', { name: api.player(fx.pid).name }), 'bad');
    else if (fx.e === 'kill' && fx.kind === 'boss') say(t('horde.board.bossDown'), 'good');
  };
  useGameEvent<HordePlayerEvent>((e) => {
    if (e.e === 'tick') {
      // (30 a second with the arena on: draw the HUD again only when a number changed)
      setMe((old) => (old && e.me.every((v, i) => v === old[i]) ? old : e.me));
      stage.current?.push(e);
    } else if (e.e === 'arena') {
      stage.current?.show(e.fx);
      if (view.on) announce(e.fx);
    } else if (e.e === 'hit') vibrate(35);
    else if (e.e === 'down') {
      vibrate([250, 80, 250]);
      say(t('horde.player.downToast'), 'bad');
    } else if (e.e === 'revive') {
      vibrate([40, 40, 40]);
      say(t('horde.player.revived'), 'good');
    } else if (e.e === 'level') {
      vibrate([30, 30, 60]);
      say(
        e.unlock
          ? t('horde.player.levelUnlock', { n: e.level, w: t(`horde.weapon.${e.unlock}`) })
          : t('horde.player.level', { n: e.level }),
        'good',
      );
    } else if (e.e === 'pickup') {
      vibrate(20);
      say(t(`horde.pickup.${e.kind}`), 'good');
    }
  });

  let msg = '';
  if (x.result === 'won') msg = t('horde.player.won');
  else if (x.result === 'lost')
    msg = t(view.on ? 'horde.board.lost' : 'horde.player.lost', { n: x.wave });
  else if (x.down) msg = t('horde.player.down');
  else if (x.phase === 'break') msg = t('horde.player.break');
  let hp = null;
  if (me) {
    const [h, max, , , , xp, need] = me;
    const r = Math.max(0, Math.min(1, h / Math.max(1, max)));
    hp = { r, text: `${h}/${max}`, xp: need ? Math.min(100, (xp / need) * 100) : 100 };
  }
  return (
    <div
      class={menu.cls(`hd-pad${x.down ? ' down' : ''}${view.on ? ' pp-viewing' : ''}`)}
      ref={pad}
    >
      <PhoneField
        view={view}
        stage={stage}
        make={(box) =>
          new PhoneStage(box, x.me, {
            map: x.map,
            w: x.w,
            h: x.h,
            tiles: x.tiles,
            looks: x.order.map((pid) => lookOf(api, pid)),
          })
        }
      />
      <div class="hd-phud">
        <div class="hd-phud-l">
          <Face p={api.player(x.me)} size={30} />
          <span class="hd-plvl">{t('horde.board.level', { n: level })}</span>
        </div>
        <div class="hd-phud-c">
          <div class="hd-bar">
            <div
              class={hp && hp.r <= 0.3 ? 'hd-bar-fill hp low' : 'hd-bar-fill hp'}
              style={hp ? { width: `${hp.r * 100}%` } : undefined}
            />
            <span class="hd-hp-text">{hp?.text ?? ''}</span>
          </div>
          <div class="hd-bar thin">
            <div class="hd-bar-fill xp" style={hp ? { width: `${hp.xp}%` } : undefined} />
          </div>
        </div>
        <div class="hd-phud-r">
          <span class="chip hd-pwave">
            {x.wave
              ? t(x.waves ? 'horde.board.wave' : 'horde.board.waveEndless', {
                  n: x.wave,
                  total: x.waves,
                })
              : t('horde.board.ready')}
          </span>
          {view.on && x.phase === 'fight' && (
            <span class="chip hd-pwave">
              <IconText text={`🧟 ${x.left}`} />
            </span>
          )}
          <PhoneViewButton view={view} say={say} />
          {menu.gear}
        </div>
      </div>
      <div class="hd-zone left" ref={left} />
      <div class="hd-zone right" ref={right} />
      <div class="hd-center" ref={center}>
        <div class="hd-gunbox">
          <div class="hd-pgun">
            <WeaponIcon w={weapon} k={3} />
            <span class="hd-pgun-name">{t(`horde.weapon.${weapon}`)}</span>
          </div>
          <div class={me && me[3] === 0 ? 'hd-pammo empty' : 'hd-pammo'}>
            {me ? (me[3] < 0 ? '∞' : String(me[3])) : ''}
          </div>
        </div>
        <EmoteStrip api={api} prefix="hd" size={28} cooldown={EMOTE_CD} />
      </div>
      <div
        class={`hd-status${msg ? '' : ' hidden'}${x.result ? ` ${x.result}` : x.down ? ' bad' : ''}`}
      >
        <IconText text={msg} />
      </div>
      <div class={count.value ? 'hd-pcount' : 'hd-pcount hidden'}>{count.value ?? ''}</div>
      <div class={toast ? `hd-toast${toast.on ? ' show' : ''} ${toast.cls}` : 'hd-toast'}>
        {toast && <IconText text={toast.text} />}
      </div>
      {matchMedia('(pointer: fine)').matches && <div class="hd-keys">{t('horde.player.keys')}</div>}
      {menu.panel}
    </div>
  );
}
