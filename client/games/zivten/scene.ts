/**
 * The streets on a phone (Canvas 2D): the camera follows my character, everything behind walls and
 * out of sight is dark. My own character moves at once (the same walk() as on the server) and is
 * pulled gently towards where the server has it; the others glide between the ticks.
 */
import { shade } from '/js/common/pixel.js';
import {
  GULLIES,
  NPC_IDS,
  PROPS,
  SIGHT,
  SIGHT_COP,
  SIGHT_DARK,
  SPEED,
  castRay,
  clearLine,
  dist,
  isBuyer,
  npcAt,
  walk,
  type NpcId,
  type PhoneTick,
  type Pt,
  type Wall,
} from '/shared/games/zivten.js';
import { T, drawWalls } from './map.js';
import { drawNpc } from './npcs.js';

export interface Look {
  name: string;
  color: string;
  face: HTMLCanvasElement;
  /** cops see each other's names in blue */
  mate: boolean;
}
export interface Mark extends Pt {
  /** gold: an errand, red: a sabotage to repair */
  hot: boolean;
  /** walks around: the mark goes with them */
  npc?: NpcId;
}

interface Walker extends Pt {
  tx: number;
  ty: number;
  /** walked so far (the legs) */
  way: number;
  left: boolean;
}

/** tiles from the top to the bottom of the screen */
const VIEW_H = 10.5;

type G = CanvasRenderingContext2D;

/** Somebody from the quarter: a coat in the player's colour, a gold chain, their own face. */
export function drawGuy(
  g: G,
  x: number,
  y: number,
  u: number,
  look: Look,
  w: Walker,
  moving: boolean,
) {
  const step = moving ? Math.sin(w.way * 9) : 0;
  const r = (c: string, a: number, b: number, ww: number, hh: number) => {
    g.fillStyle = c;
    g.fillRect(x + a * u, y + b * u, ww * u, hh * u);
  };
  g.fillStyle = 'rgba(0,0,0,.4)';
  g.beginPath();
  g.ellipse(x, y + 5 * u, 6 * u, 2.5 * u, 0, 0, 7);
  g.fill();
  const hop = Math.abs(step) * -1;
  // slippers – everybody wears slippers here
  r('#140c1c', -4, 2 + Math.max(0, step), 3, 4);
  r('#140c1c', 1, 2 + Math.max(0, -step), 3, 4);
  r('#f4f0ff', -4, 5 + Math.max(0, step), 3, 1);
  r('#f4f0ff', 1, 5 + Math.max(0, -step), 3, 1);
  r('#140c1c', -6, -5 + hop, 12, 9);
  r(look.color, -5, -4 + hop, 10, 7);
  r(shade(look.color, 0.7), -5, 1 + hop, 10, 2);
  r('#140c1c', -0.5, -3 + hop, 1, 6);
  r('#ffd23f', -2.5, -3.5 + hop, 5, 1);
  g.save();
  g.translate(x, y + (hop - 9.5) * u);
  if (w.left) g.scale(-1, 1);
  g.drawImage(look.face, -7 * u, -7 * u, 14 * u, 14 * u);
  g.restore();
}

/** Pigeon plague: everybody is a pigeon. */
function drawDove(g: G, x: number, y: number, u: number, w: Walker) {
  const bob = Math.sin(w.way * 12 + w.x) * 0.8;
  const d = w.left ? -1 : 1;
  const r = (c: string, a: number, b: number, ww: number, hh: number) => {
    g.fillStyle = c;
    g.fillRect(x + (d > 0 ? a : -a - ww) * u, y + b * u, ww * u, hh * u);
  };
  r('#ff9a3c', -2, 3, 1, 3);
  r('#ff9a3c', 1, 3, 1, 3);
  r('#140c1c', -8, -5, 14, 9);
  r('#8a93a8', -7, -4, 12, 7);
  r('#5f687c', -7, -2, 8, 3);
  r('#140c1c', 1, -12 + bob, 8, 9);
  r('#5a8a80', 2, -7 + bob, 5, 4);
  r('#8a93a8', 2, -11 + bob, 6, 5);
  r('#ff9a3c', 8, -9 + bob, 3, 2);
  r('#ff4057', 5, -10 + bob, 2, 2);
}

