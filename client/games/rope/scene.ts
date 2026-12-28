/**
 * The city of Drahtseilakt in 3D (3D kit, client/js/common/3d): roofs with parallel ropes between
 * them, streets far below, and everybody's walker with a balancing pole.
 *
 * World axes: a rope per lane along −z (course d → z = −d), lanes side by side along x, y = 0 is the
 * height of the roofs and the ropes. One scene, seen by one camera per player (MultiView).
 */
import type { Look } from '/js/common/pixel.js';
import {
  Billboard,
  Container3D,
  Effects,
  Environment,
  FlatMaterial,
  Geo,
  Mesh3D,
  ModelKit,
  moodStage,
  PhongMaterial,
  rgbOf,
  shade,
  type RGB,
  type Stage3D,
  type StageOptions,
} from '/js/common/3d/index.js';
import { flag } from '/shared/models/packs/basics.js';
import { waterTower } from '/shared/models/packs/city.js';
import { rng } from '/shared/rng.js';
import {
  ROOF,
  ROPES,
  ropeAt,
  SHAKE_HZ,
  swell,
  TIGHT,
  type Course,
  type Trouble,
  type Walker,
} from '/shared/games/rope.js';

const MOOD = 'city';
/** metres between two ropes */
const LANE = 3.4;
const TALL = 1.7;
/** the streets are so far below */
const DEEP = 46;
/** a rope hangs through by this much in the middle, with somebody on it */
const SAG = 0.55;
/** the lean at which somebody falls, as an angle */
const LEAN = 0.62;
/** pieces of a rope that swings */
const PIECES = 8;
/** the pole's length (shorter than two lanes: nobody hits the neighbour) */
const POLE = 3;

const ROPE_COLOR: RGB = rgbOf(0xffe9b0);

export const laneX = (lane: number, lanes: number) => (lane - (lanes - 1) / 2) * LANE;

/** The look for a Stage3D or MultiView: dusk over the city. */
export const cityStage = (o: Partial<StageOptions> = {}): StageOptions => ({
  ...moodStage(MOOD),
  fov: 55,
  near: 0.2,
  ...o,
});

/** What moves the ropes and the air right now (−1 … 1 and more). */
export interface Air {
  wind: number;
  swing: number;
}

export function airAt(troubles: Trouble[], t: number): Air {
  const air = { wind: 0, swing: 0 };
  for (const x of troubles) {
    const k = swell(x, t) * x.power;
    if (x.kind === 'gust') air.wind += k;
    else air.swing += k * Math.sin((t - x.at) * SHAKE_HZ * Math.PI * 2);
  }
  return air;
}

interface Figure {
  bill: Billboard;
  pole: Container3D;
  /** the rope under the feet, in pieces */
  rope: Mesh3D[];
  /** … and the three as they hang without anybody */
  idle: Mesh3D[];
  s: Walker;
  x: number;
  at: { x: number; y: number; z: number };
}

export class City {
  course: Course;
  figures: Figure[] = [];
  fx: Effects;
  private stage: Stage3D;
  private env: Environment;
  private kit: ModelKit;
  private lanes: number;
  private streaks: Mesh3D;
  private gust: FlatMaterial;
  private blown = 0;
  private clock = 0;
  private air: Air = { wind: 0, swing: 0 };

