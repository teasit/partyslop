import type { BotKit, GameBot } from '../../types.ts';
import { pickMove, type LudoPlayerView } from '../../../shared/games/ludo.ts';

/** Rauswurf! bot: rolls, then throws out when it can, else into the goal, out of the house, the leader. */
export function ludoBot({ send, once }: BotKit): GameBot {
  return {
    view(d: LudoPlayerView) {
      if (d.screen !== 'play' || !d.act) return;
      const act = d.act;
      once(
        `${d.board.id}|${d.board.rolls}|${act.kind}`,
        () => {
          if (act.kind === 'roll') return send({ a: 'roll' });
          const m = pickMove(act.moves);
          if (m) send({ a: 'move', piece: m.piece });
        },
        600,
        1800,
      );
    },
  };
}
