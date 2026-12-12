/**
 * The bot of this game (server/botbrain.ts: demo mode, lobby bots, scripts/bots.ts).
 * Mühle: closes a mill when it can, blocks the opponent's when placing, otherwise random.
 */
import type { BotKit, GameBot } from '../../types.ts';
import { MILLS_AT, type MuehlePlayerView } from '../../../shared/games/muehle.ts';

export function muehleBot(kit: BotKit): GameBot {
  return {
    view(d: MuehlePlayerView) {
      if (d.screen !== 'play' || !d.act) return;
      const b = d.board;
      const sig = `${b.id}|${b.cells.join()}|${b.removing}|${b.turn}`;
      if (!kit.fresh(sig)) return;
      const act = d.act;
      const opp = d.me === 0 ? 1 : 0;
      /** would `side` close a mill by putting a piece on p (coming from `from`)? */
      const closes = (p: number, side: number, from = -1) =>
        MILLS_AT[p].some((m) => m.every((q) => q === p || (q !== from && b.cells[q] === side)));
      kit.later(
        () => {
          if (act.kind === 'remove') return kit.send({ a: 'remove', p: kit.pick(act.from) });
          if (act.kind === 'place') {
            const p =
              act.to.find((q) => closes(q, d.me)) ??
              act.to.find((q) => closes(q, opp)) ??
              kit.pick(act.to);
            return kit.send({ a: 'place', p });
          }
          const moves = Object.entries(act.moves).flatMap(([f, ts]) =>
            ts.map((to) => ({ from: Number(f), to })),
          );
          const m = moves.find((x) => closes(x.to, d.me, x.from)) ?? kit.pick(moves);
          return kit.send({ a: 'move', from: m.from, to: m.to });
        },
        900,
        3000,
      );
    },
  };
}
