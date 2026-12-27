/**
 * Vollgas – the static world as meshes: the road ribbon with kerbs, grass and barriers, the shortcuts
 * with their signs and ramps, the start line, the boost pads and the landscape: the ground, water
 * and lava, a volcano, and what shared/games/kart/decor.ts puts around the track (the models of
 * shared/models/).
 */
import { Geo, rgbOf, shade, type Geometry3D, type RGB } from '/js/common/3d/index.js';
import { faceted, type Shape } from './lowpoly.js';
import {
  CUT,
  CUT_WALL_H,
  DS,
  F_GAP,
  F_LOOP,
  GROUND_UNDER,
  newFrame,
  WALL_H,
  type Cut,
  type Frame,
  type Track,
} from '/shared/games/kart/track.js';
import { decorOf } from '/shared/games/kart/decor.js';
import { bigRoom, MOUND_SLOPE, poolsOf, SHORE } from '/shared/games/kart/planner.js';
import { CELL, terrainOf } from '/shared/games/kart/terrain.js';
import { landOf, type LandCtx, type Mouth } from './lands/index.js';
import { tunnelShapes } from './tunnels.js';
import { mergePlaced } from '/shared/models/model.js';
import { rng } from '/shared/rng.js';

/** chevrons of a boost pad: the light runs along them */
export const CHEVRONS = 6;

/** The surface of the ribbon at any s: a point `h` above it. */
const onRoad = (t: Track, f: Frame, s: number, d: number, h: number) => {
  const p = t.toWorld(s, d, h, f);
  return [p.x, p.y, p.z];
};

/** a quad a-b-c-d with one normal (whichever way round the corners come: lit from its front) */
function quad(g: Geo, a: number[], b: number[], c: number[], d: number[], n: number[], col: RGB) {
  const i = g.vert(a[0], a[1], a[2], n, col);
  g.vert(b[0], b[1], b[2], n, col);
  g.vert(c[0], c[1], c[2], n, col);
  g.vert(d[0], d[1], d[2], n, col);
  const [u, v] = [b, c].map((p) => p.map((x, k) => x - a[k]));
  const front =
    (u[1] * v[2] - u[2] * v[1]) * n[0] +
    (u[2] * v[0] - u[0] * v[2]) * n[1] +
    (u[0] * v[1] - u[1] * v[0]) * n[2];
  if (front >= 0) g.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  else g.idx.push(i, i + 2, i + 1, i, i + 3, i + 2);
}

/** How high the ground is under a place (null: there is none). */
const floorOf = (t: Track): ((x: number, z: number) => number) | null => {
  const { relief } = t.def.theme;
  if (relief === 'none') return null;
  if (relief === 'hills') return terrainOf(t).at;
  return () => t.minY - GROUND_UNDER;
};

/** Does another part of the track pass under sample i (a bridge)? */
function roadBelow(t: Track, i: number): boolean {
  for (let j = 0; j < t.n; j += 2) {
    const along = Math.abs(((j - i + t.n * 1.5) % t.n) - t.n / 2);
    if (along < 60 || t.py[j] > t.py[i] - 2) continue;
    if (Math.hypot(t.px[j] - t.px[i], t.pz[j] - t.pz[i]) < t.wall + 1.2) return true;
  }
  return false;
}

/**
 * The track: ribbon, kerbs, grass, barriers, start line and arch, pillars. What glows at
 * night (kerbs, barriers, centre line) goes into `glow`.
 */
