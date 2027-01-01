/**
 * The arena of Schlangengrube (PixiJS): the whole pit on the TV, or – with `follow` – the part
 * around one snake on a phone (/js/ui/phoneview.js). The TV gets every tick (20 per second):
 * the heads of all snakes, where their sticks point, and the food that came and went. The bodies
 * are the paths the heads took – the TV keeps them itself and swaps in the server's copy with every
 * full tick. Heads are drawn where they are NOW: every tick is moved on by its age with the rule
 * the server steps by (moveHead; Predictor, /js/common/predict.js), so the players steer by a
 * picture that is true, not by one from 100 ms ago.
 * The pit is round or a rectangle; with an open edge (wrap) a path jumps to the other side – a
 * segment longer than JUMP is never drawn.
 *
 * Made for a slow device: the floor is painted once and lies under the see-through stage (on a
 * phone, where it moves, it is a picture on the stage); pellets, snakes and sparks are shapes the graphics card works out
 * (./shapes.ts); the names and faces are pictures on one texture.
 */
import { Container, Sprite, Texture } from '/vendor/pixi.mjs';
import {
  lengthOf,
  moveHead,
  pelletRadius,
  widthOf,
  F_ALIVE,
  F_BOOST,
  F_SAFE,
  FOOD_COLORS,
  FOOD_SNAKE0,
  type Arena,
  type FoodRow,
  type Head,
  type SnakeRow,
  type SnakeTick,
} from '/shared/games/snake.js';
import { Predictor } from '/js/common/predict.js';
import { HeadEmotes } from '/js/common/head-emotes.js';
import { FollowCam } from '/js/common/follow-cam.js';
import { Atlas } from '/js/common/atlas.js';
import { Stage2D } from '/js/common/stage2d.js';
import { faceFor, loadImg, tvUnitPx } from '/js/common/pixel.js';
import type { BaseApi } from '/js/common/api.js';
import { trace, Line, Trail } from './path.js';
import { lens, setPit, Pellets, Shapes } from './shapes.js';

export interface Look {
  pid: string;
  name: string;
  color: string;
  /** the face (pixel.ts faceEl) … */
  face: HTMLCanvasElement;
  /** … which has the selfie from here on */
  loaded: Promise<unknown>;
}

/** How the snake of `pid` looks. */
export function lookOf(api: Pick<BaseApi, 'player' | 'faceEl'>, pid: string): Look {
  const p = api.player(pid);
  return {
    pid,
    name: p.name,
    color: p.color || '#3ee0d0',
    face: api.faceEl(p, 22, '', 'idle', { react: false }),
    loaded: loadImg(faceFor(p)),
  };
}

interface Body {
  look: Look;
  cur: SnakeRow | null;
  /** the way the head took */
  trail: Trail;
  /** the name and the face next to the head: the picture and its sprite */
  label: HTMLCanvasElement;
  sprite: Sprite;
  /** just above the head when it was last drawn (world units) */
  seen?: [number, number];
}

/** A head on the wire, and what moves it on. */
interface Moving extends Head {
  mass: number;
  boosting: boolean;
  alive: boolean;
}

/** the prediction moves on in steps of at most this (s) – as fine as the server's own */
const STEP = 1 / 60;
/** a correction further than this is a jump (the other edge, a respawn) */
const SNAP = 60;
/** following a snake: so much of the pit fits into the height (world units) … */
const VIEW_H = 400;
/** … the camera is quick, a snake never stands still (1/s) … */
const CAM_EASE = 30;
/** … and a head further away than this has jumped: no camera flight across the pit */
const CAM_SNAP = 150;

/** a snake's name and face (pixels of the page; on a big TV more, see `unit`) */
const FACE = 22;
const NAME_FONT = 'VT323';
const NAME_SIZE = 18;
/** room around the name for its dark edge */
const NAME_PAD = 3;

const DARK = '#140c1c';
const LIGHT = '#f4f0ff';