function drawSlipper(g: G, x: number, y: number, u: number, color: string, now: number) {
  const r = (c: string, a: number, b: number, w: number, h: number) => {
    g.fillStyle = c;
    g.fillRect(x + a * u, y + b * u, w * u, h * u);
  };
  g.fillStyle = `rgba(255,64,87,${0.25 + 0.2 * Math.sin(now / 200)})`;
  g.beginPath();
  g.arc(x, y, 10 * u, 0, 7);
  g.fill();
  r('#140c1c', -7, -3, 14, 7);
  r('#f4f0ff', -6, -2, 12, 5);
  r('#140c1c', -1, -4, 7, 8);
  r(color, 0, -3, 5, 6);
  r('#ffffff', 1, -3, 1, 6);
  r('#ffffff', 3, -3, 1, 6);
  // it smells
  for (let i = 0; i < 3; i++) {
    const p = (now / 900 + i / 3) % 1;
    g.globalAlpha = 1 - p;
    r('#a0e060', -5 + i * 4 + Math.sin(p * 9 + i) * 1.2, -6 - p * 8, 1.5, 1.5);
  }
  g.globalAlpha = 1;
}

export class Street {
  canvas = document.createElement('canvas');
  g = this.canvas.getContext('2d')!;
  /** the darkness (drawn at half the resolution) */
  fog = document.createElement('canvas');
  fg = this.fog.getContext('2d')!;
  me: Walker | null = null;
  others = new Map<number, Walker>();
  slippers: PhoneTick['slippers'] = [];
  gully: number | null = null;
  stick = { x: 0, y: 0 };
  marks: Mark[] = [];
  dark = false;
  doves = false;
  cop = false;
  walls: Wall[] = [];
  /** customers who would buy from me right now */
  hungry = new Set<NpcId>();
  /** the server's clock (the people of the quarter walk by it) */
  clock: () => number;
  /** what somebody says: a name and a running number of the line */
  talk: (id: NpcId, n: number) => { name: string; line: string };
  sight = SIGHT;
  map: HTMLCanvasElement;
  looks: Look[];
  /** my index in the tick rows */
  self: number;
  #raf = 0;
  #last = performance.now();
  #ro: ResizeObserver;

  constructor(
    box: HTMLElement,
    map: HTMLCanvasElement,
    looks: Look[],
    self: number,
    clock: Street['clock'],
    talk: Street['talk'],
  ) {
    this.map = map;
    this.looks = looks;
    this.self = self;
    this.clock = clock;
    this.talk = talk;
    this.canvas.className = 'zv-canvas';
    box.prepend(this.canvas);
    this.#ro = new ResizeObserver(() => this.resize());
    this.#ro.observe(box);
    this.resize();
    const frame = (now: number) => {
      this.#raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - this.#last) / 1000);
      this.#last = now;
      this.update(dt);
      this.draw(now);
    };
    this.#raf = requestAnimationFrame(frame);
  }

