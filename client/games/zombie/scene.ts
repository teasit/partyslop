/**
 * The world of Zombie Überleben on the TV, as split screen: ONE PixiJS application (one WebGL
 * context) at 1536 × 864, cut into one view per survivor – 1 player: the whole screen, 2: side by
 * side, 3–4: a 2 × 2 grid (with 3, the fourth quarter shows the map). Every view has its own
 * camera that follows its survivor (a fallen one watches a teammate) and its own darkness at
 * night; they share the textures and the map, which is drawn once into a big canvas.
 *
 * The TV gets every tick (20 per second). Survivors and zombies are drawn one tick behind,
 * interpolated between the last two ticks.
 */
import { Application, Container, Graphics, Rectangle, Sprite, Texture, TextureSource } from '/vendor/pixi.mjs';
import {
  decodeTiles, itemAt, layoutOf, unpackAngle, CH, CW, P_ALIVE, P_DEAD, P_DOWN, P_HURT, P_MOVING, P_REVIVING, P_SWING, TICK_MS,
  Z_ATTACK, Z_HURT, Z_MOVING, ZOMBIES, ZOMBIE_DEFS, ITEMS,
  type ItemKind, type LootRow, type PlayerRow, type WorldTick, type ZombieKind,
} from '/shared/games/zombie.js';
import {
  darkCanvas, heldCanvas, itemCanvas, paintSurvivor, paintZombie, tileAtlas, vary,
  CHAR_FRAMES, CHAR_H, CHAR_W, MAP_COLORS, POSE_HIT, POSE_STAND, POSE_STEP_A, POSE_STEP_B, T,
} from './sprites.js';

export { CW, CH, layoutOf };

export interface Look {
  pid: string;
  color: string;
  /** the face (pixel.ts faceEl) – it may still be loading */
  face: HTMLCanvasElement;
}

interface Frames {
  base: Texture;
  /** [front, back][pose] */
  f: Texture[][];
}

interface SurvivorState {
  look: Look;
  sheet: HTMLCanvasElement;
  frames: Frames;
  prev: [number, number];
  cur: [number, number];
  ang: number;
  flags: number;
  hand: number;
  hp: number;
  /** the last tick row (the TV's HUD reads the bars from it) */
  row?: PlayerRow;
  /** when this survivor went down (performance.now, for the bleed-out clock on the TV) */
  downAt?: number;
}

interface ZombieState {
  kind: ZombieKind;
  prev: [number, number];
  cur: [number, number];
  ang: number;
  flags: number;
}

interface ViewSprites {
  body: Sprite;
  held: Sprite;
  ring: Graphics;
}

interface View {
  slot: number;
  rect: [number, number, number, number];
  zoom: number;
  root: Container;
  cam: Container;
  lootL: Container;
  entL: Container;
  fx: Graphics;
  dark: Sprite;
  survivors: ViewSprites[];
  zombies: Map<number, Sprite>;
  loot: Map<number, Sprite>;
  /** the camera centre (world tiles) */
  cx: number;
  cy: number;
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

interface Tracer {
  x: number;
  y: number;
  ex: number;
  ey: number;
  life: number;
}

const hex = (c: string) => parseInt((c || '#ffffff').replace('#', '').slice(0, 6), 16) || 0xffffff;

export class ZombieScene {
  app = new Application();
  ready: Promise<void>;
  destroyed = false;
  w: number;
  h: number;
  tiles: Uint8Array;
  looks: Look[];
  mapCanvas!: HTMLCanvasElement;
  mapTex!: Texture;
  miniCanvas!: HTMLCanvasElement;
  miniTex!: Texture;
  atlas: HTMLCanvasElement[] = [];
  survivors: SurvivorState[] = [];
  zombies = new Map<number, ZombieState>();
  loot: LootRow[] = [];
  lootTex = new Map<ItemKind, Texture>();
  heldTex = new Map<ItemKind, Texture>();
  zombieFrames = new Map<ZombieKind, Frames>();
  darkTex!: Texture;
  views: View[] = [];
  mini: { root: Container; sprite: Sprite; dots: Graphics; rect: [number, number, number, number] } | null = null;
  frameG = new Graphics();
  particles: Particle[] = [];
  tracers: Tracer[] = [];
  tickAt = 0;
  clock = 0;
  /** 0 day … 1 night (set by the TV screen), and what is drawn (eased) */
  night = 0;
  shownNight = 0;
  pending: WorldTick[] = [];
  faceTimers: ReturnType<typeof setTimeout>[] = [];
  owned: Texture[] = [];
  attached: { el: HTMLElement; pid: string; until: number }[] = [];
  /** the labels layer the attached elements live in (sized like the canvas) */
  labels: HTMLElement | null = null;

