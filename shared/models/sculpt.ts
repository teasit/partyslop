/**
 * The modelling kit: a `Mesh` with a transform stack, handy solids and a second mesh for what
 * glows. Every model (./packs/) is a function that draws into a `Sculpt`:
 *
 *   s.block(1, 0.6, 1, C.wood, { top: C.woodLight });          // stands on the ground, centred
 *   s.at(0, 0.6, 0, () => s.ball(0.3, C.red));                 // moved
 *   s.turn(Math.PI / 4, () => s.beam([0, 0, 0], [1, 1, 0], 0.1, C.steel));
 *   s.ring(6, 0.8, () => s.cyl(0.05, 1, C.white));             // six posts in a circle
 *   s.glow(() => s.label('BAR', 0.1, C.pink));                 // shines at night
 *
 * Colours are 0xrrggbb (see ./palette.ts) or RGB. Solids stand on y = 0 of the current frame and
 * are centred in x and z, unless their comment says otherwise. Shapes are flat shaded, and corners
 * close to the ground get a little darker (contact shadow), which `ground: false` turns off.
 */
import { Mesh, rgbOf, shade, type RGB } from './mesh.ts';
import { textRows } from './font.ts';

export type V3 = [number, number, number];
export type V2 = [number, number];
export type Color = number | RGB;

const TAU = Math.PI * 2;
export const rgb = (c: Color): RGB => (typeof c === 'number' ? rgbOf(c) : c);
/** lighter (k > 1) or darker (k < 1) */
export const tone = (c: Color, k: number): RGB => shade(rgb(c), k);
export const mixColor = (a: Color, b: Color, k: number): RGB => {
  const [p, q] = [rgb(a), rgb(b)];
  return [0, 1, 2].map((i) => p[i] + (q[i] - p[i]) * k) as RGB;
};

/** a 3 × 4 matrix, row by row */
type Mat = number[];
const IDENT: Mat = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
const mul = (a: Mat, b: Mat): Mat => {
  const o = new Array<number>(12);
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 4; c++)
      o[r * 4 + c] =
        a[r * 4] * b[c] +
        a[r * 4 + 1] * b[4 + c] +
        a[r * 4 + 2] * b[8 + c] +
        (c === 3 ? a[r * 4 + 3] : 0);
  return o;
};
const apply = (m: Mat, p: number[]): V3 => [
  m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3],
  m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7],
  m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11],
];
const det = (m: Mat) =>
  m[0] * (m[5] * m[10] - m[6] * m[9]) -
  m[1] * (m[4] * m[10] - m[6] * m[8]) +
  m[2] * (m[4] * m[9] - m[5] * m[8]);

export interface Placement {
  x?: number;
  y?: number;
  z?: number;
  /** around y (rad), then `tilt` around x and `roll` around z */
  turn?: number;
  tilt?: number;
  roll?: number;
  scale?: number | V3;
}

const matOf = (p: Placement): Mat => {
  const [cy, sy] = [Math.cos(p.turn ?? 0), Math.sin(p.turn ?? 0)];
  const [cx, sx] = [Math.cos(p.tilt ?? 0), Math.sin(p.tilt ?? 0)];
  const [cz, sz] = [Math.cos(p.roll ?? 0), Math.sin(p.roll ?? 0)];
  const k = p.scale ?? 1;
  const [kx, ky, kz] = typeof k === 'number' ? [k, k, k] : k;
  let m = mul(
    [1, 0, 0, p.x ?? 0, 0, 1, 0, p.y ?? 0, 0, 0, 1, p.z ?? 0],
    [cy, 0, sy, 0, 0, 1, 0, 0, -sy, 0, cy, 0],
  );
  m = mul(m, [1, 0, 0, 0, 0, cx, -sx, 0, 0, sx, cx, 0]);
  m = mul(m, [cz, -sz, 0, 0, sz, cz, 0, 0, 0, 0, 1, 0]);
  return mul(m, [kx, 0, 0, 0, 0, ky, 0, 0, 0, 0, kz, 0]);
};

