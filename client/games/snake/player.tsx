import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { useSignal } from '@preact/signals';
import { useCss, screenRouter } from '/js/common/ui.js';
import { joystick, padButton } from '/js/common/controller/index.js';
import { pingMeter } from '/js/common/ping.js';
import { useController, useListener, usePadMenu, usePadSession } from '/js/ui/pad.js';
import { PhoneField, PhoneTop, PhoneViewButton, usePhoneView } from '/js/ui/phoneview.js';
import { screen, useGameEvent, type ScreenProps } from '/js/ui/screen.js';
import { Emoji, Face, IconText, PlayerIntro, useMount, useWidget } from '/js/ui/components.js';
import {
  introRules,
  BOOST_MIN,
  type SnakePlayerEvent,
  type SnakePlayerView,
  type SnakeTypes,
} from '/shared/games/snake.js';
import type { PlayerApi } from '/js/common/api.js';
import { fmtClock } from '/shared/clock.js';
import { HOWTO } from './howto.js';
import { PhonePit } from './phonepit.js';

type Api = PlayerApi<SnakeTypes>;
type View = SnakePlayerView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/snake/snake.css');

/**
 * Phone of Schlangengrube: a game pad held sideways – the stick steers (the snake turns towards
 * where it points), the button on the right boosts while held; ⚙ sets up the pad. Above: length,
 * place and the clock; after a crash the seconds until the snake is back. The pit is on the TV, and
 * under the pad with the own head in the middle if the player wants it (📱/📺; without a TV it starts
 * there).
 * On a PC the TV picture fills the screen and the pad is only its HUD in the top left corner (ping,
 * length, place, boost, what happened).
 */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, SnakePlayerEvent>(
    root,
    api,
    { intro: screen(Intro), play: screen(Play), break: screen(Break) },
    { cls: 'snake-p', landscape: true },
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  const rules = introRules({
    passthrough: d.passthrough ?? true,
    walls: d.walls ?? 'death',
    boost: d.boost ?? 0,
  });
  return (
    <PlayerIntro
      game="snake"
      rules={rules.slice(0, 3).map(([k, p]) => t(`snake.intro.${k}`, p))}
      landscape
      howto={HOWTO}
    />
  );
}

