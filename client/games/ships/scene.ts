/**
 * The 3D sea of Schiffe versenken, the same for the TV, the phones and a PC: every player has a
 * square of water with a small island behind it, where the captain stands next to the gun. A volley
 * is played from the times of `schedule()`: shells fly, water spouts or fire where they land, and
 * every ship that lost its last cell comes up, breaks and goes down while the camera flies there.
 */
import {
  Billboard,
  BurstParticles,
  Container3D,
  Effects,
  Environment,
  FlatMaterial,
  Geo,
  LIQUIDS,
  MOODS,
  Mesh3D,
  ModelKit,
  Stage3D,
  Water,
  asWritten,
  fitGrid,
  moodStage,
  rgbOf,
  rotate,
  shakeCamera,
  softDot,
  type Mood,
  type ModelNode,
  type RGB,
} from '/js/common/3d/index.js';
import { Shake } from '/js/common/shake.js';
import type { Look } from '/js/common/pixel.js';
import type { Emote } from '/shared/protocol.js';
import {
  FLIGHT_MS,
  SINK_MS,
  cellsOf,
  schedule,
  shallows,
  type Aim,
  type Schedule,
  type SeaView,
  type Ship,
  type Volley,
} from '/shared/games/ships.js';
import { WAVES } from '/shared/scenery/waves.js';
import { fieldGun } from '/shared/models/packs/battlefield.js';
import { rowboat } from '/shared/models/packs/island.js';
import { Sculpt } from '/shared/models/sculpt.js';
import { Lens, type Inset, type P3, type Rect, type Shot3 } from './camera.js';
import { CELL, HALVES, outline } from './fleet.js';

export interface Captain {
  pid: string;
  color: string;
  look: Look;
}

/** What happens, for the sounds and the captions of the page. */
export type Beat =
  | { kind: 'fire' | 'hit' | 'miss'; by: string; sea: string }
  /** a ship comes up, blows up, goes down */
  | { kind: 'up' | 'blast' | 'down'; by: string; sea: string; ship: Ship; last: boolean }
  /** the camera is done with the ship */
  | { kind: 'gone' };

/** One player's water: the middle of it in the world. */
interface Field {
  view: SeaView;
  cap: Captain;
  x: number;
  z: number;
  marks: Container3D;
  gun: ModelNode;
  boat: ModelNode;
  man: Billboard;
  /** the gun kicks (s left) */
  kick: number;
  emote: Emote | null;
  emoteT: number;
  /** cells that burn */
  fires: number[];
}

interface Shell {
  node: Mesh3D;
  from: P3;
  to: P3;
  shot: number;
  color: number;
  due: number;
}

/** A ship in the scene: its two halves on one node. */
interface Hulk {
  node: Container3D;
  stern: Container3D;
  bow: Container3D;
}

interface Sinking extends Hulk {
  ship: Ship;
  field: Field;
  by: string;
  last: boolean;
  /** what has happened already */
  step: number;
  bubble: number;
}

const FOV = 38;
/** the grid lies just above the waves (m) */
const TOP = 0.14;
/** room behind a sea for the island, and in front of it for the name (m) */
const BACK = 6;
/** from the edge of a sea to the middle of its island: the letters stay free (m) */
const ISLE = 4.8;
const FRONT = 3.6;
const SIDE = 2.8;
/** the smallest a name is written (px high, in two lines): it gets that much room */
const NAME_PX = 58;
/** how steeply the camera looks down on all seas: the steepest that costs no size */
const PITCHES = [74, 68, 62, 56];
const DAY: Mood = { ...MOODS.day, fog: { color: MOODS.day.fog.color, near: 170, far: 560 } };
const WHITE = 0xffffff;
const NO_INSET: Inset = { left: 0.02, right: 0.02, top: 0.02, bottom: 0.02 };

const ease = (k: number) => {
  const q = Math.max(0, Math.min(1, k));
  return q * q * (3 - 2 * q);
};

/** a flat ring or disc lying on the water */
function flat(g: Geo, x: number, y: number, z: number, r1: number, r0: number, c: RGB, a = 1) {
  const N = 12;
  const from = g.count;
  const p = (i: number, r: number) => {
    const w = (-i / N) * Math.PI * 2;
    return [x + Math.cos(w) * r, y, z + Math.sin(w) * r];
  };
  if (r0 <= 0)
    g.poly(
      Array.from({ length: N }, (_, i) => p(i, r1)),
      c,
    );
  else for (let i = 0; i < N; i++) g.poly([p(i, r0), p(i, r1), p(i + 1, r1), p(i + 1, r0)], c);
  for (let i = from; i < g.count; i++) g.col[i * 4 + 3] = a;
}

/** a flat rectangle */
function slab(g: Geo, x0: number, z0: number, x1: number, z1: number, y: number, c: RGB, a = 1) {
  const from = g.count;
  g.poly(
    [
      [x0, y, z0],
      [x0, y, z1],
      [x1, y, z1],
      [x1, y, z0],
    ],
    c,
  );
  for (let i = from; i < g.count; i++) g.col[i * 4 + 3] = a;
}