function trackShapes(t: Track): Shape[] {
  const g = new Geo();
  const th = t.def.theme;
  const lit = th.night ? new Geo() : g;
  const asphalt = rgbOf(th.night ? 0x25213f : 0x37333f),
    asphalt2 = rgbOf(th.night ? 0x2a2647 : 0x3d3946),
    grass = rgbOf(th.grass),
    red = rgbOf(0xff4057),
    white = rgbOf(0xf4f0ff),
    wallA = rgbOf(th.wall[0]),
    wallB = rgbOf(th.wall[1]),
    pillar = rgbOf(0x8a7cc0);
  const n = t.n;
  const step = 2; // samples per strip (1 m)
  const at = (i: number, d: number, h: number) => {
    const j = i % n;
    return [
      t.px[j] + t.bx[j] * d + t.ux[j] * h,
      t.py[j] + t.by[j] * d + t.uy[j] * h,
      t.pz[j] + t.bz[j] * d + t.uz[j] * h,
    ];
  };
  const up = (i: number) => {
    const j = i % n;
    return [t.ux[j], t.uy[j], t.uz[j]];
  };
  const strip = (i: number, d0: number, d1: number, h: number, col: RGB, to = g) =>
    quad(to, at(i, d0, h), at(i, d1, h), at(i + step, d1, h), at(i + step, d0, h), up(i), col);
  const floor = floorOf(t);
  const hills = th.relief === 'hills' && !!floor;
  const earth = shade(rgbOf(th.ground), 0.8);
  const R = t.road,
    K = R + 0.7,
    W = t.wall;
  for (let i = 0; i < n; i += step) {
    const m = (i * DS) | 0;
    strip(i, -R, R, 0, m % 8 < 4 ? asphalt : asphalt2);
    // centre line dashes
    if (m % 6 < 3) strip(i, -0.12, 0.12, 0.015, white, lit);
    // kerbs
    const kc = m % 4 < 2 ? red : white;
    strip(i, R, K, 0.03, kc, lit);
    strip(i, -K, -R, 0.03, kc, lit);
    strip(i, K, W, 0, grass);
    strip(i, -W, -K, 0, grass);
    // barriers
    const wc = m % 8 < 4 ? wallA : wallB;
    for (const side of [1, -1]) {
      const d = side * W;
      // open where a shortcut leaves or joins
      if (t.across((i % n) * DS, d, 'wall') || t.across(((i + step) % n) * DS, d, 'wall')) continue;
      // on a hillside: the bank from the edge of the road down to the ground
      if (hills) {
        const [a, b] = [at(i, d, 0), at(i + step, d, 0)];
        const [ya, yb] = [floor(a[0], a[2]), floor(b[0], b[2])];
        if (a[1] - ya < 5 && b[1] - yb < 5)
          g.poly([a, b, [b[0], yb - 0.3, b[2]], [a[0], ya - 0.3, a[2]]], earth);
      }
      const j = i % n;
      const nn = [-t.bx[j] * side, -t.by[j] * side, -t.bz[j] * side];
      quad(lit, at(i, d, 0), at(i + step, d, 0), at(i + step, d, WALL_H), at(i, d, WALL_H), nn, wc);
      strip(i, d - 0.25 * side, d + 0.25 * side, WALL_H, shade(wc, 0.8), lit);
    }
    // pillars under raised road (not in loops)
    if (floor && m % 12 === 0 && !(t.flags[i % n] & F_LOOP)) {
      const p = at(i, 0, -0.2);
      const ground = floor(p[0], p[2]);
      if (p[1] - ground > 1.2 && !roadBelow(t, i % n))
        g.box(p[0] - 0.5, ground, p[2] - 0.5, p[0] + 0.5, p[1], p[2] + 0.5, pillar);
    }
  }
  for (const c of t.cuts) cutRibbon(t, c, g, lit);
  tunnelShapes(t, g, lit);
  // start line
  for (let r = 0; r < 2; r++)
    for (let c = 0; c < 8; c++) {
      const i = r * 2;
      const d0 = -R + (c * 2 * R) / 8,
        d1 = -R + ((c + 1) * 2 * R) / 8;
      quad(
        g,
        at(i, d0, 0.02),
        at(i, d1, 0.02),
        at(i + 2, d1, 0.02),
        at(i + 2, d0, 0.02),
        up(i),
        (r + c) % 2 ? white : rgbOf(0x140c1c),
      );
    }
  // the start arch: two posts and a chequered banner
  const f = newFrame();
  const S = 3,
    H = 4.6;
  const arch = (d0: number, d1: number, h0: number, h1: number, s0: number, s1: number, c: RGB) => {
    const q = (s: number, d: number, h: number) => onRoad(t, f, s, d, h);
    g.poly([q(s0, d0, h0), q(s0, d1, h0), q(s0, d1, h1), q(s0, d0, h1)], c);
    g.poly([q(s1, d0, h0), q(s1, d1, h0), q(s1, d1, h1), q(s1, d0, h1)], c);
    g.poly([q(s0, d0, h0), q(s1, d0, h0), q(s1, d0, h1), q(s0, d0, h1)], shade(c, 0.8));
    g.poly([q(s0, d1, h0), q(s1, d1, h0), q(s1, d1, h1), q(s0, d1, h1)], shade(c, 0.8));
    g.poly([q(s0, d0, h0), q(s0, d1, h0), q(s1, d1, h0), q(s1, d0, h0)], shade(c, 0.6));
  };
  for (const side of [1, -1]) arch(side * W - 0.3, side * W + 0.3, 0, H + 1.3, S, S + 0.6, wallA);
  const cells = 20;
  for (let r = 0; r < 2; r++)
    for (let c = 0; c < cells; c++)
      arch(
        -W + (c * 2 * W) / cells,
        -W + ((c + 1) * 2 * W) / cells,
        H + r * 0.6,
        H + (r + 1) * 0.6,
        S + 0.1,
        S + 0.5,
        (r + c) % 2 ? white : rgbOf(0x140c1c),
      );
  return lit === g ? [{ mesh: g }] : [{ mesh: g }, { mesh: lit, glow: true }];
}

