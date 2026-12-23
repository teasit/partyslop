/**
 * Vollgas – the karts: a low-poly body (nose, side pods, seat, engine, exhausts, rear wing) in the
 * driver's colour and round wheels that roll and steer. +z forward, +y up, +x left; ~2 m long.
 */
import {
  Container3D,
  Geo,
  Mesh3D,
  rgbOf,
  shade,
  type Geometry3D,
  type PhongMaterial,
  type RGB,
} from '/js/common/3d/index.js';

const DARK = rgbOf(0x241a33);
const WHITE = rgbOf(0xf4f0ff);
const STEEL = rgbOf(0xa9a3c4);

/** the wheels: x, z, radius, half width */
const WHEELS = [
  { x: 0.62, z: 0.66, r: 0.23, w: 0.12 },
  { x: -0.62, z: 0.66, r: 0.23, w: 0.12 },
  { x: 0.64, z: -0.6, r: 0.29, w: 0.17 },
  { x: -0.64, z: -0.6, r: 0.29, w: 0.17 },
];
/** the ends of the exhaust pipes (flames, sparks) */
export const PIPES = [0.26, -0.26].map((x) => ({ x, y: 0.42, z: -1.06 }));

/**
 * A solid from its side view: a closed line of [z, y, half width] points, `cx` its middle. The
 * half width may change along it (a nose that gets narrower).
 */
function hull(g: Geo, cx: number, side: [number, number, number][], c: RGB) {
  const n = side.length;
  const cy = side.reduce((a, p) => a + p[1], 0) / n;
  side.forEach(([z0, y0, w0], i) => {
    const [z1, y1, w1] = side[(i + 1) % n];
    // the top catches the light, the belly doesn't
    const k = 0.92 + 0.5 * ((y0 + y1) / 2 - cy);
    g.poly(
      [
        [cx - w0, y0, z0],
        [cx + w0, y0, z0],
        [cx + w1, y1, z1],
        [cx - w1, y1, z1],
      ],
      shade(c, k),
    );
  });
  for (const s of [1, -1])
    g.poly(
      side.map(([z, y, w]) => [cx + s * w, y, z]),
      shade(c, 0.78),
    );
}

/** A pipe along z. */
function pipe(g: Geo, x: number, y: number, z0: number, z1: number, r: number, c: RGB) {
  const N = 8;
  const at = (i: number, z: number) => {
    const a = (i / N) * Math.PI * 2;
    return [x + Math.cos(a) * r, y + Math.sin(a) * r, z];
  };
  for (let i = 0; i < N; i++)
    g.poly(
      [at(i, z0), at(i + 1, z0), at(i + 1, z1), at(i, z1)],
      shade(c, 0.8 + 0.3 * Math.sin((i / N) * Math.PI * 2)),
    );
  g.poly(
    Array.from({ length: N }, (_, i) => at(i, z0)),
    DARK,
  );
}

function bodyGeometry(color: number): Geometry3D {
  const g = new Geo();
  const c = rgbOf(color);
  const c2 = shade(c, 0.72);
  // floor, axles
  g.box(-0.46, 0.13, -0.85, 0.46, 0.21, 0.9, DARK);
  g.box(-0.6, 0.2, 0.62, 0.6, 0.26, 0.7, STEEL);
  g.box(-0.6, 0.25, -0.64, 0.6, 0.32, -0.56, STEEL);
  // the nose with a stripe, the front bumper
  hull(
    g,
    0,
    [
      [1.16, 0.14, 0.2],
      [1.18, 0.24, 0.2],
      [0.75, 0.42, 0.28],
      [0.28, 0.52, 0.34],
      [0.28, 0.14, 0.34],
    ],
    c,
  );
  hull(
    g,
    0,
    [
      [1.185, 0.2, 0.07],
      [1.185, 0.255, 0.07],
      [0.75, 0.435, 0.09],
      [0.28, 0.535, 0.1],
      [0.28, 0.2, 0.1],
    ],
    WHITE,
  );
  g.box(-0.52, 0.12, 1.12, 0.52, 0.22, 1.24, c2, WHITE);
  // headlights
  for (const s of [1, -1])
    g.box(s * 0.2 - 0.06, 0.27, 0.98, s * 0.2 + 0.06, 0.37, 1.05, rgbOf(0xfff3a0));
  // side pods with an air intake
  for (const s of [1, -1]) {
    hull(
      g,
      s * 0.5,
      [
        [0.4, 0.14, 0.12],
        [0.36, 0.34, 0.11],
        [-0.2, 0.44, 0.12],
        [-0.34, 0.4, 0.12],
        [-0.34, 0.14, 0.12],
      ],
      c,
    );
    g.box(s * 0.5 - 0.09, 0.2, 0.36, s * 0.5 + 0.09, 0.3, 0.41, DARK);
    g.box(s * 0.625 - 0.005, 0.2, -0.28, s * 0.625 + 0.005, 0.27, 0.3, WHITE);
  }
  // the wheel in front of the driver
  hull(
    g,
    0,
    [
      [0.2, 0.68, 0.19],
      [0.24, 0.7, 0.19],
      [0.32, 0.52, 0.19],
      [0.28, 0.5, 0.19],
    ],
    DARK,
  );
  // the seat: a shell with a coloured rim
  hull(
    g,
    0,
    [
      [0.08, 0.21, 0.3],
      [0.08, 0.32, 0.3],
      [-0.34, 0.34, 0.3],
      [-0.46, 0.72, 0.24],
      [-0.54, 0.72, 0.24],
      [-0.5, 0.21, 0.3],
    ],
    DARK,
  );
  g.box(-0.25, 0.71, -0.55, 0.25, 0.76, -0.45, c);
  // engine and exhausts
  g.box(-0.3, 0.24, -0.92, 0.3, 0.46, -0.58, STEEL, shade(STEEL, 1.15));
  for (const y of [0.29, 0.35, 0.41]) g.box(-0.31, y, -0.93, 0.31, y + 0.025, -0.57, DARK);
  for (const p of PIPES) pipe(g, p.x, p.y, p.z, -0.62, 0.075, WHITE);
  // rear bumper with the lights
  g.box(-0.5, 0.16, -1.0, 0.5, 0.26, -0.92, c2, c);
  for (const s of [1, -1])
    g.box(s * 0.42 - 0.07, 0.18, -1.02, s * 0.42 + 0.07, 0.25, -0.99, rgbOf(0xff2040));
  // the rear wing (low: the driver stays in sight)
  for (const s of [1, -1]) g.box(s * 0.4 - 0.025, 0.4, -0.94, s * 0.4 + 0.025, 0.62, -0.86, DARK);
  hull(
    g,
    0,
    [
      [-0.78, 0.6, 0.62],
      [-0.78, 0.635, 0.62],
      [-1.04, 0.71, 0.62],
      [-1.04, 0.675, 0.62],
    ],
    c,
  );
  for (const s of [1, -1]) g.box(s * 0.62 - 0.02, 0.54, -1.06, s * 0.62 + 0.02, 0.76, -0.76, WHITE);
  return g.build();
}