function Play({ data: d, api }: Props<'play'>) {
  const { t, vibrate } = api;
  const stick = useWidget(() => joystick({ label: t('snake.player.stick') }));
  const boost = useWidget(() =>
    padButton({ label: t('snake.player.boost'), class: 'sg-boost' }, api.emojiImg('⚡', 52)),
  );
  const ping = useWidget(
    () => pingMeter(api),
    (m) => m.stop(),
  );
  const pad = useRef<HTMLDivElement>(null);
  const left = useMount<HTMLDivElement>(stick);
  const right = useMount<HTMLDivElement>(boost);
  const hudC = useMount<HTMLDivElement>(ping.el, true);
  // on a PC no column: the pit fills the screen, the HUD sits in its corner
  usePadSession(pad, { desk: 'hud' });
  useListener(boost, 'press', () => vibrate(10));
  const ctl = useController(() => ({
    send: (s) => api.send({ a: 'pad', ...s }),
    stick,
    buttons: [{ el: boost, bit: 0, key: ' ' }],
  }));
  const menu = usePadMenu(api, 'snake.pad', { stick, radius: 70, ctl });

  const [me, setMe] = useState<{
    mass: number;
    rank: number;
    alive: boolean;
    fuel: number | null;
    cool: boolean;
  } | null>(null);
  useLayoutEffect(() => {
    if (me) boost.classList.toggle('low', me.mass < BOOST_MIN || me.cool);
  }, [me?.mass, me?.cool]);

  // the countdown, the clock and "back in 3 …" (signals: no re-render every 200 ms)
  const count = useSignal<string | null>(null);
  const clock = useSignal('');
  const hot = useSignal(false);
  const back = useSignal<string | null>(null);
  /** this phone's clock when the snake is back (0: not out) */
  const backAt = useRef(0);
  const cur = useRef(d);
  cur.current = d;
  useLayoutEffect(() => {
    const step = () => {
      const x = cur.current;
      const now = api.serverNow();
      const toGo = x.goAt - now;
      count.value = toGo > 0 ? String(Math.ceil(toGo / 1000)) : null;
      const rest = Math.max(0, x.endsAt - now);
      clock.value = fmtClock(rest);
      hot.value = rest <= 10_000;
      const s = Math.ceil((backAt.current - Date.now()) / 1000);
      if (backAt.current && s > 0) back.value = t('snake.player.back', { n: s });
      else if (backAt.current) {
        backAt.current = 0;
        back.value = null;
      }
    };
    const loop = setInterval(step, 200);
    return () => clearInterval(loop);
  }, []);

  const [toast, setToast] = useState<{ text: string; cls: string; show: boolean } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(toastTimer.current), []);
  const say = (text: string, cls = '') => {
    setToast({ text, cls, show: true });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast((x) => x && { ...x, show: false }), 2000);
  };

  // the pit under the pad: the server sends it to the phones that ask for it (again with every new
  // view: after a reconnect it may have to start over)
  const view = usePhoneView(api, 'snake');
  const stage = useRef<PhonePit | null>(null);
  useLayoutEffect(() => {
    api.send({ a: 'view', on: view.on });
  }, [d, view.on]);

  useGameEvent<SnakePlayerEvent>((e, now) => {
    if (e.e === 'tick') {
      setMe({ mass: e.mass, rank: e.rank, alive: !!e.me, fuel: e.fuel, cool: e.cool });
    } else if (e.e === 'pit') {
      const stamp = now ?? api.serverNow();
      stage.current?.tell((s) => s.push(e, stamp));
    } else if (e.e === 'crash') {
      const color = api.player(e.pid).color || '#ffffff';
      stage.current?.tell((s) => s.burst(e.x, e.y, color, e.mass));
    } else if (e.e === 'out') {
      vibrate([200, 80, 200]);
      // the server's clock → this phone's clock
      backAt.current = Date.now() + Math.max(0, e.backAt - api.serverNow());
      say(
        e.by
          ? t('snake.player.outBy', { name: api.player(e.by).name })
          : t(
              e.how === 'wall'
                ? 'snake.player.outWall'
                : e.how === 'self'
                  ? 'snake.player.outSelf'
                  : 'snake.player.out',
            ),
        'bad',
      );
    } else if (e.e === 'kill') {
      vibrate([40, 40, 40]);
      say(t('snake.player.kill', { name: api.player(e.pid).name }), 'good');
    } else if (e.e === 'spawn') {
      backAt.current = 0;
      back.value = null;
      vibrate(30);
    }
  });

  return (
    <div
      class={menu.cls(`sg-pad${me && !me.alive ? ' dead' : ''}${view.on ? ' pp-viewing' : ''}`)}
      style={{ '--c': d.color }}
      ref={pad}
    >
      <PhoneField
        view={view}
        stage={stage}
        make={(box) =>
          new PhonePit(({ SnakeStage, lookOf }) => {
            const looks = d.order.map((pid) => lookOf(api, pid));
            return new SnakeStage(box, d.arena, looks, [], api.serverNow, d.me);
          })
        }
      />
      <div class="sg-hud">
        <div class="sg-hud-l">
          <span class="chip sg-plen">{me ? t('snake.player.length', { n: me.mass }) : ''}</span>
          <span class={me && !me.alive ? 'chip sg-prank hidden' : 'chip sg-prank'}>
            {me?.alive ? t('snake.player.rank', { n: me.rank }) : ''}
          </span>
        </div>
        <div class="sg-hud-c" ref={hudC}>
          <span class={hot.value ? 'chip sg-pclock hot' : 'chip sg-pclock'}>
            <Emoji e="⏱" size={14} cls="inline" /> <span>{clock}</span>
          </span>
        </div>
        <div class="sg-hud-r">
          <PhoneViewButton view={view} say={say} />
          {menu.gear}
          <Face p={api.player(d.me)} size={30} />
        </div>
      </div>
      <div class={back.value ? 'sg-status' : 'sg-status hidden'}>{back.value ?? ''}</div>
      <div class="pp-pad-left sg-left" ref={left} />
      <div class="pp-pad-right sg-right" ref={right} />
      {me?.fuel != null && me.alive && (
        <div class={me.cool ? 'sg-fuel cool' : 'sg-fuel'}>
          <i style={{ width: `${Math.round(me.fuel * 100)}%` }} />
          {me.cool && <span>{t('snake.player.empty')}</span>}
        </div>
      )}
      <div class={count.value ? 'sg-pcount' : 'sg-pcount hidden'}>{count.value ?? ''}</div>
      <div class={toast ? `sg-toast${toast.show ? ' show' : ''} ${toast.cls}` : 'sg-toast'}>
        {toast && <IconText text={toast.text} />}
      </div>
      {matchMedia('(pointer: fine)').matches && <div class="sg-keys">{t('snake.player.keys')}</div>}
      {menu.panel}
    </div>
  );
}

function Break({ data: d, api }: Props<'break'>) {
  const { t } = api;
  const view = usePhoneView(api, 'snake');
  return (
    <div class="p-center sg-pbreak">
      {d.place != null && d.place > 0 && (
        <>
          <div class="qp-big">
            {d.place === 1 ? (
              <Emoji e="🏆" size={16} cls="inline" />
            ) : (
              t('snake.player.place', { n: d.place })
            )}
          </div>
          <div class="big sg-ppts">{t('snake.player.pts', { n: d.pts })}</div>
        </>
      )}
      <div class="muted">{t('snake.player.total', { n: d.total, rank: d.rank })}</div>
      {view.on && <PhoneTop api={api} top={d.top} me={api.me()?.id} />}
      {d.next === 'end' && !view.on && <div class="muted">{t('snake.player.end')}</div>}
    </div>
  );
}
