/**
 * The bot of this game (server/botbrain.ts: demo mode, lobby bots, scripts/bots.ts). It knows where
 * the middle is, but its hand isn't steady. In a pair the first end is set anywhere, the second one
 * so that the cut fits – after the partner locked in.
 */
import type { BotKit, GameBot } from '../../types.ts';
import { TAU, type Pt } from '../../../shared/kit/geom.ts';
import { foodShape, type FoodShape } from '../../../shared/games/halbe-foods.ts';
import {
  BOARD,
  bladeOf,
  shareOf,
  type EndMove,
  type HalbeMsg,
  type HalbePlayerView,
} from '../../../shared/games/halbe.ts';

type Aim = Extract<HalbePlayerView, { screen: 'aim' }>;

/** Where on the rim of the board one comes out, going from `p` in a direction. */
function rimFrom(p: Pt, w: number): Pt {
  const [dx, dy] = [Math.cos(w), Math.sin(w)];
  const steps = [
    dx > 0 ? (BOARD - p.x) / dx : dx < 0 ? -p.x / dx : Infinity,
    dy > 0 ? (BOARD - p.y) / dy : dy < 0 ? -p.y / dy : Infinity,
  ];
  const k = Math.min(...steps);
  return { x: p.x + dx * k, y: p.y + dy * k };
}

/**
 * The direction from `p` that halves the food: looking the other way, what was on the left is on
 * the right – so somewhere in between both sides are the same.
 */
export function halving(shape: FoodShape, p: Pt): number {
  const left = (w: number) => {
    const q = { x: p.x + Math.cos(w) * 20, y: p.y + Math.sin(w) * 20 };
    const blade = bladeOf([p, q]);
    const share = shareOf(shape, blade);
    // always the side to the left of the direction, whichever piece comes first
    return Math.sin(w) * blade.nx - Math.cos(w) * blade.ny > 0 ? share : 1 - share;
  };
  let [a, b] = [0, Math.PI];
  const up = left(a) < 0.5;
  for (let k = 0; k < 30; k++) {
    const m = (a + b) / 2;
    if (left(m) < 0.5 === up) a = m;
    else b = m;
  }
  return (a + b) / 2;
}

/** The end that goes with `p`, `wobble` (rad) off. */
export function fitting(shape: FoodShape, p: Pt, wobble: number): Pt {
  const w = halving(shape, p);
  const [q, r] = [rimFrom(p, w + wobble), rimFrom(p, w + Math.PI + wobble)];
  // the longer way: from a point on the rim that is right across the board
  return Math.hypot(q.x - p.x, q.y - p.y) > Math.hypot(r.x - p.x, r.y - p.y) ? q : r;
}

export function halbeBot(kit: BotKit): GameBot {
  const wobble = () => (Math.random() + Math.random() - 1) * 0.11;
  const anywhere = () => rimFrom({ x: 50, y: 50 }, Math.random() * TAU);
  const send = (a: HalbeMsg['a'], round: number, ...ends: Pt[]) =>
    kit.send({ a, round, moves: ends.map(({ x, y }, i): EndMove => [i, x, y]) });

  /** Both ends: roughly there first, then the final touch. */
  function alone({ round, food }: Aim) {
    const p = anywhere();
    const q = fitting(foodShape(food), p, wobble());
    send('aim', round, p, { x: q.x + 8, y: q.y - 6 });
    kit.later(() => send('lock', round, p, q), 900, 2600);
  }

  return {
    view(d: HalbePlayerView) {
      if (d.screen !== 'aim' || !d.my) return;
      const { my, round, food, key } = d;
      if (my.mine.length > 1) return kit.once(`${key}:both`, () => alone(d), 1200, 4500);
      const [mine] = my.mine;
      if (mine === undefined || my.locked[mine]) return;
      const other = 1 - mine;
      const lock = ({ x, y }: Pt) => kit.send({ a: 'lock', round, moves: [[mine, x, y]] });
      // the first end goes anywhere, the second one waits for it
      if (my.locked[other])
        kit.once(
          `${key}:second`,
          () => lock(fitting(foodShape(food), my.ends[other], wobble())),
          900,
          2800,
        );
      else if (mine === 0) kit.once(`${key}:first`, () => lock(anywhere()), 1500, 5000);
    },
  };
}