/** the longest side of the floor's texture: every graphics card has that much */
const FLOOR_MAX = 4096;

/** Where the world is on a canvas: (0, 0) at cx/cy, `scale` canvas pixels per world unit. */
interface Frame {
  scale: number;
  cx: number;
  cy: number;
  /** canvas pixels per pixel of the wall's line */
  px: number;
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
}

/** canvas pixels per pixel of the page */
const dprNow = () => Math.min(2, window.devicePixelRatio || 1);

/** The size of a stage that fills `box`. */
function sizeOf(box: HTMLElement): { width: number; height: number } {
  const { width, height } = box.getBoundingClientRect();
  return { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) };
}

export class SnakeStage extends Stage2D {
  parent: HTMLElement;
  /** the size of the picture (pixels of the page) */
  size: { width: number; height: number };
  /** the floor and the wall, and where the world is on it */
  bg: (Frame & { canvas: HTMLCanvasElement }) | null = null;
  /** the snake in the middle of the picture (null: the whole pit) */
  follow: string | null;
  cam = new FollowCam({ ease: CAM_EASE, snap: CAM_SNAP });
  arena: Arena;
  bodies: Body[] = [];
  /** who is in the pit, the longest first: a big snake doesn't hide the little ones */
  alive: Body[] = [];
  food = new Map<number, FoodRow>();
  foodChanged = true;
  particles: Particle[] = [];
  /** emotes over the heads */
  emotes = new HeadEmotes();
  /** how high they are (0…1 of the picture) */
  emoteH = new WeakMap<HTMLElement, number>();
  /** the heads, moved on to now */
  heads: Predictor<Moving>;
  /** world → pixels of the page */
  scale = 1;
  cx = 0;
  cy = 0;
  ro: ResizeObserver;
  lens = lens();
  pellets = new Pellets(this.lens);
  shapes = new Shapes(this.lens);
  line = new Line();
  /** the floor where it moves (`follow`) */
  floor = new Sprite();
  floorTex: Texture | null = null;
  labels = new Container();
  atlas: Atlas | null = null;
  labelsChanged = true;
  /** CSS pixels per pixel of the names and the wall (on a 4K TV: 2) */
  unit: number;

  constructor(
    parent: HTMLElement,
    arena: Arena,
    looks: Look[],
    food: FoodRow[],
    serverNow: () => number,
    follow: string | null = null,
  ) {
    const size = sizeOf(parent);
    const resolution = dprNow();
    // (black: a see-through pixel of any other colour would brighten the page under it)
    super(parent, { ...size, cls: 'sg-canvas', transparent: true, background: 0, resolution });
    this.unit = tvUnitPx();
    this.parent = parent;
    this.size = size;
    this.arena = arena;
    this.follow = follow;
    this.heads = new Predictor<Moving>(serverNow, {
      advance: (h, dt) => this.advance(h, dt),
      pos: (h) => [h.x, h.y],
      snap: SNAP,
    });
    for (const l of looks) this.addSnake(l);
    for (const f of food) this.food.set(f[0], f);
    this.fit();
    this.ro = new ResizeObserver(() => this.fit());
    this.ro.observe(parent);
    // the names are painted once: again when their letters are there
    void document.fonts.load(`${NAME_SIZE}px ${NAME_FONT}`).then(() => {
      for (const b of this.bodies) this.paintLabel(b);
    });
  }

  start() {
    this.floor.visible = !!this.follow;
    this.app.stage.addChild(this.floor, this.pellets.mesh, this.shapes.mesh, this.labels);
  }

  addSnake(look: Look) {
    if (this.bodies.some((b) => b.look.pid === look.pid)) return;
    const b: Body = {
      look,
      cur: null,
      trail: new Trail(),
      label: document.createElement('canvas'),
      sprite: new Sprite({ visible: false }),
    };
    this.bodies.push(b);
    this.labels.addChild(b.sprite);
    this.paintLabel(b);
    void look.loaded.then(() => this.paintLabel(b));
  }

