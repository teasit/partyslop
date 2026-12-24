/**
 * Golf – the clubs, the course (generated from a seed, the same on the server and the TV), the
 * terrain and the contract of the game. The swing is measured on the phone (shared/golf-swing.ts),
 * the ball is flown on the server (server/games/golf/sim.ts) and replayed on the TV.
 *
 * Course coordinates (metres): x to the right, y forward (tee → green), z up. The tee is at (0, 0).
 */
import type { Pose } from '../items.ts';
import type { GolfSwing, SwingTrace } from '../golf-swing.ts';
import { rng } from '../rng.ts';

export { rng };

// ------------------------------------------------------------------ clubs

export interface Club {
  id: string;
  /** short label on the phone and the TV */
  short: string;
  /** degrees */
  loft: number;
  /** carry in metres of a full swing (power 1) on flat ground without wind */
  carry: number;
  /** back spin in rpm */
  spin: number;
  putter?: boolean;
}

export const CLUBS: Club[] = [
  { id: 'driver', short: '1H', loft: 10.5, carry: 212, spin: 2700 },
  { id: 'wood3', short: '3H', loft: 15, carry: 192, spin: 3400 },
  { id: 'iron5', short: '5E', loft: 24, carry: 162, spin: 5000 },
  { id: 'iron7', short: '7E', loft: 32, carry: 140, spin: 6600 },
  { id: 'iron9', short: '9E', loft: 41, carry: 116, spin: 8000 },
  { id: 'pw', short: 'PW', loft: 46, carry: 100, spin: 8800 },
  { id: 'sw', short: 'SW', loft: 56, carry: 76, spin: 9800 },
  { id: 'putter', short: 'P', loft: 3, carry: 0, spin: 0, putter: true },
];
export const PUTTER = CLUBS.length - 1;

/** turning rate of the club (rad/s) at the impact that counts as a full swing (power 1) */
export const FULL_RATE = 13;
/** putter: ball speed (m/s) per rad/s of the stroke */
export const PUTT_K = 1.15;
/** the hole: radius of the cup and of the ball (m) */
export const CUP_R = 0.054;
export const BALL_R = 0.0214;
/** the ball drops when its centre comes this close to the middle of the cup (a little generous) */
export const CAPTURE_R = CUP_R + BALL_R * 0.6;
/** a ball resting this close to the hole is given (holed with the next stroke) */
export const GIMME = 0.6;
/** strokes over par after which a player picks up */
export const MAX_OVER = 4;

export type Lie =
  'tee' | 'fairway' | 'rough' | 'deep' | 'bunker' | 'fringe' | 'green' | 'water' | 'oob';

/** How a lie takes power from a full swing (and how hard it is to spin the ball from it). */
export const LIE_POWER: Record<Lie, number> = {
  tee: 1,
  fairway: 1,
  fringe: 0.97,
  green: 0.95,
  rough: 0.84,
  deep: 0.66,
  bunker: 0.72,
  water: 0.5,
  oob: 0.5,
};

/** A good club for a distance from a lie (index into CLUBS). */
export function recommendClub(dist: number, lie: Lie): number {
  if (lie === 'green' || (lie === 'fringe' && dist < 18) || dist < 7) return PUTTER;
  if (lie === 'bunker' && dist < 60) return CLUBS.findIndex((c) => c.id === 'sw');
  const p = LIE_POWER[lie];
  // the shortest club that gets there with a normal swing (90 %), else the longest
  for (let i = PUTTER - 1; i >= 0; i--) {
    if (i === 0 && lie !== 'tee') continue;
    if (CLUBS[i].carry * 1.06 * p * 0.95 >= dist) return i;
  }
  return lie === 'tee' ? 0 : 1;
}

// ------------------------------------------------------------------ randomness

// ------------------------------------------------------------------ the course

export interface Ellipse {
  x: number;
  y: number;
  rx: number;
  ry: number;
  /** radians */
  rot: number;
}

export interface Tree {
  x: number;
  y: number;
  /** height of the whole tree (m) */
  h: number;
  /** radius of the crown */
  r: number;
  kind: 0 | 1 | 2;
}

export interface Hole {
  /** 0-based */
  n: number;
  par: number;
  /** centre line from the tee to the middle of the green */
  path: [number, number][];
  /** length along the path (m) */
  length: number;
  /** half width of the fairway */
  fw: number;
  /** where the fairway starts (m along the path) */
  fwStart: number;
  green: Ellipse;
  pin: [number, number];
  /** slope of the green: height change per metre in x and y */
  tilt: [number, number];
  bunkers: Ellipse[];
  water: Ellipse[];
  waterLevel: number;
  trees: Tree[];
  bounds: { x0: number; x1: number; y0: number; y1: number };
  /** noise of the ground */
  waves: [number, number, number, number, number][];
}

