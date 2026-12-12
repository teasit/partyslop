/**
 * Vollgas – the 3D scene, shared by the phones (chase camera behind the own kart) and the TV
 * (chase camera on the leader): the track ribbon with kerbs, grass, barriers, boost arrows and
 * the start line, the landscape around it, item boxes, rockets, oil and the karts with their
 * drivers (the players' pixel avatars).
 *
 * The whole static track is one mesh (one draw call); karts are a few meshes each.
 */
import {
  Billboard,
  Bursts,
  Container3D,
  FlatMaterial,
  Geo,
  Mesh3D,
  PhongMaterial,
  SphereGeometry,
  Stage3D,
  rgbOf,
  shade,
  type Geometry3D,
  type RGB,
} from '/js/common/3d/index.js';
import { DS, newFrame, F_LOOP, type Track } from '/shared/games/kart/track.js';
import { newPose, poseOf, type Kart } from '/shared/games/kart/physics.js';
import { hazardAt, type Hazard } from '/shared/games/kart.js';

export interface Driver3D {
  pid: string;
  name: string;
  color: number;
  front: HTMLCanvasElement;
  back: HTMLCanvasElement;
}

const MT_COLORS = [0xf4f0ff, 0x4a8cff, 0xff9a3c, 0xb36bff];

interface KartNode {
  node: Container3D;
  flame: Mesh3D;
  sparks: Mesh3D[];
  sparkMat: FlatMaterial;
  shield: Mesh3D;
  driver: Billboard;
  wheelSpin: number;
}

