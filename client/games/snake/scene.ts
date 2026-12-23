/**
 * The arena of Schlangengrube on the TV (plain Canvas 2D). The TV gets every tick (20 per second):
 * the heads of all snakes, where their sticks point, and the food that came and went. The bodies
 * are the paths the heads took – the TV keeps them itself and swaps in the server's copy with every
 * full tick. Heads are drawn where they are NOW: every tick is moved on by its age with the rule
 * the server steps by (moveHead; Predictor, /js/common/predict.js), so the players steer by a
 * picture that is true, not by one from 100 ms ago.
 * The pit is round or a rectangle; with an open edge (wrap) a path jumps to the other side – a
 * segment longer than JUMP is never drawn.
 */
import {
  lengthOf,
  moveHead,
  pelletRadius,
  segLen,
  JUMP,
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

export interface Look {
  pid: string;
  name: string;
  color: string;
  /** the face (pixel.ts faceEl) – it may still be loading */
  face: HTMLCanvasElement;
}

interface Body {
  look: Look;
  cur: SnakeRow | null;
  /** the path of the head as the ticks told it: [x, y, …], newest first (world units) */
  trail: number[];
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

/** a colour a bit darker / lighter */
function shade(hex: string, k: number): string {
  const n = parseInt((hex || '#ffffff').replace('#', '').slice(0, 6), 16) || 0xffffff;
  const f = (v: number) =>
    Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k)));
  const r = f(n >> 16),
    g = f((n >> 8) & 255),
    b = f(n & 255);
  return `rgb(${r},${g},${b})`;
}

export class SnakeStage {
  canvas: HTMLCanvasElement;
  g: CanvasRenderingContext2D;
  bg: HTMLCanvasElement | null = null;
  arena: Arena;
  bodies: Body[] = [];
  food = new Map<number, FoodRow>();
  particles: Particle[] = [];
  raf = 0;
  /** the heads, moved on to now */
  heads: Predictor<Moving>;
  destroyed = false;
  /** world → canvas pixels */
  scale = 1;
  cx = 0;
  cy = 0;
  dpr = 1;
  ro: ResizeObserver;

  constructor(
    parent: HTMLElement,
    arena: Arena,
    looks: Look[],
    food: FoodRow[],
    serverNow: () => number,
  ) {
    this.arena = arena;
    this.heads = new Predictor<Moving>(serverNow, {
      advance: (h, dt) => this.advance(h, dt),
      pos: (h) => [h.x, h.y],
      snap: SNAP,
    });
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'sg-canvas';
    parent.append(this.canvas);
    this.g = this.canvas.getContext('2d')!;
    for (const l of looks) this.addSnake(l);
    for (const f of food) this.food.set(f[0], f);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(parent);
    this.resize();
    const frame = () => {
      if (this.destroyed) return;
      this.draw();
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }

  addSnake(look: Look) {
    if (this.bodies.some((b) => b.look.pid === look.pid)) return;
    this.bodies.push({ look, cur: null, trail: [] });
  }

  resize() {
    const box = this.canvas.parentElement!.getBoundingClientRect();
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(box.width * this.dpr));
    const h = Math.max(1, Math.round(box.height * this.dpr));
    this.canvas.width = w;
    this.canvas.height = h;
    this.scale = Math.min(w / (this.arena.w * 2 + 24), h / (this.arena.h * 2 + 24));
    this.cx = w / 2;
    this.cy = h / 2;
    this.bg = this.paintBackground(w, h);
  }