const PARS = [4, 3, 5, 4, 4, 3, 5, 4, 3];

/** The par of hole n of a course. */
export const parOf = (seed: number, n: number) => PARS[(n + (seed % 4)) % PARS.length];

/** Generates hole `n` of the course `seed` (deterministic: the server and the TV get the same). */
export function makeHole(seed: number, n: number): Hole {
  const r = rng((seed * 7919 + n * 104729 + 17) >>> 0);
  const between = (a: number, b: number) => a + (b - a) * r();
  const side = () => (r() < 0.5 ? -1 : 1);
  const par = parOf(seed, n);
  const L = par === 3 ? between(115, 175) : par === 4 ? between(275, 365) : between(420, 475);
  // the centre line: straight (par 3), one dogleg (par 4), two bends (par 5)
  const path: [number, number][] = [[0, 0]];
  if (par === 3) path.push([between(-18, 18), L]);
  else if (par === 4) {
    const bend = between(0.55, 0.7);
    const cx = side() * between(6, 34);
    path.push([cx, L * bend], [cx + side() * between(0, 30), L]);
  } else {
    const a = side() * between(5, 28);
    const b = a + side() * between(10, 38);
    path.push([a, L * 0.42], [b, L * 0.74], [b + side() * between(0, 24), L]);
  }
  // scale the path so its length is L
  let len = 0;
  for (let i = 1; i < path.length; i++)
    len += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
  const k = L / len;
  for (const p of path) {
    p[0] *= k;
    p[1] *= k;
  }
  const end = path[path.length - 1];
  const gr = par === 3 ? between(10, 13) : between(12.5, 16);
  const green: Ellipse = {
    x: end[0],
    y: end[1],
    rx: gr * between(0.85, 1.15),
    ry: gr * between(0.85, 1.2),
    rot: between(-0.6, 0.6),
  };
  const pa = r() * Math.PI * 2;
  const pr = r() * 0.6;
  const pin: [number, number] = [
    green.x + Math.cos(pa) * green.rx * pr,
    green.y + Math.sin(pa) * green.ry * pr,
  ];
  const ta = r() * Math.PI * 2;
  const tm = between(0.005, 0.014);
  const tilt: [number, number] = [Math.cos(ta) * tm, Math.sin(ta) * tm];
  const fw = par === 3 ? 10 : between(15, 20);
  const fwStart = par === 3 ? Math.max(0, L - 45) : between(28, 45);

  const hole: Hole = {
    n,
    par,
    path,
    length: Math.round(L),
    fw,
    fwStart,
    green,
    pin,
    tilt,
    bunkers: [],
    water: [],
    waterLevel: 0,
    trees: [],
    bounds: { x0: 0, x1: 0, y0: -40, y1: L + 50 },
    waves: Array.from({ length: 5 }, (_, i) => {
      const a = r() * Math.PI * 2;
      const wl = [140, 95, 60, 37, 22][i];
      return [
        Math.cos(a) / wl,
        Math.sin(a) / wl,
        r() * Math.PI * 2,
        [2.2, 1.4, 0.7, 0.35, 0.15][i],
        0,
      ];
    }),
  };

  // greenside bunkers
  const nb = 1 + Math.floor(r() * 3);
  const used: number[] = [];
  for (let i = 0; i < nb; i++) {
    let a = 0;
    for (let tries = 0; tries < 8; tries++) {
      a = r() * Math.PI * 2;
      // not right in front of the green (the way in stays open on short holes)
      if (Math.sin(a) < -0.85 && par === 3) continue;
      if (used.every((u) => Math.abs(Math.atan2(Math.sin(a - u), Math.cos(a - u))) > 0.9)) break;
    }
    used.push(a);
    const d = gr + between(3, 5.5);
    hole.bunkers.push({
      x: green.x + Math.cos(a) * d,
      y: green.y + Math.sin(a) * d,
      rx: between(4.5, 7.5),
      ry: between(2.6, 4.2),
      rot: a + Math.PI / 2,
    });
  }
  // fairway bunkers where the drives land
  if (par > 3) {
    const nf = 1 + Math.floor(r() * 2);
    for (let i = 0; i < nf; i++) {
      const at = pointAt(path, between(195, 245));
      const s = side();
      hole.bunkers.push({
        x: at.x + at.nx * s * (fw - between(0, 4)),
        y: at.y + at.ny * s * (fw - between(0, 4)),
        rx: between(5, 9),
        ry: between(3, 5),
        rot: at.ang + between(-0.3, 0.3),
      });
    }
  }
  // water
  const wr = r();
  if (par === 3 && wr < 0.45) {
    // in front of the green, with a strip of fairway between them
    const ry = between(5, 8);
    const at = pointAt(path, L - gr * 1.25 - ry - between(7, 12));
    hole.water.push({ x: at.x, y: at.y, rx: between(16, 26), ry, rot: at.ang });
  } else if (par === 4 && wr < 0.35) {
    const at = pointAt(path, between(140, 230));
    const s = side();
    hole.water.push({
      x: at.x + at.nx * s * (fw + 14),
      y: at.y + at.ny * s * (fw + 14),
      rx: between(10, 16),
      ry: between(22, 40),
      rot: at.ang,
    });
  } else if (par === 5 && wr < 0.5) {
    // a creek across the fairway – the second shot has to carry it
    const at = pointAt(path, L * between(0.58, 0.68));
    hole.water.push({ x: at.x, y: at.y, rx: 60, ry: between(5, 7), rot: at.ang });
  }
  hole.waterLevel = hole.water.length
    ? Math.min(...hole.water.map((w) => baseHeight(hole, w.x, w.y))) - 0.7
    : 0;

  // trees: a forest band along both sides, some single trees in the rough, a few behind the green
  const xs = path.map((p) => p[0]);
  hole.bounds.x0 = Math.min(...xs) - 80;
  hole.bounds.x1 = Math.max(...xs) + 80;
  for (let s = -10; s < L + 40; s += 5.5) {
    const at = pointAt(path, Math.max(0, Math.min(L, s)));
    for (const sd of [-1, 1]) {
      const d0 = 36 + r() * 6;
      for (let d = d0; d < 74; d += 6.5 + r() * 5) {
        const x = at.x + at.nx * sd * d + (r() - 0.5) * 4;
        const y = at.y + at.ny * sd * d + (r() - 0.5) * 4 + (s > L ? s - L : 0);
        hole.trees.push(tree(r, x, y));
      }
    }
  }
  for (let i = 0; i < 6; i++) {
    const at = pointAt(path, between(40, L - 30));
    const d = (fw + between(8, 18)) * side();
    hole.trees.push(tree(r, at.x + at.nx * d, at.y + at.ny * d));
  }
  for (let i = 0; i < 7; i++) {
    const a = Math.PI * 0.5 + (r() - 0.5) * 2.4;
    const d = gr + between(16, 30);
    hole.trees.push(tree(r, green.x + Math.cos(a) * d, green.y + Math.sin(a) * d));
  }
  // nothing grows in water, bunkers, on the green or on the tee
  hole.trees = hole.trees.filter((t) => {
    const s = surfaceAt(hole, t.x, t.y);
    return (
      s !== 'water' &&
      s !== 'bunker' &&
      s !== 'green' &&
      s !== 'fringe' &&
      s !== 'fairway' &&
      Math.hypot(t.x, t.y) > 14
    );
  });
  return hole;
}