  constructor(
    stage: Stage3D,
    course: Course,
    looks: { look: Look; color: number }[],
    seed: number,
  ) {
    this.stage = stage;
    this.course = course;
    this.lanes = looks.length;
    const { root } = stage.view;
    this.env = new Environment(stage, MOOD, { ground: false, weather: false });
    this.kit = new ModelKit(root);
    this.buildCity(seed);
    this.fx = new Effects(root);

    const ropeMat = new FlatMaterial({ baseColor: 0xffffff, vertexColors: true });
    const piece = box(-0.035, -0.07, 0, 0.035, 0, 1, ROPE_COLOR);
    const hanging = this.hangingRope();
    const poleMat = new PhongMaterial({ baseColor: 0xffffff, vertexColors: true });
    looks.forEach(({ look, color }, lane) => {
      const x = laneX(lane, this.lanes);
      const bill = new Billboard(look, TALL);
      const pole = new Container3D();
      pole.addChild(new Mesh3D({ geometry: poleGeo(color), material: poleMat }));
      const rope = Array.from(
        { length: PIECES },
        () => new Mesh3D({ geometry: piece, material: ropeMat }),
      );
      const idle = course.starts.map((s) => {
        const m = new Mesh3D({ geometry: hanging, material: ropeMat });
        m.position.set(x, 0, -s);
        return m;
      });
      root.addChild(bill.node, pole, ...rope, ...idle);
      this.figures.push({ bill, pole, rope, idle, x, s: null!, at: { x, y: 0, z: 0 } });
    });

    this.gust = new FlatMaterial({ baseColor: 0xffffff, alphaMode: 'blend', alpha: 0 });
    this.streaks = new Mesh3D({ geometry: streakGeo(), material: this.gust });
    root.addChild(this.streaks);
  }

  // ------------------------------------------------------------------ what stands still

  /** Half the width of the roofs the ropes are tied to. */
  private get half() {
    return Math.max(7, (this.lanes * LANE) / 2 + 2.5);
  }

  private buildCity(seed: number) {
    const rnd = rng(seed);
    const { starts, rope, goal } = this.course;
    const solid = new Geo(),
      glow = new Geo();
    const w = this.half;
    const walls = [0x7a4a68, 0x5c4a86, 0x8a5560, 0x4f5a8c, 0x75608e];
    // the roofs of the course: before the first rope, between them, behind the last
    const roofs: [number, number][] = [
      [-9, 0],
      ...starts.slice(1).map((s): [number, number] => [s - ROOF, s]),
      [goal, goal + 12],
    ];
    roofs.forEach(([a, b], i) => {
      house(solid, glow, rnd, -w, w, -b, -a, 0, rgbOf(walls[i % walls.length]));
      // the edge to step on, and a post per rope
      for (const [z, on] of [
        [-b, i < ROPES],
        [-a, i > 0],
      ] as const) {
        if (!on) continue;
        solid.box(-w, 0, z - 0.12, w, 0.05, z + 0.12, rgbOf(0xffd23f));
        for (let l = 0; l < this.lanes; l++) {
          const x = laneX(l, this.lanes) + 0.55;
          solid.box(x - 0.06, 0, z - 0.06, x + 0.06, 0.8, z + 0.06, rgbOf(0xc9bfe8));
        }
      }
    });
    // the far roof: a checkered line to run over
    for (let k = 0; k < w * 2; k++)
      for (let r = 0; r < 2; r++)
        solid.box(
          -w + k,
          0,
          -goal - 1 - r * 0.5,
          -w + k + 1,
          0.03,
          -goal - 0.5 - r * 0.5,
          rgbOf((k + r) % 2 ? 0x1c1430 : 0xffffff),
        );
    // the city around: blocks along the way, their roofs lower than the ropes next to them
    const far = goal + 90;
    for (let z = 14; z > -far; z -= 15) {
      for (const side of [-1, 1])
        for (let k = 0; k < 4; k++) {
          const x0 = w + 5 + k * 15 + rnd() * 2;
          const bw = 9 + rnd() * 3;
          const top = k === 0 ? -4 - rnd() * 16 : -14 + rnd() * (12 + k * 7);
          const [xa, xb] = side < 0 ? [-x0 - bw, -x0] : [x0, x0 + bw];
          const depth = 9 + rnd() * 3;
          const c = rgbOf(walls[Math.floor(rnd() * walls.length)]);
          house(solid, glow, rnd, xa, xb, z - depth, z, top, shade(c, 0.85));
        }
      // right under the ropes: low houses, the depth is what matters
      if (rnd() < 0.7) {
        const x = (rnd() - 0.5) * w;
        house(solid, glow, rnd, x - 4, x + 4, z - 9, z, -DEEP + 6 + rnd() * 10, rgbOf(0x4a3a6a));
      }
    }
    // the streets: a dark ground with the lights of the traffic
    solid.box(-160, -DEEP - 1, -far - 60, 160, -DEEP, 60, rgbOf(0x3a2c56));
    for (let i = 0; i < 260; i++) {
      const x = (rnd() - 0.5) * 70,
        z = 20 - rnd() * (far + 30);
      const c = rgbOf(rnd() < 0.5 ? 0xffe28a : 0xff6a5a);
      glow.box(x, -DEEP, z, x + 0.5, -DEEP + 0.2, z + 0.9, c);
    }
    const { root } = this.stage.view;
    const s = this.kit.geometry(solid),
      g = this.kit.glowGeometry(glow);
    if (s) root.addChild(new Mesh3D({ geometry: s, material: this.kit.solid }));
    if (g) root.addChild(new Mesh3D({ geometry: g, material: this.kit.glow }));
    this.kit.scenery([
      { model: waterTower, x: -w + 2.4, z: -goal - 8.5, y: 0 },
      { model: flag, x: -w + 0.8, z: -goal - 1, y: 0, tint: 0xff4f9a, scale: 1.4 },
      { model: flag, x: w - 0.8, z: -goal - 1, y: 0, tint: 0x3ee0d0, scale: 1.4 },
    ]);
  }

