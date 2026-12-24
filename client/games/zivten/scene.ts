/**
 * The streets on a phone: the camera follows my character, everything behind walls and out of
 * sight is dark. My own character moves at once (the same walk() as on the server) and is pulled
 * gently towards where the server has it; the others glide between the ticks.
 *
 * Nothing here paints the whole screen in a frame. Three layers lie on top of each other, and the
 * browser's compositor puts them together: the map (painted once, only moved), the people and other
 * moving things (small canvases, patches.ts), and the darkness (half the resolution, painted when
 * I have moved, and only as far as I can see: the rest of it never changes).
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
import { T, WALL_BOX, drawWall, wallAt } from './map.js';
import { drawNpc } from './npcs.js';
import { Patches } from './patches.js';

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
const DARKNESS = 'rgba(8,4,20,.86)';
/** the light of a street lamp: tiles around it, how bright, and when it is about to give up */
const LAMP_R = 2.6;
const LAMP = 0.32;
const LAMP_BROKEN = 0.1;
/** one of them is always broken */
const LAMPS = PROPS.filter((p) => p.k === 'lamp').map((p) => ({
  x: p.x + 0.5,
  y: p.y + 0.6,
  broken: p.x === 21,
}));
/** behind a mini game the street only has to look alive (ms between two frames) */
const BEHIND_MS = 95;
/** a face may get its photo or a new hat later: people who stand still are painted again as well */
const LOOK_MS = 500;
/** what only pulses, steams or strolls is painted 30 times a second at most (ms) */
const SLOW_MS = 33;
/** how far a person reaches from the middle of their body (art pixels; names can be wider) */
const REACH = { side: 13, up: 27, down: 9 };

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

/** A text painted once; its middle on the baseline is at (side, up). */
interface Label {
  c: HTMLCanvasElement;
  side: number;
  up: number;
}

/** The glow of a lamp; `s`: pixels per tile. */
function drawGlow(g: G, x: number, y: number, s: number) {
  const r = s * LAMP_R;
  const glow = g.createRadialGradient(x, y, 0, x, y, r);
  glow.addColorStop(0, `rgba(255,220,130,${LAMP})`);
  glow.addColorStop(1, 'rgba(255,220,130,0)');
  g.fillStyle = glow;
  g.fillRect(x - r, y - r, r * 2, r * 2);
}

/** The way to an errand. */
function drawArrow(g: G, u: number, color: string) {
  g.fillStyle = color;
  g.strokeStyle = '#0d0820';
  g.lineWidth = 1.5 * u;
  g.beginPath();
  g.moveTo(6 * u, 0);
  g.lineTo(-3 * u, -5 * u);
  g.lineTo(-3 * u, 5 * u);
  g.closePath();
  g.stroke();
  g.fill();
}

export class Street {
  /** the layers, one on top of the other */
  view = document.createElement('div');
  /** the map with the light of the lamps on it, T pixels per tile */
  ground = document.createElement('canvas');
  /** the map and all that stands on it: walking moves this one element */
  world = document.createElement('div');
  things: Patches;
  pointers: Patches;
  /** the darkness (at half the resolution) */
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
  /** the map as painted by paintMap() */
  map: HTMLCanvasElement;
  paint: () => HTMLCanvasElement;
  looks: Look[];
  /** my index in the tick rows */
  self: number;
  /** a mini game lies on top */
  busy = false;
  /** the size of the picture (canvas pixels), and how many of them make a CSS pixel */
  w = 1;
  h = 1;
  k = 1;
  #raf = 0;
  #last = performance.now();
  #ro: ResizeObserver;
  /** what the layers show */
  #lit: boolean | null = null;
  #at = '';
  #beat = '';
  #seen: { x: number; y: number; sight: number } | null = null;
  #labels = new Map<string, Label>();

