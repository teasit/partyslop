/** Sample TV screens for /preview.html?game=golf (see client/js/preview/fixture.ts). */
import type { Fixtures, PhoneFixtures, PreviewCtx } from '/js/preview/fixture.js';
import {
  SHOT_FPS,
  aimFrom,
  heightAt,
  makeHole,
  parOf,
  pointAt,
  type BallState,
  type GolfCard,
  type GolfHostView,
  type GolfPlayerView,
  type GolfRelief,
  type GolfTypes,
  type PracticeShot,
  type ShotResult,
} from '/shared/games/golf.js';

type Course = Extract<GolfHostView, { screen: 'course' }>;

const SEED = 4242;
const HOLES = 3;
const pids = (ctx: PreviewCtx) => ctx.players.map((p) => p.id);
const pars = () => Array.from({ length: HOLES }, (_, i) => parOf(SEED, i));

function cards(ctx: PreviewCtx, played: number): GolfCard[] {
  const ps = pars();
  return pids(ctx).map((pid, i) => {
    const holes = ps.map((p, n) => (n < played ? p + (((i + n) % 4) - 1) : null));
    const done = holes.filter((s): s is number => s !== null);
    const total = done.reduce((a, b) => a + b, 0);
    return {
      pid,
      holes,
      total,
      toPar: total - ps.slice(0, done.length).reduce((a, b) => a + b, 0),
    };
  });
}

/** Everybody on the tee, or spread down the fairway after the drives. */
function balls(ctx: PreviewCtx, onFairway: boolean): BallState[] {
  const h = makeHole(SEED, 0);
  return pids(ctx).map((pid, i) => {
    if (!onFairway) return { pid, x: 0, y: 0, lie: 'tee', strokes: 0, holed: false, picked: false };
    const s = Math.min(h.length - 40, 190 + i * 9);
    const p = pointAt(h.path, s);
    return {
      pid,
      x: p.x + (i % 2 ? 6 : -5),
      y: p.y,
      lie: i % 3 ? 'fairway' : 'rough',
      strokes: 1,
      holed: false,
      picked: false,
    };
  });
}

function course(ctx: PreviewCtx, v: Partial<Course> = {}): Course {
  const h = makeHole(SEED, 0);
  const pid = pids(ctx)[0];
  return {
    screen: 'course',
    key: 'course',
    seed: SEED,
    hole: 0,
    holes: HOLES,
    phase: 'aim',
    endsAt: ctx.now + 40_000,
    balls: balls(ctx, false),
    turn: {
      pid,
      endsAt: ctx.now + 40_000,
      strokes: 0,
      lie: 'tee',
      dist: Math.round(Math.hypot(h.pin[0], h.pin[1])),
      club: 0,
      recommended: 0,
      aimBase: aimFrom(h, 0, 0, 0),
      aim: 0,
      lefty: false,
      relief: null,
    },
    shot: null,
    cards: cards(ctx, 0),
    pars: pars(),
    wind: { speed: 3.4, dir: 60 },
    order: pids(ctx),
    ...v,
  };
}

