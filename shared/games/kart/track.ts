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
 * World axes: x / z on the ground, y up (as the 3D kit).
 */

/** metres between two samples */
export const DS = 0.5;
/** half the width of a boost pad (m) */
const PAD_HALF = 2.1;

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

export interface TrackDef {
  id: string;
  /** half the width of the asphalt (m) */
  road: number;
  /** distance from the centre line to the barrier (m); between road and wall: grass */
  wall: number;
  segs: Seg[];
  /** colours for the scene */
  theme: {
    sky: number;
    ground: number;
    grass: number;
    wall: [number, number];
    /** dark: dim light, the barriers and kerbs glow */
    night?: boolean;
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

export class Track {
  def: TrackDef;
  id: string;
  /** samples */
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
  }

  /** s into 0 … L */
  wrap(s: number): number {
    const L = this.L;
    return ((s % L) + L) % L;
  }

  /** the shortest way from a to b along the ring (−L/2 … L/2) */
  delta(a: number, b: number): number {
    const L = this.L;
    let d = (b - a) % L;
    if (d > L / 2) d -= L;
    if (d < -L / 2) d += L;
    return d;
  }

  /** The frame at s (linear between samples), written into `o`. */
  frame(s: number, o: Frame): Frame {
    const n = this.n;
    const q = this.wrap(s) / DS;
    const i = Math.floor(q) % n,
      j = (i + 1) % n,
      f = q - Math.floor(q),
      g = 1 - f;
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
    return this.flags[Math.floor(this.wrap(s) / DS) % this.n];
  }

  /** The closest safe place at or before s (respawn). */
  safeBefore(s: number): number {
    const n = this.n;
    let i = Math.floor(this.wrap(s) / DS) % n;
    for (let k = 0; k < n; k++, i = (i - 1 + n) % n) if (this.flags[i] & F_SAFE) return i * DS;
    return 0;
  }

  /** Is (s, d) on a boost pad? */
  padAt(s: number, d: number): boolean {
    for (const p of this.pads)
      if (d >= p.d0 && d <= p.d1 && this.delta(p.s0, s) >= 0 && this.delta(s, p.s1) >= 0)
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
