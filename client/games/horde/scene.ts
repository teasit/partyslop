/**
 * The arena of Hordenalarm (PixiJS). The map is bigger than the screen: on the TV the camera looks
 * at the middle of all players and zooms out when they spread (never further than the whole map),
 * gliding along and stopping at the edges of the map. On a phone it stays on the own player
 * (./phoneview.ts).
 *
 * Seen from a slanted top-down view: blocks have a top face and a front face, and everything that
 * stands (blocks, players, zombies, pickups) is sorted by where it touches the floor, so a zombie
 * behind a wall is hidden by it.
 *
 * Sizes: one world unit is one logical avatar pixel (the players' own avatars are drawn 1:1 at zoom
 * 1), a tile is T = 32 of them, and the stage draws 2 screen pixels per unit at zoom 1. The TV gets
 * every tick (30 a second); players, zombies and bullets are drawn one tick behind, interpolated.
 *
 * The guns are loud on purpose: glowing tracers with a fading trail, muzzle flashes, recoil, shell
 * casings bouncing on the floor, sparks where a bullet ends, a smoking grenade and a shock wave.
 */
import { Container, Graphics, Rectangle, Sprite, Texture } from '/vendor/pixi.mjs';
import { HeadEmotes } from '/js/common/head-emotes.js';
import { Stage2D } from '/js/common/stage2d.js';
import type { BaseApi } from '/js/common/api.js';
import { AvatarSprite } from '/js/common/pixel.js';
import { viewFor } from '/shared/avatar/rig.js';
import type { View } from '/shared/items.js';
import type { Emote } from '/shared/protocol.js';
import { takeArena, type Arena } from './furnished.js';
import {
  decodeTiles,
  unpackAngle,
  CRATE,
  GATE,
  LIQUID,
  P_ALIVE,
  P_DOWN,
  P_HURT,
  P_MOVING,
  PICKUPS,
  THING,
  TICK_MS,
  WALL,
  WEAPONS,
  ZOMBIE,
  ZOMBIES,
  Z_BITE,
  Z_CHARGE,
  Z_HURT,
  Z_MOVING,
  Z_WINDUP,
  type HallId,
  type HordeFx,
  type HordeTick,
  type MapId,
  type PickupKind,
  type WeaponId,
  type ZombieKind,
} from '/shared/games/horde.js';
import {
  crateCanvas,
  floorCanvas,
  gateCanvas,
  gunCanvas,
  pickupCanvas,
  wallCanvas,
  zombieSheet,
  T,
  THEMES,
  TRACER,
  WALL_UP,
  ZFRAMES,
  ZLOOK,
} from './sprites.js';

/** screen pixels per world unit at zoom 1 */
export const SCALE = 2;
/** the canvas on the TV (16:9) */
export const VIEW_W = 1792;
export const VIEW_H = 1008;
/** room the camera keeps around the players (world units) */
const MARGIN_X = 6 * T;
const MARGIN_Y = 4 * T;
/** how fast the camera follows (per second) */
const CAM_FOLLOW = 3.5;
const CAM_ZOOM = 2;

export interface Look {
  pid: string;
  color: string;
  /** the avatar (2 canvas pixels per unit): walks and turns with the hero, repaints when its pictures load */
  sprite: AvatarSprite;
}

/** How `pid` looks in the arena. */
export function lookOf(api: Pick<BaseApi, 'player'>, pid: string): Look {
  const p = api.player(pid);
  return { pid, color: p.color || '#ff4f9a', sprite: new AvatarSprite(p) };
}

export interface Hero {
  look: Look;
  tex: Texture;
  /** the view shown (kept near borders so the sprite doesn't flicker) */
  view: { view: View; mirror: boolean };
  sprite: Sprite;
  gun: Sprite;
  guns: Map<WeaponId, Texture>;
  prev: [number, number];
  cur: [number, number];
  aim: number;
  flags: number;
  hp: number;
  maxHp: number;
  weapon: WeaponId;
  revive: number;
  flashUntil: number;
  flashW: WeaponId;
  /** recoil (1 = just fired), pushes the gun back */
  kick: number;
}

interface ZombieSprite {
  id: number;
  kind: ZombieKind;
  sprite: Sprite;
  prev: [number, number];
  cur: [number, number];
  flags: number;
  hp: number;
  face: number;
  /** when it came out of a hole (the clock); it grows out of it */
  risen: number;
}

interface Bullet {
  prev: [number, number];
  cur: [number, number];
  a: number;
  w: WeaponId;
  seen: boolean;
  /** the last drawn positions (world units), newest last */
  trail: [number, number][];
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  color: number;
  size: number;
  /** falls (shell casings) until it lies on `floor` */
  g?: number;
  floor?: number;
  /** grows (smoke) */
  grow?: number;
  /** drawn glowing (additive) */
  glow?: boolean;
  /** drawn as a short line along its flight (sparks) */
  streak?: boolean;
}

interface Decal {
  x: number;
  y: number;
  r: number;
  color: number;
  life: number;
}

interface Ring {
  x: number;
  y: number;
  r: number;
  life: number;
  max: number;
}

/** so long a zombie needs to climb out of a hole (s) */
const RISE = 0.45;

/** trail length (drawn positions) per weapon */
const TRAIL: Record<WeaponId, number> = { pistol: 4, smg: 3, shotgun: 3, rifle: 9, launcher: 0 };
/** muzzle flash size per weapon */
const FLASH: Record<WeaponId, number> = { pistol: 5, smg: 4, shotgun: 9, rifle: 8, launcher: 7 };
const SHELL: Partial<Record<WeaponId, number>> = {
  pistol: 0xd9a21b,
  smg: 0xd9a21b,
  rifle: 0xffd23f,
  shotgun: 0xc2306f,
};