  private hangingRope() {
    const g = new Geo();
    const n = 8;
    const L = this.course.rope;
    const y = (k: number) => -SAG * 0.5 * 4 * k * (1 - k);
    for (let i = 0; i < n; i++) {
      const a = i / n,
        b = (i + 1) / n;
      for (const [dx, dy] of [
        [0.035, 0],
        [0, 0.035],
      ])
        for (const flip of [false, true]) {
          const q = [
            [-dx, y(a) - 0.035 - dy, -a * L],
            [dx, y(a) - 0.035 + dy, -a * L],
            [dx, y(b) - 0.035 + dy, -b * L],
            [-dx, y(b) - 0.035 - dy, -b * L],
          ];
          g.poly(flip ? q.reverse() : q, ROPE_COLOR);
        }
    }
    return g.build();
  }

  // ------------------------------------------------------------------ what moves

  /** Once per frame, before the views: everybody where they are at `t` seconds of the round. */
  update(dt: number, walkers: Walker[], troubles: Trouble[], t: number) {
    this.clock += dt;
    this.air = airAt(troubles, t);
    walkers.forEach((s, i) => this.place(this.figures[i], s, i));
    const { wind } = this.air;
    this.gust.alpha = Math.min(0.5, Math.abs(wind) * 0.55);
    this.streaks.visible = Math.abs(wind) > 0.02;
    if (this.streaks.visible) this.blown = (this.blown + Math.sign(wind) * dt * 26) % STREAK_W;
    this.env.update(dt);
    this.kit.update(dt);
    this.fx.update(dt);
  }