/** A rotation (basis: x = left, y = up, z = forward) as a quaternion. */
function quatOf(
  lx: number,
  ly: number,
  lz: number,
  ux: number,
  uy: number,
  uz: number,
  fx: number,
  fy: number,
  fz: number,
): [number, number, number, number] {
  const m00 = lx,
    m01 = ux,
    m02 = fx,
    m10 = ly,
    m11 = uy,
    m12 = fy,
    m20 = lz,
    m21 = uz,
    m22 = fz;
  const tr = m00 + m11 + m22;
  if (tr > 0) {
    const s = 0.5 / Math.sqrt(tr + 1);
    return [(m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s];
  }
  if (m00 > m11 && m00 > m22) {
    const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
    return [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
  }
  if (m11 > m22) {
    const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
    return [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s];
  }
  const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
  return [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s];
}

/** a quad a-b-c-d with one normal */
function quad(g: Geo, a: number[], b: number[], c: number[], d: number[], n: number[], col: RGB) {
  const i = g.vert(a[0], a[1], a[2], n, col);
  g.vert(b[0], b[1], b[2], n, col);
  g.vert(c[0], c[1], c[2], n, col);
  g.vert(d[0], d[1], d[2], n, col);
  g.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
}

/** mulberry32 */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The static track: ribbon, kerbs, grass, barriers, pads, start line, pillars. */
function trackGeometry(t: Track): Geometry3D {
  const g = new Geo();
  const th = t.def.theme;
  const asphalt = rgbOf(0x55505f),
    asphalt2 = rgbOf(0x5d5868),
    grass = rgbOf(th.grass),
    red = rgbOf(0xff4057),
    white = rgbOf(0xf4f0ff),
    wallA = rgbOf(th.wall[0]),
    wallB = rgbOf(th.wall[1]),
    pillar = rgbOf(0x8a7cc0),
    yellow = rgbOf(0xffd23f),
    orange = rgbOf(0xff9a3c);
  const n = t.n;
  const step = 2; // samples per strip (1 m)
  const at = (i: number, d: number, h: number) => {
    const j = i % n;
    return [
      t.px[j] + t.bx[j] * d + t.ux[j] * h,
      t.py[j] + t.by[j] * d + t.uy[j] * h,
      t.pz[j] + t.bz[j] * d + t.uz[j] * h,
    ];
  };
  const up = (i: number) => {
    const j = i % n;
    return [t.ux[j], t.uy[j], t.uz[j]];
  };
  const strip = (i: number, d0: number, d1: number, h: number, col: RGB) =>
    quad(g, at(i, d0, h), at(i, d1, h), at(i + step, d1, h), at(i + step, d0, h), up(i), col);
  const R = t.road,
    K = R + 0.7,
    W = t.wall;
  for (let i = 0; i < n; i += step) {
    const m = (i * DS) | 0;
    strip(i, -R, R, 0, m % 8 < 4 ? asphalt : asphalt2);
    // centre line dashes
    if (m % 6 < 3) strip(i, -0.12, 0.12, 0.015, white);
    // kerbs
    const kc = m % 4 < 2 ? red : white;
    strip(i, R, K, 0.03, kc);
    strip(i, -K, -R, 0.03, kc);
    strip(i, K, W, 0, grass);
    strip(i, -W, -K, 0, grass);
    // barriers
    const wc = m % 8 < 4 ? wallA : wallB;
    for (const side of [1, -1]) {
      const d = side * W;
      const j = i % n;
      const nn = [-t.bx[j] * side, -t.by[j] * side, -t.bz[j] * side];
      quad(g, at(i, d, 0), at(i + step, d, 0), at(i + step, d, 0.9), at(i, d, 0.9), nn, wc);
      strip(i, d - 0.25 * side, d + 0.25 * side, 0.9, shade(wc, 0.8));
    }
    // pillars under raised road (not in loops)
    if (m % 12 === 0 && !(t.flags[i % n] & F_LOOP)) {
      const p = at(i, 0, -0.2);
      const ground = t.minY - 0.4;
      if (p[1] - ground > 1.2)
        g.box(p[0] - 0.5, ground, p[2] - 0.5, p[0] + 0.5, p[1], p[2] + 0.5, pillar);
    }
  }
  // start line
  for (let r = 0; r < 2; r++)
    for (let c = 0; c < 8; c++) {
      const i = r * 2;
      const d0 = -R + (c * 2 * R) / 8,
        d1 = -R + ((c + 1) * 2 * R) / 8;
      quad(
        g,
        at(i, d0, 0.02),
        at(i, d1, 0.02),
        at(i + 2, d1, 0.02),
        at(i + 2, d0, 0.02),
        up(i),
        (r + c) % 2 ? white : rgbOf(0x140c1c),
      );
    }
  // boost pads: chevrons
  for (const p of t.pads) {
    const i0 = Math.round(p.s0 / DS),
      i1 = Math.round(p.s1 / DS);
    for (let i = i0; i < i1; i += 2) {
      const k = ((i - i0) / 2) % 3;
      const col = k === 0 ? yellow : orange;
      const mid = (p.d0 + p.d1) / 2,
        hw = (p.d1 - p.d0) / 2;
      // a chevron: two slanted quads
      const j = ((i % n) + n) % n;
      quad(
        g,
        at(j, mid - hw, 0.025),
        at(j, mid, 0.025),
        at(j + 2, mid, 0.025),
        at(j + 1, mid - hw, 0.025),
        up(j),
        col,
      );
      quad(
        g,
        at(j, mid, 0.025),
        at(j, mid + hw, 0.025),
        at(j + 1, mid + hw, 0.025),
        at(j + 2, mid, 0.025),
        up(j),
        col,
      );
    }
  }
  return g.build();
}

/** Ground, trees and rocks around the track. */
function landGeometry(t: Track): Geometry3D {
  const g = new Geo();
  const th = t.def.theme;
  const b = t.box;
  const M = 160;
  const y = t.minY - 0.4;
  g.poly(
    [
      [b.x0 - M, y, b.z0 - M],
      [b.x0 - M, y, b.z1 + M],
      [b.x1 + M, y, b.z1 + M],
      [b.x1 + M, y, b.z0 - M],
    ],
    rgbOf(th.ground),
  );
  const rnd = rng(t.L | 0);
  const far = (x: number, z: number, r: number) => {
    for (let i = 0; i < t.n; i += 6) {
      const dx = t.px[i] - x,
        dz = t.pz[i] - z;
      if (dx * dx + dz * dz < r * r) return false;
    }
    return true;
  };
  const leaf = [rgbOf(0x3f9e2c), rgbOf(0x6fdc4a), rgbOf(0x1fa39a)];
  let placed = 0;
  for (let k = 0; k < 900 && placed < 170; k++) {
    const x = b.x0 - 60 + rnd() * (b.x1 - b.x0 + 120);
    const z = b.z0 - 60 + rnd() * (b.z1 - b.z0 + 120);
    if (!far(x, z, t.wall + 5)) continue;
    placed++;
    const s = 0.8 + rnd() * 0.9;
    if (rnd() < 0.8) {
      g.box(
        x - 0.25 * s,
        y,
        z - 0.25 * s,
        x + 0.25 * s,
        y + 1.2 * s,
        z + 0.25 * s,
        rgbOf(0x8a5a2c),
      );
      g.cone(x, y + 1 * s, z, 1.6 * s, 0, 3.6 * s, 6, leaf[k % 3], rnd() * 3);
    } else g.cone(x, y, z, 1.4 * s, 0.4 * s, 1.1 * s, 5, rgbOf(0x8a7cc0), rnd() * 3);
  }
  return g.build();
}

/** A kart body in a colour: +z forward, +y up, +x left; ~1.8 m long. */
function kartGeometry(color: number): Geometry3D {
  const g = new Geo();
  const c = rgbOf(color);
  const dark = rgbOf(0x241a33);
  g.box(-0.55, 0.12, -0.8, 0.55, 0.32, 0.75, shade(c, 0.9), c);
  // nose and side pods
  g.box(-0.4, 0.12, 0.75, 0.4, 0.28, 1.0, c, shade(c, 1.15));
  g.box(-0.62, 0.1, -0.3, -0.5, 0.3, 0.35, shade(c, 0.7));
  g.box(0.5, 0.1, -0.3, 0.62, 0.3, 0.35, shade(c, 0.7));
  // seat and engine
  g.box(-0.3, 0.32, -0.45, 0.3, 0.55, -0.2, dark);
  g.box(-0.25, 0.32, -0.85, 0.25, 0.5, -0.55, rgbOf(0x8a7cc0));
  // wheels
  for (const [x, z, r] of [
    [0.6, 0.55, 0.2],
    [-0.6, 0.55, 0.2],
    [0.62, -0.55, 0.24],
    [-0.62, -0.55, 0.24],
  ])
    g.box(x - 0.13, 0.0, z - r, x + 0.13, r * 2, z + r, dark, rgbOf(0x3e2d72));
  return g.build();
}

/** The item box: a cube with stripes. */
function boxGeometry(): Geometry3D {
  const g = new Geo();
  const s = 0.55;
  g.box(-s, -s, -s, s, s, s, rgbOf(0xffd23f), rgbOf(0xff4f9a));
  g.box(-s * 1.02, -0.12, -s * 1.02, s * 1.02, 0.12, s * 1.02, rgbOf(0xf4f0ff));
  return g.build();
}

function rocketGeometry(): Geometry3D {
  const g = new Geo();
  g.box(-0.18, -0.18, -0.6, 0.18, 0.18, 0.4, rgbOf(0xff4057), rgbOf(0xff9a9a));
  g.box(-0.1, -0.1, 0.4, 0.1, 0.1, 0.7, rgbOf(0xf4f0ff));
  g.box(-0.35, -0.04, -0.6, 0.35, 0.04, -0.35, rgbOf(0x3e2d72));
  return g.build();
}

function oilGeometry(): Geometry3D {
  const g = new Geo();
  const pts: number[][] = [];
  for (let i = 0; i < 9; i++) {
    const a = (-i / 9) * Math.PI * 2;
    const r = 1.6 + Math.sin(i * 2.7) * 0.35;
    pts.push([Math.cos(a) * r, 0, Math.sin(a) * r]);
  }
  g.poly(pts, rgbOf(0x140c1c));
  return g.build();
}

export interface SceneOptions {
  parent: HTMLElement;
  track: Track;
  drivers: Driver3D[];
  /** the phone's own kart (no name tag, never hidden) */
  me?: string;
  /** item boxes on the track */
  items?: boolean;
  scale?: number | 'auto';
}

export class KartScene {
  stage: Stage3D;
  ready: Promise<void>;
  track: Track;
  karts = new Map<string, KartNode>();
  boxMeshes = new Map<number, Mesh3D>();
  hazMeshes = new Map<number, Mesh3D>();
  bursts!: Bursts;
  root!: Container3D;
  geos: { rocket?: Geometry3D; oil?: Geometry3D } = {};
  mat!: PhongMaterial;
  /** camera state */
  cam = { x: 0, y: 0, z: 0, ux: 0, uy: 1, uz: 0, init: false };
  o: SceneOptions;
  t = 0;
  private pose = newPose();

  constructor(o: SceneOptions) {
    this.o = o;
    this.track = o.track;
    const th = o.track.def.theme;
    const b = o.track.box;
    this.stage = new Stage3D({
      parent: o.parent,
      scale: o.scale ?? 'auto',
      background: th.sky,
      fog: { color: th.sky, near: 70, far: 210 },
      sky: 0xffffff,
      groundLight: 0x6a5a7a,
      sun: {
        color: 0xfff1d8,
        intensity: 1.25,
        from: { x: b.x0 - 80, y: 160, z: b.z1 + 60 },
        to: { x: (b.x0 + b.x1) / 2, y: 0, z: (b.z0 + b.z1) / 2 },
      },
      fov: 62,
      near: 0.3,
      far: 260,
    });
    this.ready = this.stage.ready.then(() => {
      if (this.stage.destroyed) return;
      this.build();
    });
  }

  private build() {
    const root = this.stage.view.root;
    this.root = root;
    const mat = new PhongMaterial({
      baseColor: 0xffffff,
      vertexColors: true,
      flatShading: true,
      shininess: 4,
      specularStrength: 0.05,
      doubleSided: true,
    });
    this.mat = mat;
    root.addChild(new Mesh3D({ geometry: landGeometry(this.track), material: mat }));
    root.addChild(new Mesh3D({ geometry: trackGeometry(this.track), material: mat }));
    this.bursts = new Bursts(root);
    const bg = boxGeometry();
    const boxMat = new PhongMaterial({ baseColor: 0xffffff, vertexColors: true, shininess: 30 });
    const f = newFrame();
    for (const b of this.track.boxes) {
      const m = new Mesh3D({ geometry: bg, material: boxMat });
      const p = this.track.toWorld(b.s, b.d, 1, f);
      m.position.set(p.x, p.y, p.z);
      root.addChild(m);
      this.boxMeshes.set(b.id, m);
    }
    this.geos.rocket = rocketGeometry();
    this.geos.oil = oilGeometry();
    const flameGeo = new Geo();
    flameGeo.box(-0.15, -0.15, -0.6, 0.15, 0.15, 0, rgbOf(0xffd23f), rgbOf(0xff9a3c));
    const flameG = flameGeo.build();
    const sparkG = new SphereGeometry({ radius: 0.13, widthSegments: 6, heightSegments: 4 });
    const shieldG = new SphereGeometry({ radius: 1.3, widthSegments: 14, heightSegments: 10 });
    for (const d of this.o.drivers) {
      const node = new Container3D();
      const body = new Mesh3D({ geometry: kartGeometry(d.color), material: mat });
      const flame = new Mesh3D({
        geometry: flameG,
        material: new FlatMaterial({ baseColor: 0xffffff, vertexColors: true, fog: false }),
      });
      flame.position.set(0, 0.35, -0.9);
      flame.visible = false;
      const sparkMat = new FlatMaterial({ baseColor: 0xffffff, fog: false });
      const sparks = [-0.6, 0.6].map((x) => {
        const s = new Mesh3D({ geometry: sparkG, material: sparkMat });
        s.position.set(x, 0.1, -0.85);
        s.visible = false;
        return s;
      });
      const shield = new Mesh3D({
        geometry: shieldG,
        material: new FlatMaterial({
          baseColor: 0x3ee0d0,
          alphaMode: 'blend',
          alpha: 0.3,
          fog: false,
        }),
      });
      shield.position.set(0, 0.5, 0);
      shield.visible = false;
      node.addChild(body, flame, ...sparks, shield);
      root.addChild(node);
      const driver = new Billboard(d.front, d.back, 0.95);
      root.addChild(driver.node);
      this.karts.set(d.pid, { node, flame, sparks, sparkMat, shield, driver, wheelSpin: 0 });
      if (d.pid !== this.o.me) this.stage.tags.add(d.pid, d.name, { color: d.color });
    }
    // avatars are painted late
    setTimeout(() => this.refreshDrivers(), 800);
    setTimeout(() => this.refreshDrivers(), 3000);
  }

  refreshDrivers() {
    for (const k of this.karts.values()) k.driver.refresh();
  }

  /** Puts a kart where the physics says (null: hidden). `eye` for the driver sprite. */
  setKart(pid: string, k: Kart | null, dt: number) {
    const n = this.karts.get(pid);
    if (!n) return;
    const hidden = !k || k.fallT > 0 || (k.ghostT > 0 && Math.floor(this.t * 12) % 2 === 0);
    n.node.visible = !hidden;
    if (!k || hidden) {
      n.driver.set(null);
      this.stage.tags.place(pid, null);
      return;
    }
    const p = poseOf(this.track, k, this.pose);
    // visual extras: hop, spin
    const hop = k.hop;
    let fx = p.fx,
      fy = p.fy,
      fz = p.fz;
    const ux = p.ux,
      uy = p.uy,
      uz = p.uz;
    if (k.spinT > 0 && k.spinA) {
      // turn the forward vector around up
      const c = Math.cos(k.spinA),
        s = Math.sin(k.spinA);
      const lx = uy * fz - uz * fy,
        ly = uz * fx - ux * fz,
        lz = ux * fy - uy * fx;
      fx = fx * c + lx * s;
      fy = fy * c + ly * s;
      fz = fz * c + lz * s;
    }
    const lx = uy * fz - uz * fy,
      ly = uz * fx - ux * fz,
      lz = ux * fy - uy * fx;
    const x = p.x + ux * hop,
      y = p.y + uy * hop,
      z = p.z + uz * hop;
    n.node.position.set(x, y, z);
    const q = quatOf(lx, ly, lz, ux, uy, uz, fx, fy, fz);
    n.node.quaternion.set(q[0], q[1], q[2], q[3]);
    n.flame.visible = k.boostT > 0;
    if (n.flame.visible) n.flame.scale.set(1, 1, 0.7 + Math.random() * 0.6);
    const sp = k.drift !== 0;
    for (const s of n.sparks) {
      s.visible = sp;
      if (sp) s.scale.set(0.7 + Math.random() * 0.8 + k.driftLvl * 0.4);
    }
    if (sp) n.sparkMat.baseColor = MT_COLORS[k.driftLvl];
    n.shield.visible = k.shieldT > 0;
    // the driver sits in the seat
    const seat = {
      x: x + ux * 0.32 - fx * 0.2,
      y: y + uy * 0.32 - fy * 0.2,
      z: z + uz * 0.32 - fz * 0.2,
    };
    const cam = this.stage.view.camera.position;
    n.driver.set({
      x: seat.x,
      y: seat.y,
      z: seat.z,
      yaw: (Math.atan2(fz, fx) * 180) / Math.PI,
      eye: { x: cam.x, z: cam.z },
      dt,
    });
    const dist = Math.hypot(cam.x - x, cam.y - y, cam.z - z);
    this.stage.tags.place(
      pid,
      dist < 70 ? { x: x + ux * 1.6, y: y + uy * 1.6, z: z + uz * 1.6 } : null,
      dist,
    );
  }

  /** Item boxes: id → server ms when back; `now` the same clock. */
  setBoxes(boxes: Record<number, number>, now: number, dt: number) {
    for (const [id, m] of this.boxMeshes) {
      m.visible = this.o.items !== false && (boxes[id] ?? -Infinity) <= now;
      m.rotation.y += dt * 1.6;
      m.rotation.x = Math.sin(this.t * 1.3 + id) * 0.3;
    }
  }

  setHazards(list: Iterable<Hazard>, now: number) {
    const seen = new Set<number>();
    const f = newFrame();
    for (const h of list) {
      const at = hazardAt(this.track, h, now);
      if (!at) continue;
      seen.add(h.id);
      let m = this.hazMeshes.get(h.id);
      if (!m) {
        m = new Mesh3D({
          geometry: h.kind === 'rocket' ? this.geos.rocket! : this.geos.oil!,
          material: this.mat,
        });
        this.root.addChild(m);
        this.hazMeshes.set(h.id, m);
      }
      const p = this.track.toWorld(at.s, at.d, h.kind === 'rocket' ? 0.5 : 0.04, f);
      m.position.set(p.x, p.y, p.z);
      const lx = f.bx,
        ly = f.by,
        lz = f.bz;
      const q = quatOf(lx, ly, lz, f.ux, f.uy, f.uz, f.tx, f.ty, f.tz);
      m.quaternion.set(q[0], q[1], q[2], q[3]);
    }
    for (const [id, m] of this.hazMeshes)
      if (!seen.has(id)) {
        m.destroy();
        this.hazMeshes.delete(id);
      }
  }

  boom(x: number, y: number, z: number, big = false) {
    this.bursts?.add(x, y, z, big ? 4 : 2, big ? 0.7 : 0.45, [0xffd23f, 0xff4057]);
  }

  /**
   * Third-person camera behind a kart: follows its up vector (loops!) softly, looks ahead.
   * `back`/`high` in metres; `fov` grows with speed.
   */
  chase(k: Kart, dt: number, o: { back?: number; high?: number; fov?: number } = {}) {
    const p = poseOf(this.track, k, this.pose);
    const back = o.back ?? 5.2,
      high = o.high ?? 1.9;
    const c = this.cam;
    // the camera's own up follows the kart's, a bit late (smooth in and out of a loop)
    const ku = Math.min(1, dt * 5);
    if (!c.init) {
      c.ux = p.ux;
      c.uy = p.uy;
      c.uz = p.uz;
    } else {
      c.ux += (p.ux - c.ux) * ku;
      c.uy += (p.uy - c.uy) * ku;
      c.uz += (p.uz - c.uz) * ku;
      const l = Math.hypot(c.ux, c.uy, c.uz) || 1;
      c.ux /= l;
      c.uy /= l;
      c.uz /= l;
    }
    // in the air: the forward direction is the flight direction (no spinning camera)
    let fx = p.fx,
      fy = p.fy,
      fz = p.fz;
    if (k.air) {
      const v = Math.hypot(k.v[0], k.v[2]);
      if (v > 2) {
        fx = k.v[0] / v;
        fy = 0;
        fz = k.v[2] / v;
      }
    }
    const tx = p.x - fx * back + c.ux * high,
      ty = p.y - fy * back + c.uy * high,
      tz = p.z - fz * back + c.uz * high;
    const kp = c.init ? Math.min(1, dt * 9) : 1;
    c.x += (tx - c.x) * kp;
    c.y += (ty - c.y) * kp;
    c.z += (tz - c.z) * kp;
    c.init = true;
    const cam = this.stage.view.camera;
    cam.position.set(c.x, c.y, c.z);
    const look = 4;
    cam.lookAt(
      {
        x: p.x + fx * look + c.ux * 0.8,
        y: p.y + fy * look + c.uy * 0.8,
        z: p.z + fz * look + c.uz * 0.8,
      },
      { x: c.ux, y: c.uy, z: c.uz },
    );
    if (o.fov) cam.fov += (o.fov - cam.fov) * Math.min(1, dt * 3);
  }

  /** Called every frame (the caller's onFrame). */
  tick(dt: number) {
    this.t += dt;
    this.bursts?.update(dt);
  }

  destroy() {
    this.stage.destroy();
  }
}
