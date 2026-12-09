/**
 * One arena of Bombenstimmung on the TV (PixiJS, 16 px per tile, scaled up pixelated). The TV
 * gets every tick (30 per second): tiles as diffs, all players, bombs and flames. Players are
 * drawn one tick behind, interpolated between the last two ticks, so the movement stays smooth.
 * With two arenas there are two stages side by side.
 */
import { Application, Container, Graphics, Sprite, Texture, TextureSource } from '/vendor/pixi.mjs';
import {
  decodeTiles, itemOf, CRATE, F_ALIVE, F_BUBBLE, F_CURSE, F_GHOST, F_GRACE, ITEMS, PILLAR, TICK_MS,
  type ArenaTick, type ItemKind, type PlayerRow,
} from '/shared/games/blast.js';
import { bombCanvas, crateCanvas, flameCanvas, floorCanvas, itemCanvas, paintBomber, pillarCanvas, BOMBER_H, BOMBER_W, T, THEMES } from './sprites.js';

export interface Look {
  pid: string;
  color: string;
  /** the face (pixel.ts faceEl) – it may still be loading */
  face: HTMLCanvasElement;
}

interface Bomber {
  look: Look;
  sprite: Sprite;
  front: HTMLCanvasElement;
  back: HTMLCanvasElement;
  texFront: Texture;
  texBack: Texture;
  ring: Graphics;
  bubble: Graphics;
  prev: [number, number];
  cur: [number, number];
  flags: number;
  dir: number;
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

const hex = (c: string) => parseInt((c || '#ffffff').replace('#', '').slice(0, 6), 16) || 0xffffff;

export class BlastStage {
  app = new Application();
  ready: Promise<void>;
  destroyed = false;
  w: number;
  h: number;
  tiles: Uint8Array;
  theme: number;
  world = new Container();
  floorL = new Container();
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
    pillar: Texture; crate: Texture; items: Map<ItemKind, Texture>; bomb: Texture[]; flame: Record<'c' | 'h' | 'v', Texture[]>;
  };
  tickAt = 0;
  shake = 0;
  clock = 0;
  pending: ArenaTick[] = [];
  faceTimers: ReturnType<typeof setTimeout>[] = [];
  /** the textures this stage made (destroyed with it – never Texture.EMPTY, the stages share it) */
  owned: Texture[] = [];

  constructor(parent: HTMLElement, { w, h, tiles, theme, looks }: { w: number; h: number; tiles: string; theme: number; looks: Look[] }) {
    this.w = w;
    this.h = h;
    this.tiles = decodeTiles(tiles);
    this.theme = theme;
    TextureSource.defaultOptions.scaleMode = 'nearest';
    this.ready = this.app.init({ width: w * T, height: h * T, background: 0x111111, antialias: false, resolution: 1, roundPixels: true, preference: 'webgl' }).then(() => {
      if (this.destroyed) return;
      const cv = this.app.canvas;
      cv.classList.add('bl-canvas');
      parent.append(cv);
      this.build(looks);
      for (const t of this.pending.splice(0)) this.push(t);
      this.app.ticker.add((tk) => this.frame(tk.deltaMS / 1000));
    });
  }