const hex = (c: string) => parseInt((c || '#ffffff').replace('#', '').slice(0, 6), 16) || 0xffffff;

/** The arena a stage shows, and who plays in it. */
export interface ArenaDef {
  map: MapId;
  w: number;
  h: number;
  tiles: string;
  looks: Look[];
}

const inArena = (h: Hero) => h.cur[0] > -5;

export class HordeStage extends Stage2D {
  w: number;
  h: number;
  tiles: Uint8Array;
  map: MapId;
  world = new Container();
  floorL = new Container();
  decals = new Graphics();
  shadows = new Graphics();
  objL = new Container();
  fx = new Graphics();
  glow = new Graphics();
  ui = new Graphics();
  gateSprites: Sprite[] = [];
  gateTex: Texture[] = [];
  heroes: Hero[] = [];
  zombies = new Map<number, ZombieSprite>();
  zTex = new Map<ZombieKind, Texture[]>();
  bullets = new Map<number, Bullet>();
  pickups = new Map<number, { sprite: Sprite; x: number; y: number; kind: PickupKind }>();
  pickTex = new Map<PickupKind, Texture>();
  particles: Particle[] = [];
  decalList: Decal[] = [];
  rings: Ring[] = [];
  tickAt = 0;
  /** how far between the last two ticks the picture is (0…1) */
  along = 1;
  shake = 0;
  clock = 0;
  /** the camera: the middle of the view (world units) and the zoom */
  cam = { x: 0, y: 0, z: 1, set: false };
  pending: HordeTick[] = [];
  looksPending: Look[] = [];
  faceTimers: ReturnType<typeof setTimeout>[] = [];
  /** emotes over the heads */
  heads = new HeadEmotes();
  built = false;
  /** the boss has its health over its head (the TV has a bar of its own for it) */
  bossBar = false;
  /** the size of the canvas */
  viewW: number;
  viewH: number;
  /** the look of a furnished map; null: a hall */
  arena: Arena | null = null;

  constructor(
    parent: HTMLElement,
    { map, w, h, tiles, looks }: ArenaDef,
    [viewW, viewH]: [number, number] = [VIEW_W, VIEW_H],
  ) {
    super(parent, { width: viewW, height: viewH, background: 0x05050c, cls: 'hd-canvas' });
    this.viewW = viewW;
    this.viewH = viewH;
    this.w = w;
    this.h = h;
    this.map = map;
    this.tiles = decodeTiles(tiles);
    this.cam.x = (w * T) / 2;
    this.cam.y = (h * T) / 2;
    this.looksPending = [...looks];
  }

  override start() {
    takeArena(this.map)
      .catch((e) => {
        // the models did not load: play on plain blocks
        console.error(e);
        return null;
      })
      .then((arena) => {
        if (this.destroyed) arena?.destroy();
        else this.furnish(arena);
      });
  }

  private furnish(arena: Arena | null) {
    this.arena = arena;
    this.build();
    for (const l of this.looksPending.splice(0)) this.addHero(l);
    for (const t of this.pending.splice(0)) this.push(t);
  }

