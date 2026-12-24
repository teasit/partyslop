/**
 * The battlefield of Panzerschlacht on the TV and on the phone's map: the field (w × h of the
 * round's map, Canvas 2D) as a stack of layers in one element (`el`), each scaled up pixelated by
 * the page and painted only when its own picture changes – while everybody aims next to nothing is:
 *
 *   sky     Sky2D and the far background, as often as its clouds and birds move on by a pixel
 *   ground  one canvas pixel per cell (./ground.ts): repainted where the world changed; the
 *           blinking lights and the crates on top of it
 *   tanks   a small canvas for each, three times as fine (S) so that the avatars keep every art
 *           pixel: painted when the tank looks different, moved with a CSS transform. Tilted with
 *           the ground in 15° steps (on a planet all the way round), the player sitting in it (a
 *           BustSprite: towards the screen while standing, a profile while driving, moods), a
 *           health bar
 *   fluid   water and lava (a sinking tank goes under), shimmering
 *   fx      what flies: shells with trails, explosions, bombers, the Sonnenauge laser, the
 *           teleport, the hook's rope, debris; hidden while there are only a few bubbles or some
 *           smoke (`dots`: an element each)
 *   marks   the phone's aiming guide (`overlay`), painted when it changes
 *
 * A volley is replayed from its paths and timed events, which change the ground (the same
 * functions as the server, so the fluids flow the same); the screen shakes by moving all layers
 * but the sky.
 */
import {
  addDirt,
  carve,
  crateFall,
  fromView,
  placeDome,
  pivot,
  rotUp,
  removeThing,
  settleWorld,
  worldAngle,
  gunSide,
  A_DRIVING,
  A_READY,
  BARREL,
  BEAM_MS,
  DOME_MS,
  FRAME_MS,
  PIVOT_X,
  PIVOT_Y,
  PLANE_Y,
  TELE_MS,
  type AimRow,
  type CrateInfo,
  type TankInfo,
  type Theme,
  type Volley,
  type Vehicle,
  type VolleyEvent,
  type World,
  type WorldView,
} from '/shared/games/tanks.js';
import { BustSprite, type Mood } from '/js/common/bust.js';
import { Sky2D } from '/js/common/sky.js';
import { Ground, hash, type GroundColors } from './ground.js';
import { loadThings, loadedThings, paintGun, paintVehicle, S, SEAT } from './vehicles.js';
import type { Look as AvatarLook } from '/js/common/pixel.js';

export interface Look {
  pid: string;
  color: string;
  /** the player (their avatar sits in the tank) */
  player: AvatarLook | null | undefined;
}

/** a tank that moved this recently still shows its profile (s; aim updates come in steps) */
const TURN_BACK = 0.4;
/** health at or below this part of the armour: the driver is sad */
const LOW_HP = 0.25;
/** the tank sprite: a box around the foot point (field px) */
const SPR_W = 48,
  SPR_H = 64,
  SPR_FOOT = 54;
/** the drivers breathe and their animated items move in steps of this (s) */
const BUST_TICK = 0.1;
/** the sky moves on at most this often (per second), stars twinkle this often */
const SKY_RATE = 30,
  STAR_RATE = 8;
/** … and what is in the air while everybody aims (bubbles, smoke): as many dots at most */
const CALM_RATE = 30,
  DOTS = 40;

export interface TankSprite {
  look: Look;
  /** where it is (from the server) and where it is drawn (follows smoothly) */
  x: number;
  y: number;
  dx: number;
  dy: number;
  rot: number;
  v: Vehicle;
  hp: number;
  maxHp: number;
  /** the health bar runs down smoothly */
  shownHp: number;
  alive: boolean;
  angle: number;
  ready: boolean;
  driving: boolean;
  /** recoil after firing (px), flash after a hit (s) */
  recoil: number;
  flash: number;
  /** the driver in the hatch */
  bust: BustSprite;
  /** its resting mood */
  mood: Mood;
  /** which way it last drove (-1 left, 1 right) and when (Battlefield.time) */
  dir: number;
  movedAt: number;
  /** the round is won: the driver cheers */
  won: boolean;
  /** sinking into a fluid (s since), falling out of the field */
  sink: number;
  /** teleport: invisible until this time (Battlefield.time) */
  hiddenUntil: number;
  /** pulled by the hook: the path (x×10, y×10 per FRAME_MS) from this volley time on */
  pull: { pts: number[]; t0: number; hx: number; hy: number } | null;
  pic: TankPic;
}

/** a tank's canvas (S canvas pixels per field px) */
interface TankPic {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  /** its place around the foot point (field px) */
  x: number;
  y: number;
  w: number;
  h: number;
  /** the tilt and the vehicle it fits, what was painted, where it is */
  box: unknown[];
  seen: unknown[];
  atX: number;
  atY: number;
  /** the driver's next look at its own clock (Battlefield.time) */
  tickAt: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  color: string;
  size: number;
  grav: number;
}
interface Blast {
  x: number;
  y: number;
  r: number;
  ry: number;
  age: number;
  dirt: boolean;
  big: boolean;
}
interface Crate {
  id: number;
  x: number;
  y: number;
  dy: number;
}
/** things of the volley with their own animation (volley time t0, ms) */
type Anim =
  | { k: 'plane'; t0: number; kind: 'airstrike' | 'fatman'; x0: number; x1: number; dur: number }
  | { k: 'beam'; t0: number; x: number; y: number; strikeY: number | null }
  | { k: 'dome'; t0: number; x0: number; x: number; y: number; r: number }
  | { k: 'tele'; t0: number; x0: number; y0: number; x: number; y: number };

interface Palette extends GroundColors {
  sky: [string, string];
  far: string;
  stars?: number;
  body0?: 'sun' | 'moon' | null;
  clouds?: number;
  cloud?: string;
}

export const PALETTES: Record<Theme, Palette> = {
  meadow: {
    sky: ['#4a8cff', '#bdeef0'],
    far: '#7fb0d8',
    top: '#6fdc4a',
    top2: '#3f9e2c',
    body: '#a0663a',
    body2: '#8a5530',
    speck: '#6b3f22',
    rock: '#4a3a3a',
    stone: '#8a8aa0',
    stone2: '#6a6a80',
  },
  desert: {
    sky: ['#ff9a3c', '#ffe6a8'],
    far: '#e8a870',
    top: '#ffe08a',
    top2: '#ffc75a',
    body: '#d9a24a',
    body2: '#c48e3a',
    speck: '#a06a28',
    rock: '#7a4a28',
    stone: '#c8a070',
    stone2: '#a8805a',
  },
  snow: {
    sky: ['#8ab0e0', '#e8f0ff'],
    far: '#b8c8e8',
    top: '#f4f0ff',
    top2: '#c9bfe8',
    body: '#8a8aa0',
    body2: '#77778e',
    speck: '#5a5870',
    rock: '#3a3850',
    stone: '#a0a0b8',
    stone2: '#80809a',
  },
  night: {
    sky: ['#140c3c', '#3e2d72'],
    far: '#2a1d4f',
    top: '#3ee0d0',
    top2: '#1fa39a',
    body: '#3e2d72',
    body2: '#34265f',
    speck: '#2a1d4f',
    rock: '#1a1238',
    stone: '#5a4a8a',
    stone2: '#4a3a78',
    stars: 90,
    body0: 'moon',
    clouds: 3,
  },
  lava: {
    sky: ['#1a0608', '#7a2210'],
    far: '#2e0e0c',
    top: '#5e4e4a',
    top2: '#3e3230',
    body: '#2e2422',
    body2: '#261e1c',
    speck: '#8a2a10',
    rock: '#140c0c',
    stone: '#4a4040',
    stone2: '#3a3030',
    body0: null,
    clouds: 4,
    cloud: '#3a2a2a',
    stars: 0,
    fluid: ['#ffd23f', '#ff7a1a', '#c8300c'],
  },
  island: {
    sky: ['#3a9cff', '#c8f4ff'],
    far: '#8ac8e8',
    top: '#6fdc4a',
    top2: '#f0d890',
    body: '#d9b070',
    body2: '#c49a5a',
    speck: '#a07a40',
    rock: '#5a4a3a',
    stone: '#a0a0b0',
    stone2: '#80808f',
    fluid: ['#bdf4ff', '#2f9ae0', '#1a5aa8'],
  },
  warzone: {
    sky: ['#5a4a42', '#c8a070'],
    far: '#6a5444',
    top: '#8a7a5e',
    top2: '#6a5c46',
    body: '#54463a',
    body2: '#4a3e33',
    speck: '#2e261f',
    rock: '#241e1a',
    stone: '#8a8c90',
    stone2: '#6a6c72',
    clouds: 5,
    cloud: '#6a5a52',
  },
  space: {
    sky: ['#04020c', '#160e36'],
    far: '#2a1d4f',
    top: '#c9a8ff',
    top2: '#9a7ae0',
    body: '#5e4aa0',
    body2: '#52408e',
    speck: '#3a2d6a',
    rock: '#241a48',
    stone: '#8a8aa0',
    stone2: '#6a6a80',
    stars: 170,
    body0: null,
    clouds: 0,
  },
  city: {
    sky: ['#2e2160', '#ff9a6a'],
    far: '#3e2d5e',
    top: '#6a6878',
    top2: '#4a4858',
    body: '#3a3848',
    body2: '#34323f',
    speck: '#2a2838',
    rock: '#1e1c28',
    stone: '#5a5870',
    stone2: '#4a4860',
    lit: '#ffd23f',
    stars: 30,
    body0: 'sun',
    clouds: 4,
    cloud: '#ffb08a',
  },
};

