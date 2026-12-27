/**
 * Vollgas – the afterburner, far too big for the kart: a drum that pops up behind the seat, pipes
 * that slide out of it, a nozzle that opens like a flower, two side engines that swing out, and the
 * flames. It moves by the numbers of shared/games/kart/jet.ts. +z forward, +y up, like the kart.
 */
import {
  Container3D,
  FlatMaterial,
  Geo,
  Mesh3D,
  rgbOf,
  shade,
  type Geometry3D,
  type RGB,
} from '/js/common/3d/index.js';
import { faceted, type LowPolyMaterial } from './lowpoly.js';
import type { Jet } from '/shared/games/kart/jet.js';

const DARK = rgbOf(0x241a33);
const WHITE = rgbOf(0xf4f0ff);
const STEEL = rgbOf(0xa9a3c4);
const YELLOW = rgbOf(0xffd23f);
const RED = rgbOf(0xff4057);
const COPPER = rgbOf(0xd8743a);
const GLOW = rgbOf(0xff8a3c);

/** the middle of the engine over the road, and where the drum begins (m) */
const AXIS = 1.38;
const FRONT = -0.62;
/** the pipes, slid out: where each one ends */
const PIPE_1 = 0.95;
const PIPE_2 = 1.75;
const PETALS = 12;
/** the wings: small ones in front, bigger ones at the back */
const WINGS = [
  { x: 0.3, y: 0.24, z: 0.62, size: 0.62 },
  { x: 0.36, y: 0.26, z: -0.3, size: 1.45 },
];
const THROAT = 0.44;
/** the nozzle's petals: turned in when closed, out when open (rad) */
const SHUT = -0.28;
const WIDE = 0.5;
/** where the main flame leaves the nozzle (m behind the kart's middle) */
const MOUTH = FRONT - PIPE_2 - 0.55;

type Ring = [z: number, r: number, c: RGB];

/** A body turned around z: rings from the front to the back, `n` sides, the light from above. */
function turned(g: Geo, rings: Ring[], n = 16, stripes?: { z: number; c: RGB }) {
  const at = (i: number, r: number, z: number) => {
    const a = (i / n) * Math.PI * 2;
    return [Math.cos(a) * r, Math.sin(a) * r, z];
  };
  for (let k = 0; k + 1 < rings.length; k++) {
    const [z0, r0, c] = rings[k],
      [z1, r1] = rings[k + 1];
    for (let i = 0; i < n; i++) {
      // hazard stripes: every other piece
      const col = stripes && stripes.z === z0 && i % 2 ? stripes.c : c;
      g.poly(
        [at(i, r0, z0), at(i + 1, r0, z0), at(i + 1, r1, z1), at(i, r1, z1)],
        shade(col, 0.8 + 0.32 * Math.sin(((i + 0.5) / n) * Math.PI * 2)),
      );
    }
  }
}

/** The drum: a round nose, a band of hazard stripes, ribs, two tanks on top. */
function drumGeometry() {
  const g = new Geo();
  turned(
    g,
    [
      [0.16, 0, WHITE],
      [0.12, 0.3, WHITE],
      [0, 0.52, WHITE],
      [-0.12, 0.62, YELLOW],
      [-0.34, 0.62, DARK],
      [-0.38, 0.66, STEEL],
      [-0.46, 0.66, DARK],
      [-0.5, 0.62, RED],
      [-0.86, 0.62, DARK],
      [-0.9, 0.67, STEEL],
      [-1, 0.67, DARK],
      [-1.02, 0.5, DARK],
      [-0.9, 0, DARK],
    ],
    20,
    { z: -0.12, c: DARK },
  );
  // two legs down to the kart
  for (const s of [1, -1]) {
    g.box(s * 0.34 - 0.06, -1.02, -0.3, s * 0.34 + 0.06, -0.42, -0.16, STEEL);
    g.box(s * 0.34 - 0.06, -1.02, -0.8, s * 0.34 + 0.06, -0.42, -0.66, STEEL);
  }
  for (const s of [1, -1])
    g.box(s * 0.26 - 0.1, 0.56, -0.84, s * 0.26 + 0.1, 0.76, -0.42, YELLOW, WHITE);
  return faceted([{ mesh: g }])[0];
}

