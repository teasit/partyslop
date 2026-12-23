/**
 * Vollgas – the 3D scene, shared by the phones (chase camera behind the own kart) and the TV
 * (chase camera on the leader): the track ribbon with kerbs, grass, barriers, boost arrows and
 * the start line, the landscape around it, item boxes, rockets, oil and the karts with their
 * drivers (the players' pixel avatars).
 *
 * The whole static track is one mesh (one draw call, at night a second one that glows); the boost
 * pads are a few glowing meshes of their own, animated by their materials. Karts: model.ts.
 */
import {
  Billboard,
  Container3D,
  Effects,
  FlatMaterial,
  Geo,
  Mesh3D,
  PhongMaterial,
  SphereGeometry,
  Stage3D,
  pixelDot,
  rgbOf,
  shade,
  shakeCamera,
  type Geometry3D,
  type RGB,
} from '/js/common/3d/index.js';
import { ParticleSystem3D } from '/js/common/3d/pixi3d-extras.js';
import type { Look } from '/js/common/pixel.js';
import { Shake } from '/js/common/shake.js';
import { KartModel, PIPES, wheelGeometry } from './model.js';
import { DS, newFrame, F_LOOP, type Frame, type Track } from '/shared/games/kart/track.js';
import { newPose, poseOf, type Kart } from '/shared/games/kart/physics.js';
import { hazardAt, type Hazard } from '/shared/games/kart.js';

export interface Driver3D {
  pid: string;
  name: string;
  color: number;
  look: Look;
}

const MT_COLORS = [0xf4f0ff, 0x4a8cff, 0xff9a3c, 0xb36bff];
/** chevrons of a boost pad: the light runs along them */
const CHEVRONS = 6;
/** a trick: once around in this time (s) */
const TRICK_S = 0.55;
/** sparks, smoke and dust only for karts this close to the camera (m) */
const DUST_DIST = 45;

interface KartNode {
  node: Container3D;
  model: KartModel;
  flames: Mesh3D[];
  sparks: Mesh3D[];
  sparkMat: FlatMaterial;
  shield: Mesh3D;
  shieldMat: FlatMaterial;
  driver: Billboard;
  /** the trick: seconds since the button */
  trickT: number;
  /** a drift looks a bit more sideways than it is (rad, + = left) */
  yaw: number;
  /** parts of a particle left over from the last frame */
  dust: number;
  wasAir: boolean;
}

/** Where a kart is heard from the camera: metres, and −1 left … 1 right. */
export interface Heard {
  dist: number;
  pan: number;
}

/** a rainbow colour (h 0 … 1) */
function hue(h: number): number {
  const c = (o: number) =>
    Math.round(255 * Math.max(0, Math.min(1, Math.abs(((((h + o) % 1) + 1) % 1) * 6 - 3) - 1)));
  return (c(0) << 16) | (c(2 / 3) << 8) | c(1 / 3);
}

/** The surface of the ribbon at any s: a point `h` above it. */
const onRoad = (t: Track, f: Frame, s: number, d: number, h: number) => {
  const p = t.toWorld(s, d, h, f);
  return [p.x, p.y, p.z];
};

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

/** Does another part of the track pass under sample i (a bridge)? */
function roadBelow(t: Track, i: number): boolean {
  for (let j = 0; j < t.n; j += 2) {
    const along = Math.abs(((j - i + t.n * 1.5) % t.n) - t.n / 2);
    if (along < 60 || t.py[j] > t.py[i] - 2) continue;
    if (Math.hypot(t.px[j] - t.px[i], t.pz[j] - t.pz[i]) < t.wall + 1.2) return true;
  }
  return false;
}

/**
 * The static track: ribbon, kerbs, grass, barriers, start line and arch, pillars. What glows at
 * night (kerbs, barriers, centre line) goes into `glow`.
 */
