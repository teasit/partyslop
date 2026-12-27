/**
 * Vollgas – the karts: a low-poly body (nose, side pods, seat, engine, exhausts, rear wing) in the
 * driver's colour (in a team race: the team's, with the driver's on nose, seat and wing) and round
 * wheels that roll and steer; the bazooka that unfolds for a rocket, and the item crate. +z forward, +y up, +x left;
 * ~2 m long.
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
import { crate } from '/shared/models/packs/basics.js';
import { C } from '/shared/models/palette.js';
import { addMesh, buildModel } from '/shared/models/model.js';
import { Sculpt } from '/shared/models/sculpt.js';
import { faceted, type LowPolyMaterial } from './lowpoly.js';
import { bazookaAt } from '/shared/games/kart/bazooka.js';

const DARK = rgbOf(0x241a33);
const WHITE = rgbOf(0xf4f0ff);
const STEEL = rgbOf(0xa9a3c4);
/** a brake light that is off */
const LAMP_OFF = rgbOf(0x8a1428);

/** the wheels: x, z, radius, half width */
const WHEELS = [
  { x: 0.62, z: 0.66, r: 0.23, w: 0.12 },
  { x: -0.62, z: 0.66, r: 0.23, w: 0.12 },
  { x: 0.64, z: -0.6, r: 0.29, w: 0.17 },
  { x: -0.64, z: -0.6, r: 0.29, w: 0.17 },
];
/** the front axle: a kart that spins its rear wheels on the spot sways around it */
export const FRONT_AXLE = WHEELS[0].z;
/** wheels that spin on the spot turn at most this far in a frame (rad): more would look like less */
const SPIN_STEP = 0.65;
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

/** `accent`: the nose stripe, the seat's rim and the wing's ends (white without a team) */
function bodyGeometry(color: number, accent?: number): Geometry3D {
  const g = new Geo();
  const c = rgbOf(color);
  const own = accent === undefined ? null : rgbOf(accent);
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
    own ?? WHITE,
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
  g.box(-0.25, 0.71, -0.55, 0.25, 0.76, -0.45, own ?? c);
  // engine and exhausts
  g.box(-0.3, 0.24, -0.92, 0.3, 0.46, -0.58, STEEL, shade(STEEL, 1.15));
  for (const y of [0.29, 0.35, 0.41]) g.box(-0.31, y, -0.93, 0.31, y + 0.025, -0.57, DARK);
  for (const p of PIPES) pipe(g, p.x, p.y, p.z, -0.62, 0.075, WHITE);
  // rear bumper with the lights
  g.box(-0.5, 0.16, -1.0, 0.5, 0.26, -0.92, c2, c);
  for (const s of [1, -1])
    g.box(s * 0.405 - 0.085, LAMP.y0, LAMP.z, s * 0.405 + 0.085, LAMP.y1, -0.99, LAMP_OFF);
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
  g.box(-BAR.x, BAR.y0, BAR.z, BAR.x, BAR.y1, -1.03, LAMP_OFF);
  for (const s of [1, -1])
    g.box(s * 0.62 - 0.02, 0.54, -1.06, s * 0.62 + 0.02, 0.76, -0.76, own ?? WHITE);
  return faceted([{ mesh: g }])[0];
}

/**
 * What the fast class has on top: a splitter at the nose, an air scoop over it, wide side skirts, fins
 * at the wing and two more pipes – low enough that the driver stays in sight.
 */