export class SeaScene {
  stage: Stage3D;
  ready: Promise<void>;
  built = false;
  readonly size: number;
  onBeat: (b: Beat) => void = () => {};
  /** the seas changed on the way (a shot landed, a ship is gone) */
  onSeas: (seas: SeaView[]) => void = () => {};
  /** every frame, once the camera stands */
  onView: () => void = () => {};
  /** what stays free of the page's own things around the seas */
  inset: Inset = NO_INSET;
  private box: HTMLElement;
  private now: () => number;
  private captains: Captain[];
  private start: SeaView[];
  private fields = new Map<string, Field>();
  private kit!: ModelKit;
  private water!: Water;
  private fx!: Effects;
  private spout!: BurstParticles;
  private smoke!: BurstParticles;
  private paint!: FlatMaterial;
  private overlay!: Container3D;
  private shake = new Shake();
  private lens = new Lens(FOV, 1);
  private cam: Shot3 | null = null;
  private shape = '';
  /** in front of a sea (m), see NAME_PX */
  private front = FRONT;
  /** where the camera stands to see all, or one sea – until something changes */
  private still: { key: string; shot: Shot3 } | null = null;
  private focus: string | null = null;
  private volley: {
    v: Volley;
    plan: Schedule;
    fired: number;
    landed: number;
    sunk: number;
  } | null = null;
  private shells: Shell[] = [];
  private sinking: Sinking | null = null;
  private gone: { node: Container3D; t: number }[] = [];
  private fleets = new Map<
    string,
    { hulks: (Hulk & { ship: Ship; rise: number })[]; bad: Mesh3D }
  >();
  private pins: Mesh3D[] = [];
  private cursor: Mesh3D | null = null;
  private t = 0;
  private due = 0;

  constructor(o: {
    parent: HTMLElement;
    captains: Captain[];
    seas: SeaView[];
    size: number;
    /** the server's time */
    now: () => number;
    key: string;
  }) {
    this.box = o.parent;
    this.size = o.size;
    this.captains = o.captains;
    this.start = o.seas;
    this.now = o.now;
    this.stage = new Stage3D({
      parent: o.parent,
      scale: 'auto',
      key: o.key,
      ...moodStage(DAY),
      fov: FOV,
      near: 0.5,
      far: 900,
    });
    this.ready = this.stage.ready.then(() => {
      if (this.stage.destroyed) return;
      this.build();
      this.stage.onFrame((dt) => this.frame(dt));
    });
  }

  private get lean() {
    return this.stage.quality?.lean ?? false;
  }

  /** half the side of a sea (m) */
  private get half() {
    return (this.size * CELL) / 2;
  }

  // ------------------------------------------------------------------ building it

  private build() {
    const { root } = this.stage.view;
    this.kit = new ModelKit(root);
    new Environment(this.stage, DAY, { ground: false, water: false, weather: false });
    this.water = new Water(
      root,
      { ...LIQUIDS.sea, shine: 0.35, light: 0x3f8fdc },
      { waves: WAVES.lake, core: 60, step: 2.4 },
    );
    this.fx = new Effects(root);
    const puffs = {
      parent: root,
      texture: softDot(),
      blendMode: 'normal' as const,
      alphaEnd: 0,
    };
    // the column of water of a miss, and foam round a ship that goes down
    this.spout = new BurstParticles({
      ...puffs,
      capacity: 420,
      life: [0.5, 1.15],
      size: [0.5, 1],
      sizeEnd: [1, 1.8],
      alpha: 0.95,
      color: 0xffffff,
      colorEnd: 0xbdeaff,
      gravity: 13,
      drag: 0.4,
    });
    // trails and what burns
    this.smoke = new BurstParticles({
      ...puffs,
      capacity: 520,
      life: [0.7, 1.5],
      size: [0.35, 0.6],
      sizeEnd: [1, 1.7],
      alpha: 0.7,
      color: 0xffffff,
      colorEnd: 0xffffff,
      gravity: -1.6,
      drag: 0.8,
    });
    this.paint = new FlatMaterial({
      baseColor: WHITE,
      alphaMode: 'blend',
      doubleSided: true,
      extraBits: [asWritten],
    });
    this.overlay = new Container3D();
    this.captains.forEach((cap, i) => this.addField(cap, this.start[i]));
    this.arrange();
    this.built = true;
  }

  private mesh(g: Geo, parent: Container3D): Mesh3D {
    const m = new Mesh3D({ geometry: g.build(), material: this.paint });
    parent.addChild(m);
    return m;
  }

  /** The grid with its letters and numbers. */
  private grid(color: RGB): Geo {
    const g = new Geo();
    const h = this.half;
    slab(g, -h, -h, h, h, TOP - 0.05, rgbOf(0x0a3a7a), 0.34);
    for (let i = 0; i <= this.size; i++) {
      const edge = i === 0 || i === this.size;
      const [w, p] = [edge ? 0.13 : 0.045, i * CELL - h];
      const [c, a] = edge ? [color, 1] : [rgbOf(0xd8f4ff), 0.62];
      const y = edge ? TOP + 0.02 : TOP;
      slab(g, p - w, -h - w, p + w, h + w, y, c, a);
      slab(g, -h - w, p - w, h + w, p + w, y, c, a);
    }
    const s = new Sculpt({ ground: false });
    for (let i = 0; i < this.size; i++) {
      const p = (i + 0.5) * CELL - h;
      const text = (label: string, x: number, z: number) =>
        s.put({ x, y: TOP, z, tilt: -Math.PI / 2 }, () => s.label(label, 0.17, WHITE, { d: 0 }));
      text(String.fromCharCode(65 + i), p, -h - 0.35);
      text(String(i + 1), -h - 1.1, p + 0.5);
    }
    const from = g.count;
    g.pos.push(...s.pos);
    g.nor.push(...s.nor);
    g.col.push(...s.col);
    g.uv.push(...s.uv);
    g.idx.push(...s.idx.map((n) => n + from));
    return g;
  }

