/**
 * The river of Kanu-Cup in 3D (PixiJS 3D, built from the 3D kit in client/js/common/3d).
 *
 * World axes: course x → world x (right), course y (downstream) → world −z, height → y. A boat's
 * heading h points along (sin h, 0, −cos h); at h = 0 the camera behind it sees +x on the right.
 *
 * - what stands still (river.ts): water with a slowly flowing texture, banks with trees, reeds and
 *   rocks, buoys, the start, the log boom at the finish with one narrow gate per lane, mountains
 * - boats: a low-poly canoe in the team colour, the crew as their pixel avatars (cut at the waist,
 *   they sit in the boat), each with a paddle that follows how the phone is held and sweeps back on
 *   every stroke, splashes and a wake
 *
 * One `RiverWorld` in one or more views: the TV shows up to four of them side by side (split.ts).
 * Shapes, materials and movements are there once, only the nodes are made per view.
 */
import type { Look } from '/js/common/pixel.js';
import {
  Billboard,
  Bursts,
  Container3D,
  FlatMaterial,
  Geo,
  Geometry3D,
  Mesh3D,
  PhongMaterial,
  rgbOf,
  shade,
  type StageOptions,
  type View3D,
} from '/js/common/3d/index.js';
import { boatLen, boatWidth, seats, type BoatInfo, type Course } from '/shared/games/kanu.js';
import { C, FOG_FAR, GROUND_LIGHT, HAZE, River, SKY_LIGHT, SUN, toWorld } from './river.js';

/** the avatars sitting in the boat (m, the cut figure) */
const SIT_H = 0.85;

/** Where a view's camera is (world) and where it looks (heading). */
export interface Eye {
  x: number;
  z: number;
  h: number;
}

// ------------------------------------------------------------------ the world

/** The river with its boats, in every view of the stage. */
export class RiverWorld {
  course: Course;
  views: View3D[];
  river: River;
  clock = 0;
  boats = new Map<number, BoatViz>();
  private bursts: Bursts[];
  private cull: ReturnType<River['show']>[];

  constructor(course: Course, views: View3D[]) {
    this.course = course;
    this.views = views;
    this.river = new River(course);
    this.cull = views.map((v) => {
      // the stage clears to the haze: no need to paint it once more over every pixel
      v.background = null;
      return this.river.show(v.root);
    });
    this.bursts = views.map((v) => new Bursts(v.root));
  }

  addBoat(info: BoatInfo, avatars: Map<string, Look>) {
    const b = new BoatViz(info, avatars, this.views);
    this.boats.set(info.team, b);
    return b;
  }

  splash(x: number, y: number, z: number, big = false) {
    // Bursts start at 0.3 m and grow by `size`: a small white splash, a big one at the boom
    for (const b of this.bursts)
      b.add(x, y, z, big ? 1.0 : 0.05, big ? 0.55 : 0.22, [0xffffff, 0xe8f6ff]);
  }

  /**
   * A splash under the water, where nobody sees it: the graphics chip gets its shader ready now,
   * not at the first stroke (a weak one takes long enough for the picture to hang).
   */
  warm(team: number) {
    const p = this.boats.get(team)?.pose;
    if (p) this.splash(p.x, -3, -p.y);
  }

  /** After the stage is gone: frees the shapes (see River.destroy). */
  destroy() {
    this.river.destroy();
    for (const b of this.boats.values()) b.destroy();
  }

  /** Every frame, after the cameras were placed (`eyes`: one per view). */
  update(dt: number, eyes: Eye[]) {
    this.clock += dt;
    this.river.flow(this.clock);
    eyes.forEach((e, i) => this.cull[i](e, e.h));
    for (const b of this.bursts) b.update(dt);
  }
}

// ------------------------------------------------------------------ boats

