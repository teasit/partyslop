/**
 * The battlefield of Epochenschlacht on the TV: a PixiJS stage at 640×270 art pixels, scaled up
 * pixelated. The sky, the mountains and the hills behind, the two bases with their turrets at the
 * ends, the troops in between (smoothed between the ticks), shots and puffs.
 */
import { Application, Container, Graphics, Sprite, Texture, TextureSource } from 'pixi.js';
import {
  BASE_FRONT,
  LANE_W,
  SHOT_TURRET,
  U_FIGHT,
  U_HURT,
  type EpochenTick,
  type TeamInfo,
  type UnitRow,
} from '/shared/games/epochen.js';
import {
  basePix,
  canvas,
  turretPix,
  unitPix,
  BASE_H,
  BASE_W,
  PALETTE,
  SLOT_X,
  SLOT_Y,
  type Pix,
  type Rgb,
} from './sprites.js';

export const W = LANE_W;
export const H = 270;
/** the ground line */
export const GY = 246;
/** the sky above the art of the drafts (which had the ground at 186) */
const UP = GY - 186;
const BASE_Y = GY - 162;

const lerp = (a: Rgb, b: Rgb, t: number): Rgb => [
  Math.round(a[0] + (b[0] - a[0]) * t),
  Math.round(a[1] + (b[1] - a[1]) * t),
  Math.round(a[2] + (b[2] - a[2]) * t),
];