  /** The floor of the pit (a hex pattern) and the wall, painted once per size. */
  paintBackground(w: number, h: number): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d')!;
    const R = Math.max(this.arena.w, this.arena.h) * this.scale;
    g.save();
    this.outline(g, 0);
    const grad = g.createRadialGradient(this.cx, this.cy, R * 0.1, this.cx, this.cy, R);
    grad.addColorStop(0, '#2a1d4f');
    grad.addColorStop(1, '#170f2e');
    g.fillStyle = grad;
    g.fill();
    g.clip();
    // hexagons
    const s = 26 * this.scale;
    const hw = s * Math.sqrt(3);
    g.strokeStyle = 'rgba(201,191,232,0.07)';
    g.lineWidth = Math.max(1, 1.5 * this.scale);
    for (let row = -Math.ceil(R / (s * 1.5)) - 1; row <= Math.ceil(R / (s * 1.5)) + 1; row++) {
      for (let col = -Math.ceil(R / hw) - 1; col <= Math.ceil(R / hw) + 1; col++) {
        const x = this.cx + col * hw + (row % 2 ? hw / 2 : 0);
        const y = this.cy + row * s * 1.5;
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
    this.outline(g, 3 * this.dpr);
    const wall = this.arena.wrap ? '#3ee0d0' : '#ff4057';
    if (this.arena.wrap) g.setLineDash([14 * this.dpr, 10 * this.dpr]);
    g.strokeStyle = wall;
    g.lineWidth = 5 * this.dpr;
    g.shadowColor = wall;
    g.shadowBlur = 16 * this.dpr;
    g.stroke();
    return c;
  }

  /** The edge of the pit as the current path, `pad` canvas pixels further out. */
  outline(g: CanvasRenderingContext2D, pad: number) {
    const S = this.scale;
    g.beginPath();
    if (this.arena.shape === 'round')
      g.arc(this.cx, this.cy, this.arena.w * S + pad, 0, Math.PI * 2);
    else {
      const w = this.arena.w * S + pad,
        h = this.arena.h * S + pad;
      g.rect(this.cx - w, this.cy - h, w * 2, h * 2);
    }
  }

  /** world → canvas */
  px(x: number): number {
    return this.cx + x * this.scale;
  }
  py(y: number): number {
    return this.cy + y * this.scale;
  }
  /** world → 0…1 of the canvas box (labels in the DOM) */
  rel(x: number, y: number): [number, number] {
    return [this.px(x) / this.canvas.width, this.py(y) / this.canvas.height];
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
    t.p.forEach((row, i) => {
      const b = this.bodies[i];
      if (!b) return;
      const alive = (row[4] & F_ALIVE) !== 0;
      const was = b.cur ? (b.cur[4] & F_ALIVE) !== 0 : false;
      const x = row[0] / 10,
        y = row[1] / 10;
      const fresh = alive && (!was || !b.trail.length);
      if (!alive) {
        b.trail = [];
      } else if (fresh) {
        // (re)spawned: a short straight body behind the head, as on the server
        const a = row[2] / 100;
        b.trail = [];
        for (let d = 0; d <= lengthOf(row[3]); d += 8)
          b.trail.push(x - Math.cos(a) * d, y - Math.sin(a) * d);
      } else {
        b.trail.unshift(x, y);
      }
      const full = t.full?.bodies[i];
      if (alive && full && full.length >= 4) b.trail = full.slice();
      if (alive) cut(b.trail, lengthOf(row[3]) + 30);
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
  }

  /** a burst of particles where a snake died, in its colour */
  burst(x: number, y: number, color: string, n = 40) {
    for (let k = 0; k < n; k++) {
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

  // ------------------------------------------------------------------ drawing

  last = performance.now();

  draw() {
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const g = this.g;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    if (this.bg) g.drawImage(this.bg, 0, 0);
    const S = this.scale;
    const t = now / 1000;

    // food: a soft glow and a bright core, gently pulsing
    for (const f of this.food.values()) {
      const color =
        f[4] >= FOOD_SNAKE0
          ? this.bodies[f[4] - FOOD_SNAKE0]?.look.color || '#f4f0ff'
          : FOOD_COLORS[f[4]] || '#f4f0ff';
      const r = pelletRadius(f[3]) * S * (1 + 0.15 * Math.sin(t * 3 + f[0]));
      const x = this.px(f[1]),
        y = this.py(f[2]);
      g.globalAlpha = 0.25;
      g.fillStyle = color;
      g.beginPath();
      g.arc(x, y, r * 2.2, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 1;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }

    // nothing leaves the pit (a snake's last tick at the wall)
    g.save();
    this.outline(g, 2 * this.dpr);
    g.clip();
    // smaller snakes on top: a big one doesn't hide the little ones
    const alive = this.bodies
      .filter((b) => b.cur && b.cur[4] & F_ALIVE && b.trail.length >= 2)
      .sort((p, q) => q.cur![3] - p.cur![3]);
    for (const b of alive) this.drawSnake(b, t);
    g.restore();

    // particles
    for (const p of this.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      g.globalAlpha = Math.max(0, p.life / p.max);
      g.fillStyle = p.color;
      const s = p.size * S;
      g.fillRect(this.px(p.x) - s / 2, this.py(p.y) - s / 2, s, s);
    }
    g.globalAlpha = 1;
    this.particles = this.particles.filter((p) => p.life > 0);
  }

  drawSnake(b: Body, t: number) {
    const g = this.g;
    const S = this.scale;
    const c = b.cur!;
    const mass = c[3];
    const w = widthOf(mass) * S;
    const head = this.heads.get(this.bodies.indexOf(b));
    if (!head) return;
    const hx = head.x,
      hy = head.y;
    // the path: the head as it is now, then the way the ticks told
    const path = [hx, hy, ...b.trail];
    cut(path, lengthOf(mass));
    const safe = (c[4] & F_SAFE) !== 0;
    if (safe && Math.floor(t * 8) % 2) g.globalAlpha = 0.45;
    const trace = () => {
      g.beginPath();
      g.moveTo(this.px(path[0]), this.py(path[1]));
      for (let i = 2; i < path.length; i += 2) {
        const x = this.px(path[i]),
          y = this.py(path[i + 1]);
        if (segLen(path[i] - path[i - 2], path[i + 1] - path[i - 1])) g.lineTo(x, y);
        else g.moveTo(x, y);
      }
    };
    g.lineCap = 'round';
    g.lineJoin = 'round';
    const color = b.look.color || '#3ee0d0';
    if (c[4] & F_BOOST) {
      trace();
      g.strokeStyle = color;
      const ga = g.globalAlpha;
      g.globalAlpha = ga * (0.3 + 0.15 * Math.sin(t * 20));
      g.lineWidth = w * 2;
      g.stroke();
      g.globalAlpha = ga;
    }
    trace();
    g.strokeStyle = '#140c1c';
    g.lineWidth = w + 4 * this.dpr;
    g.stroke();
    g.strokeStyle = shade(color, -0.25);
    g.lineWidth = w;
    g.stroke();
    // the pattern: light bands along the body, every one body width
    g.fillStyle = shade(color, 0.05);
    const step = Math.max(4, w * 0.9);
    let acc = 0;
    for (let i = 2; i < path.length; i += 2) {
      const x0 = this.px(path[i - 2]),
        y0 = this.py(path[i - 1]);
      const x1 = this.px(path[i]),
        y1 = this.py(path[i + 1]);
      const seg = segLen(path[i] - path[i - 2], path[i + 1] - path[i - 1])
        ? Math.hypot(x1 - x0, y1 - y0)
        : 0;
      if (!seg) continue;
      while (acc <= seg) {
        const k = seg ? acc / seg : 0;
        g.beginPath();
        g.arc(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k, w * 0.36, 0, Math.PI * 2);
        g.fill();
        acc += step;
      }
      acc -= seg;
    }
    // the head: a bit wider, two eyes looking where it goes
    const ang = head.s.angle;
    const x = this.px(hx),
      y = this.py(hy);
    g.fillStyle = '#140c1c';
    g.beginPath();
    g.arc(x, y, w * 0.62 + 2 * this.dpr, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, y, w * 0.62, 0, Math.PI * 2);
    g.fill();
    const ex = Math.cos(ang),
      ey = Math.sin(ang);
    for (const side of [-1, 1]) {
      const sx = x + ex * w * 0.18 - ey * w * 0.3 * side;
      const sy = y + ey * w * 0.18 + ex * w * 0.3 * side;
      g.fillStyle = '#f4f0ff';
      g.beginPath();
      g.arc(sx, sy, w * 0.22, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#140c1c';
      g.beginPath();
      g.arc(sx + ex * w * 0.09, sy + ey * w * 0.09, w * 0.11, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    // the face and the name next to the head
    const fs = Math.round(22 * this.dpr);
    const lx = x + w * 0.7 + 4 * this.dpr,
      ly = y - w * 0.7 - fs;
    if (b.look.face.width) {
      g.imageSmoothingEnabled = false;
      g.drawImage(b.look.face, lx, ly, fs, fs);
    }
    g.font = `${Math.round(18 * this.dpr)}px "VT323", monospace`;
    g.textBaseline = 'middle';
    g.lineWidth = 4 * this.dpr;
    g.strokeStyle = '#140c1c';
    g.strokeText(b.look.name, lx + fs + 3 * this.dpr, ly + fs / 2);
    g.fillStyle = '#f4f0ff';
    g.fillText(b.look.name, lx + fs + 3 * this.dpr, ly + fs / 2);
  }

  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
  }
}

/** Cuts the path [x, y, …] to `len` (world units). */
function cut(pts: number[], len: number) {
  let acc = 0;
  for (let i = 2; i < pts.length; i += 2) {
    const dx = pts[i] - pts[i - 2],
      dy = pts[i + 1] - pts[i - 1];
    const seg = segLen(dx, dy);
    if (acc + seg >= len) {
      const k = seg > 0 ? (len - acc) / seg : 0;
      pts[i] = pts[i - 2] + dx * k;
      pts[i + 1] = pts[i - 1] + dy * k;
      pts.length = i + 2;
      return;
    }
    acc += seg;
  }
}