/** A hand-made drive: a parabola down the aim line, two bounces and a roll. */
function drive(ctx: PreviewCtx): ShotResult {
  const h = makeHole(SEED, 0);
  const a = (aimFrom(h, 0, 0, 0) * Math.PI) / 180;
  const frames: number[] = [];
  const carry = 205;
  const air = 5.6;
  const n = Math.round(air * SHOT_FPS);
  const at = (s: number) => [Math.sin(a) * s, Math.cos(a) * s];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const s = carry * (1 - (1 - u) ** 1.6);
    const [x, y] = at(s);
    const z = heightAt(h, x, y) + 4 * 28 * u * (1 - u) ** 1.25;
    frames.push(Math.round(x * 100), Math.round(y * 100), Math.round(z * 100));
  }
  for (let i = 1; i <= 50; i++) {
    const s = carry + 18 * (1 - (1 - i / 50) ** 2);
    const [x, y] = at(s);
    const hop = i < 18 ? Math.abs(Math.sin((i / 18) * Math.PI * 2)) * (1.2 - i / 18) : 0;
    frames.push(
      Math.round(x * 100),
      Math.round(y * 100),
      Math.round((heightAt(h, x, y) + 0.02 + hop) * 100),
    );
  }
  const [tx, ty] = at(carry + 18);
  return {
    id: 1,
    pid: pids(ctx)[0],
    club: 0,
    from: [0, 0],
    fromLie: 'tee',
    frames,
    events: [
      [n, 'bounce'],
      [n + 9, 'bounce'],
    ],
    landAt: n,
    to: [tx, ty],
    lie: 'fairway',
    holed: false,
    penalty: null,
    next: [tx, ty],
    carry,
    total: carry + 18,
    ballKmh: 232,
    clubKmh: 158,
    swing: {
      rate: 13,
      face: 1.5,
      path: -1,
      contact: 0.95,
      strike: 'pure',
      top: 210,
      follow: 190,
      tempo: 2.9,
      lefty: false,
    },
    trace: null,
    auto: false,
    strokes: 1,
    outcome: null,
    gimme: false,
    pose: 'proud',
    aim: aimFrom(h, 0, 0, 0),
    why: { side: 14, long: -9, reasons: [{ k: 'faceRight', n: 5 }, { k: 'slice' }] },
  };
}

/** A practice drive on the range for player i: a parabola straight out. */
function practice(ctx: PreviewCtx, i: number, carry: number): PracticeShot {
  const frames: number[] = [];
  const n = Math.round(5 * SHOT_FPS);
  for (let k = 0; k <= n; k++) {
    const u = k / n;
    frames.push(
      Math.round(u * 6 * 100),
      Math.round(carry * (1 - (1 - u) ** 1.6) * 100),
      Math.round(26 * 4 * u * (1 - u) * 100),
    );
  }
  for (let k = 1; k <= 30; k++) frames.push(600, Math.round((carry + k * 0.5) * 100), 0);
  return {
    id: 100 + i,
    pid: pids(ctx)[i],
    club: 0,
    frames,
    landAt: n,
    carry,
    total: carry + 15,
    ballKmh: 220,
    clubKmh: 150,
    swing: {
      rate: 12,
      face: 2,
      path: 0,
      contact: 0.9,
      strike: 'pure',
      top: 200,
      follow: 180,
      tempo: 3,
      lefty: false,
    },
    trace: null,
    why: {
      side: 6 + i * 3,
      long: carry - 212,
      reasons: i % 2 ? [{ k: 'shortBack', n: 120 }] : [{ k: 'faceRight', n: 4 }],
    },
  };
}