function tree(r: () => number, x: number, y: number): Tree {
  const kind = Math.floor(r() * 3) as 0 | 1 | 2;
  const h = kind === 0 ? 9 + r() * 5 : kind === 1 ? 7 + r() * 4 : 11 + r() * 5;
  return { x, y, h, r: kind === 2 ? 2.6 + r() : 3 + r() * 1.5, kind };
}

/** The point at distance `s` along the path: position, normal (to the right) and direction. */
export function pointAt(
  path: [number, number][],
  s: number,
): { x: number; y: number; nx: number; ny: number; ang: number } {
  let left = Math.max(0, s);
  for (let i = 1; i < path.length; i++) {
    const [x0, y0] = path[i - 1];
    const [x1, y1] = path[i];
    const l = Math.hypot(x1 - x0, y1 - y0);
    if (left <= l || i === path.length - 1) {
      const t = Math.min(1, left / (l || 1));
      const dx = (x1 - x0) / (l || 1),
        dy = (y1 - y0) / (l || 1);
      return {
        x: x0 + (x1 - x0) * t,
        y: y0 + (y1 - y0) * t,
        nx: dy,
        ny: -dx,
        ang: Math.atan2(dy, dx),
      };
    }
    left -= l;
  }
  return { x: 0, y: 0, nx: 1, ny: 0, ang: Math.PI / 2 };
}

