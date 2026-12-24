/**
 * One arena of Bombenstimmung (PixiJS, 16 px per tile, scaled up pixelated). The TV gets every
 * tick (30 per second): tiles as diffs, all players, bombs and flames. Players are drawn where
 * they are NOW: a tick says where they are going, and the stage walks them on by its age (coast;
 * Predictor, /js/common/predict.js), so they steer by a picture that is true, not by one from
 * 80 ms ago. With two arenas there are two stages side by side. A phone draws its arena with the
 * same stage and a camera (phoneview.tsx).
 */
import type { AvatarSprite } from '/js/common/pixel.js';
import { Shake } from '/js/common/shake.js';

/** the avatars at a quarter of their canvas: about one tile wide (the stage renders at 4×) */
const AVATAR_SCALE = 0.25;
import { Container, Graphics, Sprite, Texture } from '/vendor/pixi.mjs';
import { Stage2D } from '/js/common/stage2d.js';
import {
  beltDir,
  decodeTiles,
  itemOf,
  portalPair,
  CRATE,
  F_ALIVE,
  F_BUBBLE,
  F_CURSE,
  F_GHOST,
  F_GRACE,
  F_MOVING,
  ITEMS,
  LAVA,
  PILLAR,
  coast,
  unpackGo,
  walkable,
  DIRS,
  GHOST_SPEED,
  type ArenaFx,
  type ArenaTick,
  type ItemKind,
  type PlayerRow,
  type Walker,
} from '/shared/games/blast.js';
import { Predictor } from '/js/common/predict.js';

/** A player on the wire, and what moves them on. */
interface Walking extends Walker {
  alive: boolean;
  ghost: boolean;
  /** a ghost's speed as the last two ticks showed it (tiles per second) */
  vx: number;
  vy: number;
}
import {
  beltCanvas,
  bombCanvas,
  crateCanvas,
  flameCanvas,
  floorCanvas,
  itemCanvas,
  lavaCanvas,
  mushroomCanvas,
  pillarCanvas,
  portalCanvas,
  PORTAL_COLORS,
  T,
  type Theme,
} from './sprites.js';

/** how long falling into lava takes (s) */
const FALL_S = 0.7;
/** how long the mushroom cloud of a nuke stays (s) */
const CLOUD_S = 1.2;
/** the rotation of a belt sprite (drawn running right) per direction: down, left, up, right */
const BELT_ROT = [Math.PI / 2, Math.PI, -Math.PI / 2, 0];

/** how far the arena moves at full shake (pixels) */
const SHAKE_PX = 6;

export interface Look {
  pid: string;
  color: string;
  /** the player's avatar (faces and items load late: it repaints itself, see `version`) */
  avatar: AvatarSprite;
}

export interface Bomber {
  look: Look;
  sprite: Sprite;
  /** the avatar's canvas as a texture (uploaded again when it repaints) */
  tex: Texture;
  /** the avatar version on the texture */
  seen: number;
  /** clock time until which the bomber shows the "drop a bomb" pose */
  dropUntil: number;
  ring: Graphics;
  bubble: Graphics;
  /** where the last tick had them */
  cur: [number, number];
  /** where they are drawn (walked on to now) */
  at: [number, number];
  flags: number;
  dir: number;
  /** clock time it fell into lava (-1: didn't) */
  fellAt: number;
}

interface Feat {
  sprite: Sprite;
  kind: 'belt' | 'portal' | 'lava';
  /** the pair of a teleporter */
  pair: number;
}

interface Cloud {
  sprite: Sprite;
  born: number;
  size: number;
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
}

/** a ghost between two ticks: never faster than a ghost floats */
const clampV = (v: number) => Math.max(-GHOST_SPEED, Math.min(GHOST_SPEED, v));

const hex = (c: string) => parseInt((c || '#ffffff').replace('#', '').slice(0, 6), 16) || 0xffffff;

