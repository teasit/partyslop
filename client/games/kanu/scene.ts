/**
 * The river of Kanu-Cup in 3D (PixiJS 3D, built from the 3D kit in client/js/common/3d).
 *
 * World axes: course x → world x (right), course y (downstream) → world −z, height → y. A boat's
 * heading h points along (sin h, 0, −cos h); at h = 0 the camera behind it sees +x on the right.
 *
 * - water: a strip along the curvy river with a painted, slowly flowing texture (unlit)
 * - banks: a terrain grid with sand, grass and hills baked into one texture (unlit), firs, round
 *   trees, bushes, reeds and rocks as Props (one draw call), hazy mountains far away
 * - lanes: red and white buoys between the lanes; the start pontoon, the log boom at the finish
 *   with one narrow gate per lane (striped posts, a checkered banner) and a finish arch
 * - boats: a low-poly canoe in the team colour, the crew as their pixel avatars (cut at the waist,
 *   they sit in the boat), each with a paddle that follows how the phone is held and sweeps back on
 *   every stroke, splashes and a wake
 *
 * One `RiverWorld` per Stage3D: the TV shows up to four of them side by side (split screen).
 */
import { Matrix, Texture } from '/vendor/pixi.mjs';
import {
  Billboard,
  Bursts,
  Container3D,
  FlatMaterial,
  Geo,
  Geometry3D,
  Mesh3D,
  PhongMaterial,
  PlaneGeometry,
  Props,
  heightGrid,
  nearest,
  rgbOf,
  shade,
  type RGB,
  type StageOptions,
  type View3D,
} from '/js/common/3d/index.js';
import {
  BASIN,
  GATE_W,
  LANE_W,
  boatLen,
  boatWidth,
  buildCourse,
  centreX,
  gateX,
  laneX,
  riverHalf,
  riverHeading,
  rng,
  seats,
  type BoatInfo,
  type Course,
} from '/shared/games/kanu.js';

export const SKY = 0x8fcbf2;
export const HAZE = 0xcfe6f2;
/** terrain around the river (m) */
const LAND = 70;
const BEFORE = 60;
const AFTER = 60;
/** the avatars sitting in the boat (m, the cut figure) */
const SIT_H = 0.85;

const C = {
  needles: [0x2a6a3a, 0x24603a, 0x317a44].map(rgbOf),
  leaves: [0x4f9a3a, 0x5fae42, 0x3f8a36].map(rgbOf),
  trunk: rgbOf(0x6a4428),
  bush: rgbOf(0x3e8a3a),
  reed: rgbOf(0x8aa848),
  reedTop: rgbOf(0x6a4a2a),
  rock: rgbOf(0x8d9094),
  log: rgbOf(0x7a4e2c),
  logEnd: rgbOf(0xd0a070),
  wood: rgbOf(0xa87a48),
  plank: rgbOf(0xc09060),
  red: rgbOf(0xe8302a),
  white: rgbOf(0xf4f2ea),
  yellow: rgbOf(0xffd23f),
  mountain: rgbOf(0x7d97b0),
  snow: rgbOf(0xeef4fa),
  seat: rgbOf(0x8a5a32),
  inside: rgbOf(0x5a3a22),
};

const toWorld = (x: number, y: number) => ({ x, z: -y });

// ------------------------------------------------------------------ textures

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** Water: a calm blue with lighter ripples (tiles seamlessly). */
function waterTexture(): Texture {
  const c = canvas(64, 64);
  const g = c.getContext('2d')!;
  g.fillStyle = '#2f86b8';
  g.fillRect(0, 0, 64, 64);
  const r = rng(7);
  for (let i = 0; i < 70; i++) {
    const x = Math.floor(r() * 64),
      y = Math.floor(r() * 64),
      w = 3 + Math.floor(r() * 7);
    g.fillStyle = r() < 0.5 ? '#4aa6d4' : '#2a77a6';
    g.fillRect(x, y, w, 1);
    if (x + w > 64) g.fillRect(x - 64, y, w, 1);
  }
  for (let i = 0; i < 14; i++) {
    g.fillStyle = '#a8e0f4';
    const x = Math.floor(r() * 62),
      y = Math.floor(r() * 64);
    g.fillRect(x, y, 2, 1);
  }
  const t = nearest(Texture.from(c));
  t.source.addressMode = 'repeat';
  return t;
}

