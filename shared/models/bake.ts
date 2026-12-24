/**
 * Models as pictures: a small software renderer (no browser, no WebGL) that draws the meshes of a
 * model into pixels. Two uses:
 *
 * - `bakeSprite`: crisp pixel art for 2D games – few tones, a dark outline, a known foot point.
 *   `view: 'field'` is the slanted top-down view of Hordenalarm and Bombenstimmung (the ground 1:1,
 *   heights go up by half), `'side'` the side view of Panzerschlacht, `'top'` straight from above,
 *   `'icon'` a three-quarter view for buttons and HUDs.
 * - `render`: smooth pictures for the contact sheets (scripts/model-sheet.ts).
 */
import { Mesh } from './mesh.ts';
import { addMesh, stillOf, type Model, type ModelOptions } from './model.ts';

export type SpriteView = 'field' | 'side' | 'top' | 'icon';

/** the outline of every sprite in the app (client/js/avatar/core.ts) */
const INK = [0x14, 0x0c, 0x1c];
/** how much of a height shows in the field view (Hordenalarm: a wall one tile high = half a tile) */
export const FIELD_RISE = 0.5;

/** An orthographic or perspective camera: screen x, screen y (down) and depth (smaller = nearer). */
type Project = (x: number, y: number, z: number, out: number[]) => void;

export interface Picture {
  w: number;
  h: number;
  /** RGBA, row by row */
  data: Uint8ClampedArray;
}

export interface Sprite extends Picture {
  /** the model's origin (its foot point) in the picture, px */
  ax: number;
  ay: number;
}

export interface OrbitView {
  yaw: number;
  pitch: number;
}

const VIEWS: Record<SpriteView, OrbitView | 'field'> = {
  field: 'field',
  side: { yaw: 0, pitch: 0 },
  top: { yaw: 0, pitch: Math.PI / 2 },
  icon: { yaw: 0.6, pitch: 0.42 },
};

function orbit({ yaw, pitch }: OrbitView): Project {
  const [cy, sy, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)];
  return (x, y, z, out) => {
    const x1 = x * cy - z * sy;
    const z1 = x * sy + z * cy;
    out[0] = x1;
    out[1] = z1 * sp - y * cp;
    out[2] = -(z1 * cp + y * sp);
  };
}

const field: Project = (x, y, z, out) => {
  out[0] = x;
  out[1] = z - y * FIELD_RISE;
  out[2] = -(y + z * FIELD_RISE);
};

export interface Light {
  /** from where (need not be normalized) */
  from: [number, number, number];
  /** share of light in the shade (0 … 1) */
  ambient: number;
  /** so many tones between shade and light; 0: smooth */
  tones: number;
}
const LIGHT: Light = { from: [-0.5, 0.9, 0.65], ambient: 0.62, tones: 4 };

/**
 * Draws triangles into `w` × `h` pixels (a depth buffer, flat light). `project` gives px. Returns
 * colours (0 … 1, three per pixel) and depths (Infinity: nothing there).
 */
export function raster(
  solid: Mesh,
  glow: Mesh | null,
  w: number,
  h: number,
  project: Project,
  light: Light = LIGHT,
): { col: Float32Array; depth: Float32Array } {
  const col = new Float32Array(w * h * 3);
  const depth = new Float32Array(w * h).fill(Infinity);
  const ll = Math.hypot(...light.from);
  const [lx, ly, lz] = light.from.map((v) => v / ll);
  const [a, b, c] = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (const [m, lit] of [
    [solid, true],
    [glow, false],
  ] as const) {
    if (!m) continue;
    for (let i = 0; i < m.idx.length; i += 3) {
      const [ia, ib, ic] = [m.idx[i], m.idx[i + 1], m.idx[i + 2]];
      project(m.pos[ia * 3], m.pos[ia * 3 + 1], m.pos[ia * 3 + 2], a);
      project(m.pos[ib * 3], m.pos[ib * 3 + 1], m.pos[ib * 3 + 2], b);
      project(m.pos[ic * 3], m.pos[ic * 3 + 1], m.pos[ic * 3 + 2], c);
      if (!(a[2] < 1e8 && b[2] < 1e8 && c[2] < 1e8)) continue;
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      // y is down: front faces turn the other way round
      if (area >= -1e-9) continue;
      const x0 = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]) - 0.5)),
        x1 = Math.min(w - 1, Math.floor(Math.max(a[0], b[0], c[0]) - 0.5)),
        y0 = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]) - 0.5)),
        y1 = Math.min(h - 1, Math.floor(Math.max(a[1], b[1], c[1]) - 0.5));
      if (x0 > x1 || y0 > y1) continue;
      let k = 1;
      if (lit) {
        const d = m.nor[ia * 3] * lx + m.nor[ia * 3 + 1] * ly + m.nor[ia * 3 + 2] * lz;
        let q = Math.max(0, Math.min(1, d * 0.6 + 0.4));
        if (light.tones) q = Math.round(q * light.tones) / light.tones;
        k = light.ambient + (1.12 - light.ambient) * q;
      }
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const [px, py] = [x + 0.5, y + 0.5];
          const wa = ((b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px)) / area;
          const wb = ((c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px)) / area;
          const wc = 1 - wa - wb;
          if (wa < 0 || wb < 0 || wc < 0) continue;
          const z = wa * a[2] + wb * b[2] + wc * c[2];
          const o = y * w + x;
          // glowing decals lie on their surface
          if (z >= depth[o] + (lit ? 0 : 1e-4)) continue;
          depth[o] = z;
          for (let j = 0; j < 3; j++)
            col[o * 3 + j] = Math.min(
              1,
              (wa * m.col[ia * 4 + j] + wb * m.col[ib * 4 + j] + wc * m.col[ic * 4 + j]) * k,
            );
        }
    }
  }
  return { col, depth };
}