/** how far above the ground the contact shadow reaches (m), and how dark it is */
const SHADOW_H = 0.35;
const SHADOW = 0.28;

export interface CylOptions {
  /** radius at the top (default: the same) */
  top?: number;
  sides?: number;
  /** caps: a colour of their own, or false for none */
  cap?: Color | false;
  base?: Color | false;
  /** which way it runs (default 'y'): 'x' and 'z' start at the origin and go along + */
  axis?: 'x' | 'y' | 'z';
  phase?: number;
}

export class Sculpt extends Mesh {
  /** what glows: drawn without light (neon, lamps, lava, screens) */
  lit = new Mesh();
  ground: boolean;
  private m: Mat = IDENT;
  private flip = false;
  private glowing = false;

  constructor({ ground = true }: { ground?: boolean } = {}) {
    super();
    this.ground = ground;
  }

  /** the shapes drawn in `fn` glow */
  glow(fn: () => void) {
    const was = this.glowing;
    this.glowing = true;
    fn();
    this.glowing = was;
  }

  /** draws `fn` moved, turned, scaled */
  put(p: Placement, fn: () => void) {
    this.within(matOf(p), fn);
  }
  at(x: number, y: number, z: number, fn: () => void) {
    this.put({ x, y, z }, fn);
  }
  turn(rad: number, fn: () => void) {
    this.put({ turn: rad }, fn);
  }
  tilt(rad: number, fn: () => void) {
    this.put({ tilt: rad }, fn);
  }
  roll(rad: number, fn: () => void) {
    this.put({ roll: rad }, fn);
  }
  scaled(k: number | V3, fn: () => void) {
    this.put({ scale: k }, fn);
  }
  /** `fn` twice: as it is, and mirrored in x (side 1 and −1) */
  mirror(fn: (side: 1 | -1) => void) {
    fn(1);
    this.within([-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], () => fn(-1));
  }
  /** `fn` n times around y at distance r, each looking outwards (+z) */
  ring(n: number, r: number, fn: (i: number) => void, phase = 0) {
    for (let i = 0; i < n; i++)
      this.turn(phase + (i / n) * TAU, () => this.at(0, 0, r, () => fn(i)));
  }

  private within(m: Mat, fn: () => void) {
    const [was, flip] = [this.m, this.flip];
    this.m = mul(was, m);
    this.flip = det(this.m) < 0;
    fn();
    this.m = was;
    this.flip = flip;
  }

  /** a point of the current frame in the model */
  where(p: V3): V3 {
    return apply(this.m, p);
  }

  /** Every shape ends up here: a convex polygon, counter-clockwise from its front. */
  override poly(pts: number[][], c: RGB) {
    const q = pts.map((p) => apply(this.m, p));
    if (this.flip) q.reverse();
    if (this.glowing) {
      this.lit.poly(q, c);
      return;
    }
    const from = this.count;
    super.poly(q, c);
    if (!this.ground) return;
    for (let i = from; i < this.count; i++) {
      const y = this.pos[i * 3 + 1];
      if (y >= SHADOW_H) continue;
      const k = 1 - SHADOW * (1 - Math.max(0, y) / SHADOW_H);
      for (let j = 0; j < 3; j++) this.col[i * 4 + j] *= k;
    }
  }

  /** a polygon seen from both sides (leaves, flags, cloth) */
  sheet(pts: number[][], c: Color, back: Color = tone(c, 0.8)) {
    this.poly(pts, rgb(c));
    this.poly([...pts].reverse(), rgb(back));
  }