export class BlastStage extends Stage2D {
  w: number;
  h: number;
  tiles: Uint8Array;
  feats: Uint8Array;
  theme: Theme;
  world = new Container();
  floorL = new Container();
  featL = new Container();
  cloudL = new Container();
  /** the white flash of a nuke */
  flash = new Graphics();
  flashT = 0;
  featSprites: Feat[] = [];
  clouds: Cloud[] = [];
  tileL = new Container();
  bombL = new Container();
  flameL = new Container();
  playerL = new Container();
  fx = new Graphics();
  tileSprites: Sprite[] = [];
  bombSprites = new Map<number, Sprite>();
  flameSprites = new Map<number, Sprite>();
  bombers: Bomber[] = [];
  particles: Particle[] = [];
  tex = {} as {
    pillar: Texture;
    crate: Texture;
    items: Map<ItemKind, Texture>;
    bomb: Texture[];
    nuke: Texture[];
    flame: Record<'c' | 'h' | 'v', Texture[]>;
    belt: Texture[];
    portal: Texture[][];
    lava: Texture[];
    mushroom: Texture;
  };
  /** the players, walked on to now */
  walkers: Predictor<Walking>;
  /** the stamp of the last tick (the ghosts' speed comes from two of them) */
  stamp = 0;
  /** screen shake (the kit's trauma shake): bombs add a little, chain reactions a lot */
  shake = new Shake(2.2);
  clock = 0;
  pending: { t: ArenaTick; stamp: number }[] = [];
  looks: Look[];
  /** DOM elements that follow a bomber (emotes over the head) */
  attached: { el: HTMLElement; pid: string; until: number }[] = [];

  constructor(
    parent: HTMLElement,
    {
      w,
      h,
      tiles,
      feats,
      theme,
      looks,
      serverNow = () => Date.now(),
    }: {
      w: number;
      h: number;
      tiles: string;
      feats?: string;
      theme: Theme;
      looks: Look[];
      /** the server's clock (api.serverNow): ticks are drawn as of now */
      serverNow?: () => number;
    },
  ) {
    super(parent, {
      width: w * T,
      height: h * T,
      background: 0x111111,
      cls: 'bl-canvas',
      // 4×: the avatars keep their pixels (the tiles are nearest-scaled pixel art anyway)
      resolution: 4,
    });
    this.w = w;
    this.h = h;
    this.tiles = decodeTiles(tiles);
    this.feats = feats ? decodeTiles(feats) : new Uint8Array(w * h);
    this.theme = theme;
    this.looks = looks;
    this.walkers = new Predictor<Walking>(serverNow, {
      advance: (s, dt) => this.advance(s, dt),
      pos: (s) => [s.x, s.y],
      // (a teleporter is further than that)
      snap: 1.2,
    });
  }

  /** May a walker step onto tile (x, y)? (as far as the TV knows: no tile, no bomb in the way) */
  free(x: number, y: number): boolean {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return false;
    if (!walkable(this.tiles[y * this.w + x])) return false;
    for (const s of this.bombSprites.values()) {
      const at = s as Sprite & { tx?: number; ty?: number };
      if (at.tx === x && at.ty === y) return false;
    }
    return true;
  }

  /** A player `dt` seconds on: walkers by the rule of the tiles, ghosts straight ahead. */
  advance(s: Walking, dt: number): Walking {
    if (dt <= 0) return s;
    if (s.ghost) return { ...s, x: s.x + s.vx * dt, y: s.y + s.vy * dt };
    if (!s.alive) return s;
    return { ...s, ...coast(s, dt, (x, y) => this.free(x, y), DIRS) };
  }

  override start() {
    this.build(this.looks);
    for (const { t, stamp } of this.pending.splice(0)) this.push(t, stamp);
  }

