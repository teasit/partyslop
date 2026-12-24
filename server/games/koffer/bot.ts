/**
 * The bot of this game (server/botbrain.ts: demo mode, lobby bots, scripts/bots.ts): it looks for
 * the spot that leaves the fewest gaps and carries its piece there step by step.
 */
import type { BotKit, GameBot } from '../../types.ts';
import {
  fits,
  landing,
  ROWS,
  sizeOf,
  turned,
  type BayState,
  type Grid,
  type KofferEvent,
  type KofferPlayerView,
  type Placed,
} from '../../../shared/games/koffer.ts';

/** How bad the bay looks with a piece lying there: gaps, height, steps – full rows are good. */
function mess(grid: Grid, w: number, p: Placed): number {
  const g = grid.slice();
  for (const [dx, dy] of turned(p.kind, p.rot)) {
    if (p.y + dy < 0) return Infinity;
    g[(p.y + dy) * w + p.x + dx] = 1;
  }
  let full = 0;
  for (let y = 0; y < ROWS; y++) if (g.slice(y * w, (y + 1) * w).every(Boolean)) full++;
  let gaps = 0;
  let steps = 0;
  let sum = 0;
  let before = -1;
  for (let x = 0; x < w; x++) {
    let top = 0;
    while (top < ROWS && !g[top * w + x]) top++;
    for (let y = top; y < ROWS; y++) if (!g[y * w + x]) gaps++;
    const height = ROWS - top;
    sum += height;
    if (before >= 0) steps += Math.abs(height - before);
    before = height;
  }
  return gaps * 7.5 + sum * 0.5 + steps * 1.2 - full * 9;
}

/** The best spot to drop a piece, as turns and column (null: there is none). */
export function bestSpot(grid: Grid, w: number, kind: number): { rot: number; x: number } | null {
  let best: { rot: number; x: number; bad: number } | null = null;
  for (let rot = 0; rot < 4; rot++) {
    const [pw, ph] = sizeOf(kind, rot);
    for (let x = 0; x <= w - pw; x++) {
      const p = { kind, rot, x, y: -ph };
      const bad = mess(grid, w, { ...p, y: landing(grid, w, p) });
      if (bad < (best?.bad ?? Infinity)) best = { rot, x, bad };
    }
  }
  return best && { rot: best.rot, x: best.x };
}

export function kofferBot(kit: BotKit): GameBot {
  let bay = -1;
  let me = '';
  let w = 0;
  let grid: Grid = [];
  let state: BayState | null = null;
  /** the piece the bot is busy with */
  let id = 0;

  const mine = () => state?.air.find((a) => a[0] === me && a[1] === id);

  /** One step towards the spot, then the next one. */
  const carry = (goal: { rot: number; x: number }, left: number) => {
    const p = mine();
    if (!p) return;
    const [, , kind, rot, x, y] = p;
    if (left > 0 && rot !== goal.rot) kit.send({ a: 'turn', id, d: 1 });
    else if (left > 0 && x !== goal.x) kit.send({ a: 'move', id, d: Math.sign(goal.x - x) });
    else {
      // somebody else's piece may have changed the plan in the meantime
      if (fits(grid, w, { kind, rot, x, y })) kit.send({ a: 'drop', id });
      return;
    }
    kit.later(() => carry(goal, left - 1), 120, 320);
  };

  const look = () => {
    const a = state?.air.find((x) => x[0] === me);
    if (!a || a[1] === id) return;
    id = a[1];
    kit.later(
      () => {
        const p = mine();
        const goal = p && bestSpot(grid, w, p[2]);
        if (goal) carry(goal, 24);
      },
      500,
      1400,
    );
  };

  const take = (s: BayState | undefined) => {
    if (!s) return;
    state = s;
    if (s.grid) grid = s.grid;
    look();
  };

  return {
    view(d: KofferPlayerView) {
      if (d.screen !== 'play') return;
      me = d.me;
      w = d.w;
      bay = d.bays.findIndex((b) => b.crew.includes(me));
      take(d.bays[bay]?.state);
    },
    event(e: KofferEvent) {
      if (e.e === 'tick' && w) take(e.bays[bay]);
    },
  };
}