/** Distance of a point to the centre line and how far along it lies. */
export function toPath(path: [number, number][], x: number, y: number): { d: number; s: number } {
  let best = Infinity;
  let bestS = 0;
  let acc = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i];
    const dx = b[0] - a[0],
      dy = b[1] - a[1];
    const l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2));
    const px = a[0] + dx * t - x,
      py = a[1] + dy * t - y;
    const d2 = px * px + py * py;
    const l = Math.sqrt(l2);
    if (d2 < best) {
      best = d2;
      bestS = acc + t * l;
    }
    acc += l;
  }
  return { d: Math.sqrt(best), s: bestS };
}

/** Distance of a point to the centre line (toPath without the object: for every step of a ball). */
function pathDist(path: [number, number][], x: number, y: number): number {
  let best = Infinity;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i];
    const dx = b[0] - a[0],
      dy = b[1] - a[1];
    const t = Math.max(
      0,
      Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)),
    );
    const px = a[0] + dx * t - x,
      py = a[1] + dy * t - y;
    const d2 = px * px + py * py;
    if (d2 < best) best = d2;
  }
  return Math.sqrt(best);
}

/** < 1 inside the ellipse, 1 on its edge. */
export function inEllipse(e: Ellipse, x: number, y: number): number {
  const c = Math.cos(e.rot),
    s = Math.sin(e.rot);
  const dx = x - e.x,
    dy = y - e.y;
  const u = (dx * c + dy * s) / e.rx;
  const v = (-dx * s + dy * c) / e.ry;
  return Math.sqrt(u * u + v * v);
}

/**
 * inEllipse(e, x, y) can't be below `k`: farther away than k × its longer radius. Cheap, and true
 * for nearly every bunker and pond – the ground is asked for thousands of times per shot.
 */
function farFrom(e: Ellipse, x: number, y: number, k: number): boolean {
  const dx = x - e.x,
    dy = y - e.y;
  const r = (e.rx > e.ry ? e.rx : e.ry) * k;
  return dx * dx + dy * dy > r * r;
}

/** The half width of the fairway at distance s along the path (wavy, narrower towards the green). */
export function fairwayHalf(h: Hole, s: number): number {
  const wave = 1 + 0.12 * Math.sin(s * 0.045 + h.n) + 0.06 * Math.sin(s * 0.13 + h.par);
  const near = Math.max(0, Math.min(1, (h.length - s) / 60));
  return h.fw * wave * (0.72 + 0.28 * near);
}

/** Beyond this distance from the centre line the ball is out of bounds. */
export const OOB_DIST = 78;
const ROUGH_DIST = 33;

/** What the ground is at a point. */
export function surfaceAt(h: Hole, x: number, y: number): Lie {
  for (const w of h.water) if (!farFrom(w, x, y, 1) && inEllipse(w, x, y) < 1) return 'water';
  const g = inEllipse(h.green, x, y);
  if (g < 1) return 'green';
  for (const b of h.bunkers) if (!farFrom(b, x, y, 1) && inEllipse(b, x, y) < 1) return 'bunker';
  if (g < 1 + 2.2 / Math.min(h.green.rx, h.green.ry)) return 'fringe';
  if (Math.abs(x) < 3.5 && y > -4 && y < 4) return 'tee';
  const { d, s } = toPath(h.path, x, y);
  if (y < h.bounds.y0 + 2 || y > h.bounds.y1 - 2 || d > OOB_DIST) return 'oob';
  if (s >= h.fwStart && s <= h.length - 4 && d < fairwayHalf(h, s)) return 'fairway';
  if (d < ROUGH_DIST) return 'rough';
  return 'deep';
}

const smooth = (t: number) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

/** The rolling ground without the features (tee, green, bunkers, water). */
export function baseHeight(h: Hole, x: number, y: number): number {
  let z = 0;
  for (const w of h.waves) z += Math.sin(x * w[0] + y * w[1] + w[2]) * w[3];
  // the rough rises a little towards the forest: the hole lies in a valley
  return z + smooth((pathDist(h.path, x, y) - 25) / 50) * 4;
}

