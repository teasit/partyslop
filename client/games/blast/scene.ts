/**
 * One arena of Bombenstimmung (PixiJS, 16 px per tile, scaled up pixelated). The TV gets every
 * tick (30 per second): tiles as diffs, all players, bombs and flames. Players are drawn where
 * they are NOW: a tick says where they are going, and the stage walks them on by its age (coast;
 * Predictor, /js/common/predict.js), so they steer by a picture that is true, not by one from
 * 80 ms ago. With two arenas there are two stages side by side. A phone draws its arena with the
 * same stage and a camera (phoneview.tsx).
 *
 * What stands still is not drawn in every frame: floor, pillars and crates are a painted canvas under
 * the transparent stage (ground.ts), only a tile that changes is painted again. The rest are a
 * hundred or two sprites of one atlas (and the avatars): one draw call.
 */
import type { AvatarSprite } from '/js/common/pixel.js';
import { HeadEmotes } from '/js/common/head-emotes.js';
import { Shake } from '/js/common/shake.js';

/** the avatars at a quarter of their canvas: about one tile wide (the stage renders at 4×) */
const AVATAR_SCALE = 0.25;
import { Container, Graphics, Sprite, Texture } from '/vendor/pixi.mjs';
import { Atlas } from '/js/common/atlas.js';
import { avatarTexture } from '/js/common/avatar-texture.js';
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
import type { Emote } from '/shared/protocol.js';
import { Predictor } from '/js/common/predict.js';

/** A player on the wire, and what moves them on. */
interface Walking extends Walker {
  alive: boolean;
  ghost: boolean;
  /** a ghost's speed as the last two ticks showed it (tiles per second) */
  vx: number;
  vy: number;
}
import { covers, Ground } from './ground.js';
import {
  beltCanvas,
  bombCanvas,
  canvasOf,
  flameCanvas,
  itemCanvas,
  lavaCanvas,
  mushroomCanvas,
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
  /** the player's avatar (faces and items load late: it repaints itself) */
  avatar: AvatarSprite;
}

export interface Bomber {
  look: Look;
  sprite: Sprite;
  /** clock time until which the bomber shows the "drop a bomb" pose */
  dropUntil: number;
  ring: Graphics;
  bubble: Graphics;
  /** where the last tick had them */
  cur: [number, number];
  /** where they are drawn (walked on to now) */
  at: [number, number];
  /** how far in front (the lower on the screen, the more) */
  z: number;
  flags: number;
  dir: number;
  /** clock time it fell into lava (-1: didn't) */
  fellAt: number;
}

interface Bomb {
  sprite: Sprite;
  /** the tile it lies on */
  tx: number;
  ty: number;
  /** ticks until it goes off */
  left: number;
  nuke: boolean;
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
  sprite: Sprite;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
}

/** a ghost between two ticks: never faster than a ghost floats */
const clampV = (v: number) => Math.max(-GHOST_SPEED, Math.min(GHOST_SPEED, v));

/** a white dot: the particles and the flash are this one, tinted and stretched */
const DOT = 4;

const hex = (c: string) => parseInt((c || '#ffffff').replace('#', '').slice(0, 6), 16) || 0xffffff;