  build(looks: Look[]) {
    const th = this.theme;
    const floors = [0, 1].map((v) => Texture.from(floorCanvas(th, v)));
    const bombs = (nuke: boolean) =>
      [
        bombCanvas(false, false, nuke),
        bombCanvas(true, false, nuke),
        bombCanvas(false, true, nuke),
        bombCanvas(true, true, nuke),
      ].map((c) => Texture.from(c));
    this.tex = {
      pillar: Texture.from(pillarCanvas(th)),
      crate: Texture.from(crateCanvas(th)),
      items: new Map(ITEMS.map((k) => [k, Texture.from(itemCanvas(k))])),
      bomb: bombs(false),
      nuke: bombs(true),
      flame: {
        c: [0, 1].map((f) => Texture.from(flameCanvas('c', f))),
        h: [0, 1].map((f) => Texture.from(flameCanvas('h', f))),
        v: [0, 1].map((f) => Texture.from(flameCanvas('v', f))),
      },
      belt: [0, 1, 2, 3].map((f) => Texture.from(beltCanvas(f))),
      portal: [0, 1, 2, 3].map((pair) => [0, 1].map((f) => Texture.from(portalCanvas(pair, f)))),
      lava: [0, 1, 2].map((f) => Texture.from(lavaCanvas(f))),
      mushroom: Texture.from(mushroomCanvas()),
    };
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const f = new Sprite(floors[(x + y) % 2]);
        f.position.set(x * T, y * T);
        this.floorL.addChild(f);
        this.addFeat(x, y);
        const s = new Sprite(Texture.EMPTY);
        s.position.set(x * T, y * T);
        this.tileSprites.push(s);
        this.tileL.addChild(s);
      }
    }
    for (let i = 0; i < this.tiles.length; i++) this.drawTile(i);
    this.owned.push(
      ...floors,
      this.tex.pillar,
      this.tex.crate,
      ...this.tex.items.values(),
      ...this.tex.bomb,
      ...this.tex.nuke,
      ...this.tex.flame.c,
      ...this.tex.flame.h,
      ...this.tex.flame.v,
      ...this.tex.belt,
      ...this.tex.portal.flat(),
      ...this.tex.lava,
      this.tex.mushroom,
    );
    this.flash.rect(0, 0, this.w * T, this.h * T).fill({ color: 0xffffff });
    this.flash.alpha = 0;
    this.world.addChild(
      this.floorL,
      this.featL,
      this.tileL,
      this.flameL,
      this.bombL,
      this.playerL,
      this.fx,
      this.cloudL,
      this.flash,
    );
    this.app.stage.addChild(this.world);
    this.bombers = looks.map((look) => this.makeBomber(look));
  }

  /**
   * A player: their real avatar (the 4× resolution of the stage keeps its pixels), a quarter of
   * its size – one tile wide, the head over the tile above.
   */
  makeBomber(look: Look): Bomber {
    const tex = Texture.from(look.avatar.canvas);
    this.owned.push(tex);
    const sprite = new Sprite(tex);
    sprite.anchor.set(0.5, 1);
    sprite.scale.set(AVATAR_SCALE);
    const ring = new Graphics().ellipse(0, 0, 7, 3).fill({ color: hex(look.color), alpha: 0.85 });
    const bubble = new Graphics()
      .circle(0, -13, 15)
      .stroke({ color: 0xbfffff, width: 1, alpha: 0.9 })
      .circle(0, -13, 15)
      .fill({ color: 0x80ffff, alpha: 0.15 });
    bubble.visible = false;
    this.playerL.addChild(ring, sprite, bubble);
    return {
      look,
      sprite,
      tex,
      seen: -1,
      dropUntil: 0,
      ring,
      bubble,
      cur: [-10, -10],
      at: [-10, -10],
      flags: F_ALIVE,
      dir: 0,
      fellAt: -1,
    };
  }

  /** The map feature on tile (x, y), if any: a belt, a teleporter or a lava pit (animated in frame). */
  addFeat(x: number, y: number) {
    const code = this.feats[y * this.w + x];
    const belt = beltDir(code),
      pair = portalPair(code);
    let feat: Feat | null = null;
    if (belt >= 0) {
      feat = { sprite: new Sprite(this.tex.belt[0]), kind: 'belt', pair: 0 };
      feat.sprite.rotation = BELT_ROT[belt];
    } else if (pair >= 0)
      feat = { sprite: new Sprite(this.tex.portal[pair][0]), kind: 'portal', pair };
    else if (code === LAVA) feat = { sprite: new Sprite(this.tex.lava[0]), kind: 'lava', pair: 0 };
    if (!feat) return;
    feat.sprite.anchor.set(0.5);
    feat.sprite.position.set(x * T + T / 2, y * T + T / 2);
    this.featL.addChild(feat.sprite);
    this.featSprites.push(feat);
  }

  drawTile(i: number) {
    const s = this.tileSprites[i];
    if (!s) return;
    const code = this.tiles[i];
    const item = itemOf(code);
    s.texture =
      code === PILLAR
        ? this.tex.pillar
        : code === CRATE
          ? this.tex.crate
          : item
            ? this.tex.items.get(item)!
            : Texture.EMPTY;
  }

  setTiles(str: string) {
    const t = decodeTiles(str);
    if (t.length !== this.tiles.length) return;
    this.tiles = t;
    if (this.tileSprites.length) for (let i = 0; i < t.length; i++) this.drawTile(i);
  }

  /** A tick from the server: the arena as it was at `stamp` (the server's clock). */
  push(t: ArenaTick, stamp: number) {
    if (!this.tileSprites.length) {
      this.pending.push({ t, stamp });
      if (this.pending.length > 5) this.pending.shift();
      return;
    }
    if (t.full) this.setTiles(t.full);
    for (const [i, code] of t.d) {
      const was = this.tiles[i];
      this.tiles[i] = code;
      this.drawTile(i);
      if (was === CRATE && code !== PILLAR) this.debris(i % this.w, Math.floor(i / this.w));
    }
    const dt = Math.max(0.001, (stamp - this.stamp) / 1000);
    t.p.forEach((row: PlayerRow, j) => {
      const b = this.bombers[j];
      if (!b) return;
      const pos: [number, number] = [row[0] / 100, row[1] / 100];
      // first tick, or a jump (a teleporter): no gliding there
      const jump = b.cur[0] < -5 || Math.abs(pos[0] - b.cur[0]) + Math.abs(pos[1] - b.cur[1]) > 1.5;
      const ghost = !!(row[3] & F_GHOST);
      const [move, stick] = unpackGo(row[4] ?? 0);
      this.walkers.set(
        j,
        {
          x: pos[0],
          y: pos[1],
          move,
          stick,
          v: (row[5] ?? 0) / 10,
          alive: !!(row[3] & F_ALIVE),
          ghost,
          // (never faster than a ghost floats: a lost tick must not fling it away)
          vx: ghost && !jump ? clampV((pos[0] - b.cur[0]) / dt) : 0,
          vy: ghost && !jump ? clampV((pos[1] - b.cur[1]) / dt) : 0,
        },
        stamp,
        { jump },
      );
      b.cur = pos;
      b.flags = row[3];
      b.dir = row[2];
    });
    this.stamp = stamp;
    const seen = new Set<number>();
    for (const [id, x, y, , left, kind] of t.b) {
      seen.add(id);
      let s = this.bombSprites.get(id);
      if (!s) {
        s = new Sprite(this.tex.bomb[0]);
        s.anchor.set(0.5);
        // a new bomb: whoever stands on its tile just dropped it (arms down)
        const dropper = this.bombers.find(
          (b) =>
            b.flags & F_ALIVE &&
            Math.round(b.cur[0]) === Math.round(x / 100) &&
            Math.round(b.cur[1]) === Math.round(y / 100),
        );
        if (dropper) dropper.dropUntil = this.clock + 0.3;
        this.bombL.addChild(s);
        this.bombSprites.set(id, s);
      }
      s.position.set((x / 100) * T + T / 2, (y / 100) * T + T / 2);
      Object.assign(s, { tx: Math.round(x / 100), ty: Math.round(y / 100) });
      (s as Sprite & { left?: number }).left = left;
      (s as Sprite & { nuke?: boolean }).nuke = kind === 1;
    }
    for (const [id, s] of this.bombSprites) {
      if (seen.has(id)) continue;
      s.destroy();
      this.bombSprites.delete(id);
    }
    const lit = new Set<number>();
    for (const [i, shape] of t.f) {
      lit.add(i);
      let s = this.flameSprites.get(i);
      if (!s) {
        s = new Sprite(Texture.EMPTY);
        s.position.set((i % this.w) * T, Math.floor(i / this.w) * T);
        this.flameL.addChild(s);
        this.flameSprites.set(i, s);
      }
      (s as Sprite & { shape?: number }).shape = shape;
    }
    for (const [i, s] of this.flameSprites) {
      if (lit.has(i)) continue;
      s.destroy();
      this.flameSprites.delete(i);
    }
  }

  // ------------------------------------------------------------------ effects

  burst(x: number, y: number, n: number, colors: number[], speed: number, size = 2) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random());
      const life = 0.3 + Math.random() * 0.4;
      this.particles.push({
        x: x * T + T / 2,
        y: y * T + T / 2,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life,
        max: life,
        color: colors[i % colors.length],
        size,
      });
    }
  }

  /** Shows what happened in the arena (the sounds and the texts are the screen's). */
  show(fx: ArenaFx) {
    if (fx.e === 'boom') {
      if (fx.nuke) this.nuke(fx.x, fx.y, fx.range ?? 2);
      else this.boom(fx.x, fx.y);
    } else if (fx.e === 'warp') {
      const pair = Math.max(0, portalPair(this.feats[fx.to[1] * this.w + fx.to[0]]));
      this.warp(fx.from, fx.to, hex(PORTAL_COLORS[pair] ?? '#5ff3ff'));
    } else if (fx.e === 'out') {
      if (fx.how === 'lava') this.fall(fx.pid);
      else this.poof(fx.pid);
    } else if (fx.e === 'pickup') this.sparkle(fx.x, fx.y);
    else if (fx.e === 'pop') {
      const b = this.bomber(fx.pid);
      if (b) this.sparkle(b.cur[0], b.cur[1], 0xbfffff);
    } else if (fx.e === 'gift') this.sparkle(fx.x, fx.y, 0xd0a0ff);
    else if (fx.e === 'chain') this.shake.add(1);
  }

  bomber(pid: string): Bomber | undefined {
    return this.bombers.find((b) => b.look.pid === pid);
  }

  boom(x: number, y: number) {
    this.shake.add(0.6);
    this.burst(x, y, 14, [0xffd23f, 0xff8a3d, 0xff5a1c, 0xffffff], 90);
  }

  /** A nuke: a white flash, a big shake, fire everywhere and a mushroom cloud for a moment. */
  nuke(x: number, y: number, range: number) {
    if (!this.tileSprites.length) {
      // not drawn yet (the textures come with build): as soon as it is
      this.ready.then(() => !this.destroyed && this.nuke(x, y, range));
      return;
    }
    this.shake.add(1.6);
    this.flashT = 0.25;
    this.burst(x, y, 40, [0xfff2a0, 0xffb02c, 0xff5a1c, 0xffffff, 0xc8b8a8], 160 + range * 20, 3);
    const sprite = new Sprite(this.tex.mushroom);
    sprite.anchor.set(0.5, 1);
    sprite.position.set(x * T + T / 2, y * T + T);
    this.cloudL.addChild(sprite);
    this.clouds.push({ sprite, born: this.clock, size: 0.8 + Math.max(0, range - 2) * 0.25 });
  }

  /** Through a teleporter: sparkles where the player went in and where they came out. */
  warp(from: [number, number], to: [number, number], color = 0x5ff3ff) {
    this.burst(from[0], from[1], 12, [color, 0xffffff], 50, 2);
    this.burst(to[0], to[1], 16, [color, 0xffffff], 70, 2);
  }

  /** Fell into lava: the bomber sinks and glows (frame), sparks fly. */
  fall(pid: string) {
    const b = this.bomber(pid);
    if (!b) return;
    b.fellAt = this.clock;
    this.burst(b.cur[0], b.cur[1], 16, [0xff8a2c, 0xffc24a, 0xb8260c], 55, 2);
  }

  debris(x: number, y: number) {
    this.burst(x, y, 8, [0xb0702e, 0x6a3a16, 0xd08c42], 60, 2);
  }

  poof(pid: string) {
    const b = this.bomber(pid);
    if (!b) return;
    this.burst(b.cur[0], b.cur[1], 18, [0xffffff, 0xdddddd, hex(b.look.color)], 70, 3);
  }

  /** Shows a DOM element (an emote) over the head of a bomber or ghost for `ms`; false: not in this arena. */
  attach(pid: string, el: HTMLElement, ms: number): boolean {
    const b = this.bomber(pid);
    if (!b || !(b.flags & (F_ALIVE | F_GHOST)) || b.cur[0] < -5) return false;
    // one emote per head: a new one replaces the old one
    for (const a of this.attached) if (a.pid === pid) a.until = 0;
    this.attached.push({ el, pid, until: performance.now() + ms });
    return true;
  }

  sparkle(x: number, y: number, color = 0xffe14d) {
    this.burst(x, y, 10, [color, 0xffffff], 50, 1);
  }

  /** Screen position (0…1) of a tile, for DOM labels over the stage. */
  rel(x: number, y: number): [number, number] {
    return [(x + 0.5) / this.w, (y + 0.5) / this.h];
  }

  // ------------------------------------------------------------------ every frame

  override frame(dt: number) {
    this.clock += dt;
    const blink = Math.floor(this.clock * 10) % 2 === 0;
    this.bombers.forEach((b, j) => {
      const at = this.walkers.get(j);
      const x = at?.x ?? b.cur[0];
      const y = at?.y ?? b.cur[1];
      b.at = [x, y];
      const alive = !!(b.flags & F_ALIVE);
      // falling into lava: shown sinking until it's over, then (maybe) the ghost
      const fall = b.fellAt >= 0 ? (this.clock - b.fellAt) / FALL_S : 1;
      const falling = !alive && fall < 1;
      const ghost = !!(b.flags & F_GHOST) && !falling;
      const visible = b.cur[0] > -5 && (alive || ghost || falling);
      b.sprite.visible = visible && !(b.flags & F_GRACE && blink);
      b.ring.visible = visible && alive;
      b.bubble.visible = visible && alive && !!(b.flags & F_BUBBLE);
      const sx = x * T + T / 2;
      const bob = ghost ? Math.sin(this.clock * 4 + b.look.pid.length) * 2 - 4 : 0;
      const sy = y * T + T / 2 + 6 + bob;
      b.sprite.position.set(sx, sy - 1);
      // the avatar walks, puts a bomb down (both hands in front) or stands; it faces where it
      // goes – directions: 0 down (front), 1 left, 2 up (back), 3 right (the side view faces right)
      const walking = !!(b.flags & F_MOVING) && alive;
      const av = b.look.avatar;
      av.set({
        view: b.dir === 2 ? 'back' : b.dir === 0 ? 'front' : 'side',
        mirror: b.dir === 1,
        clip: this.clock < b.dropUntil ? 'hold' : walking ? 'walk' : 'idle',
        t: this.clock + b.look.pid.length * 0.1,
        speed: 1.3,
      });
      if (av.version !== b.seen) {
        b.seen = av.version;
        b.tex.source.update();
      }
      b.sprite.alpha = ghost ? 0.45 : 1;
      b.sprite.tint = b.flags & F_CURSE && blink ? 0xff80ff : 0xffffff;
      b.sprite.scale.set(AVATAR_SCALE);
      if (falling) {
        // sink into the pit: smaller, lower, glowing orange
        b.sprite.scale.set(AVATAR_SCALE * (1 - fall * 0.85));
        b.sprite.position.set(sx, sy - 1 - 6 * (1 - fall) + fall * 4);
        b.sprite.tint = 0xff8040;
        b.sprite.alpha = 1 - fall * 0.6;
      }
      b.ring.position.set(sx, y * T + T / 2 + 6);
      b.bubble.position.set(sx, sy);
      b.sprite.zIndex = sy + (ghost ? 1000 : 0);
    });
    this.playerL.sortableChildren = true;
    // emotes over the heads follow their bomber (in % of the stage, like the labels)
    if (this.attached.length) {
      const now = performance.now();
      this.attached = this.attached.filter((a) => {
        const b = this.bomber(a.pid);
        if (now > a.until || !b || !a.el.isConnected) {
          a.el.remove();
          return false;
        }
        const x = b.at[0];
        const y = b.at[1] - (b.flags & F_GHOST ? 0.3 : 0);
        a.el.style.left = `${((x + 0.5) / this.w) * 100}%`;
        // (the top row: kept inside the stage, which clips)
        const box = a.el.parentElement?.clientHeight || 1;
        a.el.style.top = `${Math.max(((y + 0.5 - 0.9) / this.h) * 100, (a.el.offsetHeight / box) * 100)}%`;
        return true;
      });
    }
    for (const s of this.bombSprites.values()) {
      const left = (s as Sprite & { left?: number }).left ?? 25;
      const hot = left <= 6;
      const pulse = 1 + Math.sin(this.clock * (hot ? 30 : 12)) * (hot ? 0.12 : 0.06);
      s.scale.set(pulse);
      s.texture = this.tex.bomb[(hot ? 2 : 0) + (blink ? 1 : 0)];
    }
    for (const s of this.bombSprites.values())
      if ((s as Sprite & { nuke?: boolean }).nuke) {
        const left = (s as Sprite & { left?: number }).left ?? 25;
        s.texture = this.tex.nuke[(left <= 6 ? 2 : 0) + (blink ? 1 : 0)];
      }
    // the map features: belts run, teleporters glow, lava bubbles
    const beltF = Math.floor(this.clock * 10) % 4;
    const glow = Math.floor(this.clock * 3) % 2;
    const lavaF = Math.floor(this.clock * 4) % 3;
    for (const ft of this.featSprites) {
      if (ft.kind === 'belt') ft.sprite.texture = this.tex.belt[beltF];
      else if (ft.kind === 'portal') ft.sprite.texture = this.tex.portal[ft.pair][glow];
      else ft.sprite.texture = this.tex.lava[lavaF];
    }
    // the mushroom clouds rise, grow and fade
    this.clouds = this.clouds.filter((c) => {
      const age = (this.clock - c.born) / CLOUD_S;
      if (age >= 1) {
        c.sprite.destroy();
        return false;
      }
      const grow = Math.min(1, age * 4);
      c.sprite.scale.set(c.size * (0.35 + 0.65 * grow), c.size * (0.2 + 0.8 * grow));
      c.sprite.alpha = age < 0.6 ? 1 : 1 - (age - 0.6) / 0.4;
      return true;
    });
    this.flashT = Math.max(0, this.flashT - dt);
    this.flash.alpha = this.flashT * 2.4;
    const f = Math.floor(this.clock * 16) % 2;
    for (const s of this.flameSprites.values()) {
      const shape = (s as Sprite & { shape?: number }).shape ?? 4;
      const kind = shape & 4 || (shape & 1 && shape & 2) ? 'c' : shape & 1 ? 'h' : 'v';
      s.texture = this.tex.flame[kind][f];
    }
    // particles
    this.fx.clear();
    this.particles = this.particles.filter((p) => {
      p.life -= dt;
      if (p.life <= 0) return false;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.9;
      p.vy *= 0.9;
      this.fx
        .rect(Math.round(p.x), Math.round(p.y), p.size, p.size)
        .fill({ color: p.color, alpha: Math.min(1, (p.life / p.max) * 1.5) });
      return true;
    });
    // shake (whole pixels: the arena stays crisp)
    const o = this.shake.update(dt);
    this.world.position.set(Math.round(o.x * SHAKE_PX), Math.round(o.y * SHAKE_PX));
  }

  override destroy() {
    for (const a of this.attached) a.el.remove();
    super.destroy();
  }
}