/**
 * The boost pads. `plate`: a dark bed with bright edges; `chevrons`: the arrows, their colour is
 * which one of its pad each is (0 … 1, for the light that runs along them); `curtain`: a sheet of
 * light along both sides, seen from far away.
 */
export function padShapes(t: Track) {
  const f = newFrame();
  const plate = new Geo(),
    curtain = new Geo(),
    chevrons = new Geo();
  const bed = rgbOf(0x3a1020),
    edge = rgbOf(0xffb020);
  const ST = 0.5;
  for (const p of t.pads) {
    const mid = (p.d0 + p.d1) / 2;
    const flat = (g: Geo, s: number, d0: number, d1: number, h: number, c: RGB) =>
      g.poly(
        [
          onRoad(t, f, s, d0, h),
          onRoad(t, f, s, d1, h),
          onRoad(t, f, s + ST, d1, h),
          onRoad(t, f, s + ST, d0, h),
        ],
        c,
      );
    for (let s = p.s0; s < p.s1 - 0.01; s += ST) {
      flat(plate, s, p.d0, p.d1, 0.02, bed);
      flat(plate, s, p.d0, p.d0 + 0.22, 0.03, edge);
      flat(plate, s, p.d1 - 0.22, p.d1, 0.03, edge);
      for (const d of [p.d0, p.d1])
        curtain.poly(
          [
            onRoad(t, f, s, d, 0),
            onRoad(t, f, s + ST, d, 0),
            onRoad(t, f, s + ST, d, 1.5),
            onRoad(t, f, s, d, 1.5),
          ],
          edge,
        );
    }
    const len = (p.s1 - p.s0) / CHEVRONS,
      hw = (p.d1 - p.d0) / 2 - 0.35;
    for (let i = 0; i < CHEVRONS; i++) {
      const s = p.s0 + i * len;
      for (const side of [1, -1])
        chevrons.poly(
          [
            onRoad(t, f, s, mid + side * hw, 0.045),
            onRoad(t, f, s + len * 0.55, mid + side * hw, 0.045),
            onRoad(t, f, s + len * 1.25, mid, 0.045),
            onRoad(t, f, s + len * 0.7, mid, 0.045),
          ],
          [i / CHEVRONS, 0, 0],
        );
    }
  }
  return { plate, curtain, chevrons };
}

/**
 * A shortcut: its road (mud or asphalt) a little above the track's own ground, grass and barriers
 * where it runs alone, the ramp's arrows, and a sign where it leaves the track.
 */
