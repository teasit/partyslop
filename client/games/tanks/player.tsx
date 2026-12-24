import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { useCss, screenRouter } from '/js/common/ui.js';
import { every } from '/js/common/every.js';
import { padSession } from '/js/common/controller/index.js';
import { screen, type ScreenProps, useAttention, useGameEvent } from '/js/ui/screen.js';
import { Emoji, Face, PlayerIntro, TimerBar } from '/js/ui/components.js';
import { ZoomView } from '/js/common/zoom.js';
import { useWide } from '/js/ui/wide.js';
import { usePageLayout } from '/js/ui/layout.js';
import {
  bomberRun,
  clampAngle,
  clampPower,
  dropAt,
  flight,
  fromView,
  isTargeted,
  rotUp,
  shotFrom,
  BOMBERS,
  BOMB_GAP,
  MAX_HP,
  PIVOT_X,
  PIVOT_Y,
  VEHICLE,
  VEHICLES,
  WEAPONS,
  type TanksPlayerEvent,
  type TanksPlayerView,
  type TanksTypes,
  type Vehicle,
  type WeaponId,
  type World,
} from '/shared/games/tanks.js';
import { BustSprite } from '/js/common/bust.js';
import { Battlefield, type Look, type Overlay } from './scene.js';
import { loadThings, loadedThings, paintGun, paintVehicle, S } from './vehicles.js';
import { Top, WEAPON_ICON, Wind } from './host.js';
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
  return (
    <PlayerIntro
      game="tanks"
      rules={rules}
      // first of all: there are only a few seconds to choose, and the TV has the rules too
      before={d.vehicle && <VehiclePick api={api} vehicle={d.vehicle} />}
    />
  );
}

/** the picture of a vehicle (field px): the driver's hat needs room above it */
const PIC_W = 44,
  PIC_H = 46;