/** a small seeded random: the same hills every time */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The backdrop: dithered sky, sun (or a dusk moon), clouds, two ridges, hills with trees, the ground. */
export function backdrop(dusk: boolean): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d')!;
  const img = g.createImageData(W, H);
  const d = img.data;
  const put = (x: number, y: number, c: Rgb) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = (y * W + x) * 4;
    d[i] = c[0];
    d[i + 1] = c[1];
    d[i + 2] = c[2];
    d[i + 3] = 255;
  };
  const rnd = seeded(dusk ? 9 : 4);
  const top: Rgb = dusk ? [34, 30, 66] : [86, 146, 222];
  const bot: Rgb = dusk ? [248, 160, 104] : [206, 232, 244];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const t = Math.min(y / GY, 1);
      put(x, y, lerp(top, bot, Math.round(t * 10 + ((x + y) % 2) * 0.5) / 10));
    }
  const [sx, sy] = dusk ? [480, 60 + UP] : [150, 40 + UP / 2];
  for (let x = sx - 14; x <= sx + 14; x++)
    for (let y = sy - 14; y <= sy + 14; y++) {
      const q = (x - sx) ** 2 + (y - sy) ** 2;
      if (q < 150) put(x, y, dusk ? [255, 196, 120] : [255, 246, 200]);
      else if (q < 210 && (x + y) % 2) put(x, y, dusk ? [255, 176, 110] : [236, 246, 250]);
    }
  // clouds
  for (let [cx, cy, w] of [
    [90, 30, 40],
    [300, 52, 56],
    [520, 24, 36],
    [410, 70, 30],
  ]) {
    cy += UP / 2;
    const col: Rgb = dusk ? [226, 170, 160] : PALETTE.x;
    const disc = (ox: number, oy: number, r: number, ry: number) => {
      for (let x = Math.floor(ox - r - 1); x < ox + r + 2; x++)
        for (let y = Math.floor(oy - ry - 1); y < oy + ry + 2; y++)
          if (((x - ox) / (r + 0.4)) ** 2 + ((y - oy) / (ry + 0.4)) ** 2 <= 1)
            put(x, y, y > cy + 3 ? lerp(col, bot, 0.3) : col);
    };
    for (let i = 0; i < 5; i++)
      disc(
        cx + Math.floor((i * w) / 5),
        cy - (i % 2) * 4,
        Math.floor(w / 6) + (i % 3) * 2,
        Math.floor(w / 9) + 3,
      );
    for (let x = cx - 6; x < cx + w + 6; x++)
      for (let y = cy + 2; y < cy + 6; y++) put(x, y, y > cy + 3 ? lerp(col, bot, 0.3) : col);
  }
  // two ridges
  const ridge = (
    baseY: number,
    amp: number,
    freq: number,
    col: Rgb,
    snow: Rgb | null,
    off: number,
  ) => {
    for (let x = 0; x < W; x++) {
      const h =
        baseY -
        amp * (0.6 * Math.sin(x / freq + off) + 0.4 * Math.sin(x / (freq * 0.37) + off * 2)) -
        amp;
      for (let y = Math.floor(h); y < GY; y++) put(x, y, col);
      if (snow && h < baseY - amp * 1.2)
        for (let y = Math.floor(h); y < h + 3; y++) put(x, y, snow);
    }
  };
  if (dusk) {
    ridge(150 + UP, 26, 34, [92, 72, 112], null, 1);
    ridge(166 + UP, 16, 22, [66, 58, 96], null, 3);
  } else {
    ridge(150 + UP, 26, 34, [150, 176, 206], [236, 244, 250], 1);
    ridge(166 + UP, 16, 22, [112, 150, 160], null, 3);
  }
  // hills with pines and round trees
  const tint = (c: Rgb): Rgb => (dusk ? lerp(c, [60, 40, 90], 0.35) : c);
  const hillY = (x: number) =>
    Math.floor(GY - 14 - 6 * Math.sin(x / 41) - 4 * Math.sin(x / 13 + 2));
  for (let x = 0; x < W; x++) {
    const h = hillY(x);
    for (let y = h; y < GY; y++) put(x, y, tint(PALETTE.e2));
    put(x, h, tint(PALETTE.e));
  }
  for (let i = 0; i < 46; i++) {
    const x = Math.floor(rnd() * W);
    const h = hillY(x);
    if (rnd() < 0.5) {
      for (let j = 0; j < 14; j++)
        for (let k = 0; k < 1 + 2 * Math.floor(j / 3); k++)
          put(x - Math.floor(j / 3) + k, h - 16 + j, tint(j % 4 === 3 ? PALETTE.e3 : PALETTE.e2));
      for (let y = h - 2; y < h + 1; y++) put(x, y, tint(PALETTE.w3));
    } else {
      for (let px = x - 7; px <= x + 7; px++)
        for (let py = h - 15; py <= h - 3; py++) {
          const u = (px - x) / 6.4,
            v = (py - (h - 9)) / 5.4;
          if (u * u + v * v <= 1)
            put(px, py, tint(u + v < -0.75 ? PALETTE.e1 : u + v > 0.55 ? PALETTE.e2 : PALETTE.e));
        }
      for (let y = h - 4; y < h + 1; y++)
        for (let k = 0; k < 2; k++) put(x + k, y, tint(PALETTE.w3));
    }
  }
  // the ground
  for (let y = GY; y < H; y++)
    for (let x = 0; x < W; x++)
      put(x, y, y < GY + 3 ? PALETTE.e : y === GY + 3 ? PALETTE.e2 : PALETTE.b);
  for (let x = 0; x < W; x += 3)
    if (rnd() < 0.5) {
      put(x, GY - 1, PALETTE.e);
      put(x + 1, GY - 2, PALETTE.e1);
    }
  const dirt = [PALETTE.b2, PALETTE.b1, PALETTE.b2, PALETTE.w3];
  for (let i = 0; i < 320; i++)
    put(
      Math.floor(rnd() * W),
      GY + 5 + Math.floor(rnd() * (H - GY - 5)),
      dirt[Math.floor(rnd() * 4)],
    );
  g.putImageData(img, 0, 0);
  return cv;
}

/** where a shot of an age flies, what it looks like: colour, size, a beam (drawn as a line) */
const SHOT_LOOK: { color: number; size: number; beam: boolean; arc: number }[][] = [
  // melee, ranged, special, turret – per age
  [
    { color: 0xffffff, size: 2, beam: false, arc: 0 },
    { color: 0xaaacb8, size: 2, beam: false, arc: 14 },
    { color: 0xffffff, size: 3, beam: false, arc: 0 },
    { color: 0x8a8c9a, size: 3, beam: false, arc: 22 },
  ],
  [
    { color: 0xffffff, size: 2, beam: false, arc: 0 },
    { color: 0xc8a070, size: 1, beam: true, arc: 10 },
    { color: 0xffffff, size: 3, beam: false, arc: 0 },
    { color: 0xc8a070, size: 2, beam: true, arc: 6 },
  ],
  [
    { color: 0xffffff, size: 2, beam: false, arc: 0 },
    { color: 0xfff0c0, size: 1, beam: false, arc: 0 },
    { color: 0x2a2c3e, size: 3, beam: false, arc: 18 },
    { color: 0x2a2c3e, size: 3, beam: false, arc: 14 },
  ],
  [
    { color: 0xffffff, size: 2, beam: false, arc: 0 },
    { color: 0xffd060, size: 1, beam: true, arc: 0 },
    { color: 0xffa030, size: 3, beam: false, arc: 4 },
    { color: 0xffd060, size: 1, beam: true, arc: 0 },
  ],
  [
    { color: 0x54e2f0, size: 2, beam: false, arc: 0 },
    { color: 0x54e2f0, size: 1, beam: true, arc: 0 },
    { color: 0xc4fcff, size: 2, beam: true, arc: 0 },
    { color: 0x9660dc, size: 2, beam: true, arc: 0 },
  ],
];

