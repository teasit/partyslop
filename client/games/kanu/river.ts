/**
 * What stands still on the river of Kanu-Cup, made once per race and shown by every view of the
 * split screen: the water, the banks with everything on them, buoys, start and finish.
 *
 * - All of it but the water is cut into pieces of CHUNK metres along the course. Each is one mesh
 *   with one material (one draw call), and a view shows only the pieces in front of its camera and
 *   nearer than the haze (`near`).
 * - The sun never moves, so its light is painted into the vertex colours (`lit`): the unlit
 *   material then costs a weak graphics chip a fraction of a lit one per pixel, for the same picture.
 * - The river bed under the water is left out: nobody can see it.
 */
import { Matrix, Texture } from '/vendor/pixi.mjs';
import {
  FlatMaterial,
  Geo,
  Geometry3D,
  Mesh3D,
  PlaneGeometry,
  nearest,
  rgbOf,
  shade,
  tileTexture,
  type Container3D,
  type RGB,
} from '/js/common/3d/index.js';
import { addMesh } from '/shared/models/model.js';
import {
  BASIN,
  GATE_W,
  LANE_W,
  centreX,
  gateX,
  riverHalf,
  rng,
  type Course,
} from '/shared/games/kanu.js';

export const HAZE = 0xcfe6f2;
/** the light of the river: also for what moves (riverStage) */
export const SKY_LIGHT = 0xfff6e8;
export const GROUND_LIGHT = 0x5a7a4a;
export const SUN = {
  color: 0xfff0d0,
  intensity: 1.25,
  from: { x: -60, y: 90, z: 40 },
  to: { x: 0, y: 0, z: -60 },
};
/** from here on everything has the colour of the sky (m) */
export const FOG_FAR = 210;
/** terrain around the river (m) */
const LAND = 70;
const BEFORE = 60;
const AFTER = 60;
/** grid of the terrain (m) */
const STEP = 2;
/** a piece of the world along the course (m) */
const CHUNK = 40;
/** the land under the water: flat, never seen */
const BED = -0.8;