  /** The island of a captain. */
  private island(): Geo {
    const g = new Geo();
    g.cone(0, -0.6, 0, 4.1, 2.9, 1, 14, rgbOf(0xf0d890));
    const top = (r: number, y: number, c: number) =>
      g.poly(
        Array.from({ length: 14 }, (_, i) => {
          const a = (-i / 14) * Math.PI * 2;
          return [Math.cos(a) * r, y, Math.sin(a) * r];
        }),
        rgbOf(c),
      );
    top(2.9, 0.4, 0xf0d890);
    g.cone(0, 0.38, 0, 2.5, 2.2, 0.3, 12, rgbOf(0x4c9a38));
    top(2.2, 0.68, 0x6cc04a);
    return g;
  }

  private addField(cap: Captain, view: SeaView) {
    const root = new Container3D();
    this.stage.view.root.addChild(root);
    const tint = parseInt(cap.color.slice(1), 16);
    this.mesh(this.grid(rgbOf(tint)), root);
    const isle = new Mesh3D({ geometry: this.island().build(), material: this.kit.solid });
    isle.position.set(0, 0, -this.half - ISLE);
    root.addChild(isle);
    const marks = new Container3D();
    root.addChild(marks);
    const gun = this.kit.add(fieldGun, { tint, scale: 1.15, x: 1.1, y: 0.66 }, isle);
    const boat = this.kit.add(rowboat, { tint, scale: 1.5, x: 0.4, z: 2.6, turn: 1.5 }, isle);
    boat.node.visible = false;
    const man = new Billboard(cap.look, 3);
    this.stage.view.root.addChild(man.node);
    this.fields.set(cap.pid, {
      view: structuredClone(view),
      cap,
      x: 0,
      z: 0,
      marks,
      gun,
      boat,
      man,
      kick: 0,
      emote: null,
      emoteT: 0,
      fires: [],
    });
  }

  /** Lays the seas out for the shape of the picture. */
  private arrange() {
    const { width, height } = this.stage.app.screen;
    const shape = `${width}x${height}`;
    if (shape === this.shape) return;
    this.shape = shape;
    this.lens.aspect = width / height;
    const { left, right, top, bottom } = this.inset;
    const [W, H] = [width * (1 - left - right), height * (1 - top - bottom)];
    const n = this.fields.size;
    const w = this.half * 2 + SIDE;
    // (from the side the seas look less deep)
    const grid = (front: number) => fitGrid(n, W, H, w / ((this.half * 2 + BACK + front) * 0.86));
    this.front = Math.max(FRONT, Math.min(9, (NAME_PX * w) / grid(FRONT).w));
    const { cols } = grid(this.front);
    const h = this.half * 2 + BACK + this.front;
    const rows = Math.ceil(n / cols);
    [...this.fields.values()].forEach((f, i) => {
      const row = Math.floor(i / cols);
      const inRow = row === rows - 1 ? n - row * cols : cols;
      f.x = ((i % cols) - (inRow - 1) / 2) * w;
      f.z = (row - (rows - 1) / 2) * h;
      f.marks.parent!.position.set(f.x, 0, f.z);
      this.redraw(f);
    });
    this.cam = null;
  }

  // ------------------------------------------------------------------ what the page says

  /** The seas as they are (no volley), or before the volley that flies. */
  update(seas: SeaView[], volley: Volley | null) {
    if (!this.built) {
      this.start = seas;
      this.ready.then(() => this.built && this.update(seas, volley));
      return;
    }
    // the same volley again (a phone came back): it goes on
    if (volley && this.volley?.v.at === volley.at) return;
    this.clear();
    for (const v of seas) {
      const f = this.fields.get(v.pid);
      if (!f) continue;
      f.view = structuredClone(v);
      this.redraw(f);
    }
    this.volley = volley && {
      v: volley,
      plan: schedule(volley.shots),
      fired: 0,
      landed: 0,
      sunk: 0,
    };
    this.tell();
  }

  private tell() {
    this.onSeas([...this.fields.values()].map((f) => structuredClone(f.view)));
  }

  /** The camera looks at one sea (null: at all of them). */
  look(pid: string | null) {
    this.focus = pid;
  }

  /** The own ships, on the phone of their captain; `bad`: those that lie wrong. */
  fleet(pid: string, ships: Ship[], bad: Set<number> = new Set()) {
    if (!this.built) return void this.ready.then(() => this.built && this.fleet(pid, ships, bad));
    const f = this.fields.get(pid);
    if (!f) return;
    let own = this.fleets.get(pid);
    if (!own) {
      const hulks = ships.map((ship) => ({ ...this.hulk(ship, f), ship, rise: 1 }));
      own = { hulks, bad: this.mesh(new Geo(), f.marks.parent!) };
      this.fleets.set(pid, own);
    }
    const g = new Geo();
    ships.forEach((ship, i) => {
      const h = own.hulks[i];
      h.ship = ship;
      this.moor(h, ship, f);
      if (bad.has(i))
        for (const c of cellsOf(ship, this.size)) {
          const p = this.at(f, c);
          const q = CELL / 2;
          slab(
            g,
            p.x - f.x - q,
            p.z - f.z - q,
            p.x - f.x + q,
            p.z - f.z + q,
            TOP + 0.03,
            rgbOf(0xff4057),
            0.6,
          );
        }
    });
    own.bad.destroy({ geometry: true });
    own.bad = this.mesh(g, f.marks.parent!);
  }