  private place(f: Figure, s: Walker, lane: number) {
    f.s = s;
    const { rope: L, starts } = this.course;
    const on = ropeAt(this.course, s.d);
    f.idle.forEach((m, i) => (m.visible = i !== on));
    // the rope swings to the sides, and up and down half as much
    const swing = on < 0 ? 0 : this.air.swing;
    const k = on < 0 ? 0 : (s.d - starts[on]) / L;
    const belly = Math.sin(Math.PI * k);
    const step = on < 0 ? 0 : Math.abs(Math.sin(s.d * 4)) * 0.04;
    const feet = {
      x: f.x + swing * 0.4 * belly,
      y: on < 0 ? 0 : -SAG * belly - step + Math.abs(swing) * 0.14 * belly,
      z: -s.d,
    };
    const loose = s.fell > 0;
    for (let i = 0; i < PIECES; i++) {
      const m = f.rope[i];
      m.visible = on >= 0;
      if (on < 0) continue;
      const p = this.ropePoint(f, feet, k, i, swing, loose),
        q = this.ropePoint(f, feet, k, i + 1, swing, loose);
      m.position.set(p.x, p.y, p.z);
      m.scale.set(1, 1, Math.max(0.001, Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z)));
      m.lookAt(q);
    }
    f.at = feet;
    if (loose) {
      // down they go, to the side they leaned to
      const side = Math.sign(s.a) || 1;
      f.at = {
        x: feet.x + side * (0.5 + s.fell * 1.1),
        y: feet.y - 5.5 * s.fell * s.fell,
        z: feet.z,
      };
    }
    f.pole.visible = !s.off;
    const lean = s.a * LEAN;
    if (loose) {
      f.pole.position.set(f.at.x - s.a * 0.8, f.at.y + 1.6, f.at.z - 0.2);
      f.pole.rotation.z = -s.a * s.fell * 5;
      return;
    }
    // the hands hold it in front of the belly; it leans with the body and as the player tilts it
    f.pole.position.set(
      f.at.x + Math.sin(lean) * 0.66,
      f.at.y + Math.cos(lean) * 0.66,
      f.at.z - 0.16,
    );
    const wave = Math.abs(s.a) > TIGHT ? Math.sin(this.clock * 22 + lane) * 0.12 : 0;
    f.pole.rotation.z = -(lean * 0.5 + s.pole * 0.6 + wave);
  }

  /** Point `i` of the pieces: half of them before the feet, half behind; taut, or swinging loose. */
  private ropePoint(
    f: Figure,
    feet: { x: number; y: number },
    k: number,
    i: number,
    swing: number,
    loose: boolean,
  ) {
    const { rope: L, starts } = this.course;
    const h = PIECES / 2;
    const near = i <= h;
    // 0 at the roof … 1 at the feet
    const u = near ? i / h : (PIECES - i) / h;
    const way = near ? k * u : 1 - (1 - k) * u;
    const start = starts[ropeAt(this.course, f.s.d)];
    const wave = Math.sin(Math.PI * u) * swing * 0.35;
    const whip = loose ? Math.sin(this.clock * 26 + i) * 0.25 * Math.exp(-f.s.fell * 2) : 0;
    const mid = Math.sin(Math.PI * way);
    return {
      x: f.x + (feet.x - f.x) * u + wave,
      y: (loose ? -SAG * 0.5 * mid : feet.y * u) + whip * mid,
      z: -(start + L * way),
    };
  }

  /** A little cloud where somebody is back on a roof. */
  appear(i: number) {
    const { x, z } = this.figures[i].at;
    this.fx.puff(x, 0.3, z);
  }

  /** Confetti over somebody who made it. */
  cheer(i: number) {
    const { x, y, z } = this.figures[i].at;
    this.fx.confetti(x, y + 2, z, { n: 60 });
  }

  /** Before the view of player `me` renders: the camera behind them, everybody as it sees them. */
  look(me: number, cams: Cam[], dt: number) {
    const cam = this.stage.view.camera;
    const f = this.figures[me];
    if (!f.s) return;
    const eye = cams[me].update(f, dt);
    cam.position.set(eye.x, eye.y, eye.z);
    cam.lookAt(eye.to);
    for (const g of this.figures) this.figure(g, eye, dt / this.lanes);
    this.streaks.position.set(eye.x + this.blown, 0, f.at.z - 4);
    this.env.follow(cam);
  }

  private figure(f: Figure, eye: { x: number; y: number; z: number }, dt: number) {
    const { s, at } = f;
    if (!s) return;
    const lean = s.fell ? Math.sign(s.a) * (LEAN + s.fell * 4) : s.a * LEAN;
    f.bill.set({
      ...at,
      yaw: { fwd: { x: 0, y: 0, z: -1 }, up: { x: Math.sin(lean), y: Math.cos(lean), z: 0 } },
      eye,
      moving: s.v > 0.1 || s.fell > 0,
      dt,
      pace: s.fell ? 20 : 5 + s.v * 2.5,
      alpha: s.off ? 0.5 : 1,
    });
  }

  /** The avatars are painted late. */
  refresh() {
    for (const f of this.figures) f.bill.refresh();
  }
}

/** The camera behind a walker: softly, and after a fall it looks down after them. */
export class Cam {
  private z: number | null = null;
  private down = 0;

