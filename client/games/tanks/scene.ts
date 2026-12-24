/**
 * The battlefield of Panzerschlacht on the TV: the field (plain Canvas 2D, w × h of the round's
 * map) on a canvas three times as big (S), so that the avatars keep every art pixel; scaled up
 * pixelated. It draws the theme's animated sky (Sky2D) and far background, the ground from the
 * cell grid (earth, bedrock, concrete with windows, glass, water and lava that shimmer; sandbags,
 * vehicles and ruins from their pictures, charred where they were shot at), the tanks – tilted with the ground in 15° steps (on a planet all the way
 * round), the player sitting in it (a BustSprite: towards the screen while standing, a profile
 * while driving, moods), a health bar – crates on parachutes, and replays a volley from its paths
 * and timed events: shells with trails, explosions that change the ground (the same functions as
 * the server, so the fluids flow the same), bombers, the Sonnenauge laser, the glass dome on
 * parachutes, the teleport, the hook's rope, tanks sinking or falling out of the field, debris and
 * a shaking screen.
 */
import {
  addDirt,
  boomOf,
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
  AIR,
  BARREL,
  BEAM_MS,
  DIRT,
  DOME_MS,
  FLUID,
  FRAME_MS,
  GLASS,
  MAX_HP,
  PLANE_Y,
  ROCK,
  STONE,
  THING,
  TELE_MS,
  type AimRow,
  type CrateInfo,
  type TankInfo,
  type Theme,
  type Volley,
  type VolleyEvent,
  type World,
  type WorldView,
} from '/shared/games/tanks.js';
import { BustSprite, type Mood } from '/js/common/bust.js';
import { Sky2D } from '/js/common/sky.js';
import type { Look as AvatarLook } from '/js/common/pixel.js';

export interface Look {
  pid: string;
  color: string;
  /** the player (their avatar sits in the tank) */
  player: AvatarLook | null | undefined;
}

/** canvas pixels per field pixel: one art pixel of the avatars is one canvas pixel */
const S = 3;
/** where the player sits: the cut of the bust above the tank's foot point, and how far behind
 * the middle (the gun is on the front) – field pixels */
const SEAT_Y = 12;
const SEAT_BACK = 3;
/** the top of the hull above the foot point */
const HULL_TOP = 12;
/** a tank that moved this recently still shows its profile (s; aim updates come in steps) */
const TURN_BACK = 0.4;
/** health at or below this part of the armour: the driver is sad */
const LOW_HP = 0.25;
/** the tank sprite: a box around the foot point (field px) */
const SPR_W = 48,
  SPR_H = 64,
  SPR_FOOT = 54;

