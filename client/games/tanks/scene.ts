/**
 * The battlefield of Panzerschlacht on the TV: a 640 × 360 field (plain Canvas 2D) on a canvas
 * three times as big (S), so that the avatars keep every art pixel; scaled up pixelated. It draws
 * the sky and the ground of the round's theme, the tanks (player colour, a health bar, the
 * player sitting in it – a BustSprite: towards the screen while standing, a profile while
 * driving, moods when hit, hitting or locked in), crates on parachutes, and replays a
 * volley from its paths and timed events: shells with trails, explosions that carve the ground
 * (the same `carve`/`addDirt` as the server), tanks sliding into craters, debris and a shaking
 * screen.
 */
import {
  addDirt,
  carve,
  decodeSurf,
  tankY,
  A_DRIVING,
  A_READY,
  BARREL,
  FRAME_MS,
  H,
  MAX_HP,
  W,
  gunSide,
  pivot,
  type AimRow,
  type CrateInfo,
  type TankInfo,
  type Theme,
  type Volley,
  type VolleyEvent,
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
/** health at or below this: the driver is sad */
const LOW_HP = 25;

interface TankSprite {
  look: Look;
  x: number;
  /** where it stands (target) and where it is drawn (falls towards y) */
  y: number;
  dy: number;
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
  age: number;
  dirt: boolean;
}
interface Crate {
  id: number;
  x: number;
  y: number;
  dy: number;
}

interface Palette {
  sky: [string, string];
  far: string;
  top: string;
  top2: string;
  body: string;
  body2: string;
  speck: string;
  stars?: boolean;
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
  },
  desert: {
    sky: ['#ff9a3c', '#ffe6a8'],
    far: '#e8a870',
    top: '#ffe08a',
    top2: '#ffc75a',
    body: '#d9a24a',
    body2: '#c48e3a',
    speck: '#a06a28',
  },
  snow: {
    sky: ['#8ab0e0', '#e8f0ff'],
    far: '#b8c8e8',
    top: '#f4f0ff',
    top2: '#c9bfe8',
    body: '#8a8aa0',
    body2: '#77778e',
    speck: '#5a5870',
  },
  night: {
    sky: ['#140c3c', '#3e2d72'],
    far: '#2a1d4f',
    top: '#3ee0d0',
    top2: '#1fa39a',
    body: '#3e2d72',
    body2: '#34265f',
    speck: '#2a1d4f',
    stars: true,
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
  nuke: ['#ffffff', '#ff4057', 5],
};

/** hex '#rrggbb' → 0xAABBGGRR for ImageData */
const rgba = (hex: string) => {
  const n = parseInt(hex.slice(1, 7), 16);
  return ((0xff << 24) | ((n & 0xff) << 16) | (n & 0xff00) | ((n >> 16) & 0xff)) >>> 0;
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

export class Battlefield {
  canvas = document.createElement('canvas');
  ctx: CanvasRenderingContext2D;
  /** the far hills (in front of the animated sky) */
  sky = document.createElement('canvas');
  skyAnim!: Sky2D;
  wind = 0;
  /** turns mode: whose shot it is */
  active: string | null = null;
  ground = document.createElement('canvas');
  groundCtx: CanvasRenderingContext2D;
  groundImg: ImageData;
  surf = new Int16Array(W);
  theme: Theme;
  pal: Palette;
  tanks: TankSprite[] = [];
  crates: Crate[] = [];
  particles: Particle[] = [];
  blasts: Blast[] = [];
  shake = 0;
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
  destroyed = false;

  constructor(
    parent: HTMLElement,
    {
      theme,
      surf,
      tanks,
      looks,
      crates,
      now,
      wind = 0,
      events = {},
    }: {
      theme: Theme;
      surf: string;
      tanks: TankInfo[];
      looks: Look[];
      crates: CrateInfo[];
      now: () => number;
      wind?: number;
      events?: BattleEvents;
    },
  ) {
    this.canvas.width = W * S;
    this.canvas.height = H * S;
    this.canvas.className = 'tk-canvas';
    this.ctx = this.canvas.getContext('2d')!;
    this.ctx.imageSmoothingEnabled = false;
    this.ground.width = W;
    this.ground.height = H;
    this.groundCtx = this.ground.getContext('2d')!;
    this.groundImg = this.groundCtx.createImageData(W, H);
    this.theme = theme;
    this.pal = PALETTES[theme] ?? PALETTES.meadow;
    this.now = now;
    this.ev = events;
    this.wind = wind;
    parent.append(this.canvas);
    this.paintSky();
    this.setSurf(surf);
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
    return {
      look,
      x: t.x,
      y: t.y,
      dy: t.y,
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

  /** The drivers of these tanks cheer (the round is won); [] stops it. */
  cheer(pids: string[]) {
    for (const t of this.tanks) t.won = pids.includes(t.look.pid);
  }

  /** where (x, y) of the field is, as fractions of the canvas (for DOM labels over it) */
  rel(x: number, y: number): [number, number] {
    return [x / W, y / H];
  }

  // ------------------------------------------------------------------ painting the world

  /** the sky (animated: Sky2D) and the far hills in front of it (painted once) */
  paintSky() {
    const p = this.pal;
    this.skyAnim = new Sky2D({
      w: W,
      h: H,
      colors: p.sky,
      body: p.stars ? 'moon' : 'sun',
      bodyAt: p.stars ? [540, 52] : [560, 50],
      bodyColor: p.stars ? '#fff4c8' : this.theme === 'desert' ? '#fff4c8' : '#fffbe0',
      stars: p.stars ? 90 : 0,
      clouds: p.stars ? 3 : 7,
      cloudBand: [0.08, 0.36],
      snap: 1 / S,
      seed: this.theme.length * 7919,
    });
    this.skyAnim.wind = this.wind;
    this.sky.width = W;
    this.sky.height = H;
    const c = this.sky.getContext('2d')!;
    c.fillStyle = p.far;
    for (let x = 0; x < W; x++) {
      const y =
        H * 0.52 + Math.sin(x / 47) * 16 + Math.sin(x / 19 + 2) * 6 + Math.sin(x / 113 + 1) * 22;
      c.fillRect(x, Math.round(y), 1, H);
    }
  }

  /** the wind of the turn: the clouds drift with it */
  setWind(wind: number) {
    this.wind = wind;
    this.skyAnim.wind = wind;
  }

  setSurf(str: string) {
    const s = decodeSurf(str);
    if (s.length !== W) return;
    this.surf = s;
    this.paintGround();
  }

  /** the ground from the height map: a grass (sand, snow) top, layered earth with specks below */
  paintGround() {
    const d = new Uint32Array(this.groundImg.data.buffer);
    d.fill(0);
    const p = this.pal;
    const top = rgba(p.top),
      top2 = rgba(p.top2),
      body = rgba(p.body),
      body2 = rgba(p.body2),
      speck = rgba(p.speck);
    for (let x = 0; x < W; x++) {
      const s = Math.max(0, this.surf[x]);
      const wave = Math.round(Math.sin(x / 23) * 3);
      for (let y = s; y < H; y++) {
        const depth = y - s;
        const hh = hash(x, y);
        let c: number;
        if (depth < 2) c = top;
        else if (depth < 4) c = hh % 3 ? top2 : body;
        else if (hh % 23 === 0) c = speck;
        else c = ((y + wave) >> 3) % 2 ? body : body2;
        d[y * W + x] = c;
      }
    }
    this.groundCtx.putImageData(this.groundImg, 0, 0);
  }

  // ------------------------------------------------------------------ state from the server

  setTanks(tanks: TankInfo[], snap = true) {
    tanks.forEach((t, i) => {
      const s = this.tanks[i];
      if (!s) return;
      s.x = t.x;
      s.y = t.y;
      if (snap) s.dy = t.y;
      s.hp = t.hp;
      if (snap) s.shownHp = t.hp;
      s.alive = t.alive;
      s.angle = t.angle;
      s.ready = t.ready;
    });
  }

  aim(rows: AimRow[]) {
    rows.forEach(([x10, angle, flags], i) => {
      const s = this.tanks[i];
      if (!s || !s.alive) return;
      const x = x10 / 10;
      if (Math.abs(x - s.x) > 0.05) {
        s.dir = Math.sign(x - s.x);
        s.movedAt = this.time;
      }
      s.x = x;
      s.y = tankY(this.surf, s.x);
      s.dy = s.y;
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
  }

  // ------------------------------------------------------------------ the frame

  frame(dt: number) {
    this.time += dt;
    this.runVolley();
    // tanks fall into craters, health bars run down
    for (const t of this.tanks) {
      if (t.dy < t.y) t.dy = Math.min(t.y, t.dy + dt * 140);
      else if (t.dy > t.y) t.dy = Math.max(t.y, t.dy - dt * 200);
      if (t.shownHp > t.hp) t.shownHp = Math.max(t.hp, t.shownHp - dt * 60);
      else t.shownHp = t.hp;
      t.recoil = Math.max(0, t.recoil - dt * 12);
      t.flash = Math.max(0, t.flash - dt);
      // the driver: a profile in the direction it drives, otherwise towards the screen
      const moving = t.alive && (t.driving || this.time - t.movedAt < TURN_BACK);
      t.bust.face(moving ? (t.dir < 0 ? 'left' : 'right') : 'front');
      t.bust.set(
        t.won
          ? 'scored'
          : this.active === t.look.pid
            ? 'turn'
            : t.hp <= LOW_HP
              ? 'lost'
              : 'waiting',
      );
      if (!t.alive && Math.random() < dt * 6)
        this.puff(t.x + (Math.random() - 0.5) * 16, t.dy - 12, '#5a5870', 1, -20);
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
    this.blasts = this.blasts.filter((b) => b.age < 0.55);
    this.shake = Math.max(0, this.shake - dt * 18);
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
      this.ev.onVolleyEnd?.();
    }
  }

  apply(e: VolleyEvent, late: boolean) {
    const tank = (pid: string) => this.tanks.find((x) => x.look.pid === pid);
    switch (e.e) {
      case 'boom': {
        if (e.dirt) addDirt(this.surf, e.x, e.y, e.r);
        else carve(this.surf, e.x, e.y, e.r);
        this.paintGround();
        for (const t of this.tanks) if (t.alive) t.y = tankY(this.surf, t.x);
        for (const c of this.crates) c.y = this.surf[Math.max(0, Math.min(W - 1, Math.floor(c.x)))];
        if (!late) {
          this.blasts.push({ x: e.x, y: e.y, r: e.r, age: 0, dirt: !!e.dirt });
          const n = Math.min(40, Math.round(e.r * 0.9));
          for (let i = 0; i < n; i++) {
            const a = Math.random() * Math.PI * 2,
              sp = 40 + Math.random() * e.r * 4;
            const earth = Math.random() < 0.6;
            this.particles.push({
              x: e.x,
              y: e.y,
              vx: Math.cos(a) * sp,
              vy: Math.sin(a) * sp - 60,
              life: 0.5 + Math.random() * 0.7,
              max: 1.2,
              color:
                e.dirt || earth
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
          this.shake = Math.min(10, this.shake + e.r / 6);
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
          if (!late)
            for (let i = 0; i < 24; i++)
              this.puff(
                t.x,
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
    }
    this.ev.onVolley?.(e, late);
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
    for (const cr of this.crates) this.drawCrate(cr);
    for (const t of this.tanks) this.drawTank(t);
    this.drawShots();
    for (const b of this.blasts) this.drawBlast(b);
    for (const p of this.particles) {
      c.globalAlpha = Math.max(0, Math.min(1, p.life / (p.max * 0.5)));
      c.fillStyle = p.color;
      c.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
    }
    c.globalAlpha = 1;
  }

  drawTank(t: TankSprite) {
    const c = this.ctx;
    const x = Math.round(t.x),
      y = Math.round(t.dy);
    const color = t.alive ? t.look.color || '#ff4f9a' : '#4a4858';
    const flash = t.flash > 0 && Math.floor(t.flash * 20) % 2 === 0;
    const tone = (f: number) => (flash ? '#ffffff' : f ? shade(color, f) : color);
    const dark = '#140c1c';
    // the tank faces the way its gun points (the gun sits on the front of the hull)
    const f = gunSide(t.angle);
    /** a rect dx … dx + w (from the middle, facing right), mirrored when the tank faces left */
    const rect = (dx: number, dy: number, w: number, h: number, fill: string) => {
      c.fillStyle = fill;
      c.fillRect(f > 0 ? x + dx : x - dx - w, y + dy, w, h);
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
      t.bust.draw(c, (x + f * seat) * S, (y - SEAT_Y) * S + bump, this.time);
      c.restore();
    }
    // tracks: outline, belt, wheels (rolling while driving)
    rect(-14, -6, 28, 7, dark);
    rect(-13, -5, 26, 5, '#2a2838');
    c.fillStyle = '#5a5870';
    const roll = t.driving ? Math.floor(this.time * 12) % 3 : 0;
    for (let i = -11 + roll; i < 12; i += 3) c.fillRect(x + i, y - 3, 1, 1);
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
    for (let i = -10; i <= 6; i += 4) c.fillRect(f > 0 ? x + i : x - i - 1, y - HULL_TOP + 4, 1, 1);
    if (!t.alive) return;
    // the gun: the barrel turns on a mount on the front of the hull, pulled back after a shot
    const a = (t.angle * Math.PI) / 180;
    const [px, py] = pivot(x, y, f);
    const len = BARREL - t.recoil;
    c.fillStyle = dark;
    for (let i = 0; i <= len; i++)
      c.fillRect(Math.round(px + Math.cos(a) * i) - 1, Math.round(py - Math.sin(a) * i) - 1, 3, 3);
    c.fillStyle = '#c9bfe8';
    for (let i = 2; i <= len; i++)
      c.fillRect(Math.round(px + Math.cos(a) * i), Math.round(py - Math.sin(a) * i), 1, 1);
    c.fillStyle = dark;
    c.fillRect(px - 3, py - 3, 7, 6);
    c.fillStyle = tone(-0.12);
    c.fillRect(px - 2, py - 2, 5, 4);
    c.fillStyle = tone(0.35);
    c.fillRect(px - 2, py - 2, 5, 1);
    // the health bar above the player's head (and hat)
    const hb = y - SEAT_Y - Math.ceil(t.bust.height / S) - 2;
    const bx = x + f * seat;
    c.fillStyle = dark;
    c.fillRect(bx - 8, hb - 1, 16, 4);
    c.fillStyle = '#3a2a1a';
    c.fillRect(bx - 7, hb, 14, 2);
    const fr = Math.max(0, t.shownHp) / MAX_HP;
    c.fillStyle = fr > 0.5 ? '#6fdc4a' : fr > 0.25 ? '#ffd23f' : '#ff4057';
    c.fillRect(bx - 7, hb, Math.max(0, Math.round(14 * fr)), 2);
    if (t.shownHp > t.hp) {
      c.fillStyle = '#f4f0ff';
      c.fillRect(
        bx - 7 + Math.round(14 * (t.hp / MAX_HP)),
        hb,
        Math.round(14 * ((t.shownHp - t.hp) / MAX_HP)),
        2,
      );
    }
  }

  drawCrate(cr: Crate) {
    const c = this.ctx;
    const x = Math.round(cr.x),
      y = Math.round(cr.dy);
    if (cr.dy < cr.y - 1) {
      // the parachute
      c.fillStyle = '#140c1c';
      c.fillRect(x - 8, y - 22, 17, 5);
      c.fillStyle = '#f4f0ff';
      c.fillRect(x - 7, y - 21, 15, 3);
      c.fillStyle = '#ff4057';
      c.fillRect(x - 3, y - 21, 3, 3);
      c.fillStyle = '#c9bfe8';
      for (let i = 0; i < 7; i++) {
        c.fillRect(x - 6 + Math.round(i * 0.4), y - 17 + i, 1, 1);
        c.fillRect(x + 6 - Math.round(i * 0.4), y - 17 + i, 1, 1);
      }
    }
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
    }
  }

  drawBlast(b: Blast) {
    const c = this.ctx;
    const f = b.age / 0.55;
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
    disk(c, b.x, b.y, r * (1 - f * 0.5));
    c.fillStyle = f < 0.5 ? '#ff9a3c' : '#ff4057';
    ring(c, b.x, b.y, r, 2);
    c.globalAlpha = 1;
  }

  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    for (const t of this.tanks) t.bust.destroy();
  }
}

/** a filled circle from horizontal lines (crisp pixels) */
function disk(c: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  for (let dy = -Math.floor(r); dy <= r; dy++) {
    const w = Math.floor(Math.sqrt(Math.max(0, r * r - dy * dy)));
    c.fillRect(Math.round(cx) - w, Math.round(cy) + dy, w * 2 + 1, 1);
  }
}

/** a ring of thickness th */
function ring(c: CanvasRenderingContext2D, cx: number, cy: number, r: number, th: number) {
  for (let dy = -Math.floor(r); dy <= r; dy++) {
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