interface ShownUnit {
  sprite: Sprite;
  bar: Graphics;
  x: number;
  target: number;
  row: UnitRow;
  seen: number;
}

interface Flight {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  t: number;
  dur: number;
  color: number;
  size: number;
  beam: boolean;
  arc: number;
}

interface Puff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  t: number;
  life: number;
  color: number;
  size: number;
}

export class EpochenStage {
  app = new Application();
  ready: Promise<void>;
  destroyed = false;
  bg = new Sprite();
  bases = [new Sprite(), new Sprite()];
  turrets: Sprite[][] = [[], []];
  pips = new Graphics();
  unitLayer = new Container();
  fx = new Graphics();
  units = new Map<number, ShownUnit>();
  tex = new Map<string, Texture>();
  owned: Texture[] = [];
  flights: Flight[] = [];
  puffs: Puff[] = [];
  colors: string[];
  baseKey = ['', ''];
  dusk: boolean | null = null;
  shake = [0, 0];
  hp: [number, number] | null = null;
  time = 0;
  pending: (() => void)[] = [];
  ok = false;

  constructor(parent: HTMLElement, colors: string[]) {
    this.colors = colors;
    TextureSource.defaultOptions.scaleMode = 'nearest';
    this.ready = this.app
      .init({
        width: W,
        height: H,
        background: 0x0b0420,
        antialias: false,
        resolution: 1,
        roundPixels: true,
        preference: 'webgl',
      })
      .then(() => {
        if (this.destroyed) return;
        this.ok = true;
        const cv = this.app.canvas;
        cv.classList.add('ep-canvas');
        parent.append(cv);
        this.app.stage.addChild(this.bg, ...this.bases);
        for (const team of [0, 1])
          for (let i = 0; i < 4; i++) {
            const s = new Sprite();
            s.visible = false;
            this.turrets[team].push(s);
            this.app.stage.addChild(s);
          }
        this.app.stage.addChild(this.pips, this.unitLayer, this.fx);
        this.unitLayer.sortableChildren = true;
        this.app.ticker.add((tk) => this.frame(tk.deltaMS / 1000));
        for (const f of this.pending.splice(0)) f();
      });
  }

  /** runs now when the stage is ready, else once it is */
  whenReady(f: () => void) {
    if (this.ok) f();
    else if (this.destroyed) return;
    else this.pending.push(f);
  }

  texture(key: string, make: () => HTMLCanvasElement): Texture {
    let t = this.tex.get(key);
    if (!t) {
      t = Texture.from(make());
      this.tex.set(key, t);
    }
    return t;
  }

  once(key: string, d: Pix, color: string, mirror: boolean): Texture {
    return this.texture(key, () => canvas(d, color, mirror));
  }

  /** The bases, their turrets and the time of day follow the teams. */
  setTeams(teams: TeamInfo[]) {
    this.whenReady(() => {
      const top = Math.max(...teams.map((t) => t.age));
      const dusk = top >= 3;
      if (dusk !== this.dusk) {
        this.dusk = dusk;
        const t = Texture.from(backdrop(dusk));
        this.owned.push(t);
        this.bg.texture = t;
      }
      teams.forEach((tm, team) => {
        const color = this.colors[team];
        const mirror = team === 1;
        const free = [0, 1, 2, 3].map((slot) => {
          const c = tm.commanders.find((x) => x.slot === slot);
          return !!c && !c.turret;
        });
        const key = `${tm.age}:${free.join(',')}`;
        if (key !== this.baseKey[team]) {
          this.baseKey[team] = key;
          const t = Texture.from(canvas(basePix(tm.age, free), color, mirror));
          this.owned.push(t);
          const b = this.bases[team];
          b.texture = t;
          b.x = team === 0 ? 0 : W - BASE_W;
          b.y = BASE_Y;
        }
        for (let slot = 0; slot < 4; slot++) {
          const s = this.turrets[team][slot];
          const c = tm.commanders.find((x) => x.slot === slot);
          if (!c?.turret) {
            s.visible = false;
            continue;
          }
          s.visible = true;
          s.texture = this.once(
            `tur:${team}:${c.turret.age}`,
            turretPix(c.turret.age),
            color,
            mirror,
          );
          const lx = SLOT_X - 2;
          s.x = team === 0 ? lx : W - BASE_W + (BASE_W - lx - 34);
          s.y = BASE_Y + SLOT_Y[slot] - 27;
        }
      });
      // the turret levels: small gold pips under each turret
      const g = this.pips;
      g.clear();
      teams.forEach((tm, team) => {
        for (const c of tm.commanders) {
          if (!c.turret) continue;
          const s = this.turrets[team][c.slot];
          for (let l = 0; l <= c.turret.level; l++)
            g.rect(
              s.x + (team === 0 ? 4 : 26) + (team === 0 ? l * 3 : -l * 3),
              s.y + 27,
              2,
              2,
            ).fill(0xffe080);
        }
      });
    });
  }