  /** At the end: the ships nobody found come up. */
  reveal(found: { pid: string; ships: Ship[] }[], winner: string | null) {
    if (!this.built) {
      this.ready.then(() => this.built && this.reveal(found, winner));
      return;
    }
    for (const { pid, ships } of found) {
      const f = this.fields.get(pid);
      if (!f || this.fleets.has(pid)) continue;
      this.fleets.set(pid, {
        hulks: ships.map((ship, i) => ({ ...this.hulk(ship, f), ship, rise: -0.25 * i })),
        bad: this.mesh(new Geo(), f.marks.parent!),
      });
    }
    const w = winner && this.fields.get(winner);
    if (w) for (const dx of [-1, 1]) this.fx.confetti(w.x + dx * this.half, 0.5, w.z, { n: 120 });
  }

  /** Marks where I aim. */
  aims(list: Aim[]) {
    if (!this.built) return void this.ready.then(() => this.built && this.aims(list));
    for (const p of this.pins) p.destroy({ geometry: true });
    this.pins = [];
    for (const a of list) {
      const f = this.fields.get(a.sea);
      if (!f) continue;
      const g = new Geo();
      const c = rgbOf(0xffd23f);
      flat(g, 0, 0, 0, 0.86, 0.66, c);
      flat(g, 0, 0, 0, 0.2, 0, c);
      for (let i = 0; i < 4; i++) {
        const [x, z] = [
          [1, 0],
          [0, 1],
          [-1, 0],
          [0, -1],
        ][i];
        slab(
          g,
          x * 0.72 - 0.07 - Math.abs(x) * 0.28,
          z * 0.72 - 0.07 - Math.abs(z) * 0.28,
          x * 0.72 + 0.07 + Math.abs(x) * 0.28,
          z * 0.72 + 0.07 + Math.abs(z) * 0.28,
          0.01,
          c,
        );
      }
      const m = this.mesh(g, this.stage.view.root);
      const p = this.at(f, a.cell);
      m.position.set(p.x, TOP + 0.12, p.z);
      this.pins.push(m);
    }
  }

  /** The cell the keys stand on (null: none). */
  point(at: Aim | null) {
    if (!this.built) return;
    if (!this.cursor) {
      const g = new Geo();
      const [o, w] = [CELL / 2, 0.16];
      const c = rgbOf(WHITE);
      slab(g, -o, -o, o, -o + w, 0, c);
      slab(g, -o, o - w, o, o, 0, c);
      slab(g, -o, -o, -o + w, o, 0, c);
      slab(g, o - w, -o, o, o, 0, c);
      this.cursor = this.mesh(g, this.stage.view.root);
    }
    const f = at && this.fields.get(at.sea);
    this.cursor.visible = !!f;
    if (!f) return;
    const p = this.at(f, at.cell);
    this.cursor.position.set(p.x, TOP + 0.08, p.z);
  }

  /** What lies under a point of the page: a cell of a sea (as whole and broken numbers), or null. */
  pick(clientX: number, clientY: number): { sea: string; x: number; y: number } | null {
    if (!this.cam) return null;
    const r = this.box.getBoundingClientRect();
    const p = this.lens.ground(
      this.cam,
      (clientX - r.left) / r.width,
      (clientY - r.top) / r.height,
      TOP,
    );
    if (!p) return null;
    for (const f of this.fields.values()) {
      const [x, y] = [(p.x - f.x + this.half) / CELL, (p.z - f.z + this.half) / CELL];
      if (x >= -0.4 && y >= -0.4 && x < this.size + 0.4 && y < this.size + 0.4) {
        const clamp = (v: number) => Math.max(0, Math.min(this.size - 0.001, v));
        return { sea: f.cap.pid, x: clamp(x), y: clamp(y) };
      }
    }
    return null;
  }

  /**
   * Where the name of a sea belongs on the page (percent of the picture), and how wide the sea is
   * there; null: out of the picture, or the camera is with a ship.
   */
  label(pid: string): { x: number; y: number; w: number } | null {
    const f = this.fields.get(pid);
    if (!f || !this.cam || this.sinking) return null;
    if (this.focus && this.focus !== pid) return null;
    const z = f.z + this.half + 0.5;
    const l = this.lens.project(this.cam, { x: f.x - this.half, y: 0, z });
    const r = this.lens.project(this.cam, { x: f.x + this.half, y: 0, z });
    if (!l || !r) return null;
    return { x: ((l[0] + r[0]) / 2) * 100, y: l[1] * 100, w: (r[0] - l[0]) * 100 };
  }

  emote(pid: string, emote: Emote) {
    const f = this.fields.get(pid);
    if (!f) return;
    f.emote = emote;
    f.emoteT = 2.4;
  }

  // ------------------------------------------------------------------ the marks

  private at(f: Field, cell: number): P3 {
    return {
      x: f.x - this.half + ((cell % this.size) + 0.5) * CELL,
      y: 0,
      z: f.z - this.half + (Math.floor(cell / this.size) + 0.5) * CELL,
    };
  }