  update(f: { s: Walker; x: number; at: { x: number; y: number; z: number } }, dt: number) {
    const { s } = f;
    const z = -s.d;
    if (this.z === null || Math.abs(z - this.z) > 6) {
      this.z = z;
      this.down = 0;
    }
    this.z += (z - this.z) * Math.min(1, dt * 6);
    this.down += ((s.fell ? 1 : 0) - this.down) * Math.min(1, dt * 3.5);
    const k = this.down;
    const fall = Math.max(-22, f.at.y);
    return {
      x: f.x + 0.5,
      y: 2.9 + k * 0.6,
      z: this.z + 4.3 - k * 1.6,
      to: { x: f.x + (f.at.x - f.x) * k, y: 0.35 * (1 - k) + fall * k, z: this.z - 3 * (1 - k) },
    };
  }
}

// ------------------------------------------------------------------ shapes

function box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: RGB) {
  const g = new Geo();
  g.box(x0, y0, z0, x1, y1, z1, shade(c, 0.85), c);
  return g.build();
}

function poleGeo(color: number) {
  const g = new Geo();
  const h = POLE / 2;
  g.box(-h, -0.04, -0.04, h, 0.04, 0.04, rgbOf(0xf4f0ff));
  for (const s of [-1, 1]) {
    const x = s * (h - 0.12);
    g.box(x - 0.14, -0.06, -0.06, x + 0.14, 0.06, 0.06, rgbOf(color));
  }
  return g.build();
}

/** the streaks of a gust repeat after so many metres */
const STREAK_W = 24;

function streakGeo() {
  const g = new Geo();
  const rnd = rng(5);
  for (let i = 0; i < 26; i++) {
    const x = (rnd() - 0.5) * STREAK_W,
      y = -2 + rnd() * 6,
      z = (rnd() - 0.5) * 12,
      l = 1 + rnd() * 2.2;
    // three times side by side: moved by less than one width, the view is always covered
    for (const o of [-STREAK_W, 0, STREAK_W])
      g.poly(
        [
          [x + o, y, z],
          [x + o + l, y, z],
          [x + o + l, y + 0.035, z],
          [x + o, y + 0.035, z],
        ],
        [1, 1, 1],
      );
  }
  return g.build();
}

/** A house from the streets up to `top`, some of its windows lit – only on the walls one can see. */
function house(
  solid: Geo,
  glow: Geo,
  rnd: () => number,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  top: number,
  wall: RGB,
) {
  solid.box(x0, -DEEP, z0, x1, top, z1, wall, shade(wall, 1.25));
  // a low wall around the roof, but not where the ropes are tied
  if (top < -0.5) {
    const c = shade(wall, 1.45);
    solid.box(x0 - 0.2, top - 0.5, z1 - 0.1, x1 + 0.2, top + 0.4, z1 + 0.2, c);
    if (rnd() < 0.6) {
      const x = x0 + 1 + rnd() * (x1 - x0 - 4),
        z = z0 + 1 + rnd() * (z1 - z0 - 4);
      solid.box(x, top, z, x + 2, top + 1.4, z + 2, shade(wall, 0.8), shade(wall, 1.1));
    }
  }
  const lights = [0xffe28a, 0xffc46a, 0x9fe8ff].map(rgbOf);
  const dark = shade(wall, 0.6);
  // the camera looks along −z: the wall towards it, and the one towards the ropes
  const sideX = x0 > 0 ? x0 - 0.03 : x1 < 0 ? x1 + 0.03 : null;
  for (let y = top - 2.4; y > Math.max(-DEEP, top - 34); y -= 2.8) {
    for (let x = x0 + 0.9; x < x1 - 1.4; x += 2.2) {
      const lit = rnd() < 0.4;
      const z = z1 + 0.03;
      (lit ? glow : solid).poly(
        [
          [x, y, z],
          [x + 1.1, y, z],
          [x + 1.1, y + 1.3, z],
          [x, y + 1.3, z],
        ],
        lit ? lights[Math.floor(rnd() * 3)] : dark,
      );
    }
    if (sideX === null) continue;
    for (let z = z0 + 0.9; z < z1 - 1.4; z += 2.2) {
      if (rnd() > 0.4) continue;
      const q = [
        [sideX, y, z],
        [sideX, y, z + 1.1],
        [sideX, y + 1.3, z + 1.1],
        [sideX, y + 1.3, z],
      ];
      // seen from the ropes
      glow.poly(x1 < 0 ? q.reverse() : q, lights[Math.floor(rnd() * 3)]);
    }
  }
}