/** The ground height at a point (m). */
export function heightAt(h: Hole, x: number, y: number): number {
  let z = baseHeight(h, x, y);
  // the tee box: flat, a little raised
  const tb = Math.max(Math.abs(x) / 4.5, Math.abs(y) / 5);
  if (tb < 1.6) {
    const teeH = baseHeight(h, 0, 0) + 0.35;
    z += (teeH - z) * smooth((1.6 - tb) / 0.6);
  }
  // the green: a tilted plane with a soft swell
  const g = inEllipse(h.green, x, y);
  if (g < 2) {
    const gz =
      baseHeight(h, h.green.x, h.green.y) +
      0.25 +
      h.tilt[0] * (x - h.green.x) +
      h.tilt[1] * (y - h.green.y) +
      0.035 * Math.sin((x - h.green.x) * 0.3 + h.n) * Math.cos((y - h.green.y) * 0.26);
    // flat on the green and the fringe, blending into the ground outside
    z += (gz - z) * smooth((2 - g) / 0.8);
  }
  for (const b of h.bunkers) {
    const e = inEllipse(b, x, y);
    if (e < 1.3) z -= 0.5 * smooth((1.3 - e) / 0.5);
  }
  for (const w of h.water) {
    const e = inEllipse(w, x, y);
    if (e < 1.35) z += (h.waterLevel - 0.4 - z) * smooth((1.35 - e) / 0.45);
  }
  return z;
}

/** The slope of the ground: gradient (dz/dx, dz/dy). */
export function slopeAt(h: Hole, x: number, y: number): [number, number] {
  const e = 0.25;
  return [
    (heightAt(h, x + e, y) - heightAt(h, x - e, y)) / (2 * e),
    (heightAt(h, x, y + e) - heightAt(h, x, y - e)) / (2 * e),
  ];
}

/** Direction from a point towards another: degrees, 0 = +y (down the hole), + = to the right. */
export const bearing = (fx: number, fy: number, tx: number, ty: number) =>
  (Math.atan2(tx - fx, ty - fy) * 180) / Math.PI;

/**
 * Where to aim from a ball: at the pin – unless the pin is beyond the reach of the club around a
 * dogleg, then at the point of the centre line where the club gets to.
 */
export function aimFrom(h: Hole, x: number, y: number, club: number): number {
  const dist = Math.hypot(h.pin[0] - x, h.pin[1] - y);
  const c = CLUBS[club];
  const reach = c.putter ? Infinity : c.carry * 1.08;
  if (dist <= reach) return bearing(x, y, h.pin[0], h.pin[1]);
  const { s } = toPath(h.path, x, y);
  const p = pointAt(h.path, Math.min(h.length, s + reach));
  return bearing(x, y, p.x, p.y);
}

// ------------------------------------------------------------------ scoring

export const SCORE_NAMES = [
  'holeInOne',
  'albatross',
  'eagle',
  'birdie',
  'par',
  'bogey',
  'double',
  'triple',
  'worse',
] as const;
export type ScoreName = (typeof SCORE_NAMES)[number];

export function scoreName(strokes: number, par: number): ScoreName {
  if (strokes === 1) return 'holeInOne';
  const d = strokes - par;
  if (d <= -3) return 'albatross';
  if (d === -2) return 'eagle';
  if (d === -1) return 'birdie';
  if (d === 0) return 'par';
  if (d === 1) return 'bogey';
  if (d === 2) return 'double';
  if (d === 3) return 'triple';
  return 'worse';
}

/** The pose of the golfer after holing out. */
export const REACTION: Record<ScoreName, Pose> = {
  holeInOne: 'laughing',
  albatross: 'laughing',
  eagle: 'happy',
  birdie: 'happy',
  par: 'proud',
  bogey: 'thinking',
  double: 'disappointed',
  triple: 'sad',
  worse: 'angry',
};

/** "+3", "−1", "E" (even) */
export const toParText = (d: number) => (d === 0 ? 'E' : d > 0 ? `+${d}` : `−${-d}`);

// ------------------------------------------------------------------ contract

export interface GolfSettings {
  holes: number;
  /** seconds per shot */
  shotTime: number;
  wind: boolean;
  /** aim by turning the body (the compass of the phone) */
  compass: boolean;
}

export interface Wind {
  /** m/s */
  speed: number;
  /** where it blows to: degrees, 0 = +y, + = to the right */
  dir: number;
}

export interface BallState {
  pid: string;
  x: number;
  y: number;
  lie: Lie;
  /** strokes on this hole */
  strokes: number;
  holed: boolean;
  /** picked up after MAX_OVER over par */
  picked: boolean;
}

export interface GolfCard {
  pid: string;
  /** strokes per hole (null: not finished yet) */
  holes: (number | null)[];
  total: number;
  /** strokes − par of the finished holes */
  toPar: number;
}

/** The choice to drop the ball on the fairway instead of playing it from where it is. */
export interface GolfRelief {
  why: 'water' | 'oob' | 'deep';
  /** strokes it costs on top of those already counted */
  cost: 0 | 1;
  /** metres to the pin from the drop */
  dist: number;
}

