import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { useSignal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useCss, screenRouter } from '/js/common/ui.js';
import { padSession } from '/js/common/controller/index.js';
import { screen, useGameEvent, type ScreenProps } from '/js/ui/screen.js';
import { Emoji, PlayerIntro } from '/js/ui/components.js';
import {
  clampAngle,
  clampPower,
  decodeSurf,
  trajectory,
  tankY,
  FUEL,
  H,
  MAX_HP,
  PIVOT_Y,
  W,
  WEAPONS,
  type TanksPlayerEvent,
  type TanksPlayerView,
  type TanksTypes,
  type WeaponId,
} from '/shared/games/tanks.js';
import { PALETTES } from './scene.js';
import { WEAPON_ICON, Wind } from './host.js';
import type { PlayerApi } from '/js/common/api.js';

type Api = PlayerApi<TanksTypes>;
type View = TanksPlayerView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/tanks/tanks.css');

/** the aiming guide shows this part of the flight (gravity only – the wind is up to you) */
const GUIDE = 0.4;
/** drag this far from the tank (fraction of the field width) for full power */
const DRAG_FULL = 0.42;

/**
 * Phone of Panzerschlacht: the battlefield as a small map (drag on it to aim: direction = angle,
 * distance = power), − / + for the fine tuning, the weapons, two buttons to drive and FIRE.
 */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, TanksPlayerEvent>(
    root,
    api,
    { intro: screen(Intro), play: screen(Play), watch: screen(Watch), break: screen(Break) },
    { cls: 'tanks-p' },
  );
}

function Intro({ api }: Props<'intro'>) {
  const { t } = api;
  return <PlayerIntro game="tanks" rules={[1, 2, 3].map((n) => t(`tanks.intro.rule${n}`))} />;
}