function hullGeo(crew: number, color: number): Geometry3D {
  const g = new Geo();
  const L = boatLen(crew),
    W = boatWidth(crew) / 2;
  const team = rgbOf(color);
  const N = 12;
  const st = Array.from({ length: N + 1 }, (_, i) => {
    const t = i / N;
    // forward = −z: t = 0 is the bow
    const z = -L / 2 + t * L;
    const w = W * Math.pow(Math.sin(Math.PI * t), 0.55);
    const top = 0.32 + Math.pow(Math.abs(t - 0.5) * 2, 3) * 0.18;
    return { z, w, top };
  });
  for (let i = 0; i < N; i++) {
    const a = st[i],
      b = st[i + 1];
    for (const s of [-1, 1]) {
      // outer side (two bands: colour, a stripe), from the gunwale down to the keel
      const pts = (k: 'top' | 'mid' | 'keel') => {
        const yy = (p: typeof a) => (k === 'top' ? p.top : k === 'mid' ? p.top - 0.09 : -0.2);
        const ww = (p: typeof a) => (k === 'keel' ? p.w * 0.25 : p.w * (k === 'mid' ? 0.96 : 1));
        return [
          [s * ww(a), yy(a), a.z],
          [s * ww(b), yy(b), b.z],
        ];
      };
      const [t0, t1] = pts('top');
      const [m0, m1] = pts('mid');
      const [k0, k1] = pts('keel');
      const ord = (q: number[][]) => (s > 0 ? q : [...q].reverse());
      g.poly(ord([m0, m1, t1, t0]), shade(C.white, s > 0 ? 0.9 : 1));
      g.poly(ord([k0, k1, m1, m0]), shade(team, s > 0 ? 0.85 : 1));
      // the inside (darker wood), slightly lower than the rim
      g.poly(
        ord([
          [s * a.w * 0.9, a.top - 0.02, a.z],
          [s * b.w * 0.9, b.top - 0.02, b.z],
          [0, 0.05, b.z],
          [0, 0.05, a.z],
        ]).reverse(),
        shade(C.inside, s > 0 ? 0.8 : 1),
      );
    }
  }
  // seats
  for (const [f] of seats(crew)) {
    const z = -f;
    const w = W * 0.9;
    g.box(-w, 0.15, z + 0.12, w, 0.22, z + 0.32, C.seat);
  }
  return g.build();
}

function paddleGeo(color: number): Geometry3D {
  const g = new Geo();
  const team = rgbOf(color);
  // the shaft from the grip (up) through the hands (0) to the blade (down)
  g.box(-0.025, -0.75, -0.025, 0.025, 0.45, 0.025, C.wood);
  g.box(-0.08, 0.42, -0.03, 0.08, 0.48, 0.03, C.wood);
  g.box(-0.09, -1.2, -0.015, 0.09, -0.72, 0.015, team, shade(team, 1.1));
  return g.build();
}

const hullMat = () =>
  new PhongMaterial({
    baseColor: 0xffffff,
    vertexColors: true,
    flatShading: true,
    shininess: 20,
    specularStrength: 0.2,
    doubleSided: true,
  });
const paddleMat = () =>
  new PhongMaterial({
    baseColor: 0xffffff,
    vertexColors: true,
    flatShading: true,
    doubleSided: true,
  });

/** A pale V behind the boat that grows with the speed. */
function wakeGeo(crew: number): Geometry3D {
  const g = new Geo();
  const L = boatLen(crew);
  g.poly(
    [
      [0, 0.02, L / 2 - 0.4],
      [-1.6, 0.02, L / 2 + 4.5],
      [-1.1, 0.02, L / 2 + 4.5],
    ],
    C.white,
  );
  g.poly(
    [
      [0, 0.02, L / 2 - 0.4],
      [1.1, 0.02, L / 2 + 4.5],
      [1.6, 0.02, L / 2 + 4.5],
    ],
    C.white,
  );
  return g.build();
}

/** A paddler: how the paddle is held, the same in every view. */
interface Seat {
  pid: string;
  fwd: number;
  side: number;
  lean: number;
  want: number;
  /** 0 … 1 through a stroke (1: resting) */
  sweep: number;
}

/** A boat in one view. */
interface BoatNodes {
  node: Container3D;
  wake: Mesh3D;
  figs: Billboard[];
  paddles: Container3D[];
}

