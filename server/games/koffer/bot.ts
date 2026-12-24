/**
 * The bot of this game (server/botbrain.ts: demo mode, lobby bots, scripts/bots.ts): it looks for
 * the spot that leaves the fewest gaps and carries its piece there step by step.
 */
import type { BotKit, GameBot } from '../../types.ts';
import {
  fits,
  Hold,
  landing,
  placed,
  rowAt,
  ROWS,
  sizeOf,
  turned,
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
  let hold: Hold | null = null;
  /** the piece the bot is busy with */
  let id = 0;

  const mine = () => {
    const f = hold?.air.get(me);
    return f && f.p[1] === id ? { ...placed(f.p), y: rowAt(f.p, f.land, Date.now()) } : null;
  };

  /** One step towards the spot, then the next one. */
  const carry = (goal: { rot: number; x: number }, left: number) => {
    const p = mine();
    if (!p || !hold) return;
    if (left > 0 && p.rot !== goal.rot) kit.send({ a: 'turn', id, d: 1 });
    else if (left > 0 && p.x !== goal.x) kit.send({ a: 'move', id, d: Math.sign(goal.x - p.x) });
    else {
      // somebody else's piece may have changed the plan in the meantime
      if (fits(hold.grid, hold.w, p)) kit.send({ a: 'drop', id });
      return;
    }
    kit.later(() => carry(goal, left - 1), 120, 320);
  };

  const look = () => {
    const a = hold?.air.get(me)?.p;
    if (!a || a[1] === id) return;
    id = a[1];
    kit.later(
      () => {
        const p = mine();
        const goal = p && bestSpot(hold!.grid, hold!.w, p.kind);
        if (goal) carry(goal, 24);
      },
      500,
      1400,
    );
  };

  return {
    view(d: KofferPlayerView) {
      if (d.screen !== 'play') return;
      me = d.me;
      bay = d.bays.findIndex((b) => b.crew.includes(me));
      hold = bay < 0 ? null : new Hold(d.w, d.bays[bay].state);
      look();
    },
    event(e: KofferEvent) {
      if (!hold) return;
      if (e.e === 'tick') hold.fly(e.bays.find((b) => b.bay === bay)?.air ?? []);
      else if (!('bay' in e) || e.bay !== bay) return;
      else if (e.e === 'rest') hold.rest(e);
      else if (e.e === 'load') hold.load(e.rows);
      else if (e.e === 'over') hold.air.clear();
      look();
    },
  };
}