function cutRibbon(t: Track, c: Cut, g: Geo, lit: Geo) {
  const th = t.def.theme;
  const f = newFrame();
  const s0 = CUT * (c.i + 1);
  const at = (m: number, d: number, h: number) =>
    onRoad(t, f, s0 + Math.max(0, Math.min(c.len, m)), d, h);
  const mud = [rgbOf(0x7a5230), rgbOf(0x6b4628), rgbOf(0x8a6038)];
  const stone = th.night ? [rgbOf(0x4a3a50), rgbOf(0x54425a)] : [rgbOf(0x6a6570), rgbOf(0x74707a)];
  const grass = rgbOf(th.grass),
    earth = shade(rgbOf(th.ground), 0.7),
    gold = rgbOf(0xffd23f),
    dark = rgbOf(0x140c1c);
  const under = floorOf(t);
  /** the point under a place on the ground (nothing there: the slab the road is) */
  const down = (p: number[]) => [
    p[0],
    under ? Math.min(p[1], under(p[0], p[2])) : p[1] - 0.8,
    p[2],
  ];
  // (a secret one looks like the track's own barriers and grass)
  const [wallA, wallB] = c.secret ? th.wall.map((x) => rgbOf(x)) : [gold, dark];
  const rnd = rng(c.i + 7);
  /** is this point inside the track's own road and kerbs / barriers? */
  const inside = (m: number, d: number, how: 'road' | 'wall') => {
    const x = t.across(s0 + m, d, how);
    return !!x && (how === 'wall' || Math.abs(x.d) < t.road);
  };
  // which way it leaves the track
  const from = t.frame(c.s0 + 45, newFrame());
  const away = t.frame(s0 + 45, newFrame());
  const left = (away.x - from.x) * from.bx + (away.z - from.z) * from.bz > 0 ? 1 : -1;
  /** where the fork ends: the first piece of barrier towards the track */
  let fork = 0;
  /** … and the last one (for the curtains of a secret one) */
  let merge = c.len;
  if (c.secret) {
    const alone = (m: number) => !inside(m, c.wall, 'wall') && !inside(m, -c.wall, 'wall');
    while (fork < c.len / 2 && !alone(fork)) fork++;
    while (merge > c.len / 2 && !alone(merge)) merge--;
  }
  const hidden = (m: number) => c.secret && (m < fork + 2 || m > merge - 2);
  for (let m = 0; m < c.len; m++) {
    if (t.flagsAt(s0 + m) & F_GAP) continue;
    const flat = (d0: number, d1: number, h: number, col: RGB, to = g) =>
      to.poly([at(m, d0, h), at(m, d1, h), at(m + 1, d1, h), at(m + 1, d0, h)], col);
    const cols = Math.round(c.road * 2);
    for (let k = 0; k < cols; k++) {
      const d0 = -c.road + (k * 2 * c.road) / cols,
        d1 = d0 + (2 * c.road) / cols;
      if (inside(m + 0.5, (d0 + d1) / 2, 'road')) continue;
      if (hidden(m)) flat(d0, d1, 0.01, grass);
      else flat(d0, d1, 0.02, c.mud ? mud[Math.floor(rnd() * 3)] : stone[Math.floor(m / 4) % 2]);
    }
    for (const side of [1, -1]) {
      const [r, w] = [side * c.road, side * c.wall];
      if (!inside(m + 0.5, (r + w) / 2, 'wall')) flat(r, w, 0, grass);
      if (inside(m, w, 'wall') || inside(Math.min(c.len, m + 1), w, 'wall')) continue;
      if (side !== left) fork ||= m;
      // a low bank of earth down to the ground, and the barrier
      const [a, b] = [at(m, w, 0), at(m + 1, w, 0)];
      g.poly([a, b, down(b), down(a)], earth);
      const wc = Math.floor(m / 3) % 2 ? wallA : wallB;
      lit.poly([a, b, at(m + 1, w, CUT_WALL_H), at(m, w, CUT_WALL_H)], wc);
      flat(w - 0.18 * side, w + 0.18 * side, CUT_WALL_H, shade(wc, 0.8), lit);
    }
  }
  if (c.gap[1]) {
    // the ramp: arrows up to the lip, its edge and the front of the landing
    const [lip, land] = c.gap;
    for (let k = 0; k < 4; k++)
      for (const side of [1, -1]) {
        const m = lip - 3 - k * 3.2;
        lit.poly(
          [
            at(m, side * (c.road - 0.5), 0.04),
            at(m + 0.9, side * (c.road - 0.5), 0.04),
            at(m + 2.6, 0, 0.04),
            at(m + 1.7, 0, 0.04),
          ],
          gold,
        );
      }
    for (const [m, col] of [
      [lip - 0.6, gold],
      [land, rgbOf(0xf4f0ff)],
    ] as const) {
      lit.poly(
        [
          at(m, -c.wall, 0.05),
          at(m, c.wall, 0.05),
          at(m + 0.5, c.wall, 0.05),
          at(m + 0.5, -c.wall, 0.05),
        ],
        col,
      );
      const [a, b] = [
        at(m === land ? m : lip - 0.1, -c.wall, 0),
        at(m === land ? m : lip - 0.1, c.wall, 0),
      ];
      g.poly([a, b, down(b), down(a)], earth);
    }
  }
  if (c.secret) {
    const curtain = landOf(t)?.curtain ?? leaves;
    for (const [m, way] of [
      [fork + 3, 1],
      [merge - 3, -1],
    ])
      curtain({ g, glow: lit, t, rnd, half: c.wall, at: (x, d, h) => at(m + way * x, d, h) });
    return;
  }
  // the sign in the fork: a board with an arrow into the shortcut
  const m = fork + 5,
    d = -left * c.wall;
  const p = at(m, d, 0);
  t.frame(s0 + m, f);
  /** a point of the board: `x` to the left, `y` up, `z` towards the driver */
  const on = (x: number, y: number, z: number) => [
    p[0] + f.bx * x - f.tx * z,
    p[1] + y,
    p[2] + f.bz * x - f.tz * z,
  ];
  for (const x of [-0.9, 0.9])
    g.poly(
      [on(x - 0.1, -0.6, 0), on(x + 0.1, -0.6, 0), on(x + 0.1, 1.2, 0), on(x - 0.1, 1.2, 0)],
      dark,
    );
  lit.poly(
    [on(-1.35, 1, 0.04), on(1.35, 1, 0.04), on(1.35, 2.5, 0.04), on(-1.35, 2.5, 0.04)],
    dark,
  );
  lit.poly(
    [on(-1.25, 1.1, 0.07), on(1.25, 1.1, 0.07), on(1.25, 2.4, 0.07), on(-1.25, 2.4, 0.07)],
    gold,
  );
  const a = (x: number, y: number) => on(x * left, y, 0.1);
  lit.poly([a(-0.95, 1.6), a(0.1, 1.6), a(0.1, 1.9), a(-0.95, 1.9)], dark);
  lit.poly([a(0.05, 1.28), a(0.95, 1.75), a(0.05, 2.22)], dark);
}