  constructor(
    box: HTMLElement,
    paint: () => HTMLCanvasElement,
    looks: Look[],
    self: number,
    clock: Street['clock'],
    talk: Street['talk'],
  ) {
    this.paint = paint;
    this.map = paint();
    this.looks = looks;
    this.self = self;
    this.clock = clock;
    this.talk = talk;
    this.view.className = 'zv-view';
    this.ground.className = 'zv-ground';
    this.ground.width = this.map.width;
    this.ground.height = this.map.height;
    this.world.className = 'zv-world';
    const things = document.createElement('div'),
      pointers = document.createElement('div');
    this.things = new Patches(things);
    this.pointers = new Patches(pointers);
    this.fog.className = 'zv-fog';
    this.world.append(this.ground, things);
    this.view.append(this.world, this.fog, pointers);
    box.prepend(this.view);
    this.#ro = new ResizeObserver(() => this.resize());
    this.#ro.observe(box);
    this.resize();
    // names that are painted first ask for their fonts – once those are there, paint them again
    if (document.fonts.status === 'loading')
      document.fonts.ready.then(() => {
        this.map = this.paint();
        this.#lit = null;
        this.#labels.clear();
        this.things.repaint();
      });
    const frame = (now: number) => {
      this.#raf = requestAnimationFrame(frame);
      if (this.busy && now - this.#last < BEHIND_MS) return;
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
    this.view.remove();
  }

  resize() {
    const b = this.view.parentElement!.getBoundingClientRect();
    const k = Math.min(2, devicePixelRatio || 1);
    const w = Math.max(1, Math.round(b.width * k)),
      h = Math.max(1, Math.round(b.height * k));
    if (w === this.w && h === this.h && k === this.k) return;
    Object.assign(this, { w, h, k });
    this.fog.width = Math.ceil(w / 2);
    this.fog.height = Math.ceil(h / 2);
    this.fg.fillStyle = DARKNESS;
    this.fg.fillRect(0, 0, this.fog.width, this.fog.height);
    this.#seen = null;
    this.#labels.clear();
    this.things.scale = k;
    this.things.repaint();
    this.pointers.scale = k;
    this.pointers.repaint();
    // (as in draw(): pixels per art pixel, in CSS pixels)
    this.ground.style.transform = `scale(${h / VIEW_H / T / k})`;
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
    const { me, w, h, k, things } = this;
    if (!me) return;
    this.lamps();
    /** pixels per tile, per art pixel */
    const s = h / VIEW_H,
      u = s / T;
    // everything stands on whole pixels, or it would tremble while the camera moves
    const ox = Math.round(w / 2 - me.x * s),
      oy = Math.round(h / 2 - me.y * s);
    const at = `translate3d(${ox / k}px,${oy / k}px,0)`;
    if (at !== this.#at) this.world.style.transform = this.#at = at;
    const X = (x: number) => Math.round(x * s);
    const Y = (y: number) => Math.round(y * s);
    /** is something `r` tiles around (x, y) on the screen? */
    const inView = (x: number, y: number, r: number) =>
      Math.abs(x - me.x) * s < w / 2 + r * s && Math.abs(y - me.y) * s < h / 2 + r * s;
    const time = this.clock();
    const beat = String(Math.floor(now / SLOW_MS));

    this.walls.forEach((wall, i) => {
      if (!wall) return;
      const p = wallAt(i);
      if (!inView(p.x, p.y, 2)) return;
      things.put(`wall${i}`, {
        x: X(p.x),
        y: Y(p.y),
        z: 1,
        box: WALL_BOX.map((v) => v * u) as [number, number, number, number],
        key: `${wall}${this.dark}`,
        paint: (g) => {
          drawWall(g, wall, u, 0, 0);
          if (this.dark) return;
          // the lamps shine on it as on the map
          g.globalCompositeOperation = 'source-atop';
          for (const l of LAMPS) if (!l.broken) drawGlow(g, (l.x - p.x) * s, (l.y - p.y) * s, s);
          g.globalCompositeOperation = 'source-over';
        },
      });
    });
    this.lights(X, Y, inView, s, now, beat);

    this.marks.forEach((m, i) => {
      if (m.npc) {
        const p = npcAt(m.npc, time);
        m.x = p.x;
        m.y = p.y;
      }
      if (!inView(m.x, m.y, 1)) return;
      things.put(`mark${i}`, {
        x: X(m.x),
        y: Y(m.y),
        z: 4,
        box: [13 * u, 13 * u, 13 * u, 13 * u],
        key: beat,
        paint: (g) => {
          const p = 0.5 + 0.5 * Math.sin(now / 180);
          g.strokeStyle = m.hot ? '#ff4057' : '#ffe14d';
          g.lineWidth = (1.5 + p) * u;
          const r = (9 + p * 2) * u;
          g.strokeRect(-r, -r, r * 2, r * 2);
        },
      });
    });
    for (const [i, x, y] of this.slippers)
      things.put(`slipper${i}`, {
        x: X(x / 100),
        y: Y(y / 100),
        z: 5,
        box: [11 * u, 15 * u, 11 * u, 11 * u],
        key: beat,
        paint: (g) => drawSlipper(g, 0, 0, u, this.looks[i]?.color ?? '#4a8cff', now),
      });

    const all: [number, Walker][] = [...this.others];
    if (this.gully === null) all.push([this.self, me]);
    all.sort((a, b) => a[1].y - b[1].y);
    all.forEach(([i, p], rank) => {
      const look = this.looks[i];
      if (!look) return;
      const mine = i === this.self;
      const moving = mine
        ? !!(this.stick.x || this.stick.y)
        : Math.hypot(p.tx - p.x, p.ty - p.y) > 0.04;
      const name = this.doves ? null : this.label(look.name, 7 * u, look.mate ? '#7db4ff' : '#fff');
      const side = Math.max(REACH.side * u, name?.side ?? 0);
      things.put(`guy${i}`, {
        // I am always in the middle
        x: mine ? Math.round(w / 2) - ox : X(p.x),
        y: mine ? Math.round(h / 2) - oy : Y(p.y),
        z: 10 + rank,
        box: [side, REACH.up * u, side, REACH.down * u],
        key:
          moving || (this.doves && p.x !== p.tx)
            ? null
            : `${this.doves}${p.left}${look.mate}${Math.floor(now / LOOK_MS)}`,
        paint: (g) => {
          if (this.doves) return drawDove(g, 0, 0, u, p);
          drawGuy(g, 0, 0, u, look, p, moving);
          this.write(g, name!, 0, -18.5 * u);
        },
      });
    });
    this.people(me, X, Y, u, time, beat);
    this.shadows(me, s);
    if (beat !== this.#beat) this.arrows(u, s, now);
    this.#beat = beat;
    things.end();
  }

  /** The map under the light of the lamps – painted again when the light goes out or comes back. */
  lamps() {
    if (this.#lit === !this.dark) return;
    this.#lit = !this.dark;
    const g = this.ground.getContext('2d')!;
    g.drawImage(this.map, 0, 0);
    if (this.#lit) for (const l of LAMPS) if (!l.broken) drawGlow(g, l.x * T, l.y * T, T);
  }

  /** The broken street lamp, and steam from the manholes. */
  lights(
    X: (x: number) => number,
    Y: (y: number) => number,
    inView: (x: number, y: number, r: number) => boolean,
    s: number,
    now: number,
    beat: string,
  ) {
    const { things } = this;
    const r = LAMP_R * s;
    if (!this.dark)
      LAMPS.forEach((l, i) => {
        if (!l.broken || !inView(l.x, l.y, LAMP_R)) return;
        const out = Math.sin(now / 90) + Math.sin(now / 370) > 0.6;
        things.put(`lamp${i}`, {
          x: X(l.x),
          y: Y(l.y),
          z: 2,
          box: [r, r, r, r],
          key: 'glow',
          paint: (g) => drawGlow(g, 0, 0, s),
          opacity: out ? LAMP_BROKEN / LAMP : 1,
        });
      });
    GULLIES.forEach((m, n) => {
      if (!inView(m.x, m.y, 1.5)) return;
      things.put(`steam${n}`, {
        x: X(m.x),
        y: Y(m.y),
        z: 3,
        box: [0.32 * s, 1.5 * s, 0.32 * s, 0.1 * s],
        key: beat,
        paint: (g) => {
          g.fillStyle = '#cfd6e6';
          for (let i = 0; i < 4; i++) {
            const k = (now / 2600 + i / 4 + m.x) % 1;
            const r = s * (0.08 + k * 0.22);
            g.globalAlpha = 0.28 * (1 - k);
            g.fillRect(Math.sin(k * 6 + i) * 0.15 * s - r / 2, -k * 1.3 * s - r / 2, r, r);
          }
          g.globalAlpha = 1;
        },
      });
    });
  }

  /** A text with a dark edge (white on nothing is unreadable), painted once and kept. */
  label(text: string, px: number, color: string): Label {
    const id = `${text}|${px}|${color}`;
    let label = this.#labels.get(id);
    if (label) return label;
    const c = document.createElement('canvas');
    const g = c.getContext('2d')!;
    const font = `${Math.round(px)}px VT323, monospace`;
    g.font = font;
    label = {
      c,
      // the edge reaches out by a bit less than a fifth of the letters' size
      side: Math.ceil(g.measureText(text).width / 2 + px * 0.4),
      up: Math.ceil(px * 1.1),
    };
    c.width = label.side * 2;
    c.height = label.up + Math.ceil(px * 0.5);
    g.font = font;
    g.textAlign = 'center';
    g.lineWidth = (px * 2.5) / 7;
    g.strokeStyle = '#0d0820';
    g.fillStyle = color;
    g.strokeText(text, label.side, label.up);
    g.fillText(text, label.side, label.up);
    this.#labels.set(id, label);
    return label;
  }

  /** Puts a label where fillText() would write it (centred, on the baseline `y`). */
  write(g: G, { c, side, up }: Label, x: number, y: number) {
    g.drawImage(c, Math.round(x) - side, Math.round(y) - up);
  }

  /** The people of the quarter my character can see. */
  people(
    me: Pt,
    X: (x: number) => number,
    Y: (y: number) => number,
    u: number,
    time: number,
    beat: string,
  ) {
    const { things } = this;
    NPC_IDS.forEach((id, n) => {
      const p = npcAt(id, time);
      const d = dist(me, p);
      if (d > this.sight + 0.5 || !clearLine(me, p)) return;
      const x = X(p.x),
        y = Y(p.y),
        z = 40 + n * 2;
      const pigeon = id === 'dove1' || id === 'dove2';
      if (this.doves || pigeon) {
        const w = { ...p, tx: p.x, ty: p.y, way: time / 700 };
        const v = pigeon ? u * 0.6 : u;
        const box = [REACH.side * v, REACH.up * v, REACH.side * v, REACH.down * v] as const;
        things.put(id, { x, y, z, box, key: beat, paint: (g) => drawDove(g, 0, 0, v, w) });
        return;
      }
      const talks = id !== 'rat';
      const { name, line } = talks
        ? this.talk(id, Math.floor(time / 6000))
        : { name: '', line: '' };
      const label = talks ? this.label(name, 6 * u, id === 'amt' ? '#ff8a9a' : '#ffd9a0') : null;
      const buys = isBuyer(id) && this.hungry.has(id);
      const side = Math.max(REACH.side * u, label?.side ?? 0);
      things.put(id, {
        x,
        y,
        z,
        box: [side, REACH.up * u, side, REACH.down * u],
        key: p.moving ? beat : `${p.left}${buys}`,
        paint: (g) => {
          drawNpc(g, id, 0, 0, u, p, time);
          if (label) this.write(g, label, 0, -19.5 * u);
          if (buys) this.write(g, this.label('€', 6 * u, '#6fdc4a'), 10 * u, -10 * u);
        },
      });
      // they talk for 4 of 6 seconds to whoever is close
      if (!talks || d > 4 || time % 6000 > 4000) return;
      const font = `${Math.round(6 * u)}px VT323, monospace`;
      this.fg.font = font;
      const half = this.fg.measureText(line).width / 2 + 3 * u;
      things.put(`${id}-says`, {
        x,
        y,
        z: z + 1,
        box: [half + u, 36 * u, half + u, -26 * u],
        key: line,
        paint: (g) => {
          g.fillStyle = '#0d0820';
          g.fillRect(-half - u, -36 * u, half * 2 + 2 * u, 10 * u);
          g.fillStyle = '#f4f0ff';
          g.fillRect(-half, -35 * u, half * 2, 8 * u);
          g.fillStyle = '#1a1033';
          g.font = font;
          g.textAlign = 'center';
          g.fillText(line, 0, -29 * u);
        },
      });
    });
  }

  /** Dark is what is behind walls or too far away. */
  shadows(me: Pt, s: number) {
    const { fog, fg, sight } = this;
    const k = 0.5 * s;
    const old = this.#seen;
    // less than a quarter of a pixel makes no difference
    if (
      old &&
      Math.hypot(old.x - me.x, old.y - me.y) * k < 0.25 &&
      Math.abs(old.sight - sight) * k < 0.25
    )
      return;
    const cx = fog.width / 2,
      cy = fog.height / 2;
    // around what I saw and see it stays dark anyway
    const r = Math.ceil(Math.max(old?.sight ?? sight, sight) * k) + 1;
    const x0 = Math.max(0, Math.floor(cx - r)),
      y0 = Math.max(0, Math.floor(cy - r)),
      w = Math.min(fog.width, Math.ceil(cx + r)) - x0,
      h = Math.min(fog.height, Math.ceil(cy + r)) - y0;
    fg.globalCompositeOperation = 'source-over';
    fg.clearRect(x0, y0, w, h);
    fg.fillStyle = DARKNESS;
    fg.fillRect(x0, y0, w, h);
    fg.globalCompositeOperation = 'destination-out';
    const glow = fg.createRadialGradient(cx, cy, sight * k * 0.65, cx, cy, sight * k);
    glow.addColorStop(0, '#000');
    glow.addColorStop(1, 'transparent');
    fg.fillStyle = glow;
    fg.beginPath();
    for (let i = 0; i < 300; i++) {
      const a = (i / 300) * Math.PI * 2;
      // a bit into the wall, so that the fronts of the houses are lit
      const d = (castRay(me, a, sight) + 0.7) * k;
      fg.lineTo(cx + Math.cos(a) * d, cy + Math.sin(a) * d);
    }
    fg.fill();
    this.#seen = { x: me.x, y: me.y, sight };
  }

  /** The way to what is not on the screen. */
  arrows(u: number, s: number, now: number) {
    const { w, h, me, pointers } = this;
    this.marks.forEach((m, i) => {
      const dx = (m.x - me!.x) * s,
        dy = (m.y - me!.y) * s;
      if (Math.abs(dx) < w * 0.45 && Math.abs(dy) < h * 0.42) return;
      const k = Math.min((w * 0.3) / (Math.abs(dx) || 1), (h * 0.36) / (Math.abs(dy) || 1));
      const color = m.hot ? '#ff4057' : '#ffe14d';
      pointers.put(`arrow${i}`, {
        x: w / 2 + dx * k,
        y: h / 2 + dy * k,
        z: i,
        box: [6 * u, 8 * u, 9 * u, 8 * u],
        key: color,
        paint: (g) => drawArrow(g, u, color),
        turn: Math.atan2(dy, dx),
        ahead: Math.sin(now / 200) * 1.5 * u,
      });
    });
    pointers.end();
  }
}