  build(looks: Look[]) {
    const th = THEMES[this.theme] ?? THEMES[0];
    const floors = [0, 1].map((v) => Texture.from(floorCanvas(th, v)));
    this.tex = {
      pillar: Texture.from(pillarCanvas(th)),
      crate: Texture.from(crateCanvas()),
      items: new Map(ITEMS.map((k) => [k, Texture.from(itemCanvas(k))])),
      bomb: [bombCanvas(false, false), bombCanvas(true, false), bombCanvas(false, true), bombCanvas(true, true)].map((c) => Texture.from(c)),
      flame: { c: [0, 1].map((f) => Texture.from(flameCanvas('c', f))), h: [0, 1].map((f) => Texture.from(flameCanvas('h', f))), v: [0, 1].map((f) => Texture.from(flameCanvas('v', f))) },
    };
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const f = new Sprite(floors[(x + y) % 2]);
        f.position.set(x * T, y * T);
        this.floorL.addChild(f);
        const s = new Sprite(Texture.EMPTY);
        s.position.set(x * T, y * T);
        this.tileSprites.push(s);
        this.tileL.addChild(s);
      }
    }
    for (let i = 0; i < this.tiles.length; i++) this.drawTile(i);
    this.owned.push(...floors, this.tex.pillar, this.tex.crate, ...this.tex.items.values(), ...this.tex.bomb, ...this.tex.flame.c, ...this.tex.flame.h, ...this.tex.flame.v);
    this.world.addChild(this.floorL, this.tileL, this.flameL, this.bombL, this.playerL, this.fx);
    this.app.stage.addChild(this.world);
    this.bombers = looks.map((look) => this.makeBomber(look));
    // the faces load asynchronously: paint the bombers again a little later
    for (const ms of [300, 1200, 3000]) this.faceTimers.push(setTimeout(() => this.repaint(), ms));
  }

  makeBomber(look: Look): Bomber {
    const front = document.createElement('canvas');
    const back = document.createElement('canvas');
    paintBomber(front, look.color, look.face, false);
    paintBomber(back, look.color, look.face, true);
    const texFront = Texture.from(front);
    const texBack = Texture.from(back);
    this.owned.push(texFront, texBack);
    const sprite = new Sprite(texFront);
    sprite.anchor.set(0.5, 1);
    const ring = new Graphics().ellipse(0, 0, 7, 3).fill({ color: hex(look.color), alpha: 0.85 });
    const bubble = new Graphics().circle(0, -10, 11).stroke({ color: 0xbfffff, width: 1, alpha: 0.9 }).circle(0, -10, 11).fill({ color: 0x80ffff, alpha: 0.15 });
    bubble.visible = false;
    this.playerL.addChild(ring, sprite, bubble);
    return { look, sprite, front, back, texFront, texBack, ring, bubble, prev: [-10, -10], cur: [-10, -10], flags: F_ALIVE, dir: 0 };
  }

  repaint() {
    if (this.destroyed) return;
    for (const b of this.bombers) {
      paintBomber(b.front, b.look.color, b.look.face, false);
      b.texFront.source.update();
    }
  }

  drawTile(i: number) {
    const s = this.tileSprites[i];
    if (!s) return;
    const code = this.tiles[i];
    const item = itemOf(code);
    s.texture = code === PILLAR ? this.tex.pillar : code === CRATE ? this.tex.crate : item ? this.tex.items.get(item)! : Texture.EMPTY;
  }

  setTiles(str: string) {
    const t = decodeTiles(str);
    if (t.length !== this.tiles.length) return;
    this.tiles = t;
    if (this.tileSprites.length) for (let i = 0; i < t.length; i++) this.drawTile(i);
  }

  /** A tick from the server. */
  push(t: ArenaTick) {
    if (!this.tileSprites.length) {
      this.pending.push(t);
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
    t.p.forEach((row: PlayerRow, j) => {
      const b = this.bombers[j];
      if (!b) return;
      const pos: [number, number] = [row[0] / 100, row[1] / 100];
      // first tick (or a jump): no interpolation
      b.prev = b.cur[0] < -5 ? pos : b.cur;
      b.cur = pos;
      b.flags = row[3];
      b.dir = row[2];
    });
    const seen = new Set<number>();
    for (const [id, x, y, , left] of t.b) {
      seen.add(id);
      let s = this.bombSprites.get(id);
      if (!s) {
        s = new Sprite(this.tex.bomb[0]);
        s.anchor.set(0.5);
        this.bombL.addChild(s);
        this.bombSprites.set(id, s);
      }
      s.position.set((x / 100) * T + T / 2, (y / 100) * T + T / 2);
      (s as Sprite & { left?: number }).left = left;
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
    this.tickAt = performance.now();
  }

  // ------------------------------------------------------------------ effects

  burst(x: number, y: number, n: number, colors: number[], speed: number, size = 2) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random());
      const life = 0.3 + Math.random() * 0.4;
      this.particles.push({ x: x * T + T / 2, y: y * T + T / 2, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life, max: life, color: colors[i % colors.length], size });
    }
  }

  boom(x: number, y: number) {
    this.shake = Math.min(6, this.shake + 2.5);
    this.burst(x, y, 14, [0xffd23f, 0xff8a3d, 0xff5a1c, 0xffffff], 90);
  }

  debris(x: number, y: number) {
    this.burst(x, y, 8, [0xb0702e, 0x6a3a16, 0xd08c42], 60, 2);
  }

  poof(pid: string) {
    const b = this.bombers.find((x) => x.look.pid === pid);
    if (!b) return;
    this.burst(b.cur[0], b.cur[1], 18, [0xffffff, 0xdddddd, hex(b.look.color)], 70, 3);
  }

  sparkle(x: number, y: number, color = 0xffe14d) {
    this.burst(x, y, 10, [color, 0xffffff], 50, 1);
  }

  /** Screen position (0…1) of a tile, for DOM labels over the stage. */
  rel(x: number, y: number): [number, number] {
    return [(x + 0.5) / this.w, (y + 0.5) / this.h];
  }

  // ------------------------------------------------------------------ every frame

  frame(dt: number) {
    this.clock += dt;
    const k = Math.min(1, (performance.now() - this.tickAt) / TICK_MS);
    const blink = Math.floor(this.clock * 10) % 2 === 0;
    for (const b of this.bombers) {
      const x = b.prev[0] + (b.cur[0] - b.prev[0]) * k;
      const y = b.prev[1] + (b.cur[1] - b.prev[1]) * k;
      const alive = !!(b.flags & F_ALIVE);
      const ghost = !!(b.flags & F_GHOST);
      const visible = b.cur[0] > -5 && (alive || ghost);
      b.sprite.visible = visible && !(b.flags & F_GRACE && blink);
      b.ring.visible = visible && alive;
      b.bubble.visible = visible && alive && !!(b.flags & F_BUBBLE);
      const sx = x * T + T / 2;
      const bob = ghost ? Math.sin(this.clock * 4 + b.look.pid.length) * 2 - 4 : 0;
      const sy = y * T + T / 2 + 6 + bob;
      b.sprite.position.set(sx, sy);
      b.sprite.texture = b.dir === 2 ? b.texBack : b.texFront;
      b.sprite.alpha = ghost ? 0.45 : 1;
      b.sprite.tint = b.flags & F_CURSE && blink ? 0xff80ff : 0xffffff;
      b.ring.position.set(sx, y * T + T / 2 + 6);
      b.bubble.position.set(sx, sy);
      b.sprite.zIndex = sy + (ghost ? 1000 : 0);
    }
    this.playerL.sortableChildren = true;
    for (const s of this.bombSprites.values()) {
      const left = (s as Sprite & { left?: number }).left ?? 25;
      const hot = left <= 6;
      const pulse = 1 + Math.sin(this.clock * (hot ? 30 : 12)) * (hot ? 0.12 : 0.06);
      s.scale.set(pulse);
      s.texture = this.tex.bomb[(hot ? 2 : 0) + (blink ? 1 : 0)];
    }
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
      this.fx.rect(Math.round(p.x), Math.round(p.y), p.size, p.size).fill({ color: p.color, alpha: Math.min(1, (p.life / p.max) * 1.5) });
      return true;
    });
    // shake
    if (this.shake > 0) {
      this.world.position.set(Math.round((Math.random() - 0.5) * this.shake), Math.round((Math.random() - 0.5) * this.shake));
      this.shake = Math.max(0, this.shake - dt * 18);
    } else this.world.position.set(0, 0);
  }

  destroy() {
    this.destroyed = true;
    for (const t of this.faceTimers) clearTimeout(t);
    this.ready.then(() => {
      this.app.destroy(true, { children: true });
      for (const t of this.owned) t.destroy(true);
    });
  }
}

export { BOMBER_W, BOMBER_H };