function sportGeometry(color: number, accent?: number): Geometry3D {
  const g = new Geo();
  const c = rgbOf(color);
  const own = accent === undefined ? WHITE : rgbOf(accent);
  const c2 = shade(c, 0.6);
  // the splitter with its end plates
  g.box(-0.74, 0.07, 1.02, 0.74, 0.11, 1.42, DARK, shade(STEEL, 0.8));
  for (const s of [1, -1]) {
    hull(
      g,
      s * 0.72,
      [
        [1.42, 0.07, 0.03],
        [1.36, 0.36, 0.03],
        [1.04, 0.3, 0.03],
        [1.02, 0.07, 0.03],
      ],
      own,
    );
    // the skirts, higher towards the back, with a stripe
    hull(
      g,
      s * 0.7,
      [
        [0.42, 0.08, 0.07],
        [0.36, 0.2, 0.07],
        [-0.34, 0.36, 0.07],
        [-0.4, 0.08, 0.07],
      ],
      c2,
    );
    g.box(s * 0.775 - 0.006, 0.13, -0.32, s * 0.775 + 0.006, 0.18, 0.3, own);
    // the fins
    hull(
      g,
      s * 0.66,
      [
        [-0.66, 0.52, 0.025],
        [-0.98, 1.0, 0.025],
        [-1.16, 1.0, 0.025],
        [-1.08, 0.52, 0.025],
      ],
      c,
    );
    g.box(s * 0.66 - 0.03, 0.96, -1.17, s * 0.66 + 0.03, 1.02, -0.95, own);
    pipe(g, s * 0.2, 0.52, -1.02, -0.6, 0.055, STEEL);
  }
  // the scoop in front of the wheel
  hull(
    g,
    0,
    [
      [0.78, 0.44, 0.13],
      [0.72, 0.56, 0.13],
      [0.42, 0.62, 0.15],
      [0.36, 0.5, 0.15],
    ],
    c2,
  );
  g.box(-0.1, 0.45, 0.745, 0.1, 0.54, 0.785, DARK);
  return faceted([{ mesh: g }])[0];
}

/** the lamps on the bumper (x ±, from – to) and the bar on the wing: they light up in a braking kart */
const LAMP = { x0: 0.32, x1: 0.49, y0: 0.175, y1: 0.255, z: -1.02 };
const BAR = { x: 0.17, y0: 0.672, y1: 0.715, z: -1.05 };

/** The brake lights, on: the lamps and the bar shine, each with a halo (vertex alpha: 1 → 0). */
export function brakeGeometry(): { lamps: Geometry3D; halo: Geometry3D } {
  const lamps = new Geo();
  const halo = new Geo();
  const HOT = rgbOf(0xffc0a8);
  const RED = rgbOf(0xff1830);
  const lamp = (x0: number, x1: number, y0: number, y1: number, z: number) => {
    lamps.box(x0, y0, z - 0.012, x1, y1, z + 0.03, RED, RED);
    // the filament
    const [ex, ey] = [(x1 - x0) * 0.2, (y1 - y0) * 0.28];
    lamps.box(x0 + ex, y0 + ey, z - 0.02, x1 - ex, y1 - ey, z, HOT, HOT);
  };
  const glow = (x: number, y: number, z: number, rx: number, ry: number) => {
    const N = 16;
    const n = [0, 0, -1];
    const mid = halo.vert(x, y, z, n, RED);
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2;
      const v = halo.vert(x + Math.cos(a) * rx, y + Math.sin(a) * ry, z, n, RED);
      halo.col[v * 4 + 3] = 0;
      if (i) halo.idx.push(mid, v, v - 1);
    }
  };
  for (const s of [1, -1]) {
    const [a, b] = [s * LAMP.x0, s * LAMP.x1];
    lamp(Math.min(a, b), Math.max(a, b), LAMP.y0, LAMP.y1, LAMP.z);
    glow((a + b) / 2, (LAMP.y0 + LAMP.y1) / 2, LAMP.z - 0.07, 0.42, 0.34);
  }
  lamp(-BAR.x, BAR.x, BAR.y0, BAR.y1, BAR.z);
  glow(0, (BAR.y0 + BAR.y1) / 2, BAR.z - 0.05, 0.42, 0.2);
  return { lamps: lamps.build(), halo: halo.build() };
}

