import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { useCss, screenRouter } from '/js/common/ui.js';
import { padSession } from '/js/common/controller/index.js';
import { screen, useGameEvent, type ScreenProps } from '/js/ui/screen.js';
import { Emoji, Face, PlayerIntro, TimerBar } from '/js/ui/components.js';
import { ZoomView } from '/js/common/zoom.js';
import {
  clampAngle,
  clampPower,
  decodeSurf,
  trajectory,
  tankY,
  gunSide,
  pivot,
  BARREL,
  FUEL,
  H,
  MAX_HP,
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

/**
 * Phone of Panzerschlacht (laid out like Besiedeln's: the others' faces on top, the timer, the
 * map, the controls; the emote bar stays below): the battlefield as a map to zoom into
 * (ZoomView), angle and power as bars to drag along (or ◀ ▶ / − +), the weapons, two buttons to
 * drive and FIRE. One after another: the controls wake up when it is my shot.
 */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, TanksPlayerEvent>(
    root,
    api,
    { intro: screen(Intro), play: screen(Play), break: screen(Break) },
    { cls: 'tanks-p' },
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  const turns = d.mode === 'turns';
  const rules = [
    t(turns ? 'tanks.intro.rule1Turns' : 'tanks.intro.rule1'),
    t(turns ? 'tanks.intro.rule2Turns' : 'tanks.intro.rule2'),
    t('tanks.intro.rule3'),
  ];
  return <PlayerIntro game="tanks" rules={rules} />;
}

/** A button that repeats while it is held (first after 350 ms, then every 60 ms). */
function HoldBtn({
  label,
  title,
  disabled,
  fn,
}: {
  label: ComponentChildren;
  title: string;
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
      title={title}
      aria-label={title}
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

/**
 * A bar with an icon and the value in the middle (no words: the same in every language). `fill`
 * (0 … 1) fills it from the left, `thumb` (0 … 1) marks a spot; with `onSet` a finger dragged
 * along it sets the value (0 … 1 from left to right).
 */
function Bar({
  icon,
  value,
  title,
  cls,
  fill,
  thumb,
  disabled = false,
  onSet,
  onEnd,
}: {
  icon: string;
  value: ComponentChildren;
  title: string;
  cls: string;
  fill?: number;
  thumb?: number;
  disabled?: boolean;
  onSet?: (f: number) => void;
  onEnd?: () => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  const drag = useRef(false);
  const at = (e: PointerEvent) => {
    const r = el.current!.getBoundingClientRect();
    onSet?.(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)));
  };
  const end = () => {
    if (!drag.current) return;
    drag.current = false;
    onEnd?.();
  };
  return (
    <div
      ref={el}
      class={`tk-bar ${cls}${onSet ? ' touch' : ''}${disabled ? ' off' : ''}`}
      role={onSet ? 'slider' : 'meter'}
      aria-label={title}
      title={title}
      onPointerDown={(e) => {
        if (!onSet || disabled) return;
        e.preventDefault();
        drag.current = true;
        el.current!.setPointerCapture(e.pointerId);
        at(e);
      }}
      onPointerMove={(e) => drag.current && at(e)}
      onPointerUp={end}
      onPointerCancel={end}
    >
      {fill !== undefined && <div class="tk-bar-fill" style={{ width: `${fill * 100}%` }} />}
      {thumb !== undefined && <div class="tk-bar-thumb" style={{ left: `${thumb * 100}%` }} />}
      <span class="tk-bar-label">
        <Emoji e={icon} size={22} />
        <span class="tk-val">{value}</span>
      </span>
    </div>
  );
}

/** A little tank with a thick arrow: drive (not a slider's − / +). */
function DriveIcon({ dir }: { dir: number }) {
  return (
    <svg
      class="tk-drive-icon"
      viewBox="0 0 26 14"
      width="39"
      height="21"
      shape-rendering="crispEdges"
      aria-hidden="true"
      style={dir < 0 ? { transform: 'scaleX(-1)' } : undefined}
    >
      <g fill="currentColor">
        {/* the tank (facing the way it drives) */}
        <rect x="1" y="10" width="13" height="3" opacity="0.6" />
        <rect x="2" y="6" width="11" height="4" />
        <rect x="4" y="3" width="4" height="3" />
        <rect x="9" y="5" width="5" height="1" />
        {/* the arrow */}
        <rect x="16" y="6" width="5" height="3" />
        <rect x="20" y="3" width="1" height="9" />
        <rect x="21" y="4" width="1" height="7" />
        <rect x="22" y="5" width="1" height="5" />
        <rect x="23" y="6" width="1" height="3" />
        <rect x="24" y="7" width="1" height="1" />
      </g>
    </svg>
  );
}

/** What I am aiming – kept on the phone while I fiddle, taken from the server at a new turn. */
interface Aim {
  angle: number;
  power: number;
  weapon: WeaponId;
  /** the turn (and, one after another, the shot) it belongs to */
  turn: string;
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
  const myGo = () => !cur.current.active || cur.current.active === cur.current.me;

  // ---- the state of my pad: new turn (or my next shot) → from the server
  const aim = useRef<Aim | null>(null);
  const seen = useRef<V<'play'> | null>(null);
  /** fired, until the server confirms (the next view) */
  const firing = useRef(false);
  if (seen.current !== x) {
    seen.current = x;
    firing.current = false;
    const mine = x.tanks.find((tk) => tk.pid === x.me);
    const a: Aim = (aim.current ??= {
      angle: mine?.angle ?? 45,
      power: mine?.power ?? 60,
      weapon: mine?.weapon ?? 'shell',
      turn: '',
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
    const turn = `${x.turn}|${x.active ?? ''}`;
    if (turn !== a.turn) {
      a.turn = turn;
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
  const canAct = () => cur.current.phase === 'aim' && !!me()?.alive && !me()?.ready && myGo();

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
  const mapBox = useRef<HTMLDivElement>(null);
  const map = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const release = padSession(pad.current!, { landscape: false });
    return () => {
      if (aim.current?.driveDir) api.send({ a: 'drive', dir: 0 });
      if (aimTimer.current) clearTimeout(aimTimer.current);
      release();
    };
  }, []);

  // ---- the map: pinch / wheel / + − ⟲ to zoom, drag to look around (the shared ZoomView)
  useLayoutEffect(() => {
    const c = document.createElement('canvas');
    c.className = 'tk-map';
    c.width = W;
    c.height = H;
    map.current = c;
    const zoom = new ZoomView(c, { cls: 'tk-zoom' });
    mapBox.current!.prepend(zoom.wrap);
    return () => zoom.wrap.remove();
  }, []);
  // everybody's face over their tank (loads once per player)
  const faces = useRef(new Map<string, HTMLCanvasElement>()).current;
  const faceOf = (pid: string) => {
    let f = faces.get(pid);
    if (!f) faces.set(pid, (f = api.faceEl(api.player(pid), 24, '', 'idle', { react: false })));
    return f;
  };

  // ---- drawing the map (after every render)
  useLayoutEffect(() => {
    const c = map.current;
    if (!c) return;
    const mc = c.getContext('2d')!;
    const pal = PALETTES[x.theme] ?? PALETTES.meadow;
    mc.imageSmoothingEnabled = false;
    // a dark sky on every theme, so the ground always stands out
    mc.fillStyle = '#0d0820';
    mc.fillRect(0, 0, W, H);
    mc.fillStyle = '#1a1033';
    mc.fillRect(0, H * 0.4, W, H * 0.6);
    const surf = a.surf;
    for (let px = 0; px < W; px++) {
      mc.fillStyle = pal.top;
      mc.fillRect(px, surf[px], 1, 2);
      mc.fillStyle = pal.body;
      mc.fillRect(px, surf[px] + 2, 1, H);
    }
    for (const cr of x.crates) {
      mc.fillStyle = '#140c1c';
      mc.fillRect(cr.x - 5, cr.y - 9, 11, 10);
      mc.fillStyle = '#c8965a';
      mc.fillRect(cr.x - 4, cr.y - 8, 9, 8);
    }
    const mine = me();
    // the aiming guide (no wind, only the first part of the flight): a line that fades out
    if (mine?.alive && x.phase === 'aim' && myGo()) {
      const { pts } = trajectory(mine.x, mine.y, a.angle, a.power, 0, null);
      const n = Math.min(pts.length, Math.max(4, Math.floor(pts.length * GUIDE)));
      mc.strokeStyle = '#ffffff';
      mc.lineWidth = 3;
      mc.lineCap = 'round';
      for (let i = 1; i < n; i++) {
        mc.globalAlpha = Math.max(0, 1 - i / n);
        mc.beginPath();
        mc.moveTo(pts[i - 1][0], pts[i - 1][1]);
        mc.lineTo(pts[i][0], pts[i][1]);
        mc.stroke();
      }
      mc.globalAlpha = 1;
    }
    for (const tk of x.tanks) {
      const p = api.player(tk.pid);
      const isMe = tk.pid === x.me;
      const angle = isMe ? a.angle : tk.angle;
      const side = gunSide(angle);
      const tx = Math.round(tk.x),
        ty = Math.round(tk.y);
      if (tk.alive) {
        const ang = (angle * Math.PI) / 180;
        const [px, py] = pivot(tx, ty, side);
        mc.strokeStyle = '#c9bfe8';
        mc.lineWidth = 3;
        mc.lineCap = 'butt';
        mc.beginPath();
        mc.moveTo(px, py);
        mc.lineTo(px + Math.cos(ang) * BARREL, py - Math.sin(ang) * BARREL);
        mc.stroke();
      }
      mc.fillStyle = '#140c1c';
      mc.fillRect(tx - 14, ty - 13, 28, 14);
      mc.fillStyle = tk.alive ? p.color || '#ff4f9a' : '#4a4858';
      mc.fillRect(tx - 12, ty - 12, 24, 7);
      mc.fillStyle = '#2a2838';
      mc.fillRect(tx - 13, ty - 4, 26, 4);
      if (!tk.alive) continue;
      // the player in it: their face
      const fx = tx - side * 3 - 9;
      mc.fillStyle = '#140c1c';
      mc.fillRect(fx - 1, ty - 32, 20, 20);
      try {
        mc.drawImage(faceOf(tk.pid), fx, ty - 31, 18, 18);
      } catch {
        /* not loaded yet */
      }
      const active = x.active === tk.pid;
      if (isMe || active) {
        // a box around it, an arrow above (mine: white, whose shot it is: yellow)
        mc.strokeStyle = isMe ? '#ffffff' : '#ffd23f';
        mc.lineWidth = 2;
        mc.strokeRect(tx - 17, ty - 36, 34, 38);
        mc.fillStyle = mc.strokeStyle;
        for (let i = 0; i < 4; i++) mc.fillRect(tx - 4 + i, ty - 46 + i, 9 - i * 2, 1);
      }
    }
  });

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
    // one after another: the others' shots only matter when they hit me
    if (!lines.length && c.active && c.active !== c.me) return;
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
  // 📳 my shot: buzz now (one after another) and shortly before the time is up
  const owes = x.phase === 'aim' && alive && !ready && myGo();
  useEffect(() => {
    api.attention(
      owes
        ? { key: `${x.key}:${x.turn}:${x.active ?? ''}`, endsAt: x.endsAt, turn: !!x.active }
        : null,
    );
  }, [owes, x.key, x.turn, x.active, x.endsAt]);
  let msg = '';
  let msgCls = '';
  if (x.phase === 'over') {
    const won = x.winners.includes(x.me);
    msg = won ? t('tanks.player.won') : t('tanks.player.lost');
    msgCls = won ? 'won' : '';
  } else if (!alive) msg = t('tanks.player.destroyed');
  else if (x.phase === 'fire') msg = t('tanks.player.watchTv');
  else if (x.active && x.active !== x.me)
    msg = t('tanks.player.waitFor', { name: api.player(x.active).name });
  else if (x.active === x.me && !ready) {
    msg = t('tanks.player.yourTurn');
    msgCls = 'mine';
  }
  const driveBtn = (dir: number) => (
    <button
      class={a.driveDir === dir ? 'tk-drive on' : 'tk-drive'}
      title={t('tanks.player.drive')}
      aria-label={`${t('tanks.player.drive')} ${dir < 0 ? '←' : '→'}`}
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
      <DriveIcon dir={dir} />
    </button>
  );
  const done = ready && x.phase === 'aim';
  // the angle bar: the barrel points left at the left end, right at the right end
  const angleText =
    a.angle === 90 ? '90°' : a.angle > 90 ? `◀ ${180 - a.angle}°` : `${a.angle}° ▶`;
  const others = x.tanks.filter((tk) => tk.pid !== x.me);
  return (
    <div class={act ? 'g-col tk-pad' : 'g-col tk-pad locked'} ref={pad}>
      <div class="tk-head">
        <span class="tk-me" style={{ '--tc': x.team?.color || 'transparent' }}>
          <Face p={api.player(x.me)} size={26} />
          <span class="tk-php-bar">
            <span
              class={`tk-php-fill ${hp > 50 ? 'ok' : hp > 25 ? 'mid' : 'low'}`}
              style={{ width: `${(hp / MAX_HP) * 100}%` }}
            />
          </span>
          <b>{String(hp)}</b>
        </span>
        <div class="tk-others">
          {others.map((tk) => (
            <span
              class={`tk-other${x.active === tk.pid ? ' turn' : ''}${tk.alive ? '' : ' dead'}`}
              style={{ '--c': api.player(tk.pid).color || '#ff4f9a' }}
            >
              <Face p={api.player(tk.pid)} size={20} />
              <span
                class="tk-other-hp"
                style={{ width: `${(Math.max(0, tk.hp) / MAX_HP) * 100}%` }}
              />
            </span>
          ))}
        </div>
        <span class="tk-pwind">
          <Wind api={api} wind={x.wind} />
        </span>
        <span class="chip tk-pturn">
          {t('tanks.player.turn', { n: x.turn, total: x.maxTurns })}
        </span>
      </div>
      <TimerBar endsAt={x.phase === 'aim' ? x.endsAt : null} />
      <div class="tk-pmain">
        <div class="tk-mapbox" ref={mapBox}>
          <div class={`tk-status${msg ? '' : ' hidden'}${msgCls ? ` ${msgCls}` : ''}`}>{msg}</div>
        </div>
        <div class="tk-controls">
          {/* the barrel turns left (angle up) or right (angle down) */}
          <div class="tk-row">
            <HoldBtn
              label="◀"
              title={t('tanks.player.angle')}
              disabled={!act}
              fn={() => changeAngle(1)}
            />
            <Bar
              icon="📐"
              cls="tk-angle"
              title={t('tanks.player.angle')}
              value={angleText}
              thumb={1 - a.angle / 180}
              disabled={!act}
              onSet={(f) => setAim(Math.round(180 - f * 180), a.power)}
              onEnd={flushAim}
            />
            <HoldBtn
              label="▶"
              title={t('tanks.player.angle')}
              disabled={!act}
              fn={() => changeAngle(-1)}
            />
          </div>
          <div class="tk-row">
            <HoldBtn
              label="−"
              title={t('tanks.player.power')}
              disabled={!act}
              fn={() => changePower(-1)}
            />
            <Bar
              icon="💪"
              cls="tk-power"
              title={t('tanks.player.power')}
              value={String(a.power)}
              fill={a.power / 100}
              disabled={!act}
              onSet={(f) => setAim(a.angle, Math.round(f * 100))}
              onEnd={flushAim}
            />
            <HoldBtn
              label="+"
              title={t('tanks.player.power')}
              disabled={!act}
              fn={() => changePower(1)}
            />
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
          <div class="tk-row">
            {driveBtn(-1)}
            <Bar
              icon="⛽"
              cls="tk-fuel"
              title={t('tanks.player.fuel')}
              value={String(Math.round(fuelLeft()))}
              fill={fuelLeft() / FUEL}
              disabled={!act || noFuel}
            />
            {driveBtn(1)}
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
      <div class={toast ? `tk-toast${toast.on ? ' show' : ''} ${toast.cls}` : 'tk-toast'}>
        {toast?.lines.map((l) => (
          <div>{l}</div>
        ))}
      </div>
      {matchMedia('(pointer: fine)').matches && <div class="tk-keys">{t('tanks.player.keys')}</div>}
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
