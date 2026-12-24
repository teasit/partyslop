/**
 * A loading bay on a canvas (TV, phone and PC): the stowed luggage, the pieces in the air with
 * their players' faces, where they would land, and the belt that carries full rows into the plane.
 * It draws at 16 art pixels per cell; CSS scales the canvas.
 *
 * Eight of them run on a TV, so nothing is painted twice: the background with the plane and the pile
 * are pictures of their own, a piece with its outline is one sprite – and a frame in which nothing
 * moved draws nothing (the belt alone: one strip). The pieces fall by themselves (`rowAt`).
 */
import {
  Hold,
  pieceCells,
  rowAt,
  ROWS,
  sizeOf,
  type BayInfo,
  type BayInfoState,
  type BayState,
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
/** the belt when nothing is on it (px/s), and the distance of its marks */
const IDLE = 18;
const MARKS = 16;
/** a selfie may still be loading when its face is drawn: pieces with faces are redrawn this often (s) */
const FACES = 0.5;

interface Leaving {
  rows: number[];
  /** the rows as a picture, one below the other */
  strip: HTMLCanvasElement;
  t: number;
  /** final row → how many rows it sinks */
  sinks: number[];
}

interface Flash {
  cells: number[];
  t: number;
}

/** Where a piece is on the picture: it glides from cell to cell. */
interface Shown {
  x: number;
  y: number;
  /** … in whole pixels, as it was drawn last */
  px: number;
  py: number;
}

/**
 * How much there is beside the bay: `plane`: the whole plane (one bay on a big screen), `tail`:
 * its end with the door, `hatch`: only an opening in the wall.
 */
export type Side = 'plane' | 'tail' | 'hatch';
const SIDES: Record<Side, number> = { plane: 208, tail: 5 * C, hatch: 2 * C };

export const stageWidth = (w: number, side: Side) => w * C + SIDES[side];

export type StageApi = Pick<BaseApi, 'player' | 'faceEl' | 'serverNow'>;

export interface StageOptions {
  api: StageApi;
  bay: BayInfo;
  /** columns of the bay */
  w: number;
  goal: number;
  side: Side;
  left?: boolean;
  me?: string;
  more?: boolean;
}

/** Pieces in their turns with an edge in a player's colour, for all bays; at most so many. */
const sprites = new Map<string, HTMLCanvasElement>();
const SPRITES = 400;

/** All bays on the page share one frame loop; it runs while there are any. */
const stages = new Set<BayStage>();
let raf = 0;
let last = 0;
function loop(now: number) {
  raf = requestAnimationFrame(loop);
  const dt = Math.min(0.1, (now - (last || now)) / 1000);
  last = now;
  for (const s of stages) s.frame(dt, now / 1000);
}
function watch(s: BayStage, on: boolean) {
  if (on) stages.add(s);
  else stages.delete(s);
  if (stages.size && raf) return;
  cancelAnimationFrame(raf);
  raf = stages.size ? requestAnimationFrame(loop) : 0;
  last = 0;
}

export class BayStage {
  canvas: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private hold: Hold;
  /** the pieces in the air in drawing order: my own on top */
  private air: { p: PieceRow; land: number }[] = [];
  private shown = new Map<number, Shown>();
  private leaving: Leaving[] = [];
  private flashes: Flash[] = [];
  /** the sky and the empty bay; `back`: with the plane while it stands at the gate */
  private empty: HTMLCanvasElement;
  private back: HTMLCanvasElement;
  private plane: HTMLCanvasElement;
  private belt: HTMLCanvasElement;
  /** the stowed luggage */
  private pile: HTMLCanvasElement;
  private pg: CanvasRenderingContext2D;
  private faces = new Map<string, HTMLCanvasElement>();
  private loaded: number;
  private over: boolean;
  /** seconds since the plane took off (null: it is at the gate) */
  private away: number | null = null;
  /** the belt: how far it is ahead of its idle pace, how fast it runs, where it was drawn */
  private ahead = 0;
  private speed = IDLE;
  private beltAt = -1;
  private faceAge = 0;
  /** something changed since the last picture */
  private dirty = true;

  private api: StageApi;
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
    const { state } = bay;
    this.api = api;
    this.bay = bay;
    this.w = w;
    this.goal = o.goal;
    this.side = side;
    this.left = !!o.left;
    this.me = o.me ?? '';
    this.more = !!o.more;
    [this.canvas, this.g] = sheet(stageWidth(w, side), HEIGHT, true);
    this.canvas.className = 'kf-canvas';
    this.loaded = state.loaded;
    this.over = state.over;
    this.plane = planeArt(bay.color);
    this.empty = this.paintBack();
    this.back = this.paintGate();
    this.belt = this.paintBelt();
    [this.pile, this.pg] = sheet(w * C, ROWS * C);
    this.hold = new Hold(w, state);
    this.paintPile();
    this.sortAir();
    for (const pid of bay.crew) {
      this.faces.set(pid, api.faceEl(api.player(pid), 14, '', 'idle', { react: false }));
    }
    box.append(this.canvas);
    watch(this, true);
  }

  destroy() {
    watch(this, false);
    this.canvas.remove();
  }

  /** The whole bay again (a new view: after a reconnect). */
  set(s: BayState) {
    this.hold.set(s);
    this.paintPile();
    this.sortAir();
    this.info(s);
  }

  /** What the server says is new. */
  tick(s: Partial<BayInfoState> & { air?: PieceRow[] }) {
    if (s.air) {
      this.hold.fly(s.air);
      this.sortAir();
    }
    this.info(s);
  }

  private info({ loaded = this.loaded, over = this.over }: Partial<BayInfoState>) {
    if (loaded === this.loaded && over === this.over) return;
    this.loaded = loaded;
    this.over = over;
    this.back = this.paintGate();
    this.dirty = true;
  }

  /** A piece came to rest. */
  rest(e: Extract<KofferEvent, { e: 'rest' }>) {
    this.hold.rest(e);
    this.sortAir();
    const cells: number[] = [];
    for (const [dx, dy, cell] of pieceCells(e.kind, e.rot)) {
      const x = e.x + dx;
      const y = e.y + dy;
      if (y < 0) continue;
      this.pg.drawImage(cellArt(cell), x * C, y * C);
      cells.push(y * this.w + x);
    }
    this.flashes.push({ cells, t: 0 });
  }

  /** Full rows roll off. */
  load(rows: number[]) {
    const { w } = this;
    const [strip, g] = sheet(w * C, rows.length * C);
    rows.forEach((y, r) => g.drawImage(this.pile, 0, y * C, w * C, C, 0, r * C, w * C, C));
    const stay = Array.from({ length: ROWS }, (_, y) => y).filter((y) => !rows.includes(y));
    const n = rows.length;
    const sinks = Array.from({ length: ROWS }, (_, y) => (y < n ? 0 : y - stay[y - n]));
    this.leaving.push({ rows, strip, t: 0, sinks });
    // they light up as a whole
    this.flashes = [];
    this.hold.load(rows);
    this.paintPile();
    this.sortAir();
  }

  /** Too much: nothing is in the air any more. */
  close() {
    this.hold.air.clear();
    this.sortAir();
  }

  takeoff() {
    if (this.side === 'hatch') return;
    this.away = 0;
    this.back = this.empty;
  }

  private sortAir() {
    const { hold, me, shown } = this;
    this.air = [...hold.air.values()].sort((a, b) => Number(a.p[0] === me) - Number(b.p[0] === me));
    for (const id of shown.keys()) if (!this.air.some((f) => f.p[1] === id)) shown.delete(id);
    this.dirty = true;
  }

  /** x of the bay's first column. */
  private get x0(): number {
    return this.left ? SIDES[this.side] : 0;
  }

  private paintPile() {
    const { pg, w, pile } = this;
    pg.clearRect(0, 0, pile.width, pile.height);
    this.hold.grid.forEach((cell, i) => {
      if (cell) pg.drawImage(cellArt(cell), (i % w) * C, Math.floor(i / w) * C);
    });
  }

  /** The belt, with room to move by one mark. */
  private paintBelt(): HTMLCanvasElement {
    const W = this.canvas.width + MARKS;
    const [canvas, g] = sheet(W, BELT);
    g.fillStyle = '#0f0b1e';
    g.fillRect(0, 0, W, BELT);
    g.fillStyle = '#4b4566';
    g.fillRect(0, 1, W, 4);
    g.fillStyle = '#7d769c';
    for (let x = 0; x < W; x += MARKS) {
      g.fillRect(x, 1, 3, 4);
      g.fillRect(x + 5, 7, 6, 6);
    }
    return canvas;
  }

  /** The background while the plane stands at the gate. */
  private paintGate(): HTMLCanvasElement {
    if (this.side === 'hatch' || this.away !== null) return this.empty;
    const [canvas, g] = sheet(this.canvas.width, HEIGHT);
    g.drawImage(this.empty, 0, 0);
    this.drawPlane(g, 0, 0);
    return canvas;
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
      const x = left ? 0 : sx + 12;
      rect('#0f0b1e', x, FLOOR - 24, s - 12, 24);
      rect('#ffd23f', x, FLOOR - 26, s - 12, 2);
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

  /** Every frame; `clock`: seconds, the same for all stages. */
  frame(dt: number, clock: number) {
    const { g, w, leaving, flashes } = this;
    const belt = this.runBelt(dt, clock);
    const moved = this.glide(dt);
    this.faceAge += dt;
    const faces = this.bay.crew.length > 1 && this.air.length > 0 && this.faceAge > FACES;
    if (
      !this.dirty &&
      !moved &&
      !faces &&
      !leaving.length &&
      !flashes.length &&
      this.away === null
    ) {
      if (belt !== this.beltAt) this.drawBelt(belt);
      return;
    }
    this.dirty = false;
    this.faceAge = 0;
    g.drawImage(this.back, 0, 0);
    this.fly(dt);
    this.drawBelt(belt);
    this.drawPile(dt);
    if (leaving.length) this.drawLeaving(dt);
    this.drawAir();
    if (this.over) {
      g.fillStyle = 'rgba(120, 10, 30, 0.55)';
      g.fillRect(this.x0, 0, w * C, FLOOR);
    }
  }

  /**
   * The belt's place now (whole pixels). Idle ones go by the clock: all of them move on in the same
   * frame, so the screen is put together less often.
   */
  private runBelt(dt: number, clock: number): number {
    const want = this.leaving.length ? ROLL : IDLE;
    this.speed += (want - this.speed) * Math.min(1, dt * 12);
    this.ahead += (this.speed - IDLE) * dt;
    if (want === IDLE && this.speed < IDLE + 1) {
      this.speed = IDLE;
      this.ahead = Math.round(this.ahead) % MARKS;
    }
    const roll = (clock * IDLE + this.ahead) % MARKS;
    return Math.floor(this.left ? MARKS - roll : roll) % MARKS;
  }

  private drawBelt(at: number) {
    this.beltAt = at;
    this.g.drawImage(this.belt, at - MARKS, FLOOR);
  }

  /** The plane that took off: it rolls, lifts off – and in co-op the next one comes in. */
  private fly(dt: number) {
    if (this.away === null) return;
    this.away += dt;
    const t = this.away;
    if (t < TAKEOFF) this.drawPlane(this.g, 130 * t * t, -120 * Math.max(0, t - 0.7) ** 2);
    else if (this.more) {
      const k = Math.min(1, (t - TAKEOFF) / 1.2);
      this.drawPlane(this.g, (1 - k) ** 2 * 240, 0);
      if (k < 1) return;
      this.away = null;
      this.back = this.paintGate();
      this.dirty = true;
    }
  }

  private drawPlane(g: CanvasRenderingContext2D, dx: number, dy: number) {
    const { side, left } = this;
    const edge = left ? this.x0 : this.w * C;
    const dir = left ? -1 : 1;
    g.save();
    g.beginPath();
    g.rect(left ? 0 : edge, 0, SIDES[side], FLOOR + BELT);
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
    const { g, w, pile, leaving } = this;
    const x0 = this.x0;
    if (!leaving.length) g.drawImage(pile, x0, TOP);
    else {
      // rows that sink equally far do it together, column by column
      for (let y = 0, end = 0; y < ROWS; y = end) {
        end = y + 1;
        while (end < ROWS && leaving.every((l) => l.sinks[end] === l.sinks[y])) end++;
        const h = (end - y) * C;
        for (let x = 0; x < w; x++)
          g.drawImage(pile, x * C, y * C, C, h, x0 + x * C, TOP + y * C - this.hang(x, y), C, h);
      }
    }
    if (!this.flashes.length) return;
    for (const f of this.flashes) {
      f.t += dt;
      g.fillStyle = `rgba(255, 255, 255, ${Math.max(0, 0.55 - f.t * 4)})`;
      for (const i of f.cells) g.fillRect(x0 + (i % w) * C, TOP + Math.floor(i / w) * C, C, C);
    }
    this.flashes = this.flashes.filter((f) => f.t < 0.14);
    // once more without them
    this.dirty ||= !this.flashes.length;
  }

  private drawLeaving(dt: number) {
    const { g, w, left } = this;
    const x0 = this.x0;
    const dir = left ? -1 : 1;
    const door = SHAFT + (this.side === 'hatch' ? 6 : 24);
    g.save();
    g.beginPath();
    g.rect(left ? x0 - door : x0, 0, w * C + door, FLOOR);
    g.clip();
    for (const l of this.leaving) {
      l.t += dt;
      const gone = Math.max(0, l.t - GLOW) * ROLL;
      const glow = l.t < GLOW + 0.1 ? `rgba(255, 244, 190, ${0.75 - l.t * 2})` : '';
      const shift = Math.round(x0 + dir * gone);
      // what is still over the bay moves as one, the rest comes down to the belt one by one
      const out = Math.min(w, Math.ceil(gone / C));
      l.rows.forEach((row, r) => {
        const y = TOP + row * C;
        const put = (x: number, n: number, py: number) => {
          g.drawImage(l.strip, x * C, r * C, n * C, C, shift + x * C, py, n * C, C);
          if (!glow) return;
          g.fillStyle = glow;
          g.fillRect(shift + x * C, py, n * C, C);
        };
        if (out < w) put(left ? out : 0, w - out, y);
        for (let i = 0; i < out; i++) {
          const beyond = gone - i * C;
          // through the door
          if (beyond > door + C) continue;
          const k = Math.min(1, beyond / SHAFT);
          put(left ? i : w - 1 - i, 1, Math.round(y + (FLOOR - C - y) * k * k));
        }
      });
    }
    g.restore();
    this.leaving = this.leaving.filter((l) => (l.t - GLOW) * ROLL < w * C + door + C * 3);
    this.dirty ||= !this.leaving.length;
  }

  /** Moves the pieces towards where they are → whether one is drawn somewhere else now. */
  private glide(dt: number): boolean {
    if (!this.air.length) return false;
    const now = this.api.serverNow();
    const ease = 1 - Math.exp(-dt * 28);
    let moved = false;
    for (const { p, land } of this.air) {
      const x = p[4];
      const y = rowAt(p, land, now);
      let s = this.shown.get(p[1]);
      if (!s) this.shown.set(p[1], (s = { x, y, px: NaN, py: NaN }));
      s.x += (x - s.x) * ease;
      s.y += (y - s.y) * ease;
      const px = Math.round(this.x0 + s.x * C);
      const py = Math.round(TOP + s.y * C);
      if (px === s.px && py === s.py) continue;
      s.px = px;
      s.py = py;
      moved = true;
    }
    return moved;
  }

  private drawAir() {
    const { g, w, me, air } = this;
    if (!air.length) return;
    const x0 = this.x0;
    const now = this.api.serverNow();
    // where they would land, below everything in the air
    for (const { p, land } of air) {
      if (land <= rowAt(p, land, now)) continue;
      const ghost = this.sprite(p, !me || p[0] === me ? 0.9 : 0.4);
      g.drawImage(ghost, x0 + p[4] * C, TOP + land * C);
    }
    const faces = this.bay.crew.length > 1;
    for (const { p } of air) {
      const [pid, id, kind, rot] = p;
      const { px, py } = this.shown.get(id)!;
      g.drawImage(this.sprite(p, 0), px, py);
      const face = faces && this.faces.get(pid);
      if (!face) continue;
      const wide = sizeOf(kind, rot)[0] * C;
      // above the piece; in the chute there is no room for it: beside it
      const beside = py < 16;
      const right = px + wide + 1;
      const fx = beside ? (right + 14 > x0 + w * C ? px - 15 : right) : px + wide / 2 - 7;
      g.drawImage(face, Math.round(fx), beside ? Math.max(0, py) : py - 16, 14, 14);
    }
  }

  /** A piece with its outer edge in its player's colour – `ghost`: only the edge, so opaque. */
  private sprite(p: PieceRow, ghost: number): HTMLCanvasElement {
    const [pid, , kind, rot] = p;
    const color = this.api.player(pid).color || '#ffffff';
    const key = `${kind} ${rot} ${ghost} ${color}`;
    const known = sprites.get(key);
    if (known) return known;
    const [pw, ph] = sizeOf(kind, rot);
    const [canvas, g] = sheet(pw * C, ph * C);
    const t = ghost ? 1 : 2;
    if (ghost) g.globalAlpha = ghost;
    for (const [dx, dy, cell] of pieceCells(kind, rot)) {
      const x = dx * C;
      const y = dy * C;
      if (!ghost) g.drawImage(cellArt(cell), x, y);
      g.fillStyle = color;
      if (!(cell & 1)) g.fillRect(x, y, C, t);
      if (!(cell & 2)) g.fillRect(x + C - t, y, t, C);
      if (!(cell & 4)) g.fillRect(x, y + C - t, C, t);
      if (!(cell & 8)) g.fillRect(x, y, t, C);
    }
    if (sprites.size >= SPRITES) sprites.clear();
    sprites.set(key, canvas);
    return canvas;
  }
}