  /** The face and the name of a snake: painted once, not in every frame. */
  paintLabel({ look, label }: Body) {
    if (this.destroyed) return;
    const g = label.getContext('2d')!;
    const k = dprNow() * this.unit;
    const font = `${Math.round(NAME_SIZE * k)}px "${NAME_FONT}", monospace`;
    const x = (FACE + NAME_PAD) * k,
      y = (NAME_PAD + FACE / 2) * k;
    g.font = font;
    label.width = Math.ceil(x + g.measureText(look.name).width + NAME_PAD * k);
    label.height = Math.ceil((FACE + NAME_PAD * 2) * k);
    g.imageSmoothingEnabled = false;
    if (look.face.width) g.drawImage(look.face, 0, NAME_PAD * k, FACE * k, FACE * k);
    g.font = font;
    g.textBaseline = 'middle';
    g.lineWidth = 4 * k;
    g.strokeStyle = DARK;
    g.strokeText(look.name, x, y);
    g.fillStyle = LIGHT;
    g.fillText(look.name, x, y);
    this.labelsChanged = true;
  }

  /** The labels on one texture, after one was painted. */
  sendLabels() {
    if (!this.labelsChanged) return;
    this.labelsChanged = false;
    const old = this.atlas;
    this.atlas = new Atlas(this.bodies.map((b) => b.label));
    const k = dprNow();
    for (const b of this.bodies) {
      b.sprite.texture = this.atlas.of(b.label);
      b.sprite.scale.set(1 / k);
    }
    old?.destroy();
  }

  /** The stage fills its box. */
  fit() {
    const { width: w, height: h } = sizeOf(this.parent);
    const same = w === this.size.width && h === this.size.height;
    if (this.bg && same) return;
    this.size = { width: w, height: h };
    this.resize(w, h);
    this.cx = w / 2;
    this.cy = h / 2;
    const dpr = dprNow();
    const unit = tvUnitPx();
    if (unit !== this.unit) {
      this.unit = unit;
      for (const b of this.bodies) this.paintLabel(b);
    }
    if (!this.follow) {
      this.scale = Math.min(w / (this.arena.w * 2 + 24), h / (this.arena.h * 2 + 24));
      const at = { scale: this.scale * dpr, cx: this.cx * dpr, cy: this.cy * dpr, px: dpr * unit };
      this.layFloor(this.paintBackground(Math.round(w * dpr), Math.round(h * dpr), at));
      return;
    }
    this.scale = h / VIEW_H;
    // the whole pit is painted in CSS pixels: sharp enough for the floor, small enough for a phone
    const [pw, ph] = [this.arena.w + 30, this.arena.h + 30];
    const scale = Math.min(this.scale, (FLOOR_MAX - 2) / (2 * Math.max(pw, ph)));
    if (this.bg?.scale === scale) return;
    // (even sizes: the middle is a whole pixel)
    const [cx, cy] = [Math.ceil(pw * scale), Math.ceil(ph * scale)];
    this.layFloor(this.paintBackground(cx * 2, cy * 2, { scale, cx, cy, px: 1 }));
  }

  /**
   * The painted floor. On the TV it stands still: a canvas under the stage, the browser keeps it and
   * nobody draws it again. On a phone it moves with every frame: a picture on the stage.
   */
  layFloor(bg: Frame & { canvas: HTMLCanvasElement }) {
    this.bg?.canvas.remove();
    this.bg = bg;
    if (!this.follow) {
      bg.canvas.className = 'sg-floor';
      this.parent.prepend(bg.canvas);
      return;
    }
    const old = this.floorTex;
    this.floor.texture = this.floorTex = Texture.from(bg.canvas, true);
    this.floorTex.source.scaleMode = 'linear';
    old?.destroy(true);
  }