  private mid(f: Field, s: Ship): P3 {
    const cells = cellsOf(s, this.size);
    const [a, b] = [this.at(f, cells[0]), this.at(f, cells[cells.length - 1])];
    return { x: (a.x + b.x) / 2, y: 0, z: (a.z + b.z) / 2 };
  }

  /** Everything that was shot at in one mesh. */
  private redraw(f: Field) {
    for (const c of [...f.marks.children]) c.destroy({ children: true, geometry: true });
    const g = new Geo();
    const at = (c: number) => {
      const p = this.at(f, c);
      return [p.x - f.x, p.z - f.z];
    };
    const { view } = f;
    const shot = new Set([...view.misses, ...view.hits]);
    for (const c of shallows(view, this.size)) {
      if (shot.has(c)) continue;
      const [x, z] = at(c);
      flat(g, x, TOP + 0.02, z, 0.16, 0, rgbOf(0xbfe8ff), 0.55);
    }
    for (const c of view.misses) {
      const [x, z] = at(c);
      flat(g, x, TOP + 0.02, z, 0.56, 0.36, rgbOf(WHITE), 0.95);
      flat(g, x, TOP + 0.02, z, 0.14, 0, rgbOf(WHITE), 0.95);
    }
    for (const c of view.hits) {
      const [x, z] = at(c);
      const q = CELL / 2 - 0.06;
      slab(g, x - q, z - q, x + q, z + q, TOP + 0.02, rgbOf(0xff4057), 0.62);
      flat(g, x, TOP + 0.03, z, 0.62, 0, rgbOf(0x2a1018), 0.85);
    }
    for (const s of view.sunk) {
      const m = this.mid(f, s);
      const shape = (k: number, y: number, c: number, a: number) => {
        const from = g.count;
        // (fans of a hull: not convex enough for one polygon, so strip by strip)
        const pts = outline(s.len);
        const n = pts.length / 2;
        const put = ([x, z]: [number, number]) => {
          const [u, v] = [x * k, z * (1 + (k - 1) * 0.25)];
          return s.dir ? [m.x - f.x + u, y, m.z - f.z + v] : [m.x - f.x + v, y, m.z - f.z + u];
        };
        for (let i = 0; i < n - 1; i++) {
          const o = pts.length - 1;
          g.poly([put(pts[i]), put(pts[i + 1]), put(pts[o - i - 1]), put(pts[o - i])], rgbOf(c));
        }
        for (let i = from; i < g.count; i++) g.col[i * 4 + 3] = a;
      };
      shape(1.5, TOP + 0.02, 0xff4057, 0.95);
      shape(1.1, TOP + 0.04, 0x141a3a, 0.95);
      for (const c of cellsOf(s, this.size)) {
        const [x, z] = at(c);
        flat(g, x, TOP + 0.06, z, 0.24, 0, rgbOf(0xff4057), 0.95);
      }
    }
    if (g.count) this.mesh(g, f.marks);
    f.fires = [...view.hits];
    const out = !view.left.length;
    f.gun.node.visible = !out;
    f.boat.node.visible = out;
  }

  // ------------------------------------------------------------------ ships

  private hulk(ship: Ship, f: Field): Hulk {
    const node = new Container3D();
    this.stage.view.root.addChild(node);
    const tint = parseInt(f.cap.color.slice(1), 16);
    const [stern, bow] = HALVES[ship.len].map((m) => this.kit.add(m, { tint }, node).node);
    const h = { node, stern, bow };
    this.moor(h, ship, f);
    return h;
  }

  /** Puts a ship on its cells. */
  private moor(h: Hulk, ship: Ship, f: Field) {
    const m = this.mid(f, ship);
    h.node.position.set(m.x, 0, m.z);
    rotate(h.node, 0, ship.dir ? 0 : Math.PI / 2, 0);
  }

  /** Foam and splashes along a ship: from −1 (stern) to 1 (bow). */
  private foam(ship: Ship, f: Field, k: number, n: number, power: number) {
    const m = this.mid(f, ship);
    const d = (ship.len * CELL * k) / 2;
    const p = { x: m.x + (ship.dir ? 0 : d), y: 0.1, z: m.z + (ship.dir ? d : 0) };
    this.spout.spawn(this.lean ? Math.ceil(n / 2) : n, {
      position: (r) => ({ x: p.x + (r() - 0.5) * 1.4, y: 0.1, z: p.z + (r() - 0.5) * 1.4 }),
      velocity: (r) => ({
        x: (r() - 0.5) * power * 0.7,
        y: power * (0.4 + r() * 0.6),
        z: (r() - 0.5) * power * 0.7,
      }),
    });
    return p;
  }