  destroy() {
    cancelAnimationFrame(this.#raf);
    this.#ro.disconnect();
    this.canvas.remove();
  }

  resize() {
    const b = this.canvas.parentElement!.getBoundingClientRect();
    const k = Math.min(2, devicePixelRatio || 1);
    this.canvas.width = Math.max(1, Math.round(b.width * k));
    this.canvas.height = Math.max(1, Math.round(b.height * k));
    this.fog.width = Math.ceil(this.canvas.width / 2);
    this.fog.height = Math.ceil(this.canvas.height / 2);
  }

  push(t: PhoneTick) {
    const x = t.me[0] / 100,
      y = t.me[1] / 100;
    const jumped = t.gully !== this.gully;
    this.gully = t.gully;
    this.slippers = t.slippers;
    if (!this.me || jumped || Math.hypot(this.me.x - x, this.me.y - y) > 2)
      this.me = { x, y, tx: x, ty: y, way: 0, left: false };
    else Object.assign(this.me, { tx: x, ty: y });
    const seen = new Set<number>();
    for (const [i, a, b] of t.seen) {
      seen.add(i);
      const o = this.others.get(i);
      if (o) Object.assign(o, { tx: a / 100, ty: b / 100 });
      else
        this.others.set(i, {
          x: a / 100,
          y: b / 100,
          tx: a / 100,
          ty: b / 100,
          way: 0,
          left: false,
        });
    }
    for (const i of this.others.keys()) if (!seen.has(i)) this.others.delete(i);
  }

  update(dt: number) {
    const m = this.me;
    if (!m) return;
    const { x: sx, y: sy } = this.stick;
    if (this.gully === null && (sx || sy)) {
      const p = walk(m, sx * SPEED * dt, sy * SPEED * dt);
      m.way += Math.hypot(p.x - m.x, p.y - m.y);
      if (Math.abs(sx) > 0.1) m.left = sx < 0;
      Object.assign(m, p);
    }
    // the server is right: gently while walking (it lags behind a bit), quickly when standing
    const pull = 1 - Math.exp(-dt * (sx || sy ? 1.5 : 8));
    m.x += (m.tx - m.x) * pull;
    m.y += (m.ty - m.y) * pull;
    const glide = 1 - Math.exp(-dt * 12);
    for (const o of this.others.values()) {
      const dx = (o.tx - o.x) * glide,
        dy = (o.ty - o.y) * glide;
      if (Math.abs(dx) > 0.005) o.left = dx < 0;
      o.way += Math.hypot(dx, dy);
      o.x += dx;
      o.y += dy;
    }
    const want = this.cop ? SIGHT_COP : this.dark ? SIGHT_DARK : SIGHT;
    this.sight += (want - this.sight) * (1 - Math.exp(-dt * 4));
  }

  draw(now: number) {
    const { g, canvas: c, me } = this;
    g.imageSmoothingEnabled = false;
    g.fillStyle = '#0a0712';
    g.fillRect(0, 0, c.width, c.height);
    if (!me) return;
    /** pixels per tile, per art pixel */
    const s = c.height / VIEW_H,
      u = s / T;
    const X = (x: number) => (x - me.x) * s + c.width / 2;
    const Y = (y: number) => (y - me.y) * s + c.height / 2;
    g.drawImage(this.map, X(0), Y(0), this.map.width * u, this.map.height * u);
    const time = this.clock();
    drawWalls(g, this.walls, u, X, Y);
    this.lights(X, Y, s, now);
    for (const m of this.marks)
      if (m.npc) {
        const p = npcAt(m.npc, time);
        Object.assign(m, { x: p.x, y: p.y });
      }

    for (const m of this.marks) {
      const p = 0.5 + 0.5 * Math.sin(now / 180);
      g.strokeStyle = m.hot ? '#ff4057' : '#ffe14d';
      g.lineWidth = (1.5 + p) * u;
      g.strokeRect(
        X(m.x) - (9 + p * 2) * u,
        Y(m.y) - (9 + p * 2) * u,
        (18 + p * 4) * u,
        (18 + p * 4) * u,
      );
    }
    for (const [i, x, y] of this.slippers)
      drawSlipper(g, X(x / 100), Y(y / 100), u, this.looks[i]?.color ?? '#4a8cff', now);

    const all: [number, Walker][] = [...this.others];
    if (this.gully === null) all.push([this.self, me]);
    all.sort((a, b) => a[1].y - b[1].y);
    for (const [i, w] of all) {
      const look = this.looks[i];
      if (!look) continue;
      const moving =
        i === this.self
          ? !!(this.stick.x || this.stick.y)
          : Math.hypot(w.tx - w.x, w.ty - w.y) > 0.04;
      if (this.doves) drawDove(g, X(w.x), Y(w.y), u, w);
      else {
        drawGuy(g, X(w.x), Y(w.y), u, look, w, moving);
        g.font = `${Math.round(7 * u)}px VT323, monospace`;
        g.textAlign = 'center';
        g.lineWidth = 2.5 * u;
        g.strokeStyle = '#0d0820';
        g.fillStyle = look.mate ? '#7db4ff' : '#fff';
        g.strokeText(look.name, X(w.x), Y(w.y) - 18.5 * u);
        g.fillText(look.name, X(w.x), Y(w.y) - 18.5 * u);
      }
    }
    this.people(me, X, Y, u, time);
    this.shadows(me, s);
    this.arrows(X, Y, u, now);
  }

  /** Street lamps, and steam from the manholes. */
  lights(X: (x: number) => number, Y: (y: number) => number, s: number, now: number) {
    const { g } = this;
    if (!this.dark)
      for (const p of PROPS) {
        if (p.k !== 'lamp') continue;
        const x = X(p.x + 0.5),
          y = Y(p.y + 0.6);
        // one of them is always broken
        const on = p.x === 21 && Math.sin(now / 90) + Math.sin(now / 370) > 0.6 ? 0.1 : 0.32;
        const glow = g.createRadialGradient(x, y, 0, x, y, s * 2.6);
        glow.addColorStop(0, `rgba(255,220,130,${on})`);
        glow.addColorStop(1, 'rgba(255,220,130,0)');
        g.fillStyle = glow;
        g.fillRect(x - s * 2.6, y - s * 2.6, s * 5.2, s * 5.2);
      }
    g.fillStyle = '#cfd6e6';
    for (const m of GULLIES)
      for (let i = 0; i < 4; i++) {
        const k = (now / 2600 + i / 4 + m.x) % 1;
        const r = s * (0.08 + k * 0.22);
        g.globalAlpha = 0.28 * (1 - k);
        g.fillRect(X(m.x + Math.sin(k * 6 + i) * 0.15) - r / 2, Y(m.y - k * 1.3) - r / 2, r, r);
      }
    g.globalAlpha = 1;
  }

  /** The people of the quarter my character can see. */
  people(me: Pt, X: (x: number) => number, Y: (y: number) => number, u: number, time: number) {
    const { g } = this;
    for (const id of NPC_IDS) {
      const p = npcAt(id, time);
      const d = dist(me, p);
      if (d > this.sight + 0.5 || !clearLine(me, p)) continue;
      const x = X(p.x),
        y = Y(p.y);
      const w = { ...p, tx: p.x, ty: p.y, way: time / 700 };
      if (id === 'dove1' || id === 'dove2') drawDove(g, x, y, u * 0.6, w);
      else if (this.doves) drawDove(g, x, y, u, w);
      else drawNpc(g, id, x, y, u, p, time);
      if (this.doves || id === 'dove1' || id === 'dove2' || id === 'rat') continue;
      const { name, line } = this.talk(id, Math.floor(time / 6000));
      g.textAlign = 'center';
      g.font = `${Math.round(6 * u)}px VT323, monospace`;
      g.lineWidth = 2 * u;
      g.strokeStyle = '#0d0820';
      g.fillStyle = id === 'amt' ? '#ff8a9a' : '#ffd9a0';
      g.strokeText(name, x, y - 19.5 * u);
      g.fillText(name, x, y - 19.5 * u);
      if (isBuyer(id) && this.hungry.has(id)) {
        g.fillStyle = '#6fdc4a';
        g.strokeText('€', x + 10 * u, y - 10 * u);
        g.fillText('€', x + 10 * u, y - 10 * u);
      }
      // they talk for 4 of 6 seconds to whoever is close
      if (d > 4 || time % 6000 > 4000) continue;
      const tw = g.measureText(line).width + 6 * u;
      g.fillStyle = '#0d0820';
      g.fillRect(x - tw / 2 - u, y - 36 * u, tw + 2 * u, 10 * u);
      g.fillStyle = '#f4f0ff';
      g.fillRect(x - tw / 2, y - 35 * u, tw, 8 * u);
      g.fillStyle = '#1a1033';
      g.fillText(line, x, y - 29 * u);
    }
  }

  /** Dark is what is behind walls or too far away. */
  shadows(me: Pt, s: number) {
    const { fog, fg } = this;
    const k = 0.5 * s;
    const cx = fog.width / 2,
      cy = fog.height / 2;
    fg.globalCompositeOperation = 'source-over';
    fg.clearRect(0, 0, fog.width, fog.height);
    fg.fillStyle = 'rgba(8,4,20,.86)';
    fg.fillRect(0, 0, fog.width, fog.height);
    fg.globalCompositeOperation = 'destination-out';
    const glow = fg.createRadialGradient(cx, cy, this.sight * k * 0.65, cx, cy, this.sight * k);
    glow.addColorStop(0, '#000');
    glow.addColorStop(1, 'transparent');
    fg.fillStyle = glow;
    fg.beginPath();
    for (let i = 0; i < 300; i++) {
      const a = (i / 300) * Math.PI * 2;
      // a bit into the wall, so that the fronts of the houses are lit
      const d = (castRay(me, a, this.sight) + 0.7) * k;
      fg.lineTo(cx + Math.cos(a) * d, cy + Math.sin(a) * d);
    }
    fg.fill();
    this.g.imageSmoothingEnabled = true;
    this.g.drawImage(fog, 0, 0, this.canvas.width, this.canvas.height);
  }

  /** The way to what is not on the screen. */
  arrows(X: (x: number) => number, Y: (y: number) => number, u: number, now: number) {
    const { g, canvas: c } = this;
    const w = c.width,
      h = c.height;
    for (const m of this.marks) {
      const dx = X(m.x) - w / 2,
        dy = Y(m.y) - h / 2;
      if (Math.abs(dx) < w * 0.45 && Math.abs(dy) < h * 0.42) continue;
      const k = Math.min((w * 0.3) / (Math.abs(dx) || 1), (h * 0.36) / (Math.abs(dy) || 1));
      g.save();
      g.translate(w / 2 + dx * k, h / 2 + dy * k);
      g.rotate(Math.atan2(dy, dx));
      g.translate(Math.sin(now / 200) * 1.5 * u, 0);
      g.fillStyle = m.hot ? '#ff4057' : '#ffe14d';
      g.strokeStyle = '#0d0820';
      g.lineWidth = 1.5 * u;
      g.beginPath();
      g.moveTo(6 * u, 0);
      g.lineTo(-3 * u, -5 * u);
      g.lineTo(-3 * u, 5 * u);
      g.closePath();
      g.stroke();
      g.fill();
      g.restore();
    }
  }
}