export interface BoatPose {
  x: number;
  y: number;
  h: number;
  v: number;
}

export class BoatViz {
  info: BoatInfo;
  seats: Seat[] = [];
  pose: BoatPose = { x: 0, y: 0, h: 0, v: 0 };
  private nodes: BoatNodes[];
  private wakeMat: FlatMaterial;
  private shapes: Geometry3D[];

  constructor(info: BoatInfo, avatars: Map<string, Look>, views: View3D[]) {
    this.info = info;
    const crew = Math.max(1, info.crew.length);
    const color = parseInt(info.color.slice(1), 16);
    const places = seats(crew);
    const looks: Look[] = [];
    info.crew.forEach((pid, i) => {
      const look = avatars.get(pid);
      if (!look) return;
      const [fwd, side] = places[i] ?? [0, 0];
      const lean = (i % 2 ? 1 : -1) * 0.6;
      looks.push(look);
      this.seats.push({ pid, fwd, side, lean, want: lean, sweep: 1 });
    });

    const hull = { geometry: hullGeo(crew, color), material: hullMat() };
    this.wakeMat = new FlatMaterial({
      baseColor: 0xffffff,
      vertexColors: true,
      alphaMode: 'blend',
      alpha: 0.4,
      doubleSided: true,
    });
    const wake = { geometry: wakeGeo(crew), material: this.wakeMat };
    const paddle = { geometry: paddleGeo(color), material: paddleMat() };
    this.shapes = [hull.geometry, wake.geometry, paddle.geometry];
    this.nodes = views.map((view) => {
      const n: BoatNodes = {
        node: new Container3D(),
        wake: new Mesh3D(wake),
        // sitting in the boat: only the figure from the waist up
        figs: looks.map((look) => new Billboard(look, SIT_H, { crop: 0.62 })),
        paddles: this.seats.map((s) => {
          const p = new Container3D();
          p.addChild(new Mesh3D(paddle));
          p.position.set(s.side, 0.62, -s.fwd);
          return p;
        }),
      };
      n.node.addChild(new Mesh3D(hull), n.wake, ...n.paddles);
      view.root.addChild(n.node, ...n.figs.map((f) => f.node));
      return n;
    });
  }

  /** The paddle of a player: how the phone is held (-1.5 … 1.5). */
  setLean(pid: string, v: number) {
    const s = this.seats.find((x) => x.pid === pid);
    if (s && Math.abs(v) > 0.05) s.want = v;
    else if (s) s.want = s.lean > 0 ? 0.25 : -0.25;
  }

  /** A stroke: the paddle sweeps back on that side; returns where the blade is (world). */
  stroke(pid: string, side: number): { x: number; y: number; z: number } | null {
    const s = this.seats.find((x) => x.pid === pid);
    if (!s) return null;
    s.sweep = 0;
    s.want = side;
    const p = this.pose;
    const f = { x: Math.sin(p.h), y: Math.cos(p.h) };
    const right = { x: Math.cos(p.h), y: -Math.sin(p.h) };
    const off = side * (boatWidth(this.info.crew.length) / 2 + 0.35);
    const cx = p.x + f.x * s.fwd + right.x * off;
    const cy = p.y + f.y * s.fwd + right.y * off;
    const w = toWorld(cx, cy);
    return { x: w.x, y: 0.05, z: w.z };
  }

