/**
 * The battlefield of Epochenschlacht on the TV: a PixiJS stage at 640×270 art pixels, scaled up
 * pixelated. The sky, the mountains and the hills behind, the two bases with their turrets at the
 * ends, the troops in between (smoothed between the ticks), shots and puffs.
 */
import { Container, Graphics, Sprite, Texture } from '/vendor/pixi.mjs';
import { Stage2D } from '/js/common/stage2d.js';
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
import { rng } from '/shared/rng.js';
import {
  abgr,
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

/** The backdrop: dithered sky, sun (or a dusk moon), clouds, two ridges, hills with trees, the ground. */
export function backdrop(dusk: boolean): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d')!;
  const img = g.createImageData(W, H);
  const px = new Uint32Array(img.data.buffer);
  const put = (x: number, y: number, c: Rgb) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    px[y * W + x] = abgr(c);
  };
  const rnd = rng(dusk ? 9 : 4);
  const top: Rgb = dusk ? [34, 30, 66] : [86, 146, 222];
  const bot: Rgb = dusk ? [248, 160, 104] : [206, 232, 244];
  for (let y = 0; y < H; y++) {
    // a row has two colours, in turns
    const t = Math.min(y / GY, 1) * 10;
    const row = [lerp(top, bot, Math.round(t) / 10), lerp(top, bot, Math.round(t + 0.5) / 10)];
    for (let x = 0; x < W; x++) put(x, y, row[(x + y) % 2]);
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
    const shade = lerp(col, bot, 0.3);
    const disc = (ox: number, oy: number, r: number, ry: number) => {
      for (let x = Math.floor(ox - r - 1); x < ox + r + 2; x++)
        for (let y = Math.floor(oy - ry - 1); y < oy + ry + 2; y++)
          if (((x - ox) / (r + 0.4)) ** 2 + ((y - oy) / (ry + 0.4)) ** 2 <= 1)
            put(x, y, y > cy + 3 ? shade : col);
    };
    for (let i = 0; i < 5; i++)
      disc(
        cx + Math.floor((i * w) / 5),
        cy - (i % 2) * 4,
        Math.floor(w / 6) + (i % 3) * 2,
        Math.floor(w / 9) + 3,
      );
    for (let x = cx - 6; x < cx + w + 6; x++)
      for (let y = cy + 2; y < cy + 6; y++) put(x, y, y > cy + 3 ? shade : col);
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
  const [hill, crest] = [tint(PALETTE.e2), tint(PALETTE.e)];
  for (let x = 0; x < W; x++) {
    const h = hillY(x);
    for (let y = h; y < GY; y++) put(x, y, hill);
    put(x, h, crest);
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
  /** size of its picture */
  w: number;
  h: number;
  /** 1 walks right, -1 left */
  dir: 1 | -1;
  x: number;
  target: number;
  row: UnitRow;
  /** it stands behind so many troops on the same spot */
  pile: number;
  /** its place in the drawing order of its team, higher in front */
  front: number;
  /** the last tick it was in */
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

interface Quad {
  sprite: Sprite;
  x: number;
  y: number;
  w: number;
  h: number;
  color: number;
  alpha: number;
  angle: number;
}

/**
 * Rectangles that are new in every frame (health bars, shots, puffs): one white pixel each,
 * stretched and tinted, from a pool that only grows. They go into the same draw call as the troops,
 * and no geometry is built for them. `begin()`, `rect()` …, `end()`: true if anything looks different.
 */
class Quads extends Container {
  quads: Quad[] = [];
  used = 0;
  shown = 0;
  changed = false;

  begin() {
    this.used = 0;
    this.changed = false;
  }

  /** `angle`: turned around (x, y) */
  rect(x: number, y: number, w: number, h: number, color: number, alpha = 1, angle = 0) {
    let q = this.quads[this.used++];
    if (!q) {
      const sprite = new Sprite(Texture.WHITE);
      q = { sprite, x: 0, y: 0, w: 1, h: 1, color: 0xffffff, alpha: 1, angle: 0 };
      this.quads.push(q);
      this.addChild(sprite);
      this.changed = true;
    }
    const s = q.sprite;
    if (q.x !== x || q.y !== y) {
      s.position.set((q.x = x), (q.y = y));
      this.changed = true;
    }
    if (q.w !== w || q.h !== h) {
      s.scale.set((q.w = w), (q.h = h));
      this.changed = true;
    }
    if (q.angle !== angle) {
      s.rotation = q.angle = angle;
      this.changed = true;
    }
    if (q.color !== color) {
      s.tint = q.color = color;
      this.changed = true;
    }
    if (q.alpha !== alpha) {
      s.alpha = q.alpha = alpha;
      this.changed = true;
    }
  }

  /** a straight line, `th` thick */
  line(x0: number, y0: number, x1: number, y1: number, th: number, color: number) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    if (!len) return;
    const k = th / 2 / len;
    this.rect(x0 + dy * k, y0 - dx * k, len, th, color, 1, Math.atan2(dy, dx));
  }

  end(): boolean {
    // the rest of the last frame has no size: hiding it would make Pixi sort out its batches again
    for (let i = this.used; i < this.shown; i++) {
      const q = this.quads[i];
      q.sprite.scale.set((q.w = 0), (q.h = 0));
      this.changed = true;
    }
    this.shown = this.used;
    return this.changed;
  }
}

export class EpochenStage extends Stage2D {
  bg = new Sprite();
  bases = [new Sprite(), new Sprite()];
  turrets: Sprite[][] = [[], []];
  pips = new Graphics();
  /** the troops of each team; the health bars lie over the red ones and under the blue ones */
  troops = [new Container(), new Container()];
  bars = new Quads();
  fx = new Quads();
  units = new Map<number, ShownUnit>();
  /** the troops of each team from back to front */
  order: ShownUnit[][] = [[], []];
  tex = new Map<string, Texture>();
  flights: Flight[] = [];
  puffs: Puff[] = [];
  colors: string[];
  baseKey = ['', ''];
  teamsKey = '';
  dusk: boolean | null = null;
  shake = [0, 0];
  hp: [number, number] | null = null;
  time = 0;
  tickN = 0;
  pending: (() => void)[] = [];
  ok = false;
  /** something other than the troops changed since the last frame */
  dirty = true;
  /** runs before every frame (the ticks that are due) */
  before: (() => void) | null = null;

  constructor(parent: HTMLElement, colors: string[]) {
    super(parent, { width: W, height: H, cls: 'ep-canvas' });
    this.colors = colors;
  }

  override start() {
    this.ok = true;
    this.app.stage.addChild(this.bg, ...this.bases);
    for (const team of [0, 1])
      for (let i = 0; i < 4; i++) {
        const s = new Sprite();
        s.visible = false;
        this.turrets[team].push(s);
        this.app.stage.addChild(s);
      }
    this.app.stage.addChild(this.pips, this.troops[1], this.bars, this.troops[0], this.fx);
    for (const f of this.pending.splice(0)) f();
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

  once(key: string, d: () => Pix, color: string, mirror: boolean): Texture {
    return this.texture(key, () => canvas(d(), color, mirror));
  }

  /** The bases, their turrets and the time of day follow the teams. */
  setTeams(teams: TeamInfo[]) {
    this.whenReady(() => {
      // it comes twice a second with the gold: mostly nothing to see here
      const look = JSON.stringify(
        teams.map((t) => [t.age, t.commanders.map((c) => [c.slot, c.turret])]),
      );
      if (look === this.teamsKey) return;
      this.teamsKey = look;
      this.dirty = true;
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
          const { age } = c.turret;
          s.visible = true;
          s.texture = this.once(`tur:${team}:${age}`, () => turretPix(age), color, mirror);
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
    const now = ++this.tickN;
    // ranged troops stack on one spot: the pile fans out backwards and up a little
    const spots = new Map<number, number>();
    for (const row of t.u) {
      const [id, team, kind, age, x10] = row;
      let u = this.units.get(id);
      const x = x10 / 10;
      if (!u) {
        const texture = this.once(
          `u:${team}:${age}:${kind}`,
          () => unitPix(age, kind),
          this.colors[team],
          team === 1,
        );
        const sprite = new Sprite(texture);
        sprite.anchor.set(0.5, 1);
        const { width: w, height: h } = texture;
        const dir = team === 0 ? 1 : -1;
        u = { sprite, w, h, dir, x, target: x, row, pile: 0, front: 0, seen: now };
        this.troops[team].addChild(sprite);
        const line = this.order[team];
        sprite.zIndex = (line.at(-1)?.sprite.zIndex ?? 0) + 1;
        line.push(u);
        this.units.set(id, u);
      }
      u.target = x;
      u.row = row;
      u.seen = now;
      const spot = Math.round(x) * 2 + team;
      u.pile = spots.get(spot) ?? 0;
      spots.set(spot, u.pile + 1);
    }
    for (const [id, u] of this.units)
      if (u.seen !== now) {
        this.burst(u.x, GY - u.h / 2, u.dir === 1 ? 0xc8d0ff : 0xffd0c0, 8);
        u.sprite.destroy();
        this.units.delete(id);
        const line = this.order[u.row[1]];
        line.splice(line.indexOf(u), 1);
        this.dirty = true;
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

  /** Troops change places in the drawing order now and then: whoever is further ahead lies on top. */
  sortTroops(): boolean {
    let any = false;
    for (const line of this.order) {
      let moved = false;
      // nearly always in order already
      for (let i = 1; i < line.length; i++) {
        const u = line[i];
        let j = i;
        for (; j > 0 && line[j - 1].front > u.front; j--) line[j] = line[j - 1];
        if (j === i) continue;
        line[j] = u;
        moved = true;
      }
      if (!moved) continue;
      any = true;
      line.forEach((u, i) => (u.sprite.zIndex = i));
    }
    return any;
  }

  override frame(dt: number) {
    this.before?.();
    this.time += dt;
    let changed = this.dirty;
    this.dirty = false;
    const k = Math.min(1, dt * 10);
    const { bars, fx } = this;
    bars.begin();
    for (const [id, u] of this.units) {
      u.x += (u.target - u.x) * k;
      const { sprite: s, dir, pile: n } = u;
      const flags = u.row[6];
      const fighting = (flags & U_FIGHT) !== 0;
      const bob = fighting ? 0 : Math.abs(Math.sin(this.time * 9 + id)) * 1.5;
      const lunge = fighting ? Math.max(0, Math.sin(this.time * 7 + id)) * 2 * dir : 0;
      // the n-th troop on a spot: 3 px further back per troop in rows of four, a row 3 px higher
      const ox = -dir * (n % 4) * 3;
      const oy = Math.min(3, Math.floor(n / 4)) * 3;
      const x = Math.round(u.x + ox + lunge);
      const y = Math.round(GY + 2 - bob - oy);
      if (s.x !== x || s.y !== y) {
        s.position.set(x, y);
        changed = true;
      }
      u.front = Math.round(u.x * dir) - n;
      const tint = flags & U_HURT ? 0xff9090 : 0xffffff;
      if (s.tint !== tint) {
        s.tint = tint;
        changed = true;
      }
      const hp = u.row[5];
      if (hp < 100) {
        const w = Math.max(8, Math.round(u.w * 0.5));
        const x0 = Math.round(u.x + ox - w / 2);
        const y0 = Math.round(GY - u.h - 3 - oy);
        bars.rect(x0, y0, w, 2, 0x1a1626);
        bars.rect(x0, y0, Math.max(1, Math.round((w * hp) / 100)), 2, 0x6fdc4a);
      }
    }
    if (bars.end()) changed = true;
    if (this.sortTroops()) changed = true;
    for (const team of [0, 1]) {
      this.shake[team] = Math.max(0, this.shake[team] - dt);
      const off = this.shake[team] > 0 ? Math.round((Math.random() - 0.5) * 3) : 0;
      const x = (team === 0 ? 0 : W - BASE_W) + off;
      if (this.bases[team].x === x) continue;
      this.bases[team].x = x;
      changed = true;
    }
    fx.begin();
    this.moveFlights(dt);
    this.movePuffs(dt);
    return fx.end() || changed;
  }

  /** The shots in the air; one that arrives bursts. */
  moveFlights(dt: number) {
    let left = 0;
    for (const f of this.flights) {
      f.t += dt;
      const p = Math.min(1, f.t / f.dur);
      const x = f.x0 + (f.x1 - f.x0) * p;
      const y = f.y0 + (f.y1 - f.y0) * p - Math.sin(p * Math.PI) * f.arc;
      if (f.beam) {
        const q = Math.max(0, p - 0.25);
        const bx = f.x0 + (f.x1 - f.x0) * q;
        const by = f.y0 + (f.y1 - f.y0) * q - Math.sin(q * Math.PI) * f.arc;
        this.fx.line(bx, by, x, y, f.size, f.color);
      } else this.fx.rect(Math.round(x) - 1, Math.round(y) - 1, f.size, f.size, f.color);
      if (p >= 1)
        this.burst(f.x1, f.y1, f.color === 0x2a2c3e ? 0xffa030 : f.color, f.size >= 3 ? 6 : 2, 0.3);
      else this.flights[left++] = f;
    }
    this.flights.length = left;
  }

  movePuffs(dt: number) {
    let left = 0;
    for (const q of this.puffs) {
      q.t += dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.vy += 120 * dt;
      if (q.t >= q.life) continue;
      this.fx.rect(Math.round(q.x), Math.round(q.y), q.size, q.size, q.color, 1 - q.t / q.life);
      this.puffs[left++] = q;
    }
    this.puffs.length = left;
  }

  override destroy() {
    this.owned.push(...this.tex.values());
    super.destroy();
  }
}

export { BASE_H };