  constructor(parent: HTMLElement, { w, h, tiles, looks }: { w: number; h: number; tiles: string; looks: Look[] }) {
    this.w = w;
    this.h = h;
    this.tiles = decodeTiles(tiles);
    this.looks = looks;
    TextureSource.defaultOptions.scaleMode = 'nearest';
    this.ready = this.app.init({ width: CW, height: CH, background: 0x0a120a, antialias: false, resolution: 1, roundPixels: true, preference: 'webgl' }).then(() => {
      if (this.destroyed) return;
      const cv = this.app.canvas;
      cv.classList.add('zs-canvas');
      parent.prepend(cv);
      this.build();
      for (const t of this.pending.splice(0)) this.push(t);
      this.app.ticker.add((tk) => this.frame(tk.deltaMS / 1000));
    });
  }

  // ------------------------------------------------------------------ setup

  build() {
    this.atlas = tileAtlas();
    this.mapCanvas = document.createElement('canvas');
    this.mapCanvas.width = this.w * T;
    this.mapCanvas.height = this.h * T;
    this.miniCanvas = document.createElement('canvas');
    this.miniCanvas.width = this.w;
    this.miniCanvas.height = this.h;
    for (let i = 0; i < this.tiles.length; i++) this.paintTile(i);
    this.mapTex = Texture.from(this.mapCanvas);
    this.miniTex = Texture.from(this.miniCanvas);
    this.darkTex = Texture.from(darkCanvas());
    for (const k of ITEMS) {
      this.lootTex.set(k, Texture.from(itemCanvas(k)));
      const held = heldCanvas(k);
      if (held) this.heldTex.set(k, Texture.from(held));
    }
    for (const kind of ZOMBIES) {
      const sheet = document.createElement('canvas');
      paintZombie(sheet, kind);
      this.zombieFrames.set(kind, this.framesOf(sheet));
    }
    this.survivors = this.looks.map((look) => {
      const sheet = document.createElement('canvas');
      paintSurvivor(sheet, look.color, look.face);
      return { look, sheet, frames: this.framesOf(sheet), prev: [-99, -99], cur: [-99, -99], ang: Math.PI / 2, flags: 0, hand: -1, hp: 100 };
    });
    this.owned.push(this.mapTex, this.miniTex, this.darkTex, ...this.lootTex.values(), ...this.heldTex.values());
    const lay = layoutOf(this.looks.length);
    this.views = lay.rects.map((rect, slot) => this.makeView(slot, rect, lay.zoom));
    if (lay.map) this.makeMini(lay.map);
    // the frames between the views
    this.app.stage.addChild(this.frameG);
    this.frameG.clear();
    for (const v of this.views) this.frameG.rect(v.rect[0], v.rect[1], v.rect[2], v.rect[3]).stroke({ color: 0x050805, width: 6 });
    if (this.mini) this.frameG.rect(...this.mini.rect).stroke({ color: 0x050805, width: 6 });
    // the faces load asynchronously: paint the survivors again a little later
    for (const ms of [300, 1200, 3000]) this.faceTimers.push(setTimeout(() => this.repaint(), ms));
  }

  framesOf(sheet: HTMLCanvasElement): Frames {
    const base = Texture.from(sheet);
    this.owned.push(base);
    const f = [0, 1].map((row) => Array.from({ length: CHAR_FRAMES }, (_, pose) =>
      new Texture({ source: base.source, frame: new Rectangle(pose * CHAR_W, row * CHAR_H, CHAR_W, CHAR_H) })));
    return { base, f };
  }