/** The default curtain of a secret shortcut: strips of leaves that hang down to the road. */
function leaves({ g, t, at, half, rnd }: Mouth) {
  const green = rgbOf(t.def.theme.grass);
  const W = 0.55;
  for (let row = 0; row < 2; row++)
    for (let d = -half; d < half; d += W) {
      const low = 0.1 + rnd() * 0.5,
        m = row * 0.7 + rnd() * 0.3;
      g.poly(
        [at(m, d, 4.2), at(m, d + W * 1.1, 4.2), at(m, d + W * 0.8, low), at(m, d + W * 0.3, low)],
        shade(green, 0.55 + rnd() * 0.4),
      );
    }
}

/** The pieces of the world are about this wide (m): what is out of the picture is not drawn. */
const PIECE = 80;

/**
 * Everything that stands still, for the LowPolyMaterial, in a few pieces: the road first, so that the
 * ground under it is not painted for nothing. `lean`: for a slow device – what would move around
 * the track stands still with the rest (but for what flies), and its extras are left out.
 */
export function worldGeometry(t: Track, plate: Geo, lean = false): Geometry3D[] {
  return [[...trackShapes(t), { mesh: plate, glow: true }], landShapes(t, lean)].flatMap((shapes) =>
    faceted(shapes, (x, z, size) =>
      size > PIECE ? 'wide' : `${Math.floor(x / PIECE)}|${Math.floor(z / PIECE)}`,
    ),
  );
}

// ------------------------------------------------------------------ the landscape

/** The area between the track and a shortcut, filled with stripes of two colours (water, lava). */
function fillPool(g: Geo, rows: [number[], number[]][], y: number, c: RGB, c2: RGB) {
  for (let i = 0; i + 1 < rows.length; i++) {
    const [a, b] = rows[i],
      [d, e] = rows[i + 1];
    g.poly(
      [
        [a[0], y, a[1]],
        [b[0], y, b[1]],
        [e[0], y, e[1]],
        [d[0], y, d[1]],
      ],
      i % 2 ? c : c2,
    );
  }
}

function palm(g: Geo, x: number, y: number, z: number, s: number, rnd: () => number) {
  const trunk = rgbOf(0xa9743c),
    leaves = [rgbOf(0x3f9e2c), rgbOf(0x58c23c)];
  const lean = rnd() * Math.PI * 2;
  const top = [x + Math.cos(lean) * 1.1 * s, y + 4.4 * s, z + Math.sin(lean) * 1.1 * s];
  const N = 4;
  for (let k = 0; k < N; k++) {
    // the trunk bends: short pieces, each a bit further out
    const at = (u: number) => [x + (top[0] - x) * u * u, y + 4.4 * s * u, z + (top[2] - z) * u * u];
    const p = at(k / N),
      q = at((k + 1) / N);
    const r = 0.24 * s * (1 - k * 0.12);
    for (let i = 0; i < 5; i++) {
      const c = (a: number, o: number[]) => [o[0] + Math.cos(a) * r, o[1], o[2] + Math.sin(a) * r];
      const a0 = (i / 5) * Math.PI * 2,
        a1 = ((i + 1) / 5) * Math.PI * 2;
      g.poly(
        [c(a0, p), c(a0, q), c(a1, q), c(a1, p)],
        shade(trunk, 0.8 + 0.12 * (k % 2) + 0.05 * i),
      );
    }
  }
  const turn = rnd() * 6;
  for (let i = 0; i < 7; i++) {
    const a = turn + (i / 7) * Math.PI * 2;
    const p = (out: number, up: number, side: number) => [
      top[0] + (Math.cos(a) * out - Math.sin(a) * side) * s,
      top[1] + up * s,
      top[2] + (Math.sin(a) * out + Math.cos(a) * side) * s,
    ];
    g.poly([p(0, 0, 0), p(1.1, 0.35, -0.4), p(1.3, 0.45, 0), p(1.1, 0.35, 0.4)], leaves[i % 2]);
    g.poly([p(1.1, 0.35, -0.4), p(2.5, -0.5, 0), p(1.1, 0.35, 0.4)], shade(leaves[i % 2], 0.85));
  }
  for (let i = 0; i < 3; i++) {
    const a = turn + i * 2.1;
    const [cx, cz] = [top[0] + Math.cos(a) * 0.25 * s, top[2] + Math.sin(a) * 0.25 * s];
    g.box(
      cx - 0.13,
      top[1] - 0.35,
      cz - 0.13,
      cx + 0.13,
      top[1] - 0.08,
      cz + 0.13,
      rgbOf(0x6b4628),
    );
  }
}