/** The rocket, nose at +z: the one in the bazooka and the one that flies. */
export function rocketGeometry(): Geometry3D {
  const g = new Geo();
  const N = 8;
  const RED = rgbOf(0xff4057);
  const at = (i: number, r: number, z: number) => {
    const a = (i / N) * Math.PI * 2;
    return [Math.cos(a) * r, Math.sin(a) * r, z];
  };
  // tail, body with a stripe, nose
  const rings: [number, number, RGB][] = [
    [0.1, -0.5, DARK],
    [0.15, -0.42, WHITE],
    [0.15, 0.05, RED],
    [0.15, 0.18, WHITE],
    [0.15, 0.28, RED],
    [0.09, 0.5, RED],
    [0, 0.62, RED],
  ];
  for (let k = 0; k + 1 < rings.length; k++)
    for (let i = 0; i < N; i++) {
      const [r0, z0, c] = rings[k],
        [r1, z1] = rings[k + 1];
      g.poly(
        [at(i, r0, z0), at(i + 1, r0, z0), at(i + 1, r1, z1), at(i, r1, z1)],
        shade(c, 0.85 + 0.25 * Math.sin((i / N) * Math.PI * 2)),
      );
    }
  // four fins
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const f = (r: number, z: number) => [Math.cos(a) * r, Math.sin(a) * r, z];
    g.poly([f(0.12, -0.14), f(0.34, -0.42), f(0.34, -0.56), f(0.12, -0.46)], RED);
  }
  return faceted([{ mesh: g }])[0];
}

/** The bazooka on its arm; the pivot is the foot of the arm, the muzzle at MUZZLE. */
const MUZZLE = { y: 0.52, z: 0.72 };
export function bazookaGeometry(): Geometry3D {
  const g = new Geo();
  const OLIVE = rgbOf(0x5f7a3a);
  const N = 10;
  const ring = (r0: number, z0: number, r1: number, z1: number, c: RGB) => {
    const at = (i: number, r: number, z: number) => {
      const a = (i / N) * Math.PI * 2;
      return [Math.cos(a) * r, MUZZLE.y + Math.sin(a) * r, z];
    };
    for (let i = 0; i < N; i++)
      g.poly(
        [at(i, r0, z0), at(i + 1, r0, z0), at(i + 1, r1, z1), at(i, r1, z1)],
        shade(c, 0.82 + 0.3 * Math.sin(((i + 0.5) / N) * Math.PI * 2)),
      );
  };
  // the tube: a wide back end, two bands, a wide muzzle, dark inside
  ring(0.27, -0.72, 0.19, -0.5, DARK);
  ring(0.19, -0.5, 0.19, -0.3, OLIVE);
  ring(0.2, -0.3, 0.2, -0.22, rgbOf(0xffd23f));
  ring(0.19, -0.22, 0.19, 0.4, OLIVE);
  ring(0.2, 0.4, 0.2, 0.48, rgbOf(0xffd23f));
  ring(0.19, 0.48, 0.23, MUZZLE.z, OLIVE);
  ring(0.17, 0.55, 0.17, -0.5, rgbOf(0x1a1420));
  // the arm, a grip, the sight
  g.box(-0.05, 0, -0.06, 0.05, MUZZLE.y - 0.15, 0.06, STEEL);
  g.box(-0.04, 0.2, 0.16, 0.04, MUZZLE.y - 0.15, 0.26, DARK);
  g.box(-0.02, MUZZLE.y + 0.18, 0.05, 0.02, MUZZLE.y + 0.3, 0.13, DARK);
  return faceted([{ mesh: g }])[0];
}