export const fixtures: Fixtures<GolfTypes> = {
  calib: {
    title: 'The driving range: calibrate, warm up, get ready (balls in the air)',
    view: (ctx) => {
      const ps = pids(ctx);
      const shots = ps.slice(0, 3).map((_, i) => practice(ctx, i, 150 + i * 30));
      return {
        screen: 'calib',
        key: 'calib',
        endsAt: ctx.now + 180_000,
        players: ps,
        done: ps.filter((_, i) => i % 3 === 0),
        holes: HOLES,
        last: shots.map(({ frames: _f, trace: _t, ...rest }) => rest),
        progress: ps.map((pid, i) => ({
          pid,
          n: i % 4,
          cal: i % 4 === 3 || i % 3 === 0,
          meter: false,
        })),
      };
    },
    events: (ctx) => [
      ...pids(ctx)
        .slice(0, 3)
        .map((_, i) => ({ e: 'practice' as const, shot: practice(ctx, i, 150 + i * 30) })),
      ...pids(ctx)
        .slice(3)
        .map((pid) => ({ e: 'pose' as const, pid, th: 120, st: 'swing' as const })),
    ],
  },
  flyover: {
    title: 'A new hole: the camera flies from the tee to the green',
    view: (ctx) => course(ctx, { phase: 'flyover', turn: null, endsAt: ctx.now + 6500 }),
  },
  tee: {
    title: 'On the tee: the golfer addresses the ball',
    view: (ctx) => course(ctx),
  },
  drive: {
    title: 'A drive down the fairway (swing, chase camera, landing)',
    view: (ctx) => [
      course(ctx),
      course(ctx, { phase: 'flight', turn: null, endsAt: null, shot: drive(ctx) }),
    ],
  },
  fairway: {
    title: 'Second shots: the balls are spread down the fairway',
    view: (ctx) => {
      const b = balls(ctx, true);
      const far = b.reduce((m, x) => (x.y < m.y ? x : m), b[0]);
      const h = makeHole(SEED, 0);
      return course(ctx, {
        balls: b,
        turn: {
          pid: far.pid,
          endsAt: ctx.now + 40_000,
          strokes: 1,
          lie: far.lie,
          dist: Math.round(Math.hypot(h.pin[0] - far.x, h.pin[1] - far.y)),
          club: 4,
          recommended: 4,
          aimBase: aimFrom(h, far.x, far.y, 4),
          aim: 0,
          lefty: true,
          relief: null,
        },
      });
    },
  },
  drop: {
    title: 'A drop within the turn: the golfer goes from the woods to the fairway',
    view: (ctx) => {
      const h = makeHole(SEED, 0);
      const at = pointAt(h.path, 150);
      return [55, 0].map((off) => {
        const x = at.x + at.nx * off;
        const y = at.y + at.ny * off;
        const c = course(ctx);
        const lie = off ? 'deep' : 'fairway';
        const strokes = off ? 1 : 2;
        const dist = Math.round(Math.hypot(h.pin[0] - x, h.pin[1] - y));
        return {
          ...c,
          balls: c.balls.map((b, i) => (i ? b : { ...b, x, y, lie, strokes })),
          turn: { ...c.turn!, strokes, lie, dist, club: 3, aimBase: aimFrom(h, x, y, 3) },
        };
      });
    },
  },
  card: {
    title: 'Between holes: the scorecard',
    view: (ctx) =>
      course(ctx, { phase: 'card', turn: null, cards: cards(ctx, 1), endsAt: ctx.now + 8000 }),
  },
  done: {
    title: 'Game over: the final scorecard',
    view: (ctx) =>
      course(ctx, {
        phase: 'done',
        turn: null,
        hole: HOLES - 1,
        cards: cards(ctx, HOLES),
        endsAt: null,
      }),
  },
};

/** The phone of the player at turn, in the deep rough or back on the tee, with a drop on offer. */
function dropTurn(ctx: PreviewCtx, relief: GolfRelief): GolfPlayerView {
  const oob = relief.why === 'oob';
  const club = oob ? 0 : 3;
  return {
    screen: 'turn',
    key: 'turn',
    hole: 0,
    par: 4,
    turn: {
      pid: pids(ctx)[0],
      endsAt: ctx.now + 40_000,
      strokes: oob ? 2 : 1,
      lie: oob ? 'tee' : 'deep',
      dist: oob ? 320 : 150,
      club,
      recommended: club,
      aimBase: 0,
      aim: 0,
      lefty: false,
      relief,
    },
    wind: { speed: 3.4, dir: 60 },
    compass: false,
  };
}

export const phone: PhoneFixtures<GolfTypes> = {
  'drop-oob': {
    title: 'After a ball out of bounds: again from the tee, or drop on the fairway',
    view: (ctx) => dropTurn(ctx, { why: 'oob', cost: 1, dist: 180 }),
  },
  'drop-water': {
    title: 'After the water: the drop on the fairway costs nothing more',
    view: (ctx) => dropTurn(ctx, { why: 'water', cost: 0, dist: 165 }),
  },
};