  /** Every frame: where the boat is, `eyes`: the cameras of the views. */
  set(p: BoatPose, eyes: Eye[], dt: number, clock: number) {
    this.pose = p;
    const { team } = this.info;
    const w = toWorld(p.x, p.y);
    // a gentle bob on the water
    const bob = Math.sin(clock * 2.1 + team) * 0.03;
    const roll = Math.sin(clock * 1.7 + team * 2) * 0.025;
    const speed = Math.abs(p.v);
    const wake = Math.max(0.05, Math.min(1.4, speed / 3.5));
    this.wakeMat.alpha = Math.max(0, Math.min(0.45, speed / 6));
    // the paddles follow the phones, and sweep back on a stroke
    for (const s of this.seats) {
      s.lean += (s.want - s.lean) * Math.min(1, dt * 12);
      if (s.sweep < 1) s.sweep = Math.min(1, s.sweep + dt / 0.38);
    }
    const yaw = (Math.atan2(-Math.cos(p.h), Math.sin(p.h)) * 180) / Math.PI;
    const sin = Math.sin(p.h),
      cos = Math.cos(p.h);
    const reach = boatLen(this.info.crew.length) / 2 + 5;
    this.nodes.forEach((n, i) => {
      const eye = eyes[i];
      // behind the camera (with its wake): nothing to do in this view
      const ahead = (w.x - eye.x) * Math.sin(eye.h) - (w.z - eye.z) * Math.cos(eye.h);
      const seen = ahead > -reach;
      n.node.visible = seen;
      for (const f of n.figs) f.node.visible = seen;
      if (!seen) return;
      n.node.position.set(w.x, bob, w.z);
      n.node.rotation.y = -p.h;
      n.node.rotation.z = roll;
      n.wake.scale.set(1, 1, wake);
      this.seats.forEach((s, k) => {
        const r = n.paddles[k].rotation;
        r.z = Math.max(-1.3, Math.min(1.3, s.lean)) * 0.75;
        r.x = s.sweep < 1 ? 0.7 - s.sweep * 1.4 : 0.15;
        n.figs[k].set({
          x: w.x + sin * s.fwd + cos * s.side,
          y: bob + 0.12,
          z: w.z - cos * s.fwd + sin * s.side,
          yaw,
          eye,
        });
      });
    });
  }

  destroy() {
    for (const g of this.shapes) g.destroy(true);
  }

  /** Where the name tag goes (world). */
  tagPoint() {
    const w = toWorld(this.pose.x, this.pose.y);
    return { x: w.x, y: 1.9, z: w.z };
  }
}

// ------------------------------------------------------------------ the chase camera

/** A camera behind and above a boat; follows its heading softly (no zigzag of every stroke). */
export class BoatCam {
  pos = { x: 0, y: 0, z: 0 };
  h = 0;
  init = false;

  /** `aside` (m): looks past the boat by that much (a bump shakes the picture). */
  update(view: View3D, p: BoatPose, crew: number, dt: number, aside = 0): Eye {
    const k = this.init ? Math.min(1, dt * 2.2) : 1;
    let d = p.h - this.h;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.h += d * k;
    const back = boatLen(crew) / 2 + 6.5;
    const f = { x: Math.sin(this.h), y: Math.cos(this.h) };
    const want = toWorld(p.x - f.x * back, p.y - f.y * back);
    const kp = this.init ? Math.min(1, dt * 5) : 1;
    this.init = true;
    this.pos.x += (want.x - this.pos.x) * kp;
    this.pos.z += (want.z - this.pos.z) * kp;
    this.pos.y = 3.4 + Math.min(8, crew) * 0.22;
    const cam = view.camera;
    cam.fov = 52;
    cam.position.set(this.pos.x, this.pos.y, this.pos.z);
    const ahead = toWorld(p.x + f.x * 14 + f.y * aside, p.y + f.y * 14 - f.x * aside);
    cam.lookAt({ x: ahead.x, y: 0.2, z: ahead.z });
    return {
      x: this.pos.x,
      z: this.pos.z,
      h: Math.atan2(ahead.x - this.pos.x, this.pos.z - ahead.z),
    };
  }
}

/** The look of the river for a Stage3D (sky, haze, sun, fog). */
export function riverStage(o: {
  parent?: HTMLElement;
  width?: number;
  height?: number;
  scale?: number | 'auto';
}): StageOptions {
  return {
    ...o,
    key: 'kanu',
    background: HAZE,
    sky: SKY_LIGHT,
    groundLight: GROUND_LIGHT,
    fog: { color: HAZE, near: 70, far: FOG_FAR },
    sun: SUN,
    fov: 52,
    near: 0.3,
    // behind the haze there is nothing to see
    far: FOG_FAR,
  };
}