/** The item box: a wooden supply crate with a stencilled question mark, around its middle. */
export function crateGeometry(): Geometry3D {
  const SIZE = 1.2;
  const mark = ['.###.', '##.##', '...##', '..##.', '..##.', '.....', '..##.'];
  const s = new Sculpt({ ground: false });
  s.scaled(SIZE, () => {
    s.ring(4, 0.472, () =>
      s.at(0, 0.2, 0, () => s.pixels(mark, 0.088, { '#': C.bone }, { d: 0.012 })),
    );
    s.put({ y: 0.985, z: 0.3, tilt: -Math.PI / 2 }, () =>
      s.pixels(mark, 0.088, { '#': C.bone }, { d: 0.012 }),
    );
  });
  const wood = new Geo();
  addMesh(wood, buildModel(crate, { variant: 3 }).solid, { y: -SIZE / 2, scale: SIZE });
  // (this light washes brown out: deeper colours, so that it looks like wood)
  wood.col = wood.col.map((v, i) => (i % 4 === 3 ? v : v ** 1.6));
  const paint = new Geo();
  addMesh(paint, s, { y: -SIZE / 2 });
  // the mark takes no light: it is seen from afar, at night too
  return faceted([{ mesh: wood }, { mesh: paint, glow: true }])[0];
}

/** The oil barrel: blue with two bands, like its icon. Lies along x, the open end at +x. */
export function barrelGeometry(): Geometry3D {
  const g = new Geo();
  const N = 10;
  const BLUE = rgbOf(0x4a8cff);
  const at = (i: number, r: number, x: number) => {
    const a = (i / N) * Math.PI * 2;
    return [x, Math.cos(a) * r, Math.sin(a) * r];
  };
  const band = (x0: number, x1: number, r: number, c: RGB) => {
    for (let i = 0; i < N; i++)
      g.poly(
        [at(i, r, x0), at(i + 1, r, x0), at(i + 1, r, x1), at(i, r, x1)],
        shade(c, 0.8 + 0.3 * Math.cos((i / N) * Math.PI * 2)),
      );
  };
  band(-0.42, 0.42, 0.3, BLUE);
  for (const x of [-0.42, -0.14, 0.14, 0.36]) band(x, x + 0.06, 0.325, rgbOf(0xc9bfe8));
  const cap = (x: number, r: number, c: RGB) =>
    g.poly(
      Array.from({ length: N }, (_, i) => at(i, r, x)),
      c,
    );
  cap(-0.42, 0.3, shade(BLUE, 0.7));
  cap(0.42, 0.3, shade(BLUE, 0.7));
  cap(0.425, 0.17, rgbOf(0x140c1c));
  return faceted([{ mesh: g }])[0];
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
  return faceted([{ mesh: g }])[0];
}

/** One kart: the body (leans on its own) and the wheels. */
export class KartModel {
  node = new Container3D();
  /** the body and what is bolted to it */
  body = new Container3D();
  private wheels: { pivot: Container3D; mesh: Mesh3D; at: (typeof WHEELS)[number] }[] = [];
  /** how far they are folded in, 0 … 1 */
  private folded = 0;
  private roll = 0;
  /** how far the rear wheels have turned on the spot (rad) */
  private spun = 0;
  private lean = 0;
  private pitch = 0;
  private turn = 0;
  private arm = new Container3D();
  private loaded: Mesh3D;
  private flash: Mesh3D;
  private brakes: Mesh3D[];
  /** what only the fast class has */
  private extra: Mesh3D;