const SHOT_COLOR: Record<string, [string, string, number]> = {
  shell: ['#f4f0ff', '#ffd23f', 3],
  triple: ['#f4f0ff', '#ff9a3c', 3],
  bouncer: ['#bdeef0', '#3ee0d0', 3],
  cluster: ['#ffd23f', '#ff4f9a', 4],
  bomblet: ['#ffd23f', '#ff9a3c', 2],
  roller: ['#c9bfe8', '#8a7cc0', 4],
  dirt: ['#c8965a', '#a0663a', 4],
  hook: ['#c9bfe8', '#8a8aa0', 3],
  bunker: ['#5a5870', '#ff9a3c', 3],
  fatman: ['#ffd23f', '#ff4057', 6],
};

/** Is one of the values not what it was the last time? (`seen` keeps them) */
function changed(seen: unknown[], ...now: unknown[]): boolean {
  let any = seen.length !== now.length;
  for (let i = 0; i < now.length; i++)
    if (seen[i] !== now[i]) {
      seen[i] = now[i];
      any = true;
    }
  seen.length = now.length;
  return any;
}

/** a canvas over the field; its CSS size comes from .tk-field. `opaque`: nothing shines through */
function layer(w: number, h: number, opaque = false): CanvasRenderingContext2D {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  return cv.getContext('2d', { alpha: !opaque })!;
}

export interface BattleEvents {
  /** a volley event as it happens on screen (sounds, labels) – `late`: catching up, no effects */
  onVolley?(e: VolleyEvent, late: boolean): void;
  /** the volley is done on screen */
  onVolleyEnd?(): void;
  /** shots left the barrels */
  onLaunch?(): void;
  /** the tanks moved on (every frame: names that follow them) */
  onFrame?(): void;
}

/** What a phone shows on top of the field (in its coordinates): my aiming guide and marks. */
export interface Overlay {
  /** my tank and where its barrel points now: it follows my fingers, not the server's echo */
  own(): { pid: string; angle: number } | null;
  /** everything the marks depend on: they are painted again when one of these changes */
  seen(): unknown[];
  paint(c: CanvasRenderingContext2D): void;
}

/** What `Battlefield.follow` takes from a view (the TV's and the phone's play view). */
export interface FieldView {
  phase: string;
  turn: number;
  active: string | null;
  wind: number;
  world: WorldView;
  tanks: TankInfo[];
  crates: CrateInfo[];
  volley: Volley | null;
  fireAt: number;
  winners: string[];
}

export class Battlefield {
  /** all layers; its parent gives it the size */
  readonly el = document.createElement('div');
  /** … those that shake */
  private readonly field = document.createElement('div');
  /** the sky, painted once, and over it the upper part in which something moves */
  private readonly sky: [CanvasRenderingContext2D, CanvasRenderingContext2D];
  private fx: CanvasRenderingContext2D;
  private marks: CanvasRenderingContext2D | null = null;
  /** covers everything for a moment (the heavy bomb) */
  private readonly white = document.createElement('div');
  /** a tank is drawn upright into this, then turned onto its own canvas */
  private readonly upright: CanvasRenderingContext2D;
  /** the far background (in front of the animated sky) and its first row */
  private far = document.createElement('canvas');
  private farY = 0;
  private skyAnim!: Sky2D;
  /** canvas pixels per field px of the sky: as fine as the screen shows it; 0: not known yet */
  private skyDots = 0;
  /** s since the sky was painted */
  private skyAge = 0;
  wind = 0;
  /** turns mode: whose shot it is */
  active: string | null = null;
  world: World;
  w: number;
  h: number;
  private ground: Ground;
  /** the world is not what the ground shows any more */
  private dug = false;
  private lowSeen: unknown[] = [];
  private shimmerAt = -1;
  private dotsAt = 0;
  private fxOn = true;
  /** bubbles and smoke while nothing else is in the air: elements, no canvas to paint for them */
  private readonly dots = document.createElement('div');
  private marksSeen: unknown[] = [];
  private shaken = false;
  private flashed = false;
  theme: Theme;
  pal: Palette;
  tanks: TankSprite[] = [];
  crates: Crate[] = [];
  particles: Particle[] = [];
  blasts: Blast[] = [];
  anims: Anim[] = [];
  shake = 0;
  flashScreen = 0;
  volley: Volley | null = null;
  fireAt = 0;
  nextEv = 0;
  launched = false;
  ended = false;
  raf = 0;
  last = 0;
  time = 0;
  now: () => number;
  ev: BattleEvents;
  private overlay?: Overlay;
  private readonly resize: ResizeObserver;
  destroyed = false;

