/**
 * Vollgas – the track model, shared by the server, the phones, the TV and the bots.
 *
 * A track is a closed ribbon: a centre line with a frame at every point (T forward, U up = the
 * road's normal, B left = U × T), sampled every DS metres. Everything on the track lives in track
 * coordinates: `s` (metres along the centre line, 0 … L, wraps) and `d` (metres to the left of
 * it). Physics in these coordinates is exact for curves, hills, banked turns and loops, and it is
 * cheap: one frame lookup per step instead of collision meshes.
 *
 * Tracks are written like a turtle drives: segments of a length that turn left/right, pitch up or
 * down, bank, or loop. Two straights marked `adjust` get their lengths tuned so the ring closes
 * exactly; what is left from rounding is spread over the whole lap (millimetres).
 *
 * Shortcuts (`cuts`) are ribbons of their own: they leave the track's centre line at one place and
 * meet it again at a later one. A place on shortcut i has s = CUT · (i + 1) + metres along it, so
 * one number still says where a kart is; `progress()` turns it into the place on the lap it
 * counts as. Where both ribbons lie side by side (the fork, the merge) a kart changes from one to
 * the other (`across`). Forks lie on flat, unbanked road.
 *
 * World axes: x / z on the ground, y up (as the 3D kit).
 */
import type { MoodName } from '../../scenery/moods.ts';
import type { LandName } from './lands/index.ts';

/** metres between two samples */
export const DS = 0.5;
/** how high the barriers are (m): of the track, of a shortcut */
export const WALL_H = 0.9;
export const CUT_WALL_H = 0.7;
/** the ground lies this far below the lowest point of the road (m) */
export const GROUND_UNDER = 0.4;
/** half the width of a boost pad (m) */
const PAD_HALF = 2.1;
/** s of the shortcuts: CUT · (index + 1) + metres along it (far above any lap) */
export const CUT = 10_000;

export interface Seg {
  len: number;
  /** degrees over the segment, + = left */
  turn?: number;
  /** degrees over the segment, + = up (never together with `turn`) */
  pitch?: number;
  /** bank at the end of the segment in degrees (+ = right edge up, for left turns) */
  bank?: number;
  /** a looping: pitch +360°, the exit shifted this far to the left (m) so the road misses itself */
  loop?: number;
  /** a straight whose length closes the ring */
  adjust?: boolean;
  /** a boost pad centred at this d, in the middle of the segment */
  boost?: number;
  /** a row of item boxes across the road in the middle of the segment */
  items?: boolean;
}

/** A place on the track: the segment (its index) and the metres from its start (< 0: from its end). */
export type Place = [seg: number, m: number];

export interface CutDef {
  /** where it leaves the centre line, and where it is back on it */
  from: Place;
  to: Place;
  /** half the width of its road and the distance to its barrier (m) */
  road: number;
  wall: number;
  /** slow like grass – unless the kart boosts */
  mud?: boolean;
  /** how far its ends keep the direction of the track (m) */
  reach?: number;
  /** for ends at different heights: it stays level for so long at either end, beside the track (m) */
  level?: number;
  /** a ramp this high (m), then a hole this long (m) in the middle */
  jump?: { up: number; gap: number };
  /**
   * Nobody tells: no sign, no line on the map, barriers like the track's, and a curtain of the land
   * (leaves, water, snow …) across its mouth. The only hint is the gap in the barrier.
   */
  secret?: boolean;
  /** the area between it and the track is filled (water, lava): nothing stands there */
  pool?: boolean;
  /** its road stands on posts: `relief: 'hills'` does not rise to it */
  pier?: boolean;
}

/** what a tunnel is made of (client/games/kart/tunnels.ts) */
export type TunnelLook = 'glass' | 'ice' | 'stone' | 'concrete' | 'rings';

/** A piece of the lap under a roof. Nobody flies over the barriers in there. */
export interface TunnelDef {
  from: Place;
  to: Place;
  look: TunnelLook;
}

/** A piece of the lap on posts: `relief: 'hills'` does not rise to it (piers over water, viaducts). */
export interface PierDef {
  from: Place;
  to: Place;
}

/** A built tunnel: from s0 to s1 along the lap (it never contains the start line). */
export interface Tunnel {
  s0: number;
  s1: number;
  look: TunnelLook;
}