  /** `color`: the body, `accent`: see bodyGeometry; `g`: the shapes all karts of a scene share */
  constructor(
    { color, accent }: { color: number; accent?: number },
    material: LowPolyMaterial,
    g: {
      wheel: Geometry3D;
      bazooka: Geometry3D;
      rocket: Geometry3D;
      flash: Geometry3D;
      /** the brake lights: what shines, each with its material */
      brakes: { geometry: Geometry3D; material: FlatMaterial }[];
    },
  ) {
    const { wheel } = g;
    this.body.addChild(new Mesh3D({ geometry: bodyGeometry(color, accent), material }));
    this.extra = new Mesh3D({ geometry: sportGeometry(color, accent), material });
    this.extra.visible = false;
    this.body.addChild(this.extra);
    this.brakes = g.brakes.map((b) => new Mesh3D(b));
    for (const m of this.brakes) m.visible = false;
    this.body.addChild(...this.brakes);
    // the bazooka lies folded behind the seat, over the engine
    this.arm.position.set(-0.42, 0.42, -0.35);
    this.loaded = new Mesh3D({ geometry: g.rocket, material });
    this.loaded.position.set(0, MUZZLE.y, MUZZLE.z - 0.42);
    this.flash = new Mesh3D({
      geometry: g.flash,
      material: new FlatMaterial({ baseColor: 0xfff3a0, fog: false }),
    });
    this.flash.position.set(0, MUZZLE.y, MUZZLE.z + 0.1);
    this.arm.addChild(new Mesh3D({ geometry: g.bazooka, material }), this.loaded, this.flash);
    this.arm.visible = false;
    this.body.addChild(this.arm);
    this.node.addChild(this.body);
    for (const w of WHEELS) {
      const pivot = new Container3D();
      pivot.position.set(w.x, w.r, w.z);
      const mesh = new Mesh3D({ geometry: wheel, material });
      mesh.scale.set(w.w, w.r, w.r);
      pivot.addChild(mesh);
      this.node.addChild(pivot);
      this.wheels.push({ pivot, mesh, at: w });
    }
  }

  /** The bazooka `t` seconds after the button (see bazookaAt); returns true while it is out. */
  bazooka(t: number): boolean {
    const b = bazookaAt(t);
    const out = b.up > 0.01;
    this.arm.visible = out;
    if (!out) return false;
    // folded it points down behind the kart; it swings up and grows out of nowhere
    this.arm.rotation.x = -(1 - b.up) * 2.1 - b.kick * 0.25;
    this.arm.position.z = -0.35 - b.kick * 0.28;
    this.arm.scale.set(0.35 + 0.65 * Math.min(1, b.up * 1.3));
    this.loaded.visible = b.loaded;
    this.flash.visible = b.flash > 0;
    if (b.flash) this.flash.scale.set(2 + b.flash * 4);
    return true;
  }

  /** The fast class wears its spoilers. */
  sport(on: boolean) {
    this.extra.visible = on;
  }

  /** The brake lights on or off. */
  brake(on: boolean) {
    for (const m of this.brakes) m.visible = on;
  }

  /** The wheels fold in under the floor like those of a plane: 0 on the road … 1 gone. */
  gear(x: number) {
    if (x === this.folded) return;
    this.folded = x;
    for (const { pivot, at } of this.wheels) {
      // it swings up on its leg until it lies flat, and gets out of the way
      pivot.rotation.z = Math.sign(at.x) * x * (Math.PI / 2);
      pivot.position.set(at.x * (1 - 0.6 * x), at.r + 0.08 * x, at.z);
      pivot.scale.set(1 - 0.45 * x);
      pivot.visible = x < 0.98;
    }
  }

  /**
   * Every frame: `v` the speed (m/s), `steer` the angle of the front wheels (rad, + = left), `lean`
   * the body's roll (rad, + = to the right), `pitch` (rad, + = nose up), `spin` how much faster than
   * the road the rear tyres turn (m/s).
   */
  update(
    dt: number,
    m: { v: number; steer: number; lean: number; pitch: number; bump: number; spin: number },
  ) {
    const k = Math.min(1, dt * 10);
    this.turn += (m.steer - this.turn) * k;
    this.lean += (m.lean - this.lean) * k;
    this.pitch += (m.pitch - this.pitch) * k;
    this.roll += m.v * dt;
    this.spun += Math.min(SPIN_STEP, (m.spin * dt) / WHEELS[2].r);
    for (const w of this.wheels) {
      const spun = w.at.z < 0 ? this.spun : 0;
      w.mesh.rotation.x = (this.roll / w.at.r + spun) % (Math.PI * 2);
      if (w.at.z > 0) w.pivot.rotation.y = this.turn * (1 - this.folded);
    }
    this.body.rotation.z = -this.lean;
    this.body.rotation.x = -this.pitch;
    this.body.position.y = m.bump;
  }
}