  constructor(
    parent: HTMLElement,
    {
      world,
      tanks,
      looks,
      crates,
      now,
      wind = 0,
      events = {},
      overlay,
    }: {
      world: WorldView;
      tanks: TankInfo[];
      looks: Look[];
      crates: CrateInfo[];
      now: () => number;
      wind?: number;
      events?: BattleEvents;
      overlay?: Overlay;
    },
  ) {
    this.overlay = overlay;
    this.world = fromView(world);
    this.followed.cells = world.cells;
    this.w = world.w;
    this.h = world.h;
    this.theme = world.theme;
    this.pal = PALETTES[world.theme] ?? PALETTES.meadow;
    this.now = now;
    this.ev = events;
    this.wind = wind;
    this.el.className = 'tk-field';
    this.sky = [layer(this.w, this.h, true), layer(this.w, this.h, true)];
    this.ground = new Ground(this.world, this.pal);
    this.fx = layer(this.w, this.h);
    this.upright = layer(SPR_W * S, SPR_H * S);
    this.upright.imageSmoothingEnabled = false;
    this.tanks = tanks.map((t, i) => this.makeTank(t, looks[i]));
    this.field.append(this.ground.canvas, ...this.tanks.map((t) => t.pic.canvas));
    if (this.ground.fluid) this.field.append(this.ground.fluid);
    this.field.append(this.fx.canvas);
    this.dots.className = 'tk-dots';
    this.dots.style.setProperty('--dot-w', `${100 / this.w}%`);
    this.dots.style.setProperty('--dot-h', `${100 / this.h}%`);
    this.field.append(this.dots);
    if (overlay) {
      this.marks = layer(this.w, this.h);
      this.field.append(this.marks.canvas);
    }
    this.white.className = 'tk-white';
    this.white.style.opacity = '0';
    this.el.append(...this.sky.map((c) => c.canvas), this.field, this.white);
    parent.append(this.el);
    this.paintSky();
    this.loadThings();
    if (tanks.some((t) => t.v !== 'tank')) loadThings();
    this.setCrates(crates, false);
    // (called once at the start, too)
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(this.el);
    this.last = performance.now();
    const loop = (ts: number) => {
      if (this.destroyed) return;
      const dt = Math.min(0.1, (ts - this.last) / 1000);
      this.last = ts;
      this.frame(dt);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  makeTank(t: TankInfo, look: Look): TankSprite {
    const ctx = layer(0, 0);
    ctx.canvas.className = 'tk-tank';
    return {
      look,
      x: t.x,
      y: t.y,
      dx: t.x,
      dy: t.y,
      rot: t.rot,
      v: t.v,
      hp: t.hp,
      maxHp: t.maxHp,
      shownHp: t.hp,
      alive: t.alive,
      angle: t.angle,
      ready: t.ready,
      driving: false,
      recoil: 0,
      flash: 0,
      bust: new BustSprite(look.player),
      mood: 'waiting',
      dir: t.angle > 90 ? -1 : 1,
      movedAt: -1,
      won: false,
      sink: 0,
      hiddenUntil: 0,
      pull: null,
      pic: {
        canvas: ctx.canvas,
        ctx,
        x: 0,
        y: 0,
        w: 0,
        h: 0,
        box: [],
        seen: [],
        atX: 0,
        atY: 0,
        tickAt: 0,
      },
    };
  }

  /** a mood flash of a tank's driver (not while catching up) */
  mood(pid: string, mood: Mood, ms?: number) {
    this.tanks.find((x) => x.look.pid === pid)?.bust.flash(mood, ms);
  }

  /** Turns mode: whose shot it is (null: everybody aims at once). */
  setActive(pid: string | null) {
    this.active = pid;
  }

  private followed = { phase: '', turn: 0, cells: '', active: null as string | null };
  /**
   * A new view (TV or phone): the field follows – a volley starts (from the tanks before it; the
   * same one again after a reconnect or pause goes on where the replay is), a turn begins
   * (positions and health from the server), the round is over (the winners cheer).
   * Says what began, for the screen's own effects.
   */
  follow(x: FieldView): { fire: boolean; turn: boolean; over: boolean } {
    const last = this.followed;
    this.setActive(x.active);
    this.setWind(x.wind);
    if (x.world.cells !== last.cells) {
      last.cells = x.world.cells;
      this.setWorld(x.world);
    }
    let fire = false,
      turn = false;
    if (x.phase === 'fire' && x.volley) {
      fire = this.volley?.id !== x.volley.id;
      if (fire) {
        this.setTanks(x.tanks);
        this.setCrates(x.crates, false);
      }
      this.play(x.volley, x.fireAt);
    } else {
      this.volley = null;
      const fresh = last.phase !== 'aim' || x.turn !== last.turn || x.active !== last.active;
      this.setTanks(x.tanks, fresh);
      this.setCrates(x.crates);
      turn = x.phase === 'aim' && fresh;
    }
    this.cheer(x.phase === 'over' ? x.winners : []);
    const over = x.phase === 'over' && last.phase !== 'over';
    last.phase = x.phase;
    last.turn = x.turn;
    last.active = x.active;
    return { fire, turn, over };
  }

  /** The drivers of these tanks cheer (the round is won); [] stops it. */
  cheer(pids: string[]) {
    for (const t of this.tanks) t.won = pids.includes(t.look.pid);
  }

  /** where (x, y) of the field is, as fractions of `el` (for DOM labels over it) */
  rel(x: number, y: number): [number, number] {
    return [x / this.w, y / this.h];
  }

  // ------------------------------------------------------------------ painting the world

  /** the sky (animated: Sky2D) and the far background in front of it (painted once) */
  private paintSky() {
    const p = this.pal;
    const { w, h } = this;
    const night = !!p.stars && p.body0 !== 'sun';
    this.skyAnim = new Sky2D({
      w,
      h,
      colors: p.sky,
      body: p.body0 === undefined ? (night ? 'moon' : 'sun') : p.body0,
      bodyAt: [w * 0.86, h * 0.14],
      bodyColor: this.theme === 'city' ? '#ffb070' : night ? '#fff4c8' : '#fffbe0',
      stars: p.stars ?? 0,
      clouds: p.clouds ?? 7,
      cloudColor: p.cloud,
      cloudBand: [0.08, 0.36],
      birds: !night && !['space', 'lava', 'warzone'].includes(this.theme),
      snap: 1 / S,
      seed: this.theme.length * 7919,
    });
    this.skyAnim.wind = this.wind;
    this.far.width = w;
    this.far.height = h;
    const c = this.far.getContext('2d')!;
    const k = h / 360;
    if (this.theme === 'space') {
      // far planets and a band of nebula
      // a band of nebula: soft dust along a wave across the sky
      for (let i = 0; i < 1400; i++) {
        const x = hash(i, 7) % w;
        const band = h * 0.45 + Math.sin(x / 90) * 50 * k + Math.sin(x / 31) * 12 * k;
        const off = ((hash(i, 11) % 1000) / 1000 - 0.5) * ((hash(i, 13) % 1000) / 1000) * 90 * k;
        c.fillStyle = i % 4 ? 'rgba(154,122,224,0.16)' : 'rgba(255,79,154,0.14)';
        c.fillRect(x, Math.round(band + off), 1 + (hash(i, 3) % 2), 1);
      }
      for (const [fx, fy, fr, col] of [
        [0.12, 0.16, 16, '#3a2d6a'],
        [0.66, 0.08, 9, '#5a2d4f'],
      ] as const) {
        c.fillStyle = col;
        disk(c, w * fx, h * fy, fr * k);
        c.fillStyle = 'rgba(255,255,255,0.08)';
        disk(c, w * fx - 3, h * fy - 3, fr * k * 0.6);
      }
      return;
    }
    if (this.theme === 'city') {
      // a skyline far away, with a few lit windows
      let x = 0;
      this.farY = Math.floor(h * 0.3);
      while (x < w) {
        const bw = 10 + (hash(x, 1) % 22);
        const bh = h * (0.18 + (hash(x, 2) % 100) / 300);
        c.fillStyle = p.far;
        c.fillRect(x, Math.round(h * 0.86 - bh), bw, Math.round(bh));
        c.fillStyle = 'rgba(255,210,63,0.35)';
        for (let yy = Math.round(h * 0.86 - bh) + 3; yy < h * 0.84; yy += 5)
          for (let xx = x + 2; xx < x + bw - 2; xx += 4)
            if (hash(xx, yy) % 5 === 0) c.fillRect(xx, yy, 1, 2);
        x += bw + 1 + (hash(x, 3) % 4);
      }
      return;
    }
    c.fillStyle = p.far;
    this.farY = Math.floor(h * 0.3);
    const jag = this.theme === 'lava' || this.theme === 'warzone';
    for (let x = 0; x < w; x++) {
      let y =
        h * 0.52 +
        (Math.sin(x / 47) * 16 + Math.sin(x / 19 + 2) * 6 + Math.sin(x / 113 + 1) * 22) * k;
      if (jag) y -= Math.abs(Math.sin(x / 9)) * 8 * k;
      c.fillRect(x, Math.round(y), 1, h);
    }
    if (this.theme === 'lava') {
      // the glow of the lava on the far mountains
      const g = c.createLinearGradient(0, h * 0.5, 0, h);
      g.addColorStop(0, 'rgba(255,90,20,0)');
      g.addColorStop(1, 'rgba(255,90,20,0.35)');
      c.fillStyle = g;
      c.fillRect(0, h * 0.5, w, h * 0.5);
    }
  }

  /** the size on the screen: the sky and the marks get as many pixels as it can show, not more */
  private fit() {
    const per = (this.el.clientWidth * devicePixelRatio) / this.w;
    if (!per) return;
    const dots = Math.max(1, Math.min(S, Math.floor(per)));
    if (dots !== this.skyDots) {
      this.skyDots = dots;
      this.skyAnim.o.snap = 1 / dots;
      this.drawSky(0, true);
    }
    const c = this.marks?.canvas;
    const w = this.w * Math.max(1, Math.min(S, Math.ceil(per)));
    if (c && c.width !== w) {
      c.width = w;
      c.height = (w / this.w) * this.h;
      this.marksSeen = [];
    }
  }

  /** the sky as often as the fastest thing in it moves on by a pixel (`all`: a new size) */
  private drawSky(dt: number, all = false) {
    this.skyAge += dt;
    const { o, speed } = this.skyAnim;
    const rate = Math.min(SKY_RATE, Math.max(o.stars ? STAR_RATE : 1, speed * this.skyDots));
    // (a frame that comes a bit early counts)
    if (!this.skyDots || (!all && this.skyAge < 1 / rate - 0.004)) return;
    const { w, h, farY: y, skyDots: k } = this;
    const [still, drift] = this.sky;
    if (all) {
      // nothing moves near the horizon
      const rows = Math.ceil(h * (o.stars ? 0.6 : o.cloudBand[1])) + 8;
      drift.canvas.style.height = `${(rows / h) * 100}%`;
      for (const [{ canvas }, n] of [
        [still, h],
        [drift, rows],
      ] as const) {
        canvas.width = w * k;
        canvas.height = n * k;
      }
    }
    for (const c of all ? this.sky : [drift]) {
      c.setTransform(k, 0, 0, k, 0, 0);
      c.imageSmoothingEnabled = false;
      this.skyAnim.draw(c, this.skyAge);
      c.drawImage(this.far, 0, y, w, h - y, 0, y, w, h - y);
      this.skyAge = 0;
    }
  }

  /** the wind of the turn: the clouds drift with it */
  setWind(wind: number) {
    this.wind = wind;
    this.skyAnim.wind = wind;
  }

  /** the ground of a new phase from the server */
  setWorld(v: WorldView) {
    this.world = fromView(v);
    this.dug = true;
    this.loadThings();
  }

  /** the colours of the things (their shape is in the cells): grey until they are there */
  loadThings() {
    if (loadedThings() || !this.world.things.length) return;
    loadThings().then((m) => m && (this.dug = true));
  }

  // ------------------------------------------------------------------ state from the server

  setTanks(tanks: TankInfo[], snap = true) {
    tanks.forEach((t, i) => {
      const s = this.tanks[i];
      if (!s) return;
      s.x = t.x;
      s.y = t.y;
      s.rot = t.rot;
      if (snap) {
        s.dx = t.x;
        s.dy = t.y;
        s.sink = 0;
        s.pull = null;
        s.hiddenUntil = 0;
      }
      s.v = t.v;
      s.hp = t.hp;
      s.maxHp = t.maxHp;
      if (snap) s.shownHp = t.hp;
      s.alive = t.alive;
      s.angle = t.angle;
      s.ready = t.ready;
    });
  }

  /** the tanks' places and barrels while everybody aims; true: somebody (un)locked their shot */
  aim(rows: AimRow[]): boolean {
    let any = false;
    rows.forEach(([x10, y10, rot, angle, flags], i) => {
      const s = this.tanks[i];
      if (!s || !s.alive) return;
      const x = x10 / 10,
        y = y10 / 10;
      if (Math.abs(x - s.x) > 0.05 || Math.abs(y - s.y) > 0.05) {
        // left or right along the ground (in its own frame: on a planet upside down too)
        const [ux, uy] = rotUp(s.rot);
        const along = (x - s.x) * -uy + (y - s.y) * ux;
        if (Math.abs(along) > 0.05) s.dir = Math.sign(along);
        s.movedAt = this.time;
      }
      s.x = x;
      s.y = y;
      s.rot = rot;
      s.angle = angle;
      const ready = !!(flags & A_READY);
      if (ready && !s.ready) s.bust.flash('proud', 1400);
      if (ready !== s.ready) any = true;
      s.ready = ready;
      s.driving = !!(flags & A_DRIVING);
    });
    return any;
  }

  setCrates(list: CrateInfo[], drop = true) {
    const old = new Map(this.crates.map((c) => [c.id, c]));
    this.crates = list.map((c) => old.get(c.id) ?? { ...c, dy: drop ? -12 : c.y });
    for (const c of this.crates) c.y = list.find((x) => x.id === c.id)!.y;
  }

  /** Replays a volley that started (or starts) at `fireAt` (server time). */
  play(v: Volley, fireAt: number) {
    // the same volley again (reconnect, or the start moved after a pause): keep playing it
    if (this.volley?.id === v.id) {
      this.fireAt = fireAt;
      return;
    }
    this.volley = v;
    this.fireAt = fireAt;
    this.nextEv = 0;
    this.launched = false;
    this.ended = false;
    this.anims = [];
  }

  // ------------------------------------------------------------------ the frame

  frame(dt: number) {
    this.time += dt;
    this.runVolley();
    const vt = this.volley ? this.now() - this.fireAt : 0;
    for (const t of this.tanks) {
      if (t.pull && this.volley) {
        // on the hook's rope
        const i = Math.min(t.pull.pts.length / 2 - 1, Math.max(0, (vt - t.pull.t0) / FRAME_MS));
        const a = Math.floor(i),
          b = Math.min(t.pull.pts.length / 2 - 1, a + 1),
          f = i - a;
        t.dx = (t.pull.pts[a * 2] + (t.pull.pts[b * 2] - t.pull.pts[a * 2]) * f) / 10;
        t.dy = (t.pull.pts[a * 2 + 1] + (t.pull.pts[b * 2 + 1] - t.pull.pts[a * 2 + 1]) * f) / 10;
      } else {
        // follows where it is: smooth while driving, falling into a crater, sliding
        const ddx = t.x - t.dx,
          ddy = t.y - t.dy;
        const d = Math.hypot(ddx, ddy);
        if (d > 0.01) {
          const step = Math.min(d, Math.max(36 * dt, d * Math.min(1, dt * 10)));
          t.dx += (ddx / d) * step;
          t.dy += (ddy / d) * step;
        }
      }
      if (t.shownHp > t.hp) t.shownHp = Math.max(t.hp, t.shownHp - dt * 60);
      else t.shownHp = t.hp;
      t.recoil = Math.max(0, t.recoil - dt * 12);
      t.flash = Math.max(0, t.flash - dt);
      if (t.sink > 0) t.sink += dt;
      // the driver: a profile in the direction it drives, otherwise towards the screen
      const moving = t.alive && (t.driving || this.time - t.movedAt < TURN_BACK);
      t.bust.face(moving ? (t.dir < 0 ? 'left' : 'right') : 'front');
      const mood = t.won
        ? 'scored'
        : this.active === t.look.pid
          ? 'turn'
          : t.hp <= t.maxHp * LOW_HP
            ? 'lost'
            : 'waiting';
      if (mood !== t.mood) t.bust.set((t.mood = mood));
      if (!t.alive && !t.sink && Math.random() < dt * 6) {
        const [ux, uy] = rotUp(t.rot);
        this.puff(t.dx + (Math.random() - 0.5) * 16 + ux * 12, t.dy + uy * 12, '#5a5870', 1, -20);
      }
    }
    for (const c of this.crates) if (c.dy < c.y) c.dy = Math.min(c.y, c.dy + dt * 55);
    let n = 0;
    for (const p of this.particles) {
      p.life -= dt;
      p.vy += p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.life > 0) this.particles[n++] = p;
    }
    this.particles.length = n;
    for (const b of this.blasts) b.age += dt;
    if (this.blasts.length) this.blasts = this.blasts.filter((b) => b.age < blastLife(b));
    this.shake = Math.max(0, this.shake - dt * 18);
    this.flashScreen = Math.max(0, this.flashScreen - dt * 2.5);
    // lava bubbles and embers
    const { surface } = this.ground;
    if (this.world.fluid === 'lava' && surface.length && Math.random() < dt * 8) {
      const i = surface[Math.floor(Math.random() * surface.length)];
      this.puff(
        i % this.w,
        Math.floor(i / this.w),
        Math.random() < 0.5 ? '#ffd23f' : '#ff7a1a',
        1,
        -30,
      );
    }
    this.draw(dt);
  }

  runVolley() {
    const v = this.volley;
    if (!v) return;
    const t = this.now() - this.fireAt;
    if (t < 0) return;
    if (!this.launched) {
      this.launched = true;
      if (t < 800) {
        this.ev.onLaunch?.();
        for (const s of v.shots) {
          if (s.t0 > 0) continue;
          const tank = this.tanks.find((x) => x.look.pid === s.pid);
          if (tank) {
            tank.recoil = 2;
            this.puff(s.pts[0] / 10, s.pts[1] / 10, '#f4f0ff', 4, -10);
          }
        }
      }
    }
    while (this.nextEv < v.events.length && v.events[this.nextEv].t <= t) {
      const e = v.events[this.nextEv++];
      this.apply(e, t - e.t > 1200);
    }
    if (!this.ended && t > v.dur + 300) {
      this.ended = true;
      this.anims = [];
      for (const s of this.tanks) s.pull = null;
      this.ev.onVolleyEnd?.();
    }
  }

  /** the ground changed: things fall, fluids flow, crates fall, repaint */
  changed() {
    settleWorld(this.world);
    for (let i = this.crates.length - 1; i >= 0; i--) {
      const c = this.crates[i];
      const y = crateFall(this.world, c.x, c.y);
      if (y === null) this.crates.splice(i, 1);
      else c.y = y;
    }
    this.dug = true;
  }

  apply(e: VolleyEvent, late: boolean) {
    const tank = (pid: string) => this.tanks.find((x) => x.look.pid === pid);
    switch (e.e) {
      case 'boom': {
        if (e.dirt) addDirt(this.world, e.x, e.y, e.r);
        else {
          if (e.thing !== undefined) removeThing(this.world, e.thing);
          carve(this.world, e.x, e.y, e.r, e.ry ?? e.r);
        }
        this.changed();
        if (!late) this.boomFx(e.x, e.y, e.r, e.ry ?? e.r, !!e.dirt, e.w === 'fatman');
        if (e.w === 'sunEye') {
          const b = this.anims.find((a) => a.k === 'beam' && Math.abs(a.x - e.x) < 1);
          if (b && b.k === 'beam') b.strikeY = e.y;
        }
        break;
      }
      case 'domeLand':
        placeDome(this.world, e.x, e.y, e.r, e.free);
        this.changed();
        this.anims = this.anims.filter((a) => a.k !== 'dome' || a.x !== e.x);
        if (!late)
          for (let i = 0; i < 30; i++)
            this.puff(
              e.x + (Math.random() - 0.5) * e.r * 2,
              e.y,
              i % 2 ? '#bdeef0' : '#f4ffff',
              1,
              -30 - Math.random() * 40,
            );
        break;
      case 'move': {
        const t = tank(e.pid);
        if (t) {
          t.x = e.x;
          t.y = e.y;
          t.rot = e.rot;
          // the teleport arrives: there at once
          if (t.hiddenUntil > this.time) {
            t.dx = e.x;
            t.dy = e.y;
          }
          t.pull = null;
        }
        break;
      }
      case 'hit': {
        const t = tank(e.pid);
        if (t) {
          t.hp = e.hp;
          t.flash = 0.4;
          if (!late && e.hp > 0) t.bust.flash('surprised', 1600);
        }
        if (!late && e.direct && e.by !== e.pid) this.mood(e.by, 'scored', 1800);
        break;
      }
      case 'die': {
        const t = tank(e.pid);
        if (!late && e.by && e.by !== e.pid) this.mood(e.by, 'laughing', 2200);
        if (t) {
          t.alive = false;
          t.hp = 0;
          if (e.how === 'sink') {
            t.sink = 0.001;
            if (!late)
              for (let i = 0; i < 16; i++)
                this.puff(
                  t.x,
                  t.y - 2,
                  this.world.fluid === 'lava' ? '#ffd23f' : '#f4ffff',
                  1,
                  -50,
                );
          } else if (!late && e.how !== 'fall')
            for (let i = 0; i < 24; i++)
              this.puff(
                t.dx,
                t.dy - 10,
                i % 2 ? '#ff4057' : '#ffd23f',
                3,
                -80 - Math.random() * 80,
                (Math.random() - 0.5) * 140,
              );
        }
        break;
      }
      case 'crate': {
        const c = this.crates.find((x) => x.id === e.id);
        if (c && !late)
          for (let i = 0; i < 14; i++)
            this.puff(
              c.x,
              c.dy - 4,
              i % 2 ? '#ffd23f' : '#f4f0ff',
              2,
              -60 - Math.random() * 60,
              (Math.random() - 0.5) * 90,
            );
        this.crates = this.crates.filter((x) => x.id !== e.id);
        if (!late) this.mood(e.pid, 'happy', 1600);
        break;
      }
      case 'bounce':
        if (!late) this.puff(e.x, e.y, this.pal.top2, 5, -40);
        break;
      case 'split':
        if (!late)
          for (let i = 0; i < 10; i++)
            this.puff(
              e.x,
              e.y,
              '#ffd23f',
              2,
              (Math.random() - 0.5) * 80,
              (Math.random() - 0.5) * 80,
            );
        break;
      case 'plane':
        this.anims.push({ k: 'plane', t0: e.t, kind: e.kind, x0: e.x0, x1: e.x1, dur: e.dur });
        break;
      case 'beam':
        this.anims.push({ k: 'beam', t0: e.t, x: e.x, y: e.y, strikeY: null });
        break;
      case 'dome':
        this.anims.push({ k: 'dome', t0: e.t, x0: e.x0, x: e.x, y: e.y, r: e.r });
        break;
      case 'tele': {
        this.anims.push({ k: 'tele', t0: e.t, x0: e.x0, y0: e.y0, x: e.x, y: e.y });
        const t = tank(e.pid);
        if (t) t.hiddenUntil = this.time + TELE_MS / 1000 + 0.05;
        if (!late) this.sparkle(e.x0, e.y0 - 8);
        break;
      }
      case 'pull': {
        const t = tank(e.pid);
        if (t) t.pull = { pts: e.pts, t0: e.t, hx: e.hx, hy: e.hy };
        break;
      }
    }
    this.ev.onVolley?.(e, late);
  }

  boomFx(x: number, y: number, r: number, ry: number, dirt: boolean, big: boolean) {
    this.blasts.push({ x, y, r, ry, age: 0, dirt, big });
    const n = Math.min(big ? 90 : 40, Math.round(Math.max(r, ry) * 0.9));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2,
        sp = 40 + Math.random() * r * 4;
      const earth = Math.random() < 0.6;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 60 - (ry > r ? 80 : 0),
        life: 0.5 + Math.random() * 0.7,
        max: 1.2,
        color:
          dirt || earth
            ? Math.random() < 0.5
              ? this.pal.body
              : this.pal.top2
            : Math.random() < 0.5
              ? '#ffd23f'
              : '#ff9a3c',
        size: Math.random() < 0.3 ? 2 : 1,
        grav: 260,
      });
    }
    if (big) {
      // the mushroom: smoke rising, a white flash
      this.flashScreen = 1;
      for (let i = 0; i < 60; i++)
        this.particles.push({
          x: x + (Math.random() - 0.5) * 20,
          y: y - Math.random() * 20,
          vx: (Math.random() - 0.5) * 30,
          vy: -60 - Math.random() * 60,
          life: 1.2 + Math.random() * 1.2,
          max: 2.4,
          color: Math.random() < 0.5 ? '#5a5870' : '#ff9a3c',
          size: 3,
          grav: -10,
        });
    }
    this.shake = Math.min(big ? 16 : 10, this.shake + Math.max(r, ry) / 6);
  }

  sparkle(x: number, y: number) {
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * Math.PI * 2;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * 50,
        vy: Math.sin(a) * 50,
        life: 0.6 + Math.random() * 0.4,
        max: 1,
        color: i % 2 ? '#3ee0d0' : '#f4f0ff',
        size: 1,
        grav: 0,
      });
    }
  }

  puff(x: number, y: number, color: string, n: number, vy: number, vx = 0) {
    for (let i = 0; i < n; i++) {
      this.particles.push({
        x,
        y,
        vx: vx + (Math.random() - 0.5) * 30,
        vy: vy * (0.6 + Math.random() * 0.6),
        life: 0.5 + Math.random() * 0.5,
        max: 1,
        color,
        size: 1,
        grav: 40,
      });
    }
  }

  /** every layer that looks different now */
  private draw(dt: number) {
    this.drawSky(dt);
    if (this.dug) {
      // (several explosions in one frame: painted once)
      this.dug = false;
      if (this.ground.update(this.world)) this.lowSeen = [];
    }
    if (this.shake > 0.3 || this.shaken) {
      this.shaken = this.shake > 0.3;
      const by = (max: number) =>
        this.shaken ? (Math.round((Math.random() - 0.5) * this.shake) / max) * 100 : 0;
      this.field.style.transform = this.shaken ? `translate(${by(this.w)}%, ${by(this.h)}%)` : '';
    }
    const vt = this.volley ? this.now() - this.fireAt : -1;
    this.drawLow(vt);
    const own = this.overlay?.own();
    for (const t of this.tanks) {
      if (own?.pid === t.look.pid) t.angle = own.angle;
      this.drawTank(t);
    }
    const ph = Math.floor(this.time * 8);
    if (ph !== this.shimmerAt) this.ground.shimmer((this.shimmerAt = ph));
    this.drawFx(vt);
    if (this.overlay && this.marks && changed(this.marksSeen, ...this.overlay.seen())) {
      const c = this.marks;
      const k = c.canvas.width / this.w;
      c.setTransform(k, 0, 0, k, 0, 0);
      c.clearRect(0, 0, this.w, this.h);
      c.save();
      this.overlay.paint(c);
      c.restore();
    }
    if (this.flashScreen > 0 || this.flashed) {
      this.flashed = this.flashScreen > 0;
      this.white.style.opacity = String(this.flashScreen * 0.7);
    }
    this.ev.onFrame?.();
  }

  /** what is behind the tanks: the lights, crates, a dome coming down */
  private drawLow(vt: number) {
    let lit = '';
    for (const l of this.ground.lights) lit += this.blinks(l.x) ? 1 : 0;
    let crates = '';
    for (const c of this.crates) crates += `${c.x} ${Math.round(c.dy)} ${c.dy < c.y - 1} `;
    const dome = this.anims.some((a) => a.k === 'dome');
    // (a dome moves all the time)
    if (!changed(this.lowSeen, lit, crates, dome ? vt : -1)) return;
    this.ground.low((c, mark) => {
      for (const l of this.ground.lights) {
        this.drawLight(c, l);
        mark(l.x - 4, l.y - 4, 9, 9);
      }
      for (const a of this.anims) {
        if (a.k !== 'dome' || vt < a.t0) continue;
        const [x, y] = this.drawDome(c, a, vt);
        mark(Math.floor(x - a.r) - 9, Math.floor(y - a.r) - 19, 2 * a.r + 20, a.r + 21);
      }
      for (const cr of this.crates) {
        this.drawCrate(c, cr);
        mark(Math.round(cr.x) - 9, Math.round(cr.dy) - 23, 19, 25);
      }
    });
  }

  /** what is in the air, in front of everything */
  private drawFx(vt: number) {
    const flying = !!this.volley && !this.ended && vt >= 0;
    const { particles, blasts, anims } = this;
    const calm = !flying && !blasts.length && !anims.length && particles.length <= DOTS;
    if (calm === this.fxOn) {
      this.fxOn = !calm;
      this.fx.canvas.style.visibility = calm ? 'hidden' : '';
      this.drawDots(calm);
    }
    if (calm) {
      if (this.time >= this.dotsAt) this.drawDots(true);
      return;
    }
    const c = this.fx;
    c.clearRect(0, 0, this.w, this.h);
    for (const t of this.tanks) this.drawRope(t);
    this.drawShots();
    for (const a of anims) {
      if (a.k === 'plane') this.drawPlane(a, vt);
      else if (a.k === 'beam') this.drawBeam(a, vt);
      else if (a.k === 'tele') this.drawTele(a, vt);
    }
    for (const b of blasts) this.drawBlast(b);
    for (const p of particles) {
      c.globalAlpha = Math.max(0, Math.min(1, p.life / (p.max * 0.5)));
      c.fillStyle = p.color;
      c.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
    }
    c.globalAlpha = 1;
  }

  /** the particles as elements (moved by the compositor; `show` false: none) */
  private drawDots(show: boolean) {
    this.dotsAt = this.time + 1 / CALM_RATE - 0.004;
    const { particles, dots } = this;
    const n = show ? particles.length : 0;
    while (dots.children.length < n) dots.append(document.createElement('i'));
    for (let i = 0; i < dots.children.length; i++) {
      const { style } = dots.children[i] as HTMLElement;
      const p = i < n ? particles[i] : null;
      const opacity = p ? String(Math.min(1, p.life / (p.max * 0.5))) : '0';
      if (style.opacity !== opacity) style.opacity = opacity;
      if (!p) continue;
      style.background = p.color;
      style.transform = `translate(${Math.round(p.x) * 100}%, ${Math.round(p.y) * 100}%) scale(${p.size})`;
    }
  }

  /** a tank: its picture when it looks different, and where it is */
  private drawTank(t: TankSprite) {
    const { pic } = t;
    const { style } = pic.canvas;
    const hidden = t.hiddenUntil > this.time ? 'hidden' : '';
    if (style.visibility !== hidden) style.visibility = hidden;
    if (hidden) return;
    if (t.alive && this.time >= pic.tickAt) {
      pic.tickAt = this.time + BUST_TICK;
      t.bust.sprite.tick(this.time);
    }
    const mood = t.bust.mood;
    const time = this.time;
    const resized = changed(pic.box, t.rot, t.v);
    if (resized) this.fitTank(t);
    if (
      changed(
        pic.seen,
        t.alive,
        t.angle,
        t.recoil,
        t.flash > 0 && Math.floor(t.flash * 20) % 2 === 0,
        // bumping along, the wheels roll
        t.driving && Math.floor(time * 10) % 2,
        t.driving && Math.floor(time * 12) % 3,
        t.shownHp,
        t.hp,
        t.maxHp,
        t.bust.sprite.version,
        mood,
        // the sign over the head bobs
        (mood === 'thinking' || mood === 'angry') && Math.floor(time * 10),
        !!loadedThings(),
      )
    )
      this.paintTank(t);
    const sinkBy = t.sink ? Math.min(18, t.sink * 12) : 0;
    const [ux, uy] = rotUp(t.rot);
    const x = Math.round(t.dx - ux * sinkBy) + pic.x,
      y = Math.round(t.dy - uy * sinkBy) + pic.y;
    if (x === pic.atX && y === pic.atY && !resized) return;
    pic.atX = x;
    pic.atY = y;
    // (in % of its own size: no layout, whatever the size of the screen)
    style.transform = `translate(${(x / pic.w) * 100}%, ${(y / pic.h) * 100}%)`;
  }

  /** the canvas around a tank with this tilt: the sprite, the gun all the way round, the bar */
  private fitTank(t: TankSprite) {
    const { pic } = t;
    const [ux, uy] = rotUp(t.rot);
    const xs: number[] = [],
      ys: number[] = [];
    const box = (x: number, y: number, r: number) => {
      xs.push(x - r, x + r);
      ys.push(y - r, y + r);
    };
    // the corners of the sprite: k to the right, up along the tank's own "up"
    for (const k of [-SPR_W / 2, SPR_W / 2])
      for (const up of [SPR_FOOT, SPR_FOOT - SPR_H]) box(ux * up - uy * k, uy * up + ux * k, 1);
    for (const side of [-1, 1]) box(...pivot(0, 0, t.rot, side), BARREL + 3);
    const up = barAt(t);
    box(ux * up, uy * up, 10);
    pic.x = Math.floor(Math.min(...xs));
    pic.y = Math.floor(Math.min(...ys));
    pic.w = Math.ceil(Math.max(...xs)) - pic.x;
    pic.h = Math.ceil(Math.max(...ys)) - pic.y;
    // (an empty canvas now)
    pic.seen = [];
    pic.canvas.width = pic.w * S;
    pic.canvas.height = pic.h * S;
    pic.canvas.style.width = `${(pic.w / this.w) * 100}%`;
    pic.canvas.style.height = `${(pic.h / this.h) * 100}%`;
  }

  /** a tank on its canvas: drawn upright first, then turned onto the ground (nearest pixel) */
  private paintTank(t: TankSprite) {
    const sc = this.upright;
    sc.setTransform(1, 0, 0, 1, 0, 0);
    sc.clearRect(0, 0, SPR_W * S, SPR_H * S);
    sc.setTransform(S, 0, 0, S, (SPR_W / 2) * S, SPR_FOOT * S);
    // facing: the way its gun points (in space: relative to its own up)
    const f = gunSide(t.angle);
    const color = t.look.color || '#ff4f9a';
    paintVehicle(sc, {
      v: t.v,
      color,
      bust: t.bust,
      side: f,
      time: this.time,
      driving: t.driving,
      dead: !t.alive,
      flash: t.flash > 0 && Math.floor(t.flash * 20) % 2 === 0,
    });
    const { ctx: c, x, y, w, h } = t.pic;
    // the foot point is (0, 0)
    c.setTransform(S, 0, 0, S, -x * S, -y * S);
    c.imageSmoothingEnabled = false;
    c.clearRect(x, y, w, h);
    c.save();
    c.rotate((t.rot * Math.PI) / 180);
    c.drawImage(sc.canvas, -SPR_W / 2, -SPR_FOOT, SPR_W, SPR_H);
    c.restore();
    if (!t.alive) return;
    const radial = this.world.planets.length > 0;
    // the gun: the barrel turns on a mount on the front of the hull, pulled back after a shot
    const a = (worldAngle(t.angle, t.rot, radial) * Math.PI) / 180;
    const [px, py] = pivot(0, 0, t.rot, f);
    paintGun(c, Math.round(px), Math.round(py), a, color, t.recoil);
    // the health bar above the player's head (and hat) – along the tank's up, upright
    const [ux, uy] = rotUp(t.rot);
    const up = barAt(t);
    const bx = Math.round(ux * up),
      hb = Math.round(uy * up);
    c.fillStyle = '#140c1c';
    c.fillRect(bx - 8, hb - 1, 16, 4);
    c.fillStyle = '#3a2a1a';
    c.fillRect(bx - 7, hb, 14, 2);
    const fr = Math.max(0, t.shownHp) / t.maxHp;
    c.fillStyle = fr > 0.5 ? '#6fdc4a' : fr > 0.25 ? '#ffd23f' : '#ff4057';
    c.fillRect(bx - 7, hb, Math.max(0, Math.round(14 * Math.min(1, fr))), 2);
    if (t.shownHp > t.hp) {
      c.fillStyle = '#f4f0ff';
      c.fillRect(
        bx - 7 + Math.round(14 * (t.hp / t.maxHp)),
        hb,
        Math.round(14 * ((t.shownHp - t.hp) / t.maxHp)),
        2,
      );
    }
  }

  /** the hook's rope while it pulls a tank */
  private drawRope(t: TankSprite) {
    if (!t.pull || !t.alive) return;
    const c = this.fx;
    const { hx, hy } = t.pull;
    const [px, py] = pivot(Math.round(t.dx), Math.round(t.dy), t.rot, gunSide(t.angle));
    c.fillStyle = '#c9bfe8';
    line(c, px, py, hx, hy);
    c.fillStyle = '#f4f0ff';
    c.fillRect(Math.round(hx) - 1, Math.round(hy) - 1, 3, 3);
  }

  private drawCrate(c: CanvasRenderingContext2D, cr: Crate) {
    const x = Math.round(cr.x),
      y = Math.round(cr.dy);
    if (cr.dy < cr.y - 1) parachute(c, x, y - 9);
    c.fillStyle = '#140c1c';
    c.fillRect(x - 5, y - 9, 11, 10);
    c.fillStyle = '#c8965a';
    c.fillRect(x - 4, y - 8, 9, 8);
    c.fillStyle = '#8a5530';
    c.fillRect(x - 4, y - 5, 9, 2);
    c.fillRect(x - 1, y - 8, 3, 8);
    c.fillStyle = '#ffd23f';
    c.fillRect(x, y - 6, 1, 3);
  }

  private blinks = (x: number) => (this.time * 1.6 + x * 0.13) % 1 < 0.45;

  /** a red light blinks on everything that can go off */
  private drawLight(c: CanvasRenderingContext2D, l: { x: number; y: number }) {
    const on = this.blinks(l.x);
    c.fillStyle = '#140c1c';
    c.fillRect(l.x - 1, l.y - 1, 3, 3);
    c.fillStyle = on ? '#ff4057' : '#5a1420';
    c.fillRect(l.x, l.y, 1, 1);
    if (!on) return;
    c.globalAlpha = 0.25;
    c.fillStyle = '#ff4057';
    disk(c, l.x, l.y, 4);
    c.globalAlpha = 1;
  }

  drawShots() {
    const v = this.volley;
    if (!v) return;
    const t = this.now() - this.fireAt;
    if (t < 0) return;
    const c = this.fx;
    for (const s of v.shots) {
      if (t < s.t0) continue;
      const n = s.pts.length / 2;
      const f = (t - s.t0) / FRAME_MS;
      const i = Math.floor(f);
      if (i >= n - 1) continue;
      const k = f - i;
      const px = (j: number) => s.pts[j * 2] / 10,
        py = (j: number) => s.pts[j * 2 + 1] / 10;
      const x = px(i) + (px(i + 1) - px(i)) * k,
        y = py(i) + (py(i + 1) - py(i)) * k;
      const [core, trail, size] = SHOT_COLOR[s.w] ?? SHOT_COLOR.shell;
      if (s.w === 'hook') {
        // the rope from the barrel
        const tk = this.tanks.find((o) => o.look.pid === s.pid);
        if (tk) {
          const [bx, by] = pivot(tk.dx, tk.dy, tk.rot, gunSide(tk.angle));
          c.fillStyle = '#c9bfe8';
          line(c, bx, by, x, y);
        }
      }
      // the trail: the last few frames
      c.fillStyle = trail;
      for (let j = Math.max(0, i - 6); j <= i; j++) {
        c.globalAlpha = 0.15 + 0.6 * ((j - (i - 6)) / 7);
        c.fillRect(Math.round(px(j)), Math.round(py(j)), 1, 1);
      }
      c.globalAlpha = 1;
      if (y < 0) {
        // above the screen: an arrow at the top edge
        c.fillStyle = core;
        c.fillRect(Math.round(x) - 2, 1, 5, 1);
        c.fillRect(Math.round(x) - 1, 2, 3, 1);
        c.fillRect(Math.round(x), 3, 1, 1);
        continue;
      }
      const h = Math.floor(size / 2);
      c.fillStyle = '#140c1c';
      c.fillRect(Math.round(x) - h - 1, Math.round(y) - h - 1, size + 2, size + 2);
      c.fillStyle = core;
      c.fillRect(Math.round(x) - h, Math.round(y) - h, size, size);
      if (s.w === 'fatman') {
        c.fillStyle = '#140c1c';
        c.fillRect(Math.round(x) - 1, Math.round(y) - h - 3, 3, 2);
      }
    }
  }

  /** the bombers: a flying wing (air strike) or a big four-engine bomber (the heavy bomb) */
  drawPlane(a: Extract<Anim, { k: 'plane' }>, vt: number) {
    const f = (vt - a.t0) / a.dur;
    if (f < 0 || f > 1) return;
    const c = this.fx;
    const x = Math.round(a.x0 + (a.x1 - a.x0) * f);
    const y = PLANE_Y;
    const d = a.x1 > a.x0 ? 1 : -1;
    const r = (dx: number, dy: number, w: number, h: number, col: string) => {
      c.fillStyle = col;
      c.fillRect(d > 0 ? x + dx : x - dx - w + 1, y + dy, w, h);
    };
    if (a.kind === 'airstrike') {
      // the flying wing from the side: long and flat, a hump over the cockpit towards the nose,
      // a pointed nose, the jagged trailing edge at the back
      r(-24, 0, 44, 2, '#23212f'); // the wing
      r(-20, 2, 36, 1, '#141220'); // the belly
      r(20, 0, 3, 1, '#23212f'); // the nose
      r(23, 0, 1, 1, '#3a3848');
      r(-12, -1, 30, 1, '#2e2c3c'); // the hump
      r(-7, -2, 23, 1, '#34323f');
      r(-2, -3, 16, 1, '#3c3a4a');
      r(3, -4, 9, 1, '#4a4858');
      r(11, -3, 2, 1, '#6a88a8'); // the cockpit windows
      r(8, -3, 2, 1, '#6a88a8');
      r(-28, 0, 4, 1, '#23212f'); // the sawtooth at the back
      r(-27, 1, 2, 1, '#23212f');
      r(-31, 0, 2, 1, '#23212f');
    } else {
      // the heavy bomber: a long silver body, round nose, tall tail, four engines
      r(-20, -3, 36, 5, '#c9c9d8');
      r(-20, 1, 36, 1, '#8a8aa0');
      r(16, -2, 3, 3, '#bdeef0');
      r(-22, -10, 5, 8, '#a8a8b8');
      r(-6, -1, 10, 2, '#8a8aa0');
      r(-12, 0, 30, 1, '#a8a8b8');
      for (const ex of [-10, -4, 6, 12]) r(ex, 1, 3, 2, '#5a5870');
      const prop = Math.floor(this.time * 30) % 2;
      c.fillStyle = '#f4f0ff';
      for (const ex of [-10, -4, 6, 12])
        c.fillRect(d > 0 ? x + ex + 3 : x - ex - 3, y + 1 + prop, 1, 1);
    }
    // the engines' trail
    if (Math.random() < 0.5) this.puff(x - d * 26, y, 'rgba(244,240,255,0.6)', 1, 2, -d * 10);
  }

  /** Sonnenauge: three thin lasers close in on the mark, then the beam strikes */
  drawBeam(a: Extract<Anim, { k: 'beam' }>, vt: number) {
    const t = vt - a.t0;
    if (t < 0) return;
    const c = this.fx;
    const x = Math.round(a.x);
    if (t < BEAM_MS) {
      const f = t / BEAM_MS;
      const spread = Math.round(42 * (1 - f) * (1 - f));
      c.globalAlpha = 0.7 + 0.3 * Math.abs(Math.sin(t / 40));
      c.fillStyle = '#ff4057';
      for (const k of [-1, 0, 1]) {
        const lx =
          x +
          Math.round(k * spread * (k === 0 ? 0 : 1)) +
          (k === 0 ? 0 : Math.round(Math.sin(t / 90 + k) * spread * 0.3));
        c.fillRect(lx, 0, 1, a.y);
      }
      // the mark
      c.fillStyle = '#ff4057';
      ring(c, x, a.y, 4 + spread * 0.3, 1);
      c.globalAlpha = 1;
    } else if (t < BEAM_MS + 450) {
      const y = a.strikeY ?? a.y;
      const k = 1 - (t - BEAM_MS) / 450;
      c.globalAlpha = k;
      c.fillStyle = '#ffd23f';
      c.fillRect(x - 5, 0, 11, y);
      c.fillStyle = '#fff4c8';
      c.fillRect(x - 3, 0, 7, y);
      c.fillStyle = '#ffffff';
      c.fillRect(x - 1, 0, 3, y);
      c.globalAlpha = 1;
      if (Math.random() < 0.8) this.puff(x, y, '#ffd23f', 2, -60, (Math.random() - 0.5) * 80);
    }
  }

  /** the glass dome floating down on parachutes (drifting with the wind); says where it is */
  private drawDome(
    c: CanvasRenderingContext2D,
    a: Extract<Anim, { k: 'dome' }>,
    vt: number,
  ): [number, number] {
    const f = Math.min(1, (vt - a.t0) / DOME_MS);
    const cx = a.x0 + (a.x - a.x0) * f;
    const top = -a.r - 20;
    const cy = top + (a.y - top) * (1 - (1 - f) * (1 - f) * 0.3) * f;
    c.globalAlpha = 0.6;
    c.fillStyle = '#bdeef0';
    ring(c, cx, cy, a.r, 3, true);
    c.globalAlpha = 1;
    for (const k of [-0.6, 0, 0.6]) {
      const px = cx + k * a.r;
      const py = cy - a.r * Math.sqrt(1 - k * k);
      parachute(c, Math.round(px), Math.round(py - 4));
    }
    return [cx, cy];
  }

  /** the teleport: a shimmering column where it leaves and where it arrives */
  drawTele(a: Extract<Anim, { k: 'tele' }>, vt: number) {
    const t = vt - a.t0;
    if (t < 0 || t > TELE_MS + 400) return;
    const c = this.fx;
    for (const [x, y, from] of [
      [a.x0, a.y0, true],
      [a.x, a.y, false],
    ] as const) {
      const k = from ? 1 - t / (TELE_MS + 400) : t / (TELE_MS + 400);
      c.globalAlpha = Math.max(0, Math.min(1, k)) * 0.8;
      c.fillStyle = '#3ee0d0';
      const hh = 26;
      for (let i = 0; i < hh; i += 2)
        if ((i + Math.floor(t / 40)) % 4 < 2)
          c.fillRect(Math.round(x) - 6, Math.round(y) - i, 13, 1);
      c.globalAlpha = 1;
      if (!from && Math.random() < 0.4) this.puff(x, y - 10, '#f4f0ff', 1, -20);
    }
  }

  drawBlast(b: Blast) {
    const c = this.fx;
    const f = b.age / blastLife(b);
    const r = b.r * (0.35 + 0.65 * Math.min(1, f * 2.2));
    if (b.dirt) {
      c.globalAlpha = 1 - f;
      c.fillStyle = this.pal.body;
      ring(c, b.x, b.y, r, 2);
      c.globalAlpha = 1;
      return;
    }
    c.globalAlpha = Math.max(0, 1 - f * f);
    c.fillStyle = f < 0.25 ? '#ffffff' : f < 0.5 ? '#ffd23f' : '#ff9a3c';
    if (b.ry > b.r)
      ellipse(c, b.x, b.y, r * (1 - f * 0.5), b.ry * (0.35 + 0.65 * Math.min(1, f * 2.2)));
    else disk(c, b.x, b.y, r * (1 - f * 0.5));
    c.fillStyle = f < 0.5 ? '#ff9a3c' : '#ff4057';
    ring(c, b.x, b.y, r, 2);
    if (b.big) {
      // the mushroom cloud's cap
      c.fillStyle = f < 0.5 ? '#ffd23f' : '#5a5870';
      disk(c, b.x, b.y - b.r * 1.2 * Math.min(1, f * 1.5), b.r * 0.55);
      c.fillRect(
        Math.round(b.x) - 4,
        Math.round(b.y - b.r * 1.2 * Math.min(1, f * 1.5)),
        9,
        Math.round(b.r * 1.2 * Math.min(1, f * 1.5)),
      );
    }
    c.globalAlpha = 1;
  }

  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    this.resize.disconnect();
    for (const t of this.tanks) t.bust.destroy();
  }
}