  /** A box w × h × d on the ground. `bevel`: the top edges are cut off by so much. */
  block(
    w: number,
    h: number,
    d: number,
    c: Color,
    {
      x = 0,
      y = 0,
      z = 0,
      top = c,
      bevel = 0,
    }: { x?: number; y?: number; z?: number; top?: Color; bevel?: number } = {},
  ) {
    const [hw, hd] = [w / 2, d / 2];
    const side = rgb(c);
    const lid = rgb(top);
    const b = Math.min(bevel, h, hw, hd);
    const at = (dx: number, dy: number, dz: number) => [x + dx, y + dy, z + dz];
    if (!b) {
      this.box(x - hw, y, z - hd, x + hw, y + h, z + hd, side, lid);
    } else {
      const e = h - b;
      const wall = (a: V2, q: V2, k: number) => {
        this.poly(
          [at(a[0], 0, a[1]), at(q[0], 0, q[1]), at(q[0], e, q[1]), at(a[0], e, a[1])],
          shade(side, k),
        );
        const cut = (p: V2): V2 => [p[0] - Math.sign(p[0]) * b, p[1] - Math.sign(p[1]) * b];
        const [a2, q2] = [cut(a), cut(q)];
        this.poly(
          [at(a[0], e, a[1]), at(q[0], e, q[1]), at(q2[0], h, q2[1]), at(a2[0], h, a2[1])],
          shade(lid, 0.96 * k + 0.02),
        );
      };
      wall([-hw, hd], [hw, hd], 1);
      wall([hw, hd], [hw, -hd], 0.85);
      wall([hw, -hd], [-hw, -hd], 0.92);
      wall([-hw, -hd], [-hw, hd], 0.8);
      this.poly(
        [
          at(-hw + b, h, hd - b),
          at(hw - b, h, hd - b),
          at(hw - b, h, -hd + b),
          at(-hw + b, h, -hd + b),
        ],
        lid,
      );
    }
    this.poly([at(-hw, 0, -hd), at(hw, 0, -hd), at(hw, 0, hd), at(-hw, 0, hd)], shade(side, 0.6));
  }

  /** A ramp w wide and d long: from the ground at +z up to h at −z. */
  wedge(w: number, h: number, d: number, c: Color, top: Color = c) {
    const [hw, hd] = [w / 2, d / 2];
    const side = rgb(c);
    this.poly(
      [
        [-hw, 0, hd],
        [hw, 0, hd],
        [hw, h, -hd],
        [-hw, h, -hd],
      ],
      rgb(top),
    );
    this.poly(
      [
        [hw, 0, hd],
        [hw, 0, -hd],
        [hw, h, -hd],
      ],
      shade(side, 0.85),
    );
    this.poly(
      [
        [-hw, 0, -hd],
        [-hw, 0, hd],
        [-hw, h, -hd],
      ],
      shade(side, 0.8),
    );
    this.poly(
      [
        [hw, 0, -hd],
        [-hw, 0, -hd],
        [-hw, h, -hd],
        [hw, h, -hd],
      ],
      shade(side, 0.7),
    );
    this.poly(
      [
        [-hw, 0, -hd],
        [hw, 0, -hd],
        [hw, 0, hd],
        [-hw, 0, hd],
      ],
      shade(side, 0.6),
    );
  }

  /** A cylinder or truncated cone with closed ends. */
  cyl(r: number, h: number, c: Color, o: CylOptions = {}) {
    if (o.axis && o.axis !== 'y') {
      const { axis, ...rest } = o;
      this.put(axis === 'z' ? { tilt: Math.PI / 2 } : { roll: -Math.PI / 2 }, () =>
        this.cyl(r, h, c, rest),
      );
      return;
    }
    const r2 = o.top ?? r;
    const base: V2[] =
      r2 > 0.001
        ? [
            [r, 0],
            [r2, h],
          ]
        : [
            [r, 0],
            [0, h],
          ];
    this.lathe(base, c, {
      sides: o.sides ?? 8,
      phase: o.phase,
      cap: o.cap ?? c,
      base: o.base ?? c,
    });
  }