  /** A hall: tiles and blocks with neon edges. */
  buildHall() {
    const th = THEMES[this.map as HallId] ?? THEMES.halle;
    const floors = [0, 1].map((v) => Texture.from(floorCanvas(th, v)));
    this.gateTex = [0, 1].map((f) => Texture.from(gateCanvas(th, f)));
    const crate = Texture.from(crateCanvas(th));
    const walls = new Map<number, Texture>();
    this.owned.push(...floors, ...this.gateTex, crate);
    const at = (x: number, y: number) =>
      x < 0 || y < 0 || x >= this.w || y >= this.h ? WALL : this.tiles[y * this.w + x];
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const code = at(x, y);
        if (code === GATE) {
          const g = new Sprite(this.gateTex[0]);
          g.position.set(x * T, y * T);
          this.floorL.addChild(g);
          this.gateSprites.push(g);
          continue;
        }
        const f = new Sprite(floors[(x + y) % 2]);
        f.position.set(x * T, y * T);
        this.floorL.addChild(f);
        if (code === WALL) {
          // the edges glow only where the neighbour is not a wall (the border counts as open)
          const open =
            (at(x, y - 1) !== WALL || y === 0 ? 1 : 0) |
            (at(x + 1, y) !== WALL || x === this.w - 1 ? 2 : 0) |
            (at(x, y + 1) !== WALL || y === this.h - 1 ? 4 : 0) |
            (at(x - 1, y) !== WALL || x === 0 ? 8 : 0);
          let tex = walls.get(open);
          if (!tex) {
            tex = Texture.from(wallCanvas(th, open));
            walls.set(open, tex);
            this.owned.push(tex);
          }
          const s = new Sprite(tex);
          s.anchor.set(0, 1);
          s.position.set(x * T, (y + 1) * T);
          s.zIndex = (y + 1) * T;
          this.objL.addChild(s);
        } else if (code === LIQUID) f.tint = 0x4060ff;
        else if (code === CRATE || code === THING) {
          const s = new Sprite(crate);
          s.anchor.set(0, 1);
          s.position.set(x * T, (y + 1) * T);
          s.zIndex = (y + 1) * T - 1;
          this.objL.addChild(s);
        }
      }
    }
  }

  build() {
    const { arena } = this;
    if (arena) {
      this.floorL.addChild(arena.level.floor);
      this.objL.addChild(...arena.level.walls, ...arena.objects);
    } else this.buildHall();
    for (const k of ZOMBIES) {
      const sheet = Texture.from(zombieSheet(k));
      this.owned.push(sheet);
      const L = ZLOOK[k];
      this.zTex.set(
        k,
        Array.from(
          { length: ZFRAMES },
          (_, f) =>
            new Texture({ source: sheet.source, frame: new Rectangle(f * L.w, 0, L.w, L.h) }),
        ),
      );
    }
    for (const k of PICKUPS) {
      const t = Texture.from(pickupCanvas(k));
      this.pickTex.set(k, t);
      this.owned.push(t);
    }
    this.objL.sortableChildren = true;
    this.glow.blendMode = 'add';
    this.world.addChild(
      this.floorL,
      this.decals,
      this.shadows,
      this.objL,
      // the night lies over the figures; shots, flashes and bars shine through it
      ...(arena ? [arena.level.light, arena.torches, arena.fx] : []),
      this.fx,
      this.glow,
      this.ui,
    );
    this.app.stage.addChild(this.world);
    this.applyCamera();
    this.built = true;
    for (const ms of [300, 1200, 3000, 6000])
      this.faceTimers.push(setTimeout(() => this.repaint(), ms));
  }

  /** A player (also one who joined late). */
  addHero(look: Look) {
    if (!this.built) {
      this.looksPending.push(look);
      return;
    }
    if (this.heroes.some((h) => h.look.pid === look.pid)) return;
    const tex = Texture.from(look.sprite.canvas);
    this.owned.push(tex);
    const sprite = new Sprite(tex);
    sprite.anchor.set(0.5, 1);
    sprite.scale.set(0.5);
    const guns = new Map(WEAPONS.map((w) => [w, Texture.from(gunCanvas(w))]));
    this.owned.push(...guns.values());
    const gun = new Sprite(guns.get('pistol')!);
    gun.anchor.set(0.2, 0.5);
    this.objL.addChild(sprite, gun);
    this.heroes.push({
      look,
      tex,
      view: { view: 'front', mirror: false },
      sprite,
      gun,
      guns,
      prev: [-10, -10],
      cur: [-10, -10],
      aim: Math.PI / 2,
      flags: P_ALIVE,
      hp: 100,
      maxHp: 100,
      weapon: 'pistol',
      revive: 0,
      flashUntil: 0,
      flashW: 'pistol',
      kick: 0,
    });
  }

  /** The avatars load their faces and items asynchronously: upload the canvases again. */
  repaint() {
    if (this.destroyed) return;
    for (const h of this.heroes) h.tex.source.update();
  }

  /** A tick from the server. */
  push(t: HordeTick) {
    if (!this.built) {
      this.pending.push(t);
      if (this.pending.length > 5) this.pending.shift();
      return;
    }
    t.p.forEach((row, j) => {
      const h = this.heroes[j];
      if (!h) return;
      const pos: [number, number] = [row[0] / 100, row[1] / 100];
      h.prev = h.cur[0] < -5 || Math.hypot(pos[0] - h.cur[0], pos[1] - h.cur[1]) > 2 ? pos : h.cur;
      h.cur = pos;
      h.aim = unpackAngle(row[2]);
      h.flags = row[3];
      h.hp = row[4];
      h.maxHp = row[5];
      h.weapon = WEAPONS[row[6]] ?? 'pistol';
      h.revive = row[7];
    });
    // zombies: new ones get a sprite, gone ones lose it (a kill leaves a splat, see `kill`)
    const seen = new Set<number>();
    for (const [id, x, y, kind, flags, hp] of t.z) {
      seen.add(id);
      let z = this.zombies.get(id);
      const pos: [number, number] = [x / 100, y / 100];
      if (!z) {
        const k = ZOMBIES[kind] ?? 'walker';
        const sprite = new Sprite(this.zTex.get(k)![0]);
        sprite.anchor.set(0.5, 0.94);
        this.objL.addChild(sprite);
        const hole = !!this.arena?.holeAt(...pos);
        if (hole) this.arena!.rise(...pos);
        const risen = hole ? this.clock : -RISE;
        z = { id, kind: k, sprite, prev: pos, cur: pos, flags, hp, face: 1, risen };
        this.zombies.set(id, z);
      }
      // a fresh hit: a little green splash
      if (flags & Z_HURT && !(z.flags & Z_HURT))
        this.burst(pos[0], pos[1] - 0.5, 4, [0x5a8a3a, 0x3a6a2a], 55, 2, 0.3);
      z.prev = z.cur;
      z.cur = pos;
      z.flags = flags;
      z.hp = hp;
    }
    for (const [id, z] of this.zombies) {
      if (seen.has(id)) continue;
      z.sprite.destroy();
      this.zombies.delete(id);
    }
    for (const b of this.bullets.values()) b.seen = false;
    for (const [id, x, y, a, w] of t.b) {
      const pos: [number, number] = [x / 100, y / 100];
      const b = this.bullets.get(id);
      if (b) {
        b.prev = b.cur;
        b.cur = pos;
        b.seen = true;
      } else
        this.bullets.set(id, {
          prev: pos,
          cur: pos,
          a: unpackAngle(a),
          w: WEAPONS[w] ?? 'pistol',
          seen: true,
          trail: [],
        });
    }
    for (const [id, b] of this.bullets) {
      if (b.seen) continue;
      // where a bullet ends: sparks (the grenade's burst comes as its own event)
      if (b.w !== 'launcher') this.impact(b.cur[0], b.cur[1], b.a, TRACER[b.w].color);
      this.bullets.delete(id);
    }
    const ks = new Set<number>();
    for (const [id, x, y, kind] of t.k) {
      ks.add(id);
      if (this.pickups.has(id)) continue;
      const k = PICKUPS[kind] ?? 'med';
      const sprite = new Sprite(this.pickTex.get(k)!);
      sprite.anchor.set(0.5, 1);
      sprite.position.set((x / 100) * T, (y / 100) * T + 6);
      sprite.zIndex = (y / 100) * T + 6;
      this.objL.addChild(sprite);
      this.pickups.set(id, { sprite, x: x / 100, y: y / 100, kind: k });
    }
    for (const [id, p] of this.pickups) {
      if (ks.has(id)) continue;
      p.sprite.destroy();
      this.pickups.delete(id);
    }
    this.tickAt = performance.now();
  }

  // ------------------------------------------------------------------ effects

  /** What an event of the arena looks like (texts and sounds are up to the screen). */
  show(fx: HordeFx) {
    switch (fx.e) {
      case 'shot':
        return this.muzzle(fx.pid, fx.w);
      case 'boom':
        return this.boom(fx.x, fx.y, fx.r);
      case 'kill':
        return this.kill(fx.x, fx.y, fx.kind);
      case 'summon':
        return this.summon(fx.x, fx.y);
      case 'pickup':
        return this.sparkle(fx.x, fx.y, fx.kind === 'med' ? 0xff4057 : 0x6fdc4a);
      case 'hit':
      case 'level':
      case 'revive': {
        const at = this.heroAt(fx.pid);
        if (!at) return;
        if (fx.e === 'hit') this.hit(...at);
        else this.sparkle(at[0], at[1] - 0.5, fx.e === 'level' ? 0xffd23f : 0x6fdc4a);
      }
    }
  }

  burst(
    x: number,
    y: number,
    n: number,
    colors: number[],
    speed: number,
    size = 2,
    life = 0.5,
    extra: Partial<Particle> = {},
  ) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random());
      const l = life * (0.6 + Math.random() * 0.8);
      this.particles.push({
        x: x * T,
        y: y * T,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life: l,
        max: l,
        color: colors[i % colors.length],
        size,
        ...extra,
      });
    }
  }

  /** A shot: flash at the muzzle, recoil, a shell casing flying out to the side, smoke for the big ones. */
  muzzle(pid: string, w: WeaponId) {
    const h = this.heroes.find((x) => x.look.pid === pid);
    if (!h || !inArena(h)) return;
    h.flashUntil = this.clock + (w === 'shotgun' || w === 'rifle' ? 0.09 : 0.06);
    h.flashW = w;
    h.kick = 1;
    const [tx, ty] = this.gunTip(h);
    const shell = SHELL[w];
    if (shell !== undefined) {
      // out to the right of the gun, up a little, then down onto the floor
      const side = h.aim + (Math.cos(h.aim) >= 0 ? -Math.PI / 2 : Math.PI / 2);
      const v = 45 + Math.random() * 25;
      const l = 1.2 + Math.random() * 0.6;
      this.particles.push({
        x: tx - Math.cos(h.aim) * 8,
        y: ty,
        vx: Math.cos(side) * v * 0.6 - Math.cos(h.aim) * 20,
        vy: -60 - Math.random() * 30,
        life: l,
        max: l,
        color: shell,
        size: w === 'shotgun' ? 3 : 2,
        g: 420,
        floor: (h.cur[1] + 0.28) * T + 2,
      });
    }
    if (w === 'shotgun' || w === 'launcher' || w === 'rifle') {
      for (let i = 0; i < 3; i++)
        this.particles.push({
          x: tx,
          y: ty,
          vx: Math.cos(h.aim) * 25 + (Math.random() - 0.5) * 15,
          vy: Math.sin(h.aim) * 25 - 10,
          life: 0.6,
          max: 0.6,
          color: 0x8a8a9a,
          size: 3,
          grow: 9,
        });
      this.shake = Math.min(6, this.shake + (w === 'shotgun' ? 1.6 : 1));
    }
  }

  /** Sparks where a bullet hit something. */
  impact(x: number, y: number, a: number, color: number) {
    for (let i = 0; i < 4; i++) {
      const d = a + Math.PI + (Math.random() - 0.5) * 2;
      const v = 70 + Math.random() * 80;
      this.particles.push({
        x: x * T,
        y: y * T - 10,
        vx: Math.cos(d) * v,
        vy: Math.sin(d) * v,
        life: 0.18,
        max: 0.18,
        color,
        size: 1.5,
        glow: true,
        streak: true,
      });
    }
    this.particles.push({
      x: x * T,
      y: y * T - 10,
      vx: 0,
      vy: 0,
      life: 0.08,
      max: 0.08,
      color,
      size: 6,
      glow: true,
    });
  }

  /** A zombie is beaten: a splat on the floor, bits flying. */
  kill(x: number, y: number, kind: ZombieKind) {
    const big = kind === 'boss' ? 3 : kind === 'brute' ? 1.8 : 1;
    const skin = hex(ZLOOK[kind].skin);
    this.burst(
      x,
      y - 0.4,
      Math.round(10 * big),
      [0x3a6a2a, 0x5a8a3a, skin, 0x2a1a1a],
      70 * big,
      2 + Math.round(big),
      0.6,
    );
    for (let i = 0; i < 3 + big * 2; i++) {
      this.decalList.push({
        x: x * T + (Math.random() - 0.5) * 14 * big,
        y: y * T + (Math.random() - 0.5) * 8 * big,
        r: 2 + Math.random() * 4 * big,
        color: i % 2 ? 0x2a4a1a : 0x3a5a22,
        life: 12,
      });
    }
    if (this.decalList.length > 260) this.decalList.splice(0, this.decalList.length - 260);
    if (kind === 'boss') this.shake = 12;
  }

  /** The grenade bursts: a flash, a shock wave, fire, smoke and a black mark. */
  boom(x: number, y: number, r: number) {
    this.shake = Math.min(10, this.shake + 5);
    this.rings.push({ x: x * T, y: y * T - 6, r: r * T, life: 0.35, max: 0.35 });
    this.particles.push({
      x: x * T,
      y: y * T - 6,
      vx: 0,
      vy: 0,
      life: 0.12,
      max: 0.12,
      color: 0xfff2a0,
      size: r * T * 1.2,
      glow: true,
    });
    this.burst(x, y - 0.2, 26, [0xffd23f, 0xff8a3d, 0xff5a1c, 0xffffff], 150 * r, 3, 0.45, {
      glow: true,
    });
    this.burst(x, y - 0.2, 10, [0x4a4a55, 0x6a6a75, 0x3a3a40], 40 * r, 5, 1.1, { grow: 10 });
    this.decalList.push({ x: x * T, y: y * T, r: r * T * 0.5, color: 0x0a0a0a, life: 12 });
  }

  hit(x: number, y: number) {
    this.burst(x, y - 0.5, 6, [0xff4057, 0xb8263a], 50, 2, 0.35);
  }

  sparkle(x: number, y: number, color = 0xffe14d) {
    this.burst(x, y, 14, [color, 0xffffff], 50, 2, 0.6, { glow: true });
  }

  summon(x: number, y: number) {
    this.burst(x, y, 24, [0xff3030, 0x7a1010, 0x000000], 80, 3, 0.7);
    this.shake = Math.min(8, this.shake + 3);
  }

  /** Shows an emote over the head of a player (in `layer`); false: not in the picture. */
  emote(layer: HTMLElement, pid: string, emote: Emote): boolean {
    if (!this.heroAt(pid)) return false;
    this.heads.show(layer, pid, emote);
    return true;
  }

  heroAt(pid: string): [number, number] | null {
    const h = this.heroes.find((x) => x.look.pid === pid);
    return h && inArena(h) ? h.cur : null;
  }

  /** Screen position (0…1) of a point of the map (in tiles), as the camera shows it now – for DOM labels over the stage. */
  rel(x: number, y: number): [number, number] {
    const s = SCALE * this.cam.z;
    return [
      ((x * T - this.cam.x) * s + this.viewW / 2) / this.viewW,
      ((y * T - this.cam.y) * s + this.viewH / 2) / this.viewH,
    ];
  }

  // ------------------------------------------------------------------ the camera

  /** Where somebody is drawn right now (tiles), one tick behind. */
  protected drawnAt(o: { prev: [number, number]; cur: [number, number] }): [number, number] {
    const k = this.along;
    return [o.prev[0] + (o.cur[0] - o.prev[0]) * k, o.prev[1] + (o.cur[1] - o.prev[1]) * k];
  }

  /**
   * Moves the camera on: to the middle of the players standing (or of all of them, when nobody
   * stands), zoomed out just enough to see them all.
   */
  protected updateCamera(dt: number) {
    const here = this.heroes.filter(inArena);
    const standing = here.filter((h) => h.flags & P_ALIVE);
    const pos = (standing.length ? standing : here).map((h) => this.drawnAt(h));
    const mapW = this.w * T,
      // the light of a furnished map ends with its first row
      top = this.arena ? 0 : -WALL_UP,
      mapH = this.h * T;
    // never further out than the whole map
    const zMin = Math.min(this.viewW / (mapW * SCALE), this.viewH / ((mapH - top) * SCALE));
    let tx = this.cam.x,
      ty = this.cam.y,
      tz = this.cam.z;
    if (pos.length) {
      let x0 = Infinity,
        x1 = -Infinity,
        y0 = Infinity,
        y1 = -Infinity;
      for (const [x, y] of pos) {
        x0 = Math.min(x0, x * T);
        x1 = Math.max(x1, x * T);
        y0 = Math.min(y0, y * T - T);
        y1 = Math.max(y1, y * T);
      }
      tx = (x0 + x1) / 2;
      ty = (y0 + y1) / 2;
      tz = Math.min(
        1,
        this.viewW / ((x1 - x0 + 2 * MARGIN_X) * SCALE),
        this.viewH / ((y1 - y0 + 2 * MARGIN_Y) * SCALE),
      );
    }
    tz = Math.max(zMin, Math.min(Math.max(1, zMin), tz));
    if (!this.cam.set) {
      this.cam.set = pos.length > 0;
      this.cam.x = tx;
      this.cam.y = ty;
      this.cam.z = tz;
    } else {
      const kf = 1 - Math.exp(-dt * CAM_FOLLOW),
        kz = 1 - Math.exp(-dt * CAM_ZOOM);
      this.cam.x += (tx - this.cam.x) * kf;
      this.cam.y += (ty - this.cam.y) * kf;
      this.cam.z += (tz - this.cam.z) * kz;
    }
    // keep the view inside the map (or the map in the middle, when the view is bigger)
    const s = SCALE * this.cam.z;
    const hw = this.viewW / 2 / s,
      hh = this.viewH / 2 / s;
    this.cam.x = mapW <= hw * 2 ? mapW / 2 : Math.max(hw, Math.min(mapW - hw, this.cam.x));
    this.cam.y =
      mapH - top <= hh * 2 ? (top + mapH) / 2 : Math.max(top + hh, Math.min(mapH - hh, this.cam.y));
  }

  applyCamera(sx = 0, sy = 0) {
    const s = SCALE * this.cam.z;
    this.world.scale.set(s);
    this.world.position.set(
      Math.round(this.viewW / 2 - this.cam.x * s + sx),
      Math.round(this.viewH / 2 - this.cam.y * s + sy),
    );
  }

  /** The tip of a player's gun (world units). */
  gunTip(h: Hero): [number, number] {
    const [x, y] = h.cur;
    const hx = x * T + Math.cos(h.aim) * (7 - h.kick * 3),
      hy = (y + 0.28) * T - 22 + Math.sin(h.aim) * 4;
    const len = h.gun.texture.width * 0.8 + 3;
    return [hx + Math.cos(h.aim) * len, hy + Math.sin(h.aim) * len];
  }

  // ------------------------------------------------------------------ every frame

  override frame(dt: number) {
    this.clock += dt;
    this.along = Math.min(1, (performance.now() - this.tickAt) / TICK_MS);
    const gf = Math.floor(this.clock * 3) % 2;
    for (const g of this.gateSprites) g.texture = this.gateTex[gf];
    this.shadows.clear();
    this.ui.clear();
    this.fx.clear();
    this.glow.clear();

    this.updateCamera(dt);

    if (this.arena) {
      const standing = this.heroes.filter((h) => inArena(h) && h.flags & P_ALIVE);
      const seen = this.heroes.filter((h) => inArena(h) && h.flags & (P_ALIVE | P_DOWN));
      this.arena.update(
        dt,
        seen.map((h) => [h.cur[0] * T, (h.cur[1] + 0.28) * T]),
      );
      this.arena.shine(
        standing.map((h) => {
          const [x, y] = this.drawnAt(h);
          return { x: x * T, y: (y + 0.28) * T - 14, aim: h.aim };
        }),
      );
    }

    // the players
    for (const h of this.heroes) {
      const [x, y] = this.drawnAt(h);
      const vis = inArena(h);
      const down = !!(h.flags & P_DOWN);
      const alive = !!(h.flags & P_ALIVE);
      h.sprite.visible = vis && (alive || down);
      h.gun.visible = vis && alive;
      h.kick = Math.max(0, h.kick - dt * 12);
      if (!h.sprite.visible) continue;
      const fx = x * T,
        feet = (y + 0.28) * T;
      const walking = alive && !!(h.flags & P_MOVING);
      // the hero turns where they aim: away from the camera (back), to the side, towards it
      // (front); 0 = aiming right, π/2 = down the screen (towards the camera)
      h.view = viewFor(Math.PI / 2 - h.aim, h.view);
      const back = h.view.view === 'back';
      const seen = h.look.sprite.version;
      h.look.sprite.set({
        view: h.view.view,
        // the side view faces right; aiming left: mirrored
        mirror: h.view.mirror,
        clip: down ? 'idle' : walking ? 'walk' : 'aim',
        t: this.clock,
        speed: 1.2,
      });
      if (h.look.sprite.version !== seen) h.tex.source.update();
      if (down) {
        // lying on the floor
        h.sprite.rotation = -Math.PI / 2;
        h.sprite.position.set(fx + 14, feet - 4);
        h.sprite.tint = 0x9090a0;
        h.sprite.zIndex = feet - 10;
      } else {
        h.sprite.rotation = 0;
        h.sprite.position.set(fx, feet);
        h.sprite.tint = h.flags & P_HURT && Math.floor(this.clock * 20) % 2 ? 0xff7070 : 0xffffff;
        h.sprite.zIndex = feet;
      }
      // the gun in the hand, pointing where the player aims (pushed back by the recoil)
      if (h.gun.visible) {
        h.gun.texture = h.guns.get(h.weapon)!;
        const hx = fx + Math.cos(h.aim) * (7 - h.kick * 3),
          hy = feet - 22 + Math.sin(h.aim) * 4;
        h.gun.position.set(hx, hy);
        h.gun.rotation = h.aim - h.kick * 0.15 * (Math.cos(h.aim) < 0 ? -1 : 1);
        h.gun.scale.set(1, Math.cos(h.aim) < 0 ? -1 : 1);
        h.gun.zIndex = feet + (back ? -0.5 : 0.5);
        if (this.clock < h.flashUntil) this.drawFlash(h, hx, hy);
      }
      // the colour ring on the floor, the health bar over the head
      const color = hex(h.look.color);
      this.shadows.ellipse(fx, feet, 11, 4).fill({ color: 0x000000, alpha: 0.35 });
      if (alive) {
        this.shadows.ellipse(fx, feet, 11, 4).stroke({ color, width: 1.5, alpha: 0.9 });
        const bw = 26,
          by = feet - 60;
        const r = Math.max(0, Math.min(1, h.hp / Math.max(1, h.maxHp)));
        this.ui.rect(fx - bw / 2 - 1, by - 1, bw + 2, 5).fill({ color: 0x000000, alpha: 0.7 });
        this.ui
          .rect(fx - bw / 2, by, bw * r, 3)
          .fill({ color: r > 0.5 ? 0x6fdc4a : r > 0.25 ? 0xffd23f : 0xff4057 });
      } else if (down) {
        // the revive ring, filling up while a teammate stands next to them
        const pulse = 0.5 + Math.sin(this.clock * 6) * 0.5;
        this.ui
          .circle(fx, feet - 18, 15)
          .stroke({ color: 0xff4057, width: 2, alpha: 0.4 + pulse * 0.5 });
        if (h.revive > 0) {
          this.ui
            .moveTo(fx, feet - 18)
            .arc(fx, feet - 18, 15, -Math.PI / 2, -Math.PI / 2 + (h.revive / 100) * Math.PI * 2)
            .lineTo(fx, feet - 18)
            .fill({ color: 0x6fdc4a, alpha: 0.45 });
        }
        this.ui.rect(fx - 2, feet - 26, 4, 16).fill({ color: 0xffffff });
        this.ui.rect(fx - 8, feet - 20, 16, 4).fill({ color: 0xffffff });
      }
    }

    // the zombies
    for (const z of this.zombies.values()) {
      const [x, y] = this.drawnAt(z);
      const dx = z.cur[0] - z.prev[0];
      if (Math.abs(dx) > 0.002) z.face = dx > 0 ? 1 : -1;
      const def = ZOMBIE[z.kind];
      const fx = x * T,
        feet = (y + def.r * 0.55) * T;
      const frames = this.zTex.get(z.kind)!;
      const walking = !!(z.flags & Z_MOVING);
      const fast = z.kind === 'runner' ? 9 : z.kind === 'boss' ? 3 : 5;
      const step = Math.floor(this.clock * fast + z.id) % 2;
      z.sprite.texture = z.flags & Z_BITE ? frames[2] : walking ? frames[step] : frames[0];
      const windup = !!(z.flags & Z_WINDUP);
      const jitter = windup ? (Math.random() - 0.5) * 3 : 0;
      z.sprite.position.set(fx + jitter, feet - (walking && step ? 1 : 0));
      const up = Math.min(1, (this.clock - z.risen) / RISE);
      z.sprite.scale.set(z.face, up < 1 ? 0.15 + up * 0.85 : 1);
      z.sprite.zIndex = feet;
      z.sprite.tint =
        z.flags & Z_HURT
          ? 0xffa0a0
          : windup
            ? Math.floor(this.clock * 12) % 2
              ? 0xff4040
              : 0xffffff
            : z.flags & Z_CHARGE
              ? 0xffb070
              : 0xffffff;
      this.shadows
        .ellipse(fx, feet, def.r * T * 0.9, def.r * T * 0.32)
        .fill({ color: 0x000000, alpha: 0.35 });
      if (windup)
        this.shadows
          .ellipse(fx, feet, def.r * T * 1.4, def.r * T * 0.5)
          .stroke({ color: 0xff3030, width: 2, alpha: 0.8 });
      // big ones show their health
      if (z.hp < 100 && (z.kind === 'brute' || (z.kind === 'boss' && this.bossBar))) {
        const bw = z.kind === 'boss' ? 56 : 28,
          by = feet - ZLOOK[z.kind].h - 4;
        this.ui.rect(fx - bw / 2 - 1, by - 1, bw + 2, 4).fill({ color: 0x000000, alpha: 0.7 });
        this.ui.rect(fx - bw / 2, by, (bw * z.hp) / 100, 2).fill({ color: 0xff4057 });
      }
    }

    // pickups bob a little
    for (const p of this.pickups.values())
      p.sprite.position.y = p.y * T + 6 - Math.round(Math.abs(Math.sin(this.clock * 3 + p.x)) * 3);

    this.drawBullets();

    // splats on the floor fade out
    this.decals.clear();
    this.decalList = this.decalList.filter((d) => {
      d.life -= dt;
      if (d.life <= 0) return false;
      this.decals
        .ellipse(d.x, d.y, d.r, d.r * 0.55)
        .fill({ color: d.color, alpha: Math.min(0.8, d.life / 3) });
      return true;
    });

    // shock waves
    this.rings = this.rings.filter((r) => {
      r.life -= dt;
      if (r.life <= 0) return false;
      const p = 1 - r.life / r.max;
      this.glow
        .circle(r.x, r.y, r.r * (0.3 + p * 0.9))
        .stroke({ color: 0xffd23f, width: 6 * (1 - p) + 1, alpha: 1 - p });
      this.fx
        .ellipse(r.x, r.y + 6, r.r * (0.3 + p), r.r * (0.3 + p) * 0.45)
        .stroke({ color: 0xffffff, width: 2, alpha: (1 - p) * 0.5 });
      return true;
    });

    this.drawParticles(dt);

    // emotes over the heads follow their player
    this.heads.update((pid) => {
      const h = this.heroes.find((x) => x.look.pid === pid);
      if (!h) return null;
      const [x, y] = this.drawnAt(h);
      const [rx, ry] = this.rel(x, y - 2);
      return [rx * 100, Math.max(ry * 100, 6)];
    });

    let sx = 0,
      sy = 0;
    if (this.shake > 0) {
      sx = (Math.random() - 0.5) * this.shake * SCALE;
      sy = (Math.random() - 0.5) * this.shake * SCALE;
      this.shake = Math.max(0, this.shake - dt * 20);
    }
    this.applyCamera(sx, sy);
  }

  /** A star of light at the muzzle (bigger for the big guns). */
  drawFlash(h: Hero, hx: number, hy: number) {
    const len = h.gun.texture.width * 0.8 + 3;
    const mx = hx + Math.cos(h.aim) * len,
      my = hy + Math.sin(h.aim) * len;
    const s = FLASH[h.flashW] * (0.8 + Math.random() * 0.4);
    this.glow.circle(mx, my, s * 1.8).fill({ color: 0xff8a3d, alpha: 0.35 });
    for (let i = -1; i <= 1; i++) {
      const a = h.aim + i * 0.5;
      const l = s * (i ? 1.3 : 2.4);
      this.glow
        .moveTo(mx, my)
        .lineTo(mx + Math.cos(a) * l, my + Math.sin(a) * l)
        .stroke({ color: 0xffe14d, width: i ? 2 : 3, alpha: 0.9 });
    }
    this.glow.circle(mx, my, s * 0.6).fill({ color: 0xffffff, alpha: 0.95 });
  }

  /** Tracers with a glowing, fading trail; the grenade spins, blinks and smokes. */
  drawBullets() {
    for (const b of this.bullets.values()) {
      const [x, y] = this.drawnAt(b);
      const ex = x * T,
        ey = y * T - 10;
      if (b.w === 'launcher') {
        const spin = this.clock * 18;
        this.fx
          .circle(ex, ey, 4)
          .fill({ color: 0x2a3a1a })
          .circle(ex, ey, 4)
          .stroke({ color: 0x111111, width: 1 });
        this.fx
          .moveTo(ex - Math.cos(spin) * 4, ey - Math.sin(spin) * 4)
          .lineTo(ex + Math.cos(spin) * 4, ey + Math.sin(spin) * 4)
          .stroke({ color: 0x6a7a5a, width: 1.5 });
        if (Math.floor(this.clock * 14) % 2)
          this.glow.circle(ex, ey, 3).fill({ color: 0xff3030, alpha: 0.9 });
        if (Math.random() < 0.7)
          this.particles.push({
            x: ex - Math.cos(b.a) * 4,
            y: ey - Math.sin(b.a) * 4,
            vx: (Math.random() - 0.5) * 10,
            vy: -8,
            life: 0.5,
            max: 0.5,
            color: 0x7a7a88,
            size: 2,
            grow: 8,
          });
        continue;
      }
      const tr = TRACER[b.w];
      b.trail.push([ex, ey]);
      if (b.trail.length > TRAIL[b.w]) b.trail.shift();
      const head: [number, number] = [ex, ey];
      const tail: [number, number] = [ex - Math.cos(b.a) * tr.len, ey - Math.sin(b.a) * tr.len];
      const first = b.trail[0];
      // the fading trail behind the bullet
      if (b.trail.length > 1) {
        for (let i = 1; i < b.trail.length; i++) {
          const f = i / b.trail.length;
          const [ax, ay] = b.trail[i - 1],
            [bx, by] = b.trail[i];
          this.glow
            .moveTo(ax, ay)
            .lineTo(bx, by)
            .stroke({ color: tr.color, width: tr.width * (1 + f * 2), alpha: 0.12 + f * 0.25 });
        }
      }
      // the glowing tracer and its white-hot head
      this.glow
        .moveTo(first?.[0] ?? tail[0], first?.[1] ?? tail[1])
        .lineTo(head[0], head[1])
        .stroke({ color: tr.color, width: tr.width * 3.5, alpha: 0.25 });
      this.fx
        .moveTo(tail[0], tail[1])
        .lineTo(head[0], head[1])
        .stroke({ color: tr.color, width: tr.width, alpha: 1 });
      this.glow.circle(head[0], head[1], tr.width * 1.3).fill({ color: 0xffffff, alpha: 0.9 });
    }
  }

  drawParticles(dt: number) {
    this.particles = this.particles.filter((p) => {
      p.life -= dt;
      if (p.life <= 0) return false;
      if (p.g !== undefined) {
        // a shell casing: falls, bounces once, then lies on the floor
        p.vy += p.g * dt;
        if (p.floor !== undefined && p.y >= p.floor && p.vy > 0) {
          p.y = p.floor;
          p.vy = Math.abs(p.vy) > 40 ? -p.vy * 0.35 : 0;
          p.vx *= 0.5;
        }
      } else {
        p.vx *= 0.9;
        p.vy *= 0.9;
      }
      const ox = p.x,
        oy = p.y;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const a = Math.min(1, (p.life / p.max) * 1.5);
      const g = p.glow ? this.glow : this.fx;
      if (p.grow) {
        const s = p.size + p.grow * (1 - p.life / p.max);
        this.fx.circle(p.x, p.y - 8, s).fill({ color: p.color, alpha: a * 0.35 });
      } else if (p.streak)
        g.moveTo(ox, oy).lineTo(p.x, p.y).stroke({ color: p.color, width: p.size, alpha: a });
      else if (p.size > 4) g.circle(p.x, p.y, p.size).fill({ color: p.color, alpha: a });
      else
        g.rect(Math.round(p.x), Math.round(p.y) - (p.g !== undefined ? 0 : 8), p.size, p.size).fill(
          { color: p.color, alpha: a },
        );
      return true;
    });
    if (this.particles.length > 900) this.particles.splice(0, this.particles.length - 900);
  }

  override destroy() {
    for (const t of this.faceTimers) clearTimeout(t);
    this.heads.clear();
    // it owns its textures
    if (!this.destroyed) this.ready.then(() => this.arena?.destroy());
    super.destroy();
  }
}