  /** Following: the snake's head goes to the middle; crashed, the picture stays where it was. */
  moveCam(dt: number) {
    if (!this.follow) return;
    const [x, y] = this.cam.update(dt, this.headOf(this.follow)) ?? [0, 0];
    // whole canvas pixels: the floor stays sharp
    const k = this.app.renderer.resolution;
    this.cx = Math.round((this.size.width / 2 - x * this.scale) * k) / k;
    this.cy = Math.round((this.size.height / 2 - y * this.scale) * k) / k;
    const { scale, cx, cy } = this.bg!;
    const up = this.scale / scale;
    this.floor.scale.set(up);
    this.floor.position.set(this.cx - cx * up, this.cy - cy * up);
  }

  /** The floor of the pit (a hex pattern) and the wall, painted once per size. */
  paintBackground(w: number, h: number, { scale, cx, cy, px: line }: Frame) {
    const at = { scale, cx, cy, px: line };
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d')!;
    const R = Math.max(this.arena.w, this.arena.h) * scale;
    g.save();
    this.outline(g, 0, at);
    const grad = g.createRadialGradient(cx, cy, R * 0.1, cx, cy, R);
    grad.addColorStop(0, '#2a1d4f');
    grad.addColorStop(1, '#170f2e');
    g.fillStyle = grad;
    g.fill();
    g.clip();
    // hexagons
    const s = 26 * scale;
    const hw = s * Math.sqrt(3);
    const W = this.arena.w * scale + s,
      H = this.arena.h * scale + s;
    g.strokeStyle = 'rgba(201,191,232,0.07)';
    g.lineWidth = Math.max(1, 1.5 * scale);
    for (let row = -Math.ceil(R / (s * 1.5)) - 1; row <= Math.ceil(R / (s * 1.5)) + 1; row++) {
      for (let col = -Math.ceil(R / hw) - 1; col <= Math.ceil(R / hw) + 1; col++) {
        const x = cx + col * hw + (row % 2 ? hw / 2 : 0);
        const y = cy + row * s * 1.5;
        if (Math.abs(x - cx) > W || Math.abs(y - cy) > H) continue;
        g.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = Math.PI / 6 + (k * Math.PI) / 3;
          const px = x + Math.cos(a) * s,
            py = y + Math.sin(a) * s;
          if (k) g.lineTo(px, py);
          else g.moveTo(px, py);
        }
        g.closePath();
        g.stroke();
      }
    }
    g.restore();
    // the wall: red and solid, or (open edge) a cyan dashed portal line
    this.outline(g, 3 * line, at);
    const wall = this.arena.wrap ? '#3ee0d0' : '#ff4057';
    if (this.arena.wrap) g.setLineDash([14 * line, 10 * line]);
    g.strokeStyle = wall;
    g.lineWidth = 5 * line;
    g.shadowColor = wall;
    g.shadowBlur = 16 * line;
    g.stroke();
    return { ...at, canvas: c };
  }

  /** The edge of the pit as the current path, `pad` canvas pixels further out. */
  outline(g: CanvasRenderingContext2D, pad: number, { scale: S, cx, cy }: Frame) {
    g.beginPath();
    if (this.arena.shape === 'round') g.arc(cx, cy, this.arena.w * S + pad, 0, Math.PI * 2);
    else {
      const w = this.arena.w * S + pad,
        h = this.arena.h * S + pad;
      g.rect(cx - w, cy - h, w * 2, h * 2);
    }
  }

  /** world → pixels of the page */
  px(x: number): number {
    return this.cx + x * this.scale;
  }
  py(y: number): number {
    return this.cy + y * this.scale;
  }
  /** world → 0…1 of the picture (the emotes in the DOM) */
  rel(x: number, y: number): [number, number] {
    return [this.px(x) / this.size.width, this.py(y) / this.size.height];
  }

  // ------------------------------------------------------------------ ticks

  /** A head `dt` seconds on, by the server's rule. */
  advance(h: Moving, dt: number): Moving {
    if (!h.alive || dt <= 0) return h;
    let cur: Head = h;
    for (let left = dt; left > 1e-4; left -= STEP)
      cur = moveHead(cur, h.mass, h.boosting, Math.min(STEP, left), this.arena);
    return { ...h, ...cur };
  }

  /** A tick, stamped with the server's clock. */
  push(t: SnakeTick, stamp: number) {
    if (t.full) {
      this.food.clear();
      for (const f of t.full.food) this.food.set(f[0], f);
    } else {
      for (const id of t.fr) this.food.delete(id);
      for (const f of t.fa) this.food.set(f[0], f);
    }
    if (t.full || t.fr.length || t.fa.length) this.foodChanged = true;
    t.p.forEach((row, i) => {
      const b = this.bodies[i];
      if (!b) return;
      const alive = (row[4] & F_ALIVE) !== 0;
      const x = row[0] / 10,
        y = row[1] / 10;
      const fresh = b.trail.tick(row, t.full?.bodies[i]);
      b.cur = row;
      this.heads.set(
        i,
        {
          x,
          y,
          angle: row[2] / 100,
          want: (row[5] ?? row[2]) / 100,
          mass: row[3],
          boosting: (row[4] & F_BOOST) !== 0,
          alive,
        },
        stamp,
        { jump: fresh || !alive },
      );
    });
    this.alive = this.bodies
      .filter((b) => b.cur && b.cur[4] & F_ALIVE && b.trail.p.length >= 2)
      .sort((p, q) => q.cur![3] - p.cur![3]);
    for (const b of this.bodies) b.sprite.visible = this.alive.includes(b);
  }

  /** A crash: a snake of this mass bursts into particles of its colour. */
  burst(x: number, y: number, color: string, mass: number) {
    const n = Math.min(90, 20 + mass / 4);
    // (a slow device: half of them)
    for (let k = this.quality.lean ? n / 2 : 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2;
      const v = 40 + Math.random() * 160;
      const life = 0.5 + Math.random() * 0.7;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life,
        max: life,
        color,
        size: 2 + Math.random() * 4,
      });
    }
  }

  /** Where the head of `pid` is drawn right now (world units), or null. */
  headOf(pid: string): [number, number] | null {
    const i = this.bodies.findIndex((x) => x.look.pid === pid);
    const b = this.bodies[i];
    if (!b?.cur || !(b.cur[4] & F_ALIVE)) return null;
    const h = this.heads.get(i);
    return h ? [h.x, h.y] : null;
  }

  /**
   * Where the emotes of `pid` are (0…1 of the canvas): over the head, after a crash where it
   * happened; who has no snake (the audience) is at the bottom edge, everybody at their own place.
   */
  emoteAt(pid: string): [number, number] {
    const b = this.bodies.find((x) => x.look.pid === pid);
    if (b?.seen) return this.rel(...b.seen);
    const n = [...pid].reduce((sum, c) => sum + c.charCodeAt(0), 0);
    return [0.1 + (n % 17) / 20, 1];
  }

  // ------------------------------------------------------------------ drawing

  frame(dt: number) {
    dt = Math.min(0.1, dt);
    this.moveCam(dt);
    const t = performance.now() / 1000;
    const S = this.scale;
    const px = S * this.app.renderer.resolution;
    const u = this.lens.uniforms;
    u.uPx = px;
    // (3 a second; the graphics card doesn't like big angles)
    u.uPulse = (t * 3) % (Math.PI * 2);
    // nothing leaves the pit (a snake's last tick at the wall)
    setPit(this.lens, this.arena, 2 / S);
    for (const { mesh } of [this.pellets, this.shapes]) {
      mesh.position.set(this.cx, this.cy);
      mesh.scale.set(S);
    }

    if (this.foodChanged) this.sendFood();
    this.shapes.begin(px);
    for (const b of this.alive) this.drawSnake(b, t);
    this.drawParticles(dt);
    this.shapes.end();
    this.sendLabels();

    this.emotes.update((pid, el) => {
      const [x, y] = this.emoteAt(pid);
      // (at the top edge: kept inside the picture)
      let h = this.emoteH.get(el);
      if (h === undefined) this.emoteH.set(el, (h = el.offsetHeight / this.size.height));
      return [x * 100, Math.max(y, h) * 100];
    });
  }

  /** The food: a soft glow and a bright core, gently pulsing. */
  sendFood() {
    this.foodChanged = false;
    this.pellets.begin();
    for (const f of this.food.values()) {
      const c = f[4];
      const color = c >= FOOD_SNAKE0 ? this.bodies[c - FOOD_SNAKE0]?.look.color : FOOD_COLORS[c];
      this.pellets.add(f[1], f[2], pelletRadius(f[3]), f[0] % (Math.PI * 2), color || LIGHT);
    }
    this.pellets.end();
  }

  drawParticles(dt: number) {
    let left = 0;
    for (const p of this.particles) {
      p.life -= dt;
      if (p.life <= 0) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      this.shapes.square(p.x, p.y, p.size, p.color, p.life / p.max);
      this.particles[left++] = p;
    }
    this.particles.length = left;
  }

  drawSnake(b: Body, t: number) {
    const { shapes, line } = this;
    const c = b.cur!;
    const mass = c[3];
    const w = widthOf(mass);
    const head = this.heads.get(this.bodies.indexOf(b));
    if (!head) return;
    const { x, y } = head;
    if (b.seen) [b.seen[0], b.seen[1]] = [x, y - w];
    else b.seen = [x, y - w];
    // the face and the name next to the head
    const at = w * this.scale * 0.7;
    b.sprite.position.set(
      this.px(x) + at + 4 * this.unit,
      this.py(y) - at - (FACE + NAME_PAD) * this.unit,
    );
    trace(line, x, y, b.trail.p, lengthOf(mass), w / 2);
    if (!this.inView(line, w)) return;
    const alpha = c[4] & F_SAFE && Math.floor(t * 8) % 2 ? 0.45 : 1;
    const { color } = b.look;
    // the dark edge is two pixels wide at any size
    const edge = (2 * this.unit) / this.scale;
    if (c[4] & F_BOOST) shapes.line(line, w, color, alpha * (0.3 + 0.15 * Math.sin(t * 20)));
    shapes.line(line, w / 2 + edge, DARK, alpha);
    shapes.line(line, w / 2, color, alpha, true);
    // the head: a bit wider, two eyes looking where it goes
    shapes.disc(x, y, w * 0.62 + edge, DARK, alpha);
    shapes.disc(x, y, w * 0.62, color, alpha);
    const ex = Math.cos(head.s.angle),
      ey = Math.sin(head.s.angle);
    for (let side = -1; side <= 1; side += 2) {
      const sx = x + ex * w * 0.18 - ey * w * 0.3 * side;
      const sy = y + ey * w * 0.18 + ex * w * 0.3 * side;
      shapes.disc(sx, sy, w * 0.22, LIGHT, alpha);
      shapes.disc(sx + ex * w * 0.09, sy + ey * w * 0.09, w * 0.11, DARK, alpha);
    }
  }

  /** Is a part of the body (with `pad` around it) in the picture? On a phone most are not. */
  inView(l: Line, pad: number): boolean {
    return (
      this.px(l.x1 + pad) > 0 &&
      this.px(l.x0 - pad) < this.size.width &&
      this.py(l.y1 + pad) > 0 &&
      this.py(l.y0 - pad) < this.size.height
    );
  }

  override destroy() {
    if (this.destroyed) return;
    super.destroy();
    this.ro.disconnect();
    this.emotes.clear();
    this.bg?.canvas.remove();
    void this.ready.then(() => {
      this.atlas?.destroy();
      this.floorTex?.destroy(true);
      this.pellets.destroy();
      this.shapes.destroy();
    });
  }
}