export interface GolfTurn {
  pid: string;
  endsAt: number;
  strokes: number;
  lie: Lie;
  /** metres to the pin */
  dist: number;
  club: number;
  recommended: number;
  /** direction to aim at (degrees, see bearing) without the player's correction */
  aimBase: number;
  /** the player's correction (◀ ▶ and the compass) */
  aim: number;
  lefty: boolean;
  /** the ball went into the water, out of bounds or into the woods: it may go to the fairway */
  relief: GolfRelief | null;
}

/** One frame of the ball: x, y, z in cm. */
export const SHOT_FPS = 30;

export type ShotEvent = 'bounce' | 'tree' | 'splash' | 'cup' | 'lip' | 'pin' | 'rest';

export interface ShotResult {
  /** counts up with every shot (the TV plays it when it changes) */
  id: number;
  pid: string;
  club: number;
  from: [number, number];
  fromLie: Lie;
  /** x, y, z (cm) per frame at SHOT_FPS */
  frames: number[];
  /** [frame, event] */
  events: [number, ShotEvent][];
  /** frame where the ball first touched the ground */
  landAt: number;
  to: [number, number];
  lie: Lie;
  holed: boolean;
  penalty: 'water' | 'oob' | null;
  /** where the next shot is played from (after a penalty: the drop) */
  next: [number, number];
  carry: number;
  total: number;
  ballKmh: number;
  clubKmh: number;
  /** the swing as measured (null: automatic shot) */
  swing: GolfSwing | null;
  trace: SwingTrace | null;
  auto: boolean;
  /** strokes on this hole after this shot (incl. penalty) */
  strokes: number;
  /** the hole is finished for this player with this shot */
  outcome: ScoreName | 'picked' | null;
  /** the ball rests this close to the hole and is given */
  gimme: boolean;
  /** the pose of the golfer after the shot */
  pose: Pose;
  /** the direction aimed at (degrees) */
  aim: number;
  /** what went wrong (null: automatic shot) */
  why: ShotWhy | null;
}

/** Where a phone is on the range: calibration swings so far, calibrated, without sensors. */
export interface RangeProgress {
  pid: string;
  /** calibration swings done */
  n: number;
  cal: boolean;
  meter: boolean;
}

/** swings the calibration learns from */
export const CALIB_SWINGS = 3;

/** A practice shot on the range before the round. */
export interface PracticeShot {
  id: number;
  pid: string;
  club: number;
  /** x, y, z (cm) per frame at SHOT_FPS, from the mat at (0, 0) towards +y */
  frames: number[];
  landAt: number;
  carry: number;
  total: number;
  ballKmh: number;
  clubKmh: number;
  swing: GolfSwing;
  trace: SwingTrace | null;
  why: ShotWhy;
}

export type PracticeLite = Omit<PracticeShot, 'frames' | 'trace'>;

// ------------------------------------------------------------------ the driving range

/** The practice range before the round: a wide flat field without trees, water or a reachable hole. */
export function makeRange(): Hole {
  return {
    n: -1,
    par: 4,
    path: [
      [0, 0],
      [0, 380],
    ],
    length: 380,
    fw: 45,
    fwStart: 0,
    green: { x: 0, y: 470, rx: 4, ry: 4, rot: 0 },
    pin: [0, 470],
    tilt: [0, 0],
    bunkers: [],
    water: [],
    waterLevel: -50,
    trees: [],
    bounds: { x0: -160, x1: 160, y0: -20, y1: 480 },
    waves: [],
  };
}

// ------------------------------------------------------------------ why the ball went there

/** One reason of a shot: a text key (golf.why.<k>, with a tip at golf.tip.<k>) and a number. */
export interface WhyReason {
  k: WhyKey;
  n?: number;
}

export type WhyKey =
  | 'faceRight'
  | 'faceLeft'
  | 'slice'
  | 'hook'
  | 'pathRight'
  | 'pathLeft'
  | 'contact'
  | 'tempo'
  | 'wind'
  | 'slope'
  | 'scatter'
  | 'shortBack'
  | 'slow'
  | 'stopped'
  | 'fat'
  | 'thin'
  | 'lie'
  | 'clubShort'
  | 'tooFast'
  | 'clubLong'
  | 'puttSoft'
  | 'puttHard'
  | 'good';

/** What went wrong with a shot, measured against what the player aimed at. */
export interface ShotWhy {
  /** metres off the aim line at the landing (putts: at rest), + = right */
  side: number;
  /**
   * metres too long (+) or too short (−) at the landing (putts: at rest) against the goal: the pin
   * if in reach, else a full shot of the club
   */
  long: number;
  /** the main reasons, the most important first (at most two) */
  reasons: WhyReason[];
}

