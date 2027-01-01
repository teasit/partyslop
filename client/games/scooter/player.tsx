import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { useSignal } from '@preact/signals';
import { useCss, screenRouter } from '/js/common/ui.js';
import { joystick, padButton } from '/js/common/controller/index.js';
import { pingMeter } from '/js/common/ping.js';
import { chipSound } from '/js/common/sound-panel.js';
import {
  EmoteStrip,
  PadKeys,
  PadToast,
  useController,
  useListener,
  usePadMenu,
  usePadSession,
  usePadToast,
} from '/js/ui/pad.js';
import { screen, useEmote, useGameEvent, type ScreenProps } from '/js/ui/screen.js';
import { PhoneTop } from '/js/ui/phoneview.js';
import { Emoji, PlayerIntro, useMount, useWidget } from '/js/ui/components.js';
import type { PlayerApi } from '/js/common/api.js';
import {
  EMOTE_CD,
  MAX_CHARGE,
  NO_STICK,
  ringWarning,
  type ScooterEvent,
  type ScooterPlayerView,
  type ScooterTypes,
} from '/shared/games/scooter.js';
import { HOWTO } from './howto.js';
import { Round, riderOf } from './round.js';
import { ScooterScene } from './scene.js';
import { ScooterSound } from './sound.js';

type Api = PlayerApi<ScooterTypes>;
type V<S extends ScooterPlayerView['screen']> = Extract<ScooterPlayerView, { screen: S }>;
type Props<S extends ScooterPlayerView['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/scooter/scooter.css');

/**
 * Phone of Autoscooter: the own car in 3D from behind, the controls on top of it as in Kart – the
 * stick on the left, the big button on the right, the look back above it. Whoever is out sees the
 * platform from the side.
 */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<ScooterPlayerView, Api, ScooterEvent>(
    root,
    api,
    { intro: screen(Intro), play: screen(Play), break: screen(Break) },
    { cls: 'scooter-p', landscape: true },
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  return (
    <PlayerIntro
      game="scooter"
      rules={['rule1', 'rule2', d.shrink ? 'rule4' : 'rule3'].map((k) =>
        api.t(`scooter.intro.${k}`),
      )}
      landscape
      howto={HOWTO}
    />
  );
}