  makeView(slot: number, rect: [number, number, number, number], zoom: number): View {
    const root = new Container();
    root.position.set(rect[0], rect[1]);
    const mask = new Graphics().rect(0, 0, rect[2], rect[3]).fill(0xffffff);
    root.addChild(mask);
    root.mask = mask;
    const cam = new Container();
    cam.scale.set(zoom);
    const map = new Sprite(this.mapTex);
    const lootL = new Container();
    const entL = new Container();
    entL.sortableChildren = true;
    const fx = new Graphics();
    cam.addChild(map, lootL, entL, fx);
    const dark = new Sprite(this.darkTex);
    dark.anchor.set(0.5);
    const size = Math.hypot(rect[2], rect[3]) * 1.15;
    dark.width = dark.height = size;
    dark.position.set(rect[2] / 2, rect[3] / 2);
    dark.alpha = 0;
    root.addChild(cam, dark);
    this.app.stage.addChild(root);
    const survivors = this.survivors.map((s) => {
      const ring = new Graphics().ellipse(0, 0, 6, 2.5).fill({ color: hex(s.look.color), alpha: 0.9 });
      const body = new Sprite(s.frames.f[0][POSE_STAND]);
      body.anchor.set(0.5, 1);
      const held = new Sprite(Texture.EMPTY);
      held.anchor.set(0.1, 0.5);
      entL.addChild(ring, body, held);
      return { body, held, ring };
    });
    return { slot, rect, zoom, root, cam, lootL, entL, fx, dark, survivors, zombies: new Map(), loot: new Map(), cx: this.w / 2, cy: this.h / 2 };
  }

  /** The map (only with 3 survivors: the free quarter of the screen). */
  makeMini(rect: [number, number, number, number]) {
    const root = new Container();
    root.position.set(rect[0], rect[1]);
    const bg = new Graphics().rect(0, 0, rect[2], rect[3]).fill(0x0a120a);
    const sprite = new Sprite(this.miniTex);
    const k = Math.floor(Math.min((rect[2] - 24) / this.w, (rect[3] - 24) / this.h) * 10) / 10;
    sprite.scale.set(k);
    sprite.position.set(Math.round((rect[2] - this.w * k) / 2), Math.round((rect[3] - this.h * k) / 2));
    const dots = new Graphics();
    dots.position.copyFrom(sprite.position);
    dots.scale.set(k);
    root.addChild(bg, sprite, dots);
    this.app.stage.addChild(root);
    this.mini = { root, sprite, dots, rect };
  }

  repaint() {
    if (this.destroyed) return;
    for (const s of this.survivors) {
      paintSurvivor(s.sheet, s.look.color, s.look.face);
      s.frames.base.source.update();
    }
  }

  // ------------------------------------------------------------------ the map

  paintTile(i: number) {
    const x = i % this.w, y = (i - x) / this.w;
    const code = this.tiles[i];
    const g = this.mapCanvas.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    g.drawImage(this.atlas[code * 4 + vary(x, y)], x * T, y * T);
    const m = this.miniCanvas.getContext('2d')!;
    m.fillStyle = MAP_COLORS[code] || '#4f8a3a';
    m.fillRect(x, y, 1, 1);
  }

  setTiles(str: string) {
    const t = decodeTiles(str);
    if (t.length !== this.tiles.length) return;
    const changed: number[] = [];
    for (let i = 0; i < t.length; i++) if (t[i] !== this.tiles[i]) changed.push(i);
    this.tiles = t;
    if (!this.mapTex) return;
    for (const i of changed) this.paintTile(i);
    if (changed.length) {
      this.mapTex.source.update();
      this.miniTex.source.update();
    }
  }

  // ------------------------------------------------------------------ ticks