  /**
   * A ship that lost its last cell, `t` seconds after its turn came: it comes up, blows up from end
   * to end, and goes down – big ones break in two, a destroyer stands on its bow, a submarine rolls
   * over.
   */
  private sink(s: Sinking, t: number, dt: number) {
    const { ship, field: f, node, stern, bow } = s;
    const beat = (kind: 'up' | 'blast' | 'down') =>
      this.onBeat({ kind, by: s.by, sea: f.cap.pid, ship, last: s.last });
    const L = ship.len * CELL;
    // [at (s), what]
    const steps: [number, () => void][] = [
      [
        0.45,
        () => {
          beat('up');
          for (const k of [-0.8, -0.3, 0.3, 0.8]) this.foam(ship, f, k, 12, 6);
          // from now on it is the ship, not its marks
          f.view.hits = f.view.hits.filter((c) => !cellsOf(ship, this.size).includes(c));
          this.redraw(f);
        },
      ],
      ...[-0.7, 0.65, -0.15].map((k, i): [number, () => void] => [
        1.25 + i * 0.22,
        () => {
          const p = this.foam(ship, f, k, 4, 5);
          this.fx.explode(p.x, 0.5, p.z, { size: 0.5, scorch: false });
          this.shake.add(0.25);
          if (!i) beat('blast');
        },
      ]),
      [
        2.0,
        () => {
          const m = this.mid(f, ship);
          this.fx.explode(m.x, 0.6, m.z, { size: 0.75 + ship.len * 0.12, scorch: false });
          this.fx.splash(m.x, 0, m.z, { size: 2.2 });
          this.shake.add(0.6);
          beat('down');
          f.view.left.splice(f.view.left.indexOf(ship.len), 1);
          f.view.sunk.push(ship);
          this.tell();
        },
      ],
    ];
    while (s.step < steps.length && t >= steps[s.step][0]) steps[s.step++][1]();
    // up from below, with a swing
    const up = ease((t - 0.35) / 0.5);
    const swing = Math.sin(Math.max(0, t - 0.8) * 7) * Math.exp(-Math.max(0, t - 0.8) * 2.4) * 0.35;
    node.visible = t > 0.35;
    const k = Math.max(0, (t - 2) / 2.2);
    const tip = ease(k * 1.5);
    const yaw = ship.dir ? 0 : Math.PI / 2;
    const m = this.mid(f, ship);
    const bob = this.water.heightAt(m.x, m.z);
    let y = -2.4 + (2.4 + swing) * up + bob;
    let [pitch, roll] = [0, 0];
    if (ship.len >= 4) {
      // the ends rise, the broken middle pulls both halves down
      rotate(bow, -tip * 1.15, 0, tip * 0.25);
      rotate(stern, tip * 0.95, 0, -tip * 0.3);
      bow.position.set(0, 0, tip * 0.7);
      stern.position.set(0, 0, -tip * 0.7);
      y -= k * k * (L * 0.5 + 2);
    } else if (ship.len === 3) {
      pitch = tip * 1.2;
      y -= k * k * (L * 0.5 + 2.4) - Math.sin(pitch) * 0.3;
    } else {
      roll = tip * 2.7;
      pitch = -tip * 0.3;
      y -= k * k * 3.4;
    }
    node.position.set(m.x, y, m.z);
    rotate(node, pitch, yaw, roll);
    // smoke, fire and foam while something of it is up
    s.bubble += dt * (this.lean ? 9 : 22);
    const n = Math.floor(s.bubble);
    s.bubble -= n;
    if (t < 1 || t > 4.2 || !n) return;
    for (let i = 0; i < n; i++) {
      const at = (Math.random() * 2 - 1) * (1 - k * 0.6);
      const p = this.foam(ship, f, at, t > 2 ? 5 : 0, 3.5 + k * 3);
      // (a small ship makes less smoke, or nobody sees it go)
      if (k > 0.7 || i % 2 || Math.random() * 5 > ship.len) continue;
      this.burn(p.x, 0.7, p.z, 0.5 + ship.len * 0.18);
    }
  }

  private burn(x: number, y: number, z: number, size: number) {
    this.fx.fire.spawn(1, {
      position: { x: x + (Math.random() - 0.5) * 0.6, y, z: z + (Math.random() - 0.5) * 0.6 },
      velocity: { x: 0, y: 1.6, z: 0 },
      size: 0.8 * size,
      sizeEnd: 0.2,
      life: 0.5,
    });
    this.smoke.spawn(1, {
      position: { x, y: y + 0.4, z },
      velocity: { x: 0.5, y: 1.4 + Math.random(), z: 0 },
      color: 0x3a3440,
      colorEnd: 0x8a8490,
      size: 0.6 * size,
      sizeEnd: 1.5 * size,
      alpha: 0.55,
    });
  }

  // ------------------------------------------------------------------ a volley

  private muzzle(f: Field): P3 {
    return { x: f.x + 1.1, y: 2.6, z: f.z - this.half - 1.6 };
  }

  private launch(i: number) {
    const s = this.volley!.v.shots[i];
    const [f, to] = [this.fields.get(s.by), this.fields.get(s.sea)];
    if (!to) return;
    const from = f ? this.muzzle(f) : { x: 0, y: 2, z: 0 };
    const target = this.at(to, s.cell);
    const g = new Geo();
    g.cone(0, -0.5, 0, 0.2, 0.5, 0.5, 7, rgbOf(0x2a2438));
    g.cone(0, 0, 0, 0.5, 0.06, 0.75, 7, rgbOf(0x5a5468));
    const node = new Mesh3D({ geometry: g.build(), material: this.kit.solid });
    this.stage.view.root.addChild(node);
    this.shells.push({
      node,
      from,
      to: target,
      shot: i,
      color: f ? parseInt(f.cap.color.slice(1), 16) : WHITE,
      due: 0,
    });
    if (f) {
      f.kick = 0.4;
      this.fx.muzzle(from, { x: target.x - from.x, y: 9, z: target.z - from.z }, { size: 2 });
      this.shake.add(0.08);
    }
    this.onBeat({ kind: 'fire', by: s.by, sea: s.sea });
  }