/** A pipe with a collar at its end; its front at z = 0. */
function pipeGeometry(r: number, len: number, c: RGB) {
  const g = new Geo();
  turned(g, [
    [0, r, c],
    [-len * 0.35, r, STEEL],
    [-len * 0.45, r, c],
    [-len + 0.14, r, DARK],
    [-len + 0.12, r + 0.06, STEEL],
    [-len, r + 0.06, DARK],
    [-len, r - 0.08, DARK],
  ]);
  return faceted([{ mesh: g }])[0];
}

/** One petal of the nozzle, its hinge at 0: copper outside, glowing inside. */
function petalGeometry() {
  const g = new Geo();
  const w = Math.tan(Math.PI / PETALS) * 1.12;
  // length, how far it bulges out, the radius it has when open (its width there)
  const line = [
    [0, 0, THROAT],
    [0.42, 0.1, 0.72],
    [0.95, 0.1, 0.99],
    [1.4, -0.02, 1.1],
  ];
  const outer = [STEEL, COPPER, DARK];
  const inner = [rgbOf(0xffe08a), GLOW, rgbOf(0x8a3426)];
  for (let i = 0; i + 1 < line.length; i++) {
    const [l0, b0, r0] = line[i],
      [l1, b1, r1] = line[i + 1];
    for (const [lift, c] of [
      [0.03, outer[i]],
      [0, inner[i]],
    ] as const)
      g.poly(
        [
          [-w * r0, b0 + lift, -l0],
          [w * r0, b0 + lift, -l0],
          [w * r1, b1 + lift, -l1],
          [-w * r1, b1 + lift, -l1],
        ],
        c,
      );
  }
  return faceted([{ mesh: g }])[0];
}

/** A side engine: a fat little rocket with its own nozzle. */
function sideGeometry() {
  const g = new Geo();
  turned(
    g,
    [
      [0.95, 0, RED],
      [0.72, 0.17, RED],
      [0.45, 0.27, WHITE],
      [-0.1, 0.27, RED],
      [-0.28, 0.27, WHITE],
      [-0.55, 0.27, DARK],
      [-0.62, 0.17, COPPER],
      [-0.95, 0.33, DARK],
      [-0.94, 0.28, GLOW],
      [-0.62, 0.1, GLOW],
    ],
    12,
  );
  return faceted([{ mesh: g }])[0];
}

/** A wing, its root at 0, out to `side` (+x left): swept back, a red tip that points up. */
function wingGeometry(side: number) {
  const g = new Geo();
  // from the root to the tip: how far out, up, the front edge, the back edge, how thick
  const ribs = [
    [0, 0, 0.42, -0.42, 0.06],
    [0.78, 0.08, 0.06, -0.5, 0.035],
    [0.98, 0.12, -0.08, -0.54, 0.03],
    [1.08, 0.36, -0.3, -0.62, 0.015],
  ];
  const colors = [WHITE, YELLOW, RED];
  for (let i = 0; i + 1 < ribs.length; i++) {
    const [x0, y0, f0, b0, h0] = ribs[i],
      [x1, y1, f1, b1, h1] = ribs[i + 1];
    const c = colors[i];
    const p = (x: number, y: number, z: number) => [x * side, y, z];
    const face = (
      a: number,
      b: number,
      za0: number,
      za1: number,
      zb0: number,
      zb1: number,
      col: RGB,
    ) =>
      g.poly(
        [
          p(x0, y0 + a * h0, za0),
          p(x1, y1 + a * h1, za1),
          p(x1, y1 + b * h1, zb1),
          p(x0, y0 + b * h0, zb0),
        ],
        col,
      );
    face(1, 1, f0, f1, b0, b1, c);
    face(-1, -1, f0, f1, b0, b1, shade(c, 0.75));
    face(1, -1, f0, f1, f0, f1, STEEL);
    face(1, -1, b0, b1, b0, b1, DARK);
  }
  return faceted([{ mesh: g }])[0];
}