  /**
   * A solid of revolution: `[radius, height]` points from the bottom to the top. `c` may be one
   * colour per segment. Ends with a radius are closed (`cap`, `base`: colour or false).
   */
  lathe(
    line: V2[],
    c: Color | Color[],
    {
      sides = 8,
      phase = Math.PI / sides,
      cap,
      base,
    }: { sides?: number; phase?: number; cap?: Color | false; base?: Color | false } = {},
  ) {
    // an RGB has parts up to 1, a list has 0xrrggbb numbers or RGBs
    const list = Array.isArray(c) && (c as unknown[]).some((v) => typeof v !== 'number' || v > 1);
    const color = (i: number): Color =>
      list ? (c as Color[])[Math.min(i, (c as Color[]).length - 1)] : (c as Color);
    const p = (i: number, k: number): V3 => {
      const a = phase + (i / sides) * TAU;
      return [Math.sin(a) * line[k][0], line[k][1], Math.cos(a) * line[k][0]];
    };
    for (let k = 0; k + 1 < line.length; k++)
      for (let i = 0; i < sides; i++) {
        const [r0, r1] = [line[k][0], line[k + 1][0]];
        const pts = [p(i, k), p(i + 1, k), p(i + 1, k + 1), p(i, k + 1)];
        if (r1 < 0.001) pts.length = 3;
        else if (r0 < 0.001) pts.splice(1, 1);
        this.poly(pts, rgb(color(k)));
      }
    const end = line.length - 1;
    const ring = (k: number) => Array.from({ length: sides }, (_, i) => p(i, k));
    if (cap !== false && line[end][0] > 0.001) this.poly(ring(end), rgb(cap ?? color(end)));
    if (base !== false && line[0][0] > 0.001)
      this.poly(ring(0).reverse(), tone(base ?? color(0), 0.6));
  }

  /** A low-poly ball, its middle at the origin (`y`: moved up). `squash`: height / width. */
  ball(
    r: number,
    c: Color,
    {
      sides = 8,
      rings = 5,
      squash = 1,
      y = 0,
    }: { sides?: number; rings?: number; squash?: number; y?: number } = {},
  ) {
    const line: V2[] = Array.from({ length: rings + 1 }, (_, i) => {
      const a = -Math.PI / 2 + (i / rings) * Math.PI;
      return [i === 0 || i === rings ? 0 : Math.cos(a) * r, y + Math.sin(a) * r * squash];
    });
    this.lathe(line, c, { sides });
  }

  /** Half a ball standing on the ground. */
  dome(
    r: number,
    c: Color,
    {
      sides = 10,
      rings = 3,
      squash = 1,
      base = c,
    }: { sides?: number; rings?: number; squash?: number; base?: Color | false } = {},
  ) {
    const line: V2[] = Array.from({ length: rings + 1 }, (_, i) => {
      const a = ((i / rings) * Math.PI) / 2;
      return [i === rings ? 0 : Math.cos(a) * r, Math.sin(a) * r * squash];
    });
    this.lathe(line, c, { sides, base });
  }