function parasol(g: Geo, x: number, y: number, z: number, rnd: () => number) {
  const c = rgbOf([0xff4057, 0x4a8cff, 0xffd23f, 0xff4f9a][Math.floor(rnd() * 4)]),
    white = rgbOf(0xf4f0ff);
  g.box(x - 0.05, y, z - 0.05, x + 0.05, y + 2.3, z + 0.05, white);
  for (let i = 0; i < 8; i++) {
    const p = (k: number) => [
      x + Math.cos((k / 8) * Math.PI * 2) * 1.6,
      y + 1.9,
      z + Math.sin((k / 8) * Math.PI * 2) * 1.6,
    ];
    g.poly([p(i), [x, y + 2.6, z], p(i + 1)], i % 2 ? white : c);
  }
  g.box(x + 0.6, y, z - 1, x + 1.6, y + 0.12, z + 1.2, c);
}

/** the ground reaches this far beyond the track (m): to where the haze hides its edge */
const LAND = 260;

/** The hills under the road, and the flat land around them. */
function hillShapes(
  t: Track,
  g: Geo,
  far: number,
  plane: (x0: number, z0: number, x1: number, z1: number, h: number, c: RGB) => void,
) {
  const { x0, z0, nx, nz, h } = terrainOf(t);
  const base = t.minY - GROUND_UNDER;
  const b = t.box;
  const ground = rgbOf(t.def.theme.ground);
  const paint = landOf(t)?.hill ?? ((_y: number, steep: number) => shade(ground, 1 - steep * 0.4));
  const rnd = rng(9);
  const [x1, z1] = [x0 + (nx - 1) * CELL, z0 + (nz - 1) * CELL];
  plane(b.x0 - far, b.z0 - far, b.x1 + far, z0, base, ground);
  plane(b.x0 - far, z1, b.x1 + far, b.z1 + far, base, ground);
  plane(b.x0 - far, z0, x0, z1, base, ground);
  plane(x1, z0, b.x1 + far, z1, base, ground);
  const point = (i: number, j: number) => [x0 + i * CELL, h[j * nx + i], z0 + j * CELL];
  for (let j = 0; j + 1 < nz; j++)
    for (let i = 0; i + 1 < nx; i++) {
      const [a, e] = [point(i, j), point(i + 1, j + 1)];
      for (const m of [point(i + 1, j), point(i, j + 1)]) {
        const ys = [a[1], m[1], e[1]];
        const steep = Math.min(1, (Math.max(...ys) - Math.min(...ys)) / CELL);
        g.poly(
          m[0] > a[0] ? [a, e, m] : [a, m, e],
          paint((ys[0] + ys[1] + ys[2]) / 3, steep, rnd()),
        );
      }
    }
}