/** A built shortcut. Its samples lie behind the track's in the same arrays. */
export interface Cut {
  i: number;
  /** the first sample, how many, and the length (m) */
  base: number;
  n: number;
  len: number;
  /** where on the lap it starts, and how much of the lap it replaces (m) */
  s0: number;
  span: number;
  road: number;
  wall: number;
  mud: boolean;
  secret: boolean;
  /** the hole (metres along it; 0, 0: none) */
  gap: [number, number];
  /** per sample: the place on the track beside it (NaN: the track is too far away) */
  ms: Float64Array;
}

export interface TrackDef {
  id: string;
  /** half the width of the asphalt (m) */
  road: number;
  /** distance from the centre line to the barrier (m); between road and wall: grass */
  wall: number;
  segs: Seg[];
  cuts?: CutDef[];
  tunnels?: TunnelDef[];
  piers?: PierDef[];
  /** the playlist of its races (client/js/common/music-kart.ts) */
  music: string;
  /** colours for the scene */
  theme: {
    sky: number;
    ground: number;
    grass: number;
    wall: [number, number];
    /** dark: dim light, the barriers and kerbs glow */
    night?: boolean;
    /** the colours of the asphalt, one after the other every 4 m (default: two greys) */
    asphalt?: number[];
    /** what grows and stands there (decor.ts, lands/; default: a meadow with trees) */
    land?: 'meadow' | 'desert' | 'neon' | 'beach' | 'volcano' | LandName;
    /** the sky over it: a mood of shared/scenery/moods.ts (default: day) */
    mood?: MoodName;
    /**
     * the ground: `flat` (default), just under the lowest road, bridges stand on pillars; `hills`:
     * it rises and falls with the road (terrain.ts); `none`: the road floats, nothing is under it
     */
    relief?: 'flat' | 'hills' | 'none';
  };
}

export interface Frame {
  x: number;
  y: number;
  z: number;
  tx: number;
  ty: number;
  tz: number;
  ux: number;
  uy: number;
  uz: number;
  bx: number;
  by: number;
  bz: number;
  /** geodesic curvature (1/m): how fast the road turns left, in the road plane */
  kg: number;
  /** normal curvature (1/m): how fast it bends towards its up side (valleys, loops: +) */
  kn: number;
}

export const newFrame = (): Frame => ({
  x: 0,
  y: 0,
  z: 0,
  tx: 1,
  ty: 0,
  tz: 0,
  ux: 0,
  uy: 1,
  uz: 0,
  bx: 0,
  by: 0,
  bz: -1,
  kg: 0,
  kn: 0,
});

export interface Pad {
  s0: number;
  s1: number;
  d0: number;
  d1: number;
}

export interface Box {
  id: number;
  s: number;
  d: number;
}

/** sample flags */
export const F_LOOP = 1;
/** a kart may be put back here after a fall (flat enough, no loop) */
export const F_SAFE = 2;
/** nothing under the wheels (the hole of a shortcut's jump) */
export const F_GAP = 4;
/** on posts: the hills do not rise to it */
export const F_PIER = 8;

type V3 = [number, number, number];
const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const smooth = (u: number) => u * u * (3 - 2 * u);

interface Raw {
  P: V3[];
  T: V3[];
  N: V3[];
  B: V3[];
  bank: number[];
  loop: boolean[];
  /** start sample of every segment */
  starts: number[];
  steps: number[];
  /** horizontal direction of every segment at its start */
  dirs: V3[];
  end: V3;
}