/** Cones into each other, 1 m long, the tip at the back. */
function flameGeometry(cones: [r: number, len: number, c: number][]) {
  const g = new Geo();
  const n = 12;
  for (const [r, len, c] of cones) {
    // a belly behind the nozzle, then the long tip
    const rings: [number, number][] = [
      [0, r * 0.8],
      [len * 0.14, r],
      [len * 0.45, r * 0.62],
      [len, 0],
    ];
    for (let k = 0; k + 1 < rings.length; k++)
      for (let i = 0; i < n; i++) {
        const p = (j: number, [z, q]: [number, number]) => {
          const a = (j / n) * Math.PI * 2;
          return [Math.cos(a) * q, Math.sin(a) * q, -z];
        };
        g.poly(
          [p(i, rings[k]), p(i + 1, rings[k]), p(i + 1, rings[k + 1]), p(i, rings[k + 1])],
          rgbOf(c),
        );
      }
  }
  return g.build();
}

type Shape =
  | 'drum'
  | 'pipe1'
  | 'pipe2'
  | 'petal'
  | 'side'
  | 'arm'
  | 'left'
  | 'right'
  | 'glow'
  | 'core'
  | 'fire'
  | 'halo';
/** the fire: opaque, and the two veils around it */
type Fire = 'hot' | 'fire' | 'haze';
export interface JetShapes {
  geo: Record<Shape, Geometry3D>;
  metal: LowPolyMaterial;
  mat: Record<Fire, FlatMaterial>;
}

/** The shapes and materials all afterburners of a scene share. */
export function jetShapes(metal: LowPolyMaterial): JetShapes {
  const arm = new Geo();
  arm.box(0, -0.05, -0.12, 1, 0.05, 0.12, STEEL);
  const flat = (alpha = 1) =>
    new FlatMaterial({
      baseColor: 0xffffff,
      vertexColors: true,
      doubleSided: true,
      fog: false,
      ...(alpha < 1 ? { alphaMode: 'blend', alpha } : {}),
    });
  const geo = {
    drum: drumGeometry(),
    pipe1: pipeGeometry(0.54, 1, WHITE),
    pipe2: pipeGeometry(0.46, 0.95, rgbOf(0x8a84a0)),
    petal: petalGeometry(),
    side: sideGeometry(),
    left: wingGeometry(1),
    right: wingGeometry(-1),
    arm: faceted([{ mesh: arm }])[0],
    glow: flameGeometry([[THROAT, 0.3, 0xfff3a0]]),
    // white-hot inside, orange around it, red at the edge
    core: flameGeometry([[0.55, 0.7, 0xffffff]]),
    fire: flameGeometry([[0.8, 0.86, 0xffc21c]]),
    halo: flameGeometry([[1, 1, 0xff4a10]]),
  };
  return { geo, metal, mat: { hot: flat(), fire: flat(0.38), haze: flat(0.4) } };
}

export class JetModel {
  node = new Container3D();
  /** the little wings where the wheels were (on the kart, not on the engine) */
  wings = new Container3D();
  private blades: { mesh: Mesh3D; side: number; size: number }[] = [];
  private pipe1: Mesh3D;
  private pipe2: Mesh3D;
  private bell = new Container3D();
  private petals: Mesh3D[] = [];
  private sides: { node: Container3D; arm: Mesh3D; x: number }[] = [];
  private flames: { mesh: Mesh3D; r: number; len: number }[] = [];
  private glow: Mesh3D;