export const C = {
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

export const toWorld = (x: number, y: number) => ({ x, z: -y });

// ------------------------------------------------------------------ textures

/** width of the ground picture (px), without its white column */
const GROUND_W = 160;

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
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

// ------------------------------------------------------------------ light

const UP = [0, 1, 0];
const linear = (c: number, k = 1) => rgbOf(c).map((v) => v ** 2.2 * k) as RGB;

/**
 * Paints the light of sky, ground and sun into the colours of a mesh, as the kit's lit material
 * would show it (what it adds in shine is too little to see), and points it to the white column of
 * the ground picture.
 */
function lit(g: Geo): Geo {
  const sky = linear(SKY_LIGHT),
    ground = linear(GROUND_LIGHT),
    sun = linear(SUN.color, SUN.intensity / Math.PI);
  const to = [SUN.from.x - SUN.to.x, SUN.from.y - SUN.to.y, SUN.from.z - SUN.to.z];
  const far = Math.hypot(...to);
  for (let i = 0; i < g.count; i++) {
    const [nx, ny, nz] = [g.nor[i * 3], g.nor[i * 3 + 1], g.nor[i * 3 + 2]];
    const up = ny * 0.5 + 0.5;
    const s = Math.max(0, (nx * to[0] + ny * to[1] + nz * to[2]) / far);
    for (let k = 0; k < 3; k++)
      g.col[i * 4 + k] *= ground[k] + (sky[k] - ground[k]) * up + sun[k] * s;
    g.uv[i * 2] = (GROUND_W + 0.5) / (GROUND_W + 1);
    g.uv[i * 2 + 1] = 0.5;
  }
  return g;
}

// ------------------------------------------------------------------ the banks

/** Height of the land at a course point (the river bed below the water). */
export function landHeight(c: Course, x: number, y: number): number {
  const d = Math.abs(x - centreX(c, y)) - riverHalf(c);
  if (d < 0) return BED;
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
  const W = GROUND_W,
    H = Math.min(1024, Math.round((y1 - y0) / 1.2));
  const cv = canvas(W + 1, H);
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
  g.fillStyle = '#fff';
  g.fillRect(W, 0, 1, H);
  return cv;
}

/** A strip along the river, a little wider than the banks (they cover the edge). */
function waterStrip(c: Course, y0: number, y1: number): Geometry3D {
  const pos: number[] = [],
    uv: number[] = [],
    nor: number[] = [],
    idx: number[] = [];
  const w = riverHalf(c) + 3;
  let row = 0;
  for (let y = y0; y <= y1 + 0.01; y += STEP, row++) {
    const cx = centreX(c, y);
    for (const s of [-1, 1]) {
      pos.push(cx + s * w, 0, -y);
      uv.push((cx + s * w) / 6, y / 6);
      nor.push(0, 1, 0);
    }
    if (row > 0) {
      const a = (row - 1) * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  return new Geometry3D({
    positions: new Float32Array(pos),
    normals: new Float32Array(nor),
    uvs: new Float32Array(uv),
    indices: new Uint32Array(idx),
  });
}

/** The rows a … b of the terrain grid (row 0 is the end of the course), without the river bed. */
function addTerrain(g: Geo, c: Course, side: number, y0: number, y1: number, a: number, b: number) {
  const cols = Math.round((2 * side) / STEP) + 1;
  const white: RGB = [1, 1, 1];
  const heights = new Float32Array(cols * (b - a + 1));
  const verts = new Int32Array(heights.length).fill(-1);
  const xOf = (i: number) => -side + i * STEP;
  const yOf = (j: number) => y1 - (a + j) * STEP;
  for (let j = 0; j <= b - a; j++)
    for (let i = 0; i < cols; i++) heights[j * cols + i] = landHeight(c, xOf(i), yOf(j));
  const vert = (i: number, j: number) => {
    const k = j * cols + i;
    if (verts[k] < 0) {
      const x = xOf(i),
        y = yOf(j);
      const u = ((x + side) / (2 * side)) * (GROUND_W / (GROUND_W + 1));
      verts[k] = g.vert(x, heights[k], -y, UP, white, u, (y - y0) / (y1 - y0));
    }
    return verts[k];
  };
  const under = (k: number) => heights[k] <= BED;
  for (let j = 0; j < b - a; j++)
    for (let i = 0; i < cols - 1; i++) {
      const k = j * cols + i;
      if (under(k) && under(k + 1) && under(k + cols) && under(k + cols + 1)) continue;
      const p = vert(i, j),
        q = vert(i + 1, j),
        r = vert(i, j + 1),
        t = vert(i + 1, j + 1);
      g.idx.push(p, r, q, q, r, t);
    }
}

// ------------------------------------------------------------------ props

function firGeo(v: number): Geo {
  const g = new Geo();
  const c = C.needles[v % 3];
  g.cone(0, -0.3, 0, 0.22, 0.16, 1.4, 5, C.trunk);
  g.cone(0, 0.9, 0, 1.6, 0, 3.4, 7, shade(c, 0.85), v, true);
  g.cone(0, 2.8, 0, 1.2, 0, 3.0, 7, c, v + 0.4, true);
  g.cone(0, 4.6, 0, 0.8, 0, 2.8, 6, shade(c, 1.12), v + 0.8, true);
  return g;
}

/** A round deciduous tree: a trunk and a crown of stacked, shaded cones. */
function leafTreeGeo(v: number): Geo {
  const g = new Geo();
  const c = C.leaves[v % 3];
  g.cone(0, -0.3, 0, 0.25, 0.18, 2.4, 5, C.trunk);
  g.cone(0, 1.8, 0, 1.0, 1.9, 1.0, 8, shade(c, 0.8), v, true);
  g.cone(0, 2.8, 0, 1.9, 1.7, 1.0, 8, c, v);
  g.cone(0, 3.8, 0, 1.7, 0.9, 0.9, 8, shade(c, 1.1), v);
  g.cone(0, 4.7, 0, 0.9, 0, 0.6, 8, shade(c, 1.2), v);
  return g;
}

function bushGeo(v: number): Geo {
  const g = new Geo();
  g.cone(0, -0.2, 0, 0.7, 0.9, 0.5, 7, shade(C.bush, 0.85), v, true);
  g.cone(0, 0.3, 0, 0.9, 0, 0.8, 7, C.bush, v);
  return g;
}

function reedGeo(v: number): Geo {
  const g = new Geo();
  const r = rng(v + 11);
  for (let i = 0; i < 9; i++) {
    const x = (r() - 0.5) * 1.6,
      z = (r() - 0.5) * 1.6,
      h = 0.9 + r() * 0.8;
    g.cone(x, -0.3, z, 0.04, 0.01, h, 3, C.reed, i);
    if (r() < 0.5) g.cone(x, h - 0.5, z, 0.06, 0.06, 0.22, 4, C.reedTop, i);
  }
  return g;
}

function rockGeo(v: number): Geo {
  const g = new Geo();
  g.cone(0, -0.4, 0, 1.1, 0.5, 1.1 + v * 0.3, 6, C.rock, v);
  return g;
}

// ------------------------------------------------------------------ what is built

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

/** Trees, bushes, reeds and rocks along the banks. */
function addProps(c: Course, at: (y: number) => Geo) {
  const half = riverHalf(c);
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
  for (const [y, s, d, kind, v] of c.props) {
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
    addMesh(at(y), shapes[shape], {
      x: p.x,
      y: landHeight(c, x, y),
      z: p.z,
      scale: shape >= 8 ? 1 : 0.85 + ((v * 7 + d * 13) % 5) * 0.08,
      ry: (y * 1.7 + d) % 6.28,
    });
  }
}

/** Mountains far away. */
function mountainGeo(c: Course, y0: number, y1: number): Geo {
  const g = new Geo();
  const half = riverHalf(c);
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
  return g;
}

/** Buoys between the lanes (and along the outer lanes), from the start to the boom. */
function addBuoys(c: Course, at: (y: number) => Geo) {
  for (let k = 0; k <= c.lanes; k++) {
    let n = 0;
    for (let y = 3; y < c.length - 1; y += 3, n++) {
      const x = centreX(c, y) + (k - c.lanes / 2) * LANE_W;
      const p = toWorld(x, y);
      buoy(at(y), p.x, p.z, n % 2 === 0);
    }
  }
}

/** The start: a white line, a flag post on every lane line and a jetty on both banks. */
function addStart(c: Course, g: Geo) {
  const half = riverHalf(c);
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

/** The finish: the log boom with one gate per lane, posts, the arch over the whole river. */
function addFinish(c: Course, g: Geo) {
  const half = riverHalf(c);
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

// ------------------------------------------------------------------ the river

/** Everything of a course that stands still, for any number of views. */
export class River {
  course: Course;
  waterMat: FlatMaterial;
  private waterUv = new Matrix();
  private water: Geometry3D;
  /** the picture of the ground, with a white column at its right edge for what has plain colours */
  private mat: FlatMaterial;
  private chunks: { y0: number; y1: number; geometry: Geometry3D }[] = [];
  private mountains: Geometry3D;
  private banners: { geometry: Geometry3D; material: FlatMaterial; at: number[] }[] = [];
  /** half the width of the land (m) */
  private side: number;

  constructor(c: Course) {
    this.course = c;
    const half = riverHalf(c);
    const y0 = -BEFORE,
      y1 = c.length + BASIN + AFTER;
    this.side = half + LAND + 10;
    this.water = waterStrip(c, y0, y1);
    this.waterMat = new FlatMaterial({
      baseColorTexture: tileTexture('water'),
      uvTransform: this.waterUv,
      doubleSided: true,
    });
    this.mat = new FlatMaterial({
      baseColorTexture: nearest(Texture.from(groundTexture(c, -this.side, this.side, y0, y1))),
      vertexColors: true,
    });

    // the terrain's rows run from the end of the course to its start (z grows)
    const rows = Math.round((y1 - y0) / STEP);
    const per = CHUNK / STEP;
    const solid = Array.from({ length: Math.ceil(rows / per) }, () => new Geo());
    /** the piece a course point belongs to */
    const at = (y: number) =>
      solid[Math.max(0, Math.min(solid.length - 1, Math.floor((y1 - y) / CHUNK)))];
    addProps(c, at);
    addBuoys(c, at);
    addStart(c, at(0));
    addFinish(c, at(c.length));
    solid.forEach((g, i) => {
      lit(g);
      const a = i * per,
        b = Math.min(rows, a + per);
      addTerrain(g, c, this.side, y0, y1, a, b);
      this.chunks.push({ y0: y1 - b * STEP, y1: y1 - a * STEP, geometry: g.build() });
    });
    this.mountains = lit(mountainGeo(c, y0, y1)).build();

    // ZIEL on the arch, a checkered flag over every gate – upright (xy), facing the boats
    const zb = -c.length;
    const flat = (tex: Texture) => new FlatMaterial({ baseColorTexture: tex, doubleSided: true });
    const plane = (width: number, height: number) =>
      new PlaneGeometry({ width, height, flipV: true });
    this.banners.push({
      geometry: plane(Math.min(16, half * 2), 1.4),
      material: flat(bannerTexture('ZIEL', '#1a1033', '#ffd23f')),
      at: [centreX(c, c.length), 6.0, zb + 0.4],
    });
    const check = { geometry: plane(GATE_W + 0.3, 0.6), material: flat(checkerTexture()) };
    for (let k = 0; k < c.lanes; k++)
      this.banners.push({ ...check, at: [gateX(c, k), 2.3, zb + 0.15] });
  }

  /** Puts the river into a view; the result hides what its camera can't see. */
  show(root: Container3D): (eye: { x: number; z: number }, h: number) => void {
    root.addChild(new Mesh3D({ geometry: this.water, material: this.waterMat }));
    root.addChild(new Mesh3D({ geometry: this.mountains, material: this.mat }));
    for (const b of this.banners) {
      const m = new Mesh3D({ geometry: b.geometry, material: b.material });
      m.position.set(b.at[0], b.at[1], b.at[2]);
      root.addChild(m);
    }
    const pieces = this.chunks.map((c) => {
      const mesh = new Mesh3D({ geometry: c.geometry, material: this.mat });
      root.addChild(mesh);
      return { ...c, mesh };
    });
    return (eye, h) => {
      for (const p of pieces) p.mesh.visible = this.near(p, eye, h);
    };
  }

  /** Is a piece in front of a camera with this heading, and nearer than the haze? */
  private near(p: { y0: number; y1: number }, eye: { x: number; z: number }, h: number): boolean {
    // room for treetops over the edge of a piece, and for a camera that looks down a little
    const EDGE = 4;
    const s = Math.sin(h),
      c = Math.cos(h);
    const across = [s * (-this.side - eye.x), s * (this.side - eye.x)];
    const along = [c * (p.y0 - EDGE + eye.z), c * (p.y1 + EDGE + eye.z)];
    return (
      Math.max(...across) + Math.max(...along) > -EDGE &&
      Math.min(...across) + Math.min(...along) < FOG_FAR + EDGE
    );
  }

  /**
   * After the views are gone. The 3D library keeps every shape in one store for the whole page, so
   * the shapes of a race would stay in the memory until the page is closed.
   */
  destroy() {
    for (const g of [this.water, this.mountains, ...this.chunks.map((c) => c.geometry)])
      g.destroy(true);
    for (const b of this.banners) b.geometry.destroy(true);
  }

  /** The water flows downstream (towards −z) and wobbles a little sideways. */
  flow(t: number) {
    this.waterUv.identity();
    this.waterUv.translate(Math.sin(t * 0.4) * 0.04, t * 0.12);
    this.waterMat.uvTransform = this.waterUv;
  }
}
