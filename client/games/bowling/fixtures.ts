/** Sample TV screens for /preview.html?game=bowling (see client/js/preview/fixture.ts). */
import type { Fixtures, PreviewCtx } from '/js/preview/fixture.js';
import {
  HEAD_PIN,
  PINS,
  PIT,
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