/** A button that repeats while it is held (first after 350 ms, then every 60 ms). */
function HoldBtn({
  label,
  disabled,
  fn,
}: {
  label: ComponentChildren;
  disabled: boolean;
  fn: () => void;
}) {
  const latest = useRef(fn);
  latest.current = fn;
  const timers = useRef<{
    delay?: ReturnType<typeof setTimeout>;
    rep?: ReturnType<typeof setInterval>;
  }>({});
  const stop = () => {
    clearTimeout(timers.current.delay);
    clearInterval(timers.current.rep);
    timers.current = {};
  };
  useEffect(() => stop, []);
  return (
    <button
      class="tk-hold"
      disabled={disabled}
      onPointerDown={(e) => {
        e.preventDefault();
        if (e.currentTarget.disabled) return;
        latest.current();
        stop();
        timers.current.delay = setTimeout(
          () => (timers.current.rep = setInterval(() => latest.current(), 60)),
          350,
        );
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onPointerLeave={stop}
      onContextMenu={(e) => e.preventDefault()}
    >
      {label}
    </button>
  );
}

/** What I am aiming – kept on the phone while I fiddle, taken from the server at a new turn. */
interface Aim {
  angle: number;
  power: number;
  weapon: WeaponId;
  turn: number;
  fuelStart: number;
  driven: number;
  driveDir: number;
  surf: ReturnType<typeof decodeSurf>;
  surfStr: string;
}

function Play({ data: x, api }: Props<'play'>) {
  const { t, vibrate } = api;
  const [, bump] = useState(0);
  const redraw = () => bump((n) => n + 1);
  const cur = useRef(x);
  cur.current = x;
  const me = () => cur.current.tanks.find((tk) => tk.pid === cur.current.me);

  // ---- the state of my pad: new turn → from the server
  const aim = useRef<Aim | null>(null);
  const seen = useRef<V<'play'> | null>(null);
  /** fired, until the server confirms (the next view) */
  const firing = useRef(false);
  /** the hint on the map is gone once it was dragged on (until the next view) */
  const dragged = useRef(false);
  if (seen.current !== x) {
    seen.current = x;
    firing.current = false;
    dragged.current = false;
    const mine = x.tanks.find((tk) => tk.pid === x.me);
    const a: Aim = (aim.current ??= {
      angle: mine?.angle ?? 45,
      power: mine?.power ?? 60,
      weapon: mine?.weapon ?? 'shell',
      turn: -1,
      fuelStart: x.fuel,
      driven: 0,
      driveDir: 0,
      surf: decodeSurf(x.surf),
      surfStr: x.surf,
    });
    if (x.surf !== a.surfStr) {
      a.surfStr = x.surf;
      a.surf = decodeSurf(x.surf);
    }
    if (x.turn !== a.turn) {
      a.turn = x.turn;
      if (mine) {
        a.angle = mine.angle;
        a.power = mine.power;
        a.weapon = mine.weapon;
      }
      a.fuelStart = x.fuel;
      a.driven = 0;
      a.driveDir = 0;
    }
    if (x.ammo[a.weapon] === 0) a.weapon = 'shell';
  }
  const a = aim.current!;
  const fuelLeft = () => Math.max(0, a.fuelStart - a.driven);
  const canAct = () => cur.current.phase === 'aim' && !!me()?.alive && !me()?.ready;

  // ---- sending
  const aimTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushAim = () => {
    if (aimTimer.current) clearTimeout(aimTimer.current);
    aimTimer.current = null;
    api.send({ a: 'aim', angle: a.angle, power: a.power });
  };
  const setAim = (na0: number, np0: number) => {
    if (!canAct()) return;
    const na = clampAngle(na0),
      np = clampPower(np0);
    if (na === a.angle && np === a.power) return;
    a.angle = na;
    a.power = np;
    redraw();
    if (!aimTimer.current) aimTimer.current = setTimeout(flushAim, 80);
  };
  const changeAngle = (n: number) => setAim(a.angle + n, a.power);
  const changePower = (n: number) => setAim(a.angle, a.power + n);
  const drive = (dir: number) => {
    if (dir && (!canAct() || fuelLeft() <= 0)) return;
    if (dir === a.driveDir) return;
    a.driveDir = dir;
    api.send({ a: 'drive', dir });
    redraw();
  };
  const pickWeapon = (w: WeaponId) => {
    if (!canAct() || cur.current.ammo[w] === 0) return;
    a.weapon = w;
    api.send({ a: 'weapon', w });
    vibrate(8);
    redraw();
  };
  const fire = () => {
    if (!canAct()) return;
    drive(0);
    flushAim();
    api.send({ a: 'fire' });
    vibrate([30, 30, 60]);
    firing.current = true;
    redraw();
  };

  const pad = useRef<HTMLDivElement>(null);
  const map = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const release = padSession(pad.current!, { landscape: false });
    return () => {
      if (aim.current?.driveDir) api.send({ a: 'drive', dir: 0 });
      if (aimTimer.current) clearTimeout(aimTimer.current);
      release();
    };
  }, []);

  // ---- the map (after every render)
  useLayoutEffect(() => {
    const c = map.current!;
    const mc = c.getContext('2d')!;
    const pal = PALETTES[x.theme] ?? PALETTES.meadow;
    const s = 0.5;
    mc.imageSmoothingEnabled = false;
    // a dark sky on every theme, so the ground always stands out
    mc.fillStyle = '#0d0820';
    mc.fillRect(0, 0, c.width, c.height);
    mc.fillStyle = '#1a1033';
    mc.fillRect(0, c.height * 0.4, c.width, c.height * 0.6);
    const surf = a.surf;
    for (let px = 0; px < W; px += 2) {
      const y = Math.min(surf[px], surf[px + 1] ?? surf[px]);
      mc.fillStyle = pal.top;
      mc.fillRect(px * s, Math.floor(y * s), 1, 1);
      mc.fillStyle = pal.body;
      mc.fillRect(px * s, Math.floor(y * s) + 1, 1, c.height);
    }
    for (const cr of x.crates) {
      mc.fillStyle = '#c8965a';
      mc.fillRect(cr.x * s - 2, cr.y * s - 4, 4, 4);
    }
    const mine = me();
    // the aiming guide (no wind, only the first part of the flight)
    if (mine?.alive && x.phase === 'aim') {
      const { pts } = trajectory(mine.x, mine.y, a.angle, a.power, 0, null);
      const n = Math.max(4, Math.floor(pts.length * GUIDE));
      mc.fillStyle = '#ffffff';
      for (let i = 1; i < Math.min(n, pts.length); i += 2) {
        mc.globalAlpha = 1 - i / n;
        mc.fillRect(Math.round(pts[i][0] * s), Math.round(pts[i][1] * s), 2, 2);
      }
      mc.globalAlpha = 1;
    }
    for (const tk of x.tanks) {
      const p = api.player(tk.pid);
      const tx = tk.x * s,
        ty = tk.y * s;
      const isMe = tk.pid === x.me;
      if (tk.alive) {
        const ang = ((isMe ? a.angle : tk.angle) * Math.PI) / 180;
        mc.strokeStyle = '#140c1c';
        mc.lineWidth = 2;
        mc.beginPath();
        mc.moveTo(tx, ty - PIVOT_Y * s);
        mc.lineTo(tx + Math.cos(ang) * 6, ty - PIVOT_Y * s - Math.sin(ang) * 6);
        mc.stroke();
      }
      mc.fillStyle = '#140c1c';
      mc.fillRect(tx - 5, ty - 5, 10, 6);
      mc.fillStyle = tk.alive ? p.color || '#ff4f9a' : '#4a4858';
      mc.fillRect(tx - 4, ty - 4, 8, 4);
      if (isMe && tk.alive) {
        mc.strokeStyle = '#ffffff';
        mc.lineWidth = 1;
        mc.strokeRect(tx - 7.5, ty - 7.5, 15, 10);
        // a little arrow above
        mc.fillStyle = '#ffffff';
        mc.fillRect(tx - 2, ty - 14, 5, 1);
        mc.fillRect(tx - 1, ty - 13, 3, 1);
        mc.fillRect(tx, ty - 12, 1, 1);
      }
    }
  });

  // ---- aiming on the map: direction from the tank = angle, distance = power
  const dragging = useRef(false);
  const aimFrom = (e: PointerEvent) => {
    const mine = me();
    if (!mine || !canAct()) return;
    const r = map.current!.getBoundingClientRect();
    const fx = ((e.clientX - r.left) / r.width) * W;
    const fy = ((e.clientY - r.top) / r.height) * H;
    const dx = fx - mine.x,
      dy = mine.y - PIVOT_Y - fy;
    let ang = (Math.atan2(dy, dx) * 180) / Math.PI;
    if (dy < 0) ang = dx >= 0 ? 0 : 180;
    const p = (Math.hypot(dx, Math.max(0, dy)) / (W * DRAG_FULL)) * 100;
    setAim(ang, p);
  };
  const endDrag = () => {
    if (!dragging.current) return;
    dragging.current = false;
    flushAim();
  };

  // ---- the clock
  const clock = useSignal('');
  const hot = useSignal(false);
  useLayoutEffect(() => {
    const step = () => {
      const c = cur.current;
      const left = Math.max(0, c.endsAt - api.serverNow());
      clock.value = c.phase === 'aim' ? `⏱ ${Math.ceil(left / 1000)}` : '⏱ –';
      hot.value = c.phase === 'aim' && left < 5000;
    };
    const loop = setInterval(step, 200);
    return () => clearInterval(loop);
  }, []);

  // ---- keyboard (computers)
  const keys = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
    const big = e.shiftKey ? 5 : 1;
    const k = e.key.toLowerCase();
    if (e.type === 'keyup') {
      if ((k === 'a' && a.driveDir < 0) || (k === 'd' && a.driveDir > 0)) drive(0);
      return;
    }
    if (k === 'arrowleft') changeAngle(big);
    else if (k === 'arrowright') changeAngle(-big);
    else if (k === 'arrowup') changePower(big);
    else if (k === 'arrowdown') changePower(-big);
    else if (k === 'a' && !e.repeat) drive(-1);
    else if (k === 'd' && !e.repeat) drive(1);
    else if (k === 'q' || k === 'e') {
      const list = WEAPONS.filter((w) => cur.current.ammo[w] !== 0);
      const i = list.indexOf(a.weapon);
      pickWeapon(list[(i + (k === 'e' ? 1 : list.length - 1)) % list.length]);
    } else if (k === ' ' || k === 'enter') fire();
    else return;
    e.preventDefault();
  };
  const keysFn = useRef(keys);
  keysFn.current = keys;
  useEffect(() => {
    const k = (e: KeyboardEvent) => keysFn.current(e);
    window.addEventListener('keydown', k);
    window.addEventListener('keyup', k);
    return () => {
      window.removeEventListener('keydown', k);
      window.removeEventListener('keyup', k);
    };
  }, []);

  // ---- what my shot did
  const [toast, setToast] = useState<{ lines: string[]; cls: string; on: boolean } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(toastTimer.current), []);
  useGameEvent<TanksPlayerEvent>((e) => {
    const c = cur.current;
    if (e.e === 'aim') {
      // everybody's position and barrel (and how far I drove)
      e.t.forEach(([x10, ang], i: number) => {
        const tk = c.tanks[i];
        if (!tk || !tk.alive) return;
        const nx = x10 / 10;
        if (tk.pid === c.me) a.driven += Math.abs(nx - tk.x);
        else tk.angle = ang;
        tk.x = nx;
        tk.y = tankY(a.surf, nx);
      });
      if (fuelLeft() <= 0 && a.driveDir) drive(0);
      redraw();
      return;
    }
    const lines: string[] = [];
    for (const pid of e.kills) lines.push(t('tanks.player.kill', { name: api.player(pid).name }));
    if (e.dealt) lines.push(t('tanks.player.dealt', { n: e.dealt }));
    if (e.taken) lines.push(t('tanks.player.taken', { n: e.taken }));
    for (const g of e.gifts) lines.push(t('tanks.player.gift', { name: t(`tanks.weapon.${g}`) }));
    if (e.died)
      lines.push(
        e.by === c.me
          ? t('tanks.player.destroyedSelf')
          : e.by
            ? t('tanks.player.destroyedBy', { name: api.player(e.by).name })
            : t('tanks.player.destroyed'),
      );
    if (!lines.length) lines.push(t('tanks.player.miss'));
    if (e.died) vibrate([220, 80, 220]);
    else if (e.kills.length) vibrate([40, 40, 40, 40, 120]);
    else if (e.taken) vibrate(120);
    else if (e.dealt) vibrate([30, 30, 30]);
    const cls = e.died || (e.taken && !e.dealt) ? 'bad' : e.dealt || e.kills.length ? 'good' : '';
    setToast({ lines, cls, on: true });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast((o) => o && { ...o, on: false }), 3200);
  });

  // ---- the pad
  const mine = me();
  const alive = !!mine?.alive;
  const ready = !!mine?.ready;
  const act = canAct();
  const hp = mine ? Math.max(0, mine.hp) : 0;
  const noFuel = fuelLeft() <= 0;
  let msg = '';
  let msgCls = '';
  if (x.phase === 'over') {
    const won = x.winners.includes(x.me);
    msg = won ? t('tanks.player.won') : t('tanks.player.lost');
    msgCls = won ? 'won' : '';
  } else if (!alive) msg = t('tanks.player.destroyed');
  else if (x.phase === 'fire') msg = t('tanks.player.watchTv');
  const driveBtn = (dir: number, label: string) => (
    <button
      class={a.driveDir === dir ? 'tk-drive on' : 'tk-drive'}
      disabled={!act || noFuel}
      onPointerDown={(e) => {
        e.preventDefault();
        if (e.currentTarget.disabled) return;
        drive(dir);
      }}
      onPointerUp={() => drive(0)}
      onPointerCancel={() => drive(0)}
      onPointerLeave={() => a.driveDir === dir && drive(0)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {label}
    </button>
  );
  const done = ready && x.phase === 'aim';
  return (
    <div class={act ? 'tk-pad' : 'tk-pad locked'} ref={pad}>
      <div class="tk-phud">
        <span class="chip tk-pturn">
          {t('tanks.player.turn', { n: x.turn, total: x.maxTurns })}
        </span>
        <span class={hot.value ? 'chip tk-pclock hot' : 'chip tk-pclock'}>{clock}</span>
        <span class="tk-pwind">
          <Wind api={api} wind={x.wind} />
        </span>
        <span class="chip tk-php" style={{ '--tc': x.team?.color || 'transparent' }}>
          <span>❤</span>
          <span class="tk-php-bar">
            <span
              class={`tk-php-fill ${hp > 50 ? 'ok' : hp > 25 ? 'mid' : 'low'}`}
              style={{ width: `${(hp / MAX_HP) * 100}%` }}
            />
          </span>
          <b>{String(hp)}</b>
        </span>
      </div>
      <div class="tk-pmain">
        <div class="tk-mapbox">
          <canvas
            class="tk-map"
            width={W / 2}
            height={H / 2}
            ref={map}
            onPointerDown={(e) => {
              if (!canAct()) return;
              dragging.current = true;
              map.current!.setPointerCapture(e.pointerId);
              aimFrom(e);
              dragged.current = true;
              redraw();
            }}
            onPointerMove={(e) => dragging.current && aimFrom(e)}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          />
          <div class={!act || dragged.current ? 'tk-hint hidden' : 'tk-hint'}>
            {t('tanks.player.hint')}
          </div>
        </div>
        <div class="tk-controls">
          <div class="tk-row">
            <span class="tk-lbl">{t('tanks.player.angle')}</span>
            {/* the barrel turns left (angle up) or right (angle down) */}
            <HoldBtn label="◀" disabled={!act} fn={() => changeAngle(1)} />
            <span class="tk-val">
              {a.angle === 90 ? '90°' : a.angle > 90 ? `◀ ${180 - a.angle}°` : `${a.angle}° ▶`}
            </span>
            <HoldBtn label="▶" disabled={!act} fn={() => changeAngle(-1)} />
          </div>
          <div class="tk-row">
            <span class="tk-lbl">{t('tanks.player.power')}</span>
            <HoldBtn label="−" disabled={!act} fn={() => changePower(-1)} />
            <div class="tk-power">
              <div class="tk-power-fill" style={{ width: `${a.power}%` }} />
              <span class="tk-val">{String(a.power)}</span>
            </div>
            <HoldBtn label="+" disabled={!act} fn={() => changePower(1)} />
          </div>
          <div class="tk-weapons">
            {WEAPONS.filter((w) => w === 'shell' || x.ammo[w] !== 0 || a.weapon === w).map((w) => {
              const n = x.ammo[w];
              return (
                <button
                  class={a.weapon === w ? 'tk-weapon on' : 'tk-weapon'}
                  onClick={() => pickWeapon(w)}
                  disabled={n === 0 || !act}
                >
                  <Emoji e={WEAPON_ICON[w]} size={26} />
                  <span class="tk-wname">{t(`tanks.weapon.${w}`)}</span>
                  <span class="tk-wcount">{n < 0 ? '∞' : `×${n}`}</span>
                </button>
              );
            })}
          </div>
          <div class="tk-row tk-drive-row">
            {driveBtn(-1, '◀')}
            <div class="tk-fuel">
              <span class="tk-fuel-lbl">{`⛽ ${t('tanks.player.fuel')}`}</span>
              <div class="tk-fuel-fill" style={{ width: `${(fuelLeft() / FUEL) * 100}%` }} />
            </div>
            {driveBtn(1, '▶')}
          </div>
          <button
            class={done ? 'btn tk-fire done' : 'btn tk-fire'}
            disabled={!act || firing.current}
            onClick={fire}
          >
            {done ? `✔ ${t('tanks.player.locked')}` : t('tanks.player.fire')}
          </button>
        </div>
      </div>
      <div class={`tk-status${msg ? '' : ' hidden'}${msgCls ? ` ${msgCls}` : ''}`}>{msg}</div>
      <div class={toast ? `tk-toast${toast.on ? ' show' : ''} ${toast.cls}` : 'tk-toast'}>
        {toast?.lines.map((l) => (
          <div>{l}</div>
        ))}
      </div>
      {matchMedia('(pointer: fine)').matches && <div class="tk-keys">{t('tanks.player.keys')}</div>}
    </div>
  );
}

function Watch({ api }: Props<'watch'>) {
  return (
    <div class="p-center tk-pwatch">
      <Emoji e="📺" size={72} />
      <div class="qp-big">{api.t('tanks.player.watchLate')}</div>
    </div>
  );
}

function Break({ data: d, api }: Props<'break'>) {
  const { t } = api;
  return (
    <div class="p-center tk-pbreak">
      <div class="qp-big">{d.place === 1 ? '🏆' : t('tanks.player.place', { n: d.place })}</div>
      <div class="big tk-ppts">{t('tanks.player.pts', { n: d.pts })}</div>
      <div>{t('tanks.player.stats', { dmg: d.dmg, kills: d.kills })}</div>
      <div class="muted">{t('tanks.player.total', { n: d.total, rank: d.rank })}</div>
      {d.next === 'end' && <div class="muted">{t('tanks.player.end')}</div>}
    </div>
  );
}
