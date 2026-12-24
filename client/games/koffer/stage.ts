/**
 * A loading bay on a canvas (TV, phone and PC): the stowed luggage, the pieces in the air with
 * their players' faces, where they would land, and the belt that carries full rows into the plane.
 * It draws at 16 art pixels per cell; CSS scales the canvas.
 */
import {
  landing,
  pieceCells,
  ROWS,
  sizeOf,
  type BayInfo,
  type Grid,
  type KofferEvent,
  type PieceRow,
} from '/shared/games/koffer.js';
import type { BaseApi } from '/js/common/api.js';
import { C, cellArt, PLANE, planeArt, sheet, WINDOWS } from './luggage.js';

/** the chute above the bay, the belt under it (art pixels) */
const TOP = 2 * C;
const BELT = 14;
export const HEIGHT = TOP + ROWS * C + BELT;
const FLOOR = TOP + ROWS * C;
/** how fast the belt carries full rows off (px/s), and how fast the pile sinks after them (px/s²) */
const ROLL = 420;
const SINK = 1500;
/** a full row lights up before it leaves (s) */
const GLOW = 0.16;
/** width of the shaft in which the rows come down to the belt */
const SHAFT = 26;
const TAKEOFF = 2.4;

interface Leaving {
  rows: number[];
  cells: Grid[];
  t: number;
  /** final row → how many rows it sinks */
  sinks: number[];
}

interface Flash {
  cells: number[];
  t: number;
}

interface Shown {
  x: number;
  y: number;
}

/**
 * How much there is beside the bay: `plane`: the whole plane (one bay on a big screen), `tail`:
 * its end with the door, `hatch`: only an opening in the wall.
 */
export type Side = 'plane' | 'tail' | 'hatch';
const SIDES: Record<Side, number> = { plane: 208, tail: 5 * C, hatch: 2 * C };

export const stageWidth = (w: number, side: Side) => w * C + SIDES[side];

export interface StageOptions {
  api: Pick<BaseApi, 'player' | 'faceEl'>;
  bay: BayInfo;
  /** columns of the bay */
  w: number;
  goal: number;
  side: Side;
  left?: boolean;
  me?: string;
  more?: boolean;
}

export class BayStage {
  canvas: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private grid: Grid;
  private air: PieceRow[];
  private shown = new Map<number, Shown>();
  private pending: Extract<KofferEvent, { e: 'load' }>[] = [];
  private leaving: Leaving[] = [];
  private flashes: Flash[] = [];
  private back: HTMLCanvasElement;
  private plane: HTMLCanvasElement;
  private faces = new Map<string, HTMLCanvasElement>();
  private loaded: number;
  private over: boolean;
  /** seconds since the plane took off (null: it is at the gate) */
  private away: number | null = null;
  private roll = 0;
  private speed = 0;
  private raf = 0;
  private last = 0;
  private time = 0;

  private api: Pick<BaseApi, 'player' | 'faceEl'>;
  private bay: BayInfo;
  private w: number;
  private goal: number;
  private side: Side;
  /** the plane stands on the left */
  private left: boolean;
  /** whose phone it is */
  private me: string;
  /** another plane comes after this one (co-op) */
  private more: boolean;