  /** the y of a team's turret slot muzzle (for shots), by slot index */
  turretMuzzle(team: number, slot: number): [number, number] {
    const s = this.turrets[team][slot];
    return [team === 0 ? s.x + 32 : s.x + 2, s.y + 12];
  }

  push(t: EpochenTick) {
    this.whenReady(() => this.apply(t));
  }

  apply(t: EpochenTick) {
    const now = this.time;
    for (const row of t.u) {
      const [id, team, kind, age, x10] = row;
      let u = this.units.get(id);
      const x = x10 / 10;
      if (!u) {
        const sprite = new Sprite(
          this.once(`u:${team}:${age}:${kind}`, unitPix(age, kind), this.colors[team], team === 1),
        );
        sprite.anchor.set(0.5, 1);
        const bar = new Graphics();
        u = { sprite, bar, x, target: x, row, seen: now };
        this.unitLayer.addChild(sprite, bar);
        this.units.set(id, u);
      }
      u.target = x;
      u.row = row;
      u.seen = now;
    }
    for (const [id, u] of this.units)
      if (u.seen !== now) {
        this.burst(u.x, GY - u.sprite.height / 2, u.row[1] === 0 ? 0xc8d0ff : 0xffd0c0, 8);
        u.sprite.destroy();
        u.bar.destroy();
        this.units.delete(id);
      }
    // shots
    for (const [team, from, to, what, age] of t.s) {
      const look = SHOT_LOOK[age]?.[what] ?? SHOT_LOOK[0][0];
      let y0 = GY - 14;
      let x0 = from;
      if (what === SHOT_TURRET) {
        const slots = this.turrets[team].map((s, i) => (s.visible ? i : -1)).filter((i) => i >= 0);
        const slot = slots.length ? slots[Math.floor(Math.random() * slots.length)] : 0;
        [x0, y0] = this.turretMuzzle(team, slot);
      }
      const atBase = to === BASE_FRONT[1 - team];
      const y1 = atBase ? GY - 30 - Math.random() * 60 : GY - 12;
      if (what === 0 && !atBase) {
        // a swing: a spark where it hits
        this.burst(to, y1, look.color, 3, 0.25);
        continue;
      }
      const dist = Math.abs(to - x0);
      this.flights.push({
        x0,
        y0,
        x1: to + (Math.random() - 0.5) * 4,
        y1,
        t: 0,
        dur: look.beam && look.arc === 0 ? 0.12 : Math.max(0.15, dist / 260),
        ...look,
      });
    }
    // the bases shake when hit
    if (this.hp) for (const team of [0, 1]) if (t.b[team] < this.hp[team]) this.shake[team] = 0.2;
    this.hp = [t.b[0], t.b[1]];
  }

  burst(x: number, y: number, color: number, n: number, life = 0.5) {
    for (let i = 0; i < n; i++)
      this.puffs.push({
        x,
        y,
        vx: (Math.random() - 0.5) * 60,
        vy: -Math.random() * 50,
        t: 0,
        life: life * (0.6 + Math.random() * 0.6),
        color,
        size: 1 + Math.floor(Math.random() * 2),
      });
  }

  /** a big puff at a base (an age-up) */
  flash(team: number) {
    this.whenReady(() => {
      const x = team === 0 ? BASE_W / 2 : W - BASE_W / 2;
      for (let k = 0; k < 4; k++)
        this.burst(
          x + (Math.random() - 0.5) * 80,
          GY - 40 - Math.random() * 100,
          0xffe080,
          10,
          1.2,
        );
    });
  }