function trackGeometry(t: Track): { solid: Geometry3D; glow: Geometry3D | null } {
  const g = new Geo();
  const th = t.def.theme;
  const lit = th.night ? new Geo() : g;
  const asphalt = rgbOf(th.night ? 0x3a3560 : 0x55505f),
    asphalt2 = rgbOf(th.night ? 0x423d6c : 0x5d5868),
    grass = rgbOf(th.grass),
    red = rgbOf(0xff4057),
    white = rgbOf(0xf4f0ff),
    wallA = rgbOf(th.wall[0]),
    wallB = rgbOf(th.wall[1]),
    pillar = rgbOf(0x8a7cc0);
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
  const strip = (i: number, d0: number, d1: number, h: number, col: RGB, to = g) =>
    quad(to, at(i, d0, h), at(i, d1, h), at(i + step, d1, h), at(i + step, d0, h), up(i), col);
  const R = t.road,
    K = R + 0.7,
    W = t.wall;
  for (let i = 0; i < n; i += step) {
    const m = (i * DS) | 0;
    strip(i, -R, R, 0, m % 8 < 4 ? asphalt : asphalt2);
    // centre line dashes
    if (m % 6 < 3) strip(i, -0.12, 0.12, 0.015, white, lit);
    // kerbs
    const kc = m % 4 < 2 ? red : white;
    strip(i, R, K, 0.03, kc, lit);
    strip(i, -K, -R, 0.03, kc, lit);
    strip(i, K, W, 0, grass);
    strip(i, -W, -K, 0, grass);
    // barriers
    const wc = m % 8 < 4 ? wallA : wallB;
    for (const side of [1, -1]) {
      const d = side * W;
      const j = i % n;
      const nn = [-t.bx[j] * side, -t.by[j] * side, -t.bz[j] * side];
      quad(lit, at(i, d, 0), at(i + step, d, 0), at(i + step, d, 0.9), at(i, d, 0.9), nn, wc);
      strip(i, d - 0.25 * side, d + 0.25 * side, 0.9, shade(wc, 0.8), lit);
    }
    // pillars under raised road (not in loops)
    if (m % 12 === 0 && !(t.flags[i % n] & F_LOOP)) {
      const p = at(i, 0, -0.2);
      const ground = t.minY - 0.4;
      if (p[1] - ground > 1.2 && !roadBelow(t, i % n))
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
  // the start arch: two posts and a chequered banner
  const f = newFrame();
  const S = 3,
    H = 4.6;
  const arch = (d0: number, d1: number, h0: number, h1: number, s0: number, s1: number, c: RGB) => {
    const q = (s: number, d: number, h: number) => onRoad(t, f, s, d, h);
    g.poly([q(s0, d0, h0), q(s0, d1, h0), q(s0, d1, h1), q(s0, d0, h1)], c);
    g.poly([q(s1, d0, h0), q(s1, d1, h0), q(s1, d1, h1), q(s1, d0, h1)], c);
    g.poly([q(s0, d0, h0), q(s1, d0, h0), q(s1, d0, h1), q(s0, d0, h1)], shade(c, 0.8));
    g.poly([q(s0, d1, h0), q(s1, d1, h0), q(s1, d1, h1), q(s0, d1, h1)], shade(c, 0.8));
    g.poly([q(s0, d0, h0), q(s0, d1, h0), q(s1, d1, h0), q(s1, d0, h0)], shade(c, 0.6));
  };
  for (const side of [1, -1]) arch(side * W - 0.3, side * W + 0.3, 0, H + 1.3, S, S + 0.6, wallA);
  const cells = 20;
  for (let r = 0; r < 2; r++)
    for (let c = 0; c < cells; c++)
      arch(
        -W + (c * 2 * W) / cells,
        -W + ((c + 1) * 2 * W) / cells,
        H + r * 0.6,
        H + (r + 1) * 0.6,
        S + 0.1,
        S + 0.5,
        (r + c) % 2 ? white : rgbOf(0x140c1c),
      );
  return { solid: g.build(), glow: lit === g ? null : lit.build() };
}

/**
 * The boost pads. `plate`: a dark bed with bright edges; `chevrons[i]`: the i-th arrow of every pad
 * (one mesh each, so the light can run along them); `curtain`: a sheet of light along both sides,
 * seen from far away.
 */
function padGeometry(t: Track) {
  const f = newFrame();
  const plate = new Geo(),
    curtain = new Geo(),
    chevrons = Array.from({ length: CHEVRONS }, () => new Geo());
  const bed = rgbOf(0x3a1020),
    edge = rgbOf(0xffb020),
    arrow = rgbOf(0xffffff);
  const ST = 0.5;
  for (const p of t.pads) {
    const mid = (p.d0 + p.d1) / 2;
    const flat = (g: Geo, s: number, d0: number, d1: number, h: number, c: RGB) =>
      g.poly(
        [
          onRoad(t, f, s, d0, h),
          onRoad(t, f, s, d1, h),
          onRoad(t, f, s + ST, d1, h),
          onRoad(t, f, s + ST, d0, h),
        ],
        c,
      );
    for (let s = p.s0; s < p.s1 - 0.01; s += ST) {
      flat(plate, s, p.d0, p.d1, 0.02, bed);
      flat(plate, s, p.d0, p.d0 + 0.22, 0.03, edge);
      flat(plate, s, p.d1 - 0.22, p.d1, 0.03, edge);
      for (const d of [p.d0, p.d1])
        curtain.poly(
          [
            onRoad(t, f, s, d, 0),
            onRoad(t, f, s + ST, d, 0),
            onRoad(t, f, s + ST, d, 1.5),
            onRoad(t, f, s, d, 1.5),
          ],
          edge,
        );
    }
    const len = (p.s1 - p.s0) / CHEVRONS,
      hw = (p.d1 - p.d0) / 2 - 0.35;
    chevrons.forEach((g, i) => {
      const s = p.s0 + i * len;
      for (const side of [1, -1])
        g.poly(
          [
            onRoad(t, f, s, mid + side * hw, 0.045),
            onRoad(t, f, s + len * 0.55, mid + side * hw, 0.045),
            onRoad(t, f, s + len * 1.25, mid, 0.045),
            onRoad(t, f, s + len * 0.7, mid, 0.045),
          ],
          arrow,
        );
    });
  }
  return {
    plate: plate.build(),
    curtain: curtain.build(),
    chevrons: chevrons.map((g) => g.build()),
  };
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
  const leaf = th.night
    ? [rgbOf(0x3a2f8a), rgbOf(0x6a2f8a), rgbOf(0x1f5f8a)]
    : [rgbOf(0x3f9e2c), rgbOf(0x6fdc4a), rgbOf(0x1fa39a)];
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
  fx!: Effects;
  sparks!: ParticleSystem3D;
  private pads: { chevrons: FlatMaterial[]; curtain: FlatMaterial } | null = null;
  private shake = new Shake();
  root!: Container3D;
  geos: { rocket?: Geometry3D; oil?: Geometry3D } = {};
  mat!: PhongMaterial;
  /** camera state */
  cam = { x: 0, y: 0, z: 0, ux: 0, uy: 1, uz: 0, lx: 1, ly: 0, lz: 0, slip: 0, init: false };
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
      sky: th.night ? 0xc8c2ff : 0xffffff,
      groundLight: th.night ? 0x5a4f9a : 0x6a5a7a,
      sun: {
        color: th.night ? 0xe0e4ff : 0xfff1d8,
        intensity: th.night ? 1.15 : 1.25,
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
    const { solid, glow } = trackGeometry(this.track);
    root.addChild(new Mesh3D({ geometry: solid, material: mat }));
    if (glow)
      root.addChild(
        new Mesh3D({
          geometry: glow,
          material: new FlatMaterial({
            baseColor: 0xffffff,
            vertexColors: true,
            doubleSided: true,
          }),
        }),
      );
    this.buildPads(root);
    this.fx = new Effects(root);
    this.sparks = new ParticleSystem3D({
      parent: root,
      texture: pixelDot(),
      capacity: 260,
      emitRate: 0,
      blendMode: 'add',
      color: 0xffffff,
      colorEnd: 0xffffff,
      life: [0.18, 0.42],
      size: [0.09, 0.16],
      sizeEnd: 0.02,
      gravity: 9,
      drag: 0.5,
    });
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
    // two cones into each other, the tip at the back
    for (const [r, l, c] of [
      [0.13, 0.75, 0xff6a1c],
      [0.08, 0.45, 0xfff3a0],
    ])
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2,
          b = ((i + 1) / 6) * Math.PI * 2;
        flameGeo.poly(
          [
            [Math.cos(a) * r, Math.sin(a) * r, 0],
            [Math.cos(b) * r, Math.sin(b) * r, 0],
            [0, 0, -l],
          ],
          rgbOf(c),
        );
      }
    const flameG = flameGeo.build();
    const sparkG = new SphereGeometry({ radius: 0.075, widthSegments: 6, heightSegments: 4 });
    const shieldG = new SphereGeometry({ radius: 1.3, widthSegments: 14, heightSegments: 10 });
    const wheelG = wheelGeometry();
    for (const d of this.o.drivers) {
      const node = new Container3D();
      const model = new KartModel(d.color, mat, wheelG);
      const flames = PIPES.map((p) => {
        const m = new Mesh3D({
          geometry: flameG,
          material: new FlatMaterial({
            baseColor: 0xffffff,
            vertexColors: true,
            doubleSided: true,
            fog: false,
          }),
        });
        m.position.set(p.x, p.y, p.z);
        m.visible = false;
        model.body.addChild(m);
        return m;
      });
      const sparkMat = new FlatMaterial({ baseColor: 0xffffff, fog: false });
      const sparks = [-0.6, 0.6].map((x) => {
        const s = new Mesh3D({ geometry: sparkG, material: sparkMat });
        s.position.set(x, 0.1, -0.85);
        s.visible = false;
        return s;
      });
      const shieldMat = new FlatMaterial({
        baseColor: 0x3ee0d0,
        alphaMode: 'blend',
        alpha: 0.3,
        fog: false,
      });
      const shield = new Mesh3D({ geometry: shieldG, material: shieldMat });
      shield.position.set(0, 0.5, 0);
      shield.visible = false;
      node.addChild(model.node, ...sparks, shield);
      root.addChild(node);
      const driver = new Billboard(d.look, 0.95);
      root.addChild(driver.node);
      this.karts.set(d.pid, {
        node,
        model,
        flames,
        sparks,
        sparkMat,
        shield,
        shieldMat,
        driver,
        trickT: 0,
        yaw: 0,
        dust: 0,
        wasAir: false,
      });
      if (d.pid !== this.o.me) this.stage.tags.add(d.pid, d.name, { color: d.color });
    }
  }

  private buildPads(root: Container3D) {
    if (!this.track.pads.length) return;
    const g = padGeometry(this.track);
    root.addChild(
      new Mesh3D({
        geometry: g.plate,
        material: new FlatMaterial({ baseColor: 0xffffff, vertexColors: true, doubleSided: true }),
      }),
    );
    const chevrons = g.chevrons.map((geometry) => {
      const material = new FlatMaterial({ baseColor: 0xffd23f, doubleSided: true, fog: false });
      root.addChild(new Mesh3D({ geometry, material }));
      return material;
    });
    const curtain = new FlatMaterial({
      baseColor: 0xffc040,
      alphaMode: 'blend',
      alpha: 0.3,
      doubleSided: true,
      fog: false,
    });
    root.addChild(new Mesh3D({ geometry: g.curtain, material: curtain }));
    this.pads = { chevrons, curtain };
  }

  /** The light runs along the arrows, the curtain breathes. */
  private glowPads() {
    if (!this.pads) return;
    this.pads.chevrons.forEach((m, i) => {
      // 1 where the light is, fading behind it
      const k = ((((this.t * 9 - i) % CHEVRONS) + CHEVRONS) % CHEVRONS) / CHEVRONS;
      const x = Math.max(0, 1 - k * 1.5);
      // orange → yellow → white
      const g = Math.round(0x70 + (0xff - 0x70) * Math.min(1, x * 1.4)),
        b = Math.round(0xe0 * Math.max(0, x * 2 - 1));
      m.baseColor = (0xff << 16) | (g << 8) | b;
    });
    this.pads.curtain.alpha = 0.26 + 0.14 * Math.sin(this.t * 7);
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
    n.trickT = k.trick ? n.trickT + dt : 0;
    const trick = Math.min(1, n.trickT / TRICK_S);
    n.yaw += (k.drift * 0.16 - n.yaw) * Math.min(1, dt * 9);
    const around = k.spinT > 0 ? k.spinA : n.yaw + trick * trick * (3 - 2 * trick) * Math.PI * 2;
    if (around) {
      // turn the forward vector around up
      const c = Math.cos(around),
        s = Math.sin(around);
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
    const beta = k.air ? 0 : Math.atan2(k.vy, Math.max(3, k.vx));
    const boost = k.boostT > 0 || k.starT > 0;
    n.model.update(dt, {
      v: k.air ? Math.hypot(k.v[0], k.v[2]) : k.vx,
      steer: Math.max(-0.5, Math.min(0.5, k.drift ? beta * 1.2 : k.r * 0.45)),
      // out of the curve; in a drift the body hangs into it
      lean: k.air ? 0 : k.drift ? -k.drift * 0.1 : Math.max(-0.09, Math.min(0.09, k.r * 0.09)),
      pitch: k.trick ? 0.25 : boost ? 0.09 : 0,
      bump: k.air ? 0 : Math.sin(this.t * 47 + n.sparks[0].uid) * (k.offroad ? 0.025 : 0.005),
    });
    for (const m of n.flames) {
      m.visible = boost;
      if (boost) m.scale.set(1.1, 1.1, 0.8 + Math.random() * 0.7);
    }
    const sp = k.drift !== 0 && k.driftLvl > 0;
    for (const s of n.sparks) {
      s.visible = sp;
      if (sp) s.scale.set(0.6 + Math.random() * 0.7 + k.driftLvl * 0.3);
    }
    if (sp) n.sparkMat.baseColor = MT_COLORS[k.driftLvl];
    n.shield.visible = k.shieldT > 0 || k.starT > 0;
    if (n.shield.visible) {
      n.shieldMat.baseColor = k.starT > 0 ? hue(this.t * 1.6) : 0x3ee0d0;
      n.shieldMat.alpha = k.starT > 0 ? 0.42 : 0.3;
    }
    const far = Math.hypot(this.cam.x - x, this.cam.y - y, this.cam.z - z);
    if (far < DUST_DIST) this.dust(n, k, dt, { x, y, z }, [lx, ly, lz], [fx, fy, fz], [ux, uy, uz]);
    n.wasAir = k.air;
    // the driver sits in the seat and tilts with it (upside down in a loop)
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
      yaw: { fwd: { x: fx, y: fy, z: fz }, up: { x: ux, y: uy, z: uz } },
      eye: cam,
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

  /** Tyre smoke and sparks behind a drifting kart, dirt from the grass, a puff on landing. */
  private dust(
    n: KartNode,
    k: Kart,
    dt: number,
    at: { x: number; y: number; z: number },
    l: number[],
    f: number[],
    u: number[],
  ) {
    if (n.wasAir && !k.air) this.fx.puff(at.x, at.y, at.z, 10);
    if (k.air) return;
    const grass = k.offroad && k.vx > 5;
    if (!k.drift && !grass) return;
    /** the ground at a rear wheel */
    const wheel = (side: number) => ({
      x: at.x + l[0] * side * 0.64 - f[0] * 0.8 + u[0] * 0.1,
      y: at.y + l[1] * side * 0.64 - f[1] * 0.8 + u[1] * 0.1,
      z: at.z + l[2] * side * 0.64 - f[2] * 0.8 + u[2] * 0.1,
    });
    n.dust += dt * (grass ? 26 : 18);
    for (; n.dust >= 1; n.dust--) {
      const side = Math.random() < 0.5 ? 1 : -1;
      this.fx.dust.spawn(1, {
        position: wheel(side),
        ...(grass ? { color: this.track.def.theme.ground } : { color: 0xf4f0ff, alpha: 0.35 }),
      });
      if (!k.drift || !k.driftLvl) continue;
      const spray = (i: number) =>
        l[i] * side * (0.5 + Math.random() * 2) +
        u[i] * (1.5 + Math.random() * 2.5) +
        f[i] * (k.vx * 0.75);
      for (let j = 0; j < k.driftLvl + 1; j++)
        this.sparks.spawn(1, {
          position: wheel(side),
          velocity: { x: spray(0), y: spray(1), z: spray(2) },
          color: MT_COLORS[k.driftLvl],
          colorEnd: MT_COLORS[k.driftLvl],
        });
    }
  }

  /** A rocket hits this kart; returns where that is heard. */
  boom(k: Kart, big = false): Heard {
    const p = poseOf(this.track, k, this.pose);
    this.fx?.explode(p.x, p.y + 0.4, p.z, { size: big ? 1 : 0.7, scorch: false });
    return this.hearAt(p);
  }

  /** Jolts the camera (0 … 1): a wall, a hit. */
  jolt(amount: number) {
    this.shake.add(amount);
  }

  /** Where a kart is heard from the camera. */
  hear(k: Kart): Heard {
    return this.hearAt(poseOf(this.track, k, this.pose));
  }

  /** … and a place in the world. */
  hearAt(p: { x: number; y: number; z: number }): Heard {
    const c = this.cam;
    const dx = p.x - c.x,
      dy = p.y - c.y,
      dz = p.z - c.z;
    const dist = Math.hypot(dx, dy, dz);
    const left = dx * c.lx + dy * c.ly + dz * c.lz;
    return { dist, pan: Math.max(-0.85, Math.min(0.85, -left / (dist + 4))) };
  }

  /**
   * Third-person camera behind a kart: follows its up vector (loops!) softly, looks ahead.
   * `back`/`high` in metres; `fov` grows with speed; `around` (rad) looks at the kart from the
   * side or the front.
   */
  chase(
    k: Kart,
    dt: number,
    o: { back?: number; high?: number; fov?: number; around?: number } = {},
  ) {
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
    // in a slide the camera looks more along the way than along the nose: the kart shows its side
    const slip = k.air ? 0 : Math.atan2(k.vy, Math.max(4, k.vx)) * 0.85;
    c.slip += (slip - c.slip) * (c.init ? Math.min(1, dt * 7) : 1);
    const turn = c.slip + (o.around ?? 0);
    // in the air: the forward direction is the flight direction (no spinning camera)
    let fx = p.fx,
      fy = p.fy,
      fz = p.fz;
    if (!k.air) {
      const cs = Math.cos(turn),
        sn = Math.sin(turn);
      const lx = p.uy * fz - p.uz * fy,
        ly = p.uz * fx - p.ux * fz,
        lz = p.ux * fy - p.uy * fx;
      fx = fx * cs + lx * sn;
      fy = fy * cs + ly * sn;
      fz = fz * cs + lz * sn;
    } else {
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
    // the camera's left (for where the sounds come from)
    c.lx = c.uy * fz - c.uz * fy;
    c.ly = c.uz * fx - c.ux * fz;
    c.lz = c.ux * fy - c.uy * fx;
    const cam = this.stage.view.camera;
    cam.position.set(c.x, c.y, c.z);
    const look = o.around ? 0 : 4;
    cam.lookAt(
      {
        x: p.x + fx * look + c.ux * 0.8,
        y: p.y + fy * look + c.uy * 0.8,
        z: p.z + fz * look + c.uz * 0.8,
      },
      { x: c.ux, y: c.uy, z: c.uz },
    );
    shakeCamera(cam, this.shake.update(dt), 0.5);
    if (o.fov) cam.fov += (o.fov - cam.fov) * Math.min(1, dt * 3);
  }

  /** Called every frame (the caller's onFrame). */
  tick(dt: number) {
    this.t += dt;
    this.fx?.update(dt);
    this.glowPads();
  }

  destroy() {
    // the particles step on pixi's shared ticker
    this.fx?.destroy();
    this.sparks?.destroy();
    this.stage.destroy();
  }
}