/** Drives the turtle along the segments (lengths may be overridden). */
function integrate(segs: Seg[], lens: number[]): Raw {
  let T: V3 = [1, 0, 0],
    N: V3 = [0, 1, 0],
    B: V3 = cross(N, T);
  let P: V3 = [0, 0, 0];
  const out: Raw = {
    P: [],
    T: [],
    N: [],
    B: [],
    bank: [],
    loop: [],
    starts: [],
    steps: [],
    dirs: [],
    end: P,
  };
  let bank0 = 0;
  segs.forEach((g, gi) => {
    const steps = Math.max(1, Math.round(lens[gi] / DS));
    out.starts.push(out.P.length);
    out.steps.push(steps);
    out.dirs.push([T[0], 0, T[2]]);
    const turn = ((g.turn ?? 0) * Math.PI) / 180 / steps;
    const pitch = ((g.loop !== undefined ? 360 : (g.pitch ?? 0)) * Math.PI) / 180 / steps;
    const bank1 = g.bank ?? 0;
    const f = (u: number) => u - Math.sin(2 * Math.PI * u) / (2 * Math.PI);
    for (let j = 0; j < steps; j++) {
      const u = j / steps;
      out.P.push(P);
      out.T.push(T);
      out.N.push(N);
      out.B.push(B);
      out.bank.push(bank0 + (bank1 - bank0) * smooth(u));
      out.loop.push(g.loop !== undefined);
      // advance
      const step = DS * (lens[gi] / (steps * DS));
      let shift = 0;
      if (g.loop !== undefined) shift = g.loop * (f((j + 1) / steps) - f(u));
      P = [
        P[0] + T[0] * step + B[0] * shift,
        P[1] + T[1] * step + B[1] * shift,
        P[2] + T[2] * step + B[2] * shift,
      ];
      if (turn) {
        const c = Math.cos(turn),
          s = Math.sin(turn);
        const T2: V3 = [T[0] * c + B[0] * s, T[1] * c + B[1] * s, T[2] * c + B[2] * s];
        B = norm([B[0] * c - T[0] * s, B[1] * c - T[1] * s, B[2] * c - T[2] * s]);
        T = norm(T2);
      }
      if (pitch) {
        const c = Math.cos(pitch),
          s = Math.sin(pitch);
        const T2: V3 = [T[0] * c + N[0] * s, T[1] * c + N[1] * s, T[2] * c + N[2] * s];
        N = norm([N[0] * c - T[0] * s, N[1] * c - T[1] * s, N[2] * c - T[2] * s]);
        T = norm(T2);
      }
    }
    bank0 = bank1;
  });
  out.end = P;
  return out;
}

/**
 * Points every DS metres along a cubic Bézier curve on the ground from P0 (heading T0) to P1; it
 * climbs from `level` metres after its start to `level` before its end.
 */
function bezier(P0: V3, T0: V3, P1: V3, T1: V3, reach: number, level = 0): V3[] {
  const N = 1500;
  const k = level / Math.hypot(P1[0] - P0[0], P1[2] - P0[2]);
  const pt = (u: number): V3 => {
    const v = 1 - u;
    const rise = Math.min(1, Math.max(0, (u - k) / (1 - 2 * k)));
    const [a, b, c, d] = [v * v * v, 3 * v * v * u, 3 * v * u * u, u * u * u];
    const at = (i: number) =>
      a * P0[i] + b * (P0[i] + T0[i] * reach) + c * (P1[i] - T1[i] * reach) + d * P1[i];
    return [at(0), P0[1] + (P1[1] - P0[1]) * smooth(rise), at(2)];
  };
  const pts = Array.from({ length: N + 1 }, (_, i) => pt(i / N));
  const along = [0];
  for (let i = 1; i <= N; i++)
    along.push(along[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]));
  const n = Math.round(along[N] / DS);
  const out: V3[] = [];
  let j = 0;
  for (let i = 0; i <= n; i++) {
    const want = (along[N] * i) / n;
    while (j < N - 1 && along[j + 1] < want) j++;
    const f = (want - along[j]) / (along[j + 1] - along[j] || 1);
    out.push([0, 1, 2].map((k) => pts[j][k] + (pts[j + 1][k] - pts[j][k]) * f) as V3);
  }
  return out;
}

export class Track {
  def: TrackDef;
  id: string;
  /** samples of the lap (the shortcuts' come behind them) */
  n: number;
  /** lap length (m) */
  L: number;
  road: number;
  wall: number;
  px: Float64Array;
  py: Float64Array;
  pz: Float64Array;
  tx: Float64Array;
  ty: Float64Array;
  tz: Float64Array;
  ux: Float64Array;
  uy: Float64Array;
  uz: Float64Array;
  bx: Float64Array;
  by: Float64Array;
  bz: Float64Array;
  kg: Float64Array;
  kn: Float64Array;
  flags: Uint8Array;
  pads: Pad[] = [];
  boxes: Box[] = [];
  cuts: Cut[] = [];
  tunnels: Tunnel[] = [];
  minY = 0;
  maxY = 0;
  /** the segment lengths after closing */
  lens: number[];
  /** horizontal bounds */
  box = { x0: 0, z0: 0, x1: 0, z1: 0 };