/** how long an explosion shows (s) */
const blastLife = (b: Blast) => (b.big ? 1.4 : 0.55);

/** how far above its foot point a tank's health bar is */
const barAt = (t: TankSprite) => SEAT[t.v].y + Math.ceil(t.bust.height / S) + 2;

/** a parachute whose lines end at (x, y) */
function parachute(c: CanvasRenderingContext2D, x: number, y: number) {
  c.fillStyle = '#140c1c';
  c.fillRect(x - 8, y - 13, 17, 5);
  c.fillStyle = '#f4f0ff';
  c.fillRect(x - 7, y - 12, 15, 3);
  c.fillStyle = '#ff4057';
  c.fillRect(x - 3, y - 12, 3, 3);
  c.fillStyle = '#c9bfe8';
  for (let i = 0; i < 7; i++) {
    c.fillRect(x - 6 + Math.round(i * 0.4), y - 8 + i, 1, 1);
    c.fillRect(x + 6 - Math.round(i * 0.4), y - 8 + i, 1, 1);
  }
}

/** a 1 px line of pixels */
function line(c: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
  for (let i = 0; i <= n; i++)
    c.fillRect(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), 1, 1);
}

/** a filled circle from horizontal lines (crisp pixels) */
function disk(c: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  for (let dy = -Math.floor(r); dy <= r; dy++) {
    const w = Math.floor(Math.sqrt(Math.max(0, r * r - dy * dy)));
    c.fillRect(Math.round(cx) - w, Math.round(cy) + dy, w * 2 + 1, 1);
  }
}

function ellipse(c: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number) {
  for (let dy = -Math.floor(ry); dy <= ry; dy++) {
    const w = Math.floor(rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / (ry * ry))));
    c.fillRect(Math.round(cx) - w, Math.round(cy) + dy, w * 2 + 1, 1);
  }
}

/** a ring of thickness th (`upper`: only the upper half) */
function ring(
  c: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  th: number,
  upper = false,
) {
  for (let dy = -Math.floor(r); dy <= (upper ? 0 : r); dy++) {
    const w = Math.floor(Math.sqrt(Math.max(0, r * r - dy * dy)));
    const ri = r - th;
    const wi = Math.abs(dy) < ri ? Math.floor(Math.sqrt(ri * ri - dy * dy)) : -1;
    if (wi < 0) c.fillRect(Math.round(cx) - w, Math.round(cy) + dy, w * 2 + 1, 1);
    else {
      c.fillRect(Math.round(cx) - w, Math.round(cy) + dy, w - wi, 1);
      c.fillRect(Math.round(cx) + wi + 1, Math.round(cy) + dy, w - wi, 1);
    }
  }
}