function Play({ data: d, api }: Props<'play'>) {
  const { t, vibrate, audio } = api;
  const pad = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const stick = useWidget(() => joystick({ label: t('scooter.player.stick') }));
  const boost = useWidget(() =>
    padButton({ label: t('scooter.player.boost'), class: 'as-boost' }, t('scooter.player.boost')),
  );
  const rear = useWidget(() =>
    padButton({ label: t('scooter.player.rear'), class: 'as-rear' }, api.emojiImg('👀', 32)),
  );
  const ping = useWidget(
    () => pingMeter(api),
    (m) => m.stop(),
  );
  const left = useMount<HTMLDivElement>(stick);
  const boostBox = useMount<HTMLDivElement>(boost);
  const rearBox = useMount<HTMLDivElement>(rear);
  const pingBox = useMount<HTMLDivElement>(ping.el);
  // (a PC draws the 3D view, too: the pad fills its screen)
  usePadSession(pad, { desk: false });
  const ctl = useController(() => ({
    send: (s) => api.send({ a: 'pad', ...s }),
    stick,
    buttons: [{ el: boost, bit: 0, key: ' ' }],
  }));
  const menu = usePadMenu(api, 'scooter.pad', {
    stick,
    radius: 64,
    ctl,
    options: {
      labels: { invertX: t('scooter.player.axisX'), invertY: t('scooter.player.axisY') },
    },
  });

  // ---- the look back: held, also with R
  const looking = useRef(false);
  useListener(rear, 'hold', (e) => (looking.current = (e as CustomEvent<boolean>).detail));
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'r' || e.ctrlKey || e.metaKey) return;
      looking.current = e.type === 'keydown';
    };
    const blur = () => (looking.current = false);
    window.addEventListener('keydown', key);
    window.addEventListener('keyup', key);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', key);
      window.removeEventListener('keyup', key);
      window.removeEventListener('blur', blur);
    };
  }, []);

  // ---- one tap turns this phone's sounds on and off
  const [sfx] = useState(() => chipSound(audio, 'sfx'));
  const [muted, setMuted] = useState(audio.sfxMuted);
  useEffect(() => audio.onVolumeChange(() => setMuted(audio.sfxMuted)), []);

  const [toast, say] = usePadToast(1800);
  const count = useSignal('');
  const charge = useSignal(0);
  const up = useSignal(d.order.length);
  const alarm = useSignal(false);
  const late = !d.order.includes(d.me);
  const [fallen, setFallen] = useState(false);

  // ---- the round
  const round = useRef<Round | null>(null);
  const [sound] = useState(() => new ScooterSound(audio));
  useLayoutEffect(() => {
    const riders = d.order.map((pid) => riderOf((p) => api.player(p), pid));
    const scene = new ScooterScene({
      parent: box.current!,
      view: 'chase',
      r0: d.r0,
      riders,
      me: d.me,
    });
    const r = (round.current = new Round(scene, d, api.serverNow, d.me));
    setFallen(r.out.has(d.me));
    let sec = -1;
    scene.ready.then(() =>
      scene.stage.onFrame((dt) => {
        if (!scene.built) return;
        const now = r.t;
        r.way = (ping.value() ?? 0) / 2;
        r.steer(ctl.current?.state ?? NO_STICK);
        r.frame(dt);
        if (r.mine) scene.follow(r.mine, dt, looking.current);
        else scene.overview(dt);
        scene.tick(dt);
        const s = Math.ceil(-now);
        if (s !== sec && s > 0 && s <= 3) audio.tick(true);
        else if (s === 0 && sec > 0) {
          audio.ding();
          vibrate(40);
        }
        sec = s;
        count.value = now < 0 ? String(s) : now < 0.8 ? t('scooter.board.go') : '';
        const n = r.mine?.charge ?? 0;
        if (n === MAX_CHARGE && charge.value < n) say(t('scooter.player.ready'), 'good');
        charge.value = n;
        up.value = r.left;
        const next = ringWarning(now, r.view.shrink) !== null && !!r.mine;
        if (next && !alarm.value) vibrate([60, 60, 60]);
        alarm.value = next;
        if (r.mine) sound.rings(now, r.view.shrink);
        // the edge glows red the closer it is
        const edge = r.edge.toFixed(2);
        if (pad.current!.style.getPropertyValue('--edge') !== edge)
          pad.current!.style.setProperty('--edge', edge);
      }),
    );
    return () => {
      scene.destroy();
      round.current = null;
    };
  }, []);
  useLayoutEffect(() => {
    round.current!.update(d);
    setFallen(round.current!.out.has(d.me));
  }, [d]);

  useListener(boost, 'press', () => {
    if (round.current?.mine && !charge.value && round.current.t > 0) say(t('scooter.player.empty'));
  });
  const name = (pid: string) => api.player(pid).name;
  useGameEvent<ScooterEvent>((e, now) => {
    round.current?.event(e, now);
    if (e.e === 'boost' && e.pid === d.me) {
      sound.boost(e.n);
      vibrate(20 + e.n * 25);
    } else if (e.e === 'hit' && (e.a === d.me || e.b === d.me)) {
      sound.hit(e.v);
      vibrate(Math.min(120, Math.round(20 + e.v * 7)));
    } else if (e.e === 'chip' && e.pid === d.me) {
      sound.chip();
      vibrate(12);
    } else if (e.e === 'out') {
      if (e.pid === d.me) {
        setFallen(true);
        sound.fall();
        vibrate([200, 80, 200]);
        say(
          e.by ? t('scooter.player.outBy', { name: name(e.by) }) : t('scooter.player.out'),
          'bad',
        );
      } else if (e.by === d.me) {
        audio.ding();
        vibrate([30, 40, 60]);
        say(t('scooter.player.kick', { name: name(e.pid) }), 'good');
      }
    } else if (e.e === 'won') {
      if (e.pids.includes(d.me)) {
        audio.win();
        vibrate([60, 40, 60, 40, 200]);
        say(t('scooter.player.won'), 'good');
      } else if (e.pids.length === 1) say(t('scooter.player.wins', { name: name(e.pids[0]) }));
    }
  });
  useEmote((pid, emote) => !!round.current?.emote(pid, emote));

  const full = charge.value === MAX_CHARGE;
  useLayoutEffect(() => {
    boost.classList.toggle('empty', charge.value === 0);
    boost.classList.toggle('full', full);
  }, [charge.value]);
  const watching = late || fallen;
  return (
    <div
      class={menu.cls(watching ? 'as-pad watching' : 'as-pad')}
      style={{ '--c': d.color }}
      ref={pad}
    >
      <div class="as-3d" ref={box} />
      <div class="as-hud">
        <div class="as-hud-l">
          <span class="as-up">{t('scooter.player.left', { n: up.value })}</span>
          {!watching && (
            <span class="as-charge" aria-label={`${charge.value}/${MAX_CHARGE}`}>
              {Array.from({ length: MAX_CHARGE }, (_, i) => (
                <i key={i} class={i < charge.value ? 'on' : ''} />
              ))}
            </span>
          )}
        </div>
        <div class="as-hud-r">
          <div ref={pingBox} />
          <button
            type="button"
            class="btn tile pp-pad-btn"
            aria-label={t(muted ? 'sound.sfxUnmute' : 'sound.sfxMute')}
            onClick={() => {
              audio.unlock();
              sfx.toggle();
            }}
          >
            <Emoji e={muted ? '🔇' : '🔊'} size={24} />
          </button>
          {menu.gear}
        </div>
      </div>
      {alarm.value && <div class="as-alarm">{t('scooter.player.ring')}</div>}
      {watching && (
        <div class="as-watch">{t(late ? 'scooter.player.late' : 'scooter.player.watch')}</div>
      )}
      <div class="pp-pad-left as-left" ref={left} />
      <EmoteStrip api={api} prefix="as" size={32} cooldown={EMOTE_CD} scroll />
      <div class="pp-pad-right as-right">
        <div class="as-thumb">
          <div ref={rearBox} />
          <div ref={boostBox} />
        </div>
      </div>
      {count.value && <div class="as-big">{count.value}</div>}
      <PadToast toast={toast} />
      {!watching && <PadKeys text={t('scooter.player.keys')} />}
      {menu.panel}
    </div>
  );
}

function Break({ data: d, api }: Props<'break'>) {
  const { t } = api;
  return (
    <div class="p-center as-pbreak">
      {d.place != null && (
        <>
          <div class="qp-big">
            {d.place === 1 ? (
              <Emoji e="🏆" size={16} cls="inline" />
            ) : (
              t('scooter.player.place', { n: d.place })
            )}
          </div>
          <div class="big as-pts">{t('scooter.player.pts', { n: d.pts })}</div>
          {d.kicks > 0 && <div>{t('scooter.break.kicks', { n: d.kicks })}</div>}
        </>
      )}
      <div class="muted">{t('scooter.player.total', { n: d.total, rank: d.rank })}</div>
      <PhoneTop api={api} top={d.top} me={api.me()?.id} />
      {d.next === 'end' && <div class="muted">{t('scooter.player.end')}</div>}
    </div>
  );
}