export interface BakeOptions extends ModelOptions {
  view?: SpriteView | OrbitView;
  /** sprite pixels per metre (default 24: a 1.8 m figure has the avatars' pixel size) */
  scale?: number;
  /** turned around y (rad) */
  turn?: number;
  /** a dark outline (default on) */
  outline?: boolean;
  /** seconds: where the moving parts are */
  t?: number;
  /** tones of the light (default 4) */
  tones?: number;
}

/** samples per pixel and direction: the most common colour of them wins (crisp, no blur) */
const SUB = 3;

/** The model as a pixel sprite, cut to its size. */
export function bakeSprite(m: Model, o: BakeOptions = {}): Sprite {
  return bakeFrames(m, o, [o.t ?? 0])[0];
}

/** The same picture at several times: frames of one size with one foot point (a sprite sheet). */
export function bakeFrames(m: Model, o: BakeOptions, times: number[]): Sprite[] {
  const scale = (o.scale ?? 24) * SUB;
  const v = o.view ?? 'field';
  const how = typeof v === 'string' ? VIEWS[v] : v;
  const flat = how === 'field' ? field : orbit(how);
  const shots = times.map((t) => {
    const { solid, glow } = stillOf(m, o, t);
    if (!o.turn) return { solid, glow };
    const turned = { solid: new Mesh(), glow: new Mesh() };
    addMesh(turned.solid, solid, { ry: o.turn });
    addMesh(turned.glow, glow, { ry: o.turn });
    return turned;
  });
  // the box around all frames
  const p = [0, 0, 0];
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const s of shots)
    for (const mesh of [s.solid, s.glow])
      for (let i = 0; i < mesh.count; i++) {
        flat(mesh.pos[i * 3], mesh.pos[i * 3 + 1], mesh.pos[i * 3 + 2], p);
        x0 = Math.min(x0, p[0]);
        x1 = Math.max(x1, p[0]);
        y0 = Math.min(y0, p[1]);
        y1 = Math.max(y1, p[1]);
      }
  if (x0 > x1)
    return times.map(() => ({ w: 1, h: 1, data: new Uint8ClampedArray(4), ax: 0, ay: 0 }));
  const ax = Math.ceil((-x0 * scale) / SUB) + 1,
    ay = Math.ceil((-y0 * scale) / SUB) + 1;
  const w = ax + Math.ceil((x1 * scale) / SUB) + 1,
    h = ay + Math.ceil((y1 * scale) / SUB) + 1;
  const project: Project = (x, y, z, out) => {
    flat(x, y, z, out);
    out[0] = out[0] * scale + ax * SUB;
    out[1] = out[1] * scale + ay * SUB;
  };
  const light = { ...LIGHT, tones: o.tones ?? LIGHT.tones };
  return shots.map((s) => {
    const { col, depth } = raster(s.solid, s.glow, w * SUB, h * SUB, project, light);
    const data = new Uint8ClampedArray(w * h * 4);
    const seen = new Map<number, number>();
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        seen.clear();
        let n = 0,
          best = 0,
          color = 0;
        for (let k = 0; k < SUB * SUB; k++) {
          const q = (y * SUB + Math.floor(k / SUB)) * w * SUB + x * SUB + (k % SUB);
          if (depth[q] === Infinity) continue;
          n++;
          // 5 bits per channel: neighbouring shades count as one colour
          const key =
            (Math.round(col[q * 3] * 31) << 10) |
            (Math.round(col[q * 3 + 1] * 31) << 5) |
            Math.round(col[q * 3 + 2] * 31);
          const c = (seen.get(key) ?? 0) + 1;
          seen.set(key, c);
          if (c > best) {
            best = c;
            color = key;
          }
        }
        // thin things (posts, ropes) stay visible: a third of a pixel is enough
        if (n * 3 < SUB * SUB) continue;
        data.set(
          [
            ((color >> 10) & 31) * (255 / 31),
            ((color >> 5) & 31) * (255 / 31),
            (color & 31) * (255 / 31),
            255,
          ],
          (y * w + x) * 4,
        );
      }
    if (o.outline !== false) inkOutline(data, w, h);
    return { w, h, data, ax, ay };
  });
}