  constructor({ geo: g, metal, mat: { hot, fire, haze } }: JetShapes) {
    const part = (geometry: Geometry3D, material: LowPolyMaterial | FlatMaterial = metal) =>
      new Mesh3D({ geometry, material });
    this.pipe1 = part(g.pipe1);
    this.pipe2 = part(g.pipe2);
    this.glow = part(g.glow, hot);
    for (let i = 0; i < PETALS; i++) {
      const pivot = new Container3D();
      pivot.rotation.z = (i / PETALS) * Math.PI * 2;
      const petal = part(g.petal);
      petal.position.set(0, THROAT, 0);
      pivot.addChild(petal);
      this.bell.addChild(pivot);
      this.petals.push(petal);
    }
    this.bell.addChild(this.glow);
    this.node.addChild(part(g.drum), this.pipe1, this.pipe2, this.bell);
    const flame = (to: Container3D, z: number, r: number, len: number) => {
      for (const [geo, m, k] of [
        [g.core, hot, 1],
        [g.fire, fire, 1.1],
        [g.halo, haze, 1.25],
      ] as const) {
        const mesh = part(geo, m);
        mesh.position.set(0, 0, z);
        mesh.visible = false;
        to.addChild(mesh);
        this.flames.push({ mesh, r: r * k, len: len * k });
      }
    };
    for (const x of [1, -1]) {
      const node = new Container3D();
      const arm = part(g.arm);
      node.addChild(part(g.side));
      flame(node, -0.85, 0.3, 2.4);
      this.node.addChild(arm, node);
      this.sides.push({ node, arm, x });
    }
    flame(this.node, MOUTH - FRONT, 0.95, 7.5);
    for (const [side, geo] of [
      [1, g.left],
      [-1, g.right],
    ] as const)
      for (const w of WINGS) {
        const mesh = part(geo);
        mesh.position.set(side * w.x, w.y, w.z);
        this.wings.addChild(mesh);
        this.blades.push({ mesh, side, size: w.size });
      }
    this.node.position.set(0, AXIS, FRONT);
    this.node.visible = this.wings.visible = false;
  }

  /** Every frame; `pitch`: how far the kart's nose is up (the engine stays level with the road). */
  set(j: Jet, pitch: number) {
    this.wings.visible = j.wings > 0.02;
    if (this.wings.visible)
      for (const { mesh, side, size } of this.blades) {
        // they swing out from along the side of the kart
        mesh.rotation.y = side * (1 - j.wings) * 1.35;
        mesh.scale.set(size * (0.25 + 0.75 * j.wings), size, size);
      }
    const out = j.drum > 0.01;
    this.node.visible = out;
    if (!out) return;
    // it grows out of the kart's back, much too big for it
    const k = 0.12 + 0.88 * j.drum;
    this.node.scale.set(k);
    this.node.position.y = 0.4 + (AXIS - 0.4) * j.drum;
    this.node.rotation.x = pitch + (1 - Math.min(1, j.drum)) * 0.9;
    this.pipe1.position.z = -PIPE_1 * j.pipes + 0.05;
    this.pipe2.position.z = -PIPE_2 * j.pipes + 0.85 * j.pipes;
    this.bell.position.z = -0.1 - (PIPE_2 - 0.05) * j.pipes;
    this.bell.visible = j.pipes > 0.05;
    this.bell.scale.set(0.3 + 0.7 * Math.min(1, j.pipes));
    for (const p of this.petals) p.rotation.x = SHUT + (WIDE - SHUT) * j.bell;
    for (const s of this.sides) {
      const x = 0.3 + 0.88 * j.bell;
      s.node.position.set(s.x * x, -0.42, -0.55);
      s.node.scale.set(0.3 + 0.7 * Math.min(1, j.bell));
      s.node.visible = s.arm.visible = j.bell > 0.02;
      s.arm.position.set(0, -0.36, -0.55);
      s.arm.scale.set(s.x * x, 1, 1);
    }
    this.glow.visible = j.burn > 0;
    for (const f of this.flames) {
      f.mesh.visible = j.burn > 0.02;
      if (!f.mesh.visible) continue;
      const wild = 0.88 + Math.random() * 0.24;
      const w = f.r * (0.35 + 0.65 * j.burn) * (0.94 + Math.random() * 0.12) * (1 + j.flash * 0.7);
      f.mesh.scale.set(w, w, f.len * j.burn * wild * (1 + j.flash * 0.5));
    }
  }
}