/** Ground, plants, rocks, water and lava around the track; what glows goes into `glow`. */
function landShapes(t: Track, lean: boolean): Shape[] {
  const g = new Geo(),
    glow = new Geo();
  const th = t.def.theme;
  const land = th.land ?? 'meadow';
  const decor = decorOf(t);
  const b = t.box;
  const M = LAND;
  const y = t.minY - GROUND_UNDER;
  const plane = (x0: number, z0: number, x1: number, z1: number, h: number, c: RGB, to = g) =>
    to.poly(
      [
        [x0, h, z0],
        [x0, h, z1],
        [x1, h, z1],
        [x1, h, z0],
      ],
      c,
    );
  const own = landOf(t);
  const floor = floorOf(t);
  if (th.relief === 'hills') hillShapes(t, g, M, plane);
  else if (floor) plane(b.x0 - M, b.z0 - M, b.x1 + M, b.z1 + M, y, rgbOf(th.ground));
  const rnd = rng(t.L | 0);
  /** no road within `r` metres? */
  const far = (x: number, z: number, r: number) => {
    for (const [i0, i1] of [[0, t.n], ...t.cuts.map((c) => [c.base, c.base + c.n])])
      for (let i = i0; i < i1; i += 6) {
        const dx = t.px[i] - x,
          dz = t.pz[i] - z;
        if (dx * dx + dz * dz < r * r) return false;
      }
    return true;
  };
  const pools = poolsOf(t);
  /** things already there, that nothing may grow into */
  const taken = decor.keep.map((o) => ({ ...o, r: o.r + 1.5 }));
  const free = (x: number, z: number, r: number) =>
    far(x, z, r) &&
    !pools.some((p) => p.has(x, z)) &&
    !taken.some((o) => Math.hypot(o.x - x, o.z - z) < o.r);
  /** `n` things somewhere beside the track */
  const scatter = (n: number, r: number, put: (x: number, z: number, k: number) => void) => {
    for (let k = 0, placed = 0; k < n * 5 && placed < n; k++) {
      const x = b.x0 - 60 + rnd() * (b.x1 - b.x0 + 120);
      const z = b.z0 - 60 + rnd() * (b.z1 - b.z0 + 120);
      if (!free(x, z, t.wall + r)) continue;
      put(x, z, placed++);
    }
  };

  if (land === 'beach') {
    const sea = rgbOf(0x2fa8d8),
      shallow = rgbOf(0x5fd0e0),
      foam = rgbOf(0xf4fbff),
      wet = rgbOf(0xd9bd7c);
    // the bay between the road and the sandy track, and the sea along one side of the beach
    for (const p of pools) fillPool(g, p.rows, y + 0.06, shallow, rgbOf(0x56c8dc));
    const shore = b.z1 + t.wall + SHORE;
    const W = 8;
    for (let x = b.x0 - M; x < b.x1 + M; x += W) {
      // a wavy waterline: wet sand, foam, shallow and deep water
      const at = (q: number, o: number) =>
        shore + o + Math.sin(q * 0.05) * 4 + Math.sin(q * 0.13) * 2;
      const strip = (o0: number, o1: number | null, h: number, c: RGB) =>
        g.poly(
          [
            [x, h, at(x, o0)],
            [x, h, o1 === null ? b.z1 + M : at(x, o1)],
            [x + W, h, o1 === null ? b.z1 + M : at(x + W, o1)],
            [x + W, h, at(x + W, o0)],
          ],
          c,
        );
      strip(-5, 0, y + 0.03, wet);
      strip(0, 1.4, y + 0.1, foam);
      strip(1.4, 14, y + 0.07, shallow);
      strip(14, null, y + 0.05, sea);
    }
    const dry = (x: number, z: number, put: () => void) => {
      if (z < shore - 12) put();
    };
    scatter(120, 4, (x, z) => dry(x, z, () => palm(g, x, y, z, 0.9 + rnd() * 0.7, rnd)));
    scatter(26, 5, (x, z) => dry(x, z, () => parasol(g, x, y, z, rnd)));
    scatter(24, 4, (x, z) =>
      dry(x, z, () => g.cone(x, y, z, 1.5, 0.6, 0.9, 6, rgbOf(0xb9a88a), rnd() * 3)),
    );
  } else if (land === 'volcano') {
    const lava = rgbOf(0xff7a1c),
      hot = rgbOf(0xffb020),
      crust = rgbOf(0x5a2320);
    for (const p of pools) fillPool(glow, p.rows, y + 0.08, lava, rgbOf(0xff6410));
    // the volcano: where the most room is
    const { x, z, r } = bigRoom(t);
    const h = r * 0.85,
      top = r * 0.24;
    const N = 14;
    const rock = [rgbOf(0x4a3038), rgbOf(0x5a3a40), rgbOf(0x3e2830)];
    /** a point of the flank: `u` 0 (foot) … 1 (rim), steeper towards the top */
    const flank = (a: number, u: number, out = 0) => {
      const q = r + (top - r) * (1 - (1 - u) ** 1.7) + out;
      const bump = 1 + 0.07 * Math.sin(a * 5 + u * 3);
      return [x + Math.cos(a) * q * bump, y + h * u, z + Math.sin(a) * q * bump];
    };
    for (let i = 0; i < N; i++)
      for (let k = 0; k < 4; k++) {
        const [a0, a1] = [(i / N) * Math.PI * 2, ((i + 1) / N) * Math.PI * 2];
        const [u0, u1] = [k / 4, (k + 1) / 4];
        g.poly([flank(a0, u0), flank(a0, u1), flank(a1, u1), flank(a1, u0)], rock[(i + k) % 3]);
      }
    glow.poly(
      Array.from({ length: N }, (_, i) => {
        const p = flank((-i / N) * Math.PI * 2, 1);
        return [p[0], p[1] - 0.6, p[2]];
      }),
      hot,
    );
    // lava runs down
    for (let j = 0; j < 4; j++) {
      const a = 0.6 + j * 1.6;
      for (let k = 0; k < 7; k++) {
        const [u0, u1] = [1 - k / 8, 1 - (k + 1) / 8];
        const w = (u: number) => 0.09 + 0.05 * Math.sin(u * 14 + j);
        const at = (u: number, side: number) =>
          flank(a + Math.sin(u * 5 + j) * 0.12 + side * w(u), u, 0.45);
        glow.poly([at(u0, -1), at(u0, 1), at(u1, 1), at(u1, -1)], k % 2 ? lava : hot);
      }
    }
    // rocks, burnt trees, puddles of lava
    scatter(90, 4, (px, pz, k) => {
      const s = 0.7 + rnd() * 1.6;
      g.cone(px, y, pz, 1.5 * s, 0.35 * s, 1.7 * s, 5, rock[k % 3], rnd() * 3);
    });
    scatter(40, 4, (px, pz) => {
      const s = 0.8 + rnd() * 0.8;
      const burnt = rgbOf(0x1e1418);
      g.cone(px, y, pz, 0.28 * s, 0.1 * s, 3.4 * s, 5, burnt);
      for (let i = 0; i < 3; i++) {
        const a = rnd() * 6.3,
          q = (1.4 + i * 0.6) * s;
        const [cx, cz] = [Math.cos(a), Math.sin(a)];
        g.poly(
          [
            [px, y + q, pz],
            [px + cx * 1.2 * s, y + q + 0.9 * s, pz + cz * 1.2 * s],
            [px, y + q + 0.28 * s, pz],
          ],
          burnt,
        );
      }
    });
    scatter(26, 6, (px, pz) => {
      const s = 1.2 + rnd() * 2;
      const disc = (q: number, hh: number, c: RGB, to: Geo) =>
        to.poly(
          Array.from({ length: 8 }, (_, i) => {
            const a = (-i / 8) * Math.PI * 2;
            const o = q * (1 + 0.2 * Math.sin(i * 2.6 + px));
            return [px + Math.cos(a) * o, y + hh, pz + Math.sin(a) * o];
          }),
          c,
        );
      disc(s + 0.5, 0.05, crust, g);
      disc(s, 0.1, lava, glow);
    });
  } else if (land === 'neon') {
    // trees of light between the towers
    const leaf = [rgbOf(0x3a2f8a), rgbOf(0x6a2f8a), rgbOf(0x1f5f8a)];
    scatter(110, 5, (x, z, k) => {
      const s = 0.8 + rnd() * 0.9;
      g.box(
        x - 0.25 * s,
        y,
        z - 0.25 * s,
        x + 0.25 * s,
        y + 1.2 * s,
        z + 0.25 * s,
        rgbOf(0x8a5a2c),
      );
      g.cone(x, y + 1 * s, z, 1.6 * s, 0, 3.6 * s, 6, leaf[k % 3], rnd() * 3);
    });
  }
  own?.shapes?.({ t, g, glow, y, rnd, lean, free, scatter, floor: floor ?? (() => y) } as LandCtx);
  // the rocks that float under what stands beside a road without a ground
  const rock = rgbOf(th.ground);
  for (const m of decor.rafts) {
    const N = 7;
    const ring = (q: number, h: number) =>
      Array.from({ length: N }, (_, i) => {
        const a = m.x - (i / N) * Math.PI * 2;
        return [m.x + Math.cos(a) * m.r * q, m.y + h, m.z + Math.sin(a) * m.r * q];
      });
    const [top, mid] = [ring(1.05, 0), ring(0.75, -m.r * 0.35)];
    g.poly(top, rock);
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      g.poly([top[i], top[j], mid[j], mid[i]], shade(rock, 0.7 + 0.08 * (i % 3)));
      g.poly([mid[i], mid[j], [m.x, m.y - m.r * 0.8, m.z]], shade(rock, 0.5 + 0.08 * (i % 3)));
    }
  }
  // what stands beside a road above the ground: on a hill of earth
  const earth = shade(rgbOf(th.ground), 0.86);
  for (const m of decor.mounds) {
    const h = m.y - y;
    g.cone(m.x, y, m.z, m.r + h * MOUND_SLOPE, m.r, h, 7, earth, m.x);
    g.poly(
      Array.from({ length: 7 }, (_, i) => {
        const a = m.x - (i / 7) * Math.PI * 2;
        return [m.x + Math.cos(a) * m.r, m.y, m.z + Math.sin(a) * m.r];
      }),
      rgbOf(th.ground),
    );
  }
  const models = mergePlaced([
    ...decor.still,
    ...(lean ? decor.moving.filter((m) => !m.orbit) : decor.extras),
  ]);
  return [
    { mesh: g },
    { mesh: glow, glow: true },
    { mesh: models.solid },
    { mesh: models.glow, glow: true },
  ];
}
