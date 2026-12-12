/** Sample TV and phone screens for /preview.html?game=bowling (see client/js/preview/fixture.ts). */
import type { Fixtures, PhoneFixtures, PreviewCtx } from '/js/preview/fixture.js';
import {
  HEAD_PIN,
  PINS,
  PIT,
  POS_STEP,
  type BowlingCard,
  type BowlingHostView,
  type BowlingTypes,
  type RollResult,
} from '/shared/games/bowling.js';

type Lane = Extract<BowlingHostView, { screen: 'lane' }>;

const FRAMES = 10;
const pids = (ctx: PreviewCtx) => ctx.players.map((p) => p.id);

/** Score cards a few frames in. */
function cards(ctx: PreviewCtx, played: number): BowlingCard[] {
  return pids(ctx).map((pid, i) => {
    let total = 0;
    const frames = Array.from({ length: played }, (_, f) => {
      const strike = (i + f) % 4 === 0;
      total += strike ? 20 : 7 + ((i * 3 + f) % 3);
      return { marks: strike ? ['X'] : [String(4 + (f % 4)), String(3 - (f % 3))], total };
    });
    return { pid, rolls: [], frames, total };
  });
}

function lane(ctx: PreviewCtx, v: Partial<Lane> = {}): Lane {
  return {
    screen: 'lane',
    key: 'lane',
    phase: 'aim',
    frames: FRAMES,
    order: pids(ctx),
    cards: cards(ctx, 3),
    turn: {
      pid: pids(ctx)[0],
      frame: 3,
      roll: 0,
      standing: Array(10).fill(true),
      endsAt: ctx.now + 20_000,
      holding: false,
      pos: 0,
      steady: false,
      target: null,
    },
    last: null,
    done: false,
    ...v,
  };
}

/** A roll straight into the pocket (a hand-made simulation: the ball rolls, the pins fall). */
function strikeRoll(ctx: PreviewCtx): RollResult {
  const fps = 30;
  const frames: number[][] = [];
  const speed = 8;
  for (let n = 0; n < fps * 4; n++) {
    const t = n / fps;
    const by = Math.min(PIT + 1, -0.3 + speed * t);
    const bx = 0.06 * Math.min(1, by / HEAD_PIN);
    const pins = PINS.flatMap(([x, y]) => {
      // a pin falls a moment after the ball passes its row
      const hit = Math.max(0, Math.min(1, (by - y + 0.15) * 3));
      return [x, y, hit, Math.atan2(x - bx + 0.05, 0.5)];
    });
    frames.push([bx, by, ...pins]);
  }
  const hitAt = Math.round(((HEAD_PIN + 0.3) / speed) * fps);
  return {
    id: 7,
    pid: pids(ctx)[0],
    frame: 3,
    roll: 0,
    before: Array(10).fill(true),
    after: Array(10).fill(false),
    knocked: 10,
    effect: 'strike',
    pose: 'happy',
    sim: { fps, frames, gutterAt: -1, hitAt },
    info: { kmh: 29, timing: 0, spin: 1.5, auto: true, swipe: false },
    loft: false,
  };
}

export const fixtures: Fixtures<BowlingTypes> = {
  intro: {
    title: 'Intro with the throwing order',
    view: (ctx) => ({
      screen: 'intro',
      key: 'intro',
      endsAt: ctx.now + 20_000,
      frames: FRAMES,
      order: pids(ctx),
    }),
  },
  aim: {
    title: 'Somebody aims (emotes float up the sides)',
    view: (ctx) => lane(ctx),
    emotes: (ctx) => [
      {
        pid: ctx.players[1 % ctx.players.length].id,
        emote: { id: 'e1', type: 'emoji', value: '😂', emotion: null },
      },
      {
        pid: ctx.players[ctx.players.length - 1].id,
        emote: { id: 'e2', type: 'emoji', value: '🎳', emotion: null },
      },
    ],
  },
  roll: {
    title: 'A roll into the pins (the camera follows the ball)',
    // aiming first: a roll that is already there when the TV starts is not played again
    view: (ctx) => [lane(ctx), lane(ctx, { phase: 'roll', turn: null, last: strikeRoll(ctx) })],
  },
  done: {
    title: 'Game over: the scoreboard',
    view: (ctx) => lane(ctx, { phase: 'done', turn: null, done: true, cards: cards(ctx, FRAMES) }),
  },
};

/** My score card (I am player 0). */
const myCard = (ctx: PreviewCtx, played = 3) => cards(ctx, played)[0];
/** A throw of mine (no simulation on the phone). */
function myRoll(ctx: PreviewCtx, v: Partial<RollResult> = {}) {
  const { sim: _sim, ...r } = strikeRoll(ctx);
  return { ...r, info: { kmh: 27, timing: 0.02, spin: -4, auto: false, swipe: false }, ...v };
}

export const phone: PhoneFixtures<BowlingTypes> = {
  intro: { title: 'Intro', view: () => ({ screen: 'intro', key: 'intro' }) },
  wait: {
    title: 'Somebody else throws',
    view: (ctx) => ({
      screen: 'wait',
      key: 'w',
      turn: ctx.players[1 % ctx.players.length].id,
      card: myCard(ctx),
      frames: FRAMES,
      done: false,
    }),
  },
  done: {
    title: 'Game over',
    view: (ctx) => ({
      screen: 'wait',
      key: 'w',
      turn: null,
      card: myCard(ctx, FRAMES),
      frames: FRAMES,
      done: true,
    }),
  },
  aim: {
    title: 'My turn (the browser has no motion sensors: swipe)',
    view: (ctx) => ({
      screen: 'aim',
      key: 'a3',
      frame: 3,
      roll: 0,
      frames: FRAMES,
      standing: Array(10).fill(true),
      endsAt: ctx.now + 20_000,
      card: myCard(ctx),
      pos: 0,
      target: null,
    }),
  },
  training: {
    title: 'Training: the second roll, moved to the right, a target',
    view: (ctx) => ({
      screen: 'aim',
      key: 'a4',
      frame: 3,
      roll: 1,
      frames: FRAMES,
      standing: [false, false, true, false, false, true, false, false, true, true],
      endsAt: ctx.now + 20_000,
      card: myCard(ctx),
      pos: POS_STEP * 3,
      target: 'right',
    }),
  },
  strike: {
    title: 'Strike!',
    view: (ctx) => ({
      screen: 'rolled',
      key: 'r7',
      result: myRoll(ctx),
      card: myCard(ctx, 4),
      frames: FRAMES,
      training: null,
    }),
  },
  labels: {
    title: 'Training: how did the throw feel?',
    view: (ctx) => ({
      screen: 'rolled',
      key: 'r8',
      result: myRoll(ctx, {
        id: 8,
        roll: 1,
        knocked: 3,
        after: Array(10).fill(false),
        effect: 'spare',
        info: { kmh: 21, timing: -0.12, spin: 0, auto: false, swipe: true },
      }),
      card: myCard(ctx, 4),
      frames: FRAMES,
      training: {
        target: 'right',
        label: { dir: 'left' },
        angle: -3.4,
        method: 'position',
        planeAngle: 2.1,
      },
    }),
  },
};