export class BlastStage extends Stage2D {
  w: number;
  h: number;
  tiles: Uint8Array;
  feats: Uint8Array;
  theme: Theme;
  /** floor, pillars and crates: under the stage */
  ground: Ground;
  /** (its own render group: the shake and the phone's camera move it without a new upload) */
  world = new Container({ isRenderGroup: true });
  featL = new Container();
  itemL = new Container();
  cloudL = new Container();
  /** the white flash of a nuke */
  flash = new Sprite(Texture.EMPTY);
  flashT = 0;
  /** the map features by tile */
  feat = new Map<number, Feat>();
  clouds: Cloud[] = [];
  bombL = new Container();
  flameL = new Container();
  playerL = new Container();
  fxL = new Container();
  itemSprites = new Map<number, Sprite>();
  bombs = new Map<number, Bomb>();
  flames = new Map<number, { sprite: Sprite; shape: number }>();
  bombers: Bomber[] = [];
  /** the bombers from back to front */
  depth: Bomber[] = [];
  particles: Particle[] = [];
  /** particles that are over, for the next burst */
  spare: Sprite[] = [];
  /** the scene is there (ticks before that wait in `pending`) */
  built = false;
  atlas: Atlas | null = null;
  tex = {} as {
    dot: Texture;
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
  /** how far the shake has moved the arena (stage pixels) */
  shaken: [number, number] = [0, 0];
  clock = 0;
  pending: { t: ArenaTick; stamp: number }[] = [];
  looks: Look[];
  /** emotes over the heads */
  heads = new HeadEmotes();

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
      // (black: a see-through canvas is cleared to its colour, and that is added to the ground)
      transparent: true,
      cls: 'bl-canvas',
      // 4×: the avatars keep their pixels (the tiles are nearest-scaled pixel art anyway)
      resolution: 4,
      // (fewer than 2×: no faces left)
      minResolution: 2,
    });
    this.w = w;
    this.h = h;
    this.tiles = decodeTiles(tiles);
    this.feats = feats ? decodeTiles(feats) : new Uint8Array(w * h);
    this.theme = theme;
    this.ground = new Ground(parent, theme, w, h, this.tiles);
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
    for (const b of this.bombs.values()) if (b.tx === x && b.ty === y) return false;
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
    // the pictures, all on one texture
    const pics: HTMLCanvasElement[] = [];
    const pic = (c: HTMLCanvasElement) => (pics.push(c), c);
    const bombs = (nuke: boolean) =>
      [
        [false, false],
        [true, false],
        [false, true],
        [true, true],
      ].map(([lit, hot]) => pic(bombCanvas(lit, hot, nuke)));
    const c = {
      dot: pic(
        canvasOf(DOT, DOT, (g) => {
          g.fillStyle = '#fff';
          g.fillRect(0, 0, DOT, DOT);
        }),
      ),
      items: ITEMS.map((k) => [k, pic(itemCanvas(k))] as const),
      bomb: bombs(false),
      nuke: bombs(true),
      flame: (['c', 'h', 'v'] as const).map((k) => [0, 1].map((f) => pic(flameCanvas(k, f)))),
      belt: [0, 1, 2, 3].map((f) => pic(beltCanvas(f))),
      portal: [0, 1, 2, 3].map((pair) => [0, 1].map((f) => pic(portalCanvas(pair, f)))),
      lava: [0, 1, 2].map((f) => pic(lavaCanvas(f))),
      mushroom: pic(mushroomCanvas()),
    };
    const atlas = (this.atlas = new Atlas(pics));
    const of = (x: HTMLCanvasElement) => atlas.of(x);
    this.tex = {
      dot: of(c.dot),
      items: new Map(c.items.map(([k, x]) => [k, of(x)])),
      bomb: c.bomb.map(of),
      nuke: c.nuke.map(of),
      flame: { c: c.flame[0].map(of), h: c.flame[1].map(of), v: c.flame[2].map(of) },
      belt: c.belt.map(of),
      portal: c.portal.map((x) => x.map(of)),
      lava: c.lava.map(of),
      mushroom: of(c.mushroom),
    };
    for (let i = 0; i < this.feats.length; i++) this.addFeat(i);
    this.built = true;
    for (let i = 0; i < this.tiles.length; i++) this.drawTile(i);
    this.flash.texture = this.tex.dot;
    this.flash.setSize(this.w * T, this.h * T);
    this.flash.visible = false;
    this.world.addChild(
      this.featL,
      this.itemL,
      this.flameL,
      this.bombL,
      this.playerL,
      this.fxL,
      this.cloudL,
      this.flash,
    );
    this.app.stage.addChild(this.world);
    this.bombers = looks.map((look) => this.makeBomber(look));
    this.depth = [...this.bombers];
  }

  /**
   * A player: their real avatar (the 4× resolution of the stage keeps its pixels), a quarter of
   * its size – one tile wide, the head over the tile above.
   */
  makeBomber(look: Look): Bomber {
    const sprite = new Sprite(avatarTexture(look.avatar));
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
      dropUntil: 0,
      ring,
      bubble,
      cur: [-10, -10],
      at: [-10, -10],
      z: 0,
      flags: F_ALIVE,
      dir: 0,
      fellAt: -1,
    };
  }

  /** The map feature on tile `i`, if any: a belt, a teleporter or a lava pit (animated in frame). */
  addFeat(i: number) {
    const code = this.feats[i];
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
    feat.sprite.position.set((i % this.w) * T + T / 2, Math.floor(i / this.w) * T + T / 2);
    this.featL.addChild(feat.sprite);
    this.feat.set(i, feat);
  }

  /** Tile `i` as it is now: painted on the ground, an item as a sprite over the map feature. */
  drawTile(i: number) {
    const code = this.tiles[i];
    this.ground.tile(i, code);
    if (!this.built) return;
    // (a pillar or crate hides the feature under it)
    const feat = this.feat.get(i);
    if (feat) feat.sprite.visible = !covers(code);
    const item = itemOf(code);
    let s = this.itemSprites.get(i);
    if (!item) {
      s?.destroy();
      this.itemSprites.delete(i);
      return;
    }
    if (!s) {
      s = new Sprite();
      s.position.set((i % this.w) * T, Math.floor(i / this.w) * T);
      this.itemL.addChild(s);
      this.itemSprites.set(i, s);
    }
    s.texture = this.tex.items.get(item)!;
  }

  setTiles(str: string) {
    const t = decodeTiles(str);
    const was = this.tiles;
    if (t.length !== was.length) return;
    this.tiles = t;
    for (let i = 0; i < t.length; i++) if (t[i] !== was[i]) this.drawTile(i);
  }

  /** A tick from the server: the arena as it was at `stamp` (the server's clock). */
  push(t: ArenaTick, stamp: number) {
    if (!this.built) {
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
      const tx = Math.round(x / 100);
      const ty = Math.round(y / 100);
      let b = this.bombs.get(id);
      if (!b) {
        const sprite = new Sprite(this.tex.bomb[0]);
        sprite.anchor.set(0.5);
        // a new bomb: whoever stands on its tile just dropped it (arms down)
        const dropper = this.bombers.find(
          (o) => o.flags & F_ALIVE && Math.round(o.cur[0]) === tx && Math.round(o.cur[1]) === ty,
        );
        if (dropper) dropper.dropUntil = this.clock + 0.3;
        this.bombL.addChild(sprite);
        b = { sprite, tx, ty, left, nuke: kind === 1 };
        this.bombs.set(id, b);
      }
      b.sprite.position.set((x / 100) * T + T / 2, (y / 100) * T + T / 2);
      b.tx = tx;
      b.ty = ty;
      b.left = left;
    }
    for (const [id, b] of this.bombs) {
      if (seen.has(id)) continue;
      b.sprite.destroy();
      this.bombs.delete(id);
    }
    const lit = new Set<number>();
    for (const [i, shape] of t.f) {
      lit.add(i);
      const f = this.flames.get(i);
      if (f) {
        f.shape = shape;
        continue;
      }
      const sprite = new Sprite(this.tex.flame.c[0]);
      sprite.position.set((i % this.w) * T, Math.floor(i / this.w) * T);
      this.flameL.addChild(sprite);
      this.flames.set(i, { sprite, shape });
    }
    for (const [i, f] of this.flames) {
      if (lit.has(i)) continue;
      f.sprite.destroy();
      this.flames.delete(i);
    }
  }

  // ------------------------------------------------------------------ effects

  burst(x: number, y: number, n: number, colors: number[], speed: number, size = 2) {
    if (!this.built) {
      // (as soon as the pictures are there)
      this.ready.then(() => !this.destroyed && this.burst(x, y, n, colors, speed, size));
      return;
    }
    // (a slow device: half as many)
    const count = this.quality.lean ? Math.ceil(n / 2) : n;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random());
      const life = 0.3 + Math.random() * 0.4;
      let sprite = this.spare.pop();
      if (sprite) sprite.visible = true;
      else this.fxL.addChild((sprite = new Sprite(this.tex.dot)));
      sprite.tint = colors[i % colors.length];
      sprite.scale.set(size / DOT);
      this.particles.push({
        sprite,
        x: x * T + T / 2,
        y: y * T + T / 2,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life,
        max: life,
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
    if (!this.built) {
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

  /** Shows an emote over the head of a bomber or ghost (in `layer`); false: not in this arena. */
  emote(layer: HTMLElement, pid: string, emote: Emote): boolean {
    const b = this.bomber(pid);
    if (!b || !(b.flags & (F_ALIVE | F_GHOST)) || b.cur[0] < -5) return false;
    this.heads.show(layer, pid, emote);
    return true;
  }

  /** How high an emote is, in % of its layer: read once, a layout in every frame is dear. */
  emoteHeight(el: HTMLElement): number {
    let v = this.#emoteH.get(el);
    if (v === undefined) {
      v = (el.offsetHeight / (el.parentElement?.clientHeight || 1)) * 100;
      this.#emoteH.set(el, v);
    }
    return v;
  }
  #emoteH = new WeakMap<HTMLElement, number>();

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
      b.sprite.texture = avatarTexture(av);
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
      b.z = sy + (ghost ? 1000 : 0);
    });
    this.sort();
    // emotes over the heads follow their bomber (in % of the stage, like the labels)
    this.heads.update((pid, el) => {
      const b = this.bomber(pid);
      if (!b) return null;
      const x = b.at[0];
      const y = b.at[1] - (b.flags & F_GHOST ? 0.3 : 0);
      // (the top row: kept inside the stage, which clips)
      const top = Math.max(((y + 0.5 - 0.9) / this.h) * 100, this.emoteHeight(el));
      return [((x + 0.5) / this.w) * 100, top];
    });
    for (const b of this.bombs.values()) {
      const hot = b.left <= 6;
      const pulse = 1 + Math.sin(this.clock * (hot ? 30 : 12)) * (hot ? 0.12 : 0.06);
      b.sprite.scale.set(pulse);
      b.sprite.texture = (b.nuke ? this.tex.nuke : this.tex.bomb)[(hot ? 2 : 0) + (blink ? 1 : 0)];
    }
    // the map features: belts run, teleporters glow, lava bubbles
    const beltF = Math.floor(this.clock * 10) % 4;
    const glow = Math.floor(this.clock * 3) % 2;
    const lavaF = Math.floor(this.clock * 4) % 3;
    for (const ft of this.feat.values()) {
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
    // (not just see-through: a white layer over everything costs a weak graphics card a lot)
    this.flash.visible = this.flashT > 0;
    this.flash.alpha = this.flashT * 2.4;
    const f = Math.floor(this.clock * 16) % 2;
    for (const { sprite, shape } of this.flames.values()) {
      const kind = shape & 4 || (shape & 1 && shape & 2) ? 'c' : shape & 1 ? 'h' : 'v';
      sprite.texture = this.tex.flame[kind][f];
    }
    // particles
    let n = 0;
    for (const p of this.particles) {
      p.life -= dt;
      if (p.life <= 0) {
        p.sprite.visible = false;
        this.spare.push(p.sprite);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.9;
      p.vy *= 0.9;
      p.sprite.position.set(Math.round(p.x), Math.round(p.y));
      p.sprite.alpha = Math.min(1, (p.life / p.max) * 1.5);
      this.particles[n++] = p;
    }
    this.particles.length = n;
    // shake (whole pixels: the arena stays crisp)
    const o = this.shake.update(dt);
    this.shaken = [Math.round(o.x * SHAKE_PX), Math.round(o.y * SHAKE_PX)];
    this.ground.move(...this.shaken);
    this.placeWorld();
  }

  /** Where the arena is on the canvas: at the top left, but for the shake (the phone has a camera). */
  placeWorld() {
    this.world.position.set(...this.shaken);
  }

  /**
   * Puts the bombers in order, from back to front. Only when it changes: the graphics card gets
   * the whole list again for that (the rings and bubbles are at 0, under all of them).
   */
  sort() {
    const d = this.depth;
    for (let i = 1; i < d.length; i++)
      for (let k = i; k > 0 && d[k - 1].z > d[k].z; k--) [d[k - 1], d[k]] = [d[k], d[k - 1]];
    for (let i = 0; i < d.length; i++) d[i].sprite.zIndex = i + 1;
  }

  override destroy() {
    if (this.destroyed) return;
    this.heads.clear();
    this.ground.destroy();
    super.destroy();
    // (after the stage: its sprites use the atlas)
    this.ready.then(() => this.atlas?.destroy());
  }
}