  /** `late`: it landed before this screen was there. */
  private land(i: number, late: boolean) {
    const s = this.volley!.v.shots[i];
    this.shells = this.shells.filter((q) => {
      if (q.shot !== i) return true;
      q.node.destroy({ geometry: true });
      return false;
    });
    const f = this.fields.get(s.sea);
    if (!f) return;
    const list = s.hit ? f.view.hits : f.view.misses;
    if (!s.again && !list.includes(s.cell)) list.push(s.cell);
    this.redraw(f);
    if (late) return;
    const p = this.at(f, s.cell);
    if (s.hit) {
      this.fx.explode(p.x, 0.3, p.z, { size: 0.62, scorch: false });
      this.shake.add(0.34);
    } else {
      this.fx.splash(p.x, 0, p.z, { size: 1.5 });
      this.spout.spawn(this.lean ? 14 : 34, {
        position: (r) => ({ x: p.x + (r() - 0.5) * 0.5, y: 0, z: p.z + (r() - 0.5) * 0.5 }),
        velocity: (r) => ({ x: (r() - 0.5) * 1.5, y: 3 + r() * 9, z: (r() - 0.5) * 1.5 }),
      });
    }
    this.onBeat({ kind: s.hit ? 'hit' : 'miss', by: s.by, sea: s.sea });
  }

  private play(dt: number) {
    const q = this.volley;
    if (!q) return;
    const { shots } = q.v;
    const t = this.now() - q.v.at;
    while (q.fired < shots.length && t >= q.plan.shots[q.fired].fire) {
      if (t < q.plan.shots[q.fired].land) this.launch(q.fired);
      q.fired++;
    }
    let landed = false;
    while (q.landed < shots.length && t >= q.plan.shots[q.landed].land) {
      this.land(q.landed, t > q.plan.shots[q.landed].land + 900);
      q.landed++;
      landed = true;
    }
    if (landed) this.tell();
    for (const s of this.shells) {
      const k = Math.max(0, Math.min(1, (t - q.plan.shots[s.shot].fire) / FLIGHT_MS));
      const far = Math.hypot(s.to.x - s.from.x, s.to.z - s.from.z);
      const at = (u: number) => ({
        x: s.from.x + (s.to.x - s.from.x) * u,
        y: s.from.y * (1 - u) + (7 + far * 0.22) * 4 * u * (1 - u),
        z: s.from.z + (s.to.z - s.from.z) * u,
      });
      const [p, next] = [at(k), at(k + 0.02)];
      s.node.position.set(p.x, p.y, p.z);
      // the tip in front
      const [dx, dy, dz] = [next.x - p.x, next.y - p.y, next.z - p.z];
      rotate(s.node, Math.PI / 2 - Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(dx, dz), 0);
      s.due += dt * (this.lean ? 14 : 34);
      for (; s.due >= 1; s.due--)
        this.smoke.spawn(1, {
          position: p,
          color: s.color,
          colorEnd: 0xffffff,
          size: 0.8,
          sizeEnd: 1.7,
        });
    }
    // the ships, one after the other
    const { sinks } = q.plan;
    while (q.sunk < sinks.length && t >= sinks[q.sunk].at + SINK_MS) {
      const s = shots[sinks[q.sunk].shot];
      const f = this.fields.get(s.sea);
      // (this screen was not there while it went down)
      if (f && s.sunk && !f.view.sunk.some((o) => o.x === s.sunk!.x && o.y === s.sunk!.y)) {
        const cells = cellsOf(s.sunk, this.size);
        f.view.hits = f.view.hits.filter((c) => !cells.includes(c));
        f.view.left.splice(f.view.left.indexOf(s.sunk.len), 1);
        f.view.sunk.push(s.sunk);
      }
      if (s.sunk) this.unmoor(s.sea, s.sunk);
      if (f) this.redraw(f);
      this.wreck();
      this.tell();
      if (++q.sunk === sinks.length) this.onBeat({ kind: 'gone' });
    }
    const next = sinks[q.sunk];
    if (!next || t < next.at) return;
    const s = shots[next.shot];
    const f = this.fields.get(s.sea);
    if (!f || !s.sunk) return;
    if (!this.sinking) {
      this.unmoor(s.sea, s.sunk);
      this.sinking = {
        ...this.hulk(s.sunk, f),
        ship: s.sunk,
        field: f,
        by: s.by,
        last: f.view.left.length === 1,
        step: 0,
        bubble: 0,
      };
    }
    this.sink(this.sinking, (t - next.at) / 1000, dt);
  }

  /** On the captain's own phone the ship was there all the time: now the sinking one takes over. */
  private unmoor(pid: string, ship: Ship) {
    const h = this.fleets.get(pid)?.hulks.find((q) => q.ship.x === ship.x && q.ship.y === ship.y);
    if (h) h.node.visible = false;
  }

  private wreck() {
    this.sinking?.node.destroy({ children: true });
    this.sinking = null;
  }

  private clear() {
    for (const s of this.shells) s.node.destroy({ geometry: true });
    this.shells = [];
    this.wreck();
    this.volley = null;
  }

  // ------------------------------------------------------------------ every frame

  /** Other room for the seas: the page has something to say over them. */
  setInset(i: Inset) {
    this.inset = i;
    this.still = null;
  }