export interface WhyInput {
  swing: GolfSwing | null;
  club: number;
  fromLie: Lie;
  from: [number, number];
  /** the direction aimed at (degrees, see bearing) */
  aim: number;
  /** where the ball first touched the ground (null: it never flew, e.g. a putt) */
  land: [number, number] | null;
  to: [number, number];
  /** metres to the pin before the shot */
  dist: number;
  /** power of the swing (0 … 1.2, see launchOf) */
  power: number;
  wind: Wind;
  holed: boolean;
}

/**
 * Why did the ball go where it went? Compares the shot with the aim (direction) and the goal
 * (length) and names the swing faults that explain the miss – the numbers launchOf turned into
 * the ball: face and path → start direction and curve, speed/backswing/follow-through/contact →
 * length, tempo and contact → scatter.
 */
export function diagnose(w: WhyInput): ShotWhy {
  const c = CLUBS[w.club];
  const a = (w.aim * Math.PI) / 180;
  const fwd = [Math.sin(a), Math.cos(a)];
  const right = [Math.cos(a), -Math.sin(a)];
  const at = (p: [number, number]) => {
    const dx = p[0] - w.from[0],
      dy = p[1] - w.from[1];
    return { along: dx * fwd[0] + dy * fwd[1], side: dx * right[0] + dy * right[1] };
  };
  const rest = at(w.to);
  const land = c.putter || !w.land ? rest : at(w.land);
  const goal = c.putter ? w.dist : Math.min(w.dist, c.carry * 1.08);
  const side = land.side;
  // the swing decides where the ball comes down (the roll after it is the ground's): full shots
  // are measured at the landing, putts at rest
  const long = (c.putter ? rest.along : land.along) - goal;
  const s = w.swing;
  const out: { r: WhyReason; weight: number }[] = [];
  const add = (k: WhyKey, weight: number, n?: number) =>
    out.push({ r: n === undefined ? { k } : { k, n: Math.round(n) }, weight });
  if (!s || w.holed) return { side, long, reasons: [] };

  if (c.putter) {
    const by = Math.abs(long);
    if (long < -0.5) add('puttSoft', by);
    else if (long > 0.8) add('puttHard', by);
    if (Math.abs(side) > 0.35) {
      // the face sends the ball off line; if it was square, the green broke it
      if (Math.abs(s.face) >= 2 && Math.sign(s.face) === Math.sign(side))
        add(s.face > 0 ? 'faceRight' : 'faceLeft', Math.abs(side) * 2, Math.abs(s.face));
      else add('slope', Math.abs(side) * 1.5);
    }
    if (!out.length) add('good', 0);
    return { side, long, reasons: out.sort((x, y) => y.weight - x.weight).map((o) => o.r) };
  }

  // direction: off by more than a few metres (or a few degrees) at the landing
  const offDeg = (Math.atan2(Math.abs(side), Math.max(1, land.along)) * 180) / Math.PI;
  if (Math.abs(side) > 4 && offDeg > 2.5) {
    const sgn = Math.sign(side);
    const face = s.face,
      path = s.path,
      curve = face - path;
    // what pushed the ball to this side, in metres-ish weights
    if (Math.sign(face) === sgn && Math.abs(face) >= 2.5)
      add(face > 0 ? 'faceRight' : 'faceLeft', Math.abs(face) * 0.75, Math.abs(face));
    if (Math.sign(curve) === sgn && Math.abs(curve) >= 3)
      add(curve > 0 ? 'slice' : 'hook', Math.abs(curve) * 0.9);
    if (Math.sign(path) === sgn && Math.abs(path) >= 4)
      add(path > 0 ? 'pathRight' : 'pathLeft', Math.abs(path) * 0.25, Math.abs(path));
    const crossWind = w.wind.speed * Math.sin(((w.wind.dir - w.aim) * Math.PI) / 180);
    if (Math.sign(crossWind) === sgn && Math.abs(crossWind) > 2)
      add('wind', Math.abs(crossWind) * 0.6, w.wind.speed);
    if (!out.length) {
      if (!s.meter && Math.abs(Math.log(Math.max(0.3, s.tempo) / 3)) > 0.5)
        add('tempo', 1, s.tempo);
      else if (s.contact < 0.75) add('contact', 1);
      else add('scatter', 0.5);
    }
  }

  // length: clearly short or long against the goal
  const tol = Math.max(8, goal * 0.1);
  if (long < -tol) {
    if (s.strike === 'fat' && s.contact < 0.85) add('fat', 5 + (1 - s.contact) * 20);
    if (w.power < 0.9) {
      const capped = s.top < 150 && !s.meter;
      if (capped) add('shortBack', (1 - w.power) * 20, s.top);
      else if (s.follow < Math.max(25, 0.25 * s.top) && !s.meter) add('stopped', 6);
      else add('slow', (1 - w.power) * 20, w.power * 100);
    } else if (c.carry * 1.08 < w.dist) {
      // full power, but the club doesn't reach: no fault, a longer club
      add('clubShort', 3);
    }
    if (w.fromLie === 'rough' || w.fromLie === 'deep' || w.fromLie === 'bunker') add('lie', 4);
    const headWind = -w.wind.speed * Math.cos(((w.wind.dir - w.aim) * Math.PI) / 180);
    if (headWind > 3) add('wind', headWind * 0.8, w.wind.speed);
  } else if (long > tol) {
    if (s.strike === 'thin' && s.contact < 0.85) add('thin', 5);
    if (w.power > 1.02) add('tooFast', (w.power - 1) * 40, w.power * 100);
    else add('clubLong', 3);
    const tailWind = w.wind.speed * Math.cos(((w.wind.dir - w.aim) * Math.PI) / 180);
    if (tailWind > 3) add('wind', tailWind * 0.8, w.wind.speed);
  }
  if (!out.length) add('good', 0);
  return {
    side: Math.round(side * 10) / 10,
    long: Math.round(long * 10) / 10,
    reasons: out
      .sort((x, y) => y.weight - x.weight)
      .slice(0, 2)
      .map((o) => o.r),
  };
}