/** A dark line around everything (as `outline` of the avatars). */
function inkOutline(d: Uint8ClampedArray, w: number, h: number) {
  const full = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] === 255;
  const marks: number[] = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (!full(x, y) && (full(x - 1, y) || full(x + 1, y) || full(x, y - 1) || full(x, y + 1)))
        marks.push((y * w + x) * 4);
  for (const i of marks) d.set([INK[0], INK[1], INK[2], 255], i);
}

export interface RenderOptions {
  w: number;
  h: number;
  /** what the camera looks at */
  at: [number, number, number];
  yaw?: number;
  pitch?: number;
  /** perspective: how far away (m) and the vertical angle (degrees) … */
  dist?: number;
  fov?: number;
  /** … or orthographic: this many metres fit into the height */
  span?: number;
  background?: number | null;
  light?: Partial<Light>;
  /** samples per pixel and direction (default 3) */
  aa?: number;
}

/** A smooth picture of meshes (contact sheets, little scenes). */
export function render(solid: Mesh, glow: Mesh | null, o: RenderOptions): Picture {
  const aa = o.aa ?? 3;
  const [W, H] = [o.w * aa, o.h * aa];
  const turn = orbit({ yaw: o.yaw ?? 0.6, pitch: o.pitch ?? 0.42 });
  const f = o.dist ? H / 2 / Math.tan((((o.fov ?? 40) / 2) * Math.PI) / 180) : 0;
  const project: Project = (x, y, z, out) => {
    turn(x - o.at[0], y - o.at[1], z - o.at[2], out);
    if (o.dist) {
      const d = out[2] + o.dist;
      if (d < 0.1) {
        out[2] = Infinity;
        return;
      }
      out[0] = W / 2 + (out[0] / d) * f;
      out[1] = H / 2 + (out[1] / d) * f;
      // linear on the screen: −1/d (a depth that may be interpolated)
      out[2] = -1 / d;
    } else {
      const k = H / (o.span ?? 4);
      out[0] = W / 2 + out[0] * k;
      out[1] = H / 2 + out[1] * k;
    }
  };
  const { col, depth } = raster(solid, glow, W, H, project, { ...LIGHT, tones: 0, ...o.light });
  const data = new Uint8ClampedArray(o.w * o.h * 4);
  const bg = o.background;
  const back = bg == null ? [0, 0, 0] : [(bg >> 16) & 255, (bg >> 8) & 255, bg & 255];
  for (let y = 0; y < o.h; y++)
    for (let x = 0; x < o.w; x++) {
      const sum = [0, 0, 0];
      let n = 0;
      for (let j = 0; j < aa; j++)
        for (let i = 0; i < aa; i++) {
          const q = (y * aa + j) * W + x * aa + i;
          if (depth[q] === Infinity) continue;
          n++;
          for (let c = 0; c < 3; c++) sum[c] += col[q * 3 + c] * 255;
        }
      const all = aa * aa;
      const out = (y * o.w + x) * 4;
      if (bg == null) {
        if (n) for (let c = 0; c < 3; c++) data[out + c] = sum[c] / n;
        data[out + 3] = (n / all) * 255;
      } else {
        for (let c = 0; c < 3; c++) data[out + c] = (sum[c] + back[c] * (all - n)) / all;
        data[out + 3] = 255;
      }
    }
  return { w: o.w, h: o.h, data };
}