/** A text on a banner (start, finish). */
function bannerTexture(text: string, bg: string, fg: string): Texture {
  const c = canvas(256, 48);
  const g = c.getContext('2d')!;
  g.fillStyle = bg;
  g.fillRect(0, 0, 256, 48);
  g.fillStyle = fg;
  g.fillRect(0, 0, 256, 3);
  g.fillRect(0, 45, 256, 3);
  g.font = '30px PressStart, monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 128, 26);
  return nearest(Texture.from(c));
}

function checkerTexture(): Texture {
  const c = canvas(16, 4);
  const g = c.getContext('2d')!;
  for (let x = 0; x < 16; x++)
    for (let y = 0; y < 4; y++) {
      g.fillStyle = (x + y) % 2 ? '#111' : '#f4f4f4';
      g.fillRect(x, y, 1, 1);
    }
  return nearest(Texture.from(c));
}

// ------------------------------------------------------------------ the banks

/** Height of the land at a course point (the river bed below the water). */
export function landHeight(c: Course, x: number, y: number): number {
  const d = Math.abs(x - centreX(c, y)) - riverHalf(c);
  if (d < 0) return -0.8;
  const bank = Math.min(1, d / 1.6) * 0.45;
  const far = Math.max(0, d - 6);
  const hills =
    far > 0
      ? (Math.sin(x * 0.09 + c.seed) * 0.5 + 0.5) *
        (Math.sin(y * 0.05 + x * 0.02) * 0.5 + 0.6) *
        Math.min(1, far / 25) *
        7
      : 0;
  return bank + hills + Math.min(far, 40) * 0.04;
}