export type GolfPhase = 'flyover' | 'aim' | 'flight' | 'card' | 'done';

export type GolfHostView =
  | {
      /** the driving range: everybody calibrates and warms up, then says they are ready */
      screen: 'calib';
      key: string;
      endsAt: number;
      players: string[];
      /** ready to play */
      done: string[];
      holes: number;
      /** the last practice shot per player (for a TV that joins late) */
      last: PracticeLite[];
      /** how far each phone is with the calibration */
      progress: RangeProgress[];
    }
  | {
      screen: 'course';
      key: string;
      seed: number;
      /** 0-based */
      hole: number;
      holes: number;
      phase: GolfPhase;
      endsAt: number | null;
      balls: BallState[];
      turn: GolfTurn | null;
      shot: ShotResult | null;
      cards: GolfCard[];
      pars: number[];
      wind: Wind;
      order: string[];
    };

export type ShotLite = Omit<ShotResult, 'frames' | 'events' | 'trace'>;

export type GolfPlayerView =
  | {
      screen: 'calib';
      key: string;
      /** ready (or playing with the meter) */
      done: boolean;
      compass: boolean;
      /** the last practice shot, measured on the range */
      last: PracticeLite | null;
    }
  | {
      screen: 'wait';
      key: string;
      turn: string | null;
      hole: number;
      holes: number;
      par: number;
      ball: BallState | null;
      card: GolfCard;
      done: boolean;
      compass: boolean;
      /** this player's last shot: its feedback stays on the phone until the next turn */
      last: ShotLite | null;
    }
  | {
      screen: 'turn';
      key: string;
      hole: number;
      par: number;
      turn: GolfTurn;
      wind: Wind;
      compass: boolean;
    }
  | { screen: 'shot'; key: string; shot: ShotLite; par: number; card: GolfCard };

export type GolfMsg =
  /** the calibration is done (sensors: false → plays with the on-screen meter) */
  | { a: 'calib'; lefty: boolean; sensors: boolean }
  | { a: 'recalib' }
  | { a: 'club'; club: number }
  /** the aim correction in degrees */
  | { a: 'aim'; aim: number }
  /** live: the club angle (deg) and the state of the swing */
  | { a: 'pose'; th: number; st: PoseState }
  | { a: 'swing'; swing: GolfSwing; trace?: SwingTrace | null }
  /** take the relief of the turn: drop the ball on the fairway */
  | { a: 'drop' }
  /** how far the calibration is (for the TV) */
  | { a: 'progress'; n: number; cal: boolean; meter?: boolean }
  /** a practice shot on the range */
  | { a: 'practice'; club: number; swing: GolfSwing; trace?: SwingTrace | null };

export type PoseState = 'idle' | 'settle' | 'address' | 'swing';

export type GolfHostEvent =
  | { e: 'pose'; pid: string; th: number; st: PoseState }
  | { e: 'practice'; shot: PracticeShot }
  | { e: 'aim'; pid: string; aim: number }
  | { e: 'club'; pid: string; club: number; aimBase: number };

export type GolfTypes = {
  host: GolfHostView;
  player: GolfPlayerView;
  hostEvent: GolfHostEvent;
  playerMsg: GolfMsg;
};