  /** where a lane point is on the canvas, as a share of its size (for DOM labels) */
  rel(x: number, y: number): [number, number] {
    return [x / W, y / H];
  }

  frame(dt: number) {
    this.time += dt;
    const k = Math.min(1, dt * 10);
    // ranged troops stack on one spot: the pile fans out backwards and up a little
    const pile = new Map<ShownUnit, number>();
    const spots = new Map<string, number>();
    for (const u of [...this.units.values()].sort((a, b) => a.row[0] - b.row[0])) {
      const spot = `${u.row[1]}:${Math.round(u.target)}`;
      const n = spots.get(spot) ?? 0;
      spots.set(spot, n + 1);
      pile.set(u, n);
    }
    for (const [id, u] of this.units) {
      u.x += (u.target - u.x) * k;
      const flags = u.row[6];
      const fighting = (flags & U_FIGHT) !== 0;
      const dir = u.row[1] === 0 ? 1 : -1;
      const bob = fighting ? 0 : Math.abs(Math.sin(this.time * 9 + id)) * 1.5;
      const lunge = fighting ? Math.max(0, Math.sin(this.time * 7 + id)) * 2 * dir : 0;
      // the n-th troop on a spot: 3 px further back per troop in rows of four, a row 3 px higher
      const n = pile.get(u) ?? 0;
      const ox = -dir * (n % 4) * 3;
      const oy = Math.min(3, Math.floor(n / 4)) * 3;
      u.sprite.x = Math.round(u.x + ox + lunge);
      u.sprite.y = Math.round(GY + 2 - bob - oy);
      u.sprite.zIndex = Math.round(u.x * (u.row[1] === 0 ? 1 : -1)) - n;
      u.sprite.tint = flags & U_HURT ? 0xff9090 : 0xffffff;
      const hp = u.row[5];
      const g = u.bar;
      g.clear();
      if (hp < 100) {
        const w = Math.max(8, Math.round(u.sprite.width * 0.5));
        const x0 = Math.round(u.x + ox - w / 2);
        const y0 = Math.round(GY - u.sprite.height - 3 - oy);
        g.rect(x0, y0, w, 2).fill(0x1a1626);
        g.rect(x0, y0, Math.max(1, Math.round((w * hp) / 100)), 2).fill(
          u.row[1] === 0 ? 0x6fdc4a : 0x6fdc4a,
        );
      }
    }
    for (const team of [0, 1]) {
      const b = this.bases[team];
      this.shake[team] = Math.max(0, this.shake[team] - dt);
      const off = this.shake[team] > 0 ? Math.round((Math.random() - 0.5) * 3) : 0;
      b.x = (team === 0 ? 0 : W - BASE_W) + off;
    }
    // shots and puffs
    const g = this.fx;
    g.clear();
    this.flights = this.flights.filter((f) => {
      f.t += dt;
      const p = Math.min(1, f.t / f.dur);
      const x = f.x0 + (f.x1 - f.x0) * p;
      const y = f.y0 + (f.y1 - f.y0) * p - Math.sin(p * Math.PI) * f.arc;
      if (f.beam) {
        const q = Math.max(0, p - 0.25);
        const bx = f.x0 + (f.x1 - f.x0) * q;
        const by = f.y0 + (f.y1 - f.y0) * q - Math.sin(q * Math.PI) * f.arc;
        g.moveTo(bx, by).lineTo(x, y).stroke({ width: f.size, color: f.color });
      } else g.rect(Math.round(x) - 1, Math.round(y) - 1, f.size, f.size).fill(f.color);
      if (p >= 1) {
        this.burst(f.x1, f.y1, f.color === 0x2a2c3e ? 0xffa030 : f.color, f.size >= 3 ? 6 : 2, 0.3);
        return false;
      }
      return true;
    });
    this.puffs = this.puffs.filter((q) => {
      q.t += dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.vy += 120 * dt;
      if (q.t >= q.life) return false;
      g.rect(Math.round(q.x), Math.round(q.y), q.size, q.size).fill({
        color: q.color,
        alpha: 1 - q.t / q.life,
      });
      return true;
    });
  }

  destroy() {
    this.destroyed = true;
    for (const t of this.tex.values()) t.destroy(true);
    for (const t of this.owned) t.destroy(true);
    try {
      this.app.destroy(true, { children: true });
    } catch {
      // not initialised yet
    }
  }
}

export { BASE_H };