  push(t: WorldTick) {
    if (!this.mapTex) {
      this.pending.push(t);
      if (this.pending.length > 5) this.pending.shift();
      return;
    }
    if (t.full) this.setTiles(t.full);
    if (t.d.length) {
      for (const [i, code] of t.d) {
        this.tiles[i] = code;
        this.paintTile(i);
      }
      this.mapTex.source.update();
      this.miniTex.source.update();
    }
    t.p.forEach((row, j) => {
      const s = this.survivors[j];
      if (!s) return;
      const pos: [number, number] = [row[0] / 100, row[1] / 100];
      const jump = s.cur[0] < -50 || Math.hypot(pos[0] - s.cur[0], pos[1] - s.cur[1]) > 3;
      s.prev = jump ? pos : s.cur;
      s.cur = pos;
      s.ang = unpackAngle(row[2]);
      s.flags = row[3];
      s.hp = row[4];
      s.hand = row[7];
      s.row = row;
    });
    const seen = new Set<number>();
    for (const [id, x, y, kind, flags, ang] of t.z) {
      seen.add(id);
      const pos: [number, number] = [x / 100, y / 100];
      const z = this.zombies.get(id);
      if (z) {
        z.prev = z.cur;
        z.cur = pos;
        z.flags = flags;
        z.ang = unpackAngle(ang);
      } else this.zombies.set(id, { kind: ZOMBIES[kind] ?? 'walker', prev: pos, cur: pos, flags, ang: unpackAngle(ang) });
    }
    for (const id of [...this.zombies.keys()]) {
      if (seen.has(id)) continue;
      this.zombies.delete(id);
      for (const v of this.views) {
        v.zombies.get(id)?.destroy();
        v.zombies.delete(id);
      }
    }
    if (t.l) this.setLoot(t.l);
    this.tickAt = performance.now();
  }

  setLoot(rows: LootRow[]) {
    this.loot = rows;
    const ids = new Set(rows.map((r) => r[0]));
    for (const v of this.views) {
      for (const [id, s] of v.loot) {
        if (ids.has(id)) continue;
        s.destroy();
        v.loot.delete(id);
      }
      for (const [id, x, y, k] of rows) {
        if (v.loot.has(id)) continue;
        const kind = itemAt(k);
        if (!kind) continue;
        const s = new Sprite(this.lootTex.get(kind)!);
        s.anchor.set(0.5);
        s.position.set((x / 100) * T, (y / 100) * T);
        v.lootL.addChild(s);
        v.loot.set(id, s);
      }
    }
  }

  // ------------------------------------------------------------------ effects