  /** A ring lying flat (R: to the middle of the tube, r: the tube); `arc` < 2π: a part of it. */
  torus(
    R: number,
    r: number,
    c: Color,
    {
      sides = 12,
      tube = 6,
      arc = TAU,
      y = r,
    }: { sides?: number; tube?: number; arc?: number; y?: number } = {},
  ) {
    const p = (i: number, j: number): V3 => {
      const a = (i / sides) * arc,
        b = (j / tube) * TAU;
      const q = R + Math.cos(b) * r;
      return [Math.sin(a) * q, y + Math.sin(b) * r, Math.cos(a) * q];
    };
    const col = rgb(c);
    for (let i = 0; i < sides; i++)
      for (let j = 0; j < tube; j++)
        this.poly([p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1)], col);
    if (arc < TAU - 0.001) {
      this.poly(
        Array.from({ length: tube }, (_, j) => p(0, tube - j)),
        col,
      );
      this.poly(
        Array.from({ length: tube }, (_, j) => p(sides, j)),
        col,
      );
    }
  }

  /** A square bar from a to b. */
  beam(a: V3, b: V3, thick: number, c: Color, wide = thick) {
    this.along(a, b, (len) => this.block(wide, len, thick, c));
  }

  /** A round pipe through points. */
  pipe(
    pts: V3[],
    r: number,
    c: Color,
    { sides = 6, r2 = r }: { sides?: number; r2?: number } = {},
  ) {
    const n = pts.length - 1;
    for (let i = 0; i < n; i++) {
      const [q0, q1] = [r + ((r2 - r) * i) / n, r + ((r2 - r) * (i + 1)) / n];
      this.along(pts[i], pts[i + 1], (len) => this.cyl(q0, len, c, { top: q1, sides }));
      // a joint, so that bends have no gap
      if (i)
        this.put({ x: pts[i][0], y: pts[i][1], z: pts[i][2] }, () =>
          this.ball(q0, c, { sides, rings: 4 }),
        );
    }
  }

  /** draws `fn` standing on a with its up axis towards b (`len`: how far that is) */
  along(a: V3, b: V3, fn: (len: number) => void) {
    const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const len = Math.hypot(...d) || 1e-6;
    const u: V3 = [d[0] / len, d[1] / len, d[2] / len];
    // any side axis at right angles; keeps bars upright-looking where it can
    let s: V3 = Math.abs(u[1]) > 0.99 ? [1, 0, 0] : [u[2], 0, -u[0]];
    const l = Math.hypot(...s);
    s = [s[0] / l, s[1] / l, s[2] / l];
    const f: V3 = [s[1] * u[2] - s[2] * u[1], s[2] * u[0] - s[0] * u[2], s[0] * u[1] - s[1] * u[0]];
    this.within([s[0], u[0], f[0], a[0], s[1], u[1], f[1], a[1], s[2], u[2], f[2], a[2]], () =>
      fn(len),
    );
  }

  /** A flat outline (x, y; counter-clockwise, may be concave) with a thickness `d` in z, its middle at z = 0. */
  extrude(
    line: V2[],
    d: number,
    c: Color,
    { side = tone(c, 0.8), back = tone(c, 0.9) }: { side?: Color; back?: Color } = {},
  ) {
    const area = line.reduce((s, p, i) => {
      const q = line[(i + 1) % line.length];
      return s + p[0] * q[1] - q[0] * p[1];
    }, 0);
    const pts = area < 0 ? [...line].reverse() : line;
    const h = d / 2;
    for (const [a, b, e] of triangulate(pts)) {
      this.poly(
        [
          [...a, h],
          [...b, h],
          [...e, h],
        ],
        rgb(c),
      );
      this.poly(
        [
          [...e, -h],
          [...b, -h],
          [...a, -h],
        ],
        rgb(back),
      );
    }
    if (d > 0)
      pts.forEach((a, i) => {
        const b = pts[(i + 1) % pts.length];
        this.poly(
          [
            [...a, h],
            [...a, -h],
            [...b, -h],
            [...b, h],
          ],
          rgb(side),
        );
      });
  }

  /** A flat disc facing +z. */
  disc(
    r: number,
    c: Color,
    {
      sides = 10,
      x = 0,
      y = 0,
      z = 0,
    }: { sides?: number; x?: number; y?: number; z?: number } = {},
  ) {
    this.poly(
      Array.from({ length: sides }, (_, i) => {
        const a = ((i + 0.5) / sides) * TAU;
        return [x + Math.cos(a) * r, y + Math.sin(a) * r, z];
      }),
      rgb(c),
    );
  }

  /** A flat rectangle facing +z, its bottom middle at the origin. */
  panel(
    w: number,
    h: number,
    c: Color,
    { x = 0, y = 0, z = 0 }: { x?: number; y?: number; z?: number } = {},
  ) {
    this.poly(
      [
        [x - w / 2, y, z],
        [x + w / 2, y, z],
        [x + w / 2, y + h, z],
        [x - w / 2, y + h, z],
      ],
      rgb(c),
    );
  }

  /**
   * Pixel art as a relief facing +z, its bottom middle at the origin: rows of characters, each a
   * key of `colors` ('.' and ' ': nothing). `d` 0 is flat (a decal, a screen).
   */
  pixels(
    rows: string[],
    px: number,
    colors: Record<string, Color>,
    { d = 0, z = 0 }: { d?: number; z?: number } = {},
  ) {
    const w = Math.max(...rows.map((r) => r.length));
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length;) {
        const ch = row[x];
        let n = 1;
        while (row[x + n] === ch) n++;
        const c = colors[ch];
        if (c !== undefined && ch !== '.' && ch !== ' ') {
          const cx = (x + n / 2 - w / 2) * px,
            y0 = (rows.length - 1 - y) * px;
          if (d) this.block(n * px, px, d, c, { x: cx, y: y0, z: z + d / 2 });
          else this.panel(n * px, px, c, { x: cx, y: y0, z });
        }
        x += n;
      }
    });
  }

  /** Text in the 3 × 5 pixel font (px: the size of one of its pixels), like `pixels`. */
  label(text: string, px: number, c: Color, o: { d?: number; z?: number } = {}) {
    this.pixels(textRows(text), px, { '#': c }, o);
  }

  /** A boulder: a squashed ball with corners pushed in and out, flattened at the ground. */
  rock(
    r: number,
    c: Color,
    rnd: () => number,
    {
      squash = 0.75,
      sides = 7,
      rough = 0.22,
    }: { squash?: number; sides?: number; rough?: number } = {},
  ) {
    const rows = 4;
    const p: V3[][] = Array.from({ length: rows }, (_, k) => {
      const a = -0.25 + (k / (rows - 1)) * 1.45;
      return Array.from({ length: sides }, (_, i) => {
        const b = ((i + (k % 2) * 0.5) / sides) * TAU;
        const q = r * Math.cos(a) * (1 + (rnd() * 2 - 1) * rough);
        return [
          Math.sin(b) * q,
          Math.max(0, (Math.sin(a) + 0.25) * r * squash * (1 + (rnd() - 0.5) * rough)),
          Math.cos(b) * q,
        ];
      });
    });
    const base = rgb(c);
    const tri = (a: V3, b: V3, e: V3, k: number) =>
      this.poly([a, b, e], shade(base, k * (0.94 + rnd() * 0.12)));
    for (let k = 0; k + 1 < rows; k++)
      for (let i = 0; i < sides; i++) {
        const n = (i + 1) % sides;
        const up = 0.86 + (k / rows) * 0.25;
        if (k % 2) {
          tri(p[k][i], p[k][n], p[k + 1][n], up);
          tri(p[k][i], p[k + 1][n], p[k + 1][i], up);
        } else {
          tri(p[k][i], p[k][n], p[k + 1][i], up);
          tri(p[k][n], p[k + 1][n], p[k + 1][i], up);
        }
      }
    const lid = p[rows - 1];
    const cx = lid.reduce((s, v) => s + v[0], 0) / sides,
      cz = lid.reduce((s, v) => s + v[2], 0) / sides,
      cy = Math.max(...lid.map((v) => v[1])) + r * 0.04;
    for (let i = 0; i < sides; i++) tri(lid[i], lid[(i + 1) % sides], [cx, cy, cz], 1.12);
  }

  /** A crystal: a six-sided shaft with a pointed tip. */
  crystal(r: number, h: number, c: Color, { sides = 6 }: { sides?: number } = {}) {
    this.lathe(
      [
        [r * 0.7, 0],
        [r, h * 0.62],
        [0, h],
      ],
      [tone(c, 0.8), tone(c, 1.15)],
      { sides },
    );
  }
}

/** Ear clipping for a simple counter-clockwise outline. */
function triangulate(line: V2[]): [V2, V2, V2][] {
  const left = [...line];
  const out: [V2, V2, V2][] = [];
  const cross = (a: V2, b: V2, c: V2) =>
    (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const inside = (p: V2, a: V2, b: V2, c: V2) =>
    cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0;
  while (left.length > 3) {
    const n = left.length;
    let i = 0;
    for (; i < n; i++) {
      const [a, b, c] = [left[(i + n - 1) % n], left[i], left[(i + 1) % n]];
      if (cross(a, b, c) <= 1e-12) continue;
      if (left.some((p) => p !== a && p !== b && p !== c && inside(p, a, b, c))) continue;
      out.push([a, b, c]);
      break;
    }
    // a degenerate outline: take what is there instead of looping for ever
    if (i === n) i = 0;
    left.splice(i, 1);
  }
  if (left.length === 3) out.push([left[0], left[1], left[2]]);
  return out;
}