/** The ground texture: sand at the water, grass with patches, shaded by the slope. */
function groundTexture(
  c: Course,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
): HTMLCanvasElement {
  const W = 160,
    H = Math.min(1024, Math.round((y1 - y0) / 1.2));
  const cv = canvas(W, H);
  const g = cv.getContext('2d')!;
  const img = g.createImageData(W, H);
  const r = rng(c.seed + 3);
  const noise = new Float32Array(W * H).map(() => r());
  for (let j = 0; j < H; j++) {
    const y = y0 + ((j + 0.5) / H) * (y1 - y0);
    const cx = centreX(c, y);
    for (let i = 0; i < W; i++) {
      const x = x0 + ((i + 0.5) / W) * (x1 - x0);
      const d = Math.abs(x - cx) - riverHalf(c);
      const n = noise[j * W + i];
      let col: RGB;
      if (d < 0.3) col = rgbOf(0x7a6a4a);
      else if (d < 1.4) col = n < 0.2 ? rgbOf(0xcdb98a) : rgbOf(0xd9c79a);
      else if (d < 2.2) col = rgbOf(0x8fb850);
      else col = n < 0.12 ? rgbOf(0x5e9a3c) : n < 0.2 ? rgbOf(0x80b84c) : rgbOf(0x6cab44);
      // light from the left and from the front: slopes get lighter or darker
      const s = 0.8;
      const gx = landHeight(c, x + s, y) - landHeight(c, x - s, y);
      const gy = landHeight(c, x, y + s) - landHeight(c, x, y - s);
      const k = Math.max(0.65, Math.min(1.2, 1 - gx * 0.35 + gy * 0.15));
      const p = (j * W + i) * 4;
      img.data[p] = Math.min(255, col[0] * k * 255);
      img.data[p + 1] = Math.min(255, col[1] * k * 255);
      img.data[p + 2] = Math.min(255, col[2] * k * 255);
      img.data[p + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return cv;
}

// ------------------------------------------------------------------ props

function firGeo(v: number): Geometry3D {
  const g = new Geo();
  const c = C.needles[v % 3];
  g.cone(0, -0.3, 0, 0.22, 0.16, 1.4, 5, C.trunk);
  g.cone(0, 0.9, 0, 1.6, 0, 3.4, 7, shade(c, 0.85), v, true);
  g.cone(0, 2.8, 0, 1.2, 0, 3.0, 7, c, v + 0.4, true);
  g.cone(0, 4.6, 0, 0.8, 0, 2.8, 6, shade(c, 1.12), v + 0.8, true);
  return g.build();
}

/** A round deciduous tree: a trunk and a crown of stacked, shaded cones. */
function leafTreeGeo(v: number): Geometry3D {
  const g = new Geo();
  const c = C.leaves[v % 3];
  g.cone(0, -0.3, 0, 0.25, 0.18, 2.4, 5, C.trunk);
  g.cone(0, 1.8, 0, 1.0, 1.9, 1.0, 8, shade(c, 0.8), v, true);
  g.cone(0, 2.8, 0, 1.9, 1.7, 1.0, 8, c, v);
  g.cone(0, 3.8, 0, 1.7, 0.9, 0.9, 8, shade(c, 1.1), v);
  g.cone(0, 4.7, 0, 0.9, 0, 0.6, 8, shade(c, 1.2), v);
  return g.build();
}

function bushGeo(v: number): Geometry3D {
  const g = new Geo();
  g.cone(0, -0.2, 0, 0.7, 0.9, 0.5, 7, shade(C.bush, 0.85), v, true);
  g.cone(0, 0.3, 0, 0.9, 0, 0.8, 7, C.bush, v);
  return g.build();
}

function reedGeo(v: number): Geometry3D {
  const g = new Geo();
  const r = rng(v + 11);
  for (let i = 0; i < 9; i++) {
    const x = (r() - 0.5) * 1.6,
      z = (r() - 0.5) * 1.6,
      h = 0.9 + r() * 0.8;
    g.cone(x, -0.3, z, 0.04, 0.01, h, 3, C.reed, i);
    if (r() < 0.5) g.cone(x, h - 0.5, z, 0.06, 0.06, 0.22, 4, C.reedTop, i);
  }
  return g.build();
}

function rockGeo(v: number): Geometry3D {
  const g = new Geo();
  g.cone(0, -0.4, 0, 1.1, 0.5, 1.1 + v * 0.3, 6, C.rock, v);
  return g.build();
}

// ------------------------------------------------------------------ the static world

function addLog(g: Geo, x0: number, x1: number, y: number, z: number, r = 0.22) {
  if (x1 - x0 < 0.05) return;
  const sides = 6;
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * Math.PI * 2,
      a1 = ((i + 1) / sides) * Math.PI * 2;
    g.poly(
      [
        [x0, y + Math.sin(a0) * r, z + Math.cos(a0) * r],
        [x0, y + Math.sin(a1) * r, z + Math.cos(a1) * r],
        [x1, y + Math.sin(a1) * r, z + Math.cos(a1) * r],
        [x1, y + Math.sin(a0) * r, z + Math.cos(a0) * r],
      ],
      shade(C.log, 0.75 + 0.3 * Math.sin(a0 + 1)),
    );
  }
  for (const [x, s] of [
    [x0, -1],
    [x1, 1],
  ] as const)
    g.poly(
      Array.from({ length: sides }, (_, i) => {
        const a = ((s > 0 ? i : -i) / sides) * Math.PI * 2;
        return [x, y + Math.sin(a) * r, z + Math.cos(a) * r];
      }),
      C.logEnd,
    );
}

/** A striped post (red / white) from the water up. */
function post(g: Geo, x: number, z: number, h: number, r = 0.12) {
  const n = Math.ceil(h / 0.4);
  for (let i = 0; i < n; i++)
    g.cone(x, -0.3 + i * 0.4, z, r, r, 0.4, 6, i % 2 ? C.white : C.red, 0.3);
}

function buoy(g: Geo, x: number, z: number, red: boolean) {
  const c = red ? C.red : C.white;
  g.cone(x, -0.1, z, 0.18, 0.24, 0.12, 6, shade(c, 0.9), 0.2);
  g.cone(x, 0.02, z, 0.24, 0, 0.22, 6, c, 0.2);
}

/** Everything static of a course. */
export class RiverWorld {
  course: Course;
  view: View3D;
  waterMat: FlatMaterial;
  waterUv = new Matrix();
  clock = 0;
  bursts: Bursts;
  boats = new Map<number, BoatViz>();

  constructor(course: Course, view: View3D) {
    this.course = course;
    this.view = view;
    const c = course;
    const root = view.root;
    const y0 = -BEFORE,
      y1 = c.length + BASIN + AFTER;
    const half = riverHalf(c);

    // the water: a strip along the river, a little wider than the banks (they cover the edge)
    {
      const pos: number[] = [],
        uv: number[] = [],
        nor: number[] = [],
        idx: number[] = [];
      const step = 2;
      const w = half + 3;
      let row = 0;
      for (let y = y0; y <= y1 + 0.01; y += step, row++) {
        const cx = centreX(c, y);
        for (const s of [-1, 1]) {
          const p = toWorld(cx + s * w, y);
          pos.push(p.x, 0, p.z);
          uv.push((cx + s * w) / 6, y / 6);
          nor.push(0, 1, 0);
        }
        if (row > 0) {
          const a = (row - 1) * 2;
          idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
      }
      const geo = new Geometry3D({
        positions: new Float32Array(pos),
        normals: new Float32Array(nor),
        uvs: new Float32Array(uv),
        indices: new Uint32Array(idx),
      });
      this.waterMat = new FlatMaterial({
        baseColorTexture: waterTexture(),
        uvTransform: this.waterUv,
        doubleSided: true,
      });
      root.addChild(new Mesh3D({ geometry: geo, material: this.waterMat }));
    }

    // the banks
    {
      const x0 = -half - LAND - 10,
        x1 = half + LAND + 10;
      const terrain = heightGrid({
        x0,
        z0: -y1,
        x1,
        z1: -y0,
        step: 2,
        height: (x, z) => landHeight(c, x, -z),
        uv: (x, z) => [(x - x0) / (x1 - x0), (-z - y0) / (y1 - y0)],
      });
      root.addChild(
        new Mesh3D({
          geometry: terrain,
          material: new FlatMaterial({
            baseColorTexture: nearest(Texture.from(groundTexture(c, x0, x1, y0, y1))),
          }),
        }),
      );
    }

    const lowPoly = new PhongMaterial({
      baseColor: 0xffffff,
      vertexColors: true,
      flatShading: true,
      shininess: 4,
      specularStrength: 0.05,
    });

    // trees, bushes, reeds and rocks along the banks
    const shapes = [
      firGeo(0),
      firGeo(1),
      firGeo(2),
      leafTreeGeo(0),
      leafTreeGeo(1),
      leafTreeGeo(2),
      bushGeo(0),
      bushGeo(1),
      reedGeo(0),
      reedGeo(1),
      rockGeo(0),
      rockGeo(1),
    ];
    const items = c.props.map(([y, s, d, kind, v]) => {
      let shape: number;
      let dist = d;
      if (kind <= 2) shape = v;
      else if (kind <= 5) shape = 3 + v;
      else if (kind === 6) shape = 6 + (v % 2);
      else if (kind <= 8) {
        // reeds stand at the water
        shape = 8 + (v % 2);
        dist = 0.2 + (d % 1.4);
      } else shape = 10 + (v % 2);
      // nothing in front of the start pontoon or the finish arch
      if (dist < 4 && (Math.abs(y) < 4 || Math.abs(y - c.length) < 5)) dist += 5;
      const x = centreX(c, y) + s * (half + dist);
      const p = toWorld(x, y);
      return {
        x: p.x,
        y: landHeight(c, x, y),
        z: p.z,
        shape,
        scale: shape >= 8 ? 1 : 0.85 + ((v * 7 + d * 13) % 5) * 0.08,
        turn: (y * 1.7 + d) % 6.28,
      };
    });
    root.addChild(new Props(shapes, lowPoly, items).mesh);

    const g = new Geo();
    // mountains far away
    const r = rng(c.seed + 5);
    for (let i = 0; i < 18; i++) {
      const side = i % 2 ? 1 : -1;
      const y = y0 + (i / 18) * (y1 - y0 + 80);
      const x = side * (half + LAND + 25 + r() * 40);
      const p = toWorld(x, y);
      const h = 30 + r() * 40;
      g.cone(p.x, -2, p.z, h * 0.9, 0, h, 7, shade(C.mountain, 0.85 + r() * 0.2), r() * 6);
      g.cone(p.x, h * 0.62 - 2, p.z, h * 0.9 * 0.38, 0, h * 0.38, 7, C.snow, r() * 6);
    }
    for (let i = 0; i < 6; i++) {
      const x = (i - 2.5) * 45 + r() * 20;
      const p = toWorld(x, y1 + 40 + r() * 40);
      const h = 45 + r() * 35;
      g.cone(p.x, -2, p.z, h, 0, h, 7, shade(C.mountain, 0.85 + r() * 0.2), r() * 6);
      g.cone(p.x, h * 0.62 - 2, p.z, h * 0.38, 0, h * 0.38, 7, C.snow, r() * 6);
    }

    // buoys between the lanes (and along the outer lanes), from the start to the boom
    for (let k = 0; k <= c.lanes; k++) {
      let n = 0;
      for (let y = 3; y < c.length - 1; y += 3, n++) {
        const x = centreX(c, y) + (k - c.lanes / 2) * LANE_W;
        const p = toWorld(x, y);
        buoy(g, p.x, p.z, n % 2 === 0);
      }
    }

    // the start: a white line, a flag post on every lane line and a jetty on both banks
    {
      g.box(-half, 0.01, -0.06, half, 0.03, 0.06, C.white);
      for (let k = 0; k <= c.lanes; k++) {
        const x = (k - c.lanes / 2) * LANE_W;
        post(g, x, 0, 1.6, 0.07);
        g.box(x + 0.07, 1.0, -0.02, x + 0.6, 1.3, 0.02, C.yellow);
      }
      for (const s of [-1, 1]) {
        const xa = s * (half + 0.5),
          xb = s * (half - 2.5);
        for (let z = -2.5; z < 3.5; z += 1.1)
          g.box(
            Math.min(xa, xb),
            0.18,
            z,
            Math.max(xa, xb),
            0.36,
            z + 1.05,
            C.plank,
            shade(C.plank, 1.08),
          );
        for (const z of [-2.5, 3.4])
          for (const x of [xa, xb]) g.box(x - 0.1, -0.5, z - 0.1, x + 0.1, 0.5, z + 0.1, C.wood);
      }
    }

    // the finish: the log boom with one gate per lane, posts, a checkered banner over each gate
    {
      const yb = c.length;
      const zb = -yb;
      const cx = centreX(c, yb);
      const edges: [number, number][] = [];
      for (let k = 0; k < c.lanes; k++) {
        const gx = gateX(c, k);
        edges.push([gx - GATE_W / 2, gx + GATE_W / 2]);
      }
      let x = cx - half - 1.5;
      for (const [a, b] of edges) {
        addLog(g, x, a - 0.15, 0.05, zb);
        post(g, a - 0.15, zb, 2.6);
        post(g, b + 0.15, zb, 2.6);
        x = b + 0.15;
      }
      addLog(g, x, cx + half + 1.5, 0.05, zb);
      // separators of the lanes in the basin? no: the basin is open water
      // the finish arch over the whole river
      const ax0 = cx - half - 1.2,
        ax1 = cx + half + 1.2;
      g.box(ax0 - 0.3, 0, zb - 0.3, ax0 + 0.3, 6.5, zb + 0.3, C.wood);
      g.box(ax1 - 0.3, 0, zb - 0.3, ax1 + 0.3, 6.5, zb + 0.3, C.wood);
      g.box(ax0 - 0.4, 6.5, zb - 0.35, ax1 + 0.4, 6.9, zb + 0.35, shade(C.wood, 0.9));
    }
    root.addChild(new Mesh3D({ geometry: g.build(), material: lowPoly }));

    // banners: START over the pontoon, ZIEL on the arch, a checkered flag over every gate
    const banner = (tex: Texture, x: number, y: number, z: number, w: number, hgt: number) => {
      const m = new Mesh3D({
        geometry: new PlaneGeometry({ width: w, height: hgt, flipV: true }),
        material: new FlatMaterial({ baseColorTexture: tex, doubleSided: true }),
      });
      // PlaneGeometry stands upright (xy), facing the boats coming down the river
      m.position.set(x, y, z);
      root.addChild(m);
      return m;
    };
    const zb = -c.length;
    const cxb = centreX(c, c.length);
    banner(
      bannerTexture('ZIEL', '#1a1033', '#ffd23f'),
      cxb,
      6.0,
      zb + 0.4,
      Math.min(16, half * 2),
      1.4,
    );
    const check = checkerTexture();
    for (let k = 0; k < c.lanes; k++) banner(check, gateX(c, k), 2.3, zb + 0.15, GATE_W + 0.3, 0.6);

    this.bursts = new Bursts(root);
  }

  addBoat(
    info: BoatInfo,
    avatars: Map<string, { front: HTMLCanvasElement; back: HTMLCanvasElement }>,
  ) {
    const b = new BoatViz(info, avatars, this.view);
    this.boats.set(info.team, b);
    return b;
  }

  splash(x: number, y: number, z: number, big = false) {
    // Bursts start at 0.3 m and grow by `size`: a small white splash, a big one at the boom
    this.bursts.add(x, y, z, big ? 1.0 : 0.05, big ? 0.55 : 0.22, [0xffffff, 0xe8f6ff]);
  }

  update(dt: number) {
    this.clock += dt;
    // the water flows downstream (towards −z) and wobbles a little sideways
    this.waterUv.identity();
    this.waterUv.translate(Math.sin(this.clock * 0.4) * 0.04, this.clock * 0.12);
    this.waterMat.uvTransform = this.waterUv;
    this.bursts.update(dt);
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

/** The upper part of an avatar canvas (the figure sits in the boat). */
function cutInto(src: HTMLCanvasElement, out: HTMLCanvasElement, part = 0.62) {
  const h = Math.max(1, Math.round(src.height * part));
  if (out.width !== src.width || out.height !== h) {
    out.width = src.width;
    out.height = h;
  }
  const g = out.getContext('2d')!;
  g.clearRect(0, 0, out.width, out.height);
  g.drawImage(src, 0, 0, src.width, h, 0, 0, src.width, h);
}

interface Seat {
  pid: string;
  fwd: number;
  side: number;
  fig: Billboard;
  src: { front: HTMLCanvasElement; back: HTMLCanvasElement };
  cut: { front: HTMLCanvasElement; back: HTMLCanvasElement };
  paddle: Container3D;
  lean: number;
  want: number;
  /** 0 … 1 through a stroke (1: resting) */
  sweep: number;
  sweepSide: number;
}

export interface BoatPose {
  x: number;
  y: number;
  h: number;
  v: number;
}

export class BoatViz {
  info: BoatInfo;
  node = new Container3D();
  seats: Seat[] = [];
  wake: Mesh3D;
  wakeMat: FlatMaterial;
  pose: BoatPose = { x: 0, y: 0, h: 0, v: 0 };
  view: View3D;

  constructor(
    info: BoatInfo,
    avatars: Map<string, { front: HTMLCanvasElement; back: HTMLCanvasElement }>,
    view: View3D,
  ) {
    this.info = info;
    this.view = view;
    const crew = Math.max(1, info.crew.length);
    const color = parseInt(info.color.slice(1), 16);
    const hullMat = new PhongMaterial({
      baseColor: 0xffffff,
      vertexColors: true,
      flatShading: true,
      shininess: 20,
      specularStrength: 0.2,
      doubleSided: true,
    });
    this.node.addChild(new Mesh3D({ geometry: hullGeo(crew, color), material: hullMat }));

    // the wake: a pale V behind the boat that grows with the speed
    const wg = new Geo();
    const L = boatLen(crew);
    wg.poly(
      [
        [0, 0.02, L / 2 - 0.4],
        [-1.6, 0.02, L / 2 + 4.5],
        [-1.1, 0.02, L / 2 + 4.5],
      ],
      C.white,
    );
    wg.poly(
      [
        [0, 0.02, L / 2 - 0.4],
        [1.1, 0.02, L / 2 + 4.5],
        [1.6, 0.02, L / 2 + 4.5],
      ],
      C.white,
    );
    this.wakeMat = new FlatMaterial({
      baseColor: 0xffffff,
      vertexColors: true,
      alphaMode: 'blend',
      alpha: 0.4,
      doubleSided: true,
    });
    this.wake = new Mesh3D({ geometry: wg.build(), material: this.wakeMat });
    this.node.addChild(this.wake);
    view.root.addChild(this.node);

    const pgeo = paddleGeo(color);
    const pmat = new PhongMaterial({
      baseColor: 0xffffff,
      vertexColors: true,
      flatShading: true,
      doubleSided: true,
    });
    const places = seats(crew);
    info.crew.forEach((pid, i) => {
      const src = avatars.get(pid);
      if (!src) return;
      const [fwd, side] = places[i] ?? [0, 0];
      const cut = { front: canvas(1, 1), back: canvas(1, 1) };
      cutInto(src.front, cut.front);
      cutInto(src.back, cut.back);
      const fig = new Billboard(cut.front, cut.back, SIT_H);
      view.root.addChild(fig.node);
      const paddle = new Container3D();
      paddle.addChild(new Mesh3D({ geometry: pgeo, material: pmat }));
      paddle.position.set(side, 0.62, -fwd);
      this.node.addChild(paddle);
      this.seats.push({
        pid,
        fwd,
        side,
        fig,
        src,
        cut,
        paddle,
        lean: (i % 2 ? 1 : -1) * 0.6,
        want: (i % 2 ? 1 : -1) * 0.6,
        sweep: 1,
        sweepSide: 1,
      });
    });
  }

  /** The avatars are painted late: cut them again and update the textures. */
  refresh() {
    for (const s of this.seats) {
      cutInto(s.src.front, s.cut.front);
      cutInto(s.src.back, s.cut.back);
      s.fig.refresh();
    }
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
    s.sweepSide = side;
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

  set(p: BoatPose, eye: { x: number; z: number }, dt: number, clock: number) {
    this.pose = p;
    const w = toWorld(p.x, p.y);
    // a gentle bob on the water
    const bob = Math.sin(clock * 2.1 + this.info.team) * 0.03;
    this.node.position.set(w.x, bob, w.z);
    this.node.rotation.y = -p.h;
    this.node.rotation.z = Math.sin(clock * 1.7 + this.info.team * 2) * 0.025;
    this.wake.scale.set(1, 1, Math.max(0.05, Math.min(1.4, Math.abs(p.v) / 3.5)));
    this.wakeMat.alpha = Math.max(0, Math.min(0.45, Math.abs(p.v) / 6));
    const yawDeg = (Math.atan2(-Math.cos(p.h), Math.sin(p.h)) * 180) / Math.PI;
    const f = { x: Math.sin(p.h), y: Math.cos(p.h) };
    const right = { x: Math.cos(p.h), y: -Math.sin(p.h) };
    for (const s of this.seats) {
      // the paddle follows the phone, and sweeps back on a stroke
      s.lean += (s.want - s.lean) * Math.min(1, dt * 12);
      if (s.sweep < 1) s.sweep = Math.min(1, s.sweep + dt / 0.38);
      const roll = Math.max(-1.3, Math.min(1.3, s.lean)) * 0.75;
      const pitch = s.sweep < 1 ? 0.7 - s.sweep * 1.4 : 0.15;
      s.paddle.rotation.z = roll;
      s.paddle.rotation.x = pitch;
      const cx = p.x + f.x * s.fwd + right.x * s.side;
      const cy = p.y + f.y * s.fwd + right.y * s.side;
      const sw = toWorld(cx, cy);
      s.fig.set({
        x: sw.x,
        y: bob + 0.12,
        z: sw.z,
        yaw: yawDeg,
        eye,
      });
    }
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

  update(view: View3D, p: BoatPose, crew: number, dt: number) {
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
    const ahead = toWorld(p.x + f.x * 14, p.y + f.y * 14);
    cam.lookAt({ x: ahead.x, y: 0.2, z: ahead.z });
    return { x: this.pos.x, z: this.pos.z };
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
    background: HAZE,
    sky: 0xfff6e8,
    groundLight: 0x5a7a4a,
    fog: { color: HAZE, near: 70, far: 210 },
    sun: {
      color: 0xfff0d0,
      intensity: 1.25,
      from: { x: -60, y: 90, z: 40 },
      to: { x: 0, y: 0, z: -60 },
    },
    fov: 52,
    near: 0.3,
    far: 260,
  };
}

/** The course of a race (seed and length from the view, one lane per boat). */
export const courseOf = (seed: number, length: number, boats: number) =>
  buildCourse(seed, length, boats);

export { riverHeading, laneX };