  /** What the camera should show now. */
  private wanted(): Shot3 {
    const s = this.sinking;
    if (s) {
      // low over the water, slowly round the ship
      const m = this.mid(s.field, s.ship);
      const L = s.ship.len * CELL;
      const side = s.ship.dir ? 0.95 : 1.95;
      const a = side + 0.12 * Math.sin(this.t * 0.5);
      const d = (5.5 + L * 1.05) * Math.max(1, 1.15 / this.lens.aspect);
      return {
        pos: { x: m.x + Math.cos(a) * d, y: 1.7 + d * 0.16, z: m.z + Math.sin(a) * d },
        to: { x: m.x, y: 1.1, z: m.z },
      };
    }
    const key = `${this.shape} ${this.focus}`;
    if (this.still?.key !== key) this.still = { key, shot: this.overlook() };
    return this.still.shot;
  }

  /** The camera over one sea, or over all of them. */
  private overlook(): Shot3 {
    const h = this.half;
    const f = this.focus && this.fields.get(this.focus);
    if (f)
      return this.lens.fit(
        { x0: f.x - h - 1.4, x1: f.x + h + 0.3, z0: f.z - h - 1.6, z1: f.z + h + 2.2 },
        72,
        this.inset,
      );
    const all = [...this.fields.values()];
    const rect: Rect = {
      x0: Math.min(...all.map((q) => q.x)) - h - 1.4,
      x1: Math.max(...all.map((q) => q.x)) + h + 0.6,
      z0: Math.min(...all.map((q) => q.z)) - h - BACK - 1.5,
      z1: Math.max(...all.map((q) => q.z)) + h + this.front - 0.4,
    };
    const shots = PITCHES.map((p) => this.lens.fit(rect, p, this.inset));
    const far = shots.map((s) => Math.hypot(s.pos.y - s.to.y, s.pos.z - s.to.z));
    return shots[far.findIndex((d) => d <= Math.min(...far) * 1.04)];
  }

  private frame(dt: number) {
    this.t += dt;
    this.arrange();
    this.play(dt);
    this.water.update(dt);
    this.kit.update(dt);
    this.fx.update(dt);
    // the ships on show
    for (const { hulks } of this.fleets.values())
      for (const h of hulks) {
        if (h.rise < 1) h.rise = Math.min(1, h.rise + dt * 0.9);
        const { x, z } = h.node.position;
        h.node.position.y = this.water.heightAt(x, z) - 3 * (1 - ease(h.rise));
      }
    // what burns
    this.due += dt * (this.lean ? 5 : 13);
    const burning = [...this.fields.values()].flatMap((f) => f.fires.map((c) => this.at(f, c)));
    for (; this.due >= 1; this.due--)
      if (burning.length) {
        const n = Math.min(3, Math.ceil(burning.length / 8));
        for (let i = 0; i < n; i++) {
          const p = burning[Math.floor(Math.random() * burning.length)];
          this.burn(p.x, 0.35, p.z, 1);
        }
      }
    const beat = 1 + 0.09 * Math.sin(this.t * 6);
    for (const p of this.pins) p.scale.set(beat, 1, beat);
    this.move(dt);
    for (const f of this.fields.values()) this.crew(f, dt);
    this.onView();
  }

  private move(dt: number) {
    const w = this.wanted();
    if (!this.cam) this.cam = w;
    else {
      const k = 1 - Math.exp(-dt * (this.sinking ? 5 : 4));
      const go = (a: P3, b: P3) => ({
        x: a.x + (b.x - a.x) * k,
        y: a.y + (b.y - a.y) * k,
        z: a.z + (b.z - a.z) * k,
      });
      this.cam = { pos: go(this.cam.pos, w.pos), to: go(this.cam.to, w.to) };
    }
    const { camera } = this.stage.view;
    const { pos, to } = this.cam;
    camera.position.set(pos.x, pos.y, pos.z);
    camera.lookAt(to);
    shakeCamera(camera, this.shake.update(dt), 0.5);
  }

  /** The captain and the gun. */
  private crew(f: Field, dt: number) {
    if (f.emote && (f.emoteT -= dt) <= 0) f.emote = null;
    f.kick = Math.max(0, f.kick - dt);
    const g = f.gun.node;
    g.position.z = -Math.sin((f.kick / 0.4) * Math.PI) * 0.7;
    const out = f.boat.node.visible;
    const z = f.z - this.half - ISLE;
    const pose = {
      yaw: 90,
      eye: this.cam!.pos,
      // (their ship goes down)
      emote: f.emote?.emotion ?? (this.sinking?.field === f ? ('surprised' as const) : null),
    };
    if (!out) return f.man.set({ ...pose, x: f.x - 1, y: 0.68, z });
    const [bx, bz] = [f.x + 0.4, z + 2.6];
    const y = this.water.heightAt(bx, bz) + 0.12 + Math.sin(this.t * 1.7) * 0.08;
    f.boat.node.position.y = y;
    rotate(f.boat.node, 0, 1.5, Math.sin(this.t * 1.3) * 0.08);
    f.man.set({ ...pose, x: bx, y: y + 0.25, z: bz, clip: 'sit', clipT: 0 });
  }

  /** For stills (dev3d, screenshots): the camera is there at once. */
  settle() {
    this.cam = null;
  }

  destroy() {
    if (this.built) this.fx.destroy();
    this.built = false;
    this.stage.destroy();
  }
}