  burst(x: number, y: number, n: number, colors: number[], speed: number, size = 1) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random());
      const life = 0.25 + Math.random() * 0.4;
      this.particles.push({ x: x * T, y: y * T, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life, max: life, color: colors[i % colors.length], size });
    }
  }

  shot(x: number, y: number, to: [number, number][]) {
    for (const [ex, ey] of to) this.tracers.push({ x, y, ex, ey, life: 0.09 });
    this.burst(x + Math.cos(Math.atan2(to[0][1] - y, to[0][0] - x)) * 0.5, y + Math.sin(Math.atan2(to[0][1] - y, to[0][0] - x)) * 0.5, 4, [0xffe080, 0xffffff], 40);
  }

  blood(x: number, y: number, n = 6) {
    this.burst(x, y, n, [0x8a1010, 0xb02020, 0x5a0a0a], 50);
  }

  wood(x: number, y: number, n = 6) {
    this.burst(x + 0.5, y + 0.5, n, [0xb07a44, 0x6e4e30, 0xd09a5a], 55);
  }

  sparkle(x: number, y: number) {
    this.burst(x, y, 6, [0xffe14d, 0xffffff], 35);
  }

  /** Shows a DOM element (an emote) over the head of a survivor in their own view for `ms`. */
  attach(pid: string, el: HTMLElement, ms: number): boolean {
    const j = this.survivors.findIndex((s) => s.look.pid === pid);
    if (j < 0 || !this.views[j]) return false;
    for (const a of this.attached) if (a.pid === pid) a.until = 0;
    this.attached.push({ el, pid, until: performance.now() + ms });
    return true;
  }

  /** Where a world position is on the canvas (0…1) in a view, or null when it is outside. */
  toScreen(slot: number, x: number, y: number): [number, number] | null {
    const v = this.views[slot];
    if (!v) return null;
    const sx = v.rect[0] + v.rect[2] / 2 + (x - v.cx) * T * v.zoom;
    const sy = v.rect[1] + v.rect[3] / 2 + (y - v.cy) * T * v.zoom;
    if (sx < v.rect[0] || sy < v.rect[1] || sx > v.rect[0] + v.rect[2] || sy > v.rect[1] + v.rect[3]) return null;
    return [sx / CW, sy / CH];
  }

  // ------------------------------------------------------------------ every frame

  frame(dt: number) {
    this.clock += dt;
    const k = Math.min(1, (performance.now() - this.tickAt) / TICK_MS);
    const lerp = (a: [number, number], b: [number, number]): [number, number] => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
    this.shownNight += (this.night - this.shownNight) * Math.min(1, dt * 2);
    const blink = Math.floor(this.clock * 8) % 2 === 0;
    const pos = this.survivors.map((s) => lerp(s.prev, s.cur));
    const zpos = new Map([...this.zombies].map(([id, z]) => [id, lerp(z.prev, z.cur)]));
    // particles and tracers (world pixels)
    this.particles = this.particles.filter((p) => {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.88;
      p.vy *= 0.88;
      return p.life > 0;
    });
    this.tracers = this.tracers.filter((t) => (t.life -= dt) > 0);

    for (const v of this.views) {
      // the camera: my survivor – or, fallen, a teammate who is still standing
      const me = this.survivors[v.slot];
      let follow = v.slot;
      if (me && me.flags & P_DEAD) {
        const alive = this.survivors.findIndex((s) => s.flags & P_ALIVE);
        if (alive >= 0) follow = alive;
      }
      const fp = pos[follow];
      if (fp && fp[0] > -50) {
        v.cx = fp[0];
        v.cy = fp[1];
      }
      const z = v.zoom;
      v.cam.position.set(Math.round(v.rect[2] / 2 - v.cx * T * z), Math.round(v.rect[3] / 2 - v.cy * T * z));
      const halfW = v.rect[2] / 2 / (T * z) + 1.5, halfH = v.rect[3] / 2 / (T * z) + 2;
      const inView = (x: number, y: number) => Math.abs(x - v.cx) < halfW && Math.abs(y - v.cy) < halfH;

      // survivors
      this.survivors.forEach((s, j) => {
        const sp = v.survivors[j];
        const [x, y] = pos[j];
        const vis = !(s.flags & P_DEAD) && x > -50 && inView(x, y);
        sp.body.visible = sp.ring.visible = vis;
        sp.held.visible = false;
        if (!vis) return;
        const down = !!(s.flags & P_DOWN);
        const facingUp = Math.sin(s.ang) < -0.5;
        const walking = !!(s.flags & P_MOVING) && !down;
        const step = Math.floor(this.clock * 8 + j) % 4;
        const pose = s.flags & P_SWING ? POSE_HIT : walking ? [POSE_STEP_A, POSE_STAND, POSE_STEP_B, POSE_STAND][step] : POSE_STAND;
        sp.body.texture = s.frames.f[facingUp ? 1 : 0][pose];
        sp.body.scale.x = Math.cos(s.ang) < -0.3 ? -1 : 1;
        sp.body.position.set(x * T, y * T + 4);
        sp.body.rotation = down ? Math.PI / 2 : 0;
        sp.body.tint = s.flags & P_HURT && blink ? 0xff6060 : down ? 0xb0b0b0 : 0xffffff;
        sp.body.zIndex = y * T + 4;
        sp.ring.position.set(x * T, y * T + 4);
        sp.ring.alpha = down ? (s.flags & P_REVIVING ? 1 : blink ? 0.9 : 0.3) : 0.9;
        sp.ring.zIndex = 0;
        const item = itemAt(s.hand);
        const held = item ? this.heldTex.get(item) : undefined;
        if (held && !down) {
          sp.held.visible = true;
          sp.held.texture = held;
          sp.held.rotation = s.ang;
          sp.held.scale.y = Math.cos(s.ang) < 0 ? -1 : 1;
          sp.held.position.set(x * T + Math.cos(s.ang) * 3, y * T - 5 + Math.sin(s.ang) * 3);
          sp.held.zIndex = y * T + 4 + (facingUp ? -1 : 1);
        }
      });

      // zombies (sprites made on first sight, culled outside the view)
      for (const [id, zs] of this.zombies) {
        const [x, y] = zpos.get(id)!;
        let s = v.zombies.get(id);
        if (!inView(x, y)) {
          if (s) s.visible = false;
          continue;
        }
        const fr = this.zombieFrames.get(zs.kind)!;
        if (!s) {
          s = new Sprite(fr.f[0][POSE_STAND]);
          s.anchor.set(0.5, 1);
          v.entL.addChild(s);
          v.zombies.set(id, s);
        }
        s.visible = true;
        const up = Math.sin(zs.ang) < -0.5;
        const step = Math.floor(this.clock * (zs.kind === 'runner' ? 10 : 5) + id) % 4;
        const pose = zs.flags & Z_ATTACK ? POSE_HIT : zs.flags & Z_MOVING ? [POSE_STEP_A, POSE_STAND, POSE_STEP_B, POSE_STAND][step] : POSE_STAND;
        s.texture = fr.f[up ? 1 : 0][pose];
        const big = zs.kind === 'brute' ? 1.4 : zs.kind === 'runner' ? 0.92 : 1;
        s.scale.set(Math.cos(zs.ang) < -0.3 ? -big : big, big);
        // a little sway while shambling
        s.rotation = zs.kind === 'walker' && zs.flags & Z_MOVING ? Math.sin(this.clock * 4 + id) * 0.08 : 0;
        s.position.set(x * T, y * T + ZOMBIE_DEFS[zs.kind].r * T);
        s.tint = zs.flags & Z_HURT ? 0xff8080 : 0xffffff;
        s.zIndex = y * T + 4;
      }

      // loot bobs a little
      for (const [, s] of v.loot) {
        s.visible = inView(s.x / T, s.y / T);
      }
      const bobY = Math.round(Math.sin(this.clock * 3) * 1);
      v.lootL.position.set(0, bobY);

      // effects
      v.fx.clear();
      for (const t of this.tracers) v.fx.moveTo(t.x * T, t.y * T).lineTo(t.ex * T, t.ey * T).stroke({ color: 0xfff0a0, width: 1, alpha: Math.min(1, t.life * 14) });
      for (const p of this.particles) {
        if (!inView(p.x / T, p.y / T)) continue;
        v.fx.rect(Math.round(p.x), Math.round(p.y), p.size, p.size).fill({ color: p.color, alpha: Math.min(1, (p.life / p.max) * 1.6) });
      }
      // revive progress over downed survivors
      this.survivors.forEach((s, j) => {
        if (!(s.flags & P_DOWN) || !inView(pos[j][0], pos[j][1])) return;
        const [x, y] = pos[j];
        v.fx.circle(x * T, y * T - 10, 3).fill({ color: s.flags & P_REVIVING ? 0x6fdc4a : blink ? 0xff4057 : 0x8a1020 });
      });

      // the night: darker towards the edges of the view
      v.dark.alpha = this.shownNight * 0.92;
    }

    // the map: every survivor and the zombies nearby
    if (this.mini) {
      const d = this.mini.dots;
      d.clear();
      for (const [, zp] of zpos) d.rect(zp[0] - 0.5, zp[1] - 0.5, 1, 1).fill({ color: 0xff4057 });
      this.survivors.forEach((s, j) => {
        if (s.flags & P_DEAD) return;
        const [x, y] = pos[j];
        d.rect(x - 1.5, y - 1.5, 3, 3).fill({ color: 0x000000 }).rect(x - 1, y - 1, 2, 2).fill({ color: hex(s.look.color) });
      });
    }

    // emotes over the heads follow their survivor in their own view
    if (this.attached.length) {
      const now = performance.now();
      this.attached = this.attached.filter((a) => {
        const j = this.survivors.findIndex((s) => s.look.pid === a.pid);
        const sp = j >= 0 ? this.toScreen(j, pos[j][0], pos[j][1] - 1.4) : null;
        if (now > a.until || !a.el.isConnected) {
          a.el.remove();
          return false;
        }
        a.el.style.visibility = sp ? 'visible' : 'hidden';
        if (sp) {
          a.el.style.left = `${sp[0] * 100}%`;
          a.el.style.top = `${sp[1] * 100}%`;
        }
        return true;
      });
    }
  }

  destroy() {
    this.destroyed = true;
    for (const t of this.faceTimers) clearTimeout(t);
    for (const a of this.attached) a.el.remove();
    this.ready.then(() => {
      this.app.destroy(true, { children: true });
      for (const t of this.owned) t.destroy(true);
    });
  }
}