export interface TankSprite {
  look: Look;
  /** where it is (from the server) and where it is drawn (follows smoothly) */
  x: number;
  y: number;
  dx: number;
  dy: number;
  rot: number;
  hp: number;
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
  spr: HTMLCanvasElement;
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

interface Palette {
  sky: [string, string];
  far: string;
  top: string;
  top2: string;
  body: string;
  body2: string;
  speck: string;
  rock: string;
  stone: string;
  stone2: string;
  /** lit windows (city) */
  lit?: string;
  stars?: number;
  body0?: 'sun' | 'moon' | null;
  clouds?: number;
  cloud?: string;
  /** fluid: surface, body, deep */
  fluid?: [string, string, string];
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

/** the pictures of the things, loaded with the first battlefield that has some */
let things: typeof import('/shared/games/tanks-things.js') | null = null;
const SIDES = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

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

/** hex '#rrggbb' → 0xAABBGGRR for ImageData */
const rgba = (hex: string, a = 255) => {
  const n = parseInt(hex.slice(1, 7), 16);
  return ((a << 24) | ((n & 0xff) << 16) | (n & 0xff00) | ((n >> 16) & 0xff)) >>> 0;
};
const hash = (x: number, y: number) => {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
};
const shade = (hex: string, f: number) => {
  const n = parseInt(hex.replace('#', '').slice(0, 6), 16) || 0xffffff;
  const c = (v: number) =>
    Math.max(0, Math.min(255, Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f)));
  return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`;
};

export interface BattleEvents {
  /** a volley event as it happens on screen (sounds, labels) – `late`: catching up, no effects */
  onVolley?(e: VolleyEvent, late: boolean): void;
  /** the volley is done on screen */
  onVolleyEnd?(): void;
  /** shots left the barrels */
  onLaunch?(): void;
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
  canvas = document.createElement('canvas');
  ctx: CanvasRenderingContext2D;
  /** the far background (in front of the animated sky) */
  sky = document.createElement('canvas');
  skyAnim!: Sky2D;
  wind = 0;
  /** turns mode: whose shot it is */
  active: string | null = null;
  world: World;
  w: number;
  h: number;
  ground = document.createElement('canvas');
  groundCtx: CanvasRenderingContext2D;
  groundImg: ImageData;
  /** water / lava (drawn over the tanks: a sinking tank goes under) and its surface */
  fluid = document.createElement('canvas');
  fluidCtx: CanvasRenderingContext2D;
  fluidImg: ImageData;
  surface: number[] = [];
  /** on the things that can go off */
  lights: { x: number; y: number }[] = [];
  theme: Theme;
  pal: Palette;
  maxHp: number;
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
  overlay?: (c: CanvasRenderingContext2D) => void;
  destroyed = false;

  constructor(
    parent: HTMLElement,
    {
      world,
      tanks,
      looks,
      crates,
      now,
      maxHp = MAX_HP,
      wind = 0,
      events = {},
      overlay,
    }: {
      world: WorldView;
      tanks: TankInfo[];
      looks: Look[];
      crates: CrateInfo[];
      now: () => number;
      maxHp?: number;
      wind?: number;
      events?: BattleEvents;
      /** drawn last, in the field's coordinates (the phone: my aiming guide and marks) */
      overlay?: (c: CanvasRenderingContext2D) => void;
    },
  ) {
    this.overlay = overlay;
    this.world = fromView(world);
    this.followed.cells = world.cells;
    this.w = world.w;
    this.h = world.h;
    this.canvas.width = this.w * S;
    this.canvas.height = this.h * S;
    this.canvas.className = 'tk-canvas';
    this.ctx = this.canvas.getContext('2d')!;
    this.ctx.imageSmoothingEnabled = false;
    for (const cv of [this.ground, this.fluid]) {
      cv.width = this.w;
      cv.height = this.h;
    }
    this.groundCtx = this.ground.getContext('2d')!;
    this.groundImg = this.groundCtx.createImageData(this.w, this.h);
    this.fluidCtx = this.fluid.getContext('2d')!;
    this.fluidImg = this.fluidCtx.createImageData(this.w, this.h);
    this.theme = world.theme;
    this.pal = PALETTES[world.theme] ?? PALETTES.meadow;
    this.maxHp = maxHp;
    this.now = now;
    this.ev = events;
    this.wind = wind;
    parent.append(this.canvas);
    this.paintSky();
    this.paintGround();
    this.loadThings();
    this.tanks = tanks.map((t, i) => this.makeTank(t, looks[i]));
    this.setCrates(crates, false);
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
    const spr = document.createElement('canvas');
    spr.width = SPR_W * S;
    spr.height = SPR_H * S;
    return {
      look,
      x: t.x,
      y: t.y,
      dx: t.x,
      dy: t.y,
      rot: t.rot,
      hp: t.hp,
      shownHp: t.hp,
      alive: t.alive,
      angle: t.angle,
      ready: t.ready,
      driving: false,
      recoil: 0,
      flash: 0,
      bust: new BustSprite(look.player),
      dir: t.angle > 90 ? -1 : 1,
      movedAt: -1,
      won: false,
      sink: 0,
      hiddenUntil: 0,
      pull: null,
      spr,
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

  /** where (x, y) of the field is, as fractions of the canvas (for DOM labels over it) */
  rel(x: number, y: number): [number, number] {
    return [x / this.w, y / this.h];
  }

  // ------------------------------------------------------------------ painting the world

  /** the sky (animated: Sky2D) and the far background in front of it (painted once) */
  paintSky() {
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
    this.sky.width = w;
    this.sky.height = h;
    const c = this.sky.getContext('2d')!;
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

  /** the wind of the turn: the clouds drift with it */
  setWind(wind: number) {
    this.wind = wind;
    this.skyAnim.wind = wind;
  }

  /** the ground of a new phase from the server */
  setWorld(v: WorldView) {
    this.world = fromView(v);
    this.paintGround();
    this.loadThings();
  }

  /** the colours of the things (their shape is in the cells): grey until they are there */
  loadThings() {
    if (things || !this.world.things.length) return;
    import('/shared/games/tanks-things.js').then(
      (m) => {
        things = m;
        if (!this.destroyed) this.paintGround();
      },
      (e) => console.warn('tanks: no pictures of the things', e),
    );
  }

  /** the ground from the cells: earth in layers under a grass (sand, snow) top, bedrock,
   * concrete (with windows in the city), glass; the fluids in a layer of their own */
  paintGround() {
    const { w, h, cells } = this.world;
    const d = new Uint32Array(this.groundImg.data.buffer);
    const fl = new Uint32Array(this.fluidImg.data.buffer);
    d.fill(0);
    fl.fill(0);
    this.surface = [];
    this.findLights();
    const p = this.pal;
    const top = rgba(p.top),
      top2 = rgba(p.top2),
      body = rgba(p.body),
      body2 = rgba(p.body2),
      speck = rgba(p.speck),
      rock = rgba(p.rock),
      rock2 = rgba(shadeHex(p.rock, 0.12)),
      stone = rgba(p.stone),
      stone2 = rgba(p.stone2),
      seam = rgba(shadeHex(p.stone, -0.35)),
      roof = rgba(shadeHex(p.stone, 0.25)),
      win = rgba('#1e1c2c'),
      lit = rgba(p.lit ?? '#ffd23f'),
      glass = rgba('#bdeef0', 110),
      glassEdge = rgba('#f4ffff', 210);
    const [fTop, fBody, fDeep] = p.fluid ?? ['#bdf4ff', '#2f9ae0', '#1a5aa8'];
    const fa = this.world.fluid === 'lava' ? 255 : 215;
    const fluidTop = rgba(fTop, 255),
      fluidBody = rgba(fBody, fa),
      fluidDeep = rgba(fDeep, fa);
    const island = this.theme === 'island';
    const city = this.theme === 'city';
    for (let x = 0; x < w; x++) {
      const wave = Math.round(Math.sin(x / 23) * 3);
      let depth = 0,
        fdepth = 0;
      for (let y = 0; y < h; y++) {
        const i = y * w + x;
        const c = cells[i];
        if (c === AIR) {
          depth = 0;
          fdepth = 0;
          continue;
        }
        if (c === FLUID) {
          fl[i] = fdepth === 0 ? fluidTop : fdepth < 12 ? fluidBody : fluidDeep;
          if (fdepth === 0) this.surface.push(i);
          fdepth++;
          depth = 0;
          continue;
        }
        const hh = hash(x, y);
        if (c === DIRT) {
          let col: number;
          // on the island the shore is sand
          const sandy = island && fdepth > 0;
          if (depth < 2) col = sandy ? top2 : top;
          else if (depth < 4) col = hh % 3 ? top2 : body;
          else if (hh % 23 === 0) col = speck;
          else col = ((y + wave) >> 3) % 2 ? body : body2;
          d[i] = col;
        } else if (c === ROCK) d[i] = hh % 7 ? rock : rock2;
        else if (c === GLASS) {
          const edge =
            cells[i - 1] === AIR ||
            cells[i + 1] === AIR ||
            cells[i - w] === AIR ||
            cells[i + w] === AIR;
          d[i] = edge ? glassEdge : glass;
        } else if (c === STONE) {
          if (depth === 0) d[i] = roof;
          else if (city) {
            // windows in rows (some lit), the floors between them
            const wx = x % 6,
              wy = y % 7;
            const window = (wx === 2 || wx === 3) && (wy === 2 || wy === 3 || wy === 4);
            d[i] = window
              ? hash(x >> 1, y >> 3) % 3 === 0
                ? lit
                : win
              : wy === 6
                ? stone2
                : stone;
          } else
            d[i] = y % 8 === 0 || (x + (y >> 3) * 3) % 12 === 0 ? seam : hh % 9 ? stone : stone2;
        } else d[i] = this.thingPixel(c - THING, x, y, stone);
        depth++;
        fdepth = 0;
      }
    }
    this.groundCtx.putImageData(this.groundImg, 0, 0);
    this.fluidCtx.putImageData(this.fluidImg, 0, 0);
  }

  /** a pixel of a thing from its picture; where something was shot off, it is charred */
  thingPixel(index: number, x: number, y: number, plain: number): number {
    const t = this.world.things[index];
    if (!things || !t) return plain;
    const pic = things.thingPicture(t.k, t.f);
    const [px, py] = [x - t.x, y - t.y];
    if (!things.inPicture(pic, px, py)) return plain;
    const i = (py * pic.w + px) * 4;
    const [r, g, b] = [pic.data[i], pic.data[i + 1], pic.data[i + 2]];
    const { w, cells } = this.world;
    const cut = ([a, o]: readonly [number, number]) =>
      things!.inPicture(pic, px + a, py + o) && cells[(y + o) * w + x + a] !== THING + index;
    const k = SIDES.some(cut) ? 0.3 : 1;
    return ((255 << 24) | ((b * k) << 16) | ((g * k) << 8) | (r * k)) >>> 0;
  }

  /** where the lights of the explosive things are: on top of what is left of them */
  findLights() {
    this.lights = [];
    const { w, cells, things: all } = this.world;
    all.forEach((t, index) => {
      if (!boomOf(t.k)) return;
      let [n, sum, top] = [0, 0, 0];
      for (let i = 0; i < cells.length; i++) {
        if (cells[i] !== THING + index) continue;
        const y = Math.floor(i / w);
        if (n && y > top + 1) break;
        if (!n) top = y;
        sum += i % w;
        n++;
      }
      if (n) this.lights.push({ x: Math.round(sum / n), y: top - 1 });
    });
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
      s.hp = t.hp;
      if (snap) s.shownHp = t.hp;
      s.alive = t.alive;
      s.angle = t.angle;
      s.ready = t.ready;
    });
  }

  aim(rows: AimRow[]) {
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
      s.ready = ready;
      s.driving = !!(flags & A_DRIVING);
    });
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
      t.bust.set(
        t.won
          ? 'scored'
          : this.active === t.look.pid
            ? 'turn'
            : t.hp <= this.maxHp * LOW_HP
              ? 'lost'
              : 'waiting',
      );
      if (!t.alive && !t.sink && Math.random() < dt * 6) {
        const [ux, uy] = rotUp(t.rot);
        this.puff(t.dx + (Math.random() - 0.5) * 16 + ux * 12, t.dy + uy * 12, '#5a5870', 1, -20);
      }
    }
    for (const c of this.crates) if (c.dy < c.y) c.dy = Math.min(c.y, c.dy + dt * 55);
    for (const p of this.particles) {
      p.life -= dt;
      p.vy += p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const b of this.blasts) b.age += dt;
    this.blasts = this.blasts.filter((b) => b.age < (b.big ? 1.4 : 0.55));
    this.shake = Math.max(0, this.shake - dt * 18);
    this.flashScreen = Math.max(0, this.flashScreen - dt * 2.5);
    // lava bubbles and embers
    if (this.world.fluid === 'lava' && this.surface.length && Math.random() < dt * 8) {
      const i = this.surface[Math.floor(Math.random() * this.surface.length)];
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
    this.paintGround();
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

  draw(dt = 0) {
    const c = this.ctx;
    c.setTransform(S, 0, 0, S, 0, 0);
    this.skyAnim.draw(c, dt);
    c.drawImage(this.sky, 0, 0);
    if (this.shake > 0.3)
      c.translate(
        Math.round((Math.random() - 0.5) * this.shake),
        Math.round((Math.random() - 0.5) * this.shake),
      );
    c.drawImage(this.ground, 0, 0);
    this.drawLights();
    const vt = this.volley ? this.now() - this.fireAt : -1;
    for (const a of this.anims) if (a.k === 'dome') this.drawDome(a, vt);
    for (const cr of this.crates) this.drawCrate(cr);
    for (const t of this.tanks) this.drawTank(t);
    // water and lava over everything that sinks into it, with a shimmering surface
    c.drawImage(this.fluid, 0, 0);
    if (this.surface.length) {
      c.fillStyle = this.world.fluid === 'lava' ? '#fff4c8' : '#ffffff';
      const ph = Math.floor(this.time * 8);
      for (let k = 0; k < this.surface.length; k += 1) {
        const i = this.surface[k];
        const x = i % this.w;
        if ((x + ph) % 11 > 1) continue;
        c.fillRect(x, Math.floor(i / this.w), 1, 1);
      }
    }
    this.drawShots();
    for (const a of this.anims) {
      if (a.k === 'plane') this.drawPlane(a, vt);
      else if (a.k === 'beam') this.drawBeam(a, vt);
      else if (a.k === 'tele') this.drawTele(a, vt);
    }
    for (const b of this.blasts) this.drawBlast(b);
    for (const p of this.particles) {
      c.globalAlpha = Math.max(0, Math.min(1, p.life / (p.max * 0.5)));
      c.fillStyle = p.color;
      c.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
    }
    c.globalAlpha = 1;
    if (this.overlay) {
      c.save();
      this.overlay(c);
      c.restore();
    }
    if (this.flashScreen > 0) {
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.globalAlpha = this.flashScreen * 0.7;
      c.fillStyle = '#fff4e0';
      c.fillRect(0, 0, this.canvas.width, this.canvas.height);
      c.globalAlpha = 1;
    }
  }

  /** a tank: drawn upright into its own sprite, then turned onto the ground (nearest pixel) */
  drawTank(t: TankSprite) {
    if (t.hiddenUntil > this.time) return;
    const sc = t.spr.getContext('2d')!;
    sc.setTransform(1, 0, 0, 1, 0, 0);
    sc.clearRect(0, 0, t.spr.width, t.spr.height);
    sc.imageSmoothingEnabled = false;
    sc.setTransform(S, 0, 0, S, (SPR_W / 2) * S, SPR_FOOT * S);
    // facing: the way its gun points (in space: relative to its own up)
    const f = gunSide(t.angle);
    this.drawHull(sc, t, f);
    const c = this.ctx;
    const sinkBy = t.sink ? Math.min(18, t.sink * 12) : 0;
    const [ux, uy] = rotUp(t.rot);
    const fx = t.dx - ux * sinkBy,
      fy = t.dy - uy * sinkBy;
    c.save();
    c.translate(Math.round(fx), Math.round(fy));
    c.rotate((t.rot * Math.PI) / 180);
    c.drawImage(t.spr, -SPR_W / 2, -SPR_FOOT, SPR_W, SPR_H);
    c.restore();
    if (!t.alive) return;
    const radial = this.world.planets.length > 0;
    // the gun: the barrel turns on a mount on the front of the hull, pulled back after a shot
    const a = (worldAngle(t.angle, t.rot, radial) * Math.PI) / 180;
    const [px, py] = pivot(Math.round(fx), Math.round(fy), t.rot, f);
    const len = BARREL - t.recoil;
    const dark = '#140c1c';
    const color = t.look.color || '#ff4f9a';
    c.fillStyle = dark;
    for (let i = 0; i <= len; i++)
      c.fillRect(Math.round(px + Math.cos(a) * i) - 1, Math.round(py - Math.sin(a) * i) - 1, 3, 3);
    c.fillStyle = '#c9bfe8';
    for (let i = 2; i <= len; i++)
      c.fillRect(Math.round(px + Math.cos(a) * i), Math.round(py - Math.sin(a) * i), 1, 1);
    c.fillStyle = dark;
    c.fillRect(Math.round(px) - 3, Math.round(py) - 3, 7, 6);
    c.fillStyle = shade(color, -0.12);
    c.fillRect(Math.round(px) - 2, Math.round(py) - 2, 5, 4);
    c.fillStyle = shade(color, 0.35);
    c.fillRect(Math.round(px) - 2, Math.round(py) - 2, 5, 1);
    // the hook's rope while it pulls
    if (t.pull) {
      c.fillStyle = '#c9bfe8';
      line(c, px, py, t.pull.hx, t.pull.hy);
      c.fillStyle = '#f4f0ff';
      c.fillRect(Math.round(t.pull.hx) - 1, Math.round(t.pull.hy) - 1, 3, 3);
    }
    // the health bar above the player's head (and hat) – along the tank's up, upright
    const up = SEAT_Y + Math.ceil(t.bust.height / S) + 2;
    const bx = Math.round(fx + ux * up),
      hb = Math.round(fy + uy * up);
    c.fillStyle = dark;
    c.fillRect(bx - 8, hb - 1, 16, 4);
    c.fillStyle = '#3a2a1a';
    c.fillRect(bx - 7, hb, 14, 2);
    const fr = Math.max(0, t.shownHp) / this.maxHp;
    c.fillStyle = fr > 0.5 ? '#6fdc4a' : fr > 0.25 ? '#ffd23f' : '#ff4057';
    c.fillRect(bx - 7, hb, Math.max(0, Math.round(14 * Math.min(1, fr))), 2);
    if (t.shownHp > t.hp) {
      c.fillStyle = '#f4f0ff';
      c.fillRect(
        bx - 7 + Math.round(14 * (t.hp / this.maxHp)),
        hb,
        Math.round(14 * ((t.shownHp - t.hp) / this.maxHp)),
        2,
      );
    }
  }

  /** the hull, the tracks and the player, upright around the foot point (0, 0) */
  drawHull(c: CanvasRenderingContext2D, t: TankSprite, f: number) {
    const color = t.alive ? t.look.color || '#ff4f9a' : '#4a4858';
    const flash = t.flash > 0 && Math.floor(t.flash * 20) % 2 === 0;
    const tone = (k: number) => (flash ? '#ffffff' : k ? shade(color, k) : color);
    const dark = '#140c1c';
    /** a rect dx … dx + w (from the middle, facing right), mirrored when the tank faces left */
    const rect = (dx: number, dy: number, w: number, h: number, fill: string) => {
      c.fillStyle = fill;
      c.fillRect(f > 0 ? dx : -dx - w, dy, w, h);
    };
    const seat = -SEAT_BACK;
    // the cockpit's back rim (the player sits in front of it)
    rect(seat - 8, -HULL_TOP - 3, 15, 3, dark);
    rect(seat - 7, -HULL_TOP - 2, 13, 2, tone(-0.45));
    if (t.alive) {
      // the player, cut off at the belly by the hull; bumping while driving
      c.save();
      c.scale(1 / S, 1 / S);
      const bump = t.driving ? (Math.floor(this.time * 10) % 2) * 2 : 0;
      t.bust.draw(c, f * seat * S, -SEAT_Y * S + bump, this.time);
      c.restore();
    }
    // tracks: outline, belt, wheels (rolling while driving)
    rect(-14, -6, 28, 7, dark);
    rect(-13, -5, 26, 5, '#2a2838');
    c.fillStyle = '#5a5870';
    const roll = t.driving ? Math.floor(this.time * 12) % 3 : 0;
    for (let i = -11 + roll; i < 12; i += 3) c.fillRect(i, -3, 1, 1);
    // the hull: a sloped front (the gun side), outlined
    for (let r = 0; r < 7; r++) {
      const front = 9 + Math.min(r, 3);
      rect(-13, -HULL_TOP - 1 + r, front + 14, 1, dark);
    }
    for (let r = 0; r < 6; r++) {
      const front = 8 + Math.min(r, 3);
      const fill = r === 0 ? tone(0.35) : r === 5 ? tone(-0.3) : r === 3 ? tone(-0.12) : tone(0);
      rect(-12, -HULL_TOP + r, front + 12, 1, fill);
    }
    // the cockpit's front rim, over the player's belly
    rect(seat - 7, -HULL_TOP - 1, 13, 1, tone(-0.45));
    rect(seat - 6, -HULL_TOP, 11, 1, tone(0.15));
    // rivets on the side
    c.fillStyle = flash ? '#ffffff' : shade(color, -0.4);
    for (let i = -10; i <= 6; i += 4) c.fillRect(f > 0 ? i : -i - 1, -HULL_TOP + 4, 1, 1);
  }

  drawCrate(cr: Crate) {
    const c = this.ctx;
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

  /** a red light blinks on everything that can go off */
  drawLights() {
    const c = this.ctx;
    for (const l of this.lights) {
      const on = (this.time * 1.6 + l.x * 0.13) % 1 < 0.45;
      c.fillStyle = '#140c1c';
      c.fillRect(l.x - 1, l.y - 1, 3, 3);
      c.fillStyle = on ? '#ff4057' : '#5a1420';
      c.fillRect(l.x, l.y, 1, 1);
      if (!on) continue;
      c.globalAlpha = 0.25;
      c.fillStyle = '#ff4057';
      disk(c, l.x, l.y, 4);
      c.globalAlpha = 1;
    }
  }

  drawShots() {
    const v = this.volley;
    if (!v) return;
    const t = this.now() - this.fireAt;
    if (t < 0) return;
    const c = this.ctx;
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
    const c = this.ctx;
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
    const c = this.ctx;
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

  /** the glass dome floating down on parachutes (drifting with the wind) */
  drawDome(a: Extract<Anim, { k: 'dome' }>, vt: number) {
    const t = vt - a.t0;
    if (t < 0) return;
    const f = Math.min(1, t / DOME_MS);
    const c = this.ctx;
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
  }

  /** the teleport: a shimmering column where it leaves and where it arrives */
  drawTele(a: Extract<Anim, { k: 'tele' }>, vt: number) {
    const t = vt - a.t0;
    if (t < 0 || t > TELE_MS + 400) return;
    const c = this.ctx;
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
    const c = this.ctx;
    const life = b.big ? 1.4 : 0.55;
    const f = b.age / life;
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
    for (const t of this.tanks) t.bust.destroy();
  }
}

const shadeHex = (hex: string, f: number) => {
  const m = shade(hex, f).match(/\d+/g)!.map(Number);
  return `#${m.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
};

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