  constructor(box: HTMLElement, o: StageOptions) {
    const { api, bay, w, side } = o;
    this.api = api;
    this.bay = bay;
    this.w = w;
    this.goal = o.goal;
    this.side = side;
    this.left = !!o.left;
    this.me = o.me ?? '';
    this.more = !!o.more;
    [this.canvas, this.g] = sheet(stageWidth(w, side), HEIGHT);
    this.canvas.className = 'kf-canvas';
    this.grid = bay.state.grid;
    this.air = bay.state.air;
    this.loaded = bay.state.loaded;
    this.over = bay.state.over;
    this.plane = planeArt(bay.color);
    this.back = this.paintBack();
    for (const pid of bay.crew) {
      this.faces.set(pid, api.faceEl(api.player(pid), 14, '', 'idle', { react: false }));
    }
    box.append(this.canvas);
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      const dt = Math.min(0.1, (now - (this.last || now)) / 1000);
      this.last = now;
      this.frame(dt);
    };
    this.raf = requestAnimationFrame(loop);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.canvas.remove();
  }

  /** What the server sent about this bay. */
  set(s: { grid?: Grid; air: PieceRow[]; loaded: number; over: boolean }) {
    this.air = s.air;
    this.loaded = s.loaded;
    this.over = s.over;
    if (!s.grid) return;
    const before = this.grid;
    this.grid = s.grid;
    if (this.pending.length) {
      for (const e of this.pending) this.leaving.push(this.leave(e));
      this.pending = [];
    } else {
      const fresh = s.grid.flatMap((c, i) => (c && !before[i] ? [i] : []));
      if (fresh.length && fresh.length < 8) this.flashes.push({ cells: fresh, t: 0 });
    }
  }

  /** Rows roll off – with the next grid, which no longer has them. */
  load(e: Extract<KofferEvent, { e: 'load' }>) {
    this.pending.push(e);
  }

  takeoff() {
    this.away = 0;
  }

  private leave(e: Extract<KofferEvent, { e: 'load' }>): Leaving {
    const stay = Array.from({ length: ROWS }, (_, y) => y).filter((y) => !e.rows.includes(y));
    const n = e.rows.length;
    const sinks = Array.from({ length: ROWS }, (_, y) => (y < n ? 0 : y - stay[y - n]));
    return { rows: e.rows, cells: e.cells, t: 0, sinks };
  }

  /** x of the bay's first column. */
  private get x0(): number {
    return this.left ? SIDES[this.side] : 0;
  }

  private paintBack(): HTMLCanvasElement {
    const { w, side, left } = this;
    const [canvas, g] = sheet(this.canvas.width, HEIGHT);
    const rect = (c: string, x: number, y: number, a: number, b: number) => {
      g.fillStyle = c;
      g.fillRect(x, y, a, b);
    };
    const s = SIDES[side];
    const sx = left ? 0 : w * C;
    if (side === 'hatch') {
      rect('#3a3357', sx, 0, s, HEIGHT);
      for (let y = 0; y < HEIGHT; y += 12) rect('#332c4e', sx, y, s, 1);
    } else {
      // dusk over the airfield
      const sky = ['#2b2a66', '#3b3a80', '#5a4a96', '#8a5a9c', '#c8708f', '#f09a78'];
      const h = FLOOR / sky.length;
      sky.forEach((c, i) => rect(c, sx, Math.floor(i * h), s, Math.ceil(h)));
      for (let i = 0; i < s / 7; i++)
        rect('#fff4d8', sx + ((i * 47 + 9) % s), (i * 31 + 5) % (FLOOR / 3), 1, 1);
      // far away: the tower and the lights
      rect('#4a3a6e', sx, FLOOR - 22, s, 22);
      for (let i = 0; i < s; i += 13) rect('#ffd23f', sx + i, FLOOR - 16 + ((i * 7) % 9), 1, 1);
    }
    // the bay
    const x0 = this.x0;
    rect('#17122c', x0, 0, w * C, FLOOR);
    for (let y = 0; y < ROWS; y++)
      for (let x = 0; x < w; x++)
        rect((x + y) % 2 ? '#1e1838' : '#221b40', x0 + x * C, TOP + y * C, C - 1, C - 1);
    // the chute's edge: above it is too much
    for (let x = 0; x < w * C; x += 8)
      rect((x / 8) % 2 ? '#1a1026' : '#ffd23f', x0 + x, TOP - 2, 8, 2);
    // walls
    rect('#6a6090', x0, 0, 1, FLOOR);
    rect('#6a6090', x0 + w * C - 1, 0, 1, FLOOR);
    return canvas;
  }

  private frame(dt: number) {
    const { g, w } = this;
    this.time += dt;
    const x0 = this.x0;
    g.drawImage(this.back, 0, 0);
    this.drawPlane(dt);
    this.drawBelt(dt);
    this.drawPile(dt);
    this.drawLeaving(dt);
    this.drawAir(dt);
    if (this.over) {
      g.fillStyle = 'rgba(120, 10, 30, 0.55)';
      g.fillRect(x0, 0, w * C, FLOOR);
    }
  }

  private drawBelt(dt: number) {
    const { g } = this;
    const want = this.leaving.length ? ROLL : 18;
    this.speed += (want - this.speed) * Math.min(1, dt * 12);
    this.roll = (this.roll + this.speed * dt) % 16;
    const W = this.canvas.width;
    g.fillStyle = '#0f0b1e';
    g.fillRect(0, FLOOR, W, BELT);
    g.fillStyle = '#4b4566';
    g.fillRect(0, FLOOR + 1, W, 4);
    g.fillStyle = '#7d769c';
    const at = Math.floor(this.left ? 16 - this.roll : this.roll);
    for (let x = at - 16; x < W; x += 16) {
      g.fillRect(x, FLOOR + 1, 3, 4);
      g.fillRect(x + 5, FLOOR + 7, 6, 6);
    }
  }

  private drawPlane(dt: number) {
    const { g, side } = this;
    const edge = this.left ? this.x0 : this.w * C;
    const dir = this.left ? -1 : 1;
    if (side === 'hatch') {
      g.fillStyle = '#0f0b1e';
      const x = this.left ? 0 : edge + 12;
      g.fillRect(x, FLOOR - 24, SIDES.hatch - 12, 24);
      g.fillStyle = '#ffd23f';
      g.fillRect(x, FLOOR - 26, SIDES.hatch - 12, 2);
      return;
    }
    let dx = 0;
    let dy = 0;
    if (this.away !== null) {
      this.away += dt;
      const t = this.away;
      // roll, lift off – and in co-op the next one comes in
      if (t < TAKEOFF) {
        dx = 130 * t * t;
        dy = -120 * Math.max(0, t - 0.7) ** 2;
      } else if (this.more) {
        const k = Math.min(1, (t - TAKEOFF) / 1.2);
        dx = (1 - k) ** 2 * 240;
        if (k >= 1) this.away = null;
      } else return;
    }
    g.save();
    g.beginPath();
    g.rect(this.left ? 0 : edge, 0, SIDES[side], FLOOR + BELT);
    g.clip();
    g.translate(
      Math.round(edge + dir * (dx + SHAFT - PLANE.door + 2)),
      Math.round(FLOOR - PLANE.belt + dy),
    );
    g.scale(dir, 1);
    g.drawImage(this.plane, 0, 0);
    const lit = Math.round((Math.min(this.goal, this.loaded) / this.goal) * WINDOWS.n);
    const full = this.away !== null;
    for (let i = 0; i < WINDOWS.n; i++) {
      g.fillStyle = '#1a1026';
      g.fillRect(WINDOWS.x + i * WINDOWS.step, WINDOWS.y, 7, 8);
      g.fillStyle = full || i < lit ? '#ffd23f' : '#5f5985';
      g.fillRect(WINDOWS.x + i * WINDOWS.step + 1, WINDOWS.y + 1, 5, 6);
    }
    g.restore();
  }

  /** How far a cell of the pile still hangs above its place: it sinks once the row below has passed. */
  private hang(x: number, y: number): number {
    let up = 0;
    for (const l of this.leaving) {
      const n = l.sinks[y];
      if (!n) continue;
      const gone = this.left ? this.w - x : x + 1;
      const t = l.t - GLOW - (gone * C) / ROLL;
      up += t <= 0 ? n * C : Math.max(0, n * C - (SINK * t * t) / 2);
    }
    return Math.round(up);
  }

  private drawPile(dt: number) {
    const { g, w, grid } = this;
    const x0 = this.x0;
    for (let i = 0; i < grid.length; i++) {
      if (!grid[i]) continue;
      const x = i % w;
      const y = (i - x) / w;
      g.drawImage(cellArt(grid[i]), x0 + x * C, TOP + y * C - this.hang(x, y));
    }
    for (const f of this.flashes) {
      f.t += dt;
      g.fillStyle = `rgba(255, 255, 255, ${Math.max(0, 0.55 - f.t * 4)})`;
      for (const i of f.cells) g.fillRect(x0 + (i % w) * C, TOP + Math.floor(i / w) * C, C, C);
    }
    this.flashes = this.flashes.filter((f) => f.t < 0.14);
  }

  private drawLeaving(dt: number) {
    const { g, w } = this;
    const x0 = this.x0;
    const dir = this.left ? -1 : 1;
    const door = SHAFT + (this.side === 'hatch' ? 6 : 24);
    g.save();
    g.beginPath();
    g.rect(this.left ? x0 - door : x0, 0, w * C + door, FLOOR);
    g.clip();
    for (const l of this.leaving) {
      l.t += dt;
      const gone = Math.max(0, l.t - GLOW) * ROLL;
      l.rows.forEach((row, r) => {
        const y = TOP + row * C;
        for (let x = 0; x < w; x++) {
          // the way beyond the bay's edge: there it comes down to the belt
          const out = gone - (this.left ? x * C : (w - 1 - x) * C);
          const k = Math.max(0, Math.min(1, out / SHAFT));
          const px = Math.round(x0 + x * C + dir * gone);
          const py = Math.round(y + (FLOOR - C - y) * k * k);
          g.drawImage(cellArt(l.cells[r][x]), px, py);
          if (l.t < GLOW + 0.1) {
            g.fillStyle = `rgba(255, 244, 190, ${0.75 - l.t * 2})`;
            g.fillRect(px, py, C, C);
          }
        }
      });
    }
    g.restore();
    this.leaving = this.leaving.filter((l) => (l.t - GLOW) * ROLL < w * C + door + C * 3);
  }

  private drawAir(dt: number) {
    const { g, w } = this;
    const x0 = this.x0;
    const ease = 1 - Math.exp(-dt * 28);
    const ids = new Set(this.air.map((a) => a[1]));
    for (const id of this.shown.keys()) if (!ids.has(id)) this.shown.delete(id);
    g.save();
    g.beginPath();
    g.rect(x0, 0, w * C, FLOOR);
    g.clip();
    const color = (pid: string) => this.api.player(pid).color || '#ffffff';
    // where they would land, below everything in the air; my own piece on top
    const air = [...this.air].sort((a, b) => Number(a[0] === this.me) - Number(b[0] === this.me));
    for (const [pid, , kind, rot, x, y] of air) {
      const to = landing(this.grid, w, { kind, rot, x, y });
      if (to <= y) continue;
      g.globalAlpha = !this.me || pid === this.me ? 0.9 : 0.4;
      this.outline(kind, rot, x0 + x * C, TOP + to * C, color(pid), 1);
    }
    g.globalAlpha = 1;
    for (const [pid, id, kind, rot, x, y] of air) {
      let s = this.shown.get(id);
      if (!s) this.shown.set(id, (s = { x, y }));
      s.x += (x - s.x) * ease;
      s.y += (y - s.y) * ease;
      const px = Math.round(x0 + s.x * C);
      const py = Math.round(TOP + s.y * C);
      for (const [dx, dy, cell] of pieceCells(kind, rot))
        g.drawImage(cellArt(cell), px + dx * C, py + dy * C);
      this.outline(kind, rot, px, py, color(pid), 2);
      const face = this.faces.get(pid);
      if (face && this.bay.crew.length > 1) {
        const [pw] = sizeOf(kind, rot);
        const wide = pw * C;
        // above the piece; in the chute there is no room for it: beside it
        const beside = py < 16;
        const right = px + wide + 1;
        const fx = beside ? (right + 14 > x0 + w * C ? px - 15 : right) : px + wide / 2 - 7;
        g.drawImage(face, Math.round(fx), beside ? Math.max(0, py) : py - 16, 14, 14);
      }
    }
    g.restore();
  }

  /** The outer edge of a piece in its player's colour. */
  private outline(kind: number, rot: number, px: number, py: number, color: string, t: number) {
    const { g } = this;
    g.fillStyle = color;
    for (const [dx, dy, cell] of pieceCells(kind, rot)) {
      const x = px + dx * C;
      const y = py + dy * C;
      if (!(cell & 1)) g.fillRect(x, y, C, t);
      if (!(cell & 2)) g.fillRect(x + C - t, y, t, C);
      if (!(cell & 4)) g.fillRect(x, y + C - t, C, t);
      if (!(cell & 8)) g.fillRect(x, y, t, C);
    }
  }
}