/** What I drive in the next round: every vehicle with me in it, and what it is good at. */
function VehiclePick({ api, vehicle }: { api: Api; vehicle: Vehicle }) {
  const { t, vibrate } = api;
  // at once, the server's answer follows
  const [mine, setMine] = useState(vehicle);
  useEffect(() => setMine(vehicle), [vehicle]);
  const pics = useRef<Partial<Record<Vehicle, HTMLCanvasElement | null>>>({});
  useLayoutEffect(() => {
    const me = api.me();
    const color = me?.color || '#ff4f9a';
    const bust = new BustSprite(me, { react: false });
    let time = 0;
    let shown = '';
    // looked at again and again: the driver breathes, and pictures (hats, vehicles) come in late
    const paint = () => {
      bust.sprite.tick(time);
      const now = `${bust.sprite.version} ${!!loadedThings()}`;
      if (now === shown) return;
      shown = now;
      for (const v of VEHICLES) {
        const c = pics.current[v]?.getContext('2d');
        if (!c) continue;
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.clearRect(0, 0, PIC_W * S, PIC_H * S);
        c.imageSmoothingEnabled = false;
        c.setTransform(S, 0, 0, S, (PIC_W / 2 - 2) * S, (PIC_H - 2) * S);
        paintVehicle(c, { v, color, bust, side: 1, time });
        paintGun(c, PIVOT_X, -PIVOT_Y, Math.PI / 5, color);
      }
    };
    loadThings();
    paint();
    const stop = every(100, () => {
      time += 0.1;
      paint();
    });
    return () => {
      stop();
      bust.destroy();
    };
  }, []);
  return (
    <div class="tk-garage">
      <div class="tk-garage-title">{t('tanks.vehicle.title')}</div>
      <div class="tk-vehicles" role="radiogroup" aria-label={t('tanks.vehicle.title')}>
        {VEHICLES.map((v) => (
          <button
            class={mine === v ? 'tk-vehicle on' : 'tk-vehicle'}
            role="radio"
            aria-checked={mine === v}
            onClick={() => {
              if (mine === v) return;
              setMine(v);
              vibrate(8);
              api.send({ a: 'vehicle', v });
            }}
          >
            <canvas
              width={PIC_W * S}
              height={PIC_H * S}
              ref={(el) => {
                pics.current[v] = el;
              }}
            />
            <b>{t(`tanks.vehicle.${v}`)}</b>
            <span>{t(`tanks.vehicle.${v}Desc`)}</span>
          </button>
        ))}
      </div>
    </div>
  );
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

/** the top of the ground at column x (where a strike lands), a bit above it */
function groundAt(w: World, x: number): number {
  return (dropAt(w, x) ?? w.h) - 2;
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
  /** the marked spot for strikes from above and the teleport, the bomber's direction */
  tx: number;
  ty: number;
  dir: number;
  world: World;
  cells: string;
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
      tx: Math.round(x.world.w - (mine?.x ?? 0)),
      ty: 0,
      dir: (mine?.x ?? 0) < x.world.w / 2 ? 1 : -1,
      world: fromView(x.world),
      cells: x.world.cells,
    });
    if (x.world.cells !== a.cells) {
      a.cells = x.world.cells;
      a.world = fromView(x.world);
    }
    if (!a.ty) a.ty = groundAt(a.world, a.tx);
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
  // the marked spot (strikes from above, teleport)
  const targetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushTarget = () => {
    if (targetTimer.current) clearTimeout(targetTimer.current);
    targetTimer.current = null;
    api.send({ a: 'target', x: a.tx, y: a.ty, dir: a.dir });
  };
  const setTarget = (tx: number, ty?: number, dir = a.dir) => {
    if (!canAct()) return;
    const w = a.world;
    a.tx = Math.max(0, Math.min(w.w - 1, Math.round(tx)));
    a.ty = ty === undefined ? groundAt(w, a.tx) : Math.max(0, Math.min(w.h - 1, Math.round(ty)));
    a.dir = dir;
    redraw();
    if (!targetTimer.current) targetTimer.current = setTimeout(flushTarget, 80);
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
    if (isTargeted(w)) flushTarget();
    vibrate(8);
    redraw();
  };
  const fire = () => {
    if (!canAct()) return;
    drive(0);
    if (isTargeted(a.weapon)) flushTarget();
    else flushAim();
    api.send({ a: 'fire' });
    vibrate([30, 30, 60]);
    firing.current = true;
    redraw();
  };

  const pad = useRef<HTMLDivElement>(null);
  const wide = useWide();
  // the PC layout is the whole game (WideFrame does this for the other games): no TV picture
  // beside it – squeezed into the column next to the picture, the controls ran out of the window
  // and the keys went to the picture once it was clicked
  usePageLayout('whole', () => wide);
  const mapBox = useRef<HTMLDivElement>(null);
  const map = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const release = padSession();
    return () => {
      if (aim.current?.driveDir) api.send({ a: 'drive', dir: 0 });
      if (aimTimer.current) clearTimeout(aimTimer.current);
      if (targetTimer.current) clearTimeout(targetTimer.current);
      release();
    };
  }, []);

  // ---- the map: the TV's battlefield (Battlefield, ./scene.ts) in the shared ZoomView – pinch /
  // wheel / + − ⟲ to zoom, drag to look around; a tap marks the spot for a strike from above (or
  // where to teleport to). My aiming guide and marks are drawn on top of it (only here).
  const field = useRef<Battlefield | null>(null);
  const overlay = useRef<Overlay | null>(null);
  useLayoutEffect(() => {
    const first = cur.current;
    const looks: Look[] = first.tanks.map((tk) => {
      const p = api.player(tk.pid);
      return { pid: tk.pid, color: p.color || '#ff4f9a', player: p };
    });
    const f = new Battlefield(document.createElement('div'), {
      world: first.world,
      tanks: first.tanks,
      looks,
      crates: first.crates,
      wind: first.wind,
      now: () => api.serverNow(),
      overlay: {
        own: () => overlay.current!.own(),
        seen: () => overlay.current!.seen(),
        paint: (mc) => overlay.current!.paint(mc),
      },
    });
    field.current = f;
    const c = f.el;
    c.classList.add('tk-map');
    const zoom = new ZoomView(c, { cls: 'tk-zoom' });
    mapBox.current!.prepend(zoom.wrap);
    zoom.wrap.addEventListener('click', (e) => {
      if (zoom.dragged || !isTargeted(aim.current!.weapon)) return;
      if ((e.target as HTMLElement).closest('.zoom-ctl')) return;
      const r = c.getBoundingClientRect();
      const w = aim.current!.world;
      const fx = ((e.clientX - r.left) / r.width) * w.w,
        fy = ((e.clientY - r.top) / r.height) * w.h;
      setTargetFn.current(fx, aim.current!.weapon === 'teleport' ? fy : undefined);
    });
    return () => {
      zoom.wrap.remove();
      f.destroy();
      field.current = null;
    };
  }, []);
  const setTargetFn = useRef(setTarget);
  setTargetFn.current = setTarget;
  // a new view: the field follows (a volley is replayed, a turn begins, the round is over)
  useLayoutEffect(() => {
    field.current?.follow(x);
  }, [x]);

  // ---- my aiming guide and marks, over the battlefield (whenever they change)
  const aiming = () => !!me()?.alive && cur.current.phase === 'aim' && myGo();
  const mySprite = () => field.current?.tanks.find((s) => s.look.pid === cur.current.me);
  const paintMarks = (mc: CanvasRenderingContext2D) => {
    const wd = a.world;
    const W = wd.w;
    const H = wd.h;
    const mine = me();
    const radial = wd.planets.length > 0;
    const mineAims = aiming();
    const spr = mySprite();
    /** a line that fades out along points */
    const fade = (pts: [number, number][], color: string) => {
      mc.strokeStyle = color;
      mc.lineWidth = 3;
      mc.lineCap = 'round';
      for (let i = 1; i < pts.length; i++) {
        mc.globalAlpha = Math.max(0, 1 - i / pts.length);
        mc.beginPath();
        mc.moveTo(pts[i - 1][0], pts[i - 1][1]);
        mc.lineTo(pts[i][0], pts[i][1]);
        mc.stroke();
      }
      mc.globalAlpha = 1;
    };
    if (mineAims && !isTargeted(a.weapon)) {
      // the aiming guide (no wind, only the first part of the flight)
      const st = shotFrom(mine!, a.angle, a.power, radial);
      const { pts } = flight(null, W, H, st.x, st.y, st.vx, st.vy, 0);
      fade(
        pts.slice(0, Math.min(pts.length, Math.max(4, Math.floor(pts.length * GUIDE)))),
        '#ffffff',
      );
    }
    if (mineAims && isTargeted(a.weapon)) {
      // the mark – and what comes: the bomb's fall, the laser, the dome, the tank's ghost
      const tx = a.tx,
        ty = a.ty;
      mc.fillStyle = 'rgba(255,64,87,0.9)';
      if (BOMBERS.includes(a.weapon)) {
        const run = bomberRun(tx, ty, a.dir, W);
        const pts: [number, number][] = [];
        for (let k = 0; k <= 24; k++) {
          const f = k / 24;
          const sx = run.dropX + (tx - run.dropX) * f;
          const t = f * f;
          pts.push([sx, 19 + (ty - 19) * t]);
        }
        fade(pts.reverse(), '#ffd23f');
        mc.fillStyle = '#ffd23f';
        mc.fillRect(Math.round(run.dropX) - 6, 14, 13, 3);
        // the air strike's other two bombs land before and after the mark
        if (a.weapon === 'airstrike')
          for (const k of [-1, 1]) {
            const bx = Math.round(tx + k * BOMB_GAP);
            mc.fillStyle = '#ff4057';
            mc.fillRect(bx - 4, groundAt(wd, bx) - 1, 9, 4);
          }
      } else if (a.weapon === 'sunEye') {
        mc.fillStyle = 'rgba(255,210,63,0.5)';
        mc.fillRect(tx - 1, 0, 3, ty);
      } else if (a.weapon === 'dome') {
        mc.strokeStyle = 'rgba(189,238,240,0.8)';
        mc.lineWidth = 2;
        mc.beginPath();
        mc.arc(tx, ty, W / 4, Math.PI, 0);
        mc.stroke();
      } else if (a.weapon === 'teleport') {
        mc.strokeStyle = 'rgba(62,224,208,0.9)';
        mc.lineWidth = 2;
        mc.strokeRect(tx - 13, ty - 14, 26, 14);
      }
      mc.strokeStyle = '#ff4057';
      mc.lineWidth = 2;
      mc.beginPath();
      mc.arc(tx, ty, 8, 0, Math.PI * 2);
      mc.moveTo(tx - 13, ty);
      mc.lineTo(tx + 13, ty);
      mc.moveTo(tx, ty - 13);
      mc.lineTo(tx, ty + 13);
      mc.stroke();
    }
    // mine: a white arrow over my tank (whose shot it is: the field marks it)
    if (spr?.alive) {
      const [ux, uy] = rotUp(spr.rot);
      const ax = Math.round(spr.dx + ux * 44),
        ay = Math.round(spr.dy + uy * 44);
      mc.fillStyle = '#ffffff';
      for (let i = 0; i < 4; i++) mc.fillRect(ax - 4 + i, ay + i, 9 - i * 2, 1);
    }
  };
  overlay.current = {
    // my barrel follows my fingers at once (the server's echo comes later)
    own: () => (aiming() ? { pid: cur.current.me, angle: a.angle } : null),
    seen: () => {
      const mine = me();
      const spr = mySprite();
      return [
        ...[aiming(), a.angle, a.power, a.weapon, a.tx, a.ty, a.dir, a.world],
        ...[mine?.x, mine?.y, mine?.rot],
        ...[spr?.alive, spr?.dx, spr?.dy, spr?.rot],
      ];
    },
    paint: paintMarks,
  };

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
      const { driven } = a;
      e.t.forEach(([x10, y10, rot, ang], i: number) => {
        const tk = c.tanks[i];
        if (!tk || !tk.alive) return;
        const nx = x10 / 10,
          ny = y10 / 10;
        if (tk.pid === c.me) a.driven += Math.hypot(nx - tk.x, ny - tk.y);
        else tk.angle = ang;
        tk.x = nx;
        tk.y = ny;
        tk.rot = rot;
      });
      // the battlefield drives them along (smoothly, as on the TV) – my barrel stays mine (overlay)
      field.current?.aim(e.t);
      if (fuelLeft() <= 0 && a.driveDir) drive(0);
      // (the pad shows my fuel, the rest is on the map)
      if (a.driven !== driven) redraw();
      return;
    }
    if (e.e === 'crate') {
      // somebody drove over a crate: it opens on the map – mine says what I got
      field.current?.apply({ t: 0, e: 'crate', id: e.id, pid: e.pid, gift: e.gift }, false);
      if (e.pid !== c.me) return;
      vibrate([30, 30, 60]);
      setToast({
        lines: [t('tanks.player.gift', { name: t(`tanks.weapon.${e.gift}`) })],
        cls: 'good',
        on: true,
      });
      clearTimeout(toastTimer.current);
      toastTimer.current = setTimeout(() => setToast((o) => o && { ...o, on: false }), 2400);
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
  useAttention(
    api,
    x.phase === 'aim' && alive && !ready && myGo()
      ? { key: `${x.key}:${x.turn}:${x.active ?? ''}`, endsAt: x.endsAt, turn: !!x.active }
      : null,
  );
  let msg = '';
  let msgCls = '';
  if (x.phase === 'over') {
    const won = x.winners.includes(x.me);
    msg = won ? t('tanks.player.won') : t('tanks.player.lost');
    msgCls = won ? 'won' : '';
  } else if (!alive) msg = t('tanks.player.destroyed');
  else if (x.phase === 'fire') msg = t('tanks.player.flying');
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
  const targeted = isTargeted(a.weapon);
  // the angle bar: the barrel points left at the left end, right at the right end
  const angleText = a.angle === 90 ? '90°' : a.angle > 90 ? `◀ ${180 - a.angle}°` : `${a.angle}° ▶`;
  const maxHp = mine?.maxHp ?? MAX_HP;
  const others = x.tanks.filter((tk) => tk.pid !== x.me);
  return (
    // a PC: the battlefield big on the left (clicked or dragged there), my tank, the controls and
    // the others on the right, below the hovering top bar – the frame's grid (.wf), the map widget
    // stays where it is
    <div class={`g-col tk-pad${act ? '' : ' locked'}${wide ? ' wf' : ''}`} ref={pad}>
      {/* a PC: the TV's line above the battlefield (round, turn, wind, clock) – it looks like the TV */}
      {wide && <Top api={api} x={x} />}
      <div class="tk-head">
        <span class="tk-me" style={{ '--tc': x.team?.color || 'transparent' }}>
          <Face p={api.player(x.me)} size={26} />
          <span class="tk-php-bar">
            <span
              class={`tk-php-fill ${hp > maxHp / 2 ? 'ok' : hp > maxHp / 4 ? 'mid' : 'low'}`}
              style={{ width: `${Math.min(100, (hp / maxHp) * 100)}%` }}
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
                style={{ width: `${Math.min(100, (Math.max(0, tk.hp) / tk.maxHp) * 100)}%` }}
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
          {targeted ? (
            <>
              {/* the marked spot: tap the map, drag along the bar, or ◀ ▶ */}
              <div class="tk-row">
                <HoldBtn
                  label="◀"
                  title={t('tanks.player.target')}
                  disabled={!act}
                  fn={() => setTarget(a.tx - 2, a.weapon === 'teleport' ? a.ty : undefined)}
                />
                <Bar
                  icon="🎯"
                  cls="tk-target"
                  title={t('tanks.player.target')}
                  value={<Emoji e={WEAPON_ICON[a.weapon]} size={22} />}
                  thumb={a.tx / a.world.w}
                  disabled={!act}
                  onSet={(f) => setTarget(f * a.world.w)}
                  onEnd={flushTarget}
                />
                <HoldBtn
                  label="▶"
                  title={t('tanks.player.target')}
                  disabled={!act}
                  fn={() => setTarget(a.tx + 2, a.weapon === 'teleport' ? a.ty : undefined)}
                />
              </div>
              {BOMBERS.includes(a.weapon) && (
                <div class="tk-row tk-dirs">
                  {[1, -1].map((d) => (
                    <button
                      class={a.dir === d ? 'tk-dir on' : 'tk-dir'}
                      aria-label={t(d > 0 ? 'tanks.player.fromLeft' : 'tanks.player.fromRight')}
                      title={t(d > 0 ? 'tanks.player.fromLeft' : 'tanks.player.fromRight')}
                      disabled={!act}
                      onClick={() => {
                        setTarget(a.tx, a.ty, d);
                        flushTarget();
                      }}
                    >
                      {d < 0 && <b>◀</b>}
                      <span style={d < 0 ? { transform: 'scaleX(-1)' } : undefined}>
                        <Emoji e="✈️" size={26} />
                      </span>
                      {d > 0 && <b>▶</b>}
                    </button>
                  ))}
                </div>
              )}
            </>
          ) : (
            <>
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
            </>
          )}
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
              fill={fuelLeft() / VEHICLE[mine?.v ?? 'tank'].fuel}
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
      {d.vehicle && <VehiclePick api={api} vehicle={d.vehicle} />}
    </div>
  );
}