  constructor(def: TrackDef) {
    this.def = def;
    this.id = def.id;
    this.road = def.road;
    this.wall = def.wall;
    const segs = def.segs;
    const lens = segs.map((g) => g.len);
    // close the ring: two straights take up the horizontal error
    const adj = segs.map((g, i) => (g.adjust ? i : -1)).filter((i) => i >= 0);
    let raw = integrate(segs, lens);
    if (adj.length >= 2) {
      const [a, b] = adj;
      for (let it = 0; it < 3; it++) {
        const e = raw.end;
        const d1 = raw.dirs[a],
          d2 = raw.dirs[b];
        // e + x·d1 + y·d2 = 0 in the ground plane (x, z)
        const det = d1[0] * d2[2] - d1[2] * d2[0];
        if (Math.abs(det) < 1e-6) break;
        const x = (-e[0] * d2[2] + e[2] * d2[0]) / det;
        const y = (-d1[0] * e[2] + d1[2] * e[0]) / det;
        lens[a] += x;
        lens[b] += y;
        raw = integrate(segs, lens);
      }
    }
    this.lens = lens;
    const n = raw.P.length;
    this.n = n;
    this.L = n * DS;
    const P = raw.P.map((p) => [...p] as V3);
    // what is left: spread over the lap
    const e = raw.end;
    for (let i = 0; i < n; i++) {
      const k = i / n;
      P[i][0] -= e[0] * k;
      P[i][1] -= e[1] * k;
      P[i][2] -= e[2] * k;
    }
    const A = () => new Float64Array(n);
    this.px = A();
    this.py = A();
    this.pz = A();
    this.tx = A();
    this.ty = A();
    this.tz = A();
    this.ux = A();
    this.uy = A();
    this.uz = A();
    this.bx = A();
    this.by = A();
    this.bz = A();
    this.kg = A();
    this.kn = A();
    this.flags = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const a = P[(i - 1 + n) % n],
        b = P[(i + 1) % n];
      const T = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
      const bk = (raw.bank[i] * Math.PI) / 180;
      const N0 = raw.N[i],
        B0 = raw.B[i];
      let U: V3 = [
        N0[0] * Math.cos(bk) + B0[0] * Math.sin(bk),
        N0[1] * Math.cos(bk) + B0[1] * Math.sin(bk),
        N0[2] * Math.cos(bk) + B0[2] * Math.sin(bk),
      ];
      const ut = U[0] * T[0] + U[1] * T[1] + U[2] * T[2];
      U = norm([U[0] - T[0] * ut, U[1] - T[1] * ut, U[2] - T[2] * ut]);
      const B = cross(U, T);
      this.px[i] = P[i][0];
      this.py[i] = P[i][1];
      this.pz[i] = P[i][2];
      this.tx[i] = T[0];
      this.ty[i] = T[1];
      this.tz[i] = T[2];
      this.ux[i] = U[0];
      this.uy[i] = U[1];
      this.uz[i] = U[2];
      this.bx[i] = B[0];
      this.by[i] = B[1];
      this.bz[i] = B[2];
      this.flags[i] = (raw.loop[i] ? F_LOOP : 0) | (!raw.loop[i] && U[1] > 0.95 ? F_SAFE : 0);
    }
    // curvatures from the change of the tangent (a little smoothed)
    const kg = A(),
      kn = A();
    for (let i = 0; i < n; i++) {
      const a = (i - 1 + n) % n,
        b = (i + 1) % n;
      const dx = (this.tx[b] - this.tx[a]) / (2 * DS),
        dy = (this.ty[b] - this.ty[a]) / (2 * DS),
        dz = (this.tz[b] - this.tz[a]) / (2 * DS);
      kg[i] = dx * this.bx[i] + dy * this.by[i] + dz * this.bz[i];
      kn[i] = dx * this.ux[i] + dy * this.uy[i] + dz * this.uz[i];
    }
    for (let i = 0; i < n; i++) {
      let sg = 0,
        sn = 0;
      for (let j = -2; j <= 2; j++) {
        sg += kg[(i + j + n) % n];
        sn += kn[(i + j + n) % n];
      }
      this.kg[i] = sg / 5;
      this.kn[i] = sn / 5;
    }
    // ramps into loops are not safe either: respawn well before
    for (let i = 0; i < n; i++)
      if (this.flags[i] & F_LOOP)
        for (let j = 1; j <= 30 / DS; j++) this.flags[(i - j + n) % n] &= ~F_SAFE;
    let minY = Infinity,
      maxY = -Infinity;
    const bx = this.box;
    bx.x0 = bx.z0 = Infinity;
    bx.x1 = bx.z1 = -Infinity;
    for (let i = 0; i < n; i++) {
      minY = Math.min(minY, this.py[i]);
      maxY = Math.max(maxY, this.py[i]);
      bx.x0 = Math.min(bx.x0, this.px[i]);
      bx.x1 = Math.max(bx.x1, this.px[i]);
      bx.z0 = Math.min(bx.z0, this.pz[i]);
      bx.z1 = Math.max(bx.z1, this.pz[i]);
    }
    this.minY = minY;
    this.maxY = maxY;
    // pads and boxes
    let id = 0;
    segs.forEach((g, gi) => {
      const mid = (raw.starts[gi] + raw.steps[gi] / 2) * DS;
      if (g.boost !== undefined)
        this.pads.push({
          s0: mid - 4,
          s1: mid + 4,
          d0: g.boost - PAD_HALF,
          d1: g.boost + PAD_HALF,
        });
      if (g.items) {
        const w = this.road * 0.62;
        for (let k = 0; k < 4; k++) this.boxes.push({ id: id++, s: mid, d: -w + (k * 2 * w) / 3 });
      }
    });
    const place = ([seg, m]: Place) => (raw.starts[seg] + (m < 0 ? raw.steps[seg] : 0)) * DS + m;
    for (const c of def.cuts ?? []) this.addCut(c, place(c.from), place(c.to));
    for (const { from, to, look } of def.tunnels ?? [])
      this.tunnels.push({ s0: place(from), s1: place(to), look });
    for (const { from, to } of def.piers ?? [])
      for (let i = Math.round(place(from) / DS); i < place(to) / DS; i++)
        this.flags[i % n] |= F_PIER;
  }

  /** Builds a shortcut and puts its samples behind the others. */
  private addCut(c: CutDef, s0: number, s1: number) {
    const a = this.frame(s0, newFrame()),
      b = this.frame(s1, newFrame());
    const reach = c.reach ?? Math.hypot(b.x - a.x, b.z - a.z) * 0.4;
    const P = bezier(
      [a.x, a.y, a.z],
      [a.tx, 0, a.tz],
      [b.x, b.y, b.z],
      [b.tx, 0, b.tz],
      reach,
      c.level,
    );
    const n = P.length;
    const len = (n - 1) * DS;
    // the jump: a ramp that gets steeper up to the lip, the hole, a slope down on the other side
    let g0 = 0,
      g1 = 0;
    if (c.jump) {
      const { up, gap } = c.jump;
      const RAMP = 14,
        DOWN = 18;
      g0 = Math.round((len - gap) / 2);
      g1 = g0 + gap;
      for (let i = 0; i < n; i++) {
        const x = i * DS;
        if (x < g0) P[i][1] += up * Math.max(0, 1 - (g0 - x) / RAMP) ** 2;
        // (in the hole the ribbon goes on as the lip points: that is where a kart flies off)
        else if (x < g1) P[i][1] += up + ((2 * up) / RAMP) * (x - g0);
        else P[i][1] += up * 0.7 * Math.max(0, 1 - (x - g1) / DOWN) ** 2;
      }
    }
    const hole = (i: number) => i * DS >= g0 && i * DS < g1;
    /** the neighbour of sample i on the same side of the hole's edges */
    const next = (i: number, by: number) => {
      const j = i + by;
      return j < 0 || j >= n || hole(j) !== hole(i) ? i : j;
    };
    const old = this.px.length;
    const grow = (x: Float64Array) => {
      const y = new Float64Array(old + n);
      y.set(x);
      return y;
    };
    for (const key of [
      ...(['px', 'py', 'pz', 'tx', 'ty', 'tz', 'ux', 'uy', 'uz'] as const),
      ...(['bx', 'by', 'bz', 'kg', 'kn'] as const),
    ])
      this[key] = grow(this[key]);
    const flags = new Uint8Array(old + n);
    flags.set(this.flags);
    this.flags = flags;
    const T: V3[] = [],
      U: V3[] = [],
      B: V3[] = [];
    for (let i = 0; i < n; i++) {
      const p = P[next(i, -1)],
        q = P[next(i, 1)];
      T[i] = norm([q[0] - p[0], q[1] - p[1], q[2] - p[2]]);
      U[i] = norm([-T[i][1] * T[i][0], 1 - T[i][1] * T[i][1], -T[i][1] * T[i][2]]);
      B[i] = cross(U[i], T[i]);
    }
    const bend = P.map((_, i) => {
      const j = next(i, -1),
        k = next(i, 1);
      const w = Math.max(1, k - j) * DS;
      const d = [0, 1, 2].map((x) => (T[k][x] - T[j][x]) / w);
      const dot = (v: V3) => d[0] * v[0] + d[1] * v[1] + d[2] * v[2];
      return [dot(B[i]), dot(U[i])];
    });
    for (let i = 0; i < n; i++) {
      const o = old + i;
      [this.px[o], this.py[o], this.pz[o]] = P[i];
      [this.tx[o], this.ty[o], this.tz[o]] = T[i];
      [this.ux[o], this.uy[o], this.uz[o]] = U[i];
      [this.bx[o], this.by[o], this.bz[o]] = B[i];
      [this.kg[o], this.kn[o]] = bend[i];
      this.flags[o] = (hole(i) ? F_GAP : 0) | (c.pier ? F_PIER : 0);
    }
    // where the track runs beside it
    const ms = new Float64Array(n).fill(NaN);
    const reachD = this.wall + c.wall;
    for (let i = 0; i < n; i++) {
      let best = reachD * reachD;
      for (let j = 0; j < this.n; j++) {
        if (Math.abs(this.py[j] - P[i][1]) > 1) continue;
        const dx = P[i][0] - this.px[j],
          dz = P[i][2] - this.pz[j];
        const q = dx * dx + dz * dz;
        if (q < best) {
          best = q;
          ms[i] = j * DS;
        }
      }
    }
    const i = this.cuts.length;
    this.cuts.push({
      i,
      base: old,
      n,
      len,
      s0,
      span: this.wrap(s1 - s0),
      road: c.road,
      wall: c.wall,
      mud: !!c.mud,
      secret: !!c.secret,
      gap: [g0, g1],
      ms,
    });
  }

  // ------------------------------------------------------------------ shortcuts

  /** The shortcut s is on (null: on the track itself). */
  cutOf(s: number): Cut | null {
    return s > CUT / 2 ? (this.cuts[Math.round(s / CUT) - 1] ?? null) : null;
  }

  /** The place on the lap that s counts as (0 … L): a shortcut is spread over what it replaces. */
  progress(s: number): number {
    const c = this.cutOf(s);
    if (!c) return this.wrap(s);
    const x = Math.max(0, Math.min(c.len, s - CUT * (c.i + 1)));
    return this.wrap(c.s0 + (x / c.len) * c.span);
  }

  /** The other way round: the place on shortcut `i` that counts as `p` (null: not beside it). */
  onCut(p: number, i: number): number | null {
    const c = this.cuts[i];
    if (!c) return null;
    const x = this.wrap(p - c.s0);
    return x < c.span ? CUT * (i + 1) + (x / c.span) * c.len : null;
  }

  /** How many metres of the lap one metre here is worth, at most. */
  rate(s: number): number {
    const c = this.cutOf(s);
    return c ? Math.max(1, c.span / c.len) : 1;
  }

  /** Is this a place on the track or a shortcut at all (a row from a phone)? */
  valid(s: number): boolean {
    if (!(s >= 0)) return false;
    if (s < this.L) return true;
    const c = this.cutOf(s);
    return !!c && s >= CUT * (c.i + 1) && s <= CUT * (c.i + 1) + c.len;
  }

  /** Metres from a to b when they lie on the same ribbon, else Infinity. */
  apart(a: number, b: number): number {
    return this.cutOf(a) === this.cutOf(b) ? this.delta(a, b) : Infinity;
  }

  roadAt(s: number): number {
    return this.cutOf(s)?.road ?? this.road;
  }

  wallAt(s: number): number {
    return this.cutOf(s)?.wall ?? this.wall;
  }

  /** The tunnel over this place (null: open sky, or a shortcut). */
  tunnelAt(s: number): Tunnel | null {
    if (!this.tunnels.length || this.cutOf(s)) return null;
    s = this.wrap(s);
    return this.tunnels.find((x) => s >= x.s0 && s <= x.s1) ?? null;
  }

  /**
   * How far down (y) a kart in the air beside or under the road at `s` may fall before it is lost.
   * `under`: over the hole of a jump, or off a loop.
   */
  lostBelow(s: number, under: boolean): number {
    const { relief } = this.def.theme;
    const c = this.cutOf(s);
    if (!relief || relief === 'flat') return this.minY - (under ? (c ? 3 : 18) : GROUND_UNDER);
    // the ground (or nothing) lies under the road here, not under the lowest one
    const at = this.py[Math.floor(this.progress(s) / DS) % this.n];
    if (under) return at - (c ? 6 : 18);
    return at - (relief === 'none' ? 9 : 1.5);
  }

  /** … in a tunnel they reach up to its roof */
  wallHeightAt(s: number): number {
    if (this.tunnelAt(s)) return Infinity;
    return this.cutOf(s) ? CUT_WALL_H : WALL_H;
  }

  /**
   * The same point on the ribbon beside this one (at a fork or a merge): its place there and by how
   * much a heading changes (`turn`, rad). null: no other ribbon there. `up`: the point must
   * lie on the other one's road, or anywhere up to its barrier.
   */
  across(s: number, d: number, up: 'road' | 'wall'): { s: number; d: number; turn: number } | null {
    if (!this.cuts.length) return null;
    const c = this.cutOf(s);
    if (c) {
      const at = c.ms[Math.max(0, Math.min(c.n - 1, Math.round((s - CUT * (c.i + 1)) / DS)))];
      if (Number.isNaN(at)) return null;
      const i = Math.round(at / DS);
      return this.beside(s, d, i - 24, i + 24, 0, this.n, up === 'road' ? this.road : this.wall);
    }
    for (const x of this.cuts) {
      const p = this.wrap(s - x.s0);
      if (p > x.span) continue;
      // only its ends lie beside the track: look at the half this place belongs to
      const [i0, i1] = p < x.span / 2 ? [0, x.n >> 1] : [x.n >> 1, x.n - 1];
      const hit = this.beside(s, d, i0, i1, x.base, x.n, up === 'road' ? x.road : x.wall);
      if (hit) return { ...hit, s: hit.s + CUT * (x.i + 1) };
    }
    return null;
  }

  /** Looks for the point (s, d) on the samples i0 … i1 of the ribbon at `base` (`n` samples). */
  private beside(s: number, d: number, i0: number, i1: number, base: number, n: number, w: number) {
    const f = this.frame(s, newFrame());
    const x = f.x + f.bx * d,
      y = f.y + f.by * d,
      z = f.z + f.bz * d;
    let best = -1,
      dist = Infinity;
    for (let k = i0; k <= i1; k++) {
      const i = base ? base + k : ((k % n) + n) % n;
      if (Math.abs(this.py[i] - y) > 1) continue;
      const q = (this.px[i] - x) ** 2 + (this.pz[i] - z) ** 2;
      if (q < dist) {
        dist = q;
        best = i;
      }
    }
    if (best < 0) return null;
    const rx = x - this.px[best],
      rz = z - this.pz[best];
    const side = rx * this.bx[best] + rz * this.bz[best],
      along = rx * this.tx[best] + rz * this.tz[best];
    if (Math.abs(side) > w || Math.abs(along) > DS * 1.5) return null;
    const turn = Math.atan2(
      f.tx * this.bx[best] + f.tz * this.bz[best],
      f.tx * this.tx[best] + f.tz * this.tz[best],
    );
    const at = (best - base) * DS + along;
    if (base && (at < 0 || at > (n - 1) * DS)) return null;
    return { s: base ? at : this.wrap(at), d: side, turn };
  }

  /** s into 0 … L; past the ends of a shortcut it goes on along the track */
  wrap(s: number): number {
    const L = this.L;
    if (s > CUT / 2) {
      const c = this.cutOf(s);
      if (!c) return 0;
      const x = s - CUT * (c.i + 1);
      if (x >= 0 && x <= c.len) return s;
      s = x < 0 ? c.s0 + x : c.s0 + c.span + x - c.len;
    }
    return ((s % L) + L) % L;
  }

  /** the shortest way from a to b along the ring (−L/2 … L/2); on one shortcut: along it */
  delta(a: number, b: number): number {
    const L = this.L;
    if (a > CUT / 2 || b > CUT / 2) {
      if (this.cutOf(a) === this.cutOf(b)) return b - a;
      a = this.progress(a);
      b = this.progress(b);
    }
    let d = (b - a) % L;
    if (d > L / 2) d -= L;
    if (d < -L / 2) d += L;
    return d;
  }

  /** The frame at s (linear between samples), written into `o`. */
  frame(s: number, o: Frame): Frame {
    const n = this.n;
    s = this.wrap(s);
    const c = this.cutOf(s);
    const q = (c ? s - CUT * (c.i + 1) : s) / DS;
    const f = q - Math.floor(q),
      g = 1 - f;
    let i = Math.floor(q) % n,
      j = (i + 1) % n;
    if (c) {
      i = c.base + Math.min(c.n - 1, Math.floor(q));
      j = Math.min(c.base + c.n - 1, i + 1);
    }
    o.x = this.px[i] * g + this.px[j] * f;
    o.y = this.py[i] * g + this.py[j] * f;
    o.z = this.pz[i] * g + this.pz[j] * f;
    o.tx = this.tx[i] * g + this.tx[j] * f;
    o.ty = this.ty[i] * g + this.ty[j] * f;
    o.tz = this.tz[i] * g + this.tz[j] * f;
    o.ux = this.ux[i] * g + this.ux[j] * f;
    o.uy = this.uy[i] * g + this.uy[j] * f;
    o.uz = this.uz[i] * g + this.uz[j] * f;
    o.bx = this.bx[i] * g + this.bx[j] * f;
    o.by = this.by[i] * g + this.by[j] * f;
    o.bz = this.bz[i] * g + this.bz[j] * f;
    o.kg = this.kg[i] * g + this.kg[j] * f;
    o.kn = this.kn[i] * g + this.kn[j] * f;
    return o;
  }

  flagsAt(s: number): number {
    s = this.wrap(s);
    const c = this.cutOf(s);
    return this.flags[
      c
        ? c.base + Math.min(c.n - 1, Math.floor((s - CUT * (c.i + 1)) / DS))
        : Math.floor(s / DS) % this.n
    ];
  }

  /** The closest safe place at or before s (respawn); on a shortcut: before its fork. */
  safeBefore(s: number): number {
    const n = this.n;
    const c = this.cutOf(s);
    let i = Math.floor(this.wrap(c ? c.s0 - 5 : s) / DS) % n;
    for (let k = 0; k < n; k++, i = (i - 1 + n) % n) if (this.flags[i] & F_SAFE) return i * DS;
    return 0;
  }

  /** Is (s, d) on a boost pad? */
  padAt(s: number, d: number): boolean {
    for (const p of this.pads)
      if (d >= p.d0 && d <= p.d1 && this.apart(p.s0, s) >= 0 && this.apart(p.s0, s) <= p.s1 - p.s0)
        return true;
    return false;
  }

  /** A point in track coordinates (h: metres above the road) → world. */
  toWorld(s: number, d: number, h: number, f: Frame): { x: number; y: number; z: number } {
    this.frame(s, f);
    return {
      x: f.x + f.bx * d + f.ux * h,
      y: f.y + f.by * d + f.uy * h,
      z: f.z + f.bz * d + f.uz * h,
    };
  }

  /** The start grid: place i of the race. */
  grid(i: number): { s: number; d: number } {
    const row = Math.floor(i / 2);
    return {
      s: this.wrap(-5 - row * 5 - (i % 2) * 2),
      d: (i % 2 ? -1 : 1) * this.road * 0.4,
    };
  }
}