/** A wheel around the x axis, radius 1 and half width 1 (scaled to size): tyre, rim, spokes. */
export function wheelGeometry(): Geometry3D {
  const g = new Geo();
  const N = 16;
  const tyre = rgbOf(0x2a2233),
    tread = rgbOf(0x3a3046);
  const at = (i: number, r: number, x: number) => {
    const a = (i / N) * Math.PI * 2;
    return [x, Math.cos(a) * r, Math.sin(a) * r];
  };
  const ring = (i: number, r0: number, x0: number, r1: number, x1: number, c: RGB) =>
    g.poly([at(i, r0, x0), at(i + 1, r0, x0), at(i + 1, r1, x1), at(i, r1, x1)], c);
  for (let i = 0; i < N; i++) {
    ring(i, 1, -0.8, 1, 0.8, i % 2 ? tyre : tread);
    for (const s of [1, -1]) {
      // the shoulder, the side, the rim, the disc with every other piece dark: it shows the rolling
      ring(i, 1, s * 0.8, 0.88, s, tyre);
      ring(i, 0.88, s, 0.62, s, shade(tyre, 1.25));
      ring(i, 0.62, s, 0.54, s * 0.8, WHITE);
      ring(i, 0.54, s * 0.8, 0.16, s * 0.75, i % 4 < 2 ? STEEL : shade(STEEL, 0.45));
      ring(i, 0.16, s * 0.75, 0, s * 0.95, rgbOf(0xffd23f));
    }
  }
  return g.build();
}

/** One kart: the body (leans on its own) and the wheels. */
export class KartModel {
  node = new Container3D();
  /** the body and what is bolted to it */
  body = new Container3D();
  private wheels: { pivot: Container3D; mesh: Mesh3D; r: number; front: boolean }[] = [];
  private roll = 0;
  private lean = 0;
  private pitch = 0;
  private turn = 0;

  /** `wheel`: wheelGeometry(), one for all karts of a scene */
  constructor(color: number, material: PhongMaterial, wheel: Geometry3D) {
    this.body.addChild(new Mesh3D({ geometry: bodyGeometry(color), material }));
    this.node.addChild(this.body);
    for (const w of WHEELS) {
      const pivot = new Container3D();
      pivot.position.set(w.x, w.r, w.z);
      const mesh = new Mesh3D({ geometry: wheel, material });
      mesh.scale.set(w.w, w.r, w.r);
      pivot.addChild(mesh);
      this.node.addChild(pivot);
      this.wheels.push({ pivot, mesh, r: w.r, front: w.z > 0 });
    }
  }

  /**
   * Every frame: `v` the speed (m/s), `steer` the angle of the front wheels (rad, + = left), `lean`
   * the body's roll (rad, + = to the right), `pitch` (rad, + = nose up).
   */
  update(dt: number, m: { v: number; steer: number; lean: number; pitch: number; bump: number }) {
    const k = Math.min(1, dt * 10);
    this.turn += (m.steer - this.turn) * k;
    this.lean += (m.lean - this.lean) * k;
    this.pitch += (m.pitch - this.pitch) * k;
    this.roll += m.v * dt;
    for (const w of this.wheels) {
      w.mesh.rotation.x = (this.roll / w.r) % (Math.PI * 2);
      if (w.front) w.pivot.rotation.y = this.turn;
    }
    this.body.rotation.z = -this.lean;
    this.body.rotation.x = -this.pitch;
    this.body.position.y = m.bump;
  }
}
